// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single articulated lamp on the local diver's right shoulder web.
// The lens, the projected light and its perspective depth pass share a pose.
import * as THREE from 'three';
import { ReefCanopy } from './reef-canopy.js';
import { marine } from './reef-light.js';
import { bedForm } from './bed-form.js';

const forward=new THREE.Vector3(0,0,1), aim=new THREE.Vector3();
const lensZ=.088;

// Radius and axial station in mm: ball joint, grip, heat fins, anodised
// band, recessed reflector and a slightly domed front glass. One draw.
function fixture(){
  const rubber=0x19242a, alloy=0x546670, rim=0xb2bdbb, black=0x080e13;
  const rings=[
    [0,-21,rubber],[15,-16,rubber],[21,-5,alloy],[21,7,alloy],[16,15,black],
    [24,16,black],[26,18,rubber],[26,36,rubber],[28,37,alloy],
    [29,39,black],[28,42,black],[32,44,alloy],[32,47,rubber],
    [28,48,black],[28,51,black],[33,52,alloy],[33,55,rubber],
    [29,56,black],[29,59,black],[34,60,alloy],[34,63,rubber],
    [33,64,0xe28c3a],[33,70,0xe28c3a],[34,71,black],[36,73,rubber],
    [36,85,rubber],[34,88,rim],[30,88,rim],[29,86,black],
    [28,84,black],[27,83,0x96bfc6,.35],[22,82,0x435963,.79],
    [14,80,rim,1.1],[9,79,0x242e33,1.5],[6,80,0xffe6ae,2.8],[0,81,0xffe6ae,3.2]
  ];
  const g=new THREE.LatheGeometry(rings.map(([r,z])=>new THREE.Vector2(.001*r,.001*z)),32);
  g.rotateX(Math.PI/2);
  const a=[],lit=[];
  for(let i=0;i<=32;i++)for(const [,z,hex,light=0] of rings){
    const c=new THREE.Color(hex);
    if(z>=18&&z<=36&&i%2)c.multiplyScalar(.32);
    a.push(c.r,c.g,c.b);lit.push(light);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(a,3));
  g.setAttribute('bulb',new THREE.Float32BufferAttribute(lit,1));
  const m=new THREE.ShaderMaterial({
    uniforms:{power:marine.uLamp},vertexColors:true,
    vertexShader:`
      attribute float bulb;
      varying vec3 dye,N,V;
      varying float filament;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        dye=color;filament=bulb;V=-p.xyz;N=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 dye,N,V;
      varying float filament;
      uniform float power;
      void main(){
        vec3 n=normalize(N),v=normalize(V);
        vec3 l=normalize(mat3(viewMatrix)*vec3(.4,1.,.2));
        float top=max(0.,dot(l,n));
        float glint=pow(max(0.,dot(n,normalize(l+v))),44.);
        float edge=1.-max(0.,dot(n,v));
        vec3 col=dye*(.24+.57*top)+vec3(.68,.86,.94)*(.34*glint+.078*edge*edge);
        col+=vec3(1.,.942,.762)*filament*power*.95;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const head=new THREE.Mesh(g,m);
  head.name='Dive light / swivel and reflector';
  return head;
}

// Reuse the animated plant caster path but never the sun's camera, light
// direction or culling decision. A small depth map clips the shaft and
// the spot against the same rocks, leaves, tunnel shells and seabed.
class LampShadows extends ReefCanopy {
  constructor(tier){
    super(tier);
    this.size=tier==='high'?384:tier==='medium'?256:160;
    this.camera=new THREE.PerspectiveCamera(42,1,.065,23);
    this.solid=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,colorWrite:false});
    // Match the visible mesh. The observer, not the projector, sets
    // the fine-detail radius, even when looking at a companion's lamp.
    this.eye={value:new THREE.Vector3()};
    this.level={value:0};
    const relief=offset=>new THREE.ShaderMaterial({
      uniforms:{eye:this.eye,sea:this.level},
      side:THREE.DoubleSide,colorWrite:false,
      vertexShader:`uniform vec3 eye;uniform float sea;
        ${bedForm}
        void main(){
          vec3 p=(modelMatrix*vec4(position,1.)).xyz;
          ${offset}
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:'void main(){gl_FragColor=vec4(0.);}'
    });
    this.floor=relief(`p.y+=sandOffset(p,normal,eye,sea,${tier==='high'?'6.':'4.'});`);
    this.wall=relief('p+=normalize(mat3(modelMatrix)*normal)*wallOffset(p,eye,1.);');
    this.statics=[];
  }
  createTarget(){
    const rt=super.createTarget(),z=rt.depthTexture;
    z.compareFunction=THREE.LessEqualCompare;
    z.magFilter=z.minFilter=THREE.LinearFilter;
    return rt;
  }
  include(mesh,mat=this.solid){
    if(!mesh?.visible)return;
    if(mesh.matrixAutoUpdate)mesh.updateMatrix();
    const g=mesh.geometry;
    if(!g.boundingSphere)g.computeBoundingSphere();
    if(!this.frustum.intersectsSphere(this.bound.copy(g.boundingSphere).applyMatrix4(mesh.matrix)))return;
    let proxy=this.statics[this.used];
    if(!proxy){
      proxy=new THREE.Mesh(g,this.solid);
      proxy.matrixAutoUpdate=false;proxy.frustumCulled=false;
      this.statics.push(proxy);this.scene.add(proxy);
    }
    proxy.geometry=g;proxy.material=mat;proxy.matrix.copy(mesh.matrix);proxy.matrixWorldNeedsUpdate=true;
    proxy.visible=true;this.used++;this.count++;
  }
  project(life){
    const c=this.camera;
    c.position.copy(marine.uLampOrigin.value);
    c.lookAt(aim.copy(c.position).add(marine.uLampAxis.value));
    c.updateMatrixWorld(true);
    this.frustum.setFromProjectionMatrix(marine.uLampVP.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
    this.active=true;this.used=0;this.count=0;
    this.bound??=new THREE.Sphere();
    for(const mesh of this.batches.values())mesh.count=0;
    for(const mesh of this.statics)mesh.visible=false;
    this.eye.value.copy(life.app.stage.camera?.position??c.position);
    this.level.value=life.app.terrain.params?.seaLevel??0;
    for(const tile of life.app.terrain.tiles.values())if(tile.mesh?.parent)
      this.include(tile.mesh,tile.bed?this.floor:this.solid);
    for(const patch of life.patches.values())if(patch.shell)this.include(patch.shell,this.wall);
  }
  finish(renderer){
    if(!this.active || !this.count)return;
    this.render(renderer);
    marine.uLampDepth.value=this.target.depthTexture;
    marine.uLampPixel.value=1/this.size;
  }
  dispose(){
    this.floor.dispose();this.wall.dispose();this.solid.dispose();this.statics.length=0;super.dispose();
  }
}

export class DiveLamp {
  constructor(life){
    this.life=life;
    this.chest=new THREE.Matrix4();
    this.mesh=fixture();this.mesh.visible=false;
    life.group.add(this.mesh);
    this.shadows=new LampShadows(life.app.stage.q.name);
  }
  update(power){
    const {player:p,agents,cam}=this.life.app;
    const head=this.mesh;
    this.shadows.active=false;this.shadows.count=0;
    marine.uLampPixel.value=0;
    marine.uLamp.value=0;
    head.visible=false;
    if(!p?.active || !p.swim || p.wet?.kind!=='sea')return;
    const x=agents.chars.diveChest(p.extra,this.chest);
    if(x==null)return;
    head.visible=cam.fpK<.6;
    head.position.set(x,.394,.194).applyMatrix4(this.chest);

    // A swivel follows the diver's gaze, not a spectator orbiting the
    // body. Converge six metres in front so close objects retain parallax.
    const axis=marine.uLampAxis.value;
    const delta=cam.yaw+Math.PI-p.yaw;
    const follow=THREE.MathUtils.smoothstep(Math.cos(delta),.22,.95);
    const yaw=p.yaw+Math.sin(delta)*follow;
    const pitch=THREE.MathUtils.lerp(p.swimTilt||0,cam.pitch,follow);
    const cp=Math.cos(pitch);
    axis.set(Math.sin(yaw)*cp,-Math.sin(pitch),Math.cos(yaw)*cp);
    aim.set(p.x,p.y+1.09-.5*Math.sin(p.swimTilt||0),p.z);
    // A small outboard cant clears the forearm in chase view. Ease back
    // onto the mask sightline during the glide into first person.
    const cant=.43*follow*(1-cam.fpK);
    aim.x-=Math.cos(yaw)*cant;aim.z+=Math.sin(yaw)*cant;
    if(cam.fpK>0 && cam.cam)aim.lerp(cam.cam.position,cam.fpK);
    aim.addScaledVector(axis,6);
    axis.subVectors(aim,head.position).normalize();
    head.quaternion.setFromUnitVectors(forward,axis);
    marine.uLampOrigin.value.copy(head.position).addScaledVector(axis,lensZ);
    marine.uLamp.value=power;
    if(power>0)this.shadows.project(this.life);
  }
}
