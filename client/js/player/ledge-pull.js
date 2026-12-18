// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Surface exits. Work in the deck's actual frame: +n is onto the deck and
// +t runs along the lip. Never infer a landing from a swimmer's height alone.
import { deckTop, LADDER, rungTop } from '../../../shared/dock-layout.js';
import { ramp } from './rail-climb.js';

const mix = (a,b,t) => a+(b-a)*t;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const reach = 1.02, handRoom = .34, freeboard = .96;

export function dockEdges(decks, ladders) {
  const edges = [];
  for (const d of decks) {
    if (d.kind === 'gang') continue; // truss, not a grab rail
    const c = Math.cos(d.rot), s = Math.sin(d.rot);
    for (const [nx,nz,depth,span] of [[c,-s,d.hw,d.hd],[-c,s,d.hw,d.hd],[s,c,d.hd,d.hw],[-s,-c,d.hd,d.hw]]) {
      const x = d.x-nx*depth, z = d.z-nz*depth;
      const rails = [];
      for (const l of ladders) {
        const u = (l.x-x)*nz-(l.z-z)*nx;
        if (Math.abs(u) < span && Math.abs((l.x-x)*nx+(l.z-z)*nz)<.22) rails.push(u);
      }
      edges.push({d,x,z,nx,nz,span,depth,rails});
    }
  }
  return edges;
}

// Surface swimming meets the side of a float, rather than passing through
// its decking. Allow escape if surfacing below one or arriving via a warp.
export function hitsDeck(decks, p, x, z) {
  for (const d of decks) {
    if (Math.abs(d.x-x)+Math.abs(d.z-z) > 1.42*(d.hw+d.hd+1)) continue;
    if (deckTop(d,x,z,.26) == null) continue;
    const gap = (a,b) => {
      const c = Math.cos(d.rot), s = Math.sin(d.rot);
      return Math.max(Math.abs((a-d.x)*c-(b-d.z)*s)-d.hw,Math.abs((a-d.x)*s+(b-d.z)*c)-d.hd);
    };
    if (gap(x,z)<gap(p.x,p.z)-1e-6) return true;
  }
  return false;
}

export function exitEdge(edges, p, level, blocked, topAt) {
  let best = null, score = Infinity;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  for (const {d,x,z,nx,nz,span,depth,rails} of edges) {
    const gap = (x-p.x)*nx+(z-p.z)*nz;
    if (gap < -.16 || gap > reach) continue;
    const along = (p.x-x)*nz-(p.z-z)*nx;
    if (Math.abs(along) > span+.19) continue;
    const rung = rails.find(u=>Math.abs(u-along)<.53);
    const ladder = rung !== undefined;
    const a = ladder ? rung : clamp(along,handRoom-span,span-handRoom);
    const distance = Math.hypot(gap,along-a);
    const facing = fx*nx+fz*nz;
    if (distance>reach || (distance>.55 && facing<.12)) continue;
    const cost = distance-.18*facing-(ladder?.25:0);
    if (cost >= score) continue;
    const ex=x+nz*a, ez=z-nx*a, y=deckTop(d,ex,ez,.001);
    if (y==null || y-level<.05 || y-level>(ladder?1.85:freeboard)) continue;
    const inset=Math.min(.62,depth), tx=ex+nx*inset, tz=ez+nz*inset;
    const ty=deckTop(d,tx,tz);
    if (ty==null || Math.abs(ty-y)>.16 || blocked(ex,ez,y) || blocked(tx,tz,ty)) continue;
    best={x:ex,y,z:ez,nx,nz,tx,ty,tz,ladder};
    score=cost;
  }
  if (best || !topAt) return best;
  // Probe only along the approach, not through a cliff to ground behind it.
  // A ramp/beach stays a walk-out; require a real lip and room for both feet.
  for (const angle of [0,-.46,.46]) {
    const nx=Math.sin(p.yaw+angle), nz=Math.cos(p.yaw+angle);
    const h=(r,w=0)=>topAt(p.x+nx*r+nz*w,p.z+nz*r-nx*w);
    let prev=h(0);
    for (let r=.12;r<=reach;r+=.12) {
      const y=h(r);
      if (y<level+.05) { prev=y; continue; }
      if (y>level+freeboard || y-prev<.28) break;
      const ty=h(r+.4);
      if ([ty,h(r+.23),h(r+.4,.16),h(r+.4,-.16)].some(v=>!Number.isFinite(v)||Math.abs(v-y)>.21)) break;
      const x=p.x+nx*r, z=p.z+nz*r, tx=x+nx*.4, tz=z+nz*.4;
      if (blocked(x,z,y) || blocked(tx,tz,ty)) break;
      return {x,y,z,nx,nz,tx,ty,tz,ladder:false};
    }
  }
  return null;
}

// Keep the clock deterministic for remote playback. The hands reach visible
// rungs first; the submerged shoes start several treads below the hands.
const beat = .385, approach = .61, finish = 1.47, haul = .67;
export function planPull(p, edge, size, level) {
  const {x,y,z,yaw}=p, height=edge.y-level;
  let steps=0, first=0;
  if (edge.ladder) {
    first=Math.max(0,Math.round((height-.54-LADDER.first)/LADDER.pitch));
    // Do not put a foot below the last submerged rung, even on tall builds.
    const last=Math.ceil((height+LADDER.bottom-LADDER.first)/LADDER.pitch)-1;
    steps=Math.min(last,first+Math.max(2,Math.floor(1.144*size[0]/LADDER.pitch)));
  }
  return {x,y,z,yaw,edge,size,first,steps,duration:approach+(steps ? steps*beat : haul)+finish};
}

// One side changes holds per beat, passing the supporting side. Pull a hand
// (or a toe) away from the ladder *before* lifting it past the next tread.
function transfer(start, progress, movesFirst, hand) {
  const i=Math.floor(progress), f=progress-i;
  const moving=(i%2===0)===movesFirst;
  const from=start-Math.max(0,i-(moving ? 1 : 0));
  const to=moving ? start-i-1 : from;
  const lift=moving ? ramp(f,hand ? .21 : .16,hand ? .89 : .83) : 0;
  const away=moving ? ramp(f,.035,.29)*(1-ramp(f,.74,.97)) : 0;
  return {from,to,lift,away};
}

function grip(i,sign) {
  // At the top continue onto the orange posts, then the rounded returns.
  if (i>=0) return [sign*.174,rungTop(i)+.013,-LADDER.out-.018];
  return [sign*(LADDER.half-.022),i===-1 ? .132:i===-2 ? .461:i===-3 ? .652 : .695,-.23];
}

export function pullFrame(plan, elapsed) {
  const {edge:e,size:[H,build],steps,first,duration}=plan, W=H*build;
  const t=clamp(elapsed,0,duration), end=duration-finish;
  const u=t<approach ? .24*t/approach : t<end ? .24+.23*(t-approach)/(end-approach) : .47+.53*(t-end)/finish;
  // u: approach to .24, climb to .47, then step through. progress is in rungs.
  const progress=clamp((t-approach)/beat,0,steps);
  const side=steps%2===0 ? 1 : -1, enter=ramp(u,0,.226);
  const face=Math.atan2(e.nx,e.nz), turn=face-plan.yaw;
  const yaw=plan.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*ramp(u,0,.185);
  const depth=Math.hypot(e.tx-e.x,e.tz-e.z);
  // Root and contact targets in the fixed edge frame, positive onto deck.
  const start=steps ? -LADDER.out-(.358+.03*ramp(W,.66,.8))*W : -(.306+.032*(1-ramp(u,.33,.441)))*W;
  const over=ramp(u,steps ? .495 : .528,steps ? .817 : .854), settle=ramp(u,.747,.932);
  const forward=mix(mix(start,.35*depth,over),depth,settle);
  const x=mix(plan.x,e.x+e.nx*forward,enter), z=mix(plan.z,e.z+e.nz*forward,enter);
  const k=Math.floor(progress), f=progress-k;
  const rung=rungTop(steps-k)+LADDER.pitch*(.36*f+.64*ramp(f,0,1));
  const base=steps ? rung-.445*H : H*(-1.395+.74*ramp(u,.265,.47));
  const stand=ramp(u,steps ? .485 : .53,steps ? .744 : .712), straighten=ramp(u,.77,.928);
  const body=mix(base,-.143*H,stand)*(1-straighten)+(e.ty-e.y)*over;
  const y=mix(plan.y,e.y+body,enter);
  const local=([a,b,d])=>[a/W,(b-body)/H,(d-forward)/W];
  const hand=sign=>{
    if (!steps) return {at:local([sign*.244*W,.013,.047]),post:0};
    const {from,to,lift,away}=transfer(first,progress,sign<0,true);
    const a=grip(from,sign), b=grip(to,sign);
    const point=a.map((v,i)=>mix(v,b[i],lift));
    point[2]-=.069*away;
    const post=i=>i<0 ? 1 : 0;
    return {at:local(point),post:mix(post(from),post(to),lift)};
  };
  const foot=sign=>{
    const {from,to,lift,away}=transfer(steps,progress,sign>0,false);
    const toe=local([sign*Math.min(.115*W,.142),mix(rungTop(from),rungTop(to),lift),-LADDER.out-.146*away]);
    return {toe,pitch:.26*Math.sin(Math.PI*lift)};
  };
  const l=hand(1),r=hand(-1),pair=steps ? [foot(1),foot(-1)] : null;
  return {x,y,z,yaw,u,idle:ramp(u,.884,1),climb:{boarding:true,dock:true,u,side,
    left:l.at,right:r.at,posts:[l.post,r.post],feet:pair?.map(p=>p.toe),pitch:pair?.map(p=>p.pitch),
    lip:-forward/W,rail:(e.y-y)/H,deck:(e.ty-y)/H,depth:depth/W,progress}};
}
