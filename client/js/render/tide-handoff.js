// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A purely visual clip for the luminous Tideglass prop. Normalised time is
// supplied by the game. The glove carries the glow until it has settled;
// only then do the fingers open and the palm return to its rest pose.
const smooth=(u,a,b)=>{
  const t=Math.max(0,Math.min(1,(u-a)/(b-a)));
  return t*t*(3-2*t);
};
export function handoff(u) {
  const reach=smooth(u,0,.208),lift=smooth(u,.207,.487);
  const sweep=smooth(u,.365,.691),press=smooth(u,.607,.761);
  const open=smooth(u,.767,.848),back=smooth(u,.827,1);
  return {
    reach,lift,sweep,press,open,back,
    fold:smooth(u,0,.37)*(1-smooth(u,.79,1)),
    // Briefly turn the silhouette out from behind the tanks in chase view.
    turn:.84*smooth(u,0,.4)*(1-smooth(u,.659,1)),
    bank:.32*smooth(u,0,.48)*(1-smooth(u,.647,1)),
    take:smooth(u,.123,.205),
    pickup:smooth(u,.046,.2),
    grasp:smooth(u,.152,.249)*(1-open),
    pass:smooth(u,.716,.775)
  };
}

// Signed side velocity, not the keyboard: currents, analogue movement,
// remote swimmers and a reversing stroke all use the same phase. +X is
// the diver's left. Reach long on the power half, slice back edge-on.
export function scull(side,phase,s=1) {
  const weight=smooth(Math.abs(side),.12,.84);
  if (!weight) return null;
  const beat=2*Math.PI*phase+(s<0?Math.PI:0);
  const drive=Math.sin(beat), sign=Math.sign(side);
  const sweep=-sign*Math.cos(beat),wide=Math.max(0,s*sweep);
  // Don't clap the hands together as the catches cross the centreline.
  const across=Math.max(-.4,.13+1.12*s*sweep-.24*s*sign);
  return {weight,drive,sweep,sign,
    upper:[s*(.85-.14*drive+.36*wide)+.55*sweep-.245*sign,-.61+.21*drive+.31*wide,.59+.33*drive],
    fore:[s*across,-.29+.31*drive+.22*wide,.87+.12*drive-.22*wide],
    feather:s*.27+sign*(.22+.78*drive),flex:-.13-.18*drive};
}

// One reversible trip along the shoulder rail. Never restart the clip
// on a key repeat or pull a seated dart backwards through the hand.
export function rackMotion(draw,load) {
  const swing=smooth(draw,.31,.96);
  return {draw,load,swing,reach:smooth(draw,0,.29),
    grip:smooth(draw,.19,.31),ready:draw===1 && load===1,
    lift:Math.sin(Math.PI*swing),present:smooth(draw,.46,.99)};
}
export function stepRack(previous,wanted,dt) {
  let {draw=0,load=0}=previous||{};
  if(wanted){
    const travel=Math.min(dt,(1-draw)*.97);
    draw=Math.min(1,draw+travel/.97);
    if(draw===1)load=Math.min(1,load+(dt-travel)/.92);
  }else if(load>0 && load<1){
    // Finish a live transfer before bringing the tool near the head.
    load=Math.min(1,load+dt/.47);
  }else{
    draw=Math.max(0,draw-dt/.91);
    if(!draw)load=0;
  }
  return rackMotion(draw,load);
}
