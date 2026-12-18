// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { heatAt,VOLCANO } from '../../../shared/ocean-basins.js';

// Named provinces are the strongest landscape influences. Biological
// ranges overlap at their edges; numbers shown to players are real metres.
export function habitat(x,z,d) {
  if(d<17)return null;
  const shoal=Math.cos(x*.043+z*.022);
  if(d < 36+4*shoal)return shoal>-.42?'Titan kelp':'Shadow banks';
  const bank=Math.sin(.021*x+.005*z+1.41*Math.cos(z*.013))+.62*Math.cos(.027*z-.009*x);
  if(d < 60+6*bank)return bank<-.6?'Sea fan terraces':'Prism gorge';
  const shelf=Math.sin(.019*z+.017*x)+.57*Math.cos(.023*x-.012*z);
  if(d < 82+6*shelf)return bank>.47?'Sea fan terraces':'Blue escarpment';
  if(d < 139+11*bank)return shelf>-.12?'Lantern gardens':'Midnight rift';
  if(d < 183+6*shelf)return 'Pale silt plain';
  if(d < 246+12*bank)return shelf>.22?'Glass sponge basin':'Black coral walls';
  if(d < 284+8*shelf)return 'Manganese flats';
  if(heatAt(x,z,d)>.26)return 'Caldera fields';
  return d<318+19*bank?'Knife-edge canyon':'Cold basin';
}

export const thermalGLSL=/* glsl */`
const vec2 crownXZ=vec2(${VOLCANO.x}.0,${VOLCANO.z}.0);
float caldera(vec3 p,float depth){
  if(depth<=300.)return 0.;
  vec2 r=vec2(.8*p.x+.6*p.z,.8*p.z-.6*p.x)/448.;
  uvec2 i=uvec2(ivec2(floor(r)));
  uint h=i.x*0x9e3779b1u ^ i.y*0x85ebca77u ^ 0x27316b93u;
  h=(h^(h>>16u))*0x7feb352du;
  h=h^(h>>15u);
  float cone=1.-smoothstep(23.,43.,length(p.xz-crownXZ));
  vec2 ab=fract(r)-.31-.00149*vec2((h>>3u)&255u,(h>>11u)&255u);
  float a=ab.x+(float((h>>19u)&15u)-7.5)*.048*ab.y;
  float b=ab.y+1.65*a*a-.026;
  float ring=(a*a*11.+b*b*24.)*(1.38-.042*float((h>>23u)&15u));
  float pocket=(h&7u)==0u?0.:1.-smoothstep(.37,1.03,ring);
  return smoothstep(300.,324.,depth)*max(pocket,cone);
}
`;
