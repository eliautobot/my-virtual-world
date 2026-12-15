// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Batch all supports into the existing bridge draw. Only the individual
// concrete parts are water solids — never the deck, the rails or the gaps.
import * as THREE from 'three';

const concrete = new THREE.Color('#b7b3a9'), shadow = new THREE.Color('#777772');
const base = new THREE.Color('#858782'), damp = new THREE.Color('#626b62');
const trim = new THREE.Color('#98978e'), joint = new THREE.Color('#474948');
const segments = 32;

export function buildFoundations(builder, piers, waterDepth) {
  const solids = [];
  for (const p of piers) {
    const { x, z, nx, nz, hw, hd, top, bottom, kind } = p;
    if (p.round) {
      roundPier(builder, p, waterDepth ? p.bed + waterDepth(x,z) : -Infinity);
    } else {
      const seam = kind === 'cap' ? bottom + .054 : top - .22;
      builder.pier(p, hw, hd, top, seam, concrete);
      builder.pier(p, hw, hd, seam, bottom, trim);
      // Close the soffit (also visible between columns).
      const point = (u,v) => [x + nx*u - nz*v, bottom, z + nz*u + nx*v];
      const corners = [point(-hw,-hd),point(hw,-hd),point(hw,hd),point(-hw,hd)];
      for (const i of [0,1,2,0,2,3]) builder.vc(...corners[i],0,-1,0,shadow);
    }
    solids.push({ bridge: kind, centre: [x, (top+bottom)/2, z],
      radius: [hw, (top-bottom)/2, hd], yaw: p.round ? 0 : Math.atan2(-nz,nx) });
  }
  return solids;
}

// A stepped pile cap on the bed, a water-stained shaft and a flared
// capital with a recessed bearing. Sides share normals, lips have sharp edges.
function roundPier(builder, p, water) {
  const { x, z, hw: r, top, bottom } = p, h = top - bottom;
  const collar = Math.min(.21, h * .24), bevel = Math.min(.055, .08*h);
  const profile = p.kind === 'footing' ? [
    [bottom,r,base], [top-bevel,r,base], [top,r-bevel,trim], [top,0,trim]
  ] : [
    [bottom,r,shadow], [top-collar,r,concrete],
    [top-.46*collar,r+.12,trim], [top-.18*collar,r+.12,concrete],
    [top-.18*collar,r,joint], [top,r,joint]
  ];
  if (p.kind === 'column') {
    const line = [];
    for (const [dy, colour] of [[-.18,shadow],[.035,damp],[.105,trim],[.22,concrete]]) {
      if (water+dy > bottom && water+dy < top-collar) line.push([water+dy,r,colour]);
    }
    profile.splice(1,0,...line);
  }
  const vertex = (i, [y, radius, colour], radial, up) => {
    const angle = i * Math.PI * 2 / segments, a = Math.sin(angle), b = Math.cos(angle);
    builder.vc(x + a*radius, y, z + b*radius, a*radial, up, b*radial, colour);
  };
  for (let k=1; k<profile.length; k++) {
    const a=profile[k-1], b=profile[k], dy=b[0]-a[0], dr=b[1]-a[1], length=Math.hypot(dy,dr);
    for (let i=0; i<segments; i++) {
      const v = (j,row) => vertex(j,row,dy/length,-dr/length);
      v(i,a); v(i+1,a); v(i+1,b);
      if (b[1]) { v(i,a); v(i+1,b); v(i,b); }
    }
  }
}

// World-scale aggregate and streaks, without adding a texture sampler.
// Filter out both the grain and the formwork seams in distant views.
export function concreteFinish(material) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.vertexShader = 'varying vec3 vConcrete;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vConcrete = position;');
    shader.fragmentShader = /* glsl */`
      varying vec3 vConcrete;
      float mixStone(vec3 p) {
        p=fract(p*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float cement(vec3 p) {
        vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        vec3 a=vec3(1.,0.,0.), b=a.yxz, c=a.yzx;
        return mix(mix(mix(mixStone(i),mixStone(i+a),f.x),mix(mixStone(i+b),mixStone(i+b+a),f.x),f.y),
          mix(mix(mixStone(i+c),mixStone(i+c+a),f.x),mix(mixStone(i+c+b),mixStone(i+c+a+b),f.x),f.y),f.z);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      float px=length(fwidth(vConcrete));
      float stain=cement(vConcrete*vec3(5.,.72,5.));
      float grain=cement(vConcrete*58.);
      float mixC=.91+.16*cement(vConcrete*1.72);
      mixC+=(stain-.5)*.19*(1.-smoothstep(.05,.24,px));
      mixC+=(grain-.5)*.35*(1.-smoothstep(.008,.027,px));
      float joint=abs(fract(vConcrete.y/1.2)-.5)*1.2;
      mixC-=.17*(1.-smoothstep(.001,.006+px,joint))*(1.-smoothstep(.006,.035,px));
      diffuseColor.rgb*=mixC;
    `);
  };
  material.customProgramCacheKey = () => 'wet-bridge-concrete-v1';
  return material;
}
