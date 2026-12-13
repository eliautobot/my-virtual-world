// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The v1 assets are baked at unit size, +X forward and Y up. Correct the bind once,
// before cloning the draw geometry, not per instance or per frame.
const done = new WeakSet();

// Half-span, projection along the folded body's neck line, start of head influence,
// and the wing-root cutoff in bind space. These differ even between the two raptors.
const flight = {
  eagle:  { span: 1,  nx: .38, ny: .93, collar: .46,  minX: -.25,  minY: .31 },
  hawk:   { span: .6, nx: .73, ny: .68, collar: .212, minX: -.155, minY: .185 },
  parrot: { span: .5, nx: .36, ny: .93, collar: .25,  minX: .015,  minY: .13 },
};

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Post-rotate around a joint in XZ (yaw) or XY (limbs); the recorded motion
// and the normal transforms follow the same rigid adjustment. Rows are 3x4.
function turn(rows, bones, bone, deg, x, z, dx = 0, dz = 0, lane = 8) {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  for (let i = 12 * bones.indexOf(bone); i < rows.length; i += 12 * bones.length) {
    for (let j = i; j < i + 4; j++) {
      const a = rows[j], b = rows[j + lane];
      rows[j] = c * a - s * b;
      rows[j + lane] = s * a + c * b;
    }
    rows[i + 3] += (1 - c) * x + s * z + dx;
    rows[i + lane + 3] += (1 - c) * z - s * x + dz;
  }
}

// Quantise cumulative weights so even a four-bone blend adds up to exactly 255.
function paint(s, w, i, a, f, b, g = 0, c = 0, h = 0, d = 0) {
  s[i] = a; s[i + 1] = b; s[i + 2] = c; s[i + 3] = d;
  const u = Math.round(255 * f), v = Math.round(255 * (f + g)), t = Math.round(255 * (f + g + h));
  w[i] = u; w[i + 1] = v - u; w[i + 2] = t - v; w[i + 3] = 255 - t;
}

function flippers({ model, bones }, { attributes }) {
  const p = attributes.position.array, s = attributes.aSkin.array, w = attributes.aWeight.array;
  const neck = bones.indexOf('neck'), head = bones.indexOf('head');
  const wing = bones.indexOf('wing.L'), arm = bones.indexOf('arm.L'), leg = bones.indexOf('leg.L'), finL = bones.indexOf('fin.L');
  for (let i = 0, j = 0; j < p.length; j += 3, i += 4) {
    const x = p[j], y = p[j + 1], z = p[j + 2], r = Math.abs(z), side = z < 0 ? 0 : 1;
    if (model === 'otter') {
      // The old forward cut assigned the tips of the forepaws to the head
      // and the hind toes to the belly. Keep the two paddles joined near the hips.
      if (x < -.14) continue;
      if (x < .13) {
        const back = smooth(-.127, -.247, y) * smooth(-.14, -.05, x) * smooth(.139, .031 + .051 * smooth(-.18, -.246, y), x);
        const left = smooth(.042, -.042, z);
        paint(s, w, i, leg, back * left, leg + 1, back * (1 - left), 0, 0, x < -.095 ? 1 : 0);
      } else {
        const limb = smooth(-.12, -.244, y) * smooth(.008, .04, r) * smooth(.15, .24, x);
        const n = smooth(.13, .343, x) * smooth(-.18, .008, y) * (1 - limb);
        const h = n * smooth(.14, .34, x);
        paint(s, w, i, arm + side, limb, head, h, neck, n - h);
      }
    } else if (model === 'alligator') {
      // The toes reach forward into the neck's X range, below the jaw.
      if (x < -.072 || x > .37) continue;
      const front = x > .11;
      const limb = smooth(.042, .099, r) * smooth(-.023, -.123, y) * (front ? smooth(.11, .17, x) * smooth(.39, .331, x) : smooth(.11, .055, x) * smooth(-.072, -.026, x));
      const n = smooth(.23, .33, x) * (1 - limb);
      const h = n * smooth(.29, .369, x);
      paint(s, w, i, (front ? arm : leg) + side, limb, head, h, neck, n - h, x < -.02 ? 1 : 0);
    } else if (model === 'seaturtle') {
      // Flippers extend below the shell rim. The rim itself must stay rigid.
      if (x < -.32 || x > .38) continue;
      const front = x > 0;
      const limb = smooth(.032, .143, r) * smooth(-.044, -.157, y) * (front ? smooth(.10, .245, x) : smooth(-.07, -.16, x) * smooth(-.32, -.22, x));
      const n = smooth(.23, .37, x) * (1 - limb);
      const h = n * smooth(.31, .40, x);
      paint(s, w, i, (front ? arm : leg) + side, limb, head, h, neck, n - h);
    } else if (model === 'manta') {
      // Keep the mouth off the leading edge of the ray's wings.
      if (x < -.12) continue;
      const reach = smooth(.076, .231, r) * smooth(-.12, .08, x);
      paint(s, w, i, wing + side, reach, head, smooth(.21, .34, x) * (1 - reach));
    } else if (model === 'dolphin') {
      // Fade in the new heading above the pectoral fins.
      if (x < .14) continue;
      const n = smooth(.14, .286, x) * smooth(-.154, -.067, y);
      const h = n * smooth(.21, .282, x);
      const fin = smooth(.075, .128, r) * smooth(-.042, -.136, y) * (1 - n);
      paint(s, w, i, head, h, neck, n - h, finL + side, fin);
    }
  }
}

// The eight chains meet in the centre. Blend neighbouring chains AND depth
// with triangular interpolation; the fourth weight anchors the central frill.
function tendrils({ attributes }) {
  const p = attributes.position.array, s = attributes.aSkin.array, w = attributes.aWeight.array;
  for (let i = 0, j = 0; j < p.length; j += 3, i += 4) {
    const x = p[j], y = p[j + 1], z = p[j + 2];
    if (y > -.13) continue;
    const angle = (8 + Math.atan2(-z, x) * 4 / Math.PI) % 8;
    const k = angle | 0, t = angle - k;
    const depth = smooth(-.25, -.51, y) + smooth(-.51, -.72, y), level = Math.min(1, depth | 0), f = depth - level;
    const a = 2 + k * 3 + level, b = 2 + ((k + 1) % 8) * 3 + level;
    const u = smooth(.005, .125, Math.sqrt(x * x + z * z));
    if (t + f < 1) paint(s, w, i, a, u * (1 - t - f), b, u * t, a + 1, u * f);
    else paint(s, w, i, b + 1, u * (t + f - 1), b, u * (1 - f), a + 1, u * (1 - t));
  }
}

function feathers({ model, bones }, { attributes }) {
  const p = attributes.position.array, s = attributes.aSkin.array, w = attributes.aWeight.array;
  const { span, nx, ny, collar, minX, minY } = flight[model];
  const left = bones.indexOf('shoulder.L'), right = bones.indexOf('shoulder.R'), head = bones.indexOf('head');
  for (let i = 0, j = 0; j < p.length; j += 3, i += 4) {
    const x = p[j], y = p[j + 1], z = p[j + 2], r = Math.abs(z) / span, wing = z < 0 ? left : right;
    if (model !== 'parrot' && x > -.065 && y < span * .31) {
      // The rear talons used to stay behind with the tail when the feet tucked.
      const toes = smooth(.125, .05, y / span);
      const foot = smooth(.23, .087, y / span) * (1 - toes);
      const shin = smooth(.31, .14, y / span) * (1 - toes - foot);
      paint(s, w, i, wing + 6, toes, wing + 5, foot, wing + 4, shin);
    } else if (y > minY && x > minX) {
      // The wrist flexes away from the elbow on the upstroke. Give the
      // flight feathers a continuous hinge rather than a hard bone boundary.
      const face = smooth(collar, collar + span * .34, x * nx + y * ny);
      const reach = smooth(.11, .23, r) * smooth(.25, .39, y / span);
      const outer = r >= .48, joint = outer ? wing + 1 : wing;
      const bend = outer ? smooth(.48, .78, r) : smooth(.29, .48, r);
      paint(s, w, i, joint + 1, reach * bend, joint, reach * (1 - bend), head, (1 - reach) * face);
    }
  }
}

// These envelopes are for the named v1 rigs only, including their packed bone order.
// Reject unknown layouts rather than mistaking a different export for these joints.
function supports({ model, rig, bones }) {
  if (!Array.isArray(bones) || bones[0] !== 'root') return false;
  const pair = name => bones.includes(name + '.L') && bones[bones.indexOf(name + '.L') + 1] === name + '.R';
  if (model === 'jellyfish') return rig === 'mvw-jelly-v1' && bones[2] === 't0_0' && bones[25] === 't7_2';
  if (!bones.includes('head')) return false;
  if (Object.hasOwn(flight, model)) {
    return rig === 'mvw-bird-v1' && ['L', 'R'].every(side => {
      const start = bones.indexOf('shoulder.' + side);
      return ['shoulder', 'elbow', 'wrist', 'thigh', 'shin', 'tarsus', 'toes'].every((part, i) => bones[start + i] === part + '.' + side);
    });
  }
  if (rig !== 'mvw-swimmer-v1') return false;
  if (model === 'manta') return pair('wing');
  if (!bones.includes('neck')) return false;
  if (model === 'dolphin') return pair('fin');
  return (model === 'seaturtle' || (bones[1] === 'hips' && (model === 'otter' || model === 'alligator'))) && pair('arm') && pair('leg');
}

export function trimSwimmer(man, rows, lods) {
  if (!man || !rows || done.has(rows) || !supports(man) || rows.length !== man.bones.length * 12 * man.anim?.frames) return false;
  if (!lods?.length || !lods.every(g => g?.attributes?.position?.array && g.attributes.aSkin?.array && g.attributes.aWeight?.array)) return false;
  const { model, bones } = man;
  if (model === 'otter') {
    // Measured from the eyes to the nose, not the off-centre bind-space skull.
    turn(rows, bones, 'head', 28, .491, .036, .026, -.036);
    turn(rows, bones, 'neck', 14, .35, .03, .005, -.057);
    for (const side of ['L', 'R']) turn(rows, bones, 'leg.' + side, 28, -.065, -.135, .036, .013, 4);
  } else if (model === 'dolphin') {
    turn(rows, bones, 'head', 15, .177, 0);
    turn(rows, bones, 'neck', 7.5, .14, 0);
  } else if (model === 'hawk' || model === 'eagle') {
    const size = flight[model].span;
    for (const clip of [man.clips?.fly, man.clips?.glide]) {
      if (!clip) continue;
      const data = rows.subarray(clip.start * bones.length * 12, (clip.start + clip.frames) * bones.length * 12);
      for (const part of ['tarsus.L', 'toes.L', 'tarsus.R', 'toes.R']) turn(data, bones, part, -9, -.094 * size, -.11 * size, 0, .09 * size, 4);
    }
  }
  for (const g of lods) {
    if (model === 'jellyfish') tendrils(g);
    else if (man.rig === 'mvw-bird-v1') feathers(man, g);
    else flippers(man, g);
  }
  done.add(rows);
  return true;
}
