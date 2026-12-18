// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Sphere, Vector3 } from 'three';
import { nipGape } from './predator-jaws.js';

const { sin, cos, PI, abs, sqrt, min, max } = Math;
const TAU = PI*2;
const clamp = x => max(0,min(1,x));
const mix = (a,b,u) => a+(b-a)*u;
const shade = (a,b,u) => new Color(a).lerp(new Color(b),clamp(u));
const ink = 0x0b0a1c, blue = 0x67e6ff, ice = 0xc4fffa, lilac = 0xc69beb;

class Colony {
  p = [];
  c = [];
  light = [];
  faces = [];
  dye = new Color();

  constructor(lite) {
    this.fine = !lite;
  }

  add(x,y,z,color,glow=0,gain=1) {
    this.dye.set(color).multiplyScalar(gain).toArray(this.c,this.p.length);
    this.light.push(glow);
    this.p.push(x,y,z);
    return this.light.length-1;
  }

  // Rings run counterclockwise looking down the axis. Single vertices
  // cap the ends without duplicated seams or zero-area faces.
  loft(rows,n,point,start=false,end=false) {
    let prev;
    for (let j=0;j<=rows;j++) {
      const ring = [], pole = (!j && start) || (j===rows && end);
      for (let i=0;i<(pole?1:n);i++) ring.push(point(j,TAU*i/n,i));
      if (prev) for (let i=0;i<n;i++) {
        const k = (i+1)%n;
        if (prev.length>1) this.faces.push(prev[i],prev[k],ring[i]??ring[0]);
        if (!pole) this.faces.push(prev[k]??prev[0],ring[k],ring[i]);
      }
      prev = ring;
    }
  }

  oval(x,y,z,w,h,d,color,n=6,glow=0) {
    const m = Math.ceil(n/2);
    this.loft(m,n,(j,a)=>{
      const b = PI*j/m, r = sin(b);
      return this.add(x+w*r*cos(a),y+h*r*sin(a),z-d*cos(b),color,glow,.91+.09*sin(a)*r);
    },true,true);
  }

  // Sweep [x,y,z,radius,optional color,optional glow], carrying a spoke
  // along the tangent instead of twisting a fixed ellipse round each bend.
  strand(path,color,n=5,glow=0) {
    const t = new Vector3(), u = new Vector3(), v = new Vector3(), m = path.length-1;
    this.loft(m,n,(j,a,i)=>{
      const [x,y,z,r,c,g] = path[j];
      if (!i) {
        const p = path[max(0,j-1)], q = path[min(m,j+1)];
        t.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]).normalize();
        if (!j) abs(t.x)>.8 ? u.set(0,1,0) : u.set(1,0,0);
        v.crossVectors(t,u).normalize();
        u.crossVectors(v,t);
      }
      const h = r*cos(a), k = r*sin(a);
      return this.add(x+h*u.x+k*v.x,y+h*u.y+k*v.y,z+h*u.z+k*v.z,c??color,g??glow);
    },!path[0][3],!path[m][3]);
  }
}

// Recompute area-weighted normals in place; no temporary Vector3 objects
// or heap allocations in the pose loop.
function normals(p,n,index) {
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

function swimmer(s,pose) {
  const geometry = new BufferGeometry();
  const rest = new Float32Array(s.p), base = new Float32Array(s.light);
  const position = new BufferAttribute(rest.slice(),3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(new Float32Array(rest.length),3).setUsage(DynamicDrawUsage);
  const glow = new BufferAttribute(base.slice(),1).setUsage(DynamicDrawUsage);
  geometry.setIndex(s.faces);
  geometry.setAttribute('position',position);
  geometry.setAttribute('normal',normal);
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(s.c),3));
  geometry.setAttribute('glow',glow);
  geometry.boundingSphere = new Sphere(new Vector3(),.68);
  geometry.computeVertexNormals();
  function animate(t,drive=0,turn=0,alert=0,clock,battle) {
    pose(rest,position.array,base,glow.array,t,drive,turn,alert,battle);
    normals(position.array,normal.array,geometry.index.array);
    position.needsUpdate = normal.needsUpdate = glow.needsUpdate = true;
  }
  return { geometry,animate };
}

// Chauliodus. Tail to upper jaw: centre height, half-width and
// independent crown/throat radii. The chin is a separate hinged arch.
const keel = [
  [-.385,.016,0,0,0],[-.369,.015,.008,.012,.013],[-.34,.013,.01,.014,.015],
  [-.307,.011,.011,.017,.019],[-.28,.01,.013,.022,.024],[-.25,.009,.015,.026,.028],
  [-.22,.008,.018,.03,.033],[-.19,.006,.021,.035,.037],[-.16,.005,.024,.038,.041],
  [-.13,.004,.026,.043,.045],[-.10,.003,.028,.047,.049],[-.07,.001,.031,.05,.053],
  [-.04,0,.034,.053,.056],[-.01,-.002,.036,.057,.06],[.02,-.004,.039,.061,.063],
  [.05,-.006,.042,.065,.066],[.08,-.008,.044,.068,.069],[.11,-.01,.046,.071,.072],
  [.14,-.012,.048,.074,.075],[.17,-.013,.05,.077,.077],[.20,-.013,.053,.079,.079],
  [.23,-.012,.055,.08,.081],[.26,-.01,.059,.08,.082],[.29,-.006,.062,.079,.081],
  [.31,-.003,.064,.079,.079],[.33,.006,.066,.072,.074],[.35,.017,.066,.062,.065],
  [.37,.027,.064,.052,.053],[.39,.035,.059,.042,.044],[.41,.04,.052,.033,.034],
  [.43,.042,.045,.025,.027],[.45,.042,.036,.018,.022],[.468,.04,.026,.013,.017],
  [.479,.036,.015,.01,.014],[.484,.033,0,0,0]
];
function flank(j,a,offset=0) {
  const [z,y,w,h,d] = keel[j], k = sin(a);
  return [(w+offset)*cos(a),y+(offset+(k<0?d:h))*k,z];
}

// Folded ray membranes. Outer edge defined independently of insertion
// along the body so the two scissor-tail lobes can be cut quite deeply.
function web(s,root,edge,rays) {
  const n = s.fine ? rays*2 : rays, m = s.fine ? 5 : 3;
  for (let j=0;j<=n;j++) {
    const u=j/n, a=root(u), b=edge(u);
    for (let k=0;k<=m;k++) {
      const v=k/m, ripple=cos(j*PI), r=v*(1+.017*ripple);
      const color = shade(j%2 ? 0x262137 : 0x51667c,0x91b3be,v**6);
      const i=s.add(mix(a[0],b[0],r)+.002*v*ripple,mix(a[1],b[1],r)+.007*sin(PI*v)*sin(4*u),
        mix(a[2],b[2],r)-.005*sin(PI*v),color);
      if (j && k) s.faces.push(i-m-2,i-m-1,i,i-m-2,i,i-1);
    }
  }
}

function viperEye(s,q) {
  // A dark corneal dome over a silver orbital shelf and thin radial iris.
  const rings = [[-.018,.039,0x212036],[-.007,.042,0x617c89],[.001,.038,0x9e9fa2],
    [.004,.034,ink],[.008,.032,0x111c2a],[.012,.027,0x39959c],[.013,.024,0xb5ffd9],
    [.014,.022,0x24414a],[.015,.021,0x02040b],[.018,.012,0x070815],[.019,0,0x102636]];
  s.loft(rings.length-1,s.fine?26:10,(j,a)=>{
    const [d,r,c]=rings[j], h=q*r*cos(a);
    return s.add(q*(.058+.96*d+.28*h),.036+r*sin(a),.381+.28*d-.96*h,c,0,
      j===6 ? .74+.23*cos(11*a)-.1*sin(a) : .95+.05*sin(a));
  },false,true);
  s.oval(q*.072,.045,.396,.004,.004,.005,ice,s.fine?8:4);
  if (s.fine) s.oval(q*.074,.05,.39,.002,.002,.002,ice,5);
}

function viper(s) {
  const fine=s.fine, steel=0x596981, wine=0x692e4a, ivory=0xfff0d5;
  s.loft(keel.length-1,fine?26:14,(j,a,i)=>{
    const v=sin(a), dark=shade(0x283448,ink,.17+v);
    const c=shade(dark,j>23?0x574158:0x81969b,-v*.86);
    return s.add(...flank(j,a),c,0,.86+.14*cos(i*3.7+j*2.2));
  },true,true);
  for (const q of [-1,1]) {
    // Offset diamond plates; black dorsal margins and silver trailing edges.
    if (fine) for (let j=5;j<23;j++) for (let k=-2;k<=3;k++) {
      const a=k*.32+.1, z=keel[j][0]+(k&1)*.014;
      const glint=.5+.5*sin(j*17.9+k*32.3);
      const point=(da,dz,b,c)=>{
        const [x,y]=flank(j,a+da,b);
        return s.add(q*x,y,z+dz,c);
      };
      const i=point(0,0,.0027,shade(0x162541,0x4a6982,glint-.14*k));
      point(0,-.017,.0018,shade(0x39435f,0x89acb2,glint*.55));
      point(.193,0,.001,0x211f36);
      point(0,.017,0,0x111122);
      point(-.193,0,.001,0x334454);
      for (let l=0;l<4;l++) s.faces.push(i,i+1+l,i+1+(l+1)%4);
    }
    // Two ranks of counterillumination organs tucked under the flanks.
    for (let j=3;j<=24;j++) for (let row=0;row<2;row++) {
      if (row && ((!fine && j%2) || j<6)) continue;
      const [x,y,z]=flank(j,row?-1.19:-.76,row?0:.0008);
      const r=(row?.003:.0046)*(.6+.4*min(j/10,1));
      if (fine && !row) s.oval(q*x,y,z,r*1.23,r*1.42,r*1.86,ink,5);
      s.oval(q*(x+(row?.0006:.0026)),y-(row?.0014:.0027),z,r,r,r*1.43,row?blue:ice,fine&&!row?5:4,row?.53:.91);
    }
    viperEye(s,q);
    const slit=[[.05,.045,.315],[.06,.026,.297],[.064,.005,.286],[.063,-.024,.283],
      [.056,-.047,.288],[.046,-.064,.299],[.031,-.077,.314]];
    s.strand(slit.map(([x,y,z])=>[q*x,y,z,.005]),ink,fine?7:4);
    s.strand(slit.map(([x,y,z])=>[q*x,y,z+.008,.0054]),steel,fine?7:3);
    if (fine) {
      for (let j=0;j<4;j++) {
        const [,y,z]=slit[j+1];
        s.strand([[q*.062,y,z+.008,.0028],[q*.066,y+.004,z+.028,.0017],
          [q*.06,y+.009,.357-j*.004,0]],0x8b9ba8);
      }
      s.oval(q*.037,.049,.45,.004,.005,.009,ink);
      s.strand([[q*.041,.043,.445,.002],[q*.036,.041,.456,.002],
        [q*.029,.037,.465,.001],[q*.021,.033,.476,0]],steel,5);
    }
    s.oval(q*.063,-.013,.339,.006,.006,.012,blue,fine?8:4,.68);
    // Maxilla curls across the palate, teeth point into the gape.
    s.strand([[q*.048,-.047,.337,.011],[q*.052,-.021,.363,.01],
      [q*.046,.003,.399,.009],[q*.035,.018,.441,.007],[q*.02,.024,.469,.008],
      [0,.025,.478,.008]],0x997f82,fine?8:4);
    for (let j=0;j<(fine?9:6);j++) {
      const u=j/(fine?8:5), z=.368+.104*u, x=q*(.044-.027*u*u);
      const y=-.02+.046*(1-(1-u)**2), h=.024+.027*u+.045*u**5+.009*sin(4*j);
      const tooth=[[x,y,z,.0056,wine],[x,y-h*.23,z+.001,.0047],
        [x*.97,y-h*.66,z-.004,.0027],[x*.86,y-h,z-.021,0,ice]];
      if (fine) tooth.splice(3,0,[x*.93,y-h*.87,z-.011,.0014]);
      s.strand(tooth,ivory,fine?7:4);
    }
  }
  web(s,u=>[0,.006+.014*u,-.343-.016*u],u=>[0,.015+(u-.5)*.19,-.42-.079*abs(2*u-1)**1.78],16);
  web(s,u=>[0,.047,.235-.115*u],u=>[0,.06+.119*(1-u)**1.6+.016*sin(PI*u),.209-.175*u],12);
  web(s,u=>[0,-.024+.015*u,-.167-.106*u],u=>[0,-.02-.059*(1-u)**.76,-.222-.095*u],8);
  for (const q of [-1,1]) {
    web(s,u=>[q*(.048-.015*u),-.015-.041*u,.268-.016*u],
      u=>[q*(.092+.048*sin(PI*u)),-.021-.084*u,.102+.072*u**1.6],10);
    web(s,u=>[q*.011,-.041,-.026-.042*u],
      u=>[q*(.058+.01*sin(PI*u)),-.119+.051*u,-.108-.026*u],6);
  }
  // Elaborate first dorsal ray. Its tip moves independently of the tail.
  const ray=[];
  for (let j=0;j<=(fine?22:13);j++) {
    const u=j/(fine?22:13), a=2.45*u-.49;
    ray.push([0,.057+.148*sin(a+.49)+.048*u,.216+.112*(1-cos(a)),.0047-.0032*u]);
  }
  ray.push([0,.19,.376,.0015]);
  s.strand(ray,steel,fine?7:4);
  s.oval(0,.187,.377,.007,.011,.007,ice,fine?9:5,.99);

  const jaw=s.p.length;
  // The oral floor sits between the two toothed branches of the mandible.
  const chin=[[.326,-.047,.048],[.35,-.069,.049],[.385,-.087,.046],
    [.422,-.099,.039],[.456,-.104,.031],[.478,-.099,.022],[.49,-.09,0]];
  s.loft(chin.length-1,fine?16:8,(j,a)=>{
    const [z,y,x]=chin[j];
    return s.add(x*cos(a),y-.002+x*.22*sin(a),z,sin(a)>0?wine:steel);
  },false,true);
  for (const q of [-1,1]) {
    s.strand(chin.map(([z,y,x],j)=>[q*x,y,z,j===3?.008:.01,j>3?0x977f83:steel]),steel,fine?9:5);
    for (let j=0;j<(fine?9:6);j++) {
      const u=j/(fine?8:5), z=.36+.121*u, x=q*(.049-.03*u**3);
      const y=-.07-.035*sin(u*2.1), h=.026+.034*u+.113*u**5+.012*sin(3.8*j);
      const r=.0045+.0038*u**4;
      // Long anterior teeth arc outside the snout when the jaw closes.
      const tooth=[[x,y,z,r*1.2,wine],[x+q*.003,y+h*.18,z+.003,r],
        [x+q*.009,y+h*.57,z+.005,r*.59],[x+q*.013,y+h*.84,z-.004,r*.32],
        [x+q*.012,y+h,z-.021,0,ice]];
      if (fine) tooth.splice(4,0,[x+q*.013,y+h*.94,z-.012,r*.17]);
      s.strand(tooth,ivory,fine?7:4);
    }
  }
  return (rest,p,base,g,t,drive,turn,alert,battle)=>{
    const phase=5.4*t+.45*sin(2*t), beat=.095+.12*drive+.035*alert;
    const gape=nipGape(battle,.08+.097*sin(t*2.32)-.25*alert,-.38,.47,.13);
    const c=cos(gape), b=sin(gape);
    for (let i=0;i<rest.length;i+=3) {
      let x=rest[i], y=rest[i+1], z=rest[i+2];
      if (i>=jaw) {
        // Splay the tallest fangs past the sides of the upper snout.
        x+=Math.sign(x)*max(0,gape-.18)*max(0,y+.076)*.55;
        const dy=y+.047, dz=z-.326;
        y=dy*c+dz*b-.047; z=dz*c-dy*b+.326;
      } else if (y>.08 && z>.16) {
        const u=clamp((y-.08)/.13);
        x+=u*.026*sin(t*2.64+z*9);
        z+=u*.012*cos(t*2.3+y*8);
      } else if (abs(x)>.052 && z<.28) {
        y+=(abs(x)-.052)*(.43*sin(phase-.8+10*z)+turn*Math.sign(x)*.38);
      }
      if (z<.27) {
        const u=(.27-z)/.77, a=u*(beat*sin(phase-5.7*u)+.34*turn);
        const h=sin(a), k=cos(a);
        z+=.77*u*(1-k)+x*h; x=x*k+.77*u*h;
      }
      p[i]=x; p[i+1]=y; p[i+2]=z;
      if (base[i/3]) g[i/3]=base[i/3]*(.78+.16*cos(3*t+z*14)+.06*alert);
    }
  };
}

// Bloody-belly ctenophore. Fold the oral end back towards the mouth
// between two long oral lobes. A single continuous skin lets the canals
// follow the same contour right around both rolled edges.
function mantle(u,a,puff=0) {
  const h=cos(PI*u), s=sin(PI*u), l=sin(a)**2, t=clamp((u-.41)*2.35);
  const ribs=.5-.5*cos(8*a), flute=cos(16*a+2*u);
  const r=(.327-.038*h+.02*h*h)*s*(.91+.088*ribs+.01*flute)+puff;
  const v=clamp((u-.445)/.39), w=clamp((1-u)/.16);
  const y=.15+.35*h-(.344*l+.044*(1-l))*v*v*(3-2*v)*w*w*(3-2*w);
  return [r*sin(a)*(1+.26*t),y,r*cos(a)*(.78-.25*t)];
}
const spectrum = [0x6cf7ff,0x667fff,0xd37aff,0xff829b,0xffda7c,0x81ffe5];
function comb(s) {
  const fine=s.fine, rows=fine?34:24, blood=0x800822, rose=0xfd3663, frost=0x86cded;
  // Opaque material: diffuse crimson pharynx through a cooler, glassy
  // margin. Contrast between the grooves and ribs suggests thickness.
  s.loft(rows,fine?56:32,(j,a)=>{
    const u=j/rows, [x,y,z]=mantle(u,a);
    const vein=.5-.5*cos(a*8), caustic=.5+.5*cos(16*a+2*u);
    const edge=clamp(1.92-5.2*min(u,1-u)-.39*vein+.2*cos(8*a));
    const core=clamp(1.73-3.2*abs(x)-5.1*abs(y-.083));
    const c=shade(0x412552,0xd15182,.25+.46*caustic-.2*vein);
    c.lerp(shade(rose,blood,core*1.6),core).lerp(shade(0x5d7ca5,frost,caustic),edge);
    return s.add(x,y,z,c,0,.87+.1*cos(2*j+a*17)+.07*sin(22*a-j));
  },true,true);
  // Statocyst and a short recurved pair of apical lobules.
  s.oval(0,.495,0,.017,.005,.016,0xffbf89,fine?10:6);
  for (const q of [-1,1]) {
    s.strand([[0,.485,q*.026,.019],[q*.018,.493,q*.029,.009],
      [q*.021,.5,q*.013,0]],lilac,fine?9:5);
    for (const d of [-1,1]) {
      // Ciliated auricles hang free in the space between the feeding lobes.
      const m=fine?14:10;
      s.loft(m,fine?8:5,(j,a)=>{
        const u=j/m, b=4.7*u, w=(.015+.021*sin(PI*u))*sqrt(1-u**4);
        const x=.055+.041*sin(b)+.024*u+w*cos(a);
        const z=.114+.061*u+.022*sin(6*u)+.46*w*sin(a);
        return s.add(q*x,-.126-.325*u+.012*sin(a)*u,d*z,
          shade(0xc24879,frost,.38+.5*cos(a+1.4)+.18*cos(21*u)));
      },false,true);
    }
  }
  // Eight paired meridional rows. Ctenes are short overlapping plates
  // on raised rails, not a texture; both their beat and light travel.
  if (fine) for (let k=0;k<8;k++) {
    const vein=[];
    for (let i=0;i<=10;i++) {
      const u=.22+.046*i;
      vein.push([...mantle(u,k*PI/4+.044*sin(8*u),.002),i===10?0:.0027*sin(i*PI/10)]);
    }
    s.strand(vein,0xc16385,3);
  }
  const plates=[];
  for (let k=0;k<8;k++) {
    const a=(k+.5)*PI/4, m=fine?30:19, end=abs(sin(a))>.5?.82:.73;
    const row=u=>.107+(end-.107)*u;
    const path=[];
    for (let j=0;j<=m;j++) {
      const u=j/m;
      path.push([...mantle(row(u),a,.002),.004+.008*sin(PI*u),j%2?0x493c75:0x604077]);
    }
    s.strand(path,0x733455,fine?5:3);
    if (fine) {
      const vein=path.map((p,j)=>[...mantle(row(j/m),a+.082,.002),.0025]);
      s.strand(vein,0xffb5af,3);
    }
    for (let j=0;j<m;j++) {
      const u=(j+.5)/m, w=.041+.047*sin(PI*u), n=fine?4:2;
      const hue=(j*.51+k*1.33)%6, h=Math.floor(hue);
      const c=shade(spectrum[h],spectrum[(h+1)%6],hue-h);
      const start=s.p.length;
      for (let i=0;i<=n;i++) {
        const f=i/n*2-1, b=a+w*f, p=.014+.009*(1-f*f);
        const r=row(u-.2*f*f/m);
        const v=s.add(...mantle(r-.003,b,p-.008),shade(0x452455,c,.31),0);
        s.add(...mantle(r+.008-.003*f*f,b,p),shade(c,ice,f*f*.51),.94-.19*f*f);
        if (i) s.faces.push(v-2,v-1,v,v,v-1,v+1);
      }
      plates.push({start,end:s.p.length,phase:j*1.22+k*.67,x:sin(a),z:cos(a)});
    }
  }
  return (rest,p,base,g,t,drive,turn,alert)=>{
    const pulse=1.9*t+.35*sin(.84*t), amp=.046+.031*drive+.032*alert;
    for (let i=0;i<rest.length;i+=3) {
      const x=rest[i], y=rest[i+1], z=rest[i+2], u=.5-y;
      const flex=amp*sin(pulse-4.2*u), mouth=clamp(-y*3);
      p[i]=x*(1+flex*(1+1.9*mouth))+.023*turn*u*u;
      p[i+1]=y-.52*y*flex;
      p[i+2]=z*(1-flex*.52)+mouth*.035*sin(2.6*t-7*u+5*x);
    }
    for (let j=0;j<plates.length;j++) {
      const row=plates[j], a=t*9.4-row.phase, wave=.5+.5*cos(a);
      const height=.004*sin(a), light=.2+.76*wave*wave+.04*alert;
      for (let i=row.start+3;i<row.end;i+=6) {
        p[i]+=height*row.x; p[i+1]-=.004*wave; p[i+2]+=height*row.z;
        g[i/3]=base[i/3]*light;
      }
    }
  };
}

// A physonect colony hangs from a gas float. The axis turns slowly
// through the swimming bells, then opens into a loose, widening helix.
function axis(y) {
  const u=.47-y, a=12*u+3.5*u*u, r=.025+.067*clamp(2*u-.4);
  return [r*sin(a),y,.75*r*cos(a)];
}

function siphon(s) {
  const fine=s.fine, coral=0xff7767, honey=0xffca85, indigo=0x4f4078, stem=[];
  const m=fine?84:50;
  for (let j=0;j<=m;j++) {
    const u=j/m;
    stem.push([...axis(.471-.811*u),.003+.0043*(1-u),j%2?0x7b417f:0xff8b79]);
  }
  s.strand(stem,honey,fine?7:4);
  const [fx,,fz]=axis(.471);
  s.oval(fx,.477,fz,.015,.023,.015,0xf8917b,fine?12:8);
  s.oval(fx,.49,fz,.011,.01,.011,honey,fine?8:5,.6);

  // Nectophores have four radial canals, a rolled aperture, and an
  // invaginated swimming cavity. Opposite ranks alternate jet strokes.
  const bellProfile=[
    [.023,0,0xff9992],[.021,.011,0xffc8ac],[.016,.016,0x9987cb],
    [.007,.019,0x7197bb],[-.005,.018,0x6887b5],[-.014,.015,0x98c5dc],
    [-.018,.011,blue,.88],[-.017,.008,ice,.82],[-.012,.007,indigo],[.006,0,0x963e68]
  ];
  const bells=[];
  for (let j=0;j<12;j++) {
    const [x,y,z]=axis(.437-j*.0215), a=j*(PI+.186)+1.45;
    const dx=sin(a), dz=cos(a), size=.65+.37*sin(j*PI/14);
    const cx=x+.017*dx*size, cz=z+.017*dz*size;
    const first=s.p.length;
    const shape=fine?bellProfile:bellProfile.filter((_,k)=>k!==1&&k!==4&&k!==8);
    s.loft(shape.length-1,fine?12:8,(k,b)=>{
      const [h,w,c,g]=shape[k], rib=cos(4*b);
      const r=w*(1+.12*rib)*size, off=-.39*h*size;
      const canal=h<.02 && h>-.015 && rib>.9;
      return s.add(cx+dx*off+r*sin(b),y+h*size,cz+dz*off+r*cos(b),
        canal?0x72eaf2:c,canal?.61:g,.89+.21*rib);
    },true,true);
    bells.push({ first,end:s.p.length,cx,cz,y,phase:j*.86 });
  }

  // Cormidia: curved protective bract, pendant feeding polyp and
  // a separate fishing line bearing shorter groups of stinging tentilla.
  const bract=[[0,0,.004,coral],[.01,.005,.01,honey],[.023,.001,.012,0xc0ace6],
    [.033,-.008,.009,0x6facce],[.038,-.019,.006,blue,.9],[.036,-.028,0,ice,.92]];
  const threads=[];
  for (let j=0;j<24;j++) {
    const [x,y,z]=axis(.174-.022*j), a=j*2.57+.54*sin(2.1*j);
    const dx=sin(a), dz=cos(a), size=1-.016*j+.09*sin(1.4*j);
    const local=(r,h,w,c,g)=>[x+dx*r*size,y+h*size,z+dz*r*size,w*size,c,g];
    s.strand(bract.map(v=>local(...v)),ice,fine?8:4);
    s.strand([local(.002,0,.004),local(.008,-.012,.006,honey),
      local(.013,-.021,.004),local(.013,-.026,0,0xab1245)],coral,fine?6:4);
    if (fine) {
      s.oval(x+dx*.01,y-.006,z+dz*.01,.004,.005,.004,0xffbd80,5);
      s.oval(x-dx*.005,y,z-dz*.005,.003,.004,.003,blue,4,.92);
    }
    if (!fine && j%3===1) continue;
    const top=local(.013,-.023,.0016);
    const len=j===23?top[1]+.5:min(.493+top[1],.18+.135*(1+sin(17.4*j)));
    const n=fine?21:11, line=[];
    for (let k=0;k<=n;k++) {
      const u=k/n, bend=sin(PI*u), lag=.024*bend*sin(9*u+j);
      const reach=.095*sin(u*1.84)+.026*bend*cos(5.5*u+j);
      const px=top[0]+dx*reach+dz*lag+.068*u;
      const pz=top[2]+dz*reach-dx*lag-.051*u*u;
      line.push([px,top[1]-u*len,pz,(fine?.00175:.002)*(1-.74*u),
        k%4===1?0xf9d697:0xa87aaa]);
    }
    const first=s.p.length;
    s.strand(line,lilac,3);
    if (fine) for (let k=6;k<n;k+=7) {
      const [px,py,pz]=line[k];
      if (py<-.48) continue;
      s.strand([[px,py,pz,.0015],[px+.008*dx,py-.009,pz+.008*dz,.001],
        [px+.009*dx,py-.016,pz+.009*dz,.002,blue,.8],
        [px+.006*dx,py-.019,pz+.006*dz,0,ice,.9]],honey,3);
    }
    threads.push({first,end:s.p.length,y:top[1],phase:a});
  }
  return (rest,p,base,g,t,drive,turn,alert)=>{
    // Apply local contractions before whole-colony motion so all
    // attachments stay on their original axis even as the helix sways.
    p.set(rest);
    for (let k=0;k<bells.length;k++) {
      const b=bells[k], squeeze=.5+.5*sin(4*t-b.phase);
      const stroke=(.24+.08*drive+.06*alert)*squeeze*squeeze;
      for (let i=b.first;i<b.end;i+=3) {
        p[i]+=(b.cx-rest[i])*stroke;
        p[i+1]+=(rest[i+1]-b.y)*stroke*.63;
        p[i+2]+=(b.cz-rest[i+2])*stroke;
      }
    }
    for (let k=0;k<threads.length;k++) {
      const a=threads[k];
      for (let i=a.first;i<a.end;i+=3) {
        const lag=a.y-rest[i+1], w=2*t-14*lag+a.phase;
        p[i]+=lag*(.061*sin(w)+.095*turn);
        p[i+2]+=lag*.05*cos(w);
      }
    }
    for (let i=0;i<rest.length;i+=3) {
      const u=.5-rest[i+1], a=t*.86-6.4*u, r=u*(.065+.024*drive);
      p[i]+=r*sin(a)+.061*turn*u;
      p[i+1]+=.013*u*sin(1.6*t-8*u);
      p[i+2]+=r*cos(a);
      if (base[i/3]) {
        const flash=.5+.5*cos(3.1*t-16*u);
        g[i/3]=base[i/3]*(.22+.65*flash**3+.13*alert);
      }
    }
  };
}

/** Unit length on +Z for viperfish; unit height on +Y for upright
 * drifters. Geometry and absolute-time pose state belong to the caller. */
export function lanternAnimal(id,lite=false) {
  const s=new Colony(lite);
  switch (id) {
    case 'viperfish': return swimmer(s,viper(s));
    case 'comb': return swimmer(s,comb(s));
    case 'siphon': return swimmer(s,siphon(s));
    default: throw new RangeError('Unknown lantern animal: '+id);
  }
}
