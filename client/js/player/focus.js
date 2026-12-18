// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { bus } from '../core/state.js';
import { label } from './bindings.js';
import { auth } from '../core/auth.js';
import { icon } from '../core/icons.js';
import { h, isTouch } from '../core/util.js';
import { seaInjury, applySeaHit } from '/shared/dive-injury.js';
import { createVitals, advanceVitals, canSprint, hurt, landingDamage, recoverHealth } from '/shared/vitals.js';
import { vehicleEnvelopeDistance, vehicleRig } from '/shared/vehicle-specs.js';

const marks = ['N','NE','E','SE','S','SW','W','NW'];
const key = text => '<kbd>'+text+'</kbd>';
function meter(name, glyph) {
  return '<span class="fc-meter '+name+'" role="meter" aria-label="'+name+'" aria-valuemin="0" aria-valuemax="100">'+
    icon(glyph)+'<span class="fc-track"><i></i></span><b></b></span>';
}
function updateMeter(node, value) {
  const n = Math.ceil(value);
  if (node.valueNow === n) return;
  node.valueNow = n;
  node.setAttribute('aria-valuenow', n);
  node.querySelector('i').style.width = n+'%';
  node.querySelector('b').textContent = n;
}
function guestImpact(app, p) {
  if (p.ctx !== -1 || !app.driving?.rigs) return 0;
  for (const r of app.driving.byId.values()) {
    const c = r.draw || r.latest;
    if (!c || !(Math.abs(c.v) >= 4) || Math.abs(p.y - c.y) > 1.55 || Math.abs(p.x-c.x)>12 || Math.abs(p.z-c.z)>12) continue;
    const rig = vehicleRig(app.driving.rigs, c);
    if (rig && vehicleEnvelopeDistance(p, c, rig) <= .34 &&
        ((p.x-c.x)*Math.cos(c.yaw)-(p.z-c.z)*Math.sin(c.yaw))*Math.sign(c.v) > rig.halfLength-.85)
      return Math.min(100, Math.round((Math.abs(c.v)-3)*5));
  }
  return 0;
}
export function init(app) {
  const p = app.player, body = document.body, ui = document.getElementById('ui');
  if (!p) return;
  const el = ui.appendChild(h('<div id="focus-hud" class="hidden">'+
    '<button class="fc-compass" type="button" title="Map (M)" aria-label="Open map"><span></span><i></i></button>'+
    '<div class="fc-actions"><button type="button" class="fc-bag fc-glass" aria-label="Inventory" title="Inventory">'+icon('bag')+'<kbd>I</kbd></button>'+
    '<button type="button" class="fc-more fc-glass" aria-label="Play menu" title="Play menu" aria-controls="playbar" aria-expanded="false">'+icon('menu')+'</button></div>'+
    '<div class="fc-bar fc-glass">'+meter('health','heart')+'<span class="fc-pace">'+icon('runner')+'</span>'+meter('stamina','bolt')+'</div>'+
    '<div class="fc-hint fc-glass"></div><div class="fc-alert" role="status"></div></div>'));
  const veil = ui.appendChild(h('<div id="focus-respawn" role="status" class="hidden"><b></b><strong>Respawning</strong><span>Returning to a safe spot · Inventory kept</span></div>'));
  const $ = s => el.querySelector('.fc-'+s);
  const hp = el.querySelector('.health'), st = el.querySelector('.stamina'), dial = $('compass span');
  const count = veil.querySelector('b');
  let v = createVitals(), expanded = false, visible = false, fall = {}, guestSpawn, contact = false, lastCheck = 0,
    prevTip = '', prevMove = '', lastMessage = 0, lastSector, prevDirection;
  // Use the actual Play actions so availability, permissions and game state stay in sync.
  const bar = document.getElementById('playbar'), more = $('more');
  const view=bar.insertBefore(h('<button type="button" class="btn small fc-extra" data-shortcut="B">'+
    icon('camera')+'<span class="pl">Switch camera</span></button>'),bar.querySelector('.leave'));
  view.onclick=()=>app.diveHunt?.action('view');
  for (const [name, glyph, text] of [['soundb','speaker','Sound'],['helpb','help','Help'],['setb','gear','Settings']]) {
    const source = document.querySelector('#topbar .'+name);
    if (!source) continue;
    const button = h('<button type="button" class="btn small fc-extra '+name+'">'+icon(glyph)+'<span class="pl">'+text+'</span></button>');
    button.onclick = () => source.click();
    bar.insertBefore(button, bar.querySelector('.leave'));
    if (name === 'soundb') {
      const update = () => {
        const muted = source.getAttribute('aria-pressed') === 'true';
        button.innerHTML = icon(muted?'speaker-off':'speaker')+'<span class="pl">'+(muted?'Unmute':'Mute')+'</span>';
      };
      bus.on('sound',update); update();
    }
  }
  function shell(on) {
    if (expanded === on) return;
    expanded = on;
    body.classList.toggle('focus-menu',on);
    more.setAttribute('aria-expanded',String(on));
    more.innerHTML = icon(on?'x':'menu');
    if (!on) return;
    p.releaseDriveInput?.();
    app.cam?.unlockMouse?.();
    app.taxi?.dismiss?.();
    bar.scrollTop = 0;
    for (const action of ['taxi','garage','order']) {
      const button = bar.querySelector('.'+action);
      if (button) button.dataset.shortcut = label(action);
    }
  }
  more.onclick = e => {
    shell(!expanded);
    if (!expanded && e.detail) more.blur();
  };
  bar.addEventListener('click', e => { if (expanded && e.target.closest('button')) shell(false); });
  const outside = e => {
    if (expanded && !bar.contains(e.target) && !more.contains(e.target)) shell(false);
  };
  window.addEventListener('pointerdown',outside,true);
  window.addEventListener('focusin',outside,true);
  window.addEventListener('keydown', e => {
    if (!visible || v.downMs || e.altKey || e.metaKey || e.ctrlKey) return;
    if (!expanded) {
      // Keep Space on a keyboard-focused HUD button from also making the player jump.
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('#focus-hud button, [data-focus-party]')) e.stopImmediatePropagation();
      return;
    }
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault(); shell(false); more.focus({preventScroll:true}); return;
    }
    if (['ArrowUp','ArrowDown','Tab','Home','End'].includes(e.key)) {
      e.preventDefault();
      const buttons = [more,...bar.querySelectorAll('button:enabled')].filter(b=>b.getClientRects().length);
      const i = Math.max(0,buttons.indexOf(document.activeElement));
      const delta = e.key==='ArrowUp' || e.shiftKey ? -1 : 1;
      const j = e.key==='Home'?1:e.key==='End'?buttons.length-1:(i+delta+buttons.length)%buttons.length;
      buttons[j]?.focus();
    } else if (!['Enter',' '].includes(e.key) || !(bar.contains(e.target) || more.contains(e.target))) e.preventDefault();
  },true);
  el.addEventListener('click', e => {
    if (e.detail && !expanded) e.target.closest('button')?.blur();
  });
  $('compass').onclick = () => app.worldmap?.open();
  $('bag').onclick = () => app.inventory?.open();
  function info(text, flash = false) {
    if (!visible && p.active && flash) app.toast?.(text, 'warn', 2000);
    $('alert').textContent = text; lastMessage = performance.now()+1650;
    el.classList.toggle('fc-hit',flash);
    if (flash && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate?.([{boxShadow:'inset 0 0 8vw #ff493d70'},{boxShadow:'inset 0 0 8vw transparent'}],{duration:460});
  }
  const online = () => !!(auth.account && app.remote?.me);
  function receive(m) {
    if (m.pid !== auth.account?.id || !m.vitals) return;
    const before = v.health;
    v = createVitals(m.vitals);
    if (m.t === 'pvitals' && v.health < before && !v.downMs) info((m.reason || 'Impact')+'  −'+(before-v.health),true);
  }
  bus.on('msg:you',receive); bus.on('msg:pvitals',receive);
  if (app.net.playerYou) receive(app.net.playerYou);
  bus.on('msg:pmoved',()=>{ fall = {}; contact = false; });
  bus.on('net', up => { if (!up) { contact = false; fall = {}; } });
  bus.on('mode', m => {
    shell(false); contact = false; fall = {};
    if (m !== 'play') { setVisible(false); veil.classList.add('hidden'); }
    else if (!auth.account) guestSpawn = {x:p.x,z:p.z,ctx:p.ctx,yaw:p.yaw};
  });
  function setVisible(on) {
    visible = on; body.classList.toggle('focus-play', on); el.classList.toggle('hidden',!on);
    if (!on) { body.classList.remove('focus-covered'); if (expanded) shell(false); }
    bus.emit('focus-layout');
  }
  function step(dt, {sprint, riding = false}) {
    const now = performance.now(), guest = !auth.account;
    // Predict only stamina when online. Only the server can restore health and move an account.
    const tired = v.exhausted;
    if (!guest && v.downMs) v.downMs = Math.max(1,v.downMs-dt*1000);
    else if (advanceVitals(v,dt,sprint)) {
      const point = guestSpawn || app.hq?.door;
      if (guest && point) { p.warp(point.x,point.z,point.ctx ?? -1,point.yaw); fall={}; }
      return;
    }
    if (v.downMs) return;
    if (guest) recoverHealth(v, dt);
    if (riding) { fall = {}; return; }
    if (!tired && v.exhausted) info('Out of stamina · Running');
    let amount = 0, reason = 'Hard landing';
    if (guest) amount = landingDamage(fall,p.y,p.ctx,!p.air,p.swim || !!p.tween || p.state !== 'walk');
    if (now >= lastCheck) {
      lastCheck=now+85;
      if (guest && !amount && !v.immuneMs) { amount=guestImpact(app,p); reason='Vehicle impact'; }
    }
    const hit = guest && hurt(v,amount);
    if (hit) info(reason+'  −'+hit,true);
  }
  // Position the band continuously, updating its eight headings only when the closest sector changes.
  function compass() {
    const degrees = -app.cam.yaw * 180 / Math.PI;
    const sector = Math.round(degrees/45);
    if (sector !== lastSector) {
      lastSector = sector;
      dial.innerHTML = Array.from({length:7},(_,i)=>'<b>'+marks[((sector+i-3)%8+8)%8]+'</b>').join('');
    }
    const d = Math.round((sector*45-degrees)*10)/10;
    if (prevDirection !== d) { prevDirection=d; dial.style.transform='translateX('+(-50+d/315*100)+'%)'; }
  }
  bus.on('controls', () => { prevTip = ''; });
  app.focus = {
    allowSprint:()=>canSprint(v), down:()=>v.downMs>0, step, get menu(){return expanded ? bar : null;},
    toggleMenu(){if (visible && !v.downMs) shell(!expanded);},
    // Receive confirmed animation contacts, never proximity to an idle animal.
    seaHit(kind){
      const strike=seaInjury(kind);
      if(!strike||!p.diving||v.downMs||v.immuneMs>0)return;
      if(online())contact=kind;
      else if(!auth.account){
        const loss=applySeaHit(v,kind,performance.now());
        if(loss!==null)info(loss?strike[1]+'  −'+loss:'Close call · 1 HP',true);
      }
    },
    get hasContact(){return !!contact;},
    takeContact(){const hit=contact;contact=false;return hit;}, get status(){return {...v};}
  };
  bus.on('frame',()=>{
    const on = p.active && !app.drive?.active && !app.flight?.active && !app.boating?.active &&
      p.state==='walk' && !app.arcade?.playing && !app.machinePlay?.active;
    if (on!==visible) setVisible(on);
    // Full-screen views cover the HUD, but must not bring the legacy toolbar back.
    const covered = !!(visible && (app.mapOpen || app.custOpen));
    body.classList.toggle('focus-covered',covered);
    if (covered && expanded) shell(false);
    const down = !!(p.active && v.downMs);
    veil.classList.toggle('hidden', !down);
    if (down) {
      if (expanded) shell(false);
      count.textContent=Math.ceil(v.downMs/1000);
      count.style.setProperty('--left', v.downMs/30+'%');
    }
    if (!visible || covered) return;
    compass(); updateMeter(hp,v.health); updateMeter(st,v.stamina);
    if (lastMessage && performance.now()>lastMessage) { $('alert').textContent=''; lastMessage=0; }
    const mode=p.inputMode || (isTouch()?'touch':'keys');
    if (prevTip !== mode) {
      prevTip=mode;
      const device = mode === 'pad' ? 'pad' : 'keys';
      $('compass').title = 'Map ('+label('map')+')';
      const radar = document.getElementById('radar');
      if (radar) radar.title = $('compass').title;
      $('bag kbd').textContent=label('bag',device);
      $('hint').innerHTML=key(label('sprint',device))+' Sprint';
      el.classList.toggle('fc-touch',mode==='touch');
    }
    $('bag').classList.toggle('hidden',!auth.account || !app.econ?.status()?.enabled);
    const pace=p.swim ? (p.diving?'diving':'swimming') : p.pace || 'idle', move=pace+v.exhausted;
    if (prevMove!==move) {
      prevMove=move; $('pace').innerHTML=icon(p.swim?pace:pace==='walk'?'walk':'runner');
      el.classList.toggle('fc-water',!!p.swim);
      view.classList.toggle('hidden',!p.swim);
      $('pace').setAttribute('aria-label',pace);
      $('pace').title=v.exhausted?'Recovering':pace;
      el.classList.toggle('fc-sprint',pace==='sprint'); el.classList.toggle('fc-tired',v.exhausted);
    }
    el.classList.toggle('fc-low',v.health<=25);
  });
}
