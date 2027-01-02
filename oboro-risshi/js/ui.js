import { showStorySpeaker, storyPortraitUrl } from './story-portrait.js?v=1';
import { isNightParade } from './yokai-night.js?v=1';
import { canUseSacredArrow } from './damage-affinity.js?v=1';
import { showGatePuzzle } from './gate-puzzle-view.js?v=1';
import { OBORO_BUILD_VERSION } from './build-version.js?v=89';
import { chooseSpecialization, specializationOptions } from './specialization.js?v=66';
import { chooseSecretArt, secretArtOption } from './secret-arts.js?v=66';
import { openBranchRoom } from './branch-room.js?v=89';
import { dressFormation } from './branch-pose.js?v=72';
import { BattleReplay, replayAllies, replaySceneAt } from './battle-replay.js?v=89';
import { portraitEarring, paintedFaceAge, PORTRAIT_EYES, recruitPortrait, recruitPortraitAsset } from './recruit-portrait.js?v=20';
/**
 * 朧京立志伝 — 画面UI・マルチタッチ操作・軍議・同僚名簿管理（v0.2.0）
 * 戦闘ボタンは4つ（通常攻撃・職の技・結界・回避）固定・号令なし
 */
import { storage } from '../../common/js/storage.js';
import { STAGES, BU_SKILLS, HOU_SKILLS, MAX_SKILL_LEVEL, ROSTER_SIZE } from './data.js?v=89';
import {
  createInitialSave,
  SOLDIER_WEAPONS,
  normalizeSoldierWeapon,
  chooseSoldierWeapon,
  normalizeSave,
  computePlayerStats,
  autoGuardDamageMult,
  skillUpgradeCost,
  canUpgradeSkill,
  upgradeSkill,
  nextRankForProgress,
  isStageUnlocked,
  buildStageForTime,
  allySkillProfile,
  normalizeMaterials,
  MATERIAL_LABELS,
  peerDetailInfo,
  peerSoldierSpecialty,
  selectRecruitCandidate, recruitFaceAlreadyOwned,
  drawRecruitCandidates, assignReserveToField, RESERVE_LIMIT, RESERVE_DRAW_ID,
  RECRUIT_STYLE_LABELS, peerCombatStats, recruitReferenceSample,
} from './rules.js?v=89';
import {
  MAP_NODES,
  CLUES,
  ENDINGS,
  applyStoryAction,
  getStoryActionOutcome,
  evaluateEnding,
  getLocationScene,
  battleIntroForRole,
  battleMeritAdvice,
} from './story.js?v=89';
import {
  HERO_CLASSES,
  HERO_CLASS_IDS,
  GEAR_SLOTS,
  GEAR_ITEMS,
  GEAR_RECIPE_IDS,
  QUALITY_LABELS,
  FORGE_SWEEP_MS,
  heroClassOf,
  heroClassDef,
  heroClassLabel,
  isHeroClassId,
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
} from './gear.js?v=6';
import { masteryLevel } from './shinobi.js?v=1';
import { BattleWorld, peerBasicAttackProfile } from './world.js?v=89';
import { BattleRenderer } from './renderer.js?v=89';
import { sfx, unlockSfx } from './audio.js?v=8';
import { spriteBank } from './sprites.js?v=89';
import { SLASH_DURATION, slashCanEnhanceNext, slashTimingGrade } from './slash-timing.js?v=9';
import {
  LEGACY_SAVE_KEY,
  createSlotStore,
  createLocalStorageRawStore,
  createSharedStorageRawStore,
  brokenReasonText,
} from './save-slots.js?v=89';


export function trainingPreview(save, skillId) {
  const next = upgradeSkill(save, skillId);
  if (!next.upgraded) return null;
  const before = computePlayerStats(save);
  const after = computePlayerStats(next.save);
  const pct = n => `${+(n * 100).toFixed(1)}%`;
  const seconds = n => `${+n.toFixed(2)}秒`;
  const number = n => +n.toFixed(2);
  const core = [
    ['最大HP', 'maxHp'], ['武の基礎威力', 'slashDmg'],
    ['破魔符の基礎威力', 'talismanDmg'], ['最大霊力', 'maxSpirit'],
  ];
  const other = [
    ['斬撃範囲の基礎', 'slashRange'], ['回避の再使用', 'dashCooldown', seconds],
    ['移動速度', 'moveSpeed', number], ['命中時の霊力回収', 'spiritGainPerHit', number],
    ['破魔符の枚数', 'talismanCount'], ['結界の基礎威力', 'barrierDmg'],
    ['結界の範囲', 'barrierRadius'], ['結界の回復', 'barrierHeal'],
    ['妖霧耐性', 'mistResist', pct],
  ];
  const rows = [
    ['武／法', `${before.buLevel}／${before.houLevel}`, `${after.buLevel}／${after.houLevel}`],
    ['武法の調和', before.harmony.label, after.harmony.label],
    ...[...core, ...other.filter(([,key]) => before[key] !== after[key])]
      .map(([label,key,fmt = String]) => [label, fmt(before[key]), fmt(after[key])]),
  ];
  return {
    rows, cost: save.points - next.save.points, points: next.save.points,
    level: next.save.skills[skillId], save: next.save,
  };
}

const RECRUIT_AXES = [
  {label:'最大HP', short:'HP', cap:160}, {label:'攻撃基礎値', short:'基礎攻', cap:18},
  {label:'通常攻撃の開始距離', short:'間合', cap:260}, {label:'通常攻撃の頻度目安', short:'頻度', cap:14},
];
let recruitMeans;
export function recruitRadarValues(peer) {
  const { effectiveHp, effectiveAtk } = peerCombatStats(peer);
  const { range, cooldown } = peerBasicAttackProfile(peer);
  return [effectiveHp,effectiveAtk,range,10/cooldown];
}
function referenceFor(peer) {
  if (!recruitMeans) {
    recruitMeans = new Map();
    for (const sample of recruitReferenceSample()) {
      const id = peerClassOf(sample);
      if (!recruitMeans.has(id)) recruitMeans.set(id, { n:0, sums:[0,0,0,0], counts:[new Map(),new Map()] });
      const bucket = recruitMeans.get(id);
      bucket.n++;
      recruitRadarValues(sample).forEach((v,i) => {
        bucket.sums[i] += v;
        const count = bucket.counts[i];
        if (count) count.set(v,(count.get(v)||0)+1);
      });
    }
  }
  return recruitMeans.get(peerClassOf(peer));
}
export function recruitRadarReference(peer) {
  const bucket = referenceFor(peer);
  return bucket ? { n:bucket.n, means:bucket.sums.map(sum => sum/bucket.n) } : null;
}

export function rareRecruitStats(peer) {
  const bucket = referenceFor(peer);
  if (!bucket || bucket.n < 100) return [];
  return recruitRadarValues(peer).slice(0,2).flatMap((value,i) => {
    const bins = bucket.counts[i];
    const max = Math.max(...bins.keys());
    if (bins.size < 3 || !bins.has(value) || value < max-2) return [];
    const upper = [...bins].reduce((sum,[v,count]) => v>=value ? sum+count : sum,0);
    return upper / bucket.n <= .045 ? [{label:RECRUIT_AXES[i].label,value}] : [];
  });
}

const SAVE_KEY = LEGACY_SAVE_KEY;

function createDefaultSlotStore() {
  try {
    const ls = globalThis.localStorage;
    if (ls) return createSlotStore(createLocalStorageRawStore(ls), {rollbackOnReadbackFailure:false});
    return createSlotStore(createSharedStorageRawStore(storage));
  } catch {
    // Accessing localStorage itself can throw (privacy mode); keep the slot as unreadable, not empty.
    return createSlotStore(createLocalStorageRawStore(null));
  }
}

function formatSavedAt(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const PORTRAITS = {
  genta: './oboro-risshi/assets/portrait-genta.jpg',
  sayo: './oboro-risshi/assets/portrait-sayo.jpg',
  toudou: './oboro-risshi/assets/portrait-toudou.jpg',
  mio: './oboro-risshi/assets/portrait-mio.jpg',
};

function setRecruitPortrait(element, portrait) {
  const art = portrait && recruitPortraitAsset(portrait);
  element.style.backgroundImage = art ? `url("./oboro-risshi/assets/portraits/${art.file}")` : '';
  element.style.backgroundPosition = art ? `${art.x}% ${art.y}%` : '';
  element.style.backgroundSize = art ? `${(art.cols || 4)*100}% ${art.rows*100}%` : '';
  if (portrait) {
    const [eyeX, eyeY, lensGap] = PORTRAIT_EYES[portrait.role]?.[portrait.tile] || [50, 49, 19];
    element.style.setProperty('--ob-eye-x', eyeX + '%');
    element.style.setProperty('--ob-eye-y', eyeY + '%');
    element.style.setProperty('--ob-eye-gap', lensGap + '%');
    element.dataset.portraitVariant = String(portrait.variant===1 ? 0 : portrait.variant);
  }
  else delete element.dataset.portraitVariant;
  const earring=portraitEarring(portrait);
  if (earring) {
    element.dataset.earring=earring.shape;
    element.style.setProperty('--ob-ear-x',(earring.x*100/256)+'%');
    element.style.setProperty('--ob-ear-y',(earring.y*100/256)+'%');
  } else {
    delete element.dataset.earring;
    element.style.setProperty('--ob-ear-x','');
    element.style.setProperty('--ob-ear-y','');
  }
  element.hidden = !portrait;
}

function portraitUrlFor(speaker) {
  if (!speaker) return null;
  if (speaker.includes('源太')) return PORTRAITS.genta;
  if (speaker.includes('小夜')) return PORTRAITS.sayo;
  if (speaker.includes('白川') || speaker.includes('澪')) return PORTRAITS.mio;
  if (speaker.includes('藤堂')) return PORTRAITS.toudou;
  return null;
}

function sealGlyphFor(speaker) {
  if (!speaker) return '話';
  if (speaker.includes('主人公')) return '鍛';
  if (speaker.includes('古老')) return '老';
  if (speaker.includes('鍛冶')) return '鉄';
  if (speaker.includes('客僧') || speaker.includes('玉響')) return '僧';
  if (speaker.includes('影')) return '影';
  if (speaker.includes('町人') || speaker.includes('通行人')) return '民';
  return '人';
}

function applySpeakerVisual(imgEl, sealEl, speaker) {
  showStorySpeaker(imgEl, sealEl, {
    url: portraitUrlFor(speaker) || storyPortraitUrl(speaker),
    glyph: sealGlyphFor(speaker),
  });
}

function weaponIcon(w) {
  if (w === 'axe') return '🪓';
  if (w === 'hammer') return '⚒';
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
    this.slotStore = createDefaultSlotStore();
    this.useSlotWriteLock = true;
    this.slotSession = null;
    this.costumes = new Map();
    this.activeSlotId = null;
    this.pendingNewSlotId = null;
    this.pendingNewRosterSeed = null;
    this.slotDialogMode = null;
    this.slotDialogTrigger = null;
    this.slotNotice = '';
    this.lastSlotId = this.slotStore.getLastSlotId();
    this.lastSaveReason = null;
    this.save = null;
    this.needsJobPick = false;
    this.jobChoice = null;
    this.jobNotice = '';
    this.skillNotice = '';
    this.battleSlotId = null;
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
    this.dialogAfterCallback = null;
    this.dialogFinishLabel = '出陣！';
    this.activeNodeId = null;
    this.activeBattleMeta = null;
    this.hudTick = 0;
    this.slashHintTime = 0;
    this._slashCue = '';
    this.listeners = [];
    this.pendingBattleResult = null;
    this.appliedBattleResult = null;
    this.warnUnsavedBattleResult = (event) => {
      if (!this.pendingBattleResult) return;
      event.preventDefault();
      event.returnValue = '';
    };

    this.mountDOM();
    this.bindGlobalEvents();
    this.syncActionButtons();
    spriteBank.preloadAll();
    this.showScreen('title');
  }

  loadSave() {
    // Read-only legacy accessor kept for compatibility: no write happens on load/title.
    const raw = storage.get(SAVE_KEY, null);
    const hasSave = raw !== null && raw !== undefined;
    const save = normalizeSave(hasSave ? raw : createInitialSave());
    return { save, hasSave };
  }

  // Lock the entire fresh-read / revision compare / write section across tabs.
  // The body is synchronous so its existing failure/result UI remains consistent.
  runSlotMutation(action) {
    if (this.slotMutationPending) return false;
    this.slotMutationPending = true;
    let ran = false;
    const execute = (held) => {
      if (ran || this.disposed) return false;
      ran = true;
      this.slotMutationInside = true;
      this.slotWriteLockHeld = held;
      try { return action(); }
      finally { this.slotMutationInside = false; this.slotWriteLockHeld = false; }
    };
    const release = () => { this.slotMutationPending = false; };
    try {
      const locks = globalThis.navigator?.locks;
      if (typeof locks?.request === 'function') {
        return locks.request('game-studio:oboro-save-slots:v1', {mode:'exclusive', ifAvailable:true},
          (lock) => execute(!!lock)).catch(() => execute(false)).finally(release);
      }
      return execute(false); // Fail closed rather than overwrite from an unsafe browser context.
    } catch {
      return execute(false);
    } finally {
      if (ran) release();
    }
  }

  persistSave() {
    const ok = this.saveToActiveSlot(this.save);
    if (ok) storage.setHighScore('oboro-risshi', this.save.merit);
    return ok;
  }

  saveToActiveSlot(nextSave) {
    this.lastSaveReason = null;
    if (this.useSlotWriteLock && !this.slotWriteLockHeld) {
      this.lastSaveReason = 'lock_unavailable';
      return false;
    }
    if (this.slotStore && this.slotSession) {
      const res = this.slotStore.commit(this.slotSession, nextSave);
      if (!res.ok) {
        this.lastSaveReason = res.reason;
        return false;
      }
      this.slotSession = res.session;
      this.activeSlotId = res.session.slotId;
      this.persistLastSlot(res.session.slotId);
      return true;
    }
    // Detached prototype/unit-test path: one boolean storage.set to the legacy key.
    try {
      return storage.set(SAVE_KEY, nextSave) === true;
    } catch {
      return false;
    }
  }

  saveFailureNotice(fallback) {
    if (this.lastSaveReason === 'lock_unavailable') return '別の画面で保存中、またはこの環境では安全に保存できません。少し待ってからやり直してください。';
    if (this.lastSaveReason === 'stale') {
      return '保存に失敗しました（別のタブで更新されています。タイトルから読み直してください）';
    }
    if (this.lastSaveReason === 'invalid_session') {
      return '保存に失敗しました（セーブ枠が選ばれていません）';
    }
    return fallback;
  }

  persistLastSlot(slotId) {
    if (!this.slotStore) return;
    if (this.slotStore.setLastSlotId(slotId)) this.lastSlotId = Number(slotId);
  }

  isSlotSwitchLocked() {
    return !!this.world || !!this.pendingBattleResult || !!this.slotMutationPending;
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
            <div class="ob-build-version" id="ob-title-version">v${OBORO_BUILD_VERSION}</div>
          </div>
          <div class="ob-title-actions">
            <button class="ob-btn" id="ob-btn-new">新しく始める</button>
            <button class="ob-btn ghost" id="ob-btn-load">セーブを選ぶ</button>
            <button class="ob-btn ghost" id="ob-btn-manage" type="button">セーブを管理</button>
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
            <div class="ob-camp-tools">
              <button class="ob-time-toggle" id="ob-btn-time" type="button">☀️ 昼</button>
              <button class="ob-journal-btn" id="ob-btn-journal" type="button">📜 0/8</button>
              <div class="ob-points-pill" id="ob-points-pill">鍛錬点 0</div>
              <div class="ob-points-pill" id="ob-materials-pill">鍛冶くず 0</div>
              <button class="ob-btn ghost" id="ob-btn-camp-title" style="padding:6px 10px;">← タイトル</button>
              <button class="ob-btn ghost" id="ob-btn-camp-hub" style="padding:6px 10px;">← 工房</button>
            </div>
          </header>

          <div class="ob-camp-grid">
            <div class="ob-panel">
              <div class="ob-panel-title">
                <span>武法鍛錬</span>
                <span id="ob-stats-brief" style="font-size:10px; color:#d6cbb8; font-weight:600;"></span>
              </div>
              <button id="ob-hero-path-open" class="ob-btn ghost ob-path-trigger" aria-haspopup="dialog" type="button">クラスアップ</button>
              <div id="ob-soldier-weapons" class="oboro-hidden">
                <label for="ob-soldier-weapon">兵士の主武器</label>
                <select id="ob-soldier-weapon" class="ob-btn ghost" aria-describedby="ob-soldier-weapon-detail">
                  ${Object.entries(SOLDIER_WEAPONS).map(([id, kit]) => `<option value="${id}">${kit.label}</option>`).join('')}
                </select>
                <p id="ob-soldier-weapon-detail" class="ob-slot-sub"></p>
                <p id="ob-soldier-weapon-notice" class="ob-slot-msg" role="status"></p>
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
              <div class="ob-skill-msg" id="ob-skill-msg" role="status"></div>

              <div class="ob-recruit-box oboro-hidden" id="ob-recruit-box">
                <div class="ob-panel-title" style="margin-bottom:6px; margin-top:8px;">
                  <span>補充候補</span>
                  <span id="ob-recruit-count" style="font-size:10px; color:#d6cbb8; font-weight:600;">欠員 0名</span>
                </div>
                <button class="ob-btn gold" id="ob-recruit-open" type="button" aria-haspopup="dialog">補充候補を見る</button>
                <div class="ob-recruit-msg" id="ob-recruit-camp-msg" role="status"></div>
              </div>

              <section class="ob-recruit-box oboro-hidden" id="ob-reserve-box" aria-label="控えの編成">
                <div class="ob-panel-title">控えの編成 <span id="ob-reserve-count"></span></div>
                <div id="ob-reserve-list"></div>
                <div id="ob-reserve-notice" role="status"></div>
              </section>
              <div class="ob-roster-box">
                <div class="ob-panel-title" style="margin-bottom:6px; margin-top:8px;">
                  <span>同僚名簿</span>
                  <button type="button" id="ob-branch-open" aria-haspopup="dialog">戦装束</button>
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
                <span>平安地図</span>
                <span id="ob-clear-count" style="font-size:10px; color:#d6cbb8;">☀️ 昼の気配（武力・聞込）</span>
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
              <div class="ob-civilian-cue ob-prisoner-cue oboro-hidden" id="ob-prisoner-cue" role="status"></div>
              <div class="ob-civilian-cue oboro-hidden" id="ob-civilian-cue">
                <span id="ob-civilian-cue-title" role="status"></span>
                <span id="ob-civilian-cue-clock"></span>
              </div>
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
          <button class="ob-udon-button oboro-hidden" id="ob-eat-udon" type="button">🍜 うどんを食べる</button>
          <button class="ob-udon-button ob-prisoner-button oboro-hidden" id="ob-open-cage" type="button">牢を開ける</button>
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
          <div class="ob-slash-hint oboro-hidden" id="ob-slash-hint" aria-hidden="true">輪が光るところで追撃</div>

          <!-- ポーズモーダル -->
          <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-pause" role="dialog" aria-modal="true" aria-labelledby="ob-pause-title">
            <div class="ob-dialog-card ob-pause-card">
              <div class="ob-pause-title" id="ob-pause-title">一時停止</div>
              <div class="ob-build-version" id="ob-pause-version">v${OBORO_BUILD_VERSION}</div>
              <div class="ob-pause-actions" id="ob-pause-actions">
                <button class="ob-btn" id="ob-pause-resume" type="button">戦闘に戻る</button>
                <button class="ob-btn gold" id="ob-pause-retreat" type="button" aria-describedby="ob-pause-retreat-help">10秒撤退</button>
                <p id="ob-pause-retreat-help" class="ob-pause-note"></p>
                <button class="ob-btn ghost" id="ob-pause-camp" type="button" aria-describedby="ob-pause-abandon-note">戦闘を放棄して軍議へ</button>
                <p id="ob-pause-abandon-note" class="ob-pause-note">放棄すると、今回の戦果も仲間の変化も保存せず、最後のセーブに戻ります。</p>
                <button class="ob-btn ghost" id="ob-pause-hub" type="button" aria-describedby="ob-pause-abandon-note">戦闘を放棄して工房へ</button>
              </div>
              <div class="ob-pause-actions oboro-hidden" id="ob-pause-confirm" aria-labelledby="ob-pause-confirm-title">
                <strong id="ob-pause-confirm-title">戦闘を放棄しますか？</strong>
                <p class="ob-pause-note">戦闘の結果は保存されません。最後のセーブに戻ります。</p>
                <button class="ob-btn" id="ob-pause-abandon-cancel" type="button">やめる</button>
                <button class="ob-btn ghost" id="ob-pause-abandon-confirm" type="button"></button>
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
                <div class="ob-stat-cell"><div class="ob-stat-label">部隊の討伐数</div><div class="ob-stat-val" id="ob-res-kills">0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">個人の戦功</div><div class="ob-stat-val" id="ob-res-merit">+0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">最大連撃</div><div class="ob-stat-val" id="ob-res-combo">0</div></div>
                <div class="ob-stat-cell"><div class="ob-stat-label">鍛錬点</div><div class="ob-stat-val" id="ob-res-pts">+0</div></div>
              </div>
              <div class="ob-merit-ledger oboro-hidden" id="ob-res-class-merit" role="group" aria-label="個人戦功の内訳"></div>
              <div class="ob-casualty-box oboro-hidden" id="ob-res-casualties"></div>
              <div class="ob-res-loot oboro-hidden" id="ob-res-loot"></div>
            <div class="ob-res-loot oboro-hidden" id="ob-res-civilian"></div>
              <div id="ob-res-outro" style="font-size:12px; color:#e4d8c3; line-height:1.5; margin-bottom:10px; font-family:-apple-system,BlinkMacSystemFont,sans-serif;"></div>
              </div>
              <div class="ob-result-actions">
                <button class="ob-btn gold oboro-hidden" id="ob-res-ending" type="button">結末を見届ける</button>
                <button class="ob-btn ghost oboro-hidden" id="ob-res-replay" type="button">最後の戦いを見る</button>
                <button class="ob-btn gold oboro-hidden" id="ob-res-save" type="button">保存を再試行</button>
                <button class="ob-btn gold" id="ob-res-camp" type="button">軍議で鍛錬</button>
                <button class="ob-btn ghost" id="ob-res-retry" type="button">もう一度出陣</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 鍛冶タイミング（軍議の鍛冶のみ・音なしでも遊べる） -->
        <dialog class="ob-path-dialog" id="ob-path-dialog" aria-labelledby="ob-path-title">
          <div class="ob-path-head">
            <div><h2 id="ob-path-title">クラスアップ</h2><p id="ob-path-hint"></p></div>
            <button class="ob-btn ghost" id="ob-path-close" type="button">閉じる</button>
          </div>
          <div class="ob-path-list" id="ob-path-list"></div>
          <div class="ob-path-master" id="ob-path-master"></div>
          <div class="ob-path-confirm" id="ob-path-confirm-box" role="region" aria-label="クラスアップを選ぶ確認" hidden>
            <p id="ob-path-confirm-text"></p>
            <div>
              <button class="ob-btn ghost" id="ob-path-cancel" type="button">見直す</button>
              <button class="ob-btn gold" id="ob-path-confirm" type="button">この職に進む</button>
            </div>
          </div>
          <p class="ob-path-notice" id="ob-path-notice" role="status"></p>
        </dialog>

        <dialog class="ob-training-dialog" id="ob-training-dialog" aria-labelledby="ob-training-title">
          <h2 id="ob-training-title">鍛錬の確認</h2>
          <p id="ob-training-summary" aria-live="polite" aria-atomic="true"></p>
          <div class="ob-training-scroll">
            <table class="ob-training-table">
              <thead><tr><th scope="col">項目</th><th scope="col">現在</th><th scope="col">鍛錬後</th></tr></thead>
              <tbody id="ob-training-stats"></tbody>
            </table>
          </div>
          <div class="ob-training-actions">
            <button class="ob-btn ghost" id="ob-training-cancel" type="button" autofocus>閉じる</button>
            <button class="ob-btn gold" id="ob-training-confirm" type="button">鍛錬する</button>
          </div>
        </dialog>
        <dialog class="ob-recruit-dialog" id="ob-recruit-dialog" aria-labelledby="ob-recruit-title">
          <header class="ob-recruit-header">
            <h2 id="ob-recruit-title">補充候補</h2>
            <button class="ob-btn ghost" id="ob-recruit-close" type="button" autofocus>閉じる</button>
            <div id="ob-recruit-msg" role="status"></div>
          </header>
          <div class="ob-recruit-layout">
            <section id="ob-recruit-list" aria-label="候補一覧"></section>
            <section id="ob-recruit-comparison" aria-label="候補の能力">
              <div class="ob-recruit-identity">
                <div><h3 id="ob-recruit-name"></h3><p id="ob-recruit-specialty"></p><p id="ob-recruit-reference"></p></div>
              </div>
              <div class="ob-recruit-visuals" id="ob-recruit-visuals" hidden>
                <span class="ob-recruit-portrait ob-recruit-portrait-focus" id="ob-recruit-face" aria-hidden="true" hidden></span>
                <svg id="ob-recruit-radar" viewBox="0 0 176 176" role="img" aria-label="候補と同職の参考平均。数値は下の表"></svg>
              </div>
              <table class="ob-recruit-table" id="ob-recruit-table">
                <thead><tr><th scope="col">能力</th><th scope="col">候補</th><th scope="col">同職平均</th><th scope="col">差</th></tr></thead>
                <tbody id="ob-recruit-values"></tbody>
              </table>
            </section>
          </div>
          <footer class="ob-recruit-footer">
            <div id="ob-recruit-discard" hidden role="group" aria-labelledby="ob-recruit-discard-caption">
              <p id="ob-recruit-discard-caption" role="status"></p>
              <button class="ob-btn ghost" id="ob-recruit-discard-cancel" type="button">残す</button>
              <button class="ob-btn" id="ob-recruit-discard-confirm" type="button">手放して引き直す</button>
            </div>
            <button class="ob-btn gold" id="ob-recruit-hire" type="button" disabled>採用する</button>
          </footer>
        </dialog>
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

        <!-- セーブ枠選択（新規は空き枠のみ、読込は既存枠のみ） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-slots" role="dialog" aria-modal="true" aria-labelledby="ob-slot-title">
          <div class="ob-dialog-card ob-slot-card">
            <div class="ob-slot-title" id="ob-slot-title">セーブを選ぶ</div>
            <div class="ob-slot-sub" id="ob-slot-sub"></div>
            <div class="ob-slot-list" id="ob-slot-list"></div>
            <div class="ob-slot-msg" id="ob-slot-msg" role="status"></div>
            <div id="ob-slot-delete" class="oboro-hidden">
              <p id="ob-slot-delete-target"></p>
              <p class="ob-slot-sub">この枠のセーブを削除します。ゲーム内では元に戻せません。</p>
              <div class="ob-dialog-actions">
                <button class="ob-btn" id="ob-slot-delete-cancel" type="button">キャンセル</button>
                <button class="ob-btn ghost" id="ob-slot-delete-confirm" type="button">この枠を削除する</button>
              </div>
            </div>
            <div class="ob-dialog-actions">
              <button class="ob-btn ghost" id="ob-slot-back" type="button">戻る</button>
            </div>
          </div>
        </div>

        <!-- はじめての職選択（保存済みの旅には出さない） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-job" role="dialog" aria-modal="true" aria-labelledby="ob-job-title">
          <div class="ob-dialog-card ob-job-card">
            <div class="ob-job-title" id="ob-job-title">初陣の職を選ぶ</div>
            <div class="ob-job-sub">選んだ職はこの旅の間変わりません。あとから鍛冶と鍛錬で伸ばせます。</div>
            <div class="ob-job-grid" id="ob-job-grid" role="radiogroup" aria-label="職"></div>
            <div class="ob-job-detail" id="ob-job-detail"></div>
            <div class="ob-job-msg" id="ob-job-msg" role="status"></div>
            <div class="ob-dialog-actions">
              <button class="ob-btn ghost" id="ob-job-back" type="button">戻る</button>
              <button class="ob-btn gold" id="ob-job-confirm" type="button" disabled>この職で始める</button>
            </div>
          </div>
        </div>

        <!-- 同僚・補充候補の詳細（軍議と補充の共通ビュー） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-peer" role="dialog" aria-modal="true" aria-labelledby="ob-peer-title">
          <div class="ob-dialog-card ob-peer-card">
            <div class="ob-peer-scroll" id="ob-peer-scroll" tabindex="0" role="region" aria-label="人物の詳細">
              <div class="ob-peer-head">
                <span class="ob-recruit-portrait ob-peer-detail-portrait" id="ob-peer-portrait" aria-hidden="true" hidden></span>
                <div>
                  <div class="ob-peer-detail-title" id="ob-peer-title"></div>
                  <div class="ob-peer-detail-sub" id="ob-peer-sub"></div>
                </div>
              </div>
              <div class="ob-peer-stats" id="ob-peer-stats"></div>
              <div class="ob-peer-skills" id="ob-peer-skills"></div>
              <div class="ob-peer-extra" id="ob-peer-extra"></div>
              <div class="ob-peer-compare" id="ob-peer-compare"></div>
              <div class="ob-peer-msg" id="ob-peer-msg" role="status"></div>
            </div>
            <div class="ob-dialog-actions ob-peer-actions">
              <button class="ob-btn ghost" id="ob-peer-close" type="button">閉じる</button>
              <button class="ob-btn ghost oboro-hidden" id="ob-peer-path-open" aria-haspopup="dialog" type="button">クラスアップ</button>
              <button class="ob-btn gold oboro-hidden" id="ob-peer-recruit" type="button">採用する</button>
            </div>
          </div>
        </div>

        <!-- 現地探索モーダル（地図・昼夜対応） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-explore">
          <div class="ob-dialog-card ob-explore-card">
            <div class="ob-explore-head">
              <div>
                <div class="ob-stage-code" id="ob-exp-time">☀️ 昼</div>
                <div class="ob-explore-title" id="ob-exp-title">桂里</div>
              </div>
              <button class="ob-btn ghost" id="ob-exp-close" type="button" style="padding:5px 10px; font-size:12px;">閉じる</button>
            </div>
            <div class="ob-explore-ambient" id="ob-exp-ambient"></div>
            <div class="ob-explore-actions" id="ob-exp-actions"></div>
          </div>
        </div>

        <!-- 証言帳モーダル -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-journal">
          <div class="ob-dialog-card ob-explore-card">
            <div class="ob-explore-head">
              <div class="ob-explore-title">証言帳</div>
              <button class="ob-btn ghost" id="ob-jrn-close" type="button" style="padding:5px 10px; font-size:12px;">閉じる</button>
            </div>
            <div class="ob-journal-meta" id="ob-jrn-meta"></div>
            <div class="ob-journal-list" id="ob-jrn-list"></div>
          </div>
        </div>

        <!-- 共通会話モーダル（探索・戦闘共用） -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-dialogue">
          <div class="ob-dialog-card">
            <div class="ob-dialogue-row">
              <img class="ob-dialogue-portrait" id="ob-dlg-img" src="${PORTRAITS.toudou}" alt="">
              <div class="ob-speaker-seal ob-dialogue-seal oboro-hidden" id="ob-dlg-seal">老</div>
              <div style="flex:1;">
                <div class="ob-dialogue-speaker" id="ob-dlg-speaker"></div>
                <div class="ob-dialogue-text" id="ob-dlg-text"></div>
              </div>
            </div>
            <div class="ob-dialog-actions">
              <button class="ob-btn ghost" id="ob-dlg-skip" type="button">スキップ</button>
              <button class="ob-btn" id="ob-dlg-next" type="button" style="padding:9px 20px; font-size:14px;">次へ</button>
            </div>
          </div>
        </div>

        <!-- マルチエンディングモーダル -->
        <div class="ob-modal-backdrop oboro-hidden" id="ob-modal-ending">
          <div class="ob-dialog-card ob-ending-card">
            <div class="ob-ending-code" id="ob-end-code">第一結末</div>
            <div class="ob-ending-title" id="ob-end-title">騒がしき朝</div>
            <div class="ob-ending-body" id="ob-end-body"></div>
            <div class="ob-ending-seen" id="ob-end-seen"></div>
            <button class="ob-btn ghost" id="ob-end-retry" type="button" hidden>結末の保存を再試行</button>
            <button class="ob-btn gold" id="ob-end-close" type="button" style="width:100%;">地図へ戻って別の道を辿る</button>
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
      modalExplore: this.container.querySelector('#ob-modal-explore'),
      modalJournal: this.container.querySelector('#ob-modal-journal'),
      modalEnding: this.container.querySelector('#ob-modal-ending'),
      modalPause: this.container.querySelector('#ob-modal-pause'),
      modalResult: this.container.querySelector('#ob-modal-result'),
      modalForge: this.container.querySelector('#ob-modal-forge'),
      modalPeer: this.container.querySelector('#ob-modal-peer'),
      modalJob: this.container.querySelector('#ob-modal-job'),
      modalSlots: this.container.querySelector('#ob-modal-slots'),
      btnTalisman: this.container.querySelector('#ob-act-talisman'),
      btnBarrier: this.container.querySelector('#ob-act-barrier'),
      btnDash: this.container.querySelector('#ob-act-dash'),
      btnSlash: this.container.querySelector('#ob-act-slash'),
      slashHint: this.container.querySelector('#ob-slash-hint'),
      btnRetreat: this.container.querySelector('#ob-retreat-edge'),
      btnUdon: this.container.querySelector('#ob-eat-udon'),
    };

    this.forgeRun = null;
    this.forgeNotice = '';
    this.peerDetail = null;
    this.peerDetailNotice = '';
    this.peerDetailTrigger = null;
    this.recruitNotice = '';
    this.focusedVacancyId = null;

    this.renderer = new BattleRenderer(this.el.canvas, this.el.minimap);

    this.addListener(this.container.querySelector('#ob-btn-title-hub'), 'click', () => { sfx.click(); this.exitToHub(); });
    this.addListener(this.container.querySelector('#ob-btn-camp-hub'), 'click', () => { sfx.click(); this.exitToHub(); });
    this.addListener(this.container.querySelector('#ob-soldier-weapon'), 'change', (e) => this.changeSoldierWeapon(e.currentTarget.value));
    this.addListener(this.container.querySelector('#ob-btn-camp-title'), 'click', () => { sfx.click(); this.returnToTitle(); });
    this.addListener(this.container.querySelector('#ob-btn-time'), 'click', () => this.toggleTimeOfDay());
    this.addListener(this.container.querySelector('#ob-btn-journal'), 'click', () => { sfx.click(); this.openJournal(); });
    this.addListener(this.container.querySelector('#ob-jrn-close'), 'click', () => { sfx.click(); this.el.modalJournal?.classList.add('oboro-hidden'); });
    this.addListener(this.container.querySelector('#ob-exp-close'), 'click', () => { sfx.click(); this.el.modalExplore?.classList.add('oboro-hidden'); });
    this.addListener(this.container.querySelector('#ob-end-close'), 'click', () => {
      sfx.click();
      this.el.modalEnding?.classList.add('oboro-hidden');
      this.renderCamp();
    });
    const resEndingBtn = this.container.querySelector('#ob-res-ending');
    if (resEndingBtn) {
      this.addListener(resEndingBtn, 'click', () => {
        sfx.click();
        if (this.pendingBattleResult || this.world?.state !== 'victory' || !this.world?.meta?.isFinal) return;
        this.leaveBattleToCamp();
        this.showEnding(evaluateEnding(this.save, 'auto'));
      });
    }
    this.addListener(this.container.querySelector('#ob-recruit-open'), 'click', () => this.openRecruitBoard());
    this.addListener(this.container.querySelector('#ob-recruit-discard-cancel'), 'click', () => this.cancelRareReroll());
    this.addListener(this.container.querySelector('#ob-recruit-discard-confirm'), 'click', () => {
      const request = this.pendingRareReroll;
      if (!request || this.slotMutationPending) return;
      this.cancelRareReroll(false);
      this.drawRecruitOffer(request.id,request.draw);
    });
    this.addListener(this.container.querySelector('#ob-recruit-close'), 'click', () => this.closeRecruitBoard());
    this.addListener(this.container.querySelector('#ob-recruit-dialog'), 'cancel', e => {
      e.preventDefault();
      if (this.pendingRareReroll) this.cancelRareReroll();
      else this.closeRecruitBoard();
    });
    this.addListener(this.container.querySelector('#ob-recruit-hire'), 'click', () => {
      const id = this.recruitCandidateId;
      if (id && !this.pendingRareReroll && !this.slotMutationPending && this.resolvePeerDetail({type:'candidate',id})) this.confirmRecruit(id);
    });
    this.addListener(this.container.querySelector('#ob-hero-path-open'), 'click', (e) => {
      this.openSpecialization({ type: 'hero' }, e.currentTarget);
    });
    this.addListener(this.container.querySelector('#ob-peer-path-open'), 'click', (e) => {
      const resolved = this.resolvePeerDetail();
      if (resolved?.kind === 'peer') this.openSpecialization({ type: 'peer', id: resolved.unit.id }, e.currentTarget);
    });
    this.addListener(this.container.querySelector('#ob-path-close'), 'click', () => this.closeSpecialization());
    this.addListener(this.container.querySelector('#ob-path-cancel'), 'click', () => this.cancelSpecializationChoice());
    this.addListener(this.container.querySelector('#ob-path-confirm'), 'click', (e) => {
      this.confirmSpecialization(e.currentTarget);
    });
    this.addListener(this.container.querySelector('#ob-path-dialog'), 'cancel', (e) => {
      e.preventDefault();
      if (this.specializationView?.choice) this.cancelSpecializationChoice();
      else this.closeSpecialization();
    });
    this.addListener(this.container.querySelector('#ob-path-dialog'), 'keydown', (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    });
    this.addListener(this.container.querySelector('#ob-training-cancel'), 'click', () => this.closeTrainingPreview());
    this.addListener(this.container.querySelector('#ob-training-dialog'), 'cancel', (e) => {
      e.preventDefault();
      this.closeTrainingPreview();
    });
    const trainingConfirm = this.container.querySelector('#ob-training-confirm');
    this.addListener(trainingConfirm, 'click', () => this.confirmTrainingPreview());
    this.addListener(this.container.querySelector('#ob-training-dialog'), 'keydown', (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    });
    this.addListener(this.container.querySelector('#ob-btn-new'), 'click', () => {
      unlockSfx();
      sfx.click();
      this.openSlotDialog('new', this.container.querySelector('#ob-btn-new'));
    });
    this.addListener(this.container.querySelector('#ob-btn-load'), 'click', () => {
      unlockSfx();
      sfx.click();
      this.openSlotDialog('load', this.container.querySelector('#ob-btn-load'));
    });
    this.addListener(this.container.querySelector('#ob-btn-manage'), 'click', () => {
      this.openSlotDialog('manage', this.container.querySelector('#ob-btn-manage'));
    });
    this.addListener(this.container.querySelector('#ob-slot-delete-cancel'), 'click', () => this.cancelSlotDeletion());
    this.addListener(this.container.querySelector('#ob-slot-delete-confirm'), 'click', () => this.confirmSlotDeletion());
    this.addListener(this.container.querySelector('#ob-slot-back'), 'click', () => {
      sfx.click();
      this.closeSlotDialog();
    });
    this.addListener(this.container.querySelector('#ob-job-back'), 'click', () => this.onJobBack());
    this.addListener(this.container.querySelector('#ob-job-confirm'), 'click', () => this.confirmJobChoice());

    this.addListener(this.container.querySelector('#ob-btn-pause'), 'click', () => this.onTogglePause());
    this.addListener(this.container.querySelector('#ob-pause-resume'), 'click', () => this.onTogglePause());
    this.addListener(this.container.querySelector('#ob-pause-camp'), 'click', () => this.showAbandonConfirm('camp'));
    this.addListener(this.container.querySelector('#ob-pause-hub'), 'click', () => this.showAbandonConfirm('hub'));
    this.addListener(this.container.querySelector('#ob-pause-retreat'), 'click', () => this.onPauseRetreatClick());
    this.addListener(this.container.querySelector('#ob-pause-abandon-cancel'), 'click', () => this.cancelAbandonConfirm());
    this.addListener(this.container.querySelector('#ob-pause-abandon-confirm'), 'click', () => this.confirmAbandon());

    this.addListener(this.container.querySelector('#ob-dlg-next'), 'click', () => this.advanceDialogue());
    this.addListener(this.container.querySelector('#ob-dlg-skip'), 'click', () => this.finishDialogue());

    this.addListener(this.container.querySelector('#ob-res-save'), 'click', () => this.retryBattleSave());
    this.addListener(this.container.querySelector('#ob-res-replay'), 'click', () => this.openReplay());
    this.addListener(this.container.querySelector('#ob-replay-close'), 'click', () => this.closeReplay());
    this.addListener(this.container.querySelector('#ob-replay-toggle'), 'click', () => this.toggleReplay());
    this.addListener(this.container.querySelector('#ob-replay-follow'), 'change', () => this.drawReplay());
    this.addListener(this.container.querySelector('#ob-res-camp'), 'click', () => { sfx.click(); this.leaveBattleToCamp(); });
    this.addListener(this.container.querySelector('#ob-res-retry'), 'click', () => {
      sfx.click();
      this.retryBattleFromResult();
    });
    this.addListener(this.container.querySelector('#ob-branch-open'), 'click', () => {
      if (this.save) openBranchRoom(this.container,this.save,this.costumes);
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
    if (this.el.modalPeer) {
      this.addListener(this.el.modalPeer, 'click', (e) => {
        if (e.target === this.el.modalPeer) this.closePeerDetail();
      });
    }
    this.addListener(this.container.querySelector('#ob-peer-close'), 'click', () => {
      sfx.click();
      this.closePeerDetail();
    });
    this.addListener(this.container.querySelector('#ob-peer-recruit'), 'click', () => this.onPeerRecruitClick());

    this.bindActionBtn(this.el.btnSlash, () => this.world?.triggerSlash());
    this.bindActionBtn(this.el.btnTalisman, () => this.world?.triggerSecondary());
    this.bindActionBtn(this.el.btnBarrier, () => this.world?.triggerUtility());
    this.bindActionBtn(this.el.btnDash, () => this.world?.triggerDash());
    this.addListener(this.container.querySelector("#ob-open-cage"), "click", () => this.onOpenCage());
    this.addListener(this.el.btnUdon, 'click', () => this.onEatUdon());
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

  // ---- セーブ枠（3枠・読込時は書き込まない） ----
  openSlotDialog(mode, trigger = null) {
    if (this.isSlotSwitchLocked()) return false;
    if (mode !== 'new' && mode !== 'load' && mode !== 'manage') return false;
    if (!this.slotStore || (mode === 'manage' && this.el?.screens?.title?.classList.contains('oboro-hidden'))) return false;
    this.slotDeleteObserved = null;
    this.slotDialogMode = mode;
    this.slotNotice = '';
    if (trigger) this.slotDialogTrigger = trigger;
    this.lastSlotId = this.slotStore.getLastSlotId();
    this.renderSlotDialog();
    this.el?.modalSlots?.classList?.remove('oboro-hidden');
    const all = [...(this.container?.querySelectorAll?.('#ob-slot-list .ob-slot-option') || [])];
    const target = all.find(btn => !btn.disabled && Number(btn.dataset.slotId) === this.lastSlotId)
      || all.find(btn => !btn.disabled)
      || this.container?.querySelector?.('#ob-slot-back');
    target?.focus?.({ preventScroll: true });
    return true;
  }

  closeSlotDialog() {
    if (!this.slotDialogMode || this.slotMutationPending) return false;
    if (this.slotDeleteObserved) return this.cancelSlotDeletion();
    this.slotDialogMode = null;
    this.slotNotice = '';
    this.el?.modalSlots?.classList?.add('oboro-hidden');
    const trigger = this.slotDialogTrigger;
    if (trigger && typeof trigger.focus === 'function' && trigger.isConnected !== false) {
      trigger.focus({ preventScroll: true });
    }
    return true;
  }

  showSlotDeletion(slot) {
    if (this.slotDialogMode !== 'manage' || this.isSlotSwitchLocked() || slot?.status !== 'occupied') return false;
    this.slotDeleteObserved = slot;
    this.renderSlotDialog();
    this.container.querySelector('#ob-slot-delete-cancel').focus();
    return true;
  }

  cancelSlotDeletion() {
    if (!this.slotDeleteObserved || this.slotMutationPending) return false;
    const id = this.slotDeleteObserved.id;
    this.slotDeleteObserved = null;
    this.renderSlotDialog();
    const button = this.container.querySelector(`#ob-slot-list [data-slot-id="${id}"]`);
    if (button && !button.disabled) button.focus();
    else this.container.querySelector('#ob-slot-back').focus();
    return true;
  }

  confirmSlotDeletion() {
    const slot = this.slotDeleteObserved;
    if (!slot || this.slotDialogMode !== 'manage' || this.pendingBattleResult || this.world) return false;
    return this.runSlotMutation(() => {
      if (this.slotDeleteObserved !== slot || this.slotDialogMode !== 'manage' || this.pendingBattleResult || this.world) return false;
      const result = this.slotWriteLockHeld
        ? this.slotStore.commitDelete(slot) : {ok:false,reason:'lock_unavailable'};
      this.slotDeleteObserved = null;
      this.slotNotice = result.ok
        ? `${slot.label}を削除しました。`
        : result.reason === 'stale'
          ? '別のタブで枠が変わりました。削除せず、一覧を更新しました。'
          : '削除できませんでした。別タブ・保存容量を確認して、もう一度枠を選んでください。';
      this.renderSlotDialog();
      this.container.querySelector('#ob-slot-back').focus();
      return result.ok;
    });
  }

  renderSlotDialog() {
    if (!this.slotDialogMode) return false;
    const q = (sel) => this.container?.querySelector?.(sel) || null;
    const titleEl = q('#ob-slot-title');
    const subEl = q('#ob-slot-sub');
    const list = q('#ob-slot-list');
    const msgEl = q('#ob-slot-msg');
    if (!list) return false;
    const mode = this.slotDialogMode;
    const observed = this.slotDeleteObserved;
    q('#ob-slot-delete')?.classList.toggle('oboro-hidden', !observed);
    if (list.classList?.toggle) list.classList.toggle('oboro-hidden', !!observed);
    q('#ob-slot-back')?.classList.toggle('oboro-hidden', !!observed);
    if (observed) {
      if (titleEl) titleEl.textContent = 'セーブを削除しますか？';
      if (subEl) subEl.textContent = '';
      if (msgEl) msgEl.textContent = '';
      const job = heroClassLabel(heroClassOf(observed.save));
      q('#ob-slot-delete-target').textContent = `${observed.label}：${job}`;
      return true;
    }
    if (mode === 'manage') {
      if (titleEl) titleEl.textContent = 'セーブの管理';
      if (subEl) subEl.textContent = '削除するセーブ枠を選んでください。次の画面で確認します。';
    }
    if (mode !== 'manage' && titleEl) titleEl.textContent = mode === 'new' ? '新しく始める' : 'セーブを選ぶ';
    if (mode !== 'manage' && subEl) {
      subEl.textContent = mode === 'new'
        ? '空き枠を選ぶと職選択へ進みます。保存するまで何も書き込みません。'
        : '遊ぶセーブの枠を選んでください。';
    }
    const slots = this.slotStore?.listSlots?.() || [];
    list.innerHTML = '';
    const buttons = [];
    let selectableCount = 0;
    for (const slot of slots) {
      const canPick = mode === 'new' ? slot.status === 'empty' : slot.status === 'occupied';
      if (canPick) selectableCount += 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ob-slot-option';
      btn.dataset.slotId = String(slot.id);
      btn.disabled = !canPick;
      if (this.lastSlotId === slot.id && slot.status !== 'broken') btn.classList.add('last');

      const head = document.createElement('span');
      head.className = 'ob-slot-option-head';
      const label = document.createElement('span');
      label.className = 'ob-slot-option-label';
      label.textContent = slot.label;
      const badges = document.createElement('span');
      badges.className = 'ob-slot-badges';
      if (this.lastSlotId === slot.id && slot.status !== 'broken') {
        const last = document.createElement('span');
        last.className = 'ob-slot-badge last';
        last.textContent = '前回';
        badges.append(last);
      }
      const badge = document.createElement('span');
      badge.className = `ob-slot-badge ${slot.status}`;
      badge.textContent = slot.status === 'occupied' ? '保存あり' : slot.status === 'broken' ? '読込不可' : '空き';
      badges.append(badge);
      head.append(label, badges);
      btn.append(head);

      const meta = document.createElement('span');
      meta.className = 'ob-slot-option-meta';
      if (slot.status === 'occupied') {
        const job = heroClassLabel(heroClassOf(slot.save));
        meta.textContent = `${job} ・ 生存 ${slot.meta.battlesSurvived}戦 ・ 戦功 ${slot.meta.merit} ・ 制覇 ${slot.meta.clearedStages}/${STAGES.length}`;
        btn.append(meta);
        const savedAt = formatSavedAt(slot.updatedAt);
        if (savedAt) {
          const time = document.createElement('span');
          time.className = 'ob-slot-option-sub';
          time.textContent = `最終保存 ${savedAt}`;
          btn.append(time);
        }
      } else if (slot.status === 'broken') {
        meta.textContent = `読み込めません（${brokenReasonText(slot.reason)}）`;
        btn.append(meta);
      } else {
        meta.textContent = mode === 'new' ? '空き枠から新しく始める' : '空き枠';
        btn.append(meta);
      }

      btn.addEventListener('click', () => {
        sfx.click();
        if (mode === 'manage') this.showSlotDeletion(slot);
        else this.selectSlotCard(slot.id);
      });
      buttons.push(btn);
      list.append(btn);
    }
    buttons.forEach((btn, index) => {
      btn.addEventListener('keydown', (e) => {
        const delta = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.code];
        if (!delta || buttons.length === 0) return;
        e.preventDefault();
        let at = index;
        for (let step = 0; step < buttons.length; step++) {
          at = (at + delta + buttons.length) % buttons.length;
          if (!buttons[at].disabled) {
            buttons[at].focus?.();
            break;
          }
        }
      });
    });
    if (msgEl) {
      if (this.slotNotice) {
        msgEl.textContent = this.slotNotice;
      } else if (selectableCount === 0) {
        msgEl.textContent = mode === 'new' ? '新しく始められる枠がありません' : '読み込めるセーブがありません';
      } else {
        msgEl.textContent = '';
      }
    }
    return true;
  }

  selectSlotCard(slotId) {
    if (!this.slotDialogMode || this.isSlotSwitchLocked()) return false;
    const mode = this.slotDialogMode;
    if (mode === 'manage') return false;
    const descriptor = this.slotStore?.readSlot?.(slotId);
    if (!descriptor) {
      this.slotNotice = 'この枠は選べません';
      this.renderSlotDialog();
      return false;
    }
    if (mode === 'new') {
      if (descriptor.status === 'broken') {
        this.slotNotice = 'この枠は読み込めません';
        this.renderSlotDialog();
        return false;
      }
      if (descriptor.status !== 'empty') {
        this.slotNotice = 'この枠は使用中です';
        this.renderSlotDialog();
        return false;
      }
      // No save object / roster is created until the job is confirmed and saved.
      this.pendingNewSlotId = descriptor.id;
      this.pendingNewRosterSeed = 1 + Math.floor(Math.random() * 0x7ffffffe);
      this.slotDialogMode = null;
      this.slotNotice = '';
      this.el?.modalSlots?.classList?.add('oboro-hidden');
      this.needsJobPick = true;
      this.jobChoice = null;
      this.jobNotice = '';
      this.openJobPickerIfNeeded();
      return true;
    }
    if (descriptor.status === 'broken') {
      this.slotNotice = 'この枠は読み込めません';
      this.renderSlotDialog();
      return false;
    }
    if (descriptor.status !== 'occupied') {
      this.slotNotice = '空き枠は読み込めません';
      this.renderSlotDialog();
      return false;
    }
    const session = this.slotStore.createSession(descriptor);
    if (!session) {
      this.slotNotice = 'この枠は読み込めません';
      this.renderSlotDialog();
      return false;
    }
    this.slotSession = session;
    this.costumes?.clear();
    this.activeSlotId = descriptor.id;
    this.save = descriptor.save;
    this.needsJobPick = false;
    this.pendingNewSlotId = null;
    this.pendingNewRosterSeed = null;
    this.jobChoice = null;
    this.jobNotice = '';
    this.slotDialogMode = null;
    this.slotNotice = '';
    this.el?.modalSlots?.classList?.add('oboro-hidden');
    this.persistLastSlot(descriptor.id);
    this.syncActionButtons();
    this.showScreen('camp');
    return true;
  }

  // ---- はじめての職選択（新規セーブのみ。既存セーブは変更しない） ----
  syncActionButtons() {
    const def = heroClassDef(heroClassOf(this.save));
    const setBtn = (btn, icon, label) => {
      if (!btn) return;
      const ic = btn.querySelector?.('.ob-act-icon');
      const lb = btn.querySelector?.('.ob-act-label');
      if (ic) ic.textContent = icon;
      if (lb) lb.textContent = label;
      btn.setAttribute?.('aria-label', label);
    };
    const weapon = normalizeSoldierWeapon(this.save?.soldierWeapon);
    if (def.id === 'soldier' && weapon !== 'sword') setBtn(this.el?.btnSlash, def.primaryIcon, SOLDIER_WEAPONS[weapon].label);
    else setBtn(this.el?.btnSlash, def.primaryIcon, def.primaryLabel);
    const sacred = canUseSacredArrow(def.id, this.world?.stats);
    if (sacred) setBtn(this.el?.btnTalisman, '✧', '破魔矢');
    else setBtn(this.el?.btnTalisman, def.secondaryIcon, def.secondaryLabel);
    setBtn(this.el?.btnBarrier,def.utilityIcon||'🔔',def.utilityLabel||'結界');
    this.el?.btnBarrier?.classList?.toggle('ob-ninja-melee',def.id==='shinobi');
    this.el?.btnSlash?.setAttribute?.('title',def.id==='shinobi'?'移動中も近くの敵を自動で狙う。敵がいなければ進行方向へ投げる。':def.primaryLabel);
  }

  renderJobPicker() {
    const grid = this.container?.querySelector?.('#ob-job-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const id of HERO_CLASS_IDS) {
      const def = HERO_CLASSES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ob-job-option';
      btn.dataset.heroClass = id;
      btn.setAttribute('role', 'radio');
      btn.tabIndex = id === (this.jobChoice || HERO_CLASS_IDS[0]) ? 0 : -1;
      btn.addEventListener('keydown', (e) => {
        const delta = {ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1}[e.code];
        if (!delta) return;
        e.preventDefault();
        this.selectJobChoice(HERO_CLASS_IDS[(HERO_CLASS_IDS.indexOf(id) + delta + HERO_CLASS_IDS.length) % HERO_CLASS_IDS.length]);
      });
      btn.setAttribute('aria-checked', this.jobChoice === id ? 'true' : 'false');
      btn.classList.toggle('selected', this.jobChoice === id);
      const icon = document.createElement('span');
      icon.className = 'ob-job-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = def.primaryIcon;
      const name = document.createElement('span');
      name.className = 'ob-job-name';
      name.textContent = def.title && def.title !== def.label ? `${def.label}（${def.title}）` : def.label;
      const meta = document.createElement('span');
      meta.className = 'ob-job-meta';
      const starter = computePlayerStats(createInitialSave(id));
      meta.textContent = `${def.weaponLabel}・${def.primaryLabel} / HP ${starter.maxHp}・霊力 ${starter.maxSpirit}`;
      btn.append(icon, name, meta);
      btn.addEventListener('click', () => {
        sfx.click();
        this.selectJobChoice(id);
      });
      grid.append(btn);
    }
    const detail = this.container.querySelector('#ob-job-detail');
    if (detail) {
      const def = this.jobChoice ? HERO_CLASSES[this.jobChoice] : null;
      detail.textContent = def
        ? `${def.label}${def.title && def.title !== def.label ? `（${def.title}）` : ''}: ${def.blurb}`
        : '職を選ぶと説明が出ます。';
    }
    const confirm = this.container.querySelector('#ob-job-confirm');
    if (confirm) confirm.disabled = !this.jobChoice;
    const msg = this.container.querySelector('#ob-job-msg');
    if (msg) msg.textContent = this.jobNotice || '';
  }

  openJobPickerIfNeeded() {
    if (!this.needsJobPick) return false;
    this.renderJobPicker();
    const modal = this.el?.modalJob;
    if (!modal) return false;
    modal.classList.remove('oboro-hidden');
    const selected = this.container?.querySelector?.(`.ob-job-option[data-hero-class="${this.jobChoice || ''}"]`)
      || this.container?.querySelector?.('.ob-job-option');
    selected?.focus?.({ preventScroll: true });
    return true;
  }

  selectJobChoice(heroClassId) {
    if (!this.needsJobPick || !isHeroClassId(heroClassId)) return false;
    this.jobChoice = heroClassId;
    this.jobNotice = '';
    this.renderJobPicker();
    const selected = this.container?.querySelector?.(`.ob-job-option[data-hero-class="${heroClassId}"]`);
    selected?.focus?.({ preventScroll: true });
    return true;
  }

  onJobBack() {
    if (this.slotMutationPending) return false;
    if (this.pendingNewSlotId !== null && this.pendingNewSlotId !== undefined) {
      this.pendingNewSlotId = null;
      this.pendingNewRosterSeed = null;
      this.needsJobPick = false;
      this.jobChoice = null;
      this.jobNotice = '';
      this.el?.modalJob?.classList?.add('oboro-hidden');
      this.openSlotDialog('new', this.slotDialogTrigger || this.container?.querySelector?.('#ob-btn-new'));
      return;
    }
    this.exitToHub();
  }

  confirmJobChoice() {
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.confirmJobChoice());
    }
    if (!this.needsJobPick || !isHeroClassId(this.jobChoice)) return false;
    if (this.pendingNewSlotId !== null && this.pendingNewSlotId !== undefined && this.slotStore) {
      const targetSlotId = this.pendingNewSlotId;
      const nextSave = createInitialSave(this.jobChoice, this.pendingNewRosterSeed || 0);
      const res = this.useSlotWriteLock && !this.slotWriteLockHeld
        ? {ok:false,reason:'lock_unavailable'} : this.slotStore.commitNew(targetSlotId, nextSave);
      if (!res.ok) {
        const contested = res.reason === 'occupied' || res.reason === 'stale' || res.reason === 'broken';
        this.jobNotice = contested
          ? '保存に失敗しました（別のタブで枠が使われました。職はまだ決まっていません）'
          : '保存に失敗しました（職はまだ決まっていません）';
        this.renderJobPicker();
        return false;
      }
      this.save = res.session.save;
      this.slotSession = res.session;
      this.activeSlotId = targetSlotId;
      this.pendingNewSlotId = null;
      this.pendingNewRosterSeed = null;
      this.needsJobPick = false;
      this.jobNotice = '';
      this.jobChoice = null;
      this.el?.modalJob?.classList?.add('oboro-hidden');
      this.persistLastSlot(targetSlotId);
      if (this.world) {
        this.world.save = this.save;
        this.world.clearSlashTiming?.();
      }
      this.syncActionButtons();
      this.showScreen('camp');
      return true;
    }
    // Detached prototype/unit-test path.
    const nextSave = createInitialSave(this.jobChoice);
    const tx = commitCampTransaction(this.save, nextSave, (save) => storage.set(SAVE_KEY, save));
    if (!tx.ok) {
      this.jobNotice = '保存に失敗しました（職はまだ決まっていません）';
      this.renderJobPicker();
      return false;
    }
    this.save = tx.save;
    this.needsJobPick = false;
    this.jobNotice = '';
    this.jobChoice = null;
    this.el?.modalJob?.classList?.add('oboro-hidden');
    if (this.world) {
      this.world.save = this.save;
      this.world.clearSlashTiming?.();
    }
    this.syncActionButtons();
    this.container?.querySelector?.('#ob-btn-start')?.focus?.({ preventScroll: true });
    return true;
  }

  bindGlobalEvents() {
    this.addListener(window, 'resize', () => { this.resizeCanvas(); if (this.replaySession) this.drawReplay(); });
    this.addListener(window, 'blur', () => this.resetAllInputs());
    this.addListener(document, 'visibilitychange', () => {
      const hidden = document.hidden;
      if (hidden) {
        this.resetAllInputs();
        this.world?.clearSlashTiming?.();
      }
      // Hidden time does not count: freeze the active battle clock while the tab is away.
      if (this.world) this.world.visible = !hidden;
    });
    this.addListener(window, 'keydown', (e) => {
      if (this.slotDialogMode && this.el?.modalSlots && !this.el.modalSlots.classList.contains('oboro-hidden')) {
        if (e.code === 'Escape') { e.preventDefault(); this.closeSlotDialog(); return; }
        if (e.code === 'Tab') {
          const items = [...(this.el.modalSlots.querySelectorAll?.('button:not([disabled])') || [])].filter(b => b.tabIndex >= 0);
          if (items.length && ((e.shiftKey && document.activeElement === items[0]) || (!e.shiftKey && document.activeElement === items.at(-1)))) {
            e.preventDefault();
            (e.shiftKey ? items.at(-1) : items[0]).focus();
          }
        }
        return;
      }
      if (this.needsJobPick && this.el?.modalJob && !this.el.modalJob.classList.contains('oboro-hidden')) {
        if (e.code === 'Escape') { e.preventDefault(); this.onJobBack(); }
        if (e.code === 'Tab') {
          const items = [...this.el.modalJob.querySelectorAll('button:not([disabled])')].filter(b => b.tabIndex >= 0);
          if (items.length && ((e.shiftKey && document.activeElement === items[0]) || (!e.shiftKey && document.activeElement === items.at(-1)))) {
            e.preventDefault();
            (e.shiftKey ? items.at(-1) : items[0]).focus();
          }
        }
        return;
      }
      if (e.code === 'Escape' && this.peerDetail) {
        e.preventDefault();
        this.closePeerDetail();
        return;
      }
      if (!this.world || this.el.screens.battle.classList.contains('oboro-hidden')) return;
      const code = e.code;
      if (this.replaySession) {
        if (code === 'Escape') { e.preventDefault(); this.closeReplay(); }
        return;
      }
      if (!this.el.modalResult.classList.contains('oboro-hidden')) return;
      if (this.world.state === 'paused') {
        if (code === 'Escape') {
          e.preventDefault();
          if (this.abandonDestination) this.cancelAbandonConfirm();
          else this.onTogglePause();
        }
        return; // keep keyboard activation on focused pause/confirmation buttons
      }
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
      if (e.repeat) return; // keyboard autorepeat must never queue extra taps or rhythm edges
      this.syncKeyboardMovement();
      if (code === 'KeyJ' || code === 'Space') this.world.triggerSlash();
      else if (code === 'KeyK') this.world.triggerSecondary();
      else if (code === 'KeyL') this.world.triggerUtility();
      else if (code === 'KeyE') { if (!this.onOpenCage()) this.onEatUdon(); }
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.world.triggerDash();
    });
    this.addListener(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  resetAllInputs() {
    this.keys.clear();
    this.stickPointerId = null;
    this.el?.stickBase?.classList?.add('oboro-hidden');
    this.el?.stickHint?.classList?.remove('oboro-hidden');
    if (this.world) {
      this.world.input.mx = 0;
      this.world.input.my = 0;
      this.world.clearSlashTiming?.();
    }
  }

  syncKeyboardMovement(){
    if(!this.world?.input || this.stickPointerId!==null)return;
    const k=this.keys;
    this.world.input.mx=Number(k.has('KeyD')||k.has('ArrowRight'))-Number(k.has('KeyA')||k.has('ArrowLeft'));
    this.world.input.my=Number(k.has('KeyS')||k.has('ArrowDown'))-Number(k.has('KeyW')||k.has('ArrowUp'));
  }

  resizeCanvas() {
    if (!this.renderer || !this.container) return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.renderer.resize(rect.width, rect.height);
      if(this.world?.input){
        this.world.input.viewHalfW=Math.max(0,this.renderer.viewW/(2*this.renderer.scale)-12);
        this.world.input.viewHalfH=Math.max(0,this.renderer.viewH/(2*this.renderer.scale)-12);
      }
    }
  }

  showScreen(name) {
    if (!this.el?.screens) return;
    if (name !== 'camp') { this.closeTrainingPreview(false); this.closeRecruitBoard(false); this.closeSpecialization(false); }
    Object.entries(this.el.screens).forEach(([k, el]) => {
      el.classList.toggle('oboro-hidden', k !== name);
    });
    if (name === 'camp') {
      this.renderCamp();
    } else if (name === 'battle') {
      this.syncActionButtons();
      this.resizeCanvas();
    }
  }

  returnToTitle() {
    if (this.isSlotSwitchLocked()) return false;
    this.stopLoop();
    this.resetAllInputs();
    if (this.forgeRun?.rafId) cancelAnimationFrame(this.forgeRun.rafId);
    this.forgeRun = null;
    this.world = null;
    this.replayBuffer = null;
    this.replaySession = null;
    this.battleSlotId = null;
    this.costumes?.clear();
    this.slotSession = null;
    this.activeSlotId = null;
    this.pendingNewSlotId = null;
    this.pendingNewRosterSeed = null;
    this.needsJobPick = false;
    this.jobChoice = null;
    this.jobNotice = '';
    this.skillNotice = '';
    this.forgeNotice = '';
    this.recruitNotice = '';
    this.peerDetail = null;
    this.peerDetailNotice = '';
    this.slotDialogMode = null;
    this.slotNotice = '';
    this.lastSaveReason = null;
    for (const modal of [this.el?.modalPause, this.el?.modalResult, this.el?.modalDialogue,
      this.el?.modalForge, this.el?.modalJob, this.el?.modalPeer, this.el?.modalSlots]) {
      modal?.classList?.add('oboro-hidden');
    }
    this.save = null;
    this.showScreen('title');
    this.container?.querySelector?.('#ob-btn-new')?.focus?.({ preventScroll: true });
    return true;
  }

  openTrainingPreview(skill, trigger) {
    if (this.slotMutationPending || this.pendingBattleResult || this.trainingSelection
      || this.el?.screens?.camp?.classList.contains('oboro-hidden')) return;
    const preview = trainingPreview(this.save, skill.id);
    if (!preview) return;
    this.trainingSelection = { skillId: skill.id, name: skill.name, trigger,
      save: this.save, session: this.slotSession, slot: this.activeSlotId };
    this.renderTrainingPreview(preview, true);
    this.container.querySelector('#ob-training-dialog').showModal();
  }

  renderTrainingPreview(preview, resetScroll = false) {
    const { name, skillId } = this.trainingSelection;
    const q = (sel) => this.container.querySelector(sel);
    const title = q('#ob-training-title');
    const summary = q('#ob-training-summary');
    const scroll = q('.ob-training-scroll');
    const scrollTop = resetScroll ? 0 : scroll.scrollTop;
    const confirm = q('#ob-training-confirm');
    confirm.disabled = !preview;
    scroll.hidden = !preview;
    const rows = q('#ob-training-stats');
    if (!preview) {
      const level = this.save.skills[skillId];
      title.textContent = `${name} Lv${level}`;
      summary.textContent = level >= MAX_SKILL_LEVEL
        ? 'この鍛錬は上限に達しました。'
        : `鍛錬点が足りません（残り ${this.save.points}／必要 ${skillUpgradeCost(level)}）。`;
      rows.replaceChildren();
      q('#ob-training-cancel').focus({ preventScroll: true });
      return;
    }
    title.textContent = `${name} Lv${preview.level - 1} → ${preview.level}`;
    summary.textContent = `鍛錬点 ${preview.cost} 消費（${this.save.points} → ${preview.points}）`;
    rows.replaceChildren(...preview.rows.map(([label, before, after]) => {
      const row = document.createElement('tr');
      for (const [tag, value] of [['th', label], ['td', before], ['td', after]]) {
        const cell = document.createElement(tag);
        if (tag === 'th') cell.scope = 'row';
        cell.textContent = value;
        row.append(cell);
      }
      if (before !== after) row.className = 'changed';
      return row;
    }));
    scroll.scrollTop = scrollTop;
  }

  closeTrainingPreview(restoreFocus = true) {
    const selected = this.trainingSelection;
    if (!selected) return;
    this.trainingSelection = null;
    this.container.querySelector('#ob-training-dialog').close();
    if (restoreFocus) {
      const next = selected.trigger?.isConnected ? selected.trigger : this.container.querySelector(
        `[data-training-skill="${selected.skillId}"]:not([disabled])`);
      (next || this.container.querySelector('#ob-btn-camp-title'))?.focus?.({ preventScroll: true });
    }
  }

  confirmTrainingPreview() {
    const expected = this.trainingSelection;
    if (!expected || this.slotMutationPending) return false;
    return this.runSlotMutation(() => {
      if (this.trainingSelection !== expected) return false;
      if (this.save !== expected.save || this.activeSlotId !== expected.slot || this.slotSession !== expected.session
        || this.el?.screens?.camp?.classList.contains('oboro-hidden')) {
        this.closeTrainingPreview();
        this.skillNotice = '状態が変わりました。もう一度選んでください。';
        this.renderCamp();
        return false;
      }
      const preview = trainingPreview(this.save, expected.skillId);
      if (!preview) {
        this.renderTrainingPreview(null);
        return false;
      }
      const tx = commitCampTransaction(this.save, preview.save, (save) => this.saveToActiveSlot(save));
      if (!tx.ok) {
        this.skillNotice = this.saveFailureNotice('保存に失敗しました（鍛錬点は減っていません）');
        this.renderCamp();
        this.closeTrainingPreview();
        return false;
      }
      this.save = tx.save;
      this.skillNotice = '';
      if (this.world) this.world.save = this.save;
      this.trainingSelection = { ...expected, save: this.save, session: this.slotSession, slot: this.activeSlotId };
      this.renderCamp();
      this.renderTrainingPreview(trainingPreview(this.save, expected.skillId));
      sfx.click();
      return true;
    });
  }

  specializationTarget(ref) {
    return ref.type === 'peer' ? { type: 'peer', peerId: ref.id } : { type: 'hero' };
  }

  specializationDisplay(ref) {
    const options = specializationOptions(this.save, this.specializationTarget(ref)).map(option => ({
      ...option,
      label: option.name,
      detail: option.description,
    }));
    const current = options.find(option => option.selected);
    const master = current ? this.masteryDisplay(ref) : null;
    return { options, currentId: current?.id, currentLabel: current?.label,
      badgeLabel: master?.learned ? `${current.label}・奥義` : current?.label, master };
  }

  specializationSave(ref, id) {
    const result = chooseSpecialization(this.save, this.specializationTarget(ref), id);
    return result.ok ? result.save : null;
  }

  masteryDisplay(ref) {
    const option = secretArtOption(this.save, this.specializationTarget(ref));
    return option ? { ...option, learned: option.isMastered, cost: option.required, itemLabel: option.materialName } : null;
  }

  masterySave(ref, id) {
    const result = chooseSecretArt(this.save, this.specializationTarget(ref), id);
    return result.ok ? result.save : null;
  }

  specializationInCamp() {
    return Boolean(this.save && !this.world && !this.pendingBattleResult
      && !this.el?.screens?.camp?.classList.contains('oboro-hidden'));
  }

  openSpecialization(ref, trigger) {
    if (!this.specializationInCamp() || this.slotMutationPending || this.specializationView) return false;
    const display = this.specializationDisplay(ref);
    if (!display.options.length) return false;
    this.specializationView = { ref, trigger, choice: null, notice: '' };
    this.renderSpecialization();
    const dialog = this.container.querySelector('#ob-path-dialog');
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('#ob-path-close').focus();
    return true;
  }

  closeSpecialization(restore = true) {
    const view = this.specializationView;
    if (!view) return;
    this.specializationView = null;
    this.container.querySelector('#ob-path-dialog')?.close();
    if (restore && view.trigger?.isConnected) view.trigger.focus({ preventScroll: true });
  }

  renderSpecialization() {
    const view = this.specializationView;
    if (!view) return;
    const q = selector => this.container.querySelector(selector);
    const display = this.specializationDisplay(view.ref);
    const actor = view.ref.type === 'peer'
      ? this.save.roster.find(p => p.id === view.ref.id)?.name : '主人公';
    q('#ob-path-title').textContent = `${actor || '同僚'}・クラスアップ`;
    q('#ob-path-hint').textContent = display.currentLabel ? `現在の職：${display.currentLabel}` : '戦場で腕を磨き、次の職へ。';
    q('#ob-path-notice').textContent = view.notice;
    const list = q('#ob-path-list');
    const offset = list.scrollTop;
    const dialog = q('#ob-path-dialog');
    const dialogOffset = dialog.scrollTop;
    list.replaceChildren();
    const make = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    for (const option of display.options) {
      const card = document.createElement('section');
      card.className = 'ob-path-card';
      const title = make('h3', option.label);
      if (display.currentId === option.id) title.append('　習得済み');
      card.append(title, make('p', option.detail));
      if (!display.currentId) {
        const progress = make('p', `${option.progressLabel}：${Math.min(option.required, option.progress)}／${option.required}${option.eligible ? '　習得可能' : ''}`);
        progress.className = 'ob-path-progress';
        card.append(progress);
      }
      if (option.eligible && !display.currentId) {
        const button = make('button', `${option.label}を選ぶ…`);
        button.type = 'button';
        button.className = 'ob-btn ghost';
        button.dataset.pathId = option.id;
        button.addEventListener('click', () => this.selectSpecialization(option.id));
        card.append(button);
      }
      list.append(card);
    }
    const masterHost = q('#ob-path-master');
    masterHost.replaceChildren();
    const master = display.master;
    if (master) {
      masterHost.append(make('h3', `奥義：${master.name}`), make('p', master.description));
      const requirement = make('p', master.learned ? '習得済み' : `${master.itemLabel}：所持 ${master.count} ／ 必要 ${master.cost}`);
      requirement.className = 'ob-path-progress';
      masterHost.append(requirement);
      if (master.eligible && !master.learned) {
        const learn = make('button', '奥義を習得する…');
        learn.type = 'button';
        learn.className = 'ob-btn ghost';
        learn.id = 'ob-path-master-open';
        learn.addEventListener('click', () => this.selectSpecialization(master.id, 'master'));
        masterHost.append(learn);
      }
    } else if (!display.currentId) {
      masterHost.append(make('p', '奥義は、クラスアップの先にある。'));
    }
    masterHost.hidden = !master && Boolean(display.currentId);
    const box = q('#ob-path-confirm-box');
    box.hidden = !view.choice;
    if (view.choice) {
      const choice = view.choice;
      q('#ob-path-confirm').textContent = choice.kind === 'master' ? '印を使って習得' : 'この職に進む';
      q('#ob-path-confirm-text').textContent = choice.kind === 'master'
        ? `${choice.itemLabel}を${choice.cost}つ使い、奥義「${choice.label}」を習得します。`
        : `${choice.label}を習得します。あとから別の職には変更できません。`;
    }
    list.scrollTop = offset;
    dialog.scrollTop = dialogOffset;
  }

  selectSpecialization(id, kind = 'class') {
    const view = this.specializationView;
    if (!view || !this.specializationInCamp() || this.slotMutationPending) return false;
    const display = this.specializationDisplay(view.ref);
    const option = kind === 'master' ? display.master : display.options.find(item => item.id === id);
    if (kind === 'master'
      ? !(option?.id === id && option.eligible && !option.learned)
      : (!option?.eligible || display.currentId)) return false;
    view.choice = {
      id, kind, label: option.label || option.name, itemLabel: option.itemLabel, cost: option.cost,
      save: this.save, slot: this.activeSlotId, session: this.slotSession,
    };
    view.notice = '';
    this.renderSpecialization();
    this.container.querySelector('#ob-path-cancel').focus();
    return true;
  }

  cancelSpecializationChoice() {
    const view = this.specializationView;
    if (!view?.choice || this.slotMutationPending) return;
    const { id, kind } = view.choice;
    view.choice = null;
    this.renderSpecialization();
    const options = [...this.container.querySelectorAll('[data-path-id]')];
    ((kind === 'master' ? this.container.querySelector('#ob-path-master-open') : options.find(btn => btn.dataset.pathId === id))
      || this.container.querySelector('#ob-path-close')).focus();
  }

  async confirmSpecialization(button) {
    const view = this.specializationView;
    const choice = view?.choice;
    if (!choice || !this.specializationInCamp() || this.slotMutationPending) return false;
    if (button) button.disabled = true;
    const reject = message => {
      view.choice = null;
      view.notice = message;
      this.renderSpecialization();
      this.container.querySelector('#ob-path-close').focus();
      return false;
    };
    try {
      return await this.runSlotMutation(() => {
        if (this.specializationView !== view || view.choice !== choice || !this.specializationInCamp()) return false;
        if (choice.save !== this.save || choice.slot !== this.activeSlotId || choice.session !== this.slotSession) {
          return reject('状態が変わりました。もう一度選んでください。');
        }
        const mastering = choice.kind === 'master';
        const nextSave = mastering ? this.masterySave(view.ref, choice.id) : this.specializationSave(view.ref, choice.id);
        if (!nextSave) return reject(mastering ? '奥義はまだ習得できません。' : 'この職にはまだ進めません。');
        const tx = commitCampTransaction(this.save, nextSave, save => this.saveToActiveSlot(save));
        if (!tx.ok) return reject(this.saveFailureNotice(mastering
          ? '保存できませんでした。奥義と所持品は変わっていません。'
          : '保存できませんでした。職は変わっていません。'));
        this.save = tx.save;
        view.choice = null;
        view.notice = `${choice.label}を習得した。`;
        this.renderCamp();
        if (view.ref.type === 'peer') this.renderPeerDetail();
        this.renderSpecialization();
        this.container.querySelector('#ob-path-close').focus();
        sfx.click();
        return true;
      });
    } finally {
      if (button) button.disabled = false;
    }
  }

  changeSoldierWeapon(id) {
    if (!this.save || this.world || this.pendingBattleResult || this.el?.screens?.camp?.classList.contains('oboro-hidden')) return false;
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.changeSoldierWeapon(id));
    }
    const nextSave = chooseSoldierWeapon(this.save, id);
    if (!nextSave) return false;
    const tx = commitCampTransaction(this.save, nextSave, save => this.saveToActiveSlot(save));
    if (tx.ok) this.save = tx.save;
    this.soldierWeaponNotice = tx.ok ? '' : this.saveFailureNotice('武器を変更できませんでした。');
    this.renderSoldierWeapons();
    if (tx.ok) {
      this.syncActionButtons();
      this.renderCamp();
    }
    return tx.ok;
  }

  renderSoldierWeapons() {
    const panel = this.container.querySelector('#ob-soldier-weapons');
    if (!panel) return;
    const soldier = heroClassOf(this.save) === 'soldier';
    panel.classList.toggle('oboro-hidden', !soldier);
    if (!soldier) return;
    const id = normalizeSoldierWeapon(this.save?.soldierWeapon);
    this.container.querySelector('#ob-soldier-weapon').value = id;
    this.container.querySelector('#ob-soldier-weapon-detail').textContent = SOLDIER_WEAPONS[id].hint;
    this.container.querySelector('#ob-soldier-weapon-notice').textContent = this.soldierWeaponNotice || '';
  }

  renderCamp() {
    this.renderSoldierWeapons();
    const stats = computePlayerStats(this.save);
    const nextRank = nextRankForProgress(this.save.battlesSurvived, this.save.merit);
    this.container.querySelector('#ob-rank-seal').textContent = stats.rank.title.slice(0, 1);
    this.container.querySelector('#ob-rank-title').textContent = stats.rank.title;
    this.container.querySelector('#ob-rank-meta').textContent = nextRank
      ? `生存 ${this.save.battlesSurvived}戦（撤退含む） ・ 累計戦功 ${this.save.merit} ・ 次 ${nextRank.title}（${nextRank.reqBattles}戦／戦功 ${nextRank.reqMerit}）`
      : `生存 ${this.save.battlesSurvived}戦 ・ 累計戦功 ${this.save.merit}（最高位）`;
    this.container.querySelector('#ob-points-pill').textContent = `鍛錬点 ${this.save.points}`;
    this.container.querySelector('#ob-materials-pill').textContent = `鍛冶くず ${normalizeMaterials(this.save.materials).forgeScrap}`;
    this.container.querySelector('#ob-bu-lv').textContent = stats.buLevel;
    this.container.querySelector('#ob-hou-lv').textContent = stats.houLevel;
    const heroClassKey = heroClassOf(this.save);
    const heroClassInfo = heroClassDef(heroClassKey);
    const heroPath = this.container.querySelector('#ob-hero-path-open');
    if (heroPath) {
      const path = this.specializationDisplay({ type: 'hero' });
      heroPath.textContent = path.badgeLabel || 'クラスアップ';
      heroPath.hidden = !path.options.length;
    }
    const briefAtk = heroClassKey === 'caster'
      ? `符 ${stats.talismanDmg}×${stats.talismanCount} / 結界 +${stats.barrierHeal}`
      : heroClassKey==='shinobi'
        ? `手裏剣 ${Math.round(stats.slashDmg*heroClassInfo.kit.primary.dmgMult)} / 近接 ${Math.round(stats.slashDmg*heroClassInfo.kit.utility.dmgMult)}`
        : heroClassKey === 'soldier' && normalizeSoldierWeapon(this.save.soldierWeapon) !== 'sword'
          ? `${SOLDIER_WEAPONS[this.save.soldierWeapon].label} ${Math.round(stats.slashDmg * SOLDIER_WEAPONS[this.save.soldierWeapon].damageMult)}`
          : `${heroClassInfo.primaryLabel} ${stats.slashDmg} / 符 ${stats.talismanDmg}×${stats.talismanCount}`;
    this.container.querySelector('#ob-stats-brief').textContent = `${heroClassInfo.label} ・ HP ${stats.maxHp} / ${briefAtk}` + (stats.guard > 0 ? ' / 防 '+(stats.guard*100).toFixed(1)+'%' : '') + (heroClassKey === 'soldier' ? ' / ガード Lv' + masteryLevel(this.save.guardMastery) + '（' + Math.round((1 - autoGuardDamageMult(this.save.guardMastery)) * 100) + '%軽減）' : '') + ' / 自然治癒 Lv' + masteryLevel(this.save.recoveryMastery);

    const hTag = this.container.querySelector('#ob-harmony-tag');
    const archer = heroClassKey === 'archer';
    const sacred = canUseSacredArrow(heroClassKey, stats);
    hTag.textContent = stats.harmony.label + (sacred ? '・破魔矢' : '');
    hTag.title = archer ? '法が武を3以上上回ると、霊力を使って破魔矢を撃てる。' : '';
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
        btn.dataset.trainingSkill = s.id;
        btn.addEventListener('click', () => this.openTrainingPreview(s, btn));
        host.appendChild(btn);
      }
    };
    buildSkills(BU_SKILLS, '#ob-bu-skills');
    buildSkills(HOU_SKILLS, '#ob-hou-skills');
    const skillMsg = this.container.querySelector('#ob-skill-msg');
    if (skillMsg) skillMsg.textContent = this.skillNotice || '';

    // 同僚名簿（生き残りのみ表示・戦死累計）
    this.container.querySelector('#ob-fallen-count').textContent = `累計戦死 ${this.save.fallenCount || 0}名`;
    const rHost = this.container.querySelector('#ob-roster-grid');
    rHost.innerHTML = '';
    for (const p of this.save.roster || []) {
      const specialty = peerSoldierSpecialty(p);
      const sk = allySkillProfile({ isPeer: true, survived: p.survived, weapon: p.weapon, soldierWeapon: specialty });
      const healLv = masteryLevel(p.mastery?.heal);
      const trapLv = masteryLevel(p.mastery?.trap);
      const guardLv = masteryLevel(p.guardMastery);
      const card = document.createElement('button');
      card.type = 'button';
      card.dataset.peerId = p.id;
      card.className = `ob-peer-chip ${p.survived >= 3 ? 'veteran' : ''}`;
      card.setAttribute('aria-haspopup', 'dialog');
      const title = document.createElement('div');
      title.className = 'ob-peer-name';
      title.append(`${weaponIcon(specialty || p.weapon)} `);
      const badge = (text, cls) => {
        if (!text) return;
        const el = document.createElement('span');
        el.className = cls;
        el.textContent = text;
        title.append(el);
      };
      badge(p.epithet, 'ob-epithet');
      title.append(p.name);
      badge(this.specializationDisplay({ type: 'peer', id: p.id }).badgeLabel || sk?.shortTag, 'ob-peer-skill');
      badge(healLv ? `癒${healLv}` : '', 'ob-peer-mastery');
      badge(trapLv ? `罠${trapLv}` : '', 'ob-peer-mastery');
      badge(guardLv ? '護' + guardLv : '', 'ob-peer-mastery');
      const meta = document.createElement('div');
      meta.className = 'ob-peer-meta';
      const specialtyName = specialty === 'axe' ? '斧・' : specialty === 'hammer' ? 'ハンマー・' : '';
      meta.textContent = `${specialtyName}生${p.survived}戦 ・ 討${p.kills}`;
      card.append(title, meta);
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
      card.addEventListener('click', () => {
        sfx.click();
        this.openPeerDetail({ type: 'peer', id: p.id }, card);
      });
      rHost.appendChild(card);
    }

    this.renderRecruitBoard();

    // 平安地図（5拠点・昼夜で危険と証言が変化）
    const story = this.save.story || { timeOfDay: 'day', unlockedNodes: ['katsura'], clues: [], seenScenes: [], flags: {}, endingsSeen: [] };
    const isNight = story.timeOfDay === 'night';
    const timeBtn = this.container.querySelector('#ob-btn-time');
    if (timeBtn) {
      timeBtn.textContent = isNight ? '🌙 夜' : '☀️ 昼';
      timeBtn.classList.toggle('night', isNight);
    }
    const jrnBtn = this.container.querySelector('#ob-btn-journal');
    if (jrnBtn) jrnBtn.textContent = `📜 ${story.clues.length}/${Object.keys(CLUES).length}`;
    this.container.querySelector('#ob-clear-count').textContent = isNight ? '🌙 夜の気配（法力・探索）' : '☀️ 昼の気配（武力・聞込）';
    const list = this.container.querySelector('#ob-stage-list');
    list.innerHTML = '';
    for (const node of MAP_NODES) {
      const unlocked = story.unlockedNodes.includes(node.id);
      const cleared = this.save.clearedStages.includes(node.stageId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.nodeId = node.id;
      btn.className = `ob-stage-card ${cleared ? 'cleared' : ''} ${isNight ? 'night' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <div>
          <div class="ob-stage-code">【${node.code}】${cleared ? ' 合戦制覇済' : unlocked ? ' 探索可' : ''}</div>
          <div class="ob-stage-name">${node.name}</div>
          <div class="ob-stage-sub">${node.sub}</div>
        </div>
        <span class="ob-stage-badge ${isNight ? '' : 'human'}">${unlocked ? (isNight ? node.nightLabel : node.dayLabel) : '未到達'}</span>
      `;
      btn.addEventListener('click', () => {
        if (!unlocked) return;
        unlockSfx();
        sfx.click();
        this.openLocation(node.id);
      });
      list.appendChild(btn);
    }

    this.renderForge();
  }

  commitStorySave(nextSave, expected = this.save) {
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.commitStorySave(nextSave, expected));
    }
    if (this.save !== expected) {
      this.skillNotice = this.saveFailureNotice('ほかの変更が先に保存されました。もう一度選んでください。');
      return false;
    }
    const tx = commitCampTransaction(this.save, nextSave, (save) => this.saveToActiveSlot(save));
    if (!tx.ok) {
      this.skillNotice = this.saveFailureNotice('保存に失敗しました（進行状態は変わっていません）');
      return false;
    }
    this.save = tx.save;
    if (this.world) this.world.save = this.save;
    return true;
  }

  toggleTimeOfDay() {
    if (!this.save || this.world || this.pendingBattleResult) return false;
    sfx.click();
    const cur = this.save.story || { timeOfDay: 'day', unlockedNodes: ['katsura'], clues: [], seenScenes: [], flags: {}, endingsSeen: [] };
    const nextTime = cur.timeOfDay === 'night' ? 'day' : 'night';
    const nextSave = { ...this.save, story: { ...cur, timeOfDay: nextTime } };
    const res = this.commitStorySave(nextSave);
    if (res && typeof res.then === 'function') {
      return res.then(ok => { this.renderCamp(); return ok; });
    }
    this.renderCamp();
    return res;
  }

  openLocation(nodeId) {
    const node = MAP_NODES.find(n => n.id === nodeId);
    if (!node || !this.save) return;
    this.activeNodeId = nodeId;
    const tod = this.save.story?.timeOfDay || 'day';
    const scene = getLocationScene(nodeId, tod, this.save);

    const showExploreModal = () => {
      const expTime = this.container.querySelector('#ob-exp-time');
      const expTitle = this.container.querySelector('#ob-exp-title');
      const expAmb = this.container.querySelector('#ob-exp-ambient');
      const host = this.container.querySelector('#ob-exp-actions');
      if (expTime) expTime.textContent = tod === 'night' ? '🌙 夜' : '☀️ 昼';
      if (expTitle) expTitle.textContent = scene.title;
      const close = this.container.querySelector('#ob-exp-close');
      if (close) close.textContent = '閉じる';
      if (expAmb) expAmb.textContent = scene.ambient;
      if (!host) return;
      host.innerHTML = '';
      for (const act of scene.actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ob-exp-btn ${act.kind === 'battle' ? 'battle' : act.kind === 'ending' ? 'ending' : ''}`;
        b.innerHTML = `<div class="ob-exp-btn-main">${act.label}</div><div class="ob-exp-btn-sub">${act.sub || ''}</div>`;
        b.addEventListener('click', () => {
          sfx.click();
          this.el.modalExplore?.classList.add('oboro-hidden');
          this.handleLocationAction(node, tod, act);
        });
        host.appendChild(b);
      }
      this.el.modalExplore?.classList.remove('oboro-hidden');
    };

    const flags = this.save.story?.flags || {};
    const variant = nodeId === 'katsura' && tod === 'day' && flags.katsuraVisited ? 'return'
      : nodeId === 'kaji' && flags.burnedFurnace ? 'burned'
      : nodeId === 'kaji' && flags.furnacePurified ? 'purified'
      : nodeId === 'oborokyo' && ((this.save.story?.clues.length || 0) >= 5 ||
        (flags.furnacePurified && flags.mioConfessed)) ? 'revealed' : '';
    const sceneKey = `${nodeId}_${tod}${variant ? '_' + variant : ''}`;
    const seenScenes = this.save.story?.seenScenes || [];
    if (!seenScenes.includes(sceneKey) && scene.lines?.length) {
      const currentSlot = this.activeSlotId, currentSession = this.slotSession;
      this.playDialogue(scene.lines, () => {
        if (!this.save || this.activeNodeId !== nodeId ||
            this.activeSlotId !== currentSlot || this.slotSession !== currentSession) return;
        const saved = this.commitStorySave(applyStoryAction(this.save, { sceneId: sceneKey }));
        if (saved && typeof saved.then === 'function') saved.then(showExploreModal);
        else showExploreModal();
      }, '次へ');
    } else {
      showExploreModal();
    }
  }

  handleLocationAction(node, tod, act) {
    // Survival can open the road. Victory alone earns battle flags and clues.
    if (act.kind === 'battle') {
      if (!this.save || this.world || this.pendingBattleResult) return false;
      this.startStage(node.stageId, {
        nodeId: node.id,
        timeOfDay: tod,
        clearAction: { ...act, wonAt: node.id, unlockNode: act.unlockNode || node.nextNodeId },
        isFinal: Boolean(act.isFinal),
      });
      return true;
    }
    if (!this.save || this.world || this.pendingBattleResult) return false;
    if (act.kind === 'puzzle') return this.openLocationPuzzle(node, tod, act);
    if (act.kind === 'ending') return this.showEnding(evaluateEnding(this.save, act.stance));
    const previousSave = this.save;
    const nextSave = applyStoryAction(previousSave, { ...act, receiptKey: `story:${node.id}:${tod}:${act.id}` });
    const runNext = (ok) => {
      if (!ok) {
        this.renderCamp();
        return;
      }
      const outcome = getStoryActionOutcome(previousSave, this.save, act);
      this.renderCamp();
      const showOutcome = () => this.showLocationOutcome(node, tod, outcome);
      if (act.resultLines?.length) this.playDialogue(act.resultLines, showOutcome, '覚え書きへ');
      else showOutcome();
    };
    const saved = this.commitStorySave(nextSave);
    if (saved && typeof saved.then === 'function') saved.then(runNext);
    else runNext(saved);
  }

  openLocationPuzzle(node, tod, act) {
    const modal = this.el.modalExplore;
    if (!modal || !this.save) return false;
    const slot = this.activeSlotId, session = this.slotSession;
    modal.querySelector('#ob-exp-title').textContent = '関への潜入';
    modal.querySelector('#ob-exp-close').textContent = '引き返す';
    const host = modal.querySelector('#ob-exp-actions');
    host.replaceChildren();
    modal.classList.remove('oboro-hidden');
    showGatePuzzle(modal.querySelector('#ob-exp-ambient'), () => {
      if (!this.save || this.activeSlotId !== slot || this.slotSession !== session ||
          this.activeNodeId !== node.id || (this.save.story?.timeOfDay || 'day') !== tod ||
          modal.classList.contains('oboro-hidden')) return;
      modal.classList.add('oboro-hidden');
      this.handleLocationAction(node, tod, { ...act, kind: 'story' });
    });
    return true;
  }

  showLocationOutcome(node, tod, outcome) {
    const modal = this.el.modalExplore;
    if (!modal) return;
    modal.querySelector('#ob-exp-time').textContent = `${node.name}・${tod === 'night' ? '夜' : '昼'}`;
    modal.querySelector('#ob-exp-title').textContent = '旅の覚え書き';
    modal.querySelector('#ob-exp-close').textContent = '地図へ';
    const ambient = modal.querySelector('#ob-exp-ambient');
    const entries = [];
    const append = (tag, cls, text) => {
      const item = document.createElement(tag);
      item.className = cls;
      if (text) item.textContent = text;
      entries.push(item);
      return item;
    };
    for (const note of outcome.notes) append('p', 'ob-story-note', note);
    for (const clue of outcome.clues) {
      if (!clue.fresh) {
        append('p', 'ob-story-note', `証言帳に記した話：${clue.title}`);
        continue;
      }
      append('p', 'ob-story-note-title', `証言帳に追記：${clue.title}`);
      append('p', 'ob-story-note ob-story-note-excerpt', clue.text);
    }
    if (!outcome.clues.length) append('p', 'ob-story-note', '新たに書き留める証言はなかった。');
    if (outcome.destination) {
      append('p', 'ob-story-note-title', outcome.newRoad
        ? `${outcome.destination.name}への道が開けた。`
        : `${outcome.destination.name}へは、もう道が通じている。`);
    }
    if (outcome.merit || outcome.points) {
      const tally = [outcome.merit && `戦功 ＋${outcome.merit}`, outcome.points && `修練点 ＋${outcome.points}`].filter(Boolean);
      append('p', 'ob-story-note', tally.join('　'));
    }
    ambient.replaceChildren(...entries);

    const host = modal.querySelector('#ob-exp-actions');
    host.replaceChildren();
    if (outcome.destination) {
      const onward = document.createElement('button');
      onward.type = 'button';
      onward.className = 'ob-exp-btn ob-exp-btn-main';
      onward.textContent = `${outcome.destination.name}へ向かう`;
      onward.addEventListener('click', () => {
        sfx.click();
        modal.classList.add('oboro-hidden');
        this.openLocation(outcome.destination.id);
      }, { once: true });
      host.append(onward);
    }
    modal.classList.remove('oboro-hidden');
    const card = modal.querySelector('.ob-explore-card');
    card.scrollTop = 0;
    // Focus the heading, not the onward action, to avoid skipping the note with Enter.
    const title = modal.querySelector('#ob-exp-title');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }

  openJournal() {
    const story = this.save?.story || { clues: [], endingsSeen: [] };
    const totalClues = Object.keys(CLUES).length;
    const metaEl = this.container.querySelector('#ob-jrn-meta');
    if (metaEl) metaEl.textContent = `手がかり ${story.clues.length}/${totalClues} ・ 到達結末 ${story.endingsSeen.length}/${Object.keys(ENDINGS).length}`;
    const host = this.container.querySelector('#ob-jrn-list');
    if (!host) return;
    host.innerHTML = '';
    if (!story.clues.length) {
      host.innerHTML = `<div style="font-size:12px; color:#c8bca8; padding:10px 0;">まだ証言はない。昼と夜で各地を巡り、違和感を拾い集めよう。</div>`;
    } else {
      for (const cid of story.clues) {
        const c = CLUES[cid];
        if (!c) continue;
        const item = document.createElement('div');
        item.className = 'ob-journal-item';
        item.innerHTML = `<div class="ob-jrn-title">${c.title}<span>${c.source}</span></div><div class="ob-jrn-text">${c.text}</div>`;
        host.appendChild(item);
      }
    }
    this.el.modalJournal?.classList.remove('oboro-hidden');
  }

  showEnding(ending) {
    const cur = this.save.story || { timeOfDay: 'day', unlockedNodes: ['katsura'], clues: [], seenScenes: [], flags: {}, endingsSeen: [] };
    const seen = new Set(cur.endingsSeen || []);
    seen.add(ending.id);
    const nextSave = { ...this.save, story: { ...cur, endingsSeen: [...seen] } };
    const saved = (cur.endingsSeen || []).includes(ending.id) ? true : this.commitStorySave(nextSave);

    const codeEl = this.container.querySelector('#ob-end-code');
    const titleEl = this.container.querySelector('#ob-end-title');
    const bodyEl = this.container.querySelector('#ob-end-body');
    const seenEl = this.container.querySelector('#ob-end-seen');
    if (codeEl) codeEl.textContent = ending.code;
    if (titleEl) titleEl.textContent = ending.title;
    if (bodyEl) bodyEl.innerHTML = ending.lines.map(l => `<p>${l}</p>`).join('');
    const retry = this.container.querySelector('#ob-end-retry');
    if (retry) retry.hidden = true;
    if (seenEl) seenEl.textContent = '結末を記録中…';
    this.el.modalEnding?.classList.remove('oboro-hidden');
    const finish = ok => {
      if (titleEl?.textContent !== ending.title) return ok;
      const count = this.save?.story?.endingsSeen?.length || 0;
      if (seenEl) seenEl.textContent = ok
        ? `到達結末 ${count} / ${Object.keys(ENDINGS).length}`
        : this.saveFailureNotice('結末を保存できませんでした。');
      if (retry) {
        retry.hidden = ok;
        retry.onclick = ok ? null : () => {
          if (this.activeSlotId === slot && this.slotSession === session && this.save) this.showEnding(ending);
        };
      }
      return ok;
    };
    const slot = this.activeSlotId, session = this.slotSession;
    return saved && typeof saved.then === 'function' ? saved.then(finish) : finish(saved);
  }

  playDialogue(lines, onComplete, finalLabel = '出陣！') {
    this.activeDialogLines = lines || [];
    this.activeDialogIdx = 0;
    this.dialogAfterCallback = onComplete || null;
    this.dialogFinishLabel = finalLabel;
    if (!this.activeDialogLines.length) {
      this.finishDialogue();
      return;
    }
    this.el.modalDialogue?.classList.remove('oboro-hidden');
    this.renderDialogueLine();
  }

  openRecruitBoard() {
    const dialog = this.container.querySelector('#ob-recruit-dialog');
    if (dialog.open || this.slotMutationPending) return false;
    this.recruitCandidateId = null;
    dialog.showModal();
    this.renderRecruitBoard();
    return true;
  }

  closeRecruitBoard(focus = true) {
    const dialog = this.container?.querySelector?.('#ob-recruit-dialog');
    if (!dialog?.open) return false;
    this.cancelRareReroll(false);
    dialog.close();
    this.recruitCandidateId = null;
    if (focus) {
      const q = sel => this.container.querySelector(sel);
      (q('#ob-recruit-open')?.closest('.oboro-hidden') ? q('#ob-btn-camp-title') : q('#ob-recruit-open'))?.focus({preventScroll:true});
    }
    return true;
  }

  cancelRareReroll(focus = true) {
    if (!this.pendingRareReroll) return;
    this.pendingRareReroll = null;
    this.container.querySelector('#ob-recruit-discard').hidden = true;
    const layout = this.container.querySelector('.ob-recruit-layout');
    layout.inert = false;
    this.container.querySelector('#ob-recruit-hire').disabled = !this.recruitCandidateId;
    if (focus) layout.querySelector('.ob-recruit-draw')?.focus({preventScroll:true});
  }

  requestRecruitReroll(offer) {
    if (this.slotMutationPending || this.pendingRareReroll) return;
    const keep = offer.revealed === false ? [] : (offer.candidates || []).flatMap(cand =>
      rareRecruitStats(cand).map(({label,value}) => `${cand.name}（${label} ${value}）`));
    if (!keep.length) return this.drawRecruitOffer(offer.id, offer.draw ?? 0);
    this.pendingRareReroll = { id:offer.id, draw:offer.draw ?? 0 };
    const q = sel => this.container.querySelector(sel);
    q('#ob-recruit-discard-caption').textContent = `珍しい能力値の候補：${keep.join('、')}。引き直すと手放します。`;
    q('#ob-recruit-discard').hidden = false;
    q('.ob-recruit-layout').inert = true;
    q('#ob-recruit-hire').disabled = true;
    q('#ob-recruit-discard-cancel').focus({preventScroll:true});
  }

  renderRecruitComparison(cand) {
    const q = sel => this.container.querySelector(sel);
    const svg = q('#ob-recruit-radar'), rows = q('#ob-recruit-values');
    const hire = q('#ob-recruit-hire');
    const info = cand && peerDetailInfo(cand);
    q('#ob-recruit-name').textContent = cand ? cand.name : '候補を引くと能力を比較できます';
    q('#ob-recruit-specialty').textContent = info
      ? [info.roleLabel,info.weaponLabel,paintedFaceAge(cand.appearance) && paintedFaceAge(cand.appearance)+'歳',RECRUIT_STYLE_LABELS[cand.recruitStyle]].filter(Boolean).join(' ・ ') : '';
    setRecruitPortrait(q('#ob-recruit-face'), info?.portrait);
    const ref = cand && recruitRadarReference(cand);
    q('#ob-recruit-reference').textContent = ref
      ? `金：候補　青：同職の参考平均（通常抽選の固定サンプル ${ref.n}人）` : '';
    svg.replaceChildren();
    rows.replaceChildren();
    q('#ob-recruit-visuals').hidden = !cand;
    svg.hidden = !cand;
    q('#ob-recruit-table').hidden = !cand;
    const isReleased = this.save?.rescuedWarriors?.some(p=>p.id===cand?.id);
    const isReserve = this.save?.reserveOffer?.candidates?.some(p=>p.id===cand?.id) ||
      (isReleased && this.save.roster.length >= ROSTER_SIZE);
    const full = isReserve && (this.save.reserveRoster?.length || 0) >= RESERVE_LIMIT;
    const sameFace = !!cand && recruitFaceAlreadyOwned(this.save,cand);
    hire.disabled = !cand || full || sameFace;
    if (!cand) { hire.textContent = '採用する'; return; }
    hire.textContent = `${cand.name}を採用`;
    if (isReserve) hire.textContent = full ? "控えまで満員" : cand.name + "を控えに採用";
    if (sameFace) hire.textContent='同じ顔の隊員が在籍中';
    const values = recruitRadarValues(cand);
    const coords = ratios => ratios.map((ratio,i) => {
      const a = (i-1)*Math.PI/2, r=68*Math.min(1,Math.max(0,ratio));
      return `${88+Math.cos(a)*r},${88+Math.sin(a)*r}`;
    }).join(' ');
    const shape = (ratios, cls) => {
      const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
      poly.setAttribute('class',cls);
      poly.setAttribute('points',coords(ratios));
      svg.append(poly);
    };
    for (const mark of [.25,.5,.75,1]) shape([mark,mark,mark,mark],'grid');
    if (ref) shape(ref.means.map((x,i)=>x/RECRUIT_AXES[i].cap),'average');
    shape(values.map((x,i)=>x/RECRUIT_AXES[i].cap),'candidate');
    ['HP','攻','間合','頻度'].forEach((label,i)=>{
      const t=document.createElementNS('http://www.w3.org/2000/svg','text');
      t.setAttribute('x',[88,159,88,17][i]);
      t.setAttribute('y',[14,92,174,92][i]);
      t.textContent=label; svg.append(t);
    });
    RECRUIT_AXES.forEach(({label,short},i) => {
      const before=ref?.means[i], n=values[i], delta=before==null ? null : +(n-before).toFixed(1);
      const nums=[label, i===3?`${n.toFixed(1)}/10秒`:String(n), before==null?'—':before.toFixed(1),delta==null?'—':(delta>0?'+':'')+delta.toFixed(1)];
      const row=document.createElement('tr');
      nums.forEach((v,k)=>{
        const cell=document.createElement(k?'td':'th');
        if (k) cell.textContent=v;
        else {
          cell.scope='row';
          cell.setAttribute('aria-label',label);
          cell.title=label;
          const full=document.createElement('span'),compact=document.createElement('span');
          full.className='ob-recruit-axis-full'; full.textContent=label;
          compact.className='ob-recruit-axis-short'; compact.textContent=short;
          cell.append(full,compact);
        }
        row.append(cell);
      });
      rows.append(row);
    });
  }

  moveReserveToField(id, activeId) {
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.moveReserveToField(id,activeId));
    }
    const result = assignReserveToField(this.save,id,activeId);
    if (!result.ok) return false;
    const tx = commitCampTransaction(this.save,result.save,save=>this.saveToActiveSlot(save));
    this.reserveNotice = tx.ok ? '出撃編成を保存しました。' : this.saveFailureNotice('保存に失敗しました');
    if (tx.ok) { this.save=tx.save; if(this.world) this.world.save=this.save; }
    this.renderCamp();
    return tx.ok;
  }

  renderReserveRoster() {
    const box=this.container?.querySelector?.('#ob-reserve-box');
    if (!box) return;
    const stock=this.save.reserveRoster || [], active=this.save.roster || [];
    box.classList.toggle('oboro-hidden', !stock.length && !this.reserveNotice);
    const list=box.querySelector('#ob-reserve-list');
    box.querySelector('#ob-reserve-count').textContent=stock.length + ' / ' + RESERVE_LIMIT;
    box.querySelector('#ob-reserve-notice').textContent=this.reserveNotice || '';
    list.replaceChildren();
    for (const peer of stock) {
      const item=document.createElement('div'); item.className='ob-reserve-row';
      const name=document.createElement('span');
      name.textContent=peer.name + '・' + heroClassLabel(peerClassOf(peer));
      item.append(name);
      const select=document.createElement('select');
      select.setAttribute('aria-label',peer.name+'と交代する出撃兵');
      const full=active.length>=ROSTER_SIZE;
      select.append(new Option(full?'交代する兵を選ぶ':'空き枠に編入',''));
      for (const old of active) select.append(new Option(old.name,old.id));
      const button=document.createElement('button');
      button.className='ob-btn ghost'; button.type='button';
      button.textContent=full?'入れ替える':'出撃に入れる'; button.disabled=full;
      select.onchange=()=>{button.disabled=full&&!select.value;};
      button.onclick=()=>{ if (!this.slotMutationPending) this.moveReserveToField(peer.id,select.value||null); };
      item.append(select,button); list.append(item);
    }
  }

  renderRecruitBoard() {
    const box = this.container?.querySelector?.('#ob-recruit-box');
    if (!box) return;
    const roster = this.save.roster || [];
    this.renderReserveRoster?.();
    const reserveCount = this.save.reserveRoster?.length || 0;
    const released = this.save.rescuedWarriors || [];
    const ordinary = Array.isArray(this.save.recruitOffers) ? this.save.recruitOffers : [];
    const reserveTab = reserveCount < RESERVE_LIMIT ? (this.save.reserveOffer ||
      {id:RESERVE_DRAW_ID,candidates:[],revealed:false,draw:0}) : null;
    const offers = reserveTab ? [...ordinary,reserveTab] : ordinary.length ? ordinary :
      [{id:'released_only',candidates:[],revealed:true,draw:0}];
    const vacancies = Math.max(0, ROSTER_SIZE - roster.length);
    const listHost = this.container.querySelector('#ob-recruit-list');
    const countEl = this.container.querySelector('#ob-recruit-count');
    const msgEl = this.container.querySelector('#ob-recruit-msg');
    if (vacancies <= 0 && !reserveTab && !released.length) {
      box.classList.add('oboro-hidden');
      if (listHost) listHost.innerHTML = '';
      return;
    }
    box.classList.remove('oboro-hidden');
    if (countEl) countEl.textContent = '出撃の空き ' + vacancies + ' ｜ 控え ' + reserveCount + '/' + RESERVE_LIMIT;
    if (msgEl) msgEl.textContent = this.recruitNotice || '出撃は12名、控えは8名。候補は無料で引き直せます。救出した戦士は引き直しても残ります。';
    const campMsg = this.container.querySelector('#ob-recruit-camp-msg');
    if (campMsg) campMsg.textContent = this.recruitNotice || (released.length ? '救出した戦士 ' + released.length + '名が待機中' : '');
    if (!listHost || !this.container.querySelector('#ob-recruit-dialog')?.open) return;
    if (this.recruitNotice && msgEl) msgEl.textContent = this.recruitNotice;
    listHost.innerHTML = '';
    const index = Math.max(0, offers.findIndex(offer => offer.id === this.focusedVacancyId));
    const offer = offers[index];
    this.focusedVacancyId = offer.id;
    const picked = offer.revealed === false ? [] : (offer.candidates || []);
    const candidates = [...released,...picked];
    const selected = candidates.find(c => c.id === this.recruitCandidateId) || candidates[0] || null;
    this.recruitCandidateId = selected?.id || null;
    {

      const vacancy = document.createElement('div');
      vacancy.className = 'ob-recruit-vacancy';
      const label = document.createElement('div');
      label.className = 'ob-recruit-vac-label';
      label.textContent = `候補組 ${index + 1} / ${offers.length}`;
      if (offer.id === RESERVE_DRAW_ID) label.textContent = '控えを募集 ' + reserveCount + '/' + RESERVE_LIMIT;
      else if (offer.id === 'released_only') label.textContent = '救出した戦士';
      if (offers.length > 1) {
        const nav = document.createElement('div');
        nav.className = 'ob-recruit-nav';
        for (const [delta, text] of [[-1, '前の組'], [1, '次の組']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'ob-btn ghost';
          button.textContent = text;
          button.addEventListener('click', () => {
            this.focusedVacancyId = offers[(index + delta + offers.length) % offers.length].id;
            this.recruitCandidateId = null;
            this.renderRecruitBoard();
            listHost.querySelector('.ob-recruit-draw')?.focus({ preventScroll: true });
          });
          nav.append(button);
        }
        label.append(nav);
      }
      const draw = document.createElement('button');
      draw.type = 'button';
      draw.className = 'ob-btn ob-recruit-draw' + (offer.revealed === false ? ' gold' : ' ghost');
      draw.textContent = offer.revealed === false ? '候補を引く（無料）' : '引き直す（無料）';
      draw.addEventListener('click', () => this.requestRecruitReroll(offer));
      draw.hidden = offer.id === 'released_only';
      const cands = document.createElement('div');
      cands.className = 'ob-recruit-cands';
      for (const cand of candidates) {
        const info = peerDetailInfo(cand);
        if (!info) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ob-recruit-cand';
        btn.dataset.candidateId = cand.id;
        btn.setAttribute('aria-pressed', String(cand.id === this.recruitCandidateId));
        if (info.portrait) {
          const face = document.createElement('span');
          face.className = 'ob-recruit-portrait ob-cand-portrait';
          face.setAttribute('aria-hidden', 'true');
          setRecruitPortrait(face, info.portrait);
          btn.append(face);
          btn.classList.add('ob-with-portrait');
        }
        const main = document.createElement('span');
        main.className = 'ob-cand-main';
        const name = document.createElement('span');
        name.className = 'ob-cand-name';
        name.textContent = `${weaponIcon(peerSoldierSpecialty(cand) || cand.weapon)} ${cand.name}`;
        const meta = document.createElement('span');
        meta.className = 'ob-cand-meta';
        meta.textContent = [info.roleLabel,info.weaponLabel].filter((part,i,all) => all.indexOf(part)===i).join('・');
        const figures = document.createElement('span');
        figures.className = 'ob-cand-figures';
        figures.textContent = `　HP${info.hp.effective} 攻${info.atk.effective}`;
        meta.append(figures);
        const tags = document.createElement('span');
        tags.className = 'ob-cand-tags';
        tags.textContent = [RECRUIT_STYLE_LABELS[cand.recruitStyle], info.skill?.name, ...info.mastery.map(m => `${m.label}Lv${m.level}`)].filter(Boolean).join('・')
          || `生存${info.survived}戦${info.skillNote ? '・固有技なし' : ''}`;
        if (released.some(p=>p.id===cand.id)) {
          const badge=document.createElement('span'); badge.className='ob-rescued-badge';
          badge.textContent='救出した戦士';
          name.append(' ',badge);
        }
        main.append(name, meta, tags);
        btn.append(main);
        btn.addEventListener('click', () => {
          sfx.click();
          this.recruitCandidateId = cand.id;
          for (const card of cands.querySelectorAll('button')) card.setAttribute('aria-pressed', String(card === btn));
          this.renderRecruitComparison(cand);
        });
        cands.append(btn);
      }
      const controls = document.createElement('div');
      controls.className = 'ob-recruit-controls';
      controls.append(label, draw);
      vacancy.append(controls);
      if (cands.childElementCount > 0) vacancy.append(cands);
      listHost.append(vacancy);
    }
    this.renderRecruitComparison(selected);
  }

  resolvePeerDetail(ref = this.peerDetail) {
    if (!ref || !this.save) return null;
    if (ref.type === 'peer') {
      const peer = (this.save.roster || []).find(p => p && p.id === ref.id);
      return peer ? { kind: 'peer', unit: peer, offer: null } : null;
    }
    if (ref.type === 'candidate') {
      const rescued = this.save.rescuedWarriors?.find(p=>p.id===ref.id);
      if (rescued) return {kind:'candidate',unit:rescued,offer:null};
      const reserve = this.save.reserveOffer;
      const cadet = reserve?.candidates?.find(p=>p.id===ref.id);
      if (cadet) return {kind:'candidate',unit:cadet,offer:reserve};
      for (const offer of this.save.recruitOffers || []) {
        const candidate = (offer?.candidates || []).find(c => c && c.id === ref.id);
        if (candidate && offer.revealed !== false) return { kind: 'candidate', unit: candidate, offer };
      }
    }
    return null;
  }

  openPeerDetail(ref, trigger = null) {
    if (!this.resolvePeerDetail(ref)) return false;
    this.peerDetail = { ...ref };
    this.peerDetailNotice = '';
    if (trigger && typeof trigger.focus === 'function') this.peerDetailTrigger = trigger;
    return this.renderPeerDetail({ focus: true });
  }

  renderPeerDetail({ focus = false } = {}) {
    const resolved = this.resolvePeerDetail();
    if (!resolved) {
      if (this.peerDetail) {
        this.peerDetail = null;
        this.peerDetailNotice = '';
      }
      this.el?.modalPeer?.classList?.add('oboro-hidden');
      return false;
    }
    const titleEl = this.container?.querySelector?.('#ob-peer-title');
    if (!titleEl) return false;
    const q = (sel) => this.container.querySelector(sel);
    const { kind, unit, offer } = resolved;
    const info = peerDetailInfo(unit);
    if (!info) return false;
    this.el?.modalPeer?.classList?.remove('oboro-hidden');

    titleEl.textContent = `${kind === 'candidate' ? '補充候補・' : ''}${info.displayName}`;
    q('#ob-peer-sub').textContent = `${info.roleLabel}・${info.weaponLabel}　生存${info.survived}戦・討${info.kills}`;
    const pathButton = q('#ob-peer-path-open');
    if (pathButton) {
      const path = kind === 'peer' ? this.specializationDisplay({ type: 'peer', id: unit.id }) : null;
      pathButton.classList.toggle('oboro-hidden', !path?.options.length);
      pathButton.textContent = path?.badgeLabel || 'クラスアップ';
    }
    const portraitHost = q('#ob-peer-portrait');
    if (portraitHost) setRecruitPortrait(portraitHost, info.portrait);

    const makeLine = (host, cls, text) => {
      const line = document.createElement('div');
      line.className = cls;
      line.textContent = text;
      host.append(line);
      return line;
    };

    const statsHost = q('#ob-peer-stats');
    statsHost.innerHTML = '';
    if (info.aptitude) {
      const { bu, hou } = info.aptitude;
      const balance = document.createElement('div');
      balance.className = 'ob-peer-affinity';
      const label = hou - bu >= 3 ? '法寄り' : bu - hou >= 3 ? '武寄り' : '均衡';
      const text = document.createElement('div');
      text.className = 'ob-peer-affinity-label';
      text.textContent = `武 ${bu}　／　法 ${hou}　·　${label}`;
      const track = document.createElement('div');
      track.className = 'ob-balance-track';
      track.setAttribute('aria-hidden', 'true');
      const needle = document.createElement('div');
      needle.className = 'ob-balance-needle';
      needle.style.left = `${10 + hou / (bu + hou) * 80}%`;
      track.append(needle);
      balance.append(text, track);
      statsHost.append(balance);
    }
    const addStat = (label, value, note) => {
      const row = document.createElement('div');
      row.className = 'ob-peer-stat';
      const l = document.createElement('span');
      l.className = 'ob-peer-stat-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'ob-peer-stat-value';
      v.textContent = value;
      row.append(l, v);
      if (note) {
        const n = document.createElement('span');
        n.className = 'ob-peer-stat-note';
        n.textContent = note;
        row.append(n);
      }
      statsHost.append(row);
    };
    const hpParts = [`基礎 ${info.hp.base}`];
    if (info.hp.soldierBonus) hpParts.push(`兵士 +${info.hp.soldierBonus}`);
    if (info.hp.toughnessBonus) hpParts.push(`耐久 +${info.hp.toughnessBonus}`);
    if (info.hp.gearBonus) hpParts.push(`装備 +${info.hp.gearBonus}`);
    addStat(`HP（${info.hp.kind === 'base' ? '基礎' : '実効'}）`, String(info.hp.effective), hpParts.join('・'));
    const atkParts = [`基礎 ${info.atk.base}`];
    if (info.atk.gearBonus) atkParts.push(`装備 +${info.atk.gearBonus}`);
    addStat(`攻撃（${info.atk.kind === 'base' ? '基礎' : '実効'}）`, String(info.atk.effective), atkParts.join('・'));
    if (info.meleeGuard > info.guard) {
      addStat('近接ダメージ軽減', `-${(info.meleeGuard * 100).toFixed(1)}%`, '兵士の基礎防御と耐久・装備の合計（上限60%）');
    }
    if (info.guard > 0) addStat('物理被ダメージ軽減', `-${info.guardPercent}%`, '耐久と装備の合計（上限60%）');

    const skillsHost = q('#ob-peer-skills');
    skillsHost.innerHTML = '';
    makeLine(skillsHost, 'ob-peer-section-title', '固有技');
    if (info.skill) {
      makeLine(skillsHost, 'ob-peer-skill-name', info.skill.name);
      makeLine(skillsHost, 'ob-peer-skill-detail', info.skill.detail);
    } else {
      makeLine(skillsHost, 'ob-peer-skill-detail', info.skillNote || '固有技なし（通常攻撃のみ）');
    }
    if (info.abilities.length) {
      makeLine(skillsHost, 'ob-peer-section-title', '働き');
      for (const ability of info.abilities) makeLine(skillsHost, 'ob-peer-ability', `${ability.name}: ${ability.detail}`);
    }

    const extraHost = q('#ob-peer-extra');
    extraHost.innerHTML = '';
    if (info.mastery.length) {
      makeLine(extraHost, 'ob-peer-section-title', '習熟');
      for (const m of info.mastery) makeLine(extraHost, 'ob-peer-ability', `${m.label} Lv${m.level}（${m.points}）: ${m.detail}`);
    }
    if (kind === 'candidate' || info.gear.length) {
      makeLine(extraHost, 'ob-peer-section-title', '装備');
      if (!info.gear.length) makeLine(extraHost, 'ob-peer-ability', 'なし');
      for (const g of info.gear) makeLine(extraHost, 'ob-peer-ability', `${g.slotLabel} ${g.name}・${g.qualityLabel}：${g.effect}`);
    }
    makeLine(extraHost, 'ob-peer-growth', `成長: ${info.growthNote}`);

    const compareHost = q('#ob-peer-compare');
    compareHost.innerHTML = '';
    if (kind === 'candidate' && offer) {
      makeLine(compareHost, 'ob-peer-section-title', '同じ欠員の候補と比較');
      const list = document.createElement('div');
      list.className = 'ob-peer-compare-list';
      for (const cand of offer.candidates || []) {
        const ci = peerDetailInfo(cand);
        if (!ci) continue;
        const item = document.createElement('button');
        item.type = 'button';
        const current = cand.id === unit.id;
        item.className = `ob-compare-item${current ? ' current' : ''}`;
        item.disabled = current;
        item.textContent = `${current ? '表示中: ' : ''}${ci.name}（${ci.roleLabel}・${ci.weaponLabel}） HP${ci.hp.effective}／攻${ci.atk.effective}${ci.skill ? `／${ci.skill.name}` : ''}`;
        if (!current) {
          item.addEventListener('click', () => {
            sfx.click();
            this.openPeerDetail({ type: 'candidate', id: cand.id });
          });
        }
        list.append(item);
      }
      compareHost.append(list);
    }

    const recruitBtn = q('#ob-peer-recruit');
    if (recruitBtn) {
      const canRecruit = kind === 'candidate';
      recruitBtn.classList.toggle('oboro-hidden', !canRecruit);
      if (canRecruit) {
        recruitBtn.textContent = `この人物を採用（${heroClassLabel(peerClassOf(unit))}）`;
        recruitBtn.disabled = (this.save.roster || []).length >= ROSTER_SIZE;
      }
    }
    q('#ob-peer-msg').textContent = this.peerDetailNotice || '';
    if (focus) {
      const target = q('#ob-peer-scroll') || q('#ob-peer-close');
      target?.focus?.({ preventScroll: true });
    }
    return true;
  }

  onPeerRecruitClick() {
    const id = this.peerDetail?.type === 'candidate' ? this.peerDetail.id : null;
    if (!id) return false;
    return this.confirmRecruit(id);
  }

  drawRecruitOffer(vacancyId, expectedDraw) {
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.drawRecruitOffer(vacancyId, expectedDraw));
    }
    const result = drawRecruitCandidates(this.save, vacancyId, expectedDraw);
    if (!result.ok) return false;
    const tx = commitCampTransaction(this.save, result.save, (save) => this.saveToActiveSlot(save));
    if (!tx.ok) {
      this.recruitNotice = this.saveFailureNotice('保存に失敗しました（候補は変わっていません）');
      this.renderRecruitBoard();
      return false;
    }
    this.save = tx.save;
    if (this.world) this.world.save = this.save;
    this.recruitNotice = '候補3人の顔と能力を見比べて、1人を選べます。';
    this.recruitCandidateId = null;
    this.renderRecruitBoard();
    this.container?.querySelector?.('.ob-recruit-cand')?.focus({ preventScroll: true });
    sfx.click();
    return true;
  }

  confirmRecruit(candidateId) {
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.confirmRecruit(candidateId));
    }
    const res = selectRecruitCandidate(this.save, candidateId);
    if (!res.ok) {
      if (this.peerDetail?.type === 'candidate') {
        this.peerDetailNotice = res.reason === 'duplicate_face' ? '同じ顔の隊員が在籍中です' : res.reason === 'roster_full' ? '名簿がいっぱいです' : 'この候補はもう選べません';
        this.renderPeerDetail();
      }
      return false;
    }
    const tx = commitCampTransaction(this.save, res.save, (save) => this.saveToActiveSlot(save));
    if (!tx.ok) {
      this.peerDetailNotice = this.saveFailureNotice('保存に失敗しました（名簿は変わっていません）');
      this.recruitNotice = this.peerDetailNotice;
      this.renderPeerDetail();
      if (this.container?.querySelector?.('#ob-recruit-dialog')?.open) {
        this.renderRecruitBoard();
        this.container.querySelector('#ob-recruit-close')?.focus({preventScroll:true});
      }
      return false;
    }
    this.save = tx.save;
    if (this.world) this.world.save = this.save;
    sfx.click();
    const left = Math.max(0, ROSTER_SIZE - this.save.roster.length);
    this.recruitNotice = `${res.peer.name}（${heroClassLabel(peerClassOf(res.peer))}）を採用しました（残り欠員 ${left}名）`;
    if (res.toReserve) this.recruitNotice = res.peer.name + 'を控えに採用しました';
    if (this.container?.querySelector?.('#ob-recruit-dialog')?.open) {
      this.recruitCandidateId = null;
      this.renderCamp();
      if (!left && !res.toReserve && !(this.save.rescuedWarriors?.length)) this.closeRecruitBoard();
      this.container.querySelector('#ob-recruit-dialog[open] .ob-recruit-draw')?.focus({ preventScroll:true });
      return true;
    }
    this.peerDetailNotice = this.recruitNotice;
    this.peerDetail = { type: 'peer', id: res.peer.id };
    this.renderCamp();
    const newCard = [...(this.container?.querySelectorAll?.('.ob-peer-chip') || [])].find(card => card.dataset.peerId === res.peer.id);
    if (newCard) this.peerDetailTrigger = newCard;
    this.renderPeerDetail();
    return true;
  }

  closePeerDetail() {
    this.peerDetail = null;
    this.peerDetailNotice = '';
    this.el?.modalPeer?.classList?.add('oboro-hidden');
    const back = this.peerDetailTrigger;
    this.peerDetailTrigger = null;
    if (back && typeof back.focus === 'function' && back.isConnected !== false) {
      back.focus({ preventScroll: true });
    }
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
        const heroEligible = canEquipGear(itemId, { heroClass: heroClassOf(this.save) });
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ob-forge-recipe';
        btn.dataset.recipe = itemId;
        btn.disabled = !affordable || !!this.forgeRun;
        btn.innerHTML = `
          <span class="ob-forge-recipe-slot">${slot.label}</span>
          <span class="ob-forge-recipe-main">
            <b>${def.name}${heroEligible ? '' : ' <span class="ob-forge-other">他職用</span>'}</b>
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
    const tx = commitCampTransaction(this.save, nextSave, (save) => this.saveToActiveSlot(save));
    if (!tx.ok) {
      this.forgeNotice = tx.reason === 'write_failed'
        ? this.saveFailureNotice('保存に失敗しました（素材・装備は変わっていません）')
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
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.assignForgedGear(bagIndex, target, expected));
    }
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
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.finishForgeRun(grade, timedOut));
    }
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
    const tx = commitCampTransaction(this.save, next.save, (save) => this.saveToActiveSlot(save));
    if (!tx.ok) {
      sfx.click();
      this.forgeNotice = this.saveFailureNotice('保存に失敗しました（素材は減っていません）');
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

  startStage(stageId, meta = null) {
    if (this.slotMutationPending) return;
    if (this.pendingBattleResult) return;
    if (this.needsJobPick) { this.openJobPickerIfNeeded(); return; }
    this.battleSlotId = this.activeSlotId ?? null;
    this.activeBattleMeta = meta;
    this.appliedBattleResult = null;
    const baseStage = STAGES.find(s => s.id === stageId) || STAGES[0];
    const stage = meta?.timeOfDay ? buildStageForTime(baseStage, meta.timeOfDay) : baseStage;
    if (isNightParade(stage)) spriteBank.preloadParade();
    this.resetAllInputs();
    this.el.modalPause.classList.add('oboro-hidden');
    this.el.modalResult.classList.add('oboro-hidden');
    this.el.modalDialogue.classList.add('oboro-hidden');
    this.container.querySelector('#ob-res-ending')?.classList.add('oboro-hidden');

    this.replaySession = null;
    this.abandonDestination = null;
    this.replayBuffer = new BattleReplay();
    this.container.querySelector('#ob-res-replay').classList.add('oboro-hidden');
    const battle = new BattleWorld(stage, this.save, {
      meta,
      onFinish: (result) => { if (this.world === battle) this.onBattleFinish(result); },
    });
    this.world = battle;
    dressFormation(this.world, this.costumes);
    this.battleSpecializationLabel = this.specializationDisplay({ type: 'hero' }).currentLabel;
    this.world.visible = !document.hidden;
    this._retreatShown = null;
    const job = heroClassDef(heroClassOf(this.save)).id;
    this.slashHintTime = job === 'soldier' || job === 'shinobi' ? 4.5 : 0;
    if(this.el.slashHint)this.el.slashHint.textContent=job==='shinobi'?'移動しながら近くの敵を自動で狙う':'輪が光るところで追撃';
    this._slashCue = '';
    this.updateSlashCue(0);
    this.updateRetreatControl();
    this.renderer.bakedStageId = null;
    this.showScreen('battle');
    this.updateHUD(true);

    this.dialogAfterCallback = null;
    this.dialogFinishLabel = '出陣！';
    this.activeDialogLines = battleIntroForRole(stage, job);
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
    applySpeakerVisual(
      this.container.querySelector('#ob-dlg-img'),
      this.container.querySelector('#ob-dlg-seal'),
      line.speaker
    );
    this.container.querySelector('#ob-dlg-speaker').textContent = line.speaker;
    this.container.querySelector('#ob-dlg-text').textContent = line.text;
    const isLast = this.activeDialogIdx >= this.activeDialogLines.length - 1;
    this.container.querySelector('#ob-dlg-next').textContent = isLast ? (this.dialogFinishLabel || '出陣！') : '次へ';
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
    const cb = this.dialogAfterCallback;
    this.dialogAfterCallback = null;
    if (cb) cb();
    else this.world?.startPlaying();
  }

  renderPauseMenu() {
    if (this.world?.state !== 'paused') return;
    const q = selector => this.container.querySelector(selector);
    const available = this.world.updateRetreatAvailability();
    const counting = this.world.retreatTimer !== null;
    const button = q('#ob-pause-retreat');
    button.disabled = !counting && !available;
    button.textContent = counting ? '撤退を続ける' : '10秒撤退';
    q('#ob-pause-retreat-help').textContent = counting
      ? 'あと' + this.world.retreatTimer.toFixed(1) + '秒。戦闘に戻ると再開します。'
      : available
        ? '10秒持ちこたえると生存1戦。戦功と拾った素材を持ち帰れます。救助猶予が残っている味方と、撤退中に倒れて救助を待つ味方も搬送します。勝利報酬はありません。'
        : '自分の体力が35%以下、または戦える味方が半数未満になると選べます。';
    q('#ob-pause-actions').classList.toggle('oboro-hidden', !!this.abandonDestination);
    q('#ob-pause-confirm').classList.toggle('oboro-hidden', !this.abandonDestination);
  }

  onPauseRetreatClick() {
    const w = this.world;
    if (w?.state !== 'paused' || this.abandonDestination || this.pendingBattleResult || this.slotMutationPending) return false;
    if (w.retreatTimer === null && !w.updateRetreatAvailability()) return false;
    w.togglePause();
    if (w.retreatTimer === null && !w.requestRetreat()) {
      w.togglePause();
      this.renderPauseMenu();
      return false;
    }
    this.resetAllInputs();
    this.el.modalPause.classList.add('oboro-hidden');
    this.updateRetreatControl();
    sfx.click();
    return true;
  }

  showAbandonConfirm(destination) {
    if (this.world?.state !== 'paused' || this.pendingBattleResult || this.slotMutationPending) return false;
    if (destination !== 'camp' && destination !== 'hub') return false;
    this.abandonDestination = destination;
    this.container.querySelector('#ob-pause-abandon-confirm').textContent =
      destination === 'camp' ? '放棄して軍議へ' : '放棄して工房へ';
    this.renderPauseMenu();
    this.container.querySelector('#ob-pause-abandon-cancel').focus({preventScroll:true});
    return true;
  }

  cancelAbandonConfirm() {
    const destination = this.abandonDestination;
    this.abandonDestination = null;
    this.renderPauseMenu();
    if (destination) this.container.querySelector('#ob-pause-' + destination).focus({preventScroll:true});
  }

  confirmAbandon() {
    const destination = this.abandonDestination;
    if (!destination || this.world?.state !== 'paused' || this.pendingBattleResult || this.slotMutationPending) return false;
    this.abandonDestination = null;
    if (destination === 'camp') this.leaveBattleToCamp(true);
    else this.exitToHub(true);
    return true;
  }

  onTogglePause() {
    if (!this.world || this.world.state === 'intro' || this.world.state === 'victory' || this.world.state === 'defeat' || this.world.state === 'retreat') return;
    if (this.abandonDestination) { this.cancelAbandonConfirm(); return; }
    const st = this.world.togglePause();
    this.resetAllInputs();
    if (st === 'paused') {
      this.renderPauseMenu();
    }
    this.el.modalPause.classList.toggle('oboro-hidden', st !== 'paused');
    if (st === 'paused') this.container.querySelector('#ob-pause-resume').focus({preventScroll:true});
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

  onOpenCage() {
    if (this.replaySession || !this.world?.releaseCapturedWarrior?.()) return false;
    this.updatePrisonerControl();
    sfx.click();
    return true;
  }

  updatePrisonerControl() {
    const btn = this.container?.querySelector?.('#ob-open-cage');
    const cue = this.container?.querySelector?.('#ob-prisoner-cue');
    const w = this.world, cage = w?.capturedWarrior;
    const active = cage && cage.phase !== 'waiting' && Math.hypot(w.player.x-cage.x,w.player.y-cage.y) <= 330;
    const available = !this.replaySession && !!w?.prisonerReleaseAvailable?.();
    if (btn) {
      btn.classList.toggle('oboro-hidden',!available);
      btn.disabled = !available;
    }
    if (cue) {
      cue.classList.toggle('oboro-hidden', !active || !!this.replaySession);
      if (active) {
        const label = cage.phase === 'guarded' ? '捕らえられた戦士 ｜ 番兵あと' + cage.foesLeft + '体' :
          cage.phase === 'unlocked' ? '牢へ近づいて解放' : '戦士を解放 ｜ 勝利で補充候補へ';
        if (cue.textContent !== label) cue.textContent = label;
      }
    }
  }

  onEatUdon() {
    if (this.replaySession || !this.world?.eatUdon()) return false;
    this.updateUdonControl();
    return true;
  }

  updateUdonControl() {
    const enabled = !this.replaySession && !!this.world?.udonMealAvailable?.();
    const btn = this.el?.btnUdon;
    if (btn) {
      btn.classList.toggle('oboro-hidden', !enabled);
      btn.disabled = !enabled;
    }
  }

  updateRetreatControl() {
    this.updateUdonControl?.();
    this.updatePrisonerControl?.();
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
    // Pending settlements can only be retried via the explicit control.
    if (!result || this.pendingBattleResult || this.appliedBattleResult === result) return;
    this.saveBattleResult(result);
  }

  retryBattleSave() {
    if (this.pendingBattleResult) this.saveBattleResult(this.pendingBattleResult);
  }

  saveBattleResult(result) {
    if (!result || this.appliedBattleResult === result ||
      (this.pendingBattleResult && this.pendingBattleResult !== result)) return false;
    const canSettle = result.nextSave &&
      ((result.won === true && result.outcome === 'victory') ||
       (result.retreated === true && result.outcome === 'retreat'));
    if (!canSettle) {
      this.appliedBattleResult = result;
      this.renderBattleResult(result, { discarded: true });
      return false;
    }
    if (this.useSlotWriteLock && !this.slotMutationInside) {
      return this.runSlotMutation(() => this.saveBattleResult(result));
    }
    // 戦果は1回の書き込みで確定する。失敗時はセーブを進めず、欠員・補充も表示しない。
    const slotMismatch = !!(this.slotStore && this.battleSlotId !== null
      && this.activeSlotId !== this.battleSlotId);
    if (slotMismatch) this.lastSaveReason = 'stale';
    let nextBattleSave = result.nextSave;
    const meta = this.world?.meta;
    if (meta?.nodeId && result.won === true) {
      nextBattleSave = applyStoryAction(nextBattleSave, meta.clearAction ||
        { wonAt: meta.nodeId, unlockNode: meta.unlockNode, clues: meta.clues });
    } else if (meta?.nodeId && !meta.isFinal && result.outcome === 'retreat') {
      const nextRoad = meta.clearAction?.unlockNode || meta.unlockNode;
      if (MAP_NODES.some(node => node.id === nextRoad)) {
        nextBattleSave = applyStoryAction(nextBattleSave, { unlockNode: nextRoad });
      }
    }
    const tx = slotMismatch
      ? { ok: false, save: this.save, reason: 'write_failed' }
      : commitCampTransaction(this.save, nextBattleSave, (save) => this.saveToActiveSlot(save));
    const saveFailed = !tx.ok;
    const staleFailure = this.lastSaveReason === 'stale';
    if (saveFailed) {
      this.pendingBattleResult = result;
      globalThis.window?.addEventListener('beforeunload', this.warnUnsavedBattleResult);
    } else {
      this.pendingBattleResult = null;
      globalThis.window?.removeEventListener('beforeunload', this.warnUnsavedBattleResult);
      this.appliedBattleResult = result;
      this.save = tx.save;
      if (this.world) this.world.save = this.save;
      storage.setHighScore('oboro-risshi', this.save.merit);
    }
    this.renderBattleResult(result, { saveFailed, staleFailure });
    return !saveFailed;
  }

  renderBattleResult(result, { saveFailed = false, staleFailure = false, discarded = false } = {}) {
    const savedState = this.save;
    const retrySave = this.container.querySelector('#ob-res-save');
    retrySave.classList.toggle('oboro-hidden', !saveFailed);
    for (const selector of ['#ob-res-camp', '#ob-res-retry']) {
      const button = this.container.querySelector(selector);
      button.disabled = saveFailed;
      button.classList.toggle('oboro-hidden', saveFailed);
    }
    this.resetAllInputs();

    const titleEl = this.container.querySelector('#ob-res-title');
    const retreat = !discarded && result.outcome === 'retreat';
    const won = !discarded && result.won === true;
    titleEl.textContent = won ? '生還' : retreat ? '撤退成功' : result.retreatFailed ? '討死・撤退失敗' : '討死';
    titleEl.className = `ob-result-title ${won ? 'win' : retreat ? 'retreat' : 'lose'}`;
    this.updateRetreatControl();

    const promEl = this.container.querySelector('#ob-res-promote');
    if (!discarded && !saveFailed && result.promoted) {
      promEl.textContent = `昇進！ ${result.prevRank.title} → ${result.nextRank.title}`;
      promEl.classList.remove('oboro-hidden');
    } else {
      promEl.classList.add('oboro-hidden');
    }

    this.container.querySelector('#ob-res-kills').textContent = `${result.kills}`;
    this.container.querySelector('#ob-res-merit').textContent = `+${discarded ? 0 : result.earnedMerit}`;
    const line = this.container.querySelector('#ob-res-class-merit');
    if (line) {
      const rows = discarded ? [] : result.meritBreakdown || [];
      line.replaceChildren();
      line.textContent = '';
      for (const row of rows) {
        const item = document.createElement('div');
        item.className = 'ob-merit-row';
        const label = document.createElement('span');
        label.textContent = row.label;
        const points = document.createElement('b');
        points.textContent = '+' + row.points;
        item.append(label, points);
        line.append(item);
      }
      const noPersonalMerit = !discarded && !(result.earnedMerit > 0);
      if (noPersonalMerit) line.textContent = '部隊の戦果は別集計';
      line.classList.toggle('oboro-hidden', !rows.length && !noPersonalMerit);
    }
    this.container.querySelector('#ob-res-combo').textContent = `${result.maxCombo}`;
    this.container.querySelector('#ob-res-pts').textContent = `+${discarded ? 0 : result.earnedPoints}`;

    const casEl = this.container.querySelector('#ob-res-casualties');
    const dead = result.deadPeers || [];
    const survCount = (result.survivedPeers || []).length;
    const vacancies = Math.max(0, ROSTER_SIZE - (savedState?.roster?.length || 0));
    casEl.replaceChildren();
    if (discarded) {
      const note = document.createElement('div');
      note.textContent = '戦果は保存されません。戦功・素材・仲間の状態は最後のセーブに戻ります。';
      note.setAttribute('role', 'status');
      casEl.append(note);
    } else {
      const line = (text, color, weight = '') => {
        const row = document.createElement('div');
        row.textContent = text;
        row.style.color = color;
        if (weight) row.style.fontWeight = weight;
        casEl.append(row);
        return row;
      };
      if (saveFailed) {
        const warning = line(staleFailure
          ? '保存に失敗しました（別のタブで更新されています。戦果はまだ保存されていません）。画面を閉じずに再試行してください。'
          : '保存に失敗しました（戦果はまだ保存されていません）。画面を閉じずに再試行してください。', '#fca5a5', '800');
        warning.setAttribute('role', 'alert');
      }
      if (!saveFailed) {
        line('生存 +1戦', '#fde68a', '800');
        const gains = [result.heroToughnessEarned > 0 ? '耐久 +' + result.heroToughnessEarned : '',
          result.heroGuardMasteryEarned > 0 ? 'ガード習熟 +' + result.heroGuardMasteryEarned : '',
          result.heroRecoveryMasteryEarned > 0 ? '自然治癒習熟 +' + result.heroRecoveryMasteryEarned : ''].filter(Boolean);
        if (gains.length) line(gains.join(' ・ '), '#9ae6df');
        const beforeRoads = result.nextSave?.story?.unlockedNodes || [];
        const opened = MAP_NODES.find(node => savedState?.story?.unlockedNodes?.includes(node.id)
          && !beforeRoads.includes(node.id));
        if (opened) line(opened.name + 'への道が開いた', '#9ae6df');
      }
      if (dead.length) line(`戦死: ${dead.map(d => `${d.epithet || ''}${d.name}`).join('・')}`, '#fda4af', '800');
      else line('同僚の戦死者なし', '#86efac');
      const vacancyText = !saveFailed && vacancies > 0 ? `（欠員 ${vacancies}名・軍議で補充を選択）` : '';
      if (retreat && !saveFailed && result.retreatRecoveredPeers > 0) {
        const names = result.retreatRecoveredNames?.join('・');
        line(`負傷した味方を搬送: ${result.retreatRecoveredPeers}人${names ? `（${names}）` : ''}`, '#9ae6df');
      }
      const count = line(`${retreat ? '同行' : '生還・成長'}: ${survCount}名${vacancyText}`, '#d6cbb8');
      count.style.fontSize = '11px';
      count.style.marginTop = '2px';
    }
    casEl.classList.remove('oboro-hidden');

    const lootEl = this.container.querySelector('#ob-res-loot');
    const picked = normalizeMaterials(discarded ? null : result.lootPicked);
    const pickedTotal = Object.values(picked).reduce((a, b) => a + b, 0);
    if (pickedTotal > 0) {
      const held = normalizeMaterials(savedState?.materials);
      const parts = Object.entries(picked).filter(([, n]) => n > 0)
        .map(([id, n]) => `${MATERIAL_LABELS[id] || id} +${n}（所持 ${held[id] ?? 0}）`);
      lootEl.textContent = `回収: ${parts.join(' / ')}`;
      lootEl.classList.remove('oboro-hidden');
    } else if (!discarded && !saveFailed) {
      lootEl.textContent = '鍛冶くず：敵が落とした素材に近づくと回収できます。';
      lootEl.classList.remove('oboro-hidden');
    } else {
      lootEl.classList.add('oboro-hidden');
    }

    const rescueResult = this.container.querySelector('#ob-res-civilian');
    const rescue = result.civilianRescue;
    rescueResult?.classList.toggle('oboro-hidden', !rescue);
    if (rescueResult && rescue) {
      rescueResult.textContent = (rescue.saved ? rescue.group + 'を救出' : rescue.group + 'を救出できなかった') +
        (rescue.reward && !discarded && !saveFailed ? '：' + rescue.reward : '');
    }

    if (rescueResult && result.freedWarriorName && !discarded && !saveFailed) {
      rescueResult.classList.remove('oboro-hidden');
      if (!rescue) rescueResult.textContent = '';
      rescueResult.textContent += (rescue ? ' ／ ' : '') + result.freedWarriorName + 'が補充候補に加わった';
    }

    const outroHost = this.container.querySelector('#ob-res-outro');
    const outroLines = discarded ? [] : [...(result.outroLines || [])];
    const advice = !discarded && !saveFailed ? battleMeritAdvice(result) : null;
    if (advice) outroLines.unshift(advice);
    outroHost.replaceChildren(...outroLines.map(l => {
      const row = document.createElement('div');
      const speaker = document.createElement('strong');
      speaker.style.color = '#fde68a';
      speaker.textContent = `${l.speaker}:`;
      row.append(speaker, ` ${l.text}`);
      return row;
    }));

    this.el.modalResult.classList.remove('oboro-hidden');
    const resultScroll = this.container.querySelector('#ob-result-scroll');
    resultScroll.scrollTop = 0;
    (saveFailed ? retrySave : resultScroll).focus({preventScroll:true});
    this.container.querySelector('#ob-res-replay').classList.toggle('oboro-hidden', saveFailed || this.replayBuffer.total < 2);
    this.container.querySelector('#ob-res-ending')?.classList.toggle('oboro-hidden', saveFailed || !(won && this.world?.meta?.isFinal));
  }

  openReplay() {
    if (this.pendingBattleResult) return;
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

  reloadBattleCheckpoint() {
    if (!this.slotStore) return 'same'; // Detached prototype has no persistent slot.
    if (this.battleSlotId == null || this.activeSlotId !== this.battleSlotId) return 'unavailable';
    const descriptor = this.slotStore.readSlot(this.battleSlotId);
    const session = this.slotStore.createSession(descriptor);
    if (!session) return 'unavailable';
    const changed = session.observedRaw !== this.slotSession?.observedRaw ||
      session.revision !== this.slotSession?.revision;
    this.slotSession = session;
    this.save = session.save;
    this.lastSaveReason = null;
    if (changed) this.skillNotice = '別の画面で更新された最新セーブを読み込みました。';
    return changed ? 'updated' : 'same';
  }

  retryBattleFromResult() {
    if (!this.world || this.replaySession || this.pendingBattleResult || this.slotMutationPending) return false;
    if (this.world.state === 'defeat') {
      const checkpoint = this.reloadBattleCheckpoint();
      if (checkpoint !== 'same') {
        this.leaveBattleToCamp(false, checkpoint);
        return false;
      }
    }
    this.startStage(this.world.stage.id, this.activeBattleMeta);
    return true;
  }

  leaveBattleToCamp(confirmedAbandon = false, restored = null) {
    if (this.world?.state === 'paused' && !confirmedAbandon) return;
    if (this.slotMutationPending || this.pendingBattleResult) return;
    const rollback = confirmedAbandon || this.world?.state === 'defeat';
    const checkpoint = rollback ? (restored ?? this.reloadBattleCheckpoint()) : null;
    this.stopLoop();
    this.world = null;
    this.replayBuffer = null;
    this.replaySession = null;
    this.battleSlotId = null;
    this.activeBattleMeta = null;
    this.el.modalPause.classList.add('oboro-hidden');
    this.el.modalResult.classList.add('oboro-hidden');
    if (checkpoint === 'unavailable') {
      this.returnToTitle();
      this.openSlotDialog('load');
      this.slotNotice = '戦闘前のセーブを読み込めません。使えるセーブ枠を選んでください。';
      this.renderSlotDialog();
    } else {
      this.showScreen('camp');
    }
  }

  startLoop() {
    this.stopLoop();
    this.lastFrameTime = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      if (this.world && !document.hidden) {
        this.syncKeyboardMovement();
        const wasPlaying = this.world.state === 'playing';
        this.world.update(dt);
        this.updateSlashCue(dt);
        if (wasPlaying) this.replayBuffer.record(this.world, dt, this.world.state !== 'playing');
        this.renderer.render(this.world);
        this.hudTick += dt;
        // The terminal frame has no next animation tick: reflect the real last HP now.
        if (this.hudTick >= 0.08 || (wasPlaying && this.world.state !== 'playing')) {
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
    const nodes = this._battleHudNodes ??= new Map();
    const get = selector => {
      if (nodes.has(selector)) return nodes.get(selector);
      const el=this.container.querySelector(selector);
      if (el) nodes.set(selector,el);
      return el;
    };
    const text = (selector,value) => {
      const el=get(selector);
      if (el && el.textContent !== value) el.textContent=value;
    };
    const widths=this._battleHudWidths ??= new WeakMap();
    const width=(selector,value) => {
      const el=get(selector);
      if (el && widths.get(el)!==value) { el.style.width=value; widths.set(el,value); }
    };
    if (force) {
      get('#ob-hud-rank').textContent = this.battleSpecializationLabel
        ? `${st.rank.title}・${this.battleSpecializationLabel}` : st.rank.title;
      text('#ob-hud-harmony', st.harmony.label);
    }
    text('#ob-hud-hp-text', `${Math.ceil(p.hp)}/${p.maxHp}`);
    width('#ob-hud-hp-bar', `${Math.max(0, (p.hp / p.maxHp) * 100)}%`);
    text('#ob-hud-sp-text', `${Math.floor(p.spirit)}/${p.maxSpirit}`);
    width('#ob-hud-sp-bar', `${Math.max(0, (p.spirit / p.maxSpirit) * 100)}%`);
    text('#ob-hud-wave', `波${w.waveIndex + 1}/${w.stage.waves.length} 残${w.getRemainingEnemies()}`);

    const scene = w.civilianRescue;
    const cue = get('#ob-civilian-cue');
    const cueVisible = !!scene && (scene.phase === 'active' || scene.labelTime > 0);
    if (cue) {
      cue.classList.toggle('oboro-hidden', !cueVisible);
      if (cueVisible) {
        const title = get('#ob-civilian-cue-title');
        const clock = get('#ob-civilian-cue-clock');
        const active = scene.phase === 'active';
        const direction = ((Math.round(Math.atan2(scene.y-p.y,scene.x-p.x)*4/Math.PI)+8)%8);
        const arrow = Math.hypot(scene.x-p.x,scene.y-p.y) < 78 ? '◆' : ['→','↘','↓','↙','←','↖','↑','↗'][direction];
        const label = active ? scene.group + 'からの救助要請' : scene.phase === 'saved' ? scene.group + 'を救出' : '救出に間に合わなかった';
        const detail = active ? arrow + ' 敵あと' + scene.foesLeft + '体 ・ ' + Math.ceil(scene.remaining) + '秒' : scene.reward?.label || '';
        if (title.textContent !== label) title.textContent = label;
        if (clock.textContent !== detail) clock.textContent = detail;
      }
    }

    const comboEl = get('#ob-combo-badge');
    if (w.combo >= 3) {
      text('#ob-combo-badge', `${w.combo} 連撃`);
      comboEl.classList.remove('oboro-hidden');
    } else {
      comboEl.classList.add('oboro-hidden');
    }

    const bannerEl = get('#ob-wave-banner');
    if (w.waveBanner) {
      text('#ob-wave-banner-main', w.waveBanner.text);
      text('#ob-wave-banner-sub', w.waveBanner.sub || '');
      bannerEl.classList.remove('oboro-hidden');
    } else {
      bannerEl.classList.add('oboro-hidden');
    }

    const chatEl = get('#ob-chatter');
    if (w.chatter && w.state === 'playing') {
      if (this.lastChatterEntry !== w.chatter) {
        this.lastChatterEntry = w.chatter;
        const namedImg = get('#ob-chatter-img');
        const portrait = w.chatter.recruitPortrait;
        namedImg.hidden = !!portrait;
        if (!portrait) namedImg.src = PORTRAITS[w.chatter.portraitId] || portraitUrlFor(w.chatter.speaker) || PORTRAITS.toudou;
        setRecruitPortrait(get('#ob-chatter-recruit'), portrait);
      }
      text('#ob-chatter-speaker', w.chatter.speaker);
      text('#ob-chatter-text', w.chatter.text);
      chatEl.classList.remove('oboro-hidden');
    } else {
      chatEl.classList.add('oboro-hidden');
    }

    const secondary = w.heroClassDef?.kit?.secondary;
    if (secondary?.type === 'smoke_step') {
      this.el.btnTalisman.classList.toggle('dimmed', p.smokeStepCooldown > 0 || p.smokeStepTimer > 0);
    } else {
      this.el.btnTalisman.classList.toggle('dimmed', p.spirit < st.talismanCost);
    }
    this.el.btnBarrier.classList.toggle('dimmed',w.heroClass==='shinobi' ? p.ninjaMeleeCooldown>0 || p.actionAnim>0 : p.spirit < st.barrierCost || p.barrierCooldown > 0);
    this.el.btnDash.classList.toggle('dimmed', p.dashCooldown > 0);
    this.updateRetreatControl();
  }


  // Subtle soldier-only timing ring on the attack button + short battle-start hint. No center text.
  updateSlashCue(dt = 0) {
    const w = this.world;
    const p = w?.player;
    const isSoldier = !!w && w.heroClass === 'soldier';
    const live = isSoldier && w.state === 'playing' && w.visible !== false;
    const swordLive = live && normalizeSoldierWeapon(p?.soldierWeapon) === 'sword';
    const active = swordLive && p && p.slashAnim > 0 && !p.slashTimingConsumed && slashCanEnhanceNext(p);
    const grade = active ? slashTimingGrade(p.slashAnim) : '';
    const cue = grade === 'perfect' ? 'perfect' : grade === 'good' ? 'good' : grade === 'early' ? 'ready' : '';
    // The ring is phase-driven, not CSS wall time: hitstop, slow frames and the
    // judge test the same visible position. Write only whole ticks while winding up.
    const progress = cue === 'ready' ? Math.min(100, Math.round((1 - p.slashAnim / SLASH_DURATION) * 200)) : 0;
    const btn = this.el?.btnSlash;
    if (btn?.classList && this._slashCue !== cue) {
      btn.classList.toggle('timing-ready', cue === 'ready');
      btn.classList.toggle('timing-cue', cue === 'good' || cue === 'perfect');
      btn.classList.toggle('timing-perfect', cue === 'perfect');
      this._slashCue = cue;
    }
    if (btn && progress !== this._slashProgress) {
      btn.style?.setProperty?.('--ob-slash-fill', `${progress}%`);
      this._slashProgress = progress;
    }
    const hint = this.el?.slashHint;
    if (hint?.classList) {
      const hintsLive=swordLive || (w?.heroClass==='shinobi'&&w.state==='playing'&&w.visible!==false);
      if (hintsLive && this.slashHintTime > 0 && dt > 0) this.slashHintTime = Math.max(0, this.slashHintTime - dt);
      hint.classList.toggle('oboro-hidden', !(hintsLive && this.slashHintTime > 0));
    }
  }

  exitToHub(confirmedAbandon = false) {
    if (this.world?.state === 'paused' && !confirmedAbandon) return;
    if (this.slotMutationPending) return;
    if (this.pendingBattleResult) return;
    this.dispose();
    this.onBackToHub?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('beforeunload', this.warnUnsavedBattleResult);
    if (this.forgeRun?.rafId) cancelAnimationFrame(this.forgeRun.rafId);
    this.forgeRun = null;
    this.peerDetail = null;
    this.peerDetailTrigger = null;
    this.stopLoop();
    this.resetAllInputs();
    for (const off of this.listeners) off();
    this.listeners = [];
  }
}
