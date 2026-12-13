// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Deterministic in-channel rocks, potential-flow deflection/head and ballistic spray. All rocks and all spray each
// draw once. Effects are local to real obstacle geometry, not white lines painted across the whole river.
import * as THREE from 'three';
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
export function buildRiverInteractions(obstacles){
  const group=new THREE.Group();group.name='river-rock-interactions';if(!obstacles.length)return group;
  const geo=new THREE.IcosahedronGeometry(1,1),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=1+.12*Math.sin(x*6+y*7)*Math.cos(z*5);p.setXYZ(i,x*k,y*k,z*k)}geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({color:0x777568,roughness:.58,metalness:0});
  const rocks=new THREE.InstancedMesh(geo,mat,obstacles.length),m=new THREE.Matrix4(),q=new THREE.Quaternion();
  obstacles.forEach((o,i)=>{const h=o.y-o.ground+.3;q.setFromAxisAngle(new THREE.Vector3(0,1,0),o.seed);m.compose(new THREE.Vector3(o.x,o.ground+h*.45,o.z),q,new THREE.Vector3(o.r,h*.65,o.r*.85));rocks.setMatrixAt(i,m);});
  rocks.name='river-channel-rocks';rocks.userData.waterObstacle=true;rocks.receiveShadow=true;rocks.computeBoundingSphere();group.add(rocks);
  const seeds=[],data=[],flow=[];
  for(const o of obstacles)for(let k=0;k<18;k++){const u=hash(o.seed+k*3);seeds.push(o.x,o.y+.03,o.z,u);data.push(o.r,o.speed,hash(o.seed+k*3+1),hash(o.seed+k*3+2));flow.push(o.dx,o.dz);}
  const N=seeds.length/4,g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(N*3),3));g.setAttribute('aSource',new THREE.Float32BufferAttribute(seeds,4));g.setAttribute('aSpray',new THREE.Float32BufferAttribute(data,4));g.setAttribute('aFlow',new THREE.Float32BufferAttribute(flow,2));
  const spray=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:GU.uTime,uDay:GU.uDay},vertexShader:`
    attribute vec4 aSource,aSpray;attribute vec2 aFlow;uniform float uTime;varying float vA;
    void main(){
      float life=.5+aSpray.z*.35,t=fract(uTime/life+aSource.w),age=t*life,r=aSpray.x,speed=aSpray.y;
      vec2 side=vec2(-aFlow.y,aFlow.x);float spread=(aSpray.z-.5)*1.6;
      vec2 origin=aSource.xz-aFlow*r*.8+side*spread*r;
      vec2 vel=aFlow*(.5+speed*.6)+side*spread*(.3+speed*.4);
      float vy=.8+speed*.55+aSpray.w*.55;vec3 p=vec3(origin.x,aSource.y,origin.y)+vec3(vel.x*age,vy*age-4.905*age*age,vel.y*age);
      float distanceFade=1.0-smoothstep(50.0,150.0,distance(cameraPosition,p));
      vA=step(aSource.y-.05,p.y)*(1.0-t)*distanceFade;
      vec4 mv=modelViewMatrix*vec4(p,1);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((.018+.02*aSpray.w)*800.0/max(.1,-mv.z),.5,5.0);
    }`,fragmentShader:`uniform float uDay;varying float vA;
    void main(){float d=length(gl_PointCoord-.5);if(d>.5||vA<.01)discard;gl_FragColor=vec4(vec3(.85,.93,.97)*(.2+.8*uDay),vA*(1.0-smoothstep(.18,.5,d))*.7);}`});
  const droplets=new THREE.Points(g,spray);droplets.frustumCulled=false;droplets.renderOrder=3;group.add(droplets);
  group.userData.dispose=()=>{geo.dispose();mat.dispose();g.dispose();spray.dispose();};return group;
}
