// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// Keep one draw per effect for the island, not one per waterfall. Build immutable near/distant
// index ranges once; only change the active prefix when crossing a distance band. No per-frame
// particle uploads or geometry disposal. Far ranges sample the *same* arc and endpoints.
export function curtainGrid(first, cols, rows, out, step = 1) {
  // Keep the flat inlet and lip. Decimate the arc itself, including the short last interval.
  for (let r = 0; r < rows - 1;) {
    const next = r < 2 ? r + 1 : Math.min(rows - 1, r + step);
    const jump = (next - r) * (cols + 1);
    for (let c = 0; c < cols; c += step) {
      const a = first + r * (cols + 1) + c, b = a + Math.min(step, cols - c);
      out.push(a, a + jump, b, b, a + jump, b + jump);
    }
    r = next;
  }
}

export class FallBatch {
  constructor(mesh, ranges, key, radius, far = null) {
    const geo = mesh.geometry;
    this.mesh = mesh; this.key = key;
    this.radius = radius;
    // Point batches use indexed rendering too, so even sparse selections take one draw.
    if (!geo.index) {
      const count = geo.attributes.position.count;
      const I = count > 65535 ? Uint32Array : Uint16Array;
      geo.setIndex(new THREE.BufferAttribute(I.from({ length: count }, (_, i) => i), 1));
    }
    const idx = geo.index;
    idx.setUsage(THREE.DynamicDrawUsage);
    const farKey = key === 'rock' ? 'rockFar' : 'far';
    const source = idx.array.slice(), distant = far ? new source.constructor(far) : null;
    this.ranges = ranges.map(([drop, start, end]) => ({
      drop, active: 1,
      near: source.subarray(start[key], end[key]),
      far: distant?.subarray(start[farKey], end[farKey])
    }));
    this.last = new THREE.Vector3(Infinity, Infinity, Infinity);
  }

  update(position) {
    if (this.last.distanceToSquared(position) < 144) return;
    this.last.copy(position);
    let changed = false;
    for (const r of this.ranges) {
      const d = r.drop;
      // A tier or cascade can land tens of metres from the lip. Use the whole height,
      // and let the shader fade to zero well before any point is dropped from the batch.
      const limit = this.radius + (r.active === 1 ? 30 : 0);
      const dy = Math.max(0, Math.abs(position.y - d.y + d.F*.5) - d.F*.5);
      const d2 = (position.x-d.x)**2 + (position.z-d.z)**2 + dy*dy;
      const next = d2 < limit*limit ? 1 : r.far ? 2 : 0;
      if (r.active !== next) { r.active = next; changed = true; }
    }
    if (!changed) return;
    const geo = this.mesh.geometry, idx = geo.index;
    let count = 0;
    for (const r of this.ranges) {
      if (!r.active) continue;
      const span = r.active === 1 ? r.near : r.far;
      idx.array.set(span, count); count += span.length;
    }
    this.mesh.visible = count > 0;
    geo.setDrawRange(0, count);
    if (count) {
      idx.clearUpdateRanges();
      idx.addUpdateRange(0, count);
      idx.needsUpdate = true;
    }
  }
}

// A 1.6 m rock step can be narrower than a tile cell. Keep the thin ribbons of turbulent
// run-out on the visible terrain using the exact diagonal in Terrain.indexFor. No physics,
// height, navigation or editor ownership rules change. Grid cache lives only for this fit.
export function cascadeBed(island, cell) {
  const samples = new Map();
  const h = (x,z) => {
    const key = x * 1048576 + z;
    if (!samples.has(key)) samples.set(key, island.height(x*cell,z*cell));
    return samples.get(key);
  };
  return (x,z) => {
    const i = Math.floor(x/cell), j = Math.floor(z/cell);
    const u = x/cell-i, v = z/cell-j;
    const b = h(i+1,j), c = h(i,j+1);
    return u+v <= 1 ? b*u + c*v + h(i,j)*(1-u-v) : b*(1-v) + c*(1-u) + h(i+1,j+1)*(u+v-1);
  };
}

/** Re-evaluate just the river's bed where a sculpt/pond stroke was added or undone.
 * Multiple changes in one event can overlap; upload the union once. */
export function refreshRiverBed(geo, island, changes) {
  const edits = changes.filter(e => e.kind !== 'clear' && e.kind !== 'plant');
  if (!edits.length) return false;
  const { position, aBed } = geo.attributes;
  let first = position.count, last = -1;
  // Bound multi-stroke work for large restores.
  const all = edits.length > 32;
  for (let i=0; i<position.count; ++i) {
    const x = position.getX(i), z = position.getZ(i);
    if (!all) {
      let hit = false;
      for (const e of edits) {
        if (Math.abs(x-e.x) < e.r*1.6 && Math.abs(z-e.z) < e.r*1.6) { hit=true; break; }
      }
      if (!hit) continue;
    }
    const y = Math.fround(island.height(x,z)-position.getY(i));
    if (aBed.getX(i) === y) continue;
    aBed.setX(i,y);
    first = Math.min(first,i); last = i;
  }
  if (last >= first) {
    aBed.addUpdateRange(first,last-first+1);
    aBed.needsUpdate = true;
  }
  return last >= first;
}

/** Ground-conforming rock follows local terrain edits; fixed lip interiors keep the water's height.
 * Derive each update from the immutable original, so undo never accumulates floating-point drift. */
export function refreshRockBed(geo,anchors,bedAt,changes,fullIndex=geo.index){
 const edits=changes.filter(e=>e.kind!=='clear'&&e.kind!=='plant');if(!edits.length)return false;
 const p=geo.attributes.position;let first=p.count,last=-1;
 for(let i=0;i<p.count;i++){
  const weight=anchors[i*3+2];if(!weight)continue;const x=p.getX(i),z=p.getZ(i);
  if(edits.length<=32&&!edits.some(e=>Math.abs(x-e.x)<e.r*1.6+6&&Math.abs(z-e.z)<e.r*1.6+6))continue;
  const y=Math.fround(anchors[i*3]+(bedAt(x,z)-anchors[i*3+1])*weight);if(y===p.getY(i))continue;
  p.setY(i,y);first=Math.min(first,i);last=i;
 }
 if(last<first)return false;
 p.addUpdateRange(first*3,(last-first+1)*3);p.needsUpdate=true;
 const active=geo.index;try{geo.index=fullIndex;geo.computeVertexNormals();}finally{geo.index=active;}
 geo.computeBoundingSphere();return true;
}
