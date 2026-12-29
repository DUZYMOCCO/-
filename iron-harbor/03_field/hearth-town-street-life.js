import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {PROFILES} from './hearth-citizen-roster.js';
import {renderCitizen} from './hearth-citizen-art.js';

// Side lanes are laid out against the actual props. The waterworks shoulders are
// raised .103 m. The dining tables occupy x=1.5..4.7 at z=-4.4,-.4,3.6;
// none of these people walks through their benches or across the stairs.
const person=(id,x,z,yaw,job,line,extra={})=>({id,x,z,yaw,job,line,...extra});
export const STREET_LIFE={
 crossing:[
  person('mechanic',3.69,-3.57,1.56,'work','まだ少し、水を噛むな。',{y:.103}),
  person('clerk',-3.49,-5.15,-1.55,'work','ここの目盛り、昨日より上だ。',{y:.103}),
  person('grower',2.96,4.38,1.65,'talk','今朝、芽がふたつ出たよ。',{y:.103}),
  person('neighbor',3.91,4.28,-1.44,'talk','そりゃ食堂の窓辺がいい。',{y:.103}),
  person('carrier',-1.68,4.26,-3.14,'walk','こっちの箱はまだ軽い。',{to:-5.82,speed:.61,rest:3.1}),
  person('cook',1.21,-4.72,0,'walk','ひと鉢ぶん、残しておこう。',{to:2.65,speed:.45,rest:4.3})
 ],
 homes:[
  person('cook',4.11,-2.77,-.82,'work','底の方が、豆が多いよ。'),
  person('mechanic',-3.61,2.92,-1.55,'work','この取っ手なら、まだ使える。'),
  person('neighbor',-3.41,-2.66,1.66,'talk','今日は向こう岸まで灯りが見えた。'),
  person('grower',-2.44,-2.73,-1.43,'talk','あの窓、また人が戻ったのね。'),
  person('carrier',-1.69,5.37,-3.14,'walk','汁が冷めないうちに。',{to:.31,speed:.64,rest:2.9}),
  person('clerk',.80,-6.84,.03,'walk','空いた椀、まとめておくよ。',{to:1.90,speed:.49,rest:4.4})
 ],
 // Side decks and inspection bays: the service road and the main foot lane
 // stay empty. These coordinates refer to the actual artwork, not map pins.
 power:[
  person('mechanic',2.76,-3.16,Math.PI,'work','音、少し落ち着いたな。'),
  person('clerk',2.32,1.06,Math.PI,'walk','夜までに目盛りを見てくる。',{to:-1.64,speed:.52,rest:4.6})
 ],
 core:[
  person('clerk',3.02,-.09,Math.PI,'work','水門はあの印の少し下。'),
  person('grower',-1.99,2.68,Math.PI,'walk','庭園にも水が戻ってる。',{to:-.58,speed:.50,rest:5.2})
 ],
 garage:[
  // A separate bayside station; the existing mechanic's bench errand remains.
  person('carrier',-3.09,-3.18,-1.20,'work','夕方の便で、もうひと箱だ。')
 ],
 guild:[
  person('clerk',2.38,-13.62,2.10,'work','戻ったら、札だけ返して。',{y:4.76}),
  person('carrier',-2.15,-15.48,0,'walk','橋の先の話、聞いたかい。',{y:4.76,to:-13.95,speed:.48,rest:4.7})
 ],
 ramp:[
  person('mechanic',2.62,.86,-.42,'work','この板、きしむうちは持つ。')
 ],
 lake:[
  // The side deck is independent of the main pier. Keep the turning landing
  // (x=0,z=10.2), main pier rails and the pump gauge unobstructed.
  person('grower',-2.75,3.52,1.0,'work','今朝は水が澄んでるね。',{y:.155})
 ],
 annex:[
  person('neighbor',-2.08,-1.74,-1.47,'work','ここにもやっと灯りがついた。',{stage:1}),
  person('carrier',2.14,-4.95,-.06,'walk','声がするだけで、違うな。',{stage:2,to:-2.09,speed:.47,rest:4.8})
 ]
};
const tau=2*Math.PI;
const separation=.50;
function feet(t){return [0,.5].map(o=>{const p=(t+o)%1;return {z:.19*Math.cos(tau*p),lift:.083*Math.max(0,-Math.sin(tau*p))};});}
function body(spec,mat){
 const p=PROFILES[spec.id],scale=p.h/1.75;
 function build(gait){const b=new Batch();b.at(0,0,0,0,scale);renderCitizen(b,p,gait);return b;}
 const base=build(null),m=base.mesh(mat,'Roka / '+p.name),g=m.geometry,positions=g.attributes.position;
 g.setAttribute('color',g.getAttribute('pigment'));g.deleteAttribute('pigment');g.deleteAttribute('surface');
 // Only four stride phases are baked, once, on room entry. The GPU blends the
 // shapes. No per-frame per-vertex JS work, skeleton clones or additional files.
 g.morphTargetsRelative=true;g.morphAttributes.position=[];
 if(spec.job==='walk'){
  for(let f=0;f<4;f++){
   const b=build(feet(f/4));
   if(b.p.length!==positions.array.length)throw Error('Roka gait topology changed: '+spec.id);
   const d=Float32Array.from(b.p,(v,i)=>v-positions.array[i]);g.morphAttributes.position.push(new T.BufferAttribute(d,3));
  }
 }else{
  // Keep feet nailed to the ground: the lean starts at the belt and moves
  // head, hands, and any bowl/ledger together. Foreground silhouettes stay quiet.
  const d=new Float32Array(positions.array.length),pitch=spec.job==='work'?.13:.052;
  for(let i=0;i<d.length;i+=3){const y=positions.array[i+1],z=positions.array[i+2],f=T.MathUtils.smoothstep(y,.76*scale,1.24*scale),a=pitch*f,h=y-.83*scale;d[i+1]=h*(Math.cos(a)-1)-z*Math.sin(a);d[i+2]=h*Math.sin(a)+z*(Math.cos(a)-1);}
  g.morphAttributes.position.push(new T.BufferAttribute(d,3));
 }
 m.updateMorphTargets();return m;
}
export function makeStreetLife(scene,id,{stage=0,footHeight}={}){
 const specs=STREET_LIFE[id]?.filter(s=>!s.stage||stage>=s.stage);if(!specs?.length)return null;
 const floor=(s,x,z)=>s.y??(id==='ramp'&&footHeight?footHeight(x,z):.003);
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),shadeMat=new T.MeshBasicMaterial({color:0x241b15,opacity:.21,transparent:true,depthWrite:false});
 const shade=new T.InstancedMesh(new T.CircleGeometry(1,12),shadeMat,specs.length);
 const dummy=new T.Object3D();dummy.rotation.x=-Math.PI/2;dummy.scale.set(.29,.17,1);shade.frustumCulled=false;scene.add(shade);
 const residents=specs.map((s,i)=>{const m=body(s,mat);scene.add(m);m.rotation.y=s.yaw;m.position.set(s.x,floor(s,s.x,s.z),s.z);return {s,m,goal:s.to,rest:s.job==='walk'?.3+(i%2)*1.17:0,phase:.15+i*.29,last:-100};});
 let clock=0,nextLine=2.4,speaking=null,until=0;
 function update(dt,player,mayTalk){
  clock+=dt;
  for(let i=0;i<residents.length;i++){
   const r=residents[i],{s,m}=r,p=m.position,ww=m.morphTargetInfluences;
   if(s.job==='walk'){
    const dz=r.goal-p.z,sign=Math.sign(dz),pace=s.speed*dt;
    const aheadZ=p.z+.39*sign,clear=Math.hypot(player.x-p.x,player.z-aheadZ)>.72;
    let step=0;
    if(r.rest>0)r.rest-=dt;
    else if(clear){
     const desired=sign<0?Math.PI:0,turn=Math.atan2(Math.sin(desired-m.rotation.y),Math.cos(desired-m.rotation.y));
     m.rotation.y+=Math.sign(turn)*Math.min(Math.abs(turn),dt*3);
     if(Math.abs(turn)<.4){step=Math.min(Math.abs(dz),pace);p.z+=step*sign;p.y=floor(s,p.x,p.z);}
     if(Math.abs(dz)<.005){r.goal=r.goal===s.to?s.z:s.to;r.rest=s.rest;}
    }
    r.phase=(r.phase+step/.78)%1;
    const k=r.phase*4,lo=Math.floor(k),a=k-lo;
    r.gain=T.MathUtils.damp(r.gain||0,step>0?1:0,10,dt);ww.fill(0);ww[lo]=r.gain*(1-a);ww[(lo+1)%4]=r.gain*a;
   }else{
    const beat=Math.sin(clock*(s.job==='work'?1.83:.89)+i*2.09);
    ww[0]=(.5+.5*beat)*(s.job==='work'?1:.63);
    m.rotation.y=s.yaw+(s.job==='talk'?.085:.024)*Math.sin(clock*.73+i*1.8);
   }
   dummy.position.set(p.x,p.y+.012,p.z);dummy.updateMatrix();shade.setMatrixAt(i,dummy.matrix);
  }
  shade.instanceMatrix.needsUpdate=true;
  if(!mayTalk){speaking=null;return '';}
  const dist=r=>Math.hypot(player.x-r.m.position.x,player.z-r.m.position.z);
  if(speaking&&(clock>=until||dist(speaking)>4.15))speaking=null;
  if(!speaking&&clock>=nextLine){
   let best=null,bestD=3.25;for(const r of residents){const d=dist(r);if(clock-r.last>28&&d<bestD){best=r;bestD=d;}}
   if(best){speaking=best;best.last=clock;until=clock+3;nextLine=clock+10+(residents.indexOf(best)%3)*1.3;}
  }
  return speaking?.s.line||'';
 }
 function step(x,z,oldX,oldZ){
  for(const {m} of residents){
   const dx=x-m.position.x,dz=z-m.position.z,n=Math.hypot(dx,dz);
   if(n>=separation||n>=Math.hypot(oldX-m.position.x,oldZ-m.position.z))continue;
   if(n<.0001)return [oldX,oldZ];
   x=m.position.x+dx/n*separation;z=m.position.z+dz/n*separation;
  }return [x,z];
 }
 update(0,{x:0,z:0},false);
 return {update,step,dispose(){for(const {m} of residents){m.removeFromParent();m.geometry.dispose();}shade.removeFromParent();shade.geometry.dispose();shade.dispose();shadeMat.dispose();mat.dispose();}};
}
