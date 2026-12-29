/**
 * 僕、アルバイトォォ！3D — 実録フォーリー＆物理モデルベル 効果音プレーヤー（v2.3.0）
 * Lumina SFX で事前レンダリングした 22.05kHz 16-bit mono WAV（計287.5KB）を
 * Web Audio AudioBuffer としてデコード・再生し、ボゴォ/バキッ/バシィの殴打音と
 * ガチャン…チィィーン！のレジ会計ベルを低遅延で鳴らす。
 */
import { sound } from '../../common/js/audio.js?v=151';

const SFX_IDS = [
  'punch_bogo',
  'punch_baki',
  'punch_bashi',
  'punch_guki',
  'punch_whiff',
  'punch_wrong',
  'ragdoll_thud',
  'ragdoll_crash',
  'firework_pop',
  'car_alarm',
  'car_commute',
  'street_noise',
  'breach_crash',
  'checkout_chime',
  'scan_beep',
  'place_item',
  'glass_fall',
  'panel_land',
  'door_chime',
  'clean_mess',
  'nuisance_alert',
  'shift_clear',
  'gameover',
];

const rawCache = new Map();
const bufferCache = new Map();
const decodingIds = new Set();
let ctx = null;
let masterBus = null;
let prefetchStarted = false;
let lastPunchId = null;

function getSfxUrl(id) {
  return new URL(`../assets/sfx/${id}.wav`, import.meta.url).href;
}

function prefetchAll() {
  if (prefetchStarted || typeof fetch !== 'function') return;
  prefetchStarted = true;
  for (const id of SFX_IDS) {
    if (rawCache.has(id)) continue;
    const p = fetch(getSfxUrl(id))
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => {
        if (ab) {
          rawCache.set(id, ab);
          if (ctx) decodeOne(id);
        }
        return ab;
      })
      .catch(() => null);
    rawCache.set(id, p);
  }
}

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // 殴打＋落下＋レジベルが重なっても割れないよう穏やかなコンプレッサーを通す
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.14;
    comp.connect(ctx.destination);
    masterBus = comp;
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function decodeOne(id) {
  if (!ctx || bufferCache.has(id) || decodingIds.has(id)) return;
  const entry = rawCache.get(id);
  if (!entry) return;
  if (entry instanceof Promise) {
    entry.then(() => decodeOne(id));
    return;
  }
  decodingIds.add(id);
  ctx
    .decodeAudioData(entry.slice(0))
    .then((decoded) => {
      bufferCache.set(id, decoded);
      decodingIds.delete(id);
    })
    .catch(() => {
      decodingIds.delete(id);
    });
}

function decodeAll() {
  if (!ctx) return;
  for (const id of SFX_IDS) decodeOne(id);
}

// モジュール読込時に先読みを開始（AudioContext解放前でも通信だけ終わらせておく）
prefetchAll();

function playSample(id, { volume = 0.85, rateMin = 0.96, rateMax = 1.04 } = {}) {
  if (sound.isMuted) return false;
  prefetchAll();
  const c = ensureCtx();
  if (!c) return false;
  decodeAll();
  const buf = bufferCache.get(id);
  if (!buf) {
    decodeOne(id);
    return false;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const rate = rateMin === rateMax ? rateMin : rateMin + Math.random() * (rateMax - rateMin);
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = volume;
  src.connect(g).connect(masterBus || c.destination);
  src.start();
  return true;
}

export function unlockSfx() {
  prefetchAll();
  ensureCtx();
  decodeAll();
}

export function getSfxDebugState() {
  return {
    total: SFX_IDS.length,
    decoded: bufferCache.size,
    decodedIds: Array.from(bufferCache.keys()),
    ctxState: ctx ? ctx.state : 'none',
  };
}

export function playMaterialImpact(kind) {
  if(kind==='panel')playSample('panel_land',{volume:.58,rateMin:.66,rateMax:.91});
  else playSample(kind==='glass'?'glass_fall':'panel_land',{volume:.91,rateMin:.98,rateMax:1.02});
}

export function playRoadSound(kind,strength=1) {
  if(sound.isMuted)return;
  const c=ensureCtx();
  if(!c)return;
  const horn=kind==='horn';
  const metal=['rail','traffic','vending','metal'].includes(kind);
  const volume=.15+.48*strength;
  if(!horn){
    const sample=kind==='wood'?'punch_baki':metal?'ragdoll_crash':'panel_land';
    playSample(sample,{volume,rateMin:.78,rateMax:.92});
    if((kind==='wall'||kind==='vending')&&strength>.28)playSample('glass_fall',{volume:.54});
  }
  const tones=horn?[392,493]:metal?[161,510,1050]:kind==='wood'?[120,212]:[68,93];
  for(const hz of tones){
    const osc=c.createOscillator(),gain=c.createGain(),t=c.currentTime;
    const span=horn?.27:metal?.38:.16;
    osc.type=horn?'triangle':'sine';osc.frequency.value=hz;
    if(!horn)osc.frequency.exponentialRampToValueAtTime(hz*(metal?.91:.55),t+span);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.linearRampToValueAtTime(.13*volume,t+.008);
    if(horn)gain.gain.setValueAtTime(.11,t+.22);
    gain.gain.exponentialRampToValueAtTime(.001,t+span);
    osc.connect(gain).connect(masterBus);osc.start(t);osc.stop(t+span+.01);
  }
}

export function playDoorChime() {
  playSample('door_chime', { volume: 0.68, rateMin: 0.99, rateMax: 1.01 });
}

export function playPunchWhiff() {
  playSample('punch_whiff', { volume: 0.72, rateMin: 0.94, rateMax: 1.08 });
}

export function playPunchHit(fallStyle = null) {
  let pool = ['punch_bogo', 'punch_baki', 'punch_bashi', 'punch_guki'];
  if (fallStyle === 'launched') {
    pool = ['punch_baki', 'punch_bogo', 'punch_baki', 'punch_guki'];
  } else if (fallStyle === 'crumple' || fallStyle === 'flop_side' || fallStyle === 'spin_drop') {
    pool = ['punch_guki', 'punch_guki', 'punch_bogo', 'punch_bashi'];
  } else if (fallStyle === 'fall_back') {
    pool = ['punch_bogo', 'punch_bashi', 'punch_guki', 'punch_baki'];
  }
  // 同じ音が連続して単調にならないよう軽く回避
  let id = pool[Math.floor(Math.random() * pool.length)];
  if (id === lastPunchId) {
    const alts = ['punch_bogo', 'punch_baki', 'punch_bashi', 'punch_guki'].filter((x) => x !== lastPunchId);
    id = alts[Math.floor(Math.random() * alts.length)];
  }
  lastPunchId = id;
  playSample(id, { volume: 0.95, rateMin: 0.93, rateMax: 1.07 });
}

export function playPunchWrong() {
  playSample('punch_wrong', { volume: 0.82, rateMin: 0.97, rateMax: 1.03 });
}

export function playBatCrack() {
  if (sound.isMuted) return false;
  prefetchAll();
  const c = ensureCtx();
  if (!c) return false;
  // ① 硬い芯アタック（「カッ！」）
  playSample('punch_baki', { volume: 0.52, rateMin: 1.18, rateMax: 1.28 });
  // ② アルミ金属バットの非整数倍音共鳴（「カキィィーン！！」＋ 34Hz うなり）
  const now = c.currentTime;
  const pitch = 0.97 + Math.random() * 0.06;
  const modes = [
    { hz: 2160 * pitch, dur: 0.62, gain: 0.24, type: 'triangle' },
    { hz: 2194 * pitch, dur: 0.56, gain: 0.19, type: 'sine' },
    { hz: 3490 * pitch, dur: 0.36, gain: 0.14, type: 'sine' },
    { hz: 4820 * pitch, dur: 0.15, gain: 0.09, type: 'sine' },
  ];
  for (const m of modes) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = m.type;
    osc.frequency.setValueAtTime(m.hz * 1.012, now);
    osc.frequency.exponentialRampToValueAtTime(m.hz, now + 0.025);
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(m.gain, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0006, now + m.dur);
    osc.connect(g).connect(masterBus);
    osc.start(now);
    osc.stop(now + m.dur + 0.02);
  }
  return true;
}

export function playCheckout() {
  playSample('checkout_chime', { volume: 0.92, rateMin: 0.99, rateMax: 1.02 });
}

export function playClean() {
  playSample('clean_mess', { volume: 0.78, rateMin: 0.97, rateMax: 1.03 });
}

export function playScanBeep() {
  playSample('scan_beep', { volume: 0.65, rateMin: 0.99, rateMax: 1.02 });
}

export function playPlaceItem() {
  playSample('place_item', { volume: 0.70, rateMin: 0.95, rateMax: 1.06 });
}

export function playPickupBox() {
  playSample('place_item', { volume: 0.78, rateMin: 0.86, rateMax: 0.92 });
}

export function playRestock() {
  playSample('place_item', { volume: 0.80, rateMin: 0.98, rateMax: 1.04 });
  if (typeof setTimeout === 'function') {
    setTimeout(() => playSample('clean_mess', { volume: 0.62, rateMin: 1.04, rateMax: 1.12 }), 95);
  }
}

export function playStockout() {
  playSample('punch_wrong', { volume: 0.56, rateMin: 0.90, rateMax: 0.96 });
}

export function playRagdollThud(intensity = 'dosa') {
  if (intensity === 'crash') {
    playSample('ragdoll_crash', { volume: 0.95, rateMin: 0.92, rateMax: 1.05 });
  } else {
    playSample('ragdoll_thud', { volume: 0.96, rateMin: 0.92, rateMax: 1.06 });
  }
}

export function playFireworkPop() {
  playSample('firework_pop', { volume: 0.85, rateMin: 0.90, rateMax: 1.12 });
}

export function playCarAlarm() {
  playSample('car_alarm', { volume: 0.78, rateMin: 0.96, rateMax: 1.04 });
}

export function playCarCommute() {
  playSample('car_commute', { volume: 0.88, rateMin: 0.98, rateMax: 1.02 });
}

export function playStreetNoise() {
  playSample('street_noise', { volume: 0.65, rateMin: 0.92, rateMax: 1.08 });
}

export function playBreachCrash() {
  playSample('breach_crash', { volume: 0.98, rateMin: 0.94, rateMax: 1.04 });
}

export function playNuisanceAlert() {
  playSample('nuisance_alert', { volume: 0.72, rateMin: 0.98, rateMax: 1.02 });
}

export function playClear() {
  playSample('shift_clear', { volume: 0.88, rateMin: 0.99, rateMax: 1.01 });
}

export function playGameOver() {
  playSample('gameover', { volume: 0.88, rateMin: 0.96, rateMax: 1.02 });
}
