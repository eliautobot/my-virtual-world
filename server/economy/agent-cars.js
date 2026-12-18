// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Connected agents and agents in an owner's chat use the same purchase
// path. No player account title or wallet can be substituted in a request.
import { subj } from './economy.js';
import { LedgerError } from './ledger.js';
import { openDealer } from '../../shared/showroom.js';
import { openStore, partList, partState, quotePart } from '../../shared/parts.js';
import { inventory, carSpec, storedBuild, stock } from '../../shared/garage.js';
import { VEHICLE_KINDS, utilityModel, coupeSize } from '../../shared/vehicle-specs.js';

export class AgentCars {
  constructor(e) {
    this.e = e;
    this.fitted = e.db
      .prepare(`SELECT p.version,p.build,p.parts FROM agent_cars AS c LEFT JOIN agent_car_parts AS p USING(world_id,agent,model)
    WHERE c.world_id=? AND c.agent=? AND c.model=?`);
    this.saveParts = e.db
      .prepare(`INSERT INTO agent_car_parts(world_id,agent,model,version,build,parts) VALUES(?,?,?,?,?,?)
    ON CONFLICT(world_id,agent,model) DO UPDATE SET version=excluded.version,build=excluded.build,parts=excluded.parts`);
    this.list = e.db.prepare('SELECT model, selected FROM agent_cars WHERE world_id=? AND agent=? ORDER BY rowid');
    this.current = e.db.prepare('SELECT model FROM agent_cars WHERE world_id=? AND agent=? AND selected=1');
    this.add = e.db.prepare('INSERT INTO agent_cars (world_id,agent,model,selected) VALUES (?,?,?,1)');
    this.clear = e.db.prepare('UPDATE agent_cars SET selected=0 WHERE world_id=? AND agent=? AND selected=1');
    this.set = e.db.prepare('UPDATE agent_cars SET selected=1 WHERE world_id=? AND agent=? AND model=?');
  }
  dealer(b) {
    const w = this.e.d.world();
    return w.worldModules?.find((m) => (b == null || m.terminal === b) && openDealer(w, m));
  }
  purchasing(id) {
    this.e.live();
    if (!Number.isSafeInteger(id) || !this.e.d.agents?.byId(id)?.enabled)
      throw new LedgerError('rights', 'An active agent is required for purchases.', 403);
  }
  menu(b) {
    const lot = this.dealer(b);
    if (!lot) return null;
    return {
      business: {
        id: 'showroom:' + lot.terminal,
        b: lot.terminal,
        f: 0,
        name: this.e.d.world().buildings[lot.terminal].name,
        kind: 'dealership',
      },
      items: inventory.map(({ model, name, price, priceBasis, priceModel }) => ({
        id: model, label: name, price, priceBasis, priceModel,
      })),
    };
  }
  view(id) {
    return { scale: 100, showroom: this.menu(), cars: this.list.all(this.e.w, id) };
  }
  // This left join also proves the title exists, including on the very first
  // purchase. A missing upgrade record means factory spec, not a free car.
  title(id, s) {
    const row = this.fitted.get(this.e.w, id, s.model);
    return (
      row && {
        model: s.model,
        version: row.version || 0,
        owned: row.parts ? JSON.parse(row.parts) : [],
        build: row.build ? storedBuild(JSON.parse(row.build)) : stock(s),
      }
    );
  }
  partsMenu(id, b, model) {
    const e = this.e,
      w = e.d.world();
    if (b == null) b = w.worldModules?.find((m) => m.kind === 'bodyshop' && openStore(w, m.terminal))?.terminal;
    if (!openStore(w, b)) return null;
    const s = carSpec(model ?? this.current.get(e.w, id)?.model);
    const title = s && this.title(id, s);
    const business = { id: 'parts:' + b, b, f: 0, kind: 'bodyshop', name: w.buildings[b].name };
    if (!title) return { business, items: [], message: 'Choose a car this agent owns.' };
    const items = partList(s).map((r) => {
      const q = partState(s, title, r);
      return {
        id: r.id,
        label: r.label,
        family: r.family,
        department: r.section,
        price: q.price,
        priceBasis: q.have ? 'Owned' : 'US reference',
        owned: q.have,
        fitted: q.fitted,
        canFit: q.canFit,
        description: r.description,
        stats: q.stats,
      };
    });
    return { business, scale: 100, model: s.model, name: s.name, version: title.version, build: title.build, items };
  }
  buyPart(id, payload, approved = false) {
    const e = this.e,
      { model, b, version, part, paint, total, install } = payload,
      s = carSpec(model);
    this.purchasing(id);
    if (!s || !openStore(e.d.world(), b)) throw new LedgerError('input', 'Choose a valid Body Shop and vehicle.', 400);
    const title = this.title(id, s);
    if (!title) throw new LedgerError('rights', 'This agent does not own that car.', 403);
    if (title.version !== version) throw new LedgerError('stale', 'Parts changed. Request a new quote.', 409);
    const q = quotePart(s, title, payload);
    if (!q || q.total !== total)
      throw new LedgerError('input', 'Invalid part, fitment or price. Request a new quote.', 400);
    const limits = e.parts.agents,
      request = { b, model, version, part, total, install, ...(part === 'paint' ? { paint } : {}) };
    try {
      limits.check(id, 'buy', total, { approved });
    } catch (err) {
      if (!(err instanceof LedgerError) || err.code !== 'approval_required') throw err;
      const matching = limits
        .ofAgent(id)
        .find(
          (x) =>
            x.action === 'carPart' &&
            x.status === 'pending' &&
            x.expires > e.now() &&
            JSON.stringify(x.payload) === JSON.stringify(request)
        );
      const req = matching
        ? { approval: matching.id, expires: matching.expires }
        : limits.ask(id, 'carPart', request, total, (install ? 'Install ' : 'Buy ') + q.label + ' for ' + s.name);
      return { ...req, status: 'approval_required' };
    }
    const actor = subj('agent', id);
    e.dbs.tx(() => {
      const ref = e.actorRef(actor);
      e.brake(ref);
      const current = this.title(id, s);
      if (current?.version !== version) throw new LedgerError('stale', 'Parts changed. Request a new quote.', 409);
      if (q.total)
        e.ledger.transfer(e.walletFor(actor).id, e.treasury().id, q.total, {
          actor: ref,
          kind: 'purchase',
          ref: 'city',
          day: e.econDay(),
          memo: 'Parts · ' + s.name + ' · ' + q.label,
        });
      this.saveParts.run(e.w, id, model, version + 1, JSON.stringify(q.build), JSON.stringify(q.owned));
    });
    return { status: 'done', model, part, installed: install, total, version: version + 1 };
  }
  use(id, model) {
    const e = this.e;
    e.live();
    if (!carSpec(model)) throw new LedgerError('input', 'Choose a listed car.', 400);
    e.dbs.tx(() => {
      this.clear.run(e.w, id);
      if (!this.set.run(e.w, id, model).changes) throw new LedgerError('rights', 'Not in your garage.', 403);
    });
    return this.view(id);
  }
  // Only consulted when planning a new private trip. An explicit taxi
  // order wins. No retroactive body change partway through an existing run.
  forPerson(i) {
    const e = this.e,
      p = e.d.people()[i];
    if (!p?.vip || p.retired || !p.agentId) return;
    const a = e.d.agents.byKey(p.agentId);
    if (!a?.enabled || e.d.agentBody(a.id) !== i) return;
    const s = carSpec(this.current.get(e.w, a.id)?.model);
    if (!s) return;
    const dim = s.truck ? utilityModel(s.slot) : s.k === 0 ? coupeSize(s.slot) : VEHICLE_KINDS[s.k];
    const t = this.title(a.id, s);
    return { model: s.model, L: dim.L, ...(t?.version && { build: t.build }) };
  }
  buy(id, payload, approved = false) {
    const e = this.e,
      s = carSpec(payload.model),
      b = payload.b;
    this.purchasing(id);
    if (!s || !(s.price > 0) || !Number.isSafeInteger(payload.total) || payload.total !== s.price || !Number.isSafeInteger(b) || !this.dealer(b))
      throw new LedgerError('input', 'Choose a valid car and quote from an open dealership.', 400);
    if (this.list.all(e.w, id).some((t) => t.model === s.model))
      throw new LedgerError('owned', 'This agent already owns this model.', 409);
    const limits = e.parts.agents;
    try {
      limits.check(id, 'buy', s.price, { approved });
    } catch (err) {
      if (!(err instanceof LedgerError) || err.code !== 'approval_required') throw err;
      const matching = limits
        .ofAgent(id)
        .find(
          (x) => x.action === 'buyCar' && x.status === 'pending' && x.expires > e.now() &&
            x.payload.model === s.model && x.payload.b === b && x.payload.total === s.price
        );
      const req = matching
        ? { approval: matching.id, expires: matching.expires }
        : limits.ask(
            id,
            'buyCar',
            { b, model: s.model, total: s.price },
            s.price,
            'Buy ' + s.name + ' at the dealership'
          );
      return { ...req, status: 'approval_required' };
    }
    const actor = subj('agent', id);
    e.dbs.tx(() => {
      const ref = e.actorRef(actor);
      e.brake(ref);
      if (this.fitted.get(e.w, id, s.model))
        throw new LedgerError('owned', 'This agent already owns this model.', 409);
      e.ledger.transfer(e.walletFor(actor).id, e.treasury().id, s.price, {
        actor: ref,
        kind: 'purchase',
        ref: 'city',
        day: e.econDay(),
        memo: 'Dealership · ' + s.name,
      });
      this.clear.run(e.w, id);
      this.add.run(e.w, id, s.model);
    });
    return { status: 'done', model: s.model, selected: true, total: s.price };
  }
}
