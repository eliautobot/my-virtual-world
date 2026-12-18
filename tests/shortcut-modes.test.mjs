// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeShortcut } from '../client/js/ui/shortcuts.js';

function setup(mode) {
  const log = [], state = {mode};
  const app = {hooks:{key:[]}, player:{boundKey:e=>e.code==='KeyP' && !!log.push('remap')}};
  const send = (key, extra={}) => {
    const e = {key,code:/^[1-4]$/.test(key)?'Digit'+key:'Key'+key.toUpperCase(),preventDefault(){this.defaultPrevented=true;},...extra};
    routeShortcut(e,app,state,x=>log.push('sim:'+x.key));
    return !!e.defaultPrevented;
  };
  return {app,state,log,send};
}
test('no idle, driving, diving, or boat key ever falls through to simulation',()=>{
  const {app,state,send,log}=setup('play');
  for(const hold of [null,'Boat','Flying']){
    state.hold=hold;
    for(const k of [...'1234plh?/v ftzg[]','PageUp','PageDown','Home','Escape'])send(k);
  }
  assert.deepEqual(log,['remap','remap','remap']);
  app.hooks.key.push(e=>['1','2','3','4','Escape'].includes(e.key) && !!log.push('local:'+e.key));
  assert.ok(send('2'));assert.ok(send('Escape'));assert.ok(send('Escape',{repeat:true}));
  assert.deepEqual(log.slice(3),['local:2','local:Escape']);
});
test('simulation retains mode keys and ignores player remaps, typing, modifiers, overlays and repeats',()=>{
  const {app,state,send,log}=setup('explore');
  for(const k of '1234p')send(k);
  for(const extra of [{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true},{target:{tagName:'INPUT'}},
    {target:{isContentEditable:true}},{defaultPrevented:true},{repeat:true}])send('4',extra);
  state.hold='game';send('2');state.hold=null;
  app.hooks.key.push(()=>true);assert.ok(send('3'));
  assert.deepEqual(log,['sim:1','sim:2','sim:3','sim:4','sim:p']);
});
