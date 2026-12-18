// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The island around the city (WP4.2, WP4.16): terrain tiles in a distance-based quadtree (full 8 ft detail near the
// camera, coarser with distance), built in a worker and swapped in only when a whole subtree is ready (no holes, no
// overlaps), the endless ocean, the lakes, and natural scatter (trees, bushes, rocks) as instanced meshes on the
// nearest tiles. Budgets per quality level: tile resolution, detail distance, scatter radius, shadows.
import { laysOwnGround } from '/shared/world-modules.js';
import * as THREE from 'three';
import { wearUniforms, wearGLSL } from './tyre-wear.js';
import { GU, wettable } from './scene.js';
import { focusBed } from './bed-tessellation.js';
import { terrainChannel } from './terrain-channel.js';
import { beginPool, selectRoot, finishPool } from './scatter-stream.js';
import { Ocean, shoreFoam, underwater } from './water.js';
import { OceanAtlas } from './ocean-habitat.js';
import { bankStone } from './river-boulders.js';
import { fitLakeRim } from './inland-domain.js';
import { inlandWater } from './inland-water.js';
import { InlandWaves } from './inland-waves.js';
import { WaterDisturbances } from './water-disturbances.js';
import { createOceanWaves } from './ocean-fft.js';
import { groundDetail } from './ground-detail.js';
import { rf } from '../core/render-flags.js';
import { bakeGround } from './ground-bake.js';
import { countrysideMaterial, countrysideMesh, COUNTRYSIDE_R, SMALL_K } from './countryside.js';
import { meadowPlant } from './meadow.js';
import { meadowFlow } from './biome-light.js';
import { woodline, woodlineAtlas, woodlineShader, WOODLINE_PROJECT } from './woodline.js';
import { coconutPalm } from './palm.js';
import { palmMap } from './palm-atlas.js';
import { branchCanopy, canopyMap } from './branch-canopy.js';
import { fieldClose } from './field-close.js';
import { grainMap, withStraw } from './grain-bed.js';
import { rowCrop } from './row-crops.js';
import { fieldPlant } from './field-plants.js';
import { natureFinish } from './nature-finish.js';
import { iceMaterial } from './tarn-ice.js';
import { natureModels } from './nature-models.js';
import { buildingPads } from '/shared/island-build.js';
import { hasCity } from '/shared/city.js';
import { bus } from '../core/state.js';
import { hullsUpdate } from './water-marks.js';
import { toWorld } from '/shared/geom.js';
import { CHUNK_M, tarnShore } from '/shared/terrain.js';
import { ECO_MARGIN } from '/shared/biome.js';
import { fadeable, FADE_S, FADE_GLSL, holeable, holeUniforms, HOLE_N } from './fade.js';

// n0: cells per full-detail tile (50 = the canonical 8 ft grid), n: cells for coarser tiles, split: detail distance
// in tile sizes, scatter: radius (m) and instance caps, shadowR: scatter within this radius casts shadows, lodR: trees
// within it are drawn in full detail (render/nature-models.js), grassR / grassCap: grass tufts and wild flowers; ocean: the
// sea's wave simulation (render/ocean-fft.js: samples across, cascade sizes) — none: the simpler Gerstner sea.
const Q = {
  low: { n0: 25, n: 16, split: 0.75, poolBudget: 120e3, silhouettes: true, scatterR: 310, scatterCap: 3200, shadowR: 0, lodR: 0, minLevel: 0, maxTiles: 40, uploads: 1, uploadMs: 2, gm: 32, ocean: null },
  medium: { n0: 25, n: 40, split: 0.85, poolBudget: 300e3, scatterR: 280, scatterCap: 9000, shadowR: 0, lodR: 70, grassR: 45, grassCap: 7000, minLevel: 0, maxTiles: 60, uploads: 1, uploadMs: 3, gm: 48, ocean: { n: 64, sizes: [420, 90, 19] } },
  high: { n0: 50, n: 50, split: 1.25, poolBudget: 600e3, scatterR: 520, scatterCap: 40000, shadowR: 170, lodR: 170, grassR: 76, grassCap: 24600, minLevel: 0, maxTiles: 90, uploads: 2, uploadMs: 4, gm: 96, ocean: { n: 128, sizes: [503, 67, 11.3] } },
};
// Ground heights the browser keeps (shared/terrain.js GroundQuery: 400 ft chunks, ~10 KB each): enough for everything
// asking each frame — residents, cars, animals, boats — over the view, so none is recomputed frame after frame.
const GROUND_CHUNKS = 384;
const ROOT_LEVEL = 7;
// Streaming ahead (2026-10-04: driving, "the other area takes time to load and suddenly appears"): tiles are built
// for where the camera will be LOOK_S seconds on (at most LOOK_MAX m), and finer ones out to MARGIN x the distance they
// are switched in at, all round — ready before they are needed; behind what is wanted now in the queue (AHEAD_M).
const LOOK_S = 3, LOOK_MAX = 600, MARGIN = 1.35, AHEAD_M = 150;
// A few steps are much smaller than even the narrowest split hysteresis band.
// Refresh the prediction independently when the camera comes to rest.
const PLAN_STEP = 3;
// Keep the camera's footprint on flyovers. Pad the CPU cull past the
// last dither pixel by more than a normal pool refill stride.
const FLYOVER = 220, FRINGE_PAD = 16;
// The coarsest tiles that carry trees (thinned: terrain.worker.js treeLevel) — past them, no trees stand
const FAR_TREE_LEVEL = 2;
const PIN_LEVEL = 5;   // tiles this coarse (≈ 3.9 km) cover the island from the start and are always kept
const tileDist = (m, c) => { const S = CHUNK_M * 2 ** m.level, dx = Math.max(m.x0 - c.x, 0, c.x - m.x0 - S), dz = Math.max(m.z0 - c.z, 0, c.z - m.z0 - S); return dx * dx + dz * dz; };   // 400 ft × 2^7 ≈ 15.6 km: a couple of roots cover the island and its shelf

/**
 * Shapes a unit disc (in the xz plane, round the origin) to a tarn's water: out to ext × r along its wandering shore
 * (shared/terrain.js tarnShore), but no further than just past where its river leaves, so no sheet of still water
 * lies over the river's channel falling away. Returns each vertex's distance out (0..1) for the shading.
 */
function tarnWater(geo, k, ext) {
  const pos = geo.attributes.position, edge = new Float32Array(pos.count), oa = Math.atan2(k.outlet.z - k.z, k.outlet.x - k.x);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), f = Math.hypot(x, z), a = Math.atan2(z, x);
    let da = Math.abs(a - oa); if (da > Math.PI) da = 2 * Math.PI - da;
    const R = k.r * Math.min(ext * tarnShore(k, a), da < 0.5 ? 1.17 + (ext - 1.17) * (da / 0.5) ** 2 : Infinity);
    pos.setXYZ(i, x * R, 0, z * R); edge[i] = f;
  }
  pos.needsUpdate = true; geo.computeBoundingSphere();
  return edge;
}

export class Terrain {
  constructor(stage, world, { quality = 'high', groundY = 0.15 } = {}) {
    this.stage = stage; this.world = world; this.cfg = Q[quality] || Q.high; this.quality = quality;
    this.params = world.terrain;
    this.oceanAtlas = new OceanAtlas(this);
    this.group = new THREE.Group(); this.group.name = 'terrain';
    this.tiles = new Map();          // key → { mesh, scatter: [meshes], level, tx, tz, box }
    this.pending = new Map();        // key → requested
    this.ready = [];                 // built tiles waiting to become meshes (upload budget)
    this.readyKeys = new Set();
    this.shown = new Set();
    this.indexCache = new Map();
    this.lakes = [];
    const g = world.grid, hr = g.road / 2;
    // The city's road edge: terrain is held below it so the city's own ground shows (none without a city).
    const X0 = -g.nx * (g.bw + g.road) / 2 - hr, Z0 = -g.nz * (g.bd + g.road) / 2 - hr;
    this.hole = hasCity(g) ? { x0: X0 + 0.01, z0: Z0 + 0.01, x1: -X0 - 0.01, z1: -Z0 - 0.01 } : null;
    // No polygon offset: the generator keeps the natural plain 5 cm below the city's apron, so they never coincide.
    this.uSurf = { value: 1 };   // how far the surf washes up the beach (render/water.js)
    // ground detail last, so it is drawn before the surf and the rain darken it (render/ground-detail.js)
    // one material per tile (its ground map, render/ground-detail.js), all sharing one compiled program
    // (the sea floor seen through the full sea's clear water: render/water.js underwater)
    // the ground's costliest detail drawn once into textures (render/ground-bake.js; render flag 'bake')
    if (rf('bake')) { try { this.bake = bakeGround(stage.renderer, quality === 'high' ? 1024 : 512); } catch (e) { console.warn('[mvw] ground bake failed; drawing it per pixel', e); this.bake = null; } }
    this.uw = (m, o) => underwater(m, world.terrain.seaLevel, o);
    this.groundMat = map => this.uw(groundDetail(shoreFoam(wettable(new THREE.MeshStandardMaterial({ vertexColors: !map, roughness: 0.96, metalness: 0 }), { darken: 0.22, gloss: 0.35 }), world.terrain.seaLevel, this.uSurf, this.sea.u), { lite: quality !== 'high', standing: quality !== 'low', sea: world.terrain.seaLevel, map, bake: this.bake?.texture || null }), { floor:true });
    // Several workers build tiles side by side (2026-10-03: crossing the map took seconds): as many as the device
    // has cores to spare, up to four. The first also answers depth maps and map pictures.
    // (?tw=n for a test)
    const nW = Math.max(1, Math.min(4, Math.floor(Number(new URLSearchParams(location.search).get('tw')) || (navigator.hardwareConcurrency || 2) - 1)));
    this.pads = buildingPads(world);
    const init = { op: 'init', params: this.params, roads: world.roads || null, pads: this.pads, hole: this.hole, noiseTex: rf('noise'), canopyOnly: !!this.cfg.silhouettes };
    this.workers = Array.from({ length: nW }, (_, i) => terrainChannel(i, init, m => this.onMessage(m, i)));
    this.worker = this.workers[0];
    stage.atmosphere?.setTerrain(this);
    this.busy = new Array(nW).fill(0);   // tiles each worker is building
    this.fades = new Map();              // tile key → { dir: +1 in | −1 out, start (s) }
    this.dfades = new Map();             // tile key → when what stands on it arrived (s): fading in
    this.detailReady = [];
    this.disturbances=new WaterDisturbances({quality,level:world.terrain.seaLevel,
      levelAt:(x,z)=>this.ground?.water(x,z)?.level??null,
      flowAt:(x,z,t)=>{
        const w=this.ground?.water(x,z),r=this.rivers;
        if(!r||!w||w.kind==='sea')return null;
        const channel=r.flowIndex.sample(x,z,t);
        if(channel&&Math.abs(channel.level-w.level)<1)return channel.current;
        const q=r.fluid.sample(x,z,w.level);
        return q?.weight?{x:q.u*q.weight,z:q.v*q.weight}:null;
      },
      onImpulse:(x,z,level,options)=>this.ground?.water(x,z)?.kind!=='sea'&&this.rivers?.fluid.impulse(x,z,level,options)});
    this.buildOcean();
    this.mat = this.groundMat(null);
    this.buildScatterKinds();
    // crops, hedges, fences, walls and bales on the nearest tiles (render/countryside.js)
    this.csR = COUNTRYSIDE_R[quality] ?? COUNTRYSIDE_R.high;
    this.csMat = countrysideMaterial(this.csR); this.csSmallMat = countrysideMaterial(this.csR * SMALL_K);
    this.stats = { tiles: 0, triangles: 0, scatter: 0, builds: 0 };
    this.epoch = 0;   // bumped when the roads change: tiles built for older roads are dropped
    this.ground = null;   // GroundQuery (same heights as the server) once the generator module is loaded
    import('/shared/terrain.js').then(async T => {
      const island = new T.Island(this.params, { roads: world.roads || null, pads: this.pads });
      this.ground = new T.GroundQuery(island, { maxChunks: GROUND_CHUNKS, sparse: true });
      bus.emit('ground');   // (what stands on the land beyond the city — decorations, a dock's rocks — on it from the start)
      if (island.rivers?.length) { const { RiversLayer } = await import('./rivers.js'); this.rivers = new RiversLayer(island, this.inlandWaves, this.cfg.n0); this.group.add(this.rivers.group); this.rivers.fluid.attachScene(stage.scene);
        const old=this.lakeMat;this.lakeMat=inlandWater('lake',this.inlandWaves,this.rivers.fluid);
        for(const m of this.lakes)if(!m.userData.frozen){m.material=this.lakeMat;this.rivers.surface.add(m);}old.dispose();
      }
      if (island.roads) {
        const { IslandRoadsLayer } = await import('./island-roads.js');
        this.roadLayer = new IslandRoadsLayer(island.roads, { cityRect: this.hole, seabed: (x, z) => island.baseHeight(x, z), waterDepth: (x,z) => island.waterDepth(x,z), extraCuts: await this.cityCuts(), ground: (x, z) => this.pointHeight(x, z) });
        this.group.add(this.roadLayer.group);
      }
      this.buildYards();
    });
  }
  /**
   * The roads (WP4.4) or the buildings beyond the city (WP4.6) changed: the ground is graded to the new roads and
   * building pads, so the tiles near anything that changed are rebuilt (each replaces the shown one when ready), and the
   * road surfaces, the height queries and the trees beside roads follow. Call with the world's new roads; the pads come
   * from its buildings.
   */
  async setGround(roads, params = this.params) {
    const before = new Map((this.world.roads || []).map(r => [r.id, JSON.stringify(r)])), after = new Map((roads || []).map(r => [r.id, JSON.stringify(r)]));
    const changed = [...(this.world.roads || []), ...(roads || [])].filter(r => before.get(r.id) !== after.get(r.id));
    const pads = buildingPads({ ...this.world, roads: roads || [] }), oldPads = new Set((this.pads || []).map(p => JSON.stringify(p))), newPads = new Set(pads.map(p => JSON.stringify(p)));
    const padChanges = [...(this.pads || []).filter(p => !newPads.has(JSON.stringify(p))), ...pads.filter(p => !oldPads.has(JSON.stringify(p)))];
    // Terrain strokes (WP4.7): the ground around every stroke added, changed or taken back is rebuilt.
    const oldE = new Map((this.params.edits || []).map(e => [e.id, JSON.stringify(e)])), newE = new Map((params.edits || []).map(e => [e.id, JSON.stringify(e)]));
    const editChanges = [...(this.params.edits || []), ...(params.edits || [])].filter(e => oldE.get(e.id) !== newE.get(e.id));
    // Islands of the chain added or taken away (WP4.15): all the ground round them.
    const oldI = new Map((this.params.islands || []).map(I => [I.id, JSON.stringify(I)])), newI = new Map((params.islands || []).map(I => [I.id, JSON.stringify(I)]));
    const isleChanges = [...(this.params.islands || []), ...(params.islands || [])].filter(I => oldI.get(I.id) !== newI.get(I.id));
    if (!changed.length && !padChanges.length && !editChanges.length && !isleChanges.length && params === this.params) return;
    this.world.roads = roads || [];
    this.pads = pads;
    this.params = params;
    this.epoch++; this.plan = null;
    for (const w of this.workers) w.postMessage({ op: 'ground', params, roads: this.world.roads, pads });
    const T = await import('/shared/terrain.js'), { alignmentGeometry } = await import('/shared/roads.js'), { roadShifts } = await import('/shared/island-roads.js');
    const oldRoads = this.ground?.island.roads || null;
    const island = new T.Island(this.params, { roads: this.world.roads, pads });
    this.ground = new T.GroundQuery(island, { maxChunks: GROUND_CHUNKS, sparse: true });
    // the new ground is in (it came after the edit's own events): what stands on it — a dock's rocks, the decorations
    // (a new dock's benches) — is laid again on it (2026-10-15, the product owner: a marina placed showed neither until
    // a reload)
    bus.emit('ground');
    const bedChanged = editChanges.some(e => e.kind !== 'plant' && e.kind !== 'clear') || isleChanges.length > 0;
    if (bedChanged) {
      // Re-sample the edited bed even if the viewer hasn't moved since the stroke.
      this.depthAt = this.depthAtN = null;
      this.rivers?.refreshBed?.(island, editChanges);
      this.setLakes(island.lakes, editChanges);
    }
    if (changed.length || bedChanged) {
      if (!bedChanged) this.rivers?.fluid.invalidate(island.withoutBridges());
      if (this.roadLayer) { this.group.remove(this.roadLayer.group); this.roadLayer.dispose(); this.roadLayer = null; }
      if (island.roads) { const { IslandRoadsLayer } = await import('./island-roads.js'); this.roadLayer = new IslandRoadsLayer(island.roads, { cityRect: this.hole, seabed: (x, z) => island.baseHeight(x, z), waterDepth: (x,z) => island.waterDepth(x,z), extraCuts: await this.cityCuts(), ground: (x, z) => this.pointHeight(x, z) }); this.group.add(this.roadLayer.group); }
    }
    // Tiles touching what changed (road corridors, junction pads and grading blend; building pads) are rebuilt.
    const pad = 60, boxes = [];
    for (const r of changed) { try { const b = alignmentGeometry(r).bbox; boxes.push({ x0: b.x0 - pad, z0: b.z0 - pad, x1: b.x1 + pad, z1: b.z1 + pad }); } catch { /* skipped */ } }
    // A road joined by another changes too, though its record didn't (2026-10-13: "after connecting it has terrain
    // issues"): the junction takes a shared height, so the old road is re-profiled through it and its junction pad is
    // new — the ground there was graded to the old heights, and grass showed through the road. Every stretch whose
    // profile moved and every junction pad that came, went or changed is rebuilt as well.
    if (changed.length) for (const b of roadShifts(oldRoads, island.roads)) boxes.push({ x0: b.x0 - pad, z0: b.z0 - pad, x1: b.x1 + pad, z1: b.z1 + pad });
    for (const p of padChanges) { const R = Math.hypot(p.hw, p.hd) + (p.blend || 8) + 4; boxes.push({ x0: p.x - R, z0: p.z - R, x1: p.x + R, z1: p.z + R }); }
    for (const e of editChanges) { const R = e.r * 1.3 + ECO_MARGIN; boxes.push({ x0: e.x - R, z0: e.z - R, x1: e.x + R, z1: e.z + R }); }
    for (const I of isleChanges) { const R = I.radius * 1.8; boxes.push({ x0: I.center.x - R, z0: I.center.z - R, x1: I.center.x + R, z1: I.center.z + R }); }
    for (const [k, t] of this.tiles) {
      if (!boxes.some(b => t.x0 < b.x1 && t.x0 + t.S > b.x0 && t.z0 < b.z1 && t.z0 + t.S > b.z0)) continue;
      if (this.shown.has(k)) t.stale = true;
      else { this.disposeTile(t); this.tiles.delete(k); }
    }
    this.plan = null; this.pending.clear(); this.busy.fill(0); this.ready = []; this.readyKeys.clear(); this.detailReady = [];
    for (const t of this.tiles.values()) if (t.detail === 'asked') t.detail = undefined;   // asked of the old ground: ask again
    this.buildYards();
  }
  /** Paved paths from the doors of buildings beyond the city straight out to the back of their road, on the ground. */
  buildYards() {
    if (this.yards) { this.group.remove(this.yards); this.yards.geometry.dispose(); this.yards = null; }
    const net = this.roadNet; if (!net) return;
    const pos = [], idx = [];
    for (const B of this.world.buildings || []) {
      if (!B || B.gone || B.base === undefined || !B.door) continue;
      if (B.module && laysOwnGround((this.world.worldModules || []).find(m => m.id === B.module)?.kind)) continue;   // (its module's own grounds lead to its door: 2026-10-28, a path straight across the Radio Station's car park)
      const r = (B.rot || 0) * Math.PI / 180, fx = Math.sin(r), fz = Math.cos(r), rx = Math.cos(r), rz = -Math.sin(r), hw = B.door.w / 2 + 0.4;
      const a = toWorld(B, B.door.x, B.d / 2);
      let L = 0;
      const onRoad = L => { const near = net.nearest(a.x + fx * L, a.z + fz * L, 40); return !!near && near.dist <= net.profiles[net.get(near.id).profile].outerHalf / 1e6; };
      for (; L < 45; L += 0.5) if (onRoad(L)) break;
      if (L >= 45) continue;   // no road straight ahead: no path
      // to the back of the sidewalk exactly, not over it (2026-10-14: the path lay over the sidewalk's edge)
      { let lo = Math.max(0, L - 0.5), hi = L; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (onRoad(m)) hi = m; else lo = m; } L = lo; }
      // on a grid's lots (render/lot-ground.js) flat on the lot as in the city; elsewhere a little over the ground
      const lift = this.ground?.island.underAt?.(a.x, a.z) ? 0.012 : 0.05;
      const n = Math.max(1, Math.ceil(L / 1.5)), v0 = pos.length / 3;
      for (let k = 0; k <= n; k++) for (const side of [-1, 1]) {
        const x = a.x + fx * L * k / n + rx * hw * side, z = a.z + fz * L * k / n + rz * hw * side;
        pos.push(x, this.heightAt(x, z) + lift, z);
      }
      for (let k = 0; k < n; k++) { const q = v0 + k * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.yardMat ||= wettable(new THREE.MeshStandardMaterial({ color: 0xb9b3a7, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }), { darken: 0.2, gloss: 0.3 });
    this.yards = new THREE.Mesh(g, this.yardMat); this.yards.receiveShadow = true; this.yards.name = 'yards';
    this.group.add(this.yards);
  }
  /** Ground height (m) at (x, z), the same function the server uses; the city plain before the generator loads. */
  /** Where the city's own junctions take over the roads that join it (shared/city-roads.js): those stretches are theirs. */
  async cityCuts() { const { cityRoadSet } = await import('/shared/city-roads.js'); return cityRoadSet(this.world.grid, this.world.roads)?.islandCuts || null; }
  heightAt(x, z) { return this.ground ? this.ground.height(x, z) : this.params.plainY; }
  /** The ground's height at one point, worked out there (not from the cached 8 ft grid around it): for one-off queries
   *  scattered over the island — street furniture, flight planning — where heightAt would build a whole 122 m chunk of
   *  2601 heights per query (7 s of the phone's start-up, 2026-10-04). Within centimetres of heightAt. */
  pointHeight(x, z) { return this.ground ? this.ground.island.height(x, z) : this.params.plainY; }
  /** The top of whatever is at (x, z): the ground, or the water over it (sea, lake or river). */
  surfaceAt(x, z) {
    const h = Math.max(this.params.seaLevel, this.heightAt(x, z)), w = this.ground?.water(x, z);
    return w && w.level > h ? w.level : h;
  }
  /** Sea or lake at (x, z) (players stop at the shoreline). */
  isWater(x, z) { return this.ground ? !!this.ground.water(x, z) : false; }
  /** Where a ray (THREE.Ray) first meets the island's ground or the sea's surface: { x, y, z }, or null. */
  rayHit(ray) {
    if (!this.ground) return null;
    const o = ray.origin, d = ray.direction, sea = this.params.seaLevel;
    const above = t => { const x = o.x + d.x * t, z = o.z + d.z * t; return o.y + d.y * t - Math.max(sea, this.heightAt(x, z)); };
    let t0 = 0, t = 1;
    for (let k = 0; k < 400 && t < 20000; k++) {
      if (above(t) < 0) {
        for (let i = 0; i < 24; i++) { const m = (t0 + t) / 2; if (above(m) < 0) t = m; else t0 = m; }
        const x = o.x + d.x * t, z = o.z + d.z * t;
        return { x, y: Math.max(sea, this.heightAt(x, z)), z };
      }
      t0 = t; t += Math.max(1, t * 0.03);
    }
    return null;
  }
  /** The island's road network (shared/roads.js RoadNetwork), or null before it loads or without roads. */
  get roadNet() { return this.ground?.island.roads?.net || null; }
  /** The camera's target rides on the ground, so panning over hills keeps them in view. */
  followGround(cam, dt) {
    if (!this.ground || cam.followLock) return;
    const h = this.surfaceAt(cam.goal.x, cam.goal.z), k = Math.min(1, dt * 5);   // (on a lake, its water: never under it)
    cam.goal.y += (h - cam.goal.y) * k;
  }
  /** Never let the camera go below the ground (looking along a mountainside). */
  keepCameraAbove(camera, cc = null) {
    if (!this.ground) return;
    // first person (camera.js): the camera is in the player's eyes, which their body keeps where they belong (under the
    // water too, diving); gliding in, the 2.5 m it keeps over the ground shrinks with the glide
    const fp = cc?.cockpit ? 1 : cc?.fpK || 0;
    if (fp >= 1) return;
    const p = camera.position;
    // under a bridge's deck (below its underside, ~0.95 m thick) the camera keeps above the water or ground beneath it,
    // not above the deck (the player's camera comes under a bridge with a swimmer, player.js deckCamera)
    const deck = this.ground.island?.roads?.deckAt(p.x, p.z);
    const held = cc?.pin ? Math.min(1, Math.max(0, cc.pinK || 0)) : 0;
    let h;
    if (deck !== null && deck !== undefined && p.y < deck - 0.9) {
      const below = this.ground.island.belowDeck(p.x, p.z), w = this.ground.island.waterAt(p.x, p.z, below);
      h = Math.max(this.params.seaLevel, below, w ? w.level : -Infinity) + 0.35;
    } else {
      // Sim's clearance contracts as the orbit closes in; Play keeps 2.5 m. A held shot (PC, arcade,
      // catch) always glides to its own clearance.
      // At swimming distance the walking clearance could lift the
      // camera enough to hide the player behind a phone's controls.
      const clearance = THREE.MathUtils.lerp(cc?.surfaceSwim ? 1.32 : cc?.clearance ?? 2.5, 0.35, held);
      h = this.surfaceAt(p.x, p.z) + clearance * (1 - fp);
    }
    if (cc?.swimView) {
      const under = this.ground.under?.(p.x,p.z,p.y);
      h = (under?.h ?? this.ground.height(p.x,p.z)) + .21;
      // A swimming chase arm has already eased through the waterline.
      // Only other views (e.g. the locked line) need the hard lens cap.
      if (cc.waterPitch == null && !held) {
        const water = under ? under.water : this.ground.water(p.x,p.z);
        const level = water?.kind === 'sea' ? this.sea.coast?.surfaceAt(p.x,p.z,water.level) ?? water.level : water?.level;
        if (water && cc.aim.y < level - .2 && p.y > level - .18) {
          p.y = level - .18;
          if (!fp) camera.lookAt(cc.aim);
          camera.updateMatrixWorld();
        }
      }
    }
    if (p.y < h) {
      p.y = h;
      // A lift after the orbit was aimed used to push its subject out of frame.
      if ((cc?.freeOrbit || (cc?.swimView || cc?.surfaceSwim) && !fp) && !held) camera.lookAt(cc.aim);
      camera.updateMatrixWorld();
    }
  }

  // ---------------------------------------------------------------- water
  buildOcean() {
    const sea = this.params.seaLevel;
    // The ocean (WP4.18, render/water.js): waves along the wind, sized by the weather; follows the camera.
    this.sea = new Ocean(sea, null, this.uSurf, createOceanWaves(this.stage.renderer, this.cfg.ocean), {renderer:this.stage.renderer,quality:this.quality});
    // the whole island's water depth, coarse (≈ 25 m): far shallows stay clear turquoise beyond the maps round the camera
    const P = this.params, FS = P.radius * 2 + 3000;
    this.workers[this.workers.length - 1].postMessage({ op: 'depth', id: 'depthF', x0: P.center.x - FS / 2, z0: P.center.z - FS / 2, size: FS, n: 449 });
    this.ocean = this.sea.mesh; this.oceanMat = this.sea.material;
    this.group.add(this.ocean);
    // Same optical model as the ocean, with quiet, wind-driven lake chop and a greener mineral tone.
    this.inlandWaves = new InlandWaves(this.stage.renderer, this.quality);
    this.lakeMat = inlandWater('lake', this.inlandWaves);
    this.iceMat = iceMaterial(this.quality, GU.uWet);
  }
  /** Replaces the lakes' water (ponds dug or filled, WP4.7). */
  setLakes(lakes, changes = null) {
    const affected = k => !k || !changes || changes.some(e => {
      const radius = e.r * 1.3 + k.r * 1.5 + 8;
      return (e.x - k.x) ** 2 + (e.z - k.z) ** 2 < radius * radius;
    });
    this.lakes = this.lakes.filter(m => {
      if (!affected(m.userData.lake)) return true;
      this.rivers?.surface?.remove(m);this.group.remove(m); m.geometry.dispose();
      return false;
    });
    this.addLakes(lakes.filter(affected));
  }
  async addLakes(lakes) {
    while (!this.ground) await new Promise(r => setTimeout(r, 100));   // the ground's heights (for each lake's bed)
    const island = this.ground.island.withoutBridges ? this.ground.island.withoutBridges() : this.ground.island;   // (the water under a bridge)
    for (const k of lakes) {
      if (k.frozen) {
        const geo = new THREE.CircleGeometry(1, 64); geo.rotateX(-Math.PI / 2);
        const edge = tarnWater(geo, k, 1.3);   // (its shore, where the ground rises over the ice, wanders inside this)
        geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
        const m = new THREE.Mesh(geo, this.iceMat); m.position.set(k.x, k.level, k.z); m.receiveShadow = true; m.userData.frozen = true; m.userData.lake = k;
        this.group.add(m); this.lakes.push(m);
        continue;
      }
      // rings round the middle out past the wandering shore (shared/terrain.js lakeShore), each vertex knowing how far
      // its bed lies under the water (aBed: the ground's height less the water's, negative under water)
      const rim = fitLakeRim(k, island);
      const R = k.r * (k.tarn ? 1.38 : 1.32), NR = Math.max(10, Math.round(R / (k.pool ? 2 : 5))), NS = rim.length, pos = [], edge = [], bed = [], uv = [], idx = [];
      pos.push(0, 0, 0); edge.push(0); uv.push(0, 0); bed.push(island.height(k.x, k.z) - k.level);
      for (let i = 1; i <= NR; i++) for (let j = 0; j < NS; j++) {
        const a = j / NS * Math.PI * 2, f = i / NR, ext = rim[j];
        const x = Math.cos(a) * ext * f, z = Math.sin(a) * ext * f;
        pos.push(x, 0, z); edge.push(f); uv.push(x / 6, z / 6); bed.push(island.height(k.x + x, k.z + z) - k.level);
      }
      const at = (i, j) => (i === 0 ? 0 : 1 + (i - 1) * NS + (j % NS));
      for (let j = 0; j < NS; j++) idx.push(0, at(1, j + 1), at(1, j));
      for (let i = 1; i < NR; i++) for (let j = 0; j < NS; j++) { const a0 = at(i, j), b0 = at(i, j + 1), c0 = at(i + 1, j), d0 = at(i + 1, j + 1); idx.push(a0, b0, d0, a0, d0, c0); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, q) => (q % 3 === 1 ? 1 : 0)), 3));
      geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1)); geo.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1));
      geo.setIndex(idx); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, this.lakeMat); m.position.set(k.x, k.level, k.z); m.renderOrder = 1; m.receiveShadow = true; m.userData.r = k.r; m.userData.lake = k; m.userData.rim = rim;
      m.onBeforeRender = hullsUpdate;   // (the boats' hulls it keeps out of)
      this.group.add(m); this.lakes.push(m);this.rivers?.surface?.add(m);
    }
  }

  // ---------------------------------------------------------------- scatter
  buildScatterKinds() {
    const M = this.cfg.silhouettes ? null : natureModels({ layered: true });
    // Each instance's colour applies where the model says (aTint: leaves, petals), not to trunks and hearts.
    this.uNat = { uNatCam: { value: new THREE.Vector3() }, uNatR: { value: this.cfg.grassR || 0 }, uNatNow: { value: 0 } };
    const high = this.quality === 'high', cropReach = high ? 92 : 54;
    const natural = ({ sway = 0, grass = false, snowy = false, reef = false, stalk = false, canopy = null, horizon = false, reach = 0 } = {}) => {
      const fringe = horizon || !!this.cfg.silhouettes || sway === 'palm';
      // Thin leaves scatter light diffusely. Avoid running an environment/specular BRDF
      // for every overlapping blade. Keep the mineral and underwater materials physical.
      const m = grass || canopy
        ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
      if (canopy) { m.map = canopy; m.alphaTest = horizon ? 0.34 : 0.42; m.shadowSide = THREE.DoubleSide; }
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, this.uNat, { uWind: GU.uWind, uTime: GU.uTime, uSway: GU.uSway });
        if (stalk || reach) sh.uniforms.uNatR = { value: reach || cropReach };
        if (grass) Object.assign(sh.uniforms, wearUniforms);
        sh.vertexShader = (sway === 'sea' ? meadowFlow : '') + (fringe ? 'attribute float aEnd;\n' : '') + (grass ? wearGLSL : '') + 'attribute float aTint;\nattribute float aBorn;\nuniform vec4 uWind, uSway;\nuniform float uTime, uNatR, uNatNow;\nuniform vec3 uNatCam;\nvarying float vNatFade;\n' + sh.vertexShader
          .replace('#include <color_vertex>', `vColor = vec4(1.0); vColor.rgb *= color;
            #ifdef USE_INSTANCING_COLOR
            vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);
            #endif`)
          .replace('#include <project_vertex>', `
          vec3 natP = transformed;
          vNatFade = clamp((uNatNow - aBorn) / ${FADE_S.toFixed(2)}, 0.0, 1.0);   // fading in as its tile arrives (render/fade.js)
          #ifdef USE_INSTANCING
          // Introduce individual plants, not a square flashing on in lockstep.
          vNatFade = clamp(vNatFade * 1.45 - 0.45 * fract(dot(instanceMatrix[3].xz, vec2(.113, .217))), 0., 1.);
          ${fringe ? `// Each root retreats before its worker level ends. Keep it resident beyond
          // the end so a small reversal simply runs this same ramp backwards.
          vec3 offsetRoot = uNatCam - instanceMatrix[3].xyz;
          offsetRoot.y = max(0., abs(offsetRoot.y) - ${FLYOVER.toFixed(1)});
          float dRoot = length(offsetRoot);
          vNatFade *= 1. - smoothstep(aEnd * .86, aEnd, dRoot);` : ''}
          ${grass ? `// grass and flowers shrink away beyond their reach
          vec3 natO = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float natD = distance((modelMatrix * vec4(natO, 1.0)).xyz, uNatCam);
          // Sample at the root, so each stalk folds as one rather than tearing at the wheel.
          vec2 wheelPath = tireWear((modelMatrix * vec4(natO, 1.0)).xz);
          float bent = max(wheelPath.x, wheelPath.y);
          natP.xz *= 1.0 - 0.45 * bent;
          natP.xz += vec2(0.26, 0.08) * max(0.0, natP.y) * bent;
          natP.y *= 1.0 - bent * (0.89 + 0.1 * wheelPath.x);
          vColor.rgb *= mix(vec3(1.0), vec3(0.83,0.71,0.50), bent);
          natP *= 1.0 - smoothstep(uNatR * 0.75, uNatR, natD);` : ''}
          vec4 mvPosition = instanceMatrix * vec4(natP, 1.0);
          ${reef?`
            vReefFoot=aReefFoot;
            vReefRest=mat3(instanceMatrix)*natP;
            if(aReefFoot>.5){
              vec3 p=(modelMatrix*mvPosition).xyz;
              float span=length(instanceMatrix[0].xyz);
              mvPosition.xyz+=normalize(mat3(instanceMatrix)*normal)*(.56*wallOffset(p,cameraPosition,span));
            }`:''}
          ${horizon ? WOODLINE_PROJECT : ''}
          #else
          vec4 mvPosition = vec4(natP, 1.0);
          ${reef?'vReefFoot=0.;vReefRest=natP;':''}
          #endif
          ${sway === 'sea' ? `
          // Match the surrounding reef even for randomly turned tufts.
          #ifdef USE_INSTANCING
          float bladeY=max(0.,natP.y);
          vec2 rootXZ=(modelMatrix*vec4(mvPosition.xyz,1.)).xz;
          vec2 drift=meadowFlow(rootXZ,uWind,uTime,bladeY,6.*aTint);
          float extent=bladeY*length(instanceMatrix[1].xyz);
          vec2 bow=drift*extent*(.25+.62*bladeY);
          mvPosition.xz+=bow;
          mvPosition.y-=.5*dot(bow,bow)/max(.01,extent);
          #endif` : sway ? `// Wind travels across groves; broad bending respects anchored bases and has a storm limit.
          float hgt = max(natP.y - ${grass ? '0.0' : '0.35'}, 0.0);
          vec2 wdir = uWind.xz / max(uWind.w, 0.1);
          float ph = dot(mvPosition.xz, vec2(0.13, 0.09));
          float breeze = min(uWind.w, 18.0);
          float pulse = 0.62 + 0.30 * sin(${grass ? 'uSway.y' : 'uSway.x'} - ph) + 0.08 * uWind.y;
          float bend = ${stalk ? '(0.032 + 0.012 * breeze) * hgt' : grass ? '(0.08 + 0.027 * breeze) * hgt' : '(0.0016 + 0.0007 * breeze) * hgt * min(hgt, 10.0)'};
          float flutter = sin(uSway.y * 1.7 + ph * 4.0 + position.y * 2.2) * aTint * min(hgt, 1.0);
          ${sway === 'palm' ? `// Keep the heel welded to the woody stalk. The outer blades flutter freely.
          flutter *= smoothstep(0.41, 0.95, uv.x);
          mvPosition.y += flutter * (0.025 + 0.006 * breeze);` : ''}
          mvPosition.xz += wdir * bend * pulse + vec2(-wdir.y, wdir.x) * flutter * ${stalk ? '(0.002 + 0.0002 * breeze)' : '(0.009 + 0.002 * breeze)'};` : ''}
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`);
        sh.fragmentShader = 'varying float vNatFade;\n' + FADE_GLSL + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (vNatFade < 1.0 && fadeNoise(gl_FragCoord.xy) >= vNatFade) discard;');
        if (horizon) woodlineShader(sh);
        if (!reef) natureFinish(sh, { stone: snowy, grass, stalk, canopy: !!canopy, lite: horizon || this.quality === 'low' });
      };
      // grass and petals are lit from the sky on both faces (no dark undersides)
      if (grass || canopy) { const pc = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { pc(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);'); }; }
      m.customProgramCacheKey = () => `nature-v2-${!!canopy}-${horizon}-${reach}-${this.quality}-${stalk}-${sway}-${grass}-${snowy}${reef ? '-reef' : ''}`;
      return this.uw(reef ? m : wettable(m, { darken: snowy ? 0.32 : 0.14, gloss: snowy ? 0.6 : 0.32 }), reef ? { clarity: 2.25, coral:true } : undefined);   // (the reefs' corals keep more of their colours under the water)
    };
    const palms = natural({ sway: 'palm', canopy: palmMap() });
    const layered = natural({ sway: 1, canopy: canopyMap() });
    const skyline = natural({ sway: 1, canopy: woodlineAtlas(), horizon: true });
    if (this.cfg.silhouettes) {
      // Low: six triangles instead of 26 per broadleaf in the distance.
      // Spend some of the difference on real branches in arm's reach.
      const species = { tree: 1, tree2: 0.6, birch: 0.4, conifer: 1.5 };
      this.kinds = Object.fromEntries(Object.entries(species).map(([kind, share]) =>
        [kind, { near: branchCanopy(kind, 'mid'), far: woodline(kind), mat: layered,
          farMat: skyline, share, lodR: 29 }]));
      this.kinds.palm = { distant: coconutPalm('far'), mat: palms, share: 0.12 };
      return;
    }
    const wood = (kind, share) => {
      const shrub = kind === 'bush';
      return { hero: branchCanopy(kind, 'close'), near: branchCanopy(kind, 'mid'), far: woodline(kind),
        distant: shrub ? null : woodline(kind), mat: layered, farMat: skyline, share,
        heroR: shrub ? (high ? 23 : 13) : (high ? 48 : 28),
        lodR: shrub ? (high ? 66 : 38) : (high ? 154 : 91), reach: shrub ? (high ? 228 : 156) : 0 };
    };
    const grain = natural({ sway: 1, grass: true, stalk: true });
    const cereals = natural({ sway: 1, grass: true, stalk: true, canopy: grainMap() });
    const rowReach = high ? 54 : 34;
    const rows = natural({ sway: 1, grass: true, stalk: true, reach: rowReach });
    const row = (kind, share) => ({ hero: rowCrop(kind, true), heroR: high ? 13 : 9,
      near: rowCrop(kind, false), mat: rows, grass: true, reach: rowReach, share });
    const still = natural({ snowy: true }), grassy = natural({ sway: 1, grass: true }), reef = natural({ reef: true });
    // kind → models and how its pools split: near (full detail within lodR), far (beyond it), or one pool (reach: grass)
    this.kinds = {
      tree: wood('tree', 0.42), tree2: wood('tree2', 0.22), birch: wood('birch', 0.16),
      conifer: wood('conifer', 0.60), bush: wood('bush', 0.4),
      waterStone: { near: bankStone(0), far: bankStone(0,true), lodR: 90, mat: still, share: 0.06 },
      waterSlab: { near: bankStone(1), far: bankStone(1,true), lodR: 90, mat: still, share: 0.06 },
      rock: { near: M.rock.near, far: M.rock.far, lodR: 65, mat: still, share: 0.15 },
      grass: { hero: meadowPlant('grass'), heroR: high ? 18 : 11, near: M.grass.near, mat: grassy, grass: true, share: 1 },
      flower: { hero: meadowPlant('flower'), heroR: high ? 20 : 12, near: M.flower.near, mat: grassy, grass: true, share: 0.35 },
      fern: { near: meadowPlant('fern'), mat: natural({ sway: 1, grass: true, reach: high ? 25 : 17 }), grass: true, reach: high ? 25 : 17, share: 0.21 },
      maize: { hero: fieldClose('maize'), heroR: high ? 16 : 10, near: fieldPlant('maize'), mat: grain, grass: true, reach: cropReach, share: 0.85 },
      sunflower: { hero: fieldClose('sunflower'), heroR: high ? 14 : 10, near: fieldPlant('sunflower'), mat: grain, grass: true, reach: cropReach, share: 0.84 },
      ears: { hero: withStraw(fieldClose('ears')), heroR: high ? 16 : 10, near: withStraw(fieldPlant('ears')), mat: cereals, grass: true, reach: cropReach, share: 0.85 },
      cabbage: row('cabbage', 1.1), tulip: row('tulip', 1.45), lavender: row('lavender', 1),
      reed: { near: M.reed.near, mat: grassy, grass: true, share: 0.25 },
      lily: { near: M.lily.near, mat: grassy, grass: true, share: 0.2 },
      // (under water: seen only close by)
      seagrass: { near: M.seagrass.near, mat: natural({ sway:'sea', grass:true }), grass: true, share: 0.3 },
      // the reefs' colonies (render/terrain.worker.js reefAt), seen only close by through the water
      coralBranch: { near: M.coralBranch.near, far: M.coralBranch.far, mat: reef, share: 0.04, reach: 220, lodR: 65 }, coralBrain: { near: M.coralBrain.near, far: M.coralBrain.far, mat: reef, share: 0.04, reach: 220, lodR: 65 },
      coralTable: { near: M.coralTable.near, far: M.coralTable.far, mat: reef, share: 0.04, reach: 220, lodR: 65 }, coralFan: { near: M.coralFan.near, far: M.coralFan.far, mat: reef, share: 0.04, reach: 220, lodR: 65 }, coralTube: { near: M.coralTube.near, far: M.coralTube.far, mat: reef, share: 0.04, reach: 220, lodR: 65 },
      palm: { hero: coconutPalm('close'), heroR: high ? 29 : 17, near: M.palm.near, lodR: high ? 108 : 72,
        far: M.palm.far, mat: palms, share: 0.08 },
      boulder: { near: M.boulder.near, far: M.boulder.far, lodR: 95, mat: still, share: 0.06 }, pebbles: { near: M.pebbles.near, far: M.pebbles.far, lodR: 36, mat: still, share: 0.1, reach: 160 },
    };
  }
  /**
   * All scatter in a few instanced meshes (per kind: a full-detail pool for the nearest, a simpler one beyond; grass and
   * flowers within their reach only), refilled from the shown tiles when the shown set changes or the camera has moved
   * on: a handful of draw calls instead of one per tile. On High the full-detail pools cast shadows.
   */
  buildPools() {
    this.pools = [];
    if (!this.cfg.scatterCap) return;
    const c = this.cfg, lodShare = Math.min(1, (c.lodR * c.lodR) / (c.scatterR * c.scatterR) * 2.5);
    for (const [kind, K] of Object.entries(this.kinds)) {
      // trees: full detail near, simpler further, a plain crown far off (on the coarser tiles beyond the scatter's reach)
      // Low uses two compact canopy tiers, no hero models or grass buffers.
      const bands = c.silhouettes && K.distant ? [['canopy', K.distant]] : K.grass ? [['all', K.near]] : K.far ? [['near', K.near], ['far', K.far], ...(K.distant ? [['distant', K.distant]] : [])] : [['all', K.near]];
      if (K.hero) bands.unshift(['hero', K.hero]);
      for (const [band, geo] of bands) {
        const grassCap = K.grass && K.reach ? Math.ceil(Math.PI * K.reach ** 2 * 1.21) : c.grassCap;
        // Budget by the footprint of each tier, not the area of the entire scene.
        const capacity = band === 'hero' ? Math.PI * K.heroR ** 2 * (K.grass ? 1.62 : 0.045)
          : K.grass ? grassCap * K.share : c.scatterCap * K.share * (band === 'near' ? lodShare : band === 'distant' ? 1.4 : 1);
        const cap = c.silhouettes && band === 'near' ? 96 : Math.max(64, Math.ceil(capacity));
        const mat = (band === 'far' || band === 'distant') && K.farMat ? K.farMat : K.mat;
        const im = new THREE.InstancedMesh(geo, mat, cap);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        im.geometry.setAttribute('aBorn', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));   // each band owns its geometry
        if (c.silhouettes || K.distant || kind === 'palm' || kind === 'bush')
          im.geometry.setAttribute('aEnd', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
        const frost = !K.grass && !kind.startsWith('coral');
        if (frost) im.geometry.setAttribute('aFrost', new THREE.InstancedBufferAttribute(new Uint8Array(cap), 1, true));
        im.count = 0; im.frustumCulled = false;
        const cast = band === 'hero' ? !K.grass || ['maize','sunflower','tulip','lavender','cabbage'].includes(kind) :
          (band === 'near' || band === 'all') && !K.grass && kind !== 'rock' && !kind.startsWith('coral');
        im.castShadow = !!c.shadowR && cast; im.receiveShadow = true;
        im.name = `scatter-${kind}-${band}`;
        // Let opaque hills and nearby crowns write depth before the distant cutouts.
        im.renderOrder = band === 'distant' ? 4 : band === 'far' ? 3 : band === 'hero' ? 1 : 2;
        const attrs = im.geometry.attributes;
        const pool = {
          kind, band, grass: !!K.grass, im, cap, reach: K.reach || 0, lodR: K.lodR || c.lodR,
          matrices: im.instanceMatrix.array, colors: im.instanceColor.array,
          tier: (K.pools?.length || 0) + 1, ends: attrs.aEnd?.array, births: attrs.aBorn.array, frost: attrs.aFrost?.array, used: 0,
        };
        if (['rock','boulder','pebbles','waterStone','waterSlab'].includes(kind)) { im.userData.waterObstacle = true; im.userData.waterGeometry = K.near; }
        this.group.add(im); this.pools.push(pool);
        (K.pools ??= []).push(pool);
        K[band + 'Pool'] = pool;
      }
    }
  }
  /** A logical handoff is atomic even while the two ground meshes dither.
   * Never use the first/last pixel of a GPU fade as a plant ownership bit.
   * Each level-2 tile covers 4×4 finest cells; a 16-bit mask suffices. */
  syncScatter(cam) {
    this.scatterChanged = false;
    if (!this.poolDirty) this.fillPools(cam);
    const prev = this.scatterTiles || new Map(), next = new Map();
    const dirty = sc => { for (const k in sc) if (this.kinds[k]?.pools) this.poolDirty.add(k); };
    for (const k of this.shown) {
      const t = this.tiles.get(k);
      if (!t?.sc) continue;
      next.set(k, t.sc);
      if (t.sc !== prev.get(k)) dirty(t.sc);
      t.lastMask = t.mask || 0; t.mask = 0;
    }
    for (const [k, sc] of prev) if (next.get(k) !== sc) dirty(sc);
    for (const k of next.keys()) {
      const t = this.tiles.get(k);
      for (let l = t.level + 1; l <= FAR_TREE_LEVEL; l++) {
        const span = 2 ** (l - t.level), x = Math.floor(t.tx / span), z = Math.floor(t.tz / span);
        const parent = this.key(l, x, z);
        if (!next.has(parent)) continue;
        const a = this.tiles.get(parent), width = 1 << t.level;
        const col = (t.tx - x * span) * width, row = (t.tz - z * span) * width;
        for (let j = row; j < row + width; j++) a.mask |= ((1 << width) - 1) << (4*j + col);
      }
    }
    for (const k of next.keys()) {
      const t = this.tiles.get(k);
      if (t.lastMask !== t.mask) dirty(t.sc);
    }
    this.scatterTiles = next;
  }

  /**
   * Refill the scatter pools around camPos: kind by kind over the next frames (grass and flowers first, then the rest),
   * at most ~POOL_BUDGET of instance data sent to the GPU a frame — a kind's near, far and distant pools together, so no
   * tree is shown twice or lost where they meet. All in one frame, the refill every 25 m of driving sent the pools'
   * whole buffers at once (~16 MB at High) and held a busy phone 100-200 ms (2026-10-04). now: everything at once.
   */
  fillPools(camPos, now = false, detailOnly = false) {
    if (!this.pools) this.buildPools();
    this.poolAt = { x: camPos.x, y: camPos.y, z: camPos.z };
    this.poolOrder ??= [...new Set(this.pools.map(P => P.kind))].sort((a, b) => (this.pools.find(P => P.kind === b).grass ? 1 : 0) - (this.pools.find(P => P.kind === a).grass ? 1 : 0));
    if (detailOnly && !now && this.poolDirty) {
      // The closest flowers change tier after a few strides. Don't re-upload
      // all the distant woods, shoreline and reefs at the same frequency.
      for (const k of this.poolOrder) if (this.kinds[k].grass) this.poolDirty.add(k);
    } else {
      this.fullPoolAt = this.poolAt;
      this.poolDirty = new Set(this.poolOrder);
    }
    if (now) {
      // Explicit, synchronous rebuilds also restore deterministic source order.
      for (const P of this.pools) if (P.sources) P.sources.length = 0;
      for (const k of this.poolOrder) this.fillKind(k);
      this.poolDirty.clear();
    }
  }
  /** Some of the kinds waiting to be refilled each frame (terrain update), within the upload budget — taken in turn,
   *  carrying on where the last frame stopped, so refills asked for every frame (tiles arriving) still reach every kind. */
  stepPools() {
    const D = this.poolDirty; if (!D?.size) return;
    const order = this.poolOrder; let bytes = 0, i = this.poolNext || 0;
    for (let n = 0; D.size && n < order.length && bytes < (this.cfg.poolBudget || 600e3); n++, i++) { const k = order[i % order.length]; if (D.delete(k)) bytes += this.fillKind(k); }
    this.poolNext = i % order.length;
    this.stats.scatter = this.pools.reduce((n, P) => n + P.im.count, 0);
  }
  /** One kind's pools from the shown tiles, around this.poolAt; returns the bytes it sends to the GPU. */
  fillKind(kind) {
    // Bin a candidate exactly once. Rescanning whole tiles for each band made the closest
    // meshes the most expensive even when there wasn't a single one in range.
    const camPos = this.poolAt, c = this.cfg, K = this.kinds[kind];
    const range = K.reach || (K.grass ? c.grassR : c.scatterR), R2 = range * range;
    const lod2 = (K.lodR || c.lodR) ** 2, hero2 = (K.heroR || 0) ** 2;
    const near = K.nearPool || K.allPool || K.canopyPool;
    const hero = K.heroPool, far = K.farPool, distant = K.distantPool;
    const fringe = !!near.ends && !!c.split;
    const edge = CHUNK_M * c.split;
    // Trees survive through level 1; the same seeded quarter continues
    // through level 2. Other plants only arrive on the finest tiles.
    const outer = distant ? (fringe ? 8 * edge : Infinity) : range;
    const limit = (outer + (fringe ? FRINGE_PAD : 0)) ** 2;
    for (const P of K.pools) beginPool(P);
    for (const k of (this.scatterTiles || this.shown).keys()) {
      const t = this.tiles.get(k), sc = t?.sc?.[kind]; if (!sc) continue;
      if (t.level !== undefined && tileDist(t, camPos) > limit) continue;
      const p = sc.p, n = sc.c.length / 3;
      sc.born = Math.max(t.shownAt ?? 0, t.scBorn ?? 0);
      sc.inherit = t.kindBorn?.get(kind);
      sc.slot ??= new Uint32Array(n);
      sc.tier ??= new Uint8Array(n);
      if (near.ends && !sc.ends) {
        sc.ends = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const r = distant ? edge * (sc.v?.[i] >= 2 ? 8 : 4) : c.silhouettes ? range : Math.min(range, 2 * edge);
          // Stable, world-seeded variation softens the last visible ring.
          sc.ends[i] = fringe ? r * (0.87 + 0.13 * Math.abs(Math.sin(p[i*5+3] * 3.71))) : range;
        }
      }
      for (let i = 0; i < n; i++) {
        const x = p[i * 5], z = p[i * 5 + 2], dx = x - camPos.x, dz = z - camPos.z, dy = p[i * 5 + 1] - camPos.y;
        const d2 = dx * dx + dz * dz + dy * dy;
        if (fringe) {
          // The quadtree follows the land. Don't erase the forest directly
          // below the camera as soon as it climbs above the canopy radius.
          if (dx*dx + dz*dz + Math.max(0, Math.abs(dy) - FLYOVER) ** 2 > (sc.ends[i] + FRINGE_PAD) ** 2) continue;
        } else if (d2 > limit) continue;
        if (t.mask) {
          const cells = (1 << t.level) - 1;
          const col = Math.max(0, Math.min(cells, Math.floor((x - t.x0) / CHUNK_M)));
          const row = Math.max(0, Math.min(cells, Math.floor((z - t.z0) / CHUNK_M)));
          if (t.mask & (1 << (row * 4 + col))) continue;
        }
        const s = p[i * 5 + 4], size = Math.min(1.3, 0.44 + 0.56*s);
        // Separate entry and exit distances; keep the current mesh while
        // hovering on a threshold. No second copy or extra shadow pass.
        const was = sc.tier[i];
        const close = hero && d2 <= hero2 * size * (was === hero.tier ? 1.21 : 1);
        const mid = far && d2 <= lod2 * size * (was === near.tier ? 1.14 : 1);
        let P = distant && d2 > R2 ? distant : close ? hero : far && !mid ? far : near;
        // A single-species plantation may exceed the estimated mix. Fall back to a
        // simpler model rather than leaving a hole in the nearest stands.
        if (P.used >= P.cap) {
          if (P === hero) P = near;
          if (P.used >= P.cap && P === near && far) P = far;
          if (P.used >= P.cap && distant) P = distant;
          if (P.used >= P.cap) continue;
        }
        sc.tier[i] = P.tier;
        selectRoot(P, sc, i);
      }
    }
    let bytes = 0;
    for (const P of K.pools) bytes += finishPool(P);
    return bytes;
  }

  // ---------------------------------------------------------------- tiles
  key(level, tx, tz) { return `${level}:${tx}:${tz}`; }
  indexFor(n) {
    let idx = this.indexCache.get(n); if (idx) return idx;
    const N = n + 1, tris = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * N + i, b = a + 1, c = a + N, d = c + 1; tris.push(a, c, b, b, c, d); }
    // Skirts: ring vertex k (top) ↔ N*N + k (bottom), in the order the worker wrote them.
    const ring = [];
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * N + n);
    for (let i = n; i > 0; i--) ring.push(n * N + i);
    for (let j = n; j > 0; j--) ring.push(j * N);
    for (let k = 0; k < ring.length; k++) { const t0 = ring[k], t1 = ring[(k + 1) % ring.length], b0 = N * N + k, b1 = N * N + (k + 1) % ring.length; tris.push(t0, t1, b0, t1, b1, b0); }
    idx = new THREE.BufferAttribute(new Uint16Array(tris), 1);
    this.indexCache.set(n, idx); return idx;
  }
  onMessage(m, wi = 0) {
    if (m.op === 'ready') { if (wi === 0) this.addLakes(m.lakes); return; }
    if ((m.op === 'tile' || m.op === 'detail') && (m.epoch || 0) !== this.epoch) return;
    if (m.op === 'error') { this.plan = null; const r = this.maps?.get(m.id); if (r) { this.maps.delete(m.id); r.rej(new Error(m.error)); return; } console.warn('[terrain] tile failed', m.error); if (this.pending.delete(m.id) || this.pending.delete('d:' + m.id)) this.busy[wi] = Math.max(0, this.busy[wi] - 1); const t = this.tiles.get(m.id); if (t?.detail === 'asked') t.detail = 'done'; return; }
    if (m.op === 'tile') { if (this.pending.delete(m.id)) this.busy[wi] = Math.max(0, this.busy[wi] - 1); m.wi = wi; this.ready.push(m); this.readyKeys.add(m.id); }   // built for older roads: dropped
    if (m.op === 'detail') { if (this.pending.delete('d:' + m.id)) this.busy[wi] = Math.max(0, this.busy[wi] - 1); this.detailReady.push(m); }   // attached one a frame (big crop meshes upload in the frame they're drawn)
    if (m.op === 'map' || m.op === 'atmosphere') { const r = this.maps?.get(m.id); if (r) { this.maps.delete(m.id); r.res(m); } }
    if (m.op === 'depth') { if (m.id === 'depthN') this.depthBusyN = false; else if (m.id !== 'depthF') this.depthBusy = false; this.sea.setDepth(m); }
  }
  /**
   * Stand-ins for the materials tiles get as they stream in (a tile's ground with its map, its crops), so their shaders
   * are compiled behind the loading screen — not in the frame the first farm comes into view (a long frame on phones).
   * Add to the scene for the warm-up compile, then remove it and call its userData.dispose().
   */
  warmGroup() {
    const g = new THREE.Group(), one = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.position.y = -9999; g.add(m); };
    const px = new Uint8Array(4 * 4 * 4), tex = srgb => { const t = new THREE.DataTexture(px, 2, 2); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; };
    const fade = { value: new THREE.Vector2(1, 0) };
    one(new THREE.PlaneGeometry(1, 1), holeable(fadeable(this.groundMat({ A: tex(true), B: tex(false), rect: new THREE.Vector4(0, 0, 1, 1) }), fade), holeUniforms()));
    one(new THREE.PlaneGeometry(1, 1), holeable(fadeable(this.groundMat(null), fade), holeUniforms()));   // (a tile without its map)
    const cs = { pos: new Float32Array(9), nrm: new Int8Array([0, 127, 0, 0, 127, 0, 0, 127, 0]), col: new Uint8Array(9), k: new Uint8Array(9), t: new Int16Array(6), idx: new Uint16Array([0, 1, 2]) };
    const csMesh = countrysideMesh(cs, fadeable(countrysideMaterial(this.csR, this.csMat.userData.cs), fade)), cssMesh = countrysideMesh(cs, fadeable(countrysideMaterial(this.csR * SMALL_K, this.csSmallMat.userData.cs), fade));
    for (const m of [csMesh, cssMesh]) { m.frustumCulled = false; m.position.y = -9999; g.add(m); }
    if (!this.pools) this.buildPools();   // (the scatter's pools: their materials compile with the rest)
    // After the warm-up the stand-ins leave the scene but their materials are kept: three.js frees a shader once no live
    // material uses it, and tiles come and go — without these the phone would compile them again on the next far jump.
    g.userData.dispose = () => { g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.warmKept = g; };
    return g;
  }
  /** What stands on a tile (the worker's second step): it fades in. */
  attachDetail(t, m) {
    const now = performance.now() / 1000, fade = { value: new THREE.Vector2(0, 1) }, mesh = t.mesh;
    t.detail = 'done'; t.dfade = fade; this.dfades.set(t.key, now);
    const csMat = () => (t.csM ||= fadeable(countrysideMaterial(this.csR, this.csMat.userData.cs), fade));
    if (m.cs && this.csR > 0) { t.cs = countrysideMesh(m.cs, csMat()); t.cs.castShadow = this.cfg.shadowR > 0; mesh.add(t.cs); t.csTris = m.cs.idx.length / 3; }
    if (m.css && this.csR > 0) { t.cssM = fadeable(countrysideMaterial(this.csR * SMALL_K, this.csSmallMat.userData.cs), fade); t.css = countrysideMesh(m.css, t.cssM); mesh.add(t.css); t.cssTris = m.css.idx.length / 3; }
    if (m.lm) { t.lm = countrysideMesh(m.lm, csMat()); t.lm.castShadow = this.cfg.shadowR > 0; mesh.add(t.lm); }   // farmsteads: shown with their tile
    if (m.scatter) { t.sc = m.scatter; t.scBorn = now; t.hab = m.hab || null; if (this.shown.has(t.key)) this.scatterChanged = true; }
  }
  makeTile(m) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));   // (colour and kinds of ground: the ground map)
    geo.setIndex(this.indexFor(m.n));
    const S = CHUNK_M * 2 ** m.level;
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, m.minY, 0), new THREE.Vector3(S, m.maxY, S));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    let mat;
    if (m.gm) {
      const M = m.gm + 1, tex = (px, srgb) => {
        const t = new THREE.DataTexture(px, M, M, THREE.RGBAFormat, THREE.UnsignedByteType);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
      };
      mat = this.groundMat({ A: tex(m.gmA, true), B: tex(m.gmB, false), rect: new THREE.Vector4(m.x0, m.z0, S, m.gm) });
    } else mat = this.groundMat(null);
    // one fade for the tile's ground and everything standing on it (render/fade.js)
    const fade = { value: new THREE.Vector2(1, 0) }, hole = holeUniforms();
    holeable(fadeable(mat, fade), hole);
    const mesh = new THREE.Mesh(geo, mat); mesh.position.set(m.x0, 0, m.z0); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    // The transparent sea needs its actual bed. The old 4m cutoff removed whole tiles and exposed a hard square edge.
    // Keep the existing terrain LOD/upload budgets; optical absorption, not missing geometry, hides deep ground.
    const hidden = false;
    mesh.visible = true;
    const tile = { key: m.id, n:m.n, level: m.level, tx: m.tx, tz: m.tz, x0: m.x0, z0: m.z0, S, mesh, fade, hole, sc: m.scatter || null, hab: m.hab || null, allWater: m.allWater, tris: hidden ? 0 : m.n * m.n * 2 };
    hole.rect.value.set(m.x0, m.z0, S, 0);
    tile.lastShown = performance.now() / 1000;
    tile.wi = m.wi;   // the worker that keeps its heights (for the second step)
    // A tile rebuilt after a road edit replaces the shown one in place (no gap, no doubled ground).
    const old = this.tiles.get(m.id);
    if (old) {
      if (this.shown.has(m.id)) {
        this.group.add(mesh); tile.shownAt = old.shownAt; tile.inPlace = true;
        // Keep the last good plants until their replacement arrives, not a bare patch between jobs.
        tile.sc = old.sc; tile.scBorn = old.scBorn; tile.kindBorn = old.kindBorn;
        this.scatterChanged = true;
      }
      this.disposeTile(old);
    }
    this.tiles.set(m.id, tile); this.cacheChanged = true;
    return tile;
  }
  /** Tiles the camera wants: split while closer than size × split factor; never below the quality's finest level. */
  // (the camera's own cover — splitK 1 — keeps what it split a little longer: an area is split at S x split and joined
  // again only past 12 % more, so a camera hovering at the distance doesn't flip it back and forth)
  wanted(cam, splitK = 1, own = splitK === 1) {
    // A viewer standing on a summit needs the same detail as one at sea level.
    const floor = cam.y > 300 && this.ground ? this.ground.island.height(cam.x, cam.z) : 0;
    const heightGap = Math.max(0, cam.y - Math.max(300, floor + 75));
    const out = [], c = this.cfg, b = this.bounds(), split = c.split * splitK, was = own ? this._split : null, now = own ? new Set() : null;
    const outside = (x,z,size) => x > b.x1 || x+size < b.x0 || z > b.z1 || z+size < b.z0;
    const visit = (level, tx, tz, offshore = false) => {
      const S = CHUNK_M * 2 ** level, x0 = tx * S, z0 = tz * S;
      if (outside(x0,z0,S) !== offshore) return;
      // Entirely under the city (its own ground covers it): nothing to draw.
      const H = this.hole; if (H && x0 >= H.x0 && x0 + S <= H.x1 && z0 >= H.z0 && z0 + S <= H.z1) return;
      const dx = Math.max(x0 - cam.x, 0, cam.x - (x0 + S)), dz = Math.max(z0 - cam.z, 0, cam.z - (z0 + S)), dy = heightGap;
      const dist = Math.sqrt(dx * dx + dz * dz + dy * dy);
      const key = this.key(level, tx, tz);
      if (level > c.minLevel && dist < S * split * (was?.has(key) ? 1.12 : 1)) { now?.add(key); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(level - 1, tx * 2 + i, tz * 2 + j); return; }
      out.push({ level, tx, tz, key, dist });
    };
    const S = CHUNK_M * 2 ** ROOT_LEVEL;
    for (let tx = Math.floor(b.x0 / S); tx <= Math.floor(b.x1 / S); tx++) for (let tz = Math.floor(b.z0 / S); tz <= Math.floor(b.z1 / S); tz++) visit(ROOT_LEVEL, tx, tz);
    // The island's pinned cover ends at the shelf, but the seabed continues.
    // Request a moving apron of leaf tiles outside that rectangle. It can be
    // evicted normally and never expands either the minimap or the pinned set.
    // One tile radius covers the full underwater view plus a travel margin,
    // well inside even Low's parent split distance, so no coarse overlap.
    if (cam.y < this.params.seaLevel + 6) {
      const size = CHUNK_M * 2 ** c.minLevel;
      const x = Math.floor(cam.x / size), z = Math.floor(cam.z / size);
      for (let i=x-1; i<=x+1; i++) for (let j=z-1; j<=z+1; j++)
        visit(c.minLevel, i, j, true);
    }
    if (own) this._split = now;
    return out;
  }
  /** The island's land with a margin of sea: the minimap's island view. */
  landBounds() {
    const b = this.bounds(1.12, 1.3), w = b.x1 - b.x0, h = b.z1 - b.z0, s = Math.max(w, h) / 2, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    return { x0: cx - s, z0: cz - s, x1: cx + s, z1: cz + s };   // square, for the minimap
  }
  /** A map picture of an area, built in the worker: resolves { w, h, px } (RGBA). */
  map(b, w, h) {
    this.maps ??= new Map(); this.mapSeq = (this.mapSeq || 0) + 1; const id = `map${this.mapSeq}`;
    return new Promise((res, rej) => { this.maps.set(id, { res, rej }); this.worker.postMessage({ op: 'map', id, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, w, h }); });
  }
  /** Environmental facts for the volume pass; no saved effect zones or world mutations. */
  atmosphereMap(rect){
    this.maps??=new Map();const id='atmosphere'+(this.mapSeq=(this.mapSeq||0)+1);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.maps.delete(id);reject(new Error('Atmosphere terrain sampling timed out'));},20000);
      this.maps.set(id,{res:m=>{clearTimeout(timer);resolve(m);},rej:e=>{clearTimeout(timer);reject(e);}});
      this.worker.postMessage({op:'atmosphere',id,...rect});
    });
  }
  /** Where there is land and its shelf: the main island and the chain's islands (WP4.15), each with a margin of sea. */
  bounds(k = 1.35, kc = 1.7) {
    const p = this.params, discs = [[p.center.x, p.center.z, p.radius * k], ...(p.islands || []).map(I => [I.center.x, I.center.z, I.radius * kc])];
    return { x0: Math.min(...discs.map(d => d[0] - d[2])), z0: Math.min(...discs.map(d => d[1] - d[2])), x1: Math.max(...discs.map(d => d[0] + d[2])), z1: Math.max(...discs.map(d => d[1] + d[2])) };
  }
  // A continuous low-resolution floor for the first view. These are the same
  // pinned tiles kept for travel, not a loading-only plane or extra geometry.
  firstCover(cam) {
    const size = CHUNK_M * 2 ** PIN_LEVEL, r = 1200, b = this.bounds(), cover = [];
    for (let tx = Math.floor(Math.max(b.x0, cam.x-r)/size); tx <= Math.floor(Math.min(b.x1, cam.x+r)/size); tx++)
      for (let tz = Math.floor(Math.max(b.z0, cam.z-r)/size); tz <= Math.floor(Math.min(b.z1, cam.z+r)/size); tz++)
        cover.push({ tx, tz, key: this.key(PIN_LEVEL, tx, tz) });
    return cover;
  }

  waitingForCover() {
    return !this.plan || !!this.plan.cover?.some(t => !this.tiles.has(t.key));
  }

  /** Start actual tile work while the rest of the world is loading. No extra
   * render, no blocking wait, and no changes to the scene being compiled. */
  prime(camera) {
    const tick = () => {
      this.stream(camera.position);
      this.primer = this.plan?.idle ? null : requestAnimationFrame(tick);
    };
    tick();
  }

  /** One bounded queue for boot, travel and edits. Don't traverse the island
   * twice every frame once the current cover and its margin are resident. */
  stream(cam) {
    let plan = this.plan;
    const v = this.vel, moving = !!v && Math.hypot(v.x, v.z) > 2;
    if (!plan || plan.ground !== this.ground || plan.moving !== moving ||
        Math.hypot(cam.x - plan.x, cam.y - plan.y, cam.z - plan.z) >= PLAN_STEP) {
      const want = this.wanted(cam).sort((a,b) => a.dist - b.dist);
      plan = this.plan = { want, keep: new Set(want.map(w => w.key)), x: cam.x, y: cam.y, z: cam.z, ground: this.ground, moving, dirty: true };
      if (!this.started && want.length) plan.cover = this.firstCover(cam);
    }
    if (plan.idle) return plan;
    if (this.ready.length || this.detailReady.length) plan.dirty = true;
    // uploads: the nearest finished tiles first, a few milliseconds' worth a frame; then what stands on them, nearest
    // first too, within the rest of the time (it was one a frame, in arrival order: after a jump the near tiles' trees
    // queued behind ~180 others, 2026-10-04)
    if (this.ready.length > 1) this.ready.sort((a, b) => tileDist(a, cam) - tileDist(b, cam));
    const t0 = performance.now(), budget = this.cfg.uploadMs || 3;
    for (let k = 0; this.ready.length && (k < 1 || performance.now() - t0 < budget); k++) { const m = this.ready.shift(); this.readyKeys.delete(m.id); this.makeTile(m); }
    if (this.detailReady.length > 1) this.detailReady.sort((a, b) => (this.tiles.get(a.id) ? tileDist(this.tiles.get(a.id), cam) : 1e12) - (this.tiles.get(b.id) ? tileDist(this.tiles.get(b.id), cam) : 1e12));
    for (let k = 0; this.detailReady.length && (k < 1 || performance.now() - t0 < budget + 2); k++) { const m = this.detailReady.shift(), t = this.tiles.get(m.id); if (t) this.attachDetail(t, m); }
    // Schedule *after* attaching replies. Otherwise one more batch of
    // ground always jumps the queue ahead of the closest tile's trees.
    if (this.busy.some(n => n < 2)) {
      const done = this.request(plan.want, cam, plan);
      plan.idle = done && !this.pending.size && !this.ready.length && !this.detailReady.length;
    }
    return plan;
  }
  update(camera) {
    if (this.primer != null) { cancelAnimationFrame(this.primer); this.primer = null; }
    const cam = camera.position, now = performance.now() / 1000;
    const firstView = !this.started;
    this.motion(cam, now);
    const plan = this.stream(cam), want = plan.want;
    this.started = true;
    let holes = this.fades.size > 0 || this.cacheChanged;
    // fades in progress, each tile its own (from: where a reversed fade picks up)
    for (const [k, f] of this.fades) {
      const t = this.tiles.get(k), p = Math.min(1, (f.from || 0) + (now - f.start) / FADE_S);
      if (!t) { this.fades.delete(k); continue; }
      // (what stands on it fades with it: render/fade.js, the same pattern, so a farmstead is never doubled or gone)
      if (p >= 1) { this.fades.delete(k); if (f.dir < 0) this.group.remove(t.mesh); t.fade.value.set(1, 0); if (t.dfade && !this.dfades.has(k)) t.dfade.value.set(1, 0); }
      else { t.fade.value.set(p, f.dir); if (t.dfade && !this.dfades.has(k)) t.dfade.value.set(p, f.dir); }
    }
    for (const [k, start] of this.dfades) { const t = this.tiles.get(k), p = Math.min(1, (now - start) / FADE_S); if (!t?.dfade) { this.dfades.delete(k); continue; } if (p >= 1) { t.dfade.value.set(1, 0); this.dfades.delete(k); } else t.dfade.value.set(p, 1); }
    // When cover or availability changes, each change fades on its own — an area finished a moment after another no longer waits
    // for the other's fade (they ran one at a time, so after a jump the near areas queued behind each other, 2026-10-04).
    // A tile turning round mid-fade carries on from the share of its pixels it shows (from).
    if (plan.dirty) {
      plan.dirty = false;
      const next = this.displaySet(want);
      const enter = [...next].filter(k => !this.shown.has(k)), leave = [...this.shown].filter(k => !next.has(k));
      if (enter.length || leave.length) {
        for (const k of enter) {
          const t = this.tiles.get(k), was = this.fades.get(k), from = was?.dir < 0 ? 1 - Math.min(1, (was.from || 0) + (now - was.start) / FADE_S) : 0;
          this.group.add(t.mesh); this.dfades.delete(k);
          if (firstView) {
            // Already resident behind the loading screen: show immediately.
            t.shownAt = now - FADE_S; t.fade.value.set(1, 0); t.dfade?.value.set(1, 0);
            continue;
          }
          t.shownAt ??= now; t.fade.value.set(from, 1); t.dfade?.value.set(from, 1);
          this.fades.set(k, { dir: 1, start: now, from });
          // what it shares with the tiles it replaces stays as it was: their trees are the same trees (one world grid,
          // terrain.worker.js buildScatter) — faded in again they blinked out and back on each change (2026-10-04)
          // (and from the coarser tile it is shown over, which stays for the rest of its area)
          const over = []; { let L = t.level, tx = t.tx, tz = t.tz; while (L < ROOT_LEVEL) { L++; tx = Math.floor(tx / 2); tz = Math.floor(tz / 2); const a = this.key(L, tx, tz); if (next.has(a) && this.shown.has(a)) { over.push(a); break; } } }
          for (const lk of [...leave, ...over]) {
            const o = this.tiles.get(lk); if (!o?.sc || o.x0 >= t.x0 + t.S || t.x0 >= o.x0 + o.S || o.z0 >= t.z0 + t.S || t.z0 >= o.z0 + o.S) continue;
            for (const [kind, L] of Object.entries(o.sc)) {
              if (!L?.c?.length) continue;
              const b = o.kindBorn?.get(kind)?.born ?? Math.max(o.shownAt ?? 0, o.scBorn ?? 0), e = (t.kindBorn ??= new Map()).get(kind);
              // (lv: the replaced tile's level — its instances are those standing on that level: treeLevel >= lv)
              t.kindBorn.set(kind, { born: e ? Math.min(e.born, b) : b, lv: e ? Math.min(e.lv, o.level) : o.level });
            }
          }
        }
        for (const k of leave) {
          const t = this.tiles.get(k); if (!t) continue;
          const was = this.fades.get(k), from = was?.dir > 0 ? 1 - Math.min(1, (was.from || 0) + (now - was.start) / FADE_S) : 0;
          t.lastShown = now; t.fade.value.set(from, -1); this.dfades.delete(k); t.dfade?.value.set(from, -1); this.fades.set(k, { dir: -1, start: now, from });
        }
        holes = true;
        this.shown = next;
        this.scatterChanged = true;
        this.cacheChanged = true;
      }
    }
    if (holes) this.updateHoles(now);
    if (this.cacheChanged || holes) {
      this.cacheChanged = false;
      this.evict(this.shown, plan);
    }
    focusBed(this,cam);
    if (this.scatterChanged) this.syncScatter(cam);
    const moved = p => p && Math.hypot(cam.x-p.x, cam.z-p.z, cam.y-p.y);
    if (moved(this.fullPoolAt) > (this.cfg.silhouettes ? 9 : 11)) {
      this.fillPools(cam);
    } else if (!this.cfg.silhouettes && moved(this.poolAt) > 5) this.fillPools(cam, false, true);
    this.stepPools();
    this.uNat.uNatCam.value.copy(cam); this.uNat.uNatNow.value = now;
    this.disturbances.update(this.stage.camera,GU.uTime.value);
    this.inlandWaves.focus=this.rivers?.fluid.focusLake||null;
    this.inlandWaves.update(this.weather || {}, GU.uTime.value);
    if (this.sea.coast) {
      const layer = this.roadLayer;
      this.sea.coast.bridges = layer?.group.visible ? layer.bridges : null;
      this.sea.coast.seaLevel = this.params.seaLevel;
    }
    this.sea.update(cam, this.weather);
    this.rivers?.update(cam,camera);
    if(this.stage.inlandOptics)this.stage.inlandOptics.enabled=!!this.rivers?.fluid.active;
    // the sea floor's depth around the camera, for the waves (rebuilt when the camera has moved a quarter of it)
    const DS = 2048, dc = this.depthAt;   // 2 km across: the surf shows a good way off (2026-10-03)
    if (!this.depthBusy && (!dc || Math.abs(cam.x - dc.x) > DS / 4 || Math.abs(cam.z - dc.z) > DS / 4)) {
      this.depthBusy = true; this.depthAt = { x: cam.x, z: cam.z };
      this.worker.postMessage({ op: 'depth', id: 'depth', x0: cam.x - DS / 2, z0: cam.z - DS / 2, size: DS, n: 257 });
    }
    // and a fine one close round the camera (2 m), where the water's edge runs up the beach (render/water.js)
    const DN = 512, dn = this.depthAtN, wN = this.workers[this.workers.length - 1];
    if (!this.depthBusyN && (!dn || Math.abs(cam.x - dn.x) > DN / 4 || Math.abs(cam.z - dn.z) > DN / 4)) {
      this.depthBusyN = true; this.depthAtN = { x: cam.x, z: cam.z };
      wN.postMessage({ op: 'depth', id: 'depthN', x0: cam.x - DN / 2, z0: cam.z - DN / 2, size: DN, n: 257 });
    }
    // Match the smoothed sea state, independent of render frame rate; beaches must not jump on a weather update.
    this.uSurf.value = Math.min(2, Math.max(0.35, this.sea.u.uWaveH.value / 0.55));
    // Water motion is evaluated in the GPU shaders from the shared clock.
    // the countryside stands within reach: tiles beyond it aren't drawn at all, nearer ones grow in (render/countryside.js)
    this.csMat.userData.cs.uCsCam.value.copy(cam); this.csSmallMat.userData.cs.uCsCam.value.copy(cam);
    const rS = this.csR * SMALL_K;
    let tris = 0, csTris = 0;
    for (const k of this.shown) {
      const t = this.tiles.get(k); if (!t) continue;
      tris += t.tris || 0;
      if (t.cs || t.css) {
        const dx = Math.max(t.x0 - cam.x, 0, cam.x - t.x0 - t.S), dz = Math.max(t.z0 - cam.z, 0, cam.z - t.z0 - t.S), d2 = dx * dx + dz * dz;
        if (t.cs) { t.cs.visible = d2 < this.csR * this.csR; if (t.cs.visible) csTris += t.csTris; }
        if (t.css) { t.css.visible = d2 < rS * rS; if (t.css.visible) csTris += t.cssTris; }
      }
    }
    this.stats.countryside = csTris;
    this.stats.tiles = this.shown.size; this.stats.triangles = tris;
  }
  /** Where the camera is heading: its ground speed (m/s), smoothed; a jump (a fly-to, a warp) is not motion. */
  motion(cam, now) {
    const L = this._mv, v = this.vel ??= { x: 0, z: 0 };
    if (L && now > L.t + 1e-3) {
      const dt = now - L.t, vx = (cam.x - L.x) / dt, vz = (cam.z - L.z) / dt, k = Math.min(1, dt * 2);
      if (Math.hypot(vx, vz) > 250) { v.x = v.z = 0; } else { v.x += (vx - v.x) * k; v.z += (vz - v.z) * k; }
    }
    this._mv = { x: cam.x, z: cam.z, t: now };
  }
  /** Built and complete: its ground, and (up to level 2, where farmsteads, crops and scatter stand) what stands on it —
   *  a tile shown before that arrived replaced its parent's trees with bare ground until it did (2026-10-04). */
  isReady(k) { const t = this.tiles.get(k); return !!t && (t.level > FAR_TREE_LEVEL || t.detail === 'done' || t.inPlace || t.mesh.visible === false); }
  /** Built but still waiting for what stands on it: shown anyway where what shows there now has nothing standing on it
   *  either (no shown ancestor with trees — after a jump, the island's coarse cover) — waiting there only delayed the
   *  ground (2026-10-04: "closer things should load faster"); it fades in when it arrives. */
  showable(k) {
    if (this.isReady(k)) return true;
    const t = this.tiles.get(k); if (!t) return false;
    if (this.shown.has(k)) return true;
    let L = t.level, tx = t.tx, tz = t.tz;
    while (L < ROOT_LEVEL) { L++; tx = Math.floor(tx / 2); tz = Math.floor(tz / 2); const a = this.tiles.get(this.key(L, tx, tz)); if (a && this.shown.has(a.key)) return !(a.level <= FAR_TREE_LEVEL && a.sc); }
    return true;
  }
  /** Sends the missing tiles to the workers, one queue, nearest first: where nothing near a wanted tile is built yet, a
   *  tile two levels coarser over it first (a quick stand-in); then what is wanted, its ground before what stands on it;
   *  then the tiles ahead (where the camera is heading, and a margin past the switch distance all round: motion/AHEAD_M);
   *  the coarse tiles covering the whole island always (kept). */
  request(want, cam, plan = {}) {
    const has = k => (this.tiles.has(k) && !this.tiles.get(k).stale) || this.pending.has(k) || this.readyKeys.has(k);
    const jobs = [], seen = new Set(), push = (level, tx, tz, dist, stand = false) => { const key = this.key(level, tx, tz); if (seen.has(key) || has(key)) return; seen.add(key); jobs.push({ level, tx, tz, key, dist, stand }); };
    // Seed the horizon around spawn without waiting for all the leaf
    // tiles. Even across a quadrant boundary this is at most four jobs.
    if (cam && !this.started) {
      for (const { tx, tz } of (plan.cover ??= this.firstCover(cam))) push(PIN_LEVEL, tx, tz, -100);
    }
    for (const w of want) {
      if (has(w.key)) continue;
      let L = w.level, tx = w.tx, tz = w.tz, found = false;
      while (L < ROOT_LEVEL) { L++; tx = Math.floor(tx / 2); tz = Math.floor(tz / 2); if (this.tiles.has(this.key(L, tx, tz))) { found = true; break; } }
      if (!found && w.level + 2 <= ROOT_LEVEL && !this.hasChildren(w)) push(w.level + 2, Math.floor(w.tx / 4), Math.floor(w.tz / 4), w.dist, true);
      push(w.level, w.tx, w.tz, w.dist);
    }
    // what stands on the tiles (built, up to level 2): farmsteads; crops and scatter (level 0); far trees (levels 1 to
    // FAR_TREE_LEVEL) — asked for as soon as the ground is in, so the tile is complete when it is shown (isReady)
    const sc = this.cfg.scatterCap > 0;
    const detailFor = list => { for (const w of list) {
      const t = this.tiles.get(w.key);
      if (!t || t.stale || t.level > 2 || t.mesh.visible === false || t.detail === 'done' || t.detail === 'asked' || this.pending.has('d:' + w.key)) continue;
      // Low's canopy ends inside the level-2 split. Don't build or upload trees it cannot see.
      const canopy = this.cfg.silhouettes;
      const distant = canopy ? t.level <= 1 : t.level >= 1 && t.level <= FAR_TREE_LEVEL;
      jobs.push({ detail: true, t, key: w.key, dist: w.dist + 5, scatter: t.level === 0 && sc && !canopy, distant: distant && sc });
    } };
    detailFor(want);
    // ahead: where the camera will be in LOOK_S s, and finer tiles out to MARGIN x their switch distance all round — only
    // while nothing that is wanted now waits for a worker (after a jump it doubled the work in front of the near tiles)
    // The pinned cover and visible set have first claim on the cache.
    // Never prefetch a tile that the same plan will immediately evict.
    if (!jobs.length && cam) {
      if (!plan.ahead) {
        const ahead = new Map(), keep = new Set(want.map(w => w.key));
        const b = this.bounds(), S = CHUNK_M * 2 ** PIN_LEVEL;
        for (let tx = Math.floor(b.x0/S); tx <= Math.floor(b.x1/S); tx++)
          for (let tz = Math.floor(b.z0/S); tz <= Math.floor(b.z1/S); tz++) {
            const key = this.key(PIN_LEVEL, tx, tz);
            if (!keep.has(key)) ahead.set(key, { key, level: PIN_LEVEL, tx, tz, dist: 1e9 });
            keep.add(key);
          }
        const add = (list, bias) => {
          for (const w of list) if (w.level <= FAR_TREE_LEVEL && !keep.has(w.key) && !ahead.has(w.key))
            ahead.set(w.key, { ...w, dist: w.dist + bias });
        };
        const v = this.vel, speed = v && Math.hypot(v.x, v.z);
        if (speed > 2) {
          const d = Math.min(LOOK_S * speed, LOOK_MAX);
          add(this.wanted({ x: cam.x + v.x/speed*d, y: cam.y, z: cam.z + v.z/speed*d }, 1, false), d * 0.5);
        }
        add(this.wanted(cam, MARGIN), AHEAD_M);
        plan.ahead = [];
        for (const w of [...ahead.values()].sort((a,b) => a.dist - b.dist)) {
          if (w.level !== PIN_LEVEL && keep.size >= this.cfg.maxTiles * 3.45) continue;
          keep.add(w.key);
          plan.ahead.push(w);
        }
        plan.keep = keep;
      }
      for (const w of plan.ahead) push(w.level, w.tx, w.tz, w.dist);
      detailFor(plan.ahead);
    }
    // one queue, nearest first: a stand-in for a bare spot a little ahead of the real tiles round it (not of everything:
    // after a jump the far stand-ins held up the near tiles)
    const prio = j => (j.stand ? j.dist - 55 : j.dist);
    if (!jobs.length) return true;
    jobs.sort((a, b) => prio(a) - prio(b));
    const per = 2, free = pref => { if (pref !== undefined && this.busy[pref] < per) return pref; let wi = 0; for (let i = 1; i < this.busy.length; i++) if (this.busy[i] < this.busy[wi]) wi = i; return this.busy[wi] < per ? wi : -1; };
    for (const j of jobs) {
      const wi = free(j.detail ? j.t.wi : undefined); if (wi < 0) return;
      this.busy[wi]++;
      if (j.detail) {
        const t = j.t;
        t.detail = 'asked'; this.pending.set('d:' + j.key, wi);
        this.workers[wi].postMessage({ op: 'detail', id: j.key, epoch: this.epoch, level: t.level, tx: t.tx, tz: t.tz, n: t.level === 0 ? this.cfg.n0 : this.cfg.n, gm: this.cfg.gm || 0, scatter: j.scatter, distant: j.distant });
      } else {
        this.pending.set(j.key, wi);
        this.workers[wi].postMessage({ op: 'tile', id: j.key, epoch: this.epoch, level: j.level, tx: j.tx, tz: j.tz, n: j.level === 0 ? this.cfg.n0 : this.cfg.n, gm: j.level >= 3 ? Math.min(48, this.cfg.gm) : this.cfg.gm });
        this.stats.builds++;
      }
    }
  }
  /**
   * The coarser tiles under which finer ones are drawn leave those out: each drawn tile's nearest drawn ancestor gets its
   * area in its hole grid (render/fade.js holeable), with the finer tile's fade, so they share each pixel; the
   * ancestor's farmsteads hide meanwhile (the finer tile has them too). Uploaded when a grid changes.
   */
  updateHoles(now) {
    const drawn = new Set(this.shown); for (const [k, f] of this.fades) if (f.dir < 0) drawn.add(k);
    const under = new Map(), nested = new Set();
    for (const k of drawn) {
      const t = this.tiles.get(k); if (!t) continue;
      let L = t.level, tx = t.tx, tz = t.tz;
      while (L < ROOT_LEVEL) { L++; tx = Math.floor(tx / 2); tz = Math.floor(tz / 2); const a = this.key(L, tx, tz); if (drawn.has(a)) { nested.add(k); (under.get(a) || under.set(a, []).get(a)).push(t); break; } }
    }
    for (const k of drawn) {
      const a = this.tiles.get(k); if (!a?.hole) continue;
      // The outermost ground is the backing layer, not another cutout.
      // Its hole map already draws the complement of each child's fade.
      // Fading the backing too exposed the sky when children finished
      // on different frames, or if the camera turned around mid-swap.
      if (!nested.has(k) && this.fades.has(k)) a.fade.value.set(1, 0);
      const kids = under.get(k), H = a.hole;
      if (!kids && !H.rect.value.w) continue;
      const d = H.next ??= new Uint8Array(H.data.length);
      d.fill(0);
      if (kids) for (const c of kids) {
        const f = this.fades.get(c.key), p = f ? Math.min(1, (f.from || 0) + (now - f.start) / FADE_S) : 1;
        const frac = Math.round(255 * (f ? (f.dir > 0 ? p : 1 - p) : 1)), dir = f && f.dir < 0 ? 0 : 255, cs = a.S / HOLE_N;
        const i0 = Math.max(0, Math.round((c.x0 - a.x0) / cs)), j0 = Math.max(0, Math.round((c.z0 - a.z0) / cs)), i1 = Math.min(HOLE_N, Math.round((c.x0 + c.S - a.x0) / cs)), j1 = Math.min(HOLE_N, Math.round((c.z0 + c.S - a.z0) / cs));
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const o = (j * HOLE_N + i) * 2; d[o] = Math.max(d[o], frac); d[o + 1] = dir; }
      }
      const on = !!kids?.length;
      if (on !== (H.rect.value.w > 0.5) || (on && !d.every((v, i) => v === H.data[i]))) { H.data.set(d); H.tex.value.needsUpdate = true; H.rect.value.w = on ? 1 : 0; }

      if (a.lm) a.lm.visible = !on;
    }
  }
  hasChildren(w) {
    if (!w.level) return false;
    for (let i = 0; i < 4; i++) if (this.shown.has(this.key(w.level - 1, w.tx*2 + (i&1), w.tz*2 + (i>>1)))) return true;
    return false;
  }
  /** Never replace a complete finer cover with a temporary grandparent
   * (or a bare parent waiting for its trees) on a small zoom-out. */
  displaySet(want) {
    const D = new Set();
    for (const w of want) {
      if (this.isReady(w.key)) { D.add(w.key); continue; }
      if (this.hasChildren(w)) {
        const children = [];
        for (let i = 0; i < 4; i++) children.push(this.key(w.level - 1, w.tx*2 + (i&1), w.tz*2 + (i>>1)));
        if (children.every(k => this.shown.has(k))) { for (const k of children) D.add(k); continue; }
      }
      if (this.showable(w.key)) { D.add(w.key); continue; }
      let L = w.level, tx = w.tx, tz = w.tz, a = null;
      while (L < ROOT_LEVEL) { L++; tx = Math.floor(tx / 2); tz = Math.floor(tz / 2); const k = this.key(L, tx, tz); if (this.showable(k)) { a = k; break; } }
      if (a) { D.add(a); continue; }
      if (!w.level) continue;
      for (const k of this.shown) { const t = this.tiles.get(k); if (t && t.level < w.level && Math.floor(t.tx / 2 ** (w.level - t.level)) === w.tx && Math.floor(t.tz / 2 ** (w.level - t.level)) === w.tz) D.add(k); }
    }
    return D;
  }
  /** Retire a few cold entries at a time instead of discarding an entire
   * generation (often the tiles immediately behind the camera) in one frame. */
  evict(keep, plan) {
    const max = this.cfg.maxTiles * 4;
    if (this.tiles.size <= max) return;
    const cold = [];
    for (const [k, t] of this.tiles) {
      if (keep.has(k) || this.fades.has(k) || t.level === PIN_LEVEL || plan.keep?.has(k) || t.detail === 'asked') continue;
      cold.push(t);
    }
    cold.sort((a,b) => (a.lastShown || 0) - (b.lastShown || 0) || tileDist(b, plan) - tileDist(a, plan));
    for (const t of cold) {
      this.disposeTile(t);
      this.tiles.delete(t.key);
      if (this.tiles.size <= max - 1) break;
    }
  }
  /** A tile's meshes, its own materials and its ground map. */
  disposeTile(t) {
    if(t.bed){t.bed.dispose();this.bedTiles.delete(t);t.bed=null;}
    this.group.remove(t.mesh);
    this.fades.delete(t.key); this.dfades.delete(t.key);
    this.disposeGround(t.mesh); t.hole?.tex.value.dispose();
    for (const c of [t.cs, t.css, t.lm]) c?.geometry.dispose();
    t.csM?.dispose(); t.cssM?.dispose();
  }
  /** A tile's ground: its geometry, and its own material and ground map (not the shared template). */
  disposeGround(mesh) {
    mesh.geometry.dispose();
    const m = mesh.material; if (m && m !== this.mat) { m.userData.gm?.A.dispose(); m.userData.gm?.B.dispose(); m.dispose(); }
  }
  dispose() { if (this.primer != null) cancelAnimationFrame(this.primer); for (const w of this.workers) w.terminate(); this.sea?.dispose(); this.inlandWaves?.dispose(); this.rivers?.dispose(); this.iceMat?.dispose(); this.bake?.target.dispose(); this.disturbances?.dispose(); }
}
