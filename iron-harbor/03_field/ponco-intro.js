import {seatTap} from '../integration/seat-controls.js';
import {combatRide} from './ponco-combat.js';
import {byId} from './world.js';
import {fieldNavigation} from './controls.js';
import {mapPlaceName} from './map-surface.js';
import {createTripNarrator,tripCargo,tripDelivered} from './ponco-trip.js';

const SALVAGE_NAME=mapPlaceName(byId.salvage);
const NO_DRIVE_LABEL='PONCO：今は走りません';

// Driver-seat PONCO choice, derived from the existing material round-trip and
// the existing road co-driver only. It never writes state.destination and never
// turns a player-chosen destination into a new auto-drive. The destination and
// its execution are one visible choice only while the official round-trip can
// really start; otherwise the seat shows up-front "will not drive" guidance
// instead of an action that refuses in text after a press.
export function poncoDriverChoice(state,{
  rideRunning=false,rideCanStart=false,combatActive=false,combatCanStart=false,destinationActive=false,
}={}){
  if(rideRunning||combatActive)
    return {mode:'manual',action:'manual',label:'手動に戻す',detail:''};
  if(rideCanStart)
    return {mode:'round-trip',action:'round-trip',destination:'salvage',
      label:'PONCO：'+SALVAGE_NAME+'へ往復',detail:'PONCOで'+SALVAGE_NAME+'へ往復'};
  if(state?.destination)
    return {mode:'guide',action:null,label:NO_DRIVE_LABEL,detail:combatRideRefusal(state)};
  if(!destinationActive)
    return {mode:'guide',action:null,label:NO_DRIVE_LABEL,detail:'PONCO：行き先がないため走りません。'};
  if(combatCanStart)
    return {mode:'combat',action:'combat',label:'PONCO運転',detail:''};
  return {mode:'guide',action:null,label:NO_DRIVE_LABEL,detail:combatRideRefusal(state)};
}

// Intro ride is limited to the existing straight tutorial road. It never starts on load.
export function introRide(state,{turn=()=>{},notify=()=>{}}={}){
 let mode='ready',returning=false,ownTurn=false,initialReturns=0,delivered={},returned=false;
 const road=combatRide(state,{network:[[[0,14],[0,-237]]],topDrive:.60});
 const parkedAtBase=()=>state.atHome&&!state.departed;
 const firstPossible=()=>mode==='ready'&&!state.trip&&parkedAtBase()&&Math.abs(state.x)<2&&Math.abs(state.z)<2&&!state.destination;
 const againPossible=()=>mode==='off'&&returned&&parkedAtBase()&&!state.destination&&!state.tier&&!state.disabled&&!(state.evacuationMode&&state.evacuationMode!=='vehicle');
 const stop=(why)=>{road.stop();if(ownTurn)state.turnTarget=null;ownTurn=false;mode='off';if(why)notify(why);};
 const begin=()=>{mode='running';returning=false;ownTurn=false;returned=false;initialReturns=state.returns||0;delivered={...(state.delivered||{})}};
 const deliveredSince=()=>tripDelivered(delivered,state.delivered);
 return {
   get mode(){return mode},
   // The existing material round-trip's real leg goal, for read-only display.
   // The return leg starts as soon as the pickup switches the state to return.
   get goal(){return mode!=='running'?null:(returning||state.stage==='return')?'workshop':'salvage'},
   // 工房へ帰着して止まった直後だけ、同じボタンから再出発できる。
   get restartable(){return againPossible()},
   // Read-only: true only while the existing round-trip can really start.
   get canStart(){return firstPossible()||againPossible()},
   start(){
     const again=againPossible();
     if(!(firstPossible()||again))return false;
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
 // The existing round-trip has a real leg goal; narration reads it instead of
 // promoting the story overlook while PONCO is still on the outward road.
 const trip=createTripNarrator(s,{say:(t,ms)=>host.toast(t,ms),goal:()=>ride.goal});
 let narrating=false,combatWasActive=false;
 const b=document.createElement('button');
 b.id='ponco-intro-drive';b.className='press';b.type='button';
 b.textContent='PONCOで出発';
 b.style.cssText='position:absolute;left:var(--left);top:calc(var(--top) + 120px);min-height:44px;padding:0 9px;border-radius:8px;background:#174579;color:white;border:1px solid #75a9d6;font-size:12px;font-weight:700';
 const note=document.createElement('p');note.id='ponco-intro-note';note.className='ponco-intro-note';note.textContent=INTRO_GUIDE;
 note.style.cssText='position:absolute;left:calc(var(--left) + 104px);top:calc(var(--top) + 130px);margin:0;max-width:min(190px,calc(100vw - var(--left) - 104px - var(--right)));padding:3px 7px;border-left:2px solid #75a9d6;border-radius:0 5px 5px 0;background:#12161fcc;color:#f3e6cc;font-size:12px;font-weight:600;line-height:1.4;letter-spacing:.02em;text-shadow:0 1px 2px #000;pointer-events:none';
 const combatButton=document.createElement('button');
 combatButton.type='button';combatButton.dataset.poncoCombat='';combatButton.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><g data-ponco-face><path d="M12 6V3m-6 4h12l2 3v7l-2 3H6l-2-3v-7zM8 13h1m6 0h1m-6 4h4"/></g><g data-ponco-hand><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M5 9l5 2m9-2-5 2m-2 3v6"/></g></svg><span aria-hidden="true"></span>';
 document.querySelector('.adventure-seat-tools').append(combatButton);
 const driverChoice=()=>poncoDriverChoice(s,{
   rideRunning:ride.mode==='running',
   rideCanStart:ride.canStart,
   combatActive:combat.active,
   combatCanStart:combat.canStart(),
   destinationActive:fieldNavigation(s,null,ride.goal).active,
 });
 seatTap(combatButton,()=>{
   if(host.paused)return;
   if(s.crewView==='drive'){
     const choice=driverChoice();
     if(choice.action==='manual'){
       if(ride.mode==='running'){ride.stop();return}
       if(combat.active){combat.stop();host.releasePassengerView?.();return}
       return;
     }
     if(choice.action==='round-trip'){
       startIntroRide(ride,(t,ms)=>host.toast(t,ms));
       return;
     }
     if(choice.action==='combat'){
       if(combat.start()){host.preferPassengerView();host.toast('PONCO運転中。照準と発射はあなたが操作。',2200);}
       return;
     }
     // A formerly available control may have been pressed exactly as eligibility changed.
     host.toast(choice.detail||combatRideRefusal(s),2800);
     return;
   }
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
   // The PONCO control stays available in every seat. In the driver seat it
   // never offers arbitrary-destination auto-drive: only the existing official
   // round-trip is one visible destination+action choice while it can start,
   // and otherwise it shows up-front "won't drive" guidance instead of
   // refusing in text after a press.
   const active=combat.active||ride.mode==='running';
   const driverSeat=s.crewView==='drive';
   const choice=driverSeat?driverChoice():null;
   // In the driver seat the seat control is the one PONCO entry: it carries
   // the destination+action while the official round-trip can start, shows
   // no-drive guidance otherwise, and keeps "手動運転に戻す" while running.
   // One control for the actual action, never a persistent disabled card.
   b.hidden=true;
   note.hidden=true;
   host.setAutoDriving?.(active,ride.goal);
   const canStart=driverSeat?!!choice.action:!s.destination&&combat.canStart();
   const hidden=!!(s.townSeat||host.paused||s.tier||s.disabled||(!active&&!canStart));
   if(hidden&&!combatButton.hidden&&document.activeElement===combatButton&&!host.paused){
     const fallback=document.querySelector('[data-crew-view]:not([hidden]), #field-map-toggle');
     fallback?.focus({preventScroll:true});
   }
   combatButton.hidden=hidden;
   const label=driverSeat?(choice.detail||choice.label):(active?'手動に戻る':'PONCO運転');
   if(combatButton.getAttribute('aria-pressed')!==String(active))combatButton.setAttribute('aria-pressed',String(active));
   if(combatButton.getAttribute('aria-label')!==label)combatButton.setAttribute('aria-label',label);
   if(combatButton.title!==label)combatButton.title=label;
   const caption=active?'手動':(driverSeat&&choice.mode==='round-trip'?SALVAGE_NAME:'PONCO');
   const word=combatButton.querySelector('span');
   if(word.textContent!==caption)word.textContent=caption;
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
