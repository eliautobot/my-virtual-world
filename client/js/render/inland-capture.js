// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One bounded, immutable scene-linear color/depth capture shared by ALL inland
// water. Never sample the active main framebuffer; no per-lake reflection camera.
import * as THREE from 'three';
import {createInlandOpticsUniforms,updateInlandOpticsUniforms} from './inland-optics.js';
import {inlandCaptureSize} from './inland-capture-size.js';
export const INLAND_OPTICS_UNIFORMS=createInlandOpticsUniforms();
export class InlandCapture {
 constructor(stage,quality='high'){
  this.stage=stage;this.quality=quality;this.uniforms=INLAND_OPTICS_UNIFORMS;this.size=new THREE.Vector2();this.stats={captures:0,draws:0,bytes:0,cpuMs:0};this.enabled=false;this.target=null;
 }
 capture(){
  const a=this.stage,r=a.renderer,c=a.camera;
  if(!this.enabled||a.under){updateInlandOpticsUniforms(this.uniforms,{valid:false,camera:c,quality:this.quality});return;}
  updateInlandOpticsUniforms(this.uniforms,{valid:false,camera:c,quality:this.quality});
  const begin=performance.now(),target=a.sceneTarget||a.composer?.readBuffer,size=r.getDrawingBufferSize(this.size);
  const {width:w,height:h}=inlandCaptureSize(target?.width??size.x,target?.height??size.y,this.quality);
  // One shared colour pyramid for reflected ray footprints. Depth stays
  // nearest-only, and Low does not trace local reflections.
  const mip=this.quality!=='low';
  if(!this.target)this.target=new THREE.WebGLRenderTarget(w,h,{
    generateMipmaps:mip,minFilter:mip?THREE.LinearMipmapLinearFilter:THREE.LinearFilter,
    type:a.hdr?THREE.HalfFloatType:THREE.UnsignedByteType,depthTexture:new THREE.DepthTexture(w,h,THREE.UnsignedIntType),samples:0});
  else if(this.target.width!==w||this.target.height!==h)this.target.setSize(w,h);
  const cutouts=new Set(),hidden=new Set(),oldTarget=r.getRenderTarget(),auto=r.shadowMap.autoUpdate,clear=r.autoClear,preview=a.skyU?.uCloud?.value;
  // Do not allocate a temporary array for every node on every capture.
  const visit=m=>{
   if(!m?.visible)return;
   if(m.transparent){hidden.add(m);m.visible=false;}
   else if(m.alphaTest>0||m.alphaHash)cutouts.add(m);
  };
  const calls=r.info.autoReset?0:r.info.render.calls;
  try{
   a.scene.traverseVisible(o=>{if(Array.isArray(o.material))o.material.forEach(visit);else visit(o.material);});
   r.shadowMap.autoUpdate=false;r.autoClear=true;if(a.skyU)a.skyU.uCloud.value=1;
   r.setRenderTarget(this.target);r.render(a.scene,c);
   updateInlandOpticsUniforms(this.uniforms,{colorTexture:this.target.texture,depthTexture:this.target.depthTexture,camera:c,width:w,height:h,valid:true,quality:this.quality});
  }finally{
   for(const m of hidden)m.visible=true;r.setRenderTarget(oldTarget);r.shadowMap.autoUpdate=auto;r.autoClear=clear;if(a.skyU)a.skyU.uCloud.value=preview;
  }
  let texels=w*h;
  if(mip)for(let x=w,y=h;x>1||y>1;){x=Math.max(1,x>>1);y=Math.max(1,y>>1);texels+=x*y;}
  this.stats={captures:this.stats.captures+1,draws:r.info.render.calls-calls,bytes:w*h*4+texels*(a.hdr?8:4),cpuMs:performance.now()-begin,width:w,height:h,passes:1,capturedCutoutMaterials:cutouts.size};
 }
 dispose(){this.target?.dispose();this.target=null;updateInlandOpticsUniforms(this.uniforms,{valid:false,camera:this.stage.camera,quality:this.quality});}
}
