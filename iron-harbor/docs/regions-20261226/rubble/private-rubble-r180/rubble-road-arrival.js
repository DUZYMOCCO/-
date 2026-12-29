// Fixed local arguments for the explicit road entrance into the existing
// r180 rubble scene, and for nothing else. Normal map entry and direct startup
// of this scene never carry the token and keep their original start (0,0 ロカ).
//
// The arrival pose is not authored here: it is the existing r180 rubble lane,
// copied from private-rubble-r180/rubble-sea.js:
//   const east=478,z0=-312,step=.03370786516854,entry=357,passEnd=412;
//   routePosition=x=>({x,z:-315+(x-325)*step,heading:Math.atan2(1,-step)})
// The lane (325,-315) is the existing east road; the rubble crossing of the
// r180 scene runs from entry=357 to passEnd=412. The parent road entrance
// stops at that same east road end, so the fixed landing is routePosition(passEnd):
// on the existing road, inside the r180 rubble weight, facing along the lane.
// No save/user data, parent coordinates, network or storage is read to pick it.
export const RUBBLE_ROAD_ARRIVAL_SWITCH='rubble-road-arrival';
export const RUBBLE_ROAD_ARRIVAL_VALUE='road';
export const RUBBLE_ROAD_ARRIVAL_TITLE='瓦礫の海';

export const RUBBLE_R180_LANE=Object.freeze({
  startX:325,startZ:-315,step:.03370786516854,
  entry:357,passEnd:412,east:478,
});

export function rubbleR180RoutePosition(x){
  if(!Number.isFinite(x))return null;
  const {startX,startZ,step}=RUBBLE_R180_LANE;
  return Object.freeze({x,z:startZ+(x-startX)*step,heading:Math.atan2(1,-step)});
}

// One fixed local pose for the road entrance only (r180 routePosition(passEnd)).
export const RUBBLE_ROAD_ARRIVAL=Object.freeze({
  ...rubbleR180RoutePosition(RUBBLE_R180_LANE.passEnd),
  speed:0,atHome:false,departed:true,roadBiome:"瓦礫の海",
});

// Existing field pickup model, placed along the traversable lane.
export const RUBBLE_SALVAGE_ID='rubble-sea-wreck-cache';
export const RUBBLE_SALVAGE_MATERIALS=Object.freeze({scrap:2});
export function rubbleSalvageDrop(){
  const {x,z}=rubbleR180RoutePosition(442);
  return {id:'drop:'+RUBBLE_SALVAGE_ID,enemyId:RUBBLE_SALVAGE_ID,x,z:z+2.4,materials:{...RUBBLE_SALVAGE_MATERIALS}};
}

// Exact-token parser. Any missing/other value returns null so direct startup
// and the normal map entry keep their original behavior.
export function readRubbleRoadArrival(search=''){
  let params;
  try{params=new URLSearchParams(search);}catch{return null;}
  if(params.get(RUBBLE_ROAD_ARRIVAL_SWITCH)!==RUBBLE_ROAD_ARRIVAL_VALUE)return null;
  return RUBBLE_ROAD_ARRIVAL;
}

// Query fragment appended by the parent road-entry plugin only.
export const RUBBLE_ROAD_ARRIVAL_QUERY='?'+RUBBLE_ROAD_ARRIVAL_SWITCH+'='+RUBBLE_ROAD_ARRIVAL_VALUE;
