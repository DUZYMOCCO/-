export const FIRST_DRIVE_KEY='iron-harbor:seen-first-manual-drive:v1';
const PROGRESS_METERS=1.4;
export function firstDriveEligible(profile,state){
  return profile?.revision===0&&!profile.returns&&state?.atHome===true&&!state.departed&&
    state.stage==='outbound'&&!state.destination&&!state.trip&&!state.cargo&&!state.hasPickedParts&&
    !Object.keys(state.cargoGoods||{}).length;
}
export function manualForwardDelta(state,input,travelFrom,autoDriving){
  if(autoDriving||!travelFrom||state.townSeat||state.inUnderhall||state.disabled||
    (state.evacuationMode&&state.evacuationMode!=='vehicle')||state.crewView!=='drive'||
    state.turnTarget!=null||state.tier||input?.brake||!(input?.drive>.1))return 0;
  const along=(state.x-travelFrom.x)*Math.sin(state.heading)-(state.z-travelFrom.z)*Math.cos(state.heading);
  return Number.isFinite(along)&&along>0&&along<.5?along:0;
}
export function installFirstDriveCue(host,profile,doc=document){
  if(!firstDriveEligible(profile,host.state))return;
  let storage;try{storage=doc.defaultView?.localStorage;if(storage?.getItem(FIRST_DRIVE_KEY)==='1')return;}catch{}
  const pedal=doc.querySelector('#drive-forward'),hud=doc.querySelector('#field-hud');
  const cue=pedal?.querySelector('.first-drive-cue');
  if(!cue||!hud)return;
  let distance=0,done=false;
  const show=visible=>{
    hud.classList.toggle('first-manual-drive',visible);
    cue.toggleAttribute('hidden',!visible);
  };
  const eligibleNow=()=>{const s=host.state;return !done&&!host.paused&&!host.autoDriving&&
    !s.townSeat&&!s.inUnderhall&&!s.disabled&&!s.destination&&!s.tier&&s.stage==='outbound'&&
    (s.evacuationMode??'vehicle')==='vehicle'&&s.crewView==='drive'&&Math.hypot(s.x,s.z)<13;};
  const offRender=host.on('render',()=>show(eligibleNow()));
  const offStep=host.on('step',({state,input,travelFrom})=>{
    if(!eligibleNow())return;
    const delta=manualForwardDelta(state,input,travelFrom,host.autoDriving);
    if(!delta){distance=0;return;}
    distance+=delta;
    if(distance>=PROGRESS_METERS){
      done=true;show(false);
      try{storage?.setItem(FIRST_DRIVE_KEY,'1');}catch{}
    }
  });
  show(eligibleNow());
  return ()=>{show(false);offRender();offStep();};
}
