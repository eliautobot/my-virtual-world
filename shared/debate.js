// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Debates at the Debate Hall (docs/features/debate.md; server/debate/): the rules shared by the server, the pages and the
// agents' tools. One-on-one debates on a motion: the Proposition (for it) against the Opposition (against it), in one of
// three formats (2026-12-03, the product owner: "one on one debates, moderated and freeform, and rapid-fire bouts that are
// like chess clock"):
// - Moderated: the moderator opens, the audience votes, each side opens; the moderator asks its questions, each side
//   answers in turn on a timer (the first to answer alternating); each side closes; the audience votes again.
// - Free form: openings, then the floor: one speaker at a time, turn and turn about, each turn at most turnMax, until
//   the floor's clock runs out; closings.
// - Rapid-fire bouts: a chess clock — each side a bank of time that runs only while it speaks; short turns, turn and turn
//   about, bout after bout, until the bouts are done or both banks are spent.
// Its winner: a combined scorecard, never one judgement alone ("not 1 thing rules the winner"): the audience's change of
// mind (its vote before against after), the judges' panel (the hall's own three judges, reading the transcript) and the
// moderator's call, weighted (40 / 40 / 20 unless the administrators set otherwise), every part shown.

export const SIDES = Object.freeze(['pro', 'con']);
export const SIDE = Object.freeze({ pro: Object.freeze({ name: 'Proposition', short: 'For', color: '#3f6fb8' }), con: Object.freeze({ name: 'Opposition', short: 'Against', color: '#b8423f' }) });
export const otherSide = side => (side === 'pro' ? 'con' : 'pro');
export const isSide = v => v === 'pro' || v === 'con';

export const DEBATE = Object.freeze({
  motionMax: 160, motionMin: 8, aboutMax: 600,
  voteSeconds: 60,            // how long each audience vote is open (unless the hall's settings say: debate.voteSeconds)
  callSeconds: 120,           // how long a human moderator has to make their call
  questionSeconds: 45,        // how long a human moderator has to ask a question
  introSeconds: 90,           // … to open the debate
  checkinMinutes: 15,         // before its start, its debaters (and a human moderator) say they are there
  doorsMinutes: 10,           // … and its doors open to the city: its audience comes to take its seats, its agent debaters to their lecterns
  graceMinutes: 3,            // after its start, how long it waits for one who hasn't
  leadMinutes: 5,             // booked at least this long before it starts
  aheadDays: 30,              // … and at most this far ahead
  maxMinutes: 120,            // no debate runs longer (its plan, its votes)
  judges: 3,
  crowdFull: 10,              // an audience this large counts in full; a smaller one for less (a crowd of two can't decide it)
  charsPerSecond: 15,         // about how many characters a second are spoken (a typed turn's room)
  turnChars: 2400,            // the most a typed turn may say at once
  segmentBytes: 96 * 1024,    // one segment of a live microphone, at most (≈ 2.5 s of Opus at up to 256 kbit/s)
  segmentMs: 2500,            // a microphone's segments: about this long each
});

/** The formats, their words and their timings: [default, min, max] in seconds (or counts). */
export const FORMATS = Object.freeze({
  moderated: Object.freeze({ label: 'Moderated', blurb: 'The moderator asks the questions; each side answers on a timer.',
    timing: Object.freeze({ opening: [120, 30, 300], questions: [3, 1, 6], answer: [90, 30, 240], closing: [60, 30, 180] }) }),
  freeform: Object.freeze({ label: 'Free form', blurb: 'An open back-and-forth: one speaker at a time, turn and turn about, on one clock for the floor.',
    timing: Object.freeze({ opening: [90, 30, 240], floor: [600, 120, 1800], turnMax: [90, 20, 180], closing: [60, 30, 180] }) }),
  rapid: Object.freeze({ label: 'Rapid-fire bouts', blurb: 'Short alternating turns on a chess clock: each side has a bank of time that runs only while it speaks.',
    timing: Object.freeze({ bank: [240, 60, 900], turnMax: [40, 10, 90], bouts: [10, 4, 30] }) }),
});
export const FORMAT_IDS = Object.freeze(Object.keys(FORMATS));

/** A format's timing from a request: its defaults, each given value a whole number within its range; an Error if a
 *  value isn't. */
export function timingOf(format, raw = {}) {
  const F = FORMATS[format]; if (!F) return new Error(`format is one of ${FORMAT_IDS.join(', ')}`);
  const out = {};
  for (const [k, [d, lo, hi]] of Object.entries(F.timing)) {
    const v = raw && raw[k] !== undefined && raw[k] !== null && raw[k] !== '' ? Number(raw[k]) : d;
    if (!Number.isFinite(v) || Math.round(v) !== v || v < lo || v > hi) return new Error(`${k} is a whole number from ${lo} to ${hi}`);
    out[k] = v;
  }
  return out;
}

/**
 * A debate's running order: [{ k, side?, secs?, n?, label }]. k: 'intro' (the moderator opens), 'vote_before',
 * 'opening' | 'answer' | 'closing' (a side speaks for secs), 'question' (the moderator asks question n), 'floor' (free
 * form: turn and turn about for secs, each turn at most timing.turnMax), 'bouts' (rapid fire: the chess clock),
 * 'vote_after', 'call' (the moderator's call), 'judging', 'results'.
 */
export function planOf(format, timing, { voteSeconds = DEBATE.voteSeconds } = {}) {
  const T = timing, out = [{ k: 'intro', label: 'The moderator opens the debate' }, { k: 'vote_before', secs: voteSeconds, label: 'The house votes: before' }];
  const speech = (k, side, secs, label) => out.push({ k, side, secs, label });
  if (format === 'moderated') {
    speech('opening', 'pro', T.opening, 'Opening: the Proposition'); speech('opening', 'con', T.opening, 'Opening: the Opposition');
    for (let n = 1; n <= T.questions; n++) {
      out.push({ k: 'question', n, label: `Question ${n}` });
      const first = n % 2 ? 'pro' : 'con';
      speech('answer', first, T.answer, `Question ${n}: the ${SIDE[first].name}`); speech('answer', otherSide(first), T.answer, `Question ${n}: the ${SIDE[otherSide(first)].name}`);
    }
    speech('closing', 'con', T.closing, 'Closing: the Opposition'); speech('closing', 'pro', T.closing, 'Closing: the Proposition');
  } else if (format === 'freeform') {
    speech('opening', 'pro', T.opening, 'Opening: the Proposition'); speech('opening', 'con', T.opening, 'Opening: the Opposition');
    out.push({ k: 'floor', secs: T.floor, label: 'The floor is open' });
    speech('closing', 'con', T.closing, 'Closing: the Opposition'); speech('closing', 'pro', T.closing, 'Closing: the Proposition');
  } else if (format === 'rapid') {
    out.push({ k: 'bouts', secs: 2 * T.bank, label: `${T.bouts} rapid-fire bouts` });
  }
  out.push({ k: 'vote_after', secs: voteSeconds, label: 'The house votes: after' }, { k: 'call', label: 'The moderator\'s call' }, { k: 'judging', label: 'The judges confer' }, { k: 'results', label: 'The result' });
  return out;
}
/** About how long a debate runs (seconds): its timed parts, its votes, a little for the moderator between them. */
export function durationOf(format, timing, o = {}) {
  const plan = planOf(format, timing, o);
  return plan.reduce((n, s) => n + (s.secs || 0) + (s.k === 'intro' ? 45 : s.k === 'question' ? 20 : s.k === 'call' ? 20 : s.k === 'judging' ? 30 : 6), 0);
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const cleanText = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, ' ').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ').trim().slice(0, n);
/** A debate's words: { motion, about } (a motion is needed: "This house believes …"). */
export function debateWords(o = {}) {
  const motion = clean(o.motion, DEBATE.motionMax), about = cleanText(o.about, DEBATE.aboutMax);
  return { motion, about, why: motion.length < DEBATE.motionMin ? `Give the motion in words (at least ${DEBATE.motionMin} characters)` : null };
}
/** A turn's words, within what its seconds could say aloud — cut, when they run over, where a sentence ends (or else
 *  where a word does, "…"), never in the middle of a word (2026-12-04: an agent's opening was heard ending "for human"). */
export function turnWords(text, seconds = Infinity) { return fitWords(cleanText(text, DEBATE.turnChars * 4), turnChars(seconds)); }
/** The most a turn of `seconds` may say, in characters (what a debater is told, what is kept of its words). */
export const turnChars = (seconds = Infinity) => Math.max(40, Math.min(DEBATE.turnChars, Number.isFinite(seconds) ? Math.floor(seconds * DEBATE.charsPerSecond) : DEBATE.turnChars));
/** Words within max characters: all of them, or up to the last sentence's end within max when that keeps most of them
 *  (≥ 60%), or up to the last whole word and "…". */
export function fitWords(s, max) {
  s = String(s ?? '').trim();
  if (s.length <= max) return s;
  let cut = 0;
  for (const m of s.slice(0, max + 1).matchAll(/[.!?…]+["'”’)\]]*(?=\s|$)/g)) if (m.index + m[0].length <= max) cut = m.index + m[0].length;
  if (cut >= max * 0.6) return s.slice(0, cut).trim();
  const head = s.slice(0, max - 1), word = /\s/.test(s[max - 1] || '') ? head : head.replace(/\s+\S*$/, '');
  return `${(word.length >= max * 0.3 ? word : head).replace(/[\s,;:—–-]+$/, '')}…`;
}

// ------------------------------------------------------------------ the scorecard
export const WEIGHTS = Object.freeze({ audience: 40, judges: 40, moderator: 20 });
/**
 * The audience's part: from each voter's vote before and after ({ before, after }: 'pro' | 'con' | 'undecided' |
 * null). Only those who voted both times count — the change of their minds: how much each side's share grew. Its share
 * for the Proposition: ½ + (its gain − the Opposition's) / 2, within 0…1; its weight scaled down for a small crowd.
 */
export function audiencePart(votes = []) {
  const both = votes.filter(v => v && v.before && v.after);
  const tally = k => { const t = { pro: 0, con: 0, undecided: 0 }; for (const v of both) t[v[k]] = (t[v[k]] || 0) + 1; return t; };
  const before = tally('before'), after = tally('after'), n = both.length;
  const all = { before: { pro: 0, con: 0, undecided: 0 }, after: { pro: 0, con: 0, undecided: 0 } };
  for (const v of votes) { if (v?.before) all.before[v.before]++; if (v?.after) all.after[v.after]++; }
  if (!n) return { share: null, voters: 0, before, after, all, swing: { pro: 0, con: 0 }, confidence: 0 };
  const gain = side => (after[side] - before[side]) / n;
  const swing = { pro: gain('pro'), con: gain('con') };
  const share = Math.max(0, Math.min(1, 0.5 + (swing.pro - swing.con) / 2));
  // (minds that didn't change say nothing for either; a house of equal gains is level)
  return { share, voters: n, before, after, all, swing, confidence: Math.min(1, n / DEBATE.crowdFull) };
}
/** The judges' part: each judge's winner ('pro' | 'con' | 'tie'); the Proposition's share of the wins (ties half each). */
export function judgesPart(judges = []) {
  const ok = judges.filter(j => j && ['pro', 'con', 'tie'].includes(j.winner));
  if (!ok.length) return { share: null, judges: 0, pro: 0, con: 0, tie: 0 };
  const pro = ok.filter(j => j.winner === 'pro').length, con = ok.filter(j => j.winner === 'con').length, tie = ok.length - pro - con;
  return { share: (pro + tie / 2) / ok.length, judges: ok.length, pro, con, tie };
}
/** The moderator's part: its call ('pro' | 'con' | 'tie'; none: left out). */
export function moderatorPart(call) {
  if (!['pro', 'con', 'tie'].includes(call)) return { share: null, call: null };
  return { share: call === 'pro' ? 1 : call === 'con' ? 0 : 0.5, call };
}
/**
 * The combined scorecard: { parts: { audience, judges, moderator } (each with its share for the Proposition, its weight
 * as given and as counted), pro, con (0…100, one decimal), winner ('pro' | 'con' | 'tie') }. A part with nothing to say
 * (no voters, no judges, no call) is left out and the others count for it; with none at all, a tie.
 */
export function scorecard({ votes = [], judges = [], call = null, weights = WEIGHTS } = {}) {
  const W = normalizeWeights(weights);
  const parts = { audience: audiencePart(votes), judges: judgesPart(judges), moderator: moderatorPart(call) };
  parts.audience.weight = W.audience; parts.audience.counts = parts.audience.share === null ? 0 : W.audience * parts.audience.confidence;
  parts.judges.weight = W.judges; parts.judges.counts = parts.judges.share === null ? 0 : W.judges;
  parts.moderator.weight = W.moderator; parts.moderator.counts = parts.moderator.share === null ? 0 : W.moderator;
  let sum = 0, acc = 0;
  for (const p of Object.values(parts)) if (p.share !== null && p.counts > 0) { sum += p.counts; acc += p.counts * p.share; }
  const proShare = sum > 0 ? acc / sum : 0.5;
  const pro = Math.round(proShare * 1000) / 10, con = Math.round((1 - proShare) * 1000) / 10;
  return { parts, pro, con, winner: Math.abs(pro - con) < 0.05 ? 'tie' : pro > con ? 'pro' : 'con' };
}
/** Weights from settings: whole numbers 0…100 each, not all 0 (else the defaults). */
export function normalizeWeights(w = {}) {
  const v = k => { const n = Math.round(Number(w?.[k])); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : WEIGHTS[k]; };
  const out = { audience: v('audience'), judges: v('judges'), moderator: v('moderator') };
  return out.audience + out.judges + out.moderator > 0 ? out : { ...WEIGHTS };
}
/** The judges' rubric: what each scores, 1…10. */
export const CRITERIA = Object.freeze(['argument', 'evidence', 'rebuttal', 'clarity', 'conduct']);
