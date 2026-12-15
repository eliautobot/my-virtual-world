// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { GU } from './scene.js';
import { caustics, marine } from './reef-light.js';

// One program across all batches. Instance colour carries rhythm, rate and tint.
import { strokes, pearlescence } from './reef-strokes.js';

export function reefMaterial(sea, kind, diver, atlas=null) {
  return new THREE.ShaderMaterial({
    uniforms:{...marine,...(atlas?{ink:{value:atlas}}:{}),sea:{value:sea},style:{value:kind},diver, clock:GU.uTime,day:GU.uDay, immersed:GU.uUnder, waterColor:GU.uUnderCol},
    side:THREE.DoubleSide, transparent:kind===9 || kind===10, depthWrite:kind!==9 && kind!==10,
    forceSinglePass:true,
    vertexShader:/* glsl */`
      uniform float clock;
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
        float sway=sin(1.3*clock+rhythm.x+position.y*2.);
        float toucher=1.-smoothstep(.45,2.35,distance(m[3].xyz,diver));
        if(style==12){
          p.x+=w*(1.34*sway+.61*cos(.4*a));
          p.z+=w*.85*sin(.76*clock+rhythm.x+p.y*4.);
        } else if(style==1){ // rooted blades
          p.x+=w*(.093*sway+.054*cos(.47*clock+rhythm.x));
          p.z+=w*.051*sin(1.2*a+position.x*5.);
        } else if(style==2){ // anemone retracts as a diver brushes past
          p.x+=w*.095*sin(1.73*a+p.z*3.);
          p.z+=w*.081*sin(2.*a+p.x*6.);
          p.y*=1.-.61*toucher*w;
        } else if(style==3 || style==8){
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
        vec3 bentNormal=normal;
        pigment=color*rhythm.z;
        glow=shape.y*(.82+.25*sin(a*1.42+p.y*3.)+toucher*.61);
        `}
        P=(m*vec4(p,1.)).xyz;
        N=normalize(mat3(m)*bentNormal);
        uvR=position.xz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:/* glsl */`
      uniform float clock, day, sea, immersed;
      uniform vec3 waterColor;
      ${atlas?'uniform sampler2D ink; varying vec2 inkUV; varying float surfaceGloss;':''}
      uniform int style;
      varying vec3 pigment, P, N;
      varying float glow;
      varying vec2 uvR;
      ${caustics}
      void main(){
        float depth=sea-P.y;
        if(depth<.14)discard;
        vec3 v=cameraPosition-P;
        float d=length(v);
        vec3 eye=v/max(.001,d);
        vec3 n=normalize(N);
        if(dot(n,eye)<0.)n=-n;
        float edge=1.-max(0.,dot(eye,n)), sun=uWetSun.w*openWater(P)*exp(-depth*.053);
        float sky=.26+.74*max(0.,dot(n,uWetSun.xyz));
        float beam=1.-smoothstep(2.,11.,d);
        float lace=d>22. ? 0. : reefSun(surfacePoint(P,depth),clock)*(1.-smoothstep(8.,22.,d));
        vec3 paint=pigment${atlas?'*texture2D(ink,inkUV).rgb':''};
        vec3 c=paint*(.067+.15*day+sky*sun*(1.18+1.32*lace)+(.17+sky*.36)*beam);
        if(style==0 || style==11) {
          float cracks=sin(13.*P.y+1.8*sin(P.x*2.7)+2.3*cos(P.z*1.7));
          c*=.87+.11*cracks+.12*cos(P.x*19.+P.y*21.)*sin(P.z*29.+P.x*17.);
        }
        float deep=smoothstep(15.,53.,depth);
        if(deep>0.) {
          float lamp=headlamp(P);
          c=mix(c,c*vec3(.18,.27,.48)+paint*lamp*(.28+.63*sky),deep);
          if(style==0 || style==11) {
            // Folded, mineral-streaked walls catch the diver's light. A tiny
            // amount of reflected glow makes the far opening legible.
            float veins=sin(.83*P.x+.9*P.z+2.2*P.y+1.46*sin(.78*P.z+P.y));
            float ridge=sin(3.05*P.y+P.x+3.6*sin(.43*P.x+P.z));
            float frost=smoothstep(.8,1.,veins)*smoothstep(.21,.89,ridge);
            float heat=smoothstep(72.,94.,depth)*smoothstep(-.3,.44,cos(P.x*.031+P.z*.03));
            vec3 bounce=mix(vec3(.08,.38,.51),vec3(.52,.109,.055),heat);
            c+=deep*bounce*(.08+.10*sky+.058*veins+.026*ridge+.12*frost)*
              (.33+lamp+.27*edge);
            c+=pigment*lamp*(.74+.24*ridge);
            if(style==11)c+=pigment*vec3(.23,.105,.046);
          }
        }
        c+=paint*glow*(1.5-.72*sun);
        c+=vec3(.02,.12,.15)*edge*edge*(.25+sun+glow);
        float alpha=1.;
        ${atlas?pearlescence:`
        // The water underside is drawn in the transparent pass. Write a
        // continuous bell into depth first and simulate its translucent rim.
        if(style==5) {
          float flutes=.5+.5*cos(12.*atan(uvR.y,uvR.x+.00001));
          c=mix(c,waterColor,.19*(1.-edge))+.21*vec3(.21,.73,1.)*(flutes+edge*edge);
        }
        `}
        if(style==9) {
          alpha=(1.-smoothstep(.14,1.,length(uvR)))*.57;
          c=vec3(.003,.022,.04);
        }
        if(style==10) {
          c=vec3(.23,.88,1.)*(.18+edge*edge*2.+1.64*pow(max(0.,n.y),8.));
          alpha=.2+.61*edge;
        }
        if(immersed>.5){
          c*=exp(-mix(vec3(.076,.024,.009),vec3(.027,.024,.016),deep)*max(d-2.,0.));
          float fog=smoothstep(1.,mix(32.,52.,day),d);
          c=mix(c,waterColor,fog);
          if(style==9 || style==10)alpha*=1.-fog;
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
