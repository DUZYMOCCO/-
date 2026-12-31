/**
 * 50Fエレベーター UI モジュール（v1.5.0 宇宙船分岐アドベンチャー＆10種マルチエンディング）
 * ビルモード（50Fビル / 1階ずつ × 3難易度）と
 * 宇宙船モード（ドアを閉めるたびに行き先を選ぶ6層15区画＆10種マルチエンディング）を切替。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import {
  ElevatorGame,
  DIFFICULTIES,
  resolveDifficultyId,
  CLOSE_DEBOUNCE,
  ANOMALY_CATALOG,
  SPACE_ANOMALY_CATALOG,
  SPACE_NODES,
  SPACE_ENDINGS,
  SPACE_LAYERS,
} from './engine.js?v=10';
import { ElevatorRenderer } from './renderer.js?v=10';
import { EndingMoviePlayer } from './movie.js?v=10';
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
  playSpaceChime,
  playAirlockDoor,
  playSpaceReveal,
  playAcidSizzle,
  playZeroGHum,
  playHullBreach,
  playSpaceClear,
  playBranchSelect,
  playTrueEnd,
  playSuperTrueEnd,
  playEndingMovieAudio,
} from './sfx.js?v=10';

const STATS_KEY = 'elevator50f_stats_v1';
const ASSET_VER = 'v=5';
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
  // 宇宙船モード
  'space-bg-normal',
  'space-bg-red',
  'space-bg-breach',
  'space-crew-astronaut',
  'space-crew-engineer',
  'space-crew-medic',
  'space-mimic-visor',
  'space-mimic-android',
  'space-mimic-spore',
  'space-alien-xeno',
  'space-alien-crawler',
  'space-alien-parasite',
  'space-alien-stalker',
  'space-alien-eye',
  // エンディングムービー実写バックプレート
  'movie-bg-dawn',
  'movie-bg-deep-space',
  'movie-bg-sunrise-lobby',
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
  const out = {
    seenAnomalies: [],
    seenSpaceAnomalies: [],
    seenSpaceEndings: [],
  };
  for (const key of Object.keys(DIFFICULTIES)) {
    out[key] = { bestRescued: 0, clears: 0 };
  }
  return out;
}

function renderStars(danger) {
  return '★'.repeat(danger) + '☆'.repeat(Math.max(0, 3 - danger));
}

function buildRouteMapSvg(route, currentNode, choices) {
  const width = 284;
  const height = 88;
  const padX = 22;
  const layerStep = (width - padX * 2) / (SPACE_LAYERS - 1);

  const layers = Array.from({ length: SPACE_LAYERS }, () => []);
  for (const node of Object.values(SPACE_NODES)) {
    layers[node.layer].push(node);
  }
  const pos = {};
  for (let l = 0; l < SPACE_LAYERS; l++) {
    const list = layers[l];
    const x = padX + l * layerStep;
    const count = list.length;
    list.forEach((n, idx) => {
      const y = count === 1 ? height * 0.5 : count === 2 ? (idx === 0 ? 28 : 60) : (idx === 0 ? 18 : idx === 1 ? 44 : 70);
      pos[n.id] = { x, y };
    });
  }

  const visitedSet = new Set(route);
  const choiceSet = new Set(choices.map((c) => c.id));
  const visitedEdges = new Set();
  for (let i = 0; i < route.length - 1; i++) {
    visitedEdges.add(`${route[i]}->${route[i + 1]}`);
  }

  const edgesSvg = [];
  for (const node of Object.values(SPACE_NODES)) {
    const p0 = pos[node.id];
    for (const nextId of node.next) {
      const p1 = pos[nextId];
      const key = `${node.id}->${nextId}`;
      const isVisited = visitedEdges.has(key);
      const isOption = currentNode && node.id === currentNode.id && choiceSet.has(nextId);
      const stroke = isVisited ? '#38bdf8' : isOption ? '#fde047' : '#243547';
      const sw = isVisited ? 2.4 : isOption ? 2.0 : 1.1;
      const dash = isOption ? ' stroke-dasharray="4 3"' : '';
      edgesSvg.push(`<line x1="${p0.x}" y1="${p0.y}" x2="${p1.x}" y2="${p1.y}" stroke="${stroke}" stroke-width="${sw}"${dash}/>`);
    }
  }

  const nodesSvg = [];
  for (const node of Object.values(SPACE_NODES)) {
    const p = pos[node.id];
    const isCur = currentNode && node.id === currentNode.id;
    const isVisited = visitedSet.has(node.id);
    const isOption = choiceSet.has(node.id);
    if (isCur) {
      nodesSvg.push(`<circle cx="${p.x}" cy="${p.y}" r="8" fill="rgba(56,189,248,0.28)"/><circle cx="${p.x}" cy="${p.y}" r="4.8" fill="#f0f9ff" stroke="#38bdf8" stroke-width="2"/>`);
    } else if (isOption) {
      const optColor = node.danger === 3 ? '#fb7185' : node.danger === 2 ? '#fbbf24' : '#38bdf8';
      nodesSvg.push(`<circle cx="${p.x}" cy="${p.y}" r="7.5" fill="rgba(253,224,71,0.18)"/><circle cx="${p.x}" cy="${p.y}" r="4.6" fill="#0b1929" stroke="${optColor}" stroke-width="2"/>`);
    } else if (isVisited) {
      nodesSvg.push(`<circle cx="${p.x}" cy="${p.y}" r="3.6" fill="#38bdf8"/>`);
    } else {
      nodesSvg.push(`<circle cx="${p.x}" cy="${p.y}" r="2.8" fill="#334155"/>`);
    }
  }

  return `<svg class="elev-route-map" viewBox="0 0 ${width} ${height}" aria-label="船内ルートマップ">${edgesSvg.join('')}${nodesSvg.join('')}</svg>`;
}

export default {
  async prepare() {
    await Promise.all([
      loadCss(new URL('../css/elevator.css?v=10', import.meta.url).href),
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
    this.selectedMode = 'building';
    this.selectedTier = 'normal';
    this.selectedDiff = resolveDifficultyId(this.selectedMode, this.selectedTier);

    const rawStats = storage.get(STATS_KEY, {}) || {};
    this.stats = {
      ...defaultStats(),
      ...rawStats,
      seenAnomalies: Array.isArray(rawStats.seenAnomalies) ? rawStats.seenAnomalies.slice() : [],
      seenSpaceAnomalies: Array.isArray(rawStats.seenSpaceAnomalies) ? rawStats.seenSpaceAnomalies.slice() : [],
      seenSpaceEndings: Array.isArray(rawStats.seenSpaceEndings) ? rawStats.seenSpaceEndings.slice() : [],
    };

    this.game = new ElevatorGame(this.selectedDiff);
    this.movie = new EndingMoviePlayer();
    this.pendingClearOpen = false;
    this.movieReplay = false;

    this.buildDOM();
    this.renderer = new ElevatorRenderer(this.canvas);
    if (preloadedAssets) {
      this.renderer.setAssets(preloadedAssets);
      this.movie.setAssets(preloadedAssets);
    } else {
      preloadAssets().then((map) => {
        if (!this.destroyed) {
          if (this.renderer) this.renderer.setAssets(map);
          if (this.movie) this.movie.setAssets(map);
        }
      });
    }
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.viewportEl);

    this.updateSoundBtn();
    this.applyThemeUI();
    this.updateBestText();
    this.syncHUD();

    this.bindGlobalEvents();
    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="elev-root" id="elev-root">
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
          <button type="button" class="elev-skip-btn hidden" id="elev-skip-btn" aria-label="ムービーをスキップ">SKIP ›</button>

          <!-- タイトルモーダル -->
          <div class="elev-modal" id="elev-title-modal">
            <div class="elev-modal-card">
              <div class="elev-modal-title" id="elev-title-heading">50Fエレベーター</div>
              <div class="elev-modal-sub" id="elev-title-sub">人間だけ乗せて1階へ。<br>化け物が入る前に「閉」を押せ。</div>
              <div class="elev-select-stack">
                <div class="elev-mode-row">
                  <button type="button" class="elev-diff-btn active" data-mode="building">50Fビル</button>
                  <button type="button" class="elev-diff-btn" data-mode="all_floors">1階ずつ</button>
                  <button type="button" class="elev-diff-btn" data-mode="spaceship">宇宙船</button>
                </div>
                <div class="elev-tier-row">
                  <button type="button" class="elev-diff-btn active" data-tier="normal">ふつう</button>
                  <button type="button" class="elev-diff-btn" data-tier="hard">むずかしい</button>
                  <button type="button" class="elev-diff-btn" data-tier="extreme">激ムズ</button>
                </div>
              </div>
              <div class="elev-best-line" id="elev-title-best"></div>
              <div class="elev-anomaly-count" id="elev-title-anomalies"></div>
              <button type="button" class="elev-endings-pill hidden" id="elev-open-endings">エンディング 0 / 10種 ›</button>
              <button type="button" class="elev-btn primary" id="elev-start-btn">降りる</button>
            </div>
          </div>

          <!-- 宇宙船 分岐選択モーダル（ドア閉鎖直後） -->
          <div class="elev-modal elev-branch-backdrop hidden" id="elev-branch-modal">
            <div class="elev-modal-card elev-branch-card-wrap">
              <div class="elev-branch-kicker" id="elev-branch-kicker">隔壁封鎖完了 — 次の区画を選択</div>
              <div id="elev-route-map-host"></div>
              <div class="elev-branch-list" id="elev-branch-list"></div>
              <div class="elev-branch-foot" id="elev-branch-foot"></div>
            </div>
          </div>

          <!-- エンディング図鑑モーダル -->
          <div class="elev-modal hidden" id="elev-endings-modal">
            <div class="elev-modal-card elev-endings-card">
              <div class="elev-modal-title clear">エンディング記録</div>
              <div class="elev-anomaly-count" id="elev-endings-progress">0 / 10種</div>
              <div class="elev-endings-list" id="elev-endings-list"></div>
              <button type="button" class="elev-btn" id="elev-close-endings">閉じる</button>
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
                  <div class="elev-stat-lbl" id="elev-over-floor-lbl">到達階</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-over-rescued">0</div>
                  <div class="elev-stat-lbl">救助</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-over-escapes">0</div>
                  <div class="elev-stat-lbl" id="elev-over-escapes-lbl">阻止</div>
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
            <div class="elev-modal-card" id="elev-clear-card">
              <div class="elev-ending-badge hidden" id="elev-clear-end-badge">END 01</div>
              <div class="elev-modal-title clear" id="elev-clear-heading">1F 到着</div>
              <div class="elev-rank" id="elev-clear-rank">A</div>
              <div class="elev-route-trail hidden" id="elev-clear-route"></div>
              <div class="elev-modal-sub" id="elev-clear-epilogue"></div>
              <div class="elev-stats-grid">
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-rescued">0</div>
                  <div class="elev-stat-lbl">救助</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-missed">0</div>
                  <div class="elev-stat-lbl" id="elev-clear-missed-lbl">見送り</div>
                </div>
                <div class="elev-stat-box">
                  <div class="elev-stat-val" id="elev-clear-escapes">0</div>
                  <div class="elev-stat-lbl" id="elev-clear-escapes-lbl">阻止</div>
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
            <span id="elev-close-label">閉</span>
          </button>
        </footer>
      </div>
    `;

    const q = (sel) => this.container.querySelector(sel);
    this.rootEl = q('#elev-root');
    this.viewportEl = q('#elev-viewport');
    this.canvas = q('#elev-canvas');
    this.floorEl = q('#elev-floor');
    this.arrowEl = q('#elev-arrow');
    this.rescuedEl = q('#elev-rescued');
    this.soundBtn = q('#elev-sound');
    this.toastEl = q('#elev-toast');
    this.skipBtn = q('#elev-skip-btn');
    this.closeBtn = q('#elev-close-btn');
    this.closeLabelEl = q('#elev-close-label');
    this.titleModal = q('#elev-title-modal');
    this.titleHeadingEl = q('#elev-title-heading');
    this.titleSubEl = q('#elev-title-sub');
    this.startBtnEl = q('#elev-start-btn');
    this.openEndingsBtn = q('#elev-open-endings');
    this.endingsModal = q('#elev-endings-modal');
    this.endingsListEl = q('#elev-endings-list');
    this.endingsProgressEl = q('#elev-endings-progress');
    this.branchModal = q('#elev-branch-modal');
    this.branchMapHost = q('#elev-route-map-host');
    this.branchListEl = q('#elev-branch-list');
    this.branchFootEl = q('#elev-branch-foot');
    this.overModal = q('#elev-over-modal');
    this.clearModal = q('#elev-clear-modal');
    this.clearCardEl = q('#elev-clear-card');
    this.clearEndBadgeEl = q('#elev-clear-end-badge');
    this.clearRouteEl = q('#elev-clear-route');
    this.clearHeadingEl = q('#elev-clear-heading');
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

    this.modeBtns = Array.from(this.container.querySelectorAll('[data-mode]'));
    this.tierBtns = Array.from(this.container.querySelectorAll('[data-tier]'));
    const applySelection = () => {
      unlockSfx();
      playButtonClick();
      this.selectedDiff = resolveDifficultyId(this.selectedMode, this.selectedTier);
      this.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === this.selectedMode));
      this.tierBtns.forEach((b) => b.classList.toggle('active', b.dataset.tier === this.selectedTier));
      this.game.setDifficulty(this.selectedDiff);
      this.applyThemeUI();
      this.updateBestText();
      this.syncHUD();
    };
    for (const btn of this.modeBtns) {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset.mode;
        applySelection();
      });
    }
    for (const btn of this.tierBtns) {
      btn.addEventListener('click', () => {
        this.selectedTier = btn.dataset.tier;
        applySelection();
      });
    }

    this.openEndingsBtn.addEventListener('click', () => {
      unlockSfx();
      playButtonClick();
      this.openEndingsModal();
    });
    q('#elev-close-endings').addEventListener('click', () => {
      playButtonClick();
      this.endingsModal.classList.add('hidden');
    });

    this.startBtnEl.addEventListener('click', () => this.startRun());
    q('#elev-over-retry').addEventListener('click', () => this.startRun());
    q('#elev-clear-retry').addEventListener('click', () => this.startRun());
    q('#elev-over-title').addEventListener('click', () => this.returnToTitle());
    q('#elev-clear-title').addEventListener('click', () => this.returnToTitle());

    this.skipBtn.addEventListener('click', () => this.finishEndingMovie(true));
    this.canvas.addEventListener('pointerdown', () => {
      if (this.movie.isActive()) this.finishEndingMovie(true);
    });

    this.closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerClose();
    });
  },

  isSpaceMode() {
    return this.game.themeMode === 'spaceship';
  },

  formatFloor(f) {
    if (this.isSpaceMode()) {
      const node = this.game.currentNode;
      if (this.game.phase === 'title') return 'BRG';
      if (node) return `${node.short} ${this.game.route.length}/${SPACE_LAYERS}`;
      return 'SP';
    }
    const num = Math.max(1, Math.min(50, Math.round(f)));
    return `${num}F`;
  },

  applyThemeUI() {
    const isSpace = this.isSpaceMode();
    const isExtreme = this.selectedTier === 'extreme';
    this.rootEl.classList.toggle('space-mode', isSpace);
    this.rootEl.classList.toggle('extreme-mode', isExtreme);
    this.titleHeadingEl.textContent = isSpace ? '宇宙船 脱出ルート' : '50Fエレベーター';
    this.titleSubEl.innerHTML = isSpace
      ? 'ドアを閉め、道を選んで脱出口へ。<br>異星体が入る前に「封鎖」を押せ。'
      : '人間だけ乗せて1階へ。<br>化け物が入る前に「閉」を押せ。';
    this.startBtnEl.textContent = isSpace ? '探索開始' : '降りる';
    this.closeLabelEl.textContent = isSpace ? '封鎖' : '閉';
    this.closeBtn.setAttribute('aria-label', isSpace ? '封鎖する' : '閉める');
    this.arrowEl.textContent = isSpace ? '▶' : '▼';
    this.openEndingsBtn.classList.toggle('hidden', !isSpace);
    const q = (sel) => this.container.querySelector(sel);
    q('#elev-over-floor-lbl').textContent = isSpace ? '到達区画' : '到達階';
    q('#elev-over-escapes-lbl').textContent = isSpace ? '封鎖' : '阻止';
    q('#elev-clear-escapes-lbl').textContent = isSpace ? '封鎖' : '阻止';
    q('#elev-clear-missed-lbl').textContent = isSpace ? '隔離' : '見送り';
  },

  bindGlobalEvents() {
    this.onKeyDown = (e) => {
      if (this.destroyed) return;
      if (this.movie.isActive() && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) {
        e.preventDefault();
        this.finishEndingMovie(true);
        return;
      }
      if (this.game.phase === 'branch' && (e.key === '1' || e.key === '2')) {
        const idx = Number(e.key) - 1;
        const choice = this.game.branchChoices[idx];
        if (choice) {
          e.preventDefault();
          this.selectBranch(choice.id);
        }
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        if (this.game.phase === 'title' && this.endingsModal.classList.contains('hidden')) {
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
    if (this.selectedMode === 'spaceship') {
      this.titleAnomEl.textContent = `遭遇した異星体 ${this.stats.seenSpaceAnomalies.length} / ${SPACE_ANOMALY_CATALOG.length}種`;
      this.openEndingsBtn.textContent = `エンディング ${this.stats.seenSpaceEndings.length} / ${SPACE_ENDINGS.length}種 ›`;
    } else {
      this.titleAnomEl.textContent = `遭遇した異変 ${this.stats.seenAnomalies.length} / ${ANOMALY_CATALOG.length}種`;
    }
  },

  openEndingsModal() {
    const seen = new Set(this.stats.seenSpaceEndings);
    this.endingsProgressEl.textContent = `${seen.size} / ${SPACE_ENDINGS.length}種 達成`;
    this.endingsListEl.innerHTML = SPACE_ENDINGS.map((end) => {
      const unlocked = seen.has(end.id);
      const num = String(end.no).padStart(2, '0');
      const cls = unlocked ? `unlocked tier-${end.tier}` : 'locked';
      const title = unlocked ? end.title : '？？？';
      const sub = unlocked ? end.epilogue : end.hint;
      const playBadge = unlocked ? '<span class="elev-ending-play">▶</span>' : '';
      return `
        <div class="elev-ending-item ${cls}" ${unlocked ? `data-replay-ending="${end.id}" role="button" tabindex="0"` : ''}>
          <div class="elev-ending-row">
            <span class="elev-ending-no">END ${num}</span>
            <span class="elev-ending-name">${title}</span>
            ${playBadge}
          </div>
          <div class="elev-ending-sub">${sub}</div>
        </div>
      `;
    }).join('');
    Array.from(this.endingsListEl.querySelectorAll('[data-replay-ending]')).forEach((el) => {
      el.addEventListener('click', () => {
        const end = SPACE_ENDINGS.find((x) => x.id === el.dataset.replayEnding);
        if (!end) return;
        unlockSfx();
        playButtonClick();
        this.endingsModal.classList.add('hidden');
        this.titleModal.classList.add('hidden');
        this.startEndingMovie({ isSpace: true, ending: end, rescued: 6, totalHumans: 6, replayOnly: true });
      });
    });
    this.endingsModal.classList.remove('hidden');
  },

  startEndingMovie({ isSpace, ending, rescued, totalHumans, replayOnly = false }) {
    this.movieReplay = replayOnly;
    this.pendingClearOpen = !replayOnly;
    const script = this.movie.start({ isSpace, ending, rescued, totalHumans, replayOnly });
    this.skipBtn.classList.remove('hidden');
    playEndingMovieAudio(script.scene);
  },

  stopEndingMovie() {
    this.movie.stop();
    this.movieReplay = false;
    this.pendingClearOpen = false;
    if (this.skipBtn) this.skipBtn.classList.add('hidden');
  },

  finishEndingMovie(skipped = false) {
    if (skipped) this.movie.skip();
    this.skipBtn.classList.add('hidden');
    const wasReplay = this.movieReplay;
    const openClear = this.pendingClearOpen;
    this.movieReplay = false;
    this.pendingClearOpen = false;
    if (wasReplay) {
      this.titleModal.classList.remove('hidden');
      this.openEndingsModal();
    } else if (openClear) {
      this.clearModal.classList.remove('hidden');
    }
  },

  showBranchModal() {
    const g = this.game;
    this.branchMapHost.innerHTML = buildRouteMapSvg(g.route, g.currentNode, g.branchChoices);
    this.branchListEl.innerHTML = g.branchChoices
      .map((node, idx) => {
        const dCls = `danger-${node.danger}`;
        return `
          <button type="button" class="elev-branch-btn ${dCls}" data-node="${node.id}">
            <div class="elev-branch-top">
              <span class="elev-branch-name">${node.name}</span>
              <span class="elev-branch-stars">${renderStars(node.danger)}</span>
            </div>
            <div class="elev-branch-meta">
              <span class="elev-branch-code">${node.short}</span>
              <span class="elev-branch-tag">${node.tag}</span>
              <span class="elev-branch-key">${idx + 1}</span>
            </div>
          </button>
        `;
      })
      .join('');
    this.branchFootEl.textContent = `現在 救助 ${g.rescued}/${g.totalHumans}人・隔離 ${g.missedHumans}人`;
    Array.from(this.branchListEl.querySelectorAll('.elev-branch-btn')).forEach((btn) => {
      btn.addEventListener('click', () => this.selectBranch(btn.dataset.node));
    });
    this.branchModal.classList.remove('hidden');
  },

  selectBranch(nodeId) {
    unlockSfx();
    if (this.game.chooseBranch(nodeId)) {
      playBranchSelect();
      this.branchModal.classList.add('hidden');
      this.processEvents();
      this.syncHUD();
    }
  },

  persistSeenAnomalies() {
    if (this.isSpaceMode()) {
      const merged = new Set(this.stats.seenSpaceAnomalies);
      for (const id of this.game.encounteredAnomalies) merged.add(id);
      this.stats.seenSpaceAnomalies = Array.from(merged);
    } else {
      const merged = new Set(this.stats.seenAnomalies);
      for (const id of this.game.encounteredAnomalies) merged.add(id);
      this.stats.seenAnomalies = Array.from(merged);
    }
    storage.set(STATS_KEY, this.stats);
  },

  persistSpaceEnding(ending) {
    if (!ending) return;
    const merged = new Set(this.stats.seenSpaceEndings);
    merged.add(ending.id);
    this.stats.seenSpaceEndings = Array.from(merged);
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
    this.stopEndingMovie();
    unlockSfx();
    playButtonClick();
    this.titleModal.classList.add('hidden');
    this.endingsModal.classList.add('hidden');
    this.branchModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.clearCardEl.classList.remove('elev-true-end', 'elev-super-true-end');
    this.game.setSeenSpaceEndings(this.stats.seenSpaceEndings);
    this.game.start(this.selectedDiff);
    this.applyThemeUI();
    this.syncHUD();
  },

  returnToTitle() {
    this.clearOverTimer();
    this.stopEndingMovie();
    playButtonClick();
    this.branchModal.classList.add('hidden');
    this.endingsModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.clearCardEl.classList.remove('elev-true-end', 'elev-super-true-end');
    this.titleModal.classList.remove('hidden');
    this.game.resetToTitle(this.selectedDiff);
    this.applyThemeUI();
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
    const isSpace = this.isSpaceMode();
    const events = this.game.drainEvents();
    for (const ev of events) {
      if (ev.type === 'chime') {
        if (isSpace) playSpaceChime();
        else playChime();
      } else if (ev.type === 'doorOpen') {
        if (isSpace) playAirlockDoor(false);
        else playDoorSlide(false);
      } else if (ev.type === 'doorClose') {
        if (isSpace) playAirlockDoor(true);
        else playDoorSlide(true);
      } else if (ev.type === 'step') {
        playFootstep(ev.z, ev.isMonster, ev.scuttle);
      } else if (ev.type === 'reveal') {
        if (isSpace) playSpaceReveal();
        else playReveal();
      } else if (ev.type === 'blinkStep') {
        playBlinkStatic();
      } else if (ev.type === 'blackout') {
        playBlackout();
      } else if (ev.type === 'zeroG') {
        playZeroGHum();
      } else if (ev.type === 'hullBreach') {
        playHullBreach();
      } else if (ev.type === 'rescue') {
        playRescue();
      } else if (ev.type === 'doorBangMonster') {
        if (isSpace) playAcidSizzle();
        else playDoorBang(true);
      } else if (ev.type === 'doorBangHuman') {
        playDoorBang(false);
      } else if (ev.type === 'branchReady') {
        this.showBranchModal();
      } else if (ev.type === 'gameover') {
        playGameOver();
        this.persistSeenAnomalies();
        this.scheduleGameOver();
      } else if (ev.type === 'clear') {
        const isSpace = this.isSpaceMode();
        const end = isSpace ? (ev.ending || this.game.evaluateSpaceEnding()) : null;
        this.recordClearStats(end);
        this.populateClearModal(end);
        if (isSpace) {
          if (end?.id === 'super_true') playSuperTrueEnd();
          else if (end?.id === 'true_savior') playTrueEnd();
          else playSpaceClear();
        } else {
          playClear();
        }
        this.startEndingMovie({
          isSpace,
          ending: end,
          rescued: this.game.rescued,
          totalHumans: this.game.totalHumans,
          replayOnly: false,
        });
      }
    }
  },

  scheduleGameOver() {
    this.clearOverTimer();
    this.overModalTimer = setTimeout(() => {
      this.overModalTimer = null;
      if (this.destroyed || this.game.phase !== 'gameover') return;
      const q = (sel) => this.container.querySelector(sel);
      q('#elev-over-reason').textContent = this.game.gameOverReason;
      q('#elev-over-floor').textContent = this.isSpaceMode() && this.game.currentNode
        ? this.game.currentNode.name
        : this.formatFloor(this.game.floor);
      q('#elev-over-rescued').textContent = String(this.game.rescued);
      q('#elev-over-escapes').textContent = String(this.game.narrowEscapes);
      this.overModal.classList.remove('hidden');
    }, 620);
  },

  recordClearStats(end = null) {
    const st = this.stats[this.game.difficultyId] || { bestRescued: 0, clears: 0 };
    const nextBest = Math.max(st.bestRescued || 0, this.game.rescued);
    this.stats[this.game.difficultyId] = {
      bestRescued: nextBest,
      clears: (st.clears || 0) + 1,
    };
    this.persistSeenAnomalies();
    if (this.isSpaceMode() && end) this.persistSpaceEnding(end);

    const overallBest = Object.keys(DIFFICULTIES).reduce(
      (max, key) => Math.max(max, this.stats[key]?.bestRescued || 0),
      0
    );
    storage.setHighScore('elevator-50f', overallBest);
  },

  populateClearModal(end = null) {
    const { rank, epilogue } = this.game.getRank();
    const q = (sel) => this.container.querySelector(sel);
    if (this.isSpaceMode()) {
      const targetEnd = end || this.game.ending || this.game.evaluateSpaceEnding();
      const isSuper = targetEnd.id === 'super_true';
      const isTrue = targetEnd.id === 'true_savior';
      this.clearCardEl.classList.toggle('elev-true-end', isTrue);
      this.clearCardEl.classList.toggle('elev-super-true-end', isSuper);
      this.clearEndBadgeEl.classList.remove('hidden');
      this.clearEndBadgeEl.textContent = isSuper
        ? `✦ SUPER TRUE END ${String(targetEnd.no).padStart(2, '0')}`
        : isTrue
        ? `★ TRUE END ${String(targetEnd.no).padStart(2, '0')}`
        : `END ${String(targetEnd.no).padStart(2, '0')}`;
      this.clearHeadingEl.textContent = targetEnd.title;
      this.clearRouteEl.classList.remove('hidden');
      this.clearRouteEl.textContent = this.game.route.map((id) => SPACE_NODES[id]?.short || id).join(' › ');
      q('#elev-clear-anomalies').textContent = `エンディング ${this.stats.seenSpaceEndings.length}/${SPACE_ENDINGS.length}種 ・ 異星体 ${this.stats.seenSpaceAnomalies.length}/${SPACE_ANOMALY_CATALOG.length}種`;
    } else {
      this.clearCardEl.classList.remove('elev-true-end', 'elev-super-true-end');
      this.clearEndBadgeEl.classList.add('hidden');
      this.clearRouteEl.classList.add('hidden');
      this.clearHeadingEl.textContent = '1F 到着';
      q('#elev-clear-anomalies').textContent = `遭遇した異変 ${this.stats.seenAnomalies.length} / ${ANOMALY_CATALOG.length}種`;
    }

    q('#elev-clear-rank').textContent = rank;
    q('#elev-clear-epilogue').textContent = epilogue;
    q('#elev-clear-rescued').textContent = `${this.game.rescued}/${this.game.totalHumans}`;
    q('#elev-clear-missed').textContent = String(this.game.missedHumans);
    q('#elev-clear-escapes').textContent = String(this.game.narrowEscapes);
  },

  showClear() {
    const end = this.isSpaceMode() ? (this.game.ending || this.game.evaluateSpaceEnding()) : null;
    this.recordClearStats(end);
    this.populateClearModal(end);
    this.clearModal.classList.remove('hidden');
  },

  syncHUD() {
    const g = this.game;
    this.floorEl.textContent = this.formatFloor(g.displayFloor);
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

    if (this.movie.isActive()) {
      const done = this.movie.update(dt);
      this.movie.render(this.renderer.ctx, this.renderer.width, this.renderer.height);
      if (done) this.finishEndingMovie(false);
    } else {
      this.game.step(dt);
      this.processEvents();
      this.syncHUD();
      this.renderer.render(this.game, dt);
    }

    this.rafId = requestAnimationFrame(this.loop);
  },

  destroy() {
    this.destroyed = true;
    this.clearOverTimer();
    this.stopEndingMovie();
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
