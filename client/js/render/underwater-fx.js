// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Under water (2026-10-06: diving, it looked like air): specks drifting in the water round the camera, and the view
// darkening toward its edges, lit from above — while the camera is under the surface (Stage.under). The water's colour
// closing in, the sky going and the surface seen from below are render/scene.js's and render/water.js's.
import * as THREE from 'three';
import { GU } from './scene.js';
import { OceanBubbles } from './ocean-bubbles.js';
import { marine, caustics } from './reef-light.js';

const H=10;   // Half width of the wrapped near field, metres.

export class UnderwaterFX {
  constructor(stage) {
    stage.bubbles = new OceanBubbles(stage,GU.uDay);
    const scene = stage.scene;
    const N=stage.q.name==='high'?1840:stage.q.name==='low'?740:1190;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = (Math.random() * 2 - 1) * H;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // Fine suspended particles and larger, slowly settling aggregates.
    // Evaluate illumination once per mote, not once per covered pixel.
    const m=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{...marine,uDay:GU.uDay,uTime:GU.uTime,span:{value:H},surface:{value:0},scale:{value:440}},
      vertexShader:/* glsl */`
        uniform float uDay,uTime,span,surface,scale;
        uniform vec2 uDiveSurface;
        varying vec4 fleck;
        ${caustics}
        void main(){
          float k=fract(position.x*2.74),seed=fract(position.z*7.81);
          float t=uTime*(.51+.38*seed)+position.y;
          float snow=k*k*k;
          vec3 p=position+vec3(.31*sin(t*.55)+.048*uTime, (.024-.097*k)*uTime+.11*sin(t),
            .41*cos(.36*t)+.04*sin(t*1.3));
          p=mod(p-cameraPosition+span,span*2.)-span+cameraPosition;
          vec4 v=viewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*v;
          float d=length(v.xyz),depth=surface-p.y;
          float size=(.008+.021*snow)*scale/max(.25,-v.z);
          gl_PointSize=clamp(size,1.6,14.);
          float visibility=smoothstep(.29,.91,d)*(1.-smoothstep(4.,span,d))*smoothstep(.02,.24,depth);
          float light=uDay*exp(-.069*max(depth,0.));
          if(uDiveSurface.x>-999.)light*=openWater(p)*max(.12,1.+.68*reefSun(p));
          float shine=light*(.66+.29*sin(t*2.))+headlamp(p)*.67;
          vec3 c=mix(vec3(.38,.84,.96),vec3(1.,.91,.74),seed)*(.05+shine);
          c+=colonyLight(p,vec3(0.,-1.,0.))*.44;
          fleck=vec4(c,visibility*(.17+.44*seed)*min(1.,size*.89));
        }`,
      fragmentShader:/* glsl */`
        varying vec4 fleck;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          gl_FragColor=vec4(fleck.rgb,fleck.a*(1.-smoothstep(.03,1.,dot(p,p))));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.stage=stage;
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 2;
    scene.add(this.points); stage.underOnly.push(this.points);
    const canvas = document.getElementById('gl');
    this.el = Object.assign(document.createElement('div'), { id: 'underwater' });
    if (canvas?.parentNode) canvas.parentNode.insertBefore(this.el, canvas.nextSibling); else document.body.appendChild(this.el);
    this.on = false;
  }
  /** Each frame: the camera's position and whether it is under the water. */
  update(camPos, under) {
    this.points.visible = under;
    if (under) {
      const u=this.points.material.uniforms;
      u.surface.value=camPos.y+this.stage.under.depth;
      u.scale.value=this.stage.renderer.domElement.height*.5*this.stage.camera.projectionMatrix.elements[5];
    }
    const sea = under && this.stage.under?.kind === 'sea';
    if (sea !== this.sea) { this.sea = sea; this.el.classList.toggle('sea', sea); }
    if (under !== this.on) { this.on = under; this.el.classList.toggle('on', under); document.body.classList.toggle('underwater', under); }
  }
}
