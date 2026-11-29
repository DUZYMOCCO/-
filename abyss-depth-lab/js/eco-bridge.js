/**
 * ABYSS DIVE — 生態系 AI Web Worker ブリッジ（自動フォールバック内蔵）
 *
 * - 利用可能な環境では Module Worker（eco-worker.js）を起動して別スレッドで実行する。
 * - Worker 非対応環境・初期化エラー時は同一純粋ロジック（eco-sim.js）へ自動フォールバックする。
 * - メインスレッド側からは `requestStep(input)` と `getLatestFrame()` を呼ぶだけのノンブロッキング設計。
 */

import { createEcosystemSim } from './eco-sim.js?v=1';

export function createEcoBridge(spec) {
  let worker = null;
  let workerReady = false;
  let inFlight = false;
  let usingWorker = false;
  let latestFrame = null;
  let pendingEvents = [];
  let destroyed = false;

  // フォールバック用ローカルシム（Worker 起動失敗時や初回フレームの即応に使用）
  const fallbackSim = createEcosystemSim(spec);

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./eco-worker.js?v=1', import.meta.url), { type: 'module' });
      worker.onmessage = (ev) => {
        if (destroyed) return;
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'ready') {
          workerReady = true;
          usingWorker = true;
        } else if (msg.type === 'frame') {
          inFlight = false;
          latestFrame = msg;
          if (msg.events && msg.events.length > 0) {
            for (let i = 0; i < msg.events.length; i++) pendingEvents.push(msg.events[i]);
          }
        }
      };
      worker.onerror = () => {
        usingWorker = false;
        workerReady = false;
        inFlight = false;
        if (worker) {
          try { worker.terminate(); } catch (_) {}
          worker = null;
        }
      };
      worker.postMessage({
        type: 'init',
        fish: spec.fish || [],
        creatures: spec.creatures || [],
      });
    } catch (_) {
      worker = null;
      usingWorker = false;
    }
  }

  function setCreatureAlive(idx, alive) {
    fallbackSim.setCreatureAlive(idx, alive);
    if (worker) {
      worker.postMessage({ type: 'setAlive', idx, alive });
    }
  }

  /**
   * 最新フレームの生態系状態を返す。
   * Worker 稼働中は非同期に次フレームをリクエストし、直近の計算結果をゼロ待ちで返す。
   */
  function update(input) {
    if (destroyed) return null;
    if (worker && workerReady) {
      if (!inFlight) {
        inFlight = true;
        worker.postMessage({ type: 'step', input });
      }
      if (latestFrame) {
        const events = pendingEvents.length > 0 ? pendingEvents.splice(0) : [];
        return {
          fishBuf: latestFrame.fishBuf,
          creatureBuf: latestFrame.creatureBuf,
          events,
          nearFishCount: latestFrame.nearFishCount || 0,
          mode: 'worker',
        };
      }
    }
    const res = fallbackSim.step(input);
    return {
      fishBuf: res.fishBuf,
      creatureBuf: res.creatureBuf,
      events: res.events,
      nearFishCount: res.nearFishCount,
      mode: 'sync',
    };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (worker) {
      try { worker.terminate(); } catch (_) {}
      worker = null;
    }
  }

  return {
    update,
    setCreatureAlive,
    isUsingWorker: () => usingWorker,
    destroy,
  };
}
