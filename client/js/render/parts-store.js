// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The sales floor faces the street (+z in the building frame). The glazed
// link, folded fascia and roof overlap the workshop's side wall. No second lot.
import * as T from 'three';
import { departments, counter, partsHeight as H } from '/shared/parts.js';
import { glows, finishes } from '/shared/garage.js';
import { bRot } from '/shared/geom.js';
import { floorAt } from '/shared/constants.js';
import { FB } from './furniture.js';
import { makeFurnMat, SURFACE } from './mats.js';
import { lettering } from './airport.js';
import { workLights } from './garage-car.js';
import { makePart } from './part-models.js';
import { GU } from './scene.js';
const black = '#10151b',
  ink = '#222a35',
  stone = '#c5c7cb',
  metal = '#707f8b',
  light = '#f3f8ff',
  red = '#f25028',
  amber = '#ffae46',
  ash = '#474f59',
  wood = '#ae7754',
  tau = 2 * Math.PI;
const palette = ['#cc4c29', '#e5a356', '#e9dbbd', '#1c6779', '#393f59', '#67b9d0', '#bb3140', '#75859c'];
function batch(f, root, cut = false) {
  const g = f.build();
  for (const glass of [false, true]) {
    const geo = glass ? g.glass : g.geo;
    if (!geo) continue;
    const mat = makeFurnMat({ lit: true, withB: cut, glass });
    if (glass) {
      mat.opacity = 0.165;
      mat.side = T.DoubleSide;
      mat.forceSinglePass = true;
    }
    const m = new T.Mesh(geo, mat);
    m.receiveShadow = !glass;
    root.add(m);
  }
}
// A single backlit customer screen for both point-of-sale terminals. The
// actual checkout opens on interaction; these remain legible from the door.
function counterScreen() {
  const image = document.createElement('canvas');
  image.width = 768;
  image.height = 440;
  const g = image.getContext('2d');
  g.fillStyle = '#0c1421';
  g.fillRect(0, 0, 768, 440);
  const text = (s, x, y, size, c = '#f5f7fc') => {
    g.fillStyle = c;
    g.font = 'bold ' + size + 'px system-ui';
    g.fillText(s, x, y);
  };
  g.fillStyle = '#f3633c';
  g.fillRect(33, 34, 11, 39);
  text('S H I F T   /   PARTS', 61, 66, 33);
  text('SERVICE DESK', 516, 62, 23, '#93a7bc');
  g.fillStyle = '#384659';
  g.fillRect(32, 96, 704, 3);
  text('Build your car', 32, 176, 57);
  text('01    Select a vehicle', 36, 239, 29, '#bfcee6');
  text('02    Browse compatible parts', 36, 288, 29, '#bfcee6');
  g.fillStyle = '#f96c3e';
  g.fillRect(33, 330, 700, 76);
  text('SHOP PARTS', 259, 381, 36, '#130e14');
  for (let i = 0; i < 3; i++) {
    g.fillStyle = ['#78281c', '#b64c33', '#f47652'][i];
    const x = 575 + i * 48;
    g.beginPath();
    g.moveTo(x, 301);
    g.lineTo(x + 44, 123);
    g.lineTo(x + 73, 123);
    g.lineTo(x + 29, 301);
    g.fill();
  }
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.Mesh(new T.PlaneGeometry(0.796, 0.461), new T.MeshBasicMaterial({ map }));
}
export function partsStore(B, root) {
  const hall = new T.Group(),
    upper = new T.Group(),
    signs = new T.Group(),
    displays = new T.Group();
  hall.name = 'SHIFT · Parts gallery';
  upper.name = 'SHIFT · Canopy and overhead';
  displays.name = 'SHIFT · Parts samples';
  hall.position.set(B.x, floorAt(B, 0), B.z);
  hall.rotation.y = bRot(B);
  root.updateMatrixWorld(true);
  root.attach(hall);
  hall.add(upper, signs, displays);
  const f = new FB(),
    u = new FB(),
    goods = new FB();
  f.ext = { aB: [B.idx] };
  const draw =
    (g) =>
    (c, x, y, z, w, h, d, e = 0, yaw = 0) =>
      g.col(c, 0, e || (c === wood ? SURFACE.oak : 0)).boxC(x, y, z, w / 2, h / 2, d / 2, yaw);
  let box = draw(f);
  const cap = draw(u);
  const sign = (str, x, y, z, w, h, color = light, yaw = 0, group = signs) => {
    const o = lettering(str, w, h, color);
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    (y < 2.1 ? displays : group).add(o);
    return o;
  };
  // Stone, inset service strips and wide glass doors at the real entrance.
  box(ink, 0, -0.14, 0, 32, 0.278, 22);
  for (let i = -8; i < 8; i++)
    for (let j = -5; j <= 5; j++)
      box((i + j) % 2 ? '#767e87' : '#7b838c', i * 2 + 1, 0.008, j * 2, 1.989, 0.023, 1.989, SURFACE.satin);
  box(ink, 0, 0.025, 9.67, 4.12, 0.024, 2.29);
  for (let j = 0; j < 17; j++) box(ash, 0, 0.04, 8.62 + 0.126 * j, 3.89, 0.011, 0.044);
  box(black, 0, 4.54, -10.9, 32, 9.14, 0.2);
  for (const side of [-1, 1]) {
    const x = side * 15.89;
    box(ink, x, 4.48, 0, 0.23, 9.07, 22);
    box(wood, side * 15.74, 2.52, -1, 0.082, 4.98, 16.9);
    for (let i = -11; i <= 11; i++) box(black, side * 15.67, 2.57, i * 0.72 - 1, 0.077, 4.99, 0.175);
    box(ink, side * 15.6, 2.45, 0, 0.1, 3.12, 9.74);
    box(red, side * 15.52, 0.77, 0, 0.05, 0.093, 10);
    sign(
      side < 0 ? 'AERO   /   DESIGN' : 'COLOR   /   LAB',
      side * 15.51,
      3.35,
      0,
      7,
      0.75,
      light,
      (-side * Math.PI) / 2
    );
    for (const z of [-7.65, -4.84, 4.8, 7.7]) box(light, side * 15.52, 2.51, z, 0.08, 4.6, 0.09, 1);
    // Upper lounge behind smoked glass, vertical sun fins and returns.
    f.glass('#91c6dd').boxC(side * 8.78, 2.3, 10.84, 7.067, 2.29, 0.037);
    for (let i = 0; i <= 8; i++) {
      const X = side * (1.72 + i * 1.77);
      box(black, X, 2.338, 10.895, 0.087, 4.68, 0.224);
      if (i > 0) box(metal, X - 0.067 * side, 2.338, 10.985, 0.035, 4.68, 0.054);
    }
    box(black, side * 1.68, 1.84, 10.96, 0.24, 3.68, 0.52);
    box(light, side * 1.68, 1.92, 11.245, 0.052, 3.38, 0.058, 1);
    box(ink, side * 8.78, 0.18, 10.84, 14.1, 0.36, 0.22);
    for (let i = 0; i < 4; i++) box(red, side * (15.82 - i * 0.29), 4.64, 11.13, 0.142, 9.12, 0.62, 0, 0.48 * side);
    for (const z of [8.3, 2.96, -2.89, -8.53]) {
      const X = side * 4.31;
      box(black, X, 0.025, z, 0.071, 0.016, 4.61);
      box(amber, X + 0.084 * side, 0.027, z, 0.041, 0.016, 4.61, 1);
    }
  }
  f.glass('#75a2b3').boxC(0, 7.28, 10.87, 15.8, 1.395, 0.048);
  for (let i = -8; i <= 8; i++) box(ink, i * 1.92, 7.27, 10.98, 0.12, 2.93, 0.23);
  box(ink, 0, 5.22, 10.94, 32, 1.15, 0.8);
  box(red, 0, 4.72, 11.38, 31.98, 0.137, 0.135);
  box(black, 0, 8.94, 10.92, 32.48, 0.82, 0.95);
  box(red, 0, 9.23, 11.412, 32.47, 0.103, 0.062);
  box(ink, 0, 4.04, 11.71, 10.13, 0.59, 2.16);
  box(light, 0, 3.752, 12.71, 10.07, 0.053, 0.112, 1);
  sign('S H I F T    /    P A R T S    G A L L E R Y', 0, 5.275, 11.381, 23, 0.94);
  sign('SERVICE   COUNTER', 0, 4.06, 12.815, 7, 0.472, amber);
  box(ink, 0, 4.247, 10.921, 3.57, 1.047, 0.19);
  // A full-depth return connects the former gap (module f=2..4.34).
  box(ink, -17.095, 2.85, -4, 2.3, 6.03, 14.1);
  box(ink, -17.099, 5.342, 3.22, 2.26, 1.199, 0.62);
  box(red, -17.1, 5.844, 3.546, 2.252, 0.121, 0.098);
  for (let j = 0; j < 7; j++) box(metal, -16.175 - j * 0.303, 2.32, 3.101, 0.103, 4.74, 0.16);
  box(black, -16.035, 4.86, 7.13, 0.625, 1.19, 8.46);
  box(red, -16.37, 4.683, 7.13, 0.069, 0.145, 8.43);
  box(ink, -16.43, 4.51, 7.16, 1.53, 0.286, 8.16);
  box(light, -17.17, 4.38, 7.16, 0.068, 0.069, 8, 1);
  sign('B A Y   0 1', -16.36, 5.063, 7.13, 5, 0.57, light, -Math.PI / 2);
  // Keep the furniture intact when Sim cuts the surrounding walls.
  box = draw(goods);
  // Perforated stock wall. Bins have dividers, shelf-edge tags, two
  // packaging heights and gasket bands. Keep the lift to the right clear.
  box(black, 0, 1.568, -10.32, 19.88, 3.119, 0.8);
  for (let bay = 0; bay < 8; bay++) {
    const x = (bay - 3.5) * 2.46;
    box(metal, x - 1.21, 1.522, -10.22, 0.062, 3.035, 0.906);
    for (let j = 0; j < 5; j++) {
      const y = 0.215 + j * 0.575;
      box(ash, x, y, -10.13, 2.41, 0.051, 0.69);
      box(j === 4 ? amber : metal, x, y + 0.04, -9.79, 2.4, 0.074, 0.056, j === 4 ? 1 : 0);
      for (let i = 0; i < 4; i++) {
        const X = x + (i - 1.5) * 0.57,
          c = palette[(bay * 3 + (j >> 1) + (i % 2)) % palette.length],
          h = 0.302 + 0.087 * ((i + j + bay) % 2);
        box(c, X, y + h / 2 + 0.052, -10.119, 0.521, h, 0.52);
        box(ink, X, y + 0.164, -9.851, 0.515, 0.082, 0.017);
        box(stone, X + 0.108, y + 0.167, -9.84, 0.14, 0.046, 0.009);
        if (i % 2 === 0) box(light, X, y + 0.021, -9.744, 0.238, 0.059, 0.009);
      }
    }
  }
  box(red, 0, 3.343, -10.552, 20.34, 0.077, 0.091);
  sign('SHIFT    /    PERFORMANCE  PARTS', 0, 4.065, -10.45, 17.13, 1.05);
  // Walnut, red enamel, satin-metal edges, a pair of lit POS terminals.
  const z = counter.z;
  const screen = counterScreen();
  box(black, 0, 0.536, z, 4.91, 1.064, 1.29);
  for (let k = -12; k <= 12; k++) box(wood, k * 0.194, 0.56, z + 0.679, 0.163, 0.803, 0.097);
  box(ink, 0, 0.587, z + 0.732, 2.575, 0.602, 0.072);
  sign('S H I F T', 0, 0.617, z + 0.781, 1.914, 0.368);
  box(red, 0, 0.175, z + 0.74, 5.014, 0.073, 0.035, 1);
  box(black, 0, 1.087, z, 5.28, 0.147, 1.54);
  for (const j of [-1, 1]) {
    const x = j * 1.79;
    box(ash, x, 1.29, z, 0.164, 0.298, 0.127);
    box(ink, x, 1.61, z, 0.87, 0.56, 0.095);
    const terminal = j < 0 ? screen : screen.clone();
    terminal.position.set(x, 1.61, z + 0.052);
    displays.add(terminal);
    box(light, x + 0.374, 1.355, z + 0.051, 0.023, 0.009, 0.008, 1);
    // Card rail, customer-facing keypad and receipt printer.
    box(ash, x - j * 0.672, 1.263, z + 0.31, 0.245, 0.182, 0.342);
    box(black, x - j * 0.672, 1.358, z + 0.307, 0.206, 0.014, 0.248);
    box(amber, x - j * 0.672, 1.366, z + 0.224, 0.153, 0.008, 0.039, 1);
    for (let a = -1; a <= 1; a++)
      for (let b = 0; b < 3; b++)
        box(
          b === 2 && a === 1 ? red : stone,
          x - j * 0.672 + a * 0.053,
          1.37,
          z + 0.285 + b * 0.047,
          0.036,
          0.008,
          0.031
        );
    box(ink, x - j * 1.096, 1.281, z - 0.168, 0.398, 0.228, 0.434);
    box(black, x - j * 1.096, 1.4, z - 0.168, 0.29, 0.015, 0.039);
    box(stone, x - j * 1.096, 1.433, z - 0.168, 0.182, 0.084, 0.015);
    box(ink, x, 1.21, z + 0.401, 0.696, 0.074, 0.222);
    for (let i = -5; i <= 5; i++) box(metal, x + 0.055 * i, 1.259, z + 0.409, 0.046, 0.019, 0.114);
  }
  // Two compact wall collections flank the main product islands. The
  // swatches use actual underbody lighting and paint families.
  for (let i = 0; i < 8; i++) {
    const z = (i - 3.5) * 1.032;
    for (let t = 0; t < 3; t++) {
      const y = 1.14 + t * 0.52;
      box(black, 15.47, y, z, 0.131, 0.47, 0.986);
      box(t === 0 ? glows[i] : t === 1 ? palette[i] : finishes[i], 15.39, y, z, 0.058, 0.374, 0.888, t === 0 ? 1 : 0);
      box(light, 15.35, y + 0.107, z, 0.021, 0.029, 0.788);
      box(metal, 15.361, y - 0.123, z, 0.021, 0.016, 0.793);
    }
    box(glows[i], 15.42, 2.69, z, 0.069, 0.081, 0.916, 1);
    // Fluted bays and satin color cards on the aero studio wall.
    box(black, -15.47, 1.835, z, 0.111, 1.963, 0.943);
    for (let j = 0; j < 4; j++) {
      box(palette[(i + j) % 8], -15.397, 1.183 + j * 0.429, z, 0.123, 0.364, 0.785, 0, 0.058);
      box(light, -15.323, 1.267 + j * 0.429, z + 0.041, 0.012, 0.022, 0.56);
    }
  }
  // Floating circular light over the central twin compressor pedestal.
  cap(black, 0, H - 0.14, 0, 32, 0.273, 22);
  cap(ash, 0, 9.164, 0, 32.45, 0.285, 22.42);
  for (let i = -7; i <= 7; i++) cap(ink, i * 2, H - 0.385, 0, 0.159, 0.273, 21.8);
  for (const j of [-1, 1])
    for (const x of [3.5, 6.78, 9.24, 12.29]) {
      cap(light, j * x, H - 0.541, 0, 0.081, 0.053, 19.8, 1);
      cap(black, j * x, 9.36, 0, 0.075, 0.117, 21.9);
    }
  for (const r of [2.8, 3.07]) {
    u.col(black).cyl(0, -1.55, r, 4.21, 4.48, 64, r, false);
    u.col(light, 0, 1).lathe(
      0,
      -1.55,
      [
        [r - 0.096, 4.225],
        [r - 0.096, 4.198],
        [r, 4.198],
        [r, 4.225],
      ],
      64
    );
    for (let k = 0; k < 6; k++)
      cap(metal, Math.cos((tau * k) / 6) * r, 4.88, -1.55 + Math.sin((tau * k) / 6) * r, 0.025, 1.18, 0.025);
  }
  const samples = [];
  for (const a of departments) {
    const { x, z, yaw, hw, hd } = a,
      hero = a.id === 'boost';
    const w = yaw ? 2 * hd : 2 * hw,
      d = yaw ? 2 * hw : 2 * hd;
    const X = (i, k) => x + Math.cos(yaw) * i + Math.sin(yaw) * k,
      Z = (i, k) => z - Math.sin(yaw) * i + Math.cos(yaw) * k;
    const local = (color, i, h, k, W, hg, D, em) => box(color, X(i, k), h, Z(i, k), W, hg, D, em, yaw);
    local(black, 0, 0.167, 0, w - 0.22, 0.32, d - 0.2);
    local(hero ? red : ash, 0, 0.579, 0, w - 0.084, 0.642, d - 0.083);
    local(ink, 0, 0.915, 0, w, 0.119, d);
    local(amber, 0, 0.84, d / 2 - 0.029, w - 0.15, 0.042, 0.039, 1);
    local(black, 0, 0.582, d / 2 - 0.014, w - 0.3, 0.359, 0.074);
    const title = a.no + '   /   ' + a.name.toUpperCase();
    sign(title, X(0, d / 2 + 0.045), 0.591, Z(0, d / 2 + 0.045), w - 0.61, 0.296, light, yaw);
    sign(title, X(0, -d / 2 - 0.009), 0.584, Z(0, -d / 2 - 0.009), w - 0.6, 0.304, light, yaw + Math.PI);
    for (let k = 0; k < 4; k++) local(metal, (k - 1.5) * w * 0.214, 0.396, -d / 2 + 0.038, w * 0.19, 0.022, 0.071);
    const pieces = {
      boost: ['turbo', 'supercharger'],
      power: ['engine', 'intake'],
      drive: ['gearbox', 'diff'],
      ride: ['suspension', 'handling'],
      exhaust: ['exhaust'],
      aero: ['wing'],
      wheels: ['rim', 'tires'],
      stop: ['brakes', 'brakes'],
      paint: ['paint', 'glow'],
    }[a.id];
    for (const [j, asset] of pieces.entries()) {
      const i = pieces.length === 1 ? 0 : (j - 0.5) * w * 0.474;
      goods.col(black).cyl(X(i, 0), Z(i, 0), hero ? 0.909 : 0.693, 0.97, 1.044, 32);
      goods.col(light, 0, 1).cyl(X(i, 0), Z(i, 0), hero ? 0.916 : 0.699, 0.985, 1.003, 32, hero ? 0.916 : 0.699, false);
      if (
        asset === 'turbo' ||
        asset === 'brakes' ||
        asset === 'suspension' ||
        asset === 'handling' ||
        asset === 'engine'
      ) {
        const c = hero ? 0.512 : 0.331;
        local(ash, i, 1.084, 0, 2 * c, 0.083, 0.478);
        local(black, i, 1.118, 0, 2 * c, 0.035, 0.469);
        for (const side of [-1, 1]) {
          local(metal, i + c * side * 0.54, 1.217, -0.068, 0.068, 0.24, 0.138);
          local(ink, i + c * side * 0.54, 1.344, -0.056, 0.116, 0.065, 0.181);
        }
      }
      samples.push({
        x: X(i, 0),
        z: Z(i, 0),
        asset,
        yaw: yaw + (j === 0 ? 0.3 : -0.39),
        size: hero ? 1.61 : pieces.length === 1 ? 2.598 : 1.236,
        n: asset === 'wing' ? 3 : asset === 'engine' ? 2 : asset === 'intake' ? 1 : j + 1,
      });
    }
    if (!hero) {
      const y = 3.579;
      cap(ink, x, y, z, 3.652, 0.601, 0.143, 0, yaw);
      cap(red, X(-1.656, 0), y, Z(-1.656, 0), 0.166, 0.593, 0.178, 1, yaw);
      sign(title, X(0, 0.088), y, Z(0, 0.088), 3.037, 0.398, light, yaw, upper);
      sign(title, X(0, -0.088), y, Z(0, -0.088), 3.037, 0.398, light, yaw + Math.PI, upper);
      for (const j of [-1, 1]) cap(metal, X(j * 1.41, 0), 4.53, Z(j * 1.41, 0), 0.028, 1.42, 0.028);
    }
  }
  batch(goods, hall);
  batch(f, hall, true);
  batch(u, upper);
  workLights(hall, GU.uNight, 0.97);
  let next = 0;
  return {
    hall,
    update(near, cut) {
      upper.visible = !cut;
      signs.visible = near && !cut;
      displays.visible = near;
      if (near && next < samples.length) {
        const s = samples[next++],
          o = makePart({ asset: s.asset, n: s.n }, false);
        o.scale.setScalar(s.size);
        o.rotation.y = s.yaw;
        o.position.set(s.x, 1.049, s.z);
        workLights(o, GU.uNight, 1.1);
        displays.add(o);
      }
    },
  };
}
