// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Sub-grid spray represents the entrained, returning fraction of an impact.
// No second water source: its volume is already in the landing stencil.
export function impactFan(B,x,y,z,dx,dz,width,drop,rand){
 const speed=Math.sqrt(2*9.81*drop);
 const count=Math.min(58,Math.ceil(width*1.6+5));
 for(let k=0;k<count;k++){
  const side=(rand()-.5)*width*.76, phase=rand();
  const angle=(rand()-.5)*4.8,cos=Math.cos(angle),sin=Math.sin(angle);
  const vx=dx*cos-dz*sin,vz=dz*cos+dx*sin;
  const up=speed*(.048+.108*rand()),out=speed*(.03+.075*rand());
  const i=B.sp.length/3;
  for(let row=0;row<5;row++)for(let col=0;col<3;col++){
   B.sp.push(x-dz*side,y,z+dx*side);
   B.sa.push(col-1,row*.25,up,phase);
   B.sv.push(vx,vz,out);
   if(row&&col){
    const j=i+row*3+col;
    B.si.push(j-4,j-1,j,j-4,j,j-3);
   }
  }
 }
}
export const LANDING_GLSL=/* glsl */`
float landingHeight(vec3 p){
 vec4 meta=rfRead(uRiverFluidMeta,p.xz);
 return rfRead(uRiverFluid,p.xz).r*rfWeight(p.xz,p.y,meta);
}
`;
export const FAN_VERTEX=/* glsl */`
attribute float aDelivery;
attribute vec4 aSpray;
attribute vec3 aThrow;
uniform float uTime;
varying vec4 vFan;
void main(){
 float across=aSpray.x,along=aSpray.y,up=aSpray.z,phase=aSpray.w;
 float flight=2.*up/9.81;
 float t=fract(uTime/(flight*(1.08+phase))+phase);
 float age=flight*t*along*(1.-.19*abs(across));
 vec2 n=aThrow.xy;
 vec3 p=position;
 p.y+=landingHeight(position)+age*(up-4.905*age);
 p.xz+=n*(aThrow.z*age)+vec2(-n.y,n.x)*across*(.08+up*.062*along);
 vFan=vec4(across,along,phase*76.+age*7.,min(1.,aDelivery)*smoothstep(0.,.13,t)
   *(1.-smoothstep(.34,.97,t))*(1.-smoothstep(180.,360.,distance(p,cameraPosition))));
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
export const FAN_FRAGMENT=/* glsl */`
uniform float uDay;
varying vec4 vFan;
void main(){
 vec2 p=vFan.xy;
 float cloud=wfN(p*vec2(2.5,3.)+vFan.z)*.66+wfN(p*12.+vFan.z)*.34;
 float a=vFan.w*(1.-smoothstep(.35,1.,abs(p.x)))*smoothstep(.33,.71,cloud)
   *(1.-smoothstep(.65,1.,p.y))*.54;
 gl_FragColor=vec4(vec3(.84,.93,.99)*(.12+.88*uDay),a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
