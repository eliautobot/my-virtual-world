// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared diver dynamics in world metres. Right is -X on the +Z swim rig.
// Steering is relative to the water, never to wave bob or camera orbit.
const {min,max,abs,hypot,sin,cos,atan2,exp,PI}=Math;
const unit=x=>min(1,max(-1,x));
const wrap=a=>atan2(sin(a),cos(a));

export function helm(actor,goal,dt,first=false){
  if(!(dt>0))return;
  let error=wrap(goal-actor.yaw);
  let velocity=actor.turnRate||0;
  // Stick with the chosen shoulder through an about-face, even if the
  // current carries the target a few centimetres across the centreline.
  if(abs(error)>PI-.14 && velocity*error<0 && abs(velocity)>.4)error+=Math.sign(velocity)*2*PI;
  const cap=first?8.2:actor.diving?3.54:3.05;
  const target=cap*unit(error*(first?2:1.54));
  const a=1-exp(-dt*(first?21:13));
  velocity+=(target-velocity)*a;
  if(abs(velocity*dt)>=abs(error) && error*velocity>=0)velocity=error/dt;
  actor.yaw+=velocity*dt;actor.turnRate=velocity;
}

export function finDrive(actor,dt,vx,vy,vz,tilt=0){
  const yaw=actor.yaw;
  const f=actor.fins??={turn:0,side:0,drive:0,lift:0,back:0,yaw};
  const forward=vx*sin(yaw)+vz*cos(yaw);
  const side=-vx*cos(yaw)+vz*sin(yaw);
  const turn=dt>0?wrap(f.yaw-yaw)/dt:0;
  const k=1-exp(-dt*8);
  f.yaw=yaw;f.tilt=tilt;
  f.turn+=(unit(turn*.36)-f.turn)*k;
  f.side+=(unit(side/1.76)-f.side)*k;
  f.lift+=(unit(vy/1.92)-f.lift)*k;
  f.back+=(max(0,unit(-forward/1.72))-f.back)*k;
  f.drive+=(min(1,hypot(vx,vy,vz)/2.9)-f.drive)*k;
  return f;
}

// Swimmer body centres, not foot origins. The probes overlap along the
// pitching torso, mask, tank, legs and fins; they rotate even at rest.
const prone=[[0,.337],[.31,.315],[.58,.22],[.84,.147],[-.34,.253],[-.64,.198],[-.91,.14]];
const tread=[[0,.301],[.33,.226],[-.36,.218],[-.69,.171]];
const normal={};
export function bodyGap(solids,p,yaw,tilt,height=1,flat=true,out){
  const h=flat?cos(tilt):0,dx=h*sin(yaw),dz=h*cos(yaw),dy=flat?-sin(tilt):1;
  let gap=.08;
  if(out)out.object=null;
  for(const [s,r] of flat?prone:tread){
    const d=s*height,R=r*height;
    const q=solids.nearest(p.x+dx*d,p.y+dy*d,p.z+dz*d,R+.08,normal)-R;
    if(q<gap && normal.object){
      gap=q;
      if(out){out.x=normal.x;out.y=normal.y;out.z=normal.z;out.object=normal.object;}
    }
  }
  return gap;
}

// Sweep in short steps even after a slow frame. Project out along the
// contact normal, preserving tangent motion. Never snap to the opposite
// side of a thin crystal. Only route followers get a deliberate detour.
export function swimSlide(solids,from,to,yaw,tilt,opts={}){
  // Sweep the relative motion even for a stationary swimmer. Resolve the
  // resulting path against hard terrain last, so a whale cannot drive us
  // through a thin reef. Emergency exits always outrank moving wildlife.
  const marine=!opts.surfacing && opts.marine?.count && opts.marine.sweep(from,to,opts.height);
  const touch=marine && slide(marine,from,to,yaw,tilt,opts,true);
  return (solids?.count && slide(solids,from,to,yaw,tilt,opts,false)) || !!touch;
}

function slide(solids,from,to,yaw,tilt,opts,moving){
  const {height=1,flat=true,auto=false,surface=false}=opts;
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
  const distance=hypot(dx,dy,dz);
  if(!Number.isFinite(distance+tilt+yaw))return false;
  const travel=moving?solids.travel:0;
  const steps=Math.max(1,Math.ceil((distance+travel)/.085));
  const p={x:from.x,y:from.y,z:from.z},n={};
  let touch=false;
  for(let j=0;j<steps;j++){
    if(moving)solids.at((j+1)/steps);
    const x=p.x,y=p.y,z=p.z;
    p.x+=dx/steps;p.y+=dy/steps;p.z+=dz/steps;
    for(let i=0;i<7;i++){
      const gap=bodyGap(solids,p,yaw,tilt,height,flat,n);
      if(gap>=-.0001)break;
      touch=true;
      if(moving && surface){
        // Surface height belongs to buoyancy; slide off the back instead
        // of projecting upward only to be reset into it on the next tick.
        const len=hypot(n.x,n.z);
        n.x=len>.001?n.x/len:cos(yaw);
        n.z=len>.001?n.z/len:-sin(yaw);
        n.y=0;
      }
      const dot=dx*n.x+dy*n.y+dz*n.z;
      // Let a companion slip around an obstruction, even with a goal
      // straight behind it. A forced ascent moves out from under a ledge.
      if(!i && auto && dot<-.62*distance){
        const k=.83*distance/steps;
        if(abs(n.y)>.76){
          p.x+=k*sin(yaw);p.z+=k*cos(yaw);
        }else{
          // Hold the chosen side while the goal stays nearly head-on.
          // A sign flip here pins a follower to the middle of a wall.
          const sign=dz*n.x-dx*n.z<-.47*distance?-1:1;
          p.x-=n.z*sign*k;p.z+=n.x*sign*k;
        }
      }
      const push=.0012-gap;
      p.x+=n.x*push;p.z+=n.z*push;
      if(!surface || n.y>0)p.y+=n.y*push;
      // A streamed-in overlap is different from a normal step. Resolve
      // progressively so a late mesh does not launch a swimmer.
      const moved=hypot(p.x-x,p.y-y,p.z-z),limit=.083+distance/steps;
      if(moved>limit){
        const k=limit/moved;
        p.x=x+(p.x-x)*k;p.y=y+(p.y-y)*k;p.z=z+(p.z-z)*k;
        break;
      }
    }
  }
  if(touch){to.x=p.x;to.y=p.y;to.z=p.z;}
  return touch;
}

// Route packets and obstacle waypoints change in steps. Let the hips
// carry momentum through the turn instead of reversing in a single frame.
export function followDive(actor,p,via,speed,dt){
  const v=actor.glide??={x:0,y:0,z:0};
  const x=via.x-p.x,y=via.y-p.y,z=via.z-p.z;
  const k=speed/max(.001,hypot(x,y,z)),alpha=1-exp(-dt*10.8);
  v.x+=(k*x-v.x)*alpha;
  v.y+=(k*y-v.y)*alpha;
  v.z+=(k*z-v.z)*alpha;
  p.x+=v.x*dt;p.y+=v.y*dt;p.z+=v.z*dt;
}

// Cave walls and the seabed belong to the terrain, not to the scattered
// objects. Check them even if the nearest crystal is metres away. A
// closed rib has no underside passage: never teleport to its upper face.
export function limitDive(atlas,prior,p,level,height=1){
  const r=atlas.section(p.x,p.z,.36*height);
  let top=level-.16,bottom=atlas.ground.height(p.x,p.z)+.97*height;
  if(r){
    if(prior.y>=r.top+.68*height)bottom=max(bottom,r.top+.97*height);
    else top=min(top,r.ceiling-.91*height);
  }
  if(bottom>top || prior.y>top+.27 || prior.y<bottom-.27){
    p.x=prior.x;p.y=prior.y;p.z=prior.z;
    return false;
  }
  p.y=max(bottom,min(p.y,top));
  return true;
}

// Look for a short, clear two-leg swim around a pillar. Remember the
// waypoint; choosing the closest shoulder anew each tick makes a follower
// seesaw indefinitely in front of the middle of a crystal. The server owns
// the destination; this is only local interpolation between its samples.
const bearings=[[1,0],[-1,0],[0,1],[.707,.707],[-.707,.707],[0,-1]];
function clearSpan(a,b,atlas,level,limit){
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const span=hypot(dx,dy,dz),len=min(limit,span),steps=Math.ceil(len/.33);
  for(let j=1;j<=steps;j++){
    const t=len*j/(steps*span);
    const x=a.x+t*dx,y=a.y+t*dy,z=a.z+t*dz;
    if(y>level-.18 || atlas.solids.distance(x,y,z,.5)<.5 ||
       y<atlas.ground.height(x,z)+.91)return (j-1)*len/steps;
    const roof=atlas.section(x,z,.38);
    if(roof && y<roof.top+.94 && y>roof.ceiling-.95)return (j-1)*len/steps;
  }
  return len;
}
export function diveWaypoint(d,atlas,a,b,level,dt){
  if(!atlas?.solids?.count)return b;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const length=hypot(dx,dy,dz),flat=hypot(dx,dz);
  const w=d.detour;
  if(w){
    w.left-=dt;
    const dist=hypot(w.x-a.x,w.y-a.y,w.z-a.z);
    if(dist>.41 && w.left>0 && length>.46 &&
      (w.x-a.x)*dx+(w.y-a.y)*dy+(w.z-a.z)*dz>-.62*dist*length)return w;
    d.detour=null;d.rethink=0;
  }
  d.rethink=(d.rethink||0)-dt;
  if(d.rethink>0||length<.51)return b;
  d.rethink=.14;
  const ahead=min(4.8,length),travel=clearSpan(a,b,atlas,level,ahead);
  if(travel>=ahead)return b;
  const fx=flat>.02?dx/flat:sin(d.yaw),fz=flat>.02?dz/flat:cos(d.yaw);
  const probe=min(length,max(1.2,travel+.93));
  const end=min(length,probe+2.65)/length;
  const far={x:a.x+dx*end,y:a.y+dy*end,z:a.z+dz*end};
  let best=null,score=-Infinity;
  for(const radius of [1.52,2.58,3.95]){
    for(const [side,up] of bearings){
      const u=up*radius,sideways=side*radius;
      const f=(probe*flat-u*dy)/length;
      const q={x:a.x+f*fx-fz*sideways,y:a.y+(probe*dy+u*flat)/length,z:a.z+f*fz+fx*sideways};
      const dist=hypot(q.x-a.x,q.y-a.y,q.z-a.z);
      if(clearSpan(a,q,atlas,level,dist+.01)<dist-.01)continue;
      const span=hypot(far.x-q.x,far.y-q.y,far.z-q.z);
      const tail=clearSpan(q,far,atlas,level,span+.01);
      const rank=tail/max(span,.001)-radius*.07-abs(up)*.034;
      if(rank>score){score=rank;best=q;}
      if(tail>=span-.01)break;
    }
    if(score>.78)break;
  }
  if(best){best.left=2.55;d.detour=best;}
  return best||b;
}
