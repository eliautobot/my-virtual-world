// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Whose an agent is, for what acts for its owner (server/agents.js ownerAccount): an agent made in or connected through an
// account (a connection of the account's own scope — OpenClaw, Hermes, an Agent API bot like a Grok one) is that
// account's; one of no account's (ownerId null: connected for the whole installation by an administrator) is the world
// owner's, as isOwner has it. Home Base's regular check (server/home-base/home-base.js check): a keep its owner can still
// give stays; the posts' check (server/agent-posts/posts.js check): a post its owner no longer holds the place of ends,
// its owner told — the installation's agents' too. 2026-12-01, the
// product owner: "the keep at building isnt working ... after a few minutes it reverted back to in openworld" — the check
// read "no owner" as "not its owner any more" and let every one of the world owner's agents out two minutes after.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HomeBase } from '../../server/home-base/home-base.js';
import { Posts } from '../../server/agent-posts/posts.js';
import { Agents } from '../../server/agents.js';

/** A Home Base over a world of one building on a lot account 1 (the world owner) holds, and agents a (bodies 0..). */
function setup(agentList, { holder = '1' } = {}) {
  const people = agentList.map(() => ({ keep: { b: 0, f: -1, mode: 'always', since: 1 } }));
  const world = { buildings: [{ idx: 0, name: 'HQ', floors: 3, lot: 'L1' }] };
  const notes = [], saved = [];
  const H = new HomeBase({
    sim: () => ({ people }), world: () => world,
    agents: { list: () => agentList, resolver: { resolveBody: ref => ref } },
    posts: { actorFor: P => ({ owner: P.role === 'owner', subject: { kind: 'account', id: String(P.account.id) } }), holds: (actor, B) => B.lot === 'L1' && actor.subject.id === holder },
    rights: { active: true }, save: m => saved.push(m), roleOf: id => (id === 1 ? 'owner' : id === 2 ? 'member' : null),
    notify: (id, m) => notes.push([id, m.text]), worldOwner: () => 1,
  });
  return { H, people, notes, saved };
}

test('the world owner\'s agents (no account of their own) stay kept; its own agents too; another account\'s, let out', () => {
  const list = [{ id: 1, name: 'Nova', ownerId: null, enabled: true, bodyRef: 0 }, { id: 2, name: 'Orin', ownerId: 1, enabled: true, bodyRef: 1 },
    { id: 3, name: 'Rex', ownerId: 2, enabled: true, bodyRef: 2 }];
  const { H, people, notes } = setup(list);
  H.check();
  assert.ok(people[0].keep, 'Nova (the world owner\'s, no account of its own): still kept');
  assert.ok(people[1].keep, 'Orin (the owner\'s own): still kept');
  assert.equal(people[2].keep, undefined, 'Rex (an account that doesn\'t hold the building): let out');
  assert.deepEqual(notes.map(n => n[0]), [2], 'only Rex\'s owner told');
  assert.equal(H.ownerOf(list[0]), 1, 'an agent of no account\'s: the world owner\'s');
});

test('the building sold: the world owner\'s agents are let out and the world owner is told', () => {
  const list = [{ id: 1, name: 'Nova', ownerId: null, enabled: true, bodyRef: 0 }];
  const { H, people, notes } = setup(list, { holder: '9' });
  H.check();
  assert.equal(people[0].keep, undefined);
  assert.equal(notes.length, 1); assert.equal(notes[0][0], 1, 'told: the world owner');
  assert.match(notes[0][1], /no longer hold/);
});

test('ownerAccount: an account\'s agent is that account\'s; one of no account\'s is the world owner\'s', () => {
  const ownerAccount = Agents.prototype.ownerAccount;
  const store = { worldOwner: () => 1 };
  assert.equal(ownerAccount.call(store, { ownerId: 3 }), 3, 'connected through account 3 (its own OpenClaw, Hermes, a Grok bot): account 3\'s');
  assert.equal(ownerAccount.call(store, { ownerId: null }), 1, 'connected for the whole installation: the world owner\'s');
  assert.equal(ownerAccount.call({ worldOwner: () => null }, { ownerId: null }), null, 'no world owner (yet): nobody\'s');
  assert.equal(ownerAccount.call(store, null), null);
});

test('posts: an installation agent\'s post ends when the world owner no longer holds the place, the world owner told', () => {
  const list = [{ id: 1, name: 'Nova', ownerId: null, enabled: true, bodyRef: 0 }, { id: 2, name: 'Orin', ownerId: 1, enabled: true, bodyRef: 1 }];
  const people = [{ post: { b: 0, f: 1, id: 5, k: 0 }, job: {} }, { post: { b: 0, f: 1, id: 6, k: 0 }, job: {} }];
  const notes = [];
  let held = true;
  const sim = { people, setPost: (i, v) => { if (v === null) delete people[i].post; }, setJob: () => {}, postJob: (p, post) => ({ kind: 'post', b: post.b, f: post.f, id: post.id, k: post.k, title: 't' }), brain: { placeName: () => 'HQ, floor 2' } };
  const P = new Posts({ sim: () => sim, world: () => ({ buildings: [{ idx: 0, name: 'HQ', floors: 3 }] }), agents: { list: () => list, resolver: { resolveBody: r => r }, ownerAccount: a => a.ownerId ?? 1 },
    perms: {}, property: {}, rights: { active: true }, roleOf: id => (id === 1 ? 'owner' : null), save: () => {}, notify: (id, m) => notes.push([id, m.text]) });
  P.mayPost = () => held;
  P.check();
  assert.ok(people[0].post && people[1].post, 'the world owner holds the place: both stay on post');
  held = false;
  P.check();
  assert.ok(!people[0].post && !people[1].post, 'no longer held: both posts end');
  assert.deepEqual(notes.map(n => n[0]), [1, 1], 'the world owner told for both (Nova, of no account\'s own, too)');
});
