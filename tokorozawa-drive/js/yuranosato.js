import * as T from '../vendor/r188/three.module.min.js';
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import { batch,tree } from './rural-art.js?v=41';
import { shadeTexture,contactTexture } from './rural-flora.js?v=41';
import { randomStream } from './rural-site.js?v=41';
import { ROAD,YURA_SPEC,world,house,frame,bays,signs,yuraPlantingIsBlocked } from './yura-site.js?v=47';
import { lettering,tileMap,lampMap } from './yura-art.js?v=46';
import { architecture } from './yura-house.js?v=48';
import { createInteriorWindowBatch, interiorWindowMode } from './interior-windows.js?v=48';

const {PI,cos,sin}=Math;
const sides=[-1,1];
const parked=bays.filter(b=>b.car);
const paints=['#e4e2d7','#424a56','#50728a','#e7e5e0','#292930','#9f3831','#b2b4ba'];

// Reuse the same licensed car as the town. One set of shared meshes for the entire lot.
function vehicles(group,ground) {
  new GLTFLoader().load(new URL('../assets/models/sedan_cc0.glb',import.meta.url).href,({scene})=>{
    scene.updateMatrixWorld(true);
    const floor=new T.Box3().setFromObject(scene).min.y;
    const transform=new T.Object3D(), color=new T.Color();
    scene.traverse(child=>{
      if(!child.isMesh)return;
      const g=child.geometry,mat=child.material;
      if(!group.parent){g.dispose();mat.dispose();return;}
      const cars=new T.InstancedMesh(g,mat,parked.length);
      const body=mat.name==='Blue';
      if(body){mat.color.set('white');mat.metalness=.42;mat.roughness=.28;}
      if(mat.name==='Windows'){mat.color.set('#243341');mat.roughness=.18;}
      if(mat.name==='Black')mat.color.set('#141415');
      parked.forEach(({u,d,angle},i)=>{
        transform.position.set(u,ground(u,d)+.049-floor,-d);
        transform.rotation.y=angle+(i%3?0:PI);
        transform.scale.set(1,1+(i%5===0 ? .17 : 0),1);
        transform.updateMatrix();
        cars.setMatrixAt(i,transform.matrix.multiply(child.matrixWorld));
        if(body)cars.setColorAt(i,color.set(paints[i%paints.length]));
      });
      cars.name='yura-parked-'+mat.name;
      group.add(cars);
    });
  });
}

function build(parent,sample,pbr) {
  const group=new T.Group();
  group.name='tokorozawa-yuranosato';
  group.position.set(ROAD.x,0,ROAD.z);
  group.rotation.y=ROAD.yaw-PI/2;
  parent.add(group);
  function ground(u,d){
    const {x,z}=world(u,d);
    return sample(x,z);
  }
  // Each factory group owns its materials. Existing MatSynth and Poly Haven maps remain shared.
  const solid=batch(),tiles=batch(),wood=batch(),cloth=batch(),lit=batch(),halos=batch();
  const yard=batch(),stone=batch(),shadow=batch(),leaves=batch(),shade=batch(),bushes=batch();
  const contact=batch();
  const {map,uv}=lettering();
  const rng=randomStream(604072);
  function point(f,level){
    return (x,y,z)=>{
      const [u,d]=f(x,z);
      return [u,y+(level??ground(u,d)),-d];
    };
  }
  const p=point(frame(0,0));
  function box(pt,x,y,z,w,h,d,col,slot=solid){
    const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,l=y-h/2,t=y+h/2;
    const A=pt(a,l,c),B=pt(b,l,c),C=pt(b,l,e),D=pt(a,l,e);
    const E=pt(a,t,c),F=pt(b,t,c),G=pt(b,t,e),H=pt(a,t,e);
    const uv=[0,0,Math.max(.42,w/2),h/2];
    slot.quad(A,B,F,E,col,.88,1,uv);
    slot.quad(B,C,G,F,col,.56,.7);
    slot.quad(C,D,H,G,col,.6,.78,uv);
    slot.quad(D,A,E,H,col,.74,.91);
    slot.quad(E,F,G,H,col,1.16);
    slot.quad(A,B,C,D,col,.35);
  }
  function card(slot,pt,x,y,z,w,h,tint,tile){
    slot.quad(pt(x-w/2,y,z),pt(x+w/2,y,z),pt(x+w/2,y+h,z),pt(x-w/2,y+h,z),tint,1,1,tile);
  }
  const sign=(pt,key,x,y,z,w,h)=>card(cloth,pt,x,y,z,w,h,'#fff',uv[key]);
  const glow=(pt,x,y,z,w,h)=>card(halos,pt,x,y-h/2,z,w,h,'#ffb45d');
  function lantern(pt,x,y,z) {
    box(pt,x,y,z,.26,.82,.21,'#493322');
    box(pt,x,y,z-.025,.207,.706,.232,'#fff4d5',lit);
    for(const i of sides)box(pt,x+i*.11,y,z-.14,.026,.76,.036,'#8c5a30');
    glow(pt,x,y,z-.17,2.5,2.8);
  }
  function pad(slot,pt,x,z,w,d,y,col,repeat=0){
    slot.quad(pt(x-w/2,y,z-d/2),pt(x+w/2,y,z-d/2),pt(x+w/2,y,z+d/2),pt(x-w/2,y,z+d/2),
      col,1,1,repeat?[0,0,w/repeat,d/repeat]:undefined);
  }
  function shrub(u,d,r,h,lift=0,tone){
    const y=ground(u,d)+.04;
    const tint=tone||['#367338','#497222','#5e812e','#1c5938','#6f9432'][Math.floor(rng()*5)];
    if(yuraPlantingIsBlocked(u,d,r)){
      // Keep the downstream geometry stable when this shrub is clipped out.
      for(let i=0;i<66;i++)rng();
      return;
    }
    const verts=[];
    for(let k=0;k<=5;k++){
      const v=k/5;
      const row=[];
      const radius=r*Math.pow(Math.max(0,cos((v-.25)*PI/1.5)),.52);
      for(let i=0;i<=10;i++){
        const a=i*PI/5,R=radius*(.976+.023*sin(3*a+u+v*4));
        const gain=(.37+.95*v)*(.94+.21*sin(a)+.15*rng());
        const id=bushes.pt([u+R*cos(a),y+lift+h*(1-(1-v)**1.45),-d+R*sin(a)],tint,gain,i/10,v);
        if(k&&i)bushes.face(verts[k-1][i-1],verts[k-1][i],id,row[i-1]);
        row.push(id);
      }
      verts.push(row);
    }
    if(!lift)pad(shade,p,u,d,r*2.86,r*2.86,.074,'white');
  }
  function plant(u,d,h,type=1){
    tree(leaves,u,ground(u,d)-.08,-d,h,type,'#c6daca',rng()*PI);
    pad(shade,p,u,d,h*.88,h*.91,.073,'white');
  }

  // The two parking aisles diverge around the planted central island.
  for(let u=-64;u<80;u+=4)for(let d=5;d<86;d+=4){
    if(u>64 && d>14 || u>44 && d>42 || u>25 && d>60)continue;
    const asphalt=(u>-51 && d<25) || (u>-28 && d<49 && u+.38*d<71) || (u>=4 && u<33 && d<57);
    pad(asphalt?yard:solid,p,u+2,d+2,4,4,asphalt ? .018 : .005,asphalt?'#c0bab7':'#5f762d',5);
  }
  // Follow the bends at the edge of the eight-metre carriageway.
  const verge=u=>3.95+(u<0 ? .018 : -.039)*u-.015*Math.max(0,u-44);
  for(let i=-63;i<76;i+=2) {
    const d=i<0?5.2+i*.018:5.2-i*.039;
    const front=u=>p(u,.031,verge(u));
    const back=u=>p(u,.029,verge(u)+5.4);
    if(i<68)yard.quad(front(i-1),front(i+1),back(i+1),back(i-1),'#c0bab7',1,1,[0,0,.4,1.08]);
    if(i>=-4 && i<7)continue;
    if(i>=62)continue;
    box(p,i,.086,d+1.01,2,.18,2.05,'#c0b9aa',stone);
    if(i%4!==1)shrub(i,d+1.12,.94,.57+rng()*.19);
  }
  for(const {u,d,angle,car} of bays) {
    const q=point(frame(u,d,angle));
    for(const k of sides) {
      pad(solid,q,1.247*k,0,.081,5.15,.046,'#f6f1db');
      box(q,k*.63,.092,1.82,.53,.155,.19,'#aca695',stone);
    }
    pad(solid,q,0,2.54,2.57,.075,.046,'#f4f1dd');
    if(car)pad(shadow,q,0,0,2.7,5.41,.059,'white');
  }
  for(let j=0;j<9;j++)pad(solid,p,1.9,7.65+j*.64,5.8,.32,.052,'#efe9d2');
  for(let i=0;i<18;i++){
    const u=17+i*1.33,d=23.4+.05*i;
    shrub(u,d,.91,.46+rng()*.45);
    if(i<9)shrub(u,d+1.9,1.32,.77+rng()*.62);
  }
  // Preserve the opening between the two pylon signs.
  signs.forEach(([u,d,a],i)=>{
    const q=point(frame(u,d,a),ground(u,d));
    for(const k of sides)box(q,k*.85,1.97,0,.194,4.07,.27,'#362824');
    box(q,0,2.7,0,1.7,2.45,.23,'#3c2f29');
    box(q,0,4.06,0,2.19,.17,.79,'#281d1a');
    box(q,0,4.18,0,2.31,.087,.85,'#5e5346');
    sign(q,i?'left':'right',0,1.53,-.123,1.51,2.31);
    const rev=(x,y,z)=>q(-x,y,-z);
    sign(rev,i?'right':'left',0,1.53,-.123,1.51,2.31);
    for(const k of sides)shrub(u+k*.52,d,.73,.86);
    glow(q,0,3.42,-.16,2.06,2.04);
  });
  const curb=u=>5.83+(u<0 ? .018 : -.039)*u;
  for(const u of [-50,-27,9,36,60]){
    const d=curb(u);
    solid.rod(p(u,.07,d),p(u,5.73,d),.076,'#594f44',.058,7);
    box(p,u,5.78,d,.67,.15,.74,'#625d56');
    box(p,u,5.67,d,.57,.075,.66,'#ffe3a2',lit);
    glow(p,u,5.68,d,2.8,2.3);
  }
  // Grey utility poles and a shallow catenary run along the lot edge.
  for(let i=0;i<4;i++){
    const u=-55+i*37,d=curb(u);
    solid.rod(p(u,-.2,d),p(u,10.65,d),.182,'#918e84',.118,8);
    for(const y of [8.61,10])box(p,u,y,d,.115,.1,2.16,'#4e5050');
    if(i===3)continue;
    for(const [h,off] of [[10.17,-.94],[10.17,0],[10.17,.94],[8.68,-.67],[7.23,.36]]){
      const wire=t=>p(u+t*37,h-.51*sin(PI*t),d+off+t*(curb(u+37)-d));
      for(let j=0;j<10;j++)solid.rod(wire(j/10),wire((j+1)/10),.017,'#282829',.017,3);
    }
  }
  for(let i=0;i<102;i++){
    const u=-68+104*rng(),d=74+rng()*23;
    plant(u,d,14+13*rng(),i%2);
  }
  for(let i=0;i<43;i++)plant(-58-rng()*13,9+rng()*69,10+12*rng(),i%2);
  for(let i=0;i<26;i++)plant(23+rng()*16,59+rng()*25,11+10*rng(),i%2);
  for(const [u,d,h] of [[-50,29,18],[-44,24,14],[-23,5.82,12],[-12.5,21.5,8.6],
    [20,26,6],[26,26,7],[48,27,9],[64,20,7],[-55,12,18],[-45,47,20]])plant(u,d,h);
  for(let i=0;i<26;i++)plant(43+i*1.61,52-i*.31+5*rng(),10+10*rng(),i%2);
  for(let i=0;i<13;i++)plant(75+7*rng(),9+i*2.9,8+9*rng(),i%2);
  for(let i=0;i<35;i++)shrub(25+i*1.52,54-i*.28,1.82,1.37+rng()*.96);
  for(let i=0;i<18;i++)shrub(...house(-20.6,8.5+i*1.44),1.07,.81+rng()*.53);
  for(let i=0;i<10;i++)shrub(...house(-17.8+i*1.29,5.28),1.01,.87+rng()*.57);
  for(let i=0;i<6;i++)shrub(...house(10+i*1.45,.16),.97,.84);

  // A bamboo screen, slim ringed trunks and granite at the western edge of the forecourt.
  const court=point(house);
  // Low curb, path and two reserved parking markings beside the covered entrance.
  box(court,-5.78,.065,-.28,3.76,.14,2.08,'#c8c4b8',stone);
  box(court,-5.77,.147,-.28,3.52,.046,1.84,'#776449');
  for(const x of [-8.2,-5.43,-2.66]){
    pad(solid,court,x,-5.01,.09,4.98,.052,'#fff4d2');
    if(x< -3)for(const k of sides)box(court,x+1.39+k*.61,.099,-2.74,.49,.137,.19,'#c0bdaf',stone);
  }
  pad(solid,court,-5.42,-2.52,5.63,.085,.052,'#fff4d2');
  for(let i=0;i<4;i++)pad(solid,court,-2.07,-2.84-.59*i,.91,.11,.051,'#fff4d2');
  box(court,-12,.091,4.25,8.72,.16,2.57,'#a6a294',stone);
  box(court,-12,.173,4.25,8.55,.04,2.39,'#6d6b43');
  for(let i=0;i<22;i++){
    const x=-16+i*.37+rng()*.22,z=3.64+1.34*rng();
    const tilt=(rng()-.5)*.114,h=5.1+rng()*3;
    const trunk=y=>court(x+tilt*y,y,z);
    const tint=['#87904a','#a0a46a','#77884d','#526632'][i%4];
    solid.rod(trunk(.17),trunk(h),.085,tint,.032,6);
    for(let y=.34+rng()*.35;y<4.6;y+=.59){
      const r=.09-.006*y;
      solid.rod(trunk(y),trunk(y+.049),r,'#b0ac72',r,5);
    }
    for(let j=0;j<6;j++){
      const a=j*2.4+i,stem=h-2.31+j*.45,xx=x+tilt*stem+.87*cos(a),zz=z+.93*sin(a);
      solid.rod(trunk(stem),court(xx,stem+.45,zz),.023,tint,.009,3);
      for(let k=0;k<10;k++){
        const t=a+k*1.16,w=.082*sin(t),d=.082*cos(t);
        const u=xx+.19*cos(t),v=zz+.14*sin(t),y=stem+.36+k*.024;
        solid.quad(court(xx,y,zz),court(u+w,y+.053,v-d),court(xx+.63*cos(t),y-.24,zz+.57*sin(t)),
          court(u-w,y+.046,v+d),k%3?'#698636':'#819c4b',1.18,.63);
      }
    }
  }
  for(const [x,z,size] of [[-13,3.43,.89],[-12,3.54,.5],[-9.7,3.72,.39]]){
    const crown=court(x+.19,size*1.45,z);
    const rim=i=>court(x+size*cos(i*PI/4),size*(1+.18*cos(3*i)),z+.73*size*sin(i*PI/4));
    for(let i=0;i<8;i++){
      const a=rim(i),b=rim(i+1);
      const low=q=>[q[0],ground(q[0],-q[2])+.1,q[2]];
      stone.quad(low(a),low(b),b,a,'#c9c5b9',.5,.91+.27*sin(i));
      stone.quad(a,b,crown,crown,'#e1ddcd',1.1,1.39);
    }
  }
  pad(shade,court,-12,3.58,12,5,.078,'white');
  for(const [x,z,w,d] of [[0,4,29,8],[-12,7,21,6],[14,-4.3,29,8.6],[0,1,11,6],[27,-6,13,13]]){
    pad(contact,court,x,z,w,d,.068,'#fff');
  }
  const experimental=interiorWindowMode(globalThis.location?.search)==='depth';
  const windowBatch=experimental ? createInteriorWindowBatch(group) : null;
  architecture({point,box,solid,wood,tiles,cloth,uv,sign,lantern,glow,ground,shrub,lit,interior:windowBatch?.add});
  const interiorMesh=windowBatch?.build();
  const carGroup=new T.Group();
  carGroup.name='yura-car-park';
  group.add(carGroup);
  vehicles(carGroup,ground);

  const own=[map,tileMap(),shadeTexture(),contactTexture()];
  const loader=new T.TextureLoader();
  for(const name of ['grove','tea']){
    const tex=loader.load(new URL('../assets/textures/rural/'+name+'.webp',import.meta.url).href);
    tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;own.push(tex);
  }
  const halo=lampMap();own.push(halo);
  const basic=(options={})=>new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,toneMapped:false,...options});
  const muted=[];
  function add(src,mat,name,base=1){
    const m=src.mesh(mat,'yura-'+name);
    group.add(m);
    if(base)muted.push([mat,base]);
    return m;
  }
  const shared=pbr.sets;
  add(solid,basic(),'frame');
  add(wood,basic({map:shared.ms_oak.map}),'woodwork',1.44);
  add(stone,basic({map:shared.concrete.map}),'curbs',1.24);
  add(tiles,basic({map:own[1]}),'kawara');
  add(cloth,basic({map}),'noren-and-plaques',0);
  add(lit,basic(),'lanterns',0);
  const canopy=add(leaves,basic({map:own[4],alphaTest:.4}),'grove');
  add(bushes,basic({map:own[5]}),'shrubs',1.25);
  add(yard,basic({map:shared.ms_asphalt_race.map}),'paving',2.03);
  add(shade,basic({map:own[2],transparent:true,depthWrite:false,opacity:.69}),'tree-shade',0);
  add(contact,basic({map:own[3],transparent:true,depthWrite:false,opacity:.58}),'eaves',0);
  const parkedShade=add(shadow,basic({map:own[3],transparent:true,depthWrite:false}),'car-shade',0);
  const lamps=add(halos,basic({map:halo,transparent:true,opacity:.77,depthWrite:false,blending:T.AdditiveBlending}),'pools',0);
  const carShade=new T.Mesh(new T.PlaneGeometry(2.95,5.55),new T.MeshBasicMaterial({
    map:own[3],transparent:true,opacity:.84,depthWrite:false,toneMapped:false
  }));
  carShade.name='yura-player-shade';
  group.add(carShade);
  let lastTime;
  const curtain=group.getObjectByName('yura-noren-and-plaques');
  return {
    group,
    update(player,t,r){
      carGroup.visible=parkedShade.visible=r<190;
      const dx=player.x-ROAD.x,dz=player.z-ROAD.z;
      const u=dx*sin(ROAD.yaw)+dz*cos(ROAD.yaw),d=dx*cos(ROAD.yaw)-dz*sin(ROAD.yaw);
      carShade.visible=player.drive && d>4 && d<56 && u>-52 && u<70;
      if(carShade.visible){
        carShade.position.set(u,ground(u,d)+.082,-d);
        carShade.rotation.set(-PI/2,player.car.carYaw-group.rotation.y,0,'YXZ');
      }
      canopy.visible=!!own[4].image;
      if(lastTime===t)return;
      lastTime=t;
      const night=t==='night',dusk=t==='evening';
      if(interiorMesh)interiorMesh.material.uniforms.windowLight.value=night?1:dusk?.8:.48;
      const tint=night?'#627197':dusk?'#d09f7b':t==='morning'?'#fff2d8':'#ffffff';
      for(const [mat,base] of muted)mat.color.set(tint).multiplyScalar(base);
      curtain.material.color.set(night?'#ebc697':dusk?'#ffddb7':'white');
      lamps.visible=dusk||night;
    },
    dispose(){
      group.removeFromParent();
      const materials=new Set();
      group.traverse(o=>{
        o.geometry?.dispose();if(o.material)materials.add(o.material);
        if(o.isInstancedMesh)o.dispose();
      });
      materials.forEach(m=>m.dispose());
      own.forEach(t=>t.dispose());
      carGroup.clear();
      group.clear();
    },
  };
}

export function createYuranosato(parent,ground,pbr) {
  let active;
  const [x,z]=YURA_SPEC.center;
  return {
    update(player,tod,ready) {
      const r=Math.hypot(player.x-x,player.z-z);
      if(r>405){active?.dispose();active=null;return;}
      if(!active && r<330 && ready)active=build(parent,ground,pbr);
      active?.update(player,tod,r);
    },
    dispose(){active?.dispose();active=null;},
  };
}
