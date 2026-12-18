// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Work on the existing, smaller water-column target. The resolved scene
// depth gives us metre distances independent of FOV or phone resolution.
// Keep visibility separate from in-scattering: suspended light in front
// of a shaded rock is still illuminated.
export function contactGLSL(taps){
  return /* glsl */`
  uniform sampler2D tLit;
  vec3 sampleEye(vec2 uv){
    vec4 v=invProjection*vec4(uv*2.-1.,texture(tDepth,uv).x*2.-1.,1.);
    return v.xyz/v.w;
  }
  vec3 nearTangent(vec2 uv,vec2 stepUV,vec3 p){
    vec3 a=sampleEye(uv+stepUV)-p, b=p-sampleEye(uv-stepUV);
    return dot(a,a)<dot(b,b)?a:b;
  }
  float contact(vec2 uv,float dist,out vec3 indirect){
    indirect=vec3(0.);
    if(dist>24. || dist<.19 || ortho>.5)return 1.;
    vec3 p=sampleEye(uv);
    vec2 pixel=1./vec2(textureSize(tDepth,0));
    vec3 tx=nearTangent(uv,vec2(pixel.x*1.5,0),p);
    vec3 ty=nearTangent(uv,vec2(0,pixel.y*1.5),p);
    vec3 n=cross(tx,ty);
    n/=max(1.e-10,length(n));
    float reach=clamp(.14+.068*dist,.18,.79);
    vec2 radius=.5*reach/(vec2(invProjection[0][0],invProjection[1][1])*max(.7,-p.z));
    float sum=0.;
    // Rotate two interleaved spirals without introducing temporal noise.
    vec2 v=vec2(.38,.925);
    const mat2 spin=mat2(-.737369,.67549,-.67549,-.737369);
    for(int i=0;i<${taps};i++){
      float k=(float(i)+.64)/${taps}.;
      vec2 st=uv+v*radius*(.09+.86*k*k);
      v=spin*v;
      if(any(lessThan(st,vec2(0.)))||any(greaterThan(st,vec2(1.))))continue;
      vec3 q=sampleEye(st)-p;
      float d=length(q);
      if(d<.003 || d>reach)continue;
      float cosine=max(0.,(dot(q,n)-.0025)/d-.071);
      float form=cosine*(1.-smoothstep(.09*reach,reach,d));
      sum+=form;
      ${taps>6?`
      // A single, deliberately short bounce off lit neighbouring faces.
      // Reject samples across silhouettes via the same world-space cutoff.
      vec3 bounce=texture(tLit,st).rgb;
      indirect+=form*min(vec3(1.8),bounce);
      `:''}
    }
    float fade=(1.-smoothstep(12.,24.,dist))/${taps}.;
    indirect*=fade*1.04;
    return 1.-min(.59,sum*fade*2.32);
  }
  `;
}
