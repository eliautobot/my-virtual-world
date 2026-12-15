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
