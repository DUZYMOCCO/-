/**
 * 僕、アルバイトォォ！3D — 実録フォーリー＆物理モデルベル 効果音プレーヤー（v2.3.0）
 * Lumina SFX で事前レンダリングした 22.05kHz 16-bit mono WAV（計287.5KB）を
 * Web Audio AudioBuffer としてデコード・再生し、ボゴォ/バキッ/バシィの殴打音と
 * ガチャン…チィィーン！のレジ会計ベルを低遅延で鳴らす。
 */
import { sound } from '../../common/js/audio.js?v=67';
import { DriveAudio } from './drive-audio.js?v=67';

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
let drive = null;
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
        if (!ab) rawCache.delete(id);
        return ab;
      })
      .catch(() => { rawCache.delete(id); return null; });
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
  if (sound.isMuted || document.hidden) return false;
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

export function updateDriveSound(active, music, speed, pedal, braking) {
  if (!active || sound.isMuted || document.hidden) {
    stopDriveSound();
    return;
  }
  // Only an existing, gesture-unlocked context can produce ambient audio.
  if (ctx?.state !== 'running') {
    stopDriveSound();
    return;
  }
  drive ??= new DriveAudio(ctx, masterBus, async () => {
    const res = await fetch(new URL('../assets/sfx/tokorozawa-drive-loop.mp3', import.meta.url));
    if (!res.ok) throw new Error('Driving BGM HTTP ' + res.status);
    return res.arrayBuffer();
  });
  drive.update(true, music, speed, pedal, braking);
}

export function stopDriveSound() { drive?.stop(); }

export function getSfxDebugState() {
  return {
    total: SFX_IDS.length,
    decoded: bufferCache.size,
    decodedIds: Array.from(bufferCache.keys()),
    ctxState: ctx ? ctx.state : 'none',
    drive: drive?.state ?? {motor:false,music:false,ready:false,failed:false,duration:0},
  };
}

export function playMaterialImpact(kind) {
  if(kind==='panel')playSample('panel_land',{volume:.58,rateMin:.66,rateMax:.91});
  else playSample(kind==='glass'?'glass_fall':'panel_land',{volume:.91,rateMin:.98,rateMax:1.02});
}

export function playRoadSound(kind,strength=1) {
  if(sound.isMuted || document.hidden)return;
  const c=ensureCtx();
  if(!c)return;
  const horn=kind==='horn';
  const metal=['rail','traffic','vending','metal'].includes(kind);
  const volume=.15+.48*strength;
  if(!horn){
    const sample=kind==='shop-glass'?'glass_fall':kind==='wood'?'punch_baki':metal?'ragdoll_crash':'panel_land';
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
