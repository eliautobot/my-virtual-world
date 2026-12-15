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
glow=part==7.?.45:style==5?.31:style==8?.067:0.;
surfaceGloss=gloss;
`;

export const pearlescence=/* glsl */`
vec3 wet=normalize(uWetSun.xyz+.001+eye);
float fres=pow(edge,3.);
float glint=pow(max(0.,dot(n,wet)),48.)*sun;
float pearl=pow(max(0.,dot(n,eye)),17.)*beam;
c+=surfaceGloss*(vec3(.84,.96,1.)*glint*2.+vec3(.17,.43,.57)*(fres+.27*pearl));
if(style==5){
  // A gelatinous rim, not an alpha plane that the sea can overwrite.
  float rim=pow(edge,1.65);
  c=mix(c,waterColor,.29*(1.-rim))+.25*rim*vec3(.31,.85,1.);
}
`;
