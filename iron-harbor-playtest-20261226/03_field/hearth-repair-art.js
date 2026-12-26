// 北門まわりの町の設えを実シーンで保つための表示。
// 無傷・損傷・修理中（足場＋住人の手仕事＋進み具合）・復旧（元の暮らし）を
// 同じ幾何の差し替えで見せる。衝突物や光は増やさない。教会の薔薇窓には触れない。
import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {renderCitizen} from './hearth-citizen-art.js';
import {PROFILES} from './hearth-citizen-roster.js';
import {structures,heightAt as worldHeightAt} from './world.js';
import {repairView} from '../04_encounters/town-repairs.js';

const iron=0x39413f,coal=0x242a2a,rust=0x84503a,wood=0x7d5b3e,wood2=0x9b7647,
  brass=0xb08d55,oldGlass=0x4a4b3c,amber=0xffc87d,zinc=0x8a8d81,stone=0x6c6557,clay=0x8d6a50;
const DIFFUSE={vertexColors:true,side:T.DoubleSide};
const GLOW={vertexColors:true,side:T.DoubleSide};

function meshOf(batch,material,name){
  if(!batch.i.length)return null;
  const mesh=batch.mesh(material,name),g=mesh.geometry;
  g.setAttribute('color',g.getAttribute('pigment'));
  g.deleteAttribute('pigment');g.deleteAttribute('surface');
  return mesh;
}
function citizen(id,{x,z,y,yaw=0,tool=false,walk=0}={}){
  const profile=PROFILES[id],scale=profile.h/1.75,body=new Batch();
  body.at(0,0,0,0,scale);renderCitizen(body,profile);
  const group=new T.Group(),mesh=meshOf(body,new T.MeshLambertMaterial(DIFFUSE),'repair-citizen');
  group.add(mesh);
  let hammer=null;
  if(tool){
    const hb=new Batch();
    hb.beam(0x6a5740,[0,0,0],[0,.34,0],.027);
    hb.box(0x89897c,0,.37,0,.135,.075,.075,0,0,.08);
    hammer=new T.Group();hammer.add(meshOf(hb,new T.MeshLambertMaterial(DIFFUSE),'repair-hammer'));
    hammer.position.set(.20,1.04,.27);hammer.rotation.x=.35;group.add(hammer);
  }
  group.position.set(x,y,z);group.rotation.y=yaw;
  return {group,hammer,baseY:y,baseX:x,baseYaw:yaw,walk,phase:(x*.7+z*.3)%6.28};
}
function scaffoldFor(which){
  const b=new Batch(),S=(x,y,z,w,h,d,rx=0,rz=0)=>b.box(0x71573d,x,y,z,w,h,d,rx,0,rz,2);
  if(which==='gate-lamps'){
    for(const z of [-1.05,1.05]){
      b.beam(iron,[4.5,0,z],[4.5,4.7,z],.075);
      b.beam(iron,[7.0,0,z],[7.0,4.7,z],.075);
    }
    for(const y of [1.55,3.25,4.55])b.beam(iron,[4.5,y,-1.05],[7.0,y,-1.05],.055);
    for(const y of [1.55,3.25,4.55])b.beam(iron,[4.5,y,1.05],[7.0,y,1.05],.055);
    for(const x of [4.52,7.0])b.beam(iron,[x,0,0],[x,4.7,0],.05);
    S(5.76,2.25,.02,2.36,.075,1.85);S(5.76,3.92,.02,2.36,.075,1.85);
    b.beam(iron,[4.55,0,-1.02],[7.0,3.3,1.02],.04);
    b.beam(iron,[7.0,0,-1.02],[4.55,3.3,1.02],.04);
    b.box(wood,4.9,.12,.55,.34,.24,.31,0,0,.12,2);
    b.cyl(zinc,6.72,2.46,-.68,.13,.29,8);
  }else if(which==='garage-lights'){
    for(const u of [-1.55,1.15]){
      b.beam(wood2,[u,0,4.55],[u,3.32,4.15],.075);
      b.beam(wood2,[u+.48,0,4.65],[u,2.05,4.35],.055);
    }
    for(const y of [1.08,2.08,3.2])b.beam(wood,[-1.55,y,4.55],[1.15,y,4.15],.055);
    S(-.2,2.1,4.35,2.8,.075,.52,-.095);
    b.cyl(zinc,.85,.27,4.4,.14,.32,8);
  }else{
    for(const x of [-.78,.78]){
      b.beam(wood2,[x,0,-.52],[x,.98,-.16],.07);
      b.beam(wood2,[x,0,-.98],[x,.98,-.16],.06);
    }
    b.beam(wood,[-.9,.98,-.16],[.9,.98,-.16],.06);
    S(0,.99,-.16,2.0,.06,.34);
    b.beam(iron,[-.82,0,.4],[.82,.74,.24],.045);
    b.box(wood,-1.32,.1,.2,.38,.2,.28,0,.2,.1,2);
  }
  return meshOf(b,new T.MeshLambertMaterial(DIFFUSE),'repair-scaffold');
}
function sparkMesh(){
  const b=new Batch();
  b.box(0xffdf9a,0,.02,0,.055,.055,.055);
  b.box(0xffb25e,.09,-.03,.02,.035,.035,.035);
  b.box(0xffecc4,-.07,.08,-.02,.028,.028,.028);
  const m=meshOf(b,new T.MeshBasicMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:.9,depthWrite:false}),'repair-spark');
  return {mesh:m,material:m.material};
}

function gateLamps(scene){
  const root=new T.Group();root.name='北門の側灯・状態';root.position.set(0,worldHeightAt(0,-28),-28);scene.add(root);
  const intact=new Batch(),glow=new Batch(),broken=new Batch(),patch=new Batch(),stops=[];
  for(const s of [-1,1]){
    intact.beam(iron,[s*6.36,6.23,0],[s*5.77,6.23,0],.07);
    intact.box(iron,s*5.77,6.15,0,.47,.09,.47,0,0,0,2);
    for(const u of [-1,1])for(const v of [-1,1])intact.beam(iron,[s*5.77+u*.145,6.08,v*.145],[s*5.77+u*.105,5.68,v*.115],.022);
    intact.box(iron,s*5.77,5.62,0,.31,.07,.31,0,0,0,2);
    glow.cyl(amber,s*5.77,5.91,0,.132,.33,10);
  }
  // 打撃のあと：片側の腕が曲がり、ガラスは割れて下に落ちる。両側とも灯は消える。
  broken.beam(iron,[6.36,6.23,0],[6.75,5.83,.26],.07);
  broken.box(coal,6.78,5.7,.3,.4,.26,.4,0,-.13,.24,3);
  broken.box(oldGlass,6.72,5.48,.28,.27,.07,.25,0,-.13,.24,3);
  for(const [x,y,z,r] of [[5.18,.05,.63,.09],[5.38,.035,.86,.06],[4.95,.03,.44,.05]]){
    broken.box(oldGlass,x,y,z,r,.028,r*.8,0,r*5,0,3);
    broken.box(0x76705d,x+.1,y-.005,z-.06,r*.5,.022,r*.4,0,r*3,0,3);
  }
  broken.beam(iron,[-6.36,6.23,0],[-5.95,5.95,-.2],.065);
  broken.box(coal,-5.9,5.76,-.24,.35,.22,.35,.22,.2,-.18,3);
  broken.box(oldGlass,-5.82,5.57,-.2,.23,.06,.21,.22,.2,-.18,3);
  // 修理は灯の戻りから。1本ずつ灯る。
  patch.cyl(amber,5.77,5.91,0,.128,.3,10);stops.push(patch.i.length);
  patch.cyl(amber,-5.77,5.91,0,.128,.3,10);stops.push(patch.i.length);
  const rootIn=meshOf(intact,new T.MeshLambertMaterial(DIFFUSE),'gate-lamps-intact');
  const rootGlow=meshOf(glow,new T.MeshBasicMaterial(GLOW),'gate-lamps-glow');
  const rootBroken=meshOf(broken,new T.MeshLambertMaterial(DIFFUSE),'gate-lamps-damaged');
  const rootPatch=meshOf(patch,new T.MeshBasicMaterial(GLOW),'gate-lamps-patch');
  const scaffold=scaffoldFor('gate-lamps');
  const crewRoot=new T.Group(),normalRoot=new T.Group();
  const gy=worldHeightAt(5.9,-27.7);
  const mechanic=citizen('mechanic',{x:5.86,z:-27.72,y:gy+2.29,yaw:Math.PI-.18,tool:true});
  const carrier=citizen('carrier',{x:4.72,z:-26.55,y:worldHeightAt(4.72,-26.55),yaw:1.28});
  crewRoot.add(mechanic.group,carrier.group);
  const neighbor=citizen('neighbor',{x:5.06,z:-27.2,y:worldHeightAt(5.06,-27.2),yaw:.32});
  const walker=citizen('carrier',{x:6.5,z:-25.1,y:worldHeightAt(6.5,-25.1),yaw:Math.PI*.52,walk:.55});
  normalRoot.add(neighbor.group,walker.group);
  const spark=sparkMesh();spark.mesh.position.set(5.8,6.03,0);
  root.add(rootIn,rootGlow,rootBroken,rootPatch,scaffold,spark.mesh);
  scene.add(crewRoot,normalRoot);
  return {def:'gate-lamps',root,groups:{intact:[rootIn,rootGlow],damaged:[rootBroken],patch:rootPatch,scaffold,
    crew:crewRoot,normal:normalRoot,spark:spark.mesh},crew:[mechanic,carrier],normal:[neighbor,walker],spark,stops};
}
function garageLights(scene){
  const house=structures.find(s=>s[0]==='repair')??['repair',-11,-3,1.38,1.04];
  const [hx,hz,hyaw,hs]=[house[1],house[2],house[3],house[4]??1];
  const place=(u,v)=>[hx+hs*(u*Math.cos(hyaw)+v*Math.sin(hyaw)),hz+hs*(-u*Math.sin(hyaw)+v*Math.cos(hyaw))];
  const root=new T.Group();root.name='共用整備灯・状態';root.position.set(hx,worldHeightAt(hx,hz),hz);
  root.rotation.y=hyaw;root.scale.setScalar(hs);scene.add(root);
  const intact=new Batch(),glow=new Batch(),broken=new Batch(),patch=new Batch(),stops=[];
  const lamps=[[-.86,4.0],[2.3,4.0]];
  for(const [u,v] of lamps){
    intact.beam(iron,[u,3.86,v],[u,3.55,v],.03);
    intact.box(iron,u,3.48,v,.38,.07,.38,0,0,0,2);
    for(const a of [-1,1])for(const c of [-1,1])intact.beam(iron,[u+a*.14,3.43,v+c*.14],[u+a*.11,3.16,v+c*.11],.018);
    intact.box(iron,u,3.11,v,.25,.05,.25,0,0,0,2);
    glow.cyl(amber,u,3.3,v,.105,.22,9);
  }
  // 共用の整備灯：片側の鎖がちぎれ、傘が傾いて暗い。足元に割れたガラス。
  broken.beam(iron,[2.3,3.86,4.0],[2.52,3.57,4.18],.028);
  broken.box(coal,2.55,3.38,4.2,.36,.18,.36,.3,.16,-.24,3);
  broken.box(oldGlass,2.58,3.26,4.2,.22,.05,.21,.3,.16,-.24,3);
  broken.beam(iron,[-.86,3.86,4.0],[-1.04,3.62,4.14],.027);
  broken.box(coal,-1.07,3.47,4.16,.32,.13,.32,-.25,.1,.2,3);
  broken.box(oldGlass,-1.05,3.37,4.16,.2,.045,.19,-.25,.1,.2,3);
  for(const [u,v,r] of [[2.42,4.48,.075],[2.67,4.6,.055],[-.92,4.5,.06]]){
    broken.box(oldGlass,u,.06,v,r,.025,r*.8,0,r*8,0,3);
    broken.box(0x746d5c,u+.09,.04,v-.04,r*.45,.018,r*.4,0,r*5,0,3);
  }
  patch.cyl(amber,2.3,3.3,4.0,.105,.23,9);stops.push(patch.i.length);
  patch.cyl(amber,-.86,3.3,4.0,.105,.23,9);stops.push(patch.i.length);
  const rootIn=meshOf(intact,new T.MeshLambertMaterial(DIFFUSE),'garage-lights-intact');
  const rootGlow=meshOf(glow,new T.MeshBasicMaterial(GLOW),'garage-lights-glow');
  const rootBroken=meshOf(broken,new T.MeshLambertMaterial(DIFFUSE),'garage-lights-damaged');
  const rootPatch=meshOf(patch,new T.MeshBasicMaterial(GLOW),'garage-lights-patch');
  const scaffold=scaffoldFor('garage-lights');
  const crewRoot=new T.Group(),normalRoot=new T.Group();
  const [mu,mv]=place(-.2,4.95),[nu,nv]=place(1.25,5.35);
  const mechanic=citizen('mechanic',{x:mu,z:mv,y:worldHeightAt(mu,mv),yaw:hyaw+Math.PI+.08,tool:true});
  const carrier=citizen('carrier',{x:nu,z:nv,y:worldHeightAt(nu,nv),yaw:hyaw+Math.PI-.22});
  crewRoot.add(mechanic.group,carrier.group);
  const [pu,pv]=place(2.35,4.75),[cu,cv]=place(.75,5.15);
  const neighbor=citizen('neighbor',{x:pu,z:pv,y:worldHeightAt(pu,pv),yaw:hyaw+Math.PI-.4});
  const walker=citizen('carrier',{x:cu,z:cv,y:worldHeightAt(cu,cv),yaw:hyaw,walk:.42});
  normalRoot.add(neighbor.group,walker.group);
  const [su,sv]=place(.75,4.34);const spark=sparkMesh();spark.mesh.position.set(.75,3.28,4.2);
  void su;void sv;
  root.add(rootIn,rootGlow,rootBroken,rootPatch,scaffold,spark.mesh);
  scene.add(crewRoot,normalRoot);
  return {def:'garage-lights',root,groups:{intact:[rootIn,rootGlow],damaged:[rootBroken],patch:rootPatch,scaffold,
    crew:crewRoot,normal:normalRoot,spark:spark.mesh},crew:[mechanic,carrier],normal:[neighbor,walker],spark,stops};
}
function gateRail(scene){
  const root=new T.Group();root.name='入口の手すり管・状態';root.position.set(5.1,worldHeightAt(5.1,-26),-26);scene.add(root);
  const intact=new Batch(),broken=new Batch(),patch=new Batch(),stops=[];
  for(const x of [-1.2,1.2]){
    intact.cyl(iron,x,.31,0,.045,.62,8);
    intact.cyl(brass,x,.6,0,.055,.07,8);
  }
  intact.beam(iron,[-1.2,.58,0],[1.2,.58,0],.062);
  intact.beam(iron,[-1.2,.32,0],[1.2,.32,0],.042);
  broken.cyl(iron,-1.2,.31,0,.045,.62,8);
  broken.cyl(iron,1.2,.31,0,.045,.62,8);
  broken.beam(iron,[-1.2,.58,0],[-.46,.58,0],.06);
  broken.beam(iron,[.5,.6,0],[1.2,.58,0],.06);
  broken.beam(iron,[-.44,.55,0],[-.02,.83,.16],.055);
  broken.beam(iron,[.02,.8,.16],[.42,.6,0],.055);
  broken.beam(iron,[-1.2,.32,0],[-.56,.33,0],.04);
  broken.beam(iron,[.46,.34,0],[1.2,.32,0],.04);
  for(const [x,z,r] of [[-.18,.45,.09],[.12,.62,.065],[-.08,.82,.045]]){
    broken.box(rust,x,.035,z,r,.032,r*.7,0,r*6,0,3);
    broken.box(0x6f6b5b,x+.07,.02,z-.03,r*.4,.02,r*.4,0,r*4,0,3);
  }
  for(let i=0;i<4;i++){patch.beam(i<2?brass:iron,[-.6+i*.6,.58,0],[-.6+(i+1)*.6,.58,0],.06);stops.push(patch.i.length);}
  for(const x of [-.75,.75])patch.cyl(iron,x,.32,0,.042,.04,8);
  const rootIn=meshOf(intact,new T.MeshLambertMaterial(DIFFUSE),'gate-rail-intact');
  const rootBroken=meshOf(broken,new T.MeshLambertMaterial(DIFFUSE),'gate-rail-damaged');
  const rootPatch=meshOf(patch,new T.MeshLambertMaterial(DIFFUSE),'gate-rail-patch');
  const scaffold=scaffoldFor('gate-rail');
  const crewRoot=new T.Group(),normalRoot=new T.Group();
  const mech=citizen('mechanic',{x:4.38,z:-25.42,y:worldHeightAt(4.38,-25.42),yaw:.65,tool:true});
  const carrier=citizen('carrier',{x:5.78,z:-26.56,y:worldHeightAt(5.78,-26.56),yaw:-.95});
  crewRoot.add(mech.group,carrier.group);
  const walker=citizen('carrier',{x:5.1,z:-25.18,y:worldHeightAt(5.1,-25.18),yaw:1.4,walk:.5});
  const neighbor=citizen('neighbor',{x:6.45,z:-26.8,y:worldHeightAt(6.45,-26.8),yaw:-1.1});
  normalRoot.add(walker.group,neighbor.group);
  const spark=sparkMesh();spark.mesh.position.set(.35,.72,0);
  root.add(rootIn,rootBroken,rootPatch,scaffold,spark.mesh);
  scene.add(crewRoot,normalRoot);
  return {def:'gate-rail',root,groups:{intact:[rootIn],damaged:[rootBroken],patch:rootPatch,scaffold,
    crew:crewRoot,normal:normalRoot,spark:spark.mesh},crew:[mech,carrier],normal:[walker,neighbor],spark,stops};
}

export function createHearthRepairArt(scene,{heightAt=worldHeightAt}={}){
  const entries=[gateLamps(scene),garageLights(scene),gateRail(scene)];
  const byId=Object.fromEntries(entries.map(e=>[e.def,e]));
  let lastView=null,lastDebug=null,lastRepairs=null;
  function setRange(mesh,stops,fraction){
    if(!mesh)return;
    const n=stops.length,k=Math.max(0,Math.min(n,Math.floor(fraction*n+1e-6)));
    mesh.geometry.setDrawRange(0,k?stops[k-1]:0);
  }
  function update(repairs,time=0,camera=null){
    lastRepairs=repairs;
    const view=repairView(repairs);lastView=view;
    const near=camera?{x:camera.position.x,z:camera.position.z}:null;
    const debug=[];
    for(const p of view.props){
      const e=byId[p.id];if(!e)continue;
      const distance=near?Math.hypot(e.root.position.x-near.x,e.root.position.z-near.z):0;
      const inRange=!near||distance<170;
      e.root.visible=inRange;
      const intactNow=p.phase==='intact'||p.phase==='restored';
      e.groups.intact.forEach(m=>{if(m)m.visible=intactNow});
      e.groups.damaged.forEach(m=>{if(m)m.visible=p.phase==='damaged'||p.phase==='repairing'});
      if(e.groups.patch)e.groups.patch.visible=p.phase==='repairing';
      setRange(e.groups.patch,e.stops,p.phase==='repairing'?p.fraction:1);
      if(e.groups.scaffold)e.groups.scaffold.visible=p.phase==='repairing';
      if(e.groups.crew)e.groups.crew.visible=inRange&&p.phase==='repairing';
      if(e.groups.normal)e.groups.normal.visible=inRange&&intactNow;
      if(e.groups.spark)e.groups.spark.visible=p.phase==='repairing';
      if(p.phase==='repairing'){
        for(const c of e.crew){
          c.group.position.y=c.baseY+Math.sin(time*4.6+c.phase)*.026+Math.abs(Math.sin(time*2.3+c.phase))*.012;
          c.group.rotation.z=Math.sin(time*2.2+c.phase)*.032;
          if(c.hammer)c.hammer.rotation.x=.28+Math.sin(time*8.2+c.phase)*.72;
        }
        if(e.spark){
          e.spark.material.opacity=.35+.55*Math.abs(Math.sin(time*6.2+p.fraction*4));
          e.spark.mesh.scale.setScalar(.8+.35*Math.abs(Math.sin(time*9.1)));
          e.spark.mesh.rotation.y=time*2.6;
        }
      }
      if(intactNow){
        for(const c of e.normal){
          c.group.position.x=c.baseX+Math.sin(time*.31+c.phase)*(c.walk??0);
          if(c.walk)c.group.rotation.y=c.baseYaw+Math.cos(time*.31+c.phase)*.32;
          c.group.position.y=c.baseY+Math.sin(time*1.7+c.phase)*.012;
        }
      }
      debug.push({id:p.id,phase:p.phase,fraction:p.fraction,distance,
        visible:{intact:intactNow,damaged:p.phase==='damaged'||p.phase==='repairing',
          patch:p.phase==='repairing',scaffold:p.phase==='repairing',crew:p.phase==='repairing',
          normal:intactNow},
        patchDrawRange:e.groups.patch?{start:e.groups.patch.geometry.drawRange.start,count:e.groups.patch.geometry.drawRange.count}:null,
        scaffoldName:e.groups.scaffold?.name??null});
    }
    lastDebug={time,props:debug};
    return lastDebug;
  }
  function debug(){return lastDebug??update(lastRepairs,0,null);}
  function dispose(){
    for(const e of entries){
      scene.remove(e.root,e.groups.crew,e.groups.normal);
      const seen=new Set();
      for(const root of [e.root,e.groups.crew,e.groups.normal])
        root?.traverse(o=>{if(o.isMesh){if(!seen.has(o.geometry)){seen.add(o.geometry);o.geometry.dispose();}if(o.material)o.material.dispose();}});
    }
  }
  return {update,debug,dispose,name:'hearth-repair-art'};
}
