// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { carSpec, storedBuild, stock, order, onLot, PERSONAL_BASE } from '../../shared/garage.js';
import { vehicleEnvelopeDistance, VEHICLE_ENTRY_RANGE } from '../../shared/vehicle-specs.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { toWorldAt } from '../../shared/airport-layout.js';
import { subj } from '../economy/economy.js';
import { LedgerError } from '../economy/ledger.js';
import { handOverSites, dealerStock, openDealer } from '../../shared/showroom.js';
import { openStore, quotePart } from '../../shared/parts.js';
import { serviceBay, finishFields } from '../../shared/workshop.js';
import * as taxi from './robotaxi.js';

const reject = (msg, status = 409) => {
  throw new LedgerError('garage', msg, status);
};
const standing = (p) => p && !(p.flags & (PF_OBSERVING | PF_USING)) && !p.vehicleId && !p.boatId && !p.aircraftId;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const unpack = (row) => ({
  model: row.model,
  version: row.version,
  build: storedBuild(JSON.parse(row.build)),
  owned: JSON.parse(row.parts),
});

// A title survives despawn, server shutdown, map edits and garage moves. Only
// one delivery per account exists in the live world; no copies in vehicle saves.
export class Garage {
  constructor(v, econ) {
    this.v = v;
    this.e = econ;
    this.next = PERSONAL_BASE;
    this.out = new Map();
    this.stockCars = new Map();
    this.revision = 1;
    this.list = econ.db.prepare('SELECT * FROM garage WHERE world_id=? AND account=? ORDER BY rowid');
    this.read = econ.db.prepare('SELECT * FROM garage WHERE world_id=? AND account=? AND model=?');
    this.write = econ.db.prepare(`INSERT INTO garage(world_id,account,model,version,build,parts) VALUES(?,?,?,?,?,?)
   ON CONFLICT(world_id,account,model) DO UPDATE SET version=excluded.version,build=excluded.build,parts=excluded.parts`);
  }
  view(id) {
    const e = this.e,
      live = e.enabled(),
      c = this.out.get(id);
    return {
      cars: this.list.all(e.w, id).map(unpack),
      delivered: c?.model,
      enabled: live && !e.paused(),
      balance: live ? e.ledger.available(e.walletFor(subj('account', id)).id) : 0,
    };
  }
  // Only the driver of their own delivered vehicle can work from the seat.
  // Always look up the vehicle on the server, including for zero-price changes.
  driveIn(id, vehicleId, model) {
    const v = this.v,
      p = v.players.byId.get(id),
      c = this.out.get(id);
    if (
      !c ||
      c.personal !== id ||
      c.driver !== id ||
      c.model !== model ||
      c.id !== vehicleId ||
      v.all.get(vehicleId) !== c ||
      p?.vehicleId !== vehicleId ||
      p.ctx !== -1 ||
      p.flags & (PF_OBSERVING | PF_USING) ||
      !c.owner ||
      c.owner.pid !== id ||
      !v.players.canPlay(c.owner)
    )
      reject('Only the owner driving this car can use the service bay.', 403);
    const bay = serviceBay(v.world, c, v.rig(c));
    if (!bay?.ready) reject('Stop on the illuminated pad inside the workshop.');
    return bay.m;
  }
  checkout(id, { op, model, version, build, total, stockId, vehicleId, b, part, install, paint }) {
    const s = carSpec(model),
      e = this.e,
      p = this.v.players.byId.get(id);
    const buying = op === 'buy',
      counter = op === 'part',
      storing = counter && install === false,
      venue = buying ? 'dealership' : 'bodyshop';
    if (!s || !['buy', 'fit', 'repair', 'part'].includes(op)) reject('Choose a listed model and service.', 400);
    // A disconnected player can remain in byId during the reconnect grace period.
    if (p?.conns?.size === 0 || (p?.id != null && p.id !== id)) reject('Rejoin Play before checkout.', 403);
    if (!Number.isSafeInteger(total) || total < 0 || (buying && !(s.price > 0)))
      reject('Invalid price. Refresh the quote.', 400);
    if (
      counter &&
      (!standing(p) ||
        !openStore(this.v.world, b) ||
        p.ctx !== b * 64 ||
        vehicleId !== undefined ||
        stockId !== undefined)
    )
      reject('Visit the Body Shop parts counter on the ground floor.', 403);
    if (
      (buying && vehicleId !== undefined) ||
      (op === 'repair' && (vehicleId === undefined || total !== 0 || stockId !== undefined))
    )
      reject('Choose the correct workshop service.', 400);
    const c = this.out.get(id);
    const bay = vehicleId !== undefined ? this.driveIn(id, vehicleId, model) : null;
    if (!bay && (!standing(p) || !this.v.world.worldModules?.some((m) => m.kind === venue && onLot(m, p))))
      reject('Visit the ' + (buying ? 'Dealership' : 'Body Shop') + ' in Play.', 403);
    if (op === 'repair') {
      e.live();
      if (!this.read.get(e.w, id, model)) reject('You do not own this model.', 403);
      if (c.repairAfter > this.v.now()) reject('Your service just finished.');
      c.repairAfter = this.v.now() + 5000;
      c.repair = (c.repair || 0) + 1;
      this.revision++;
      return this.view(id);
    }
    let sale;
    if (stockId !== undefined) {
      // Never trust the model, price, owner or location from the client.
      // Validate the live car, its exact stall and the buyer beside it.
      sale = this.v.all.get(stockId);
      if (
        !buying ||
        !sale?.stockKey ||
        this.stockCars.get(sale.stockKey) !== sale ||
        sale.model !== model ||
        sale.driver ||
        sale.riders?.size ||
        sale.personal
      )
        reject('That lot car is no longer available. Choose another car.');
      const stall = dealerStock.find((d) => d.model === model);
      const lot = this.v.world.worldModules.find(
        (m) => m.kind === 'dealership' && m.id + ':' + model === sale.stockKey
      );
      if (
        !stall ||
        !openDealer(this.v.world, lot) ||
        p.ctx !== -1 ||
        !onLot(lot, p) ||
        ![p.x, p.y, p.z, sale.x, sale.y, sale.z].every(Number.isFinite) ||
        Math.abs(sale.y - lot.y) > 0.3 ||
        dist(sale, toWorldAt(lot, stall.s, stall.f)) > 0.1 ||
        Math.abs(p.y - sale.y) > 1.6 ||
        vehicleEnvelopeDistance(p, sale, this.v.rig(sale)) >= VEHICLE_ENTRY_RANGE
      )
        reject('Stand beside this car in the dealer lot to buy it.', 403);
      if (c && (c.driver || c.riders?.size || Math.abs(c.v) > 0.5)) reject('Your current car is in use.');
      if (!c && this.out.size >= 32) reject('All deliveries are busy. Try again shortly.');
    } else if (
      buying &&
      !this.v.world.worldModules.some(
        (m) => openDealer(this.v.world, m) && p.ctx === m.terminal * 64
      )
    ) {
      reject('Enter the showroom to buy at the sales screen.', 403);
    }
    if (!storing && !bay && c?.model === model && (c.driver || c.riders?.size || Math.abs(c.v) > 0.5))
      reject('Park and leave the car before fitting parts.');
    e.live();
    e.dbs.tx(() => {
      const row = this.read.get(e.w, id, model);
      if (buying && row) reject('Already in your garage.');
      if (!buying && !row) reject('You do not own this model.', 403);
      if (version !== (row?.version || 0)) reject('Build changed. Reopen the garage.');
      const quote = buying
        ? { owned: [], total: s.price }
        : counter
          ? quotePart(s, unpack(row), { part, install, paint })
          : order(s, build, unpack(row).owned);
      if (!quote || total !== quote.total) reject('Invalid parts or price. Refresh the quote.', 400);
      if (counter) build = quote.build;
      if (bay?.kind === 'mechanic') {
        const current = unpack(row).build;
        if (finishFields.some((k) => current[k] !== build[k]))
          reject('Visit the Body Shop for paint, lighting and bodywork.');
      }
      const actor = e.actorRef(subj('account', id));
      e.brake(actor);
      if (quote.total)
        e.ledger.transfer(e.walletFor(subj('account', id)).id, e.treasury().id, quote.total, {
          actor,
          kind: 'purchase',
          ref: 'city',
          day: e.econDay(),
          memo: counter
            ? 'Parts · ' + s.name + ' · ' + quote.label
            : (buying ? 'Dealership · ' : bay?.kind === 'mechanic' ? 'Mechanic Shop · ' : 'Body Shop · ') + s.name,
        });
      this.write.run(
        e.w,
        id,
        model,
        version + 1,
        JSON.stringify(buying ? stock(s) : build),
        JSON.stringify(quote.owned)
      );
    });
    if (sale) {
      // Transfer the exact body only after the ledger transaction commits.
      // Keep its network id, paint and pose; do not teleport a second car.
      if (c) this.remove(c);
      this.stockCars.delete(sale.stockKey);
      delete sale.stockKey;
      sale.personal = id;
      sale.until = this.v.now() + 180000;
      this.out.set(id, sale);
      p.deliveryAfter = this.v.now() + 6000;
      this.revision++;
      return { ...this.view(id), collected: { id: sale.id, model, x: sale.x, z: sale.z } };
    }
    if (c?.model === model && !buying && !storing) {
      // A parked body's controller was built with the previous spring rates.
      // Recreate it on entry, not half way through a simulation step.
      if (!bay && this.v.body(c)) {
        this.v.dynamics.remove(String(c.id));
        Object.assign(c, { v: 0, vx: 0, vy: 0, vz: 0, steering: 0, rotation: null, wheels: null });
        this.v.addKinematic(c);
      }
      Object.assign(c, { build, col: parseInt(build.paint.slice(1), 16) });
      if (bay) this.v.refitDriver(c);
      this.revision++;
    }
    return this.view(id);
  }
  vehicleId(s) {
    let id;
    do {
      id = this.next + s.slot;
      this.next = this.next + 80 >= PERSONAL_BASE + 0x1000000 ? PERSONAL_BASE : this.next + 80;
    } while (this.v.all.has(id));
    return id;
  }
  // Real, stationary inventory. Restock only when the sold car, players
  // and other road users are clear. Never reclaim a customer's vehicle.
  refreshStock() {
    const v = this.v,
      pending = new Map();
    for (const lot of v.world.worldModules || []) {
      if (!openDealer(v.world, lot)) continue;
      for (const d of dealerStock) {
        pending.set(lot.id + ':' + d.model, {
          ...toWorldAt(lot, d.s, d.f),
          yaw: lot.rot + d.angle,
          model: d.model,
          y: lot.y,
        });
      }
    }
    for (const [key, c] of this.stockCars) {
      const bay = pending.get(key);
      if (v.all.get(c.id) === c && bay && dist(c, bay) < 0.1 && c.yaw === bay.yaw && Math.abs(c.y - bay.y) < 0.3)
        pending.delete(key);
      else this.remove(c);
    }
    let actors;
    for (const [stockKey, pt] of pending) {
      if (this.stockCars.size >= 4 * dealerStock.length) break;
      const s = carSpec(pt.model),
        rig = v.rig({ id: s.slot, k: s.k });
      // Bounding circles for moving traffic, actual side clearance for
      // neighbouring fixed stock. Long pickups can sit alongside a sedan.
      if (
        [...v.all.values()].some((c) => {
          if (c.stockKey && Math.abs(Math.sin(c.yaw - pt.yaw)) < 1e-5) {
            // Stationary parallel bays: use both cars' actual half widths,
            // not a pickup's length as its sideways exclusion radius.
            const other = v.rig(c), dx = c.x - pt.x, dz = c.z - pt.z;
            const cs = Math.cos(pt.yaw), sn = Math.sin(pt.yaw);
            return Math.abs(dx*cs - dz*sn) < rig.halfLength + other.halfLength + .5 &&
              Math.abs(dx*sn + dz*cs) < rig.halfWidth + other.halfWidth + .6;
          }
          return dist(c, pt) < rig.halfLength + v.rig(c).halfLength + 0.5;
        })
      )
        continue;
      const near = (p) => p.ctx === -1 && vehicleEnvelopeDistance(p, pt, rig) < 0.6;
      if ([...v.players.byId.values()].some(near) || (actors ??= v.actors()).some(near)) continue;
      const c = {
        ...pt,
        stockKey,
        id: this.vehicleId(s),
        k: s.k,
        len: rig.halfLength * 2,
        col: parseInt(s.paint.slice(1), 16),
        build: stock(s),
        mode: 2,
        driver: 0,
        s: 0,
        v: 0,
        seq: 0,
        used: false,
      };
      v.addKinematic(c);
      v.all.set(c.id, c);
      this.stockCars.set(stockKey, c);
      this.revision++;
    }
  }
  spawn(ws, m) {
    const v = this.v,
      p = v.players.byId.get(ws.pid),
      fail = (why) => v.reply(ws, m, false, why);
    const lot = v.world.worldModules?.find((m) => onLot(m, p));
    const collect = lot?.kind === 'dealership' && p?.ctx === lot.terminal * 64;
    if (!standing(p) || (p.ctx !== -1 && !collect) || !v.players.canPlay(ws) || !v.perms.allowed(ws.P, 'economy.use'))
      return fail('Call your car on foot outdoors in Play.');
    const s = carSpec(m.model),
      row = s && this.read.get(this.e.w, p.id, m.model);
    if (!row) return fail('You do not own this vehicle.');
    const old = this.out.get(p.id);
    if (old && (old.driver || old.riders?.size || Math.abs(old.v) > 0.5)) return fail('Your current car is in use.');
    if (v.now() < (p.deliveryAfter || 0)) return fail('Wait a few seconds between deliveries.');
    if (!old && this.out.size >= 32) return fail('All deliveries are busy. Try again shortly.');
    const id = this.vehicleId(s);
    const rig = v.rig({ id, k: s.k }),
      len = 2 * rig.halfLength;
    const actors = v.actors();
    const clear = (q) => {
      for (const c of v.all.values())
        if (c !== old && dist(q, c) < rig.halfLength + v.rig(c).halfLength + 0.8) return false;
      for (const a of v.players.byId.values())
        if (a.ctx === -1 && vehicleEnvelopeDistance(a, q, rig) < 0.75) return false;
      for (const a of actors) if (a.ctx === -1 && vehicleEnvelopeDistance(a, q, rig) < 0.5) return false;
      return true;
    };
    const nav = v.taxis.nav?.(),
      time = v.clock().time;
    let at;
    if (lot) {
      // Dedicated handover apron, not part of the resident bay inventory.
      at = handOverSites(lot.kind, v.world.buildings?.[lot.terminal]?.salon)
        .map(({ s, f, angle = 0 }, i) => ({ ...toWorldAt(lot, s, f), bay: i + 1, yaw: lot.rot + angle }))
        .find(clear);
      if (!at && collect) return fail('All pickup bays are busy. Your car is saved. Call it from My garage outside.');
    }
    if (!at && nav)
      at = nav.curbs
        ? nav.curbs.find(nav.carNetwork(), p, len, time, time + 40, { loading: true, except: old, clear })
        : taxi.kerb(nav.carNetwork().net, p, 65, clear);
    if (!at) return fail('Move closer to a clear stretch of street.');
    const y = v.players.groundY(at.x, at.z, -1);
    if (!Number.isFinite(y) || Math.abs(y - p.y) > 5) return fail('Find a level pickup point.');
    const { build } = unpack(row);
    const c = {
      ...at,
      y,
      id,
      k: s.k,
      model: s.model,
      personal: p.id,
      len,
      build,
      col: parseInt(build.paint.slice(1), 16),
      mode: 2,
      driver: 0,
      s: 0,
      v: 0,
      seq: 0,
      used: false,
      until: v.now() + 180000,
    };
    if (old) this.remove(old);
    v.addKinematic(c);
    v.all.set(id, c);
    this.out.set(p.id, c);
    this.revision++;
    p.deliveryAfter = v.now() + 6000;
    v.reply(ws, m, true, 'Delivered', { id, model: s.model, x: c.x, z: c.z, bay: at.bay });
    v.stream(ws);
  }
  remove(c) {
    const v = this.v;
    if (v.body(c)) v.dynamics.remove(String(c.id));
    v.removeKinematic(c);
    v.seats.clear(c.id);
    v.lifecycle.remove(c.id);
    v.all.delete(c.id);
    if (c.stockKey) this.stockCars.delete(c.stockKey);
    else this.out.delete(c.personal);
    this.revision++;
  }
  sweep(now) {
    this.refreshStock();
    for (const c of this.out.values())
      if (!this.v.all.has(c.id) || (!c.driver && !c.used && now >= c.until)) this.remove(c);
  }
  stream(ws) {
    if (ws.garageRevision === this.revision) return;
    ws.garageRevision = this.revision;
    this.v.players.send(ws, {
      t: 'garage_fleet',
      driveIn: true,
      cars: Array.from([...this.out.values(), ...this.stockCars.values()], (c) => ({
        forSale: !!c.stockKey,
        repair: c.repair || 0,
        id: c.id,
        model: c.model,
        build: c.build,
        mine: c.personal === ws.pid,
      })),
    });
  }
}
export function setupGarage(router, v, econ) {
  const g = (v.garage = new Garage(v, econ));
  for (const method of ['GET', 'POST'])
    router.add({
      method,
      path: '/api/garage',
      cap: 'economy.use',
      handler: ({ P, body }) => {
        try {
          if (method === 'POST' && !v.players.canPlay({ P })) reject('Play permission required.', 403);
          return { status: 200, json: method === 'GET' ? g.view(P.account.id) : g.checkout(P.account.id, body || {}) };
        } catch (e) {
          if (e instanceof LedgerError) return { status: e.status, json: { error: e.message, code: e.code } };
          throw e;
        }
      },
    });
}
