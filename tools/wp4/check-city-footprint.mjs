// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Offline release gate. Two consistent, stopped SQLite checkpoints of the
// SAME city, immediately before and after the upgrade. Never opens a server,
// writes a database, prints identifiers or requires the installation key.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WorldDb } from '../../server/world/world-db.js';
import { Nav } from '../../server/sim/nav.js';
import { addressOf, blockIJ, lotRect, makeGrid } from '../../shared/city.js';
import { cityFrontages, landing } from '../../shared/city-frontage.js';
import { cityRoads, gridFromRoads, worldRoads, protectedStreets, cityRoadSet } from '../../shared/city-roads.js';
import { checkCityAccess } from '../../shared/city-control.js';
import { sectionOf, CURB_RISE } from '../../shared/road-kit.js';
import { GROUND_Y, WALK_BAND } from '../../shared/constants.js';
import { area, overlaps } from '../../shared/lots.js';
import { doorWalk } from '../../shared/door-access.js';

const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const um = x => Math.round(x*1e6);
function requireThat(ok,what) { if (!ok) throw new Error('City check failed: '+what); }
const rect = (g,b) => {
  const {i,j}=blockIJ(g,b), a=lotRect(g,i,j);
  return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,um(v)]));
};
const tables = ['lots','lot_titles','lot_delegations','title_events','property_ops','homesteads',
  'commerce_floor_rights','commerce_gifts','commerce_flats','commerce_leases','commerce_listings',
  'commerce_orders','commerce_offers','commerce_ledger','econ_leases'];

// Keep exact revisions, retired lots, title histories, held/claimed rights
// and non-grid lots too. Sort hashes, not private account data.
export function fingerprint(file) {
  requireThat(existsSync(file) && ['-wal','-journal'].every(s=>!existsSync(file+s) || statSync(file+s).size===0), 'use a closed checkpoint');
  const db = new DatabaseSync(file,{ readOnly:true });
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA temp_store=MEMORY; BEGIN');
    const ids=db.prepare("SELECT world_id FROM world_docs WHERE key='grid'").all();
    requireThat(ids.length===1, 'expected exactly one grid');
    const worldId=ids[0].world_id, w=new WorldDb({db,worldId}).loadWorld();
    requireThat(w && protectedStreets(w.grid),'unknown grid or sidewalk dimensions');
    const records={};
    const digestRows = sql => {
      const q = db.prepare(sql); q.setReadBigInts(true);
      const tags=[];
      for(const row of q.iterate()) tags.push(hash(Object.entries(row).map(([k,v])=>[k,typeof v,typeof v==='bigint'?String(v):v])));
      return hash(tags.sort());
    };
    for (const table of tables) records[table] = digestRows('SELECT * FROM '+table);
    records.buildingsAndFloors=digestRows("SELECT * FROM world_rows WHERE kind IN ('building','level')");
    records.layout=digestRows("SELECT * FROM world_docs WHERE key NOT LIKE '$%' AND key NOT IN ('version','cityControls')");
    const g=makeGrid(w.grid), restored=makeGrid(gridFromRoads(cityRoads(w.grid)));
    const lots=db.prepare("SELECT block, poly_json, area_twice, retired, lifecycle FROM lots WHERE world_id=?").all(worldId);
    const active=lots.filter(r=>r.retired==null && r.lifecycle!=='retired');
    const grid=active.filter(r=>Number.isInteger(r.block));
    requireThat(grid.length>0 && g.nx*g.nz>0,'empty lot inventory');
    const byBlock=new Map(), offsets=[];
    for(let b=0;b<g.nx*g.nz;b++) requireThat(hash(rect(g,b))===hash(rect(restored,b)),'block or sidewalk drift');
    let vertices=0;
    for(const row of grid){
      const a=rect(g,row.block),poly=JSON.parse(row.poly_json);
      requireThat(area(poly).twice===BigInt(row.area_twice),'parcel area');
      if(!byBlock.has(row.block))byBlock.set(row.block,[]);
      byBlock.get(row.block).push(poly);
      for (const p of poly){
        const offsetsAt=[p.x-a.x0,a.x1-p.x,p.z-a.z0,a.z1-p.z];
        requireThat(Math.min(...offsetsAt)>=0, 'lot extends into public space');
        offsets.push(hash(offsetsAt));vertices++;
      }
    }
    records.relativeLots=hash(offsets.sort());
    const net=worldRoads(w), set=cityRoadSet(w.grid,w.roads,undefined,w.cityControls);
    const nav=new Nav(w);
    requireThat(nav.dist.length===nav.N*nav.N && nav.dist.every(Number.isFinite),'disconnected city walk');
    checkCityAccess(w,w.cityControls);
    let doors=0,gates=0,buildings=0;
    const access=[];
    for(const b of w.buildings){
      if(!b||b.gone)continue;
      buildings++;
      const list=nav.acc[b.idx];
      requireThat(list?.length,'missing access');
      access.push([b.idx,addressOf(g,b.x,b.z),list.map(a=>[a.x,a.z,a.wx,a.wz,a.sx,a.sz,a.bx,a.bz,a.side,a.node,a.spur,a.y,a.via])]);
      if(!Number.isInteger(b.block))continue;
      const links=cityFrontages(g,b);
      requireThat(links.length===list.length && links.length===(b.type==='park'?4:1),'missing gate or door');
      for(const [i,f] of links.entries()){
        const a=list[i],q=net.nearest(a.bx,a.bz,g.hr+5);
        const section=sectionOf(net.profileOf(f.road));
        requireThat(q && q.id===f.road && um(q.dist)===um(g.hr+WALK_BAND) && q.dist>section.sidewalk.o0 &&
          q.dist<section.sidewalk.o1 && GROUND_Y===CURB_RISE,'walking band off sidewalk');
        requireThat(um(Math.hypot(f.edge.x-q.x,f.edge.z-q.z))===um(section.outer),'sidewalk seam');
        const end=landing(f,b.door?.w||2).map(p=>({x:um(p.x),z:um(p.z)}));
        requireThat(!(byBlock.get(b.block)||[]).some(poly=>overlaps(poly,end)),'public paving overlaps a lot');
        if(f.sill){
          const route=doorWalk(w,b);
          requireThat(route && !route.road && route.b.x===a.bx && route.b.z===a.bz &&
            route.a.x===a.x && route.a.z===a.z && f.sill.x===a.sx && f.sill.z===a.sz,'door/sidewalk mismatch');
          doors++;
        }else gates++;
      }
    }
    requireThat(doors>0 && set?.plans.size, 'empty street view');
    records.access=hash(access);
    records.walking=hash([nav.P,nav.dist,nav.pred,nav.stAcc.map(a=>[a.x,a.z,a.bx,a.bz,a.node])]);
    records.crossings=hash([...set.plans].map(([k,p])=>[k,p.crosswalks,p.diagonals,p.corners.map(c=>c.bands.sidewalk)]));
    return { records, counts:{lots:lots.length,active:active.length,grid:grid.length,vertices,buildings,doors,gates,
      cornerPairs:nav.dist.length,junctions:set.plans.size} };
  } finally { db.close(); }
}
export function compare(a,b) {
  requireThat(hash(a.counts)===hash(b.counts),'inventory changed');
  for(const k of Object.keys(a.records))requireThat(a.records[k]===b.records[k],k+' changed');
  return a.counts;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [before,after]=process.argv.slice(2);
  requireThat(before && after && before!==after,'supply separate before.db and after.db checkpoints');
  const result=compare(fingerprint(before),fingerprint(after));
  console.log('PASS · unchanged property and access:',result);
}
