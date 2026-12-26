/**
 * 深夜コンビニ・四番街店 — 純粋ゲームシミュレーションエンジン（DOM非依存）
 * 00:00〜05:00 のシフト運営・毎時間のルール追加・防犯カメラ・裏口監視・設備投資。
 */
import {
  SHIFT_HOURS,
  CUSTOMERS_PER_HOUR,
  TOTAL_CUSTOMERS,
  RULES,
  RULES_BY_ID,
  CHARACTERS,
  CHARACTERS_BY_ID,
  NORMAL_ITEMS,
  ANOMALY_ITEMS,
  UPGRADES,
  UPGRADES_BY_ID,
  getUpgradeCost,
  getStoreLineup,
  buildShift,
} from './rules.js?v=2';

export {
  SHIFT_HOURS,
  CUSTOMERS_PER_HOUR,
  TOTAL_CUSTOMERS,
  RULES,
  RULES_BY_ID,
  CHARACTERS,
  CHARACTERS_BY_ID,
  NORMAL_ITEMS,
  ANOMALY_ITEMS,
  UPGRADES,
  UPGRADES_BY_ID,
  getUpgradeCost,
  getStoreLineup,
  buildShift,
};

export function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatHour(hour) {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function defaultSaveData() {
  return {
    day: 1,
    cash: 0,
    totalClears: 0,
    bestDaySales: 0,
    upgrades: {
      extra_light: 0,
      hd_cctv: 0,
      backdoor_sensor: 0,
      premium_stock: 0,
      salt_ward: 0,
    },
  };
}

export class KonbiniShiftGame {
  constructor(saveData = null, rng = Math.random) {
    this.rng = rng;
    const base = defaultSaveData();
    const src = saveData && typeof saveData === 'object' ? saveData : {};
    this.day = Math.max(1, Math.floor(src.day || base.day));
    this.cash = Math.max(0, Math.floor(src.cash || base.cash));
    this.totalClears = Math.max(0, Math.floor(src.totalClears || 0));
    this.bestDaySales = Math.max(0, Math.floor(src.bestDaySales || 0));
    this.upgrades = { ...base.upgrades, ...(src.upgrades || {}) };

    this._initShiftState();
    this.phase = 'title';
  }

  getSaveData() {
    return {
      day: this.day,
      cash: this.cash,
      totalClears: this.totalClears,
      bestDaySales: this.bestDaySales,
      upgrades: { ...this.upgrades },
    };
  }

  getStoreLineup() {
    return getStoreLineup(this.upgrades);
  }

  get maxLights() {
    return 3 + (this.upgrades.extra_light || 0);
  }

  get hasHdCctv() {
    return (this.upgrades.hd_cctv || 0) >= 1;
  }

  get backdoorGrace() {
    const lv = this.upgrades.backdoor_sensor || 0;
    return 7.0 + lv * 2.2;
  }

  get backdoorCloseDuration() {
    const lv = this.upgrades.backdoor_sensor || 0;
    return Math.max(0.75, 1.45 - lv * 0.3);
  }

  get maxPatience() {
    const lv = this.upgrades.salt_ward || 0;
    const base = Math.max(13.5, 18.0 - Math.min(4, this.day - 1) * 0.7);
    return base * (1 + lv * 0.25);
  }

  _initShiftState() {
    this.shift = buildShift(this.day, this.upgrades, this.rng);
    this.hour = 0;
    this.activeRules = [this.shift.ruleSequence[0]];
    this.customerIndex = -1;
    this.pendingCustomerIndex = 0;
    this.currentCustomer = null;
    this.customerStage = 'idle'; // 'idle' | 'outside' | 'entering' | 'at_counter' | 'leaving'
    this.stageTimer = 0;
    this.stageDuration = 1;
    this.approachProgress = 0;
    this.doorOpen = 0;
    this.doorTarget = 0;
    this.sensorActive = false;
    this.leavingOutcome = null;
    this.passerby = { active: false, progress: 0, dir: 1, speed: 0.35 };
    this.footstepIndex = 0;
    this.patience = this.maxPatience;
    this.minuteProgress = 0;

    this.viewMode = 'counter'; // 'counter' | 'cctv' | 'backdoor'
    this.lights = this.maxLights;
    this.lightFlicker = 0;
    this.servedHistory = [];

    this.backdoorState = 'closed'; // 'closed' | 'creaking' | 'open'
    this.backdoorDelay = -1;
    this.backdoorTimer = 0;
    this.backdoorCloseProgress = 0;

    this.shiftSales = 0;
    this.hazardBonus = 0;
    this.lightBonus = 0;
    this.lastDayTotal = 0;
    this.servedCount = 0;
    this.refusedAnomalyCount = 0;
    this.backdoorSavedCount = 0;

    this.paused = false;
    this.hourIntroTimer = 0;
    this.phaseTime = 0;
    this.notice = null;
    this.gameOverReason = '';
    this.gameOverAnomaly = null;
    this.gameOverPortrait = null;
    this.events = [];
  }

  resetToTitle() {
    this._initShiftState();
    this.phase = 'title';
  }

  startShift(resetProgress = false) {
    if (resetProgress) {
      const base = defaultSaveData();
      this.day = base.day;
      this.cash = base.cash;
      this.totalClears = base.totalClears;
      this.bestDaySales = base.bestDaySales;
      this.upgrades = { ...base.upgrades };
    }
    this._initShiftState();
    this.phase = 'hour_intro';
    this.hourIntroTimer = 2.4;
    this.phaseTime = 0;
    this.events.push({ type: 'memoAdd', rule: this.shift.ruleSequence[0], hour: 0 });
  }

  nextDay() {
    this.day += 1;
    this.startShift(false);
  }

  dismissHourIntro() {
    if (this.phase !== 'hour_intro') return false;
    this.phase = 'playing';
    this.hourIntroTimer = 0;
    this.phaseTime = 0;
    if (!this.currentCustomer && this.customerStage === 'idle') {
      this._enterIdle(this.customerIndex + 1, this.customerIndex < 0);
    }
    return true;
  }

  setPaused(flag) {
    this.paused = !!flag;
  }

  setViewMode(mode) {
    if (this.phase !== 'playing' || this.paused) return false;
    if (!['counter', 'cctv', 'backdoor'].includes(mode)) return false;
    if (this.viewMode === mode) return false;
    this.viewMode = mode;
    if (mode === 'cctv') {
      this.events.push({ type: 'cctvSwitch' });
    } else {
      this.events.push({ type: 'turnView', mode });
    }
    return true;
  }

  toggleCctv() {
    return this.setViewMode(this.viewMode === 'cctv' ? 'counter' : 'cctv');
  }

  toggleBackdoor() {
    return this.setViewMode(this.viewMode === 'backdoor' ? 'counter' : 'backdoor');
  }

  getClockText() {
    if (this.phase === 'dawn') return '05:00';
    const slotInHour = this.customerIndex < 0 ? 0 : this.customerIndex % CUSTOMERS_PER_HOUR;
    const baseMin = slotInHour * 26;
    const extra = Math.floor(Math.min(24, this.minuteProgress * 24));
    const min = Math.min(59, baseMin + extra);
    return `${String(this.hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  getNewlyAddedRule() {
    return this.shift.ruleSequence[this.hour] || null;
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  _setNotice(text, tone = 'info', duration = 2.2) {
    this.notice = { text, tone, timer: duration };
  }

  _prepareCustomer(idx) {
    const template = this.shift.schedule[idx];
    const cust = {
      ...template,
      item: { ...template.item },
    };

    // repeat_customer は到着時に実際の来店済み客へ差し替える
    if (cust.isRepeatDynamic) {
      if (this.servedHistory.length > 0) {
        const prev = this.servedHistory[Math.floor(this.rng() * this.servedHistory.length)];
        cust.characterId = prev.characterId;
        cust.portrait = prev.portrait;
        cust.label = prev.label;
        cust.repeatOfHour = prev.hourLabel;
      } else {
        // 前の時間の人間を全員断ってしまった場合のフォールバック（必ず見抜けるルールへ）
        cust.violatedRule = 'no_shadow';
        cust.hasShadow = false;
        cust.isRepeatDynamic = false;
      }
    }

    this.customerIndex = idx;
    return cust;
  }

  _enterIdle(nextIdx, quick = false) {
    if (nextIdx >= this.shift.schedule.length) {
      this._finishShift();
      return;
    }
    this.currentCustomer = null;
    this.pendingCustomerIndex = nextIdx;
    this.customerStage = 'idle';
    this.approachProgress = 0;
    this.leavingOutcome = null;
    this.doorTarget = 0;
    this.sensorActive = false;
    this.stageDuration = quick ? 0.9 : 1.5 + this.rng() * 1.4;
    this.stageTimer = this.stageDuration;
    this.minuteProgress = 0;

    if (nextIdx >= 1 && this.rng() < 0.45) {
      this.passerby = {
        active: true,
        progress: 0,
        dir: this.rng() < 0.5 ? 1 : -1,
        speed: 0.34 + this.rng() * 0.16,
      };
    } else {
      this.passerby.active = false;
    }

    // 無人の静かな時間にも裏口が軋むことがある
    if (this.shift.backdoorSlots.has(nextIdx) && this.backdoorState === 'closed' && this.rng() < 0.35) {
      this.backdoorDelay = 0.45 + this.rng() * 0.6;
    } else {
      this.backdoorDelay = -1;
    }
  }

  _enterOutside(idx) {
    if (idx >= this.shift.schedule.length) {
      this._finishShift();
      return;
    }
    this.currentCustomer = this._prepareCustomer(idx);
    this.customerStage = 'outside';
    this.approachProgress = 0;
    this.stageDuration = 1.15;
    this.stageTimer = 1.15;
    this.sensorActive = true;
    this.doorTarget = 0;
    this.passerby.active = false;
  }

  _enterEntering() {
    const cust = this.currentCustomer;
    if (!cust) return;
    this.customerStage = 'entering';
    this.stageDuration = 1.55;
    this.stageTimer = 1.55;
    this.approachProgress = 0;
    this.footstepIndex = 0;
    this.doorTarget = 1;
    this.sensorActive = true;
    this.events.push({ type: 'doorSlide', opening: true });

    const isEerie =
      cust.faction === 'hostile_anomaly' &&
      (cust.violatedRule === 'unnatural_smile' || cust.violatedRule === 'calls_your_name');
    this.events.push({ type: 'doorChime', eerie: isEerie });
  }

  _enterAtCounter() {
    this.customerStage = 'at_counter';
    this.approachProgress = 1;
    this.stageTimer = 0;
    this.patience = this.maxPatience;
    this.minuteProgress = 0;
    if (this.doorTarget !== 0) {
      this.doorTarget = 0;
      this.events.push({ type: 'doorSlide', opening: false });
    }
    this.sensorActive = false;

    if (
      this.shift.backdoorSlots.has(this.customerIndex) &&
      this.backdoorState === 'closed' &&
      this.backdoorDelay < 0
    ) {
      this.backdoorDelay = 1.2 + this.rng() * 1.4;
    }
  }

  _startLeaving(outcome) {
    this.backdoorDelay = -1;
    this.customerStage = 'leaving';
    this.leavingOutcome = outcome;
    this.stageDuration = outcome === 'refused_anomaly' ? 1.25 : 1.05;
    this.stageTimer = this.stageDuration;
    this.sensorActive = true;
    this.doorTarget = 0;
  }

  _finishLeaving() {
    this.currentCustomer = null;
    this.leavingOutcome = null;
    if (this.doorTarget !== 0) {
      this.doorTarget = 0;
      this.events.push({ type: 'doorSlide', opening: false });
    }
    this.sensorActive = false;
    if (this.viewMode === 'cctv') {
      this.viewMode = 'counter';
    }

    const nextIdx = this.customerIndex + 1;
    if (nextIdx >= this.shift.schedule.length) {
      this._finishShift();
      return;
    }

    const nextCust = this.shift.schedule[nextIdx];
    if (nextCust.hour > this.hour) {
      this.hour = nextCust.hour;
      this.activeRules = this.shift.ruleSequence.slice(0, this.hour + 1);
      this.viewMode = 'counter';
      this.customerStage = 'idle';
      this.pendingCustomerIndex = nextIdx;
      this.backdoorState = 'closed';
      this.backdoorTimer = 0;
      this.backdoorCloseProgress = 0;
      this.phase = 'hour_intro';
      this.hourIntroTimer = 2.4;
      this.phaseTime = 0;
      this.events.push({
        type: 'memoAdd',
        rule: this.shift.ruleSequence[this.hour],
        hour: this.hour,
      });
      return;
    }

    this._enterIdle(nextIdx, false);
  }

  _finishShift() {
    this.phase = 'dawn';
    this.phaseTime = 0;
    this.viewMode = 'counter';
    this.currentCustomer = null;
    this.customerStage = 'idle';
    this.leavingOutcome = null;
    this.doorTarget = 0;
    this.sensorActive = false;
    this.passerby.active = false;
    this.backdoorState = 'closed';
    this.backdoorTimer = 0;
    this.backdoorCloseProgress = 0;

    this.lightBonus = this.lights * 200;
    this.lastDayTotal = this.shiftSales + this.hazardBonus + this.lightBonus;
    this.cash += this.lastDayTotal;
    this.totalClears += 1;
    if (this.lastDayTotal > this.bestDaySales) {
      this.bestDaySales = this.lastDayTotal;
    }
    this.events.push({ type: 'dawn', totalEarned: this.lastDayTotal });
  }

  _loseLight(reason) {
    this.lights = Math.max(0, this.lights - 1);
    this.lightFlicker = 1.0;
    this.events.push({ type: 'lightOut', remaining: this.lights });
    this._setNotice(`${reason}（灯り 残り${this.lights}）`, 'danger', 2.6);

    if (this.lights <= 0) {
      this._triggerGameOver(
        `${reason} 店内が真っ暗になり、閉店した…`,
        'lights_out',
        'anom-backdoor'
      );
      return false;
    }
    return true;
  }

  _triggerGameOver(reason, anomalyRule = null, portrait = null) {
    this.phase = 'gameover';
    this.phaseTime = 0;
    this.viewMode = 'counter';
    this.gameOverReason = reason;
    this.gameOverAnomaly = anomalyRule;
    this.gameOverPortrait = portrait || this._scareSpriteForRule(anomalyRule);
    this.events.push({ type: 'gameover', reason, anomaly: anomalyRule });
  }

  _scareSpriteForRule(ruleId) {
    if (ruleId === 'unnatural_smile') return 'anom-smile';
    if (ruleId === 'cctv_distorted' || ruleId === 'cctv_invisible' || ruleId === 'no_shadow') {
      return 'anom-cctv';
    }
    if (ruleId === 'lights_out') return 'anom-backdoor';
    if (this.currentCustomer && this.currentCustomer.portrait) {
      return this.currentCustomer.portrait;
    }
    return 'anom-smile';
  }

  canDecide() {
    return (
      this.phase === 'playing' &&
      !this.paused &&
      this.viewMode !== 'backdoor' &&
      !!this.currentCustomer &&
      this.customerStage === 'at_counter'
    );
  }

  serve() {
    if (!this.canDecide()) return false;
    const cust = this.currentCustomer;

    if (cust.faction === 'hostile_anomaly') {
      const rule = RULES_BY_ID[cust.violatedRule];
      const ruleName = rule ? rule.title : '怪異';
      const portrait =
        cust.violatedRule === 'unnatural_smile'
          ? 'anom-smile'
          : cust.violatedRule === 'cctv_distorted'
          ? 'anom-cctv'
          : cust.portrait;
      this._triggerGameOver(`【${ruleName}】に商品を売ってしまった…`, cust.violatedRule, portrait);
      return true;
    }

    // 人間のお客様への会計成功
    this.shiftSales += cust.item.price;
    this.servedCount += 1;
    this.servedHistory.push({
      characterId: cust.characterId,
      portrait: cust.portrait,
      label: cust.label,
      hourLabel: formatHour(this.hour),
      itemName: cust.item.name,
      price: cust.item.price,
    });
    this.events.push({ type: 'registerSale', price: cust.item.price });
    this._setNotice(`会計完了 +¥${cust.item.price.toLocaleString()}`, 'good', 1.8);
    this._startLeaving('served');
    return true;
  }

  refuse() {
    if (!this.canDecide()) return false;
    const cust = this.currentCustomer;

    if (cust.faction === 'hostile_anomaly') {
      this.refusedAnomalyCount += 1;
      this.hazardBonus += 300;
      this.events.push({ type: 'refuseOk', rule: cust.violatedRule });
      this._setNotice('✓ 怪異を追い返した（危険手当 +¥300）', 'good', 2.2);
      this._startLeaving('refused_anomaly');
      return true;
    }

    // 人間のお客様を誤って断った
    this.events.push({ type: 'refuseWrong' });
    const alive = this._loseLight('人間のお客様を断ってしまった…');
    if (alive) this._startLeaving('refused_human');
    return true;
  }

  buyUpgrade(upgradeId) {
    const u = UPGRADES_BY_ID[upgradeId];
    if (!u) return false;
    const lv = this.upgrades[upgradeId] || 0;
    const cost = getUpgradeCost(upgradeId, lv);
    if (cost === null || this.cash < cost) return false;

    this.cash -= cost;
    this.upgrades[upgradeId] = lv + 1;
    this.events.push({ type: 'buyUpgrade', id: upgradeId, level: lv + 1 });
    return true;
  }

  step(rawDt) {
    const dt = Math.max(0, Math.min(0.05, rawDt || 0));

    if (this.phase === 'hour_intro') {
      this.phaseTime += dt;
      if (!this.paused) {
        this.doorOpen = Math.max(0, this.doorOpen - dt * 2.6);
        this.hourIntroTimer -= dt;
        if (this.hourIntroTimer <= 0) {
          this.dismissHourIntro();
        }
      }
      return;
    }

    if (this.phase !== 'playing') {
      this.phaseTime += dt;
      this.doorOpen = Math.max(0, this.doorOpen - dt * 2.6);
      return;
    }

    if (this.paused) return;

    this.phaseTime += dt;
    if (this.lightFlicker > 0) {
      this.lightFlicker = Math.max(0, this.lightFlicker - dt * 1.4);
    }
    if (this.notice) {
      this.notice.timer -= dt;
      if (this.notice.timer <= 0) this.notice = null;
    }

    // 自動ドアの滑らかな開閉
    const doorStep = dt * 2.6;
    if (this.doorOpen < this.doorTarget) {
      this.doorOpen = Math.min(this.doorTarget, this.doorOpen + doorStep);
    } else if (this.doorOpen > this.doorTarget) {
      this.doorOpen = Math.max(this.doorTarget, this.doorOpen - doorStep);
    }

    // ドアの外を通り過ぎる人影
    if (this.passerby.active) {
      this.passerby.progress += dt * this.passerby.speed;
      if (this.passerby.progress >= 1) {
        this.passerby.active = false;
      }
    }

    // 裏口イベントの発動・進行
    if (this.backdoorState === 'closed' && this.backdoorDelay >= 0) {
      this.backdoorDelay -= dt;
      if (this.backdoorDelay <= 0) {
        this.backdoorDelay = -1;
        this.backdoorState = 'creaking';
        this.backdoorTimer = this.backdoorGrace;
        this.backdoorCloseProgress = 0;
        this.events.push({ type: 'backdoorCreak' });
      }
    } else if (this.backdoorState !== 'closed') {
      if (this.viewMode === 'backdoor') {
        this.backdoorCloseProgress = Math.min(
          1,
          this.backdoorCloseProgress + dt / this.backdoorCloseDuration
        );
        if (this.backdoorCloseProgress >= 1) {
          this.backdoorState = 'closed';
          this.backdoorTimer = 0;
          this.backdoorCloseProgress = 0;
          this.backdoorSavedCount += 1;
          this.events.push({ type: 'backdoorClose' });
          this._setNotice('✓ 裏口が閉まった', 'good', 2.0);
        }
      } else {
        this.backdoorTimer -= dt;
        if (this.backdoorTimer <= this.backdoorGrace * 0.45) {
          this.backdoorState = 'open';
        }
        if (this.backdoorTimer <= 0) {
          this.backdoorState = 'closed';
          this.backdoorTimer = 0;
          this.backdoorCloseProgress = 0;
          this._loseLight('裏口から何かが入った…');
          if (this.phase !== 'playing') return;
        }
      }
    }

    // 来店ステージ進行（無人の間 → ドア外の人影 → 入店 → 接客 → 退店）
    if (this.customerStage === 'idle') {
      this.stageTimer -= dt;
      if (this.stageTimer <= 0) {
        this._enterOutside(this.pendingCustomerIndex);
      }
      return;
    }

    if (this.customerStage === 'outside') {
      this.stageTimer -= dt;
      if (this.stageTimer <= 0) {
        this._enterEntering();
      }
      return;
    }

    if (this.customerStage === 'entering') {
      this.stageTimer -= dt;
      this.approachProgress = Math.max(0, Math.min(1, 1 - this.stageTimer / Math.max(0.01, this.stageDuration)));

      // 影なし・カメラ不可視の怪異は足音も鳴らない
      const cust = this.currentCustomer;
      const silentGhost =
        cust &&
        cust.faction === 'hostile_anomaly' &&
        (cust.violatedRule === 'no_shadow' || cust.violatedRule === 'cctv_invisible');
      const marks = [0.2, 0.5, 0.78];
      const prox = [0.35, 0.65, 0.95];
      if (!silentGhost && this.footstepIndex < marks.length && this.approachProgress >= marks[this.footstepIndex]) {
        this.events.push({ type: 'footstep', proximity: prox[this.footstepIndex] });
        this.footstepIndex += 1;
      }

      if (this.approachProgress >= 0.55 && this.doorTarget === 1) {
        this.doorTarget = 0;
        this.sensorActive = false;
        this.events.push({ type: 'doorSlide', opening: false });
      }

      if (this.stageTimer <= 0) {
        this._enterAtCounter();
      }
      return;
    }

    if (this.customerStage === 'leaving') {
      this.stageTimer -= dt;
      const lp = Math.max(0, Math.min(1, 1 - this.stageTimer / Math.max(0.01, this.stageDuration)));
      const openAt = this.leavingOutcome === 'refused_anomaly' ? 0.38 : 0.22;
      if (lp >= openAt && this.doorTarget === 0) {
        this.doorTarget = 1;
        this.events.push({ type: 'doorSlide', opening: true });
      }
      if (this.stageTimer <= 0) {
        this._finishLeaving();
      }
      return;
    }

    // 客の待ち時間（at_counter のみ。裏口を見張っている間は 0.25倍 に減速して公平にする）
    if (this.customerStage === 'at_counter' && this.currentCustomer) {
      const rate = this.viewMode === 'backdoor' ? 0.25 : 1.0;
      this.patience -= dt * rate;
      this.minuteProgress = Math.max(0, Math.min(1, 1 - this.patience / Math.max(1, this.maxPatience)));

      if (this.patience <= 0) {
        const cust = this.currentCustomer;
        if (cust.faction === 'hostile_anomaly') {
          const rule = RULES_BY_ID[cust.violatedRule];
          const ruleName = rule ? rule.title : '怪異';
          this._triggerGameOver(
            `対応が遅れ、【${ruleName}】に襲われた…`,
            cust.violatedRule,
            this._scareSpriteForRule(cust.violatedRule)
          );
          return;
        }
        const alive = this._loseLight('お客様を待たせすぎた…');
        if (alive) this._startLeaving('timeout_human');
      }
    }
  }
}
