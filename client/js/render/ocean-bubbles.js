// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { axis, jetHeight, jetWidth, surge } from './vent-flow.js';
import { airBatch } from './air-film.js';

const {sin,cos,min,max,random,exp}=Math;
const clamp=v=>max(0,min(1,v)), noise=()=>random()-.5;
const origin=new THREE.Vector3(), jet=new THREE.Vector3();
const TAU=2*Math.PI;

// Persistent entrained air and streamed spring columns share one upload.
// Keep space for an entry even if the view is full of oxygen vents.
export class OceanBubbles {
  constructor(stage,day) {
    this.stage=stage;
    const tier=stage.q.name;
    this.density=tier==='high'?1:tier==='low'?.46:.72;
    this.limit=tier==='high'?2420:tier==='low'?700:1540;
    this.columns=tier==='high'?840:tier==='low'?288:544;
    this.mesh=airBatch(stage,this.limit+this.columns,day);
    this.pool=Array.from({length:this.limit},()=>({}));
    this.count=this.n=this.swap=0;
  }
  place(x,y,z,r,phase,opacity,depth=1,froth=0) {
    if(this.n>=this.columns+this.limit)return;
    const a=this.mesh.geometry.attributes;
    a.sphere.setXYZW(this.n,x,y,z,r);
    a.film.setXYZW(this.n++,phase,opacity,depth,froth);
  }
  spring(v,t,sea) {
    const height=min(v.rise,sea-v.y)-.85;
    if(height<.1)return;
    const count=Math.ceil(this.density*115);
    for(let i=0;i<count && this.n<this.columns;i++){
      // Begin inside the central osculum. The plume fans out above the lip.
      const mouth=TAU*(i%5)/5, a=i*2.39996;
      const k=.5+.5*sin(a*7.86);
      const f=(t*(.37+.34*k)/height+i*.319)%1, rise=f*height;
      const widen=.021+.043*rise, wobble=a+t*(4.+k), fan=1-exp(-rise*1.34);
      const x=v.x+(.059+.26*fan)*sin(mouth)+widen*sin(a)+.035*sin(wobble)+.14*fan*sin(mouth+2*f+t*.75);
      const z=v.z+(.059+.26*fan)*cos(mouth)+widen*cos(a)+.035*cos(wobble)+.12*fan*cos(mouth+4*f+t*.52);
      const r=(.005+.028*k*k*k)*(1.+f*.3);
      const y=v.y+.85+rise;
      this.place(x,y,z,r,wobble,clamp(f*17)*clamp((1-f)*7),max(0,sea-y));
    }
  }
  // Allocate by angular size while keeping a continuous column on the
  // distant chimneys. Separate fractions for big turbulent curls, fine
  // precipitate flecks, and buoyant gas with reflective edges.
  erupt(vents,t,sea) {
    const end=Math.floor(this.columns*.84), k=min(vents.length,this.density<.5?8:15);
    let norm=0;
    for(let j=0;j<k;j++){
      const q=vents[j];
      q.share=q.volcano?3.4:1/(1+.011*q.ventDist*q.ventDist);
      norm+=q.share;
    }
    const left=max(0,end-this.n);
    for(let j=0;j<k && this.n<end;j++){
      const q=vents[j],d=q.ventDist, B=q.y+q.sy;
      const n=min(end-this.n,Math.round(left*(.14/k+.86*q.share/norm)));
      const height=min(jetHeight(q),sea-B-.16);
      if(n<1 || height<=0)continue;
      const clouds=Math.round(n*(q.volcano?.275:d>15?.4:.235));
      this.smoker(q,t,sea,d,clouds);
      const gas=n-clouds;
      for(let i=0;i<gas && this.n<end;i++){
        const a=i*2.399963+q.phase,k=.5+.5*sin(a*27.15);
        const scatter=.5+.5*sin(a*5.723+.4);
        const travel=height*(q.volcano?.78:.98);
        const speed=(q.volcano?6.4:2.94)*(.89+.42*scatter);
        const age=(.754877666*i+q.phase+speed*t/(travel*1.45))%1;
        const h=travel*age*(1.45-.45*age);
        const p=axis(q,h,t,jet),burst=surge(q,h,t);
        const theta=a+t*(.65+.8*scatter)+h;
        const w=jetWidth(q,h)*(.53+1.02*scatter+.54*burst);
        const x=p.x+cos(theta)*w,z=p.z+sin(theta)*w,y=B+h;
        const scale=q.volcano?2.68:1.27;
        const fade=clamp(1-age**4)*clamp((q.volcano?57-d:32-d)/7);
        const ash=(i%5)===1;
        const size=scale*(.008+.049*k**4+.025*burst)*(1-.48*age);
        this.place(x,y,z,size,theta,fade*(.77+.33*burst),sea-y,ash?-(.23+a):0);
        if(i%4===0 && age<.53 && burst>.52 && this.n<end)
          this.place(x+.065,y-.047,z+.055,size*3.21,theta+.27,fade*.89,sea-y,2.1+i);
      }
    }
  }
  // Mineral-rich water cools on mixing. Each parcel expands and slows
  // along the column. Its dark suspended solids then disperse at the top.
  smoker(q,t,sea,d,count) {
    const base=q.y+q.sy, H=min(jetHeight(q),sea-base-.15);
    if(H<=0)return;
    const n=count??Math.ceil(this.density*(d<8?60:d<14?29:15)),fade=clamp(((q.volcano?59:35)-d)/9);
    const budget=this.columns*(count==null?.68:.97);
    for(let i=0;i<n && this.n<budget;i++){
      const a=q.phase+i*2.39996;
      const k=.5+.5*sin(7.71*a);
      const f=(t*(q.volcano?5.2:2.35)*(.79+.42*k)/H+.3591*i+q.phase)%1;
      const h=H*f*(1.49-.49*f);
      const width=jetWidth(q,h), spin=t*1.35+a*2+f*6.;
      const p=axis(q,h,t,jet);
      const dx=width*k*cos(spin),dz=width*k*sin(spin);
      const bright=i%7===1;
      const pulse=surge(q,h,t);
      this.place(p.x+dx,base+h,p.z+dz,bright?.009+.03*k:width*(.72+.74*k+.48*pulse),spin,
        fade*clamp(.52+h*9)*clamp(1-(h/H)**2)*(bright?.95:.58+.39*pulse),sea-base-h,bright?0:-(1+a));
    }
  }
  // Gas coming directly through porous lava crust. Hotter seeps vent
  // faster, produce broader wakes and keep the gas aloft for longer.
  boil(q,t,sea) {
    const k=q.heat, fade=clamp((18-q.dist)/8);
    const n=Math.ceil((2+9*k)*(.45+.74*fade)*this.density);
    for(let i=0;i<n && this.n<this.columns;i++){
      const a=q.phase+i*2.39996,b=.5+.5*sin(13.61*a);
      const f=(t*(.22+.14*k+.36*b)+.786*i+q.phase)%1;
      const h=(.6+2.16*k+.71*b)*f*(1.4-.4*f),w=.025+.155*b+.13*h;
      const y=q.y+h,theta=a+2.71*t+2*h;
      this.place(q.x+.114*h+w*sin(theta),y,q.z-.073*h+w*cos(theta*.91),
        .005+(.006+.029*b**3)*k,theta,fade*clamp(f*12)*clamp((1-f)*3),sea-y);
    }
  }
  // Small, intermittent strands from sunlit fronds.
  // No continuous blanket of particles over bare sand or open water.
  seep(q,t,sea,d,day) {
    if(day<.12 || q.phase>1.05)return;
    const y=q.y+q.sy*(q.name==='veil'?.34:.71);
    const height=min(1.7,sea-y-.22);
    if(height<=0)return;
    const n=Math.ceil(8*this.density);
    const fade=clamp((14-d)/5)*day*.79;
    for(let i=0;i<n && this.n<this.columns*.46;i++){
      const k=q.phase+i*2.4;
      const f=(t*.19+k*.174)%1;
      if(f>.71)continue;
      const a=k+t*2+f*4, r=(.5+.5*sin(7*k))**3;
      const sway=.036+f*.22;
      this.place(q.x+sway*sin(a)+.28*f,y+height*f*1.4,q.z+sway*cos(a*.58),
        .003+r*.005,a,fade*clamp((.71-f)*6),sea-y);
    }
  }
  bead(w,x,y,z,r,vx,vy,vz,life,delay=0,froth=0) {
    const b=this.pool[this.count<this.limit?this.count++:this.swap++%this.limit];
    b.x=x;b.y=y;b.z=z;b.vx=vx;b.vy=vy;b.vz=vz;
    b.r=r;b.life=life;b.age=-delay;b.phase=random()*TAU;
    b.level=w.level;b.sea=w.kind==='sea';b.top=w.surface??w.level;
    b.u=w.flow?.x||0;b.v=w.flow?.z||0;
    b.floor=w.bed??-Infinity;b.ceiling=w.ceiling??Infinity;
    b.drag=4.2+random()*3;b.rise=.16+.43*min(1,r/.021)+random()*.09;
    b.depth=max(0,b.top-y);b.froth=froth;
    b.tumble=b.curl=0;b.radius=0;
    return b;
  }
  // Air follows the separated flow behind the body. A fast entry pulls a
  // deeper cavity; oblique entries lean and shed most air on the trailing side.
  // Each eddy transports a mixture of pinpricks, deforming bubbles and foam.
  plunge(w,x,z,vx,vz,strength=1) {
    const top=w.surface??w.level, force=min(1.35,max(.24,strength));
    const speed=Math.hypot(vx,vz), inv=1/max(1,speed), angle=random()*TAU;
    const count=Math.round(min(this.limit*.91,1690*force*this.density));
    const depth=min(1.74, max(.31,(top-(w.bed??-3))*.62));
    let u=0,v=0,radial=0,sink=0,delay=0,spin=0,curl=0;
    for(let i=0;i<count;i++){
      // Change the vortex at irregular intervals, so neighbours initially
      // travel together but the cloud never forms a uniform ring.
      if(!i || random()<.068){
        const a=angle+random()*TAU;
        u=cos(a);v=sin(a);
        const k=random()**1.46;
        radial=.087+k*.43;
        const lee=max(0,-(u*vx+v*vz)*inv);
        sink=(.22+1.01*(1-k)+lee*.26)*depth*force;
        delay=random()*.27/force;
        spin=noise()*2;curl=.23+.62*random()+.29*lee;
      }
      const foam=random()<.244, scale=random(), side=noise()*(foam?.14:.29);
      const d=radial+noise()*.19, scatter=.27+random()*(foam?.82:1.9);
      const size=.0013+.004*random()+.026*scale**4;
      const t=delay+random()*.065;
      const b=this.bead(w,x+u*d-v*side+vx*t*.35,top-.055-random()*.18,z+v*d+u*side+vz*t*.35,size,
        vx*.49+u*scatter-v*spin*.46,-min(12,sink*(3.84+random()*2.3)),vz*.49+v*scatter+u*spin*.46,
        foam?.75+random()*.98:1.88+random()*1.87,t,foam?1+random()*80:0);
      b.tumble=spin;b.curl=curl;b.drag=4.86+1.91*random();
      if(foam){
        b.radius=.054+.092*random()**1.5;
        b.rise=.24+.26*random();
      }
    }
  }
  churn(w,x,y,z,vx,vz,power){
    for(let i=0;i<Math.ceil(20*power*this.density);i++)
      this.bead(w,x+.23*noise(),y-.033,z+.23*noise(),.002+.01*random()**2,
        vx*.5+noise(),-power*(.25+random()*1.5),vz*.5+noise(),.52+random()*.62);
  }
  // Sample the posed exhaust *after* all visible diver rows have been written.
  // Only the emission point follows the mask. Released bubbles are world fixed.
  exhale(app,q) {
    const {w,x,y,z,yaw,tilt,rig,vx,vz,kit,local,count}=q;
    const camera=this.stage.camera, fp=local && app.cam.fpK>.53;
    const suits=app.agents.chars.suits, sn=sin(yaw),cs=cos(yaw);
    for(let i=0;i<count;i++){
      const side=random()>.5?1:-1, seed=random();
      if(fp){
        // A pair of small outflows just below the peripheral view. Keep
        // them in frame on portrait screens without covering the centre.
        const width=min(1,camera.aspect*.75);
        origin.set(.117*side*width,-.126,-.215).applyQuaternion(camera.quaternion).add(camera.position);
        jet.set(.34*side*width,.18,-.53).applyQuaternion(camera.quaternion);
      }else if(kit && suits?.exhaust?.(rig,side,origin,jet)){
        jet.multiplyScalar(.72);
      }else{
        const reach=.55*cos(tilt);
        origin.set(x+sn*reach,y+1.01-.55*sin(tilt),z+cs*reach);
        jet.set(sn*.28+side*.32*cs,.23,cs*.28-side*.32*sn);
      }
      const size=(.0026+.0175*seed**3)*(fp?.57:1);
      this.bead(w,origin.x+.024*noise(),origin.y+.024*noise(),origin.z+.024*noise(),size,
        jet.x+vx*.48+.31*noise(),jet.y+.32+.38*random(),jet.z+vz*.48+.31*noise(),2.38+random()*2.34);
    }
  }
  // The leading glove strips off beads; the cuff sheds a wider ribbon
  // in its wake. Integrate over the power stroke, not the frame count.
  armWake(w,from,to,along,u0,u,blade,fp) {
    if(!w || !(from.distanceToSquared(to)<1.45) || !(u>u0))return;
    const scale=this.density*(blade?104:86)*(fp?.82:1);
    const count=k=>Math.floor(scale*clamp((k-.14)/(blade?.55:.43)));
    const n=count(u)-count(u0);
    if(n<=0)return;
    const trail=blade?.22:.29, size=fp?.66:1;
    for(let i=0;i<n;i++){
      const k=(i+random())/n, back=.026+trail*random()**1.34;
      const angle=random()*TAU, radius=.046+.033*random();
      const dx=cos(angle)*radius,dy=sin(angle)*radius,dz=noise()*.095;
      const x=from.x+(to.x-from.x)*k-along.x*back+dx;
      const y=from.y+(to.y-from.y)*k-along.y*back+dy;
      const z=from.z+(to.z-from.z)*k-along.z*back+dz;
      if(y>=(w.surface??w.level) || y<(w.bed??-Infinity))continue;
      const b=this.bead(w,x,y,z,size*(.0024+random()**2.9*.011),
        dx*4+.14*along.x,.09+dy*4+.14*along.y,dz*4+.14*along.z,.49+.52*random());
      b.curl=.18;b.tumble=2*noise();
    }
  }
  // Air shed by a moving game prop, independent of its animation/game state.
  shed(w,from,to,burst=false) {
    if(!w || !from || !to || !Number.isFinite(to.x+to.y+to.z+from.x+from.y+from.z))return;
    const distance=Math.min(1.7,from.distanceTo(to));
    const n=Math.ceil(this.density*(burst?364:distance*24));
    const swirl=noise();
    for(let i=0;i<n;i++){
      const t=burst?1-random()**1.62:random(), a=random()*TAU;
      const spread=burst?.016+random()*.053:random()*.038;
      const force=burst?.28+random()*.99:.32, foam=random()<(burst?.235:.077);
      const b=this.bead(w,from.x+(to.x-from.x)*t+spread*cos(a),from.y+(to.y-from.y)*t+spread*noise(),
        from.z+(to.z-from.z)*t+spread*sin(a),.0016+random()**3*(burst?.013:.005),
        force*cos(a),force*noise()*1.65,force*sin(a),.65+random()*1.08,burst?random()*.112:0,
        foam?1+random()*80:0);
      b.tumble=swirl+.56*noise();b.curl=.21;
      if(foam){
        b.radius=(burst?.028:.018)+random()*(burst?.043:.026);
        b.life=.54+.42*random();
      }
    }
  }
  update(dt,terrain) {
    const coast=terrain?.sea?.coast, camera=this.stage.camera.position;
    dt=Math.min(.1,dt);
    for(let i=this.count-1;i>=0;i--){
      const b=this.pool[i];
      b.age+=dt;
      if(b.age<=0)continue;
      const step=min(b.age,dt), drag=exp(-b.drag*step);
      const phase=b.phase+b.age*(7+b.r*160);
      const k=.035+min(1,b.r*48)*.123;
      let dx=b.u+k*sin(phase),dz=b.v+k*cos(.83*phase),rise=b.rise;
      if(b.curl){
        // Short-lived recirculation about a horizontal axis. Unlike a
        // ballistic spray this rolls the margins back into the wake.
        const energy=b.curl*exp(-1.59*b.age)*clamp((1.-b.age)*2.8);
        const a=b.age*(3.8+2*b.tumble)+b.tumble;
        dx+=energy*cos(a)*sin(b.tumble*5.);
        dz+=energy*cos(a)*cos(b.tumble*5.);
        rise+=energy*.73*sin(a);
      }
      // Integrate exponential drag analytically, including the first partial
      // frame of a burst. The plunge depth stays the same on slow devices.
      const slip=(1-drag)/b.drag;
      b.x+=dx*step+(b.vx-dx)*slip;
      b.y+=rise*step+(b.vy-rise)*slip;
      b.z+=dz*step+(b.vz-dz)*slip;
      b.vx=dx+(b.vx-dx)*drag;
      b.vy=rise+(b.vy-rise)*drag;
      b.vz=dz+(b.vz-dz)*drag;
      if(b.sea && coast && b.y>b.level-1.5) b.top=coast.surfaceAt(b.x,b.z,b.level);
      const depth=b.top-b.y, clearance=min(depth,b.ceiling-b.y,b.y-b.floor);
      if(clearance<=0 || b.age>=b.life ||
          (b.x-camera.x)**2+(b.y-camera.y)**2+(b.z-camera.z)**2>29**2){
        this.pool[i]=this.pool[--this.count];this.pool[this.count]=b;
        continue;
      }
      const opacity=clamp(b.age/.052)*clamp((b.life-b.age)/.67)*clamp(clearance/(b.r*2));
      // Isothermal expansion with decreasing ambient pressure.
      const r=b.r*Math.cbrt((10.33+b.depth)/(10.33+depth));
      if(b.froth){
        const expansion=1+.54*min(1,b.age);
        const radius=b.radius*expansion;
        // Constant entrained gas: spreading the parcel thins the foam.
        this.place(b.x,b.y,b.z,radius,b.phase+b.age*(1.8+b.tumble),opacity*(.69+.28*min(1,b.rise))*exp(-b.age*1.64)/(expansion*expansion),depth,b.froth);
      }else this.place(b.x,b.y,b.z,r,phase,opacity,depth);
    }
    const g=this.mesh.geometry;
    g.instanceCount=this.n;this.mesh.visible=this.n>0;
    if(this.n)for(const attr of [g.attributes.sphere,g.attributes.film]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,this.n*attr.itemSize);attr.needsUpdate=true;
    }
    this.n=0;
  }
}
