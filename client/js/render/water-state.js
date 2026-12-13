// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pure water motion shared by renderers and boat probes. No renderer/browser dependencies; regression-testable.
const G=9.81;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const finite=(x,fallback)=>Number.isFinite(x)?x:fallback;
// Analytic amplitude coefficient, calibrated to the spectral significant height (not itself an Hs value).
export const waveHeight=(w={})=>{
  const s=seaState({wind:finite(w.wind?.speed,3),storm:finite(w.storm,0)});
  return Math.hypot(s.windHs,s.swellHs,s.crossHs)/OCEAN_FALLBACK_HS;
};
export function depthLimitedHeight(h,d){const cap=Math.max(.015,Math.max(0,d)*.78),k=smooth(3,8,d);return cap*Math.tanh(h/cap)*(1-k)+h*k;}
/** Low-quality wave displacement, with the same steepness and wind directions as the GPU Gerstner path. */
export const OCEAN_WAVE_LENGTH=54;
export const OCEAN_WAVE_BANDS=Object.freeze([[1,.78,0,0],[.55,.48,.82,1.9],[.30,.28,-.25,3.8],[.185,.17,.6,.7],[.11,.095,-.65,4.9],[.072,.055,1.1,2.7]].map(Object.freeze));
const INLAND_WAVE_BANDS=Array.from({length:4},(_,i)=>[1/1.85**i,.5*.62**i,(i-1.5)*.38,i*1.7]);
export const OCEAN_FALLBACK_HS=4*Math.sqrt(OCEAN_WAVE_BANDS.reduce((v,b)=>v+b[1]*b[1]/2,0));
export function gerstnerDisplacement(x, z, t, H, wx, wz, length = OCEAN_WAVE_LENGTH,px=0) {
  const l=Math.hypot(wx+1e-4,wz)||1,dx=(wx+1e-4)/l,dz=wz/l;let X=0,Y=0,Z=0;
  const ocean=length>40;
  for(let i=0;i<(ocean?6:4);i++){
    const band=(ocean?OCEAN_WAVE_BANDS:INLAND_WAVE_BANDS)[i];
    const angle=band[2],c=Math.cos(angle),s=Math.sin(angle);let Dx=dx*c-dz*s,Dz=dx*s+dz*c;
    if(ocean&&i<2){Dx=Math.sin(angle);Dz=-Math.cos(angle);}
    const L=length*band[0],k=2*Math.PI/L,A=H*band[1]*(1-smooth(L/8,L/2,px)),Q=ocean?Math.min(1.15,.45/(k*A*6+1e-4)):Math.min(.6,1/(k*A*4+1e-4));
    const phase=k*(Dx*x+Dz*z)-Math.sqrt(9.81*k)*t+band[3];
    X+=Q*A*Dx*Math.cos(phase);Z+=Q*A*Dz*Math.cos(phase);Y+=A*Math.sin(phase);
  }
  return {x:X,y:Y,z:Z};
}
export function gerstnerHeight(x,z,t,H,wx,wz,damping=1,length=OCEAN_WAVE_LENGTH,px=0) {
  let qx=x,qz=z;
  for(let i=0;i<3;i++){const d=gerstnerDisplacement(qx,qz,t,H,wx,wz,length,px);qx=x-d.x*damping;qz=z-d.z*damping;}
  return gerstnerDisplacement(qx,qz,t,H,wx,wz,length,px).y*damping;
}

export function seaState({ wind = 3, dir = 0, storm = 0, fetch = 30000, swellH = 1.35, swellLen = 54, swellDir = null, crossH = null, crossLen = null, crossDir = null } = {}) {
  wind=Number.isFinite(wind)?Math.max(0,wind):3;storm=Number.isFinite(storm)?Math.max(0,Math.min(1,storm)):0;
  dir=Number.isFinite(dir)?dir:0;fetch=Math.max(100,Number.isFinite(fetch)?fetch:30000);
  const U=Math.max(2.5,wind+8*storm),primary=swellDir??dir+.35;
  // Shorter, broader main swell plus a distinct crossing swell: varied groups, not three nearly parallel hills.
  // Ordinary combined significant height is about 1.55m; the reference's components imply about 3.2m.
  return {
    windDir:dir,windHs:Math.min(3.0,.0031*U*Math.sqrt(fetch/G)*(1+.5*storm)),
    windWp:22*Math.pow(G*G/(U*fetch),1/3),
    swellHs:swellH*(1+.65*storm),swellWp:Math.sqrt(G*2*Math.PI/swellLen),swellDir:primary,
    crossHs:(crossH??swellH*.42)*(1+.5*storm),crossWp:Math.sqrt(G*2*Math.PI/(crossLen??swellLen*.53)),crossDir:crossDir??primary+.82,
  };
}
