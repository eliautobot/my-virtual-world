// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fine/wide/island depth layers share one sampler. Preserve native texels (pad, never resample) and upload only
// changed layers. This leaves room for physical ripples/foam within a conservative sixteen-sampler mobile budget.
import * as THREE from 'three';
export class WaterDepthAtlas {
  constructor(){this.size=1;this.maps=[null,null,null];this.uniforms={uDepthAtlas:{value:null},uDepthTexSize:{value:1}};this.allocate(1);}
  allocate(size){
    this.texture?.dispose();this.size=size;this.data=new Uint16Array(size*size*3*2);
    const texture=this.texture=new THREE.DataArrayTexture(this.data,size,size,3);
    texture.format=THREE.RGFormat;texture.type=THREE.HalfFloatType;texture.minFilter=texture.magFilter=THREE.LinearFilter;
    texture.unpackAlignment=4;texture.name='water-depth-fine-wide-island';
    this.uniforms.uDepthAtlas.value=texture;this.uniforms.uDepthTexSize.value=size;
    for(let layer=0;layer<3;layer++)if(this.maps[layer])this.copy(layer,this.maps[layer]);
    texture.needsUpdate=true;
  }
  copy(layer,map){
    const start=layer*this.size*this.size*2;
    this.data.fill(0,start,start+this.size*this.size*2);
    for(let row=0;row<map.n;row++)this.data.set(map.px.subarray(row*map.n*2,(row+1)*map.n*2),start+row*this.size*2);
    this.texture.addLayerUpdate(layer);this.texture.needsUpdate=true;
  }
  set(layer,map){
    if(!Number.isInteger(layer)||layer<0||layer>2||!Number.isInteger(map.n)||map.n<1||map.n>1024||!(map.px instanceof Uint16Array)||map.px.length!==map.n*map.n*2)throw new RangeError('Invalid water depth map');
    this.maps[layer]={n:map.n,px:map.px};
    if(map.n>this.size)this.allocate(map.n);else this.copy(layer,map);
  }
  dispose(){this.texture.dispose();this.maps.fill(null);}
}
