// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { midnightAnimal } from '../client/js/render/midnight-visitors.js';

for (const id of ['hatchet','coelacanth']) {
  test(id+': close-up skin stays within one draw; lite overrides ultra',()=>{
    const lite = midnightAnimal(id,true).geometry;
    const far = midnightAnimal(id,true,true).geometry;
    const near = midnightAnimal(id).geometry;
    const {geometry:g,animate} = midnightAnimal(id,false,true);
    assert.deepEqual(far.index.array,lite.index.array);
    assert.deepEqual(far.attributes.position.array,lite.attributes.position.array);
    assert.equal(g.groups.length,0);
    assert.ok(g.index.count>near.index.count && g.index.count/3<24000);
    const {position,normal,color,glow} = g.attributes;
    const pigment = color.array.slice();
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const index = g.index.array;
    for (const bend of [-1,1]) for (const t of [0,.61,1.27,2.18]) {
      animate(t,1,bend,1);
      for (let i=0; i<position.count; i++) {
        assert.ok(g.boundingSphere.containsPoint(a.fromBufferAttribute(position,i)));
        assert.ok(Math.abs(a.fromBufferAttribute(normal,i).lengthSq()-1)<1e-5);
      }
      for (let j=0; j<index.length; j+=3) {
        a.fromBufferAttribute(position,index[j]);
        b.fromBufferAttribute(position,index[j+1]);
        c.fromBufferAttribute(position,index[j+2]);
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'collapsed face');
      }
      assert.ok(glow.array.every(v=>v>=0 && v<.6));
    }
    assert.deepEqual(color.array,pigment);
    for (const mesh of [far,lite,near,g]) mesh.dispose();
  });
}

for (const [mode,lite,ultra] of [['lite',true,false],['hero',false,false],['close',false,true]]) {
  test('hatchet '+mode+': small upturned irises and ventral lights',()=>{
    const g = midnightAnimal('hatchet',lite,ultra).geometry;
    const {color,position,glow} = g.attributes;
    for (const side of [-1,1]) {
      const iris = [], lights = [];
      for (let i=0; i<position.count; i++) {
        const x = side*position.getX(i), y = position.getY(i), z = position.getZ(i);
        if (x<=0) continue;
        if (y>.09 && z>.25 && color.getX(i)>1.25*color.getY(i)) iris.push({x,y,z});
        if (glow.getX(i)>.4) lights.push({x,y,z});
      }
      assert.ok(iris.length>=12 && iris.every(p=>p.x<.095 && Math.abs(p.z-.348)<.038));
      const inner = iris.reduce((a,b)=>a.x<b.x ? a : b);
      const outer = iris.reduce((a,b)=>a.x>b.x ? a : b);
      assert.ok(inner.y>outer.y+.02,'outer iris tilts down');
      assert.ok(lights.length>=18 && lights.every(p=>p.y<0));
    }
    g.dispose();
  });

  test('coelacanth '+mode+': the two pectoral lobes counterstep',()=>{
    const {geometry:g,animate} = midnightAnimal('coelacanth',lite,ultra);
    const {position,glow} = g.attributes;
    assert.ok(glow.array.every(v=>!v));
    const rest = position.array.slice();
    animate(0,1);
    const rise = [0,0], count = [0,0];
    for (let i=0; i<rest.length; i+=3) {
      if (Math.abs(rest[i])<.17) continue;
      const side = rest[i]>0 ? 1 : 0;
      rise[side]+=position.array[i+1]-rest[i+1];
      count[side]++;
    }
    assert.ok(rise[0]/count[0]>.02 && rise[1]/count[1]<-.02);
    g.dispose();
  });
}
