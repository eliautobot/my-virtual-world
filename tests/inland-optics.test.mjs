// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { INLAND_OPTICS_GLSL, INLAND_OPTICS_QUALITY, createInlandOpticsUniforms, updateInlandOpticsUniforms,
  inlandFresnel, inlandBeerLambert, inlandProjectViewPosition, inlandReconstructViewPosition,
  inlandReceiverValid } from '../client/js/render/inland-optics.js';
const close = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a - b) <= tolerance, a + ' != ' + b);
const camera = ortho => {
  const c = ortho ? new THREE.OrthographicCamera(-4, 4, 4, -4, .1, 100) : new THREE.PerspectiveCamera(70, 1, .1, 100);
  c.position.set(0, 3, 4); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c;
};

test('exact water Fresnel normal incidence, grazing, reciprocal interface, and TIR', () => {
  const f0 = ((1.333 - 1) / (1.333 + 1)) ** 2;
  close(inlandFresnel(1), f0); close(inlandFresnel(0), 1);
  close(inlandFresnel(1, 1.333, 1), f0); close(inlandFresnel(.5, 1.333, 1), 1);
  close(inlandFresnel(0, 1, 1), 0);
  let previous = 1;
  for (let i = 0; i <= 100; i++) { const f = inlandFresnel(i / 100); assert.ok(f <= previous + 1e-12 && f >= 0 && f <= 1); previous = f; }
  assert.throws(() => inlandFresnel(NaN), TypeError);
  assert.throws(() => inlandFresnel(.5, 0), RangeError);
});

test('Beer transmission is channel-wise, bounded, monotone and conservative in a white enclosure', () => {
  assert.deepEqual(inlandBeerLambert([.1, .2, .4], 0), [1, 1, 1]);
  const a = inlandBeerLambert([0, .2, 1], 2), b = inlandBeerLambert([0, .2, 1], 8);
  close(a[0], 1); close(a[1], Math.exp(-.4)); close(a[2], Math.exp(-2));
  assert.ok(b.every((v, i) => v <= a[i]));
  assert.ok(inlandBeerLambert([1e20, 1e20, 1e20], 1e20).every(Number.isFinite));
  for (const cosine of [0, .2, .5, 1]) for (const t of a) { const f = inlandFresnel(cosine); close(f + (1 - f) * (t + 1 - t), 1); }
  assert.throws(() => inlandBeerLambert([1, -1, 0], 1), RangeError);
  assert.throws(() => inlandBeerLambert([1, 1, 1], -1), RangeError);
  assert.throws(() => inlandBeerLambert([1, 1, NaN], 1), TypeError);
});

test('perspective, offset perspective and orthographic depth round-trip through current matrices', () => {
  for (const [i, c] of [camera(false), camera(true), camera(false)].entries()) {
    if (i === 2) c.setViewOffset(100, 100, 3, 2, 94, 96);
    for (const p of [[0, 0, -1], [.2, -.1, -8], [-.5, .4, -40]]) {
      const projected = inlandProjectViewPosition(p, c.projectionMatrix);
      const recovered = inlandReconstructViewPosition(projected.uv, projected.depth, c.projectionMatrixInverse);
      assert.ok(recovered); recovered.forEach((x, i) => close(x, p[i], 1e-9));
    }
  }
  const c = camera(false);
  assert.equal(inlandReconstructViewPosition([.5, .5], 1, c.projectionMatrixInverse), null);
  assert.equal(inlandReconstructViewPosition([-.1, .5], .5, c.projectionMatrixInverse), null);
  assert.equal(inlandReconstructViewPosition([.5, .5], NaN, c.projectionMatrixInverse), null);
  assert.equal(inlandReconstructViewPosition([.5, .5], .5, new THREE.Matrix4().set(...Array(16).fill(0))), null);
  assert.equal(inlandProjectViewPosition([0, 0, 1], c.projectionMatrix), null);
});

test('receiver validation rejects foreground AND deeper dry banks in world space', () => {
  for (const ortho of [false, true]) {
    const c = camera(ortho), view = p => new THREE.Vector3(...p).applyMatrix4(c.matrixWorldInverse).toArray();
    const surface = view([0, 0, 0]);
    assert.ok(inlandReceiverValid(surface, view([0, -1, 0]), c.matrixWorld, 0));
    assert.ok(!inlandReceiverValid(surface, view([0, 1, 1]), c.matrixWorld, 0));
    assert.ok(!inlandReceiverValid(surface, view([0, 2, -6]), c.matrixWorld, 0), 'dry object is behind water in view Z');
    assert.ok(inlandReceiverValid(surface, view([0, .01, -2]), c.matrixWorld, .3), 'resolved crest level is allowed');
    assert.ok(!inlandReceiverValid(surface, [NaN, 0, -10], c.matrixWorld, 0));
  }
});

test('elevated water uses world-space reference level, not sea level or view Y', () => {
  for (const elevation of [120, 1400]) {
    const c = camera(false); c.position.y += elevation; c.updateMatrixWorld();
    const view = p => new THREE.Vector3(...p).applyMatrix4(c.matrixWorldInverse).toArray();
    const surface = view([0, elevation + .15, 0]);
    assert.ok(inlandReceiverValid(surface, view([0, elevation - 1, -1]), c.matrixWorld, elevation + .15));
    assert.ok(!inlandReceiverValid(surface, view([0, elevation + 2, -6]), c.matrixWorld, elevation + .15));
  }
});

test('uniform update preserves bindings during disable and refreshes matrices without allocations', () => {
  const u = createInlandOpticsUniforms(), c = camera(false), colorTexture = new THREE.Texture(), depthTexture = new THREE.DepthTexture(64, 64);
  try {
    const identities = Object.fromEntries(Object.entries(u).map(([k, v]) => [k, v]));
    const matrices = [u.uInlandOptProjection.value, u.uInlandOptInvProjection.value, u.uInlandOptInvView.value, u.uInlandOptViewport.value];
    assert.ok(updateInlandOpticsUniforms(u, { colorTexture, depthTexture, camera: c, width: 96, height: 64, valid: true, quality: 'medium' }));
    assert.equal(u.uInlandOptReflectionSteps.value, 8);
    assert.equal(updateInlandOpticsUniforms(u, { valid: false }), false);
    assert.equal(u.uInlandOptValid.value, 0); assert.equal(u.uInlandOptColor.value, colorTexture);
    assert.equal(u.uInlandOptDepth.value, depthTexture); assert.deepEqual(u.uInlandOptViewport.value.toArray(), [96, 64]);
    c.position.x = 20; c.updateMatrixWorld();
    assert.ok(updateInlandOpticsUniforms(u, { colorTexture, depthTexture, camera: c, width: 100, height: 80, valid: true, quality: 'high' }));
    assert.equal(u.uInlandOptReflectionSteps.value, 16); assert.equal(u.uInlandOptInvView.value.elements[12], 20);
    for (const [k, v] of Object.entries(u)) assert.equal(v, identities[k]);
    [u.uInlandOptProjection.value, u.uInlandOptInvProjection.value, u.uInlandOptInvView.value, u.uInlandOptViewport.value].forEach((v, i) => assert.equal(v, matrices[i]));
    assert.ok(updateInlandOpticsUniforms(u, { colorTexture, depthTexture, camera: camera(true), width: 1, height: 1, valid: true, quality: 'low' }));
    assert.equal(u.uInlandOptOrtho.value, 1); assert.equal(u.uInlandOptReflectionSteps.value, 0);
    assert.ok(updateInlandOpticsUniforms(u, { colorTexture, depthTexture, camera: c, width: 4, height: 4, valid: true, quality: 'toString' }));
    assert.equal(u.uInlandOptReflectionSteps.value, 0);
  } finally { colorTexture.dispose(); depthTexture.dispose(); }
});

test('invalid capture inputs fail closed and retain caller ownership', () => {
  const u = createInlandOpticsUniforms(), c = camera(false), colorTexture = new THREE.Texture(), depthTexture = new THREE.DepthTexture(4, 4);
  const base = { colorTexture, depthTexture, camera: c, width: 4, height: 4, valid: true };
  try {
    for (const overrides of [{ colorTexture: null }, { depthTexture: null }, { depthTexture: colorTexture }, { camera: null }, { width: 0 }, { height: NaN }]) {
      assert.equal(updateInlandOpticsUniforms(u, { ...base, ...overrides }), false); assert.equal(u.uInlandOptValid.value, 0);
    }
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    assert.equal(updateInlandOpticsUniforms(u, base), false, 'display-encoded snapshot is not scene linear');
    colorTexture.colorSpace = THREE.NoColorSpace;
    c.projectionMatrix.elements[0] = NaN; assert.equal(updateInlandOpticsUniforms(u, base), false);
  } finally { colorTexture.dispose(); depthTexture.dispose(); }
});

test('shader contract is bounded, standard-depth WebGL2, and independent of scene rendering', () => {
  assert.equal(INLAND_OPTICS_QUALITY.high.reflectionSteps, 16);
  assert.equal(INLAND_OPTICS_QUALITY.medium.reflectionSteps, 8);
  assert.equal(INLAND_OPTICS_QUALITY.low.reflectionSteps, 0);
  assert.match(INLAND_OPTICS_GLSL, /bool inlandOptics\(vec3 viewPosition, vec3 viewNormal, float referenceLevel/);
  assert.match(INLAND_OPTICS_GLSL, /uniform highp sampler2D uInlandOptColor, uInlandOptDepth/);
  assert.match(INLAND_OPTICS_GLSL, /for \(int i = 0; i < 16; i\+\+\)/);
  assert.match(INLAND_OPTICS_GLSL, /for \(int j = 0; j < 3; j\+\+\)/);
  assert.match(INLAND_OPTICS_GLSL, /for \(int i = 0; i < 2; i\+\+\)/);
  const source = fs.readFileSync(new URL('../client/js/render/inland-optics.js', import.meta.url), 'utf8');
  assert.ok(!source.includes("from './scene.js'") && !source.includes('new WebGLRenderTarget'));
  assert.ok(!source.includes('readRenderTargetPixels') && !source.includes('renderer.render('));
});

// Run with MVW_INLAND_OPTICS_GPU=1 node --test tests/inland-optics.test.mjs.
// Tiny isolated fixture, no app requests/world mutations or performance benchmark.
async function opticsGPUFixture() {
  const n = 96, renderer = new THREE.WebGLRenderer({ antialias: false }); renderer.setSize(2, 2);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const errors = [];
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => errors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  const u = O.createInlandOpticsUniforms();
  Object.assign(u, { testPoint: { value: new THREE.Vector3(0, 0, -5) }, testNormal: { value: new THREE.Vector3() },
    testLevel: { value: 0 }, testMode: { value: 0 }, testReceiver: { value: new THREE.Vector3() },
    testSigma: { value: new THREE.Vector3(.1, .2, .4) }, testScatter: { value: new THREE.Vector3(.02, .06, .03) } });
  const depthData = new Float32Array(n * n * 4), colorData = new Uint8Array(n * n * 4);
  const depth = new THREE.DataTexture(depthData, n, n, THREE.RGBAFormat, THREE.FloatType);
  const color = new THREE.DataTexture(colorData, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  color.minFilter = color.magFilter = THREE.LinearFilter;
  depth.generateMipmaps = color.generateMipmaps = false;
  const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u,
    vertexShader: 'in vec3 position;void main(){gl_Position=vec4(position,1.0);}',
    fragmentShader: 'precision highp float;precision highp int;\n#define texture2D texture\n' + O.INLAND_OPTICS_GLSL +
      '\nuniform vec3 testPoint,testNormal,testReceiver,testSigma,testScatter;uniform float testLevel;uniform int testMode;out vec4 outColor;\n' +
      'void main(){vec3 t,r;float c;bool v=inlandOptics(testPoint,testNormal,testLevel,testSigma,testScatter,t,r,c);' +
      'if(testMode==0)outColor=vec4(t,v?1.:0.);else if(testMode==1)outColor=vec4(r,c);' +
      'else if(testMode==2)outColor=vec4(vec3(inlandOptReceiver(testPoint,testReceiver,testLevel)?1.:0.),1.);' +
      'else if(testMode==4)outColor=vec4(t/4.,v?1.:0.);else if(testMode==5)outColor=vec4(vec3(inlandOptEdge(testReceiver.xy)),1.);' +
      'else if(testMode==6){vec3 s;bool ok=inlandOptTransmissionColor(vec2(.5),testPoint,testLevel,s);outColor=vec4(s,ok?1.:0.);}' +
      'else if(testMode==7)outColor=texture2D(uInlandOptColor,vec2(.5));' +
      'else{float f=inlandOptFresnel(.6);vec3 T=inlandOptBeer(testSigma,2.);outColor=vec4(vec3(f)+(1.-f)*(T+(1.-T)),1.);}}' });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); scene.add(quad);
  const screenCamera = new THREE.Camera(), target = new THREE.WebGLRenderTarget(2, 2);
  function read(mode) {
    u.testMode.value = mode; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, screenCamera);
    const a = new Uint8Array(16); renderer.readRenderTargetPixels(target, 0, 0, 2, 2, a);
    return Array.from(a.slice(0, 4), x => x / 255);
  }
  function makeCamera(ortho) {
    const c = ortho ? new THREE.OrthographicCamera(-4, 4, 4, -4, .1, 100) : new THREE.PerspectiveCamera(70, 1, .1, 100);
    c.position.set(0, 3, 4); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c;
  }
  function capture(c, wall = false) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const uv = [(x + .5) / n, (y + .5) / n];
      const near = new THREE.Vector3(uv[0] * 2 - 1, uv[1] * 2 - 1, -1).unproject(c);
      const far = new THREE.Vector3(uv[0] * 2 - 1, uv[1] * 2 - 1, 1).unproject(c);
      const origin = c.isOrthographicCamera ? near : c.position, ray = far.sub(origin).normalize();
      let time = ray.y < -1e-6 ? (-1 - origin.y) / ray.y : Infinity, isWall = false;
      if (wall && ray.z < -1e-6) {
        const w = (-2 - origin.z) / ray.z, hit = origin.clone().addScaledVector(ray, w);
        if (w > 0 && w < time && hit.y >= 0 && hit.y <= 4 && Math.abs(hit.x) <= 3) { time = w; isWall = true; }
      }
      const k = (y * n + x) * 4; let d = 1, rgb = [.2, .4, .8];
      if (Number.isFinite(time) && time > 0) {
        const hit = origin.clone().addScaledVector(ray, time);
        d = hit.clone().project(c).z * .5 + .5;
        rgb = isWall ? [1, .02, .02] : [Math.max(0, Math.min(1, .5 + hit.x * .12)), .3, .65];
      }
      for (let j = 0; j < 4; j++) { depthData[k + j] = d; colorData[k + j] = j === 3 ? 255 : Math.round(rgb[j] * 255); }
    }
    depth.needsUpdate = color.needsUpdate = true;
  }
  function setup(c, quality) {
    O.updateInlandOpticsUniforms(u, { colorTexture: color, depthTexture: depth, camera: c, width: n, height: n, valid: true, quality });
    u.testNormal.value.set(0, 1, 0).transformDirection(c.matrixWorldInverse);
  }
  function expected(c, normalWorld, details = false) {
    const I = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld), N = normalWorld.clone().normalize();
    const eta = 1 / 1.333, cosine = -I.dot(N), k = 1 - eta * eta * (1 - cosine * cosine);
    const T = I.clone().multiplyScalar(eta).addScaledVector(N, eta * cosine - Math.sqrt(k));
    const path = -1 / T.y, hit = T.clone().multiplyScalar(path), rgb = [.5 + hit.x * .12, .3, .65];
    const beer = O.inlandBeerLambert([.1, .2, .4], path);
    const expectedColor = rgb.map((v, i) => v * beer[i] + [.02, .06, .03][i] * (1 - beer[i]));
    return details ? { rgb: expectedColor, hit: hit.toArray(), path } : expectedColor;
  }
  const result = { cases: [], errors };
  try {
    for (const ortho of [false, true]) {
      const c = makeCamera(ortho); capture(c); setup(c, 'high');
      const flat = read(0), flatExpected = expected(c, new THREE.Vector3(0, 1, 0));
      const tilted = new THREE.Vector3(.4, 1, .1).normalize();
      u.testNormal.value.copy(tilted).transformDirection(c.matrixWorldInverse);
      const tilt = read(0), tiltExpected = expected(c, tilted);
      setup(c, 'high'); const noReflection = read(1); capture(c, true);
      const high = read(1); setup(c, 'medium'); const medium = read(1); setup(c, 'low'); const low = read(1);
      u.testReceiver.value.set(0, 2, -6).applyMatrix4(c.matrixWorldInverse); const dry = read(2);
      const white = read(3);
      u.testReceiver.value.set(.001, .5, 0); const edge = read(5);
      capture(c); setup(c, 'high'); u.testNormal.value.copy(tilted).transformDirection(c.matrixWorldInverse);
      const detail = expected(c, tilted, true);
      const candidate = new THREE.Vector3(...detail.hit).applyMatrix4(c.matrixWorldInverse);
      const candidateUV = O.inlandProjectViewPosition(candidate.toArray(), c.projectionMatrix).uv;
      const blocked = [], bx = Math.floor(candidateUV[0] * n), by = Math.floor(candidateUV[1] * n);
      for (let y = by - 1; y <= by + 1; y++) for (let x = bx - 1; x <= bx + 1; x++) {
        if (x === n / 2 && y === n / 2) continue;
        const k = (y * n + x) * 4; blocked.push(k); colorData.set([255, 0, 0, 255], k);
      }
      color.needsUpdate = true; const displacedControl = read(0);
      for (const k of blocked) depthData[k] = O.inlandProjectViewPosition([0, 0, -4.5], c.projectionMatrix).depth;
      depth.needsUpdate = true; const displacedForeground = read(0);
      capture(c); setup(c, 'high');
      const haloIndex = ((n / 2) * n + n / 2 - 1) * 4;
      depthData[haloIndex] = O.inlandProjectViewPosition([0, 0, -4.5], c.projectionMatrix).depth;
      colorData.set([255, 0, 0, 255], haloIndex); depth.needsUpdate = color.needsUpdate = true;
      const filteredHalo = read(6), rawHalo = read(7);
      capture(c);
      for (let i = 0; i < depthData.length; i += 4) depthData[i] = O.inlandProjectViewPosition([0, 0, -4.5], c.projectionMatrix).depth;
      depth.needsUpdate = true; const foreground = read(0);
      depthData.fill(1); depth.needsUpdate = true; const sky = read(0);
      O.updateInlandOpticsUniforms(u, { valid: false }); const disabled = read(0);
      result.cases.push({ ortho, flat, flatExpected, tilt, tiltExpected, noReflection, high, medium, low, dry, white, edge, displacedControl, displacedForeground, filteredHalo, rawHalo, foreground, sky, disabled });
    }
    // Walk the mirror point across many ray-step boundaries. A level
    // sheet reflecting a continuous wall must not alternate with the sky.
    const grazing = makeCamera(false);
    grazing.position.set(0,1,12); grazing.lookAt(0,0,0); grazing.updateMatrixWorld();
    capture(grazing,true);
    result.wall = {};
    for (const quality of ['medium','high']) {
      setup(grazing,quality);
      const confidence = [];
      for (let i=0; i<=80; i++) {
        u.testPoint.value.set(0,0,1+i*.05).applyMatrix4(grazing.matrixWorldInverse);
        confidence.push(read(1)[3]);
      }
      result.wall[quality] = { min: Math.min(...confidence), max: Math.max(...confidence) };
    }
    u.testPoint.value.set(0,0,-5);
    // Compile the exact helper inside Three's production-style physical chunks too.
    const c = makeCamera(false); capture(c); setup(c, 'high');
    const hdr = new THREE.DataTexture(new Float32Array([2, 3, 4, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); hdr.needsUpdate = true;
    u.uInlandOptColor.value = hdr; u.testSigma.value.set(0, 0, 0); result.hdr = read(4); hdr.dispose();
    setup(c, 'high'); u.testSigma.value.set(.1, .2, .4);
    const physical = new THREE.MeshPhysicalMaterial(); result.physicalCompiled = false;
    physical.onBeforeCompile = sh => {
      result.physicalCompiled = true;
      Object.assign(sh.uniforms, u);
      sh.fragmentShader = O.INLAND_OPTICS_GLSL + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\nvec3 optT,optR;float optC;bool optValid=inlandOptics(vec3(0,0,-5),vec3(0,.8,.6),0.,vec3(.1),vec3(.05),optT,optR,optC);diffuseColor.rgb=optValid?optT:vec3(.1);');
    };
    quad.material = physical; quad.frustumCulled = false; renderer.render(scene, c); physical.dispose();
    const gl = renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
    result.renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    result.glError = gl.getError();
    return result;
  } finally {
    quad.geometry.dispose(); material.dispose(); depth.dispose(); color.dispose(); target.dispose(); renderer.dispose(); renderer.forceContextLoss();
  }
}

test('isolated WebGL2 refraction, foreground/dry rejection, SSR fallback and physical-chunk compile',
  { skip: process.env.MVW_INLAND_OPTICS_GPU !== '1', timeout: 90000 }, async t => {
    const require = createRequire(import.meta.url), { launch } = require('../tools/lib/browser.cjs');
    const root = new URL('../node_modules/three/build/', import.meta.url);
    const files = new Map([
      ['/optics.js', new URL('../client/js/render/inland-optics.js', import.meta.url)],
      ['/three.module.js', new URL('three.module.js', root)], ['/three.core.js', new URL('three.core.js', root)],
    ]);
    const script = "import * as THREE from '/three.module.js';import * as O from '/optics.js';window.fixtureResult=await (" + opticsGPUFixture.toString() + ')();';
    const server = http.createServer((req, res) => {
      const p = new URL(req.url, 'http://fixture.invalid').pathname;
      if (p === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><script type="importmap">{"imports":{"three":"/three.module.js"}}</script><script type="module" src="/fixture.js"></script>'); }
      else if (p === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(script); }
      else if (files.has(p)) { res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(files.get(p))); }
      else { res.writeHead(404); res.end(); }
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    let browser;
    try {
      browser = await launch(); const page = await browser.newPage(), pageErrors = [];
      page.on('pageerror', e => pageErrors.push(String(e)));
      await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load' });
      await page.waitForFunction(() => window.fixtureResult !== undefined, { timeout: 60000 });
      const r = await page.evaluate(() => window.fixtureResult);
      t.diagnostic(JSON.stringify(r)); assert.deepEqual(pageErrors, []); assert.deepEqual(r.errors, []); assert.equal(r.glError, 0); assert.equal(r.physicalCompiled, true);
      [ .5, .75, 1, 1 ].forEach((v, i) => close(r.hdr[i], v, 1 / 255));
      for (const [quality,wall] of Object.entries(r.wall)) {
        assert.ok(wall.min > .9 && wall.max-wall.min < .06, quality + ': grazing reflection banding');
      }
      for (const c of r.cases) {
        assert.equal(c.flat[3], 1); assert.equal(c.tilt[3], 1);
        c.flatExpected.forEach((v, i) => close(c.flat[i], v, 4 / 255));
        c.tiltExpected.forEach((v, i) => close(c.tilt[i], v, 4 / 255));
        assert.ok(Math.abs(c.flat[0] - c.tilt[0]) > 1 / 255, 'normal must bend the transmitted bed');
        assert.equal(c.noReflection[3], 0); assert.equal(c.low[3], 0);
        assert.ok(c.high[3] > .05 && c.high[0] > .9 && c.high[1] < .1, 'nearby wall must reflect');
        assert.ok(c.medium[3] > .02 && c.medium[0] > .9, 'medium budget must retain a local reflection');
        assert.equal(c.dry[0], 0); assert.deepEqual(c.white, [1, 1, 1, 1]); assert.equal(c.edge[0], 0);
        assert.ok(c.displacedControl[0] > .65, 'control proves the displaced sample reached the red fixture');
        assert.equal(c.displacedForeground[3], 1);
        assert.ok(c.displacedForeground[0] < .6 && c.displacedForeground[1] > .2 && c.displacedForeground[2] > .35, 'distorted-UV foreground must fall back to valid bed, not red pole');
        assert.ok(c.rawHalo[0] > .58 && c.rawHalo[1] < .25, 'control exhibits hardware bilinear foreground bleed');
        assert.ok(c.filteredHalo[0] < .53 && c.filteredHalo[1] > .29 && c.filteredHalo[3] === 1, 'only valid submerged color taps contribute');
        assert.equal(c.foreground[3], 0); assert.equal(c.sky[3], 0); assert.equal(c.disabled[3], 0);
      }
    } finally {
      if (browser) await browser.close();
      await new Promise(resolve => server.close(resolve));
    }
  });
