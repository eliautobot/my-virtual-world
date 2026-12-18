// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { sharks, lipArch, gape, jawGrip } from './shark-mouth.js';
import { animalMaterial } from './animal-light.js';

const {sin,cos,PI,min,max}=Math;
const smooth=THREE.MathUtils.smoothstep;

// Hinge, half width and reach in fractions of the rendered span, +Z forward.
const profiles={
  ...sharks,
  orca:{z:.365,y:-.080,width:.075,reach:.147,rake:.118,skin:0x131b23,teeth:21,fang:.019,round:true},
  // Native Mandible pivots from both sizes of the abyss rigs. Each lip has
  // its own arch [width, depth, rise, fang]. The angler's span INCLUDES the lure.
  moray:{z:.365,y:-.019,upper:[.034,.128,.022,.012],lower:[.034,.127,-.006,.012],
    teeth:19,gum:.004,closed:-.032,open:.51,grip:[-.010,.488]},
  angler:{z:.17283,y:-.07736,upper:[.143,.177,.170,.078],lower:[.148,.234,-.064,.076],
    teeth:25,gum:.013,closed:-.39,open:.23,grip:[.012,.350]}
};

// The smaller deep-sea hunters already have toothed, deforming jaws.
// Positions between the foremost teeth at contact, in body lengths.
const nips={viperfish:[.007,.471],dragonfish:[.009,.478],gulper:[.020,.477]};

// Use the existing hinge (or the gulper's pouch expansion) rather than
// mounting another mesh. One snap in the first ~90 ms of bump, no hold.
export function nipGape(b,rest,open,shut,snap){
  if(b?.kind!=='nip'||b.dead)return rest;
  const p=b.phase??0;
  const ready=rest+.62*(open-rest),recoil=shut+.57*(open-shut);
  switch(b.mode){
    case 'wind':return rest+(ready-rest)*smooth(p,0,1);
    case 'rush':return ready+(open-ready)*smooth(p,0,.74);
    case 'bump':return open+(shut-open)*smooth(p,0,snap)+(recoil-shut)*smooth(p,snap,.68);
    case 'release':return recoil+(rest-recoil)*smooth(p,0,.58);
    default:return rest;
  }
}

// A short snap, followed by compressions while the grip stays planted.
// Withdraw the teeth before folding the jaw away, not through the arm.
function pose(f,t){
  const {mode,phase:p=0}=f.battle;
  switch(mode){
    case 'wind':return [smooth(p,0,.36),.62*smooth(p,.08,1)];
    case 'rush':return [1,.62+.38*smooth(p,0,.76)];
    case 'bite':return [1,1-smooth(p,0,.055)*(1-.023*(1+sin(17*t)))];
    case 'release':return [1-smooth(p,.68,1),(.025+.81*smooth(p,0,.32))*(1-smooth(p,.48,1))];
    default:return [0,0];
  }
}

// Called after the marine mixer (and the ordinary ambush gape) on this
// frame's pooled root. Never retain the root: it may switch owners next frame.
const neutral=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-PI/2);
export function poseBiteRig(f,root,t){
  const d=profiles[f?.species];
  if(!root || !d || !f.battle || f.battle.dead || f.battle.kind!=='bite')return;
  const [weight,open]=pose(f,t);
  if(!weight)return;
  const head=root.getObjectByName(d.upper?'Skull':'Thorax');
  // Suppress the clip's independent head sway while steering to the forearm.
  head?.quaternion.slerp(neutral,weight);
  const jaw=d.upper && root.getObjectByName('Mandible');
  if(jaw)jaw.rotation.x+=weight*(d.closed+(d.open-d.closed)*open-jaw.rotation.x);
}

// The same rigid frame places the attachment and the steering reference.
// The hammer's cephalofoil oscillates about x=.206 in pelagic-strokes.
const angles=new THREE.Euler(),offset=new THREE.Vector3();
function frame(f){
  return angles.set(f.pitch??0,f.yaw??0,f.roll??f.bank??0,'YXZ');
}
function swing(f){
  return f.species==='hammerhead' && Number.isFinite(f.pulse)
    ?.043*sin(f.pulse+.65)*(.49+(f.effort||0)):0;
}
function rake(f,d){
  return d.rake-(d.round?.27*(f.bite||0):0);
}
function hinge(f,d,angle){
  const y=d.y-(d.round?.019*(f.bite||0):0);
  return offset.set((d.z-.206)*sin(angle),y,.206+(d.z-.206)*cos(angle));
}

export function bitePoint(f){
  const d=profiles[f.species];
  if(!d){
    const nip=nips[f.species];
    offset.set(0,nip?.[0]??0,nip?.[1]??.45);
  }else if(d.native){
    jawGrip(f,d,offset);
  }else if(d.upper){
    offset.set(0,d.grip[0],d.grip[1]);
  }else{
    const a=swing(f),b=rake(f,d),reach=.93*d.reach;
    hinge(f,d,a);
    offset.x+=reach*cos(b)*sin(a);
    offset.y+=reach*sin(b);
    offset.z+=reach*cos(b)*cos(a);
  }
  offset.multiplyScalar(f.span).applyEuler(frame(f)).add(f);
  return {x:offset.x,y:offset.y,z:offset.z};
}

// One indexed draw per jaw including the soft tissue, the enamel and
// replacement teeth. No per-tooth objects or per-frame geometry uploads.
function build(d,lower){
  const sign=lower?-1:1;
  const [width,depth,rise,fang]=d.native?[d.width,d.tip-d.z,0,d.fang]:d.upper?(lower?d.lower:d.upper):[d.width,d.reach,0,d.fang];
  const gum=d.native?d.fang*.56:d.gum||depth*.062;
  const vertices=[],colors=[],indices=[],paint=new THREE.Color();
  function point(x,y,z,color,shade=1){
    vertices.push(x,y,z);
    paint.setHex(color).multiplyScalar(shade).toArray(colors,colors.length);
  }
  function strip(count,wrap=false){
    const start=vertices.length/3-2*count;
    for(let i=0;i<count-(wrap?0:1);i++){
      const a=start+i,b=start+(i+1)%count;
      indices.push(a,b,a+count,b,b+count,a+count);
    }
  }
  // Draw a U in plan, flattening the sides on the long narrow moray.
  // A second coordinate along the arch rolls over the rounded gums.
  const slices=48;
  function arch(a){
    const c=cos(a);
    if(d.native){
      const [x,y,z]=lipArch(d,a,lower);
      return [x,y-d.y,z-d.z];
    }
    if(d===profiles.angler){
      const base=lower?.52:.30;
      return [width*sin(a),rise*c**1.3,depth*(base+(1-base)*c)];
    }
    return [width*sin(a),rise*c,depth*c];
  }
  if(d.native){
    // Line the existing opening. The outer edge is buried *in* the real
    // lip; the darker lining returns towards the pharynx, never out and
    // around the nose. No additional chin, snout or jaw shell.
    const bands=[
      [.63,.40,0x722133],[.72,-.05,0x8f3440],[.78,-.12,0xb3505a],
      [.82,-.04,0x973642],[.86,-.14,0xb85a5e],[.91,-.21,0xd9847b],
      [.95,-.15,0xbf6162],[.98,.01,0x9c454c],[1,.36,0x80313a]
    ];
    for(let i=0;i<bands.length;i++){
      const [r,v,color]=bands[i];
      for(let j=0;j<=slices;j++){
        const a=(j/slices-.5)*PI,[x,y,z]=arch(a);
        const scallop=cos(2*d.teeth*a);
        const floor=(i>4?.045*scallop:.038*sin(34*a))*r;
        const offset=sign*(v+floor)*d.fang;
        point(x*r,y*r+offset,.5*(d.back-d.z)*(1-r)+z*r,color,.59+.41*cos(a));
      }
      if(i)strip(slices+1);
    }
  }else if(d.upper){
    // Keep the original textured jaw and throat on the two jointed models.
    // Seat an extra scalloped gingival roll and recurved teeth inside each lip.
    for(let i=0;i<=slices;i++){
      const a=(i/slices-.5)*PI,[x,y,z]=arch(a);
      const radius=gum*(.7+.3*cos(a))*(1+.1*cos(2*d.teeth*a));
      for(let j=0;j<10;j++){
        const b=2*PI*j/10,r=radius*cos(b);
        point(x+r*sin(a),y+radius*sin(b),z+r*cos(a),0xb95162,.77+.22*cos(b));
      }
      if(i)strip(10,true);
    }
  }else{
    // Continuous cross-section: dark pharynx, ridged palate / tongue,
    // rolled gum, lip, and the return surface of the chin or snout.
    const skin=lower?0xdbe0dc:d.skin,h=lower?.235:.47;
    const sections=[
      [.22,.035,0x330f25],[.45,.057,0x672036],
      [.6,.063,0x8f3049],[.72,.049,0xb3445a],[.83,.044,0x9c3346],
      [.87,.014,0xc2555c],[.91,-.012,0xf59087],[.956,-.021,0xdc696b],
      [.985,.003,0xa14153],[1,.041,0x643443],[1.012,.080,skin],
      [1,.139,skin],[.94,h*.78,skin],[.74,h,skin],[.42,h*.96,skin]
    ];
    point(0,0,0,0x190e21);
    for(let i=0;i<sections.length;i++){
      const [r,v,color]=sections[i];
      for(let j=0;j<=slices;j++){
        const a=(j/slices-.5)*PI,[x,,z]=arch(a);
        const centre=cos(a),scallop=cos(2*d.teeth*a);
        let y=v*(.37+.63*centre);
        if(i>=5 && i<=8)y+=.007*scallop;
        if(i>0 && i<5)y-=lower?.082*centre**6:.014*cos(14*a);
        if(i<=8)y*=smooth(centre,0,.19);
        point(x*r,sign*y*depth,z*r,color,.68+.32*centre);
      }
      if(i)strip(slices+1);
    }
    // Close the cut behind the hinge: a diver sees the back of the
    // chin from below while the jaw is thrown open.
    const end=vertices.length/3;
    point(0,sign*h*.55*depth,0,skin);
    for(let j=1;j<=slices;j++){
      const k=end-1-slices+j;
      indices.push(0,j+1,j,end,k-1,k);
    }
    for(let i=8;i<sections.length;i++){
      const a=1+i*(slices+1),b=a+slices;
      indices.push(0,a,Math.min(a+slices+1,end),0,Math.min(b+slices+1,end),b);
    }
  }

  function row(count,inner){
    const hook=d===profiles.angler?(lower?.47:.04):d.upper?.245:d.round?.08:.17;
    const sections=[[0,1,0xc78e73],[.30,.84,0xe9d1ac],[.72,d.round?.58:.32,0xffefcf],[1,d.round?.19:.043,0xfffcf0]];
    for(let k=0;k<count;k++){
      const a=((k+.5+(lower?.32:0))/count-.5)*(d.native?2.42:2.74);
      const [x,y,z]=arch(a),c=cos(a),s=sin(a);
      const r=d.native?(inner?.785:.912):d.upper?1:inner?.848:.934;
      const length=fang*(.94+.09*cos(23*k))*(.26+.74*c)*(inner?.68:1);
      const size=PI*width/count*(inner?.28:d.upper?.25:d.round?.37:d.native?.405:.48);
      // Broad compressed shark blades, blunt circular orca pegs and
      // backwards-curving needles in the two ambush hunters.
      for(let j=0;j<sections.length;j++){
        const [u,w,color]=sections[j];
        const back=length*u*u*hook;
        const seat=inner&&j===0?gum:gum*.24;
        for(let m=0;m<8;m++){
          const b=PI*m/4,across=size*w*cos(b);
          const out=size*w*sin(b)*(d.round||d.upper?1:.46)-back;
          point(x*r+across*c+out*s,(d.native?y*r:y)-sign*(length*u-seat),
            (d.native?.5*(d.back-d.z)*(1-r):0)+z*r+out*c-across*s,color);
        }
        if(j)strip(8,true);
      }
      const tip=vertices.length/3-8;
      for(let j=1;j<7;j++)indices.push(tip,tip+j,tip+j+1);
    }
  }
  row(d.teeth,false);
  if(!d.upper&&!d.round)row(d.teeth-2,true);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('glow',new THREE.Float32BufferAttribute(new Float32Array(vertices.length/3),1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export class PredatorJaws {
  constructor(scene){
    this.scene=scene;
    this.material=animalMaterial();
    this.models=new Map();
    this.live=new Map();
    this.frame=0;
  }
  draw(f,t,dt){
    const d=profiles[f.species];
    if(!d || !f.battle || f.battle.dead && !d.native || f.battle.kind!=='bite' || !(f.span>0))return;
    const [weight,open]=d.native?(f.battle.jawPose??gape(f,d,t)):pose(f,t);
    if(!weight)return;
    let pair=this.live.get(f);
    if(!pair){
      let model=this.models.get(d);
      if(!model){
        model=[build(d,false),build(d,true)];
        this.models.set(d,model);
      }
      const root=new THREE.Group(),pivot=new THREE.Group();
      const upper=new THREE.Mesh(model[0],this.material),lower=new THREE.Mesh(model[1],this.material);
      root.name='jaws-'+f.species;upper.name='maxilla';lower.name='mandible';
      root.add(pivot);pivot.add(upper,lower);
      this.scene.add(root);
      pair={root,pivot,upper,lower};

      this.live.set(f,pair);
    }
    const {root,pivot,upper,lower}=pair;
    pair.frame=this.frame;
    root.position.copy(f);
    root.rotation.copy(frame(f));
    root.scale.setScalar(f.span);
    const angle=d.native?0:swing(f);
    pivot.position.copy(hinge(f,d,angle));
    pivot.rotation.y=angle;
    if(d.native){
      lower.rotation.x=open;
      // During the transition let the teeth disappear into the lip itself.
      upper.scale.y=lower.scale.y=.74+.26*weight;
      upper.position.y=d.fang*1.83*(1-weight);
      lower.position.y=-upper.position.y;
    }else if(d.upper){
      lower.rotation.x=d.closed+(d.open-d.closed)*open;
      // Retract the accessory tooth row into the native gums.
      upper.position.y=d.upper[3]*(1-weight);
      lower.position.y=-d.lower[3]*(1-weight);
    }else{
      // Fold into the existing ventral surface as the animal swims off.
      pivot.scale.setScalar(.48+.52*weight);
      pivot.position.y+=.045*(1-weight);
      // A small shark cannot lift its roof through the nose to fit a
      // human-sized arm. Let the mandible take the remaining excursion.
      const bite=Math.asin(min(.44,(d.fang+.03/f.span)/(.93*d.reach)));
      const tilt=rake(f,d);
      const lift=d.round?bite:min(.27,bite);
      upper.rotation.x=-tilt-weight*(lift+.055*open);
      lower.rotation.x=-tilt+weight*(2*bite-lift+.71*open);
    }
  }
  end(){
    for(const [f,pair] of this.live){
      if(pair.frame===this.frame)continue;
      pair.root.removeFromParent();
      this.live.delete(f);
    }
    this.frame++;
  }
  dispose(){
    for(const {root} of this.live.values())root.removeFromParent();
    this.live.clear();
    for(const pair of this.models.values())for(const g of pair)g.dispose();
    this.models.clear();
    this.material.dispose();
  }
}
