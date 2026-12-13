// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';import assert from 'node:assert/strict';
import {InlandDomain,lakeFetch,normalCurrent,windStress} from '../client/js/render/inland-domain.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
test('wind stress is zero without wind, follows its heading and scales with momentum transfer',()=>{near(windStress({speed:0}).x,0);near(windStress({speed:5,dir:Math.PI/2}).x,0);assert.ok(windStress({speed:10}).x>4*windStress({speed:5}).x);assert.ok(windStress({speed:10}).x<.001);});
test('Manning reference flow follows slope, hydraulic radius and actual roughness',()=>{near(normalCurrent(1,10,0),0);near(normalCurrent(0,10,.1),0);assert.ok(normalCurrent(.15,10,.01)<normalCurrent(2,10,.01));near(normalCurrent(1,10,.01,.08)*2,normalCurrent(1,10,.01,.04));});
test('fetch varies by lake size, wind direction and position instead of one hardcoded inland fetch',()=>{const k={x:10,z:20,r:40};near(lakeFetch(k,10,20),40);near(lakeFetch(k,40,20),70);near(lakeFetch(k,40,20,Math.PI),10);assert.ok(lakeFetch(k,100,200)>0);});
test('lake and river ownership preserve water levels, freeze state and dry ground',()=>{
 const river={centreX:3,centreZ:0,level:5,current:{x:1,z:0}},lake={x:0,z:0,r:20,level:10};
 const d=new InlandDomain({sample:x=>x>2&&x<5?river:null},{height:()=>12,lakes:[lake,{x:100,z:100,r:20,level:10,frozen:true}]});
 assert.equal(d.sample(0,0).kind,'lake');assert.equal(d.sample(3,0).level,5);assert.equal(d.sample(100,100),null);assert.equal(d.sample(300,300),null);
 assert.equal(d.anchor({x:0,z:0},0,64).lake,lake);assert.equal(d.ground.height(0,0),12,'lookup never modifies dry terrain');
});

test('sheltered calm lakes have no fake ocean swell and larger fetch supports more wave energy',async()=>{const {lakeWindSpectrum}=await import('../client/js/render/inland-domain.js');const calm=lakeWindSpectrum({speed:0},100),small=lakeWindSpectrum({speed:5},50),large=lakeWindSpectrum({speed:5},800);assert.equal(calm.windHs+calm.swellHs+calm.crossHs,0);assert.ok(large.windHs>small.windHs*3.9);assert.ok(large.windWp<small.windWp);assert.equal(large.swellHs,0);});
