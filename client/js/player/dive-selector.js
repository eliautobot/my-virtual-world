// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { icon } from '../core/icons.js';
import { cycle, loadout } from './dive-close.js';

const weapons={fists:'Hands',reefknife:'Reef',tideknife:'Trench',tideglass:'Tideglass'};

// A held key is momentary; a tap on the active weapon opens a persistent
// picker for touch and mouse. Highlighting is not equipping.
export class DiveSelector {
  constructor(hunt,win=window) {
    this.hunt=hunt;
    this.button=hunt.hud.querySelector('[data-dh="gear"]');
    this.panel=hunt.hud.querySelector('.dh-tools');
    this.open=false;
    const app=hunt.app;
    // Capture before the movement key set. Browsing the list must not
    // move the player or unlock an interaction underneath it.
    win.addEventListener('keydown',e=>{
      if(!this.open || e.defaultPrevented || e.isComposing || e.target?.closest?.('input,textarea,select,[contenteditable]') || e.altKey || e.metaKey || e.ctrlKey)return;
      if(hunt.blocked()){this.toggle(false);return;}
      if(!this.key(e))return;
      e.preventDefault();e.stopImmediatePropagation();
    },true);
    win.addEventListener('keyup',e=>{
      if(e.code==='KeyQ' && this.held)this.toggle(false,true);
    },true);
    win.addEventListener('pointerdown',e=>{
      if(!this.open || hunt.hud.contains(e.target))return;
      this.toggle(false);
      if(e.target===app.stage.renderer.domElement)e.stopPropagation();
    },true);
    win.addEventListener('blur',()=>this.toggle(false));
    let sum=0,last=0,until=0;
    win.addEventListener('wheel',e=>{
      if (!e.deltaY || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || hunt.blocked() ||
          (e.target!==app.stage.renderer.domElement && !app.cam.locked && !hunt.hud.contains(e.target))) return;
      const slots=loadout(app.fishStore);
      if (slots.length<2) return; // nothing to cycle: preserve normal camera zoom
      e.preventDefault();e.stopPropagation();
      const now=performance.now();
      if (now<until) return;
      if (now-last>160 || sum*e.deltaY<0) sum=0;
      last=now;sum+=e.deltaY*(e.deltaMode?32:1);
      if (Math.abs(sum)<30) return;
      if(this.open)this.highlight(cycle(slots,this.cursor,sum));
      else hunt.select(cycle(slots,hunt.weapon,sum));
      until=now+95;sum=0;
    },{capture:true,passive:false});
  }
  toggle(on=!this.open,restore=false) {
    if(this.open===on)return;
    const cam=this.hunt.app.cam;
    this.open=on;
    this.panel.hidden=!on;
    this.button.setAttribute('aria-expanded',String(on));
    if(on){
      this.locked=cam.locked;
      this.hunt.aimControl.held=false;
      cam.unlockMouse();
      this.highlight(this.hunt.weapon);
    }else{
      this.held=false;
      if(restore && this.locked && !this.hunt.blocked())cam.lockMouse();
      this.locked=false;
    }
  }
  highlight(id) {
    this.cursor=id;
    for(const row of this.panel.querySelectorAll('[data-dh]')){
      const active=row.dataset.dh===id;
      row.classList.toggle('pointed',active);
      if(active)row.focus({preventScroll:true});
    }
  }
  key(e) {
    if(e.code==='KeyQ'){
      if(!e.repeat && !this.hunt.blocked()){
        this.toggle(true);this.held=true;
      }
      return true;
    }
    // Direct slots use the same ordered, owned loadout as the visible list.
    // Ignore numpad navigation (Num Lock off) and consume empty slots.
    const slot=/^Digit[1-4]$/.test(e.code) || (/^Numpad[1-4]$/.test(e.code) && /^[1-4]$/.test(e.key));
    if(slot){
      if(!e.repeat && !this.hunt.blocked()){
        const id=loadout(this.hunt.app.fishStore)[Number(e.code.slice(-1))-1];
        if(id)this.hunt.select(id);
      }
      return true;
    }
    if(!this.open)return false;
    if(e.code==='Escape'){this.toggle(false,true);return true;}
    const slots=loadout(this.hunt.app.fishStore);
    if(e.code==='ArrowUp'||e.code==='ArrowDown'){
      this.highlight(cycle(slots,this.cursor,e.code==='ArrowDown'?1:-1));
      return true;
    }
    const enter=e.code==='Enter'||e.code==='NumpadEnter'||e.code==='Space';
    if(!enter)return false;
    if(this.cursor && !e.repeat && slots.includes(this.cursor))this.hunt.select(this.cursor);
    return true;
  }
  sync(touch) {
    const {weapon,app}=this.hunt, slots=loadout(app.fishStore);
    const key=weapon+' '+slots.join(' ')+touch;
    if(this.prev===key)return;
    this.prev=key;
    this.button.innerHTML=icon(weapon)+'<span>'+weapons[weapon]+'</span>'+(touch?'':'<kbd>Q</kbd>');
    this.button.dataset.weapon=weapon;
    this.button.title=touch?'Weapons':'Weapons · 1–4 by slot, hold Q or scroll to change · Left click to attack · Right click to aim';
    this.button.setAttribute('aria-label','Weapons: '+weapons[weapon]);
    const rows=slots.map((id,i)=>
      '<button type="button" tabindex="-1" aria-pressed="'+(id===weapon)+'" data-dh="'+id+'">'+icon(id)+
      weapons[id]+(touch?'':'<kbd>'+(i+1)+'</kbd>')+'</button>'
    );
    this.panel.innerHTML='<strong>Weapons</strong>'+rows.join('');
    if(this.open)this.highlight(slots.includes(this.cursor)?this.cursor:weapon);
  }
}
