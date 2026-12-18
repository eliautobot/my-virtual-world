// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pulse UV from the Blender meshes: an influence and an appendage code.
// The phase is integrated by the school, so turns and quick bursts do not
// restart a tail beat. All members of a species share a single instanced draw.
export const strokes=/* glsl */`
float part=floor(uv1.y*16.+.5), flex=uv1.x;
float effort=rhythm.z;
float slow=sin(.91*clock+rhythm.x);
vec3 bentNormal=normal;
float gloss=.09;
if(style==3 || style==8){
  float s=clamp(.48-p.z,0.,1.);
  float k=style==8?5.9:2.75;
  float bend=a-k*s;
  float drive=.045+.18*effort;
  if(style==8)drive=.17+.06*effort;
  float bendY=sin(bend)*s*s-.088*sin(a)*(.5-s);
  float curve=.245*response.x*s*s;
  float tail=drive*bendY+curve;
  float jaw=smoothstep(.29,.47,p.z)*(1.-smoothstep(-.043,.014,p.y));
  p.y-=jaw*response.y*.069;
  p.z-=curve*curve*.68;
  float turn=drive*(2.*s*sin(bend)-k*s*s*cos(bend)+.088*sin(a));
  turn+=.49*response.x*s;
  // A sideways sweep also turns the scales and draws the tail inward.
  p.z+=(p.x+.5*tail)*turn;
  p.x+=tail;
  bentNormal=vec3(normal.x-turn*normal.z,normal.y,normal.z+turn*normal.x);
  if(part==1.) {
    float stroke=sin(a*.72+sign(p.x)*.61);
    p.x+=sign(p.x)*flex*(.041*stroke-.038*effort);
    p.y+=flex*.057*cos(a*.72);
    p.z+=flex*(.027*stroke-.039*effort);
    p.y+=flex*response.x*.057*sign(position.x);
  }
  if(part==2.)p.x+=flex*.019*cos(bend+.8);
  if(part==3.)p.x+=sign(p.x)*flex*.006*(1.+sin(a*.47));
  p.y+=.006*slow;
  p.x*=1.+.056*response.y*smoothstep(.07,.19,p.z)*(1.-smoothstep(.24,.32,p.z));
  gloss=part==7.?.64:.24;
} else if(style==4) {
  float glide=smoothstep(-.71,.46,slow);
  float beat=a-1.95*abs(p.x)+2.1*p.z;
  float amp=.11+.18*glide+.071*effort;
  p.y+=.115*flex*response.x*sign(p.x)+amp*flex*sin(beat)+.048*flex*flex;
  bentNormal.x-=sign(p.x)*normal.y*amp*(1.61*sin(beat)-1.95*flex*cos(beat));
  if(part==4.){p.x+=.12*flex*sin(a*.67-flex*4.);p.y+=.063*flex*sin(a-flex*3.);}
  gloss=.19;
} else if(style==5) {
  float pulse=pow(.5+.5*sin(a),3.);
  if(part<4.){
    p.xz*=1.+flex*(.065-.19*pulse);
    p.y+=.087*pulse*(1.-flex)-.033*flex*pulse;
  }else{
    float lag=a-flex*4.+p.x*5.;
    p.x+=flex*(.091*cos(lag)+.086*slow);
    p.z+=flex*.069*sin(lag+p.z*4.);
    p.y+=flex*.066*sin(lag);
  }
  gloss=.38;
} else if(style==6) {
  float side=sign(p.x);
  float stepAngle=a+side*1.62+part*2.68;
  if(part>0. && part<5.){
    p.y+=flex*.092*max(0.,sin(stepAngle));
    p.x+=flex*.11*cos(stepAngle);
    p.z+=flex*.057*sin(stepAngle+1.8);
  }else if(part==5. || part==6.){
    float pick=.5+.5*cos(.46*a+side*1.7);
    p.y+=flex*(.105*effort-.097*pick);
    p.x-=flex*side*.057*pick;
    if(part==6.)p.y+=flex*.081*sin(a+side);
  }else if(part==8.)p.x+=flex*.078*sin(a+.51*side);
  gloss=.17;
} else if(style==7) {
  float jet=pow(.5+.5*cos(a),4.);
  if(part==1.)p.y+=.061*flex*sin(a*2.4+p.z*16.);
  if(part==2.)p.xy*=1.+flex*response.y*.41;
  if(part==2.)p.xy+=flex*vec2(.096*sin(a-flex*4.),.053*cos(a-flex*3.+p.x*9.));
  if(part==0.)p.xy*=1.-.108*jet;
  p.z+=.061*jet;
  gloss=.28;
}
pigment=color;
inkUV=uv;
// Code 7 is a reflective eye glint on fish, not a light source.
glow=style==5?(part==7.?.45:.31):0.;
surfaceGloss=gloss;
`;

export const pearlescence=/* glsl */`
// The painted scale rows, pale ray ocelli and stripes are already
// filtered with the atlas. Their guanine reflects more than dark pigment.
// Let these markings modulate a single highlight rather than adding a
// second sun and a camera-locked hotspot over every animal.
float pearl=smoothstep(.16,.81,dot(coat,vec3(.23,.55,.22)));
float gloss=surfaceGloss;
vec3 film=vec3(.79,.91,1.);
if(style==3 || style==8){
  gloss*=.76+.71*pearl;
  film=mix(vec3(.99,.86,.74),vec3(.43,.94,1.),smoothstep(.08,.78,edge));
} else if(style==4){
  gloss*=.72+.41*pearl;
} else if(style==6){
  gloss*=.68+.25*pearl;
}
vec3 c=animalSkin(P,n,eye,depth,d,paint,gloss,film);
if(style==8)c+=paint*.28*smoothstep(.14,.53,paint.g-paint.r);
if(style==5){
  // Radial canals meet at the bell crown, not on the tentacle tips.
  // Fade towards the centre before adjacent canals become subpixel.
  float reach=length(uvR);
  float width=length(fwidth(uvR));
  float bell=smoothstep(.07,.19,reach)*(1.-smoothstep(.37,.44,reach));
  float fade=1.-smoothstep(.17,.39,width/max(.01,reach));
  float canals=smoothstep(.61,1.,cos(12.*atan(uvR.y,uvR.x+.00001)));
  float rim=pow(edge,1.65);
  c=mix(c,waterColor,.29*(1.-rim))+vec3(.31,.85,1.)*(.25*rim+.096*bell*fade*canals);
}
`;
