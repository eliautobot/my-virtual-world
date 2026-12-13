// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Play the game's ElevenLabs takes in-world. No audio file edits,
// API keys, run-time generation, or extra audio context. Settings → Vehicles.
const clamp = (x) => Math.min(1, Math.max(0, x));
export class TireSound {
  constructor(fx, volume = 1) {
    this.fx = fx;
    this.volume = volume;
    this.layers = new Map();
    this.lastSplash = -1;
    this.water = false;
    this.distance = 0;
    this.type = null;
  }
  stop() {
    for (const h of this.layers.values()) h.stop(0.22);
    this.layers.clear();
  }
  update(c, contacts, position, v, sk, dt, fallback = 'road') {
    let road = 0,
      gravel = 0,
      grass = 0,
      brush = 0,
      crop = 0,
      water = 0,
      snow = 0,
      mud = 0;
    let wetPoint = null,
      depth = 0;
    for (let i = 0; i < 4; i++) {
      const w = c.wheels?.[i];
      if (c.wheels && !w?.contact) continue;
      const s = contacts?.[i]?.value;
      switch (s?.kind || fallback) {
        case 'road':
          road += 0.25;
          break;
        case 'brush':
          brush += 0.25;

          break;
        case 'crop':
          crop += 0.25;

          break;
        case 'grass':
          grass += 0.25;
          break;
        case 'ice':
        case 'snow':
          snow += 0.25;
          break;
        case 'water':
          water += 0.25;
          depth = Math.max(depth, s.depth);
          wetPoint = w?.point;
          break;
        case 'mud':
          mud += 0.25;
          break;
        default:
          gravel += 0.25;
      }
    }
    const speed = clamp((v - 0.25) / 15),
      roll = clamp(v / 22),
      scrub = clamp(Math.max(speed, sk.gain * 0.68)),
      wash = clamp(speed * 1.65);
    const layer = (name, gain, rate, tone = 18000) => {
      let h = this.layers.get(name);
      if (!h && gain > 0.002) {
        h = this.fx.loop(name, { kind: 'vehicles', gain: 0, ref: 8 });
        this.layers.set(name, h);
      }
      h?.set({ pos: position, gain: gain * this.volume, rate, tone });
    };
    const shot = (name, at, gain) =>
      this.fx.play(name, { pos: at || position, kind: 'vehicles', gain: gain * this.volume, ref: 6, vary: 0.12 });
    layer('tyre-road', road * 0.55 * roll, 0.85 + 0.35 * roll);
    layer('tyre-gravel', (gravel + 0.44 * mud + 0.14 * crop) * 0.68 * scrub, 0.78 + 0.49 * roll);
    layer(
      'tyre-grass',
      (grass + 0.35 * brush + 0.37 * crop + 0.58 * snow) * 0.66 * scrub,
      0.81 + 0.4 * roll,
      snow ? 3200 : 14000
    );
    // The spray recording is much louder than the stem and leaf takes.
    layer('tyre-brush', brush * 0.98 * Math.sqrt(scrub), 0.86 + 0.4 * speed);
    layer('tyre-stalks', crop * 1.24 * Math.sqrt(scrub), 0.78 + 0.58 * speed);
    layer('tyre-spray', water * wash * (0.16 + 0.15 * clamp(depth / 0.3)), 0.93 + 0.35 * speed);
    layer('skid', road * sk.gain, sk.rate);
    layer('skid-dirt', (grass + gravel + crop + brush + snow + mud) * sk.gain, 0.9 + sk.rate * 0.1);
    // One bow splash when the first wheel enters, not four copies or
    // a repeated crash as the resistance starts to slow the vehicle.
    const now = performance.now() / 1000;
    if (water && !this.water && v > 1 && now - this.lastSplash > 0.55) {
      this.lastSplash = now;
      shot(v > 5 ? 'water-in' : 'water-wade', wetPoint, 0.36 + 0.48 * wash);
    }
    this.water = !!water;
    const type = mud ? 'mud' : snow ? 'snow' : null;
    if (type !== this.type) {
      this.type = type;
      this.distance = 0;
    }
    if (type && v > 0.65) {
      this.distance -= Math.min(0.1, dt) * Math.min(17, v);
      if (this.distance <= 0) {
        shot(type === 'mud' ? 'step-run-dirt' : 'step-run-snow', position, (0.13 + 0.25 * scrub) * Math.sqrt(mud + snow));
        this.distance = 3.4 * (0.75 + 0.55 * Math.random());
      }
    }
    this.offRoad = road < 1;
  }
}
