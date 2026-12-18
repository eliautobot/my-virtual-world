// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The loaner is a complete replacement skin for one push, not a change
// to a person's recipe. Its cut is shared; the joints come from that
// person's animation texture, including their phase, roll and tilt.
import * as THREE from 'three';
import { poseRig, sample } from './cabin-pose.js';
import { swimPose, blendSwim, boardingPose, rackPoints } from './swim-poses.js';
import { frame, mixFrame } from '../../../shared/gesture-motion.js';
import { add, sub, len, rotv, scale, mul, rotAbout, app, nrm, dot, aim } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { handoff } from './tide-handoff.js';
import { bendGlove, gloveJoints } from './dive-glove.js';
import { diveSkin } from './char-dive-skin.js';
import { meleeFrame } from './swim-melee.js';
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

function suitPose({model,name,clip,phase,previous,prevClip,prevPhase,weight,pitch}) {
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
  // The extra fin stroke is timed to the hold, not the locomotion clip.
  if(p.melee?.finFlex)load+=p.melee.finFlex*(1-p.melee.open);
  return {p,load,swim};
}

function placeMatrix(matrix, R, anchor, start=0, stretch=1) {
  const a=R[1]*stretch, b=R[5]*stretch, c=R[9]*stretch;
  matrix.set(R[0],a,R[2],anchor[0]-start*a,
    R[4],b,R[6],anchor[1]-start*b, R[8],c,R[10],anchor[2]-start*c, 0,0,0,1);
}

// In first person the visible body is culled. Resolve the very same
// blended chest transform without allocating a second skin or draw.
const root=new THREE.Matrix4(), proportions=new THREE.Vector3();
export function hiddenChest(opts,out) {
  const sample=suitPose(opts);
  if(!sample)return false;
  const {M,at}=sample.p;
  const hip=scale(add(at(1),at(6)),.5),up=sub(at(38),hip);
  placeMatrix(out,frame(up,rotv(M[13],Z)),hip,0,len(up)/.505);
  const [h,b]=opts.size;
  root.makeRotationY(opts.yaw).scale(proportions.set(h*b,h,h*b)).setPosition(opts.x,opts.y,opts.z);
  out.premultiply(root);
  return true;
}

function drape(bones, p, grips, swimming, load, curl, squeeze, fan, stroke) {
  const { M, at } = p;
  function place(j,R,anchor,start,stretch) { placeMatrix(bones[j].matrix,R,anchor,start,stretch); }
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
    // The bare grips include each avatar's palm thickness. Seat the
    // suit's own heel and knuckles on the sleeve centreline instead.
    if(p.melee){
      const offset=scale(sub(at(hand),app(palm,[0,-.067,-.011])),1-p.melee.open);
      palm[3]+=offset[0]; palm[7]+=offset[1]; palm[11]+=offset[2];
    }
    place(hand,rigid(palm),[palm[3],palm[7],palm[11]]);
    const left=side==='L';
    const spread=fan*(.83+(left?stroke:-stroke));
    bendGlove(side,left?curl:squeeze,spread,(i,m)=>{
      const a=mul(palm,m);
      place(i,rigid(a),[a[3],a[7],a[11]]);
    });
  }
}

// One small, repeatable, mipmapped surface sample, shared between all kits.
// Each channel is linear data: broken reef print, knit, brushed grain and
// abrasion. Bake it at first use rather than evaluating noise per fragment.
let surfaceTile;
function suitTile() {
  if (surfaceTile) return surfaceTile;
  const n=256, texels=new Uint8ClampedArray(n*n*4);
  let seed=913;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const noise=new Float32Array(n*n);
  for (const [cells,weight] of [[6,.50],[13,.27],[28,.15],[57,.059]]) {
    const lattice=Float32Array.from({length:cells*cells},()=>random()-.5);
    for (let y=0;y<n;y++) {
      const v=y*cells/n, a=Math.floor(v), b=(a+1)%cells, t=v-a;
      for (let x=0;x<n;x++) {
        const u=x*cells/n, i=Math.floor(u), j=(i+1)%cells, s=u-i;
        const p=lattice[a*cells+i]*(1-s)+lattice[a*cells+j]*s;
        const q=lattice[b*cells+i]*(1-s)+lattice[b*cells+j]*s;
        noise[y*n+x]+=(p*(1-t)+q*t)*weight;
      }
    }
  }
  for (let y=0;y<n;y++) {
    const brush=24*random();
    for (let x=0;x<n;x++) {
      const i=y*n+x,d=noise[i];
      // Tightly knitted bias ribs on fabric, directional brushing on
      // hardware. Never modulate every pixel with independent white noise.
      const rib=Math.sin((x+y)*Math.PI/2+.52*Math.sin(y*Math.PI/4));
      texels[i*4]=d<-.13 ? 24 : d<-.034 ? 64 : d<.06 ? 106 : d<.155 ? 158 : 211;
      texels[i*4+1]=128+rib*34+d*62;
      texels[i*4+2]=116+brush+d*43;
      texels[i*4+3]=0;
    }
  }
  for (let i=0;i<92;i++) {
    const x=random()*n,y=random()*n,dx=random()-.5,dy=random()-.5;
    const len=8+random()*52;
    for (let j=0;j<len;j++) {
      const p=Math.floor(x+dx*j)&255, q=Math.floor(y+dy*j)&255;
      texels[(q*n+p)*4+3]=129*Math.sin(Math.PI*j/len);
    }
  }
  const tile=new THREE.DataTexture(new Uint8Array(texels.buffer),n,n);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.magFilter=THREE.LinearFilter;
  tile.minFilter=THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps=true;
  tile.needsUpdate=true;
  surfaceTile=tile;
  return tile;
}

// Share one PBR draw across matte rubber, brushed metal, mirrored glass
// and reflective trim. The underwater pass uses the reef's real shelter,
// light shaft clock and lamp, not a permanent glow over the whole suit.
export function suitMaterial() {
  const m=new THREE.MeshStandardMaterial({vertexColors:true});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms,marine);
    sh.uniforms.uSuitTile={value:suitTile()};
    const varyings='varying vec4 vFinish; varying vec3 vCut; varying vec4 vGlove;\n';
    sh.vertexShader = varyings + 'attribute vec4 aDiveFinish; attribute vec4 aDiveCut;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish=aDiveFinish; vFinish.y*=2.; vCut=aDiveCut.xyz; vGlove=vec4(position*1000.,aDiveCut.w);');
    sh.fragmentShader = varyings + caustics + '\nuniform vec2 uDiveSurface; uniform sampler2D uSuitTile;\n' +
      sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        vec4 tile = texture2D(uSuitTile,vCut.xy/320.);
        float metalBlend=smoothstep(.08,.5,vFinish.z);
        float weave=(tile.g-.5)*(1.-smoothstep(.85,2.4,length(fwidth(vCut.xy))));
        float grain=mix(weave,tile.b-.5,metalBlend);
        vec3 printDye = mix(vec3(.1,.12,.18),vec3(3.05,2.84,2.04),tile.r);
        diffuseColor.rgb *= mix(vec3(1.),printDye,vFinish.w)*(1.+.26*grain);
        float wear = tile.a*metalBlend*smoothstep(.2,.35,vFinish.x);
        diffuseColor.rgb += wear*(.034+.24*vFinish.z);
        float roughnessFactor=clamp(vFinish.x+grain*.21-wear*.12,.08,.94);
        // Recessed, twin-stitched seams. Fade them below a pixel instead
        // of letting the stitches sparkle as the camera pulls back.
        float aa=clamp(fwidth(vCut.z),.38,4.);
        float seam=1.-smoothstep(2.8-aa,2.8+aa,vCut.z);
        float threadMask=1.-smoothstep(.5,.5+aa,abs(vCut.z-2.1));
        float stitch=threadMask*smoothstep(-.2,.3,sin(vCut.y*1.005))*(1.-smoothstep(.9,3.,fwidth(vCut.y)));
        diffuseColor.rgb *= 1.-.7*seam;
        diffuseColor.rgb += .05*stitch;
        // Moulded grip and the sewn keeper, in unbent glove millimetres.
        // Fade subpixel relief as the follow camera pulls away.
        float pixelMM=length(fwidth(vGlove.xyz));
        if(vGlove.w>.5 && pixelMM<3.5){
          vec3 g=vGlove.xyz;
          float detail=1.-smoothstep(.7,3.5,pixelMM);
          float palm=smoothstep(-11.,-2.,g.z);
          vec2 diamond=fract(vec2(g.x+g.y,g.x-g.y)*.172)-.5;
          float tread=1.-smoothstep(.21,.42,length(diamond));
          float rib=smoothstep(.1,.94,cos(g.y*1.43-.37*abs(g.x)));
          float relief=mix(.17*(rib-.5)*smoothstep(1.,15.,g.y),.44*(tread-.31),palm)*detail;
          diffuseColor.rgb*=1.+relief;
          roughnessFactor-=.44*relief;

          vec2 b=abs(g.xy+vec2(0.,26.))-vec2(22.,6.);
          float border=length(max(b,vec2(0.)))+min(max(b.x,b.y),0.)-4.;
          float keeper=(1.-smoothstep(-36.,-33.,g.z))*detail;
          float thread=1.-smoothstep(.32,1.1,abs(border));
          float dash=smoothstep(-.7,.08,cos((b.y>b.x?g.x:g.y)*1.4));
          diffuseColor.rgb*=1.-keeper*.47*(1.-smoothstep(.9,2.,abs(border)));
          diffuseColor.rgb+=vec3(.052,.062,.07)*thread*dash*keeper;
        }
      `)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFinish.z;')
      .replace('#include <opaque_fragment>', `
        mat3 toWorld=transpose(mat3(viewMatrix));
        vec3 wp=cameraPosition-toWorld*vViewPosition;
        vec3 eye=normalize(vViewPosition);
        float depth=uDiveSurface.x-wp.y;
        float edge=1.-max(0.,dot(eye,normal));
        vec3 ray=toWorld*reflect(-eye,normal);
        // Soft surface reflection on brushed metal and wet neoprene;
        // a sharper, tinted horizon and solar catch on the mask.
        outgoingLight+=vec3(.58,.87,1.)*smoothstep(-.22,.9,ray.y)
          *(.021*edge*edge+.135*vFinish.z);
        if (vFinish.x<.15) {
          float horizon=smoothstep(.01,.22,ray.y);
          float glint=clamp(dot(ray,uWetSun.xyz),0.,1.);
          outgoingLight+=mix(vec3(.004,.017,.024),vec3(.046,.16,.21),horizon)
            +vec3(.13,.27,.28)*smoothstep(.26,.85,ray.y)
            +vec3(.31,.64,.69)*edge*edge+vec3(.83,.95,1.)*pow(glint,85.)*1.6;
        }
        if (depth>0.) {
          float sun=uWetSun.w*openWater(wp);
          float focus=reefSun(wp);
          vec3 falloff=exp(-vec3(.082,.032,.014)*min(depth,26.));
          outgoingLight*=mix(vec3(.19,.34,.42),falloff,.72)*(.57+sun*(.56+1.34*focus));
          // Diffuse skylight and a little return from the illuminated
          // water keep the harness legible without a second nose light.
          vec3 bounce=uLampOrigin-wp;
          float returnLight=uLamp/(1.+7.*dot(bounce,bounce));
          float skyWrap=.55+.45*(toWorld*normal).y;
          outgoingLight+=diffuseColor.rgb*(headlamp(wp)*.62+
            vec3(.17,.24,.29)*skyWrap+vec3(.42,.35,.24)*returnLight);
          outgoingLight+=vec3(.014,.027,.034)*edge*edge*(.32+.68*skyWrap);
          outgoingLight+=colonyLight(wp,toWorld*normal)*(.043+diffuseColor.rgb);
        }
        outgoingLight+=diffuseColor.rgb*vFinish.y;
        #include <opaque_fragment>`);
  };
  return m;
}

// The simulation uses the rail centreline as its aiming reference.
// Dress the glove around the physical handle BELOW that line only after
// both original contacts have determined the final orientation of the prop.
const mount=new THREE.Matrix4(),delta=new THREE.Matrix4(),origin=new THREE.Vector3();
const before=new THREE.Quaternion(),after=new THREE.Quaternion(),unit=new THREE.Vector3(1,1,1);
const row=m=>{
  const e=m.elements;
  return [e[0],e[4],e[8],e[12],e[1],e[5],e[9],e[13],e[2],e[6],e[10],e[14]];
};

function fitPalm(slot,side,rail,k){
  const left=side==='L',h=left?17:44,mesh=slot.mesh,bones=mesh.skeleton.bones;
  const palm=bones[h].matrix;
  // Keep the unmodified rail pins for aim, line simulation and pickup.
  slot.socket[side]=origin.set(0,left?.028:0,left?.014:0).applyMatrix4(palm).toArray();
  const target=left?[.015,-.038,-.007]:[-.024,-.073,-.009];
  const offset=origin.fromArray(target).applyQuaternion(rail.quaternion);
  const pos=new THREE.Vector3().fromArray(slot.socket[side]).applyMatrix4(mesh.matrixWorld);
  mesh.worldToLocal(pos.add(offset));
  const local=before.copy(mesh.quaternion).invert().multiply(rail.quaternion);
  // Y follows the fingers, Z presses into the tool.
  if(left)mount.set(0,-1,0,0, 0,0,1,0, -1,0,0,0, 0,0,0,1);
  else mount.set(0,0,1,0, 1,0,0,0, 0,1,0,0, 0,0,0,1);
  after.setFromRotationMatrix(mount).premultiply(local);
  before.setFromRotationMatrix(palm).slerp(after,k);
  origin.setFromMatrixPosition(palm).lerp(pos,k);
  mount.compose(origin,before,unit);
  delta.copy(palm).invert().premultiply(mount);
  for(const chain of gloveJoints[side])for(const id of chain)bones[id].matrix.premultiply(delta);
  palm.copy(mount);

  // Move the seal with the heel of the hand. Solve the elbow in its
  // original bend plane so the sleeve never tears away from the cuff.
  const upper=bones[h-2].matrix,fore=bones[h-1].matrix;
  const u=row(upper),f=row(fore),S=app(u,[0,0,0]),E=app(f,[0,-.25,0]),W=app(f,[0,-.5,0]);
  const wrist=add(scale(W,1-k),scale(app(row(palm),[0,-.067,-.01]),k));
  const axis=nrm(sub(wrist,S)),d=len(sub(wrist,S)),a=len(sub(E,S)),b=len(sub(W,E));
  const along=(d*d+a*a-b*b)/(2*Math.max(.001,d));
  const pole=sub(E,S),out=nrm(sub(pole,scale(axis,dot(pole,axis))));
  const elbow=add(add(S,scale(axis,along)),scale(out,Math.sqrt(Math.max(0,a*a-along*along))));
  // Transport the old roll with the link. Projecting its former normal
  // onto a sharply bent sleeve can invert the cuff during presentation.
  function sleeve(bone,old,from,to,start){
    const axis=sub(from,to),turn=aim(rotv(old,Y),axis,[0,0,0]);
    placeMatrix(bone,frame(axis,rotv(turn,rotv(old,Z))),from,start,len(axis)/.25);
  }
  sleeve(upper,u,S,elbow,0);
  sleeve(fore,f,elbow,wrist,-.25);
}

function makeDiver(g,m) {
  const mesh=new THREE.SkinnedMesh(g,m);
  const bones=Array.from({length:48},() => new THREE.Bone());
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
    const state=suitPose({model,name,clip,phase,previous,prevClip,prevPhase,weight,pitch});
    if(!state)return false;
    const {p,load,swim}=state;
    const key=kit+(female ? '-f' : '-m');
    if (!this.patterns.has(key)) this.patterns.set(key,diveSkin(kit,female));
    const g=this.patterns.get(key);
    if (!this.pool[this.n]) {
      const mesh=makeDiver(g,this.material);
      this.group.add(mesh);
      this.pool.push({mesh});
    }
    const slot=this.pool[this.n++], mesh=slot.mesh;
    slot.app=app; slot.kit=kit; slot.lod=lod; slot.highlight=flags&3;
    mesh.name='dive-'+key;
    mesh.geometry=g;
    mesh.castShadow=shadows && lod<2;
    mesh.visible=true;
    const [height,build]=size;
    mesh.position.set(x,y,z);
    mesh.rotation.y=yaw;
    mesh.scale.set(height*build,height,height*build);
    const curl=pitch?.boarding ? .54 : pitch?.reload!=null ? handoff(pitch.reload).grasp : 0;
    const tow=pitch?.tow;
    const grip=tow?(.63+.22*tow.power+.13*tow.rush)*tow.weight:.74*(pitch?.sight||0);
    slot.socket=pitch?.rack ? rackPoints(p) : null;
    const closed=.74*(pitch?.rack?.grip||0);
    const swimming=swim && !pitch?.boarding && (pitch?.reload==null||pitch.rack||pitch.melee);
    const fins=pitch?.fins??pitch;
    slot.melee=p.melee;
    const fan=swimming ? (.58+.47*(fins?.drive||0))*(p.melee?.open??1):0;
    const stroke=.28*Math.sin(phase*2*Math.PI);
    drape(mesh.skeleton.bones,p,model.grips,swim,load,
      p.melee?.L??Math.max(curl,grip),p.melee?.R??Math.max(closed,grip),fan,stroke);
    mesh.updateMatrixWorld(true);
    return true;
  }
  // Socket in world metres. Rebuild the axes after applying the character's
  // non-uniform build so handles don't shear or change size with wrist roll.
  meleeMount(id,side,out) {
    const guard=side==='Guard';
    if(!guard && side!=='L' && side!=='R')return false;
    for(let i=0;i<this.n;i++){
      const s=this.pool[i];
      if(s.app!==id || !s.melee)continue;
      if(guard && !s.melee.guard)return false;
      const left=guard||side==='L', bones=s.mesh.skeleton.bones;
      const {base,thumb,forward}=meleeFrame(row(bones[left?17:44].matrixWorld),left,s.melee.catch);
      // Forearm runs from -.25 to -.5 in the suit's stretched bind space.
      const contact=guard?app(row(bones[16].matrixWorld),[0,-.375,0]):base;
      placeMatrix(out,frame(thumb,forward),contact);
      return true;
    }
    return false;
  }
  fitTool(id,rail,carry,brace) {
    for(let i=0;i<this.n;i++){
      const slot=this.pool[i];
      if(slot.app!==id || !slot.socket || slot.socket.R)continue;
      fitPalm(slot,'R',rail,carry);
      if(brace>0)fitPalm(slot,'L',rail,brace);
      slot.mesh.updateMatrixWorld(true);
      return;
    }
  }
  setShadows(on) {
    for (const {mesh,lod} of this.pool) mesh.castShadow=on && lod<2;
  }
  // Paired outlets beside the lower mask (char-dive-skin, joint 39).
  exhaust(app,side,out,axis) {
    for(let i=0;i<this.n;i++){
      const s=this.pool[i];
      if(s.app!==app)continue;
      const m=s.mesh.skeleton.bones[39].matrixWorld;
      out.set(side*.052,.558,.161).applyMatrix4(m);
      axis.set(side,.14,.35).transformDirection(m);
      return true;
    }
    return false;
  }
  hand(app,out,side='R') {
    for (let i=0;i<this.n;i++) {
      const s=this.pool[i];
      if (s.app!==app) continue;
      if(s.socket?.[side])return out.fromArray(s.socket[side]).applyMatrix4(s.mesh.matrixWorld);
      if(side!=='L' && side!=='R')return null;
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
