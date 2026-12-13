// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One mipmapped luminance atlas for the whole city. Top half: 8 domestic and 8 commercial bays.
// Bottom half: repeating skyline used for a soft, view-dependent reflection, not a second scene render.
import * as THREE from 'three';

let atlas;
export function windowLight() {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const p = c.getContext('2d');
  const rect = (color, x, y, w, h) => {
    p.fillStyle = color;
    p.fillRect(x, y, w, h);
  };
  function grad(x, y, w, h, a, b) {
    const g = p.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    rect(g, x, y, w, h);
  }
  for (let i = 0; i < 16; i++) {
    const shop = i > 7,
      v = i % 8;
    p.save();
    p.translate(v * 128, shop ? 256 : 0);
    p.scale(1, 2);
    p.beginPath();
    p.rect(0, 0, 128, 128);
    p.clip();
    grad(0, 0, 128, 128, '#484848', '#b5b5b5');
    grad(16, 19, 96, 91, '#fafafa', '#737373');
    grad(0, 104, 128, 24, '#595959', '#292929');
    rect('#494949', v % 2 ? 83 : 24, 34, 23, 33);
    rect('#bcbcbc', v % 2 ? 85 : 26, 36, 19, 29);
    if (shop) {
      for (let k = 0; k < 3; k++) {
        rect('#474747', 7, 61 + 14 * k, 114, 2);
        for (let j = 0; j < 10; j++) if ((j + k + v) % 4) rect((j + v) % 3 ? '#666' : '#999', 10 + j * 11, 53 + 14 * k, 7, 8);
      }
      rect('#333', 0, 91, 128, 17);
    } else {
      rect('#373737', v % 2 ? 12 : 68, 76, 45, 32);
      if (v % 3 === 0) for (let k = 0; k < 5; k++) rect('#999', 20 + 5 * k, 67 - k, 4, 9 + k);
      for (const x of [0, 104]) for (let j = 0; j < 6; j++) rect(j % 2 ? '#828282' : '#a2a2a2', x + j * 4, 0, 4, 108);
    }
    const x = shop ? 38 + 7 * (v % 5) : v % 2 ? 43 : 83,
      y = shop ? 27 : 54;
    const light = p.createRadialGradient(x, y, 1, x, y, 42);
    light.addColorStop(0, '#fff');
    light.addColorStop(1, '#ffffff00');
    rect(light, 0, 0, 128, 128);
    rect('#444', x, 0, 1, y);
    rect('#fff', x - (shop ? 23 : 9), y, shop ? 46 : 18, shop ? 3 : 7);
    const a = v % 2 ? 100 : 29;
    rect('#313131', a - 6, 86, 12, 15);
    for (let k = 0; k < 7; k++) {
      p.beginPath();
      p.ellipse(a + Math.sin(k * 4) * 6, 82 - k * 2, 3, 10, k - 3, 0, Math.PI * 2);
      p.fillStyle = k % 2 ? '#454545' : '#282828';
      p.fill();
    }
    p.restore();
  }
  grad(0, 512, 1024, 512, '#8a8a8a', '#fafafa');
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < 32; k++) {
      const x = k * 32,
        y = 790 + j * 61 - Math.floor((Math.sin(k * 121.7 + j) * 0.5 + 0.5) * 112);
      rect(j ? '#363636' : '#757575', x, y, 32, 1024 - y);
      for (let r = y + 4; r < 951; r += 9) for (let u = x + 3; u < x + 30; u += 7) rect((u + r) % 13 ? '#575757' : '#bcbcbc', u, r, 4, 4);
    }
  grad(0, 944, 1024, 80, '#444', '#888');
  atlas = new THREE.CanvasTexture(c);
  atlas.wrapS = THREE.RepeatWrapping;
  return atlas;
}

// Facade coordinates increase to the viewer's right. Project the view ray onto a virtual back wall.
// Explicit mip level: no derivatives across a window edge, a blind, or two different room tiles.
export const WINDOW_LIGHT = /* glsl */ `
    float detail = 1.0 - smoothstep(0.036,0.116,fw);
    if (detail > 0.0) {
      vec3 eye = normalize(cameraPosition - vWP);
      float side = dot(eye.xz,vec2(vOut.z,-vOut.x));
      float facing = max(0.0,dot(eye,vOut));
      float grazing = 1.0-facing;
      float px = max(fw,0.0001);
      vec2 size = vec2(ww,head-sill);
      vec2 uv = vec2(cx,fy-sill);
      if(isDoor){size=vec2(vDoor.y+0.2,2.5);uv=vec2(u-vDoor.x,fy);}
      if(isStore){size=vec2(3.06,2.55);uv=vec2(mod(u-0.5,3.3)-1.77,fy-0.3);}
      uv.x+=size.x*.5;
      vec2 edge=min(uv,size-uv);
      vec2 ray=vec2(side,eye.y)/max(.38,facing);
      vec2 inner=uv-.135*ray;
      vec2 bevel=min(inner,size-inner);
      float lip=min(bevel.x,bevel.y);
      float cavity=smoothstep(.04-px,.075+px,lip);
      float shade=mix(.46,1.0,smoothstep(.025,.24+px,min(edge.x,size.y-uv.y)));
      vec2 back=clamp((uv-.36*ray)/size,.025,.975);
      float tile=isStore||isDoor?floor(mod(floor(u/3.3)+vB,8.0)):floor(wid*8.0);
      vec2 roomUV=vec2((tile+back.x)*.125,(isStore||isDoor||vS.w<.5?.5:.75)+back.y*.25);
      float level=clamp(log2(px*106.0),0.0,5.0);
      float room=textureLod(uWindow,roomUV,level).r;
      vec2 skyline=vec2(.47*side+dot(vWP.xz,vec2(vOut.z,-vOut.x))*.0035+vK*.23,clamp(.227-eye.y*.38,.04,.48));
      float city=textureLod(uWindow,skyline,level+.65).r;
      float sky=city*city;
      float sheen=.28+.58*grazing*grazing+.12*uWet;
      vec3 reflected=mix(vec3(.16,.25,.31),vec3(.36,.54,.73),sky)*sky;
      vec3 light=reflected*(1.0-.91*uNight)*sheen;
      vec3 deep=vGC*(.22+room*.52)+vec3(.12,.095,.068)*room*room;
      if (blind>.5) {
        float slat=1.0-.27*pulseAA(fy*13.0,.0,.24,px*13.0);
        deep=vec3(.39,.35,.29)*slat;
        room=.63*slat;
      }
      float openGap=0.0;
      if (isDoor) {
        float d=abs(u-vDoor.x)-doorSlide;
        deep += vec3(.09,.12,.13)*room;
        openGap=1.0-step(0.0,d);
        if(openGap>.5){frameM=0.0;light=vec3(0.0);deep=vec3(.46,.41,.32)*room;}
      } else if(isStore){
        frameM=max(frameM,1.0-smoothstep(.025,.045+px,abs(fy-2.16)));
      } else if(sty==1||sty==4||sty==5) {
        float sash=min(abs(uv.y-size.y*.62),abs(cx)*1.35);
        frameM=max(frameM,(1.0-smoothstep(.016,.032+px,sash))*detail);
      }
      vec3 reveal=mix(vTC,wall,.28)*(.28+.4*step(uv.y,.12));
      paneCol=mix(paneCol,mix(reveal,deep*shade,cavity),detail);
      paneE=mix(paneE,(paneE*(.12+.97*room*room)+light)*shade*cavity,detail);
      paneM=mix(paneM,.32+.28*grazing,detail);
      paneR=mix(paneR,.09+(1.0-cavity)*.55,detail);
    }
`;
