// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Sphere, Vector3 } from 'three';
import { nipGape } from './predator-jaws.js';

const { abs, cos, max, min, PI, sin, sqrt } = Math, TAU = PI*2;
const sat = x => max(0,min(1,x));
const mix = (a,b,u) => a+(b-a)*u;
const tint = (a,b,u) => new Color(a).lerp(new Color(b),sat(u));
const ink = 0x080e1b, ice = 0xdcffff, cyan = 0x63eaff;

// Stations run from caudal tip to snout: z, keel, crown, half beam.
// Reuse the sections for the sockets, organ rows and opercular folds.
function cut(table, z) {
  let j = 1;
  while (j<table.length-1 && z>table[j][0]) j++;
  const a = table[j-1], b = table[j], t = sat((z-a[0])/(b[0]-a[0]));
  return [mix(a[1],b[1],t),mix(a[2],b[2],t),mix(a[3],b[3],t)];
}

function flank(table, y, z) {
  const [lo,hi,w] = cut(table,z), h = (2*y-lo-hi)/(hi-lo);
  return w*sqrt(max(0,1-h*h));
}

class Skin {
  p = [];
  c = [];
  g = [];
  faces = [];
  motions = [];
  dye = new Color();

  constructor(lite,ultra) {
    this.fine = !lite;
    this.ultra = !lite && ultra;
  }

  add(x,y,z,color,gain=1,glow=0) {
    this.p.push(x,y,z);
    const c = this.dye.set(color).multiplyScalar(gain);
    this.c.push(sat(c.r),sat(c.g),sat(c.b));
    return this.g.push(glow)-1;
  }

  // Closed hoops or open rows. A single vertex at a pole avoids both a
  // seam in the lighting and sliver triangles along the axis.
  grid(rows,n,sample,{open,start,end}={}) {
    let last;
    for (let j=0; j<=rows; j++) {
      const row = [], pole = (!j && start) || (j===rows && end);
      for (let i=0; i<(pole ? 1 : n+(open ? 1 : 0)); i++)
        row.push(sample(j/rows,i/n,j,i));
      if (last) for (let i=0; i<n; i++) {
        const k = open ? i+1 : (i+1)%n;
        if (last.length>1) this.faces.push(last[i],last[k],row[i]??row[0]);
        if (!pole) this.faces.push(last[k]??last[0],row[k],row[i]);
      }
      last = row;
    }
  }

  body(table,sides,div,paint) {
    const rows = (table.length-1)*div;
    this.grid(rows,sides,(v,u,j,i)=>{
      const k = min(table.length-2,Math.floor(j/div));
      const z = mix(table[k][0],table[k+1][0],j/div-k);
      const [lo,hi,w] = cut(table,z), h = sin(TAU*u);
      return paint(w*cos(TAU*u),mix(lo,hi,.5+.5*h),z,h,j,i);
    },{start:true,end:true});
  }

  // Sweep a section perpendicular to the local tangent. Each node is
  // [x,y,z,radius,colour,emission]; a zero radius closes the end.
  cord(steps,n,point) {
    const path = Array.from({length:steps+1},(_,i)=>point(i/steps,i));
    // Sine-tapered radii can leave a few ulps at a nominal pole.
    if (path[steps][3]<1e-8) path[steps][3] = 0;
    const axis = new Vector3(), across = new Vector3(), up = new Vector3();
    this.grid(steps,n,(_,u,j,i)=>{
      if (!i) {
        const p = path[max(0,j-1)], q = path[min(steps,j+1)];
        axis.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]).normalize();
        if (!j) abs(axis.x)>.85 ? across.set(0,1,0) : across.set(1,0,0);
        up.crossVectors(axis,across).normalize();
        across.crossVectors(up,axis);
      }
      const [x,y,z,r,c,g] = path[j], a = r*cos(TAU*u), b = r*sin(TAU*u);
      return this.add(x+a*across.x+b*up.x,y+a*across.y+b*up.y,z+a*across.z+b*up.z,
        c,.9+.1*sin(TAU*u),g);
    },{start:!path[0][3],end:!path[steps][3]});
  }

  // Register local gestures inside-out (e.g. lure -> jaw -> body).
  moving(draw,move) {
    const first = this.p.length;
    draw();
    this.motions.push({first,end:this.p.length,move});
  }
}

// Fluted webs with separately shaped insertions and scalloped tips.
// Higher pigment at the folds keeps each ray visible at grazing angles.
function fan(s,rays,base,edge,web,ray,hem,fold=.002) {
  const rows = s.fine ? 5 : 2;
  s.grid(rows,rays*2,(v,u,j,i)=>{
    const p = base(u), q = edge(u), k = i%2, r = v*(1-.039*k);
    const color = j===rows ? hem : k ? web : ray;
    return s.add(mix(p[0],q[0],r)+fold*v*(k-.5),mix(p[1],q[1],r),mix(p[2],q[2],r),
      color,.63+.35*v+.08*sin(19*u));
  },{open:true});
}

// A heavy socket with an independently tracking cornea.
function eye(s,side,x,y,z,r,rim,iris,lift=.12) {
  const axis = new Vector3(side,lift,.23).normalize();
  const u = new Vector3(-.23*side,0,1).normalize();
  const v = new Vector3().crossVectors(axis,u);
  const point = (a,b,d) => [side*x+r*(a*u.x+b*v.x+d*axis.x),y+r*(b*v.y+d*axis.y),
    z+r*(a*u.z+b*v.z+d*axis.z)];
  const n = s.fine ? 21 : 10;
  const rings = [
    [1.05,-1.06,rim],[1.26,-.46,rim],[1.17,.06,rim],[1.08,.17,ink],
    [.96,.245,iris],[.82,.31,iris],[.77,.34,ink],[.56,.465,0x05101e],[0,.57,0x1e3245]
  ];
  s.moving(()=>{
    s.grid(rings.length-1,n,(_,t,j,i)=>{
      const [w,d,c] = rings[j], a = TAU*t;
      return s.add(...point(w*cos(a),w*sin(a),d),c,
        c===iris ? .91+.27*sin(i*9)+side*.28*sin(a) : .95+.05*cos(a));
    },{end:true});
    for (const [a,b,w] of [[.28,.24,.134],[.06,.36,.055]]) {
      s.cord(2,s.fine ? 8 : 5,t=>[...point(a,-side*b,.5+.105*t),t===1 ? 0 : w*(1-.34*t)*r,ice]);
      if (!s.fine) break;
    }
  },(p,a,b,t,drive,turn,alert)=>{
    const look = r*(.13*sin(1.3*t+.4*sin(3*t))+.09*turn*side+.08*alert);
    const rise = r*.087*cos(2.4*t+.14*side);
    // Leave the orbital rim welded to the skull.
    for (let i=a+12*n; i<b; i+=3) {
      p[i]+=look*u.x+rise*v.x;
      p[i+1]+=rise*v.y;
      p[i+2]+=look*u.z+rise*v.z;
    }
  });
}

// A dark reflector cup and a paler, raised lens. Project the rim back
// onto the flank, even on the narrow ventral edge of a hatchetfish.
function lamp(s,table,side,y,z,h,w,hue,power) {
  const n = s.fine ? 7 : 5;
  s.grid(2,n,(t,u,j)=>{
    const k = j===0 ? 1.38 : j===1 ? .83 : 0;
    const py = y+h*k*cos(TAU*u), pz = z+w*k*sin(TAU*u);
    const x = flank(table,py,pz)+h*(.17+.28*j);
    return s.add(side*x,py,pz,j ? j===1 ? hue : tint(hue,ice,.45) : ink,1,j*power*.5);
  },{end:true});
}

// Cross-body fins pivot on a shoulder, not on the centreline. The
// pelvic pair countersteps the pectorals in the coelacanth's slow gait.
function stroke(side,x,y,z,phase,rate,reach) {
  return (p,a,b,t,drive,turn,alert)=>{
    const wave = rate*t+phase+.42*side;
    const swing = reach*((.54+.46*drive)*sin(wave)+turn*side*.29+.3*alert);
    const roll = reach*.69*cos(wave), c = cos(swing), d = sin(swing), h = cos(roll), k = sin(roll);
    for (let i=a; i<b; i+=3) {
      const dx = side*p[i]-x, dy = p[i+1]-y, dz = p[i+2]-z;
      const w = dx*c-dz*d;
      p[i] = side*(x+w*h-dy*k);
      p[i+1] = y+dy*h+w*k;
      p[i+2] = z+dz*c+dx*d;
    }
  };
}

// Eurypharynx. Most of the apparent head is empty space. Each jaw is
// an arch: the outer skin rolls back around a lip into a pleated lining.
const eel = [
  [-.493,.005,.005,0],[-.44,.001,.009,.003],[-.38,-.002,.01,.004],
  [-.32,-.004,.012,.005],[-.26,-.007,.013,.007],[-.20,-.01,.016,.009],
  [-.14,-.014,.019,.011],[-.08,-.019,.023,.014],[-.02,-.026,.028,.018],
  [.04,-.033,.034,.024],[.10,-.04,.042,.032],[.155,-.051,.05,.041],
  [.203,-.066,.056,.052],[.247,-.075,.061,.061],[.252,-.053,.05,.052],
  [.256,0,0,0]
];
const prune = 0x25192e, velvet = 0x39243f, lip = 0x995569, mauve = 0x715979;
function gulper(s) {
  const fine = s.fine;
  s.body(eel,fine ? 20 : 12,fine ? 3 : 2,(x,y,z,h,j,i)=>
    s.add(x,y,z,tint(0x503245,0x181729,.48+h*.64),.92+.09*sin(1.6*j+4*h)+.08*cos(17*i)));
  // Radiating throat folds funnel into a deep, shaded gullet.
  s.grid(fine ? 7 : 4,fine ? 30 : 18,(v,u)=>{
    const a = TAU*u, w = (1-v)*(1+.05*cos(9*a));
    return s.add(.057*w*cos(a),-.008+.062*w*sin(a),.258+.022*w,
      tint(0x582138,0x0f0817,1.46*v),.74+.25*cos(9*a));
  },{end:true});
  for (const dir of [-1,1]) {
    const start = dir>0 ? .217 : .043;
    fan(s,fine ? 47 : 24,u=>{
      const z = mix(start,-.459,u);
      return [0,cut(eel,z)[dir>0?1:0]-dir*.004,z];
    },u=>{
      const z = mix(start,-.459,u);
      return [0,cut(eel,z)[dir>0?1:0]+dir*(.002+.025*sin(PI*u)**.54*(1-u*.72)),z-.022];
    },prune,0x504360,0x695070,.0014);
  }
  // A swollen, luminous caudal organ beneath short leaf-like filaments.
  s.cord(10,fine ? 12 : 7,t=>[0,.005,-.478-.022*t,t===1 ? 0 : .003+.0037*sin(PI*t),
    t<.32 ? velvet : t<.81 ? 0xff6e53 : 0xffbc74,t<.32 ? 0 : .64]);
  if (fine) for (let i=0; i<6; i++) {
    const a = i*TAU/6;
    s.cord(5,4,t=>[cos(a)*(.004+.005*t),.005+sin(a)*(.004+.005*t),
      -.482-.014*t,.0017*(1-t*t),t>.5 ? 0xf07556 : prune,.24*t]);
  }
  for (const side of [-1,1]) {
    // Raised pores and crescent gill openings immediately before the fins.
    if (fine) for (let i=0; i<24; i++) {
      const z = .18-i*.021, y = .009+.003*sin(i*.4), x = flank(eel,y,z);
      s.cord(2,4,t=>[side*(x+.0024*t),y,z,.00195*(1-t*t),t<.5 ? mauve : ink]);
    }
    s.cord(fine ? 10 : 6,5,t=>{
      const y = -.042+.061*t, z = .195-.014*sin(PI*t);
      return [side*flank(eel,y,z),y,z,.005*sin(PI*t)**.5,t===1 ? mauve : ink];
    });
    s.moving(()=>fan(s,fine ? 9 : 5,u=>[side*.042,-.027+.027*u,.178-.01*u],
      u=>[side*(.058+.022*sin(PI*u)),-.066+.079*u,.136-.038*sin(PI*u)],
      prune,mauve,0x96717e),stroke(side,.042,-.014,.17,0,3.8,.64));
  }

  for (const dir of [-1,1]) {
    const upper = dir===1, rows = fine ? 22 : 12, n = fine ? 16 : 10;
    const arch = (t,u,inside=false) => {
      const w = .062+.012*sin(PI*t)-.059*t**4, k = sin(PI*t);
      const thick = upper ? .062-.036*t : .076+.046*k-.063*t;
      const lift = upper ? .046*t : .065*t+.01*k;
      const x = w*sin(PI*u*.5), z = .244+(upper ? .251 : .244)*t;
      const y = dir*(lift+thick*cos(PI*u*.5)*(inside ? .65+.08*cos(PI*u*8) : 1));
      return [x,y,z];
    };
    s.moving(()=>{
      // A shared edge along either side, unlike two coincident sheets.
      s.grid(rows,n*2,(t,u,j,i)=>{
        const inside = i>n, a = inside ? 3-4*u : 4*u-1;
        const c = inside ? tint(0x200d22,0x8a394d,.14+.67*t) :
          tint(upper ? prune : 0x67344a,velvet,abs(a));
        return s.add(...arch(t,a,inside),!i || i===n ? lip : c,
          .88+.1*cos(8*PI*a)+.08*sin(j*1.7+4*a));
      });
      for (const side of [-1,1]) {
        s.cord(rows,fine ? 8 : 5,t=>[...arch(t,side),.006+.002*sin(PI*t),upper ? mauve : lip]);
        if (!upper) for (let k=1; k<=(fine ? 5 : 2); k++) {
          s.cord(fine ? 16 : 10,4,t=>[...arch(t,side*(.16*k+.08*t)),t===1 ? 0 : .0024*sin(PI*t),
            k%2 ? 0x84485b : 0x421f3b]);
        }
        // Fine inward-pointing denticles, not dragonfish fangs.
        const count = fine ? 18 : 6;
        for (let j=0; j<count; j++) {
          const [x,y,z] = arch(.35+.595*j/(count-1),side);
          s.cord(1,fine ? 4 : 3,t=>[x-side*.003*t,y-dir*.011*t,z-.003*t,.0022*(1-t),0xcfa6a0]);
        }
      }
      const [,,end] = arch(1,0);
      s.cord(fine ? 10 : 6,6,t=>[.005*(2*t-1),dir*((upper ? .046 : .065)+.008*sin(PI*t)),
        end+.0007*sin(PI*t),.004,lip]);
      // Round the front of the beak over the ends of both linings.
      s.grid(1,2*n,(v,u)=>{
        const [x,y,z] = arch(1,u>.5 ? 3-4*u : 4*u-1,u>.5);
        return s.add(x*(1-v),mix(y,dir*(upper ? .058 : .071),v),z+.003*v,lip);
      },{end:true});
      if (upper) for (const side of [-1,1]) {
        eye(s,side,.033,.061,.443,.0098,0x533b52,0xb2b0a0,.72);
        s.cord(8,5,t=>[side*(.017+.023*t),.068+.004*sin(PI*t),.476-.051*t,
          .004*sin(PI*t),mauve]);
      }
    },(p,a,b,t,drive,turn,alert,battle)=>{
      const breath = .5+.5*sin(2.13*t);
      const gape = nipGape(battle,.22*breath+.86*alert,1.25,-.34,.20);
      for (let i=a; i<b; i+=3) {
        const u = sat((p[i+2]-.265)*4.3);
        p[i]*=1+u*(.05+.41*gape);
        p[i+1]+=dir*u*(gape-.38)*(upper ? .035 : .101);
        if (!upper) {
          p[i+1]*=1+.21*gape*sin(PI*u);
          p[i+2]-=.054*u*max(0,gape);
        }
      }
    });
  }
}

// A narrow, flecked iris under a ridge of bone. Widen and recede the
// lowest rings into the cheek: the tubular eye has no exposed stalk.
function deepEye(s,side,x,y,z,r,tubular) {
  const axis = new Vector3(side,tubular ? 1.44 : .29,tubular ? .34 : .38).normalize();
  const along = new Vector3(-axis.z,0,axis.x).normalize().multiplyScalar(side);
  const down = new Vector3().crossVectors(axis,along).multiplyScalar(side);
  const n = s.ultra ? 36 : s.fine ? 20 : 12;
  const outer = tubular ? 0x526c7c : 0x3e5266, iris = tubular ? 0xb7996c : 0x769c96;
  const rings = [
    [1.47,-1.69,outer],[1.49,-.74,outer],[1.27,-.12,0x283847],[1.16,.11,outer],
    [1.05,.12,ink],[.96,.09,0x39444b],[.89,.115,iris],[.79,.176,iris],
    [.74,.205,0x152330],[.52,.322,0x030a17],[.26,.38,0x112433],[0,.396,0x192c40]
  ];
  const point = (a,b,d)=>[
    side*x+r*(a*along.x+b*down.x+d*axis.x),
    y+r*(b*down.y+d*axis.y),
    z+r*(a*along.z+b*down.z+d*axis.z)
  ];
  s.moving(()=>{
    s.grid(rings.length-1,n,(_,u,j,i)=>{
      const [w,d,c] = rings[j], a = TAU*u, b = sin(a), k = cos(a);
      const gain = c===iris ? .76+.52*b+.32*sin(i*37) : 1-.28*b+.12*cos(a*7);
      const brow = j<4 ? .13*max(0,-b)-.16*k*k : 0;
      const p = point(w*k,w*b,d+brow);
      if (tubular && j<2) {
        // Spread the socket into the sloping forehead, from the crown
        // between the eyes right down to the infraorbital supports.
        const z0 = z+.069*k-.01, y0 = cut(axe,z0)[1]-.005-.053*(1+b);
        const x0 = flank(axe,y0,z0)-.004;
        const t = j ? .52 : 1;
        return s.add(mix(p[0],side*x0,t),mix(p[1],y0,t),mix(p[2],z0,t),
          tint(0x21394c,0x8ca6af,.4+.56*b),gain);
      }
      return s.add(...p,c,gain);
    },{end:true});
    // Crescent of reflected light on the cornea.
    s.cord(s.fine ? 6 : 3,4,t=>[...point(.04+.33*t,-.41+.13*t*t,.362-.02*t),
      .083*r*sin(PI*t)**.54,0xc3dbe3]);
  },(p,a,b,t,drive,turn,alert)=>{
    const look = r*(.063*sin(1.53*t)+.041*turn*side+.03*alert), rise = r*.052*cos(1.88*t);
    for (let i=a+15*n; i<b; i+=3) {
      p[i]+=look*along.x-rise*down.x;
      p[i+1]-=rise*down.y;
      p[i+2]+=look*along.z-rise*down.z;
    }
  });
}

// Both lips and the recessed seam form one strip. The normal follows
// the narrowing jaw and finally turns forward across the chin.
function muzzle(s,table,hatchet) {
  const z0 = hatchet ? .342 : .348, z1 = hatchet ? .479 : .484;
  const shadow = hatchet ? 0x243949 : 0x26364c;
  const lower = hatchet ? 0xacb8b2 : 0x82929d, upper = hatchet ? 0x637886 : 0x54667a;
  const section = [
    [-2.8,-.7,shadow],[-1.7,.66,lower],[-1.1,1.14,lower],[-.53,.94,shadow],
    [-.31,.59,ink],[.22,.54,0x110f1c],[.51,.88,shadow],[.95,.98,upper],[1.52,.68,upper],[2.1,-.5,shadow]
  ];
  const steps = s.ultra ? 36 : s.fine ? 20 : 10;
  const seam = t=>hatchet ? -.041+.114*t+.008*sin(PI*t) : -.041+.031*t-.01*sin(PI*t);
  const width = flank(table,seam(1),z1);
  s.moving(()=>{
    s.grid(steps*2,section.length-1,(v,u,j,i)=>{
      const side = v<.5 ? -1 : 1, t = (1-abs(2*v-1))*1.36, f = min(t,1);
      const [h,d,c] = section[i], r = (hatchet ? .009 : .01)*(.32+.68*sin(f*PI*.5));
      const a = sat((t-1)/.36)*PI*.5, y = seam(f)+r*h;
      const z = mix(z0,z1,f), edge = flank(table,y,z);
      const x = mix(edge,width*(1-.054*h*h),sat((f-.9)*10));
      const turn = .22*f+(PI*.5-.22)*a/(PI*.5);
      return s.add(side*(x*cos(a)+r*d*cos(turn)),y,z+(hatchet ? .011 : .005)*sin(a)+r*d*sin(turn),
        c,.89+.11*cos(32*v)+.1*sin(j*7));
    },{open:true});
  },(p,a,b,t,drive,turn,alert)=>{
    const gape = .0013*(1+sin(2.31*t))+.002*alert;
    for (let i=a; i<b; i+=3) {
      const w = sat((p[i+2]-z0)/(z1-z0));
      p[i+1]-=gape*w*sat((seam(w)-p[i+1])/.009);
    }
  });
}

// Give the gill cover a shaded recess, a swept outer rim and a fan of
// striae running out from the hinge. Only its free edge lifts on intake.
function operculum(s,table,side,hatchet) {
  const n = s.ultra ? 24 : s.fine ? 16 : 9, m = s.ultra ? 18 : s.fine ? 10 : 5;
  const rim = hatchet ? 0xaec6ca : 0x79899e;
  s.moving(()=>{
    s.grid(n,m,(t,u,j,i)=>{
      const q = sin(PI*t), l = q**.53;
      const y = hatchet ? -.162+.306*t : -.085+.173*t;
      const z = (hatchet ? .216+.043*t-.066*q : .304+.03*t-.066*q)+
        (hatchet ? .142 : .096)*(u-.095)*(.13+.87*l);
      const x = flank(table,y,z);
      const gain = .84+.16*cos(j*2.9)+.14*sin(73*z-15*t)+.11*cos(i*3.4);
      const c = hatchet ? tint(0x415f75,0xacc1c8,.47+.49*sin(9*t+2*u)) :
        tint(0x60798e,0x203349,t+.22*sin(11*t+u));
      const relief = i===0 ? -.004 : i===1 ? .003 : i===2 ? .012 : .011*(1-u);
      return s.add(side*(x+relief*l-.003*(1-l)-.004*u**6),y,z,i<=1 ? ink : i===2 ? rim : c,gain);
    },{open:true});
  },(p,a,b,t,drive)=>{
    const breath = (.0022+.0012*drive)*(1+sin(2.31*t+.63));
    for (let j=1; j<n; j++) {
      const lift = side*breath*sin(PI*j/n);
      for (let i=1; i<m; i++) p[a+3*(j*(m+1)+i)]+=lift*(1-i/m);
    }
  });
}

// Fine, bowed rays with a thin edge and a dark, fleshy insertion.
function membrane(s,rays,base,tip,web,bone,hem,fold=.0015) {
  const rows = s.ultra ? 8 : s.fine ? 5 : 3;
  s.grid(rows,rays*2,(t,u,j,i)=>{
    const p = base(u), q = tip(u), vane = i%2;
    const v = t*(1-(.013+.018*u)*vane*t), bend = sin(PI*v);
    const c = j===rows ? hem : vane ? web : bone;
    return s.add(mix(p[0],q[0],v)+fold*((.5-vane)*v+.6*bend*sin(u*7)),
      mix(p[1],q[1],v)+.004*bend*cos(3*u),mix(p[2],q[2],v)+.009*bend,c,
      .46+.51*t+.1*cos(17*u+3*v)+.1*cos(39*u-4*t));
  },{open:true});
}

// Argyropelecus. The pinched caudal handle meets an almost vertical
// keel. Silver guanine panels are broken up by dark dorsal saddles.
const axe = [
  [-.363,.007,.007,0],[-.34,-.021,.042,.015],[-.29,-.028,.054,.019],
  [-.24,-.035,.065,.024],[-.19,-.062,.081,.029],[-.14,-.085,.096,.035],
  [-.093,-.096,.12,.041],[-.059,-.114,.142,.045],[-.037,-.197,.157,.048],
  [-.018,-.24,.171,.053],[.03,-.255,.192,.059],[.086,-.257,.214,.065],
  [.146,-.253,.223,.071],[.21,-.237,.21,.077],[.275,-.205,.191,.083],
  [.325,-.165,.178,.084],[.37,-.117,.157,.078],[.407,-.071,.127,.065],
  [.445,-.009,.11,.05],[.479,.043,.095,.029],[.491,.073,.073,0]
];
const silver = 0xc1d2d4, steel = 0x546f7e, petrol = 0x1c3546;

// Downward-facing photophores in a dark ventral comb. The lips wrap
// around the keel rather than floating on the steeply sloping scales.
function reflector(s,side,z,r) {
  const steps = s.ultra ? 4 : s.fine ? 3 : 2;
  const [bottom] = cut(axe,z), y = bottom+r*1.66;
  s.grid(steps,s.ultra ? 11 : s.fine ? 8 : 5,(v,u,j)=>{
    const a = u*TAU, w = 1-v*v, pz = z+r*w*.98*cos(a);
    const py = y+r*w*1.45*sin(a)+.77*(cut(axe,pz)[0]-bottom);
    const x = flank(axe,py,pz)+r*(.17+.54*v);
    const c = j===0 ? petrol : v<.55 ? 0x32565d : v<1 ? 0x41aeb1 : 0x8ad8ca;
    return s.add(side*x,py,pz,c,1,.57*v*v);
  },{end:true});
}

function hatchet(s) {
  const {fine,ultra} = s;
  s.body(axe,ultra ? 48 : fine ? 32 : 18,ultra ? 4 : fine ? 3 : 1,(x,y,z,h,j,i)=>{
    const k = 59*z-3*h+.58*sin(9*h);
    const band = .47+.36*cos(k)+.14*sin(1.4*k+11*h);
    const satin = tint(0x4d7187,0xc1cfd1,.53+.27*sin(8*h+4*z)+.28*band);
    const c = tint(satin,petrol,(h-.39+.31*band)*2.15);
    const glint = .11*sin(i*7+j*1.89)+.16*cos(k*2.2+8*h)+.14*cos(9*k+h*36);
    return s.add(x*(1+.045*glint),y,z,h<-.86 ? petrol : c,.78+glint);
  });

  for (const d of [-1,1]) {
    membrane(s,fine ? 12 : 6,u=>[0,.009+d*(.0005+.018*u),-.335+.009*u],
      u=>[0,.009+d*(.0005+.143*u),-.405-.095*sin(1.56*u)**1.38],
      0x395765,0x8dabb0,0x87a3ac);
  }
  membrane(s,fine ? 16 : 8,u=>[0,cut(axe,-.072-.176*u)[0]+.009,-.072-.176*u],
    u=>[0,-.151+.098*u-.021*sin(PI*u)+.015*sin(TAU*u),-.102-.203*u],
    steel,0x8ca5af,0x7ca3b2);
  membrane(s,fine ? 13 : 7,u=>[0,cut(axe,.085-.19*u)[1]-.012,.085-.19*u],
    u=>[0,.289-.151*u+.043*sin(PI*u)**.63+.019*sin(TAU*u),.047-.229*u],
    petrol,0x78949c,silver);
  muzzle(s,axe,true);
  for (const side of [-1,1]) {
    // The anterior blade is a swept bony crest, not a second sail.
    s.grid(fine ? 6 : 3,fine ? 10 : 6,(v,u)=>{
      const y = mix(.185+.019*u,.282-.071*u+.025*cos(PI*u),v);
      return s.add(side*(.026*(1-v)+.003*sin(PI*u)),y,.087+.088*u-.05*v+.022*sin(PI*u)*v,
        u>.8 ? silver : u<.3 ? petrol : steel);
    },{open:true});
    s.cord(fine ? 9 : 5,5,t=>[side*.014*(1-t),.206+.099*t,.129-.089*t-.013*sin(PI*t),
      .011*(1-t),t>.52 ? silver : petrol]);
    deepEye(s,side,.051,.147,.349,.033,true);
    operculum(s,axe,side,true);
    s.cord(7,5,t=>[side*(.045+.026*t),-.14-.133*t,.256-.138*t*t,.009*(1-t),silver]);
    // Infraorbital supports descending from the brow to the upper lip.
    for (let k=0; k<(fine ? 5 : 2); k++) {
      s.cord(fine ? 11 : 6,4,t=>{
        const y = -.096+.031*k+(.189-.021*k)*t, z = .29+.026*k-.021*sin(PI*t)-.006*t;
        return [side*flank(axe,y,z),y,z,.0031*sin(PI*t)**.67,k%2 ? 0x5d8093 : 0x8ca6af];
      });
    }
    if (fine) {
      // Paired nares ahead of the orbit, then the pores along the jaw.
      for (let i=0; i<7; i++) {
        const z = i<2 ? .422+.016*i : .324+.024*(i-2);
        const y = i<2 ? .089-.009*i : -.083+.026*(i-2);
        const x = flank(axe,y,z);
        s.cord(2,6,t=>[side*(x+.004*t),y,z,t===1 ? 0 : (i<2 ? .0048 : .0029)*(1-.53*t),
          t ? ink : steel]);
      }
      // Slender reflective lamellae break up the mirrored belly.
      const panels = ultra ? 19 : 12;
      for (let i=0; i<panels; i++) {
        const mid = .136-.396*i/panels;
        s.grid(ultra ? 15 : 9,3,(t,u,j,k)=>{
          const z = mid+.013*sin(5*t)-.007*t+.017*u;
          const [lo,hi] = cut(axe,z), y = mix(lo,hi,.15+.59*t+.047*cos(i*7)*t);
          const x = flank(axe,y,z)+sin(PI*t)*.0018*sin(PI*u)-.001;
          const c = tint(i%2 ? 0x4d7182 : 0x74919b,silver,k===1 ? .77 : .03);
          return s.add(side*x,y,z,c,.76+.23*sin(11*t+3*i)+.17*cos(j*7.6+i));
        },{open:true});
      }
    }
    for (const [start,step,count,r] of [[.355,-.029,5,.01],[.198,-.031,8,.012],[-.094,-.032,7,.009]]) {
      for (let j=0; j<count; j++) reflector(s,side,start+j*step,r);
    }
    for (let j=0; j<5; j++) {
      const z = .122-.041*j;
      lamp(s,axe,side,-.048+.011*j,z,.006,.008,0x479cae,.31);
    }
    s.moving(()=>membrane(s,fine ? 12 : 6,u=>[side*.063,-.058+.052*u,.155-.012*u],
      u=>[side*(.101+.077*sin(PI*u)**.75),-.092+.129*u,.061-.114*sin(PI*u)**.76-.035*u],
      0x46606e,0x8da9b1,0xb0c8ce),stroke(side,.063,-.032,.15,0,7.6,.38));
    s.moving(()=>membrane(s,fine ? 7 : 3,u=>[side*.011,-.217,-.023+.023*u],
      u=>[side*(.047+.019*u),-.247-.054*u-.016*sin(PI*u),-.124+.069*u],
      steel,0x769cab,silver),stroke(side,.011,-.217,-.017,1.4,5.8,.32));
  }
}

// Latimeria. The narrow middle lobe continues the notochord. Leave
// plenty of depth behind the second dorsal and widen the bony snout.
const fossil = [
  [-.493,.005,.005,0],[-.47,-.008,.017,.009],[-.429,-.015,.024,.015],
  [-.392,-.029,.037,.025],[-.357,-.041,.053,.037],[-.317,-.054,.069,.045],
  [-.273,-.06,.076,.049],[-.228,-.062,.078,.051],[-.185,-.072,.089,.055],
  [-.142,-.081,.099,.059],[-.097,-.099,.11,.066],[-.048,-.112,.122,.073],
  [.004,-.12,.129,.078],[.058,-.124,.132,.081],[.112,-.126,.133,.085],
  [.164,-.124,.13,.089],[.21,-.121,.127,.091],[.263,-.115,.118,.094],
  [.307,-.109,.111,.094],[.346,-.099,.105,.09],[.381,-.092,.096,.083],
  [.413,-.083,.085,.074],[.443,-.078,.073,.067],[.468,-.07,.059,.059],
  [.484,-.059,.042,.045],[.49,-.043,.022,.031],[.4938,-.01,-.01,0]
];
const indigo = 0x18293f, cobalt = 0x375679, slate = 0x66829a, chalk = 0xd0d5c9;

// Each scale ends in a raised, scalloped crescent. Alternate rows
// offset by half a scale, keeping the trunk a single contiguous skin.
function squamation(s) {
  const {fine,ultra} = s;
  const sides = ultra ? 48 : fine ? 28 : 18, div = fine ? 3 : 1;
  s.body(fossil,sides,div,(x,y,z,h,j,i)=>{
    const edge = (j+2*(i%2))%4;
    const relief = sat((.29-z)*32)*sat((z+.48)*13);
    const ridge = (edge===0 ? -1 : edge===1 ? 1 : .14)*relief;
    const grain = sin(81*i+31*j)+sin(17*j+3*i);
    const c = tint(0x839198,cobalt,1+h*1.32);
    const shade = .84+.25*ridge+.099*grain+.13*sin(62*z+5*h)+.16*cos(29*z+14*h);
    const gain = 1+.015*ridge;
    return s.add(x*gain,y*gain,z-.0024*ridge,tint(c,indigo,.18+.78*h),shade);
  });
}

// Broken, asymmetrical constellations. Project the pale flecks onto
// the curvature of the fish so they wrap the back and the belly.
function flecks(s,side) {
  const count = s.ultra ? 112 : s.fine ? 68 : 28;
  for (let k=0; k<count; k++) {
    const z = -.379+.703*((k*19)%count)/count;
    const [lo,hi] = cut(fossil,z), y = mix(lo,hi,.52+.337*sin(k*8.24+side*.83)+.03*cos(17*k));
    const r = (.0095+.0042*cos(k*6.73))*(z<-.25 ? .75 : 1)*(s.fine ? 1 : 1.26);
    s.grid(1,s.ultra ? 11 : s.fine ? 9 : 7,(v,u)=>{
      const a = TAU*u+4.72*k, w = r*(1-v)*(1+.116*cos(3*a+k)+.079*sin(4*a+k*4.7));
      const py = y+w*sin(a), pz = z+w*(1.27*cos(a)-.3*sin(a));
      // Fade the perimeter into the local countershading instead of
      // outlining each island of pale scales with a hard white edge.
      const edge = tint(0x6c8291,indigo,(py-lo)/(hi-lo)+.14*sin(3*a+k));
      return s.add(side*(flank(fossil,py,pz)+.0014+.0008*v),py,pz,
        v ? chalk : edge,.87+.19*sin(a+k));
    },{end:true});
    if (s.ultra && k%2) {
      const py = y+.009*sin(k), pz = z+.015;
      s.grid(1,5,(v,u)=>{
        const h = py+.0034*(1-v)*sin(TAU*u), b = pz+.005*(1-v)*cos(TAU*u);
        return s.add(side*(flank(fossil,h,b)+.0016+.0006*v),h,b,v ? 0xb6c4bd : 0x536980);
      },{end:true});
    }
  }
}

// Six paddles: rounded muscular lobes pinch at the shoulder then
// broaden into short hands. The web lags the bone on each reversal.
function lobe(s,side,x,y,z,dx,dy,dz,r,phase) {
  const point = (v,u,h)=>[side ? side*(x+v*dx+.34*u+h) : h,
    y+v*dy+(side ? u : 0)+.009*sin(PI*v),z+v*dz+(side ? h*.61-.18*u : u)];
  s.moving(()=>{
    s.grid(s.ultra ? 11 : s.fine ? 8 : 4,s.ultra ? 16 : s.fine ? 12 : 7,(v,u,j,i)=>{
      const w = r*(.64+.39*sin(PI*v))*sqrt(1-v**5), a = TAU*u;
      const c = (i*7+j*11)%23===3 ? 0x71899b : tint(indigo,cobalt,v+.25*sin(4*a));
      return s.add(...point(v,w*cos(a),w*.58*sin(a)),c,.96+.2*cos(a*6+2*v));
    },{end:true});
    membrane(s,s.ultra ? 16 : s.fine ? 12 : 7,u=>point(.74,(2*u-1)*r*.76,0),
      u=>point(1.07+.81*sin(PI*u)**.68+.16*u,r*((2*u-1)*1.45-.18),.006*sin(PI*u)),
      0x23374d,0x698196,0xa7ae9e,.0025);
  },(p,a,b,t,drive,turn,alert)=>{
    const beat = 2.17*t+phase, c = cos(beat), d = sin(beat);
    const reach = .58+.39*drive+.13*alert;
    const swing = (.39*d*reach+.16*turn*side), roll = .52*reach*c;
    const cs = cos(swing), sn = sin(swing), cr = cos(roll), sr = sin(roll);
    for (let i=a; i<b; i+=3) {
      const h = p[i+1]-y, k = p[i+2]-z;
      if (side) {
        const w = side*p[i]-x, f = sat((-k-.045)*9), push = w*cs-k*sn;
        p[i] = side*(x+push*cr-h*sr-.029*c*f*f);
        p[i+1] = y+h*cr+push*sr+.021*d*f*f;
        p[i+2] = z+k*cs+w*sn;
      } else p[i]+=h*(.28*d+.16*turn+.18*c*sat(-k*11));
    }
  });
}

function coelacanth(s) {
  const {fine,ultra} = s;
  squamation(s);
  muzzle(s,fossil,false);
  for (const side of [-1,1]) {
    flecks(s,side);
    operculum(s,fossil,side,false);
    deepEye(s,side,.074,.041,.404,.021,false);
    // Tubular nostrils and mandibular sensory pores.
    for (const z of [.449,.47]) {
      const y = z>.46 ? .017 : .03, x = flank(fossil,y,z);
      s.cord(fine ? 4 : 2,fine ? 7 : 5,t=>[side*(x+.006*t),y+.003*t,z+.005*t,
        t===1 ? 0 : .0054-.001*t,t<.6 ? slate : ink]);
    }
    if (fine) {
      for (let j=0; j<6; j++) {
        const y = -.073+.003*j, z = .374+.018*j;
        s.cord(2,6,t=>[side*(flank(fossil,y,z)+.003*t),y,z,
          t===1 ? 0 : .0038-.002*t,t ? indigo : slate]);
      }
      for (let j=0; j<(ultra ? 7 : 4); j++) s.cord(9,4,t=>{
        const y = .003+(.037-.01*j)*t+.011*sin(PI*t)-.005*j, z = .414-.095*t-.003*j;
        return [side*flank(fossil,y,z),y,z,.0025*sin(PI*t),j%2 ? cobalt : 0x506878];
      });
    }
    const phase = side>0 ? PI : 0;
    lobe(s,side,.076,-.051,.232,.058,-.041,-.082,.036,phase);
    lobe(s,side,.033,-.097,-.047,.036,-.033,-.06,.027,phase+PI);
  }
  lobe(s,0,0,.077,-.129,0,.054,-.048,.035,0);
  lobe(s,0,0,-.061,-.143,0,-.05,-.047,.035,PI);
  // Three caudal lobes. The small axial tuft projects well beyond the
  // long, trailing rays of the larger dorsal and ventral fans.
  for (const d of [-1,1]) {
    membrane(s,fine ? 17 : 9,u=>[0,.005+d*(.009+.034*u),-.449+.176*u],
      u=>[0,.005+d*(.027+.096*sin(PI*.815*u)**.8),-.468+.177*u**2.6-.009*sin(PI*u)],
      indigo,0x59758a,0x8699a2,.0028);
    membrane(s,fine ? 7 : 4,u=>[0,.005+d*.003,-.484+.055*u],
      u=>[0,.005+d*(.0004+.026*u),-.5+.026*u*u],indigo,slate,0x9ba9a9);
  }
  // Tall, independently supported rays of the first dorsal.
  const sail = (u,t)=>[.004*t*sin(5*u),.109+t*(.12+.035*sin(PI*u)-.085*u**3),
    .16-.108*u-t*(.055+.09*u)+.011*sin(PI*t)];
  s.grid(fine ? 6 : 3,16,(v,u,j,i)=>{
    const [x,y,z] = sail(u,v);
    return s.add(x-.002*v*(i%2),y,z,i%2 ? indigo : cobalt,.55+.45*v);
  },{open:true});
  for (let k=0; k<=8; k++)
    s.cord(fine ? 6 : 3,fine ? 5 : 3,t=>[...sail(k/8,t),.0046*(1-t*t),t>.82 ? 0x9caeaf : slate]);
}

// Adult female black dragonfish. No pectoral fins; the dorsal begins
// just behind the pelvic pair and extends almost to the caudal fork.
const dragon = [
  [-.421,0,0,0],[-.404,-.011,.013,.009],[-.361,-.016,.017,.011],
  [-.318,-.021,.021,.014],[-.275,-.024,.024,.016],[-.232,-.026,.027,.018],
  [-.189,-.03,.029,.021],[-.146,-.033,.031,.023],[-.103,-.035,.033,.025],
  [-.06,-.038,.035,.027],[-.017,-.04,.036,.029],[.026,-.042,.038,.03],
  [.069,-.043,.04,.031],[.112,-.044,.042,.032],[.155,-.043,.044,.033],
  [.198,-.042,.044,.034],[.241,-.044,.045,.036],[.284,-.046,.048,.039],
  [.324,-.047,.052,.042],[.35,-.041,.057,.044],[.376,-.017,.061,.044],
  [.4,.003,.062,.042],[.426,.013,.06,.038],[.448,.018,.051,.031],
  [.471,.019,.041,.024],[.487,.016,.032,.015],[.497,.022,.022,0]
];
const soot = 0x15162a, pitch = 0x10101c, plum = 0x503248, pewter = 0x565069;
function dragonfish(s) {
  const fine = s.fine;
  s.body(dragon,fine ? 20 : 12,fine ? 2 : 1,(x,y,z,h,j,i)=>{
    const sheen = .14*sin(5*h-j*1.83)+.1*cos(i*3.4+j*.57);
    return s.add(x,y,z,tint(pitch,0x434460,.18+.22*h+.2*cos(9*h+2*z)+sheen));
  });
  for (const d of [-1,1]) {
    const start = d>0 ? .064 : -.161;
    fan(s,fine ? d>0 ? 34 : 21 : d>0 ? 17 : 10,u=>{
      const z = mix(start,-.368,u);
      return [0,cut(dragon,z)[d>0?1:0]-d*.004,z];
    },u=>{
      const z = mix(start,-.368,u), ray = .013+(.029-.021*u)*sin(PI*u)**.36+.004*cos(8*u);
      return [.003*sin(10*u),cut(dragon,z)[d>0?1:0]+d*ray,z-.047+.019*u];
    },pitch,0x58455e,0x786079);
    fan(s,fine ? 9 : 5,u=>[0,d*(.0001+.011*u),-.403+.011*u],
      u=>[0,d*(.0001+.071*u),-.46-.04*sin(.75*PI*u)],soot,pewter,0x856078);
  }

  function jaw(side,u,lower) {
    const z = .352+(lower ? .137 : .144)*u;
    const w = lower ? .039*(1-.51*u-.43*u**5) : .036*(1-.26*u-.65*u**4);
    const y = lower ? -.024-.032*u+.018*u**4 : -.021+.062*u-.021*u*u;
    return [side*w,y,z];
  }
  function teeth(lower) {
    for (const side of [-1,1]) {
      s.cord(fine ? 18 : 10,fine ? 8 : 5,t=>[...jaw(side,t,lower),.006+.002*t,plum]);
      const count = fine ? 14 : 9;
      for (let k=0; k<count; k++) {
        const u = .155+.784*(k+(lower ? .42 : 0))/(count-1), [x,y,z] = jaw(side,u,lower);
        const fang = k===count-2 || k===count-5 || k===count-9;
        const h = (lower ? 1 : -1)*(.009+.017*u+(fang ? .028*u : .005*sin(k*3.5)));
        const r = fang ? .0044 : .0027;
        s.cord(fine ? 4 : 3,fine ? 5 : 3,t=>[x-side*t*t*.005,
          y+h*t,z+.003*t-(fang ? .023 : .009)*t*t,r*(1-t**1.2),
          t<.22 ? 0x9d777d : t>.8 ? ice : 0xcad4c9]);
      }
    }
  }
  teeth(false);
  s.grid(fine ? 15 : 8,fine ? 8 : 4,(t,u)=>{
    const [w,y,z] = jaw(1,t,false);
    return s.add(w*(2*u-1),y+.005*sin(PI*u),z,0x49293a);
  },{open:true});
  for (const side of [-1,1]) {
    eye(s,side,.039,.037,.41,.018,pewter,0xa98963);
    // Suborbital and postorbital organs are distinct from the eye.
    lamp(s,dragon,side,.012,.399,.005,.013,0xff3528,.81);
    lamp(s,dragon,side,.026,.377,.006,.009,cyan,.53);
    s.cord(fine ? 12 : 6,5,t=>{
      const y = -.035+.076*t, z = .348-.029*sin(PI*t);
      return [side*flank(dragon,y,z),y,z,.0038*sin(PI*t)**.45,t>.8 ? pewter : plum];
    });
    for (let j=0; j<(fine ? 33 : 24); j++) {
      const z = .308-j*(fine ? .0205 : .028), [lo,hi] = cut(dragon,z);
      const r = .0052-.002*j/36;
      lamp(s,dragon,side,mix(lo,hi,.285),z,r,.92*r,j%4 ? cyan : 0x93ffcf,.73);
      if (fine || j%3===0) lamp(s,dragon,side,mix(lo,hi,.595),z-.009,.67*r,.74*r,cyan,.47);
    }
    s.moving(()=>fan(s,fine ? 7 : 4,u=>[side*.015,-.032,.119-.035*u],
      u=>[side*(.052+.017*sin(PI*u)),-.089+.047*u,.045-.064*u],
      pitch,pewter,0x875e74),stroke(side,.015,-.032,.1,1,4.6,.56));
  }

  s.moving(()=>{
    teeth(true);
    // The throat floor and both branches of the mandible move together.
    s.grid(fine ? 17 : 9,fine ? 18 : 10,(t,u)=>{
      const [w,y,z] = jaw(1,t,true), a = TAU*u;
      return s.add((w+.004)*cos(a),y-.008+(.013-.005*t)*sin(a),z,
        sin(a)>.4 ? 0x632e46 : soot,.86+.14*cos(7*a));
    });
    s.moving(()=>{
      const line = u=>[.009*sin(6*u),-.054-.204*u,.468-.082*u+.024*sin(TAU*u)];
      s.cord(fine ? 32 : 17,fine ? 6 : 4,t=>[...line(t),.0034-.0015*t,t<.86 ? pewter : 0x81acb6]);
      const [x,y,z] = line(1);
      s.cord(9,fine ? 10 : 6,t=>[x,y-.031*t,z+.006*t,
        t===1 ? 0 : .002+.007*sin(PI*t),t<.4 ? cyan : ice,.79]);
      for (const d of [-1,1]) s.cord(fine ? 10 : 6,4,t=>[x+d*.014*t,y-.02-.024*t,
        z+.006+d*.019*sin(t*2.43),.0019*(1-t*t),cyan,.57]);
    },(p,a,b,t,drive,turn)=>{
      for (let i=a; i<b; i+=3) {
        const lag = max(0,-p[i+1]-.057), w = 2.86*t-19*lag;
        p[i]+=lag*(.146*sin(w)+.17*turn);
        p[i+2]+=lag*(.16*cos(w)-.18*drive);
      }
    });
  },(p,a,b,t,drive,turn,alert,battle)=>{
    const angle = nipGape(battle,.096+.068*sin(2.11*t)-.29*alert,-.44,.30,.15);
    const c = cos(angle), k = sin(angle);
    for (let i=a; i<b; i+=3) {
      const y = p[i+1]+.025, z = p[i+2]-.352;
      p[i+1] = -.025+c*y+k*z;
      p[i+2] = .352+c*z-k*y;
    }
  });
}

// Integrate heading rather than offsetting each section sideways. The
// eel can carry more than one full wave without stretching its filament.
function backbone(root,rate,cycles,amplitude) {
  const n = 64, ds = (root+.51)/n;
  const x = new Float32Array(n+1), z = new Float32Array(n+1);
  const c = new Float32Array(n+1), k = new Float32Array(n+1);
  z[0] = root;
  c[0] = 1;
  return (p,t,drive,turn,alert)=>{
    const power = amplitude*(.44+.55*drive+.17*alert);
    for (let j=1; j<=n; j++) {
      const u = j/n, a = u*(power*sin(rate*t-TAU*cycles*u)+.72*turn);
      c[j] = cos(a);
      k[j] = sin(a);
      x[j] = x[j-1]-.5*ds*(k[j]+k[j-1]);
      z[j] = z[j-1]-.5*ds*(c[j]+c[j-1]);
    }
    for (let i=0; i<p.length; i+=3) {
      if (p[i+2]>=root) continue;
      const u = (root-p[i+2])/ds, j = min(n-1,Math.floor(u)), f = u-j, w = p[i];
      p[i] = mix(x[j],x[j+1],f)+w*mix(c[j],c[j+1],f);
      p[i+2] = mix(z[j],z[j+1],f)-w*mix(k[j],k[j+1],f);
    }
  };
}

// Rebuild area-weighted normals for deformed organs and membranes using
// the shared index; keep the animation path allocation-free.
function relight(p,n,faces) {
  n.fill(0);
  for (let i=0; i<faces.length; i+=3) {
    const a = 3*faces[i], b = 3*faces[i+1], c = 3*faces[i+2];
    const dx = p[b]-p[a], dy = p[b+1]-p[a+1], dz = p[b+2]-p[a+2];
    const ex = p[c]-p[a], ey = p[c+1]-p[a+1], ez = p[c+2]-p[a+2];
    const x = dy*ez-dz*ey, y = dz*ex-dx*ez, z = dx*ey-dy*ex;
    n[a]+=x; n[a+1]+=y; n[a+2]+=z;
    n[b]+=x; n[b+1]+=y; n[b+2]+=z;
    n[c]+=x; n[c+1]+=y; n[c+2]+=z;
  }
  for (let i=0; i<n.length; i+=3) {
    const x = n[i], y = n[i+1], z = n[i+2], inv = 1/sqrt(x*x+y*y+z*z);
    n[i] = x*inv; n[i+1] = y*inv; n[i+2] = z*inv;
  }
}

function finish(s,curve) {
  const geometry = new BufferGeometry(), motions = s.motions;
  const rest = new Float32Array(s.p), base = new Float32Array(s.g);
  const position = new BufferAttribute(rest.slice(),3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(new Float32Array(rest.length),3).setUsage(DynamicDrawUsage);
  const glow = new BufferAttribute(base.slice(),1);
  const lights = [];
  for (let i=0; i<base.length; i++) if (base[i]) lights.push(i);
  if (lights.length) glow.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('normal',normal);
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(s.c),3));
  geometry.setAttribute('glow',glow);
  geometry.setIndex(s.faces);
  geometry.computeVertexNormals();
  geometry.boundingSphere = new Sphere(new Vector3(),.68);

  function animate(t,effort=0,bend=0,alert=0,clock,battle) {
    const p = position.array;
    p.set(rest);
    for (let j=0; j<motions.length; j++) {
      const {first,end,move} = motions[j];
      move(p,first,end,t,effort,bend,alert,battle);
    }
    curve(p,t,effort,bend,alert);
    relight(p,normal.array,geometry.index.array);
    position.needsUpdate = normal.needsUpdate = true;
    if (lights.length) {
      for (let j=0; j<lights.length; j++) {
        const i = lights[j];
        glow.array[i] = base[i]*(.72+.13*sin(2.57*t+12*rest[3*i+2])+.15*alert);
      }
      glow.needsUpdate = true;
    }
  }
  return {geometry,animate};
}

/** One indexed swimmer per call. +Z forward, +Y up, one unit nose to tail. */
export function midnightAnimal(id,lite=false,ultra=false) {
  const s = new Skin(lite,ultra);
  switch (id) {
    case 'gulper': gulper(s); return finish(s,backbone(.222,4.65,1.32,1.09));
    case 'hatchet': hatchet(s); return finish(s,backbone(.056,8.93,.62,.58));
    case 'coelacanth': coelacanth(s); return finish(s,backbone(.124,2.48,.53,.49));
    case 'dragonfish': dragonfish(s); return finish(s,backbone(.259,4.46,.95,.84));
    default: throw new RangeError('Unknown midnight animal: '+id);
  }
}
