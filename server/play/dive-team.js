// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Followers swimming from shore or from reserved deck spots. The harbour
// remains the authority for seats; dive rows only replace a body's pose.
import { PF_OBSERVING } from '../../shared/playerproto.js';
import { evalPlan } from '../sim/plan.js';
import { TIDEGLASS } from '../../shared/fishing-gear.js';

export const DIVE_ACTIONS={
  dive:'Jump in and dive with my companion', hunt:'Arm my Tideglass and fish underwater',
  swimonly:'Disarm and swim beside my companion', dive_net:'Fish with my dive net',
  dive_cut:'Cut my fishing line', dive_up:'Surface and breathe', reboard:'Swim back and climb aboard',
  buy_dive:'Buy my own Tideglass at this dock store'
};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const move=(a,b,max)=>a+Math.min(max,Math.max(-max,b-a));
export class DiveTeam {
  constructor(crew){this.host=crew;this.active=new Map();this.hold=new Set();}
  wet(p){
    const h=this.host.harbour;
    if(!p || p.ctx!==-1 || p.boatId || p.vehicleId || p.aircraftId || p.flags&PF_OBSERVING)return null;
    const w=h.waterAt?.(p.x,p.z);
    // Follow across a long, shallow beach before the swimmer is out of reach.
    return w && w.level-h.groundAt(p.x,p.z)>.16 && p.y<w.level-.11?w:null;
  }
  has(id){return !!this.host.angler?.holds(-id)?.gear.has(TIDEGLASS.id);}
  forOwner(owner,id){
    const d=this.active.get(id),a=d&&this.host.sim.agents[d.i];
    if(!a || d.owner!==owner || this.host.now()-d.seen>2300 || a.order?.lead?.kind!=='player' ||
      a.order.lead.id!==owner || !['net','hunt'].includes(d.mode) || d.depth<.26)return null;
    return d;
  }
  end(id,a){
    if(!this.active.delete(id))return;
    if(a?.ride?.swim){a.ride=null;this.host.sim.brain.reorder(a,true);}
    this.host.changed();
  }
  begin(a,rec,owner,p,b,w,entry){
    const h=this.host,m=h.crew.get(rec.id);
    if(b&&(!m||m.boat!==b.id || a.ride?.until>h.sim.now() || a.ride?.leaving))return null;
    const start=b?h.spotAt(b,m.spot):evalPlan(a.plan,h.sim.now());
    if(!b && (a.ride || start.ctx!==-1 || gap(start,p)>21))return null;
    const owns=this.has(rec.id),now=h.now();
    if(m?.fishing)h.rodAway(m,'dive');
    const d={agent:rec.id,i:a.i,owner,name:String(rec.name).slice(0,40),boat:b?.id||null,
      x:start.x,y:start.y,z:start.z,yaw:start.yaw||0,kit:'deep',spear:owns,
      mode:owns?'hunt':'net',cut:0,air:210,depth:0,seen:now,start:now,level:w.level,
      landing:entry||null,solo:!!entry,side:a.i%2?1:-1};
    if(!b)a.ride={vid:'swim:'+a.i,swim:true,at:h.sim.now(),x:d.x,y:d.y,z:d.z};
    this.active.set(rec.id,d);
    h.toAccount(owner,{t:'crew_note',text:rec.name+' is joining your dive · '+(owns?'Tideglass':'Net')});
    h.changed();return d;
  }
  watch(a,rec,owner){
    const h=this.host,H=h.harbour,p=h.players.byId.get(owner),b=h.boatOfLead(owner);
    let d=this.active.get(rec.id);
    if(d && (d.owner!==owner || d.boat!==(b?.id||null) || !a.ride || a.ride.leaving)){
      this.end(rec.id,a);d=null;
    }
    const w=this.wet(p);
    if(!w)this.hold.delete(rec.id);
    if(!d && w && !this.hold.has(rec.id) && (!b || b.divers?.has(owner)))d=this.begin(a,rec,owner,p,b,w);
    if(!d)return false;
    if(!p || p.flags&PF_OBSERVING || (!w && !b)){
      this.end(rec.id,a);return false;
    }
    const t=h.now(),dt=Math.min(1,Math.max(.015,(t-d.seen)/1000));d.seen=t;
    if(w){d.solo=false;d.level=w.level;}
    const at=b&&h.spotAt(b,h.crew.get(rec.id)?.spot||0);
    if(b && !w && !d.solo)d.mode='return';
    if(b && d.solo && (Math.abs(b.pose.v)>1.5 || t-d.start>70000))d.mode='return';
    const back=d.mode==='return',takeoff=b && t-d.start<910;
    const leader=d.solo?d.landing:p,s=d.side*(1.74+(a.i%3)*.4);
    let x=leader.x+s*Math.cos(leader.yaw||0),z=leader.z-s*Math.sin(leader.yaw||0);
    if(takeoff){const entry=d.landing||H.splashPoint?.(b,p);if(entry){x=entry.x;z=entry.z;}}
    if(back){x=at.x;z=at.z;}
    let dest=H.waterAt(x,z);
    if(!dest || dest.kind!==(w?.kind||dest?.kind)||dest.level-H.groundAt(x,z)<.13){
      x=leader.x;z=leader.z;dest=H.waterAt(x,z);
    }
    const dist=Math.hypot(x-d.x,z-d.z),k=Math.min(1,(back?5.5:4.9)*dt/Math.max(.01,dist));
    d.x+=(x-d.x)*k;d.z+=(z-d.z)*k;
    d.yaw=dist>.24?Math.atan2(x-d.x,z-d.z):leader.yaw||0;
    const floor=H.groundAt(d.x,d.z);
    d.wade=!b && d.level-floor<1.25;
    const surface=d.level-1.26;
    if(!back && (d.air<8||d.depth>143))d.mode='up';
    const goal=back||d.mode==='up'||takeoff?surface:d.solo?surface-4:Math.min(surface,p.y+.15);
    d.y=d.wade ? floor : move(d.y,Math.max(floor+.12,goal),dt*(goal>d.y?4.4:4.1));
    d.depth=Math.max(0,d.level-d.y-1);
    if(d.depth>.42)d.air=Math.max(0,d.air-dt);else d.air=Math.min(210,d.air+dt*26);
    if(back && ((dist<2.4 && d.depth<.5)||gap(at,d)>48)){
      this.end(rec.id,a);if(w)this.hold.add(rec.id);return false;
    }
    // A diver too far from a departing boat is recovered, never teleported
    // to the person driving it while still flagged as underwater.
    if(gap(d,leader)>64 && !back){this.end(rec.id,a);return false;}
    Object.assign(a.ride,{x:d.x,y:d.y,z:d.z,yaw:d.yaw,use:'commute',icon:'🤿',label:back?'Climbing aboard':d.wade?'Wading together':d.mode==='up'?'Surfacing':d.mode==='swim'?'Diving together':'Underwater fishing'});
    if(t-(d.planned||0)>1900){d.planned=t;h.sim.brain.reorder(a,true);}
    h.changed();return true;
  }
  rows(){
    const out=[];
    for(const d of this.active.values()){
      if(this.host.now()-d.seen>2400){this.end(d.agent,this.host.sim.agents[d.i]);continue;}
      out.push([d.boat,d.i,0,0,0,null,{agent:d.agent,owner:d.owner,name:d.name,x:d.x,y:d.y,z:d.z,
        depth:d.depth,wade:!!d.wade,air:Math.round(d.air),mode:d.mode,kit:d.kit,cut:d.cut,yaw:d.yaw,level:d.level}]);
    }
    return out;
  }
  offer(ctx){
    const rec=ctx.rec,h=this.host,m=h.crew.get(rec.id),d=this.active.get(rec.id);
    if(d)return ['dive','dive_net','swimonly','dive_up',...(d.spear?['hunt','dive_cut']:[]),...(d.boat?['reboard']:[])];
    if(m){
      const b=h.harbour.all.get(m.boat);
      if(b && Math.abs(b.pose.v)<=1.5 && h.harbour.splashPoint?.(b,{id:m.owner}))return ['dive'];
    }
    if(ctx.leader?.account && this.wet(h.players.byId.get(ctx.leader.account)))return ['dive'];
    return [];
  }
  run(ctx,kind){
    const h=this.host,{a,rec}=ctx;
    const answer=(ok,msg)=>({ok,kind,text:rec.name+' · '+msg,brain:msg,effects:{}});
    if(kind==='buy_dive'){
      const st=h.storeNear(a);
      if(!st||!h.angler?.buyForAgent)return answer(false,'Visit the Marina counter first');
      try{
        const r=h.angler.buyForAgent(rec.id,st.b,{id:TIDEGLASS.id});
        h.note(rec.id,'activity','Bought a Tideglass for underwater fishing');
        return answer(true,'Bought '+r.bought);
      }catch(e){return answer(false,e.message||'The purchase could not be completed');}
    }
    const m=h.crew.get(rec.id),owner=m?.owner??ctx.leader?.account;
    if(!owner || a.order?.lead?.id!==owner || a.order.lead.kind!=='player')return answer(false,'Follow your diving companion first');
    let d=this.active.get(rec.id);
    if(!d && kind==='dive'){
      this.hold.delete(rec.id);
      const b=h.boatOfLead(owner),p=h.players.byId.get(owner),w=this.wet(p);
      const q=b && !w && Math.abs(b.pose.v)<=1.5 && h.harbour.splashPoint?.(b,p);
      if(w||q)d=this.begin(a,rec,owner,p,b,w||h.harbour.waterAt(q.x,q.z),q||null);
    }
    if(!d||d.owner!==owner)return answer(false,'Swim together or stop the boat over deep water first');
    if(kind==='hunt')d.spear=this.has(rec.id);
    if(kind==='hunt' && !d.spear)return answer(false,'Buy your own Tideglass at the dock store first');
    if(kind==='reboard'&&!d.boat)return answer(false,'No boat on this dive');
    if(kind==='dive_cut')d.cut++;
    else d.mode=({dive:d.spear?'hunt':'net',hunt:'hunt',swimonly:'swim',dive_net:'net',dive_up:'up',reboard:'return'})[kind];
    h.changed();return answer(true,DIVE_ACTIONS[kind]);
  }
}
