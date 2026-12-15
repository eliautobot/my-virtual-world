// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { finishHair } from './portrait-fibres.js';

export function groomMesh(raw, scale = 1) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(raw.position, 3));
  g.setAttribute('uv', new T.BufferAttribute(raw.uv, 2));
  g.setIndex(new T.BufferAttribute(raw.index, 1));
  g.computeVertexNormals();
  if (raw.flow) {
    // Blend ribbon normals towards the head, in the builder's unit scale.
    const N = g.attributes.normal, p = raw.position;
    const d = new T.Vector3(), n = new T.Vector3();
    for (let i = 0; i < N.count; i++) {
      const j = 3 * i;
      d.set(p[j] / scale, Math.max(-.014, p[j+1] / scale - .944), p[j+2] / scale + .006).normalize();
      n.fromBufferAttribute(N, i);
      n.addScaledVector(d, n.dot(d) < 0 ? -.64 : .64).normalize();
      N.setXYZ(i, n.x, n.y, n.z);
    }
    g.setAttribute('aDeep', new T.BufferAttribute(raw.flow, 3));
    g.setAttribute('aLimb', new T.BufferAttribute(raw.aux, 2));
    g.userData.fibres = true;
  }
  g.userData.tris = raw.index.length / 3;
  return g;
}

// One continuous fibre coordinate along each lock. Stop resolving strands
// before they reach sub-pixel width; the sculpted colour remains underneath.
export const strandGLSL = /* glsl */`
float groomFibres(vec2 st) {
  float u = st.x, v = st.y;
  float phase = 14.0 * u + .45 * sin(8.0 * v + 2.0 * u);
  float footprint = fwidth(phase);
  float bands = (.17 * sin(phase + .4 * sin(phase * .31)) + .105 * cos(phase * .56 - v * 3.))
              * (1.0 - smoothstep(.9, 3.1, footprint));
  float strands = (.15 * sin(phase * 2.21 + v * 2.) + .13 * sin(phase * 3.36 - .6 * v))
                * (1.0 - smoothstep(.32, 1.3, footprint));
  float light = 1.0 - smoothstep(.06,.34,abs(v - .41 + .10 * sin(2. * u)));
  return 1.0 + bands + strands + .19 * light;
}
vec3 groomFade(vec2 st, vec3 skin, vec3 hair) {
  float grain = sin(st.x * 43. + 8. * st.y) * cos(st.y * 97. + st.x * 7.);
  float amount = smoothstep(-.08, .61, st.y + .069 * grain * (1. - smoothstep(.02, .11, fwidth(st.y))));
  return mix(skin * .91, hair * (.91 + .09 * groomFibres(st)), amount);
}
`;

export function strandMaterial(m, skin, portrait = false, female = false) {
  if (portrait) return finishHair(m, { editor: true, skin, female });
  m.customProgramCacheKey = () => 'mvw-groom-1';
  m.onBeforeCompile = sh => {
    sh.uniforms.uGroomSkin = { value: new T.Color(skin) };
    sh.vertexShader = 'varying vec2 vGroom;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvGroom = uv;');
    sh.fragmentShader = 'uniform vec3 uGroomSkin; varying vec2 vGroom;\n' + strandGLSL + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nif (vGroom.y > -2.38) diffuseColor.rgb = groomFade(vGroom + vec2(0.,2.25), uGroomSkin, diffuseColor.rgb);\nelse diffuseColor.rgb *= groomFibres(vGroom + vec2(0.,3.5));');
  };
  return m;
}
