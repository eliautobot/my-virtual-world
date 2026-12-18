// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// MVW_SHOWROOM_GPU=1 node --test tests/showroom-preview.test.mjs
// Offline fixture: no account, live server or saved world. Gate the response,
// not a fixed delay, so the assertions don't depend on the speed of the GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch } from '../tools/lib/browser.cjs';

test('Aurum: preview selection, not the walking camera, owns close detail', {
  skip: process.env.MVW_SHOWROOM_GPU !== '1', timeout: 45000,
}, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const read = (file) => readFileSync(new URL('../' + file, import.meta.url));
  const map = read('client/index.html').toString().match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
  await page.route('**/*', (route) => {
    const { hostname, pathname: p } = new URL(route.request().url());
    if (hostname !== 'showroom.test') return route.abort();
    if (p === '/') return route.fulfill({ contentType: 'text/html', body: map + '<body></body>' });
    if (p === '/api/garage') return route.fulfill({ json: { cars: [], balance: 0 } });
    const file = p.startsWith('/vendor/three/') ? 'node_modules/three/' + p.slice(14)
      : p === '/vendor/rapier/rapier.mjs' ? 'node_modules/@dimforge/rapier3d-compat/rapier.mjs'
      : p.startsWith('/shared/') ? p.slice(1) : 'client' + p;
    return route.fulfill({ body: read(file), contentType: p.endsWith('.bin') ? 'application/octet-stream' : 'text/javascript' });
  });
  await page.goto('https://showroom.test/');
  const result = await page.evaluate(async () => {
    const T = await import('three');
    const { createSalon } = await import('/js/render/showroom.js');
    const { FB } = await import('/js/render/furniture.js');
    const { initSalon } = await import('/js/ui/showroom.js');
    const { bus } = await import('/js/core/state.js');
    const scene = new T.Scene(), root = new T.Group(), camera = new T.PerspectiveCamera(80, 1, 0.03, 250);
    const renderer = new T.WebGLRenderer();
    scene.add(root);
    const lot = createSalon({ x: 0, z: 0 }, { x: 0, z: 0, rot: 0, idx: 1, salon: true }, root, new FB());
    const app = {
      stage: { camera }, player: { active: true, ctx: 64 }, garage: { available: true },
      driving: { id: 0 }, cam: { unlockMouse() {} }, showrooms: new Map([[1, lot]]),
    };
    // Match main.js: player camera → motor lots → salon UI → draw.
    bus.on('frame', (dt) => lot.update(camera.position, dt, app));
    initSalon(app);
    const frame = (x = 0, z = 4.15) => {
      camera.position.copy(lot.hall.localToWorld(new T.Vector3(x, 1.65, z)));
      bus.emit('frame', 1 / 60);
    };
    const click = (key) => document.querySelector(`[data-salon="${key}"]`).click();
    const cabin = () => lot.hall.children.find((m) => m.visible && m.name.endsWith('physical interior'));
    const mask = () => lot.centre.car.detail.geometry.attributes.iTrim.getY(0);
    const until = async (ready) => {
      const start = performance.now();
      do {
        await new Promise(requestAnimationFrame);
        frame();
        if (performance.now() - start > 7000) throw Error('Selected cabin never appeared at the counter');
      } while (!ready());
    };
    const requests = [], fetchFile = window.fetch.bind(window);
    const { promise: gate, resolve } = Promise.withResolvers();
    window.fetch = async (url, opts) => {
      if (url.startsWith('/assets/vehicles/')) requests.push(url.split('/').at(-1));
      if (url.endsWith('/gt-nsx-v1.bin')) await gate;
      return fetchFile(url, opts);
    };
    frame();
    await app.salon.open();
    click('choose:nsx');
    const started = requests.filter((s) => s.startsWith('gt-'));
    click('seat:0');
    frame();
    const pending = [mask(), document.querySelector('.s-tag').textContent];
    resolve();
    await until(cabin);
    const mesh = cabin();
    let draws = 0;
    const before = mesh.onBeforeRender;
    mesh.onBeforeRender = function (...args) { draws++; before.apply(this, args); };
    renderer.render(scene, camera);
    const loaded = [mask(), mesh.name, draws, document.querySelector('.s-tag').textContent];
    click('out');
    click('seat:0');
    frame(-9.7, 4.2); // player next to a different display must not steal the cockpit
    const retained = cabin() === mesh && mask() === 4;
    click('out');
    click('choose:f40');
    click('choose:z32');
    await until(cabin);
    const outside = cabin().name;
    click('seat:0');
    frame();
    const first = [mask(), cabin()?.name];
    click('leave');
    frame();
    const released = !cabin() && mask() === 0;
    lot.dispose();
    renderer.dispose();
    return { started, pending, loaded, retained, outside, first, released, requests };
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(result.started.sort(), ['gt-nsx-trim-v1.bin', 'gt-nsx-v1.bin']);
  assert.deepEqual(result.pending, [0, 'Loading detailed interior…']);
  assert.deepEqual(result.loaded, [4, '1997 Acura NSX · physical interior', 1, 'Sit inside · Display only']);
  assert.equal(result.retained, true);
  assert.equal(result.requests.filter((p) => p === 'gt-nsx-v1.bin').length, 1);
  assert.equal(result.outside, '300ZX · physical interior');
  assert.deepEqual(result.first, [4, result.outside]);
  assert.equal(result.released, true);
});
