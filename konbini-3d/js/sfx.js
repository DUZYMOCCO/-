/**
 * 僕、アルバイトォォ！3D — プロシージャル Web Audio 効果音
 */
import { sound } from '../../common/js/audio.js?v=151';

let ctx = null;
let noiseBuf = null;

function getCtx() {
  if (sound.isMuted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function getNoiseBuf(c) {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(c.sampleRate * 0.45);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function tone(c, freq, endFreq, dur, type = 'sine', vol = 0.14, delay = 0) {
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

export function unlockSfx() {
  getCtx();
}

export function playDoorChime() {
  const c = getCtx();
  if (!c) return;
  tone(c, 784, 784, 0.14, 'sine', 0.08, 0);
  tone(c, 659, 659, 0.16, 'sine', 0.08, 0.13);
  tone(c, 523, 523, 0.24, 'sine', 0.07, 0.26);
}

export function playPunchWhiff() {
  const c = getCtx();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.setValueAtTime(620, c.currentTime);
  flt.frequency.exponentialRampToValueAtTime(220, c.currentTime + 0.14);
  const g = c.createGain();
  g.gain.setValueAtTime(0.09, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.16);
  src.connect(flt).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.17);
}

export function playPunchHit() {
  const c = getCtx();
  if (!c) return;
  // 重たいヒット＋ビンタ＋吹っ飛びコミカル音
  tone(c, 180, 46, 0.22, 'sawtooth', 0.22, 0);
  tone(c, 520, 1280, 0.18, 'triangle', 0.14, 0.04);
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const g = c.createGain();
  g.gain.setValueAtTime(0.24, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.14);
  src.connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.15);
}

export function playPunchWrong() {
  const c = getCtx();
  if (!c) return;
  tone(c, 210, 130, 0.26, 'sawtooth', 0.14, 0);
  tone(c, 160, 95, 0.3, 'sawtooth', 0.13, 0.14);
}

export function playCheckout() {
  const c = getCtx();
  if (!c) return;
  tone(c, 1650, 1650, 0.07, 'square', 0.06, 0);
  tone(c, 1980, 1980, 0.15, 'sine', 0.12, 0.08);
  tone(c, 2480, 2480, 0.2, 'sine', 0.08, 0.15);
}

export function playClean() {
  const c = getCtx();
  if (!c) return;
  tone(c, 880, 1320, 0.16, 'sine', 0.1, 0);
  tone(c, 1175, 1760, 0.18, 'sine', 0.09, 0.08);
}

export function playScanBeep() {
  const c = getCtx();
  if (!c) return;
  // コンビニレジの歯切れよいバーコード「ピッ！」
  tone(c, 2450, 2420, 0.075, 'square', 0.07, 0);
}

export function playPlaceItem() {
  const c = getCtx();
  if (!c) return;
  tone(c, 220, 140, 0.055, 'triangle', 0.06, 0);
  tone(c, 280, 170, 0.05, 'triangle', 0.04, 0.09);
}

export function playRagdollThud() {
  const c = getCtx();
  if (!c) return;
  tone(c, 115, 42, 0.16, 'sine', 0.16, 0);
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = 'lowpass';
  flt.frequency.setValueAtTime(340, c.currentTime);
  const g = c.createGain();
  g.gain.setValueAtTime(0.11, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.13);
  src.connect(flt).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.14);
}

export function playNuisanceAlert() {
  const c = getCtx();
  if (!c) return;
  tone(c, 580, 440, 0.12, 'square', 0.07, 0);
  tone(c, 720, 520, 0.14, 'square', 0.07, 0.12);
}

export function playClear() {
  const c = getCtx();
  if (!c) return;
  tone(c, 523.25, 523.25, 0.22, 'triangle', 0.11, 0);
  tone(c, 659.25, 659.25, 0.24, 'triangle', 0.11, 0.14);
  tone(c, 783.99, 783.99, 0.28, 'triangle', 0.12, 0.28);
  tone(c, 1046.5, 1046.5, 0.55, 'triangle', 0.12, 0.42);
}

export function playGameOver() {
  const c = getCtx();
  if (!c) return;
  tone(c, 260, 110, 0.45, 'sawtooth', 0.14, 0);
  tone(c, 180, 72, 0.6, 'sawtooth', 0.14, 0.22);
}
