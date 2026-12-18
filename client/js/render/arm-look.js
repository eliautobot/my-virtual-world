// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The 44 ready-made bodies wear their own painted clothes, not the
// generic topStyle. Studio bakes have sRGB vertex colours instead. Read
// the visible outfit once, in bind space, before the swimming pose.
import * as THREE from 'three';
import { poseRig } from './cabin-pose.js';

const looks=new WeakMap();
// A loaded avatar supplies real surfaces. Swatches are only for incomplete
// or legacy rigs; the renderer must not sample a canvas per clothing change.
const wearers=new WeakMap();
const defaults=new Map();
const suits={deep:{kit:'deep'},scout:{kit:'scout'}};
const rgb=(a,i)=>(a[i]<<16)|(a[i+1]<<8)|a[i+2];
const clamp=THREE.MathUtils.clamp;
const bands=20;

function colourAt(d,g){
  const {aCol,uv}=g.attributes;
  if(aCol)return i=>rgb(aCol.array,4*i);
  const image=d.colorMap?.image;
  if(!uv||!image||typeof document==='undefined')return;
  // Same-origin character atlas. Downsample once for a robust swatch
  // near UV seams; never retain the readback or request a second map.
  const n=512,canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let data;
  try{
    ctx.drawImage(image,0,0,n,n);
    data=ctx.getImageData(0,0,n,n).data;
  }catch{
    // A closed bitmap or blocked readback must never break the dive.
    return;
  }
  const texel=v=>clamp(Math.floor(v*n),0,n-1);
  return i=>rgb(data,4*(texel(uv.getY(i))*n+texel(uv.getX(i))));
}

function median(samples){
  const middle=shift=>{
    const a=samples.map(c=>(c>>shift)&255).sort((a,b)=>a-b);
    return a[a.length>>1];
  };
  return middle(16)<<16|middle(8)<<8|middle(0);
}

function sampleSide(g,J,arm,colour){
  const {position,aJ,aW,aCol}=g.attributes;
  const [shoulder,elbow,wrist]=J.slice(arm,arm+3).map(p=>new THREE.Vector3(...p));
  const fore=elbow.clone().sub(wrist),upper=shoulder.clone().sub(elbow);
  if(!fore.lengthSq()||!upper.lengthSq())return;
  const p=new THREE.Vector3(),hand=[],rows=Array.from({length:bands},()=>[]);
  for(let i=0;i<position.count;i++){
    const bone=aJ.getX(i);
    if(bone<arm||bone>arm+22||!aW.getX(i))continue;
    p.fromBufferAttribute(position,i).sub(wrist);
    let u=p.dot(fore)/fore.lengthSq();
    if(u<-.06){
      if(bone>=arm+2)hand.push(colour(i));
      continue;
    }
    if(u>1)u=1+p.add(wrist).sub(elbow).dot(upper)/upper.lengthSq();
    if(u>2)continue;
    // Builder garments sit over a second, covered skin: prioritise
    // the outer garment where there are both kinds of vertex.
    const row=rows[clamp(Math.floor(u*bands/2),0,bands-1)];
    if(aCol && !(aCol.array[i*4+3]&1)){
      if(!row.outer)row.length=0;
      row.outer=true;
    }else if(row.outer)continue;
    row.push(colour(i));
  }
  if(!hand.length)return;
  const skin=median(hand),dyes=[];
  for(const row of rows)dyes.push(row.length?median(row):dyes.at(-1)??skin);
  return {skin,dyes};
}

function sample(d){
  const g=d.lods?.[0],rig=g&&d.man&&poseRig(d);
  if(!rig||!g.attributes.aJ)return;
  const colour=colourAt(d,g);
  if(!colour)return;
  const left=sampleSide(g,rig.J,15,colour),right=sampleSide(g,rig.J,42,colour);
  if(left&&right)return {left,right};
}

// Resolve the wearer, not the observer. A buddy can wear a different
// loaner; wading and freediving both use the normal character.
export function armLook(app,diver){
  const kit=diver.q ? (!diver.q.wade && diver.q.kit) : app.player?.extra?.diveKit??app.dives?.id;
  const chars=app.agents?.chars,i=diver.index;
  const kind=chars?.kinds?.[chars.kindOf?.[i]],d=kind?.d;
  const g=kind?.closeMesh??d?.lods?.[0];
  const suit=kit==='scout'||kit==='deep';
  const rig=g?.index && g.attributes.normal && g.attributes.aJ && g.attributes.aW && d.man && poseRig(d);
  if(rig && rig.reach>.1){
    let entry=wearers.get(g);
    if(!entry){
      const female=d.man.custom?.gender==='female'||/^f\d|^crowd_f/.test(d.man.kind);
      entry={};
      for(const id of ['free','scout','deep']){
        const look=entry[id]={female};
        if(id!=='free')look.kit=id;
        Object.defineProperties(look,{model:{value:d},surface:{value:g}});
      }
      wearers.set(g,entry);
    }
    return entry[suit?kit:'free'];
  }
  if(suit)return suits[kit];
  if(g){
    if(!looks.has(g))looks.set(g,sample(d));
    if(looks.get(g))return looks.get(g);
  }
  // Before the actual body streams in, use its appearance palette.
  const a=chars?.appData,b=i*32;
  const skin=a&&b+2<a.length?rgb(a,b):0xdca47c;
  if(!defaults.has(skin))defaults.set(skin,{left:{skin},right:{skin}});
  return defaults.get(skin);
}
