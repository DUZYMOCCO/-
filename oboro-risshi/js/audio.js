/**
 * 朧京立志伝 — 和風Web Audioシンセ効果音
 */
import { sound } from '../../common/js/audio.js?v=151';

let audioCtx = null;

function getCtx() {
  if (sound?.isMuted) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx.state === 'running' ? audioCtx : null;
  } catch {
    return null;
  }
}

export function unlockSfx() {
  try {
    if (sound?.isMuted) return;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch {}
}

function playTone(freq, endFreq, dur, type = 'triangle', gainPeak = 0.08, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch {}
}

export const sfx = {
  slash(combo = 0) {
    const base = 360 + combo * 65;
    playTone(base, 120, 0.09, 'sawtooth', 0.045);
    playTone(base * 2.1, 240, 0.06, 'triangle', 0.03);
  },
  hit() {
    playTone(170, 62, 0.08, 'square', 0.05);
  },
  resist() {
    playTone(980, 740, 0.07, 'sine', 0.055);
    playTone(1460, 1180, 0.06, 'triangle', 0.035, 0.02);
  },
  deflect() {
    // 矢を叩き落とす鋭い金属音
    playTone(1720, 980, 0.09, 'triangle', 0.085);
    playTone(2480, 1620, 0.07, 'sine', 0.055, 0.01);
  },
  talisman() {
    playTone(620, 1120, 0.11, 'sine', 0.045);
    playTone(930, 1480, 0.09, 'triangle', 0.03, 0.02);
  },
  wardBreak() {
    // 鐘のような破魔ブレイク音
    playTone(587, 587, 0.42, 'sine', 0.11);
    playTone(1174, 1160, 0.36, 'triangle', 0.07);
    playTone(1760, 1740, 0.25, 'sine', 0.04);
  },
  barrier() {
    // 和太鼓 + 鈴
    playTone(115, 48, 0.34, 'sine', 0.14);
    playTone(784, 784, 0.28, 'sine', 0.055, 0.02);
    playTone(1175, 1175, 0.24, 'sine', 0.04, 0.06);
  },
  dash() {
    playTone(260, 520, 0.08, 'triangle', 0.035);
  },
  order() {
    // 法螺貝風の低い合図
    playTone(196, 294, 0.18, 'sawtooth', 0.045);
    playTone(294, 294, 0.22, 'triangle', 0.05, 0.12);
  },
  hurt() {
    playTone(135, 58, 0.16, 'sawtooth', 0.065);
  },
  promote() {
    // 平安風の五音階上昇
    [523, 587, 784, 880, 1046].forEach((f, i) => {
      playTone(f, f, 0.26, 'triangle', 0.07, i * 0.08);
    });
  },
  hammer(grade = 0) {
    // 鍛冶の一回打ち。等級が高いほど余韻の金属音が澄む。無音設定では鳴らない。
    playTone(150, 62, 0.12, 'square', 0.07);
    playTone(760 + grade * 120, 640 + grade * 90, 0.09, 'triangle', 0.035 + grade * 0.01, 0.015);
  },
  click() {
    try { sound?.playTap?.(); } catch {}
    playTone(520, 380, 0.045, 'triangle', 0.035);
  },
};
