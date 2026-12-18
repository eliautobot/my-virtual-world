// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Solid reef geometry lives in two different streams. Register its collision
// shapes once on arrival, not on camera visibility or LOD selection. Fronds,
// tentacles and particulate effects yield to a swimmer and are not walls.
const hard = new Set(['stone','shelf','coral','brain','lace','pipe','smoker','spire','basalt','spring','ore','basket','velvet','vase','harp','primnoa','mussel']);
const terrainRock = name => ['rock','boulder','waterStone','waterSlab','pebbles'].includes(name) || name.startsWith('coral');
const templates=new WeakMap();
const {min,max,abs,sqrt,floor,cos,sin}=Math;
const CELL=5;
const key=(i,j)=>i*1048576+j;

// Support planes, in model space. Additional oblique planes hug tapered
// spires and boulder shoulders. Compute once, independent of instance count.
const axes=[[1,0,0],[0,1,0],[0,0,1]];
for(const dy of [0,.38,1,2.6,-.38,-1,-2.6]){
  for(let i=0;i<4;i++){
    if(!dy && !(i%2))continue;
    axes.push([cos(i*Math.PI/4),dy,sin(i*Math.PI/4)]);
  }
}
function template(g){
  if(templates.has(g))return templates.get(g);
  const a=g.attributes.position;
  const hulls=[];
  let from=0;
  for(const end of g.userData?.hullEnds??[a.count]){
    const planes=new Float32Array(axes.length*2);
    for(let k=0;k<axes.length;k++){
      let lo=Infinity,hi=-Infinity;
      const [x,y,z]=axes[k];
      for(let i=from;i<end;i++){
        const v=x*a.getX(i)+y*a.getY(i)+z*a.getZ(i);
        lo=min(lo,v);hi=max(hi,v);
      }
      planes[k*2]=lo;planes[k*2+1]=hi;
    }
    hulls.push(planes);from=end;
  }
  templates.set(g,hulls);
  return hulls;
}

// One transform for the complete cluster. A negative Y scale is intentional
// on the cave ceiling. Scale the plane normals by the inverse transpose.
function instance(q,g){
  const {x,y,z,scale:w,sy:h,sz:d,yaw}=q;
  if(!(abs(w*h*d)>1e-8))return;
  const c=cos(yaw),s=sin(yaw),hulls=template(g);
  let rx=0,rz=0,low=Infinity,high=-Infinity;
  for(const p of hulls){
    rx=max(rx,abs(p[0]*w),abs(p[1]*w));
    rz=max(rz,abs(p[4]*d),abs(p[5]*d));
    low=min(low,p[2]*h,p[3]*h);high=max(high,p[2]*h,p[3]*h);
  }
  const X=abs(c)*rx+abs(s)*rz,Z=abs(c)*rz+abs(s)*rx;
  const lengths=new Float32Array(axes.length);
  for(let i=0;i<axes.length;i++){
    const a=axes[i];
    lengths[i]=1/sqrt((a[0]/w)**2+(a[1]/h)**2+(a[2]/d)**2);
  }
  return {q,x,y,z,c,s,w,h,d,hulls,lengths,left:x-X,right:x+X,low:y+low,high:y+high,back:z-Z,front:z+Z,last:0};
}

export class ReefSolids {
  constructor(){
    this.grid=new Map();
    this.groups=new Map();
    this.scatter=new Map();
    this.id=0;
    this.count=0;
  }
  add(group,q,geometry){
    const b=geometry && instance(q,geometry);
    if(!b)return;
    let list=this.groups.get(group);
    if(!list)this.groups.set(group,list=[]);
    list.push(b);this.count++;
    for(let i=floor(b.left/CELL);i<=floor(b.right/CELL);i++)
      for(let j=floor(b.back/CELL);j<=floor(b.front/CELL);j++){
        const k=key(i,j);
        let cell=this.grid.get(k);
        if(!cell)this.grid.set(k,cell=new Set());
        cell.add(b);
      }
  }
  remove(group){
    const list=this.groups.get(group);
    if(!list)return;
    for(const b of list){
      for(let i=floor(b.left/CELL);i<=floor(b.right/CELL);i++)
        for(let j=floor(b.back/CELL);j<=floor(b.front/CELL);j++){
          const k=key(i,j),cell=this.grid.get(k);
          cell.delete(b);
          if(!cell.size)this.grid.delete(k);
        }
    }
    this.count-=list.length;
    this.groups.delete(group);
  }
  plant(patch,batches){
    this.remove(patch);
    for(const q of patch.plants)if(hard.has(q.name))this.add(patch,q,batches[q.name]?.geometry);
  }
  terrain(t){
    // The worker also scatters reefs and shore rocks, outside OceanLife.
    // Consume the actual near matrices, including their scale and rotation.
    for(const im of this.scatter.keys())if(!im.parent){
      this.remove(im);this.scatter.delete(im);
    }
    for(const p of t.pools??[]){
      if(!terrainRock(p.kind) || (p.band!=='near' && p.band!=='all'))continue;
      const im=p.im,version=im.instanceMatrix.version;
      if(this.scatter.get(im)===version)continue;
      this.remove(im);this.scatter.set(im,version);
      const a=im.instanceMatrix.array;
      for(let k=0;k<im.count*16;k+=16){
        const y=a[k+13];if(y>t.params.seaLevel+.15)continue;
        const scale=Math.hypot(a[k],a[k+2]);
        this.add(im,{name:p.kind,x:a[k+12],y,z:a[k+14],scale,sy:a[k+5],
          sz:Math.hypot(a[k+8],a[k+10]),yaw:Math.atan2(a[k+8],a[k+10])},im.geometry);
      }
    }
  }
  distance(x,y,z,range=5){
    return max(0,this.nearest(x,y,z,range));
  }
  // Signed clearance with an optional outward contact normal. Fast reject
  // in world AABB first, then evaluate the model's support planes.
  nearest(x,y,z,range,out){
    if(out)out.object=null;
    if(!this.count || !(range>0) || !Number.isFinite(x+y+z+range))return range;
    let best=range;
    const stamp=++this.id;
    const i1=floor((x+range)/CELL),j1=floor((z+range)/CELL);
    for(let i=floor((x-range)/CELL);i<=i1;i++)for(let j=floor((z-range)/CELL);j<=j1;j++){
      const cell=this.grid.get(key(i,j));if(!cell)continue;
      for(const b of cell){
        if(b.last===stamp)continue;
        b.last=stamp;
        const r=max(best,0);
        if(y<b.low-r||y>b.high+r||x<b.left-r||x>b.right+r||z<b.back-r||z>b.front+r)continue;
        const X=((x-b.x)*b.c-(z-b.z)*b.s)/b.w;
        const Y=(y-b.y)/b.h;
        const Z=((x-b.x)*b.s+(z-b.z)*b.c)/b.d;
        hull:for(const planes of b.hulls){
          let dist=-Infinity,side=0,which=0;
          for(let k=0;k<axes.length;k++){
            const a=axes[k],v=X*a[0]+Y*a[1]+Z*a[2];
            const lo=planes[2*k]-v,hi=v-planes[2*k+1],gap=max(lo,hi)*b.lengths[k];
            if(gap>=best)continue hull;
            if(gap>dist){dist=gap;which=k;side=hi>lo?1:-1;}
          }
          best=dist;
          if(out){
            const n=axes[which],l=b.lengths[which]*side,dx=l*n[0]/b.w,dz=l*n[2]/b.d;
            out.x=dx*b.c+dz*b.s;out.y=l*n[1]/b.h;out.z=dz*b.c-dx*b.s;
            out.object=b.q;
          }
        }
      }
    }
    return best;
  }
}
