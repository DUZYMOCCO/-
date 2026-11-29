/**
 * ABYSS DIVE — 縦深海チャンクストリーミング＆厳格 dispose() マネージャー（純粋ロジック）
 *
 * 深度（Y 軸）を一定幅のチャンクへ分割し、自艇の周囲 `±activeRadius` チャンクだけを
 * メモリ＆シーン上に保持する。範囲外へ出たチャンクは即座に `disposeChunk()` を呼んで
 * GPU メモリ（Geometry / Material）を確実に解放する。
 */

/**
 * Three.js Object3D ツリー配下の Geometry / Material を厳格に破棄する共通ユーティリティ。
 */
export function disposeObjectTree(root) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

/**
 * 縦方向チャンクストリーマーを生成する。
 * @param {object} opts {
 *   chunkSize?: number,
 *   activeRadius?: number,
 *   minChunk?: number,
 *   maxChunk?: number,
 *   buildChunk: (chunkIdx: number) => any,
 *   disposeChunk?: (chunk: any, chunkIdx: number) => void,
 * }
 */
export function createChunkStreamer(opts) {
  const chunkSize = Number.isFinite(opts.chunkSize) && opts.chunkSize > 0 ? opts.chunkSize : 52;
  const activeRadius = Number.isFinite(opts.activeRadius) && opts.activeRadius >= 0 ? Math.floor(opts.activeRadius) : 1;
  const minChunk = Number.isFinite(opts.minChunk) ? opts.minChunk : 0;
  const maxChunk = Number.isFinite(opts.maxChunk) ? opts.maxChunk : Infinity;
  const buildChunk = opts.buildChunk;
  const disposeChunk = opts.disposeChunk || (() => {});

  const active = new Map(); // chunkIdx -> chunkData
  let currentChunk = null;
  let createdTotal = 0;
  let disposedTotal = 0;

  function chunkIndexAtDepthY(worldY3d) {
    // 3D ワールドでは下方向が負（0 = 海面, -260 = 深部）なので -worldY3d / chunkSize
    const raw = Math.floor(-worldY3d / chunkSize);
    return Math.max(minChunk, Math.min(maxChunk, raw));
  }

  /**
   * 現在の絶対 3D 深度 Y（負値）に応じてアクティブチャンクを更新する。
   * @returns {{ changed: boolean, created: number[], disposed: number[], currentChunk: number }}
   */
  function update(worldY3d) {
    const idx = chunkIndexAtDepthY(worldY3d);
    if (idx === currentChunk && active.size > 0) {
      return { changed: false, created: [], disposed: [], currentChunk: idx };
    }
    currentChunk = idx;
    const minKeep = Math.max(minChunk, idx - activeRadius);
    const maxKeep = Math.min(maxChunk, idx + activeRadius);

    const disposed = [];
    for (const [k, chunk] of active.entries()) {
      if (k < minKeep || k > maxKeep) {
        disposeChunk(chunk, k);
        active.delete(k);
        disposed.push(k);
        disposedTotal++;
      }
    }

    const created = [];
    for (let k = minKeep; k <= maxKeep; k++) {
      if (!active.has(k)) {
        const chunk = buildChunk(k);
        active.set(k, chunk);
        created.push(k);
        createdTotal++;
      }
    }

    return {
      changed: created.length > 0 || disposed.length > 0,
      created,
      disposed,
      currentChunk: idx,
    };
  }

  /** 全アクティブチャンクを破棄してリセットする（シーン終了・ステージ切替時）。 */
  function disposeAll() {
    for (const [k, chunk] of active.entries()) {
      disposeChunk(chunk, k);
      disposedTotal++;
    }
    active.clear();
    currentChunk = null;
  }

  function getActiveChunks() {
    return active;
  }

  function getStats() {
    return {
      chunkSize,
      activeRadius,
      activeCount: active.size,
      createdTotal,
      disposedTotal,
      currentChunk,
    };
  }

  return {
    chunkIndexAtDepthY,
    update,
    disposeAll,
    getActiveChunks,
    getStats,
  };
}
