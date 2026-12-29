// No splash or boot menu. A failed load must never leave the player stuck.
import {
  readRubbleRoadArrival,RUBBLE_ROAD_ARRIVAL_TITLE,rubbleSalvageDrop,
} from './rubble-road-arrival.js';
import {readRubbleRoadWorkshop} from './rubble-travel-workshop.js';

const cover=document.querySelector('#field-loading');
// Explicit road entrance only: the token is the one fixed local argument
// passed by 03_field/rubble-road-entry.js. Without it this startup is unchanged.
const roadArrival=readRubbleRoadArrival(location.search);
if(roadArrival){
  // The road path must not expose this scene's prototype heading; reuse the
  // existing district title while the curtain is still up and after it hides.
  document.title=RUBBLE_ROAD_ARRIVAL_TITLE;
  if(cover)cover.textContent=RUBBLE_ROAD_ARRIVAL_TITLE;
}
function failureMessage(error) {
  return /webgl|context/i.test(String(error))?
    '描画の準備ができません。ほかのタブを閉じてから、もう一度お試しください。':
    '必要なデータを読み込めません。通信を確認して、もう一度お試しください。';
}
function problem(message) {
  const card=document.createElement('div');
  const note=document.createElement('p');note.textContent=message;
  const button=document.createElement('button');button.className='press';button.textContent='もう一度開く';
  button.addEventListener('click',()=>location.reload());
  card.append(note,button);cover.replaceChildren(card);cover.hidden=false;
}
let host=null;
try {
  const [{startField},{installAdventure},{installUndergroundGallery}]=await Promise.all([
    import('../03_field/field.js'),import('../integration/adventure.js'),import('../03_field/underground-gallery.js')
  ]);
  const basinLink=new URLSearchParams(location.search).get('basin-link')==='1'
    ?(await import('../03_field/open-basin-link.js')).installOpenBasinLink:null;
  const dryRuin=new URLSearchParams(location.search).get('ruin-find')==='1'
    ?(await import('../03_field/dry-ruin-art.js')).installDryRuinPreview:null;
  const {installIntroRide}=await import('../03_field/ponco-intro.js');
  const {installRubbleEntrance}=await import('./rubble-entrance.js');
  // Road arrival: fixed local pose + no persistence (never reads or writes the
  // user save). Map entry and direct startup keep the original plugin and save
  // behavior exactly.
  const cargoBridge=roadArrival?window.frameElement?.ironHarborRubbleCargo:null;
  const adventure=roadArrival
    ?(h=>installAdventure(h,{
      persist:false,travelWorkshop:readRubbleRoadWorkshop(location.search),
      roadCargo:cargoBridge?.available()?{drop:rubbleSalvageDrop(),collect:cargoBridge.collect}:null,
    }))
    :installAdventure;
  host=startField({
    standIns:false,
    ...(roadArrival?{persist:false,arrival:roadArrival}:{}),
    onFirstFrameError(error){
      console.error('メタルタンク：描画を開始できませんでした',error);
      try{host?.dispose?.();}catch{}
      problem(failureMessage(error));
    },
    plugins:[...(dryRuin?[dryRuin]:[]),adventure,installUndergroundGallery,...(basinLink?[basinLink]:[]),installRubbleEntrance],
  });
  // This embedded journey has its own one-time visual cue. Never write it
  // into the parent save or interfere with the existing pedal/road inputs.
  const hud=document.getElementById('field-hud'),cue=document.querySelector('#drive-forward .first-drive-cue');
  let moved=false,travel=0;
  const ready=()=>!moved&&!host.paused&&!host.autoDriving&&!host.state.townSeat&&!host.state.tier&&
    !host.state.disabled&&host.state.crewView==='drive'&&(host.state.evacuationMode??'vehicle')==='vehicle';
  const show=()=>{const yes=ready();hud?.classList.toggle('first-manual-drive',yes);cue?.toggleAttribute('hidden',!yes);};
  host.on('render',show);
  host.on('step',({state,input,travelFrom})=>{
    if(!ready()||!travelFrom||!(input?.drive>.1)||input.brake||state.turnTarget!=null)return;
    const delta=(state.x-travelFrom.x)*Math.sin(state.heading)-(state.z-travelFrom.z)*Math.cos(state.heading);
    if(delta>0&&delta<.5)travel+=delta;
    if(travel>=1.4){moved=true;show();}
  });
  show();
  const active=host.adventure;
  if(active)host.install(h=>installIntroRide(h,active.getProfile()));
  host.ready.then(({missing})=>{
    if(missing.length)host.toast('背景の一部を読み込めませんでした。再読込で戻ります。',5500);
  });
} catch(error) {
  try{host?.dispose?.();}catch{}
  console.error('メタルタンク：起動できませんでした',error);
  problem(failureMessage(error));
}
