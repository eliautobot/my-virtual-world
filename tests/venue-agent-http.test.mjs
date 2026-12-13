// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An agent on post at an Art Center's reception knows the Art Center's schedule when a visitor talks to it (server/mind/
// venue.js, wired as mind.venueFor in server/index.mjs; docs/features/art.md): the show a member booked, its hall and
// walls, the booking rules — read live, so a show booked after the agent was briefed is known at once — and an agent at
// work elsewhere is told no schedule.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from './helpers/server.mjs';
import { Island } from '../shared/terrain.js';
import { RoadNetwork } from '../shared/roads.js';
import { checkWorldModule, accessRoadPath } from '../shared/world-modules.js';

let s, owner, alice, ann, fake, A, Bot, B = null;
const systems = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await wait(60); } };
const DAY = 86400e3;

before(async () => {
  fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      if (req.url.endsWith('/models')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'fake' }] })); return; }
      const j = JSON.parse(body || '{}');
      systems.push(j.messages.filter(m => m.role === 'system').map(m => (typeof m.content === 'string' ? m.content : '')).join('\n'));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ model: 'fake', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'Welcome to the Art Center!' }) } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }));
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => fake.on('listening', r));
  const dir = tempDir('mvw-venue-');
  const first = await startServer({ data: dir, population: 60, agents: 2 }); await first.stop();
  for (const tool of ['add-island', 'add-roads']) { const r = spawnSync(process.execPath, [`tools/wp4/${tool}.mjs`, '--data', dir, '--server-stopped'], { cwd: ROOT, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); }
  s = await startServer({ data: dir, population: 60, env: { MVW_PROVIDER_TEST: '1' } });
  owner = await ownerSession(s);
  alice = await userSession(s, owner, { login: 'alice', displayName: 'Alice' });
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  const world = async () => (await owner.get('/api/world')).json.world;
  const w = await world(), T = w.terrain, island = new Island(T, { roads: w.roads }), net = RoadNetwork.fromJSON(w.roads);
  const env = { heightAt: (x, z) => island.height(x, z), isWater: (x, z) => !!island.waterAt(x, z), roads: net };
  for (let k = 0; k < 4000 && !B; k++) {
    const a = k * 2.399, rr = T.radius * (0.15 + (k % 11) * 0.06), c = { kind: 'artcenter', name: 'Harbor Art Center', x: T.center.x + Math.cos(a) * rr, z: T.center.z + Math.sin(a) * rr, rot: (k % 8) * Math.PI / 4 };
    if (checkWorldModule(w, c, env)) continue;
    const pts = accessRoadPath(c, net), um = v => Math.round(v * 1e6);
    const r = await owner.post('/api/edit', { ops: [{ op: 'wmod.add', module: c }, ...(pts ? [{ op: 'road.set', road: { profile: 'country', name: 'Gallery Road', pts: pts.map(p => (p.r ? { x: um(p.x), z: um(p.z), r: um(p.r) } : { x: um(p.x), z: um(p.z) })) } }] : [])], atomic: true });
    if (r.status === 200 && r.json.ok) { const W = await world(), m = W.worldModules.find(x => x.id === r.json.results[0].id); B = W.buildings[m.terminal]; B.L0 = W.levels[B.lv[0]]; }
  }
  const agents = (await owner.get('/api/agents')).json.agents;
  for (const a of agents) await owner.post('/api/mind/agent', { agent: a.id, cadence: 'off' });
  const c = await owner.post('/api/connections', { kind: 'models', label: 'Brain', scope: 'installation', config: { provider: 'custom', baseUrl: `http://127.0.0.1:${fake.address().port}/v1`, model: 'fake' }, secrets: { apiKey: 'k' } });
  assert.equal(c.status, 200, c.text);
  [A, Bot] = agents;
  for (const x of [A, Bot]) {
    assert.equal((await owner.post('/api/agents/update', { id: x.id, connectionId: c.json.id, nativeId: 'mind' })).status, 200);
    assert.equal((await owner.post('/api/agent-work', { agent: x.id, company: 'The museum', instructions: 'Welcome visitors.', knowledge: 'How shows work.', publicMode: 'work' })).status, 200);
  }
});
after(async () => { await s?.stop(); fake?.close(); });

const talk = async (agent, text) => {
  const r = await ann.post('/api/agent-talk/say', { agent: agent.id, text });
  assert.equal(r.status, 200, r.text);
  const end = await waitFor(async () => { const e = (await ann.get(`/api/providers/runs/events?run=${r.json.runId}`)).json; return e?.done ? e.events.map(x => x.event).find(x => x.type === 'run.end') : null; });
  assert.equal(end?.status, 'ok', JSON.stringify(end));
  return systems.at(-1);
};

test('an agent posted at an Art Center\'s reception is told its schedule, live, when a visitor talks to it; one elsewhere is not', async t => {
  if (!B) return t.skip('no spot for an Art Center on this island');
  const desk = B.L0.items.find(it => it.t === 'art_reception');
  assert.ok(desk, 'the reception desk');
  const p = await owner.post('/api/agent-posts/here', { agent: A.id, b: B.idx, f: 0, item: desk.id });
  assert.equal(p.status, 200, p.text);
  // nothing booked yet: the halls, free
  let sys = await talk(A, 'What is on?');
  assert.match(sys, /THE SCHEDULE OF «Harbor Art Center» — live from its own booking system/);
  assert.match(sys, /a show runs at most 7 days, opens at most 30 days ahead, takes at most 10 walls/);
  assert.match(sys, /«Grand Hall» \(\d+ walls, \d+ frames; no show on now: every wall free just now\)/);
  assert.match(sys, /«Gallery 2»/); assert.match(sys, /«Gallery 3»/);
  assert.ok(sys.indexOf('How shows work.') < sys.indexOf('THE SCHEDULE OF'), 'after what it knows for its job');
  // a member books walls in Gallery 2 now and another show later: the next visitor's answer is made knowing both
  const now = Date.now();
  let r = await alice.post('/api/art/show', { b: B.idx, f: 1, title: 'Harbour Lights', blurb: 'Boats at night', walls: ['A', 'B'], starts: now - 1000, ends: now + 3 * DAY });
  assert.equal(r.status, 200, r.text);
  r = await owner.post('/api/art/show', { b: B.idx, f: 2, title: 'Spring Colours', walls: ['C'], starts: now + 5 * DAY, ends: now + 6 * DAY });
  assert.equal(r.status, 200, r.text);
  sys = await talk(A, 'And now?');
  assert.match(sys, /«Gallery 2» \(\d+ walls, \d+ frames; 2 of \d+ walls in a show now\):\n  · ON NOW: «Harbour Lights» by «Alice» — walls A, B, 0 works — until .+; about it: «Boats at night»/);
  assert.match(sys, /«Gallery 3» .*\n  · on now: nothing\n  · COMING UP: «Spring Colours» by «.+» — .+ to .+, wall C/);
  // an agent at work somewhere else knows no schedule
  sys = await talk(Bot, 'What is on at the Art Center?');
  assert.match(sys, /Someone who is NOT/);
  assert.doesNotMatch(sys, /THE SCHEDULE OF/);
});
