// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Correct the imported skins once per model, not per animal. Work on the private arrays before
// instancing; keep the original texture dimensions, vertex count and four bone slots.
const steps = { chicken: [.205, .395], rooster: [.256, .49], flamingo: [.61] };
const ease = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** A toe used to pass through the floor on the FORWARD stroke. Give it a flat, stationary contact
 *  patch, rolling into a lifted recovery. Zero relative speed at the apex isn't enough: the two
 *  ends of the recovery must meet the backward speed of the stance. */
function birdSteps(man, data, lengths) {
  for (const side of ['L', 'R']) {
    const toe = man.bones.indexOf('toes.' + side);
    for (const [i, stride] of lengths.entries()) {
      const clip = i ? man.clips.run : man.clips.walk;
      clip.stride = stride;
      const mid = (i ? 6 : 11) / 32, stance = (i ? 10 : 18) / 32;
      for (let j = 0; j < clip.frames; j++) {
        const a = ((clip.start + j) * man.anim.bones + toe) * 12;
        const t = (j / clip.frames + (side === 'R' ? .5 : 0) - mid + stance / 2 + 1) % 1;
        const swing = Math.max(0, (t - stance) / (1 - stance));
        const x = stride * (.5 * stance - t + ease(swing));
        const y = man.height * (i ? .105 : .07) * Math.sin(Math.PI * swing) ** 1.45;
        // The rig is authored in model coordinates; keep the lateral stance width.
        const dx = x - data[a + 3], dy = y - data[a + 7];
        for (let n = 0; n < 12; n++) data[a + n] = n % 5 === 0 ? 1 : 0;
        data[a + 3] = x; data[a + 7] = y;
        for (let n = 1; n <= 2; n++) {
          const w = n === 1 ? .7 : .22;
          data[a - n * 12 + 3] += w * dx; data[a - n * 12 + 7] += w * dy;
        }
      }
    }
  }
}

// Preserve the strongest remaining influences and the exact byte sum, including when
// the target bone was missing and we need to reclaim the lightest of four slots.
function bindTo(s, w, k, bone, keep) {
  let sum = 0;
  for (let j = k; j < k + 4; j++) {
    if (s[j] === bone) continue;
    w[j] = Math.round(w[j] * keep); sum += w[j];
  }
  let slot = k;
  for (let j = k; j < k + 4; j++) {
    if (s[j] === bone) { slot = j; break; }
    if (w[j] < w[slot]) slot = j;
  }
  if (s[slot] !== bone) sum -= w[slot];
  s[slot] = bone; w[slot] = Math.max(0, 255 - sum);
}

// Both tiger coats use a head sculpted looking 33° to the right. The auto-rig attached
// the chin and one cheek to the neck, so even a neutral gait pulled the jaw sideways.
// Measure along the sculpt's own forward axis. Carry the entire muzzle with the skull,
// feathering through the ruff and throat, clear of the raised shoulder.
function bindTigerFace(man, g) {
  const { position, aSkin, aWeight } = g.attributes, p = position.array;
  const head = man.bones.indexOf('head'), locked = new Uint8Array(position.count);
  const angle = 33 * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  for (let v = 0; v < position.count; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    if (y <= .53 || x <= .36) continue;
    const forward = x * c + z * s;
    const face = ease((forward - .27) / .27) * ease((y - .53) / .19) * ease((x - .36) / .12);
    // Let the throat borrow weight from the face, never the reverse.
    if (face === 1) locked[v] = 1;
    if (face > 0) bindTo(aSkin.array, aWeight.array, v * 4, head, 1 - face);
  }
  return locked;
}

// Assign the sole to the distal bone, feathering into the pastern above it. A paw formerly blended
// with the shin could slide or fold even though its authored contact point was perfectly stationary.
function bindSoles(man, g) {
  const { position, aSkin, aWeight } = g.attributes;
  const p = position.array, s = aSkin.array, w = aWeight.array;
  const feet = man.feet ? Object.values(man.feet) : null;
  // Bear pads extend all the way to the back of the heel. The automatic rig painted
  // even the sole with elbow weights, pulling the back of the foot under the floor.
  const pad = man.model === 'bear' ? .091 : .027;
  const blend = man.model === 'bear' ? .094 : .058;
  const toes = feet ? null : ['L', 'R'].map(side => man.bones.indexOf('toes.' + side));
  for (let v = 0; v < position.count; v++) {
    const h = p[3 * v + 1] / man.height;
    if (h >= pad + blend) continue;
    const x = p[3 * v], z = p[3 * v + 2], k = v * 4;
    let bone = toes ? toes[z < 0 ? 0 : 1] : 0;
    if (feet) {
      let best = Infinity;
      for (const [i, r] of feet) {
        const d = (x - r[0] + (man.model === 'bear' ? .16 : 0)) ** 2 + (z - r[2]) ** 2;
        if (d < best) { best = d; bone = i; }
      }
    }
    const keep = ease((h - pad) / blend);
    bindTo(s, w, k, bone, keep);
  }
}

/** Diffuse abrupt shoulder/flank and mane/chest seams across connected faces. Weld UV splits by
 *  bind position, not by proximity: the opposite leg, antlers and tail can be very close. */
function soften(man, g, locked) {
  const { position, aSkin, aWeight } = g.attributes;
  const p = position.array, s = aSkin.array, w = aWeight.array, count = position.count;
  const faces = g.index.array, weld = new Map(), ids = new Uint32Array(count);
  const start = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    const key = (Math.round(p[k] * 1e4) * 131072 + Math.round(p[k + 1] * 1e4)) * 131072 + Math.round(p[k + 2] * 1e4);
    const v = weld.get(key);
    ids[i] = v ?? i;
    if (v == null) weld.set(key, i);
  }
  for (let i = 0; i < faces.length; i++) start[ids[faces[i]] + 1] += 2;
  for (let i = 1; i <= count; i++) start[i] += start[i - 1];
  const neighbours = new Uint32Array(faces.length * 2), cursor = start.slice();
  for (let i = 0; i < faces.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = ids[faces[i + k]];
      neighbours[cursor[v]++] = ids[faces[i + (k + 1) % 3]] * 4;
      neighbours[cursor[v]++] = ids[faces[i + (k + 2) % 3]] * 4;
    }
  }
  const src = s.slice(), weights = w.slice(), sums = new Float32Array(man.bones.length);
  const touched = new Uint8Array(sums.length);
  for (let pass = 0; pass < 4; pass++) {
    if (pass) { src.set(s); weights.set(w); }
    for (let v = 0; v < count; v++) {
      const lo = start[v], hi = start[v + 1];
      if (locked?.[v] || hi === lo || p[v * 3 + 1] < .07 * man.height) continue;
      let n = 0;
      for (let i = lo; i <= hi; i++) {
        const k = i === hi ? v * 4 : neighbours[i], factor = i === hi ? .46 * (hi - lo) : 1;
        for (let j = k; j < k + 4; j++) {
          if (!weights[j]) continue;
          const b = src[j];
          if (!sums[b]) touched[n++] = b;
          sums[b] += weights[j] * factor;
        }
      }
      if (n === 1) { sums[touched[0]] = 0; continue; }
      const k = v * 4;
      let total = 0;
      for (let i = 0; i < Math.min(4, n); i++) {
        let a = i;
        for (let j = i + 1; j < n; j++) if (sums[touched[j]] > sums[touched[a]]) a = j;
        const b = touched[a]; touched[a] = touched[i]; touched[i] = b;
        s[k + i] = b; total += sums[b];
      }
      let left = 255;
      for (let j = 3; j >= 1; j--) {
        w[k + j] = j < n ? Math.round(sums[s[k + j]] * 255 / total) : 0;
        left -= w[k + j];
      }
      w[k] = left;
      for (let j = 0; j < n; j++) sums[touched[j]] = 0;
    }
  }
  for (let v = 0; v < count; v++) if (ids[v] !== v) {
    const k = ids[v] * 4;
    s.copyWithin(v * 4, k, k + 4); w.copyWithin(v * 4, k, k + 4);
  }
}

// Belly clearance in bind metres; the heavy builds have almost no daylight between fore and
// hind limbs. Keep the belly on the spine as the limbs pass one another in a gallop.
const belly = { deer: .62, elderdeer: .80, cow: .56, sheep: .30, horse: .86, goat: .29,
  wolf: .43, tiger: .46, whitetiger: .46, boar: .27, bull: .46, bear: .24, moose: 1.12, fox: .22 };
function flank(man, g) {
  const { position, aSkin, aWeight } = g.attributes;
  const p = position.array, s = aSkin.array, w = aWeight.array, f = man.feet;
  const front = (f.LF[1][0] + f.RF[1][0]) / 2, rear = (f.LH[1][0] + f.RH[1][0]) / 2;
  const width = (f.RF[1][2] + f.RH[1][2] - f.LF[1][2] - f.LH[1][2]) / 4;
  const low = belly[man.model];
  const limb = man.bones.map(k => /^(scap|shoulder|elbow|hip|stifle|hock|knee)\./.test(k));
  for (let i = 0; i < position.count; i++) {
    const y = p[3 * i + 1] / low;
    if (y < .65) continue;
    const u = (p[3 * i] - rear) / (front - rear), z = Math.abs(p[3 * i + 2]) / width;
    const core = Math.max(1 - ease((z - .28) / .62), 1 - ease((Math.abs(u - .42) - .08) / .27));
    const t = Math.max(core * ease((y - .65) / .43), .79 * ease((y - .98) / .89));
    if (!t) continue;
    const spine = u < .08 ? 0 : u < .49 ? 1 : u < .78 ? 2 : 3;
    let slot = i * 4, sum = 0;
    for (let j = i * 4; j < i * 4 + 4; j++) {
      if (limb[s[j]]) {
        const n = Math.round(t * w[j]);
        w[j] -= n; sum += n;
      }
      if (s[j] === spine || (s[slot] !== spine && w[j] < w[slot])) slot = j;
    }
    if (sum) { s[slot] = spine; w[slot] += sum; }
  }
}

// Some baked forefeet turn more than 250° under the wrist in recovery. Unwrap past -π, then
// soften the excess angle around the pastern, preserving rigid rotations and all stance keys.
function recover(man, data) {
  const cat = ['tiger', 'whitetiger', 'wolf', 'bear', 'fox'].includes(man.model);
  const limit = cat ? 1.42 : 2.05;
  const c = man.clips.run;
  for (const [bone, r] of [man.feet.LF, man.feet.RF]) {
    for (let j = 0; j < c.frames; j++) {
      const k = ((c.start + j) * man.anim.bones + bone) * 12;
      const pitch = Math.atan2(data[k + 4], data[k]);
      const fold = pitch > Math.PI / 2 ? Math.PI * 2 - pitch : -pitch;
      const extra = Math.max(0, fold - limit + .5);
      const correction = extra - .5 * Math.tanh(2 * extra);
      if (!correction) continue;
      // Distal, pastern and carpus share the unwind. Leave the elbow's forward reach alone.
      for (let n = 0; n <= 2; n++) {
        const a = k - n * 12, angle = correction * (n === 2 ? .28 : n === 1 ? .72 : 1);
        const cs = Math.cos(angle), sn = Math.sin(angle);
        const px = r[0] - .05 * man.height, py = (.048 + .05 * n) * man.height;
        for (let b = 0; b < 3; b++) {
          const x = data[a + b], y = data[a + b + 4], v = b === 0 ? px : b === 1 ? py : r[2];
          data[a + b] = cs * x - sn * y; data[a + b + 4] = sn * x + cs * y;
          data[a + 3] += v * (x - data[a + b]); data[a + 7] += v * (y - data[a + b + 4]);
        }
      }
    }
  }
}

// At rest the long outer flight feathers used to fold through the opposite flank. Tuck the fan
// backwards along its own side, carried by the animated chest. Running poultry still flap.
const folded = { duck: [-.018, .102, .48, .51], swan: [-.07, .205, .40, .79],
  flamingo: [-.095, .157, .40, .49], chicken: [.08, .095, .52, .62],
  rooster: [.11, .133, .57, .61] };
export function tuck(man, data, clips) {
  const [x, z, length, drop] = folded[man.model];
  const body = man.bones.indexOf('chest');
  for (const clip of clips) {
    for (let j = 0; j < clip.frames; j++) {
      const k = (clip.start + j) * man.anim.bones * 12, chest = k + body * 12;
      for (const sign of [-1, 1]) {
        const start = k + man.bones.indexOf(sign < 0 ? 'shoulder.L' : 'shoulder.R') * 12;
        for (let b = start; b < start + 36; b += 12) {
          for (let n = 0; n < 12; n += 4) {
            const a = chest + n, X = data[a], Y = data[a + 1], Z = data[a + 2];
            data[b + n] = .24 * X + .51 * sign * Z;
            data[b + n + 1] = Y;
            data[b + n + 2] = -sign * (length * X + drop * Y + .12 * sign * Z);
            data[b + n + 3] = data[a + 3] + (X - data[b + n]) * x + (Z - data[b + n + 2]) * z * sign;
          }
        }
      }
    }
  }
}

// Keep the whole sole above the floor, not just the tip named in the manifest. The outside
// edge of a rolling hoof can be several centimetres below that point. Give the returning foot
// clearance as it changes direction; never pull down a genuinely airborne paw.
function floorClearance(man, data, g) {
  const { position, aSkin, aWeight } = g.attributes;
  const p = position.array, skin = aSkin.array, weights = aWeight.array;
  const nb = man.anim.bones, h = man.height;
  const feet = man.feet ? Object.values(man.feet) : ['L', 'R'].map(side => [man.bones.indexOf('toes.' + side)]);
  for (const [bone, tip] of feet) {
    const sole = [];
    for (let v = 0; v < position.count; v++) {
      if (p[3 * v + 1] > .068 * h) continue;
      for (let j = v * 4; j < v * 4 + 4; j++) {
        if (skin[j] === bone && weights[j] > 170) sole.push(v * 3);
      }
    }
    if (!sole.length) continue;
    // The wader's right toes are 15 mm above the left in bind. Seat both fans independently
    // when constructing the step, keeping the full height of the recovery stroke.
    const bindY = tip ? 0 : sole.reduce((y, k) => Math.min(y, p[k + 1]), Infinity);
    for (const clip of [man.clips.rest, man.clips.walk, man.clips.trot, man.clips.run]) {
      if (!clip) continue;
      const first = (clip.start * nb + bone) * 12;
      const X = a => data[a] * tip[0] + data[a + 2] * tip[2] + data[a + 3];
      for (let j = 0; j < clip.frames; j++) {
        const a = first + 12 * nb * j;
        let low = Infinity;
        for (const k of sole) {
          low = Math.min(low, data[a + 4] * p[k] + data[a + 5] * p[k + 1] + data[a + 6] * p[k + 2] + data[a + 7]);
        }
        let clearance = 0;
        if (tip && clip.stride) {
          const q = first + 12 * nb * ((j + 1) % clip.frames);
          const r = first + 12 * nb * ((j + clip.frames - 1) % clip.frames);
          const slip = Math.abs(1 + (X(q) - X(r)) * clip.frames / (2 * clip.stride));
          clearance = h * .017 * ease((slip - .09) / .75);
        }
        const extra = !tip && clip.stride ? -bindY : 0;
        if (low < clearance || extra) {
          const lift = Math.min(.045 * h, Math.max(extra, clearance - low));
          data[a + 7] += lift;
          data[a - 12 + 7] += lift * .71;
          data[a - 24 + 7] += lift * .26;
        }
      }
    }
  }
}

export function conditionStride(man, data, lods) {
  const lengths = steps[man.model];
  if (!lengths && !belly[man.model]) return false;
  if (lengths) { birdSteps(man, data, lengths); tuck(man, data, [man.clips.rest, man.clips.walk]); }
  else recover(man, data);
  for (const g of lods) {
    if (!lengths) flank(man, g);
    const locked = man.model === 'tiger' || man.model === 'whitetiger' ? bindTigerFace(man, g) : null;
    soften(man, g, locked);
    bindSoles(man, g);
  }
  floorClearance(man, data, lods[0]);
  return true;
}

// Worker-safe views onto the model's original buffer. The catch display and swimmer assets never
// enter this path. The binary on disk and in the HTTP cache is unchanged.
export const groundRig = man => !!(steps[man.model] || belly[man.model]);
export function fitStride(man, buf) {
  const { offset, bones, frames } = man.anim;
  const lods = man.lods.map(l => ({
    attributes: {
      position: { count: l.verts, array: new Float32Array(buf, l.pos, l.verts * 3) },
      aSkin: { array: new Uint8Array(buf, l.skin, l.verts * 4) },
      aWeight: { array: new Uint8Array(buf, l.weight, l.verts * 4) },
    },
    index: { array: new (l.indexType === 'u16' ? Uint16Array : Uint32Array)(buf, l.index, l.tris * 3) },
  }));
  conditionStride(man, new Float32Array(buf, offset, frames * bones * 12), lods);
  return buf;
}
