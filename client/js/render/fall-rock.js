// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Small worn waterfall lips only. The existing terrain supplies every cliff and bank.
import { rolloverHeight, FALL_GRAVITY } from './fall-rollover.js';
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const mix=(a,b,t)=>a+(b-a)*t;
const hash=(x,z)=>{const n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n);};
export function stoneNoise(x,z){const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);}
export const dropPoint=(d,along,y,side)=>[d.x+d.dx*along-d.dz*side,y,d.z+d.dz*along+d.dx*side];
/** Shared by rock and water: the departure line is worn into scallops rather than a ruler-straight slab. */
export function lipOffset(d,side){return (stoneNoise(side*.61+d.x*.017,d.z*.019)-.5)*Math.min(1.1,.25+d.w*.035);}

/** A generated pool can cut back under the nominal lip. Start at the last supported bed, not on a rock bridge.
 * This fits presentation to the existing ground; it does not move the saved river, pool or terrain. */
export function fitDropLip(d,bedAt,maxBack=26,sample=null){
 const at=back=>sample?sample(back):{...d,x:d.x-d.dx*back,z:d.z-d.dz*back,slope:0};
 const support=back=>{const p=at(back);return bedAt(p.x,p.z)>=p.y-Math.min(2,1.1+p.w*.05);};
 let back=0;while(back<maxBack&&!support(back))back=Math.min(maxBack,back+.5);
 if(back>0&&support(back)){let lo=Math.max(0,back-.5),hi=back;for(let i=0;i<10;i++){const m=(lo+hi)*.5;if(support(m))hi=m;else lo=m;}back=hi;}
 const p=at(back),f={...d,...p,F:d.F+p.y-d.y,ov:0,lipBack:back,drawdown:.38,length:1.6};
 // A modest drawdown supplies the departure energy. Do not repeatedly increase speed to hide a bad join.
 f.v=Math.sqrt(Math.max(.6,d.v)**2+2*FALL_GRAVITY*f.drawdown);
 const clear=()=>{const down=(3*f.drawdown/f.length-f.slope)*f.v,remaining=f.F+f.slope*f.length-f.drawdown;
  const time=(Math.sqrt(down*down+2*FALL_GRAVITY*Math.max(.001,remaining))-down)/FALL_GRAVITY,end=f.length+f.v*time;
  for(let i=0;i<=80;i++){const x=end*i/80,q=dropPoint(f,x,f.y+.04+rolloverHeight(f,x).y,0);if(bedAt(q[0],q[2])>q[1]-.04)return false;}return true;};
 // On the coarse ground grid the rounded top can be longer. Lengthen the drawdown, never add a shelf.
 while(f.length<3.6&&!clear())f.length+=.25;
 f.supported=support(back);f.clear=clear();return f;
}

function grid(cols,rows,point){
 const position=[],wet=[],anchor=[],boundary=[],index=[],far=[];
 for(let r=0;r<rows;r++)for(let c=0;c<=cols;c++){const v=point(c/cols,r);position.push(...v.p);wet.push(clamp(v.wet??0));anchor.push(v.anchor??1);if(!r||r===rows-1||!c||c===cols)boundary.push(position.length/3-1);}
 const face=(out,a,b,c)=>{
  // These lip surfaces have a consistent upward winding, even when the river turns or the pool is off-axis.
  const ax=position[a*3],az=position[a*3+2],ny=(position[b*3+2]-az)*(position[c*3]-ax)-(position[b*3]-ax)*(position[c*3+2]-az);
  if(ny<0)out.push(a,c,b);else out.push(a,b,c);
 };
 const indices=(out,step)=>{for(let r=0;r<rows-1;){const nr=Math.min(rows-1,r+step);for(let c=0;c<cols;c+=step){const nc=Math.min(cols,c+step),a=r*(cols+1)+c,b=r*(cols+1)+nc,d=nr*(cols+1)+c,e=nr*(cols+1)+nc;face(out,a,b,d);face(out,b,e,d);}r=nr;}};
 indices(index,1);indices(far,2);
 return {position,wet,anchor,index,far,boundary};
}

/** Thin, tapered caprock only under the actual lip. Shoulders meet local ground instead of forming raised boxes. */
export function erodedSill(d,bedAt,{width=d.w,overhang=d.ov||.18,thickness=1,back=4,gap=null}={}){
 const waterHalf=width*.5,bank=Math.min(2.1,Math.max(.9,width*.15)),half=waterHalf+bank,cols=Math.max(12,Math.min(40,Math.ceil(half*2/.65)));
 const thick=Math.min(1.6,Math.max(.35,thickness*.42));
 const rows=[[-back,0],[-back*.35,0],[overhang,0],[overhang-.18,-thick*.65],[-back*.85,-thick]];
 const mesh=grid(cols,rows.length,(u,r)=>{
  const side=(u*2-1)*half,k=smooth((Math.abs(side)-waterHalf)/bank),[along,dy]=rows[r];
  const offset=lipOffset(d,side)*(r===0?0:r===1?.3:1),p=dropPoint(d,along+offset,0,side),ground=bedAt(p[0],p[2]);
  const centreGap=gap?1-smooth(Math.abs(side-gap[0])/(gap[1]*.55)):0;
  const wear=stoneNoise(side*.7+d.x*.01,d.z*.01)*.11;
  let y=d.y-.24+dy+wear+centreGap*.56;
  // Upper/back and both side seams disappear under the existing terrain. The cliff itself supplies all support.
  if(r===0)y=Math.min(y,ground-.15);
  if(r===rows.length-1)y=Math.min(y,ground-.2);
  y=mix(y,ground-.17,k);
  p[1]=y;return {p,wet:(1-k)*(.9-centreGap*.35),anchor:r===0||r===rows.length-1?1:k};
 });
 // This little overhang is kept at both distances; decimating its folded underside could expose a slit.
 mesh.far=mesh.index.slice();return mesh;
}

/** Only a real bench can support a second tier; never build a floating rectangular platform to justify a style. */
export function supportedTier(d,bedAt,along,level,width){
 for(const side of [-.4,0,.4])for(const x of [along,along+.8]){const p=dropPoint(d,x,level,side*width);if(Math.abs(bedAt(p[0],p[2])-level)>1.1)return false;}
 return true;
}
