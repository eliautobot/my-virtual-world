// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Forward light transport for the local sea. First reconstruct one refracted
// ray per patch of the *same* surface the camera sees. Then deposit each
// patch's transmitted energy at eight depths, counting overlapping paths.
// No CPU readback. The water column and all receivers sample the same atlas.
import * as THREE from 'three';
import { marine, lightPlanes } from './reef-light.js';

export const lightGrid = {
  high:   { n:384, step:.10 },
  medium: { n:224, step:.16 },
  low:    { n:128, step:.25 }
};

// Sun-space coordinates q = xz + depth * flatSunSlope. In this frame
// a ray crossing an undisturbed surface stays at one texel at all depths.
// Store the departure from that ray, the interface height and relative flux.
function trace(field, normal) {
  return field + /* glsl */`
    uniform vec4 uWetSun, uPatch;
    void main(){
      float px=uPatch.z;
      vec2 vOcP=uPatch.xy+gl_FragCoord.xy*px, vOcSample;
      float vOcH=waterSurfaceHeight(vOcP,1.,vOcSample);
      float od=swDepth(vOcP);
      vOcH+=rippleAt(vOcP,uWaterLevel).r*smoothstep(.02,.35,od+vOcH);
      float depth=max(0.,od+vOcH),cw=coastWeight(vOcP);
      ${normal}
      vec2 sunXZ=uWetSun.xz*1.333;
      vec3 sun=normalize(vec3(sunXZ.x,sqrt(max(0.,1.-dot(sunXZ,sunXZ))),sunXZ.y));
      vec3 ray=refract(-sun,waterNormal,1./1.333);
      vec2 tilt=ray.xz/max(.1,-ray.y)+uWetSun.xz/uWetSun.y;

      // A sloping patch intercepts a different area of the incident
      // beam. Include the two polarizations of Fresnel transmission.
      float ci=clamp(dot(sun,waterNormal),0.,1.);
      float ct=sqrt(1.-(1.-ci*ci)/(1.333*1.333));
      vec2 ratio=(vec2(ci,ct)-1.333*vec2(ct,ci))/(vec2(ci,ct)+1.333*vec2(ct,ci));
      float flux=ci*(1.-.5*dot(ratio,ratio))/(max(.21,sun.y)*max(.25,waterNormal.y));
      float wet=mix(max(od,0.),coastState(vOcP).a,cw);
      float froth=max(max(mkF,.5*mkA),max(coastSurf(vOcP).r*cw,caps));
      flux*=smoothstep(.01,.18,wet)*(1.-.78*clamp(froth,0.,1.));
      if(mkDry(vec3(vOcP.x,uWaterLevel+vOcH,vOcP.y)))flux=0.;
      #ifdef BYTE_FIELD
        gl_FragColor=vec4((128.+tilt*126.)/255.,(128.+vOcH*26.)/255.,flux*.25);
      #else
        gl_FragColor=vec4(tilt,vOcH,flux);
      #endif
    }
  `;
}

// A narrow beam covers several capillary waves. Integrate their refracted
// directions *at entry* rather than letting a single unresolved facet
// produce salt-and-pepper flashes on the bed. Use the same physical width
// on each tier. Paired bilinear taps evaluate a symmetric 7x7 filter.
function entranceFilter(step){
  const weight=i=>Math.exp(-.5*(i*step/.153)**2);
  const inner=.5+weight(1),outer=weight(2)+weight(3);
  const a=weight(1)/inner,b=2+weight(3)/outer,w=inner/(2*(inner+outer));
  return /* glsl */`
    uniform sampler2D uIncident;
    uniform vec4 uPatch;
    void main(){
      const vec4 pos=vec4(-${b},-${a},${a},${b});
      const vec4 wt=vec4(${.5-w},${w},${w},${.5-w});
      vec4 path=vec4(0.);
      for(int j=0;j<4;j++)for(int i=0;i<4;i++){
        vec2 uv=(gl_FragCoord.xy+vec2(pos[i],pos[j]))/uPatch.w;
        path+=textureLod(uIncident,uv,0.)*(wt[i]*wt[j]);
      }
      gl_FragColor=path;
    }
  `;
}

const project=lightPlanes+/* glsl */`
  uniform vec4 uWetSun, uPatch;
  uniform sampler2D uPaths;
  out vec2 centre;
  out float energy;
  void main(){
    int n=int(uPatch.w);
    int layer=gl_VertexID/(n*n);
    ivec2 ij=ivec2(gl_VertexID%n, (gl_VertexID/n)%n);
    vec4 path=texelFetch(uPaths,ij,0);
    #ifdef BYTE_FIELD
      path=vec4((path.xy*255.-128.)/126.,(path.z*255.-128.)/26.,path.w*4.);
    #endif
    float depth=lightDepth(float(layer));
    vec2 offset=path.xy*(depth+path.z)-path.z*uWetSun.xz/uWetSun.y;
    vec2 cell=vec2(ij)+.5+offset/uPatch.z;
    vec2 tile=vec2(layer%4,layer/4);
    centre=cell+tile*uPatch.w;
    gl_Position=vec4(2.*centre/(uPatch.w*vec2(4.,2.))-1.,0.,1.);
    gl_PointSize=3.;
    energy=path.w;
    // Reserve a rim so no light can spill into another slice.
    if(path.w<=0. || depth+path.z<=0. || any(lessThan(min(cell,uPatch.w-cell),vec2(1.51))))
      gl_Position=vec4(2.,2.,2.,1.);
  }
`;

// Quadratic B-spline, exactly unit mass for any subpixel translation.
// Unlike a fixed disc it cannot introduce a stipple when a wave moves.
const accumulate=/* glsl */`
  in vec2 centre;
  in float energy;
  void main(){
    vec2 r=abs(gl_FragCoord.xy-centre);
    vec2 w=max(vec2(0.),1.5-r);
    w=mix(.75-r*r,.5*w*w,step(.5,r));
    float e=energy*w.x*w.y;
    #ifdef BYTE_FIELD
      e*=.125;
    #endif
    gl_FragColor=vec4(e,0.,0.,1.);
  }
`;

// A patch of bright water is visible along a column of the refracted
// sun, not just at a single focus. Gather transmitted energy along that
// column. The receiver atlas itself stays instantaneous and sharp.
const columns=/* glsl */`
  uniform sampler2D uFlux, uPrevious;
  uniform vec4 uPatch;
  uniform vec3 uHistory; // signed texel displacement, surviving fraction
  float layer(vec2 uv,float k){
    vec2 cell=vec2(mod(k,4.),floor(k*.25));
    return textureLod(uFlux,(cell+uv)*vec2(.25,.5),0.).r;
  }
  void main(){
    vec2 uv=gl_FragCoord.xy/uPatch.w;
    // Most of the structure forms between about 3 and 12 m. Deeper
    // slices contribute less as the bundle diverges and loses energy.
    float light=.07*layer(uv,1.)+.26*layer(uv,2.)+.40*layer(uv,3.)
               +.18*layer(uv,4.)+.07*layer(uv,5.)+.02*layer(uv,6.);
    // Integrate rapid glints at the same world position, never at the
    // previous screen pixel. No diver, scene colour or shadow history.
    if(uHistory.z>0.){
      vec2 last=gl_FragCoord.xy+uHistory.xy;
      vec2 rim=min(last,uPatch.w-last)*uPatch.z;
      float weight=uHistory.z*smoothstep(1.,3.,min(rim.x,rim.y));
      if(weight>0.)light=mix(light,texelFetch(uPrevious,ivec2(last),0).r,weight);
    }
    gl_FragColor=vec4(light,0.,0.,1.);
  }
`;

export class SunTransport {
  constructor(renderer,quality,uniforms,field,normal) {
    this.r=renderer;
    this.grid=lightGrid[quality]||lightGrid.low;
    this.uniforms=uniforms;
    this.field=field;
    this.normal=normal;
    this.patch=new THREE.Vector4();
    this.clear=new THREE.Color();
    this.history=new THREE.Vector3();
    this.lastTime=null;
    this.lastSun=new THREE.Vector4();
  }

  init(){
    const {n}=this.grid;
    this.bytes=!this.r.extensions.has('EXT_color_buffer_float');
    const type=this.bytes?THREE.UnsignedByteType:THREE.HalfFloatType;
    const defines=this.bytes?{BYTE_FIELD:1}:{};
    const target={depthBuffer:false,stencilBuffer:false,type};
    this.incident=new THREE.WebGLRenderTarget(n,n,target);
    this.paths=new THREE.WebGLRenderTarget(n,n,{...target,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
    this.atlas=new THREE.WebGLRenderTarget(n*4,n*2,{...target,format:THREE.RedFormat,
      minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true});
    this.paths.texture.name='wave-transmission';
    this.atlas.texture.name='sun-flux';
    const columnTarget=()=>new THREE.WebGLRenderTarget(n,n,{...target,format:THREE.RedFormat,
      minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true});
    this.previous=columnTarget();
    this.current=columnTarget();
    const uniforms={uWetSun:marine.uWetSun,uPatch:{value:this.patch}};
    const base={defines,depthTest:false,depthWrite:false,toneMapped:false};
    this.eye=new THREE.Camera();
    this.sheet=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      ...base,uniforms:{...this.uniforms,...uniforms},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:trace(this.field,this.normal)
    }));
    this.filter=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      ...base,uniforms:{...uniforms,uIncident:{value:this.incident.texture}},
      vertexShader:this.sheet.material.vertexShader,fragmentShader:entranceFilter(this.grid.step)
    }));
    this.gather=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      ...base,uniforms:{uPatch:uniforms.uPatch,uHistory:{value:this.history},
        uFlux:{value:this.atlas.texture},uPrevious:{value:null}},
      vertexShader:this.sheet.material.vertexShader,fragmentShader:columns
    }));
    this.gather.frustumCulled=false;
    const dots=new THREE.BufferGeometry();
    dots.setDrawRange(0,n*n*8);
    this.dots=new THREE.Points(dots,new THREE.ShaderMaterial({
      ...base,uniforms:{...uniforms,uPaths:{value:this.paths.texture}},
      vertexShader:project,fragmentShader:accumulate,transparent:true,
      blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor
    }));
    this.sheet.frustumCulled=this.filter.frustumCulled=this.dots.frustumCulled=false;
  }

  update(camera,under){
    const region=marine.uSunRegion.value;
    region.w=0;
    if(under?.kind!=='sea'||under.depth>=44||marine.uWetSun.value.w<.065){
      this.lastTime=null;
      return;
    }
    if(!this.paths)this.init();
    const {n,step}=this.grid, sun=marine.uWetSun.value;
    const level=this.uniforms.uWaterLevel.value, depth=Math.max(0,level-camera.y);
    // Snap to whole footprints, including the coarsest scattering mip.
    const snap=step*8;
    const anchor=(x,s)=>Math.round((x+s*depth/sun.y)/snap)*snap-n*step*.5;
    const x=anchor(camera.x,sun.x),z=anchor(camera.z,sun.z);
    const t=this.uniforms.uTime?.value, dt=t-this.lastTime;
    const keep=this.lastTime!=null && dt>=0 && dt<.5 && this.lastLevel===level &&
      Math.abs(this.lastSun.x-sun.x)+Math.abs(this.lastSun.z-sun.z)<.025;
    this.history.set(Math.round((x-this.patch.x)/step),Math.round((z-this.patch.y)/step),
      keep?Math.exp(-dt/.17):0);
    this.patch.set(x,z,step,n);
    const r=this.r, previous=r.getRenderTarget(), auto=r.autoClear;
    const alpha=r.getClearAlpha();
    r.getClearColor(this.clear);
    try {
      r.autoClear=false;
      r.setRenderTarget(this.incident);
      r.render(this.sheet,this.eye);
      r.setRenderTarget(this.paths);
      r.render(this.filter,this.eye);
      r.setRenderTarget(this.atlas);
      r.setClearColor(0,0); r.clear(true,false,false);
      r.render(this.dots,this.eye);
      this.gather.material.uniforms.uPrevious.value=this.previous.texture;
      r.setRenderTarget(this.current);
      r.render(this.gather,this.eye);
      marine.uSunColumns.value=this.current.texture;
      const swap=this.previous;this.previous=this.current;this.current=swap;
      this.lastTime=t;
      this.lastSun.copy(sun);
      this.lastLevel=level;
      marine.uSunFlux.value=this.atlas.texture;
      marine.uSunPlane.value.set(level,this.bytes?8:1);
      region.set(this.patch.x,this.patch.y,step,1/(n*step));
    } finally {
      r.setRenderTarget(previous);
      r.setClearColor(this.clear,alpha);
      r.autoClear=auto;
    }
  }

  dispose(){
    if(!this.atlas)return;
    if(marine.uSunFlux.value===this.atlas.texture){
      marine.uSunFlux.value=null;
      marine.uSunColumns.value=null;
      marine.uSunRegion.value.w=0;
    }
    for(const pass of [this.sheet,this.filter,this.dots,this.gather]){
      pass.material.dispose();pass.geometry.dispose();
    }
    this.previous.dispose();this.current.dispose();
    this.previous=this.current=null;
    this.lastTime=null;
    this.atlas.dispose();this.paths.dispose();this.incident.dispose();
    this.incident=this.paths=this.atlas=null;
  }
}
