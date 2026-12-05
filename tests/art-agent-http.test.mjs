// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An agent's art (docs/features/art.md, server/agent-world.js art_*): a connected agent adds works of its own (base64, or a
// one-time link it sends the bytes to; an address on the public internet only), sees where it may hang them — its owner's
// own property, nobody else's — hangs one, plans a show, reads what hangs where it is; its owner manages its works too;
// nobody else does. The MCP arguments' maps are checked at the door.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { ROOT, startServer, ownerSession, userSession, tempDir } from './helpers/server.mjs';
import { png } from './helpers/png.mjs';
import { checkArgs } from '../server/connector/tools.js';
import { BODY_TOOLS } from '../server/connector/body-tools.js';

let s, owner, ann, bob, token, annB, bobB;
const F = 1;
const makeAgent = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12).toString('base64url');
  return { pub, sign: m => crypto.sign(null, Buffer.from(m), privateKey).toString('base64url') };
};
async function agent(method, p, body, { bearer = token } = {}) {
  const h = { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(new URL(p, s.url), { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, json, text };
}
const act = body => agent('POST', '/api/agent-api/act', body);

before(async () => {
  const dir = tempDir('mvw-art-agent-');
  const first = await startServer({ data: dir, population: 120 }); await first.stop();
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '5', '--nz', '4'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  s = await startServer({ data: dir, population: 120 });
  owner = await ownerSession(s);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob' });
  // each gets an office tower; a floor of each laid out as a gallery
  const world = (await owner.get('/api/world')).json.world, lots = (await owner.get('/api/property/lots')).json.lots;
  const towers = lots.filter(l => l.holder?.kind === 'municipality' && l.buildings.length && world.buildings[l.buildings[0]].type === 'office' && world.buildings[l.buildings[0]].floors >= 2);
  annB = towers[0].buildings[0]; bobB = towers[1].buildings[0];
  for (const [l, who, c] of [[towers[0], 'ann', () => ann], [towers[1], 'bob', () => bob]]) {
    assert.equal((await owner.post('/api/property/transfer', { id: l.id, login: who, reason: 'A test of agents\' art' })).status, 200);
    const r = await c().post('/api/edit', { ops: [{ op: 'lvl.theme', b: l.buildings[0], f: F, theme: 'gallery' }] });
    assert.equal(r.json?.ok, true, r.text);
  }
  // Ann's connected agent, Juno
  const made = await ann.post('/api/agent-slots', { name: 'Juno' });
  assert.equal(made.status, 200, made.text);
  const slot = made.json.slot.id, a = makeAgent(), code = made.json.code;
  assert.equal((await ann.post('/api/agent-slots/update', { id: slot, appearInWorld: true, visibility: 'public', chatAudience: 'everyone' })).status, 200);
  assert.equal((await agent('POST', '/api/agent-api/enroll', { code, publicKey: a.pub, signature: a.sign(`v1|enrol|${code}|${a.pub}`) }, { bearer: null })).status, 200);
  assert.equal((await ann.post('/api/agent-slots/approve', { id: slot })).status, 200);
  const ts = Math.floor(Date.now() / 1000), nonce = crypto.randomBytes(12).toString('base64url');
  const ses = await agent('POST', '/api/agent-api/session', { slot, timestamp: ts, nonce, signature: a.sign(`v1|session|${slot}|${ts}|${nonce}`) }, { bearer: null });
  assert.equal(ses.status, 200, ses.text);
  token = ses.json.token;
});
after(async () => { await s?.stop(); });

test('an agent\'s works: base64 or a one-time link, only public https addresses, its own', async () => {
  assert.deepEqual((await act({ action: 'art_works' })).json.works, []);
  let r = await act({ action: 'art_upload', data: png(300, 400, [30, 120, 200]).toString('base64'), title: 'Blue Hour', medium: 'Generated', note: 'Made at dawn' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.work.size, '300 × 400 px'); assert.equal(r.json.work.shape, 'portrait');
  assert.equal((await act({ action: 'art_upload', data: 'not base64 !!' })).status, 400);
  assert.equal((await act({ action: 'art_upload', data: Buffer.from('<html>hello</html>'.repeat(4)).toString('base64') })).status, 429, 'too soon after the last (the pause comes before the bytes are read)');
  // addresses that aren't a picture on the public internet are refused before anything is fetched
  for (const url of ['http://example.com/a.png', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://[::1]/a.png', 'https://169.254.169.254/latest/meta-data', 'https://10.1.2.3/x.png', 'https://user:pw@example.com/a.png', 'https://example.com:8443/a.png', 'https://printer.local/a.png', 'file:///etc/passwd'])
    assert.equal((r = await act({ action: 'art_upload', url })).json?.code, 'bad_url', `${url}: ${r.text}`);
  // a one-time link: the bytes go straight there
  r = await act({ action: 'art_upload', title: 'Big One', medium: 'Digital' });
  assert.equal(r.status, 200); assert.match(r.json.upload.path, /^\/api\/art\/drop\//);
  const up = await fetch(new URL(r.json.upload.path, s.url), { method: 'POST', headers: { 'content-type': 'image/png' }, body: png(1200, 800, [200, 60, 60]) });
  const uj = await up.json();
  assert.equal(up.status, 200); assert.equal(uj.work.artist, 'Juno'); assert.equal(uj.work.by.kind, 'agent');
  const works = (await act({ action: 'art_works' })).json.works;
  assert.deepEqual(works.map(w => w.title).sort(), ['Big One', 'Blue Hour']);
  // its owner sees and manages them; nobody else does
  const mine = (await ann.get('/api/art/works')).json;
  assert.ok(mine.agents.some(x => x.name === 'Juno'));
  assert.equal(mine.works.filter(w => w.owner.startsWith('agent:')).length, 2);
  assert.equal((await bob.post('/api/art/work', { id: works[0].id, title: 'Mine' })).status, 403);
  assert.equal((await ann.post('/api/art/work', { id: works[0].id, medium: 'Generated, then painted over' })).status, 200);
  r = await act({ action: 'art_edit', work: works[0].id, note: 'Revised' });
  assert.equal(r.status, 200); assert.equal(r.json.work.note, 'Revised');
});

test('where an agent hangs: its owner\'s own property only; a show; what hangs where it is', async () => {
  const places = (await act({ action: 'art_places' })).json.places;
  assert.ok(places.some(p => p.b === annB && p.f === F && p.gallery), 'Ann\'s gallery floor');
  assert.ok(!places.some(p => p.b === bobB), 'never Bob\'s');
  const fr = (await act({ action: 'art_frames', b: annB, f: F })).json;
  assert.equal(fr.mayHang, true); assert.ok(fr.frames.length >= 6); assert.match(fr.frames[0].frame, /^room for \d\.\d\d × \d\.\d\d m/);
  const works = (await act({ action: 'art_works' })).json.works, w = works.find(x => x.title === 'Blue Hour');
  let r = await act({ action: 'art_hang', b: annB, f: F, frame: fr.frames[0].id, work: w.id });
  assert.equal(r.status, 200, r.text); assert.match(r.json.fit, /the frame takes the work's shape/);
  assert.equal((await act({ action: 'art_frames', b: annB, f: F })).json.frames[0].shows.title, 'Blue Hour');
  const bf = (await bob.get('/api/world')).json.world, bobFrame = bf.levels[bf.buildings[bobB].lv[F]].items.find(it => it.t === 'art_frame');
  assert.equal((await act({ action: 'art_hang', b: bobB, f: F, frame: bobFrame.id, work: w.id })).status, 403, 'not on Bob\'s floor');
  assert.equal((await act({ action: 'art_frames', b: bobB, f: F })).json.mayHang, false);
  // Ann's own work isn't the agent's to hang; Ann may hang her agent's
  const annWork = (await ann.request('POST', '/api/art/works?title=Anns', png(200, 200), { 'content-type': 'image/png' })).json.work;
  assert.equal((await act({ action: 'art_hang', b: annB, f: F, frame: fr.frames[1].id, work: annWork.id })).status, 403);
  assert.equal((await ann.post('/api/art/hang', { b: annB, f: F, id: fr.frames[1].id, work: works.find(x => x.title === 'Big One').id })).status, 200, 'Ann hangs Juno\'s work');
  // a show, by ISO times
  const opens = new Date(Date.now() + 3600e3).toISOString(), closes = new Date(Date.now() + 3 * 86400e3).toISOString();
  r = await act({ action: 'art_show_plan', b: annB, f: F, title: 'Juno: Mornings', about: 'Three dawns', opens, closes, hang: { [fr.frames[2].id]: w.id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.show.status, 'upcoming'); assert.equal(r.json.show.yours, true);
  const id = r.json.show.id;
  assert.equal((await act({ action: 'art_show_plan', b: annB, f: F, title: 'x', opens: 'next tuesday', closes })).json.code, 'bad_opens');
  assert.equal((await act({ action: 'art_show_plan', b: bobB, f: F, title: 'x', opens, closes })).status, 403);
  assert.ok((await act({ action: 'art_shows' })).json.shows.some(x => x.id === id && x.yours));
  assert.ok((await bob.get('/api/art/shows')).json.shows.some(x => x.id === id && x.host === 'Juno'), 'the city sees it coming');
  assert.equal((await bob.post('/api/art/show/cancel', { id })).status, 403);
  r = await act({ action: 'art_show_edit', show: id, frames: { [fr.frames[3].id]: works.find(x => x.title === 'Big One').id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.show.works, 2);
  assert.equal((await ann.post('/api/art/show', { id, title: 'Renamed by her owner' })).status, 403, 'only whoever booked it (Juno) changes it — not its owner');
  assert.equal((await act({ action: 'art_show_cancel', show: id })).json.show.status, 'cancelled');
  // by the wall: the floor's walls, free or taken then; two shows side by side
  r = await act({ action: 'art_walls', b: annB, f: F, opens, closes });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.walls.length >= 2 && r.json.walls.every(x => x.free), r.text);
  const [W1, W2] = r.json.walls;
  r = await act({ action: 'art_show_plan', b: annB, f: F, title: 'Juno: Left Wall', opens, closes, walls: [W1.wall], hang: { [W1.frames[0]]: w.id } });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.show.walls, [W1.wall]);
  const left = r.json.show.id;
  assert.equal((await act({ action: 'art_show_plan', b: annB, f: F, title: 'Juno: Again', opens, closes, walls: [W1.wall] })).json.code, 'clash');
  r = await act({ action: 'art_show_plan', b: annB, f: F, title: 'Juno: Right Wall', opens, closes, walls: [W2.wall] });
  assert.equal(r.status, 200, r.text);
  assert.equal((await act({ action: 'art_show_edit', show: left, frames: { [W2.frames[0]]: w.id } })).json.code, 'not_your_wall');
  r = await act({ action: 'art_walls', b: annB, f: F, opens, closes });
  assert.match(r.json.walls[0].taken, /Left Wall.*yours/); assert.match(r.json.walls[1].taken, /Right Wall/);
  // what hangs where its body is (outdoors, or a floor: either way a plain answer)
  r = await act({ action: 'art_look' });
  assert.ok([200, 409].includes(r.status), r.text);
  if (r.status === 200) assert.ok(Array.isArray(r.json.works));
  assert.equal((await act({ action: 'art_bogus' })).status, 400);
});

test('the MCP art tool\'s maps are checked at the door', () => {
  const T = BODY_TOOLS.find(t => t.name === 'art');
  assert.ok(T, 'an art tool');
  assert.equal(checkArgs(T.inputSchema, { action: 'art_show_plan', hang: { 12: 'abc' } }), null);
  assert.match(checkArgs(T.inputSchema, { action: 'art_show_plan', hang: [1, 2] }), /an object/);
  assert.match(checkArgs(T.inputSchema, { action: 'art_show_plan', hang: { 12: 5 } }), /hang\.12/);
  assert.match(checkArgs(T.inputSchema, { action: 'art_show_plan', hang: { 12: 'x'.repeat(40) } }), /up to 16/);
  assert.equal(checkArgs(T.inputSchema, { action: 'art_show_edit', frames: { 12: null } }), null);
  assert.match(checkArgs(T.inputSchema, { action: 'art_show_plan', hang: Object.fromEntries(Array.from({ length: 201 }, (_, k) => [k, 'a'])) }), /at most 200/);
  assert.match(checkArgs(T.inputSchema, { action: 'art_steal' }), /one of/);
});
