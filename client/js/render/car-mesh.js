// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { roadGlass } from './cabin-glass.js';
// Approximate sky and horizon reflections without a cubemap, render target or extra pass.
// Traffic and parked-car instancers clone materials; keep the hook on the prototype.
export class BodyFinish extends T.MeshPhongMaterial {
  onBeforeCompile(shader) {
    if (this.transparent) shader.fragmentShader = '#define CABIN_GLASS\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
   vec3 eye=normalize(vViewPosition);
   vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
   float sky=smoothstep(-0.14,0.20,ray.y);
   float edge=1.0-clamp(dot(eye,normal),0.0,1.0);
   float band=1.0-smoothstep(0.035,0.22,abs(ray.y-0.17));
   vec3 skylight=ambientLightColor;
   #if NUM_HEMI_LIGHTS > 0
    skylight+=hemisphereLights[0].skyColor;
   #endif
   // Two bands of sky interrupted by a soft, irregular horizon, not a
   // white highlight painted on the car. The bands move with the eye.
   float line=.095+.06*sin(9.*ray.x+4.*ray.z)+.025*sin(19.*ray.z);
   float rim=smoothstep(line-.018,line+.012,ray.y);
   float clearcoat=.022+.29*pow(edge,4.);
   float strip=1.-smoothstep(.012,.115,abs(ray.y-line-.048));
   outgoingLight *= (.59+.30*sky+.13*rim);
   outgoingLight += skylight*(clearcoat*(.08+.68*rim+.24*sky)+.055*strip+.014*band);

   #ifndef CABIN_GLASS
    if(!gl_FrontFacing)outgoingLight=mix(outgoingLight,skylight*.018,.24);
   #endif
   #ifdef CABIN_GLASS
    float smoke=1.0-smoothstep(0.020,0.080,diffuseColor.b);
    diffuseColor.a=gl_FrontFacing ? mix(0.55+0.36*edge,0.90,smoke) : mix(0.045,0.44,smoke);
   #endif
   #include <opaque_fragment>`
    );
  }
  customProgramCacheKey() {
    return this.transparent ? 'coach-glass-v2' : 'coach-paint-v2';
  }
}

// Approximate the response of a clear lacquer coat over metallic paint
// with the existing scene light. No cubemaps, samples of the screen or
// additional passes. A wide roll-off keeps the shoulder legible at range.
export class CoachFinish extends T.MeshPhongMaterial {
  customProgramCacheKey() {
    return this.transparent ? 'coach-glass-5' : 'coach-coat-3';
  }
  onBeforeCompile(shader) {
    if (this.transparent) {
      shader.fragmentShader = '#define COACH_GLASS\n' + shader.fragmentShader;
      roadGlass(shader, new T.Vector4(0.8, 1.5, -1.9, 1.2), this.userData.gtGlass);
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 V=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      float edge=1.-clamp(dot(V,normal),0.,1.);
      vec3 sky=ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        sky+=hemisphereLights[0].skyColor;
      #endif
      float horizon=.086+.022*sin(3.2*R.z-2.4*R.x);
      float above=smoothstep(horizon-.158,horizon+.187,R.y);
      float softbox=smoothstep(.076,.373,R.y)*(1.-smoothstep(.373,.83,R.y));
      float line=1.-smoothstep(.0,.15,abs(R.y-horizon-.078));
      float road=1.-smoothstep(.04,.28,abs(R.y+.41));
      float edge2=edge*edge;
      #ifdef COACH_GLASS
        outgoingLight=outgoingLight*.365+sky*(.005+.008*line+(.036+.23*edge2)*(.18+.78*above+.42*softbox));
        diffuseColor.a = gl_FrontFacing ? .486 + .36 * edge : .027;
      #else
        float fresnel=.023+.293*edge2*edge2;
        vec3 sheen=sky*(fresnel*(.037+.21*road+.61*above+.47*softbox)+.013*line);
        outgoingLight*=.558+.38*above+.277*softbox+.087*road;
        outgoingLight+=sheen;
        if(!gl_FrontFacing)outgoingLight=sky*.006;
      #endif
      #include <opaque_fragment>`
    );
  }
}

export function createCarMesh() {
  // Each family member shares this builder, never a mutable cursor or output buffers.
  // Articulation IDs 1..4: doors. 5: steering wheel. 6..8: two-tone trim options.
  const pen = { joint: 0, bucket: 'details' };

  // Scratch vectors only live for the initial asset build, not per instance.
  const axis = new T.Vector3(),
    edge = new T.Vector3(),
    origin = new T.Vector3();
  const rotationAngles = new T.Euler(),
    dimensions = new T.Vector3();
  const streams = {},
    color = new T.Color(),
    v = new T.Vector3(),
    n = new T.Vector3(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0);
  const stream = () => (streams[pen.bucket] ??= { p: [], c: [], n: [], j: [], indices: [] });
  function vert(b, x, y, z, normal) {
    b.j.push(pen.joint);
    b.p.push(x, y, z);
    // Signed normalized attributes halve normal bandwidth on every instance.
    b.n.push((normal.x * 32767) | 0, (normal.y * 32767) | 0, (normal.z * 32767) | 0);
    b.c.push(color.r, color.g, color.b);
  }
  function panel(a, b, c, d, h) {
    color.setHex(h);
    origin.fromArray(a);
    const normal = axis.fromArray(b).sub(origin).cross(edge.fromArray(c).sub(origin)).normalize();
    const buf = stream(),
      i = buf.j.length;
    for (const p of [a, b, c, d]) vert(buf, p[0], p[1], p[2], normal);
    buf.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Cylinder templates are shared by gauge knobs, struts, lugs and stalks.
  const cylinders = new Map();
  const cube = new T.BoxGeometry(1, 1, 1);
  const alongZ = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
  const alongX = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2);
  function cylinder(r, len, segments, col, x, y, z, rotation = alongZ) {
    if (!cylinders.has(segments)) cylinders.set(segments, new T.CylinderGeometry(1, 1, 1, segments));
    stamp(cylinders.get(segments), col, x, y, z, 0, 0, 0, rotation, dimensions.set(r, len, r));
  }
  function stamp(g, h, x, y, z, rx = 0, ry = 0, rz = 0, rotation = null, scale = null) {
    color.setHex(h);
    if (rotation) q.copy(rotation);
    else q.setFromEuler(rotationAngles.set(rx, ry, rz));
    const a = g.attributes,
      ix = g.index;
    const buf = stream(),
      start = buf.j.length;
    for (let i = 0; i < (ix?.count ?? a.position.count); i++) buf.indices.push(start + (ix ? ix.getX(i) : i));
    for (let j = 0; j < a.position.count; j++) {
      v.fromBufferAttribute(a.position, j);
      if (scale) v.multiply(scale);
      v.applyQuaternion(q);
      v.x += x;
      v.y += y;
      v.z += z;
      n.fromBufferAttribute(a.normal, j);
      if (scale && g instanceof T.SphereGeometry) n.divide(scale).normalize();
      vert(buf, v.x, v.y, v.z, n.applyQuaternion(q));
    }
    if (g !== cube && !(g instanceof T.CylinderGeometry)) g.dispose();
  }
  const box = (x, y, z, w, h, d, col, rx = 0, ry = 0, rz = 0) => stamp(cube, col, x, y, z, rx, ry, rz, null, dimensions.set(w, h, d));

  // Fit once when building the shared model, before any chassis lift. These
  // windscreens have a centre seam: use its actual vertices, not the nominal
  // roof curve (the centre of the glass bows forward on several cars).
  function mirrorMount(at, [y, z], col) {
    const p = streams.glass.p;
    let lo = -1,
      hi = -1;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] !== 0) continue;
      const station = p[i + 2];
      if (station <= at && (lo < 0 || station > p[lo + 2])) lo = i;
      if (station > at && (hi < 0 || station < p[hi + 2])) hi = i;
    }
    if (lo < 0 || hi < 0) throw new Error('Rearview mount outside windshield centre seam');
    const slope = (p[lo + 1] - p[hi + 1]) / (p[hi + 2] - p[lo + 2]);
    const height = p[lo + 1] - slope * (at - p[lo + 2]);
    const tilt = Math.atan(slope),
      ny = Math.cos(tilt),
      nz = Math.sin(tilt);
    // Leave 2.5 mm for glass curvature across the flat adhesive pad.
    // Sink the round stem into the pad without crossing its outer face.
    box(0, height - 0.0085 * ny, at - 0.0085 * nz, 0.042, 0.012, 0.046, col, tilt);
    bar([0, height - 0.011 * ny, at - 0.011 * nz], [0, y, z], 0.007, col, 8);
  }

  function bar(a, b, r, h, s = 8) {
    const A = new T.Vector3(...a),
      B = new T.Vector3(...b),
      dir = B.clone().sub(A),
      len = dir.length();
    A.lerp(B, 0.5);
    cylinder(r, len, s, h, A.x, A.y, A.z, new T.Quaternion().setFromUnitVectors(up, dir.normalize()));
  }
  const mix = (a, b, t) => a + (b - a) * t,
    clamp = (t) => Math.max(0, Math.min(1, t)),
    steps = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
  function patch(rows, cols, fn, h, reverse = false) {
    // Tangent cross-products in section space. No transient geometry, GPU
    // attributes, matrix transforms or collections of triangle objects per strip.
    const points = [],
      stride = cols.length,
      buf = stream(),
      base = buf.j.length;
    for (const r of rows) for (const c of cols) points.push(fn(r, c));
    color.setHex(h);
    const u = axis,
      v = edge,
      tmp = origin;
    for (let i = 0; i < points.length; i++) {
      const j = i % stride;
      u.fromArray(points[i + stride < points.length ? i + stride : i]).sub(tmp.fromArray(points[i >= stride ? i - stride : i]));
      v.fromArray(points[j + 1 < stride ? i + 1 : i]).sub(tmp.fromArray(points[j ? i - 1 : i]));
      // At the pole of a closed surface (headrest, exhaust, hub), one
      // tangent collapses to zero. Borrow that tangent from the next
      // ring so lighting never has to normalize a zero-length vector.
      if (v.lengthSq() === 0) {
        const k = i + stride < points.length ? i + stride : i - stride;
        v.fromArray(points[j + 1 < stride ? k + 1 : k]).sub(tmp.fromArray(points[j ? k - 1 : k]));
      }
      if (u.lengthSq() === 0) {
        const k = j + 1 < stride ? i + 1 : i - 1;
        u.fromArray(points[k + stride < points.length ? k + stride : k]).sub(tmp.fromArray(points[k >= stride ? k - stride : k]));
      }
      const p = points[i];
      vert(buf, p[0], p[1], p[2], (reverse ? v.cross(u) : u.cross(v)).normalize());
    }
    const write = (i) => buf.indices.push(base + i);
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < stride - 1; j++) {
        const a = i * stride + j,
          c = a + stride + 1;
        write(a);
        write(reverse ? c : a + stride);
        write(reverse ? a + stride : c);
        write(a);
        write(reverse ? a + 1 : c);
        write(reverse ? c : a + 1);
      }
  }
  function make(key) {
    const b = streams[key],
      g = new T.BufferGeometry();
    for (const [name, arr] of [
      ['position', b.p],
      ['color', b.c],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(arr, 3));
    g.setAttribute('normal', new T.Int16BufferAttribute(b.n, 3, true));
    if (key !== 'wheel') g.setAttribute('aJoint', new T.Uint8BufferAttribute(b.j, 1));
    g.setIndex(b.indices);
    g.computeBoundingBox();
    g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere());
    return g;
  }
  function dispose() {
    cube.dispose();
    for (const g of cylinders.values()) g.dispose();
  }
  return { pen, stream, box, bar, mirrorMount, stamp, patch, panel, cylinder, steps, clamp, mix, alongX, make, dispose };
}
