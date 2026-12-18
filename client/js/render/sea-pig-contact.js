// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A sea pig is only ~20 cm long. Even a centimetre of relief is enough
// to swallow its feet. Match the displaced triangles seen by the camera;
// never feed view-dependent refinement back into navigation or the gait.
import { heatAt } from '../../../shared/ocean-basins.js';
const {sin,cos,floor,min,max,imul,hypot,atan}=Math;
function smooth(lo,hi,x){
  const t=min(1,max(0,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
}
function hash(k){
  k=imul(k^(k>>>16),0x7feb352d);
  k=imul(k^(k>>>15),0x846ca68b);
  return (k>>>8)/8388608-1;
}
const ease=t=>t*t*t*(t*(t*6-15)+10);
function field(a,b){
  const i=floor(a),j=floor(b),x=ease(a-i),y=ease(b-j);
  const k=imul(i,0x9e3779b1)+imul(j,0x85ebca77);
  return (1-y)*((1-x)*hash(k)+x*hash(k+0x9e3779b1))+
    y*((1-x)*hash(k+0x85ebca77)+x*hash(k+0x24234428));
}
const cut=(v,w)=>1/(1+(v/w)**2);

// Height only, corresponding to bed-form.js. These animals occur below
// 247 m, where the shallow-water fade and tidal multiplier are constant.
export function deepRelief(x,y,z,up,d){
  const silt=smooth(229,254,d)*(1-smooth(280,301,d));
  const weather=field(.18*x+.04*y-.24*z,.17*x+.08*y+.21*z);
  const hot=heatAt(x,z,d);
  const rock=hot+(1-hot)*smooth(.049,.212,1-up+.138+.2*weather-.231*silt);
  let h=0;
  if(rock<1){
    const u=.86*x+.51*z,v=-.51*x+.86*z;
    const tidal=field(.68*u,.39*v),drift=field(1.63*v+.49*tidal,1.34*u);
    const phase=13.1*u+3.72*tidal+.83*drift+1.07*sin(2.1*v+.88*u);
    const fork=smooth(-.48,.52,field(.36*u,.71*v));
    const crest=(1-fork)*sin(phase)+fork*sin(.94*phase+3.32*v+1.87*tidal);
    h=(1-rock)*(.29*(.023*crest+.017*smooth(-.1,.96,crest)+.006*drift)+.012*tidal);
  }
  if(rock>0){
    const u=.72*x+.27*y-.69*z,v=.63*x-.15*y+.81*z,w=.19*x+y+.097*z;
    const b=field(.99*u,.81*v+.5*w),f=field(2.18*v+.34*b,1.9*w+.91*u);
    const joint=field(1.38*u+.73*v+.24*f,1.75*v-1.08*w+.26*b);
    const layer=sin(9.5*(w+.114*b+.039*f)+2.35*f+.66*u);
    h+=rock*(.026*b+.021*f+.028*smooth(-.79,.57,layer)-.044*cut(joint,.175)-.019*cut(layer-.67,.34));
  }
  return min(.079,max(-.079,h));
}

function lifted(tile,i,eye,sea,cache){
  const g=tile.mesh.geometry.attributes,p=g.position.array,n=g.normal.array;
  const j=i*3,y=p[j+1],reach=tile.mesh.material.userData.bedReach?.value;
  if(!reach)return y;
  if(cache.has(i))return cache.get(i);
  const x=tile.x0+p[j],z=tile.z0+p[j+2],r=hypot(eye.x-x,eye.y-y,eye.z-z);
  const up=n[j+1]/hypot(n[j],n[j+1],n[j+2]);
  const h=y+(1-smooth(.52*reach,reach,r))*deepRelief(x,y,z,up,sea-y);
  cache.set(i,h);
  return h;
}

// The right triangle is bisected on its hypotenuse, exactly as in
// BedPatch.focus. Descend via barycentric weights, not a full raycast.
export function bedSample(tile,x,z,eye,sea,cache){
  const {n,S,x0,z0,bed}=tile;
  const u=(x-x0)*n/S,v=(z-z0)*n/S;
  const i=min(n-1,max(0,floor(u))),j=min(n-1,max(0,floor(v)));
  let a=i+j*(n+1),b=a+n+1,c=a+1,B=v-j,C=u-i;
  if(B+C>1){
    a+=n+2;b=a-n-1;c=a-1;B=1-B;C=1-C;
  }
  if(bed && bed.g===tile.mesh.geometry){
    for(;;){
      const m=bed.mid.get(min(b,c)*65536+max(b,c));
      if(m===undefined)break;
      const A=1-B-C;
      if(B>=C){c=b;b=a;C=B-C;B=A;}
      else {b=c;c=a;B=C-B;C=A;}
      a=m;
    }
  }
  return (1-B-C)*lifted(tile,a,eye,sea,cache)+B*lifted(tile,b,eye,sea,cache)+C*lifted(tile,c,eye,sea,cache);
}

// Use the same contact batch as the reef, with a local receiver for
// each planted sole. Follow its real centre through the gait and shrink
// the penumbra out as the foot folds. No depth pass or shadow texture.
function pads(mesh,terrain,eye,sea,base,cache,life){
  const fade=1-smooth(.75,1.75,mesh.position.distanceTo(eye));
  const {position}=mesh.geometry.attributes,L=mesh.scale.x;
  const {x:pitch,y:yaw,z:roll}=mesh.rotation;
  const c=cos(yaw),s=sin(yaw);
  for(const i of mesh.geometry.userData.soles){
    const lift=position.getY(i);
    if(lift>.036)continue;
    const u=L*position.getX(i)*cos(roll);
    const v=L*(position.getZ(i)*cos(pitch)+position.getX(i)*sin(roll)*sin(pitch));
    const x=mesh.position.x+c*u+s*v,z=mesh.position.z+c*v-s*u;
    const tile=tileAt(terrain,x,z)??base;
    const y=bedSample(tile,x,z,eye,sea,tile===base?cache:new Map());
    const size=.072*L*(1-smooth(.003,.036,lift))*fade;
    if(size>.001)life.put('shade',x,y+.00064,z,size,1,size*1.18,yaw,pitch,0,0,1,null,roll);
  }
}

function tileAt(terrain,x,z){
  for(const t of terrain.bedTiles||[]){
    if(x>=t.x0&&x<=t.x0+t.S&&z>=t.z0&&z<=t.z0+t.S)return t;
  }
}

// Fit a plane through the two rows of feet. Blend the residual displacement
// into the soft tubes only, so sensory papillae and mantle never distort.
export function settle(m,mesh,terrain,eye,life=null){
  if(!terrain || m.dist>5.5 || mesh.scale.x<.05)return;
  const {x,z,yaw}=m,base=tileAt(terrain,x,z);
  if(!base)return;
  const L=mesh.scale.x,sea=terrain.params.seaLevel;
  const sx=sin(yaw),cz=cos(yaw);
  const cache=m.supportCache??=new Map(),grid=m.supportGrid??=new Float32Array(45);
  cache.clear();
  let height=0,fore=0,side=0;
  for(let j=0;j<=8;j++)for(let i=0;i<=4;i++){
    const u=(i-2)*.16,v=(j-4)*.128;
    const X=x+L*(cz*u+sx*v),Z=z+L*(cz*v-sx*u);
    const tile=tileAt(terrain,X,Z)??base;
    const h=bedSample(tile,X,Z,eye,sea,tile===base?cache:new Map());
    grid[j*5+i]=h;
    height+=h;fore+=h*v;side+=h*u;
  }
  height/=45;fore/=L*300*.128**2;side/=L*90*.16**2;
  const pitch=-atan(fore),roll=atan(side*cos(pitch));
  mesh.position.y=height;
  mesh.rotation.set(pitch,yaw,roll,'YXZ');
  if(life?.put && m.dist<1.75 && mesh.geometry.userData.soles)
    pads(mesh,terrain,eye,sea,base,cache,life);
  const pos=mesh.geometry.attributes.position.array;
  for(let k=0;k<pos.length;k+=3){
    if(pos[k+1]>=.165)continue;
    const u=pos[k]*cos(roll),v=pos[k+2]*cos(pitch)+pos[k]*sin(roll)*sin(pitch);
    const a=max(0,min(4,u/.16+2)),b=max(0,min(8,v/.128+4));
    const i=min(3,floor(a)),j=min(7,floor(b)),ix=5*j+i;
    const low=grid[ix]+(a-i)*(grid[ix+1]-grid[ix]);
    const high=grid[ix+5]+(a-i)*(grid[ix+6]-grid[ix+5]);
    const error=(low+(high-low)*(b-j)-height)/L-u*side-v*fore;
    pos[k+1]+=max(-.09,min(.09,error))*(1-smooth(.012,.165,pos[k+1]));
  }
}
