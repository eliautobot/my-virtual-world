// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see
// LICENSE).
// The Debate Hall's voice (docs/features/debate.md; the product owner, 2026-12-03: "the module itself needs settings and
// ui controls for the admin to add voice and transcription services ... so that the module can do the transcription live
// without requiring spectators to transcribe ... and also it can voice out on behalf of the human debater if they are only
// doing text"): the installation's voice services the administrators chose for the hall (Settings: debate.speakConnection,
// debate.listenConnection; server/voice/voice.js moduleSpeak / moduleTranscribe — the same bounds and daily count as
// everyone's) speak its moderator and the typed turns of its debaters (each in the voice they chose of the hall's), and
// hear its debaters' microphones; an agent speaks in its own voice (its owner's minutes, as anywhere in the city).
// - Each debate has a budget of voice minutes (debate.voiceMinutes): spent, it goes on as text — never cut off.
// - The audio is kept while it may still be played (a debate and a little after), under ids nobody can guess, served to
//   the pages of this world only (GET /api/debate/clip/<id>).
import crypto from 'node:crypto';

const KEEP_MS = 3 * 3600e3, MAX_BYTES = 96 * 1048576, MAX_CLIPS = 2000;

export class HallVoice {
  constructor({ voice, principalFor, setting, log = null, now = () => Date.now() }) {
    Object.assign(this, { voice, principalFor, setting, log, now });
    this.clips = new Map();   // id → { debate, audio, mime, seconds, at }
    this.bytes = 0;
    this.spent = new Map();   // debate → seconds of voice used
  }
  speakService() { return this.voice ? this.voice.moduleService(this.setting('debate.speakConnection'), 'speak') : null; }
  listenService() { return this.voice ? this.voice.moduleService(this.setting('debate.listenConnection'), 'listen') : null; }
  status() {
    const s = this.speakService(), l = this.listenService();
    return { speaks: !!s, listens: !!l, speakLabel: s?.label || null, listenLabel: l?.label || null, minutes: this.minutes() };
  }
  minutes() { const n = Number(this.setting('debate.voiceMinutes')); return Number.isFinite(n) && n > 0 ? n : 40; }
  /** The voices a debater may choose for their typed turns (the hall's list, else all of its service's). */
  async voices() {
    const c = this.speakService(); if (!c) return [];
    let all = [];
    try { all = (await this.voice.moduleVoices(c)).voices.map(v => (typeof v === 'string' ? v : v?.id || v?.name)).filter(Boolean).map(String); } catch (e) { this.log?.warn?.(`[debate] the hall's voices: ${e.message}`); }
    const pick = String(this.setting('debate.voices') || '').split(',').map(v => v.trim()).filter(Boolean);
    const list = pick.length ? pick.filter(v => !all.length || all.includes(v)) : all;
    return [...new Set(list)].slice(0, 60);
  }
  defaultVoice() { return String(this.setting('debate.debaterVoice') || '').trim() || (this.speakService()?.config.voice || ''); }
  moderatorVoice() { return String(this.setting('debate.moderatorVoice') || '').trim() || (this.speakService()?.config.voice || ''); }
  left(debate) { return this.minutes() * 60 - (this.spent.get(debate) || 0); }
  charge(debate, secs) { this.spent.set(debate, (this.spent.get(debate) || 0) + (Number(secs) || 0)); }
  /** The hall speaks text (its moderator, a typed turn) in `voice`: a clip { id, seconds } or null (text only). */
  async speak(debate, text, voice) {
    const c = this.speakService(); if (!c || this.left(debate) <= 0) return null;
    try {
      const r = await this.voice.moduleSpeak(c, { text, voice: voice || '', source: 'debate' });
      if (!r.cached) this.charge(debate, r.seconds);
      return this.keep(debate, r);
    } catch (e) { this.log?.warn?.(`[debate] the hall could not speak (${e.code || e.message})`); return null; }
  }
  /** An agent speaks in its own voice (its owner's voice minutes): a clip or null (then the hall's voice: speak). */
  async speakAgent(debate, agent, text) {
    if (!this.voice || !agent) return null;
    try {
      const P = this.principalFor(agent.ownerId ?? null);
      if (!P) return null;
      const r = await this.voice.speak(P, { agent: agent.id, text, plain: true, long: true });
      return this.keep(debate, r);
    } catch (e) { if (e.code !== 'use_browser') this.log?.warn?.(`[debate] ${agent.name} could not speak (${e.code || e.message})`); return null; }
  }
  /** The hall hears a recording (a debater's microphone): its words, or null. */
  async transcribe(debate, audio) {
    const c = this.listenService(); if (!c || this.left(debate) <= 0) return null;
    try {
      const r = await this.voice.moduleTranscribe(c, { audio, source: 'debate' });
      this.charge(debate, r.seconds);
      return r.text;
    } catch (e) { this.log?.warn?.(`[debate] the hall could not hear (${e.code || e.message})`); return null; }
  }
  // ------------------------------------------------------------------ the clips
  keep(debate, r) {
    if (!r?.audio?.length) return null;
    const id = crypto.randomBytes(12).toString('base64url');
    this.clips.set(id, { debate, audio: r.audio, mime: r.mime || 'audio/mpeg', seconds: r.seconds || 0, at: this.now() });
    this.bytes += r.audio.length;
    this.trim();
    return { id, seconds: r.seconds || 0 };
  }
  get(id) {
    const c = this.clips.get(String(id || ''));
    return c && this.now() - c.at < KEEP_MS ? c : null;
  }
  trim() {
    const now = this.now();
    for (const [k, c] of this.clips) {
      if (this.clips.size <= MAX_CLIPS && this.bytes <= MAX_BYTES && now - c.at < KEEP_MS) break;
      this.clips.delete(k); this.bytes -= c.audio.length;
    }
  }
  /** A debate is over: its budget forgotten (its clips stay their time, for whoever is still listening). */
  done(debate) { this.spent.delete(debate); }
}
