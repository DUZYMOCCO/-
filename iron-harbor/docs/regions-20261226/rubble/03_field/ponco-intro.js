import {seatTap} from '../integration/seat-controls.js';
import {combatRide} from './ponco-combat.js';
import {byId} from './world.js';
import {createTripNarrator,tripCargo,tripDelivered} from './ponco-trip.js';
// Intro ride is limited to the existing straight tutorial road. It never starts on load.
export function introRide(state,{turn=()=>{},notify=()=>{}}={}){
 let mode='ready',returning=false,ownTurn=false,initialReturns=0,delivered={},returned=false;
 const road=combatRide(state,{network:[[[0,14],[0,-237]]],topDrive:.60});
 const parkedAtBase=()=>state.atHome&&!state.departed;
 const stop=(why)=>{road.stop();if(ownTurn)state.turnTarget=null;ownTurn=false;mode='off';if(why)notify(why);};
 const begin=()=>{mode='running';returning=false;ownTurn=false;returned=false;initialReturns=state.returns||0;delivered={...(state.delivered||{})}};
 const deliveredSince=()=>tripDelivered(delivered,state.delivered);
 return {
   get mode(){return mode},
   // 工房へ帰着して止まった直後だけ、同じボタンから再出発できる。
   get restartable(){return mode==='off'&&returned&&parkedAtBase()&&!state.destination&&!state.tier&&!state.disabled&&!(state.evacuationMode&&state.evacuationMode!=='vehicle')},
   start(){
     const first=mode==='ready'&&!state.trip&&parkedAtBase()&&Math.abs(state.x)<2&&Math.abs(state.z)<2;
     const again=mode==='off'&&returned&&parkedAtBase();
     if(!(first||again))return false;
     if(again&&(state.destination||state.tier||state.disabled||(state.evacuationMode&&state.evacuationMode!=='vehicle')))return false;
     // 再出発は既存の turn で道の方へ向き直す。向きを変える操作は増やさない。
     begin();
     if(again){turn();ownTurn=true;}
     return true;
   },
   stop,
   input(user){
     if(mode==='off')return user;
     if(user.drive||user.steer||user.brake){stop();return user}
     if(mode!=='running')return user;
     if(state.disabled||state.destination||Math.abs(state.x)>4||state.z>4||state.z<-228||
        state.tier||state.evacuationMode&&state.evacuationMode!=='vehicle'){
       stop(state.destination?'PONCO：停止しました。'+(byId[state.destination]?.name??'目的地')+'へは手動で。':'PONCO：停止しました。ここからは手動運転です。');return {brake:true};
     }
     if(returning&&state.atHome&&state.returns>initialReturns){
       returned=true;
       const gave=deliveredSince();
       stop('PONCO：工房に到着しました。'+(gave?'納品 '+gave:''));
       return {brake:true};
     }
     if(state.stage==='return'&&!returning){
       returning=true;road.stop();turn();ownTurn=true;
       const cargo=tripCargo(state);
       notify('PONCO：回収完了。'+(cargo?cargo+'　':'')+'工房へ戻ります。');
     }
     if(returning&&state.atHome&&!state.departed){
       stop('PONCO：帰路を終了しました。工房への搬入は完了していません。');return {brake:true};
     }
     if(state.turnTarget!==null){
       if(!ownTurn){stop();return user}
       return user;
     }
     ownTurn=false;
     if(!road.active&&!road.start()){
       stop('PONCO：停止しました。ここからは手動運転です。');return {brake:true};
     }
     const next=road.input(user);
     if(!road.active)stop('PONCO：停止しました。ここからは手動運転です。');
     return next;
   }
 };
}
export function combatRideRefusal(state){
 if(state.destination)return 'PONCO：地図で指定した目的地への自動運転はまだできません。地図の案内に沿って手動で進んでください。';
 if(state.turnTarget!==null||state.hold)return 'PONCO：旋回や停車中は運転を交代できません。';
 return 'PONCO：道に出て、進む方向を向いてください。';
}
export function introEligible(profile,s){
 return profile?.revision===0&&!profile?.returns&&s.stage==='outbound'&&!s.destination&&!s.cargo&&!s.hasPickedParts&&!Object.keys(s.cargoGoods||{}).length;
}
// Shown only while the first-departure button is still waiting to be used.
export const INTRO_GUIDE='PONCOは車を運転する仲間です';
export function introGuideVisible(eligible,mode,hidden){
 return Boolean(eligible)&&mode==='ready'&&!hidden;
}
// Start (or stop) the tutorial PONCO ride from the departure button. The seat
// view is left exactly where the player put it; only the player's own view key
// (cycleCrewView) changes the camera seat.
export function startIntroRide(ride,announce=()=>{}){
 if(ride.mode==='running'){ride.stop();return false}
 if(!ride.start())return false;
 announce('PONCO運転中。操作で交代。',2200);
 return true;
}
export function installIntroRide(host,profile){
 const s=host.state;
 const eligible=introEligible(profile,s);
 const combat=combatRide(s);
 const ride=introRide(s,{turn:()=>host.turnAround(),notify:(t)=>host.toast(t,2200)});
 const trip=createTripNarrator(s,{say:(t,ms)=>host.toast(t,ms)});
 let narrating=false,combatWasActive=false;
 const b=document.createElement('button');
 b.id='ponco-intro-drive';b.className='press';b.type='button';
 b.textContent='PONCOで出発';
 b.style.cssText='position:absolute;left:var(--left);top:calc(var(--top) + 120px);min-height:44px;padding:0 9px;border-radius:8px;background:#174579;color:white;border:1px solid #75a9d6;font-size:12px;font-weight:700';
 const note=document.createElement('p');note.id='ponco-intro-note';note.className='ponco-intro-note';note.textContent=INTRO_GUIDE;
 note.style.cssText='position:absolute;left:calc(var(--left) + 104px);top:calc(var(--top) + 130px);margin:0;max-width:min(190px,calc(100vw - var(--left) - 104px - var(--right)));padding:3px 7px;border-left:2px solid #75a9d6;border-radius:0 5px 5px 0;background:#12161fcc;color:#f3e6cc;font-size:12px;font-weight:600;line-height:1.4;letter-spacing:.02em;text-shadow:0 1px 2px #000;pointer-events:none';
 const combatButton=document.createElement('button');
 combatButton.type='button';combatButton.dataset.poncoCombat='';combatButton.textContent='PONCO運転';
 document.querySelector('.adventure-seat-tools').append(combatButton);
 seatTap(combatButton,()=>{
   if(host.paused)return;
   if(ride.mode==='running'){ride.stop();return}
   if(combat.active){combat.stop();host.releasePassengerView?.();return}
   if(combat.start()){host.preferPassengerView();host.toast('PONCO運転中。照準と発射はあなたが操作。',2200);}
   else host.toast(combatRideRefusal(s),2800);
 });
 if(eligible){document.querySelector('#field-hud').append(b,note);b.setAttribute('aria-describedby','ponco-intro-note');}
 b.addEventListener('click',()=>{
   if(host.paused)return;
   startIntroRide(ride,(t,ms)=>host.toast(t,ms));
 });
 host.setIntroInput(u=>{
   if(ride.mode==='running')return ride.input(u);
   const was=combat.active,next=combat.input(u);
   if(was&&!combat.active)host.releasePassengerView?.();
   return next;
 });
 const offTrip=host.on('event',e=>{
   if(ride.mode==='running')trip.observe(e);
   if(e.type==='return'||e.type==='arrive'||e.type==='workshop'||e.type==='fast-travel')host.releasePassengerView?.();
 });
 const off=host.on('render',()=>{
   if(combatWasActive&&!combat.active)host.releasePassengerView?.();
   combatWasActive=combat.active;
   if(ride.mode==='running'){
     if(!narrating){trip.begin();narrating=true}
     trip.update();
   }else narrating=false;
   b.hidden=s.townSeat||host.paused||(ride.mode==='off'&&!ride.restartable);
   const driveLabel=ride.mode==='running'?'手動運転に戻す':(ride.mode==='off'&&ride.restartable?'PONCOで再出発':'PONCOで出発');
   if(b.textContent!==driveLabel)b.textContent=driveLabel;
   note.hidden=!introGuideVisible(eligible,ride.mode,b.hidden);
   const active=combat.active||ride.mode==='running';
   host.setAutoDriving?.(active);
   const label=active?'手動に戻す':'PONCO運転';
   if(combatButton.textContent!==label){
     combatButton.textContent=label;combatButton.setAttribute('aria-pressed',String(active));
   }
   combatButton.hidden=s.townSeat||host.paused||!!s.tier||!!s.disabled||(!active&&s.crewView==='drive');
 });
 const manual=document.querySelector('#field-turn');
 const cancelTurn=()=>{ride.stop();combat.stop();host.releasePassengerView?.();};
 manual?.addEventListener('click',cancelTurn,true);
 const cancelKey=e=>{if(e.code==='KeyQ')cancelTurn()};
 const cancelBlur=()=>{if(ride.mode==='running')ride.stop();combat.stop();host.releasePassengerView?.();};
 const offTravel=host.on('fast-travel',cancelTurn),offSeat=host.on('town-seat',({mounted})=>{if(mounted){if(ride.mode==='running')ride.stop();combat.stop();host.releasePassengerView?.();}});
 const cancelHidden=()=>{if(document.hidden)cancelBlur()};
 addEventListener('keydown',cancelKey,true);
 addEventListener('blur',cancelBlur);
 document.addEventListener('visibilitychange',cancelHidden);
 return ()=>{host.setAutoDriving?.(false);off();offTrip();offTravel();offSeat();b.remove();note.remove();combatButton.remove();manual?.removeEventListener('click',cancelTurn,true);removeEventListener('keydown',cancelKey,true);removeEventListener('blur',cancelBlur);document.removeEventListener('visibilitychange',cancelHidden);};
}
