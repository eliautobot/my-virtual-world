// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { receiveGlow } from './underglow.js';
import * as T from 'three';
import { FB } from './furniture.js';
import { GU } from './scene.js';
import { makeFurnMat, SURFACE } from './mats.js';
import { lettering } from './airport.js';
import { Z32Cabin } from './z32-cockpit.js';
import { customCar } from './garage-car.js';
import { carSpec, stock } from '/shared/garage.js';
import {
  COUNTER,
  ROTUNDA,
  SALON_H,
  exhibits,
  handover,
  dealerStock,
  borders,
  pickupS,
  pickupHalf,
  signS,
  lotExit,
  signOffset,
} from '/shared/showroom.js';
import { floorAt } from '/shared/constants.js';
import { bRot } from '/shared/geom.js';
import { S } from '../core/state.js';

const brass = '#c09757',
  light = '#ffe5ab',
  stone = '#e7e0cd',
  ink = '#152427',
  metal = '#28383b',
  wood = '#8c583c',
  jade = '#124b45',
  chalk = '#f6f1df';
const tau = 2 * Math.PI,
  sides = [-1, 1],
  H = SALON_H,
  Y = ROTUNDA.z;
function fixtures(f, root) {
  const box = (c, x, y, z, w, h, d, em = 0, r = 0) =>
    f.col(c, 0, em || (c === wood ? SURFACE.oak : 0)).boxC(x, y, z, w / 2, h / 2, d / 2, r);
  const text = (t, x, y, z, w, h, c = light, r = 0, serif = false) => {
    const a = lettering(t, w, h, c, { serif });
    a.position.set(x, y, z);
    a.rotation.y = r;
    root.add(a);
    return a;
  };
  const ring = (x, y, z, r, depth, height, c, em = 0) => {
    const p = r - depth;
    f.col(c, 0, em).lathe(
      x,
      z,
      [
        [p, y],
        [r, y],
        [r, y + height],
        [p, y + height],
        [p, y],
      ],
      80
    );
  };
  return { box, text, ring };
}
function finish(f, parent, withB) {
  const shapes = f.build();
  for (const glass of [false, true]) {
    const g = glass ? shapes.glass : shapes.geo;
    if (!g) continue;
    const material = makeFurnMat({ lit: true, withB, glass });
    if (!glass && !withB) receiveGlow(material);
    if (glass) {
      material.opacity = 0.19;
      material.side = T.DoubleSide;
      material.forceSinglePass = true;
    }
    const m = new T.Mesh(g, material);
    m.receiveShadow = !glass;
    parent.add(m);
  }
}
// Keep both covers and their hanging fixtures separate from the full-height
// walls. In Sim the focused level supplies its own floor; in Play and from
// the street the entire shell stays intact, including both ceilings.
function makeOverhead() {
  const group = new T.Group();
  group.name = 'Aurum · roof and ceilings';
  const f = new FB();
  const { box, ring } = fixtures(f, group);
  box(ink, 0, H - 0.15, 0, 32, 0.27, 22);
  box(stone, 0, 11.17, 0, 33.1, 0.58, 23.8);
  box(ink, 0, 10.82, 0, 32.85, 0.19, 23.5);
  box(brass, 0, 11.4, 0, 33.25, 0.075, 23.96);
  box(light, 0, 10.74, 11.68, 32.7, 0.06, 0.06, 3);
  // Recessed ceiling coffers and suspended concentric luminous hoops.
  box(ink, 0, H - 0.31, 0, 31.73, 0.08, 21.71);
  for (let i = -16; i <= 16; i++) {
    box(i % 2 ? '#966341' : '#744b33', i * 0.957, H - 0.4, 0, 0.22, 0.16, 21.58);
    if (i % 3 === 0) box('#dbcba7', i * 0.957, H - 0.491, 0, 0.07, 0.041, 20.65, 1);
  }
  for (const [x, z, r, y] of [
    [0, Y, 3.57, 5.95],
    [0, Y, 2.93, 6.45],
    [0, Y, 2.3, 6.95],
    ...exhibits.map((d) => [d.x, d.z, 2.16, 5.62]),
  ]) {
    for (let i = 0; i < 4; i++) {
      const a = (tau * (i + 0.5)) / 4;
      f.col(ink).cyl(x + Math.cos(a) * (r - 0.05), z + Math.sin(a) * (r - 0.05), 0.012, y, H - 0.28, 5);
    }
    ring(x, y, z, r, 0.127, 0.146, brass);
    ring(x, y - 0.052, z, r - 0.018, 0.091, 0.059, light, 1);
  }
  finish(f, group, false);
  return group;
}
// Exterior: a projecting stone roof on brass fins around a two-storey
// curtain wall. No shared industrial workshop facade or detached showroom.
function architecture(B, room, signs) {
  const f = new FB();
  f.ext = { aB: [B.idx] };
  const { box, text, ring } = fixtures(f, signs);
  box(stone, 0, -0.16, 0, 32, 0.34, 22);
  box(metal, 0, 5.45, -10.89, 32, 10.9, 0.22);
  box(ink, 0, 7.77, 10.96, 32, 1.42, 0.42);
  box(brass, 0, 7.1, 11.19, 32, 0.064, 0.08);
  box(light, 0, 8.42, 11.2, 32, 0.043, 0.05, 3);

  // Keep the full doorway clear. Portal walls cover only the sides.
  for (const j of sides) {
    for (let k = 0; k < 7; k++) {
      const x = j * (4.05 + k * 1.826);
      f.glass('#9bc3c2').boxC(x, 3.54, 10.92, 0.91, 3.51, 0.018);
      box(metal, x + j * 0.91, 3.54, 10.89, 0.06, 7.08, 0.19);
      if (k % 2 === 1) box(brass, x + j * 0.91, 3.52, 11.16, 0.085, 7.09, 0.53, 0, j * 0.2);
    }
    for (let k = 0; k < 8; k++) {
      const x = j * (1 + 2 * k);
      f.glass('#648989').boxC(x, 9.59, 10.94, 0.993, 1.12, 0.022);
      box(brass, x + j * 0.98, 9.58, 11.01, 0.04, 2.21, 0.15);
    }
    box(ink, j * 15.89, 5.45, 0, 0.22, 10.9, 22);
    box(stone, j * 15.99, 4.1, 0, 0.19, 8.2, 22.1);
    for (let k = 0; k < 19; k++) {
      box(k % 3 ? wood : brass, j * 16.14, 5.38, 10.7 - k * 1.18, 0.36, 10.76, 0.09, 0, 0.32 * j);
      box(k % 3 ? wood : brass, j * 15.7, 3.7, 10.1 - k * 1.14, 0.15, 7.4, 0.15);
    }
    box(stone, j * 15.46, 5.38, 10.93, 0.98, 10.76, 0.91);
    box(brass, j * 15, 5.38, 11.39, 0.064, 10.76, 0.06);
    box(stone, j * 2.39, 3.55, 11, 2.28, 7.1, 0.51);
    for (let k = 0; k < 10; k++)
      box(k % 3 ? wood : brass, j * (1.48 + k * 0.206), 3.49, 11.33, 0.077, 6.98, 0.21, 0, 0.4 * j);
    box(ink, j * 1.26, 1.8, 11, 0.11, 3.6, 0.4);
    box(light, j * 1.33, 1.83, 11.23, 0.023, 3.66, 0.06, 3);
    box(brass, j * 1.3, 1.76, 10.68, 0.13, 3.68, 0.06);
    box(ink, j * 9.6, 5.24, 10.86, 11, 0.13, 0.1);
    box(ink, j * 9.6, 0.14, 10.9, 11, 0.28, 0.19);
  }
  // Layered monogram, fluted entry canopy, clipped boxwood in
  // bronze footed planters and a stone blade on each street corner.
  box(jade, 0, 5.18, 11, 2.55, 3.98, 0.38);
  for (const j of sides) {
    for (let i = 0; i < 3; i++)
      f.col(i ? brass : light, 0, 1).rod([j * (0.72 - 0.137 * i), 5.48, 11.24], [0, 6.63 - 0.192 * i, 11.24], 0.024, 8);
    for (let k = 0; k < 3; k++)
      f.col(k ? brass : light, 0, 1).rod([j * 16.39, 4.6, -2.72 + 0.44 * k], [j * 16.39, 8.32 - 0.65 * k, 0], 0.065, 8);
    for (let k = 0; k < 3; k++)
      f.col(k ? brass : light, 0, 1).rod([j * 16.39, 4.6, 2.72 - 0.44 * k], [j * 16.39, 8.32 - 0.65 * k, 0], 0.065, 8);
    text('A U R U M', 16.44 * j, 3.43, 0, 9.43, 1.73, light, (j * Math.PI) / 2, true);
    box(metal, j * 16.36, 5.44, 0, 0.052, 10.77, 10.9);
    for (const z of [-5.41, 5.41]) box(brass, j * 16.414, 5.44, z, 0.068, 10.74, 0.093);
    const x = 2.68 * j,
      z = 11.96;
    f.col(ink).lathe(
      x,
      z,
      [
        [0, 0],
        [0.31, 0.02],
        [0.32, 0.15],
        [0.46, 0.67],
        [0.47, 0.72],
        [0, 0.72],
      ],
      16
    );
    ring(x, 0.69, z, 0.48, 0.034, 0.06, brass);
    f.col(wood).cyl(x, z, 0.038, 0.68, 1.45, 8);
    for (let n = 0; n < 9; n++) {
      const a = (tau * n) / 9;
      f.col(n % 2 ? '#4b7246' : '#576c38', 0, SURFACE.foliage).sph(
        x + 0.23 * Math.cos(a),
        1.43 + 0.073 * (n % 3),
        z + 0.23 * Math.sin(a),
        0.282,
        0.405,
        0.287,
        8,
        5
      );
    }
    f.col('#669048', 0, SURFACE.foliage).sph(x, 1.75, z, 0.336, 0.32, 0.336, 9, 5);
  }
  // Seat the wood and brass end caps slightly into the canopy top. Both
  // ends of every slat are inside the fascia, not cantilevered past it.
  const canopy = { y: 3.43, height: 0.35, width: 9.7 };
  box(ink, 0, canopy.y, 11.85, canopy.width, canopy.height, 3.2);
  const top = canopy.y + canopy.height / 2;
  for (let i = 0; i < 5; i++) {
    const z = 11.88 + 0.33 * i, half = canopy.width / 2 - 0.14 - 0.10 * (4 - i);
    box(wood, 0, top + 0.054, z, half * 2, 0.12, 0.164);
    for (const j of sides) box(brass, j * half, top + 0.054, z, 0.061, 0.125, 0.165);
  }
  box(brass, 0, 3.47, 13.48, 9.72, 0.17, 0.12);
  for (let i = 0; i < 6; i++) box(light, 0, 3.246, 11.36 + i * 0.37, 9.4, 0.035, 0.044, 3);
  text('A U R U M', 0, 4.96, 11.25, 2.38, 0.74, light, 0, true);
  text('M O T O R S', 0, 4.48, 11.26, 2, 0.27);
  text((B.name || 'Dealership').toUpperCase(), 0, 7.76, 11.22, 19, 1.02, chalk);
  text('S H O W R O O M', 0, 3.7, 10.63, 3.5, 0.28, light, Math.PI);
  // Satin stone tiles, champagne inlays, fluted walnut and deep green stone.
  box('#b6afa1', 0, 0.027, 0, 31.7, 0.028, 21.69);
  for (let i = 0; i < 16; i++)
    for (let k = 0; k < 11; k++) {
      const x = (i - 7.5) * 1.974,
        z = (k - 5) * 1.957;
      box(['#c5bead', '#c9c4b9', '#c6c0b2', '#c8c3b5'][(i * 7 + k * 11 + i * k) % 4], x, 0.043, z, 1.961, 0.016, 1.944);
    }
  for (const j of sides) {
    for (const x of [3.91, 4.05, 14.45]) box(brass, x * j, 0.054, 0, 0.024, 0.005, 21.5);
    box('#60402c', j * 10.1, 3.78, -10.71, 11.74, 7.56, 0.1);
    for (let i = 0; i < 63; i++)
      box(i % 4 === 1 ? '#b9845c' : '#946446', j * (4.2 + i * 0.181), 3.82, -10.61, 0.096, 7.64, 0.14, SURFACE.oak);
    for (const z of [4.2, -4.5]) {
      box(jade, j * 15.6, 3.6, z, 0.18, 6.72, 6.39);
      for (const t of sides) box(light, j * 15.49, 3.6, z + 3.16 * t, 0.06, 6.68, 0.036, 3);
    }
  }
  box(jade, 0, 3.84, -10.6, 8.4, 7.66, 0.32);
  for (const j of sides) {
    box(light, j * 4.15, 3.76, -10.408, 0.038, 7.52, 0.05, 3);
    box(brass, j * 3.99, 3.76, -10.39, 0.033, 7.52, 0.09);
    for (let i = 0; i < 3; i++)
      f.col(i === 0 ? light : brass, 0, 1).rod(
        [j * (1.47 - i * 0.26), 3.86, -10.35],
        [0, 5.94 - i * 0.39, -10.35],
        0.034,
        8
      );
  }
  text('A U R U M', 0, 3.1, -10.37, 6.5, 1.23, light, 0, true);
  text('M O T O R   G A L L E R Y', 0, 2.17, -10.37, 5, 0.32, chalk);
  text('L O U N G E', 0, 9.3, -10.7, 5, 0.42);
  // Carry the lift up the full height of the hall, including when
  // viewed through the glazing before the interior level is streamed.
  if (B.core?.t === 'elevator_s') {
    const e = B.core;
    f.push(e.x, 0, e.z, e.r || 0);
    box(jade, 0, H / 2, 0, 2.62, H, 2.52);
    box(metal, 0, 1.146, 1.263, 1.354, 2.29, 0.004);
    for (const j of sides) {
      box(brass, 0.697 * j, 1.179, 1.276, 0.052, 2.358, 0.082);
      box(ink, 1.257 * j, 3.8, 1.281, 0.065, 7.6, 0.057);
      box(brass, 1.288 * j, 3.8, 1.282, 0.022, 7.6, 0.061);
    }
    box(brass, 0, 2.34, 1.278, 1.45, 0.063, 0.08);
    for (let n = 0; n < 24; n++) box(n % 5 === 0 ? brass : wood, (n - 11.5) * 0.106, 5.54, 1.29, 0.06, 3.98, 0.08);
    f.pop();
    if (!e.r) text('L O U N G E   ↑', e.x, 3.04, e.z + 1.34, 2.18, 0.26);
  }
  // Main stage, bound in brass; engraved radial index on its fixed surround.
  f.col(ink).cyl(0, Y, 3.78, 0.052, 0.115, 96);
  f.col(metal).cyl(0, Y, 3.61, 0.114, ROTUNDA.y - 0.002, 96);
  ring(0, 0.08, Y, 3.8, 0.044, 0.066, brass);
  ring(0, 0.112, Y, 3.67, 0.038, 0.036, light, 3);
  ring(0, 0.202, Y, 3.36, 0.025, 0.003, brass);
  for (let i = 0; i < 72; i++) {
    const r = (tau * i) / 72;
    box(
      i % 6 === 0 ? chalk : brass,
      3.48 * Math.sin(r),
      0.205,
      Y + 3.48 * Math.cos(r),
      0.014,
      0.004,
      i % 6 === 0 ? 0.185 : 0.077,
      0,
      r
    );
  }
  for (const [i, a] of exhibits.entries()) {
    f.push(a.x, 0, a.z, a.yaw);
    const l = i === 1 ? 6.42 : 5.74;
    box(ink, 0, 0.068, 0, 3.47, 0.03, l);
    for (const j of sides) box(brass, j * 1.62, 0.085, 0, 0.034, 0.004, l - 0.13);
    for (const j of sides) box(light, 0, 0.086, j * (l / 2 - 0.081), 3.27, 0.005, 0.029, 2);
    f.pop();
    text('0' + (i + 1), Math.sign(a.x) * 15.48, 4.07, a.z, 3, 1.72, light, (-Math.sign(a.x) * Math.PI) / 2, true);
    text(
      carSpec(a.model).name.toUpperCase(),
      Math.sign(a.x) * 15.47,
      2.85,
      a.z,
      4,
      0.39,
      chalk,
      (-Math.sign(a.x) * Math.PI) / 2
    );
  }
  // Continuous bullnose stone reception desk and gold-edged touch terminal.
  const z = COUNTER.z;
  box(ink, 0, 0.15, z, 3.76, 0.22, 0.89);
  for (let k = 0; k < 56; k++) box(k % 6 ? wood : brass, (k - 27.5) * 0.07, 0.576, z, 0.056, 0.77, 0.95);
  box(jade, 0, 0.6, z + 0.479, 2.31, 0.684, 0.033);
  box(brass, 0, 0.21, z + 0.48, 3.97, 0.05, 0.043);
  box(chalk, 0, 1, z, 4.17, 0.115, 1.12);
  box(light, 0, 0.926, z + 0.514, 4.03, 0.029, 0.04, 3);
  box(brass, 0, 1.2, z, 0.18, 0.31, 0.18);
  box(ink, 0, 1.55, z, 1.6, 0.81, 0.088);
  box(jade, 0, 1.55, z + 0.05, 1.51, 0.72, 0.023);
  box(light, 0, 1.237, z + 0.065, 1.45, 0.014, 0.01, 3);
  text('A U R U M', 0, 0.61, z + 0.51, 1.87, 0.38, light, 0, true);
  text('BROWSE CARS', 0, 1.647, z + 0.07, 1.31, 0.178, chalk);
  text('SELECT    /    BUY', 0, 1.42, z + 0.071, 1.29, 0.088);
  for (const j of sides) {
    box(ink, 1.44 * j, 1.1, z, 0.47, 0.08, 0.32);
    for (let k = 0; k < 12; k++)
      f.col(brass).cyl(1.44 * j + ((k % 4) - 1.5) * 0.1, z + 0.1 * ((k % 3) - 1), 0.031, 1.14, 1.16, 8);
  }
  finish(f, room, true);
}
// Feathered contact occlusion gives the turntable and exhibits a grounded
// silhouette without projecting the exterior sun through the ceiling.
function contact(w, l) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 p;void main(){vec2 q=abs(p); gl_FragColor=vec4(0.015,0.013,0.011,.75*(1.-smoothstep(.18,1.,pow(q.x,4.)+pow(q.y,4.))));}',
  });
  const m = new T.Mesh(new T.PlaneGeometry(w * 1.4, l * 1.16), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.007;
  return m;
}
export function createSalon(m, B, root, ground) {
  const hall = new T.Group(),
    signs = new T.Group(),
    yard = new T.Group();
  hall.name = 'Aurum · showroom';
  hall.position.set(B.x, floorAt(B, 0), B.z);
  hall.rotation.y = bRot(B);
  const overhead = makeOverhead();
  hall.add(signs, overhead);
  root.add(yard);
  root.updateMatrixWorld(true);
  root.attach(hall);
  architecture(B, hall, signs);
  const { box, text } = fixtures(ground, yard);
  // Three apron spaces along the glass, not in the side lot. The
  // numbered plinths are outside door swings and the driver's sightline.
  for (const [i, z] of handover.entries()) {
    const no = '0' + (i + 1);
    box(brass, pickupS - pickupHalf + 0.04, 0.001, z, 0.08, 0.012, 4.30);
    for (const j of sides) {
      box(brass, pickupS, 0.003, z + j * 2.19, pickupHalf * 2, 0.014, 0.085);
      box(light, pickupS + pickupHalf - 0.33, 0.012, z + j * 2.19, 0.66, 0.009, 0.092, 3);
    }
    const side = z + signOffset;
    box(metal, signS, 0.09, side, 0.5, 0.22, 1.32);
    box(ink, signS, 0.82, side, 0.21, 1.38, 1.19);
    box(brass, signS, 1.49, side, 0.225, 0.07, 1.21);
    text(no, signS + 0.113, 0.9, side, 1, 0.66, light, Math.PI / 2, true);
    text('PICKUP', signS + 0.114, 0.48, side, 1.01, 0.21, chalk, Math.PI / 2);
    const mark = text('PICKUP  ' + no, pickupS + pickupHalf - 0.42, 0.012, z, 3.5, 0.5, light);
    mark.rotateY(Math.PI / 2).rotateX(-Math.PI / 2);
  }
  // Paint the inventory stalls directly on the continuous sales lot.
  for (const d of dealerStock) {
    const face = Math.cos(d.angle);
    for (const j of sides) {
      box('#c8c2b0', d.s, 0.002, d.f + 1.407 * j, 6.81, 0.013, 0.071);
      box(brass, d.s + face * 3.35, 0.003, d.f + 1.119 * j, 0.092, 0.014, 0.57);
    }
    box(ink, d.s - face * 3.18, 0.045, d.f, 0.25, 0.11, 2);
    for (const j of sides) box('#e1c27b', d.s - face * 3.18, 0.102, d.f + j * 0.67, 0.26, 0.01, 0.3);
  }
  // Low, warm-lit stone borders rather than a canopy over the cars.
  for (const { s, f, ds, df } of borders) {
    box(stone, s, 0.21, f, ds * 2, 0.48, df * 2);
    box(metal, s, 0.453, f, ds * 2 - 0.19, 0.033, df * 2 - 0.19);
    const vertical = df > ds,
      length = (vertical ? df : ds) - 0.36;
    for (let k = -length, i = 0; k <= length; k += 0.49, i++) {
      const x = s + (vertical ? 0 : k),
        z = f + (vertical ? k : 0);
      ground
        .col(['#55723e', '#456a43', '#657e48'][i % 3], 0, SURFACE.foliage)
        .sph(x, 0.57, z, 0.37, 0.26 + (i % 3) * 0.035, 0.37, 7, 4);
    }
    if (vertical) box(light, s + ds + 0.005, 0.32, f, 0.037, 0.055, df * 2 - 0.07, 3);
    else box(light, s, 0.32, f - Math.sign(f - 20) * (df + 0.005), ds * 2 - 0.07, 0.055, 0.037, 3);
  }
  const outbound = text('E X I T', 8.6, 0.005, lotExit, 2.8, 0.7, chalk);
  outbound.rotateY(-Math.PI / 2).rotateX(-Math.PI / 2);
  box(chalk, 10.66, -0.002, lotExit, 2.13, 0.014, 0.16);
  for (const j of sides) box(chalk, 11.36, -0.001, lotExit + 0.38 * j, 1.19, 0.014, 0.16, 0, (Math.PI / 4) * j);
  finish(ground, root, false);
  const centre = { ...ROTUNDA, model: 'apex', yaw: 0.9 };
  const rows = [centre, ...exhibits.map((x) => ({ ...x, y: 0.087 }))];
  function release(d) {
    if (d === inspected) inspect(null);
    d.car?.dispose();
    d.car = null;
    if (d.shade) {
      d.shade.removeFromParent();
      d.shade.geometry.dispose();
      d.shade.material.dispose();
      d.shade = null;
    }
  }
  function build(d) {
    const s = carSpec(d.model),
      car = (d.car = customCar(s, stock(s)));
    car.group.position.set(d.x, d.y, d.z);
    car.group.rotation.y = d.yaw;
    for (const o of [...car.body.children, car.wheels]) {
      const mat = o.material;
      if (mat?.color && !mat.transparent && !o.name) {
        // Keep the albedo and cabin atlas. A white emissive tint obliterates
        // dark upholstery, gauge faces and the projector recesses.
        mat.color.multiplyScalar(0.82);
        mat.shininess = 63;
        // Local photographic fill: modulate actual paint, leather and
        // trim, not a white emissive wash or a city-wide point light.
        const base = mat.onBeforeCompile,
          key = mat.customProgramCacheKey();
        mat.customProgramCacheKey = () => key + '-salon';
        mat.onBeforeCompile = (shader, renderer) => {
          base.call(mat, shader, renderer);
          shader.uniforms.salonNight = GU.uNight;
          shader.fragmentShader =
            'uniform float salonNight;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
              vec3 upSalon=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
              float facingSalon=dot(normal,upSalon);
              float fillSalon=.32+.41*smoothstep(-.5,.8,facingSalon);
              totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.945,.86)*fillSalon*salonNight;`
            );
        };
      }
    }
    d.shade = contact(car.dim.W, car.dim.L);
    car.group.add(d.shade);
    hall.add(car.group);
    d.doors = [0, 0, 0, 0];
    d.want = [0, 0, 0, 0];
  }
  // The sales floor uses independent display cars, not Traffic. Keep the
  // physical cabin under the actual Seats & doors camera on either stand.
  const I = new T.Matrix4(), at = new T.Vector3();
  const cabin = new Z32Cabin(hall, { value: 0 });
  const separateCabin = (row) => row.model === 'z32' || !!row.car.asset.cockpit?.gt;
  // The normal player camera is restored before the lot update, and the
  // preview camera is positioned afterwards. Distance to the player is not
  // a reliable way to identify the car on screen (especially at the desk).
  let inspected = null;
  function inspect(row) {
    inspected = row;
    cabin.preview(row && separateCabin(row) ? row.car : null);
    row?.car.precision?.update(0);
  }

  return {
    root,
    hall,
    rows,
    centre,
    B,
    m,
    inspect,
    warm() {
      for (const row of rows) if (!row.car) {
        build(row);
        row.car.group.visible = false;
      }
    },
    get interiorStatus() {
      if (!inspected) return '';
      const { car } = inspected;
      const separate = separateCabin(inspected);
      if (separate ? cabin.mesh?.visible : !car.precision || car.precision.active) return '';
      const retryAt = separate ? cabin.retryAt : car.asset.precision.retryAt;
      return retryAt > performance.now() ? 'retry' : 'loading';
    },
    choose(model) {
      if (!carSpec(model)) return;
      if (centre.model !== model) {
        release(centre);
        centre.model = model;
      }
      if (!centre.car) build(centre);
      return centre;
    },
    update(p, dt, app) {
      const dist = Math.hypot(p.x - m.x, p.z - m.z);
      root.visible = dist < 1350;
      const near = dist < 102;
      const cutaway = S.focus?.b === B.idx && !app.player?.active;
      overhead.visible = !cutaway;
      signs.visible = near && !cutaway;

      let closest = null, distance = 15;
      for (const row of rows) {
        if (!near) {
          if (row.car) row.car.group.visible = false;
          continue;
        }
        if (!row.car) build(row);
        const car = row.car;
        car.group.visible = true;
        if (car.precision && app.stage?.camera)
          car.precision.update(
            row === inspected ? 0 : car.group.getWorldPosition(at).distanceToSquared(app.stage.camera.position)
          );
        if (row === centre && !app.salon?.active) row.yaw += Math.min(0.08, dt) * 0.19;
        car.group.rotation.y = row.yaw;
        let moved = false;
        for (let i = 0; i < 4; i++) {
          if (row.want[i] === row.doors[i]) continue;
          row.doors[i] += T.MathUtils.clamp(row.want[i] - row.doors[i], -dt * 2.4, dt * 2.4);
          moved = true;
        }
        if (moved) car.pose(I, row.doors, 0, 0, null, 0);
        if (inspected) {
          if (row === inspected && separateCabin(row)) closest = car;
        } else if (separateCabin(row) && app.stage?.camera) {
          const d = car.group.getWorldPosition(at).distanceToSquared(app.stage.camera.position);
          if (d < distance) {
            distance = d;
            closest = car;
          }
        }
      }
      cabin.preview(closest);
    },
    dispose() {
      cabin.dispose();
      for (const d of rows) release(d);
      root.removeFromParent();
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}
