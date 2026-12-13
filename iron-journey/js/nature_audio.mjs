// 空間自然音エンジン（Web Audio API プロシージャル合成・外部音声ファイル 0）。
//
// 二層構造:
//   1. computeNatureMix(state) — 純データ。Web Audio に一切触れないので Node でテストできる。
//      風・草原・川・滝・虫・フクロウの「どれだけ鳴らすか」を毎フレーム算出する。
//   2. createNatureAudio(opts) — その値を AudioParam に流し込む軽量ノードグラフ。
//      AudioContext が無い環境（Node / アンロック前）では完全ノーオペ。
//
// 設計方針:
//   - 音源は事前生成したピンクノイズ / ホワイトノイズをループ再生するだけ（毎フレームの生成なし＝GC ゼロ）。
//   - ゲイン・パン・周波数は setTargetAtTime で滑らかに補間し、クリックノイズを出さない。
//   - 夜は「静寂と徘徊者の緊張」を優先する。虫は極控えめ、敵が警戒中ならスッと引く。
//   - フクロウは 24〜48 秒の長いクールダウン。遠くで稀に鳴くだけ。

const RIVER_RANGE = 42;      // m
const WATERFALL_RANGE = 65;  // m

const CRICKET_MAX = 0.028;   // 「やりすぎない」上限
const OWL_MUTE = 0.15;       // 警戒中に虫が静まる倍率

// バイオーム別の風の基礎ゲイン（突風で上下する前の値）
const WIND_BASE = Object.freeze({
  wasteland: 0.115,
  highway: 0.105,
  forest: 0.062,
  wetlands: 0.058,
  town: 0.075,
});

// バイオーム別の草原ざわめきの基礎ゲイン
const GRASS_BASE = Object.freeze({
  forest: 0.046,
  wetlands: 0.050,
  wasteland: 0.030,
  highway: 0.024,
  town: 0.018,
});

// フクロウが許される静かな夜のバイオーム（森・湿地・中央核の外れ）
const OWL_BIOMES = Object.freeze({ forest: true, wetlands: true, town: true });

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function zeroMix(out) {
  out.windGain = 0;
  out.windFreq = 260;
  out.grassGain = 0;
  out.riverGain = 0;
  out.riverPan = 0;
  out.waterfallGain = 0;
  out.waterfallPan = 0;
  out.cricketGain = 0;
  out.owlAllowed = false;
  return out;
}

/**
 * 状態 → 自然音のミックス値。純粋関数（同じ入力なら同じ出力、副作用なし）。
 *
 * @param {object} state
 * @param {string} state.biome        'town' | 'wasteland' | 'forest' | 'wetlands' | 'highway'
 * @param {number} state.night        0（昼）〜 1（深夜）
 * @param {number} state.time         経過秒。風のゆったりした突風エンベロープに使う
 * @param {number} state.playerSpeed  プレイヤーの移動速度（m/s 相当）
 * @param {boolean} state.inTallGrass 背の高い草むらの中にいるか
 * @param {boolean} state.sneaking    しゃがみ移動中か
 * @param {number} state.alertedCount 近くで警戒中の敵の数
 * @param {number} state.yaw          プレイヤーの向き（rad）
 * @param {number} state.riverDist    川までの距離（m）
 * @param {number} state.riverDirX    川の方向（単位ベクトル・ワールド空間）
 * @param {number} state.riverDirZ
 * @param {number} state.waterfallDist
 * @param {number} state.waterfallDirX
 * @param {number} state.waterfallDirZ
 * @param {boolean} state.muted
 * @returns {{windGain:number,windFreq:number,grassGain:number,riverGain:number,riverPan:number,waterfallGain:number,waterfallPan:number,cricketGain:number,owlAllowed:boolean}}
 */
export function computeNatureMix(state) {
  const s = state || {};
  const out = {
    windGain: 0,
    windFreq: 260,
    grassGain: 0,
    riverGain: 0,
    riverPan: 0,
    waterfallGain: 0,
    waterfallPan: 0,
    cricketGain: 0,
    owlAllowed: false,
  };

  if (s.muted === true) return zeroMix(out);

  const biome = typeof s.biome === 'string' && WIND_BASE[s.biome] !== undefined ? s.biome : 'town';
  const night = clamp(num(s.night), 0, 1);
  const time = num(s.time);
  const speed = Math.max(0, num(s.playerSpeed));
  const inTallGrass = s.inTallGrass === true;
  const sneaking = s.sneaking === true;
  const alerted = Math.max(0, Math.round(num(s.alertedCount)));
  const yaw = num(s.yaw);

  // ゆったりした突風: sin(t*0.19) * sin(t*0.073) は -1..1 のうねり
  const gust = Math.sin(time * 0.19) * Math.sin(time * 0.073);
  const gust01 = (gust + 1) * 0.5;

  // ── 風 ──────────────────────────────────────────────────────────────
  // 荒野・旧国道はやや強め、森・湿地は柔らかめ。夜は低く静かに。
  const nightCalm = 1 - 0.35 * night;
  const windGain = WIND_BASE[biome] * (1 + 0.22 * gust) * nightCalm;
  out.windGain = clamp(windGain, 0, 0.16);
  // 突風が強いほど風の帯域が持ち上がる（こもり ↔ ヒュウ）
  const freqBase = biome === 'wasteland' || biome === 'highway' ? 330 : biome === 'town' ? 280 : 240;
  out.windFreq = clamp(freqBase + gust * 95, 150, 420);

  // ── 草原のざわめき＆足元の草擦れ ──────────────────────────────────
  const breeze = GRASS_BASE[biome] * (0.6 + 0.6 * gust01) * (1 - 0.3 * night);
  let foot = 0;
  if (speed > 0.2) {
    // 0.2 → 0、走り抜け（約 2.7）→ 1
    const run = clamp((speed - 0.2) / 2.5, 0, 1);
    const base = inTallGrass ? 0.10 : 0.035;
    foot = base * run * (sneaking ? 0.3 : 1);
  }
  out.grassGain = clamp(breeze + foot, 0, 0.16);

  // ── 川のせせらぎ ──────────────────────────────────────────────────
  // 前方 (-sin yaw, -cos yaw)、右方向 (cos yaw, -sin yaw)。
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const riverDist = num(s.riverDist, Infinity);
  if (riverDist >= 0 && riverDist < RIVER_RANGE) {
    const t = 1 - riverDist / RIVER_RANGE; // 0..1
    out.riverGain = clamp(0.16 * t * t, 0, 0.16);
    const dot = num(s.riverDirX) * rightX + num(s.riverDirZ) * rightZ;
    out.riverPan = clamp(dot * 0.85, -0.85, 0.85);
  }

  // ── 滝の轟音 ──────────────────────────────────────────────────────
  const fallDist = num(s.waterfallDist, Infinity);
  if (fallDist >= 0 && fallDist < WATERFALL_RANGE) {
    const t = 1 - fallDist / WATERFALL_RANGE;
    out.waterfallGain = clamp(0.24 * t * t, 0, 0.24);
    const dot = num(s.waterfallDirX) * rightX + num(s.waterfallDirZ) * rightZ;
    out.waterfallPan = clamp(dot * 0.85, -0.85, 0.85);
  }

  // ── 夜の虫の声（やりすぎない）─────────────────────────────────────
  if (night > 0.35) {
    const fade = clamp((night - 0.35) / 0.65, 0, 1);
    let c = CRICKET_MAX * fade;
    // 緊張演出: 近くに警戒中の敵がいればスッと静まる
    if (alerted > 0) c *= OWL_MUTE;
    out.cricketGain = clamp(c, 0, CRICKET_MAX);
  }

  // ── 夜のフクロウ ──────────────────────────────────────────────────
  // 静かな夜（警戒ゼロ）だけ。実際の発火はエンジン側の長いクールダウンが握る。
  out.owlAllowed = night > 0.55 && alerted === 0 && OWL_BIOMES[biome] === true;

  return out;
}

// ────────────────────────────────────────────────────────────────────────
// Web Audio 側
// ────────────────────────────────────────────────────────────────────────

const TARGET_TC = 0.09; // setTargetAtTime の時定数（滑らかさ）
const PINK_SECONDS = 4;

/** ピンクノイズ（Paul Kellet 近似）。AudioBuffer を 1 回だけ埋める。 */
function fillPink(data) {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = clamp(pink * 0.11, -1, 1);
  }
}

function fillWhite(data) {
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

/**
 * 空間自然音エンジン。
 *
 * @param {{sfx?: object, getContext?: () => (AudioContext|null), masterVolume?: number}} [opts]
 * @returns {{update:Function,setPaused:Function,setMuted:Function,dispose:Function,getLastMix:Function}}
 */
export function createNatureAudio(opts = {}) {
  const sfx = opts.sfx || null;
  const getContext = typeof opts.getContext === 'function' ? opts.getContext : null;
  const masterVolume = Number.isFinite(opts.masterVolume) ? opts.masterVolume : 0.75;

  const api = {
    update,
    setPaused,
    setMuted,
    dispose,
    getLastMix,
    // テスト・統合時の観測用
    get ctx() { return this._ctx || null; },
    get ready() { return this._built; },
    get hootCount() { return this._hoots; },
  };

  api._ctx = null;
  api._built = false;
  api._paused = false;
  api._muted = !!sfx?.muted;
  api._disposed = false;
  api._mix = zeroMix({});
  api._hoots = 0;
  api._owlCooldown = 24 + Math.random() * 24;
  api._nodes = null;

  // ── AudioContext の解決 ──────────────────────────────────────────────
  function resolveContext() {
    if (api._ctx) return api._ctx;
    const fromSfx = sfx && sfx.ctx ? sfx.ctx : null;
    if (fromSfx) return fromSfx;
    if (getContext) {
      try {
        const c = getContext();
        if (c) return c;
      } catch {
        // 取得失敗はノーオペで続行
      }
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof AC === 'function') {
      try {
        return new AC();
      } catch {
        return null;
      }
    }
    return null;
  }

  function ctxRunning(ctx) {
    // state を持たないモック / 古い実装は「動いている」とみなす
    return !ctx.state || ctx.state === 'running';
  }

  function makePanner(ctx) {
    if (typeof ctx.createStereoPanner === 'function') {
      return { node: ctx.createStereoPanner(), isPanner: true };
    }
    // 未対応ブラウザは定位なしのゲインで代替（音は消さない）
    return { node: ctx.createGain(), isPanner: false };
  }

  function ramp(param, value, t) {
    if (!param) return;
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, t, TARGET_TC);
    else param.value = value;
  }

  // ── ノードグラフ構築（1 回だけ）────────────────────────────────────
  function build(ctx) {
    api._ctx = ctx;
    const rate = Number(ctx.sampleRate) || 44100;
    const frames = Math.max(1, Math.round(rate * PINK_SECONDS));

    const pink = ctx.createBuffer(1, frames, rate);
    fillPink(pink.getChannelData(0));
    const white = ctx.createBuffer(1, frames, rate);
    fillWhite(white.getChannelData(0));

    const master = ctx.createGain();
    master.gain.value = api._muted ? 0 : masterVolume;
    master.connect(ctx.destination);

    function loopSource(buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      // ループ点の位相を揃えず、自然な重なりにする（ランダム開始）
      try {
        src.start(0, Math.random() * PINK_SECONDS);
      } catch {
        src.start(0);
      }
      return src;
    }

    // Wind: ノイズ → Bandpass(windFreq) → Gain
    const windSrc = loopSource(pink);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(master);

    // Grass: ノイズ → Bandpass(2200, Q=1.4) → Gain
    const grassSrc = loopSource(white);
    const grassFilter = ctx.createBiquadFilter();
    grassFilter.type = 'bandpass';
    grassFilter.frequency.value = 2200;
    grassFilter.Q.value = 1.4;
    const grassGain = ctx.createGain();
    grassGain.gain.value = 0;
    grassSrc.connect(grassFilter).connect(grassGain).connect(master);

    // River: ノイズ → 中音(750) + 高音(2600) → Panner → Gain
    const riverSrc = loopSource(pink);
    const riverMid = ctx.createBiquadFilter();
    riverMid.type = 'bandpass';
    riverMid.frequency.value = 750;
    riverMid.Q.value = 0.8;
    const riverHigh = ctx.createBiquadFilter();
    riverHigh.type = 'bandpass';
    riverHigh.frequency.value = 2600;
    riverHigh.Q.value = 1.1;
    const riverMidGain = ctx.createGain();
    riverMidGain.gain.value = 0.7;
    const riverHighGain = ctx.createGain();
    riverHighGain.gain.value = 0.45;
    const riverPan = makePanner(ctx);
    const riverGain = ctx.createGain();
    riverGain.gain.value = 0;
    riverSrc.connect(riverMid).connect(riverMidGain).connect(riverPan.node);
    riverSrc.connect(riverHigh).connect(riverHighGain).connect(riverPan.node);
    riverPan.node.connect(riverGain).connect(master);

    // Waterfall: ノイズ → Lowpass(240) + Bandpass(1400) → Panner → Gain
    const fallSrc = loopSource(white);
    const fallLow = ctx.createBiquadFilter();
    fallLow.type = 'lowpass';
    fallLow.frequency.value = 240;
    fallLow.Q.value = 0.6;
    const fallSpray = ctx.createBiquadFilter();
    fallSpray.type = 'bandpass';
    fallSpray.frequency.value = 1400;
    fallSpray.Q.value = 0.9;
    const fallLowGain = ctx.createGain();
    fallLowGain.gain.value = 0.9;
    const fallSprayGain = ctx.createGain();
    fallSprayGain.gain.value = 0.35;
    const fallPan = makePanner(ctx);
    const fallGain = ctx.createGain();
    fallGain.gain.value = 0;
    fallSrc.connect(fallLow).connect(fallLowGain).connect(fallPan.node);
    fallSrc.connect(fallSpray).connect(fallSprayGain).connect(fallPan.node);
    fallPan.node.connect(fallGain).connect(master);

    // Crickets: ノイズ → Bandpass(4500, Q=6) → パルス変調 Gain → Gain
    const cricketSrc = loopSource(white);
    const cricketFilter = ctx.createBiquadFilter();
    cricketFilter.type = 'bandpass';
    cricketFilter.frequency.value = 4500;
    cricketFilter.Q.value = 6;
    const cricketPulse = ctx.createGain();
    cricketPulse.gain.value = 0.5;
    // 17Hz の柔らかな振幅変調（虫の「リ…リ…」）
    const cricketLfo = ctx.createOscillator();
    cricketLfo.type = 'sine';
    cricketLfo.frequency.value = 17;
    const cricketLfoDepth = ctx.createGain();
    cricketLfoDepth.gain.value = 0;
    const cricketGain = ctx.createGain();
    cricketGain.gain.value = 0;
    cricketSrc.connect(cricketFilter).connect(cricketPulse).connect(cricketGain).connect(master);
    cricketLfo.connect(cricketLfoDepth).connect(cricketPulse.gain);
    try {
      cricketLfo.start(0);
    } catch {}

    api._nodes = {
      master,
      pink,
      white,
      windFilter,
      windGain,
      grassGain,
      riverPan,
      riverGain,
      fallPan,
      fallGain,
      cricketLfoDepth,
      cricketGain,
      cricketFilter,
      // ループ音源は keep-alive のため参照を保持（dispose で停止）
      sources: [windSrc, grassSrc, riverSrc, fallSrc, cricketSrc],
      oscillators: [cricketLfo],
      panners: [riverPan, fallPan],
    };
    api._built = true;
  }

  // ── フクロウ（ワンショット）────────────────────────────────────────
  function hoot(ctx) {
    const n = api._nodes;
    if (!n) return;
    const t0 = (Number(ctx.currentTime) || 0) + 0.05;
    const pan = Math.random() * 1.6 - 0.8; // 左右ランダムの遠景

    const panner = makePanner(ctx);
    if (panner.isPanner) panner.node.pan.value = pan;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 0.5;

    const env = ctx.createGain();
    env.gain.value = 0;
    panner.node.connect(lp).connect(env).connect(n.master);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // 「ホー…　ホーホー」: 380Hz の長い一音 → 少し間 → 330Hz の二音
    const notes = [
      { at: 0.0, dur: 0.55, f: 380 },
      { at: 0.85, dur: 0.30, f: 380 },
      { at: 1.22, dur: 0.55, f: 330 },
    ];
    const peak = 0.035;
    for (const note of notes) {
      const s = t0 + note.at;
      osc.frequency.setValueAtTime(note.f, s);
      env.gain.setValueAtTime(0, s);
      env.gain.linearRampToValueAtTime(peak, s + 0.10);       // 緩やかなアタック
      env.gain.linearRampToValueAtTime(peak * 0.72, s + note.dur * 0.6);
      env.gain.linearRampToValueAtTime(0.0001, s + note.dur); // 緩やかなリリース
    }
    osc.connect(panner.node);
    try {
      osc.start(t0);
      osc.stop(t0 + 1.9);
    } catch {}
    api._hoots += 1;
  }

  // ── 毎フレーム ─────────────────────────────────────────────────────
  function update(dt, state) {
    if (api._disposed) return;
    const mix = computeNatureMix(state);
    // 再利用オブジェクトにコピー（毎フレームの確保を避ける）
    Object.assign(api._mix, mix);

    const ctx = resolveContext();
    if (!ctx) return;
    if (!api._built) {
      if (!ctxRunning(ctx)) return; // アンロック前は何もしない
      build(ctx);
    }
    if (!api._built) return;

    const n = api._nodes;
    const t = Number(ctx.currentTime) || 0;
    const silent = api._paused || api._muted;
    const k = silent ? 0 : 1;

    ramp(n.windGain.gain, mix.windGain * k, t);
    ramp(n.windFilter.frequency, mix.windFreq, t);
    ramp(n.grassGain.gain, mix.grassGain * k, t);
    ramp(n.riverGain.gain, mix.riverGain * k, t);
    if (n.riverPan.isPanner) ramp(n.riverPan.node.pan, mix.riverPan, t);
    ramp(n.fallGain.gain, mix.waterfallGain * k, t);
    if (n.fallPan.isPanner) ramp(n.fallPan.node.pan, mix.waterfallPan, t);
    ramp(n.cricketGain.gain, mix.cricketGain * k, t);
    // パルス変調の深さはベース音量に比例（音が消えれば変調も消える）
    ramp(n.cricketLfoDepth.gain, mix.cricketGain * 0.5 * k, t);

    // フクロウの長いクールダウン（24〜48 秒）
    if (mix.owlAllowed && !silent) {
      api._owlCooldown -= Math.max(0, Number(dt) || 0);
      if (api._owlCooldown <= 0) {
        hoot(ctx);
        api._owlCooldown = 24 + Math.random() * 24;
      }
    } else {
      // 静かさが途切れたら、再開直後に鳴かないよう最低限の間を空ける
      api._owlCooldown = Math.max(api._owlCooldown, 10);
    }
  }

  function setPaused(paused) {
    api._paused = Boolean(paused);
    if (api._paused) {
      const ctx = api._ctx;
      const n = api._nodes;
      if (ctx && n) {
        const t = Number(ctx.currentTime) || 0;
        ramp(n.windGain.gain, 0, t);
        ramp(n.grassGain.gain, 0, t);
        ramp(n.riverGain.gain, 0, t);
        ramp(n.fallGain.gain, 0, t);
        ramp(n.cricketGain.gain, 0, t);
        ramp(n.cricketLfoDepth.gain, 0, t);
      }
    }
  }

  function setMuted(muted) {
    api._muted = Boolean(muted);
    const n = api._nodes;
    if (n) {
      // マスターは音の有無だけで切る（個別ゲインは update が上書きする）
      const t = Number(api._ctx?.currentTime) || 0;
      ramp(n.master.gain, api._muted ? 0 : masterVolume, t);
    }
  }

  function getLastMix() {
    return { ...api._mix };
  }

  function dispose() {
    if (api._disposed) return;
    api._disposed = true;
    const n = api._nodes;
    api._nodes = null;
    api._built = false;
    if (!n) {
      api._ctx = null;
      return;
    }
    for (const src of n.sources) {
      try { src.stop(0); } catch {}
      try { src.disconnect(); } catch {}
    }
    for (const osc of n.oscillators) {
      try { osc.stop(0); } catch {}
      try { osc.disconnect(); } catch {}
    }
    try { n.master.disconnect(); } catch {}
    api._ctx = null;
  }

  return api;
}

export const NATURE_DEFAULTS = Object.freeze({
  riverRange: RIVER_RANGE,
  waterfallRange: WATERFALL_RANGE,
  cricketMax: CRICKET_MAX,
});
