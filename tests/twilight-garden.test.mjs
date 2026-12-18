// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { twilightGarden } from '../client/js/render/twilight-garden.js';

// Local heights are stretched by site placement (and inverted on vaults).
// Guard the high-count beds separately from the rare bubble vents.
const limits = {
  //             height       triangles (full, lite)
  veil:   [.9, 1.01, 2500, 800],
  bell:   [1.1, 1.23, 850, 480],
  polyp:  [.72, .83, 1000, 460],
  spring: [1.08, 1.22, 1400, 850],
  kelp:   [.9, 1.04, 900, 380],
  grass:  [.9, 1.04, 300, 120]
};

for (const lite of [false,true]) {
  const tier = lite ? 'lite' : 'full';
  test(`twilight garden: valid instanced ${tier} skins and rooted motion`, () => {
    const gardens = twilightGarden(lite);
    assert.deepEqual(Object.keys(gardens).sort(), Object.keys(limits).sort());
    for (const [name, g] of Object.entries(gardens)) {
      const [low, high, fullBudget, liteBudget] = limits[name];
      const {position, normal, shape} = g.attributes;
      assert.ok(g.isBufferGeometry && g.boundingSphere.radius > 0, name);
      assert.ok(g.index.array instanceof Uint16Array, name);
      assert.ok(g.index.count/3 <= (lite ? liteBudget : fullBudget), name);
      for (const [key, size] of Object.entries({position:3, normal:3, shape:2, color:3})) {
        const attr = g.getAttribute(key);
        assert.equal(attr.itemSize, size);
        assert.equal(attr.count, position.count);
        assert.ok(attr.array.every(Number.isFinite), name+' '+key);
      }
      const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
      for (let i = 0; i < g.index.count; i += 3) {
        a.fromBufferAttribute(position,g.index.getX(i));
        b.fromBufferAttribute(position,g.index.getX(i+1));
        c.fromBufferAttribute(position,g.index.getX(i+2));
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12, name+' collapsed triangle');
      }
      assert.ok(shape.array.every(w => w >= 0 && w <= 1), name);
      let bend = 0, light = 0;
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(a.fromBufferAttribute(normal,i).length()-1) < 1e-5, name);
        if (position.getY(i) <= 0) assert.equal(shape.getX(i),0,name+' detached root');
        bend = Math.max(bend,shape.getX(i));
        light = Math.max(light,shape.getY(i));
      }
      assert.ok(bend >= (name==='spring' ? .1 : .8) && light > 0, name);
      g.computeBoundingBox();
      const {min, max} = g.boundingBox;
      assert.ok(min.y < 0 && max.y >= low && max.y <= high, name);
      g.dispose();
    }
  });

  test(`twilight garden: ${tier} bubble emitter sits inside the central aperture`, () => {
    const gardens = twilightGarden(lite);
    const mat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const spring = new THREE.Mesh(gardens.spring,mat);
    const ray = new THREE.Raycaster(new THREE.Vector3(0,1.4,0),new THREE.Vector3(0,-1,0));
    const [floor] = ray.intersectObject(spring);
    assert.ok(floor && floor.point.y < .56);
    // Probe the rim in four directions, not just the unobstructed axis.
    for (const [x,z] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      ray.set(new THREE.Vector3(0,.69,0), new THREE.Vector3(x,0,z));
      const [wall] = ray.intersectObject(spring);
      assert.ok(wall && wall.distance > .105 && wall.distance < .235);
    }
    mat.dispose();
    for (const g of Object.values(gardens)) g.dispose();
  });
}
