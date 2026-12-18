// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OceanAtlas } from '../client/js/render/ocean-habitat.js';
import { cavernSkin } from '../client/js/render/ocean-shapes.js';
import { CarvedWall,wallDetail } from '../client/js/render/carved-wall.js';
import { CHUNK_M as S } from '../shared/terrain.js';
import { BedPatch,focusBed } from '../client/js/render/bed-tessellation.js';
import { geology,sediment } from '../client/js/render/seabed.js';
import { bedForm } from '../client/js/render/bed-form.js';
Object.assign(globalThis,{window:{devicePixelRatio:1},localStorage:{getItem:()=>null},matchMedia:()=>({matches:false}),screen:{width:1440,height:1080}});
const {Terrain}=await import('../client/js/render/terrain.js');
function sample(n,x0=0,z0=0){
  const p=[],normal=[],g=new THREE.BufferGeometry();
  for(let z=0;z<=n;z++)for(let x=0;x<=n;x++){
    p.push(x*S/n,-7+.08*Math.cos(x*1.2+z*2.6),z*S/n);
    normal.push(0,1,0);
  }
  const ix=Terrain.prototype.indexFor.call({indexCache:new Map()},n);
  for(let i=0;i<n*4;i++){
    const a=ix.array[n*n*6+i*6]*3;
    p.push(p[a],-11,p[a+2]);normal.push(0,1,0);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  g.setIndex(ix);g.computeBoundingBox();
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial());
  mesh.material.userData.bedReach={value:0};
  new THREE.Group().add(mesh);
  return {n,S,x0,z0,level:0,mesh};
}

function verifyEdges(g,count,isBed){
  const p=g.attributes.position.array,ix=g.index.array;
  const open=new Set();
  for(let j=0;j<g.drawRange.count;j+=3){
    for(let i=0;i<3;i++){
      const a=ix[j+i%3],b=ix[j+(i+1)%3];
      if(a===b||a>=count||b>=count)assert.fail('bad face');
      const rev=65536*b+a;
      if(!open.delete(rev))open.add(65536*a+b);
    }
  }
  // The skirt bottom and the bottom of the vault are intentionally open.
  for(const k of open){
    const i=Math.floor(k/65536),j=k%65536;
    if(isBed)assert.ok(p[3*i+1]===-11 && p[3*j+1]===-11,'crack at '+i+' / '+j);
    else assert.ok(i<count && j<count);
  }
  return open;
}
for(const high of [false,true])test('refined '+(high?'desktop':'mobile')+' floor matches worker planes and has no interior cracks',()=>{
  const n=high?50:25,t=sample(n),b=new BedPatch(t,high);
  b.focus(57,55);
  assert.ok(b.vertices>b.first && b.vertices<(high?39000:11500));
  assert.ok(b.g.drawRange.count/3<(high?76000:20000));
  assert.equal(verifyEdges(b.g,b.vertices,true).size,4*n);
  const h=b.base.attributes.position,grid=b.g.attributes.position;
  for(let i=b.first;i<b.vertices;i++){
    const X=grid.getX(i)*n/S,Z=grid.getZ(i)*n/S;
    const x=Math.floor(X),z=Math.floor(Z),u=X-x,v=Z-z;
    const k=z*(n+1)+x;
    const a=h.getY(k),b0=h.getY(k+1),c=h.getY(k+n+1),d=h.getY(k+n+2);
    const expected=a+(b0-a)*u+(c-a)*v+(a-b0-c+d)*Math.max(0,u+v-1);
    assert.ok(Math.abs(grid.getY(i)-expected)<.00001);
  }
  const version=grid.version;
  b.focus(57,55);assert.equal(grid.version,version);
  b.focus(58,55);assert.ok(grid.version>version);
  b.dispose();assert.equal(t.mesh.geometry,b.base);
});
test('shared tile edge splits agree across negative coordinates; surfacing frees the buffers',()=>{
  const a=sample(50,-S),b=sample(50),orig=a.mesh.geometry;
  const t={quality:'high',params:{seaLevel:0},tiles:new Map([[0,a],[1,b]]),shown:new Set([0,1])};
  focusBed(t,{x:.25,y:-6,z:56});
  const edge=t=>{
    const g=t.bed.g,p=g.attributes.position;
    verifyEdges(g,t.bed.vertices,true);
    const v=[];
    for(let i=0;i<t.bed.vertices;i++)if(Math.abs(p.getX(i)+t.x0)<.0001)v.push(p.getZ(i));
    return v.sort((a,b)=>a-b);
  };
  assert.deepEqual(edge(a),edge(b));
  assert.equal(t.bedTiles.size,2);
  let disposed=false;a.bed.g.addEventListener('dispose',()=>disposed=true);
  focusBed(t,{x:.25,y:1,z:56});
  assert.ok(disposed);assert.equal(t.bedTiles.size,0);
  assert.equal(a.mesh.geometry,orig);assert.equal(a.mesh.material.userData.bedReach.value,0);
});
test('vault refinement follows the camera in local space and releases the distant wall',()=>{
  const atlas=new OceanAtlas({params:{seed:'tidal-fixture',seaLevel:0},ground:{height:()=>-12,water:()=>({kind:'sea'})}});
  let site;
  for(let i=-7;!site&&i<=7;i++)for(let k=-7;k<=7;k++){
    const q=atlas.site(i,k);
    if(q?.cave){site=q;break;}
  }
  const source=cavernSkin(site),shell=new THREE.Mesh(source),p={shell};
  shell.rotation.y=site.angle;shell.position.set(site.x,site.y,site.z);
  const eye=shell.localToWorld(new THREE.Vector3().fromBufferAttribute(source.attributes.position,28));
  wallDetail(p,eye,true);
  assert.ok(p.wall instanceof CarvedWall);
  assert.notEqual(shell.geometry,source);
  const base=source.attributes.position.count;
  assert.ok(p.wall.vertices>base && p.wall.vertices<=p.wall.cap);
  const edges=verifyEdges(shell.geometry,p.wall.vertices,false);
  // Some open bottom edges can be subdivided as well. Their total
  // length cannot change; a T-junction would add internal perimeter.
  const perimeter=(g,edges)=>{
    const a=new THREE.Vector3(),b=new THREE.Vector3(),v=g.attributes.position;
    let total=0;
    for(const e of edges)total+=a.fromBufferAttribute(v,Math.floor(e/65536)).distanceTo(b.fromBufferAttribute(v,e%65536));
    return total;
  };
  source.setDrawRange(0,source.index.count);
  const old=perimeter(source,verifyEdges(source,base,false));
  assert.ok(Math.abs(old-perimeter(shell.geometry,edges))<.001,'shared edge split inconsistent');
  wallDetail(p,eye.addScalar(90),true);assert.equal(shell.geometry,source);
});
test('seafloor, lamp depth and rock share differentiable forms, not screen-space byte differences',()=>{
  assert.ok(geology.includes(bedForm));
  assert.doesNotMatch(geology+sediment,/dFd[xy]|gl_FragCoord/);
  assert.match(geology,/sandOffset\(/);assert.match(geology,/wallOffset\(/);
});
