// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { allItems } from '../shared/items.js';
import { LURES, RODS, REELS, HOOKS, LINES, LEADER, BOAT_UPGRADES } from '../shared/fishing-gear.js';
import { itemImage } from '../client/js/ui/item-art.js';
import { catalog, dockCards, quoteAll } from '../client/js/play/dock-catalog.js';

test('published items use local Fishdex cards, food sprites or baked 3D portraits', () => {
  for (const item of allItems()) {
    const pic = itemImage(item.id);
    assert.ok(pic.includes('aria-hidden'),item.id);
    if (item.id.startsWith('food:')) assert.match(pic,/fd-th/);
    else if (/^(fish|find):/.test(item.id)) {
      const path = pic.match(/src="([^"]+)"/)[1];
      assert.match(path,/^\/assets\/fish\/[^/]+\/[^/]+-card\.png$/);
      assert.ok(existsSync(new URL('../client'+path, import.meta.url)),path);
    } else assert.match(pic,/<img/,item.id);
  }
  for (const u of BOAT_UPGRADES) assert.match(itemImage('boat:'+u.id),/<img/);
  for (const bad of ['boat:engine:extra','part:__proto__','dive:../shark','fish:../../private','boat:constructor','lure:fake','food:<b>',null]) assert.equal(itemImage(bad),'');
});

test('every studio portrait is a real WebP shared by cards and miniature views', () => {
  const keys = [...allItems().map(i => i.id), ...BOAT_UPGRADES.map(u => 'boat:' + u.id)];
  for (const key of keys) {
    if (/^(fish|find|food):/.test(key) || ['gear:reefknife','gear:tideknife'].includes(key)) continue;
    const src = '/assets/item-studio/' + key.replace(':','-') + '.webp';
    for (const mini of [false,true]) {
      const html = itemImage(key, mini);
      assert.ok(html.includes('src="' + src + '"') && html.includes('loading="lazy"'), key);
      assert.equal(html.includes('item-art mini'), mini);
    }
    const file = readFileSync(new URL('../client' + src, import.meta.url));
    assert.equal(file.toString('ascii',0,4), 'RIFF', key);
    assert.equal(file.toString('ascii',8,12), 'WEBP', key);
    assert.equal(file.readUInt32LE(4) + 8, file.length, key);
  }
});

const data = { rods:RODS,reels:REELS,lines:LINES,hooks:HOOKS,leader:LEADER,lures:LURES,atStore:{name:'Dock'},vc:61200 };
test('dock purchase previews compare whole VC charges with available hundredths, retail locks and quantities', () => {
  const html = dockCards('tackle',data,null,'rod_graphite');
  assert.match(html,/After purchase <b>12 VC/);
  assert.match(html,/Buy · 600 VC/);
  assert.match(dockCards('tackle',{...data,vc:300},null,'rod_graphite'),/disabled>Buy · 600 VC/);
  assert.match(dockCards('tackle',{...data,atStore:null},null,'rod_graphite'),/disabled>Buy · 600 VC/);
  const a = {...data,rods:RODS.map(r=>({...r,locked:true}))};
  assert.doesNotMatch(dockCards('tackle',a,null,'rod_graphite'),/data-buy/);
  a.rods[2].have=true;
  assert.match(dockCards('tackle',a,null,'rod_graphite'),/data-use="rod_graphite"/);
  const bait=dockCards('bait',data,null,'shrimp');
  assert.match(bait,/Five packs · 25 VC/);
  assert.match(bait,/10 per pack/);
});
test('single-stack sale and sell-all skip oversized stacks without partial payment',()=>{
  const view={terms:{on:true,pct:100,left:1000},atStore:{},items:[{stack:42,item:'fish:mahi',price:1200,qty:1},{stack:43,item:'fish:mahi',price:900,qty:1}]};
  const list=catalog('sell',null,view);
  assert.deepEqual(quoteAll(list,1000),{paid:900,count:1});
  const html=dockCards('sell',null,view,'43');
  assert.match(html,/data-stack="43"/);
  assert.match(html,/Sell 1 of 2 · 9 VC/);
  assert.doesNotMatch(dockCards('sell',null,{...view,atStore:null},'43'),/data-stack=|data-sell=/);
});
