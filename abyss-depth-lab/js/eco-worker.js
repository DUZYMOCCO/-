/**
 * ABYSS DIVE — 生態系 AI Web Worker（別スレッド実行）
 *
 * 180 匹の群生魚＋空間ハッシュ＋縄張りクラゲ・巡回捕食者・巨大回遊マンタの
 * AI ステップをメインスレッドから分離し、Transferable ArrayBuffer で超軽量に返却する。
 */

import { createEcosystemSim } from './eco-sim.js?v=1';

let sim = null;

self.addEventListener('message', (ev) => {
  const msg = ev.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'init') {
    sim = createEcosystemSim({
      fish: msg.fish || [],
      creatures: msg.creatures || [],
    });
    self.postMessage({ type: 'ready' });
    return;
  }

  if (msg.type === 'setAlive' && sim) {
    sim.setCreatureAlive(msg.idx, msg.alive);
    return;
  }

  if (msg.type === 'step' && sim) {
    const res = sim.step(msg.input);
    self.postMessage(
      {
        type: 'frame',
        fishBuf: res.fishBuf,
        creatureBuf: res.creatureBuf,
        events: res.events,
        nearFishCount: res.nearFishCount,
      },
      [res.fishBuf.buffer, res.creatureBuf.buffer]
    );
  }
});
