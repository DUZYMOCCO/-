import {clamp,forge,noiseAtlas,surface} from './foundry.js';
import {buildCart} from './cart.js';
import {buildTideback} from './tideback.js';
import {buildFriend,buildInsect} from './friends.js';
import {buildSpringback} from './small-roster.js';
import {buildOutlawHunter} from './outlaw-chassis.js';
import {buildLimpet} from './limpet.js';

// Public API. Inject the game's *existing* Three.js instance; no DOM/loader/network calls.
export function createArtPack(T,options={}){
  const kit=forge(T);
  const env={uNoise:{value:noiseAtlas(T)},uDay:{value:1},uThermal:{value:0}};
  const sky=options.paintSky && {...options.paintSky,cartOnly:{value:1}};
  const carKit=buildCart(sky?{...kit,Batch:kit.PaintBatch}:kit,surface(T,env,.27,.59,sky),{passenger:!!options.onboardCompanion,rearDurabilityGauge:options.rearDurabilityGauge===true}),giantKit=buildTideback(kit,surface(T,env,.96,.049));
  const bugs=surface(T,env,.92,1.08),small=buildInsect(kit,bugs),spring=buildSpringback(kit,bugs);
  const bot=buildFriend(kit,surface(T,env,.58,1.23)),limpet=buildLimpet(kit,bugs);
  // The outlaw band reuses the guild walker silhouette under a stripped, red-flagged shell.
  const outlaw=buildOutlawHunter(kit,surface(T,env,.88,1.04));
  kit.clear();
  const {car}=carKit,{giant,alignGiant}=giantKit,{companion}=bot,scuttler=small.model,skipper=spring;
  const roots={car,giant,scuttler,skipper,limpet,companion,outlaw};
  if(carKit.seatSocket){
    companion.scale.setScalar(.58);
    carKit.seatSocket.add(companion);
  }
  const systems=[carKit,giantKit,small,bot];
  if(options.contact!==false){
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,
      vertexShader:'varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 vU;void main(){float x=dot(vU,vU);gl_FragColor=vec4(.035,.022,.025,(1.-smoothstep(.11,1.,x))*.49);}'});
    for(const [o,w,l] of [[car,4.13,6.55],[companion,1.24,.96],[scuttler,2.43,2.36],[skipper,2.12,2.28],[limpet,2.38,1.96],[outlaw,2.1,2.12]]){
      if(o===companion&&carKit.seatSocket)continue;
      const shade=new T.Mesh(new T.PlaneGeometry(w,l),mat);shade.position.y=.025;
      shade.rotation.x=-Math.PI/2;shade.name='接地影';shade.renderOrder=1;o.add(shade);
    }
  }
  const state={time:0,distance:0,speed:0,steering:0,light:1,armor:'bare',chassis:'cart',alert:false,thermal:false,companionTravel:null,companionSeated:!!carKit.seatSocket,hp:100,maxHp:100};
  let dead=false;
  function update(input={}){
    if(dead)return;
    for(const key of ['time','distance','speed','steering','light','companionTravel','hp','maxHp'])if(Number.isFinite(input[key]))state[key]=input[key];
    for(const key of ['armor','chassis','alert','thermal','companionSeated','rearGaugeVisible'])if(input[key]!==undefined)state[key]=input[key];
    if(sky)sky.cartOnly.value=state.chassis==='cart'?1:0;
    env.uDay.value=clamp(state.light);env.uThermal.value=state.thermal?1:0;
    for(const system of systems)system.update(state);
  }
  update(options);
  function describe(){
    const out={},used=new Set();let bytes=0;
    for(const [name,root] of Object.entries(roots)){
      let meshes=0,triangles=0,casters=0;
      root.traverse(o=>{
        if(!o.isMesh||used.has(o.geometry))return;
        const g=o.geometry;used.add(g);bytes+=g.index?.array.byteLength||0;
        for(const a of Object.values(g.attributes))bytes+=a.array.byteLength;
      });
      root.traverseVisible(o=>{
        if(!o.isMesh)return;meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;
        if(o.castShadow)casters++;
      });
      const box=new T.Box3();
      root.updateWorldMatrix(true,true);
      const inv=root.matrixWorld.clone().invert(),rel=new T.Matrix4(),point=new T.Vector3();
      root.traverseVisible(o=>{
        if(!o.isMesh||o.name==='接地影')return;
        rel.multiplyMatrices(inv,o.matrixWorld);const p=o.geometry.attributes.position;
        for(let j=0;j<p.count;j++)box.expandByPoint(point.fromBufferAttribute(p,j).applyMatrix4(rel));
      });
      out[name]={meshes,triangles,casters,min:box.isEmpty()?null:box.min.toArray(),max:box.isEmpty()?null:box.max.toArray()};
    }
    return {actors:out,geometryBytes:bytes,noiseBytesWithoutMips:env.uNoise.value.image.data.byteLength};
  }
  function dispose(){
    if(dead)return;dead=true;
    const geo=new Set(),mat=new Set();
    for(const actor of Object.values(roots)){
      actor.removeFromParent();
      actor.traverse(o=>{if(o.geometry)geo.add(o.geometry);if(o.material)mat.add(o.material);});
    }
    for(const g of geo)g.dispose();for(const m of mat)m.dispose();env.uNoise.value.dispose();
  }
  return {...roots,update,alignGiant,describe,dispose};
}
