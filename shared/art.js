// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art (docs/features/art.md; the product owner, 2026-12-03: "i want agents to actually show their art ... the agent knows
// the image size ... shown on like a art frame, similar to signs, so players and others can see them"): the rules the
// server and the browser share.
//
//   a work     a picture someone made: a PNG, JPEG or WebP up to ART.maxSide pixels on its long side and ART.maxBytes,
//              its title, a note (what it is about), its medium; it belongs to an account or to one of its agents
//   a frame    an art frame (shared/signs.js INDOOR_SIGNS, family 'art': on a wall; 'easel': standing) whose opening is
//              its face; a work hangs in it fitted inside a mat, whatever their shapes (fitInFrame)
//   a hang     which work a frame shows (server/art/art.js): set by whoever may furnish that floor, or by an agent on its
//              owner's own property
//   a show     an exhibition on a floor: its title, what it is about, when it opens and closes, and the works it hangs
//              in which frames — while it is open its frames show its works instead of their own

import { INDOOR_SIGNS, signFace } from './signs.js';

/** The limits on works and shows. */
export const ART = Object.freeze({
  maxBytes: 3 * 1024 * 1024,     // a work's file
  maxSide: 2048,                 // pixels on its long side (a browser scales a bigger picture down before it uploads)
  minSide: 64,
  maxAspect: 8,                  // the long side at most this many times the short one
  titleMax: 80, noteMax: 600, mediumMax: 40,
  worksMax: 300,                 // works one owner (an account, an agent) keeps
  uploadsPerDay: 40,             // works one owner adds in a day
  showTitleMax: 80, showBlurbMax: 400,
  showMaxDays: 31,               // a show runs at most this long
  showAheadDays: 90,             // and opens at most this far ahead
  showMinMinutes: 30,
  showsAheadMax: 40,             // shows planned on one floor and not yet over (each on some of its walls)
  showsByHostMax: 12,            // shows one host (an account, an agent) has planned and not yet over
  hangMax: 200,                  // frames one show hangs
});
/** The image types a work may be: MIME → file extension. */
export const ART_TYPES = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' });

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
const u32le = (b, i) => ((b[i + 3] << 24) >>> 0) + ((b[i + 2] << 16) | (b[i + 1] << 8) | b[i]);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));

/**
 * What a picture's bytes are, read from its header: { mime, ext, w, h } (w × h as it is shown: a JPEG photo turned by its
 * camera's orientation tag has them swapped), or null when it is not a PNG, JPEG or WebP whose size can be read.
 * b: a Uint8Array (a Node Buffer is one).
 */
export function imageInfo(b) {
  if (!b || b.length < 32) return null;
  // PNG: the signature, then IHDR first (width, height)
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    if (ascii(b, 12, 4) !== 'IHDR') return null;
    return sized('image/png', u32be(b, 16), u32be(b, 20));
  }
  // JPEG: markers up to the frame header (SOF0–SOF15 but DHT, JPG, DAC), the orientation from the EXIF segment
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2, turned = false;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      while (b[i] === 0xff && i < b.length) i++;   // (fill bytes)
      const m = b[i]; i++;
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) continue;   // (no length)
      if (m === 0xd9 || m === 0xda) return null;   // the image's end or its data before any frame header
      if (i + 2 > b.length) return null;
      const len = u16be(b, i); if (len < 2) return null;
      if (m === 0xe1 && len > 16 && ascii(b, i + 2, 6) === 'Exif\0\0') turned = exifTurned(b, i + 8, Math.min(b.length, i + len)) || turned;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        if (i + 7 > b.length) return null;
        const h = u16be(b, i + 3), w = u16be(b, i + 5);
        return turned ? sized('image/jpeg', h, w) : sized('image/jpeg', w, h);
      }
      i += len;
    }
    return null;
  }
  // WebP: RIFF … WEBP, then its first chunk: VP8 (lossy), VP8L (lossless) or VP8X (extended: the canvas size)
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const chunk = ascii(b, 12, 4);
    if (chunk === 'VP8 ') { if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null; return sized('image/webp', u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff); }
    if (chunk === 'VP8L') { if (b[20] !== 0x2f) return null; const v = u32le(b, 21); return sized('image/webp', (v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1); }
    if (chunk === 'VP8X') return sized('image/webp', u24le(b, 24) + 1, u24le(b, 27) + 1);
    return null;
  }
  return null;
}
function sized(mime, w, h) { return w > 0 && h > 0 ? { mime, ext: ART_TYPES[mime], w, h } : null; }
/** Whether the EXIF block at [s, e) (its TIFF header first) turns the picture a quarter (orientation 5–8). */
function exifTurned(b, s, e) {
  if (s + 8 > e) return false;
  const le = ascii(b, s, 2) === 'II'; if (!le && ascii(b, s, 2) !== 'MM') return false;
  const r16 = i => (le ? u16le(b, i) : u16be(b, i)), r32 = i => (le ? u32le(b, i) : u32be(b, i));
  const ifd = s + r32(s + 4); if (ifd + 2 > e) return false;
  const n = r16(ifd);
  for (let k = 0; k < n && k < 64; k++) {
    const at = ifd + 2 + k * 12; if (at + 12 > e) return false;
    if (r16(at) === 0x0112) { const o = r16(at + 8); return o >= 5 && o <= 8; }
  }
  return false;
}
/** Why a picture can't be a work (its imageInfo), or null. */
export function workWhy(info, bytes) {
  if (!info) return 'That file is not a PNG, JPEG or WebP picture';
  if (bytes > ART.maxBytes) return `A work is at most ${ART.maxBytes / 1024 / 1024} MB`;
  const long = Math.max(info.w, info.h), short = Math.min(info.w, info.h);
  if (long > ART.maxSide) return `A work is at most ${ART.maxSide} pixels on its long side (this one is ${info.w} × ${info.h}): scale it down first`;
  if (short < ART.minSide) return `A work is at least ${ART.minSide} pixels on each side (this one is ${info.w} × ${info.h})`;
  if (long / short > ART.maxAspect) return `A work is at most ${ART.maxAspect} times as long as it is wide`;
  return null;
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** A note keeps its line breaks (at most two in a row). */
const cleanNote = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
/** A work's words from a request: { title, note, medium } (a title is needed: Untitled when none is given). */
export function workWords(o = {}) {
  return { title: clean(o.title, ART.titleMax) || 'Untitled', note: cleanNote(o.note, ART.noteMax), medium: clean(o.medium, ART.mediumMax) };
}
/** A note to an artist (feedback): its words, line breaks kept. */
export const feedbackNote = v => cleanNote(v, FEEDBACK.noteMax);
/** A show's words: { title, blurb } (a title is needed). */
export function showWords(o = {}) {
  return { title: clean(o.title, ART.showTitleMax), blurb: cleanNote(o.blurb ?? o.about, ART.showBlurbMax) };
}
/** Why a show can't run from `starts` to `ends` (ms) when it is now, or null. */
export function showWhenWhy(starts, ends, now) {
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) return 'Give the show an opening and a closing time';
  if (ends - starts < ART.showMinMinutes * 60000) return `A show runs at least ${ART.showMinMinutes} minutes`;
  if (ends - starts > ART.showMaxDays * 86400000) return `A show runs at most ${ART.showMaxDays} days`;
  if (ends <= now) return 'That show would be over already';
  if (starts > now + ART.showAheadDays * 86400000) return `A show opens at most ${ART.showAheadDays} days ahead`;
  return null;
}
/**
 * A work's own frame (2026-12-03, the product owner: "options for colors of the frames ... so its not just the yellow/gold"):
 * its style (shared/signs.js SIGN_STYLES.art: gallery, gilded, oak, float) and colour; drawn so wherever it hangs, in a
 * frame of its own or in a show (render/art-frames.js). None: the frame's own look.
 */
export const FRAME_STYLE_IDS = Object.freeze(['gallery', 'gilded', 'oak', 'float']);
export const FRAME_COLORS = Object.freeze([
  Object.freeze({ id: '#141518', name: 'Black' }), Object.freeze({ id: '#f4f2ec', name: 'White' }), Object.freeze({ id: '#a8802f', name: 'Gold' }),
  Object.freeze({ id: '#9aa3ab', name: 'Silver' }), Object.freeze({ id: '#b98b57', name: 'Oak' }), Object.freeze({ id: '#5a3a24', name: 'Walnut' }),
  Object.freeze({ id: '#2b4c7e', name: 'Navy' }), Object.freeze({ id: '#7a2e2a', name: 'Oxblood' }), Object.freeze({ id: '#2f5a43', name: 'Forest' }),
]);
const HEX6 = /^#[0-9a-f]{6}$/;
/** A frame from a request ({ style, color }), or null for the frame's own look; an Error when it isn't one. */
export function normalizeFrame(o) {
  if (o === null || o === undefined || o === '' || o === 'none') return null;
  if (typeof o !== 'object' || Array.isArray(o)) return new Error('frame is { style, color }');
  const style = o.style === undefined || o.style === null || o.style === '' ? null : String(o.style), color = o.color === undefined || o.color === null || o.color === '' ? null : String(o.color).toLowerCase();
  if (style !== null && !FRAME_STYLE_IDS.includes(style)) return new Error(`frame style is one of ${FRAME_STYLE_IDS.join(', ')}`);
  if (color !== null && !HEX6.test(color)) return new Error('frame color is #rrggbb');
  return style || color ? { ...(style ? { style } : {}), ...(color ? { color } : {}) } : null;
}
/**
 * A floor's walls, for its shows (2026-12-03, the product owner: "not only should a show be by floor but also by wall
 * segments ... multiple shows can happen on the same floor at the same time where different walls could exhibit different
 * frames"): its art frames (those that may show art: not the building's own walls') grouped by the wall face they hang on —
 * facing the same way, on the same line, each within WALL_GAP m of the next along it — lettered A, B, C… across the floor
 * (by where each runs: left to right, then back to front). → [{ key, frames: [ids], a: [x, z], b: [x, z] (its ends), x, z
 * (its middle), len, facing: [nx, nz] }] in the floor's own frame (metres).
 */
export const WALL_GAP = 3.2;
export function artWalls(frames) {
  const lines = new Map();
  for (const it of frames || []) {
    const r = Math.round((it.r || 0) * 100) / 100, nx = Math.sin(r), nz = Math.cos(r), tx = Math.cos(r), tz = -Math.sin(r);
    const face = INDOOR_SIGNS[it.t] ? signFace(it) : { w: 1 };
    const line = it.x * nx + it.z * nz, along = it.x * tx + it.z * tz, k = `${Math.round(Math.atan2(nx, nz) * 20)}:${Math.round(line * 10)}`;
    if (!lines.has(k)) lines.set(k, { nx, nz, tx, tz, line, list: [] });
    lines.get(k).list.push({ id: it.id, along, half: (face.w || 1) / 2 + 0.06 });
  }
  const out = [];
  for (const L of lines.values()) {
    L.list.sort((p, q) => p.along - q.along);
    let run = null;
    const end = () => {
      if (!run) return;
      const a0 = run[0].along - run[0].half, a1 = run[run.length - 1].along + run[run.length - 1].half, at = t => [L.nx * L.line + L.tx * t, L.nz * L.line + L.tz * t];
      const a = at(a0), b = at(a1), m = at((a0 + a1) / 2);
      out.push({ frames: run.map(q => q.id), a: a.map(r2), b: b.map(r2), x: r2(m[0]), z: r2(m[1]), len: r2(a1 - a0), facing: [r2(L.nx), r2(L.nz)] });
      run = null;
    };
    for (const q of L.list) { if (run && q.along - run[run.length - 1].along > WALL_GAP) end(); (run ||= []).push(q); }
    end();
  }
  out.sort((p, q) => Math.round(p.x) - Math.round(q.x) || Math.round(p.z) - Math.round(q.z) || p.facing[0] - q.facing[0] || p.facing[1] - q.facing[1]);   // (a partition's two faces: its west, then its east)
  return out.map((w, k) => ({ key: wallLabel(k), ...w }));
}
const r2 = v => Math.round(v * 100) / 100;
/** The k-th wall's letters: A … Z, AA, AB … */
export const wallLabel = k => (k < 26 ? String.fromCharCode(65 + k) : wallLabel(Math.floor(k / 26) - 1) + String.fromCharCode(65 + (k % 26)));
/** Walls named in a request: ["A", "C"] (or "A,C"), each a key artWalls gave; an Error naming the first that isn't. */
export function wallKeys(raw, walls) {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,]+/) : null;
  if (!list) return new Error('walls is a list of the floor\'s wall letters, e.g. ["A", "C"]');
  const keys = [...new Set(list.map(v => String(v).trim().toUpperCase()).filter(Boolean))];
  if (!keys.length) return new Error('Choose at least one wall');
  if (keys.length > 200) return new Error('Too many walls');
  for (const k of keys) if (!walls.some(w => w.key === k)) return new Error(`There is no wall ${k.slice(0, 4)} on that floor`);
  return keys;
}
/** Feedback on works (server/art/art.js react): a note's length; the reactions one person or agent leaves a day. */
export const FEEDBACK = Object.freeze({ noteMax: 500, perDay: 80, notesPerDay: 25 });
/** A work's id, a show's id: 16 hex. */
export const ART_ID = /^[0-9a-f]{16}$/;

/** The mat round a picture in a frame (m, each side at the least) and its colour; a frame of width × height shows the
 *  picture as large as fits inside it at the picture's own shape. → { w, h } of the picture (m). */
export const MAT = 0.06;
/** The mat of a frame item: an easel's canvas has hardly any; a float frame's work stands off its box by a gap. */
export const matOf = it => (INDOOR_SIGNS[it?.t]?.family === 'easel' ? 0.012 : it?.v === 'float' ? 0.05 : MAT);
/**
 * How frame item `it` shows work `img` (2026-12-03, the product owner: "the aspect ratio of the image should be the frame
 * aspect ratio, so that it makes sense when placed on the wall"): the frame takes the work's shape, as large as the item's
 * own size allows (its size is the space a work may take there) → { face (the frame's opening as drawn: w, h, y),
 * picture (w, h), mat }. A show hanging another work in it reshapes it for that work; the item itself never changes.
 */
export function shownFrame(it, img) {
  const box = signFace(it), m = matOf(it), p0 = fitInFrame(box, img, m);
  const face = signFace({ t: it.t, v: it.v, fw: p0.w + 2 * m, fh: p0.h + 2 * m });   // (to the centimetre, within its kind's sizes)
  return { face, picture: fitInFrame(face, img, m), mat: m };
}
export function fitInFrame(face, img, mat = MAT) {
  const W = Math.max(0.05, face.w - 2 * mat), H = Math.max(0.05, face.h - 2 * mat), a = img.w / img.h;
  return W / H > a ? { w: Math.round(H * a * 1000) / 1000, h: Math.round(H * 1000) / 1000 } : { w: Math.round(W * 1000) / 1000, h: Math.round((W / a) * 1000) / 1000 };
}
/** A frame's face resized to a picture's shape (fitting a work snugly), within the frame's limits: the same area as
 *  near as the limits allow. limits: { w: [a, b], h: [a, b] } (shared/signs.js signLimits). */
export function frameFor(face, img, limits, mat = MAT) {
  const a = img.w / img.h, area = Math.max(0.04, (face.w - 2 * mat) * (face.h - 2 * mat));
  let h = Math.sqrt(area / a), w = h * a;
  const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
  w += 2 * mat; h += 2 * mat;
  if (limits) {   // held to the limits, keeping the shape as near as the limits let it
    const s = Math.min(1, (limits.w[1]) / w, (limits.h[1]) / h); w *= s; h *= s;
    w = clamp(w, limits.w); h = clamp(h, limits.h);
  }
  return { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 };
}
/** A picture's size in words: "1600 × 1200 px (landscape, 4:3)". */
export function sizeWords(w, h) {
  const g = (a, b) => (b ? g(b, a % b) : a), d = g(w, h), r = w / h;
  const shape = Math.abs(r - 1) < 0.03 ? 'square' : r > 1 ? 'landscape' : 'portrait';
  const ratio = w / d <= 32 && h / d <= 32 ? `${w / d}:${h / d}` : `${r.toFixed(2)}:1`;
  return `${w} × ${h} px (${shape}, ${ratio})`;
}
