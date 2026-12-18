// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The catalogue models are portraits, not neutral swimming poses. Re-fit
// the three cloned ocean LODs before they are instanced. Keep the source
// paintings, split normals, mesh seams and the fishing library untouched.
import * as THREE from 'three';
const {sin,cos,hypot,sqrt,atan2,min,max}=Math;
const smooth=(a,b,x)=>{const t=min(1,max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

// Sagittal centreline of the great hammerhead from caudal tip to hammer.
// Cubic Hermite interpolation of section centres and tangents avoids a kink
// at the dorsal fin. Tip of the first dorsal also leans in the original pose.
const keel=[
  [-.5,.299,-.86],[-.35,.172,-.78],[-.24,.097,-.53],
  [-.09,.024,-.39],[.06,-.016,-.25],[.18,-.042,-.18],
  [.32,-.063,-.09],[.41,-.074,-.05],[.5,-.075,0]
];
function hammer(x,y,z,out){
  let i=1;
  while(i<keel.length-1 && x>keel[i][0])i++;
  const [a,l,dl]=keel[i-1],[b,h,dh]=keel[i],w=b-a,t=(x-a)/w;
  const axis=l+(h-l)*t*t*(3-2*t)+w*t*(1-t)*((1-t)*dl-t*dh);
  const slope=(h-l)*6*t*(1-t)/w+(1-4*t+3*t*t)*dl+(3*t*t-2*t)*dh;
  const fin=smooth(.078,.22,y);
  const side=(z-axis-.035*fin)/sqrt(1+slope*slope);
  const fore=smooth(.14,.39,x);
  const spine=x-.146*min(0,x-.09)**2;
  // Moderate the downward lean of the pecs and trim the native keel,
  // without flattening the natural asymmetry of the two caudal lobes.
  const up=y+.029+.023*smooth(-.16,.2,x)-.024*fore;
  // The upper lobe of a hammerhead rises behind the caudal peduncle.
  const lobe=smooth(.27,.405,-x)*(.041*smooth(-.014,.026,y)-.021*smooth(.043,.11,-y))
    +.071*smooth(.364,.525,-x);
  return out.set((spine+.025+side*slope*(1-fore))*.951,
    up*(.76-.15*smooth(.13,.23,Math.abs(side)))+lobe,
    side*(.74+.19*fore));
}

function squid(x,y,z,out){
  // Map from the head to the mantle apex. The original arms curl *past*
  // the eye in side view, so a longitudinal mask alone would bend the fins.
  x+=.062;y+=.026;z+=.001;
  const along=.55828*x+.65907*y-.50394*z;
  const up=-.48924*x+.75208*y+.44161*z+.099*along;
  const side=.67005*x+.74231*z-.144*along-.014;
  const u=along+.061,v=up+.015,r=hypot(v,side),d=hypot(u,r);
  const a=atan2(r,-u);
  const trailing=smooth(.114,.39,d)*(1-smooth(2.126,2.428,a));
  const theta=a*(1-.615*trailing);
  const f=r>.000001?d*sin(theta)/r:1;
  return out.set((-.061-d*cos(theta)+.012)*.84,(v*f-.015)*.84,side*f*.84);
}

// Transform normals with the inverse transpose of the local deformation.
// Rebuilding normals from triangles would expose every UV seam on the skin.
export function fitSwimmer(g,id){
  const shape=id==='hammerhead'?hammer:id==='abyssalsquid'?squid:null;
  if(!shape)return g;
  const {position:p,normal:n}=g.attributes;
  const q=new THREE.Vector3(),u=q.clone(),v=q.clone(),w=q.clone(),s=q.clone();
  const J=new THREE.Matrix3(),e=.00002;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    shape(x,y,z,q);
    shape(x+e,y,z,u).sub(q);
    shape(x,y+e,z,v).sub(q);
    shape(x,y,z+e,w).sub(q);
    J.set(u.x,v.x,w.x,u.y,v.y,w.y,u.z,v.z,w.z);
    s.fromBufferAttribute(n,i).applyMatrix3(J.invert().transpose()).normalize();
    if(s.lengthSq()>.9)n.setXYZ(i,s.x,s.y,s.z);
    p.setXYZ(i,q.x,q.y,q.z);
  }
  g.computeBoundingBox();
  return g;
}

// Positive X leads. Integrating the tangent maintains arc length, unlike
// shearing the tail sideways. The entire cephalofoil moves as a rigid unit.
const lateral=/* glsl */`
float hammerAngle(float u,float beat,float effort,float turn){
  float rear=smoothstep(0.,.81,u);
  return .043*sin(beat+.65)*(.49+effort)
    +rear*((.34+.4*effort)*sin(beat-4.25*u)-turn*.66)
    -.075*turn*u;
}
void swimPose(inout vec3 p,inout vec3 n){
  float s=.206-p.x,t=max(0.,s),effort=aSwim.y,beat=aAnim.x;
  vec2 axis=vec2(.206,0.);
  float ds=t*.2;
  for(int i=0;i<5;i++){
    float a=hammerAngle(ds*(float(i)+.5),beat,effort,aSwim.x);
    axis+=ds*vec2(-cos(a),sin(a));
  }
  float angle=hammerAngle(t,beat,effort,aSwim.x);
  mat2 rot=mat2(cos(angle),-sin(angle),sin(angle),cos(angle));
  float jaw=smoothstep(.326,.446,p.x)*(1.-smoothstep(-.03,.01,p.y));
  p.y-=.042*jaw*aSwim.z;
  p.xz=axis+rot*vec2(max(-s,0.),p.z);
  n.xz=rot*n.xz;
}
`;

// A quick mantle contraction, then a considerably slower refill. Fin
// margins propagate a travelling wave; the arms lag the jet and the turn.
const jet=/* glsl */`
void swimPose(inout vec3 p,inout vec3 n){
  float beat=aAnim.x,flow=aAnim.y,drive=aSwim.y;
  float jet=pow(.5+.5*cos(beat),3.);
  float hood=smoothstep(.012,.124,p.x)*(1.-smoothstep(.33,.52,p.x));
  float fin=smoothstep(.082,.151,abs(p.z))*smoothstep(.115,.234,p.x);
  float roll=flow+16.2*p.x+sign(p.z)*(.15+.54*aSwim.x);
  float flick=(.029-.014*drive)*fin;
  p.y+=flick*sin(roll);
  n.x-=16.2*flick*cos(roll)*n.y;
  n.z-=sign(p.z)*fin*(.37-.18*drive)*sin(roll)*n.y;
  float pulse=(.034-.164*jet)*hood*(1.-fin)*(.61+.62*drive);
  p.yz*=1.+pulse;
  p.x+=.009*jet*hood;
  n.yz/=1.+pulse;
  // Spatial phase across the crown, without a seam between adjacent arms.
  float u=clamp((-p.x-.074)*2.24,0.,1.);
  float spring=u*u*(3.-2.*u);
  float lag=beat-3.4*u;
  float recoil=pow(.5+.5*cos(lag+.92),2.);
  float spread=1.+spring*(.16-.36*drive-.28*recoil+.34*aSwim.z);
  float sway=flow-4.6*u+8.*p.y-5.*p.z;
  float curl=lag+6.2*p.z+9.4*p.y;
  vec2 sweep=vec2(.032*cos(sway)+.018*sin(curl),.043*sin(sway)+.021*cos(curl));
  sweep-=vec2(.084*aSwim.w,.138*aSwim.x);
  p.yz=p.yz*spread+spring*sweep;
  p.x+=.064*(spread-1.)*spring-.053*spring*aSwim.z;
  n.x+=dot(n.yz,6.72*u*(1.-u)*sweep);
  n.yz/=spread;
}
`;
export const pelagicStroke=id=>id==='hammerhead'?lateral:id==='abyssalsquid'?jet:null;
