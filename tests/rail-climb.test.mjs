// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planClimb, climbFrame, gunwale, besideHull } from '../client/js/player/rail-climb.js';
import { boatPoint, BOATS } from '../shared/boat-model.js';
import { railPose, palmAt } from '../client/js/render/rail-pose.js';
import { add, app, cross, dot, len, mul, nrm, rotv, sub } from '../shared/motion-math.js';
import fs from 'node:fs';
import {poseRig, sample} from '../client/js/render/cabin-pose.js';
import {T} from '../client/js/render/charClips.js';

function model(kind) {
  const asset = f => fs.readFileSync(new URL('../client/assets/chars/'+f,import.meta.url));
  const man=JSON.parse(asset(kind+'.json')), ext=JSON.parse(asset('extra-clips.json'));
  const bin=asset(kind+'.bin'), more=asset(kind+'.extra.bin'), a=man.anim;
  const data=new Uint16Array(a.frames*65*12 + more.length/2);
  data.set(new Uint16Array(bin.buffer,bin.byteOffset+a.data.off,a.frames*65*12));
  data.set(new Uint16Array(more.buffer,more.byteOffset,more.length/2),a.frames*65*12);
  const d={man,tex:{image:{data}},off:[],len:[],grips:ext.grips[kind]};
  for (const c of man.clips) { d.off[T[c.name]]=c.off; d.len[T[c.name]]=c.len; }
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

import { dockEdges, hitsDeck, exitEdge, planPull, pullFrame } from '../client/js/player/ledge-pull.js';
import { boardingPose, DOCK_STAND } from '../client/js/render/swim-poses.js';
import { LADDER, rungTop, dockDecks, dockLadders, dockWalls, dockContact, toWorldAt } from '../shared/dock-layout.js';

for (const kind of ['marina','lakedock']) {
  const sea=kind==='marina',wy=sea?-2.4:31.1;
  const m={id:'test',x:612,z:-97,wy,y:wy+2.4,rot:1.84,kind};
  const decks=dockDecks(m),edges=dockEdges(decks,dockLadders(m)),boxes=dockWalls(m);
  const blocked=(x,z,y)=>boxes.some(b=>dockContact(b,x,z,.26,y)>y+.36);
  const from=(s,f,angle)=>({...toWorldAt(m,s,f),yaw:m.rot+angle,y:wy-1.28});
  const pos=from(sea?-30.48:-11.48,6,-Math.PI/2);
  const low=exitEdge(edges,pos,wy,blocked);
  const dock=from(sea?-50:-16,sea?-6.5:-5.5,0);
  const ladder=exitEdge(edges,dock,wy,blocked);
  test(kind+': stop outside the float, reject blocked landings, climb the ladder gap',()=>{
    assert.ok(low&&!low.ladder&&Math.abs(low.y-wy-(sea?.45:.35))<.001);
    assert.ok(hitsDeck(decks,pos,low.tx,low.tz));
    assert.ok(!hitsDeck(decks,pos,pos.x,pos.z));
    assert.equal(exitEdge(edges,pos,wy,()=>true),null);
    assert.ok(ladder?.ladder);
    if(sea) assert.equal(exitEdge(edges,from(-49,-6.5,0),wy,blocked),null);
    for (const [p,e] of [[pos,low],[dock,ladder]]) {
      const plan=planPull(p,e,[1,1],wy);
      let prev=p;
      for (let i=0;i<=200;i++) {
        const n=pullFrame(plan,plan.duration*i/200);
        assert.ok(dist(n,prev)<.115);
        assert.ok(!blocked(n.x,n.z,n.y));
        prev=n;
      }
      assert.ok(dist(prev,{x:e.tx,y:e.ty,z:e.tz})<.001);
    }
  });
  test(kind+': both palms follow the lip and rungs across the rig library',()=>{
    const kinds=Object.keys(JSON.parse(fs.readFileSync(new URL('../client/assets/chars/extra-clips.json',import.meta.url))).grips);
    let worst=0;
    for (const [idx,kind] of kinds.entries()) {
      const rig=poseRig(model(kind)),size=[[.84,.85],[1,1],[1.18,1.22]][idx%3];
      for(const [at,e] of [[pos,low],[dock,ladder]]) {
        const a=planPull(at,e,size,wy);
        const [H,B]=size, W=H*B;
        let last=null, lastHold=null;
        for(let frame=0;frame<=Math.ceil(60*a.duration);frame++) {
          const q=pullFrame(a,frame/60), {u,climb:c}=q, p=boardingPose(rig,c,u);
          assert.ok(p.M.every(m=>m.every(Number.isFinite)));
          // A lean must not pull the spine away from the pelvis or
          // make the neck take the whole forward bend.
          if (u>.22) {
            assert.ok(len(sub(p.at(11),app(p.M[0],p.J[11])))<.002,kind+' waist seam '+u);
            const up=[0,1,0];
            assert.ok(dot(rotv(p.M[38],up),rotv(p.M[13],up))>.87,kind+' neck '+u);
          }
          // Measured in the rendered edge frame, independent of the grip solver.
          const where=v=>[q.y+v[1]*H-e.y,(q.x-e.x)*e.nx+(q.z-e.z)*e.nz+v[2]*W];
          let hands=0, shoes=0;
          const holds=[];
          for(const [i,side,j,sign] of [[0,'L',3,1],[1,'R',8,-1]]) {
            const palm=palmAt(p,rig,side), [py,pz]=where(palm);
            const lead=c.side===sign;
            const release=e.ladder ? (lead ? .527 : .563) : (lead ? .456 : .534);
            if(u>=.227 && u<=release) {
              const error=len(sub(palm,i ? c.right : c.left));
              worst=Math.max(worst,error*Math.max(H,W));
            }
            if(u>.22) {
              const hand=i ? 44 : 17, grip=mul(p.M[hand],rig.d.grips[side]);
              const fore=nrm(sub(p.at(hand),p.at(hand-1)));
              const along=rotv(grip,[0,1,0]);
              assert.ok(dot(fore,along)>.61,kind+' folded wrist '+u);
              if(e.ladder && c.posts[i]===1 && u<=release)
                assert.ok(sign*grip[2]<0,kind+' inverted hand on post '+u);
            }
            const ankle=p.at(j), [fy,fz]=where(ankle);
            const bottom=fy-(rig.J[j][1]+.003)*H;
            if(last) {
              // A twist at swim entry or an extra walk frame on exit can
              // throw the shoe across the avatar in one rendered frame.
              assert.ok(len(sub(ankle,last.at(j)))<.10,kind+' ankle jump '+u);
              assert.ok(len(sub(p.at(j-1),last.at(j-1)))<.108,kind+' knee jump '+u);
            }
            if(e.ladder && u>=.24 && u<=.47) {
              const rail=Math.round((-py-LADDER.first)/LADDER.pitch);
              const onRung=rail>=0 && Math.abs(py-rungTop(rail))<.025 && Math.abs(pz+LADDER.out)<.043;
              const onPost=py>0 && Math.abs(Math.abs(palm[0]*W)-LADDER.half)<.055 && Math.abs(pz+.2)<.038;
              if(onRung || onPost) hands++;
              holds.push([py,pz]);
              const tread=Math.round((-bottom-LADDER.first)/LADDER.pitch);
              if(tread>=0 && Math.abs(bottom-rungTop(tread))<.004 && Math.abs(fz+.13*W+LADDER.out)<.004) shoes++;
            }
            if((lead && u>=.65 && u<=.823) || (!lead && u>=.832) || u>=.938) {
              assert.ok(Math.abs(bottom)<.009,kind+' sole not planted '+bottom);
              assert.ok(Math.abs(fz-(lead&&u<.83 ? .31 : 1)*.62)<.007,kind+' sliding '+fz);
              assert.ok(Math.abs(p.M[j][6])<.001,kind+' planted pitch');
            }
          }
          if(holds.length) {
            assert.ok(hands && shoes,kind+' missing ladder support '+u);
            if(lastHold) assert.ok(holds.some(([y,z],i)=>Math.hypot(y-lastHold[i][0],z-lastHold[i][1])<.003),
              kind+' both hands moving '+u);
            lastHold=holds;
          }
          last=p;
        }
      }
    }
    assert.ok(worst<.025,'worst palm drift '+worst);
  });
}
test('shore pull-up requires a ledge, not a beach, cliff, submerged rock or narrow peak',()=>{
  const detect=f=>exitEdge([],{x:0,z:0,yaw:0},0,()=>false,(x,z)=>f(z));
  assert.ok(detect(z=>z>.42 ? .58:-1.2));
  for(const f of [z=>z*.3,z=>z>.42 ? 1.7:-1.2,z=>-.08,z=>z>.42&&z<.6 ? .58:-1.2]) assert.equal(detect(f),null);
});

test('a dock exit settles into the fitted, clocked idle without re-scaling the limbs',()=>{
  const fit=[.021,.026,-.012];
  for(const kind of ['m01','m15','f01','f18']) {
    const rig=poseRig(model(kind));
    for(const ladder of [false,true]) {
      const y=ladder ? 1.6 : .45;
      const plan=planPull({x:0,z:-.27,y:-1.3,yaw:0},
        {ladder,x:0,z:0,nx:0,nz:1,y,tx:0,tz:.62,ty:y},[1,1],0);
      const clip=kind[0]==='m' ? T.wait_02 : T.idle_male;
      assert.ok(rig.d.len[clip]);
      let last;
      for(let i=54;i>=0;i--) {
        const t=plan.duration-i/60, {u,climb}=pullFrame(plan,t);
        const phase=1.51+t/6;
        const p=boardingPose(rig,{...climb,standing:{clip,phase,fit}},u);
        for(const j of [1,2,3,6,7,8,11,13,15,16,17,38,39,42,43,44]) {
          const m=p.M[j];
          const volume=dot(rotv(m,[1,0,0]),cross(rotv(m,[0,1,0]),rotv(m,[0,0,1])));
          assert.ok(Math.abs(volume-1)<.005,kind+' scale '+j+' at '+u);
          if(last && u>=DOCK_STAND) assert.ok(len(sub(p.at(j),last.at(j)))<.015,kind+' pop '+j);
        }
        if(u>=DOCK_STAND) {
          const b=sample(rig,clip,phase%1);
          for(const [j,sign] of [[3,0],[8,0],[39,0],[15,1],[17,1],[42,-1],[44,-1]]) {
            const shift=sign ? rotv(b.M[13],[sign*fit[0],fit[1],fit[2]]) : [0,0,0];
            assert.ok(len(sub(p.at(j),add(b.at(j),shift)))<1e-6,kind+' wrong idle '+j);
          }
        }
        last=p;
      }
    }
  }
});
