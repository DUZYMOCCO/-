/**
 * 所沢ドライブシミュレータ 3D — 全市景観ストリーミングディレクター（v1.9.0）
 * 1) 下富見本 SITE + 広域の茶畑/水田・狭山雑木林（RURAL_SCENERY_SITES）を
 *    常時最大1箇所のみ（paddyMirror RenderTarget は最大1枚！）生成・解放。
 * 2) 広域幹線道路のお祭り区間（ARTERIAL_FESTIVAL_SITES）を距離ベース（245m生成 / 315m解放）で
 *    共有テクスチャアトラスを使って軽量ストリーミング。
 * 3) 所沢温泉 湯楽の里（0570-072）保護ゾーンは絶対ノータッチ。
 */
import { SITE } from './rural-site.js?v=43';
import { createRuralSharedAssets, buildCountryside } from './rural-landscape.js?v=43';
import { createFestivalSharedAssets, createCorridorFestival } from './festival-block.js?v=43';
import { ARTERIAL_FESTIVAL_SITES, RURAL_SCENERY_SITES } from './world-scenery-sites.js?v=43';
import { RESERVED_ZONES } from './reserved-zones.js?v=43';
import { TIME_PRESETS } from './exterior-scenery.js?v=40';

const ALL_RURAL = [
  { ...SITE, id: 'shimotomi_flagship', name: '下富・狭山茶の里（見本）', mode: 'tea+paddy' },
  ...RURAL_SCENERY_SITES,
];

export function createWorldScenery(scene, town) {
  let ruralShared = null;
  let festShared = null;
  let activeRural = null;
  let activeRuralId = null;
  let activeRuralRange = Infinity;
  const activeFestivals = new Map(); // id -> controller

  const isDayTod = (tod) => !!(TIME_PRESETS[tod] ? TIME_PRESETS[tod].isDay : true);

  return {
    update(dt, camera, renderer, tod, carShadow, playerInfo = null) {
      const p = camera.position;
      const roadsReady = !!town.getCityRoads?.()?.isReady?.();
      const day = isDayTod(tod);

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
      if (!activeRural && bestSite && bestDist < 365 && roadsReady) {
        if (!ruralShared) ruralShared = createRuralSharedAssets();
        activeRural = buildCountryside(scene, town.getGroundY, bestSite, ruralShared);
        activeRuralId = bestSite.id;
        activeRuralRange = bestDist;
      }
      if (activeRural) {
        activeRural.update(dt, camera, renderer, tod, activeRuralRange, carShadow);
      }

      // ---- 2. Outer Arterial Festival Corridors (245m build / 315m dispose) ----
      const info = playerInfo || { x: p.x, z: p.z, drive: false };
      for (let i = 0; i < ARTERIAL_FESTIVAL_SITES.length; i++) {
        const spec = ARTERIAL_FESTIVAL_SITES[i];
        const d = Math.hypot(p.x - spec.x, p.z - spec.z);
        const existing = activeFestivals.get(spec.id);
        if (existing) {
          if (d > 315) {
            existing.dispose();
            activeFestivals.delete(spec.id);
          } else {
            existing.update(dt, info, day);
          }
        } else if (d < 245 && roadsReady) {
          if (!festShared) festShared = createFestivalSharedAssets();
          const ctrl = createCorridorFestival(scene, town.getGroundY, spec, festShared);
          ctrl.update(dt, info, day);
          activeFestivals.set(spec.id, ctrl);
        }
      }
    },
    getStats() {
      return {
        activeRuralId,
        activeRuralHasWater: !!activeRural?.hasWater,
        activeFestivalIds: [...activeFestivals.keys()],
        totalRuralSites: ALL_RURAL.length,
        totalFestivalSites: ARTERIAL_FESTIVAL_SITES.length,
        reservedZones: RESERVED_ZONES.map((z) => z.id),
      };
    },
    dispose() {
      activeRural?.dispose();
      activeRural = null;
      activeRuralId = null;
      for (const ctrl of activeFestivals.values()) ctrl.dispose();
      activeFestivals.clear();
      ruralShared?.dispose();
      ruralShared = null;
      festShared?.dispose();
      festShared = null;
    },
  };
}
