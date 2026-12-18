// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Metres in world space, not mesh UVs: the same seams cross a slope, its
// ledges and the cave shell. Near-field geometry follows the same folds.
import { bedForm } from './bed-form.js';
export const geology = /* glsl */`
${bedForm}
vec4 bedNoise(vec2 q) {
  #ifdef GD_NTEX
    vec2 f=fract(q);
    return textureLod(uGNoise,(mod(floor(q),256.)+f*f*(3.-2.*f)+.5)/256.,0.)-.5;
  #else
    // Ground's arithmetic fallback when texture noise is switched off.
    return vec4(gNoise(q),gNoise(q+71.),gNoise(q-29.),gNoise(q+131.))-.5;
  #endif
}
// Hardware filtering of RGBA8 can advance a whole byte at a time.
// That is visible in derivatives of metre-scale displacements at arm's
// length. Only for the broad layers interpolate the four texels in float.
vec4 bedMacro(vec2 q,float px) {
  #if defined(GD_NTEX) && !defined(GD_LITE)
    if(px<.014){
      ivec2 i=ivec2(mod(floor(q),256.));
      ivec2 j=(i+1)&255;
      vec2 f=fract(q);
      f=f*f*(3.-2.*f);
      vec4 a=mix(texelFetch(uGNoise,i,0),texelFetch(uGNoise,ivec2(j.x,i.y),0),f.x);
      vec4 b=mix(texelFetch(uGNoise,ivec2(i.x,j.y),0),texelFetch(uGNoise,j,0),f.x);
      return mix(a,b,f.y)-.5;
    }
  #endif
  return bedNoise(q);
}
// Work in world metres, not screen derivatives. Cap the steepest slopes
// at grazing angles, without reducing contrast in the rest of the surface.
vec3 bedNormal(vec3 n,vec3 gradient){
  vec3 tangent=gradient-n*dot(gradient,n);
  return normalize(n-tangent/max(1.,length(tangent)*.89));
}
struct Bed { vec3 colour; vec3 slope; float ember; float polish; };
// Distance to the boundary between the two nearest chilled lobes of
// pillow basalt. Small-scale chipping will distort the edges, not move
// the solid rock along with the incandescent material underneath it.
vec3 pillows(vec2 q) {
  vec2 f=fract(q), cell=floor(q);
  float first=8., second=8.;vec2 one=vec2(0.),two=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 k=vec2(float(i),float(j));
    vec3 a=fract((cell+k).xyx*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+33.33);
    vec2 p=k+.1+.8*fract((a.xx+a.yz)*a.zy)-f;
    float d=dot(p,p);
    if(d<first){second=first;two=one;first=d;one=p;}
    else if(d<second){second=d;two=p;}
  }
  return vec3(one/max(.001,sqrt(first))-two/max(.001,sqrt(second)),sqrt(second)-sqrt(first));
}
vec3 incandescence(float e) {
  return e*vec3(1.25,.046+.41*smoothstep(.25,2.54,e),.008+.094*smoothstep(1.4,2.93,e));
}
Bed outcrop(vec3 p,vec3 n,float depth,float px,float hot,float daylight,float time) {
  // Two oblique planes. A folded bedding plane cuts through the mass
  // rather than stretching a top-down pattern down the cavern walls.
  vec2 a=p.xz+vec2(.37,-.18)*p.y;
  vec2 b=vec2(dot(p.xz,vec2(.61,-.79)),p.y+dot(p.xz,vec2(.17,.093)));
  vec4 host=bedMacro(a*.49,px);
  vec4 fold=bedNoise(b*vec2(.67,1.74)+.66*host.xy);
  vec4 flake=bedNoise(a*2.3+.73*fold.zw)*(1.-smoothstep(.13,.32,px));
  vec4 grit=vec4(0.);
  if(px<.11) {
    grit=bedNoise(b*vec2(4.7,8.9)+.43*flake.yz)*(1.-smoothstep(.035,.11,px));
  }
  // Mineral laminae follow the folded rock, cutting across vertical
  // faces. Leave whole runs exposed between breaks in the harder layer.
  float closeRock=1.-smoothstep(.012,.044,px);
  vec4 chips=vec4(0.);
  if(closeRock>0.) chips=bedNoise((a-b.yx)*8.6+.29*grit.xy)*closeRock;
  float layer=b.y+.19*host.r+.11*fold.r+.058*flake.b+.025*grit.a+.012*chips.r;
  float lamina=sin(38.*layer+3.1*fold.b);
  float strata=smoothstep(.28,.97,lamina)*smoothstep(-.21,.27,host.g+.62*flake.r+.74*grit.b)*closeRock;
  // Small weathered facets break up the harder bands, but never
  // modulate the emitted light or the entire lit surface.
  vec4 scale=vec4(0.);
  #ifndef GD_LITE
    if(px<.019) scale=bedNoise((b+.47*a)*25.+.51*chips.ba)*(1.-smoothstep(.006,.019,px));
  #endif
  float facets=abs(chips.r+.33*flake.g+.61*scale.r)-.19;
  float mottling=.63*host.g+.44*fold.b+.39*flake.r+.34*grit.r+.32*chips.g+.31*facets+.19*scale.a;
  // Joint sets cross and taper out. Cooled lips are bevelled on both
  // sides; only intermittent portions of open fractures are incandescent.
  float joint=min(abs(host.r+.27*fold.r+.113*flake.g+.047*grit.g+.014*chips.r),
                  abs(fold.g+.26*flake.b+.071*grit.g+.013*chips.r)+.19*max(0.,host.b));
  float split=(1.-smoothstep(.003,.053+px*.4,joint))*(1.-smoothstep(.055,.23,px));
  float lip=1.-smoothstep(.056,.19,joint);
  // The lighter mineral fills intermittent fractures, not the entire
  // face. Narrow polished margins border the less reflective stone.
  float vein=abs(fold.a+.21*flake.r+.05*grit.a+.011*chips.g);
  float calcite=(1.-smoothstep(.006,.041+px*.55,vein))*
    smoothstep(-.12,.3,host.a+.47*flake.a)*(1.-smoothstep(.023,.12,px));
  float pit=smoothstep(.26,.50,grit.b+.24*flake.a+.45*chips.a+.3*scale.g);
  float up=smoothstep(.39,.97,n.y+.27*flake.r);
  float film=smoothstep(.02,.37,host.b+.5*flake.g+.29*grit.g)*daylight*(.28+.72*up);
  vec3 stone=mix(vec3(.185,.152,.109),vec3(.083,.101,.121),smoothstep(7.,46.,depth));
  stone=mix(stone,vec3(.047,.042,.051),hot);
  stone*=mix(vec3(.78,.87,.97),vec3(1.41,1.1,.87),.5+fold.r);
  stone=mix(stone,mix(vec3(.15,.052,.062),vec3(.065,.112,.039),up),film);
  stone*=mix(vec3(1.),vec3(1.11,1.03,.89),strata);
  stone+=calcite*mix(vec3(.16,.17,.145),vec3(.22,.098,.021),hot);
  // Brass-coloured sulphides collect in rough crusts on vent walls.
  // These inclusions reflect the lamp; only open seams produce light.
  float sulphide=hot*closeRock*smoothstep(.17,.43,grit.a+.52*chips.b+.36*scale.r+.37*flake.g)
    *smoothstep(-.21,.24,fold.a+.74*grit.g);
  stone+=vec3(.28,.163,.042)*sulphide;
  stone*=max(.29,1.+mottling+.23*up)*(1.-.38*pit)*(1.-.56*split-.18*lip);
  vec4 U,V,crack,ledge;
  vec4 mass=rockFold(p,U,V,crack,ledge);
  vec3 slope=mass.xyz;
  // Cut smaller sheets into the exposed faces. Their rims and mineral
  // fill share the very same contour as the recessed channel.
  float small=1.-smoothstep(.004,.023,px);
  if(closeRock>0.){
    vec4 tilt=axisAt(p,vec3(.17,1.,.093));
    vec4 wear=stratum(5.91*U+1.1*V,7.8*tilt+2.8*V+.38*ledge);
    vec4 bands=swellAt(41.*tilt+1.19*wear+1.18*ledge+3.66*V);
    vec4 slip=fissure(bands,.34);
    vec4 chipsAt=stratum(14.3*V+.52*wear-7.6*U,18.2*U+11.6*tilt+4.5*V);
    vec4 rim=fissure(chipsAt+.46*bands,.31);
    slope+=closeRock*(.0091*wear.xyz+.0031*bands.xyz-.0036*slip.xyz)
         +small*(.0038*chipsAt.xyz-.0017*rim.xyz);
    stone*=1.+closeRock*(.28*wear.w+.087*bands.w-.27*slip.w)+small*(.23*chipsAt.w-.13*rim.w);
    stone+=small*.026*rim.w*max(0.,wear.w)*vec3(1.,.97,.76);
    #ifndef GD_LITE
      if(px<.009){
        // Filter along the most compressed axis, including the warp.
        // A narrow flake should disappear before it breaks into dots.
        float closeUp=1.-smoothstep(.0019,.009,px);
        vec4 pits=stratum(61.*U-27.*tilt+.32*wear,51.*V+37.*tilt+.35*chipsAt);
        vec4 run=28.*U-17.*V+.46*wear;
        vec4 strataLine=94.*tilt+21.*V+.68*bands+.28*chipsAt+.105*pits;
        float intact=1.-smoothstep(.19,.62,px*length(strataLine.xyz));
        vec4 seams=stratum(run,strataLine);
        vec4 pores=smoothBank(pits,.19,.94);
        vec4 seamCut=fissure(seams,.54);
        slope+=closeUp*(.0015*pits.xyz-.0023*pores.xyz)
              +intact*(.00126*seams.xyz-.00054*seamCut.xyz);
        stone*=1.+closeUp*(.24*pits.w-.43*pores.w)+intact*(.195*seams.w-.135*seamCut.w);
        // Hard fine inclusions in a different orientation to the main bed.
        if(px<.0037){
          vec4 grainX=153.*U+98.*V-72.*tilt+.28*pits;
          vec4 grainY=161.*tilt-129.*V+46.*U+.35*chipsAt;
          float footprint=px*max(length(grainX.xyz),length(grainY.xyz));
          float resolve=1.-smoothstep(.16,.67,footprint);
          vec4 flint=stratum(grainX,grainY);
          vec4 holes=smoothBank(flint,.29,.91);
          slope+=resolve*(.00045*flint.xyz-.00075*holes.xyz);
          stone*=1.+resolve*(.235*flint.w-.32*holes.w);
        }
      }
    #endif
  }
  stone*=1.-.54*crack.w+.14*ledge.w;
  stone*=max(.49,1.+.18*facets+.26*grit.a+.19*chips.g+.10*scale.r);
  float polish=(.13+.54*calcite+.11*strata+.18*sulphide)*(1.-.87*pit)*(1.-.91*lip);
  float ember=0.;
  if(hot>0. && px<.39){
    vec2 plane=a*vec2(.59,.62)+b*vec2(.15,.39)+.32*host.gb+.26*fold.ba+.096*flake.xy+.026*grit.xz;
    vec3 basalt=pillows(plane);
    float gap=basalt.z;
    float field=hot*(1.-smoothstep(.17,.39,px));
    float dome=smoothstep(.0,.54,gap);
    float jointWidth=max(.01,.044+.16*host.r+.073*fold.b+.15*flake.g);
    float seam=1.-smoothstep(.0,jointWidth+.63*px,gap);
    float spread=1.-smoothstep(.0,.21+jointWidth,gap);
    vec3 across=basalt.x*vec3(.828,.39,.229)+basalt.y*vec3(.026,.39,.606);
    slope+=field*across*(.36+.42*spread)*smoothstep(.0,.029,gap)*(1.-dome);
    stone*=1.+field*(.29*dome-.51*spread);
    // Luminous breaches gather on a few active runs, with dark islands
    // of quenched crust. Mobile and desktop share the same fixed seams.
    vec4 run=bedNoise(.41*plane+.67*host.ga);
    float feed=smoothstep(-.17,.24,run.r+.46*host.a+.28*fold.r+.23*flake.g);
    // On Cinder Crown the vent feeds an exposed pool and a few narrow,
    // sinuous overflows. Cool crust is carried outwards, never uphill.
    vec2 local=p.xz-crownXZ;
    float reach=length(local);
    if(reach<37.){
      float angle=atan(local.y,local.x+.0001);
      float channel=abs(sin(3.*angle+.027*reach+.23*fold.b+.068*grit.x));
      float rill=(1.-smoothstep(.012,.034+1.36/max(3.,reach),channel))*smoothstep(3.,10.,reach);
      float pool=1.-smoothstep(3.7,6.8,reach+.87*host.x+.31*grit.z);
      vec4 slab=bedNoise(plane*1.13-.045*time*local/max(1.,reach)+.66*fold.ba);
      float melt=smoothstep(-.24,.31,slab.g+.41*flake.r+.24*grit.z);
      ember=field*(pool+1.04*rill*(1.-smoothstep(18.,36.,reach)))*
        (.14+1.97*melt+.64*(1.-dome))*(.9+.16*cos(time*2.7-.18*reach));
    }
    // Protected crust where the vent crabs graze; the crater remains
    // an uninterrupted hot zone. Match ocean-basins.recharge on the CPU.
    if(reach>32.){
      float cold=sin(.52*p.x+.28*p.z+.65*cos(.69*p.z))+.51*cos(.46*p.z-.37*p.x);
      feed*=1.-smoothstep(32.,42.,reach)*smoothstep(.02,.54,cold);
    }
    if(feed>0.){
      vec4 melt=bedNoise(plane*2.2+fold.ba+vec2(-.27,.13)*time);
      float crust=smoothstep(-.19,.32,.66*melt.g+grit.b+.66*flake.g+.58*chips.r);
      float activeSeam=seam*jointWidth/(jointWidth+.49*px);
      float hearth=smoothstep(.27,.56,.52*run.b+.51*host.a+.74*fold.a+.32*flake.a);
      float exposed=max(activeSeam,max(.24*split,hearth*(1.-.6*dome)));
      ember+=field*feed*mix(.32,.84,smoothstep(11.,39.,reach))*
        (.035+.21*spread+.055*lip+exposed*(.14+crust*(2.94+.69*melt.r)));
    }
  }
  return Bed(max(stone,vec3(.003)),slope,ember,polish);
}
`;

export const sediment = /* glsl */`
Bed seabed(vec3 p,vec3 n,float depth,float px,float sky,float time) {
  vec2 q=p.xz;
  const mat2 turn=mat2(.8,.6,-.6,.8);
  vec4 shoal=bedMacro(q*.134,px);
  vec4 drift=bedMacro(turn*q*.61+shoal.rg,px);
  vec4 grit=bedNoise(q*3.13+.52*drift.ba)*(1.-smoothstep(.093,.26,px));
  float hot=caldera(p,depth);
  float twilight=smoothstep(13.,48.,depth);
  float daylight=sky*(1.-twilight);
  // Fine material settles on the flats and valley bottoms. Scour exposes
  // bedrock first on steep cuts, and later in patches of the deeper shelf.
  float bare=exposedBed(p,n,depth,hot);
  Bed bed=Bed(vec3(0.),vec3(0.),0.,0.);
  if(bare<1.) {
    float tide=1.-smoothstep(.05,.173,px);
    vec4 U,V;
    vec4 dunes=sandFold(p,twilight,U,V);
    vec3 slope=dunes.xyz*tide;
    float ridge=clamp(27.*dunes.w,-1.,1.)*tide;
    // Fine combs and windrows parallel to the crest. The grain field
    // has a physical size and fades before it can alias into speckles.
    float beach=1.-smoothstep(.006,.029,px);
    float comb=0.;
    if(beach>0.){
      vec4 trail=stratum(12.5*U+14.*dunes,4.75*V+.83*U);
      vec4 teeth=stratum(39.*U+.47*trail,13.3*V+30.*dunes);
      float nearComb=1.-smoothstep(.002,.011,px);
      slope+=beach*.0038*trail.xyz+nearComb*.00132*teeth.xyz;
      comb=beach*.092*trail.w+nearComb*.097*teeth.w;
      #ifndef GD_LITE
        if(px<.004){
          float macro=1.-smoothstep(.00075,.004,px);
          vec4 mica=stratum(115.*V+51.*U+.46*teeth,138.*U-.59*trail);
          vec4 quartz=stratum(324.*U+64.*V+.52*mica,262.*V-112.*U+.38*teeth);
          float resolve=1.-smoothstep(.00046,.00192,px);
          vec4 pebble=smoothBank(quartz,.14,.95);
          slope+=macro*.00072*mica.xyz+resolve*(.00043*pebble.xyz+.00013*quartz.xyz);
          comb+=macro*.124*mica.w+resolve*(.152*quartz.w+.108*pebble.w);
        }
      #endif
    }
    // Heavy dark minerals and broken shell collect in streaks in the
    // lee of the crests. Project the same wash onto flat sediment too.
    float nearSand=1.-smoothstep(.014,.055,px);
    vec4 fines=vec4(0.);
    if(nearSand>0.) fines=bedNoise((turn*q)*vec2(6.,14.)+.34*grit.gb)*nearSand;
    float lee=smoothstep(-.19,.34,grit.b-.43*ridge+.44*drift.b);
    vec4 sand=vec4(0.);
    #ifndef GD_LITE
      if(px<.016) sand=bedNoise(turn*q*37.+.47*fines.ba)*(1.-smoothstep(.004,.016,px));
    #endif
    float debris=lee*smoothstep(.21,.45,fines.r+.35*grit.a+.42*sand.b);
    float shell=0., rim=0., ribs=0.;
    if(px<.023){
      // A single lookup gives each valve its pivot, bearing and size.
      // Keep the entire shape inside its cell, even when filtered.
      vec2 cell=turn*q*6.3;
      vec4 seed=bedNoise(floor(cell)+19.);
      vec2 local=fract(cell)-.5-.29*seed.ag;
      float angle=6.28*seed.b;
      vec2 axis=vec2(cos(angle),sin(angle));
      vec2 uv=vec2(dot(local,axis),dot(local,vec2(-axis.y,axis.x)));
      uv.x*=max(1.,1.49-1.63*uv.y+.76*seed.g);
      float radius=.16+.14*seed.a;
      // Partially buried chips have a flat, broken margin.
      float dist=max(length(uv)-radius,.23*seed.g-uv.y-.092);
      float cover=smoothstep(.355,.44,seed.r+.19*lee)*(1.-smoothstep(.006,.023,px));
      float aa=.014+3.6*px;
      shell=cover*(1.-smoothstep(-aa,aa,dist));
      vec2 outward=mat2(axis,vec2(-axis.y,axis.x))*uv/max(.01,length(uv));
      vec2 flank=outward*turn;
      slope-=vec3(flank.x,0.,flank.y)*(.44*shell*smoothstep(-.13,.0,dist));
      rim=cover*(1.-smoothstep(.0,.032+aa,dist))-shell;
      #ifndef GD_LITE
        // Fan-shaped grooves converge on the hinge.
        ribs=cos(24.*uv.x/max(.4,.69+uv.y))*(1.-smoothstep(.003,.009,px));
      #endif
    }
    float silt=smoothstep(.04,.47,shoal.g+.53*drift.g+.36*grit.a-.13*ridge);
    vec3 base=mix(vec3(.79,.626,.426),vec3(.186,.189,.174),twilight);
    vec3 sedimentColour=mix(vec3(.085,.091,.085),vec3(.205,.22,.096),daylight);
    base=mix(base,sedimentColour,silt*.76);
    float ooze=smoothstep(124.,150.,depth)*(1.-smoothstep(176.,201.,depth));
    float oxide=smoothstep(234.,253.,depth)*(1.-smoothstep(279.,302.,depth));
    base=mix(base,vec3(.43,.41,.36)*(1.+.21*drift.r),ooze*.89);
    base=mix(base,vec3(.156,.105,.082)*(1.+.39*shoal.g),oxide*.79);
    base*=max(.29,1.+.28*shoal.r+.24*drift.r+.21*grit.r+.19*fines.g+.24*sand.r+.195*ridge+comb
      -.35*debris-.27*rim-.12*lee);
    base=mix(base,vec3(.83,.71,.55)*(.93+.17*ribs+.33*fines.a),shell*.84);
    bed=Bed(base,slope,0.,0.);
  }
  if(bare>0.) {
    Bed rock=outcrop(p,n,depth,px,hot,daylight,time);
    bed.colour=mix(bed.colour,rock.colour,bare);
    bed.slope=mix(bed.slope,rock.slope,bare);
    bed.ember=rock.ember*bare;
    bed.polish=rock.polish*bare;
  }
  return bed;
}
`;
