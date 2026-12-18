// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Matrix4, Vector3 } from 'three';

const profiles=new WeakMap();
const root=new Matrix4(),joint=new Matrix4(),scale=new Vector3();

// Rigged shirts, dresses and the crowd body do not share one belt size.
// Sample the bind waist once per geometry, excluding arms hanging beside it.
function profile(model){
  const y=model.man.land.waist,g=model.lods?.[0];
  if(!g)return {y,width:.15,depth:.115};
  if(profiles.has(g))return profiles.get(g);
  const {position:p,aJ:j}=g.attributes;
  let width=.12,depth=.1;
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getY(i)-y)>.03)continue;
    const bone=j.getX(i);
    if(bone!==0 && bone!==11 && bone!==12)continue;
    width=Math.max(width,Math.abs(p.getX(i)));
    depth=Math.max(depth,Math.abs(p.getZ(i)));
  }
  const belt={y,width:Math.min(.22,width),depth:Math.min(.18,depth)};
  profiles.set(g,belt);
  return belt;
}

// Remove shear introduced by non-uniform build after swimming rotations.
// Keep the cross section normal to the actual spine, not the camera ray.
function section(m,y,width,front,rear,tank){
  const axis=new Vector3().setFromMatrixColumn(m,1).normalize();
  const back=new Vector3().setFromMatrixColumn(m,2).negate().projectOnPlane(axis);
  width*=scale.setFromMatrixColumn(m,0).projectOnPlane(axis).length();
  const depth=(front+rear)*.5*back.length();
  const center=new Vector3(0,y,0).applyMatrix4(m).addScaledVector(back,(rear-front)*.5);
  if(!(width>.05 && depth>.05 && axis.lengthSq()>.99))return null;
  return {center,axis,back:back.normalize(),width,depth,tank};
}

export function bareWaist(g,h,b){
  const {y,width,depth}=profile(g.model);
  root.makeRotationY(g.yaw).scale(scale.set(h*b,h,h*b)).setPosition(g.x,g.rootY,g.z);
  joint.set(...g.lumbar,0,0,0,1).premultiply(root);
  return section(joint,y,width,depth,depth,false);
}

export function suitWaist(m,kit){
  // char-dive-skin: buckle at 119 mm, ballast pouches at the front,
  // one 85 mm radius cylinder or two 72 mm ones behind the backplate.
  return section(m,.119,.19,.134,kit==='deep'?.314:.34,true);
}

// A rounded rectangle clears the sides of the ballast pockets and the
// twin tanks. A freediver has an elliptical cross section, with no pack.
export function waistRadius(belt,radial){
  const z=radial.dot(belt.back),x2=Math.max(0,1-z*z);
  const a=x2/(belt.width*belt.width),b=z*z/(belt.depth*belt.depth);
  return belt.tank?(a*a+b*b)**-.25:1/Math.sqrt(a+b);
}
