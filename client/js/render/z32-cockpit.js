// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One optional, car-local Blender cockpit for the player or nearest coupe.
// The vehicle remains usable with the normal instanced LOD during loading.
import * as T from 'three';
import { cruiseRev } from '../player/powertrain.js';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';

// Match the US 160 mph face in the Blender master. Physics supplies signed
// forward metres/second, including in reverse; the gauge reads magnitude.
export const Z32_DIAL_ARC = (256 * Math.PI) / 180;
export const z32Mph = (v) => Math.abs(v) / 0.44704;
export function z32SpeedAngle(v) {
  return Z32_DIAL_ARC * Math.min(1, z32Mph(v) / 160);
}

export function installCabinMask(asset, spans) {
  const g = asset.parts[1].geometry;
  const flag = new Uint8Array(g.attributes.position.count);
  for (const [start, end] of spans) flag.fill(1, start, end);
  g.setAttribute('aCabin', new T.BufferAttribute(flag, 1));
  const bind = asset.motion.bind;
  asset.motion.bind = (mesh) => {
    bind(mesh);
    if (!mesh.geometry.hasAttribute('aCabin')) return;
    for (const material of [mesh.material, mesh.customDepthMaterial]) {
      const compile = material.onBeforeCompile,
        key = material.customProgramCacheKey();
      material.customProgramCacheKey = () => key + '-z-cabin-1';
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        // Z32 does not use the paint-style channel. Ordinary motion.write
        // resets it (0..2) on every new row, including after car reordering.
        shader.vertexShader =
          'attribute float aCabin;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nif (iTrim.y > 3.5 && aCabin > .5) gl_Position = vec4(0.,0.,2.,1.);'
          );
      };
    }
  };
}

// Z32D v2: padded metadata, 12-byte corner records, signed index deltas.
// The Blender exporter writes physical material and joint IDs, not pictures.
export function decodeZ32Cabin(bytes) {
  const buf = unzlibSync(bytes);
  const read = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (read.getUint32(0) !== 0x5a333244) throw Error('Invalid Z32 cockpit');
  const start = 8 + read.getUint32(4, true);
  const {
    revision,
    originZ,
    vertices: n,
    indices: k,
    palette,
    groups,
  } = JSON.parse(new TextDecoder().decode(buf.subarray(8, start)));
  if (revision !== 2 || !Number.isFinite(originZ) || n < 1 || k % 3 || start + 12 * n + 4 * k !== buf.length)
    throw Error('Wrong Z32 cockpit format');
  const geometry = new T.BufferGeometry();
  const positions = new Float32Array(n * 3),
    normals = new Int8Array(n * 3),
    colors = new Float32Array(n * 3),
    properties = new Uint8Array(n * 4),
    index = new Uint32Array(k);
  const albedo = palette.map(([, hex]) => new T.Color(hex));
  let off = start;
  for (let i = 0; i < n; i++, off += 12) {
    const m = buf[off + 9];
    for (let j = 0; j < 3; j++) {
      positions[3 * i + j] = read.getInt16(off + j * 2, true) / 20000 + (j === 2 ? originZ : 0);
      normals[3 * i + j] = read.getInt8(off + 6 + j);
    }
    albedo[m].toArray(colors, 3 * i);
    properties[4 * i] = buf[off + 10];
    properties[4 * i + 1] = Math.round(255 * palette[m][2]);
    properties[4 * i + 2] = Math.round(255 * palette[m][3]);
    properties[4 * i + 3] = buf[off + 11];
  }
  for (let i = 0, last = 0; i < k; i++, off += 4) {
    last += read.getInt32(off, true);
    if (last < 0 || last >= n) throw Error('Invalid Z32 cockpit index');
    index[i] = last;
  }
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('aFinish', new T.BufferAttribute(properties, 4));
  geometry.userData.components = groups;
  geometry.computeBoundingSphere();
  return geometry;
}

const vertexShader = `
attribute vec4 aFinish;
uniform vec2 uDoors, uNeedles;
uniform float uTurn;
uniform vec2 uHinge;
uniform vec3 uPivot[3], uAxis[3];
varying vec3 vPos, vNormal, vPaint, vTrim;
mat2 spin(float a){
  float c=cos(a), s=sin(a);
  return mat2(c,s,-s,c);
}
vec3 tilt(vec3 p, float a, vec3 axis){
  float c=cos(a);
  return p*c+cross(axis,p)*sin(a)+axis*dot(axis,p)*(1.-c);
}
void main(){
  vec3 p=position,n=normal;
  int j=int(aFinish.x);
  if(j==1||j==2){
    float s=j==1?1.:-1.;
    vec2 h=vec2(s*uHinge.x,uHinge.y);
    mat2 r=spin(1.18*s*(j==1?uDoors.x:uDoors.y));
    p.xz=h+r*(p.xz-h);
    n.xz=r*n.xz;
  }else if(j>=5){
    // The sleeve and the controls turn on the inclined column, not on a
    // vertical screen. The two gauge spindles use their own instrument rake.
    float a=j==5 ? uTurn : (j==6 ? uNeedles.x : uNeedles.y);
    vec3 origin=uPivot[j-5];
    vec3 axis=normalize(uAxis[j-5]);
    p=origin+tilt(p-origin,a,axis);
    n=tilt(n,a,axis);
  }
  vPaint=color;
  vTrim=aFinish.yzw/255.;
  vPos=p;
  vNormal=n;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;

const fragmentShader = `
uniform float uNight;
uniform vec3 uEye;
varying vec3 vPos, vNormal, vPaint, vTrim;
void main(){
  vec3 V=normalize(uEye-vPos), N=normalize(vNormal);
  if(dot(V,N)<0.)N=-N;
  float sheen=vTrim.x, glow=vTrim.y, ao=vTrim.z;
  // Wide windshield light and the smaller highlights from the side glass.
  // View-dependent highlights articulate the vent edges and rocker travel.
  vec3 L=normalize(vec3(-.46,.83,-.42));
  vec3 H=normalize(V+L);
  float diffuse=.52+.57*max(0.,dot(N,L))+.33*max(0.,N.y)+.17*abs(N.x);
  float spec=pow(max(0.,dot(N,H)),mix(12.,53.,sheen));
  vec3 R=reflect(-V,N);
  float fill=pow(max(0.,dot(R,normalize(vec3(.77,.46,-.38)))),15.);
  float rim=pow(1.-abs(dot(N,V)),3.);
  vec3 base=vPaint*diffuse+(vec3(.94,.96,1.)*sheen)*(.165*spec+.128*fill+.072*rim);
  // Car-local mould grain. Filter out subpixel marks as they recede,
  // keeping glass, metals and illuminated lettering smooth.
  vec3 q=vPos*610.;
  float grain=(1.-smoothstep(.55,1.7,length(fwidth(q))))*step(.16,sheen)*step(sheen,.60)*(1.-glow);
  vec3 seed=fract(floor(q)*vec3(.1031,.1030,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  base*=1.+.155*grain*(fract((seed.x+seed.y)*seed.z)-.5);
  base*=ao*mix(vec3(1.),vec3(.26,.30,.40),uNight);
  vec3 light=vPaint*glow*mix(.24,1.15,uNight);
  gl_FragColor=vec4(base+light,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Axis points through the dial towards the nose. Positive rotation is
// clockwise when seen from the driver's seat. The F8 uses a TFT instead.
export function gtSpeedAngle({arc, max, unit}, v) {
  return arc * Math.min(1, Math.abs(v) * (unit === 'mph' ? 1 / .44704 : 3.6) / max);
}
function mounting(gt) {
  const pivot=gt?[gt.hub,gt.speed.origin,gt.rev.origin]:[[.36,.771,.061],[.412,.794,.24],[.308,.794,.24]];
  const axis=gt?[[0,-Math.sin(gt.slope),Math.cos(gt.slope)],gt.speed.axis,gt.rev.axis]:[[0,-.309,.951],[0,-.19,1],[0,-.19,1]];
  return {
    uHinge:{value:new T.Vector2(...(gt?.hinge||[.814,.654]))},
    uPivot:{value:pivot.map(p=>new T.Vector3(...p))},
    uAxis:{value:axis.map(p=>new T.Vector3(...p))},
  };
}

export class Z32Cabin {
  constructor(parent, night, onReady) {
    this.parent = parent;
    this.night = night;
    this.onReady = onReady;
    this.loading = null;
    this.retryAt = 0;
    this.inverse = new T.Matrix4();
  }
  release() {
    this.request?.abort();
    this.loading = this.request = null;
    this.retryAt = 0;
    if (this.mesh) {
      this.mesh.removeFromParent();
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
  }
  load(cockpit) {
    const gt=cockpit?.gt, kind=gt?cockpit.kind:'z32';
    if(kind!==this.kind) {
      this.release();
      this.kind=kind;
    }
    if (this.parent && !this.loading && performance.now() >= this.retryAt) {
      const request=this.request=new AbortController();
      const path=gt?'gt-'+kind+'-v1.bin':'z32-cockpit-v2.bin';
      this.loading = fetch('/assets/vehicles/'+path,{signal:request.signal})
        .then((response) => {
          if (!response.ok) throw Error('Cockpit request failed: ' + response.status);
          return response.arrayBuffer();
        })
        .then((data) => {
          if (!this.parent || this.request!==request) return;
          const geometry = decodeZ32Cabin(new Uint8Array(data));
          const uniforms = {
            ...mounting(gt),
            uNight: this.night,
            uEye: { value: new T.Vector3() },
            uDoors: { value: new T.Vector2() },
            uTurn: { value: 0 },
            uNeedles: { value: new T.Vector2() },
          };
          const mesh = new T.Mesh(
            geometry,
            new T.ShaderMaterial({
              vertexShader,
              fragmentShader,
              uniforms,
              vertexColors: true,
              side: T.DoubleSide,
            })
          );
          mesh.name = (gt?cockpit.name:'300ZX')+' · physical interior';
          mesh.matrixAutoUpdate = false;
          mesh.visible = false;
          mesh.onBeforeRender = (_renderer, _scene, camera) => {
            uniforms.uEye.value
              .setFromMatrixPosition(camera.matrixWorld)
              .applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
          };
          this.parent.add(mesh);
          this.mesh = mesh;
          this.onReady?.();
        })
        .catch((error) => {
          if(this.request!==request||request.signal.aborted)return;
          console.warn('Using traffic cabin for '+kind, error);
          this.loading = null;
          this.retryAt = performance.now() + 30000;
        });
    }
    return this.loading;
  }
  // The inspection stage and salon have their own scene and identity
  // body poses. Never change the road HUD or the shared vehicle there.
  preview(car) {
    if (this.displayed && this.displayed !== car) {
      const trim = this.displayed.detail.geometry.attributes.iTrim;
      trim.setY(0, 0);
      trim.needsUpdate = true;
    }
    this.displayed = car;
    if (this.mesh) this.mesh.visible = false;
    if (!car) return;
    car.group.updateMatrix();
    this.offer(null, car.detail, 0, car.group.matrix, { v: 0 }, 0, car.asset.cockpit);
  }
  dispose() {
    this.preview(null);
    this.begin();
    this.parent = null;
    this.release();
  }
  begin() {
    this.claimed=false;
    if (this.last) this.last.physical = false;
    this.last = null;
    if (this.mesh) this.mesh.visible = false;
  }
  offer(asset, detail, row, pose, car, rpm, cockpit=asset?.cockpit) {
    // A second, nearby car must not cancel the driver's in-flight download.
    if(asset && this.claimed) return;
    if(asset) this.claimed=true;
    this.load(cockpit);
    if(!this.mesh)return;
    const { iOpen, iTrim } = detail.geometry.attributes;
    const mesh = this.mesh,
      u = mesh.material.uniforms;
    mesh.matrix.copy(pose);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.visible = true;
    u.uDoors.value.set(iOpen.getX(row), iOpen.getY(row));
    u.uTurn.value = iTrim.getX(row);
    const speed = Math.abs(car.v || 0);
    const ratio = rpm ?? cruiseRev(cockpit?.kind, speed);
    const gt=cockpit?.gt;
    if(gt) u.uNeedles.value.set(gtSpeedAngle(gt.speed,speed),gt.rev.arc*T.MathUtils.clamp(ratio*gt.rev.unit/gt.rev.max,0,1));
    else u.uNeedles.value.set(z32SpeedAngle(speed), Z32_DIAL_ARC * T.MathUtils.clamp((ratio * 7) / 9, 0, 1));
    iTrim.setY(row, 4);
    iTrim.needsUpdate = true;
    if (asset) {
      this.last = asset.cockpit;
      this.last.physical = true;
    }
  }
}
