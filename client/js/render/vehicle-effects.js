// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bounded vehicle effects: night lenses and service signs, instanced road-light pools,
// lens haloes, distance/radius wheel rotation and one shared close projector.
import * as THREE from 'three';

const HEX = {
  sedan: [0xd8ddd6, 0x85252b], car: [0xd8ddd6, 0x85252b],
  taxi: [0xc3ced0, 0x902c31], suv: [0xc8d4d5, 0x8b3034],
  van: [0xc9d2d1, 0x8e3036], bus: [0xd0dcd9, 0xa1393e],
};
const palettes = Object.fromEntries(Object.entries(HEX).map(([k, values]) => [k, values.map(h => new THREE.Color(h))]));
const localWheel = new THREE.Matrix4(), wheelRoll = new THREE.Matrix4();

export function tagVehicleLenses(geometry, sourceType, sourceName) {
  const data = new Float32Array(geometry.attributes.position.count), counts = { front: 0, rear: 0 };
  const c = geometry.attributes.color, p = geometry.attributes.position, colors = palettes[sourceType];
  if (/Details$/.test(sourceName) && colors) for (let i = 0; i < p.count; i++) {
    // Dedicated service lettering, not a headlight or a halo source.
    if (geometry.attributes.aJoint?.getX(i) === 14) { data[i] = 3; continue; }
    for (let mode = 0; mode < 2; mode++) {
      const target = colors[mode];
      if ((mode === 0 ? p.getZ(i) > 0 : p.getZ(i) < 0) && Math.abs(c.getX(i) - target.r) < 1e-5 && Math.abs(c.getY(i) - target.g) < 1e-5 && Math.abs(c.getZ(i) - target.b) < 1e-5) {
        data[i] = mode + 1; counts[mode === 0 ? 'front' : 'rear']++; break;
      }
    }
  }
  geometry.setAttribute('aVehicleLamp', new THREE.BufferAttribute(data, 1)); return counts;
}

export function makeVehicleLampMaterial(template, night) {
  const material = template.clone(), previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uVehicleNight = night;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVehicleLamp; flat varying float vVehicleLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVehicleLamp = aVehicleLamp;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uVehicleNight; flat varying float vVehicleLamp;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
// A touch of reflected light on unlit trim at night (including the instrument surround).
if (vVehicleLamp < 0.5) totalEmissiveRadiance += diffuseColor.rgb * vec3(.112,.147,.18) * uVehicleNight;
if (vVehicleLamp > 2.5) totalEmissiveRadiance += diffuseColor.rgb * 1.36 * uVehicleNight;
else if (vVehicleLamp > 0.5) {
  vec3 lampColor = vVehicleLamp < 1.5 ? vec3(1.0, 0.92, 0.78) : vec3(1.0, 0.002, 0.001);
  totalEmissiveRadiance += lampColor * (vVehicleLamp < 1.5 ? 2.4 : 0.8) * uVehicleNight;
}`);
  };
  material.customProgramCacheKey = () => `mvw-vehicle-lenses-${template.type}-v1`;
  return material;
}

export function wheelSpinAngle(distance, radius) {
  if (!Number.isFinite(distance) || !Number.isFinite(radius) || radius <= 0) throw new RangeError('Invalid wheel distance/radius');
  const angle = (distance / radius) % (Math.PI * 2);
  return Math.abs(Math.abs(angle) - Math.PI * 2) < 1e-12 ? 0 : angle;
}
export function composeVehicleWheelMatrix(carPose, centre, angle, out, steering = 0, height = null) {
  localWheel.makeRotationY(steering).multiply(wheelRoll.makeRotationX(angle));
  localWheel.setPosition(centre[0], height ?? centre[1], centre[2]);
  return out.multiplyMatrices(carPose, localWheel);
}

export function createVehicleBeamGeometry(frontLamps, length, rearLamps = null) {
  const positions = [], uv = [], indices = [];
  for (const [x, , z] of frontLamps) {
    const i = positions.length / 3, near = 0.10, far = 1.35, start = z + 0.015, end = start + length;
    positions.push(x - near, 0.018, start, x + near, 0.018, start, x + far, 0.018, end, x - far, 0.018, end);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1); indices.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  // The bus uses two ground quads. For cars, a second
  // pair of UV bands carries the four lens glows in the same draw as the spill.
  if (rearLamps) for (const [lampSet,dir] of [[frontLamps,1],[rearLamps,-1]]) {
    for (const [x,y,z] of lampSet) {
      const i = positions.length / 3, v = dir > 0 ? 2 : 4;
      for (const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
        positions.push(x+(a-.5)*1.17, y+(b-.5)*.76, z+dir*.063);
        uv.push(a,b+v);
      }
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(indices); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
export function makeVehicleBeamMaterial(night) {
  return new THREE.ShaderMaterial({
    uniforms: { uVehicleNight: night }, transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: `varying vec2 vBeamUv; varying float facing;
void main() { vBeamUv = uv; vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
p = instanceMatrix * p;
facing = dot(normalize(cameraPosition - p.xyz), normalize(instanceMatrix[2].xyz));
#else
facing = 1.0;
#endif
gl_Position = projectionMatrix * modelViewMatrix * p; }`,
    fragmentShader: `uniform float uVehicleNight; varying vec2 vBeamUv; varying float facing;
void main() {
  if (vBeamUv.y > 1.5) {
    bool red = vBeamUv.y > 3.5;
    vec2 p = vBeamUv - vec2(.5,red?4.5:2.5);
    float r = dot(p,p);
    float halo = exp(-23.*r)*.27+exp(-145.*r)*.75+.18*exp(-960.*p.y*p.y-15.*p.x*p.x);
    float aim = smoothstep(.1,.96,red?-facing:facing);
    gl_FragColor=vec4(red?vec3(1.,.018,.002):vec3(.94,.97,1.),halo*aim*uVehicleNight*(red?.53:.94));
  } else {
    float x = vBeamUv.x - 0.5;
    float edge = exp(-16.*x*x)*(1.-smoothstep(.32,.5,abs(x)));
    float reach = pow(max(0.0, 1.0 - clamp(vBeamUv.y, 0.0, 1.0)), 1.35) * smoothstep(0.0, 0.28, vBeamUv.y);
    gl_FragColor = vec4(.96,.94,.86,edge * reach * uVehicleNight * .135);
  }
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
}

// One shared dipped beam for the whole view, never one light per traffic car.
// The driver's vehicle wins even when its nose is outside the frustum. No shadow
// maps or per-frame light creation, and a stable shader light count at dusk.
function dippedProfile() {
  // Shape the shared spotlight optically, on the surfaces it hits. Two soft
  // lobes, a broad kerb-side shoulder and a feathered cut-off above the road.
  const size = 64, texels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size - .5, v = (y + .5) / size - .5;
    const low = 1 / (1 + Math.exp(45 * (v - .10 - .035*u)));
    const core = Math.exp(-36 * (Math.abs(u)-.108)**2 - 17 * (v + .036)**2);
    const value = Math.round(255 * low * (.31 + .69 * core)), i = 4 * (y * size + x);
    texels[i] = texels[i+1] = texels[i+2] = value; texels[i+3] = 255;
  }
  const texture = new THREE.DataTexture(texels, size, size);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
export class Headlight {
  constructor(scene) {
    this.light = new THREE.SpotLight(0xfff8ee, 0, 30, .48, .82, 1.55);
    this.light.map = dippedProfile();
    this.light.name = 'Road projector';
    scene.add(this.light, this.light.target);
  }
  begin(night, eye) {
    this.eye = eye; this.night = night; this.best = 32;
    this.light.intensity = 0;
  }
  offer(asset, pose, own = false) {
    if (!asset.motion || this.night < .01 || this.best < 0) return;
    const p = pose.elements;
    const d = own ? -1 : Math.hypot(this.eye.x-p[12], this.eye.y-p[13], this.eye.z-p[14]);
    if (d >= this.best) return;
    this.best = d;
    const [,h,z] = asset.lamps.front[0];
    this.light.intensity = 132 * this.night * Math.min(1, (32-d)/12);
    this.light.position.set(0,h+.02,z+.18).applyMatrix4(pose);
    this.light.target.position.set(0,h-.85,z+11).applyMatrix4(pose);
  }
}
