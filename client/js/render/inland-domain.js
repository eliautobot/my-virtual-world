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
 constructor(index,ground){this.index=index;this.ground=ground;}
 get lakes(){return this.ground.lakes||this.ground.island?.lakes||[];}
 lakeAt(x,z,margin=0){let best=null,d=Infinity;for(const k of this.lakes){if(k.frozen)continue;const r=Math.hypot(x-k.x,z-k.z),edge=inlandLakeRadius(k,Math.atan2(z-k.z,x-k.x));if(r>=d||r>edge+margin||r>edge&&this.ground.height(x,z)<k.level)continue;best=k;d=r;}return best;}
 sample(x,z,time=0){
  const q=this.index.sample(x,z,time,true);
  // A ribbon crossing the edge of a basin must not lift its downstream reach
  // back to the lake's horizontal level. Exact ribbon level has priority there.
  if(q)return {...q,kind:'river'};
  const k=this.lakeAt(x,z,2);if(!k)return null;
  return {kind:'lake',lake:k,x,z,level:k.level,width:k.r*2,rough:0,head:0,gain:1,join:1,factor:1,current:{x:0,z:0}};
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

/** Mirrors the actual Terrain.addLakes mesh footprint, including its outlet cut. */
function lakeVertexRadius(k,angle){
 const shore=k.pond?1:1+(k.pool ? .4 : 1)*(.07*Math.sin(3*angle+k.r)+.05*Math.sin(5*angle+k.x*.01)+.025*Math.sin(8*angle+k.z*.013));
 let radius=k.r*(k.tarn?1.38:1.32)*shore;
 if(k.outlet){let d=Math.abs(angle-Math.atan2(k.outlet.z-k.z,k.outlet.x-k.x));if(d>Math.PI)d=2*Math.PI-d;if(d<.5)radius=Math.min(radius,k.r*(1.17+.21*(d/.5)**2));}
 return radius;
}

export function inlandLakeRadius(k,angle){
 // Ray/edge intersection with the exact 72-sided outer mesh, not the continuous
 // shoreline curve. Even a 10cm crescent beyond a high cliff is not a lake.
 const tau=Math.PI*2,da=tau/72,a=((angle%tau)+tau)%tau,i=Math.floor(a/da),lo=i*da,hi=((i+1)%72)*da,r0=lakeVertexRadius(k,lo),r1=lakeVertexRadius(k,hi);
 const ax=Math.cos(lo)*r0,az=Math.sin(lo)*r0,bx=Math.cos(hi)*r1,bz=Math.sin(hi)*r1,den=Math.cos(a)*(bz-az)-Math.sin(a)*(bx-ax);
 return Math.abs(den)>1e-12?(ax*bz-az*bx)/den:r0;
}
