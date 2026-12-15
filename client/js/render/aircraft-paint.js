// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One airfield atlas. Draw directly in hull station (metres) and section
// angle (degrees, zero along the side, 90 on the roof). No planar overlays:
// a seam, a letter or a pane follows the very same vertices as the paint.
import * as T from 'three';
import { deckGlass } from './cabin-glass.js';
import { makeFurnMat } from './mats.js';
import { modelNames, profiles, paintRows, pad, sides } from './airframe.js';

const W = 1536,
  H = 320;
const ink = '#192632',
  seal = '#161d23',
  white = '#f5f6f2',
  orange = '#eb5423',
  blue = '#122e4c',
  yellow = '#ffb21b',
  gold = '#cc924d';
function drawSide(g, type, side) {
  const profile = profiles[type],
    lo = profile[0][0],
    hi = profile.at(-1)[0];
  const x = (z) => W * (pad + ((1 - 2 * pad) * (z - lo)) / (hi - lo)),
    y = (a) => H * (pad + (1 - 2 * pad) * (0.5 - a / 180));
  const line = (p, col, w) => {
    g.lineWidth = w;
    g.strokeStyle = col;
    g.stroke(p);
  };
  function shape(points, close = true) {
    const p = new Path2D();
    p.moveTo(x(points[0][0]), y(points[0][1]));
    for (const v of points.slice(1)) {
      const coords = v.map((t, i) => (i % 2 ? y(t) : x(t)));
      if (v.length === 6) p.bezierCurveTo(...coords);
      else if (v.length === 4) p.quadraticCurveTo(...coords);
      else p.lineTo(...coords);
    }
    if (close) p.closePath();
    return p;
  }
  function rect(a, b, c, d, r = 0) {
    const p = new Path2D();
    p.roundRect(x(a), y(d), x(c) - x(a), y(b) - y(d), r);
    return p;
  }
  function fill(p, col) {
    g.fillStyle = col;
    g.fill(p);
  }
  const band = (c, p) => fill(shape(p), c);
  function pane(p, r = 7) {
    line(p, '#80878a', r + 2);
    line(p, seal, r);
    g.globalCompositeOperation = 'destination-out';
    fill(p, 'black');
    g.globalCompositeOperation = 'source-over';
  }
  function handle(z, a, long = 0.165) {
    fill(rect(z - long / 2, a - 2.2, z + long / 2, a + 2.2, 3), seal);
    line(
      shape(
        [
          [z - long * 0.4, a + 0.4],
          [z + long * 0.4, a + 0.4],
        ],
        false
      ),
      '#bfc7c5',
      2
    );
  }
  function letters(z, a, t, size, c) {
    // The viewer's right is aft on the port side.
    g.save();
    g.translate(x(z), y(a));
    g.scale(-side, 1);
    g.fillStyle = c;
    g.font = 'bold ' + size + 'px sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText(t, 0, 0);
    g.restore();
  }
  function seam(points, c = '#4c5358', width = 1.7) {
    line(shape(points, false), c, width);
  }
  g.save();
  g.translate(0, (paintRows[type] + (side < 0 ? 1 : 0)) * H);
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.lineJoin = g.lineCap = 'round';
  g.fillStyle = type === 'prop' ? yellow : white;
  g.fillRect(0, 0, W, H);
  if (type === 'prop') {
    band(ink, [
      [-5, 41],
      [-3.13, 9, -2.1, -14, -0.53, -14],
      [1.47, -14],
      [2.11, -13, 2.42, -7, 2.8, 10],
      [2.8, -40],
      [1.4, -29],
      [-0.73, -28],
      [-2.13, -29, -3.27, 0, -5, 13],
    ]);
    band('#fff2dc', [
      [-4.2, 17],
      [-2.84, -2, -2.08, -21, -0.52, -22],
      [2.51, -21],
      [1.2, -24],
      [-0.57, -25],
      [-2.24, -24, -3.16, 1, -4.2, 11],
    ]);
    band(ink, [
      [1.41, 100],
      [1.47, 54],
      [1.72, 50, 2.35, 44, 2.7, 37],
      [2.7, 100],
    ]);
    fill(rect(2.373, -100, 2.404, 100), ink);
    seam([
      [1.502, 100],
      [1.51, 30, 1.4, -12, 1.39, -100],
    ]);
    for (let i = 0; i < 4; i++) {
      const z = 1.61 + i * 0.062;
      seam(
        [
          [z, 7],
          [z + 0.025, -5],
        ],
        ink,
        5
      );
    }
    letters(-2.048, 9, modelNames[type], 32, ink);
    line(rect(-0.22, -50, 0.901, 48, 16), '#504427', 2);
    pane(
      shape([
        [-1.373, -4],
        [-1.295, 27, -0.798, 41],
        [-0.381, 43],
        [-0.34, 43, -0.34, 36],
        [-0.34, -6],
        [-0.35, -9, -0.389, -9],
        [-1.286, -8],
        [-1.373, -8, -1.373, -4],
      ])
    );
    pane(
      shape([
        [-0.158, -5],
        [-0.158, 36],
        [-0.158, 43, -0.096, 43],
        [0.787, 43],
        [0.855, 43, 0.855, 33],
        [0.855, -5],
        [0.855, -9, 0.805, -9],
        [-0.115, -9],
        [-0.158, -9, -0.158, -5],
      ])
    );
    pane(
      shape([
        [0.932, -6],
        [0.932, 100],
        [1.463, 100],
        [1.447, 48],
        [1.333, 29, 1.107, 4],
        [0.968, -7],
        [0.932, -8, 0.932, -6],
      ]),
      8
    );
    handle(-0.057, -16);
    seam(
      [
        [-0.74, -29],
        [-0.74, -69],
      ],
      '#bc7418'
    );
    for (const a of [-29, 8]) fill(rect(0.85, a, 0.932, a + 3, 1), ink);
  } else if (type === 'jet') {
    // Twin rising sweeps and the nose service seam.
    band(blue, [
      [-7, 82],
      [-4.7, 37, -3.42, -14, 0.19, -18],
      [3.112, -23, 5.46, -21, 6.32, -53],
      [7, -110],
      [-7, -110],
    ]);
    band(gold, [
      [-6.2, 64],
      [-4.47, 24, -3.5, -9, 0.25, -15],
      [3.14, -20, 5.48, -18, 6.03, -41],
      [5.38, -21, 3.17, -23, 0.23, -19],
      [-3.48, -13, -4.5, 20, -6.2, 56],
    ]);
    band(white, [
      [-4.9, 1],
      [-2.8, -19, -1.773, -21, 1.21, -24],
      [-1.81, -23, -3.14, -17, -4.9, 5],
    ]);
    seam(
      [
        [5.362, -100],
        [5.437, -14, 5.393, 45, 5.312, 100],
      ],
      '#8c979f',
      1.35
    );
    letters(-2.138, 14, modelNames[type], 18, blue);
    if (side > 0) {
      line(rect(1.87, -35, 2.642, 44, 17), '#737c83', 1.5);
      handle(2.52, 0.5, 0.134);
      for (const a of [25, -4, -28]) fill(rect(1.835, a, 1.904, a + 2.7, 2), '#838f97');
    }
    for (const z of [-1.113, -0.351, 0.424, 1.214, 2.247]) {
      const w = z > 2 ? 0.132 : 0.175;
      pane(rect(z - w, 1.5, z + w, 29.8, 17), 6.3);
    }
    // The cockpit panes need sub-texel precision at pilot distance.
    // jetGlazing below replaces that part of the wrap on both sides.
  } else {
    band(orange, [
      [-3, 110],
      [3.5, 110],
      [3.5, -53],
      [2.42, -23, 1.41, -25, 0.393, -24],
      [-0.82, -24, -1.069, -1, -1.608, 34],
      [-2.2, 57, -3, 63],
    ]);
    band(ink, [
      [-2.47, 98],
      [-1.46, 36, -1.28, -18, -0.183, -35],
      [1.4, -56, 2.515, -28, 3.19, -55],
      [3.25, -100],
      [-3, -100],
    ]);
    band(orange, [
      [-2.26, 6],
      [-1.8, -4, -1.21, -46, 0.066, -50],
      [-0.67, -50, -1.93, -20, -2.26, 0],
    ]);
    line(rect(-0.99, -40, 0.362, 50, 22), '#323b41', 2);
    line(rect(0.408, -47, 1.548, 53, 21), '#323b41', 2);
    pane(
      shape([
        [-0.935, 6],
        [-0.953, 34, -0.805, 42],
        [-0.473, 46, 0.172, 44],
        [0.272, 44, 0.278, 36],
        [0.278, -8],
        [0.278, -16, 0.205, -16],
        [-0.56, -13],
        [-0.883, -13, -0.935, 6],
      ]),
      9
    );
    pane(
      shape([
        [0.49, -10],
        [0.49, 41],
        [0.494, 46, 0.629, 47],
        [1.423, 47],
        [1.482, 47, 1.476, 42],
        [1.472, -6],
        [1.473, -15, 1.373, -16],
        [0.58, -17],
        [0.49, -16, 0.49, -10],
      ]),
      9
    );
    handle(0.14, -23);
    handle(0.649, -24);
    seam(
      [
        [-1.1, 5],
        [-1.58, 6],
      ],
      ink,
      4
    );
    for (let i = 0; i < 6; i++) {
      const z = -1.4 + i * 0.054;
      seam(
        [
          [z, 21],
          [z + 0.072, 36],
        ],
        ink,
        6.5
      );
    }
    band(ink, [
      [1.525, 53],
      [1.71, 65, 1.76, 97],
      [3.25, 97],
      [3.25, -110],
      [2.642, -110],
      [2.467, -19, 2.108, -15],
      [1.596, -15],
    ]);
    pane(
      shape([
        [1.61, -5],
        [1.619, 41],
        [1.63, 51, 1.846, 60, 1.924, 87],
        [2.762, 87],
        [2.758, 66, 2.649, 48, 2.506, 31],
        [2.248, 2, 2.041, -5],
        [1.93, -9, 1.688, -10],
        [1.61, -9, 1.61, -5],
      ]),
      9
    );
    pane(
      shape([
        [1.738, -22],
        [2.214, -16, 2.594, 17],
        [2.762, 32, 2.813, 29, 2.804, 14],
        [2.72, -22, 2.268, -50, 1.88, -52],
        [1.724, -49, 1.738, -22],
      ]),
      8
    );
    letters(-1.41, -7, modelNames[type], 21, white);
  }
  g.restore();
}

// Analytic, mirrored windscreen in unrolled hull metres. Positive is
// frame; negative is glass. Round the intersections (including the two
// lower corners) rather than thresholding a magnified 320px alpha mask.
const jetLo = profiles.jet[0][0],
  jetLength = profiles.jet.at(-1)[0] - jetLo;
const jetGlazing = `
float fillet(float a, float b, float radius) {
 float h = max(0., radius - abs(a-b));
 return max(a,b) + .25*h*h/radius;
}
float jetPane(vec2 p){
 float u=p.y-.10;
 float roof=p.x-(3.582+.564*u-.237*u*u);
 float sill=.141+.44*pow(max(p.x-3.725,0.),2.)-p.y;
 float v=max(1.18-p.y,0.);
 float nose=p.x-4.569+.555*v*v*v;
 float front=fillet(fillet(-roof,sill,.098),fillet(nose,p.y-1.158,.079),.171);
 float quarter=fillet(fillet(roof+.083,p.y-.273-.433*(p.x-2.9),.064),
                     fillet(2.893-p.x,.141-p.y,.099),.16);
 return min(front,quarter);
}
vec2 jetStation(vec2 uv){
 float row=abs(uv.y)*6.;
 return vec2(${jetLo}+(uv.x-${pad})*${jetLength / (1 - 2 * pad)},(.5-fract(row))*${(Math.PI * 0.76) / (1 - 2 * pad)});
}
vec4 jetGlaze(vec2 uv, vec4 paint, bool inside){
 float row=abs(uv.y)*6.;
 if(row<${paintRows.jet}. || row>=${paintRows.jet + 2}.)return paint;
 vec2 p=jetStation(uv);
 if(p.x<2.72 || p.x>4.76 || p.y<-.025)return paint;
 float d=jetPane(p);
 float aa=clamp(.64*fwidth(d),.0002,.028);
 float rim=smoothstep(.020-aa,.020+aa,d)-smoothstep(.026-aa,.026+aa,d);
 float band=1.-smoothstep(.081-aa,.081+aa,d);
 vec3 frame=mix(vec3(.008,.012,.017),vec3(.22,.27,.32),rim);
 frame=mix(frame,vec3(.006,.027,.068),smoothstep(.029-aa,.029+aa,d));
 if(inside)frame=vec3(.10+.77*rim+.66*smoothstep(.032-aa,.032+aa,d));
 return vec4(mix(paint.rgb,frame,band),smoothstep(-aa,aa,d));
}
`;
// Both the opaque lining and the transparent panes use the same atlas
// and analytic jet fillets. The shared airfield owns the texture.
function pilotGlass(geometry, wrap, cowl) {
  return deckGlass(geometry, (shader) => {
    shader.uniforms.uAirframe = { value: wrap };
    shader.uniforms.uCowl = { value: cowl };
    shader.vertexShader = 'varying vec2 vHull;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvHull=uv;');
    shader.fragmentShader = 'varying vec2 vHull; uniform float uCowl; uniform sampler2D uAirframe;\n' + jetGlazing +
      shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        vec4 paint=jetGlaze(vHull,texture2D(uAirframe,abs(vHull)),true);
        if(paint.a>=.52) discard;
        // Wide alpha mip measures proximity to a gasket without tapping
        // the rendered scene. The jet's sharp analytic panes have no mip.
        float gSeal = smoothstep(.08,.45,textureLod(uAirframe,abs(vHull),2.8).a);
        vec2 pt = jetStation(vHull);
        if (abs(vHull.y)*6. >= ${paintRows.jet}. && abs(vHull.y)*6. < ${paintRows.jet + 2}. && pt.x>2.72)
          gSeal = smoothstep(-.037,-.005,jetPane(pt));
      `);
  });
}

export function aircraftMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H * 6;
  const g = canvas.getContext('2d');
  for (const type of Object.keys(profiles)) for (const side of sides) drawSide(g, type, side);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 4;
  const mat = makeFurnMat({ lit: true }),
    base = mat.onBeforeCompile,
    key = mat.customProgramCacheKey();
  mat.pilotGlass = (geometry, cowl) => pilotGlass(geometry, tex, cowl);
  mat.roughness = 0.46;
  mat.addEventListener('dispose', () => tex.dispose());
  mat.customProgramCacheKey = () => key + '-airfield-v2';
  mat.onBeforeCompile = (sh, renderer) => {
    base(sh, renderer);
    sh.uniforms.uAirframe = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHull;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvHull=uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHull; uniform sampler2D uAirframe;\n' + jetGlazing)
      .replace(
        '#include <roughnessmap_fragment>',
        `
float windowMask=0.;
if(vHull.x>0.){
 vec4 paint=jetGlaze(vHull,texture2D(uAirframe,abs(vHull)),vHull.y<0.);
 if(vHull.y<0.){
   if(paint.a<.52) discard;
   diffuseColor.rgb=mix(vec3(.024,.032,.04),vec3(.145,.161,.18),smoothstep(.62,1.,paint.r));
 } else {
   windowMask=1.-paint.a;
   diffuseColor.rgb=mix(vec3(.008,.019,.032),paint.rgb,paint.a);
 }
}
#include <roughnessmap_fragment>`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.16,windowMask);'
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if(windowMask>0.){
 vec3 eye=normalize(vViewPosition);
 vec3 bounce=transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
 float edge=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
 vec3 air=mix(vec3(.011,.019,.027),vec3(.21,.33,.45),smoothstep(-.19,.04,bounce.y));
 air*=1.-.78*smoothstep(.035,.78,bounce.y);
 totalEmissiveRadiance+=air*(.45+edge)*windowMask*(1.-.87*uNight);
}
if(vHull.y<0.)totalEmissiveRadiance+=diffuseColor.rgb*.09;`
      );
  };
  return mat;
}
