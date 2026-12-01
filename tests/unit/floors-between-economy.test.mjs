// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A venue's business follows its floor when floors are added or taken out between others (server/economy/businesses.js
// moveFloors, called by server/world/edit.js through app.onFloorsMoved): the same business — its wallet, settings and
// reviews — at its floor's new number, kept in the database; the floor below untouched; the one that went, left to close
// at the next sync as ever; and once the world's floors match, the sync keeps it open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';

test('a venue\'s business moves with its floor and stays open', () => {
  const m = economyModel({ population: 300, seed: 'floors-between' });
  try {
    const bz = m.econ.parts.businesses, W = m.world;
    bz.sync();
    const biz = bz.open().find(x => x.f >= 1 && W.buildings[x.b]?.floors >= 3);
    assert.ok(biz, 'a venue above the street floor');
    const B = W.buildings[biz.b], f = biz.f, id = biz.id, n = B.floors;
    // a floor in below it: its floor moves up one (the world's floors move as edit.js bld.floorAdd moves them)
    const map = Array.from({ length: n }, (_, k) => (k < f ? k : k + 1));
    const others = bz.open().filter(x => x.b === B.idx && x.f >= f).length;
    assert.equal(bz.moveFloors([{ b: B.idx, map }]), others, 'every venue from that floor up moves');
    assert.equal(bz.at(B.idx, f + 1)?.id, id, 'at its floor\'s new number');
    assert.equal(bz.at(B.idx, f), null, 'nothing left on the old number');
    bz.load();
    assert.equal(bz.at(B.idx, f + 1)?.id, id, 'kept in the database');
    B.lv.splice(f, 0, B.lv[0]); B.floors = n + 1;   // (the world: a floor added there, as bld.floorAdd adds it; the lobby's layout is no venue)
    const r = bz.sync();
    assert.equal(bz.get(id).status, 'open', `still open after the sync (${JSON.stringify(r)})`);
    assert.equal(bz.at(B.idx, f + 1)?.id, id);
    // a floor that goes: its business is left to close (map -1)
    assert.equal(bz.moveFloors([{ b: B.idx, map: Array.from({ length: n + 1 }, (_, k) => (k === f + 1 ? -1 : k)) }]), 0);
    assert.equal(bz.at(B.idx, f + 1)?.id, id, 'not moved: the next sync closes it with its floor');
  } finally { m.close(); }
});
