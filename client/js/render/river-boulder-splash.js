// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import {stoneVelocity} from './river-flow-query.js';

// A burst is a short fan of deflected water and a few heavier beads breaking
// off its rim. Freeze launch conditions at impact, never re-phase a trajectory
// as the solver velocity changes. Camera-local fixed capacity, one draw.
const G=9.81, RANGE=80, BURSTS=40, DROPS=28, FACE_DROPS=14, COLS=6, ROWS=5;
// A returning bead entrains a small cloud of air. Reuse one current
// sample for each cloud, but give the bubbles distinct radii, positions
// and lifetimes. Precompute the patterns once, not per frame or per hit.
const BUBBLES=9;
const patterns=Array.from({length:64},(_,seed)=>{
  let state=seed+1;
  const random=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  return Array.from({length:BUBBLES},(_,i)=>{
    const angle=i*2.399963+seed*1.7+random()*.92;
    const radial=Math.sqrt((i+random())/BUBBLES);
    return {x:radial*Math.cos(angle),z:radial*Math.sin(angle),
      size:.235+.24*random(),start:.10*random(),end:1-.15*random()};
  });
});
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const VERTEX=/* glsl */`
attribute vec4 aPacket;
attribute vec3 aVelocity;
uniform float uPixel;
varying vec4 vPacket;
void main(){
  vPacket=aPacket;
  vec4 mv=modelViewMatrix*vec4(position,1.);
  if(aPacket.w<0.){
    // A small partially submerged air pocket, not another spray bead.
    vec3 dv=mat3(modelViewMatrix)*aVelocity;
    vec2 projected=dv.xy+mv.xy*dv.z/max(.1,-mv.z);
    float speed=length(projected);
    vec2 along=speed>.001?projected/speed:vec2(0.,1.);
    // Average the moving rim over part of the exposure, so a bright
    // ring does not jump its own width in a single frame.
    // Resolve subpixel bubbles as a soft footprint with the same
    // integrated opacity instead of blinking them on and off.
    float physical=-aPacket.w;
    float pixel=uPixel*max(.01,(projectionMatrix*mv).w);
    float r=max(physical,1.24*pixel);
    vPacket.z*=physical*physical/(r*r);
    vec2 blur=along*dot(along,aPacket.xy)*min(.66*r,.006*speed);
    mv.xy+=(aPacket.xy*r+blur)*vec2(1.,.83);
  }else if(aPacket.w>0.){
    // A world-size bead with a short shutter streak along its projected velocity.
    vec3 dv=mat3(modelViewMatrix)*aVelocity;
    vec2 projected=dv.xy+mv.xy*dv.z/max(.1,-mv.z);
    float speed=length(projected);
    vec2 along=speed>.001?projected/speed:vec2(0.,1.);
    mv.xy+=along*aPacket.y*(aPacket.w+.009*speed)+vec2(along.y,-along.x)*aPacket.x*aPacket.w;
  }
  gl_Position=projectionMatrix*mv;
}`;
const FRAGMENT=/* glsl */`
uniform float uDay;
varying vec4 vPacket;
void main(){
  vec2 uv=vPacket.xy;
  float a=vPacket.z,glint;
  if(vPacket.w<0.){
    float r=length(uv),rim=smoothstep(.15,.71,r)*(1.-smoothstep(.67,1.,r));
    float spec=1.-smoothstep(.08,.5,length(uv-vec2(-.31,.43)));
    // A darker transparent centre and a broad, soft meniscus remain
    // legible against pale foam without one-pixel sparkling outlines.
    a*=min(.83,.34+.46*rim+spec)*(1.-smoothstep(.63,1.,r));
    glint=.22+.69*rim+.78*spec;
  }else if(vPacket.w>0.){
    float r=length(uv);
    a*=1.-smoothstep(.37,1.,r);
    glint=.49+.71*(1.-smoothstep(.0,.63,length(uv-vec2(-.27,.28))))+.23*r;
  }else{
    float rim=smoothstep(.55,.95,uv.y);
    a*=(1.-smoothstep(.56,1.,abs(uv.x)))*(1.-smoothstep(.89,1.,uv.y));
    glint=.53+.56*rim;
  }
  gl_FragColor=vec4(vec3(.79,.92,.97)*glint*(.12+.88*uDay),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Trace the inclined water plane into the actual instanced stone at the
// chosen shoulder. A drowned crown has no launch point, nor does a dry bed.
const ray=new THREE.Ray(), a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(), hit=new THREE.Vector3();
function contact(source,nx,nz,level) {
  const {o,geo,inverse,m,slope}=source;
  const grade=slope*(nx*o.dx+nz*o.dz);
  ray.origin.set(o.x+nx*2*o.r,level-grade*2*o.r,o.z+nz*2*o.r);
  ray.direction.set(-nx,grade,-nz).normalize();ray.applyMatrix4(inverse);
  const p=geo.attributes.position, index=geo.index.array;
  let nearest=Infinity, point=null;
  for(let k=0;k<index.length;k+=3) {
    a.fromBufferAttribute(p,index[k]);b.fromBufferAttribute(p,index[k+1]);c.fromBufferAttribute(p,index[k+2]);
    if(!ray.intersectTriangle(a,b,c,true,hit))continue;
    const d=ray.origin.distanceToSquared(hit);
    if(d<nearest){nearest=d;point=hit.clone();}
  }
  return point?.applyMatrix4(m);
}
function surface(fluid,source,x,z) {
  const {o,level,slope}=source;
  const ref=level-slope*((x-o.x)*o.dx+(z-o.z)*o.dz);
  const q=fluid?.sample(x,z,ref);
  return ref+(q?.height??0)*(q?.weight??0);
}
function launch(source,fluid,time,dx,dz,speed,power,rand) {
  // One incoming pulse drives an upward fan at the point of impact
  // AND a lateral sheet where the stream divides. They share a slot.
  // Neither uses the viewer's direction or the nominal river bearing.
  const side=source.side??(rand(2)<.5?-1:1);
  source.side=-side;
  const fan=sign=>launchFan(source,fluid,time,dx,dz,speed,power,rand,sign);
  const face=launchFan(source,fluid,time,dx,dz,speed,power,n=>rand(400+n),0);
  const flank=fan(side)||fan(-side);
  if(!face&&!flank)return;
  return {source,time,face,flank,power:Math.max(face?.power??0,flank?.power??0),
    lifetime:Math.max(face?.lifetime??0,flank?.lifetime??0)};
}
function launchFan(source,fluid,time,dx,dz,speed,power,rand,side){
  const {o}=source,face=side===0;
  const angle=face?(rand(3)-.5)*.46:side*(.79+.65*rand(3));
  const front=Math.cos(angle),across=Math.sin(angle);
  const nx=-dx*front-dz*across,nz=-dz*front+dx*across;
  const x=o.x+nx*.82*o.r,z=o.z+nz*.82*o.r;
  const waterline=(x,z)=>surface(fluid,source,x,z)+source.slope*((x-o.x)*o.dx+(z-o.z)*o.dz);
  const wet=level=>level<source.crest&&level>o.ground+.025;
  let level=waterline(x,z);
  if(!wet(level))return;
  let origin=contact(source,nx,nz,level);
  if(!origin)return;
  // The upstream pile-up is not necessarily at the shoulder elevation.
  // Correct the waterline at the actual mesh hit, not at the proxy radius.
  const corrected=waterline(origin.x,origin.z);
  if(!wet(corrected))return;
  if(Math.abs(corrected-level)>.006){
    level=corrected;
    origin=contact(source,nx,nz,level);
  }
  if(!origin||fluid?.ground?.height?.(origin.x,origin.z)>origin.y-.012)return;
  power*=smooth((source.crest-level)/.095)*smooth((level-o.ground)/.13);
  if(power<.012)return;
  const width=Math.hypot(origin.x-o.x,origin.z-o.z);
  if(width<.1)return;
  // Limit run-up by available kinetic head and the local contact patch.
  const impact=Math.min(speed,Math.sqrt(G*width*1.5));
  // At the face, convert the incoming normal component to run-up and
  // a small upstream rebound. Shoulder spray instead carries momentum
  // along the stone. No extra impulse or water goes into the solver.
  const normal=impact*front;
  const vy=face?normal*(.81+.12*rand(4)):impact*(.58+.19*rand(4));
  const tangent=face?0:impact*(.47+.20*rand(5));
  const outward=face?normal*(.18+.14*rand(6)):impact*(.25+.18*rand(6));
  const vx=nx*outward+nz*side*tangent, vz=nz*outward-nx*side*tangent;
  const limit=face?FACE_DROPS:DROPS;
  const count=4+Math.floor((limit-4)*Math.sqrt(power)*clamp(width/.51));
  const drops=[];
  let lifetime=2*vy/G;
  for(let i=0;i<count;i++){
    const n=10+i*6, spread=(rand(n)-.5)*impact*(face?1.17:.68), drift=.61+rand(n+1)*.78;
    const drop={vx:vx*drift+nz*spread, vz:vz*drift-nx*spread,vy:face?normal*(.71+.27*rand(n+2)):vy*(.63+.66*rand(n+2)),
      // Stagger launches through the run-up rather than flash a cloud
      // into existence together. Same deterministic sequence at any FPS.
      delay:Math.min(.16,1.3*vy/G)*(i+rand(n+3))/count,
      r:.006+.014*rand(n+4)**1.25,alpha:.63+.35*rand(n+5)};
    if(face){
      // The most vertical droplets have less energy for sideways travel.
      const remaining=Math.sqrt(Math.max(0,impact*impact-drop.vy*drop.vy));
      const gain=Math.min(1,remaining/Math.max(.001,Math.hypot(drop.vx,drop.vz)));
      drop.vx*=gain;drop.vz*=gain;
    }
    // Solve the return to the sloping surface, not to the original altitude.
    drop.flight=2*(drop.vy+source.slope*(drop.vx*o.dx+drop.vz*o.dz))/G;
    // Keep the landing and its pattern fixed as the current changes.
    drop.pattern=patterns[Math.floor(rand(300+i)*patterns.length)%patterns.length];
    drop.life=(.34+.46*rand(210+i))*(.72+.28*power);
    drop.cloudScale=(.006+drop.r)*(1.21+.81*rand(250+i));
    lifetime=Math.max(lifetime,drop.delay+drop.flight+drop.life);
    drops.push(drop);
  }
  return {source,time,origin,vx,vz,vy,nx,nz,power,drops,lifetime,face,
    width:width*(face ? .41+.20*rand(7) : .26+.25*rand(7)),phase:rand(8)*6.28};
}

// Bank and plunge-pool stones are streamed independently of the river.
// Rebind once per published obstacle snapshot, not once per video frame.
function bankContacts(fluid){
 const out=[];
 for(const shape of fluid?.publishedScene?.shapes||[]){
  if(!shape.geo||!shape.m)continue;
  const {geo,m,bounds}=shape,x=m.elements[12],z=m.elements[14];
  const q=fluid.domain.sample(x,z,0);
  if(!q||q.seaMix===1||bounds.max.y<q.level-.15||bounds.min.y>q.level+.2)continue;
  const ground=fluid.ground.height(x,z);
  if(ground>q.level+.08)continue;
  const dx=q.direction?.x??1,dz=q.direction?.z??0;
  const r=Math.min(3,(shape.footprint?1:.88)*Math.hypot(m.elements[0],m.elements[2]));
  const o={x,z,ground,r,dx,dz,speed:0,seed:Math.floor(x*31+z*127)};
  out.push({o,geo,m,inverse:m.clone().invert(),level:q.level,wet:q.level,
   crest:bounds.max.y,slope:q.slope||0,next:0,sequence:0});
 }
 return out;
}

export function createSplashBatch(sources,fluid,day,hash) {
  const active=[], geometry=new THREE.BufferGeometry();
  // Each droplet is either airborne or a bubble cloud, never both.
  // A separate swimmer allowance shares this draw without stealing rock
  // spray slots. 65,184 vertices at capacity, still safe on 16-bit indices.
  const swimmers=[],MAX_POCKETS=64,extra=MAX_POCKETS*BUBBLES;
  const clouds=(DROPS+FACE_DROPS)*BUBBLES;
  const capacity=BURSTS*(2*COLS*ROWS+clouds*4)+extra*4;
  const attribute=(name,size)=>{
    const attr=new THREE.BufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name,attr);return attr;
  };
  const pos=attribute('position',3),packet=attribute('aPacket',4),vel=attribute('aVelocity',3);
  const index=new THREE.BufferAttribute(new Uint16Array((BURSTS*(2*(COLS-1)*(ROWS-1)+clouds)+extra)*6),1).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(index);geometry.setDrawRange(0,0);
  const material=new THREE.ShaderMaterial({uniforms:{uDay:day,uPixel:{value:0}},transparent:true,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true,vertexShader:VERTEX,fragmentShader:FRAGMENT});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='river-impact-splash';mesh.userData.waterObstacle=false;
  mesh.renderOrder=3;mesh.frustumCulled=false;mesh.visible=false;
  const viewport=new THREE.Vector4();
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    renderer.getCurrentViewport(viewport);
    material.uniforms.uPixel.value=2/Math.max(1,viewport.w*camera.projectionMatrix.elements[5]);
  };

  // The hydraulic runout continues under the sea, not its surface spray.
  const emitters=sources.filter(({o})=>fluid?.index?.estuaryAt?.(o.x,o.z)?.seaMix!==1);
  let vertices=0,indices=0,last,snapshot,nearby=emitters;
  function quad(i,stride) {
    index.array[indices++]=i;index.array[indices++]=i+1;index.array[indices++]=i+stride;
    index.array[indices++]=i+stride;index.array[indices++]=i+1;index.array[indices++]=i+1+stride;
  }
  // Strokes entrain small air pockets just under the surface. Each takes
  // the local velocity after its initial kick, with no fictitious stone.
  let sequence=0;
  function stroke(x,z,level,vx,vz,strength,slope=0,dx=0,dz=0,coast=null,startY=null){
    if(last===undefined||strength<=0||!Number.isFinite(x+z+level+vx+vz+strength))return;
    const o={x,z,dx,dz,r:1,ground:level-1};
    const source={o,level,slope,coast,startY};
    for(let i=0;i<Math.ceil(5*strength);i++){
      const seed=++sequence*37,angle=hash(seed)*6.2832,r=.04+.17*hash(seed+1);
      const u=Math.cos(angle),v=Math.sin(angle);
      if(swimmers.length>=MAX_POCKETS)swimmers.shift();
      swimmers.push({source,time:last,origin:{x:x+u*r,z:z+v*r},strength,
        d:{vx:vx*.2+u*.68,vz:vz*.2+v*.68,flight:0,life:.42+.55*hash(seed+2),
           cloudScale:(startY==null?.012:.017)+.017*hash(seed+3),pattern:patterns[sequence%patterns.length]}});
    }
  }
  function drawBubble(event,d,t,alpha){
    const {source,origin}=event,{o}=source;
    if(t>=d.life||d.popped)return;
    if(!d.pocket){
      d.pocket={x:origin.x+d.vx*d.flight,z:origin.z+d.vz*d.flight,age:0};
    }
    const b=d.pocket,dt=t-b.age;
    const {slope}=source;
    // The previous landing sample is also this step's departure sample.
    const q=b.state??(source.coast?null:fluid?.sample(b.x,b.z,source.level-slope*((b.x-o.x)*o.dx+(b.z-o.z)*o.dz))),w=q?.weight??0;
    // Newly entrained air retains a little tangential momentum, then
    // follows the local current, including eddies and flow reversals.
    const slip=1-Math.exp(-t/.09);
    const {x:vx,z:vz}=source.coast?.flowAt(b.x,b.z) ?? (event.strength!==undefined ? {x:(q?.u??0)*w,z:(q?.v??0)*w} : stoneVelocity({
      x:(q?.u??0)*w+o.dx*o.speed*(1-w),z:(q?.v??0)*w+o.dz*o.speed*(1-w)
    },b.x-o.x,b.z-o.z,o.r*.8));
    b.x+=dt*(d.vx+(vx-d.vx)*slip);b.z+=dt*(d.vz+(vz-d.vz)*slip);b.age=t;
    const level=source.level-slope*((b.x-o.x)*o.dx+(b.z-o.z)*o.dz);
    const state=b.state=source.coast?null:fluid?.sample(b.x,b.z,level);
    const y=source.coast?source.coast.surfaceAt(b.x,b.z,level):level+(state?.height??0)*(state?.weight??0);
    const distance=Math.hypot(b.x-o.x,b.z-o.z)/o.r;
    const ground=source.coast?fluid.ground.height(b.x,b.z):fluid?.renderBed?.(b.x,b.z,level)??fluid?.ground?.height?.(b.x,b.z)??o.ground;
    const rise=source.startY==null?null:source.startY+t*.68;
    if(distance>=3.85||ground>=y||rise!=null&&(rise>=y||rise<=ground)){
      d.popped=true;return;
    }
    const f=t/d.life;
    const visibility=alpha*(1-smooth((distance-3.1)/.75))*smooth((y-ground)/.09);
    if(visibility<.01)return;
    // The cloud spreads over a few centimetres on the local water plane.
    // Use the same slip velocity and wet/dry boundary as its parent.
    const spread=Math.min(.14*o.r,d.cloudScale*(1.85+2.7*f));
    for(const bead of d.pattern){
      const age=(f-bead.start)/(bead.end-bead.start);
      if(age<=0||age>=1)continue;
      const A=visibility*smooth(age/.16)*(1-smooth((age-.61)/.39));
      if(A<.01)continue;
      const r=d.cloudScale*bead.size*(.76+.24*smooth(age/.18));
      const dx=bead.x*spread,dz=bead.z*spread;
      const height=rise==null?y-slope*(dx*o.dx+dz*o.dz)+r*.48:Math.min(y,rise+dz*.8);
      quad(vertices,2);
      for(let k=0;k<4;k++){
        pos.setXYZ(vertices,b.x+dx,height,b.z+dz);
        packet.setXYZW(vertices,k%2*2-1,k<2?-1:1,A,-r);
        vel.setXYZ(vertices,vx,0,vz);vertices++;
      }
    }
  }
  function drawBurst(event,time,fade) {
    const {origin:p,vx,vy,vz,nx,nz,width,power,drops,phase}=event;
    const age=time-event.time, flight=2*vy/G;
    const alpha=fade*Math.sqrt(power);
    const sheet=alpha*(1-smooth((age/flight-.41)/.71))*smooth(age/(flight*.35));
    if(sheet>.01){
      for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
        const u=col/(COLS-1)*2-1,v=row/(ROWS-1);
        const ripple=Math.sin(phase+u*5+v*2);
        const t=v*Math.min(age,flight*.62)*(1-.31*u*u+.09*ripple);
        const edge=u*width*(event.face ? .22+v*(.78+.14*ripple) : .35+.65*v);
        pos.setXYZ(vertices,p.x+vx*t+nz*edge,p.y+t*(vy-.5*G*t),p.z+vz*t-nx*edge);
        packet.setXYZW(vertices,u,v,sheet*(event.face ? .33+.37*v+.16*ripple : .29+.32*v+.12*ripple),0);
        if(col<COLS-1&&row<ROWS-1)quad(vertices,COLS);
        vertices++;
      }
    }
    for(const d of drops){
      const t=age-d.delay;
      if(t<0)continue;
      if(t>d.flight){drawBubble(event,d,t-d.flight,alpha);continue;}
      const y=t*(d.vy-.5*G*t);
      const f=t/d.flight;
      const A=alpha*d.alpha*smooth(f/.17)*(1-smooth((f-.73)/.27));
      if(A<.01)continue;
      quad(vertices,2);
      for(let k=0;k<4;k++){
        pos.setXYZ(vertices,p.x+t*d.vx,p.y+y,p.z+t*d.vz);
        packet.setXYZW(vertices,k%2*2-1,k<2?-1:1,A,d.r);
        vel.setXYZ(vertices,d.vx,d.vy-G*t,d.vz);vertices++;
      }
    }
  }
  function update(position,time) {
    const reset=last===undefined||time<last||time-last>1;
    if(reset)active.length=swimmers.length=0;
    const dt=reset?0:time-last;last=time;
    if(fluid?.publishedScene!==snapshot){
      snapshot=fluid?.publishedScene;
      nearby=emitters.concat(bankContacts(fluid));
    }
    for(const source of nearby){
      const {o,level,stone,i}=source;
      const d2=(position.x-o.x)**2+((position.y??level)-level)**2+(position.z-o.z)**2;
      if(d2>=RANGE*RANGE){
        if(stone&&source.wet!==level){source.wet=level;stone.setX(i,level-source.base);stone.needsUpdate=true;}
        source.next=0;source.fade=0;continue;
      }
      source.fade=1-smooth((Math.sqrt(d2)-36)/(RANGE-36));
      // Interpolate velocity outside the footprint, not in a solid grid cell.
      const reach=o.r+.75*(fluid?.cell??1),x=o.x-o.dx*reach,z=o.z-o.dz*reach;
      const state=fluid?.sample(x,z,level+source.slope*reach), weight=state?.weight??0;
      let vx=o.dx*o.speed*(1-weight)+(state?.u??0)*weight;
      let vz=o.dz*o.speed*(1-weight)+(state?.v??0)*weight;
      let speed=Math.hypot(vx,vz);
      const currentLevel=surface(fluid,source,o.x-o.dx*o.r,o.z-o.dz*o.r)-source.slope*o.r;
      // The wetted band rises on contact and recedes more slowly than the water.
      const wet=Math.max(currentLevel,source.wet-dt*.042);
      if(stone&&wet!==source.wet){source.wet=wet;stone.setX(i,wet-source.base);stone.needsUpdate=true;}
      if(reset||!source.next)source.next=time+.17*hash(o.seed);
      if(time<source.next||active.length>=BURSTS)continue;
      // A bend or reversal can put the nominal probe in the wake.
      // Confirm the current on the incident side before tracing the hit.
      const alignment=speed>0?(vx*o.dx+vz*o.dz)/speed:1;
      if(weight>.5&&alignment<.92){
        const up=fluid.sample(o.x-vx/speed*reach,o.z-vz/speed*reach,level+source.slope*reach*alignment);
        if(up?.weight>.5&&up.u*vx+up.v*vz>0){
          vx=up.u;vz=up.v;speed=Math.hypot(vx,vz);
        }
      }
      const power=smooth((speed-.59)/1.73);
      if(power<.015)continue;
      const seed=o.seed*107+source.sequence++*151,rand=n=>hash(seed+n);
      // Keep the fractional launch time on a slow frame. Never catch up
      // a backlog of missed events in a single flash after a stall.
      const at=Math.max(time-Math.min(dt,.05),source.next);
      const burst=launch(source,fluid,at,vx/speed,vz/speed,speed,power,rand);
      source.next=at+(burst?(.64+.61*rand(1))/(.53+(burst.face?13.4:11.4)*burst.power**2.34*o.r):.21);
      if(burst)active.push(burst);
    }
    vertices=indices=0;
    for(let i=active.length-1;i>=0;i--){
      const event=active[i];
      if(!event.source.fade||time-event.time>event.lifetime){active.splice(i,1);continue;}
      const {face,flank}=event,age=time-event.time;
      if(face&&age<face.lifetime)drawBurst(face,time,event.source.fade);
      if(flank&&age<flank.lifetime)drawBurst(flank,time,event.source.fade);
    }
    for(let i=swimmers.length-1;i>=0;i--){
      const event=swimmers[i],t=time-event.time;
      if(t>event.d.life||event.d.popped){swimmers.splice(i,1);continue;}
      drawBubble(event,event.d,t,.48+.52*event.strength);
    }
    geometry.setDrawRange(0,indices);mesh.visible=indices>0;
    if(indices)for(const attribute of [pos,packet,vel,index]){
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,attribute===index?indices:vertices*attribute.itemSize);
      attribute.needsUpdate=true;
    }
  }
  return {mesh,update,stroke,dispose(){geometry.dispose();material.dispose();active.length=swimmers.length=0;}};
}
