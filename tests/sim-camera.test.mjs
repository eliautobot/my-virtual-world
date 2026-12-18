// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { floorAt } from '../shared/constants.js';

Object.assign(globalThis, { window: { devicePixelRatio: 1, addEventListener() {} }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
const { CityCamera } = await import('../client/js/render/camera.js');
const { Terrain } = await import('../client/js/render/terrain.js');
const { SCREENS } = await import('../client/js/render/furniture.js');
globalThis.document = { addEventListener() {} };

function rig({ w = 1152, h = 720, floor = 0, room = true, surface = 0, dist = 1 } = {}) {
  const c = new THREE.PerspectiveCamera(42, w / h, 0.5, 5000);
  const cam = new CityCamera(c, { clientWidth: w, clientHeight: h, addEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }) });
  const terrain = Object.assign(Object.create(Terrain.prototype), {
    ground: {}, params: { seaLevel: -2 }, surfaceAt: () => surface,
  });
  const tick = (frames = 120) => {
    for (let i = 0; i < frames; i++) { cam.update(1 / 60); terrain.keepCameraAbove(c, cam); }
  };
  cam.inspectFloor = room;
  cam.pitch = cam.goalPitch = cam.minPitch;
  cam.yaw = cam.goalYaw = 0;
  cam.jumpTo(0, floor, 0, dist);
  tick();
  return { c, cam, terrain, tick };
}
const near = (x, y, eps = 1e-5) => assert.ok(Math.abs(x - y) < eps, x + ' should be near ' + y);

test('swim: the chase arm rolls through the waterline without leveling the swim command',()=>{
  for(const dist of [3.9,13]){
    const {c,cam,terrain,tick}=rig({dist,room:false});
    const wet={level:0,kind:'sea'};
    terrain.ground={height:()=>-22,water:()=>wet};
    cam.swimWater=wet;cam.surfaceSwim=true;
    cam.follow=()=>({x:0,y:-cam.swimDepth,z:0});
    cam.swimDepth=0;cam.swimRise=0;
    cam.pitch=cam.goalPitch=.86;tick();
    let prev=c.position.clone(),jump=0;
    const step=()=>{
      tick(1);jump=Math.max(jump,c.position.distanceTo(prev));prev.copy(c.position);
    };
    cam.swimView=true;cam.surfaceSwim=false;
    for(let i=1;i<=170;i++){
      cam.swimDepth=i*.04;cam.swimRise=-2.4;step();
    }
    assert.ok(c.position.y< -2);near(cam.pitch,.86);near(cam.goalPitch,.86);
    cam.goalPitch=-1.03;cam.swimRise=0;tick(60);prev.copy(c.position);
    for(let i=169;i>=4;i--){
      cam.swimDepth=i*.04;cam.swimRise=2.4;step();
    }
    cam.swimView=false;cam.surfaceSwim=true;cam.swimDepth=0;cam.goalPitch=.12;
    for(let i=0;i<95;i++)step();
    assert.ok(c.position.y>=1.32);
    assert.ok(jump<.42,'largest frame travel '+jump+' m with '+dist+' m orbit');
    cam.swimWater=null;cam.surfaceSwim=false;tick(1);
    assert.equal(cam.waterPitch,null);
  }
});

test('Sim: the actual reception monitor fits at a shallow angle on floor 1, upstairs and on a phone', () => {
  for (const floor of [floorAt({}, 0), floorAt({}, 2)]) {
    for (const [w, h, dist] of [[1152, 720, 0.85], [390, 844, 2.15]]) {
      const { c, cam } = rig({ floor, w, h, dist });
      const quad = SCREENS.reception.quads[0];
      const center = new THREE.Vector3().setFromMatrixPosition(quad);
      for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
        const v = new THREE.Vector3(x, y, 0).applyMatrix4(quad);
        v.set(v.x - center.x, v.y + floor, center.z - v.z).project(c);
        assert.ok(Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1);
      }
      assert.ok(c.position.y - floor < 1.5);
      near(cam.target.y, floor);
      near(cam.groundAt(w / 2, h / 2).y, floor);
      near(cam.orbitAt(w / 2, h / 2).distanceTo(cam.aim), 0);
    }
  }
});

test('Wheel, zoom buttons and keyboard can cross the old 2.5 m stop without drifting off the screen', () => {
  const { c, cam, tick } = rig({ dist: 4, floor: 0.15 });
  cam.lensGoal = 165; tick();
  const wheel = y => cam.wheel({ preventDefault() {}, deltaY: -160, deltaMode: 0, clientX: 576 - 165, clientY: y });
  for (let i = 0; i < 6; i++) { wheel(360); tick(5); }
  tick();
  assert.ok(cam.dist < 1.5);
  near(cam.target.z, 0); near(cam.target.x, 0);
  cam.zoomBy(0.7); tick();
  assert.ok(cam.dist < 1);
  cam.keys.add('Equal'); tick(); cam.keys.clear();
  near(cam.dist, 0.55);
  assert.ok(c.position.y < 1.5);
  cam.zoomTo(1); tick();
  // Just below the optical horizon: a single notch must not throw the camera across the room.
  wheel(248); tick();
  assert.ok(cam.target.length() < 0.25);
});

test('A two-finger spread can approach a screen; moving back to a wide view restores the floor pivot', () => {
  const { cam, tick } = rig({ w: 390, h: 844, dist: 3 });
  const finger = (pointerId, clientX) => ({ pointerId, clientX, clientY: 422, button: 0, pointerType: 'touch' });
  cam.down(finger(1, 160)); cam.down(finger(2, 230));
  cam.move(finger(1, 45)); cam.move(finger(2, 345)); cam.up(finger(1)); cam.up(finger(2)); tick();
  near(cam.dist, 0.7);
  near(cam.target.length(), 0);
  assert.ok(cam.aim.y > 1);
  cam.zoomTo(30); tick();
  near(cam.aim.y, cam.target.y);
  near(cam.clearance, 2.5);
});

test('Close outdoor orbit respects ground and water; lifting over a slope does not lose the target', () => {
  for (const surface of [0, 0.8]) {
    const { c, cam } = rig({ room: false, dist: 0.1, surface });
    near(cam.dist, 0.55);
    near(c.position.y, surface + 0.18);
    near(cam.target.clone().project(c).y, 0);
    assert.ok(c.position.y - surface > c.near);
  }
});

test('No change to Play clearance, transition into the eyes or a vehicle cockpit', () => {
  const { c, cam, tick } = rig();
  cam.look = true; cam.minDist = 3; cam.zoomTo(1); tick();
  near(cam.dist, 3); near(c.position.y, 2.5); near(cam.aim.y, 0);
  cam.fpEye = () => new THREE.Vector3(0, 1.6, 0); cam.setFP(true); tick();
  near(c.position.y, 1.6);
  cam.setFP(false, true); cam.cockpit = true;
  cam.cabinView = { eye: new THREE.Vector3(1, 0.8, 0), look: new THREE.Vector3(0, 0.8, 0) };
  tick(); near(c.position.y, 0.8); near(c.near, 0.035);
});

test('Pinned PC, return to orbit, and clearance beneath a bridge', () => {
  const { c, cam, terrain, tick } = rig({ dist: 2 });
  const before = c.position.clone(), pos = new THREE.Vector3(0, 1.165, 0.65);
  cam.pinTo(pos, new THREE.Vector3(0, 1.165, 0)); tick();
  near(c.position.distanceTo(pos), 0); near(c.near, 0.04);
  cam.unpin(); tick(); near(c.position.distanceTo(before), 0);
  terrain.ground.island = { roads: { deckAt: () => 5 }, belowDeck: () => -1, waterAt: () => ({ level: 0.5 }) };
  cam.inspectFloor = false; cam.zoomTo(0.55); tick(); near(c.position.y, 0.85);
});

test('A hillside lift keeps the subject centered across the whole close-to-wide transition', () => {
  const { c, cam, tick } = rig({ room: false, surface: 3, dist: 24 });
  let last = c.position.y;
  for (let d = 24; d >= 0.55; d -= 0.05) {
    cam.jumpTo(0, 0, 0, d); tick(1);
    near(cam.target.clone().project(c).y, 0);
    assert.ok(Math.abs(c.position.y - last) < 0.02);
    last = c.position.y;
  }
});
