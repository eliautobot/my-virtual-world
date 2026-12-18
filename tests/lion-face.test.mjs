// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { twilightAnimal } from '../client/js/render/twilight-visitors.js';

// Follow indexed edges from the trunk, not just proximity at rest: discs
// slightly intersecting the flank can still lift clear when the fish turns.
function closedSkin(g) {
  const p = g.attributes.position, idx = g.index.array;
  const adjacent = Array.from({length:p.count},()=>[]);
  for (let i=0; i<idx.length; i+=3) {
    for (let j=0; j<3; j++) adjacent[idx[i+j]].push(idx[i+(j+1)%3]);
  }
  const skin = new Set([0]);
  for (const a of skin) {
    const edges = adjacent[a];
    assert.equal(new Set(edges).size,edges.length,'no doubled skin triangles');
    for (const b of edges) {
      assert.ok(adjacent[b].includes(a),'every edge has an opposing face');
      skin.add(b);
    }
  }
  return skin;
}

for (const [cut,lite,ultra] of [['lite',true,false],['standard',false,false],['close',false,true]]) {
  test('lionfish '+cut+': sockets and jaws share a closed, animated skin', () => {
    const {geometry:g,animate} = twilightAnimal('lionfish',lite,ultra);
    assert.ok(g.index.count/3 < 24000 && !g.groups.length);
    const skin = closedSkin(g), {position:p,color:c,normal:n} = g.attributes;
    const eyes = [[],[]], glints = [[],[]], lips = [];
    for (let i=0; i<p.count; i++) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      if (z>.48) lips.push(i);
      if (y<.035 || y>.105 || z<.315 || z>.39 || Math.abs(x)<.05) continue;
      const side = x>0 ? 1 : 0;
      if (c.getX(i)<.01 && c.getY(i)<.01 && c.getZ(i)<.02) eyes[side].push(i);
      if (c.getY(i)>.99 && c.getZ(i)>.99) glints[side].push(i);
    }
    for (const region of [...eyes,...glints,lips]) {
      assert.ok(region.length>=8);
      assert.ok(region.every(i=>skin.has(i)),'detached eye, glint or lip');
    }
    const rest = p.array.slice();
    const point = i => new Vector3().fromBufferAttribute(p,i);
    const centers = () => glints.map(ids=>ids.reduce((v,i)=>v.add(point(i)),new Vector3()).divideScalar(ids.length));
    const [left,right] = centers(), width = left.distanceTo(right);
    for (let k=0; k<18; k++) {
      animate(k*.17,1,k%2 ? 1 : -1,k%3 ? 1 : 0);
      const [a,b] = centers();
      assert.ok(Math.abs(a.distanceTo(b)-width)<1e-5,'one eye moving independently');
      for (const ids of [...eyes,...glints]) for (const i of ids) {
        assert.equal(p.getY(i),rest[3*i+1],'eye inherited beard or fin sway');
        assert.ok(n.getX(i)*Math.sign(rest[3*i])>.2,'inverted eye');
      }
    }
    g.dispose();
  });
}
