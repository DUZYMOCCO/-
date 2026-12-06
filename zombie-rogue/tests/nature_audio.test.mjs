import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNatureMix, createNatureAudio, NATURE_DEFAULTS } from '../js/nature_audio.mjs';

// ── 基本の state ヘルパ（川も滝もなし・昼・静止）────────────────────────
function base(over = {}) {
  return {
    biome: 'forest',
    night: 0,
    time: 0,
    playerSpeed: 0,
    inTallGrass: false,
    sneaking: false,
    alertedCount: 0,
    yaw: 0,
    riverDist: Infinity,
    riverDirX: 0,
    riverDirZ: 0,
    waterfallDist: Infinity,
    waterfallDirX: 0,
    waterfallDirZ: 0,
    muted: false,
    ...over,
  };
}

// ── モック AudioContext ────────────────────────────────────────────────
function makeParam(initial = 0) {
  return {
    value: initial,
    setTargetAtTime(v) { this.value = v; },
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
  };
}

function makeMockCtx() {
  const created = { sources: 0, filters: 0, gains: 0, panners: 0, oscillators: 0, buffers: 0 };
  const connections = [];

  const node = (type, extra = {}) => {
    const n = {
      type,
      connections: [],
      connect(dest) { this.connections.push(dest); connections.push([type, dest?.type]); return dest; },
      disconnect() {},
      ...extra,
    };
    return n;
  };

  const ctx = {
    state: 'running',
    sampleRate: 48000,
    currentTime: 0,
    destination: node('destination'),
    createBuffer(channels, frames) {
      created.buffers++;
      const data = new Float32Array(frames);
      return { sampleRate: 48000, getChannelData: () => data };
    },
    createBufferSource() {
      created.sources++;
      return node('source', { buffer: null, loop: false, started: false, stopped: false, start() { this.started = true; }, stop() { this.stopped = true; } });
    },
    createBiquadFilter() {
      created.filters++;
      return node('filter', { frequency: makeParam(350), Q: makeParam(1) });
    },
    createGain() {
      created.gains++;
      return node('gain', { gain: makeParam(1) });
    },
    createStereoPanner() {
      created.panners++;
      return node('panner', { pan: makeParam(0) });
    },
    createOscillator() {
      created.oscillators++;
      return node('osc', { frequency: makeParam(440), start() { this.started = true; }, stop() { this.stopped = true; } });
    },
  };
  return { ctx, created, connections };
}

// ────────────────────────────────────────────────────────────────────────
// 1. 純データ層
// ────────────────────────────────────────────────────────────────────────
test('muted は全ゲイン 0・フクロウ不可', () => {
  const m = computeNatureMix(base({
    muted: true,
    night: 1,
    riverDist: 0, riverDirX: 1,
    waterfallDist: 0, waterfallDirX: 1,
  }));
  for (const k of ['windGain', 'grassGain', 'riverGain', 'waterfallGain', 'cricketGain']) {
    assert.equal(m[k], 0, `${k} should be 0 when muted`);
  }
  assert.equal(m.owlAllowed, false);
});

test('風は荒野・旧国道でやや強く、森・湿地で柔らかい（夜は静か）', () => {
  const day = (biome) => computeNatureMix(base({ biome, time: 0 })).windGain;
  assert.ok(day('wasteland') > day('forest'), 'wasteland wind should exceed forest');
  assert.ok(day('highway') > day('wetlands'), 'highway wind should exceed wetlands');
  assert.ok(day('wasteland') >= 0.07 && day('wasteland') <= 0.14, `wasteland ${day('wasteland')}`);
  assert.ok(day('forest') >= 0.04 && day('forest') <= 0.09, `forest ${day('forest')}`);

  const nightWind = computeNatureMix(base({ biome: 'wasteland', night: 1, time: 0 })).windGain;
  assert.ok(nightWind < day('wasteland'), 'night wind should be quieter');

  const freq = computeNatureMix(base({ biome: 'wasteland', time: 0 })).windFreq;
  assert.ok(freq >= 150 && freq <= 420, `windFreq ${freq}`);
});

test('草原ざわめきは草むら移動で大きく立ち上がり、静止時は控えめ', () => {
  const still = computeNatureMix(base({ biome: 'forest', playerSpeed: 0 })).grassGain;
  const walkOpen = computeNatureMix(base({ biome: 'forest', playerSpeed: 1.0 })).grassGain;
  const walkGrass = computeNatureMix(base({ biome: 'forest', playerSpeed: 1.0, inTallGrass: true })).grassGain;
  const sneakGrass = computeNatureMix(base({ biome: 'forest', playerSpeed: 1.0, inTallGrass: true, sneaking: true })).grassGain;
  const runGrass = computeNatureMix(base({ biome: 'forest', playerSpeed: 2.6, inTallGrass: true })).grassGain;

  assert.ok(walkGrass > still, 'tall grass movement should raise grass');
  assert.ok(walkGrass > walkOpen, 'tall grass should be louder than open ground at same speed');
  assert.ok(sneakGrass < walkGrass, 'sneaking should be quieter');
  assert.ok(runGrass > walkGrass, 'running through grass should be louder');
  assert.ok(still <= 0.07, `resting grass should stay subtle: ${still}`);
  assert.ok(walkGrass <= 0.16, `grass capped: ${walkGrass}`);
});

test('川の距離減衰と左右パン（右の川は右、左の川は左）', () => {
  const at = (d) => computeNatureMix(base({ riverDist: d, riverDirX: 1 })).riverGain;
  assert.ok(at(0) > at(15), 'closer river should be louder');
  assert.ok(at(15) > at(41), 'farther river should be quieter');
  assert.equal(at(42), 0, 'river fades out at 42m');
  assert.equal(at(80), 0, 'no river beyond range');
  assert.ok(at(0) <= 0.16 + 1e-9, 'river capped at 0.16');

  // yaw = 0: 右方向 = (1, 0)
  const right = computeNatureMix(base({ riverDist: 5, yaw: 0, riverDirX: 1, riverDirZ: 0 })).riverPan;
  const left = computeNatureMix(base({ riverDist: 5, yaw: 0, riverDirX: -1, riverDirZ: 0 })).riverPan;
  assert.ok(right > 0, `river on right should pan right: ${right}`);
  assert.ok(left < 0, `river on left should pan left: ${left}`);
  assert.ok(Math.abs(right) <= 0.85 + 1e-9 && Math.abs(left) <= 0.85 + 1e-9, 'pan in range');

  // yaw を 180° 回すと、同じ川が左に移る（yaw=PI → 右方向 = (-1, 0)）
  const turned = computeNatureMix(base({ riverDist: 5, yaw: Math.PI, riverDirX: 1, riverDirZ: 0 })).riverPan;
  assert.ok(turned < 0, `after turning around, the same river is on the left: ${turned}`);
  // 正面（yaw=PI/2 → 右方向 = (0,-1)）の川は無定位
  const ahead = computeNatureMix(base({ riverDist: 5, yaw: Math.PI / 2, riverDirX: 1, riverDirZ: 0 })).riverPan;
  assert.ok(Math.abs(ahead) < 1e-9, `river dead ahead should not be panned: ${ahead}`);

  // 至近距離の川でも方向がなければ（0,0）は無定位
  const none = computeNatureMix(base({ riverDist: 5, riverDirX: 0, riverDirZ: 0 })).riverPan;
  assert.equal(none, 0);
});

test('滝の距離減衰と左右パン', () => {
  const at = (d) => computeNatureMix(base({ waterfallDist: d, waterfallDirX: 1 })).waterfallGain;
  assert.ok(at(0) > at(25), 'closer waterfall should be louder');
  assert.ok(at(25) > at(64), 'farther waterfall should be quieter');
  assert.equal(at(65), 0, 'waterfall fades out at 65m');
  assert.equal(at(120), 0);
  assert.ok(at(0) <= 0.24 + 1e-9, 'waterfall capped at 0.24');

  const right = computeNatureMix(base({ waterfallDist: 10, yaw: 0, waterfallDirX: 1, waterfallDirZ: 0 })).waterfallPan;
  const left = computeNatureMix(base({ waterfallDist: 10, yaw: 0, waterfallDirX: -1, waterfallDirZ: 0 })).waterfallPan;
  assert.ok(right > 0, `waterfall on right: ${right}`);
  assert.ok(left < 0, `waterfall on left: ${left}`);
});

test('夜の虫の声は控えめで、警戒中の敵がいると静まる', () => {
  assert.equal(computeNatureMix(base({ night: 0 })).cricketGain, 0, 'no crickets by day');
  const full = computeNatureMix(base({ night: 1 })).cricketGain;
  assert.ok(full > 0 && full <= 0.04, `crickets must stay subtle: ${full}`);
  assert.ok(full <= NATURE_DEFAULTS.cricketMax + 1e-9);

  const mid = computeNatureMix(base({ night: 0.5 })).cricketGain;
  assert.ok(mid > 0 && mid < full, 'crickets fade in with the night');

  const tense = computeNatureMix(base({ night: 1, alertedCount: 2 })).cricketGain;
  assert.ok(tense < full * 0.25, `alerted crickets should hush: ${tense} vs ${full}`);
});

test('フクロウは静かな夜だけ許される', () => {
  assert.equal(computeNatureMix(base({ night: 1, alertedCount: 0, biome: 'forest' })).owlAllowed, true);
  assert.equal(computeNatureMix(base({ night: 1, alertedCount: 0, biome: 'wetlands' })).owlAllowed, true);
  assert.equal(computeNatureMix(base({ night: 1, alertedCount: 1, biome: 'forest' })).owlAllowed, false);
  assert.equal(computeNatureMix(base({ night: 0.5, alertedCount: 0, biome: 'forest' })).owlAllowed, false);
  assert.equal(computeNatureMix(base({ night: 0, alertedCount: 0, biome: 'forest' })).owlAllowed, false);
  assert.equal(computeNatureMix(base({ night: 1, alertedCount: 0, biome: 'wasteland' })).owlAllowed, false);
  assert.equal(computeNatureMix(base({ night: 1, alertedCount: 0, biome: 'forest', muted: true })).owlAllowed, false);
});

test('computeNatureMix は入力を壊さず、同じ入力で同じ出力', () => {
  const s = base({ riverDist: 12, riverDirX: 0.6, riverDirZ: 0.8, night: 0.8, biome: 'wetlands' });
  const snapshot = JSON.stringify(s);
  const a = computeNatureMix(s);
  const b = computeNatureMix(s);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(s), snapshot);
});

// ────────────────────────────────────────────────────────────────────────
// 2. Web Audio エンジン
// ────────────────────────────────────────────────────────────────────────
test('AudioContext が無い Node 環境でも完全ノーオペで安全', () => {
  const audio = createNatureAudio();
  for (let i = 0; i < 30; i++) {
    assert.doesNotThrow(() => audio.update(1 / 60, base({ riverDist: 3, waterfallDist: 4, night: 1 })));
  }
  assert.doesNotThrow(() => audio.setPaused(true));
  assert.doesNotThrow(() => audio.setMuted(true));
  assert.equal(audio.ready, false);
  const mix = audio.getLastMix();
  assert.ok(mix && typeof mix.windGain === 'number');
  assert.doesNotThrow(() => audio.dispose());
  assert.doesNotThrow(() => audio.dispose()); // 二重 dispose も安全
  assert.doesNotThrow(() => audio.update(1 / 60, base()));
});

test('running な AudioContext でノードグラフを構築し、ゲインを追従させる', () => {
  const { ctx, created } = makeMockCtx();
  const audio = createNatureAudio({ sfx: { ctx }, masterVolume: 0.75 });

  // currentTime を進めながら update
  for (let i = 0; i < 60; i++) {
    ctx.currentTime = i / 60;
    audio.update(1 / 60, base({ riverDist: 10, riverDirX: 1, waterfallDist: 20, waterfallDirX: -1, night: 1, biome: 'forest' }));
  }

  assert.equal(audio.ready, true);
  assert.equal(created.sources, 5, 'wind/grass/river/waterfall/cricket sources');
  assert.equal(created.buffers, 2, 'pink + white noise buffers generated once');
  assert.ok(created.panners >= 2, 'river and waterfall use stereo panners');
  assert.ok(created.filters >= 7, `bandpass/lowpass filters: ${created.filters}`);

  const mix = audio.getLastMix();
  assert.ok(mix.riverGain > 0);
  assert.ok(mix.waterfallGain > 0);
  assert.ok(mix.windGain > 0);

  // 2 回目の update でノードを作り直さない（GC ゼロ）
  audio.update(1 / 60, base());
  assert.equal(created.sources, 5);

  audio.dispose();
  assert.equal(audio.ready, false);
});

test('アンロック前（suspended）は構築せず、running になってから動き出す', () => {
  const { ctx, created } = makeMockCtx();
  ctx.state = 'suspended';
  const audio = createNatureAudio({ sfx: { ctx } });
  for (let i = 0; i < 10; i++) audio.update(1 / 60, base());
  assert.equal(audio.ready, false, 'must wait for user gesture');
  assert.equal(created.sources, 0);

  ctx.state = 'running';
  audio.update(1 / 60, base());
  assert.equal(audio.ready, true);
  assert.equal(created.sources, 5);
  audio.dispose();
});

test('pause / mute で全ゲインが 0 に落ち、復帰で戻る', () => {
  const { ctx } = makeMockCtx();
  const audio = createNatureAudio({ sfx: { ctx } });
  const loud = base({ biome: 'wasteland', night: 1, riverDist: 2, riverDirX: 1, waterfallDist: 3, waterfallDirX: 1 });
  audio.update(1 / 60, loud);
  const before = audio.getLastMix();
  assert.ok(before.windGain > 0 && before.riverGain > 0);

  audio.setPaused(true);
  audio.setPaused(false); // 再開しても壊れない
  audio.setMuted(true);
  audio.update(1 / 60, { ...loud, muted: true });
  const mutedMix = audio.getLastMix();
  assert.equal(mutedMix.windGain, 0);
  assert.equal(mutedMix.riverGain, 0);

  audio.setMuted(false);
  audio.update(1 / 60, loud);
  assert.ok(audio.getLastMix().windGain > 0);
  audio.dispose();
});

test('フクロウは長いクールダウンで連打されない（遠くで稀に）', () => {
  const { ctx } = makeMockCtx();
  const audio = createNatureAudio({ sfx: { ctx } });
  const night = base({ biome: 'forest', night: 1, alertedCount: 0 });

  // 60 秒ぶん 0.1s 刻みで進める
  for (let i = 0; i < 600; i++) {
    ctx.currentTime = i * 0.1;
    audio.update(0.1, night);
  }
  const hoots = audio.hootCount;
  assert.ok(hoots >= 1, 'owl should eventually call on a quiet night');
  assert.ok(hoots <= 3, `24-48s cooldown means at most ~3 hoots in 60s: ${hoots}`);

  // 各鳴き声の間隔は最低 24 秒
  const before = audio.hootCount;
  ctx.currentTime += 1;
  audio.update(0.1, night);
  assert.ok(audio.hootCount - before <= 1, 'no burst of hoots in a single frame');

  // 警戒中は鳴かない
  const alertBefore = audio.hootCount;
  for (let i = 0; i < 600; i++) {
    ctx.currentTime += 0.1;
    audio.update(0.1, { ...night, alertedCount: 2 });
  }
  assert.equal(audio.hootCount, alertBefore, 'no owl while enemies are alert');

  audio.dispose();
});

test('dispose 後は update もフクロウも何もしない', () => {
  const { ctx, created } = makeMockCtx();
  const audio = createNatureAudio({ sfx: { ctx } });
  audio.update(1 / 60, base({ night: 1 }));
  audio.dispose();
  const sourcesAfter = created.sources;
  const hoots = audio.hootCount;
  for (let i = 0; i < 600; i++) {
    ctx.currentTime += 5;
    assert.doesNotThrow(() => audio.update(1 / 60, base({ night: 1 })));
  }
  assert.equal(created.sources, sourcesAfter, 'no rebuild after dispose');
  assert.equal(audio.hootCount, hoots, 'no hoots after dispose');
});
