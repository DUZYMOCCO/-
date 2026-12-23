// Preview entry/API for the isolated tide-walk prototype.
// The HTML page and node tests import this module, not production startup,
// the service worker or saved game modules. Nothing is wired into the game.
import {
  FERRY, QUAY, ENTRY_ROUTE, RETURN_ROUTE, BYPASS_ROUTE, STAGES, LANDMARKS,
  DEEP_SPOT, DEEP_SPUR_ROUTE,
  routeChecks, landmarkAlignment, createTideWalk,
  deepSpotReading, deepRouteCheck, createDeepDetour,
  bearingDeg,
} from './tidewalk-model.js';

export * from './tidewalk-model.js';

// Hull outline in world XZ for the 2D preview: stern -> bow on the left side,
// then bow -> stern on the right side. Uses the reference art ring widths.
export function ferryHullPolygon(){
  const c=Math.cos(FERRY.yaw),s=Math.sin(FERRY.yaw);
  const pt=(lz,w)=>[FERRY.x+lz*s+w*c,FERRY.z+lz*c-w*s];
  const left=FERRY.rings.map(([lz,w])=>pt(lz,-w));
  const right=FERRY.rings.map(([lz,w])=>pt(lz,w)).reverse();
  return [...left,...right];
}

// Quay deck footprint for the 2D preview (four reference blocks in a row).
export function quayFootprint(){
  const c=Math.cos(QUAY.yaw),s=Math.sin(QUAY.yaw);
  const dz=QUAY.colliders.map(b=>b.dz);
  const near=Math.min(...dz)-1.1,far=Math.max(...dz)+1.1,half=2.4;
  return [
    [QUAY.x+near*s-half*c,QUAY.z+near*c+half*s],
    [QUAY.x+near*s+half*c,QUAY.z+near*c-half*s],
    [QUAY.x+far*s+half*c,QUAY.z+far*c-half*s],
    [QUAY.x+far*s-half*c,QUAY.z+far*c+half*s],
  ];
}

// Convenience for a preview HUD: validation summary plus a fresh walk.
export function previewSummary(){
  const checks=routeChecks(),alignment=landmarkAlignment();
  const deep=deepSpotReading(),deepSpur=deepRouteCheck();
  return {
    checks,alignment,deep,deepSpur,
    landmarks:LANDMARKS,stages:STAGES,
    routes:{entry:ENTRY_ROUTE,return:RETURN_ROUTE,bypass:BYPASS_ROUTE,deepSpur:DEEP_SPUR_ROUTE},
    ferry:FERRY,quay:QUAY,deepSpot:DEEP_SPOT,
    ok:checks.ok&&alignment.ok&&deepSpur.ok,
  };
}

export function createTideWalkPreview(){
  const walk=createTideWalk();
  return Object.freeze({...walk,summary:previewSummary,checks:routeChecks,alignment:landmarkAlignment,bearingDeg});
}

export function createDeepDetourPreview(){
  const detour=createDeepDetour();
  return Object.freeze({...detour,reading:deepSpotReading,routeCheck:deepRouteCheck});
}
