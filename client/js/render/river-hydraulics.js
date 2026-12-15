// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Manning equilibrium assumes a developed reach. A single two-metre
// triangle is not a reach: changes in grade at its ends do not represent
// two independent discharges. Never average across a lip or plunge pool.
export function measureRiverGrades(rows){
 for(let i=0;i<rows.length;i++){
  const q=rows[i];if(q.hide||q.step)continue;
  const radius=Math.min(32,Math.max(8,q.w));
  let a=i,b=i;
  while(a>0&&!rows[a-1].brk&&!rows[a-1].hide&&!rows[a-1].step&&q.s-rows[a-1].s<radius)a--;
  while(b+1<rows.length&&!rows[b].brk&&!rows[b+1].hide&&!rows[b+1].step&&rows[b+1].s-q.s<radius)b++;
  if(b>a)q.grade=Math.max(0,(rows[a].y-rows[b].y)/Math.max(.01,rows[b].s-rows[a].s));
 }
}

// Rough natural streams lose head to form drag as well as bed friction.
// Grade and radius scaling follow the Jarrett rough-stream relationship
// (SI). Combine independent losses in n² space; do not clip velocity,
// elevation, or the volume of a flooded cell.
export function reachDrag(bed,depth,width,slope){
 if(!(slope>0&&width>0&&depth>0))return bed;
 const r=depth*width/(width+2*depth);
 const form=.42*Math.pow(slope,.38)*Math.pow(Math.max(.2,r),-.16);
 return Math.hypot(bed,form);
}

// A depth-averaged hydrostatic column is not a vertical water face. At a
// boulder its head is resolved across a pressure footprint of order one
// water depth. Reconstruct only this short-scale part of the surface, shared
// by rendering and hulls. Pairwise exchanges sum to zero; never write into
// the conserved columns. Keep disturbances in open water unchanged.
export function contactSurface(s,flow,rawBed){
 const {n,cell,contact,level,core}=s,count=n*n,reach=new Float32Array(count);
 for(let i=0;i<count;i++){
  const q=flow[i];
  if(!contact[i]||q?.kind!=='river'||q.join<1)continue;
  const x=i%n,y=(i/n)|0;
  const radius=Math.min(4,Math.max(1.5,(level[i]-rawBed[i])/cell+1));
  const r=Math.ceil(radius*1.55);
  for(let j=Math.max(0,y-r);j<=Math.min(n-1,y+r);j++)for(let k=Math.max(0,x-r);k<=Math.min(n-1,x+r);k++){
   const l=j*n+k;
   if(flow[l]?.kind!=='river'||flow[l].riverId!==q.riverId||flow[l].join<1||core.solid[l]||s.depth[l]<=0)continue;
   const dist=Math.sqrt((j-y)**2+(k-x)**2)/radius;
   reach[l]=Math.max(reach[l],Math.min(1,1.6-dist));
  }
 }
 const pairs=[],gains=[];
 for(let i=0;i<count;i++)if(reach[i]>0){
  const pair=j=>{
   if(!reach[j]||flow[j].riverId!==flow[i].riverId||Math.abs(level[i]-level[j])>.4*cell)return;
   pairs.push(i,j);
   // Leave a little more local run-up at stone shoulders. With four
   // passes, .176 keeps ~15% more RMS slope within three metres than
   // .21 without changing inlet speed, open channel drag or volume.
   gains.push(.176*Math.min(reach[i],reach[j]));
  };
  if(i%n<n-1&&!core.barrierX[i+Math.floor(i/n)+1])pair(i+1);
  if(i+n<count&&!core.barrierY[i+n])pair(i+n);
 }
 if(!pairs.length)return null;
 const ids=new Uint32Array(pairs),w=new Float32Array(gains);
 const delta=new Float32Array(count),cells=[];
 for(let i=0;i<count;i++)if(reach[i]>0)cells.push(i);
 const nodes=new Uint32Array(cells);
 return data=>{
  for(let pass=0;pass<4;pass++){
   for(let k=0;k<w.length;k++){
    const i=ids[k*2],j=ids[k*2+1];
    if(s.h[i]<.01||s.h[j]<.01)continue;
    const diff=data[4*j]-data[4*i];
    // Do not draw a trough through the bed. At most four neighbours
    // exchange head simultaneously, so each can take at most one quarter.
    const dh=diff>0?Math.min(w[k]*diff,.24*Math.max(0,s.depth[j]+data[4*j])):
      Math.max(w[k]*diff,-.24*Math.max(0,s.depth[i]+data[4*i]));
    delta[i]+=dh;delta[j]-=dh;
   }
   for(let k=0;k<nodes.length;k++){const i=nodes[k];data[4*i]+=delta[i];delta[i]=0;}
  }
 };
}
