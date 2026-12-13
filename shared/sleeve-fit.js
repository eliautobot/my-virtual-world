// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bind-space tailoring for the Forma arms. Apply once to a top, not to
// skin or the pose. Both the builder and the resident loader use this field.
function smooth(a, b, t) {
  t = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Volume belongs to the cut. A gathered cuff, a rolled sleeve and a
// straight shirt should not all conform to the arm like a compression suit.
export function sleeveStyle(name = '', reduced = false) {
  if (/armo[u]?r|cuirass|pauldron|plate mail/i.test(name)) return null;
  return {
    reduced,
    fitted: /\b(?:tee|polo)\b/i.test(name),
    gathered: /balloon|puff|bishop|billow|cloud|lantern/i.test(name),
    rolled: /rolled|pushed/i.test(name),
    outer: /jacket|coat|blazer|cardigan|trench|overshirt|parka|hoodie|flight/i.test(name),
  };
}

// Relative to the arm, not to the origin. Use the upper-arm axis, then
// ease into the forearm axis across the bend rather than making a step
// at the elbow. Lengths below are metres on the reference adult bind.
function sideFit(a, e, h, arm, sign, female, weightUnit) {
  const upper = a[1] - e[1], lower = e[1] - h[1];
  const unit = upper / (female ? .232 : .239);
  if (!(upper > .05 && lower > .05)) return () => {};
  const ux = (e[0] - a[0]) / upper, uz = (e[2] - a[2]) / upper;
  const fx = (h[0] - e[0]) / lower, fz = (h[2] - e[2]) / lower;
  return (p, v, ids, weights, o, style) => {
    const height = a[1] - p[v + 1], down = height - upper;
    if (height < -.094 * unit || down > 1.18 * lower) return;
    const t = down < 0 ? height / upper : 1 + down / lower;
    let attached = 0;
    for (let k = o; k < o + 4; ++k) {
      if (ids[k] >= arm && ids[k] <= arm + 2) attached += weights[k];
    }
    const side = sign * (p[v] - a[0]) / unit;
    const socket = smooth(-.064, .027, side) * (1 - smooth(.04, .49, t));
    const zone = Math.max(socket, smooth(.12, .83, attached / weightUnit));
    if (!zone) return;
    const bend = smooth(.72, 1.28, t);
    const sx = ux + (fx - ux) * bend, sz = uz + (fz - uz) * bend;
    // Skin sections have their centre slightly behind the joint axis;
    // the forearm narrows from the elbow fold to the wrist.
    const wrist = smooth(1.24, 1.94, t);
    const elbow = smooth(.58, 1.08, t) * (1 - smooth(1.16, 1.78, t));
    // The bind skeleton sits 3–4 mm to one side of the skin. Do not
    // mirror this offset or one elbow gets less clearance than the other.
    const offset = female ? .004 : .003 * (1 - wrist);
    const dx = (p[v] - e[0] - sx * down) / unit + offset;
    const dz = (p[v + 2] - e[2] - sz * down) / unit + .005 + (female ? .009 : .006) * elbow - (female && sign < 0 ? .005 : 0);
    // Project onto the plane across the arm. Do not pull the cuffs
    // towards the elbow, or move the hand when the elbow flexes.
    const dy = (dx * sx + dz * sz) / (1 + sx * sx + sz * sz);
    const x = dx - sx * dy, z = dz - sz * dy;
    const cap = 1 - smooth(.015, .49, t);
    const flex = smooth(.69, 1.09, t) * (1 - smooth(1.31, 1.75, t));
    // A reduced mesh needs some slack where longer edges span the bend.
    const ease = (style.reduced ? .0015 + .003 * flex : 0) + (style.fitted ? .005 : 0);
    const rx = ease + (female ? .042 : .050) + (female ? .006 : .001) * flex + (female ? .009 : .015) * cap - (female ? .016 : .021) * wrist;
    const rz = ease + (female ? .054 : .061) + .018 * cap - (female ? .021 : .023) * wrist - .004 * elbow;
    const r = Math.sqrt((x / rx) ** 2 + (z / rz) ** 2);
    if (r <= 1) return;
    // Only take up spare room. Suppress the correction at the inside
    // of the armhole (the sleeve meets the chest there) and keep a soft
    // roll around the shoulder rather than cinching it into the joint.
    const gate = smooth(-.35, .05, t) * (1 - smooth(2.02, 2.18, t));
    const inner = smooth(-.05, .035, side) * (1 - smooth(.16, .64, t)) + smooth(.16, .64, t);
    const gather = style.gathered ? .32 * smooth(.14, .56, t) * (1 - smooth(1.59, 1.97, t)) : 0;
    const rim = style.rolled ? .13 * smooth(.55, .95, t) * (1 - smooth(1.16, 1.5, t)) : 0;
    const taper = (female ? .02 : .08) * smooth(.58, 1.28, t);
    const amount = (style.outer ? .71 : .735) + taper - gather - rim;
    const k = unit * amount * gate * inner * zone * (1 - 1 / r);
    p[v] -= k * x;
    p[v + 1] -= k * dy;
    p[v + 2] -= k * z;
  };
}

export function sleeveFit(J, female, weightUnit = 255) {
  const left = sideFit(J[15], J[16], J[17], 15, 1, female, weightUnit);
  const right = sideFit(J[42], J[43], J[44], 42, -1, female, weightUnit);
  return (p, v, ids, weights, o, style) => {
    if (!style) return;
    (p[v] > J[38][0] ? left : right)(p, v, ids, weights, o, style);
  };
}
