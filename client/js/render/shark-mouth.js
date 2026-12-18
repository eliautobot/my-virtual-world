// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Keep the painted head and chin. Rebuild the pocket under the nose
// on the contact mesh only, and hinge it on the GPU. Units are spans.
import { MathUtils, BufferAttribute, Color, Vector3 } from 'three';
const { smoothstep:s,clamp }=MathUtils;
const { sin,cos,abs,min,max }=Math;

// hinge (forward, height), back and front of lip slit, height of the
// midline at both ends, half width, separation, front tooth height.
function profile(z,y,back,tip,base,edge,width,gap,fang,teeth){
  return {native:true,z,y,back,tip,base,edge,width,gap,fang,teeth};
}
export const sharks={
  blacktip:profile(.310,-.040,.365,.416,-.037,-.048,.057,.012,.0118,19),
  bullshark:profile(.301,-.080,.365,.418,-.079,-.090,.060,.011,.0148,21),
  hammerhead:profile(.257,-.033,.317,.376,-.029,-.039,.059,.019,.0102,21),
  shark:profile(.296,-.017,.367,.415,-.013,-.031,.056,.016,.0124,21)
};

// Head of the actual baked swimmer leads along +X. The line terminates
// behind the nose. Soften the cheek, but keep the two lip edges distinct.
export function jawWeight(d,x,y,z){
  const k=clamp((x-d.back)/(d.tip-d.back),0,1);
  const seam=d.base+(d.edge-d.base)*k;
  const side=s(abs(z)/d.width,.81,1.23);
  // At the foremost point the blacktip's nose and chin are only
  // 1.6 mm apart per metre; a broad blend pulls the nose down with it.
  const front=s(k,.68,.91);
  const split=seam-(d===sharks.blacktip?.0042:d===sharks.shark?.004:.001)*front;
  const margin=d.gap*(.24-.20*front)+.012*side;
  const lower=1-s(y,split-margin,split+margin);
  const cheek=s(x,d.z-.031,d.back+.009);
  return lower*cheek*(1-s(abs(z),d.width*.99,d.width*1.62));
}

// One timing curve for the cuticle, the gum roots and the steering point.
// Only the lower jaw rotates. Small sharks need more angle around the sleeve.
export function hingeAngle(d,span){
  return clamp(Math.asin(min(.65,(.064/span+1.76*d.fang-d.gap)/(d.tip-d.z))),.075,.46);
}
export function gape(f,d,t){
  const b=f?.battle;
  if(!b || b.kind!=='bite')return [0,0];
  const p=b.phase||0,hold=hingeAngle(d,f.span);
  const open=hold+.46;
  if(b.dead){
    const k=1-s(t-b.deathAt,0,.43);
    return [k,(b.lastGape||0)*k];
  }
  switch(b.mode){
    case 'wind':return [s(p,0,.64),open*.29*s(p,.15,1)];
    case 'rush':return [1,open*(.29+.71*s(p,0,.78))];
    case 'bite':return [1,hold+(open-hold)*(1-s(p,0,.054))+.018*(.5-.5*cos(12.2*p*(b.duration??5.4)))*s(p,.05,.11)];
    case 'release':{
      const weight=1-s(p,.27,.84);
      const initial=b.releasedGape??hold;
      if(initial<=0)return [0,0];
      return [weight,(initial+(.78*open-initial)*s(p,0,.21))*(1-s(p,.21,.73))];
    }
    default:return [0,0];
  }
}

export function jawGrip(f,d,out){
  const hold=hingeAngle(d,f.span),z=d.tip-.004-d.z;
  // Track the midline *between* the leading teeth as the jaws shut.
  // Driving straight to a closed grip puts the nose through the arm
  // during the last few frames of a lunge. Don't chase later twitches.
  const b=f.battle;
  const a=b?.mode==='rush' || b?.mode==='bite' && b.phase<.054
    ? Math.max(hold,gape(f,d,0)[1]) : hold;
  const chin=d.edge-d.gap*.5-d.y+d.fang*.87;
  const roof=d.edge+d.gap*.5-d.fang*.92;
  return out.set(0,.5*(roof+d.y+chin*cos(a)-z*sin(a)),
    d.z+.5*(z+z*cos(a)+chin*sin(a)));
}

// On a bite the simulation supplies the heading of the skull. Fade out
// the baked head oscillation, keeping the original fins and tailbeat.
// A neighbour sharing this instance batch has its own angle and weight.
export function fitJaw(g,d){
  const p=g.attributes.position,weights=new Float32Array(p.count);
  for(let i=0;i<p.count;i++)weights[i]=jawWeight(d,p.getX(i),p.getY(i),p.getZ(i));
  return weights;
}

// The original lips fold back inside the head. A height mask cuts through
// that pocket several times (especially the tiny teeth on the hammerhead).
// On the close mesh replace it once with continuous, skinned edge loops.
// Shared by the tooth sockets (+Z forward) and the skin (+X forward).
export function lipArch(d,a,lower){
  const c=cos(a),rise=(lower?-1:1)*d.gap*(.19+.31*c);
  return [d.width*sin(a)*(lower?.91:1),d.edge+.001*(1-c)+rise,d.tip-(d.tip-d.back-.015)*(1-c)];
}

// Walk a section from the centre of the maxilla around the cheek to
// the centre of the chin. The short cheek arc folds back into the head.
const PI=Math.PI,N=120,half=N/2,step=PI/half;
const corner=32,sideEnd=43;
function lipPoint(d,j){
  const u=abs(j),bottom=u>=sideEnd;
  const t=s(u,corner-9,sideEnd+5),fold=sin(PI*t);
  const a=Math.sign(j)*PI*.5*(bottom?(half-u)/(half-sideEnd):min(1,u/corner));
  const [z,y,x]=lipArch(d,a,false);
  const [lowerZ,lowerY]=lipArch(d,a,true);
  return {a,x:x-.012*fold,y:y+(lowerY-y)*t,z:z*(1+.088*fold)+(lowerZ-z)*t,
    t:t+(.5-t)*.24*(1-cos(a))**1.5};
}

export function fitLip(g,d){
  const {position:p,normal:n}=g.attributes;
  if(!g.index)return;
  const index=g.index.array,faces=[],rim=new Map(),inside=new Uint8Array(p.count);
  // Project the underside obliquely so the chin and nose are on opposite
  // sides of the opening. Stay clear of the dorsal surface of the hammer.
  const wide=d===sharks.hammerhead,rx=wide?.069:.054,rz=wide?.086:d===sharks.blacktip?.074:.088;
  const u=i=>(p.getX(i)+.82*(p.getY(i)-d.edge)-d.tip+.021)/rx;
  const v=i=>p.getZ(i)/rz;
  const angleOf=i=>Math.atan2(v(i),u(i));
  for(let i=0;i<p.count;i++)inside[i]=p.getY(i)<d.base+.024 && u(i)**2+v(i)**2<1;
  // Weld only for tracing: the texture seams in the rest of the asset
  // retain both sets of UVs. Opposing edges inside the cut cancel.
  const key=i=>p.getX(i)+','+p.getY(i)+','+p.getZ(i);
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    if(!(inside[a]||inside[b]||inside[c])){faces.push(a,b,c);continue;}
    for(const [l,r] of [[a,b],[b,c],[c,a]])if(!inside[l]&&!inside[r]){
      const k=key(l)+'/'+key(r);
      if(!rim.delete(key(r)+'/'+key(l)))rim.set(k,[l,r]);
    }
  }
  const next=new Map([...rim.values()].map(([a,b])=>[key(a),[a,b]]));
  let start;
  for(const [i] of next.values())if(start===undefined||angleOf(i)<angleOf(start))start=i;
  const loop=[];
  for(let i=start;i!==undefined && next.has(key(i));){
    const [a,b]=next.get(key(i));next.delete(key(i));loop.push(a);i=b;
  }
  if(!loop.length || next.size || loop.length!==rim.size)return;

  const color=new Color(),paint=[],pos=[],weights=Array.from(fitJaw(g,d));
  const skin=wide?0xe0d4bd:d===sharks.bullshark?0xd8dadd:0xe1e6ec;
  const first=p.count;
  function point(x,y,z,t,tint,shade){
    pos.push(x,y,z);weights.push(t);
    color.setHex(tint).multiplyScalar(shade).toArray(paint,paint.length);
    paint.push(1);
  }
  // Radial offset, distance from the seam, tissue. The rolled lip turns
  // in under the enamel, then continues into a single closed throat.
  const bands=[
    [.013,.011,skin],[.009,.003,skin],[.006,0,0xb19895],
    [.003,-.0006,0x86474a],[0,0,0xa45454],[-.004,.001,0x983b46],
    [-.011,.0015,0x742836],[-.017,.002,0x652030]
  ];
  const profile=Array.from({length:N},(_,i)=>lipPoint(d,i-N/2));
  for(let k=0;k<bands.length+8;k++){
    for(const {x,y,z,t,a} of profile){
      const c=cos(a),sign=1-2*t;
      const [out,h,tint]=bands[min(k,bands.length-1)];
      const r=max(0,k-bands.length+1)/9;
      const xx=x+out*c-(t>.5?max(0,h-.003)*c:0);
      const fold=.00092*cos(14*a)*sin(PI*r)*c;
      const yy=y+sign*(h+fold);
      const zz=z+out*sin(a);
      point(xx+(d.back-.022-xx)*r, yy+(d.y-yy)*r,zz*(1-r),
        t+(.5-t)*r,tint,(1-.98*r)**3*(.76+.24*c+fold*140));
    }
    if(k)for(let j=0;j<N;j++){
      const a=first+(k-1)*N+j,b=first+(k-1)*N+(j+1)%N;
      faces.push(a,b,a+N,b,b+N,a+N);
    }
  }
  const end=weights.length;
  point(d.back-.022,d.y,0,.5,0x170913,1);
  for(let j=0;j<N;j++)faces.push(end-N+j,end-N+(j+1)%N,end);

  // Zip the irregular cut to the regular skin ring, preserving edge
  // order even through the occasional overhang at the cheek.
  let j=0;
  const ring=i=>first+i%N;
  for(let h=0;h<loop.length;h++){
    const a=loop[h],b=loop[(h+1)%loop.length];
    const stop=h===loop.length-1?N:Math.round((PI+angleOf(b))/step);
    const mid=Math.round((j+stop)/2);
    for(;j<mid;j++)faces.push(a,ring(j+1),ring(j));
    faces.push(a,b,ring(j));
    for(;j<stop;j++)faces.push(b,ring(j+1),ring(j));
  }

  // Clone the local head bone assignment for swimming. During a strike
  // every new vertex rotates with its own jaw; no per-frame uploads.
  for(const [name,attr] of Object.entries(g.attributes)){
    const size=attr.itemSize,array=new attr.array.constructor(weights.length*size);
    array.set(attr.array);
    if(name==='position')array.set(pos,first*3);
    else for(let i=first;i<weights.length;i++)array.copyWithin(i*size,start*size,(start+1)*size);
    g.setAttribute(name,new BufferAttribute(array,size,attr.normalized));
  }
  g.setIndex(faces);
  const lip=new Float32Array(weights.length*4);
  lip.set(paint,first*4);
  const border=new Set(loop.map(key)),seam=[];
  for(let i=0;i<first;i++){
    if(inside[i] || p.getX(i)<d.z || p.getY(i)>d.base+.024)continue;
    const angle=abs(angleOf(i));
    const blend=1-s(Math.hypot(v(i),u(i)),1.04,1.63);
    weights[i]+=(s(angle,wide?2.04:1.32,2.65)-weights[i])*blend;
    if(!border.has(key(i)))continue;
    seam.push(i);
    color.setHex(skin).toArray(lip,i*4);lip[i*4+3]=1;
  }
  const xyz=g.attributes.position,normals=g.attributes.normal;
  // Bake the normals in an open pose to account for the stretch along
  // the cheeks. Return them to bind space for the runtime rotation.
  function turn(attr,i,a,x0=0,y0=0){
    const x=attr.getX(i)-x0,y=attr.getY(i)-y0;
    attr.setXY(i,x0+x*cos(a)+y*sin(a),y0+y*cos(a)-x*sin(a));
  }
  const bind=xyz.array.slice();
  for(let i=0;i<weights.length;i++)if(weights[i])turn(xyz,i,.65*weights[i],d.z,d.y);
  g.computeVertexNormals();
  xyz.array.set(bind);
  normals.array.set(n.array);
  const v3=new Vector3(),tmp=new Vector3(),forward=new Vector3(1,0,0);
  for(const i of seam){
    const angle=angleOf(i);
    v3.set(.35*abs(cos(angle)),-abs(cos(angle)),sin(angle))
      .normalize().lerp(tmp.fromBufferAttribute(n,i),.53).normalize()
      .toArray(normals.array,i*3);
  }
  for(let i=first;i<weights.length;i++){
    turn(normals,i,-.65*weights[i]);
    if(i>=first+8*N){
      v3.fromBufferAttribute(normals,i).lerp(forward,s(Math.floor((i-first)/N),8,13)).normalize().toArray(normals.array,i*3);
    }
    if(i<first+N){
      const {a,t}=profile[i-first];
      v3.set((.45+.22*t)*cos(a),-cos(a),sin(a)).normalize().toArray(normals.array,i*3);
    }
  }
  g.setAttribute('aLip',new BufferAttribute(lip,4));
  return new Float32Array(weights);
}

export const jawShader=/* glsl */`
attribute float aMandible;
attribute vec2 aGape;
uniform vec2 uJaw;
attribute vec4 aLip;
varying vec4 vLip;
void articulate(inout vec3 p,inout vec3 n){
  vLip=aLip;
  if(aGape.x<=0.0)return;
  float k=aGape.x*smoothstep(.144,uJaw.x+.015,position.x);
  float a=aGape.y*aMandible;
  mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));
  vec3 skin=vec3(uJaw+r*(position.xy-uJaw),position.z);
  p=mix(p,skin,k);
  n=normalize(mix(n,vec3(r*normal.xy,normal.z),k));
}
`;
export const innerLip=/* glsl */`
  diffuseColor.rgb=diffuseColor.rgb*(1.-vLip.a)+vLip.rgb;
`;
