// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { inventory, order, stock, rimsFor, wheelSections, brakeColour, castingSize, storedBuild, CUSTOM_CALIPER } from '../shared/garage.js';
import { changes } from '../shared/garage-tuning.js';
import { partPrice } from '../shared/garage-prices.js';
import { quotePart } from '../shared/parts.js';
import { customCar } from '../client/js/render/garage-car.js';
import { Garage } from '../server/world/garage.js';
import { economyModel } from './helpers/econ-model.mjs';

for (const s of inventory) {
  const base = stock(s);
  test(s.model + ': every casting and finish can be fitted independently with no repeat charge', () => {
    for (let brakes = 0; brakes <= 6; brakes++) {
      let force = -1;
      for (let caliper = 0; caliper <= 6; caliper++) {
        const b = { ...base, brakes, caliper, light: 2 };
        const tune = changes(b);
        assert.ok(tune.brake > force && tune.brake <= 3.4);
        force = tune.brake;
        for (let caliperPaint = 0; caliperPaint <= CUSTOM_CALIPER; caliperPaint++) {
          const next = { ...b, caliperPaint };
          assert.equal(changes(next).brake, force);
          assert.match(brakeColour(s.model, next), /^#[a-f0-9]{6}$/);
          assert.equal(order(s, next, order(s, next).owned).total, 0);
        }
      }
    }
    const sample = { ...base, caliperPaint:16, paint:'#285223' };
    assert.equal(brakeColour(s.model,sample), sample.paint);
    assert.equal(castingSize({ ...base, brakes:6 }), 6);
    assert.equal(castingSize({ ...base, brakes:6, caliper:1 }), 1);
  });

  test(s.model + ': brake sizing follows the rotor on factory, original, Atelier and racing wheels', () => {
    const { original, atelier } = wheelSections(s);
    for (const rim of [0, 1, original+1, atelier+1, rimsFor(s).length]) {
      const options = { ...base, rim, caliperPaint:CUSTOM_CALIPER, caliperHex:'#01ac99' };
      let prior = 0, rotor;
      for (const caliper of [1, 3, 6]) {
        const car = customCar(s, { ...options, caliper });
        const jaw = car.calipers, meta = jaw.userData.casting;
        assert.equal(meta.paint, options.caliperHex);
        assert.equal(meta.size, caliper);
        assert.equal(jaw.count, 4);
        assert.ok(meta.span > prior);
        prior = meta.span;
        rotor ??= meta.rotor;
        assert.equal(meta.rotor, rotor);
        const p = jaw.geometry.attributes.position;
        const c = new T.Color(options.caliperHex);
        assert.ok(Math.abs(jaw.geometry.attributes.color.getY(0) - c.g) < .00001);
        for (let i = 0; i < p.count; i++) {
          assert.ok(p.getX(i) < jaw.userData.frontPlane);
          assert.ok(Math.hypot(p.getY(i),p.getZ(i)) < rotor * 1.09);
        }
        car.dispose();
      }
    }
  });
}

test('Forged paint, legacy wire shapes and malformed or mismatched picker inputs are rejected', () => {
  const s = inventory[0];
  const { caliper, caliperPaint, ...old } = stock(s);
  assert.deepEqual(storedBuild(old), stock(s));
  assert.equal(order(s, old), null);
  for (const bad of [
    {caliper:7}, {caliper:1.4}, {caliperPaint:18}, {caliperPaint:'1'}, {caliperHex:'#fad236'},
    {caliperPaint:17,caliperHex:'#123abc0'}, {caliperPaint:17,caliperHex:'#BAD999'},
    {caliperPaint:17,caliperHex:['#bacc00']}, {caliperPaint:17,caliperHex:'"><script>'},
    {caliperPaint:17,caliperHex:'#123456',other:0},
  ]) assert.equal(order(s, { ...stock(s), ...bad }), null);
});

test('Old titles upgrade on read; mixer changes are saved, replayable and independent of body paint', t => {
  const m = economyModel({population:60,policy:{endowment:{account:20_000_000}}});
  t.after(() => m.close());
  m.account(10);
  const p = {x:300,y:0,z:0,ctx:-1,flags:0};
  const world = {buildings:[],worldModules:[{kind:'bodyshop',x:300,y:0,z:0,rot:0}]};
  const v = {world,players:{byId:new Map([[10,p]])}};
  const g = new Garage(v,m.econ);
  const s = inventory.find(s=>s.model==='gtr');
  const {caliper,caliperPaint,...legacy} = { ...stock(s), rim:54, brakes:2 };
  g.write.run(m.econ.w,10,s.model,4,JSON.stringify(legacy),JSON.stringify(['rim:54','brakes:2']));
  const before = g.view(10);
  const title = before.cars[0];
  assert.equal(title.version,4);
  assert.equal(title.build.caliper,0);
  const build = { ...title.build, caliper:5, caliperPaint:17, caliperHex:'#af31f9' };
  const total = partPrice(s,'caliper',5)+partPrice(s,'caliperPaint',17);
  const req = {op:'fit',model:s.model,version:4,build,total};
  assert.throws(()=>g.checkout(10,{...req,total:0}),/price/);
  const first = g.checkout(10,req);
  assert.equal(first.balance,before.balance-total);
  assert.equal(first.cars[0].build.paint,legacy.paint);
  assert.throws(()=>g.checkout(10,req),/changed/);
  const next = {...build,caliperHex:'#03bb9e'};
  g.checkout(10,{...req,build:next,version:5,total:0});
  const reopened = new Garage(v,m.econ).view(10);
  assert.equal(reopened.balance,first.balance);
  assert.deepEqual(reopened.cars[0].build,next);
  assert.equal(quotePart(s,reopened.cars[0],{part:'caliperPaint:2',install:true}).build.caliperHex, undefined);
});
