import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BUILDING_SPECS,
  FIGHT_CIRCLE_RECT,
  ALLEY_CORRIDORS,
  MIN_ALLEY_CLEAR_WIDTH,
  CITY_ARCH_DRAW_CALL_BUDGET,
  CITY_ARCH_DRAW_CALLS,
  ATLAS_TILES,
  GROUND_CLEARANCE_HEIGHT,
  buildingFootprintAABB,
  validateBuildingClearance,
  getBuildingSpec,
} from '../js/scene/city_architecture.mjs';

const byId = (id) => BUILDING_SPECS.find((b) => b.id === id);

test('4 系統の建物（市役所・青果店ビル・探偵事務所・シャッター店舗）が揃っている', () => {
  assert.equal(BUILDING_SPECS.length, 5);
  for (const id of ['city_hall', 'greengrocer', 'tank_detective_agency', 'shutter_shop', 'south_shop']) {
    assert.ok(byId(id), `${id} が存在する`);
  }
  // 既存フットプリント（town_nav.mjs TOWN_COLLIDERS / DIMENSIONS_ja.md）と一致
  const hall = byId('city_hall');
  assert.deepEqual([hall.x0, hall.x1, hall.z0, hall.z1], [-3.5, 10.5, 11.4, 19.6]);
  const shop = byId('greengrocer');
  assert.deepEqual([shop.x0, shop.x1, shop.z0, shop.z1], [-13.0, -6.2, -13.0, -6.0]);
  const office = byId('tank_detective_agency');
  assert.deepEqual([office.x0, office.x1, office.z0, office.z1], [-2.0, 6.4, -13.0, -6.0]);
  const shutter = byId('shutter_shop');
  assert.deepEqual([shutter.x0, shutter.x1, shutter.z0, shutter.z1], [8.8, 14.0, -12.9, -6.7]);
});

test('戦闘範囲（x -1.8..6.2, z -6.0..0.5）への建物侵入が 0 件', () => {
  const audit = validateBuildingClearance(BUILDING_SPECS);
  assert.equal(audit.ok, true, JSON.stringify(audit.violations));
  assert.equal(audit.fightCircleIntrusions.length, 0);
  // 地上占有矩形で直接確認（張り出し込み）
  for (const spec of BUILDING_SPECS) {
    const a = buildingFootprintAABB(spec, { groundOnly: true });
    const dx = Math.min(a.maxX, FIGHT_CIRCLE_RECT.x1) - Math.max(a.minX, FIGHT_CIRCLE_RECT.x0);
    const dz = Math.min(a.maxZ, FIGHT_CIRCLE_RECT.z1) - Math.max(a.minZ, FIGHT_CIRCLE_RECT.z0);
    assert.ok(!(dx > 0 && dz > 0), `${spec.id} が戦闘範囲に侵入 dx=${dx} dz=${dz}`);
  }
});

test('全路地の最小有効幅が 1.7m 以上（建物の張り出しを含めて実測）', () => {
  const audit = validateBuildingClearance(BUILDING_SPECS);
  assert.equal(Object.keys(audit.alleyClearWidths).length, ALLEY_CORRIDORS.length);
  for (const alley of ALLEY_CORRIDORS) {
    const w = audit.alleyClearWidths[alley.id];
    assert.ok(w, `${alley.id} の検証結果がある`);
    assert.ok(w.narrowestFree >= MIN_ALLEY_CLEAR_WIDTH, `${alley.id} narrowestFree=${w.narrowestFree}`);
    assert.equal(w.ok, true);
  }
  // 青果と探偵の間は 4.2m のまま空いている
  assert.equal(audit.alleyClearWidths['gap-produce'].narrowestFree, 4.2);
});

test('validateBuildingClearance は合成データの侵入・路地の狭小・建物の重なりを検出する', () => {
  const intruder = validateBuildingClearance([
    { id: 'x', x0: 0, x1: 4, z0: -4, z1: 0, baseY: 0.16, height: 5, floors: 2, windows: [] },
  ]);
  assert.equal(intruder.ok, false);
  assert.equal(intruder.fightCircleIntrusions.length, 1);
  assert.ok(intruder.violations.some((v) => v.reason === 'inside-fight-circle'));

  const blocker = validateBuildingClearance([
    { id: 'y', x0: -9.0, x1: -3.4, z0: -10, z1: -7, baseY: 0.16, height: 4, floors: 1, windows: [] },
  ]);
  assert.ok(blocker.alleyClearWidths['gap-produce'].narrowestFree < MIN_ALLEY_CLEAR_WIDTH);

  const overlap = validateBuildingClearance([
    { id: 'a', x0: -20, x1: -14, z0: 30, z1: 34, baseY: 0.16, height: 4, floors: 1, windows: [] },
    { id: 'b', x0: -18, x1: -12, z0: 32, z1: 36, baseY: 0.16, height: 4, floors: 1, windows: [] },
  ]);
  assert.equal(overlap.overlaps.length, 1);
});

test('建物どうしが重ならず、全座標が有限で高さ・階数が正しい', () => {
  const audit = validateBuildingClearance(BUILDING_SPECS);
  assert.equal(audit.overlaps.length, 0);
  for (const spec of BUILDING_SPECS) {
    for (const k of ['x0', 'x1', 'z0', 'z1', 'baseY', 'height']) {
      assert.ok(Number.isFinite(spec[k]), `${spec.id}.${k} が有限`);
    }
    assert.ok(spec.x1 > spec.x0 && spec.z1 > spec.z0, `${spec.id} のフットプリントが正`);
    assert.ok(spec.height > 0, `${spec.id} の高さが正`);
    assert.ok(spec.floors >= 2, `${spec.id} は 2 階建て以上（商店街）`);
  }
});

test('市役所: フルーテッド柱 ×6・ペディメント・正面大階段・時計塔・CITY HALL プレート・アーチ窓', () => {
  const hall = byId('city_hall');
  assert.equal(hall.parts.columns.count, 6);
  assert.ok(hall.parts.columns.height > 5);
  assert.ok(hall.parts.pediment.width > 0 && hall.parts.pediment.height > 0);
  assert.ok(hall.parts.steps.count >= 3);
  assert.ok(hall.parts.clockTower.height >= 2.5);
  assert.equal(hall.parts.plate.text, 'CITY HALL');
  assert.ok(hall.parts.archWindows.count >= 4);
  // 柱＋エンタブラチュア＋ペディメントが建物高さの内側に収まる
  const top = hall.baseY + hall.parts.podium.height + hall.parts.columns.height
    + hall.parts.entablature.height + hall.parts.pediment.height;
  assert.ok(top <= hall.baseY + hall.height + 0.35, `柱頭構成 top=${top.toFixed(2)}`);
  // 正面階段は南歩道（z 7.7..11.15）へ出るが、車道 z=7.7 には届かない
  const fp = buildingFootprintAABB(hall, { groundOnly: true });
  assert.ok(fp.minZ > 7.7, `市役所の階段先端 z=${fp.minZ.toFixed(2)} は車道に届かない`);
});

test('青果店ビル: 2〜3 階建て・コーニス・ストライプ日除け・給水塔・非常階段', () => {
  const shop = byId('greengrocer');
  assert.ok(shop.floors >= 2 && shop.floors <= 3);
  assert.ok(shop.parts.cornice.height > 0.2);
  assert.ok(shop.parts.awnings.length >= 2);
  assert.ok(shop.parts.awnings.every((a) => a.tile === 'awning_stripe'));
  assert.ok(shop.parts.waterTower.radius > 0.8);
  assert.equal(shop.parts.fireEscape.platforms, 2);
  // 給水塔は屋上フットプリント内
  const cx = (shop.x0 + shop.x1) / 2;
  const wx = cx + shop.parts.waterTower.cx;
  assert.ok(wx - shop.parts.waterTower.radius > shop.x0 && wx + shop.parts.waterTower.radius < shop.x1);
  // 非常階段は探偵事務所との路地側（東面）で 1m 以内
  assert.equal(shop.parts.fireEscape.side, 'east');
});

test('探偵事務所: 2 階建てブラウンストーン・ブラインド窓・金縁看板', () => {
  const office = byId('tank_detective_agency');
  assert.equal(office.floors, 2);
  assert.equal(office.style, 'brownstone');
  assert.equal(office.parts.blinds.tile, 'window_blind');
  assert.equal(office.parts.sign.text, 'TANK DETECTIVE AGENCY');
  assert.ok(office.parts.sign.width <= office.x1 - office.x0);
  assert.ok(office.windows.some((w) => w.lit === true));
});

test('シャッター店舗: 手すり 0.9m・2 階テラス落ち口 3.2m・外階段が戦闘範囲の外', () => {
  const shutter = byId('shutter_shop');
  const t = shutter.parts.terrace;
  assert.equal(t.railing, 0.9);
  assert.equal(t.drop, 3.2);
  assert.ok(Math.abs(t.deckY - 3.36) < 1e-9);
  // テラスは建物正面の外（z <= -6.0）にあり、戦闘範囲 z0=-6.0 に接するだけ
  assert.ok(t.z1 <= FIGHT_CIRCLE_RECT.z0 + 1e-9, `terrace z1=${t.z1}`);
  assert.ok(shutter.parts.shutter.width > 4 && shutter.parts.shutter.height > 2.5);
  const st = shutter.parts.terraceStairs;
  assert.ok(st.steps * st.rise >= t.drop - 0.2, '外階段は落ち口 3.2m に届く');
});

test('窓はすべてファサード内（屋根より上・建物幅の外に出ない）', () => {
  for (const spec of BUILDING_SPECS) {
    const halfW = (spec.x1 - spec.x0) / 2;
    for (const win of spec.windows) {
      assert.ok(Math.abs(win.cx) + win.w / 2 <= halfW + 1e-6, `${spec.id} の窓が横にはみ出す`);
      assert.ok(win.cy + win.h / 2 <= spec.height + 1e-6, `${spec.id} の窓が屋根より上`);
      assert.ok(win.cy - win.h / 2 > 0.3, `${spec.id} の窓が地面に埋まる`);
    }
  }
});

test('アトラスは 1024px の 1 枚に全タイルが収まり、参照タイルが実在する', () => {
  const names = Object.keys(ATLAS_TILES);
  assert.ok(names.length >= 18);
  for (const [name, t] of Object.entries(ATLAS_TILES)) {
    const [x, y, w, h] = t.px;
    assert.ok(x >= 0 && y >= 0 && x + w <= 1024 && y + h <= 1024, `${name} がアトラス外`);
    assert.ok(t.u0 >= 0 && t.u1 <= 1 && t.v0 >= 0 && t.v1 <= 1, `${name} の UV が 0..1 の外`);
    assert.ok(t.u1 > t.u0 && t.v1 > t.v0, `${name} の UV が空`);
  }
  // 使用タイル名（壁・窓・日除け・看板・金属・木）がすべて存在する
  for (const spec of BUILDING_SPECS) {
    assert.ok(ATLAS_TILES[spec.wallTile], `${spec.wallTile} がアトラスにある`);
    assert.ok(ATLAS_TILES[spec.trimTile], `${spec.trimTile} がアトラスにある`);
    for (const aw of spec.parts.awnings ?? []) assert.ok(ATLAS_TILES[aw.tile], `${aw.tile} がアトラスにある`);
    if (spec.parts.shutter) assert.ok(ATLAS_TILES[spec.parts.shutter.tile]);
    if (spec.parts.columns) assert.ok(ATLAS_TILES[spec.parts.columns.tile]);
    if (spec.parts.blinds) assert.ok(ATLAS_TILES[spec.parts.blinds.tile]);
  }
  for (const n of ['window_plain', 'window_blind', 'sign_cityhall', 'sign_agency', 'clock_face', 'glass_shop', 'wood_plank', 'metal_rib', 'roof_slate']) {
    assert.ok(ATLAS_TILES[n], `${n} がアトラスにある`);
  }
});

test('ドローコールは総予算 <= 26 に収まる（実測 5）', () => {
  assert.equal(CITY_ARCH_DRAW_CALL_BUDGET, 26);
  assert.ok(CITY_ARCH_DRAW_CALLS <= CITY_ARCH_DRAW_CALL_BUDGET, `drawCalls=${CITY_ARCH_DRAW_CALLS}`);
  assert.ok(CITY_ARCH_DRAW_CALLS >= 4, '壁・窓・看板・金属・木部を描く分のコール数はある');
});

test('地上判定の基準高さは 2.2m（これ以上の張り出しは戦闘判定に含めない）', () => {
  assert.equal(GROUND_CLEARANCE_HEIGHT, 2.2);
  const hall = byId('city_hall');
  const full = buildingFootprintAABB(hall);
  const ground = buildingFootprintAABB(hall, { groundOnly: true });
  assert.ok(ground.minZ < full.minZ, '基壇・階段で地上占有が手前へ広がる');
});

test('getBuildingSpec は id で引き、未知 id は null', () => {
  assert.equal(getBuildingSpec('city_hall').id, 'city_hall');
  assert.equal(getBuildingSpec('nope'), null);
});
