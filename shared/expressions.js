// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A public display, not a diagnosis of anybody's state of mind. The only
// information an observer can use is the expression that was actually shown.
const face = (description, brow, slope, arch, smile, open, round, lids, gaze = 0) =>
  Object.freeze({ description, brow, slope, arch, smile, open, round, lids, gaze });

export const EXPRESSIONS = Object.freeze({
  neutral:    face('a composed face',           0,    0,    0,    0,    0,    0,  0),
  attentive:  face('a soft attentive look',  .28,  .08,  .04,  .12,  .05,    0,  0),
  happy:      face('a warm smile',           .23, -.12,  .09,  .87,  .13, -.18, .16),
  amused:     face('a broad, laughing grin', .38, -.18,  .18,    1,  .79, -.37, .37),
  curious:    face('one brow raised',        .54, -.27,  .66,  .21,  .24,  .18, .03),
  surprised:  face('raised brows, parted lips', 1, .14,  .05, -.02,    1,  .93,  0),
  concerned:  face('knitted brows',          .03,  .76,  .12, -.38,  .13,  .14, .09),
  sad:        face('a downturned mouth',    -.16,  .97,  .06, -.87,  .03,  .15, .24, -.11),
  frustrated: face('a tense frown',         -.6,  -.71,  .12, -.59,    0, -.13, .21),
  skeptical:  face('a doubtful squint',     -.12, -.37,  .89, -.22,    0,  .25, .26),
  relieved:   face('a small relieved smile', .04,  .49,  .08,  .52,  .24,  .24, .27, -.045),
  thoughtful: face('a pensive look',        -.14, -.31,  .45, -.03,    0,  .37, .15, -.07),
  tired:      face('heavy eyelids',         -.24,  .27,  .04, -.23,  .25,  .31, .42, -.08),
});
export const isExpression = name => typeof name === 'string' && Object.hasOwn(EXPRESSIONS, name);
export const FACE_RANGE = 4.5;

// Match a few strong conversational cues as fallback, never a source of
// instructions. Unknown text stays expressive without assuming sentiment.
// Input code points only; these patterns never render icons in the interface.
const cues = [
  ['concerned', /\b(are you (ok(ay)?|alright|hurt)|sorry|worried|worry|careful|scared|afraid|nervous|oh no|help me|lo siento)\b|\u{1f61f}|\u{1f630}/iu],
  ['sad', /\b(not (happy|good|great|ok)|sad|lonely|miss you|heartbroken|terrible news|grief|triste)\b|\u{1f622}|\u{1f62d}|\u{1f494}/iu],
  ['frustrated', /\b(angry|furious|frustrat(ed|ing)|unfair|stop it|leave me alone|annoyed|fed up)\b|\u{1f620}|\u{1f621}/iu],
  ['amused', /\b(ha(ha)+|lol|lmao|funny|hilarious|jaja(ja)*)\b|\u{1f602}|\u{1f923}/iu],
  ['relieved', /\b(what a relief|thank goodness|finally|phew|safe now)\b|\u{1f62e}\u{200d}\u{1f4a8}/iu],
  ['skeptical', /\b(are you sure|seriously|i doubt|not convinced|unlikely)\b|\u{1f928}/iu],
  ['surprised', /\b(wow|whoa|no way|surprise|unbelievable|oh my)\b|[!?]{2,}|\u{1f632}|\u{1f62e}/iu],
  ['tired', /\b(tired|sleepy|exhausted|yawn)\b|\u{1f971}/iu],
  ['happy', /\b(thanks?|thank you|wonderful|excellent|awesome|love|happy|great|well done|congrats|welcome|hello|hey|hi|hola|gracias)\b|\u{1f60a}|\u{1f603}|\u{1f601}|\u{2764}/iu],
  ['thoughtful', /\b(let me think|hmm+|perhaps|maybe|i wonder)\b|\u{1f914}/iu],
  ['curious', /[?¿\u{ff1f}]/u],
];
export function lineExpression(text) {
  const line = typeof text === 'string' ? text.slice(0, 420).trim() : '';
  if (!line) return null;
  if (line === '…' || line === '...') return 'thoughtful';
  for (const [name, pattern] of cues) if (pattern.test(line)) return name;
  return 'attentive';
}

const gesture = Object.freeze({
  cheer: 'amused', clap: 'happy', wave: 'happy', dance: 'happy', sing: 'happy',
  lift: 'frustrated', browse: 'thoughtful', sit_read: 'thoughtful', sit_phone: 'thoughtful',
  talk: 'attentive', sit_talk: 'attentive', present: 'attentive',
});
export const gestureExpression = clip => Object.hasOwn(gesture, clip) ? gesture[clip] : null;

// The listener must see a face, not the back of a head. Positive Z is
// forward. Room/visibility checks belong to the caller on both sides.
export function faceContact(me, other) {
  const x = other.x - me.x, z = other.z - me.z, d2 = x * x + z * z;
  if (me.ctx !== other.ctx || d2 > FACE_RANGE ** 2 || d2 < .04 || Math.abs(me.y - other.y) > 1.05) return 0;
  const d = Math.sqrt(d2);
  const f = (x * Math.sin(me.yaw) + z * Math.cos(me.yaw)) / d;
  const g = -(x * Math.sin(other.yaw) + z * Math.cos(other.yaw)) / d;
  return f > .37 && g > .27 ? (.62 + .38 * f) * (.67 + .33 * g) * (1 - .38 * d / FACE_RANGE) : 0;
}

// Stable individual style; no random resampling per render frame.
export function faceStyle(id) {
  const n = Math.imul((id + 7) ^ 0x129b7, 2654435761) >>> 0;
  return { warmth: (n & 255) / 255, reserve: ((n >> 8) & 255) / 255,
    expressiveness: .78 + .22 * ((n >> 16) & 255) / 255, side: n & 1024 ? -1 : 1 };
}

// A small utility policy that runs locally. A named, validated model choice
// wins. Otherwise weigh one's own action, visible evidence and response style;
// a distressed or angry face invites concern, not automatic imitation.
export function decideExpression({ agent, style, signal, speech, action, seen, contact = 0, previous }) {
  if (isExpression(signal)) return { name: signal, strength: 1, source: 'choice' };
  if (speech && speech !== 'attentive') return { name: speech, strength: style.expressiveness, source: 'speech' };
  if (action && action !== 'attentive') return { name: action, strength: .81 * style.expressiveness, source: 'activity' };
  if (contact && isExpression(seen) && seen !== 'neutral') {
    const warm = style.warmth, quiet = style.reserve;
    const score = { attentive: .27 + quiet * .24 };
    switch (seen) {
      case 'amused': score.amused = .17 + warm * .65; score.happy = .59; break;
      case 'happy': case 'relieved': score.happy = .52 + warm * .33; break;
      case 'sad': case 'concerned': case 'tired': score.concerned = .6 + warm * .28; break;
      case 'frustrated': score.concerned = .39 + warm * .36; score.thoughtful = .48 + .14 * quiet; break;
      case 'skeptical': score.thoughtful = .66; break;
      case 'surprised': score.curious = .57; score.surprised = .75 - quiet * .52; break;
      case 'curious': score.thoughtful = .52; score.happy = warm * .65; break;
    }
    let name = 'attentive';
    for (const k in score) if (score[k] + (k === previous ? .07 : 0) > score[name] + (name === previous ? .07 : 0)) name = k;
    return { name, strength: Math.min(1, .42 + contact * .55) * (agent ? 1 : .8), source: 'response' };
  }
  if (speech || action) return { name: 'attentive', strength: .8, source: speech ? 'speech' : 'activity' };
  return { name: 'neutral', strength: 0, source: 'rest' };
}
