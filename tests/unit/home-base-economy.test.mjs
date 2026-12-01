// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base and the economy (server/economy/households.js keptSeat, keptRent; 2026-11-30, the product owner): an agent
// kept at its Home Base is paid for its hours at a desk there at the usual wage — work sold outside the city, as a remote
// worker's is — when no business there employs it, at most a shift a day; the same desk without Home Base pays nothing
// unless its owner sets a rate (as before). Its rent there is the building's Home Base rent: none unless its owner sets
// one, and what it can't pay is let go — no debt — its owner told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';
import { subj } from '../../server/economy/economy.js';

const OWNER = 10, AGENT = 1, KEY = 'hb-econ-agent';

function model(seed) {
  const agents = new Map([[AGENT, { id: AGENT, key: KEY, name: 'Ada', ownerId: OWNER, enabled: true }]]);
  const m = economyModel({ population: 260, seed, agents: { byId: id => agents.get(Number(id)) || null, byKey: k => [...agents.values()].find(a => a.key === k) || null, enabled: () => [...agents.values()] } });
  m.account(OWNER, 'member');
  m.econ.parts.businesses.sync();
  return m;
}
/** A resident with a home in an apartment building with no company, made agent AGENT's body, with a desk job there. */
function agentAtHome(m) {
  const bz = m.econ.parts.businesses, W = m.world;
  const p = m.people.find(x => x && !x.retired && x.home && W.buildings[x.home.b]?.type === 'apartment' && !bz.companyOf(x.home.b));
  assert.ok(p, 'a resident living in an apartment building');
  const B = W.buildings[p.home.b], lv = B.lv[p.home.f], item = W.levels[lv].items.find(it => it.id === p.home.bed[0]);
  p.vip = 1; p.agentId = KEY; p.role = 'Analyst';
  p.job = { kind: 'vip', b: p.home.b, f: p.home.f, id: item.id, k: 0, start: 9, end: 17, days: 127, title: 'Analyst at home', pin: 1 };
  return p;
}
const part = (plan, wid, label) => plan.wallets.get(wid)?.parts.get(label) || 0;

test('pay: desk hours at its Home Base are paid the usual wage from outside the city, a shift a day at most; without it, nothing', () => {
  const m = model('hb-pay');
  try {
    const e = m.econ, H = e.parts.households, p = agentAtHome(m);
    const w = e.walletFor(subj('agent', String(AGENT)), 'main').id, fx = e.faucet('exports').id, wage = e.policy().wages.office;
    m.live();
    let plan = H.plan(m.day);
    assert.equal(part(plan, w, 'wages'), 0, 'not kept: a desk in its own building with no business pays nothing (its owner set no rate)');
    p.keep = { b: p.home.b, f: -1, mode: 'always' };
    plan = H.plan(m.day);
    const paid = part(plan, w, 'wages');
    assert.ok(paid > 0, 'kept: paid for its desk hours');
    assert.ok(paid <= Math.ceil(8.5 * wage), `at most a shift (8 h + 0.5) at the usual wage: ${paid} ≤ ${8.5 * wage}`);
    assert.ok(paid >= Math.floor(8 * 0.85 * wage), `and about its hours: ${paid}`);
    assert.equal(part(plan, fx, 'wages'), -paid, 'paid by the exports (work sold outside the city)');
    // its owner's own rate for that desk stands (here: nothing at all)
    m.world.postPay = { [`${p.job.b}:${p.job.f}:${p.job.id}:${p.job.k}`]: 0 };
    plan = H.plan(m.day);
    assert.equal(part(plan, w, 'wages'), 0, 'an owner-set rate (0) is its owner\'s choice');
    delete m.world.postPay;
    // a desk outside its Home Base is not paid this way
    p.keep = { b: p.home.b === 0 ? 1 : 0, f: -1, mode: 'always' };
    plan = H.plan(m.day);
    assert.equal(part(plan, w, 'wages'), 0, 'its desk elsewhere: as before');
  } finally { m.close(); }
});

test('rent: free at its Home Base unless its owner sets one; short, let go (no debt) and reported', () => {
  const m = model('hb-rent');
  try {
    const e = m.econ, H = e.parts.households, p = agentAtHome(m), W = m.world;
    const w = e.walletFor(subj('agent', String(AGENT)), 'main').id, ow = e.walletFor(subj('account', String(OWNER)), 'main').id;
    W.flats = { ...(W.flats || {}), [`${p.home.b}:${p.home.f}:${p.home.u}`]: { deal: 'sold', owner: { kind: 'account', id: String(OWNER) }, tenants: [], visitors: [] } };
    m.live();
    let plan = H.plan(m.day);
    assert.ok(part(plan, w, 'rent') < 0, 'not kept: it pays its flat\'s rent to its owner, as before');
    p.keep = { b: p.home.b, f: -1, mode: 'always' };
    plan = H.plan(m.day);
    assert.equal(part(plan, w, 'rent'), 0, 'kept: free (Easy, no rent set)');
    W.homeBase = { [p.home.b]: { rent: 300 } };
    plan = H.plan(m.day);
    assert.equal(part(plan, w, 'rent'), -1000, '300 VC a month: 10 VC a day');
    assert.equal(part(plan, ow, 'rent'), 1000, 'to its owner');
    // its wallet empty and no pay today: let go, no debt, reported
    p.job = { kind: 'free', title: 'Analyst', seek: 1, prev: 'vip' };
    const bal = e.ledger.wallet(w).balance;
    if (bal > 0) e.ledger.transfer(w, e.sink('imports').id, bal, { actor: 'system:test', force: true, kind: 'test', memo: 'empty' });
    plan = H.plan(m.day);
    assert.ok(!plan.debts.some(d => d.debtor === w && d.kind === 'rent'), 'no rent debt');
    assert.equal(plan.homeBaseShort.length, 1);
    assert.equal(plan.homeBaseShort[0].p, p);
    assert.ok(plan.homeBaseShort[0].short > 0 && plan.homeBaseShort[0].short <= 1000);
    // settled: its owner is told
    const told = [];
    e.d.homeBaseShort = list => told.push(...list);
    m.step();
    assert.equal(told.length, 1, 'the settlement hands the shortfall on (server/home-base/ tells its owner)');
  } finally { m.close(); }
});
