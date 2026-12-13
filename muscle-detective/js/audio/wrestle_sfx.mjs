// muscle-detective/js/audio/wrestle_sfx.mjs
// プロシージャル Web Audio 効果音（外部アセット不要・iOS Safari 初回タップ解放対応）。
// ゴング・打撃ヒット・ハード/ソフト床バンプ重低音・関節極め・決着ファンファーレ。

export function createWrestleSfx() {
  let ctx = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function playGong() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    for (const [freq, gainVal, dur] of [[420, 0.22, 1.3], [635, 0.14, 1.1], [890, 0.08, 0.9]]) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(gainVal, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + dur);
    }
  }

  function playStrikeHit() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function playSlamBump(hardness = 'hard', impactFactor = 1) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    const softening = Number.isFinite(impactFactor) ? Math.max(.85, Math.min(1, impactFactor)) : 1;
    const startHz = (hardness === 'hard' ? 140 : 95) * softening;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    g.gain.setValueAtTime((hardness === 'hard' ? 0.36 : 0.22) * (1 - .6 * (1 - softening)), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  function playWoodBreak() {
    const c=ensureContext();if(!c)return;
    const n=Math.floor(c.sampleRate*.095), b=c.createBuffer(1,n,c.sampleRate), a=b.getChannelData(0);
    let seed=1759;
    for(let i=0;i<n;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      a[i]=(seed/4294967296*2-1)*(1-i/n)**3;
    }
    const src=c.createBufferSource(), f=c.createBiquadFilter(), g=c.createGain();
    src.buffer=b;f.type='bandpass';f.frequency.value=1320;f.Q.value=.67;g.gain.value=.53;
    src.connect(f).connect(g).connect(c.destination);src.start();
  }

  function playSubmissionCinch() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.22);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  return {
    unlock: ensureContext,
    playGong,
    playStrikeHit,
    playSlamBump,
    playWoodBreak,
    playSubmissionCinch,
  };
}
