// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Geometry selects a water body; gravity/fluxes evolve it. No zone-specific motion rules.
const G=9.81;
export function windStress(wind={}){
 const speed=Math.max(0,Number.isFinite(wind.speed)?wind.speed:0),angle=Number.isFinite(wind.dir)?wind.dir:0;
 // Air-side bulk drag coefficient, then divide by freshwater density. Units m²/s².
 const cd=(.75+.067*Math.min(speed,30))*.001,tau=1.225/1000*cd*speed*speed;
 return {x:Math.cos(angle)*tau,z:Math.sin(angle)*tau};
}
export function normalCurrent(depth,width,slope,roughness=.045){
 const h=Math.max(0,depth),R=h*Math.max(.5,width)/(Math.max(.5,width)+2*h);
 return R**(2/3)*Math.sqrt(Math.max(0,slope))/Math.max(.015,roughness);
}
export function lakeFetch(lake,x,z,direction=0){
 // Chord to the upwind shore of the bounding lake. The irregular rendered shore
 // remains terrain-clipped; this is a fetch estimate, not a ray-traced coastline.
 const dx=x-lake.x,dz=z-lake.z,u=Math.cos(direction),v=Math.sin(direction),r=Math.max(1,lake.r),dot=dx*u+dz*v;
 return Math.max(1,Math.min(2*r,dot+Math.sqrt(Math.max(0,r*r-dx*dx-dz*dz+dot*dot))));
}
export class InlandDomain {
 constructor(index,ground){this.index=index;this.ground=ground;this.rims=new Map();}
 get lakes(){return this.ground.lakes||this.ground.island?.lakes||[];}
 // A moving fluid grid visits thousands of points inside the same box.
 // Reject only basins outside lakeAt's own conservative search bounds.
 nearbyLakes(x,z,size){
  return this.lakes.filter(k=>{
   const pad=k.r*1.65+2;
   return !k.frozen&&k.x+pad>=x&&k.z+pad>=z&&k.x-pad<=x+size&&k.z-pad<=z+size;
  });
 }
 lakeAt(x,z,margin=0,lakes=this.lakes){
  let best=null,d=Infinity;
  for(const k of lakes){
   const dx=x-k.x,dz=z-k.z;
   if(k.frozen||Math.abs(dx)>k.r*1.65+margin||Math.abs(dz)>k.r*1.65+margin)continue;
   const r=Math.hypot(dx,dz);
   if(r>=d)continue;
   const edge=inlandLakeRadius(k,Math.atan2(dz,dx),this.rims.get(k.id));
   if(r>edge+margin||r>edge&&this.ground.height(x,z)<k.level)continue;
   best=k;d=r;
  }
  return best;
 }
 sample(x,z,time=0,lakes){
  const q=this.index.sample(x,z,time,true);
  // A ribbon crossing the edge of a basin must not lift its downstream reach
  // back to the lake's horizontal level. Exact ribbon level has priority there.
  if(q)return {...q,kind:'river'};
  const k=this.lakeAt(x,z,2,lakes);if(!k)return null;
  return {kind:'lake',lake:k,x,z,level:k.level,width:k.r*2,rough:0,head:0,gain:1,join:1,factor:1,current:{x:0,z:0}};
 }
 // Look along the camera ray, not just beneath the eye. A high observer on
 // the bank can see a whole reach. Never relocate a boat's near field past
 // its own footprint, nor claim dry ground merely because it is in view.
 viewAnchor(position,dir,time,size){
  const home=this.anchor(position,time,size);
  if(!dir||!Number.isFinite(position.y+dir.x+dir.y+dir.z)||dir.y>.15)return home;
  const horizontal=Math.hypot(dir.x,dir.z);
  if(horizontal<.05)return home;
  const dx=dir.x/horizontal,dz=dir.z/horizontal,dy=dir.y/horizontal;
  const under=this.sample(position.x,position.z,time);
  const protect=under&&Math.abs(position.y-under.level)<6&&this.ground.height(position.x,position.z)<under.level;
  const reach=protect?size*.23:Math.min(180,1.7*size);
  let best=null,score=Infinity;
  for(let d=0;d<=reach;d+=6){
   const x=position.x+dx*d,z=position.z+dz*d;
   const q=this.sample(x,z,time);
   if(!q)continue;
   const err=Math.abs(position.y+dy*d-q.level);
   if(err>Math.max(10,.38*d))continue;
   const cost=(err+1)/(12+d)+d*.0008;
   if(cost>=score||this.ground.height(x,z)>=q.level)continue;
   score=cost;
   best={x,z,lake:q.lake||null};
  }
  const target=best||home;
  // A plunge pool is one reach. Centre on its basin when that still
  // includes the near field, keeping the lip and outlet in the same solve.
  const k=target.lake;
  if(k?.pool&&Math.hypot(position.x-k.x,position.z-k.z)<size*.34)return {x:k.x,z:k.z,lake:k};
  return target;
 }
 anchor(position,time,size){
  const lake=this.lakeAt(position.x,position.z);
  if(lake&&this.ground.height(position.x,position.z)<lake.level)return{x:position.x,z:position.z,lake};
  const q=this.index.sample(position.x,position.z,time,true)||this.index.nearCentre?.(position.x,position.z,Math.min(32,size*.35));
  return {x:q?.centreX??position.x,z:q?.centreZ??position.z,lake:lake||null};
 }
}
export function froude(speed,depth){return Math.max(0,speed)/Math.sqrt(G*Math.max(.001,depth));}

/** Fetch-limited wind sea; unlike ocean spectra, inland bodies have no imposed swell. */
export function lakeWindSpectrum(wind={},fetch=500){
 const speed=Math.max(0,Number.isFinite(wind.speed)?wind.speed:0),dir=Number.isFinite(wind.dir)?wind.dir:0,F=Math.max(5,fetch),U=Math.max(.1,speed);
 return {windDir:dir,windHs:.0031*speed*Math.sqrt(F/G),windWp:22*Math.cbrt(G*G/(U*F)),swellHs:0,swellWp:Math.sqrt(G*2*Math.PI/18),swellDir:dir,crossHs:0,crossWp:Math.sqrt(G*2*Math.PI/9),crossDir:dir+1};
}

function lakeVertexRadius(k,angle){
 const shore=k.pond?1:1+(k.pool ? .4 : 1)*(.07*Math.sin(3*angle+k.r)+.05*Math.sin(5*angle+k.x*.01)+.025*Math.sin(8*angle+k.z*.013));
 let radius=k.r*(k.tarn?1.38:1.32)*shore;
 if(k.outlet){let d=Math.abs(angle-Math.atan2(k.outlet.z-k.z,k.outlet.x-k.x));if(d>Math.PI)d=2*Math.PI-d;if(d<.5)radius=Math.min(radius,k.r*(1.17+.21*(d/.5)**2));}
 return radius;
}

const SECTORS=72;

// Only a short buried apron is needed for waves to lap the bank. Where
// the terrain drops away again the same surface can show through twice.
// Trace exposed margins once, not per frame or on every fluid sample.
function supportedRadius(k,ground,dx,dz,end){
 const height=r=>ground.height(k.x+dx*r,k.z+dz*r)-k.level;
 if(height(end)>=0 && (k.pool || height(end*.85)>=0))return end;

 // Look back inside the lip as well: carving the lower plunge pool can
 // remove the whole dry ridge. A drop exceeding even a full river trough
 // is a cliff, not another part of this basin.
 const start=Math.min(k.r*.62,end),steps=Math.max(1,Math.min(96,Math.ceil((end-start)/.75)));
 let peak=-Infinity,crest=start;
 for(let i=0;i<=steps;i++){
  const r=start+(end-start)*i/steps,y=height(r);
  if(y>=peak){peak=y;crest=r;}
  if(y<0 && (peak>=0 || peak-y>2.5))return crest;
 }
 return end;
}

export function fitLakeRim(k,ground){
 const rim=new Float64Array(SECTORS);
 const ox=k.outlet?k.outlet.x-k.x:0,oz=k.outlet?k.outlet.z-k.z:0,d=Math.hypot(ox,oz);
 for(let i=0;i<SECTORS;i++){
  const angle=i/SECTORS*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
  let end=lakeVertexRadius(k,angle);
  // A tarn's river ribbon begins at .8r. Give it the last terrain
  // cell before the lip, measured along the outlet, not radially.
  const along=dx*ox+dz*oz;
  if(along>0)end=Math.min(end,d*(d-Math.min(2.6,d*.1))/along);
  rim[i]=supportedRadius(k,ground,dx,dz,end);
 }
 return rim;
}

export function inlandLakeRadius(k,angle,rim){
 // Ray/edge intersection with the exact 72-sided outer mesh, not the continuous
 // shoreline curve. Even a 10cm crescent beyond a high cliff is not a lake.
 const tau=Math.PI*2,da=tau/SECTORS,a=((angle%tau)+tau)%tau;
 const i=Math.floor(a/da),j=(i+1)%SECTORS,lo=i*da,hi=j*da;
 const r0=rim?.[i]??lakeVertexRadius(k,lo),r1=rim?.[j]??lakeVertexRadius(k,hi);
 const ax=Math.cos(lo)*r0,az=Math.sin(lo)*r0,bx=Math.cos(hi)*r1,bz=Math.sin(hi)*r1,den=Math.cos(a)*(bz-az)-Math.sin(a)*(bx-ax);
 return Math.abs(den)>1e-12?(ax*bz-az*bx)/den:r0;
}
