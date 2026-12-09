import {createCrateTrial} from './debris.mjs?v=23';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {applyOutfitToWrestler} from '../js/actors/outfit_variants.mjs';
const $=x=>document.getElementById(x); const W=960,H=464;
const scene=new T.Scene();scene.background=new T.Color(0x142330);
scene.fog=new T.FogExp2(0x142330,.065);
const render=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});render.setSize(W,H);render.setPixelRatio(1);
render.outputColorSpace=T.SRGBColorSpace;
const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
$('view').append(canvas);const ctx=canvas.getContext('2d');
scene.add(new T.HemisphereLight(0xe9f5fa,0x526077,2.15));
const key=new T.DirectionalLight(0xffe3bb,2.8);key.position.set(-3,6,1);scene.add(key);
const rim=new T.DirectionalLight(0x8bbcf2,1.25);rim.position.set(3,3,-4);scene.add(rim);
const mat=new T.Mesh(new T.PlaneGeometry(34,34),new T.MeshStandardMaterial({color:0x314a55,roughness:.92}));
mat.rotation.x=-Math.PI/2;scene.add(mat);
const grid=new T.GridHelper(20,40,0x606f74,0x405563);grid.position.y=.001;scene.add(grid);
const shadowOnly=document.createElement('canvas');shadowOnly.width=128;shadowOnly.height=128;
const cx=shadowOnly.getContext('2d'),gr=cx.createRadialGradient(64,64,4,64,64,62);
gr.addColorStop(0,'rgba(3,12,17,.68)');gr.addColorStop(.42,'rgba(3,12,17,.36)');gr.addColorStop(1,'rgba(3,12,17,0)');
cx.fillStyle=gr;cx.fillRect(0,0,128,128);
const soft=new T.CanvasTexture(shadowOnly);
const shadows=[];
const poses=[await new GLTFLoader().loadAsync('./lariat-mat-roll.glb'),await new GLTFLoader().loadAsync('./lariat-mat-roll.glb')].map((o,i)=>{
 // Existing game vertex color paint; stage uses the stock bare-shoe geometry for
 // direct comparability with the audit, not the additional shoe props.
 const outfit=applyOutfitToWrestler(T,o.scene,i?'bobby_punk':'tank_detective',null);
 for(const obj of outfit.accessoryMeshes||[]) if(obj.name.includes('-tie-')) obj.visible=false;
 scene.add(o.scene);o.scene.traverse(p=>{if(p.isSkinnedMesh)p.frustumCulled=false;});
 for(const n of ['pelvis','spine_03','foot_l','foot_r']){
  const m=new T.Mesh(new T.PlaneGeometry(n.startsWith('foot')?.43:.86,.66),
   new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false}));
  m.rotation.x=-Math.PI/2;scene.add(m);shadows.push([o.scene.getObjectByName(n),m]);
 }
 const body=o.scene.getObjectByName('SuperHero_Male');
 return {o,body,m:new T.AnimationMixer(o.scene),scene:o.scene,action:null};
});
const takeInfo=await fetch('./takes.json?v=23').then(r=>r.json());
const fxTrack=await fetch('./fx_track.json?v=23').then(r=>r.json());
let fxMode='hit',lastFx=null;
const fxCrates=Object.fromEntries(Object.entries(fxTrack.cases).map(([name,row])=>[name,createCrateTrial(T,scene,row.center,fxTrack.debris)]));
function moveFx(i,f){
  let state=null;
  for(const [name,crate] of Object.entries(fxCrates)){
    const row=fxTrack.cases[name], show=i===fxTrack.take && name===fxMode;
    crate.setVisible(show);
    if(show) state=crate.replayAt(row.frame===null?-1:(f-row.frame)/30,row.direction);
  }
  lastFx=state;return state;
}

const names=['その場で倒れる','着地してから横に転がる','一歩踏ん張って崩れる','落ちる途中で横ひねり','上位版：ウエスタン'];
takeInfo.takes.forEach((x,i)=>{if(x.id==='LariatMatRoll')$('take').add(new Option(names[i],String(i)))});
const camera=new T.OrthographicCamera(-3.15,3.15,1.52,-1.52,.1,40);
const look=new T.Vector3(0,.82,.52);
function cam(angle,width=6.30){
 const h=width*(H/W)/2;camera.left=-width/2;camera.right=width/2;camera.top=h+.12;camera.bottom=-h-.10;
 const off=angle===0?[-7,1.38,-.82]:angle===1?[-6,2.15,-3.1]:[-1.8,3.35,6.85];
 camera.position.set(...off).add(look);camera.lookAt(look);camera.updateProjectionMatrix();
}
let active=-1,actangle=0,current=1,rate=1,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
const p=new T.Vector3();const namesB=['標準の背中落ち','着いてから回る','立ち直りかけて崩れる','空中で低く回る','くの字から短く叩き落とす'];
function pose(i,f){
 const take=takeInfo.takes[i];
 if(i!==active){poses.forEach(({o,m},k)=>{
   m.stopAllAction();const action=m.clipAction(o.animations.find(c=>c.name===take[k?'receiver':'attacker']));
   action.reset().setLoop(T.LoopOnce,0);action.clampWhenFinished=true;action.play();poses[k].action=action;
 });active=i;}
 poses.forEach(({action,m,scene})=>{action.time=Math.min(f/30,action.getClip().duration);action.paused=true;m.update(0);scene.updateMatrixWorld(true);});
 for(const [bone,m] of shadows){
  bone.getWorldPosition(p);
  m.position.set(p.x,.003,p.z);m.material.opacity=T.MathUtils.clamp(1.04-p.y*.95,.1,1)*.74;
 }
 return take;
}
function draw(i,f,angle=0,label='',size=6.65){
 const take=pose(i,f);const crateState=moveFx(i,f); $('view').dataset.fx=crateState?.broken?(crateState.active?'burst':'clear'):'intact';cam(angle,size);render.render(scene,camera);
 ctx.drawImage(render.domElement,0,0);
 ctx.fillStyle='#0d1821';ctx.fillRect(0,0,W,60);ctx.fillRect(0,H-43,W,43);
 ctx.font='600 22px system-ui';ctx.fillStyle='#dbe8e8';ctx.fillText(String(i+1).padStart(2,'0')+'  '+names[i],25,37);
 ctx.font='15px system-ui';ctx.fillStyle='#a8c6cb';ctx.textAlign='right';ctx.fillText(label||(['横','斜め','正面寄り'][angle])+'  /  '+namesB[i],W-23,34);ctx.textAlign='left';
 const x=q=>238+(q-1)/(takeInfo.end_frame-1)*548;
 ctx.strokeStyle='#526775';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x(1),H-21);ctx.lineTo(x(takeInfo.end_frame),H-21);ctx.stroke();
 function tick(n,color,txt){ctx.fillStyle=color;ctx.fillRect(x(n)-1,H-30,3,19);ctx.font='14px system-ui';ctx.fillText(txt,x(n)+7,H-22);}
 tick(take.impact.frame,'#f3aa5d','接触');tick(take.landing.frame,'#87cdc8','マット');
 ctx.fillStyle='#edf7f7';ctx.fillRect(x(f)-2,H-10,5,5);
 ctx.font='14px system-ui';ctx.fillText('f'+Math.round(f)+' / 30fps',26,H-17);
 if(Math.abs(f-take.impact.frame)<1.01||Math.abs(f-take.landing.frame)<1.01){
  ctx.fillStyle=Math.abs(f-take.impact.frame)<1.01?'#f3aa5d':'#87cdc8';ctx.fillRect(0,59,W,2);
 }
}
function tick(t){const prev=tick.at||t;tick.at=t;if(playing){current+=Math.min(90,t-prev)/1000*30*rate;if(current>takeInfo.end_frame+9)current=1;
 const f=Math.min(current,takeInfo.end_frame);draw(+$('take').value,f,actangle);$('timeline').value=f;
 }requestAnimationFrame(tick);}
$('take').onchange=()=>{current=1;draw(+$('take').value,current,actangle);};
$('timeline').oninput=()=>{playing=false;$('play').textContent='再生';current=+$('timeline').value;draw(+$('take').value,current,actangle);};
$('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'一時停止':'再生';};
$('speed').onclick=()=>{rate=rate===1?.5:1;$('speed').textContent=rate===1?'速度：等倍':'速度：0.5倍';};
$('cam').onclick=()=>{actangle=(actangle+1)%3;$('cam').textContent='角度：'+['横','斜め','正面寄り'][actangle];draw(+$('take').value,current,actangle);};
const hitButton=$('box-hit'), missButton=$('box-miss');
function setBoxMode(mode){
 fxMode=mode; current=1; $('timeline').value=current;
 for(const [button,k] of [[hitButton,'hit'],[missButton,'miss']])button.setAttribute('aria-pressed',String(k===mode));
 if(!playing){playing=true;$('play').textContent='一時停止';}
 draw(fxTrack.take,current,actangle,mode==='hit'?'当たる位置':'外れた位置');
}
hitButton.onclick=()=>setBoxMode('hit');
missButton.onclick=()=>setBoxMode('miss');
if(!playing)$('play').textContent='再生';
$('note').hidden=true; document.getElementById('stage-controls').hidden=false; document.getElementById('timeline').hidden=false;
draw(fxTrack.take,1);requestAnimationFrame(tick);
