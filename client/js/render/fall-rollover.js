// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Ribbon and sheet share the entire inlet section, not just a centre point. A cubic drawdown has the
// incoming tangent at its start and the ballistic tangent at its end. No flat shelf or sqrt(age) cusp.
export const RIVER_ACROSS = [0, .15, .32, .5, .68, .85, 1];
export const FALL_GRAVITY = 9.81;
export const joinWeight = distance => { const t = Math.max(0, Math.min(1, distance / 3)); return t*t*(3-2*t); };

/** Negative x continues the inlet, useful for both finite-difference tests and joining geometry. */
export function rolloverHeight(p, x) {
  if (x <= 0) return { y: p.slope*x, slope: p.slope };
  if (x < p.length) {
    const u = x/p.length;
    return { y: p.slope*x-p.drawdown*u*u*u, slope: p.slope-3*p.drawdown*u*u/p.length };
  }
  const a = x-p.length, slope = p.slope-3*p.drawdown/p.length;
  return { y: p.slope*p.length-p.drawdown+slope*a-FALL_GRAVITY*a*a/(2*p.v*p.v), slope: slope-FALL_GRAVITY*a/(p.v*p.v) };
}

export function makeRollover({inlet, tangent, dx, dz, F, v, length=1.6, drawdown=.38, spread=2}) {
  const slope = tangent[3][1], p = {inlet, tangent, dx, dz, F, v, length, drawdown, spread, slope};
  const remaining = Math.max(.001, F+slope*length-drawdown), down = (3*drawdown/length-slope)*v;
  p.time = (Math.sqrt(down*down+2*FALL_GRAVITY*remaining)-down)/FALL_GRAVITY;
  p.end = length+v*p.time;
  return p;
}

export function rolloverPoint(p, x, column) {
  const start = p.inlet[column], tangent = p.tangent[column], u = Math.max(0, Math.min(1, x/p.length));
  // Integrate a quintic smootherstep from the incoming bank tangent to the sheet direction. Retains both the
  // inlet width derivative AND turn; setting the first row equal alone would still leave a bank cusp.
  const retain = x <= 0 ? x : x < p.length ? p.length*(u-2.5*u**4+3*u**5-u**6) : p.length*.5;
  const age = Math.max(0, (x-p.length)/(p.end-p.length));
  const spread = (RIVER_ACROSS[column]-.5)*p.spread*age*age;
  return [start[0]+p.dx*x+(tangent[0]-p.dx)*retain-p.dz*spread,
    start[1]+rolloverHeight(p,x).y,
    start[2]+p.dz*x+(tangent[2]-p.dz)*retain+p.dx*spread];
}

export function rolloverRows(p) {
  // Fine first intervals make the rendered (not only analytic) tangents agree at the join.
  // Millimetre-wide rows at kilometre world coordinates lose their tangent to float32 rounding.
  const first=Math.max(p.length*.025,Math.min(.04,p.length*.15));
  const rows=[...new Set([0,first,Math.max(first*2,p.length*.075),p.length*.2,p.length*.45,p.length*.7,p.length])].filter(x=>x<=p.length).sort((a,b)=>a-b);
  const n = Math.min(34, Math.ceil(4+2.4*Math.sqrt(p.F)));
  for (let i=1;i<=n;i++) rows.push(p.length+(p.end-p.length)*Math.pow(i/n,1.25));
  return rows;
}

/** Water at the fitted lip must use the level/width/course there, not those several metres downstream. */
export function inletAt(R, d, back) {
  const s = R.pts[d.i].s-back;
  let k = d.i;
  while (k>0 && R.pts[k-1].s>s) k--;
  if (k===0) return {...R.pts[0], x:R.pts[0].x+d.dx*(s-R.pts[0].s), z:R.pts[0].z+d.dz*(s-R.pts[0].s), s, dx:d.dx, dz:d.dz, slope:0};
  const a=R.pts[k-1], b=R.pts[k], t=Math.max(0,Math.min(1,(s-a.s)/(b.s-a.s))), l=Math.hypot(b.x-a.x,b.z-a.z)||1;
  return {x:a.x+(b.x-a.x)*t, z:a.z+(b.z-a.z)*t, y:a.y+(b.y-a.y)*t, w:a.w+(b.w-a.w)*t, s,
    dx:(b.x-a.x)/l, dz:(b.z-a.z)/l, slope:(b.y-a.y)/l};
}
