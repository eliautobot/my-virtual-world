// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The loaner is a complete replacement skin for one push, not a change
// to a person's recipe. Its cut is shared; the joints come from that
// person's animation texture, including their phase, roll and tilt.
import * as THREE from 'three';
import { poseRig, sample } from './cabin-pose.js';
import { swimPose, blendSwim, boardingPose } from './swim-poses.js';
import { frame, mixFrame } from '../../../shared/gesture-motion.js';
import { add, sub, len, rotv, scale, mul, rotAbout } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { handoff } from './tide-handoff.js';
import { diveSkin } from './char-dive-skin.js';
import { marine, caustics } from './reef-light.js';
import { MASK_COL } from './outline.js';

const Y=[0,1,0], Z=[0,0,1], flat=rotAbout([1,0,0],-Math.PI/2,[0,0,0]);
const rigid = m => frame(rotv(m,Y),rotv(m,Z));

// Each limb has its own cutting plane. Stretch along the link only,
// pinning its first and last rings to the source joints. This also handles
// the two different bind poses (arms down / T) and the Studio bakes.
// Load the tips during the fast part of a kick; let them spring back
// at reversal. The sole and heel remain locked to the foot throughout.
function bladeLoad(name, phase) {
  const crawl = name==='swim' || name==='swim_sprint';
  const amp = name==='swim_glide' ? .04 : name==='swim_hover' ? .1 : .24;
  return name?.startsWith('swim') ? amp*Math.cos(phase*2*Math.PI*(crawl ? 3 : 1)) : 0;
}

function drape(bones, p, grips, swimming, load, curl) {
  const { M, at } = p;
  function place(j, R, anchor, start=0, stretch=1) {
    const a=R[1]*stretch, b=R[5]*stretch, c=R[9]*stretch;
    bones[j].matrix.set(R[0],a,R[2],anchor[0]-start*a,
      R[4],b,R[6],anchor[1]-start*b, R[8],c,R[10],anchor[2]-start*c, 0,0,0,1);
  }
  const hip=scale(add(at(1),at(6)),.5), neck=at(38), up=sub(neck,hip);
  for (const j of [0,13]) place(j,frame(up,rotv(M[j],Z)),hip,0,len(up)/.505);
  const throat=sub(at(39),neck);
  place(38,frame(throat,rotv(M[38],Z)),neck);
  // A few short-necked T bakes put the pivot down at the jaw. Raise
  // their hood just enough to clear the collar, keeping full head turn.
  place(39,rigid(M[39]),at(39),.595-Math.max(0,.048-len(throat)));
  for (const [arm, leg, side] of [[15,1,'L'],[42,6,'R']]) {
    // Some bakes have shoulders spanning over half a metre. Bridge the
    // armhole to that actual joint instead of assuming a fixed overlap.
    const collar=add(add(hip,scale(up,.79)),rotv(M[13],[side==='L' ? .093 : -.093,0,0]));
    const reach=sub(at(arm),collar);
    place(arm-1,frame(reach,up),collar,0,len(reach)/.1);
    for (const [j,length] of [[arm,.25],[leg,.4]]) {
      for (let i=0;i<2;i++) {
        const origin=at(j+i), axis=sub(origin,at(j+i+1));
        place(j+i,frame(axis,rotv(M[j+i],Z)),origin,-i*length,len(axis)/length);
      }
    }
    // Retain ankle travel but keep the long blade nearer the kick axis
    // than a bare foot. A diver on deck wears the pocket sole down.
    const shin=rigid(M[leg+1]), ankle=rigid(M[leg+2]);
    const foot=swimming ? mixFrame(shin,ankle,.34) : mul(ankle,flat), heel=at(leg+2);
    place(leg+2,foot,heel);
    const bend=rotAbout([1,0,0],side==='L' ? -load : load,[0,0,0]);
    place(leg+3,mul(foot,bend),add(heel,rotv(foot,[0,-.22,0])),-.22);
    const hand=arm+2, palm=mul(M[hand],grips[side]);
    place(hand,rigid(palm),[palm[3],palm[7],palm[11]]);
    if (side==='L') {
      const knuckle=rotAbout([1,0,0],1.03*curl,[0,.021,-.012]);
      const tip=mul(knuckle,rotAbout([1,0,0],1.31*curl,[0,.052,-.011]));
      const thumb=rotAbout(Z,-.42*curl,[-.043,-.014,.005]);
      for (const [i,m] of [[18,knuckle],[19,tip],[20,thumb]]) {
        const a=mul(palm,m);
        place(i,rigid(a),[a[3],a[7],a[11]]);
      }
    }
  }
}

// Share one PBR draw across matte rubber, brushed metal, mirrored glass
// and reflective trim. The underwater pass uses the reef's real shelter,
// light shaft clock and lamp, not a permanent glow over the whole suit.
function suitMaterial() {
  const m=new THREE.MeshStandardMaterial({vertexColors:true});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms,marine);
    sh.vertexShader = 'attribute vec2 aDiveFinish; varying vec2 vFinish;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=aDiveFinish;');
    sh.fragmentShader = caustics + '\nuniform vec2 uDiveSurface; varying vec2 vFinish;\n' +
      sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=.36*(1.-smoothstep(.32,.52,vFinish.x));')
      .replace('#include <opaque_fragment>', `
        vec3 wp=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        float depth=uDiveSurface.x-wp.y;
        if (depth>0.) {
          float sun=uWetSun.w*openWater(wp);
          float focus=reefSun(surfacePoint(wp,depth),uDiveSurface.y);
          vec3 falloff=exp(-vec3(.082,.032,.014)*min(depth,26.));
          outgoingLight*=mix(vec3(.19,.34,.42),falloff,.72)*(.57+sun*(.49+1.84*focus));
          outgoingLight+=diffuseColor.rgb*headlamp(wp)*.62;
        }
        outgoingLight+=diffuseColor.rgb*vFinish.y;
        if (vFinish.x<.15) {
          vec3 visorRay=reflect(-normalize(vViewPosition),normal);
          outgoingLight+=vec3(.38,.7,.81)*(.07+.62*smoothstep(.18,.32,visorRay.y))
            + vec3(.9,.98,1.)*smoothstep(.975,1.,dot(visorRay,normalize(vec3(-.4,.51,1.))));
        }
        #include <opaque_fragment>`);
  };
  return m;
}

function makeDiver(g,m) {
  const mesh=new THREE.SkinnedMesh(g,m);
  const bones=Array.from({length:45},() => new THREE.Bone());
  for (const b of bones) { b.matrixAutoUpdate=false; mesh.add(b); }
  mesh.bind(new THREE.Skeleton(bones),new THREE.Matrix4());
  mesh.receiveShadow=true;
  // Fixed bound includes blades in all directions. Avoid the default
  // first-draw bounds computation skinning the entire diver on the CPU.
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.95,0),1.85);
  return mesh;
}

export class DiveSuits {
  constructor(group) {
    this.group=group;
    this.patterns=new Map();
    this.material=suitMaterial();
    this.pool=[];
    this.n=0;
  }
  begin() {
    for (let i=0;i<this.n;i++) this.pool[i].mesh.visible=false;
    this.n=0;
  }
  push({model, kit, female, app, lod, flags, shadows, size, x, y, z, yaw,
    name, clip, phase, previous, prevClip, prevPhase, weight, pitch}) {
    const rig=poseRig(model);
    if (!rig || !(phase>=0)) return false;
    const swim=name?.startsWith('swim');
    const pose = (n,c,phase) => {
      if (n?.startsWith('swim') && model.len[T.swim_idle] && model.len[T.swim] && model.len[T.swim_under])
        return swimPose(rig,n,phase,pitch);
      if (model.len[c]) return sample(rig,c,phase);
      return null;
    };
    const p=pitch?.boarding && model.len[T.walk] && model.len[T.swim_idle]
      ? boardingPose(rig,pitch,phase) : pose(name,clip,phase);
    if (!p) return false;
    let load=bladeLoad(name,phase);
    if (weight>.003 && prevPhase>=0) {
      const other=pose(previous,prevClip,prevPhase);
      if (other) {
        blendSwim(p,other,weight);
        load+=(bladeLoad(previous,prevPhase)-load)*weight;
      }
    }
    const key=kit+(female ? '-f' : '-m');
    if (!this.patterns.has(key)) this.patterns.set(key,diveSkin(kit,female));
    const g=this.patterns.get(key);
    if (!this.pool[this.n]) {
      const mesh=makeDiver(g,this.material);
      this.group.add(mesh);
      this.pool.push({mesh});
    }
    const slot=this.pool[this.n++], mesh=slot.mesh;
    slot.app=app; slot.lod=lod; slot.highlight=flags&3;
    mesh.name='dive-'+key;
    mesh.geometry=g;
    mesh.castShadow=shadows && lod<2;
    mesh.visible=true;
    const [height,build]=size;
    mesh.position.set(x,y,z);
    mesh.rotation.y=yaw;
    mesh.scale.set(height*build,height,height*build);
    const curl=pitch?.boarding ? .54 : pitch?.reload!=null ? handoff(pitch.reload).grasp : 0;
    drape(mesh.skeleton.bones,p,model.grips,swim,load,curl);
    mesh.updateMatrixWorld(true);
    return true;
  }
  setShadows(on) {
    for (const {mesh,lod} of this.pool) mesh.castShadow=on && lod<2;
  }
  hand(app,out,side='R') {
    for (let i=0;i<this.n;i++) {
      const s=this.pool[i];
      if (s.app!==app) continue;
      const bones=s.mesh.skeleton.bones;
      return side==='L' ? out.set(0,.028,.014).applyMatrix4(bones[17].matrixWorld)
                        : out.setFromMatrixPosition(bones[44].matrixWorld);
    }
    return null;
  }
  outline(draw) {
    for (let i=0;i<this.n;i++) {
      const slot=this.pool[i];
      if (!slot.highlight) continue;
      const {mesh}=slot;
      if (!slot.mask) {
        const m=new THREE.MeshBasicMaterial({depthTest:false,depthWrite:false,toneMapped:false,fog:false});
        m.color=MASK_COL.value;
        slot.mask=new THREE.SkinnedMesh(mesh.geometry,m);
        slot.mask.bind(mesh.skeleton,new THREE.Matrix4());
        slot.mask.frustumCulled=false;
      }
      const mask=slot.mask;
      mask.geometry=mesh.geometry;
      mask.matrixWorld.copy(mesh.matrixWorld);
      mask.bindMatrixInverse.copy(mesh.bindMatrixInverse);
      draw(mask,slot.highlight===2);
    }
  }
}
