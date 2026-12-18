// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DiveSelector } from '../client/js/player/dive-selector.js';

function picker() {
  const win=new EventTarget(),button={dataset:{},setAttribute(){}},panel={hidden:true,querySelectorAll:()=>[]};
  const cam={locked:true,unlockMouse(){this.locked=false;},lockMouse(){this.locked=true;}};
  const hunt={weapon:'fists',app:{cam,stage:{renderer:{domElement:win}},fishStore:{knives:['reefknife','tideknife'],spear:true}},
    aimControl:{held:false},blocked:()=>false,hud:{querySelector:key=>key==='.dh-tools'?panel:button},
    select(id){this.weapon=id;menu.toggle(false,true);}};
  const menu=new DiveSelector(hunt,win);
  const key=(code,type='keydown',props={})=>{
    const event=Object.assign(new Event(type,{cancelable:true}),{code,...props});
    win.dispatchEvent(event);return event.defaultPrevented;
  };
  menu.sync(false);
  return {hunt,cam,menu,key,button,panel};
}

test('Q is momentary; arrows do not move the swimmer or change equipment until Enter',()=>{
  const {hunt,cam,menu,key}=picker();
  assert.equal(menu.key({code:'KeyQ'}),true);assert.ok(menu.open && !cam.locked);
  assert.ok(key('ArrowUp'));assert.equal(menu.cursor,'tideglass');
  assert.ok(key('ArrowDown'));assert.ok(key('ArrowDown'));
  assert.equal(menu.cursor,'reefknife');assert.equal(hunt.weapon,'fists');
  assert.ok(key('Enter'));assert.equal(hunt.weapon,'reefknife');assert.ok(!menu.open && cam.locked);
  key('KeyQ','keyup');assert.ok(!menu.open);
  menu.key({code:'KeyQ'});key('ArrowUp');key('KeyQ','keyup');
  assert.equal(hunt.weapon,'reefknife');assert.ok(!menu.open && cam.locked);
});
test('touch sticks open until a choice, Escape or blur; numbers only address owned gear',()=>{
  const {hunt,menu,key,panel}=picker();
  menu.toggle();key('KeyQ','keyup');assert.ok(menu.open);
  key('ArrowDown');hunt.app.fishStore.knives=[];menu.sync(true);
  assert.equal(menu.cursor,'fists');assert.ok(!panel.innerHTML.includes('reefknife'));
  key('Digit3');assert.equal(hunt.weapon,'fists');assert.ok(menu.open);
  key('Digit2');assert.equal(hunt.weapon,'tideglass');assert.ok(!menu.open);
  menu.toggle();key('Escape');assert.ok(!menu.open);
  menu.toggle();key('','blur');assert.ok(!menu.open);
  assert.equal(key('ArrowDown'),false);
});
test('wheel switches immediately outside the picker and only previews inside; zoom chord passes through',()=>{
  const {hunt,menu,key}=picker();
  assert.ok(!key('','wheel',{deltaY:100,shiftKey:true}));
  assert.ok(key('','wheel',{deltaY:100}));assert.equal(hunt.weapon,'reefknife');
  const r=picker();r.menu.toggle();assert.ok(r.key('','wheel',{deltaY:-90}));
  assert.equal(r.menu.cursor,'tideglass');assert.equal(r.hunt.weapon,'fists');
  assert.equal(menu.open,false);
});

test('direct keyboard and numpad slots equip exactly once without opening the picker',()=>{
  const {menu,hunt}=picker();
  for(const [i,id] of ['fists','reefknife','tideknife','tideglass'].entries()){
    assert.ok(menu.key({code:'Digit'+(i+1)}));
    assert.equal(hunt.weapon,id);
    assert.ok(!menu.open);
  }
  assert.ok(menu.key({code:'Digit1',repeat:true}));
  assert.equal(hunt.weapon,'tideglass');
  assert.ok(menu.key({code:'Numpad2',key:'2'}));
  assert.equal(hunt.weapon,'reefknife');
  assert.equal(menu.key({code:'Numpad4',key:'ArrowLeft'}),false);
  hunt.app.fishStore.knives=[];
  assert.ok(menu.key({code:'Digit3'}));
  assert.equal(hunt.weapon,'reefknife');
  hunt.blocked=()=>true;
  assert.ok(menu.key({code:'Digit1'}));
  assert.equal(hunt.weapon,'reefknife');
});
