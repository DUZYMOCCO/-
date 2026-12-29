/**
 * 僕、アルバイトォォ！3D UI モジュール（v2.1.0）
 * 全画面3Dコンビニ（Three.js r188）・左仮想スティック・右視点ドラッグ・大迫力パンチ！
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import { createCityPlan } from './city-plan.js?v=31';
import { createRoadMap } from './road-map.js?v=32';
import { KonbiniActionGame, GAME_VERSION } from './engine.js?v=39';
import { Konbini3DView } from './scene-controller.js?v=39';
import { getApartmentRoomLabel } from './home-apartment.js?v=35';
import { CARS } from './vehicles.js?v=39';
import {
  unlockSfx,
  playMaterialImpact,
  playRoadSound,
  playDoorChime,
  playPunchWhiff,
  playPunchHit,
  playBatCrack,
  playPunchWrong,
  playCheckout,
  playClean,
  playScanBeep,
  playPlaceItem,
  playPickupBox,
  playRestock,
  playStockout,
  playRagdollThud,
  playFireworkPop,
  playCarAlarm,
  playCarCommute,
  playStreetNoise,
  playBreachCrash,
  playNuisanceAlert,
  playClear,
  playGameOver,
} from './sfx.js?v=38';

const STATS_KEY = 'konbini_3d_stats_v1';

function formatSec(sec) {
  const s = Math.max(0, Math.ceil(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default {
  async prepare() {
    await loadCss(new URL('../css/konbini3d.css?v=39', import.meta.url).href);
  },

  init(container, onBackToHub) {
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

    this.buildDOM();
    this.roadMap=createRoadMap(this.rootEl);
    this.view = new Konbini3DView(this.canvas);
    this.cityPlan=createCityPlan(this.rootEl,this.view,this.game,()=>{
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

        <!-- 左上フローティングHUD -->
        <div class="k3-hud-tl">
          <button type="button" class="k3-icon-btn k3-back-btn" id="k3-back" aria-label="工房にもどる">‹</button>
          <div class="k3-pill">
            <span class="k3-time" id="k3-time">01:30</span>
            <span class="k3-rating" id="k3-rating">⭐100%</span>
            <span class="k3-hits" id="k3-hits">💥0</span>
            <span class="k3-sales" id="k3-sales">¥0</span>
          </div>
        </div>

        <!-- 右上時間帯・消音 -->
        <div class="k3-hud-tr">
          <button type="button" class="k3-icon-btn" id="k3-tod-btn" aria-label="時間帯切替">🌇</button>
          <button type="button" class="k3-icon-btn" id="k3-sound" aria-label="サウンド切替">🔊</button>
        </div>

        <!-- 左スティック表示 -->
        <div class="k3-stick-base hidden" id="k3-stick-base">
          <div class="k3-stick-knob" id="k3-stick-knob"></div>
        </div>

        <!-- 右下アクションボタン -->
        <div class="k3-actions" id="k3-shift-actions">
          <button type="button" class="k3-btn-ctx" id="k3-ctx-btn" disabled>📟 レジ</button>
          <button type="button" class="k3-btn-ctx ready hidden" id="k3-end-shift">🏠 バイトを終えて帰る</button>
          <button type="button" class="k3-btn-punch" id="k3-punch-btn">🔨 殴る！</button>
        </div>

        <!-- 見学・ドライブ・空飛行モード右下ボタン -->
        <div class="k3-actions hidden" id="k3-spectate-actions">
          <div class="k3-mode-row hidden" id="k3-home-enter-row">
            <button type="button" class="k3-btn-ctx ready k3-home-enter" id="k3-home-enter-btn">🏠 704号室へ入る</button>
          </div>
          <div class="k3-mode-row" id="k3-mode-row">
            <button type="button" class="k3-mode-pill active" id="k3-mode-walk">🚶 徒歩</button>
            <button type="button" class="k3-mode-pill" id="k3-mode-drive">🚗 車</button>
            <button type="button" class="k3-mode-pill" id="k3-mode-fly">✈️ 空</button>
          </div>
          <div class="k3-mode-row hidden" id="k3-car-row">
            <button type="button" class="k3-mode-pill" id="k3-model" title="車種切替 (C)"></button>
            <button type="button" class="k3-mode-pill" id="k3-inspect" title="停車時に鑑賞 (V)">鑑賞</button>
          </div>
          <div class="k3-mode-row hidden" id="k3-fly-alt-row">
            <button type="button" class="k3-btn-ctx ready" id="k3-fly-up">⬆️ 上昇</button>
            <button type="button" class="k3-btn-ctx ready" id="k3-fly-down">⬇️ 下降</button>
          </div>
          <div class="k3-mode-row" id="k3-blast-row">
            <button type="button" class="k3-btn-ctx ready hidden" id="k3-restore-btn">町を復元</button>
            <button type="button" class="k3-btn-ctx ready hidden" id="k3-repair-car">車を修理</button>
            <button type="button" class="k3-btn-blast" id="k3-blast-btn">💥 ぶっ壊す</button>
          </div>
          <div class="k3-mode-row" id="k3-nav-row">
            <button type="button" class="k3-btn-ctx ready" id="k3-focus-clerk">📸 店員</button>
            <button type="button" class="k3-btn-ctx ready" id="k3-warp-home">🏠 家へ</button>
            <button type="button" class="k3-btn-ctx ready hidden" id="k3-warp-store">🏪 店へ</button>
            <button type="button" class="k3-btn-ctx ready" id="k3-work-btn">🏢 出勤</button>
          </div>
        </div>

        <!-- 帰宅カットシーンバナー -->
        <div class="k3-commute-bar hidden" id="k3-commute-bar">
          <span>🚗 車で帰宅中…</span>
          <button type="button" class="k3-skip-btn" id="k3-skip-commute">スキップ</button>
        </div>

        <!-- タイトルモーダル -->
        <div class="k3-modal" id="k3-title-modal">
          <div class="k3-card">
            <div class="k3-title">僕、アルバイトォォ！3D</div>
            <div class="k3-sub">舞台：所沢市美原町 1km四方（美原小学校前）<br>普通の客はタップでスキャン。迷惑客はハンマーで撃退！</div>
            <div class="k3-meta" id="k3-title-meta"></div>
            <button type="button" class="k3-btn k3-coworker-btn" id="k3-coworker-btn"></button>
            <button type="button" class="k3-btn primary" id="k3-start-btn">シフト開始</button>
            <button type="button" class="k3-btn" id="k3-spectate-btn">✈️ 街を見学・ドライブ・空から見る</button>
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
            <button type="button" class="k3-btn" id="k3-cm-enter-room">🏠 704号室（3LDK）に入る</button>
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
    this.shiftActionsEl = q('#k3-shift-actions');
    this.spectateActionsEl = q('#k3-spectate-actions');
    this.homeEnterRow = q('#k3-home-enter-row');
    this.homeEnterBtn = q('#k3-home-enter-btn');
    this.modeRowEl = q('#k3-mode-row');
    this.blastRowEl = q('#k3-blast-row');
    this.modeWalkBtn = q('#k3-mode-walk');
    this.modeDriveBtn = q('#k3-mode-drive');
    this.modeFlyBtn = q('#k3-mode-fly');
    this.carRow = q('#k3-car-row');
    this.modelBtn = q('#k3-model');
    this.inspectBtn = q('#k3-inspect');
    this.flyAltRow = q('#k3-fly-alt-row');
    this.focusClerkBtn = q('#k3-focus-clerk');
    this.warpHomeBtn = q('#k3-warp-home');
    this.warpStoreBtn = q('#k3-warp-store');
    this.blastBtn = q('#k3-blast-btn');
    this.restoreBtn = q('#k3-restore-btn');
    this.repairCarBtn = q('#k3-repair-car');
    this.commuteBarEl = q('#k3-commute-bar');
    this.tripLabel = this.commuteBarEl.querySelector('span');
    this.ctxBtn = q('#k3-ctx-btn');
    this.punchBtn = q('#k3-punch-btn');
    this.startBtn = q('#k3-start-btn');
    this.coworkerBtn = q('#k3-coworker-btn');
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
    this.todBtn.addEventListener('click', () => {
      this.game.cycleTimeOfDay();
      this.syncHUD();
    });
    this.soundBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      storage.setSoundMuted(muted);
      this.updateSoundBtn();
      if (!muted) { unlockSfx(); playCheckout(); }
    });

    q('#k3-start-btn').addEventListener('click', () => this.startRun(false));
    this.coworkerBtn.addEventListener('click', () => {
      this.game.cycleCoworker();
      this.updateTitleMeta();
    });
    q('#k3-spectate-btn').addEventListener('click', () => this.startSpectate());
    q('#k3-focus-clerk').addEventListener('click', () => this.game.focusCameraOnClerk());
    this.warpHomeBtn.addEventListener('click', () => { this.game.warpToHome(); this.syncHUD(); });
    this.homeEnterBtn.addEventListener('click', () => {
      if (this.game.player.insideHome) this.game.exitHomeApartment();
      else this.game.enterHomeApartment();
      this.syncHUD();
    });
    this.warpStoreBtn.addEventListener('click', () => { this.game.warpToStore(); this.syncHUD(); });
    this.blastBtn.addEventListener('click', (e) => { e.stopPropagation(); this.triggerBlast(); });
    this.restoreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.view.restoreTown(this.game);
      this.syncHUD();
    });
    this.repairCarBtn.addEventListener('click', () => { this.game.repairCar(); this.syncHUD(); });
    this.modelBtn.addEventListener('click', () => this.cycleCar());
    this.inspectBtn.addEventListener('click', () => this.toggleInspection());
    q('#k3-mode-walk').addEventListener('click', () => { this.game.setTravelMode('walk'); this.syncHUD(); });
    q('#k3-mode-drive').addEventListener('click', () => { this.game.setTravelMode('drive'); this.syncHUD(); });
    q('#k3-mode-fly').addEventListener('click', () => { this.game.setTravelMode('fly'); this.syncHUD(); });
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
    q('#k3-cm-enter-room').addEventListener('click', () => {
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
      if (this.cityPlan.open || e.target.closest('button, .k3-modal')) return;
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
      this.keys.add(k);
      if (this.game.phase === 'spectate') {
        if (k === 'c' && !e.repeat) this.cycleCar();
        else if (k === 'v' && !e.repeat) this.toggleInspection();
        else if (k === '1') { this.game.setTravelMode('walk'); this.syncHUD(); }
        else if (k === '2') { this.game.setTravelMode('drive'); this.syncHUD(); }
        else if (k === '3') { this.game.setTravelMode('fly'); this.syncHUD(); }
        else if (k === 'r') { this.game.warpToStore(); this.syncHUD(); }
        else if (k === 't') { this.game.cycleTimeOfDay(); this.syncHUD(); }
        else if (k === 'f' && !this.game.player.insideHome) { this.triggerBlast(); }
        else if ((k === 'e' || k === 'enter') && this.game.player.travelMode !== 'fly') {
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

  updateSoundBtn() {
    this.soundBtn.textContent = sound.isMuted ? '🔇' : '🔊';
  },

  triggerBlast() {
    if (this.game.player.insideHome) return;
    if (this.game.player.inspectCar) return;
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
    this.startBtn.textContent = `シフト開始（${this.game.day}日目）`;
    if (this.coworkerBtn) {
      const p = this.game.getActiveCoworkerProfile();
      const prefix = this.game.selectedCoworkerId ? '相棒指名' : '今日の相棒';
      this.coworkerBtn.textContent = `👥 ${prefix}：${p.icon} ${p.name}（${p.roleLabel}） ↻`;
    }
    this.titleMeta.textContent = `最高売上 ¥${this.stats.bestSales.toLocaleString()} · クリア ${this.stats.clears}回 · v${GAME_VERSION}`;
  },

  startRun(nextDay = false) {
    unlockSfx();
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
    for (const ev of events) {
      if (ev.type === 'doorChime') playDoorChime();
      else if (ev.type === 'punchWhiff') playPunchWhiff();
      else if (ev.type === 'punchHit') {
        if (ev.weapon === 'bat') playBatCrack();
        else playPunchHit(ev.fallStyle);
        this.view.spawnHitBurst(ev.x, ev.y, ev.z, true, ev.weapon === 'bat');
      } else if (ev.type === 'punchWrong') playPunchWrong();
      else if (ev.type === 'checkout') playCheckout();
      else if (ev.type === 'scanItem') {
        playScanBeep();
        this.view.spawnScanFlash(ev.x, ev.y, ev.z);
      } else if (ev.type === 'placeItems') playPlaceItem();
      else if (ev.type === 'pickupBox') playPickupBox();
      else if (ev.type === 'restockShelf') {
        playRestock();
        this.view.spawnRestockBurst(ev.x, ev.y, ev.z);
      } else if (ev.type === 'stockout') playStockout();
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
    const inspect = isSpectate && g.player.travelMode === 'drive' && g.player.inspectCar;
    this.rootEl.classList.toggle('is-inspecting', inspect);
    this.rootEl.classList.toggle('is-driving', isSpectate && g.player.travelMode === 'drive');
    const mode = isSpectate ? (g.player.travelMode || 'walk') : 'walk';
    this.rootEl.classList.toggle('is-title', g.phase === 'title');
    this.roadMap.update(mode==='drive'?g.player:null,this.view.store.miharaTown.getRoadMap());
    if (isSpectate) {
      const insideHome = Boolean(g.player.insideHome);
      if (insideHome) {
        this.timeEl.textContent = `🏠 704号室 · ${getApartmentRoomLabel(g.player.x, g.player.z)}`;
        this.homeEnterRow.classList.remove('hidden');
        this.homeEnterBtn.textContent = '🚪 外へ出る';
        this.modeRowEl.classList.add('hidden');
        this.flyAltRow.classList.add('hidden');
        this.blastRowEl.classList.add('hidden');
        this.focusClerkBtn.classList.add('hidden');
        this.warpHomeBtn.classList.add('hidden');
        this.warpStoreBtn.classList.remove('hidden');
      } else {
        if (mode === 'drive') {
          this.timeEl.textContent = `🚗 ${Math.round(Math.abs(g.player.carSpeed || 0) * 3.6)} km/h`;
        } else if (mode === 'fly') {
          this.timeEl.textContent = `✈️ 高度 ${Math.round(g.player.alt || 0)}m`;
        } else {
          this.timeEl.textContent = '👀 見学中';
        }
        const nearHome = g.isNearHomeEntrance();
        this.homeEnterRow.classList.toggle('hidden', !nearHome);
        this.homeEnterBtn.textContent = '🏠 704号室へ入る';
        this.modeRowEl.classList.remove('hidden');
        this.blastRowEl.classList.remove('hidden');
        this.modeWalkBtn.classList.toggle('active', mode === 'walk');
        this.modeDriveBtn.classList.toggle('active', mode === 'drive');
        this.modeFlyBtn.classList.toggle('active', mode === 'fly');
        this.flyAltRow.classList.toggle('hidden', mode !== 'fly');
        this.focusClerkBtn.classList.toggle('hidden', mode !== 'walk' || !g.isNearStoreForHUD());
        this.warpHomeBtn.classList.toggle('hidden', nearHome);
        this.warpStoreBtn.classList.toggle('hidden', mode === 'walk' && Math.hypot(g.player.x, g.player.z) < 28);
      }
      this.carRow.classList.toggle('hidden', mode !== 'drive' || g.player.insideHome);
      if (mode === 'drive') {
        this.modelBtn.textContent = CARS[g.player.carModel].label + '  ↻';
        this.inspectBtn.disabled = Math.abs(g.player.carSpeed) > .01;
        this.inspectBtn.textContent = g.player.inspectCar ? '戻る' : '鑑賞';
      }
    } else {
      this.timeEl.textContent = `${g.day}日 ${formatSec(g.timeLeft)}`;
    }
    this.ratingEl.textContent = `⭐${Math.ceil(g.rating)}%`;
    this.hitsEl.textContent = isSpectate
      ? `🏚️${g.destroyedBuildings}`
      : `💥${g.defeatedCount}`;
    if (this.restoreBtn) {
      this.restoreBtn.classList.toggle('hidden', !isSpectate || !g.hasRestorableTown());
      const rCd = g.restoreCooldown > 0;
      this.restoreBtn.disabled = rCd;
      this.restoreBtn.textContent = rCd ? `⏳ ${g.restoreCooldown.toFixed(1)}s` : '町を復元';
    }
    this.repairCarBtn.classList.toggle('hidden', !g.canRepairCar());
    if (this.blastBtn && isSpectate) {
      const spec = g.getBlastSpec();
      const preview = this.view ? this.view.lastBlastPreview : null;
      const hitSuffix = (preview && preview.hitCount > 0) ? ` (${preview.hitCount}棟)` : '';
      const onCd = g.blastCooldown > 0;
      const noFunds = g.sales < spec.cost;
      this.blastBtn.disabled = onCd || noFunds;
      this.blastBtn.classList.toggle('insufficient', !onCd && noFunds);
      if (onCd) {
        this.blastBtn.textContent = `⏳ ${g.blastCooldown.toFixed(1)}s`;
      } else {
        this.blastBtn.textContent = `${spec.label} ¥${spec.cost.toLocaleString()}${hitSuffix}`;
      }
    }
    this.salesEl.textContent = `¥${g.sales.toLocaleString()}`;
    if (this.todBtn) {
      const todIcons = { morning: '🌅', noon: '☀️', evening: '🌇', night: '🌙' };
      this.todBtn.textContent = todIcons[g.timeOfDay] || '🌇';
    }

    this.shiftActionsEl.classList.toggle('hidden', g.phase !== 'playing');
    this.endShiftBtn.classList.toggle('hidden', !g.canEndShiftAtExit());
    this.spectateActionsEl.classList.toggle('hidden', !isSpectate);
    this.commuteBarEl.classList.toggle('hidden', !isCommute);
    this.rootEl.classList.toggle('is-returning',isCommute||g.phase==='commute_done');
    if(isCommute)this.tripLabel.textContent=this.view.commuteLabel||'帰宅中';
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('hidden', (g.phase !== 'playing' && !isSpectate) || Boolean(g.player.insideHome));
    }

    const hint = g.getContextHint();
    this.ctxBtn.disabled = !hint.action;
    this.ctxBtn.textContent = hint.label;
    this.ctxBtn.classList.toggle('ready', !!hint.action);

    const lock = g.phase === 'playing' ? g.getPunchTarget() : null;
    const hasNuisanceTarget = !!(lock && lock.kind === 'nuisance');
    const hasNormalTarget = !!(lock && lock.kind === 'normal');
    const blastPreviewHit = isSpectate && this.view?.lastBlastPreview?.hitCount > 0;
    this.punchBtn.classList.toggle('target-lock', hasNuisanceTarget);
    this.punchBtn.textContent = hasNuisanceTarget ? '💥 殴れる！' : (hasNormalTarget ? '⚠ 客に注意' : '🔨 殴る！');
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('target-lock', hasNuisanceTarget || blastPreviewHit);
      this.crosshairEl.classList.toggle('target-warn', hasNormalTarget && !hasNuisanceTarget);
    }

    if ((g.phase === 'playing' || isSpectate) && g.isNearStoreForHUD() && g.shoutTimer > 0) {
      this.shoutEl.textContent = g.shoutText;
      this.shoutEl.classList.remove('hidden');
    } else {
      this.shoutEl.classList.add('hidden');
    }

    const notice = g.getHUDNotice();
    if (notice) {
      this.noticeEl.textContent = notice.text;
      this.noticeEl.className = `k3-notice show ${notice.tone}`;
    } else {
      this.noticeEl.textContent = '';
      this.noticeEl.className = 'k3-notice';
    }

    const markers = this.view.getProjectedMarkers(g);
    this.markersEl.innerHTML = markers
      .map(
        (m) =>
          `<div class="k3-marker ${m.tone}${m.offscreen ? ' edge' : ''}" style="left:${m.x.toFixed(0)}px;top:${m.y.toFixed(0)}px">${m.label}</div>`
      )
      .join('');
  },

  cycleCar() {
    const p = this.game.player;
    if (p.travelMode !== 'drive') return;
    p.carModel = (p.carModel + 1) % CARS.length;
    this.syncHUD();
  },

  toggleInspection() {
    const p = this.game.player;
    if (p.travelMode !== 'drive' || Math.abs(p.carSpeed) > .01) return;
    p.inspectCar = !p.inspectCar;
    p.yaw = p.carYaw + (p.inspectCar ? .85 : 0);
    p.pitch = p.inspectCar ? 0 : -.14;
    this.syncHUD();
  },

  loop(now) {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if(this.cityPlan.open){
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

    const moving = Math.hypot(fwd, strafe) > 0.08 && (this.game.phase === 'playing' || this.game.phase === 'spectate');
    if (moving && this.game.player.inspectCar) this.toggleInspection();
    if (moving) this.game.movePlayer(fwd, strafe, dt);
    else if (this.game.player.travelMode === 'drive') {
      this.game.player.carSteer = 0;
      this.game.player.braking = false;
    }

    if (this.punchHeld && this.game.phase === 'playing' && this.game.player.swingCooldown <= 0) {
      this.game.punch();
    }

    if(this.game.phase==='spectate' && this.game.player.travelMode==='drive'){
      const p=this.game.player;
      this.game.roadBodies=this.view.store.roadBodies(p.x,p.z);
    }
    this.game.step(dt);
    this.processEvents();
    this.cityPlan.update();
    this.view.render(this.game, dt, moving);
    for (const kind of this.view.store.miharaTown.drainImpacts()) playMaterialImpact(kind);
    this.syncHUD();

    this.rafId = requestAnimationFrame(this.loop);
  },

  destroy() {
    this.destroyed = true;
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
