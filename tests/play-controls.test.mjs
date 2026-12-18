// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import { actionAt, applyBindings, assignBinding, bindings, DEFAULTS, holding, label,
  movementLabel, padInput, parseBindings, validInput } from '../client/js/player/bindings.js';
import { FootPad } from '../client/js/player/foot-input.js';
import { startServer, ownerSession, userSession } from './helpers/server.mjs';

afterEach(()=>applyBindings(''));
test('invalid settings never become shortcuts or markup; Escape and the primary mouse stay available',()=>{
  for (const raw of ['null','not JSON','{}','{"keys":{"jump":"<bad>","use":"Escape"},"pad":{"jump":8},"touch":{"jump":-1}}',
    '{"keys":{"jump":"KeyW"},"pad":{"use":0},"touch":{"chat":3}}']) {
    const b=parseBindings(raw);
    for (const [k,base] of Object.entries(DEFAULTS)) assert.deepEqual(b[k],base);
  }
  for (const code of ['Mouse0','Enter','Tab','ControlLeft','Escape','constructor','KeyAA','MetaLeft']) assert.equal(validInput('keys',code),false);
  assert.equal(validInput('keys','Mouse2'),true);
});
test('keyboard swaps update hints and held actions, preserve simultaneous keys, and leave swimming alone',()=>{
  const draft=parseBindings('');
  assert.equal(assignBinding(draft.keys,'jump','KeyW'),'forward');
  assignBinding(draft.keys,'sprint','Mouse2');
  assert.equal(label('jump'),'Space');
  applyBindings(JSON.stringify(draft));
  assert.equal(actionAt('KeyW'),'jump'); assert.equal(actionAt('ShiftRight'),undefined);
  assert.equal(movementLabel(),'Space A S D');
  assert.equal(label('sprint'),'Right click');
  const down=new Set(['Space','Mouse2']);
  assert.ok(holding(down,'forward') && holding(down,'sprint'));
  assert.ok(!holding(down,'forward',true) && !holding(down,'sprint',true));
  assert.ok(holding(new Set(['ShiftRight']),'sprint',true));
});
test('a reassigned arrow is no longer an implicit direction and touch collisions swap slots',()=>{
  const draft=parseBindings('');
  assert.ok(holding(new Set(['ArrowUp']),'forward'));
  assignBinding(draft.keys,'use','ArrowUp');
  assert.equal(assignBinding(draft.touch,'jump',0),'chat');
  applyBindings(JSON.stringify(draft));
  assert.ok(!holding(new Set(['ArrowUp']),'forward'));
  assert.equal(actionAt('ArrowUp'),'use');
  assert.deepEqual(bindings.touch,{chat:3,use:1,sprint:2,jump:0});
});
test('pad binds honor press vs hold, exchanged sticks and fixed menu buttons',()=>{
  const draft=parseBindings(''); draft.swapSticks=true;
  assignBinding(draft.pad,'sprint',5);assignBinding(draft.pad,'jump',6);
  applyBindings(JSON.stringify(draft));
  const pad=new FootPad(), source={getGamepads:()=>[{mapping:'standard',index:0,axes:[0,.8,1,0],
    buttons:Array.from({length:16},(_,i)=>({pressed:[5,6].includes(i)}))}]};
  const first=pad.read(source,bindings.swapSticks);
  assert.ok(first.x===1 && first.lookY>0);
  assert.equal(first.pressed,96);
  assert.ok(padInput(first).sprint && padInput(first).jump);
  const next=padInput(pad.read(source,true));
  assert.ok(next.sprint && !next.jump);
  assert.ok(!padInput(first,true).sprint && !padInput(first,true).jump);
  assert.equal(label('jump','pad'),'LT');
});
test('admin and member controls persist separately and cannot be written as global settings',async t=>{
  const s=await startServer({demo:true,population:60}); t.after(()=>s.stop());
  const owner=await ownerSession(s);
  const admin=await userSession(s,owner,{login:'padadmin',displayName:'Admin',role:'admin'});
  const member=await userSession(s,owner,{login:'paduser',displayName:'User',role:'member'});
  const path='play.controls', url='/api/account/settings';
  const read=async account=>(await account.get(url)).json.settings.find(e=>e.path===path).value;
  const write=async (account,value)=>(await account.post(url,{values:{[path]:value}})).status;
  const raw=JSON.stringify({...bindings,swapSticks:true});
  assert.equal(await write(admin,raw),200);assert.equal(await read(member),'');
  assert.equal(await write(member,JSON.stringify({...bindings,leftHand:true})),200);
  assert.equal(await read(admin),raw);assert.equal(await read(owner),'');
  assert.equal(await write(member,'x'.repeat(1601)),400);
  assert.equal(await write(member,null),200);assert.equal(await read(member),'');
  assert.equal((await owner.post('/api/settings',{values:{[path]:raw}})).status,400);
});
