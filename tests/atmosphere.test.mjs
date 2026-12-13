// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atmosphereState } from '../shared/atmosphere.js';
import { weatherAt } from '../shared/weather.js';

const fields = ['humidity', 'temperature', 'dewPoint', 'coverage', 'cloudBase', 'cloudTop', 'cloudDensity',
  'mist', 'mistDepth', 'mountainBase', 'mountainDepth', 'mountainDensity', 'windMix'];
const altitudes = ['cloudBase', 'cloudTop', 'mountainBase'];
const fair = { cloud: 0.12, rain: 0, fog: 0, storm: 0, wind: { speed: 1, dir: 0 } };
const wet = { cloud: 1, rain: 1, fog: 0.4, storm: 1, wind: { speed: 15, dir: 2 } };
const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} ~= ${b}`);
function bounded(state, sea = 0) {
  assert.deepEqual(Object.keys(state), fields);
  for (const [key, value] of Object.entries(state)) assert.ok(Number.isFinite(value), `${key} is finite: ${value}`);
  const within = (key, min, max) => assert.ok(state[key] >= min - 1e-9 && state[key] <= max + 1e-9,
    `${key}=${state[key]} within [${min},${max}]`);
  for (const key of ['humidity', 'coverage', 'mist', 'windMix']) within(key, 0, 1);
  within('temperature', -60, 50); within('dewPoint', -90, state.temperature);
  within('cloudBase', sea + 240, sea + 4200);
  within('cloudTop', state.cloudBase + 260, state.cloudBase + 2460);
  assert.ok(state.cloudTop > state.cloudBase);
  within('cloudDensity', 0.001, 0.012); within('mistDepth', 15, 70);
  within('mountainBase', sea + 180, sea + 2600);
  within('mountainDepth', 100, 400); within('mountainDensity', 0, 0.004);
}

test('shared atmosphere is deterministic, pure, and has a stable finite API', () => {
  const weather = Object.freeze({ ...fair, wind: Object.freeze({ ...fair.wind }) });
  const input = Object.freeze({ hour: 5.25, seaLevel: 12, weather });
  const a = atmosphereState(input), b = atmosphereState(input);
  assert.deepEqual(a, b); assert.notEqual(a, b);
  bounded(a, 12); bounded(atmosphereState());
  assert.deepEqual(atmosphereState(), atmosphereState({ hour: 12, weather: {}, seaLevel: 0 }));
  assert.deepEqual(atmosphereState(null), atmosphereState());
  a.mist = -5; assert.deepEqual(atmosphereState(input), b, 'no shared mutable output');
});

test('malformed and extreme inputs cannot produce NaN, infinity, or inverted layers', () => {
  const bad = [NaN, Infinity, -Infinity, undefined, null, '100', {}, [], Number.MAX_VALUE, -Number.MAX_VALUE];
  for (const value of bad) {
    bounded(atmosphereState({ hour: value }));
    const sea = Number.isFinite(value) ? Math.max(-1e6, Math.min(1e6, value)) : 0;
    bounded(atmosphereState({ seaLevel: value }), sea);
    bounded(atmosphereState({ weather: value }));
    bounded(atmosphereState({ weather: { wind: value } }));
    for (const key of ['cloud', 'rain', 'fog', 'storm', 'humidity', 'temperature']) {
      bounded(atmosphereState({ weather: { [key]: value } }));
    }
    bounded(atmosphereState({ weather: { wind: { speed: value, dir: value } } }));
    bounded(atmosphereState({ hour: value, seaLevel: value, weather: {
      cloud: value, rain: value, fog: value, storm: value, humidity: value, temperature: value,
      wind: { speed: value, dir: value },
    } }), sea);
  }
  const negative = atmosphereState({ hour: 5, weather: { ...fair, wind: { speed: -100 } } });
  assert.equal(negative.windMix, 0);
  assert.deepEqual(negative, atmosphereState({ hour: 5, weather: { ...fair, wind: { speed: 0 } } }));
  assert.equal(atmosphereState({ weather: { wind: { speed: Number.MAX_VALUE } } }).windMix, 1);
});

test('all actual weather kinds and mixed environmental inputs stay within documented bounds', () => {
  for (let hour = -48; hour <= 192; hour += 0.25) {
    bounded(atmosphereState({ hour, weather: weatherAt('atmosphere-test', hour) }));
  }
  for (const humidity of [0, 0.01, 0.4, 0.85, 1]) for (const temperature of [-60, -20, 0, 20, 50]) {
    for (const hour of [0, 5, 8, 12, 17, 23]) for (const weather of [fair, wet]) {
      bounded(atmosphereState({ hour, weather: { ...weather, humidity, temperature } }));
    }
  }
});

test('time wraps every 24 hours, including negative/huge hours, without a midnight jump', () => {
  for (const weather of [fair, wet, { ...fair, humidity: 0.93 }]) {
    for (const hour of [-1e12, -48.25, -0.125, 0, 5.5, 12, 23.875, 1e12]) {
      assert.deepEqual(atmosphereState({ hour, weather }), atmosphereState({ hour: hour + 24, weather }));
    }
    for (const hour of [Number.MAX_VALUE, -Number.MAX_VALUE]) {
      assert.deepEqual(atmosphereState({ hour, weather }), atmosphereState({ hour: ((hour % 24) + 24) % 24, weather }));
    }
    for (const hour of [0, 4, 5, 6, 12, 16, 18, 24]) {
      const before = atmosphereState({ hour: hour - 1e-6, weather });
      const after = atmosphereState({ hour: hour + 1e-6, weather });
      for (const key of fields) close(before[key], after[key], 0.001);
    }
  }
});

test('calm humid mornings form shallow mist and mountain fog; sunny noon lifts and thins them', () => {
  const dawn = atmosphereState({ hour: 5, weather: fair });
  const noon = atmosphereState({ hour: 12, weather: fair });
  assert.ok(dawn.mist > 0.6 && noon.mist < 0.01);
  assert.ok(dawn.humidity > noon.humidity && dawn.temperature < noon.temperature);
  assert.ok(dawn.mistDepth > noon.mistDepth);
  assert.ok(dawn.mountainBase >= 400 && dawn.mountainBase <= 1200, `dawn belt at ${dawn.mountainBase} m`);
  assert.ok(noon.mountainBase > 1200 && noon.mountainBase > dawn.mountainBase + 500);
  assert.ok(noon.mountainDensity < dawn.mountainDensity * 0.1);
  assert.ok(noon.mountainDepth < dawn.mountainDepth);
  const humid = { ...fair, humidity: 0.95 };
  for (const hour of [4, 5, 6, 7]) assert.ok(atmosphereState({ hour, weather: humid }).mist > 0.5);
  assert.ok(atmosphereState({ hour: 12, weather: humid }).mist < 0.01, 'sun burns off even a humid morning');
  assert.ok(atmosphereState({ hour: 5, weather: { ...fair, humidity: 0.2 } }).mist < 0.01, 'dry air cannot condense mist');
});

test('wind mixing continuously suppresses radiation mist without changing the moisture supply', () => {
  let previous = atmosphereState({ hour: 5, weather: { ...fair, humidity: 0.95, wind: { speed: 0 } } });
  for (let speed = 0.5; speed <= 30; speed += 0.5) {
    const current = atmosphereState({ hour: 5, weather: { ...fair, humidity: 0.95, wind: { speed, dir: 99 } } });
    assert.ok(current.windMix >= previous.windMix && current.mist <= previous.mist);
    assert.equal(current.humidity, previous.humidity);
    previous = current;
  }
  assert.equal(previous.mist, 0); assert.equal(previous.windMix, 1);
  assert.deepEqual(atmosphereState({ weather: { ...fair, wind: { speed: 1, dir: -7 } } }),
    atmosphereState({ weather: { ...fair, wind: { speed: 1, dir: 700 } } }), 'direction affects advection only');
});

test('storms lower cloud bases and increase thickness, extinction, coverage, and optical depth', () => {
  for (const hour of [0, 5, 8, 12, 17, 23]) {
    const clear = atmosphereState({ hour, weather: fair }), storm = atmosphereState({ hour, weather: wet });
    const thickness = state => state.cloudTop - state.cloudBase;
    assert.ok(storm.coverage > clear.coverage);
    assert.ok(storm.cloudBase < clear.cloudBase && storm.mountainBase < clear.mountainBase);
    assert.ok(thickness(storm) > 3 * thickness(clear));
    assert.ok(storm.cloudDensity > 4 * clear.cloudDensity);
    assert.ok(storm.cloudDensity * thickness(storm) > 10 * clear.cloudDensity * thickness(clear));
    assert.ok(storm.mountainDensity > clear.mountainDensity);
  }
  let previous = atmosphereState({ hour: 12, weather: fair });
  for (let step = 1; step <= 20; step++) {
    const k = step / 20, weather = { cloud: 0.12 + 0.88 * k, rain: k, fog: 0.4 * k, storm: k, wind: { speed: 1 + 14 * k } };
    const current = atmosphereState({ hour: 12, weather });
    assert.ok(current.cloudBase <= previous.cloudBase + 1e-9);
    assert.ok(current.cloudTop - current.cloudBase >= previous.cloudTop - previous.cloudBase - 1e-9);
    assert.ok(current.cloudDensity >= previous.cloudDensity);
    previous = current;
  }
});

test('relative humidity and Celsius overrides drive dew point and condensation height', () => {
  const half = atmosphereState({ weather: { ...fair, temperature: 20, humidity: 0.5 } });
  assert.equal(half.temperature, 20); assert.equal(half.humidity, 0.5); close(half.dewPoint, 9.26, 0.02);
  const saturated = atmosphereState({ weather: { ...fair, temperature: 20, humidity: 1 } });
  close(saturated.dewPoint, saturated.temperature);
  assert.ok(saturated.cloudBase < half.cloudBase && saturated.mountainBase < half.mountainBase);
  const cool = atmosphereState({ weather: { temperature: 10 } });
  const warm = atmosphereState({ weather: { temperature: 30 } });
  assert.ok(cool.humidity > warm.humidity);
  assert.ok(warm.cloudBase > cool.cloudBase && warm.mountainBase > cool.mountainBase);
  assert.equal(atmosphereState({ weather: { humidity: -5 } }).humidity, 0);
  assert.equal(atmosphereState({ weather: { humidity: 5 } }).humidity, 1);
  assert.equal(atmosphereState({ weather: { temperature: -100 } }).temperature, -60);
  assert.equal(atmosphereState({ weather: { temperature: 100 } }).temperature, 50);
});

test('an actual fog spell may persist at noon, without making fair noon perpetually misty', () => {
  const fog = atmosphereState({ hour: 12, weather: { cloud: 0.6, fog: 1, wind: { speed: 1.5 } } });
  const clear = atmosphereState({ hour: 12, weather: fair });
  assert.ok(fog.mist > clear.mist + 0.05 && fog.mountainDensity > clear.mountainDensity);
});

test('every absolute atmospheric altitude follows sea level; depths and climatic factors do not', () => {
  for (const hour of [0, 5, 12, 18]) for (const weather of [fair, wet]) {
    const origin = atmosphereState({ hour, weather });
    for (const seaLevel of [-900000, -500, -0.25, 120, 8500, 900000]) {
      const shifted = atmosphereState({ hour, weather, seaLevel });
      bounded(shifted, seaLevel);
      for (const key of fields) {
        if (altitudes.includes(key)) close(shifted[key] - origin[key], seaLevel);
        else assert.equal(shifted[key], origin[key], `${key} is sea-level independent`);
      }
    }
  }
});

test('climate uses only environmental inputs, never coordinates, region IDs, or a snow threshold', () => {
  const denied = () => { throw new Error('location must not affect scalar climate'); };
  const input = { hour: 5, weather: { ...fair } };
  for (const key of ['x', 'z', 'position', 'regionId', 'zoneId', 'snowLine']) {
    Object.defineProperty(input, key, { get: denied });
    Object.defineProperty(input.weather, key, { get: denied });
  }
  assert.deepEqual(atmosphereState(input), atmosphereState({ hour: 5, weather: fair }));
  const source = readFileSync(new URL('../shared/atmosphere.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*import\b/m, 'no map, renderer or terrain constants dependency');
  assert.doesNotMatch(source, /\b(?:SNOW_LINE|regionId|zoneId)\b|Math\.random|Date\.now/);
});
