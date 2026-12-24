/**
 * 真夜中の校舎 UI モジュール（v1.1.0）
 * 懐中電灯で部屋を照らしてカギを3つ集め、気配が来たら隠れて消灯する短編脱出ホラー。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import { SchoolHorrorGame, ROOMS, TOTAL_KEYS, isRoomCleared } from './engine.js?v=2';
import { SchoolRenderer } from './renderer.js?v=2';
import {
  unlockSfx,
  playLightClick,
  playDoorCreak,
  playFootstep,
  playHeartbeat,
  playKeyPickup,
  playLocker,
  playStalkerBreath,
  playScare,
  playGameOver,
  playClear,
} from './sfx.js?v=2';

const STATS_KEY = 'midnight_school_stats_v1';
const ASSET_VER = 'v=1';
const ASSET_KEYS = [
  'bg-entrance',
  'bg-hallway',
  'bg-hallway-east',
  'bg-classroom',
  'bg-infirmary',
  'bg-staffroom',
  'bg-music',
  'bg-locker-pov',
  'entity-stalker',
];
const DIR_ORDER = { '↑': 0, '←': 1, '→': 2, '↓': 3 };

let preloadedAssets = null;

function preloadAssets() {
  if (preloadedAssets) return Promise.resolve(preloadedAssets);
  const map = {};
  return Promise.all(
    ASSET_KEYS.map(
      (key) =>
        new Promise((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            map[key] = img;
            resolve(true);
          };
          img.onerror = () => {
            console.warn('[midnight-school] asset load failed:', key);
            resolve(false);
          };
          img.src = new URL(`../assets/${key}.webp?${ASSET_VER}`, import.meta.url).href;
        })
    )
  ).then(() => {
    preloadedAssets = map;
    return map;
  });
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function defaultStats() {
  return { clears: 0, bestSec: null, endings: [] };
}

export default {
  async prepare() {
    await Promise.all([
      loadCss(new URL('../css/school.css?v=2', import.meta.url).href),
      preloadAssets(),
    ]);
  },

  init(container, onBackToHub) {
    this.container = container;
    this.onBackToHub = onBackToHub;
    this.destroyed = false;
    this.rafId = null;
    this.overTimer = null;
    this.lastTime = 0;
    this.selectedDiff = 'normal';
    this.lastRoomId = '';
    this.dragState = null;

    const raw = storage.get(STATS_KEY, {}) || {};
    this.stats = {
      ...defaultStats(),
      ...raw,
      endings: Array.isArray(raw.endings) ? raw.endings.slice() : [],
    };

    this.game = new SchoolHorrorGame(this.selectedDiff);

    this.buildDOM();
    this.renderer = new SchoolRenderer(this.canvas);
    if (preloadedAssets) this.renderer.setAssets(preloadedAssets);
    else preloadAssets().then((m) => { if (!this.destroyed && this.renderer) this.renderer.setAssets(m); });

    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.viewportEl);

    this.updateSoundBtn();
    this.updateTitleMeta();
    this.syncHUD();

    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="ms-root">
        <header class="ms-header">
          <button type="button" class="ms-icon-btn ms-back-btn" id="ms-back" aria-label="工房にもどる">‹</button>
          <div class="ms-room-pill">
            <span class="ms-room-name" id="ms-room-name">昇降口</span>
            <span class="ms-hud-chips">
              <span id="ms-keys">🔑 0/${TOTAL_KEYS}</span>
            </span>
          </div>
          <button type="button" class="ms-icon-btn" id="ms-map-btn" aria-label="地図（一時停止）">🗺️</button>
          <button type="button" class="ms-icon-btn" id="ms-sound" aria-label="サウンド切替">🔊</button>
        </header>

        <div class="ms-viewport" id="ms-viewport">
          <canvas class="ms-canvas" id="ms-canvas"></canvas>

          <!-- 追跡アラートバナー（探索メッセージとは完全分離） -->
          <div class="ms-alert hidden" id="ms-alert" role="status" aria-live="polite">
            <div class="ms-alert-text" id="ms-alert-text"></div>
            <div class="ms-alert-track"><div class="ms-alert-fill" id="ms-alert-fill"></div></div>
          </div>

          <!-- 探索・取得メッセージ（画面下部） -->
          <div class="ms-notice" id="ms-notice"></div>

          <!-- タイトルモーダル -->
          <div class="ms-modal" id="ms-title-modal">
            <div class="ms-card">
              <div class="ms-title">真夜中の校舎</div>
              <div class="ms-sub">懐中電灯でカギを3つ集め、昇降口から脱出しよう。<br>足音がしたら隠れてライトを消せ。</div>
              <div class="ms-diff-row">
                <button type="button" class="ms-diff-btn active" data-diff="normal">ふつう</button>
                <button type="button" class="ms-diff-btn" data-diff="hard">こわめ</button>
              </div>
              <div class="ms-meta-line" id="ms-title-meta"></div>
              <button type="button" class="ms-btn primary" id="ms-start-btn">入る</button>
            </div>
          </div>

          <!-- ミニマップモーダル（表示中は一時停止） -->
          <div class="ms-modal hidden" id="ms-map-modal">
            <div class="ms-card">
              <div class="ms-title" style="font-size:16px;">校内図（一時停止中）</div>
              <div class="ms-map-grid" id="ms-map-grid"></div>
              <button type="button" class="ms-btn" id="ms-map-close">戻る</button>
            </div>
          </div>

          <!-- ゲームオーバーモーダル -->
          <div class="ms-modal hidden" id="ms-over-modal">
            <div class="ms-card">
              <div class="ms-title danger">捕まった…</div>
              <div class="ms-sub" id="ms-over-reason"></div>
              <div class="ms-btn-row">
                <button type="button" class="ms-btn" id="ms-over-title">もどる</button>
                <button type="button" class="ms-btn primary" id="ms-over-retry">やり直す</button>
              </div>
            </div>
          </div>

          <!-- クリアモーダル -->
          <div class="ms-modal hidden" id="ms-clear-modal">
            <div class="ms-card">
              <div class="ms-title clear" id="ms-clear-title">脱出成功</div>
              <div class="ms-sub" id="ms-clear-epilogue"></div>
              <div class="ms-stats-grid">
                <div class="ms-stat"><div class="ms-stat-val" id="ms-clear-time">00:00</div><div class="ms-stat-lbl">タイム</div></div>
                <div class="ms-stat"><div class="ms-stat-val" id="ms-clear-hide">0</div><div class="ms-stat-lbl">隠れた数</div></div>
                <div class="ms-stat"><div class="ms-stat-val" id="ms-clear-ends">1/2</div><div class="ms-stat-lbl">ED</div></div>
              </div>
              <div class="ms-btn-row">
                <button type="button" class="ms-btn" id="ms-clear-title-btn">もどる</button>
                <button type="button" class="ms-btn primary" id="ms-clear-retry">もう一度</button>
              </div>
            </div>
          </div>
        </div>

        <footer class="ms-deck">
          <div class="ms-exits" id="ms-exits"></div>
          <div class="ms-tools">
            <button type="button" class="ms-tool-btn light-on" id="ms-light-btn">🔦 ライトを消す</button>
            <button type="button" class="ms-tool-btn" id="ms-hide-btn">🚪 隠れ場所なし</button>
          </div>
        </footer>
      </div>
    `;

    const q = (sel) => this.container.querySelector(sel);
    this.viewportEl = q('#ms-viewport');
    this.canvas = q('#ms-canvas');
    this.roomNameEl = q('#ms-room-name');
    this.keysEl = q('#ms-keys');
    this.alertEl = q('#ms-alert');
    this.alertTextEl = q('#ms-alert-text');
    this.alertFillEl = q('#ms-alert-fill');
    this.noticeEl = q('#ms-notice');
    this.exitsEl = q('#ms-exits');
    this.lightBtn = q('#ms-light-btn');
    this.hideBtn = q('#ms-hide-btn');
    this.soundBtn = q('#ms-sound');
    this.titleModal = q('#ms-title-modal');
    this.mapModal = q('#ms-map-modal');
    this.mapGridEl = q('#ms-map-grid');
    this.overModal = q('#ms-over-modal');
    this.clearModal = q('#ms-clear-modal');
    this.titleMetaEl = q('#ms-title-meta');

    q('#ms-back').addEventListener('click', () => {
      this.destroy();
      this.onBackToHub();
    });
    this.soundBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      storage.setSoundMuted(muted);
      this.updateSoundBtn();
      if (!muted) { unlockSfx(); playLightClick(); }
    });
    q('#ms-map-btn').addEventListener('click', () => this.openMap());
    q('#ms-map-close').addEventListener('click', () => this.closeMap());
    this.mapModal.addEventListener('click', (e) => {
      if (e.target === this.mapModal) this.closeMap();
    });

    this.diffBtns = Array.from(this.container.querySelectorAll('.ms-diff-btn'));
    for (const b of this.diffBtns) {
      b.addEventListener('click', () => {
        unlockSfx();
        playLightClick();
        this.selectedDiff = b.dataset.diff === 'hard' ? 'hard' : 'normal';
        this.diffBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.diff === this.selectedDiff));
        this.updateTitleMeta();
      });
    }

    q('#ms-start-btn').addEventListener('click', () => this.startRun());
    q('#ms-over-retry').addEventListener('click', () => this.startRun());
    q('#ms-clear-retry').addEventListener('click', () => this.startRun());
    q('#ms-over-title').addEventListener('click', () => this.returnToTitle());
    q('#ms-clear-title-btn').addEventListener('click', () => this.returnToTitle());

    this.lightBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      unlockSfx();
      this.game.toggleLight();
      this.processEvents();
      this.syncHUD();
    });
    this.hideBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      unlockSfx();
      this.game.toggleHide();
      this.processEvents();
      this.syncHUD();
    });

    this.canvas.addEventListener('pointerdown', (e) => this.onCanvasDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onCanvasMove(e));
    this.canvas.addEventListener('pointerup', (e) => this.onCanvasUp(e));
    this.canvas.addEventListener('pointercancel', () => { this.dragState = null; });
  },

  _pointerNorm(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / Math.max(1, rect.width),
      y: (e.clientY - rect.top) / Math.max(1, rect.height),
      px: e.clientX - rect.left,
      py: e.clientY - rect.top,
    };
  },

  onCanvasDown(e) {
    if (this.game.phase !== 'playing' || this.game.paused || this.game.hiding) return;
    unlockSfx();
    const p = this._pointerNorm(e);
    this.renderer.setBeamTarget(p.x, p.y);
    this.dragState = { startX: p.px, startY: p.py, moved: false };
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
  },

  onCanvasMove(e) {
    if (this.game.phase !== 'playing' || this.game.paused || this.game.hiding) return;
    const p = this._pointerNorm(e);
    this.renderer.setBeamTarget(p.x, p.y);
    if (this.dragState && Math.hypot(p.px - this.dragState.startX, p.py - this.dragState.startY) > 12) {
      this.dragState.moved = true;
    }
  },

  onCanvasUp(e) {
    if (this.game.phase !== 'playing' || this.game.paused || this.game.hiding || !this.dragState) {
      this.dragState = null;
      return;
    }
    const p = this._pointerNorm(e);
    const wasTap = !this.dragState.moved;
    this.dragState = null;
    if (!wasTap || !this.game.lightOn) return;

    const spots = this.game.getActiveHotspots();
    let hit = null;
    let bestD = Infinity;
    for (const hs of spots) {
      const d = Math.hypot(p.x - hs.x, p.y - hs.y);
      if (d <= hs.r * 1.15 && d < bestD) {
        bestD = d;
        hit = hs;
      }
    }
    if (hit) {
      this.game.inspectHotspot(hit.id);
      this.processEvents();
      this.syncHUD();
    }
  },

  handleResize() {
    const rect = this.viewportEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) this.renderer.resize(rect.width, rect.height);
  },

  updateSoundBtn() {
    this.soundBtn.textContent = sound.isMuted ? '🔇' : '🔊';
  },

  updateTitleMeta() {
    const best = this.stats.bestSec !== null ? formatTime(this.stats.bestSec) : '--:--';
    this.titleMetaEl.textContent = `脱出 ${this.stats.clears}回 · ベスト ${best} · ED ${this.stats.endings.length}/2`;
  },

  clearOverTimer() {
    if (this.overTimer) {
      clearTimeout(this.overTimer);
      this.overTimer = null;
    }
  },

  startRun() {
    this.clearOverTimer();
    unlockSfx();
    playLightClick();
    this.titleModal.classList.add('hidden');
    this.mapModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.lastRoomId = '';
    this.game.start(this.selectedDiff);
    this.renderer.setBeamTarget(0.5, 0.5);
    this.syncHUD();
  },

  returnToTitle() {
    this.clearOverTimer();
    playLightClick();
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.mapModal.classList.add('hidden');
    this.titleModal.classList.remove('hidden');
    this.game.resetToTitle();
    this.updateTitleMeta();
    this.syncHUD();
  },

  openMap() {
    if (this.game.phase !== 'playing') return;
    this.game.setPaused(true);
    this.mapGridEl.innerHTML = '';

    const adjacent = new Set(this.game.getRoom().exits.map((ex) => ex.to));
    for (let y = -1; y <= 2; y++) {
      for (let x = -1; x <= 1; x++) {
        const room = Object.values(ROOMS).find((r) => r.grid.x === x && r.grid.y === y);
        const cell = document.createElement('div');
        if (!room) {
          cell.style.visibility = 'hidden';
        } else {
          const isCur = room.id === this.game.roomId;
          const isVis = this.game.visited.has(room.id);
          const isAdj = adjacent.has(room.id);
          const cleared = isVis && isRoomCleared(room.id, this.game);
          if (isCur) {
            cell.className = 'ms-map-cell current';
            cell.innerHTML = `<span>${room.name}</span><span class="ms-map-tag">${cleared ? '✓' : '現在地'}</span>`;
          } else if (isVis) {
            cell.className = 'ms-map-cell visited' + (cleared ? ' cleared' : '');
            cell.innerHTML = `<span>${room.name}</span><span class="ms-map-tag${cleared ? '' : ' pending'}">${cleared ? '✓ 済' : '・'}</span>`;
          } else if (isAdj) {
            cell.className = 'ms-map-cell unexplored';
            cell.innerHTML = `<span>${room.name}</span><span class="ms-map-tag pending">未探索</span>`;
          } else {
            cell.className = 'ms-map-cell unexplored';
            cell.textContent = '？？？';
          }
        }
        this.mapGridEl.appendChild(cell);
      }
    }
    this.mapModal.classList.remove('hidden');
  },

  closeMap() {
    this.mapModal.classList.add('hidden');
    this.game.setPaused(false);
  },

  processEvents() {
    const events = this.game.drainEvents();
    for (const ev of events) {
      if (ev.type === 'lightClick') playLightClick();
      else if (ev.type === 'doorCreak') playDoorCreak();
      else if (ev.type === 'footstep') playFootstep(ev.proximity);
      else if (ev.type === 'heartbeat') playHeartbeat(ev.fast);
      else if (ev.type === 'keyPickup') playKeyPickup();
      else if (ev.type === 'lockerToggle') playLocker(ev.entering);
      else if (ev.type === 'stalkerBreath') playStalkerBreath();
      else if (ev.type === 'scare') playScare(ev.scareKind);
      else if (ev.type === 'gameover') {
        playGameOver();
        this.clearOverTimer();
        this.overTimer = setTimeout(() => {
          this.overTimer = null;
          if (this.destroyed || this.game.phase !== 'gameover') return;
          this.container.querySelector('#ms-over-reason').textContent = this.game.gameOverReason;
          this.overModal.classList.remove('hidden');
        }, 620);
      } else if (ev.type === 'clear') {
        playClear();
        this.showClear();
      }
    }
  },

  showClear() {
    const isTrue = this.game.ending === 'true';
    this.stats.clears = (this.stats.clears || 0) + 1;
    const sec = Math.floor(this.game.elapsedSec);
    if (this.stats.bestSec === null || sec < this.stats.bestSec) this.stats.bestSec = sec;
    if (!this.stats.endings.includes(this.game.ending)) this.stats.endings.push(this.game.ending);
    storage.set(STATS_KEY, this.stats);
    storage.setHighScore('midnight-school', this.stats.clears);

    const q = (sel) => this.container.querySelector(sel);
    q('#ms-clear-title').textContent = isTrue ? '真エンディング・脱出成功' : '脱出成功';
    q('#ms-clear-epilogue').textContent = isTrue
      ? '古い名札を昇降口に残した。冷たい風の向こうで、誰かが「ありがとう」と囁いた気がした。'
      : '鎖を外し、冷たい夜風の中へ飛び出した。校舎の窓にまだ、誰かの影が立っている。';
    q('#ms-clear-time').textContent = formatTime(this.game.elapsedSec);
    q('#ms-clear-hide').textContent = String(this.game.hideCount);
    q('#ms-clear-ends').textContent = `${this.stats.endings.length}/2`;
    this.clearModal.classList.remove('hidden');
  },

  syncHUD() {
    const g = this.game;
    const room = g.getRoom();
    const cleared = isRoomCleared(g.roomId, g);
    this.roomNameEl.innerHTML = `${g.hiding ? `${room.name}（潜伏中）` : room.name}${cleared ? '<span class="ms-room-done">✓</span>' : ''}`;
    this.keysEl.textContent = `🔑 ${g.keys.size}/${TOTAL_KEYS}${g.hasNameTag ? ' 🏷' : ''}${g.wideBeam ? ' 🔦+' : ''}`;

    // 追跡アラートバナー（残り時間バー付き）
    const banner = g.getStalkerBanner();
    if (banner) {
      this.alertEl.className = `ms-alert ${banner.level}`;
      this.alertTextEl.textContent = banner.text;
      this.alertFillEl.style.width = `${Math.round(banner.progress * 100)}%`;
    } else {
      this.alertEl.className = 'ms-alert hidden';
    }

    // 移動ボタンは方角順（↑ ← → ↓）で並べる
    if (this.lastRoomId !== g.roomId) {
      this.lastRoomId = g.roomId;
      this.exitsEl.innerHTML = '';
      const sorted = room.exits.slice().sort((a, b) => (DIR_ORDER[a.dir] ?? 9) - (DIR_ORDER[b.dir] ?? 9));
      for (const ex of sorted) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ms-exit-btn';
        b.textContent = `${ex.dir} ${ex.label}`;
        b.addEventListener('click', () => {
          unlockSfx();
          this.game.moveTo(ex.to);
          this.processEvents();
          this.syncHUD();
        });
        this.exitsEl.appendChild(b);
      }
    }

    const disableMove = g.phase !== 'playing' || g.paused || g.hiding;
    for (const b of this.exitsEl.children) b.disabled = disableMove;

    // 行動動詞ラベル（押すと何が起きるか迷わない）
    const urgentLightOff = g.hiding && g.stalkerState === 'passing' && g.lightOn;
    this.lightBtn.disabled = g.phase !== 'playing' || g.paused;
    this.lightBtn.classList.toggle('light-on', g.lightOn && !urgentLightOff);
    this.lightBtn.classList.toggle('alert', urgentLightOff);
    this.lightBtn.textContent = urgentLightOff
      ? '🔦 今すぐ消す！'
      : g.lightOn
      ? '🔦 ライトを消す'
      : '🔦 ライトをつける';

    const canHide = !!room.hideSpot;
    const lockedInside = g.hiding && g.stalkerState === 'passing';
    const safeToExit = g.hiding && !lockedInside;
    this.hideBtn.disabled = g.phase !== 'playing' || g.paused || lockedInside || (!canHide && !g.hiding);
    this.hideBtn.classList.toggle('hiding', lockedInside);
    this.hideBtn.classList.toggle('safe-exit', safeToExit);
    this.hideBtn.classList.toggle('alert', !g.hiding && (g.stalkerState === 'near' || g.stalkerState === 'hunt') && canHide);
    this.hideBtn.textContent = lockedInside
      ? '⏳ 通過中…待て'
      : safeToExit
      ? '🚪 外に出る（安全）'
      : canHide
      ? `🚪 隠れる（${room.hideSpot.short}）`
      : '🚪 隠れ場所なし';

    if (g.notice) {
      this.noticeEl.textContent = g.notice.text;
      this.noticeEl.className = `ms-notice show ${g.notice.tone}`;
    } else {
      this.noticeEl.className = 'ms-notice';
    }
  },

  loop(now) {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.game.step(dt);
    this.processEvents();
    this.syncHUD();
    this.renderer.render(this.game, dt);

    this.rafId = requestAnimationFrame(this.loop);
  },

  destroy() {
    this.destroyed = true;
    this.clearOverTimer();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  },
};
