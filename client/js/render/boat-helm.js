// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Only an occupied boat gets a live sounder. Depth history comes from the
// existing HUD sample, not invented fish marks or another terrain query.
import * as T from 'three';
import { deckGlass } from './cabin-glass.js';
import { consoles, windshield } from './marine-fittings.js';
const facing = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
const down = new T.Vector3(1, 0, 0),
  tilt = new T.Quaternion();
export function helmGlass(type) {
  const pos = [], index = [];
  for (const [lower, upper] of windshield(type)) {
    const i = pos.length / 3;
    pos.push(...lower, ...upper);
    if (i) index.push(i - 2, i, i + 1, i - 2, i + 1, i - 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const glass = deckGlass(g);
  glass.visible = false;
  return glass;
}

export function helmScreen(type) {
  const glass = helmGlass(type);
  const D = consoles[type],
    big = type === 'coastal',
    canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = Math.round((640 * D.h) / D.w);
  const ctx = canvas.getContext('2d'),
    tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.minFilter = T.LinearFilter;
  tex.generateMipmaps = false;
  const mesh = new T.Mesh(new T.PlaneGeometry(D.w, D.h), new T.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
  mesh.position.set(D.x, D.y, D.z - 0.043);
  mesh.rotation.y = Math.PI;
  mesh.name = 'helm-sounder';
  const view = { eye: new T.Vector3(), quaternion: new T.Quaternion() };
  function place(boat, aspect) {
    view.fov = big ? 78 : 83;
    if (aspect < 0.8) view.fov = 102;
    view.eye
      .set(D.x, big ? 2.034 : 1.737, big ? -1.539 : -2.094)
      .applyQuaternion(boat.quaternion)
      .add(boat.position);
    tilt.setFromAxisAngle(down, (big ? 0.384 : 0.453) + (aspect < 0.8 ? 0.14 : 0));
    view.quaternion.copy(boat.quaternion).multiply(tilt).multiply(facing);
    return view;
  }
  const history = [],
    H = canvas.height;
  function draw(speed, heading, depth, gear) {
    ctx.fillStyle = '#071420';
    ctx.fillRect(0, 0, 640, H);
    const text = (s, x, y, n, col = '#eaf9ff') => {
      ctx.font = 'bold ' + n + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      ctx.fillText(s, x, y);
    };
    ctx.fillStyle = '#113554';
    ctx.fillRect(0, 0, 640, 44);
    text('HDG  ' + heading + '°', 116, 23, 30, '#80ddfc');
    text('DEPTH HISTORY', 424, 23, 22);
    text(gear, 596, 23, 26, '#ffc463');
    const half = (H - 44) * 0.5;
    for (const [i, label, value] of [
      [0, 'SPEED   KT', speed],
      [1, 'DEPTH   M', depth],
    ]) {
      const y = 44 + i * half;
      ctx.fillStyle = '#102939';
      ctx.fillRect(4, y + 3, 229, half - 6);
      text(label, 118, y + half * 0.232, 21, '#9ac0ce');
      text(value, 118, y + half * 0.636, Math.min(60, half * 0.51), i ? '#ffd194' : '#77ecb9');
    }
    history.push(Number.isFinite(+depth) ? +depth : null);
    if (history.length > 112) history.shift();
    const max = Math.max(5, ...history) * 1.25;
    const y0 = 49,
      w = 388,
      h = H - 56;
    ctx.fillStyle = '#12476a';
    ctx.fillRect(241, y0, w, h);
    ctx.fillStyle = '#336489';
    for (let i = 1; i < 5; i++) ctx.fillRect(241, y0 + (i * h) / 5, w, 1);
    for (let j = 0; j < history.length; j++) {
      if (history[j] === null) continue;
      const x = 629 - ((history.length - j) * w) / 112,
        y = y0 + (h * history[j]) / max;
      ctx.fillStyle = '#9f5428';
      ctx.fillRect(x, y, 4, H - y - 6);
      ctx.fillStyle = '#ffbd4a';
      ctx.fillRect(x, y, 4, 6);
    }
    if (depth === '–') text('NO DEPTH', 441, y0 + h * 0.5, 26);
    tex.needsUpdate = true;
  }
  return {
    mesh,
    glass,
    view,
    place,
    draw,
    dispose() {
      glass.removeFromParent();
      glass.geometry.dispose();
      glass.material.dispose();
      mesh.removeFromParent();
      tex.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
