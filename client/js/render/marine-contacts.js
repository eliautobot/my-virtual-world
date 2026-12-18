// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Box3, Euler, Quaternion, Vector3 } from 'three';

// Swimmer-only colliders. Never plant these in ReefSolids: animals probe
// the reef while steering and would see their own bodies as obstructions.
const {max,min,sqrt}=Math;
const a=new Vector3(), b=new Vector3(), euler=new Euler(), rotation=new Quaternion();
const podRadius={orca:.104,bluewhale:.068,spinner:.063};
const fishRadius={coelacanth:.136,oarfish:.035,chimaera:.112,sunfish:.19,whale:.14,hammerhead:.11,marlin:.087,bluemarlin:.087,ghostmarlin:.087};
const wild=new Set(['shark','marlin','manta','whale','dolphin','sea-turtle']);
const pelagic=new Set(['blacktip','bullshark','hammerhead','bluemarlin','ghostmarlin','yellowfin','abyssalsquid']);

// Cache the flexible parts once per loaded skeleton. After rendering,
// matrixWorld already includes the current tail beat, curl or claw pose.
function joints(root,kind){
  const links=[];
  root.traverse(o=>{
    if(!o.isBone || !o.parent.isBone)return;
    const name=o.name;
    let r=0;
    if(kind==='squid' && /^(Brachium|Club)\d{4}$/.test(name)){
      const i=+name.slice(-2);
      if(i)r=name.startsWith('Club') ? .14 : .29-.027*i;
    }else if(kind==='crab'){
      if(/^(Carpus|Propodus|Dactyl)/.test(name))r=.29;
      if(/^(Wrist|Manus|Pollex)/.test(name))r=name.startsWith('Pollex') ? .56 : .38;
    }else if(/^Caudal\d\d$/.test(name)){
      const i=+name.slice(-2);
      if(i)r=(kind==='orca' ? .092 : kind==='spinner' ? .06 : .073)*(1-.078*i);
    }else if(kind==='moray' && /^Wave\d\d$/.test(name)){
      const i=+name.slice(-2);
      if(i)r=.055-.00185*i;
    }
    if(r)links.push({parent:o.parent,child:o,r});
  });
  return links;
}

// One short-lived view per swimmer, reused synchronously. Broad-phase
// the entire swept swimmer once, not each of its seven rotating probes.
class Sweep {
  bounds=new Box3();
  near=[];
  select(parts,from,to,height){
    this.bounds.makeEmpty().expandByPoint(from).expandByPoint(to).expandByScalar(1.12*height+.28);
    this.near.length=0;
    this.travel=0;
    for(const c of parts)if(this.bounds.intersectsBox(c.box)){
      this.near.push(c);
      this.travel=max(this.travel,c.travel);
    }
    return this.near.length?this:null;
  }
  at(t){
    for(const c of this.near){
      c.p.lerpVectors(c.prevA,c.a,t);
      c.axis.lerpVectors(c.prevB,c.b,t).sub(c.p);
      c.inv=1/(c.axis.lengthSq()||1);
    }
  }
  nearest(x,y,z,range,out){
    out.object=null;
    let best=range;
    for(const c of this.near){
      const d=c.axis;
      let u=x-c.p.x,v=y-c.p.y,w=z-c.p.z;
      const t=max(0,min(1,(u*d.x+v*d.y+w*d.z)*c.inv));
      u-=t*d.x;v-=t*d.y;w-=t*d.z;
      const dist=sqrt(u*u+v*v+w*w);
      if(dist-c.r>=best)continue;
      best=dist-c.r;
      // A streamed-in axis through the torso has no unique normal.
      if(dist<1e-7){
        const len=sqrt(d.x*d.x+d.z*d.z);
        out.x=len?d.z/len:1;out.y=0;out.z=len?-d.x/len:0;
      }else{
        out.x=u/dist;out.y=v/dist;out.z=w/dist;
      }
      out.object=c;
    }
    return best;
  }
}

export class MarineContacts {
  parts=[];
  jaws=[];
  cache=new WeakMap();
  query=new Sweep();
  frame=0;
  get count(){return this.parts.length;}
  sweep(from,to,height=1){return this.query.select(this.parts,from,to,height);}

  // Keep endpoints by animal, not by draw order. A newly arrived animal
  // or a reused pod slot across the bay must not sweep the whole ocean.
  begin(owner,pos,q,scale){
    let body=this.cache.get(owner);
    if(!body)this.cache.set(owner,body={parts:[]});
    this.body=body;this.index=0;this.pos=pos;this.q=q;this.scale=scale;
  }
  capsule(start,end,r){
    if(!(r>0) || !Number.isFinite(start.x+start.y+start.z+end.x+end.y+end.z+r))return;
    const c=this.body.parts[this.index++]??={
      a:new Vector3(),b:new Vector3(),prevA:new Vector3(),prevB:new Vector3(),
      p:new Vector3(),axis:new Vector3(),box:new Box3()
    };
    const travel=c.frame===this.frame-1?max(c.a.distanceTo(start),c.b.distanceTo(end)):0;
    c.travel=travel<1.65?travel:0;
    c.prevA.copy(c.travel?c.a:start);c.prevB.copy(c.travel?c.b:end);
    c.a.copy(start);c.b.copy(end);c.r=r;c.frame=this.frame;
    c.box.makeEmpty().expandByPoint(c.prevA).expandByPoint(c.prevB)
      .expandByPoint(start).expandByPoint(end).expandByScalar(r);
    this.parts.push(c);
  }
  // Offset and radius in model space, or fractions of total length.
  local(x,y,z,X,Y,Z,r){
    a.set(x,y,z).multiplyScalar(this.scale).applyQuaternion(this.q).add(this.pos);
    b.set(X,Y,Z).multiplyScalar(this.scale).applyQuaternion(this.q).add(this.pos);
    this.capsule(a,b,r*this.scale);
  }
  rig(root,kind,scale){
    if(!root.visible || !(scale>0))return;
    this.begin(root,root.position,root.quaternion,scale);
    const links=this.body.links??=joints(root,kind);
    if(kind==='octopus'){
      // Head and eye lobes are broader than the waist. The back of
      // the mantle extends another two metres behind the cranium.
      this.local(0,-.16,.31,0,.12,-.72,1.49);
      this.local(-.66,.18,.38,.66,.18,.38,.99);
      this.local(0,.27,-1.29,0,.57,-2.37,1.43);
      // Arm samples already include the full rig transform. Only the
      // tapered skin radius is still in local metres.
      let index=0;
      for(const arm of root.userData.arms??[]){
        for(let i=1;i<arm.length;i++)
          this.capsule(arm[i-1],arm[i],scale*(.4-.35*(i-.5)/(arm.length-1)));
        const tip=root.userData.armTips?.[index++];
        if(tip)this.capsule(arm.at(-1),tip,.052*scale);
      }
    }else if(kind==='crab'){
      const y=root.userData.detail==='local' ? .18 : 1.98;
      this.local(-1.24,y,0,1.24,y,0,1.31);
      this.local(0,y,-1,0,y,1,1.09);
    }else if(kind==='squid'){
      if(root.userData.detail==='local')this.local(0,0,-6.04,0,0,-.72,1.1);
      else{
        this.local(0,0,-.88,0,0,6.28,1.39);
        this.local(0,0,6.23,0,0,9.4,.81);
      }
    }else if(kind==='angler'){
      this.local(0,-.16,.34,0,-.19,1.94,1.47);
      this.local(0,-.17,-1.61,0,-.17,.1,.68);
    }else if(kind==='moray'){
      this.local(0,0,links.length ? .31 : -.34,0,0,.44,.054);
    }else{
      const r=podRadius[kind]??.078;
      this.local(0,0,links.length ? .024 : -.21,0,0,.286,r);
      this.local(0,0,.28,0,0,.445,r*.68);
    }
    for(const {parent,child,r} of links)
      this.capsule(a.setFromMatrixPosition(parent.matrixWorld),b.setFromMatrixPosition(child.matrixWorld),r*scale);
  }
  fish(m,kind,size,coastal=false){
    if(!(size>.62))return;
    // Coastal assets face +X. The reef and deep-water meshes face +Z.
    const yaw=coastal?m.yaw+Math.PI/2:m.yaw;
    euler.set(coastal?-m.pitch:(m.posePitch??m.pitch),yaw,coastal?m.roll:(m.poseBank??m.bank),'YXZ');
    this.begin(m,m,rotation.setFromEuler(euler),size);
    // Record the jaws, not the whole body. The swimmer can brush past a tail unharmed.
    if (kind==='shark' || kind==='blacktip' || kind==='bullshark' || kind==='hammerhead') {
      const head = this.body.jaws ??= new Vector3();
      head.set(0,kind==='bullshark'?-.05*size:0,.43*size).applyQuaternion(rotation).add(m);
      head.reach = Math.min(.95,.51+size*.084);
      this.jaws.push(head);
    }
    if(kind==='sunfish'){
      this.local(0,-.18,.08,0,.18,.08,.16);
      this.local(0,0,-.31,0,0,.31,.164);
      this.local(0,-.58,-.16,0,.59,-.16,.063);
    }else if(kind==='ray'||kind==='manta'){
      const reef=kind==='ray',span=reef ? .63 : .43;
      this.local(0,0,reef?-.23:-.06,0,0,.31,.105);
      for(const side of [-1,1])this.local(0,0,.16,side*span,0,reef?-.23:.09,.073);
    }else if(kind==='hammerhead' && Number.isFinite(m.pulse)){
      // Same tangent field as the painted model, +Z forward in the sea.
      // The hammer moves with the shoulder; the hindbody tapers in the turn.
      const beat=m.pulse,power=m.effort||0,turn=m.bend||0;
      const angle=.043*Math.sin(beat+.65)*(.49+power);
      const s=Math.sin(angle),c=Math.cos(angle);
      const x=.229*s,z=.206+.229*c;
      this.local(x-.185*c,0,z+.185*s,x+.185*c,0,z-.185*s,.056);
      this.local(0,0,.206,.156*s,0,.206+.156*c,.105);
      let u=0,v=.206;
      for(let i=0;i<6;i++){
        const d=.113*(i+.5),f=d/.81;
        const phi=angle+f*f*(3-2*f)*((.34+.4*power)*Math.sin(beat-4.25*d)-turn*.66)-.075*turn*d;
        const X=u-.113*Math.sin(phi),Z=v-.113*Math.cos(phi);
        this.local(u,0,v,X,0,Z,max(.029,.118-d*d*.245));
        u=X;v=Z;
      }
    }else if(kind==='abyssalsquid'){
      this.local(0,0,-.08,0,0,.31,.107);
      this.local(0,0,-.32,0,0,-.08,.08);
    }else if(kind==='sea-turtle'){
      this.local(0,.08,-.23,0,.08,.33,.245);
    }else if(kind==='streamer'){
      this.local(0,0,-.43,0,0,.46,.047);
    }else{
      const y=kind==='bullshark'?-.05:0;
      const r=fishRadius[kind]??.115;
      this.local(0,y,-.16,0,y,.36,r);
      this.local(0,y,-.4,0,y,-.13,r*.56);
      if(kind==='hammerhead')this.local(-.185,0,.435,.185,0,.435,.056);
    }
  }
  update(life,t){
    this.frame++;
    this.parts.length=0;
    this.jaws.length=0;
    if(!life.group.visible || life.level==='off')return;
    for(const [kind,o] of Object.entries(life.expedition.giants))this.rig(o,kind,o.scale.x);
    for(const [kind,slot] of life.passage.pool.species){
      for(let i=0;i<slot.used;i++){
        const o=slot.members[i].root;
        this.rig(o,kind,o.scale.x*(kind==='angler'?1:slot.span));
      }
    }
    for(const m of life.school.members){
      if(m.net || m.taken || t<m.until)continue;
      if(m.name?.startsWith('slope:') && m.swam===t && ['sunfish','chimaera','oarfish','coelacanth'].includes(m.id)){
        this.fish(m,m.id,m.length*m.fade);
      }else if(m.name==='ray'||m.name==='streamer'){
        if(m.swam===t)this.fish(m,m.name,m.scale*m.fade);
      }else if(pelagic.has(m.id) && (m.drawn===t || m.swam===t) && life.expedition.models.draws.get(m.id)){
        // A loaded animal behind the camera still swims. Unrequested,
        // loading and failed assets have no draw record to collide with.
        this.fish(m,m.id,m.length*m.fade);
      }
    }
    // Also cover the original surface wildlife (including the non-school
    // whale and dolphin routes); do not double-register their nav proxies.
    const groups=life.app.wildlife?.groups;
    if(groups)for(const g of groups.values()){
      if(!wild.has(g.sp.id) || !(g.fade>0))continue;
      for(const m of g.members){
        if(m.hide || Math.abs(m.x-life.x)>90 || Math.abs(m.z-life.z)>90)continue;
        const size=m.length??g.sp.size*(.85+.3*m.r[3]);
        this.fish(m,g.sp.id,size*g.fade*(m.nav?.fade??1),true);
      }
    }
  }
}
