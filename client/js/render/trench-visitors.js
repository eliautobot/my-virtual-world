// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Color, Vector3, Sphere } from 'three';

const { sin, cos, PI, min, max, abs, sqrt, floor } = Math, TAU = 2*PI;
const mix = (a,b,u) => a+(b-a)*u;
const sat = x => min(1,max(0,x));
const tint = (a,b,u) => new Color(a).lerp(new Color(b),sat(u));
const sides = [-1,1], bone = 0xffefd4, ink = 0x150f1c;

// A rig is a stack of transforms over contiguous spans of a single skin.
// Register small articulations before the parent stroke (e.g. pincers
// before arms), then play them from the bind pose on every time seek.
class Skin {
  p = [];
  c = [];
  faces = [];
  moves = [];
  dye = new Color();

  constructor(lite) {
    this.fine = !lite;
  }

  point(x,y,z,color,gain=1) {
    this.dye.set(color).multiplyScalar(gain).toArray(this.c,this.p.length);
    this.p.push(x,y,z);
    return this.p.length/3-1;
  }

  // Rings share their meridian; a pole has just one normal.
  rings(m,n,sample,start=false,end=false) {
    let prev;
    for (let j=0;j<=m;j++) {
      const ring = [], pole = (!j && start) || (j===m && end);
      for (let i=0;i<(pole ? 1 : n);i++) ring.push(sample(j,TAU*i/n,i));
      if (prev) for (let i=0;i<n;i++) {
        const k = (i+1)%n;
        if (prev.length>1) this.faces.push(prev[i],prev[k],ring[i]??ring[0]);
        if (!pole) this.faces.push(prev[k]??prev[0],ring[k],ring[i]);
      }
      prev = ring;
    }
  }

  bead(x,y,z,w,h,d,color,n=6) {
    const m = Math.ceil(n/2);
    this.rings(m,n,(j,a)=>{
      const b = PI*j/m, r = sin(b);
      return this.point(x+w*r*cos(a),y+h*r*sin(a),z-d*cos(b),color,.88+.12*r*sin(a));
    },true,true);
  }

  // Sweep [x,y,z,radius,optional dye] with a transported frame. Flatten
  // the second axis for paddle blades and the palms of the chelipeds.
  tube(path,dye,n=5,aspect=1) {
    const u = new Vector3(), v = new Vector3(), t = new Vector3(), m = path.length-1;
    this.rings(m,n,(j,a,i)=>{
      const [x,y,z,r,color] = path[j];
      if (!i) {
        const b = path[min(m,j+1)], f = path[max(0,j-1)];
        t.set(b[0]-f[0],b[1]-f[1],b[2]-f[2]).normalize();
        if (!j) abs(t.x)>.85 ? u.set(0,1,0) : u.set(1,0,0);
        v.crossVectors(t,u).normalize();
        u.crossVectors(v,t);
      }
      const h = r*cos(a), k = aspect*r*sin(a);
      return this.point(x+h*u.x+k*v.x,y+h*u.y+k*v.y,z+h*u.z+k*v.z,color??dye,.92+.08*cos(3*a));
    },!path[0][3],!path[m][3]);
  }

  mark() { return this.p.length; }

  pose(from,move) {
    this.moves.push({ from, to:this.mark(), move });
  }

  finish(radius) {
    const geometry = new BufferGeometry(), bind = new Float32Array(this.p), moves = this.moves;
    const position = new BufferAttribute(bind.slice(),3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('position',position);
    if(this.soles)geometry.userData.soles=this.soles;
    geometry.setAttribute('color',new BufferAttribute(new Float32Array(this.c),3));
    // No intrinsic luminescence, even in the bacterial coats.
    geometry.setAttribute('glow',new BufferAttribute(new Float32Array(position.count),1));
    geometry.setIndex(this.faces);
    geometry.computeVertexNormals();
    geometry.attributes.normal.setUsage(DynamicDrawUsage);
    geometry.boundingSphere = new Sphere(new Vector3(),radius);
    function animate(t,effort=0,bend=0,alert=0,elapsed=t) {
      const p = position.array;
      p.set(bind);
      for (let j=0;j<moves.length;j++) {
        const part = moves[j];
        part.move(p,part.from,part.to,t,effort,bend,alert,elapsed);
      }
      const normal = geometry.attributes.normal;
      updateNormals(p,normal.array,geometry.index.array);
      position.needsUpdate = normal.needsUpdate = true;
    }
    return { geometry, animate };
  }
}

// Accumulate the same area-weighted normals as BufferGeometry, directly
// in the upload buffer: no Vector3 allocations or attribute accessors in
// the per-frame triangle loop.
function updateNormals(p,n,index) {
  n.fill(0);
  for (let i=0;i<index.length;i+=3) {
    const a=index[i]*3, b=index[i+1]*3, c=index[i+2]*3;
    const x=p[b]-p[a], y=p[b+1]-p[a+1], z=p[b+2]-p[a+2];
    const u=p[c]-p[a], v=p[c+1]-p[a+1], w=p[c+2]-p[a+2];
    const h=y*w-z*v, k=z*u-x*w, l=x*v-y*u;
    n[a]+=h; n[a+1]+=k; n[a+2]+=l;
    n[b]+=h; n[b+1]+=k; n[b+2]+=l;
    n[c]+=h; n[c+1]+=k; n[c+2]+=l;
  }
  for (let i=0;i<n.length;i+=3) {
    const x=n[i], y=n[i+1], z=n[i+2], inv=1/sqrt(x*x+y*y+z*z);
    n[i]=x*inv; n[i+1]=y*inv; n[i+2]=z*inv;
  }
}

function pitch(p,from,to,y,z,a) {
  const c = cos(a), s = sin(a);
  for (let i=from;i<to;i+=3) {
    const dy = p[i+1]-y, dz = p[i+2]-z;
    p[i+1] = y+c*dy+s*dz;
    p[i+2] = z+c*dz-s*dy;
  }
}

// Both walkers get a distance clock. Grounded feet translate linearly
// backwards for 60% of the cycle; recovery traces an arch above the bed.
function step(q,phase,stride,lift,height) {
  return (p,from,to,t,effort,bend)=>{
    const cycle = t+phase+(q>0 ? .5 : 0), u = cycle-floor(cycle);
    const swing = sat((u-.6)/.4), reach = .3-u+swing;
    const dz = stride*reach*(1-.24*q*bend), dy = lift*sin(PI*swing)*(.74+.26*effort);
    for (let i=from;i<to;i+=3) {
      const w = sat(1-p[i+1]/height);
      p[i] += q*.42*dy*w;
      p[i+1] += dy*w;
      p[i+2] += dz*w;
    }
  };
}

// Kiwa: broad gastric shield, tucked pleon and pale, reduced eyes.
// Short tapered bundles represent the dense filament-bearing setae.
function cheliped(s,q) {
  const arm = s.mark(), n = s.fine ? 11 : 7, joint = 0xa37555, shell = 0xf9e5bc;
  const shaft = [
    [.091,.137,-.127,.029],[.166,.154,-.086,.044],[.201,.166,-.047,.034,joint],
    [.208,.175,-.035,.045],[.239,.194,.035,.039],[.263,.213,.118,.045],
    [.266,.216,.135,.035,joint],[.262,.216,.148,.041],[.253,.202,.214,.034],
    [.239,.192,.231,.029,joint],[.235,.189,.243,.045],[.222,.181,.291,.061],
    [.199,.176,.354,.054],[.183,.175,.383,.038],[.161,.182,.399,0]
  ];
  s.tube(shaft.map(([x,y,z,r,dye])=>[q*x,y,z,r,dye]),shell,n,.77);
  const fixed = [[.213,.175,.35,.033],[.219,.177,.399,.026],[.202,.18,.453,.019],
    [.167,.184,.489,.01,0xc8965e],[.145,.18,.5,0,joint]];
  s.tube(fixed.map(([x,y,z,r,dye])=>[q*x,y,z,r,dye]),bone,n,.84);
  const finger = s.mark();
  s.tube([[q*.16,.18,.334,.026],[q*.14,.179,.37,.023],[q*.111,.18,.417,.018],
    [q*.106,.182,.454,.012,0xdbab76],[q*.123,.18,.482,0,joint]],bone,n);
  if (s.fine) for (let k=0;k<5;k++) {
    const x = .123-.004*k, z = .404+.011*k;
    s.tube([[q*x,.18,z,.006],[q*(x+.025-.002*k),.18,z+.007,0]],shell,5);
  }
  s.pose(finger,(p,from,to,t,effort,bend,alert)=>{
    const a = .12*sin(2.8*t+q)+.07*alert;
    for (let i=from;i<to;i+=3) p[i] += q*a*(p[i+2]-.35);
  });

  const count = s.fine ? 354 : 82;
  const coat = s.mark();
  for (let k=0;k<count;k++) {
    const h = 1+11.8*k/count, j = floor(h), u = h-j;
    const a = k*2.4+.22*sin(k*37), b = cos(a), c = sin(a);
    const sample = i=>mix(shaft[j][i],shaft[j+1][i],u);
    const x = sample(0), y = sample(1), z = sample(2), r = sample(3);
    const length = (.044+.019*sin(k*22.3)+.028*max(0,-b))*(1-.35*sat((j-9)/3));
    const w = s.fine ? .007 : .013;
    s.tube([[q*(x+.72*r*b),y+.54*r*c,z,w,0xc99759],
      [q*(x+(r+.47*length)*b),y+(.77*r+.44*length)*c,z+.011,w*.74],
      [q*(x+(r+length)*b),y+(.77*r+.91*length)*c-.011,z+.05+.018*sin(7*k),0,bone]],
    tint(0xe4bb79,0xfffbe7,.6+.4*sin(k*11)),3);
  }
  s.pose(coat,(p,from,to,t)=>{
    // Three spokes in each of two rings, then a free tip.
    for (let i=from+18;i<to;i+=21) {
      p[i] += .009*sin(3*t-11*p[i+2]);
      p[i+1] += .011*cos(3.5*t-15*p[i+2]+q);
    }
  });
  s.pose(arm,(p,from,to,t,effort,bend,alert)=>{
    pitch(p,from,to,.145,-.114,.066*sin(2.2*t+q)+.22*alert);
    const a = .058*sin(1.93*t+q*.6)+.05*q*bend+.093*alert;
    for (let i=from;i<to;i+=3) p[i] += q*(p[i+2]+.114)*a;
  });
}

function yeti(s) {
  const n = s.fine ? 10 : 6, joint = 0x976e56, ivory = 0xffedc9;
  const shell = [[-.415,.119,0,0],[-.4,.121,.081,.048],[-.36,.125,.116,.07],
    [-.316,.134,.132,.073],[-.312,.134,.126,.069],[-.305,.14,.147,.086],
    [-.25,.148,.16,.096],[-.212,.149,.161,.091],[-.204,.15,.157,.086],
    [-.197,.15,.16,.09],[-.125,.155,.149,.084],[-.088,.154,.14,.078],
    [-.065,.156,.125,.069],[-.05,.163,.091,.048],[-.041,.174,.04,.025],[.024,.187,0,0]];
  s.rings(shell.length-1,s.fine ? 32 : 16,(j,a)=>{
    const [z,y,w,h] = shell[j], b = sin(a), c = cos(a);
    const groove = j===4 || j===8;
    return s.point(w*c,y+h*b*(1+.04*cos(8*a)),z-.019*c*c,
      tint(0x9e7656,ivory,groove ? .31 : .63+.34*b+.05*cos(12*a)));
  },true,true);
  if (s.fine) for (let j=0;j<3;j++) {
    const z = -.33-.025*j;
    const path = [];
    for (let k=-6;k<=6;k++) {
      const a = k*.21;
      path.push([(.133-.01*j)*sin(a),.128+(.074-.008*j)*cos(a),z-.008*cos(a),.006]);
    }
    s.tube(path,0xe3bf94);
  }
  for (const q of sides) {
    for (let k=0;k<6;k++) {
      const x = .155-.002*k, z = -.24+.032*k;
      s.tube([[q*(x-.025),.175,z,.019],[q*(x+.009),.191,z+.018,0]],bone,n);
    }
    s.bead(q*.057,.177,-.049,.023,.021,.027,0xe6cd9f,n);
    s.bead(q*.057,.18,-.03,.016,.016,.014,bone,n);
    s.tube([[q*.046,.115,-.085,.022],[q*.038,.111,-.028,.021],[q*.012,.124,.008,0]],0xcd965e,n);
    const feeler = s.mark();
    s.tube([[q*.082,.171,-.069,.012],[q*.105,.193,.011,.007],
      [q*.098,.224,.107,.004],[q*.067,.233,.201,.002],[q*.031,.21,.282,0]],ivory,n);
    s.pose(feeler,(p,from,to,t)=>pitch(p,from,to,.171,-.069,.17*sin(4*t+q)));

    // Three long walking pairs and a reduced posterior grooming leg.
    s.tube([[q*.103,.12,-.298,.019],[q*.166,.104,-.36,.015],[q*.119,.123,-.385,0]],ivory,n);
    for (let k=0;k<3;k++) {
      const leg = s.mark(), z = -.145-.067*k, toe = -.018-.234*k, h = .223-.014*k;
      const x = .397-.018*k*k;
      s.tube([[q*.103,.122,z,.027],[q*.178,.128,z,.033],[q*.203,.14,z,.022,joint],
        [q*.221,.154,z,.032],[q*(x-.08),h-.007,mix(z,toe,.44),.027],
        [q*(x-.061),h,mix(z,toe,.49),.021,joint],[q*(x-.048),h-.004,mix(z,toe,.54),.026],
        [q*(x-.018),.155,mix(z,toe,.72),.019],[q*x,.126,mix(z,toe,.85),.016,joint],
        [q*(x+.002),.115,mix(z,toe,.9),.021],[q*(x+.019),.048,toe,.012],
        [q*(x+.018),.029,toe,.009,joint],[q*(x+.007),0,k===2 ? -.5 : toe,0,0x4f3931]],ivory,n,.84);
      if (s.fine) for (let j=0;j<8;j++) {
        const u = j/9, a = mix(x-.048,x,u), b = mix(h-.004,.126,u), c = mix(z,toe,.54+.31*u);
        s.tube([[q*a,b,c,.008],[q*(a+.023),b+.012,c-.007,.005],[q*(a+.04),b+.009,c-.022,0]],bone,3);
      }
      s.pose(leg,step(q,.5*k,.18,.047,.14));
    }
    cheliped(s,q);
  }
}

// Scotoplanes: cut sockets in the body wall, then continue its skin out
// along the podia. Sharing the root normals matters especially in grazing
// light: these are inflated extensions of the barrel, not jointed legs.
function scotoplanes(s,ultra) {
  const size = ultra ? 3 : s.fine ? 2 : 1, n = ultra ? 64 : s.fine ? 44 : 20;
  const gap = 2*size+2, rows = 10*gap, spokes = 8*size;
  const rose = 0xef919d, pearl = 0xffe6d5, coral = 0xcc606e, shadow = 0x893c53;
  const skin = Array.from({length:rows+1},()=>[]);
  const sockets = [];
  s.soles=[];
  for (const q of sides) for (let k=0;k<7;k++) {
    for (const dorsal of [false,true]) {
      if (dorsal && k!==1 && k!==5) continue;
      const a = dorsal ? (k===1 ? 1.07 : .91) : -.42;
      const i = Math.round((q>0 ? a : PI-a)*n/TAU+n)%n, j = (2+k)*gap;
      sockets.push({q,k,dorsal,i,j});
      for (let y=j-size+1;y<j+size;y++) for (let x=i-size+1;x<i+size;x++) {
        skin[y][x] = -1;
      }
    }
  }

  // Even spacing along the walking rows; crowd the rings at both
  // poles for a blunt rump and a lower, overhanging anterior lip.
  const haze = x=>Math.exp(-x*x);
  for (let j=0;j<=rows;j++) {
    const v = j/gap, pole = !j || j===rows;
    const z = v<2 ? -.5+.139*(1-cos(v*PI/4)) :
      v>8 ? .452-.153*(1-cos((10-v)*PI/4)) : -.361+.11*(v-2);
    const h = (z+.024)/.476, r = max(0,1-h*h)**.42;
    const arch = .238-.045*z-.022*h*h;
    const ring = skin[j], prev = skin[j-1];
    for (let i=0;i<n;i++) {
      if (ring[i]===-1) continue;
      if (pole && i) { ring[i]=ring[0]; continue; }
      const a = TAU*i/n, b = sin(a), c = cos(a);
      const pleat = cos(56*z+1.9*b+.72*sin(15*z+3*a));
      const cord = cos(5*a+.4*sin(13*z)-1.2);
      const grain = sin(415.7*sin(137.5*i+31.7*j));
      const speck = max(0,grain)**36;
      const wall = r*(1+r*(.023*cord+.014*pleat+.012*sin(9*a+23*z)+.012*speck));
      const x = .224*wall*c*(1+.087*h)+.005*r*sin(11*z);
      const y = arch+wall*b*(b<0 ? .153 : .205);
      // Project two offset, partly obscured intestinal loops into the
      // dermis. Opaque vertex dye keeps depth ordering and a single draw.
      const track = .054*sin(13*z+.7*sin(31*z));
      const gut = haze((x-track)/.064)*(.94+.25*cos(27*z));
      const loop = haze((x+.065+.023*cos(19*z))/.033)*haze((z-.03)/.27);
      const veil = r*max(0,b)*(.92+.08*grain);
      const field = tint(shadow,rose,.72+r*(.24*b+.10*pleat+.06*grain));
      const tissue = tint(field,0x72312a,(gut+.6*loop)*veil);
      const frost = .093+r*(.082*cord+.043*pleat+.069*sin(6*a+16*z)+.32*speck);
      ring[i] = s.point(x,y,z,tint(tissue,pearl,frost));
    }
    if (j) for (let i=0;i<n;i++) {
      const next = (i+1)%n, a=prev[i], b=prev[next], c=ring[i], d=ring[next];
      if (min(a,b,c,d)<0) continue;
      if (j!==1) s.faces.push(a,b,c);
      if (j!==rows) s.faces.push(b,d,c);
    }
  }

  for (const {q,k,dorsal,i,j} of sockets) {
    // Walk the square rim in order, starting at the outside of each
    // foot. The tube's transported X axis reverses on the dorsal side.
    const rim = [];
    let x=0, y=0, z=0;
    for (let l=0;l<spokes;l++) {
      const a = TAU*l/spokes+(dorsal ? PI : 0);
      const scale = size/max(abs(cos(a)),abs(sin(a)));
      const id = skin[j+Math.round(scale*sin(a))][(i+n+Math.round(scale*cos(a)))%n];
      rim.push(id);
      x+=s.p[3*id]; y+=s.p[3*id+1]; z+=s.p[3*id+2];
    }
    x/=spokes; y/=spokes; z/=spokes;
    const start = s.mark();
    for (let l=0;l<spokes;l++) {
      const m = (l+1)%spokes, base = start/3;
      s.faces.push(rim[l],rim[m],base+l,rim[m],base+m,base+l);
    }
    if (dorsal) {
      // Modified sensory feet: a broad fleshy base that draws out to a
      // narrow, recurved filament. The anterior pair is longer.
      const d = k===1 ? -1 : 1, length = (d<0 ? .172 : .225)+.017*q*d;
      const path = [], count = ultra ? 16 : s.fine ? 11 : 5;
      for (let l=0;l<=count+1;l++) {
        // A final close ring rounds the tip even on the distant model.
        const u = l===count ? .984 : min(1,l/count);
        const w = .029*(1-u)**5+.018*(1-u)**.31;
        path.push([x+q*(.017+.072*u+.026*u*u*sin(5*u+q*d)),
          y+.031+length*sin(1.79*u),z+d*(.008+.056*u+.066*u*u),
          w,tint(rose,pearl,.21+.64*u+.11*sin(17*u))]);
      }
      s.tube(path,rose,spokes);
      s.pose(start,(p,from,to,phase,effort,bend,alert,t)=>{
        const sway = 1.74*t+q+1.6*d;
        for (let m=from;m<to;m+=3) {
          const u = sat((p[m+1]-y-.031)/length), w = u*u*(2-u);
          p[m]+=w*(.04*sin(sway-1.8*u)+.032*bend);
          p[m+1]-=w*(.038*alert+.013*cos(sway+u));
          p[m+2]-=w*(.026+.035*cos(1.33*t+d+u+.74*q)+.016*effort);
        }
      });
    } else {
      const flare = 1-1.75*z*z, toe = x+q*(.088+.013*cos(4*k+q));
      const tip = z*1.13+.009*cos(k+3*q);
      // Each ring [side reach, height fraction, fore reach, radius].
      // Compression folds above a pale, slightly flared contact patch.
      const profile = [
        [.29,.84,.09,.043],[.45,.75,.21,.047],[.62,.63,.36,.042],
        [.75,.49,.53,.034],[.81,.38,.69,.027],[.85,.30,.79,.025],
        [.89,.23,.88,.022],[.93,.16,.94,.021],[.97,.093,.98,.024],
        [1,.042,1,.025],[1,0,1,.019],[1,0,1,0]
      ];
      const path = [];
      for (let l=0;l<profile.length;l++) {
        if (!s.fine && [1,3,5,6,7,8].includes(l)) continue;
        const [a,b,c,w] = profile[l];
        path.push([mix(x,toe,a),y*b,mix(z,tip,c),w*flare,
          tint(coral,pearl,.23+.61*(1-b)**3+.08*cos(1.67*l+k))]);
      }
      s.tube(path,rose,spokes);
      // The closing pole is at the centre of the flat pad.
      s.soles.push(s.mark()/3-1);
      s.pose(start,(p,from,to,phase,effort,bend)=>{
        // A metachronal wave travels along each side. Ease only the
        // recovery, keeping the entire sole planted through stance.
        const cycle = phase-.18*k+(q>0 ? .5 : 0), u = cycle-floor(cycle);
        const f = sat((u-.6)/.4), arch = sin(PI*f)**2;
        const reach = .14*(.3-u+f*f*(3-2*f))*(1-.24*q*bend);
        const lift = arch*(.035+.012*effort);
        for (let m=from;m<to;m+=3) {
          const v = sat((p[m+1]-.019)/(.89*y-.019));
          const w = 1-v*v*(3-2*v);
          p[m]+=q*lift*w*(.33+1.3*v);
          p[m+1]+=lift*w;
          p[m+2]+=w*(reach-.025*v*sin(TAU*f));
        }
      });
    }
    // Round the square cut into a soft fillet. Relax the corners
    // towards their neighbours and the first row of the new tube.
    for (let l=0;l<spokes;l++) {
      const at = 3*rim[l], prev = 3*rim[(l+spokes-1)%spokes], next = 3*rim[(l+1)%spokes];
      for (let axis=0;axis<3;axis++) {
        const mid = (s.p[prev+axis]+s.p[next+axis])/2;
        s.p[at+axis] = mix(mix(s.p[at+axis],mid,.46),s.p[start+3*l+axis],.22);
      }
    }
  }

  // Below the chinless front, ten peltate feeding tentacles sweep
  // detritus toward a recessed, radially pleated mouth.
  const lip = [[.17,0],[.143,.078],[.111,.064],[.096,.043],[.1,.028],[.124,0]];
  s.rings(lip.length-1,n,(j,a)=>{
    const [y,w] = lip[j], r = w*(1+.08*cos(10*a));
    return s.point(r*cos(a),y,.349+r*sin(a),tint(0x562339,coral,j===5 ? 0 : .68+.19*cos(10*a)));
  },true,true);
  for (let k=0;k<10;k++) {
    const start = s.mark(), a=TAU*k/10+.048*sin(7*k), x=sin(a), z=cos(a);
    const stalk = [[.185,.04,0],[.12,.061,.018],[.09,.08,.015],
      [.059,.103,.012],[.036,.112,.013],[.024,.112,.021],[.014,.111,.02],[.01,.111,0]];
    s.rings(stalk.length-1,ultra ? 22 : s.fine ? 10 : 6,(j,b)=>{
      const [y,h,r] = stalk[j], fan = j>4 && r ? cos(5*b) : 0;
      const side = -r*(1+.18*fan)*sin(b);
      const out = h*(1-.083*sin(3.7*k)**2)+r*cos(b);
      return s.point(x*out+z*side,y+.0014*fan+.003*sin(5*k),.367+z*out-x*side,
        tint(shadow,pearl,.23+.67*j/7+.1*fan));
    },true,true);
    s.pose(start,(p,from,to,phase,effort,bend,alert,t)=>{
      const curl = (.5+.5*cos(3.4*t-3*a+.42*sin(k)))**3;
      for (let m=from;m<to;m+=3) {
        const v = sat((.127-p[m+1])/.121), w = v*v*curl;
        p[m]-=x*.081*w;
        p[m+1]+=.052*v*curl;
        p[m+2]-=z*.076*w;
      }
    });
  }
  // Keep the attachments welded through the passing hydraulic pulse;
  // idle respiration follows elapsed time, not distance travelled.
  s.pose(0,(p,from,to,phase,effort,bend,alert,t)=>{
    for (let i=from;i<to;i+=3) {
      const x=p[i], y=p[i+1], z=p[i+2], w=sat((y-.035)/.125);
      const wave = sin(TAU*phase-9*z), breath = sin(1.53*t+5*z);
      p[i]+=w*(.076*bend*z*z+.009*wave+x*.034*breath);
      p[i+1]+=w*(.008*breath-.006*effort*wave-.036*x*wave);
    }
  });
}

// Macrourid: steep nape, ventral mouth under an armoured wedge, no
// discrete caudal fin. [z, axis, half breadth, back, belly].
const rat = [
  [-.5,.001,0,0,0],[-.451,.002,.0015,.002,.002],[-.35,.001,.003,.005,.006],
  [-.22,0,.006,.011,.012],[-.12,0,.009,.017,.017],[0,.002,.016,.026,.029],
  [.095,.004,.022,.039,.045],[.17,.007,.034,.056,.068],[.245,.009,.048,.072,.083],
  [.296,.011,.055,.08,.085],[.333,.013,.059,.079,.081],[.366,.013,.062,.074,.076],
  [.403,.016,.059,.062,.068],[.435,.018,.05,.046,.06],[.453,.019,.039,.034,.049],
  [.469,.019,.029,.024,.027],[.491,.02,.012,.011,.009],[.5,.021,0,0,0]
];
function section(z) {
  let j = 1;
  while (j<rat.length-1 && z>rat[j][0]) j++;
  const a = rat[j-1], b = rat[j], u = (z-a[0])/(b[0]-a[0]);
  return a.map((v,i)=>mix(v,b[i],u));
}

function orbit(s,q) {
  const n = s.fine ? 32 : 14, r = .026;
  const rings = [[1.32,.024,0x51414a],[1.27,.055,0xb59871],[1.12,.062,0xe1c595],
    [1.02,.063,ink],[.93,.066,0x4f5752],[.81,.068,0xe6bf69],[.74,.069,0xf8e4b3],
    [.69,.0695,ink],[.37,.072,0x08132a],[0,.073,0x2c444c]];
  const eye = s.mark();
  s.rings(rings.length-1,n,(j,a)=>{
    const [w,x,c] = rings[j], h = r*w*cos(a);
    return s.point(q*(x-.17*h),.029-r*w*q*sin(a),.415+h,c,
      j>=4 && j<=6 ? .73+.19*cos(15*a)+.08*sin(a*q) : 1);
  },false,true);
  s.bead(q*.071,.038,.421,.0025,.0037,.0033,0xe3ffff,s.fine ? 8 : 5);
  s.bead(q*.073,.033,.412,.001,.0014,.0015,bone,5);
  s.pose(eye,(p,from,to,t,effort,bend,alert)=>{
    const gaze = .0029*sin(1.53*t+.26*q)+.002*alert+.001*bend*q;
    for (let i=from;i<to;i+=3) {
      const w = sat((abs(p[i])+.17*(p[i+2]-.415)-.064)/.005);
      p[i+2] += gaze*w;
      p[i] -= .17*q*gaze*w;
    }
  });
}

// Low, ray-striped second dorsal and anal skirt share the taper of
// the tail. The separate first dorsal folds back when cruising.
function sail(s,q,crest) {
  const start = s.mark(), rows = crest ? (s.fine ? 19 : 10) : (s.fine ? 70 : 32);
  const front = crest ? .313 : q>0 ? .214 : .191;
  s.rings(rows+2,s.fine ? 10 : 6,(j,a)=>{
    const u = sat((j-1)/rows), v = .5+.5*q*sin(a), z = mix(crest ? .217 : -.483,front,u);
    const [,y,,h,d] = section(z), rib = j%2;
    const height = crest ? .117*u**1.82*(1-.55*sat((u-.9)*10)) :
      (q>0 ? .027 : .036)*sqrt(u)*(1-.59*sat((u-.88)/.12));
    const depth = q>0 ? h : d;
    const x = (!j || j===rows+2 ? 0 : cos(a))*(rib ? .0036 : .0023)*(1-.76*v)*(crest ? 1 : .13+.87*u);
    const dye = tint(rib ? 0xb0af9e : 0x6b7880,0x291e30,v*v);
    return s.point(x,y+q*(depth*.83+v*(.17*depth+height)),z-v*(crest ? .055 : .013)+(!j ? -.002 : j===rows+2 ? .002 : 0),dye);
  },true,true);
  if (crest) s.pose(start,(p,from,to,t,effort,bend,alert)=>{
    const a = .21*alert-.13*effort+.047*sin(3*t);
    for (let i=from;i<to;i+=3) {
      const r = max(0,p[i+1]-.083);
      p[i] += r*(.07*sin(4*t)+.13*bend);
      p[i+2] += r*a;
    }
  });
}

function grenadier(s) {
  const copper = 0xb49368, blue = 0x445461, n = s.fine ? 8 : 5;
  const rows = s.fine ? 74 : 35, count = s.fine ? 32 : 18;
  s.rings(rows,count,(j,a,i)=>{
    const u = j/rows, z = .5-(1-u)**1.46;
    const [,y,w,h,d] = section(z), b = sin(a);
    const scale = (i+j)%2===0 && z<.338, r = scale ? 1.027 : 1;
    const body = tint(0xc5b69b,blue,.5+.41*b+.07*cos(24*z+3*b));
    return s.point(r*w*cos(a),y+r*b*(b>0 ? h : d),z,
      tint(body,copper,.12+.16*sin(11*b+2*z)+.18*sat((z-.35)*9)),scale ? 1 : .78);
  },true,true);
  sail(s,1,false);
  sail(s,-1,false);
  sail(s,1,true);

  for (const q of sides) {
    orbit(s,q);
    const gill = [[.039,.067,.36],[.054,.045,.343],[.061,.011,.333],
      [.053,-.026,.337],[.04,-.047,.358],[.021,-.055,.385]];
    for (const d of [0,1]) s.tube(gill.map(([x,y,z])=>[q*x,y,z+.005*d,.0032]),d ? copper : ink,n);
    const pores = [];
    for (let j=0;j<=14;j++) {
      const u = j/14, z = -.247+.583*u, [,y,w,h] = section(z), v = .16+.24*u;
      const x = q*w*sqrt(1-v*v);
      pores.push([x,y+h*v,z,.00053+.00131*u]);
      if (s.fine && j>5) s.bead(x+q*.001,y+h*v,z,.002,.002,.0026,0x59443a,5);
    }
    s.tube(pores,0xe4d19b,n);
    s.bead(q*.033,.023,.463,.006,.004,.006,ink,n);
    // Infraorbital ridge runs to the tip of the rostrum.
    s.tube([[q*.056,-.004,.386,.004],[q*.057,-.006,.414,.004],
      [q*.043,-.003,.444,.004],[q*.024,.011,.478,.003],[0,.021,.5,0]],copper,n);
    s.tube([[q*.041,-.031,.421,.002],[q*.028,-.031,.441,.004],
      [q*.019,-.023,.46,.004],[0,-.021,.466,.003]],ink,n);
    for (const pelvic of [false,true]) {
      const fin = s.mark(), m = s.fine ? 21 : 11;
      s.rings(m,s.fine ? 10 : 6,(j,a)=>{
        const u = j/m, w = sin(PI*u)**.74, v = w*cos(a);
        const x = pelvic ? .018+.043*u : .047+.109*u;
        const y = pelvic ? -.051-.079*u : -.017-.042*u+.014*w;
        const z = (pelvic ? .283 : .32)-.113*u+.031*v;
        return s.point(q*x,y-q*w*sin(a)*.004,z,tint(j%2 ? 0xb09b79 : blue,0x221c2b,u*u));
      },true,true);
      s.pose(fin,(p,from,to,t,effort,bend,alert)=>{
        const a = (pelvic ? .21 : .34+.26*effort)*sin(4*t+q*.61+(pelvic ? 1 : 0))+.28*bend*q;
        for (let i=from;i<to;i+=3) {
          const r = max(0,abs(p[i])-(pelvic ? .022 : .054));
          p[i+1] += r*a;
          p[i+2] -= r*(.12*alert+.11*cos(t*4));
        }
      });
    }
  }
  s.bead(0,-.04,.422,.032,.016,.041,0xb49779,s.fine ? 14 : 8);
  const chin = s.mark();
  s.tube([[0,-.047,.446,.004],[0,-.074,.442,.003],[0,-.095,.434,.002],
    [0,-.111,.42,.0016],[0,-.122,.4,0]],bone,n);
  s.pose(chin,(p,from,to,t)=>pitch(p,from,to,-.047,.446,.21*sin(3*t)));

  // Integrate heading over fixed arc lengths so the filament doesn't
  // stretch. Carry the flanks and median fin rays in the same frame.
  const steps = 60, ds = .8/steps, x = new Float32Array(steps+1), z = new Float32Array(steps+1);
  s.pose(0,(p,from,to,t,effort,bend,alert)=>{
    z[0] = .3;
    for (let j=1;j<=steps;j++) {
      const u = (j-.5)/steps;
      const a = u*(.72*bend+(.24+.48*effort+.12*alert)*sin(4.7*t-6.9*u));
      x[j] = x[j-1]+ds*sin(a);
      z[j] = z[j-1]-ds*cos(a);
    }
    for (let i=from;i<to;i+=3) {
      const u = (.3-p[i+2])/ds;
      if (u<=0) continue;
      const j = min(steps-1,floor(u)), w = p[i]/ds, dx = x[j+1]-x[j], dz = z[j+1]-z[j];
      p[i] = x[j]+dx*(u-j)-dz*w;
      p[i+2] = z[j]+dz*(u-j)+dx*w;
    }
  });
}

// A vent caridean. Simulate transmission in the opaque common shader:
// warm viscera, cool glassy rims, pale overlapping pleura and tail fan.
function chimneyShrimp(s) {
  const n = s.fine ? 8 : 5, glass = 0xe0fff9, shell = 0xffd5b1, gut = 0xbe6443, joint = 0x9e5341;
  const shield = [[-.108,.019,.042,.048],[-.094,.021,.069,.081],[-.088,.022,.07,.083],
    [-.073,.021,.069,.08],[-.056,.02,.068,.081],[-.025,.016,.071,.083],
    [.014,.011,.073,.084],[.044,.009,.066,.078],[.068,.009,.061,.068],
    [.082,.013,.053,.057],[.091,.019,.04,.047],[.103,.023,.024,.032],[.118,.032,0,0]];
  s.rings(shield.length-1,s.fine ? 28 : 16,(j,a)=>{
    const [z,y,r,h] = shield[j], b = sin(a);
    const clear = j===1 || j===2 || j===10;
    const dye = tint(gut,shell,.43+.46*cos(6*a+3*z));
    return s.point(r*cos(a),y+h*b,z+.013*b,tint(dye,glass,clear ? .78 : .17+.66*b**4));
  },false,true);
  s.tube([[0,.068,.029,.01],[0,.074,.085,.009],[0,.073,.131,.005],[0,.084,.186,0]],shell,n);
  for (let j=0;j<7;j++) {
    const z = .065+.014*j;
    s.tube([[0,.073,z,.005],[0,.094-.001*j,z+.01,0]],bone,5);
  }
  for (const q of sides) {
    if (s.fine) {
      // Branchial chamber: the gills read as warm oblique stripes.
      for (let j=0;j<7;j++) {
        const z = .014-.014*j;
        s.tube([[q*.058,-.033,z,.0028],[q*.071,.002,z+.01,.0036],
          [q*.069,.029,z+.019,.003],[q*.059,.047,z+.023,0]],0xe5a572);
      }
      s.tube([[q*.059,.048,-.089,.003],[q*.063,.049,-.042,.004],
        [q*.063,.048,.019,.003],[q*.054,.043,.066,.002]],glass);
    }
    // Small, reduced eyes under the rostrum; no invented light organs.
    s.bead(q*.043,.038,.091,.021,.025,.022,0xe7a174,n);
    const eye = s.mark();
    s.bead(q*.046,.042,.103,.017,.017,.015,0x472d29,s.fine ? 12 : 7);
    s.bead(q*.053,.049,.114,.004,.004,.004,glass,n);
    s.pose(eye,(p,from,to,t)=>pitch(p,from,to,.038,.091,.13*sin(2.8*t+q)));
    s.tube([[q*.048,.002,.067,.018],[q*.061,.008,.115,.024],
      [q*.071,.015,.157,.014],[q*.064,.018,.181,0]],glass,n,.24);
    for (let k=0;k<3;k++) {
      const feeler = s.mark(), path = [], m = s.fine ? 19 : 10;
      for (let j=0;j<=m;j++) {
        const u = j/m;
        const x = k===0 ? .056+.22*u : .01+.007*k+.048*u+.024*k*sin(PI*u);
        const y = k===0 ? -.012+.047*sin(PI*u)-.112*u : .028+(.18-.072*k)*u+.081*sin(PI*u);
        const z = k===0 ? .09+.245*sin(2.46*u) : .098+(.459-.057*k)*u;
        path.push([q*x,y,z,j===m ? 0 : .0012+.003*(1-u)**3,j%4 ? shell : gut]);
      }
      s.tube(path,bone,s.fine ? 5 : 3);
      s.pose(feeler,(p,from,to,t,effort,bend,alert)=>{
        for (let i=from;i<to;i+=3) {
          const u = (i-from)/(to-from), a = t*3.6+q*1.2+k*2-u*3;
          p[i] += u*u*(.037*sin(a)+.04*bend+q*.052*alert);
          p[i+1] += u*u*(.05*cos(a)+.026*sin(9*t-u*5));
        }
      });
    }
    for (let k=0;k<5;k++) {
      const leg = s.mark(), z = .056-.03*k, d = .081-.037*k, y = -.137-.005*k;
      s.tube([[q*.027,-.041,z,.011],[q*.061,-.072,z+.13*d,.01],
        [q*.07,-.084,z+.56*d,.007,joint],[q*.081,-.107,z+.84*d,.008],
        [q*.076,y,z+d,.005,joint],[q*.061,y-.013,z+d+.019,.005],
        [q*.043,y-.022,z+d+.033,0]],shell,n);
      if (k<2) s.tube([[q*.061,y-.013,z+d+.019,.005],[q*.063,y-.012,z+d+.041,0]],glass,n);
      s.pose(leg,(p,from,to,t,effort)=>pitch(p,from,to,-.05,z,
        .18*sin(8*t+k*1.53+.91*q)+.24*effort));
    }
  }

  // Six overlapping abdominal segments. Segment two wraps over its
  // neighbours, with five paddle pairs metachronally beating below.
  const tail = s.mark();
  // Continuous amber core under the articulated plates.
  s.tube([[0,.021,-.073,.054],[0,.019,-.132,.051],[0,.014,-.181,.044],
    [0,.002,-.23,.038],[0,-.024,-.275,.027],[0,-.048,-.319,.021],[0,-.068,-.373,.014]],gut,n,1.23);
  for (let k=0;k<6;k++) {
    const z = -.085-.049*k, y = .024-.0028*k*k, r = .064-.007*k;
    const m = s.fine ? 7 : 4;
    s.rings(m,s.fine ? 24 : 12,(j,a)=>{
      const u = j/m, b = sin(a), w = r*(.99+.12*sin(PI*u)-.21*u**6);
      const v = max(0,-b), h = w*(1.21+.28*v);
      const dye = tint(0xd47853,shell,.38+.38*b+.19*cos(7*a+u));
      return s.point(w*cos(a),y+h*b-.006*k*(1-u),
        z+.063*(u-.88)-v*(k===1 ? .031 : .011)+.003*k*b,
        tint(dye,glass,.2+.59*(1-u)**4+.17*v));
    });
    if (k===5) continue;
    for (const q of sides) {
      const paddle = s.mark(), py = y-r, pz = z-.032;
      s.tube([[q*.02,py,pz,.01],[q*.031,py-.037,pz-.001,.012],
        [q*.032,py-.053,pz-.012,.008,gut],[q*.042,py-.076,pz-.029,.016],
        [q*.051,py-.091,pz-.048,.012,glass],[q*.047,py-.106,pz-.072,0]],shell,n,.45);
      s.tube([[q*.032,py-.052,pz-.012,.006],[q*.021,py-.078,pz-.041,.012],
        [q*.014,py-.094,pz-.062,0]],glass,n,.41);
      if (s.fine) for (let j=0;j<7;j++) {
        const u = j/7, x = .04+.009*u, y = py-.073-.025*u, z = pz-.029-.026*u;
        s.tube([[q*x,y,z,.0026],[q*(x+.014),y-.006,z-.023,0]],glass,4);
      }
      s.pose(paddle,(p,from,to,t,effort)=>pitch(p,from,to,py,pz,
        (.36+.41*effort)*sin(14*t+1.31*k+.19*q)));
    }
  }
  s.tube([[0,-.046,-.346,.025],[0,-.068,-.408,.021],[0,-.087,-.462,.013],[0,-.096,-.5,0]],shell,n,.46);
  for (const q of sides) for (let k=0;k<2;k++) {
    const fan = s.mark(), m = s.fine ? 12 : 7;
    s.rings(m,s.fine ? 14 : 8,(j,a)=>{
      const u = j/m, width = .034*sin(PI*u)**.67;
      const x = q*(.012+(.032+.048*k)*u)+width*cos(a);
      const y = -.057-(.048-.029*k)*u-.007*sin(PI*u)*sin(a);
      return s.point(x,y,-.368-(.122-.03*k)*u,tint(shell,glass,.48+.41*cos(6*a)));
    },true,true);
    s.pose(fan,(p,from,to,t,effort,bend,alert)=>{
      for (let i=from;i<to;i+=3) p[i] += q*(p[i+2]+.368)*(.13*sin(6*t)-.21*alert);
    });
  }
  s.pose(tail,(p,from,to,t,effort,bend,alert)=>{
    const a = (.08+.22*effort)*sin(6*t)-.63*alert;
    for (let i=from;i<to;i+=3) {
      const u = sat((-p[i+2]-.084)/.416), h = a*u, y = p[i+1]-.021, z = p[i+2]+.084;
      p[i] += u*u*(.095*bend+.019*sin(5*t));
      p[i+1] = .021+cos(h)*y-sin(h)*z;
      p[i+2] = -.084+sin(h)*y+cos(h)*z;
    }
  });
}

/** Unit length from hindmost tip to foremost tip, +Z forward. Walkers
 * stand at y=0; one cycle per second (.18 yeti, .14 sea pig lengths). */
export function trenchAnimal(id,lite=false,ultra=false) {
  const s = new Skin(lite);
  switch (id) {
    case 'yeti': yeti(s); break;
    case 'scotoplanes': scotoplanes(s,ultra && !lite); break;
    case 'grenadier': grenadier(s); break;
    case 'chimneyshrimp': chimneyShrimp(s); break;
    default: throw new RangeError('Unknown trench visitor: '+id);
  }
  return s.finish(id==='scotoplanes' ? .83 : .76);
}
