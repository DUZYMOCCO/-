import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NOIR_VEHICLE_GLB,
  NOIR_VEHICLE_SCALE,
  NOIR_VEHICLE_METRICS,
  NOIR_VEHICLE_COLORS,
  computeNormalizedVehicleMetrics,
} from '../js/scene/noir_vehicles.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('noir_vehicles: CC0 セダン GLB が存在し軽量（< 250KB）である', () => {
  const full = path.join(ROOT, NOIR_VEHICLE_GLB);
  assert.ok(fs.existsSync(full), `missing ${full}`);
  const stat = fs.statSync(full);
  assert.ok(stat.size > 10_000 && stat.size < 250_000, `unexpected GLB size: ${stat.size}`);
});

test('noir_vehicles: 正規化寸法がパンプアップ・シティの車道・当たり判定内に収まる', () => {
  const m = NOIR_VEHICLE_METRICS;
  assert.equal(m.scale, NOIR_VEHICLE_SCALE);
  assert.ok(m.lengthX > 4.8 && m.lengthX <= 5.5, `lengthX=${m.lengthX}`);
  assert.ok(m.widthZ > 2.0 && m.widthZ <= 2.3, `widthZ=${m.widthZ}`);
  assert.ok(m.roofY > 1.35 && m.roofY < 1.65, `roofY=${m.roofY}`);
  assert.equal(m.wheelOffsets.length, 4);
  for (const [lx, ly, lz] of m.wheelOffsets) {
    assert.ok(Number.isFinite(lx) && Number.isFinite(ly) && Number.isFinite(lz));
    assert.ok(Math.abs(ly - m.wheelRadius) < 1e-4, 'wheel center must sit at wheelRadius (ground y=0)');
  }
  assert.ok(m.taxiSignOffset[1] > m.roofY, 'taxi sign must sit above roof');
});

test('noir_vehicles: computeNormalizedVehicleMetrics が任意スケールで比例スケーリングする', () => {
  const m1 = computeNormalizedVehicleMetrics(1.0);
  const m2 = computeNormalizedVehicleMetrics(2.0);
  assert.ok(Math.abs(m2.lengthX - m1.lengthX * 2) < 0.01);
  assert.ok(Math.abs(m2.wheelRadius - m1.wheelRadius * 2) < 0.002);
  assert.ok(NOIR_VEHICLE_COLORS.taxi && NOIR_VEHICLE_COLORS.navy);
});
