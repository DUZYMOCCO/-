/**
 * 深夜コンビニ・四番街店 — プロシージャル Web Audio 効果音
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
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoiseBuf(c) {
  if (noiseBuf) return noiseBuf;
  const len = c.sampleRate * 0.6;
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
  g.gain.linearRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

export function unlockSfx() {
  getCtx();
}

export function playDoorChime(eerie = false) {
  const c = getCtx();
  if (!c) return;
  if (eerie) {
    tone(c, 740, 710, 0.28, 'sine', 0.1, 0);
    tone(c, 587, 540, 0.36, 'sine', 0.1, 0.22);
    tone(c, 466, 412, 0.52, 'triangle', 0.09, 0.44);
  } else {
    tone(c, 784, 784, 0.18, 'sine', 0.1, 0);
    tone(c, 659, 659, 0.22, 'sine', 0.1, 0.16);
    tone(c, 523, 523, 0.32, 'sine', 0.09, 0.32);
  }
}

export function playRegisterSale() {
  const c = getCtx();
  if (!c) return;
  tone(c, 1320, 1320, 0.08, 'square', 0.06, 0);
  tone(c, 1760, 1760, 0.14, 'sine', 0.12, 0.08);
  tone(c, 2093, 2093, 0.22, 'sine', 0.09, 0.16);
}

export function playRefuse() {
  const c = getCtx();
  if (!c) return;
  tone(c, 320, 210, 0.16, 'triangle', 0.12, 0);
  tone(c, 240, 140, 0.24, 'triangle', 0.1, 0.09);
}

export function playCctvSwitch() {
  const c = getCtx();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.value = 1800;
  flt.Q.value = 2.5;
  const g = c.createGain();
  g.gain.setValueAtTime(0.08, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.09);
  src.connect(flt).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.1);
  tone(c, 980, 760, 0.05, 'square', 0.04, 0);
}

export function playBackdoorCreak() {
  const c = getCtx();
  if (!c) return;
  tone(c, 190, 92, 0.45, 'sawtooth', 0.07, 0);
  tone(c, 242, 138, 0.36, 'triangle', 0.06, 0.12);
}

export function playBackdoorClose() {
  const c = getCtx();
  if (!c) return;
  tone(c, 115, 48, 0.16, 'sine', 0.2, 0);
  tone(c, 420, 320, 0.08, 'square', 0.04, 0.04);
}

export function playLightOut() {
  const c = getCtx();
  if (!c) return;
  tone(c, 220, 65, 0.32, 'sawtooth', 0.1, 0);
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const g = c.createGain();
  g.gain.setValueAtTime(0.11, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.24);
  src.connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.25);
}

export function playMemoAdd() {
  const c = getCtx();
  if (!c) return;
  tone(c, 520, 440, 0.16, 'triangle', 0.1, 0);
  tone(c, 660, 587, 0.24, 'sine', 0.08, 0.12);
}

export function playGameOver() {
  const c = getCtx();
  if (!c) return;
  tone(c, 140, 38, 0.85, 'sawtooth', 0.18, 0);
  tone(c, 149, 41, 0.82, 'sawtooth', 0.16, 0.02);
  tone(c, 610, 180, 0.65, 'square', 0.1, 0);
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const g = c.createGain();
  g.gain.setValueAtTime(0.2, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.55);
  src.connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.58);
}

export function playDawnClear() {
  const c = getCtx();
  if (!c) return;
  tone(c, 523.25, 523.25, 0.45, 'sine', 0.11, 0);
  tone(c, 659.25, 659.25, 0.5, 'sine', 0.11, 0.16);
  tone(c, 783.99, 783.99, 0.65, 'sine', 0.12, 0.32);
  tone(c, 1046.5, 1046.5, 0.85, 'sine', 0.1, 0.5);
}

export function playBuyUpgrade() {
  const c = getCtx();
  if (!c) return;
  tone(c, 880, 880, 0.09, 'sine', 0.12, 0);
  tone(c, 1175, 1175, 0.18, 'sine', 0.12, 0.08);
}

export function playDoorSlide(opening = true) {
  const c = getCtx();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = 'bandpass';
  flt.frequency.setValueAtTime(opening ? 380 : 620, c.currentTime);
  flt.frequency.exponentialRampToValueAtTime(opening ? 680 : 320, c.currentTime + 0.36);
  flt.Q.value = 1.6;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.linearRampToValueAtTime(0.048, c.currentTime + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.38);
  src.connect(flt).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.4);
}

export function playFootstep(proximity = 0.5) {
  const c = getCtx();
  if (!c) return;
  const vol = 0.03 + Math.max(0, Math.min(1, proximity)) * 0.05;
  tone(c, 125, 58, 0.085, 'triangle', vol, 0);
  const src = c.createBufferSource();
  src.buffer = getNoiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = 'lowpass';
  flt.frequency.value = 460;
  const g = c.createGain();
  g.gain.setValueAtTime(vol * 0.65, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.065);
  src.connect(flt).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + 0.075);
}

let ambienceNodes = null;

export function startAmbience() {
  if (ambienceNodes) return;
  const c = getCtx();
  if (!c) return;

  // ごく静かな深夜の雨音（ループノイズ）
  const rainLen = c.sampleRate * 2;
  const rainBuf = c.createBuffer(1, rainLen, c.sampleRate);
  const rd = rainBuf.getChannelData(0);
  for (let i = 0; i < rainLen; i++) rd[i] = Math.random() * 2 - 1;
  const rainSrc = c.createBufferSource();
  rainSrc.buffer = rainBuf;
  rainSrc.loop = true;
  const rainFlt = c.createBiquadFilter();
  rainFlt.type = 'bandpass';
  rainFlt.frequency.value = 1150;
  rainFlt.Q.value = 0.7;
  const rainGain = c.createGain();
  rainGain.gain.value = 0.013;
  rainSrc.connect(rainFlt).connect(rainGain).connect(c.destination);
  rainSrc.start();

  // かすかな蛍光灯ハム音（60Hz + 120Hz）
  const hum1 = c.createOscillator();
  hum1.type = 'sine';
  hum1.frequency.value = 60;
  const hum2 = c.createOscillator();
  hum2.type = 'sine';
  hum2.frequency.value = 120;
  const humGain = c.createGain();
  humGain.gain.value = 0.0045;
  hum1.connect(humGain);
  hum2.connect(humGain);
  humGain.connect(c.destination);
  hum1.start();
  hum2.start();

  ambienceNodes = { rainSrc, rainFlt, rainGain, hum1, hum2, humGain };
}

export function stopAmbience() {
  if (!ambienceNodes) return;
  const n = ambienceNodes;
  ambienceNodes = null;
  try { n.rainSrc.stop(); } catch {}
  try { n.hum1.stop(); } catch {}
  try { n.hum2.stop(); } catch {}
  try { n.rainSrc.disconnect(); n.rainFlt.disconnect(); n.rainGain.disconnect(); } catch {}
  try { n.hum1.disconnect(); n.hum2.disconnect(); n.humGain.disconnect(); } catch {}
}
