// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single travelling surge, evaluated in metres at the plant, not in
// each instance's randomly rotated frame. Only the tiny trailing flutter
// uses an individual leaf's phase. Shared with the shoreline grass pass.
export const meadowFlow = /* glsl */`
vec2 meadowFlow(vec2 bed,vec4 wind,float time,float height,float seed){
  vec2 tide=vec2(.81,-.59)+wind.xz*(.62/(1.5+length(wind.xz)));
  vec2 along=normalize(tide),across=vec2(-along.y,along.x);
  float wave=time*1.21-dot(bed,vec2(.42,-.31))-.74*height;
  float surge=.54+.20*sin(wave)+.072*sin(1.68*wave-.42);
  float turn=.109*sin(.51*time+dot(bed,vec2(.056,.081))-.28*height);
  float flutter=.034*height*sin(2.98*time-4.6*height+seed);
  return along*(surge+flutter)+across*(turn+flutter);
}
`;

// Neighbouring blades share the long swell. The tips trail the stipe;
// short eddies and a passing diver disturb only the flexible tissue.
// Work in metres so rotating an instance cannot reverse its current.
export const bend = /* glsl */`
  vec3 anchor=(m*vec4(p,1.)).xyz;
  vec3 delta=anchor-diver;
  float wash=1.-smoothstep(.21,1.88,length(delta));
  float reach=length(m[1].xyz);
  vec2 offset;
  bool leaf=style==1 || style==12 || style==17;
  if(leaf){
    float tip=style==17?tissueP.y:w;
    float seed=style==17?tissueP.z*6.28:rhythm.x;
    vec2 flow=meadowFlow(anchor.xz,uBreeze,clock,tip,seed);
    float bow=style==17?.94:style==12?.21:.34;
    offset=w*min(3.1,bow*reach)*flow;
  }else{
    float phase=.57*clock+dot(anchor.xz,vec2(.23,-.28))-.13*anchor.y-w;
    vec2 current=vec2(.24+.61*sin(phase),-.17+.43*cos(.77*phase+.12*anchor.z));
    current+=uBreeze.xz*(.37/(2.+uBreeze.w))*exp(-.041*max(0.,sea-anchor.y));
    current+=.105*vec2(sin(a-4.*w),cos(1.4*a-2.8*w));
    offset=w*min(3.1,(style==16?.046:.176)*reach)*current;
  }
  offset+=w*wash*min(.86,(leaf?.085:.38)*reach)*delta.xz/max(.43,length(delta.xz));
  // A contacted anemone withdraws into its cup. Keep its base attached.
  if(style==2)p.y*=1.-.57*w*toucher;
  if(style==15)p.y*=1.-.14*w*toucher;
  p.y-=sign(p.y)*.5*dot(offset,offset)/max(.14,abs(p.y)*reach*reach);
  vec2 localBend=vec2(dot(m[0].xz,offset),dot(m[2].xz,offset));
  localBend/=max(vec2(.0001),vec2(dot(m[0].xz,m[0].xz),dot(m[2].xz,m[2].xz)));
  // The patch's shear follows the sand at the roots, not at free tips.
  if(style==17)p.y-=dot(vec2(m[0].y,m[2].y),localBend)/max(.001,reach);
  p.xz+=localBend;
  bentNormal.y-=dot(bentNormal.xz,localBend)/max(.31,abs(p.y));
`;

// Longitudinal fibres travel with the blade. Sine phase follows curved,
// forked leaves in rest space, independent of the current and the light.
export const bladeRelief = /* glsl */`
vec2 blade(vec3 p) {
  float px=length(fwidth(p));
  float broad=1.-smoothstep(.012,.063,px);
  float fine=1.-smoothstep(.004,.018,px);
  float rib=dot(p.xz,vec2(23.,17.))+1.14*sin(4.6*p.y+.8*sin(8.*p.z));
  float fibre=sin(rib*4.1+.61*sin(37.*p.x-6.1*p.y));
  float fold=sin(rib);
  float vein=smoothstep(.43,.98,fibre)*fine;
  return vec2(.0032*fold*broad+.00064*vein,1.+.14*fold*broad+.11*vein);
}
`;

// Coordinates follow the leaf from sheath to tip, so the central rib,
// fine parallel venation and worn margins never slide over the ribbon.
export const ribbonRelief = /* glsl */`
vec2 blade(vec3 leaf){
  float s=leaf.x,t=leaf.y;
  float px=fwidth(s);
  float fine=1.-smoothstep(.07,.29,px);
  float detail=1.-smoothstep(.22,.98,px);
  float rib=(1.-smoothstep(.026,.148,abs(s)))*detail;
  float margin=smoothstep(.8,.98,abs(s))*detail;
  float strands=cos(s*24.+.51*sin(t*7.+leaf.z*8.))*fine;
  float speck=sin(s*15.+leaf.z*31.)*cos(t*49.+leaf.z*6.);
  float fleck=smoothstep(.69,.94,speck)*fine*smoothstep(.37,.92,t);
  return vec2(.00083*rib+.00013*strands-.00023*margin,
    1.+.37*rib+.21*margin+.092*strands-.29*fleck);
}
`;

export const tissue = /* glsl */`
  float lightLeak=pow(max(0.,dot(-eye,uWetSun.xyz)),3.);
  float back=(.25+.75*abs(dot(n,uWetSun.xyz)))*(.24+lightLeak);
  float wrap=.079+sun*max(.0,.73+1.25*lace)+.36*lampLight;
  c+=paint*wrap*(.34*edge+.23*back);
  // Soft transmission through the lamina becomes strongest looking
  // along the light direction, revealing thin curled edges.
  if(style==12 || style==1 || style==17) {
    float transmitted=smoothstep(.12,.94,lightLeak+.24*edge);
    c+=vec3(.64,.98,.36)*sqrt(max(paint,vec3(0.)))*sun*transmitted*(.36+.7*edge);
  }
  c+=sqrt(max(vec3(0.),paint))*vec3(.2,.46,.42)*glow*(.48+.84*edge);
`;

// A second section through each facet follows the refracted view vector.
// Absorption, inclusions and polished edges stay separate from the host
// rock. Opaque depth avoids sorting problems with stacked crystal faces.
export const quartz = /* glsl */`
  // Water -> quartz, not air -> quartz. A second, tilted growth plane
  // beneath the polished face shifts relative to its rim as we swim by.
  vec3 refracted=refract(-eye,n,.866);
  float angle=clamp(dot(n,eye),.0,1.);
  vec3 inside=P+refracted*(.092+.14*(1.-angle));
  vec2 plane=inside.xz+inside.y*vec2(.77,-.56);
  vec4 cloud=bedNoise(plane*2.3);
  vec2 slope=vec2(dot(inside.xz,vec2(.72,.43)),inside.y-.31*inside.x);
  vec4 inclusion=bedNoise(slope*vec2(2.9,6.8)+.34*cloud.gb);
  float growth=slope.y+.32*slope.x+.058*cloud.r+.021*inclusion.r;
  float px=length(fwidth(inside));
  float strata=sin(growth*36.+.96*cloud.a);
  // Discontinuous growth episodes leave broken zones, not a regular
  // ladder across the entire crystal and its neighbours.
  float zone=smoothstep(.44,.99,strata)*smoothstep(-.14,.36,cloud.g+.65*inclusion.b)
    *(1.-smoothstep(.018,.076,px));
  float fracture=abs(inclusion.g+.23*cloud.g+.13*inclusion.b);
  float crack=(1.-smoothstep(.003,.036+1.8*px,fracture))*smoothstep(-.16,.32,cloud.a+.46*inclusion.a)
    *(1.-smoothstep(.004,.026,px));
  vec3 reflected=reflect(-eye,n);
  float window=smoothstep(.16,.96,reflected.y);
  vec3 skyTint=mix(vec3(.05,.18,.31),vec3(.61,.83,.96),window);
  float sheen=.009+.991*pow(edge,5.);
  float geometry=dot(-reflected,vec3(-.49,.82,.23));
  vec3 tint=mix(paint,paint.brg*vec3(.84,.88,.94),.25*habit.y);
  float facet=.72+.34*geometry+.38*cloud.b+.24*inclusion.b+.11*zone;
  vec3 transmittance=exp(-max(vec3(0.),1.-tint)*(.34+1.4*(1.-angle)));
  vec3 core=(tint+.025*vec3(.46,.72,1.))*(.15+.55*lampLight+.92*glow)*max(.12,facet);
  core+=(.22*crack+.042*zone)*vec3(.62,.81,1.)*(.24+glow+.62*lampLight);
  core*=.54+transmittance;
  core+=skyTint*(sheen+.21*window)*(.31+.64*lampLight+.33*sun);
  core+=vec3(.83,.93,.98)*(1.57*lampLight*pow(lampGlint,125.)+.79*sun*pow(highlight,98.));
  c=mix(c,core,habit.x);
`;
