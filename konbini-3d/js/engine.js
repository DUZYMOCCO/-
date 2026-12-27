/**
 * 僕、アルバイトォォ！3D — 純粋アクション＆バイトシミュレーション（DOM/Three非依存）
 */
import {
  STORE_BOUNDS,
  COLLIDERS,
  COUNTER_SLOTS,
  FRONT_WALL_COLLIDERS,
  EXTERIOR_COLLIDERS,
  SPOTS,
  resolvePlayerCollision,
} from './store-layout.js?v=5';

export {
  STORE_BOUNDS,
  COLLIDERS,
  COUNTER_SLOTS,
  FRONT_WALL_COLLIDERS,
  EXTERIOR_COLLIDERS,
  SPOTS,
  resolvePlayerCollision,
};

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export const SHIFT_DURATION = 90;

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
};

export const NUISANCE_LIST = Object.values(NUISANCE_TYPES);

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
    this.reset(false);
  }

  reset(nextDay = false) {
    if (nextDay) this.day += 1;
    else this.day = 1;
    this._initShift();
    this.phase = 'title';
  }

  _initShift() {
    this.phase = 'playing';
    this.timeLeft = SHIFT_DURATION;
    this.rating = 100;
    this.sales = 0;
    this.defeatedCount = 0;
    this.servedCount = 0;
    this.cleanedCount = 0;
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
    };

    this.customers = [];
    this.counterItems = [];
    this.messes = [];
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
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  _setNotice(text, tone = 'info', duration = 2.0) {
    this.notice = { text, tone, timer: duration };
  }

  movePlayer(forward, strafe, dt) {
    if (this.phase !== 'playing') return;
    const mag = Math.hypot(forward, strafe);
    if (mag < 1e-3) return;
    const nf = mag > 1 ? forward / mag : forward;
    const ns = mag > 1 ? strafe / mag : strafe;

    const speed = 4.3;
    const fx = Math.sin(this.player.yaw);
    const fz = Math.cos(this.player.yaw);
    const rx = -Math.cos(this.player.yaw);
    const rz = Math.sin(this.player.yaw);

    const nx = this.player.x + (fx * nf + rx * ns) * speed * dt;
    const nz = this.player.z + (fz * nf + rz * ns) * speed * dt;
    const resolved = resolvePlayerCollision(nx, nz, 0.42);
    this.player.x = resolved.x;
    this.player.z = resolved.z;
  }

  turnPlayer(dYaw, dPitch = 0) {
    if (this.phase !== 'playing') return;
    this.player.yaw += dYaw;
    this.player.pitch = clamp(this.player.pitch + dPitch, -0.75, 0.65);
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
    const def = forcedType && NUISANCE_TYPES[forcedType]
      ? NUISANCE_TYPES[forcedType]
      : NUISANCE_LIST[Math.floor(this.rng() * NUISANCE_LIST.length)];
    const cust = {
      uid: this.nextUid++,
      kind: 'nuisance',
      nuisanceType: def.id,
      archetype: def.archetype,
      hairStyle: def.hairStyle,
      hairColor: def.id === 'graffiti' ? '#eab308' : '#1b1a1c',
      heightScale: 0.98 + this.rng() * 0.08,
      label: def.label,
      icon: def.icon,
      shirt: def.shirt,
      pants: def.pants,
      x: SPOTS.spawnOutside.x + (this.rng() - 0.5) * 0.5,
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
      state: 'to_target', // 'to_target' | 'acting' | 'escaping' | 'launched'
      targetX: def.spot.x,
      targetZ: def.spot.z,
      faceX: def.spot.faceX,
      faceZ: def.spot.faceZ,
      timer: def.id === 'shoplifter' ? 1.4 : 4.2,
      messSpawned: false,
      animTime: this.rng() * 10,
      shout: def.shout,
    };
    this.customers.push(cust);
    this.events.push({ type: 'doorChime' });
    this.events.push({ type: 'nuisanceAlert', nuisanceType: def.id, label: def.label });
    this._setNotice(`${def.icon} ${def.label} 侵入！殴って追い出せ！`, 'danger', 2.4);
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

    // 打撃方向（プレイヤーの正面寄り）
    const dirX = (dx / d) * 0.5 + fx * 0.5;
    const dirZ = (dz / d) * 0.5 + fz * 0.5;
    const dNorm = Math.hypot(dirX, dirZ) || 1;
    const ndx = dirX / dNorm;
    const ndz = dirZ / dNorm;

    const fallStyle = this._pickFallStyle(forcedFallStyle);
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
      this.hitstopTimer = 0.06;
      this.shakeTimer = fallStyle === 'launched' ? 0.26 : 0.19;
      this.shoutText = PUNCH_SHOUTS[Math.floor(this.rng() * PUNCH_SHOUTS.length)];
      this.shoutTimer = 1.05;
      this.events.push({
        type: 'punchHit',
        nuisanceType: best.nuisanceType,
        fallStyle,
        combo: this.combo,
        x: best.x,
        y: 1.25,
        z: best.z,
      });
      this._setNotice(`💥 撃退！ +¥${bonus}（${this.combo}連続）`, 'good', 1.8);
    } else {
      this._clearCustomerCounterItems(best.uid);
      this.combo = 0;
      this.rating = Math.max(0, this.rating - 16);
      this.shakeTimer = 0.16;
      this.events.push({ type: 'punchWrong', fallStyle });
      this._setNotice('⚠ 普通のお客さんを殴ってしまった！ (-16%)', 'danger', 2.2);
      if (this.rating <= 0) {
        this._triggerGameOver('暴力店員としてクビになった…');
      }
    }
    return true;
  }

  scanCounterItem(itemId) {
    if (this.phase !== 'playing') return false;
    const idx = this.counterItems.findIndex((it) => it.id === itemId);
    if (idx < 0) return false;
    const item = this.counterItems[idx];

    const dWork = dist2D(this.player.x, this.player.z, SPOTS.registerWork.x, SPOTS.registerWork.z);
    const dItem = dist2D(this.player.x, this.player.z, item.x, item.z);
    if (dWork > 3.6 && dItem > 3.2) {
      this._setNotice('レジに近づいてスキャン！', 'info', 1.4);
      return false;
    }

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

  scanNextCounterItem() {
    if (this.counterItems.length === 0) return false;
    return this.scanCounterItem(this.counterItems[0].id);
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

    return false;
  }

  _triggerGameOver(reason) {
    this.phase = 'gameover';
    this.phaseTime = 0;
    this.gameOverReason = reason;
    this.events.push({ type: 'gameover', reason });
  }

  _finishShift() {
    this.phase = 'clear';
    this.phaseTime = 0;
    if (this.rating >= 85 && this.defeatedCount >= 4) this.grade = 'S';
    else if (this.rating >= 65 && this.defeatedCount >= 2) this.grade = 'A';
    else if (this.rating >= 40) this.grade = 'B';
    else this.grade = 'C';
    this.events.push({ type: 'clear', grade: this.grade, sales: this.sales });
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

    if (this.phase !== 'playing') {
      this.phaseTime += dt;
      return;
    }

    this.phaseTime += dt;
    if (this.player.swingTimer > 0) this.player.swingTimer = Math.max(0, this.player.swingTimer - dt);
    if (this.player.swingCooldown > 0) this.player.swingCooldown = Math.max(0, this.player.swingCooldown - dt);
    if (this.shoutTimer > 0) this.shoutTimer = Math.max(0, this.shoutTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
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

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this._finishShift();
      return;
    }

    // スポーン管理（通常客＆迷惑客）
    const activeNormal = this.customers.filter((c) => c.kind === 'normal' && c.state !== 'launched').length;
    const activeNuisance = this.customers.filter((c) => c.kind === 'nuisance' && c.state !== 'launched').length;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && activeNormal < 2) {
      this.spawnNormalCustomer();
      this.spawnTimer = Math.max(4.5, 8.5 - this.day * 0.4) + this.rng() * 2.0;
    }

    this.nuisanceTimer -= dt;
    const maxNuisance = Math.min(3, 1 + Math.floor(this.day / 2));
    if (this.nuisanceTimer <= 0 && activeNuisance < maxNuisance) {
      this.spawnNuisance();
      this.nuisanceTimer = Math.max(5.5, 10.5 - this.day * 0.6) + this.rng() * 2.5;
    }

    // 自動ドアセンサー（プレイヤー自身の出入りでも自動開閉！）＆冷蔵庫扉
    let anyoneAtDoor =
      Math.abs(this.player.x) < 1.95 && this.player.z > 3.1 && this.player.z < 7.0;
    let fridgeOccupied = false;

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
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
          if (!c.thudPlayed && c.fallTime >= 0.28) {
            c.thudPlayed = true;
            this.events.push({ type: 'ragdollThud', fallStyle: c.fallStyle });
          }
        }
        c.timer -= dt;
        if (c.timer <= 0 || Math.abs(c.x) > 18 || Math.abs(c.z) > 24) {
          this.customers.splice(i, 1);
        }
        continue;
      }

      if (Math.abs(c.x) < 1.9 && c.z > 3.5 && c.z < 6.4) {
        anyoneAtDoor = true;
      }

      if (c.kind === 'normal') {
        if (c.state === 'entering') {
          if (this._moveToward(c, c.targetX, c.targetZ, 2.15, dt)) {
            c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
            c.state = 'browsing';
          }
        } else if (c.state === 'browsing') {
          c.timer -= dt;
          if (c.timer <= 0) {
            c.state = 'to_register';
            c.targetX = SPOTS.registerQueue.x;
            c.targetZ = SPOTS.registerQueue.z;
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
        if (c.state === 'to_target') {
          if (this._moveToward(c, c.targetX, c.targetZ, c.nuisanceType === 'shoplifter' ? 2.8 : 2.35, dt)) {
            c.yaw = Math.atan2(c.faceX - c.x, c.faceZ - c.z);
            c.state = 'acting';
          }
        } else if (c.state === 'acting') {
          if (c.nuisanceType === 'fridge') fridgeOccupied = true;
          this.rating = Math.max(0, this.rating - def.drainPerSec * dt);
          c.timer -= dt;
          if (c.nuisanceType === 'shoplifter' && c.timer <= 0) {
            c.state = 'escaping';
            c.targetX = SPOTS.doorway.x;
            c.targetZ = SPOTS.spawnOutside.z;
            this._setNotice('🏃 万引き犯が逃げてる！殴って止めろ！', 'danger', 2.2);
          } else if (!c.messSpawned && c.timer <= 0 && (c.nuisanceType === 'graffiti' || c.nuisanceType === 'wrecker')) {
            c.messSpawned = true;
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

    if (this.rating <= 0) {
      this._triggerGameOver('店の評判が地に落ちた…');
    }
  }
}
