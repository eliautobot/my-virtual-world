// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shelf visitors. Unit total length, Y up. +Z points along the swim,
// so the jet-propelled nautilus is built aperture aft.
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Sphere, Vector3 } from 'three';

const { PI, sin, cos, abs, sqrt, min, max } = Math, TAU = PI*2;
const mix = (a,b,t) => a + t*(b-a);
const clamp = u => max(0,min(1,u));
const tint = (a,b,t) => new Color(a).lerp(new Color(b),clamp(t));
const vec = (x,y,z) => new Vector3(x,y,z);
const ink = 0x100f1c, ivory = 0xffedc6;

class Skin {
  xyz = [];
  rgb = [];
  indices = [];
  motions = [];
  weight = [];
  dye = new Color();

  constructor(lite) {
    this.fine = !lite;
  }

  vertex(x,y,z,color,shade=1,weight=0) {
    this.xyz.push(x,y,z);
    this.dye.set(color).multiplyScalar(shade);
    this.rgb.push(clamp(this.dye.r),clamp(this.dye.g),clamp(this.dye.b));
    this.weight.push(weight);
    return this.weight.length-1;
  }

  // Closed rings on flesh, open rows on membranes. Poles are shared
  // vertices: no collapsed quads or discontinuity along a longitude.
  grid(rows,cols,point,{open,start,end,reverse}={}) {
    let prev;
    for (let j=0; j<=rows; j++) {
      const ring = [], pole = (!j && start) || (j===rows && end);
      for (let i=0; i<(pole ? 1 : cols+(open ? 1 : 0)); i++)
        ring.push(point(j/rows,i/cols,j,i));
      if (prev) {
        const a = reverse ? ring : prev, b = reverse ? prev : ring;
        for (let i=0; i<cols; i++) {
          const k = open ? i+1 : (i+1)%cols;
          if (a.length>1) this.indices.push(a[i],a[k],b[i]??b[0]);
          if (b.length>1) this.indices.push(a[k]??a[0],b[k],b[i]);
        }
      }
      prev = ring;
    }
  }

  oval(x,y,z,w,h,d,color,n=8) {
    this.grid(Math.ceil(n/2),n,(t,u)=>{
      const a = TAU*u, r = sin(PI*t);
      return this.vertex(x+w*r*cos(a),y+h*r*sin(a),z-d*cos(PI*t),color,.88+.12*r*sin(a));
    },{start:true,end:true});
  }

  // Carry a local frame along a tapering arm, lip or spine. Each knot
  // supplies [x,y,z,radius,pigment,optional vertical radius].
  sweep(rows,cols,sample,paint) {
    const path = Array.from({length:rows+1},(_,j)=>sample(j/rows,j));
    const across = vec(1,0,0), up = vec(), axis = vec();
    this.grid(rows,cols,(t,u,j,i)=>{
      const [x,y,z,r,c,h=r] = path[j];
      if (!i) {
        axis.fromArray(path[min(rows,j+1)]).sub(vec().fromArray(path[max(0,j-1)])).normalize();
        if (abs(axis.dot(across))>.98) across.set(0,1,0);
        up.crossVectors(axis,across).normalize();
        across.crossVectors(up,axis);
      }
      const a = TAU*u, v = r*cos(a), w = h*sin(a);
      return this.vertex(x+v*across.x+w*up.x,y+v*across.y+w*up.y,z+v*across.z+w*up.z,
        paint ? paint(t,a,j,i,c) : c,.92+.08*sin(a),t);
    },{start:!path[0][3],end:!path[rows][3]});
  }

  move(kind,side=0,phase=0,tilt=0) {
    this.motions.push({kind,side,phase,tilt,from:this.xyz.length});
  }
}

// A raised limbus around a striated metallic iris. Separate corneal
// patches let each animal scan independently without moving the socket.
function eye(s,side,x,y,z,r,rim,iris,type='round',tilt=.22) {
  const count = s.fine ? 22 : 10, w = type==='W', pin = type==='pin';
  const stretch = w ? 1.25 : 1;
  function lens(u,v,d) {
    return [side*(x+r*(d-tilt*u)),y+r*v,z+r*(u+tilt*d)];
  }
  const rings = [[1.12,-.92,rim],[1.31,-.29,rim],[1.13,.05,rim],[1,.15,ink],
    [.91,.21,iris],[.78,.31,iris],[.48,.455,pin ? ivory : iris],[0,.5,iris]];
  s.grid(rings.length-1,count,(_,u,j)=>{
    const [a,d,c] = rings[j], b = TAU*u, h = sin(b);
    return s.vertex(...lens(a*cos(b)*stretch,a*h,d),c,j<4 ? .91+.09*h : .8-.24*h+.19*cos(9*b));
  },{end:true,reverse:side>0});

  s.move('gaze',side,r,tilt);
  if (w) {
    // Two troughs, central saddle and upturned corners of a cuttle pupil.
    s.grid(s.fine ? 24 : 12,4,(t,v,_,j)=>{
      const u = 2*t-1, h = .18*cos(TAU*u)+.135*u*u-.075;
      const y = h+(2*v-1)*(.207-.125*u*u);
      return s.vertex(...lens(u,y,.562-.164*u*u-.145*y*y),j===0 || j===4 ? 0x584134 : ink);
    },{open:true});
  } else {
    const size = pin ? .19 : .558;
    s.grid(3,count,(t,u,j)=>{
      const a = TAU*u, k = size*[1.11,1,.75,0][j];
      return s.vertex(...lens(k*cos(a),k*sin(a),.512+.077*t),j===0 ? 0x47332a : 0x050818);
    },{end:true,reverse:side>0});
  }
  const k = r*(pin ? .082 : .128);
  s.oval(...lens(.23,.23,w ? .536 : .577),k,k,k,0xeaffff,s.fine ? 7 : 4);
  s.move('still');
}

// Phycodurus: a succession of swollen bony plates, with a deep keel,
// arched neck and a long, slightly downturned suction tube.
function dragon(s) {
  const gold=0xf6bf36, moss=0x788632, umber=0x8c431d, lemon=0xffe885;
  const spine = [ // z, y, half breadth, half depth
    [-.5,-.098,0,0],[-.469,-.108,.006,.008],[-.399,-.14,.009,.011],[-.337,-.156,.012,.014],
    [-.27,-.153,.014,.019],[-.18,-.122,.019,.027],[-.111,-.093,.023,.033],[-.064,-.079,.028,.04],
    [-.012,-.069,.048,.073],[.063,-.057,.057,.088],[.117,-.03,.053,.081],[.159,.015,.04,.06],
    [.174,.075,.027,.036],[.184,.14,.026,.034],[.211,.183,.028,.037],[.255,.2,.042,.051],
    [.301,.19,.04,.043],[.327,.171,.026,.025],[.369,.137,.013,.014],[.445,.071,.009,.01],
    [.482,.046,.011,.012],[.49,.041,.008,.01]
  ];
  const plates = s.fine ? 3 : 2, sides = s.fine ? 18 : 10;
  const steps = plates*2*(spine.length-1);
  // Equal subdivisions per vertebra keep the rings narrow at flexures.
  function knot(t,d) {
    const f = t*(spine.length-1), i = min(spine.length-2,Math.floor(f)), u = f-i;
    const a=spine[max(0,i-1)][d], b=spine[i][d], c=spine[i+1][d], e=spine[min(spine.length-1,i+2)][d];
    return b+.5*u*(c-a+u*(2*a-5*b+4*c-e+u*(3*b-3*c+e-a)));
  }
  s.move('body');
  s.sweep(steps,sides,(t,j)=>{
    const bump = j%plates ? 1.018 : .936;
    return [0,knot(t,1),knot(t,0),knot(t,2)*bump,gold,knot(t,3)*bump];
  },(t,a,j)=>{
    const h = sin(a);
    if (j%plates===0) return h<-.55 ? lemon : t>.84 ? umber : 0xb06820;
    if (h<-.65) return ivory;
    if (abs(h)<.08 || (t<.8 && abs(h-.65)<.1)) return lemon;
    return h>.82 ? moss : tint(gold,0xe77b25,.45+.4*sin(j*1.5+4*h));
  });
  // Fluted mouth with a dark opening and slightly protruding lower lip.
  const mouth = [[.4785,.045,.012,umber],[.4875,.04,.015,gold],[.4885,.037,.012,lemon],
    [.4885,.036,.009,umber],[.4875,.038,0,ink]];
  s.sweep(4,s.fine ? 12 : 7,(_,j)=>[0,mouth[j][1],mouth[j][0],mouth[j][2],mouth[j][3]]);

  for (const q of [-1,1]) {
    eye(s,q,.042,.205,.294,.019,lemon,0xe78923);
    s.move('body');
    // Broken pearly blue bars across the operculum and abdominal plates.
    for (let i=0; i<9; i++) {
      const t=(16.55+i*1.51)/42, y=knot(t,1), z=knot(t,0), r=knot(t,2), h=knot(t,3);
      s.sweep(s.fine ? 6 : 3,s.fine ? 5 : 3,u=>{
        const k = u-.47;
        return [q*r*(1.032-.57*k*k),y+h*k,z+.004*sin(u*5),.001+.0027*sin(PI*u),
          i%3 ? 0xb4f4dc : ivory];
      });
    }
    s.sweep(7,4,t=>[q*(.036+.006*sin(PI*t)),.18+.05*t,.273-.021*sin(t*PI),.0034,ivory]);
    // Pectoral propeller tucked behind the gill.
    s.move('paddle',q,.213);
    s.grid(s.fine ? 18 : 9,s.fine ? 6 : 3,(t,v,j)=>{
      const edge = .61+.39*sin(PI*t);
      return s.vertex(q*(.019+.079*v*edge),.121+.044*t+.025*v*(t-.7),.213-.076*v*edge,
        v===1 ? ivory : j%2 ? 0xc0daad : moss,.94,v);
    },{open:true});
  }
  // A short high-frequency travelling fan, not a beating caudal fin.
  s.move('dorsal');
  s.grid(s.fine ? 32 : 14,s.fine ? 7 : 3,(t,v,j)=>{
    const reach = (.023+.039*sin(PI*t))*v;
    return s.vertex(.002*sin(j*PI/2)*v,-.139+.062*t+reach,-.25+.18*t-.52*reach,
      v===1 ? ivory : j%2 ? 0xd3eab3 : 0x949141,.98,v);
  },{open:true});

  // [base z/y, reach aft/up, breadth, splay]. Forking fronds diverge
  // from the same petiole. The two sides do not overlap in profile.
  const sprays = [
    [.303,.166,.04,-.105,.021,.045],[.265,.228,-.013,.108,.025,.047],
    [.233,.216,-.112,.102,.03,.068],[.187,.158,-.132,.06,.038,.059],
    [.18,.07,-.143,.062,.03,.091],[.105,.011,-.135,.058,.043,.098],
    [.054,-.012,-.104,-.004,.029,.135],[.134,-.08,.029,-.14,.036,.07],
    [.06,-.112,-.091,-.125,.038,.088],[-.045,-.098,-.137,-.098,.031,.067],
    [-.274,-.142,-.036,.126,.035,.045],[-.328,-.148,-.102,-.102,.034,.047],
    [-.398,-.134,-.048,.112,.027,.064],[-.438,-.114,-.019,-.077,.02,.045]
  ];
  for (let i=0; i<sprays.length; i++) for (const q of [-1,1]) {
    const [z,y,dz,dy,width,splay] = sprays[i], phase=i*2.71+q;
    const length=Math.hypot(dz,dy), hue=i%3===1 ? 0x899831 : 0x669338;
    const shift=1+.19*q*sin(2*i+.8);
    s.move('frond',q,phase);
    s.grid(s.fine ? 12 : 6,s.fine ? 6 : 4,(t,u,j)=>{
      const k=2*u-1, vein=abs(k)<.01;
      const lobe = clamp((t-.19)*3.5);
      const b=width*(.09*(1-lobe)+lobe*max(0,sin(PI*(t-.18)/.82))**.62);
      const v=k*b*(.86+.19*sin(15*t+phase+k))+.012*sin(TAU*t)*t+.017*q*sin(phase)*t;
      const color=vein ? lemon : abs(k)===1 ? i%4===2 ? 0xc37b2d : gold : hue;
      return s.vertex(q*(splay*t+.012*sin(t*4)+b*(.46*abs(k)+.48*k*cos(phase+t*3))),
        y+dy*t*shift+v*dz/length,z+dz*t*shift-v*dy/length,color,.82+.18*cos(3*j+k),t);
    },{open:true,end:true});
  }
}

// Sepia latimanus. A broad mantle, high brow, eight short arms and
// two recessed feeding tentacles. The fins stop short at the rear notch.
function cuttle(s) {
  const clay=0xbb613a, cream=0xffe3a2, coffee=0x64333a, copper=0xeb9951;
  const bands=s.fine ? 4 : 3, rows=bands*12, sides=s.fine ? 36 : 18;
  function mantle(t) {
    const a=2.155*t;
    return [-.5+.357*(1-cos(a)),.199*sin(a)*(1+.058*sin(PI*t)),.014+.026*t,.127*sin(a)];
  }
  s.move('mantle');
  s.grid(rows,sides,(t,u,j,i)=>{
    const [z,w,y,d]=mantle(t), a=TAU*u, h=sin(a);
    // Ripple each saddle down the flank. Raised papillae break up the
    // outline, but the lateral seam remains smooth for the fin roots.
    const spot=sin(i*9.13+j*81.12)*cos(j*2.118+i*3.1);
    const ridge=h>0 && spot>.77 ? .012*h : 0;
    const band=j%bands===1 || t===1;
    const dye=h<-.38 ? tint(cream,ivory,-h) : h<-.1 ? copper :
      band ? tint(cream,ivory,.48+spot) : spot>.73 ? 0xffc171 : tint(coffee,clay,.64+.52*spot);
    return s.vertex(w*cos(a)*(1+.012*spot),y+d*h+ridge,
      z-.045*h*t**5+min(1,t*7)*sin(PI*t)*(.022*cos(4*h+t*8)+.009*spot),dye,.96+.04*spot,band ? 1 : h<-.38 ? 0 : -.88+.12*spot);
  },{start:true});
  // Flared front edge overlaps the narrower neck.
  const collar=[[.026,.165,.096,clay],[.061,.181,.113,coffee],[.076,.187,.119,cream],
    [.078,.176,.104,copper],[.064,.141,.083,coffee],[.053,0,0,coffee]];
  s.grid(collar.length-1,sides,(_,u,j)=>{
    const [z,w,d,c]=collar[j], a=TAU*u;
    return s.vertex(w*cos(a),.036+d*sin(a),z-.047*sin(a),c,.94+.06*cos(a*14),j===2 ? 1 : -.5);
  },{end:true});

  // The crown is broader through the eyes than at either end.
  s.grid(s.fine ? 18 : 10,s.fine ? 28 : 16,(t,u,j,i)=>{
    const a=TAU*u,h=sin(a),r=sin(PI*t), brow=abs(cos(a));
    const bar=i%4===1 && h>0;
    return s.vertex(.177*r*cos(a),.021+r*(.107*h+.031*brow**3),.145-.149*cos(PI*t),
      h<-.55 ? ivory : bar ? cream : j%3===1 ? copper : clay,.91+.09*sin(j*6+i*2),bar ? 1 : -.54);
  },{start:true,end:true});

  for (const q of [-1,1]) {
    s.move('frill',q);
    s.grid(s.fine ? 54 : 30,s.fine ? 7 : 4,(t,v,j)=>{
      const [z,w,y]=mantle(t), lobe=sin(t*PI)**.68;
      const span=.077*v*lobe;
      const c=v===1 ? ivory : v>.68 ? coffee : v>.41 ? copper : clay;
      return s.vertex(q*(w*.91+.002+span),y-.013+.019*sin(t*18)*v*lobe,
        z-.1*(z+.5)*(1-t)*v+.014*t*v,c,j%2 ? .7 : 1,span);
    },{open:true,start:true});
    s.move('still');
    eye(s,q,.167,.061,.178,.052,0xdd8d4a,0xfccf7e,'W',.38);
    // A folded lid with turquoise reflective flecks.
    s.sweep(s.fine ? 16 : 9,s.fine ? 7 : 4,t=>{
      const a=t*PI;
      return [q*(.145+.018*sin(a)-.025*cos(a)),.072+.059*sin(a),.17+.09*cos(a),
        .005+.013*sin(a),t>.24 && t<.78 ? cream : clay];
    },(_,a,j,i,c)=>i===0 && j%2 ? 0x68cfd2 : c);
  }
  // Ventral siphon.
  s.sweep(6,s.fine ? 13 : 7,(t,j)=>[0,-.067-.037*t,.072+.098*t,
    [.041,.045,.042,.037,.035,.028,0][j],j>4 ? coffee : j===4 ? ivory : copper]);

  // Flesh between the arm bases, pleated along the eight roots.
  s.move('arm',0,0);
  s.grid(s.fine ? 9 : 5,s.fine ? 32 : 16,(t,u,j)=>{
    const a=TAU*u, r=sin(PI*t)**.75*(1-.074*cos(8*a));
    return s.vertex(.109*r*cos(a),.005+.076*r*sin(a)-.03*t,.215-.085*cos(PI*t),
      sin(a)<-.35 ? cream : j%3===1 ? copper : clay,.84-.14*cos(8*a));
  },{start:true,end:true});
  for (const q of [-1,1]) for (let k=0; k<4; k++) {
    const phase=.87*k+.55*q;
    const reach=[.287,.24,.235,.26][k]-(q<0 ? .017 : 0);
    function arm(t) {
      const f=(k+.48)*PI/4;
      return [q*(sin(f)*(.094+.04*t)+t*t*(.035*cos(t*6+phase)-.045)),
        .008+.068*cos(f)+t*(.043*cos(f)-.072)+t*t*(.051*sin(t*5+phase)),
        .173+.04*min(1,t*4)+reach*t,.041*(1-t)**.77,clay];
    }
    s.move('arm',q,phase);
    s.sweep(s.fine ? 17 : 10,s.fine ? 9 : 5,arm,(_,a,j,i)=>{
      if (q*cos(a)<-.25) return cream;
      if (j%4===1) return i%2 ? 0xace7d9 : ivory;
      return j%4===0 ? coffee : copper;
    });
    if (s.fine) for (let j=0; j<8; j++) {
      const [x,y,z,r]=arm(.18+j*.087), d=r*.335;
      s.oval(x-q*r*.64,y-.63*r,z,d,d*.83,d,ivory,5);
    }
  }
}

// Subadult Platax teira. The circumorbital bar and the wider bar
// behind the gill run right round a laterally compressed silver disc.
function batfish(s,ultra) {
  const lod = (lite,hero,near) => !s.fine ? lite : ultra ? near : hero;
  const coal=0x1b2632, slate=0x52677a, gold=0xf3b731;
  const sections = [ // z, keel, crown, beam radius
    [-.302,0,0,0],[-.296,-.042,.043,.018],[-.265,-.061,.064,.025],
    [-.218,-.078,.09,.038],[-.165,-.144,.167,.058],[-.094,-.214,.249,.076],
    [-.025,-.264,.3,.089],[.045,-.291,.333,.099],[.095,-.296,.343,.102],
    [.116,-.295,.344,.103],[.135,-.293,.344,.103],[.174,-.284,.34,.104],
    [.205,-.272,.333,.103],[.222,-.262,.327,.102],[.241,-.249,.32,.101],
    [.283,-.21,.296,.096],[.321,-.164,.265,.09],[.337,-.144,.248,.087],
    [.352,-.127,.23,.084],[.375,-.107,.198,.078],[.4,-.088,.148,.069],
    [.412,-.08,.12,.062],[.425,-.072,.091,.055],[.44,-.063,.068,.048],
    [.459,-.051,.052,.039],[.477,-.037,.036,.032],[.488,-.019,.022,.022],[.494,0,0,0]
  ];
  function section(z) {
    let i=1;
    while (i<sections.length-1 && sections[i][0]<z) i++;
    const a=sections[i-1],b=sections[i],t=clamp((z-a[0])/(b[0]-a[0]));
    return [mix(a[1],b[1],t),mix(a[2],b[2],t),mix(a[3],b[3],t)];
  }
  function cheek(y,z) {
    const [l,h,w]=section(z);
    return w*sqrt(max(0,1-((2*y-l-h)/(h-l))**2));
  }

  const steps=lod(1,2,3);
  s.move('body');
  s.grid((sections.length-1)*steps,lod(20,36,52),(t,u,j,i)=>{
    const k=j/steps, a=TAU*u, h=sin(a);
    const station=mix(sections[Math.floor(k)][0],sections[Math.ceil(k)][0],k%1);
    // Bend the edges of the bars over the brow and under the throat.
    const z=station-(.05*h*h+.017*h)*sin(PI*t)**2;
    const [lo,hi,w]=section(z), y=mix(lo,hi,.5+.5*h);
    const bar=k>=9 && k<=12 || k>=17 && k<=20;
    const dark=tint(0x403c36,coal,.65+.65*h+.16*sin(9*k+3*i));
    const back=tint(0x9db4bb,0x4d7886,1.45*h-.35);
    const side=tint(0xe4dfcb,back,.25+1.1*h);
    const c=bar ? dark : k>21 ? tint(side,0xb6a071,.18*(k-21)) :
      k<4 ? tint(0xd5bb63,side,k*.3) : tint(side,0xd9ac62,.22*sin(PI*t)**2*cos(h*5));
    const fleck=sin(3*j+1.37*i)*cos(3.92*j+5.3*i);
    return s.vertex(w*cos(a),y,z,c,.895+.085*fleck+.048*cos(PI*(i+j)));
  },{start:true,end:true});

  // Rounded fin lobes with a long swept-back first ray and a narrow
  // basal shelf. Interpolate the outer edge independently of the roots.
  for (const q of [-1,1]) {
    s.move('foil',q);
    const outline = q>0 ?
      [[-.246,.063],[-.327,.111],[-.368,.157],[-.354,.179],[-.275,.208],
        [-.196,.26],[-.136,.36],[-.099,.515],[-.076,.615],[-.043,.659],
        [.006,.653],[.071,.59],[.161,.469],[.23,.365],[.302,.265]] :
      [[-.244,.061],[-.325,.098],[-.367,.14],[-.351,.164],[-.272,.193],
        [-.189,.244],[-.137,.329],[-.111,.434],[-.094,.519],[-.064,.564],
        [-.021,.571],[.028,.537],[.082,.45],[.13,.349],[.177,.257]];
    const rays=lod(3,5,6), spans=lod(7,12,16);
    s.grid((outline.length-1)*rays,spans,(t,v,j,i)=>{
      const k=j/rays, l=min(outline.length-2,Math.floor(k)), u=k-l;
      function edge(d) {
        const a=outline[max(0,l-1)][d],b=outline[l][d],c=outline[l+1][d],e=outline[min(14,l+2)][d];
        return b+.5*u*(c-a+u*(2*a-5*b+4*c-e+u*(3*b-3*c+e-a)));
      }
      const root=mix(-.24,q>0 ? .28 : .165,t);
      const base=section(root)[q>0 ? 1 : 0]*.91;
      const r=v===1 ? 1-.007*(j%2) : v;
      const z=mix(root,edge(0),r)+.03*sin(PI*r)*sin(PI*t);
      const y=mix(base,q*edge(1),r);
      const shade=tint(0xa3b4b1,slate,.63*r+.23*sin(9*t));
      const c=i===spans ? 0xb9d5d2 : v>.84 || t>.86 && t<.962 ? coal :
        t>=.962 ? 0xc1b385 : tint(shade,0x82734f,.28*cos(22*t));
      return s.vertex(.0023*cos(PI*j)*sin(PI*v),y,z,c,j%2 ? .58 : .99,abs(y-base));
    },{open:true});
  }

  // Slightly emarginate, with rounded corners and a smoky distal band.
  s.move('body');
  s.grid(lod(18,34,40),lod(5,9,13),(t,v,j)=>{
    const h=2*t-1, d=h*h, ray=cos(PI*j);
    const c=v===1 ? 0xb7c7be : v>.77 ? slate : tint(0xe6bf56,0x92aaae,1.82*v);
    return s.vertex(.0025*ray*sin(PI*v),h*(.05+.119*v-.012*d**5*v),
      -.258-v*(.222+.031*d-.024*d**7),c,.83+.16*ray);
  },{open:true});

  // The gape sits between two tapered lip folds. Turn the commissures
  // down and recess their ends into the cheek rather than capping them.
  for (const k of [-1,0,1]) {
    s.sweep(lod(8,14,18),lod(4,6,8),t=>{
      const u=2*t-1, d=1-u*u, a=1.65*u;
      const radius=(.003+.0039*d)*(k ? 1 : .8);
      return [.034*sin(a),.011*d-.011+k*.0074*sqrt(d),.471+.022*cos(a)-.007*u**6,
        d===0 ? 0 : radius,k===1 ? 0xa77752 : k===0 ? ink : 0xe3c08f];
    });
  }

  for (const q of [-1,1]) {
    // The orbital rim is set into the slope of the skull. Fine dark
    // spokes under a pale inner iris ring, with a shadow under the brow.
    s.move('still');
    const n=lod(10,24,36), r=.033, tilt=.306;
    function cornea(u,v,d) {
      return [q*(.077+r*(d-tilt*u-.145*v)),.073+r*v,.363+r*(u+tilt*d)];
    }
    const rings=[[1.42,-.69,coal],[1.31,.041,slate],[1.14,.183,coal],[1,.188,ink],
      [.9,.24,0xa47736],[.76,.34,0xe3b55b],[.665,.386,0xffda8a],[.59,.423,0x815531],[0,.51,ink]];
    s.grid(rings.length-1,n,(_,u,j,i)=>{
      const [a,d,c]=rings[j],h=sin(TAU*u);
      const light=j<4 ? .8+.17*h : .73-.29*h+.175*cos(i*PI)+.096*sin(i*5);
      return s.vertex(...cornea(a*cos(TAU*u),a*h,d),c,light);
    },{end:true,reverse:q>0});
    s.move('gaze',q,r,tilt);
    s.grid(3,n,(_,u,j)=>{
      const a=[.59,.535,.385,0][j], h=sin(TAU*u);
      return s.vertex(...cornea(a*cos(TAU*u),a*h,.558-.245*a*a),
        j===0 ? ink : j===2 && h<-.4 ? 0x142338 : 0x040a16);
    },{end:true,reverse:q>0});
    s.oval(...cornea(.23,.29,.54),.0017,.0031,.0044,0xeaffff,lod(4,7,9));
    s.move('still');

    // Roll the trailing edge of the operculum back into a shaded slit.
    s.grid(lod(9,18,28),lod(3,5,7),(t,v)=>{
      const belly=sin(PI*t), y=mix(-.145,.167,t),z=.293-.065*belly+.027*v*belly+.003*v;
      const lift=.001+.0045*belly*sin(PI*v)-.006*(1-belly)**3-.005*v**6;
      const c=v<.19 ? 0x404948 : tint(0xf0deb4,0xb3c8c8,t);
      return s.vertex(q*(cheek(y,z)+lift),y,z,c,.67+.32*sin(PI*v));
    },{open:true,reverse:q<0});

    // Two nares and the diagnostic blotch and comma. These are nearly
    // flush pigment fields following the skin, not black beads.
    for (const [z,y,r,h] of [[.433,.044,.006,.005],[.414,.053,.004,.003],
        [.074,-.134,.034,.039],[-.036,-.196,.01,.017]]) {
      s.grid(lod(2,3,4),lod(6,12,18),(t,u)=>{
        const a=TAU*u,b=t*(1+.07*sin(3*a)+.037*cos(5*a));
        const Y=y+h*b*sin(a),Z=z+r*b*cos(a)+.22*(Y-y);
        const c=t===1 ? z>.4 ? 0x947b4c : 0x4c4d46 : ink;
        return s.vertex(q*(cheek(Y,Z)+.0019-.0036*t**8),Y,Z,c);
      },{start:true,reverse:q<0});
    }

    // Broken rows of overlapping, lenticular scale edges. A more
    // reflective row traces the lateral line down to the peduncle.
    s.move('body');
    const rows=lod(0,2,6);
    for (let row=-rows; row<=rows && s.fine; row++) {
      for (let i=0; i<18; i++) {
        const z=.085-.018*i-.009*(row&1), y=.035+.112*sin((i+4)*.154)+row*.019;
        const [lo,hi]=section(z);
        if (y>hi-.033 || y<lo+.045 || y<-.08 && z>.02) continue;
        const height=(2*y-lo-hi)/(hi-lo);
        if (z>.093-.052*height*height-.017*height) continue;
        const c=row ? tint(0xdbd5bf,0x6b8d96,height) : 0xe7e4cc;
        const l=.92+.064*cos(i*11+row*5);
        s.grid(3,1,(u,v)=>{
          const Y=y+.017*(u-.5)+.0019*cos(i*4+row*3);
          const Z=z-.0035*sin(PI*u)+.005*v+.0017*sin(row*i);
          const lift=.0001+.00103*sin(PI*u)*(1-.25*v);
          return s.vertex(q*(cheek(Y,Z)+lift),Y,Z,c,l*(v ? .769 : 1));
        },{open:true});
      }
    }

    // A short fleshy cuff behind the operculum masks the pivot of the
    // pectoral fan. The longest rays are just below the leading edge.
    s.move('still');
    s.sweep(lod(6,10,14),lod(5,8,10),t=>{
      const r=sin(PI*t);
      return [q*(.097+.009*r),-.017+.085*t,.2-.02*t-.01*r,
        t===1 ? 0 : .017*r,tint(0x343439,0x8e763e,r)];
    });
    s.move('paddle',q,.181);
    s.grid(lod(12,24,32),lod(4,8,11),(t,v,j)=>{
      // The lower rays are foreshortened. Bow the leading ray up,
      // then let it drop to a rounded point at the free edge.
      const l=.196+.854*t+.166*sin(PI*t)-.078*t**12;
      const reach=l*v*(1-.009*(j%2)*v**5), arch=sin(PI*v);
      const x=.106+.101*reach+.01*arch;
      const y=.004+.044*t-v*(.061+.028*sin(PI*t)-.037*t*t)+arch*(.04*t-.014);
      const z=.188-.011*t-.259*reach-.003*sin(PI*t)*(1-v);
      const rim=max(v**4,(1-t)**4);
      const ray=tint(0xedb840,0x66868e,1.16*v+.16*(1-t));
      const c=v===0 ? 0x856939 : tint(ray,0xa8c5c5,rim*.84);
      return s.vertex(q*x,y,z,c,.76+.18*cos(PI*j)*(1-.78*rim)+.065*t,v);
    },{open:true});
    s.move('pelvic',q);
    s.grid(lod(8,14,18),lod(4,7,10),(t,v,j)=>{
      const d=v*(.41+.51*t+.21*sin(PI*t));
      return s.vertex(q*(.036+.033*d+.0014*cos(PI*j)*sin(PI*v)), -.219-.267*d,
        .119+.092*t-.174*d,t<.17 || v===1 ? coal : tint(gold,0xfed965,v),j%2 ? .7 : 1,v);
    },{open:true});
  }
}

// The shell of Nautilus is involute: the growing whorl encloses the
// last. Sweep an expanding oval around the umbilicus. Its inflated
// shoulders turn inward to form a recess rather than a flat spiral decal.
function nautilus(s) {
  const russet=0xa83e27, rust=0xce6535, milk=0xfff5da, sepia=0x56232a;
  const stripes=22, steps=s.fine ? 5 : 3, rows=stripes*steps, sides=s.fine ? 26 : 13;
  function shell(t,u,j) {
    const a=5.61-7.8*t, b=TAU*u, h=cos(b), f=sin(b);
    const lip=clamp(1-(1-t)*28);
    const bend=-.635*(1-h)*t**9;
    const wave=.021*sin(6*a)*sin(PI*t)+.087*(1-h)*sin(PI*t)+.014*sin(13*a+7*h)*sin(PI*t);
    const r=.446*Math.exp(-.112*(a+2.19))*(1+.004*cos(PI*j)+.03*lip);
    const d=r*(.519+.481*h), angle=a+bend+wave;
    const x=.514*f*r*(1-.15*h);
    const y=.042+d*sin(angle),z=.149+d*cos(angle);
    const band=j%steps, width=cos(7*a)+.5*sin(a*11);
    const narrow=h<-.05 || width<-.3;
    const stripe=band===1 || (!narrow && steps>3 && band===2);
    const blank=clamp((-h-.12)*2+.5+1.4*clamp(4*t-3.4)+.2*width);
    let c=stripe ? tint(russet,milk,blank) :
      band===2 ? tint(rust,milk,blank+.33) : milk;
    if (lip>.54) c=lip>.93 ? ivory : sepia;
    if (h<-.86) c=ivory;
    return [x,y,z,c];
  }
  s.grid(rows,sides,(t,u,j)=>s.vertex(...shell(t,u,j),.95+.046*sin(3*j)));
  // Thick cream lip, edged in a dark band of periostracum.
  s.grid(4,sides,(t,u,j)=>{
    const [x,y,z]=shell(1,u,rows), k=1-.18*t;
    return s.vertex(x*k,mix(-.065,y,k)+.009*sin(PI*t),z+.012*t,
      cos(TAU*u)<-.65 || j===0 ? ivory : j===1 ? milk : j===2 ? sepia : ink);
  });
  // Seal the umbilicus and seat the animal well inside the aperture.
  s.grid(6,s.fine ? 11 : 7,(t,u)=>{
    const d=sin(PI*t)*.073;
    return s.vertex(.078*cos(PI*t),.042+d*sin(TAU*u),.149+d*cos(TAU*u),
      tint(0xa55a39,ivory,d*22));
  },{start:true,end:true});
  s.grid(s.fine ? 12 : 8,s.fine ? 26 : 14,(t,u,j,i)=>{
    const r=sin(PI*t), a=TAU*u, h=sin(a);
    const c=h<-.4 ? tint(rust,ivory,-h) : i%3===1 ? 0x9e5237 : sepia;
    return s.vertex(.218*r*cos(a),-.071+.225*r*h,-.072-.186*cos(PI*t),
      t>.63 ? sepia : c,.87+.13*cos(i*8+j*5));
  },{start:true,end:true});
  // Mottled leathery hood, thickened free rim overhanging the eyes.
  s.grid(s.fine ? 16 : 10,s.fine ? 26 : 14,(t,u,j,i)=>{
    const a=TAU*u, h=sin(a), d=sin(PI*t)**.72, fleck=cos(3*j+i*7)*sin(j*2+i*25);
    const height=h>0 ? .125 : .065;
    const c=h<-.18 ? sepia : t<.16 || h<.19 ? ivory : fleck>.36 ? 0xffca85 : fleck<-.39 ? sepia : rust;
    return s.vertex(.176*d*cos(a),.011+.092*t+d*h*height*(1+.094*fleck),-.337+.339*t,c);
  },{start:true,end:true});
  for (const q of [-1,1]) {
    if (s.fine) for (let j=1; j<=6; j++) {
      const t=j/10, d=sin(PI*t)**.72;
      for (let i=0; i<3; i++) {
        const a=.33+.43*i+.09*sin(j*19+i), r=.008+.004*cos(i*3+j);
        s.oval(q*.173*d*cos(a),.011+.092*t+d*.121*sin(a),-.337+.339*t,
          r,r,r,ivory,5);
      }
    }
    s.oval(q*.127,-.048,-.172,.068,.087,.07,0xb4673b,s.fine ? 11 : 7);
    eye(s,q,.18,-.045,-.192,.045,0xe89f58,0xecce7f,'pin',-.22);
    // Lateral lobes sandwich the pinhole eye.
    for (const k of [-1,1]) {
      s.sweep(s.fine ? 10 : 6,s.fine ? 7 : 4,t=>
        [q*(.15+.025*sin(t*PI)), -.042+.065*k-.014*t, -.118-.185*t,
          .025*(1-t),t<.55 ? russet : ivory]);
    }
  }
  // Muscular funnel below the tentacle crown.
  s.move('jet');
  s.sweep(7,s.fine ? 14 : 8,(t,j)=>[0,-.177-.051*t,-.156-.153*t,
    [.071,.064,.063,.054,.052,.055,.041,0][j],j>5 ? ink : j===5 ? milk : 0xcf834e]);
  // Two whorls of independent cirri. The inner tier is shorter and
  // probes through the gaps in the outer one.
  const n=s.fine ? 32 : 16;
  for (let i=0; i<n; i++) {
    const a=TAU*i/n, k=i%2 ? .62 : 1, q=cos(a), h=sin(a);
    const phase=i*2.4, l=.193+.115*k-.085*abs(sin(phase*.84));
    s.move('cirrus',q,phase);
    s.sweep(s.fine ? 10 : 6,s.fine ? 5 : 4,(t,j)=>{
      const reach=k*(1+.56*t), wave=t*t*sin(phase+t*5);
      return [q*.119*reach+.05*wave, -.088+.089*h*reach-.075*t+.039*t*t*cos(phase+t*6),
        -.186-.006*min(t*4,1)-l*t,.018*(1-t)**.86,j<2 ? russet : t<.46 ? 0xd38d59 : t>.85 ? 0xffc772 : milk];
    });
  }
}

// Each named tissue is a span of the same draw. Weights encode local
// distance from a fin root, phase along a limb, or the pigment response.
// Always pose from the bind mesh; no phase history lives on a pooled slot.
function swimmer(id,geometry,motions,weight) {
  const {position,color}=geometry.attributes, p=position.array, rest=p.slice();
  const dragon=id==='leaffish', bat=id==='batfish';
  const pigments=id==='cuttle' ? color.array.slice() : null;
  return function animate(t,effort=0,bend=0,alert=0) {
    const beat=(dragon ? 4.25 : bat ? 4.62 : 6.43)*t;
    for (let k=0; k<motions.length; k++) {
      const {kind,side:q,phase,tilt,from}=motions[k], end=motions[k+1]?.from ?? p.length;
      if (kind==='still' || from===end) continue;
      const look=kind==='gaze' ? sin(t*1.94+q*.7)+.36*sin(t*4.1+q) : 0;
      const stroke=beat*(dragon ? 4 : .81)+q*(dragon ? .48 : .21);
      const yaw=kind!=='paddle' ? 0 : dragon ? q*(.06+(.12+.17*effort)*sin(stroke))+.11*bend :
        q*(.035+(.102+.066*effort)*sin(stroke))+.125*bend;
      const c=cos(yaw),s=sin(yaw);
      for (let i=from; i<end; i+=3) {
        let x=rest[i], y=rest[i+1], z=rest[i+2];
        const w=weight[i/3];
        switch (kind) {
          case 'gaze': {
            const shift=phase*(.083*look+.069*alert)*(tilt<0 ? -1 : 1);
            x-=q*tilt*shift;
            z+=shift;
            y+=phase*.067*sin(t*1.35+q);
            break;
          }
          case 'paddle': {
            const hinge=q*(dragon ? .019 : .105), dx=x-hinge, dz=z-phase;
            x=hinge+c*dx-s*dz;
            z=phase+s*dx+c*dz;
            y+=w*(dragon ? .018 : .023)*cos(dragon ? stroke : stroke-1.08*w);
            if (bat) x+=q*.014*w*w*sin(stroke-1.28);
            break;
          }
          case 'foil': {
            // The two sails flex together. Let the softer tips lag the
            // leading edge, with a little extra trailing drag in turns.
            const angle=(.057+.049*effort)*sin(.84*beat+9*z-3*w+q*.28)+.075*bend;
            x+=w*sin(angle);
            y+=q*w*(cos(angle)-1);
            break;
          }
          case 'pelvic':
            x+=w*(.013*sin(.73*beat+7*z+q*.23)+.023*bend);
            z+=.007*w*sin(t*2.6+q*.33);
            break;
          case 'frond':
            x+=w*(.025*sin(3.6*t+phase-2.4*w)+.02*bend);
            y+=w*w*.014*sin(2.75*t+phase+15*z);
            z+=w*.007*cos(3.55*t+phase);
            break;
          case 'dorsal':
            x+=w*(.01+.017*effort+.005*alert)*sin(33*t+92*z);
            break;
          case 'mantle': {
            // A wave of expanded chromatophores changes dark and
            // light regions in opposite directions; no emitted light.
            const pulse=sin(4*t+20*z), m=alert*(.84+.16*pulse);
            const a=w<0 ? 1+w*(.085+.065*pulse+.74*m) : 1;
            const b=w>0 ? w*m*.88 : 0;
            color.array[i]=mix(pigments[i]*a,1,b);
            color.array[i+1]=mix(pigments[i+1]*a,.982,b);
            color.array[i+2]=mix(pigments[i+2]*a,.894,b);
            y+=.008*sin(5.3*t)*max(0,y)*max(0,.18-z)*8;
            break;
          }
          case 'frill': {
            const a=(.377+.376*effort)*sin(12*t+31*z+q*.26+6*w)+.45*bend*q;
            x+=q*w*(cos(a)-1);
            y+=w*sin(a);
            break;
          }
          case 'arm': {
            const u=clamp((z-.214)*3.83), v=u*u*(1-.53*alert);
            x+=v*(.054*sin(t*4.2+phase*2-3*u)+.041*bend);
            y+=v*.042*cos(t*3.6+phase-5*u);
            z-=.043*u*alert;
            break;
          }
          case 'jet':
            y+=w*.026*sin(t*5.4);
            x+=w*.05*bend;
            break;
          case 'cirrus': {
            const u=w*w*(1-.68*alert);
            x+=u*(.036*cos(t*3.1+phase-5*w)+.043*bend);
            y+=u*.052*sin(t*3.4+phase-4*w);
            z+=w*(.017*sin(t*5.4+phase*.18)+.096*alert+.026*effort);
            break;
          }
        }
        // The bony trunk is relatively stiff; lateral excursion builds
        // aft of the abdomen and carries the fronds with the tail.
        if (bat && z<0) {
          const d=-2*z;
          // Integrate the local heading down the spine (Simpson's
          // rule). This keeps the fin rays from stretching at full
          // sweep, even when a turn coincides with the power stroke.
          const power=.327+.289*effort;
          const mid=.5*d*(power*sin(beat-1.36*d)+.535*bend);
          const tip=d*(power*sin(beat-2.72*d)+.535*bend);
          x-=z*(4*sin(mid)+sin(tip))/6;
          z*=(1+4*cos(mid)+cos(tip))/6;
        } else if (dragon && z<0) {
          const d=-z*2;
          const sweep=d*(.14+.13*effort)*sin(beat-2.91*d)+d*bend*.55;
          x-=z*sweep*.5;
          z*=1-.16*sweep*sweep;
          y+=.031*d*d*sin(t*2.2-3*d);
        }
        p[i]=x; p[i+1]=y; p[i+2]=z;
      }
    }
    geometry.computeVertexNormals();
    position.needsUpdate=true;
    if (pigments) color.needsUpdate=true;
  };
}

export function shelfAnimal(id,lite=false,ultra=false) {
  const skin=new Skin(lite);
  skin.move('still');
  switch (id) {
    case 'leaffish': dragon(skin); break;
    case 'cuttle': cuttle(skin); break;
    case 'batfish': batfish(skin,ultra); break;
    case 'nautilus': nautilus(skin); break;
    default: throw new RangeError('Unknown shelf visitor: '+id);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(skin.xyz),3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(skin.rgb),3));
  geometry.setAttribute('glow',new BufferAttribute(new Float32Array(skin.weight.length),1));
  geometry.setIndex(skin.indices);
  geometry.computeVertexNormals();
  geometry.attributes.normal.setUsage(DynamicDrawUsage);
  if (id==='cuttle') geometry.attributes.color.setUsage(DynamicDrawUsage);
  geometry.boundingSphere=new Sphere(vec(),id==='batfish' ? .82 : .68);
  return {geometry,animate:swimmer(id,geometry,skin.motions,new Float32Array(skin.weight))};
}
