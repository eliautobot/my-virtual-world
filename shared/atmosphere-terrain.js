// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Actual generated/edited terrain, not effect-zone coordinates. Runs in the existing terrain worker.
import { biome } from './biome.js';
export function atmosphereTerrainRows(island, rect, pixels, row=0, rows=4) {
  const {x0,z0,size,n}=rect;
  if(!Number.isInteger(n)||n<2||n>128||!Number.isFinite(x0+z0+size)||size<=0||pixels.length!==n*n*4)throw new Error('Invalid atmosphere terrain grid');
  const step=size/(n-1),e=Math.min(8,step*.5),sea=island.p.seaLevel;
  for(let j=row;j<Math.min(n,row+rows);j++)for(let i=0;i<n;i++){
    const x=x0+i*step,z=z0+j*step,h=island.height(x,z);
    const dx=(island.height(x+e,z)-h)/e,dz=(island.height(x,z+e)-h)/e,ny=1/Math.sqrt(1+dx*dx+dz*dz);
    const b=biome(island,x,z,h,ny),o=(j*n+i)*4;
    pixels[o]=Math.max(sea,h);pixels[o+1]=Math.max(0,Math.min(1,b.forest||0));
    pixels[o+2]=Math.max(0,Math.min(1,b.moisture??.3));pixels[o+3]=ny;
  }
  return pixels;
}
