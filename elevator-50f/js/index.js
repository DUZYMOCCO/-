/**
 * 50Fエレベーター UI モジュール（v1.2.0 実写ホラー拡充＋1階ずつモード）
 * 「閉」ボタン1つで人間4種だけを乗せ、異変16種（擬態8＋純怪物8）を締め出して1階を目指す。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import { ElevatorGame, DIFFICULTIES, CLOSE_DEBOUNCE, ANOMALY_CATALOG } from './engine.js?v=4';
import { ElevatorRenderer } from './renderer.js?v=4';
import {
  unlockSfx,
  playChime,
  playDoorSlide,
  playFootstep,
  playReveal,
  playRescue,
  playDoorBang,
  playButtonClick,
  playGameOver,
  playClear,
  playBlackout,
  playBlinkStatic,
} from './sfx.js?v=4';

const STATS_KEY = 'elevator50f_stats_v1';
const ASSET_VER = 'v=3';
const ASSET_FILES = [
  'bg-hallway-normal',
  'bg-hallway-red',
  'bg-hallway-ruin',
  'human-salaryman',
  'human-office-woman',
  'human-guard',
  'human-student',
  'mimic-neck-snap',
  'mimic-tall-stretch',
  'mimic-jaw-split',
  'mimic-faceless',
  'mimic-fake-guard',
  'mimic-twin-head',
  'mimic-vortex-face',
  'mimic-many-eyes',
  'monster-stalker',
  'monster-inverted',
  'monster-crawler',
  'monster-long-hair',
  'monster-peeker',
  'monster-doll',
  'monster-shadow-tall',
  'monster-nurse',
];

let preloadedAssets = null;

function preloadAssets() {
  if (preloadedAssets) return Promise.resolve(preloadedAssets);
  const map = {};
  const tasks = ASSET_FILES.map(
    (key) =>
      new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          map[key] = img;
          resolve(true);
        };
        img.onerror = () => {
          console.warn('[elevator-50f] asset load failed:', key);
          resolve(false);
        };
        img.src = new URL(`../assets/${key}.webp?${ASSET_VER}`, import.meta.url).href;
      })
  );
  return Promise.all(tasks).then(() => {
    preloadedAssets = map;
    return map;
  });
}

function defaultStats() {
  return {
    normal: { bestRescued: 0, clears: 0 },
    hard: { bestRescued: 0, clears: 0 },
    all_floors: { bestRescued: 0, clears: 0 },
    seenAnomalies: [],
  };
}

export default {
  async prepare() {
    await Promise.all([
      loadCss(new URL('../css/elevator.css?v=4', import.meta.url).href),
      preloadAssets(),
    ]);
  },

  init(container, onBackToHub) {
    this.container = container;
    this.onBackToHub = onBackToHub;
    this.destroyed = false;
    this.rafId = null;
    this.overModalTimer = null;
    this.lastTime = 0;
    this.selectedDiff = 'normal';

    const rawStats = storage.get(STATS_KEY, {}) || {};
    this.stats = {
      ...defaultStats(),
      ...rawStats,
      seenAnomalies: Array.isArray(rawStats.seenAnomalies) ? rawStats.seenAnomalies.slice() : [],
    };

    this.game = new ElevatorGame(this.selectedDiff);

    this.buildDOM();
    this.renderer = new ElevatorRenderer(this.canvas);
    if (preloadedAssets) {
      this.renderer.setAssets(preloadedAssets);
    } else {
      preloadAssets().then((map) => {
        if (!this.destroyed && this.renderer) this.renderer.setAssets(map);
      });
    }
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.viewportEl);

    this.updateSoundBtn();
    this.updateBestText();
    this.syncHUD();

    this.bindGlobalEvents();
    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="elev-root">
        <header class="elev-header">
          <button type="button" class="elev-icon-btn elev-back-btn" id="elev-back" aria-label="工房にもどる">‹</button>
          <div class="elev-led-panel" aria-live="polite">
            <span class="elev-led-floor" id="elev-floor">50F</span>
            <span class="elev-led-arrow idle" id="elev-arrow">▼</span>
          </div>
          <div class="elev-rescue-pill" aria-label="救助人数">
            <span class="elev-rescue-icon">🧑</span>
            <span id="elev-rescued">0</span>
          </div>
          <button type="button" class="elev-icon-btn" id="elev-sound" aria-label="サウンド切替">🔊</button>
        </header>

        <div class="elev-viewport" id="elev-viewport">
          <canvas class="elev-canvas" id="elev-canvas"></canvas>
          <div class="elev-toast" id="elev-toast"></div>

          <!-- タイトルモーダル -->
          <div class="elev-modal" id="elev-title-modal">
            <div class="elev-modal-card">
              <div class="elev-modal-title">50Fエレベーター</div>
              <div class="elev-modal-sub">人間だけ乗せて1階へ。<br>化け物が入る前に「閉」を押せ。</div>
              <div class="elev-diff-row">
                <button type="button" class="elev-diff-btn active" data-diff="normal">ふつう</button>
                <button type="button" class="elev-diff-btn" data-diff="hard">むずかしい</button>
                <button type="button" class="elev-diff-btn" data-diff="all_floors">1階ずつ</button>
              </div>
              <div class="elev-best-line" id="elev-title-best"></div>
              <div class="elev-anomaly-count" id="elev-title-anomalies"></div>
              <button type="button" class="elev-btn primary" id="elev-start-btn">降りる</button>
            </div>
          </div>

          <!-- ゲームオーバーモーダル -->
          <div class="elev-modal hidden" id="elev-over-modal">
            <div class="elev-modal-card">
              <div class="elev-modal-title danger">GAME OVER</div>
              <div class="elev-modal-sub" id="elev-over-reason"></div>
              <div class="elev-stats-grid">
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-over-floor">50F</div>
                  <div class="elev-stat-lbl">到達階</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-over-rescued">0</div>
                  <div class="elev-stat-lbl">救助</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-over-escapes">0</div>
                  <div class="elev-stat-lbl">阻止</div>
                </div>
              </div>
              <div class="elev-btn-row">
                <button type="button" class="elev-btn" id="elev-over-title">もどる</button>
                <button type="button" class="elev-btn primary" id="elev-over-retry">もう一回</button>
              </div>
            </div>
          </div>

          <!-- クリアモーダル -->
          <div class="elev-modal hidden" id="elev-clear-modal">
            <div class="elev-modal-card">
              <div class="elev-modal-title clear">1F 到着</div>
              <div class="elev-rank" id="elev-clear-rank">A</div>
              <div class="elev-modal-sub" id="elev-clear-epilogue"></div>
              <div class="elev-stats-grid">
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-rescued">0</div>
                  <div class="elev-stat-lbl">救助</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-missed">0</div>
                  <div class="elev-stat-lbl">見送り</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-escapes">0</div>
                  <div class="elev-stat-lbl">阻止</div>
                </div>
              </div>
              <div class="elev-anomaly-count" id="elev-clear-anomalies"></div>
              <div class="elev-btn-row">
                <button type="button" class="elev-btn" id="elev-clear-title">もどる</button>
                <button type="button" class="elev-btn primary" id="elev-clear-retry">もう一回</button>
              </div>
            </div>
          </div>
        </div>

        <footer class="elev-panel">
          <button type="button" class="elev-close-btn" id="elev-close-btn" disabled aria-label="閉める">
            <span class="elev-close-icon">▶◀</span>
            <span>閉</span>
          </button>
        </footer>
      </div>
    `;

    const q = (sel) => this.container.querySelector(sel);
    this.viewportEl = q('#elev-viewport');
    this.canvas = q('#elev-canvas');
    this.floorEl = q('#elev-floor');
    this.arrowEl = q('#elev-arrow');
    this.rescuedEl = q('#elev-rescued');
    this.soundBtn = q('#elev-sound');
    this.toastEl = q('#elev-toast');
    this.closeBtn = q('#elev-close-btn');
    this.titleModal = q('#elev-title-modal');
    this.overModal = q('#elev-over-modal');
    this.clearModal = q('#elev-clear-modal');
    this.titleBestEl = q('#elev-title-best');
    this.titleAnomEl = q('#elev-title-anomalies');

    q('#elev-back').addEventListener('click', () => {
      this.destroy();
      this.onBackToHub();
    });

    this.soundBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      storage.setSoundMuted(muted);
      this.updateSoundBtn();
      if (!muted) {
        unlockSfx();
        playButtonClick();
      }
    });

    this.diffBtns = Array.from(this.container.querySelectorAll('.elev-diff-btn'));
    for (const btn of this.diffBtns) {
      btn.addEventListener('click', () => {
        unlockSfx();
        playButtonClick();
        this.selectedDiff = DIFFICULTIES[btn.dataset.diff] ? btn.dataset.diff : 'normal';
        this.diffBtns.forEach((b) => b.classList.toggle('active', b.dataset.diff === this.selectedDiff));
        this.updateBestText();
      });
    }

    q('#elev-start-btn').addEventListener('click', () => this.startRun());
    q('#elev-over-retry').addEventListener('click', () => this.startRun());
    q('#elev-clear-retry').addEventListener('click', () => this.startRun());
    q('#elev-over-title').addEventListener('click', () => this.returnToTitle());
    q('#elev-clear-title').addEventListener('click', () => this.returnToTitle());

    this.closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerClose();
    });
  },

  bindGlobalEvents() {
    this.onKeyDown = (e) => {
      if (this.destroyed) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (this.game.phase === 'title') {
          e.preventDefault();
          this.startRun();
        } else if (this.game.phase === 'open' || this.game.phase === 'opening') {
          e.preventDefault();
          this.triggerClose();
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  },

  handleResize() {
    const rect = this.viewportEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.renderer.resize(rect.width, rect.height);
    }
  },

  updateSoundBtn() {
    this.soundBtn.textContent = sound.isMuted ? '🔇' : '🔊';
  },

  updateBestText() {
    const st = this.stats[this.selectedDiff] || { bestRescued: 0, clears: 0 };
    const label = DIFFICULTIES[this.selectedDiff].label;
    this.titleBestEl.textContent = `${label} 最高救助 ${st.bestRescued}人 / 踏破 ${st.clears}回`;
    const seenCount = this.stats.seenAnomalies.length;
    this.titleAnomEl.textContent = `遭遇した異変 ${seenCount} / ${ANOMALY_CATALOG.length}種`;
  },

  persistSeenAnomalies() {
    const merged = new Set(this.stats.seenAnomalies);
    for (const id of this.game.encounteredAnomalies) merged.add(id);
    this.stats.seenAnomalies = Array.from(merged);
    storage.set(STATS_KEY, this.stats);
  },

  clearOverTimer() {
    if (this.overModalTimer) {
      clearTimeout(this.overModalTimer);
      this.overModalTimer = null;
    }
  },

  startRun() {
    this.clearOverTimer();
    unlockSfx();
    playButtonClick();
    this.titleModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.game.start(this.selectedDiff);
    this.syncHUD();
  },

  returnToTitle() {
    this.clearOverTimer();
    playButtonClick();
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.titleModal.classList.remove('hidden');
    this.game.resetToTitle();
    this.updateBestText();
    this.syncHUD();
  },

  triggerClose() {
    unlockSfx();
    if (this.game.pressClose()) {
      playButtonClick();
      this.processEvents();
      this.syncHUD();
    }
  },

  processEvents() {
    const events = this.game.drainEvents();
    for (const ev of events) {
      if (ev.type === 'chime') playChime();
      else if (ev.type === 'doorOpen') playDoorSlide(false);
      else if (ev.type === 'doorClose') playDoorSlide(true);
      else if (ev.type === 'step') playFootstep(ev.z, ev.isMonster, ev.scuttle);
      else if (ev.type === 'reveal') playReveal();
      else if (ev.type === 'blinkStep') playBlinkStatic();
      else if (ev.type === 'blackout') playBlackout();
      else if (ev.type === 'rescue') playRescue();
      else if (ev.type === 'doorBangMonster') playDoorBang(true);
      else if (ev.type === 'doorBangHuman') playDoorBang(false);
      else if (ev.type === 'gameover') {
        playGameOver();
        this.persistSeenAnomalies();
        this.scheduleGameOver();
      } else if (ev.type === 'clear') {
        playClear();
        this.showClear();
      }
    }
  },

  scheduleGameOver() {
    this.clearOverTimer();
    // ジャンプスケアの突進（0.62s）を見せてからモーダルを出す
    this.overModalTimer = setTimeout(() => {
      this.overModalTimer = null;
      if (this.destroyed || this.game.phase !== 'gameover') return;
      const q = (sel) => this.container.querySelector(sel);
      q('#elev-over-reason').textContent = this.game.gameOverReason;
      q('#elev-over-floor').textContent = `${this.game.floor}F`;
      q('#elev-over-rescued').textContent = String(this.game.rescued);
      q('#elev-over-escapes').textContent = String(this.game.narrowEscapes);
      this.overModal.classList.remove('hidden');
    }, 620);
  },

  showClear() {
    const { rank, epilogue } = this.game.getRank();
    const st = this.stats[this.game.difficultyId] || { bestRescued: 0, clears: 0 };
    const nextBest = Math.max(st.bestRescued || 0, this.game.rescued);
    this.stats[this.game.difficultyId] = {
      bestRescued: nextBest,
      clears: (st.clears || 0) + 1,
    };
    this.persistSeenAnomalies();

    const overallBest = Math.max(
      this.stats.normal?.bestRescued || 0,
      this.stats.hard?.bestRescued || 0,
      this.stats.all_floors?.bestRescued || 0
    );
    storage.setHighScore('elevator-50f', overallBest);

    const q = (sel) => this.container.querySelector(sel);
    q('#elev-clear-rank').textContent = rank;
    q('#elev-clear-epilogue').textContent = epilogue;
    q('#elev-clear-rescued').textContent = `${this.game.rescued}/${this.game.totalHumans}`;
    q('#elev-clear-missed').textContent = String(this.game.missedHumans);
    q('#elev-clear-escapes').textContent = String(this.game.narrowEscapes);
    q('#elev-clear-anomalies').textContent = `遭遇した異変 ${this.stats.seenAnomalies.length} / ${ANOMALY_CATALOG.length}種`;
    this.clearModal.classList.remove('hidden');
  },

  syncHUD() {
    const g = this.game;
    const f = Math.max(1, Math.min(50, Math.round(g.displayFloor)));
    this.floorEl.textContent = `${f}F`;
    this.arrowEl.classList.toggle('idle', g.phase !== 'moving');
    this.rescuedEl.textContent = String(g.rescued);

    const armed = g.phase === 'open' || (g.phase === 'opening' && g.phaseTime >= CLOSE_DEBOUNCE);
    this.closeBtn.disabled = !armed;
    this.closeBtn.classList.toggle('armed', armed);

    if (g.statusNotice) {
      this.toastEl.textContent = g.statusNotice.text;
      this.toastEl.className = `elev-toast show ${g.statusNotice.tone}`;
    } else {
      this.toastEl.className = 'elev-toast';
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
    if (this.onKeyDown) {
      window.removeEventListener('keydown', this.onKeyDown);
      this.onKeyDown = null;
    }
  },
};
