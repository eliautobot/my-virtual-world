// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A hydrophone at the lens. Positions are in metres; never send the same
// event to two independent "underwater" and "camera" audio contexts.
import { chamber } from './habitat-sound.js';

const gap = (p,q) => Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const {min} = Math;

export class DiveMix {
  constructor(app) {
    this.app = app;
    this.listener = app.sfx.listener;
    this.beds = new Map();
    this.voices = new Set();
    this.frame = 0;
    this.room = null;
  }

  begin() {
    this.frame++;
    this.room = this.listener.space === 'water' ? chamber(this.app,this.listener) : null;
    for (const v of this.voices) if (v.dead || v.finished) this.voices.delete(v);
  }

  // Sample the actual seafloor and cave shell. Much cheaper than a projectile
  // trace, especially with distant whales. Rock diffracts the low end instead
  // of switching the animal off when it rounds a corner.
  blocked(p,d) {
    const a = this.listener, atlas = this.app.terrain?.oceanAtlas;
    if (d < 1.3 || !atlas?.ground?.height || this.app.stage?.under?.kind !== 'sea') return false;
    const n = min(14,Math.ceil(d / 1.4));
    for (let i=1; i<n; i++) {
      const k = i/n, x = a.x+(p.x-a.x)*k, y = a.y+(p.y-a.y)*k, z = a.z+(p.z-a.z)*k;
      if (atlas.ground.height(x,z) > y+.06) return true;
      const cut = atlas.section(x,z,0);
      if (cut && y < cut.top && y > cut.ceiling) return true;
    }
    return false;
  }

  path(pos,o) {
    const d = pos ? gap(this.listener,pos) : 0;
    if (!(d < (o.max ?? 45))) return null;
    const space = o.space ?? 'water', wet = space === 'water';
    if (wet && this.listener.space !== 'water' && !o.crossing) return null;
    const blocked = wet && pos && this.blocked(pos,d);
    const tone = min(o.tone ?? 20000, blocked ? 625 : wet ? 16500/(1+d*.018) : 20000);
    const gain = (o.gain ?? .4) * (blocked ? .29 : 1);
    return {kind:o.kind ?? 'world', pos, space, gain, tone, ref:o.ref ?? 3, rate:o.rate,
      delay:(o.delay || 0) + d/(wet ? 1480 : 343)};
  }

  shot(name,pos,o={}) {
    const fx = this.app.sfx;
    if (!fx.ready) return;
    const path = this.path(pos,o);
    if (!path) return;
    const echo = path.space === 'water' && !o.internal ? this.room?.size : 0;
    const v = fx.play('sub-'+name,{...path,echo,crossing:!!o.crossing,follow:!!o.follow,
      spatialHit:!!pos && !this.app.oceanLife?.low && path.space === 'water',
      floor:.0014, vary:.038});
    if (v) this.voices.add(v);
    return v;
  }

  bed(key,name,pos,o={}) {
    const path = this.path(pos,o);
    if (!path || path.gain < .005) return;
    let b = this.beds.get(key);
    if (b && (b.name !== name || b.placed !== !!pos)) {
      b.loop.stop(.14); this.beds.delete(key); b = null;
    }
    if (!b) {
      if (this.beds.size >= 12) return;
      b = {name,placed:!!pos,loop:this.app.sfx.loop('sub-'+name,{...path,
        response:name === 'line' ? .045 : name === 'thrash' ? .075 : key === 'swim' ? .155 : .22})};
      this.beds.set(key,b);
    }
    b.frame = this.frame;
    b.loop.set(path);
  }

  end() {
    for (const [id,b] of this.beds) if (b.frame !== this.frame) {
      b.loop.stop(b.name === 'line' ? .1 : b.name === 'thrash' ? .13 : .45);
      this.beds.delete(id);
    }
  }

  reset() {
    for (const b of this.beds.values()) b.loop.stop(.12);
    this.beds.clear();
    for (const v of this.voices) if (!v.finished && !v.dead) v.stop();
    this.voices.clear();
    this.room = null;
  }
}
