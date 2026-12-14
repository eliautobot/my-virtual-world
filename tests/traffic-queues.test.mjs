// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../server/world/generate.js';
import { Sim } from '../server/sim/sim.js';
import { cityBoxes, cityStop } from '../server/sim/city-boxes.js';
import { Plan, evalPlan } from '../server/sim/plan.js';
import { VehicleTraffic, obstacleRoom } from '../shared/vehicle-traffic.js';
import { sigOffset, sigLight } from '../shared/constants.js';
import { carAt, timedDrive } from '../shared/car-route.js';
import { SERVICES } from '../shared/robotaxi.js';
import { decodePlans, evalDecoded, VEH_CAR } from '../shared/proto.js';
import { TaxiService } from '../server/world/robotaxi.js';

const world = generateWorld({ seed: 'queue', population: 0 });
function street() {
  const traffic = new VehicleTraffic(world, { max: 0 }), lane = traffic.lanes[1];
  const sim = new Sim(world, [{ id: 'agent', vip: 1 }, { id: 'resident' }]);
  const { ix, s: bar } = lane.stops[1], start = 17 - sigOffset(ix) + 110;
  let now = start;
  sim.now = () => now;
  const messages = [];
  sim.events.add(m => messages.push(m));
  function ambient(s, v = 0) {
    const c = traffic.car(lane, s);
    Object.assign(c, { k: 0, len: 4.5, v, vmax: 12 });
    lane.cars.push(c); traffic.pose(c);
    return c;
  }
  function drive(i, s, taxi = false, signal = true, delay = 0) {
    const x = lane.fixed, z = lane.start + s, len = bar - s + 34;
    const path = { pts: [x, z, x, z + len], S: [0, len], vmax: [12, 12], len, plans: new Map(),
      stops: signal ? [{ s: bar - s, kind: 'signal', city: { ix, axis: 0 } }] : [] };
    sim.nav.carRoute = () => path;
    const p = new Plan(now - 6 + delay, { x, y: 0, z, ctx: -1 });
    sim.router.drive(p, { bx: x, bz: z }, { x, z: z + len }, { time: 20 }, { speed: 1.4, anim: 1, use: 1, i, taxi });
    const a = sim.agents[i], arrive = p.t;
    p.hold(50, 0);
    a.act = { travelEnd: arrive, holdStart: arrive, holdEnd: p.t };
    a.resv = ['seat' + i];
    sim.brain.res.set(a.resv[0], [[i, arrive, p.t]]);
    sim.commit(a, p);
    return [...sim.drives.values()].find(r => r.i === i);
  }
  function step(dt, extra = []) {
    const cars = sim.residentCarsNow(traffic, extra, now);
    traffic.step(dt, now, 9, [...extra, ...cars]);
    now += dt;
    return cars;
  }
  return { traffic, lane, sim, messages, bar, ix, start, ambient, drive, step, get now() { return now; } };
}

for (const taxi of [false, ...SERVICES]) test('mixed queue: ambient → ' + (taxi.n || 'agent') + ' → resident → ambient, then green', () => {
  const f = street(), lead = f.ambient(f.bar - 2.5), tail = f.ambient(f.bar - 96, 11);
  const r = f.drive(0, f.bar - 45, taxi), second = f.drive(1, f.bar - 68);
  const original = r.tOut, a = f.sim.agents[0];
  let min = Infinity, drift = 0, stopped = false, last = -Infinity;
  for (let n = 0; n < 1300; n++) {
    const t = f.now, [c, d] = f.step(.05);
    if (!c || !d || t > r.tOut) break;
    min = Math.min(min, lead.z - c.z - (lead.len + c.len) / 2, c.z - d.z - (c.len + d.len) / 2, d.z - tail.z - (d.len + tail.len) / 2);
    assert.ok(c.z >= last - .001, 'never reverses to repair a gap'); last = c.z;
    drift = Math.max(drift, Math.abs(evalPlan(a.plan, t).z - c.z));
    if (n === 500) {
      stopped = lead.v === 0 && tail.v === 0 && c.z < lead.z - 6 && c.z > lead.z - 11;
      const connected = f.sim.activeDrives().find(m => m.i === 0);
      assert.ok(Math.abs(carAt(timedDrive(connected), t).z - c.z) < .02);
      decodePlans(f.sim.snapshot()[0], (i, p) => {
        if (i) return;
        const e = evalDecoded(p, t, {});
        assert.equal(p.veh[e.k], VEH_CAR);
        assert.ok(Math.abs(e.z - c.z) < .12);
      });
    }
  }
  assert.ok(min > 1.8, 'smallest bumper gap ' + min);
  assert.ok(stopped, 'waits behind the leader, not at its stop bar');
  assert.ok(last > f.lane.start + f.bar + 28 && second.tOut > r.tOut, 'queue drains in order');
  assert.ok(drift < .4, 'driver drift ' + drift);
  assert.ok(r.tOut > original && Math.abs(a.plan.t - a.act.holdEnd) < .01);
  assert.equal(a.act.holdEnd, f.sim.brain.res.get('seat0')[0][2]);
  assert.ok(f.messages.length < 55, 'sparse schedule corrections, not per frame: ' + f.messages.length);
});

test('a close obstacle at speed is not forgotten on the next frame or before the first pose', () => {
  const f = street(), c = f.ambient(40, 14);
  const o = { x: c.x, z: c.z + 7, len: 4.5 };
  delete c.x;
  for (let n = 0; n < 24; n++) f.traffic.step(.1, f.now, 9, [o]);
  assert.ok(c.z <= o.z - 6.5, 'did not pass through');
  for (let n = 0; n < 30; n++) f.traffic.step(.1, f.now, 9, [{ ...o, x: o.x + 3.15, len: 7.46 }]);
  assert.ok(c.z > o.z, 'parallel van is not in this lane');
});

test('blocked by a player through an entire green: rechecks the light, cancellation releases the lane', () => {
  const f = street(), r = f.drive(0, f.bar - 54);
  const player = { x: f.lane.fixed, z: f.lane.start + f.bar - 18, len: 5, v: 0 };
  const oldEnd = r.tOut;
  for (let n = 0; n < 510; n++) f.step(.1, [player]);
  const stopped = carAt(timedDrive(r), f.now);
  assert.ok(player.z - stopped.z > 6.8 && player.z - stopped.z < 8);
  assert.ok(r.tOut > oldEnd, 'passenger stays in the vehicle after original ETA');
  assert.ok(f.sim.heap.size < 4, 'stopped car does not fill the decision heap');
  assert.ok(f.messages.length < 15, 'no frame-by-frame sends while waiting');
  const count = f.messages.length;
  for (let n = 0; n < 60; n++) f.sim.residentCarsNow(f.traffic, [player]);
  assert.equal(f.messages.length, count, 'paused clock produces no new corrections');
  for (let n = 0; n < 300; n++) {
    const [c] = f.step(.1);
    assert.equal(sigLight(f.ix, f.now, 0), 0);
    assert.ok(c.z + c.len / 2 < f.lane.start + f.bar, 'does not run the new red');
  }
  assert.ok(carAt(timedDrive(r), f.now).z > player.z, 'rolls to the front when the lane clears');
  const a = f.sim.agents[0], p = new Plan(f.now, { x: 0, y: 0, z: 0, ctx: -1 });
  p.hold(10, 0); f.sim.commit(a, p);
  assert.equal(f.step(.1).length, 0);
  assert.equal(f.messages.at(-1).t, 'rcarRemove');
  assert.equal(f.sim.activeDrives().length, 0);
});

test('a pickup waits at the curb instead of materializing in a queued car', () => {
  const f = street(), r = f.drive(0, f.bar - 28, false, true, 8), initial = r.tIn;
  const parked = { x: r.pts[0], z: r.pts[1], len: 4.5 };
  for (let n = 0; n < 80; n++) assert.equal(f.step(.1, [parked]).length, 0);
  assert.ok(r.tIn > initial && r.t0 < r.tIn);
  assert.notEqual(evalPlan(f.sim.agents[0].plan, f.now).s.veh, VEH_CAR);
  for (let n = 0; n < 120; n++) f.step(.1);
  assert.equal(f.sim.drives.size, 1);
  assert.ok(carAt(timedDrive(r), f.now).s > 0, 'can board and drive after the space clears');
  assert.equal(evalPlan(f.sim.agents[0].plan, r.tIn + .1).s.veh, VEH_CAR);
});

test('long service vehicles brake for a scheduled car without taking over manual steering', () => {
  const spec = SERVICES[1], c = { x: 0, z: 0, yaw: 0, s: 0, v: 12 };
  const taxi = new TaxiService({ all: new Map(), players: { groundY: () => 0 } });
  const trip = { index: 0, next: 0, idle: 0, path: { S: [0, 80], len: 80, pts: [0, 0, 80, 0], vmax: [12, 12], stops: [] } };
  const car = { x: 10, z: 0, len: 4.5, fx: 1, fz: 0 };
  for (let i = 0; i < 30; i++) taxi.advance(c, spec, trip, .1, i * .1, [car]);
  assert.ok(car.x - c.x - spec.halfLength - car.len / 2 >= 2.39);
  assert.equal(c.v, 0);
  for (let i = 0; i < 34; i++) taxi.advance(c, spec, trip, .1, i * .1 + 3, []);
  assert.ok(c.x > car.x);
});

test('following a moving vehicle through braking and restart stays ordered even at coarse ticks', () => {
  for (const dt of [.05, .1, .5]) {
    const f = street(), r = f.drive(0, f.bar - 92, SERVICES[0], false);
    const lead = { x: r.pts[0], z: r.pts[1] + 17, len: 7.46, v: 5, fx: 0, fz: 1 };
    for (let t = 0; t < 20; t += dt) {
      if (t >= 6 && t < 13) lead.v = Math.max(0, lead.v - 6 * dt);
      if (t >= 13) lead.v = Math.min(9, lead.v + dt * 2.2);
      const [car] = f.step(dt, [lead]);
      assert.ok(lead.z - car.z - (car.len + lead.len) / 2 > 1.8);
      lead.z += dt * lead.v;
    }
    assert.ok(carAt(timedDrive(r), f.now).s > 60, 'resumed at ' + dt);
  }
});

test('a green light does not invite a bus into a blocked box; it goes when the exit clears', () => {
  const f = street(), bus = f.ambient(f.bar - 6), exit = f.bar + f.traffic.city.stop + 10;
  Object.assign(bus, { len: 11.6, k: 5 });
  const queue = { x: bus.x, z: f.lane.start + exit, len: 4.5, v: 0, fx: 0, fz: 1 };
  while (sigLight(f.ix, f.now, 0) !== 2) f.step(.1, [queue]);
  for (let n = 0; n < 35; n++) f.step(.1, [queue]);
  assert.ok(bus.s + bus.len / 2 <= f.bar, 'keeps cross traffic clear');
  for (let n = 0; n < 65; n++) f.step(.1);
  assert.ok(bus.s > exit, 'uses the same green once there is space');
});

test('edge traffic cannot appear in front of a committed turn, even with space at the spawn point', () => {
  for (const axis of [0, 1]) for (const dir of [1, -1]) {
    const traffic = new VehicleTraffic(world, { max: 1 }), g = traffic.g;
    // Force all the attempts onto the same inward lane, at the second
    // street along this edge. Choose the crossing independently of entryIx.
    const i = traffic.lanes.findIndex(l => l.axis === axis && l.dir === dir &&
      Math.abs(l.fixed - (axis ? g.Z[1] : g.X[1])) < 3);
    assert.ok(i >= 0);
    traffic.random = () => (i + .5) / traffic.lanes.length;
    const lane = traffic.lanes[i], start = traffic.cityPose(lane, 0, {});
    const x = axis ? g.X[dir === 1 ? 0 : g.nx] : g.X[1];
    const z = axis ? g.Z[1] : g.Z[dir === 1 ? 0 : g.nz];
    const van = { x: x + (axis ? dir * 7 : 0), z: z + (axis ? 0 : dir * 7),
      fx: axis ? -dir : 0, fz: axis ? 0 : -dir, v: 6, len: 7.46, turning: true };
    assert.ok(Math.hypot(van.x - start.x, van.z - start.z) > 8 + van.len / 2);
    traffic.cityBlocks = cityBoxes(traffic, [van], []);
    traffic.step(.1, 1, 8.4, [van]);
    assert.equal(lane.cars.length, 0, 'wait until the van clears');
    traffic.cityBlocks = cityBoxes(traffic, [], []);
    traffic.step(.1, 1.1, 8.4);
    assert.equal(lane.cars.length, 1, 'next opportunity is open');
  }
});

test('a crossing that has not cleared holds the other axis even after the signal changes', () => {
  const f = street(), c = f.ambient(f.bar - 2.5);
  const crossing = { x: c.x + 4, z: f.lane.start + f.bar + f.traffic.city.stop, len: 5, v: 0, fx: 1, fz: 0 };
  while (sigLight(f.ix, f.now, 0) !== 2) f.step(.1, [crossing]);
  for (let i = 0; i < 25; i++) f.step(.1, [crossing]);
  assert.ok(c.s + c.len / 2 <= f.bar);
  for (let i = 0; i < 60; i++) f.step(.1);
  assert.ok(c.s > f.bar + f.traffic.city.stop);
});

// (2026-12-13: a left turn also goes on a plain green when the junction is empty and nothing is coming the other way —
// server/sim/city-boxes.js leftClear; tests/city-traffic-rules.test.mjs holds the waiting cases)
test('road-kit left turn goes on its arrow or a clear green, never held by its own reservation', () => {
  const f = street(), r = f.drive(0, f.bar - 27, SERVICES[1]);
  const { route } = f.sim.driveTraffic.state.get(r), stop = route.stops[0];
  const g = f.traffic.g;
  const plan = { signalized: true, phases: [0], sigOffset: sigOffset(f.ix),
    x: g.X[f.ix % (g.nx + 1)], z: g.Z[Math.floor(f.ix / (g.nx + 1))] };
  delete stop.city;
  Object.assign(stop, { turn: 'left', key: 'crossing', arm: 0 });
  route.plans.set(stop.key, plan);
  let passed = false;
  for (let i = 0; i < 1200; i++) {
    const t = f.now, [c] = f.step(.05);
    if (c && c.s + c.len / 2 > stop.s) {
      assert.ok([2, 3].includes(sigLight(f.ix, t, 0)), 'on its arrow, or a green with nothing coming'); passed = true; break;
    }
  }
  assert.ok(passed, 'not held by its own reservation');
});

test('a long queue keeps the driver plan bounded without losing its exit', () => {
  const f = street(), r = f.drive(0, f.bar - 45, SERVICES[0], false);
  // (the car ahead of it in its own lane, standing: a queue — waited behind, never driven through)
  const o = { x: f.lane.fixed, z: f.lane.start + f.bar - 20, len: 5, v: 0, lane: f.lane, fx: 0, fz: f.lane.dir };
  for (let i = 0; i < 6000; i++) f.step(.1, [o]);
  const p = f.sim.agents[0].plan;
  assert.ok(p.base > f.now - 30 && p.segs.length < 100);
  assert.equal(evalPlan(p, f.now).s.veh, VEH_CAR);
  for (let i = 0; i < 400; i++) f.step(.1);
  assert.ok(f.now > r.tOut && f.sim.drives.size === 0);
});

test('held up by something that is not its queue (a car standing across its lane) for two minutes, it goes through', () => {
  const f = street(), r = f.drive(0, f.bar - 45, SERVICES[0], false);
  const o = { x: f.lane.fixed, z: f.lane.start + f.bar - 20, len: 5, v: 0 };   // (no lane, no heading: not its queue)
  for (let i = 0; i < 1000; i++) f.step(.1, [o]);
  assert.equal(evalPlan(f.sim.agents[0].plan, f.now).s.veh, VEH_CAR, 'still waiting behind it after 100 s');
  for (let i = 0; i < 3000 && f.sim.drives.size; i++) f.step(.1, [o]);
  assert.ok(f.now > r.tOut && f.sim.drives.size === 0, 'went through after THROUGH.after and finished its drive');
});

test('two merging cars that both see a nose ahead agree on who moves first', () => {
  const through = { x: 0, z: 0, fx: 1, fz: 0, len: 4.445 };
  const joining = { x: .005, z: .95, fx: Math.cos(.1), fz: -Math.sin(.1), len: 4.445 };
  const room = (a, b) => obstacleRoom(a, a.fx, a.fz, a.len, b);
  assert.equal(room(through, joining), Infinity);
  assert.equal(room(joining, through), 0);
  joining.x = 6; joining.z = 0;
  assert.equal(room(through, joining), 0, 'normal bumper spacing still applies');
});

test('a crowded kerb redirects optional trips only, then accepts them again', () => {
  const f = street(), { sim } = f, { router, nav } = sim;
  const A = { x: 0, z: 0, bx: 0, bz: 0 }, B = { x: 500, z: 0, bx: 500, bz: 0 };
  nav.streetCost = () => 400;
  nav.carRoute = () => ({ pts: [0, 0, 500, 0], S: [0, 500], vmax: [12, 12], len: 500, plans: new Map(), stops: [] });
  router.walkStreet = P => P.hold(400, 0);
  const trip = preferredTaxi => router.streetTrip(new Plan(f.now, { ...A, y: 0, ctx: -1 }), A, B,
    { i: 5, speed: 1.4, anim: 1, use: 1, noSubway: true, preferredTaxi });
  for (let i = 0; i < 4; i++)
    sim.driveTraffic.add({ i: 20 + i, tIn: f.now, t1: f.now + 30, pts: [100 + i * 30, 100, 500, 0] });
  assert.equal(trip(), 'walk');
  assert.equal(trip('robovan'), 'drive');
  sim.driveTraffic.active(f.now + 500);
  assert.equal(trip(), 'drive');
});

test('a connector narrowing to one lane does not aim an outgoing bus at the opposing queue', () => {
  const fx = -.93, fz = Math.sqrt(1 - fx * fx);
  const bus = { x: 0, z: -5.5, s: 0, len: 11.6, lane: { len: 5.3, junction: 'portal@test',
    pts: [{ x: 0, z: -5.5 }, { x: -5, z: -4 }], to: { at: s => ({ x: -5 - s, z: -4 }) } } };
  const oncoming = { x: -10.5, z: 0, len: 7.46, fx: 1, fz: 0 };
  assert.equal(obstacleRoom(bus, fx, fz, bus.len, oncoming), Infinity);
  bus.lane.pts.push({ x: -8, z: -1 });
  assert.equal(obstacleRoom(bus, fx, fz, bus.len, oncoming), 0, 'still brakes on a real conflict');
});

test('a custom road signal without a city grid does not reserve a phantom city intersection', () => {
  const traffic = { g: { empty: true, X: [], Z: [], nx: 0, nz: 0 }, city: { offsets: [2], stop: 12 }, all: new Map() };
  const car = { x: 0, z: 0, fx: 1, fz: 0, len: 5, s: 0, v: 1 };
  const stop = { s: 6, kind: 'signal', key: 'island', arm: 0 };
  const route = { stops: [stop], plans: new Map([['island', { x: 0, z: 0, phases: [0] }]]) };
  assert.equal(cityStop(traffic, { route }, car), undefined);
  assert.equal(cityBoxes(traffic, [car], []).size, 0);
});

test('at a shared road exit, an older queue takes priority only if eligible to move', () => {
  const { traffic } = street(), to = { cars: [], len: 30 };
  const older = { queuedAt: 1, len: 4 }, later = { queuedAt: 3, len: 4 };
  const plan = { signalized: true, phases: [0], sigOffset: 0 };
  const path = { to, free: () => true, from: { cars: [older], signal: { plan, arm: 0 } } };
  const current = { to };
  older.nextLane = path;
  to.feeders = [current, path];
  assert.equal(traffic.olderQueue(current, later, 5), true);
  assert.equal(traffic.olderQueue(current, later, 20), false, 'the older queue has red');
  to.cars.push({ s: 2, len: 4 });
  assert.equal(traffic.olderQueue(current, later, 5), false, 'the exit is blocked');
});
