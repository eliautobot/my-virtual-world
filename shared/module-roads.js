// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Access to the protected city is by an existing, open intersection on
// the perimeter. An unconstrained nearest-point projection would invent
// mid-block intersections, sometimes on the wrong side of a property.
import { RoadNetwork } from './roads.js';
import { makeGrid } from './city.js';
import { cityRoads, protectedStreets, worldRoads, isCityRoad } from './city-roads.js';

const cached = new WeakMap();
export function moduleRoads(world, island, { remove = [], cityOnly = false } = {}) {
  const ids = new Set(remove.map(r => r.id));
  const roads = ids.size ? (world.roads || []).filter(r => !ids.has(r.id)) : world.roads;
  if (!protectedStreets(world.grid)) return ids.size ? RoadNetwork.fromJSON(roads) : island;
  const prev = cached.get(world), key = [...ids].sort().join(',') + ':' + cityOnly;
  if (prev && prev.grid===world.grid && prev.roads===world.roads && prev.controls===world.cityControls &&
      prev.island===island && prev.key===key) return prev.net;
  const outside = ids.size || !island ? RoadNetwork.fromJSON(roads || []) : island;
  const full = worldRoads({ ...world, roads });
  const g = makeGrid(world.grid), targets = [];
  const names = new Map(cityRoads(world.grid).map(r => [r.id,r.name]));
  for (let i=0; i<=g.nx; i++) for (let j=0; j<=g.nz; j++) {
    const sx = i===0 ? -1 : i===g.nx ? 1 : 0, sz = j===0 ? -1 : j===g.nz ? 1 : 0;
    // Corners have no sidewalk on one side. Don't commandeer a live
    // junction, including a junction with hand-tuned turn restrictions.
    if ((!sx && !sz) || (sx && sz)) continue;
    const x = g.X[i], z = g.Z[j], av='grid-a'+i, st='grid-s'+j;
    if (outside.nearest(x,z,5) || world.cityControls?.some(c => c.key.startsWith(av+'+'+st+'@'))) continue;
    targets.push({ x,z,sx,sz,id:sx?av:st,name:names.get(av)+' × '+names.get(st) });
  }
  const net = {
    profiles:full.profiles, get:id => full.get(id), cityOnly,
    obstacle:(x,z,max) => full.nearest(x,z,max),
    corridorHits:(...args) => full.corridorHits(...args),
    target:p => p && targets.find(q => Math.hypot(p.x-q.x,p.z-q.z)<.01),
    nearest(x,z,max=50) {
      let best = cityOnly ? null : outside.nearest(x,z,max);
      for (const p of targets) {
        const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
        if (d>max || (best && d>=best.dist)) continue;
        if (d>2 && dx*p.sx+dz*p.sz<Math.max(18,d*.63)) continue;
        best={...p,dist:d};
      }
      return best;
    },
  };
  cached.set(world,{ grid:world.grid,roads:world.roads,controls:world.cityControls,island,key,net });
  return net;
}

// Square off the approach well before the curb, leaving room for a corner
// radius and a level, pedestrian-friendly connection. Never extend the grid.
export function squareCityApproach(P, roads) {
  if (!P?.length || !roads?.target) return P;
  const p=roads.target(P.at(-1));
  if (!p || !isCityRoad(p.id)) return P;
  let start=P.at(-2), dx=start.x-p.x, dz=start.z-p.z;
  let along=dx*p.sx+dz*p.sz, side=Math.abs(dx*p.sz-dz*p.sx);
  if (along>=26 && side<1.0) return P;
  const first=P[0];
  if (along<46 && P.length>2) {
    start=first; dx=start.x-p.x; dz=start.z-p.z;
    along=dx*p.sx+dz*p.sz; side=Math.abs(dx*p.sz-dz*p.sx);
  }
  if (along<46) return null;
  const length = Math.min(54,along*.54);
  const corner={x:p.x+p.sx*length,z:p.z+p.sz*length};
  if (side>1) corner.r=Math.min(24,(length-18)/Math.tan(Math.atan2(side,along-length)/2));
  if (corner.r && corner.r<10) return null;
  const out=[...(start===first?[first]:P.slice(0,-1)),corner,{x:p.x,z:p.z}];
  if (P.steep) out.steep=P.steep;
  return out;
}
