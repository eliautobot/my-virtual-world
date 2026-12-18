// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local loaners and measurements. Inventory is a separate, server-confirmed
// award. Old catch-and-release records are retained; they are not retroactive.
export const KITS = {
  free:{name:'Freedive',air:30,limit:22,boost:1,info:'No equipment · 22 m · 30 s'},
  scout:{name:'Reef explorer',lamp:true,air:100,limit:58,boost:1.37,info:'Fins, air tank, catch net & lamp · 58 m · 100 s'},
  deep:{name:'Abyss suit',lamp:true,air:210,limit:145,boost:1.78,info:'Pressure suit, twin tanks, power fins, net & lamp · 145 m · 210 s'}
};
const lampModes=['auto','off','on'];
export function diveLocker(world) {
  const key='mvw.diveKit.'+world;
  let kit='free',book={},landed={},lamp='auto',autoPower=0;
  try{
    const data=JSON.parse(localStorage.getItem(key)||'{}');
    if(Object.hasOwn(KITS,data.kit))kit=data.kit;
    if(lampModes.includes(data.lamp))lamp=data.lamp;
    if(data.landed && typeof data.landed==='object' && !Array.isArray(data.landed))landed=data.landed;
    if(data.book && typeof data.book==='object' && !Array.isArray(data.book))book=data.book;
  }catch{}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify({kit,book,landed,lamp}));}catch{}};
  return {
    get id(){return kit;},get gear(){return KITS[kit];},get book(){return book;},
    get landed(){return landed;},
    get lamp(){return lamp;},
    setLamp(mode){
      if(!KITS[kit].lamp || !lampModes.includes(mode))return false;
      if(mode!==lamp){lamp=mode;save();}
      return true;
    },
    toggleLamp(){
      // The first tap overrides what Auto is actually doing on this dive.
      const lit=lamp==='on' || (lamp==='auto' && autoPower>.05);
      return this.setLamp(lit?'off':'on');
    },
    lampPower(automatic){
      autoPower=automatic;
      if(!KITS[kit].lamp || lamp==='off')return 0;
      return lamp==='on'?1:automatic;
    },
    land(id,label,length,who=''){
      if(!/^[a-z0-9-]{1,34}$/.test(id)||!Number.isFinite(length)||length<=0||length>32)return;
      const key=who?who+'_'+id:id,old=landed[key];
      landed[key]={label,n:(Number(old?.n)||0)+1,best:Math.max(Number(old?.best)||0,Math.round(length*100)),who};
      save();
    },
    select(id,player){
      if(!Object.hasOwn(KITS,id)||player?.diving)return false;
      kit=id;save();return true;
    },
    record(id,metres){
      if(kit==='free'||!Number.isFinite(metres)||metres<=0)return;
      const old=book[id],cm=Math.round(metres*100);
      book[id]={n:(Number(old?.n)||0)+1,best:Math.max(Number(old?.best)||0,cm)};
      save();return cm;
    }
  };
}
