// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Body motion stays local to one skeleton. Route positions are shared by
// the world; the cross-fades reflect the individual diver's approach.
import * as THREE from 'three';

const moods=['Idle','Travel','Forage','Alert'];

export function marineMotion(root,clips) {
  const tracks=moods.map(name=>clips.find(c=>c.name===name));
  if(tracks.some(c=>!c || !(c.duration>0)))throw Error('Missing marine animation');
  const mixer=new THREE.AnimationMixer(root);
  const actions=tracks.map(c=>mixer.clipAction(c).setEffectiveWeight(0).play());
  const weights=[0,0,0,0];
  // Blender chains run along bone-local +Y. Distribute curvature down
  // the caudal peduncle (or the longer moray spine), leaving the head,
  // jaw and the authored vertical stroke alone.
  const tail=[];
  for(let i=0;i<20;i++){
    const suffix=String(i).padStart(2,'0');
    const bone=root.getObjectByName('Caudal'+suffix) || root.getObjectByName('Wave'+suffix);
    if(!bone)break;
    tail.push({bone,base:bone.quaternion.clone()});
  }
  let first=true,cadence=1,curvature=0,bent=false;
  return {
    weights,
    update(dt,mode,interest,rate=1,feedTime,bend=0){
      const slot=Math.max(0,moods.indexOf(mode));
      // Phase-lock just the baleen whale's Forage action to its world route.
      // A newly streamed rig must open at the right time, even near a diver.
      const feeding=feedTime!=null;
      actions[2].paused=feeding;
      const alert=feeding?0:THREE.MathUtils.smoothstep(interest,.19,.83);
      const blend=first?1:1-Math.exp(-dt*(alert>.5?5.7:3.4));
      // Speed is filtered separately from the pose cross-fade. A missed
      // frame or a change of routine shouldn't restart the tail stroke.
      cadence+=(THREE.MathUtils.clamp(rate,.36,1.96)-cadence)*(first?1:1-Math.exp(-dt*4));
      curvature+=(bend-curvature)*(first?1:1-Math.exp(-dt*3));
      let lead=0;
      for(let i=1;i<weights.length;i++)if(weights[i]>weights[lead])lead=i;
      const phase=actions[lead].time/tracks[lead].duration;
      first=false;
      for(let i=0;i<actions.length;i++){
        const goal=(i===slot?1-alert:0)+(i===3?alert:0);
        const w=weights[i]+blend*(goal-weights[i]);
        weights[i]=w<.0005?0:w;
        const action=actions[i];
        if(!action.enabled && weights[i])action.time=phase*tracks[i].duration;
        if(feeding && i===2)action.time=feedTime;
        action.enabled=!!weights[i];
        action.setEffectiveWeight(weights[i]);
        action.setEffectiveTimeScale(i===1?cadence:1+(cadence-1)*(i===0?.35:.66));
      }
      // The mixer skips unchanged keys: restore before layering again
      // or the bend would accumulate when playback is paused.
      if(bent)for(const t of tail)t.bone.quaternion.copy(t.base);
      mixer.update(dt);
      bent=Math.abs(curvature)>.0001;
      if(bent)for(const t of tail){
        t.base.copy(t.bone.quaternion);
        t.bone.rotateZ(curvature/tail.length);
      }
    },
    dispose(){
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    }
  };
}
