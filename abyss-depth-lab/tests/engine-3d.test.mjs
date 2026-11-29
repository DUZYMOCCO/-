/**
 * フローティング・オリジン＆チャンクストリーミング基盤の純粋単体テスト
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFloatingOrigin, shiftObjectPosition } from '../js/engine-3d.js';
import { createChunkStreamer } from '../js/chunk-stream.js';

test('floating-origin: 40,000マイル級(64,373,760m)の潜航でもローカル座標を原点付近に維持し精度を失わない', () => {
  const fo = createFloatingOrigin({ threshold: 64 });
  const localPos = { x: 12.5, y: -10.25, z: -4.75 };

  // 40,000マイル ≒ 64,373,760m を 1,000m 刻みで一気に降下シミュレーション
  const targetDepth = -64_373_760;
  const snapped = fo.snapToWorld({ x: 12.5, y: targetDepth - 0.125, z: -4.75 });
  localPos.x = snapped.localPos.x;
  localPos.y = snapped.localPos.y;
  localPos.z = snapped.localPos.z;

  assert.ok(Math.abs(localPos.y) < 64, `localPos.y should stay within ±64: ${localPos.y}`);
  const restored = fo.toWorld(localPos);
  assert.ok(Math.abs(restored.y - (targetDepth - 0.125)) < 1e-6, 'world Y roundtrip must remain sub-millimeter accurate');

  // 閾値を超える移動で自動リセンターが発火する
  localPos.y -= 130;
  const res = fo.recenterIfNeeded(localPos);
  assert.equal(res.shifted, true);
  assert.ok(Math.abs(localPos.y) < 64);

  const dummyObj = { position: { x: 0, y: 0, z: 0 } };
  shiftObjectPosition(dummyObj, res.delta);
  assert.equal(dummyObj.position.y, -res.delta.y);
});

test('chunk-stream: 移動・ワープに応じて必要チャンクのみ生成し範囲外を厳格 dispose する', () => {
  const alive = new Set();
  const disposedLog = [];
  const streamer = createChunkStreamer({
    chunkSize: 52,
    activeRadius: 1,
    minChunk: 0,
    maxChunk: 5,
    buildChunk: (idx) => {
      alive.add(idx);
      return { idx };
    },
    disposeChunk: (chunk, idx) => {
      alive.delete(idx);
      disposedLog.push(idx);
    },
  });

  // 表層 (y = -10 → chunk 0): 0, 1 が生成される
  const r0 = streamer.update(-10);
  assert.equal(r0.changed, true);
  assert.deepEqual([...alive].sort((a, b) => a - b), [0, 1]);

  // 同じチャンク内では再生成しない
  const rSame = streamer.update(-25);
  assert.equal(rSame.changed, false);

  // マントル付近へワープ (y = -220 → chunk 4): 0, 1 が dispose され 3, 4, 5 が生成される
  const rWarp = streamer.update(-220);
  assert.equal(rWarp.changed, true);
  assert.deepEqual([...alive].sort((a, b) => a - b), [3, 4, 5]);
  assert.deepEqual(disposedLog.sort((a, b) => a - b), [0, 1]);

  // 終了時に全破棄される
  streamer.disposeAll();
  assert.equal(alive.size, 0);
  assert.equal(streamer.getStats().disposedTotal, streamer.getStats().createdTotal);
});
