import { BattleReplay, replayAllies, replaySceneAt } from './battle-replay.js?v=29';
import { PORTRAIT_EYES, recruitPortrait } from './recruit-portrait.js?v=12';
/**
 * 朧京立志伝 — 画面UI・マルチタッチ操作・軍議・同僚名簿管理（v0.2.0）
 * 戦闘ボタンは4つ（斬撃・破魔符・結界・回避）固定・号令なし
 */
import { storage } from '../../common/js/storage.js';
import { STAGES, BU_SKILLS, HOU_SKILLS, MAX_SKILL_LEVEL } from './data.js?v=12';
import {
  createInitialSave,
  normalizeSave,
  computePlayerStats,
  skillUpgradeCost,
  canUpgradeSkill,
  upgradeSkill,
  nextRankForProgress,
  isStageUnlocked,
  allySkillProfile,
  normalizeMaterials,
  MATERIAL_LABELS,
} from './rules.js?v=30';
import {
  GEAR_SLOTS,
  GEAR_ITEMS,
  GEAR_RECIPE_IDS,
  QUALITY_LABELS,
  FORGE_SWEEP_MS,
  heroClassOf,
  heroClassLabel,
  peerClassOf,
  canEquipGear,
  canAffordForge,
  forgeTimingGrade,
  forgeGear,
  assignGear,
  commitCampTransaction,
  gearEffectText,
  peerGearSummary,
  gearRestrictionText,
  gearSlotLabel,
  forgeCost,
} from './gear.js?v=1';
import { masteryLevel } from './shinobi.js?v=1';
import { BattleWorld } from './world.js?v=30';
import { BattleRenderer } from './renderer.js?v=30';
import { sfx, unlockSfx } from './audio.js?v=7';
import { spriteBank } from './sprites.js?v=29';

const SAVE_KEY = 'oboro_risshi_save_v1';
const PORTRAITS = {
  genta: './oboro-risshi/assets/portrait-genta.jpg',
  sayo: './oboro-risshi/assets/portrait-sayo.jpg',
  toudou: './oboro-risshi/assets/portrait-toudou.jpg',
  mio: './oboro-risshi/assets/portrait-mio.jpg',
};

function setRecruitPortrait(element, portrait) {
  element.style.backgroundImage = portrait
    ? `url("./oboro-risshi/assets/portraits/recruits-${portrait.role}.webp")` : '';
  element.style.backgroundPosition = portrait
    ? `${(portrait.tile % 4) * 100 / 3}% ${Math.floor(portrait.tile / 4) * 50}%` : '';
  if (portrait) {
    const [eyeX, eyeY, lensGap] = PORTRAIT_EYES[portrait.role]?.[portrait.tile] || [50, 49, 19];
    element.style.setProperty('--ob-eye-x', eyeX + '%');
    element.style.setProperty('--ob-eye-y', eyeY + '%');
    element.style.setProperty('--ob-eye-gap', lensGap + '%');
    element.dataset.portraitVariant = String(portrait.variant);
  }
  else delete element.dataset.portraitVariant;
  element.hidden = !portrait;
}

function portraitUrlFor(speaker) {
  if (!speaker) return PORTRAITS.toudou;
  if (speaker.includes('源太')) return PORTRAITS.genta;
  if (speaker.includes('小夜')) return PORTRAITS.sayo;
  if (speaker.includes('白川') || speaker.includes('澪')) return PORTRAITS.mio;
  return PORTRAITS.toudou;
}

function weaponIcon(w) {
  if (w === 'spear') return '🔱';
  if (w === 'bow') return '🏹';
  if (w === 'kunai') return '🗡️';
  if (w === 'shuriken') return '✦';
  return '🗡️';
}

export class OboroApp {
  constructor(container, onBackToHub) {
    this.container = container;
    this.onBackToHub = onBackToHub;
    this.save = this.loadSave();
    this.world = null;
    this.renderer = null;
    this.rafId = 0;
    this.lastFrameTime = 0;
    this.disposed = false;
    this.keys = new Set();
    this.stickPointerId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.activeDialogLines = [];
    this.activeDialogIdx = 0;
    this.hudTick = 0;
    this.listeners = [];

    this.mountDOM();
    this.bindGlobalEvents();
    spriteBank.preloadAll();
    this.showScreen('title');
  }

  loadSave() {
    const raw = storage.get(SAVE_KEY, null);
    const save = normalizeSave(raw || createInitialSave());
    if (raw?.roster && save.roster.some(peer => {
      const old = raw.roster.find(p => p?.id === peer.id);
      return !!old && (old.gender !== peer.gender || JSON.stringify(old.appearance) !== JSON.stringify(peer.appearance));
    })) {
      // Write only the migrated portrait fields to legacy save, not a new progress snapshot.
      const appearances = new Map(save.roster.map(peer => [peer.id, { appearance: peer.appearance, gender: peer.gender }]));
      storage.set(SAVE_KEY, {
        ...raw,
        roster: raw.roster.map(p => p && appearances.has(p.id) ? {...p, ...appearances.get(p.id)} : p),
      });
    }
    return save;
  }

  persistSave() {
    storage.set(SAVE_KEY, this.save);
    storage.setHighScore('oboro-risshi', this.save.merit);
  }

  addListener(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this.listeners.push(() => target.removeEventListener(type, fn, opts));
  }

  mountDOM() {
    this.container.innerHTML = `
      <div class="oboro-root" id="ob-root">
        <!-- タイトル画面 -->
        <section class="oboro-screen ob-title-screen" id="ob-screen-title">
          <div class="ob-title-top">
            <button class="ob-btn ghost" id="ob-btn-title-hub">← 工房へ</button>
          </div>
          <div class="ob-title-brand">
            <div class="ob-title-kicker">平安百鬼 立身アクション</div>
            <h1 class="ob-title-main">朧京立志伝</h1>
            <div class="ob-title-sub">一兵卒から百戦を生き抜き、武法を修めよ</div>
          </div>
          <div class="ob-title-actions">
            <button class="ob-btn" id="ob-btn-start">軍議へ出立</button>
            <button class="ob-btn ghost" id="ob-btn-quick-play">初陣へ直行</button>
          </div>
        </section>

        <!-- 軍議（キャンプ） -->
        <section class="oboro-screen ob-camp-screen oboro-hidden" id="ob-screen-camp">
          <header class="ob-camp-header">
            <div class="ob-rank-badge">
              <div class="ob-rank-seal" id="ob-rank-seal">兵</div>
              <div>
                <div class="ob-rank-title" id="ob-rank-title">新兵</div>
                <div class="ob-rank-meta" id="ob-rank-meta">生存 0戦 ・ 戦功 0</div>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <div class="ob-points-pill" id="ob-points-pill">鍛錬点 0</div>
              <div class="ob-points-pill" id="ob-materials-pill">鍛冶くず 0</div>
              <button class="ob-btn ghost" id="ob-btn-camp-hub" style="padding:6px 10px;">← 工房</button>
            </div>
          </header>

          <div class="ob-camp-grid">
            <div class="ob-panel">
              <div class="ob-panel-title">
                <span>武法鍛錬</span>
                <span id="ob-stats-brief" style="font-size:10px; color:#d6cbb8; font-weight:600;"></span>
              </div>
              <div class="ob-harmony-box">
                <div class="ob-harmony-head">
                  <span style="color:#fca5a5; font-weight:800;">武 <span id="ob-bu-lv">0</span></span>
                  <span class="ob-harmony-tag balanced" id="ob-harmony-tag">均衡</span>
                  <span style="color:#bae6fd; font-weight:800;">法 <span id="ob-hou-lv">0</span></span>
                </div>
                <div class="ob-balance-track">
                  <div class="ob-balance-needle" id="ob-balance-needle" style="left:50%;"></div>
                </div>
              </div>
              <div class="ob-skill-columns">
                <div>
                  <div class="ob-skill-col-title bu">武力（対人・連撃）</div>
                  <div id="ob-bu-skills"></div>
                </div>
                <div>
                  <div class="ob-skill-col-title hou">法力（対妖・破魔）</div>
                  <div id="ob-hou-skills"></div>
                </div>
              </div>

              <div class="ob-roster-box">
                <div class="ob-panel-title" style="margin-bottom:6px; margin-top:8px;">
                  <span>同僚名簿</span>
                  <span id="ob-fallen-count" style="font-size:10px; color:#fca5a5;">戦死 0名</span>
                </div>
                <div class="ob-roster-grid" id="ob-roster-grid"></div>
              </div>

              <div class="ob-forge-box">
                <div class="ob-panel-title" style="margin-bottom:6px; margin-top:8px;">
                  <span>鍛冶場</span>
                  <span id="ob-forge-msg" style="font-size:10px; color:#d6cbb8; font-weight:600;"></span>
                </div>
                <div class="ob-gear-equipped" id="ob-gear-equipped"></div>
                <div class="ob-forge-recipes" id="ob-forge-recipes"></div>
                <div class="ob-gear-bag" id="ob-gear-bag"></div>
              </div>
            </div>

            <div class="ob-panel">
              <div class="ob-panel-title">
                <span>合戦選択</span>
                <span id="ob-clear-count" style="font-size:10px; color:#d6cbb8;">0 / 5 制覇</span>
              </div>
              <div class="ob-stage-list" id="ob-stage-list"></div>
            </div>
          </div>
        </section>

        <!-- 戦闘画面 -->
        <section class="oboro-screen ob-battle-screen oboro-hidden" id="ob-screen-battle">
          <canvas class="ob-canvas" id="ob-canvas"></canvas>

          <div class="ob-hud-top">
            <div class="ob-hud-vitals">
              <div class="ob-vital-row">
                <span id="ob-hud-rank">新兵</span>
                <span id="ob-hud-hp-text">98/98</span>
              </div>
              <div class="ob-bar"><div class="ob-bar-fill hp" id="ob-hud-hp-bar" style="width:100%;"></div></div>
              <div class="ob-vital-row">
                <span id="ob-hud-harmony">均衡</span>
                <span id="ob-hud-sp-text">32/80</span>
              </div>
              <div class="ob-bar"><div class="ob-bar-fill sp" id="ob-hud-sp-bar" style="width:40%;"></div></div>
            </div>
            <div class="ob-hud-right">
              <div class="ob-hud-top-row">
                <div class="ob-wave-pill" id="ob-hud-wave">波1/3 残0</div>
                <button class="ob-pause-btn" id="ob-btn-pause" aria-label="一時停止">❚❚</button>
              </div>
              <canvas class="ob-minimap" id="ob-minimap" width="164" height="112"></canvas>
            </div>
          </div>

          <div class="ob-combo-badge oboro-hidden" id="ob-combo-badge"></div>

          <!-- 撤退: 見込みが立った時だけ左端に静かに出る。押すと10秒の撤退猶予 -->
          <button class="ob-retreat-edge oboro-hidden" id="ob-retreat-edge" type="button" aria-label="撤退を選ぶ"></button>

          <div class="ob-wave-banner oboro-hidden" id="ob-wave-banner">
            <div class="ob-wave-banner-main" id="ob-wave-banner-main"></div>
            <div class="ob-wave-banner-sub" id="ob-wave-banner-sub"></div>
          </div>

          <div class="ob-chatter oboro-hidden" id="ob-chatter">
            <span class="ob-recruit-portrait ob-chatter-portrait" id="ob-chatter-recruit" aria-hidden="true" hidden></span>
            <img class="ob-chatter-portrait" id="ob-chatter-img" src="${PORTRAITS.genta}" alt="">
            <div>
              <div class="ob-chatter-speaker" id="ob-chatter-speaker"></div>
              <div class="ob-chatter-text" id="ob-chatter-text"></div>
            </div>
          </div>

          <!-- 左フローティングスティック -->
          <div class="ob-stick-zone" id="ob-stick-zone">
            <div class="ob-stick-hint" id="ob-stick-hint">移動</div>
            <div class="ob-stick-base oboro-hidden" id="ob-stick-base">
              <div class="ob-stick-knob" id="ob-stick-knob"></div>
            </div>
          </div>

          <!-- 右4ボタン固定（斬撃・破魔符・結界・回避） -->
          <div class="ob-action-pad">
            <button class="ob-act-btn ob-act-dash" id="ob-act-dash" type="button">
              <span class="ob-act-icon">💨</span>
              <span class="ob-act-label">回避</span>
            </button>
            <button class="ob-act-btn ob-act-barrier" id="ob-act-barrier" type="button">
              <span class="ob-act-icon">🔔</span>
              <span class="ob-act-label">結界</span>
            </button>
            <button class="ob-act-btn ob-act-talisman" id="ob-act-talisman" type="button">
              <span class="ob-act-icon">📜</span>
              <span class="ob-act-label">破魔符</span>
            </button>
            <button class="ob-act-btn ob-act-slash" id="ob-act-slash" type="button">
              <span class="ob-act-icon">⚔️</span>
              <span class="ob-act-label">斬撃</span>
            </button>
          </div>

          <!-- 導入会話モーダル -->
          <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-dialogue">
            <div class="ob-dialog-card">
              <div class="ob-dialogue-row">
                <img class="ob-dialogue-portrait" id="ob-dlg-img" src="${PORTRAITS.toudou}" alt="">
                <div style="flex:1;">
                  <div class="ob-dialogue-speaker" id="ob-dlg-speaker"></div>
                  <div class="ob-dialogue-text" id="ob-dlg-text"></div>
                </div>
              </div>
              <div class="ob-dialog-actions">
                <button class="ob-btn ghost" id="ob-dlg-skip">スキップ</button>
                <button class="ob-btn" id="ob-dlg-next" style="padding:9px 20px; font-size:14px;">次へ</button>
              </div>
            </div>
          </div>

          <!-- ポーズモーダル -->
          <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-pause">
            <div class="ob-dialog-card" style="max-width:300px; text-align:center;">
              <div style="font-size:22px; font-weight:900; letter-spacing:0.2em; color:#fde68a; margin-bottom:14px;">一時停止</div>
              <div style="display:flex; flex-direction:column; gap:9px;">
                <button class="ob-btn" id="ob-pause-resume">戦場へ戻る</button>
                <button class="ob-btn ghost" id="ob-pause-camp">軍議へ撤退</button>
                <button class="ob-btn ghost" id="ob-pause-hub">工房へ戻る</button>
              </div>
            </div>
          </div>

          <!-- 戦果モーダル -->
          <div class="ob-replay-controls oboro-hidden" id="ob-replay-controls" role="group" aria-label="戦闘リプレイ">
            <label>追いかける <select id="ob-replay-follow" aria-label="追いかける味方"></select></label>
            <button class="ob-btn ghost" id="ob-replay-toggle" type="button">一時停止</button>
            <button class="ob-btn ghost" id="ob-replay-close" type="button">結果へ戻る</button>
          </div>
          <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-result" role="dialog" aria-modal="true" aria-labelledby="ob-res-title">
            <div class="ob-dialog-card ob-result-card">
              <div class="ob-result-scroll" id="ob-result-scroll" tabindex="0" role="region" aria-label="戦闘結果の詳細">
              <div class="ob-result-title win" id="ob-res-title">生還</div>
              <div class="ob-promote-banner oboro-hidden" id="ob-res-promote"></div>
              <div class="ob-result-stats">
                <div class="ob-stat-cell"><div class="ob-stat-label">討伐数</div><div class="ob-stat-val" id="ob-res-kills">0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">獲得戦功</div><div class="ob-stat-val" id="ob-res-merit">+0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">最大連撃</div><div class="ob-stat-val" id="ob-res-combo">0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">鍛錬点</div><div class="ob-stat-val" id="ob-res-pts">+0</div></div>
              </div>
              <div class="ob-casualty-box oboro-hidden" id="ob-res-casualties"></div>
              <div class="ob-res-loot oboro-hidden" id="ob-res-loot"></div>
              <div id="ob-res-outro" style="font-size:12px; color:#e4d8c3; line-height:1.5; margin-bottom:10px; font-family:-apple-system,BlinkMacSystemFont,sans-serif;"></div>
              </div>
              <div class="ob-result-actions">
                <button class="ob-btn ghost oboro-hidden" id="ob-res-replay" type="button">最後の戦いを見る</button>
                <button class="ob-btn gold" id="ob-res-camp" type="button">軍議で鍛錬</button>
                <button class="ob-btn ghost" id="ob-res-retry" type="button">もう一度出陣</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 鍛冶タイミング（軍議の鍛冶のみ・音なしでも遊べる） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-forge" role="dialog" aria-modal="true" aria-labelledby="ob-forge-title">
          <div class="ob-dialog-card ob-forge-card">
            <div class="ob-forge-title" id="ob-forge-title">鍛冶</div>
            <div class="ob-forge-bar" aria-hidden="true">
              <div class="ob-forge-target ob-forge-good"></div>
              <div class="ob-forge-target ob-forge-fine"></div>
              <div class="ob-forge-target ob-forge-perfect"></div>
              <div class="ob-forge-marker" id="ob-forge-marker"></div>
            </div>
            <div class="ob-forge-hint" id="ob-forge-hint"></div>
            <div class="ob-dialog-actions">
              <button class="ob-btn ghost" id="ob-forge-cancel" type="button">閉じる</button>
              <button class="ob-btn gold" id="ob-forge-strike" type="button">打つ</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.el = {
      root: this.container.querySelector('#ob-root'),
      screens: {
        title: this.container.querySelector('#ob-screen-title'),
        camp: this.container.querySelector('#ob-screen-camp'),
        battle: this.container.querySelector('#ob-screen-battle'),
      },
      canvas: this.container.querySelector('#ob-canvas'),
      minimap: this.container.querySelector('#ob-minimap'),
      stickZone: this.container.querySelector('#ob-stick-zone'),
      stickHint: this.container.querySelector('#ob-stick-hint'),
      stickBase: this.container.querySelector('#ob-stick-base'),
      stickKnob: this.container.querySelector('#ob-stick-knob'),
      modalDialogue: this.container.querySelector('#ob-modal-dialogue'),
      modalPause: this.container.querySelector('#ob-modal-pause'),
      modalResult: this.container.querySelector('#ob-modal-result'),
      modalForge: this.container.querySelector('#ob-modal-forge'),
      btnTalisman: this.container.querySelector('#ob-act-talisman'),
      btnBarrier: this.container.querySelector('#ob-act-barrier'),
      btnDash: this.container.querySelector('#ob-act-dash'),
      btnSlash: this.container.querySelector('#ob-act-slash'),
      btnRetreat: this.container.querySelector('#ob-retreat-edge'),
    };

    this.forgeRun = null;
    this.forgeNotice = '';

    this.renderer = new BattleRenderer(this.el.canvas, this.el.minimap);

    this.addListener(this.container.querySelector('#ob-btn-title-hub'), 'click', () => { sfx.click(); this.exitToHub(); });
    this.addListener(this.container.querySelector('#ob-btn-camp-hub'), 'click', () => { sfx.click(); this.exitToHub(); });
    this.addListener(this.container.querySelector('#ob-btn-start'), 'click', () => { unlockSfx(); sfx.click(); this.showScreen('camp'); });
    this.addListener(this.container.querySelector('#ob-btn-quick-play'), 'click', () => {
      unlockSfx();
      sfx.click();
      this.startStage(STAGES[0].id);
    });

    this.addListener(this.container.querySelector('#ob-btn-pause'), 'click', () => this.onTogglePause());
    this.addListener(this.container.querySelector('#ob-pause-resume'), 'click', () => this.onTogglePause());
    this.addListener(this.container.querySelector('#ob-pause-camp'), 'click', () => { sfx.click(); this.leaveBattleToCamp(); });
    this.addListener(this.container.querySelector('#ob-pause-hub'), 'click', () => { sfx.click(); this.exitToHub(); });

    this.addListener(this.container.querySelector('#ob-dlg-next'), 'click', () => this.advanceDialogue());
    this.addListener(this.container.querySelector('#ob-dlg-skip'), 'click', () => this.finishDialogue());

    this.addListener(this.container.querySelector('#ob-res-replay'), 'click', () => this.openReplay());
    this.addListener(this.container.querySelector('#ob-replay-close'), 'click', () => this.closeReplay());
    this.addListener(this.container.querySelector('#ob-replay-toggle'), 'click', () => this.toggleReplay());
    this.addListener(this.container.querySelector('#ob-replay-follow'), 'change', () => this.drawReplay());
    this.addListener(this.container.querySelector('#ob-res-camp'), 'click', () => { sfx.click(); this.leaveBattleToCamp(); });
    this.addListener(this.container.querySelector('#ob-res-retry'), 'click', () => {
      sfx.click();
      if (this.world) this.startStage(this.world.stage.id);
    });
    this.addListener(this.container.querySelector('#ob-forge-strike'), 'pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.strikeForge();
    });
    this.addListener(this.container.querySelector('#ob-forge-strike'), 'click', (e) => {
      if (e.detail === 0) this.strikeForge(); // Keyboard / assistive technology.
    });
    this.addListener(this.container.querySelector('#ob-forge-cancel'), 'click', () => {
      sfx.click();
      this.cancelForgeRun();
    });

    this.bindActionBtn(this.el.btnSlash, () => this.world?.triggerSlash());
    this.bindActionBtn(this.el.btnTalisman, () => this.world?.triggerTalisman());
    this.bindActionBtn(this.el.btnBarrier, () => this.world?.triggerBarrier());
    this.bindActionBtn(this.el.btnDash, () => this.world?.triggerDash());
    this.addListener(this.el.btnRetreat, 'click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onRetreatClick();
    });

    // Floating virtual stick (isolated pointerId)
    this.addListener(this.el.stickZone, 'pointerdown', (e) => {
      if (this.stickPointerId !== null) return;
      unlockSfx();
      e.preventDefault();
      this.stickPointerId = e.pointerId;
      this.el.stickZone.setPointerCapture?.(e.pointerId);
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.el.stickBase.style.left = `${e.clientX}px`;
      this.el.stickBase.style.top = `${e.clientY}px`;
      this.el.stickKnob.style.transform = 'translate(0px, 0px)';
      this.el.stickBase.classList.remove('oboro-hidden');
      this.el.stickHint.classList.add('oboro-hidden');
    });

    this.addListener(this.el.stickZone, 'pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId || !this.world) return;
      e.preventDefault();
      const dx = e.clientX - this.stickOrigin.x;
      const dy = e.clientY - this.stickOrigin.y;
      const maxR = 46;
      const d = Math.hypot(dx, dy);
      const scale = d > maxR ? maxR / d : 1;
      const kx = dx * scale;
      const ky = dy * scale;
      this.el.stickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
      this.world.input.mx = kx / maxR;
      this.world.input.my = ky / maxR;
    });

    const releaseStick = (e) => {
      if (e && e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.el.stickBase.classList.add('oboro-hidden');
      this.el.stickHint.classList.remove('oboro-hidden');
      if (this.world) {
        this.world.input.mx = 0;
        this.world.input.my = 0;
      }
    };
    this.addListener(this.el.stickZone, 'pointerup', releaseStick);
    this.addListener(this.el.stickZone, 'pointercancel', releaseStick);
  }

  bindActionBtn(btn, handler) {
    this.addListener(btn, 'pointerdown', (e) => {
      unlockSfx();
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add('pressed');
      handler();
    });
    const up = () => btn.classList.remove('pressed');
    this.addListener(btn, 'pointerup', up);
    this.addListener(btn, 'pointercancel', up);
    this.addListener(btn, 'pointerleave', up);
  }

  bindGlobalEvents() {
    this.addListener(window, 'resize', () => { this.resizeCanvas(); if (this.replaySession) this.drawReplay(); });
    this.addListener(window, 'blur', () => this.resetAllInputs());
    this.addListener(document, 'visibilitychange', () => {
      const hidden = document.hidden;
      if (hidden) this.resetAllInputs();
      // Hidden time does not count: freeze the active battle clock while the tab is away.
      if (this.world) this.world.visible = !hidden;
    });
    this.addListener(window, 'keydown', (e) => {
      if (!this.world || this.el.screens.battle.classList.contains('oboro-hidden')) return;
      const code = e.code;
      if (this.replaySession) {
        if (code === 'Escape') { e.preventDefault(); this.closeReplay(); }
        return;
      }
      if (!this.el.modalResult.classList.contains('oboro-hidden')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      this.keys.add(code);
      if (this.world.state === 'intro' && (code === 'Space' || code === 'Enter')) {
        this.advanceDialogue();
        return;
      }
      if (code === 'Escape') {
        this.onTogglePause();
        return;
      }
      if (this.world.state !== 'playing') return;
      if (code === 'KeyJ' || code === 'Space') this.world.triggerSlash();
      else if (code === 'KeyK') this.world.triggerTalisman();
      else if (code === 'KeyL') this.world.triggerBarrier();
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.world.triggerDash();
    });
    this.addListener(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  resetAllInputs() {
    this.keys.clear();
    this.stickPointerId = null;
    this.el?.stickBase?.classList.add('oboro-hidden');
    this.el?.stickHint?.classList.remove('oboro-hidden');
    if (this.world) {
      this.world.input.mx = 0;
      this.world.input.my = 0;
    }
  }

  resizeCanvas() {
    if (!this.renderer || !this.container) return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.renderer.resize(rect.width, rect.height);
    }
  }

  showScreen(name) {
    Object.entries(this.el.screens).forEach(([k, el]) => {
      el.classList.toggle('oboro-hidden', k !== name);
    });
    if (name === 'camp') {
      this.renderCamp();
    } else if (name === 'battle') {
      this.resizeCanvas();
    }
  }

  renderCamp() {
    const stats = computePlayerStats(this.save);
    const nextRank = nextRankForProgress(this.save.battlesSurvived, this.save.merit);
    this.container.querySelector('#ob-rank-seal').textContent = stats.rank.title.slice(0, 1);
    this.container.querySelector('#ob-rank-title').textContent = stats.rank.title;
    this.container.querySelector('#ob-rank-meta').textContent = nextRank
      ? `生存 ${this.save.battlesSurvived}戦 ・ 次 ${nextRank.title}(要${nextRank.reqBattles}戦/${nextRank.reqMerit})`
      : `生存 ${this.save.battlesSurvived}戦 ・ 戦功 ${this.save.merit}（最高位）`;
    this.container.querySelector('#ob-points-pill').textContent = `鍛錬点 ${this.save.points}`;
    this.container.querySelector('#ob-materials-pill').textContent = `鍛冶くず ${normalizeMaterials(this.save.materials).forgeScrap}`;
    this.container.querySelector('#ob-bu-lv').textContent = stats.buLevel;
    this.container.querySelector('#ob-hou-lv').textContent = stats.houLevel;
    this.container.querySelector('#ob-stats-brief').textContent = `HP ${stats.maxHp} / 斬 ${stats.slashDmg} / 符 ${stats.talismanDmg}×${stats.talismanCount}` + (stats.guard > 0 ? ' / 防 '+(stats.guard*100).toFixed(1)+'%' : '');

    const hTag = this.container.querySelector('#ob-harmony-tag');
    hTag.textContent = stats.harmony.label;
    hTag.className = `ob-harmony-tag ${stats.harmony.mode}`;
    const total = stats.buLevel + stats.houLevel;
    const needlePos = total > 0 ? 10 + (stats.houLevel / total) * 80 : 50;
    this.container.querySelector('#ob-balance-needle').style.left = `${needlePos}%`;

    const buildSkills = (defs, hostId) => {
      const host = this.container.querySelector(hostId);
      host.innerHTML = '';
      for (const s of defs) {
        const lv = this.save.skills[s.id] || 0;
        const cost = skillUpgradeCost(lv);
        const can = canUpgradeSkill(this.save, s.id);
        const btn = document.createElement('button');
        btn.className = 'ob-skill-btn';
        btn.disabled = !can;
        btn.innerHTML = `
          <div>
            <div class="ob-skill-name">${s.icon} ${s.name}</div>
            <div class="ob-skill-sub">${s.stat}</div>
          </div>
          <div class="ob-skill-lv">${lv >= MAX_SKILL_LEVEL ? '極' : `Lv${lv} (${cost})`}</div>
        `;
        btn.addEventListener('click', () => {
          const res = upgradeSkill(this.save, s.id);
          if (res.upgraded) {
            this.save = res.save;
            this.persistSave();
            sfx.click();
            this.renderCamp();
          }
        });
        host.appendChild(btn);
      }
    };
    buildSkills(BU_SKILLS, '#ob-bu-skills');
    buildSkills(HOU_SKILLS, '#ob-hou-skills');

    // 同僚名簿（生き残りのみ表示・戦死累計）
    this.container.querySelector('#ob-fallen-count').textContent = `累計戦死 ${this.save.fallenCount || 0}名`;
    const rHost = this.container.querySelector('#ob-roster-grid');
    rHost.innerHTML = '';
    for (const p of this.save.roster || []) {
      const sk = allySkillProfile({ isPeer: true, survived: p.survived, weapon: p.weapon });
      const healLv = masteryLevel(p.mastery?.heal);
      const trapLv = masteryLevel(p.mastery?.trap);
      const masteryTags = `${healLv ? `<span class="ob-peer-mastery">癒${healLv}</span>` : ''}${trapLv ? `<span class="ob-peer-mastery">罠${trapLv}</span>` : ''}`;
      const card = document.createElement('div');
      card.className = `ob-peer-chip ${p.survived >= 3 ? 'veteran' : ''}`;
      card.innerHTML = `
        <div class="ob-peer-name">${weaponIcon(p.weapon)} ${p.epithet ? `<span class="ob-epithet">${p.epithet}</span>` : ''}${p.name}${sk?.shortTag ? `<span class="ob-peer-skill">${sk.shortTag}</span>` : ''}${masteryTags}</div>
        <div class="ob-peer-meta">生${p.survived}戦 ・ 討${p.kills}</div>
      `;
      const portrait = recruitPortrait(p);
      if (portrait) {
        const face = document.createElement('span');
        face.className = 'ob-recruit-portrait ob-peer-portrait';
        face.setAttribute('aria-hidden', 'true');
        setRecruitPortrait(face, portrait);
        card.prepend(face);
        card.classList.add('ob-with-portrait');
      }
      const gearSummary = peerGearSummary(p);
      if (gearSummary) {
        const note = document.createElement('div');
        note.className = 'ob-peer-gear-summary';
        note.textContent = gearSummary;
        card.appendChild(note);
      }
      rHost.appendChild(card);
    }

    // Stages
    this.container.querySelector('#ob-clear-count').textContent = `${this.save.clearedStages.length} / ${STAGES.length} 制覇`;
    const list = this.container.querySelector('#ob-stage-list');
    list.innerHTML = '';
    for (const st of STAGES) {
      const unlocked = isStageUnlocked(this.save, st.id);
      const cleared = this.save.clearedStages.includes(st.id);
      const btn = document.createElement('button');
      btn.className = `ob-stage-card ${cleared ? 'cleared' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <div>
          <div class="ob-stage-code">${st.code}${cleared ? ' ・生還済' : ''}</div>
          <div class="ob-stage-name">${st.title}</div>
          <div class="ob-stage-sub">${st.subtitle}</div>
        </div>
        <span class="ob-stage-badge ${st.id === 1 ? 'human' : ''}">${unlocked ? st.yokaiTag : '未開放'}</span>
      `;
      btn.addEventListener('click', () => {
        if (!unlocked) return;
        unlockSfx();
        sfx.click();
        this.startStage(st.id);
      });
      list.appendChild(btn);
    }

    this.renderForge();
  }

  renderForge() {
    const msgEl = this.container.querySelector('#ob-forge-msg');
    if (!msgEl) return;
    const heroClass = heroClassOf(this.save);
    msgEl.textContent = this.forgeNotice || `主人公 ${heroClassLabel(heroClass)}（鍛冶屋の息子）`;

    const equippedHost = this.container.querySelector('#ob-gear-equipped');
    equippedHost.innerHTML = '';
    const rows = [];
    const pushEquipped = (wearer, equipment, roleTag, peer = false) => {
      for (const slot of GEAR_SLOTS) {
        const inst = equipment?.[slot.id];
        if (!inst) continue;
        const def = GEAR_ITEMS[inst.itemId];
        if (!def) continue;
        rows.push({ slot: slot.label, wearer, roleTag, inst, def, peer });
      }
    };
    pushEquipped('主人公', this.save.equipment, heroClassLabel(heroClass));
    for (const peer of this.save.roster || []) {
      pushEquipped(peer.name, peer.equipment, heroClassLabel(peerClassOf(peer)), true);
    }
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ob-gear-empty';
      empty.textContent = '装備なし（鍛冶で打った品を主人公か同僚に）';
      equippedHost.appendChild(empty);
    } else {
      for (const row of rows) {
        const el = document.createElement('div');
        el.className = 'ob-gear-row';
        el.textContent = `${row.slot} ${row.wearer}[${row.roleTag}] ${row.def.name}・${QUALITY_LABELS[row.inst.quality] || '粗品'} / ${gearEffectText(row.inst.itemId, row.inst.quality, row.peer ? 'peer' : 'hero')}`;
        equippedHost.appendChild(el);
      }
    }

    const recipeHost = this.container.querySelector('#ob-forge-recipes');
    recipeHost.innerHTML = '';
    for (const slot of GEAR_SLOTS) {
      for (const itemId of GEAR_RECIPE_IDS) {
        const def = GEAR_ITEMS[itemId];
        if (def.slot !== slot.id) continue;
        const affordable = canAffordForge(this.save, itemId);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ob-forge-recipe';
        btn.dataset.recipe = itemId;
        btn.disabled = !affordable || !!this.forgeRun;
        btn.innerHTML = `
          <span class="ob-forge-recipe-slot">${slot.label}</span>
          <span class="ob-forge-recipe-main">
            <b>${def.name}</b>
            <small>${gearEffectText(itemId, 1)} / ${gearRestrictionText(itemId)}</small>
          </span>
          <span class="ob-forge-recipe-cost">くず${forgeCost(itemId)}${affordable ? '' : '・不足'}</span>
        `;
        btn.addEventListener('click', () => this.openForgeMinigame(itemId));
        recipeHost.appendChild(btn);
      }
    }

    const bagHost = this.container.querySelector('#ob-gear-bag');
    bagHost.innerHTML = '';
    const bag = Array.isArray(this.save.gearBag) ? this.save.gearBag : [];
    if (bag.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ob-gear-empty';
      empty.textContent = '鍛冶品なし';
      bagHost.appendChild(empty);
      return;
    }
    bag.forEach((inst, bagIndex) => {
      const def = GEAR_ITEMS[inst.itemId];
      if (!def) return;
      const row = document.createElement('div');
      row.className = 'ob-gear-bag-row';
      const head = document.createElement('div');
      head.className = 'ob-gear-bag-head';
      const itemTitle = gearSlotLabel(def.slot)+' '+def.name+'・'+(QUALITY_LABELS[inst.quality] || '粗品');
      const showItem = (asPeer) => {
        const who = asPeer ? '同僚' : '主人公';
        const effect = gearEffectText(inst.itemId, inst.quality, asPeer ? 'peer' : 'hero');
        head.textContent = itemTitle+' / '+who+': '+effect;
      };
      showItem(false);
      row.appendChild(head);

      const actions = document.createElement('div');
      actions.className = 'ob-gear-bag-actions';

      const heroBtn = document.createElement('button');
      heroBtn.type = 'button';
      heroBtn.className = 'ob-btn ghost ob-gear-assign';
      const heroOk = canEquipGear(inst.itemId, { classId: heroClass });
      heroBtn.disabled = !heroOk || !!this.forgeRun;
      heroBtn.textContent = `主人公に装備${heroOk ? '' : `（${gearRestrictionText(inst.itemId)}）`}`;
      heroBtn.addEventListener('click', () => this.assignForgedGear(bagIndex, { type: 'hero' }, inst));
      actions.appendChild(heroBtn);

      const select = document.createElement('select');
      select.className = 'ob-gear-peer-select';
      select.setAttribute('aria-label', `${def.name}を贈る同僚`);
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '同僚を選ぶ';
      select.appendChild(placeholder);
      for (const peer of this.save.roster || []) {
        const opt = document.createElement('option');
        opt.value = peer.id;
        const ok = canEquipGear(inst.itemId, peer);
        opt.disabled = !ok;
        opt.textContent = `${peer.name}（${heroClassLabel(peerClassOf(peer))}${ok ? '' : `・${gearRestrictionText(inst.itemId)}`}）`;
        select.appendChild(opt);
      }
      actions.appendChild(select);

      const giftBtn = document.createElement('button');
      giftBtn.type = 'button';
      giftBtn.className = 'ob-btn ghost ob-gear-assign';
      giftBtn.disabled = true;
      giftBtn.textContent = '贈る';
      select.addEventListener('change', () => {
        const peer = (this.save.roster || []).find(p => p.id === select.value);
        showItem(!!peer);
        giftBtn.disabled = !peer || !canEquipGear(inst.itemId, peer) || !!this.forgeRun;
      });
      giftBtn.addEventListener('click', () => {
        if (!select.value) return;
        this.assignForgedGear(bagIndex, { type: 'peer', peerId: select.value }, inst);
      });
      actions.appendChild(giftBtn);
      row.appendChild(actions);
      bagHost.appendChild(row);
    });
  }

  tryCommitCamp(nextSave, successMessage) {
    const tx = commitCampTransaction(this.save, nextSave, (save) => storage.set(SAVE_KEY, save));
    if (!tx.ok) {
      this.forgeNotice = tx.reason === 'write_failed'
        ? '保存に失敗しました（素材・装備は変わっていません）'
        : '変更できませんでした';
      this.renderCamp();
      return false;
    }
    this.save = tx.save;
    this.forgeNotice = successMessage;
    if (this.world) this.world.save = this.save;
    this.renderCamp();
    return true;
  }

  assignForgedGear(bagIndex, target, expected = this.save.gearBag?.[bagIndex]) {
    if (this.forgeRun || expected !== this.save.gearBag?.[bagIndex]) return false;
    const res = assignGear(this.save, { bagIndex, target });
    if (!res.ok) {
      sfx.click();
      this.forgeNotice = res.reason === 'incompatible'
        ? `この職には装備できません（${gearRestrictionText(this.save.gearBag?.[bagIndex]?.itemId)}）`
        : '装備できませんでした';
      this.renderCamp();
      return false;
    }
    const def = GEAR_ITEMS[res.item.itemId];
    const wearer = target.type === 'hero'
      ? `主人公[${heroClassLabel(heroClassOf(this.save))}]`
      : `${this.save.roster.find(p => p.id === target.peerId)?.name || '同僚'}`;
    sfx.click();
    return this.tryCommitCamp(res.save, `${wearer}に ${def.name}・${QUALITY_LABELS[res.item.quality] || '粗品'} を装備`);
  }

  openForgeMinigame(itemId) {
    if (this.forgeRun) return;
    const def = GEAR_ITEMS[itemId];
    if (!def) return;
    if (!canAffordForge(this.save, itemId)) {
      this.forgeNotice = `鍛冶くずが足りません（要${def.cost}）`;
      this.renderForge();
      return;
    }
    unlockSfx();
    sfx.click();
    this.forgeRun = {
      itemId,
      startedAt: performance.now(),
      resolved: false,
      rafId: 0,
    };
    this.container.querySelector('#ob-forge-title').textContent = `${def.name}（${gearSlotLabel(def.slot)}）を打つ`;
    this.container.querySelector('#ob-forge-hint').textContent = '光る中央で打つ。近いほど上質。';
    this.container.querySelector('#ob-forge-marker').style.left = '0%';
    this.el.modalForge.classList.remove('oboro-hidden');
    this.container.querySelector('#ob-forge-strike').focus({preventScroll:true});
    this.renderForge();
    const tick = (now) => {
      const run = this.forgeRun;
      if (!run || run.resolved) return;
      const elapsed = Math.max(0, now - run.startedAt);
      if (elapsed >= FORGE_SWEEP_MS) {
        this.finishForgeRun(0, true);
        return;
      }
      const pos = (elapsed % FORGE_SWEEP_MS) / FORGE_SWEEP_MS;
      this.container.querySelector('#ob-forge-marker').style.left = `${pos * 100}%`;
      run.rafId = requestAnimationFrame(tick);
    };
    this.forgeRun.rafId = requestAnimationFrame(tick);
  }

  strikeForge() {
    const run = this.forgeRun;
    if (!run || run.resolved) return;
    const elapsed = Math.max(0, performance.now() - run.startedAt);
    this.finishForgeRun(forgeTimingGrade(elapsed), elapsed >= FORGE_SWEEP_MS);
  }

  finishForgeRun(grade, timedOut) {
    const run = this.forgeRun;
    if (!run || run.resolved) return;
    run.resolved = true;
    if (run.rafId) cancelAnimationFrame(run.rafId);
    this.forgeRun = null;
    this.el.modalForge.classList.add('oboro-hidden');
    const def = GEAR_ITEMS[run.itemId];
    const next = forgeGear(this.save, run.itemId, grade);
    if (!next.ok) {
      this.forgeNotice = next.reason === 'materials' ? '鍛冶くずが足りません' : '鍛冶できませんでした';
      this.renderCamp();
      return;
    }
    const tx = commitCampTransaction(this.save, next.save, (save) => storage.set(SAVE_KEY, save));
    if (!tx.ok) {
      sfx.click();
      this.forgeNotice = '保存に失敗しました（素材は減っていません）';
      this.renderCamp();
      return;
    }
    this.save = tx.save;
    if (this.world) this.world.save = this.save;
    sfx.hammer(grade);
    this.forgeNotice = `${def.name}・${QUALITY_LABELS[next.item.quality]} 完成${timedOut ? '（空振り）' : ''}`;
    this.renderCamp();
  }

  cancelForgeRun() {
    const run = this.forgeRun;
    if (!run) return;
    run.resolved = true;
    if (run.rafId) cancelAnimationFrame(run.rafId);
    this.forgeRun = null;
    this.el.modalForge.classList.add('oboro-hidden');
    this.forgeNotice = '鍛冶をやめました（素材は減っていません）';
    this.renderForge();
  }

  startStage(stageId) {
    const stage = STAGES.find(s => s.id === stageId) || STAGES[0];
    this.resetAllInputs();
    this.el.modalPause.classList.add('oboro-hidden');
    this.el.modalResult.classList.add('oboro-hidden');
    this.el.modalDialogue.classList.add('oboro-hidden');

    this.replaySession = null;
    this.replayBuffer = new BattleReplay();
    this.container.querySelector('#ob-res-replay').classList.add('oboro-hidden');
    this.world = new BattleWorld(stage, this.save, {
      onFinish: (result) => this.onBattleFinish(result),
    });
    this.world.visible = !document.hidden;
    this._retreatShown = null;
    this.updateRetreatControl();
    this.renderer.bakedStageId = null;
    this.showScreen('battle');
    this.updateHUD(true);

    this.activeDialogLines = stage.introLines || [];
    this.activeDialogIdx = 0;
    if (this.activeDialogLines.length) {
      this.el.modalDialogue.classList.remove('oboro-hidden');
      this.renderDialogueLine();
    } else {
      this.world.startPlaying();
    }

    this.startLoop();
  }

  renderDialogueLine() {
    const line = this.activeDialogLines[this.activeDialogIdx];
    if (!line) return this.finishDialogue();
    this.container.querySelector('#ob-dlg-img').src = portraitUrlFor(line.speaker);
    this.container.querySelector('#ob-dlg-speaker').textContent = line.speaker;
    this.container.querySelector('#ob-dlg-text').textContent = line.text;
    const isLast = this.activeDialogIdx >= this.activeDialogLines.length - 1;
    this.container.querySelector('#ob-dlg-next').textContent = isLast ? '出陣！' : '次へ';
  }

  advanceDialogue() {
    sfx.click();
    this.activeDialogIdx++;
    if (this.activeDialogIdx >= this.activeDialogLines.length) {
      this.finishDialogue();
    } else {
      this.renderDialogueLine();
    }
  }

  finishDialogue() {
    this.el.modalDialogue.classList.add('oboro-hidden');
    this.world?.startPlaying();
  }

  onTogglePause() {
    if (!this.world || this.world.state === 'intro' || this.world.state === 'victory' || this.world.state === 'defeat' || this.world.state === 'retreat') return;
    const st = this.world.togglePause();
    this.el.modalPause.classList.toggle('oboro-hidden', st !== 'paused');
    sfx.click();
    this.updateRetreatControl();
  }

  onRetreatClick() {
    const w = this.world;
    if (!w || w.state !== 'playing' || w.retreatTimer !== null) return;
    if (!w.requestRetreat()) return;
    sfx.click();
    this.updateRetreatControl();
  }

  updateRetreatControl() {
    const btn = this.el.btnRetreat;
    const w = this.world;
    if (!btn) return;
    // Shown only while a battle is live: offered when loss looks likely, then as the 10s countdown.
    const live = !!w && (w.state === 'playing' || w.state === 'paused');
    const offered = live && w.retreatAvailable;
    const counting = offered && w.retreatTimer !== null;
    btn.classList.toggle('oboro-hidden', !offered);
    if (!offered) return;
    btn.classList.toggle('counting', counting);
    btn.disabled = counting;
    if (counting) {
      const sec = Math.max(0, w.retreatTimer);
      const text = sec.toFixed(1);
      if (this._retreatShown !== text) {
        this._retreatShown = text;
        btn.innerHTML = `<span>撤退</span><b>${text}</b>`;
        btn.setAttribute('aria-label', `撤退まで残り${text}秒`);
      }
    } else if (this._retreatShown !== 'offer') {
      this._retreatShown = 'offer';
      btn.textContent = '撤退';
      btn.setAttribute('aria-label', '撤退を選ぶ');
    }
  }

  onBattleFinish(result) {
    this.save = result.nextSave;
    this.persistSave();
    this.resetAllInputs();

    const titleEl = this.container.querySelector('#ob-res-title');
    const retreat = result.outcome === 'retreat' || !!result.retreated;
    titleEl.textContent = result.won ? '生還' : retreat ? '撤退' : '討死・撤退';
    titleEl.className = `ob-result-title ${result.won ? 'win' : retreat ? 'retreat' : 'lose'}`;
    this.updateRetreatControl();

    const promEl = this.container.querySelector('#ob-res-promote');
    if (result.promoted) {
      promEl.textContent = `昇進！ ${result.prevRank.title} → ${result.nextRank.title}`;
      promEl.classList.remove('oboro-hidden');
    } else {
      promEl.classList.add('oboro-hidden');
    }

    this.container.querySelector('#ob-res-kills').textContent = `${result.kills}`;
    this.container.querySelector('#ob-res-merit').textContent = `+${result.earnedMerit}`;
    this.container.querySelector('#ob-res-combo').textContent = `${result.maxCombo}`;
    this.container.querySelector('#ob-res-pts').textContent = `+${result.earnedPoints}`;

    const casEl = this.container.querySelector('#ob-res-casualties');
    const dead = result.deadPeers || [];
    const survCount = (result.survivedPeers || []).length;
    if (dead.length > 0 || survCount > 0) {
      const deadText = dead.length
        ? `<div style="color:#fda4af; font-weight:800;">${retreat ? '置き去り' : '討死'}: ${dead.map(d => `${d.epithet || ''}${d.name}`).join('・')}</div>`
        : `<div style="color:#86efac;">同僚の戦死者なし</div>`;
      casEl.innerHTML = `${deadText}<div style="color:#d6cbb8; font-size:11px; margin-top:2px;">${retreat ? '同行' : '生還・成長'}: ${survCount}名（補充 ${dead.length}名）</div>`;
      casEl.classList.remove('oboro-hidden');
    } else {
      casEl.classList.add('oboro-hidden');
    }

    const lootEl = this.container.querySelector('#ob-res-loot');
    const picked = normalizeMaterials(result.lootPicked);
    const pickedTotal = Object.values(picked).reduce((a, b) => a + b, 0);
    if (pickedTotal > 0) {
      const held = normalizeMaterials(result.nextSave?.materials);
      const parts = Object.entries(picked).filter(([, n]) => n > 0)
        .map(([id, n]) => `${MATERIAL_LABELS[id] || id} +${n}（所持 ${held[id] ?? 0}）`);
      lootEl.textContent = `回収: ${parts.join(' / ')}`;
      lootEl.classList.remove('oboro-hidden');
    } else {
      lootEl.classList.add('oboro-hidden');
    }

    const outroHost = this.container.querySelector('#ob-res-outro');
    outroHost.innerHTML = (result.outroLines || [])
      .map(l => `<div><strong style="color:#fde68a;">${l.speaker}:</strong> ${l.text}</div>`)
      .join('');

    this.el.modalResult.classList.remove('oboro-hidden');
    const resultScroll = this.container.querySelector('#ob-result-scroll');
    resultScroll.scrollTop = 0;
    resultScroll.focus({preventScroll:true});
    this.container.querySelector('#ob-res-replay').classList.toggle('oboro-hidden', this.replayBuffer.total < 2);
  }

  openReplay() {
    const frames = this.replayBuffer?.frames() || [];
    if (frames.length < 2 || this.replaySession) return;
    this.stopLoop();
    const select = this.container.querySelector('#ob-replay-follow');
    const allies = replayAllies(frames);
    select.replaceChildren(new Option('戦闘時の視点', ''), ...[...allies].map(([id,name]) => new Option(name,id)));
    const favorite = this.replayFavorite;
    select.value = allies.has(favorite) ? favorite : (allies.keys().next().value || '');
    this.replaySession = { frames, elapsed: 0, duration: frames.at(-1).at - frames[0].at, playing: true };
    this.el.modalResult.classList.add('oboro-hidden');
    this.el.screens.battle.classList.add('ob-replaying');
    this.container.querySelector('#ob-replay-controls').classList.remove('oboro-hidden');
    this.container.querySelector('#ob-replay-close').focus({preventScroll:true});
    this.drawReplay();
    this.scheduleReplay();
  }

  drawReplay() {
    const session = this.replaySession;
    if (!session) return;
    const target = this.container.querySelector('#ob-replay-follow').value;
    this.replayFavorite = target;
    this.renderer.render(replaySceneAt(session.frames, session.elapsed, target));
  }

  scheduleReplay() {
    const session = this.replaySession;
    if (!session) return;
    const button = this.container.querySelector('#ob-replay-toggle');
    button.textContent = session.playing ? '一時停止' : session.elapsed >= session.duration ? '最初から' : '再生';
    if (!session.playing) return;
    let last = performance.now();
    const tick = (now) => {
      if (this.replaySession !== session || !session.playing) return;
      session.elapsed = Math.min(session.duration, session.elapsed + Math.min(.05,(now-last)/1000));
      last = now;
      this.drawReplay();
      if (session.elapsed >= session.duration) {
        session.playing = false;
        this.rafId = 0;
        button.textContent = '最初から';
      } else this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  toggleReplay() {
    const session = this.replaySession;
    if (!session) return;
    this.stopLoop();
    if (session.elapsed >= session.duration) session.elapsed = 0;
    session.playing = !session.playing;
    this.scheduleReplay();
  }

  closeReplay() {
    if (!this.replaySession) return;
    this.stopLoop();
    this.replaySession = null;
    this.el.screens.battle.classList.remove('ob-replaying');
    this.container.querySelector('#ob-replay-controls').classList.add('oboro-hidden');
    this.el.modalResult.classList.remove('oboro-hidden');
    if (this.world) this.renderer.render(this.world);
    this.container.querySelector('#ob-res-replay').focus({preventScroll:true});
  }

  leaveBattleToCamp() {
    this.stopLoop();
    this.world = null;
    this.replayBuffer = null;
    this.replaySession = null;
    this.el.modalPause.classList.add('oboro-hidden');
    this.el.modalResult.classList.add('oboro-hidden');
    this.showScreen('camp');
  }

  startLoop() {
    this.stopLoop();
    this.lastFrameTime = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      if (this.world && !document.hidden) {
        if (this.stickPointerId === null) {
          let kx = 0;
          let ky = 0;
          if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
          if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
          if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
          if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
          this.world.input.mx = kx;
          this.world.input.my = ky;
        }
        const wasPlaying = this.world.state === 'playing';
        this.world.update(dt);
        if (wasPlaying) this.replayBuffer.record(this.world, dt, this.world.state !== 'playing');
        this.renderer.render(this.world);
        this.hudTick += dt;
        if (this.hudTick >= 0.08) {
          this.hudTick = 0;
          this.updateHUD(false);
        }
      }
      if (this.world && (this.world.state === 'victory' || this.world.state === 'defeat' || this.world.state === 'retreat')) this.rafId = 0;
      else this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  updateHUD(force) {
    const w = this.world;
    if (!w) return;
    const p = w.player;
    const st = w.stats;
    if (force) {
      this.container.querySelector('#ob-hud-rank').textContent = st.rank.title;
      this.container.querySelector('#ob-hud-harmony').textContent = st.harmony.label;
    }
    this.container.querySelector('#ob-hud-hp-text').textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    this.container.querySelector('#ob-hud-hp-bar').style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    this.container.querySelector('#ob-hud-sp-text').textContent = `${Math.floor(p.spirit)}/${p.maxSpirit}`;
    this.container.querySelector('#ob-hud-sp-bar').style.width = `${Math.max(0, (p.spirit / p.maxSpirit) * 100)}%`;
    this.container.querySelector('#ob-hud-wave').textContent = `波${w.waveIndex + 1}/${w.stage.waves.length} 残${w.getRemainingEnemies()}`;

    const comboEl = this.container.querySelector('#ob-combo-badge');
    if (w.combo >= 3) {
      comboEl.textContent = `${w.combo} 連撃`;
      comboEl.classList.remove('oboro-hidden');
    } else {
      comboEl.classList.add('oboro-hidden');
    }

    const bannerEl = this.container.querySelector('#ob-wave-banner');
    if (w.waveBanner) {
      this.container.querySelector('#ob-wave-banner-main').textContent = w.waveBanner.text;
      this.container.querySelector('#ob-wave-banner-sub').textContent = w.waveBanner.sub || '';
      bannerEl.classList.remove('oboro-hidden');
    } else {
      bannerEl.classList.add('oboro-hidden');
    }

    const chatEl = this.container.querySelector('#ob-chatter');
    if (w.chatter && w.state === 'playing') {
      if (this.lastChatterEntry !== w.chatter) {
        this.lastChatterEntry = w.chatter;
        const namedImg = this.container.querySelector('#ob-chatter-img');
        const portrait = w.chatter.recruitPortrait;
        namedImg.hidden = !!portrait;
        if (!portrait) namedImg.src = PORTRAITS[w.chatter.portraitId] || portraitUrlFor(w.chatter.speaker);
        setRecruitPortrait(this.container.querySelector('#ob-chatter-recruit'), portrait);
      }
      this.container.querySelector('#ob-chatter-speaker').textContent = w.chatter.speaker;
      this.container.querySelector('#ob-chatter-text').textContent = w.chatter.text;
      chatEl.classList.remove('oboro-hidden');
    } else {
      chatEl.classList.add('oboro-hidden');
    }

    this.el.btnTalisman.classList.toggle('dimmed', p.spirit < st.talismanCost);
    this.el.btnBarrier.classList.toggle('dimmed', p.spirit < st.barrierCost || p.barrierCooldown > 0);
    this.el.btnDash.classList.toggle('dimmed', p.dashCooldown > 0);
    this.updateRetreatControl();
  }

  exitToHub() {
    this.dispose();
    this.onBackToHub?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.forgeRun?.rafId) cancelAnimationFrame(this.forgeRun.rafId);
    this.forgeRun = null;
    this.stopLoop();
    this.resetAllInputs();
    for (const off of this.listeners) off();
    this.listeners = [];
  }
}
