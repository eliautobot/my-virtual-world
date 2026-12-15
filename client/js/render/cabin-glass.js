// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The eye and reflection stay in the vehicle frame, including on a banked
// deck or an instanced bus. The sun alone belongs to the outside world.
// No screen overlay, framebuffer fetch or additional reflection camera.
import * as T from 'three';

const coords = `
varying vec3 vGlassP;
varying vec3 vGlassN;
varying vec3 vGlassEye;
uniform vec4 uGlassBox; // half width, crown, rear, nose
uniform vec3 uGlassOrigin;
`;

const localFrame = `
// Vehicle matrices are rigid. Cancel the world translation before
// interpolating; this also works at the other end of a large island.
mat4 glassMV = modelViewMatrix;
#ifdef USE_INSTANCING
  glassMV *= instanceMatrix;
#endif
vGlassP = transformed;
vGlassP += uGlassOrigin;
vGlassN = objectNormal;
vGlassEye = -glassMV[3].xyz * mat3(glassMV) + uGlassOrigin;
`;

const laminate = `
vec3 gView = normalize(vGlassP - vGlassEye);
vec3 gN = vGlassN * inversesqrt(max(dot(vGlassN,vGlassN),1.e-8));
vec3 gR = reflect(gView, gN);
float gCos = clamp(abs(dot(gN, gView)), 0., 1.);
float gFres = .042 + .958 * pow(1. - gCos, 5.);
vec3 gSky = ambientLightColor;
#if NUM_HEMI_LIGHTS > 0
  gSky += hemisphereLights[0].skyColor;
#endif
vec3 gLight = vec3(0.);
float gSun = 0.;
#if NUM_DIR_LIGHTS > 0
  gLight = directionalLights[0].color;
  gSun = clamp(dot(normalize(-vViewPosition), directionalLights[0].direction), 0., 1.);
#endif
// The moon is also a directional light. Don't let it white out the road.
float gDay = smoothstep(.18, .92, max(gLight.g, gSky.g));
float gSide = smoothstep(.54, .91, abs(gN.x));
float gHeight = uGlassBox.y - vGlassP.y;
#ifdef FLIGHT_GLASS
  float gBand = smoothstep(.010, .168, vGlassP.y-vGlassEye.y);
#elif defined(HELM_GLASS)
  float gBand = 1.-smoothstep(.004, .071, gHeight);
#else
  // Physical upper sun strip, not attached to the screen or the head.
  float gWidth = clamp(uGlassBox.y-vGlassEye.y,.125,.46);
  float gCrown = gHeight/gWidth - .11*pow(abs(vGlassP.x/uGlassBox.x),2.);
  float gBand = (1.-smoothstep(.15,.91,gCrown)) * (1.-.46*gSide);
#endif
#ifdef FLIGHT_GLASS
  float gEdge = gSeal;
#else
  float gEdge = 1.-smoothstep(.003,.022,abs(gHeight-.014));
#endif
float gRake = smoothstep(.15,.76,abs(gN.y));

// Analytic reflection of the cowl and the cabin's opposite daylight
// opening. Intersect the reflected view with the dash plane, not a
// fixed decal: the sill, vent and highlight move as you lean or turn.
float gWidthX = max(uGlassBox.x,.45);
float gTravel = (vGlassP.y - vGlassEye.y + .20) / max(.09, -gR.y);
vec2 gDeck = (vGlassP.xz + gR.xz * gTravel - vec2(0.,vGlassEye.z)) / gWidthX;
float gFall = smoothstep(.03,.38,-gR.y) * smoothstep(-.12,.08,gTravel) * (1.-gSide);
float gBow = gDeck.y + .15*gDeck.x*gDeck.x - .99;
#ifdef FLIGHT_GLASS
  gBow = gDeck.y + .115*gDeck.x*gDeck.x - uCowl/gWidthX;
#endif
float gDash = gFall * smoothstep(-.16,-.04,gBow) * (1.-smoothstep(.26,.65,gBow));
float gLip = gFall * (1.-smoothstep(.003,.043,abs(gBow)));
float gTrim = gFall * (1.-smoothstep(.003,.019,abs(gBow-.061)));
float gVent = gFall * (1.-smoothstep(.019,.052,abs(gBow-.163))) *
  (1.-smoothstep(.36,.46,abs(abs(gDeck.x)-.51)));
float gSill = gR.y+.12+.12*gR.z*gR.z;
float gArch = gSill+.55*gR.z*gR.z;
float gOpening = smoothstep(-.04,.03,gSill) * (1.-smoothstep(.18,.27,gArch)) *
  (1.-smoothstep(.41,.52,abs(gR.z+.12))) * gSide;
gOpening *= smoothstep(.018,.06,abs(gR.z+.19-.16*gSill));
float gRail = (1.-smoothstep(.003,.033,abs(gSill+.019))) * gSide;
float gSheen = 1.-smoothstep(.01,.16,abs(gR.y+.31*gR.x+.14*gR.z+.24));
vec3 gRefl = vec3(.098,.137,.166) * (gDash*(1.-.88*gVent)+1.6*gLip+.68*gTrim) +
  vec3(.34,.51,.66) * (gOpening+.44*gRail+.22*gSheen);
gRefl *= (.115+.885*gDay) * (.61 + 4.*min(gFres,.31));
gRefl += (1.-gDay)*vec3(.012,.054,.073)*(gLip+.42*gRail+gTrim*.33);

// Fine scattering in the laminate catches direct sun, never a flat
// white veil. The small pattern uses pane coordinates, not pixel UVs.
vec2 gUV = vec2(vGlassP.x+.73*vGlassP.z,vGlassP.y-.57*vGlassP.z);
vec2 gTile = gUV*87.;
vec3 gHash = fract(floor(gTile).xyx*vec3(.1031,.1030,.0973));
gHash += dot(gHash,gHash.yzx+33.33);
float gSeed = fract((gHash.x+gHash.y)*gHash.z);
float gDust = smoothstep(.91,1.,gSeed)*(1.-smoothstep(.016,.115,length(fract(gTile)-.5)));
float gStreak = .5+.5*sin(19.*gUV.y+2.1*sin(6.*gUV.x));
vec3 gGlare = min(gLight,vec3(2.8))*(.064*pow(gSun,32.)+.014*pow(gSun,5.))*
  (.82+.18*gStreak+2.*gDust) + .043*gDay*gDust;
vec3 gTint = mix(vec3(.018,.081,.105),vec3(.003,.022,.048),gBand);
gTint *= mix(.063,1.,gDay) * (.64+.36*clamp(gSky,vec3(0.),vec3(1.)));
float gAlpha = .086 + .048*gSide + .026*gRake + .27*gFres +
  gDay*(.113+.024*gSide) + gBand*(.095+.25*gDay);
#ifdef FLIGHT_GLASS
  gAlpha *= 1.03;
#elif defined(HELM_GLASS)
  gAlpha *= 1.27;
#endif
gAlpha = min(gAlpha,.36+.23*gDay);
gl_FragColor = vec4(gTint + gRefl + (gGlare + vec3(.027,.087,.105)*gEdge*(.14+.86*gDay))/gAlpha,gAlpha);
`;

const inCabin = `
bool gInside = abs(vGlassEye.x) < uGlassBox.x && vGlassEye.y < uGlassBox.y+.03 &&
  vGlassEye.y > .42*uGlassBox.y && vGlassEye.z > uGlassBox.z && vGlassEye.z < uGlassBox.w;
`;

export function glassBox(geo) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  return new T.Vector4(Math.max(Math.abs(min.x), max.x), max.y, min.z, max.z);
}

function patch(shader, box, origin, code) {
  shader.uniforms.uGlassBox = { value: box };
  shader.uniforms.uGlassOrigin = { value: origin };
  shader.vertexShader = coords + shader.vertexShader.replace('#include <project_vertex>', localFrame + '\n#include <project_vertex>');
  shader.fragmentShader = coords + shader.fragmentShader.replace('#include <tonemapping_fragment>', code + '\n#include <tonemapping_fragment>');
}

export function roadGlass(shader, box, paired) {
  // Imported GT glass may contain both surfaces. Use the outward skin
  // once, without changing exterior optics or the mirror/lamp tags.
  patch(shader, box, new T.Vector3(), `
    ${inCabin}
    ${paired ? 'if (gInside && gl_FrontFacing && abs(vColor.r-.22)<.012) discard;' : ''}
    if (!gl_FrontFacing && gl_FragColor.a < .1) {
      if (gInside) {
        ${laminate}
      }
    }`);
}

// The robotaxis have single surfaces with mirrored windings. The cabin
// volume, rather than gl_FrontFacing, identifies the passenger's side.
export function taxiGlass(material, van, pivot) {
  const box = van ? new T.Vector4(1.22, 2.45, -3.4, 3.4) : new T.Vector4(0.75, 1.39, -1.2, 1.04);
  const origin = new T.Vector3(...pivot);
  material.customProgramCacheKey = () => 'taxi-laminate-1';
  material.onBeforeCompile = (shader) => patch(shader, box, origin, `
    ${inCabin}
    if (gInside) {
      ${laminate}
    }`);
}

// A separate transparent inner sheet only on the occupied flight deck /
// helm. The original opaque exterior, HUD and parked LODs stay untouched.
export function deckGlass(geometry, mask) {
  const material = new T.MeshPhongMaterial({
    transparent: true, depthWrite: false, fog: false, side: mask ? T.FrontSide : T.BackSide,
  });
  const box = glassBox(geometry);
  material.customProgramCacheKey = () => mask ? 'flight-laminate-1' : 'helm-laminate-1';
  material.onBeforeCompile = (shader) => {
    if (mask) mask(shader);
    patch(shader, box, new T.Vector3(), (mask ? '#define FLIGHT_GLASS\n' : '#define HELM_GLASS\n') + laminate);
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.name = mask ? 'pilot-glass' : 'helm-glass';
  return mesh;
}
