// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { terrainChannel } from '../client/js/render/terrain-channel.js';
import { CHUNK_M } from '../shared/terrain.js';

Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
const { Terrain } = await import('../client/js/render/terrain.js');
const { holeUniforms } = await import('../client/js/render/fade.js');

function terrain() {
  const t = Object.assign(Object.create(Terrain.prototype), {
    group: new THREE.Group(), stats: {}, tiles: new Map(), shown: new Set(), fades: new Map(), dfades: new Map(),
    ready: [], detailReady: [], pending: new Map(), readyKeys: new Set(), busy: [0],
    cfg: { scatterCap: 500, scatterR: 160, lodR: 60, split: 1, maxTiles: 40 },
    kinds: { tree: { near: new THREE.BufferGeometry(), far: new THREE.BufferGeometry(),
      distant: new THREE.BufferGeometry(), mat: new THREE.MeshBasicMaterial(), share: 1 } },
  });
  t.buildPools();
  return t;
}
function plant(t, level, tx, tz, pairs) {
  const S = CHUNK_M * (1 << level), key = t.key(level,tx,tz);
  const tile = { key, level, tx, tz, x0: tx*S, z0: tz*S, S, hole: holeUniforms(), mesh: new THREE.Mesh(),
    fade: { value: new THREE.Vector2(1,0) }, shownAt: 1 };
  if (pairs) {
    tile.detail = 'done';
    tile.sc = { tree: {
      p: Float32Array.from(pairs.flatMap(([x,z]) => [x, 0, z, 0, 1])),
      c: Float32Array.from(pairs.flatMap(([x,z]) => [x/100, z/100, 1])),
      v: new Uint8Array(pairs.length).fill(2),
    } };
  }
  t.tiles.set(key,tile);
  return tile;
}
function roots(t) {
  const pts = [];
  for (const P of t.pools) for (let i = 0; i < P.im.count; i++) {
    const x = P.matrices[16*i+12], z = P.matrices[16*i+14];
    assert.equal(P.colors[3*i], Math.fround(x/100));
    assert.equal(P.colors[3*i+1], Math.fround(z/100));
    pts.push(x);
  }
  return pts.sort((a,b) => a-b);
}
const eye = { x: 0, y: 0, z: 0 };

test('a deep dive keeps one continuous bed beyond the island cover without enlarging the pinned map',()=>{
  const t=terrain();
  t.params={center:{x:0,z:-2700},radius:4100,seaLevel:-2.4};
  t.hole={x0:-200,z0:-200,x1:200,z1:200};
  Object.assign(t.cfg,{minLevel:0,split:.75});
  const box=t.bounds();
  for(const [x,z] of [[-229,2974],[0,2835],[-6012,3480],[12,-8642],[5450,-3100],[15700,16050]]){
    const hi=t.wanted({x,y:14,z},1,false);
    const want=t.wanted({x,y:-371,z},1,false);
    assert.ok(want.length-hi.length<=9);
    assert.equal(new Set(want.map(w=>w.key)).size,want.length);
    for(const u of [x-63,x,x+63])for(const v of [z-63,z,z+63]){
      const cover=want.filter(w=>{
        const s=CHUNK_M * 2 ** w.level;
        return Math.floor(u/s)===w.tx && Math.floor(v/s)===w.tz;
      });
      assert.deepEqual(cover.map(w=>w.level),[0]);
    }
    assert.deepEqual(t.bounds(),box);
  }
});

test('a negative-coordinate parent and child never double or drop trees on either side of a fade', () => {
  const t = terrain(), cam = { ...eye, x: -80, z: -80 };
  const a = plant(t,2,-1,-1,[[-10,-30],[-25,-80],[-170,-42],[-410,-215]]);
  const b = plant(t,1,-1,-1,[[-10,-30],[-25,-80],[-170,-42]]);
  const c = plant(t,0,-1,-1,[[-10,-30],[-25,-80]]);
  // A binary occupancy decision, independent of pixel opacity, arrival order or a cached child.
  for (const shown of [[a], [a,c], [a,b,c], [b,a], [a], [c,b,a]]) {
    t.shown = new Set(shown.map(x => x.key));
    t.syncScatter(cam); t.stepPools();
    assert.deepEqual(roots(t), [-410,-170,-25,-10]);
  }
  const sc = c.sc;
  c.sc = null;
  t.syncScatter(cam); t.stepPools();
  assert.deepEqual(roots(t), [-410,-170,-25,-10]);
  c.sc = sc;
  t.syncScatter(cam); t.stepPools();
  assert.deepEqual(roots(t), [-410,-170,-25,-10]);
});

test('a complete fine patch stays resident until the requested parent has its detail', () => {
  const t = terrain();
  const a = plant(t,1,0,0);
  plant(t,2,0,0,[]);
  for (let i = 0; i < 4; i++) t.shown.add(plant(t,0,i&1,i>>1,[]).key);
  assert.deepEqual(t.displaySet([a]), t.shown);
  a.detail = 'done';
  assert.deepEqual([...t.displaySet([a])], [a.key]);
});

test('the ground backing never fades to empty while the hole grid follows a changing child', () => {
  const t = terrain(), a = plant(t,1,0,0,[]), b = plant(t,0,0,0,[]);
  t.shown = new Set([a.key,b.key]);
  a.fade.value.set(0.25,1);
  t.fades.set(a.key,{dir:1,start:0});
  t.fades.set(b.key,{dir:1,start:0});
  t.updateHoles(0.175);
  assert.deepEqual(a.fade.value.toArray(),[1,0]);
  assert.equal(a.hole.data[0],128);
  assert.equal(a.hole.data.at(-2),0);
  t.shown.delete(b.key); t.fades.clear(); t.updateHoles(1);
  assert.equal(a.hole.rect.value.w,0);
});

test('small reversals stay on the same tier; untouched draws need no upload', () => {
  const t = terrain(), tile = plant(t,0,0,0,[[59,0],[90,0],[35,2]]);
  t.shown.add(tile.key); t.syncScatter(eye); t.stepPools();
  const near = t.kinds.tree.nearPool;
  assert.equal(near.im.count,2);
  const version = near.im.instanceMatrix.version;
  for (let i=0;i<60;i++) {
    t.poolAt.x = i%2 ? -3 : 0;
    assert.equal(t.fillKind('tree'),0);
    assert.equal(near.im.instanceMatrix.version,version);
  }
  t.poolAt.x = -8; t.fillKind('tree');
  assert.equal(near.im.count,1);
  assert.deepEqual(roots(t),[35,59,90]);
});

test('slot compaction, tier changes and repeated reversals preserve root identity and colour', () => {
  const t = terrain(), all = [];
  for (let i=0;i<8;i++) {
    const pairs = Array.from({length:38},(_,j) => [i*122 + 2 + j*3, j]);
    all.push(plant(t,0,i,0,pairs));
  }
  for (let j=0;j<240;j++) {
    const cam = { ...eye, x: 490 + Math.sin(j*0.17)*440 };
    const active = all.filter((a,i) => (i+j)%5);
    t.shown = new Set(active.map(a => a.key));
    t.syncScatter(cam); t.fillPools(cam); t.stepPools();
    const expected = [];
    for (const {sc:{tree:s}} of active) for (let i=0;i<s.ends.length;i++)
      if (Math.hypot(s.p[5*i]-cam.x,s.p[5*i+2]) <= s.ends[i]+16) expected.push(s.p[5*i]);
    assert.deepEqual(roots(t),expected);
  }
});

test('idle selection is reused, but a camera move or new ground snapshot invalidates it', () => {
  const t = terrain();
  let work = 0;
  t.wanted = () => { work++; return []; };
  t.request = () => true;
  for (let i=0;i<240;i++) t.stream({ ...eye,x:Math.sin(i) });
  assert.equal(work,1);
  t.stream({ ...eye,x:64 }); assert.equal(work,2);
  t.ground = {}; t.stream({ ...eye,x:64 }); assert.equal(work,3);
});

test('eviction protects the camera, pinned fallback, prefetch, pending detail and fades', () => {
  const t = terrain();
  t.cfg.maxTiles = 2;
  const list = Array.from({length:12},(_,i) => plant(t,i === 2 ? 5 : 0,i,0,[]));
  t.shown.add(list[0].key); t.fades.set(list[1].key,{dir:-1,start:0});
  list[3].detail = 'asked';
  t.evict(t.shown,{...eye,keep:new Set([list[4].key])});
  assert.ok(t.tiles.size <= 8);
  for (const a of list.slice(0,5)) assert.ok(t.tiles.has(a.key));
});

test('continuous base cover comes first, even if the planner changes while every worker is busy', () => {
  const t = terrain(), jobs = [], cam = { x: 1, y: 60, z: -1 };
  t.bounds = () => ({ x0: -5000, z0: -5000, x1: 5000, z1: 5000 });
  t.wanted = () => [{ level: 0, tx: 0, tz: -1, dist: 0, key: '0:0:-1' }];
  t.busy = [0, 0];
  t.workers = [0, 1].map(() => ({ postMessage: m => jobs.push(m) }));
  const plan = t.stream(cam);
  assert.equal(plan.cover.length, 4);
  assert.deepEqual(new Set(jobs.map(j => j.id)), new Set(plan.cover.map(t => t.key)));
  t.ground = {};
  assert.notEqual(t.stream(cam), plan);
  for (const job of jobs) {
    assert.ok(t.waitingForCover());
    t.tiles.set(job.id, job);
  }
  assert.equal(t.waitingForCover(), false);
  assert.equal(t.displaySet(t.wanted()).size, 1, 'base already backs the view without any detail jobs');
});

function channel(t) {
  const workers = [], out = [], original = globalThis.Worker;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.Worker = class {
    constructor() { this.sent = []; workers.push(this); }
    postMessage(m) { this.sent.push(m); }
    send(data) { this.onmessage({ data }); }
    terminate() { this.dead = true; }
  };
  const w = terrainChannel(0, { op: 'init', roads: [], hole: {} }, m => out.push(m));
  t.after(() => { w.terminate(); if (original) globalThis.Worker = original; else delete globalThis.Worker; });
  return { w, workers, out };
}

test('terrain worker failure replays only outstanding work on the latest ground; no duplicate lakes or old tiles', t => {
  const { w, workers, out } = channel(t), first = workers[0];
  first.send({ op: 'ready' });
  const a = { op: 'tile', id: '0:3:5', epoch: 0 }, depth = { op: 'depth', id: 'depthF' };
  w.postMessage(a); w.postMessage(depth);
  first.onerror({ preventDefault() {} });
  assert.ok(first.dead);
  w.postMessage({ op: 'ground', roads: [1] });
  const b = { ...a, epoch: 1 };
  w.postMessage(b);
  t.mock.timers.tick(150);
  const second = workers[1];
  assert.deepEqual(second.sent, [{ op: 'init', roads: [1], hole: {} }, depth, b]);
  second.send({ op: 'ready' });
  first.send(a); second.send(a); second.send(b); second.send(b); second.send(depth);
  assert.deepEqual(out, [{ op: 'ready' }, b, depth]);
  t.mock.timers.tick(20000);
  assert.equal(workers.length, 2, 'idle workers do not expire');
});

test('a silent worker after idle recovers the detail job; disposal cancels further attempts', t => {
  const { w, workers } = channel(t);
  workers[0].send({ op: 'ready' });
  const detail = { op: 'detail', id: '0:-3:1', epoch: 2 };
  w.postMessage(detail);
  t.mock.timers.tick(8001);
  t.mock.timers.tick(150);
  assert.ok(workers[0].dead);
  assert.deepEqual(workers[1].sent.at(-1), detail);
  workers[1].onmessageerror({ preventDefault() {} });
  w.terminate();
  t.mock.timers.tick(20000);
  assert.equal(workers.length, 2);
});

test('an empty tree band skips submission and reappears when the camera returns', () => {
  const t = terrain(), tile = plant(t,0,0,0,[[35,2]]);
  t.shown.add(tile.key); t.syncScatter(eye); t.stepPools();
  const { im } = t.kinds.tree.nearPool;
  assert.equal(im.count, 1);
  const version = im.instanceMatrix.version;
  t.poolAt.x = -60; t.fillKind('tree');
  assert.equal(im.count, 0); assert.equal(im.visible, false);
  assert.equal(im.instanceMatrix.version, version, 'no new upload just to hide it');
  t.poolAt.x = 0; t.fillKind('tree');
  assert.equal(im.count, 1); assert.equal(im.visible, true);
  assert.deepEqual(roots(t), [35]);
});
