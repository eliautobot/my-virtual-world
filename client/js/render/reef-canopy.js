// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A small sunlight depth map, independent of the camera frustum. Use the
// actual bending vertex programs so even offscreen fronds shade the seabed.
// Only the existing water-column pass needs to read this texture.
import * as THREE from 'three';

const up=new THREE.Vector3(0,0,1);
const center=new THREE.Vector3(), across=new THREE.Vector3(), along=new THREE.Vector3();
const sunward=new THREE.Vector3(), pose=new THREE.Object3D(), rhythm=new THREE.Color();
export class ReefCanopy {
  constructor(tier) {
    this.size=tier==='high'?768:tier==='medium'?512:288;
    this.radius=tier==='high'?15:tier==='medium'?13:10;
    this.scene=new THREE.Scene();
    this.batches=new Map();
    this.frustum=new THREE.Frustum();
    const r=this.radius;
    this.camera=new THREE.OrthographicCamera(-r,r,r,-r,.1,80.1);
    this.uniforms={tCanopy:{value:null},canopyVP:{value:new THREE.Matrix4()},canopyPixel:{value:0}};
  }
  begin(eye,dir,sun,under) {
    this.uniforms.canopyPixel.value=0;
    this.count=0;
    this.active=under?.kind==='sea' && under.depth<36 && sun.w>.075;
    if(!this.active)return;
    for(const mesh of this.batches.values())mesh.count=0;
    // Snap in the two light-space axes rather than in the world grid.
    // A stationary leaf casts a stationary shadow as the camera moves.
    const cam=this.camera, texel=2*this.radius/this.size;
    sunward.copy(sun).normalize();
    across.crossVectors(up,sunward).normalize();
    along.crossVectors(sunward,across);
    center.copy(eye).addScaledVector(dir,this.radius*.32);
    for(const v of [across,along]){
      const s=center.dot(v);
      center.addScaledVector(v,Math.round(s/texel)*texel-s);
    }
    cam.up.copy(up);
    cam.position.copy(center).addScaledVector(sunward,49);
    cam.lookAt(center);cam.updateMatrixWorld(true);
    const vp=this.uniforms.canopyVP.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(vp);
  }
  cast(source,q,scale) {
    let mesh=this.batches.get(source);
    if(!mesh){
      const model=source.material;
      const depth=new THREE.ShaderMaterial({
        uniforms:model.uniforms,vertexShader:model.vertexShader,
        fragmentShader:'void main(){ gl_FragColor=vec4(0.); }',
        colorWrite:false,side:THREE.DoubleSide
      });
      mesh=new THREE.InstancedMesh(source.geometry,depth,source.instanceMatrix.count);
      mesh.count=0;mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0,rhythm);mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);this.batches.set(source,mesh);
    }
    if(mesh.count>=mesh.instanceMatrix.count)return;
    pose.position.set(q.x,q.y,q.z);pose.rotation.set(0,q.yaw,0);
    pose.scale.set(q.scale*scale,q.sy*scale,q.sz*scale);pose.updateMatrix();
    if(q.dx!=null){pose.matrix.elements[1]=q.dx;pose.matrix.elements[9]=q.dz;}
    mesh.setMatrixAt(mesh.count,pose.matrix);
    mesh.setColorAt(mesh.count++,rhythm.setRGB(q.phase,q.rate,q.tint));
    this.count++;
  }
  createTarget(){
    return new THREE.WebGLRenderTarget(this.size,this.size,{
      format:THREE.RedFormat,depthTexture:new THREE.DepthTexture(this.size,this.size)
    });
  }
  render(renderer) {
    if(!this.active || !this.count)return;
    this.target??=this.createTarget();
    for(const mesh of this.batches.values()){
      mesh.visible=mesh.count>0;
      if(!mesh.visible)continue;
      for(const a of [mesh.instanceMatrix,mesh.instanceColor]){
        a.clearUpdateRanges();a.addUpdateRange(0,mesh.count*a.itemSize);a.needsUpdate=true;
      }
    }
    const previous=renderer.getRenderTarget(),auto=renderer.autoClear;
    try {
      renderer.setRenderTarget(this.target);renderer.autoClear=false;
      renderer.clearDepth();
      renderer.render(this.scene,this.camera);
      this.uniforms.tCanopy.value=this.target.depthTexture;
      this.uniforms.canopyPixel.value=1/this.size;
    }finally{
      renderer.setRenderTarget(previous);renderer.autoClear=auto;
    }
  }
  dispose(){
    this.target?.dispose();
    for(const mesh of this.batches.values()){mesh.dispose();mesh.material.dispose();}
    this.batches.clear();this.scene.clear();
  }
}

// The depth attachment is nearest-filtered. A small tent of comparisons
// softens edges on receivers. Scattering samples a single tap per step.
export const canopyGLSL=/* glsl */`
uniform sampler2D tCanopy;
uniform mat4 canopyVP;
uniform float canopyPixel;
float leafTest(vec3 q,vec2 offset) {
  float dz=q.z-texture(tCanopy,q.xy+offset*canopyPixel).r;
  return smoothstep(.00085,.0032,dz);
}
float canopyShade(vec3 p,bool receiver){
  if(canopyPixel<=0.)return 0.;
  vec3 s=(canopyVP*vec4(p,1.)).xyz;
  float weight=1.-smoothstep(.76,.99,max(abs(s.x),abs(s.y)));
  if(weight<=0.||abs(s.z)>=1.)return 0.;
  vec3 q=.5+.5*s;
  float shade=leafTest(q,vec2(0.));
  if(receiver){
    vec2 d=vec2(.89,.45),b=vec2(-d.y,d.x);
    shade=.28*shade+.18*(leafTest(q,d)+leafTest(q,-d)+leafTest(q,b)+leafTest(q,-b));
  }
  return shade*weight;
}
`;
