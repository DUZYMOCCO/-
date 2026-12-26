import {mountLakeDrive} from './hearth-lake-drive-ui.js';
import {createRefugeVisit} from './refuge-visit.js';
import {createTownTour} from './hearth-town-tour.js';
import {dockOf} from '../03_field/hearth-lake-drive.js';
import {canRestoreHearthTown,parkedTownVehicle,readHearthTown,writeHearthTown} from './hearth-town-checkpoint.js';

// Only the active presentation draws into the field renderer. The town stores
// its walk/parking checkpoint separately; it cannot change the field save.
export function createExpandedRefuge(host,onShop,{getRig=()=>({}),onGuild=null,getRescued=null,storage=null}={}){
 let saved=readHearthTown(storage),transition=false,restoring=false,returnGarage=false;
 const commit=next=>{
   if(JSON.stringify(next)===JSON.stringify(saved))return;
   saved=next;
   if(!restoring)writeHearthTown(storage,next);
 };
 const place=(id,atGate=false,parked=saved.parked)=>{
   if(!transition)commit({place:id,atGate,parked,benchBack:id==='bench'&&returnGarage?'garage':'hall'});
 };
 const base=createRefugeVisit(host,onShop,place),hud=document.getElementById('field-hud'),home=document.querySelector('.refuge-visit');
 const entry=document.createElement('button');entry.type='button';entry.dataset.boroughTour='';entry.textContent='町内を歩く';
 entry.style.cssText='position:absolute;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));pointer-events:auto;touch-action:manipulation;min-height:44px;min-width:90px;color:#edf1d5;border:1px solid #b1a67b;border-radius:7px;background:#173342ec;font:600 13px system-ui;z-index:2';home.append(entry);
 const fast=entry.cloneNode();delete fast.dataset.boroughTour;fast.dataset.boroughFast='';fast.textContent='町内移動';
 fast.style.top='calc(max(12px,env(safe-area-inset-top)) + 49px)';home.append(fast);
 const driveEntry=entry.cloneNode();delete driveEntry.dataset.boroughTour;driveEntry.dataset.hearthLakeDrive='';driveEntry.textContent='地底湖 車両路';
 driveEntry.style.top='calc(max(12px,env(safe-area-inset-top)) + 98px)';home.append(driveEntry);
 const inside=()=>{
   host.setPaused(true);host.state.inUnderhall=true;document.body.classList.add('in-refuge');hud.inert=true;
 };
 // Opening a room, overlay or map must not move the vehicle. Only a stopped
 // disembark changes the parked pose, and room + parking are written together.
 const inputCanvas=host.renderer?.domElement;
 const drive=mountLakeDrive(host.THREE,document.body,{
   inputCanvas,
   onReturn:()=>stopDrive(),
   onDock:room=>{
     const parked=parkedTownVehicle(room,drive.snapshot);
     if(!parked)return;
     drive.close();tour.setVehicleCover(false);inside();tour.enterAtGate(room);tour.focusReturn();place(room,true,parked);
   }
 });
 let driveFromGarden=false, driveOrigin=null;
 function stopDrive(){
   if(!drive.active)return false;
   drive.close();tour.setVehicleCover(false);
   if(tour.active){tour.focusReturn();return true;}
   host.state.inUnderhall=false;hud.inert=false;document.body.classList.remove('in-refuge');host.setPaused(false);
   if(driveFromGarden)base.enter({fromBelow:true,place:driveOrigin});
   return true;
 }
 function startDrive(from=null){
   if(drive.active)return false;
   if(saved.parked&&saved.parked.dock!==(from||'ramp')){
     const parking=saved.parked.dock;
     if(tour.active)tour.showHint('車両は'+dockOf(parking).label+'に停車中。');
     // The garden shortcut opens the equivalent walking stop; it does
     // not pull a previously parked vehicle into the old freight entrance.
     else start(parking);
     return false;
   }
   driveFromGarden=!from;driveOrigin=base.location;
   if(!from){
     if(!base.active||base.location==='workshop')return false;
     transition=true;
     const left=base.leave();transition=false;
     if(!left)return false;
   }
   inside();
   try{
     const started=drive.start(getRig(),{dock:from||'ramp',parked:saved.parked});
     if(started)tour.setVehicleCover(true);
     return started;
   }
   catch(err){console.error(err);if(!tour.active){host.state.inUnderhall=false;base.enter({fromBelow:true,place:driveOrigin});}return false;}
 }
 const enterBase=(id)=>{host.state.inUnderhall=false;return base.enter({fromBelow:true,place:id});};
 const workshop=(backToGarage=true)=>{
   returnGarage=backToGarage;
   const already=base.active||enterBase('garden');
   if(already)home.querySelector('[data-refuge-shop]').click();
 };
 const openGuildBoard=()=>{
   if(!onGuild||!tour.active)return false;
   const back=tour.snapshot.id;
   tour.close();
   const restore=()=>{inside();tour.enter(back);};
   const opened=onGuild({onClose:restore});
   if(!opened)restore();
   return opened;
 };
 const tour=createTownTour(document.body,{externalDraw:true,
   progress:()=>({rescued:getRescued?.()??0}),onLocation:place,
   onGarden:()=>enterBase('garden'),onHall:()=>enterBase('hall'),
   onDrive:room=>startDrive(room),onGuild:openGuildBoard,onWorkshop:()=>workshop()});
 // The foot overlays also keep their input outside the main field controls.
 // A lost or restored shared canvas invalidates holds in either walking view.
 const clearFootMotion=()=>{base.cancelMotion();tour.cancelMotion();};
 const contextEvents=['webglcontextlost','webglcontextrestored'];
 for(const event of contextEvents)inputCanvas?.addEventListener(event,clearFootMotion);
 // A rotation can move the pedals out from under a held finger without
 // sending pointercancel. Require a new press in the new layout.
 const clearRotatedMotion=()=>{clearFootMotion();drive.cancelMotion();};
 let portrait=window.innerWidth<window.innerHeight;
 const checkLayoutAxis=()=>{
   const next=window.innerWidth<window.innerHeight;
   if(next!==portrait)clearRotatedMotion();
   portrait=next;
 };
 const orientation=globalThis.screen?.orientation;
 window.addEventListener('orientationchange',clearRotatedMotion);
 window.addEventListener('resize',checkLayoutAxis);
 orientation?.addEventListener?.('change',clearRotatedMotion);
 function start(zone='crossing',showMap=false){
   if(!base.active||base.location==='workshop')return false;
   const origin=base.location==='hall'?'hall':'garden';
   transition=true;const left=base.leave();transition=false;
   if(!left)return false;
   inside();tour.enter(zone,!showMap);
   if(showMap)tour.openMap(origin);
   document.querySelector('.sector-map-toggle')?.focus({preventScroll:true});return true;
 }
 for(const b of [entry,fast,driveEntry]){
   const open=()=>b===driveEntry?startDrive():start('crossing',b===fast);
   let held=null,lastTouch=-Infinity;
   b.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')held=[e.pointerId,e.clientX,e.clientY];});
   b.addEventListener('pointerup',e=>{const f=held;held=null;if(f&&f[0]===e.pointerId&&Math.hypot(f[1]-e.clientX,f[2]-e.clientY)<12){lastTouch=performance.now();e.preventDefault();open();}});
   b.addEventListener('pointercancel',()=>{held=null;});b.onclick=e=>{if(!e.detail||performance.now()-lastTouch>600)open();};
 }
 function resume(){
   if(base.active||tour.active||drive.active||saved.place==='surface'||!canRestoreHearthTown(host.state))return false;
   const checkpoint=saved;restoring=true;
   try{
     const id=checkpoint.place;
     if(id==='bench')workshop(checkpoint.benchBack==='garage');
     else if(id==='garden'||id==='hall')enterBase(id);
     else {inside();if(checkpoint.atGate)tour.enterAtGate(id);else tour.enter(id,false);}
     return true;
   }finally{saved=checkpoint;restoring=false;}
 }
 const leave=()=>{
   if(drive.active)return stopDrive();
   if(!tour.active)return base.leave();
   tour.close();host.state.inUnderhall=false;hud.inert=false;document.body.classList.remove('in-refuge');host.setPaused(false);
   place('surface');return true;
 };
 return {enter:base.enter,resume,leave,draw:(...a)=>drive.active?drive.draw(...a):tour.active?tour.draw(...a):base.draw(...a),closeWorkshop(){base.closeWorkshop();if(returnGarage){returnGarage=false;start('garage');}},
   dispose(){transition=true;
     for(const event of contextEvents)inputCanvas?.removeEventListener(event,clearFootMotion);
     window.removeEventListener('orientationchange',clearRotatedMotion);window.removeEventListener('resize',checkLayoutAxis);
     orientation?.removeEventListener?.('change',clearRotatedMotion);
     if(drive.active||tour.active)leave();driveEntry.remove();drive.dispose();entry.remove();fast.remove();tour.dispose();base.dispose();},
   get active(){return drive.active||tour.active||base.active;},
   get location(){return drive.active?'lake-drive':tour.active?tour.snapshot.id:base.location;},get gardenPosition(){return base.gardenPosition;}};
}
