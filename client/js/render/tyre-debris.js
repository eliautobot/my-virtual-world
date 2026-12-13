// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Dust and tumbling plant/soil fragments share one fixed buffer and draw call.
// Water uses the same foam, wave impulses and ballistic spray as the boats.
import * as THREE from 'three';
import { GU } from './scene.js';
import { spray } from './spray.js';
import { waterMarks } from './water-marks.js';

const colors = {
  grass: 0x91a849,
  crop: 0xd4ae57,
  brush: 0x6f9238,
  mud: 0x60422d,
  dirt: 0x936038,
  sand: 0xddb574,
  snow: 0xe6f1fa,
  ice: 0xbcd5e5,
};
const dust = {
  grass: 0xb29161,
  crop: 0xc6a265,
  brush: 0x9d8752,
  mud: 0x795137,
  dirt: 0xbc895e,
  sand: 0xe5c88b,
  snow: 0xe4effb,
  ice: 0xd2e2ef,
};
const tint = new THREE.Color();
const rand = Math.random;
export class Debris {
  constructor(stage) {
    this.stage = stage;
    this.n = stage.q?.name === 'low' ? 192 : 600;
    this.next = 0;
    this.total = 0;
    this.splashes = 0;
    this.until = 0;
  }
  build() {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    const attr = (name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = attr('iBirth');
    this.vel = attr('iMotion');
    this.col = attr('iTint');
    this.pos.array.fill(-100);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uWind: GU.uWind, uNight: GU.uNight },
      vertexShader: `
       attribute vec4 iBirth,iMotion,iTint; uniform float uTime,uNight;uniform vec4 uWind;
       varying vec2 vUv;varying vec4 vTint; varying float vPuff,vSeed;
       void main(){
         float dt=max(0.0,uTime-iBirth.w),t=dt/iMotion.w;
         if(t>=1.0){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
         float puff=step(0.0,iTint.w),seed=fract(iBirth.w*108.63+iBirth.x*3.12+iMotion.z*7.2);
         vec3 pt=iBirth.xyz+iMotion.xyz*dt*(1.0-puff*t*.42);
         pt.y-=4.905*dt*dt*(1.0-puff);
         pt.xz+=puff*uWind.xz*dt*dt*.15;
         vec4 eye=modelViewMatrix*vec4(pt,1.0);
         float size=abs(iTint.w)*mix(1.0,.34+2.35*t,puff);
         vec2 q=position.xy*size;
         q.y*=mix(.27+.54*seed,.74,puff);
         float a=seed*6.283+dt*(seed-.5)*mix(26.0,1.0,puff);
         eye.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
         vUv=position.xy; vSeed=seed;vPuff=puff;
         vTint=vec4(iTint.rgb*(1.16-.92*uNight),mix(.93,.37,puff)*(1.0-t*t)*smoothstep(-.02,.08,t));
         gl_Position=projectionMatrix*eye;
       }`,
      fragmentShader: `
       varying vec2 vUv; varying vec4 vTint;varying float vPuff,vSeed;
       void main(){
         float r=dot(vUv,vUv);
         if(r>1.0)discard;
         float flake=1.0-smoothstep(.55,.92,r+abs(vUv.y+vUv.x*.18)*.35);
         float noise=.78+.23*sin(vUv.x*9.0+vSeed*21.0)*sin(vUv.y*7.0+vSeed*15.0);
         float cloud=pow(1.0-r,2.0)*noise;
         gl_FragColor=vec4(vTint.rgb*(.74+noise*.3),vTint.a*mix(flake,cloud,vPuff));
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'tire-soil-and-chaff';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.stage.scene.add(this.mesh);
  }
  spit(p, fx, fz, side, k, s, now, puff) {
    if (!this.mesh) this.build();
    const i = this.next;
    this.next = (i + 1) % this.n;
    const back = (puff ? 0.35 : 0.65) + rand() * (0.8 + 2 * k),
      out = side * (0.24 + rand() * (0.6 + 1.55 * k));
    const up = puff ? 0.3 + rand() * 0.75 : 1 + rand() * (1.15 + 3 * k);
    const life = puff ? 0.58 + 0.72 * rand() : up / 4.905 + 0.015;
    const size = puff ? (0.26 + 0.45 * k) * (0.6 + 0.5 * rand()) : 0.018 + (0.02 + 0.044 * k) * rand();
    tint.set((puff ? dust : colors)[s]).multiplyScalar(0.62 + rand() * 0.64);
    this.pos.setXYZW(i, p.x + rand() * 0.14 - 0.07, p.y + 0.1, p.z + rand() * 0.14 - 0.07, now);
    this.vel.setXYZW(i, -fx * back - fz * out, up, -fz * back + fx * out, life);
    this.col.setXYZW(i, tint.r, tint.g, tint.b, puff ? size : -size);
    this.until = Math.max(this.until, now + life);
    this.changed = true;
    this.total++;
  }
  splash(p, s, fx, fz, side, k, entry, ripple) {
    if (!this.spray) {
      this.marks = waterMarks(this.stage);
      this.spray = spray(this.stage, this.marks);
    }
    const y = s.level,
      depth = Math.min(1, s.depth * 5),
      strength = (0.32 + 0.68 * depth) * k;
    const power = 0.17 + strength * (entry ? 1.35 : 1);
    // A fine fan streaming away from each contact. Limit the share of
    // the common spray pool, particularly on mobile and at a crawl.
    const n = (entry ? 14 : 2) + Math.round((this.n < 300 ? 4 : 9) * Math.sqrt(strength));
    for (let i = 0; i < n; i++) {
      const out = side * (0.6 + rand() * 4.1) * power;
      const rear = (rand() - 0.11) * 4.7 * power;
      this.spray.drop(
        p.x - fz * side * 0.12,
        y + 0.045,
        p.z + fx * side * 0.12,
        -fx * rear - fz * out,
        (0.84 + rand() * 5.8) * power,
        -fz * rear + fx * out,
        0.009 + rand() ** 2 * 0.034,
        1.3,
        y,
        { alpha: 0.46 + rand() * 0.38 }
      );
    }
    if (entry) this.spray.crown(p.x, y, p.z, 0.18 + 0.26 * power, 0.45 * power, 0.39, 0.78);
    this.spray.mist(
      p.x,
      y + 0.045,
      p.z,
      -fx * 0.65 - fz * side * power,
      0.65 * power,
      -fz * 0.65 + fx * side * power,
      0.2 + 0.34 * power,
      0.38 + 0.19 * power,
      0.34 + 0.26 * power
    );
    if (entry || ripple)
      this.marks.splash(p.x, y, p.z, {
        r: 0.55 + 1.05 * power,
        life: 1.05,
        amp: 0.012 + 0.024 * power,
        lam: 0.24,
        foam: 0.19,
        pfoam: 0.49,
        pr: 0.24 + 0.24 * power,
        aer: 0.2,
        plife: 1.35,
      });
    this.splashes++;
  }
  update(now) {
    if (!this.mesh) return;
    this.mesh.visible = now < this.until;
    if (this.changed) {
      this.pos.needsUpdate = this.vel.needsUpdate = this.col.needsUpdate = true;
      this.changed = false;
    }
    this.mesh.material.uniforms.uTime.value = now;
  }
}
