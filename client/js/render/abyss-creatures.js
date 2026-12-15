// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One skinned surface and a second draw for the photophores. All parts are built in
// their own bone's coordinates; the bind transforms are deliberately identities.
import * as THREE from 'three';

const { sin, cos, PI, sqrt } = Math, TAU = 2 * PI;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const forward = vec(0, 0, 1);
const ink = 0x130f24, ivory = 0xffd5a7, aqua = 0x54fff1, ember = 0xff5616;

class Skin {
  positions = [];
  colors = [];
  joints = [];
  faces = [[], []];
  bones = [];
  motion = [];
  tint = new THREE.Color();

  joint(parent, x = 0, y = 0, z = 0) {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    b.slot = this.bones.push(b) - 1;
    if (parent) parent.add(b);
    return b;
  }

  vertex(b, x, y, z, color, light = 1) {
    this.positions.push(x, y, z);
    this.joints.push(b.slot, 0, 0, 0);
    this.tint.setHex(color).multiplyScalar(light).toArray(this.colors, this.colors.length);
    return this.positions.length / 3 - 1;
  }

  // A latitude can also be a single pole, avoiding slivers at the ends.
  join(a, b, glow = false) {
    const f = this.faces[Number(glow)], n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (a.length > 1) f.push(a[i], a[j], b[i] ?? b[0]);
      if (b.length > 1) f.push(a[j] ?? a[0], b[j], b[i]);
    }
  }

  // Cross sections [distance, offset X, offset Y, radius X, radius Y, colour],
  // along +Z, or along +Y (where the second offset is Z).
  loft(b, rows, n, vertical = false, glow = false, paint) {
    let last;
    for (const [d, x, y, rx, ry, color] of rows) {
      const ring = [];
      for (let i = 0; i < (rx ? n : 1); i++) {
        const a = TAU * i / n, u = x + rx * cos(a), v = ry * sin(a);
        const light = paint ? paint(a, d) : 1;
        ring.push(vertical ? this.vertex(b, u, d, y - v, color, light)
          : this.vertex(b, u, y + v, d, color, light));
      }
      if (last) this.join(last, ring, glow);
      last = ring;
    }
  }

  oval(b, x, y, z, rx, ry, rz, color, n = 8, glow = false) {
    const rows = [], m = Math.ceil(n / 2);
    for (let j = 0; j <= m; j++) {
      const a = PI * j / m, r = j === m ? 0 : sin(a);
      rows.push([z - rz*cos(a), x, y, rx*r, ry*r, color]);
    }
    this.loft(b, rows, n, false, glow);
  }

  finish(span, heightOffset = 0) {
    const group = new THREE.Group(), g = new THREE.BufferGeometry();
    const weights = new Float32Array(this.joints.length);
    for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joints, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    const [skin, glow] = this.faces;
    g.setIndex(skin.concat(glow));
    g.addGroup(0, skin.length, 0);
    g.addGroup(skin.length, glow.length, 1);
    g.computeVertexNormals();
    const coat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .48, emissive: 0x100b1b,
    });
    const lights = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = new THREE.SkinnedMesh(g, [coat, lights]);
    for (const b of this.bones) if (!b.parent) mesh.add(b);
    const rig = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    mesh.bind(rig, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(vec(), span * .78);
    mesh.position.y = heightOffset;
    group.add(mesh);
    const motions = this.motion;
    group.userData.span = span;
    group.userData.animate = (t, excitement = 0) => {
      for (const pose of motions) pose(t, excitement);
      lights.color.setScalar(1.15 + .65*excitement + .22*sin(t*2.4));
    };
    group.userData.dispose = () => {
      rig.dispose();
      g.dispose();
      coat.dispose();
      lights.dispose();
    };
    group.userData.animate(0);
    group.updateMatrixWorld(true);
    return group;
  }
}

// Dark limbal ring, radiant iris, expanding slit and a pair of corneal glints.
function eye(m, parent, side, x, y, z, r, angle, iris, slit) {
  const b = m.joint(parent, side*x, y, z);
  b.rotation.y = side*angle;
  m.oval(b, 0, 0, 0, r, .96*r, .82*r, ink, 16);
  m.oval(b, 0, 0, .47*r, .79*r, .73*r, .41*r, iris, 16, true);
  const pupil = m.joint(b, 0, 0, .79*r);
  m.oval(pupil, 0, 0, 0, .64*r, (slit ? .21 : .57)*r, .17*r, 0x050618, 14);
  m.oval(b, -.24*r, .23*r, .91*r, .115*r, .115*r, .065*r, 0xe3ffff, 8, true);
  m.oval(b, .22*r, -.15*r, .95*r, .042*r, .042*r, .03*r, ivory, 6, true);
  m.motion.push((t, e) => {
    pupil.scale.y = .94 + .09*sin(1.8*t) + (slit ? .9 : .2)*e;
    b.rotation.y = side*(angle - .15*e) + .085*sin(.94*t);
  });
}

// Each arm is a straight tapered sleeve in bind space. Integrate the changing
// tangent, rather than displacing a curve, to keep the suckers a fixed distance apart.
function arm(m, squid, index, club = false) {
  const n = club ? 34 : squid ? 21 : 29, sides = 10;
  const length = club ? 9.3 : squid ? 4.35 + .43*cos(index*2) : 6.2 + .38*sin(index*4);
  const phi = club ? index*2.32 : TAU*(index + .5)/8;
  const phase = index*2.41, step = length/n;
  const spread = club ? .29 : .63;
  const base = squid ? vec(-sin(phi)*spread, cos(phi)*spread, -.23) : vec(sin(phi)*.68, -.05, cos(phi)*.68);
  const joints = [];
  let last;
  for (let i = 0; i <= n; i++) {
    const u = i/n, z = i*step, b = m.joint();
    joints.push(b);
    const radius = club ? .13 - u*.05 + .19*sin(Math.max(0,u-.7)*PI/.3)
      : (squid ? .31 : .51)*(1-u)**1.23 + .023;
    const ring = [];
    for (let j = 0; j < (i === n ? 1 : sides); j++) {
      const a = TAU*j/sides, h = sin(a);
      const tone = h < -.5 ? (squid ? 0xffcea4 : 0xf7a482)
        : h < 0 ? (squid ? 0xd84a46 : 0xdc548c) : (squid ? 0x982442 : 0x712786);
      const r = i === n ? 0 : radius;
      ring.push(m.vertex(b, r*cos(a), r*h, z, tone, .87 + .21*sin(2*i+j) + .15*h));
    }
    if (last) m.join(last, ring);
    last = ring;
    if (i > 1 && i < n-1 && i%3 === 0) {
      m.oval(b, 0, .94*radius, z, .2*radius, .09*radius, .29*radius,
        squid ? 0xff8654 : aqua, 6, true);
    }
    if (club ? i < 25 || i > n-2 : i < 2 || i > n-4 || i%2) continue;
    for (const s of [-1, 1]) {
      const x = s*.39*radius, r = .34*radius;
      m.loft(b, [[-1.06*radius, x, z, 0, 0, 0x63183c],
        [-1.22*radius, x, z, r*.65, r*.65, 0xf59170],
        [-1.18*radius, x, z, r, r, ivory],
        [-.78*radius, x, z, .7*r, .7*r, 0xba4663]], 6, true);
    }
  }
  const p = vec(), dir = vec(), prev = vec();
  m.motion.push((t, e) => {
    p.copy(base);
    for (let i = 0; i <= n; i++) {
      const b = joints[i], u = i/n, wave = sin(t*1.41 + phase - 7*u);
      const curl = Math.max(0, (u-.63)/.37)**1.55;
      if (squid) {
        const reach = club ? .12 : .45;
        const amplitude = club ? .28*Math.min(1,u*2) : .24+.1*e;
        const tilt = reach*(1-.32*e) + amplitude*wave - curl*(club ? .73 : 1.6+.74*sin(t+phase));
        b.rotation.set(-tilt, .21*Math.min(1,u*2)*sin(phase+t-6*u), phi, 'ZXY');
      } else {
        const lift = -.94 + .93*sin(PI*Math.min(1, u*2.2)/2) + (.36+.24*e)*wave
          + curl*(3.55 + 1.65*sin(.8*t+phase) + .65*e);
        b.rotation.set(-lift, phi + .29*u*sin(t + phase - 5*u), u*.98*cos(phase+t*.66), 'YXZ');
      }
      dir.copy(forward).applyQuaternion(b.quaternion);
      if (i) p.addScaledVector(prev, step*.5).addScaledVector(dir, step*.5);
      b.position.copy(p).addScaledVector(dir, -step*i);
      prev.copy(dir);
    }
  });
}

function octopus(m) {
  const b = m.joint();
  // A pear-shaped mantle leaning back over a broad skirt.
  m.loft(b, [
    [-.88,0,0,0,0,0xff9a83], [-.68,0,0,1.04,1.04,0xd55374],
    [-.34,0,0,1.36,1.34,0x943585], [.07,0,0,1.2,1.19,0x772370],
    [.57,0,.09,1.04,1.11,0xb44284], [.92,0,-.06,1.1,1.15,0x9b2c72],
    [1.31,0,-.28,1.23,1.36,0x602470], [1.8,0,-.43,1.3,1.43,0x992e84],
    [2.21,0,-.51,1.22,1.34,0xc94683], [2.6,0,-.52,.94,1.05,0xe86a81],
    [2.84,0,-.52,.57,.63,0xf59587], [2.96,0,-.52,0,0,0xffbe96],
  ], 28, true, false, (a,d) => .85+.25*cos(8*a+d)+.18*sin(21*a-d*8));
  for (const s of [-1, 1]) {
    m.oval(b, s*.79, .85, .71, .57, .63, .62, 0xb34181, 14);
    eye(m, b, s, .86, .78, 1.02, .455, .61, 0xffbd46, true);
  }
  // Turquoise ocelli in staggered chains.
  for (let i = 0; i < 14; i++) {
    const a = i*TAU/14, r = .135 + .042*cos(i*PI);
    const spot = m.joint(b, 1.28*sin(a), 1.8+.13*cos(PI*i), 1.41*cos(a)-(i%2 ? .39 : .455));
    spot.rotation.y = a;
    m.oval(spot, 0,0,0, r,r*1.16,.067, 0x341051);
    m.oval(spot, 0,0,.046, r*.74,r*.84,.045, aqua, 8, true);
    m.oval(spot, 0,0,.079, r*.43,r*.49,.03, 0x391457);
    m.oval(b, 1.1*sin(a),2.36,1.22*cos(a)-.51, .065,.075,.065, 0xffb58c, 6, true);
  }
  m.motion.push((t,e) => {
    const p = (.027+.013*e)*sin(t*1.7);
    b.scale.set(1-p, 1+p, 1-p);
  });
  for (let i = 0; i < 8; i++) arm(m, false, i);
  return m.finish(11.3, -.46);
}

function squid(m) {
  const b = m.joint();
  // Ribbed torpedo and flared collar.
  const sections = [
    [-7.55,0,.27,0,0,0xffac70], [-7.1,0,.2,.36,.34,0xe45040],
    [-6.3,0,.14,.74,.65,0xb63741], [-5.18,0,.08,1,.91,0x99253e],
    [-4,0,0,1.14,1.07,0xb82543], [-2.9,0,0,1.15,1.08,0xce443b],
    [-2.32,0,0,1.06,1,0x7f1835], [-2.05,0,0,1.2,1.11,0xf37950],
    [-1.98,0,0,1.18,1.1,0xffbd7c], [-2,0,0,.76,.72,0x4d1636],
    [-2,0,0,0,0,ink],
  ];
  m.loft(b, sections, 28, false, false, (a,d) => .93-.37*sin(a)+.28*cos(a*12+.2*d));
  m.oval(b, 0,0,-1.15, 1.07,.96,1.34, 0xaf3446, 20);
  for (const s of [-1, 1]) {
    eye(m, b, s, .88, .04, -.93, .676, 1.01, 0x7fffe3, false);
    // Travelling fin wave. Broad, swept tips with a hot edge.
    let last;
    for (let i = 0; i <= 18; i++) {
      const u = i/18, z = -7.49+u*4.28;
      const joint = m.joint();
      const w = i === 0 || i === 18 ? 0 : 2.38*sin(PI*u)**.78*(1.26-.62*u);
      const row = [];
      for (let j = 0; j < (w ? 10 : 1); j++) {
        const a = TAU*j/10, f = (1 + s*cos(a))*.5;
        row.push(m.vertex(joint, s*(u*.87 + w*f), .22*(1-u) + sin(a)*w*.095,
          z, f > .95 ? 0xffb064 : f > .7 ? 0xf14639 : 0x932753));
      }
      if (last) m.join(last, row);
      last = row;
      m.motion.push((t,e) => {
        joint.rotation.z = s*(.21+e*.12)*sin(2*t-5*u);
      });
    }
    for (let i = 0; i < 12; i++) {
      const z = -6.4+i*.36, next = sections.findIndex(row => row[0] >= z);
      const a = sections[next-1], c = sections[next], u = (z-a[0])/(c[0]-a[0]);
      const x = .81*THREE.MathUtils.lerp(a[3], c[3], u);
      const y = THREE.MathUtils.lerp(a[2]-.58*a[4], c[2]-.58*c[4], u);
      m.oval(b, s*x, y, z, .094,.083,.128, 0xff9961, 8, true);
    }
    arm(m, true, s, true);
  }
  m.motion.push((t,e) => {
    const r = 1+(.024+e*.016)*cos(2*t);
    b.scale.set(r,r,1);
  });
  for (let i = 0; i < 8; i++) arm(m, true, i);
  return m.finish(16.7);
}

const rock = 0x343047, rust = 0xa43528, basalt = 0x231d36, iron = 0x654052;

// Segments run from 0 to 1 along local Z. Scaling to the current endpoints
// keeps every knuckle sealed and lets the last joint land exactly on the bed.
function limb(m, r, foot = false) {
  const b = m.joint(), axis = vec();
  m.loft(b, [
    [-.08,0,0,0,0,basalt], [0,0,0,r,r,rust], [.13,0,0,r*1.11,r,iron],
    [.26,0,0,r,r*1.04,rock], [.69,0,0,r*.76,r*.8,rust],
    [.82,0,0,r*.68,r*.68,foot ? ivory : iron], [1,0,0,0,0,foot ? ink : basalt],
  ], 8, false, false, a => .92+.25*cos(4*a));
  m.loft(b, [[.06,0,0,r*1.08,r*1.03,ember], [.095,0,0,r*1.1,r*1.03,0xffa233]], 8, false, true);
  if (!foot) m.oval(b, 0,0,1, r*.87,r*.87,.135, basalt, 10);
  return (a, end) => {
    b.position.copy(a);
    b.scale.z = axis.subVectors(end, a).length();
    b.quaternion.setFromUnitVectors(forward, axis.normalize());
  };
}

function walkingLeg(m, s, i) {
  const upper = limb(m, .253), lower = limb(m, .209), tip = limb(m, .143, true);
  const a = vec(), knee = vec(), ankle = vec(), toe = vec();
  const spread = i-1.5, reach = 4.85-.39*spread**2;
  m.motion.push((t,e) => {
    const phase = t*2.2 + i*2.79 + s*PI/2;
    const stride = (.18+.44*e)*cos(phase), lift = (.17+.41*e)*Math.max(0,sin(phase));
    a.set(s*1.24, 1.39, -.26+.54*spread);
    knee.set(s*(reach*.63+.1*stride), 2.13+.43*lift, -.48+1.11*spread+.28*stride);
    ankle.set(s*(reach*.86), 1.19+.85*lift, -.59+1.51*spread+.79*stride);
    toe.set(s*reach, lift, -.69+1.81*spread+stride);
    upper(a, knee);
    lower(knee, ankle);
    tip(ankle, toe);
  });
}

function claw(m, s) {
  const elbow = limb(m,.37), wrist = limb(m,.339), palm = m.joint();
  const root = vec(s*1.09, 1.36, .89), hinge = vec();
  m.loft(palm, [
    [-.39,0,0,0,0,basalt], [-.18,0,0,.46,.47,iron],
    [.28,0,0,.67,.71,rust], [.71,0,0,.64,.74,iron],
    [1,0,0,.49,.58,rock], [1.21,0,-.19,0,0,basalt],
  ], 12, false, false, a => 1+.28*cos(5*a));
  for (let i = 0; i < 4; i++) {
    m.oval(palm, s*.604, .13, .26+i*.147, .067,.18-i*.026,.049, ember, 6, true);
  }
  const moving = m.joint(palm, 0,.28,.83);
  for (const d of [-1,1]) {
    const jaw = d === 1 ? moving : m.joint(palm, 0,-.28,.83);
    m.loft(jaw, [
      [-.24,0,0,0,0,iron], [.09,0,0,.45,.39,rust], [.42,0,d*.12,.36,.32,0xc64427],
      [.79,0,d*.18,.28,.23,0xe77535], [1.11,0,d*.1,.19,.16,0xffb763],
      [1.29,0,-d*.09,.105,.12,ivory], [1.39,0,-d*.29,0,0,ink],
    ], 10);
    for (let j = 0; j < 4; j++) {
      const z = .36 + .2*j + .05*d, y = -d*(.34-.04*j);
      const rows = [[y,0,z,0,0,ivory], [y*.43,0,z,.155,.115,0xffbb61], [0,0,z,.14,.13,rust]];
      m.loft(jaw, d === 1 ? rows : rows.reverse(), 6, true);
    }
  }
  m.motion.push((t,e) => {
    hinge.set(s*2.48, 1.14+.34*e, 1.52);
    palm.position.set(s*2.18, 1.46+.74*e+.21*sin(t*1.46+s), 2.44);
    palm.rotation.set(-.11-e*.28+.1*cos(t+s), -s*(.36+.09*sin(t)), s*.28, 'YXZ');
    moving.rotation.x = -.21 - (.19+.32*e)*(.5+.5*sin(2.3*t+s));
    elbow(root, hinge);
    wrist(hinge, palm.position);
  });
}

function crab(m) {
  const b = m.joint();
  m.loft(b, [
    [-.73,0,0,0,0,ink], [-.56,0,0,1.44,1.13,basalt],
    [-.17,0,0,1.91,1.55,rust], [.04,0,0,2.11,1.63,iron],
    [.29,0,0,2.21,1.7,rock], [.57,0,-.07,2,1.47,iron],
    [.81,0,-.14,1.62,1.17,rust], [.96,0,-.19,1.12,.87,basalt],
    [1.02,0,-.22,0,0,rock],
  ], 24, true, false, a => .84+.35*cos(8*a));
  m.loft(b, [[.06,0,0,2.14,1.66,ember], [.13,0,0,2.18,1.69,0xff962c]], 24, true, true);
  // Fused basalt plates surrounded by jagged lateral spines.
  for (let i = 0; i < 16; i++) {
    const a = TAU*i/16, x = cos(a), z = sin(a), r = .45+.07*cos(i*PI);
    m.oval(b, 1.61*x, .62, 1.22*z-.08, r,.29,r, i%2 ? rock : iron, 9);
    m.loft(b, [[.21,1.91*x,1.48*z,.24,.23,basalt],
      [.47,2*x,1.54*z,.21,.22,rust], [.65,2.18*x,1.65*z,.14,.12,0xe57845],
      [.85+.2*cos(i*PI),2.48*x,1.92*z,0,0,ivory]], 6,true);
  }
  // A colony of vent-like barnacles. Deep sockets, glowing lips, hollow throats.
  for (let i = 0; i < 37; i++) {
    const a = 2.4*i, w = sqrt(i/37), x = 1.55*w*cos(a), z = 1.1*w*sin(a)-.19;
    const h = .96-.21*w*w, r = .132+.17*(1-w)+.065*cos(i*5);
    const y = h+r*(1.39+.69*sin(i*4));
    m.loft(b, [[h-.23,x,z,r*1.34,r*1.34,basalt], [h+.08,x,z,r,r,iron],
      [y,x,z,.77*r,.77*r,rock], [y+.024,x,z,.52*r,.52*r,0xd36038],
      [y-.09,x,z,0,0,ink]], 7,true);
    m.loft(b, [[y+.01,x,z,.65*r,.65*r,ember], [y+.035,x,z,.49*r,.49*r,0xffbd35],
      [y-.015,x,z,0,0,ember]], 7,true,true);
  }
  for (const s of [-1,1]) {
    m.loft(b, [[.11,.51*s,1.27,.24,.24,rock], [.64,.64*s,1.52,.15,.15,rust],
      [.93,.76*s,1.55,0,0,iron]], 8,true);
    eye(m, b, s, .72,.84,1.56,.288,.28, 0xff9b21, false);
    for (let i = 0; i < 3; i++) {
      m.oval(b, s*(.17+i*.21), -.15, 1.6-i*.07, .142,.34-i*.052,.16, i%2 ? iron : rust, 8);
    }
    for (let i = 0; i < 4; i++) walkingLeg(m,s,i);
    claw(m,s);
  }
  m.motion.push((t,e) => {
    b.position.y = 1.43+.055*sin(4.4*t)+.12*e;
    b.rotation.z = .032*sin(2.2*t);
  });
  return m.finish(9.6);
}

export function createGiant(kind) {
  const m = new Skin();
  switch (kind) {
    case 'octopus': return octopus(m);
    case 'squid': return squid(m);
    case 'crab': return crab(m);
    default: throw new RangeError('Unknown giant: ' + kind);
  }
}
