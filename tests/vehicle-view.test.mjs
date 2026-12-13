// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHASE_VIEW, zoomRoadView } from '../shared/vehicle-camera.js';

test('wheel enters the cabin only past minimum chase, and one outward notch returns', () => {
  const v = { zoom: 1 };
  const notch = Math.exp(-0.12);
  for (let i = 0; i < 7; i++) assert.equal(zoomRoadView(v, false, notch, i * 90), false);
  assert.equal(v.zoom, CHASE_VIEW.zoomMin);
  assert.equal(zoomRoadView(v, false, notch, 650), true);
  assert.equal(zoomRoadView(v, true, 1 / notch, 740), false);
  assert.equal(v.zoom, CHASE_VIEW.zoomMin);
  assert.equal(zoomRoadView(v, false, 1 / notch, 750), false);
  assert.ok(v.zoom > CHASE_VIEW.zoomMin);
});
test('pinch is independent of event count, tolerates jitter and retains an exterior distance', () => {
  for (const n of [1, 8, 80]) {
    const v = { zoom: 1 };
    let inside = false;
    for (let i = 0; i < n; i++) inside = zoomRoadView(v, inside, 0.361 ** (1 / n), 1000 + i);
    assert.equal(inside, true);
    assert.equal(zoomRoadView(v, true, 1.03, 1100), true);
    assert.equal(zoomRoadView(v, true, 0.98, 1120), true);
    assert.equal(zoomRoadView(v, true, 1.097, 1200), false);
    assert.equal(v.zoom, CHASE_VIEW.zoomMin);
  }
});
test('a long pause, direction reversal and automatic chase shortening cannot accumulate a view switch', () => {
  const v = { zoom: 0.5 };
  for (const t of [0, 710, 1450]) assert.equal(zoomRoadView(v, false, 0.88, t), false);
  assert.equal(zoomRoadView(v, false, 1.1, 1460), false);
  assert.equal(zoomRoadView(v, false, 0.86, 1500), false);
  for (const n of [0, Infinity, NaN, -1]) assert.equal(zoomRoadView(v, false, n, 1510), false);
  assert.equal(zoomRoadView(v, false, 20, 1520), false);
  assert.equal(v.zoom, CHASE_VIEW.zoomMax);
});
test('extra inward wheel events in a keyboard-selected cockpit do not rewrite chase zoom', () => {
  const v = { zoom: 1.49 };
  for (let i = 0; i < 15; i++) assert.equal(zoomRoadView(v, true, 0.83, i), true);
  assert.equal(zoomRoadView(v, true, 1.13, 200), false);
  assert.equal(v.zoom, 1.49);
});
