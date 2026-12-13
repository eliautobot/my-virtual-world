// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The world clock's modes over HTTP (POST /api/clock { mode, tz, auto, offset | time }; shared/real-clock.js): only an
// administrator switches; a bad zone or time is refused; on real time pause, speed and skip are refused (409) and the
// clock reads the zone's weekday and time; the choice survives a restart; back to the world's own time, the speed returns.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { startServer, ownerSession, userSession, tempDir, httpClient } from './helpers/server.mjs';
import { zoneNow } from '../shared/real-clock.js';

let s = null, dir = null;
after(async () => {
  await s?.stop();
  if (dir) for (const f of [dir, `${dir}.key`]) fs.rmSync(f, { recursive: true, force: true });   // (a data folder given: ours to remove)
});
const near = (a, b, tol) => Math.abs((((a - b) % 24) + 36) % 24 - 12) <= tol;   // (hours, round the clock)

test('only an administrator switches the clock; real time follows the zone, refuses pause and skip, and survives a restart', async () => {
  dir = tempDir('mvw-clock-');
  s = await startServer({ data: dir, population: 120 });
  let owner = await ownerSession(s);
  const ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  assert.equal((await owner.post('/api/clock', { rate: 4 })).status, 200);

  // members may not; nonsense is refused
  assert.equal((await ann.post('/api/clock', { mode: 'real', tz: 'UTC' })).status, 403);
  assert.equal((await owner.post('/api/clock', { mode: 'sideways' })).status, 400);
  assert.equal((await owner.post('/api/clock', { mode: 'real', tz: 'Mars/Olympus' })).status, 400);
  assert.equal((await owner.post('/api/clock', { mode: 'real', tz: 'UTC', time: '25:61' })).status, 400);
  assert.equal((await owner.get('/api/clock')).json.mode, 'world', 'nothing changed by the refusals');

  // real time, Tokyo
  let r = await owner.post('/api/clock', { mode: 'real', tz: 'Asia/Tokyo', auto: false });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.mode, 'real');
  assert.equal(r.json.dayScale, 1);
  assert.equal(r.json.rate, 1);
  assert.deepEqual(r.json.real, { tz: 'Asia/Tokyo', auto: false, offset: 0 });
  const z = zoneNow('Asia/Tokyo', Date.now());
  assert.ok(near(r.json.hour, z.secs / 3600, 0.05), `${r.json.hour} vs ${z.secs / 3600}`);
  assert.equal(((r.json.day % 7) + 7) % 7, z.wd);
  assert.equal(r.json.weekday, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][z.wd]);

  // no pause, speed or skip on real time
  for (const body of [{ rate: 0 }, { rate: 16 }, { skip: 9 }]) {
    const x = await owner.post('/api/clock', body);
    assert.equal(x.status, 409, JSON.stringify(body));
    assert.equal(x.json.code, 'real_time');
  }

  // a time set by hand: 2 hours ahead of the zone's (kept as an offset, within ±12 hours)
  const want = (Math.floor(z.secs / 3600) + 2) % 24;
  r = await owner.post('/api/clock', { time: `${String(want).padStart(2, '0')}:00` });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.mode, 'real');
  assert.ok(near(r.json.hour, want, 0.05), `${r.json.hour} vs ${want}`);
  assert.ok(Math.abs(r.json.real.offset) <= 720);
  const offset = r.json.real.offset;

  // the choice survives a restart
  const pw = owner.password;
  await s.stop({ keepData: true }); s = null;
  s = await startServer({ data: dir, population: 120 });
  owner = httpClient(s.url); await owner.signIn('owner', pw); owner.password = pw;
  r = await owner.get('/api/clock');
  assert.equal(r.json.mode, 'real');
  assert.deepEqual(r.json.real, { tz: 'Asia/Tokyo', auto: false, offset });
  assert.equal(r.json.dayScale, 1);
  assert.ok(near(r.json.hour, want, 0.1));

  // back to the world's own time: the 16-second day scale and the 4× speed from before
  r = await owner.post('/api/clock', { mode: 'world' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.mode, 'world');
  assert.equal(r.json.dayScale, 16);
  assert.equal(r.json.rate, 4);
  assert.equal(r.json.real.tz, 'Asia/Tokyo', 'the zone is remembered for next time');
  assert.equal((await owner.post('/api/clock', { rate: 1 })).status, 200);
  assert.equal((await owner.post('/api/clock', { skip: 9 })).status, 200);
});
