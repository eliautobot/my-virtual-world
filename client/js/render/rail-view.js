// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A temporary camera for a return over the gunwale. The normal helm camera
// continues updating in the background, so the final blend matches a moving boat.
import * as THREE from 'three';
import { ramp, track } from '../player/rail-climb.js';
const V=THREE.Vector3, up=new V(0,1,0);
const lens=(eye,look)=>new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye,look,up));

function glove(scene,side,kit){
  const g=new THREE.Group();
  const fabric=new THREE.MeshStandardMaterial({color:0x102b3b,roughness:.72});
  const grip=new THREE.MeshStandardMaterial({color:0x283943,roughness:.52});
  const trim=new THREE.MeshStandardMaterial({color:kit==='deep'?0xee8128:0x43dadd});
  const ball=new THREE.SphereGeometry(1,12,8);
  const part=(x,y,z,w,h,d,m=grip)=>{
    const a=new THREE.Mesh(ball,m);a.position.set(x,y,z);a.scale.set(w,h,d);g.add(a);return a;
  };
  part(0,.038,-.05,.055,.034,.087,fabric);
  for(let i=0;i<4;i++){
    const x=side*(i-1.5)*.024;
    part(x,.029,.021,.015,.022,.053);
    part(x,.003,.061,.014,.036,.018,fabric).rotation.x=-.32;
  }
  part(-side*.048,.015,-.046,.019,.022,.052).rotation.y=-side*.32;
  const sleeve=new THREE.Mesh(new THREE.CylinderGeometry(.052,.075,1,12),fabric);
  const seam=new THREE.Mesh(new THREE.CylinderGeometry(.055,.056,.026,12),trim);
  scene.add(g,sleeve,seam);
  return {
    draw(at,eye,forward,right,progress,face){
      g.visible=sleeve.visible=seam.visible=progress>.005;
      if(!g.visible)return;
      const elbow=eye.clone().addScaledVector(right,.31*side).addScaledVector(forward,-.06);
      elbow.y-=.42;
      g.position.copy(elbow).addScaledVector(forward,.22).lerp(at,progress);
      g.rotation.set(.74*(1-progress),face,0,'YXZ');
      const wrist=g.localToWorld(new V(0,.028,-.103));
      const axis=wrist.clone().sub(elbow);
      sleeve.scale.y=axis.length()+.04;sleeve.position.lerpVectors(elbow,wrist,.5);
      sleeve.quaternion.setFromUnitVectors(up,axis.normalize());
      seam.position.copy(wrist).addScaledVector(axis,-.043);
      seam.quaternion.copy(sleeve.quaternion);
    },
    dispose(){
      g.removeFromParent();sleeve.removeFromParent();seam.removeFromParent();
      for(const o of [ball,sleeve.geometry,seam.geometry,fabric,grip,trim])o.dispose();
    }
  };
}

export class RailView {
  constructor(app,from){
    this.app=app;this.from=from;
    if(from.first)this.hands=[1,-1].map(s=>glove(app.stage.scene,s,from.kit));
  }
  draw(q,plan){
    const {app,from}=this,cam=app.cam,{u,rail,face,climb}=q;
    const f=new V(Math.sin(face),0,Math.cos(face)),right=new V(f.z,0,-f.x);
    const eye=new V(),look=new V(),H=plan.size[0],dest=cam.cabinView;
    const enter=ramp(u,0,.189),exit=ramp(u,from.first?.737:.804,1);
    let end,rot,zoom;
    if(from.first && dest){
      this.dest=dest;
      end=dest.eye;rot=dest.quaternion||lens(end,dest.look);zoom=dest.fov??72;
      eye.copy(q).addScaledVector(f,-.19+.24*ramp(u,.47,.67));
      eye.y=Math.max(rail.y-.16,q.y+H*(1.59-.22*ramp(u,.53,.70)));
      look.copy(eye).addScaledVector(f,.64);
      look.y=eye.y+track(u,[[0,.06],[.33,-.09],[.435,.006],[.6,-.46],[.695,-1.15],[.80,-.72],[1,-.12]]);
      for(const [i,at] of [climb.left,climb.right].entries()){
        const hand=new V(...at).multiply(new V(H*plan.size[1],H,H*plan.size[1])).applyAxisAngle(up,q.yaw).add(q);
        const release=(i===0?1:-1)===plan.side?ramp(u,.642,.735):ramp(u,.695,.783);
        this.hands[i].draw(hand,eye,f,right,ramp(u,.168,.31)*(1-release),face);
      }
    }else{
      const cp=Math.cos(cam.pitch);
      end=new V(Math.sin(cam.yaw)*cp,Math.sin(cam.pitch),Math.cos(cam.yaw)*cp).multiplyScalar(cam.dist).add(cam.target);
      rot=lens(end,cam.target);zoom=from.deckFov;
      // Oblique rather than head-on: keep the knee and both sides of
      // the cap in shot. Increase stand-off for portrait viewports.
      const d=app.stage.camera.aspect<.8?1.27:1;
      eye.copy(rail).addScaledVector(f,-2.16*d).addScaledVector(right,-plan.side*2.48*d);
      eye.y+=1.13+.69*ramp(u,.43,.72);
      look.copy(rail).addScaledVector(f,-.24+.38*ramp(u,.48,.76));
      look.y+=-.32+.62*ramp(u,.455,.76);
    }
    const quaternion=from.gaze.clone().slerp(lens(eye,look),enter).slerp(rot,exit);
    eye.lerp(from.eye,1-enter).lerp(end,exit);
    if(!from.first)eye.y+=Math.sin(exit*Math.PI)*1.25;
    const fov=from.first?84:53;
    cam.cockpit=true;
    cam.cabinView={eye,quaternion,fov:fov+(zoom-fov)*exit};
  }
  stop(){
    const cam=this.app.cam;
    for(const hand of this.hands||[])hand.dispose();
    cam.cabinView=this.dest||null;
    cam.cockpit=!!this.dest;
    if(!this.dest)this.app.stage.camera.fov=this.from.deckFov;
  }
}
