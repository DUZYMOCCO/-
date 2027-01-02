import { gaitPose, rigOf } from './gait.js?v=10';

/**
 * 朧京立志伝 — 主人公の職キットの表示・解放位置の共通データ
 * すべて架空のゲーム内仕様。描画と判定は同じ足元基準の座標を使う。
 * 既存の主人公スプライト（顔）を保ち、職ごとの得物だけを小さく描き足す。
 */
import { GEAR_ITEMS, DEFAULT_HERO_CLASS, heroClassDef, isHeroClassId } from './gear.js?v=6';

// 右向き時のローカル描画座標（足元が原点、主人公の描画高さは94px）。
// hand は得物を持つ手、release は実際に矢・符・手裏剣が出る位置。
export const HERO_KIT_GEOMETRY = Object.freeze({
  soldier: Object.freeze({ item: 'katana', hand: Object.freeze([12, -42]), release: Object.freeze([16, -42]) }),
  archer: Object.freeze({ item: 'bow', hand: Object.freeze([10, -46]), release: Object.freeze([18, -46]) }),
  caster: Object.freeze({ item: 'ofuda', hand: Object.freeze([10, -46]), release: Object.freeze([16, -46]) }),
  shinobi: Object.freeze({ item: 'shuriken', hand: Object.freeze([10, -46]), release: Object.freeze([16, -46]) }),
});

export function heroKitFor(classId) {
  return HERO_KIT_GEOMETRY[isHeroClassId(classId) ? classId : DEFAULT_HERO_CLASS];
}

// Coordinates of only the original sword silhouette, guard and short hilt, plus its scabbard
// outside the hip. Apply as one cached alpha cut on the actual owned paint, not over the named face.
export const HERO_WEAPON_CUTS = Object.freeze([
  [[140, 98], [202, 16], [208, 13], [208, 61], [155, 108], [143, 119], [137, 112], [132, 111]],
  [[125, 125], [132, 121], [144, 128], [153, 142], [147, 149], [139, 140]],
  [[0, 152], [47, 128], [43, 142], [41, 151], [28, 160], [0, 185]],
]);
export const HERO_GAIT_SOURCE_OFFSET = Object.freeze([118, 48]);

// Shared with the renderer: transform exactly like the painted torso over planted feet.
export function heroPartPoint(point, x, y, facingX, pose) {
  const dir = facingX >= 0 ? 1 : -1;
  if (!pose) return { x: x + dir * point[0], y: y + point[1] };
  const rig = rigOf('hero');
  const dx = point[0] - rig.pelvisRestX, dy = point[1] - rig.pelvisRestY;
  const c = Math.cos(pose.lean), s = Math.sin(pose.lean);
  return { x: x + dir * (pose.pelvisX + dx*c - dy*s), y: y + rig.params.anchorY + pose.pelvisY + dx*s + dy*c };
}
export function heroHandPoint(classId, x, y, facingX, pose) {
  return heroPartPoint(heroKitFor(classId).hand, x, y, facingX, pose);
}
export function heroReleasePoint(classId, x, y, facingX, pose) {
  return heroPartPoint(heroKitFor(classId).release, x, y, facingX, pose);
}
export function heroRangedPose(gait, actionActive, reduced = false) {
  return gait && !reduced && !actionActive ? gaitPose('hero', gait) : null;
}

/** 攻撃の構えから放出までの時間（秒）。兵士は既存の斬撃タイミングを使う。 */
export function heroPrimaryWindup(classId) {
  const primary = heroClassDef(classId).kit.primary;
  return primary.type === 'slash' ? 0 : (primary.windup || 0);
}

export function heroPrimaryRecovery(classId) {
  const primary = heroClassDef(classId).kit.primary;
  return primary.type === 'slash' ? 0.22 : (primary.recovery || 0.16);
}

// 装備は「実際に着ている枠だけ」小さく描くための対応表（右向きローカル座標）。
const GEAR_VISUALS = Object.freeze({
  head_linen_band: Object.freeze({ shape: 'band', color: '#ede2cc', rect: Object.freeze([-9, -80, 18, 5]) }),
  head_iron_kabuto: Object.freeze({ shape: 'kabuto', color: '#5b6470', rect: Object.freeze([-11, -85, 22, 10]) }),
  torso_light_robe: Object.freeze({ shape: 'robe', color: '#d8cbb5', rect: Object.freeze([-10, -63, 20, 26]) }),
  torso_iron_do: Object.freeze({ shape: 'do', color: '#4b5563', rect: Object.freeze([-11, -64, 22, 28]) }),
  hand_leather_tekko: Object.freeze({ shape: 'tekko', color: '#c2a27a', rect: Object.freeze([-13, -45, 26, 6]) }),
  hand_iron_tekko: Object.freeze({ shape: 'tekko', color: '#5b6470', rect: Object.freeze([-13, -45, 26, 6]) }),
  foot_straw_sandals: Object.freeze({ shape: 'foot', color: '#cbb997', rect: Object.freeze([-11, -8, 23, 6]) }),
  foot_iron_suneate: Object.freeze({ shape: 'foot', color: '#4b5563', rect: Object.freeze([-11, -12, 23, 10]) }),
  waist_cloth_obi: Object.freeze({ shape: 'waist', color: '#a33a2e', rect: Object.freeze([-11, -38, 22, 6]) }),
  waist_iron_koshiate: Object.freeze({ shape: 'waist', color: '#4b5563', rect: Object.freeze([-11, -39, 22, 8]) }),
  charm_ward_omamori: Object.freeze({ shape: 'charm', color: '#f5d0a9', rect: Object.freeze([-4, -37, 8, 11]) }),
});

/** 装着済みで実在する装備だけを返す。未装備・未知IDは描かない。 */
export function equippedGearVisuals(equipment) {
  const out = [];
  for (const slot of ['head', 'torso', 'hand', 'foot', 'waist', 'charm']) {
    const inst = equipment?.[slot];
    if (!inst) continue;
    const def = GEAR_ITEMS[inst.itemId];
    if (!def || def.slot !== slot) continue;
    const vis = GEAR_VISUALS[inst.itemId];
    if (!vis) continue;
    const q = Math.max(0, Math.min(3, Math.floor(Number(inst.quality) || 0)));
    out.push({
      slot, itemId: inst.itemId, quality: q,
      shape: vis.shape, color: vis.color, rect: [...vis.rect],
    });
  }
  return out;
}
