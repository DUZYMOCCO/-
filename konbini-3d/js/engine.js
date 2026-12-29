/**
 * 僕、アルバイトォォ！3D — 純粋アクション＆バイトシミュレーション（DOM/Three非依存）
 */
import { HOME, HOME_PARK, atEntrance, isNearHomeResidence, COMMUTE_SECONDS } from './home-plan.js?v=35';
import { APARTMENT_SPAWN, resolveApartmentCollision } from './home-apartment.js?v=35';
import { driveStep, newDamage } from './drive.js?v=34';
import {
  STORE_BOUNDS,
  WORLD_BOUNDS,
  COLLIDERS,
  COUNTER_SLOTS,
  FRONT_WALL_COLLIDERS,
  EXTERIOR_COLLIDERS,
  SPOTS,
  SHELF_ZONES,
  isInsideStore,
  setTownColliders,
  removeTownCollidersByBldId,
  setDynamicRubbleColliders,
  clearTownColliders,
  getTownColliderCount,
  resolvePlayerCollision,
} from './store-layout.js?v=37';

export {
  STORE_BOUNDS,
  WORLD_BOUNDS,
  COLLIDERS,
  COUNTER_SLOTS,
  FRONT_WALL_COLLIDERS,
  EXTERIOR_COLLIDERS,
  SPOTS,
  SHELF_ZONES,
  isInsideStore,
  setTownColliders,
  removeTownCollidersByBldId,
  setDynamicRubbleColliders,
  clearTownColliders,
  getTownColliderCount,
  resolvePlayerCollision,
};

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export const GAME_VERSION = '4.19.0';
export const SHELF_MAX_STOCK = 8;
export const SHELF_LOW_THRESHOLD = 3;

export const COWORKER_ROSTER = [
  {
    id: 'minami',
    name: 'ミナミ',
    roleLabel: 'レジ番',
    gender: 'female',
    icon: '👩',
    hairStyle: 'ponytail',
    hairColor: '#3b261d',
    heightScale: 0.94,
    shirt: '#0284c7',
    pants: '#1e293b',
    capColor: '#0284c7',
    headbandColor: null,
    accentColor: '#f472b6',
    weapon: 'bat',
    hasHammer: false,
    handlesCheckout: true,
    handlesNuisance: true,
    indoorOnlyNuisance: true,
    nuisancePriority: 'secondary',
    nuisanceActingOnly: true,
    handlesClean: false,
    handlesRestock: false,
    restockThreshold: SHELF_LOW_THRESHOLD,
    scanInterval: 0.42,
    speed: 3.1,
    chaseSpeed: 3.8,
    idleSpotKey: 'coworkerRegister',
    intro: 'レジ最優先！店内迷惑客はバットでカキーン',
  },
  {
    id: 'genta',
    name: 'ゲンタ',
    roleLabel: '用心棒',
    gender: 'male',
    icon: '💪',
    hairStyle: 'pompadour',
    hairColor: '#171717',
    heightScale: 1.08,
    shirt: '#0369a1',
    pants: '#0f172a',
    capColor: null,
    headbandColor: '#ef4444',
    accentColor: '#ef4444',
    weapon: 'hammer',
    hasHammer: true,
    handlesCheckout: false,
    handlesNuisance: true,
    indoorOnlyNuisance: false,
    nuisancePriority: 'primary',
    nuisanceActingOnly: false,
    handlesClean: true,
    handlesRestock: false,
    restockThreshold: SHELF_LOW_THRESHOLD,
    scanInterval: 1.0,
    speed: 4.3,
    chaseSpeed: 4.5,
    idleSpotKey: 'coworkerFloor',
    intro: '撃退はお任せ！レジと品出しを回そう',
  },
  {
    id: 'haruka',
    name: 'ハルカ',
    roleLabel: '品出し',
    gender: 'female',
    icon: '📦',
    hairStyle: 'bob',
    hairColor: '#251c1a',
    heightScale: 0.96,
    shirt: '#0f766e',
    pants: '#1e293b',
    capColor: '#0f766e',
    headbandColor: null,
    accentColor: '#34d399',
    weapon: 'bat',
    hasHammer: false,
    handlesCheckout: false,
    handlesNuisance: true,
    indoorOnlyNuisance: true,
    nuisancePriority: 'secondary',
    nuisanceActingOnly: true,
    handlesClean: true,
    handlesRestock: true,
    restockThreshold: 6,
    scanInterval: 1.0,
    speed: 3.7,
    chaseSpeed: 3.9,
    idleSpotKey: 'coworkerAisle',
    intro: '品出し＆掃除担当！店内迷惑客はバットで一閃',
  },
  {
    id: 'ren',
    name: 'レン',
    roleLabel: 'フォロー',
    gender: 'male',
    icon: '🧑',
    hairStyle: 'parted',
    hairColor: '#2a211c',
    heightScale: 1.0,
    shirt: '#2563eb',
    pants: '#1e293b',
    capColor: '#0f8a4c',
    headbandColor: null,
    accentColor: '#38bdf8',
    weapon: 'hammer',
    hasHammer: true,
    handlesCheckout: true,
    handlesNuisance: true,
    indoorOnlyNuisance: true,
    nuisancePriority: 'primary',
    nuisanceActingOnly: false,
    handlesClean: true,
    handlesRestock: true,
    restockThreshold: 4,
    scanInterval: 0.85,
    speed: 2.9,
    chaseSpeed: 3.5,
    idleSpotKey: 'coworkerRegister',
    intro: '空いた穴を埋めてくれる！一緒に回そう',
  },
];
export const BLAST_SPECS = {
  walk:  { cost: 300,  cooldown: 2.5, radius: 14, maxDist: 42,  power: 24, label: '💥 ぶっ壊す' },
  drive: { cost: 500,  cooldown: 3.2, radius: 17, maxDist: 55,  power: 26, label: '💥 爆破' },
  fly:   { cost: 1200, cooldown: 4.5, radius: 24, maxDist: 680, power: 30, label: '☄️ メテオ' },
};
export const RESTORE_COOLDOWN = 2.0;
export const SPECTATE_INIT_BUDGET = 5000;

export const SHIFT_DURATION = 90;
export const COMMUTE_DAY_INTERVAL = 10;
export const COMMUTE_DURATION = COMMUTE_SECONDS;
export const TIME_ORDER = ['morning', 'noon', 'evening', 'night'];
const TIME_LABELS = {
  morning: '🌅 朝の所沢',
  noon: '☀️ 昼の所沢',
  evening: '🌇 夕暮れの所沢',
  night: '🌙 夜の所沢',
};

export const FALL_STYLES = ['crumple', 'fall_back', 'flop_side', 'spin_drop', 'launched'];

export const COUNTER_ITEM_CATALOG = [
  { kind: 'onigiri', name: 'ツナマヨおにぎり', price: 160 },
  { kind: 'bento', name: '特製幕の内弁当', price: 540 },
  { kind: 'ramen', name: 'カップ麺（醤油）', price: 240 },
  { kind: 'drink', name: '緑茶 500ml', price: 150 },
  { kind: 'sandwich', name: 'ミックスサンド', price: 290 },
  { kind: 'coffee', name: 'ホットコーヒー', price: 210 },
];

export const NUISANCE_TYPES = {
  fridge: {
    id: 'fridge',
    label: '冷蔵庫侵入！',
    icon: '🧊',
    shirt: '#ef4444',
    pants: '#1e293b',
    archetype: 'hoodie',
    hairStyle: 'short',
    shout: '「バズるぞ〜w」',
    spot: SPOTS.fridgeSpot,
    drainPerSec: 3.0,
  },
  smoker: {
    id: 'smoker',
    label: '店内喫煙！',
    icon: '🚬',
    shirt: '#7c3aed',
    pants: '#0f172a',
    archetype: 'casual',
    hairStyle: 'parted',
    shout: '「ここ喫煙所だろ？」',
    spot: SPOTS.smokeSpot,
    drainPerSec: 2.5,
  },
  graffiti: {
    id: 'graffiti',
    label: '壁に落書き！',
    icon: '🎨',
    shirt: '#f97316',
    pants: '#1f2937',
    archetype: 'yankee',
    hairStyle: 'pompadour',
    shout: '「夜露死苦ッ！」',
    spot: SPOTS.graffitiSpot,
    drainPerSec: 2.8,
  },
  wrecker: {
    id: 'wrecker',
    label: '棚荒らし！',
    icon: '🛍️',
    shirt: '#ec4899',
    pants: '#18181b',
    archetype: 'hoodie',
    hairStyle: 'short',
    shout: '「全部タダにしろ！」',
    spot: SPOTS.wreckSpot,
    drainPerSec: 2.9,
  },
  shoplifter: {
    id: 'shoplifter',
    label: 'ダッシュ万引き！',
    icon: '🏃',
    shirt: '#eab308',
    pants: '#171717',
    archetype: 'casual',
    hairStyle: 'short',
    shout: '「いただきまーすw」',
    spot: SPOTS.shopliftSpot,
    drainPerSec: 0,
  },
  // 店内ぶち抜き乱入2種
  ceiling_crasher: {
    id: 'ceiling_crasher',
    label: '天井ぶち抜き！',
    icon: '💥',
    breach: 'ceiling',
    shirt: '#e11d48',
    pants: '#18181b',
    archetype: 'yankee',
    hairStyle: 'short',
    shout: '「上から失礼しまーすw」',
    spot: SPOTS.ceilingDropSpot,
    drainPerSec: 3.1,
  },
  wall_breacher: {
    id: 'wall_breacher',
    label: '壁ぶち抜き突進！',
    icon: '🧱',
    breach: 'wall',
    shirt: '#b91c1c',
    pants: '#111827',
    archetype: 'yankee',
    hairStyle: 'short',
    shout: '「壁ごと入店だオラァ！！」',
    spot: SPOTS.wallBreachSpot,
    drainPerSec: 3.1,
  },
  // 屋外の迷惑客7種
  fireworks: {
    id: 'fireworks',
    label: '駐車場で花火！',
    icon: '🧨',
    outdoor: true,
    shirt: '#f43f5e',
    pants: '#1e293b',
    archetype: 'casual',
    hairStyle: 'short',
    shout: '「ヒャッハー！たまやー！」',
    spot: SPOTS.fireworksSpot,
    drainPerSec: 2.2,
  },
  drunk: {
    id: 'drunk',
    label: '泥酔で絶叫！',
    icon: '🍺',
    outdoor: true,
    shirt: '#64748b',
    pants: '#1e293b',
    archetype: 'salaryman',
    hairStyle: 'parted',
    shout: '「うぇーい！もう一杯！」',
    spot: SPOTS.drunkSpot,
    drainPerSec: 2.0,
  },
  boombox: {
    id: 'boombox',
    label: '爆音パリピ！',
    icon: '📻',
    outdoor: true,
    shirt: '#06b6d4',
    pants: '#18181b',
    archetype: 'hoodie',
    hairStyle: 'short',
    shout: '「ズンチャカ最高ォォ！」',
    spot: SPOTS.boomboxSpot,
    drainPerSec: 2.1,
  },
  litterer: {
    id: 'litterer',
    label: 'ゴミポイ捨て！',
    icon: '🗑️',
    outdoor: true,
    shirt: '#84cc16',
    pants: '#27272a',
    archetype: 'casual',
    hairStyle: 'short',
    shout: '「その辺でいいっしょ」',
    spot: SPOTS.littererSpot,
    drainPerSec: 1.9,
  },
  squatter: {
    id: 'squatter',
    label: '入口ヤンキー座り！',
    icon: '🏍️',
    outdoor: true,
    shirt: '#18181b',
    pants: '#09090b',
    archetype: 'yankee',
    hairStyle: 'pompadour',
    shout: '「ここ俺ん家の庭な？」',
    spot: SPOTS.squatterSpot,
    drainPerSec: 1.9,
  },
  car_kicker: {
    id: 'car_kicker',
    label: '車に八つ当たり！',
    icon: '🚗',
    outdoor: true,
    shirt: '#dc2626',
    pants: '#171717',
    archetype: 'yankee',
    hairStyle: 'short',
    shout: '「オラァ！邪魔だコラ！」',
    spot: SPOTS.carKickerSpot,
    drainPerSec: 2.2,
  },
  jaywalker: {
    id: 'jaywalker',
    label: '横断歩道ダンス！',
    icon: '🕺',
    outdoor: true,
    shirt: '#d946ef',
    pants: '#1e293b',
    archetype: 'hoodie',
    hairStyle: 'parted',
    shout: '「バズらせろ〜！」',
    spot: SPOTS.jaywalkerSpot,
    drainPerSec: 1.8,
  },
};

export const NUISANCE_LIST = Object.values(NUISANCE_TYPES);
export const INDOOR_NUISANCE_LIST = NUISANCE_LIST.filter((d) => !d.outdoor);
export const OUTDOOR_NUISANCE_LIST = NUISANCE_LIST.filter((d) => d.outdoor);

const NORMAL_PROFILES = [
  { archetype: 'salaryman', shirt: '#334155', pants: '#1e293b', hairStyle: 'parted', hairColor: '#1a1a22' },
  { archetype: 'ol', shirt: '#d6d3cd', pants: '#3b4252', hairStyle: 'bob', hairColor: '#2a1f1d' },
  { archetype: 'student', shirt: '#1e3a5f', pants: '#27272a', hairStyle: 'short', hairColor: '#171717' },
  { archetype: 'casual', shirt: '#0f766e', pants: '#334155', hairStyle: 'parted', hairColor: '#2b221e' },
  { archetype: 'hoodie', shirt: '#64748b', pants: '#1f2937', hairStyle: 'short', hairColor: '#1e1b18' },
  { archetype: 'commuter', shirt: '#4f46e5', pants: '#1e293b', hairStyle: 'ponytail', hairColor: '#281d18' },
];

const PUNCH_SHOUTS = [
  '僕、アルバイトォォ！！',
  '退店ッ！！',
  '出禁だコラァ！！',
  'お客様は神様じゃねぇ！',
];

const BAT_SHOUTS = [
  'カキィィン！！',
  '場外ホームランッ！！',
  'ナイスバッティングゥ！！',
];

export function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export class KonbiniActionGame {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.day = 1;
    this.nextUid = 1;
    this.selectedCoworkerId = null;
    this.reset(false);
  }

  getActiveCoworkerProfile() {
    if (this.selectedCoworkerId) {
      const found = COWORKER_ROSTER.find((c) => c.id === this.selectedCoworkerId);
      if (found) return found;
    }
    const idx = Math.max(0, (Number(this.day) || 1) - 1) % COWORKER_ROSTER.length;
    return COWORKER_ROSTER[idx];
  }

  setCoworker(id = null) {
    if (id === null) {
      this.selectedCoworkerId = null;
      return this.getActiveCoworkerProfile();
    }
    const found = COWORKER_ROSTER.find((c) => c.id === id);
    if (!found) return null;
    this.selectedCoworkerId = found.id;
    return found;
  }

  cycleCoworker() {
    const order = [null, ...COWORKER_ROSTER.map((c) => c.id)];
    const cur = order.indexOf(this.selectedCoworkerId);
    const nextId = order[(cur + 1) % order.length];
    this.selectedCoworkerId = nextId;
    return this.getActiveCoworkerProfile();
  }

  _createClerkEntity(profile, isSpectateAuto = false) {
    if (isSpectateAuto) {
      return {
        uid: this.nextUid++,
        kind: 'clerk',
        archetype: 'clerk',
        coworkerId: 'auto',
        name: 'オート店員',
        roleLabel: 'オート',
        gender: 'male',
        icon: '👷',
        hairStyle: 'short',
        hairColor: '#1e1b18',
        heightScale: 1.0,
        shirt: '#005bac',
        pants: '#1e293b',
        capColor: '#0f8a4c',
        headbandColor: null,
        accentColor: '#ea580c',
        weapon: 'hammer',
        hasHammer: true,
        handlesCheckout: true,
        handlesNuisance: true,
        indoorOnlyNuisance: false,
        nuisancePriority: 'primary',
        nuisanceActingOnly: false,
        handlesClean: true,
        handlesRestock: true,
        restockThreshold: SHELF_LOW_THRESHOLD,
        scanInterval: 0.55,
        speed: 3.4,
        chaseSpeed: 4.2,
        idleSpotKey: 'registerWork',
        deferToPlayer: false,
        x: SPOTS.registerWork.x,
        y: 0,
        z: SPOTS.registerWork.z,
        yaw: 0.2,
        state: 'idle_register',
        swingTimer: 0,
        swingCooldown: 0,
        scanCooldown: 0,
        carryingBox: false,
        restockShelfId: null,
        animTime: 0,
        targetUid: null,
      };
    }
    const p = profile || this.getActiveCoworkerProfile();
    const idle = SPOTS[p.idleSpotKey] || SPOTS.coworkerRegister;
    return {
      uid: this.nextUid++,
      kind: 'clerk',
      archetype: 'clerk',
      coworkerId: p.id,
      name: p.name,
      roleLabel: p.roleLabel,
      gender: p.gender,
      icon: p.icon,
      hairStyle: p.hairStyle,
      hairColor: p.hairColor,
      heightScale: p.heightScale,
      shirt: p.shirt,
      pants: p.pants,
      capColor: p.capColor,
      headbandColor: p.headbandColor || null,
      accentColor: p.accentColor || '#ea580c',
      weapon: p.weapon || (p.hasHammer ? 'hammer' : 'bat'),
      hasHammer: Boolean(p.hasHammer),
      handlesCheckout: Boolean(p.handlesCheckout),
      handlesNuisance: Boolean(p.handlesNuisance),
      indoorOnlyNuisance: Boolean(p.indoorOnlyNuisance),
      nuisancePriority: p.nuisancePriority || 'primary',
      nuisanceActingOnly: Boolean(p.nuisanceActingOnly),
      handlesClean: Boolean(p.handlesClean),
      handlesRestock: Boolean(p.handlesRestock),
      restockThreshold: p.restockThreshold ?? SHELF_LOW_THRESHOLD,
      scanInterval: p.scanInterval ?? 0.55,
      speed: p.speed ?? 3.2,
      chaseSpeed: p.chaseSpeed ?? p.speed ?? 3.8,
      idleSpotKey: p.idleSpotKey || 'coworkerRegister',
      deferToPlayer: true,
      x: idle.x,
      y: 0,
      z: idle.z,
      yaw: 0.2,
      state: 'idle_register',
      swingTimer: 0,
      swingCooldown: 0,
      scanCooldown: 0,
      carryingBox: false,
      restockShelfId: null,
      animTime: 0,
      targetUid: null,
    };
  }

  reset(nextDay = false) {
    if (nextDay) this.day += 1;
    else this.day = 1;
    this.timeOfDay = 'evening';
    this._initShift();
    this.phase = 'title';
  }

  setTimeOfDay(id) {
    if (!TIME_ORDER.includes(id)) return false;
    this.timeOfDay = id;
    this._setNotice(TIME_LABELS[id], 'info', 1.6);
    return true;
  }

  cycleTimeOfDay() {
    const idx = TIME_ORDER.indexOf(this.timeOfDay);
    const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
    return this.setTimeOfDay(next);
  }

  _initShift() {
    this.phase = 'playing';
    this.timeLeft = SHIFT_DURATION;
    this.rating = 100;
    this.sales = 0;
    this.defeatedCount = 0;
    this.hasRagdoll = false;
    this.destroyedBuildings = 0;
    this.hasTownDamage = false;
    this.blastCooldown = 0;
    this.restoreCooldown = 0;
    this.servedCount = 0;
    this.cleanedCount = 0;
    this.restockedCount = 0;
    this.stockoutCount = 0;
    this.stockDrainTimer = 5.5;
    this.shelves = SHELF_ZONES.map((z) => ({
      id: z.id,
      label: z.label,
      shortLabel: z.shortLabel,
      x: z.x,
      z: z.z,
      markerY: z.markerY,
      stock: SHELF_MAX_STOCK,
      maxStock: SHELF_MAX_STOCK,
    }));
    this.combo = 0;
    this.maxCombo = 0;
    this.grade = 'C';

    this.player = {
      x: SPOTS.playerStart.x,
      z: SPOTS.playerStart.z,
      yaw: SPOTS.playerStart.yaw,
      pitch: -0.05,
      swingTimer: 0,
      swingCooldown: 0,
      carryingBox: false,
      travelMode: 'walk', // 'walk' | 'drive' | 'fly'
      insideHome: false,
      alt: 0,
      carSpeed: 0, slip: 0, damage: newDamage(),
      carSteer: 0,
      carModel: 0,
      inspectCar: false,
      carYaw: Math.PI * 0.5,
      braking: false,
      flyInputY: 0,
      lastDriveInput: false,
      looking: false,
    };

    this.customers = [];
    this.counterItems = [];
    this.messes = [];
    this.breaches = [];
    this.mode = 'shift';
    this.commuteTimer = 0;
    this.commuteEarly = false;
    this.aiClerk = this._createClerkEntity(this.getActiveCoworkerProfile(), false);
    this.outdoorBias = false;
    this.doorOpen = 0;
    this.sensorActive = false;
    this.fridgeOpen = 0;

    this.spawnTimer = 1.0;
    this.nuisanceTimer = 4.2;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.shoutText = '';
    this.shoutTimer = 0;
    this.notice = null;
    this.phaseTime = 0;
    this.events = [];
  }

  start(nextDay = false) {
    if (nextDay) this.day += 1;
    this._initShift();
    const p = this.getActiveCoworkerProfile();
    this._setNotice(`👥 相棒：${p.name}（${p.roleLabel}）─ ${p.intro}`, 'info', 3.0);
  }

  startSpectate(atHome=false) {
    this._initShift();
    this.mode = 'spectate';
    this.phase = 'spectate';
    this.timeLeft = 0;
    this.player.x = 0.0;
    this.player.z = 7.4;
    this.player.yaw = Math.PI; // 店内のレジ・売場を見学
    this.player.pitch = -0.04;
    if(atHome)Object.assign(this.player,HOME);
    this.aiClerk = this._createClerkEntity(null, true);
    this.spawnTimer = 1.0;
    this.nuisanceTimer = 1.6;
    this.sales = Math.max(this.sales, SPECTATE_INIT_BUDGET);
    this._setNotice(`👀 非番で見学中：解体資金 ¥${this.sales.toLocaleString()} を支給！`, 'info', 2.8);
  }

  canEndShiftAtExit() {
    return this.phase === 'playing' && Math.hypot(this.player.x - SPOTS.doorway.x, this.player.z - SPOTS.doorway.z) <= 3.5;
  }

  goHome() {
    if (this.phase === 'clear') return this._beginCommute(false, false);
    if (!this.canEndShiftAtExit()) return false;
    return this._beginCommute(true, false);
  }

  _beginCommute(early, creditClear) {
    this.phase = 'commute_home';
    this.phaseTime = 0;
    this.commuteTimer = 0;
    this.commuteEarly = early;
    if (early) this.grade = '—';
    this.notice = null;
    this.shoutTimer = 0;
    this.customers = [];
    this.counterItems = [];
    this.events.push({ type: 'commuteHome', day: this.day, grade: this.grade, sales: this.sales, creditClear });
    return true;
  }

  isNearStoreForHUD() {
    return Math.hypot(this.player.x, this.player.z, this.player.travelMode === 'fly' ? this.player.alt || 0 : 0) <= 26;
  }

  getHUDNotice() {
    if (this.phase !== 'playing' && this.phase !== 'spectate') return null;
    return this.isNearStoreForHUD() || this.notice?.essential ? this.notice : null;
  }

  skipCommute() {
    if (this.phase !== 'commute_home') return false;
    this.phase = 'commute_done';
    this.phaseTime = 0;
    this.commuteTimer=COMMUTE_DURATION;
    Object.assign(this.player,HOME,{travelMode:'walk',carSpeed:0});
    this.events.push({ type: 'commuteDone', day: this.day, grade: this.grade, sales: this.sales });
    return true;
  }

  setTravelMode(mode) {
    if (this.phase !== 'spectate') return false;
    const m = (mode === 'drive' || mode === 'fly') ? mode : 'walk';
    if (this.player.insideHome) {
      if (m === 'walk') return true;
      this.player.insideHome = false;
      this.player.slip = 0;
      this.player.travelMode = m;
      this.player.flyInputY = 0;
      this.player.braking = false;
      this.player.lastDriveInput = false;
      this.player.carSpeed = 0;
      if (m === 'drive') {
        Object.assign(this.player, HOME_PARK, { carYaw: HOME_PARK.yaw - .32 });
        this.player.yaw = this.player.carYaw;
        this.player.alt = 0;
        this.player.pitch = -0.14;
        this._setNotice('🚗 ドライブ：左スティックで運転！', 'good', 2.4);
      } else {
        this.player.x = HOME.x;
        this.player.z = HOME.z;
        this.player.yaw = HOME.yaw;
        this.player.alt = Math.max(this.player.alt, 58);
        this.player.pitch = -0.48;
        this._setNotice('✈️ 空から見る：左スティック＆上昇/下降！', 'good', 2.4);
      }
      return true;
    }
    const leavingHome = this.player.travelMode === 'walk' && atEntrance(this.player);
    this.player.slip = 0;
    this.player.travelMode = m;
    this.player.flyInputY = 0;
    this.player.braking = false;
    this.player.inspectCar = false;
    this.player.carSteer = 0;
    this.player.lastDriveInput = false;

    if (m === 'drive') {
      const nearStoreFront = Math.abs(this.player.x) < 12 && this.player.z < 14.8 && this.player.z > -8;
      if (isInsideStore(this.player.x, this.player.z) || nearStoreFront) {
        this.player.x = 0.0;
        this.player.z = 16.8;
        this.player.yaw = Math.PI * 0.5;
        this.player.carYaw = Math.PI * 0.5;
      } else if (leavingHome) {
        // Leave from the drop-off instead of spawning a sedan inside the doors.
        Object.assign(this.player, HOME_PARK, { carYaw: HOME_PARK.yaw - .32 });
        this.player.yaw = this.player.carYaw;
      } else {
        this.player.carYaw = this.player.yaw;
      }
      this.player.alt = 0;
      this.player.carSpeed = 0;
      this.player.pitch = -0.14;
      this._setNotice('🚗 ドライブ：左スティックで運転！', 'good', 2.4);
    } else if (m === 'fly') {
      this.player.alt = Math.max(this.player.alt, 58);
      this.player.carSpeed = 0;
      this.player.pitch = -0.48;
      this._setNotice('✈️ 空から見る：左スティック＆上昇/下降！', 'good', 2.4);
    } else {
      this.player.alt = 0;
      this.player.carSpeed = 0;
      this.player.pitch = clamp(this.player.pitch, -0.55, 0.45);
      this._setNotice('🚶 徒歩見学モード', 'info', 1.6);
    }
    return true;
  }

  setFlyVertical(v) {
    this.player.flyInputY = clamp(Number(v) || 0, -1, 1);
  }

  warpToStore() {
    if (this.phase !== 'spectate') return false;
    this.player.insideHome = false;
    this.player.slip = 0;
    this.player.carSpeed = 0;
    this.player.inspectCar = false;
    this.player.flyInputY = 0;
    if (this.player.travelMode === 'drive') {
      this.player.x = 0.0;
      this.player.z = 16.8;
      this.player.yaw = Math.PI * 0.5;
      this.player.carYaw = Math.PI * 0.5;
      this.player.alt = 0;
    } else if (this.player.travelMode === 'fly') {
      this.player.x = -24.0;
      this.player.z = 18.0;
      this.player.alt = 52;
      this.player.yaw = Math.PI * 0.42;
      this.player.pitch = -0.48;
    } else {
      this.player.x = 0.0;
      this.player.z = 14.5;
      this.player.yaw = Math.PI;
      this.player.pitch = -0.04;
      this.player.alt = 0;
    }
    this._setNotice('🏪 ミニ撃ストップ前へ戻りました', 'info', 1.8);
    return true;
  }

  teleportDrive(x, z, yaw = Math.PI * 0.5, label = '') {
    if (this.phase !== 'spectate') return false;
    this.player.insideHome = false;
    this.player.travelMode = 'drive';
    this.player.x = clamp(x, WORLD_BOUNDS.minX + 4, WORLD_BOUNDS.maxX - 4);
    this.player.z = clamp(z, WORLD_BOUNDS.minZ + 4, WORLD_BOUNDS.maxZ - 4);
    this.player.yaw = yaw;
    this.player.carYaw = yaw;
    this.player.carSpeed = 0;
    this.player.slip = 0;
    this.player.braking = false;
    this.player.lastDriveInput = false;
    this.player.flyInputY = 0;
    this.player.alt = 0;
    this.player.pitch = -0.14;
    if (label) this._setNotice(`🚗 ${label} へ移動しました`, 'good', 2.0, true);
    return true;
  }

  isNearHomeEntrance() {
    return this.phase === 'spectate' && !this.player.insideHome && isNearHomeResidence(this.player);
  }

  warpToHome() {
    if (this.phase !== 'spectate') return false;
    this.player.insideHome = false;
    this.player.slip = 0;
    this.player.carSpeed = 0;
    this.player.flyInputY = 0;
    this.player.alt = 0;
    if (this.player.travelMode === 'drive') {
      this.player.x = HOME_PARK.x;
      this.player.z = HOME_PARK.z;
      this.player.yaw = HOME_PARK.yaw;
      this.player.carYaw = HOME_PARK.yaw;
      this.player.pitch = -0.10;
    } else {
      this.player.travelMode = 'walk';
      this.player.x = HOME.x;
      this.player.z = HOME.z;
      this.player.yaw = HOME.yaw;
      this.player.pitch = HOME.pitch;
    }
    return true;
  }

  enterHomeApartment() {
    if (this.phase !== 'spectate') return false;
    if (this.player.insideHome) return true;
    this._homeReturnMode = this.player.travelMode === 'drive' ? 'drive' : 'walk';
    this.player.insideHome = true;
    this.player.travelMode = 'walk';
    this.player.x = APARTMENT_SPAWN.x;
    this.player.z = APARTMENT_SPAWN.z;
    this.player.yaw = APARTMENT_SPAWN.yaw;
    this.player.pitch = APARTMENT_SPAWN.pitch;
    this.player.carSpeed = 0;
    this.player.slip = 0;
    this.player.alt = 0;
    this.player.flyInputY = 0;
    return true;
  }

  exitHomeApartment() {
    if (!this.player.insideHome) return false;
    this.player.insideHome = false;
    this.player.slip = 0;
    this.player.carSpeed = 0;
    if (this._homeReturnMode === 'drive') {
      this.player.travelMode = 'drive';
      this.player.x = HOME_PARK.x;
      this.player.z = HOME_PARK.z;
      this.player.yaw = HOME_PARK.yaw;
      this.player.carYaw = HOME_PARK.yaw;
      this.player.pitch = -0.10;
    } else {
      this.player.travelMode = 'walk';
      this.player.x = HOME.x;
      this.player.z = HOME.z;
      this.player.yaw = HOME.yaw;
      this.player.pitch = HOME.pitch;
    }
    return true;
  }

  getBlastSpec() {
    const mode = this.phase === 'spectate' ? (this.player.travelMode || 'walk') : 'walk';
    return BLAST_SPECS[mode] || BLAST_SPECS.walk;
  }

  canBlast() {
    if (this.phase !== 'spectate') return false;
    const spec = this.getBlastSpec();
    return this.blastCooldown <= 0 && this.sales >= spec.cost;
  }

  consumeBlast() {
    const spec = this.getBlastSpec();
    if (this.phase !== 'spectate') {
      return { ok: false, reason: 'mode', spec };
    }
    if (this.blastCooldown > 0) {
      this._setNotice(`⏳ リチャージ中… (${this.blastCooldown.toFixed(1)}秒)`, 'info', 1.2);
      return { ok: false, reason: 'cooldown', spec };
    }
    if (this.sales < spec.cost) {
      this._setNotice(`💸 資金不足！（必要 ¥${spec.cost.toLocaleString()} / 復元で補給可）`, 'danger', 1.8, true);
      return { ok: false, reason: 'funds', spec };
    }
    this.sales -= spec.cost;
    this.blastCooldown = spec.cooldown;
    return { ok: true, spec };
  }

  hasRestorableTown() {
    return this.destroyedBuildings > 0 || this.hasTownDamage || this.hasRagdoll;
  }

  canRestore() {
    return this.phase === 'spectate' && this.hasRestorableTown() && this.restoreCooldown <= 0;
  }

  canRepairCar() {
    return this.phase === 'spectate' && this.player.damage.serial > 0;
  }

  repairCar() {
    if (!this.canRepairCar()) return false;
    this.player.damage = newDamage();
    this.player.slip = 0;
    this.player.carSpeed = 0;
    return true;
  }

  consumeRestore() {
    if (!this.canRestore()) return false;
    this.restoreCooldown = RESTORE_COOLDOWN;
    this.hasTownDamage = false;
    this.hasRagdoll = false;
    this.destroyedBuildings = 0;
    if (this.sales < 2000) {
      this.sales = 3000;
      this._setNotice('🔄 美原町を復元！解体資金を ¥3,000 に補充しました', 'info', 2.2);
    } else {
      this._setNotice('🔄 美原町を復元しました', 'info', 1.8);
    }
    return true;
  }

  resetDestructionCount() {
    this.destroyedBuildings = 0;
    this._setNotice('🔄 美原町を復元しました', 'info', 1.8);
  }

  recordDestruction(collapsedList, hitPos, isChain = false) {
    const n = Array.isArray(collapsedList) ? collapsedList.length : 0;
    this.destroyedBuildings += n;
    this.shakeTimer = Math.max(this.shakeTimer, isChain ? 0.24 : (n > 0 ? 0.36 : 0.22));
    this.events.push({
      type: 'breachCrash',
      kind: 'building',
      ram:hitPos?.type==='carRamImpact',
      isChain,
      x: hitPos?.x ?? this.player.x,
      y: hitPos?.y ?? 0,
      z: hitPos?.z ?? this.player.z,
    });
    if (isChain && n > 0) {
      const hero = collapsedList.find((b) =>
        ['所沢美原総合病院', '弥生町歩道橋', '10階建マンション', '美原小学校'].includes(b.name)
      );
      this._setNotice(
        hero ? `⛓️ 連鎖崩壊！ ${hero.name} など +${n}棟！` : `⛓️ 連鎖崩壊！ +${n}棟が巻き込まれた！`,
        'danger',
        2.4
      );
    } else if (n === 1) {
      this._setNotice(`💥 ${collapsedList[0].name} が崩壊！`, 'danger', 2.2);
    } else if (n > 1) {
      const hero = collapsedList.find((b) =>
        ['所沢美原総合病院', '弥生町歩道橋', '10階建マンション', '美原小学校'].includes(b.name)
      );
      this._setNotice(
        hero ? `💥 ${hero.name} など ${n}棟を粉砕！` : `💥 建物 ${n}棟を粉砕！`,
        'danger',
        2.2
      );
    }
  }

  focusCameraOnClerk() {
    if (!this.aiClerk) return false;
    this.player.insideHome = false;
    this.player.travelMode = 'walk';
    this.player.alt = 0;
    this.player.carSpeed = 0;
    const dx = this.aiClerk.x - this.player.x;
    const dz = this.aiClerk.z - this.player.z;
    if (Math.hypot(dx, dz) > 0.05) {
      this.player.yaw = Math.atan2(dx, dz);
      this.player.pitch = -0.06;
    }
    return true;
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  _setNotice(text, tone = 'info', duration = 2.0, essential = false) {
    if (!essential && !this.isNearStoreForHUD()) return;
    this.notice = { text, tone, timer: duration, essential };
  }

  movePlayer(forward, strafe, dt) {
    if (this.phase !== 'playing' && this.phase !== 'spectate') return;
    const p = this.player;
    const wLimit = this.phase === 'spectate' ? WORLD_BOUNDS : null;

    if (this.phase === 'spectate' && p.insideHome) {
      const mag = Math.hypot(forward, strafe);
      if (mag < 1e-3) return;
      const nf = mag > 1 ? forward / mag : forward;
      const ns = mag > 1 ? strafe / mag : strafe;
      const speed = 3.6;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw);
      const rz = Math.sin(p.yaw);
      const nx = p.x + (fx * nf + rx * ns) * speed * dt;
      const nz = p.z + (fz * nf + rz * ns) * speed * dt;
      const res = resolveApartmentCollision(nx, nz, 0.25);
      p.x = res.x;
      p.z = res.z;
      return;
    }

    if (this.phase === 'spectate' && p.travelMode === 'drive') {
      const f = clamp(forward, -1, 1);
      const s = clamp(strafe, -1, 1);
      p.lastDriveInput = Math.abs(f) > 0.05;
      p.carSteer = s;
      p.braking = f < -0.1 && p.carSpeed > 0.5;
      if (f > 0.05) {
        p.carSpeed = Math.min(25.0, p.carSpeed + f * 15.0 * dt);
      } else if (f < -0.05) {
        const decel = p.carSpeed > 0 ? 26.0 : 10.0;
        p.carSpeed = Math.max(-8.0, p.carSpeed + f * decel * dt);
      }
      if (Math.abs(s) > 0.04) {
        const dirSign = p.carSpeed >= -0.2 ? 1 : -1;
        // Keep fine course corrections controllable at speed. Retain a tight
        // turning circle for residential intersections and reversing.
        const speed=Math.abs(p.carSpeed);
        const rate=Math.min(2, .19+speed/4.3, 22/Math.max(1,speed));
        p.carYaw-=s*rate*dirSign*dt;
      }
      return;
    }

    if (this.phase === 'spectate' && p.travelMode === 'fly') {
      const mag = Math.hypot(forward, strafe);
      if (mag < 1e-3) return;
      const nf = mag > 1 ? forward / mag : forward;
      const ns = mag > 1 ? strafe / mag : strafe;
      const speed = 20.0 + Math.min(85.0, p.alt * 0.42);
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw);
      const rz = Math.sin(p.yaw);
      p.x = clamp(p.x + (fx * nf + rx * ns) * speed * dt, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      p.z = clamp(p.z + (fz * nf + rz * ns) * speed * dt, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      return;
    }

    const mag = Math.hypot(forward, strafe);
    if (mag < 1e-3) return;
    const nf = mag > 1 ? forward / mag : forward;
    const ns = mag > 1 ? strafe / mag : strafe;

    const prevInside = isInsideStore(p.x, p.z);
    const farOut = Math.hypot(p.x, p.z) > 16;
    const speed = farOut ? 7.5 : 4.5;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = -Math.cos(p.yaw);
    const rz = Math.sin(p.yaw);

    const nx = p.x + (fx * nf + rx * ns) * speed * dt;
    const nz = p.z + (fz * nf + rz * ns) * speed * dt;
    const resolved = resolvePlayerCollision(nx, nz, 0.42, prevInside, wLimit);
    p.x = resolved.x;
    p.z = resolved.z;
  }

  turnPlayer(dYaw, dPitch = 0) {
    if (this.phase !== 'playing' && this.phase !== 'spectate') return;
    this.player.yaw += dYaw;
    const mode = this.phase === 'spectate' ? this.player.travelMode : 'walk';
    if (mode === 'fly') {
      this.player.pitch = clamp(this.player.pitch + dPitch, -1.42, 0.72);
    } else if (mode === 'drive') {
      this.player.pitch = clamp(this.player.pitch + dPitch, -0.58, 0.32);
    } else {
      this.player.pitch = clamp(this.player.pitch + dPitch, -0.75, 0.65);
    }
  }

  _clearCustomerCounterItems(customerUid) {
    this.counterItems = this.counterItems.filter((it) => it.customerUid !== customerUid);
  }

  _placeCustomerItemsOnCounter(c) {
    this._clearCustomerCounterItems(c.uid);
    const items = c.basketItems || [];
    items.forEach((spec, idx) => {
      const slot = COUNTER_SLOTS[idx % COUNTER_SLOTS.length];
      this.counterItems.push({
        id: this.nextUid++,
        customerUid: c.uid,
        kind: spec.kind,
        name: spec.name,
        price: spec.price,
        x: slot.x,
        y: slot.y,
        z: slot.z,
        rotY: (this.rng() - 0.5) * 0.45,
        scanned: false,
        placeAnim: 0,
      });
    });
    c.placeTimer = 0.55;
    if (items.length > 0) {
      this.events.push({ type: 'placeItems', count: items.length });
    }
  }

  spawnNormalCustomer() {
    const count = 1 + Math.floor(this.rng() * 3);
    const basketItems = [];
    for (let i = 0; i < count; i++) {
      const pick = COUNTER_ITEM_CATALOG[Math.floor(this.rng() * COUNTER_ITEM_CATALOG.length)];
      basketItems.push({ ...pick });
    }
    const totalPrice = basketItems.reduce((acc, it) => acc + it.price, 0);
    const spot = SPOTS.browseSpots[Math.floor(this.rng() * SPOTS.browseSpots.length)];
    const profile = NORMAL_PROFILES[Math.floor(this.rng() * NORMAL_PROFILES.length)];
    const cust = {
      uid: this.nextUid++,
      kind: 'normal',
      nuisanceType: null,
      archetype: profile.archetype,
      hairStyle: profile.hairStyle,
      hairColor: profile.hairColor,
      heightScale: 0.95 + this.rng() * 0.1,
      shirt: profile.shirt,
      pants: profile.pants,
      basketItems,
      itemName: basketItems[0].name,
      price: totalPrice,
      shelfId: spot.shelfId || 'gondola_left',
      x: SPOTS.spawnOutside.x + (this.rng() - 0.5) * 0.6,
      y: 0,
      z: SPOTS.spawnOutside.z,
      yaw: Math.PI,
      vx: 0,
      vy: 0,
      vz: 0,
      rotX: 0,
      rotZ: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      fallStyle: 'crumple',
      fallTime: 0,
      fallSide: 1,
      fallDirX: 0,
      fallDirZ: 1,
      thudPlayed: false,
      placeTimer: 0,
      state: 'entering', // 'entering' | 'browsing' | 'to_register' | 'waiting' | 'leaving' | 'launched'
      targetX: spot.x,
      targetZ: spot.z,
      faceX: spot.faceX,
      faceZ: spot.faceZ,
      timer: 2.0 + this.rng() * 1.4,
      patience: 28,
      messSpawned: false,
      animTime: this.rng() * 10,
      shout: '',
    };
    this.customers.push(cust);
    this.events.push({ type: 'doorChime' });
    return cust;
  }

  spawnNuisance(forcedType = null) {
    let def;
    if (forcedType && NUISANCE_TYPES[forcedType]) {
      def = NUISANCE_TYPES[forcedType];
    } else {
      // 店内（ぶち抜き含む）と店外をバランスよく交互に出現させる
      const pickOutdoor = this.outdoorBias ? this.rng() < 0.72 : this.rng() < 0.35;
      this.outdoorBias = !this.outdoorBias;
      const pool = pickOutdoor ? OUTDOOR_NUISANCE_LIST : INDOOR_NUISANCE_LIST;
      def = pool[Math.floor(this.rng() * pool.length)];
    }

    const isBreachCeiling = def.breach === 'ceiling';
    const isBreachWall = def.breach === 'wall';
    const isOutdoor = !!def.outdoor;

    let spawnX = SPOTS.spawnOutside.x + (this.rng() - 0.5) * 0.5;
    let spawnY = 0;
    let spawnZ = SPOTS.spawnOutside.z;
    let spawnYaw = Math.PI;
    let initState = 'to_target';
    let initVx = 0;
    let initVy = 0;
    let heightScale = 0.98 + this.rng() * 0.08;

    if (isBreachCeiling) {
      spawnX = def.spot.x;
      spawnY = 4.3;
      spawnZ = def.spot.z;
      spawnYaw = Math.atan2(def.spot.faceX - spawnX, def.spot.faceZ - spawnZ);
      initState = 'breaching';
      initVy = -4.2;
    } else if (isBreachWall) {
      spawnX = -6.85;
      spawnY = 0;
      spawnZ = def.spot.z;
      spawnYaw = Math.PI * 0.5;
      initState = 'breaching';
      initVx = 8.2;
      heightScale = 1.12;
    } else if (isOutdoor) {
      if (def.id === 'jaywalker') {
        spawnX = (this.rng() < 0.5 ? -4.8 : 4.8);
        spawnZ = 15.8;
      } else {
        spawnX = (this.rng() < 0.5 ? -4.8 : 4.8);
        spawnZ = 13.4;
      }
      spawnYaw = Math.atan2(def.spot.x - spawnX, def.spot.z - spawnZ);
    }

    const cust = {
      uid: this.nextUid++,
      kind: 'nuisance',
      nuisanceType: def.id,
      outdoor: isOutdoor,
      breachType: def.breach || null,
      breachTriggered: false,
      archetype: def.archetype,
      hairStyle: def.hairStyle,
      hairColor: def.id === 'graffiti' || def.id === 'squatter' ? '#eab308' : '#1b1a1c',
      heightScale,
      label: def.label,
      icon: def.icon,
      shirt: def.shirt,
      pants: def.pants,
      x: spawnX,
      y: spawnY,
      z: spawnZ,
      yaw: spawnYaw,
      vx: initVx,
      vy: initVy,
      vz: 0,
      rotX: 0,
      rotZ: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      fallStyle: 'crumple',
      fallTime: 0,
      fallSide: 1,
      fallDirX: 0,
      fallDirZ: 1,
      thudPlayed: false,
      placeTimer: 0,
      fxTimer: 0.65,
      state: initState, // 'breaching' | 'to_target' | 'acting' | 'escaping' | 'launched'
      targetX: def.spot.x,
      targetZ: def.spot.z,
      faceX: def.spot.faceX,
      faceZ: def.spot.faceZ,
      timer: def.id === 'shoplifter' ? 1.4 : def.id === 'litterer' ? 3.2 : 4.2,
      messSpawned: false,
      animTime: this.rng() * 10,
      shout: def.shout,
    };
    this.customers.push(cust);
    if (!isBreachCeiling && !isBreachWall && !isOutdoor) {
      this.events.push({ type: 'doorChime' });
    }
    this.events.push({ type: 'nuisanceAlert', nuisanceType: def.id, label: def.label, outdoor: isOutdoor });
    if (isBreachCeiling) {
      this._setNotice('💥 天井ぶち抜き！上から降ってきた！', 'danger', 2.8);
    } else if (isBreachWall) {
      this._setNotice('🧱 壁ぶち抜き突進！左の壁が破られた！', 'danger', 2.8);
    } else if (isOutdoor) {
      this._setNotice(`【店外】${def.icon} ${def.label} 外へ出て撃退！`, 'danger', 2.6);
    } else {
      this._setNotice(`${def.icon} ${def.label} 侵入！殴って追い出せ！`, 'danger', 2.4);
    }
    return cust;
  }

  getPunchTarget() {
    const fx = Math.sin(this.player.yaw);
    const fz = Math.cos(this.player.yaw);

    let bestNuisance = null;
    let bestNuisanceDist = Infinity;
    let bestNormal = null;
    let bestNormalDist = Infinity;

    for (const c of this.customers) {
      if (c.state === 'launched') continue;
      const dx = c.x - this.player.x;
      const dz = c.z - this.player.z;
      const d = Math.hypot(dx, dz);
      const dot = d > 1e-4 ? (dx * fx + dz * fz) / d : 1;

      if (c.kind === 'nuisance') {
        if (d <= 3.35 && (dot >= 0.14 || d <= 1.75)) {
          if (d < bestNuisanceDist) {
            bestNuisanceDist = d;
            bestNuisance = c;
          }
        }
      } else if (d <= 2.35 && (dot >= 0.42 || d <= 1.15)) {
        if (d < bestNormalDist) {
          bestNormalDist = d;
          bestNormal = c;
        }
      }
    }

    return bestNuisance || bestNormal || null;
  }

  _pickFallStyle(forcedFallStyle = null) {
    if (forcedFallStyle && FALL_STYLES.includes(forcedFallStyle)) {
      return forcedFallStyle;
    }
    const r = this.rng();
    if (this.combo >= 2 && r < 0.28) return 'launched';
    if (r < 0.30) return 'crumple';
    if (r < 0.55) return 'fall_back';
    if (r < 0.75) return 'flop_side';
    if (r < 0.90) return 'spin_drop';
    return 'launched';
  }

  punch(forcedFallStyle = null) {
    if (this.phase !== 'playing' || this.player.swingCooldown > 0) return false;
    this.player.swingTimer = 0.28;
    this.player.swingCooldown = 0.36;

    const best = this.getPunchTarget();
    if (!best) {
      this.events.push({ type: 'punchWhiff' });
      return true;
    }

    // スマホで移動しながらでも気持ちよく当たる近接エイム補正＆微踏み込み（迷惑客のみ）
    let dx = best.x - this.player.x;
    let dz = best.z - this.player.z;
    let d = Math.hypot(dx, dz) || 1;
    if (best.kind === 'nuisance') {
      const targetYaw = Math.atan2(dx, dz);
      this.player.yaw += normalizeAngle(targetYaw - this.player.yaw) * 0.45;
      if (d > 1.0) {
        const lunge = 0.18;
        const resolved = resolvePlayerCollision(
          this.player.x + (dx / d) * lunge,
          this.player.z + (dz / d) * lunge,
          0.42
        );
        this.player.x = resolved.x;
        this.player.z = resolved.z;
        dx = best.x - this.player.x;
        dz = best.z - this.player.z;
        d = Math.hypot(dx, dz) || 1;
      }
    }

    const fx = Math.sin(this.player.yaw);
    const fz = Math.cos(this.player.yaw);
    return this._knockoutCustomer(best, this.player.x, this.player.z, Math.atan2(fx, fz), false, forcedFallStyle);
  }

  _knockoutCustomer(best, attackerX, attackerZ, attackerYaw, isClerk = false, forcedFallStyle = null) {
    const dx = best.x - attackerX;
    const dz = best.z - attackerZ;
    const d = Math.hypot(dx, dz) || 1;
    const fx = Math.sin(attackerYaw);
    const fz = Math.cos(attackerYaw);

    // 打撃方向（攻撃者の正面寄り）
    const dirX = (dx / d) * 0.5 + fx * 0.5;
    const dirZ = (dz / d) * 0.5 + fz * 0.5;
    const dNorm = Math.hypot(dirX, dirZ) || 1;
    const ndx = dirX / dNorm;
    const ndz = dirZ / dNorm;

    const weapon = isClerk ? (this.aiClerk?.weapon || 'hammer') : 'hammer';
    const pickedFall =
      forcedFallStyle === null && weapon === 'bat' && this.rng() < 0.78
        ? 'launched'
        : forcedFallStyle;
    const fallStyle = this._pickFallStyle(pickedFall);
    const fallSide = this.rng() < 0.5 ? -1 : 1;

    best.state = 'launched';
    best.fallStyle = fallStyle;
    best.fallTime = 0;
    best.fallSide = fallSide;
    best.fallDirX = ndx;
    best.fallDirZ = ndz;
    best.thudPlayed = false;
    best.rotX = 0;
    best.rotZ = 0;
    best.spinX = 0;
    best.spinY = 0;
    best.spinZ = 0;

    if (fallStyle === 'crumple') {
      // その場でグニャッと脱力して崩れ落ちる
      best.vx = ndx * 0.9;
      best.vz = ndz * 0.9;
      best.vy = 0;
      best.timer = 2.8;
    } else if (fallStyle === 'fall_back') {
      // 少し後退してから仰向けにバタン
      best.vx = ndx * 2.8;
      best.vz = ndz * 2.8;
      best.vy = 0.5;
      best.yaw = Math.atan2(-ndx, -ndz);
      best.timer = 2.9;
    } else if (fallStyle === 'flop_side') {
      // 横にねじれてグニャリと崩れる
      best.vx = ndx * 2.0;
      best.vz = ndz * 2.0;
      best.vy = 0.2;
      best.timer = 2.8;
    } else if (fallStyle === 'spin_drop') {
      // クルッと回ってからヘナヘナ転倒
      best.vx = ndx * 2.4;
      best.vz = ndz * 2.4;
      best.vy = 0.3;
      best.spinY = fallSide * 10.5;
      best.timer = 2.9;
    } else {
      // 定番の豪快ぶっ飛び
      best.vx = ndx * 11.2;
      best.vz = ndz * 11.2;
      best.vy = 5.8;
      best.spinX = 8 + this.rng() * 5;
      best.spinZ = fallSide * (9 + this.rng() * 6);
      best.timer = 1.65;
    }

    if (best.kind === 'nuisance') {
      this.defeatedCount += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      const bonus = 500 + this.combo * 50;
      this.sales += bonus;
      this.rating = Math.min(100, this.rating + 6);
      const watchingClerk = !isClerk || Math.hypot(this.player.x, this.player.z) <= 22;
      if (!isClerk) {
        this.hitstopTimer = 0.06;
        this.shakeTimer = fallStyle === 'launched' ? 0.26 : 0.19;
      } else if (watchingClerk) {
        this.shakeTimer = 0.10;
      }
      if (watchingClerk) {
        const shouts = weapon === 'bat' ? BAT_SHOUTS : PUNCH_SHOUTS;
        this.shoutText = shouts[Math.floor(this.rng() * shouts.length)];
        this.shoutTimer = 1.05;
        this.events.push({
          type: 'punchHit',
          nuisanceType: best.nuisanceType,
          fallStyle,
          combo: this.combo,
          byClerk: isClerk,
          weapon,
          x: best.x,
          y: 1.25,
          z: best.z,
        });
        const clerkIcon = this.aiClerk?.icon || '👷';
        const clerkName = this.aiClerk?.name || '店員';
        const clerkMsg =
          weapon === 'bat'
            ? `⚾ ${clerkName}がカキーンと撃退！ +¥${bonus}`
            : `${clerkIcon} ${clerkName}が撃退！ +¥${bonus}`;
        this._setNotice(
          isClerk ? clerkMsg : `💥 撃退！ +¥${bonus}（${this.combo}連続）`,
          'good',
          1.8
        );
      }
    } else {
      this._clearCustomerCounterItems(best.uid);
      this.combo = 0;
      this.rating = Math.max(0, this.rating - 16);
      this.shakeTimer = 0.16;
      this.events.push({ type: 'punchWrong', fallStyle });
      this._setNotice('⚠ 普通のお客さんを殴ってしまった！ (-16%)', 'danger', 2.2);
      if (this.rating <= 0 && this.phase === 'playing') {
        this._triggerGameOver('暴力店員としてクビになった…');
      }
    }
    return true;
  }

  _scanItemCore(itemId) {
    const idx = this.counterItems.findIndex((it) => it.id === itemId);
    if (idx < 0) return false;
    const item = this.counterItems[idx];

    this.counterItems.splice(idx, 1);
    this.sales += item.price;
    this.events.push({
      type: 'scanItem',
      itemId: item.id,
      name: item.name,
      price: item.price,
      x: item.x,
      y: item.y + 0.14,
      z: item.z,
    });

    const remaining = this.counterItems.filter((it) => it.customerUid === item.customerUid).length;
    if (remaining === 0) {
      const cust = this.customers.find((c) => c.uid === item.customerUid);
      if (cust && cust.state === 'waiting') {
        this.servedCount += 1;
        this.rating = Math.min(100, this.rating + 4);
        cust.state = 'leaving';
        cust.targetX = SPOTS.doorway.x;
        cust.targetZ = SPOTS.spawnOutside.z;
        this.events.push({ type: 'checkout', price: cust.price });
        this._setNotice(`会計完了！ +¥${cust.price}`, 'good', 1.6);
      } else {
        this._setNotice(`ピッ！${item.name} ¥${item.price}`, 'good', 1.3);
      }
    } else {
      this._setNotice(`ピッ！${item.name} ¥${item.price}（残り${remaining}点）`, 'good', 1.3);
    }
    return true;
  }

  scanCounterItem(itemId) {
    if (this.phase !== 'playing') return false;
    const item = this.counterItems.find((it) => it.id === itemId);
    if (!item) return false;

    const dWork = dist2D(this.player.x, this.player.z, SPOTS.registerWork.x, SPOTS.registerWork.z);
    const dItem = dist2D(this.player.x, this.player.z, item.x, item.z);
    if (dWork > 3.6 && dItem > 3.2) {
      this._setNotice('レジに近づいてスキャン！', 'info', 1.4);
      return false;
    }
    return this._scanItemCore(itemId);
  }

  scanNextCounterItem() {
    if (this.counterItems.length === 0) return false;
    return this.scanCounterItem(this.counterItems[0].id);
  }

  getShelf(shelfId) {
    return this.shelves.find((s) => s.id === shelfId) || null;
  }

  consumeShelfStock(shelfId, amount = 1) {
    const s = this.getShelf(shelfId);
    if (!s || amount <= 0 || s.stock <= 0) return 0;
    const prev = s.stock;
    s.stock = Math.max(0, prev - amount);
    const consumed = prev - s.stock;
    if (s.stock === 0) {
      this.events.push({ type: 'shelfEmpty', shelfId: s.id, label: s.label });
    } else if (prev > SHELF_LOW_THRESHOLD && s.stock <= SHELF_LOW_THRESHOLD) {
      this.events.push({ type: 'shelfLow', shelfId: s.id, label: s.label, stock: s.stock });
    }
    return consumed;
  }

  isNearRestockSupply() {
    return dist2D(this.player.x, this.player.z, SPOTS.restockSupply.x, SPOTS.restockSupply.z) <= 2.65;
  }

  getNearbyRestockShelf(onlyDepleted = true) {
    let best = null;
    let bestDist = Infinity;
    for (const z of SHELF_ZONES) {
      if (
        Math.abs(this.player.x - z.x) > z.interactHalfX ||
        Math.abs(this.player.z - z.z) > z.interactHalfZ
      ) continue;
      const s = this.getShelf(z.id);
      if (!s) continue;
      if (onlyDepleted && s.stock >= s.maxStock) continue;
      const d = dist2D(this.player.x, this.player.z, z.x, z.z);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  pickupRestockBox() {
    if (this.phase !== 'playing' || this.player.carryingBox || !this.isNearRestockSupply()) return false;
    this.player.carryingBox = true;
    this.events.push({ type: 'pickupBox' });
    this._setNotice('📦 補充箱を持った！減った棚へ運ぼう', 'good', 2.0);
    return true;
  }

  restockShelf(shelfId = null) {
    if (this.phase !== 'playing' || !this.player.carryingBox) return false;
    const shelf = shelfId ? this.getShelf(shelfId) : this.getNearbyRestockShelf(true);
    if (!shelf || shelf.stock >= shelf.maxStock) return false;
    shelf.stock = shelf.maxStock;
    this.player.carryingBox = false;
    this.restockedCount += 1;
    this.sales += 200;
    this.rating = Math.min(100, this.rating + 4);
    this.events.push({
      type: 'restockShelf',
      shelfId: shelf.id,
      label: shelf.label,
      x: shelf.x,
      y: 1.2,
      z: shelf.z,
    });
    this._setNotice(`📦 ${shelf.label}を補充！ (+¥200)`, 'good', 1.8);
    return true;
  }

  getContextHint() {
    if (this.phase !== 'playing') return { action: null, label: '📟 レジ' };

    if (this.counterItems.length > 0) {
      const dWork = dist2D(this.player.x, this.player.z, SPOTS.registerWork.x, SPOTS.registerWork.z);
      const dQueue = dist2D(this.player.x, this.player.z, SPOTS.registerQueue.x, SPOTS.registerQueue.z);
      if (dWork <= 3.4 || dQueue <= 3.1) {
        return { action: 'checkout', label: `📟 スキャン (残${this.counterItems.length})` };
      }
    }

    for (const m of this.messes) {
      if (dist2D(this.player.x, this.player.z, m.x, m.z) <= 2.5) {
        return { action: 'clean', label: '🧹 片付ける' };
      }
    }

    if (this.player.carryingBox) {
      const shelf = this.getNearbyRestockShelf(true);
      if (shelf) {
        return { action: 'restock', label: `📦 ${shelf.shortLabel}を補充`, shelfId: shelf.id };
      }
    } else if (this.isNearRestockSupply()) {
      return { action: 'pickup_box', label: '📦 補充箱を持つ' };
    } else {
      const lowShelf = this.getNearbyRestockShelf(true);
      if (lowShelf && lowShelf.stock <= SHELF_LOW_THRESHOLD) {
        return { action: 'need_box', label: '📦 裏口で箱を取る' };
      }
    }

    return { action: null, label: '📟 レジ' };
  }

  interact() {
    if (this.phase !== 'playing') return false;
    const hint = this.getContextHint();

    if (hint.action === 'checkout') {
      return this.scanNextCounterItem();
    }

    if (hint.action === 'clean') {
      let bestIdx = -1;
      let bestDist = Infinity;
      this.messes.forEach((m, i) => {
        const d = dist2D(this.player.x, this.player.z, m.x, m.z);
        if (d <= 2.5 && d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      });
      if (bestIdx < 0) return false;
      this.messes.splice(bestIdx, 1);
      this.cleanedCount += 1;
      this.sales += 150;
      this.rating = Math.min(100, this.rating + 3);
      this.events.push({ type: 'cleanMess' });
      this._setNotice('✨ きれいに片付けた！ (+¥150)', 'good', 1.6);
      return true;
    }

    if (hint.action === 'restock') {
      return this.restockShelf(hint.shelfId);
    }

    if (hint.action === 'pickup_box') {
      return this.pickupRestockBox();
    }

    if (hint.action === 'need_box') {
      this._setNotice('📦 左奥のスタッフルーム前で補充箱を取ろう！', 'info', 2.0);
      return false;
    }

    return false;
  }

  _triggerGameOver(reason) {
    this.phase = 'gameover';
    this.phaseTime = 0;
    this.gameOverReason = reason;
    this.events.push({ type: 'gameover', reason });
  }

  _finishShift() {
    this.phaseTime = 0;
    if (this.rating >= 85 && this.defeatedCount >= 4) this.grade = 'S';
    else if (this.rating >= 65 && this.defeatedCount >= 2) this.grade = 'A';
    else if (this.rating >= 40) this.grade = 'B';
    else this.grade = 'C';

    // 10日経過ごとに車で帰宅する演出へ！
    if (this.day > 0 && this.day % COMMUTE_DAY_INTERVAL === 0) {
      this._beginCommute(false, true);
      return;
    }

    this.phase = 'clear';
    this.events.push({ type: 'clear', grade: this.grade, sales: this.sales });
  }

  _steerClerkToward(clerk, tx, tz, speed, dt) {
    let wx = tx;
    let wz = tz;
    const clerkInBooth = clerk.z < -3.15 && clerk.x < -1.55;
    const targetInBooth = tz < -3.15 && tx < -1.55;
    const clerkOut = clerk.z > 5.05;
    const targetOut = tz > 5.05;

    if (clerkInBooth && !targetInBooth) {
      wx = -1.0;
      wz = -3.95;
    } else if (!clerkInBooth && targetInBooth) {
      if (Math.abs(clerk.z + 3.95) > 0.55 || clerk.x > -0.75) {
        wx = -1.0;
        wz = -3.95;
      }
    } else if (clerkOut !== targetOut) {
      if (Math.abs(clerk.x) > 0.75 || Math.abs(clerk.z - 5.0) > 0.65) {
        wx = SPOTS.doorway.x;
        wz = SPOTS.doorway.z;
      }
    }
    this._moveToward(clerk, wx, wz, speed, dt);
  }

  _tryClerkChaseNuisance(clerk, dt, defer, chaseSpeed) {
    if (clerk.handlesNuisance === false) return false;
    let bestNuis = null;
    let bestDist = Infinity;
    for (const c of this.customers) {
      if (c.kind !== 'nuisance' || c.state === 'launched') continue;
      if (c.state === 'breaching' && c.y > 2.2) continue;
      if (clerk.indoorOnlyNuisance && c.outdoor) continue;
      if (clerk.nuisanceActingOnly && c.state !== 'acting' && c.state !== 'escaping') continue;
      if (defer && dist2D(this.player.x, this.player.z, c.x, c.z) <= 2.5) continue;
      const d = dist2D(clerk.x, clerk.z, c.x, c.z);
      if (d < bestDist) {
        bestDist = d;
        bestNuis = c;
      }
    }
    if (!bestNuis) return false;
    clerk.state = 'chase_nuisance';
    clerk.targetUid = bestNuis.uid;
    const reach = clerk.weapon === 'bat' ? 1.7 : 1.65;
    if (bestDist <= reach) {
      clerk.yaw = Math.atan2(bestNuis.x - clerk.x, bestNuis.z - clerk.z);
      if (clerk.swingCooldown <= 0) {
        clerk.swingTimer = clerk.weapon === 'bat' ? 0.34 : 0.30;
        clerk.swingCooldown = 0.55;
        this._knockoutCustomer(bestNuis, clerk.x, clerk.z, clerk.yaw, true);
      }
    } else {
      this._steerClerkToward(clerk, bestNuis.x, bestNuis.z, chaseSpeed, dt);
    }
    return true;
  }

  _stepAiClerk(dt) {
    const clerk = this.aiClerk;
    if (!clerk) return;
    clerk.animTime += dt;
    if (clerk.swingTimer > 0) clerk.swingTimer = Math.max(0, clerk.swingTimer - dt);
    if (clerk.swingCooldown > 0) clerk.swingCooldown = Math.max(0, clerk.swingCooldown - dt);
    if (clerk.scanCooldown > 0) clerk.scanCooldown = Math.max(0, clerk.scanCooldown - dt);

    const defer = Boolean(clerk.deferToPlayer);
    const clerkIcon = clerk.icon || '👷';
    const clerkName = clerk.name || '店員';
    const baseSpeed = clerk.speed ?? 3.2;
    const chaseSpeed = clerk.chaseSpeed ?? 4.2;

    // 1. primary（ゲンタ・レン・見学オート）は迷惑客撃退を最優先
    if (clerk.nuisancePriority !== 'secondary' && this._tryClerkChaseNuisance(clerk, dt, defer, chaseSpeed)) {
      return;
    }

    // 2. カウンター上の商品を自動スキャン（シフト中はプレイヤーがレジ前にいる間は譲る）
    const playerAtRegister = defer && dist2D(this.player.x, this.player.z, SPOTS.registerWork.x, SPOTS.registerWork.z) <= 2.8;
    if (clerk.handlesCheckout !== false && this.counterItems.length > 0 && !playerAtRegister) {
      const regSpot = defer ? (SPOTS.coworkerRegister || SPOTS.registerWork) : SPOTS.registerWork;
      const dReg = Math.min(
        dist2D(clerk.x, clerk.z, regSpot.x, regSpot.z),
        dist2D(clerk.x, clerk.z, SPOTS.registerWork.x, SPOTS.registerWork.z)
      );
      if (dReg <= (defer ? 1.35 : 0.85)) {
        clerk.state = 'idle_register';
        clerk.yaw = 0.0;
        if (clerk.scanCooldown <= 0) {
          this._scanItemCore(this.counterItems[0].id);
          clerk.scanCooldown = clerk.scanInterval ?? 0.55;
        }
      } else {
        clerk.state = 'to_register';
        this._steerClerkToward(clerk, regSpot.x, regSpot.z, baseSpeed, dt);
      }
      return;
    }

    // 3. 散らかったゴミを掃除（プレイヤー至近のゴミは譲る）
    if (clerk.handlesClean !== false && this.messes.length > 0) {
      let targetMess = null;
      let targetMessIdx = -1;
      let bestMDist = Infinity;
      for (let i = 0; i < this.messes.length; i++) {
        const m = this.messes[i];
        if (defer && dist2D(this.player.x, this.player.z, m.x, m.z) <= 2.2) continue;
        const dm = dist2D(clerk.x, clerk.z, m.x, m.z);
        if (dm < bestMDist) {
          bestMDist = dm;
          targetMess = m;
          targetMessIdx = i;
        }
      }
      if (targetMess) {
        if (bestMDist <= 1.2) {
          this.messes.splice(targetMessIdx, 1);
          this.cleanedCount += 1;
          this.sales += 150;
          if (defer) this.rating = Math.min(100, this.rating + 2);
          this.events.push({ type: 'cleanMess' });
          this._setNotice(`🧹 ${clerkName}が片付けた！`, 'good', 1.2);
        } else {
          clerk.state = 'to_mess';
          this._steerClerkToward(clerk, targetMess.x, targetMess.z, baseSpeed, dt);
        }
        return;
      }
    }

    // 4. 在庫が減った棚を補充（プレイヤーが箱を持って近くにいる棚は避ける）
    if (clerk.handlesRestock !== false) {
      const playerTargetShelf = defer && this.player.carryingBox ? this.getNearbyRestockShelf(true) : null;
      const threshold = clerk.restockThreshold ?? SHELF_LOW_THRESHOLD;
      if (clerk.carryingBox) {
        let targetShelf = this.getShelf(clerk.restockShelfId);
        if (
          !targetShelf ||
          targetShelf.stock >= targetShelf.maxStock ||
          (playerTargetShelf && targetShelf.id === playerTargetShelf.id)
        ) {
          targetShelf = this.shelves
            .filter((s) => s.stock < s.maxStock && (!playerTargetShelf || s.id !== playerTargetShelf.id))
            .sort((a, b) => a.stock - b.stock)[0] || targetShelf;
        }
        if (targetShelf && targetShelf.stock < targetShelf.maxStock) {
          const zone = SHELF_ZONES.find((z) => z.id === targetShelf.id);
          const spot = zone?.restockSpots?.[0] || { x: targetShelf.x, z: targetShelf.z };
          const ds = dist2D(clerk.x, clerk.z, spot.x, spot.z);
          if (ds <= 1.25) {
            targetShelf.stock = targetShelf.maxStock;
            clerk.carryingBox = false;
            clerk.restockShelfId = null;
            this.restockedCount += 1;
            if (defer) {
              this.sales += 150;
              this.rating = Math.min(100, this.rating + 3);
            }
            this.events.push({
              type: 'restockShelf',
              shelfId: targetShelf.id,
              label: targetShelf.label,
              x: targetShelf.x,
              y: 1.2,
              z: targetShelf.z,
              byClerk: true,
            });
            this._setNotice(`${clerkIcon} ${clerkName}が${targetShelf.shortLabel}を補充！`, 'good', 1.4);
          } else {
            clerk.state = 'to_restock';
            this._steerClerkToward(clerk, spot.x, spot.z, baseSpeed, dt);
          }
          return;
        }
        clerk.carryingBox = false;
        clerk.restockShelfId = null;
      } else {
        const lowShelf = this.shelves
          .filter((s) => s.stock <= threshold && (!playerTargetShelf || s.id !== playerTargetShelf.id))
          .sort((a, b) => a.stock - b.stock)[0];
        if (lowShelf) {
          const dp = dist2D(clerk.x, clerk.z, SPOTS.restockSupply.x, SPOTS.restockSupply.z);
          if (dp <= 1.2) {
            clerk.carryingBox = true;
            clerk.restockShelfId = lowShelf.id;
            this.events.push({ type: 'pickupBox', byClerk: true });
          } else {
            clerk.state = 'to_supply';
            this._steerClerkToward(clerk, SPOTS.restockSupply.x, SPOTS.restockSupply.z, baseSpeed, dt);
          }
          return;
        }
      }
    }

    // 4.5 secondary（ミナミ・ハルカ）は本務が空いたら店内迷惑客をバットで一閃！
    if (clerk.nuisancePriority === 'secondary' && this._tryClerkChaseNuisance(clerk, dt, defer, chaseSpeed)) {
      return;
    }

    // 5. 待機位置（レンはプレイヤーがレジ前にいる間は通路奥へ自然に退く）
    let idleSpot = SPOTS[clerk.idleSpotKey] || SPOTS.registerWork;
    if (defer && clerk.coworkerId === 'ren' && dist2D(this.player.x, this.player.z, SPOTS.registerWork.x, SPOTS.registerWork.z) <= 2.6) {
      idleSpot = SPOTS.coworkerAisle;
    }
    const dIdle = dist2D(clerk.x, clerk.z, idleSpot.x, idleSpot.z);
    if (dIdle > 0.35) {
      clerk.state = 'to_register';
      this._steerClerkToward(clerk, idleSpot.x, idleSpot.z, Math.min(3.2, baseSpeed), dt);
    } else {
      clerk.state = 'idle_register';
      clerk.yaw = 0.2;
    }
  }

  _moveToward(c, tx, tz, speed, dt) {
    const dx = tx - c.x;
    const dz = tz - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) return true;
    const step = Math.min(d, speed * dt);
    c.x += (dx / d) * step;
    c.z += (dz / d) * step;
    c.yaw = Math.atan2(dx, dz);
    return d <= step + 0.08;
  }

  step(rawDt) {
    const dt = Math.max(0, Math.min(0.05, rawDt || 0));

    if (this.phase === 'commute_home') {
      this.phaseTime += dt;
      this.commuteTimer += dt;
      const targetDoor = this.commuteTimer < 2.2 ? 1 : 0;
      this.doorOpen += (targetDoor - this.doorOpen) * Math.min(1, dt * 4);
      if (this.commuteTimer >= COMMUTE_DURATION) this.skipCommute();
      return;
    }

    if (this.phase !== 'playing' && this.phase !== 'spectate') {
      this.phaseTime += dt;
      return;
    }

    const isSpectate = this.phase === 'spectate';
    this.phaseTime += dt;
    if (this.player.swingTimer > 0) this.player.swingTimer = Math.max(0, this.player.swingTimer - dt);
    if (this.player.swingCooldown > 0) this.player.swingCooldown = Math.max(0, this.player.swingCooldown - dt);
    if (this.blastCooldown > 0) this.blastCooldown = Math.max(0, this.blastCooldown - dt);
    if (this.restoreCooldown > 0) this.restoreCooldown = Math.max(0, this.restoreCooldown - dt);
    if (this.shoutTimer > 0) this.shoutTimer = Math.max(0, this.shoutTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.notice && !this.notice.essential && !this.isNearStoreForHUD()) this.notice = null;
    if (this.notice) {
      this.notice.timer -= dt;
      if (this.notice.timer <= 0) this.notice = null;
    }

    for (const item of this.counterItems) {
      if (item.placeAnim < 1) item.placeAnim = Math.min(1, item.placeAnim + dt * 4.5);
    }

    // ヒットストップ（一瞬だけ時間を止めて殴った快感を演出）
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (!isSpectate) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this._finishShift();
        return;
      }
    }

    // 見学モード中のドライブ慣性＆空飛行の上昇・下降を毎フレーム更新
    if (this.phase === 'spectate') {
      const p = this.player;
      if (p.travelMode === 'drive') {
        if (!p.lastDriveInput) {
          const drag = 6.5 * dt;
          if (Math.abs(p.carSpeed) <= drag) p.carSpeed = 0;
          else p.carSpeed -= Math.sign(p.carSpeed) * drag;
        }
        p.lastDriveInput = false;
        driveStep(this,dt);
        if (!p.looking && Math.abs(p.carSpeed) > 0.6) {
          const diff = normalizeAngle(p.carYaw - p.yaw);
          p.yaw += diff * Math.min(1, dt * 4.5);
        }
      } else if (p.travelMode === 'fly') {
        if (Math.abs(p.flyInputY) > 0.01) {
          const climbSpeed = 28.0 + p.alt * 0.35;
          p.alt = clamp(p.alt + p.flyInputY * climbSpeed * dt, 4.0, 420.0);
        }
      }
    }

    // スポーン管理（通常客＆迷惑客）
    const activeNormal = this.customers.filter((c) => c.kind === 'normal' && c.state !== 'launched').length;
    const activeNuisance = this.customers.filter((c) => c.kind === 'nuisance' && c.state !== 'launched').length;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && activeNormal < 3) {
      this.spawnNormalCustomer();
      this.spawnTimer = Math.max(3.8, 7.2 - this.day * 0.35) + this.rng() * 1.6;
    }

    // 通常プレイ時は棚の商品がじわじわ自然に売れて減っていく（最低1個は残す）
    if (this.spawnTimer < 900) {
      this.stockDrainTimer -= dt;
      if (this.stockDrainTimer <= 0) {
        const drainable = this.shelves.filter((s) => s.stock > 1);
        if (drainable.length > 0) {
          const pick = drainable[Math.floor(this.rng() * drainable.length)];
          this.consumeShelfStock(pick.id, 1);
        }
        this.stockDrainTimer = 4.8 + this.rng() * 2.4;
      }
    }

    this.nuisanceTimer -= dt;
    const maxNuisance = Math.min(3, 2 + Math.floor(this.day / 2));
    if (this.nuisanceTimer <= 0 && activeNuisance < maxNuisance) {
      this.spawnNuisance();
      this.nuisanceTimer = Math.max(5.5, 9.8 - this.day * 0.5) + this.rng() * 2.5;
    }

    // 自動ドアセンサー（プレイヤー＆AI店員の出入りでも自動開閉！）＆冷蔵庫扉
    let anyoneAtDoor =
      (Math.abs(this.player.x) < 1.95 && this.player.z > 3.1 && this.player.z < 7.0) ||
      (this.aiClerk && Math.abs(this.aiClerk.x) < 1.95 && this.aiClerk.z > 3.1 && this.aiClerk.z < 7.0);
    let fridgeOccupied = false;

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      // Only outside in spectate mode. Keep the customer on the pavement until upright.
      if(isSpectate && c.z>5.18 && c.reaction?.active && c.state!=='launched')continue;
      c.animTime += dt;
      if (c.placeTimer > 0) c.placeTimer = Math.max(0, c.placeTimer - dt);

      if (c.state === 'launched') {
        c.fallTime += dt;
        if (c.fallStyle === 'launched') {
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          c.vy -= 16.5 * dt;
          c.rotX += c.spinX * dt;
          c.rotZ += c.spinZ * dt;
          if (c.y < 0) {
            c.y = 0;
            if (!c.thudPlayed) {
              c.thudPlayed = true;
              this.events.push({ type: 'ragdollThud', fallStyle: 'launched', intensity: 'crash' });
            }
            c.vy = Math.abs(c.vy) * 0.45;
            c.vx *= 0.72;
            c.vz *= 0.72;
          }
        } else {
          // 接地型ラグドール（crumple / fall_back / flop_side / spin_drop）
          const damp = Math.exp(-5.8 * dt);
          c.vx *= damp;
          c.vz *= damp;
          const nextPos = resolvePlayerCollision(c.x + c.vx * dt, c.z + c.vz * dt, 0.36);
          c.x = nextPos.x;
          c.z = nextPos.z;
          c.y = Math.max(0, c.y + c.vy * dt);
          c.vy -= 14 * dt;
          if (c.y === 0 && c.vy < 0) c.vy = 0;
          if (c.fallStyle === 'spin_drop') {
            c.yaw += (c.spinY || 0) * dt * Math.max(0, 1 - c.fallTime * 1.9);
          }
          const thudAt = c.fallStyle === 'crumple' ? 0.25 : c.fallStyle === 'spin_drop' ? 0.60 : 0.28;
          if (!c.thudPlayed && c.fallTime >= thudAt) {
            c.thudPlayed = true;
            this.events.push({ type: 'ragdollThud', fallStyle: c.fallStyle, intensity: 'dosa' });
          }
        }
        c.timer -= dt;
        if (c.timer <= 0 || Math.abs(c.x) > 22 || Math.abs(c.z) > 30) {
          this.customers.splice(i, 1);
        }
        continue;
      }

      if (Math.abs(c.x) < 1.9 && c.z > 3.5 && c.z < 6.4) {
        anyoneAtDoor = true;
      }

      if (c.kind === 'normal') {
        if (c.state === 'entering') {
          if(isSpectate && c.reaction?.resumeDoor){
            // A displaced customer must approach the entrance before resuming the aisle route.
            if(this._moveToward(c, SPOTS.doorway.x, SPOTS.doorway.z, 2.15, dt))delete c.reaction.resumeDoor;
          } else if (this._moveToward(c, c.targetX, c.targetZ, 2.15, dt)) {
            c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
            c.state = 'browsing';
          }
        } else if (c.state === 'browsing') {
          c.timer -= dt;
          if (c.timer <= 0) {
            const shelf = this.getShelf(c.shelfId || 'gondola_left');
            if (shelf && shelf.stock <= 0) {
              this.stockoutCount += 1;
              this.rating = Math.max(0, this.rating - 6);
              this.events.push({ type: 'stockout', shelfId: shelf.id, label: shelf.label });
              this._setNotice(`⚠ ${shelf.label}が売り切れ！補充して！ (-6%)`, 'danger', 2.4);
              c.state = 'leaving';
              c.targetX = SPOTS.doorway.x;
              c.targetZ = SPOTS.spawnOutside.z;
            } else {
              if (shelf) {
                const take = Math.min(shelf.stock, c.basketItems.length);
                this.consumeShelfStock(shelf.id, take);
                if (take < c.basketItems.length) {
                  c.basketItems = c.basketItems.slice(0, take);
                  c.price = c.basketItems.reduce((acc, it) => acc + it.price, 0);
                  c.itemName = c.basketItems[0]?.name || c.itemName;
                }
              }
              c.state = 'to_register';
              c.targetX = SPOTS.registerQueue.x;
              c.targetZ = SPOTS.registerQueue.z;
            }
          }
        } else if (c.state === 'to_register') {
          if (this._moveToward(c, c.targetX, c.targetZ, 2.25, dt)) {
            c.yaw = Math.PI; // カウンター側を向く
            c.state = 'waiting';
            this._placeCustomerItemsOnCounter(c);
          }
        } else if (c.state === 'waiting') {
          c.patience -= dt;
          if (c.patience <= 0) {
            this._clearCustomerCounterItems(c.uid);
            this.rating = Math.max(0, this.rating - 10);
            this._setNotice('お客様を待たせすぎた… (-10%)', 'danger', 2.0);
            c.state = 'leaving';
            c.targetX = SPOTS.doorway.x;
            c.targetZ = SPOTS.spawnOutside.z;
          }
        } else if (c.state === 'leaving') {
          if (this._moveToward(c, c.targetX, c.targetZ, 2.4, dt)) {
            this.customers.splice(i, 1);
          }
        }
      } else {
        // nuisance
        const def = NUISANCE_TYPES[c.nuisanceType];
        if (c.state === 'breaching') {
          if (c.breachType === 'ceiling') {
            c.y += c.vy * dt;
            c.vy -= 18 * dt;
            if (c.y <= 3.35 && !c.breachTriggered) {
              c.breachTriggered = true;
              this.breaches.push({ id: this.nextUid++, kind: 'ceiling', x: c.x, y: 3.275, z: c.z });
              this.shakeTimer = Math.max(this.shakeTimer, 0.34);
              this.events.push({ type: 'breachCrash', kind: 'ceiling', x: c.x, y: 3.22, z: c.z });
            }
            if (c.y <= 0) {
              c.y = 0;
              c.vy = 0;
              c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
              c.state = 'acting';
              this.events.push({ type: 'ragdollThud', fallStyle: 'crumple', intensity: 'crash' });
            }
          } else if (c.breachType === 'wall') {
            c.x += c.vx * dt;
            c.vx = Math.max(2.4, c.vx * Math.exp(-2.2 * dt));
            if (c.x >= -5.9 && !c.breachTriggered) {
              c.breachTriggered = true;
              this.breaches.push({ id: this.nextUid++, kind: 'wall', x: -5.77, y: 1.18, z: c.z });
              this.shakeTimer = Math.max(this.shakeTimer, 0.36);
              this.events.push({ type: 'breachCrash', kind: 'wall', x: -5.65, y: 1.25, z: c.z });
            }
            if (c.x >= c.targetX) {
              c.x = c.targetX;
              c.vx = 0;
              c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
              c.state = 'acting';
            }
          }
        } else if (c.state === 'to_target') {
          if (this._moveToward(c, c.targetX, c.targetZ, c.nuisanceType === 'shoplifter' ? 2.8 : 2.35, dt)) {
            c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
            c.state = 'acting';
          }
        } else if (c.state === 'acting') {
          if (c.nuisanceType === 'fridge') fridgeOccupied = true;
          this.rating = Math.max(0, this.rating - def.drainPerSec * dt);
          c.timer -= dt;
          if (c.outdoor) {
            c.fxTimer -= dt;
            if (c.fxTimer <= 0) {
              c.fxTimer = 1.4 + this.rng() * 0.9;
              if (c.nuisanceType === 'fireworks') {
                this.events.push({ type: 'fireworkPop', x: c.x, y: 1.5, z: c.z });
              } else if (c.nuisanceType === 'car_kicker') {
                this.events.push({ type: 'carAlarm', x: -3.2, y: 0.9, z: 8.2 });
              } else if (c.nuisanceType === 'boombox' || c.nuisanceType === 'drunk') {
                this.events.push({ type: 'streetNoise', kind: c.nuisanceType, x: c.x, z: c.z });
              }
            }
          }
          if (c.nuisanceType === 'shoplifter' && c.timer <= 0) {
            this.consumeShelfStock('bento_case', 3);
            c.state = 'escaping';
            c.targetX = SPOTS.doorway.x;
            c.targetZ = SPOTS.spawnOutside.z;
            this._setNotice('🏃 万引き犯が逃げてる！殴って止めろ！', 'danger', 2.2);
          } else if (c.nuisanceType === 'fridge' && !c.stockDamaged && c.timer <= 0) {
            c.stockDamaged = true;
            this.consumeShelfStock('drink_cooler', 2);
          } else if (
            !c.messSpawned &&
            c.timer <= 0 &&
            (c.nuisanceType === 'graffiti' || c.nuisanceType === 'wrecker' || c.nuisanceType === 'litterer')
          ) {
            c.messSpawned = true;
            if (c.nuisanceType === 'wrecker') {
              this.consumeShelfStock('gondola_left', 3);
            }
            this.messes.push({
              id: this.nextUid++,
              kind: c.nuisanceType === 'graffiti' ? 'graffiti' : 'trash',
              x: c.x,
              z: c.z,
            });
          }
        } else if (c.state === 'escaping') {
          if (this._moveToward(c, c.targetX, c.targetZ, 3.05, dt)) {
            this.rating = Math.max(0, this.rating - 18);
            this._setNotice('万引き犯に逃げられた！ (-18%)', 'danger', 2.2);
            this.customers.splice(i, 1);
          }
        }
      }
    }

    // 自動ドア＆冷蔵庫扉アニメーション補間
    this.sensorActive = anyoneAtDoor;
    const targetDoor = anyoneAtDoor ? 1 : 0;
    this.doorOpen += (targetDoor - this.doorOpen) * Math.min(1, dt * 6);
    const targetFridge = fridgeOccupied ? 1 : 0;
    this.fridgeOpen += (targetFridge - this.fridgeOpen) * Math.min(1, dt * 5);

    if (this.aiClerk) {
      this._stepAiClerk(dt);
    }
    if (isSpectate) {
      this.rating = Math.max(10, this.rating);
    } else if (this.rating <= 0) {
      this._triggerGameOver('店の評判が地に落ちた…');
    }
  }
}
