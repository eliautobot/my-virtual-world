// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fixed material coordinates for the five portrait meshes. Keep the
// pattern in the bind pose: a bending fish takes its scales with it.
// [coat, rows per length, start/end of cheek, flank thickness]
import { BufferAttribute } from 'three';
const coats={
  lionfish:    [1,38,.09,.24,.072],
  hatchet:     [2,25,.015,.19,.042],
  batfish:     [3,32,.15,.31,.063],
  coelacanth:  [4,22,.05,.21,.061],
  scotoplanes: [5,1,0,0,0]
};
function smooth(a,b,y){
  const v=Math.max(0,Math.min(1,(y-a)/(b-a)));
  return v*v*(3-2*v);
}
export function bindSurface(id,g){
  const entry=coats[id];
  if(!entry)return false;
  const [coat,rows,lo,hi,width]=entry;
  const {position:p}=g.attributes,faces=g.index.array;
  const attr=new Float32Array(p.count*4);
  // Each builder emits the trunk as its first contiguous indexed
  // strip. Detached fans, fins and facial attachments keep their paint.
  let last=0;
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2];
    if(i && Math.min(a,b,c)>last)break;
    last=Math.max(last,a,b,c);
  }
  for(let i=0;i<=last;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    const k=4*i;
    if(coat===5){
      attr[k]=z;attr[k+1]=y;
      attr[k+2]=smooth(.12,.24,y)*(1-smooth(.38,.5,y));
    }else{
      // Arc around the operculum, with closer rows at the peduncle.
      attr[k]=rows*(z-.86*y*y+.015*Math.sin(8*y+5*z));
      attr[k+1]=rows*(y*(1.18+.68*z*z)-.038*Math.sin(5*z+1.2));
      attr[k+2]=smooth(.012,width,x)*(1-smooth(lo,hi,z))*smooth(-.37,-.2,z);
    }
    attr[k+3]=coat;
  }
  g.setAttribute('skinRest',new BufferAttribute(attr,4));
  return true;
}

// Two offset arcs overlap like shingles. Filter in continuous material
// coordinates before wrapping, not on the repeated cell boundaries.
export const surfaceLight=/* glsl */`
varying vec4 mantle;
varying vec3 posed;
vec3 leaf(vec2 p){
  vec2 q=fract(p)-.5;
  float d=q.x*q.x+q.y*q.y*1.32;
  float arc=smoothstep(.04,.15,d)*(1.-smoothstep(.15,.224,d))*
            (1.-smoothstep(-.17,.24,q.x));
  return vec3(arc,q*arc);
}
void dermis(inout vec3 pigment,inout vec3 n,vec3 eye,inout float sheen,inout vec3 film){
  vec2 p=mantle.xy;
  float coat=mantle.w;
  vec2 footprint=fwidth(p);
  float nearView=1.-smoothstep(.135,.43,max(footprint.x,footprint.y));
  float facing=clamp(dot(eye,n),0.,1.);
  float amount=mantle.z;
  float seam=0.;
  vec2 tilt=vec2(0.);
  if(coat>4.5){
    // Soft, slightly translucent tissue, not scales. Pale folds narrow
    // at the flanks. The transmitted tint still depends on local light.
    float fold=sin(49.*p.x+2.7*sin(8.*p.y+5.*p.x)+.63*sin(18.*p.x));
    seam=amount*.28*smoothstep(.46,1.,fold);
    float exposed=smoothstep(.0,.23,p.y);
    pigment*=mix(vec3(1.),vec3(.91,.72,.72),.82*facing)*(.61+.39*exposed);
    film=vec3(1.,.76,.73);
    sheen=.23;
  }else if(coat>.5){
    float silver=1.-step(.5,abs(coat-2.));
    float plate=step(3.5,coat);
    float pearl=sin(p.x*.61+p.y*.95+4.1*n.y+facing*3.);
    vec3 arcs=(leaf(p)+leaf(p+.5))*amount*(.57+.3*plate-.23*silver);
    seam=arcs.x;
    tilt=arcs.yz;
    pigment*=1.-.15*smoothstep(.28,.91,max(pigment.r,max(pigment.g,pigment.b)));
    pigment*=1.+mantle.z*(.04+.09*silver)*(vec3(-.67,.26,.74)*pearl+.3-facing);
    sheen+=mantle.z*(.12+.29*silver);
    film=mix(film,vec3(.73,.92,1.16),mantle.z);
  }
  // Analytic tilt inside the arc, rather than taking screen derivatives
  // of a repeated pattern (which would light up 2x2 pixel blocks).
  vec3 dx=dFdx(posed),dy=dFdy(posed);
  vec2 du=dFdx(p),dv=dFdy(p);
  vec3 tangent=dx*dv.y-dy*du.y;
  vec3 across=dy*du.x-dx*dv.x;
  float handed=sign(du.x*dv.y-du.y*dv.x);
  float scale=max(length(tangent),length(across));
  vec3 relief=tangent*tilt.x+across*tilt.y;
  n=normalize(n+relief*(.32*nearView*handed*smoothstep(.13,.55,facing)/max(1e-9,scale)));
  pigment*=1.-.25*nearView*seam;
}
`;
