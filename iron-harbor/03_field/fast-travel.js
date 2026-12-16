import {byId,distance,heightAt,isBlocked,terrainAt} from './world.js';
import {ROUTES} from './survey.js';
import {hasTravelCargo} from './travel.js';

// Verified points on the exit track, facing out. Town centres are not always drivable.
const anchors=Object.freeze({
  home:Object.freeze({x:0,z:-10,heading:0}),
  timber:Object.freeze({x:-329.5,z:-314.8,heading:Math.atan2(72.5,11.2)}),
  tide:Object.freeze({x:320.4,z:-320.5,heading:Math.atan2(-31.4,37.5)}),
  steam:Object.freeze({x:-201.4,z:-625.82,heading:Math.atan2(166.4,-54.82)}),
});
const ids=['home',...Object.keys(ROUTES)];
// Share the verified timber parking pose for resuming an unfinished road-only
// pickup. This does not execute fast travel or bypass its restrictions.
export function timberCargoResumePoint(){
  const p=anchors.timber;
  return !isBlocked(p.x,p.z,1.75)&&!isBlocked(p.x+Math.sin(p.heading)*2,p.z-Math.cos(p.heading)*2,1.75)?p:null;
}
const stop=.055;  // Less than 0.2 km/h, matching the displayed zero-speed tolerance.
const known=(s,id)=>id==='home'||[1,2].includes(s.survey?.[id]);
export const fastTravelReasons=Object.freeze({
  unvisited:'まだ未訪問です。まずは自分で到着すると解放されます。',
  unsupported:'積み場・廃墟は対象外です。案内は利用できます。',
  origin:'集落の外では移動できません。拠点内から使ってください。',
  same:'現在いる拠点です。別の行き先を選んでください。',
  moving:'走行画面で車を停めてから地図を開いてください。',
  disabled:'車が故障しています。「工房へ救援」を使ってください。',
  overload:'過積載です。工房で装備を軽くすると移動できます。',
  townCargo:'町の補給品を持ち帰る間は、街道を走って工房へ。',
  mission:'物資の持ち帰り任務中は利用できません。',
  rescue:'救出者を乗せている間は利用できません。',
  blocked:'到着地点がふさがっています。自分で向かってください。',
  unavailable:'地図を開き直してから使ってください。',
});

// A producer may mark only its own unique cargoGoods key, not a generic
// material or all excavation. Without a held item, a tag has no effect.
export const ROAD_RETURN_TAG='requires-road-return';
export function hasRoadReturnCargo(s){
  if(!s.specialCargo||typeof s.specialCargo!=='object'||Array.isArray(s.specialCargo))return false;
  const goods=s.cargoGoods??{};
  return Object.entries(s.specialCargo).some(([key,flag])=>
    flag===ROAD_RETURN_TAG&&Object.hasOwn(goods,key)&&Number.isSafeInteger(goods[key])&&goods[key]>0);
}

// The existing field hook also accepts external delivery/rescue restrictions.
// Ground excavation currently loads ordinary digCargo only, so adds no tag.
export function fastTravelStatus(s,id,restrictions){
  if(!Object.hasOwn(anchors,id))return 'unsupported';
  if(!known(s,id))return 'unvisited';
  const origin=ids.find(t=>known(s,t)&&distance(s,byId[t])<=byId[t].r);
  if(!origin)return 'origin';
  if(origin===id)return 'same';
  if(s.disabled)return 'disabled';
  if(!Number.isFinite(s.speed)||Math.abs(s.speed)>stop||s.turnTarget!==null)return 'moving';
  if(s.driveProfile?.overload>0)return 'overload';
  if(Object.values(ROUTES).some(row=>s.cargoGoods?.[row.good]>0))return 'townCargo';
  if(hasRoadReturnCargo(s)||restrictions?.deliveryMission)return 'mission';
  if(restrictions?.rescuePassenger)return 'rescue';
  const {x,z,heading}=anchors[id];
  if(isBlocked(x,z,1.75)||isBlocked(x+Math.sin(heading)*2,z-Math.cos(heading)*2,1.75))return 'blocked';
  return null;
}

export function applyFastTravel(s,id,restrictions){
  const reason=fastTravelStatus(s,id,restrictions);
  if(reason)return {reason};
  const {x,z,heading}=anchors[id],home=id==='home',cargo=hasTravelCargo(s);
  Object.assign(s,{x,z,y:heightAt(x,z),heading,speed:0,steering:0,drift:0,turnTarget:null,
    surface:terrainAt(x,z).type,slope:0,blockageTime:0,hold:null,destination:null,tier:0,scenic:false,
    atHome:home,departed:!home,passed:!home,stage:home?'home':cargo?'return':'salvage',
    // Do not trigger the automatic return receipt on teleport. Opening the workshop
    // explicitly, or driving out and back, can still use the ordinary receipt.
    fastTravelDockPending:home&&cargo});
  return {marker:byId[id]};
}
