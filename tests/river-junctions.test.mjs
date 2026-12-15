// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Island, defaultIsland, CHUNK_M, lakeQ } from '../shared/terrain.js';
import { cascadeBed } from '../client/js/render/falls.js';

// Detached meanders, a mouth beside cascade steps, and a receiver higher
// than its branch outside the old distance threshold. No saved world needed.
const fixtures = ['abc', 'reach3', 'reach5', 'reach16', 'reach40', 'reach64'].map(seed => new Island(defaultIsland({ seed })));

test('tributaries meet only their recorded receiver at its post-waterfall level, on both terrain grids', () => {
  let mouths = 0;
  for (const I of fixtures) {
    const beds = [25, 50].map(n => cascadeBed(I, CHUNK_M / n));
    for (const R of I.rivers) {
      const M = I.rivers.find(r => r.id === R.mouth);
      if (!M) continue;
      mouths++;
      const end = R.pts.at(-1), label = I.p.seed + ':' + R.id;
      assert.ok(M.pts.some(q => q.x === end.x && q.z === end.z && q.y === end.y), label);
      for (let i = 1; i < R.pts.length; i++) {
        const a = R.pts[i - 1], b = R.pts[i];
        assert.ok(b.s > a.s && b.y <= a.y, label);
        if (b.s < end.s - 55) continue;
        for (let j = 0; j <= 20; j++) {
          const t = j / 20, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
          assert.ok(I.waterAt(x, z), label + ' dry simulation channel');
          for (const bed of beds) assert.ok(bed(x, z) < y, label + ' ground through ribbon');
        }
      }
    }
  }
  assert.ok(mouths >= fixtures.length);
});

test('tarn notches stay wet up to the lip; waterfalls and their pool exits stay aligned', () => {
  for (const I of fixtures) {
    const bed = cascadeBed(I, CHUNK_M / 25);
    for (const R of I.rivers) {
      const [a, lip] = R.pts;
      const t = I.lakes.find(k => k.tarn && lakeQ(k, a.x, a.z) < 1);
      assert.equal(a.y, t.level);
      assert.equal(lip.y, t.level);
      for (let j = 0; j < 10; j++) {
        const x = a.x + (lip.x - a.x) * j / 10, z = a.z + (lip.z - a.z) * j / 10;
        assert.ok(I.height(x, z) < t.level);
        assert.ok(I.waterAt(x, z));
      }
      for (const d of R.drops) {
        const pool = I.lakes.find(k => k.id === d.pool), foot = R.pts[d.j];
        assert.equal(R.pts[d.i].y, d.y);
        assert.equal(foot.y, pool.level);
        assert.ok(R.falls.includes(d.j));
        for (const q of R.pts) if (q.s > foot.s + pool.r && q.s < foot.s + 2 * pool.r + 15) {
          assert.ok(I.waterAt(q.x, q.z));
          assert.ok(bed(q.x, q.z) < q.y);
        }
      }
    }
  }
});

test('high falls retain the upstream cliff but not a two-cell wall around the basin', () => {
  let count = 0;
  for (const I of fixtures) for (const R of I.rivers) for (const d of R.drops) {
    if (d.F < 100) continue;
    const k = I.lakes.find(p => p.id === d.pool);
    for (const side of [-1, 1]) {
      const h = r => I.height(k.x - side * r * d.dz, k.z + side * r * d.dx);
      assert.ok(h(k.r + 8) < k.level + d.F * 0.45, k.id);
      count++;
    }
  }
  assert.ok(count > 10);
});

test('swimmers follow a descending reach through the overlapping pool apron',()=>{
  let count=0;
  for(const I of fixtures)for(const R of I.rivers)for(const d of R.drops){
    const k=I.lakes.find(p=>p.id===d.pool),foot=R.pts[d.j];
    for(let i=d.j;i<R.pts.length-1&&R.pts[i].s<foot.s+k.r*2.5;i++){
      const a=R.pts[i],b=R.pts[i+1];
      if(a.s<foot.s+k.r)continue;
      for(let j=0;j<12;j++){
        const t=j/12,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,s=lakeQ(k,x,z);
        if(s<1||s>=1.44)continue;
        const r=I.riverAt(x,z);
        if(r?.river!==R.id||r.level>=k.level||I.height(x,z)>=r.level)continue;
        const w=I.waterAt(x,z);
        assert.equal(w.kind,'river');assert.equal(w.level,r.level);count++;
      }
    }
  }
  assert.ok(count>50);
});
