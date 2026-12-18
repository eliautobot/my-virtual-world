// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single, depth-tested batch after the transparent underside. An air/water
// interface has a clear transmission window and a band of total reflection;
// the latter reflects the water column on one side and the sky on the other.
import * as THREE from 'three';
import { foamMap } from './foam-map.js';
import { marine, caustics } from './reef-light.js';

export function airBatch(stage,capacity,day) {
  const g=new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  g.setIndex([0,1,2,2,1,3]);
  g.instanceCount=0;
  const attr=(name,n)=>g.setAttribute(name,new THREE.InstancedBufferAttribute(
    new Float32Array(capacity*n),n).setUsage(THREE.DynamicDrawUsage));
  attr('sphere',4);
  attr('film',4);
  const m=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:true,
    uniforms:{...marine,foamTable:{value:foamMap()},uDay:day,uPixel:{value:.002},uImmersed:{value:0}},
    vertexShader:/* glsl */`
      attribute vec4 sphere;
      attribute vec4 film;
      varying float aeration;
      uniform float uPixel,uDay,uImmersed;
      varying vec2 uvB;
      varying vec4 lens;
      varying vec3 glare;
      varying vec2 volcanic;
      ${caustics}
      void main(){
        vec3 p=sphere.xyz;
        vec4 mv=viewMatrix*vec4(p,1.);
        float d=length(mv.xyz), px=max(.00001,uPixel*max(.01,-mv.z));
        float r=max(px*1.24,sphere.w);
        float size=sphere.w/px;
        float wave=film.x;
        aeration=film.w;
        float soft=smoothstep(.004,.025,sphere.w);
        float squish=soft*(.17+.075*sin(wave));
        uvB=position.xy*1.1;
        vec2 offset=uvB;
        offset.y=offset.y*(1.-squish)+offset.x*(.14*soft*sin(wave*.73));
        offset.x*=1.+squish*.48;
        if(aeration!=0.){
          float spin=abs(aeration)*3.15+wave*mix(-.48,.48,fract(abs(aeration)*13.));
          vec2 axis=vec2(cos(spin),sin(spin));
          offset=mat2(axis,vec2(-axis.y,axis.x))*offset;
        }
        mv.xy+=offset*r;
        gl_Position=projectionMatrix*mv;
        float depth=film.z;
        float light=uDay*exp(-.059*depth);
        if(uImmersed>.5)light*=openWater(p)*(1.+.43*reefSun(p));
        float lamp=headlamp(p);
        vec3 sun=mat3(viewMatrix)*uWetSun.xyz;
        vec2 spec=normalize(vec2(-.09,.27)+sun.xy+soft*.17*vec2(sin(wave),cos(wave)));
        // Reflect local lava on the lower film without turning every
        // ordinary bubble in the dark ocean orange.
        volcanic=vec2(0.);
        if(depth>253. && (uProvince.w>0. || aeration<0.)){
          vec3 heat=colonyLight(p,vec3(0.,-1.,0.));
          volcanic=vec2(min(1.,.46*uProvince.w+.63*heat.r),min(1.,heat.r));
        }
        glare=vec3(spec,.05+light+lamp*.75+.39*volcanic.x);
        float nearEye=film.w!=0.?smoothstep(.18,.57,-mv.z):smoothstep(.088,.213,-mv.z);
        float fade=mix(.51*exp(-1.44*depth),1.,uImmersed);
        float mist=volcanic.x>0.?mix(.034,.013,min(1.,volcanic.x*2.)):.039;
        float visibility=film.y*nearEye*fade*exp(-mist*d)*(1.-smoothstep(16.,28.+49.*volcanic.x,d));
        lens=vec4(visibility*min(1.,sphere.w*sphere.w/(r*r)),size,soft*sin(wave),soft*cos(wave));
      }`,
    fragmentShader:/* glsl */`
      varying vec2 uvB;
      varying vec4 lens;
      varying vec3 glare;
      varying vec2 volcanic;
      varying float aeration;
      uniform sampler2D foamTable;
      void main(){
        vec2 uv=uvB;
        // The largest pockets deform under shear; pinprick bubbles stay round.
        uv.y+=lens.z*(.12*uv.x*uv.x-.04);
        uv.x+=.068*lens.w*uv.y*uv.y;
        float r=length(uv), aa=min(.38,.72/max(1.,lens.y));
        float cover=1.-smoothstep(1.-aa,1.+aa,r);
        if(cover*lens.x<.002)discard;
        if(aeration!=0.){
          float idx=mod(floor(abs(aeration)),16.);
          vec2 cell=vec2(mod(idx,4.),floor(idx*.25));
          vec2 q=uv*.474+.5;
          float lod=clamp(log2(61./max(1.,lens.y)),0.,4.);
          vec4 air=textureLod(foamTable,(cell+q)*.25,lod);
          float rain=.237*air.r+.87*air.g+.37*air.b;
          vec3 pearl=mix(vec3(.085,.33,.49),vec3(.74,.93,1.),air.g);
          vec3 rgb=glare.z*(pearl+.82*air.b)*(.73+.37*fract(aeration*8.));
          float opacity=min(.96,rain);
          if(aeration<0.){
            // Dense precipitates from hot water, not white smoke in air.
            rgb=mix(vec3(.002,.004,.009),vec3(.038,.043,.049),glare.z*.56+air.r*.49);
            rgb+=vec3(.31,.068,.011)*volcanic.y*air.g;
            opacity=lens.y<4.?.86:.87*air.a+.23*air.r;
          }
          gl_FragColor=vec4(rgb,opacity*lens.x*(1.-smoothstep(.73,1.,r)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float resolved=smoothstep(1.,5.2,lens.y);
        vec2 axis=glare.xy;
        float c=dot(uv,axis),b=dot(uv,vec2(axis.y,-axis.x));
        c+=.062*lens.w+.046*lens.z*sin(b*6.);
        float critical=smoothstep(.738-aa,.77+aa,r);
        float edge=smoothstep(.87-aa,.98+aa,r);
        float crescent=smoothstep(.36,.85,-c)*(1.-edge);
        float cap=1.-smoothstep(.04,.112+aa,length(vec2(b*.58,c-.56+1.04*b*b)));
        float glint=1.-smoothstep(.02,.08+aa,length(vec2(b-.32,c-.38)));
        float sun=clamp(cap+glint*.79,0.,1.);
        float arc=1.-smoothstep(.015,.066+aa,abs(r-.695));
        float thin=arc*smoothstep(.12,.71,c);
        float mirror=critical*(1.-edge);
        float reflection=.034+.85*smoothstep(-.26,.84,c+.14*lens.z);
        vec3 water=vec3(.012,.16,.26);
        vec3 pearl=vec3(.59,.92,1.);
        vec3 color=mix(water,pearl,reflection*mirror);
        color=mix(color,vec3(.002,.019,.041),edge*.92);
        color+=pearl*(crescent*1.46+thin*.55)+vec3(2.15,2.55,2.62)*sun;
        float alpha=min(1.,.046+.83*critical+sun+thin*.52+crescent*.57);
        // Integrate unresolved specular lobes instead of flickering on/off.
        vec3 rgb=mix(pearl*.98,color,resolved)*glare.z;
        rgb+=volcanic.x*vec3(1.7,.53,.12)*(.46*critical+.81*cap+arc*.23);
        gl_FragColor=vec4(rgb,cover*lens.x*mix(.8,alpha,resolved));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.Mesh(g,m), viewport=new THREE.Vector4();
  mesh.name='Suspended air';
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.renderOrder=6;
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    renderer.getCurrentViewport(viewport);
    m.uniforms.uPixel.value=2/Math.max(1,viewport.w*camera.projectionMatrix.elements[5]);
    m.uniforms.uImmersed.value=stage.under?1:0;
  };
  stage.scene.add(mesh);
  stage.underOnly.push(mesh);
  return mesh;
}
