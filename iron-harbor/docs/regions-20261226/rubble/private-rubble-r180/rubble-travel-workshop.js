import {CHASSIS,RECIPES,FRONT_KITS,ENGINE_TYPES,createWorkshop,receiveLoot,forge,equip,switchChassis,switchFrontKit,switchEngine} from '../02_workshop/workshop.js';
import {readRubbleRoadArrival} from './rubble-road-arrival.js';

// Rebuild a temporary local loadout from the validated visible vehicle choices.
export function readRubbleRoadWorkshop(search=''){
  if(!readRubbleRoadArrival(search))return null;
  const q=new URLSearchParams(search);
  if(q.get('rubble-vehicle')!=='1')return null;
  const chassis=q.get('chassis'),armor=q.get('armor'),front=q.get('front'),engine=q.get('engine');
  let state=createWorkshop();
  const recipe=Object.hasOwn(RECIPES,armor)?armor:null;
  if(chassis==='skiff'||recipe)state=receiveLoot(state,{
    id:'rubble:travel-vehicle',chassis:chassis==='skiff'?'skiff':null,
    materials:recipe?RECIPES[recipe].cost:{},quality:2,
  });
  if(Object.hasOwn(CHASSIS,chassis))state=switchChassis(state,chassis);
  if(Object.hasOwn(ENGINE_TYPES,engine))state=switchEngine(state,engine);
  if(recipe){const made=forge(state,{recipe,mode:'auto'});if(made.ok)state=equip(made.state,made.part.id);}
  if(Object.hasOwn(FRONT_KITS,front))state=switchFrontKit(state,front);
  return state;
}
