// バイオームの正本（純データ・Three.js 非依存）。
// 固定サイズの配列を持たず、任意の座標 (x, z) から決定論的に「どのバイオームか」を返す。
// half を 320 → 600 → 1000 と広げても、この関数は書き換え不要（座標だけが広がる）。
//
//   town      境界街（中心半径 115m。既存の住宅集落・ハイウェイ・廃墟4棟・池・丘・西倉庫の核）
//   wasteland 赤土の荒野（北〜北西）
//   forest    深い原生林（東〜北東）
//   wetlands  南の大湖・湿地帯（南〜南東）
//   highway   旧国道・工業廃墟（西〜南西）

export const TOWN_RADIUS = 115;

const TOWN = Object.freeze({
  id: 'town',
  name: '境界街',
  groundTint: 0x7f9a6a,
  humanChance: 0.45,
  minCount: 0,
  maxCount: 2,
  treeKind: 'mixed',
  reeds: 0,
});

const WASTELAND = Object.freeze({
  id: 'wasteland',
  name: '赤土の荒野',
  groundTint: 0x9a5b3c,
  humanChance: 0.65,
  minCount: 1,
  maxCount: 2,
  treeKind: 'dead',
  reeds: 0,
});

const FOREST = Object.freeze({
  id: 'forest',
  name: '深い原生林',
  groundTint: 0x3d5c38,
  humanChance: 0.30,
  minCount: 1,
  maxCount: 2,
  treeKind: 'cedar',
  reeds: 0,
});

const WETLANDS = Object.freeze({
  id: 'wetlands',
  name: '南の大湖・湿地帯',
  groundTint: 0x4a6b64,
  humanChance: 0.35,
  minCount: 0,
  maxCount: 2,
  treeKind: 'birch',
  reeds: 1,
});

const HIGHWAY = Object.freeze({
  id: 'highway',
  name: '旧国道・工業廃墟',
  groundTint: 0x6d6a60,
  humanChance: 0.55,
  minCount: 1,
  maxCount: 2,
  treeKind: 'mixed',
  reeds: 0,
});

export const BIOMES = Object.freeze([TOWN, WASTELAND, FOREST, WETLANDS, HIGHWAY]);
export const BIOME_IDS = Object.freeze(BIOMES.map((b) => b.id));
export const OUTER_BIOME_IDS = Object.freeze(['wasteland', 'forest', 'wetlands', 'highway']);

const TAU = Math.PI * 2;

function finite(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * 座標 → バイオーム。中心 115m は town、外周は東西南北の 4 象限（対角線で分割）。
 * どんなに遠い座標でも破綻しない（無限平面に対して安定）。
 * @param {number} x
 * @param {number} z
 * @returns {{id:string,name:string,groundTint:number,humanChance:number,minCount:number,maxCount:number,treeKind:string,reeds:number}}
 */
export function biomeAt(x, z) {
  const px = finite(x);
  const pz = finite(z);
  const r = Math.hypot(px, pz);
  if (r < TOWN_RADIUS) return TOWN;
  // atan2(z, x): 0 = 東(+x), +PI/2 = 南(+z), ±PI = 西(-x), -PI/2 = 北(-z)
  const a = Math.atan2(pz, px);
  if (a >= -Math.PI / 4 && a < Math.PI / 4) return FOREST; // 東〜北東
  if (a >= Math.PI / 4 && a < (Math.PI * 3) / 4) return WETLANDS; // 南〜南東
  if (a >= (Math.PI * 3) / 4 || a < (-Math.PI * 3) / 4) return HIGHWAY; // 西〜南西
  return WASTELAND; // 北〜北西
}

/** バイオーム定義（id 不明なら town）。 */
export function biomeById(id) {
  return BIOMES.find((b) => b.id === id) || TOWN;
}

/** 外周バイオームの代表方位角（ランドマーク配置・テスト用）。 */
export function biomeAngle(id) {
  switch (id) {
    case 'forest': return 0;
    case 'wetlands': return Math.PI / 2;
    case 'highway': return Math.PI;
    case 'wasteland': return -Math.PI / 2;
    default: return 0;
  }
}

/** バイオーム別の散策密度（scenery の木・草束の上限配分）。 */
export const BIOME_FLORA = Object.freeze({
  town: Object.freeze({ tree: 0.35, tuft: 0.55 }),
  wasteland: Object.freeze({ tree: 0.10, tuft: 0.28 }),
  forest: Object.freeze({ tree: 1.0, tuft: 0.75 }),
  wetlands: Object.freeze({ tree: 0.22, tuft: 0.9 }),
  highway: Object.freeze({ tree: 0.12, tuft: 0.3 }),
});

export { TAU };
