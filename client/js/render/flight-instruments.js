// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The same telemetry and units as the chase HUD. A single local texture,
// refreshed at HUD cadence; no render target, timers or remote canvases.
import { modelNames } from './airframe.js';
// Etched, grained fascia behind the moving instruments. Bake the finish
// once at display resolution; no noise, drawing or extra upload per frame.
const plates = new WeakMap();
function instrumentPlate(canvas, type) {
  if (plates.has(canvas)) return plates.get(canvas);
  const face = document.createElement('canvas');
  const w = (face.width = canvas.width),
    h = (face.height = canvas.height);
  const g = face.getContext('2d'),
    img = g.createImageData(w, h),
    data = img.data;
  let seed = 71;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  for (let y = 0; y < h; y++) {
    const brush = rand() * 5;
    for (let x = 0; x < w; x++) {
      const k = (w * y + x) * 4;
      const b = 32 + 16 * Math.cos((1.7 * y) / h) + brush + 11 * rand();
      data[k] = b;
      data[k + 1] = b + 6;
      data[k + 2] = b + 10;
      data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // Use the panel designer's 300-unit height.
  const scale = h / 300,
    W = w / scale;
  g.scale(scale, scale);
  function screw(x, y) {
    for (const [r, color] of [
      [6.9, '#0b1015'],
      [5.1, '#afb8b9'],
      [4.4, '#646b70'],
    ]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
    }
    g.lineWidth = 2;
    g.strokeStyle = '#1a1c1e';
    g.beginPath();
    g.moveTo(x - 2.7, y + 2.7);
    g.lineTo(x + 2.7, y - 2.7);
    g.stroke();
  }
  if (type === 'prop') {
    for (const x of [14, 212, W - 212, W - 14]) for (const y of [19, 223]) screw(x, y);
  } else {
    const m = type === 'jet' ? W / 2 : (W - 443) / 2;
    for (const x of [m - 184, m + 184]) for (const y of [17, 283]) screw(x, y);
    for (let j = 0; j < 6; j++) {
      g.fillStyle = '#0e151b';
      g.fillRect(m + 47, 207 + j * 6, 101, 4);
      g.fillStyle = '#69717a';
      g.fillRect(m + 47, 211 + j * 6, 101, 1);
    }
  }
  plates.set(canvas, face);
  return face;
}
export function drawPanel(g, type, i) {
  const { width, height } = g.canvas,
    H = 300,
    W = (width * H) / height;
  const prop = type === 'prop',
    jet = type === 'jet';
  const white = '#f3f8fd',
    cyan = '#67e5ff',
    green = '#74f9bc',
    amber = '#ffbf44',
    steel = '#94a8be',
    red = '#fc5252';
  const accent = prop ? amber : jet ? cyan : '#ff8c4f';
  const knots = Math.round(i.speed * 1.944),
    alt = Math.round(i.agl * 3.281);
  const heading = (360 - i.heading) % 360,
    hdg = String(heading).padStart(3, '0') + '°';
  const climb = Math.round(i.vs * 19.685) * 10;
  const power = Math.round(i.throttle * 100),
    rad = Math.PI / 180;
  const vs = (climb > 0 ? '+' : '') + climb;
  g.setTransform(height / H, 0, 0, height / H, 0, 0);
  function rect(x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }
  function text(s, x, y, size, c = white, align = 'center') {
    g.fillStyle = c;
    g.textBaseline = 'middle';
    g.textAlign = align;
    g.font = 'bold ' + size + 'px sans-serif';
    g.fillText(String(s), x, y);
  }
  function disc(x, y, r, c) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (c) {
      g.fillStyle = c;
      g.fill();
    }
  }
  function line(x, y, X, Y, c, w = 2) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.stroke();
  }
  function bezel(x, y, r) {
    const metal = g.createLinearGradient(x - r * 0.48, y - r, x + r * 0.48, y + r);
    for (const [u, c] of [
      [0, '#a5b0bc'],
      [0.23, '#3d444d'],
      [0.57, '#161d26'],
      [0.85, '#8d969e'],
      [1, '#283039'],
    ])
      metal.addColorStop(u, c);
    disc(x, y + 2, r + 3, '#0b0d11');
    disc(x, y, r, metal);
    disc(x, y, r - 5, '#080d14');
    disc(x, y, r - 10, '#50565d');
    disc(x, y, r - 11, '#101922');
  }
  function horizon(x, y, r, round) {
    g.save();
    g.translate(x, y);
    if (round) {
      bezel(0, 0, r);
      disc(0, 0, r - 11);
    } else {
      g.beginPath();
      g.rect(-r, -r, 2 * r, 2 * r);
    }
    g.clip();
    g.save();
    g.rotate(-i.bank * rad);
    g.translate(0, i.pitch * r * 0.034);
    rect(-2 * r, -6 * r, 4 * r, 6 * r, '#1e76b5');
    rect(-2 * r, 0, 4 * r, 6 * r, '#8e5c3f');
    line(-2 * r, 0, 2 * r, 0, white, 3);
    for (let k = -8; k <= 8; k++) {
      if (!k) continue;
      const long = k % 2 === 0,
        d = long ? 0.32 * r : 0.152 * r,
        b = k * r * 0.17;
      line(-d, b, d, b, white);
      if (long) text(Math.abs(k) * 5, d + 0.128 * r, b, 13);
    }
    g.restore();
    for (const s of [-1, 1]) {
      rect(s * 0.55 * r - 0.19 * r, -3, 0.38 * r, 6, amber);
      line(0, 1, s * 0.22 * r, 9, amber, 5);
    }
    disc(0, 0, 4, amber);
    g.restore();
  }
  function gauge(x, r, label, value, max, count) {
    const y = 133;
    bezel(x, y, r);
    for (let k = 0; k <= count * 4; k++) {
      const a = -2.45 + (4.9 * k) / (count * 4),
        u = Math.sin(a),
        v = -Math.cos(a),
        d = r - (k % 4 ? 19 : 26);
      line(x + u * (r - 12), y + v * (r - 12), x + u * d, y + v * d, k % 4 ? steel : white, k % 4 ? 1.9 : 3);
      if (!(k % 4)) text(Math.round((max * k) / (4 * count)), x + u * (r - 42), y + v * (r - 42), 14);
    }
    text(label, x, y - 22, 15, steel);
    const a = -2.45 + 4.9 * Math.min(1, value / max);
    line(x, y, x + Math.sin(a) * (r - 18), y - Math.cos(a) * (r - 18), amber, 4);
    disc(x, y, 8, white);
    rect(x - 42, y + 16, 84, 33, '#04080c');
    text(value, x, y + 34, 27, green);
  }
  function compass(x, y, r) {
    bezel(x, y, r + 10);
    disc(x, y, r, '#0c1521');
    for (let k = 0; k < 36; k++) {
      const a = (k * 10 - heading) * rad,
        u = Math.sin(a),
        v = -Math.cos(a);
      line(x + u * r, y + v * r, x + u * (r - 8), y + v * (r - 8), steel);
      if (k % 3 === 0) text(k % 9 === 0 ? 'NESW'[k / 9] : k, x + u * (r - 23), y + v * (r - 23), k % 9 === 0 ? 19 : 15);
    }
    line(x, y - r - 5, x, y - r + 12, amber, 6);
    text(hdg, x, y, 30, cyan);
  }
  function display(x, w) {
    g.fillStyle = '#070a0f';
    g.beginPath();
    g.roundRect(x + 1, 1, w - 2, 298, 17);
    g.fill();
    const glass = g.createLinearGradient(0, 7, 0, 291);
    glass.addColorStop(0, '#182937');
    glass.addColorStop(0.41, '#091523');
    glass.addColorStop(1, '#050e1a');
    g.fillStyle = glass;
    g.beginPath();
    g.roundRect(x + 8, 7, w - 16, 286, 11);
    g.fill();
    g.strokeStyle = '#415361';
    g.lineWidth = 1.6;
    g.stroke();
    horizon(x + w / 2, 143, 108, false);
    for (const s of [-1, 1]) {
      const a = x + w / 2 + s * 158;
      rect(a - 50, 35, 100, 216, '#1c2c3c');
      text(s < 0 ? 'KT' : 'FT AGL', a, 21, 18, steel);
      const v = s < 0 ? knots : alt,
        delta = s < 0 ? 10 : 100;
      for (let k = -2; k <= 2; k++) {
        const n = (Math.floor(v / delta) + k) * delta,
          b = 143 + ((v - n) / delta) * 46;
        if (b > 50 && b < 238 && n >= 0) {
          text(n, a, b, 17, steel);
          line(a - s * 34, b, a - s * 48, b, white, 2);
        }
      }
      rect(a - 49, 121, 98, 44, '#02060c');
      text(v, a, 144, v > 9999 ? 28 : 32, s < 0 && i.stall ? red : green);
    }
    // Fixed index and roll graduations over the live attitude.
    const cx = x + w / 2;
    for (const deg of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) {
      const a = deg * rad,
        dx = Math.sin(a),
        dy = Math.cos(a);
      const len = deg % 30 ? 97 : 92;
      line(cx + dx * 103, 143 - dy * 103, cx + dx * len, 143 - dy * len, deg ? white : amber, deg ? 2 : 4);
    }
    text(hdg, x + w / 2, 20, 24, cyan);
    text(vs + ' FT/MIN', x + w / 2, 274, 21, white);
    text(i.onGround ? 'GROUND' : 'AIR', x + 17, 273, 17, green, 'left');
    text(i.stall ? 'STALL' : power + '%', x + w - 17, 273, 17, i.stall ? red : amber, 'right');
  }
  g.drawImage(instrumentPlate(g.canvas, type), 0, 0, W, H);
  if (prop) {
    gauge(111, 98, 'KT', knots, 160, 8);
    horizon(W / 2, 133, 101, true);
    gauge(W - 111, 98, 'FT AGL', alt, 10000, 5);
    text(modelNames[type], W / 2, 17, 21, accent);
    rect(9, 239, W - 18, 53, '#070d10');
    text(hdg, 80, 266, 30, cyan);
    text(vs + ' FT/MIN', W * 0.46, 266, 22);
    text('PWR ' + power + '%', W - 89, 266, 22, green);
  } else {
    const screen = jet ? 466 : 443;
    display(W - screen, screen);
    if (jet) display(0, screen);
    const x = jet ? W / 2 : (W - screen) / 2;
    compass(x - 67, 153, 91);
    text(modelNames[type], x, 24, 23, accent);
    text(jet ? 'POWER' : 'ROTOR', x + 91, 86, 19, steel);
    text(power + '%', x + 91, 129, 39, green);
    for (let j = 0; j < 12; j++) rect(x + 40 + j * 9, 164, 6, 24, j < Math.round(power * 0.12) ? green : '#334653');
    text(i.onGround ? 'ON GROUND' : jet ? 'IN FLIGHT' : 'AIRBORNE', x, 274, 19, green);
  }
}
