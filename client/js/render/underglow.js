// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Short, downward-facing light bars. Only the emitters move with the chassis.
// The reflected light belongs to the receiving material, never to a decal.
import * as T from 'three';

export function underbody(hex, asset, dim, mounts) {
  const [front, rear, sill] = mounts;
  const radius = asset.wheel.radius;
  const lamp = {
    color: new T.Color(hex),
    side: Math.min(dim.W * .46, .001 * sill[0] - .045),
    height: T.MathUtils.clamp(asset.parts[0].geometry.boundingBox.min.y - .014, .09, .34),
    start: asset.wheels[2].centre[2] + radius + .096,
    end: asset.wheels[0].centre[2] - radius - .096,
    nose: front[2] * .001 - .11,
    tail: .11 - rear[2] * .001,
  };
  // A single draw, recessed beneath the sills and bumpers. No side-facing
  // luminous boxes. The physical diffusers are only visible from underneath.
  const pos = [], idx = [];
  function strip(x, z, w, l) {
    const i = pos.length / 3;
    for (const [u, v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      pos.push(x + u * w / 2, lamp.height, z + v * l / 2);
    }
    idx.push(i, i+1, i+2, i, i+2, i+3);
  }
  for (const s of [-1,1]) strip(s * lamp.side, (lamp.start + lamp.end) / 2, .018, lamp.end - lamp.start);
  for (const z of [lamp.nose, lamp.tail]) strip(0, z, lamp.side * 1.27, .015);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const source = new T.Mesh(g, new T.MeshBasicMaterial({ color: lamp.color }));
  source.name = 'LED ground wash';
  source.userData.role = 'underbody emitters';
  return { lamp, source };
}

// Traffic already visits the driver first, then nearest to farthest. Never
// change the scene light count or compile a shader per car / colour change.
export function lightField(limit) {
  const uniforms = { uLEDCount: { value: 0 }, uUnderNight: { value: 0 } };
  const channel = name => (uniforms[name] = { value: new Float32Array(4 * limit) }).value;
  const origin = channel('uLEDOrigin'), xAxis = channel('uLEDRight'), zAxis = channel('uLEDFwd');
  const tint = channel('uLEDTint'), ends = channel('uLEDEnds');
  function put(a, i, x, y, z, w) {
    a[i] = x; a[i+1] = y; a[i+2] = z; a[i+3] = w;
  }
  return {
    uniforms,
    glsl: lightShader(limit),
    clear(night = 0) { uniforms.uLEDCount.value = 0; uniforms.uUnderNight.value = night; },
    offer(lamp, matrix, distanceSq = 0) {
      if (!lamp || uniforms.uLEDCount.value >= limit || distanceSq >= 36 * 36) return;
      const e = matrix.elements;
      if (e[5] < .2) return;
      const i = uniforms.uLEDCount.value++ * 4;
      const visibility = 1 - T.MathUtils.smoothstep(distanceSq, 22 * 22, 36 * 36);
      put(origin, i, e[12], e[13], e[14], lamp.side);
      put(xAxis, i, e[0], e[1], e[2], lamp.height);
      put(zAxis, i, e[8], e[9], e[10], lamp.nose);
      put(tint, i, lamp.color.r, lamp.color.g, lamp.color.b, visibility);
      put(ends, i, lamp.start, lamp.end, lamp.tail, Math.max(lamp.nose, -lamp.tail) + 1.1);
    },
  };
}

function lightShader(n) {
  return `
uniform int uLEDCount;
uniform float uUnderNight;
uniform vec4 uLEDOrigin[${n}], uLEDRight[${n}], uLEDFwd[${n}], uLEDTint[${n}], uLEDEnds[${n}];
// Finite diffuse line source. Integrating h/(r²+h²)^(3/2) along the
// bar gives rounded shoulders and a gradual fade before the end caps.
float ledLine(float along, float halfLen, float lateral, float r) {
  float r2 = r*r, q = lateral*lateral + r2;
  vec2 v = vec2(halfLen+along,halfLen-along);
  vec2 arc = v*inversesqrt(v*v+q);
  return .5*(arc.x+arc.y)*r2/q;
}
vec3 underLight(vec3 wp, vec3 albedo, float night) {
  vec3 result = vec3(0.);
  for (int i=0; i<${n}; ++i) {
    if (i>=uLEDCount) break;
    vec3 rel = wp - uLEDOrigin[i].xyz;
    vec4 ends = uLEDEnds[i];
    if (dot(rel,rel) > ends.w*ends.w) continue;
    vec4 axis = uLEDRight[i], fwd = uLEDFwd[i];
    vec3 up = cross(fwd.xyz,axis.xyz);
    float lift = -dot(rel, up);
    // Actual distance from the belly plane to this point on the road.
    // A raised corner loses light independently of the grounded end.
    if (lift < -.14 || lift >= .82) continue;
    float h = axis.w, side = uLEDOrigin[i].w;
    float gap = max(lift-.047,0.);
    float power = (h+.08) / (h+.08 + gap*1.44);
    power *= power * (1.-smoothstep(.39,.82,gap)) * smoothstep(-.14,-.025,lift);
    float x = abs(dot(rel,axis.xyz)), z = dot(rel,fwd.xyz);
    // Round the penumbra but keep it local: far from the lamps there
    // should be no halo extending into the next parking space.
    float spread = .122 + h*.34 + min(.125,gap*.46);
    float past = z - clamp(z,ends.x,ends.y);
    float along = z - (ends.x+ends.y)*.5;
    float fromSide = x-side;
    float fromEnd = min(abs(z-fwd.w),abs(z-ends.z));
    float sideBeam = ledLine(along,(ends.y-ends.x)*.5,fromSide,spread);
    float endBeam = ledLine(x,side*.635,fromEnd,spread*1.16);
    float outboard = max(fromSide,abs(z-clamp(z,ends.z,fwd.w)));
    float edgeFade = 1.-smoothstep(.23,.59+h*.26,outboard);
    float behindWheel = smoothstep(.0,.38,abs(past)) * smoothstep(side*.50,side,x)
                     * smoothstep(.22,.66,fromEnd);
    float lux = (sideBeam + .76*endBeam) * (1.-.92*behindWheel) * edgeFade;
    // A little broad, dim bounce inside the belly connects the four sources.
    lux += .042 * (1.-smoothstep(side*.44,side+.11,x)) *
                  (1.-smoothstep(.0,.34,abs(z-clamp(z,ends.z+.15,fwd.w-.15))));
    vec4 tint = uLEDTint[i];
    result += tint.rgb * (tint.a * lux * power);
  }
  // Illuminate the existing material, preserving asphalt grain and painted lines.
  vec3 reflectance = clamp(sqrt(max(albedo,vec3(0.)) * 9.),vec3(.26),vec3(1.52));
  return result * reflectance * mix(.099,.43,night);
}
`;
}

export const roadGlow = lightField(8);

// Chain existing road, marking, tyre wear and weather shader edits. World
// position is the actual rendered fragment, including curbs and graded roads.
export function receiveGlow(material, world = 'vWP') {
  const edit = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    edit.call(this, shader, renderer);
    Object.assign(shader.uniforms, roadGlow.uniforms);
    shader.fragmentShader = roadGlow.glsl + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `if (uLEDCount > 0) {
        float facing = dot(normal, viewMatrix[1].xyz);
        if (facing > .18) outgoingLight += smoothstep(.18,.85,facing) *
          underLight(${world}, diffuseColor.rgb, uUnderNight);
      }
      #include <opaque_fragment>`
    );
  };
  material.customProgramCacheKey = () => key + '|led-' + world;
  return material;
}
