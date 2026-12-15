// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fit only the last uninterrupted reach of a sea-bound river. The carved
// thalweg continues underwater; the *free surface* cannot follow it down.
// The ribbon has a 4 cm offset from the generator's centreline.
export function fitEstuary(rows,mouth,sea){
 if(mouth!=='sea'||!Number.isFinite(sea)||!rows.length)return;
 const end=rows.at(-1);
 if(end.y+.04>sea+.2)return;
 const knee=.2;
 for(let i=rows.length-1;i>=0;i--){
  const q=rows[i],head=q.y+.04-sea;
  if(q.brk||q.step||q.hide||q.connection||head>4)break;
  q.seaLevel=sea;
  // C1 intersection with the ocean plane. Keep several metres of drowned
  // channel for discharge, without drawing a second water sheet over it.
  const t=Math.min(1,Math.max(0,(.9-head)/(knee+.9)));
  // Short courses can end almost exactly at the waterline. Land the
  // remaining centimetres there without dissolving a steep upstream reach.
  const tail=Math.min(1,Math.max(0,(end.s-q.s)/Math.max(6,q.w*.65)));
  const reach=tail*tail*(3-2*tail);
  if(head<knee)q.y=sea-.04+reach*Math.max(0,head+knee)**2/(4*knee);
  q.seaMix=Math.max(t*t*(3-2*t),head<knee?1-reach:0);
  if(i+1<rows.length)q.slope=Math.max(0,(q.y-rows[i+1].y)/Math.max(.01,rows[i+1].s-q.s));
 }
}

const faces=[['west',-1,0],['east',1,0],['south',0,-1],['north',0,1]];
// Only submerged faces exposed to real seawater exchange volume. A dry
// bank, rock, or adjacent active cell is never an ocean inlet. Compute
// ghosts at window build, not inside the CFL loop.
export function connectEstuary(p,ground,i){
 const {solver:s,flow}=p,{n,cell,core}=s,q=flow[i],eta=q.seaLevel;
 if(!s.open||core.solid[i]||!(core.bed[i]<eta))return;
 const x=i%n,z=Math.floor(i/n);
 for(const [side,dx,dz] of faces){
  const X=x+dx,Z=z+dz,inside=X>=0&&Z>=0&&X<n&&Z<n;
  // Do not replace an upstream window's river inflow with still sea.
  if(inside?s.domain[Z*n+X]:q.seaMix<1)continue;
  const wx=p.x+(X+.5)*cell,wz=p.z+(Z+.5)*cell,bed=ground.height(wx,wz);
  if(!(bed<eta))continue;
  const rock=p.scene?.sample(wx,wz,eta,bed,cell);
  if(rock?.open<.05||rock?.bed>=eta||(!rock&&p.rocks.some(o=>(o.x-wx)**2+(o.z-wz)**2<(o.r+cell*.5)**2)))continue;
  // HLL determines discharge and permits backwash. Never pin a cell's
  // depth or remove volume outside the core's boundary ledger.
  const ports=s.seaPorts ??= [];
  (ports[i]??={})[side]={type:'reservoir',eta,bed:Math.max(bed,rock?.bed??bed)};
 }
}
