// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { stream } from './ocean-habitat.js';

const { sin, cos, PI } = Math, tau = 2*PI;
const v = (x,y,z)=>new Vector3(x,y,z), rgb = hex=>new Color(hex);
const path = (n,at)=>Array.from({length:n+1},(_,i)=>at(i/n));
const radial = (a,r,y)=>v(r*cos(a),y,r*sin(a));

// Keep one batch per species. All surfaces meeting at a joint use the same
// bend field, even on the little buds, so the current can't pull them apart.
class Garden {
  position=[]; color=[]; shape=[]; faces=[];
  constructor(flex){ this.flex=flex; }

  vertex(p,c,glow=0){
    this.color.push(c.r,c.g,c.b);
    this.shape.push(this.flex*Math.max(0,p.y),glow);
    return this.position.push(p.x,p.y,p.z)/3-1;
  }
  // Lathe with arbitrary sections, including single-vertex poles. Reverse
  // the profile down into a mouth to get a continuous, properly lit lining.
  loft(n,profile,point){
    let last;
    for(const section of profile){
      const count=section[1]===0?1:n;
      const row=Array.from({length:count},(_,i)=>point(section,tau*i/n,i));
      if(last)for(let i=0;i<n;i++){
        const j=(i+1)%n;
        if(last.length>1)this.faces.push(last[i],row[i]??row[0],last[j]);
        if(row.length>1)this.faces.push(last[j]??last[0],row[i],row[j]);
      }
      last=row;
    }
  }
  spine(points,n,radius,paint,light=0){
    let x;
    const sections=points.map((p,i)=>{
      const t=i/(points.length-1);
      const d=p.y<0?v(0,1,0):(points[i+1]||p).clone().sub(points[i-1]||p).normalize();
      x??=Math.abs(d.z)>.8?v(1,0,0):v(0,0,1);
      x=x.clone().addScaledVector(d,-x.dot(d)).normalize();
      return [p,radius(t),x,x.clone().cross(d),paint(t,i),light*t];
    });
    this.loft(n,sections,([p,r,x,z,c,g],a)=>
      this.vertex(p.clone().addScaledVector(x,r*cos(a)).addScaledVector(z,r*sin(a)),c,g));
    // At low detail the smooth source curve can bow well outside the
    // actual mesh. Graft new shoots onto its drawn segments, not the curve.
    return t=>{
      const u=t*(points.length-1), j=Math.min(Math.floor(u),points.length-2);
      return points[j].clone().lerp(points[j+1],u-j);
    };
  }
  pearl(p,r,n,c,light){
    const profile=n===4?[[0,1]]:[[-.71,.71],[0,1],[.71,.71]];
    this.loft(n,[[-1,0],...profile,[1,0]],([h,w],a)=>
      this.vertex(radial(a,w*r,h*r).add(p),c.clone().lerp(rgb(0xfffbe6),.38*(1+h)),light*(.77+.23*h)));
  }
  geometry(){
    const g=new BufferGeometry();
    for(const key of ['position','color','shape'])
      g.setAttribute(key,new Float32BufferAttribute(this[key],key==='shape'?2:3));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

function harp(lite){
  const m=new Garden(.24), ivory=rgb(0xffefd9), rose=rgb(0xf79589);
  const root=v(0,.105,0);
  m.spine(path(5,t=>v(.017*sin(PI*t),-.035+.14*t,0)),7,t=>.042+.052*(1-t)**3,
    t=>rgb(0x774544).lerp(ivory,t*.63));
  // Horizontal stolons carry grades of fine, individually beaded filaments.
  // A side view through one "harp" still shows the vanes behind it.
  for(const [a,length,rise,n] of [[.13,.69,.8,11],[3.28,.65,.69,10],[1.99,.48,.42,7],[4.95,.52,.59,8]]){
    const count=lite?Math.ceil(n*.68):n;
    const rail=t=>root.clone().add(radial(a+.19*sin(3*t),length*t,.103*t*t-.028*sin(PI*t)));
    m.spine(path(count,rail),lite?3:6,t=>.012+.024*(1-t),t=>rgb(0xbf7963).lerp(ivory,.33+.67*t),.08);
    for(let i=1;i<=count;i++){
      const u=i/count, p=rail(u), h=rise*(.29+.71*u**1.36)*(.97+.065*sin(i*4+a));
      const at=t=>p.clone().add(radial(a,.044*t*t+.012*sin(u*8+4*t)*t,h*t))
        .addScaledVector(v(.07,0,.036),h*t*t);
      const stalk=m.spine(path(lite?2:5,at),lite?3:4,t=>(lite?.011:.0075)*(.74+.86*(1-t)**4),
        t=>rgb(0xe5b28e).lerp(ivory,Math.sqrt(t)),.19);
      m.pearl(at(1),(.018+.012*u)*(lite?1.21:1),lite?4:7,rose,.51);
      if(lite)continue;
      if(i%3===1)m.pearl(at(.58),.016,5,rgb(0xffbd8e),.15);
      // Paired ranks of short, upward-facing hooks catch the light.
      for(let j=0;j<4;j++){
        const f=.19+.148*j, hook=stalk(f);
        const end=at(f+.092).add(radial(a+(j%2?1.4:-1.4),.036,0));
        m.spine([hook,end],3,t=>.0048*(1-t),()=>ivory,.11);
      }
    }
  }
  return m.geometry();
}

function vase(lite){
  const m=new Garden(.046);
  // [height, radius, sRGB, light] — a gathered foot, belly, pinched neck,
  // ruffled lip and a shaded cavity. Decimate the same profile at distance.
  const profile=[
    [-.04,.41,0x63203b],[.08,.4,0x9c213d],[.19,.52,0xce3744],[.32,.74,0xeb4a37],
    [.49,.88,0xf85e31],[.61,.84,0xf77039],[.73,.77,0xff7437],[.86,.84,0xff893a],
    [.94,.97,0xff8c41],[.984,1.02,0xffac56,.07],[1,1,0xffe7a4,.27],
    [.995,.91,0xffcd65,.13],[.95,.84,0xd3412b],[.84,.69,0x85102f],[.63,.56,0x440d29],[.39,0,0x210922]
  ];
  const rows=lite?[0,2,4,6,8,10,11,13,15].map(i=>profile[i]):profile;
  for(const [x,z,h,w,lean,pink,n] of [
    [-.025,-.068,.93,.253,.07,0,44],[-.21,.056,.67,.187,-.201,.84,40],
    [.196,.035,.56,.175,.209,.34,36],[.004,.167,.39,.139,-.058,.99,32]
  ]){
    const phase=h*17;
    m.loft(lite?n/2-4:n,rows,([t,r,hex,glow],a)=>{
      const b=a+.32*t+.16*sin(4*t+phase);
      const rib=sin(8*a+phase+.8*sin(3*a))+.47*cos(14*a-2*t);
      const roll=.083*sin(3*b+phase)+.061*cos(5*b-.41);
      const width=w*r*(1+roll+(.067+.04*t)*rib+.088*sin(2*b-2*t));
      const y=h*(t+t**3*r*(.61*roll+.017*rib+.044*cos(b+phase)));
      const p=radial(b,width,y);
      p.x+=x+lean*t+.037*sin(5*t);
      p.z=p.z*.9+z+(z+.048)*.8*t*t;
      const c=rgb(hex);
      c.b+=.46*pink*c.g;
      c.g*=1-.51*pink;
      c.r*=1-.03*pink;
      return m.vertex(p,c.multiplyScalar(.78+.146*rib),glow);
    });
  }
  return m.geometry();
}

function lily(lite){
  const m=new Garden(.67), ruby=rgb(0x912145), honey=rgb(0xffb936), lemon=rgb(0xfff89c);
  const stalk=t=>v(-.066*sin(4.3*t),.424*t-.027,.069*sin(3*t));
  m.spine(path(lite?7:23,stalk),lite?5:7,t=>.021+.028*(1-t)**8+.041*t**11,
    (t,i)=>ruby.clone().lerp(honey,(i%2?.49:.11)+.31*t),.06);
  if(!lite)for(let i=0;i<10;i++){
    const a=2.4*i;
    m.spine(path(5,t=>stalk(.16+.074*(i%3)).add(radial(a+.7*t,.137*t,-.14*t*t))),
      4,t=>.014*(1-t),t=>ruby.clone().lerp(honey,t*.51));
  }

  // The two arm whorls open to different angles. Their pinnules fan out
  // from the sides of each rachis, curling together towards the growing end.
  const center=stalk(1);
  m.pearl(center,.052,lite?4:7,ruby,.035);
  for(let i=0;i<10;i++){
    const a=tau*i/10, low=i%2, bend=low?2.22+.43*sin(i):1.19+.35*cos(5*i);
    const reach=low?.69:.73+.068*sin(2*i);
    const at=t=>{
      const b=t*bend, start=low?.274:.08;
      return radial(a+.36*t+.14*sin(i)*t*t,reach*(cos(start)-cos(start+b))/bend,
        reach*(sin(start+b)-sin(start))/bend).add(center);
    };
    const arm=m.spine(path(lite?7:21,at),lite?3:5,t=>.017*(1-t)+.003,
      (t,j)=>ruby.clone().lerp(honey,(j%3?.08:.43)+.55*t),.22);
    const count=lite?8:20;
    for(let j=0;j<count;j++)for(const side of [-1,1]){
      const u=.09+.87*(j+.24*side)/count;
      const length=(low?.097:.086)*sin(PI*u)**.57;
      const tangent=at(u+.01).sub(at(u-.01)).normalize();
      const lateral=radial(a+.36*u+PI/2,1,0);
      const face=lateral.clone().cross(tangent).normalize();
      const base=arm(u), w=(lite?.017:.009)*(1.19-.54*u);
      const cream=honey.clone().lerp(lemon,.18+.7*u);
      const warm=ruby.clone().lerp(honey,.32+.43*u);
      const pin=(s,offset,c)=>m.vertex(base.clone()
        .addScaledVector(lateral,side*length*s*(1.24-.37*s))
        .addScaledVector(tangent,length*s*(.28+.48*s)+offset*w)
        .addScaledVector(face,(.41+.19*side)*length*s*s+.48*w*offset),c,.083+.31*s);
      const a0=pin(0,-.57,warm), b0=pin(0,.57,warm);
      const a1=pin(.41,-1,honey), b1=pin(.41,1,honey);
      const tip=pin(1,0,cream);
      m.faces.push(a0,a1,b0,b0,a1,b1);
      if(lite)m.faces.push(a1,tip,b1);
      else{
        const a2=pin(.8,-.54,cream), b2=pin(.8,.54,cream);
        m.faces.push(a1,a2,b1,b1,a2,b2,a2,tip,b2);
      }
    }
  }
  return m.geometry();
}

function mussel(lite){
  const m=new Garden(0), rand=stream(64131);
  // Asymmetric pear-shaped valves. Each cross-section pinches along
  // the hinge and ventral seam. Narrow bands record past growth margins.
  const profile=[
    [0,0,.04],[.14,.41,.21],[.31,.63,.66],[.47,.79,.25],[.58,.93,.81],
    [.648,.94,.26],[.795,1,.88],[.86,.94,.17],[.953,.66,.55],[1,0,.06]
  ];
  const rows=lite?[0,2,4,6,8,9].map(i=>profile[i]):profile;
  const valve=[0,.125,.76,1.29,1.85,2.38,3.016];
  for(let i=0;i<20;i++){
    const a=i*2.4, distance=Math.sqrt(i)*.062;
    const base=radial(a,distance,-.023);
    const yaw=a+2.96*(rand()-.5)+.62, pitch=.34+.94*rand();
    const len=(.347+.055*rand())*(1-.71*distance);
    const axis=radial(yaw,cos(pitch),sin(pitch));
    const side=radial(yaw+PI/2,1,0), up=side.clone().cross(axis);
    const roll=rand()*2.9;
    side.applyAxisAngle(axis,roll);
    up.applyAxisAngle(axis,roll);
    const nacre=rgb(0x3dc7cc).lerp(rgb(0x9161e4),rand());
    m.loft(lite?6:14,rows,([t,r,k],b,j)=>{
      const edge=j%(lite?3:7), seam=edge===0 && r>0;
      // Bunch samples at the seam so it stays fine even on broad shells.
      if(!lite)b=(j>=7?PI:0)+valve[edge];
      const curve=.127*sin(PI*t)-.14*t;
      const p=base.clone().addScaledVector(axis,len*(t-.112*r*cos(b)**2))
        .addScaledVector(side,len*(.273*r*cos(b)*(seam?.91:1)+curve))
        .addScaledVector(up,len*(.189*r*sin(b)+.028*r));
      const flash=.51+.49*cos(2*b+3*t+i);
      const c=rgb(0x110f26).lerp(nacre,k*k*(.055+.59*flash**3));
      if(seam)c.lerp(rgb(0xffcb79),(lite?.17:.51)*t*t);
      else if(t===.14)c.lerp(rgb(0xdec99e),.19);
      else if(t===.953)c.lerp(rgb(0x8fe7f9),.22);
      else if(!lite && (edge===1 || edge===6))c.multiplyScalar(.19);
      return m.vertex(p,c,.04+.28*k*flash);
    });
  }
  return m.geometry();
}

function primnoa(lite){
  const m=new Garden(.21), stem=rgb(0x73213f), twig=rgb(0xef455e), bud=rgb(0xffb8a5);
  const trunk=t=>v(-.038*sin(4*t),t*.24-.033,.034*sin(3*t));
  m.spine(path(6,trunk),lite?4:7,t=>.024+.063*(1-t)**5,
    t=>rgb(0x391831).lerp(stem,t));

  // A flattened fan with small departures in depth. Each lateral carries
  // a spiral of little scale cups with an ivory fringe over a coral stalk.
  for(let i=-3;i<=3;i++){
    const rand=stream(19305+31*i);
    const a=i*.342, base=trunk(1-.18*Math.abs(i));
    const length=.747+.093*rand()-.064*Math.abs(i);
    const at=t=>{
      const b=a*(1.23-.29*t)+.081*sin(i+7*t)+.036*sin(17*t+i);
      return base.clone().add(v(sin(b)*length*t,cos(b)*length*t,
        (.103*sin(i*2.62)+.051*cos(t*7+i))*t));
    };
    const branch=m.spine(path(lite?4:10,at),lite?3:5,t=>.004+.017*(1-t)**1.7,
      t=>stem.clone().lerp(twig,t),.08);
    const count=lite?7:9;
    for(let j=0;j<count;j++){
      const u=.13+.85*(j+.22*rand())/count;
      const p=branch(u), side=j%2?1:-1;
      const span=(.121+.088*rand())*(.71+.47*sin(PI*u));
      const angle=a*.69+side*(.53+.44*rand()), depth=(rand()-.5)*.91;
      const shoot=t=>p.clone().add(v(span*t*sin(angle-.61*t*side),
        span*t*cos(angle-.61*t*side),span*t*depth));
      const lateral=m.spine(path(lite?2:3,shoot),3,t=>(lite?.012:.0085)*(1-.56*t),
        t=>twig.clone().lerp(bud,t*(lite?.97:.43)),.27);
      if(lite){
        if(j%2)m.pearl(shoot(1),.022,4,bud,.36);
        continue;
      }
      for(let k=0;k<5;k++){
        const t=.26+.185*k, center=lateral(t), phi=2.39*k+2*j;
        const tip=center.clone().add(v(.022*cos(phi),.018,.02*sin(phi)));
        m.spine([center,tip.clone().lerp(center,.28),tip],3,
          s=>s===1?0:.006+.024*s,s=>s===1?rgb(0xfff4dd):twig.clone().lerp(bud,s*1.68),.42);
      }
    }
  }
  return m.geometry();
}

function tunicate(lite){
  const m=new Garden(.096);
  // Neighbours share walls at the foot but split into soft, six-lobed
  // inhalant siphons. The smaller outlet points out of the colony.
  const profile=[
    [-.05,.85,0x171253],[.16,1,0x223399,.07],[.4,1.06,0x2349dc,.23],
    [.68,1.01,0x1583f1,.39],[.82,.91,0x20ceff,.54],[.9,.74,0x135dcd,.42],
    [.968,.74,0x37dfff,.68],[1,.71,0xffd959,.77],[.992,.55,0xffa831,.57],
    [.939,.49,0x172888,.16],[.83,.44,0x080c3d],[.79,0,0x040629]
  ];
  const rows=lite?[0,3,5,7,8,9,11].map(i=>profile[i]):profile;
  const rand=stream(911);
  for(let i=0;i<13;i++){
    const ring=Math.ceil(i/6), a=tau*i/6+.51*(ring-1), h=1.04-.211*ring-.169*rand();
    const w=.147-.014*ring;
    const center=t=>radial(a,ring*(.183+.061*t),t*h)
      .add(v(.067*(h*t)**2,.01*t,.051*sin(h*t*4)*h*t));
    const crown=(origin,scale)=>{
      const outlet=origin!==null;
      const n=outlet?(lite?4:6):(lite?6:12);
      const sections=outlet?(lite?[2,7,8,11]:[2,5,7,8,9,11]).map(j=>profile[j]):rows;
      m.loft(n,sections,([t,r,hex,light],b,j)=>{
        const groove=!lite && !outlet && j%2;
        const radius=scale*w*r*(groove?.88:1);
        const neck=origin?origin.clone().add(radial(a,.206*t,.128*t)):center(t);
        const p=radial(b+.141*t,radius,-.27*radius*cos(b-a)*(outlet?2.64:ring*.49)).add(neck);
        if(groove)p.y-=.023*t*t*r;
        const c=rgb(hex);
        if(groove && t<.97)c.lerp(rgb(0x131069),.53);
        return m.vertex(p,c,light);
      });
    };
    crown(null,1);
    if(ring===2)crown(center(.47),.62);
  }
  return m.geometry();
}

export function caveGardens(lite=false){
  return {
    harp:harp(lite), vase:vase(lite), lily:lily(lite),
    mussel:mussel(lite), primnoa:primnoa(lite), tunicate:tunicate(lite)
  };
}
