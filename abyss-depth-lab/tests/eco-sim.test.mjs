/**
 * 3D 空間ハッシュ＆生態系 AI 4 分類（eco-sim.js）の純粋単体テスト
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialHash, createEcosystemSim } from '../js/eco-sim.js';

test('spatial-hash: 近傍クエリが境界セルを跨いでも対象を漏れなく返す', () => {
  const hash = createSpatialHash(10);
  hash.insert('a', 9.5, 0, 0);
  hash.insert('b', 10.5, 0, 0);
  hash.insert('far', 85, 0, 0);

  const hits = hash.queryRadius(10, 0, 0, 3);
  assert.ok(hits.includes('a'));
  assert.ok(hits.includes('b'));
  assert.ok(!hits.includes('far'));
});

test('eco-sim: 群生魚散開・縄張りクラゲ威嚇＆楽園無害化・捕食者騒音ステルスが正しく動作する', () => {
  const sim = createEcosystemSim({
    fish: [
      { cx: 0, cz: 0, baseY: -20, r: 0.5, ang: 0, spd: 0.1, bobPh: 0, scale: 1 },
    ],
    creatures: [
      // index 0: 修羅エリアの縄張りクラゲ
      { kind: 'territorial', cx: 0, cz: 0, baseY: -30, orbitR: 0, speed: 0, ph: 0, peaceful: false },
      // index 1: マントル楽園の穏やかクラゲ
      { kind: 'territorial', cx: 0, cz: 0, baseY: -220, orbitR: 0, speed: 0, ph: 0, peaceful: true },
      // index 2: 巡回・索敵捕食者
      { kind: 'predator', cx: 0, cz: 0, baseY: -60, orbitR: 0, speed: 0, ph: 0, x: 0, y: -60, z: 0 },
      // index 3: 巨大回遊マンタ
      { kind: 'giant', cx: 0, cz: 0, baseY: -100, orbitR: 10, speed: 0.2 },
    ],
  });

  // 1) 修羅クラゲの縄張り内に接近 → warn (stateFlag = 1)
  const rWarn = sim.step({ dt: 0.05, elapsed: 1.0, playerPos: { x: 2, y: -30, z: 0 }, playerNoise: 0.5 });
  assert.equal(rWarn.creatureBuf[0 * 10 + 8], 1, 'territorial jelly should warn when player enters');

  // 2) マントル楽園のクラゲは至近距離でも穏やか (stateFlag = 0)
  const rPeace = sim.step({ dt: 0.05, elapsed: 1.1, playerPos: { x: 1, y: -220, z: 0 }, playerNoise: 1.0 });
  assert.equal(rPeace.creatureBuf[1 * 10 + 8], 0, 'mantle paradise jelly must stay peaceful');

  // 3) 捕食者: 距離 10m で低騒音(ステルス 0.3 → detectR=4.05m) なら気づかれない
  const rStealth = sim.step({ dt: 0.05, elapsed: 1.2, playerPos: { x: 10, y: -60, z: 0 }, playerNoise: 0.3 });
  assert.equal(rStealth.creatureBuf[2 * 10 + 8], 0, 'predator should not detect quiet player at 10m');

  // 4) 捕食者: 同じ距離 10m でも高騒音(1.2 → detectR=16.2m) なら追跡開始 (stateFlag = 2)
  const rLoud = sim.step({ dt: 0.05, elapsed: 1.3, playerPos: { x: 10, y: -60, z: 0 }, playerNoise: 1.2 });
  assert.equal(rLoud.creatureBuf[2 * 10 + 8], 2, 'predator should chase loud player at 10m');

  // 5) 巨大回遊マンタが軌道上を移動している
  assert.ok(Math.hypot(rLoud.creatureBuf[3 * 10], rLoud.creatureBuf[3 * 10 + 2]) > 5);
});
