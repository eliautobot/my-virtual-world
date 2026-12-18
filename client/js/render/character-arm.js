// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// First person is a second pose of the wearer's mesh. Only the two arm
// islands are drawn, never the head/torso or a second copy of the atlas.
import * as T from 'three';
import { pivot } from '../../../shared/crowd-tuning.js';
import { poseRig } from './cabin-pose.js';
import { handMaterial } from './pelagic-material.js';
import { diveSkin } from './char-dive-skin.js';
import { suitMaterial } from './char-dive.js';
import { gloveJoints, bendGlove } from './dive-glove.js';

const V=T.Vector3,M=T.Matrix4,Q=T.Quaternion;
const {clamp,lerp}=T.MathUtils;
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1),back=new V(0,0,-1);
const wristFrame=new Q().setFromAxisAngle(X,Math.PI/2);
const patterns=new Map(), avatars=new WeakMap();
const matrix=a=>new M().set(...a,0,0,0,1);
const at=(m,q,p,t)=>m.makeRotationFromQuaternion(q).setPosition(tmp.copy(p).applyQuaternion(q).negate().add(t));
const tmp=new V(),axis=new V(),q0=new Q(),q1=new Q();
const origin=new V();

// Preserve UV islands, garment edges, weights, normals and per-panel
// material attributes. Compact the indices before the first GPU upload.
function section(source,arm,suit,side){
  const a=source.attributes,j=a.aJ??a.skinIndex,w=a.aW??a.skinWeight;
  const bones=new Set(suit?[arm+2,...gloveJoints[side].flat()]:[]);
  const remap=new Int32Array(j.count).fill(-1),ids=[],idx=[];
  for(let i=0;i<j.count;i++){
    const bone=j.getX(i);
    if(suit){
      if(a.aDiveCut.getW(i) ? !bones.has(bone) : bone!==arm&&bone!==arm+1)continue;
    }else if(bone<arm||bone>arm+22)continue;
    remap[i]=ids.length;
    ids.push(i);
  }
  const triangles=source.index.array;
  for(let i=0;i<triangles.length;i+=3){
    const x=remap[triangles[i]],y=remap[triangles[i+1]],z=remap[triangles[i+2]];
    if(x>=0&&y>=0&&z>=0)idx.push(x,y,z);
  }
  const g=new T.BufferGeometry();
  g.setIndex(idx);
  for(const name of ['position','normal','uv','color','aDiveCut','aDiveFinish']){
    const attr=a[name];
    if(!attr)continue;
    const n=attr.itemSize,buf=new attr.array.constructor(ids.length*n);
    for(let k=0;k<ids.length;k++){
      const from=ids[k]*n;
      for(let c=0;c<n;c++)buf[k*n+c]=attr.array[from+c];
    }
    g.setAttribute(name,new T.BufferAttribute(buf,n,attr.normalized));
  }
  if(a.aCol){
    const colors=new Float32Array(ids.length*3),col=new T.Color();
    const maps=new Float32Array(ids.length);
    ids.forEach((id,i)=>{
      col.fromBufferAttribute(a.aCol,id).convertSRGBToLinear().toArray(colors,3*i);
      maps[i]=a.aCol.array[id*4+3]&1;
    });
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.setAttribute('skinDetail',new T.BufferAttribute(maps,1));
  }
  const bi=new Uint8Array(ids.length*4),bw=new Float32Array(bi.length);
  for(let k=0;k<ids.length;k++){
    const id=ids[k];
    let sum=0;
    for(let c=0;c<4;c++){
      const b=j.getComponent(id,c),weight=w.getComponent(id,c);
      // Shoulder vertices may share some weight with the chest.
      bi[k*4+c]=suit?b:(b>=arm&&b<=arm+22?b-arm:0);
      bw[k*4+c]=weight;sum+=weight;
    }
    if(sum>0)for(let c=0;c<4;c++)bw[k*4+c]/=sum;
    else bw[k*4]=1;
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(bi,4));
  g.setAttribute('skinWeight',new T.BufferAttribute(bw,4));
  return g;
}

// A close camera makes the straight edges between knuckles obvious.
// Split each edge once, bowing the midpoint along the endpoint tangent
// planes. Keep the authored vertices and UVs; don't weld across a cuff.
function refine(g){
  const index=g.index.array,attr=g.attributes,n=attr.position.count;
  if(index.length>24000)return;
  const edges=new Map(),faces=new Uint32Array(index.length*4);
  function edge(i,j){
    const key=i<j?i*n+j:j*n+i;
    if(!edges.has(key))edges.set(key,n+edges.size);
    return edges.get(key);
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2],u=edge(a,b),v=edge(b,c),w=edge(c,a);
    faces.set([a,u,w,b,v,u,c,w,v,u,v,w],i*4);
  }
  const out={},sum=new Float32Array(23),used=new Uint8Array(8);
  for(const [key,a] of Object.entries(attr)){
    const buf=new a.array.constructor((n+edges.size)*a.itemSize);
    buf.set(a.array);out[key]=new T.BufferAttribute(buf,a.itemSize);
  }
  const p=new V(),q=new V(),l=new V(),r=new V(),d=new V();
  for(const [key,k] of edges){
    const i=Math.floor(key/n),j=key%n;
    p.fromBufferAttribute(attr.position,i);q.fromBufferAttribute(attr.position,j);
    l.fromBufferAttribute(attr.normal,i);r.fromBufferAttribute(attr.normal,j);
    d.subVectors(q,p);
    const a=clamp(d.dot(l)*.125,-.002,.002),b=clamp(d.dot(r)*.125,-.002,.002);
    p.lerp(q,.5).addScaledVector(l,-a).addScaledVector(r,b);
    p.toArray(out.position.array,k*3);
    l.add(r).normalize().toArray(out.normal.array,k*3);
    for(const name of ['uv','color','skinDetail']){
      const src=attr[name];
      if(src)for(let c=0;c<src.itemSize;c++)
        out[name].setComponent(k,c,(src.getComponent(i,c)+src.getComponent(j,c))*.5);
    }
    let count=0,total=0;
    for(const id of [i,j])for(let c=0;c<4;c++){
      const joint=attr.skinIndex.getComponent(id,c),w=attr.skinWeight.getComponent(id,c);
      if(!w)continue;
      if(!sum[joint])used[count++]=joint;
      sum[joint]+=w;
    }
    for(let c=0;c<Math.min(4,count);c++){
      let slot=c;
      for(let h=c+1;h<count;h++)if(sum[used[h]]>sum[used[slot]])slot=h;
      const joint=used[slot];used[slot]=used[c];used[c]=joint;
      out.skinIndex.setComponent(k,c,joint);
      out.skinWeight.setComponent(k,c,sum[joint]);
      total+=sum[joint];
    }
    for(let c=0;c<count;c++)sum[used[c]]=0;
    for(let c=0;c<4;c++)out.skinWeight.array[k*4+c]/=total;
  }
  for(const [name,a] of Object.entries(out))g.setAttribute(name,a);
  g.setIndex(n+edges.size<65536?new T.Uint16BufferAttribute(faces,1):new T.BufferAttribute(faces,1));
}

function skinMaterial(d,g){
  const mat=handMaterial();
  mat.vertexColors=!!g.attributes.color;
  mat.map=d.colorMap??null;
  mat.normalMap=g.attributes.uv?d.normalMap??null:null;
  mat.normalScale.set(1,-1);
  if(mat.vertexColors){
    mat.side=T.DoubleSide;
    // The Studio atlas describes skin only, not the shirt over it.
    const shade=mat.onBeforeCompile;
    mat.customProgramCacheKey=()=>'studio-arm';
    mat.onBeforeCompile=shader=>{
      shade(shader);
      shader.vertexShader='attribute float skinDetail; varying float vSkin;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvSkin=skinDetail;');
      shader.fragmentShader='varying float vSkin;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_maps>','vec3 plain=normal;\n#include <normal_fragment_maps>\nnormal=mix(plain,normal,vSkin);');
    };
  }
  return mat;
}

// The creator's relaxed fingers already bend. A fixed amount of *extra*
// curl would drive some tips through the palm and leave others extended.
// Read the rest angle at both articulated phalanges of each finger.
function measure(d,arm,side){
  const {J}=poseRig(d),hand=arm+2;
  const grip=matrix(d.grips[side]).setPosition(...J[hand]).invert();
  const local=j=>new V(...J[j]).applyMatrix4(grip);
  const chains=[];
  for(let i=0;i<5;i++){
    const b=hand+1+i*4;
    const joints=[];
    for(let k=0;k<3;k++){
      const id=b+k;
      J[id]??=pivot(d.tex.image.data,d.man.anim.frames,65,id,k?id-1:hand);
      joints.push(local(id));
    }
    const [p,m,t]=joints;
    const angle=(v,u)=>Math.atan2(v.z-u.z,v.y-u.y);
    const flex=angle(m,p),bend=angle(t,m);
    chains.push({b,p,m,t,flex,bend,first:m.clone().sub(p).normalize(),second:t.clone().sub(m).normalize(),spread:Math.atan2(m.x-p.x,m.y-p.y)});
  }
  return {grip,chains,elbow:local(arm+1),shoulder:local(arm)};
}

// The small city LOD can give a fingertip to the palm, or put
// knuckle weight all the way back on a sleeve. Keep each digit's
// identity but blend its three links along the measured rest curve.
function distribute(g,chains){
  const {position,skinIndex,skinWeight}=g.attributes;
  const v=new V(),delta=new V(),bisect=new V();
  const weights=new Float32Array(23),digits=new Float32Array(5);
  const smooth=T.MathUtils.smoothstep;
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i);
    if(v.y<.005)continue;
    weights.fill(0);digits.fill(0);
    let sum=0;
    for(let j=0;j<4;j++){
      const bone=skinIndex.getComponent(i,j),w=skinWeight.getComponent(i,j);
      if(bone>=3){
        digits[(bone-3)>>2]+=w;
        sum+=w;
      }else if(v.y<.035)weights[bone]+=w*(1-smooth(v.y,.005,.035));
    }
    if(!sum&&v.y<.035)continue;
    if(!sum&&v.y>.086){
      let best=Infinity,nearest=0;
      for(let f=0;f<5;f++){
        const distance=v.distanceToSquared(chains[f].m);
        if(distance<best){nearest=f;best=distance;}
      }
      digits[nearest]=sum=1;
    }
    const palm=1-weights[0]-weights[1];
    let loose=palm;
    for(let f=0;f<5;f++){
      if(!digits[f])continue;
      const {p,m,t,first,second}=chains[f];
      const w=palm*digits[f]/sum*smooth(delta.subVectors(v,p).dot(first),-.023,.016);
      const d=delta.subVectors(v,m).dot(bisect.addVectors(first,second).normalize());
      const end=delta.subVectors(v,t).dot(second);
      const u=smooth(d,-.016,.016),h=smooth(end,-.014,.014);
      weights[3+4*f]=w*(1-u);
      weights[4+4*f]=w*u*(1-h);
      weights[5+4*f]=w*u*h;
      loose-=w;
    }
    weights[2]=Math.max(0,loose);
    let total=0;
    for(let j=0;j<4;j++){
      let largest=0;
      for(let k=1;k<weights.length;k++)if(weights[k]>weights[largest])largest=k;
      skinIndex.setComponent(i,j,largest);
      skinWeight.setComponent(i,j,weights[largest]);
      total+=weights[largest];weights[largest]=0;
    }
    for(let j=0;j<4;j++)skinWeight.array[4*i+j]/=total;
  }
}

function prepare(look,sign){
  const side=sign<0?'L':'R',arm=sign<0?15:42;
  const {kit,female,model:d,surface}=look;
  let pattern=avatars.get(surface);
  if(kit){
    const key=kit+(female?'F':'M');
    if(!patterns.has(key)){
      const source=diveSkin(kit,female);
      patterns.set(key,{L:section(source,15,true,'L'),R:section(source,42,true,'R')});
      source.dispose();
    }
    const g=patterns.get(key)[side];
    // The suit's sleeve points down -Y. Keep the computer on the
    // dorsal side; the glove is authored in a separate palm frame.
    const bind=new M().set(0,0,sign,0,-sign,0,0,0,0,-1,0,-.5,0,0,0,1);
    return {g,arm,bind,len:.25,span:.25,hand:arm+2,side};
  }
  if(!pattern){pattern={};avatars.set(surface,pattern);}
  if(pattern[side])return pattern[side];
  const g=section(surface,arm,false,side);
  const {grip,chains,elbow,shoulder}=measure(d,arm,side);
  const upper=shoulder.clone().sub(elbow);
  const len=elbow.length(),span=upper.length();
  // Express the entire skin in wrist-centred palm coordinates.
  g.applyMatrix4(grip);
  distribute(g,chains);
  refine(g);
  const forward=Y.clone().negate();
  const bind=new M().makeRotationFromQuaternion(wristFrame.clone().multiply(
    new Q().setFromUnitVectors(elbow.normalize(),forward)));
  const humerus=new M().makeRotationFromQuaternion(wristFrame.clone().multiply(
    new Q().setFromUnitVectors(upper.normalize(),forward)));
  humerus.setPosition(elbow.multiplyScalar(-len).applyMatrix4(humerus).addScaledVector(back,len));
  return pattern[side]={g,arm:0,hand:2,chains,len,span,bind,humerus,side};
}

// Thumb opposition is a rotation across the palm, not another finger
// folded down. Bring the pad against the outside of the index finger.
function oppose(chain,sign,grasp,base,mid,end){
  const {first,second,p,m,t}=chain;
  const across=sign*p.x>.043;
  function direct(segment,x,y,z){
    axis.set(sign*x,y,z).normalize();
    q0.setFromUnitVectors(segment,axis);
    flexion.identity().slerp(q0,grasp);
  }
  direct(first,across?-.25:.36,.8,.62);
  at(base,flexion,p,p);
  joint.copy(m).applyMatrix4(base);
  direct(second,across?-.78:-.42,.72,.36);
  at(mid,flexion,m,joint);
  tip.copy(t).applyMatrix4(mid);
  direct(second,-1,.03,-.21);
  at(end,flexion,t,tip);
}

const joint=new V(),tip=new V(),roll=new Q(),flexion=new Q();
function fingers(bones,bind,sign,grasp){
  for(let i=0;i<5;i++){
    const {b,p,m,t,flex,bend,spread}=bind.chains[i];
    const id=b-(sign<0?15:42);
    const base=bones[id].matrix,mid=bones[id+1].matrix,end=bones[id+2].matrix;
    if(i===4){
      oppose(bind.chains[i],sign,grasp,base,mid,end);
    }else{
      const curl=grasp*[.97,1,1.03,1.01][i];
      // Index, middle, little, ring (Mixamo order).
      const fan=sign*[.22,.048,-.28,-.097][i];
      const yaw=lerp(fan,sign*.04,grasp)-clamp(spread,-.32,.32);
      const a=lerp(.08,1.53,curl)-clamp(flex,-.4,.76);
      const h=lerp(.22,2.85,curl)-clamp(bend,-.55,1.35);
      roll.setFromAxisAngle(Z,-yaw);
      flexion.setFromAxisAngle(X,a).multiply(roll);
      at(base,flexion,p,p);
      joint.copy(m).applyMatrix4(base);
      flexion.setFromAxisAngle(X,h).multiply(roll);
      at(mid,flexion,m,joint);
      tip.copy(t).applyMatrix4(mid);
      flexion.premultiply(roll.setFromAxisAngle(X,.97*grasp));
      at(end,flexion,t,tip);
    }
    for(let j=id;j<=id+2;j++)bones[j].matrix.premultiply(bones[2].matrix);
    bones[id+3].matrix.copy(end);
  }
}

const users=new WeakMap();
const stretch=new M(),bend=new M();
export function characterArm(look,sign){
  const bind=prepare(look,sign);
  const {g,arm,len,span,hand,side}=bind;
  const suit=!!look.kit;
  let resource=users.get(g);
  if(!resource){
    resource={count:0,material:suit?suitMaterial():skinMaterial(look.model,g)};
    users.set(g,resource);
  }
  resource.count++;
  const mesh=new T.SkinnedMesh(g,resource.material);
  mesh.name='avatar-arm-'+side;
  mesh.frustumCulled=false;
  mesh.boundingSphere=new T.Sphere(origin.clone(),.9);
  const bones=Array.from({length:suit?48:23},()=>new T.Bone());
  // Local bone palette: no precision loss from subtracting large world
  // coordinates at the wrist. The sleeve parent moves with the camera.
  mesh.bindMode=T.DetachedBindMode;
  mesh.bind(new T.Skeleton(bones),new M());
  function pose(upper,reach,length,grasp,handTurn){
    const curl=clamp(grasp,0,1);
    const fore=bones[arm+1].matrix;
    fore.makeScale(1,1,length/len).multiply(bind.bind);
    q0.setFromUnitVectors(back,upper);
    bend.makeRotationFromQuaternion(q0);
    stretch.makeScale(1,1,reach/span);
    stretch.elements[14]=len*reach/span;
    const shoulder=bones[arm].matrix;
    shoulder.copy(bend).multiply(stretch).multiply(bind.humerus??bind.bind);
    shoulder.elements[14]-=length;
    const palm=bones[hand].matrix;
    q1.copy(wristFrame);
    if(handTurn)q1.premultiply(handTurn);
    palm.makeRotationFromQuaternion(q1);
    if(suit){
      palm.setPosition(axis.set(0,.067,.011).applyQuaternion(q1));
      bendGlove(side,curl,1,(i,m)=>{
        bones[i].matrix.set(...m,0,0,0,1).premultiply(palm);
      });
    }else fingers(bones,bind,sign,curl);
    for(const b of bones)b.matrixWorld.copy(b.matrix);
  }
  return {mesh,pose,dispose(){
    mesh.removeFromParent();
    mesh.skeleton.dispose();
    if(!--resource.count){
      resource.material.dispose();
      g.dispose();
      users.delete(g);
    }
  }};
}
