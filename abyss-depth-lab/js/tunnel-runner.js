/**
 * ABYSS DIVE — 3D 回廊＆ブラックホール突入ランナー（Phase 1 独立モジュール / 2D game.js 非依存）
 *
 * 3D 深海探査（dive-3d.js）からシームレスに接続され、
 * 大深度下降海流回廊・上昇海流リフト・3,960 マイル ブラックホール突入を
 * Three.js（tunnel-three.js + Hermes 錆仕上げ .glb 自艇）で駆動する。
 */

import { createTunnelDive } from './tunnel-rules.js?v=6';
import { createTunnelView } from './tunnel-view.js?v=24';
import { createResourceLedger, RESOURCE_KEY } from './resources.js?v=2';
import { storage } from '../../common/js/storage.js';

const VW = 1280;
const VH = 720;

const COMPLETION_TARGET_WY = {
  corridor_down: 7900, // マントル上層・楽園へ着水
  corridor_up: 160,    // 表層基地エリアへ帰還
  blackhole: 7900,     // 突破後の探査復帰先
};

/** 回廊・BH 専用の超軽量 Lumina SFX Web Audio コントローラ（iOS 自動アンロック対応）。 */
function createTunnelAudio(theme) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return { unlock() {}, setMuted() {}, isMuted: () => true, update() {}, playPing() {}, playHit() {}, destroy() {} };
  }
  const ctx = new AudioCtx();
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  const buffers = Object.create(null);
  let unlocked = false;
  let muted = false;
  let destroyed = false;
  let bedWater = null, gainWater = null;
  let bedDrone = null, gainDrone = null;

  const files = {
    underwater: 'abyss-underwater-loop.wav',
    drone: 'abyss-drone-loop.wav',
    sonar: 'abyss-sonar-ping.wav',
    hit: 'abyss-torpedo-hit.wav',
  };

  for (const [k, f] of Object.entries(files)) {
    const url = new URL('../assets/sfx/' + f, import.meta.url).href;
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab)).then((buf) => {
      if (destroyed) return;
      buffers[k] = buf;
      startBeds();
    }).catch(() => {});
  }

  function startBeds() {
    if (!unlocked || destroyed) return;
    if (buffers.underwater && !bedWater) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buffers.underwater;
      src.loop = true;
      g.gain.value = theme === 'blackhole' ? 0.14 : 0.30;
      src.connect(g).connect(master);
      src.start();
      bedWater = src;
      gainWater = g;
    }
    if (buffers.drone && !bedDrone) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buffers.drone;
      src.loop = true;
      g.gain.value = theme === 'blackhole' ? 0.36 : 0.20;
      src.connect(g).connect(master);
      src.start();
      bedDrone = src;
      gainDrone = g;
    }
  }

  function unlock() {
    if (destroyed) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => { unlocked = true; startBeds(); }).catch(() => {});
    } else {
      unlocked = true;
      startBeds();
    }
  }

  function playOne(key, vol = 0.45, rate = 1.0) {
    if (!unlocked || muted || destroyed || !buffers[key]) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buffers[key];
    src.playbackRate.value = rate;
    g.gain.value = vol;
    src.connect(g).connect(master);
    src.start();
  }

  function update(progress, boostAmt) {
    if (!unlocked || destroyed) return;
    const t = ctx.currentTime;
    if (bedWater && gainWater) {
      bedWater.playbackRate.setTargetAtTime(1.0 + boostAmt * 0.42, t, 0.08);
      gainWater.gain.setTargetAtTime((theme === 'blackhole' ? 0.10 * (1 - progress * 0.7) : 0.28) + boostAmt * 0.12, t, 0.08);
    }
    if (bedDrone && gainDrone) {
      const bhPitch = theme === 'blackhole' ? (0.75 + progress * 0.45) : (0.95 + boostAmt * 0.25);
      bedDrone.playbackRate.setTargetAtTime(bhPitch, t, 0.1);
      gainDrone.gain.setTargetAtTime((theme === 'blackhole' ? 0.30 + progress * 0.22 : 0.18) + boostAmt * 0.10, t, 0.1);
    }
  }

  return {
    unlock,
    setMuted: (m) => { muted = !!m; master.gain.value = muted ? 0 : 0.85; },
    isMuted: () => muted,
    update,
    playPing: () => playOne('sonar', 0.42, 1.08),
    playHit: () => playOne('hit', 0.38, 0.85),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      try { if (bedWater) bedWater.stop(); } catch (_) {}
      try { if (bedDrone) bedDrone.stop(); } catch (_) {}
      try { ctx.close(); } catch (_) {}
    },
  };
}

/**
 * 3D 回廊／ブラックホール突入セッションを起動する。
 * @param {object} opts { container, theme, onComplete, onAbort }
 */
export function createTunnelRunner(opts) {
  const container = opts.container;
  const theme = opts.theme || 'corridor_down';
  const onComplete = opts.onComplete || (() => {});
  const onAbort = opts.onAbort || (() => {});

  const ledger = createResourceLedger({
    load: () => storage.get(RESOURCE_KEY, 0),
    save: (v) => storage.set(RESOURCE_KEY, v),
  });

  const rootEl = document.createElement('div');
  rootEl.className = 'trun-root';
  rootEl.innerHTML = `
    <canvas class="trun-canvas" id="trun-canvas"></canvas>
    <div class="trun-top-bar">
      <button type="button" class="trun-btn" id="trun-mute" title="音量切替">🔊</button>
      <button type="button" class="trun-btn" id="trun-abort">× 探査へ戻る</button>
    </div>
    <div class="trun-bottom-bar">
      <button type="button" class="trun-btn shield" id="trun-shield">🛡 バリア: OFF</button>
    </div>
    <div class="trun-clear-overlay hidden" id="trun-clear">
      <div class="trun-clear-card">
        <div class="trun-clear-tag" id="trun-clear-tag">3,960 MILES — EVENT HORIZON</div>
        <div class="trun-clear-title" id="trun-clear-title">ブラックホール通過</div>
        <div class="trun-clear-desc" id="trun-clear-desc">
          地球中心の特異点境界を抜け、4,000 マイルの先——木星内部海へ到達しました。<br />
          液体金属水素と磁力線ホログラムの未踏海域へ進みましょう。
        </div>
        <div class="trun-clear-bonus" id="trun-clear-bonus">獲得資源 +0</div>
        <div class="trun-clear-actions">
          <button type="button" class="trun-btn primary" id="trun-go-jupiter">🪐 木星内部海へ進む</button>
          <button type="button" class="trun-btn" id="trun-back-dive">🌊 地球深海へ戻る</button>
          <button type="button" class="trun-btn" id="trun-retry">↻ もう一度突入</button>
        </div>
      </div>
    </div>
  `;
  container.appendChild(rootEl);

  const cvs = rootEl.querySelector('#trun-canvas');
  const ctx = cvs.getContext('2d');
  const shieldBtn = rootEl.querySelector('#trun-shield');
  const muteBtn = rootEl.querySelector('#trun-mute');
  const abortBtn = rootEl.querySelector('#trun-abort');
  const clearEl = rootEl.querySelector('#trun-clear');
  const clearBonusEl = rootEl.querySelector('#trun-clear-bonus');
  const backDiveBtn = rootEl.querySelector('#trun-back-dive');
  const retryBtn = rootEl.querySelector('#trun-retry');

  const tunnelAudio = createTunnelAudio(theme);
  rootEl.addEventListener('pointerdown', () => tunnelAudio.unlock(), { passive: true });

  const view = { dpr: 1, w: 1280, h: 720, scale: 1, ox: 0, oy: 0 };
  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    view.w = rootEl.clientWidth || window.innerWidth;
    view.h = rootEl.clientHeight || window.innerHeight;
    cvs.width = Math.round(view.w * view.dpr);
    cvs.height = Math.round(view.h * view.dpr);
    view.scale = Math.min(view.w / VW, view.h / VH);
    view.ox = (view.w - VW * view.scale) * 0.5;
    view.oy = (view.h - VH * view.scale) * 0.5;
  }
  resize();
  window.addEventListener('resize', resize);

  const tunnelView = createTunnelView({ ctx, VW, VH });
  let dive = createTunnelDive({ theme });
  let shieldOn = false;
  let finished = false;
  let destroyed = false;

  const keys = {};
  const stick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

  function syncShieldBtn() {
    shieldBtn.textContent = shieldOn ? '🛡 バリア: ON' : '🛡 バリア: OFF';
    shieldBtn.classList.toggle('active', shieldOn);
  }

  const onKeyDown = (e) => {
    tunnelAudio.unlock();
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      shieldOn = !shieldOn;
      syncShieldBtn();
      tunnelAudio.playPing();
    }
    if (e.code === 'Escape') {
      destroy();
      onAbort({ theme });
    }
  };
  const onKeyUp = (e) => { keys[e.code] = false; };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  cvs.addEventListener('pointerdown', (e) => {
    if (finished) return;
    stick.active = true;
    stick.id = e.pointerId;
    stick.ox = e.clientX;
    stick.oy = e.clientY;
    stick.dx = 0;
    stick.dy = 0;
    cvs.setPointerCapture(e.pointerId);
  });
  cvs.addEventListener('pointermove', (e) => {
    if (!stick.active || e.pointerId !== stick.id) return;
    const r = 68;
    const dx = (e.clientX - stick.ox) / r;
    const dy = (e.clientY - stick.oy) / r;
    const m = Math.hypot(dx, dy);
    stick.dx = m > 1 ? dx / m : dx;
    stick.dy = m > 1 ? dy / m : dy;
  });
  const endStick = (e) => {
    if (e.pointerId === stick.id) {
      stick.active = false;
      stick.dx = 0;
      stick.dy = 0;
    }
  };
  cvs.addEventListener('pointerup', endStick);
  cvs.addEventListener('pointercancel', endStick);

  shieldBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    tunnelAudio.unlock();
    shieldOn = !shieldOn;
    syncShieldBtn();
    tunnelAudio.playPing();
  });
  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    tunnelAudio.unlock();
    const next = !tunnelAudio.isMuted();
    tunnelAudio.setMuted(next);
    muteBtn.textContent = next ? '🔇' : '🔊';
  });
  abortBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    destroy();
    onAbort({ theme });
  });
  const goJupiterBtn = rootEl.querySelector('#trun-go-jupiter');
  if (goJupiterBtn) {
    goJupiterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      destroy();
      onComplete({ theme, targetWorldY: 160, targetRealm: 'jupiter', bonus: 0 });
    });
  }
  backDiveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetWorldY = COMPLETION_TARGET_WY[theme] ?? 7900;
    destroy();
    onComplete({ theme, targetWorldY, bonus: 0 });
  });
  retryBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    finished = false;
    clearEl.classList.add('hidden');
    dive = createTunnelDive({ theme });
  });

  let rafId = 0;
  let last = performance.now();

  function loop(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;

    if (!finished) {
      let ix = 0, iy = 0;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      if (keys.KeyW || keys.ArrowUp) iy -= 1;
      if (keys.KeyS || keys.ArrowDown) iy += 1;
      if (stick.active) { ix += stick.dx; iy += stick.dy; }
      const m = Math.hypot(ix, iy);
      if (m > 1) { ix /= m; iy /= m; }

      const res = dive.step(dt, ix, iy, shieldOn);
      const stNow = dive.state();
      tunnelAudio.update(stNow.progress, stNow.boostT > 0 ? 1 : 0);
      if (res.events && res.events.length > 0) {
        for (const ev of res.events) {
          if (ev.kind === 'boost' || ev.kind === 'ring') tunnelAudio.playPing();
          else if (ev.kind === 'wall_hit') tunnelAudio.playHit();
        }
      }
      if (res.done) {
        finished = true;
        const st = dive.state();
        const bonus = Math.max(30, Math.round(st.bonusResource || 0));
        ledger.add(bonus);
        if (theme === 'blackhole') {
          clearBonusEl.textContent = `獲得資源 +${bonus}（保有資源 ${ledger.total()}）`;
          clearEl.classList.remove('hidden');
        } else {
          const targetWorldY = COMPLETION_TARGET_WY[theme] ?? 7900;
          destroy();
          onComplete({ theme, targetWorldY, bonus });
          return;
        }
      }
    }

    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#01040a';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.scale, view.scale);
    ctx.beginPath();
    ctx.rect(0, 0, VW, VH);
    ctx.clip();
    tunnelView.render(dive, shieldOn);
    ctx.restore();
  }
  rafId = requestAnimationFrame(loop);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    tunnelAudio.destroy();
    if (tunnelView && tunnelView.destroy) tunnelView.destroy();
    if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
  }

  return { destroy };
}
