// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { hurt } from './vitals.js';

// The contact report is an enum, never an amount or another player's id.
// Pass three quarters of the original impact to the receiving body only.
const strike=(base,label)=>Object.freeze([base*.75,label]);
export const INJURY = Object.freeze({
  bite:strike(24,'Bite'), tear:strike(12,'Tearing bite'), ram:strike(15,'Head strike'),
  tail:strike(18,'Tail strike'), squeeze:strike(8,'Constricted'), nip:strike(6,'Beak'),
  beak:strike(100,'Pulled into the beak')
});
export const seaInjury = kind => typeof kind==='string' && Object.hasOwn(INJURY,kind) ? INJURY[kind] : null;

// Temporary encounter state belongs to the body, not the predator, the
// socket, or the save file. Switching attackers must not renew protection.
const contacts=new WeakMap();
const REST_MS=10000;
export function applySeaHit(v,kind,now){
  const hit=seaInjury(kind);
  if(!hit || !Number.isFinite(now) || !v?.health || v.downMs || v.immuneMs>0)return null;
  const last=contacts.get(v);
  if(last && now-last.at<1350)return null;
  // Keep whole-number meters without rounding every glancing blow up.
  // Two tail strikes cost 27 HP; four head strikes cost 45 HP.
  const exact=hit[0]+(v.health===100?0:(last?.fraction??0));
  const amount=Math.floor(exact);
  const opening=!last || now-last.at>=REST_MS;
  const loss=Math.min(amount,opening?v.health-1:v.health);
  contacts.set(v,{at:now,fraction:exact-amount});
  // Even at 1 HP the first contact consumes the grace period. A further
  // bite or tear can still down the diver if they don't escape.
  if(!loss){v.immuneMs=1200;return 0;}
  return hurt(v,loss);
}
