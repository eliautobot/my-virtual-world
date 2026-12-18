// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Bone, Matrix4, Vector3, MathUtils } from 'three';
import { waistRadius } from './swim-waist.js';
import { sleeveBack,sleeveRadius } from './octopus-arms.js';

const vec=()=>new Vector3();
const {sin,cos,min,max}=Math;
const {smoothstep:ease}=MathUtils;
const side=vec(),tangent=vec(),face=vec(),p=vec(),v=vec();
const end=16;

// Veil's last four links are longer than the diver's entire forearm. Use
// the two spare skin influences here as bend guides, not extra geometry.
// Keep the original pair of influences for the mixer, cuts and free swim.
// Both exports have the same 116 joints and byte indices (116+8*17=252).
function basis(matrix,point,y,x){
  side.crossVectors(x,y).normalize();
  face.crossVectors(y,side);
  return matrix.makeBasis(face,y,side).setPosition(point);
}
function bind(arm,parts,skeleton){
  const joint=skeleton.bones.indexOf(arm.bones[0]);
  const first=skeleton.bones.length;
  const rows=Array.from({length:end+1},()=>({bone:new Bone(),point:vec(),cups:vec(),skin:0,count:0}));
  const patches=[];
  for(const mesh of parts){
    const {skinIndex:j,skinWeight:w,position}=mesh.geometry.attributes;
    const cups=mesh.material.name==='Porcelain suckers';
    const points=[];
    let lo=w.count,hi=0;
    for(let i=0;i<w.count;i++){
      const a=j.getX(i)-joint;
      if(a<10 || a>13 || w.getZ(i))continue;
      const x=w.getX(i),y=w.getY(i);
      // Blender placed the weights on link centres. The very last
      // rings share unit weight; distinguish them along the end bone.
      p.fromBufferAttribute(position,i);
      let u=.5+a*x+(j.getY(i)-joint)*y;
      if(a===13 && !y)u=13+v.copy(p).applyMatrix4(skeleton.boneInverses[joint+13]).y/arm.lengths[13];
      const h=min(end,max(0,(u-10)*4)),k=min(end-1,Math.floor(h)),r=h-k;
      for(let n=k;n<=k+1;n++){
        const row=rows[n],weight=n===k?1-r:r;
        if(cups){row.cups.addScaledVector(p,weight);row.count+=weight;}
        else{row.point.addScaledVector(p,weight);row.skin+=weight;}
      }
      j.setZ(i,first+k);j.setW(i,first+k+1);
      points.push({i,x,y,r,fade:ease(h,0,4)});
      lo=min(lo,i);hi=max(hi,i);
    }
    patches.push({points,w,from:4*lo,size:4*(hi-lo+1)});
  }
  // Fit the bind centre line to the actual rings, including the curl
  // beyond the terminal joint. The paired cups tell us which side is oral.
  for(const row of rows){
    row.point.divideScalar(row.skin||1);
    if(row.count)row.cups.divideScalar(row.count).sub(row.point);
  }
  for(let i=0;i<=end;i++){
    const row=rows[i];
    tangent.subVectors(rows[min(end,i+1)].point,rows[max(0,i-1)].point).normalize();
    if(!row.count)row.cups.copy(rows[i-1]?.cups||rows[i+1].cups);
    skeleton.bones.push(row.bone);
    skeleton.boneInverses.push(basis(new Matrix4(),row.point,tangent,row.cups).invert());
  }
  return {rows,patches,weight:0};
}

// Light reflected from the diver's lamp housing catches the wet leading
// edge even when it sits outside the narrow direct beam. Confine this to
// the flexing skin, never the whole animal or the dark mouth behind it.
function closeLight(mat,first){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+':veil-grip:'+first;
  mat.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    if(!shader.uniforms.uLamp)return;
    shader.vertexShader='varying float vCoil;\n'+shader.vertexShader.replace(
      '#include <skinning_vertex>',`#include <skinning_vertex>
      vCoil=step(${first}.0,skinIndex.z)*(skinWeight.z+skinWeight.w);`);
    shader.fragmentShader='varying float vCoil;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',/* glsl */`
      float spill=vCoil*uLamp*.49*(1.-smoothstep(1.7,4.,length(vViewPosition)));
      if(spill>0.){
        vec3 eye=normalize(vViewPosition),L=normalize(vec3(.54,.72,.46));
        float lit=max(0.,dot(normal,L));
        float glint=pow(max(0.,dot(normal,normalize(eye+L))),26.);
        outgoingLight+=spill*(diffuseColor.rgb*(.21+.58*lit)+vec3(.14,.16,.18)*glint);
      }
      #include <opaque_fragment>`);
  };
}

export function bindCoils(scene,arms){
  const parts=[];
  scene.traverse(m=>{
    if(m.isSkinnedMesh && ['Papillary skin','Porcelain suckers'].includes(m.material.name))parts.push(m);
  });
  if(!parts.length)return;
  const skeleton=parts[0].skeleton;
  for(const mesh of parts)closeLight(mesh.material,skeleton.bones.length);
  for(const arm of arms)arm.coil=bind(arm,parts,skeleton);
  skeleton.init();
}

function skin(coil,weight){
  if(coil.weight===weight)return;
  coil.weight=weight;
  for(const {w,points,from,size} of coil.patches){
    for(const {i,x,y,r,fade} of points){
      const k=weight*fade;
      w.setXYZW(i,x*(1-k),y*(1-k),k*(1-r),k*r);
    }
    w.addUpdateRange(from,size);w.needsUpdate=true;
  }
}

const start=vec(),lead=vec(),under=vec(),radial=vec(),band=vec(),high=vec(),a=vec(),b=vec();
export function curlTip(c,scale,t,tracking){
  const coil=c.coil;
  if(!coil)return;
  const {rows}=coil;
  const grip=c.grip;
  if(!grip || c.cut){
    skin(coil,c.cut && tracking?min(coil.weight,1-ease(c.cut,0,.76)):0);
    return;
  }
  const {axis,x,y,center,wrist,side:s,close}=grip;
  const belt=!wrist && grip.waist;
  skin(coil,grip.weight);
  if(!coil.weight)return;
  // A tangent lead-in from the last fully free joint. Wind progressively
  // towards the tip and give the two body coils separate helical tracks.
  start.copy(c.points[10]);
  lead.subVectors(start,c.points[9]).multiplyScalar(1.3);
  const pulse=sin(t*2.4+c.phase);
  a.copy(x);b.copy(y);
  if(!wrist){
    // Lay each arm on the tangent from its actual approach, not a
    // fixed compass point that could be on the far side of the suit.
    high.set(0,1,0).addScaledVector(axis,-axis.y);
    radial.subVectors(start,center);
    radial.addScaledVector(axis,-axis.dot(radial));
    const d=radial.length();
    if(d>.05){
      radial.multiplyScalar(1/d).applyAxisAngle(axis,Math.acos(min(.95,.278/d)));
      a.lerp(radial,ease(d,.05,.24)).normalize();
      b.crossVectors(axis,a);
    }
  }
  const turn=wrist?9.26+.16*pulse:5.26+.19*pulse;
  for(let i=4;i<=end;i++){
    const u=(i-4)/(end-4),row=rows[i];
    const angle=(.52+(turn-.52)*close)*u;
    radial.copy(a).multiplyScalar(cos(angle)).addScaledVector(b,sin(angle));
    // Allow for Veil's taper and the inward-facing rows of suckers.
    const radius=wrist?sleeveRadius(u)+.0015*pulse+.08*(1-close)
      :belt?waistRadius(belt,radial)+scale*(.081-.056*u)+.003*pulse+.33*(1-close)
      :.264-.055*u+.006*pulse+.33*(1-close);
    const pitch=wrist?sleeveBack(u):belt?s*.066+.072*(u-.5)+.007*pulse:s*.086+.126*(u-.5)+.012*pulse;
    row.point.copy(center).addScaledVector(radial,radius).addScaledVector(axis,pitch);
    // Mask view has no submitted torso. Retain its sight clearance.
    if(!wrist && !belt){
      const back=max(0,radial.dot(high));
      row.point.addScaledVector(high,grip.prone?.139+.11*back:.057+.076*back);
    }
    row.cups.copy(radial).negate();
  }
  band.subVectors(rows[5].point,rows[4].point).multiplyScalar(4);
  for(let i=0;i<4;i++){
    const u=i/4;
    rows[i].point.lerpVectors(start,rows[4].point,ease(u,0,1))
      .addScaledVector(lead,u*(1-u)**2).addScaledVector(band,-u*u*(1-u));
  }
  for(let i=end;i>=0;i--){
    const row=rows[i];
    tangent.subVectors(rows[min(end,i+1)].point,rows[max(0,i-1)].point).normalize();
    if(i>=4)under.copy(row.cups);
    // Let some of the pale underside show around the leading bend.
    under.addScaledVector(tangent,-under.dot(tangent)).normalize();
    const roll=(wrist?-1.68:-1.62)*(1-ease(i,4,11));
    v.copy(under).applyAxisAngle(tangent,roll);
    // Contract the long axis separately: at the terminal joint several
    // skin rings share a single influence and otherwise overshoot the tip.
    const fit=wrist?ease(i,1,4):0;
    const width=scale*(1-.66*fit);
    basis(row.bone.matrixWorld,row.point,tangent,v).scale(p.set(width,scale*(1-.78*fit),width));
  }
}
