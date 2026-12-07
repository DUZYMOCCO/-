// muscle-detective/js/scene/town_district.mjs
// パンプアップ・シティ第1街区（viz/town-block DIMENSIONS_ja.md 寸法準拠 × world_v2 軽量描画）。
//
// 空間設計の継承点（DIMENSIONS_ja.md）:
// - ファイトサークル（店先戦闘範囲）: 幅 8.0m × 奥行 6.5m（x: -1.8..6.2, z: -6.0..0.5）、hard
// - 店先の歩道: 幅 4.70m（z: -6.0..-1.3）、hard
// - 車道: 幅 9.00m（z: -1.3..7.7）、アスファルト hard
// - 向かいの歩道: 幅 3.45m（z: 7.7..11.15）、hard
// - 2階テラス＆テラス階段: 上端 y = 3.20m、落ち口 3.2m
// - 東の公園の芝: 11.2m × 8.2m（soft）
// - 段ボール＆パレット（soft）、敷鉄板（hard）
// - 象徴的な路上プロレス用ロープ（商店街前）
//
// iPhone Safari WebGL 厳守:
// - alphaTest の葉・草には castShadow = false。
// - 共有マテリアル＋applyWorldV2Painterly でドローコールを抑えつつ水彩ガッシュの立体感を出す。

import { applyWorldV2Painterly } from '../world_v2/palette.mjs?v=1';

export const DISTRICT_ZONES = Object.freeze([
  { id: 'fight_circle', name: '店先ファイトサークル', x0: -1.8, x1: 6.2, z0: -6.0, z1: 0.5, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'north_sidewalk', name: '店先の歩道', x0: -22.0, x1: 22.0, z0: -6.0, z1: -1.3, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'roadway', name: '東西大通り（車道）', x0: -32.0, x1: 32.0, z0: -1.3, z1: 7.7, y: 0.04, hardness: 'hard', material: 'asphalt' },
  { id: 'steel_plate', name: '車道の敷鉄板', x0: 1.0, x1: 3.6, z0: 1.4, z1: 2.9, y: 0.05, hardness: 'hard', material: 'steel' },
  { id: 'south_sidewalk', name: '向かいの歩道', x0: -22.0, x1: 22.0, z0: 7.7, z1: 11.15, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'park_lawn', name: '東公園の芝', x0: 14.0, x1: 25.2, z0: -10.0, z1: -1.8, y: 0.10, hardness: 'soft', material: 'grass' },
  { id: 'cardboard_pile', name: '段ボール＆パレット', x0: -4.2, x1: -2.9, z0: -5.4, z1: -4.35, y: 0.28, hardness: 'soft', material: 'cardboard' },
  { id: 'terrace_deck', name: '2階テラス（落ち口3.2m）', x0: 6.4, x1: 9.8, z0: -8.8, z1: -6.0, y: 3.36, hardness: 'hard', material: 'concrete' },
]);

/**
 * 指定座標 (x, z) の床の硬さ（'hard' | 'soft'）と高さ y を返す純関数。
 * プロレス技の着地バンプ・受け身ダメージ補正でそのまま利用する。
 */
export function queryGroundSurface(x, z) {
  // 狭い特設ゾーン（段ボール・敷鉄板・公園芝）を優先評価
  for (const id of ['cardboard_pile', 'steel_plate', 'park_lawn', 'fight_circle', 'north_sidewalk', 'south_sidewalk', 'roadway']) {
    const zone = DISTRICT_ZONES.find((zDef) => zDef.id === id);
    if (zone && x >= zone.x0 && x <= zone.x1 && z >= zone.z0 && z <= zone.z1) {
      return { id: zone.id, hardness: zone.hardness, y: zone.y, material: zone.material };
    }
  }
  return { id: 'default_ground', hardness: 'hard', y: 0.04, material: 'asphalt' };
}

/**
 * 簡易アスファルト＆横断歩道テクスチャ（512×256）を事前ベイク（模様破綻なし）。
 */
function createAsphaltTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#474c58';
  ctx.fillRect(0, 0, 512, 256);

  // 細かな骨材ムラ（高周波ノイズのモアレを避けるため大きめソフトパッチ）
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 256;
    const r = 4 + (i % 9);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(18,22,36,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 中央のアメリカ風ダブルイエローライン
  ctx.fillStyle = '#e5b94c';
  ctx.fillRect(0, 122, 512, 4);
  ctx.fillRect(0, 130, 512, 4);

  // 縁の白線
  ctx.fillStyle = 'rgba(236, 238, 242, 0.72)';
  ctx.fillRect(0, 14, 512, 4);
  ctx.fillRect(0, 238, 512, 4);

  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * パンプアップ・シティ第1街区を生成して parent へ追加する。
 */
export function createPumpUpCityDistrict(T, parent, worldV2Uniforms, opts = {}) {
  if (!T || !parent) return null;
  // 後方互換オプション（既定 true で従来の見た目・呼び出しに影響なし）。
  // false のとき、city_architecture / city_life 側の本実装と重複する仮オブジェクトを外す。
  const includePlaceholderBuildings = opts.includePlaceholderBuildings !== false;
  const includeRopes = opts.includeRopes !== false;
  const group = new T.Group();
  group.name = 'PumpUpCity District 1';
  const disposables = [];

  const mkMat = (color, roughness = 0.86, metalness = 0.05, opts = {}) => {
    const mat = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...opts,
    });
    applyWorldV2Painterly(mat, worldV2Uniforms, { tag: `city-${color.toString(16)}` });
    disposables.push(mat);
    return mat;
  };

  const addBox = (w, h, d, x, y, z, mat, castShadow = true, receiveShadow = true) => {
    const geo = new T.BoxGeometry(w, h, d);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };

  // 1. 地面・車道・歩道
  const asphaltTex = createAsphaltTexture(T);
  const roadMat = mkMat(0xffffff, 0.92, 0.02, asphaltTex ? { map: asphaltTex } : { color: 0x4b5160 });
  if (asphaltTex) disposables.push(asphaltTex);
  addBox(72, 0.08, 9.0, 0, 0.0, 3.2, roadMat, false, true);

  const concreteMat = mkMat(0xcac5ba, 0.90, 0.02);
  // 店先歩道＋裏路地ベース
  addBox(48, 0.16, 16.0, 0, 0.08, -9.3, concreteMat, false, true);
  // 向かいの歩道
  addBox(48, 0.16, 6.0, 0, 0.08, 10.7, concreteMat, false, true);

  // 敷鉄板（車道上のハードアクセント）
  const steelMat = mkMat(0x5d6776, 0.42, 0.65);
  addBox(2.6, 0.03, 1.5, 2.3, 0.055, 2.15, steelMat, false, true);

  // 2. 東の公園（柔らかい芝＋街路樹）
  const grassMat = mkMat(0x699b52, 0.95, 0.0);
  addBox(11.2, 0.12, 8.2, 19.6, 0.06, -5.9, grassMat, false, true);

  // 段ボール＆パレット（柔らかい床）
  const cardboardMat = mkMat(0xb68b57, 0.94, 0.0);
  addBox(1.3, 0.28, 1.05, -3.55, 0.30, -4.88, cardboardMat, true, true);

  // 3. 象徴的な路上プロレス用ロープ（商店街ファイトサークル前 x: -1.8..6.2, z: -1.45）
  const postMat = mkMat(0x3a4354, 0.50, 0.60);
  if (includeRopes) {
    const ropeMatRed = mkMat(0xd9463e, 0.65, 0.05);
    const ropeMatWhite = mkMat(0xedeae2, 0.70, 0.05);
    const ropeMatBlue = mkMat(0x3b6fd9, 0.65, 0.05);
    const ropeMats = [ropeMatRed, ropeMatWhite, ropeMatBlue];

    for (const px of [-1.8, 6.2]) {
      addBox(0.16, 1.38, 0.16, px, 0.85, -1.45, postMat, true, true);
    }
    const ropeGeo = new T.CylinderGeometry(0.025, 0.025, 8.0, 8);
    disposables.push(ropeGeo);
    for (let i = 0; i < 3; i++) {
      const rope = new T.Mesh(ropeGeo, ropeMats[i]);
      rope.rotation.z = Math.PI / 2;
      rope.position.set(2.2, 0.62 + i * 0.36, -1.45);
      rope.castShadow = false;
      group.add(rope);
    }
  }

  // 4. 商店街の建物群（仮ボックス。city_architecture 本実装がある場合はスキップ）
  if (includePlaceholderBuildings) {
    const brickRedMat = mkMat(0xa55847, 0.88, 0.03);
    const brickOchreMat = mkMat(0xc89a64, 0.86, 0.03);
    const awningGreenMat = mkMat(0x2f7d57, 0.85, 0.02);
    const awningBlueMat = mkMat(0x2d5488, 0.85, 0.02);
    const signGoldMat = mkMat(0xf0c259, 0.55, 0.20);

    // 西隣：青果店（路地幅 4.2m を空けて配置）
    addBox(6.8, 6.4, 7.0, -9.6, 3.36, -9.5, brickRedMat, true, true);
    addBox(6.6, 0.22, 1.6, -9.6, 2.95, -5.3, awningGreenMat, true, true);

    // タンク探偵事務所の看板（入口上）
    addBox(3.4, 0.72, 0.18, 2.2, 3.05, -5.85, signGoldMat, true, true);
    addBox(8.4, 3.2, 7.0, 2.2, 5.2, -9.5, brickOchreMat, true, true); // 2階部分

    // 東隣：シャッター店舗＋2階テラス（落ち口 y = 3.20m）＆テラス階段
    addBox(5.2, 6.2, 6.2, 11.4, 3.26, -9.8, brickRedMat, true, true);
    // 2階テラス床＆手すり
    addBox(3.4, 0.22, 2.8, 8.1, 3.25, -7.4, concreteMat, true, true);
    addBox(3.4, 0.90, 0.10, 8.1, 3.81, -6.05, postMat, true, true);
    // テラス階段（16段を軽量ステップメッシュで表現）
    for (let s = 0; s < 12; s++) {
      const sy = 0.26 + s * 0.25;
      const sz = -2.2 - s * 0.34;
      addBox(1.05, 0.24, 0.36, 7.6, sy, sz, concreteMat, true, true);
    }

    // 5. 向かいの商店街ファサード＆市役所（ライオンマスク市長の職場）
    const cityHallMat = mkMat(0xdcd6c8, 0.82, 0.04);
    addBox(9.0, 7.2, 6.4, -10.0, 3.76, 14.6, brickOchreMat, true, true);
    addBox(8.8, 0.22, 1.5, -10.0, 3.05, 10.7, awningBlueMat, true, true);

    // 市役所ファサード（正面中央向かい：柱付きクラシック建築）
    addBox(14.0, 9.6, 8.0, 3.5, 4.96, 15.6, cityHallMat, true, true);
    for (let c = 0; c < 4; c++) {
      addBox(0.65, 6.8, 0.65, -0.7 + c * 2.8, 3.56, 11.4, cityHallMat, true, true);
    }
    addBox(14.6, 1.1, 1.6, 3.5, 7.4, 11.6, cityHallMat, true, true);
  }

  // 6. 街路樹（幹は castShadow = true、葉クラスタは iPhone 厳守ルールにより castShadow = false）
  const trunkMat = mkMat(0x5b4232, 0.92, 0.0);
  const foliageMat = mkMat(0x4c8a48, 0.88, 0.0);
  const treePositions = [
    [15.8, -4.5],
    [22.4, -4.2],
    [18.2, -8.5],
    [-15.5, -3.5],
  ];
  const leafGeo = new T.IcosahedronGeometry(1.55, 1);
  disposables.push(leafGeo);
  for (const [tx, tz] of treePositions) {
    addBox(0.36, 2.8, 0.36, tx, 1.4, tz, trunkMat, true, true);
    const canopy = new T.Mesh(leafGeo, foliageMat);
    canopy.position.set(tx, 3.5, tz);
    canopy.scale.set(1.15, 0.88, 1.15);
    canopy.castShadow = false; // iPhone 厳守ルール #3
    canopy.receiveShadow = true;
    group.add(canopy);
  }

  parent.add(group);

  let disposed = false;
  return {
    group,
    zones: DISTRICT_ZONES,
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
