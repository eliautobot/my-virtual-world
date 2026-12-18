// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Blender close models. Ordinary traffic and missing/old asset responses always have a complete road model.
import * as T from 'three';
import { unpackStudio } from './studio-unpack.js';
const models = new Set('compact sedan taxi regent apex aero veloce suv pickup ridgeback monarch van bus'.split(' '));
const srgb = Float32Array.from({ length: 256 }, (_, i) => new T.Color(i / 255, 0, 0).convertSRGBToLinear().r);
function assemble(groups) {
  return groups.map(({ idx, p, normal, color, joint, lamp, finish, box, radius }, part) => {
    const g = new T.BufferGeometry();
    g.setIndex(new T.BufferAttribute(idx, 1));
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('normal', new T.BufferAttribute(normal, 3, true));
    g.setAttribute('color', new T.BufferAttribute(color, 3));
    if (part < 3) {
      g.setAttribute('aJoint', new T.BufferAttribute(joint, 1));
      g.setAttribute('aVehicleLamp', new T.BufferAttribute(lamp, 1));
    }
    if (part !== 2) g.setAttribute('aStudio', new T.BufferAttribute(finish, 2));
    g.boundingBox = new T.Box3(new T.Vector3().fromArray(box), new T.Vector3().fromArray(box, 3));
    g.boundingSphere = new T.Sphere(g.boundingBox.getCenter(new T.Vector3()), radius);
    return g;
  });
}
export function decodeStudio(bytes) {
  return assemble(unpackStudio(bytes, srgb));
}

// One lazy worker for all close traffic, workshop and showroom models.
// Never put the road model at risk if module workers cannot start: keep
// the source bytes until receipt and retry locally on worker failure.
let decoder, failed = false, serial = 0;
const pending = new Map();
function offline() {
  failed = true;
  decoder?.terminate(); decoder = null;
  for (const job of pending.values()) { clearTimeout(job.timer); job.resolve(null); }
  pending.clear();
}
async function decodeClose(bytes) {
  if (failed || typeof Worker !== 'function') return decodeStudio(bytes);
  if (!decoder) {
    try {
      decoder = new Worker(new URL('./studio.worker.js', import.meta.url), { type: 'module' });
      decoder.onerror = decoder.onmessageerror = offline;
      decoder.onmessage = ({ data: { id, error, groups } }) => {
        const job = pending.get(id);
        if (!job) return;
        pending.delete(id); clearTimeout(job.timer);
        if (error) job.reject(new Error(error)); else job.resolve(groups);
      };
    } catch {
      offline();
      return decodeStudio(bytes);
    }
  }
  const groups = await new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject, timer: setTimeout(offline, 10000) });
    try { decoder.postMessage({ id, bytes, srgb }); } catch { offline(); }
  });
  return groups ? assemble(groups) : decodeStudio(bytes);
}
// A single tiling, mip-filtered microstructure sample set, generated once per client.
// R,G contain a normal slope pair; B is a wider mottling pattern and A is dry grain.
// Local coordinates travel with the object, even when a door rotates or a steering wheel turns.
let grain;
function microSurface() {
  if (grain) return grain;
  const size = 256,
    data = new Uint8Array(size * size * 4);
  let seed = 21;
  function field(n) {
    const v = Float32Array.from({ length: n * n }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    return (x, y) => {
      const u = (x * n) / size,
        w = (y * n) / size,
        i = Math.floor(u),
        j = Math.floor(w);
      const at = (x, y) => v[(x & (n - 1)) + n * (y & (n - 1))];
      const a = u - i,
        b = w - j;
      return ((1 - a) * at(i, j) + a * at(i + 1, j)) * (1 - b) + ((1 - a) * at(i, j + 1) + a * at(i + 1, j + 1)) * b;
    };
  }
  const pore = field(128),
    medium = field(64),
    soft = field(16),
    fine = field(256);
  const height = (x, y) => 0.53 * pore(x, y) + 0.31 * medium(x, y) + 0.16 * fine(x, y);
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      data[i++] = 128 + (((height(x + 1, y) - height(x - 1, y)) * 126) | 0);
      data[i++] = 128 + (((height(x, y + 1) - height(x, y - 1)) * 126) | 0);
      data[i++] = Math.round(255 * soft(x, y));
      data[i++] = Math.round(255 * fine(x, y));
    }
  grain = new T.DataTexture(data, size, size);
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.magFilter = T.LinearFilter;
  grain.minFilter = T.LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.needsUpdate = true;
  return grain;
}

const optics = `
varying vec4 vFinish;
flat varying float vKind;
uniform sampler2D surfaceGrain;
float rib(float x, float width) {
  float a=fwidth(x);
  return (1.-smoothstep(width*.4,width+a*.65,abs(fract(x+.5)-.5)))*(1.-smoothstep(.25,.64,a));
}
`;
const surface = `
  // Retain a consistent scale on the horizontal and vertical panels. Use the undeformed
  // object normal for texture projection; perturb the final, articulated view normal.
  vec3 q=vFinish.xyz;
  vec3 axes=abs(cross(dFdx(q),dFdy(q)));
  vec2 uv=axes.y>max(axes.x,axes.z) ? q.xz : axes.x>axes.z ? q.zy : q.xy;
  vec3 viewDir=normalize(vViewPosition);
  float occ=clamp(vFinish.w,.095,1.);
  float k=vKind;
  vec4 g=texture2D(surfaceGrain,uv*6.2);
  vec4 mid=texture2D(surfaceGrain,uv*1.23);
  float speck=g.a-.5;
  float cloud=mid.b-.5;
  float hide=(k==3.||k==8.||k==10.||k==11.)?1.:0.;
  float nap=(k==4.||k==9.||k==12.)?1.:0.;
  float soft=hide+nap;
  float gain=1., relief=.042;
  vec2 slope=2.*g.rg-1.;
  float grazing=pow(1.-clamp(dot(viewDir,normal),0.,1.),3.);
  #ifdef STUDIO_PAINT
    float chip=smoothstep(.5,.93,g.a);
    gain=.963+.16*chip+.024*cloud;
    relief=.006;
  #else
    float closeup=1.-smoothstep(.9,3.4,length(vViewPosition));
    roughnessFactor=.58;
    metalnessFactor=0.;
    if(k==1.) {
      // Satin brushed edge and slightly anisotropic machining marks.
      metalnessFactor=.83; roughnessFactor=.258+speck*.085;
      gain=.9+.14*(texture2D(surfaceGrain,uv*vec2(.58,9.)).a-.5);
      relief=.019;
    } else if(k==2.||k==15.) {
      roughnessFactor=k==2.?.145:.189;
      metalnessFactor=.09; relief=.009;
    } else if(hide>0.) {
      roughnessFactor=.455+.09*cloud+.12*speck;
      gain=1.+.22*speck+.079*cloud+.068*(g.b-.5);
      relief=.193;
      if(k==8.) {
        vec2 p=uv*169.; p.x+=.5*mod(floor(p.y),2.);
        vec2 hole=fract(p)-.5;
        float aa=length(fwidth(uv*169.));
        float dotMask=(1.-smoothstep(.085,.176+aa*.32,length(hole)))*(1.-smoothstep(.27,.72,aa));
        gain*=1.-.88*dotMask;
        slope+=6.*hole*dotMask;
      }
      if(k==10.) {
        vec2 cut=vec2(uv.x/.074,uv.y/.101);
        vec2 seam=vec2(cut.x+cut.y,cut.x-cut.y);
        vec2 puff=sin(seam*6.2831853);
        slope+=vec2(-puff.x-puff.y,puff.y-puff.x)*.56;
        gain*=1.04-.08*(cos(seam.x*6.2831853)+cos(seam.y*6.2831853));
        gain*=1.-.57*max(rib(seam.x,.032),rib(seam.y,.032));
      }
    } else if(nap>0.) {
      roughnessFactor=k==9.?.775:.84; relief=.224;
      vec2 thread=vec2(uv.x+uv.y,uv.x-uv.y)*286.;
      gain=1.+.42*speck+.159*cloud+.16*(g.b-.5);
      if(k==4.)gain*=1.-.2*max(rib(thread.x,.215),rib(thread.y,.2));
      if(k==12.)gain*=1.-.82*rib((q.x+q.y*.97+q.z*.94)*164.,.142);
    } else if(k==5.) {
      vec2 cell=vec2(uv.x+uv.y,uv.x-uv.y)*147.;
      float warp=mod(floor(cell.x)+floor(cell.y),2.);
      float twill=fract(mix(cell.x,cell.y,warp));
      float twillFilter=1.-smoothstep(.24,.65,length(fwidth(cell)));
      gain=.82+.91*twillFilter*(warp*.66-.54+.46*sin(3.14159*twill));
      metalnessFactor=.29;roughnessFactor=.262+.095*warp*twillFilter;
      relief=.061;
    } else if(k==6.) {
      vec2 cut=uv*vec2(.87,6.9);
      cut.y+=.022*sin(uv.x*19.+2.*sin(uv.x*5.1))+.016*cloud;
      float figure=texture2D(surfaceGrain,cut).b-.5;
      float line=texture2D(surfaceGrain,cut*vec2(.44,4.71)).b-.5;
      gain=.90+.68*figure+.36*line+.14*cloud;
      roughnessFactor=.32+.092*figure;
      relief=.039;
    } else if(k==7.) {
      roughnessFactor=.35;
    } else {
      roughnessFactor=k==14.?.72:.61;
      gain=.96+.19*speck+.052*cloud;
      relief=k==13.?.14:.075;
    }
    gain=mix(1.,gain,closeup*.83+.17);
  #endif
  // Analytical local tangent frame for seats, trim and paint. No screen-space post effect.
  vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
  vec3 dx=cross(py,normal),dy=cross(normal,px);
  vec2 ux=dFdx(uv),uy=dFdy(uv);
  vec3 U=dx*ux.x+dy*uy.x,W=dx*ux.y+dy*uy.y;
  float d=inversesqrt(max(1.e-18,max(dot(U,U),dot(W,W))));
  normal=normalize(normal+relief*d*(U*slope.x+W*slope.y));
  diffuseColor.rgb*=gain;
`;
const response = `
  // Metallic edges and lacquer pick up bright windows and a darker beltline
  // even in the low-detail renderer or a garage without a filtered sky map.
  vec3 studioRay=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
  float yR=studioRay.y;
  float az=studioRay.x+.41*studioRay.z;
  float windowBand=.22+.076*sin(az*6.)+.06*studioRay.z;
  float broad=smoothstep(-.14,.265,yR);
  float aperture=1.-smoothstep(.027,.206,abs(yR-windowBand));
  float slot=1.-smoothstep(.008,.068,abs(yR-windowBand-.04));
  float slit=1.-smoothstep(.012,.099,abs(yR+.36-.17*az));
  float bays=.42+.58*smoothstep(-.4,.35,cos(az*13.+studioRay.z*9.));
  vec3 studioAmbient=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    studioAmbient+=hemisphereLights[0].skyColor;
  #endif
  float daylight=clamp(dot(studioAmbient,vec3(.34,.43,.23))*1.34,.065,1.1);
  vec3 fillColor=daylight*vec3(.87,.944,1.);
  #ifdef STUDIO_PAINT
    float gloss=1.-smoothstep(.28,.75,roughnessFactor);
    float reflection=gloss*((.12*slot+.066*aperture)*bays+.034*slit+.093*broad*grazing);
    reflectedLight.directDiffuse*=mix(.62,1.03,broad)*occ;
    reflectedLight.indirectDiffuse*=.73*occ;
    reflectedLight.indirectSpecular*=occ;
    totalEmissiveRadiance+=reflection*fillColor*occ;
  #else
    // Scene light is filtered through the windows. Soft shade lives on the material,
    // rather than multiplying the instruments, lamps or live display atlas.
    float contact=mix(.16,1.,occ*(.40+.60*occ));
    float lens=k==2.?1.:0.;
    contact=mix(contact,max(.63,contact),lens);
    float metal=k==1.?1.:0.;
    float polish=(k==2.||k==15.||k==5.||k==6.)?1.:0.;
    float horizon=.15+.52*broad+.16*slit+(.29*aperture+.61*slot)*bays;
    vec3 spec=metal*diffuseColor.rgb*horizon;
    spec+=polish*vec3(.008+.028*broad+.04*slit+.085*slot*bays+.16*grazing);
    spec+=hide*(.006+.026*aperture+.039*grazing);
    spec+=nap*(.24*diffuseColor.rgb+.032)*(.12+.88*grazing);
    spec+=(k==0.||k==13.||k==14.)?.003+.009*aperture+.027*grazing:0.;
    float diffuseAO=mix(contact,occ,.35*metal);
    reflectedLight.directDiffuse*=diffuseAO;
    reflectedLight.indirectDiffuse*=diffuseAO*.83;
    reflectedLight.indirectSpecular*=contact*(.66-.21*soft);
    reflectedLight.directSpecular*=occ*(.71-.12*soft);
    totalEmissiveRadiance+=fillColor*spec*contact;
    totalEmissiveRadiance+=daylight*diffuseColor.rgb*(.16+.10*metal+.19*lens)*mix(.35,1.,contact);
    if(k==7.) totalEmissiveRadiance+=.41*diffuseColor.rgb;
  #endif
`;
function nearFinish(original, paint, build) {
  const [metalness, roughness, clearcoat, clearcoatRoughness] = [
    [0.39, 0.29, 0.77, 0.225],
    [0.095, 0.78, 0.065, 0.53],
    [0.68, 0.178, 0.77, 0.225],
    [0.02, 0.94, 0.015, 0.81],
    [0.84, 0.4, 0.23, 0.36],
    [0.25, 0.135, 1, 0.095],
    [0.48, 0.245, 0.88, 0.18],
  ][build?.finish || 0];
  const mat = paint
    ? new T.MeshPhysicalMaterial({ metalness, roughness, clearcoat, clearcoatRoughness })
    : new T.MeshStandardMaterial();
  mat.color.copy(original.color);
  mat.vertexColors = true;
  mat.side = original.side;
  mat.forceSinglePass = true;
  mat.name = paint ? 'MVW finish · lacquer' : 'MVW finish · cabin and hardware';
  const key = original.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '-mvw-physical-2-' + Number(paint);
  mat.onBeforeCompile = (shader, renderer) => {
    // Chain the existing paint/tint, lamps, animated rig, workshop and damage hooks.
    original.onBeforeCompile(shader, renderer);
    shader.uniforms.surfaceGrain = { value: microSurface() };
    shader.vertexShader =
      'attribute vec2 aStudio; varying vec4 vFinish; flat varying float vKind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vFinish=vec4(position,aStudio.y); vKind=aStudio.x;',
      );
    shader.fragmentShader =
      (paint ? '#define STUDIO_PAINT\n' : '') +
      optics +
      shader.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + surface)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + response);
  };
  return mat;
}
class Studio {
  constructor(n) {
    this.n = n;
    this.retryAt = 0;
  }
  load() {
    if (this.closed) return;
    if (this.shell) return Promise.resolve(this.shell);
    if (!this.pending && performance.now() >= this.retryAt) {
      this.pending = fetch('/assets/vehicles/mvw-' + this.n + '-v2.bin')
        .then(async (r) => {
          if (!r.ok) throw Error('No studio model');
          const bytes = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
          if (this.closed) return;
          const parts = await decodeClose(new Uint8Array(bytes));
          if (!this.closed) return (this.shell = parts);
          for (const g of parts) g.dispose();
        })
        .catch(() => {
          this.retryAt = performance.now() + 15000;
          return null;
        })
        .finally(() => {
          this.pending = null;
        });
    }
    return this.pending;
  }
  bind(parts, build, wheels, clearBrake) {
    const street = parts.map((p) => p.geometry),
      rolling = wheels?.geometry;
    const meshes = [parts[0], parts[1], ...(!build?.rim && wheels ? [wheels] : [])];
    const original = meshes.map((mesh) => mesh.material);
    let coatings;
    let dead = false,
      active = false,
      wanted = false,
      close,
      pending;
    const swap = (on) => {
      if (dead || on === active) return;
      if (on && !close)
        close = street.map((base, i) => {
          const g = new T.BufferGeometry(),
            p = this.shell[i];
          g.name = this.n + ' · MVW Studio';
          for (const [k, a] of Object.entries(p.attributes)) g.setAttribute(k, a);
          for (const k of ['iOpen', 'iTrim']) g.setAttribute(k, base.attributes[k]);
          g.setIndex(p.index);
          if (i === 1) clearBrake?.(g);
          g.boundingBox = p.boundingBox;
          g.boundingSphere = p.boundingSphere;
          return g;
        });
      for (let i = 0; i < parts.length; i++) parts[i].geometry = (on ? close : street)[i];
      if (wheels && !build?.rim) wheels.geometry = on ? this.shell[3] : rolling;
      if (on && !coatings) coatings = original.map((mat, i) => nearFinish(mat, i === 0, build));
      meshes.forEach((mesh, i) => {
        mesh.material = on ? coatings[i] : original[i];
      });
      active = on;
    };
    return {
      // Same shaders and instancing flags as the close meshes, without
      // fetching any detail file or switching the displayed geometry.
      warm(standIns, out) {
        coatings ??= original.map((mat, i) => nearFinish(mat, i === 0, build));
        meshes.forEach((mesh, i) => standIns(coatings[i], {
          geo: mesh.geometry, instanced: !!mesh.isInstancedMesh, colors: !!mesh.instanceColor,
          receive: mesh.receiveShadow, cast: false,
        }, out));
      },
      get active() {
        return active;
      },
      update: (d2, redraw) => {
        if (dead || this.closed) return;
        wanted = d2 < (wanted ? 16 * 16 : 12 * 12);
        if (!wanted || this.shell) {
          swap(wanted);
          return;
        }
        if (!pending && performance.now() >= this.retryAt)
          pending = this.load()?.then((set) => {
            pending = null;
            if (set && wanted && !dead && !this.closed) {
              swap(true);
              redraw?.();
            }
          });
        return pending;
      },
      dispose() {
        if (dead) return;
        swap(false);
        dead = true;
        coatings?.forEach((mat) => mat.dispose());
        close?.forEach((g) => g.dispose());
      },
    };
  }
  dispose() {
    this.closed = true;
    this.shell?.forEach((g) => g.dispose());
  }
}
export function studio(asset, n) {
  if (models.has(n)) asset.precision = new Studio(n);
  return asset;
}
