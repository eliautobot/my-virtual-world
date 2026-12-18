// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// At the water's edge. +x runs along the porch, +z out toward the pier. All the pieces,
// including the carved header, share the quay's one opaque batch and the dock lettering atlas.
import { SURFACE } from './surface-codes.js';

const ink = '#132e40', navy = '#1b4358', teal = '#197976', surf = '#7fccc2', white = '#fff3d6';
const red = '#de442a', gold = '#ffc262', wood = '#b57943', dark = '#563522', rope = '#e4bf86';
const both = [-1, 1], front = [0, 0, 1];

// Broad strips rather than cylinders for the lettering trim, fairy light wire and trap mesh.
function stroke(f, a, b, w, z) {
  const dx = b[0] - a[0], dy = b[1] - a[1], s = w / (Math.hypot(dx, dy) * 2);
  const at = (p, d) => [p[0] + dy * s * d, p[1] - dx * s * d, z];
  f.quad([at(a,-1), at(a,1), at(b,1), at(b,-1)], front);
}

// A thin relief: the sun behind the fish, the eyes, the four bands on a rescue ring.
function arc(f, x, y, z, r, R, steps, start = 0, end = 2 * Math.PI) {
  const at = (i, size) => {
    const a = start + (end - start) * i / steps;
    return f.vert(x + Math.cos(a) * size, y + Math.sin(a) * size, z, 0, 0, 1);
  };
  let l = at(0, r), h = at(0, R);
  for (let i = 1; i <= steps; i++) {
    const a = at(i, r), b = at(i, R);
    f.tri(l, h, b); if (r) f.tri(l, b, a);
    l = a; h = b;
  }
}

// A painted billfish (sea) or spotted bass (lake), swimming up through the sunrise.
// Keel, belly, flanks and ridge meet on a single tapered curved section at each station.
function trophy(f, sea) {
  f.push(0, 4.42, 3.1);
  arc(f.col(ink), 0, 0, 0, 0, 1.39, 30, 0, Math.PI);
  arc(f.col(white), 0, 0, .015, 1.29, 1.33, 30, 0, Math.PI);
  const sky = [red, '#ed6631', '#ff9738', gold, '#ffda79'];
  const p = (y, d) => [Math.sqrt(1.54 - y*y) * d, y, .03];
  for (let i = 0; i < 20; i++) {
    const a = i * .062, b = a + .062;
    f.col(sky[Math.floor(i / 4)],0,2).quad([p(a,-1),p(a,1),p(b,1),p(b,-1)],front);
  }
  // Sculpt the fins as folded wedges. There is a body on both faces so the
  // carving also has a silhouette when seen from the side or from above.
  const ridge = sea ? '#135587' : '#58764b', flank = sea ? '#16aece' : '#a5bd57';
  const fin = (color, x, y, z, ...rim) => {
    const c = f.col(color,0,2).vert(x,y,z,0,0,1);
    let last;
    for (const [u,v] of rim) {
      const i = f.vert(u,v,z-.06,0,0,1,.66);
      if (last !== undefined) f.tri(c,last,i);
      last = i;
    }
    f.col(ink);
    for (let i = 1; i < rim.length; i++) stroke(f,rim[i-1],rim[i],.032,z-.05);
  };
  fin(ridge,-1.24,.26,.18,[-1.05,.36],[-1.71,sea ? 1.01 : .78],[-1.57,.29],[-1.79,-.065],[-1.09,.2]);
  fin(ridge,.02,.72,.16,...(sea
    ? [[.6,.8],[.27,1.31],[-.12,1.66],[-.56,1.81],[-.36,1.44],[-.28,1.09],[-.75,.48]]
    : [[.59,.76],[.53,1.24],[.33,1.12],[.18,1.31],[.07,1.15],[-.16,1.32],[-.24,1.13],[-.55,1.13],[-.79,.85],[-.8,.46]]));
  if (sea) fin(navy,1.28,.87,.19,[.98,.84],[2.07,1.39],[1.38,.87],[1.08,.69]);
  const sections = [[-1.36,.28,.05],[-1.04,.32,.11],[-.71,.43,.24],[-.3,.56,.36],[.2,.65,.42],[.73,.7,.37],[1.12,.75,.22],[1.36,.8,.04]];
  const bands = [[-1,0,white],[-.5,.85,sea ? '#adf4ed' : '#efe17b'],[-.18,1,flank],[.47,.84,ridge],[1,0,ink]];
  for (const d of both) {
    let last;
    for (const [x,y,rad] of sections) {
      const row = bands.map(([h,z,color]) => f.col(color,0,2).vert(x,y+h*rad*(sea ? .88 : 1.18),.21+d*z*rad*.43,0,h,d));
      if (last) for (let i = 1; i < row.length; i++) {
        f.tri(last[i-1],last[i],row[i]); f.tri(last[i-1],row[i],row[i-1]);
      }
      last = row;
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = -.87 + .18*i, y = .45 + .044*i;
    if (sea) stroke(f.col('#b6eff3',0,2), [x,y+.11],[x+.11,y-.05],.046,.389);
    else arc(f.col('#465b33'), x,y-.14,.393,0,.049+.014*(i%3),7);
  }
  fin(sea ? navy : '#bc732a',.5,.45,.455,[.77,.59],[.34,.32],[.04,.01],[.57,.2],[.77,.49]);
  arc(f.col(ink),1.03,.83,.383,0,.096,14);
  arc(f.col(gold,0,2),1.03,.83,.388,.056,.081,14);
  arc(f.col(white,0,2),1.05,.857,.393,0,.019,8);
  stroke(f.col(ink), [1.05,.67],[1.35,.765],.021,.35);
  for (const d of both) for (let k = 0; k < 3; k++) {
    const x = d * (.32 + k*.59);
    fin(k%2 ? teal : surf,x,.04,.48,[x-d*.46,-.04],[x+d*.06,.24],[x+d*.44,.28],[x+d*.27,.14],[x+d*.56,-.04]);
  }
  f.pop();
}

function header(f, word, K, sea, edge) {
  const w = sea ? 4.86 : 4.22;
  f.col(dark,0,SURFACE.oak).box(-w-.08,3.06,2.9,w+.08,4.52,3.1);
  f.col(sea ? navy : '#285448',0,2).box(-w,3.11,3.09,w,4.47,3.16,'k');
  for (const y of [3.12,4.4]) f.col(white).box(-w,y,3.16,w,y+.048,3.19,'k');
  f.col(red,0,2).box(-w+.13,3.21,3.16,w-.13,3.55,3.18,'k');
  for (const d of both) {
    for (const y of [3.84,3.99,4.14]) {
      const h = y === 3.99 ? 1 : .74;
      stroke(f.col(gold,0,2), [d*(w-.18),y],[d*(w-.18-h),y],.04,3.175);
    }
    f.col(ink).box(d*(w-.56),3.47,2.86,d*(w-.67),4.28,2.94);
    f.rod([d*(w-.61),4.19,2.89],[d*(w-.61),3.46,1.43],.04,4);
  }
  word(K.store.name.toUpperCase(),0,3.99,3.18,(w-1.28)*2,.94,white,true);
  word(sea ? 'SALTWATER   •   BAIT & TACKLE' : 'FRESHWATER   •   RODS & LURES',0,3.38,3.2,2*w-1,.34);
  trophy(f,sea);

  // Approach from the car park: sign on the parapet, with directions round
  // the building. Front-facing quads only, so no floating board inside.
  const z = K.store.s0-K.store.s1-.135, back = [0,0,-1];
  for (const [a,b,c] of [[3.48,4.35,ink],[3.53,3.57,gold],[4.26,4.30,teal]])
    f.col(c).quad([[-edge,a,z],[-edge,b,z],[edge,b,z],[edge,a,z]],back);
  word('‹    '+K.store.name.toUpperCase()+'   •   WATERFRONT ENTRANCE    ›',0,3.915,z-.014,edge*2-.3,.53,white);
}

function ring(f,x,y,z) {
  // The grab line, four white straps and red moulding, as a single low-poly torus.
  arc(f.col(rope),x,y,z,.458,.484,28);
  const N = 24;
  for (let i = 0; i < N; i++) {
    const point = (j, k) => {
      const a = j*Math.PI*2/N, b = k*Math.PI/3, r=.337+.093*Math.cos(b);
      return f.vert(x+r*Math.cos(a),y+r*Math.sin(a),z+.093*Math.sin(b),
        Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b));
    };
    f.col(i%6 === 2 || i%6 === 3 ? white : red);
    for(let k=0; k<6; k++) {
      const a=point(i,k), b=point(i+1,k), c=point(i+1,k+1), d=point(i,k+1);
      f.tri(a,b,c); f.tri(a,c,d);
    }
  }
  for(const sign of both) for(const d of both) {
    stroke(f.col(rope), [x+.31*sign,y+.31*d],[x+.34*sign,y+.34*d],.031,z+.01);
  }
}

function buoy(f,x,y,z,color) {
  f.col(dark).cyl(x,z,.026,y-.32,y+.33,6);
  f.col(color).lathe(x,z,[[.015,y-.22],[.123,y-.18],[.123,y+.12],[.033,y+.23]],8);
  f.col(white).cyl(x,z,.125,y-.105,y+.005,8,.125,false);
}

function lightString(f,a,b,i) {
  const N=6, x=k=>a+(b-a)*k/N, y=k=>2.94-.31*Math.sin(k*Math.PI/N);
  for(let k=0;k<N;k++) {
    stroke(f.col(ink),[x(k),y(k)],[x(k+1),y(k+1)],.018,2.88);
    if (!k || (a<0 && b>0 && k===3)) continue;
    const u=x(k), v=y(k);
    if ((k+i)%2) {
      const flag = f.col([red,gold,surf,white][(k+2*i)%4]);
      for (const d of both) {
        const p = flag.vert(u-.105,y(k-.14),2.876,0,0,d);
        const q = f.vert(u+.105,y(k+.14),2.876,0,0,d);
        const r = f.vert(u+.04,v-.31,2.92,0,0,d);
        f.tri(p,q,r);
      }
    } else {
      f.col(ink).box(u-.027,v-.07,2.855,u+.027,v,2.905);
      f.col('#ffe7a5',0,2).sph(u,v-.114,2.88,.058,.07,.058,6,4);
    }
  }
}

function canopy(f,edge,sea) {
  // Nearly flush with the walking surface. Use the deck's timber UV strips.
  f.col(dark).box(-edge-.28,0,.01,edge+.28,.039,2.97,'tb');
  const span=edge+.28, n=Math.ceil(2*span/.19);
  for(let i=0;i<n;i++) {
    f.col(['#d8a976','#ce9664','#dba970','#c99260'][i%4]);
    const p = (a,b) => {
      f.ext.uv = [b,1-(i%6+a)*52/512];
      return f.vert(-span+2*span*(i+a)/n,.04,b*2.97,0,1,0);
    };
    const a=p(0,0), b=p(1,0), c=p(1,1), d=p(0,1);
    f.tri(a,b,c); f.tri(a,c,d);
  }
  f.ext.uv = [0,0];

  // Standing seam roof, pale underside and turned-down gutter.
  const W=edge+.4;
  const panel = (x0,x1,dy,n) => f.quad([[x0,3.83+dy,.02],[x1,3.83+dy,.02],[x1,3.28+dy,3.05],[x0,3.28+dy,3.05]],n);
  f.col(sea ? '#246577' : '#347469'); panel(-W,W,0,[0,1,.182]);
  f.col('#eac997'); panel(-W,W,-.09,[0,-1,-.182]);
  for(let k=0;k<=Math.round(4*W);k++) {
    const x=W*(k*2/Math.round(4*W)-1);
    f.col('#58958d'); panel(x-.02,x+.02,.026,[0,1,.182]);
  }
  for(const d of both) {
    const x=d*W;
    f.col(white).quad([[x,3.83,.02],[x,3.28,3.05],[x,3.06,3.05],[x,3.61,.02]],[d,0,0]);
  }
  f.col(ink).box(-W,2.98,2.53,W,3.18,2.82);
  f.col(navy).box(-W-.03,2.97,2.92,W+.03,3.33,3.075);
  for(const y of [2.975,3.275]) f.col(white).box(-W-.05,y,2.91,W+.05,y+.056,3.09);
  f.col(teal).box(-W,3.055,3.075,W,3.11,3.083,'ktblr');

  // An odd number of bays avoids putting a post in the centre of the doorway.
  const bays = sea ? 5 : 3;
  const xAt = i => sea ? edge*(2*i/bays-1) : [-edge, -1.79, 1.79, edge][i];
  for(let i=0;i<=bays;i++) {
    const x=xAt(i);
    if(i) lightString(f,xAt(i-1),x,i);
    f.col(wood,0,SURFACE.oak).box(x-.116,.04,2.57,x+.116,3.08,2.81,'tb');
    for(const [h,hh,r,c] of [[.04,.39,.157,ink],[.39,.45,.167,gold],[2.26,2.43,.128,teal],[2.43,2.5,.13,white],[2.86,2.99,.16,ink]])
      f.col(c).box(x-r,h,2.69-r,x+r,hh,2.69+r,'b');
    for(const d of both) {
      if ((i===0 && d<0)||(i===bays && d>0)) continue;
      f.col(dark).rod([x,2.51,2.68],[x+.63*d,3,2.68],.078,4);
    }
    if(!i||i===bays) {
      ring(f,x,1.51,2.92);
    } else {
      // A brace of lobster floats tied against each post.
      for(const d of both) {
        const y=d<0?1.85:1.55;
        f.col(rope).rod([x,2.39,2.84],[x+d*.15,y+.32,2.935],.014,4);
        buoy(f,x+d*.15,y,2.935,d<0?red:(i%2 ? gold : teal));
      }
    }
  }
}

function ice(f,word,x) {
  f.push(x,0,.22);
  f.col(ink).box(-.91,.04,0,.91,2.08,.91);
  f.col(white).box(-.94,.17,-.01,.94,2,.934);
  f.col(navy).box(-.903,1.52,.93,.903,1.97,.951);
  for(const d of both) {
    const u=.442*d;
    f.col('#50768a').box(u-.41,.34,.93,u+.41,1.42,.952);
    f.col('#b5dae0').box(u-.386,.374,.952,u+.386,1.386,.971);
    f.col(ink).box(u-d*.28,.723,.971,u-d*.334,1.06,1.02);
    for(const y of [.485,1.215]) f.col('#88adaf').box(u+d*.26,y,.971,u+d*.41,y+.047,.991);
  }
  for(let i=-7;i<=7;i++) f.col(ink).box(i*.107-.025,.206,.934,i*.107+.025,.304,.94,'ktblr');
  word('B A G G E D   I C E',x,1.744,1.19,1.8,.32);
  f.pop();
}

function bait(f,word,x) {
  // Recirculating live well. Distinct waterline, bubbles and schools seen
  // through the shaded cutout. No transparent draw or per-frame animation.
  f.push(x,0,.24);
  f.col(navy).box(-1.02,.04,0,1.02,1.18,.74);
  f.col(teal).box(-1.04,.135,-.02,1.04,.515,.78);
  f.col(white).box(-1.06,1.16,-.03,1.06,1.234,.79);
  f.col('#15626c',0,1).quad([[-.92,.58,.746],[.92,.58,.746],[.92,1.12,.746],[-.92,1.12,.746]],front);
  f.col(surf,0,1).box(-.92,1.06,.75,.92,1.11,.76,'ktblr');
  for(let i=0;i<9;i++) {
    const a=-.76+(i%3)*.62+Math.floor(i/3)*.127, b=.676+Math.floor(i/3)*.128;
    f.col('#e9fff6',0,1).sph(a,b,.759,.081,.029,.02,5,3);
    const p=f.vert(a-.06,b,.759,...front);
    f.tri(p,f.vert(a-.11,b+.036,.76,...front),f.vert(a-.11,b-.022,.76,...front));
    arc(f.col(white,0,1),a+.126,b+.033,.76,.008,.014,7);
  }
  f.pop();
  word('L I V E   B A I T',x,.325,1.038,1.95,.32);
}

function rods(f,word,x) {
  f.push(x,0,.27);
  f.col(dark,0,SURFACE.oak).box(-1,.04,0,1,.32,.52);
  for(const u of [-.97,.97]) f.box(u-.042,.32,.1,u+.042,1.56,.36);
  f.box(-1,1.41,.12,1,1.56,.235);
  for(let i=0;i<8;i++) {
    const u=(i-3.5)*.241, h=2.46-(i%3)*.091;
    f.col(ink).cyl(u,.3,.017,.33,h,5,.009,false);
    f.col(rope).cyl(u,.3,.032,.32,.712,6);
    f.col([red,surf,gold][i%3]).cyl(u,.3,.021,.79,1.23,5,.018,false);
    f.col(ink).sph(u,.713,.396,.082,.099,.091,6,4);
    f.col(i%2?gold:'#abc5d0').cyl(u,.421,.063,.763,.867,7);
    f.col(red).cyl(u,.3,.015,h-.154,h,4,.013,false);
  }
  f.col(teal).box(-1.04,.91,.003,1.04,1.24,.525,'kb');
  f.pop();
  word('RODS   /   REELS',x,1.08,.814,1.91,.295);
}

function traps(f,x) {
  f.push(x,0,.65);
  for(let i=0;i<2;i++) {
    const h=.04+i*.56;
    f.push(i*.1,h,0,i*.08);
    f.col(ink).box(-.72,0,-.36,.72,.56,.36);
    // Vertical slats and the knotted face of each creel.
    for(let j=-7;j<=7;j++) {
      const a=j*.09;
      f.col(i ? teal : wood).box(a-.037,.07,.36,a+.035,.49,.373,'ktblr');
      if(j>-6) stroke(f.col(rope), [a-.22,.07],[a,.48],.011,.38);
    }
    for(const y of [0,.48]) f.col(wood).box(-.735,y,-.37,.735,y+.08,.394);
    f.pop();
  }
  for(const d of both) buoy(f,d*.16,1.48,0,d<0?red:teal);
  f.pop();
}

// A wall-mounted pair of paddles behind a rescue ring; opposite it, three
// flotation vests. Keep props close to the glazing and off the central walk.
function display(f,x,vests) {
  f.push(x,0,.185);
  f.col(ink).box(-1.05,.064,0,1.05,2.42,.067);
  for(let k=0;k<14;k++) {
    f.col(k%2 ? '#28635f' : '#30736d').box(-1,.123+k*.16,.067,1,.272+k*.16,.074,'ktblr');
  }
  for(const d of both) f.col(wood,0,SURFACE.oak).box(d*.99,.04,.061,d*1.057,2.433,.133);
  if(vests) {
    f.col(ink).box(-1.023,2.139,.101,1.023,2.214,.238);
    for(let i=-1;i<=1;i++) {
      const u=i*.625, color=[red,gold,'#e65324'][i+1];
      f.col(rope).cyl(u,.175,.015,1.82,2.157,5);
      f.col(ink).box(u-.218,1.159,.09,u+.218,1.87,.165);
      for(const d of both) {
        const p=u+d*.146;
        f.col(color).box(p-.067,1.6,.115,p+.067,1.974,.274);
        f.box(u+d*.257,1.129,.101,u+d*.027,1.72,.32);
        f.col(white).box(p-.056,1.736,.274,p+.056,1.879,.283,'k');
      }
      for(const y of [1.222,1.496]) {
        f.col(ink).box(u-.26,y,.096,u+.26,y+.061,.332);
        f.col('#9d9c8c').box(u-.063,y-.015,.328,u+.063,y+.076,.35,'k');
      }
      // The long tag over the strap.
      f.col(white).box(u+.116,1.395,.346,u+.191,1.524,.351,'k');
    }
  } else {
    for(const d of both) {
      const at = (p,shift) => [d*(.86*p+shift),1.239+.969*p-shift*.87,.211+d*.039];
      f.col(wood).rod(at(-1,0),at(1,0),.029,5);
      f.col(rope).rod(at(.959,-.088),at(.959,.088),.024,5);
      for (const [a,b,c] of [[-.969,-.82,red],[-.82,-.762,white],[-.762,-.57,gold],[-.57,-.466,wood]]) {
        const end=b<-.49?.126:.039;
        f.col(c).quad([at(a,.126),at(a,-.126),at(b,-end),at(b,end)],front);
      }
    }
    ring(f,0,1.239,.368);
  }
  f.pop();
}

export function storeFront(f,K,G,words) {
  const St=K.store, mid=(St.f0+St.f1)/2, edge=(St.f1-St.f0)/2-.68, sea=K.water==='sea';
  const word=(text,x,y,z,w,h,color=white,title=false)=>words.push({
    text,w,h,s:St.s0-z,f:mid+x,y:G+y,face:z<0 ? 1 : -1,color,title,
  });
  f.push(St.s0,G,mid,-Math.PI/2);
  canopy(f,edge,sea);
  header(f,word,K,sea,edge);
  ice(f,word,edge-1.06);
  bait(f,word,-edge+1.12);
  rods(f,word,sea?4.68:3.24);
  if(sea) {
    traps(f,-edge+3.31); traps(f,edge-3.3);
    // The longer marina veranda also has two kit bays between posts.
    for(const d of both) {
      display(f, d*6.998, d>0);
      const x=d*9.44;
      f.col(ink).box(x-2.37,3.315,2.82,x+2.37,3.946,3);
      f.col(teal).box(x-2.255,3.365,3,x+2.255,3.896,3.02,'k');
      word(d<0?'LIVE BAIT   •   LURES':'DIVE GEAR   •   ICE',x,3.63,3.04,4.34,.427);
    }
  }
  const x=sea?-4.386:-3.066;
  // Timber chalkboard. Do not use fictitious prices.
  f.col(wood,0,SURFACE.oak);
  for (const d of both) {
    for(const z of [.89,1.43]) f.rod([x+d*.557,.04,z],[x+d*.557,1.427,1.43],.043,4);
  }
  f.box(x-.59,.344,1.38,x+.59,1.43,1.47);
  f.col('#203a35').box(x-.533,.4,1.47,x+.533,1.373,1.488,'k');
  word('WE BUY',x,1.146,1.502,1.012,.269);
  word('FISH',x,.867,1.502,1.012,.394,gold,true);
  word('at the counter',x,.555,1.502,1.012,.145);
  // Lit enamel plate over the sliding entrance. The middle 2.4 m remains
  // clear at grade, including the full approach from the promenade.
  for (const d of both) f.col(ink).cyl(.46*d,2.952,.014,2.795,3,4);
  f.col(ink).box(-.638,2.417,2.921,.638,2.806,3.028);
  f.col(red,0,1).box(-.594,2.459,3.028,.594,2.761,3.04,'k');
  word('O P E N',0,2.61,3.06,1.2,.317);
  f.pop();
}
