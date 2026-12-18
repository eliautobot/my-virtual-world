// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { composeVehicleWheelMatrix } from '../client/js/render/vehicle-effects.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { carModelIndex, extraModels } from '../client/js/render/car-variants.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import test from 'node:test';
import * as THREE from 'three';
import { createVehicleAsset, disposeVehicleAssetCache, VEHICLE_MODEL_MAP, VEHICLE_ASSET_BUDGET } from '../client/js/render/vehicle-assets.js';

const kinds = [...extraModels,
  { n: 'sedan', L: 4.5, W: 1.82, H: 1.44 }, { n: 'compact', L: 3.9, W: 1.74, H: 1.5 },
  { n: 'suv', L: 4.8, W: 1.95, H: 1.78 }, { n: 'van', L: 5.4, W: 2.0, H: 2.25 },
  { n: 'taxi', L: 4.6, W: 1.82, H: 1.46 }, { n: 'bus', L: 11.6, W: 2.55, H: 3.15 },
];

function assetGroup(a) {
  const group = new THREE.Group();
  for (const p of a.parts) group.add(new THREE.Mesh(p.geometry, p.material));
  for (const w of a.wheels) {
    const mesh = new THREE.Mesh(a.wheel.geometry, a.wheel.material);
    mesh.applyMatrix4(composeVehicleWheelMatrix(group.matrix, w.centre, 0, new THREE.Matrix4()));
    group.add(mesh);
  }
  group.updateMatrixWorld(true); return group;
}

test('Native road fleet stays within bounded draw/triangle budgets', () => {
  for (const k of kinds) {
    const a = createVehicleAsset(k);
    assert.equal(a.sourceType, VEHICLE_MODEL_MAP[k.n]);
    assert.equal(a.provenance, ({nsx:'MVW 1997 Acura NSX',gtr:'MVW 2017 Nissan GT-R NISMO',f40:'MVW 1987 Ferrari F40',gt3:'MVW 2022 Porsche 911 GT3',f8:'MVW 2020 Ferrari F8 Tributo',p930:'MVW 1982 Porsche 911 Turbo',rx7:'MVW 1993 Mazda RX-7',sedan:'MVW Meridian GT',compact:'MVW Pico',suv:'MVW Atlas',pickup:'MVW Summit',ridgeback:'MVW Ridgeback',monarch:'MVW Monarch',cybertruck:'MVW Cybertruck',van:'MVW Courier',taxi:'MVW Regent',apex:'MVW Apex GT',z32:'MVW 300ZX',veloce:'MVW Veloce',bus:'MVW City Transit'})[k.n]);
    assert.ok(a.parts.length + 1 <= VEHICLE_ASSET_BUDGET.materials);
    assert.ok(a.triangles > 0 && a.triangles <= VEHICLE_ASSET_BUDGET.triangles);
    // Indexed: count fetched vertices as well as rasterized triangles.
    const gs = [...a.parts.map(p => p.geometry), ...a.wheels.map(() => a.wheel.geometry)];
    assert.ok(gs.every(g => g.index?.array instanceof Uint16Array));
    assert.equal(a.triangles, gs.reduce((n,g) => n+g.index.count,0)/3);
    assert.ok(a.triangles <= 27500);
    assert.ok(gs.reduce((n,g) => n+g.attributes.position.count,0) < 28000);
    assert.ok(a.cockpit.panels.length > 0);

    assert.ok(a.far.index.count/3 <= 650);
    assert.ok(a.far.attributes.aVehicleLamp.array.some(v => v===1));
    assert.ok(a.far.attributes.aVehicleLamp.array.some(v => v===2));
  }
});

// Folded-out visual spans, separate from W (collision and boarding width).
// vehicle-wing-mirrors.test.mjs enforces W for every non-mirror body vertex,
// plus the original limits on tyres and distant models.
const mirrorSpans = { sedan: 2.01, compact: 1.86, suv: 2.20, van: 2.31, taxi: 1.97, apex: 1.95, veloce: 1.95, pickup: 2.29 };

test('production positions, normals and colors are finite, centred and grounded within the visual spans', () => {
  for (const k of kinds) {
    const a = createVehicleAsset(k), group = assetGroup(a), box = new THREE.Box3().setFromObject(group);
    group.traverse(p => {
      if (!p.isMesh) return;
      for (const attr of ['position', 'normal', 'color']) {
        const data = p.geometry.getAttribute(attr); assert.ok(data);
        assert.ok([...data.array].every(Number.isFinite));
      }
    });
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(box.min.y) < 1e-5);
    assert.ok(Math.abs(centre.x) < 1e-5 && Math.abs(centre.z) < 1e-5);
    assert.ok(size.x <= (k.mirrors || mirrorSpans[k.n] || k.W) + 1e-5 && size.y <= k.H + 1e-5 && size.z <= k.L + 1e-5);
    assert.ok(size.z > size.x * 1.7, 'length follows the forward +Z axis');
  }
});

test('body paint tint is isolated from glass, wheels and fixed taxi/bus colors', () => {
  for (const k of kinds) {
    const a = createVehicleAsset(k);
    assert.equal(a.parts.filter(p => p.tint).length, ['taxi', 'bus', 'cybertruck'].includes(k.n) ? 0 : 1);
    for (const p of a.parts) if (p.tint) {
      assert.ok(p.sourceNames.every(n => /Paint$/.test(n)));
      assert.equal(p.material.transparent, false);
    }
    assert.ok(a.parts.some(p => p.material.transparent), 'original glazing retained');
    assert.ok(a.wheel.geometry.attributes.position.count > 0, 'curved road wheels retained');
  }
});

for(const k of kinds) test(k.n+': all seats clear the roof and cockpit looks out through the windshield', () => {
  const sedan = createVehicleAsset(k), body = assetGroup(sedan), up = new THREE.Vector3(0, 1, 0);
  for (const seat of sedan.seats) {
    // Sample the head envelope rather than trusting the seat metadata when reshaping the roof.
    for (const dx of [-.10, .10]) for (const dz of [-.03, .18]) {
      const origin = new THREE.Vector3(seat.x + dx, seat.top + .67, seat.back + dz);
      const roof = new THREE.Raycaster(origin, up).intersectObject(body, true)[0];
      assert.ok(roof && roof.point.y >= seat.lining, 'the measured shell is above the fitted headroom');
    }
  }
  const eye = new THREE.Vector3(...sedan.cockpit.eye), aim = new THREE.Vector3(...sedan.cockpit.aim);
  const hits = new THREE.Raycaster(eye, aim.sub(eye).normalize()).intersectObject(body, true);
  assert.ok(hits.length && hits.every(hit => hit.object.material.transparent), 'no dash, mirror or pillar in the road sightline');
});

test('Veloce: the low shell has a recessed tail panel, projecting lip and swept corners', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'veloce'));
  const body = assetGroup(car);
  const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  assert.ok(size.y > 1.2 && size.y < 1.28 && size.x > 1.76 && size.z / size.y > 3.5);
  assert.ok(Math.abs(car.wheels[0].centre[2] - car.wheels[2].centre[2]) > 2.6);
  function depth(x, y) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, y, -3), new THREE.Vector3(0, 0, 1));
    return -ray.intersectObject(body)[0].point.z;
  }
  assert.ok(depth(0, .85) - depth(0, .647) > .055);
  assert.ok(depth(0, .426) - depth(0, .647) > .04);
  for (const side of [-1, 1]) assert.ok(depth(side * .59, .69) - depth(side * .73, .69) > .075);
  checkLightingNormals(car);
  const bytes = fs.statSync(new URL('../client/js/render/veloce-shell.js', import.meta.url)).size;
  assert.ok(bytes < 90 * 1024, 'packed half shell, not a full GLB or source textures');
});

function checkLightingNormals(car) {
  // At High quality a zero lighting normal can put black specks on
  // the headrests behind glass, even when positions are all finite.
  for (const g of [car.far, car.wheel.geometry, ...car.parts.map(p => p.geometry)]) {
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      const length = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
      assert.ok(Math.abs(1 - length) < .01, 'unit-length normals, including closed caps');
    }
  }
}

function surfaceProbes(car) {
  const make = p => new THREE.Mesh(p.geometry, p.material);
  const glass = make(car.parts.find(p => p.material.transparent));
  const paint = make(car.parts.find(p => p.tint) ?? car.parts[0]);  // fixed yellow taxi paint is not tinted
  const ray = new THREE.Raycaster();
  // Sample the actual indexed mesh, not the curves used to build it.
  // A normal jump can kink a reflection even when the silhouette looks smooth.
  // A signed rake specifies a downward probe; the side sweeps run inward.
  function sweep(mesh, x, y, start, end, maxDegrees, direction = 0, maxStep = .012) {
    const axis = direction ? 'y' : 'x';
    ray.ray.direction.set(direction ? 0 : -Math.sign(x), direction ? -1 : 0, 0);
    let last;
    for (let mm = start; mm <= end; mm += 25) {
      ray.ray.origin.set(x, y, mm / 1000);
      const hit = ray.intersectObject(mesh, false)[0];
      const label = `panel from (${x}, ${y}) m, z=${mm} mm`;
      assert.ok(hit, 'no gap in ' + label);
      if (last) {
        const delta = hit.point[axis] - last.point[axis];
        assert.ok(Math.abs(delta) < maxStep, 'no step in ' + label);
        if (direction) assert.ok(delta * direction > 0, 'unbroken rake on ' + label);
        const angle = THREE.MathUtils.radToDeg(hit.normal.angleTo(last.normal));
        assert.ok(angle < maxDegrees, `${label}: lighting normal jumped ${angle.toFixed(2)}°`);
      }
      last = hit;
    }
  }
  return { glass, paint, sweep };
}

// These models have paint meeting the bottom of the windshield.
// The Veloce has a separate recessed, louvred panel between the two.
for (const name of ['sedan', 'compact', 'suv', 'van', 'taxi', 'apex', 'z32', 'pickup']) {
  test(name + ': the hood falls away from the glass without a sunken center or a second crest', () => {
    const car = createVehicleAsset(kinds.find(k => k.n === name));
    const { paint, glass } = surfaceProbes(car);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const height = (mesh, x, z) => {
      ray.ray.origin.set(x, 3, z);
      return ray.intersectObject(mesh, false)[0]?.point.y;
    };
    glass.geometry.computeBoundingBox();
    // Include every windshield vertex. The Z32 shares this batch with
    // front and rear lamp covers; those are below the base of the screen.
    let nose = glass.geometry.boundingBox.max.z;
    if (name === 'z32') {
      const v = glass.geometry.attributes.position;
      nose = -Infinity;
      for (let i = 0; i < v.count; i++) if (v.getY(i) > .75) nose = Math.max(nose, v.getZ(i));
      assert.ok(nose > .74 && nose < .75);
    }
    let center;
    for (const x of [0, .3, -.3, .5, -.5, .58, -.58, .64, -.64]) {
      // Locate the actual curved glass edge, not a guessed constant Z.
      let lo = nose - .28, hi = nose + .001;
      for (let i = 0; i < 13; i++) {
        const mid = (lo + hi) / 2;
        if (height(glass, x, mid) !== undefined) lo = mid;
        else hi = mid;
      }
      const foot = height(glass, x, lo);
      if (!x) center = foot;
      assert.ok(foot <= center + .004, 'windshield base sags across the hood at x=' + x);
      // The two-seat TT has a separate black wiper tray between glass and paint.
      if (name === 'z32') {
        const tray = new THREE.Mesh(car.parts[1].geometry,car.parts[1].material);
        for(const depth of [.003,.032,.061])
          assert.ok(Math.abs(height(tray,x,hi+depth)-foot)<.055, 'continuous wiper tray at x='+x);
        hi += .091;
        // The wiper trough is recessed; start the slope at the bonnet lip.
        assert.ok(Math.abs(height(paint,x,hi) - foot) < .023, 'hood meets the cowl');
      }
      let low = name === 'z32' ? height(paint,x,hi) : foot;
      for (let mm = 0; mm <= 500; mm += 20) {
        const h = height(paint, x, hi + .0001 + mm / 1000);
        if (!mm && name !== 'z32') assert.ok(Math.abs(foot - h) < .001, 'glass and paint meet at x=' + x);
        assert.ok(h <= low + .002, 'hood rises again at x=' + x + ', ' + mm + ' mm from glass');
        low = Math.min(low, h);
      }
    }
    if (name === 'van') {
      // The lamps used to curl sharply upwards at both front corners.
      for (const x of [-.835, .835]) {
        assert.ok(height(paint, x, 2.37) < 1.045);
        assert.ok(height(paint, x, 2.37) < height(paint, x, 2.08) - .065);
      }
    }
  });
}


test('Veloce: windshield, rear glass, doors and rear shoulders carry continuous reflections', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'veloce'));
  const { glass, paint, sweep } = surfaceProbes(car);
  for (const x of [0, .2, -.2, .35, -.35, .47, -.47]) {
    sweep(glass, x, 1.62, 250, 1230, 1.5, -1);
    sweep(glass, x, 1.62, -1540, -750, 1.5, 1);
  }
  for (const side of [-1, 1]) {
    for (const y of [.904, .928, .98, 1]) sweep(glass, side * 1.29, y, -490, 340, .5);
    sweep(paint, side * 1.29, .785, -1740, -300, 4);
  }
});

test('Veloce: two moving doors with glazing and trim, four places and a readable driver cluster', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'veloce'));
  assert.equal(car.seats.length, 4);
  assert.ok(car.seats.every(s => s.carDoor && s.coupe && s.wallIn >= .27));
  for (const { geometry } of car.parts) {
    const joints = new Set(geometry.attributes.aJoint.array);
    assert.ok(joints.has(1) && joints.has(2) && !joints.has(3) && !joints.has(4));
  }
  checkDriverAndLights(car);
});

function checkDriverAndLights(car) {
  const body = assetGroup(car), eye = new THREE.Vector3(...car.cockpit.eye);
  const { x, y, z, rake = 0 } = car.cockpit.panels.find(p => p.type === 'cluster');
  assert.equal(x, car.seats[0].wheel.x);
  // The rim, column, hood and shifter paddles must not obscure the live
  // gear, speed or compass at the default driver eye.
  for (const dx of [-.09, 0, .09]) for (const dy of [-.011, 0, .011]) {
    const delta = new THREE.Vector3(x + dx, y + dy, z + rake * dy).sub(eye), distance = delta.length();
    assert.equal(new THREE.Raycaster(eye, delta.normalize(), 0, distance).intersectObject(body).length, 0);
  }
  const {position, aVehicleLamp} = car.parts.find(p => p.lit).geometry.attributes;
  for (const [key, tag] of [['front', 1], ['rear', 2]]) for (const point of car.lamps[key]) {
    const light = new THREE.Vector3(...point), v = new THREE.Vector3();
    assert.ok(aVehicleLamp.array.some((n, i) => n === tag && light.distanceTo(v.fromBufferAttribute(position, i)) < .085));
  }
}

test('1992 300ZX: two doors, glass T-tops, live instruments and matched short wheelbase chassis', () => {
  const spec = kinds.find(k => k.n === 'z32');
  const a = createVehicleAsset(spec), body = assetGroup(a);
  const rig = vehicleRig(JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs, { k: 0, id: 8703 });
  assert.equal(carModelIndex({k: 0, id: 8703}), 11);
  assert.deepEqual(a.cockpit.panels.map(p => p.type), ['cluster', 'z32']);
  assert.ok(a.seats.length === 2 && a.seats.every(s => s.coupe && s.carDoor));
  assert.equal(rig.kind, 'z32');
  assert.deepEqual(a.wheels.map(w => w.centre), rig.centres);
  assert.ok(Math.abs(rig.wheels[0].x - rig.wheels[2].x - 2.45) < 1e-6);
  assert.equal(rig.wheels[0].z * 2, 1.495);
  assert.equal(rig.wheels[2].z * 2, 1.535);
  const bounds = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  assert.ok(Math.abs(bounds.x-2.06) < .001 && Math.abs(bounds.y-1.25) < .001 && Math.abs(bounds.z-4.31) < .002);
  const {glass, sweep} = surfaceProbes(a);
  const overhead = x => new THREE.Raycaster(new THREE.Vector3(x, 1.5, -.271), new THREE.Vector3(0,-1,0));
  assert.ok(overhead(0).intersectObject(new THREE.Mesh(a.parts[1].geometry, a.parts[1].material))[0].point.y > 1.22, 'black T-bar joins the removable glass halves');
  for(const side of [-1, 1]) {
    assert.ok(overhead(.32*side).intersectObject(glass)[0].point.y > 1.21);
    sweep(glass, side*.285,1.5,160,650,3,-1,.018);
    sweep(glass, side*.28,1.5,-1540,-880,2,1,.012);
  }
  checkDriverAndLights(a);
});

test('1992 TT: projector wells are open, under real glass, and the red upper lenses emit above the signals', () => {
  const car = createVehicleAsset(kinds.find((k) => k.n === 'z32'));
  const { glass, paint } = surfaceProbes(car);
  const optics = new THREE.Mesh(car.parts[1].geometry, car.parts[1].material);
  const { position, aVehicleLamp } = optics.geometry.attributes;
  for (const s of [-1, 1]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(0.561 * s, 0.624, 2.6), new THREE.Vector3(0, 0, -1));
    const first = (mesh) => ray.intersectObject(mesh)[0];
    const lens = first(glass),
      bulb = first(optics);
    assert.ok(lens && bulb && lens.distance < bulb.distance && bulb.distance < first(paint).distance);
    assert.ok(bulb.point.z > 1.741 && bulb.point.z < 1.755);
    assert.equal(aVehicleLamp.getX(bulb.face.a), 1);
    const overhead = new THREE.Raycaster(new THREE.Vector3(0.561 * s, 1.3, 1.73), new THREE.Vector3(0, -1, 0));
    const top = overhead.intersectObject(glass)[0],
      bottom = overhead.intersectObject(optics)[0];
    assert.ok(top && bottom && top.point.y > bottom.point.y + 0.006, 'projector is recessed under the glass');
    assert.equal(aVehicleLamp.getX(bottom.face.a), 1, 'check the projector itself, not the floor of the lamp well');
    assert.ok(bulb.distance - lens.distance > 0.085, 'projector is set back behind the sloped cover');
    let n = 0;
    for (let i = 0; i < position.count; i++)
      if (position.getX(i) * s > 0.29 && aVehicleLamp.getX(i) === 2) {
        if(position.getZ(i)>-1.92){
          assert.ok(Math.abs(position.getX(i))>.8 && position.getY(i)>.5 && position.getY(i)<.55, 'red side marker in the rear bumper');
          continue;
        }
        if (position.getY(i) > 0.88) {
          assert.ok(position.getY(i) < .94 && position.getZ(i) < -1.93, 'high-mounted stop strip in the removable wing');
          continue;
        }
        assert.ok(position.getY(i) > 0.80 && position.getY(i) < 0.85, 'only the red upper running lights glow');
        n++;
      }
    assert.ok(n >= 24);
  }
  for (const part of [...car.parts, car.wheel]) {
    const n = part.geometry.attributes.normal;
    for (let i = 0; i < n.count; i++)
      assert.ok(Math.abs(1 - Math.hypot(n.getX(i), n.getY(i), n.getZ(i))) < 0.01, 'unit normals under moving highlights');
  }
  for (const p of [car.parts[1], car.parts[2], car.wheel]) {
    const { uv, position } = p.geometry.attributes;
    assert.equal(uv.count, position.count);
    assert.ok(uv.normalized && uv.array.some((n) => n > 0));
  }
});

test('Apex GT: long doors, raised haunches, clear instruments and a fixed wing in both detail levels', () => {
  assert.equal(carModelIndex({ k: 0, id: 8701 }), 6);
  assert.equal(carModelIndex({ k: 0, id: 8702 }), 7);
  const car = createVehicleAsset(extraModels[0]);
  const { glass, paint, sweep } = surfaceProbes(car);
  assert.equal(car.cockpit.name, 'Apex GT');
  assert.deepEqual(car.cockpit.panels.map(p => p.type), ['cluster', 'apex']);
  assert.equal(car.seats.length, 4);
  assert.ok(car.seats.every(s => s.carDoor && s.coupe && s.wallIn >= .27));
  for (const {geometry} of car.parts) {
    const joints = new Set(geometry.attributes.aJoint.array);
    assert.ok(joints.has(1) && joints.has(2) && !joints.has(3) && !joints.has(4));
  }
  const body = assetGroup(car);
  const far = new THREE.Mesh(car.far, car.parts[1].material);
  const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  assert.ok(size.y > 1.27 && size.y < 1.32 && size.x > 1.8 && size.z > 4.47);
  const span = car.wheels[0].centre[2] - car.wheels[2].centre[2];
  assert.ok(span > 2.43 && span < 2.48);
  function height(mesh, x, z) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.65, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(mesh)[0]?.point.y;
  }
  for (const s of [-1, 1]) {
    assert.ok(height(paint, s * .629, 1.56) > height(paint, 0, 1.56) + .06);
    // Check the actual rolled rim on each side, not the nominal part size.
    const tips = car.parts.find(p => p.lit).geometry.attributes.position;
    let radius = 0;
    for (let i = 0; i < tips.count; i++) {
      const x = s * tips.getX(i);
      if (x > 0 && x < .18 && Math.abs(tips.getZ(i) + 2.239) < .00001)
        radius = Math.max(radius, Math.hypot(x - .089, tips.getY(i) - .183));
    }
    assert.ok(Math.abs(2 * radius - .1155) < .00001, '115.5 mm exhaust rim at the original mount');
    for (const mesh of [body, far]) {
      assert.ok(height(mesh, s * .685, -2.03) > 1.075, 'outer wing present');
      assert.ok(height(mesh, s * .44, -1.78) < .96, 'deck stays low under the wing');
    }
    sweep(glass, 1.29 * s, .963, -410, 415, .6);
    sweep(paint, 1.29 * s, .621, -760, 675, 2);
  }
  for (const x of [0, .32, -.32, .49, -.49]) {
    sweep(glass, x, 1.6, 222, 835, 1.5, -1, .016);
    sweep(glass, x, 1.6, -1470, -750, 1.5, 1, .016);
  }
  checkLightingNormals(car);
  checkDriverAndLights(car);
  assert.ok(car.triangles <= 25892 && car.far.index.count / 3 <= 604, 'stay within the replaced model’s triangle counts');
});

test('Meridian: separate hood, cabin and deck, continuous glass and door skins', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'sedan'));
  checkLightingNormals(car);
  const { glass, paint, sweep } = surfaceProbes(car);
  const wheelbase = car.wheels[0].centre[2] - car.wheels[2].centre[2];
  assert.ok(wheelbase > 2.7 && wheelbase < 2.8);
  const body = assetGroup(car);
  function height(z) {
    const ray = new THREE.Raycaster(new THREE.Vector3(.1, 1.6, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(body)[0].point.y;
  }
  const roof = height(-.36), deck = height(-1.98), hood = height(1.76);
  assert.ok(roof > 1.38 && roof < 1.44 && roof - deck > .35 && deck - hood > .12);
  // Bound both the gradient and change of normal; the 25 mm station
  // spacing crosses every door cut and both ends of the B-pillars.
  for (const x of [0, .2, -.2, .43, -.43, .48, -.48]) {
    sweep(glass, x, 1.65, 250, 925, .65, -1, .013);
    sweep(glass, x, 1.65, -1625, -1050, 1.15, 1, .013);
  }
  for (const side of [-1, 1]) {
    sweep(glass, side * 1.29, 1.02, -1160, 480, .2);
    sweep(glass, side * 1.29, 1.08, -1160, 375, .2);
    sweep(paint, side * 1.29, .792, -1675, 1600, 3.5);
    sweep(paint, side * 1.29, .615, -810, 995, .5);
  }
});

test('Atlas: long roof, high cabin and smooth reflections through the quarter panes and raked hatch', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'suv'));
  checkLightingNormals(car);
  const { glass, paint, sweep } = surfaceProbes(car);
  const body = assetGroup(car);
  const wheelbase = car.wheels[0].centre[2] - car.wheels[2].centre[2];
  assert.ok(Math.abs(wheelbase - 2.883) < .001);
  assert.ok(car.far.index.count / 3 <= 604, 'the new distant SUV must not exceed the old traffic budget');
  const bounds = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  assert.ok(bounds.x > 1.92 && bounds.y > 1.71 && bounds.z > 4.76);
  assert.ok(car.cockpit.eye[1] > 1.33 && car.seats.every(s => s.top > .62));
  function height(z) {
    const ray = new THREE.Raycaster(new THREE.Vector3(.1, 1.93, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(body)[0].point.y;
  }
  assert.ok(height(-1.65) > 1.68 && height(1.82) < 1.12);
  for (const x of [0, .2, -.2, .43, -.43, .53, -.53]) {
    sweep(glass, x, 1.93, 340, 1050, 1.5, -1, .017);
    sweep(glass, x, 1.93, -2180, -1940, 1, 1, .036);
  }
  for (const side of [-1, 1]) {
    sweep(glass, side * 1.29, 1.28, -1700, 605, .2);
    sweep(glass, side * 1.29, 1.386, -1680, 460, .2);
    sweep(paint, side * 1.29, .903, -1840, 1790, .7);
    sweep(paint, side * 1.29, .666, -810, 995, .7);
    // The fixed quarter pane must meet its pillar, not stop a station early.
    for (let mm = -2010; mm <= -1900; mm += 5) {
      const ray = new THREE.Raycaster(new THREE.Vector3(side * 1.29, 1.337, mm / 1000), new THREE.Vector3(-side, 0, 0));
      assert.ok(ray.intersectObject(body)[0]?.distance < .55);
    }
  }
});

test('Summit: separate crew cab, unobstructed ribbed load box and continuous body highlights', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === 'pickup'));
  checkLightingNormals(car);
  const body = assetGroup(car);
  const { glass, paint, sweep } = surfaceProbes(car);
  const height = (x, z) => new THREE.Raycaster(
    new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0)
  ).intersectObject(body)[0].point.y;
  // The body has moved relative to the axle centres. Check the measured
  // tyre tops and arch clearances rather than trusting a static size tag.
  const wheelbase = car.wheels[0].centre[2] - car.wheels[2].centre[2];
  assert.ok(Math.abs(wheelbase - 3.624) < .001 && car.far.index.count / 3 < 580);
  const bounds = new THREE.Box3().setFromObject(body);
  assert.ok(bounds.max.y > 1.89 && bounds.max.z - bounds.min.z > 5.69);
  assert.equal(car.wheel.radius, .46);
  const skin = car.parts.map(p => new THREE.Mesh(p.geometry, p.material));
  for (const { centre: [x, y, z] } of car.wheels) {
    assert.ok(Math.abs(x) === .88 && y === car.wheel.radius);
    // Start below the tread so a hidden slab through the inner tyre
    // (behind the visible cargo tub) fails the test as well.
    for (const dx of [-.12, 0, .12]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x + dx, y + .28, z), new THREE.Vector3(0, 1, 0));
      const gap = ray.intersectObjects(skin)[0].point.y - y - car.wheel.radius;
      assert.ok(gap > .08 && gap < .12, 'lifted wheel arch');
    }
  }
  const eye = new THREE.Vector3(...car.cockpit.eye);
  const look = new THREE.Vector3(...car.cockpit.aim).sub(eye).normalize();
  const through = new THREE.Raycaster(eye, look).intersectObjects(skin);
  assert.ok(through.length && through.every(hit => hit.object === skin[2]), 'clear view over the longer hood');
  assert.ok(height(0, -.532) > 1.81 && height(0, 2.09) < 1.35);
  assert.ok(car.seats.every(seat => seat.back > -.52 && seat.carDoor));
  for (const x of [-.46, -.251, 0, .251, .46]) {
    for (let mm = -2640; mm <= -840; mm += 30) {
      const y = height(x, mm / 1000);
      assert.ok(y > .84 && y < .87, 'at least 1.80 m of unobstructed load floor');
    }
    assert.ok(height(x, -2.71) > 1.30, 'closed tailgate lip');
    sweep(glass, x, 2.06, 882, 1424, 2, -1, .024);
    sweep(glass, x, 2.06, -748, -691, 1.1, 1, .17);
  }
  for (const side of [-1, 1]) {
    assert.ok(height(.65 * side, -1.684) > 1.12 && height(.819 * side, -1.684) > 1.31);
    sweep(glass, side * 1.29, 1.412, -593, 1068, .2);
    sweep(glass, side * 1.29, 1.518, -596, 973, .2);
    sweep(paint, side * 1.29, 1.109, -2470, 2390, 1.4);
    sweep(paint, side * 1.29, .798, -571, 1232, 1);
  }
});

for (const [kind, name, panel] of [['sedan', 'Meridian', 'wide'], ['suv', 'Atlas', 'atlas'], ['pickup', 'Summit', 'summit'], ['ridgeback', 'Ridgeback', 'ridgeback'], ['monarch', 'Monarch', 'monarch'], ['compact', 'Pico', 'pico'], ['taxi', 'Regent', 'regent']])
test(name + ': four independent door assemblies, two rows, clear footwells and instruments', () => {
  const car = createVehicleAsset(kinds.find(k => k.n === kind));
  assert.equal(car.seats.length, 4);
  assert.deepEqual(car.cockpit.panels.map(p => p.type), kind === 'taxi' ? ['cluster', panel, 'taxiHeader'] : ['cluster', panel]);
  const body = assetGroup(car);
  for (const [i, seat] of car.seats.entries()) {
    assert.ok(seat.carDoor && !seat.coupe && seat.wallIn >= .27);
    assert.equal(seat.row, i >> 1);
    const hinge = seat.row ? car.motion.hinges.z : car.motion.hinges.y;
    assert.ok(hinge > seat.front);
    const floor = new THREE.Raycaster(new THREE.Vector3(seat.x, seat.top, seat.front + .137), new THREE.Vector3(0, -1, 0));
    assert.ok(Math.abs(floor.intersectObject(body)[0].point.y - seat.floor) < .002);
    for (const { geometry } of car.parts) {
      const { position, aJoint } = geometry.attributes;
      const door = new THREE.Box3(), v = new THREE.Vector3();
      for (let j = 0; j < position.count; j++) {
        if (aJoint.getX(j) === i + 1) door.expandByPoint(v.fromBufferAttribute(position, j));
      }
      assert.ok(door.min.x * seat.side > 0 && door.max.x * seat.side > 0);
      assert.ok(door.min.z < seat.back && door.max.z > seat.front, 'skin, trim and glass span the right place');
    }
  }
  checkDriverAndLights(car);
});


for (const [kind, start, end, wheelbase, budget] of [['compact', 330, 825, 2.495, 24852], ['taxi', 265, 955, 2.775, 26564]]) {
  test(kind + ': smooth windshield and door reflections, fitted axles and intact service markings', () => {
    const car = createVehicleAsset(kinds.find(k => k.n === kind));
    checkLightingNormals(car);
    assert.ok(car.triangles <= budget && car.far.index.count / 3 < 500);
    assert.ok(Math.abs(car.wheels[0].centre[2] - car.wheels[2].centre[2] - wheelbase) < .001);
    const { glass, paint, sweep } = surfaceProbes(car);
    for (const x of [0, .33, -.33, .485, -.485]) sweep(glass, x, 1.7, start, end, 1.65, -1, .021);
    for (const side of [1, -1]) {
      // The painted B-post separates the two independent panes.
      sweep(glass, side * 1.2, 1.04, -1125, -300, .45);
      sweep(glass, side * 1.2, 1.04, -150, 425, .45);
      sweep(paint, side * 1.2, .604, -740, 740, .7);
    }
    const signs = car.parts[1].geometry.attributes.aVehicleLamp.array.includes(3);
    assert.equal(signs, kind === 'taxi');
  });
}

test('City Transit: actual bus footprint, clear hubs, accessible doors and lit route', () => {
  const bus = createVehicleAsset(kinds.find(k => k.n === 'bus'));
  const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
  const body = assetGroup(bus), bounds = new THREE.Box3().setFromObject(body);
  checkDriverAndLights(bus);
  checkLightingNormals(bus);
  assert.equal(bus.seats.length, 14);
  for (const seat of bus.seats) {
    const floor = (y, z) => new THREE.Raycaster(new THREE.Vector3(seat.x, y, z), new THREE.Vector3(0, -1, 0))
      .intersectObject(body)[0].point.y;
    assert.ok(Math.abs(floor(seat.top, seat.front + .137) - seat.floor) < .002, 'feet on platform, row ' + seat.row);
    assert.ok(Math.abs(floor(seat.top + .16, seat.back + .179) - seat.top) < .005, 'seat cushion, row ' + seat.row);
  }
  assert.ok(bus.triangles < 25571 && bus.far.index.count / 3 <= 460);
  assert.ok(Math.abs(bounds.max.z - rigs[5].halfLength) < .01);
  assert.ok(bus.parts[1].geometry.attributes.aVehicleLamp.array.includes(3));
  for (const [i,w] of bus.wheels.entries()) {
    assert.ok(w.centre.every((v,j) => Math.abs(v - rigs[5].centres[i][j]) < .001));
    const [x,y,z] = w.centre;
    const up = new THREE.Raycaster(new THREE.Vector3(x,y,z), new THREE.Vector3(0,1,0));
    const gap = up.intersectObjects(body.children.slice(0,3))[0].point.y - y - w.radius;
    assert.ok(gap > .035 && gap < .095);
  }
  for (const {geometry:g} of bus.parts.slice(1)) {
    const {aJoint,position} = g.attributes;
    for (const id of [10,11,12,13]) {
      const leaf = new THREE.Box3();
      for (let i=0;i<aJoint.count;i++) if (aJoint.getX(i) === id)
        leaf.expandByPoint(new THREE.Vector3().fromBufferAttribute(position,i));
      assert.ok(leaf.max.x < -1.10 && leaf.min.y < .49 && leaf.max.y > 2.39);
    }
    for (let i=0;i<g.index.count;i+=3) {
      const j = k => aJoint.getX(g.index.getX(i+k));
      assert.equal(j(0),j(1)); assert.equal(j(1),j(2));
    }
  }
});

test('geometry caches are reused and have explicit whole-cache teardown', () => {
  const k = kinds[0], a = createVehicleAsset(k); assert.equal(createVehicleAsset(k), a);
  let disposed = 0; for (const p of a.parts) p.geometry.addEventListener('dispose', () => disposed++);
  a.wheel.geometry.addEventListener('dispose', () => disposed++); a.beam.addEventListener('dispose', () => disposed++);
  disposeVehicleAssetCache(); assert.equal(disposed, a.parts.length + 2);
  assert.notEqual(createVehicleAsset(k), a);
  assert.throws(() => createVehicleAsset({ n: 'unknown', L: 1, W: 1, H: 1 }), /No imported/);
});

test('both outward wheel-hub faces are present after the native-axis normalization', () => {
  for (const k of kinds) {
    const a = createVehicleAsset(k);
    assert.equal(a.wheels.length, 4);
    const group = assetGroup(a);
    for (const wheel of a.wheels) {
      const [x, y, z] = wheel.centre, side = Math.sign(x);
      const ray = new THREE.Raycaster(new THREE.Vector3(side * k.W, y, z), new THREE.Vector3(-side, 0, 0));
      const hits = ray.intersectObject(group, true);
      assert.ok(hits.length, `${k.n}: outward hub surface`);
      assert.ok(hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld).x * side > 0.8, `${k.n}: outward-facing hub normal`);
      assert.ok(hits[0].point.x * side > Math.abs(x), `${k.n}: hub outside its wheel centre`);
    }
  }
});

test('legacy lane geometry, spawn/density, following, signal timing and clocked simulation remain byte-identical behind authoritative dispatch', () => {
  const source = fs.readFileSync(new URL('../client/js/render/traffic.js', import.meta.url), 'utf8').replace('if (this.app.driving?.ready) return this.app.driving.byId.size; ', '');
  const baseline = JSON.parse(fs.readFileSync(new URL('./fixtures/traffic-behavior-baseline.json', import.meta.url), 'utf8'));
  for (const [name, b] of Object.entries(baseline)) {
    const start = source.indexOf(b.start), end = name === 'step' && source.includes('  renderNetwork()') ? '  renderNetwork()' : b.end;
    const region = source.slice(start, source.indexOf(end, start));
    assert.equal(crypto.createHash('sha256').update(region).digest('hex'), b.sha256, name);
  }
});

test('vendored geometry preserves deployed semantics and original licensing without private runtime data', () => {
  const dir = new URL('../client/js/render/vehicles-classic/', import.meta.url);
  const provenance = JSON.parse(fs.readFileSync(new URL('PROVENANCE.json', dir), 'utf8'));
  assert.equal(provenance.models.length, 14);
  for (const m of provenance.models) {
    const bytes = fs.readFileSync(new URL(m.file, dir));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), m.vendoredSHA256);
  }
  assert.ok(fs.readFileSync(new URL('LICENSE', dir), 'utf8').includes('PolyForm Noncommercial License 1.0.0'));
});

test('300ZX cabin: both upholstered seats are physical, with backrests, head restraints and a manual shifter', () => {
  const a = createVehicleAsset(kinds.find(k => k.n === 'z32'));
  const trim = new THREE.Mesh(a.parts[1].geometry, a.parts[1].material);
  const hit = (x,y,z,dy,dz) => {
    const [h] = new THREE.Raycaster(new THREE.Vector3(x,y,z), new THREE.Vector3(0,dy,dz)).intersectObject(trim);
    assert.ok(h, 'missing cabin surface');
    assert.equal(trim.geometry.attributes.aJoint.getX(h.face.a), 0, 'not a moving door or steering rim');
    return h.point;
  };
  for (const { x } of a.seats) {
    const mat = hit(x,.43,.38,-1,0);
    assert.ok(Math.abs(mat.y - a.seats[0].floor) < .01, 'carpet stays under the mat');
    const cushion = hit(x,.76,-.18,-1,0);
    assert.ok(cushion.y > .34 && cushion.y < .37);
    for (const y of [.554, .768, .964]) {
      const back = hit(x,y,-.247,0,-1);
      assert.ok(back.z > -.61 && back.z < -.42);
    }
  }
  const knob = hit(.006,.96,.061,-1,0);
  assert.ok(knob.y > .67 && knob.y < .7);
});
