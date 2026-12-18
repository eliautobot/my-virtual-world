// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Vector3 } from 'three';
import { bathyalAnimal } from '../client/js/render/bathyal-fauna.js';
import { twilightAnimal } from '../client/js/render/twilight-visitors.js';

function vertices(g, accept) {
  const { position:p, color:c } = g.attributes;
  const indices = [];
  for (let i=0; i<p.count; i++) {
    if (accept(p.getX(i),p.getY(i),p.getZ(i),c.getX(i),c.getY(i),c.getZ(i))) indices.push(i);
  }
  return indices;
}

for (const lite of [false,true]) {
  test(`isopod ${lite?'lite':'near'}: planted toes cancel translation, lift in sequence and support both sides`, () => {
    const { geometry:g, animate } = bathyalAnimal('isopod',lite);
    const p = g.attributes.position;
    const feet = vertices(g,(x,y)=>y===0);
    assert.equal(feet.length,14);
    const left = feet.filter(i=>p.getX(i)<0).sort((a,b)=>p.getZ(b)-p.getZ(a));
    const right = feet.filter(i=>p.getX(i)>0).sort((a,b)=>p.getZ(b)-p.getZ(a));
    assert.equal(left.length,7);
    const last = new Map(), lifted = new Set();
    for (let frame=0; frame<=180; frame++) {
      const distance = frame*.001;
      animate(distance,frame<75 ? .26 : .95,0,.6,frame/60);
      for (const side of [left,right]) {
        let support = 0;
        for (const i of side) {
          const y = p.getY(i);
          assert.ok(y>=0);
          if (y===0) {
            support++;
            const worldZ = distance + p.getZ(i);
            if (last.has(i)) assert.ok(Math.abs(last.get(i)-worldZ)<1e-6, 'no skating');
            last.set(i,worldZ);
          } else {
            last.delete(i);
            if (y>.03) lifted.add(i);
          }
        }
        assert.ok(support>=3 && support<=6);
      }
      for (let j=0; j<7; j++) {
        assert.ok(p.getY(left[j])===0 || p.getY(right[j])===0, 'left/right alternate');
      }
    }
    assert.equal(lifted.size,14);
    const antenna = vertices(g,(x,y,z)=>z>.43);
    animate(.18,0,0,0,0);
    const probe = antenna.map(i=>p.getX(i));
    animate(.18,0,0,0,1);
    assert.ok(antenna.some((i,k)=>Math.abs(p.getX(i)-probe[k])>.03));
    assert.ok(feet.every(i=>p.getY(i)===0));
    g.dispose();
  });
}

test('sunfish: eyes and mouth lead in +Z; dorsal and anal foils scull together, clavus trails', () => {
  const { geometry:g, animate } = twilightAnimal('sunfish');
  const p = g.attributes.position;
  const pigment = new Color(0x02050c).multiplyScalar(.94);
  const pupils = vertices(g,(x,y,z,r,green,b)=>Math.abs(r-pigment.r)+Math.abs(green-pigment.g)+Math.abs(b-pigment.b)<1e-6);
  const lips = vertices(g,(x,y,z)=>z>.49);
  const clavus = vertices(g,(x,y,z)=>z<-.48);
  const top = vertices(g,(x,y)=>y>.76)[0], bottom = vertices(g,(x,y)=>y<-.72)[0];
  assert.equal(pupils.length,2);
  assert.ok(lips.length && clavus.length);
  const sweep = [];
  for (let i=0; i<32; i++) {
    animate(i*.1,1,0,0);
    assert.ok(pupils.every(j=>p.getZ(j)>.31));
    assert.ok(lips.every(j=>p.getZ(j)>.46));
    assert.ok(clavus.every(j=>p.getZ(j)<-.45));
    const upper = p.getX(top), lower = p.getX(bottom);
    assert.ok(Math.abs(upper-lower)<.11);
    sweep.push(upper);
  }
  assert.ok(Math.min(...sweep)<-.21 && Math.max(...sweep)>.21);
  g.dispose();
});

for (const [id,make] of [['dumbo',bathyalAnimal],['lionfish',twilightAnimal]]) {
  test(`${id}: close anatomy is bounded and seekable; lite always wins`, () => {
    const { geometry:g, animate } = make(id,false,true);
    assert.ok(g.index.count/3>11000 && g.index.count/3<=25000);
    const lite = make(id,true,true).geometry;
    assert.ok(lite.index.count/3<=4000);
    lite.dispose();
    const { position:p, normal:n, glow } = g.attributes;
    const v = new Vector3();
    assert.ok(glow.array.every(x=>x===0));
    assert.ok(g.index.array.every(i=>i<p.count));
    const eye = vertices(g,(x,y,z,r,green,b)=>z>.11 && r<.01 && green<.012 && b<.025 && Math.abs(x)>.17);
    const rest = p.array.slice();
    animate(.71,.7,.5,.4);
    const pose = p.array.slice();
    if (id==='dumbo') {
      assert.ok(eye.length);
      assert.ok(eye.some(i=>Math.abs(p.getY(i)-rest[3*i+1])>.002),'moving pupil');
    }
    for (let frame=0; frame<24; frame++) {
      animate(frame*.187,1,frame%2 ? 1 : -1,frame%3 ? 1 : 0);
      for (let i=0; i<p.count; i++) {
        assert.ok(g.boundingSphere.containsPoint(v.fromBufferAttribute(p,i)));
        assert.ok(Math.abs(v.fromBufferAttribute(n,i).lengthSq()-1)<1e-5);
      }
    }
    animate(.71,.7,.5,.4);
    assert.deepEqual(p.array,pose);
    g.dispose();
  });
}
