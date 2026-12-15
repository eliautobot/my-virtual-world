// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Deterministic in-channel boulders and local impact spray.
import * as THREE from 'three';
import { channelFooting } from './water-scene-obstacles.js';
import { buildBoulders } from './river-boulders.js';
import { createSplashBatch } from './river-boulder-splash.js';
import { GU } from './scene.js';
import { riverSpeed } from './water-flow.js';
const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
export function riverObstacles(island,cap=128){
  const out=[];
  for(let ri=0;ri<island.rivers.length&&out.length<cap;ri++){
    const R=island.rivers[ri],spacing=Math.max(45,(R.pts.at(-1)?.s||0)/Math.max(8,Math.floor(cap/island.rivers.length)));let last=-100;
    for(let i=2;i<R.pts.length-2&&out.length<cap;i++){
      const q=R.pts[i],a=R.pts[i-1],b=R.pts[i+1],ds=Math.hypot(b.x-a.x,b.z-a.z)||1,slope=Math.max(0,(a.y-b.y)/ds),seed=ri*271+i*17;
      if(q.s-last<spacing||q.w<4.5||slope<.0015||slope>.18)continue;
      if(R.drops?.some(d=>Math.abs(d.i-i)<4))continue;
      const dx=(b.x-a.x)/ds,dz=(b.z-a.z)/ds,cross=(hash(seed)-.5)*q.w*.6,x=q.x-dz*cross,z=q.z+dx*cross;
      if(island.lakes?.some(k=>Math.hypot(k.x-x,k.z-z)<k.r*1.15))continue;
      const ground=island.height(x,z),depth=q.y-ground;if(depth<.15||depth>2.6)continue;
      const radius=Math.min(q.w*.16,.48+hash(seed+1)*.42);
      out.push({x,z,y:q.y,ground,s:q.s,cross,r:radius,dx,dz,speed:riverSpeed(Math.min(1,slope*3)),river:R.id,seed});last=q.s;
    }
  }
  return out;
}
export const ROCK_GLSL=/* glsl */`
// xy: across/downstream from the rock, z radius, w upstream speed. Potential flow round a cylinder.
vec2 rockPotential(vec4 rock){float a=rock.z*rock.z/max(dot(rock.xy,rock.xy),rock.z*rock.z);return rock.xy*vec2(1.0-a,1.0+a);}
float rockHead(vec4 rock){
  if(rock.z<=0.0)return 0.0;
  float r2=dot(rock.xy,rock.xy),a=rock.z*rock.z/max(r2,rock.z*rock.z),cs=(rock.x*rock.x-rock.y*rock.y)/max(r2,.001);
  float speed2=1.0+2.0*a*cs+a*a;
  return clamp(rock.w*rock.w/(2.0*9.81)*(1.0-speed2),-.16,.16)*(1.0-smoothstep(rock.z*4.0,rock.z*8.0,sqrt(r2)));
}
vec2 rockSlope(vec4 rock){const float e=.12;return vec2(rockHead(rock+vec4(e,0,0,0))-rockHead(rock-vec4(e,0,0,0)),rockHead(rock+vec4(0,e,0,0))-rockHead(rock-vec4(0,e,0,0)))/(2.0*e);}
`;
export function buildRiverInteractions(obstacles,fluid) {
  const group=new THREE.Group();
  group.name='river-rock-interactions';
  if(!obstacles.length&&!fluid){
    group.userData.update=group.userData.dispose=()=>{};
    return group;
  }
  const rocks=buildBoulders(group,obstacles,hash,GU.uWet,fluid?.cell>1);
  group.userData.footing=channelFooting(rocks.sources);
  const splash=createSplashBatch(rocks.sources,fluid,GU.uDay,hash);
  group.add(splash.mesh);
  group.userData.stroke=splash.stroke;
  group.userData.update=(position,time=GU.uTime.value)=>splash.update(position,time);
  group.userData.dispose=()=>{splash.dispose();rocks.dispose();};
  return group;
}
