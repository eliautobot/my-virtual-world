// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One shared FFT wind-wave field. The local hydraulic window owns circulation,
// terrain/rock interaction and impacts; lake waves have finite fetch, no ocean swell.
import {GU} from './scene.js';
import {createOceanWaves} from './ocean-fft.js';
import {lakeWindSpectrum} from './inland-domain.js';
export class InlandWaves {
 constructor(renderer,quality='high'){
  this.waves=quality==='low'?null:createOceanWaves(renderer,{n:64,sizes:[72,18,4.5],lambda:.65});
  this.uniforms={uTime:GU.uTime,uWind:GU.uWind,uWaveH:{value:0},uRiverSediment:{value:.04},uWaveLength:{value:1},...(this.waves?.uniforms||{})};
 }
 update(weather={},time=GU.uTime.value){
  this.weather=weather;const first=this.last===undefined,dt=first?0:Math.max(0,Math.min(.1,time-this.last));this.last=time;
  const requested=weather.wind?.speed??3,wind=Number.isFinite(requested)?Math.max(0,requested):0,heading=weather.wind?.dir??0,dir=Number.isFinite(heading)?Math.atan2(Math.sin(heading),Math.cos(heading)):0;
  const fetch=this.focus?this.focus.r*2:500,S=lakeWindSpectrum({speed:wind,dir},fetch);
  // Low uses the same finite-fetch peak, not an unrelated 18 m swell. Its
  // coefficient is normalized to the four analytic bands' significant height.
  const H=S.windHs/1.78,L=2*Math.PI*9.81/(S.windWp*S.windWp),response=first?1:1-Math.exp(-dt/3);
  this.uniforms.uWaveH.value+=(H-this.uniforms.uWaveH.value)*response;
  this.uniforms.uWaveLength.value+=(L-this.uniforms.uWaveLength.value)*response;
  const sediment=.025+.15*Math.max(0,Math.min(1,weather.rain||0));this.uniforms.uRiverSediment.value+=(sediment-this.uniforms.uRiverSediment.value)*(1-Math.exp(-dt/4));
  if(!this.waves)return;const old=this.state;this.seaAge=(this.seaAge||0)+dt;
  const turn=old?Math.abs(Math.atan2(Math.sin(dir-old.dir),Math.cos(dir-old.dir))):0;
  const changed=!old||wind!==old.wind||turn>1e-6||fetch!==old.fetch;
  // Coalesce small changes instead of ignoring them forever. In particular a
  // light breeze must reach calm even when its entire change is below 0.5 m/s.
  const urgent=!old||(wind===0)!==(old.wind===0)||Math.abs(wind-old.wind)>.5||turn>.15||Math.abs(fetch-old.fetch)>Math.max(5,fetch*.1);
  if(changed&&(urgent||this.seaAge>=1)){this.waves.setSea(S,old?4:0);this.state={wind,dir,fetch};this.seaAge=0;}
  this.waves.update(time,dt);
 }
 dispose(){this.waves?.dispose();}
}
