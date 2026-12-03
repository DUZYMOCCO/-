// 旧国道2号・南西の路肩に残る道路管理詰所（R2）。
// 中央の核に固定し、外周を拡張しても動かさない。
//
// 設計: 当たり判定に必要な構造（床・外壁・入口枠・腰壁・屋根・基礎ステップ・
// ロッカー・ベンチ・単管バリケード）だけを map.boxes へ登録し、看板・文字・窓桟・
// 割れガラス・室内の路線図・作業台・非常ケースなどの意匠部品は details として
// 描画専用の局所バッチへ回す（ab_bus_shelter.mjs と同じ方式）。
import { boxMeshes } from '../../zombie-tps/js/world.js?v=46';

export const ROAD_OFFICE_ID = 'ab_road_office';
const ID = ROAD_OFFICE_ID;
const X = -16.6, Z = 64.5;
const WIDTH = 5.4, DEPTH = 3.8, U = WIDTH / 2, V = DEPTH / 2;
const EAVES = 2.78, TOP = 2.96, WALL = .21;
const DOOR_LEFT = -1.89, DOOR_RIGHT = -.33, DOOR_TOP = 2.28;
const FLOOR = .09;
const TEAL = 0x416665;

// 当たり判定を持つ構造箱。u は道路方向（世界 -Z）、v は正面方向（世界 +X）。
export function buildAbRoadOffice(B) {
  const details = [];
  const caseDetails = [];

  // 箱の範囲 (u0..u1, y0..y1, v0..v1) を世界 AABB の中央＋寸法へ直す。
  const put = (list, mat, u0, u1, y0, y1, v0, v1, tint, extra) => {
    const item = {
      mat, tint,
      minX: X + v0, maxX: X + v1, minY: y0, maxY: y1,
      minZ: Z - u1, maxZ: Z - u0, ...extra,
    };
    list.push(item);
    return item;
  };
  const wall = (mat, u0, u1, y0, y1, v0, v1, tint, extra) =>
    put(B.boxes, mat, u0, u1, y0, y1, v0, v1, tint, { landmarkId: ID, collide: true, ...extra });
  const prop = (mat, u0, u1, y0, y1, v0, v1, tint, extra) =>
    put(details, mat, u0, u1, y0, y1, v0, v1, tint, extra);

  // ── 構造（17 箱）─────────────────────────────
  wall('concrete', -U, U, 0, FLOOR, -V, V, 0x888b80, { walk: true });
  wall('concrete', DOOR_LEFT - .16, DOOR_RIGHT + .16, 0, .08, V, V + .64, 0xa4a295, { walk: true });
  wall('concrete', -U, U, EAVES, TOP, -V, V, 0x928d78, { walk: true });
  // 表通りの壁。戸口と割れた受付窓を実開口で割る。
  wall('concrete', -U, DOOR_LEFT, 0, EAVES, V - WALL, V);
  wall('concrete', DOOR_LEFT, DOOR_RIGHT, DOOR_TOP, EAVES, V - WALL, V);
  wall('concrete', DOOR_RIGHT, .20, 0, EAVES, V - WALL, V);
  wall('concrete', .20, 2.16, 0, 1.03, V - WALL, V);
  wall('concrete', .20, 2.16, 2.06, EAVES, V - WALL, V);
  wall('concrete', 2.16, U, 0, EAVES, V - WALL, V);
  wall('concrete', -U, U, 0, EAVES, -V, -V + WALL, 0xada694);
  wall('concrete', -U, -U + WALL, 0, EAVES, -V + WALL, V - WALL, 0xa7aa9f);
  wall('concrete', U - WALL, U, 0, EAVES, -V + WALL, V - WALL, 0xb6ad9a);
  // 北角に寄せた単管バリケード（路肩の通り道は空けたまま）。
  for (const u of [1.68, 2.40]) wall('metal', u, u + .074, .1, .65, 2.64, 2.72, 0x665a44);
  wall('metal', 1.54, 2.58, .45, .70, 2.60, 2.674, 0xc4a05a);
  // 奥の作業用ロッカーと、背もたれのない長椅子。
  wall('metal', 1.01, 2.43, FLOOR, 1.62, -1.67, -1.33, 0x5f6e62);
  wall('plank', -2.37, .34, .83, .925, -1.68, -1.03, 0x93704c);

  // ── 意匠のみ（描画専用バッチ）─────────────────
  prop('metal', -2.89, 2.89, TOP - .015, TOP + .078, -2.04, 2.12, 0x556667);
  prop('metal', -2.89, 2.89, EAVES - .12, TOP + .09, 2.08, 2.18, TEAL);
  prop('metal', -2.9, -2.78, TOP - .035, TOP + .09, -2.08, 2.12, TEAL);
  prop('metal', 2.78, 2.9, TOP - .035, TOP + .09, -2.08, 2.12, TEAL);
  for (let u = -2.48; u < 2.4; u += 1.14) prop('metal', u, u + .048, TOP + .071, TOP + .119, -2, 2.06, 0x626a65);
  // 雨樋と縦の雨受け。
  prop('metal', 2.53, 2.625, .19, 2.85, 2.015, 2.12, 0x777669);
  // 外壁の足元と、色の落ちた青緑の帯。
  for (const [u0, u1] of [[-U, DOOR_LEFT], [DOOR_RIGHT, U]]) {
    prop('concrete', u0, u1, .09, .39, V, V + .022, 0x858379);
    prop('metal', u0, u1, .79, .91, V, V + .029, TEAL);
  }
  // 入口上の低まぶしのアンバー灯と、その真鍮枠。
  prop('metal', .34, 1.72, 2.20, 2.70, V, V + .055, 0x85847a);
  prop('metal', .38, 1.68, 2.24, 2.66, V + .056, V + .077, 0x335b5a);
  // 「R2」は既存壁材の短い反射ストロークで組む（傾斜は段差で近似）。
  const strokes = [
    [.70, .74, 2.30, 2.59], [.74, .92, 2.55, 2.59], [.92, .96, 2.44, 2.59],
    [.74, .92, 2.43, 2.47],
    [.84, .90, 2.30, 2.36], [.87, .93, 2.36, 2.42], [.90, .96, 2.42, 2.48],
    [1.03, 1.27, 2.55, 2.59], [1.23, 1.27, 2.43, 2.58], [1.05, 1.24, 2.43, 2.47],
    [1.03, 1.07, 2.30, 2.46], [1.05, 1.27, 2.30, 2.34],
  ];
  for (const [u0, u1, y0, y1] of strokes) prop('concrete', u0, u1, y0, y1, V + .078, V + .084, 0xe9e3cc);
  prop('metal', -.26, .075, 2.43, 2.55, 1.97, 2.14, 0x423b30);
  prop('light', -.225, .04, 2.41, 2.475, 2.08, 2.153, 0xc29b5e);
  // 細い庇と、外壁へ平らに留めた戸板。
  prop('metal', -2.10, -.13, 2.46, 2.545, 1.88, 2.29, 0x646960);
  for (const u of [-1.92, -.36]) prop('metal', u, u + .055, .1, DOOR_TOP + .02, 1.675, 1.935, 0x646a5f);
  prop('metal', -2.66, -1.966, .18, 2.21, 1.936, 1.987, 0x697d76);
  // 受付窓のまぐさ・桟・欠けたガラス片。
  prop('metal', .13, 2.23, .99, 1.08, 1.62, 2.045, 0x9b9c87);
  prop('metal', .15, 2.23, 2.025, 2.098, 1.65, 1.95, 0x666e60);
  for (const u of [.19, .85, 1.52, 2.12]) prop('metal', u, u + .043, 1.07, 2.06, 1.756, 1.88, 0x65716b);
  prop('glass', .24, .82, 1.65, 2.02, 1.79, 1.80, 0x546e75);
  prop('glass', 1.56, 2.11, 1.08, 1.31, 1.79, 1.80, 0x586a6e);
  // バリケードの反射縞。
  for (const u of [1.66, 1.93, 2.20, 2.47]) prop('metal', u, u + .08, .475, .677, 2.674, 2.685, 0x373a34);
  // ロッカーの扉・取っ手・通風スリット（本体は構造箱）。
  for (const [u0, u1] of [[1.06, 1.68], [1.75, 2.37]]) {
    prop('metal', u0, u1, .17, 1.565, -1.325, -1.29, 0x768276);
    prop('metal', u1 - .12, u1 - .077, .77, .926, -1.29, -1.24, 0xb5a48c);
    prop('metal', u0 + .12, u1 - .12, 1.37, 1.395, -1.29, -1.28, 0x313b36);
  }
  // 長椅子の脚。
  for (const u of [-2.19, .12]) prop('metal', u, u + .07, FLOOR, .83, -1.66, -1.09, 0x695d4a);
  prop('metal', -.94, -.24, .925, 1.205, -1.53, -1.16, 0x9b633e);
  // 背壁の路線図（青い縦軸・白い支線・橙の通行止め）。
  prop('plank', -2.12, -.8, 1.37, 2.26, -1.683, -1.632, 0x75604b);
  prop('concrete', -2.07, -.85, 1.42, 2.21, -1.631, -1.62, 0xb5b6a0);
  prop('metal', -1.59, -1.54, 1.49, 2.135, -1.62, -1.607, TEAL);
  for (const y of [1.55, 1.79, 2.025]) prop('metal', -1.997, -.93, y, y + .028, -1.62, -1.606, 0x788786);
  for (const [u, y] of [[-1.59, 1.71], [-1.28, 2.016]]) {
    prop('metal', u - .052, u + .052, y, y + .052, -1.603, -1.59, 0xb96437);
  }
  // 天井の裸灯。
  prop('metal', -.71, .15, EAVES - .11, EAVES, -.72, -.475, 0x626352);
  prop('light', -.66, .1, EAVES - .15, EAVES - .109, -.685, -.505, 0xb1a276);
  // 回収できる非常ケース（本体ロッカーは残したまま、蓋だけ消して状態を見せる）。
  put(caseDetails, 'metal', 1.33, 1.89, 1.62, 1.854, -1.65, -1.35, 0xa85d3f);
  put(caseDetails, 'concrete', 1.42, 1.80, 1.719, 1.77, -1.35, -1.338, 0xe0c599);

  // 既存の散布抽選（木・野草・ロードプロップ）が詰所の上へ重ならないように確保する。
  B.reserve(X - V - .85, Z - U - .75, X + V + 2.85, Z + U + .75);

  return {
    id: ID, kind: ID, name: '廃道路管理詰所',
    x: X, z: Z, w: DEPTH, d: WIDTH, height: TOP + .12,
    entrance: { x: X + V, z: Z - (DOOR_LEFT + DOOR_RIGHT) / 2, width: DOOR_RIGHT - DOOR_LEFT, dirX: 1, dirZ: 0 },
    interior: { x0: X - V + WALL, x1: X + V - WALL, z0: Z - U + WALL, z1: Z + U - WALL },
    openings: [
      { ax: X + V, az: Z - DOOR_RIGHT, bx: X + V, bz: Z - DOOR_LEFT, y0: FLOOR, y1: DOOR_TOP, sunShaft: false },
      { ax: X + V, az: Z - 2.16, bx: X + V, bz: Z - .20, y0: 1.08, y1: 2.02, sunShaft: false },
    ],
    // 夜のライト OFF でも軒下がほのかに灯る（findCampLight が既存の campLight を再利用）。
    porchLight: { x: X + 2.21, y: 2.45, z: Z + .09 },
    floors: [FLOOR], top: TOP, lamps: [{ x: X - .59, y: EAVES - .15, z: Z + .28 }],
    details, caseDetails,
    loot: [{
      id: `${ID}_locker`, label: '作業用ロッカー',
      x: X - .98, z: Z - 1.46, y: FLOOR, indoorOnly: true, taken: false, ready: 0,
    }],
  };
}

// 旧名のエイリアス（codex-b 側の呼び出しと互換）。
export const addRoadOffice = buildAbRoadOffice;

// 描画専用バッチを map.boxes を増やさずにシーンへ載せる。
export function attachAbRoadOffice(T, { scene, world: worldMeshes, map }) {
  const office = map.roadsideLandmarks?.find((s) => s.id === ID);
  if (!office) return null;
  // 未生成キーでも落ちないよう、確実に存在する材質へ落とす（mats は boxMeshes が全部作る）。
  const mat = (key) => worldMeshes.mats[key] ?? worldMeshes.mats.concrete;
  const { meshes } = boxMeshes(scene, office.details, mat, false);
  worldMeshes.meshes.push(...meshes);
  // 非常ケースだけ別バッチ。回収中は蓋を見せ、ロッカー本体（構造箱）は残す。
  const caseMeshes = boxMeshes(scene, office.caseDetails ?? [], mat, false).meshes;
  for (const mesh of caseMeshes) mesh.name = `${ID}_case`;
  worldMeshes.meshes.push(...caseMeshes);
  return {
    sync(field) {
      const loot = field.lootBuildings?.find((b) => b.id === ID)?.loot[0];
      const visible = !!loot && loot.ready <= field.time;
      for (const mesh of caseMeshes) mesh.visible = visible;
    },
    dispose() {
      for (const mesh of [...meshes, ...caseMeshes]) {
        mesh.removeFromParent();
        const at = worldMeshes.meshes.indexOf(mesh);
        if (at >= 0) worldMeshes.meshes.splice(at, 1);
        mesh.geometry?.dispose();
      }
    },
  };
}
