// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Two real accounts and WebGL clients, disposable world. No test writes to a live city.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { startServer, ownerSession, userSession, tempDir } from './lib/testserver.mjs';
import browserLib from './lib/browser.cjs';
import { makeGrid } from '../shared/city.js';
const data = tempDir('meridian-check-'),
  city = { ridgeback: [2, 'Ridgeback', 8703], monarch: [2, 'Monarch', 8702], pico: [1, 'Pico'], regent: [4, 'Regent'], bus: [5, 'City Transit'] }[process.env.MVW_CITY],
  bus = city?.[0] === 5,
  van = process.env.MVW_VAN === '1',
  pickup = process.env.MVW_PICKUP === '1',
  suv = process.env.MVW_SUV === '1',
  id = city?.[2] ?? (pickup ? 8705 : suv ? 8704 : 8700 + Number(process.env.MVW_COUPE || 0)),
  errors = [];
let server, browser;
try {
  server = await startServer({ data, population: 24 });
  await server.stop({ keepData: true });
  const W = JSON.parse(fs.readFileSync(path.join(data, 'world.json'))),
    g = makeGrid(W.grid),
    x = g.X[1] + 12,
    z = g.Z[1] + 2;
  fs.writeFileSync(
    path.join(data, 'vehicles.json'),
    JSON.stringify({
      version: 1,
      worldId: W.worldId,
      nextId: id + 1,
      cars: [{ id, x, y: 0, z, k: city ? city[0] : van ? 3 : pickup || suv ? 2 : 0, yaw: 0, col: 0x528485, mode: 2, v: 0, s: 0 }],
    })
  );
  server = await startServer({ data, population: 24 });
  const owner = await ownerSession(server),
    rider = await userSession(server, owner, { login: 'testrider' });
  // Start the rider at the curb. A member cannot cross the van from
  // the driver's side in a single movement while loading the scene.
  const spawn = bus ? { x, z: z + 1.91 } : van ? { x: x - 0.47, z: z + 1.56 } : { x, z: z - 1.78 };
  assert.equal((await owner.post('/api/settings', { values: { 'players.spawn': JSON.stringify(spawn) } })).status, 200);
  browser = await browserLib.launch();
  async function play(account) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, hasTouch: account === rider }),
      page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && /Shader Error|car occupants/.test(m.text())) errors.push(m.text().slice(0, 300));
    });
    const res = await ctx.request.post(server.url + '/api/auth/signin', { data: { login: account.login, password: account.password } });
    assert.equal(res.status(), 200);
    await page.goto(server.url + '/?mode=play&hour=23&q=medium');
    await page.waitForFunction(() => window.__mvw?.player?.active && window.__mvw.driving?.ready, null, { timeout: 120000 });

    await page.waitForFunction((id) => window.__mvw.driving.byId.has(id), id);
    return page;
  }
  for (const a of [owner, rider])
    await a.post('/api/account/settings', { values: { 'display.guide': JSON.stringify({ tour: 'done', list: 'hidden' }) } });
  const d = await play(owner),
    p = await play(rider);
  const enter = async (page, side = 1) => {
    await page.evaluate(
      ({ id, side }) => {
        const A = window.__mvw,
          c = A.driving.byId.get(id).latest;
        A.player.warp(c.x - Math.sin(c.yaw) * 1.56 * side, c.z - Math.cos(c.yaw) * 1.56 * side);
      },
      { id, side }
    );
    await page.waitForFunction((id) => window.__mvw.driving.nearby(window.__mvw.player)?.id === id, id, { timeout: 15000 });
    return page.evaluate((id) => window.__mvw.driving.enter(window.__mvw.driving.byId.get(id).latest), id);
  };
  async function door(page, seat) {
    if (bus) {
      // Shared stops use two plug doors, not the four individual car hinges.
      await page.waitForFunction(([id, seat]) => {
        const T = window.__mvw.traffic, row = T.visibleCars?.find(c => c.id === id);
        return row?.k === 5 && T.batches[row.k].every(({mesh}) =>
          mesh.geometry.attributes.iOpen.array[4 * row.idx + seat] > 200);
      }, [id, seat], { timeout: 12000 });
      return;
    }
    await page.waitForFunction(
      ([id, n]) => {
        const A = window.__mvw,
          row = A.traffic.visibleCars?.find((x) => x.id === id);
        if (!row) return false;
        return A.traffic.batches[row.k].every(({ mesh }) => mesh.geometry.attributes.iOpen.array[row.idx * 4 + n] > 120);
      },
      [id, seat],
      { timeout: 12000 }
    );
    await page.screenshot({ path: '/tmp/mvw-driving-' + (await page.evaluate(() => (window.__mvw.driving.id ? 'enter' : 'exit'))) + seat + '.jpg' });
    await page.waitForFunction(([id, n]) => !(window.__mvw.carOccupants.doors.get(id)?.[n] > 0), [id, seat]);
  }
  if (bus) {
    await Promise.all([door(d, 1), door(p, 1)]);
    console.log('PASS: both pages see curbside centre doors open.');
  }
  if (van) {
    // Walk up to each loading aperture. Both pages should see the
    // parked van respond, then close when the pedestrians leave.
    const walk = (page, along, across) =>
      page.evaluate(
        ({ id, along, across }) => {
          const A = window.__mvw,
            c = A.driving.byId.get(id).latest;
          A.player.warp(c.x + along, c.z + across);
        },
        { id, along, across }
      );
    const check = (page, open) =>
      page.waitForFunction(
        ({ id, open }) => {
          const T = window.__mvw.traffic,
            row = T.visibleCars?.find((c) => c.id === id);
          return row?.k === 3 && T.batches[row.k].every(({ mesh }) => {
            const attrs = mesh.geometry.attributes.iOpen.array,
              offset = 4 * row.idx;
            return [2, 3].every((i) => open ? attrs[offset + i] > 245 : attrs[offset + i] === 0);
          });
        },
        { id, open },
        { timeout: 14000 }
      );
    await Promise.all([d, p].map((page) => page.waitForFunction(() => !!window.__mvw.traffic.visibleCars)));
    await walk(d, -3.98, 0);
    await Promise.all([check(d, true), check(p, true)]);
    await d.screenshot({ path: '/tmp/mvw-courier-load.jpg' });
    await walk(d, 0.77, -1.56);
    await walk(p, 0.77, 1.56);
    await Promise.all([check(d, false), check(p, false)]);
    console.log('PASS: both players see rear and curbside loading doors open and close.');
  }
  await enter(d);
  await door(d, 0);
  await p.waitForFunction((id) => !!window.__mvw.driving.byId.get(id)?.latest.driver, id);
  await p.bringToFront();
  await enter(p, -1);
  await door(p, 1);
  await p.waitForFunction(() => window.__mvw.driving.passenger && window.__mvw.carOccupants?.placed.has('me'));
  await d.waitForFunction(() => window.__mvw.carOccupants?.stats.riders > 0);
  await p.keyboard.press('KeyB');
  await p.waitForFunction(() => !!window.__mvw.cam.cabinView);
  assert.ok(
    await p.evaluate(() => {
      const A = window.__mvw,
        local = A.cam.cabinView.eye.clone();
      const pose = new A.THREE.Matrix4();
      A.traffic.carMatrix(A.driving.driving, pose);
      local.applyMatrix4(pose.invert());
      const model = A.traffic.visibleCars.find(c => c.id === A.driving.id).k;
      const seat = A.traffic.assets[model].seats[1];
      return A.driving.passenger && Math.abs(local.x - seat.x) < .01 && Math.abs(local.z - seat.back - .125) < .01;
    })
  );
  await p.keyboard.press('KeyC');
  await p.waitForFunction(() => !window.__mvw.cam.cabinView);
  // Exercise the real canvas inputs, not a camera flag set by the test.
  const checkView = (page, inside) => page.waitForFunction((inside) => {
    const A = window.__mvw, C = A.cam;
    return !!C.cockpit === inside && !!C.cabinView === inside &&
      (!inside || A.stage.camera.position.distanceTo(C.cabinView.eye) < .05);
  }, inside, { timeout: 7500 });
  // Compare the actual new sightline with the previous screen axes, not the
  // orbit goals: a mirrored cabin transform can leave those goals correct.
  async function checkLook(page, move) {
    for (const sign of [1, -1]) {
      const before = await page.evaluate(() => window.__mvw.stage.camera.quaternion.toArray());
      await move(sign);
      await page.waitForFunction(q => {
        const A = window.__mvw;
        return A.stage.camera.quaternion.angleTo(new A.THREE.Quaternion().fromArray(q)) > .06;
      }, before, { timeout: 5000 });
      const [right, up] = await page.evaluate(q => {
        const A = window.__mvw;
        return A.stage.camera.getWorldDirection(new A.THREE.Vector3())
          .applyQuaternion(new A.THREE.Quaternion().fromArray(q).invert()).toArray();
      }, before);
      assert.ok(sign * right > .05 && sign * up < -.02, `look ${sign > 0 ? 'right/down' : 'left/up'}: right=${right}, up=${up}`);
    }
  }
  await p.keyboard.press('KeyC');
  await checkView(p, true);
  const touch = await p.context().newCDPSession(p);
  try {
    const finger = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ id: 0, x, y }] : [] });
    await checkLook(p, async sign => {
      await finger('touchStart', 600, 370);
      await finger('touchMove', 600 + sign * 64, 370 + sign * 28);
      await finger('touchEnd');
    });
    await p.keyboard.press('KeyC');
    await checkView(p, false);
    const gesture = (type, gap) => touch.send('Input.dispatchTouchEvent', { type,
      touchPoints: gap ? [1, -1].map((side, id) => ({ id, x: 600 + side * gap, y: 370 })) : [] });
    await gesture('touchStart', 78);
    for (const gap of [105, 137, 174, 217, 267]) await gesture('touchMove', gap);
    await checkView(p, true);
    await gesture('touchMove', 206);
    await checkView(p, false);
    await gesture('touchEnd');
  } finally { await touch.detach(); }
  console.log('PASS: passenger C cycle and two-finger pinch in and out.');
  await d.bringToFront();
  await d.mouse.move(640, 390);
  await d.mouse.click(640, 390);
  for (let i = 0; i < 6; i++) await d.mouse.wheel(0, -100);
  await d.waitForTimeout(160);
  assert.equal(await d.evaluate(() => !!window.__mvw.cam.cockpit),false,'closest chase is still outside');
  for (let i = 0; i < 3; i++) await d.mouse.wheel(0, -100);
  await checkView(d, true);
  await d.mouse.wheel(0, 100);
  await checkView(d, false);
  await d.keyboard.down('KeyC');
  await d.keyboard.down('KeyC'); // key repeat
  await d.keyboard.up('KeyC');
  await checkView(d, true);
  await d.keyboard.press('KeyC');
  await checkView(d, false);
  assert.equal(await d.evaluate(() => localStorage.getItem('mvw.driveView')), null);
  console.log('PASS: desktop wheel, C key repeat and normal chase reset.');
  await d.keyboard.press('KeyB');
  await d.waitForFunction(() => !!window.__mvw.cam.cabinView);
  await d.waitForFunction(() => window.__mvw.cam.locked, null, { timeout: 5000 });
  await checkLook(d, sign => d.mouse.move(sign > 0 ? 735 : 640, sign > 0 ? 432 : 390));
  console.log('PASS: mouse and touch turn the cabin view right/down and left/up.');
  const check = await d.evaluate(() => {
    const A = window.__mvw,
      C = A.stage.camera;
    const model = A.traffic.visibleCars.find((v) => v.id === A.driving.id).k;
    return {
      name: A.traffic.assets[model].cockpit.name,
      error: C.position.distanceTo(A.cam.cabinView.eye),
      near: C.near,
      draw: A.traffic.assets[model].parts.length + 1,
      light: A.traffic.projector.light.intensity,
      tris: A.traffic.assets[model].triangles,
    };
  });
  assert.equal(check.name, city ? city[1] : van ? 'Courier' : pickup ? 'Summit' : suv ? 'Atlas' : ['Meridian GT', 'Apex GT', 'Veloce', '300ZX Twin Turbo'][id - 8700]);
  assert.ok(check.error < 0.05 && check.near < 0.05 && check.light > 0);
  console.log('Cockpit and shared seat:', check);
  await d.screenshot({ path: '/tmp/mvw-meridian-cockpit.jpg' });
  await d.keyboard.down('KeyW');
  try {
    await p.waitForFunction(() => Math.abs(window.__mvw.driving.driving?.v) > 2, null, { timeout: 12000 });
  } finally {
    await d.keyboard.up('KeyW');
  }
  if (bus) for (const page of [d,p]) {
    assert.ok(await page.evaluate(() => {
      const A = window.__mvw, row = A.traffic.visibleCars.find(c => c.id === A.driving.id);
      return A.traffic.batches[row.k].every(({mesh}) => mesh.geometry.attributes.iOpen.getX(row.idx) === 0 &&
        mesh.geometry.attributes.iOpen.getY(row.idx) === 0);
    }), 'both bus doors shut in motion');
  }
  await d.keyboard.down('ShiftLeft');
  await p.waitForFunction(() => Math.abs(window.__mvw.driving.driving?.v) < 0.45);
  await d.keyboard.up('ShiftLeft');
  await d.keyboard.press('KeyB');
  await d.waitForFunction(() => !window.__mvw.cam.cabinView);
  await d.screenshot({ path: '/tmp/mvw-meridian-chase.jpg' });
  await p.bringToFront();
  await p.evaluate(() => window.__mvw.driving.exit());
  await door(p, 1);
  assert.ok(await d.evaluate(() => !!window.__mvw.driving.id));
  await d.bringToFront();
  await d.evaluate(() => window.__mvw.driving.exit());
  await door(d, 0);
  assert.equal(await d.evaluate(() => !!window.__mvw.cam.driveZoom || !!window.__mvw.cam.cockpit), false);
  assert.deepEqual(errors, []);
  console.log('PASS: two clients boarded, rode together, switched views and exited independently.');
} finally {
  await browser?.close();
  await server?.stop();
  fs.rmSync(data, { recursive: true, force: true });
  fs.rmSync(data + '.key', { force: true });
}
