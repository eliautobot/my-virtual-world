// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { displayAt, tackleDisplays } from '../shared/tackle-displays.js';
import { CATALOG } from '../shared/catalog.js';
import { LURES, RODS, REELS, HOOKS, LINES, LEADER } from '../shared/fishing-gear.js';
import { catalog, onDisplay } from '../client/js/play/dock-catalog.js';
const { furnitureGeometry, interactionGeometry } = await import('../client/js/render/furniture.js');
import { FIXTURE_SIGNS } from '../client/js/render/tackle-fixtures.js';

function fixtures(legacy) {
  const items=[];
  const add=(t,x,z)=>items.push({t,x,z,id:items.length+1,r:0});
  add(legacy?'display':'bait_fridge',-3,2.45);
  add(legacy?'checkout':'fish_counter',3.1,2.45);
  for (let j=-3;j<3;j++) add(legacy?'shop_shelf':'lure_wall',2.1*(j+.5),-4.42);
  for (const z of [.35,-2.25]) for (const x of [-5.35,-2.45,2.45,5.35]) add(legacy?'shop_shelf':'rod_rack',x,z);
  return items;
}
for (const legacy of [false,true]) {
  test('every department is reachable at its existing fixture, legacy='+legacy,()=>{
    const items=fixtures(legacy), saved=structuredClone(items);
    const displays=tackleDisplays(items);
    assert.deepEqual(items,saved);
    assert.deepEqual(new Set(displays.map(e=>e.section)),new Set(['rod','reel','hook','line','bait','lure','dive','sell','boat']));
    for(const {it,section,kind,variant} of displays) {
      const key='outfit:'+kind+':'+section+':'+variant;
      const d=displayAt(items,it.x,it.z+.82,Math.PI);
      assert.equal(d.it.id,it.id);
      assert.equal(d.section,section);
      assert.ok(FIXTURE_SIGNS[kind]);
      const g=furnitureGeometry(key);
      assert.equal(furnitureGeometry(key),g);
      const slot=CATALOG[it.t].slots[0];
      const active=interactionGeometry(key,[{slot,index:0}]);
      for(const m of [g.geo,active.geo]) {
        assert.ok(m.index.count>300);
        assert.ok(Number.isFinite(m.boundingSphere.radius));
        assert.ok(m.boundingBox.max.y<=CATALOG[kind].h+.01);
      }
      active.geo.dispose(); active.glass?.dispose();
    }
    assert.equal(displayAt(items,0,3.8,Math.PI),null);
    assert.equal(displayAt(items,0,0,Math.PI),null);
  });
}
test('turning between displays, a rotated counter and custom furniture',()=>{
  const items=[{t:'rod_rack',x:0,z:-1.25},{t:'rod_rack',x:0,z:1.25}];
  assert.equal(displayAt(items,0,0,Math.PI).it,items[0]);
  assert.equal(displayAt(items,0,0,0).it,items[1]);
  assert.equal(displayAt(items,NaN,0,0),null);
  assert.equal(displayAt([{t:'fish_counter',x:0,z:0,r:Math.PI/2}],0,2,0)?.section,'sell');
  assert.equal(tackleDisplays([{t:'sofa'},{t:'shop_shelf',on:[{id:1}]},{t:'display',m:'user-model'}]).length,0);
});
test('the bait case, artificial wall and tackle aisles use the real sale catalog and prices',()=>{
  const a={rods:RODS,reels:REELS,hooks:HOOKS,lines:LINES,leader:LEADER,lures:LURES};
  for(const [section,goods] of Object.entries({rod:RODS,reel:REELS,hook:HOOKS,line:[...LINES,LEADER],bait:LURES,lure:LURES.filter(l=>!l.bait)})){
    const tab=['bait','lure'].includes(section)?'bait':'tackle';
    assert.deepEqual(onDisplay(catalog(tab,a),section).map(p=>[p.id,p.price]),goods.map(p=>[p.id,p.price*100]));
  }
});
