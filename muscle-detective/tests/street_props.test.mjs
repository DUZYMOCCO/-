import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROP_PLACEMENTS,
  FIGHT_CIRCLE_RECT,
  ALLEY_CORRIDORS,
  MIN_ALLEY_CLEAR_WIDTH,
  STREET_PROP_DRAW_CALL_BUDGET,
  STREET_PROP_DRAW_CALLS,
  auditPropClearance,
  propFootprintAABB,
} from '../js/scene/street_props.mjs';

test('戦闘範囲（店先ファイトサークル）へのプロップス侵入が 0 件', () => {
  const audit = auditPropClearance(PROP_PLACEMENTS);
  assert.equal(audit.ok, true, JSON.stringify(audit.violations));
  assert.equal(audit.fightCircleIntrusions.length, 0);
  // フットプリント単位でも直接確認（中心だけでなく矩形の重なりを見る）
  for (const p of PROP_PLACEMENTS) {
    const a = propFootprintAABB(p);
    const dx = Math.min(a.maxX, FIGHT_CIRCLE_RECT.x1) - Math.max(a.minX, FIGHT_CIRCLE_RECT.x0);
    const dz = Math.min(a.maxZ, FIGHT_CIRCLE_RECT.z1) - Math.max(a.minZ, FIGHT_CIRCLE_RECT.z0);
    assert.ok(!(dx > 0 && dz > 0), `${p.id} が戦闘範囲に侵入 dx=${dx} dz=${dz}`);
  }
});

test('全路地の最小有効幅が 1.7m 以上（西/東の戻りは空けてある）', () => {
  const audit = auditPropClearance(PROP_PLACEMENTS);
  assert.equal(Object.keys(audit.alleyClearWidths).length, ALLEY_CORRIDORS.length);
  for (const alley of ALLEY_CORRIDORS) {
    const w = audit.alleyClearWidths[alley.id];
    assert.ok(w, `路地 ${alley.id} の検証結果がある`);
    assert.ok(w.narrowestFree >= MIN_ALLEY_CLEAR_WIDTH, `${alley.id} narrowestFree=${w.narrowestFree}`);
    assert.equal(w.ok, true);
  }
  // 西の戻り・東の戻りにはプロップスを置いていない（全幅のまま）
  assert.equal(audit.alleyClearWidths['return-west'].narrowestFree, audit.alleyClearWidths['return-west'].total);
  assert.equal(audit.alleyClearWidths['return-east'].narrowestFree, audit.alleyClearWidths['return-east'].total);
});

test('全プロップスの座標が有限でフットプリントが正の大きさを持つ', () => {
  assert.ok(PROP_PLACEMENTS.length >= 30);
  for (const p of PROP_PLACEMENTS) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), `${p.id} x/z finite`);
    assert.ok(Number.isFinite(p.y), `${p.id} y finite`);
    assert.ok(Number.isFinite(p.rotY), `${p.id} rotY finite`);
    assert.ok(p.w > 0 && p.d > 0, `${p.id} w/d positive`);
  }
});

test('自動販売機は東の戻り入口を塞がない位置（中心 x >= 12.6）', () => {
  const vending = PROP_PLACEMENTS.filter((p) => p.kind === 'vending_machine');
  assert.ok(vending.length >= 1);
  for (const p of vending) assert.ok(p.x >= 12.6, `${p.id} x=${p.x}`);
  const audit = auditPropClearance(vending.map((p) => ({ ...p, x: 11.6 })));
  assert.equal(audit.ok, false);
  assert.ok(audit.violations.some((v) => v.reason === 'vending-x<12.6'));
});

test('ドローコール予算 <= 22 を満たす', () => {
  assert.equal(STREET_PROP_DRAW_CALL_BUDGET, 22);
  assert.ok(STREET_PROP_DRAW_CALLS <= STREET_PROP_DRAW_CALL_BUDGET, `drawCalls=${STREET_PROP_DRAW_CALLS}`);
  assert.ok(STREET_PROP_DRAW_CALLS >= 15, '車両・街灯・小物群を描く分のコール数はある');
});

test('必須プロップス群が揃っている（車両2色・街灯・消火栓・郵便ポスト・ベンチ・裏路地小物・電柱）', () => {
  const kinds = new Set(PROP_PLACEMENTS.map((p) => p.kind));
  for (const k of ['car', 'street_lamp', 'fire_hydrant', 'mailbox', 'vending_machine', 'park_bench', 'planter', 'trash_bag', 'crate', 'utility_pole']) {
    assert.ok(kinds.has(k), `kind=${k} が存在する`);
  }
  const cars = PROP_PLACEMENTS.filter((p) => p.kind === 'car');
  assert.equal(cars.length, 2);
  assert.deepEqual(new Set(cars.map((p) => p.variant)), new Set(['taxi', 'navy']));
  // タクシーは西の空き地（西の戻りの西側）、ネイビーは車道脇
  const taxi = cars.find((p) => p.variant === 'taxi');
  assert.ok(taxi.x < -15.35, `taxi x=${taxi.x} は西の戻りコリドーの外`);
  const navy = cars.find((p) => p.variant === 'navy');
  assert.ok(navy.z > FIGHT_CIRCLE_RECT.z1 && navy.z < 7.7, `navy z=${navy.z} は車道内`);
  const lamps = PROP_PLACEMENTS.filter((p) => p.kind === 'street_lamp');
  assert.ok(lamps.length >= 8, `street_lamp=${lamps.length}`);
  // 裏路地小物は裏壁（z=-13）沿いに置く
  const backProps = PROP_PLACEMENTS.filter((p) => ['trash_bag', 'crate'].includes(p.kind) && p.z < -13.0);
  assert.ok(backProps.length >= 4, `back alley props=${backProps.length}`);
});

test('auditPropClearance は合成データの侵入・幅狭小を検出する', () => {
  const intruder = auditPropClearance([
    { id: 'synthetic', kind: 'crate', x: 2.2, z: -3.0, y: 0.16, rotY: 0, w: 1, d: 1 },
  ]);
  assert.equal(intruder.ok, false);
  assert.equal(intruder.fightCircleIntrusions.length, 1);

  const blocker = auditPropClearance([
    { id: 'synthetic', kind: 'crate', x: -14.17, z: -9.0, y: 0.16, rotY: 0, w: 1.2, d: 1 },
  ]);
  assert.equal(blocker.ok, false);
  assert.ok(blocker.alleyClearWidths['return-west'].narrowestFree < MIN_ALLEY_CLEAR_WIDTH);
});
