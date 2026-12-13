// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import {bus} from '../core/state.js';
import {SERVICES} from '../../../shared/robotaxi.js';
import {Vector3} from 'three';

const nameOf=model=>SERVICES.find(s=>s.n===model)?.name||'Taxi';
export function initTaxi(app) {
  let state=null, pickup=null, available=false, expires=0;
  const button=document.createElement('button'), panel=document.createElement('div');
  button.type='button';button.className='btn small taxi hidden';button.title='Autonomous taxis (Y)';button.setAttribute('aria-label','Autonomous taxis');
  button.innerHTML='🚗<span class="pl"> Taxi</span>';
  panel.id='taxi-panel';panel.className='panel hidden';
  panel.style.cssText='position:fixed;right:12px;width:min(310px,94vw);padding:14px;z-index:8;display:grid;gap:10px';
  panel.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between"><b>Where to?</b><button class="btn small" aria-label="Close">×</button></div>'+
    '<div class="dim">Meet your taxi at the gold marker. Choose a destination after boarding.</div>';
  const close=()=>panel.classList.add('hidden');
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!button.contains(e.target))close();});
  panel.querySelector('button').onclick=close;
  panel.addEventListener('pointerdown',e=>e.stopPropagation());
  const marker=document.createElement('div'), pos=new Vector3();
  marker.style.cssText='position:fixed;transform:translate(-50%,-100%);background:#172236ef;color:#ffda86;padding:6px 10px;border:1px solid #ffda86;border-radius:12px;z-index:3;font-size:13px;font-weight:700;pointer-events:none';
  marker.hidden=true;document.body.append(panel,marker);
  const hideMarker=()=>{marker.hidden=true;pickup=null;};
  function mount(){
    const bar=document.querySelector('#playbar');
    if(bar&&!button.parentElement)bar.insertBefore(button,bar.querySelector('.home'));
    button.classList.toggle('hidden',!available);
  }
  const ui=app.taxi={
    get available(){return available;},
    toggle(){app.cam?.unlockMouse?.();button.click();},
    dismiss(){if(panel.classList.contains('hidden'))return false;close();return true;},
    get state(){return state;}, get pickup(){return pickup;},
    get choosing(){return !!state?.host && state.phase==='choose';},
    get label(){
      if(!state)return '';
      return ({choose:ui.choosing?'Choose destination':'Waiting for route',departing:'Doors closing',
        moving:state.remaining+' m to go',arrived:'You have arrived',stopped:'Route blocked'})[state.phase];
    },
    async go(d){
      if(!ui.choosing)return;
      try{
        await app.driving.command('destination',state.id,{x:d.x,z:d.z});
        app.worldmap.close();
      }catch(e){app.toast(e.message,'warn');}
    }
  };
  function choose(){
    app.cam?.unlockMouse?.();app.worldmap?.open();app.toast('Pick a place, then select “Ride here”');
  }
  button.onclick=()=>{
    if(state){if(ui.choosing)choose();else app.toast(ui.label);return;}
    if(app.driving.id){app.toast('Leave your vehicle to call a taxi');return;}
    panel.style.top=(button.getBoundingClientRect().bottom+14)+'px';
    panel.classList.toggle('hidden');
  };
  for(const model of SERVICES) {
    const option=document.createElement('button');
    option.className='btn';option.dataset.taxi=model.n;
    option.style.cssText='display:flex;justify-content:space-between;padding:12px 14px';
    option.innerHTML='<b>'+model.name+'</b><span>'+model.seats+' passengers</span>';
    option.onclick=async()=>{
      close();
      try{
        const m=await app.driving.command('hail',0,{model:model.n});
        pickup=m;expires=performance.now()+120000;
        app.toast(nameOf(m.model)+' waiting at the gold marker · E to board');
      }catch(e){app.toast(e.message,'warn');}
    };
    panel.appendChild(option);
  }
  bus.on('msg:taxi_available',()=>{available=true;mount();});
  bus.on('msg:taxi_state',m=>{
    const prev=state, wasChoosing=ui.choosing;
    state=m;hideMarker();close();
    button.querySelector('.pl').textContent=ui.choosing?' Pick stop':m.phase==='moving'?' '+m.remaining+' m':' Taxi';
    if(ui.choosing && !wasChoosing)choose();
    else if(prev?.phase!==m.phase)app.toast(nameOf(m.model)+' · '+ui.label);
  });
  bus.on('msg:drive_state',m=>{
    if(!m.id || m.id!==state?.id){if(ui.choosing)app.worldmap?.close();state=null;button.querySelector('.pl').textContent=' Taxi';}
    if(m.id){hideMarker();close();}
  });
  bus.on('net',up=>{if(!up){available=false;state=null;button.querySelector('.pl').textContent=' Taxi';hideMarker();close();mount();}});
  bus.on('mode',()=>{close();mount();});
  (app.mapMarks ||= []).push((ctx,X,Z)=>{
    if(!pickup)return;
    ctx.save();ctx.fillStyle='#ffcf68';ctx.strokeStyle='#131b27';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(X(pickup.x),Z(pickup.z),7,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
  });
  bus.on('preframe',()=>{
    if(available&&!button.parentElement)mount();
    if(!pickup)return;
    const p=app.player, car=app.driving.byId.get(pickup.id)?.latest;
    if(performance.now()>expires || (car && Math.abs(car.v)>.2)){hideMarker();return;}
    if(!p?.active || app.mapOpen){marker.hidden=true;return;}
    const d=Math.round(Math.hypot(p.x-pickup.x,p.z-pickup.z));
    pos.set(pickup.x,(car?.y||0)+(pickup.model==='robovan'?2.85:1.9),pickup.z).project(app.stage.camera);
    const behind=pos.z>1;
    const x=behind?(pos.x<0?1:-1):pos.x;
    marker.hidden=false;marker.style.left=Math.min(innerWidth-90,Math.max(90,(1+x)*innerWidth/2))+'px';
    marker.style.top=behind?'72%':Math.max(140,Math.min(innerHeight-120,(1-pos.y)*innerHeight/2))+'px';
    marker.textContent=(x<-.9?'◀ ':'')+nameOf(pickup.model)+' · '+d+' m'+(x>.9?' ▶':'');
  });
  mount();
}
