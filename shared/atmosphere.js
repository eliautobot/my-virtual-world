// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared climatic inputs for volumetric clouds and terrain-conditioned fog. No map positions or biome decisions:
// the renderer applies forest/moisture/slope and height masks locally. This is an approximation, not a fluid solver.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v, fallback) => Number.isFinite(v) ? v : fallback;
const unit = (v, fallback = 0) => clamp(finite(v, fallback), 0, 1);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
// Magnus saturation-vapour-pressure exponent; its common pressure coefficient cancels in the humidity ratio.
const vapour = temperature => 17.625 * temperature / (243.04 + temperature);

/**
 * Pure atmosphereState({ hour = 12, weather = {}, seaLevel = 0 } = {}).
 * weather: cloud/rain/fog/storm and optional humidity (relative fraction, not percent), temperature (C),
 * wind.speed (m/s). Wind direction is left to the renderer's advection, not scalar climate.
 * Non-finite/non-numeric values use defaults; weather fractions clamp to [0,1], wind to [0,60].
 * Finite hours wrap before trigonometry. seaLevel clamps to +/-1,000,000 m to preserve metre precision.
 *
 * Returns humidity/coverage/mist/windMix [0,1], temperature [-60,50] C, dewPoint [-90,temperature] C;
 * cloudBase = seaLevel + [240,4200] m, cloudTop = cloudBase + [260,2460] m, cloudDensity [0.001,0.012] /m;
 * mistDepth [15,70] m, mountainBase = seaLevel + [180,2600] m, mountainDepth [100,400] m,
 * mountainDensity [0,0.004] /m. Only the three absolute altitudes include the sanitized seaLevel.
 */
export function atmosphereState(options = {}) {
  const { hour = 12, weather = {}, seaLevel = 0 } = options ?? {};
  const w = weather ?? {};
  const h = ((finite(hour, 12) % 24) + 24) % 24;
  const sea = clamp(finite(seaLevel, 0), -1e6, 1e6);
  const cloud = unit(w.cloud, 0.12), rain = unit(w.rain), fog = unit(w.fog), storm = unit(w.storm);
  const wind = clamp(finite(w.wind?.speed, 3), 0, 60);
  const windMix = smooth(1, 12, wind);
  const coverage = unit(Math.max(cloud, 0.85 * rain, 0.95 * storm) + 0.08 * fog);

  // Smooth 24-hour cooling/heating: coolest before dawn, warmest in the afternoon. Clouds damp the daily swing.
  const warmth = 0.5 - 0.5 * Math.cos((h - 4) * TAU / 24);
  const sunlight = Math.max(0, Math.sin((h - 6) * TAU / 24));
  const morning = ((1 + Math.cos((h - 5) * TAU / 24)) * 0.5) ** 4;
  const temperature = clamp(finite(w.temperature,
    13 + 13 * warmth * (1 - 0.55 * cloud) + 2 * cloud - 2 * rain - 1.5 * storm), -60, 50);
  // Hold the background vapour supply roughly steady over the day: cooling raises relative humidity, heating dries
  // it. Wet weather adds vapour, and an existing fog spell mixes in near-saturated air even after sunrise.
  // Explicit humidity/temperature are current observations, not daily averages, and take precedence.
  const vapourTemperature = 11 + 2 * cloud + 3 * rain + 2 * storm;
  const backgroundHumidity = unit(Math.exp(vapour(vapourTemperature) - vapour(temperature)));
  const humidity = unit(w.humidity, backgroundHumidity + (1 - backgroundHumidity) * 0.9 * fog);
  // A 1% logarithm floor and -90 C dew-point floor keep even a zero-humidity input finite. Saturation has Td = T.
  const gamma = Math.log(Math.max(0.01, humidity)) + vapour(temperature);
  const dewPoint = clamp(243.04 * gamma / (17.625 - gamma), -90, temperature);
  const condensation = 125 * (temperature - dewPoint); // approximate lifting-condensation height, metres
  const humid = smooth(0.65, 0.96, humidity);

  const cloudBase = sea + clamp(650 + condensation * (1 - 0.25 * storm)
    + 240 * sunlight * (1 - coverage) - 330 * rain - 250 * storm, 240, 4200);
  const cloudTop = cloudBase + 260 + 440 * coverage + 560 * rain + 1200 * storm;
  const cloudDensity = clamp(0.001 + 0.0015 * coverage + 0.003 * rain + 0.0065 * storm, 0.001, 0.012);

  // Radiation mist favours calm, humid pre-dawn/morning air and burns off in sunshine. An actual fog spell can
  // persist into the day; strong mixing disperses this shallow layer even when the air remains humid.
  const radiation = morning * (1 - 0.5 * cloud) * (1 - 0.65 * rain)
    * (1 - 0.92 * sunlight * (1 - 0.7 * coverage));
  const mist = unit(humid * (radiation + 0.65 * fog) * (1 - windMix) ** 2);
  const mistDepth = 15 + 55 * mist;

  // A moist upslope parcel condenses below the free cloud layer. This belt follows dew-point depression, not a
  // fixed terrain/snow threshold: ordinary dawn conditions reach 400-1200 m hills; daytime lifting clears them.
  const mountainBase = sea + clamp(300 + 0.75 * condensation + 180 * sunlight * (1 - coverage)
    - 160 * rain - 120 * storm, 180, 2600);
  const mountainDepth = 100 + 300 * unit(0.5 * morning * humid + 0.3 * rain + 0.2 * fog + 0.35 * storm);
  const mountainDensity = clamp((0.00012 * coverage
    + 0.0017 * humid * (0.25 + 0.75 * morning) * (1 - 0.7 * sunlight * (1 - coverage))
    + 0.0009 * rain + 0.0011 * fog + 0.0013 * storm) * (1 - 0.25 * windMix), 0, 0.004);

  return { humidity, temperature, dewPoint, coverage, cloudBase, cloudTop, cloudDensity, mist, mistDepth,
    mountainBase, mountainDepth, mountainDensity, windMix };
}
