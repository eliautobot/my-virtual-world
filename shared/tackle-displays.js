// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The saved plan stays authoritative for collisions, approach slots and item IDs. Early docks used
// generic shop shelves, including the board along the rear wall; dress these in place, too.
import { CATALOG } from './catalog.js';

const names = {
  rod: 'Fishing rods', reel: 'Reels', line: 'Line & leaders', hook: 'Hooks',
  bait: 'Bait & lures', lure: 'Artificial lures', dive: 'Dive gear', boat: 'Boat upgrades', sell: 'Fish market',
};
const kinds = { checkout:'fish_counter', display:'bait_fridge', bait_fridge:'bait_fridge',
  fish_counter:'fish_counter', rod_rack:'rod_rack', lure_wall:'lure_wall', shop_shelf:'rod_rack' };
const rows = [
  ['rod','reel','bait','dive','rod','reel','line','boat'],
  ['line','hook','boat','rod','line','hook','bait','reel'],
  ['rod','reel','line','hook','dive','boat','rod','bait'],
];

export function tackleDisplays(items) {
  const list = items.filter(it => Object.hasOwn(kinds,it.t) && !it.m && !it.on?.length);
  const shelves = list.filter(it => it.t === 'shop_shelf');
  const rear = shelves.length > 1 ? Math.min(...shelves.map(it => it.z)) : null;
  const out = list.map(it => {
    const kind = it.t==='shop_shelf' && it.z===rear ? 'lure_wall' : kinds[it.t];
    return { it, kind, section:kind==='fish_counter' ? 'sell' : 'bait', variant:0 };
  });
  // Aisles run from the entrance to the back, with matching pairs across the central walk.
  const racks = out.filter(e=>e.kind==='rod_rack');
  const depths = [...new Set(racks.map(e=>e.it.z))].sort((a,b)=>b-a);
  for (const [i,z] of depths.entries()) {
    const row = racks.filter(e=>e.it.z===z).sort((a,b)=>Math.abs(a.it.x)-Math.abs(b.it.x) || a.it.x-b.it.x);
    row.forEach((e,k)=>{ e.section=rows[i%rows.length][k%8]; e.variant=(i+Math.floor(k/2))%2; });
  }
  const wall = out.filter(e=>e.kind==='lure_wall').sort((a,b)=>a.it.x-b.it.x);
  wall.forEach((e,i)=>{ e.section=i<wall.length/2?'bait':'lure'; e.variant=i%2; });
  for (const e of out) e.name=names[e.section];
  return out;
}

// Local coordinates and yaw (radians, +Z forward). Prefer the face in front in a narrow aisle;
// measuring from the edge rather than the origin also makes the ends of the counter usable.
export function displayAt(items, x, z, yaw, displays = tackleDisplays(items)) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best=null, score=Infinity;
  for (const e of displays) {
    const it=e.it, dx=it.x-x, dz=it.z-z, c=Math.cos(it.r||0), s=Math.sin(it.r||0);
    const u=-dx*c+dz*s, v=-dx*s-dz*c, [a,b,w,h]=CATALOG[it.t].rect;
    if (e.kind==='lure_wall' && v < 0) continue;
    const d=Math.hypot(Math.max(a-u,0,u-w), Math.max(b-v,0,v-h));
    if (d>1.28) continue;
    const facing=Number.isFinite(yaw)?(dx*Math.sin(yaw)+dz*Math.cos(yaw))/Math.max(.01,Math.hypot(dx,dz)):0;
    const rank=d+.18*Math.abs(u)-.42*facing;
    if (rank<score) { best={...e,d}; score=rank; }
  }
  return best;
}
