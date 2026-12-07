import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CITY_BOUNDS,
  CITY_BRIDGES,
  CITY_DISTRICTS,
  CITY_LANDMARKS,
  CITY_OBSTACLES,
  CITY_ROADS,
  DISTRICT1_CORE,
  DISTRICT1_CORE_ZONES,
  RIVER,
  STORY_ENCOUNTER_SPOTS,
  buildCityNavGraph,
  getNearestLandmark,
  isCityWalkable,
  isInsideCity,
  queryCitySurfaceAt,
  queryDistrictAt,
} from '../js/scene/pumpup_city_map.mjs';
import { DISTRICT_ZONES } from '../js/scene/town_district.mjs';

const byId = (rows, id) => rows.find((r) => r.id === id);
const spanX = (r) => r.x1 - r.x0;
const spanZ = (r) => r.z1 - r.z0;

test('街全体は一辺200m（x/z とも -100..+100）', () => {
  assert.equal(CITY_BOUNDS.minX, -100);
  assert.equal(CITY_BOUNDS.maxX, 100);
  assert.equal(CITY_BOUNDS.minZ, -100);
  assert.equal(CITY_BOUNDS.maxZ, 100);
  assert.equal(CITY_BOUNDS.widthM, 200);
  assert.equal(CITY_BOUNDS.heightM, 200);
  assert.equal(isInsideCity(-100, -100), true);
  assert.equal(isInsideCity(100, 100), true);
  assert.equal(isInsideCity(100.1, 0), false);
  assert.equal(isInsideCity(0, NaN), false);
});

test('6地区ゾーニング: id・範囲・ハブが揃い、街外は null で街内は必ずどこかの地区', () => {
  assert.deepEqual(
    CITY_DISTRICTS.map((d) => d.id).sort(),
    ['backstreet_neon', 'central_arcade', 'city_hall_plaza', 'cobra_tower_district', 'harbor_warehouse', 'riverside_park'],
  );
  for (const d of CITY_DISTRICTS) {
    assert.ok(d.x0 >= -100 && d.x1 <= 100 && d.z0 >= -100 && d.z1 <= 100, `${d.id} の矩形が街内に収まる`);
    assert.ok(spanX(d) > 0 && spanZ(d) > 0);
    assert.equal(queryDistrictAt(d.hub.x, d.hub.z)?.id, d.id, `${d.id} のハブが自地区に属する`);
    assert.equal(isCityWalkable(d.hub.x, d.hub.z), true, `${d.id} のハブが歩行可能`);
  }
  assert.equal(queryDistrictAt(101, 0), null);
  assert.equal(queryDistrictAt(0, -101), null);
  assert.equal(queryDistrictAt(NaN, 0), null);
  // 20m刻みの格子で取りこぼしなし
  for (let x = -100; x <= 100; x += 10) {
    for (let z = -100; z <= 100; z += 10) {
      assert.notEqual(queryDistrictAt(x, z), null, `(${x},${z}) がいずれかの地区に属する`);
    }
  }
});

test('地区の代表座標: 事務所=中心商店街、市役所=市役所前広場、川の南北、北西コブラ、南東港、西裏路地', () => {
  assert.equal(queryDistrictAt(2.2, -9.5)?.id, 'central_arcade'); // タンク探偵事務所
  assert.equal(queryDistrictAt(19.6, -5.9)?.id, 'central_arcade'); // 東公園
  assert.equal(queryDistrictAt(3.5, 15.5)?.id, 'city_hall_plaza'); // 市役所（建物）
  assert.equal(queryDistrictAt(4, 27)?.id, 'city_hall_plaza'); // 噴水広場
  assert.equal(queryDistrictAt(38.4, -40)?.id, 'riverside_park'); // 川の北区間
  assert.equal(queryDistrictAt(38.4, 60)?.id, 'harbor_warehouse'); // 川の南区間
  assert.equal(queryDistrictAt(60, -20)?.id, 'riverside_park');
  assert.equal(queryDistrictAt(80, 80)?.id, 'harbor_warehouse');
  assert.equal(queryDistrictAt(-80, -80)?.id, 'cobra_tower_district');
  assert.equal(queryDistrictAt(-60, 10)?.id, 'backstreet_neon');
  assert.equal(queryDistrictAt(-60, 90)?.id, 'backstreet_neon');
  assert.equal(queryDistrictAt(0, -60)?.id, 'central_arcade');
});

test('既存 District 1 中核をそのまま包含: ゾーン複写が town_district と一致し、寸法が DIMENSIONS と矛盾しない', () => {
  // 中核矩形（x:-25..32, z:-18..20）に主要ゾーンが収まる
  assert.equal(DISTRICT1_CORE.x0, -25);
  assert.equal(DISTRICT1_CORE.x1, 32);
  assert.equal(DISTRICT1_CORE.z0, -18);
  assert.equal(DISTRICT1_CORE.z1, 20);

  // ゾーン一式が既存実装と完全一致（値を変えていないことの証明）
  const sortById = (rows) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(sortById(DISTRICT1_CORE_ZONES), sortById(DISTRICT_ZONES));

  // DIMENSIONS_ja.md の確定寸法
  const fight = byId(DISTRICT1_CORE_ZONES, 'fight_circle');
  assert.equal(spanX(fight), 8.0);
  assert.equal(spanZ(fight), 6.5);
  assert.equal(byId(DISTRICT1_CORE_ZONES, 'north_sidewalk').z1 - byId(DISTRICT1_CORE_ZONES, 'north_sidewalk').z0, 4.7);
  assert.equal(spanZ(byId(DISTRICT1_CORE_ZONES, 'roadway')), 9.0);
  assert.equal(byId(DISTRICT1_CORE_ZONES, 'south_sidewalk').z1 - byId(DISTRICT1_CORE_ZONES, 'south_sidewalk').z0, 3.45);
  const lawn = byId(DISTRICT1_CORE_ZONES, 'park_lawn');
  assert.equal(spanX(lawn), 11.2);
  assert.equal(spanZ(lawn), 8.2);
  assert.equal(lawn.hardness, 'soft');
  assert.equal(byId(DISTRICT1_CORE_ZONES, 'cardboard_pile').hardness, 'soft');

  // 中核ゾーンはすべて DISTRICT1_CORE の包絡の中（車道の西端 x=-32 のみ既存実装どおり外）
  for (const z of DISTRICT1_CORE_ZONES) {
    assert.ok(z.x1 >= DISTRICT1_CORE.x0 && z.x0 <= DISTRICT1_CORE.x1 && z.z0 >= DISTRICT1_CORE.z0 - 0.01 && z.z1 <= DISTRICT1_CORE.z1 + 0.01, `${z.id} が中核包絡と重なる`);
  }
  assert.equal(byId(DISTRICT1_CORE_ZONES, 'roadway').x0, -32); // 既存のまま（包絡 -25 は概略境界）
});

test('既存ランドマーク座標が新マップでも同じ場所にある（事務所・ファイトサークル・市役所・東公園・川）', () => {
  const office = byId(CITY_LANDMARKS, 'tank_office');
  assert.deepEqual([office.x, office.z], [2.2, -9.5]); // office_sunset.mjs OFFICE_CFG
  assert.equal(queryDistrictAt(office.x, office.z)?.id, 'central_arcade');

  const circle = byId(CITY_LANDMARKS, 'fight_circle');
  assert.deepEqual([circle.x, circle.z], [2.2, -2.75]); // ゾーン x:-1.8..6.2, z:-6..0.5 の中心
  assert.equal(queryCitySurfaceAt(circle.x, circle.z)?.id, 'fight_circle');

  const hall = byId(CITY_LANDMARKS, 'city_hall');
  assert.deepEqual([hall.x, hall.z], [3.5, 15.5]);
  const hallBldg = byId(CITY_OBSTACLES, 'city_hall_bldg');
  assert.ok(hall.x >= hallBldg.x0 && hall.x <= hallBldg.x1 && hall.z >= hallBldg.z0 && hall.z <= hallBldg.z1);

  const park = byId(CITY_LANDMARKS, 'east_park');
  assert.deepEqual([park.x, park.z], [19.6, -5.9]); // 東公園の芝の中心
  assert.equal(queryCitySurfaceAt(park.x, park.z)?.surface, 'soft');

  // 川幅6.2m・人道橋幅3.5m（DIMENSIONS）。橋の上は hard、水上は water。
  assert.equal(RIVER.width, 6.2);
  assert.ok(Math.abs((RIVER.x1 - RIVER.x0) - 6.2) < 1e-9);
  assert.equal(queryCitySurfaceAt(38.4, -40)?.surface, 'water');
  assert.equal(isCityWalkable(38.4, -40), false);
  const ped = byId(CITY_BRIDGES, 'd1_ped_bridge');
  assert.equal(ped.width, 3.5);
  assert.equal(queryCitySurfaceAt(38.2, 3.2)?.surface, 'hard');
  assert.equal(queryCitySurfaceAt(38.2, 3.2)?.id, 'd1_ped_bridge');
});

test('道路網: 幹線は車道幅9.0m、新規幹線の歩道は3.5〜4.7m、全路地は2.2m以上', () => {
  for (const r of CITY_ROADS) {
    assert.ok(r.x0 >= -100 && r.x1 <= 100 && r.z0 >= -100 && r.z1 <= 100, `${r.id} が街内`);
    assert.ok(r.width >= 2.2, `${r.id} の幅 ${r.width}m が 2.2m 未満`);
  }
  const arterials = CITY_ROADS.filter((r) => r.kind === 'arterial');
  assert.ok(arterials.length >= 10);
  for (const r of arterials) {
    assert.equal(r.width, 9.0, `${r.id} は車道幅9.0m`);
    for (const [k, v] of Object.entries(r)) {
      if (k.startsWith('sidewalkWidth') && r.id !== 'central_ave') {
        assert.ok(v >= 3.5 && v <= 4.7, `${r.id}.${k}=${v} が 3.5〜4.7m`);
      }
    }
  }
  // 中心大通りは既存 District 1 区間を継承: 北4.7m / 南3.45m（DIMENSIONS 向かい歩道の確定値）
  const centralAve = byId(CITY_ROADS, 'central_ave');
  assert.equal(centralAve.sidewalkWidthNorth, 4.7);
  assert.equal(centralAve.sidewalkWidthSouth, 3.45);
  assert.equal(centralAve.width, 9.0);

  // 既存路地の幅（DIMENSIONS: 裏路地4.6 / 青果と探偵の間4.2 / 西の戻り2.35 / 東の戻り2.65）
  assert.equal(byId(CITY_ROADS, 'd1_back_alley').width, 4.6);
  assert.equal(byId(CITY_ROADS, 'd1_alley_produce_office').width, 4.2);
  assert.equal(byId(CITY_ROADS, 'd1_return_west').width, 2.35);
  assert.equal(byId(CITY_ROADS, 'd1_return_east').width, 2.65);

  // 橋はすべて2人がもみ合える幅以上
  for (const b of CITY_BRIDGES) assert.ok(b.width >= 2.2, `${b.id} の橋幅`);
});

test('ナビゲーショングラフ: 全6地区が道路・橋で連結し、川を渡る道路を除くと孤立する', () => {
  const g = buildCityNavGraph();
  assert.equal(g.allConnected, true);
  assert.equal(g.reachablePairs, 30);
  assert.equal(g.totalPairs, 30);
  assert.deepEqual(g.isolatedDistricts, []);
  assert.equal(g.districts.length, 6);

  // 各ハブは最低1本の道路に乗っている
  for (const d of CITY_DISTRICTS) {
    const hubId = g.hubByDistrict[d.id];
    assert.ok(g.edges.some((e) => e.a === hubId || e.b === hubId), `${d.id} ハブの接続辺`);
  }

  // 川を渡る東西幹線と人道橋をすべて除くと、東岸（河川敷・港）は届かなくなる
  const cut = buildCityNavGraph({
    excludeRoadIds: ['central_ave', 'north_ave', 'south_ave', 'harbor_ave', 'd1_ped_bridge'],
  });
  assert.equal(cut.allConnected, false);
  assert.ok(cut.isolatedDistricts.includes('riverside_park'));
  assert.ok(cut.isolatedDistricts.includes('harbor_warehouse'));
});

test('本筋10試合＋サイド3件: 全スポットが歩行可能エリア上で、進行に沿って街を横断する', () => {
  const mains = STORY_ENCOUNTER_SPOTS.filter((s) => s.kind === 'main');
  const sides = STORY_ENCOUNTER_SPOTS.filter((s) => s.kind === 'side');
  assert.equal(mains.length, 10);
  assert.equal(sides.length, 3);
  assert.deepEqual(mains.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(byId(STORY_ENCOUNTER_SPOTS, 'main_01').enemy, 'ナックル・ボビー');
  assert.equal(byId(STORY_ENCOUNTER_SPOTS, 'main_10').enemy, 'コブラ・クインシー');
  assert.deepEqual(sides.map((s) => s.id).sort(), ['side_cat', 'side_company', 'side_guava']);

  const seen = new Set();
  for (const s of STORY_ENCOUNTER_SPOTS) {
    assert.equal(isInsideCity(s.x, s.z), true, `${s.id} が街内`);
    assert.equal(queryDistrictAt(s.x, s.z)?.id, s.districtId, `${s.id} の地区記載が実測と一致`);
    const surf = queryCitySurfaceAt(s.x, s.z);
    assert.notEqual(surf?.surface, 'water', `${s.id} が水上にない`);
    assert.equal(isCityWalkable(s.x, s.z), true, `${s.id} (${s.x},${s.z}) が通行可能（障害物外）`);
    const key = `${s.x},${s.z}`;
    assert.equal(seen.has(key), false, `${s.id} の座標が重複しない`);
    seen.add(key);
  }

  // ストーリーの地理: 導入・序盤は中心、3〜5戦は歓楽街、7〜8戦は港、9〜10戦はコブラビル
  assert.equal(byId(STORY_ENCOUNTER_SPOTS, 'main_01').districtId, 'central_arcade');
  assert.equal(byId(STORY_ENCOUNTER_SPOTS, 'main_02').districtId, 'central_arcade');
  for (const id of ['main_03', 'main_04', 'main_05']) assert.equal(byId(STORY_ENCOUNTER_SPOTS, id).districtId, 'backstreet_neon');
  for (const id of ['main_07', 'main_08']) assert.equal(byId(STORY_ENCOUNTER_SPOTS, id).districtId, 'harbor_warehouse');
  for (const id of ['main_09', 'main_10']) assert.equal(byId(STORY_ENCOUNTER_SPOTS, id).districtId, 'cobra_tower_district');
});

test('地表面クエリ: hard / soft / water の使い分けと街外 null', () => {
  assert.equal(queryCitySurfaceAt(2.2, -3.5)?.surface, 'hard'); // ファイトサークル
  assert.equal(queryCitySurfaceAt(2.2, 3.2)?.surface, 'hard'); // 車道
  assert.equal(queryCitySurfaceAt(19.6, -5.9)?.surface, 'soft'); // 東公園の芝
  assert.equal(queryCitySurfaceAt(-3.55, -4.9)?.surface, 'soft'); // 段ボール＆パレット
  assert.equal(queryCitySurfaceAt(63, -20)?.surface, 'hard'); // 河川敷公園の園路
  assert.equal(queryCitySurfaceAt(38.4, -40)?.surface, 'water'); // 川
  assert.equal(queryCitySurfaceAt(38.2, 3.2)?.surface, 'hard'); // 人道橋
  assert.equal(queryCitySurfaceAt(150, 0), null);
  assert.equal(queryCitySurfaceAt(0, 150), null);
  assert.equal(queryCitySurfaceAt(NaN, 0), null);
});

test('最寄りランドマークと凍結（純データ）', () => {
  assert.equal(getNearestLandmark(3, -8)?.id, 'tank_office');
  assert.equal(getNearestLandmark(-70, -75)?.id, 'cobra_tower');
  assert.equal(getNearestLandmark(38, 4)?.id, 'd1_ped_bridge');
  assert.ok(getNearestLandmark(3, -8).distance < 3);
  assert.equal(getNearestLandmark(NaN, 0), null);

  assert.equal(Object.isFrozen(CITY_DISTRICTS), true);
  assert.equal(Object.isFrozen(CITY_ROADS), true);
  assert.equal(Object.isFrozen(STORY_ENCOUNTER_SPOTS), true);
});
