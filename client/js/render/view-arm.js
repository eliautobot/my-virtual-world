// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One continuous wrist-to-shoulder surface, in the palm's rolling frame.
// The wrist and its sockets never move to accommodate the elbow.
import * as THREE from 'three';
import { characterArm } from './character-arm.js';
import { viewPart } from './pelagic-art.js';
import { pelagicMaterial,handMaterial } from './pelagic-material.js';

const hidden=new THREE.MeshBasicMaterial({visible:false});
const V=THREE.Vector3, Q=THREE.Quaternion;
const {min,max,cos,sin,PI}=Math;
const {clamp,lerp}=THREE.MathUtils;
const N=24, back=new V(0,0,-1);
const circle=Array.from({length:N},(_,i)=>[cos(i*2*PI/N),sin(i*2*PI/N)]);
// Station (wrist=0, elbow=1, shoulder=2), radial and transverse widths
// in mm. Narrow wrist, paired forearm bellies, elbow groove and biceps.
const profile=[
  [-.12,21,29],[-.075,26,34],[-.03,28,36],[0,29,36],[.04,30,36],
  [.08,31,35],[.12,32,35],[.16,33,36],[.2,34,37],[.25,35,38],
  [.31,37,40],[.38,39,42],[.45,42,44],[.52,45,46],[.6,47,48],
  [.68,48,49],[.75,47,48],[.81,45,46],[.87,42,44],[.92,40,43],
  [.97,40,44],[1,41,45],[1.04,41,44],[1.08,42,45],[1.14,45,48],
  [1.2,49,52],[1.3,53,56],[1.4,55,58],[1.5,56,58],[1.6,57,59],
  [1.64,58,60],[1.68,59,61],[1.75,61,63],[1.87,62,64],[2,64,66]
];

// A swatch change can fall anywhere from the wrist to a short sleeve.
// Add a pair of edges there so the cloth has a hem, not a gradient.
const rings=profile.slice();
for(let k=0;k<20;k++){
  const t=k/10;
  if(!k)continue;
  const i=profile.findIndex(([u])=>u>=t);
  const [a,x,y]=profile[i-1],[b,X,Y]=profile[i];
  const f=(t-a)/(b-a);
  for(const offset of [-.009,0]){
    if(!profile.some(([u])=>Math.abs(u-t-offset)<.005))
      rings.push([t+offset,lerp(x,X,f),lerp(y,Y,f)]);
  }
}
rings.sort((a,b)=>a[0]-b[0]);

function mesh(){
  const g=new THREE.BufferGeometry(),idx=[];
  for(const key of ['position','normal','color','aCoat']){
    const a=new THREE.BufferAttribute(new Float32Array(N*rings.length*3),3);
    if(key==='position'||key==='normal')a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(key,a);
  }
  for(let i=1;i<rings.length;i++)for(let j=0;j<N;j++){
    const a=i*N+j,b=i*N+(j+1)%N;
    idx.push(a-N,a,b,b,b-N,a-N);
  }
  g.setIndex(idx);
  const sleeve=new THREE.Mesh(g,pelagicMaterial());
  sleeve.name='pelagic-sleeve';
  sleeve.frustumCulled=false;
  return sleeve;
}

function paint(sleeve,look,sign,widths){
  const {kit}=look,deep=kit==='deep';
  const {color,aCoat}=sleeve.geometry.attributes;
  const swatch=new THREE.Color();
  const contrast=(c,h)=>Math.max(...[0,8,16].map(s=>Math.abs((c>>s&255)-(h>>s&255))));
  const hem=look.dyes?.findIndex(c=>contrast(c,look.skin)>35)??-1;
  const start=hem<0?3:hem*.1;
  for(let i=0;i<rings.length;i++){
    const [t]=rings[i];
    const cloth=kit||t>=start-1e-6;
    const dye=cloth?look.dyes?.[clamp(Math.floor(t*10+.00001),0,19)]:look.skin;
    swatch.setHex(dye??0);
    const fold=t-start;
    const crease=Math.exp(-((t-1)**2)*56);
    widths[i]=kit?(deep?1.13:1.06):cloth?1.13+.07*Math.exp(-fold*26)+crease*.04*sin(t*70):1;
    if(!kit&&cloth&&fold<.02)swatch.multiplyScalar(.7);
    for(let j=0;j<N;j++){
      const k=i*N+j;
      if(kit){
        const outside=sign*circle[j][0]>0;
        let c=outside?0x363e40:deep?0x2b3336:0x2a383a;
        if(t>=.87&&t<=1.14)c=outside?0x283135:0x141e21;
        if(j===0||j===N/2)c=0x1e2729;
        if(t===1.6||t===1.64)c=deep?0xc45a2e:0x328886;
        if(t===1.68)c=deep?0xdf8954:0x77b7af;
        swatch.setHex(c);
      }
      color.setXYZ(k,swatch.r,swatch.g,swatch.b);
      aCoat.setXYZ(k,cloth?.81:.64,0,kit?1:cloth?0:-1);
    }
  }
  color.needsUpdate=aCoat.needsUpdate=true;
}

export function viewArm(parent,sign,hands){
  const sleeve=mesh(),cuff=viewPart(sign<0?'cuff':'band');
  const widths=[],original=hands.map(([hand])=>hand.geometry);
  const a=sleeve.geometry.attributes.position;
  const elbow=new V(),upper=new V(),axis=new V(),point=new V(),centre=new V();
  const turn=new Q(),inverse=new Q();
  let current,skin,native;
  const relative=new Q();
  cuff.scale.set(.86,.86,1);
  parent.add(sleeve,cuff);
  function dress(appearance){
    if(appearance.model){
      if(current!==appearance){
        native?.dispose();
        native=characterArm(appearance,sign);
        current=appearance;
        sleeve.material=hidden;
        sleeve.add(native.mesh);
      }
      cuff.visible=false;
      hands[0][0].visible=false;
      return;
    }
    if(native){
      native.dispose();
      native=null;
      sleeve.material=pelagicMaterial();
      hands[0][0].visible=true;
    }
    const look=appearance.kit?appearance:sign<0?appearance.left:appearance.right;
    cuff.visible=!!look.kit;
    if(current===look)return;
    current=look;
    paint(sleeve,look,sign,widths);
    if(!look.kit){
      skin??=handMaterial();
      skin.color.setHex(look.skin);
    }
    hands.forEach(([hand,bare],i)=>{
      hand.geometry=look.kit?original[i]:bare();
      hand.material=look.kit?pelagicMaterial():skin;
    });
  }

  function update(appearance,shoulder,length=.26,grasp=1,handRotation){
    dress(appearance);
    cuff.position.copy(sleeve.position);
    cuff.quaternion.copy(sleeve.quaternion);
    // The shoulder is supplied in the parent's space, including when
    // the parent is a banking spear. Roll the forearm, not the shoulder.
    elbow.set(0,0,-length);
    upper.subVectors(shoulder,sleeve.position).applyQuaternion(inverse.copy(sleeve.quaternion).invert()).sub(elbow);
    const reach=max(.001,upper.length());
    upper.divideScalar(reach);
    if(native){
      const turn=handRotation&&relative.copy(inverse).multiply(handRotation);
      native.pose(upper,reach,length,grasp,turn);
      return;
    }
    // Round the elbow over a short quadratic arc. Transport the section
    // normal along its tangent. No spheres, seams or intersecting caps.
    const bend=min(.098,length*.44,reach*.6);
    for(let i=0;i<rings.length;i++){
      const [t,x,y]=rings[i],d=(t-1)*(t<1?length:reach);
      const u=clamp(.5+.5*d/bend,0,1);
      const h=d>bend?d:bend*u*u;
      centre.copy(elbow).addScaledVector(back,d-h).addScaledVector(upper,h);
      axis.copy(back).lerp(upper,u).normalize();
      turn.setFromUnitVectors(back,axis);
      const w=widths[i]*.001;
      const joint=Math.exp(-((t-1)**2)*230);
      for(let j=0;j<N;j++){
        const [c,s]=circle[j];
        point.set(c*x*w,s*y*w,0).applyQuaternion(turn).add(centre);
        // Bony outside of the joint, compressed crease on the inside.
        const inner=clamp((point.x-centre.x)*upper.x*22+(point.y-centre.y)*upper.y*22,-1,1);
        point.sub(centre).multiplyScalar(1-joint*(inner>0?.13:.09)*inner).add(centre);
        a.setXYZ(i*N+j,point.x,point.y,point.z);
      }
    }
    a.needsUpdate=true;
    sleeve.geometry.computeVertexNormals();
  }
  return {sleeve,cuff,update,dispose(){native?.dispose();sleeve.geometry.dispose();skin?.dispose();}};
}
