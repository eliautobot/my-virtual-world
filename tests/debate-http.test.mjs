// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall over HTTP and the world's socket (server/debate/, docs/features/debate.md), on a real server with a fake
// model and voice service: a hall placed by an administrator; a debate booked, an invitation accepted, both sides checked
// in; it runs on the server's clock — the house moderator's lines voiced, the floor turn and turn about on the chess
// clock, typed turns voiced by the hall, a member's microphone relayed to the room and heard by the hall (its caption,
// then its line); the audience votes before and after from the room; the moderator's call, the judges, the combined
// scorecard, the result read out and told. Refused: words out of turn, a microphone that hasn't the floor, a debater's
// vote, a vote from outside the room, someone else calling it off, a bad booking.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, httpClient, tempDir } from './helpers/server.mjs';
import { mp3, webm } from './helpers/audio.mjs';
import { Island } from '../shared/terrain.js';
import { RoadNetwork } from '../shared/roads.js';
import { checkWorldModule, accessRoadPath } from '../shared/world-modules.js';
import { scorecard, planOf, timingOf, durationOf, DEBATE } from '../shared/debate.js';
import { pastRopes, ropeLines, foyerSpot } from '../shared/debate-layout.js';
import { interiorBounds } from '../shared/edit.js';
import { toWorld } from '../shared/geom.js';
import { PF_USING } from '../shared/playerproto.js';
import { CATALOG } from '../shared/catalog.js';

let s, fake, owner, ann, carol, dave, guest, B = null, voiceId = null, brainId = null;
const asked = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
/** A booking as a member makes one: the hall's brake on bookings (a burst, then a steady pace) is waited out, as a page would. */
const book = async (c, body) => { for (let k = 0; k < 8; k++) { const r = await c.post('/api/debate/create', body); if (r.status !== 429) return r; await wait(((r.json?.retryAfter || 2) + 0.2) * 1000); } return c.post('/api/debate/create', body); };
const waitFor = async (fn, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await wait(150); } };

before(async () => {
  fake = http.createServer((req, res) => {
    const chunks = []; req.on('data', d => chunks.push(d));
    req.on('end', () => {
      const raw = Buffer.concat(chunks), json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.endsWith('/audio/speech')) { res.writeHead(200, { 'content-type': 'audio/mpeg' }); res.end(mp3(12)); return; }   // (≈ 0.3 s, whatever the words)
      if (req.url.endsWith('/audio/transcriptions')) return json({ text: 'heard words from the floor' });
      if (req.url.endsWith('/audio/voices')) return json({ voices: ['v1', 'v2', 'v3'] });
      if (req.url.endsWith('/models')) return json({ data: [{ id: 'fake' }] });
      const j = JSON.parse(raw.toString() || '{}'), sys = String(j.messages?.[0]?.content || ''), all = JSON.stringify(j.messages || []);
      asked.push(sys.slice(0, 60));
      let text = 'ok';
      if (/single word READY/.test(sys)) text = 'READY';
      else if (/Write \(1\) \\"intro\\"/.test(all) || /"intro"/.test(all) && /moderator/.test(sys)) text = JSON.stringify({ intro: 'Welcome to the house tonight.', questions: ['Why?', 'Who gains?', 'What next?'] });
      else if (/giving your call/.test(sys)) text = JSON.stringify({ winner: 'pro', reason: 'A clearer case.' });
      else if (/independent judges/.test(sys)) text = JSON.stringify({ scores: { pro: { argument: 8, evidence: 7, rebuttal: 7, clarity: 8, conduct: 9 }, con: { argument: 6, evidence: 6, rebuttal: 6, clarity: 7, conduct: 8 } }, winner: /Ashworth|Okafor/.test(sys) ? 'pro' : 'con', reason: 'Better argued.' });
      else if (/in the audience/.test(sys)) text = JSON.stringify({ vote: 'pro' });
      else if (/debating in a formal/.test(sys) && /long-winded/.test(all)) {   // (slow to find its words, and too many of them)
        const say = Array.from({ length: 30 }, (_, k) => `Point ${k + 1} makes the case for it plainly.`).join(' ');
        setTimeout(() => json({ model: 'fake', choices: [{ finish_reason: 'stop', message: { content: say } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }), 1200);
        return;
      } else if (/debating in a formal/.test(sys)) text = 'The motion holds, and here is why.';
      json({ model: 'fake', choices: [{ finish_reason: 'stop', message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => fake.on('listening', r));
  const dir = tempDir('mvw-debate-');
  const first = await startServer({ data: dir, population: 60, agents: 3 }); await first.stop();
  for (const tool of ['add-island', 'add-roads']) { const r = spawnSync(process.execPath, [`tools/wp4/${tool}.mjs`, '--data', dir, '--server-stopped'], { cwd: ROOT, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); }
  s = await startServer({ data: dir, population: 60, env: { MVW_PROVIDER_TEST: '1' } });
  owner = await ownerSession(s);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann' });
  carol = await userSession(s, owner, { login: 'carol', displayName: 'Carol' });
  dave = await userSession(s, owner, { login: 'dave', displayName: 'Dave' });
  guest = httpClient(s.url);
  const base = `http://127.0.0.1:${fake.address().port}/v1`;
  const brain = await owner.post('/api/connections', { kind: 'models', label: 'Hall brain', scope: 'installation', config: { provider: 'custom', baseUrl: base, model: 'fake' }, secrets: { apiKey: 'k' } });
  brainId = brain.json.id;
  assert.equal(brain.status, 200, brain.text);
  const v = await owner.post('/api/connections', { kind: 'voice', label: 'Hall voice', scope: 'installation', config: { provider: 'custom', baseUrl: base, speakModel: 'tts-1', voice: 'v1' }, secrets: { apiKey: 'k' } });
  assert.equal(v.status, 200, v.text);
  voiceId = v.json.id;
  const set = await owner.post('/api/settings', { values: { 'debate.modelConnection': String(brain.json.id), 'debate.speakConnection': String(v.json.id), 'debate.listenConnection': String(v.json.id), 'debate.voteSeconds': 10, 'debate.moderatorVoice': 'v2' } });
  assert.equal(set.status, 200, set.text);
  // the hall, placed as an administrator places one
  const W = (await owner.get('/api/world')).json.world, T = W.terrain, island = new Island(T, { roads: W.roads }), net = RoadNetwork.fromJSON(W.roads);
  const env = { heightAt: (x, z) => island.height(x, z), isWater: (x, z) => !!island.waterAt(x, z), roads: net };
  for (let k = 0; k < 4000 && !B; k++) {
    const a = k * 2.399, rr = T.radius * (0.15 + (k % 11) * 0.06), c = { kind: 'debate', name: 'Union Hall', x: T.center.x + Math.cos(a) * rr, z: T.center.z + Math.sin(a) * rr, rot: (k % 8) * Math.PI / 4 };
    if (checkWorldModule(W, c, env)) continue;
    const pts = accessRoadPath(c, net), um = q => Math.round(q * 1e6);
    const r = await owner.post('/api/edit', { ops: [{ op: 'wmod.add', module: c }, ...(pts ? [{ op: 'road.set', road: { profile: 'country', name: 'Union Road', pts: pts.map(p => (p.r ? { x: um(p.x), z: um(p.z), r: um(p.r) } : { x: um(p.x), z: um(p.z) })) } }] : [])], atomic: true });
    if (r.status === 200 && r.json.ok) { const W2 = (await owner.get('/api/world')).json.world, m = W2.worldModules.find(x => x.id === r.json.results[0].id); B = W2.buildings[m.terminal]; }
  }
});
after(async () => { await s?.stop(); fake?.close(); });

const socket = async client => {
  const ws = new WebSocket(s.url.replace(/^http/, 'ws') + '/ws', { headers: client ? { cookie: client.cookie } : {} }), heard = [];
  ws.onmessage = e => { if (typeof e.data === 'string') { const m = JSON.parse(e.data); if (/^db/.test(m.t)) heard.push(m); } };
  await new Promise(res => { ws.onopen = res; });
  return { ws, heard, send: m => ws.send(JSON.stringify(m)) };
};

test('the rules: a format\'s running order, its timing checked, the combined scorecard', () => {
  assert.deepEqual(planOf('rapid', timingOf('rapid', {})).map(x => x.k), ['intro', 'vote_before', 'bouts', 'vote_after', 'call', 'judging', 'results']);
  assert.equal(planOf('moderated', timingOf('moderated', { questions: 2 })).filter(x => x.k === 'question').length, 2);
  assert.ok(timingOf('freeform', { floor: 5 }) instanceof Error);
  assert.ok(durationOf('moderated', timingOf('moderated', {})) > 600);
  // the crowd swings to the Opposition, the judges and the moderator favour the Proposition: every part counts, shown
  const votes = [...Array(6)].map(() => ({ before: 'pro', after: 'pro' })).concat([...Array(4)].map(() => ({ before: 'undecided', after: 'con' })));
  const c = scorecard({ votes, judges: [{ winner: 'pro' }, { winner: 'pro' }, { winner: 'con' }], call: 'pro' });
  assert.equal(c.winner, 'pro'); assert.ok(c.parts.audience.share < 0.5); assert.equal(c.parts.judges.pro, 2);
  assert.equal(scorecard({}).winner, 'tie', 'nothing to go on: a tie');
  const few = scorecard({ votes: [{ before: 'undecided', after: 'con' }], call: 'pro' });
  assert.ok(few.parts.audience.counts < few.parts.audience.weight, 'a crowd of one counts for less');
});

test('booking: the rules, an invitation, who may call it off', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const now = Date.now(), b = B.idx;
  assert.equal(B.debate, true); assert.equal(B.shell, 'custom');
  let r = await ann.post('/api/debate/create', { b, motion: 'short', starts: now + 3600e3 });
  assert.equal(r.json.code, 'bad_motion');
  r = await ann.post('/api/debate/create', { b, motion: 'This house would abolish homework', starts: now + 60e3 });
  assert.equal(r.json.code, 'bad_time', 'a member books at least five minutes ahead');
  r = await ann.post('/api/debate/create', { b, motion: 'This house would abolish homework', starts: now + 3600e3, opponent: { login: 'ann' } });
  assert.equal(r.json.code, 'bad_opponent');
  r = await ann.post('/api/debate/create', { b, motion: 'This house would abolish homework', starts: now + 3600e3, side: 'con', opponent: { login: 'dave' }, format: 'freeform' });
  assert.equal(r.status, 200, r.text);
  const d = r.json.debate;
  assert.equal(d.con.name, 'Ann'); assert.equal(d.pro.name, 'Dave'); assert.equal(d.pro.ok, false); assert.equal(d.mod.house, true);
  r = await carol.post('/api/debate/create', { b, motion: 'This house prefers cats to dogs', starts: now + 3600e3 + 5 * 60e3 });
  assert.equal(r.json.code, 'clash', 'one debate in the hall at a time');
  assert.equal((await carol.post('/api/debate/accept', { id: d.id })).json.code, 'not_invited');
  assert.ok((await dave.get('/api/notifications')).json.notifications.some(n => n.kind === 'debate' && n.link?.debate === d.id), 'Dave is told he is invited');
  r = await dave.post('/api/debate/accept', { id: d.id });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.debate.pro.ok, true);
  assert.equal((await dave.post('/api/debate/cancel', { id: d.id })).json.code, 'not_yours', 'only its booker calls it off');
  assert.equal((await carol.post('/api/debate/cancel', { id: d.id })).status, 403);
  assert.equal((await ann.post('/api/debate/checkin', { id: d.id })).json.code, 'not_now', 'check-in opens shortly before it starts');
  r = await ann.post('/api/debate/cancel', { id: d.id });
  assert.equal(r.status, 200); assert.equal(r.json.debate.status, 'cancelled');
  assert.ok((await guest.get(`/api/debate/list?b=${b}`)).json.halls.some(h => h.b === b), 'anyone sees the hall\'s debates');
});

test('a member moderates: asked, says yes, checks in like the debaters', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  let r = await book(owner, { b: B.idx, motion: 'This house would close the city centre to cars', starts: Date.now() + 120e3, side: 'pro', opponent: { login: 'carol' }, moderator: { login: 'dave' } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id;
  const mine = async c => [...(await c.get(`/api/debate/list?b=${B.idx}`)).json.upcoming].find(d => d.id === id);
  assert.equal((await mine(dave)).can.moderate, true, 'asked to moderate');
  assert.equal((await mine(carol)).can.checkin, false, 'invited, not accepted: nothing to check in for yet');
  assert.equal((await mine(carol)).can.leave, false, 'nor a seat to give up');
  assert.equal((await carol.post('/api/debate/checkin', { id })).json.code, 'not_yours');
  assert.equal((await dave.post('/api/debate/moderate', { id })).status, 200);
  assert.equal((await mine(dave)).can.checkin, true, 'the moderator checks in');
  assert.equal((await dave.post('/api/debate/checkin', { id })).status, 200);
  assert.equal((await mine(dave)).can.checkin, false, 'checked in');
  assert.equal((await owner.post('/api/debate/cancel', { id })).status, 200);
});

test('a debate, run on the server\'s clock: the floor turn and turn about, a microphone, the votes, the scorecard', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const b = B.idx;
  // the administrator books one to start at once (rapid fire: 4 bouts), against Ann
  let r = await book(owner, { b, motion: 'This house believes the city needs more parks', format: 'rapid', timing: { bank: 60, turnMax: 10, bouts: 4 }, starts: Date.now() + 1500, side: 'pro', opponent: { login: 'ann' } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id;
  assert.equal((await ann.post('/api/debate/accept', { id })).status, 200);
  const room = await socket(carol), annWs = await socket(ann), outside = await socket(dave);
  room.send({ t: 'dbjoin', id }); annWs.send({ t: 'dbjoin', id });
  assert.ok(await waitFor(() => room.heard.some(m => m.t === 'dbs' && m.id === id)), 'the room has its state');
  for (const c of [owner, ann]) assert.equal((await c.post('/api/debate/checkin', { id })).status, 200);
  const state = async () => (await carol.get(`/api/debate/get?id=${id}`)).json;
  assert.ok(await waitFor(async () => (await state()).debate.status === 'live'), 'it starts on time');
  assert.ok(await waitFor(() => room.heard.some(m => m.t === 'dbl' && m.line.role === 'mod' && m.line.clip)), 'the moderator opens, voiced');
  // the vote before: from the room; a debater, a guest and someone outside the room can't
  assert.ok(await waitFor(async () => (await state()).debate.live?.votes === 'before'));
  room.send({ t: 'dbjoin', id });
  assert.equal((await carol.post('/api/debate/vote', { id, side: 'con' })).status, 200);
  assert.equal((await owner.post('/api/debate/vote', { id, side: 'pro' })).json.code, 'debater');
  assert.equal((await dave.post('/api/debate/vote', { id, side: 'pro' })).json.code, 'not_here', 'outside the room: no vote');
  assert.ok([401, 403].includes((await guest.post('/api/debate/vote', { id, side: 'pro' })).status));
  assert.equal((await carol.post('/api/debate/say', { id, text: 'Me too!' })).json.code, 'not_your_turn');
  // the bouts: whoever has the floor speaks; Ann's second turn by microphone
  let annTurns = 0, micDone = false;
  const said = new Set();
  const done = await waitFor(async () => {
    const S = await state(), L = S.debate.live;
    if (S.debate.status !== 'live' || ['vote_after', 'call', 'judging', 'results'].includes(L?.step?.k)) return true;
    if (L?.step?.k !== 'bouts' || !L.turn || L.turn.said || L.turn.mode || Date.now() < L.turn.at) return false;
    const key = `${L.turn.side}:${L.turn.at}`; if (said.has(key)) return false; said.add(key);
    if (L.turn.side === 'pro') {
      assert.equal((await ann.post('/api/debate/say', { id, text: 'Not my turn.' })).json.code, 'not_your_turn', 'words out of turn are refused');
      const x = await owner.post('/api/debate/say', { id, text: 'Parks make people healthier.' }); assert.equal(x.status, 200, x.text);
    } else if (++annTurns === 2 && !micDone) {
      annWs.send({ t: 'dbmic', id, seq: 0, mime: 'audio/webm;codecs=opus', data: webm(2).toString('base64') });
      assert.ok(await waitFor(() => room.heard.some(m => m.t === 'dbm' && m.id === id && m.role === 'con'), 5000), 'the room hears her microphone');
      assert.ok(await waitFor(() => room.heard.some(m => m.t === 'dbc' && m.text === 'heard words from the floor'), 5000), 'and its caption');
      assert.equal((await ann.post('/api/debate/say', { id, text: 'typed too' })).json.code, 'mic', 'a microphone turn is spoken, not typed');
      assert.equal((await ann.post('/api/debate/yield', { id })).status, 200);
      micDone = true;
    } else { const x = await ann.post('/api/debate/say', { id, text: 'Parks cost money we lack.' }); assert.equal(x.status, 200, x.text); }
    return false;
  }, 120000);
  void done;
  // a microphone without the floor is refused (the debate may be on to its votes by now)
  outside.send({ t: 'dbmic', id, seq: 1, mime: 'audio/webm', data: webm(2).toString('base64') });
  assert.ok(await waitFor(async () => (await state()).debate.live?.votes === 'after' || (await state()).debate.status === 'done', 60000), 'the vote after opens');
  if ((await state()).debate.live?.votes === 'after') assert.equal((await carol.post('/api/debate/vote', { id, side: 'pro' })).status, 200);
  assert.ok(await waitFor(async () => (await state()).debate.status === 'done', 90000), 'it ends with a result');
  const S = await state();
  const lines = S.lines;
  assert.ok(lines.some(l => l.role === 'con' && l.source === 'mic' && /heard words/.test(l.text)), 'her microphone turn is in the transcript');
  assert.ok(lines.some(l => l.role === 'pro' && l.source === 'typed'));
  assert.ok(lines.filter(l => l.role === 'mod').length >= 4, 'the moderator spoke throughout');
  const R = S.debate.result;
  assert.equal(R.judges.length, 3); assert.equal(R.call.winner, 'pro');
  assert.equal(R.parts.audience.voters, 1); assert.equal(R.parts.judges.pro, 2);
  assert.equal(R.winner, 'pro');
  assert.ok(lines.at(-1).role === 'mod' && /the winner is/i.test(lines.at(-1).text), 'the result read out');
  assert.ok((await ann.get('/api/notifications')).json.notifications.some(n => n.kind === 'debate' && /won|tie/.test(n.title)), 'Ann is told the result');
  assert.ok(outside.heard.some(m => m.t === 'dbe' && m.code === 'not_your_turn') || !outside.heard.length, 'a microphone without the floor goes nowhere');
  for (const c of [room, annWs, outside]) c.ws.close();
});

// ------------------------------------------------------------------ a connected agent at the hall, and the city watching
const makeKeys = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64url'), sign: m => crypto.sign(null, Buffer.from(m), privateKey).toString('base64url') };
};
async function agentCall(token, method, p, body) {
  const h = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(new URL(p, s.url), { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, json, text };
}
/** Ann's connected agent (an outside AI on the Agent API) with a body in the city: its token. */
async function connectedAgent(name) {
  const made = await ann.post('/api/agent-slots', { name });
  assert.equal(made.status, 200, made.text);
  const slot = made.json.slot.id, k = makeKeys(), code = made.json.code;
  assert.equal((await ann.post('/api/agent-slots/update', { id: slot, appearInWorld: true, visibility: 'public', chatAudience: 'everyone' })).status, 200);
  assert.equal((await agentCall(null, 'POST', '/api/agent-api/enroll', { code, publicKey: k.pub, signature: k.sign(`v1|enrol|${code}|${k.pub}`) })).status, 200);
  assert.equal((await ann.post('/api/agent-slots/approve', { id: slot })).status, 200);
  const ts = Math.floor(Date.now() / 1000), nonce = crypto.randomBytes(12).toString('base64url');
  const ses = await agentCall(null, 'POST', '/api/agent-api/session', { slot, timestamp: ts, nonce, signature: k.sign(`v1|session|${slot}|${ts}|${nonce}`) });
  assert.equal(ses.status, 200, ses.text);
  return ses.json.token;
}
/** What every resident is doing now: [{ i, name, act }]. */
async function acts() {
  const n = (await owner.get('/api/people')).json.people.length, out = [];
  for (let i = 0; i < n; i += 25) {
    const part = await Promise.all([...Array(Math.min(25, n - i))].map((_, k) => owner.get(`/api/agent/${i + k}`)));
    for (const r of part) if (r.status === 200 && r.json?.act) out.push({ i: r.json.i, name: r.json.name, act: r.json.act, now: r.json.now });
  }
  return out;
}

test('a connected agent debates by its tools; the city comes to watch, and leaves when it ends; a lectern is its debater\'s', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  // (the installation's voice service gives the city's agents a voice: Settings → Voice)
  assert.equal((await owner.post('/api/settings', { values: { 'voice.speakConnection': String(voiceId) } })).status, 200);
  const b = B.idx, token = await connectedAgent('Juno');
  const act = body => agentCall(token, 'POST', '/api/agent-api/act', body);
  const inbox = async () => (await agentCall(token, 'GET', '/api/agent-api/inbox')).json;
  // its body comes into the city a moment after it connects
  assert.ok(await waitFor(async () => (await agentCall(token, 'GET', '/api/agent-api/world?brief=1')).status === 200, 20000), 'its body is in the city');
  // the tools: what is on, a booking's rules (an agent it doesn't know isn't challenged; at least five minutes ahead)
  let r = await act({ action: 'debate_list' });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.halls.includes(B.name) || r.json.halls.length, r.text);
  assert.equal((await act({ action: 'debate_book', motion: 'This house would ban homework', starts: new Date(Date.now() + 7200e3).toISOString(), opponent: 'Somebody Unknown' })).status, 404);
  assert.equal((await act({ action: 'debate_book', motion: 'This house would ban homework', starts: new Date(Date.now() + 60e3).toISOString() })).json.code, 'bad_time');
  r = await act({ action: 'debate_book', motion: 'This house would ban homework', format: 'freeform', side: 'con', starts: new Date(Date.now() + 7200e3).toISOString(), opponent: 'open' });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.debate.con, 'Juno'); assert.equal(r.json.debate.pro, 'open');
  assert.equal((await carol.post('/api/debate/cancel', { id: r.json.debate.id })).status, 403, 'not hers to call off');
  assert.equal((await act({ action: 'debate_cancel', debate: r.json.debate.id })).status, 200, 'its own booking: its to call off');
  assert.equal((await act({ action: 'debate_speak', debate: 'nosuchdebate', text: 'Hello' })).status, 404);
  // the administrator challenges it: the invitation in its inbox, accepted by its tool
  const juno = (await ann.get('/api/agents')).json.agents?.find(a => a.name === 'Juno');
  assert.ok(juno, 'Ann sees her agent');
  await owner.post('/api/clock', { rate: 20 });   // (the city's day goes by faster: its residents decide what to do more often)
  try {
    r = await book(owner, { b, motion: 'This house believes robots should vote', format: 'rapid', timing: { bank: 60, turnMax: 10, bouts: 4 }, starts: Date.now() + 2500, side: 'pro', opponent: { agent: juno.id } });
    assert.equal(r.status, 200, r.text);
    const id = r.json.debate.id;
    const note = await waitFor(async () => (await inbox()).debate?.find(n => n.kind === 'invited' && n.debate === id), 10000);
    assert.ok(note, 'the invitation is in its inbox');
    assert.equal((await act({ action: 'debate_accept', debate: id })).status, 200);
    assert.equal((await owner.post('/api/debate/checkin', { id })).status, 200);
    assert.equal((await act({ action: 'debate_checkin', debate: id })).status, 200);
    const state = async () => (await carol.get(`/api/debate/get?id=${id}`)).json;
    assert.ok(await waitFor(async () => (await state()).debate.status === 'live'), 'it starts');
    // the bouts: the agent answers its turn notices with its own words; the administrator types theirs
    const said = new Set();
    let agentSpoke = 0, atLectern = false;
    await waitFor(async () => {
      const S = await state(), L = S.debate.live;
      // (its body walks in from wherever it was: at its lectern while it is on)
      if (!atLectern && S.debate.status === 'live' && Number.isInteger(juno.i)) { const j = (await owner.get(`/api/agent/${juno.i}`)).json; atLectern = j?.act?.use === 'debater' && j.act.b === b; }
      if (S.debate.status !== 'live' || ['vote_after', 'call', 'judging', 'results'].includes(L?.step?.k)) return true;
      const notes = (await inbox()).debate || [];
      for (const n of notes) {
        if (n.kind !== 'turn' || n.debate !== id) continue;
        const x = await act({ action: 'debate_speak', debate: id, text: `Robots have no stake in the outcome, point ${agentSpoke + 1}.` });
        if (x.status === 200) agentSpoke++;
        else assert.match(x.json?.code || '', /not_your_turn|said/, x.text);
      }
      if (L?.step?.k !== 'bouts' || !L.turn || L.turn.said || Date.now() < L.turn.at) return false;
      const key = `${L.turn.side}:${L.turn.at}`; if (said.has(key)) return false;
      if (L.turn.side === 'pro') {
        said.add(key);
        assert.equal((await act({ action: 'debate_speak', debate: id, text: 'Out of turn.' })).json.code, 'not_your_turn', 'its words out of turn are refused');
        assert.equal((await owner.post('/api/debate/say', { id, text: 'Robots pay taxes too.' })).status, 200);
      }
      return false;
    }, 150000);
    assert.ok(agentSpoke >= 2, `it spoke its turns (${agentSpoke})`);
    assert.equal((await act({ action: 'debate_vote', debate: id, side: 'con' })).json.code, 'debater', 'a debater doesn\'t vote');
    // the city in its audience while it is on: residents on the benches; the agent's body at its lectern
    const seen = await acts(), bench = seen.filter(x => x.act.use === 'debate' && x.act.b === b), lectern = seen.filter(x => x.act.use === 'debater');
    assert.ok(lectern.every(x => x.name === 'Juno'), `a lectern is its debater's only (${lectern.map(x => x.name).join(', ')})`);
    t.diagnostic(`on the benches: ${bench.length}; at a lectern: ${lectern.map(x => x.name).join(', ') || 'none'}`);
    assert.ok(bench.length >= 1, 'residents came to watch it');
    assert.ok(atLectern || lectern.some(x => x.name === 'Juno' && x.act.b === b), 'its debater stands at its lectern while it is on');
    assert.ok(await waitFor(async () => (await state()).debate.status === 'done', 120000), 'it ends with a result');
    const S = await state();
    assert.ok(S.lines.some(l => l.role === 'con' && l.source === 'agent' && /Robots have no stake/.test(l.text)), 'its words are in the transcript, as its own');
    assert.ok(await waitFor(async () => (await inbox()).debate?.some(n => n.kind === 'result' && n.debate === id) || false, 10000), 'it is told the result');
    const mem = await act({ action: 'memories', about: 'robots' });
    assert.ok(JSON.stringify(mem.json).includes('Debated'), `it remembers the debate: ${mem.text.slice(0, 300)}`);
    // over: nobody is left on its benches or at its lecterns
    assert.ok(await waitFor(async () => !(await acts()).some(x => (x.act.use === 'debate' || x.act.use === 'debater') && x.act.b === b && (x.act.holdEnd || 0) > x.now), 20000), 'the hall empties');
  } finally { await owner.post('/api/clock', { rate: 1 }); }
});

test('two agents with brains of their own debate it through, the hall moderating: each turn its whole say, cut where a sentence ends, its clock from its first word', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  assert.equal((await owner.post('/api/settings', { values: { 'voice.speakConnection': String(voiceId) } })).status, 200);
  const made = [];
  for (const [name, role] of [['Vera', 'a futurist'], ['Otto', 'a sceptic']]) {
    const a = await owner.post('/api/agents', { name, emoji: '🤖', role });
    assert.equal(a.status, 200, a.text);
    assert.equal((await owner.post('/api/agents/update', { id: a.json.id, connectionId: brainId })).status, 200);
    made.push(a.json.id);
  }
  const r = await book(owner, { b: B.idx, motion: 'This house believes a long-winded speaker is a persuasive one', format: 'moderated', timing: { opening: 30, questions: 1, answer: 30, closing: 30 }, starts: Date.now() + 2500, side: 'pro', as: `agent:${made[0]}`, opponent: { agent: made[1] } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id, room = await socket(carol);
  t.after(async () => { room.ws.close(); if ((await state()).debate.status !== 'done') await owner.post('/api/debate/cancel', { id }); });
  assert.equal((await owner.post('/api/debate/accept', { id })).status, 200, 'its owner says yes for the other');
  room.send({ t: 'dbjoin', id });
  const state = async () => (await carol.get(`/api/debate/get?id=${id}`)).json;
  assert.ok(await waitFor(async () => (await state()).debate.status === 'live', 30000), 'both check in by themselves; it starts');
  { const g = (await owner.get(`/api/debate/get?id=${id}`)).json.debate; assert.equal(g.yours, 'pro', 'its owner is told whose side its agent argues'); assert.ok(!g.you, 'not a debater itself'); }
  assert.ok(await waitFor(async () => (await state()).debate.live?.votes === 'before', 30000), 'the vote opens');
  { const v = await owner.post('/api/debate/vote', { id, side: 'pro' }); assert.equal(v.status, 403); assert.equal(v.json.code, 'debater', 'an agent\'s owner doesn\'t vote in the debate it argues'); }
  const told = (await owner.get('/api/notifications')).json.notifications.filter(n => n.link?.debate === id && /starts soon/.test(n.title));
  assert.equal(told.length, 2, 'its owner is told each of its agents\' debate starts soon');
  assert.ok(told.every(n => /checks in by itself/.test(n.body)), `not asked to check in for an agent that does it by itself: ${told.map(n => n.body).join(' | ')}`);
  assert.ok(await waitFor(async () => (await state()).debate.status === 'done', 180000), 'it runs to its result');
  const S = await state(), said = S.lines.filter(l => l.source === 'agent');
  assert.equal(said.length, 6, `two openings, two answers, two closings (${S.lines.map(l => `${l.role}:${l.source}`).join(' ')})`);
  assert.ok(!S.lines.some(l => l.source === 'silent'), 'nobody ran out of time finding their words');
  for (const l of said) {
    assert.ok(l.text.length <= 30 * 15 && l.text.length > 30 * 15 * 0.8, `its whole say, within its 30 seconds: ${l.text.length} characters`);
    assert.match(l.text, /plainly\.$/, 'cut where a sentence ends');
  }
  // each turn's clock runs from its first word: as long as its words take to hear
  const heard = room.heard.filter(m => m.t === 'dbl' && m.line.source === 'agent');
  for (const m of heard) {
    const st = room.heard.find(x => x.t === 'dbs' && x.d?.live?.turn?.said && x.d.live.turn.at === m.line.at);
    assert.ok(st, 'its turn begins with its words');
    assert.ok(Math.abs(st.d.live.turn.end - st.d.live.turn.at - (m.line.secs + 0.4) * 1000) < 50, 'and ends once they have been heard');
  }
  assert.ok(S.debate.result?.winner, 'a result');
});

test('a debater concedes while it is on: the other side wins by concession, the moderator says so, nothing is said after it', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const r = await book(owner, { b: B.idx, motion: 'This house would end the debate early', format: 'moderated', timing: { opening: 30, questions: 1, answer: 30, closing: 30 }, starts: Date.now() + 1500, side: 'pro', opponent: { login: 'carol' } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id;
  t.after(async () => { const g = (await owner.get(`/api/debate/get?id=${id}`)).json.debate; if (g.status === 'booked' || g.status === 'live') await owner.post('/api/debate/cancel', { id }); });
  assert.equal((await carol.post('/api/debate/accept', { id })).status, 200);
  for (const c of [owner, carol]) assert.equal((await c.post('/api/debate/checkin', { id })).status, 200);
  const state = async () => (await carol.get(`/api/debate/get?id=${id}`)).json;
  assert.ok(await waitFor(async () => (await state()).debate.live?.step?.k === 'opening', 60000), 'it is under way');
  assert.equal((await dave.post('/api/debate/concede', { id })).json.code, 'not_yours', 'only a debater concedes');
  const c = await carol.post('/api/debate/concede', { id });
  assert.equal(c.status, 200, c.text); assert.equal(c.json.winner, 'pro');
  const S = await state();
  assert.equal(S.debate.status, 'done');
  assert.equal(S.debate.result.winner, 'pro'); assert.equal(S.debate.result.conceded, 'con', 'won by concession');
  const n = S.lines.findIndex(l => l.source === 'concede');
  assert.ok(n >= 0 && S.lines[n].role === 'con', 'her concession is in the transcript');
  assert.ok(S.lines.slice(n + 1).every(l => l.role === 'mod' && /concedes the debate/.test(l.text)), `only the moderator's word on it after: ${S.lines.slice(n + 1).map(l => l.text).join(' | ')}`);
  await wait(1500);
  assert.equal((await state()).lines.length, S.lines.length, 'nothing still on its way is said after it');
  assert.equal((await carol.post('/api/debate/concede', { id })).json.code, 'not_live');
  assert.ok((await owner.get('/api/notifications')).json.notifications.some(x => /conceded/.test(x.title)), 'its booker is told');
});

test('its doors open before it starts: the city comes in to take its seats; called off, the hall empties', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const b = B.idx, minutes = DEBATE.doorsMinutes;
  let r = await book(owner, { b, motion: 'This house would open the doors early', starts: Date.now() + (minutes + 3) * 60e3, side: 'pro', opponent: { login: 'carol' } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id, get = async () => (await owner.get(`/api/debate/get?id=${id}`)).json.debate;
  assert.ok(!(await get()).doors, `not yet: its doors open ${minutes} minutes before`);
  assert.equal((await owner.post('/api/debate/cancel', { id })).status, 200);
  r = await book(owner, { b, motion: 'This house would open the doors early', starts: Date.now() + (minutes - 2) * 60e3, side: 'pro', opponent: { login: 'carol' } });
  assert.equal(r.status, 200, r.text);
  const id2 = r.json.debate.id, get2 = async () => (await owner.get(`/api/debate/get?id=${id2}`)).json.debate;
  assert.ok(!(await waitFor(async () => (await get2()).doors, 1500)), 'an invitation not yet answered: the doors stay shut');
  assert.equal((await carol.post('/api/debate/accept', { id: id2 })).status, 200);
  assert.ok(await waitFor(async () => (await get2()).doors, 5000), 'both seats taken: its doors open');
  await owner.post('/api/clock', { rate: 20 });
  try {
    const came = await waitFor(async () => { const a = (await acts()).filter(x => x.act.use === 'debate' && x.act.b === b); return a.length >= 2 ? a : null; }, 60000, 2000);
    assert.ok(came, 'the city comes to take its seats before it starts');
    t.diagnostic(`on their way or seated before the start: ${came.length}`);
    assert.equal((await get2()).status, 'booked');
    assert.equal((await owner.post('/api/debate/cancel', { id: id2 })).status, 200);
    assert.ok(await waitFor(async () => !(await acts()).some(x => x.act.use === 'debate' && x.act.b === b && (x.act.holdEnd || 0) > x.now), 20000), 'called off: the hall empties');
  } finally { await owner.post('/api/clock', { rate: 1 }); }
});

test('its chamber in session is the house\'s: a player is stopped at the ropes, takes a seat at the reception and leaves through its entrance hall; an agent sent in is seated', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  assert.equal((await owner.post('/api/settings', { values: { 'voice.speakConnection': String(voiceId) } })).status, 200);
  // two agents of the owner's debate (the owner is no debater: it watches like anyone)
  let ags = (await owner.get('/api/agents')).json.agents;
  for (const [name, role] of [['Vera', 'a futurist'], ['Otto', 'a sceptic']]) if (!ags.some(a => a.name === name)) {
    const a = await owner.post('/api/agents', { name, emoji: '🤖', role }); assert.equal(a.status, 200, a.text);
    assert.equal((await owner.post('/api/agents/update', { id: a.json.id, connectionId: brainId })).status, 200);
  }
  ags = (await owner.get('/api/agents')).json.agents;
  const vera = ags.find(a => a.name === 'Vera'), otto = ags.find(a => a.name === 'Otto'), juno = ags.find(a => a.name !== 'Vera' && a.name !== 'Otto' && a.mine && Number.isInteger(a.i));
  const r = await book(owner, { b: B.idx, motion: 'This house would keep the floor clear', starts: Date.now() + (DEBATE.doorsMinutes - 3) * 60e3, side: 'pro', as: `agent:${vera.id}`, opponent: { agent: otto.id } });
  assert.equal(r.status, 200, r.text);
  const id = r.json.debate.id;
  t.after(async () => { await owner.post('/api/debate/cancel', { id }); });
  assert.equal((await owner.post('/api/debate/accept', { id })).status, 200);
  assert.ok(await waitFor(async () => ((await owner.get('/api/debate/index')).json.live || []).some(x => x.id === id && x.status === 'doors'), 10000), 'in session: its doors open (the city\'s index says so)');
  // the owner's player in its entrance hall
  const W = (await owner.get('/api/world')).json.world, H = W.buildings[B.idx], ib = interiorBounds(H), cx = H.door?.x || 0, ctx = B.idx * 64;
  const ws = new WebSocket(s.url.replace(/^http/, 'ws') + '/ws', { headers: { cookie: owner.cookie } }), msgs = [];
  ws.onmessage = e => { if (typeof e.data === 'string') msgs.push(JSON.parse(e.data)); };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
  t.after(() => { try { ws.close(); } catch { /* closed */ } });
  const send = o => ws.send(JSON.stringify(o));
  assert.ok(await waitFor(() => msgs.some(m => m.t === 'you'), 10000));
  send({ t: 'pobserve', on: false });
  const fs = toWorld(H, cx - 4.6, ib.z1 - 7.5);
  send({ t: 'pwarp', x: fs.x, z: fs.z, ctx }); await wait(400);
  let seq = 0;
  const move = (lx, lz, flags = 0) => { const w = toWorld(H, lx, lz); send({ t: 'pmove', x: w.x, y: 0.15, z: w.z, yaw: 0, ctx, clip: 1, flags, seq: (seq = (seq + 1) & 65535) }); };
  // down the way round the board, into the chamber: stopped at the ropes
  const [[rx0, rx1, rz]] = ropeLines(ib, cx), gx = (rx0 + rx1) / 2;
  msgs.length = 0;
  for (let z = ib.z1 - 7.5; z > rz - 1.6; z -= 0.5) { move(gx, z); await wait(110); }
  const corr = await waitFor(() => msgs.find(m => m.t === 'pcorr'), 3000);
  assert.ok(corr && corr.why === 'roped', `stopped at the ropes (${JSON.stringify(corr)})`);
  // the reception shows it to a seat: past the ropes to it, sat down there
  const seat = await owner.post('/api/debate/seat', { b: B.idx });
  assert.equal(seat.status, 200, seat.text);
  const it = W.levels[H.lv[0]].items.find(x => x.id === seat.json.item), sl = CATALOG[it.t].slots[seat.json.slot];
  assert.ok(pastRopes(ib, it.z), 'a seat in the house');
  const c = Math.cos(it.r || 0), sn = Math.sin(it.r || 0), sx = it.x + sl.x * c + sl.z * sn, sz = it.z - sl.x * sn + sl.z * c;
  msgs.length = 0;
  move(sx, sz, PF_USING); await wait(500);
  assert.ok(!msgs.some(m => m.t === 'pcorr'), 'seated in the house: allowed');
  assert.equal((await dave.post('/api/debate/seat', { b: B.idx })).json.code, 'not_here', 'a seat for someone in the hall');
  // standing up: back to its entrance hall, told so
  msgs.length = 0;
  assert.equal((await owner.post('/api/debate/unseat', { b: B.idx })).status, 200);
  const moved = await waitFor(() => msgs.find(m => m.t === 'pmoved'), 3000);
  assert.ok(moved && moved.ok && /leave the house/i.test(moved.text), `back to the entrance hall: ${JSON.stringify(moved)}`);
  assert.ok(!pastRopes(ib, foyerSpot(ib, cx).z), 'its entrance hall is this side of the ropes');
  // an agent sent to the hall: a seat in its audience, not a place to stand about in
  if (juno) {
    const g = await owner.post('/api/companions', { agent: juno.id, action: 'go', spot: { b: B.idx, f: 0 } });
    assert.equal(g.status, 200, g.text);
    assert.ok(await waitFor(async () => (await owner.get(`/api/agent/${juno.i}`)).json.act?.kind === 'debate', 15000), 'its owner sent it to the hall: it goes to watch');
  }
});

test('one name: a hall renamed (the module or its building) goes by the new name — its debates, the map, anyone sent there; one undo each', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const names = async () => { const W = (await owner.get('/api/world')).json.world, m = W.worldModules.find(x => x.kind === 'debate'); return [m.name, W.buildings[B.idx].name, W.buildings[B.idx].sign]; };
  const [was, , sign] = await names(), mod = (await owner.get('/api/world')).json.world.worldModules.find(x => x.kind === 'debate');
  assert.equal((await owner.post('/api/edit', { ops: [{ op: 'wmod.set', id: mod.id, name: 'Town Forum' }] })).status, 200);
  assert.deepEqual(await names(), ['Town Forum', 'Town Forum', sign], 'the module renamed: its building too (its sign, the hall\'s own lettering, kept)');
  const r = await book(owner, { b: B.idx, motion: 'This house would rename the town hall', starts: Date.now() + 600e3, side: 'pro', opponent: { login: 'carol' } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.debate.hall, 'Town Forum', 'its debates: in the hall by its new name');
  assert.equal((await owner.post('/api/debate/cancel', { id: r.json.debate.id })).status, 200);
  assert.equal((await owner.post('/api/edit', { ops: [{ op: 'bld.set', b: B.idx, name: 'Riverside Forum' }] })).status, 200);
  assert.deepEqual(await names(), ['Riverside Forum', 'Riverside Forum', sign], 'its building renamed: the module too (its name panel)');
  for (let i = 0; i < 2; i++) assert.equal((await owner.post('/api/undo', {})).status, 200);
  assert.deepEqual(await names(), [was, was, sign], 'each one undo: both back');
});

test('a hall closed (its building demolished: the whole module goes): what it had booked is called off; one undo brings the hall back', async t => {
  if (!B) return t.skip('no spot for a Debate Hall on this island');
  const r = await book(owner, { b: B.idx, motion: 'This house would build more libraries', starts: Date.now() + 120e3, side: 'pro', opponent: { login: 'carol' } });
  assert.equal(r.status, 200, r.text);
  let W = (await owner.get('/api/world')).json.world;
  const mod = W.worldModules.find(m => m.kind === 'debate'), own = w => (w.decorations || []).filter(d => d.mod === mod.id).map(d => d.t).sort();
  assert.deepEqual(own(W), ['bench', 'bench', 'bench', 'bench', 'fountain'], 'its benches and fountain: the parks\' own, the world\'s decorations');
  const id = r.json.debate.id, del = await owner.post('/api/edit', { ops: [{ op: 'bld.del', b: B.idx }] });
  assert.equal(del.status, 200, del.text);
  W = (await owner.get('/api/world')).json.world;
  assert.ok(!W.worldModules.some(m => m.kind === 'debate'), 'the module goes with its building');
  assert.equal(own(W).length, 0, 'and its benches and fountain');
  const d = await waitFor(async () => { const g = (await owner.get(`/api/debate/get?id=${id}`)).json.debate; return g?.status === 'cancelled' ? g : null; }, 10000);
  assert.ok(d, 'its booking is called off'); assert.match(d.why, /closed/);
  { const u = await owner.post('/api/undo', {}); assert.equal(u.status, 200, u.text); }
  W = (await owner.get('/api/world')).json.world;
  assert.ok(W.worldModules.some(m => m.kind === 'debate' && m.terminal === B.idx) && !W.buildings[B.idx].gone, 'one undo: the hall and its module back');
  assert.equal(own(W).length, 5, 'its benches and fountain too');
});
