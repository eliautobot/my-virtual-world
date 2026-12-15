// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Only the local pilot needs the inside. Stands and observers keep one
// exterior draw per type. The lining shares the outer shell's UV openings.
import * as T from 'three';
import { SEATS } from '/shared/aircraft-specs.js';
import { frame, shell } from './airframe.js';
import { cockpitMaterial } from './cockpit-material.js';
import { upholstery } from './cabin-trim.js';
import { controls } from './flight-controls.js';
import { drawPanel } from './flight-instruments.js';

// Panel faces toward -Z. Looking down slightly shows both the horizon
// and the main instruments without aiming the nose down.
export const decks = {
  prop: { height: 0.586, tilt: 0.216, z: 1.128, y: 0.179, width: 0.716, h: 0.337, trim: '#fcaf21', floor: -0.349 },
  jet: { height: 0.523, tilt: 0.261, z: 4.236, y: -0.013, width: 1.167, h: 0.26, trim: '#c8914f', floor: -0.445 },
  heli: { height: 0.59, tilt: 0.226, z: 1.956, y: 0.033, width: 1.006, h: 0.357, trim: '#ec642d', floor: -0.561 },
};
export function pilotEye(type) {
  const p = SEATS[type][0];
  return new T.Vector3(p.x, p.y + decks[type].height, p.z);
}
export function cabin(type) {
  const f = frame();
  shell(f, type, true);
  upholstery(f, type, decks[type], SEATS[type]);
  controls(f, type, decks[type]);
  return f.build().geo;
}

const yaw = new T.Quaternion(),
  pitch = new T.Quaternion(),
  yAxis = new T.Vector3(0, 1, 0),
  xAxis = new T.Vector3(1, 0, 0);
const forward = new T.Quaternion().setFromAxisAngle(yAxis, Math.PI);
export function placePilot(view, type, aircraft, look, down, aspect = 16 / 9) {
  // A phone in portrait needs horizontal room for the gauges. Aim a
  // little lower so the thumb controls sit below, not over, the display.
  view.fov = T.MathUtils.clamp((2 * Math.atan(0.58 / aspect) * 180) / Math.PI, 72, 104);
  const tilt = decks[type].tilt + (view.fov - 72) * 0.004;
  view.eye.copy(view.local).applyQuaternion(aircraft.quaternion).add(aircraft.position);
  // CityCamera normally holds the horizon level. Copying the whole pose
  // keeps the panel attached in a bank, even when the helicopter bobs.
  view.quaternion
    .copy(aircraft.quaternion)
    .multiply(yaw.setFromAxisAngle(yAxis, look))
    .multiply(pitch.setFromAxisAngle(xAxis, tilt + down))
    .multiply(forward);
}
export function flightDeck(type, material) {
  const D = decks[type],
    inside = new T.Mesh(cabin(type), cockpitMaterial(material));
  inside.name = 'pilot-' + type;
  const canvas = document.createElement('canvas');
  canvas.width = type === 'jet' ? 1344 : 1024;
  canvas.height = Math.round((canvas.width * D.h) / D.width);
  const ctx = canvas.getContext('2d');
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.minFilter = T.LinearFilter;
  tex.generateMipmaps = false;
  const screen = new T.Mesh(new T.PlaneGeometry(D.width, D.h), new T.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
  screen.position.set(0, D.y, D.z - 0.002);
  screen.rotation.y = Math.PI;
  screen.name = 'flight-panel';
  const inner = frame();
  shell(inner, type, true);
  // Forward rim of the instrument hood, measured from the pilot in
  // metres. The helicopter's curved nose sits well ahead of its panel.
  const cowl = { prop: 0.79, jet: 0.62, heli: 1.21 };
  const glass = material.pilotGlass(inner.build().geo, cowl[type]);
  inside.add(screen, glass);
  const view = { local: pilotEye(type), eye: new T.Vector3(), quaternion: new T.Quaternion() };
  return {
    inside,
    view,
    display(i) {
      drawPanel(ctx, type, i);
      tex.needsUpdate = true;
    },
    dispose() {
      inside.removeFromParent();
      tex.dispose();
      screen.material.dispose();
      screen.geometry.dispose();
      glass.geometry.dispose();
      glass.material.dispose();
      inside.geometry.dispose();
      inside.material.dispose();
    },
  };
}
