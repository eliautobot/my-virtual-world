// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { trenchAnimal } from '../client/js/render/trench-visitors.js';

for (const tier of ['lite','hero','ultra']) {
  test('Sea pig '+tier+': continuous skin and planted soles through the stride',()=>{
    const { geometry:g, animate } = trenchAnimal('scotoplanes',tier==='lite',tier!=='hero');
    const { position, normal } = g.attributes;
    const p = position.array, index = g.index.array;
    assert.equal(g.groups.length,0);
    const triangles = index.length/3;
    if (tier==='lite') assert.ok(triangles<=4000,'lite takes precedence over ultra');
    if (tier==='ultra') assert.ok(triangles>13000 && triangles<24000);

    // Every edge has an oppositely wound neighbour, including the seams
    // from the square body cutouts to the round podia.
    const edges = new Set();
    for (let i=0;i<index.length;i+=3) for (let j=0;j<3;j++) {
      const a = index[i+j], b = index[i+(j+1)%3];
      edges.add(a*position.count+b);
    }
    assert.equal(edges.size,index.length);
    for (const key of edges) {
      assert.ok(edges.has((key%position.count)*position.count+Math.floor(key/position.count)));
    }

    const soles = [];
    for (let i=0;i<p.length;i+=3) if (p[i+1]===0) soles.push(i);
    assert.ok(soles.length>=14);
    const previous = p.slice();
    for (let j=0;j<=24;j++) {
      animate(j/24,1,0,j%2,j*.57);
      let contacts = 0;
      for (const i of soles) if (p[i+1]===0) {
        contacts++;
        if (j && previous[i+1]===0) {
          assert.equal(p[i],previous[i]);
          assert.ok(Math.abs(previous[i+2]-p[i+2]-.14/24)<1e-6);
        }
      }
      assert.ok(contacts>=soles.length/2 && contacts<soles.length);
      assert.ok(normal.array.every(Number.isFinite));
      for (let i=0;i<p.length;i+=3) {
        assert.ok(p[i+1]>=0);
        assert.ok(p[i]**2+p[i+1]**2+p[i+2]**2<g.boundingSphere.radius**2);
      }
      previous.set(p);
    }
    g.dispose();
  });
}

test('Sea pig: idle tissues move without advancing the stride clock',()=>{
  const { geometry:g, animate } = trenchAnimal('scotoplanes',false,true);
  const p = g.attributes.position.array;
  animate(.25,0,0,0,1);
  const rest = p.slice();
  animate(.25,0,0,0,3);
  let respiration = 0;
  for (let i=0;i<p.length;i+=3) {
    if (!rest[i+1]) assert.deepEqual(p.subarray(i,i+3),rest.subarray(i,i+3));
    if (rest[i+1]>.35 && Math.abs(rest[i+2])<.09) {
      respiration = Math.max(respiration,Math.abs(rest[i+1]-p[i+1]));
    }
  }
  assert.ok(respiration>.01);
  animate(.25,0,0,0,1);
  assert.deepEqual(p,rest);
  g.dispose();
});
