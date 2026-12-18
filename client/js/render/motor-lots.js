// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { receiveGlow } from './underglow.js';
import { modulePaving } from './island-roads.js';
import * as T from 'three';
import { S, bus } from '../core/state.js';
import { FB } from './furniture.js';
import { makeFurnMat } from './mats.js';
import { lettering } from './airport.js';
import { arrivalSpec } from '/shared/module-arrival.js';
import { RADIO_PARKING as park, RADIO_DRIVE as drive } from '/shared/radio-layout.js';
import { MOTOR_SURFACES, WORKSHOP_SURFACES, modulesOf } from '/shared/world-modules.js';
import { carSpec, stock } from '/shared/garage.js';
import { lotGaps } from '/shared/showroom.js';
import { createWorkshop } from './workshop.js';
import { workshopGaps, isWorkshop } from '/shared/workshop.js';
import { createSalon } from './showroom.js';
import { customCar } from './garage-car.js';

// Share the entrance and customer parking. Only a legacy dealer uses the glass gallery.
function showroom(m) {
  const body = isWorkshop(m.kind),
    accent = body ? '#ff4b23' : '#50eee3',
    steel = '#313d49',
    ink = '#10171e',
    silver = '#cbd6dc';
  const f = new FB(),
    root = new T.Group(),
    display = [];
  root.name = 'Motor · ' + m.kind;
  root.position.set(m.x, m.y, m.z);
  root.rotation.y = m.rot;
  const box = (c, x, y, z, w, h, d, light = 0) => f.col(c, 0, light).boxC(x, y, z, w / 2, h / 2, d / 2);
  function label(text, x, y, z, w, h, color) {
    const o = lettering(text, w, h, color);
    o.rotation.y = Math.PI / 2;
    o.position.set(x, y, z);
    root.add(o);
  }
  const ways = arrivalSpec(m.kind).walkways;
  const B = S.world.buildings[m.terminal];
  const salon = !body && B?.salon;
  for (const [a, b, c, d] of ways)
    for (let x = a + 0.5; x < c; x += 0.86) box(silver, x, -0.025, (b + d) / 2, 0.44, 0.02, d - b - 0.35);
  for (const [x, X] of park.rows)
    for (let z = park.f0; z < park.f1; z += park.bay) {
      if ((salon || body) && x < park.aisle[1] && (body ? workshopGaps : lotGaps).some(([a, b]) => z > a + 0.01 && z < b - 0.01)) continue;
      if (x >= park.aisle[1] ? z > drive.f0 && z < drive.f1 : ways.some(([, a, , b]) => z > a + 0.01 && z < b - 0.01))
        continue;
      box('#f3eee3', (x + X) / 2, -0.024, z, X - x - 0.4, 0.023, 0.1);
    }
  for (let x = 26; x < 42; x += 3) box('#fff3da', x, -0.026, -14, 1.4, 0.02, 0.11);
  if (salon) return createSalon(m, B, root, f);
  if (body) return createWorkshop(m, B, root, f);
  for (const z of [10, 17, 24, 31]) {
    for (const j of [-1, 1]) box(accent, 4, -0.001, z + j * 1.72, 7, 0.012, 0.065, 2);
    for (let i = 0; i < 3; i++) box(accent, 7.95 + i * 0.35, -0.022, z, 0.14, 0.02, 1.9);
  }
  // Folded fascia over the reception door, pinstripes and a blade sign.
  for (const z of [-27, -1]) {
    box(ink, 8.29, 3.92, z, 0.72, 7.92, 1.15);
    box(accent, 8.67, 4.85, z, 0.05, 6.1, 0.113, 3);
  }
  box(ink, 9, 3.28, -14, 2.4, 0.35, 13);
  box(accent, 10.21, 3.32, -14, 0.04, 0.118, 12.94, 3);
  box(steel, 8.28, 7.73, -14, 0.78, 1.18, 31);
  label('MOTOR   /   EXCHANGE', 8.69, 7.78, -14, 17, 0.97);
  for (const z of [-23, -5]) for (let k = 0; k < 3; k++) box(accent, 8.7, 7.75, z + k * 0.36, 0.053, 0.69, 0.16, 3);
  // Twin-height glazed vitrine, tool walls, tiled podiums, illuminated roof.
  box(ink, -8, 0.046, 20.5, 14, 0.17, 27);
  box(body ? steel : '#e5e6e5', -14.83, 2.94, 20.5, 0.32, 5.89, 27);
  for (const z of [7.12, 33.88]) box(steel, -8, 2.85, z, 14, 5.8, 0.23);
  box(ink, -8, 5.73, 20.5, 14.3, 1.26, 27.5);
  for (const y of [5.09, 6.33]) box(accent, -0.8, y, 20.5, 0.16, 0.082, 27.45, 3);
  label('D E A L E R S H I P', -0.72, 5.72, 20.5, 17, 1.18);
  for (let i = 0; i < 4; i++) {
    const z = 7.16 + 8.89 * i;
    box(steel, -1.25, 2.55, z, 0.42, 5.1, 0.23);
    box(accent, -1.017, 2.88, z, 0.05, 4.14, 0.046, 3);
    for (let k = 0; k < 4; k++) box('#596275', -0.8, 5.7, z + (i < 2 ? 1 : -1) * (0.4 + k * 0.32), 0.11, 1.07, 0.13);
  }
  const glass = new T.Mesh(
    new T.PlaneGeometry(26.8, 4.98),
    new T.MeshPhongMaterial({ color: 0x78bacd, transparent: true, opacity: 0.105, depthWrite: false })
  );
  glass.position.set(-1.16, 2.58, 20.5);
  glass.rotation.y = Math.PI / 2;
  glass.renderOrder = 4;
  root.add(glass);
  for (const [i, z] of [11.55, 20.5, 29.45].entries()) {
    const lift = 0.065;
    for (const side of [-1, 1]) {
      box('#f5fbff', -7, 5.024, z + 3.25 * side, 10, 0.08, 0.15, 3);
      for (let j = 0; j < 8; j++)
        box('#a7b8bf', -14.5, 2.63, z + side * (0.45 + j * 0.47), 0.16, 4.89, 0.085);
    }
    const y = 0.13 + lift;
    box(ink, -6.4, y - 0.052, z, 6.67, 0.102, 5.16);
    box(accent, -3.056, y - 0.05, z, 0.031, 0.045, 5.12, 3);
    label('0' + (i + 1), -14.32, 3.3, z, 3.9, 2.36, ink);
    const spec = carSpec(['veloce', 'cybertruck', 'sedan'][i]);
    const b = stock(spec);
    display.push({ spec, b, y, z, yaw: 1.02, car: null });
  }
  const shell = new T.Mesh(f.build().geo, receiveGlow(makeFurnMat({ lit: true })));
  shell.receiveShadow = shell.castShadow = true;
  root.add(shell);
  return {
    root,
    update(p) {
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      root.visible = d < 1650;
      if (d < 102)
        for (const row of display) {
          if (!row.car) {
            row.car = customCar(row.spec, row.b, { value: 0.36 });
            row.car.group.position.set(-6.4, row.y, row.z);
            row.car.group.rotation.y = row.yaw;
            root.add(row.car.group);
          }
          row.car.group.visible = true;
        }
      else for (const row of display) if (row.car) row.car.group.visible = false;
    },
    dispose() {
      display.forEach((r) => r.car?.dispose());
      root.removeFromParent();
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}
export function init(app) {
  const lots = new Map();
  app.showrooms=lots;
  let dirty = true;
  for (const event of ['wmods', 'world', 'terrain', 'roads'])
    bus.on(event, () => {
      dirty = true;
    });
  const prepare = () => {
    if (dirty) {
      dirty = false;
      const keep = new Set();
      for (const m of modulesOf(S.world))
        if (['dealership', 'bodyshop', 'mechanic'].includes(m.kind) && Number.isFinite(m.y)) {
          const key = JSON.stringify([m.kind, m.id, m.x, m.y, m.z, m.rot, m.terminal,S.world.buildings[m.terminal]?.salon,S.world.buildings[m.terminal]?.partsHall,m.name]);
          keep.add(key);
          if (!lots.has(key)) {
            const lot = showroom(m);
            // Add after the workshop lights: exterior paving uses ordinary street lighting.
            lot.root.add(modulePaving(isWorkshop(m.kind) ? WORKSHOP_SURFACES : MOTOR_SURFACES));
            lots.set(key, lot);
            app.stage.scene.add(lot.root);
          }
        }
      for (const [k, o] of lots)
        if (!keep.has(k)) {
          o.dispose();
          lots.delete(k);
        }
    }
  };
  bus.on('render:prepare', () => {
    prepare();
    // Let the first scene compile see the service and sales-floor
    // materials. The normal distance check still decides visibility.
    for (const lot of lots.values()) lot.warm?.();
  });
  bus.on('frame', (dt) => {
    prepare();
    for (const lot of lots.values()) lot.update(app.stage.camera.position,dt,app);
  });
}
