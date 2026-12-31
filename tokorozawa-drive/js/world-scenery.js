/**
 * 所沢ドライブシミュレータ 3D — 全市景観ストリーミングディレクター（v1.9.0）
 * 1) 下富見本 SITE + 広域の茶畑/水田・狭山雑木林（RURAL_SCENERY_SITES）を
 *    常時最大1箇所のみ（paddyMirror RenderTarget は最大1枚！）生成・解放。
 * 2) 広域幹線道路のお祭り区間（ARTERIAL_FESTIVAL_SITES）を距離ベース（245m生成 / 315m解放）で
 *    共有テクスチャアトラスを使って軽量ストリーミング。
 * 3) 所沢温泉 湯楽の里（0570-072）保護ゾーンは絶対ノータッチ。
 */
import { buildVegetationRoadMask, vegetationRoadCells } from './rural-clearance.js?v=67';
import { buildCountryRoadside, COUNTRY_VERGE, COUNTRY_ROADSIDE_ENABLED, inCountryShopClearance } from './country-roadside.js?v=67';
import { SITE } from './rural-site.js?v=67';
import { createRuralSharedAssets, buildCountrysideSteps } from './rural-landscape.js?v=72';
import { createFestivalSharedAssets, createCorridorFestivalSteps, primeFestivalForFrame } from './festival-block.js?v=72';
import { ARTERIAL_FESTIVAL_SITES, RURAL_SCENERY_SITES } from './world-scenery-sites.js?v=67';
import { RESERVED_ZONES } from './reserved-zones.js?v=67';
import { TIME_PRESETS } from './exterior-scenery.js?v=70';

import * as T from '../vendor/r188/three.module.min.js';
import { createRoadBreeze } from './road-breeze.js?v=72';

import { OUTER_SHOPS, createShopPaving, inShopPlantingClearance } from './roadside-shops.js?v=67';

import { ROADSIDE_PLACES, buildRoadsidePlace, inPlacePlantingClearance } from './roadside-places.js?v=67';
const ALL_RURAL = [
  { ...SITE, id: 'shimotomi_flagship', name: '下富・狭山茶の里（見本）', mode: 'tea+paddy' },
  ...RURAL_SCENERY_SITES,
];

// Terrain samples in the neighboring tile blend over 28 m. Handle only
// intersecting scenery, not every live object in adjacent kilometers.
export function sceneryTouchesCell(bounds,gx,gz,pad=28){
  const x=gx*1000,z=gz*1000;
  return bounds.minX<=x+1000+pad && bounds.maxX>=x-pad &&
    bounds.minZ<=z+1000+pad && bounds.maxZ>=z-pad;
}
export function createSceneryBuildQueue(now=()=>performance.now()){
  const jobs=new Map();
  function cancel(id){
    const j=jobs.get(id);
    if(!j)return;
    jobs.delete(id);
    j.steps.return?.();
    j.cleanup();
  }
  return {
    has:id=>jobs.has(id),
    add(id,steps,apply,cleanup){if(!jobs.has(id))jobs.set(id,{steps,apply,cleanup});},
    cancel,
    pump(){
      const start=now();
      for(let i=0;i<18 && (i===0||now()-start<4);i++){
        const entry=jobs.entries().next().value;
        if(!entry)return;
        const [id,j]=entry,res=j.steps.next();
        if(res.done){jobs.delete(id);j.apply(res.value);return;}
      }
    },
    clear(){for(const id of jobs.keys())cancel(id);},
  };
}
function discardStage(stage){
  const materials=new Set();
  stage.traverse(m=>{
    m.geometry?.userData.table?.dispose();
    m.geometry?.dispose();
    m.dispose?.();
    for(const material of m.userData.buildMaterials||[])materials.add(material);
    if(m.material)materials.add(m.material);
  });
  for(const m of materials)m.dispose();
  stage.clear();
}
function festivalBounds(spec){
  const r=Math.hypot((spec.length||88)*.5+8,(spec.halfW||4)+9);
  return {minX:spec.x-r,maxX:spec.x+r,minZ:spec.z-r,maxZ:spec.z+r};
}

export function createWorldScenery(scene, town) {
  const breeze=createRoadBreeze(T,scene,town.getGroundY);
  let effectsPrimed=false;
  const shopPaving = new Map();
  const siteStamps=OUTER_SHOPS.concat(ROADSIDE_PLACES);
  function removePaving(shop) {
    const mesh=shopPaving.get(shop.id);
    if(!mesh)return;
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    shopPaving.delete(shop.id);
  }
  let ruralShared = null;
  let countryRoadside = null;

  let festShared = null;
  let activeRural = null;
  let activeRuralId = null;
  let activeRuralRange = Infinity;
  let activeRuralRoadLift = 0;
  let lastInfo = null;
  let lastTod = 'noon';
  const activeFestivals = new Map(); // id -> { ctrl, spec, roadLift }

  const isDayTod = (tod) => !!(TIME_PRESETS[tod] ? TIME_PRESETS[tod].isDay : true);
  const siteHas5m = (s) => {
    const t5 = town.getTerrain5m?.();
    if (!t5?.hasCell) return false;
    const gx = Math.floor(s.x / 1000);
    const gz = Math.floor(s.z / 1000);
    return !!t5.hasCell(gx, gz);
  };

  const jobs=createSceneryBuildQueue();
  let pendingRural=null;
  const dirt=new Map(),siteCells=new Map(),dirtyDelay=105;
  const isDirty=id=>dirt.has(id);
  const canBuild=id=>!isDirty(id)||performance.now()>=dirt.get(id);
  const markDirty=id=>{dirt.set(id,performance.now()+dirtyDelay);jobs.cancel(id);};
  function ruralBounds(site){
    if(!siteCells.has(site.id))siteCells.set(site.id,vegetationRoadCells(site));
    return siteCells.get(site.id);
  }
  function stage(id,make,apply){
    const parent=new T.Group();
    jobs.add(id,make(parent),ctrl=>{
      apply(ctrl);
      for(const node of parent.children.slice())scene.add(node);
      dirt.delete(id);
    },()=>discardStage(parent));
  }
  function roadMaskWhenReady(site, roads) {
    if(!roads?.getCellRoadsAt)return (x,z,r)=>inShopPlantingClearance(x,z,r)||inPlacePlantingClearance(x,z,r)||inCountryShopClearance(x,z,r);
    const bounds=ruralBounds(site);
    const sideRoads=[];
    for(const [gx,gz] of bounds.cells){
      const paths=roads.getCellRoadsAt(gx,gz);
      // Do not briefly show trees over the road before its cells stream in.
      if(!paths)return null;
      sideRoads.push(paths);
    }
    const roadMask=buildVegetationRoadMask([...(roads.getMajorRoads?.()||[]),...sideRoads.flat()],bounds);
    return (x,z,r)=>roadMask(x,z,r)||inShopPlantingClearance(x,z,r+3)||inPlacePlantingClearance(x,z,r+3)||inCountryShopClearance(x,z,r);
  }

  function queueRural(site,roads){
    const roadMask=roadMaskWhenReady(site,roads);
    if(!roadMask)return;
    pendingRural=site;
    ruralShared ||= createRuralSharedAssets();
    const roadLift=siteHas5m(site)?0.105:0;
    stage(site.id,parent=>buildCountrysideSteps(scene,town.getGroundY,site,ruralShared,{parent,roadLift,roadMask}),ctrl=>{
      activeRural?.dispose();
      activeRural=ctrl;
      activeRuralId=site.id;
      activeRuralRoadLift=roadLift;
      pendingRural=null;
    });
  }

  function queueFestival(spec){
    festShared ||= createFestivalSharedAssets();
    const roadLift=siteHas5m(spec)?0.18:0;
    stage(spec.id,parent=>createCorridorFestivalSteps(parent,town.getGroundY,spec,festShared,{stage:true,roadLift}),ctrl=>{
      activeFestivals.get(spec.id)?.ctrl.dispose();
      if(lastInfo)ctrl.update(0,lastInfo,isDayTod(lastTod));
      activeFestivals.set(spec.id,{ctrl,spec,roadLift});
    });
  }

  return {
    primeEffectsForFrame(){
      if(effectsPrimed)return null;
      effectsPrimed=true;
      const finishFestival=primeFestivalForFrame(scene), finishBreeze=breeze.primeForFrame?.();
      return ()=>{finishFestival();finishBreeze?.();};
    },
    update(dt, camera, renderer, tod, carShadow, playerInfo = null) {
      const p = camera.position;
      const roads = town.getCityRoads?.();
      const roadsReady = !!roads?.isReady?.();
      lastTod = tod;
      if (COUNTRY_ROADSIDE_ENABLED) {
        const {x,z}=COUNTRY_VERGE.center;
        const range=Math.hypot(p.x-x,p.z-z);
        if (range>470 && countryRoadside) { countryRoadside.dispose(); countryRoadside=null; }
        if (range<390 && !countryRoadside && roadsReady &&
            siteHas5m({x:3100,z:-110}) && siteHas5m({x:3180,z:15})) {
          const south=roads.getCellRoadsAt(3,-1), north=roads.getCellRoadsAt(3,0);
          if(south && north) {
            ruralShared ||= createRuralSharedAssets();
            countryRoadside=buildCountryRoadside(scene,town.getGroundY,
              [...roads.getMajorRoads(),...south,...north],ruralShared.riceTex);
          }
        }
        countryRoadside?.update(tod);
      }
      const day = isDayTod(tod);
      for (const shop of siteStamps) {
        const site={x:shop.center[0],z:shop.center[1]};
        const dx=site.x-p.x, dz=site.z-p.z, dist2=dx*dx+dz*dz;
        if (dist2>280*280 || !siteHas5m(site)) removePaving(shop);
        else if (dist2<220*220 && !shopPaving.has(shop.id)) {
          const mesh=shop.points ? createShopPaving(T,shop,town.getGroundY) : buildRoadsidePlace(T,shop,town.getGroundY);
          shopPaving.set(shop.id,mesh);
          scene.add(mesh);
        }
      }

      // ---- 1. Rural / Forest Streaming (Strictly max 1 active zone & <= 1 water mirror RT) ----
      let bestSite = null;
      let bestDist = Infinity;
      for (let i = 0; i < ALL_RURAL.length; i++) {
        const s = ALL_RURAL[i];
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d < bestDist) {
          bestDist = d;
          bestSite = s;
        }
      }
      if (activeRural) {
        const curSite = ALL_RURAL.find((s) => s.id === activeRuralId);
        activeRuralRange = curSite ? Math.hypot(p.x - curSite.x, p.z - curSite.z) : Infinity;
        if (activeRuralRange > 430 || (bestSite && bestSite.id !== activeRuralId && bestDist < 340)) {
          activeRural.dispose();
          activeRural = null;
          activeRuralId = null;
        }
      }
      if(pendingRural && (bestSite?.id!==pendingRural.id || bestDist>430)){
        jobs.cancel(pendingRural.id);dirt.delete(pendingRural.id);pendingRural=null;
      }
      if(bestSite && bestDist<365 && roadsReady && canBuild(bestSite.id) && !jobs.has(bestSite.id) &&
         (!activeRural||activeRuralId!==bestSite.id||isDirty(bestSite.id))){
        queueRural(bestSite,roads);
      }
      // ---- 2. Outer Arterial Festival Corridors (245m build / 315m dispose) ----
      const info = playerInfo || { x: p.x, z: p.z, drive: false };
      lastInfo = info;
      breeze.update(dt,info,camera,renderer,tod);
      for (let i = 0; i < ARTERIAL_FESTIVAL_SITES.length; i++) {
        const spec = ARTERIAL_FESTIVAL_SITES[i];
        const d = Math.hypot(p.x - spec.x, p.z - spec.z);
        const existing = activeFestivals.get(spec.id);
        if(d>315){
          existing?.ctrl.dispose();
          activeFestivals.delete(spec.id);
          jobs.cancel(spec.id);
          dirt.delete(spec.id);
          continue;
        }
        existing?.ctrl.update(dt,info,day);
        if(d<245 && roadsReady && canBuild(spec.id) && !jobs.has(spec.id) &&
           (!existing||isDirty(spec.id)))queueFestival(spec);
      }
      jobs.pump();
      if(activeRural){
        const site=ALL_RURAL.find(s=>s.id===activeRuralId);
        activeRuralRange=Math.hypot(p.x-site.x,p.z-site.z);
        activeRural.update(dt,camera,renderer,tod,activeRuralRange,carShadow);
      }
    },
    refreshForCell(gx, gz) {
      if(gx===3 && (gz===-1||gz===0) && countryRoadside){countryRoadside.dispose();countryRoadside=null;}
      for(const shop of siteStamps){
        const dx=shop.center[0]-(gx+.5)*1000,dz=shop.center[1]-(gz+.5)*1000;
        if(Math.abs(dx)<545&&Math.abs(dz)<545)removePaving(shop);
      }
      const rural=pendingRural||ALL_RURAL.find(s=>s.id===activeRuralId);
      if(rural&&sceneryTouchesCell(ruralBounds(rural),gx,gz))markDirty(rural.id);
      for(const spec of ARTERIAL_FESTIVAL_SITES){
        if((activeFestivals.has(spec.id)||jobs.has(spec.id))&&sceneryTouchesCell(festivalBounds(spec),gx,gz))markDirty(spec.id);
      }
    },
    getStats() {
      return {
        countryRoadsideCount:countryRoadside?.count||0,
        activeRuralId,
        activeRuralHasWater: !!activeRural?.hasWater,
        activeRuralRoadLift,
        activeFestivalIds: [...activeFestivals.keys()],
        totalRuralSites: ALL_RURAL.length,
        totalFestivalSites: ARTERIAL_FESTIVAL_SITES.length,
        reservedZones: RESERVED_ZONES.map((z) => z.id),
      };
    },
    dispose() {
      jobs.clear();dirt.clear();pendingRural=null;
      breeze.dispose();
      countryRoadside?.dispose();
      countryRoadside=null;
      for(const shop of siteStamps)removePaving(shop);
      activeRural?.dispose();
      activeRural = null;
      activeRuralId = null;
      for (const entry of activeFestivals.values()) entry.ctrl.dispose();
      activeFestivals.clear();
      ruralShared?.dispose();
      ruralShared = null;
      festShared?.dispose();
      festShared = null;
    },
  };
}
