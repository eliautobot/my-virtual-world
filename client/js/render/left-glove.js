// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// First-person left glove, in the palm's contact frame. +X is screen
// left, +Z is away from the wearer. In this palm-up pose the index is
// furthest from the camera, the little finger nearest and the thumb
// opposes the index from above. For a stroke, -X points along the
// fingers, +Y is the pad normal and +Z is the thumb edge.
import * as THREE from 'three';

// Centre lines in mm. A short pinky, longer middle finger and a slight
// fan on opening keep the silhouette legible, especially on phones.
const fingers=[
  // width, base, relaxed curve, closed curve
  [11.3,[31,-32,31],[[15,-35,34],[-14,-39,43],[-36,-33,49],[-51,-19,54]],
                    [[14,-30,32],[-12,-22,32],[-22,-4,32],[-17,12,32]]],
  [11.6,[30,-35,10],[[12,-38,11],[-19,-46,14],[-43,-38,17],[-57,-21,18]],
                    [[10,-31,10],[-16,-21,10],[-24,0,10],[-16,15,10]]],
  [10.6,[30,-35,-11],[[12,-39,-12],[-15,-48,-14],[-37,-40,-15],[-49,-24,-15]],
                    [[12,-32,-11],[-13,-22,-11],[-22,-3,-11],[-16,12,-11]]],
  [9.6,[33,-34,-31],[[17,-39,-34],[-6,-47,-38],[-25,-42,-41],[-34,-29,-42]],
                   [[16,-32,-31],[-6,-24,-31],[-16,-9,-31],[-15,6,-31]]],
  [14.4,[54,-22,0],[[48,1,9],[38,25,24],[20,40,34],[-2,46,39]],
                   [[46,0,8],[31,16,15],[11,25,20],[-9,30,22]]]
];

// Open, slightly spread fingers for pushing water. The thumb leads,
// with the other tips describing a shallow cup, not the reload grip.
const web=[
  [[9,-33,35],[-13,-32,41],[-36,-29,46],[-60,-22,51]],
  [[7,-36,11],[-18,-35,13],[-44,-32,16],[-68,-25,17]],
  [[7,-38,-11],[-17,-37,-13],[-40,-33,-15],[-62,-26,-17]],
  [[10,-36,-33],[-8,-35,-38],[-27,-31,-42],[-43,-26,-47]],
  [[48,-12,41],[39,-10,53],[27,-9,62],[14,-8,66]]
];
let digits;
// One indexed draw and three shared poses, with a continuous skin over
// the knuckles. A stable cross-section prevents a half-turn at a bend.
export function leftDigits(){
  if(digits)return digits;
  const rings=16,N=10,colors=[],indices=[];
  const rubber=new THREE.Color(0x101e2b),pad=new THREE.Color(0x223945),seam=new THREE.Color(0x07121e);
  function pose(closed,spread=false){
    const points=[];
    for(const [i,[width,base,relaxed,curled]] of fingers.entries()){
      const root=spread && i===4 ? [62,-18,25] : base;
      const path=new THREE.CatmullRomCurve3([root,...(spread?web[i]:closed?curled:relaxed)].map(p=>new THREE.Vector3(...p)));
      for(let i=0;i<=rings;i++){
        const t=i/rings,p=path.getPoint(t),d=path.getTangent(t);
        const n=new THREE.Vector3(d.y,-d.x,0).normalize();
        const b=new THREE.Vector3().crossVectors(d,n);
        const end=i===rings?.075:i===rings-1?.72:1;
        const fold=i===8||i===12;
        const radius=.001*width*end*(1.11-.24*t)*(fold?.94:1);
        const row=points.length/3;
        for(let j=0;j<N;j++){
          const a=j*2*Math.PI/N,c=Math.cos(a),s=Math.sin(a);
          for(const k of ['x','y','z'])points.push(.001*p[k]+radius*(c*n[k]+s*b[k]));
          if(!closed){
            const mat=fold?seam:i>6 && i<15 && Math.abs(c)>.58?pad:rubber;
            colors.push(mat.r,mat.g,mat.b);
            const x=row+j,y=row+(j+1)%N;
            if(i)indices.push(x-N,y-N,x,x,y-N,y);
            if(i===rings && j>0 && j<N-1)indices.push(row,x,y);
          }
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    g.setIndex(indices);g.computeVertexNormals();
    return g;
  }
  const g=pose(false),closed=pose(true),spread=pose(true,true);
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.morphAttributes.position=[closed.attributes.position,spread.attributes.position];
  g.morphAttributes.normal=[closed.attributes.normal,spread.attributes.normal];
  digits=g;
  return g;
}
