// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Layered road engines. A four-stroke cycle lasts two crank revolutions.
// Each bank has its own pressure pattern; an engine-order spectrum follows
// actual RPM while the ElevenLabs sweeps supply combustion and road texture.
// Both garage and road use this voice. Most distant cars omit the fine layers.
import { stages } from '../../../shared/garage-tuning.js';
import { createDrive, advanceDrive } from '../player/powertrain.js';

// Per-cycle pulse strengths seen at one collector (including bank bleed),
// collector resonance, recorded harmonic per revolution, bite, texture level.
const banks = {
  four: [[1, 0.72, 0.92, 0.65], 335, 2, 0.62, 0.48],
  six: [[1, 0.44, 0.92, 0.54, 0.86, 0.38], 275, 1.5, 0.77, 0.41],
  cross: [[1, 0.26, 0.82, 0.9, 0.3, 0.94, 0.25, 0.22], 178, 1, 0.8, 0.32],
  flat8: [[1, 0.54, 0.87, 0.51, 0.94, 0.42, 0.91, 0.52], 398, 2, 1.25, 0.27],
  ten: [[1, 0.48, 0.9, 0.43, 1, 0.56, 0.92, 0.4, 0.86, 0.47], 420, 1.5, 1.12, 0.26],
  boxer: [[1, 0.81, 0.36, 0.96, 0.75, 0.3], 260, 1.5, 0.92, 0.34],
  rotor: [[1, 0.82, 1, 0.82], 490, 2, 1.42, 0.21],
  diesel: [[1, 0.58, 0.85, 0.48], 208, 2, 0.57, 0.49],
  heavy: [[1, 0.68, 0.81, 0.77, 0.95, 0.59], 152, 3, 0.5, 0.57],
};
// Pipe resonance, induction edge and order of the recorded layer.
// Different headers/runner lengths even within one cylinder family.
const headers = {
  z32: [0.87, 0.84, 1.5],
  gtr: [1.17, 1.19, 1],
  nsx: [1.38, 1.32, 1.5],
  sedan: [0.98, 0.76, 1.5],
  suv: [0.75, 0.73, 1],
  taxi: [0.8, 0.81, 2],
  apex: [1.36, 1.19, 2],
  pickup: [0.88, 0.78, 1],
  monarch: [1.04, 0.9, 1.5],
  f40: [0.83, 1.15, 1],
  f8: [1.2, 1.23, 2],
  gt3: [1.38, 1.27, 1.5],
  p930: [0.78, 0.92, 1],
  ridgeback: [0.87, 1, 2],
  van: [1.18, 0.72, 2],
};
const caches = new WeakMap();
function cache(ctx) {
  if (!caches.has(ctx)) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
      pcm = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.random() * 2 - 1;
    caches.set(ctx, { buf, waves: new Map() });
  }
  return caches.get(ctx);
}
function pressureWave(ctx, family, edge) {
  const key = family + edge,
    { waves } = cache(ctx);
  if (waves.has(key)) return waves.get(key);
  const [bank, , , bite] = banks[family],
    re = new Float32Array(81),
    im = new Float32Array(81);
  for (let n = 1; n < re.length; n++) {
    const order = n / bank.length;
    // Body of the firing pulse vs. shorter, bright induction transients.
    const a = edge
      ? Math.min(1, order * 0.64) * Math.exp(-order / (4.3 * bite))
      : Math.exp(-order / (1.74 * bite)) / (0.45 + order);
    for (let i = 0; i < bank.length; i++) {
      const theta = Math.PI * 2 * order * (i + ((i % 3) - 1) * (edge ? 0.041 : 0.018)) + 0.14 * n ** 1.32;
      const weight = a * (edge ? bank[i] ** 2 : bank[i]);
      re[n] += weight * Math.cos(theta);
      im[n] += weight * Math.sin(theta);
    }
  }
  const wave = ctx.createPeriodicWave(re, im);
  waves.set(key, wave);
  return wave;
}

// Exhaust: overall level, low collector gain, open-pipe upper orders, cutoff.
const pipes = [
  [1, 2, 0.22, 2450],
  [1.09, 5.5, 0.13, 1480],
  [1.17, 3.5, 0.39, 3700],
  [1.27, 3, 0.6, 5700],
  [1.04, 6, 0.17, 1640], // resonated: deep, restrained
  [1.22, 4, 0.54, 4380], // rally: midrange bite
  [1.25, 2, 0.67, 6200], // open: brightest upper orders
];
export function garageVoice(fx, drive, mode = 'driver') {
  const ctx = fx.ctx,
    { m, model, build: b } = drive;
  const preview = mode === 'shop',
    far = mode === 'traffic',
    bus = model === 'bus';
  const output = ctx.createGain(),
    colour = ctx.createBiquadFilter(),
    sources = [];
  const panner = preview ? null : ctx.createPanner();
  colour.type = 'lowpass';
  colour.Q.value = -0.5;
  colour.connect(output);
  output.gain.value = 0;
  if (panner) {
    panner.refDistance = far ? 5 : 9;
    output.connect(panner).connect(fx.out('vehicles'));
  } else output.connect(fx.out('vehicles'));
  const set = (p, value, tau = 0.024) => p.setTargetAtTime(value, ctx.currentTime, tau);
  function source(type, dest, freq = 0) {
    const gain = ctx.createGain(),
      noise = type === 'noise';
    const src = noise ? ctx.createBufferSource() : ctx.createOscillator();
    if (noise) {
      src.buffer = cache(ctx).buf;
      src.loop = true;
    } else {
      if (typeof type === 'string') src.type = type;
      else src.setPeriodicWave(type);
      src.frequency.value = freq;
    }
    gain.gain.value = 0;
    src.connect(gain).connect(dest);
    src.start(ctx.currentTime, noise ? Math.random() * 1.9 : 0);
    sources.push(src);
    return (hz, level) => {
      if (!noise) set(src.frequency, hz, 0.012);
      set(gain.gain, level, 0.016);
    };
  }

  const tune = stages(b);
  const { intake, engine: cams, gearbox: box } = tune;
  const [volume, bass, rasp, cutoff] = pipes[b.exhaust || 0];
  const boostKind = b.induction || m.turbo,
    belt = model !== 'z32' && (boostKind === 3 || boostKind === 6);
  const boostLevel = b.induction ? [0, 1.32, 1.6, 1.15, 1.22, 1.49, 1.42][b.induction] : 0.86;
  const [, resonance, baseOrder, bite, bed] = banks[m.family] || [];
  const [runner, snap, order] = headers[model] || [1, 1, baseOrder];
  const pitch = m.redline / 7000;
  const options = { kind: 'vehicles', ref: far ? 5 : 9, grain: far ? 0.2 : 0.135, response: 0.026 };
  const run = !m.ev && fx.grain(bus ? 'engine-bus' : 'engine-on', options);
  const coast = !m.ev && !far && !bus && fx.grain('engine-off', options);
  const idle = bus && fx.loop('bus-idle', options);
  let body, edge, whistle, air, breath, flutter, driveNoise;
  if (m.ev) {
    body = source('sine', colour);
    edge = source('sine', colour);
    driveNoise = source('triangle', colour);
  } else {
    const collector = ctx.createBiquadFilter();
    collector.type = 'peaking';
    collector.Q.value = 0.88;
    collector.frequency.value = resonance * runner * (0.53 + 0.47 * pitch);
    collector.gain.value = bass;
    collector.connect(colour);
    body = source(pressureWave(ctx, m.family, false), collector, m.idle / 120);
    if (!far) {
      const pipe = sources[0];
      edge = source(pressureWave(ctx, m.family, true), colour, m.idle / 120);
      // Narrow, random combustion jitter in cents, heavier at idle and on
      // overrun. Avoid static oscillator beating or a repeating idle loop.
      const rumble = ctx.createBiquadFilter();
      rumble.type = 'lowpass';
      rumble.frequency.value = 38;
      rumble.connect(pipe.detune);
      rumble.connect(sources[1].detune);
      flutter = source('noise', rumble);
      air = ctx.createBiquadFilter();
      air.type = 'bandpass';
      air.Q.value = 1.3;
      air.connect(colour);
      breath = source('noise', air);
      if (boostKind) whistle = source('sine', colour);
    }
    if (!far) fx.preload('gear-shift');
  }

  let changes = drive.changes,
    lastLoad = 0,
    boost = 0,
    vent = 0,
    burble = 0;
  let stopped = false,
    started = false,
    shot,
    catchAt = -1;
  function update(d, pos, dt, cabin = false) {
    if (stopped) return;
    const r = d.rpm / d.limit,
      load = d.load,
      shift = d.cut;
    const [distanceGain, wall] = preview ? [1, 22000] : fx.through('out');
    if (panner) {
      for (const axis of ['X', 'Y', 'Z']) {
        const param = panner['position' + axis],
          x = pos[axis.toLowerCase()];
        if (!started) param.value = x;
        else set(param, x, 0.024);
      }
    }
    started = true;
    const gain = far ? 0.38 : preview ? 0.86 : 1;
    set(output.gain, distanceGain * gain);
    if (m.ev) {
      const f = 72 + (model === 'cybertruck' ? 1010 : 810) * r;
      const drive = Math.min(1, r * 8) * (0.017 + 0.032 * load);
      set(colour.frequency, Math.min(wall, 4200));
      body(f, drive * (1 + 0.14 * tune.motor));
      edge(f * 2.01, drive * (0.19 + 0.09 * tune.inverter));
      driveNoise(f * 0.497, drive * (0.35 + 0.07 * tune.battery + 0.06 * tune.map));
      return;
    }
    if (changes !== d.changes) {
      changes = d.changes;
      // During the torque hole, not on top of the restored exhaust note.
      if (d.shift && (!far || d.pedal > 0.32)) {
        if (d.direction > 0) catchAt = ctx.currentTime + 0.69 * d.shift;
        shot = fx.play('gear-shift', {
          kind: 'vehicles',
          pos,
          ref: 8,
          gain: gain * (d.direction > 0 ? 0.48 + 0.047 * box : 0.245),
          rate: 0.91 + 0.1 * box + 0.09 * pitch,
          delay: 0.1 * d.shift,
        });
      }
    }
    const live = Math.min(1, Math.max(0, (d.rpm - m.idle) / (m.redline * 0.22)));
    const lift = lastLoad > 0.4 && load <= 0.4 && r > 0.32;
    if (lift) {
      if (boostKind && !belt) vent = boost * boostLevel;
      burble = r * (0.12 + 0.54 * rasp + 0.055 * cams);
    }
    lastLoad = load;
    boost += (load * r - boost) * (1 - Math.exp(-dt * (belt ? 15 : [4.5, 4.5, 2.25, 9, 6.2, 3.1, 6][boostKind])));
    vent *= Math.exp(-dt * 7);
    burble *= Math.exp(-dt * 5);
    const bark = burble * (0.58 + 0.42 * Math.sin(89 * ctx.currentTime + 3 * Math.sin(37 * ctx.currentTime)));
    const tone = (cabin ? 0.69 : 1) * cutoff * bite * (0.46 + 0.55 * load + 0.33 * r + 0.1 * intake);
    set(colour.frequency, Math.min(wall, tone + 450 + vent * 3400));
    const power = (0.32 + 0.17 * live + 0.51 * load) * (1 - 0.62 * shift);
    const cam = model === 'nsx' ? 0.72 + 0.49 / (1 + Math.exp(55 * (0.72 - r))) : 1;
    const grit = m.family === 'rotor' ? 0.17 : m.family === 'flat8' ? 0.095 : 0.035;
    const age = ctx.currentTime - catchAt;
    const catchPulse = age >= 0 && age < 0.12 ? Math.exp(-age * 23) : 0;
    const hz = d.rpm / 120;
    body(hz, volume * (0.233 + 0.019 * cams) * (power + 0.46 * bark + 0.39 * catchPulse));
    edge?.(
      hz,
      volume * ((rasp + grit + 0.07 * cams + 0.046 * intake) * (0.1 + 0.215 * r) * power * cam * snap + 0.23 * bark)
    );
    flutter?.(0, (340 + 200 * rasp + 95 * cams) * (1 - 0.65 * live) + bark * 700);
    if (air) {
      set(air.frequency, 520 + 1500 * r * runner + 175 * intake + vent * 2350);
      breath(
        0,
        (0.076 + 0.054 * intake + grit) * r * load * cam +
          (boostKind ? 0.045 * boost * boostLevel : 0) +
          0.42 * vent +
          0.12 * bark
      );
      whistle?.(
        belt ? 470 + r * 1600 : 540 + boost * (1420 + 360 * boostLevel),
        boost * boostLevel * (belt ? 0.03 : boostKind === 2 ? 0.022 : 0.015)
      );
    }
    // Track a useful sub-order of the firing frequency inside the measured
    // range of the sweep. The pressure waves carry the full top octave.
    const sampleHz = (d.rpm / 60) * order;
    const amp = gain * bed * volume * (1 - 0.71 * shift) * 1.16;
    run.set({
      pos,
      hz: Math.max(bus ? 29 : 49, sampleHz),
      gain: amp * (bus ? live : 0.43 + 0.57 * live) * (far || bus ? 0.57 + 0.43 * load : 0.08 + 0.92 * load),
      tone: tone + 650,
    });
    if (coast)
      coast.set({
        pos,
        hz: Math.max(29, sampleHz),
        gain: amp * (1 - load) * (0.56 + 0.18 * live),
        tone: 900 + tone * 0.58,
      });
    if (idle) idle.set({ pos, gain: gain * 0.55 * (1 - live) });
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    if (preview) shot?.stop();
    for (const h of [run, coast, idle]) if (h) h.stop(0.105);
    set(output.gain, 0);
    sources[0].onended = () => {
      output.disconnect();
      panner?.disconnect();
    };
    for (const src of sources) src.stop(ctx.currentTime + 0.14);
  }
  return { update, stop };
}

// A short loaded pull, not a separately pitched UI effect. The time spent
// in the shift is real; a longer final drive changes where it happens.
export function audition(fx, record) {
  if (fx?.ctx?.state !== 'running' || !record) return;
  const d = createDrive(record.model, record.build);
  const voice = garageVoice(fx, d, 'shop'),
    start = performance.now();
  const top = d.m.speeds[0],
    gas = { throttle: 1 },
    coast = { throttle: 0 };
  let last = 0,
    v = 0;
  const stop = () => {
    clearInterval(timer);
    voice.stop();
  };
  const timer = setInterval(() => {
    const t = (performance.now() - start) / 1000,
      dt = t - last;
    last = t;
    if (t > 5.15) return stop();
    const pulling = t > 0.35 && t < 4.18;
    if (pulling) v += dt * top * (d.m.ev ? 0.233 : d.gear === 1 ? 0.54 : 0.245) * d.demand;
    else v = Math.max(0, v - dt * top * 0.28);
    advanceDrive(d, v, pulling ? gas : coast, dt);
    voice.update(d, null, dt);
  }, 20);
  return stop;
}

// Short roller motor and pneumatic wrench cues. Use the same mix bus as
// the engine, and never wake a muted/suspended audio context.
export function workshopCue(fx, door = false) {
  const ctx = fx?.ctx;
  if (ctx?.state !== 'running') return;
  const dest = fx.out('vehicles'),
    start = ctx.currentTime;
  function pulse(t, duration, from, to, amp, type = 'triangle') {
    const src = ctx.createOscillator(),
      level = ctx.createGain(),
      a = start + t,
      end = a + duration;
    src.type = type;
    src.frequency.setValueAtTime(from, a);
    src.frequency.exponentialRampToValueAtTime(to, end);
    level.gain.setValueAtTime(0.0001, a);
    level.gain.linearRampToValueAtTime(amp, a + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(level).connect(dest);
    src.onended = () => {
      src.disconnect();
      level.disconnect();
    };
    src.start(a);
    src.stop(end + 0.01);
  }
  if (door) {
    pulse(0, 0.95, 116, 213, 0.058, 'sawtooth');
    for (let n = 0; n < 9; n++) pulse(0.02 + n * 0.089, 0.148, 243, 104, 0.031);
    pulse(0.821, 0.175, 158, 60, 0.065);
  } else {
    for (const t of [0, 0.28]) {
      pulse(t, 0.23, 1134, 315, 0.03, 'sawtooth');
      for (let n = 0; n < 4; n++) pulse(t + 0.03 + n * 0.043, 0.065, 790, 137, 0.071);
    }
    pulse(0.507, 0.22, 446, 392, 0.046);
  }
}
