// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Close ocean detail, streamed independently of the terrain worker. Only cave
// shells need their own geometry; everything else shares species batches.
import * as THREE from 'three';
import { S, bus } from '../core/state.js';
import { GU, uploadUsed } from './scene.js';
import { CELL, REGIONS, stream, worldPoint, localPoint, vault, roof, soffit, ledgeAt, clearSight, habitat, DISTRICT, escapeCourse } from './ocean-habitat.js';
import { reefShapes, benthicShapes, cavernSkin, ledge, meadow } from './ocean-shapes.js';
import { emitters, lightField } from './ocean-radiance.js';
import { VOLCANO,heatAt,volcanoDistance,recharge } from '../../../shared/ocean-basins.js';
import { ventField } from './vent-volume.js';
import { thermalLift } from './vent-flow.js';
import { macroRock } from './vent-colonies.js';
import { SLOPE } from './slope-fauna.js';
import { SlopeEncounters } from './slope-encounters.js';
import { caveGardens } from './cave-gardens.js';
import { slopeColonies } from './slope-colonies.js';
import { colonies } from './slope-habitat.js';
import { gardenCorals } from './reef-models.js';
import { twilightGarden } from './twilight-garden.js';
import { ReefSolids } from './reef-solids.js';
import { MarineContacts } from './marine-contacts.js';
import { wallDetail } from './carved-wall.js';
import { FishSchool } from './fish-school.js';
import { Passage, warmPodSkins } from './ocean-pods.js';
import { PODS } from './whale-routes.js';
import { Expedition } from './expedition.js';
import { GIANTS, PELAGIC, DEEP_HUNTERS } from './abyss-ecology.js';
import { speciesOf } from '/shared/fish-species.js';
import { shadeFrom, marine } from './reef-light.js';
import { reefMaterial } from './reef-material.js';
import { upgradeReef } from './reef-studio.js';
import { SPECIES, residents, schoolFrame, swimResident } from './ocean-residents.js';

// Preserve the ten original keys, including crab and squid. The giants
// have their own entries; observing one never reveals its smaller cousin.
const names={...SPECIES};
for(const id of PELAGIC)names['fish:'+id]=speciesOf(id).name;
for(const [id,animal] of Object.entries(GIANTS))names['giant:'+id]=animal.name;
for(const [id,animal] of Object.entries(PODS))names['pod:'+id]=animal.name;
for(const [id,animal] of Object.entries(DEEP_HUNTERS))names['den:'+id]=animal.name;
for(const [id,label] of Object.entries(SLOPE))names['slope:'+id]=label;
const total=Object.keys(names).length;
const TAU=Math.PI*2;
const styles={meadow:17,harp:13,vase:13,lily:2,primnoa:13,mussel:13,tunicate:13,pen:2,basket:13,velvet:13,ore:0,tubeworm:2,coral:13,lace:13,pipe:13,shelf:13,brain:13,smoker:11,basalt:0,spire:14,veil:12,bell:15,spring:16,stone:0,ledge:0,polyp:2,ray:4,jelly:5,crab:6,squid:7,streamer:8,shade:9};
const types=[
  ['coral','shelf','pipe','coral','lace','brain','coral','shelf'], ['grass','pipe','shelf','coral','brain','lace','coral','polyp'],
  ['polyp','bell','lace','pipe','shelf'], ['bell','polyp','lace','bell','polyp']
];

function bedLife(s,g) {
  const r=stream(s.id^734), plants=[];
  function add(name,x,y,z,scale,sy=scale,sz=scale,yaw=r()*TAU,detail=false) {
    plants.push({name,x,y,z,scale,sy,sz,yaw,detail,phase:r()*TAU,rate:.72+r()*.57,tint:.78+r()*.41});
  }
  function followSlope(p) {
    // Shear local X and Z to follow the bed, keeping blades rooted on hills.
    const {x,z,scale,sz,yaw}=p;
    const dx=(g.height(x+1,z)-g.height(x-1,z))*.5;
    const dz=(g.height(x,z+1)-g.height(x,z-1))*.5;
    p.dx=scale*(dx*Math.cos(yaw)-dz*Math.sin(yaw));
    p.dz=sz*(dx*Math.sin(yaw)+dz*Math.cos(yaw));
  }
  function shade(x,y,z,sx,sz) {
    add('shade',x,y+.085,z,sx,1,sz,0);
    followSlope(plants.at(-1));
  }
  if(s.levels){
    colonies(s,g,add);
    return plants;
  }
  if(s.buried){
    // Fallen scree, mineral seams and hanging colonies leave a clear
    // middle lane. Keep the deep sinkhole open on each side.
    for(const side of [-1,1]){
      for(let j=0;j<35;j++){
        const u=(s.length+1.4+9*r())*side;
        const v=(s.width+1.4+7*r())*(j%2?1:-1), a=worldPoint(s,u,v);
        const y=g.height(a.x,a.z), k=1.5+r()*3.2;
        add('stone',a.x,y,a.z,k,k*(.8+2*r()),k*.82,s.angle+r());
        if(j%3===0)add('polyp',a.x,y+.42*k,a.z,.81,1.8,.92);
      }
      for(let j=0;j<19;j++){
        const v=(r()-.5)*29, a=worldPoint(s,s.length*side,v);
        const rib=vault(s,s.length*side),y=roof(rib,v),k=1.8+2.5*r();
        add('stone',a.x,y-1.44,a.z,k,k*1.63,k*.81);
        if(j%3===0)add('bell',a.x,y+.33,a.z,1.15,1.86,1.15);
      }
    }
    for(let i=0;i<101;i++){
      const u=(2*r()-1)*s.length, rib=vault(s,u), side=i%2?1:-1;
      const v=(.75+.2*r())*rib.width*side;
      const a=worldPoint(s,u,v),floor=g.height(a.x,a.z), h=soffit(rib,v);
      const k=.41+r()*1.54;
      add('stone',a.x,floor,a.z,k,1.47*k,k);
      if(i%3===0)add('spire',a.x,h+.33,a.z,k*.62,-k*1.89,k*.68);
      if(i%4===0)add('bell',a.x,floor+k,a.z,.7,1.66,.7);
      if(i%5===0)add('polyp',a.x,h-.1,a.z,.68,-1.07,.73);
      if(i%6===0)add('stone',a.x,roof(rib,v),a.z,k,k*.56,k);
    }
    return plants;
  }
  if(s.mega){
    const hot=habitat(s.x,s.z,s.depth)==='Caldera fields';
    for(let i=0;i<78;i++){
      const u=(r()*2-1)*s.length, rib=vault(s,u), side=i%2?1:-1;
      const v=side*(rib.width-.7+r()*1.4), p=worldPoint(s,u,v);
      const bottom=g.height(p.x,p.z);
      const y=soffit(rib,v), size=.68+r()*1.9;
      // Hanging chimneys and luminous veins trace the roof along the clear lane.
      if(i%3===0)add('spire',p.x,y+.52,p.z,size,-(2.7+r()*5),size);
      add('stone',p.x,bottom,p.z,size,2+4*r(),size);
      const ledge=worldPoint(s,u,v*.94);
      const foot=g.height(ledge.x,ledge.z)-.12, head=soffit(rib,v*.94);
      const sy=Math.min(1.74+4*r(),Math.max(.55,head-foot-.75));
      add(hot?'smoker':'spire',ledge.x,foot,ledge.z,size,sy,size);
      if(hot)plants.at(-1).clearance=Math.max(0,head-foot-sy-.15);
      const row=worldPoint(s,u,v*.84);
      add(hot?'basalt':'polyp',row.x,g.height(row.x,row.z)-.05,row.z,.8+r()*.97);
      if(i%3===1){
        const q=worldPoint(s,u,v*.59);
        add('polyp',q.x,soffit(rib,v*.59)+.21,q.z,1.2,-2.13,1.2);
      }
    }
    return plants;
  }
  const biome=habitat(s.x,s.z,s.depth);
  if(biome && !s.cave){
    colonies(s,g,add);
    if(s.vent)add('spring',s.vent.x,s.vent.y-.07,s.vent.z,1.07);
    return plants;
  }
  const l=s.ledge;
  if(l) {
    add('ledge',l.x,l.y,l.z,l.rx,l.height,l.rz,s.angle);
    shade(l.x,l.y,l.z,l.rx*1.72,l.rz*1.94);
    const kinds=types[s.region];
    for(let i=0;i<39;i++){
      const a=i*2.4,d=.97*Math.sqrt(r());
      const X=l.x+Math.cos(a)*d*l.rx*s.cos+Math.sin(a)*d*l.rz*s.sin;
      const Z=l.z+Math.sin(a)*d*l.rz*s.cos-Math.cos(a)*d*l.rx*s.sin;
      const Y=ledgeAt(l,X,Z), k=(i<6?.89:.31)+r()*.48;
      const kind=kinds[Math.floor(r()*kinds.length)];
      // Branches reach up; encrusting boulders and plates hug the wall.
      const growth=kind==='brain'?.68:kind==='pipe'?.8:1;
      add(kind,X,Y-.095,Z,k,Math.min(k*growth,(s.sea-Y-.46)*.59),k,r()*TAU,i>17);
    }
  }
  for (const root of s.roots) {
    const {x,y,z}=root, h=s.sea-y, k=Math.min(root.size,h*.32);
    if(l && ledgeAt(l,x,z)>y) continue;
    shade(x,y,z,k*2.5,k*2.5);
    add('stone',x,y-.09,z,k*1.19,k,k);
    const forest=s.region===1 && r()>.16, kinds=types[s.region];
    if (forest) {
      for(let i=0;i<4;i++) {
        const a=i*2.4, b=k*(.32+r()*.72), w=1.34+1.46*r();
        const X=x+b*Math.cos(a),Z=z+b*Math.sin(a),Y=g.height(X,Z);
        if(s.sea>Y+2)add('kelp',X,Y-.08,Z,w,Math.min(s.sea-Y-1,3+r()*6.5),w,r()*TAU,i>1);
      }
    }
    if(s.region<2)for(let j=0;j<6;j++){
      const a=r()*TAU,b=1.31+r()*1.73,X=x+b*Math.cos(a),Z=z+b*Math.sin(a),Y=g.height(X,Z);
      if(s.sea-Y<1.58)continue;
      if(j<4){
        add('meadow',X,Y-.025,Z,.97+r()*.83,.42+r()*.69,1.28,r()*TAU,j>0);
        followSlope(plants.at(-1));
      }
      else add('stone',X,Y-.06,Z,.14+r()*.84,.34+r()*.46,.43);
    }
    for(let i=0;i<11;i++){
      const a=i*2.4+r()*.8,b=i===0?0:k*(i<5?.47+r()*.46:.97+1.13*r());
      const X=x+b*Math.cos(a),Z=z+b*Math.sin(a),Y=g.height(X,Z);
      if(Math.abs(Y-y)>.87 || s.sea-Y<1.6) continue;
      const mode=kinds[Math.floor(r()*kinds.length)];
      const name=i>6 && s.region<2?'grass':mode;
      const size=Math.min((s.sea-Y-.74)*.58,k*(i===0?1.18:i<5?.54+r()*.36:.36+r()*.72));
      const raised=i===0?.27*k:i<5?.09*k:-.05;
      add(name,X,Y+raised,Z,size,size*(name==='grass'?1.52:1),size,r()*TAU,i>5);
      if(i>5 && i%2===0) add('stone',X,Y-.048,Z,.27+r()*.42,.36,.58,r()*TAU,true);
    }
  }
  if(s.cave) {
    shade(s.x,s.y,s.z,8.46,8.46);
    for (let i=0;i<18;i++) {
      const u=(r()*2-1)*s.length, rib=vault(s,u), side=i%2?1:-1;
      const foot=worldPoint(s,u,side*(rib.edge-.12));
      const size=1.1+r()*.86;
      add('stone',foot.x,g.height(foot.x,foot.z),foot.z,size,2.4+r()*2.1,size);
      const v=(r()*2-1)*4.8, p=worldPoint(s,u,v), y=roof(rib,v);
      if(s.sea-y>1.34) add(i%2?'coral':'shelf',p.x,y-.08,p.z,Math.min(s.sea-y-.6,.6+r()*.52));
      const wall=worldPoint(s,u,side*(rib.width-.15)), Y=g.height(wall.x,wall.z);
      add(i%3?'bell':'polyp',wall.x,Y-.06,wall.z,.64+r()*.62);
      const lip=worldPoint(s,u,side*(rib.width+.38));
      add('stone',lip.x,Y+.35,lip.z,.76,.74+r()*1.6,.78);
      add('shelf',lip.x,Y+1.07+.35*Math.sin(i),lip.z,.67,.56,.71);
      const nv=side*(1.44+r()*.94), tip=worldPoint(s,u,nv);
      add(i%2?'polyp':'bell',tip.x,soffit(rib,nv)+.05,tip.z,.54,-(.38+r()*.43),.54);
    }
    for(const end of [-1,1])for(const side of [-1,1])for(let j=0;j<5;j++){
      const p=worldPoint(s,end*(s.length+.18+r()*.58),side*(3.5+j*.59)), y=g.height(p.x,p.z);
      add('stone',p.x,y,p.z,1.03,1.25+r()*1.83,1.16);
      add(j%2?'polyp':'lace',p.x,y+.49,p.z,.83);
    }
  }
  if(s.vent) {
    const {x,y,z}=s.vent;
    shade(x,y,z,1.83,1.83);
    add('spring',x,y-.07,z,1.07);
    for(let i=0;i<5;i++)add('polyp',x+.77*Math.sin(i*1.26),y-.02,z+.77*Math.cos(i*1.26),.54);
  }
  // Broken limestone apron, at actual bed height. Asymmetric spur clusters
  // connect each shallow pinnacle to its surroundings. Near detail only,
  // after the main planting so seeded habitats keep their original layout.
  if(l && s.region<2){
    for(let i=0;i<15;i++){
      const a=i*2.4+r()*.56,d=1+.37*r();
      const u=Math.cos(a)*d*l.rx,v=Math.sin(a)*d*l.rz;
      const X=l.x+u*l.cos+v*l.sin,Z=l.z+v*l.cos-u*l.sin,Y=g.height(X,Z);
      if(Math.abs(Y-l.y)>1.4 || s.sea-Y<1.78)continue;
      const k=.48+.62*r(), height=(1.4-d)*2.4+.41*r(), yaw=r()*TAU;
      add('stone',X,Y-.04,Z,k,height*1.55,k*.83,yaw,true);
      const size=k*(.53+.29*r());
      const name=i%4===0?'shelf':i%3===0?'lace':'coral';
      add(name,X,Y+.38*height-.06,Z,size,size*(.6+.32*r()),size,yaw+.77,true);
    }
  }
  return plants;
}

const matrix=new THREE.Matrix4(), pose=new THREE.Object3D(), tint=new THREE.Color();
const dir=new THREE.Vector3(), delta=new THREE.Vector3(), frustum=new THREE.Frustum(), sphere=new THREE.Sphere();
class OceanLife {
  constructor(app) {
    this.app=app;
    this.atlas=app.terrain.oceanAtlas;
    this.atlas.solids=new ReefSolids();
    this.contacts=new MarineContacts();
    this.group=new THREE.Group();
    this.group.name='Living ocean'; this.group.visible=false;
    app.stage.scene.add(this.group);
    app.stage.underOnly.push(this.group);
    this.low=app.stage.q.name==='low'; this.high=app.stage.q.name==='high';
    this.range=this.high?51:this.low?33:42;
    this.patches=new Map();
    this.diver={value:new THREE.Vector3()};
    this.key='mvw.diveLog.'+(S.world.worldId||'world');
    this.log=new Set();
    try {
      const seen=JSON.parse(localStorage.getItem(this.key)||'[]');
      this.log=new Set(Object.keys(names).filter(id=>seen.includes(id)));
    } catch { /* anonymous or private browsing */ }
    this.settings();
  }
  fieldGuide(){
    const section=(title,keys,clue)=>({
      title,clue,count:keys.length,seen:keys.filter(k=>this.log.has(k)).map(k=>names[k])
    });
    return [section('Reef residents',Object.keys(SPECIES),'Look under ledges and around bubble springs.'),
      section('Continental slope',Object.keys(SLOPE).map(id=>'slope:'+id),'Look for fins on the drop-offs and tracks on the silt plains.'),
      section('Travellers',PELAGIC.map(id=>'fish:'+id),'Watch the open water above the shelf.'),
      section('Giants',Object.keys(GIANTS).map(id=>'giant:'+id),'Search above the vaults, inside them and on the hot slopes.'),
      section('Whales & dolphins',Object.keys(PODS).map(id=>'pod:'+id),'Watch for spray, then follow the krill arrow. Blue whales and humpbacks feed below the surface.'),
      section('Fault dwellers',Object.keys(DEEP_HUNTERS).map(id=>'den:'+id),'Follow the mineral shelves down through sinkholes. Look for a moving light.')];
  }
  settings(){
    try { this.level=localStorage.getItem('mvw.wildlife')||'normal'; } catch { this.level='normal'; }
  }
  prepare() {
    this.buildReef();
    this.school=new FishSchool();
    this.slope=new SlopeEncounters(this);
    this.expedition=new Expedition(this);
    this.passage=new Passage(this);
  }
  // Build immutable shapes behind the loading cover. These zero-count
  // batches also participate in the stage's parallel shader warmup. No
  // local population, dive gear or marine simulation until actual entry.
  buildReef() {
    if(this.batches)return;
    this.batches={}; this.materials=[];
    const shapes={...reefShapes(this.low),...slopeColonies(this.low),...caveGardens(this.low)};
    if(!this.low)for(const [key,g] of Object.entries({...slopeColonies(true),...caveGardens(true)}))shapes[key+'Lite']=g;
    for(const [key,g] of Object.entries(gardenCorals(false,true)))shapes[key+'Lite']=g;
    if(!this.low){
      for(const [key,g] of Object.entries(benthicShapes(true)))shapes[key+'Lite']=g;
      const macro={meadow:meadow(false,true),...macroRock(),...twilightGarden(false,true),...gardenCorals(true)};
      for(const [key,g] of Object.entries(macro))shapes[key+'Macro']=g;
    }
    if(this.high)shapes.ledgeMacro=ledge(false,true);
    shapes.shade=new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2);
    for(const [name,g] of Object.entries(shapes)) {
      if(!g.attributes.color) {
        g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
        g.setAttribute('shape',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
      }
      const style=styles[name.replace(/(Lite|Macro)$/,'')]??(SPECIES[name]?3:1);
      const mat=this.materials[style]??=reefMaterial(this.app.terrain.params.seaLevel,style,this.diver);
      const cap=name.endsWith('Macro')?96:name==='stone'||name.startsWith('grass')?640:SPECIES[name]&&style!==3?100:320;
      const batch=this.batches[name]=new THREE.InstancedMesh(g,mat,cap);
      batch.name='Reef / '+name; batch.frustumCulled=false;
      batch.setColorAt(0,tint); batch.count=0;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.instanceColor.setUsage(THREE.DynamicDrawUsage);
      if(name==='shade')batch.renderOrder=-1;
      this.group.add(batch);
    }
  }
  put(name,x,y,z,w,h,d,yaw,pitch,phase,rate,k,slope,roll=0,fish=null) {
    const mesh=this.batches[name];
    if(mesh.count>=mesh.instanceMatrix.count)return;
    pose.position.set(x,y,z); pose.rotation.set(pitch,yaw,roll,'YXZ'); pose.scale.set(w,h,d); pose.updateMatrix();
    if(slope){pose.matrix.elements[1]=slope.dx; pose.matrix.elements[9]=slope.dz;}
    mesh.setMatrixAt(mesh.count,pose.matrix);
    mesh.geometry.attributes.response?.setXY(mesh.count,fish?.bend??0,fish?.bite??0);
    // Reef shaders run off the scene clock. Hold the individual at its
    // last stroke without changing the clock of an entire instanced shoal.
    if(fish?.battle?.dead){
      phase+=rate*fish.battle.deathAt;
      rate=0;
    }
    mesh.setColorAt(mesh.count++,tint.setRGB(phase,rate,k));
    return true;
  }
  release(p) {
    this.slope.release(p);
    this.atlas.solids.remove(p);
    p.wall?.dispose();
    if(p.shell){ this.group.remove(p.shell); p.shell.geometry.dispose(); }
  }
  stream(eye) {
    const atlas=this.atlas;
    atlas.solids.terrain(this.app.terrain);
    if(this.ground!==atlas.terrain.ground) {
      for(const p of this.patches.values())this.release(p);
      this.slope.absent.clear();
      this.patches.clear(); this.next=null; this.ground=atlas.terrain.ground;
      for(const mat of this.materials)if(mat)mat.uniforms.sea.value=atlas.terrain.params.seaLevel;
    }
    if(!this.next || (this.x-eye.x)**2+(this.z-eye.z)**2>12) {
      this.x=eye.x; this.z=eye.z;
      this.next=[];
      for(const [key,p] of this.patches)if((p.site.x-eye.x)**2+(p.site.z-eye.z)**2>(this.range+(p.site.mega?55:19))**2){
        this.release(p); this.patches.delete(key);
      }
      const a=Math.floor(eye.x/CELL), b=Math.floor(eye.z/CELL);
      for(let i=a-3;i<=a+3;i++)for(let j=b-3;j<=b+3;j++) {
        const d=((i+.5)*CELL-eye.x)**2+((j+.5)*CELL-eye.z)**2, key=i+','+j;
        if(d<(this.range+13)**2 && !this.patches.has(key))this.next.push({i,j,d,key});
      }
      // Giant roofs enter the stream before their mouths are visible.
      const ci=Math.round(eye.x/DISTRICT), cj=Math.round(eye.z/DISTRICT);
      for(let i=ci-1;i<=ci+1;i++)for(let j=cj-1;j<=cj+1;j++){
        const d=(i*DISTRICT-eye.x)**2+(j*DISTRICT-eye.z)**2,key='vault:'+i+','+j;
        if(d<(this.range+47)**2 && !this.patches.has(key))this.next.push({i,j,key,d:d*.15,mega:true});
      }
      const fi=Math.floor(eye.x/DISTRICT),fj=Math.floor(eye.z/DISTRICT);
      for(let i=fi-1;i<=fi+1;i++)for(let j=fj-1;j<=fj+1;j++){
        const d=((i+.5)*DISTRICT-eye.x)**2+((j+.5)*DISTRICT-eye.z)**2,key='fault:'+i+','+j;
        if(d<(this.range+42)**2 && !this.patches.has(key))this.next.push({i,j,key,d:d*.1,buried:true,mega:true});
      }
      this.next.sort((a,b)=>b.d-a.d);
    }
    for(let n=0;n<2 && this.next.length;n++){
      const {i,j,key,mega,buried}=this.next.pop(), site=buried?atlas.fault(i,j):mega?atlas.deep(i,j):atlas.site(i,j);
      if(!site)continue;
      const data={site,plants:bedLife(site,this.ground),pod:mega?null:residents(site)};
      data.grove=data.plants.filter(q=>q.name==='veil');
      data.mouths=data.plants.filter(q=>q.name==='smoker');
      if(site.levels)for(const q of data.mouths){
        const roof=atlas.section(q.x,q.z);
        if(roof)q.clearance=Math.max(.25,roof.ceiling-q.y-q.sy-.46);
      }
      if(!mega && site.depth>300 && Math.floor(VOLCANO.x/CELL)===i && Math.floor(VOLCANO.z/CELL)===j){
        const {x,z}=VOLCANO,y=this.ground.height(x,z);
        if(heatAt(x,z,site.sea-y)>.5){
          // Single carrier cell. The caldera itself is part of the ground.
          data.mouths.push({name:'throat',volcano:true,x,z,y,scale:7,sy:.53,phase:1.54});
        }
      }
      if(!mega && site.depth>292){
        data.seeps=[];
        for(let n=0;n<22;n++){
          const x=20*(i+((n*.754877666+.27)%1)),z=20*(j+((n*.569840296+.36)%1));
          const y=this.ground.height(x,z),heat=heatAt(x,z,site.sea-y);
          if(heat>.32 && (volcanoDistance(x,z)<42 || recharge(x,z)<.48) && !atlas.section(x,z))data.seeps.push({x,y,z,heat,phase:n+3+Math.cos(x+z)});
        }
      }
      data.lights=emitters(data.plants.concat(data.mouths.filter(q=>q.volcano)));
      if(site.cave){
        const shell=data.shell=new THREE.Mesh(cavernSkin(site),this.materials[0]);
        shell.name=site.variant||(buried?'Fault chamber':mega?'Cathedral':'Tidal vault');shell.position.set(site.x,site.y,site.z);shell.rotation.y=site.angle;
        this.group.add(shell);
      }
      atlas.solids.plant(data,this.batches);
      this.patches.set(key,data);
    }
  }
  updraft(x,y,z) {
    let strength=0;
    for(const patch of this.patches.values()){
      for(const q of patch.mouths)strength=Math.max(strength,thermalLift(q,x,y,z,this.flowTime));
    }
    return strength;
  }
  guide(p,cam,dt,t,animal) {
    const hud=this.hud??=document.querySelector('#phud .ocean-log');
    if(!hud)return;
    const sounding=p?.active && p.swim && !p.diving && p.kit?.boost>1;
    if((!p?.diving && !sounding) || p.wet?.kind!=='sea'){
      if(hud.textContent)hud.textContent='';
      this.notice=null; this.focus=null;
      return;
    }
    const here=this.atlas.at(p.x,p.z), inside=this.atlas.section(p.x,p.z);
    let near=Infinity,cave,air=Infinity,vent;
    for(const {site:s} of this.patches.values()){
      if(s.cave){
        const d=Math.hypot(s.x-p.x,s.z-p.z);
        if(d<near){near=d;cave=s;}
      }
      if(s.vent){
        const d=Math.hypot(s.vent.x-p.x,s.vent.z-p.z);
        if(d<air){air=d;vent=s.vent;}
      }
    }
    function bearing(q){
      const x=q.x-p.x,z=q.z-p.z;
      const turn=Math.atan2(dir.x*z-dir.z*x,dir.x*x+dir.z*z);
      return ['↑','↗','→','↘','↓','↙','←','↖'][(8+Math.round(4*turn/Math.PI))%8];
    }
    const entrance=s=>{
      const side=Math.sign((p.x-s.x)*s.sin+(p.z-s.z)*s.cos||1);
      const distance=q=>(q.x-p.x)**2+(q.z-p.z)**2;
      const goal=s.entries?.length ? s.entries.reduce((a,b)=>distance(a)<=distance(b)?a:b) :
        worldPoint(s,side*(s.length+2),0);
      const dist=Math.ceil(Math.sqrt(distance(goal)));
      const metres=Math.round(goal.depth??(s.sea-(s.levels || s.buried?this.ground.height(goal.x,goal.z):s.base)-4));
      return (goal.shaft?'Skylight ':s.buried?'Sinkhole ':s.incised?'Passage ':'Vault ')+(dist>3?bearing(goal)+' '+dist+' m · ':'')+metres+' m deep';
    };
    const bank=this.level!=='off' && this.passage.krill.nearest?.center;
    const krill=()=> 'Krill '+bearing(bank)+' '+Math.ceil(Math.hypot(bank.x-p.x,bank.z-p.z))+' m · '+
      Math.round(this.app.terrain.params.seaLevel-bank.y)+' m deep';
    if(sounding){
      this.notice=null;this.focus=null;
      const depth=Math.round(this.app.terrain.params.seaLevel-this.ground.height(p.x,p.z));
      const pod=this.level!=='off' && this.passage.contact;
      const ping=bank ? krill() : cave?.mega ? entrance(cave) : pod ?
        (pod.length>12?'Whale':'Pod')+' '+bearing(pod)+' '+Math.round(pod.distance)+' m · '+Math.max(0,Math.round(this.app.terrain.params.seaLevel-pod.y))+' m deep' :
        'Bottom '+Math.max(0,depth)+' m';
      if(hud.textContent!==ping)hud.textContent=ping;
      return;
    }
    const id=this.expedition.sighting || (animal && clearSight(this.atlas,cam.position,animal) ? animal.name : null);
    if(id && id===this.focus)this.focusTime+=dt;
    else {this.focus=id; this.focusTime=0;}
    if (id && this.focusTime>.34 && !this.log.has(id)) {
      this.log.add(id);
      try{ localStorage.setItem(this.key,JSON.stringify([...this.log])); }catch{}
      this.notice={text:names[id]+' · '+this.log.size+'/'+total,time:t};
    }
    let hint='';
    if (p.surfacing) hint=inside && p.y<inside.top?'Following exit':'';
    else if (this.expedition.warning)hint=this.expedition.warning;
    else if (p.kit && p.depth>p.kit.limit-4)hint='Pressure · '+p.kit.limit+' m limit';
    else if (p.refilling)hint='Bubbles · Air +';
    else if (vent && (air<5 || p.airLeft<12 && air<17))
      hint='Air '+bearing(vent)+' '+Math.ceil(air)+' m'+(p.y+1>vent.y+vent.rise?' · Below':'');
    else if (this.notice && t-this.notice.time<2.2 && !this.expedition.target)hint=this.notice.text;
    else if (this.expedition.label)hint=this.expedition.label;
    else if (animal && id && this.focusTime>.22)hint=names[id]+' · '+animal.action;
    else if (inside && p.y<inside.ceiling) {
      const course=escapeCourse(inside,p.y);
      const exit=course?{x:p.x+course.x,z:p.z+course.z}:
        worldPoint(inside.site,Math.sign(inside.u||1)*(inside.site.length+1.3),0);
      hint=(inside.site.variant||(inside.site.buried?'Fault chamber':inside.site.incised?'Galleries':inside.site.mega?'Cathedral':'Tidal vault'))+' · Exit '+bearing(exit);
    }
    else if (p.depth>270 && volcanoDistance(p.x,p.z)<45 && heatAt(p.x,p.z,this.app.terrain.params.seaLevel-this.ground.height(p.x,p.z))>.3)
      hint='Cinder Crown · Active crater';
    else if (bank && Math.abs(p.y-bank.y)<32)hint=krill();
    else if (cave?.mega && near<64 && p.depth>24 && Math.abs(cave.depth-p.depth)<53)hint=entrance(cave);
    else if (cave && !cave.mega && near<50)hint='Cavern '+bearing(cave)+' '+Math.ceil(near)+' m';
    else if(p.depth>16)hint=habitat(p.x,p.z,here && Math.abs(here.depth-p.depth)<12?here.depth:p.depth)||'Shelf edge';
    else if (here)hint=REGIONS[here.region]+' · '+this.log.size+'/'+total;
    if(hud.textContent!==hint) hud.textContent=hint;
  }
  update(dt,now) {
    const {stage,player:p,terrain:T}=this.app, cam=stage.camera, eye=cam.position;
    const active=!!T.ground && (stage.under?.kind==='sea' || p?.active && p.swim && p.wet?.kind==='sea'
      || !stage.under && eye.y<T.params.seaLevel+8 && T.ground.water(eye.x,eye.z)?.kind==='sea');
    this.group.visible=!!active;
    const canopy=stage.atmosphere?.canopy;
    if(canopy && !active)canopy.active=false;
    if(this.passage)this.passage.pool.group.visible=false;
    shadeFrom(null);
    if(!active){
      ventField([],this.low);
      for(const p of this.patches.values())if(p.wall){p.wall.dispose();p.wall=p.wallEye=null;}
      stage.kelpCover=0;
      marine.uLamp.value=0;
      lightField(null,eye,0,0);
      this.slope?.hide();
      if(this.expedition)this.expedition.target=null;
      if(this.hud?.textContent)this.hud.textContent='';
      return;
    }
    if(!this.school)this.prepare();
    if(stage.under?.kind==='sea' && this.level!=='off' && !this.atlasRequested){
      this.atlasRequested=true;
      upgradeReef(this).catch(e=>console.warn('Reef detail unavailable; retaining local meshes.',e));
    }
    this.stream(eye);
    for(const id of [0,11])this.materials[id]?.uniforms.uCarveEye.value.copy(eye);
    const view=stage.under?.kind==='sea', range=view?this.range:24;
    for(const patch of this.patches.values()){
      if(!patch.shell)continue;
      if(view)wallDetail(patch,eye,this.high);
      else if(patch.wall){patch.wall.dispose();patch.wall=null;patch.wallEye=null;}
    }
    const diver=p?.active && p.swim && p.wet?.kind==='sea'?{x:p.x,y:p.y+.98,z:p.z,speed:Math.hypot(p.speed||0,p.subSpeed||0)}:null;
    if (diver) this.diver.value.copy(diver); else this.diver.value.set(0,1e6,0);
    cam.getWorldDirection(dir);
    canopy?.begin(eye,dir,marine.uWetSun.value,stage.under);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const t=now/1000,day=GU.uDay.value;
    this.flowTime=t;
    lightField(view?this.patches:null,eye,day,t);
    // A canopy extends beyond its source cell, including across the
    // border between a bank and a grove. Use actual frond positions.
    let cover=0;
    if(view)for(const patch of this.patches.values())for(const q of patch.grove){
      const y=Math.max(0,Math.abs(q.y+.5*q.sy-eye.y)-q.sy*.5);
      const d=(q.x-eye.x)**2+y*y+(q.z-eye.z)**2;
      cover=Math.max(cover,1-THREE.MathUtils.smoothstep(d,16,292));
    }
    stage.kelpCover=cover;
    let score=Infinity, animal, nearest=46**2;
    if(this.level==='off')this.school.clear();
    else this.school.sense(t,this.atlas,this.low);
    this.expedition.update(eye,dir,diver,dt,t,view);
    const torch=this.expedition.lamp.shadows;
    for(const mesh of Object.values(this.batches))mesh.count=0;
    if(this.level!=='off')animal=this.passage.update(eye,dir,diver,dt,t,view);
    animal=this.slope.update(eye,dir,diver,t,dt,day,view,frustum)??animal;
    for(const data of this.patches.values()){
      const {site:s,plants,pod,shell}=data;
      const d2=(s.x-eye.x)**2+(s.z-eye.z)**2;
      const local=d2<(range+(s.mega?47:11))**2;
      if(shell) {
        shell.visible=local && (view || s.depth<14);
        if (shell.visible && d2<nearest){shadeFrom(s);nearest=d2;}
      }
      if(!local && !pod?.members.some(m=>m.battle?.pose))continue;
      sphere.center.set(s.x,s.y+6,s.z);sphere.radius=s.mega?64:s.depth>=17?29:18;
      const inView=frustum.intersectsSphere(sphere);
      const inLight=canopy?.active && canopy.frustum.intersectsSphere(sphere);
      const inBeam=torch.active && torch.frustum.intersectsSphere(sphere);
      if(inView || inLight || inBeam){
        for(const q of plants){
          const d=(q.x-eye.x)**2+(q.y-eye.y)**2+(q.z-eye.z)**2;
          if(d>range*range || q.detail && d>(this.high?25:this.low?12:18)**2)continue;
          sphere.center.copy(q); sphere.radius=Math.max(1.7,Math.abs(q.sy)*1.12,q.scale*1.8);
          const seen=inView && frustum.intersectsSphere(sphere);
          const casts=inLight && q.name!=='shade' && canopy.frustum.intersectsSphere(sphere);
          const lit=inBeam && q.name!=='shade' && torch.frustum.intersectsSphere(sphere);
          if(!seen && !casts && !lit)continue;
          const k=Math.min(1,(range-Math.sqrt(d))*.27);
          // Use distance to the stem, not its root: tall leaves can brush
          // the camera when their holdfast is twenty metres below it.
          const dy=Math.max(0,Math.abs(q.y+.5*q.sy-eye.y)-.5*Math.abs(q.sy));
          const range2=(q.x-eye.x)**2+dy*dy+(q.z-eye.z)**2;
          const span=Math.min(1.4,Math.max(.32,Math.abs(q.sy)*.37,q.scale));
          const radius=q.name==='ledge'?10.5:(this.high?6.6:3.65)*span;
          const near=this.batches[q.name+'Macro'];
          q.close=!!near && range2<(radius*(q.close?1.16:1))**2;
          const lite=this.batches[q.name+'Lite'];
          const distant=range2>(this.high?19:this.low?8.5:13)**2 && lite;
          const name=q.close && near.count<near.instanceMatrix.count?q.name+'Macro':distant?q.name+'Lite':q.name;
          if(casts){
            // Never draw macro detail twice. Preserve nearby silhouettes
            // and the blade deformation, trim distant sub-texel sprigs.
            const tall=q.name==='veil' || q.name==='kelp';
            const large=tall || q.sy>1.13 || q.scale>1.15 || q.name==='ledge';
            const nearLight=range2<(this.high?7:4)**2;
            if(large || nearLight || (!this.low && q.scale>.48))
              canopy.cast(nearLight||!lite?this.batches[q.name]:lite,q,k);
          }
          if(lit){
            const caster=q.close && styles[q.name]===0 ? this.batches[name] :
              range2<36 || !lite ? this.batches[q.name] : lite;
            torch.cast(caster,q,k);
          }
          if(!seen)continue;
          this.put(name,q.x,q.y,q.z,q.scale*k,q.sy*k,q.sz*k,q.yaw,0,q.phase,q.rate,q.tint,q.dx!=null?q:null);
          if(view && d<14**2 && (q.name==='kelp'||q.name==='grass'||q.name==='veil'))
            stage.bubbles?.seep(q,t,T.params.seaLevel,Math.sqrt(d),day);
        }
      }
      if(s.vent && d2<28**2)stage.bubbles?.spring(s.vent,t,T.params.seaLevel);
      if(s.mega || this.level==='off')continue;
      const distant=d2>(range+6)**2;
      if(distant && !pod.members.some(m=>m.battle?.pose))continue;
      const f=schoolFrame(pod,t,day);
      for(const m of pod.members) {
        if(!m.battle?.pose && (distant || (this.level==='fewer'||this.low)&&m.i%2))continue;
        if(!swimResident(m,pod,f,t,dt,diver,this.atlas,this.school))continue;
        delta.set(m.x-eye.x,m.y-eye.y,m.z-eye.z);
        const d=delta.length();
        if(d>range || !m.battle?.pose && d<.19) continue;
        sphere.center.copy(m);sphere.radius=m.scale*1.34;
        if(!m.battle?.pose && !frustum.intersectsSphere(sphere))continue;
        const size=m.battle?.pose?m.scale:m.scale*Math.min(m.fade??1,(range-d)*.32,(d-.19)*2.54);
        // Distant members keep their paint and motion but shed small anatomy.
        const limit=(this.low?9:this.high?18:13)*Math.min(1.7,m.scale);
        m.close=d<limit*(m.close?1.12:1);
        const name=this.painted && !m.close ? m.name+'Far' : m.name;
        if(this.put(name,m.x,m.y,m.z,size,size,size,m.yaw,m.pitch,m.phase+(m.extra??0),m.beat,
          this.painted?m.effort:1,null,m.bank,m))m.drawn=t;
        if(view && diver && d<9 && (m.x-diver.x)**2+(m.y-diver.y)**2+(m.z-diver.z)**2<8**2) {
          const aim=delta.dot(dir)/d;
          const cost=1-aim+.005*d;
          if(aim>.966 && cost<score){score=cost; animal=m;}
        }
      }
    }
    for(const mesh of Object.values(this.batches)){
      mesh.visible=mesh.count>0;
      if(mesh.geometry.attributes.response)uploadUsed(mesh.geometry.attributes.response,mesh.count);
      uploadUsed(mesh.instanceMatrix,mesh.count);uploadUsed(mesh.instanceColor,mesh.count);
    }
    torch.finish(stage.renderer);
    this.guide(p,cam,dt,t,animal);
  }
}

export function init(app){
  if(!app.terrain)return;
  const life=app.oceanLife=new OceanLife(app);
  bus.on('display',k=>{if(k==='wildlife')life.settings();});
  bus.on('render:prepare',out=>{
    life.buildReef();
    warmPodSkins(out);
    // The non-instanced cave shell shares the rock shader.
    out.draw.push(new THREE.Mesh(new THREE.PlaneGeometry(),life.materials[0]));
  });
  bus.on('frame',(dt,now)=>life.update(dt,now));
  // All three wildlife passes and their skeleton matrices are now current.
  bus.on('postframe',(_,now)=>life.contacts.update(life,now/1000));
}
