// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSurface } from '../client/js/render/animal-surface.js';
import { animalMaterial } from '../client/js/render/animal-light.js';
import { twilightAnimal } from '../client/js/render/twilight-visitors.js';
import { trenchAnimal } from '../client/js/render/trench-visitors.js';
import { shelfAnimal } from '../client/js/render/shelf-visitors.js';
import { midnightAnimal } from '../client/js/render/midnight-visitors.js';

const covered={lionfish:twilightAnimal,hatchet:midnightAnimal,coelacanth:midnightAnimal,
  batfish:shelfAnimal,scotoplanes:trenchAnimal};
for(const [id,make] of Object.entries(covered)){
  test(id+': relief follows the trunk through poses, leaving attachments untouched',()=>{
    for(const tier of [0,1,2]){
      const {geometry:g,animate}=make(id,tier===0,tier===2);
      assert.equal(bindSurface(id,g),true);
      const attr=g.attributes.skinRest,ix=g.index.array;
      assert.equal(attr.count,g.attributes.position.count);
      const a=attr.array.slice();
      assert.ok(a.every(Number.isFinite));
      let covered=0,bare=0;
      for(let i=0;i<attr.count;i++){
        const weight=attr.getZ(i);
        assert.ok(weight>=0 && weight<=1);
        if(weight>.61)covered++;
        if(!attr.getW(i))bare++;
      }
      assert.ok(covered>30 && bare>90);
      for(let k=0;k<ix.length;k+=3){
        const coat=attr.getW(ix[k]);
        assert.equal(coat,attr.getW(ix[k+1]));
        assert.equal(coat,attr.getW(ix[k+2]));
      }
      animate(1,.8,-.47,.16,4);
      animate(2.1,.67,.32,.6,5.1);
      assert.deepEqual(attr.array,a);
      g.dispose();
    }
  });
}
test('detail is opt-in and has the same two-sampler budget',()=>{
  const plain=animalMaterial(),detailed=animalMaterial(true);
  assert.doesNotMatch(plain.vertexShader,/skinRest/);
  assert.match(detailed.fragmentShader,/fwidth\(p\)/);
  assert.equal(detailed.fragmentShader.match(/uniform\s+(?:highp\s+)?sampler\w+/g).length,2);
  assert.equal(bindSurface('sunfish',{}),false);
  plain.dispose();detailed.dispose();
});
