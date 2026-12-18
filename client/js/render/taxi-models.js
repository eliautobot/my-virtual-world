// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { taxiGlass } from './cabin-glass.js';
import { roadShadows } from './vehicle-light.js';
import { SERVICES } from '../../../shared/robotaxi.js';

// Seat numbers are the server's CarSeats numbers. Position zero is deliberately
// absent: no model has a wheel, a driver's position or a vacant driver avatar.
export const taxiAssets=SERVICES.map((s,i)=>({
  radius:s.L*.6,beamLength:2,
  cockpit:{kind:s.n,name:s.name,taxi:true,eye:[0,i?1.5:1.15,-.25],aim:[0,i?1.47:.895,1.25]},
  seats:[null,...Array.from({length:s.seats},(_,n)=>({role:'passenger',...i?
    {x:(n%3-1)*.639,top:.78,floor:.323,lining:2.215,back:-1.36,tilt:-.14,reverse:n>=3}:
    {x:n?.333:-.333,top:.50,floor:.309,lining:1.32,back:-.37,tilt:-.24}}))]
}));
const library=new Map(), Z=new T.Vector3(0,0,1), extra=new T.Quaternion();
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
function part(decoder,[far,id,mat,pivot,n,l,a,b],van) {
  const v=new Uint8Array(12*n), d=new DataView(v.buffer), indices=new Uint16Array(l);
  decoder.decodeVertexBuffer(v,n,12,bytes(a));
  decoder.decodeIndexBuffer(new Uint8Array(indices.buffer),l,2,bytes(b));
  const pos=new Float32Array(3*n),normal=new Int8Array(3*n),color=new Uint8Array(3*n);
  for(let i=0,k=0;i<n;i++) for(let j=0;j<3;j++,k++) {
    pos[k]=d.getInt16(12*i+2*j,true)/5000;
    normal[k]=d.getInt8(12*i+6+j);
    color[k]=Math.round(255*(v[12*i+9+j]/255)**2.2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos,3));
  g.setAttribute('normal',new T.BufferAttribute(normal,3,true));
  g.setAttribute('color',new T.BufferAttribute(color,3,true));
  g.setIndex(new T.BufferAttribute(indices,1));
  const props={vertexColors:true,side:T.DoubleSide}, glass=mat==='glass';
  const material=mat==='light'?new T.MeshBasicMaterial(props):new T.MeshStandardMaterial({...props,
    metalness:glass?.1:.27,roughness:glass?.17:.4,transparent:glass,depthWrite:!glass,opacity:glass?.46:1});
  if(glass && !far) taxiGlass(material,van,pivot);
  const mesh=new T.Mesh(g,material); mesh.name=id; mesh.position.fromArray(pivot);
  mesh.userData.pivot=pivot;
  if (!glass && mat!=='light' && !far) roadShadows(mesh,true);
  else mesh.castShadow=mesh.receiveShadow=false;
  return mesh;
}
function get(name) {
  if (!library.has(name)) {
    const entry={}; library.set(name,entry);
    entry.ready=Promise.all([import('three/addons/libs/meshopt_decoder.module.js'),
      name==='robovan'?import('./robovan-mesh.js'):import('./cybercab-mesh.js')]).then(async ([{MeshoptDecoder:D},file])=>{
      await D.ready;
      const group=new T.Group(); group.name=name;
      for(const row of file.default) if(row[0]) entry.far=part(D,row); else group.add(part(D,row,name==='robovan'));
      entry.group=group;
    }).catch(e=>console.warn('Taxi model unavailable',name,e));
  }
  return library.get(name);
}
const screenPlane=new T.PlaneGeometry(1,1);
function panels(group) {
  const van=group.name==='robovan', canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=van?188:274;
  const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas); map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map,toneMapped:false});
  for (const end of van?[1,-1]:[1]) {
    const panel=new T.Mesh(screenPlane,mat);
    panel.position.set(0,van?1.833:.763,van?1.764*end:.438);
    panel.scale.set(van?.868:.49,van?.319:.262,1);
    panel.rotation.set(van?0:.162,end===1?Math.PI:0,0);
    group.add(panel);
  }
  let last;
  return (label)=>{
    if(last===label)return;
    last=label;
    ctx.fillStyle='#0b1621'; ctx.fillRect(0,0,512,canvas.height);
    ctx.fillStyle='#f6cc86'; ctx.font='bold 22px sans-serif';
    ctx.fillText(van?'R O B O V A N':'C Y B E R C A B',30,46);
    ctx.fillStyle='white';ctx.font='bold 37px sans-serif';ctx.fillText(label,30,canvas.height*.58,452);
    ctx.strokeStyle='#49dabe';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(36,canvas.height-32);
    ctx.lineTo(196,canvas.height-32);ctx.lineTo(224,canvas.height-58);ctx.lineTo(478,canvas.height-58);ctx.stroke();
    map.needsUpdate=true;
  };
}
const clamp=x=>Math.min(1,Math.max(0,x));
function animate(group,v,spin,steer) {
  const van=group.name==='robovan', open=van?clamp(v*1.65):v;
  for(const m of group.children) {
    const id=m.name;
    if(id.startsWith('Wheel_')) m.rotation.set(spin,id.startsWith('Wheel_Front_')?steer:0,0,'YXZ');
    if(id.startsWith('Slide_')) m.position.set(-.098*clamp(open*4),0,(id==='Slide_front'?1:-1)*.619*open);
    if(id==='Access_ramp') {
      const r=clamp((v-.62)/.38);
      m.scale.x=.002+.998*r; m.rotation.z=.181*clamp(r/.41);
    }
    if(id.startsWith('Door_')) {
      const s=id==='Door_R'?-1:1;
      m.position.fromArray(m.userData.pivot);
      m.position.x+=s*.126*v;m.position.y+=.032*v;m.position.z+=.02*v;
      m.rotation.set(1.08*v,-s*.625*v,-s*.166*v,'ZYX');
      m.quaternion.multiply(extra.setFromAxisAngle(Z,s*.365*v));
    }
  }
}

// Reuse the same decoded geometry across live and simulated rides. Far cars
// share one draw per shape. A nearby car gets its own sliding panels and screen.
export class TaxiModels {
  constructor(parent) {
    this.group=new T.Group();this.group.name='autonomous-taxis';parent.add(this.group);
    this.far=new Map();this.pool=[];this.frame=0;
  }
  // Match the glazings, solid shell, lights and distant instancing
  // without requesting either compressed model. Keep both glass passes
  // ready until main's periodic single-pass sweep reaches the real taxi.
  warm(standIns, out) {
    const props = { vertexColors: true, side: T.DoubleSide };
    const shell = new T.Mesh(undefined, new T.MeshStandardMaterial(props));
    roadShadows(shell, true);
    const glass = new T.MeshStandardMaterial({ ...props, transparent: true, depthWrite: false });
    glass.userData.twoPass = true;
    taxiGlass(glass, false, [0, 0, 0]);
    standIns(shell.material, {}, out);
    for (const mat of [new T.MeshBasicMaterial(props), glass]) standIns(mat, { cast: false, receive: false }, out);
    standIns(new T.MeshStandardMaterial(props), { instanced: true, cast: false, receive: false }, out);
  }
  begin() {
    this.frame++;this.now=performance.now();
    for(const mesh of this.far.values())mesh.count=0;
    for(const record of this.pool)record.root.visible=false;
  }
  show(name,key,matrix,far,spin,open,label) {
    const model=get(name);
    if(!model.group)return;
    if(far) {
      let im=this.far.get(name);
      if(!im) {
        im=new T.InstancedMesh(model.far.geometry,model.far.material,576);
        im.count=0;im.frustumCulled=false;im.instanceMatrix.setUsage(T.DynamicDrawUsage);
        this.far.set(name,im);this.group.add(im);
      }
      if(im.count<576)im.setMatrixAt(im.count++,matrix);
      return;
    }
    let r=this.pool.find(q=>q.key===key && q.root.name===name);
    if(!r) {
      r=this.pool.find(q=>q.root.name===name && q.last<this.frame-1);
      if(!r) {
        const root=model.group.clone();root.matrixAutoUpdate=false;this.group.add(root);
        r={root,display:panels(root)};this.pool.push(r);
      }
      r.key=key;r.open=Number(open);r.at=this.now;r.last=-1;r.steer=0;
    }
    // Both the resident and network stream provide the same +Z-forward
    // matrix. Turn the front wheels by the bend actually travelled, without
    // another packet. Reset pooled cars and never steer during a stationary wait.
    const a=r.root.matrix.elements,b=matrix.elements;
    const ds=Math.hypot(b[12]-a[12],b[14]-a[14]);
    if(r.last!==this.frame-1 || ds>3 || open) r.steer=0;
    else if(ds>.001) {
      const bend=(b[8]*a[10]-b[10]*a[8])/ds, van=name==='robovan';
      const lock=van?.31:.40, angle=Math.atan(bend*(van?4.614:2.849));
      r.steer+=(Math.max(-lock,Math.min(lock,angle))-r.steer)*(1-Math.exp(-ds/.45));
    }
    r.root.visible=true;r.last=this.frame;r.root.matrix.copy(matrix);r.root.matrixWorldNeedsUpdate=true;
    const step=(this.now-r.at)/1300;
    r.open+=Math.max(-step,Math.min(step,Number(open)-r.open));r.at=this.now;
    animate(r.root,r.open*r.open*(3-2*r.open),spin,r.steer);
    r.display(label || (open?'Welcome aboard':'In service'));
    return r.root;
  }
  end() {
    for (const mesh of this.far.values())if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
  }
}
