// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// A pocket contains many bubbles too small to integrate individually. Scatter
// their projected area into a mipmapped coverage field ONCE, not one random
// dot per cell. The broad veil, rims and pinprick reflections separate at
// close range. Independent moving parcels overlap and turn as the wake rolls.
let cache;
export function foamMap(){
  if(cache)return cache;
  const tile=128,n=tile*4, pixels=new Uint8Array(n*n*4);
  let seed=2188438;
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const scatter=()=>rng()+rng()+rng()-1.5;
  for(let i=0;i<16;i++){
    const ox=(i%4)*tile,oy=(i>>2)*tile;
    function stamp(x,y,r,channel,value){
      const extent=Math.ceil(r+.5);
      const lo=Math.max(0,Math.floor(x)-extent),hi=Math.min(tile-1,Math.floor(x)+extent);
      const a=Math.max(0,Math.floor(y)-extent),b=Math.min(tile-1,Math.floor(y)+extent);
      for(let v=a;v<=b;v++)for(let u=lo;u<=hi;u++){
        const dx=u-x,dy=v-y,d=(dx*dx+dy*dy)/(r*r);
        if(d>1)continue;
        const k=((v+oy)*n+ox+u)*4+channel;
        const w=channel===1 ? Math.min(1,(1-d)*4)*(.42+.56*d): (1-d)*(1-d);
        pixels[k]+=(255-pixels[k])*w*value;
      }
    }
    const twist=rng()*6.28;
    for(let j=0;j<15;j++){
      // Entrained filaments curl back into larger, loose aggregates.
      let x=64+scatter()*24,y=64+scatter()*22,a=twist+rng()*6.28;
      const width=4+11*rng(),turn=scatter()*.42;
      for(let k=0;k<10;k++){
        a+=turn+.47*scatter();x+=3.7*Math.cos(a);y+=3.7*Math.sin(a);
        const fade=Math.min(1,(57-Math.hypot(x-64,y-64))/17);
        if(fade<=0)continue;
        stamp(x,y,width*1.42,0,.32*fade);
        stamp(x,y,width*1.95,3,.29*fade);
        for(let p=0;p<5;p++){
          const u=x+width*scatter(),v=y+width*scatter();
          const r=.66+2.64*rng()**4;
          stamp(u,v,r,1,fade*(.59+.41*rng()));
          stamp(u-r*.19,v-r*.43,.61+.33*r,2,.97*fade);
        }
      }
    }
  }
  cache=new THREE.DataTexture(pixels,n,n);
  cache.name='Entrainment • optical coverage';
  cache.generateMipmaps=true;
  cache.minFilter=THREE.LinearMipmapLinearFilter;cache.magFilter=THREE.LinearFilter;
  cache.needsUpdate=true;
  return cache;
}
