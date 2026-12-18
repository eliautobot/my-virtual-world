// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared contact and timing rules for the local swimmer and dive companions.
// Only ever query DiveHunt's visible wildlife list, never scene meshes or avatars.
import { KNIVES, TIDEGLASS } from '../../../shared/fishing-gear.js';
import { canHandCatch, HAND_REACH } from '../../../shared/dive-catch.js';
import { available, gap, contact } from './tide-line.js';

const { min, max, sin, cos } = Math;
export const isBlade = id => KNIVES.some(k=>k.id===id);
export function loadout(store) {
  const owned = store?.knives || [];
  return ['fists', ...KNIVES.filter(k=>owned.includes(k.id)).map(k=>k.id), ...(store?.spear?[TIDEGLASS.id]:[])];
}
export function cycle(slots, current, direction) {
  return slots[(max(0,slots.indexOf(current))+Math.sign(direction)+slots.length)%slots.length];
}

// Every diver owns their own sequence. Aiming, browsing, or a rejected
// input never advances it. The preview and contact use the same attack.
export function nextStrike(d, weapon) {
  if (weapon==='fists') return 'punch';
  return d.pose.melee?.weapon===weapon && d.combo ? 'slash' : 'stab';
}

// Test reach in body space, not from the chase camera. A near flank may
// be within range even if the origin of a long swimmer is metres away.
export function closeTarget(list, d, action, t, visible, contactFrame=false) {
  const {body,dir}=d, hand=action==='grab', point=action==='stab';
  const reach=hand?HAND_REACH+(contactFrame?.19:0):point?1.72:action==='slash'?1.59:1.26;
  // The point can reach slightly farther than the edge but can't clip
  // a second fish off to the side of the sight.
  const cone=hand?.53:point?.86:action==='slash'?.54:.69;
  let best=null, score=Infinity;
  for (const f of list) {
    if (!available(f,t) || (hand && (f.giant || !canHandCatch(f.species,f.span)))) continue;
    const half=hand?0:f.span*(f.round?.09:f.span>2?.4:.32);
    const radius=!hand && f.span>1.25?f.span*(f.round?.165:f.span>10?.072:.105):0;
    if (gap(body,f)>reach+half+radius) continue;
    let hit=f;
    if (half) {
      const y=f.yaw||0, p=f.pitch||0;
      const x=body.x+.89*dir.x-f.x, h=body.y+.89*dir.y-f.y, z=body.z+.89*dir.z-f.z;
      const along=(x*sin(y)+z*cos(y))*cos(p)-h*sin(p);
      hit=contact(f,max(-half,min(half,along)));
    }
    // The hands meet the skin, not the spine of a whale or the centre of a mantle.
    if(radius){
      const k=Math.min(.91,radius/Math.max(.01,gap(body,hit)));
      hit={x:hit.x+(body.x-hit.x)*k,y:hit.y+(body.y-hit.y)*k,z:hit.z+(body.z-hit.z)*k};
    }
    const dist=gap(body,hit);
    if (dist>reach || dist<.04) continue;
    const ahead=((hit.x-body.x)*dir.x+(hit.y-body.y)*dir.y+(hit.z-body.z)*dir.z)/dist;
    if (ahead<cone) continue;
    // A small animal must be close to the attack line even at full
    // extension. Test the visible flank above, not just its origin.
    const lateral=point ? dist*Math.sqrt(max(0,1-ahead*ahead)) : 0;
    if(point && lateral>.21+f.span*(f.round?.24:.14))continue;
    const rank=dist+1.25*(1-ahead)+lateral;
    if (rank>=score || !visible(body,hit)) continue;
    best={f,hit,dist}; score=rank;
  }
  return best;
}

// Each clip owns a single contact marker. Integrate rather than testing
// equality so a missed render frame can't skip or repeat an inventory claim.
const duration={punch:.445,stab:.485,slash:.445,grab:1.57};
export function beginMove(d, weapon, fish=null) {
  if (d.move || d.pose.rack?.draw || d.line.state!=='idle') return false;
  const blade=isBlade(weapon), m=d.pose.melee;
  if (blade ? fish || m?.weapon!==weapon || m.ready<.93 : weapon!=='fists'||m && m.weapon!==weapon) return false;
  const restrained=d.grapple?.mode==='bite'||d.grapple?.mode==='wrap';
  if(restrained && fish)return false;
  const action=fish?'grab':restrained && blade?'stab':nextStrike(d,weapon);
  if (action==='punch') d.lastFist=d.lastFist==='R'?'L':'R';
  // Choose the supporting hand at reach time. Don't switch grips halfway
  // through closing on a moving animal or while lowering it to stow.
  const side=fish||blade||restrained?'R':d.lastFist;
  const backhand=action==='slash' && d.combo===2;
  d.move={action,weapon,side,backhand,target:fish,twoHand:!!fish && fish.span>=.36,elapsed:0};
  d.guard=0;
  return true;
}

export function stepClose(d, weapon, dt, events) {
  const a=d.move, prev=d.pose.melee;
  if(d.combo){
    if(!a)d.comboLeft-=dt;
    if(d.comboLeft<=0 || !weapon || weapon!==prev?.weapon)d.combo=0;
  }
  if (!weapon || (a && a.weapon!==weapon)) {
    if (a) events.cancel(d,a);
    d.move=d.pose.melee=null;d.guard=0;
    return;
  }
  const blade=isBlade(weapon);
  d.guard=weapon==='fists'?max(0,(d.guard||0)-dt):0;
  // Stow the old blade before drawing a different one or the spear.
  const up=a || blade || d.guard>0;
  const rising=up && (!prev || prev.weapon===weapon);
  const ready=max(0,min(1,(prev?.ready||0)+dt*(rising?(blade?3.7:7.5):-5)));
  if (!ready && !a) { d.pose.melee=null;return; }
  const m=d.pose.melee??={weapon,side:'R'};
  m.ready=ready;
  m.action=a?.action||'idle';m.backhand=!!a?.backhand;
  m.side=a?.side||'R';m.twoHand=!!a?.twoHand;m.fish=null;m.u=0;
  if (!a) return;
  a.elapsed+=dt;
  const grab=a.action==='grab';
  // A quick scoop, a long visible struggle and a short stow.
  m.u=min(1,grab && a.elapsed<.16 ? a.elapsed*1.5 :
    grab ? .24+.76*(a.elapsed-.16)/(duration.grab-.16) : a.elapsed/duration[a.action]);
  if (!a.contacted && m.u>=(grab?.24:.4)) {
    a.contacted=true;
    events.contact(d,a);
  }
  if (grab && a.caught && m.u>=.24 && m.u<.86) m.fish=a.caught;
  if (m.u===1) {
    if(blade){
      // Stab → descending forehand → descending backhand. Leave enough
      // time for a companion's normal 1.7 s decision interval, too.
      d.combo=d.grapple?0:a.action==='stab'?1:a.backhand?0:2;
      d.comboLeft=2;
    }
    d.move=null;d.guard=grab?0:.91;
    if (a.caught) events.finish(d,a);
  }
}
