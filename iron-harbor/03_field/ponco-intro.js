import {seatTap} from '../integration/seat-controls.js';
// Intro ride is limited to the existing straight tutorial road. It never starts on load.
export function introRide(state,{turn=()=>{},notify=()=>{}}={}){
 let mode='ready',returning=false,ownTurn=false;
 const stop=(why)=>{if(ownTurn)state.turnTarget=null;ownTurn=false;mode='off';if(why)notify(why);};
 return {
   get mode(){return mode},
   start(){if(mode==='ready'&&state.atHome&&!state.departed&&!state.trip&&Math.abs(state.x)<2&&Math.abs(state.z)<2){mode='running';return true}return false},
   stop,
   input(user){
     if(mode==='off')return user;
     if(user.drive||user.steer||user.brake){stop();return user}
     if(mode!=='running')return user;
     if(state.disabled||state.destination||Math.abs(state.x)>4||state.z>4||state.z<-228||
        state.blockageTime>.22||state.time-state.lastImpact<.3){
       stop('PONCO：停止しました。ここからは手動運転です。');return {brake:true};
     }
     if(state.returns||state.stage==='home'){
       stop('PONCO：工房に到着しました。');return {brake:true};
     }
     if(state.stage==='return'&&!returning){
       returning=true;turn();ownTurn=true;
     }
     if(state.turnTarget!==null){
       if(!ownTurn){stop();return user}
       return user;
     }
     ownTurn=false;
     const heading=Math.atan2(-state.x,returning?-12:12);
     const error=Math.atan2(Math.sin(heading-state.heading),Math.cos(heading-state.heading));
     return {drive:Math.abs(error)>.45?0:.70,steer:Math.max(-1,Math.min(1,error*1.85))};
   }
 };
}
import {combatRide} from './ponco-combat.js';
export function installIntroRide(host,profile){
 const s=host.state;
 const introEligible=profile?.revision===0&&!profile?.returns&&s.stage==='outbound'&&!s.destination&&!s.cargo&&!s.hasPickedParts&&!Object.keys(s.cargoGoods||{}).length;
 const combat=combatRide(s);
 const ride=introRide(s,{turn:()=>host.turnAround(),notify:(t)=>host.toast(t,2200)});
 const b=document.createElement('button');
 b.id='ponco-intro-drive';b.className='press';b.type='button';
 b.textContent='PONCOで出発';
 b.style.cssText='position:absolute;left:var(--left);top:calc(var(--top) + 120px);min-height:44px;padding:0 9px;border-radius:8px;background:#174579;color:white;border:1px solid #75a9d6;font-size:12px;font-weight:700';
 const combatButton=document.createElement('button');
 combatButton.type='button';combatButton.dataset.poncoCombat='';combatButton.textContent='PONCO運転';
 document.querySelector('.adventure-seat-tools').append(combatButton);
 seatTap(combatButton,()=>{
   if(host.paused)return;
   if(ride.mode==='running'){ride.stop();return}
   if(combat.active){combat.stop();return}
   if(combat.start()){host.preferPassengerView();host.toast('PONCO運転中。照準と発射はあなたが操作。',2200);}
   else host.toast('PONCO：道に出て、進む方向を向いてください。',2000);
 });
 if(introEligible)document.querySelector('#field-hud').append(b);
 b.addEventListener('click',()=>{
   if(host.paused)return;
   if(ride.mode==='ready'&&ride.start()){
     b.textContent='手動運転に戻す';
     host.preferPassengerView();
     host.toast('PONCO運転中。操作で交代。',2200);
   }else ride.stop();
 });
 host.setIntroInput(u=>ride.mode==='running'?ride.input(u):combat.input(u));
 const off=host.on('render',()=>{
   b.hidden=s.townSeat||host.paused||ride.mode==='off';
   const active=combat.active||ride.mode==='running';
   const label=active?'手動に戻す':'PONCO運転';
   if(combatButton.textContent!==label){
     combatButton.textContent=label;combatButton.setAttribute('aria-pressed',String(active));
   }
   combatButton.hidden=s.townSeat||host.paused||!!s.tier||!!s.disabled||(!active&&s.crewView==='drive');
 });
 const manual=document.querySelector('#field-turn');
 const cancelTurn=()=>{ride.stop();combat.stop();};
 manual?.addEventListener('click',cancelTurn,true);
 const cancelKey=e=>{if(e.code==='KeyQ')cancelTurn()};
 const cancelBlur=()=>{if(ride.mode==='running')ride.stop();combat.stop();};
 const offTravel=host.on('fast-travel',cancelTurn),offSeat=host.on('town-seat',({mounted})=>{if(mounted){if(ride.mode==='running')ride.stop();combat.stop();}});
 const cancelHidden=()=>{if(document.hidden)cancelBlur()};
 addEventListener('keydown',cancelKey,true);
 addEventListener('blur',cancelBlur);
 document.addEventListener('visibilitychange',cancelHidden);
 return ()=>{off();offTravel();offSeat();b.remove();combatButton.remove();manual?.removeEventListener('click',cancelTurn,true);removeEventListener('keydown',cancelKey,true);removeEventListener('blur',cancelBlur);document.removeEventListener('visibilitychange',cancelHidden);};
}
