// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Rivers follow their carved channels in downstream travel coordinates. Waterfalls begin at the actual cliff,
// with small worn lips and gravity-driven sheets/impact foam/spray. Terrain supplies the cliffs and banks:
// no additional cavity-wall/bank meshes, raised creek kerbs or unsupported platforms.
// All drops share one draw batch per effect; animation stays on the GPU and distance changes only the index ranges.
import * as THREE from 'three';
import { fitEstuary } from './river-estuary.js';
import { FallBatch, curtainGrid, cascadeBed, refreshRiverBed, refreshRockBed } from './falls.js';
import { fallRockMaterial } from './fall-rock-material.js';
import { stoneNoise, fitDropLip, erodedSill } from './fall-rock.js';
import { RIVER_ACROSS, joinWeight, inletAt, makeRollover, rolloverPoint, rolloverRows } from './fall-rollover.js';
import { GU } from './scene.js';
import { impactFan, LANDING_GLSL, FAN_VERTEX, FAN_FRAGMENT } from './fall-spray.js';
import { bindFallEffects } from './fall-effects.js';
import { RIVER_FLUID_GLSL } from './river-fluid.js';
import { inlandWater } from './inland-water.js';
import { RiverFluid } from './river-fluid.js';
import { fitPoolOutlets } from './pool-outlet.js';
import { InlandSurface } from './inland-surface.js';
import { WATER_GLSL, waterOutput } from './water-optics.js';
import { OCEAN_GLSL } from './ocean-fft.js';
import { GERSTNER_GLSL } from './water-wavefield.js';
import { RIPPLE_U, RIPPLE_GLSL } from './water-disturbances.js';
import { hullsUpdate } from './water-marks.js';
import { riverSpeed } from './water-flow.js';
import { measureRiverGrades } from './river-hydraulics.js';
import { RiverFlowIndex } from './river-flow-query.js';
import { riverObstacles, buildRiverInteractions } from './river-interactions.js';
import { CHUNK_M } from '/shared/terrain.js';

/** m the drawn water reaches past a river's channel: over its shallow shelf to its shore (shared/terrain.js). */
const RIBBON_PAST = 4.5;
const G = 9.81;
const fract = v => v - Math.floor(v);

const NOISE_GLSL = /* glsl */`
float wfH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float wfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wfH(i), wfH(i + vec2(1.0, 0.0)), f.x), mix(wfH(i + vec2(0.0, 1.0)), wfH(i + vec2(1.0, 1.0)), f.x), f.y); }`;

export class RiversLayer {
  constructor(island, waveField = null, groundCells = 50) {
    this.group = new THREE.Group(); this.group.name = 'rivers'; this.waveField = waveField;
    const pos = [], uv = [], idx = [], riv = [], bed = [], flowDir = [], rockData = [], joins = [], seaMix = [];
    this.rollovers = [];
    this.batches = [];
    this.obstacles = riverObstacles(island, 256); this.flowIndex = new RiverFlowIndex();
    const ground = island.withoutBridges ? island.withoutBridges() : island;
    this.cell=CHUNK_M/groundCells;this.bedAt=cascadeBed(ground,this.cell);this.groundAt=(x,z)=>ground.height(x,z);
    this.dropFits=[];
    const pools = (island.lakes || []).filter(k => k.pool), poolOf = id => pools.find(k => k.id === id);
    // (inside a plunge pool the pool's own water is drawn: the river's ribbon stops at its edge)
    const inPool = (x, z, y) => pools.some(k => Math.abs(y-k.level)<1.5 && (x - k.x) ** 2 + (z - k.z) ** 2 < (k.r * 0.76) ** 2);
    const drops = [], acrossSamples = RIVER_ACROSS, NC = acrossSamples.length;
    for (const R of island.rivers) {
      const obstacles = this.obstacles.filter(o => o.river === R.id);
      const steps = new Set();
      for (const d of R.drops || []) if (d.kind === 'cascade') for (let k = d.i; k <= d.j; ++k) steps.add(k);
      const lips = new Set((R.drops || []).flatMap(d => d.kind === 'cascade' ? Array.from({length:d.steps},(_,k)=>d.i+k*2) : [d.i]));
      const fitted=new Map(), connections=new Map();
      for(const d of R.drops||[]){
        const fit=d.kind==='fall'?fitDropLip(d,this.bedAt,26,back=>inletAt(R,d,back)):{...d,stepJoins:[]};
        fit.riverId=R.id;
        if(d.kind==='fall'){
          fitted.set(d.i,{...R.pts[d.i],x:fit.x,y:fit.y,z:fit.z,w:fit.w,s:fit.s});this.dropFits.push(fit);
          connections.set(d.i,fit);
        }else for(let k=0;k<d.steps;k++){const join={};fit.stepJoins.push(join);connections.set(d.i+k*2,join);}
        drops.push(fit);
      }
      const point=k=>fitted.get(k)||R.pts[k];
      // At most 2 m longitudinal spacing; retain seven across for the hydraulic wave/query contract.
      const P = [];
      // a river that falls straight out of its tarn (its first point a lip, a few metres past the tarn's edge): its water
      // runs from inside the tarn to the lip (2026-10-03: bare rock showed between the lake and the falling water)
      const src = lips.has(0) && (island.lakes || []).find(k => !k.pool && Math.hypot(k.x - R.pts[0].x, k.z - R.pts[0].z) < k.r * 1.6);
      if (src) {
        const a = point(0), dx = a.x - src.x, dz = a.z - src.z, l = Math.hypot(dx, dz) || 1, from = Math.min(src.r*.8,Math.max(0,l-2)), n = Math.max(2, Math.ceil((l - from) / 2));
        for (let i = 0; i < n; i++) { const t = from + (l - from) * (i / n); P.push({ x: src.x + dx / l * t, z: src.z + dz / l * t, y: a.y, w: a.w * (1.6 - 0.6 * i / n), s: a.s - (l - t), slope: 0 }); }
      }
      for (let k = 0; k + 1 < R.pts.length; k++) {
        const a=point(k);let b=point(k+1);
        if(lips.has(k)){P.push({...a,slope:0,brk:true,step:steps.has(k),connection:connections.get(k)});continue;}
        // Pool carving can reach beyond the previous source sample. Trim the inlet rather than fold it backwards.
        if([...fitted].some(([lip,p])=>k<lip&&R.pts[k].s>=p.s))continue;
        const cut=[...fitted].find(([lip,p])=>k<lip&&R.pts[k].s<p.s&&R.pts[k+1].s>=p.s);if(cut)b=cut[1];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
        const slope = (a.y - b.y) / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));   // how steeply the water runs here
        for (let i = 0; i < n; i++) { const t = i / n; P.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, s: a.s + (b.s - a.s) * t, slope, step: steps.has(k) }); }
      }
      P.push({ ...R.pts.at(-1), slope: 0 });
      let distance=Infinity;
      for(let i=P.length-1;i>=0;i--){
        const q=P[i];if(q.connection)distance=0;else if(q.brk)distance=Infinity;
        else if(i+1<P.length)distance+=Math.hypot(P[i+1].x-q.x,P[i+1].z-q.z);
        q.join=joinWeight(Math.max(0,distance-2));
      }
      for(const q of P){q.riverId=R.id;q.travel=0;q.hide=inPool(q.x,q.z,q.y);}
      for(let i=0;i<P.length;i++){const a=P[Math.max(0,i-1)],b=P[i].brk?P[i]:P[Math.min(P.length-1,i+1)],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1;P[i].nx=-dz/l;P[i].nz=dx/l;}
      fitPoolOutlets(P,pools,R.id,this.flowIndex);
      fitEstuary(P,R.mouth,island.p?.seaLevel);
      measureRiverGrades(P);
      let travel=0;
      for(let i=1;i<P.length;i++){
        const a=P[i-1],b=P[i];
        travel+=Math.max(0,b.s-a.s)/riverSpeed(Math.min(1,(a.slope+b.slope)*1.5));
        b.travel=travel;
      }
      for(let i=0;i<P.length-1;i++)if(!P[i].brk&&!P[i].hide&&!P[i+1].hide)this.flowIndex.add(P[i],P[i+1],obstacles);
      const base = pos.length / 3;
      P.forEach((q, i) => {
        const obstacle = obstacles.find(o => Math.abs(q.s - o.s) < o.r * 9);
        // the water reaches a few metres past its channel (2026-10-03: the channel's steep sides showed as a dark
        // saw-tooth fringe on the coarser ground): where the bank rises above it, the bank hides it — the shore is where
        // the ground meets the water
        const a = P[Math.max(0, i - 1)], b = q.brk ? q : P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, hw = q.w / 2 + (q.step ? .36 : RIBBON_PAST);
        // five across: banks, shallows, the deep middle (each vertex knows where across it lies, for depth and foam)
        for (const f of acrossSamples) {
          const o = (f * 2 - 1) * hw;
          const x = q.x + nx * o, z = q.z + nz * o;
          pos.push(x, q.y + 0.04, z); joins.push(q.join); seaMix.push(q.seaMix??0);
          // Bed depth, not a guessed alpha based on width. Evaluated once, never per frame.
          bed.push(ground.height(Math.fround(x), Math.fround(z)) - Math.fround(q.y + 0.04)); flowDir.push(dx / l, dz / l, q.travel);
          rockData.push(obstacle ? x-obstacle.x : 0, obstacle ? z-obstacle.z : 0, obstacle ? obstacle.r * .8 : 0, obstacle?.speed || 1);
          uv.push(o / 6, q.s / 6);
          riv.push(o / (q.w / 2), q.w, Math.min(1, Math.max(0, q.slope * 3)));   // across: −1..1 over the water, beyond on the banks
        }
        if(q.connection && i>0){
          const row=base+i*NC, prev=row-NC, length=Math.hypot(q.x-a.x,q.z-a.z)||1;
          const inlet=acrossSamples.map((_,c)=>pos.slice((row+c)*3,(row+c+1)*3));
          const tangent=inlet.map((p,c)=>p.map((v,k)=>(v-pos[(prev+c)*3+k])/length));
          Object.assign(q.connection,{inlet,tangent,riverRow:row,dx:dx/l,dz:dz/l});
        }
        if (i + 1 < P.length && !q.brk && !q.hide && !P[i + 1].hide && !(q.seaMix===1 && P[i+1].seaMix===1)) { const o = base + i * NC; for (let k = 0; k < NC - 1; k++) idx.push(o + k, o + k + 1, o + k + NC, o + k + 1, o + k + NC + 1, o + k + NC); }   // facing up
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRiver', new THREE.Float32BufferAttribute(riv, 3));
    g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flowDir, 3));
    g.setAttribute('aRock', new THREE.Float32BufferAttribute(rockData, 4));
    g.setAttribute('aSeaMix', new THREE.Float32BufferAttribute(seaMix, 1));
    g.setAttribute('aJoin', new THREE.Float32BufferAttribute(joins, 1));
    g.setIndex(idx); g.computeVertexNormals();
    this.fluid=new RiverFluid(this.flowIndex,ground,this.obstacles,{n:groundCells>=50?104:72,cell:groundCells>=50?1:1.5});this.flowIndex.fluid=this.fluid;
    this.mat = inlandWater('river', waveField, this.fluid);
    this.water = new THREE.Mesh(g, this.mat); this.water.renderOrder = 1.1; // Blend over the sea (1) regardless of camera sorting.
    this.water.receiveShadow = true;
    this.water.onBeforeRender = hullsUpdate;
    this.group.add(this.water);
    this.surface=new InlandSurface(this.fluid,waveField,this.water);
    this.mats = [this.mat]; this.geos = [g];
    this.interactions = buildRiverInteractions(this.obstacles,this.fluid); this.group.add(this.interactions);
    if (drops.length) {
      // The same fitted ground is used by lip placement, rock seams and shallow run-out.
      this.runout = [];
      this.buildFalls(island, drops, poolOf);
      this.bedAt = null;
      this.runout = new Float32Array(this.runout);
      this.fluid.impacts=this.rollovers;
      this.updateFallEffects=bindFallEffects(this.rollovers,this.batches);
    }
  }

  refreshBed(island, changes) {
    const ground = island.withoutBridges?.() ?? island;
    this.fluid?.invalidate(ground);
    refreshRiverBed(this.surface.source(this.water),ground,changes);
    if(this.water.geometry!==this.surface.source(this.water))refreshRiverBed(this.water.geometry,ground,changes);this.surface.rebuild();
    if(this.poolFoam)refreshRiverBed(this.poolFoam,ground,changes);
    if(this.rockGeo)refreshRockBed(this.rockGeo,this.rockAnchor,cascadeBed(ground,this.cell),changes,this.rockNormalIndex);
    if(!this.runout?.length||!changes.some(e=>e.kind!=='clear'&&e.kind!=='plant'))return;
    const p = this.curtain.attributes.position, bedAt = cascadeBed(ground, this.cell);
    let first = p.count, last = -1;
    for (let q = 0; q < this.runout.length; q += 3) {
      const i = this.runout[q];
      const y = Math.fround(Math.max(this.runout[q+1], Math.min(this.runout[q+2], bedAt(p.getX(i),p.getZ(i))+.32)));
      if (p.getY(i) === y) continue;
      p.setY(i,y);
      first = Math.min(first,i); last = i;
    }
    if (last >= first) {
      p.addUpdateRange(first*3, (last-first+1)*3);
      p.needsUpdate = true;
    }
  }

  /** Build terrain-supported waterfalls and creek cascades once. Curtains, pool foam, rock, spray, droplets
   * and mist are each batched across the island; no per-drop scene pass or simulation target. */
  buildFalls(island, drops, poolOf) {
    const B = {
      cp: [], cf: [], cb: [], ci: [], far: [], mask: [],          // curtains: position, aFall (across, t, fall time, width), aFallB (opacity, seed)
      fp: [], ff: [], fi: [], fb: [], fv: [],                  // white water on the pools: position, aFoam (r 0..1, x, z m from its middle, seed)
      wp: [], wc: [], wi: [], ww: [], anchor: [], rockFar: [], // small supported lip caps only: position, colour, wetness
      sp: [], sa: [], si: [], sv: [],          // impact fans: launch point, patch coords, seed, throw velocity
      dp: [],                                  // droplets: base x, y, z, seed; F, angle, reach, -
      mist: [], ranges: [],
    };
    const rivers = island.rivers;
    const offset = () => ({ curtain: B.ci.length, far: B.far.length, foam: B.fi.length,
      rock: B.wi.length, rockFar: B.rockFar.length, spray: B.si.length, drop: B.dp.length / 8, mist: B.mist.length / 8 });
    for (const [n,d] of drops.entries()) {
      const start = offset();
      this.buildDrop(B, d, n, island, poolOf(d.pool), rivers);
      B.ranges.push([d,start,offset()]);
    }
    for(let i=0;i<B.fp.length;i+=3)B.fb.push(this.groundAt(Math.fround(B.fp[i]),Math.fround(B.fp[i+2]))-Math.fround(B.fp[i+1]));
    this.finishFalls(B);this.groundAt=null;
  }

  buildDrop(B,d,n,island,pool,rivers){
    if(d.kind==='cascade')return this.cascade(B,d,n,pool,rivers.find(R=>R.id===d.riverId),island);
    const sheet=this.rollover(B,d,d.F,d.v,d.style==='veil'?.78:.94,n*3);
    this.ledge(B,d,island,d.w+.6,0,d.thick);
    const W=d.w+d.F*.12,Rf=Math.max(2.5,Math.min(pool?pool.r*.8:8,2+W*.45+d.F*.06));
    this.foamDisc(B,d,sheet.end,0,d.y-d.F+.05,Rf,n);
    this.splashAt(B,d,sheet.end,0,d.y-d.F,W,d.F,n);
  }

  at(d,along,y,side){return[d.x+d.dx*along-d.dz*side,y,d.z+d.dz*along+d.dx*side];}

  /** Exact same seven inlet vertices and tangents as the upstream ribbon. A smooth
   * drawdown transitions to gravity acceleration, with no scalloped position jump or sqrt(age) cusp. */
  rollover(B,d,F,v,opac,seed){
    const inlet=d.inlet||RIVER_ACROSS.map(f=>this.at(d,0,d.y+.04,(f*2-1)*(d.w*.5+.36)));
    const tangent=d.tangent||inlet.map(()=>[d.dx,d.slope||0,d.dz]);
    const sheet=makeRollover({inlet,tangent,dx:d.dx,dz:d.dz,F,v,length:d.length||1.6,drawdown:d.drawdown??.38,spread:F*.12});
    const offset={curtain:B.cp.length/3,foam:B.fp.length/3,spray:B.sp.length/3,drop:B.dp.length/8,mist:B.mist.length/8};
    const rows=rolloverRows(sheet),start=B.cp.length/3,NC=6,T=sheet.length/v+sheet.time;
    // Continue through the receiving free surface: a receding wave must
    // not expose a cut-off horizontal edge hanging above the pool.
    const impactVy=(3*sheet.drawdown/sheet.length-sheet.slope)*v+G*sheet.time;
    rows.push(sheet.end+v*Math.min(.14,.5/Math.max(1,impactVy)));
    const mask=inlet.map(p=>Math.max(0,Math.min(1,(p[1]-this.bedAt(p[0],p[2]))/.15)));
    rows.forEach(x=>{const age=x/v,t=age/T;
      for(let c=0;c<=NC;c++){
        const q=rolloverPoint(sheet,x,c);B.cp.push(...q);B.cf.push(RIVER_ACROSS[c],t,T,d.w+F*.12*t);B.cb.push(opac,seed,d.dx,d.dz);B.mask.push(mask[c]);
      }
    });
    curtainGrid(start,NC,rows.length,B.ci);curtainGrid(start,NC,rows.length,B.far,3);
    this.rollovers.push({sheet,start,offset,ages:rows.map(x=>Math.min(1,x/sheet.end)),firstStep:rows[1],rowCount:rows.length,riverRow:d.riverRow,drop:d});return sheet;
  }

  /** Churned white water spreading over the water where a fall lands (stretched downstream by the current). */
  foamDisc(B, d, along, side, y, Rf, seed) {
    const NRf = Math.min(8, Math.ceil(Rf*.5)+2), NAf = Rf < 6 ? 18 : 32, f0 = B.fp.length / 3, [ix, , iz] = this.at(d, along, y, side), sx = -d.dz, sz = d.dx;
    B.fp.push(ix, y, iz); B.ff.push(0, 0, 0, seed);
    for (let r = 1; r <= NRf; r++) for (let a = 0; a < NAf; a++) {
      const an = a / NAf * Math.PI * 2, rr = r / NRf, ex = Math.cos(an) * Rf * rr, ez = Math.sin(an) * Rf * rr * 0.85, fwd = Math.max(0, ex) * 0.5;
      B.fp.push(ix + d.dx * (ex + fwd) + sx * ez, y, iz + d.dz * (ex + fwd) + sz * ez); B.ff.push(rr, d.dx*(ex+fwd)+sx*ez, d.dz*(ex+fwd)+sz*ez, seed);   // (its place in metres, not its angle: an angle wraps, and the wedge where it did drew a streak)
    }
    for(let i=f0;i<B.fp.length/3;i++)B.fv.push(Math.max(.45,Math.min(2.2,d.v||1.1)));
    const at = (r, a) => (r === 0 ? f0 : f0 + 1 + (r - 1) * NAf + (a % NAf));
    for (let a = 0; a < NAf; a++) B.fi.push(at(0, 0), at(1, a + 1), at(1, a));
    for (let r = 1; r < NRf; r++) for (let a = 0; a < NAf; a++) B.fi.push(at(r, a), at(r, a + 1), at(r + 1, a + 1), at(r, a), at(r + 1, a + 1), at(r + 1, a));
  }

  /**
   * Where falling water strikes water (2026-10-03: "some kind of mist/splash effect at the bottom"): a skirt of spray
   * bursting up round it, droplets thrown out on their arcs, and mist billowing up and drifting downstream — all bigger
   * for a taller, wider fall.
   */
  splashAt(B, d, along, side, y, Wl, F, seed) {
    const [ix, , iz] = this.at(d, along, y, side), Rb = .6+Wl*.27;
    // Same seed after a terrain edit: neighbouring sprays never jump to a new arrangement.
    let state = (Math.imul(Math.floor(ix * 127), 73856093) ^ Math.imul(Math.floor(iz * 71), 19349663)) >>> 0;
    const rand = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
    impactFan(B,ix,y,iz,d.dx,d.dz,Wl,F,rand);
    const nd = Math.round(24 + Math.min(F, 120) * .85 + Wl * 2);
    for (let k = 0; k < nd; k++) { const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * Rb; B.dp.push(ix + Math.cos(a) * rr, y, iz + Math.sin(a) * rr, rand(), F, rand() * Math.PI * 2, rand(), 0); }
    const nm = Math.round(5 + Math.min(50, F * .45) + Wl * .7);
    for (let m = 0; m < nm; m++) { const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * Rb * 1.2; B.mist.push(ix + Math.cos(a) * rr, y, iz + Math.sin(a) * rr, rand(), F, d.dx, d.dz, Rb * 1.5); }
  }

  /**
   * Smaller creek drops use free-falling sheets over the existing terrain, with spray, impact foam and a little
   * basin mist. No added stone sill, bank casing or retaining wall.
   */
  cascade(B, d, n, pool, R, island) {
    if (!R) return;
    const P = R.pts;
    // Leave creek banks and the exposed bed to the terrain; do not lay a rock casing over them.
    for (let k = 0; k < d.steps; k++) {
      const A = P[d.i + 2 * k], Bq = P[d.i + 2 * k + 1], C = P[Math.min(P.length - 1, d.i + 2 * k + 2)];
      if (!A || !Bq) break;
      const l = Math.hypot(Bq.x - A.x, Bq.z - A.z) || 1, sd = { ...d, x: A.x, y: A.y, z: A.z, dx: (Bq.x - A.x) / l, dz: (Bq.z - A.z) / l, w: A.w };
      // Every short step gets a real free-falling sheet; the river ribbon now stops at its lip.
      const h = A.y - Bq.y, lb = Math.hypot(C.x - Bq.x, C.z - Bq.z) || 1;
      if (h > .08) {
        Object.assign(sd,d.stepJoins?.[k]||{});
        sd.length=Math.min(1.6,l*.25);sd.drawdown=Math.min(.1,h*.05);
        const slope=sd.tangent?.[3]?.[1]||0,energy=Math.max(.01,h+slope*l-sd.drawdown-3*sd.drawdown/sd.length*(l-sd.length));
        const speed=Math.sqrt(G*(l-sd.length)**2/(2*energy));
        this.rollover(B,sd,h,speed,.99,n+k*.1);
        // Small drops expose the existing worn bed, not one rectangular sill per step.
        // Froth follows each landing, not just the final basin.
        this.foamDisc(B, sd, l+.25, 0, Bq.y+.08, Math.min(A.w*.39, lb*.42), n+k*.1);
      }
      const sb = { ...d, x: Bq.x, y: Bq.y, z: Bq.z, dx: (C.x - Bq.x) / lb, dz: (C.z - Bq.z) / lb };
      if (h > .08) this.splashAt(B, sb, 0.5, 0, Bq.y, A.w * 0.5, h, n + k * 0.1);
    }
    const end = P[d.j], prev = P[d.j - 1], l = Math.hypot(end.x - prev.x, end.z - prev.z) || 1;
    const se = { ...d, x: end.x, y: end.y, z: end.z, dx: (end.x - prev.x) / l, dz: (end.z - prev.z) / l };
    this.foamDisc(B, se, 1.5, 0, end.y + 0.05, Math.max(2, Math.min(pool ? pool.r * 0.7 : 4, 1.5 + d.w * 0.4)), n);
  }

  /** Add one continuous eroded surface to the shared rock batch. No freestanding slabs or columns. */
  appendRock(B,mesh){
    const base=B.wp.length/3;
    for(let i=0;i<mesh.position.length;i+=3){
      const x=Math.fround(mesh.position[i]),y=Math.fround(mesh.position[i+1]),z=Math.fround(mesh.position[i+2]),k=i/3;
      B.wp.push(x,y,z);const tone=.21+.045*stoneNoise(x*.13,z*.13),warm=stoneNoise(x*.031+3,z*.031);
      B.wc.push(tone*(.96+.08*warm),tone,tone*(.96-.03*warm));B.ww.push(mesh.wet[k]);
      B.anchor.push(y,this.bedAt(x,z),mesh.anchor?.[k]??1);
    }
    for(const i of mesh.index)B.wi.push(base+i);for(const i of mesh.far)B.rockFar.push(base+i);
  }
  ledge(B,d,island,W,ov,thick,gap=null,back=4){this.appendRock(B,erodedSill(d,this.bedAt,{width:W,overhang:ov,thickness:thick,back,gap}));}

  /** The falls' meshes, one draw call each, from the lists buildFalls filled. */
  finishFalls(B) {
    const geo = (P, attrs, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); for (const [name, A, k] of attrs) g.setAttribute(name, new THREE.Float32BufferAttribute(A, k)); if (I) g.setIndex(I); g.computeBoundingSphere(); return g; };
    const batch = (mesh,key,radius,far) => this.batches.push(new FallBatch(mesh, B.ranges, key, radius, far));
    const add = [];
    // ---- the curtains
    if (B.cp.length) {
      const cg = geo(B.cp, [['aFall', B.cf, 4], ['aFallB', B.cb, 4], ['aFallMask',B.mask,1]], B.ci); cg.computeVertexNormals();
      this.curtain = cg;
      const cm = new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.12,ior:1.333,metalness:0,transparent:true,premultipliedAlpha:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,envMapIntensity:1});
      cm.onBeforeCompile=sh=>{
        sh.uniforms.uWTime=GU.uTime;sh.uniforms.uWDay=GU.uDay;sh.uniforms.uWind=GU.uWind;
        sh.vertexShader=NOISE_GLSL+`uniform float uWTime;uniform vec4 uWind;attribute vec4 aFall,aFallB;attribute float aFallMask,aDelivery;varying float vFallMask;varying vec4 vFall,vFallB;varying vec3 vFallWorld;
          `+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vFall=aFall;vFallB=aFallB;vFallMask=aFallMask*min(1.,aDelivery);vFallB.x*=mix(.85,1.1,clamp(aDelivery,0.,1.));
          float age=aFall.y*aFall.z,launch=uWTime-age+aFallB.y*17.0;
          vec2 dir=normalize(aFallB.zw+vec2(.0001,0)),side=vec2(-dir.y,dir.x);
          // Inlet packets retain their launch phase while gravity accelerates them down the ballistic sheet.
          float pulse=wfN(vec2(launch*1.7,aFall.x*3.0+aFallB.y))-.5;
          float fold=wfN(vec2(aFall.x*aFall.w*1.2,launch*2.3+5.0))-.5;
          // The lip stays fixed; wind catches the more aerated fringes with time aloft.
          float t=clamp(aFall.y,0.,1.),fallAge=clamp(age,0.,aFall.z);
          transformed.xz+=dir*(pulse*.28*fallAge+fold*.14*t)+side*fold*.11*t;
          transformed.xz+=clamp(uWind.xz,vec2(-14),vec2(14))*(.013*fallAge*t)*(.3+abs(aFall.x-.5));
          `).replace('#include <project_vertex>',`#include <project_vertex>
          vFallWorld=(modelMatrix*vec4(transformed,1)).xyz;`);
        sh.fragmentShader=NOISE_GLSL+WATER_GLSL+`uniform float uWTime,uWDay;varying float vFallMask;varying vec4 vFall,vFallB;varying vec3 vFallWorld;
          `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          float c=vFall.x,t=clamp(vFall.y,0.,1.),T=vFall.z,W=vFall.w,seed=vFallB.y,age=vFall.y*T;
          float launch=uWTime-age+seed*17.,cx=(c-.5)*W;
          float px=length(fwidth(vFallWorld));
          float fallMetres=4.905*max(age,0.)*max(age,0.);
          float aeration=smoothstep(.12,clamp(2.0*T*T,.2,3.5),fallMetres);
          // Loose braids, with faster, smaller eddies breaking off. Filter fine strands away
          // before they are a pixel wide so the broken columns don't sparkle from a plane.
          float braid=wfN(vec2(cx*.79+seed,launch*2.7));
          float weave=cx+(braid-.5)*(.24+.44*t);
          float packet=wfN(vec2(weave*2.6,launch*5.+9.));
          float silk=.5,lace=.43;
          if(px<.21) {
            float fade=1.-smoothstep(.038,.21,px);
            silk=mix(.5,wfN(vec2(weave*8.9+seed,launch*7.3)),fade);
            lace=mix(.43,waterFoam(vec2(weave*4.2+packet,launch*14.+braid),px*4.2),fade);
          }
          float sheet=wfN(vec2(cx*.38+seed*3.,launch*1.3));
          float pulse=sheet*.42+braid*.24+packet*.24+silk*.1;
          float edge=abs(c-.5)*2.+(packet-.5)*.18*t;
          float side=1.-smoothstep(.76,.99,edge);
          float gaps=smoothstep(.15,.57,pulse+lace*.1);
          float runout = smoothstep(1.15,1.44,vFall.y+(packet-.5)*.034);
          float wEdge=mix(1.,side,smoothstep(.02,.2,t))*vFallMask*vFallB.x*mix(1.,.28+.72*gaps,aeration)*(1.-runout);
          float wFoam=aeration*clamp(.05+.84*smoothstep(.25,.72,pulse)+lace*.15,0.,1.);
          // The denser, short arc over a step carries a train of foam into its next pool.
          float stepWater=1.-smoothstep(1.2,2.2,T);
          wFoam=mix(wFoam,.18+.67*smoothstep(.2,.78,sheet)+.15*lace,stepWater*smoothstep(.46,1.,t)*.64);
          wFoam *= 1.-.65*runout;
          // Thinning follows acceleration along the ballistic arc.
          float thinning=inversesqrt(1.+2.*9.81*fallMetres/12.);
          float thickness=.27*thinning*(.4+sheet*.8+packet*.3);
          float wBody=max(1.-exp(-thickness*1.6),wFoam*.95+stepWater*aeration*.18);
          diffuseColor.rgb=mix(waterBody(thickness,.55),vec3(.77,.875,.935),wFoam);
          `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=.08+wFoam*.55+smoothstep(.1,.55,px)*.15;`)
          .replace('#include <normal_fragment_maps>',`
          vec3 fallN=normalize(cross(dFdx(vFallWorld),dFdy(vFallWorld)));
          if(dot(fallN,cameraPosition-vFallWorld)<0.0)fallN=-fallN;
          vec3 across=vec3(-vFallB.w,0.,vFallB.z);
          fallN+=across*((silk-.5)*.18+(packet-.5)*.16)*(1.-smoothstep(.1,.55,px));
          normal=normalize(mat3(viewMatrix)*fallN);`)
          .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
          totalEmissiveRadiance+=vec3(.1,.14,.15)*wFoam*(.08+.92*uWDay);`);
        waterOutput(sh);
      };
      cm.customProgramCacheKey=()=> 'waterfall-continuous-rollover-v8';
      const m = new THREE.Mesh(cg, cm); m.renderOrder = 3; add.push([m, cm, cg]); batch(m, 'curtain', 510, B.far);
    }
    // ---- the white water on the pools
    if (B.fp.length) {
      const fg = geo(B.fp, [['aFoam', B.ff, 4], ['aBed',B.fb,1], ['aFoamSpeed',B.fv,1], ['normal', new Float32Array(B.fp.length).map((_, q) => (q % 3 === 1 ? 1 : 0)), 3]], B.fi);
      this.poolFoam=fg;
      const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      fm.onBeforeCompile = sh => {
        sh.uniforms.uWTime = GU.uTime; sh.uniforms.uWDay = GU.uDay;
        const fft=!!this.waveField?.waves;
        Object.assign(sh.uniforms,this.fluid.uniforms,RIPPLE_U,this.waveField?.uniforms||{uTime:GU.uTime,uWind:GU.uWind,uWaveH:{value:.065},uWaveLength:{value:18}});
        sh.vertexShader=RIVER_FLUID_GLSL+`attribute float aDelivery;varying float vDelivery;attribute vec4 aFoam;attribute float aBed,aFoamSpeed;varying vec2 vBoil;varying vec4 vFoam; varying float vPoolDist,vFoamDepth,vFoamSpeed;uniform float uTime,uWaveH;uniform vec4 uWind;
          ${fft?OCEAN_GLSL:GERSTNER_GLSL}
          ${RIPPLE_GLSL}
          vec3 poolDisp(vec2 p){${fft?'return ocDisp(p,1.2);':'vec3 n;float c;return gerstnerFiltered(p,1.2,n,c);'}}
          `+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vDelivery=aDelivery;vFoam=aFoam;vFoamSpeed=aFoamSpeed;vPoolDist=distance(cameraPosition,position);vec2 p=(modelMatrix*vec4(position,1)).xz;
          vec2 q=p-poolDisp(p).xz;q=p-poolDisp(q).xz;q=p-poolDisp(q).xz;
          float w=rfWeight(p,position.y,rfRead(uRiverFluidMeta,p));
          vec4 state=rfRead(uRiverFluid,p);
          transformed.y+=poolDisp(q).y+rippleAt(p,position.y).r*(1.-w)+state.r*w;
          vBoil=mix(normalize(aFoam.yz+vec2(.01,0.))*vFoamSpeed,state.gb,w);
          vFoamDepth=transformed.y-position.y-aBed;`);
        sh.fragmentShader = 'uniform float uWTime, uWDay;\nvarying float vDelivery;varying vec2 vBoil;varying vec4 vFoam; varying float vPoolDist,vFoamDepth,vFoamSpeed;\n' + NOISE_GLSL + WATER_GLSL + '\n' + sh.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
          // Only the turbulent impact core sits above the water. Its
          // trailing bubbles are transported on the receiving surface.
          float rr=vFoam.x, seed=vFoam.w;
          vec2 q=vFoam.yz,vel=vBoil+q*inversesqrt(.3+dot(q,q))*.7;
          float t=fract(uWTime*.83),blend=.5-.5*cos(t*6.283185);
          vec2 a0=q-vel*(t/.83),a1=q-vel*(fract(t+.5)/.83)+7.;
          float boil=mix(wfN(a1*1.42+seed),wfN(a0*1.42+seed),blend);
          float px=length(fwidth(q));
          float lace=mix(waterFoam(a1*3.,px*3.),waterFoam(a0*3.,px*3.),blend);
          float a=smoothstep(.19,.69,boil)*(1.-smoothstep(.08,.69,rr));
          float skirt=smoothstep(.2,.88,lace+.24*boil)*(1.-smoothstep(.16,.89,rr));
          diffuseColor.rgb = mix(vec3(.61,.78,.82),vec3(.93,.965,.99),.35+lace*.65);
          // Keep only the near-impact boil. The solver advects the trailing foam.
          diffuseColor.a=min(1.,vDelivery)*max(a*.83,skirt*.76)*(1.-smoothstep(.32,.94,rr))*(1.-smoothstep(700.,1050.,vPoolDist))*smoothstep(0.,max(.12,fwidth(vFoamDepth)*1.2),vFoamDepth);`)
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\ntotalEmissiveRadiance += vec3(0.5, 0.55, 0.6) * (0.06 + 0.25 * uWDay);');
      };
      fm.customProgramCacheKey = () => 'waterfall-downstream-foam-v6-' + !!this.waveField?.waves;
      const m = new THREE.Mesh(fg, fm); m.renderOrder = 2; add.push([m, fm, fg]); batch(m, 'foam', 1150);
    }
    // One terrain-fitted rock batch, with smooth weathered relief instead of flat-shaded masonry.
    if(B.wp.length){
      const wg=geo(B.wp,[['color',B.wc,3],['aRockWet',B.ww,1]],B.wi);wg.computeVertexNormals();
      this.rockGeo=wg;this.rockAnchor=new Float64Array(B.anchor);this.rockNormalIndex=wg.index.clone();
      const wm=fallRockMaterial(GU.uWet,this.cell>3),m=new THREE.Mesh(wg,wm);
      m.castShadow=true;m.receiveShadow=true;add.push([m,wm,wg]);batch(m,'rock',180,B.rockFar);
    }
    // ---- the skirts of spray bursting up where falls land: torn white veils rising and thinning, flickering upward
    const impactUniforms={...this.fluid.uniforms,uTime:GU.uTime,uDay:GU.uDay,uWind:GU.uWind};
    if (B.sp.length) {
      const sg = geo(B.sp, [['aSpray', B.sa, 4],['aThrow',B.sv,3]], B.si);
      sg.boundingSphere.radius+=18;
      const sm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms:impactUniforms,
        vertexShader:RIVER_FLUID_GLSL+LANDING_GLSL+FAN_VERTEX,
        fragmentShader:NOISE_GLSL+FAN_FRAGMENT,
      });
      const m = new THREE.Mesh(sg, sm); m.renderOrder = 4; add.push([m, sm, sg]); batch(m, 'spray', 540);
    }
    const particles = (data, name) => {
      const g = new THREE.BufferGeometry();
      const stream = new THREE.InterleavedBuffer(new Float32Array(data), 8);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(stream, 3, 0));
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(stream, 4, 0));
      g.setAttribute(name+'B', new THREE.InterleavedBufferAttribute(stream, 4, 4));
      g.computeBoundingSphere(); g.boundingSphere.radius += 150; // including wind drift and spray
      return g;
    };
    // ---- droplets thrown out on their arcs
    if (B.dp.length) {
      const dg = particles(B.dp, 'aDrop');
      const dm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms:impactUniforms,
        vertexShader: RIVER_FLUID_GLSL+LANDING_GLSL+`attribute float aDelivery;attribute vec4 aDrop, aDropB; uniform float uTime; varying float vA;
          void main() {
            float impact=sqrt(19.62*aDropB.x),ang=aDropB.y,k=aDropB.z;
            float vh=impact*(.04+.12*k),vu=impact*(.035+.16*fract(k*7.3));
            float life=2.*vu/9.81,t=fract(uTime/life+aDrop.w),tau=t*life;
            vec3 p=aDrop.xyz+vec3(cos(ang)*vh*tau,landingHeight(aDrop.xyz)+tau*(vu-4.905*tau),sin(ang)*vh*tau);
            vA=min(1.,aDelivery)*smoothstep(0.,.09,t)*(1.-smoothstep(.67,1.,t)) * (1.-smoothstep(110.,220.,distance(p,cameraPosition)));
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((0.045 + 0.09 * k) * 400.0 / -mv.z, 0.7, 8.0);
          }`,
        fragmentShader: `uniform float uDay; varying float vA;
          void main() { vec2 c = gl_PointCoord - 0.5; float r = dot(c, c); if (r > 0.25 || vA < 0.01) discard; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * (0.4 + 0.6 * uDay), vA * 0.75 * (1.0 - r * 4.0)); }`,
      });
      const m = new THREE.Points(dg, dm); m.renderOrder = 4; add.push([m, dm, dg]); batch(m, 'drop', 250);
    }
    // ---- mist: billowing up from where falls land, drifting downstream, thinning as it rises
    if (B.mist.length) {
      const mg = particles(B.mist, 'aMist');
      const mm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms:impactUniforms,
        vertexShader: RIVER_FLUID_GLSL+LANDING_GLSL+`attribute float aDelivery;attribute vec4 aMist, aMistB; uniform vec4 uWind; uniform float uTime; varying float vA;
          void main() {
            float F=aMistB.x,impact=sqrt(19.62*F),R=aMistB.w;
            float life=1.4+.076*impact+1.2*fract(aMist.w*7.);
            float t=fract(uTime/life+aMist.w),age=t*life;
            // Mist loses horizontal impact speed as the wind entrains it.
            float lag=1.-exp(-age);
            vec2 drift=aMistB.yz*.062*impact*lag+uWind.xz*.54*(age-lag);
            vec2 jitter=vec2(sin(aMist.w*40.+age),cos(aMist.w*31.+age))*.36*R*t;
            vec3 p=aMist.xyz+vec3(drift.x+jitter.x,landingHeight(aMist.xyz)+.08+.095*impact*age/(1.+.24*age),drift.y+jitter.y);
            vA = min(1.,aDelivery)*(1.0 - t) * smoothstep(0.0, 0.12, t) * (1.-smoothstep(520.,850.,distance(p,cameraPosition)));
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((1.7 + impact * .078 + R * 0.25 + 6.0 * t) * 300.0 / -mv.z, 1.0, 180.0);
          }`,
        fragmentShader: `uniform float uDay; varying float vA;
          void main() { vec2 c = gl_PointCoord - 0.5; float r = dot(c, c); if (r > 0.25) discard; gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * (0.38 + 0.62 * uDay), vA * 0.22 * exp(-r * 15.0)); }`,
      });
      const m = new THREE.Points(mg, mm); m.renderOrder = 5; add.push([m, mm, mg]); batch(m, 'mist', 1000);
    }
    for (const [m, mat, g] of add) { this.group.add(m); this.mats.push(mat); this.geos.push(g); }
  }

  update(position,camera) {
    if(!position)return;
    const time=GU.uTime.value;
    const direction=camera?.getWorldDirection?.(this.look??=new THREE.Vector3());
    this.fluid.update(position,time,this.waveField?.uniforms.uRiverSediment?.value??.04,this.waveField?.weather?.wind,direction);
    this.surface.update(position);
    this.interactions?.userData.update?.(position,time);
    this.updateFallEffects?.();
    for(const b of this.batches)b.update(position);
  }
  dispose() { this.surface?.dispose();this.fluid?.dispose();this.interactions?.userData.dispose?.(); for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); }
}
