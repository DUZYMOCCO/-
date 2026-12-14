import * as T from '../vendor/three.module.min.js'
import {guests} from './wanderers.mjs?v=5'
import {drawMonument,monument} from './memorial.mjs?v=5'
import {farm,farmWorkers} from './farm.js?v=8'
import {TIERS} from './equipment-tiers.mjs?v=2'
import {road} from './travel.mjs?v=8'
import {atmosphere} from './sky.js?v=1'
import {ground,batches,landscape,release} from './world.js?v=8'
const {sin,cos,min,max}=Math
export function view(el,select){
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 const canvas=renderer.domElement
 const label=document.createElement('div')
 label.className='ij-label';el.querySelector('.ij-ui').append(label)
 el.prepend(canvas)
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(53,1,.08,440)
 const sky=atmosphere(scene),put=batches(scene,true)
 const shade=new T.InstancedMesh(new T.CircleGeometry(1,12).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x361f18,transparent:true,opacity:.29,depthWrite:false}),48)
 shade.frustumCulled=false;scene.add(shade)
 const stamp=new T.Object3D()
 const fire=new T.PointLight(0xff7620,0,16);scene.add(fire)
 const center=new T.Vector3(),aim=new T.Vector3(),point=new T.Vector3()
 const roadCenter=new T.Vector3()
 const slab=document.createElement('canvas')
 slab.width=640;slab.height=512
 const ink=slab.getContext('2d')
 const lettering=new T.CanvasTexture(slab)
 lettering.colorSpace=T.SRGBColorSpace
 const inscription=new T.Mesh(new T.PlaneGeometry(1.36,1.088),new T.MeshBasicMaterial({map:lettering,transparent:true,depthWrite:false}))
 inscription.position.set(monument.x,1.555,monument.z+.51)
 inscription.visible=false;scene.add(inscription)
 let engraved=-1
 let village,villageKey,inVillage=false,land,lastDay,focus=-1,yaw=-.68,pitch=.27,zoom=13,auto=true,t=0,ratio=1.7
 const resize=()=>{
  const w=el.clientWidth||1,h=el.clientHeight||1
  cam.aspect=w/h;cam.updateProjectionMatrix()
  renderer.setPixelRatio(min(devicePixelRatio,ratio,Math.sqrt(2500000/(w*h))))
  renderer.setSize(w,h,false)
 }
 const observer=new ResizeObserver(resize);observer.observe(el);resize()
 const pointers=new Map(),hits=[]
 let start,gap=0
 const span=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)
  start=pointers.size===1?e:null;if(!start)gap=span()
 }
 canvas.onpointermove=e=>{
  const old=pointers.get(e.pointerId);if(!old)return
  pointers.set(e.pointerId,e)
  if(start&&Math.hypot(start.x-e.x,start.y-e.y)<6)return
  start=null;auto=false
  if(pointers.size===1){yaw-=(e.x-old.x)*.007;pitch=max(.045,min(1.46,pitch+(e.y-old.y)*.006))}
  else{const g=span();zoom=max(3,min(42,zoom*gap/max(1,g)));gap=g}
 }
 canvas.onwheel=e=>{e.preventDefault();auto=false;zoom=max(3,min(42,zoom*Math.exp(e.deltaY*.001)))}
 canvas.onpointerup=e=>{
  pointers.delete(e.pointerId)
  if(start){
   const r=canvas.getBoundingClientRect()
   const match=hits.map(([id,x,y])=>[id,Math.hypot(x-e.x+r.left,y-e.y+r.top)]).sort((a,b)=>a[1]-b[1])[0]
   if(inVillage){
    const ray=new T.Raycaster()
    ray.setFromCamera({x:2*(e.x-r.left)/r.width-1,y:1-2*(e.y-r.top)/r.height},cam)
    if(ray.intersectObject(inscription).length){select(monument.id);start=null;return}
   }
   select(match&&match[1]<26?match[0]:-1)
  }
  start=null
 }
 canvas.onpointercancel=e=>{pointers.delete(e.pointerId);start=null}
 function actor(p,camp,traveler=false){
  const enemy=p.i===undefined,i=p.i||0,x=p.x,z=p.z,y=p.farming?0:ground(x,z),f=p.face||0
  const stride=sin(t*9+i)*min(1,p.walk||0),sit=camp&&!p.walk,fallen=p.hp<=0
  const jump=fallen?0:Math.abs(stride)*.092-(sit?.28:0),k=p.child?.64:p.boss?2.05:p.giant?1.68:p.wolf?.84:1
  const atk=sin((p.swing||0)*8)
  function part(kind,color,a,b,c,w,h,d,rx=0,rz=0,ry=0){
   if(fallen){const temp=b;b=.23;c=temp*.85;rx+=Math.PI/2}
   put(kind,p.flash>.09?0xffb8a0:color,x+k*(a*cos(f)-c*sin(f)),y+k*(b+jump),z+k*(a*sin(f)+c*cos(f)),w*k,h*k,d*k,rx,-f+ry,rz)
  }
  const steel=TIERS[p.gear?.[0]?.tier-1]?.visualColor
  const armor=TIERS[p.gear?.[1]?.tier-1]?.visualColor
  if(p.guest&&p.job===2){part('log',0x48301b,.52,1.56,0,.066,3.14,.066);part('box',p.guest,.54,2.66,.45,.095,.74,.96)}
  const metal=armor||0x7c94a9,gold=0xf6ba52,boot=0x41262a
  const cloth=traveler?[0x995637,0xe1c998,0x52758a,0x50754e,0xb47740,0x815670][p.job]:p.guest||[0xc42728,0xf9edd3,0x25538a,0x2d7867,0xb04824,0x653a7f][p.job]
  if(p.civilian){
   part('cone',p.child?0xffb832:0x367e88,0,.81,0,1.05,1.28,1.05)
   part('stone',0xffcd99,0,1.45,0,.68,.71,.68)
   part('stone',0x633325,0,1.62,.08,.79,.63,.75)
   for(const j of [-1,1]){
    part('box',boot,j*.16,.23,0,.19,.46,.24,j*stride*.6)
    part('box',0xffe7bc,j*.36,.95,0,.17,.65,.21,-j*stride*.4,j*.3)
    part('box',boot,j*.13,1.43,-.31,.05,.08,.05)
    if(p.child)part('gem',0xe21c2c,j*.17,1.79,.27,.45,.31,.25)
   }
   return
  }
  if(enemy){
   part('stone',p.wolf?0x69798b:p.giant?0x8b5232:0x412c49,0,.71,0,1.3,p.wolf?.89:1.34,p.wolf?1.78:1.3)
   if(p.wolf)part('box',0x354053,0,.59,-.69,.53,.4,.69)
   for(const j of [-1,1]){
    part('cone',0xefa968,j*.42,1.36,0,.32,.88,.38,0,-j*.4)
    part('gem',0xff4925,j*.23,.87,-.54,.31,.2,.15)
    part('box',boot,j*.34,.23,0,.33,.43,.48,j*stride*.6)
    part('stone',0x8c3645,j*.62,.61,-atk*.55,.43,.64,.46)
   }
   if(p.boss)part('cone',0xfdd562,0,1.69,0,.64,.75,.55)
   return
  }
  for(const j of [-1,1]){
   part('box',boot,j*.165,.29,0,.255,.5,.32,sit?1.38:j*stride*.69)
   part('log',metal,j*.38,.98,0,.26,.37,.39,-j*stride*.48)
   part('box',0x663f32,j*.39,.735,j===1?-.2-atk*.38:0,.19,.36,.22,j===1?atk:0)
  }
  if(p.rank){
   part('log',gold,0,1.563,0,.86,.09,.86)
   for(const j of [-1,1])part('gem',gold,j*.41,1.13,0,.4,.24,.4)
  }
  if(p.skill>=0)part('gem',0x75f2ff,0,1.09,.52,.28,.29,.15)
  part('log',armor||cloth,0,.79,0,.83,.76,.71)
  part('box',boot,0,.71,0,.73,.11,.65)
  part('box',gold,0,.71,-.34,.17,.12,.055)
  part('box',cloth,0,.815,.4,.74,.94,.11,.18+.13*stride)
  part('box',gold,0,.9,.49,.12,.42,.045,.18)
  part('box',0xffc387,0,1.36,0,.54,.55,.51)
  for(const j of [-1,1])part('box',0x32232a,.121*j,1.36,-.266,.055,.091,.025)
  if(traveler){
   part('box',boot,.31,.75,.36,.44,.39,.25)
   part('box',0xb8824d,.31,.84,.5,.44,.16,.07)
   part('box',boot,0,.98,-.36,.105,.84,.04,0,.72)
  }
  part('stone',traveler?cloth:p.job===1?0xfff5cd:p.job===3?0x477048:metal,0,1.57,.029,.81,.58,.81)
  part('log',p.job===1?0xd99a47:boot,0,1.48,0,.77,.072,.81)
  if(traveler||p.job===1||p.job===3)part('cone',cloth,0,1.86,.04,.71,.66,.74,-.25)
  else part('box',cloth,0,1.83,.08,.105,.28,.55,.24)
  if(fallen){
   put('box',0xf03520,x,y+1.22,z,.54,.15,.15)
   put('box',0xf03520,x,y+1.22,z,.15,.56,.15)
   return
  }
  if(p.farming){
   const angle=.52+.62*sin(2.5*t+i)
   if(i%3===0){
    part('log',0xb27430,0,.87,-.69,.88,.58,.88)
    part('stone',0x9bb644,0,1.18,-.69,.64,.52,.62)
   }else{
    part('log',boot,.42,.79,-.57,.087,1.7,.087,-angle)
    part('box',metal,.42,.79-.84*cos(angle),-.57-.84*sin(angle),.35,.16,.28,-angle)
   }
   return
  }
  if(p.job===2||p.job===4){
   part('box',gold,-.47,.78,-.33,.62,.86,.14)
   part('box',cloth,-.47,.78,-.416,.52,.74,.07)
   part('gem',gold,-.47,.78,-.47,.21,.42,.07)
  }
  if(p.job===0||p.job===5||p.job===1){
   const h=p.job===0&&!traveler?3.4:2.38
   part('log',boot,.52,h/2,-.28,.074,h,.074,-atk*.81)
   part('gem',steel||(p.job===1?0x4afabd:gold),.52,h,-.28-atk*.86,.23,.42,.24)
   if(!p.job&&!traveler){
    for(let j=0;j<8;j++)part('box',j===6?gold:0xb81b25,.52,2.75,.15*j-.18,.059,.91-j*.034,.17,0,sin(t*4+j)*.09)
   }
  }else if(p.job===3){
   for(const j of [-1,1])part('box',steel||0xb46d31,.46,1+j*.31,-.28,.072,.72,.08,j*.52)
  }else{
   part('box',steel||0xd7e6ed,.46,1.12,-.48-atk*.6,.116,1.14,.105,.42+atk)
   part('box',gold,.46,.76,-.32-atk*.38,.41,.084,.106)
  }
 }
 const sparks=new T.InstancedMesh(new T.OctahedronGeometry(.065),new T.MeshBasicMaterial({color:0xffdf83}),230)
 sparks.frustumCulled=false;scene.add(sparks)
 function caravan(s,camp){
  if(s.d<58||s.fled)return
  // The merchant waits at the bend, then escorts the company to camp.
  const d=Math.max(94,s.d-.6),x=road(d)+(camp?6.5:4.45),z=-d,y=ground(x,z)
  const moving=s.d>94&&!camp
  const wood=0x643923,oak=0xac6c30
  const cover=[0x286a85,0xd2962c,0x994452,0xbe5576,0x6b4174,0x2c8178][s.land]
  put('box',wood,x,y+.69,z,1.72,.25,2.46)
  for(const side of [-1,1]){
   put('box',oak,x+side*.81,y+1,z,.13,.58,2.5)
   put('box',wood,x+side*.72,y+.7,z-1.9,.095,.1,2)
   for(const j of [-1,1]){
    const wx=x+side*.94,wz=z+j*.77
    put('log',wood,wx,y+.51,wz,1.09,.18,1.09,0,0,Math.PI/2)
    put('log',oak,wx+side*.09,y+.51,wz,.83,.06,.83,0,0,Math.PI/2)
    put('box',wood,wx+side*.13,y+.51,wz,.08,.78,.12,-d*2)
   }
   put('box',cover,x+side*.55,y+2.15,z,1.35,.13,3,0,0,-side*.42)
   for(const j of [-1,1])put('log',wood,x+side*.77,y+1.54,z+j, .09,1.6,.09)
  }
  for(let j=0;j<5;j++)put('box',j<(s.cargo?.length||0)?0xf7cd60:oak,x+(j%2-.5)*.7,y+1.14,z+Math.floor(j/2)*.7-.7,.62,.7,.62)
  const h=ground(x,z-2.65)
  put('stone',0x844938,x,h+1,z-2.65,.95,1.02,1.85)
  put('box',0x965232,x,h+1.52,z-3.26,.48,1,.56,-.32)
  put('box',0xb27952,x,h+1.89,z-3.58,.54,.5,.84)
  for(const side of [-1,1]){
   put('cone',wood,x+side*.15,h+2.27,z-3.35,.18,.5,.23)
   for(const j of [-1,1])put('box',wood,x+side*.27,h+.49,z-2.64+j*.51,.17,.91,.2,moving?side*j*.42*sin(8*t):0)
  }
  const mx=x-1.47,my=ground(mx,z)
  put('log',cover,mx,my+.69,z,.88,1.25,.79)
  put('stone',0xe6a869,mx,my+1.53,z,.74,.72,.74)
  put('cone',0xe4ad49,mx,my+1.98,z,1.36,.58,1.36)
  put('stone',0xffedcf,mx-.24,my+1.32,z,.42,.63,.59)
 }
 let slow=0,still=0,lastSize="",lastCamera=""
 function drawFarm(s,real){
  t+=real
  const key=s.village.level.join()
  if(key!==villageKey){
   if(village)release(village.root)
   village=farm(scene,s.village.level);villageKey=key
  }
  if(land)land.root.visible=false
  village.root.visible=true
  fire.intensity=0;sparks.count=0;shade.count=0;hits.length=0;label.hidden=true
  const people=farmWorkers(s,t,put),p=people.find(a=>a.i===focus)
  const remembering=focus===monument.id
  drawMonument(put,t)
  inscription.visible=true
  if(engraved!==s.dead.length){
   engraved=s.dead.length
   ink.clearRect(0,0,640,512);ink.fillStyle='#ffdda0';ink.textAlign='center'
   ink.font='bold 46px serif'
   ink.fillText('旅を共にした仲間たち',320,65,590)
   ink.fillRect(85,94,470,3)
   ink.font='36px serif'
   s.dead.slice(0,5).forEach((a,i)=>ink.fillText(a.name,320,162+64*i,593))
   ink.font='30px serif';ink.fillText('✦　追悼録　'+engraved+'名　✦',320,491)
   lettering.needsUpdate=true
  }
  if(remembering)aim.set(monument.x,1.82,monument.z)
  else aim.set(p?p.x:1,p?1.22:1.45,p?p.z:.3)
  center.lerp(aim,1-Math.exp(-real*6))
  if(auto&&remembering){yaw=.18*sin(t*.21);pitch=.13;zoom=cam.aspect<.8?7.6:6.8}
  else if(auto){yaw=.57+.18*sin(t*.1);pitch=p?.22:.31;zoom=p?5.9:cam.aspect<.8?26:20}
  cam.position.set(center.x+zoom*cos(pitch)*sin(yaw),center.y+zoom*sin(pitch),center.z+zoom*cos(pitch)*cos(yaw))
  cam.lookAt(center);cam.updateMatrixWorld()
  village.focus.value.copy(center)
  sky(remembering?82:6+sin(t*.071)*5,t,cam,center)
  point.set(monument.x,1.85,monument.z+.5).project(cam)
  if(point.z<1)hits.push([monument.id,(point.x+1)*el.clientWidth/2,(1-point.y)*el.clientHeight/2])
  if(remembering){
   fire.position.set(monument.x,1.5,monument.z+1.4)
   fire.intensity=4+Math.sin(t*6)*.35
  }
  for(const a of people){
   actor(a,false)
   stamp.position.set(a.x,.061,a.z);stamp.scale.set(.61,1,.49);stamp.updateMatrix()
   shade.setMatrixAt(shade.count++,stamp.matrix)
   point.set(a.x,1,a.z).project(cam)
   if(point.z<1)hits.push([a.i,(point.x+1)*el.clientWidth/2,(1-point.y)*el.clientHeight/2])
  }
  shade.instanceMatrix.needsUpdate=true
  put.finish();renderer.render(scene,cam)
 }
 function draw(s,dt,real){
  if(inVillage)return drawFarm(s,real)
  inscription.visible=false
  if(village)village.root.visible=false
  if(land)land.root.visible=true
  const size=canvas.width+'x'+canvas.height,cameraState=[yaw,pitch,zoom,auto,focus].join()
  if(!dt&&lastSize===size&&lastCamera===cameraState){still+=real;if(still>1.2)return}else still=0
  lastSize=size;lastCamera=cameraState
  t+=dt
  const camp=s.phase==='野営',fresh=lastDay!==s.day
  if(fresh){if(land)release(land.root);land=landscape(scene,s.land,s.day);lastDay=s.day}
  land.wind.value=t
  for(const [x,y,z] of land.mills){
   for(let j=0;j<4;j++){
    const a=t*.48+j*Math.PI*.5
    put('box',0x73442b,x+cos(a)*2.97,y+sin(a)*2.97,z,6,.2,.17,0,0,a)
    put('box',0xffe9b3,x+cos(a)*3.9,y+sin(a)*3.9,z+.1,4.2,1.16,.12,0,0,a)
   }
  }
  const p=s.party.find(a=>a.i===focus)
  const rescue=s.beginnings&&s.day===1&&!camp
  const d=s.d-(camp?0:rescue?(s.beginnings.stage==='home'?-1:0):s.phase==='交戦'? -3:Math.min(6,s.party.length*.2))
  aim.set(p?p.x:road(d)+(rescue?.6:0),0,p?p.z:-d);aim.y=ground(aim.x,aim.z)+1.12
  center.lerp(aim,fresh?1:1-Math.exp(-real*5))
  const passing=s.others?.some(g=>g.met&&g.day===s.day&&g.land===s.land)
  const ease=(a,b)=>T.MathUtils.smoothstep(s.d,a,b)
  const look=auto&&!camp&&!p&&s.phase==='行軍'?Math.max(passing?ease(14,22)*(1-ease(32,42)):0,ease(81,95)*(1-ease(102,117))):0
  const tangent=Math.atan2(road(d-11)-road(d),11)
  const a=auto?(!p&&rescue?.28+.64*ease(17,27):!p&&!camp?tangent*.78+.18*sin(t*.093)+look*.46:.3*sin(t*.15)):yaw,b=auto?(camp?.52:rescue&&!p?.36:s.phase==='交戦'?.59:.182+.07*sin(t*.084)+look*.23):pitch
  const r=auto?(p?5.3:s.phase==='交戦'?22:camp?17:Math.min(19,6+s.party.length*.44))*(cam.aspect<.8?1.32:1):zoom
  if(auto){yaw=a;pitch=b;zoom=r}
  cam.position.set(center.x+r*cos(b)*sin(a),center.y+r*sin(b),center.z+r*cos(b)*cos(a))
  cam.position.y=max(cam.position.y,ground(cam.position.x,cam.position.z)+1)
  cam.lookAt(center.x+look*1.7,center.y+(auto&&!camp&&!p&&s.phase==='行軍'?r*(rescue?.038:.095-.062*look):0),center.z);cam.updateMatrixWorld()
  land.focus.value.copy(center)
  sky(camp?s.time:min(83,s.d*(rescue?1.38:.68)),t,cam,center)
  sparks.count=camp?64:s.land===2||s.land===3?220:0
  sparks.material.color.set(camp?0xffca54:s.land===2?0xf2faff:0xffabb9)
  for(let j=0;j<sparks.count;j++){
   const u=(j*.618+t*(camp?.5:.14))%1
   if(camp)stamp.position.set(road(s.d)+sin(j*11+t)*u,ground(road(s.d),-s.d)+u*4,-s.d+cos(j+t)*u)
   else stamp.position.set(center.x+sin(j*84)*10+u*4,(1-u)*13,center.z+sin(j*3.31)*16)
   const k=camp?.58*(1-u):.91
   stamp.scale.set(k,k*.66,k);stamp.updateMatrix();sparks.setMatrixAt(j,stamp.matrix)
  }
  sparks.instanceMatrix.needsUpdate=true
  hits.length=0;shade.count=0
  for(const m of [...s.party,...s.enemies]){
   stamp.position.set(m.x,ground(m.x,m.z)+.048,m.z)
   stamp.scale.set(.59,1,.46);stamp.updateMatrix();shade.setMatrixAt(shade.count++,stamp.matrix)
  }
  shade.instanceMatrix.needsUpdate=true
  for(let j=0;j<7;j++){
   const x=-18+((t*.9+j*2)%42),z=-d-31-j%3*2,y=7+sin(t*.7+j)*.35+j*.49
   for(const h of [-1,1])put('box',0x433536,x+h*.24,y,z,.58,.045,.14,0,-.34*h,h*.54*sin(t*5+j))
  }
  for(const a of s.party){
   actor(a,camp&&!(s.time>95&&a===s.party[s.day%s.party.length]),s.free)
   point.set(a.x,ground(a.x,a.z)+1,a.z).project(cam)
   if(point.z<1)hits.push([a.i,(point.x+1)*el.clientWidth/2,(1-point.y)*el.clientHeight/2])
  }
  const talk=s.speech&&s.time<s.speech.until?s.speech:null
  const down=s.party.filter(a=>a.hp<=0).sort((a,b)=>a.bleed-b.bleed)[0]
  const who=down||s.party.find(a=>a.i===talk?.id)||p
  const hit=who&&hits.find(h=>h[0]===who.i)
  label.hidden=!hit
  if(hit){
   const msg=who.name.split('・')[0]+(down?(down.care?'　救助中':'　負傷'):who.i===talk?.id?'「'+talk.text+'」':'　HP '+Math.ceil(who.hp))
   if(label.textContent!==msg)label.textContent=msg
   const edge=label.offsetWidth/2+9
   label.style.transform='translate(-50%,-100%) translate('+max(edge,min(el.clientWidth-edge,hit[1]))+'px,'+max(87,min(el.clientHeight-110,hit[2]-el.clientHeight*.085))+'px)'
  }
  if(rescue){
   actor(s.beginnings.child,false)
   actor({civilian:true,x:road(61)+1,z:-61,face:Math.PI},false)
   const x=road(13)-1.4,y=ground(x,-13)
   put('log',0x613623,x,y+.6,-13,.09,1.2,.09)
   for(const j of [-1,1])put('box',0xe31929,x+j*.17,y+1.1,-13,.42,.25,.16,0,0,j*.4)
  }else for(const a of guests(s,road))actor(a,false)
  for(const a of s.enemies)actor(a,false)
  fire.intensity=0
  if(camp){
   const x=road(s.d),z=-s.d,y=ground(x,z)
   fire.position.set(x,y+1.4,z);fire.intensity=41+6*sin(t*14)
   for(let j=0;j<3;j++){
    const tx=x+(j-1)*5,tz=z-8,ty=ground(tx,tz)
    put('cone',j===1?0xbe6539:0xccaa65,tx,ty+1.04,tz,3.9,3.15,3.9)
    put('cone',0x381e16,tx,ty+.67,tz+1.28,1.65,2,.96)
   }
   for(let i=0;i<9;i++){
    put('log',0x592412,x+.38*sin(i),y+.18,z+.38*cos(i),.21,1.08,.21,1.57,i)
    put('cone',i%2?0xffb316:0xff5210,x+.29*sin(i),y+.45,z+.29*cos(i),.54,1.4+.57*sin(t*9+i),.54,.18,i)
   }
  }
  caravan(s,camp)
  put.finish();renderer.render(scene,cam)
  if(real>.049&&real<.21&&ratio>1&&++slow>55){ratio=max(1,ratio-.25);slow=0;resize()}
 }
 return {draw,visit(active,id=-1){
  if(active&&!inVillage)roadCenter.copy(center)
  inVillage=active;auto=true;focus=id;still=0
  if(active&&id===monument.id)center.set(monument.x,1.82,monument.z)
  else if(active)center.set(1,1.45,.3)
  else center.copy(roadCenter)
 },follow(i){focus=i;auto=true},reset(){auto=true;focus=-1},dispose(){observer.disconnect();lettering.dispose();scene.userData.bank.dispose();release(scene);renderer.dispose();renderer.forceContextLoss()}}
}
