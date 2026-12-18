// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// In the palm frame +Y reaches toward the fingertips, +Z cups the handle.
// Millimetres, index to little finger. The cut and the bend pivots share
// these measurements, including the staggered row of base knuckles.
import { mul, rotAbout } from '../../../shared/motion-math.js';

export const fingers=[
  {x:-31,base:20,mid:52,tip:74,end:95,r:10.4,fan:-.135},
  {x:-10,base:26,mid:62,tip:86,end:108,r:11,fan:-.028},
  {x:11,base:21,mid:53,tip:76,end:99,r:9.8,fan:.068},
  {x:30,base:12,mid:40,tip:59,end:77,r:8.4,fan:.184}
];

// These are slots in the 48-matrix suit, NOT the source avatar's joints.
// The shortened fin chains and the rigid chest leave room for all 28.
export const gloveJoints={
  L:[[18,19,21],[22,23,24],[25,26,27],[28,29,30],[20,31]],
  R:[[45,46,32],[33,34,35],[36,37,40],[5,10,11],[47,12]]
};

const X=[1,0,0], Z=[0,0,1];
export function bendGlove(side,grasp,fan,apply){
  const s=side==='L'?1:-1,joints=gloveJoints[side];
  // Distal joints follow the middle ones; the two outer fingers close
  // further around a handle while the index rests nearer the controls.
  for(let i=0;i<4;i++){
    const f=fingers[i], [a,b,c]=joints[i];
    const root=[s*f.x*.001,f.base*.001,-.012];
    const curl=grasp*(.91+.055*i);
    const cup=fan*(1-grasp);
    // The little and ring fingers relax first as the hand cups water.
    const settle=cup*[.012,0,.054,.112][i];
    let m=rotAbout(Z,-s*f.fan*cup,root);
    m=mul(m,rotAbout(X,.96*curl+.045*cup+settle,root));
    apply(a,m);
    m=mul(m,rotAbout(X,1.24*curl+.072*cup+.7*settle,[0,f.mid*.001,-.011]));
    apply(b,m);
    apply(c,mul(m,rotAbout(X,.69*curl,[0,f.tip*.001,-.007])));
  }
  const [a,b]=joints[4],root=[-s*.037,-.025,-.003];
  const m=mul(rotAbout(Z,s*(.12*fan*(1-grasp)-.47*grasp),root),
    rotAbout(X,.28*grasp,root));
  apply(a,m);
  apply(b,mul(m,rotAbout(Z,-s*.52*grasp,[-s*.061,.009,.014])));
}
