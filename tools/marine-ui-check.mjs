// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Browser regression for both skippers, their observer, and scheduled water
// traffic. Temporary data only. MVW_TOUCH=1 also tests the portrait button.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { startServer, ownerSession, userSession, tempDir, ROOT } from './lib/testserver.mjs';
import browserLib from './lib/browser.cjs';
import { findLine } from './lib/ferry-line.mjs';
import { Island } from '../shared/terrain.js';
import { RoadNetwork } from '../shared/roads.js';
import { checkWorldModule, boatSlips } from '../shared/world-modules.js';
import { fitToShore } from '../shared/dock-layout.js';
import { coastline, protectedWhy, SECTORS } from '../shared/coasts.js';
import { buildingPads } from '../shared/island-build.js';
const data = tempDir('mvw-marine-'),
  touch = process.env.MVW_TOUCH === '1',
  errors = [];
let server, owner, browser;
const world = async () => (await owner.get('/api/world')).json.world;
async function spotsFor(kind, n = 3) {
  const w = await world(),
    T = w.terrain,
    island = new Island(T, { roads: w.roads }).withPads(buildingPads(w)),
    net = RoadNetwork.fromJSON(w.roads);
  const env = {
    heightAt: (x, z) => island.height(x, z),
    isWater: (x, z) => !!island.waterAt(x, z),
    waterAt: (x, z) => island.waterAt(x, z),
    coastWhy: (x, z) => protectedWhy(island, x, z, 0),
    roads: net,
  };
  const tries = [],
    out = [];
  if (kind === 'marina')
    for (const c of coastline(island)) {
      const dx = c.x - T.center.x,
        dz = c.z - T.center.z,
        d = Math.hypot(dx, dz);
      for (const back of [20, 40]) tries.push([c.x - (dx / d) * back, c.z - (dz / d) * back]);
    }
  else
    for (const k of island.lakes)
      if (!k.frozen && !k.tarn)
        for (let a = 0; a < 12; a++)
          tries.push([k.x + Math.cos((a * Math.PI) / 6) * k.r * 1.3, k.z + Math.sin((a * Math.PI) / 6) * k.r * 1.3]);
  for (const [x, z] of tries) {
    const fit = fitToShore(kind, x, z, env);
    if (!fit) continue;
    const m = { kind, ...fit };
    if (!checkWorldModule(w, m, env) && out.every((o) => Math.hypot(o.x - m.x, o.z - m.z) > 400)) out.push(m);
    if (out.length >= n) break;
  }
  return out;
}
async function play(account, skipper) {
  const mobile = touch && skipper;
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : skipper ? { width: 1600, height: 900 } : { width: 820, height: 580 },
    hasTouch: mobile,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 220)));
  p.on('console', (m) => {
    if (m.type() === 'error' && /WebGL|marine|Shader Error|boat|ferry/.test(m.text())) errors.push(m.text().slice(0, 240));
  });
  await account.post('/api/account/settings', { values: { 'display.guide': JSON.stringify({ tour: 'done', list: 'hidden' }) } });
  const res = await ctx.request.post(server.url + '/api/auth/signin', { data: { login: account.login, password: account.password } });
  assert.equal(res.status(), 200);
  await p.goto(server.url + '/?mode=play&hour=14&q=medium');
  await p.waitForFunction(
    () => window.__mvw?.ready && window.__mvw.player?.active && window.__mvw.boating && window.__mvw.marinas?.slips?.length === 10,
    null,
    { timeout: 80000 }
  );
  return p;
}
try {
  server = await startServer({ data, population: 96 });
  await server.stop();
  server = null;
  for (const tool of ['add-island', 'add-roads']) {
    const proc = spawnSync(process.execPath, [`tools/wp4/${tool}.mjs`, '--data', data, '--server-stopped'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(proc.status, 0, tool);
  }
  server = await startServer({ data, population: 96 });
  owner = await ownerSession(server);
  const visitor = await userSession(server, owner, { login: 'baywatcher' });
  for (const kind of ['marina', 'lakedock']) {
    const [site] = await spotsFor(kind, 1);
    assert.ok(site, kind);
    assert.equal((await owner.post('/api/edit', { ops: [{ op: 'wmod.add', module: site }] })).status, 200);
  }
  // As in ferries.test.mjs, mark the temporary coastline as harbour land.
  const ops = Array.from({ length: SECTORS }, (_, k) => ({ op: 'coast.set', k, cls: 'g' }));
  for (let i = 0; i < ops.length; i += 40) assert.equal((await owner.post('/api/edit', { ops: ops.slice(i, i + 40) })).status, 200);
  const line = findLine(await world());
  assert.ok(line, 'test ferry route');
  assert.equal(
    (await owner.post('/api/edit', { ops: [{ op: 'ferry.set', ferry: { name: 'Island Line', boats: 2, pts: line.f.pts } }] })).status,
    200
  );
  const slips = boatSlips(await world());
  console.log('Temporary harbour, lake dock and ferry route ready');
  browser = await browserLib.launch();
  const p = await play(owner, true),
    o = await play(visitor, false);
  await p.bringToFront();
  const view = async () => {
    if (touch) await p.locator('#boattouch [data-a="view"]').tap();
    else await p.keyboard.press('KeyB');
  };
  for (const type of ['coastal', 'skiff']) {
    const s = slips.find((s) => s.kind === type);
    // Harbour replication is relative to the observer's camera, not their player.
    await o.evaluate(() => window.__mvw.setMode('explore'));
    await o.waitForFunction(() => !window.__mvw.player.active);
    await o.evaluate((s) => {
      const cam = window.__mvw.cam;
      cam.goalDist = 12;
      cam.follow = () => ({ x: s.x, y: s.y + 1, z: s.z });
    }, s);
    await o.waitForFunction(
      (s) => Math.hypot(window.__mvw.stage.camera.position.x - s.x, window.__mvw.stage.camera.position.z - s.z) < 26,
      s,
      { timeout: 12000 }
    );
    await p.evaluate((s) => window.__mvw.player.warp(s.deck.x, s.deck.z, -1, s.yaw), s);
    await p.waitForFunction(
      (k) =>
        window.__mvw.player.target?.html?.includes('Take the') && window.__mvw.stage.scene.getObjectByName('moored-' + k)?.count > 0,
      type,
      { timeout: 12000 }
    );
    await p.waitForTimeout(500);
    await p.keyboard.press('KeyE');
    await p.waitForFunction((k) => window.__mvw.boating.type === k, type, { timeout: 7000 });
    await o.waitForFunction((k) => window.__mvw.stage.scene.getObjectByName('boats-' + k)?.count === 1, type, { timeout: 11000 });
    await view();
    await p.waitForFunction(() => {
      const A = window.__mvw;
      return A.cam.cabinView && A.stage.camera.near < 0.05 && A.stage.scene.getObjectByName('helm-sounder')?.material.map.version > 5;
    });
    const check = await p.evaluate(() => {
      const A = window.__mvw,
        c = A.stage.camera;
      return !A.agents.extra.includes(A.player.extra) && c.quaternion.angleTo(A.cam.cabinView.quaternion) < 0.0001;
    });
    assert.ok(check, 'helm camera');
    for (const [key, sign] of [
      ['KeyA', -1],
      ['KeyD', 1],
    ]) {
      await p.keyboard.down(key);
      await p.waitForFunction(
        ({ sign, type }) => {
          const boat = window.__mvw.stage.scene.getObjectByName('my-boat');
          const wheel = boat.getObjectByName('helm-wheel').rotation;
          return (
            !wheel.x &&
            !wheel.y &&
            sign * wheel.z > 0.8 &&
            boat.children.slice(0, type === 'coastal' ? 2 : 1).every((m) => sign * m.rotation.y > 0.23)
          );
        },
        { sign, type },
        { timeout: 5000 }
      );
      await p.keyboard.up(key);
      await p.waitForFunction(() => Math.abs(window.__mvw.stage.scene.getObjectByName('helm-wheel').rotation.z) < 0.02, null, {
        timeout: 5000,
      });
    }
    await p.keyboard.press('KeyF');
    await p.waitForFunction(() => {
      const A = window.__mvw;
      return A.boating.walking && !A.cam.cockpit && A.agents.extra.includes(A.player.extra);
    });
    await p.keyboard.press('KeyF');
    await p.waitForFunction(() => !window.__mvw.boating.walking);
    await view();
    await p.waitForFunction(() => window.__mvw.cam.cockpit);
    await p.keyboard.press('KeyE');
    await p.waitForFunction(
      () => {
        const A = window.__mvw;
        return !A.boating.active && !A.cam.cockpit && !A.cam.cabinView && !A.stage.scene.getObjectByName('helm-sounder');
      },
      null,
      { timeout: 6500 }
    );
    console.log('PASS', type, 'board, observer, live sounder, steering, walk, helm and exit');
  }
  assert.ok(await p.evaluate(() => window.__mvw.ferries?.lines?.length > 0));
  // Follow the first scheduled ferry and make sure its detailed hull
  // replaces the distant batch without drawing it twice.
  await p.evaluate(() => window.__mvw.setMode('explore'));
  await p.waitForFunction(() => !window.__mvw.player.active);
  await p.waitForTimeout(800);
  await p.evaluate(async () => {
    const A = window.__mvw,
      cam = A.cam,
      line = A.ferries.lines[0];
    const { S } = await import('/js/core/state.js');
    // Don't depend on either ferry already being within the draw distance.
    cam.goalDist = 38;
    cam.follow = () => {
      const point = A.ferries.boatAt(line.f, 0, S.simT ?? A.net.simNow());
      return { x: point.x, y: line.docks[0].level + 4.85, z: point.z };
    };
  });
  await p.waitForFunction(() => window.__mvw.stage.scene.getObjectByName('island-ferry')?.count > 0, null, { timeout: 12000 });
  assert.ok(
    await p.evaluate(() => {
      const s = window.__mvw.stage.scene;
      return ['island-ferry', 'island-ferry-far'].reduce((n, k) => n + (s.getObjectByName(k)?.count || 0), 0) <= 2;
    })
  );
  console.log('PASS ferry, near and far batches');
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors.slice(0, 4));
  await browser?.close();
  await server?.stop();
  fs.rmSync(data, { recursive: true, force: true });
  fs.rmSync(data + '.key', { force: true });
}
