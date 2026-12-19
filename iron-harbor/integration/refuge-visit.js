import {makeRefugeInterior} from '../03_field/refuge-interior.js';
import {makeGardenRoom} from '../03_field/garden-room.js';
import {OLD_STAIR} from '../03_field/refuge-site.js';
// A short on-foot walk in the reclaimed approach to the existing home workshop.
export function createRefugeVisit(host,onShop,onLocation=()=>{}){
 const T=host.THREE,s=host.state;
 const el=document.createElement('section');el.className='refuge-visit';el.hidden=true;
 el.setAttribute('aria-label','炉ノ窪の地下街');
 el.innerHTML=`<div class="garden-pan" aria-hidden="true"></div>
 <header><small>炉ノ窪　／　旧水路</small><b>水耕庭園</b></header>
 <div class="garden-info"><span>長押しで歩く・ドラッグで見回す</span></div>
 <div class="garden-step" aria-label="庭園の移動"><button type="button" data-step="-1" aria-label="前へ歩く">▲</button><button type="button" data-step="1" aria-label="後ろへ歩く">▼</button></div>
 <nav aria-label="地下街の行き先"><button type="button" data-refuge-switch>灯の広間</button><button type="button" data-refuge-shop>工房に入る</button><button type="button" data-refuge-exit>地上へ戻る</button></nav>`;
 document.body.append(el);
 const shop=el.querySelector('[data-refuge-shop]'),exit=el.querySelector('[data-refuge-exit]'),swap=el.querySelector('[data-refuge-switch]'),pan=el.querySelector('.garden-pan'),name=el.querySelector('header b');
 let hall,garden,place='garden',active=false,atBench=false,t=0,priorFocus=null,cinema=null,first=true;
 const hud=document.querySelector('#field-hud'),fast=window.matchMedia('(prefers-reduced-motion: reduce)');
 function showPlace(kind){stop();place=kind;el.dataset.zone=kind;el.dataset.place=kind;
   if(kind==='hall')hall??=makeRefugeInterior();
   else garden??=makeGardenRoom();
   name.textContent=kind==='garden'?'水耕庭園':'灯の広間';swap.textContent=kind==='garden'?'灯の広間':'水耕庭園';
   el.classList.toggle('garden-hint',kind==='garden'&&first);el.querySelector('.garden-step').inert=kind!=='garden';
 }
 function enter(opts){
   if(active||s.townSeat)return false;
   const fromBelow=opts?.fromBelow===true;
   priorFocus=document.activeElement;active=true;atBench=false;t=fromBelow?.54:0;first=true;
   if(fromBelow&&opts.place==='hall')showPlace('hall');else{showPlace('garden');garden.reset(fromBelow||fast.matches);}document.body.classList.add('in-refuge');s.inUnderhall=true;
   el.hidden=false;el.dataset.place=fromBelow?place:'stair';hud.inert=true;host.setPaused(true);swap.focus({preventScroll:true});onLocation(place);return true;
 }
 function leave(){
   if(!active||atBench)return false;stop();
   active=false;s.inUnderhall=false;el.hidden=true;hud.inert=false;document.body.classList.remove('in-refuge');
   host.setPaused(false);const f=priorFocus?.matches?.('button')?priorFocus:document.querySelector('#field-action');
   f?.focus({preventScroll:true});onLocation('surface');return true;
 }
 function open(){if(!active||atBench)return;stop();atBench=true;el.hidden=true;onLocation('bench');onShop();}
 function closeWorkshop(){if(!active)return;atBench=false;showPlace('hall');el.hidden=false;hud.inert=true;host.setPaused(true);shop.focus({preventScroll:true});onLocation(place);}
 // Field controls can suppress a compatibility click after a touch drag. Accept
 // a genuine touch release on these buttons too, without firing twice.
 let consumedTouch=null;
 function absorbCompatibilityClick(e){
   const c=consumedTouch;
   if(!c || performance.now()-c.time>600 || !e.detail || Math.hypot(e.clientX-c.x,e.clientY-c.y)>12)return;
   consumedTouch=null;e.preventDefault();e.stopImmediatePropagation();
 }
 const nextPress=()=>{consumedTouch=null;};
 window.addEventListener('pointerdown',nextPress,true);
 window.addEventListener('click',absorbCompatibilityClick,true);
 function action(btn,fn){
  let finger=null,lastTouch=-Infinity;
  btn.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')finger={id:e.pointerId,x:e.clientX,y:e.clientY};});
  btn.addEventListener('pointerup',e=>{const f=finger;finger=null;if(!f||e.pointerId!==f.id||Math.hypot(e.clientX-f.x,e.clientY-f.y)>12)return;
    lastTouch=performance.now();consumedTouch={x:e.clientX,y:e.clientY,time:lastTouch};e.preventDefault();fn();});
  btn.addEventListener('pointercancel',()=>{finger=null;});
  btn.addEventListener('click',e=>{if(!e.detail||performance.now()-lastTouch>650)fn();});
 }
 action(shop,open);action(exit,leave);action(swap,()=>{if(active&&!atBench){showPlace(place==='garden'?'hall':'garden');onLocation(place);}});
 let walkId=null,drag=null;const held=new Set();
 function stop(){walkId=null;drag=null;held.clear();garden?.stop();}
 function interacted(){first=false;el.classList.remove('garden-hint');}
 const ready=()=>active&&!atBench&&place==='garden';
 const sync=()=>{let k=0;if(held.has('ArrowUp')||held.has('KeyW'))k--;if(held.has('ArrowDown')||held.has('KeyS'))k++;garden?.setMove(k);};
 const key=e=>{
   if(!active||atBench)return;
   if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(e.type==='keydown'&&!e.repeat)leave();return;}
   if(!ready()||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyA','KeyD'].includes(e.code))return;
   e.preventDefault();e.stopImmediatePropagation();interacted();
   if(e.type==='keydown')held.add(e.code);else held.delete(e.code);sync();
 };
 window.addEventListener('keydown',key,true);window.addEventListener('keyup',key,true);
 const blur=()=>stop(),vis=()=>{if(document.hidden)stop();};window.addEventListener('blur',blur);document.addEventListener('visibilitychange',vis);
 for(const b of el.querySelectorAll('[data-step]')){
  b.addEventListener('pointerdown',e=>{if(!ready()||walkId!==null)return;e.preventDefault();walkId=e.pointerId;b.setPointerCapture(e.pointerId);interacted();garden.setMove(Number(b.dataset.step));});
  const release=e=>{if(e.pointerId!==walkId)return;walkId=null;garden?.stop();};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,release);
 }
 pan.addEventListener('pointerdown',e=>{if(!ready()||drag)return;pan.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};interacted();});
 pan.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;
  const f=2.15/Math.max(320,Math.min(el.clientWidth,el.clientHeight));garden.look((drag.x-e.clientX)*f,(e.clientY-drag.y)*f*.82);drag.x=e.clientX;drag.y=e.clientY;});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])pan.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null;});
 function draw(renderer,aspect,dt){
   if(!active||atBench)return;dt=Math.min(.085,dt||0);t+=dt;
   if(t<.53&&!fast.matches){
     const {x,z}=OLD_STAIR,y=host.heightAt(x,z),k=t/.53;cinema??=new T.PerspectiveCamera(57,aspect,.10,900);
     cinema.aspect=aspect;cinema.updateProjectionMatrix();cinema.position.set(x+4-2.4*k,y+1.83-.10*k,z+1.32-.52*k);
     cinema.lookAt(x-2.62,y+1.73-.27*k,z-.87);renderer.render(host.scene,cinema);
   }else{
    el.dataset.place=place;
    if(place==='garden'){if(held.has('KeyA')||held.has('ArrowLeft'))garden.look(-dt,0);if(held.has('KeyD')||held.has('ArrowRight'))garden.look(dt,0);
      garden.draw(renderer,aspect,dt,fast.matches?0:t);
      if(t>7&&first)el.classList.remove('garden-hint');
    }else hall.draw(renderer,aspect,2+t);
   }
 }
 function dispose(){if(active){atBench=false;leave();}window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',key,true);
   window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',vis);window.removeEventListener('pointerdown',nextPress,true);
   window.removeEventListener('click',absorbCompatibilityClick,true);hall?.dispose();garden?.dispose();el.remove();}
 return {enter,leave,closeWorkshop,draw,dispose,cancelMotion:stop,get active(){return active;},get location(){return active?(atBench?'workshop':place):'surface';},get gardenPosition(){return garden?.position;}};
}
