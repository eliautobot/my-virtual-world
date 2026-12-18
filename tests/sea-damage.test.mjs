// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { DIVE_SPECIES } from '../shared/dive-catch.js';
import { HARVEST_SPECIES, partsFor } from '../shared/dive-parts.js';
import { SeaFight, animalId, constitution, large, power } from '../client/js/player/sea-fight.js';
import { available, focusFish } from '../client/js/player/tide-line.js';
import { closeTarget } from '../client/js/player/dive-close.js';
import { DiveBlood } from '../client/js/render/dive-blood.js';

const actor={body:{x:0,y:-10,z:0},dir:{x:0,y:0,z:1}};
const open=()=>true;
const roster=new Map([...DIVE_SPECIES,...HARVEST_SPECIES,
  {id:'jelly',min:.4,max:.62},{id:'jellyfish',min:.4,max:.76},
  {id:'reef-crab',min:.21,max:.47}].map(s=>[s.id,s]));

test('all catalogued body sizes can be aimed at, struck and killed; only large bodies have parts',()=>{
  for(const {id,min,max} of roster.values())for(const span of new Set([min,max])){
    const giant=['giant-squid','crab','octopus','angler','moray'].includes(id);
    const f={span,species:id==='giant-squid'?'squid':id,giant,fade:1,swam:10,drawn:10,
      x:0,y:-10,z:6,yaw:Math.PI/2,round:['angler','octopus','crab'].includes(id)};
    const label=id+' / '+span;
    const line=focusFish([f],actor.body,actor.dir,actor.body,10,open);
    assert.equal(line?.f,f,label);
    const sim=new SeaFight({surface:()=>0});
    f.z=.98+span*(f.round?.17:span>10?.073:.103);
    const pick=closeTarget([f],actor,'punch',10,open);
    assert.equal(pick?.f,f,label);
    assert.equal(animalId(f),id);
    assert.equal(partsFor(animalId(f),span).length>0,large(f),label);
    const b=sim.strike(f,actor,'punch','fists',10,pick.hit);
    assert.equal(b.dead,!large(f),label);
    for(let n=0;n<320 && b.hp>0;n++)sim.strike(f,actor,'spear','tideglass',10,line.hit);
    assert.ok(b.dead && b.hp===0 && !available(f,10),label);
    assert.equal(closeTarget([f],actor,'stab',10,open),null,label);
  }
});

test('large whale has a long but finite solo fight; a blacktip survives the opening shot',()=>{
  for(const [species,span,hits] of [['bluewhale',39,256],['blacktip',2.42,2]]){
    const f={species,span};
    assert.equal(Math.ceil(constitution(f)/power(f,'spear')),hits);
  }
});

test('blood disperses in one bounded batch; leaving water and disposal release it',()=>{
  const scene=new Scene(),fx=new DiveBlood(scene);
  fx.burst(null);fx.burst({x:NaN,y:1,z:1});
  assert.equal(scene.children.length,0);
  for(let i=0;i<64;i++)fx.burst(actor.body,3,actor.dir);
  fx.step(.04);
  assert.equal(scene.children.length,1);
  assert.ok(fx.mesh.visible && fx.mesh.geometry.instanceCount===fx.cloud.count);
  assert.ok(fx.cloud.array.every(Number.isFinite) && fx.drift.array.every(Number.isFinite));
  for(let i=0;i<84;i++)fx.step(.04);
  assert.ok(!fx.mesh.visible && fx.mesh.geometry.instanceCount===0);
  fx.burst(actor.body);fx.step(.04);assert.ok(fx.mesh.visible);
  fx.clear();assert.ok(!fx.mesh.visible);
  fx.dispose();assert.equal(scene.children.length,0);
});
