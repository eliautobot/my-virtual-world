// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One local instrument atlas. No canvas, texture or extra draw per traffic car.
// The car's physical bezels determine the size and position of each region.
import * as T from 'three';
import { cruiseRev } from '../player/powertrain.js';
import { Z32_DIAL_ARC, z32Mph, z32SpeedAngle } from './z32-cockpit.js';
const width = 768,
  height = 512;
let meter;
function createMeter(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const mesh = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: texture, toneMapped: false }));
  mesh.matrixAutoUpdate = false;
  mesh.name = 'Cockpit instruments';
  scene.add(mesh);
  return { mesh, texture, g: canvas.getContext('2d'), at: -Infinity, last: '' };
}
function arrange(m, cabin) {
  const positions = [],
    uv = [],
    indices = [];
  let top = 0;
  // Allocate by physical height so circular dials stay circular even on a
  // vertical centre stack. Looking forward, +X is the driver's left.
  const density = Math.min(width / Math.max(...cabin.panels.map((p) => p.w)), height / cabin.panels.reduce((s, p) => s + p.h, 0));
  m.regions = cabin.panels.map(({ x, y, z, w, h, type, rake = 0 }, i) => {
    const right = x - w / 2,
      left = x + w / 2,
      bottom = y - h / 2,
      up = y + h / 2,
      dz = (rake * h) / 2;
    positions.push(left, bottom, z - dz, right, bottom, z - dz, right, up, z + dz, left, up, z + dz);
    const W = Math.floor(w * density),
      H = Math.floor(h * density);
    const u = (W - 1) / width,
      t = 1 - (top + 1) / height,
      b = 1 - (top + H - 1) / height;
    uv.push(0, b, u, b, u, t, 0, t);
    const j = i * 4;
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
    top += H;
    return { type, W, H, top: top - H };
  });
  const geo = m.mesh.geometry;
  geo.dispose();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  m.cabin = cabin;
  m.at = -Infinity;
  m.last = '';
}
export function updateCockpitDisplay(scene, pose, car, now, cabin, grid, engine) {
  if (!pose) {
    if (meter) meter.mesh.visible = false;
    return;
  }
  meter ??= createMeter(scene);
  const { mesh, texture, g } = meter;
  mesh.visible = true;
  mesh.matrix.copy(pose);
  mesh.matrixWorldNeedsUpdate = true;
  if (meter.cabin !== cabin) arrange(meter, cabin);
  // On the Z32 the first six indices are the fallback cluster. The
  // loaded cockpit has real gauge rims, digits and moving pointers.
  // Keep only the radio's live trip readout. Do not cover the 3D dials.
  mesh.geometry.setDrawRange(cabin.physical && !cabin.gt ? 6 : 0, Infinity);
  // Match the 3D pointer on acceleration and braking. Each numeral comes
  // directly from v, never from the already-rounded value in the other unit.
  const z32 = cabin.kind === 'z32';
  const mph = z32 || cabin.gt ? Math.round(z32Mph(car.v)) : null;
  if (!z32 && !cabin.gt && now - meter.at < 125) return;
  meter.at = now;
  const speed = Math.round(Math.abs(car.v) * 3.6);
  const direction = ((Math.round((car.yaw * 180) / Math.PI) % 360) + 360) % 360;
  const compass = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'][Math.round(direction / 45) % 8];
  const motor = engine?.mine;
  const gear = car.v < -0.25 ? 'R' : !motor || motor.electric || speed < 2 ? 'D' : String(motor.gear);
  const mapped = grid && car.x >= grid.minX && car.x <= grid.maxX && car.z >= grid.minZ && car.z <= grid.maxZ;
  const offroad = cabin.kind === 'ridgeback' || cabin.kind === 'monarch';
  const q = offroad && car.rotation;
  const incline = (v) => Math.round((Math.asin(Math.min(1, Math.max(-1, v))) * 180) / Math.PI);
  const pitch = q ? incline(2 * (q.x * q.y + q.z * q.w)) : 0,
    bank = q ? incline(2 * (q.y * q.z - q.x * q.w)) : 0;
  // Only this analogue tach needs engine state, sampled with the dials,
  // not per frame. A muted client can still follow the road-speed ratios.
  let revs = 0;
  if (cabin.kind === 'z32' && !cabin.physical) {
    revs = Math.round(70 * Math.min(1.05, motor?.rpm ?? cruiseRev('z32',car.v)));
  }
  // The physical Z only uses the trip strip. Do not re-upload its atlas
  // for position changes, or for turns within one compass heading.
  const key = cabin.gt || (z32 && cabin.physical)
    ? [mph, speed, compass].join(':')
    : [mph, speed, direction, gear, pitch, bank, revs, mapped ? Math.round(car.x) : null, mapped ? Math.round(car.z) : null].join(':');
  if (key === meter.last) return;
  meter.last = key;
  const { kind, name } = cabin;
  const sport = kind === 'veloce',
    apex = kind === 'apex',
    pickup = kind === 'pickup' || kind === 'ridgeback',
    suv = kind === 'suv' || kind === 'monarch',
    cab = kind === 'taxi';
  const white = '#eef6ff',
    muted = '#a2b3c5',
    accent = pickup
      ? '#ff9d45'
      : suv
        ? '#ffc58b'
        : sport
          ? '#ffbc39'
          : apex
            ? '#ff5146'
            : cab
              ? '#e0b781'
              : kind === 'compact'
                ? '#f2493c'
                : '#6fe0f2';
  const label = (t, x, y, size, color = white, weight = 600) => {
    g.fillStyle = color;
    g.font = weight + ' ' + size + 'px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x, y);
  };
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  function dial(x, y, r, heading = false) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#546270';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < (heading ? 24 : 41); i++) {
      const a = heading ? (i * Math.PI) / 12 : -2.35 + i * 0.1175;
      g.save();
      g.rotate(a);
      rect(-1, -0.925 * r, 2, i % 4 ? 0.066 * r : 0.14 * r, !heading && i >= 32 ? accent : muted);
      g.restore();
      if (!heading && i % 8 === 0) label(i * 5, Math.sin(a) * 0.666 * r, -Math.cos(a) * 0.666 * r, r * 0.17);
    }
    if (heading) label(compass, 0, 0, 0.5 * r);
    else label('km/h', 0, r * 0.52, 0.164 * r, muted);
    g.rotate(heading ? Math.PI / 2 - (direction * Math.PI) / 180 : -2.35 + 4.7 * Math.min(1, speed / 200));
    rect(-0.027 * r, -0.95 * r, r * 0.054, heading ? r * 0.32 : r * 1.05, accent);
    g.restore();
  }
  // North-up local street diagram. Limit the work to the nearby grid cells;
  // outside the surveyed streets use the compass instead of inventing roads.
  function streets(x, y, w, h) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    rect(x, y, w, h, cab ? '#302d36' : '#192a36');
    const scale = Math.min(w, h) / 220,
      midX = x + w * 0.5,
      midY = y + h * 0.5;
    const road = grid.road * scale;
    const x0 = midX + (grid.X[0] - car.x) * scale,
      y0 = midY + (grid.Z[0] - car.z) * scale;
    for (const pad of [0, 1.5]) {
      const col = pad ? '#496476' : '#142331';
      for (let i = Math.max(0, Math.floor((x - x0) / (grid.px * scale))); i <= grid.nx && x0 + i * grid.px * scale <= x + w + road; i++)
        rect(x0 + i * grid.px * scale - road / 2 + pad, y0 - road / 2, road - 2 * pad, grid.nz * grid.pz * scale + road, col);
      for (let j = Math.max(0, Math.floor((y - y0) / (grid.pz * scale))); j <= grid.nz && y0 + j * grid.pz * scale <= y + h + road; j++)
        rect(x0 - road / 2, y0 + j * grid.pz * scale - road / 2 + pad, grid.nx * grid.px * scale + road, road - 2 * pad, col);
    }
    label('N', x + w * 0.9, y + h * 0.12, h * 0.105, white);
    g.translate(midX, midY);
    g.rotate(Math.PI * 0.5 - car.yaw);
    const r = 0.096 * Math.min(w, h);
    g.fillStyle = accent;
    g.strokeStyle = '#04121f';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -r);
    g.lineTo(r * 0.74, r);
    g.lineTo(0, r * 0.56);
    g.lineTo(-r * 0.74, r);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  for (const { type, W, H, top } of meter.regions) {
    if (cabin.physical && type === 'cluster') continue;
    g.save();
    g.translate(0, top);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, cab ? '#392937' : '#102031');
    bg.addColorStop(0.5, '#0d131c');
    bg.addColorStop(1, cab ? '#42312e' : '#1e3546');
    rect(0, 0, W, H, bg);
    if (type === 'gt') {
      rect(0, 0, W, H, '#0c1218');
      if (kind === 'f8') {
        label(speed, W*.5,H*.38,H*.55,white,700);
        label('km/h',W*.50,H*.793,H*.21,muted);
      } else {
        const us=cabin.gt.speed.unit==='mph';
        label(us?mph:speed,W*.29,H*.50,H*.72,white,700);
        label(us?'mph':'km/h',W*.737,H*.51,H*.38,muted);
      }
    } else if (type === 'cluster') {
      rect(0, 0, W, H, '#091019');
      if (kind === 'z32') {
        // US Z32 binnacle: 160 mph with inner km/h markings, 9k tach,
        // temperature and fuel arcs. Auxiliary scales are static artwork;
        // only the simulated road speed and engine have moving pointers.
        const white = '#f1ece0',
          red = '#ff572f';
        const disc = (x, y, r, color) => {
          g.fillStyle = color;
          g.beginPath();
          g.arc(x, y, r, 0, 2 * Math.PI);
          g.fill();
        };
        rect(0, 0, W, H, '#121214');
        for (const left of [true, false]) {
          const r = H * 0.467;
          g.save();
          g.translate(W * (left ? 0.334 : 0.666), H * 0.49);
          disc(0, 0, r, '#52504e');
          disc(0, 0, r * 0.984, '#1a191a');
          const n = left ? 80 : 45;
          for (let i = 0; i <= n; i++) {
            const a = (i / n - 0.5) * Z32_DIAL_ARC,
              major = i % (left ? 10 : 5) === 0;
            const hot = !left && i >= 35;
            g.save();
            g.rotate(a);
            if (hot) rect(-0.046 * r, -0.93 * r, 0.092 * r, 0.148 * r, red);
            rect(-r * (major ? 0.014 : 0.007), -0.96 * r, r * (major ? 0.028 : 0.014), r * (major ? 0.135 : 0.055), white);
            g.restore();
            if (major) label(left ? i * 2 : i / 5, 0.695 * r * Math.sin(a), -0.695 * r * Math.cos(a), r * 0.154, white);
            if (left && i % 10 === 0 && i > 0)
              label(Math.round(i * 2 * 1.609344), 0.494 * r * Math.sin(a), -0.494 * r * Math.cos(a), r * 0.094, '#cdb597');
          }
          label(left ? 'MPH' : 'x1000r/min', 0, -0.316 * r, r * 0.115, white);
          label(left ? 'km/h' : '', 0, -0.174 * r, r * 0.088, '#d4bfa5');
          const a = left ? z32SpeedAngle(car.v) - Z32_DIAL_ARC / 2 : (Math.min(1, revs / 90) - 0.5) * Z32_DIAL_ARC;
          g.save();
          g.rotate(a);
          rect(-0.014 * r, -0.878 * r, 0.028 * r, 1.05 * r, red);
          rect(-0.026 * r, -0.48 * r, 0.052 * r, 0.63 * r, red);
          g.restore();
          disc(0, 0, 0.089 * r, '#393534');
          disc(0, 0, 0.059 * r, '#252222');
          if (left) {
            rect(-0.425 * r, 0.162 * r, 0.85 * r, 0.249 * r, '#090909');
            label(mph + ' mph', 0, 0.292 * r, 0.19 * r, '#f3eadf');
          } else {
            label('0    60    120', 0, 0.47 * r, 0.098 * r, white);
            for (let i = -4; i <= 4; i++) rect(i * 0.077 * r, (0.27 + 0.005 * i * i) * r, 0.013 * r, 0.041 * r, white);
          }
          g.restore();
        }
        for (const side of [-1, 1]) {
          const x = (side < 0 ? 0.094 : 0.906) * W;
          disc(x, 0.518 * H, 0.24 * H, '#222123');
          for (let i = 0; i < 13; i++) {
            const a = (i / 12 - 0.5) * 1.42;
            rect(
              x + 0.195 * H * side * Math.cos(a),
              H * (0.515 + 0.206 * Math.sin(a)),
              H * (i % 6 ? 0.018 : 0.033),
              H * 0.012,
              i === 0 ? red : white
            );
          }
          label(side < 0 ? 'H' : 'F', x, 0.37 * H, H * 0.088, white);
          label(side < 0 ? 'C' : 'E', x, 0.645 * H, H * 0.088, white);
        }
        label(gear, 0.5 * W, H * 0.51, H * 0.081, red);
      } else if (sport) {
        // Leave the lower edge dark behind the hub. Live readings are
        // clustered inside the wheel, not out behind the shift paddles.
        const x = W * 0.5,
          y = H * 0.568,
          r = H * 0.491;
        g.save();
        g.translate(x, y);
        const sweep = 2.16,
          fraction = Math.min(1, speed / 200);
        for (const [from, to, c, thick] of [
          [0, 1, '#3f4852', 0.065],
          [0.8, 1, '#eb382a', 0.052],
          [0, fraction, accent, 0.061],
        ]) {
          g.beginPath();
          g.arc(0, 0, r, -Math.PI / 2 + (2 * from - 1) * sweep, -Math.PI / 2 + (2 * to - 1) * sweep);
          g.strokeStyle = c;
          g.lineWidth = r * thick;
          g.stroke();
        }
        for (let i = 0; i <= 40; i++) {
          const a = (i / 20 - 1) * sweep;
          g.save();
          g.rotate(a);
          rect(-r * 0.012, -0.94 * r, r * 0.024, r * (i % 4 ? 0.056 : 0.129), i >= 32 ? '#ff786a' : white);
          g.restore();
          if (i % 8 === 0) label(i * 5, 0.688 * r * Math.sin(a), -0.688 * r * Math.cos(a), r * 0.165);
        }
        g.save();
        g.rotate(sweep * (fraction * 2 - 1));
        rect(-0.024 * r, -1.061 * r, 0.048 * r, 0.307 * r, '#ff5439');
        g.restore();
        label(speed, 0, -0.186 * r, 0.633 * r, white, 700);
        label('km/h', 0, 0.235 * r, 0.153 * r, muted);
        g.restore();
        for (const side of [-1, 1]) {
          const mid = x + side * r * 1.438;
          label(side < 0 ? gear : compass, mid, H * 0.427, H * 0.229, side < 0 ? accent : white);
          rect(mid - r * 0.272, H * 0.59, r * 0.544, H * 0.015, '#646b71');
          label(
            side < 0 ? (gear === 'R' ? 'REV' : 'DRIVE') : String((450 - direction) % 360).padStart(3, '0') + '°',
            mid,
            H * 0.708,
            H * 0.117,
            muted
          );
        }
      } else if (kind === 'van') {
        label(speed, W * 0.5, H * 0.461, H * 0.43, white, 700);
        label('km/h', W * 0.5, H * 0.74, H * 0.11, muted);
        for (const x of [0.34, 0.657]) rect(W * x, H * 0.216, W * 0.005, H * 0.504, '#407076');
        label(gear, W * 0.249, H * 0.465, H * 0.229, '#58dabf');
        label(compass, W * 0.758, H * 0.465, H * 0.161, white);
      } else if (pickup) {
        // Wide amber speed ladder above the hub; the narrow portrait
        // panel alongside it uses the rest of the same local texture.
        for (let i = 0; i < 24; i++) {
          const h = H * (i % 4 === 0 ? 0.102 : 0.061);
          rect(W * (0.212 + i * 0.024), H * 0.232 - h, W * 0.018, h, i * 8 < speed ? accent : '#405462');
        }
        label(speed, W * 0.5, H * 0.483, H * 0.392, white, 750);
        label('km/h', W * 0.5, H * 0.733, H * 0.097, muted);
        label(gear, W * 0.276, H * 0.493, H * 0.219, accent);
        label(compass, W * 0.722, H * 0.493, H * 0.178, white);
      } else if (suv) {
        // Atlas: horizon dial in the deep binnacle, with all three readings
        // above the steering hub and inside the rim.
        const r = H * 0.385;
        g.save();
        g.translate(W * 0.5, H * 0.577);
        for (const [fraction, color] of [
          [1, '#435365'],
          [Math.min(1, speed / 200), accent],
        ]) {
          g.beginPath();
          g.arc(0, 0, r, -2.99, -2.99 + 2.84 * fraction);
          g.lineWidth = 0.039 * r;
          g.strokeStyle = color;
          g.stroke();
        }
        for (let i = 0; i <= 20; i++) {
          g.save();
          g.rotate((i - 10) * 0.142);
          rect(-0.012 * r, -0.96 * r, 0.024 * r, (i % 5 ? 0.063 : 0.132) * r, i >= 17 ? '#ff6f61' : muted);
          g.restore();
        }
        label(speed, 0, -0.242 * r, 0.697 * r);
        label('km/h', 0, 0.158 * r, 0.184 * r, muted);
        label(gear, -0.563 * H, -0.021 * H, H * 0.212, gear === 'R' ? '#ff976a' : accent);
        label(compass, 0.563 * H, -0.021 * H, H * 0.171, accent);
        g.restore();
      } else if (kind === 'sedan') {
        // Keep the live values inside the Meridian's wheel opening. The
        // wings lean outwards below the rim; each step is 10 km/h.
        for (const side of [-1, 1]) {
          g.save();
          g.translate(W * 0.5, H * 0.5);
          g.scale(side, 1);
          for (let j = 0; j < 20; j++) {
            const f = j / 20;
            const color = speed >= (20 - j) * 10 ? (j < 4 ? '#f8a267' : accent) : '#354352';
            rect(W * (0.165 + 0.122 * f), H * (-0.227 + 0.166 * f * f), W * 0.004, H * (0.049 + 0.013 * f), color);
          }
          g.restore();
        }
        label(speed, W * 0.5, H * 0.45, H * 0.397, white, 600);
        label(gear, W * 0.299, H * 0.544, H * 0.207, gear === 'R' ? '#ff8453' : accent);
        label('km/h', W * 0.299, H * 0.726, H * 0.092, muted);
        label(compass, W * 0.701, H * 0.545, H * 0.159);
        label(String((450 - direction) % 360).padStart(3, '0') + '°', W * 0.701, H * 0.725, H * 0.095, accent);
      } else if (apex) {
        // Speed and direction are measured. No simulated tach or invented gear ratios.
        const r = .464 * H;
        for (const side of [-1, 1]) {
          const x = .5 * W + side * .289 * W;
          g.strokeStyle = '#505761';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(x, .516 * H, .309 * H, 0, Math.PI * 2);
          g.stroke();
          label(side < 0 ? gear : compass, x, .466 * H, H * (side < 0 ? .226 : .157), side < 0 ? accent : white);
          label(side < 0 ? (gear === 'R' ? 'REV' : 'DRIVE') : String((450 - direction) % 360).padStart(3, '0') + '°', x, .629 * H, .087 * H, muted);
        }
        g.save();
        g.translate(.5 * W, .505 * H);
        g.fillStyle = '#12161e';
        g.strokeStyle = '#c6cbd1';
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        for (let j = 0; j <= 40; j++) {
          const a = (j / 20 - 1) * 2.39;
          g.save();
          g.rotate(a);
          rect(-r * .013, -.934 * r, .026 * r, r * (j % 4 ? .054 : .117), j >= 32 ? accent : white);
          g.restore();
          if (j % 8 === 0) label(j * 5, .69 * r * Math.sin(a), -.69 * r * Math.cos(a), .157 * r);
        }
        g.save();
        g.rotate((Math.min(speed, 200) / 100 - 1) * 2.39);
        rect(-.032 * r, -.976 * r, .064 * r, .408 * r, accent);
        g.restore();
        label(speed, 0, -.202 * r, .556 * r, white, 700);
        label('km/h', 0, .143 * r, .139 * r, muted);
        g.restore();
      } else {
        if (cab || kind === 'compact') {
          dial(0.192 * W, H * 0.5, H * 0.426);
          dial(0.808 * W, H * 0.5, H * 0.426, true);
        } else {
          for (let i = 0; i < 32; i++)
            rect(W * (0.072 + i * 0.027), H * 0.09, W * 0.021, H * (0.048 + i * 0.002), speed > i * 6 ? accent : '#33414f');
          label(gear, W * 0.191, H * 0.524, H * 0.243, accent);
          label(compass, W * 0.789, H * 0.524, H * 0.17, white);
        }
        label(speed, W * 0.5, H * 0.49, H * 0.46, white, 500);
        label('km/h', W * 0.5, H * 0.795, H * 0.119, muted);
        if (cab || kind === 'compact') label(gear, W * 0.5, H * 0.147, H * 0.116, accent);
      }
    } else if (kind === 'sedan') {
      label('MERIDIAN  GT', W * 0.195, H * 0.153, H * 0.088, accent);
      label(compass, W * 0.195, H * 0.429, H * 0.279);
      label(String((450 - direction) % 360).padStart(3, '0') + '°', W * 0.195, H * 0.641, H * 0.112, muted);
      rect(W * 0.04, H * 0.761, W * 0.31, 1, '#668090');
      label(gear === 'R' ? 'REVERSE' : 'DRIVE', W * 0.195, H * 0.876, H * 0.094, white);
      if (mapped) streets(W * 0.392, H * 0.04, W * 0.593, H * 0.92);
      else dial(0.692 * W, 0.5 * H, 0.388 * H, true);
    } else if (type === 'taxiHeader') {
      rect(0, 0, W, H, '#1d1813');
      label('TAXI', W * .23, H * .5, H * .39, '#ffce57');
      label(compass + '   ' + String((450 - direction) % 360).padStart(3, '0') + '°', W * .69, H * .5, H * .305);
    } else if (type === 'pico' || type === 'regent' || type === 'transit') {
      const tint = cab ? '#ffce57' : kind === 'bus' ? '#54e1d0' : '#ff8968';
      const split = type === 'pico' ? .32 : .38;
      rect(0, 0, W, H, '#101923');
      label(name.toUpperCase(), W * split * .5, H * .175, Math.min(.11 * H, .046 * W), tint);
      label(compass, W * split * .5, .476 * H, H * .204);
      rect(W * .032, H * .692, (split - .064) * W, H * .012, tint);
      label(gear === 'R' ? 'REVERSE' : 'DRIVE', W * split * .5, H * .826, H * .08);
      if (mapped) streets(W * split, .04 * H, W * (.978 - split), H * .92);
      else dial(W * (.5 + split / 2), .5 * H, .364 * H, true);
    } else if (type === 'cybertruck') {
      // The speed readout is on the driver's end of the centre screen.
      rect(0, 0, W, H, '#11161e');
      label(speed, W*.168, H*.215, H*.257, white, 600);
      label('km/h', W*.168, H*.374, H*.062, muted);
      for(const [i,mode] of ['P','R','N','D'].entries())
        label(mode, W*(.065+i*.069), H*.516, H*.071, mode === gear ? white : '#63748a');
      rect(W*.052,H*.624,W*.224,H*.004,'#55616b');
      label(compass,W*.167,H*.748,H*.086,white);
      label('DUAL MOTOR',W*.167,H*.889,H*.053,muted);
      if (mapped) streets(.337*W, .017*H, .652*W, .969*H);
      else dial(W*.663, H*.5, H*.364, true);
    } else if (type === 'z32') {
      // The original radio slot doubles as the live amber trip display.
      rect(0, 0, W, H, '#1d160d');
      label(mph + ' mph', W * .21, H * .52, H * .48, '#ffcd83', 700);
      rect(W * .409, H * .22, 1, H * .56, '#956938');
      label(speed + ' km/h', W * .622, H * .52, H * .46, '#ffcd83', 700);
      label(compass, W * .912, H * .52, H * .39, '#dfa663', 600);
    } else if (type === 'apex') {
      rect(0, 0, W, H, '#181922');
      label('APEX', W * .184, H * .182, H * .15, white, 800);
      label('G  T', W * .184, H * .319, H * .088, accent);
      rect(.044 * W, .456 * H, .28 * W, .012 * H, accent);
      label(compass, W * .184, H * .653, H * .206);
      label(String((450 - direction) % 360).padStart(3, '0') + '°', W * .184, H * .841, H * .113, muted);
      if (mapped) streets(.365 * W, .035 * H, .62 * W, .93 * H);
      else dial(.682 * W, .5 * H, .398 * H, true);
    } else if (type === 'courier') {
      rect(0, 0, W, H, '#10222b');
      rect(0, 0, W * 0.288, H, '#17313a');
      label('COURIER', W * 0.144, H * 0.142, H * 0.078, white);
      label(compass, W * 0.144, H * 0.427, H * 0.227, '#58dabf');
      label(String((450 - direction) % 360).padStart(3, '0') + '°', W * 0.144, H * 0.628, H * 0.097, white);
      label(gear === 'R' ? 'REVERSE' : 'DRIVE', W * 0.144, H * 0.866, H * 0.079, muted);
      if (mapped) streets(W * 0.31, H * 0.04, W * 0.67, H * 0.92);
      else dial(W * 0.641, H * 0.5, H * 0.398, true);
    } else if (type === 'ridgeback' || type === 'monarch') {
      const grand = type === 'monarch';
      rect(0, 0, W, H, grand ? '#101825' : '#151918');
      label(name.toUpperCase(), W * 0.202, H * 0.105, H * 0.092, accent, 700);
      label('4×4    ' + compass, W * 0.804, H * 0.105, H * 0.088, white);
      if (mapped) streets(0.029 * W, 0.193 * H, 0.941 * W, 0.582 * H);
      else {
        g.save();
        g.beginPath();
        g.rect(0.031 * W, 0.194 * H, 0.938 * W, 0.578 * H);
        g.clip();
        g.translate(W * 0.5, H * 0.483);
        g.rotate((bank * Math.PI) / 180);
        rect(-W, -H, W * 2, H + (pitch * H) / 90, '#355678');
        rect(-W, (pitch * H) / 90, W * 2, H, '#765541');
        rect(-W, (pitch * H) / 90, W * 2, H * 0.009, white);
        for (const i of [-2, -1, 1, 2]) rect(-W * 0.106, i * 0.094 * H + (pitch * H) / 90, 0.212 * W, H * 0.009, muted);
        g.restore();
        rect(W * 0.36, H * 0.48, 0.112 * W, 0.02 * H, accent);
        rect(W * 0.528, H * 0.48, 0.112 * W, 0.02 * H, accent);
      }
      label('PITCH    ' + pitch + '°', W * 0.261, H * 0.887, H * 0.092, white);
      label('ROLL    ' + bank + '°', W * 0.742, H * 0.887, H * 0.092, white);
    } else if (type === 'summit') {
      rect(0, 0, W, H, '#0d151d');
      label('S U M M I T', W * 0.259, H * 0.073, H * 0.057, white);
      label(gear === 'R' ? 'REVERSE' : 'DRIVE', W * 0.814, H * 0.073, H * 0.049, accent);
      rect(W * 0.041, H * 0.138, W * 0.918, H * 0.012, accent);
      if (mapped) streets(W * 0.041, H * 0.177, W * 0.918, H * 0.593);
      else dial(W * 0.5, H * 0.47, H * 0.26, true);
      label(speed + ' km/h', W * 0.27, H * 0.882, H * 0.077, white);
      label(compass + '  ' + String((450 - direction) % 360).padStart(3, '0') + '°', W * 0.759, H * 0.882, H * 0.066, accent);
    } else if (type === 'atlas') {
      // This screen is the full local map. The same atlas is shared by
      // the front and rear views, and is not allocated per traffic car.
      rect(0, 0, W, H, '#111923');
      label('A T L A S', W * 0.176, H * 0.098, H * 0.09, white);
      label(gear === 'R' ? 'REVERSE' : 'DRIVE', W * 0.823, H * 0.098, H * 0.073, accent);
      if (mapped) streets(W * 0.032, H * 0.187, W * 0.936, H * 0.602);
      else dial(W * 0.5, H * 0.478, H * 0.27, true);
      rect(W * 0.028, H * 0.821, W * 0.944, 1, '#936e56');
      label(speed + ' km/h', W * 0.212, H * 0.915, H * 0.087, white);
      label(compass + '   ' + String((450 - direction) % 360).padStart(3, '0') + '°', W * 0.785, H * 0.915, H * 0.084, accent);
    } else if (type === 'race') {
      label('V E L O C E', W * 0.296, H * 0.083, W * 0.078, white);
      label(compass, W * 0.876, H * 0.083, W * 0.086, accent);
      if (mapped) streets(0.034 * W, 0.157 * H, 0.932 * W, 0.673 * H);
      else dial(0.5 * W, 0.486 * H, 0.34 * W, true);
      rect(0.053 * W, 0.852 * H, 0.894 * W, 1, '#576b7c');
      label(gear === 'R' ? 'R   REVERSE' : 'D   DRIVE', W * 0.269, H * 0.921, W * 0.078, white);
      label(speed + ' km/h', W * 0.761, H * 0.921, W * 0.086, accent);
    } else if (type === 'passenger') {
      label('V E L O C E', W * 0.25, H * 0.48, H * 0.237, accent);
      label(speed + ' km/h', W * 0.761, H * 0.48, H * 0.33);
    } else {
      const portrait = H > W,
        scale = Math.min(W, H);
      const x = portrait ? W * 0.5 : W * 0.258,
        y = portrait ? H * 0.327 : H * 0.443;
      label(name.toUpperCase().split('').join(' '), x, H * 0.127, scale * 0.068, accent);
      label(speed, x, y, scale * 0.329, white, 500);
      label('km/h', x, y + 0.212 * scale, scale * 0.073, muted);
      const dx = portrait ? W * 0.5 : W * 0.734,
        dy = portrait ? H * 0.68 : H * 0.435;
      if (mapped) {
        if (portrait) streets(0.055 * W, 0.524 * H, 0.89 * W, 0.274 * H);
        else streets(0.5 * W, 0.054 * H, 0.473 * W, 0.73 * H);
      } else dial(dx, dy, scale * (portrait ? 0.19 : 0.282), true);
      rect(0.041 * W, H * 0.824, 0.918 * W, 1, '#61707e');
      label(gear === 'R' ? 'R   REVERSE' : 'D   DRIVE', 0.226 * W, H * 0.914, scale * 0.071, white);
      label(String((450 - direction) % 360).padStart(3, '0') + '°', 0.791 * W, H * 0.914, scale * 0.075, accent);
      if (!portrait) rect(W * 0.49, H * 0.13, 1, H * 0.56, '#536072');
    }
    g.restore();
  }
  texture.needsUpdate = true;
}
