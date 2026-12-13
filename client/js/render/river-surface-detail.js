// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local gravity-capillary wave packets, not infinitely long parallel sine fronts.
// Four overlapping packets per scale have independent direction/phase/dispersion;
// smooth normalized windows keep cell seams and a checkerboard energy pattern out.
export const FLOW_DETAIL_PERIOD=6;
export const flowDetailWeight=t=>.5-.5*Math.cos(2*Math.PI*t/FLOW_DETAIL_PERIOD);
export const RIVER_RIPPLE_BANDS=Object.freeze([[1.1,.009,2.4,1.2],[.46,.0045,1.1,4.3],[.18,.0015,.48,2.1]].map(Object.freeze));
const smooth=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x);};
const blend=x=>x*x*x*(x*(x*6-15)+10);
function hash(x,z,salt){let h=(Math.imul(x,1597334677)^Math.imul(z,3812015801)^salt)>>>0;h=Math.imul(h^(h>>>16),2246822519)>>>0;h^=h>>>13;return(h&0xffffff)/16777216;}
// Surface texture is not discharge: slow bank water still carries small waves.
// Shear/foam add local activity without turning speed into a central bright stripe.
export const riverDetailEnergy=(speed,shear=0,foam=0)=>Math.min(1.45,.88+.12*Math.sqrt(Math.max(0,speed))+Math.min(.22,Math.max(0,shear)*.16)+Math.max(0,foam)*.35);
export function riverMicroSurface(x,z,time,px=0,depth=Infinity){
 let height=0,gx=0,gz=0;for(const[L,A,spacing,offset]of RIVER_RIPPLE_BANDS){
  const amp=A*Math.tanh(Math.max(0,depth)*.16/A)*(1-smooth(L/8,L/2,px));if(amp<=0)continue;
  const cx=Math.floor(x/spacing),cz=Math.floor(z/spacing),tx=x/spacing-cx,tz=z/spacing-cz,fx=blend(tx),fz=blend(tz),dfx=30*tx*tx*(tx-1)*(tx-1)/spacing,dfz=30*tz*tz*(tz-1)*(tz-1)/spacing;
  let sum=0,norm=0,sx=0,sz=0,nx=0,nz=0;
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
   const X=i?fx:1-fx,Z=j?fz:1-fz,w=X*Z,wx=(i?dfx:-dfx)*Z,wz=X*(j?dfz:-dfz),angle=hash(cx+i,cz+j,31)*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle),k=2*Math.PI/(L*(.85+.3*hash(cx+i,cz+j,79))),omega=Math.sqrt(9.81*k+.000074*k*k*k);
   const phase=k*(dx*(x-(cx+i)*spacing)+dz*(z-(cz+j)*spacing))-omega*time+hash(cx+i,cz+j,137)*Math.PI*2+offset,wave=Math.sin(phase)+.22*Math.sin(2*phase),gradient=k*(Math.cos(phase)+.44*Math.cos(2*phase));
   sum+=w*wave;norm+=w*w;sx+=wx*wave+w*gradient*dx;sz+=wz*wave+w*gradient*dz;nx+=2*w*wx;nz+=2*w*wz;
  }
  const root=Math.sqrt(Math.max(.25,norm)),correction=norm>.25?.5*sum/(root*root*root):0;
  height+=amp*sum/root;gx+=amp*(sx/root-correction*nx);gz+=amp*(sz/root-correction*nz);
 }return{height,slopeX:gx,slopeZ:gz};
}
export const riverMicroHeight=(x,z,time,px=0,depth=Infinity)=>riverMicroSurface(x,z,time,px,depth).height;
export function flowDetailShift(time,phase=0){const e=Math.floor((time+phase)/6),mod=n=>((e%n)+n)%n;return{x:13.7*mod(127),z:29.3*mod(131)};}

const bands=RIVER_RIPPLE_BANDS.map(b=>'vec4('+b.map(x=>x.toFixed(8)).join(',')+')').join(',');
export const RIVER_DETAIL_GLSL=/* glsl */`
float rfPacketHash(ivec2 p,uint salt){uint h=uint(p.x)*1597334677u^uint(p.y)*3812015801u^salt;h=(h^(h>>16u))*2246822519u;h^=h>>13u;return float(h&16777215u)/16777216.;}
float rfDetailEnergy(float speed,float shear,float foam){return min(1.45,.88+.12*sqrt(max(0.,speed))+min(.22,max(0.,shear)*.16)+max(0.,foam)*.35);}
vec3 rfMicroSurface(vec2 p,float time,float px,float depth){
 const vec4 bands[3]=vec4[3](${bands});vec3 outSurface=vec3(0);
 for(int band=0;band<3;band++){
  vec4 b=bands[band];float amp=b.y*tanh(max(0.,depth)*.16/b.y)*(1.-smoothstep(b.x/8.,b.x/2.,px));if(amp<.000001)continue;
  vec2 cell=floor(p/b.z),t=fract(p/b.z),f=t*t*t*(t*(t*6.-15.)+10.),df=30.*t*t*(t-1.)*(t-1.)/b.z;float sum=0.,norm=0.;vec2 ds=vec2(0),dn=vec2(0);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
   ivec2 id=ivec2(cell)+ivec2(i,j);float X=i==1?f.x:1.-f.x,Z=j==1?f.y:1.-f.y,w=X*Z;vec2 dw=vec2((i==1?df.x:-df.x)*Z,X*(j==1?df.y:-df.y));
   float a=6.28318530718*rfPacketHash(id,31u),k=6.28318530718/(b.x*(.85+.3*rfPacketHash(id,79u))),omega=sqrt(9.81*k+.000074*k*k*k);vec2 direction=vec2(cos(a),sin(a));
   float phase=k*dot(direction,p-vec2(id)*b.z)-omega*time+rfPacketHash(id,137u)*6.28318530718+b.w,wave=sin(phase)+.22*sin(2.*phase);
   sum+=w*wave;norm+=w*w;ds+=dw*wave+w*k*(cos(phase)+.44*cos(2.*phase))*direction;dn+=2.*w*dw;
  }
  float root=sqrt(max(.25,norm)),correction=norm>.25?.5*sum/(root*root*root):0.;outSurface+=amp*vec3(sum/root,ds/root-correction*dn);
 }return outSurface;
}
float rfMicroHeight(vec2 p,float time,float px,float depth){return rfMicroSurface(p,time,px,depth).x;}

float rfDetailBlend(float time){return .5-.5*cos(6.28318530718*time/6.);}
vec2 rfDetailOrigin(vec2 world,vec2 offset,float time,float phase){float epoch=floor((time+phase)/6.);return world+offset+vec2(13.7,29.3)*mod(vec2(epoch),vec2(127.,131.));}
`;
