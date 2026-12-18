// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Visitors to the drop-off. One draw each, +Z rostral; dimensions here are
// fractions of total length (including the clavus on Mola, NOT fin height).
import * as THREE from 'three';

const { PI, sin, cos, abs, sqrt, max, min } = Math, TAU = 2 * PI;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = u => min(1, max(0, u));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const dark = 0x181322, pearl = 0xfff1cf;

// Piecewise sections [z, belly, back, half breadth]. Keeping the same table
// for the body, markings and ray sockets lets them follow the same contour.
function section(profile, z, column) {
  let i = 1;
  while (i < profile.length - 1 && z > profile[i][0]) i++;
  const a = profile[i-1], b = profile[i];
  return lerp(a[column], b[column], clamp((z - a[0]) / (b[0] - a[0])));
}
function flank(profile, y, z) {
  const low = section(profile, z, 1), high = section(profile, z, 2);
  const h = (2*y - low - high) / (high - low);
  return section(profile, z, 3) * sqrt(max(0, 1 - h*h));
}

class Skin {
  positions = [];
  colors = [];
  indices = [];
  ink = new THREE.Color();
  parts = [];

  vertex(x, y, z, color, shade = 1) {
    this.positions.push(x, y, z);
    this.ink.setHex(color);
    this.colors.push(clamp(this.ink.r*shade), clamp(this.ink.g*shade), clamp(this.ink.b*shade));
    return this.positions.length / 3 - 1;
  }

  // Successive hoops around a solid or open rows on a fin. The two
  // triangular fans at the poles share single vertices (no collapsed quads).
  join(a, b, loop = true) {
    if (!a) return;
    const n = max(a.length, b.length);
    for (let i = 0; i < (loop ? n : n-1); i++) {
      const j = (i + 1) % n;
      if (a.length > 1) this.indices.push(a[i], a[j], b[i] ?? b[0]);
      if (b.length > 1) this.indices.push(a[j] ?? a[0], b[j], b[i]);
    }
  }

  sheet(rows, cols, sample) {
    let last;
    for (let i = 0; i <= rows; i++) {
      const row = [];
      for (let j = 0; j <= cols; j++) row.push(sample(i/rows, j/cols, i, j));
      this.join(last, row, false);
      last = row;
    }
  }

  body(profile, rings, sides, paint, warp) {
    let last;
    for (let i = 0; i < rings.length; i++) {
      const row = [], n = i === 0 || i === rings.length-1 ? 1 : sides;
      for (let j = 0; j < n; j++) {
        const a = TAU*j/n, h = sin(a);
        const z = rings[i] + (warp && n > 1 ? warp(rings[i], h) : 0);
        const y = lerp(section(profile,z,1), section(profile,z,2), .5 + .5*h);
        const x = cos(a) * section(profile,z,3);
        row.push(paint(x, y, z, h, i, j));
      }
      this.join(last, row);
      last = row;
    }
  }

  // Parallel-transport a cross section along a spine, gill slit or lip.
  cord(steps, sides, sample) {
    let last, across;
    for (let i = 0; i <= steps; i++) {
      const [p, r, color] = sample(i/steps, i), row = [];
      if (!r) row.push(this.vertex(p.x, p.y, p.z, color));
      else {
        const tangent = sample(min(1,(i+.5)/steps), i)[0]
          .sub(sample(max(0,(i-.5)/steps), i)[0]).normalize();
        across ??= abs(tangent.x) < .85 ? v3(1,0,0) : v3(0,0,1);
        const up = v3(0,0,0).crossVectors(tangent, across).normalize();
        across.crossVectors(up, tangent);
        for (let j = 0; j < sides; j++) {
          const a = TAU*j/sides;
          const q = p.clone().addScaledVector(across,r*cos(a)).addScaledVector(up,r*sin(a));
          row.push(this.vertex(q.x, q.y, q.z, color));
        }
      }
      this.join(last, row);
      last = row;
    }
  }

  part(kind, side = 1) {
    this.parts.push({ kind, side, start: this.positions.length });
  }
}

// Dark limbus, striated iris, convex pupil and an eccentric catchlight.
// The orbital rim is recessed into the skull and looks slightly forward.
function eye(m, lite, side, x, y, z, radius, rim, iris, tilt) {
  const n = lite ? 10 : 20;
  let last;
  for (const [r, bulge, tone] of [
    [1.23,-.46,rim], [1.12,.11,rim], [1,.24,dark],
    [.88,.32,iris], [.65,.41,iris], [.56,.44,0x070d18], [0,.56,0x02050c]
  ]) {
    const row = [];
    for (let i = 0; i < (r ? n : 1); i++) {
      const a = TAU*i/n, u = -side*r*cos(a), v = r*sin(a);
      const light = tone === iris ? .68 - .43*v + .19*sin(9*a) : .94 + .06*v;
      row.push(m.vertex(side*(x + radius*(bulge - tilt*u)), y + radius*v,
        z + radius*(u + bulge*tilt), tone, light));
    }
    m.join(last, row);
    last = row;
  }
  m.cord(3, lite ? 4 : 7, t => [
    v3(side*(x+radius*(.48+.125*t-.21*tilt)), y+radius*.28, z+radius*(.21+.54*tilt)),
    t === 1 ? 0 : radius*.136, 0xeaffff
  ]);
}

function lips(m, lite, z, y, w, slope, upper, lower) {
  for (const s of [0, 1, -1]) {
    m.cord(lite ? 6 : 12, lite ? 4 : 7, t => {
      const x = 2*t-1, arch = 1-x*x;
      return [v3(w*x, y+w*(slope*arch + s*.185*arch), z+w*(.65*arch - .1*s*s - .06*s)),
        w*(s ? .205 : .16)*(.4 + .6*arch), s === 1 ? upper : s === -1 ? lower : dark];
    });
  }
}

// The forward naris is a little hooded tube; the orbital ridge casts
// a strip of darker pigment across the upper third of the eye.
function brow(m, profile, side, y, z, radius, nostrilY, nostrilZ, color) {
  m.cord(8,4,t => {
    const a = .37+2.6*t, py = y+radius*sin(a), pz = z+radius*cos(a);
    return [v3(side*(flank(profile,py,pz)+.01*radius),py,pz),
      radius*(.02+.19*sin(PI*t)),color];
  });
  m.cord(3,6,t => [v3(side*(flank(profile,nostrilY,nostrilZ)+radius*.18*t),
    nostrilY+.04*radius*t,nostrilZ+.12*radius*t),
    t===1 ? 0 : radius*(.19-.065*t), t>.55 ? dark : color]);
}

// Red lionfish. Bands are latitudes in the *mesh*, swept into chevrons at
// the lateral line. Alternating wide and hairline bars survive the small LOD.
const lion = [
  [-.328,.013,.013,0], [-.296,-.031,.054,.024], [-.208,-.04,.069,.034],
  [-.115,-.085,.117,.059], [.01,-.133,.158,.085], [.131,-.151,.176,.112],
  [.223,-.156,.17,.118], [.32,-.144,.154,.109], [.37,-.129,.12,.093],
  [.418,-.115,.067,.073], [.455,-.096,.016,.052], [.477,-.075,-.024,.029],
  [.485,-.051,-.051,0]
];
const oxblood = 0x601c25, brick = 0xce4723, cream = 0xfff2cf, russet = 0x992c1e;

// The orbit replaces a rectangular patch of the flank. Sew the rolled
// brow, socket, iris and pupil into that boundary, so even a grazing view
// sees continuous skin. Local axes point forward, up and out of the cheek.
function lionOrbit(m, side, edge, width, lite, ultra) {
  const n = edge.length;
  const place = (u,v,d,tone,light) => m.vertex(
    side*(.085-.58*u-.244*v+.777*d), .065+.954*v+.30*d,
    .35+.815*u-.174*v+.553*d,tone,light);
  // The broken pinstripes are not evenly spaced. Match their angle
  // at the outer rim, then ease toward even samples across the iris.
  const angles = edge.map((id,i) => {
    const x = side*m.positions[3*id]-.085, y = m.positions[3*id+1]-.065, z = m.positions[3*id+2]-.35;
    const a = TAU*(i-width*.5)/n-PI*.58;
    const delta = Math.atan2(.954*y-.244*x-.174*z,.815*z-.58*x)-a;
    return [a,Math.atan2(sin(delta),cos(delta))];
  });
  const amber = 0xcc7429, gold = 0xffc057;
  let last = edge;
  const ring = (r,depth,tone,relief=0,glint=0) => {
    const row = [];
    for (let i=0; i<(r ? n : 1); i++) {
      const a = angles[i][0]+angles[i][1]*clamp((r-.033)*68), u = cos(a), v = sin(a);
      const ridge = max(0,v-.2*u), bar = sin(6*a+.7*sin(3*a));
      const col = tone ?? (bar>.42 ? cream : bar>-.1 ? brick : russet);
      const light = tone===amber || tone===gold ? .82-.43*v+.31*sin(a*13+.7*sin(a*5)) :
        tone ? 1 : .84+.13*cos(9*a)+.12*v;
      row.push(place(r*u*(1+relief*.14)+glint*.005,r*v+glint*.006,
        depth+relief*(.013*ridge+.002*bar),col,light));
    }
    if (side>0) m.join(row,last);
    else m.join(last,row);
    last = row;
  };
  if (!lite) ring(.046,-.004,null,.74);
  ring(.04,.006,null,1);
  if (ultra) ring(.037,.009,0xbb512e,.78);
  ring(.034,.007,0x49202a,.39);
  ring(.031,.003,dark);
  ring(.027,.006,amber);
  if (!lite) ring(.021,.009,gold);
  ring(.018,.010,0x101322);
  // An eccentric highlight is part of the corneal surface itself.
  ring(.0047,.013,0x020612,0,1);
  ring(.0026,.0134,0xe7ffff,0,1);
  ring(0,.0136,0xffffff,0,1);
}

function lionSkin(m, lite, ultra) {
  // The lateral folds and pale pinstripes crest together at the gill
  // margin. Ease the sweep to zero where the lips turn under the snout.
  const sides = lite ? 10 : ultra ? 32 : 16;
  const rings = [-.328,-.296], bands = [russet,cream];
  const boundaries = [-.282,-.232,-.182,-.117,-.036,.052,.147,.211,.282,.352,.416];
  const pattern = lite ? [[0,cream],[.09,oxblood],[.44,brick],[.61,cream]] :
    [[0,cream],[.047,oxblood],[.32,brick],[.48,russet],[.53,cream],[.76,oxblood],[.84,cream]];
  for (let k=1; k<boundaries.length; k++) {
    for (const [t,col] of pattern) {
      const wide = k%3===1 ? 1.11 : k%3===2 ? .92 : 1;
      rings.push(lerp(boundaries[k-1],boundaries[k],t*wide));
      bands.push(col===brick && k%3===2 ? russet : col);
    }
  }
  const back = rings.length-pattern.length*2, front = rings.length;
  rings.push(.416,.421,.433,.44);
  bands.push(cream,russet,brick,cream);
  const height = Math.round(sides/6), half = sides/2, grid = [];
  for (let i=0; i<rings.length; i++) {
    const row = [], z0 = rings[i];
    for (let j=0; j<(i ? sides : 1); j++) {
      const inOrbit = (j>0 && j<height) || (j>half-height && j<half);
      if (i>back && i<front && inOrbit) continue;
      const a = TAU*j/sides, h = sin(a);
      const cheek = clamp((z0-.12)*7);
      const bow = lerp(.029*abs(h)-.019*h,.038*h*h-.039*h-.012,cheek);
      const z = z0 + min(1,(.44-z0)*12,clamp((z0+.32)*14))*
        (bow+.007*sin(18*z0+6*h)+.003*cos(32*z0-12*h));
      const y = lerp(section(lion,z,1),section(lion,z,2),.5+.5*h);
      const scales = cos(103*z+8*h)*sin(135*y-19*z);
      const fleck = ultra && sin(i*8+j*6)>.91 && h>.12;
      const col = fleck ? (bands[i]===cream ? 0xf3b687 : 0xec7138) : bands[i];
      const fold = i===back-pattern.length+1 ? -.006 :
        i===back-pattern.length+2 ? .011 : i===back-pattern.length+3 ? .006 : 0;
      const x = cos(a)*(section(lion,z,3)+fold+cheek*.0015*scales);
      row[j] = m.vertex(x,y,z,col,.86+.12*scales-.16*h+.085*sin(i*7+j*4));
    }
    const prev = grid.at(-1);
    if (i>back-pattern.length && i<=front) {
      for (let j=0; j<sides; j++) {
        if (i>back && (j<height || j>=half-height && j<half)) continue;
        const k = (j+1)%sides;
        // Selected cover scales have a raised, lighter trailing rim.
        // Split the skin here rather than scattering separate flecks.
        const h = sin(TAU*(j+.5)/sides), phase = (i-back+pattern.length)%pattern.length;
        if (!lite && abs(h)<.78 && (phase===2 || (ultra && phase===5))) {
          const edge = [prev[j],prev[k],row[k],row[j]];
          const p = v3();
          for (const id of edge) p.add(v3().fromArray(m.positions,3*id));
          p.multiplyScalar(.25);
          const lift = Math.sign(p.x)*.0028;
          const scale = edge.map((id,q) => {
            const d = v3().fromArray(m.positions,3*id).lerp(p,.45+.15*sin(i*7+j*3));
            return m.vertex(d.x+lift,d.y,d.z,q<2 ? (phase===2 ? brick : cream) : bands[i]);
          });
          m.join(edge,scale);
          m.join(scale,[m.vertex(p.x+1.2*lift,p.y,p.z,bands[i],.87)]);
        } else m.join([prev[j],prev[k]],[row[j],row[k]],false);
      }
    } else m.join(prev,row);
    grid.push(row);
  }
  for (const s of [-1,1]) {
    const at = (i,j) => grid[i][s>0 ? j : half-j], edge = [];
    for (let i=back; i<front; i++) edge.push(at(i,0));
    for (let j=0; j<height; j++) edge.push(at(front,j));
    for (let i=front; i>back; i--) edge.push(at(i,height));
    for (let j=height; j>0; j--) edge.push(at(back,j));
    lionOrbit(m,s,edge,front-back,lite,ultra);
  }

  // Broad upturned mandible, rolled vermilion and a dark recessed gape.
  // Use the last skull ring as the root, including at the jaw corners.
  let last = grid.at(-1);
  for (const [width,rise,z,upper,lower] of [
    [.063,.045,.471,russet,0xe7a172], [.063,.027,.484,brick,0xb34b31],
    [.059,.018,.492,0xcd6341,0xf8ae72], [.057,.01,.491,0xf09261,0xd67548],
    [.055,.007,.487,0x531529,0x652127], [.052,.005,.482,dark,dark],
    [0,0,.468,0x170b15,0x170b15]
  ]) {
    const row = [];
    for (let j=0; j<(width ? sides : 1); j++) {
      const a = TAU*j/sides, h = sin(a), u = width ? cos(a) : 0;
      const corner = rise>.03 ? .025 : rise>.02 ? .029 : .032;
      row.push(m.vertex(width*u,-.033+rise*h-.022*u*u,z-corner*u*u-(lite ? .0105 : .008)*h,
        h>0 ? upper : lower,.94+.06*cos(a*8)));
    }
    m.join(last,row);
    last = row;
  }
}

function lionfish(m, lite, ultra) {
  lionSkin(m,lite,ultra);
  for (const s of [-1,1]) {
    // Build BOTH cheeks on the trunk before starting the animated cirri.
    // Hooded nares, preopercular thorn and a crease behind the maxilla.
    m.cord(4,lite ? 5 : 9,t => [
      v3(s*(.046+.023*t),.014+.011*t,.42+.013*t),
      t===1 ? 0 : .011-.005*t,t>.55 ? dark : t>.3 ? 0xe9a571 : russet]);
    m.cord(4,4,t => [v3(s*(.098+.039*t),-.02+.023*t*t,.253-.078*t),
      .016*(1-t),t>.6 ? cream : brick]);
    if (!lite) {
      m.cord(8,5,t => {
        const z=.458-.109*t, y=-.057-.04*sin(t*1.8);
        return [v3(s*(flank(lion,y,z)+.01*(1-t)**8-.002*t),y,z),.006*(1-t),oxblood];
      });
    }
  }
  for (const s of [-1,1]) {
    // Leafy supraocular cirrus, frilled maxillary barbel and chin tassel.
    for (let j=0; j<3; j++) {
      m.part(j ? 'beard' : 'cirrus',s);
      const tuft = t => j===0
        ? v3(s*(.055+.033*sin(3*t)),.083+.168*t,.34-.062*t*t+.012*sin(6*t))
        : j===1 ? v3(s*(.034+.041*sin(2*t)),-.066-.129*t,.441-.065*t*t+.009*sin(7*t))
        : v3(s*(.018+.019*t),-.068-.093*t,.455-.016*t+.009*sin(6*t));
      m.cord(lite ? 6 : 10, lite ? 3 : 5, (t,i) =>
        [tuft(t),(.014-.003*j)*(1-t)**.65,i%3 ? oxblood : cream]);
      if (j===2) continue;
      const count = lite ? 3 : ultra ? 9 : 5;
      for (let i=0; i<count; i++) {
        const u=.18+.67*i/count, dir=i%2 ? -1 : 1;
        m.sheet(lite ? 2 : 4,2,(t,v) => {
          const p = tuft(u+t*.13+v*(.098-.05*t));
          const spread = (.023+.012*sin(i*7))*(1+.58*sin(t*PI))*t;
          return m.vertex(p.x+s*spread*(v-.32),p.y+(j ? -1 : 1)*.005*t,
            p.z+dir*spread, t===1 ? cream : v===.5 ? oxblood : brick);
        });
      }
    }
  }
  m.part('trunk');
  // Round, fluted soft fins. Each rosette replaces four adjacent cells:
  // the pigment is in the membrane, not two dots hovering beside it.
  for (const fin of [0,1,-1]) {
    const rays = lite ? 6 : ultra ? 10 : 8, rows = lite ? 5 : ultra ? 12 : 7;
    const grid = [];
    for (let i=0; i<=rows; i++) {
      const row = [], t = i/rows;
      for (let j=0; j<=2*rays; j++) {
        const u=j/(2*rays), a=2*u-1, d=t*(j%2 ? .979 : 1);
        const y = fin ? (fin>0 ? .088-.044*u : -.046+.034*u)+fin*d*(.067+.091*sin(PI*u)) :
          .012+a*(.028+.11*d);
        const z = fin ? -.106-.147*u-d*(.132-.062*a*a) : -.264-d*(.236-.078*a*a);
        const col = lite && j%2 && (i+(j>>1))%2 ? dark :
          !i ? oxblood : i===1 ? russet : j%2 ? 0x967778 : t===1 ? cream : 0xefd3ab;
        row.push(m.vertex(.0015*(j%2)*t,y,z,col));
      }
      grid.push(row);
    }
    const first = ultra ? 6 : 2;
    for (let i=1; i<=rows; i++) {
      if (lite || i<first || i>rows-(ultra ? 1 : 0)) {
        m.join(grid[i-1],grid[i],false);
        continue;
      }
      if (i%2) continue; // paired rows are joined at the spot above
      for (let j=1; j<rays*2; j+=2) {
        const edge = [grid[i-1][j-1],grid[i-1][j],grid[i-1][j+1],grid[i][j+1],
          grid[i+1][j+1],grid[i+1][j],grid[i+1][j-1],grid[i][j-1]];
        const center = grid[i][j], p = v3().fromArray(m.positions,3*center);
        m.ink.setHex(dark).toArray(m.colors,3*center);
        const spot = edge.map(k => {
          const d = v3().fromArray(m.positions,3*k).sub(p);
          d.multiplyScalar(min(.46,(.005+.001*sin(i*7+j))/d.length())).add(p);
          return m.vertex(d.x,d.y,d.z,0x471f2b);
        });
        if (ultra) {
          const rim = edge.map((k,q) => {
            const d = v3().fromArray(m.positions,3*spot[q]).lerp(v3().fromArray(m.positions,3*k),.18);
            return m.vertex(d.x,d.y,d.z,0xe1ba96);
          });
          m.join(edge,rim);
          m.join(rim,spot);
        } else m.join(edge,spot);
        m.join(spot,[center]);
      }
    }
  }

  // Thirteen separate spines with deeply cleft membranes. The first
  // stands almost vertical; the last ones rake back over the soft dorsal.
  m.part('spines');
  const ray = (u,t) => {
    const z = .27-.385*u;
    return v3(.018*t*sin(5*u+3*t),
      section(lion,z,2)-.019+t*(.247+.123*sin(4.3*u)-.049*u),
      z-(.038+.171*u)*t+.031*sin(PI*t));
  };
  for (let j=0; j<=12; j++) {
    m.cord(lite ? 6 : ultra ? 16 : 9,lite ? 3 : ultra ? 7 : 4,(t,i) =>
      [ray(j/12,t),(.009-.002*j/12)*(1-t)**.52,
        t>.79 ? cream : i%3 ? oxblood : 0xffce86]);
    m.sheet(lite ? 4 : ultra ? 12 : 7,2,(t,v,i) => {
      const p = ray(j/12,t*(.76-.54*v+.04*cos(j)));
      return m.vertex(p.x+.004*sin(PI*v),p.y,p.z-v*(.034+.009*t),
        t===1 ? cream : (i+j)%3 ? v===.5 ? brick : oxblood : 0xf3b68a);
    });
  }

  // Striped, unbranched pectoral rays. The joining web is deep near
  // the shoulder; each outer vane frays into its own long white filament.
  for (const s of [-1,1]) {
    m.part('wing',s);
    const rays = lite ? 11 : 14;
    for (let k=0; k<rays; k++) {
      m.sheet(lite ? 10 : ultra ? 21 : 14,lite ? 2 : ultra ? 6 : 3,(t,v,i,j) => {
        const spread = 1-.894*clamp((t-.42-.05*cos(k*7))*1.72);
        const u = (k+.5+(v-.5)*spread)/rays, a = 2*u-1;
        const d = t*(1-.039*sin(17*k)*t**3);
        const width = .075 + d*(.391-.157*a*a) + .052*sin(PI*d);
        const y = -.033+.039*a + d*(.253*a-.098) - .042*sin(PI*d)+.039*d**5;
        const z = .189 - .046*u - d*(.367+.197*a-.067*a*a) + .038*sin(PI*d);
        const band = cos(TAU*((lite ? 3.3 : 4.25)*t+.37*a+.2*cos(6*u)+.12*v+.09*sin(8*k)));
        const col = t>.89 ? pearl : band<-.55 ? cream : band<-.14 ? 0xffbc86 :
          v===1 ? 0xf3b183 : v===0 ? russet : band>.55 && j%2 ? dark : band>.15 ? oxblood : brick;
        return m.vertex(s*(width-.011*abs(2*v-1)*spread),y,z,col);
      });
    }
    m.sheet(lite ? 5 : 8,lite ? 5 : 8,(t,u,i,j) =>
      m.vertex(s*(.039+.095*t+.018*sin(u*PI)), -.083-t*(.181-.095*u),
        .2-.076*u-t*(.119+.116*u), i%3 ? j%2 ? oxblood : brick : cream));
  }
}

// Mola mola: a blunt forehead and chin, pinched waist and scalloped clavus
// instead of a tail stock. In life the two tall fins drive it, not the tail.
const mola = [
  [-.407,0,0,0],[-.39,-.136,.15,.036],[-.36,-.223,.225,.059],
  [-.311,-.277,.269,.065],[-.26,-.299,.309,.08],[-.187,-.334,.346,.099],
  [-.096,-.352,.361,.111],[.029,-.36,.358,.12],[.122,-.344,.334,.119],
  [.209,-.309,.298,.113],[.287,-.261,.257,.104],[.358,-.212,.205,.09],
  [.407,-.176,.151,.074],[.437,-.126,.093,.052],[.442,-.082,.051,.049],
  [.456,-.066,.034,.045],[.479,-.046,.02,.033],[.485,-.011,-.011,0]
];
const slate = 0x34465a, pewter = 0x87a5af, frost = 0xcfdee1;

function sunfish(m, lite) {
  const rings = [];
  for (let i=1; i<mola.length; i++) {
    const steps = lite ? 2 : 3;
    for (let j=0; j<steps; j++) rings.push(lerp(mola[i-1][0],mola[i][0],j/steps));
  }
  rings.push(.485);
  m.body(mola,rings,lite ? 24 : 36,(x,y,z,h,i,j) => {
    // Interlocking moss-grey patches, frosted belly, and costal ridges.
    const texture = sin(57*y+5*cos(17*z))+cos(82*z+2*sin(21*y))+sin(148*z+136*y);
    const ridge = sin(32*y-4*z*z);
    const value = y + .039*texture;
    const col = value > .246 ? slate : value > .128 ? 0x536d7d : value > .03 ?
      0x76999e : value > -.134 ? 0x98b6b5 : value > -.24 ? frost : 0xe2e3d6;
    const recess = .22*max(0,1-abs(z+.319)*44);
    return m.vertex(x*(1+.034*ridge),y,z,col,.87-recess+.064*ridge+.066*sin(i*27+j*8)+.049*texture);
  });
  lips(m,lite,.463,-.024,.045,.093,0x868383,0xc9b7a0);
  for (const s of [-1,1]) {
    eye(m,lite,s,.087,.061,.363,.036,slate,0xc4a971,.39);
    if (!lite) brow(m,mola,s,.061,.363,.043,.026,.425,0x748693);
    // Oval gill opening, raised trailing margin and folds of the cheek.
    for (let k=0; k<(lite ? 2 : 3); k++) {
      m.cord(lite ? 5 : 11,lite ? 4 : 6,t => {
        const y = .057-.118*t, z = .182+.011*k - (.024-.006*k)*sin(PI*t);
        return [v3(s*(flank(mola,y,z)*(1+.034*sin(32*y-4*z*z))),y,z),
          (k===0 ? .012 : .01)*(.1+.9*sin(PI*t)), [0x272137,0x71929a,0x95aead][k]];
      });
    }
    if (!lite) {
      // Pale isolated lenticels interrupt the camouflage, especially aft.
      let seed = 729+35*s;
      const noise = () => (seed=seed*16807%2147483647)/2147483647;
      for (let k=0; k<84; k++) {
        const z = -.291+.58*noise(), y = -.224+.458*noise();
        if (z>.111 && abs(y)<.093) continue;
        const r = .003+.008*noise();
        const at = (a,d) => {
          const py = y+r*d*sin(a), pz = z+1.34*r*d*cos(a);
          return m.vertex(s*(flank(mola,py,pz)*(1+.034*sin(32*py-4*pz*pz))+.002-.001*d),
            py,pz, k%8 ? frost : slate, 1-.34*d);
        };
        const edge = [];
        for (let j=0; j<5; j++) edge.push(at(-s*TAU*j/5,1));
        m.join(edge,[at(0,0)]);
      }
    }
  }

  m.part('clavus');
  // Rudder with a fluted, bone-studded trailing edge.
  const lobes = 12, cols = lite ? 24 : 48;
  for (const s of [-1,1]) {
    m.sheet(lite ? 4 : 7,cols,(t,u,i,j) => {
      const a = 2*u-1, bump = .5+.5*cos(TAU*lobes*u);
      const y = a*(.207+.081*sin(t*1.66));
      const z = -.25-.043*a*a-t*(.235-.216*a*a+.015*bump);
      const x = (.074-.039*a*a)*(1-t)**.57*(.88+.12*bump)*(1-abs(a)**12);
      const col = t===1 ? bump>.6 ? 0xc3c0a3 : slate : t<.24 ? slate : j%2 ? 0x65808b : 0x526b79;
      return m.vertex(s*x,y,z,col,1-.19*a);
    });
  }

  if (!lite) for (let j=1; j<lobes; j++) {
    const a = 2*j/lobes-1, y = a*(.207+.081*sin(1.66)), z = -.49+.173*a*a;
    m.cord(4,6,t => [v3(0,y+.03*(t-.5),z+.01*a*(t-.5)),
      t===1 ? 0 : .009*sin(PI*t), t>.74 ? 0x9faaa8 : 0xbeb89e]);
  }

  // Dorsal and anal are both thick foils, the latter a little shorter.
  for (const s of [-1,1]) {
    m.part('foil',s);
    let last;
    const levels = lite ? 9 : 16;
    for (let i=0; i<=levels; i++) {
      const t = i/levels, ring = [], n = i===levels ? 1 : lite ? 16 : 36;
      const half = (.152-.094*t-.032*sin(PI*t)) * sqrt(1-t**9);
      for (let j=0; j<n; j++) {
        const a = TAU*j/n, rib = j%2 ? 1 : .84;
        const x = .047*(1-t)**.57*cos(a)*rib;
        const z = -.187-.111*t-.048*t**4 + half*sin(a);
        const y = s*(.219+t*(s===1 ? .548 : .503));
        ring.push(m.vertex(-s*x,y,z, t<.19 ? 0x728c92 : sin(a)>.91 ? pewter :
          t>.92 ? 0x728389 : slate, rib+.11*sin(9*t)));
      }
      m.join(last,ring);
      last = ring;
    }
    m.part('paddle',s);
    m.sheet(lite ? 5 : 10,lite ? 6 : 14,(t,u,i,j) => {
      const a = 2*u-1;
      return m.vertex(s*(.092+.127*t+.002*(j%2)), -.021+.038*t+a*(.024+.045*t),
        .16-t*(.201-.046*a*a+.019*a), t<.35 ? 0x668187 : j%2 ? slate : 0x748d9b);
    });
  }
}

// Giant oarfish. Fine longitudinal ridges run the length of a very
// compressed ribbon of muscle. The bars break into ink-blue flecks.
const oar = [
  [-.5,.002,.002,0], [-.478,-.002,.006,.0016],[-.31,-.01,.014,.0031],
  [-.08,-.019,.022,.0051],[.11,-.03,.031,.0078],[.29,-.039,.038,.0097],
  [.377,-.042,.04,.0115],[.431,-.041,.042,.0135],[.463,-.036,.039,.014],
  [.48,-.022,.031,.011],[.491,-.013,.022,.008],[.497,.002,.01,.004],
  [.498,.006,.006,0]
];
const ruby = 0xbd1334, carmine = 0xea2941, coral = 0xff674e;

function oarfish(m, lite) {
  const count = lite ? 56 : 92, rings = [];
  for (let i=0; i<count; i++) rings.push(-.5+.92*i/count);
  rings.push(.42,.431,.443,.453,.463,.472,.48,.486,.491,.497,.498);
  m.body(oar, rings, lite ? 12 : 20, (x,y,z,h,i,j) => {
    const ridge = .5+.5*cos(PI*j);
    const line = h < -.36 && h > -.6;
    const fleck = z < .411 && h > -.4 &&
      sin(156*z+3*sin(21*z)+3*h)+.54*cos(j*11+i*12) > 1.16;
    const col = h>.91 ? 0x566580 : fleck ? 0x445570 : line ? 0x657d99 :
      h>.55 ? 0x8eaac8 : h>.17 ? 0xbedcea : h>-.18 ? 0xf5f6f6 :
      h>-.65 ? 0xa1bece : 0xded6e2;
    return m.vertex(x*(1+.06*ridge),y,z,col,.87+.12*ridge+.071*sin(53*z+2*h));
  });

  for (const s of [-1,1]) {
    eye(m,lite,s,.012,.014,.464,.0103,slate,0xffce7d,.16);
    if (!lite) {
      brow(m,oar,s,.014,.464,.0118,.013,.484,0x97abc0);
      // Short dark dashes, clustered in oblique broken rows.
      for (let k=0; k<68; k++) {
        const z = .395-.041*(k>>2)+.009*sin(19*k)+.003*(k%4);
        const y = (.58-.29*(k%4)+.16*sin(8*k))*section(oar,z,2);
        const r = .0012+.001*abs(sin(27*k));
        const points = [];
        for (let j=0; j<5; j++) {
          const a = -s*TAU*j/5, py = y+r*sin(a), pz = z+r*(1.41*cos(a)-.42*sin(a));
          points.push(m.vertex(s*(flank(oar,py,pz)*1.063+.00032),py,pz,0x526277));
        }
        m.join(points,[m.vertex(s*(flank(oar,y,z)*1.063+.0004),y,z,0x25364a)]);
      }
    }
    for (let k=0; k<(lite ? 2 : 3); k++) {
      m.cord(lite ? 6 : 11,lite ? 3 : 5,t => {
        const y = -.029+.059*t, z = .449-.024*sin(2.49*t)+.0025*k;
        return [v3(s*(flank(oar,y,z)+.0001),y,z), .00185*(.03+.97*sin(t*PI)),
          [0x283147,0x94a8bf,frost][k]];
      });
    }
    // Facial line from the angle of the jaw and a short pectoral.
    m.cord(7,4,t => {
      const y = -.006+.011*t-.004*sin(t*PI), z = .466+.03*t;
      return [v3(s*flank(oar,y,z),y,z), .0012, 0x4a546c];
    });
    m.sheet(lite ? 4 : 7,lite ? 4 : 10,(t,u,i,j) =>
      m.vertex(s*(.011+.018*t),-.009-.014*t+(.012+.014*t)*(u-.5),
        .425-t*(.061-.018*(2*u-1)**2), j%2 ? 0xc47678 : 0xd7c1bc));
  }
  lips(m,lite,.493,.003,.0086,.34,0xbc827b,0xdac0b2);

  // A wave travels down the comb, not down the whole trunk. Alternating
  // ribs on the sheet pick out the hundreds of closely spaced rays.
  m.part('comb');
  const rays = lite ? 84 : 128;
  m.sheet(lite ? 3 : 5, rays*2, (t,u,i,j) => {
    const z = -.491+.946*u;
    const h = (.003+.013*u+.011*u**12)*(.96+.04*sin(57*u));
    return m.vertex(.00069*(j%2)*t,section(oar,z,2)-.0017+h*t*(j%2 ? .87 : 1),
      z-.79*h*t, t===1 ? coral : j%2 ? ruby : carmine, .77+.22*t);
  });

  // Flag-like distal blades on the first dorsal rays.
  for (let k=0; k<7; k++) {
    m.sheet(lite ? 8 : 15,lite ? 2 : 4,(t,u,i,j) => {
      const d = t*(1-k*.086);
      const width = .001+.0037*max(0,sin(PI*(t-.73)/.27))*(t>.73 ? 1 : 0);
      const w = width*(2*u-1);
      return m.vertex(.0016*sin(9*d+k),.028+.111*d-.025*d**3+w*(.08+d),
        .466-.007*k-.153*d*d-.019*d-.009*k*t+w*(1-d), u===.5 ? coral : t>.7 ? ruby : carmine);
    });
  }
  // Paired pelvic threads and their distinctive spatulate paddles.
  for (const s of [-1,1]) {
    m.part('thread',s);
    m.sheet(lite ? 15 : 30,lite ? 2 : 4,(t,u,i,j) => {
      const w = (2*u-1)*(.00137+.0076*max(0,1-((t-.94)/.064)**2));
      return m.vertex(s*(.002+.048*t+w*.48),-.027-.128*t+.033*t*t+.011*sin(7*t)+w,
        .426-.314*t**1.46-w*(1-t), u===.5 ? coral : t>.88 ? ruby : carmine);
    });
  }
}

// Integrate the tangent of the spine from the centre out. Sampling the
// result by rest Z preserves length through turns and keeps the eyes, gills
// and fin bases attached. Normals take the same rotations, without a per-
// frame triangle walk. End padding accommodates the swept pectorals.
const density = 128, centre = 96;
function swim(id, geometry, parts) {
  const { position, normal } = geometry.attributes;
  const p = position.array, n = normal.array, rest = p.slice(), normals = n.slice();
  const spine = new Float32Array((2*centre+1)*4);
  const isLion = id==='lionfish', isOar = id==='oarfish';
  const speed = isLion ? 4.8 : isOar ? 1.87 : 2.1;
  const effort = isLion ? .57 : isOar ? .36 : .045;
  const bend = isLion ? .54 : isOar ? .75 : .08;
  for (let k=0; k<parts.length; k++) {
    const part = parts[k], end = parts[k+1]?.start ?? p.length;
    if (part.kind !== 'spines' && part.kind !== 'comb') continue;
    // Cache the uneven pivot so a bending ray doesn't tear away from skin.
    part.hinge = new Float32Array((end-part.start)/3);
    for (let i=part.start; i<end; i+=3) {
      const z = rest[i+2];
      part.hinge[(i-part.start)/3] = section(isOar ? oar : lion,z,2);
    }
  }
  return function animate(t, drive = 0, turn = 0, alert = 0) {
    const beat = speed*t, strength = effort*(.23+.74*drive+.17*alert);
    for (let i=0; i<=2*centre; i++) {
      const d = .5+(centre-i)/density;
      const wave = sin(beat-(isOar ? 9.8 : 5.7)*d);
      const angle = bend*turn*(d-.37)+strength*d*d*wave;
      spine[4*i+2] = sin(angle);
      spine[4*i+3] = cos(angle);
    }
    for (let i=1; i<=centre; i++) {
      for (let s=-1; s<=1; s+=2) {
        const k = 4*(centre+s*i), prev = k-4*s;
        spine[k] = spine[prev]+s*(spine[k+2]+spine[prev+2])/(2*density);
        spine[k+1] = spine[prev+1]+s*(spine[k+3]+spine[prev+3])/(2*density);
      }
    }
    for (let k=0; k<parts.length; k++) {
      const { kind, side, start, hinge } = parts[k], end = parts[k+1]?.start ?? p.length;
      const fan = kind==='wing', paddle = kind==='paddle';
      const yaw = fan ? side*(.16*alert-.12*drive+.089*sin(2.9*t+side*.4))+.12*turn :
        paddle ? side*(.29*sin(beat*1.95)+.12*drive)+.13*turn : 0;
      const cy = cos(yaw), sy = sin(yaw);
      for (let i=start; i<end; i+=3) {
        let x = rest[i], y = rest[i+1], z = rest[i+2];
        let nx = normals[i], ny = normals[i+1], nz = normals[i+2];
        if (fan || paddle) {
          const dx = x-side*.093, dz = z-.15;
          x = side*.093+cy*dx-sy*dz;
          z = .15+sy*dx+cy*dz;
          const u = nx;
          nx = cy*u-sy*nz;
          nz = sy*u+cy*nz;
        }
        let roll = 0, base = 0, pivot = 0;
        switch (kind) {
          case 'cirrus':
          case 'beard':
            base = kind==='cirrus' ? .104 : -.073;
            pivot = side*(kind==='cirrus' ? .066 : .045);
            // Only free ends sway; buried roots follow the skull.
            if (kind==='cirrus' ? y>base : y<base) {
              roll = .12*clamp(abs(y-base)*18)*sin(3.7*t+14*y+side*.8);
              z += (y-base)*.1*sin(2.6*t+19*y);
            }
            break;
          case 'foil': {
            base = side*.257;
            const reach = max(0,abs(y)-.257);
            roll = side*((.31+.34*drive+.08*alert)*sin(beat-1.75*reach+2.4*z)+.19*turn);
            break;
          }
          case 'clavus':
            x += .053*clamp((-.33-z)*6)*(.5*sin(beat-.7)+turn);
            break;
          case 'wing':
          case 'paddle':
            pivot = side*.098;
            roll = side*(paddle ? .28*sin(beat*1.95+1) :
              (.126+.124*drive)*sin(3.8*t+5*z+side*.43)+.078*clamp((abs(x)-.12)*3)*sin(5*t+15*z+8*x));
            break;
          case 'spines':
            base = hinge[(i-start)/3];
            roll = .096*sin(3.7*t+9*z);
            z += (y-base)*(.21*alert-.15*drive);
            break;
          case 'comb':
            base = hinge[(i-start)/3];
            roll = (.27+.29*drive+.09*alert)*sin(6.2*t+33*z);
            break;
          case 'thread':
            base = -.032;
            roll = .19*sin(3.63*t+19*z+side*.35)+.15*turn;
            y += (.426-z)*.051*sin(4.1*t+23*z);
            break;
        }
        if (roll) {
          const c = cos(roll), s = sin(roll), dx = x-pivot, dy = y-base, u = nx;
          x = pivot+dx*c-dy*s;
          y = base+dx*s+dy*c;
          nx = u*c-ny*s;
          ny = u*s+ny*c;
        }
        // A spread fan belongs to the shoulder; warping it by the
        // caudal stroke would curl the outside rays around the tail.
        const anchor = fan || paddle ? .14 : z, dz = z-anchor;
        const bin = centre+density*anchor, a = 4*Math.floor(bin), f = bin-a*.25;
        const u = lerp(spine[a+2],spine[a+6],f), v = lerp(spine[a+3],spine[a+7],f);
        const len = sqrt(u*u+v*v), s = u/len, c = v/len;
        p[i] = lerp(spine[a],spine[a+4],f)+x*c+dz*s;
        p[i+1] = y;
        p[i+2] = lerp(spine[a+1],spine[a+5],f)-x*s+dz*c;
        n[i] = nx*c+nz*s;
        n[i+1] = ny;
        n[i+2] = nz*c-nx*s;
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

export function twilightAnimal(id, lite = false, ultra = false) {
  const skin = new Skin();
  skin.part('trunk');
  switch (id) {
    case 'lionfish': lionfish(skin,lite,ultra && !lite); break;
    case 'sunfish': sunfish(skin,lite); break;
    case 'oarfish': oarfish(skin,lite); break;
    default: throw new RangeError('Unknown twilight visitor: '+id);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(skin.positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(skin.colors,3));
  // None of these animals produces its own light.
  geometry.setAttribute('glow',new THREE.BufferAttribute(new Float32Array(skin.positions.length/3),1));
  geometry.setIndex(skin.indices);
  geometry.computeVertexNormals();
  geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  geometry.boundingSphere = new THREE.Sphere(v3(0,0,0),id === 'sunfish' ? .95 : .77);
  return { geometry, animate: swim(id,geometry,skin.parts) };
}
