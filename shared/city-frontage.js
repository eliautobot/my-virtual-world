// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Derive a building's public street and walk from its existing block and
// entrance. Never snap the building to a different parcel or the nearest road.
import { SIDE_N, bandPoint, blockIJ, blockAt, rotToSide, lotRect } from './city.js';
import { doorPoints, gatePoints } from './building.js';
import { bRot, toWorld } from './geom.js';

export function cityFrontages(g, b) {
  if (!b || b.gone || b.base !== undefined) return [];
  const block = Number.isInteger(b.block) ? blockIJ(g,b.block) : blockAt(g,b.x,b.z);
  if (!block) return [];
  const { i,j } = block, bounds = lotRect(g,i,j);
  const path = (entry,side) => {
    const p = toWorld(b,entry.outside.x,entry.outside.z);
    const inside = toWorld(b,entry.inside.x,entry.inside.z);
    const band = bandPoint(g,i,j,side,p.x,p.z);
    const road = ['grid-s'+(j+1),'grid-a'+(i+1),'grid-s'+j,'grid-a'+i][side];
    const edge = [{x:band.x,z:bounds.z1},{x:bounds.x1,z:band.z},{x:band.x,z:bounds.z0},{x:bounds.x0,z:band.z}][side];
    const access = { x:p.x,z:p.z,i,j,side,bx:band.x,bz:band.z,lx:entry.inside.x,lz:entry.inside.z,wx:inside.x,wz:inside.z,b:b.idx };
    let sill = null;
    if (entry.sill) {
      sill = toWorld(b,entry.sill.x,entry.sill.z);
      access.sx=sill.x; access.sz=sill.z;
    }
    return { road, access, sill, edge, band, normal:SIDE_N[side] };
  };
  if (b.type !== 'park') return [path(doorPoints(b),rotToSide(b.rot || 0))];
  return gatePoints(b).map(entry => {
    const [x,z] = SIDE_N[entry.k], r=bRot(b), c=Math.cos(r), s=Math.sin(r);
    const nx=x*c+z*s, nz=-x*s+z*c;
    return path(entry, Math.abs(nz)>Math.abs(nx) ? (nz>0?0:2) : (nx>0?1:3));
  });
}

// The public half of the entrance walk. No extension into another lot.
export function landing(front,width) {
  const { edge,band,normal:[x,z] }=front, w=Math.min(1.35,width/2);
  return [ [edge,-w], [edge,w], [band,w], [band,-w] ]
    .map(([p,q]) => ({ x:p.x+z*q, z:p.z-x*q }));
}
