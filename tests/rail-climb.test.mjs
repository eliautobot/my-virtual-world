// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planClimb, climbFrame, gunwale, besideHull } from '../client/js/player/rail-climb.js';
import { boatPoint, BOATS } from '../shared/boat-model.js';
import { railPose, palmAt } from '../client/js/render/rail-pose.js';
import { len, sub } from '../shared/motion-math.js';
import fs from 'node:fs';
import {poseRig} from '../client/js/render/cabin-pose.js';
import {T} from '../client/js/render/charClips.js';

function model(kind) {
  const asset = f => fs.readFileSync(new URL('../client/assets/chars/'+f,import.meta.url));
  const man=JSON.parse(asset(kind+'.json')), ext=JSON.parse(asset('extra-clips.json'));
  const bin=asset(kind+'.bin'), more=asset(kind+'.extra.bin'), a=man.anim;
  const data=new Uint16Array(a.frames*65*12 + more.length/2);
  data.set(new Uint16Array(bin.buffer,bin.byteOffset+a.data.off,a.frames*65*12));
  data.set(new Uint16Array(more.buffer,more.byteOffset,more.length/2),a.frames*65*12);
  const d={man,tex:{image:{data}},off:[],len:[],grips:ext.grips[kind]};
  for(const c of ext.clips) { d.off[T[c.name]]=a.frames+c.off; d.len[T[c.name]]=c.len; }
  return d;
}
const boat = type => ({type,x:365.5,y:-2.4,z:1356.55,heading:1.16,roll:.064,pitch:-.048});
const place=(b,x,y,z)=>({...boatPoint(b,x,y,z),yaw:b.heading});
const elapsed=(a,u)=>1000*(a.approach+(u-.17)/.71*a.core);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

test('a returning companion stays on the near side and climbs clear of the helm',()=>{
  const b=boat('coastal'),S=BOATS.coastal;
  for (const side of [-1,1]) {
    const body=place(b,side*2.6,-1.25,-.91),spot=S.deck.spots[0];
    const end=place(b,spot.x,spot.y,spot.z),goal=place(b,0,-1.25,0);
    besideHull(b,body,goal);
    const dx=goal.x-b.x,dz=goal.z-b.z;
    assert.ok(side*(dx*Math.cos(b.heading)-dz*Math.sin(b.heading))>S.B/2+.35);
    const captain=planClimb(body,b,place(b,...S.helm)),guest=planClimb(body,b,end);
    assert.ok(Math.abs(captain.z-guest.z)>1);
    assert.ok(dist(climbFrame(guest,b,end,guest.time),end)<1e-6);
  }
});

for (const type of Object.keys(BOATS)) for (const side of [-1,1]) {
  test(type+' side '+side+': approach, jump, weight on rim, hips across and deck contact',()=>{
    const b=boat(type),S=BOATS[type],p=place(b,side*(S.B*.5+1.32),-1.22,-1.2),end=place(b,...S.helm);
    const a=planClimb(p,b,end),q=u=>climbFrame(a,b,end,elapsed(a,u));
    assert.equal(a.side,side);
    const jump=q(.313),hang=q(.39),up=q(.69),down=q(.845),lip=hang.rail;
    assert.ok(dist(climbFrame(a,b,end,0),p)<1e-6);
    assert.ok(jump.y>q(.203).y+.18);
    assert.ok(hang.y<jump.y-.07);
    assert.ok(hang.y+.9<lip.y);
    assert.ok(up.y+.9>lip.y+.12);
    assert.ok(down.y<up.y);
    const inboard=v=>(v.x-lip.x)*Math.sin(v.face)+(v.z-lip.z)*Math.cos(v.face);
    assert.ok(inboard(hang)<-.17 && inboard(q(.63))<-.1 && inboard(down)>.28);
    assert.ok(dist(climbFrame(a,b,end,a.time),end)<1e-6);
    let prev=p;
    for(let t=0;t<a.time;t+=1000/60){
      const n=climbFrame(a,b,end,t);
      assert.ok(dist(prev,n)<.18,'no frame jumps');prev=n;
    }
  });
}
test('both palms stay on the rolling gunwale throughout the loaded hang across the character library',()=>{
  const kinds=Object.keys(JSON.parse(fs.readFileSync(new URL('../client/assets/chars/extra-clips.json',import.meta.url))).grips);
  assert.ok(kinds.length>=44);
  for(const [idx,kind] of kinds.entries()){
    const rig=poseRig(model(kind)),b=boat(idx%2?'coastal':'skiff'),side=idx%4<2?1:-1;
    const size=[[.84,.85],[1,1],[1.18,1.22]][idx%3];
    const end=place(b,...BOATS[b.type].helm);
    const a=planClimb(place(b,side*2.7,-1.26,.23),b,end,size);
    for(const u of [.312,.374,.425,.493,.54,.61]){
      b.y=-2.4+Math.sin(11*u)*.23;b.roll=.065*Math.sin(21*u);b.pitch=.052*Math.cos(15*u);
      const q=climbFrame(a,b,end,elapsed(a,u)),p=railPose(rig,q.climb);
      assert.ok(p.M.every(m=>m.every(Number.isFinite)));
      for(const sign of [-1,1]){
        const [x,y,z]=palmAt(p,rig,sign===1?'L':'R');
        const reach=gunwale(b.type,side,a.z+side*sign*.264*size[0]*size[1]);
        const cap=boatPoint(b,reach.x,reach.y,reach.z);
        const k=size[0]*size[1],c=Math.cos(q.yaw),s=Math.sin(q.yaw);
        const palm={x:q.x+k*(x*c+z*s),y:q.y+y*size[0]-.016,z:q.z+k*(z*c-x*s)};
        assert.ok(dist(cap,palm)<.018,kind+' '+u+' drift '+dist(cap,palm));
      }
      for(const j of [1,2,6,7,15,16,42,43])
        assert.ok(Math.abs(len(sub(p.at(j),p.at(j+1)))-len(sub(p.J[j],p.J[j+1])))<.003);
    }
  }
});
