// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { DOCKS, dockContact, dockDecks, dockLadders, dockWalls, toWorldAt } from '../shared/dock-layout.js';
import { PlayerNav, PLAYER_RADIUS } from '../shared/playernav.js';
import { JUMP_PEAK, STEP } from '../shared/standable.js';
import { Players } from '../server/world/players.js';

function scene(kind) {
  const m = { id: 'harbour', kind, x: 1030, z: -377, rot: 1.23, wy: kind === 'marina' ? -2.4 : 37.1 };
  m.y = m.wy + 1.98;
  const world = { grid: { nx: 4, nz: 4, bw: 70, bd: 60, road: 15 }, terrain: { radius: 2000, center: { x: 0, z: 0 } },
    worldModules: [m], buildings: [], decorations: [] };
  const ground = { under: () => null, water: () => ({level:m.wy, kind: DOCKS[kind].water}) };
  const nav = new PlayerNav(world, { ground }), walls = dockWalls(m);
  const top = (x, z, y) => Math.max(...walls.map(w => dockContact(w, x, z, PLAYER_RADIUS, y)));
  return { world, m, nav, ground, top };
}

for (const kind of ['marina', 'lakedock']) {
  test(kind + ': guard rail follows both edges of the slope while the centre stays open', () => {
    const { m, nav, top } = scene(kind);
    for (const d of dockDecks(m).filter(d => d.kind === 'gang' || (kind === 'marina' && d.kind === 'pier' && d.y0 !== d.y1))) {
      const gang = d.kind === 'gang';
      for (const u of [.05, .33, .7, .95]) {
        const y = d.y0 + (d.y1 - d.y0) * u;
        for (const side of [-1, 0, 1]) {
          const {x, z} = toWorldAt(d, gang ? side * (d.hw - .05) : d.hw * (2 * u - 1),
            gang ? d.hd * (2 * u - 1) : side * (d.hd + .06));
          if (side) assert.ok(Math.abs(top(x, z, y) - y - (gang ? 1 : 1.05)) < 1e-7, [gang,u,side,y,top(x,z,y)].join(' '));
          else assert.equal(top(x, z, y), -Infinity);
          assert.equal(nav.ok(x, z, -1, 0, y), side === 0);
          assert.ok(top(x, z, y) < y + JUMP_PEAK + STEP);
          assert.ok(nav.ok(x, z, -1, JUMP_PEAK, y + JUMP_PEAK));
          assert.equal(top(x, z, m.wy - 1.5), -Infinity);
        }
      }
    }
  });

  test(kind + ': ladders and finger centres are open, but short props are solid until cleared', () => {
    const {m, nav, top} = scene(kind);
    for (const l of dockLadders(m)) {
      assert.equal(top(l.x, l.z, l.top), -Infinity);
      assert.ok(nav.ok(l.x, l.z, -1, 0, l.top));
    }
    const K = DOCKS[kind];
    for (const d of K.decks.filter(d => d.kind === 'finger')) {
      for (let s = d.s1; s >= d.s0 + .7; s -= .05) {
        const {x, z} = toWorldAt(m, s, (d.f0 + d.f1) / 2);
        assert.equal(top(x, z, d.y0 + m.wy), -Infinity);
        assert.ok(nav.ok(x, z, -1, 0, d.y0 + m.wy));
      }
    }
    for (const b of dockWalls(m).filter(b => !b.slope)) {
      assert.equal(top(b.x, b.z, b.y0), b.y1, b.label);
      assert.equal(nav.ok(b.x, b.z, -1, 0, b.y0), false, b.label);
      assert.equal(nav.ok(b.x, b.z, -1, JUMP_PEAK, b.y0 + JUMP_PEAK), b.y1 - b.y0 < JUMP_PEAK + STEP, b.label);
    }
  });

  test(kind + ': real player move packets respect the rail, including from below the deck', () => {
    const {m, world, ground, nav} = scene(kind);
    const d = dockDecks(m).find(d => d.kind === 'gang');
    const point = toWorldAt(d, d.hw - .05, 0), surface = (d.y0 + d.y1) / 2;
    const p = { ...point, ctx: -1, ver: 0, id: 1, flags: 0, movesAt: [], lastAt: 10 };
    const players = Object.assign(Object.create(Players.prototype), {
      world, nav, ground, byId: new Map([[p.id,p]]), now: () => 110, groundY: () => m.wy - 3.2,
      stats: {moves: 0}, correct: (_p, _ws, _now, why) => { players.reason = why; }
    });
    const move = y => {
      players.reason = null;
      players.move({pid: p.id}, {...point, y, yaw: 0, ctx: -1});
      return players.reason;
    };
    assert.equal(move(surface), 'blocked');
    assert.equal(move(surface + JUMP_PEAK), null);
    assert.equal(move(m.wy - 1.32), null);
    assert.equal(players.stats.moves, 2);
  });
}

import { dockEdges, exitEdge, planPull, pullFrame } from '../client/js/player/ledge-pull.js';
for (const kind of ['marina','lakedock']) {
  test(kind + ': pull-up packets stay legal; reconnect on the deck rather than under it',()=>{
    const {m,world,nav,ground,top}=scene(kind);
    const sea=kind==='marina';
    const edges=dockEdges(dockDecks(m),dockLadders(m));
    for (const [s,f,yaw] of [[sea?-30.5:-11.5,6,-Math.PI/2],[sea?-50:-16,sea?-6.56:-5.56,0]]) {
      const p={...toWorldAt(m,s,f),ctx:-1,ver:0,id:1,flags:0,movesAt:[],lastAt:0,
        y:m.wy-1.32,yaw:m.rot+yaw};
      let now=0;
      const players=Object.assign(Object.create(Players.prototype), {
        world,nav,ground,byId:new Map([[p.id,p]]),now:()=>now,groundY:()=>m.wy-4,
        stats:{moves:0},correct:(_p,_ws,_now,why)=>assert.fail(why),
        q:{get:{get:()=>p}}
      });
      const edge=exitEdge(edges,p,m.wy,(x,z,y)=>top(x,z,y)>y+STEP);
      const plan=planPull(p,edge,[1,1],m.wy);
      for(let i=0;i<=Math.ceil(plan.duration*10);i++){
        const {x,y,z,yaw}=pullFrame(plan,i/10);
        now+=100;
        players.move({pid:p.id},{x,y,z,yaw,ctx:-1});
        assert.ok(Math.abs(p.y-y)<.001,[i,p.y,y,edge.ladder].join(" "));
      }
      const saved=players.load({id:p.id,displayName:'Dock test'});
      assert.ok(Math.abs(saved.y-edge.ty)<.001);
      p.y=m.wy-1.32;
      assert.ok(players.load({id:p.id,displayName:'Swimmer'}).y<m.wy);
    }
  });
}
