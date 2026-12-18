// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { BufferGeometry,Float32BufferAttribute,Color,Vector3 } from 'three';
import { stream } from './ocean-habitat.js';

const {sin,cos,PI}=Math, tau=PI*2;
const v=(x,y,z)=>new Vector3(x,y,z), rgb=n=>new Color(n);
// Sweep a tapered, pigmented spine in a transported frame. Use real ribs
// and openings: cutout textures alias particularly badly under the lamp.
class Colony {
  p=[]; c=[]; w=[]; index=[]; ends=[];
  vertex(a,c,w=0,g=0){
    this.c.push(c.r,c.g,c.b);this.w.push(w,g);return this.p.push(a.x,a.y,a.z)/3-1;
  }
  strip(a,b,open=false){
    for(let i=0;i<a.length-(open?1:0);i++){
      const j=(i+1)%a.length;
      this.index.push(a[i],a[j],b[i],b[i],a[j],b[j]);
    }
  }
  tube(line,r,color,n,bend=0,glow=0){
    let prev,x;
    for(let j=0;j<line.length;j++){
      const t=j/(line.length-1), p=line[j], row=[];
      const d=(line[j+1]||p).clone().sub(line[j-1]||p).normalize();
      x??=Math.abs(d.z)>.8?v(1,0,0):v(0,0,1);
      x.addScaledVector(d,-x.dot(d)).normalize();
      const y=d.clone().cross(x);
      for(let i=0;i<n;i++){
        const a=tau*i/n, k=r(t);
        row.push(this.vertex(p.clone().addScaledVector(x,k*cos(a)).addScaledVector(y,k*sin(a)),
          color(t,i),bend*Math.max(0,p.y),glow*t*t));
      }
      if(prev)this.strip(prev,row);
      prev=row;
    }
  }
  geo(){
    const g=new BufferGeometry();
    for(const [key,values,n] of [['position',this.p,3],['color',this.c,3],['shape',this.w,2]])
      g.setAttribute(key,new Float32BufferAttribute(values,n));
    g.setIndex(this.index); g.computeVertexNormals();g.computeBoundingSphere();
    if(this.ends.length)g.userData.hullEnds=this.ends;
    return g;
  }
}
const line=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n));

function basket(lite){
  const m=new Colony(), n=lite?7:13;
  // Open, slightly flared Venus' flower basket. The diagonal buttresses
  // are continuous from the buried root to the rolled collar.
  function point(t,a,gain=1){
    const r=(.066+.116*Math.sqrt(t)+.013*cos(16*t))*(1+.077*sin(5*a+4*t))*gain;
    return v(.147*t*t+r*cos(a),t+.014*t*sin(5*a),.039*sin(5*t)+r*sin(a));
  }
  const ivory=t=>rgb(0x826e63).lerp(rgb(0xf3e6c8),Math.min(1,t*2));
  for(let i=0;i<n;i++){
    const a=tau*i/n;
    for(const dir of [1,-1])m.tube(line(lite?7:17,t=>point(t,a+dir*2.85*t)),
      t=>(.0145-.006*t)*(lite?1.56:1),ivory,lite?3:4);
    if(!lite)m.tube(line(8,t=>point(t,a,.89)),t=>.008+.005*sin(PI*t),ivory,3);
  }
  for(let i=0;i<=(lite?2:5);i++){
    const f=i/(lite?2:5);
    m.tube(line(2*n,t=>point(f,tau*t)),()=>f===1?.014:.008,ivory,4);
  }
  m.tube(line(6,t=>point(.32*t,0,0)),t=>.045+.07*sin(t*PI*.86),ivory,9);
  return m.geo();
}
function pennatulid(lite){
  const m=new Colony(), dark=rgb(0x87364c),tip=rgb(0xffcb84);
  const stem=t=>v(.15*t*t,.98*t,.09*sin(t*3.3));
  m.tube(line(12,stem),t=>.006+.032*(1-t),t=>dark.clone().lerp(tip,t),7,.54);
  const n=lite?9:17;
  for(const dir of [-1,1])for(let i=0;i<n;i++){
    const h=.19+.76*(i+.5*dir)/n,w=.062+.17*sin(PI*(i+.5)/n)**.63;
    const a=stem(h), at=t=>a.clone().add(v(dir*w*t,.05*t+.095*t*t,.036*sin(i*1.2+t)));
    m.tube(line(4,at),t=>.008+.016*sin(PI*t),t=>rgb(0xa82c3c).lerp(rgb(0xff9763),t),lite?3:5,.57,.038);
    if(!lite)for(let j=0;j<6;j++){
      const f=.24+.14*j,b=at(f);
      m.tube([b,b.clone().add(v(dir*.009,.029,.008)),b.clone().add(v(dir*.021,.048,.012))],
        t=>.005+.004*sin(t*PI),t=>rgb(0xef7e49).lerp(tip,t),4,.6,.28);
    }
  }
  return m.geo();
}
function velvet(lite){
  const m=new Colony(),r=stream(71672);
  // Paired, recursively subdividing bottlebrush corals, white polyps on
  // a dark protein skeleton. Stronger axial branches than the tips.
  function branch(p,a,len,k){
    const change=(r()-.5)*.77,b=(r()-.5)*.35;
    const nodes=line(k?5:2,t=>p.clone().add(v(len*t*sin(a+t*change),len*t*cos(a+t*change),b*t*len)));
    const scale=[.0054,.011,.026,.042][k]*(lite?1.2:1);
    m.tube(nodes,t=>scale*(1-.56*t),t=>rgb(k>0?0x342e36:0x823834).lerp(rgb(0xffcaad),k>0?.18*t:t*.94),k>1?6:4,.09,k?0:.04);
    if(!k)return;
    for(let j=1;j<=5;j++){
      if(lite && !(j%2) && k===1)continue;
      const head=j===5?a+change:a+change*j*.2+(j%2?1:-1)*(.51+r()*.63);
      branch(nodes[j],head,len*(.34+.26*r()),k-1);
    }
  }
  branch(v(0,-.045,0),-.13,.63,3);
  return m.geo();
}
function worms(lite){
  const m=new Colony(),r=stream(84678);
  for(let i=0;i<(lite?6:13);i++){
    const a=2.4*i,f=Math.sqrt(i/13),h=.89-.35*f+.19*r();
    const at=t=>v(cos(a)*f*(.18+.23*t)+.047*sin(5*t),t*h,sin(a)*f*(.18+t*.29));
    m.tube(line(lite?3:7,t=>at(t*.83)),t=>.044-.014*t,
      t=>rgb(0x6f5847).lerp(rgb(0xffefcf),t**.63),lite?5:8,.064);
    for(let j=0;j<(lite?2:5);j++){
      const alpha=tau*j/5+i;
      m.tube(line(4,t=>at(.82+.18*t).add(v(.037*t*cos(alpha),0,.037*t*sin(alpha)))),
        t=>.004+.016*sin(PI*t),t=>rgb(0x8c0a18).lerp(rgb(0xff5937),t),4,.21,.04);
    }
  }
  return m.geo();
}
function ore(lite){
  const m=new Colony(),r=stream(70013);
  for(let j=0;j<(lite?3:6);j++){
    const a=tau*.382*j,b=Math.sqrt(j)*.25,s=.37/(1+.36*j);
    const n=lite?6:10, rows=lite?4:7;
    let prev;
    for(let k=0;k<=rows;k++){
      const h=.098+(PI-.19)*k/rows,row=[];
      for(let i=0;i<n;i++){
        const t=tau*i/n, d=s*(.87+.16*r()+.07*sin(4*t+h))*sin(h);
        row.push(m.vertex(v(b*sin(a)+cos(t)*d,(.19-.69*cos(h))*s,b*cos(a)+sin(t)*d*.82),
          rgb(0x19171e).lerp(rgb(0x987151),(.09+.36*r())*k/rows)));
      }
      if(prev)m.strip(prev,row);
      prev=row;
    }
    m.ends.push(m.p.length/3);
  }
  return m.geo();
}
export function slopeColonies(lite=false){
  return {basket:basket(lite),pen:pennatulid(lite),velvet:velvet(lite),ore:ore(lite),tubeworm:worms(lite)};
}
