/**
 * 深夜コンビニ・四番街店 UI モジュール（v1.2.2）
 * フルスクリーン店舗映像＋最小フローティングHUD（常時防犯カメラ・自動高さ付箋・商品ラインナップ・設備投資）。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import {
  KonbiniShiftGame,
  TOTAL_CUSTOMERS,
  UPGRADES,
  getUpgradeCost,
  formatHour,
  defaultSaveData,
} from './engine.js?v=4';
import { KonbiniRenderer } from './renderer.js?v=6';
import {
  unlockSfx,
  playDoorChime,
  playDoorSlide,
  playFootstep,
  startAmbience,
  stopAmbience,
  playRegisterSale,
  playRefuse,
  playCctvSwitch,
  playBackdoorCreak,
  playBackdoorClose,
  playLightOut,
  playMemoAdd,
  playGameOver,
  playDawnClear,
  playBuyUpgrade,
} from './sfx.js?v=2';

const SAVE_KEY = 'midnight_konbini_save_v1';
const ASSET_VER = 'v=1';
const ASSET_KEYS = [
  'bg-counter',
  'bg-backdoor',
  'anom-backdoor',
  'anom-smile',
  'anom-cctv',
  'cust-salaryman',
  'cust-student',
  'cust-ojisan',
  'cust-ol',
  'cust-hoodie',
  'cust-guard',
  'cust-worker',
  'cust-backpack',
];

let preloadedAssets = null;

function assetUrl(key) {
  return new URL(`../assets/${key}.webp?${ASSET_VER}`, import.meta.url).href;
}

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
            console.warn('[midnight-konbini] asset load failed:', key);
            resolve(false);
          };
          img.src = assetUrl(key);
        })
    )
  ).then(() => {
    preloadedAssets = map;
    return map;
  });
}

function yen(n) {
  return `¥${Math.max(0, Math.floor(n || 0)).toLocaleString()}`;
}

export default {
  async prepare() {
    await Promise.all([
      loadCss(new URL('../css/konbini.css?v=6', import.meta.url).href),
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
    this.lastSideRuleKey = '';

    const saved = storage.get(SAVE_KEY, null) || defaultSaveData();
    this.game = new KonbiniShiftGame(saved);

    this.buildDOM();
    this.renderer = new KonbiniRenderer(this.canvas, this.cctvCanvas);
    if (preloadedAssets) this.renderer.setAssets(preloadedAssets);
    else preloadAssets().then((m) => { if (!this.destroyed && this.renderer) this.renderer.setAssets(m); });

    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.viewportEl);
    this.resizeObserver.observe(this.cctvBoxEl);

    this.updateSoundBtn();
    this.updateTitleMeta();
    this.syncHUD();

    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  },

  save() {
    const data = this.game.getSaveData();
    storage.set(SAVE_KEY, data);
    storage.setHighScore('midnight-konbini', data.bestDaySales || 0);
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="mk-root is-title" id="mk-root">
        <div class="mk-viewport" id="mk-viewport">
          <canvas class="mk-canvas" id="mk-canvas"></canvas>
        </div>

        <div class="mk-patience-wrap"><div class="mk-patience-fill" id="mk-patience"></div></div>
        <div class="mk-alert hidden" id="mk-alert">⚠ 裏口の扉が開きかけている！ すぐ「背後」で見張れ！</div>
        <div class="mk-notice" id="mk-notice"></div>

        <!-- 左上フローティング：最小ステータス＋自動高さの申し送り付箋 -->
        <div class="mk-hud-tl">
          <div class="mk-status-bar">
            <button type="button" class="mk-icon-btn mk-back-btn" id="mk-back" aria-label="工房にもどる">‹</button>
            <div class="mk-status-pill">
              <span class="mk-clock" id="mk-clock">00:00</span>
              <span class="mk-sep" id="mk-day">1日目</span>
              <span class="mk-count" id="mk-cust-count">0/10</span>
              <span class="mk-lights" id="mk-lights">💡💡💡</span>
              <span class="mk-cash" id="mk-cash">¥0</span>
            </div>
          </div>
          <div class="mk-side-rules" id="mk-side-rules" role="button" tabindex="0" aria-label="店舗台帳を開く"></div>
        </div>

        <!-- 右上フローティング：コンパクト防犯カメラCRT＋消音 -->
        <div class="mk-hud-tr">
          <div class="mk-cctv-box" id="mk-cctv-box">
            <canvas class="mk-cctv-canvas" id="mk-cctv-canvas"></canvas>
          </div>
          <button type="button" class="mk-icon-btn" id="mk-sound" aria-label="サウンド切替">🔊</button>
        </div>

        <!-- 下部フローティング操作（横＝左右端に分けて中央オープン、縦＝コンパクト2段） -->
        <footer class="mk-hud-bottom">
          <div class="mk-bottom-left">
            <button type="button" class="mk-util-btn" id="mk-manual-btn">📋 商品・履歴</button>
            <button type="button" class="mk-util-btn" id="mk-backdoor-btn">🚪 背後</button>
          </div>
          <div class="mk-bottom-right">
            <button type="button" class="mk-action-btn mk-refuse-btn" id="mk-refuse-btn">✕ 断る</button>
            <button type="button" class="mk-action-btn mk-serve-btn" id="mk-serve-btn">✓ 売る</button>
          </div>
        </footer>

        <!-- タイトルモーダル -->
        <div class="mk-modal" id="mk-title-modal">
          <div class="mk-card">
            <div class="mk-title teal">深夜コンビニ・四番街店</div>
            <div class="mk-sub">人間のお客様にだけ売り、怪異はお断り。<br>1時間ごとに増える申し送りを見落とすな。</div>
            <div class="mk-meta" id="mk-title-meta"></div>
            <button type="button" class="mk-btn primary" id="mk-start-btn">夜勤を始める</button>
            <button type="button" class="mk-btn hidden" id="mk-reset-btn">最初からやり直す</button>
          </div>
        </div>

        <!-- 時間帯切り替え・新ルール通知モーダル -->
        <div class="mk-modal hidden" id="mk-intro-modal">
          <div class="mk-card">
            <div class="mk-title teal" id="mk-intro-time">00:00</div>
            <div class="mk-sub" id="mk-intro-sub">申し送りメモが追加された</div>
            <div class="mk-memo-box">
              <div class="mk-memo-title" id="mk-intro-rule-title"></div>
              <div class="mk-memo-desc" id="mk-intro-rule-desc"></div>
            </div>
            <div class="mk-intro-lineup hidden" id="mk-intro-lineup"></div>
            <button type="button" class="mk-btn primary" id="mk-intro-ok">了解（始める）</button>
          </div>
        </div>

        <!-- 商品・履歴モーダル（一時停止） -->
        <div class="mk-modal hidden" id="mk-manual-modal">
          <div class="mk-card">
            <div class="mk-title teal" style="font-size:17px;">商品・履歴（一時停止）</div>
            <div class="mk-section-head">有効なルール</div>
            <div class="mk-rule-list" id="mk-rule-list"></div>
            <div class="mk-section-head">🛒 当店の取扱商品（これ以外は断る）</div>
            <div id="mk-lineup-wrap"></div>
            <div class="mk-section-head">今夜会計したお客様</div>
            <div id="mk-history-wrap"></div>
            <button type="button" class="mk-btn" id="mk-manual-close">レジへ戻る</button>
          </div>
        </div>

        <!-- ゲームオーバーモーダル -->
        <div class="mk-modal hidden" id="mk-over-modal">
          <div class="mk-card">
            <div class="mk-title danger">営業終了…</div>
            <div class="mk-sub" id="mk-over-reason"></div>
            <div class="mk-btn-row">
              <button type="button" class="mk-btn" id="mk-over-title">もどる</button>
              <button type="button" class="mk-btn danger" id="mk-over-retry">この夜をやり直す</button>
            </div>
          </div>
        </div>

        <!-- 朝5時クリア・営業日報＆設備投資ショップ -->
        <div class="mk-modal hidden" id="mk-dawn-modal">
          <div class="mk-card">
            <div class="mk-title dawn" id="mk-dawn-title">05:00 — 営業日報</div>
            <div class="mk-stats-grid">
              <div class="mk-stat"><div class="mk-stat-val" id="mk-dawn-sales">¥0</div><div class="mk-stat-lbl">レジ売上</div></div>
              <div class="mk-stat"><div class="mk-stat-val" id="mk-dawn-bonus">¥0</div><div class="mk-stat-lbl">手当・灯り</div></div>
              <div class="mk-stat"><div class="mk-stat-val" id="mk-dawn-total">¥0</div><div class="mk-stat-lbl">手取り合計</div></div>
            </div>
            <div class="mk-meta" id="mk-dawn-cash"></div>
            <div class="mk-section-head">設備投資（次の夜から有効）</div>
            <div class="mk-shop-list" id="mk-shop-list"></div>
            <div class="mk-btn-row">
              <button type="button" class="mk-btn" id="mk-dawn-title-btn">タイトル</button>
              <button type="button" class="mk-btn primary" id="mk-next-day-btn">翌日の夜勤へ</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const q = (sel) => this.container.querySelector(sel);
    this.rootEl = q('#mk-root');
    this.cctvBoxEl = q('#mk-cctv-box');
    this.cctvCanvas = q('#mk-cctv-canvas');
    this.viewportEl = q('#mk-viewport');
    this.canvas = q('#mk-canvas');
    this.clockEl = q('#mk-clock');
    this.dayEl = q('#mk-day');
    this.lightsEl = q('#mk-lights');
    this.cashEl = q('#mk-cash');
    this.patienceEl = q('#mk-patience');
    this.alertEl = q('#mk-alert');
    this.noticeEl = q('#mk-notice');
    this.soundBtn = q('#mk-sound');

    this.custCountEl = q('#mk-cust-count');
    this.manualBtn = q('#mk-manual-btn');
    this.sideRulesEl = q('#mk-side-rules');
    this.backdoorBtn = q('#mk-backdoor-btn');
    this.refuseBtn = q('#mk-refuse-btn');
    this.serveBtn = q('#mk-serve-btn');

    this.titleModal = q('#mk-title-modal');
    this.titleMetaEl = q('#mk-title-meta');
    this.startBtn = q('#mk-start-btn');
    this.resetBtn = q('#mk-reset-btn');
    this.introModal = q('#mk-intro-modal');
    this.manualModal = q('#mk-manual-modal');
    this.overModal = q('#mk-over-modal');
    this.dawnModal = q('#mk-dawn-modal');

    q('#mk-back').addEventListener('click', () => {
      this.destroy();
      this.onBackToHub();
    });
    this.soundBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      storage.setSoundMuted(muted);
      this.updateSoundBtn();
      if (muted) {
        stopAmbience();
      } else {
        unlockSfx();
        playCctvSwitch();
        if (this.game.phase === 'playing' || this.game.phase === 'hour_intro') startAmbience();
      }
    });

    this.startBtn.addEventListener('click', () => this.startShift(false));
    this.resetBtn.addEventListener('click', () => this.startShift(true));
    q('#mk-intro-ok').addEventListener('click', () => {
      unlockSfx();
      this.game.dismissHourIntro();
      this.introModal.classList.add('hidden');
      this.processEvents();
      this.syncHUD();
    });

    this.manualBtn.addEventListener('click', () => this.openManual());
    this.sideRulesEl.addEventListener('click', () => this.openManual());
    this.sideRulesEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.openManual();
      }
    });
    q('#mk-manual-close').addEventListener('click', () => this.closeManual());
    this.manualModal.addEventListener('click', (e) => {
      if (e.target === this.manualModal) this.closeManual();
    });

    this.backdoorBtn.addEventListener('click', () => {
      unlockSfx();
      this.game.toggleBackdoor();
      this.processEvents();
      this.syncHUD();
    });

    this.refuseBtn.addEventListener('click', () => {
      unlockSfx();
      this.game.refuse();
      this.processEvents();
      this.syncHUD();
    });
    this.serveBtn.addEventListener('click', () => {
      unlockSfx();
      this.game.serve();
      this.processEvents();
      this.syncHUD();
    });

    q('#mk-over-retry').addEventListener('click', () => this.startShift(false));
    q('#mk-over-title').addEventListener('click', () => this.returnToTitle());
    q('#mk-dawn-title-btn').addEventListener('click', () => this.returnToTitle());
    q('#mk-next-day-btn').addEventListener('click', () => {
      unlockSfx();
      this.dawnModal.classList.add('hidden');
      this.game.nextDay();
      this.save();
      startAmbience();
      this.processEvents();
      this.syncHUD();
    });
  },

  handleResize() {
    const rect = this.viewportEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) this.renderer.resize(rect.width, rect.height);
    const crect = this.cctvBoxEl.getBoundingClientRect();
    if (crect.width > 0 && crect.height > 0) this.renderer.resizeCctv(crect.width, crect.height);
  },

  updateSoundBtn() {
    this.soundBtn.textContent = sound.isMuted ? '🔇' : '🔊';
  },

  updateTitleMeta() {
    const g = this.game;
    const hasProgress = g.day > 1 || g.cash > 0 || g.totalClears > 0;
    this.titleMetaEl.textContent = hasProgress
      ? `${g.day}日目 · 資金 ${yen(g.cash)} · 最高 ${yen(g.bestDaySales)} · v1.2.2`
      : '00:00〜05:00 の深夜シフト（1夜約2分） · v1.2.2';
    this.startBtn.textContent = hasProgress ? `${g.day}日目の夜勤を始める` : '夜勤を始める';
    this.resetBtn.classList.toggle('hidden', !hasProgress);
  },

  clearOverTimer() {
    if (this.overTimer) {
      clearTimeout(this.overTimer);
      this.overTimer = null;
    }
  },

  startShift(resetProgress = false) {
    this.clearOverTimer();
    unlockSfx();
    this.titleModal.classList.add('hidden');
    this.manualModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.dawnModal.classList.add('hidden');
    this.game.startShift(resetProgress);
    if (resetProgress) this.save();
    startAmbience();
    this.processEvents();
    this.syncHUD();
  },

  returnToTitle() {
    this.clearOverTimer();
    stopAmbience();
    this.manualModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.dawnModal.classList.add('hidden');
    this.introModal.classList.add('hidden');
    this.game.resetToTitle();
    this.updateTitleMeta();
    this.titleModal.classList.remove('hidden');
    this.syncHUD();
  },

  openManual() {
    if (this.game.phase !== 'playing' && this.game.phase !== 'hour_intro') return;
    this.game.setPaused(true);

    const ruleList = this.container.querySelector('#mk-rule-list');
    ruleList.innerHTML = this.game.activeRules
      .map((r, i) => {
        const isNew = i === this.game.activeRules.length - 1;
        return `
          <div class="mk-rule-item ${isNew ? 'is-new' : ''}">
            <div class="mk-rule-name">${i + 1}. ${r.title}${isNew ? '（新）' : ''}</div>
            <div class="mk-rule-short">${r.short}</div>
          </div>
        `;
      })
      .join('');

    const lineupWrap = this.container.querySelector('#mk-lineup-wrap');
    const lineup = this.game.getStoreLineup();
    lineupWrap.innerHTML = `<div class="mk-lineup-grid">${lineup
      .map(
        (it) => `
          <div class="mk-lineup-chip">
            <span class="mk-lineup-name">${it.icon} ${it.name}</span>
            <span class="mk-lineup-price">${yen(it.price)}</span>
          </div>
        `
      )
      .join('')}</div>`;

    const histWrap = this.container.querySelector('#mk-history-wrap');
    if (this.game.servedHistory.length === 0) {
      histWrap.innerHTML = '<div class="mk-meta">まだ会計したお客様はいません</div>';
    } else {
      histWrap.innerHTML = `<div class="mk-history-grid">${this.game.servedHistory
        .map(
          (h) => `
          <div class="mk-hist-card">
            <img src="${assetUrl(h.portrait)}" alt="${h.label}">
            <div class="mk-hist-lbl">${h.label}</div>
            <div class="mk-hist-time">${h.hourLabel}</div>
          </div>
        `
        )
        .join('')}</div>`;
    }

    this.manualModal.classList.remove('hidden');
  },

  closeManual() {
    this.manualModal.classList.add('hidden');
    this.game.setPaused(false);
  },

  renderDawnShop() {
    const g = this.game;
    const q = (sel) => this.container.querySelector(sel);
    q('#mk-dawn-title').textContent = `${g.day}日目 05:00 — 営業日報`;
    q('#mk-dawn-sales').textContent = yen(g.shiftSales);
    q('#mk-dawn-bonus').textContent = yen(g.hazardBonus + g.lightBonus);
    q('#mk-dawn-total').textContent = yen(g.lastDayTotal);
    q('#mk-dawn-cash').textContent = `現在の店舗資金：${yen(g.cash)}（追い返し ${g.refusedAnomalyCount} / 裏口防衛 ${g.backdoorSavedCount}）`;
    q('#mk-next-day-btn').textContent = `${g.day + 1}日目の夜勤へ`;

    const shopEl = q('#mk-shop-list');
    shopEl.innerHTML = UPGRADES.map((u) => {
      const lv = g.upgrades[u.id] || 0;
      const cost = getUpgradeCost(u.id, lv);
      const isMax = cost === null;
      const canBuy = !isMax && g.cash >= cost;
      return `
        <div class="mk-shop-item">
          <div class="mk-shop-info">
            <div class="mk-shop-name">${u.icon} ${u.name} Lv.${lv}/${u.maxLevel}</div>
            <div class="mk-shop-desc">${u.desc}</div>
          </div>
          <button type="button" class="mk-shop-buy" data-upgrade="${u.id}" ${canBuy ? '' : 'disabled'}>
            ${isMax ? 'MAX' : yen(cost)}
          </button>
        </div>
      `;
    }).join('');

    for (const btn of shopEl.querySelectorAll('.mk-shop-buy')) {
      btn.addEventListener('click', () => {
        unlockSfx();
        if (this.game.buyUpgrade(btn.dataset.upgrade)) {
          this.save();
          this.processEvents();
          this.renderDawnShop();
          this.syncHUD();
        }
      });
    }
  },

  processEvents() {
    const events = this.game.drainEvents();
    for (const ev of events) {
      if (ev.type === 'doorChime') playDoorChime(ev.eerie);
      else if (ev.type === 'doorSlide') playDoorSlide(ev.opening);
      else if (ev.type === 'footstep') playFootstep(ev.proximity);
      else if (ev.type === 'registerSale') playRegisterSale();
      else if (ev.type === 'refuseOk' || ev.type === 'refuseWrong') playRefuse();
      else if (ev.type === 'cctvSwitch') playCctvSwitch();
      else if (ev.type === 'turnView') playCctvSwitch();
      else if (ev.type === 'backdoorCreak') playBackdoorCreak();
      else if (ev.type === 'backdoorClose') playBackdoorClose();
      else if (ev.type === 'lightOut') playLightOut();
      else if (ev.type === 'buyUpgrade') playBuyUpgrade();
      else if (ev.type === 'memoAdd') {
        playMemoAdd();
        const q = (sel) => this.container.querySelector(sel);
        q('#mk-intro-time').textContent = `${formatHour(ev.hour)} — 申し送り追加`;
        q('#mk-intro-sub').textContent =
          ev.hour === 0 ? '今夜のルール（以降もずっと有効）' : `現在 ${this.game.activeRules.length} 件のルールが有効`;
        q('#mk-intro-rule-title').textContent = `✕ ${ev.rule.title}`;
        const introLineup = q('#mk-intro-lineup');
        if (ev.rule.id === 'wrong_item') {
          const lineup = this.game.getStoreLineup();
          q('#mk-intro-rule-desc').textContent = `${ev.rule.short}\n以下の取扱商品以外はすべてお断りしてください。`;
          if (introLineup) {
            introLineup.innerHTML = `<div class="mk-lineup-grid">${lineup
              .map(
                (it) => `
                  <div class="mk-lineup-chip">
                    <span class="mk-lineup-name">${it.icon} ${it.name}</span>
                    <span class="mk-lineup-price">${yen(it.price)}</span>
                  </div>
                `
              )
              .join('')}</div>`;
            introLineup.classList.remove('hidden');
          }
        } else {
          q('#mk-intro-rule-desc').textContent = `${ev.rule.short}（${ev.rule.hint}）`;
          if (introLineup) {
            introLineup.innerHTML = '';
            introLineup.classList.add('hidden');
          }
        }
        this.introModal.classList.remove('hidden');
      } else if (ev.type === 'gameover') {
        stopAmbience();
        playGameOver();
        this.introModal.classList.add('hidden');
        this.clearOverTimer();
        this.overTimer = setTimeout(() => {
          this.overTimer = null;
          if (this.destroyed || this.game.phase !== 'gameover') return;
          this.container.querySelector('#mk-over-reason').textContent = this.game.gameOverReason;
          this.overModal.classList.remove('hidden');
        }, 620);
      } else if (ev.type === 'dawn') {
        stopAmbience();
        playDawnClear();
        this.save();
        this.renderDawnShop();
        this.dawnModal.classList.remove('hidden');
      }
    }
  },

  syncHUD() {
    const g = this.game;
    this.rootEl.classList.toggle('is-title', g.phase === 'title');

    this.clockEl.textContent = g.getClockText();
    this.dayEl.textContent = `${g.day}日目`;
    const lit = '💡'.repeat(g.lights);
    const out = '・'.repeat(Math.max(0, g.maxLights - g.lights));
    this.lightsEl.textContent = lit + out;
    this.cashEl.textContent = yen(g.cash + (g.phase === 'playing' || g.phase === 'hour_intro' ? g.shiftSales + g.hazardBonus : 0));

    // hour_intro が自動終了したらモーダルを閉じる
    if (g.phase === 'playing' && !this.introModal.classList.contains('hidden')) {
      this.introModal.classList.add('hidden');
    }

    // 待ち時間バー（接客中のみ表示）
    if (g.phase === 'playing' && g.customerStage === 'at_counter' && g.currentCustomer) {
      const ratio = Math.max(0, Math.min(1, g.patience / Math.max(1, g.maxPatience)));
      this.patienceEl.style.width = `${Math.round(ratio * 100)}%`;
      this.patienceEl.className = `mk-patience-fill${ratio < 0.28 ? ' danger' : ratio < 0.55 ? ' warn' : ''}`;
    } else {
      this.patienceEl.style.width = '0%';
      this.patienceEl.className = 'mk-patience-fill';
    }

    // 裏口警告
    const backdoorAlert = g.phase === 'playing' && g.backdoorState !== 'closed' && g.viewMode !== 'backdoor';
    this.alertEl.classList.toggle('hidden', !backdoorAlert);

    // 通知トースト
    if (g.notice) {
      this.noticeEl.textContent = g.notice.text;
      this.noticeEl.className = `mk-notice show ${g.notice.tone}`;
    } else {
      this.noticeEl.className = 'mk-notice';
    }

    // 常時表示ルールメモ（変更時のみ再描画）
    if (this.sideRulesEl) {
      const ruleKey = g.activeRules.map((r) => r.id).join('|');
      if (ruleKey !== this.lastSideRuleKey) {
        this.lastSideRuleKey = ruleKey;
        const rows = g.activeRules
          .map((r, i) => {
            const isNew = i === g.activeRules.length - 1 && g.activeRules.length > 1;
            return `
              <div class="mk-side-rule${isNew ? ' is-new' : ''}">
                <div class="mk-side-rule-title">${i + 1}. ${r.title}</div>
                <div class="mk-side-rule-hint">${r.hint}</div>
              </div>
            `;
          })
          .join('');
        this.sideRulesEl.innerHTML = `<div class="mk-side-rules-head">📋 申し送り (${g.activeRules.length}件)</div>${rows}`;
      }
    }

    // 来客カウンタ
    if (this.custCountEl) {
      const visited = Math.min(TOTAL_CUSTOMERS, Math.max(0, g.customerIndex + 1));
      this.custCountEl.textContent = `${visited}/${TOTAL_CUSTOMERS}`;
    }

    // ユーティリティボタン
    const playing = g.phase === 'playing' && !g.paused;
    this.manualBtn.textContent = g.servedHistory.length > 0
      ? `📋 商品・履歴 (${g.servedHistory.length})`
      : '📋 商品・履歴';

    this.backdoorBtn.textContent = g.viewMode === 'backdoor' ? '🏪 レジへ' : '🚪 背後';
    this.backdoorBtn.classList.toggle('active', g.viewMode === 'backdoor');
    this.backdoorBtn.classList.toggle('alert', backdoorAlert);
    this.backdoorBtn.disabled = !playing;

    const canAct = g.canDecide();
    this.refuseBtn.disabled = !canAct;
    this.serveBtn.disabled = !canAct;
    this.serveBtn.textContent =
      g.currentCustomer && canAct ? `✓ 売る (${yen(g.currentCustomer.item.price)})` : '✓ 売る';
  },

  loop(now) {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.game.step(dt);
    this.processEvents();
    this.syncHUD();
    this.renderer.render(this.game, dt);
    this.renderer.renderCctvFeed(this.game);

    this.rafId = requestAnimationFrame(this.loop);
  },

  destroy() {
    this.destroyed = true;
    stopAmbience();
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
