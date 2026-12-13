// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { ANIMS } from '../../shared/anims.js';
import { F_HIDDEN } from '../../shared/proto.js';
import { EXPRESSIONS, gestureExpression, isExpression, lineExpression } from '../../shared/expressions.js';
import { visibleFace } from '../../shared/expression-sight.js';
import { evalPlan } from './plan.js';

const choices = [
  { value: 'auto', description: 'Let the ordinary facial reaction play' },
  ...Object.entries(EXPRESSIONS).map(([value, face]) => ({ value, description: face.description })),
];

// Short-lived public displays only. Private messages, raw lines, scores and
// inferred internal feelings are never put into this store or sent to viewers.
export class FaceSignals {
  constructor(sim, clock = Date.now) {
    this.sim = sim;
    this.clock = clock;
    this.shown = new Map();
    this.pending = new Map();
  }
  remember(i, display) {
    this.shown.delete(i);
    if (this.shown.size >= 128) this.shown.delete(this.shown.keys().next().value);
    this.shown.set(i, display);
  }
  speech({ i, text, until }) {
    const name = lineExpression(text);
    if (!name || !this.sim.people[i] || this.display(i)?.choice) return;
    this.remember(i, { name, until, expires: this.clock() + 14000 });
  }
  display(i) {
    const v = this.shown.get(i);
    if (v && v.expires > this.clock() && (v.choice || this.sim.now() < v.until)) return v;
    if (v) this.shown.delete(i);
    return null;
  }
  at(i) {
    const p = this.sim.people[i], a = this.sim.agents[i];
    if (!a?.plan || !p || p.retired) return null;
    const e = evalPlan(a.plan, this.sim.now());
    return !e.s || e.ctx < -1 || (e.s.flags & F_HIDDEN) || ANIMS[e.s.anim] === 'lie' ? null : e;
  }
  observe(i, j, viewer = this.at(i), other = this.at(j)) {
    if (i === j || !viewer || !other?.s || other.ctx < -1 || other.s.flags & F_HIDDEN ||
        ANIMS[other.s.anim] === 'lie' || !visibleFace(this.sim.world, viewer, other)) return null;
    return this.display(j)?.name ?? gestureExpression(ANIMS[other.s.anim]);
  }
  // Called only inside an existing enabled, budgeted decision. No extra
  // service requests or polling. Include only a face that is still visible.
  ask(i, questions, conversation = false, around = []) {
    const viewer = this.at(i);
    if (!viewer) return null;
    let seen, who, best = 0;
    for (const [j, v] of this.shown) {
      if (j === i || !this.display(j)) continue;
      const other = this.at(j);
      const score = other && visibleFace(this.sim.world, viewer, other);
      if (score > best) { best = score; who = j; seen = v; }
    }
    // The companion's existing look may also have seen a silent gesture.
    // Resolve the actor here rather than publishing an internal id in senses.
    let gesture;
    if (!seen && around.some(p => isExpression(p.expression))) {
      for (let j = 0; j < this.sim.agents.length; j++) {
        if (i === j) continue;
        const other = this.at(j);
        if (!other) continue;
        const name = gestureExpression(ANIMS[other.s.anim]);
        if (!name) continue;
        const score = visibleFace(this.sim.world, viewer, other);
        if (score > best) { best = score; who = j; gesture = name; }
      }
    }
    if (!seen && !gesture && !conversation) return null;
    const cue = seen || gesture ? 'A nearby face shows ' + EXPRESSIONS[seen?.name ?? gesture].description + '. This is a cue, not certainty.' : 'You are in conversation.';
    questions.push({ type: 'choice', name: 'expression',
      instructions: cue + ' Choose what to show on your own face now, in character. You can respond without copying. Choose auto if unsure.',
      choices: choices.map(x => ({ ...x })) });
    const ticket = { i, who, seen, gesture, at: this.clock(), person: this.sim.people[i], ctx: viewer.ctx };
    this.pending.delete(i);
    if (this.pending.size >= 128) this.pending.delete(this.pending.keys().next().value);
    this.pending.set(i, ticket);
    return ticket;
  }
  apply(ticket, answers) {
    if (!ticket || this.pending.get(ticket.i) !== ticket) return false;
    const { i, who, seen } = ticket;
    this.pending.delete(i);
    const a = answers?.find(x => x?.type === 'choice' && x.name === 'expression');
    if (!isExpression(a?.choice) || this.clock() - ticket.at > 5000 || ticket.person !== this.sim.people[i]) return false;
    const confidence = a.probabilities?.find?.(p => p?.value === a.choice)?.probability ?? a.confidence ?? 1;
    if (!Number.isFinite(confidence) || confidence < .35 || confidence > 1) return false;
    const me = this.at(i);
    if (!me || me.ctx !== ticket.ctx) return false;
    if (seen && (this.display(who) !== seen || !this.observe(i, who, me))) return false;
    if (ticket.gesture && this.observe(i, who, me) !== ticket.gesture) return false;
    this.remember(i, { name: a.choice, choice: true, expires: this.clock() + 3600 });
    this.sim.emit({ t: 'expression', i, name: a.choice });
    return true;
  }
}
