// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Mouse chords need their own handling. Pointerdown fires only for the
// first button pressed; mousedown also fires for a left click during RMB.
export class DiveAim {
  constructor(hunt,win=window,doc=document){
    this.hunt=hunt;this.held=false;this.phase=0;this.close=false;
    const {cam,stage}=hunt.app;
    const world=e=>e.target===stage.renderer.domElement || cam.locked;
    const release=()=>{this.held=false;};
    win.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='mouse'||e.button!==2||!world(e)||!this.allowed())return;
      this.held=true;
      this.close=!hunt.canAim();
      if(this.close){
        if(cam.locked)e.stopPropagation();
        return;
      }
      // Freeze a distance, never the fish. This keeps a centred subject
      // on the dot through the shoulder move without auto-tracking it.
      const range=hunt.aim ? hunt.player.body.distanceTo(hunt.aim.hit) : 8;
      cam.sightRange=hunt.player.pose.sightRange=Math.max(1.6,range);
      // With a free cursor keep the existing right-drag orbit. Captured
      // mice already steer via movementX/Y; don't run both handlers.
      if(cam.locked)e.stopPropagation();
    },true);
    win.addEventListener('mousedown',e=>{
      if(e.button===0 && (e.buttons&2) && this.held && world(e) && this.allowed()){
        e.preventDefault();e.stopPropagation();hunt.action('fire');
      }
    },true);
    win.addEventListener('mouseup',e=>{if(e.button===2)release();},true);
    win.addEventListener('pointerup',e=>{if(e.pointerType==='mouse' && !(e.buttons&2))release();},true);
    win.addEventListener('pointercancel',release,true);
    win.addEventListener('blur',release);
    doc.addEventListener('visibilitychange',release);
    doc.addEventListener('pointerlockchange',()=>{if(!cam.locked)release();});
  }
  allowed(){
    const h=this.hunt,c=h.app.cam;
    return (h.canAim() || h.canZoom?.()) && !h.hud.hidden && !h.selector?.open && !h.blocked?.() &&
      c.enabled && !c.pinOn && !c.lookPaused?.() &&
      h.line.state==='idle' && h.time>=h.line.ready;
  }
  clear(){
    this.held=false;
    this.close=false;
    this.hunt.app.cam.handZoom=this.hunt.app.cam.sight=this.hunt.player.pose.sight=this.phase=0;
  }
  step(dt){
    const h=this.hunt;
    if(!this.held && !this.phase)return;
    if(this.close){
      if(!h.canZoom?.() || h.app.cam.pinOn){this.clear();return;}
      if(this.held && !this.allowed())this.held=false;
      this.phase=Math.max(0,Math.min(1,this.phase+dt*(this.held?5.8:-7.5)));
      const k=this.phase;
      h.app.cam.handZoom=k*k*(3-2*k);
      if(!k)this.close=false;
      return;
    }
    // Lower the sight before the hand carries it back to the tank.
    const stowing=!h.armed && h.player.pose.rack?.ready;
    if((!h.canAim() && !stowing) || h.app.cam.pinOn){this.clear();return;}
    if(this.held && !this.allowed())this.held=false;
    this.phase=Math.max(0,Math.min(1,this.phase+dt*(this.held?4.6:-6.6)));
    const k=this.phase;
    h.app.cam.sight=h.player.pose.sight=k*k*(3-2*k);
  }
}
