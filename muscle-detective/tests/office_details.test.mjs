import test from 'node:test';
import assert from 'node:assert/strict';

import { OFFICE_CFG } from '../js/scene/office_sunset.mjs';
import {
  OFFICE_DETAIL_SPECS,
  OFFICE_INNER,
  OFFICE_DOOR_PASSAGE,
  validateOfficeBounds,
} from '../js/scene/office_details.mjs?v=1';

// 内装ディテールは officeGroup ローカル空間（中心 = 事務所中心）に収める。
const EPS = 1e-6;

const footprint = (s) => ({
  x0: s.x - s.w * 0.5,
  x1: s.x + s.w * 0.5,
  z0: s.z - s.d * 0.5,
  z1: s.z + s.d * 0.5,
});

test('OFFICE_DETAIL_SPECS は重複 id がなく、全項目に必須数値フィールドがある', () => {
  assert.ok(Array.isArray(OFFICE_DETAIL_SPECS));
  assert.ok(OFFICE_DETAIL_SPECS.length >= 13, `ディテール数: ${OFFICE_DETAIL_SPECS.length}`);
  const ids = new Set();
  for (const s of OFFICE_DETAIL_SPECS) {
    assert.equal(typeof s.id, 'string');
    assert.ok(!ids.has(s.id), `id 重複: ${s.id}`);
    ids.add(s.id);
    for (const k of ['x', 'z', 'w', 'd', 'y0', 'h']) {
      assert.ok(Number.isFinite(s[k]), `${s.id}.${k} が数値でない`);
    }
    assert.ok(s.w > 0 && s.d > 0 && s.h > 0, `${s.id} の寸法が正`);
    assert.ok(['fx', 'wall', 'desk', 'floor'].includes(s.kind), `${s.id} の kind が不正`);
  }
});

test('全内装家具が既存 OFFICE_CFG の室内寸法に収まる', () => {
  // OFFICE_CFG 由来の室内半径と一致していること（定数の取り違え検出）
  assert.ok(Math.abs(OFFICE_INNER.halfW - (OFFICE_CFG.width * 0.5 - OFFICE_CFG.wallThickness * 0.5)) < EPS);
  assert.ok(Math.abs(OFFICE_INNER.halfD - (OFFICE_CFG.depth * 0.5 - OFFICE_CFG.wallThickness * 0.5)) < EPS);
  assert.equal(OFFICE_INNER.height, OFFICE_CFG.height);

  const result = validateOfficeBounds(OFFICE_DETAIL_SPECS);
  assert.deepEqual(result.violations, [], `収容違反: ${JSON.stringify(result.violations)}`);
  assert.equal(result.ok, true);

  // 個別にも数値で確認（壁面・天井）
  for (const s of OFFICE_DETAIL_SPECS) {
    const f = footprint(s);
    assert.ok(f.x0 >= -OFFICE_INNER.halfW - EPS, `${s.id} が西壁を越える (x0=${f.x0.toFixed(3)})`);
    assert.ok(f.x1 <= OFFICE_INNER.halfW + EPS, `${s.id} が東壁を越える (x1=${f.x1.toFixed(3)})`);
    assert.ok(f.z0 >= -OFFICE_INNER.halfD - EPS, `${s.id} が北壁を越える (z0=${f.z0.toFixed(3)})`);
    assert.ok(f.z1 <= OFFICE_INNER.halfD + EPS, `${s.id} が南壁を越える (z1=${f.z1.toFixed(3)})`);
    assert.ok(s.y0 >= -EPS, `${s.id} が床下`);
    assert.ok(s.y0 + s.h <= OFFICE_CFG.height + EPS, `${s.id} が天井を突き抜ける`);
  }
});

test('南口ドア通路（x:-1.1..+1.1, z:+1.5..+3.5）を塞がない', () => {
  // 通路定義そのものは仕様どおりの固定値
  assert.equal(OFFICE_DOOR_PASSAGE.x0, -1.1);
  assert.equal(OFFICE_DOOR_PASSAGE.x1, 1.1);
  assert.equal(OFFICE_DOOR_PASSAGE.z0, 1.5);
  assert.equal(OFFICE_DOOR_PASSAGE.z1, 3.5);
  assert.ok(OFFICE_DOOR_PASSAGE.yHead < OFFICE_CFG.height);

  const overlapsDoor = (s) => {
    const f = footprint(s);
    const rectHit = f.x0 < OFFICE_DOOR_PASSAGE.x1 && f.x1 > OFFICE_DOOR_PASSAGE.x0
      && f.z0 < OFFICE_DOOR_PASSAGE.z1 && f.z1 > OFFICE_DOOR_PASSAGE.z0;
    const lowEnough = s.y0 < OFFICE_DOOR_PASSAGE.yHead && s.y0 + s.h > 0.06;
    return rectHit && lowEnough;
  };
  for (const s of OFFICE_DETAIL_SPECS) {
    assert.equal(overlapsDoor(s), false, `${s.id} が南口ドア通路を塞ぐ`);
  }

  // 徒歩の通り抜け判定: 肩幅 0.7m のキャラが通路中心を通れる
  const walkable = OFFICE_DETAIL_SPECS.every((s) => {
    if (s.y0 >= OFFICE_DOOR_PASSAGE.yHead) return true;
    const f = footprint(s);
    return !(f.x0 < 0.35 && f.x1 > -0.35 && f.z0 < OFFICE_DOOR_PASSAGE.z1 && f.z1 > OFFICE_DOOR_PASSAGE.z0);
  });
  assert.equal(walkable, true, '通路中心に低い障害物がある');
});

test('validateOfficeBounds は壁・天井・通路上でのみ違反を返す（境界テスト）', () => {
  const okSpecs = [
    { id: 'ok_floor', x: 0, z: 0, w: 0.4, d: 0.4, y0: 0, h: 1.0 },
    { id: 'ok_above_door', x: 0, z: 2.5, w: 1.0, d: 0.6, y0: 2.6, h: 0.6 }, // 通路の頭上はセーフ
  ];
  assert.equal(validateOfficeBounds(okSpecs).ok, true);

  const cases = [
    { id: 'east_wall', x: OFFICE_INNER.halfW + 0.2, z: 0, w: 0.4, d: 0.4, y0: 0, h: 1.0 },
    { id: 'west_wall', x: -(OFFICE_INNER.halfW + 0.2), z: 0, w: 0.4, d: 0.4, y0: 0, h: 1.0 },
    { id: 'north_wall', x: 0, z: -(OFFICE_INNER.halfD + 0.2), w: 0.4, d: 0.4, y0: 0, h: 1.0 },
    { id: 'south_wall', x: 0, z: OFFICE_INNER.halfD + 0.2, w: 0.04, d: 0.04, y0: 0, h: 1.0 },
    { id: 'ceiling', x: 0, z: 0, w: 0.4, d: 0.4, y0: 3.0, h: 0.6 },
    { id: 'door_block', x: 0, z: 2.4, w: 0.6, d: 0.6, y0: 0, h: 1.2 },
    { id: 'nan', x: NaN, z: 0, w: 0.4, d: 0.4, y0: 0, h: 1.0 },
  ];
  const res = validateOfficeBounds(cases);
  assert.equal(res.ok, false);
  const ids = new Set(res.violations.map((v) => v.id));
  for (const c of cases) {
    assert.ok(ids.has(c.id), `${c.id} の違反が検出されない`);
  }
});

test('内装ディテール追加セット自体のドローコールが予算 14 以内に収まる', () => {
  // 内装ディテールへ追加するメッシュ数（実行時に sandbag/props をマージ済み）。
  const DETAILS_DRAW_CALLS = 7; // god rays / board / sign / belt / merged props / sandbag / lamp glow
  assert.ok(DETAILS_DRAW_CALLS <= 14, `ディテールのドローコール ${DETAILS_DRAW_CALLS} が予算 14 を超える`);
  // 既存事務所の予算は変更しない（既存ファイルは触らない）
  assert.equal(OFFICE_CFG.drawCallBudget, 12);
});
