// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Building exteriors. Shells for a 2x2-block chunk are merged into one mesh with a procedural facade shader
// (10 styles, window grids, storefronts, lobby doors, night lighting by hour + building type, distance-filtered).
// Details (entrances, awnings, roofs, balconies) share one merged mesh per chunk; signs use the shared text atlas.
// The focused building is cut away above the focused floor (uFocusB / uCutY); occluders fade (uFade).
import * as THREE from 'three';
import { envelope, portal, screen, mansard, awning } from './envelope.js';
import { Plantings } from './urban-plants.js';
import { arrays, garden, patio } from './roofscape.js';
import { layoutRoof } from './roof-plan.js';
import { architecture, profile, skin, FACADE, facadeCols, windowTrim, planting, nearby as fine } from './massing.js';
import { windowLight, WINDOW_LIGHT } from './window-light.js';
import { FLOOR_H, GROUND_Y, baseOf, floorAt, bodyH } from '/shared/constants.js';
import { footprint, bRot, toWorld, toLocal, square } from '/shared/geom.js';
import { blockIJ, blockAt } from '/shared/city.js';
import { commonUniforms, FRAG_PARS, WP_VERT, makeFurnMat, makeBDepthMat } from './mats.js';
import { FB, lin } from './furniture.js';
import { QB, hsh } from './qb.js';
import { MASK_COL } from './outline.js';
import { GU } from './scene.js';

export const STY = { glass: 0, brick: 1, concrete: 2, modern: 3, classic: 4, stucco: 5, museum: 6, terracotta: 1, deco: 4, cedar: 3 };
const TYPE = { office: 0, hq: 0, apartment: 1, cafe: 2, restaurant: 2, shop: 2, gym: 2 };
export { FACADE, facadeCols };
/** The window of column i of n on floor fl in style sty: [width, sill, head] (m), or null where the wall is blank. A
 *  museum (an Art Center's, shared/world-modules.js): glass bays all along its street floor, then white stone with a tall
 *  slit every third bay counted from the wall's middle (the same from either end; its walls are for the art inside). The
 *  facade shader (FAC_COLOR) draws the same. */
export const museumSlit = (i, n) => { const d = Math.abs(i - (n - 1) / 2) + (n % 2 ? 0 : 1.5), m = d % 3; return m < 0.25 || m > 2.75; };
export function facadeOpening(sty, fl, i, n = 1) {
  if (sty === 6) return fl === 0 ? [3.3, 0.2, 3.15] : museumSlit(i, n) ? [0.45, 0.35, 3.25] : null;
  const F = FACADE[sty] || FACADE[3];
  return [F[1], F[2], F[3]];
}
const _inL = {};
export const isStore = B => B.type === 'cafe' || B.type === 'restaurant' || B.type === 'shop' || B.type === 'gym' || !!B.mixed;
export const buildingTop = B => GROUND_Y + baseOf(B) + bodyH(B);
// The street front, building-local heights. A store's awning stays below its sign; the sign over the entrance sits just
// above the ground floor, unless the brick or classic top cornice (shellAt) would cross it on a one-storey building:
// then it goes up onto the parapet, over the cornice.
const AWNING_TOP = 2.9;
const CORNICE = [0, 0.12, 0, 0, 0.24, 0, 0];   // per style: how far the top cornice stands out (0: none)
const streetSignY = (B, y0, h) => {
  const H = B.floors * FLOOR_H;
  return CORNICE[STY[B.style] ?? 3] && y0 + h + 0.06 > H - 0.5 && y0 - 0.06 < H - 0.12 ? H + 0.1 : y0;
};
const SIGN_STYLE = {
  cafe: { bg: '#3b2a20', fg: '#f6e7c8', border: 'rgba(246,231,200,.5)' },
  restaurant: { bg: '#7a1f1f', fg: '#fff3d6', border: 'rgba(255,243,214,.5)' },
  shop: { bg: '#23395b', fg: '#ffffff' },
  gym: { bg: '#141414', fg: '#ffd23f', border: 'rgba(255,210,63,.6)' },
  office: { bg: '#1f2a44', fg: '#e8eef8' },
};

// Face metadata is identical at all four corners, but perspective interpolation can still add tiny per-pixel
// rounding errors. The window hashes amplify those into different lights/blinds within one pane. WebGL2's flat
// varyings carry the exact face values; only facade coordinates and world position should be interpolated.
const FAC_VERT = `attribute float aB; attribute float aK; attribute vec4 aS; attribute vec4 aF; attribute vec3 aDoor; attribute vec3 aWC; attribute vec3 aGC; attribute vec3 aTC;
flat varying vec3 vOut; flat varying float vB; flat varying float vK; flat varying vec4 vS; flat varying vec2 vSize;
flat varying vec3 vDoor; flat varying vec3 vWC; flat varying vec3 vGC; flat varying vec3 vTC;
varying vec2 vF; varying vec3 vWP;`;
const FAC_FRAG = `uniform vec2 uStreet; uniform sampler2D uWindow; uniform float uWet; uniform float uHoverB, uSelB; uniform sampler2D uDoorTex;   // uDoorTex: how far each building's entrance stands open (doorsTick)
uniform vec4 uFloorSel, uFloorHov;   // a picked floor (building, from y, to y, on) and the one under the pointer
flat varying vec3 vOut; flat varying float vB; flat varying float vK; flat varying vec4 vS; flat varying vec2 vSize;
flat varying vec3 vDoor; flat varying vec3 vWC; flat varying vec3 vGC; flat varying vec3 vTC;
varying vec2 vF;`;
const FAC_OCC = `
float occ(float ty, float h) {
  if (ty < 0.5) return h < 6.0 ? 0.05 : h < 8.0 ? mix(0.05, 0.8, (h - 6.0) * 0.5) : h < 18.0 ? 0.8 : h < 22.0 ? mix(0.8, 0.1, (h - 18.0) * 0.25) : 0.06;
  if (ty < 1.5) return h < 5.5 ? 0.04 : h < 8.5 ? 0.45 : h < 17.0 ? 0.14 : h < 23.0 ? 0.72 : mix(0.72, 0.1, h - 23.0);
  return (h >= 6.5 && h < 22.0) ? 0.95 : 0.05;
}`;
const FAC_COLOR = `
int sty = int(vS.x + 0.5); int kind = int(vS.y + 0.5);
vec3 col = vWC; float rough = 0.85; float metal = 0.0; vec3 emis = vec3(0.0);
// Reduce window emission, not the shared bloom pass: streets, signs and other lights keep their intensity.
float glow = mix(0.04, 1.45, uNight) * 0.6;
if (kind == 1) {
  // The deck moves and turns with its building. Work in metres, even on a rotated island plot.
  // Reuse the roof's four vertices for the paving, inner border and drip channel. No overlay.
  vec2 p = vF - .5 * vSize;
  vec2 edge = .5*vSize - abs(p);
  float rim = min(edge.x,edge.y);
  bool paved = vS.w > .5;
  vec2 pitch = paved ? vec2(1.16,.67) : vec2(1.95);
  vec2 cell = p / pitch;
  if (paved) cell.x += .5 * mod(floor(cell.y),2.);
  vec2 g = abs(fract(cell+.5)-.5)*pitch;
  float aa = clamp(max(fwidth(p.x),fwidth(p.y)),.002,.45);
  float grout = (1.-smoothstep(0.,.017+aa,min(g.x,g.y))) * (1.-smoothstep(.035,.22,aa));
  float tile = .93+.13*h21(floor(cell)+vB);
  vec3 base = paved ? mix(vWC,vec3(.46,.399,.331),vS.w > 1.5 ? .43 : .26) : vWC;
  col = base * (tile - .16*grout);
  float reveal = 1.0 - smoothstep(.90-aa,.90+aa,rim);
  float channel = 1.0 - smoothstep(.04,.07+aa,abs(rim-1.0));
  col = mix(col, vWC*.71, reveal) * (1. - .58*channel);
  col *= (.59+.41*smoothstep(.25,1.38,rim))*(1.-.32*uWet);
  rough = .87-.49*uWet;
} else if (kind == 2) {
  col = vTC * .94; rough = 0.7;
} else {
  float u = vF.x, y = vF.y - 0.15, W = vSize.x;
  float fl = floor(y / 3.4), fy = y - fl * 3.4;
  float fwu = fwidth(u), fwy = fwidth(y), fw = max(fwu, fwy);
  float cw = 3.0, ww = 1.1, sill = 1.0, head = 2.45;
  if (sty == 0) { cw = 1.5; ww = 1.44; sill = 0.14; head = 3.26; }
  else if (sty == 1) { cw = 2.8; ww = 1.25; sill = 0.95; head = 2.55; }
  else if (sty == 2) { cw = 3.0; ww = 2.6; sill = 0.95; head = 2.45; }
  else if (sty == 3) { cw = 3.2; ww = 2.3; sill = 0.6; head = 2.85; }
  else if (sty == 4) { cw = 2.6; ww = 1.15; sill = 0.9; head = 2.7; }
  else if (sty == 6) { cw = 3.6; ww = fl < 0.5 ? 3.3 : 0.45; sill = fl < 0.5 ? 0.2 : 0.35; head = fl < 0.5 ? 3.15 : 3.25; }   // (a museum: facadeOpening)
  float n = max(1.0, floor((W - 1.0) / cw)), off = (W - n * cw) * 0.5;
  float cu = (u - off) / cw, ci = floor(cu), cx = (fract(cu) - 0.5) * cw;
  bool inCols = ci >= 0.0 && ci < n;
  if (sty == 6 && fl > 0.5) {   // (a museum's stone: a slit every third bay from the wall's middle — museumSlit)
    float sd = mod(abs(ci - (n - 1.0) * 0.5) + (mod(n, 2.0) > 0.5 ? 0.0 : 1.5), 3.0);
    if (sd > 0.25 && sd < 2.75) inCols = false;
  }
  // Once a pane is smaller than a pixel, use the same coverage average as the far end of
  // the blend below. Don't hash individual lights, blinds or wall tiles at city-map scale.
  float cov = (ww / cw) * ((head - sill) / 3.4);
  float o = occ(vS.w, uHour);
  vec3 farWall = sty == 0 ? mix(vTC, vGC, 0.35) * 0.8 : vWC * 0.93;
  vec3 farCol = mix(farWall, vGC * 0.6, cov);
  vec3 farEmis = vec3(1.0, 0.82, 0.6) * o * cov * glow * 0.9;
  if (fw >= 1.1 && (fl >= 0.5 || vDoor.x <= -50.0)) {
    col = farCol; rough = 0.55; metal = 0.3 * cov; emis = farEmis;
  } else {
  float aaD = 1.0 - smoothstep(0.012, 0.055, fw);
  // ---- wall surface per style
  vec3 wall = vWC;
  // Beyond a pixel per hand-sized feature, keep the filtered albedo rather than evaluating tile noise.
  if (fw > .105 && sty != 0) {
    wall = vWC * .95;
  } else if (vS.z>=3.0) {
    vec2 p=vec2(u*5.5,y*.44);
    float plank=floor(p.x);
    float grain=vnoise(vec2(u*26.0,y*1.9));
    wall=vWC*(.72+.31*h21(vec2(plank,vB))+.18*grain);
    wall*=1.0-.44*pulseAA(p.x,0.0,.068,fwu*5.5);
  } else if (vS.z>=2.0) {
    float flute=pulseAA(u*5.0,.0,.28,fwu*5.0);
    wall=vWC*(.98-.21*flute+.08*vnoise(vec2(u,y)*1.7));
    if(abs(cx)>1.17) wall=mix(wall,vec3(.48,.29,.1),.58);
  } else if (vS.z>=1.0) {
    vec2 tile=vec2(u*2.5,y*4.0);
    float joint=max(pulseAA(tile.x,.0,.035,fwu*2.5),pulseAA(tile.y,.0,.056,fwy*4.0));
    wall=vWC*(.82+.26*h21(floor(tile)+vB))*(1.0-.38*joint);
  } else if (sty == 1) {
    vec2 bp = vec2(u, y) / vec2(0.23, 0.077); float row = floor(bp.y); bp.x += mod(row, 2.0) * 0.5;
    vec2 bf = fract(bp), bi = floor(bp);
    float mort = max(1.0 - smoothstep(0.1, 0.17, bf.y), 1.0 - smoothstep(0.03, 0.07, bf.x));
    wall = mix(vWC * 0.95, vWC * (0.82 + 0.3 * h21(bi + vec2(row * 1.7, vB))), aaD);
    wall = mix(wall, vec3(0.46, 0.4, 0.33), mort * 0.58 * aaD);
  } else if (sty == 2) {
    vec2 pp = vec2(u, y) / vec2(1.5, 0.75), pf = fract(pp);
    float j = max(1.0 - smoothstep(0.0, 0.02 + fwy / 0.75, pf.y), 1.0 - smoothstep(0.0, 0.012 + fwu / 1.5, pf.x));
    float tie = 1.0 - smoothstep(0.018, 0.03, length((pf - vec2(0.2, 0.5)) * vec2(1.5, 0.75)));
    tie = max(tie, 1.0 - smoothstep(0.018, 0.03, length((pf - vec2(0.8, 0.5)) * vec2(1.5, 0.75))));
    wall = vWC * (0.9 + 0.12 * vnoise(vec2(u, y) * 0.8) + 0.05 * h21(floor(pp) + vB)) * (1.0 - (0.2 * j + 0.3 * tie) * aaD);
  } else if (sty == 4) {
    float rh = fl < 0.5 ? 0.56 : 0.42;
    vec2 pp = vec2(u, y) / vec2(1.1, rh); float row = floor(pp.y); pp.x += mod(row, 2.0) * 0.5;
    vec2 pf = fract(pp);
    float j = max(1.0 - smoothstep(0.0, (fl < 0.5 ? 0.06 : 0.025) + fwy / rh, pf.y), 1.0 - smoothstep(0.0, 0.015 + fwu / 1.1, pf.x));
    wall = vWC * (0.92 + 0.1 * h21(floor(pp) + vec2(row, vB)) + 0.05 * vnoise(vec2(u, y) * 2.0)) * (1.0 - 0.22 * j * aaD);
  } else if (sty == 5) {
    wall = vWC * (0.93 + 0.08 * vnoise(vec2(u, y) * 1.3) + 0.05 * vnoise(vec2(u, y) * 7.0) * aaD);
  } else if (sty == 6) {   // limestone: large honed panels, hairline joints, a little veining
    vec2 pp = vec2(u, y) / vec2(1.8, 0.85), pf = fract(pp);
    float j = max(1.0 - smoothstep(0.0, 0.006 + fwy / 0.85, pf.y), 1.0 - smoothstep(0.0, 0.005 + fwu / 1.8, pf.x));
    wall = vWC * (0.95 + 0.05 * h21(floor(pp) + vB) + 0.035 * vnoise(vec2(u * 0.6, y * 2.2))) * (1.0 - 0.12 * j * aaD);
  } else if (sty == 3) {
    vec2 pf = fract(vec2(u, y) / vec2(1.6, 3.4));
    float j = max(1.0 - smoothstep(0.0, 0.008 + fwy / 3.4, pf.y), 1.0 - smoothstep(0.0, 0.006 + fwu / 1.6, pf.x));
    wall = vWC * (0.97 + 0.03 * vnoise(vec2(u, y) * 0.5)) * (1.0 - 0.14 * j * aaD);
  } else {
    wall = mix(vTC, vGC, 0.35) * 0.8;
  }
  if (sty != 0) wall = mix(wall, vWC * .95, smoothstep(.052,.105,fw));
  wall *= 0.8 + 0.2 * smoothstep(0.0, 2.5, y);
  // ---- openings
  bool isDoor = false, isStore = false;
  if (fl < 0.5 && vDoor.x > -50.0) {
    if (abs(u - vDoor.x) < vDoor.y * 0.5 + 0.1 && fy < 2.5) isDoor = true;
    else if (vDoor.z > 0.5 && u > 0.5 && u < W - 0.5 && fy > 0.3 && fy < 2.85) isStore = true;
  }
  float doorSlide = 0.0;
  float inWin = 0.0, frameM = 0.0, wid = 0.0, blind = 0.0, lit = 0.0;
  vec3 lc = mix(vec3(1.0, 0.76, 0.48), vec3(0.8, 0.88, 1.0), step(0.62, h21(vec2(vB * 0.37, fl * 0.71))));
  vec3 gl = vGC * (0.5 + 0.28 * smoothstep(sill, head, fy));
  if (isDoor) {
    inWin = 1.0;
    float e = min(vDoor.y * 0.5 + 0.1 - abs(u - vDoor.x), 2.5 - fy);
    frameM = 1.0 - smoothstep(0.05, 0.09, e);
    frameM = max(frameM, 1.0 - smoothstep(0.02, 0.035, abs(u - vDoor.x)));
    gl = vGC * 0.45; lit = vS.w > 1.5 ? step(0.5, o) : 1.0; lc = vec3(1.0, 0.82, 0.58);
    float dOpen = texelFetch(uDoorTex, ivec2(int(mod(vB, 256.0)), int(vB / 256.0)), 0).r;   // the doors part from the middle
    doorSlide = vDoor.y*.5*dOpen;
    if (dOpen > 0.01 && abs(u - vDoor.x) < vDoor.y * 0.5 * dOpen && fy < 2.4) { gl = vec3(0.32, 0.29, 0.24); lit = step(.5,o); frameM = 0.0; }
  } else if (isStore) {
    float pc = mod(u - 0.5, 3.3);
    if (pc > 0.24) {
      inWin = 1.0;
      float e = min(min(pc - 0.24, 3.3 - pc), min(fy - 0.3, 2.85 - fy));
      frameM = 1.0 - smoothstep(0.03, 0.06, e);
      lit = step(0.5, occ(2.0, uHour)); lc = vec3(1.0, 0.84, 0.62);
      gl = vGC * 0.5 + vec3(0.02, 0.02, 0.018);
    } else wall = vTC * 0.85;
  } else if (inCols) {
    float aw = max(fwu, 1e-4), ah = max(fwy, 1e-4);
    float mx = clamp((ww * 0.5 - abs(cx)) / aw + 0.5, 0.0, 1.0);
    float my = clamp((fy - sill) / ah + 0.5, 0.0, 1.0) * clamp((head - fy) / ah + 0.5, 0.0, 1.0);
    inWin = mx * my;
    if (inWin > 0.0) {
      float e = min(ww * 0.5 - abs(cx), min(fy - sill, head - fy));
      float fwid = sty == 0 || sty == 6 ? 0.03 : 0.055;
      frameM = 1.0 - smoothstep(fwid - fw * 0.7, fwid + fw * 0.7, e);
      if (ww > 1.7) frameM = max(frameM, 1.0 - smoothstep(0.022 - fw * 0.7, 0.022 + fw * 0.7, abs(cx)));
      wid = h21(vec2(vB * 1.37 + vK * 5.1 + ci * 0.73, fl * 1.91 + 0.5));
      float fh = h21(vec2(vB * 3.1 + vK * 0.3, fl + 11.0));
      lit = step(mix(wid, fh, 0.45), o);
      blind = step(0.64, h21(vec2(wid * 91.0, 3.0))) * step(head - (head - sill) * (0.2 + 0.55 * h21(vec2(wid * 17.0, 5.0))), fy);
    }
  }
  // When there is a real room behind this glass, cut the opening out of the opaque shell.
  // The focused room has its own glazing. The street LOD supplies only the ground storey.
  if (fl < .5 && inWin > .5) {
    bool focusGround = abs(vB-uFocusB)<.5 && uCutY-vWP.y+y < 3.39;
    bool preview = any(lessThan(abs(uStreet-vec2(vB)),vec2(.5)));
    if ((focusGround || preview) && (isDoor || frameM < .5)) discard;
  }
  // bands: plinth, slab lines, cornices
  if (!isDoor && !isStore && fl < 0.5 && fy < 0.45) wall = vTC * 0.62;
  if (sty == 1 || sty == 4 || sty == 5) { if (fl > 0.5 && fy < 0.14) wall = vTC * 0.95; }
  if (sty == 4 && fy > 3.18 && fl < vSize.y - 0.5) wall = vTC;
  // Projected sill, lintel and jamb shadows, in metres so a resized wing doesn't stretch its stonework.
  if (fw < .16 && inCols && !isDoor && !isStore && sty!=0 && sty!=6 && !(fl<.5 && vDoor.z>.5)) {
    vec3 baseWall = wall;
    float dx=abs(cx)-ww*.5;
    float edge=max(dx,max(sill-fy,fy-head));
    float rim=1.0-smoothstep(.07-fw*.6,.11+fw*.6,edge);
    float aaLip=clamp(fw*.7,.002,.04);
    float ledge=1.-smoothstep(-aaLip,aaLip,max(dx-.165,abs(fy-sill+.07)-.07));
    float lintel=1.-smoothstep(-aaLip,aaLip,max(dx-.165,abs(fy-head-.07)-.07));
    vec3 stone=mix(vWC,vec3(.78,.72,.61),.61);
    wall=mix(wall,vTC*.58,rim*.84);
    float bevel = smoothstep(.045,.068,abs(fy-sill+.07))*ledge + smoothstep(.045,.068,abs(fy-head-.07))*lintel;
    wall=mix(wall,(sty==1||sty==4||sty==5?stone:vTC)*(1.-.16*bevel), max(ledge,lintel));
    wall*=1.0-.36*(1.0-smoothstep(.0,.18+fw,abs(sill-.15-fy)))*(1.0-smoothstep(.1,.24+fw,dx));
    wall=mix(wall,baseWall,smoothstep(.085,.16,fw));
  }
  wall*=1.0-.16*uWet;
  wall*=.72+.28*smoothstep(0.0,.64,min(min(u,W-u),vSize.y*3.4-y));
  vec3 nearCol = wall; float nearRough = (vS.z>=1.0?.64:.84)-.29*uWet, nearMetal = 0.0; vec3 nearEmis = vec3(0.0);
  if (inWin > 0.0) {
    vec3 paneCol = gl; float paneR = 0.1, paneM = 0.55;
    vec3 paneE = lc * lit * glow * (0.75 + 0.5 * h21(vec2(wid * 13.0, 1.0)));
    if (blind > 0.5) { paneCol = vec3(0.8, 0.76, 0.68); paneR = 0.6; paneM = 0.0; paneE = lc * lit * glow * 0.55; }
    ${WINDOW_LIGHT}
    // The curtain wall reads as one moving reflection across many panes. Lower blinds behind
    // tinted glass are not white rectangles. Use the shared skyline, not a second render of the city.
    if (sty == 0 && !isDoor && !isStore && fw < .62) {
      vec3 V = normalize(cameraPosition - vWP);
      float h = clamp(y / (3.4*vSize.y), 0.0, 1.0);
      float a = dot(V.xz,vec2(vOut.z,-vOut.x));
      float high = smoothstep(-.08,.47,-V.y+.16*h);
      vec2 reflected = vec2(a*.61+vK*.19+vB*.11,clamp(.227-.41*V.y+.025*h,.03,.46));
      float city = textureLod(uWindow,reflected,clamp(log2(max(.0001,fw)*34.),.0,5.)).r;
      vec3 sky = mix(vec3(.054,.12,.17),vec3(.32,.52,.71),high);
      float sheen = (.32+.31*a*a+.10*uWet)*(.42+.58*city*city);
      paneCol = mix(paneCol, vGC * (.55+.16*wid), .74);
      paneE += sky * sheen * (1.-.95*uNight);
      paneM = .46; paneR = .14;
    }
    frameM = clamp(frameM, 0.0, 1.0);
    nearCol = mix(nearCol, mix(paneCol, mix(vTC,vec3(.035,.042,.05),.63), frameM), inWin);
    nearRough = mix(nearRough, mix(paneR, 0.45, frameM), inWin);
    nearMetal = paneM * (1.0 - frameM) * inWin;
    nearEmis = paneE * (1.0 - frameM) * inWin;
  }
  float farK = smoothstep(0.45, 1.1, fw) * (isDoor || isStore ? 0.0 : 1.0);
  col = mix(nearCol, farCol, farK); rough = mix(nearRough, 0.55, farK); metal = mix(nearMetal, 0.3 * cov, farK); emis = mix(nearEmis, farEmis, farK);
  }
  if (uNight > .001 && y < 9.0) emis += col * vec3(1.0, 0.8, 0.55) * lampLight(vWP) * uNight * 0.7 * (1.0 - smoothstep(2.0, 9.0, y));
}
// a floor picked from outside (2026-10-04): it glows as a warm band round the building, brightest at its edges
if (abs(vB - uFloorSel.x) < 0.5 && vWP.y >= uFloorSel.y && vWP.y < uFloorSel.z) {
  float fe = min(vWP.y - uFloorSel.y, uFloorSel.z - vWP.y);
  float fp = 0.8 + 0.2 * sin(uTime * 4.0), edge = 1.0 - smoothstep(0.0, 0.28, fe);
  col = mix(col, vec3(1.0, 0.78, 0.28), (0.5 + 0.4 * edge) * uFloorSel.w);
  emis += vec3(1.0, 0.64, 0.16) * (0.45 + 1.2 * edge) * uFloorSel.w * fp;
} else if (abs(vB - uFloorHov.x) < 0.5 && vWP.y >= uFloorHov.y && vWP.y < uFloorHov.z) { col = mix(col, vec3(1.0, 0.85, 0.5), 0.22); emis += vec3(0.7, 0.5, 0.2) * 0.14; }
diffuseColor.rgb *= col;`;

const _box = new THREE.Box3(), _hit = new THREE.Vector3(), _lray = new THREE.Ray();

/** A mask material for merged building geometry (render/outline.js): only building uB's triangles, cut above uCutY when
 *  it is the one looked into. */
function maskMatB() {
  return new THREE.ShaderMaterial({
    uniforms: { uB: { value: -1 }, uMaskCol: MASK_COL, uFocusB: GU.uFocusB, uCutY: GU.uCutY },
    vertexShader: `attribute float aB; uniform float uB; varying float vY;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y;
  gl_Position = abs(aB - uB) < 0.5 ? projectionMatrix * viewMatrix * w : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: `uniform vec3 uMaskCol; uniform float uB, uFocusB, uCutY; varying float vY;
void main() { if (abs(uB - uFocusB) < 0.5 && vY > uCutY + 0.01) discard; gl_FragColor = vec4(uMaskCol, 1.0); }`,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
}

function pack(geo,names) {
  // Positions and window coordinates stay at full precision. Keep IDs exact and use hardware
  // conversion of compact normal/colour/offset attributes instead of extra shader instructions.
  if (!geo) return geo;
  for (const name of names) {
    const a=geo.getAttribute(name);
    if (!a) continue;
    let packed;
    if (name==='aB') packed=new THREE.Uint16BufferAttribute(a.array,1);
    else if(name==='normal') {
      const data=new Int8Array(a.array.length);
      for(let i=0;i<data.length;i++)data[i]=Math.round(a.array[i]*127);
      packed=new THREE.BufferAttribute(data,3,true);
    }else{
      packed=new THREE.Float16BufferAttribute(a.array.length,a.itemSize);
      if(typeof Float16Array!=='undefined') new Float16Array(packed.array.buffer).set(a.array);
      else for (let i=0;i<a.array.length;i++)packed.array[i]=THREE.DataUtils.toHalfFloat(a.array[i]);
    }
    geo.setAttribute(name,packed);
  }
  return geo;
}
function rangeForCamera(_renderer, _scene, camera, geometry) {
  const g = this.geometry;
  const d = g.boundingBox.distanceToPoint(camera.position);
  g.setDrawRange(0, d > 139 * (camera.projectionMatrix.elements[5] / 2.6) ? g.userData.coarse : g.index.count);
}
function rangeForShadows(_renderer, _object, camera) {
  const g = this.geometry;
  g.setDrawRange(0, g.boundingBox.distanceToPoint(camera.position) > 54 ? g.userData.coarse : g.index.count);
}

export class Buildings {
  constructor(world, grid, atlas) {
    this.world = world; this.g = grid; this.atlas = atlas;
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false;
    // how far each building's entrance stands open (0…255), for the facade's painted doors (doorsTick)
    this.doorOpen = new Uint8Array(256 * 8); this.doorTex = new THREE.DataTexture(this.doorOpen, 256, 8, THREE.RedFormat, THREE.UnsignedByteType);
    this.doorTex.needsUpdate = true; this.doorT = new Float32Array(256 * 8); this.doorFrame = 0; this.doorWant = new Uint8Array(256 * 8);
    this.uni = { uStreet: { value: new THREE.Vector2(-1,-1) }, uHoverB: { value: -1 }, uSelB: { value: -1 }, uFloorSel: { value: new THREE.Vector4(-1, 0, 0, 0) }, uFloorHov: { value: new THREE.Vector4(-1, 0, 0, 0) }, uDoorTex: { value: this.doorTex } };
    this.shellMat = this.makeShellMat();
    this.depthMat = makeBDepthMat('cut');
    this.detMat = makeFurnMat({ withB: true, fade: true, lit: true, doorTex: this.doorTex });
    this.detGlass = makeFurnMat({ glass: true, withB: true, fade: true, doorTex: this.doorTex });
    this.signMat = this.makeSignMat();
    this.chunks = new Map(); this.placement = new Map();
    this.rebuildAll();
  }
  makeShellMat() {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      commonUniforms(sh); Object.assign(sh.uniforms, this.uni, { uWet: GU.uWet, uWindow: { value: windowLight() } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + FAC_VERT)
        .replace('#include <project_vertex>', `#include <project_vertex>
vOut = normal; vB = aB; vK = aK; vS = aS; vF = aF.xy; vSize = aF.zw; vDoor = aDoor; vWC = aWC; vGC = aGC; vTC = aTC; ${WP_VERT}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FAC_FRAG + '\n' + FRAG_PARS + FAC_OCC)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (abs(vB - uFocusB) < 0.5 && vWP.y > uCutY + 0.01) discard;
if (fadeOut(vWP, vB)) discard;`)
        .replace('#include <color_fragment>', FAC_COLOR)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += emis;');
    };
    m.customProgramCacheKey = () => 'mvw-facade-v5-straight-trim';
    return m;
  }
  makeSignMat() {
    const m = this.atlas.mat.clone();
    m.onBeforeCompile = (sh) => {
      commonUniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aB; varying float vBi; varying vec3 vWP;')
        .replace('#include <project_vertex>', `#include <project_vertex>\nvBi = aB; ${WP_VERT}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBi;\n' + FRAG_PARS)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (abs(vBi - uFocusB) < 0.5 && vWP.y > uCutY + 0.01) discard;
if (fadeOut(vWP, vBi)) discard;`);
    };
    m.customProgramCacheKey = () => 'mvw-bsign';
    return m;
  }
  chunkKey(B) {
    if (B.base !== undefined) return `i${Math.floor(B.x / 256)},${Math.floor(B.z / 256)}`;   // beyond the city: 256 m cells
    let bi = B.block;
    if (bi === undefined || bi === null) { const r = blockAt(this.g, B.x, B.z); bi = r ? r.bi : 0; }
    const { i, j } = blockIJ(this.g, bi);
    return (i >> 1) + (j >> 1) * 64;
  }
  rebuildAll() {
    for (const k of [...this.chunks.keys()]) this.disposeChunk(k);
    this.placement.clear();
    this.street?.clear();
    const by = new Map();
    this.world.buildings.forEach((B, idx) => { if (!B || B.gone || B.type === 'park') return; const k = this.chunkKey(B); if (!by.has(k)) by.set(k, []); by.get(k).push(idx); });
    for (const [k, list] of by) this.buildChunk(k, list);
  }
  /** Rebuild the chunk(s) containing building idx (call after an edit). */
  rebuildFor(idx) {
    this.street?.drop(idx);
    const B = this.world.buildings[idx]; if (!B) return;
    // Resizing/repositioning across a block boundary must also retire the original merged shell.
    const keys = new Set([this.chunkKey(B)]);
    if (this.placement.has(idx)) keys.add(this.placement.get(idx));
    this.placement.delete(idx);
    for (const k of keys) {
      const list = [];
      this.world.buildings.forEach((C, n) => { if (C && !C.gone && C.type !== 'park' && this.chunkKey(C) === k) list.push(n); });
      this.disposeChunk(k);
      if (list.length) this.buildChunk(k, list);
    }
  }
  disposeChunk(k) {
    const c = this.chunks.get(k); if (!c) return;
    for (const m of c) { this.group.remove(m); m.geometry.dispose(); }
    this.chunks.delete(k);
    this.plantEdits = true;
  }
  buildChunk(k, list) {
    const q = new QB({ aB: 1, aK: 1, aS: 4, aF: 4, aDoor: 3, aWC: 3, aGC: 3, aTC: 3 });
    const f = new FB(), sq = new QB({ uv: 2, aB: 1 });
    f.micro = [];
    f.plots = [];
    // (a hall with a shell of its own — a Debate Hall's: render/debate-hall.js — has none of these drawn here)
    for (const idx of list) { this.placement.set(idx, k); const B = this.world.buildings[idx]; if (B.shell === 'custom') continue; this.shell(q, B, idx); this.details(f, B, idx); this.signs(sq, f, B, idx); }
    const out = [];
    const add = (geo, mat, cast, depth) => {
      if (!geo) return;
      const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.castShadow = cast; m.receiveShadow = true;
      if (depth) m.customDepthMaterial = depth;
      if (mat === this.detMat || mat === this.detGlass) {
        geo.userData.coarse = mat === this.detMat ? coarse : 0;
        m.onBeforeRender = rangeForCamera;
        if (cast) m.onBeforeShadow = rangeForShadows;
      }
      this.group.add(m); out.push(m);
    };
    add(pack(q.build(), ['aB','aDoor','aWC','aGC','aTC','normal']), this.shellMat, true, this.depthMat);
    const coarse = f.o.I.length;
    for (const i of f.micro) f.o.I.push(i);
    const G = f.build();
    for (const geo of [G.geo, G.glass]) pack(geo,['aB','aH','aC','normal']);
    add(G.geo, this.detMat, true, this.depthMat);
    add(G.glass, this.detGlass, false, null);
    add(sq.build(), this.signMat, false, null);
    out.plots = f.plots;
    this.chunks.set(k, out);
    this.plantEdits = true;
  }
  // Many chunks can change together. Rebatch their gardens once, from the
  // current pads only, after moves, floor changes, deletions or rotations.
  updatePlants(stage) {
    if (this.plantEdits) {
      this.plants?.dispose();
      const plants = this.plants = new Plantings(this.group);
      for (const chunk of this.chunks.values()) {
        for (const plot of chunk.plots) plants.buildingPlot(plot);
      }
      this.plantEdits = false;
    }
    this.plants?.update(stage);
  }
  // ------------------------------------------------------------ shell (world-space AABB when rot is a multiple of 90;
  // a building turned to face a road beyond the city is built square at the origin and turned into place)
  // The facade's own coordinates (aF) always count from the city's ground; a building on a raised pad is lifted after.
  shell(q, B, bi) {
    const base = baseOf(B);
    if (square(B) && !base) { this.shellAt(q, B, bi); return; }
    const n0 = q.count, turned = !square(B), r = bRot(B), c = Math.cos(r), s = Math.sin(r);
    this.shellAt(q, turned ? { ...B, x: 0, z: 0, rot: 0, base: undefined } : { ...B, base: undefined }, bi);
    for (let v = n0 * 3; v < q.P.length; v += 3) {
      q.P[v + 1] += base;
      if (!turned) continue;
      const x = q.P[v], z = q.P[v + 2], nx = q.N[v], nz = q.N[v + 2];
      q.P[v] = B.x + x * c + z * s; q.P[v + 2] = B.z - x * s + z * c;
      q.N[v] = nx * c + nz * s; q.N[v + 2] = -nx * s + nz * c;
    }
  }
  shellAt(q, B, bi) {
    const fp = footprint(B), x0 = fp.x0, x1 = fp.x1, z0 = fp.z0, z1 = fp.z1;
    const y0 = GROUND_Y, y1 = buildingTop(B);
    const C = B.tackle ? { wall:'#3f807f', trim:'#f4dfb3', glass:'#284757', roof:'#24435a' } : B.colors || {}, WC = lin(C.wall || '#cccccc'), GC = lin(C.glass || '#334455'), TC = lin(C.trim || '#eeeeee'), RC = lin(C.roof || '#666666');
    const sty = STY[B.style] ?? 3, ty = TYPE[B.type] ?? 0, seed = (B.tackle ? 3 : { terracotta: 1, deco: 2, cedar: 3 }[B.style] || 0) + hsh(B.seed | 0, 1) * .9;
    const frontK = ((Math.round((B.rot || 0) / 90) % 4) + 4) % 4, store = isStore(B) ? 1 : 0;
    const faces = [[[x0, z1], [x1, z1], [0, 0, 1], x1 - x0], [[x1, z1], [x1, z0], [1, 0, 0], z1 - z0], [[x1, z0], [x0, z0], [0, 0, -1], x1 - x0], [[x0, z0], [x0, z1], [-1, 0, 0], z1 - z0]];
    faces.forEach(([a, c, n, W], k) => {
      const door = k === frontK && B.door ? [B.door.x + W / 2, B.door.w, store] : [-99, 0, 0];
      const base = { aB: bi, aK: k, aS: [sty, 0, seed, ty], aDoor: door, aWC: WC, aGC: GC, aTC: TC };
      const tiers = profile(B, (k-frontK+4)%4, W, facadeCols(sty,W));
      if (tiers.length) { skin(q,B,a,n,W,y0,y1,base,tiers); return; }
      q.quad([[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], n, null, v => ({ ...base, aF: [v === 1 || v === 2 ? W : 0, v < 2 ? y0 : y1, W, B.floors] }));
    });
    const trim = { aB: bi, aK: 0, aS: [sty, 2, seed, ty], aF: [0, 0, 0, 0], aDoor: [-99, 0, 0], aWC: WC, aGC: GC, aTC: TC };
    const paving = B.roofKind === 'garden' ? 2 : B.type === 'apartment' ? 1 : 0;
    const roof = { ...trim, aS: [sty, 1, seed, paving], aWC: RC };
    q.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], null, i => {
      const v = (i + frontK) % 4;
      return { ...roof, aF: [v === 1 || v === 2 ? B.w : 0, v > 1 ? B.d : 0, B.w, B.d] };
    });
    const ph = sty === 0 ? 0.55 : 0.95, t = 0.3;
    q.box(x0, y1, z0, x1, y1 + ph, z0 + t, trim, 'b'); q.box(x0, y1, z1 - t, x1, y1 + ph, z1, trim, 'b');
    q.box(x0, y1, z0 + t, x0 + t, y1 + ph, z1 - t, trim, 'bns'); q.box(x1 - t, y1, z0 + t, x1, y1 + ph, z1 - t, trim, 'bns');
    if (CORNICE[sty]) {
      const o = CORNICE[sty];
      // A solid cornice would put an unlit second ceiling through the shop's rafters.
      if (!B.tackle) q.box(x0 - o, y1 - 0.5, z0 - o, x1 + o, y1 - 0.12, z1 + o, trim, '');
      else for (const [a,b,c,d] of [[x0-o,z0-o,x1+o,z0],[x0-o,z1,x1+o,z1+o],
        [x0-o,z0,x0,z1],[x1,z0,x1+o,z1]]) q.box(a,y1-.5,b,c,y1-.12,d,trim,'');
    }
  }
  // ------------------------------------------------------------ details (building-local frame)
  details(f, B, bi) {
    const H = bodyH(B), hw = B.w / 2, hd = B.d / 2, sty = STY[B.style] ?? 3;
    const r = mulberry(B.seed | 0);
    f.ext = { aB: [bi], aH: [0, 0] };   // aH: how far a piece slides (world x, z) when the entrance is fully open
    f.push(B.x, GROUND_Y + baseOf(B), B.z, bRot(B));
    const dx = B.door ? B.door.x : 0, dw = B.door ? B.door.w : 2.4, rc = Math.cos(bRot(B)), rs = Math.sin(bRot(B));
    const legacy = sty === 6 || B.top > 0;
    if (legacy) envelope(f, B, sty, facadeCols, H, isStore(B));
    else architecture(f, B, sty, facadeCols, H, isStore(B));
    const startDoor = portal(f, B, dx, dw, hd, rc, rs, isStore(B));
    fine(f, startDoor);
    // Project the ledges on the street elevation; side and distant views retain the shader's stone edge.
    if (legacy && (sty===1 || sty===4 || sty===5)) {
      f.push(0,0,hd);
      windowTrim(f,B,sty,facadeCols(sty,B.w),[],isStore(B));
      f.pop();
    }
    if (isStore(B)) {
      const W = B.w - 1.1;
      if (!B.tackle || !B.module) awning(f,B,hd,AWNING_TOP);
      const startFine = f.o.I.length;
      for(let x=-W/2+.5;x<W/2-.2;x+=3.3){
        if(Math.abs(x-dx)<dw/2+.28)continue;
        f.col('#282d33').box(x-.07,.015,hd,x+.07,AWNING_TOP-.09,hd+.1,'ktb');
      }
      for (const s of [-1, 1]) {
        const px = dx + s * (dw / 2 + 0.55);
        if (Math.abs(px) > hw - 0.4) continue;
        f.col('#3b3f45').lathe(px, hd + .35, [[.2,0],[.24,.42],[0,.42]], 8);
        planting(f, px, .415, hd + .35, { color: '#4d8f3f', pot: [.29, .48, .29] });
      }
      fine(f, startFine);
    }
    // balconies (apartments, front face, checkerboard) from the 3rd floor up: the 2nd floor's front is the street
    // sign's (2026-10-06: they covered shop signs)
    if (legacy && B.type === 'apartment' && B.floors > 2 && sty !== 0) {
      const { n, cw, off } = facadeCols(sty, B.w), ww = FACADE[sty][1];
      const bw = Math.min(cw - 0.25, Math.max(1.7, ww + 0.6)) / 2;
      for (let fl = 2; fl < B.floors; fl++) for (let c = 0; c < n; c++) {
        if ((c + fl) % 2) continue;
        const lx = off + (c + 0.5) * cw - hw, y = fl * FLOOR_H;
        // Thin panels: both normals, no invisible end faces. Channel rails sit on the glass.
        const l=lx-bw, a=lx+bw;
        f.col('#d9d6cf').box(l,y+.015,hd,a,y+.145,hd+1,'k');
        const startFine = f.o.I.length;
        f.col('#26313a').box(l,y+1,hd+.95,a,y+1.055,hd+1,'rlb');
        f.glass('#8eb6c7');
        for (const dir of [-1,1]) {
          f.quad([[l,y+.145,hd+.975],[a,y+.145,hd+.975],[a,y+1,hd+.975],[l,y+1,hd+.975]],[0,0,dir]);
          for(const x of [l,a])f.quad([[x,y+.145,hd],[x,y+.145,hd+.975],[x,y+1,hd+.975],[x,y+1,hd]],[dir,0,0]);
        }
        if (r() < .35) {
          f.col('#966c51').box(l+.1,y+.145,hd+.39,l+.64,y+.37,hd+.74,'b');
          planting(f, l+.37, y+.36, hd+.57, { color: '#538046', pot: [.36, .3, .2] });
        }
        fine(f, startFine);
      }
    }
    this.roof(f, B, H);
    f.pop();
    f.ext = {};
  }
  roof(f, B, H) {
    const plan = layoutRoof(B), { kind, boards, core } = plan;
    const pitched = kind === 'mansard';
    if (pitched) mansard(f,B,H);
    let bulkTop = H;
    if (core) {
      const { x: cx, z: cz, rx, rz, sign } = core;
      f.col('#b7b3aa'); f.box(cx - rx, H, cz - rz, cx + rx, H + 2.6, cz + rz);
      f.col('#8f8b83'); f.box(cx - rx - 0.08, H + 2.6, cz - rz - 0.08, cx + rx + 0.08, H + 2.75, cz + rz + 0.08);
      f.col('#343e48').box(cx-rx-.04,H+2.27,cz-rz-.04,cx+rx+.04,H+2.49,cz+rz+.04,'b');
      f.push(cx,0,cz,sign===1?0:Math.PI);
      // The call station faces the reserved landing, even when the lift
      // has moved to clear a sign. A lit down chevron reads from the pad.
      f.col('#28363d').box(-.73,H,rz,.73,H+2.27,rz+.055,'kb');
      for (const side of [-1, 1]) {
        const x = side * .295;
        f.col('#9fadb2').box(x-.284,H+.035,rz+.05,x+.284,H+2.08,rz+.07,'kb');
        f.col('#e7faff',0,2).rod([side*.135,H+2.226,rz+.08],[0,H+2.133,rz+.08],.023,5);
      }
      f.col('#374750').box(-.76,H,rz+.07,.76,H+.025,rz+.29,'b');
      f.col('#4b585f').box(.731,H+.92,rz,.863,H+1.32,rz+.069,'k');
      f.col('#76ffcb',0,2).box(.75,H+1.08,rz+.07,.844,H+1.16,rz+.084,'k');
      f.col('#effcff',0,2).box(-.62,H+2.32,rz+.04,.62,H+2.37,rz+.14,'k');
      f.pop();
      bulkTop = H + 2.75;
      if (B.floors >= 7 && kind !== 'helipad' && kind !== 'none' && !pitched) {
        screen(f,B,bulkTop,cx,cz,rx-.14,rz-.14);
        bulkTop += Math.min(3.2,.24*B.floors)+.14;
      }
      if (B.floors >= 16) {
        const h = 5 + B.floors * 0.18;
        f.col('#9aa0a8'); f.cyl(cx, cz, 0.09, bulkTop, bulkTop + h, 6, 0.04);
        for (let k = 1; k < 4; k++) f.cyl(cx, cz, 0.3 - k * 0.06, bulkTop + h * k / 4, bulkTop + h * k / 4 + 0.08, 8);
        f.col('#ff3b30', 0, 3); f.sph(cx, bulkTop + h + 0.12, cz, 0.13, 0.13, 0.13, 6, 4);
      }
    }
    // the owner's rooftop billboards (shared/signs.js; render/signs.js draws their faces): legs and braces, the frame
    // behind the face, lamps on arms over it; the roof's other things keep clear of them
    boards.forEach(({ sg, F }) => {
      const hw2 = F.w / 2;
      f.push(F.lx, H, F.lz, F.yaw);
      const legs = Math.max(2, Math.round(F.w / 4) + 1);
      f.col('#4a4f55');
      for (let k = 0; k < legs; k++) {
        const x = -hw2 + 0.3 + k * (F.w - 0.6) / (legs - 1);
        f.box(x - 0.07, .08, -0.2, x + 0.07, F.legs + F.h, -0.06,'b');
        f.rod([x, 0, -1.1], [x, F.legs + F.h * 0.6, -0.14], 0.04, 5);
        f.box(x - 0.12, 0, -1.2, x + 0.12, 0.08, -0.06,'b');
      }
      f.col('#24272b'); f.box(-hw2 - 0.08, F.legs - 0.08, -0.06, hw2 + 0.08, F.legs + F.h + 0.08, 0);
      f.col('#d6d7da'); f.box(-hw2 - 0.1, F.legs + F.h + 0.08, -0.08, hw2 + 0.1, F.legs + F.h + 0.14, 0.02); f.box(-hw2 - 0.1, F.legs - 0.14, -0.08, hw2 + 0.1, F.legs - 0.08, 0.02);
      const light=sg.display==='lightbox', digital=sg.display==='digital';
      const lip=F.legs+F.h;
      f.col(digital?'#162331':'#3a4148').box(-hw2-.1,F.legs-.12,-.24,hw2+.1,lip+.12,-.09,'f');
      for(const side of [-1,1]){
        const x=side*(hw2+.055);
        f.col(light?'#ffda94':digital?'#77def5':'#a49c89',0,light||digital?2:0).box(x-.034,F.legs-.07,0,x+.034,lip+.07,.045,'k');
      }
      if(digital||light){
        f.col(digital?'#72cde9':'#ffe4ae',0,2).box(-hw2,F.legs-.068,0,hw2,F.legs-.03,.04,'k');
        f.pop();return;
      }
      const n = Math.max(2, Math.round(F.w / 5));
      for (let k = 0; k < n; k++) {
        const x = -hw2 + (k + 0.5) * F.w / n, top = F.legs + F.h + 0.14;
        f.col('#4a4f55'); f.rod([x, top, -0.05], [x, top + 0.3, 0.55], 0.03, 5);
        f.col('#2a2e35'); f.box(x - 0.17, top + 0.22, 0.42, x + 0.17, top + 0.38, 0.66);
        f.col('#ffe2a8', 0, 2); f.box(x - 0.14, top + 0.2, 0.45, x + 0.14, top + 0.22, 0.63);
      }
      f.pop();
    });
    if (plan.banks.length) arrays(f, B, H, null, null, plan.solar, plan.banks);
    if (kind === 'hvac') {
      for (const [x, z] of plan.cooling) {
        f.col('#414b53').box(x-.94,H,z-.59,x+.94,H+.18,z+.59,'tb');
        f.col('#babdc1').box(x-.95,H+.18,z-.6,x+.95,H+1.15,z+.6);
        const startFine = f.o.I.length;
        for(const q of [-.45,.45]){
          f.col('#28313a').lathe(x+q,z,[[.36,H+1.17],[0,H+1.17]],10);
          f.col('#7d8891').box(x+q-.055,H+1.17,z-.35,x+q+.055,H+1.185,z+.35,'bfkrl');
        }
        for(let j=0;j<4;j++) f.col('#4d5963').box(x-.81,H+.27+j*.2,z+.6,x+.81,H+.36+j*.2,z+.611,'ktbrl');
        fine(f, startFine);
      }
      for (const [x, z] of plan.vents) {
        f.col('#737d83').box(x-2.5,H,z-1,x+2.5,H+.62,z+1,'b');
        for(let j=0;j<5;j++)f.col('#425a6a').box(x-2.46+j,H+.62,z-.94,x-1.54+j,H+.71,z+.94,'b');
      }
    } else if (plan.tower) {
      const [x, z] = plan.tower;
      f.col('#4a4d52');
      for (const [a, b] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) f.rod([x + a, H, z + b], [x + a * 0.9, H + 2.7, z + b * 0.9], 0.08, 6);
      f.box(x - 1.5, H + 2.6, z - 1.5, x + 1.5, H + 2.72, z + 1.5);
      f.col('#7b5a3c'); f.cyl(x, z, 1.45, H + 2.72, H + 5.5, 16, 1.45, false);
      f.col('#3a3d42'); for (const y of [3.3, 4.2, 5.1]) f.lathe(x,z,[[1.447,H+y],[1.49,H+y+.012],[1.49,H+y+.056],[1.447,H+y+.068]],16);
      f.col('#5b4330'); f.lathe(x, z, [[1.44,H+5.49],[1.55,H+5.49],[1.55,H+5.57],[.96,H+5.91],[0,H+5.91]],16);
      const s2 = plan.pump; if (s2) { f.col('#c8cbcf'); f.box(s2[0] - 0.9, H, s2[1] - 0.55, s2[0] + 0.9, H + 1.1, s2[1] + 0.55); f.col('#34373c'); f.cyl(s2[0], s2[1], 0.38, H + 1.1, H + 1.14, 12); }
    } else if (plan.pad) {
      const { pos: pad, r: R } = plan.pad;
      f.push(pad[0],0,pad[1]);
      f.col('#3a3d42'); f.box(-R, H, -R, R, H + 0.1, R);
      f.col('#f4c430'); f.lathe(0, 0, [[R * 0.9, H + 0.11], [R * 0.78, H + 0.11]], 32);
      f.col('#f2f2f2'); f.box(-R * 0.3, H + 0.1, -R * 0.36, -R * 0.18, H + 0.12, R * 0.36); f.box(R * 0.18, H + 0.1, -R * 0.36, R * 0.3, H + 0.12, R * 0.36); f.box(-R * 0.18, H + 0.1, -0.06 * R, R * 0.18, H + 0.12, 0.06 * R);
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; f.col('#9bff9b', 0, 3); f.box(Math.cos(a) * R * 0.95 - 0.08, H + 0.1, Math.sin(a) * R * 0.95 - 0.08, Math.cos(a) * R * 0.95 + 0.08, H + 0.18, Math.sin(a) * R * 0.95 + 0.08); }
      f.pop();
    } else if (kind === 'garden') garden(f, B, H, null, null, plan);
    if (plan.patio && kind !== 'garden') patio(f, B, H, null, null, plan.patio);
  }
  // ------------------------------------------------------------ signs
  signs(sq, f, B, bi) {
    let text = null, style = null, big = false;
    if (B.tackle && B.module) return;   // (a dock's store: its name is on the dock's own porch board — render/docks.js dockSigns)
    if (B.type === 'hq') { text = B.sign || B.name; style = { bg: '#e8453c', fg: '#ffffff', logo: '◆', logoBg: '#1c2226', span: 2 }; big = true; }
    else if (isStore(B)) { text = B.sign || B.shopName || B.name; style = SIGN_STYLE[B.mixed || B.type] || SIGN_STYLE.shop; if (style === SIGN_STYLE.shop) style = { ...style, bg: B.colors?.accent || '#23395b' }; }
    else if (B.sign) { text = B.sign; style = SIGN_STYLE.office; }
    if (!text) return;
    const s = this.atlas.sign('b:' + bi, text, style);
    const hd = B.d / 2, H = B.floors * FLOOR_H;
    const quad = (cx, y0, h, maxW, z) => {
      const w = Math.min(maxW, h * s.aspect * 0.95);
      f.ext = { aB: [bi], aH: [0, 0] };
      f.push(B.x, GROUND_Y + baseOf(B), B.z, bRot(B)); f.col('#1b1d21'); f.box(cx - w / 2 - 0.06, y0 - 0.06, hd, cx + w / 2 + 0.06, y0 + h + 0.06, z - 0.004); f.pop();
      f.ext = {};
      const P = [[cx - w / 2, y0], [cx + w / 2, y0], [cx + w / 2, y0 + h], [cx - w / 2, y0 + h]].map(([lx, y]) => { const p = toWorld(B, lx, z); return [p.x, GROUND_Y + baseOf(B) + y, p.z]; });
      const rot = bRot(B), n = [Math.sin(rot), 0, Math.cos(rot)], uv = s.uv;
      sq.quad(P, n, null, k => ({ uv: [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]][k], aB: bi }));
    };
    if (big) quad(0, H - 2.9, 2.2, B.w - 2, hd + 0.39);
    else if (isStore(B)) quad(0, streetSignY(B, 3.06, 0.62), 0.62, B.w - 1.4, hd + 0.38);
    else quad(B.door ? B.door.x : 0, streetSignY(B, 3.0, 0.55), 0.55, Math.min(B.w - 1.4, 6), hd + 0.38);
  }
  // ------------------------------------------------------------ the camera inside a building
  /** The building the camera is in (or within the near plane's reach of its walls: at most 12 cm, so a first-person camera
   *  beside a wall keeps the building), or -1. Its walls are drawn from outside only, so from in there they vanish;
   *  everything else of it (balconies, awnings, signs, the roof's things, rooftop billboards) then goes too instead of
   *  floating in the air (GU.uInB, mats.js fadeOut; 2026-10-06). */
  cameraIn(p, near = 0.4) {
    // Standing on the roof or under the canopy isn't being inside the building.
    // Never let a long orbit's near plane hide metres of exterior details.
    const L = this.world.buildings, m = Math.min(.12, Math.max(0, near * 1.8));
    const inside = B => {
      if (!B || B.gone || B.type === 'park') return false;
      const y0 = GROUND_Y + baseOf(B);
      if (p.y < y0 - 1 || p.y >= y0 + bodyH(B)) return false;
      const l = toLocal(B, p.x, p.z, _inL);
      return Math.abs(l.x) < B.w / 2 + m && Math.abs(l.z) < B.d / 2 + m;
    };
    if (this.inB >= 0 && inside(L[this.inB])) return this.inB;
    for (let i = 0; i < L.length; i++) if (inside(L[i])) return (this.inB = i);
    return (this.inB = -1);
  }
  // ------------------------------------------------------------ interaction
  // Don't import, build, or upload any street-floor geometry while the initial city is loading.
  streetTick(app) {
    const p = app.stage?.camera?.position;
    if (!p || !app.ready) return;
    if (this.street) { this.street.tick(app); return; }
    if (this.streetPending || (p.y > 24 && app.cam?.dist > 70) || app.S.focus.b >= 0) return;
    // A page can start already seated. Defer even the preview module until dismount.
    const riding = () => !!app.driving?.id || app.player?.state === 'drive';
    if (riding()) return;
    this.streetPending = true;
    import('./street-rooms.js').then(({ StreetRooms }) => {
      if (riding()) { this.streetPending = false; return; }
      this.street = new StreetRooms(this, riding);
    }).catch(err => console.warn('Street view unavailable',err));
  }
  /** Opens a building's entrance on its facade when someone is at it (outside, or just inside on the street floor) or it
   *  is held open (the world doc doors), and closes it after (people bucketed in 6 m cells every 8th frame). */
  doorsTick(app, dt) {
    this.streetTick(app);
    const W = app.S.world, A = app.agents, P = app.player;
    if (!W || !A) return;
    if (this.doorFrame++ % 8 === 0) {
      const cell = new Map(), key = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
      const add = (x, z) => { const k = key(x, z); (cell.get(k) || cell.set(k, []).get(k)).push(x, z); };
      for (let i = 0; i < A.n; i++) { const c = A.ctx[i]; if (c === -1 || (c >= 0 && (c & 63) === 0)) add(A.rx[i], A.rz[i]); }
      if (P && P.active) add(P.x, P.z);
      this.doorWant.fill(0);
      for (const B of W.buildings) {
        if (!B || B.gone || !B.door || B.idx >= this.doorWant.length) continue;
        const r = (B.rot || 0) * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r), lz = B.d / 2;
        const x = B.x + B.door.x * c + lz * sn, z = B.z - B.door.x * sn + lz * c;
        if (W.doors?.[`${B.idx}:0:entrance`]) { this.doorWant[B.idx] = 1; continue; }
        for (let gx = -1; gx <= 1 && !this.doorWant[B.idx]; gx++) for (let gz = -1; gz <= 1; gz++) {
          const list = cell.get(`${Math.floor(x / 6) + gx},${Math.floor(z / 6) + gz}`);
          if (list) for (let k = 0; k < list.length; k += 2) { const ex = list[k] - x, ez = list[k + 1] - z; if (ex * ex + ez * ez < 3.2) { this.doorWant[B.idx] = 1; break; } }
          if (this.doorWant[B.idx]) break;
        }
      }
    }
    let changed = false;
    for (let b = 0; b < this.doorT.length; b++) {
      const want = this.doorWant[b], t = this.doorT[b];
      if (t === want) continue;
      this.doorT[b] = want > t ? Math.min(1, t + dt * 2.4) : Math.max(0, t - dt * 1.8);
      const v = Math.round(this.doorT[b] * 255);
      if (v !== this.doorOpen[b]) { this.doorOpen[b] = v; changed = true; }
    }
    if (changed) this.doorTex.needsUpdate = true;
  }
  pick(ray, focusB = -1, cutY = 1e9) {
    let best = null;
    const W = this.world.buildings;
    for (let idx = 0; idx < W.length; idx++) {
      const B = W[idx];
      if (!B || B.gone || B.type === 'park') continue;
      let r = ray, hw, hd;
      if (square(B)) { const fp = footprint(B); hw = (fp.x1 - fp.x0) / 2; hd = (fp.z1 - fp.z0) / 2; }
      else {   // turned: test the ray in the building's own frame
        const o = toLocal(B, ray.origin.x, ray.origin.z), a = bRot(B), c = Math.cos(a), s = Math.sin(a), d = ray.direction;
        r = _lray; r.origin.set(o.x + B.x, ray.origin.y, o.z + B.z); r.direction.set(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
        hw = B.w / 2; hd = B.d / 2;
      }
      _box.min.set(B.x - hw, baseOf(B) - 0.5, B.z - hd); _box.max.set(B.x + hw, idx === focusB ? cutY : buildingTop(B) + 0.9, B.z + hd);
      let hit = r.intersectBox(_box, _hit);
      if (!hit) continue;
      if (r !== ray) { const w = toWorld(B, hit.x - B.x, hit.z - B.z); hit = _hit.set(w.x, hit.y, w.z); }
      const d = hit.distanceTo(ray.origin);
      if (!best || d < best.d) best = { b: idx, d, point: hit.clone() };
    }
    return best;
  }
  setHover(b) { this.uni.uHoverB.value = b; }
  setSel(b) { this.uni.uSelB.value = b; }
  /** The selected and the hovered building drawn alone, for their outline (render/outline.js): its chunk's meshes
   *  through a mask material that keeps only its own triangles (aB), cut where it is looked into as the facade is. */
  outlineDraw(draw) {
    // (the building looked into is open already — its floor controls say so: never outlined, picked or hovered)
    const open = GU.uFocusB.value, sel = this.uni.uSelB.value === open ? -1 : this.uni.uSelB.value, hov = this.uni.uHoverB.value === open ? -1 : this.uni.uHoverB.value;
    this.masks ??= { sel: { mat: maskMatB(), list: [] }, hov: { mat: maskMatB(), list: [] } };
    for (const [b, M] of [[sel, this.masks.sel], [hov === sel ? -1 : hov, this.masks.hov]]) {
      const B = b >= 0 ? this.world.buildings[b] : null, c = B && !B.gone && B.type !== 'park' ? this.chunks.get(this.chunkKey(B)) : null;
      if (!c) continue;
      M.mat.uniforms.uB.value = b;
      // (round it: its footprint turned any way, awnings and signs out from it, from its ground to over its roof)
      const r = Math.hypot(B.w || 20, B.d || 20) / 2 + 4, y0 = floorAt(B, 0) - 1;
      (M.box ??= new THREE.Box3()).min.set(B.x - r, y0, B.z - r); M.box.max.set(B.x + r, floorAt(B, B.floors || 1) + 12, B.z + r);
      c.forEach((src, n) => {
        let m = M.list[n];
        if (!m) { m = M.list[n] = new THREE.Mesh(src.geometry, M.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; }
        m.geometry = src.geometry; m.matrixWorld.copy(src.matrixWorld);
        draw(m, M === this.masks.sel, M.box);
      });
    }
  }
  /** The floor of building B that height y (m, world) is on: a tap on its outside picks that floor. */
  floorOf(B, y) {
    if (B.salon || B.partsHall) return y < floorAt(B, 1) ? 0 : 1;
    return Math.max(0, Math.min(B.floors - 1, Math.floor((y - floorAt(B, 0)) / FLOOR_H)));
  }
  /** Lights floor f of building b (null or -1: none) as picked, or as the one under the pointer (hover). */
  setFloor(b, f, hover = false) {
    const v = this.uni[hover ? 'uFloorHov' : 'uFloorSel'].value, B = b >= 0 ? this.world.buildings[b] : null;
    if (!B || f === null || f === undefined || f < 0 || B.type === 'park') { v.set(-1, 0, 0, 0); return; }
    v.set(b, floorAt(B, f) + (f === 0 ? -0.6 : 0.02), floorAt(B, f + 1) - 0.02, 1);
  }
  update(night) {
    const e = 0.12 + 1.15 * night;
    this.atlas.mat.emissiveIntensity = e; this.signMat.emissiveIntensity = e;
  }
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
