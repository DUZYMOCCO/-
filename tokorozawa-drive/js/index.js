/**
 * 僕、アルバイトォォ！3D UI モジュール（v2.1.0）
 * 全画面3Dコンビニ（Three.js r188）・左仮想スティック・右視点ドラッグ・大迫力パンチ！
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=67';
import { YURA_START } from './yura-site.js?v=67';
import { RURAL_START } from './rural-site.js?v=67';
import { STAGE6_GUARD_SPAWN } from './railway-grade.js?v=67';
import { createCityPlan } from './city-plan.js?v=67';
import { createRoadMap } from './road-map.js?v=69';
import { KonbiniActionGame, GAME_VERSION } from './engine.js?v=74';
import { Konbini3DView } from './scene-controller.js?v=74';
import { getApartmentRoomLabel } from './home-apartment.js?v=67';
import {
  unlockSfx,
  updateDriveSound,
  stopDriveSound,
  playMaterialImpact,
  playRoadSound,
  playDoorChime,
  playPunchWhiff,
  playPunchHit,
  playPunchWrong,
  playCheckout,
  playClean,
  playScanBeep,
  playPlaceItem,
  playRagdollThud,
  playFireworkPop,
  playCarAlarm,
  playCarCommute,
  playStreetNoise,
  playBreachCrash,
  playNuisanceAlert,
  playClear,
  playGameOver,
} from './sfx.js?v=67';

const STATS_KEY = 'tokorozawa_drive_stats_v1';

function setTextIfChanged(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function formatSec(sec) {
  const s = Math.max(0, Math.ceil(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default {
  async prepare() {
    await loadCss(new URL('../css/konbini3d.css?v=42', import.meta.url).href);
  },

  init(container, onBackToHub) {
    this.markerHtml = null;
    this.container = container;
    this.onBackToHub = onBackToHub;
    this.destroyed = false;
    this.rafId = null;
    this.lastTime = 0;

    this.stats = { bestSales: 0, clears: 0, currentDay: 1, ...(storage.get(STATS_KEY, {}) || {}) };
    this.game = new KonbiniActionGame();
    this.game.day = Math.max(1, Number(this.stats.currentDay) || 1);
    this.keys = new Set();
    this.stickVec = { x: 0, y: 0 };
    this.stickPointerId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.stickDownTime = 0;
    this.stickTravel = 0;
    this.lookPointerId = null;
    this.lookLast = { x: 0, y: 0 };
    this.lookDownTime = 0;
    this.lookTravel = 0;
    this.punchPointerId = null;
    this.punchLast = { x: 0, y: 0 };
    this.punchHeld = false;

    this.menuOpen = false;
    this.debugCoords = false;

    this.buildDOM();
    this.roadMap=createRoadMap(this.rootEl);
    this.view = new Konbini3DView(this.canvas);
    this.game.getGroundY = (x, z) => this.view.store.getGroundY(x, z);
    this.game.getDriveSurfaceY = (x,z) => this.view.store.miharaTown.getDriveSurfaceY(x,z);
    this.game.setTimeOfDay?.('noon');
    this.view.setTimeOfDay?.('noon');
    this.cityPlan=createCityPlan(this.rootEl,this.view,this.game,()=>{
      this.setMenuOpen(false);
      this.keys.clear();
      this.stickPointerId=this.lookPointerId=null;
      this.stickVec.x=this.stickVec.y=0;
      this.stickBase.classList.add('hidden');
      this.game.player.looking=false;
      this.game.setFlyVertical(0);
    });
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.rootEl);

    this.bindInputs();
    this.updateSoundBtn();
    this.updateTitleMeta();
    this.syncHUD();

    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="k3-root is-title" id="k3-root">
        <canvas class="k3-canvas" id="k3-canvas"></canvas>
        <div class="k3-grade"></div>
        <div class="k3-markers" id="k3-markers"></div>
        <div class="k3-crosshair" id="k3-crosshair"></div>
        <div class="k3-shout hidden" id="k3-shout"></div>
        <div class="k3-notice" id="k3-notice"></div>

        <!-- 左上フローティングHUD（ドライブ中は左下に極小透かし数値のみ） -->
        <div class="k3-hud-tl">
          <div class="k3-pill">
            <span class="k3-time" id="k3-time">01:30</span>
            <span class="k3-rating" id="k3-rating">⭐100%</span>
            <span class="k3-hits" id="k3-hits">💥0</span>
            <span class="k3-sales" id="k3-sales">¥0</span>
          </div>
        </div>

        <!-- 右上コンパクトメニュー -->
        <div class="k3-hud-tr">
          <button type="button" class="k3-menu-btn" id="k3-menu-btn" aria-label="メニュー" aria-expanded="false">☰</button>
          <div class="k3-menu-panel hidden" id="k3-menu-panel">
            <div class="k3-menu-seg" id="k3-spectate-modes">
              <button type="button" class="k3-mode-pill active" id="k3-mode-walk">🚶 徒歩</button>
              <button type="button" class="k3-mode-pill" id="k3-mode-drive">🚗 車</button>
              <button type="button" class="k3-mode-pill" id="k3-mode-fly">✈️ 空</button>
            </div>
            <div class="k3-menu-grid" id="k3-spectate-nav">
              <div class="k3-menu-plan-slot" id="k3-menu-plan-slot"></div>
              <button type="button" class="k3-menu-item" id="k3-warp-kyujo">⛰️ 球場前の坂</button>
              <button type="button" class="k3-menu-item" id="k3-warp-rural">🌿 下富の茶畑</button>
              <button type="button" class="k3-menu-item" id="k3-warp-shops">商店街</button>
              <button type="button" class="k3-menu-item" id="k3-warp-guard">🚆 ガード＆踏切</button>
              <button type="button" class="k3-menu-item" id="k3-warp-yura">♨️ 湯楽の里</button>
              <button type="button" class="k3-menu-item" id="k3-warp-store">🏪 美原町</button>
              <button type="button" class="k3-menu-item" id="k3-warp-home">🏠 オハナ新所沢</button>
            </div>
            <div class="k3-menu-stack" id="k3-spectate-tools">
              <button type="button" class="k3-btn-blast" id="k3-blast-btn">💥 爆破</button>
              <div class="k3-menu-subrow">
                <button type="button" class="k3-menu-item hidden" id="k3-restore-btn">↺ 復元</button>
                <button type="button" class="k3-menu-item hidden" id="k3-repair-car">🔧 修理</button>
              </div>
              <button type="button" class="k3-menu-item hidden" id="k3-focus-clerk">📸 店員</button>
              <button type="button" class="k3-menu-item" id="k3-debug-coords" aria-pressed="false">座標表示</button>
              <details id="k3-trial-panel" class="k3-trial-panel">
                <summary>試験走行</summary>
                <label>コース <select id="k3-trial-route"><option value="guard">新所沢南ガード</option><option value="shops">商店街</option><option value="stadium">西武球場前</option></select></label>
                <button type="button" id="k3-trial-start" class="k3-menu-item">試験走行を開始</button>
                <output id="k3-trial-status" aria-live="polite"></output>
                <button type="button" id="k3-trial-report" class="k3-menu-item" hidden>計測ログを保存</button>
              </details>
              <button type="button" class="k3-menu-item hidden" id="k3-work-btn">🏢 出勤</button>
            </div>
            <div class="k3-menu-foot">
              <button type="button" class="k3-icon-btn" id="k3-tod-btn" aria-label="時間帯切替">☀️</button>
              <button type="button" class="k3-icon-btn" id="k3-sound" aria-label="サウンド切替">🔊</button>
              <button type="button" class="k3-icon-btn" id="k3-bgm" aria-label="BGM" aria-pressed="true">BGM</button>
              <button type="button" class="k3-icon-btn k3-back-btn" id="k3-back" aria-label="工房にもどる">‹</button>
            </div>
          </div>
        </div>

        <!-- 左スティック表示 -->
        <div class="k3-stick-base hidden" id="k3-stick-base">
          <div class="k3-stick-knob" id="k3-stick-knob"></div>
        </div>

        <!-- 右下アクションボタン（シフトモード用） -->
        <div class="k3-actions" id="k3-shift-actions">
          <button type="button" class="k3-btn-ctx" id="k3-ctx-btn" disabled>📟 レジ</button>
          <button type="button" class="k3-btn-ctx ready hidden" id="k3-end-shift">🏠 バイトを終えて帰る</button>
          <button type="button" class="k3-btn-punch" id="k3-punch-btn">🔨 殴る！</button>
        </div>

        <!-- 空飛行モード高度ボタン（極小アイコンのみ） -->
        <div class="k3-fly-alt hidden" id="k3-fly-alt-row">
          <button type="button" class="k3-fly-btn" id="k3-fly-up" aria-label="上昇">▲</button>
          <button type="button" class="k3-fly-btn" id="k3-fly-down" aria-label="下降">▼</button>
        </div>

        <!-- オハナ新所沢704号室 入退室チップ（マンション前・室内のみ表示） -->
        <button type="button" class="k3-home-chip hidden" id="k3-home-enter-btn">🏠 704号室へ入る</button>

        <!-- 帰宅カットシーンバナー -->
        <div class="k3-commute-bar hidden" id="k3-commute-bar">
          <span>🚗 車で帰宅中…</span>
          <button type="button" class="k3-skip-btn" id="k3-skip-commute">スキップ</button>
        </div>

        <!-- タイトルモーダル -->
        <div class="k3-modal" id="k3-title-modal">
          <div class="k3-card">
            <div class="k3-title">所沢ドライブ 3D</div>
            <div class="k3-meta" id="k3-title-meta"></div>
            <button type="button" class="k3-btn primary" id="k3-start-btn">🚗 美原町を走る</button>
            <button type="button" class="k3-btn" id="k3-rural-btn">🌿 下富の茶畑を走る</button>
            <button type="button" class="k3-btn" id="k3-yura-btn">♨️ 所沢温泉 湯楽の里</button>
            <button type="button" class="k3-btn" id="k3-kyujo-btn">⛰️ 西武球場前の坂を走る</button>
            <button type="button" class="k3-btn" id="k3-spectate-btn">✈️ 空から見る</button>
          </div>
        </div>

        <!-- 帰宅完了モーダル -->
        <div class="k3-modal hidden" id="k3-commute-modal">
          <div class="k3-card">
            <div class="k3-title clear" id="k3-commute-title">🏠 おつかれさま！</div>
            <div class="k3-sub" id="k3-cm-note">家に着きました。</div>
            <div class="k3-stats">
              <div class="k3-stat"><div class="k3-stat-val" id="k3-cm-grade">A</div><div class="k3-stat-lbl">評価</div></div>
              <div class="k3-stat"><div class="k3-stat-val" id="k3-cm-hits">0</div><div class="k3-stat-lbl">撃退</div></div>
              <div class="k3-stat"><div class="k3-stat-val" id="k3-cm-sales">¥0</div><div class="k3-stat-lbl">売上</div></div>
            </div>
            <button type="button" class="k3-btn" id="k3-cm-room">🏠 704号室へ入る（3LDK）</button>
            <button type="button" class="k3-btn" id="k3-cm-spectate">玄関前から街を歩く</button>
            <button type="button" class="k3-btn primary" id="k3-cm-next">🚗 次のシフトへ</button>
          </div>
        </div>

        <!-- クビ（ゲームオーバー）モーダル -->
        <div class="k3-modal hidden" id="k3-over-modal">
          <div class="k3-card">
            <div class="k3-title danger">クビ…</div>
            <div class="k3-sub" id="k3-over-reason"></div>
            <div class="k3-btn-row">
              <button type="button" class="k3-btn" id="k3-over-title">もどる</button>
              <button type="button" class="k3-btn primary" id="k3-over-retry">やり直す</button>
            </div>
          </div>
        </div>

        <!-- クリアモーダル -->
        <div class="k3-modal hidden" id="k3-clear-modal">
          <div class="k3-card">
            <div class="k3-title clear" id="k3-clear-title">シフト終了！</div>
            <div class="k3-stats">
              <div class="k3-stat"><div class="k3-stat-val" id="k3-clear-grade">A</div><div class="k3-stat-lbl">評価</div></div>
              <div class="k3-stat"><div class="k3-stat-val" id="k3-clear-hits">0</div><div class="k3-stat-lbl">撃退</div></div>
              <div class="k3-stat"><div class="k3-stat-val" id="k3-clear-sales">¥0</div><div class="k3-stat-lbl">売上</div></div>
            </div>
            <button type="button" class="k3-btn" id="k3-clear-home">🏠 オハナ新所沢へ帰る</button>
            <div class="k3-btn-row">
              <button type="button" class="k3-btn" id="k3-clear-title-btn">もどる</button>
              <button type="button" class="k3-btn primary" id="k3-next-btn">次の日へ</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const q = (s) => this.container.querySelector(s);
    this.rootEl = q('#k3-root');
    this.canvas = q('#k3-canvas');
    this.markersEl = q('#k3-markers');
    this.crosshairEl = q('#k3-crosshair');
    this.shoutEl = q('#k3-shout');
    this.noticeEl = q('#k3-notice');
    this.timeEl = q('#k3-time');
    this.ratingEl = q('#k3-rating');
    this.hitsEl = q('#k3-hits');
    this.salesEl = q('#k3-sales');
    this.todBtn = q('#k3-tod-btn');
    this.soundBtn = q('#k3-sound');
    this.bgmBtn = q('#k3-bgm');
    this.bgmEnabled = storage.get('tokorozawa_bgm', true) !== false;
    this.onAudioVisibility = () => { if (document.hidden) stopDriveSound(); };
    document.addEventListener('visibilitychange', this.onAudioVisibility);
    window.addEventListener('pagehide', stopDriveSound);
    this.menuBtn = q('#k3-menu-btn');
    this.menuPanel = q('#k3-menu-panel');
    this.spectateModesEl = q('#k3-spectate-modes');
    this.spectateNavEl = q('#k3-spectate-nav');
    this.spectateToolsEl = q('#k3-spectate-tools');
    this.shiftActionsEl = q('#k3-shift-actions');
    this.modeWalkBtn = q('#k3-mode-walk');
    this.modeDriveBtn = q('#k3-mode-drive');
    this.modeFlyBtn = q('#k3-mode-fly');
    this.flyAltRow = q('#k3-fly-alt-row');
    this.focusClerkBtn = q('#k3-focus-clerk');
    this.warpKyujoBtn = q('#k3-warp-kyujo');
    this.warpStoreBtn = q('#k3-warp-store');
    this.warpHomeBtn = q('#k3-warp-home');
    this.homeEnterBtn = q('#k3-home-enter-btn');
    this.blastBtn = q('#k3-blast-btn');
    this.restoreBtn = q('#k3-restore-btn');
    this.repairCarBtn = q('#k3-repair-car');
    this.commuteBarEl = q('#k3-commute-bar');
    this.tripLabel = this.commuteBarEl.querySelector('span');
    this.ctxBtn = q('#k3-ctx-btn');
    this.punchBtn = q('#k3-punch-btn');
    this.startBtn = q('#k3-start-btn');
    this.stickBase = q('#k3-stick-base');
    this.stickKnob = q('#k3-stick-knob');
    this.titleModal = q('#k3-title-modal');
    this.titleMeta = q('#k3-title-meta');
    this.overModal = q('#k3-over-modal');
    this.clearModal = q('#k3-clear-modal');
    this.commuteModal = q('#k3-commute-modal');
  },

  bindInputs() {
    const q = (s) => this.container.querySelector(s);

    q('#k3-back').addEventListener('click', () => {
      this.destroy();
      this.onBackToHub();
    });
    this.menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setMenuOpen(!this.menuOpen);
      this.syncHUD();
    });
    this.todBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.cycleTimeOfDay();
      this.syncHUD();
    });
    this.soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const muted = sound.toggleMute();
      storage.setSoundMuted(muted);
      this.updateSoundBtn();
      if (!muted) { unlockSfx(); playCheckout(); }
      else stopDriveSound();
    });
    this.bgmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.bgmEnabled = !this.bgmEnabled;
      storage.set('tokorozawa_bgm', this.bgmEnabled);
      this.updateSoundBtn();
      if (this.bgmEnabled && !sound.isMuted) unlockSfx();
    });

    q('#k3-start-btn').addEventListener('click', () => this.startDrive('mihara'));
    q('#k3-rural-btn').addEventListener('click', () => this.startDrive('rural'));
    q('#k3-warp-rural').addEventListener('click', () => {
      this.warpRural();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    q('#k3-yura-btn').addEventListener('click', () => this.startDrive('yura'));
    q('#k3-warp-shops').addEventListener('click', () => {
      this.game.teleportDrive(922.16,-139.73,.373);
      this.setMenuOpen(false);
      this.syncHUD();
    });
    q('#k3-warp-yura').addEventListener('click', () => {
      this.warpYura();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    q('#k3-warp-guard').addEventListener('click', () => {
      this.warpGuard();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    q('#k3-kyujo-btn').addEventListener('click', () => this.startDrive('kyujo'));
    q('#k3-spectate-btn').addEventListener('click', () => this.startDrive('fly'));
    q('#k3-focus-clerk').addEventListener('click', () => this.game.focusCameraOnClerk());
    q('#k3-debug-coords').addEventListener('click', (event) => {
      this.debugCoords = !this.debugCoords;
      event.currentTarget.setAttribute('aria-pressed', String(this.debugCoords));
      this.setMenuOpen(false);
      this.syncHUD();
    });
    q('#k3-trial-start').addEventListener('click', async (event) => {
      const button=event.currentTarget;
      button.disabled=true;
      try {
        if (!this.orbitTrial) {
          const {createTrial}=await import('./orbit-trial.js?v=74');
          if (this.destroyed) return;
          this.orbitTrial=createTrial(this);
        }
        this.orbitTrial.start(q('#k3-trial-route').value);
      } catch (error) {
        q('#k3-trial-status').textContent='試験走行を開けませんでした。';
        console.error(error);
      } finally { button.disabled=false; }
    });
    q('#k3-trial-report').addEventListener('click',()=>this.orbitTrial?.download());
    this.warpKyujoBtn.addEventListener('click', () => {
      this.game.warpToSeibuKyujo();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    this.warpStoreBtn.addEventListener('click', () => {
      this.game.warpToStore();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    this.warpHomeBtn.addEventListener('click', () => {
      this.game.warpToHome();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    this.homeEnterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.game.player.insideHome) this.game.exitHomeApartment();
      else this.game.enterHomeApartment();
      this.setMenuOpen(false);
      this.syncHUD();
    });
    this.blastBtn.addEventListener('click', (e) => { e.stopPropagation(); this.triggerBlast(); });
    this.restoreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.view.restoreTown(this.game);
      this.syncHUD();
    });
    this.repairCarBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.repairCar();
      this.syncHUD();
    });
    q('#k3-mode-walk').addEventListener('click', () => { this.game.setTravelMode('walk'); this.setMenuOpen(false); this.syncHUD(); });
    q('#k3-mode-drive').addEventListener('click', () => { this.game.setTravelMode('drive'); this.setMenuOpen(false); this.syncHUD(); });
    q('#k3-mode-fly').addEventListener('click', () => { this.game.setTravelMode('fly'); this.setMenuOpen(false); this.syncHUD(); });
    const bindHoldAlt = (id, dir) => {
      const btn = q(id);
      const start = (e) => { e.preventDefault(); e.stopPropagation(); this.game.setFlyVertical(dir); };
      const stop = () => { if (this.game.player.flyInputY === dir) this.game.setFlyVertical(0); };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    };
    bindHoldAlt('#k3-fly-up', 1);
    bindHoldAlt('#k3-fly-down', -1);
    q('#k3-work-btn').addEventListener('click', () => this.startRun(false));
    q('#k3-skip-commute').addEventListener('click', () => {
      this.game.skipCommute();
      this.processEvents();
      this.syncHUD();
    });
    q('#k3-cm-room').addEventListener('click', () => {
      this.startSpectate(true);
      this.game.enterHomeApartment();
      this.syncHUD();
    });
    q('#k3-cm-spectate').addEventListener('click', () => this.startSpectate(true));
    q('#k3-cm-next').addEventListener('click', () => this.startRun(!this.game.commuteEarly));
    this.endShiftBtn = q('#k3-end-shift');
    this.endShiftBtn.addEventListener('click', () => this.goHome());
    q('#k3-clear-home').addEventListener('click', () => this.goHome());
    q('#k3-over-retry').addEventListener('click', () => this.startRun(false));
    q('#k3-next-btn').addEventListener('click', () => this.startRun(true));
    q('#k3-over-title').addEventListener('click', () => this.returnToTitle());
    q('#k3-clear-title-btn').addEventListener('click', () => this.returnToTitle());

    this.punchBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.game.phase !== 'playing') return;
      this.punchPointerId = e.pointerId;
      this.punchLast = { x: e.clientX, y: e.clientY };
      this.punchHeld = true;
      this.triggerPunch();
    });
    this.ctxBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      unlockSfx();
      this.game.interact();
      this.processEvents();
      this.syncHUD();
    });

    // 左画面タッチ＝仮想スティック、右画面ドラッグ＝視点回転、右クイックタップ＝殴る！
    this.onPointerDown = (e) => {
      if (this.game.phase !== 'playing' && this.game.phase !== 'spectate') return;
      if (this.cityPlan.open || e.target.closest('button, .k3-modal, .k3-menu-panel')) return;
      if (this.menuOpen) {
        this.setMenuOpen(false);
        this.syncHUD();
        return;
      }
      e.preventDefault();
      unlockSfx();
      const rect = this.rootEl.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.48 && this.stickPointerId === null) {
        this.stickPointerId = e.pointerId;
        this.stickOrigin = { x: e.clientX, y: e.clientY };
        this.stickDownTime = performance.now();
        this.stickTravel = 0;
        this.stickBase.style.left = `${e.clientX - rect.left}px`;
        this.stickBase.style.top = `${e.clientY - rect.top}px`;
        this.stickKnob.style.transform = 'translate(-50%, -50%)';
        this.stickBase.classList.remove('hidden');
      } else if (this.lookPointerId === null) {
        this.lookPointerId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
        this.lookDownTime = performance.now();
        this.lookTravel = 0;
        this.game.player.looking = true;
      }
    };

    this.onPointerMove = (e) => {
      if (e.pointerId === this.stickPointerId) {
        const dx = e.clientX - this.stickOrigin.x;
        const dy = e.clientY - this.stickOrigin.y;
        const maxR = 44;
        const d = Math.hypot(dx, dy);
        this.stickTravel = Math.max(this.stickTravel, d);
        const clamped = d > maxR ? maxR / d : 1;
        const cx = dx * clamped;
        const cy = dy * clamped;
        this.stickVec.x = cx / maxR;
        this.stickVec.y = -cy / maxR;
        this.stickKnob.style.transform = `translate(calc(-50% + ${cx}px), calc(-50% + ${cy}px))`;
      } else if (e.pointerId === this.lookPointerId) {
        const dx = e.clientX - this.lookLast.x;
        const dy = e.clientY - this.lookLast.y;
        this.lookLast = { x: e.clientX, y: e.clientY };
        this.lookTravel += Math.hypot(dx, dy);
        this.game.turnPlayer(-dx * 0.0058, -dy * 0.0042);
      } else if (e.pointerId === this.punchPointerId) {
        // 殴るボタンを押しっぱなしで指を滑らせても視点を追従できる
        const dx = e.clientX - this.punchLast.x;
        const dy = e.clientY - this.punchLast.y;
        this.punchLast = { x: e.clientX, y: e.clientY };
        this.game.turnPlayer(-dx * 0.0058, -dy * 0.0042);
      }
    };

    const releasePointer = (e, allowTapPunch) => {
      if (e.pointerId === this.stickPointerId) {
        const elapsed = performance.now() - this.stickDownTime;
        const isQuickTap = allowTapPunch && elapsed <= 240 && this.stickTravel <= 18;
        this.stickPointerId = null;
        this.stickVec.x = 0;
        this.stickVec.y = 0;
        this.stickBase.classList.add('hidden');
        if (isQuickTap && this.game.phase === 'playing') {
          const hitId = this.view.pickCounterItem(e.clientX, e.clientY);
          if (hitId !== null) {
            unlockSfx();
            this.game.scanCounterItem(hitId);
            this.processEvents();
            this.syncHUD();
          }
        }
      }
      if (e.pointerId === this.lookPointerId) {
        const elapsed = performance.now() - this.lookDownTime;
        const isQuickTap = allowTapPunch && elapsed <= 240 && this.lookTravel <= 18;
        this.lookPointerId = null;
        this.game.player.looking = false;
        if (isQuickTap && this.game.phase === 'playing') {
          const hitId = this.view.pickCounterItem(e.clientX, e.clientY);
          if (hitId !== null) {
            unlockSfx();
            this.game.scanCounterItem(hitId);
            this.processEvents();
            this.syncHUD();
          }
        }
      }
      if (e.pointerId === this.punchPointerId) {
        this.punchPointerId = null;
        this.punchHeld = false;
      }
    };
    this.onPointerUp = (e) => releasePointer(e, true);
    this.onPointerCancel = (e) => releasePointer(e, false);

    this.rootEl.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);

    // PC キーボード操作
    this.onKeyDown = (e) => {
      if(this.cityPlan.keydown(e))return;
      const k = e.key.toLowerCase();
      if (k === 'escape' && this.menuOpen) {
        this.setMenuOpen(false);
        this.syncHUD();
        return;
      }
      this.keys.add(k);
      if (this.game.phase === 'spectate') {
        if (k === '1') { this.game.setTravelMode('walk'); this.syncHUD(); }
        else if (k === '2') { this.game.setTravelMode('drive'); this.syncHUD(); }
        else if (k === '3') { this.game.setTravelMode('fly'); this.syncHUD(); }
        else if (k === 'r') { this.game.warpToStore(); this.syncHUD(); }
        else if (k === 't') { this.game.cycleTimeOfDay(); this.syncHUD(); }
        else if (k === 'f' && !this.game.player.insideHome) { this.triggerBlast(); }
        else if (k === 'e' || k === 'enter') {
          if (this.game.player.insideHome) {
            e.preventDefault();
            this.game.exitHomeApartment();
            this.syncHUD();
          } else if (this.game.isNearHomeEntrance()) {
            e.preventDefault();
            this.game.enterHomeApartment();
            this.syncHUD();
          }
        }
        else if (k === ' ' && this.game.player.travelMode !== 'fly' && !this.game.player.insideHome) {
          e.preventDefault();
          this.triggerBlast();
        }
        return;
      }
      if (k === 't') { this.game.cycleTimeOfDay(); this.syncHUD(); return; }
      if (this.game.phase !== 'playing') return;
      if (k === ' ') {
        e.preventDefault();
        unlockSfx();
        this.game.punch();
      } else if (k === 'e' || k === 'enter') {
        e.preventDefault();
        unlockSfx();
        this.game.interact();
      }
    };
    this.onKeyUp = (e) => {
      if(this.cityPlan.open)return;
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (this.game.phase === 'spectate' && this.game.player.travelMode === 'fly') {
        if (k === ' ' || k === 'e' || k === 'shift' || k === 'q') {
          if (this.keys.has(' ') || this.keys.has('e')) this.game.setFlyVertical(1);
          else if (this.keys.has('shift') || this.keys.has('q')) this.game.setFlyVertical(-1);
          else this.game.setFlyVertical(0);
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  },

  handleResize() {
    this.cityPlan?.resize();
    const r = this.rootEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) this.view.resize(r.width, r.height);
  },

  setMenuOpen(open) {
    this.menuOpen = Boolean(open);
    if (this.menuPanel) this.menuPanel.classList.toggle('hidden', !this.menuOpen);
    if (this.menuBtn) {
      this.menuBtn.classList.toggle('open', this.menuOpen);
      this.menuBtn.textContent = this.menuOpen ? '✕' : '☰';
      this.menuBtn.setAttribute('aria-expanded', String(this.menuOpen));
    }
  },

  updateSoundBtn() {
    this.bgmBtn.textContent = this.bgmEnabled ? 'BGM ON' : 'BGM OFF';
    this.bgmBtn.setAttribute('aria-pressed', String(this.bgmEnabled));
    this.soundBtn.setAttribute('aria-pressed', String(!sound.isMuted));
    this.soundBtn.textContent = sound.isMuted ? '🔇' : '🔊';
  },

  triggerBlast() {
    unlockSfx();
    this.view.triggerSpectateDestruction(this.game);
    this.processEvents();
    this.syncHUD();
  },

  triggerPunch() {
    unlockSfx();
    this.game.punch();
    this.processEvents();
    this.syncHUD();
  },

  updateTitleMeta() {
    this.startBtn.textContent = '🚗 美原町を走る';
    this.titleMeta.textContent = `v${GAME_VERSION}`;
  },

  warpYura() {
    const { x, z, yaw } = YURA_START;
    if (this.game.teleportDrive(x,z,yaw)) this.game.player.pitch = .25;
  },

  warpRural() {
    const { x, z, yaw } = RURAL_START;
    if (this.game.teleportDrive(x, z, yaw)) {
      // Keep the mill in the opening frame on a narrow phone. Driving recentres the view.
      this.game.player.yaw += this.view.camera.aspect < .8 ? .44 : .13;
    }
  },

  warpGuard() {
    const { x, z, yaw, label } = STAGE6_GUARD_SPAWN;
    this.game.teleportDrive(x, z, yaw, label);
  },

  startDrive(preset = 'mihara') {
    unlockSfx();
    this.setMenuOpen(false);
    this.titleModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.commuteModal.classList.add('hidden');
    this.game.startSpectate(false);
    if (preset === 'kyujo') {
      this.game.warpToSeibuKyujo();
    } else if (preset === 'yura') {
      this.warpYura();
    } else if (preset === 'rural') {
      this.warpRural();
    } else if (preset === 'fly') {
      this.game.setTravelMode('fly');
    } else {
      this.game.setTravelMode('drive');
    }
    this.syncHUD();
  },

  startRun(nextDay = false) {
    unlockSfx();
    this.setMenuOpen(false);
    this.titleModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.commuteModal.classList.add('hidden');
    this.game.start(nextDay);
    this.stats.currentDay = this.game.day;
    storage.set(STATS_KEY, this.stats);
    this.syncHUD();
  },

  startSpectate(atHome=false) {
    unlockSfx();
    this.setMenuOpen(false);
    this.titleModal.classList.add('hidden');
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.commuteModal.classList.add('hidden');
    this.game.startSpectate(atHome);
    this.syncHUD();
  },

  goHome() {
    if (!this.game.goHome()) return;
    unlockSfx();
    this.clearModal.classList.add('hidden');
    this.processEvents();
    this.syncHUD();
  },

  returnToTitle() {
    this.setMenuOpen(false);
    this.overModal.classList.add('hidden');
    this.clearModal.classList.add('hidden');
    this.commuteModal.classList.add('hidden');
    const keepDay = this.game.day;
    this.game.reset(false);
    this.game.day = keepDay;
    this.updateTitleMeta();
    this.titleModal.classList.remove('hidden');
    this.syncHUD();
  },

  processEvents() {
    const events = this.game.drainEvents();
    const isDriveSim = this.game.phase === 'spectate';
    for (const ev of events) {
      if (isDriveSim && (
        ev.type === 'doorChime' || ev.type === 'punchWhiff' || ev.type === 'punchHit' ||
        ev.type === 'punchWrong' || ev.type === 'checkout' || ev.type === 'scanItem' ||
        ev.type === 'placeItems' || ev.type === 'fireworkPop' || ev.type === 'carAlarm' ||
        ev.type === 'streetNoise' || ev.type === 'cleanMess' || ev.type === 'nuisanceAlert' ||
        (ev.type === 'breachCrash' && ev.kind !== 'building')
      )) {
        continue;
      }
      if (ev.type === 'doorChime') playDoorChime();
      else if (ev.type === 'punchWhiff') playPunchWhiff();
      else if (ev.type === 'punchHit') {
        playPunchHit(ev.fallStyle);
        this.view.spawnHitBurst(ev.x, ev.y, ev.z, true);
      } else if (ev.type === 'punchWrong') playPunchWrong();
      else if (ev.type === 'checkout') playCheckout();
      else if (ev.type === 'scanItem') {
        playScanBeep();
        this.view.spawnScanFlash(ev.x, ev.y, ev.z);
      } else if (ev.type === 'placeItems') playPlaceItem();
      else if (ev.type === 'ragdollThud') playRagdollThud(ev.intensity);
      else if (ev.type === 'trafficHorn') playRoadSound('horn');
      else if (ev.type === 'carRamImpact'|| ev.type === 'carImpact') {
        this.view.carContact(this.game,ev);
        playRoadSound(ev.kind,ev.strength);
      } else if (ev.type === 'breachCrash') {
        if (!ev.ram && (ev.kind !== 'building' || this.view.store.miharaTown.getPavilion()?.phase !== 'chipped')) playBreachCrash();
        if (ev.kind !== 'building') this.view.spawnBreachDebris(ev.kind, ev.x, ev.y, ev.z);
      } else if (ev.type === 'fireworkPop') {
        playFireworkPop();
        this.view.spawnFireworkBurst(ev.x, ev.y, ev.z);
      } else if (ev.type === 'carAlarm') {
        playCarAlarm();
        this.view.spawnCarFlash(ev.x, ev.y, ev.z);
      } else if (ev.type === 'streetNoise') {
        playStreetNoise();
        this.view.spawnSoundWave(ev.x, 1.25, ev.z, ev.kind === 'boombox' ? '#22d3ee' : '#fb923c');
      } else if (ev.type === 'cleanMess') playClean();
      else if (ev.type === 'nuisanceAlert') playNuisanceAlert();
      else if (ev.type === 'gameover') {
        playGameOver();
        this.container.querySelector('#k3-over-reason').textContent = ev.reason;
        this.overModal.classList.remove('hidden');
      } else if (ev.type === 'commuteHome') {
        playCarCommute();
        if (ev.creditClear) {
          this.stats.clears += 1;
          this.stats.currentDay = this.game.day + 1;
          if (this.game.sales > this.stats.bestSales) this.stats.bestSales = this.game.sales;
          storage.set(STATS_KEY, this.stats);
          storage.setHighScore('konbini-3d', this.stats.bestSales);
        }
      } else if (ev.type === 'commuteDone') {
        this.container.querySelector('#k3-commute-title').textContent = `🏠 ${this.game.day}日目 おつかれさま！`;
        this.container.querySelector('#k3-cm-grade').textContent = this.game.grade;
        this.container.querySelector('#k3-cm-hits').textContent = String(this.game.defeatedCount);
        this.container.querySelector('#k3-cm-sales').textContent = `¥${this.game.sales.toLocaleString()}`;
        this.container.querySelector('#k3-cm-note').textContent = this.game.commuteEarly
          ? 'オハナ新所沢に到着。途中退勤のため同じ日から再開できます。'
          : 'オハナ新所沢に着きました。';
        this.container.querySelector('#k3-cm-next').textContent = this.game.commuteEarly
          ? `同じシフトへ（${this.game.day}日目）` : `次のシフトへ（${this.game.day + 1}日目）`;
        this.commuteModal.classList.remove('hidden');
      } else if (ev.type === 'clear') {
        playClear();
        this.stats.clears += 1;
        this.stats.currentDay = this.game.day + 1;
        if (this.game.sales > this.stats.bestSales) this.stats.bestSales = this.game.sales;
        storage.set(STATS_KEY, this.stats);
        storage.setHighScore('konbini-3d', this.stats.bestSales);
        this.container.querySelector('#k3-clear-title').textContent = `${this.game.day}日目 シフト終了！`;
        this.container.querySelector('#k3-clear-grade').textContent = this.game.grade;
        this.container.querySelector('#k3-clear-hits').textContent = String(this.game.defeatedCount);
        this.container.querySelector('#k3-clear-sales').textContent = `¥${this.game.sales.toLocaleString()}`;
        this.clearModal.classList.remove('hidden');
      }
    }
  },

  syncHUD() {
    const g = this.game;
    const isSpectate = g.phase === 'spectate';
    const isCommute = g.phase === 'commute_home';
    const mode = isSpectate ? (g.player.travelMode || 'walk') : 'walk';
    this.rootEl.classList.toggle('is-title', g.phase === 'title');
    this.rootEl.classList.toggle('is-spectate', isSpectate);
    this.roadMap.update(mode==='drive'?g.player:null,()=>this.view.store.miharaTown.getRoadMap());
    if (isSpectate) {
      let hudText = "";
      if (g.player.insideHome) {
        const room = getApartmentRoomLabel(g.player.x, g.player.z);
        hudText = `704号室 · ${room}`;
      } else if (mode === 'drive') {
        const kmh = Math.round(Math.abs(g.player.carSpeed || 0) * 3.6);
        const absElev = (71.58 + (g.player.elevationM || 0)).toFixed(1);
        const grade = g.player.gradePct || 0;
        const gSign = grade >= 0.05 ? '+' : (grade <= -0.05 ? '' : '±');
        hudText = `${kmh} km/h  ${absElev}m  ${gSign}${Math.abs(grade) < 0.05 ? '0.0' : grade.toFixed(1)}%`;
      } else if (mode === 'fly') {
        hudText = `${Math.round(g.player.alt || 0)}m`;
      }
      if (this.debugCoords) {
        const { x, z } = g.player;
        hudText += (hudText ? '  |  ' : '') + 'X ' + x.toFixed(1) + '  Z ' + z.toFixed(1);
      }
      setTextIfChanged(this.timeEl, hudText);
      this.modeWalkBtn.classList.toggle('active', mode === 'walk' && !g.player.insideHome);
      this.modeDriveBtn.classList.toggle('active', mode === 'drive' && !g.player.insideHome);
      this.modeFlyBtn.classList.toggle('active', mode === 'fly' && !g.player.insideHome);
      this.flyAltRow.classList.toggle('hidden', mode !== 'fly' || g.player.insideHome);
      this.focusClerkBtn.classList.add('hidden');
      this.warpStoreBtn.classList.remove('hidden');
      if (this.homeEnterBtn) {
        const showHomeChip = Boolean(g.player.insideHome || g.isNearHomeEntrance());
        this.homeEnterBtn.classList.toggle('hidden', !showHomeChip);
        setTextIfChanged(this.homeEnterBtn, g.player.insideHome ? '🚪 外へ出る' : '🏠 704号室へ入る');
      }
    } else {
      setTextIfChanged(this.timeEl, `${g.day}日 ${formatSec(g.timeLeft)}`);
      this.flyAltRow.classList.add('hidden');
      this.homeEnterBtn?.classList.add('hidden');
    }
    setTextIfChanged(this.ratingEl, `⭐${Math.ceil(g.rating)}%`);
    this.ratingEl.classList.toggle('hidden', isSpectate);
    setTextIfChanged(this.hitsEl, isSpectate
      ? `🏚️${g.destroyedBuildings}`
      : `💥${g.defeatedCount}`);
    this.hitsEl.classList.toggle('hidden', isSpectate);
    if (this.restoreBtn) {
      this.restoreBtn.classList.toggle('hidden', !isSpectate || !g.hasRestorableTown());
      this.restoreBtn.disabled = false;
      setTextIfChanged(this.restoreBtn, `↺ 復元 (${g.destroyedBuildings})`);
    }
    this.repairCarBtn.classList.toggle('hidden', !g.canRepairCar());
    if (this.blastBtn && isSpectate) {
      const spec = g.getBlastSpec();
      const preview = this.view ? this.view.lastBlastPreview : null;
      const hitSuffix = (preview && preview.hitCount > 0) ? ` (${preview.hitCount}棟)` : '';
      this.blastBtn.disabled = false;
      this.blastBtn.classList.remove('insufficient');
      setTextIfChanged(this.blastBtn, `${spec.label}${hitSuffix}`);
    }
    setTextIfChanged(this.salesEl, `¥${g.sales.toLocaleString()}`);
    this.salesEl.classList.toggle('hidden', isSpectate);
    if (this.todBtn) {
      const todIcons = { morning: '🌅', noon: '☀️', evening: '🌇', night: '🌙' };
      setTextIfChanged(this.todBtn, todIcons[g.timeOfDay] || '🌇');
    }

    this.shiftActionsEl.classList.toggle('hidden', g.phase !== 'playing');
    this.endShiftBtn.classList.toggle('hidden', !g.canEndShiftAtExit());
    this.spectateModesEl.classList.toggle('hidden', !isSpectate);
    this.spectateNavEl.classList.toggle('hidden', !isSpectate);
    this.spectateToolsEl.classList.toggle('hidden', !isSpectate || Boolean(g.player.insideHome));
    this.commuteBarEl.classList.toggle('hidden', !isCommute);
    this.rootEl.classList.toggle('is-returning',isCommute||g.phase==='commute_done');
    if(isCommute)setTextIfChanged(this.tripLabel, this.view.commuteLabel||'帰宅中');
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('hidden', !(g.phase === 'playing' || (isSpectate && this.menuOpen)));
    }

    const hint = g.getContextHint();
    this.ctxBtn.disabled = !hint.action;
    setTextIfChanged(this.ctxBtn, hint.label);
    this.ctxBtn.classList.toggle('ready', !!hint.action);

    const lock = g.phase === 'playing' ? g.getPunchTarget() : null;
    const hasNuisanceTarget = !!(lock && lock.kind === 'nuisance');
    const hasNormalTarget = !!(lock && lock.kind === 'normal');
    const blastPreviewHit = isSpectate && this.view?.lastBlastPreview?.hitCount > 0;
    this.punchBtn.classList.toggle('target-lock', hasNuisanceTarget);
    setTextIfChanged(this.punchBtn, hasNuisanceTarget ? '💥 殴れる！' : (hasNormalTarget ? '⚠ 客に注意' : '🔨 殴る！'));
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('target-lock', hasNuisanceTarget || blastPreviewHit);
      this.crosshairEl.classList.toggle('target-warn', hasNormalTarget && !hasNuisanceTarget);
    }

    if (g.phase === 'playing' && g.shoutTimer > 0) {
      setTextIfChanged(this.shoutEl, g.shoutText);
      this.shoutEl.classList.remove('hidden');
    } else {
      this.shoutEl.classList.add('hidden');
    }

    const notice = g.getHUDNotice();
    if (!isSpectate && notice) {
      setTextIfChanged(this.noticeEl, notice.text);
      const noticeClass = `k3-notice show ${notice.tone}`;
      if (this.noticeEl.className !== noticeClass) this.noticeEl.className = noticeClass;
    } else {
      setTextIfChanged(this.noticeEl, '');
      if (this.noticeEl.className !== 'k3-notice') this.noticeEl.className = 'k3-notice';
    }

    const markers = this.view.getProjectedMarkers(g);
    const markerHtml = markers
      .map(
        (m) =>
          `<div class="k3-marker ${m.tone}${m.offscreen ? ' edge' : ''}" style="left:${m.x.toFixed(0)}px;top:${m.y.toFixed(0)}px">${m.label}</div>`
      )
      .join('');
    if (this.markerHtml !== markerHtml) {
      this.markersEl.innerHTML = markerHtml;
      this.markerHtml = markerHtml;
    }
  },

  loop(now) {
    if (this.destroyed) return;
    const frameMs = now - this.lastTime;
    const dt = Math.min(0.05, Math.max(0, frameMs / 1000));
    this.lastTime = now;
    if(this.cityPlan.open){
      stopDriveSound();
      this.rafId=requestAnimationFrame(this.loop);
      return;
    }

    if (this.orbitTrial?.running() && this.menuOpen) {
      this.orbitTrial.pause(frameMs);
      stopDriveSound();
      this.rafId=requestAnimationFrame(this.loop);
      return;
    }
    // 移動ベクトル統合（左スティック＋キーボードWASD）
    let fwd = this.stickVec.y;
    let strafe = this.stickVec.x;
    if (this.keys.has('w')) fwd += 1;
    if (this.keys.has('s')) fwd -= 1;
    if (this.keys.has('d')) strafe += 1;
    if (this.keys.has('a')) strafe -= 1;
    if (this.keys.has('arrowleft')) this.game.turnPlayer(2.2 * dt, 0);
    if (this.keys.has('arrowright')) this.game.turnPlayer(-2.2 * dt, 0);
    if (this.game.phase === 'spectate' && this.game.player.travelMode === 'fly') {
      if (this.keys.has(' ') || this.keys.has('e')) this.game.setFlyVertical(1);
      else if (this.keys.has('shift') || this.keys.has('q')) this.game.setFlyVertical(-1);
    }

    const trialInput=this.orbitTrial?.input(now,fwd,strafe);
    if (trialInput) { fwd=trialInput.fwd; strafe=trialInput.strafe; }
    const moving = Math.hypot(fwd, strafe) > 0.08 && (this.game.phase === 'playing' || this.game.phase === 'spectate');
    if (moving) this.game.movePlayer(fwd, strafe, dt);

    if (this.punchHeld && this.game.phase === 'playing' && this.game.player.swingCooldown <= 0) {
      this.game.punch();
    }

    if(this.game.phase==='spectate' && this.game.player.travelMode==='drive'){
      const p=this.game.player;
      this.game.roadBodies=this.view.store.roadBodies(p.x,p.z);
    }
    if(this.view.store.miharaTown.shops.damaged)this.game.hasTownDamage=true;
    this.game.step(dt,trialInput ? this.orbitTrial.collision() : null);
    const p = this.game.player;
    updateDriveSound(this.game.phase === 'spectate' && p.travelMode === 'drive',
      this.bgmEnabled, p.carSpeed, fwd, p.braking);
    this.processEvents();
    this.cityPlan.update();
    this.view.render(this.game, dt, moving, this.menuOpen);
    this.orbitTrial?.sample(now,frameMs);
    for (const kind of this.view.store.miharaTown.drainImpacts()) playMaterialImpact(kind);
    this.syncHUD();

    this.rafId = requestAnimationFrame(this.loop);
  },

  destroy() {
    this.destroyed = true;
    stopDriveSound();
    document.removeEventListener('visibilitychange', this.onAudioVisibility);
    window.removeEventListener('pagehide', stopDriveSound);
    this.cityPlan?.dispose();
    this.cityPlan=null;
    this.roadMap?.dispose();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.rootEl) this.rootEl.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    if (this.view) {
      this.view.dispose();
      this.view = null;
    }
  },
};
