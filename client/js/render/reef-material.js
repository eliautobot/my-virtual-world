// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { GU } from './scene.js';
import { caustics, marine } from './reef-light.js';
import { animalLight } from './animal-light.js';

import { bend, bladeRelief, meadowFlow, ribbonRelief, quartz, tissue } from './biome-light.js';
import { microRelief } from './reef-relief.js';
import { geology } from './seabed.js';
import { bedForm } from './bed-form.js';
import { groundNoise } from './ground-detail.js';

// Instance colour carries rhythm, rate and tint.
import { strokes, pearlescence } from './reef-strokes.js';

// Atlas and procedural LODs have the same optical response. Keep the
// bell's translucent rim and the scale pattern out of the habitat shader.
function swimmerFragment(atlas){
  return /* glsl */`
    uniform float day, sea, immersed;
    uniform vec3 waterColor;
    uniform int style;
    varying vec3 pigment, P, N;
    varying float glow;
    varying vec2 uvR;
    ${atlas?'uniform sampler2D ink; varying vec2 inkUV; varying float surfaceGloss;':''}
    ${animalLight}
    void main(){
      float depth=sea-P.y;
      if(depth<.14)discard;
      vec3 v=cameraPosition-P;
      float d=length(v);
      vec3 eye=v/max(.001,d);
      vec3 n=normalize(N);
      if(dot(n,eye)<0.)n=-n;
      float edge=clamp(1.-dot(eye,n),0.,1.);
      ${atlas?`
        vec3 coat=texture2D(ink,inkUV,.31).rgb;
        vec3 paint=pigment*coat;
        ${pearlescence}
      `:`
        vec3 paint=pigment;
        vec3 c=animalSkin(P,n,eye,depth,d,paint,.24,vec3(.83,.96,1.));
        // Write a continuous bell into depth; simulate its translucent rim.
        if(style==5){
          float flutes=.5+.5*cos(12.*atan(uvR.y,uvR.x+.00001));
          c=mix(c,waterColor,.19*(1.-edge))+.21*vec3(.21,.73,1.)*(flutes+edge*edge);
        }
      `}
      c+=paint*glow;
      if(immersed>.5){
        c*=animalReturn(depth,d);
        c=mix(c,waterColor,smoothstep(1.,mix(32.,52.,day),d));
      }else{
        vec3 trans=exp(-vec3(.20,.046,.023)*depth/max(.18,eye.y));
        c=mix(vec3(.002,.07,.085)*(.12+.88*day),c,trans);
      }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
}

export function reefMaterial(sea, kind, diver, atlas=null) {
  const swimmer=kind>=3 && kind<=8;
  // The rock variant shares terrain noise. Its only other texture is
  // the projected sunlight; animal, coral and particle batches don't pay.
  const mineral=kind===0 || kind===11 || kind===14;
  const garden=!atlas && [1,2,12,15,16,17].includes(kind);
  const ribbon=kind===17,leaf=garden && (kind===1 || kind===12 || ribbon);
  const varying=kind===14?'varying vec2 habit;':garden?'varying vec3 tissueP;':'';
  return new THREE.ShaderMaterial({
    uniforms:{...marine,...(mineral?{uCarveEye:{value:new THREE.Vector3()}}:{}),...(garden?{uBreeze:GU.uWind}:{}),...(mineral?{uGNoise:{value:groundNoise()}}:{}),...(atlas?{ink:{value:atlas}}:{}),sea:{value:sea},style:{value:kind},diver, clock:GU.uTime,day:GU.uDay, immersed:GU.uUnder, waterColor:GU.uUnderCol},
    side:THREE.DoubleSide, transparent:kind===9, depthWrite:kind!==9,
    forceSinglePass:true,
    vertexShader:/* glsl */`
      uniform float clock;
      ${kind===0||kind===11?bedForm+'uniform vec3 uCarveEye; varying vec3 vRockRest;':''}
      ${varying}
      ${garden?meadowFlow+'uniform vec4 uBreeze; uniform float sea;':''}
      ${ribbon?'attribute vec3 aRibbon;':''}
      uniform vec3 diver;
      uniform int style;
      attribute vec3 color;
      ${atlas?'attribute vec2 uv1; attribute vec2 response; varying vec2 inkUV; varying float surfaceGloss;':'attribute vec2 shape;'}
      varying vec3 pigment, P, N;
      varying float glow;
      varying vec2 uvR;
      void main(){
        mat4 m=modelMatrix;
        vec3 rhythm=vec3(0.,1.,1.);
        #ifdef USE_INSTANCING
          m*=instanceMatrix;
          rhythm=instanceColor;
        #endif
        vec3 p=position;
        float a=clock*rhythm.y+rhythm.x;
        ${atlas?strokes:`
        float w=shape.x;
        vec3 bentNormal=normal;
        float toucher=1.-smoothstep(.45,2.35,distance(m[3].xyz,diver));
        ${garden?(ribbon?'tissueP=aRibbon;':'tissueP=position*vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));')+bend:''}
        ${kind===14?'habit=vec2(w,smoothstep(.7,5.5,rhythm.x));':''}
        if(style==3 || style==8){
          float tail=smoothstep(-.12,.59,-p.z);
          p.x+=style==8 ? .069*sin(a+p.z*10.)*(.59+tail) : (.017+.14*tail)*sin(a+p.z*4.8);
          p.y+=.053*w*cos(1.27*a);
        } else if(style==4){
          p.y+=w*.264*sin(a+abs(p.x)*2.67+p.z*1.42);
          p.x+=.083*smoothstep(.21,1.17,-p.z)*cos(a*.6+p.z*2.);
        } else if(style==5){
          float bell=sin(a+.9*w);
          p.xz*=1.+w*bell*.24;
          p.y+=.09*bell*(1.-w);
          p.x+=max(0.,-p.y)*.19*cos(a+p.y*5.+p.z*6.);
        } else if(style==6){
          float walk=a+sign(p.x)*1.5+floor(p.z*4.)*3.14;
          p.y+=w*.093*(1.+sin(walk)); p.z+=w*.13*cos(walk);
        } else if(style==7){
          p.xz*=1.+w*.27*sin(a+p.y*6.);
          p.z+=p.y<0.?w*.07*sin(a+p.y*5.):w*.12*sin(a);
        }
        pigment=color*rhythm.z;
        if(style==13){
          // Separate colonies range from salmon to raspberry, retaining
          // the ivory growth margins. Stony corals don't pulse or sway.
          float pink=smoothstep(3.24,5.1,rhythm.x);
          float tissue=smoothstep(.09,.48,color.r-color.b);
          pigment=mix(pigment,pigment.rbg*vec3(.93,.91,.96),pink*tissue);
        }
        if(style==0 || style>=11 || style==1 || style==2){
          // Rocks, ledges and plates are squeezed vertically at placement.
          bentNormal/=max(vec3(.00001),vec3(dot(m[0].xyz,m[0].xyz),
            dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz)));
        }
        glow=shape.y*${mineral?'1.':garden?'(.64+.13*sin(.83*a+p.y*2.)+.41*toucher)':'(.82+.25*sin(a*1.42+p.y*3.)+toucher*.61)'};
        ${swimmer?'glow*=smoothstep(.24,.35,shape.y);':''}
        `}
        P=(m*vec4(p,1.)).xyz;
        N=normalize(mat3(m)*bentNormal);
        ${kind===0||kind===11?`
        vRockRest=P-cameraPosition;
        float width=min(length(m[0].xyz),min(length(m[1].xyz),length(m[2].xyz)));
        P+=N*(wallOffset(P,uCarveEye,width)*${kind===11?'.37':'1.'});`:''}
        uvR=position.xz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:swimmer?swimmerFragment(atlas):/* glsl */`
      uniform float clock, day, sea, immersed;
      ${kind===0||kind===11?'varying vec3 vRockRest;':''}
      ${varying}
      uniform vec3 waterColor;
      uniform int style;
      varying vec3 pigment, P, N;
      varying float glow;
      varying vec2 uvR;
      ${caustics}
      ${kind===13 || garden?microRelief:''}
      ${ribbon?ribbonRelief:leaf?bladeRelief:''}
      ${mineral?`
      #define GD_NTEX
      uniform sampler2D uGNoise;
      ${geology}`:''}
      void main(){
        float depth=sea-P.y;
        if(depth<.14)discard;
        vec3 v=cameraPosition-P;
        float d=length(v);
        vec3 eye=v/max(.001,d);
        vec3 n=normalize(N);
        if(dot(n,eye)<0.)n=-n;
        float exposure=openWater(P);
        ${mineral?`
        float heat=style==11?1.:caldera(P,depth);
        Bed rock=outcrop(${kind===14?'P':'cameraPosition+vRockRest'},n,depth,length(fwidth(${kind===14?'P':'vRockRest'})),heat,exposure*(1.-smoothstep(13.,48.,depth)),clock);
        n=bedNormal(n,rock.slope${kind===14?'*(1.-habit.x)':''});
        `:''}
        ${kind===13||garden?`
        vec2 bumps=${leaf?'blade(tissueP)':`calyx(${garden?'tissueP':'P'},smoothstep(.054,.19,pigment.g-pigment.b),${kind===13?'true':'false'})`};
        n=reliefNormal(n,P,bumps.x*${kind===13?'1.':kind===16||leaf?'.84':'.29'});
        `:''}
        if(dot(n,eye)<0.)n=normalize(n+(.015-dot(n,eye))*eye);
        float edge=clamp(1.-dot(eye,n),0.,1.), sun=uWetSun.w*exposure*exp(-depth*.058);
        float sky=.17+.83*max(0.,dot(n,uWetSun.xyz));
        float lampLight=headlamp(P);
        float beam=(1.-smoothstep(2.,11.,d))*(.35+.65*day)*
          mix(1.,.11*uLamp, smoothstep(37.,105.,depth));
        float bounce=mix(1.,.17,smoothstep(56.,246.,depth))*(.48+.52*exposure);
        float lace=d>22. ? 0. : reefSun(P)*(1.-smoothstep(8.,22.,d));
        vec3 paint=pigment;
        ${mineral?`
        // Keep contact shadows, exposed ledge lips and glassy growth
        // tips from the vertex pigments; carry the joints through them.
        vec3 deposit=rock.colour*(.51+1.58*sqrt(max(paint,vec3(0.))));
        paint=mix(deposit,paint,${kind===14?'habit.x':'smoothstep(.08,.71,glow)'});
        if(style==11)paint=mix(paint,pigment,.24);
        `:''}
        ${kind===13||garden?'paint*=bumps.y;':''}
        float deep=smoothstep(14.,51.,depth);
        float up=.49+.49*n.y;
        vec3 scatter=mix(vec3(.27,.69,1.),vec3(.34,1.,.72),uProvince.x);
        vec3 ambient=mix(vec3(.087,.071,.043),scatter*.39,up)*(.17+.83*day);
        ambient*=mix(.23,1.,exposure);
        ambient=mix(ambient,vec3(.013,.028,.076)*(.43+up)+
          vec3(.12,.022,.005)*uProvince.w*(1.-up),deep);
        ambient*=bounce;
        ambient+=lampScatter(P,n)*smoothstep(48.,140.,depth);
        vec3 daylight=mix(vec3(1.,.98,.83),scatter,smoothstep(2.,27.,depth));
        vec3 direct=daylight*sun*sky*max(.12,1.54+1.59*lace);
        // A broad overhead source, a soft low bounce and a warm, offset
        // diver light reveal opposing faces instead of washing them flat.
        vec3 incident=normalize(uLampOrigin-P+.00001);
        float face=max(0.,dot(n,incident));
        float lampGlint=max(0.,dot(n,normalize(incident+eye+.00001)));
        float grazing=pow(edge,3.);
        vec3 lampTone=vec3(1.,.91,.79)*lampLight;
        vec3 emission=colonyLight(P,n);
        vec3 c=paint*(ambient+direct+lampTone*(.14+1.18*face)+.31*beam*(.16+.84*day)+
          emission*1.85);
        c+=emission*(.045+.13*grazing);
        // The same light reaches every surface but its reflected lobe
        // depends on the finish. Resolve the highlight before emission.
        float highlight=max(0.,dot(n,normalize(uWetSun.xyz+eye+.00001)));
        ${mineral?`
          float gloss=rock.polish;
          float exponent=16.+49.*gloss;
          float flash=pow(highlight,exponent);
          c+=(.029+.27*gloss+.17*grazing)*(lampTone*pow(lampGlint,exponent)*face+daylight*flash*sun*sky);
          // Local emission at the seams remains independent of the sun.
          c+=incandescence(rock.ember)*(style==11?.14:.51);
          c+=paint*(vec3(.06,.16,.24)*(.21+up)*bounce+vec3(.38,.073,.012)*heat*(1.-up));
        `:`
          c+=(.071+.21*grazing)*(lampTone*.64*pow(lampGlint,24.)+daylight*pow(highlight,29.)*sun);
        `}
        c+=paint*glow*(1.61-.82*sun);
        c+=vec3(.019,.092,.13)*grazing*(.12+sun+.75*lampLight+glow);
        ${kind===14?'{'+quartz+'}':garden?tissue:''}
        float alpha=1.;
        if(style==9) {
          alpha=(1.-smoothstep(.14,1.,length(uvR)))*.57;
          c=vec3(.003,.022,.04);
        }
        if(immersed>.5){
          c*=exp(-mix(vec3(.076,.024,.009),vec3(.027,.024,.016),deep)*max(d-2.,0.));
          float fog=smoothstep(1.,mix(32.,52.,day),d);
          c=mix(c,waterColor,fog);
          if(style==9)alpha*=1.-fog;
        } else {
          vec3 trans=exp(-vec3(.20,.046,.023)*depth*(1.+1./max(.18,eye.y)));
          c=mix(vec3(.002,.07,.085)*(.12+.88*day),c,trans);
        }
        gl_FragColor=vec4(c,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
