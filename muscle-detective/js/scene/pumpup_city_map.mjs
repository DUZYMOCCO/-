// muscle-detective/js/scene/pumpup_city_map.mjs
// パンプアップ・シティ全体マップ（200m×200m・一町完結）データとクエリ API。
// 純JS・Three.js 非依存・Node テスト可能（副作用なし・全エクスポートは凍結済み）。
//
// 整合の正:
// - ストーリー設定.md … 本筋10試合＋サイド3件、港倉庫（ケルビン幽閉）→コブラ会ビル最上階の移送、
//   コブラ会ビル（北西）が最終戦の舞台、タンク探偵事務所／ライオンマスク市長（市役所）
// - DIMENSIONS_ja.md … 寸法の正（車道9.0m／店先歩道4.7m／向かい歩道3.45m／戦闘範囲8.0×6.5m／
//   路地4.2m・裏路地4.6m・西の戻り2.35m・東の戻り2.65m／人道橋3.5m・川幅6.2m／公園芝 soft）
// - town_district.mjs / town_nav.mjs … 既存 District 1 の実装座標をそのまま継承
//   （本ファイルは既存ファイルを変更せず、その座標を CITY 区画に包含するだけ）
//
// 座標系: x = 東(+)、z = 南(+)（three.js の XZ 平面と同一）。北は -z。
// 街全体: x: -100..+100, z: -100..+100（一辺200m）。
// 既存 District 1 中核: x: -25..+32, z: -18..+20（DISTRICT1_CORE）。
//   中核内部の床ゾーンは DISTRICT1_CORE_ZONES に town_district.mjs の DISTRICT_ZONES を
//   1:1 で複写しており、既存の寸法・高さ・硬さを一切変えない。
//   既知の移行差: 向かい歩道は town_district 実装どおり幅3.45m（DIMENSIONS準拠）。
//   本ファイルの新規幹線の歩道は 3.5〜4.7m で設計し、この旧中核区間だけが 3.45m のまま残る。

const freezeList = (rows) => Object.freeze(rows.map((r) => Object.freeze({ ...r })));
const rect = (x0, x1, z0, z1) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
const inRect = (x, z, r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export const CITY_BOUNDS = Object.freeze({
  minX: -100, maxX: 100, minZ: -100, maxZ: 100, widthM: 200, heightM: 200,
});

export function isInsideCity(x, z) {
  return Number.isFinite(x) && Number.isFinite(z)
    && x >= CITY_BOUNDS.minX && x <= CITY_BOUNDS.maxX
    && z >= CITY_BOUNDS.minZ && z <= CITY_BOUNDS.maxZ;
}

// 既存 District 1 中核（任務書指定の包絡）。中核ゾーンの実体は下の DISTRICT1_CORE_ZONES。
export const DISTRICT1_CORE = Object.freeze({
  ...rect(-25, 32, -18, 20), name: '第1街区中核（中心商店街・探偵事務所・市役所前）',
});

// town_district.mjs DISTRICT_ZONES の完全複写（寸法・硬さ・高さを変更しない）。
export const DISTRICT1_CORE_ZONES = freezeList([
  { id: 'fight_circle', name: '店先ファイトサークル', x0: -1.8, x1: 6.2, z0: -6.0, z1: 0.5, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'north_sidewalk', name: '店先の歩道', x0: -22.0, x1: 22.0, z0: -6.0, z1: -1.3, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'roadway', name: '東西大通り（車道）', x0: -32.0, x1: 32.0, z0: -1.3, z1: 7.7, y: 0.04, hardness: 'hard', material: 'asphalt' },
  { id: 'steel_plate', name: '車道の敷鉄板', x0: 1.0, x1: 3.6, z0: 1.4, z1: 2.9, y: 0.05, hardness: 'hard', material: 'steel' },
  { id: 'south_sidewalk', name: '向かいの歩道', x0: -22.0, x1: 22.0, z0: 7.7, z1: 11.15, y: 0.16, hardness: 'hard', material: 'concrete' },
  { id: 'park_lawn', name: '東公園の芝', x0: 14.0, x1: 25.2, z0: -10.0, z1: -1.8, y: 0.10, hardness: 'soft', material: 'grass' },
  { id: 'cardboard_pile', name: '段ボール＆パレット', x0: -4.2, x1: -2.9, z0: -5.4, z1: -4.35, y: 0.28, hardness: 'soft', material: 'cardboard' },
  { id: 'terrace_deck', name: '2階テラス（落ち口3.2m）', x0: 6.4, x1: 9.8, z0: -8.8, z1: -6.0, y: 3.36, hardness: 'hard', material: 'concrete' },
]);

// 東の川（既存 District 1 の人道橋区間。川幅6.2mを街全体で南北に通す）。
export const RIVER = Object.freeze({
  ...rect(35.3, 41.5, -100, 100), width: 6.2, name: '東の川（人道橋の下を流れる）',
});

// 6地区ゾーニング。矩形は互いに重ならない基盤（中心の南北軸＋東西の帯）に分け、
// 市役所前広場だけを中心軸の上に優先配置した飛び地とする（市役所建物は旧中核内だが
// 職場・広場としての地区は city_hall_plaza に属する）。queryDistrictAt は配列順＝優先順。
export const CITY_DISTRICTS = freezeList([
  {
    id: 'city_hall_plaza', name: '市役所前広場', ...rect(-20, 24, 8, 36),
    hub: { x: 4, z: 27 },
    note: '市役所（ライオンマスク市長の職場・建物 x:-3.5..10.5, z:11.4..19.6）と噴水広場（南側）。東西大通りから東路で入る。',
  },
  {
    id: 'cobra_tower_district', name: 'コブラビル高層区画（北西）', ...rect(-100, -30, -100, -24),
    hub: { x: -55, z: -60 },
    note: 'コブラ会ビル（門番の守る正面広場から最上階決戦へ）。北幹線とビル前大通りの交差が地区の入口。',
  },
  {
    id: 'backstreet_neon', name: '歓楽街・裏路地（西）', ...rect(-100, -30, -24, 100),
    hub: { x: -64.5, z: 3.2 },
    note: '歓楽街とロープ張り裏路地ループ。チンピラ・マフィア抗争エリア。北はコブラ区画、南は港への通りへ抜ける。',
  },
  {
    id: 'riverside_park', name: '東河川・人道橋・河川敷公園（東北）', ...rect(32, 100, -100, 34),
    hub: { x: 46, z: -60 },
    note: '東の川と人道橋（既存橋幅3.5m）、柔らかい芝の河川敷公園。川の北区間はこの地区に属する。',
  },
  {
    id: 'harbor_warehouse', name: '港の倉庫街（南東）', ...rect(32, 100, 34, 100),
    hub: { x: 70, z: 89 },
    note: '南東の港倉庫街。ケルビン幽閉倉庫（港幹線南側）とコンテナ迷路。川の南区間はこの地区に属する。',
  },
  {
    id: 'central_arcade', name: '中心商店街（中心軸）', ...rect(-30, 32, -100, 100),
    hub: { x: 2.2, z: 3.2 },
    note: '既存 District 1 中核（DISTRICT1_CORE）を含む中心の南北軸。探偵事務所・ファイトサークル・東公園はここ。',
  },
]);

// 橋。既存の人道橋は viz/town-block の橋（長さ9.6m・幅3.5m・中心 z=3.2）と一致させる。
export const CITY_BRIDGES = freezeList([
  { id: 'd1_ped_bridge', name: '人道橋（既存・District 1 東端）', kind: 'bridge', ...rect(33.4, 43.0, 1.45, 4.95), width: 3.5 },
  { id: 'north_vehicle_bridge', name: '北幹線の川橋', kind: 'bridge', ...rect(35.3, 41.5, -64.5, -55.5), width: 9.0 },
  { id: 'south_vehicle_bridge', name: '南幹線の川橋', kind: 'bridge', ...rect(35.3, 41.5, 54.5, 63.5), width: 9.0 },
  { id: 'harbor_vehicle_bridge', name: '港幹線の川橋', kind: 'bridge', ...rect(35.3, 41.5, 84.5, 93.5), width: 9.0 },
]);

// 道路網。kind: arterial（幹線・車道幅9.0m）/ alley（路地・幅>=2.2m）/ path（公園路・幅>=2.2m）
// / plaza（広場・最小辺>=2.2m）/ bridge（橋・幅>=2.2m）。
// width は進行方向と直交する辺の長さ。sidewalkWidth は直交方向の両側歩道幅（新規幹線は 3.5〜4.7m）。
const road = (id, name, kind, x0, x1, z0, z1, extra = {}) => {
  const r = rect(x0, x1, z0, z1);
  // 直線道路では短辺が進行方向と直交する幅。広場は最小辺を幅とする。
  const width = Math.min(x1 - x0, z1 - z0);
  return { id, name, kind, ...r, width: Number(width.toFixed(2)), ...extra };
};

export const CITY_ROADS = freezeList([
  // 幹線（東西）: 中心大通りは既存 District 1 の車道（z:-1.3..7.7・幅9.0m）を街全体へ延長したもの。
  road('central_ave', '東西大通り（車道9.0m）', 'arterial', -100, 100, -1.3, 7.7, { sidewalkWidthNorth: 4.7, sidewalkWidthSouth: 3.45, sidewalkNote: '南側3.45mは既存 District 1 の向かい歩道（DIMENSIONS準拠の遺存区間）。新規区間の歩道は3.5〜4.7m。' }),
  road('north_ave', '北幹線（車道9.0m）', 'arterial', -100, 100, -64.5, -55.5, { sidewalkWidthNorth: 3.5, sidewalkWidthSouth: 3.5 }),
  road('south_ave', '南幹線（車道9.0m）', 'arterial', -100, 100, 54.5, 63.5, { sidewalkWidthNorth: 3.5, sidewalkWidthSouth: 3.5 }),
  road('harbor_ave', '港幹線（車道9.0m）', 'arterial', -100, 100, 84.5, 93.5, { sidewalkWidthNorth: 3.5, sidewalkWidthSouth: 3.5 }),
  // 幹線（南北）
  road('west_ave', '西幹線（車道9.0m）', 'arterial', -34.5, -25.5, -100, 100, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('river_ave', '西岸通り（車道9.0m）', 'arterial', 26.3, 35.3, -100, 100, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('east_bank_ave', '東岸通り（車道9.0m）', 'arterial', 41.5, 50.5, -100, 100, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('neon_ave', '歓楽街大通り（車道9.0m）', 'arterial', -69, -60, -100, 63.5, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('office_north_ave', '北の事務所通り（車道9.0m）', 'arterial', -12, -3, -100, -13, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('east_ns_ave_north', '東公園北通り（車道9.0m）', 'arterial', 14, 23, -100, -13, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('east_ns_ave_south', '市役所東通り（車道9.0m）', 'arterial', 14, 23, -1.3, 100, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('cobra_gate_ave', 'コブラビル前大通り（車道9.0m）', 'arterial', -59.5, -50.5, -100, -55.5, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  road('civic_south_ave', '南の官庁通り（車道9.0m）', 'arterial', -14.5, -5.5, 36, 100, { sidewalkWidthWest: 3.5, sidewalkWidthEast: 3.5 }),
  // 既存人道橋（歩道橋）
  road('d1_ped_bridge', '人道橋（幅3.5m）', 'bridge', 33.4, 43.0, 1.45, 4.95, {}),
  // District 1 の既存路地（DIMENSIONS の幅を保持し、全幅が路地として>=2.2m）
  road('d1_back_alley', '裏の路地（幅4.6m）', 'alley', -25.5, 26.3, -17.6, -13.0, {}),
  road('d1_alley_produce_office', '青果と探偵事務所の間（幅4.2m）', 'alley', -6.2, -2.0, -13, -6, {}),
  road('d1_return_west', '西の戻り（幅2.35m）', 'alley', -14.25, -11.9, -17.4, -6, {}),
  road('d1_return_east', '東の戻り（幅2.65m）', 'alley', 9.35, 12.0, -17.6, -6, {}),
  // 歓楽街の裏路地ループ
  road('neon_loop_north', '歓楽街北の裏路地（幅2.4m）', 'alley', -95, -25.5, -20, -17.6, {}),
  road('neon_ew_main', '歓楽街東西路地（幅2.4m）', 'alley', -95, -25.5, 22.8, 25.2, {}),
  road('neon_ew_south', '歓楽街南の裏路地（幅3.0m）', 'alley', -95, -25.5, 40, 43, {}),
  road('neon_ns_west', '歓楽街西路地（幅2.4m）', 'alley', -88, -85.6, -24, 48, {}),
  road('neon_rope_alley', 'ロープ張り裏路地（幅2.8m）', 'alley', -78, -75.2, -10, 30, {}),
  road('neon_ns_east', '歓楽街東路地（幅3.0m）', 'alley', -45, -42, -24, 48, {}),
  // 港倉庫街のコンテナ迷路（路地幅>=2.6m）
  road('container_ew_1', 'コンテナ東西路地1（幅3.0m）', 'alley', 62, 95, 68, 71, {}),
  road('container_ew_2', 'コンテナ東西路地2（幅3.0m）', 'alley', 62, 95, 76, 79, {}),
  road('container_ns_1', 'コンテナ南北路地1（幅3.0m）', 'alley', 68, 71, 63.5, 89, {}),
  road('container_ns_2', 'コンテナ南北路地2（幅3.0m）', 'alley', 82, 85, 63.5, 89, {}),
  road('warehouse_alley', '倉庫前路地（幅2.6m）', 'alley', 41.5, 71, 80.6, 83.2, {}),
  // コブラビル前
  road('cobra_tower_approach', 'コブラビル前路地（幅3.0m）', 'alley', -95, -50.5, -69.5, -66.5, {}),
  // 広場と公園路
  road('city_hall_plaza_walk', '噴水広場（市役所前）', 'plaza', -8, 20, 20, 34, {}),
  road('cobra_gate_plaza', 'コブラビル前広場', 'plaza', -84, -58, -72, -61, {}),
  road('riverside_park_path_ew', '河川敷公園東西路（幅2.4m）', 'path', 41.5, 90, -21, -18.6, {}),
  road('riverside_park_path_ns', '河川敷公園南北路（幅2.4m）', 'path', 68, 70.4, -60, 54.5, {}),
]);

// 歩行を妨げる建物・積荷の矩形（スポットの配置判定と将来のコリジョン基盤）。
// District 1 内は town_nav.mjs のコライダーと同一矩形。
export const CITY_OBSTACLES = freezeList([
  { id: 'greengrocer', name: '青果店', ...rect(-13.0, -6.2, -13.0, -6.0) },
  { id: 'tank_office_bldg', name: 'タンク探偵事務所（建物）', ...rect(-2.0, 6.4, -13.0, -6.0) },
  { id: 'shutter_shop', name: 'シャッター店舗', ...rect(8.8, 14.0, -12.9, -6.7) },
  { id: 'south_shop', name: '向かいの商店', ...rect(-14.5, -5.5, 11.4, 17.8) },
  { id: 'city_hall_bldg', name: '市役所（建物）', ...rect(-3.5, 10.5, 11.4, 19.6) },
  { id: 'cobra_tower_bldg', name: 'コブラ会ビル', ...rect(-80, -64, -88, -72) },
  { id: 'harbor_wh_north', name: '港倉庫（北）', ...rect(44, 60, 64, 72) },
  { id: 'harbor_wh_mid', name: '港倉庫（中）', ...rect(44, 60, 72.6, 80.6) },
  { id: 'harbor_wh_kelvin', name: '港倉庫（ケルビン幽閉倉庫）', ...rect(44, 58, 95, 100) },
  { id: 'container_block_nw', name: 'コンテナ山 北西', ...rect(62, 68, 64, 68) },
  { id: 'container_block_n', name: 'コンテナ山 北中央', ...rect(71, 82, 64, 68) },
  { id: 'container_block_ne', name: 'コンテナ山 北東', ...rect(85, 95, 64, 68) },
  { id: 'container_block_w', name: 'コンテナ山 西中', ...rect(62, 68, 71, 76) },
  { id: 'container_block_c', name: 'コンテナ山 中央', ...rect(71, 82, 71, 76) },
  { id: 'container_block_e', name: 'コンテナ山 東中', ...rect(85, 95, 71, 76) },
  { id: 'container_block_sc', name: 'コンテナ山 南中央', ...rect(71, 82, 79, 84.5) },
  { id: 'container_block_se', name: 'コンテナ山 南東', ...rect(85, 95, 79, 84.5) },
  { id: 'north_block_west', name: '北の業務ビル（西）', ...rect(-30, -15, -90, -75) },
  { id: 'north_block_east', name: '北の業務ビル（東）', ...rect(5, 12, -90, -78) },
  { id: 'civic_annex', name: '官庁別館', ...rect(-30, -16, 70, 85) },
  { id: 'neon_block_1', name: '歓楽街ビル1', ...rect(-84, -79, -16, -2) },
  { id: 'neon_block_2', name: '歓楽街ビル2', ...rect(-58, -46, 28, 39) },
]);

// 柔らかい床（芝など）。道路・橋より優先順位は下（園路は硬いまま）。
export const CITY_SOFT_ZONES = freezeList([
  { id: 'd1_park_lawn', name: '東公園の芝', surface: 'soft', ...rect(14.0, 25.2, -10.0, -1.8) },
  { id: 'd1_cardboard_pile', name: '段ボール＆パレット', surface: 'soft', ...rect(-4.2, -2.9, -5.4, -4.35) },
  { id: 'riverside_lawn_east', name: '河川敷公園の芝（東岸）', surface: 'soft', ...rect(50.5, 76, -48, 8) },
  { id: 'riverside_lawn_south', name: '河川敷の芝（南）', surface: 'soft', ...rect(50.5, 66, 8, 34) },
  { id: 'cobra_tower_lawn', name: 'コブラビル西の芝', surface: 'soft', ...rect(-98, -84, -90, -70) },
]);

// ランドマーク（案内・ミニマップ用）。座標は建物・場所の代表点。
export const CITY_LANDMARKS = freezeList([
  { id: 'tank_office', name: 'タンク探偵事務所', x: 2.2, z: -9.5, districtId: 'central_arcade' },
  { id: 'fight_circle', name: '店先ファイトサークル', x: 2.2, z: -2.75, districtId: 'central_arcade' },
  { id: 'city_hall', name: '市役所', x: 3.5, z: 15.5, districtId: 'city_hall_plaza' },
  { id: 'city_hall_fountain', name: '噴水広場', x: 4, z: 27, districtId: 'city_hall_plaza' },
  { id: 'east_park', name: '東公園', x: 19.6, z: -5.9, districtId: 'central_arcade' },
  { id: 'd1_ped_bridge', name: '人道橋', x: 38.2, z: 3.2, districtId: 'riverside_park' },
  { id: 'river_mid', name: '東の川', x: 38.4, z: -40, districtId: 'riverside_park' },
  { id: 'riverside_lawn', name: '河川敷公園', x: 63, z: -20, districtId: 'riverside_park' },
  { id: 'harbor_warehouse_kelvin', name: 'ケルビン幽閉倉庫', x: 51, z: 97.5, districtId: 'harbor_warehouse' },
  { id: 'container_maze', name: 'コンテナ迷路', x: 76.5, z: 73.5, districtId: 'harbor_warehouse' },
  { id: 'cobra_tower', name: 'コブラ会ビル', x: -72, z: -80, districtId: 'cobra_tower_district' },
  { id: 'cobra_gate', name: 'コブラビル前広場', x: -64, z: -68, districtId: 'cobra_tower_district' },
  { id: 'neon_rope_alley', name: 'ロープ張り裏路地', x: -76.6, z: 10, districtId: 'backstreet_neon' },
]);

// 本筋10試合＋サイド3件の配置。固有名はストーリー確定分（第1戦ナックル・ボビー／
// 第10戦コブラ・クインシー）のみを使い、2〜9戦はストーリー文書の役肩書きで表す
// （固有名は未確定のため創作しない）。
export const STORY_ENCOUNTER_SPOTS = freezeList([
  { id: 'main_01', n: 1, kind: 'main', title: '聞き込み／チンピラ導入', enemy: 'ナックル・ボビー', x: 2.2, z: -3.5, districtId: 'central_arcade', note: 'タンク探偵事務所前の店先ファイトサークル。' },
  { id: 'main_02', n: 2, kind: 'main', title: 'チンピラボス格', enemy: 'チンピラボス格', x: 19.6, z: -5.9, districtId: 'central_arcade', note: '東公園の芝（soft）。柔らかい着地を試せる。' },
  { id: 'main_03', n: 3, kind: 'main', title: 'マフィア末端使い走り', enemy: 'マフィア末端使い走り', x: -40, z: 3.2, districtId: 'backstreet_neon', note: '東西大通りの西端、歓楽街の入口。' },
  { id: 'main_04', n: 4, kind: 'main', title: 'マフィア末端まとめ役', enemy: 'マフィア末端まとめ役', x: -64.5, z: -12, districtId: 'backstreet_neon', note: '歓楽街大通り。ロープ張り路地の手前。' },
  { id: 'main_05', n: 5, kind: 'main', title: 'マフィア幹部', enemy: 'マフィア幹部', x: -64.5, z: 24, districtId: 'backstreet_neon', note: '歓楽街東西路地との交差。縄張りの奥。' },
  { id: 'main_06', n: 6, kind: 'main', title: 'コブラ会構成員', enemy: 'コブラ会構成員', x: -64.5, z: -60, districtId: 'cobra_tower_district', note: '北幹線と歓楽街大通りの交差。コブラ区画の南の門。' },
  { id: 'main_07', n: 7, kind: 'main', title: 'コブラ会実行役（幽閉手がかり）', enemy: 'コブラ会実行役', x: 58, z: 89, districtId: 'harbor_warehouse', note: '港幹線沿い。道向かいがケルビン幽閉倉庫（南側）。' },
  { id: 'main_08', n: 8, kind: 'main', title: 'コブラ会中堅（隠れ家／移送）', enemy: 'コブラ会中堅', x: 69.5, z: 69.5, districtId: 'harbor_warehouse', note: 'コンテナ迷路の路地交差。移送は港倉庫→コブラ会ビル最上階。' },
  { id: 'main_09', n: 9, kind: 'main', title: 'コブラ会幹部（門番）', enemy: 'コブラ会幹部（門番）', x: -55, z: -68, districtId: 'cobra_tower_district', note: 'コブラビル前大通り。門番＝幹部。' },
  { id: 'main_10', n: 10, kind: 'main', title: 'コブラ・クインシー', enemy: 'コブラ・クインシー', x: -64, z: -68, districtId: 'cobra_tower_district', note: 'コブラビル前広場。最終戦（最上階アリーナの入口座標）。' },
  { id: 'side_cat', n: null, kind: 'side', title: '猫を探せ → 猫マスク試合', enemy: '猫マスク', x: 58, z: -19.8, districtId: 'riverside_park', note: '河川敷公園の東西園路。' },
  { id: 'side_company', n: null, kind: 'side', title: '会社の女性社員 → 上司への技実演チュートリアル', enemy: '会社の上司（チュートリアル）', x: -7.5, z: -40, districtId: 'central_arcade', note: '北の事務所通りの会社の塊（社名未設定）。' },
  { id: 'side_guava', n: null, kind: 'side', title: 'ブリリアント・グァバ氏 → 金で技伝授', enemy: 'ブリリアント・グァバ氏', x: 10, z: 26, districtId: 'city_hall_plaza', note: '噴水広場の中。' },
]);

/** 指定座標が属する地区を返す（街の外・非数値なら null）。配列順が優先順。 */
export function queryDistrictAt(x, z) {
  if (!isInsideCity(x, z)) return null;
  // 川の区間は地区境界（z=34）で南北に割れる: 北 = 河川敷公園、南 = 港倉庫街。
  if (inRect(x, z, RIVER)) {
    return CITY_DISTRICTS.find((d) => d.id === (z < 34 ? 'riverside_park' : 'harbor_warehouse')) ?? null;
  }
  for (const d of CITY_DISTRICTS) {
    if (inRect(x, z, d)) return d;
  }
  return null;
}

/**
 * 指定座標の地面種別を返す: { surface: 'hard'|'soft'|'water', hardness, id, name, material }
 * 街の外・非数値なら null。優先順: 橋 > 既存District1の soft ゾーン > 道路 > soft 芝 > 川 > 市街地デフォルト(hard)。
 */
export function queryCitySurfaceAt(x, z) {
  if (!isInsideCity(x, z)) return null;
  for (const b of CITY_BRIDGES) {
    if (inRect(x, z, b)) return { surface: 'hard', hardness: 'hard', id: b.id, name: b.name, material: 'concrete' };
  }
  for (const s of CITY_SOFT_ZONES) {
    if (s.id.startsWith('d1_') && inRect(x, z, s)) {
      return { surface: 'soft', hardness: 'soft', id: s.id, name: s.name, material: s.id.includes('cardboard') ? 'cardboard' : 'grass' };
    }
  }
  for (const r of CITY_ROADS) {
    if (inRect(x, z, r)) {
      const mat = r.kind === 'path' ? 'concrete' : 'asphalt';
      return { surface: 'hard', hardness: 'hard', id: r.id, name: r.name, material: mat };
    }
  }
  for (const zn of DISTRICT1_CORE_ZONES) {
    if (zn.id === 'terrace_deck') continue; // 高架デッキは地表面クエリの対象外
    if (inRect(x, z, zn)) return { surface: zn.hardness, hardness: zn.hardness, id: zn.id, name: zn.name, material: zn.material };
  }
  for (const s of CITY_SOFT_ZONES) {
    if (inRect(x, z, s)) return { surface: 'soft', hardness: 'soft', id: s.id, name: s.name, material: 'grass' };
  }
  if (inRect(x, z, RIVER)) return { surface: 'water', hardness: 'water', id: 'river', name: RIVER.name, material: 'water' };
  return { surface: 'hard', hardness: 'hard', id: 'city_ground', name: '市街地の地面', material: 'asphalt' };
}

/** 最も近いランドマークを返す（{...landmark, distance}）。非数値なら null。 */
export function getNearestLandmark(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best = null;
  let bestDist = Infinity;
  for (const lm of CITY_LANDMARKS) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d < bestDist) { bestDist = d; best = lm; }
  }
  return best ? { ...best, distance: bestDist } : null;
}

/** 歩行可能か（街内・水上・障害物内ではない）。スポット配置判定用。 */
export function isCityWalkable(x, z) {
  if (!isInsideCity(x, z)) return false;
  const s = queryCitySurfaceAt(x, z);
  if (!s || s.surface === 'water') return false;
  for (const o of CITY_OBSTACLES) {
    if (inRect(x, z, o)) return false;
  }
  return true;
}

const rectsOverlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/**
 * 道路網グラフを構築し、全6地区ハブ間の到達可能性を検証する。
 * ノード = 道路 + 地区ハブ。辺 = 道路同士の矩形重なり / ハブが乗る道路。
 * opts.excludeRoadIds で道路を除いて到達不能ケースを検証できる（橋の必須性テスト用）。
 */
export function buildCityNavGraph(opts = {}) {
  const exclude = new Set(opts.excludeRoadIds ?? []);
  const roads = CITY_ROADS.filter((r) => !exclude.has(r.id));

  const adjacency = new Map();
  const link = (a, b) => {
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  };

  for (const r of roads) adjacency.set(r.id, adjacency.get(r.id) ?? new Set());
  for (let i = 0; i < roads.length; i++) {
    for (let j = i + 1; j < roads.length; j++) {
      if (rectsOverlap(roads[i], roads[j])) link(roads[i].id, roads[j].id);
    }
  }

  const districts = CITY_DISTRICTS.map((d) => d.id);
  const hubByDistrict = {};
  for (const d of CITY_DISTRICTS) {
    const hubId = `hub:${d.id}`;
    hubByDistrict[d.id] = hubId;
    adjacency.set(hubId, new Set());
    for (const r of roads) {
      if (inRect(d.hub.x, d.hub.z, r)) link(hubId, r.id);
    }
  }

  const reachableFrom = (start) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift();
      for (const nxt of adjacency.get(cur) ?? []) {
        if (!seen.has(nxt)) { seen.add(nxt); queue.push(nxt); }
      }
    }
    return seen;
  };

  let reachablePairs = 0;
  const isolatedDistricts = [];
  for (const d of CITY_DISTRICTS) {
    const seen = reachableFrom(hubByDistrict[d.id]);
    let ok = true;
    for (const other of districts) {
      if (other === d.id) continue;
      if (seen.has(hubByDistrict[other])) reachablePairs += 1;
      else ok = false;
    }
    if (!ok) isolatedDistricts.push(d.id);
  }

  const edges = [];
  for (const [a, bs] of adjacency) {
    for (const b of bs) if (a < b) edges.push({ a, b });
  }
  edges.sort((p, q) => (p.a === q.a ? (p.b < q.b ? -1 : 1) : p.a < q.a ? -1 : 1));

  return {
    nodes: [
      ...roads.map((r) => ({ id: r.id, kind: 'road' })),
      ...CITY_DISTRICTS.map((d) => ({ id: hubByDistrict[d.id], kind: 'hub', districtId: d.id, x: d.hub.x, z: d.hub.z })),
    ],
    edges,
    roadIds: roads.map((r) => r.id),
    districts,
    hubByDistrict,
    reachablePairs,
    totalPairs: districts.length * (districts.length - 1),
    isolatedDistricts,
    allConnected: isolatedDistricts.length === 0 && reachablePairs === districts.length * (districts.length - 1),
  };
}
