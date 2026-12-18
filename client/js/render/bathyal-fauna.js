// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Sphere, Vector3, Color } from 'three';

const { sin, cos, PI, abs, max, min, sqrt } = Math, TAU = PI * 2;
const sat = x => min(1, max(0, x));
const mix = (a, b, t) => a + t * (b - a);
const tint = (a, b, t) => new Color(a).lerp(new Color(b), sat(t));
const ink = 0x100f21, pearl = 0xffecd1;

// All the seams that need to bend together are sampled in the same bind
// space. A part is a span of vertices, never another Object3D or draw call.
class Skin {
  p = [];
  c = [];
  f = [];
  parts = [];
  dye = new Color();

  constructor(lite) {
    this.lite = lite;
  }

  vertex(x, y, z, color, light = 1) {
    this.dye.set(color).multiplyScalar(light).toArray(this.c, this.c.length);
    this.p.push(x, y, z);
    return this.p.length / 3 - 1;
  }

  // Each sample emits one vertex. Single-point ends collapse to triangle
  // fans, shared longitudes close without a second normal at the seam.
  surface(rows, sides, point, { open, reverse, start, end } = {}) {
    let prev;
    for (let j = 0; j <= rows; j++) {
      const ring = [], pole = (!j && start) || (j === rows && end);
      for (let i = 0; i < (pole ? 1 : sides + (open ? 1 : 0)); i++)
        ring.push(point(j, TAU * i / sides, i));
      if (prev) {
        const a = reverse ? ring : prev, b = reverse ? prev : ring;
        for (let i = 0; i < sides; i++) {
          const k = open ? i + 1 : (i + 1) % sides;
          if (a.length > 1) this.f.push(a[i], a[k], b[i] ?? b[0]);
          if (b.length > 1) this.f.push(a[k] ?? a[0], b[k], b[i]);
        }
      }
      prev = ring;
    }
  }

  oval(x, y, z, w, h, d, color, n = 8) {
    const m = Math.ceil(n / 2);
    this.surface(m, n, (j, a) => {
      const t = PI * j / m, r = sin(t);
      return this.vertex(x + w*r*cos(a), y + h*r*sin(a), z - d*cos(t), color, .88 + .12*r*sin(a));
    }, { start:true, end:true });
  }

  // Swept tapered sections [x,y,z,radius,optional dye]. Project the
  // previous spoke onto each new joint plane, so claws don't corkscrew.
  tube(path, color, n = 6) {
    const axis = new Vector3(), u = new Vector3(), v = new Vector3();
    const last = path.length - 1;
    this.surface(last, n, (j, a, i) => {
      const [x,y,z,r,dye] = path[j];
      if (!i) {
        const b = path[min(j+1,last)], p = path[max(j-1,0)];
        axis.set(b[0]-p[0], b[1]-p[1], b[2]-p[2]).normalize();
        if (!j) abs(axis.x) > .8 ? u.set(0,1,0) : u.set(1,0,0);
        v.crossVectors(axis,u).normalize();
        u.crossVectors(v,axis);
      }
      const h = r*cos(a), k = r*sin(a);
      return this.vertex(x + h*u.x + k*v.x, y + h*u.y + k*v.y, z + h*u.z + k*v.z, dye ?? color);
    }, { start:!path[0][3], end:!path[last][3] });
  }

  part(move) {
    this.parts.push({ from:this.p.length, move });
  }

  finish(radius) {
    const geometry = new BufferGeometry(), rest = new Float32Array(this.p);
    const position = new BufferAttribute(rest.slice(), 3).setUsage(DynamicDrawUsage);
    const normal = new BufferAttribute(new Float32Array(rest.length), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3));
    // Reflective deep-water eyes, not light organs.
    geometry.setAttribute('glow', new BufferAttribute(new Float32Array(position.count), 1));
    geometry.setIndex(this.f);
    geometry.computeVertexNormals();
    geometry.boundingSphere = new Sphere(new Vector3(), radius);
    const parts = this.parts, first = parts[0].from, index = geometry.index.array;
    let face = 0;
    while (index[face]*3 < first) face += 3;
    function animate(t, drive = 0, turn = 0, alert = 0, time = t) {
      for (let j = 0; j < parts.length; j++) {
        const part = parts[j], end = parts[j+1]?.from ?? rest.length;
        part.move(rest, position.array, part.from, end, t, drive, turn, alert, time);
      }
      updateNormals(position.array, normal.array, index, face, first);
      position.needsUpdate = normal.needsUpdate = true;
    }
    return { geometry, animate };
  }
}

// Area-weighted normals for the moving suffix only, without temporary
// vectors per animal per tick. The static head/shell keeps its bind normals.
function updateNormals(p, n, index, face, first) {
  n.fill(0, first);
  for (let k = face; k < index.length; k += 3) {
    const a = index[k]*3, b = index[k+1]*3, c = index[k+2]*3;
    const x = p[b]-p[a], y = p[b+1]-p[a+1], z = p[b+2]-p[a+2];
    const u = p[c]-p[a], v = p[c+1]-p[a+1], w = p[c+2]-p[a+2];
    const i = y*w-z*v, j = z*u-x*w, l = x*v-y*u;
    n[a] += i; n[a+1] += j; n[a+2] += l;
    n[b] += i; n[b+1] += j; n[b+2] += l;
    n[c] += i; n[c+1] += j; n[c+2] += l;
  }
  for (let i = first; i < n.length; i += 3) {
    const x = n[i], y = n[i+1], z = n[i+2], r = 1/sqrt(x*x + y*y + z*z);
    n[i] = x*r; n[i+1] = y*r; n[i+2] = z*r;
  }
}

// Recessed orbital fold, dark limbus, radially flecked iris, corneal dome.
// Slit pupils on the octopus, a near-circular green tapetum on the shark.
function eye(s, side, x, y, z, r, octopus) {
  const n = s.lite ? 12 : 28, f = octopus ? .69 : .35, g = sqrt(1-f*f);
  const rings = [
    [1.06,-1.06,octopus ? 0xdd754b : 0x607887], [1.28,-.48,octopus ? 0xe79576 : 0xa4bcc5], [1.14,.03,octopus ? 0xffc094 : 0xd3e3dc],
    [1.02,.07,0x4b3751], [.98,.14,ink], [.88,.28,octopus ? 0x884639 : 0x1c736f],
    [.76,.375,octopus ? 0xc27d45 : 0x85fff0], [.68,.4,octopus ? 0xe3ac53 : 0x47d8b2],
    [.65,.41,0x051622], [.43,.46,0x081420], [0,.5,octopus ? 0x292535 : 0x174543]
  ];
  s.surface(rings.length-1,n,(j,a) => {
    const [w,d,c] = rings[j], h = w*r*cos(a), k = w*r*sin(a)*(octopus && j>=7 ? .58 : 1);
    const light = j>=5 && j<=7 ? .85+.26*cos(11*a)-.23*sin(a) : .91+.09*sin(a);
    return s.vertex(side*(x + g*d*r - f*h), y+k, z + f*d*r + g*h, c, light);
  }, { reverse:side>0, end:true });
  for (const [u,v,size] of [[.32,.21,.137],[.08,.38,.062]]) {
    s.oval(side*(x+r*(.437*g-f*u)), y+r*v, z+r*(.437*f+g*u), size*r, size*r*.78, size*r, 0xdfffff, s.lite ? 4 : 7);
    if (s.lite) break;
  }
}

// --- Chimaera: a short heavy cranium, lateral-line canals, and a filament
// making up nearly half the length. Cross sections run tail -> rostrum.
const sharkSections = [
  // z, vertical centre, half width, dorsal and ventral radii
  [-.5,.01,0,0,0],[-.46,.007,.0018,.002,.002],[-.403,.003,.0026,.003,.003],
  [-.35,.001,.0035,.004,.004],[-.3,0,.005,.005,.006],[-.255,0,.006,.007,.008],
  [-.21,0,.007,.009,.01],[-.168,0,.009,.012,.012],[-.13,0,.012,.015,.015],
  [-.09,0,.015,.019,.018],[-.05,.001,.018,.022,.021],[-.01,.002,.021,.026,.025],
  [.03,.003,.025,.031,.029],[.07,.004,.029,.036,.034],[.105,.005,.033,.042,.04],
  [.14,.006,.037,.048,.046],[.18,.007,.042,.054,.052],[.215,.008,.046,.06,.058],
  [.25,.009,.05,.065,.064],[.285,.01,.054,.069,.069],[.31,.011,.056,.071,.07],
  [.335,.012,.058,.073,.069],[.36,.012,.06,.074,.066],[.38,.012,.061,.073,.062],
  [.4,.012,.059,.069,.056],[.42,.012,.056,.062,.05],[.435,.012,.05,.055,.045],
  [.449,.013,.044,.046,.039],[.46,.014,.036,.037,.033],[.475,.016,.028,.028,.025],
  [.487,.018,.02,.018,.019],[.496,.019,.012,.009,.012],[.5,.019,0,0,0]
];
function flank(j, a) {
  const [z,y,w,h,d] = sharkSections[j], v = sin(a);
  return [w*cos(a), y+(v>0 ? h : d)*v, z];
}

// Integrate the local heading along a constant-length spine. Sampling the
// curve once per stroke keeps the filament from stretching on a hard turn.
function spine() {
  const count = 48, ds = .74/count;
  const dx = new Float32Array(count+1), dz = new Float32Array(count+1);
  return (rest, p, from, to, t, drive, turn, alert) => {
    const phase = 4.25*t, wave = .18 + .39*drive + .1*alert;
    dz[0] = .24;
    for (let i=1; i<=count; i++) {
      const u = (i-.5)/count, a = u*(wave*sin(phase-5.9*u) + .72*turn);
      dx[i] = dx[i-1]+ds*sin(a);
      dz[i] = dz[i-1]-ds*cos(a);
    }
    for (let i=from; i<to; i+=3) {
      const z = rest[i+2];
      if (z >= .24) continue;
      const x = rest[i], u = (.24-z)/ds, k = min(count-1,Math.floor(u));
      const h = dx[k+1]-dx[k], v = dz[k+1]-dz[k];
      p[i] = dx[k] + h*(u-k) - v*x/ds;
      p[i+2] = dz[k] + v*(u-k) + h*x/ds;
    }
  };
}

function wings(rest, p, from, to, t, drive, turn, alert) {
  const phase = t*3.85 + .24*sin(1.2*t);
  for (let i = from; i < to; i += 3) {
    const x = rest[i], y = rest[i+1]+.026, z = rest[i+2];
    const side = x<0 ? -1 : 1, r = max(0, abs(x)-.043), u = r/.24;
    const a = (.27+.41*drive+.1*alert)*sin(phase-1.18*u+7*(z-.25)) + side*turn*.33;
    p[i] = x + side*(r*(cos(a)-1) - y*sin(a));
    p[i+1] = -.026 + y*cos(a) + r*sin(a);
  }
}

function chimaera(s) {
  const fine = !s.lite, silver = 0xcbd9d4, slate = 0x53687f, plum = 0x3a3c56;
  for (const q of [-1,1]) {
    eye(s,q,.052,.035,.409,.027,false);
    // A single, recurved opercular cleft, backed by a raised silver lip.
    const gill = [[.043,.049,.339],[.055,.031,.337],[.058,.008,.338],
      [.055,-.012,.347],[.05,-.023,.359],[.04,-.033,.38]];
    s.tube(gill.map(([x,y,z])=>[q*x,y,z,.0031]),ink,fine ? 7 : 4);
    s.tube(gill.map(([x,y,z])=>[q*(x-.001),y,z+.005,.0038]),silver,fine ? 7 : 4);
    // Electroreceptive canals branch forward round the orbit.
    for (const line of [
      [[.058,.017,.34],[.061,.01,.371],[.059,.001,.4],[.051,.001,.431],
       [.043,.01,.451],[.033,.014,.466],[.019,.015,.49]],
      [[.059,.005,.394],[.055,-.01,.402],[.046,-.023,.418],[.032,-.026,.439]],
      [[.042,.011,.451],[.034,.034,.456],[.021,.053,.448],[.008,.064,.44]]
    ]) {
      const path = line.map(([x,y,z])=>[q*x,y,z,fine ? .00155 : .002]);
      s.tube(path,0x596874,fine ? 5 : 3);
      if (fine) for (const [x,y,z] of path)
        s.oval(x+q*.001,y,z,.0017,.002,.002,plum,5);
    }
    // Nasal pits and the downturned mouth under the rostrum.
    s.oval(q*.017,-.007,.469,.008,.005,.01,0xb6b9ac,fine ? 9 : 6);
    s.oval(q*.018,-.01,.47,.005,.003,.007,ink,fine ? 7 : 4);
    s.tube([[q*.032,-.029,.431,.0005],[q*.024,-.027,.443,.0035],
      [q*.012,-.024,.452,.003],[0,-.023,.455,.002]],plum,fine ? 7 : 4);
  }
  s.oval(0,-.033,.419,.033,.011,.034,silver,fine ? 13 : 8);
  // The leading dorsal spine projects above the high, swept first sail.
  s.tube([[0,.068,.308,.007],[0,.092,.304,.0056],[0,.133,.291,.0043],
    [0,.17,.273,.0029],[0,.2,.253,0,pearl]],0x948883,fine ? 10 : 6);

  s.part(spine());
  const last = sharkSections.length-1;
  s.surface(last,fine ? 34 : 16,(j,a,i)=>{
    const [x,y,z] = flank(j,a), v = sin(a);
    const paint = tint(silver,slate,.29+.8*v);
    paint.lerp(new Color(0x617a85),sat(.6-abs(v-.12)*4));
    paint.lerp(new Color(0xf5e8d6),sat(-1.4*v-.52));
    const fleck = sin(9*a+4*j)*sin(3*a-6.7*j);
    return s.vertex(x,y,z,paint,.94 + (v>0 ? .21 : .06)*fleck + .035*cos(i*2.7));
  },{start:true,end:true});
  for (const q of [-1,1]) {
    const line = [];
    for (let j = 6; j <= 21; j++) {
      const [x,y,z] = flank(j,.13+.12*sin(.7*j));
      line.push([q*x,y,z,.0009+.000045*j]);
      // Irregular nacreous ocelli, largest beneath the dorsal fin.
      if (fine) for (let k = 0; k < 3; k++) {
        const [a,b,c] = flank(j,.32+.38*k+.12*sin(4*j+k));
        const r = (.001+.00017*j)*(.76+.25*sin(j*2+k*5));
        s.oval(q*a*.996,b-.0005,c+.002*cos(j*4+k),r*.52,r*.82,r*1.69,k===2 ? 0xa3b9bb : 0xdde0d2,6);
      }
    }
    s.tube(line,0xdde7cc,fine ? 6 : 4);
  }
  // Median fins. Each station specifies the buried root and the point
  // where the ray meets the dark trailing selvage.
  function sail(stations, lower) {
    const m = fine ? 6 : 3;
    s.surface(stations.length-1,m,(j,a,i)=>{
      const [z,y,b,h] = stations[j], v = i/m;
      return s.vertex(0,mix(y,h,v),mix(z,b,v),
        tint(slate,plum,v**3),(.89+.11*cos(j*PI))*(1+.27*sin(PI*v)));
    },{open:true,reverse:lower});
  }
  sail([[.198,.061,.135,.081],[.21,.062,.166,.092],[.225,.064,.197,.103],
    [.24,.066,.215,.117],[.255,.07,.227,.133],[.27,.073,.235,.15],
    [.28,.075,.243,.162],[.29,.076,.252,.17],[.308,.077,.271,.174]]);
  const back = [], anal = [];
  for (let j=3; j<=15; j++) {
    const [z,y,,h,d] = sharkSections[j], u = (j-3)/12;
    back.push([z,y+.76*h,z-.04,y+h+.006+.024*sin(PI*u)**.8]);
    if(j<=11) anal.push([z,y-.71*d,z-.043,y-d-.002-.022*sin(PI*(j-3)/8)]);
  }
  sail(back); sail(anal,true);
  // Lobate ventral fins.
  for (const q of [-1,1]) {
    const m = fine ? 10 : 6, n = fine ? 10 : 4;
    s.surface(m,n,(j,a,i)=>{
      const u=j/m, v=i/n;
      return s.vertex(q*(.012+.081*u),-.012-.044*u+.011*sin(v*PI)*(1-u),
        .135-.118*u-(.084-.082*u)*v+.005*u*sin(PI*v),tint(silver,slate,.26+.68*u+.16*v),.91+.09*cos(i*PI));
    },{open:true,reverse:q>0});
  }

  s.part(wings);
  for (const q of [-1,1]) {
    const m=fine ? 21 : 12, n=fine ? 24 : 10;
    s.surface(m,n,(j,a,i)=>{
      const u=j/m, v=i/n, r=sin(PI*v);
      const leading = .334-.08*u-.166*u*u;
      const trailing = .206-.156*sin(u*2.36)-.016*u;
      const y = -.026+.023*u-.026*sin(u*PI)+.026*r*(1-u) + .0016*cos(i*PI)*sin(u*PI);
      const color = tint(0x9eafb9,slate,.4*u+.22*v+.12*sin(PI*u));
      color.lerp(new Color(plum),sat((max(v,u)-.8)*4.8));
      if (!i) color.lerp(new Color(0xd6dcc3),.76);
      return s.vertex(q*(.033+.245*u+(.01+.006*u)*r),y,mix(leading,trailing,v),
        color,.91+.09*cos(i*PI));
    },{open:true,reverse:q>0});
  }
}

// --- Bathynomus. Seven pairs of pereopods. Keep the last hooked joint
// rigid and solve for the knee on the intersection of two spheres (hip,
// ankle). The pole is outward and up. Only one solve per limb per frame.
const stride = .16, stance = .62;
function leg(s, q, k) {
  const d = (3-k)/3, z = .216-.065*k;
  const hip = new Vector3(.162-.014*d*d,.078,z+d*.01);
  const ankle = new Vector3(.27-.018*d*d,.027,z+d*.139);
  const femur = .084+.032*d*d, shin = .081+.031*d*d;
  const axis = new Vector3(), joint = new Vector3(), foot = new Vector3();
  function solve() {
    axis.subVectors(foot,hip);
    const distance = axis.length();
    axis.divideScalar(distance);
    const reach = (femur*femur-shin*shin+distance*distance)/(2*distance);
    joint.set(.76,1,.12*d);
    joint.addScaledVector(axis,-joint.dot(axis)).setLength(sqrt(max(0,femur*femur-reach*reach)));
    joint.addScaledVector(axis,reach).add(hip);
  }
  foot.copy(ankle);
  solve();
  const socket = hip.clone(), knee = joint.clone(), sides = s.lite ? 4 : 8;
  const bone=0xe3ceb5, shell=0xb8a7a3, crease=0x584455, clay=0x94767a;
  // Translation weights per hoop: the cuticle can flex at a joint but
  // the leg segments and their narrowing bands keep their lengths.
  const path = [], weights = [];
  function ring(a,b,r,c,dx=0,dy=0,dz=0) {
    const v = hip.clone().multiplyScalar(1-a-b).addScaledVector(knee,a).addScaledVector(ankle,b);
    path.push([q*(v.x+dx),v.y+dy,v.z+dz,r,c]);
    weights.push(a,b);
  }
  ring(0,0,.019,crease,-.048,.043);
  ring(0,0,.025,clay);
  if (!s.lite) ring(.16,0,.018,crease);
  ring(.43,0,.02,shell);
  if (!s.lite) ring(.84,0,.016,clay);
  ring(1,0,.018,bone);
  ring(.89,.11,.012,crease);
  ring(.66,.34,.014,clay);
  if (!s.lite) {
    ring(.48,.52,.013,shell);
    ring(.42,.58,.009,crease);
  }
  ring(.22,.78,.011,bone);
  ring(0,1,.009,clay);
  if (!s.lite) ring(0,1,.007,bone,-.005,-.01,.003*d);
  ring(0,1,.005,crease,-.011,-.017);
  ring(0,1,0,ink,-.03,-.027,-.012*d);
  s.part((rest,p,from,to,distance,drive) => {
    // Distance in body lengths, NOT seconds. A rear-to-front wave on
    // each side, half a cycle apart. Constant backwards foot velocity
    // exactly cancels travel until toe-off, independent of acceleration.
    const cycle = distance/stride + .36*k + (q>0 ? .5 : 0);
    const phase = cycle-Math.floor(cycle);
    const u = sat((phase-stance)/(1-stance));
    const lift = sin(PI*u)**2 * sat(6*drive);
    // The socket settles under load, then folds inward for recovery;
    // transfer the weight without bobbing the heavy dorsal armour.
    const load = sin(PI*sat(phase/stance))**2 * sat(6*drive);
    hip.copy(socket);
    hip.y += .013*lift-.008*load;
    hip.x += .006*load-.009*lift;
    foot.copy(ankle);
    foot.z += stride*(stance*.5-phase+u*u*(3-2*u));
    foot.y += .042*lift;
    foot.x -= .021*lift;
    solve();
    hip.sub(socket);
    joint.sub(knee);
    foot.sub(ankle);
    let i = from;
    for (let j=0; j<weights.length; j+=2) {
      const a=weights[j], b=weights[j+1];
      const dx = q*(a*joint.x+b*foot.x+(1-a-b)*hip.x);
      const dy = a*joint.y+b*foot.y+(1-a-b)*hip.y;
      const dz = a*joint.z+b*foot.z;
      const end = min(to,i+sides*3);
      for (; i<end; i+=3) {
        p[i] = rest[i]+dx;
        p[i+1] = rest[i+1]+dy;
        p[i+2] = rest[i+2]+dz;
      }
    }
  });
  s.tube(path,clay,sides);
}

function feelers(rest,p,from,to,distance,drive,turn,alert,time) {
  for (let i=from; i<to; i+=3) {
    const x = rest[i], q = x>0 ? 1 : -1, u = sat((abs(x)-.045)/.22);
    const beat = time*2.42+q*.94-1.33*u;
    const sweep = q*(.38*sin(beat)+.41*alert+.12*sin(2.71*beat)) + .35*turn;
    const a = sweep*u, dx = x-q*.045, dz = rest[i+2]-.338;
    p[i] = q*.045 + dx*cos(a) + dz*sin(a);
    p[i+1] = rest[i+1] + u*(.041*cos(beat*1.37+q)+.03*alert-.021+.014*drive*sin(TAU*distance/stride-2*u));
    p[i+2] = .338 + dz*cos(a) - dx*sin(a);
  }
}

function isopod(s) {
  const fine=!s.lite, bone=0xe3ceb5, shell=0xb8a7a3, crease=0x584455, clay=0x94767a;
  const sides = fine ? 24 : 14;
  // Soft belly and cephalic shield lie underneath the overlapping tergites.
  s.oval(0,.119,-.016,.151,.066,.391,clay,fine ? 14 : 8);
  s.oval(0,.15,.263,.142,.093,.099,shell,fine ? 15 : 10);
  for (const q of [-1,1]) {
    // Kidney-shaped compound eyes set into a ridged brow.
    s.oval(q*.107,.153,.318,.039,.035,.031,clay,fine ? 10 : 7);
    s.oval(q*.112,.154,.321,.035,.026,.03,ink,fine ? 12 : 8);
    if (fine) {
      for (let j=-1; j<=1; j++) for (let k=-2; k<=2; k++) {
        const a = .75+k*.43+j*.12, r = sqrt(1-.154*j*j);
        s.oval(q*(.112+.0335*r*sin(a)),.154+j*.01,.321+.029*r*cos(a),
          .004,.004,.004,k===0 && j===1 ? pearl : 0x384252,4);
      }
    }
    s.tube([[q*.142,.156,.29,.002],[q*.136,.176,.301,.007],[q*.126,.185,.312,.01],[q*.105,.19,.324,.012],
      [q*.078,.163,.343,.009],[q*.043,.136,.356,.005]],bone,fine ? 7 : 4);
    // Mandible under the eye shield.
    s.oval(q*.032,.099,.336,.032,.038,.032,clay,fine ? 9 : 6);
    s.tube([[q*.054,.105,.325,.012],[q*.041,.078,.353,.018],
      [q*.016,.065,.36,.011],[q*.002,.079,.369,0]],crease,fine ? 7 : 4);
  }
  // From recessed front edge to flared rear lip and undercut. The side
  // flanges sweep back more sharply than the central vault.
  function plate(z,w,h,len,thorax) {
    const profile = fine && thorax ?
      [[-.46,.85,crease],[-.25,.97,clay],[.03,1,shell],[.35,1.01,shell],
        [.68,1.03,shell],[.79,1.025,bone],[.85,.98,clay],[.76,.87,crease]] :
      [[-.46,.86,crease],[-.1,1,clay],[.57,1.025,shell],[.84,1.03,bone],[.76,.89,crease]];
    const n = thorax ? sides : (fine ? 18 : 10);
    s.surface(profile.length-1,n,(j,a,i)=>{
      const [v,r,c]=profile[j], u = i*2/n-1, theta = 1.55*u;
      const flank = abs(u)**5, keel = abs(u)**16;
      const x = w*r*(sin(theta)+.115*u*flank);
      const y = .096 + h*r*cos(theta) - .032*flank + .006*keel;
      const back = z-len*(v + flank*(.28+.37*v) + .08*cos(4*theta));
      const light = .95 + .058*cos(i*4+j*3+15*z) - .11*flank + .082*cos(9*theta);
      return s.vertex(x,y,back,c,light);
    },{open:true});
  }
  for (let j=0; j<7; j++) {
    const z = .238-.065*j, w=.148+.032*sin((j+.3)*.474);
    if (fine) s.oval(0,.104,z-.013,w*.93,.056,.046,clay,10);
    plate(z,w,.132+.033*sin(.54*j+.4),.068,true);
    // Acute coxal plates overlap the leg sockets.
    for (const q of [-1,1]) {
      const a = w*q;
      s.tube([[a*.86,.148,z-.002,.017,clay],[a,.129,z-.024,.026],
        [a*1.102,.095,z-.056,.022],[a*1.22,.065,z-.114,0,bone]],shell,fine ? 7 : 4);
      if (fine) for (let k=1; k<=3; k++) {
        const angle = k*.25, h=.132+.033*sin(.54*j+.4);
        s.oval(a*1.02*sin(angle),.096+h*1.02*cos(angle),z-.034,.005,.004,.007,
          k===2 ? clay : bone,4);
      }
    }
  }
  for (let j=0; j<5; j++) plate(-.219-.028*j,.141-.005*j,.118-.011*j,.031,false);
  // Pleotelson with a toothed margin between two bilobed uropods.
  s.oval(0,.102,-.382,.124,.067,.099,shell,fine ? 14 : 9);
  for (let j=-5; j<=5; j++) {
    const a = j*.246, x = sin(a), z = cos(a);
    s.tube([[.097*x,.121,-.382-.058*z,.016],
      [.118*x,.107,-.382-.086*z,.015,bone],[.139*x,.086,-.382-.118*z,0,clay]],shell,fine ? 6 : 4);
  }
  for (const q of [-1,1]) for (let j=0; j<2; j++) {
    const x = q*(.139+.033*j), z = -.38+.024*j;
    s.tube([[q*.101,.105,-.298,.018,crease],[x,.089,z+.043,.028,clay],
      [x*1.07,.081,z,.029],[x*1.09,.075,z-.048,.023,bone],
      [x*1.12,.065,z-.09,0]],shell,fine ? 8 : 5);
  }

  for (const q of [-1,1]) for (let k=0; k<7; k++) leg(s,q,k);
  // Short inner antennules sample above the gnathal palps; both
  // continue to probe even between bouts of walking.
  for (const q of [-1,1]) {
    s.part((rest,p,from,to,distance,drive,turn,alert,time)=>{
      const reach = time*4.2 + q*.86;
      for (let i=from; i<to; i+=3) {
        const u = sat(12*(rest[i+2]-.336));
        const high = rest[i+1]>.112;
        p[i] = rest[i]+q*u*(high ? .027*sin(reach) : -.018*cos(1.72*reach));
        p[i+1] = rest[i+1]+u*(high ? .021*cos(reach) : .024*sin(1.72*reach));
        p[i+2] = rest[i+2]-u*.014*alert;
      }
    });
    s.tube([[q*.078,.096,.322,.014],[q*.093,.073,.349,.011],
      [q*.07,.049,.376,.007,bone],[q*.038,.061,.383,0]],clay,fine ? 6 : 4);
    s.tube([[q*.024,.133,.339,.012],[q*.021,.145,.373,.009],
      [q*.061,.162,.409,.005,bone],[q*.109,.151,.438,0]],clay,fine ? 6 : 4);
  }
  s.part(feelers);
  for (const q of [-1,1]) {
    const antenna = [[q*.045,.12,.338,.016],[q*.058,.106,.379,.013],
      [q*.082,.103,.41,.012,bone],[q*.102,.117,.434,.009,crease]];
    const n = fine ? 20 : 8;
    for (let j=0; j<=n; j++) {
      const u=j/n;
      antenna.push([q*(.117+.154*u),.128+.037*sin(PI*u)-.033*u,.447+.051*sin(2.19*u),
        .007*(1-u),j%2 ? bone : clay]);
    }
    s.tube(antenna,clay,fine ? 7 : 4);
  }
}

// --- Grimpoteuthis. Steer with the paired mantle fins. The arms, cirri,
// web and suckers must follow one deformation field, even at the curled tips.
function bell(rest,p,from,to,t,drive,turn,alert) {
  const phase = t*2.94+.22*sin(.85*t);
  const breath = sin(phase)*(.032+.031*drive);
  const pump = cos(phase-.32)*(.021+.022*drive);
  for (let i=from; i<to; i+=3) {
    const x = rest[i], y = rest[i+1], z = rest[i+2];
    const u = sat((-y-.075)*2.56), v = sat((y-.06)*2.38);
    if (!u) {
      const bulge = 1-v*breath + pump*4*v*(1-v);
      p[i] = x*bulge;
      p[i+1] = y*(1+.82*v*breath);
      p[i+2] = (z+.06)*bulge-.06-.022*v*v*drive;
      continue;
    }
    const ripple = sin(phase-3.1*u+x*3.8+z*1.75);
    const squeeze = u*u*((.109+.103*drive)*ripple - .167*alert);
    const scale = 1 + squeeze;
    const curl = sat((x*x+z*z-.1)*6);
    const sway = .14*curl*sin(3*t-5*u+4*x-3*z);
    p[i] = x*scale - .085*turn*u*u + z*sway;
    p[i+1] = y + .19*squeeze + (.024*u*u+.041*curl)*sin(3.9*t+8*x-7*z);
    p[i+2] = z*scale - .042*u*u*drive - x*sway;
  }
}

function ears(rest,p,from,to,t,drive,turn,alert) {
  const phase = 3.58*t+.35*sin(1.32*t);
  for (let i=from; i<to; i+=3) {
    const x = rest[i], y = rest[i+1]-.218, z = rest[i+2];
    const q = x>0 ? 1 : -1, r = abs(x)-.174;
    const stroke = (.43+.37*drive+.06*alert)*sin(phase-5.1*r+3.4*z);
    const a = .125 + sat(7*r)*(stroke - q*turn*.32);
    p[i] = q*(.174+r*cos(a)-y*sin(a));
    p[i+1] = .218+r*sin(a)+y*cos(a);
    p[i+2] = z - r*(.11*drive+.12*sin(phase-3*r));
  }
}

// Shift each domed eye under its orbital fold. Leave the base embedded
// and let only the exposed pupil constrict, without scaling the eyelid.
function gaze(q) {
  return (rest,p,from,to,t,drive,turn,alert) => {
    const scan = .009*sin(t*1.19+.7*q)+.013*turn;
    const rise = .006*sin(t*1.6+.4*q);
    const aperture = .13*sin(1.7*t)-.28*alert;
    for (let i=from; i<to; i+=3) {
      const x=rest[i], y=rest[i+1], z=rest[i+2];
      const depth = (.724*(q*x-.21)+.69*(z-.174))/.056;
      const w = sat(.66+1.65*depth);
      p[i] = x-.69*w*scan;
      p[i+1] = y+w*rise+(y-.015)*aperture*sat((depth-.32)*12);
      p[i+2] = z+.724*q*w*scan;
    }
  };
}

function dumbo(s, ultra) {
  const fine = !s.lite, rose=0xb53f50, coral=0xf47c59, ochre=0xffaa77, blush=0xffd5ac;
  s.part(bell);
  const mantle = [
    // height, width, depth, setback, pigment
    [-.259,0,0,.01,0x552739],[-.228,.096,.09,.009,0x822f40],
    [-.18,.145,.128,.005,0xad454d],[-.145,.164,.161,0,rose],
    [-.11,.191,.189,-.002,rose],[-.076,.222,.204,-.01,coral],
    [-.038,.237,.219,-.012,coral],[0,.248,.225,-.014,coral],
    [.048,.245,.221,-.009,0xef7654],[.092,.232,.211,.003,rose],
    [.114,.227,.216,.022,0xa83846],[.129,.229,.219,.026,0xf98767],
    [.168,.25,.248,.046,coral],[.212,.263,.269,.062,0xe95e48],
    [.258,.263,.276,.074,0xf27a56],[.301,.251,.268,.082,coral],
    [.345,.233,.25,.087,0xf99268],[.385,.207,.227,.087,ochre],
    [.422,.176,.196,.084,ochre],[.452,.144,.158,.079,0xffb985],
    [.476,.106,.11,.076,blush],[.492,.061,.068,.074,blush],[.5,0,0,.071,blush]
  ];
  const longitudes = ultra ? 60 : fine ? 32 : 16, first = s.p.length;
  s.surface(mantle.length-1,longitudes,(j,a,i)=>{
    const [y,w,d,b,c] = mantle[j];
    const patch = sin(7*a+j*2.11)*sin(j*3.26+2*a);
    const cloud = cos(5*a-1.15*j+sin(13*a))*sin(2*a+j*.93);
    const r = 1+.009*patch+.011*cloud;
    const hue = tint(c,cloud>0 ? rose : ochre,abs(cloud)*.34);
    return s.vertex(w*r*sin(a),y,d*r*cos(a)-b,hue,.9+.127*patch+.087*cos(i*2+j));
  },{start:true,end:true});
  // Freckled chromatophore fields. Offset the pigment along real mantle
  // edges; each tiny flush of colour follows the same breath as the skin.
  if (fine) for (let j=7; j<=20; j++) {
    const row = first + 3*(1 + (j-1)*longitudes);
    for (let k=0; k<(ultra ? 23 : 5); k++) {
      const u = (j*11+k*5.37+1.25*sin(k*j*4)) % longitudes, i = Math.floor(u);
      const a = row + 3*i, b = row + 3*((i+1)%longitudes);
      const center = new Vector3().fromArray(s.p,a).lerp(new Vector3().fromArray(s.p,b),u-i);
      const along = new Vector3().fromArray(s.p,b).sub(new Vector3().fromArray(s.p,a)).normalize();
      const up = new Vector3().fromArray(s.p,a+3*longitudes).sub(new Vector3().fromArray(s.p,a-3*longitudes));
      const normal = new Vector3().crossVectors(along,up).normalize();
      up.crossVectors(normal,along);
      const r = .006+.004*cos(j+4.1*k);
      s.surface(1,ultra ? 8 : 5,(pole,angle)=>{
        const v = center.clone().addScaledVector(normal,pole ? .0016 : .0006);
        if (!pole) v.addScaledVector(along,r*cos(angle)).addScaledVector(up,.8*r*sin(angle));
        return s.vertex(v.x,v.y,v.z,(k+j)%3 ? 0xc94a44 : blush,pole ? .96 : .81);
      },{end:true});
    }
  }
  for (const q of [-1,1]) {
    // Soft swelling of the orbital hood and trailing mantle fold.
    s.oval(q*.155,.013,.116,.091,.085,.087,coral,fine ? 12 : 7);
    s.tube([[q*.11,.078,.184,.004],[q*.156,.084,.155,.019,coral],
      [q*.203,.082,.116,.022],[q*.226,.063,.071,.016,coral],[q*.235,.027,.034,.002]],ochre,fine ? 7 : 4);
    s.tube([[q*.174,.083,.126,.006],[q*.215,.096,.031,.011],
      [q*.209,.114,-.083,.012],[q*.177,.127,-.166,.011],
      [q*.094,.14,-.237,.008],[0,.147,-.264,.002]],ochre,fine ? 7 : 4);
  }
  // Ventral funnel with a rolled lip and dark recess.
  s.tube([[0,-.127,.159,.046,rose],[0,-.105,.208,.042],
    [0,-.094,.236,.033],[0,-.092,.252,.034,blush],
    [0,-.091,.257,.026,ochre],[0,-.091,.259,.021,0x7e3943],[0,-.091,.26,0,ink]],coral,fine ? 14 : 8);
  s.tube([[0,-.218,.009,.072],[0,-.245,.009,.059,coral],
    [0,-.257,.009,.047,ochre],[0,-.259,.009,.035,rose],
    [0,-.262,.009,0,ink]],rose,fine ? 14 : 7);

  // Eight fleshy ribs joined by a thinner, pleated umbrella. Both
  // surfaces use the same curved radial paths to keep their seams closed.
  const arm = [
    // radius, height, arm thickness
    [.151,-.03,.052],[.167,-.076,.052],[.185,-.137,.052],[.21,-.195,.05],
    [.243,-.244,.047],[.283,-.305,.043],[.316,-.36,.04],[.351,-.393,.035],
    [.395,-.419,.03],[.435,-.438,.025],[.468,-.448,.02],
    [.494,-.447,.016],[.516,-.435,.013],[.53,-.412,.009],[.526,-.384,0]
  ];
  const last = 10;
  function spoke(j,a,web) {
    const [r,y,w] = arm[j], u = j/last;
    const scallop = web ? .5-.5*cos(8*a) : 0;
    const curl = .04*sin(a*3+.62)+.047*sin(a*5+1.31);
    const angle = a+PI/8+curl*u*u+.033*sin(4*a+4*u)*u;
    const fold = .028*u*sin(16*a+3*u)*scallop;
    const d = r + (web ? w*(1.17-.86*u*u) : 0) - (.02*sin(PI*u)+.129*u*u)*scallop + fold;
    const h = y + (web ? w*.78*u : 0) + .026*cos(a*3-.63)*u*u + .099*u*u*scallop - fold;
    return [d*sin(angle),h,d*cos(angle),w];
  }
  s.surface(last,ultra ? 128 : fine ? 72 : 32,(j,a)=>{
    const [x,y,z] = spoke(j,a,true);
    const u = j/last, rib = .5+.5*cos(8*a);
    const pulse = sin(24*a+u*3)*cos(8*a-6*u);
    const c = tint(0xbe3e49,ochre,.17+.39*(1-rib)+.51*pulse);
    if (j<4) c.lerp(new Color(coral),1-j*.28);
    if (j===last) c.lerp(new Color(blush),.78);
    return s.vertex(x,y,z,c,.84+.1*cos(16*a+2*u)+.11*sin(5*a+j*2.01));
  },{reverse:true});
  for (let k=0; k<8; k++) {
    const a = k*PI/4;
    const path = arm.map((_,j)=>[...spoke(j,a,false),j<7 ? 0xdb6554 : j>10 ? ochre : coral]);
    s.tube(path,coral,ultra ? 12 : fine ? 8 : 5);
    // The oral face carries a single row of cupped suckers, each
    // flanked by paired tapering cirri (not a second row of suckers).
    for (let j=2; j<13; j += ultra ? 1 : fine ? 2 : 3) {
      const [px,py,pz,w] = path[j], r = Math.hypot(px,pz), x=px/r, z=pz/r;
      const radial = i => Math.hypot(path[i][0],path[i][2]);
      const angle = Math.atan2(path[j-1][1]-path[j+1][1],radial(j+1)-radial(j-1));
      const stalk = (v,h,c,offset=0) => {
        const b = r - w*v*sin(angle);
        return [b*x+w*offset*z,py-w*v*cos(angle),b*z-w*offset*x,w*h,c];
      };
      const cup = [stalk(.66,.38,rose),stalk(1.08,.37,ochre),stalk(1.19,.58,blush),
        stalk(1.33,.54,pearl),stalk(1.38,.35,0xce7257),stalk(1.39,0,0x662434)];
      s.tube(fine ? cup : [cup[0],cup[3],cup[5]],blush,ultra ? 9 : fine ? 5 : 4);
      if (fine && j<11) for (const q of [-1,1]) {
        s.tube([stalk(.54,.124,coral,.62*q),stalk(1.13,.08,blush,.93*q),
          stalk(1.7,0,ochre,.83*q)],rose,4);
      }
    }
  }
  for (const q of [-1,1]) {
    s.part(gaze(q));
    eye(s,q,.21,.015,.174,.056,true);
  }
  // Muscular leading rim, cupped blade and translucent-looking pale edge.
  s.part(ears);
  for (const q of [-1,1]) {
    const n = ultra ? 28 : fine ? 16 : 10, m = ultra ? 24 : fine ? 14 : 9;
    s.surface(m,n,(j,a)=>{
      const u = j/m, h = sin(a), v = cos(a), w = sqrt(1-u**3);
      const b = (.86+1.1*sin(PI*u))*w;
      const x = .199+.325*u, z = -.053-.124*u*u + .099*b*v;
      const y = .218+.087*u+.082*sin(PI*u)-.064*w*v*v+.054*(1-u*.77)*w*h;
      const rim = .65*v**6+.46*u**5;
      return s.vertex(q*x,y,z,tint(0xd6544d,blush,.17+.17*u+rim),
        .82+.16*h+.09*cos(8*a+2*u)+.05*sin(9*a+j*2));
    },{reverse:q>0,end:true});
  }
}

/** Metre-scale rest geometry: +Z forward, +Y up. Isopod origin at
 * sole level; dumbo is upright (one unit high), the others one unit long.
 * For a walker pass distance / body length as animate's first argument
 * and elapsed seconds as the optional fifth, so it still probes at rest. */
export function bathyalAnimal(id, lite = false, ultra = false) {
  const s = new Skin(lite);
  switch (id) {
    case 'chimaera': chimaera(s); break;
    case 'dumbo': dumbo(s,ultra && !lite); break;
    case 'isopod': isopod(s); break;
    default: throw new RangeError('Unknown bathyal animal: ' + id);
  }
  return s.finish(id==='dumbo' ? .91 : .66);
}
