// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The room is built in the store's local frame only while its floor is in focus. The signs share
// one atlas/draw, the stock uses the furniture instancer and the fish share the game's models.
import * as THREE from 'three';
import { bRot } from '/shared/geom.js';
import { WALL_T } from '/shared/constants.js';
import { LURES } from '/shared/fishing-gear.js';
import { speciesOf } from '/shared/fish-species.js';
import { QB } from './qb.js';
import { FIXTURE_SIGNS } from './tackle-fixtures.js';
import { catchModel, fishAsset } from './fish-models.js';
import { SURFACE } from './surface-codes.js';

const navy='#162e3c', teal='#116064', gold='#d6a052', cream='#ffe8be', red='#cd4328', oak='#9d5c38', dark='#55301f';
const lakeFish=['goldenbass','pike','laketrout','perch','walleye','sturgeon'];
const seaFish=['bluemarlin','mahi','yellowfin','redsnapper','redfish','wahoo','swordfish','amberjack','snook','seatrout'];
const labels={
  rod:'FISHING RODS', reel:'REELS', line:'LINE & LEADERS', hook:'HOOKS', bait:'BAIT & LURES',
  lure:'ARTIFICIAL LURES', dive:'DIVE GEAR', boat:'BOAT UPGRADES', sell:'FISH MARKET',
  fridge:'LIVE BAIT', market:'WEIGH IN', cold:'BAIT SHOP',
  sea:'SALTWATER   /   TROPHY ROOM', lake:'FRESHWATER   /   TROPHY ROOM',
};
for (const id of [...lakeFish,...seaFish]) labels[id]=speciesOf(id).name.toUpperCase();

let print;
function printShop() {
  if (print) return print;
  const canvas=document.createElement('canvas'), W=canvas.width=2048, H=canvas.height=1024;
  const c=canvas.getContext('2d'), map=new THREE.CanvasTexture(canvas), cells=new Map();
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  function cell(key,x,y,w,h) {
    cells.set(key,[(x+2)/W,1-(y+h-2)/H,(x+w-2)/W,1-(y+2)/H]);
  }
  c.textAlign='center'; c.textBaseline='middle';
  Object.entries(labels).forEach(([k,str],i)=>{
    const x=i%4*512, y=Math.floor(i/4)*48;
    cell(k,x,y,512,48);
    const trophy=!!speciesOf(k);
    c.fillStyle=trophy?'#b88041':k==='market'||k==='cold'?red:navy;
    c.fillRect(x,y,512,48);
    c.fillStyle=trophy?'#f2d495':'#eab974';
    for (const s of [-1,1]) {
      c.fillRect(x+256+s*223-13,y+22,26,4);
      c.beginPath();c.arc(x+256+s*199,y+24,4,0,Math.PI*2);c.fill();
    }
    c.font='900 35px sans-serif';
    c.fillStyle=trophy?'#301c15':'#ffefd2';
    c.fillText(str,x+256,y+25,365);
  });
  // Price cards carry the same local item portraits, names, pack sizes and VC as the buy panel.
  const cols=Math.ceil(LURES.length/2), w=Math.floor(W/cols);
  LURES.forEach((l,i)=>{
    const x=i%cols*w,y=512+Math.floor(i/cols)*256;
    cell('item:'+l.id,x,y,w,256);
    c.fillStyle='#f3e4c3'; c.fillRect(x,y,w,256);
    c.fillStyle=l.bait?teal:'#a43c26';c.fillRect(x,y,w,48);
    c.fillStyle='#fff5d7';c.font='bold 26px sans-serif';c.fillText(l.name.toUpperCase(),x+w/2,y+26,w-22);
    c.fillStyle=navy;c.fillRect(x,y+202,w,54);
    c.font='bold 25px sans-serif';c.fillStyle='#96e1c8';c.fillText('× '+l.pack,x+w*.22,y+229);
    c.fillStyle='#ffce75';c.font='900 30px sans-serif';c.fillText(l.price+' VC',x+w*.68,y+229);
    const im=new Image();
    im.onload=()=>{
      const sc=Math.min((w-18)/im.width,148/im.height);
      c.drawImage(im,x+(w-im.width*sc)/2,y+125-im.height*sc/2,im.width*sc,im.height*sc);
      map.needsUpdate=true;
    };
    im.src='/assets/item-studio/lure-'+l.id+'.webp';
  });
  // A collection of little screen-printed fishing posters for the otherwise bare aisle ends.
  const tips=[['CAST','FARTHER'],['TIGHT','LINES'],['HOOK','& LAND'],['DIVE','DEEP'],['FISH','LOCAL']];
  tips.forEach(([title,tag],i)=>{
    const x=512+304*i,y=384;
    cell('ad'+i,x,y,300,128);
    c.save(); c.translate(x+150,y+64); c.rotate(-Math.PI/2);
    c.fillStyle=cream;c.fillRect(-64,-150,128,300);
    c.fillStyle=[teal,navy,red,'#166b91','#287063'][i];c.fillRect(-59,-145,118,290);
    c.fillStyle=cream; c.font='bold 13px serif';c.fillText('★   MVW   ★',0,-122);
    c.font='900 35px sans-serif'; c.fillText(title,0,-87,109);
    c.fillStyle=gold; c.beginPath(); c.arc(0,-7,49,0,Math.PI*2); c.fill();
    c.fillStyle=navy;
    for(let j=0;j<4;j++)c.fillRect(-59,11+j*9,118,5);
    c.rotate(-.48);
    c.fillStyle=cream;
    c.beginPath(); c.moveTo(-34,-4);c.quadraticCurveTo(3,-38,53,0); c.quadraticCurveTo(8,26,-34,5);
    c.lineTo(-55,22); c.lineTo(-49,-1); c.lineTo(-55,-21); c.fill();
    c.fillStyle=navy; c.beginPath(); c.arc(32,-5,3,0,7); c.fill();
    c.rotate(.48);c.fillStyle=cream;c.font='900 27px serif'; c.fillText(tag,0,79,106);
    c.fillStyle=gold;c.fillRect(-40,101,80,3);
    c.font='bold 12px sans-serif';c.fillText('OUTFITTERS',0,121);
    c.restore();
  });
  return print={cells, mat:new THREE.MeshBasicMaterial({map,toneMapped:false})};
}

const skins=new Map();
function mount(root,id,x,y,z,yaw,length) {
  const model=catchModel({species:id},false);
  model.position.set(x,y,z);
  model.rotation.y=yaw+Math.PI/2;
  model.scale.set(length*.50,length,length);
  root.add(model);
  fishAsset(id).then(a=>{
    if (!a || !root.parent) return;
    // Static bind pose; neither the texture nor the geometry belongs to the room.
    if (!skins.has(id)) skins.set(id,new THREE.MeshStandardMaterial({
      map:a.color,roughness:.42,emissiveMap:a.color,emissive:0xffffff,emissiveIntensity:.48,
    }));
    model.material=skins.get(id);
    model.geometry=a.lods[0];
    model.rotation.y=yaw;
    const size=Math.min(length,1.19/a.man.height);
    model.scale.set(size,size,size*.50);
  });
}

function compass(f,cx,cz,r) {
  f.push(cx,0,cz);
  f.col(navy).boxC(0,.013,0,r*1.19,.006,r*1.34);
  for (const s of [-1,1]) {
    f.col(gold).boxC(s*r*1.1,.020,0,.017,.001,r*1.25);
    f.boxC(0,.020,s*r*1.25,r*1.1,.001,.017);
  }
  f.col(cream).cyl(0,0,r,.020,.022,48);
  f.col(teal).cyl(0,0,r*.957,.022,.024,48);
  f.col(navy).cyl(0,0,r*.84,.024,.026,48);
  for (let i=0;i<32;i++) {
    f.push(0,0,0,i*Math.PI/16);
    f.col(gold).boxC(0,.027,r*.90,.008,.001,i%4?.025:.056);
    if (i%4===0) for (const s of [-1,1]) {
      f.col(s===1?cream:i===16?red:gold);
      const pts=[[0,0],[s*r*.135,r*.29],[0,r*(i%8?.60:.90)]];
      f.quad([...pts,pts[0]].map(([x,z])=>[x,.029,z]),[0,1,0]);
    }
    f.pop();
  }
  f.col(gold).cyl(0,0,.067,.03,.031);
  f.pop();
}

function pendant(f,x,z) {
  f.col(navy).cyl(x,z,.023,2.89,3.21,6);
  f.col(gold,0,SURFACE.satin).cyl(x,z,.085,2.84,2.96,10);
  f.col(teal,0,SURFACE.enamel).lathe(x,z,[[.30,2.67],[.29,2.72],[.15,2.81],[.115,2.89],[0,2.89]],16);
  f.col(gold).cyl(x,z,.304,2.648,2.675,16);
  f.col('#ffd792',0,1).sph(x,2.649,z,.274,.06,.274,12,4);
}

function floatLine(f,x,z) {
  for (let i=0;i<3;i++) {
    const u=x+(i-1)*.16,y=1.05+[.43,0,.25][i];
    f.col('#d6ae79').cyl(u,z,.012,y+.19,2.9,5);
    f.col([red,cream,teal][i]).lathe(u,z,[[.02,y-.24],[.074,y-.12],[.074,y+.1],[.033,y+.2],[0,y+.2]],8);
    f.col(i===1?red:cream).cyl(u,z,.076,y+.01,y+.082,8);
    f.col(navy).cyl(u,z,.03,y+.2,y+.23,8);
  }
}

export function dressOutfitter(group,f,B,y0,mode,displays,lake) {
  const root=new THREE.Group(), q=new QB({uv:2}), {cells,mat}=printShop();
  root.position.set(B.x,y0,B.z); root.rotation.y=bRot(B);
  root.name='Dock outfitter'; group.add(root);
  const full=mode==='up'||mode==='fp', hw=B.w/2-WALL_T, hd=B.d/2-WALL_T, fish=lake?lakeFish:seaFish;
  function plate(key,x,y,z,a,w,h,off=0,poster=false) {
    const [s,t,u,v]=cells.get(key), sn=Math.sin(a),cs=Math.cos(a);
    const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+cs*i*w/2+sn*off,y+j*h/2,z-sn*i*w/2+cs*off]);
    q.quad(pts,[sn,0,cs],null,k=>({uv:[[s,t],[u,t],[u,v],[s,v]][poster?(k+1)%4:k]}));
  }
  for (const {it,kind,section} of displays) {
    const [y,z,w,h,both]=FIXTURE_SIGNS[kind], angle=it.r||0;
    for (const side of both?[0,Math.PI]:[0])
      plate(kind==='bait_fridge'?'fridge':section,it.x,y,it.z,angle+side,w,h,z+.003);
    if (kind==='rod_rack'||kind==='bait_fridge') {
      const ad=({rod:0,line:1,reel:1,hook:2,dive:3})[section]??4;
      for (const side of [-1,1]) plate('ad'+ad,it.x,.80,it.z,angle+side*Math.PI/2,.37,.878,
        kind==='rod_rack'?.905:.505,true);
    }
    if (mode==='fp' && (kind==='fish_counter'||kind==='bait_fridge')) {
      f.push(it.x,0,it.z,angle);
      for (const x of [-.66,.66]) f.col(gold).cyl(x,0,.012,2.7,3.25,6);
      f.col(dark).boxC(0,2.53,0,.92,.212,.052);
      f.col(gold).boxC(0,2.53,0,.899,.186,.056);
      f.pop();
      for (const a of [angle,angle+Math.PI]) plate(section==='sell'?'market':'cold',it.x,2.53,it.z,a,1.75,.33,.061);
    }
  }
  if (hw>3 && hd>3) compass(f,B.door?.x||0,hd-1.68,.93);
  if (hw>3 && hd>3 && Math.abs(B.door?.x||0)<.1) {
    for (const s of [-1,1]) {
      for (const [x,w,col] of [[1.175,.027,teal],[1.24,.009,gold]])
        f.col(col).boxC(s*x,.014,-.15,w,.003,hd-.42);
    }
    if (hd>6) compass(f,0,-hd*.45,.82);
  }
  if (full) {
    // Horizontal cedar boards, trophy cases and fluted posts returned along the two sides.
    for (const side of [-1,1]) {
      const x=side*hw, a=-side*Math.PI/2;
      f.push(x,0,0,a);
      for (let i=0;i<16;i++) {
        const y=i*.2;
        f.col(i<5?navy:['#a5633c','#bc8053','#b27546','#ad7047'][i%4],0,SURFACE.veneer)
          .box(-hd,y,.002,hd,y+.198,.028,'k');
      }
      for (const y of [.08,.98,3.12]) f.col(dark,0,SURFACE.oak).boxC(0,y,.05,hd,.066,.035);
      f.col(gold).boxC(0,1.045,.067,hd,.012,.025);
      const bays=Math.max(1,Math.floor(2*hd/3.1)), span=2*hd/bays;
      for (let i=0;i<=bays;i++) {
        const u=-hd+span*i;
        f.col(dark,0,SURFACE.oak).boxC(u,1.6,.06,.07,1.6,.045);
        if (i===bays) break;
        const mid=u+span/2, z=side*mid, id=fish[(i+(side>0?0:bays))%fish.length];
        const w=Math.min(span*.39,1.84);
        f.col(dark).boxC(mid,2.03,.06,w,.856,.035);
        f.col(gold).boxC(mid,2.03,.091,w-.03,.825,.012);
        f.col(lake?'#18493e':'#0c4351').boxC(mid,2.03,.103,w-.051,.804,.009);
        f.col('#ffe1a8',0,1).boxC(mid,2.81,.138,w*.79,.012,.024);
        f.col(navy).boxC(mid,2.87,.139,w*.86,.045,.055);
        mount(root,id,x-side*.215,2.125,z,a,Math.min(2*w-.16,1.23/(speciesOf(id).body.h*1.42),2.4));
        plate(id,x,1.39,z,a,1.24,.18,.122);
        if (i%2===0 && i>0) floatLine(f,u,.15);
      }
      f.pop();
    }
    // Bait and lure catalogue over the matching banks of pegboard. Center the two collections on
    // the aisle, not on the extents of the building (some of the older stores are half as wide).
    f.col(teal).box(-hw,.02,-hd+.003,hw,3.2,-hd+.017,'k');
    const span=Math.min(.84,(hw-.24)/Math.ceil(LURES.length/2));
    const stock=[...LURES.filter(l=>l.bait),...LURES.filter(l=>!l.bait)];
    stock.forEach((l,i)=>{
      const x=(i-(stock.length-1)/2)*span;
      f.col(oak,0,SURFACE.oak).boxC(x,2.55,-hd+.075,span*.499,.425,.047);
      f.col(gold).boxC(x,2.55,-hd+.117,span*.466,.393,.012);
      plate('item:'+l.id,x,2.55,-hd+.135,0,span*.89,.73);
    });
    const edge=span*stock.length/2;
    for (const s of [-1,1]) if (hw-edge>2.5) {
      const x=(hw+edge)*.5*s;
      f.col(dark,0,SURFACE.veneer).boxC(x,2.55,-hd+.07,(hw-edge)/2-.07,.46,.04);
      plate(lake?'lake':'sea',x,2.57,-hd+.12,0,Math.min(3.7,hw-edge-.28),.52);
    }
    f.col(dark).boxC(0,2.065,-hd+.115,hw,.05,.116);
    f.col(cream,0,1).boxC(0,2.03,-hd+.245,hw,.018,.02);
    f.col(oak,0,SURFACE.oak).boxC(0,3.065,-hd+.1,hw,.089,.12);
  }
  if (mode==='fp') {
    // Leave the overhead work off the cutaway. Clear height under the enamel shades is 2.58m.
    const n=Math.max(2,Math.round(2*hd/3.3)),m=Math.max(1,Math.round(hw/4.6));
    for (let k=0;k<n;k++) {
      const z=(k+.5)*2*hd/n-hd;
      f.col(dark,0,SURFACE.oak).boxC(0,3.16,z,hw,.09,.108);
      f.col(oak,0,SURFACE.oak).boxC(0,3.07,z,hw,.024,.12);
      for (let j=-m;j<=m;j++) pendant(f,j*(hw-.96)/m,z);
    }
    // Signal pennants, in shallow swags either side of the walk. Keep the price board visible.
    for (const side of [-1,1]) {
      const x=1.44*side;
      for (let i=0;i<n-1;i++) {
        const point=k=>[x,3.052-.19*Math.sin(k*Math.PI/8),(i+.5+k/8)*2*hd/n-hd];
        for (let k=0;k<8;k++) {
          const a=point(k), b=point(k+1);
          f.col('#c09e76').rod(a,b,.011,4);
          if (k%2) continue;
          const mid=[x,(a[1]+b[1])*.5-.235,(a[2]+b[2])*.5];
          const l=[x,a[1]-.012,a[2]+.045], r=[x,b[1]-.012,b[2]-.045];
          for (const s of [-1,1]) f.col([red,cream,teal,gold][(i+k/2)%4],0,SURFACE.linen).quad([l,r,mid,l],[s,0,0]);
        }
      }
    }
    for (let j=-m;j<=m;j++) f.col(oak,0,SURFACE.oak).boxC(j*(hw-.96)/m,3.21,0,.064,.039,hd);
  }
  const g=q.build();
  if (g) root.add(new THREE.Mesh(g,mat));
  return { dispose(){group.remove(root);g?.dispose();root.clear();} };
}
