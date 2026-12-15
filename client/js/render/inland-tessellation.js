// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Refine the EXISTING water mesh, not a second coincident sheet. Shared edge
// splits propagate to both incident triangles, preserving a watertight surface.
import * as THREE from 'three';
export function* refineInlandGeometrySteps(source,matrix,rect,spacing,ground,{maxVertices=65536,maxPasses=14,budgetMs=2.5}={}){
 let deadline=performance.now()+budgetMs;
 const start=performance.now(),position=source.attributes.position,count=position.count,index=source.index?.array||Uint32Array.from({length:count},(_,i)=>i),attributes=Object.entries(source.attributes),extra=Object.fromEntries(attributes.map(([k])=>[k,[]]));
 const world=new Float64Array((count+maxVertices)*3),local=[],far=new Uint32Array(index.length),M=matrix.elements;let farCount=0,added=0,splitEdges=0;
 for(let i=0;i<count;i++){const x=position.getX(i),y=position.getY(i),z=position.getZ(i);world[i*3]=M[0]*x+M[4]*y+M[8]*z+M[12];world[i*3+1]=M[1]*x+M[5]*y+M[9]*z+M[13];world[i*3+2]=M[2]*x+M[6]*y+M[10]*z+M[14];if(i%2048===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}
 const value=(name,i,c)=>{const a=source.attributes[name];return i<count?a.array[i*a.itemSize+c]:extra[name][(i-count)*a.itemSize+c];};
 const overlaps=(a,b,c=b)=>{a*=3;b*=3;c*=3;return Math.max(world[a],world[b],world[c])>=rect.x&&Math.min(world[a],world[b],world[c])<=rect.x+rect.size&&Math.max(world[a+2],world[b+2],world[c+2])>=rect.z&&Math.min(world[a+2],world[b+2],world[c+2])<=rect.z+rect.size;};
 for(let j=0;j<index.length;j+=3){const a=index[j],b=index[j+1],c=index[j+2];if(overlaps(a,b,c))local.push(a,b,c);else{far[farCount++]=a;far[farCount++]=b;far[farCount++]=c;}if(j%768===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}
 // Unique numeric key: indices are below count + maxVertices.
 const stride=count+maxVertices;
 const key=(a,b)=>a<b?a*stride+b:b*stride+a;
 const target=(a,b)=>typeof spacing==='number'?spacing:spacing(world[a*3],world[a*3+2],world[b*3],world[b*3+2]);
 const length=(a,b)=>Math.hypot(world[a*3]-world[b*3],world[a*3+2]-world[b*3+2]);
 const midpoint=(a,b)=>{const i=count+added++;for(const[name,attr]of attributes)for(let c=0;c<attr.itemSize;c++)extra[name].push((value(name,a,c)+value(name,b,c))*.5);for(let c=0;c<3;c++)world[i*3+c]=(world[a*3+c]+world[b*3+c])*.5;if(extra.aBed&&ground)extra.aBed[i-count]=ground.height(Math.fround(world[i*3]),Math.fround(world[i*3+2]),Math.fround(world[i*3+1]))-Math.fround(world[i*3+1]);return i;};
 let triangles=local,passes=0;
 for(;passes<maxPasses;passes++){
  const edges=new Map();
  for(let j=0;j<triangles.length;j+=3){for(let k=0;k<3;k++){const a=triangles[j+k],b=triangles[j+(k+1)%3],id=key(a,b);if(!edges.has(id)&&overlaps(a,b)&&length(a,b)>target(a,b)*(1+1e-6))edges.set(id,[a,b]);}if(j%768===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}
  if(!edges.size)break;
  // Stop BEFORE a pass if its complete conforming split exceeds the budget.
  if(added+edges.size>maxVertices)break;
  let made=0;for(const[id,[a,b]]of edges){edges.set(id,midpoint(a,b));if(++made%128===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}splitEdges+=edges.size;
  const next=[];
  for(let j=0;j<triangles.length;j+=3){const a=triangles[j],b=triangles[j+1],c=triangles[j+2],ab=edges.get(key(a,b)),bc=edges.get(key(b,c)),ca=edges.get(key(c,a)),mask=(ab!==undefined?1:0)|(bc!==undefined?2:0)|(ca!==undefined?4:0);
   switch(mask){
    case 0:next.push(a,b,c);break;
    case 1:next.push(a,ab,c,ab,b,c);break;
    case 2:next.push(b,bc,a,bc,c,a);break;
    case 4:next.push(c,ca,b,ca,a,b);break;
    case 3:next.push(b,bc,ab,bc,c,a,bc,a,ab);break;
    case 5:next.push(a,ab,ca,ab,b,c,ab,c,ca);break;
    case 6:next.push(c,ca,bc,ca,a,b,ca,b,bc);break;
    case 7:next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);break;
   }
  if(j%768===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}triangles=next;
 }
 let maxEdge=0,maxRatio=0;for(let j=0;j<triangles.length;j+=3){for(let k=0;k<3;k++){const a=triangles[j+k],b=triangles[j+(k+1)%3];if(overlaps(a,b)){maxEdge=Math.max(maxEdge,length(a,b));maxRatio=Math.max(maxRatio,length(a,b)/target(a,b));}}if(j%768===0&&performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}
 if(!added)return{geometry:null,stats:{addedVertices:0,localTriangles:local.length/3,passes,maxEdge,maxRatio,bytes:0,ms:performance.now()-start}};
 const geometry=new THREE.BufferGeometry();
 for(const[name,attr]of attributes){const array=new attr.array.constructor((count+added)*attr.itemSize);array.set(attr.array);array.set(extra[name],attr.array.length);geometry.setAttribute(name,new THREE.BufferAttribute(array,attr.itemSize,attr.normalized));if(performance.now()>deadline){yield null;deadline=performance.now()+budgetMs;}}
 const indices=new Uint32Array(farCount+triangles.length);indices.set(far.subarray(0,farCount));indices.set(triangles,farCount);geometry.setIndex(new THREE.BufferAttribute(indices,1));
 geometry.boundingSphere=source.boundingSphere?.clone()||null;geometry.boundingBox=source.boundingBox?.clone()||null;geometry.userData={...source.userData,inlandRefined:true};

 return{geometry,stats:{addedVertices:added,localTriangles:triangles.length/3,passes,splitEdges,maxEdge,maxRatio,spacing:typeof spacing==='number'?spacing:'adaptive',ms:performance.now()-start,bytes:indices.byteLength+Object.values(geometry.attributes).reduce((n,a)=>n+a.array.byteLength,0)}};
}

export function refineInlandGeometry(...args){const steps=refineInlandGeometrySteps(...args);let next;do{next=steps.next();}while(!next.done);return next.value;}
