// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { inspect, browsing, fishScale, letters } from './furniture-retail.js';

// Dock-store stock, drawn in the original pieces' local frames so their walk-up pads still line up.
// Navy header panels: [centre y, face z, usable width, usable height, double sided].
export const FIXTURE_SIGNS = {
  rod_rack: [1.46, .246, 1.64, .16, true],
  lure_wall: [1.88, .117, 1.8, .16, false],
  bait_fridge: [1.72, .355, .85, .2, false],
  fish_counter: [.55, .398, 1.55, .32, true],
};

export function outfitFixture(f, kind, section, variant = 0) {
  if (kind === 'fish_counter') return counter(f);
  if (kind === 'bait_fridge') return fridge(f);
  const wall = kind === 'lure_wall';
  casework(f, section, wall);
  if (section === 'rod') return rods(f, variant, wall);
  for (const side of wall ? [1] : [1, -1]) {
    f.push(0, 0, 0, side === 1 ? 0 : Math.PI);
    stock(f, section, variant + (side === 1 ? 0 : 1), wall, side);
    f.pop();
  }
}

const navy = '#172736', ink = '#111215', teal = '#0b5260', mint = '#76d5bd', ice = '#dcfffa',
  cream = '#fff3d2', red = '#e75130', gold = '#e2bc72', steel = '#b9bec5', bone = '#f1f0ec',
  timber = '#b78054', oak = '#855331', copper = '#b8734a', silver = '#d2d6dc';
const ends = [-1, 1], front = [0, 0, 1];
const bright = [red, '#eaa42b', '#8dcbbc', '#d3da5d', '#3d98c4', '#ab74be'];
const colors = { rod: gold, reel: steel, line: mint, hook: copper, dive: '#4dbbe8', bait: red, lure: mint, boat: cream };

// A painted facet rather than a box for the small lettering, eyes and decals.
function stripe(f, x, y, z, w, h, lean = 0) {
  const a = x - w / 2, b = x + w / 2, lo = y - h / 2, hi = y + h / 2;
  f.quad([[a,lo,z],[b,lo,z],[b+lean,hi,z],[a+lean,hi,z]], front);
}
function disk(f, x, y, z, r, n = 8) {
  const c = f.vert(x, y, z, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = Math.PI * 2 * i / n;
    f.vert(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1);
  }
  for (let i = 0; i < n; i++) f.tri(c, c + i + 1, c + (i + 1) % n + 1);
}

function casework(f, section, wall) {
  const w = wall ? 1 : .9, d = wall ? .12 : .25, h = wall ? 2 : 1.58, sign = h - .12;
  const head = wall ? .113 : .242, accent = colors[section] || red;
  f.col(navy).box(-w+.05, 0, -d+.03, w-.05, .07, d-.03, 'tb');
  f.col(oak).box(-w, .07, .003-d, w, .235, d-.003);
  f.col(timber).box(-w, .235, -d, w, .274, d, 'b');
  if (section !== 'rod') {
    f.col('#213e45').box(-w+.04, .274, wall ? -.12 : -.02, w-.04, h-.22, wall ? -.075 : .02, 'lrtb');
  }
  for (const s of ends) {
    const x = (w - .036) * s;
    f.col(timber).boxC(x, (h+.034)/2, 0, .036, (h-.514)/2, d-.021, 0, 'tb');
    f.col(teal).boxC(x, .34, 0, .036, .066, d-.009, 0, 'b');
    f.col(gold).boxC(x, .41, 0, .036, .008, d-.009, 0, 'b');
  }
  // Rods pass up between two slim sign boards; closed cases use a continuous pelmet.
  if (section !== 'rod') f.col(navy).box(-w, h-.24, -head, w, h, head);
  for (const side of wall ? [1] : ends) {
    f.push(0, 0, 0, side === 1 ? 0 : Math.PI);
    if (section === 'rod') f.col(navy).box(-w, h-.24, head-.046, w, h, head);
    f.col(accent);
    for (const dy of [-.1, .1]) stripe(f, 0, sign+dy, head+.001, 2*w-.044, .012);
    for (const s of ends) {
      f.col(gold);
      disk(f, s*(w-.047), sign, head+.002, .013, 6);
      f.col(timber);
      stripe(f, s*w*.48, .15, d-.0021, w*.94, .124);
      f.col(navy);
      stripe(f, s*w*.48, .15, d-.0014, .23, .076);
      f.col(gold);
      stripe(f, s*w*.48, .16, d-.0006, .19, .025);
    }
    f.col(cream, 0, 1).box(-w+.08, h-.249, head-.039, w-.08, h-.24, head-.014, 't');
    f.pop();
  }
}

// Spinning combos with contrasting cork grips, bail arms, crank knobs, tip wraps and guides.
function rods(f, variant, wall) {
  const count = wall ? 9 : 8, spread = wall ? .205 : .201;
  f.col(timber).box(-.88, .925, wall ? -.10 : -.04, .88, .987, .009);
  for (let i = 0; i < count; i++) {
    const x = (i-(count-1)*.5)*spread, h = (wall ? 1.71 : 2.285)-((i+variant)%4)*.092;
    const c = bright[(i+variant)%bright.length], s = wall || i%2 ? 1 : -1, z = wall ? -.036 : .02;
    f.col(navy).boxC(x, .30, z, .056, .026, .056, 0, 'b');
    const pole = () => {
      f.push(x, 0, z, s > 0 ? 0 : Math.PI);
      f.col(i % 3 ? '#d8af73' : ink).cyl(0, 0, .027, .315, .734, 6, .018, false);
      f.col(navy).cyl(0, 0, .027, .55, .655, 6, .027, false);
      f.col(gold).cyl(0, 0, .028, .52, .55, 6, .028, false);
      f.col(teal).cyl(0, 0, .016, .73, h, 5, .005, false);
      f.col(c).cyl(0, 0, .02, .73, .813, 5, .019, false);
      f.cyl(0, 0, .009, h-.113, h, 5, .007, false);
      f.col(steel).box(-.009, .58, .018, .009, .607, .101, 'kf');
      f.col(ink).lathe(0,.102,[[0,.546],[.042,.553],[.046,.60],[.041,.62]],7);
      f.col(i%3?c:gold).lathe(0,.102,[[.047,.619],[.039,.63],[.039,.67],[.048,.675],[0,.68]],7);
      f.col(silver).box(-.073, .57, .098, -.037, .583, .11, 'lr');
      f.box(-.074, .526, .098, -.063, .575, .11, 'tb');
      f.col(navy).box(-.093, .519, .09, -.064, .535, .119, 'r');
      f.col(gold);
      for (const t of [.24,.67,.92]) {
        const y = .814 + t*(h-.815), r = .024-.012*t;
        f.quad([[0,y-.03,.004],[0,y,.004],[0,y,r+.011],[0,y-.01,r+.011]], [1,0,0]);
        f.quad([[0,y-.03,.004],[0,y,.004],[0,y,r+.011],[0,y-.01,r+.011]], [-1,0,0]);
      }
      f.col(cream);
      stripe(f, .034, .89, .028, .052, .076, -.025);
      f.col(red);
      stripe(f, .041, .867, .029, .052, .011, -.004);
      f.pop();
    };
    if (f.useSlot && Math.abs(f.useSlot.x - x) < .101)
      f.motion('rod', [x, 1.08, z], pole, (M, c) => {
        const k = browsing(c);
        M.makeRotationX(-.125*k).setPosition(0,.059*k,0);
      });
    else pole();
  }
}

// Shelves support reel stands and carry-cases. Blister packs hang from a metal rail instead:
// products and price tabs follow the same pitch. Only one item is lifted while browsing.
function stock(f, section, variant, wall, side) {
  const rows = wall ? 4 : 3, w = wall ? .926 : .826, depth = wall ? .108 : .229;
  const cols = section === 'boat' ? 3 : section === 'reel' || section === 'line' ? 4 : (wall ? 7 : 6);
  const pitch = 2*w/cols, peg = section !== 'reel' && section !== 'boat' && section !== 'line';
  const z = depth-.105, step = (wall ? 1.48 : 1.06) / rows;
  const lift = f.useSlot && side === Math.sign(f.useSlot.z) ? Math.floor((side*f.useSlot.x + w) / pitch) : -1;
  for (let j = 0; j < rows; j++) {
    const y = .274+j*step;
    if (section === 'dive' && j < 2) {
      tideglass(f,y,z,j);
      continue;
    }
    if (peg) {
      f.col(steel).box(-w, y+.272, z-.044, w, y+.303, z-.013, 'lrk');
      for (let k = 0; k < cols; k++) {
        f.col(ink);
        stripe(f, -w+k*pitch+.02, y+.288, z-.012, .013, .012);
      }
    } else {
      f.col(timber).box(-w, y, z-.074, w, y+.032, depth, 'klr');
      f.col(teal);
      stripe(f, 0, y+.017, depth+.001, 2*w, .022);
    }
    for (let i = 0; i < cols; i++) {
      const x = -w + (i+.5)*pitch, seed = j+variant+Math.floor(i/2), c = bright[seed%bright.length];
      if (!peg) {
        f.col(cream);
        stripe(f, x, y+.018, depth+.002, .098, .018);
        f.col(red);
        stripe(f, x+.029, y+.018, depth+.003, .032, .014);
      }
      const product = () => {
        f.push(x, y+.169, z);
        if (section === 'boat') marine(f, i, c);
        else if (section === 'reel') reel(f, seed % 3 === 0 ? gold : c);
        else if (section === 'line') spools(f, c, seed);
        else packet(f, section, c, (i+j*cols+variant)%7);
        f.pop();
      };
      if (j === 2 && i === lift) inspect(f, wall ? 'lure' : 'rod', side*x, y+.169, side*z, product);
      else product();
    }
  }
}

function spools(f, c, seed) {
  f.col(ink).cyl(0, .014, .081, -.137, -.111, 7, .081, false);
  f.col(c).cyl(0, .014, .068, -.111, -.039, 8, .068, false);
  f.col(navy).cyl(0, .014, .081, -.039, -.014, 7, .081, false);
  f.col(cream).cyl(0, .014, .068, -.014, .058, 8, .068, false);
  f.col(ink).lathe(0,.014,[[.081,.058],[.081,.084],[.034,.084],[.034,.102],[0,.102]],8);
  f.col(seed%2 ? red : teal);
  stripe(f, 0, .02, .083, .089, .061);
  f.col(cream);
  for (const x of [-.026, -.01, .006]) stripe(f, x, .02, .084, .009, .035, .015);
}

function reel(f, c) {
  // Reels on pine display shoes; flared chrome spool above the winding drum and crank.
  f.col(oak).box(-.099,-.137,-.061,.099,-.105,.101,'b');
  f.col(navy).box(-.043,-.105,-.026,.008,.035,.011,'b');
  f.col(ink).lathe(0,.029,[[0,-.08],[.056,-.059],[.059,-.003],[.041,.018]],6);
  f.col(steel).lathe(0,.029,[[.04,.012],[.068,.028],[.068,.041],[.052,.05]],6);
  f.lathe(0,.029,[[.052,.094],[.068,.1],[.068,.111],[0,.111]],6);
  f.col(c).cyl(0,.029,.053,.048,.096,6,.053,false);
  f.col(ink).lathe(0,.029,[[.029,.11],[.022,.13],[0,.13]],6);
  f.col(c);
  disk(f, 0, -.032, .089, .022, 6);
  f.col(steel).box(.047,-.05,.022,.097,-.038,.036,'l');
  f.box(.086,-.044,.025,.099,.022,.036,'b');
  f.col(ink).box(.079,.016,.018,.106,.038,.086);
}

// A low-poly profile of the Tideglass fishing spear, with its luminous stripes,
// hand grip, sight hood and line reel. Knives hang on cards above.
function tideglass(f,y,z,j) {
  f.push(0,y+.187,z);
  f.col('#47647a').box(-.67,-.099,-.064,.67,.095,-.046,'k');
  f.col(navy);
  for (const x of [-.31,.18]) f.boxC(x,-.024,-.028,.012,.049,.059,0,'k');
  f.col(ink).box(-.53,-.052,-.027,.39,.043,.029);
  f.col('#39434b').box(-.205,-.04,-.031,.328,.045,.032);
  f.box(-.47,-.148,-.019,-.409,-.05,.019,'t');
  f.box(-.393,.044,-.031,-.312,.127,.032,'b');
  f.col(j ? mint : gold,0,1);
  stripe(f,-.35,.084,.033,.053,.041);
  stripe(f,.058,.014,.033,.482,.012);
  for (const x of [-.277,-.25,-.223]) stripe(f,x,-.004,.031,.014,.05,.022);
  f.col(steel).box(.389,.003,-.006,.676,.021,.006,'lr');
  f.col(gold);
  f.quad([[.63,.013,.007],[.584,-.016,.007],[.611,.015,.007],[.584,.039,.007]],front);
  f.col(ink).box(-.116,-.12,-.031,-.047,-.032,.031,'t');
  f.col(steel).cyl(-.081,0,.058,-.14,-.067,8);
  f.col(teal).cyl(-.081,0,.059,-.123,-.087,8,.059,false);
  f.pop();
}

function marine(f, i, c) {
  if (i === 0) {
    // Sonar unit; fish marks, depth grid and a broken bottom echo.
    f.col(navy).box(-.12,-.137,-.046,.12,-.106,.091,'b');
    f.col(steel).box(-.043,-.11,-.023,.043,-.06,.026,'tb');
    f.col(ink).box(-.178,-.069,-.046,.178,.144,.069);
    f.col('#123866',0,1);
    stripe(f,-.025,.038,.071,.262,.179);
    f.col(mint,0,1);
    for (let j=0;j<4;j++) stripe(f,-.025,.102-j*.038,.072,.255,.003);
    f.col('#ffb746',0,1);
    for (let j=0;j<7;j++) stripe(f,-.135+j*.036,-.04+j*.003,.073,.036,.018+j*.006);
    for (let j=0;j<3;j++) {
      const x = -.1+j*.069, y = .042+(j%2)*.028;
      stripe(f,x,y,.074,.011,.013,.012);
      stripe(f,x+.023,y,.074,.011,.013,-.012);
    }
    f.col(c);
    disk(f,.139,.073,.071,.021);
    f.col(steel);
    for (const h of [.023,-.012]) stripe(f,.139,h,.071,.025,.015);
  } else if (i === 1) {
    // Cooler with hinged strap, clips and inset handles.
    f.col(c).box(-.187,-.137,-.063,.187,.071,.081,'b');
    f.col(cream).box(-.199,.07,-.069,.199,.122,.093);
    for (const s of ends) f.col(navy).boxC(s*.125,.044,.093,.016,.05,.009,0,'k');
    f.col(teal);
    stripe(f,0,-.032,.083,.123,.065);
    f.col(bone);
    stripe(f,0,-.032,.084,.086,.018);
  } else {
    // A display bank of rod holders.
    f.col(navy).box(-.166,-.137,-.061,.166,-.101,.084,'b');
    for (const x of [-.108,0,.108]) {
      f.col(steel).cyl(x,.007,.04,-.101,.085,7,.041,false);
      f.col(ink).lathe(x,.007,[[.047,.084],[.047,.102],[0,.102]],7);
      f.col(c);
      stripe(f,x,.038,.049,.048,.047);
      f.col(navy);
      stripe(f,x,.038,.05,.023,.024);
    }
  }
}

function packet(f, section, c, model) {
  const dark = section === 'dive' || section === 'hook' || section === 'bait';
  f.col(dark ? '#203945' : '#e6dcbc').box(-.106,-.136,-.013,.106,.14,.014,'k');
  f.col(c);
  stripe(f,0,.10,.015,.212,.08);
  f.col(ink);
  stripe(f,0,.118,.016,.046,.014);
  f.col(bone);
  stripe(f,-.075,.081,.016,.03,.024,.01);
  stripe(f,-.013,.081,.016,.071,.011,.01);
  f.col(teal);
  stripe(f,0,-.117,.015,.212,.038);
  f.col(cream);
  stripe(f,.049,-.117,.016,.086,.024);
  if (section === 'dive') {
    // Blade pairs in two finishes.
    for (const s of ends) {
      const x = s*.043;
      f.col(s > 0 ? gold : mint);
      stripe(f,x,-.064,.021,.029,.056);
      f.col(steel);
      stripe(f,x,-.033,.022,.06,.012);
      f.quad([[x-.016,-.027,.022],[x+.016,-.027,.022],[x+.014,.027,.022],[x-.015,.056,.022]],front);
      f.col(bone);
      stripe(f,x-.012,.007,.023,.006,.069);
    }
  } else if (section === 'hook') {
    for (const s of ends) {
      const x=s*.043;
      f.col(model%2 ? gold : silver);
      disk(f,x-.026,.036,.018,.014,6);
      stripe(f,x-.026,-.015,.019,.012,.09);
      stripe(f,x,-.068,.019,.039,.011);
      stripe(f,x-.025,-.06,.019,.014,.02,-.007);
      stripe(f,x+.02,-.052,.019,.013,.041,.008);
      stripe(f,x+.025,-.035,.019,.016,.016,-.014);
    }
  } else if (section === 'bait') {
    // A complete row is the seven baits: crawlers, dough, minnows, shrimp,
    // cut bait, sardines and squid. The packs wrap onto the next row on shorter racks.
    bait(f,model);
  } else if (model === 1 || model === 3) {
    // Painted plug with a lip, eye, dark dorsal patch and forks on the tail.
    f.col(c).sph(0,-.017,.04,.073,.036,.026,6,4);
    f.col(red);
    stripe(f,-.077,-.042,.049,.023,.046,.035);
    f.col(gold);
    disk(f,-.039,-.013,.066,.015,6);
    f.col(ink);
    disk(f,-.039,-.013,.067,.008,6);
    stripe(f,.017,.0,.066,.012,.025,-.01);
    stripe(f,.038,-.004,.066,.01,.023,-.01);
    f.col(steel);
    stripe(f, .01,-.062,.047,.008,.04);
    stripe(f, .01,-.073,.047,.009,.022,.02);
  } else if (model === 0 || model === 4 || model === 6) {
    f.col(c).sph(0,.021,.052,.032,.032,.032,6,3);
    f.col(ink);
    stripe(f,0,.022,.085,.018,.014);
    const count = model === 4 ? 1 : 2;
    for (let i=-count;i<=count;i++) {
      f.col(i%2 ? (model===6 ? '#3687d9' : red) : c);
      stripe(f,.031*i,-.043,.032,.021,.091,-.021*i);
    }
    if (model === 0) {
      f.col(steel);
      stripe(f,.009,.034,.04,.049,.007,.02);
      f.col(gold).sph(.061,.013,.044,.017,.029,.013,5,3);
    }
  } else if (model === 2) {
    for (const x of [-.054,0,.054]) {
      f.col('#985ac4');
      stripe(f,x,-.011,.027,.023,.096,.019);
      stripe(f,x,-.06,.028,.02,.029,.005);
      stripe(f,x,-.075,.028,.03,.017);
    }
  } else {
    f.col(steel);
    stripe(f,-.026,-.019,.027,.009,.138,.046);
    f.col(gold).sph(.03,-.012,.049,.029,.053,.023,6,3);
    f.col(c);
    stripe(f,.02,-.014,.073,.016,.069,.017);
    stripe(f,-.037,-.057,.039,.028,.047,.01);
  }
}

function bait(f, model) {
  if (model === 0) {
    f.col('#f48c74');
    for (const x of [-.05,0,.05]) {
      for (let i=0;i<4;i++) {
        const bend = i%2 ? -.019 : .019;
        stripe(f,x-bend*.5,-.068+.033*i,.025,.019,.033,bend);
      }
    }
  } else if (model === 1) {
    f.col('#edc86b');
    for (let i=0;i<5;i++) f.sph((i%3-1)*.052+(i>2?.024:0),i>2?.008:-.048,.047,.027,.026,.024,5,3);
  } else if (model === 2 || model === 5) {
    f.col(model===2 ? silver : '#93c6df');
    for (const s of ends) {
      const h = -.022+s*.031;
      f.sph(-.008,h,.044,.061,.022,.015,6,3);
      f.quad([[.038,h,.042],[.079,h+.023,.042],[.07,h,.042],[.079,h-.023,.042]],front);
      f.col(ink); disk(f,-.044,h,.062,.008,6);
      f.col(model===2 ? silver : '#93c6df');
    }
  } else if (model === 3) {
    for (let i=0;i<6;i++) {
      const a=i*.55, r=.056;
      f.col(i%2 ? '#f9b285' : '#ef8462').sph(-.015+Math.sin(a)*r,-.013+Math.cos(a)*r,.042,.03-i*.002,.021,.022,5,3);
    }
    f.col(red); stripe(f,-.056,-.068,.042,.04,.026,.023);
    f.col(ink); disk(f,-.022,.043,.066,.007,6);
  } else if (model === 4) {
    for (const x of [-.058,0,.058]) {
      f.col('#df7862').boxC(x,-.017,.041,.025,.055,.015,0,'k');
      f.col(cream);
      stripe(f,x-.011,-.017,.057,.011,.096,.022);
    }
  } else {
    f.col('#ffd8db').sph(0,.013,.047,.031,.042,.024,6,3);
    for (let i=-2;i<=2;i++) stripe(f,i*.029,-.053,.041,.014,.07,-.021*i);
    f.col(ink);
    for (const s of ends) disk(f,s*.015,-.008,.071,.007,5);
  }
}

// A silver baitfish, alternately used on the ice and in the live well. Modelled to read in
// silhouette, with a forked tail, dark back and bright catchlight in the eye.
function fish(f, x, y, z, yaw, size, c) {
  f.push(x,y,z,yaw);
  const u = size;
  f.col(c).sph(0,0,0,u,.305*u,.215*u,10,6,{shade:(_,v) => 1-v*.79});
  f.col(steel);
  for (const s of ends) {
    f.quad([[.76*u,0,0],[1.28*u,.35*u,0],[1.17*u,0,0],[1.28*u,-.35*u,0]], [0,0,s]);
    f.quad([[-.22*u,.23*u,0],[.04*u,.47*u,0],[.16*u,.37*u,0],[.35*u,.21*u,0]],[0,0,s]);
    f.push(0,0,0,s===1?0:Math.PI);
    f.col('#f8e0a2');
    disk(f,-s*.72*u,.067*u,.167*u,.087*u);
    f.col(ink);
    disk(f,-s*.72*u,.067*u,.175*u,.058*u,6);
    f.col(steel);
    f.quad([[-s*.42*u,0,.2*u],[-s*.19*u,-.04*u,.22*u],[s*.03*u,-.20*u,.22*u],[-s*.26*u,-.159*u,.22*u]],front);
    f.pop();
  }
  f.pop();
}
function counter(f) {
  fishScale(f);
  for (const side of ends) {
    f.push(0,0,0,side > 0 ? 0 : Math.PI);
    f.col(navy).box(-.875,.34,.387,.875,.76,.394,'k');
    f.col(gold);
    for (const h of [.358,.742]) stripe(f,0,h,.395,1.708,.01);
    for (const s of ends) {
      disk(f,s*.825,.55,.395,.018);
      f.col(timber);
      stripe(f,s*1.02,.457,.393,.064,.716);
      f.col(gold);
      for (const h of [.179,.728]) disk(f,s*1.02,h,.395,.014);
    }
    f.pop();
  }
  for (let j=0;j<3;j++) {
    const z=(j-1)*.185;
    for (let i=0;i<8;i++) {
      f.col(i%2 ? ice : bone).boxC(-.963+.139*i,.958,z,.052,.015,.053,j*.71+i*.28,'b');
    }
    fish(f,-.712,1.027,z,.078,.206,[mint,'#a3cbdf','#dd7c64'][j]);
    fish(f,-.166,1.021,z,Math.PI-.11,.188,[silver,'#d7b977','#7e9cc4'][j]);
  }
  f.col(steel).box(-1.05,.94,.298,.19,.988,.342,'b');
  f.col(teal);
  stripe(f,-.431,.966,.344,1.19,.031);
  for (let i=0;i<39;i++) {
    f.col(cream);
    stripe(f,-1+.03*i,.973,.345,.005,i%5 ? .011 : .021);
  }
  // Small till and a receipt on the staff side.
  f.col(navy).box(.879,.90,-.238,1.063,.992,.041,'b');
  f.col(ink).box(.881,.992,-.21,1.061,1.123,-.156,'b');
  f.col(mint,0,1);
  stripe(f,.971,1.063,-.154,.15,.066);
  f.col(bone).box(.923,.992,-.037,1.019,1.049,-.009,'b');
}

function fridge(f) {
  f.col(navy).box(-.5,0,-.36,.5,1.9,-.286,'b');
  f.box(-.5,0,-.286,.5,.211,.35,'bk');
  f.box(-.5,1.55,-.286,.5,1.9,.35,'k');
  for (const s of ends) {
    f.col(teal).boxC(s*.466,.88,.021,.034,.669,.329,0,'kbt');
    f.col(mint,0,1).boxC(s*.425,.88,.27,.007,.669,.009,0,'tb');
    f.col(red);
    stripe(f,0,1.716+s*.14,.352,.945,.016);
  }
  f.col('#cee8e4').box(-.432,.211,-.286,.432,1.55,-.273,'ktb');
  // Aquarium with tide-blue rear liner, gravel bed, aerator, bubbles and gleaming waterline.
  f.col('#177e8e',0,1).box(-.432,.214,-.269,.432,.83,-.261,'k');
  f.col('#4d7c75').box(-.432,.211,-.262,.432,.26,.29,'b');
  for (let i=0;i<14;i++) {
    f.col(i%3 ? '#d7be84' : steel).sph(-.381+.058*i,.257,.126+Math.sin(i)*.069,.056,.033,.066,5,3);
  }
  f.col(navy).cyl(-.365,-.053,.019,.258,.819,6);
  for (let i=0;i<9;i++) {
    f.col(ice,0,1);
    disk(f,-.332+Math.sin(i*2)*.028,.315+.049*i,.002,.005+.004*(i%3),6);
  }
  for (let i=0;i<7;i++) {
    const x=(i-3)*.096, y=.361+(i%3)*.129 + .048*Math.cos(i);
    fish(f,x,y,Math.cos(i)*.142,i%3 ? .16 : Math.PI-.27,.061+.008*(i%4),i%2 ? '#83b7d1' : silver);
  }
  f.glass('#8bdfeb');
  stripe(f,0,.52,.317,.864,.61);
  f.col(ice,0,1);
  stripe(f,0,.773,.321,.864,.014);
  f.col(steel).box(-.434,.211,.299,.434,.253,.334,'b');
  // Open-front upper shelves. The lifted tub stays inside its free corridor all the way out.
  for (let k=0;k<2;k++) {
    const y=.817+k*.34;
    f.col(steel).box(-.432,y,-.273,.432,y+.039,.294,'lrk');
    f.col(teal);
    stripe(f,0,y+.019,.295,.856,.025);
    for (let i=0;i<4;i++) {
      const x=(i-1.5)*.205, shade=bright[i+2*k];
      const tub=()=>{
        f.col(cream).cyl(x,.136,.071,y+.039,y+.213,9,.09,false);
        f.col(shade).cyl(x,.136,.08,y+.08,y+.158,9,.089,false);
        f.col(k ? teal : red).lathe(x,.136,[[.093,y+.212],[.093,y+.239],[0,y+.239]],9);
        f.col(navy);
        stripe(f,x,y+.12,.226,.103,.068);
        f.col(bone);
        letters(f,k ? 'ICE' : 'BAIT',x-(k ? .035 : .046),y+.104,.228,.0062);
      };
      if (f.useSlot && k===1 && i===2) inspect(f,'tub',x,y+.134,.136,tub);
      else tub();
    }
  }
  f.col(steel).box(.444,.864,.341,.47,1.462,.36,'k');
  f.col('#4d6771');
  for (let i=0;i<5;i++) stripe(f,-.112,.038+i*.032,.352,.646,.014);
  f.col(mint,0,1);
  letters(f,'04',.261,.074,.352,.014);
}
