// Display-only selection and wording for the 3D tide-walk preview HUD.
// Picks which snapshot feeds the destination (stage) and progress (distance /
// length) display, and labels the old-port side cache from one cache snapshot.
// Rewards, encounters, routes and terrain models are untouched.
// Once a side path has returned to the main route (old port cache back on main,
// or deep detour back at the fork), its guidance must not remain on screen.
import {landmarkReadings} from './tidewalk-preview.js';

function modeLabelOf(main, detour, active){
  if(active==='cache')return 'ミナトの寄り道';
  if(active==='detour')
    return detour.phase==='atRim'?'深みの縁・未開通':detour.phase==='returning'?'導線の帰路':detour.phase==='back'?'分かれ道':'導線';
  return main.phase==='outbound'?'進入':main.phase==='return'?'帰路':main.phase==='atGate'?'入口到達':'帰着';
}

const RETREAT_LABEL='本道へ戻る';

// Display wording for the old-port side cache, built from one cache snapshot.
// Enemy visibility/pose and raw HP are deliberately not consulted: a dark
// marker or a resting pose must not hide that an enemy remains, and a
// disabled vehicle must not read as a cleared encounter.
export function portCacheHudState(port){
  const view=port?.battle;
  const onBranch=Boolean(port?.onBranch);
  const enemiesRemain=onBranch&&Boolean(view&&view.enemies.length>0)&&!port?.collected;
  const disabled=Boolean(view?.disabled);
  const canFight=enemiesRemain&&!disabled;
  const drops=view?.drops||[];
  const shell=!disabled&&!port?.collected&&view?.canClaim
    ? drops.reduce((n,d)=>n+(Number.isFinite(d?.materials?.shell)?Math.max(0,d.materials.shell):0),0)
    : 0;
  const canCollect=shell>0;
  let status='';
  if(port?.collected) status='漂着箱回収済み';
  else if(enemiesRemain) status=disabled?'敵が残っている／車体は戦闘不能。本道へ戻ろう。':'敵が残っている';
  else if(canCollect) status=`鉄殻×${shell}を回収できる`;
  return {onBranch,enemiesRemain,canFight,canCollect,disabled,status,retreatLabel:RETREAT_LABEL};
}

export function tidewalkHudState({main,detour,cache,onDetour=false}){
  const onBranch=Boolean(cache&&cache.onBranch);
  // Defensive display guard: a detour that already returned to the fork
  // (phase 'back') is main again even if the caller's flag is still stale.
  const onSpur=!onBranch&&Boolean(onDetour)&&detour.phase!=='back';
  const active=onBranch?'cache':onSpur?'detour':'main';
  const snap=active==='cache'?cache:active==='detour'?detour:main;
  const landmarks=snap.landmarks||landmarkReadings(snap.position);
  const modeLabel=modeLabelOf(main,detour,active);
  return {
    active,
    onDetour:active!=='main',
    snap,landmarks,modeLabel,
    stageName:snap.stage.name,
    note:snap.stage.note,
    position:snap.position,
    distance:snap.distance,
    length:snap.length,
    destination:`${snap.stage.name}　（${modeLabel}）`,
    progress:`${snap.distance.toFixed(1)} / ${snap.length.toFixed(1)} m`,
    far:landmarks.filter(l=>l.range==='far').map(l=>`${l.name} ${l.bearingDeg.toFixed(0)}°`).join('・'),
  };
}
