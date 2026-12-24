/**
 * 真夜中の校舎 UI モジュール（v1.2.2）
 * 懐中電灯で部屋を照らし、ランダム配置のカギ3つを集め、3種のおばけをやり過ごして脱出。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import { SchoolHorrorGame, ROOMS, TOTAL_KEYS, isRoomCleared } from './engine.js?v=5';
import { SchoolRenderer } from './renderer.js?v=5';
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
  playChimeEerie,
  playShadowWhisper,
  playShadowBanish,
} from './sfx.js?v=3';

const STATS_KEY = 'midnight_school_stats_v1';
const ASSET_VER = 'v=2';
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
  'entity-shadow',
  'entity-girl',
];

// SVG ミニチュア校内図レイアウト（部屋矩形＋扉＋階段）
const MAP_RECTS = {
  stairwell: { x: 112, y: 12, w: 76, h: 42 },
  staffroom: { x: 12, y: 74, w: 78, h: 52 },
  hall_east: { x: 112, y: 74, w: 76, h: 52 },
  music: { x: 210, y: 74, w: 78, h: 52 },
  classroom: { x: 12, y: 146, w: 78, h: 52 },
  hall_west: { x: 112, y: 146, w: 76, h: 52 },
  infirmary: { x: 210, y: 146, w: 78, h: 52 },
  entrance: { x: 102, y: 218, w: 96, h: 46 },
};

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

function buildFloorplanSVG(game) {
  const adjacent = new Set(game.getRoom().exits.map((ex) => ex.to));
  const lines = [
    // 廊下接続（太い通路帯）
    '<line x1="150" y1="54" x2="150" y2="74" stroke="#475569" stroke-width="14"/>',
    '<line x1="90" y1="100" x2="112" y2="100" stroke="#475569" stroke-width="14"/>',
    '<line x1="188" y1="100" x2="210" y2="100" stroke="#475569" stroke-width="14"/>',
    '<line x1="150" y1="126" x2="150" y2="146" stroke="#475569" stroke-width="16"/>',
    '<line x1="90" y1="172" x2="112" y2="172" stroke="#475569" stroke-width="14"/>',
    '<line x1="188" y1="172" x2="210" y2="172" stroke="#475569" stroke-width="14"/>',
    '<line x1="150" y1="198" x2="150" y2="218" stroke="#475569" stroke-width="16"/>',
  ];

  const nodes = Object.entries(MAP_RECTS).map(([id, r]) => {
    const room = ROOMS[id];
    const isCur = id === game.roomId;
    const isVis = game.visited.has(id);
    const isAdj = adjacent.has(id);
    const hasSlot = !!(game.layout && game.layout[id]);
    const cleared = isVis && isRoomCleared(id, game);

    let fill = '#0d121b';
    let stroke = '#334155';
    let dash = 'stroke-dasharray="4 3"';
    let textCol = '#64748b';
    let statusBadge = '';

    if (isCur) {
      fill = '#2a230f';
      stroke = '#facc15';
      dash = '';
      textCol = '#fef08a';
      if (hasSlot) statusBadge = cleared ? '✓' : '？';
    } else if (isVis) {
      if (hasSlot) {
        fill = cleared ? '#0b221a' : '#1b2230';
        stroke = cleared ? '#10b981' : '#f59e0b';
        dash = '';
        textCol = '#f1f5f9';
        statusBadge = cleared ? '✓' : '？';
      } else {
        // 廊下・昇降口は誤解を招く橙「？」を出さない
        fill = '#151c28';
        stroke = '#475569';
        dash = '';
        textCol = '#cbd5e1';
      }
    } else if (isAdj) {
      fill = '#111827';
      stroke = '#64748b';
      dash = 'stroke-dasharray="3 3"';
      textCol = '#94a3b8';
    }

    const label = isVis || isAdj ? room.name : '？？？';
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;

    let extra = '';
    if (id === 'stairwell' && (isVis || isAdj)) {
      extra =
        `<line x1="${r.x + 12}" y1="${r.y + 8}" x2="${r.x + r.w - 12}" y2="${r.y + 8}" stroke="${stroke}" stroke-width="1" opacity="0.5"/>` +
        `<line x1="${r.x + 12}" y1="${r.y + 13}" x2="${r.x + r.w - 12}" y2="${r.y + 13}" stroke="${stroke}" stroke-width="1" opacity="0.5"/>`;
    }
    if (id === 'entrance') {
      extra = `<text x="${cx}" y="${r.y + r.h - 4}" text-anchor="middle" font-size="10" fill="${game.keys.size >= TOTAL_KEYS ? '#34d399' : '#94a3b8'}">${game.keys.size >= TOTAL_KEYS ? '🔓 出口' : '🔒 出口'}</text>`;
    }

    const curDot = isCur
      ? `<text x="${r.x + 9}" y="${r.y + 11}" text-anchor="middle" font-size="9" font-weight="900" fill="#facc15">●</text>`
      : '';
    const rightBadge = statusBadge
      ? `<text x="${r.x + r.w - 10}" y="${r.y + 11}" text-anchor="middle" font-size="10" font-weight="900" fill="${cleared ? '#34d399' : '#fbbf24'}">${statusBadge}</text>`
      : '';

    return `
      <g>
        <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${isCur ? 2.4 : 1.5}" ${dash}/>
        ${extra}
        <text x="${cx}" y="${cy + (id === 'entrance' ? -5 : 1)}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-weight="700" fill="${textCol}">${label}</text>
        ${curDot}
        ${rightBadge}
      </g>
    `;
  });

  return `<svg viewBox="0 0 300 276" class="ms-map-svg" aria-label="校内見取り図">${lines.join('')}${nodes.join('')}</svg>`;
}

export default {
  async prepare() {
    await Promise.all([
      loadCss(new URL('../css/school.css?v=5', import.meta.url).href),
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
      <div class="ms-root is-title" id="ms-root">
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

          <div class="ms-alert hidden" id="ms-alert" role="status" aria-live="polite">
            <div class="ms-alert-text" id="ms-alert-text"></div>
            <div class="ms-alert-track"><div class="ms-alert-fill" id="ms-alert-fill"></div></div>
          </div>

          <div class="ms-notice" id="ms-notice"></div>

          <!-- タイトルモーダル -->
          <div class="ms-modal" id="ms-title-modal">
            <div class="ms-card">
              <div class="ms-title">真夜中の校舎</div>
              <div class="ms-sub">懐中電灯でカギを3つ集め、昇降口から脱出しよう。<br>気配に合わせて「消灯・隠れる・照らす」でやり過ごせ。</div>
              <div class="ms-diff-row">
                <button type="button" class="ms-diff-btn active" data-diff="normal">ふつう</button>
                <button type="button" class="ms-diff-btn" data-diff="hard">こわめ</button>
              </div>
              <div class="ms-meta-line" id="ms-title-meta"></div>
              <button type="button" class="ms-btn primary" id="ms-start-btn">入る</button>
            </div>
          </div>

          <!-- ミニチュア校内図モーダル（表示中は一時停止） -->
          <div class="ms-modal hidden" id="ms-map-modal">
            <div class="ms-card">
              <div class="ms-title" style="font-size:16px;">校内図（一時停止中）</div>
              <div class="ms-map-svg-wrap" id="ms-map-wrap"></div>
              <div class="ms-map-legend">
                <span>● 現在地</span><span>✓ 回収済</span><span>？ 未回収</span><span>点線 未訪問</span>
              </div>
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
                <div class="ms-stat"><div class="ms-stat-val" id="ms-clear-hide">0</div><div class="ms-stat-lbl">回避</div></div>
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
    this.rootEl = q('#ms-root');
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
    this.mapWrapEl = q('#ms-map-wrap');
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
    this.dragState = { lastX: p.px, lastY: p.py, totalMove: 0, downTime: performance.now() };
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
  },

  onCanvasMove(e) {
    if (this.game.phase !== 'playing' || this.game.paused || this.game.hiding) return;
    const p = this._pointerNorm(e);
    this.renderer.setBeamTarget(p.x, p.y);
    if (this.dragState) {
      this.dragState.totalMove += Math.hypot(p.px - this.dragState.lastX, p.py - this.dragState.lastY);
      this.dragState.lastX = p.px;
      this.dragState.lastY = p.py;
    }
  },

  onCanvasUp(e) {
    if (this.game.phase !== 'playing' || this.game.paused || this.game.hiding || !this.dragState) {
      this.dragState = null;
      return;
    }
    const p = this._pointerNorm(e);
    const elapsed = performance.now() - this.dragState.downTime;
    const isShortTap = this.dragState.totalMove <= 8 && elapsed <= 280;
    this.dragState = null;
    if (!isShortTap || !this.game.lightOn) return;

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
    this.renderer.resetBeamCenter();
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
    this.mapWrapEl.innerHTML = buildFloorplanSVG(this.game);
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
      else if (ev.type === 'eerieChime') playChimeEerie();
      else if (ev.type === 'shadowWhisper') playShadowWhisper();
      else if (ev.type === 'shadowBanish') playShadowBanish();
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
    q('#ms-clear-hide').textContent = String(this.game.hideCount + this.game.banishCount);
    q('#ms-clear-ends').textContent = `${this.stats.endings.length}/2`;
    this.clearModal.classList.remove('hidden');
  },

  syncHUD() {
    const g = this.game;
    this.rootEl.classList.toggle('is-title', g.phase === 'title');

    const room = g.getRoom();
    const hasSlot = !!(g.layout && g.layout[g.roomId]);
    const cleared = hasSlot && isRoomCleared(g.roomId, g);
    this.roomNameEl.innerHTML = `${g.hiding ? `${room.name}（潜伏中）` : room.name}${cleared ? '<span class="ms-room-done">✓</span>' : ''}`;
    this.keysEl.textContent = `🔑 ${g.keys.size}/${TOTAL_KEYS}${g.hasNameTag ? ' 🏷' : ''}${g.wideBeam ? ' 🔦+' : ''}`;

    const banner = g.getStalkerBanner();
    if (banner) {
      this.alertEl.className = `ms-alert ${banner.level}`;
      this.alertTextEl.textContent = banner.text;
      this.alertFillEl.style.width = `${Math.round(banner.progress * 100)}%`;
    } else {
      this.alertEl.className = 'ms-alert hidden';
    }

    if (this.lastRoomId !== g.roomId) {
      this.lastRoomId = g.roomId;
      this.exitsEl.innerHTML = '';
      const byDir = Object.fromEntries(room.exits.map((ex) => [ex.dir, ex]));
      const makeBtn = (ex) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ms-exit-btn';
        b.textContent = `${ex.dir} ${ex.label}`;
        b.addEventListener('click', () => {
          unlockSfx();
          if (this.game.moveTo(ex.to)) {
            this.renderer.resetBeamCenter();
          }
          this.processEvents();
          this.syncHUD();
        });
        return b;
      };
      const makeSpacer = () => {
        const s = document.createElement('div');
        s.className = 'ms-exit-spacer';
        return s;
      };

      if (room.exits.length >= 2) {
        // 地図と完全一致する十字（3列）配置
        this.exitsEl.className = 'ms-exits compass';
        const slots = [
          byDir['←'] || null,
          byDir['↑'] || null,
          byDir['→'] || null,
        ];
        for (const ex of slots) this.exitsEl.appendChild(ex ? makeBtn(ex) : makeSpacer());
        if (byDir['↓']) {
          this.exitsEl.appendChild(makeSpacer());
          this.exitsEl.appendChild(makeBtn(byDir['↓']));
          this.exitsEl.appendChild(makeSpacer());
        }
      } else {
        this.exitsEl.className = 'ms-exits';
        for (const ex of room.exits) this.exitsEl.appendChild(makeBtn(ex));
      }
    }

    const disableMove = g.phase !== 'playing' || g.paused || g.hiding;
    for (const el of this.exitsEl.children) {
      if (el.tagName === 'BUTTON') el.disabled = disableMove;
    }

    // 行動が必要な時だけライトボタンを強調発光させる（平常時はニュートラル）
    const urgentLightOff =
      g.lightOn &&
      ((g.ghostType === 'patrol' && (g.stalkerState === 'near' || g.stalkerState === 'hunt' || g.stalkerState === 'passing')) ||
        (g.ghostType === 'statue_girl' && (g.stalkerState === 'near' || g.stalkerState === 'hunt')));
    const urgentLightOn =
      !g.lightOn &&
      g.ghostType === 'shadow_glare' &&
      (g.stalkerState === 'near' || g.stalkerState === 'hunt');

    this.lightBtn.disabled = g.phase !== 'playing' || g.paused;
    this.lightBtn.classList.toggle('light-on', g.lightOn && !urgentLightOff);
    this.lightBtn.classList.toggle('alert', urgentLightOff);
    this.lightBtn.classList.toggle('light-need', urgentLightOn);
    this.lightBtn.textContent = urgentLightOff
      ? '🔦 今すぐ消す！'
      : urgentLightOn
      ? '🔦 つけて照らせ！'
      : g.lightOn
      ? '🔦 ライトを消す'
      : '🔦 ライトをつける';

    const canHide = !!room.hideSpot;
    const lockedInside = g.hiding && g.stalkerState === 'passing';
    const safeToExit = g.hiding && !lockedInside;
    const urgentHide =
      !g.hiding &&
      g.ghostType === 'patrol' &&
      (g.stalkerState === 'near' || g.stalkerState === 'hunt') &&
      canHide;

    this.hideBtn.disabled = g.phase !== 'playing' || g.paused || lockedInside || (!canHide && !g.hiding);
    this.hideBtn.classList.toggle('hiding', lockedInside);
    this.hideBtn.classList.toggle('safe-exit', safeToExit);
    this.hideBtn.classList.toggle('alert', urgentHide);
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

    const beam = this.renderer.getBeamNorm();
    this.game.updateBeam(beam.x, beam.y);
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
