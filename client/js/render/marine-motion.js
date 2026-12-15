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
  let first=true;
  return {
    weights,
    update(dt,mode,interest,rate=1,feedTime){
      const slot=Math.max(0,moods.indexOf(mode));
      // Phase-lock just the baleen whale's Forage action to its world route.
      // A newly streamed rig must open at the right time, even near a diver.
      const feeding=feedTime!=null;
      actions[2].paused=feeding;
      const alert=feeding?0:THREE.MathUtils.smoothstep(interest,.19,.83);
      const blend=first?1:1-Math.exp(-dt*(alert>.5?5.7:3.4));
      first=false;
      for(let i=0;i<actions.length;i++){
        const goal=(i===slot?1-alert:0)+(i===3?alert:0);
        const w=weights[i]+blend*(goal-weights[i]);
        weights[i]=w<.0005?0:w;
        const action=actions[i];
        if(!action.enabled && weights[i])action.time=0;
        if(feeding && i===2)action.time=feedTime;
        action.enabled=!!weights[i];
        action.setEffectiveWeight(weights[i]);
        action.setEffectiveTimeScale(i===1?rate:1);
      }
      mixer.update(dt);
    },
    dispose(){
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    }
  };
}
