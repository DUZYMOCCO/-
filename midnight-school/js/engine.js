/**
 * 真夜中の校舎 — 純粋ゲームシミュレーションエンジン（DOM非依存）
 * 毎プレイランダム配置のカギ3つ・強化電球・名札、対処法の異なる3種のおばけ。
 */
import {
  ROOMS,
  ROOM_IDS,
  TOTAL_KEYS,
  SEARCH_SLOTS,
  buildRunLayout,
  getRoomHotspots,
  isRoomCleared,
} from './world.js';

export { ROOMS, ROOM_IDS, TOTAL_KEYS, SEARCH_SLOTS, buildRunLayout, getRoomHotspots, isRoomCleared };

export const GHOST_TYPES = {
  patrol: { id: 'patrol', name: '見回り', spriteKey: 'entity-stalker' },
  shadow_glare: { id: 'shadow_glare', name: '闇の影', spriteKey: 'entity-shadow' },
  statue_girl: { id: 'statue_girl', name: '教室の影', spriteKey: 'entity-girl' },
};

export const DIFFICULTIES = {
  normal: {
    id: 'normal',
    label: 'ふつう',
    threatRate: 0.9,
    nearDuration: 5.2,
    huntDuration: 4.4,
    passDuration: 3.2,
    lightGrace: 3.2,
    shadowNear: 2.2,
    shadowHunt: 5.8,
    shadowBurnTime: 1.35,
    girlNear: 2.4,
    girlHunt: 3.0,
  },
  hard: {
    id: 'hard',
    label: 'こわめ',
    threatRate: 1.25,
    nearDuration: 4.0,
    huntDuration: 3.2,
    passDuration: 3.5,
    lightGrace: 2.1,
    shadowNear: 1.8,
    shadowHunt: 4.5,
    shadowBurnTime: 1.55,
    girlNear: 1.9,
    girlHunt: 3.2,
  },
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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class SchoolHorrorGame {
  constructor(difficulty = 'normal', rng = Math.random) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.rng = rng;
    this.resetToTitle();
  }

  resetToTitle() {
    this.phase = 'title';
    this.paused = false;
    this.roomId = 'entrance';
    this.layout = buildRunLayout(this.rng);
    this.keys = new Set();
    this.wideBeam = false;
    this.hasNameTag = false;
    this.examined = new Set();
    this.visited = new Set(['entrance']);
    this.lightOn = true;
    this.beamX = 0.5;
    this.beamY = 0.5;
    this.hiding = false;

    this.stalkerState = 'calm'; // 'calm' | 'near' | 'hunt' | 'passing'
    this.ghostType = 'patrol';
    this.ghostX = 0.5;
    this.ghostY = 0.48;
    this.shadowBurnProgress = 0;
    this.shadowBeingLit = false;
    this.encounterCount = 0;
    this.encounteredGhosts = new Set();
    this.lastGhostType = null;

    this.stalkerTimer = 0;
    this.stalkerMaxTimer = 1;
    this.threatMeter = 0;
    this.stalkerPassProgress = 0;
    this.lightWarnTimer = 0;
    this.safeNoticeTimer = 0;
    this.safeNoticeText = '✓ 去っていった — 外に出られる';
    this.elapsedSec = 0;
    this.hideCount = 0;
    this.banishCount = 0;
    this.stepAccum = 0;
    this.heartbeatAccum = 0;
    this.ending = null; // 'normal' | 'true'
    this.gameOverReason = '';
    this.gameOverGhost = 'patrol';
    this.notice = null;
    this.scareFlash = 0;
    this.phaseTime = 0;
    this.events = [];
  }

  start(difficulty = this.difficultyId, rng = this.rng) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.rng = rng;
    this.resetToTitle();
    this.phase = 'playing';
    this._setNotice('指で照らして、光った場所をタップして調べよう', 'info', 3.4);
  }

  setPaused(flag) {
    this.paused = !!flag;
  }

  updateBeam(nx, ny) {
    this.beamX = clamp01(nx);
    this.beamY = clamp01(ny);
  }

  getRoom() {
    return ROOMS[this.roomId];
  }

  getActiveHotspotsFor(roomId) {
    return getRoomHotspots(roomId, this.layout).filter((hs) => {
      if (hs.kind === 'key' && this.keys.has(hs.itemId)) return false;
      if (hs.kind === 'bulb' && this.wideBeam) return false;
      if (hs.kind === 'nametag' && this.hasNameTag) return false;
      return true;
    });
  }

  getActiveHotspots() {
    return this.getActiveHotspotsFor(this.roomId);
  }

  _pickNextGhost() {
    const pool = ['patrol', 'shadow_glare'];
    if (this.keys.size >= 1 || this.encounterCount >= 1) {
      pool.push('statue_girl');
    }
    const filtered = pool.length > 1 && this.lastGhostType ? pool.filter((g) => g !== this.lastGhostType) : pool;
    return filtered[Math.floor(this.rng() * filtered.length)];
  }

  spawnGhost(type = this._pickNextGhost()) {
    const valid = GHOST_TYPES[type] ? type : 'patrol';
    this.ghostType = valid;
    this.lastGhostType = valid;
    this.encounterCount++;
    this.encounteredGhosts.add(valid);
    this.safeNoticeTimer = 0;
    this.shadowBurnProgress = 0;
    this.shadowBeingLit = false;
    this.lightWarnTimer = 0;
    this.stepAccum = 0;
    this.heartbeatAccum = 0;
    this.stalkerState = 'near';

    if (valid === 'shadow_glare') {
      // 中央リセット済みの懐中電灯から必ず外して、自分で振って照らす遊びにする
      const side = this.rng() < 0.5 ? -1 : 1;
      this.ghostX = side < 0 ? 0.18 + this.rng() * 0.14 : 0.68 + this.rng() * 0.14;
      this.ghostY = 0.38 + this.rng() * 0.20;
      this.stalkerTimer = this.diff.shadowNear;
      this.stalkerMaxTimer = this.diff.shadowNear;
      this.events.push({ type: 'shadowWhisper' });
    } else if (valid === 'statue_girl') {
      this.ghostX = 0.35 + this.rng() * 0.30;
      this.ghostY = 0.48;
      this.stalkerTimer = this.diff.girlNear;
      this.stalkerMaxTimer = this.diff.girlNear;
      this.events.push({ type: 'eerieChime' });
    } else {
      this.ghostX = 0.5;
      this.ghostY = 0.48;
      this.stalkerTimer = this.diff.nearDuration;
      this.stalkerMaxTimer = this.diff.nearDuration;
    }
  }

  getStalkerBanner() {
    if (this.phase !== 'playing') return null;

    if (this.ghostType === 'shadow_glare') {
      if (this.stalkerState === 'near') {
        return {
          level: 'near',
          ghost: 'shadow_glare',
          text: '低い囁き声… 影が集まる！ ライトをつけたまま備えろ',
          progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
        };
      }
      if (this.stalkerState === 'hunt') {
        return {
          level: 'shadow',
          ghost: 'shadow_glare',
          text: this.shadowBeingLit
            ? `光を当て続けろ！（${Math.round(this.shadowBurnProgress * 100)}%）`
            : '闇の影が現れた！ ライトを当てて焼き払え！',
          progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
        };
      }
    }

    if (this.ghostType === 'statue_girl') {
      if (this.stalkerState === 'near') {
        return {
          level: 'near',
          ghost: 'statue_girl',
          text: '不気味なチャイム… 消灯して動くな！',
          progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
        };
      }
      if (this.stalkerState === 'hunt') {
        if (this.lightOn) {
          return {
            level: 'light_warn',
            ghost: 'statue_girl',
            text: '⚠ 教室の影だ！ 今すぐ消灯して動くな！',
            progress: clamp01(1 - this.lightWarnTimer / Math.max(0.01, this.diff.lightGrace)),
          };
        }
        return {
          level: 'passing',
          ghost: 'statue_girl',
          text: '消灯中… そのまま動くな',
          progress: clamp01(1 - this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
        };
      }
    }

    // patrol (見回り)
    if (this.stalkerState === 'near') {
      return {
        level: 'near',
        ghost: 'patrol',
        text: '足音が近づいている… 消灯して隠れる準備を',
        progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
      };
    }
    if (this.stalkerState === 'hunt') {
      return {
        level: 'hunt',
        ghost: 'patrol',
        text: '見回りが来る！ 消灯して隠れろ！',
        progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
      };
    }
    if (this.stalkerState === 'passing') {
      if (this.lightOn) {
        return {
          level: 'light_warn',
          ghost: 'patrol',
          text: '⚠ 今すぐライトを消せ！！',
          progress: clamp01(1 - this.lightWarnTimer / Math.max(0.01, this.diff.lightGrace)),
        };
      }
      return {
        level: 'passing',
        ghost: 'patrol',
        text: '通過中… 息を殺して待て',
        progress: clamp01(this.stalkerPassProgress),
      };
    }
    if (this.safeNoticeTimer > 0) {
      return {
        level: 'safe',
        ghost: this.lastGhostType || 'patrol',
        text: this.safeNoticeText,
        progress: 1,
      };
    }
    return null;
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  _setNotice(text, tone = 'info', duration = 2.6) {
    this.notice = { text, tone, timer: duration };
  }

  moveTo(nextRoomId) {
    if (this.phase !== 'playing' || this.paused) return false;
    if (this.hiding) {
      this._setNotice('隠れている間は動けない', 'warn', 1.2);
      return false;
    }
    const room = this.getRoom();
    if (!room.exits.some((ex) => ex.to === nextRoomId)) return false;

    // 「教室の影」が出現中に動くと捕まる
    if (this.ghostType === 'statue_girl' && this.stalkerState === 'hunt') {
      this.triggerGameOver('動いたところを【教室の影】に捕まった', 'statue_girl');
      return false;
    }

    this.roomId = nextRoomId;
    this.visited.add(nextRoomId);
    this.notice = null;
    this.safeNoticeTimer = 0;
    this.events.push({ type: 'doorCreak', roomId: nextRoomId });

    // 部屋移動直後の即死を防ぐ猶予バッファ（昇降口に入れば追跡を振り切れる）
    if (nextRoomId === 'entrance' && (this.stalkerState === 'near' || this.stalkerState === 'hunt')) {
      this.stalkerState = 'calm';
      this.threatMeter = 40;
      this.stalkerTimer = 0;
      this.shadowBurnProgress = 0;
      this.shadowBeingLit = false;
      this.lightWarnTimer = 0;
    } else if (this.stalkerState === 'hunt') {
      if (this.ghostType === 'shadow_glare') {
        this.stalkerState = 'near';
        this.stalkerTimer = Math.max(this.stalkerTimer, 2.4);
        this.stalkerMaxTimer = Math.max(this.stalkerMaxTimer, 2.4);
        this.shadowBurnProgress = 0;
      } else {
        this.stalkerTimer = Math.max(this.stalkerTimer, 2.4);
        this.stalkerMaxTimer = Math.max(this.stalkerMaxTimer, 2.4);
      }
    } else if (this.stalkerState === 'near') {
      this.stalkerTimer = Math.max(this.stalkerTimer, 2.4);
      this.stalkerMaxTimer = Math.max(this.stalkerMaxTimer, 2.4);
    } else if (this.stalkerState === 'calm') {
      const addThreat = this.keys.size >= TOTAL_KEYS ? 18 : 11;
      this.threatMeter += addThreat * this.diff.threatRate;
    }

    if (nextRoomId === 'entrance' && this.keys.size >= TOTAL_KEYS) {
      this._setNotice('非常シャッターを照らして開けよう！', 'good', 2.8);
    } else if (this.layout && this.layout[nextRoomId] && isRoomCleared(nextRoomId, this)) {
      this._setNotice('アイテム回収済み（✓）', 'info', 1.8);
    }
    return true;
  }

  toggleLight() {
    if (this.phase !== 'playing' || this.paused) return false;
    this.lightOn = !this.lightOn;
    this.events.push({ type: 'lightClick', on: this.lightOn });
    return this.lightOn;
  }

  toggleHide() {
    if (this.phase !== 'playing' || this.paused) return false;
    const room = this.getRoom();
    if (!room.hideSpot) {
      this._setNotice('ここには隠れられる場所がない', 'warn', 1.4);
      return false;
    }
    if (this.hiding && this.stalkerState === 'passing') {
      return false;
    }

    this.hiding = !this.hiding;
    this.lightWarnTimer = 0;
    this.events.push({ type: 'lockerToggle', entering: this.hiding });

    if (
      this.hiding &&
      this.ghostType === 'patrol' &&
      (this.stalkerState === 'near' || this.stalkerState === 'hunt')
    ) {
      this.stalkerState = 'passing';
      this.stalkerPassProgress = 0;
      this.stalkerTimer = this.diff.passDuration;
      this.stalkerMaxTimer = this.diff.passDuration;
      this.events.push({ type: 'stalkerBreath' });
    }
    return this.hiding;
  }

  inspectHotspot(hotspotId) {
    if (this.phase !== 'playing' || this.paused || this.hiding) return false;
    const hs = this.getActiveHotspots().find((h) => h.id === hotspotId);
    if (!hs) return false;

    this.examined.add(hs.id);

    if (hs.kind === 'key') {
      this.keys.add(hs.itemId);
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      if (this.keys.size >= TOTAL_KEYS) {
        this._setNotice(`最後のカギ（${TOTAL_KEYS}/${TOTAL_KEYS}）を入手！急いで昇降口へ！`, 'good', 3.4);
        this.threatMeter = Math.max(this.threatMeter, 88);
      } else {
        this._setNotice(`昇降口のカギを入手！（${this.keys.size}/${TOTAL_KEYS}）`, 'good', 3.0);
        if (this.stalkerState === 'calm') {
          this.threatMeter = Math.max(this.threatMeter, 78);
        }
      }
      return true;
    }

    if (hs.kind === 'bulb') {
      this.wideBeam = true;
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      this._setNotice(hs.text, 'good', 3.0);
      return true;
    }

    if (hs.kind === 'nametag') {
      this.hasNameTag = true;
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      this._setNotice(hs.text, 'good', 3.2);
      return true;
    }

    if (hs.kind === 'exit') {
      if (this.keys.size >= TOTAL_KEYS) {
        this.phase = 'clear';
        this.phaseTime = 0;
        this.ending = this.hasNameTag ? 'true' : 'normal';
        this.events.push({ type: 'clear', ending: this.ending });
        return true;
      }
      this._setNotice(`鎖と南京錠で閉じられている（カギ ${this.keys.size}/${TOTAL_KEYS}）`, 'warn', 2.4);
      return true;
    }

    if (hs.kind === 'scare') {
      this.scareFlash = 0.85;
      this.events.push({ type: 'scare', scareKind: hs.scareKind || 'knock' });
      this._setNotice(hs.text, 'danger', 2.8);
      if (this.stalkerState === 'calm') {
        this.threatMeter += 16 * this.diff.threatRate;
      }
      return true;
    }

    this._setNotice(hs.text, 'info', 2.8);
    return true;
  }

  triggerGameOver(reason, ghost = this.ghostType) {
    this.phase = 'gameover';
    this.phaseTime = 0;
    this.hiding = false;
    this.gameOverReason = reason;
    this.gameOverGhost = ghost;
    this.events.push({ type: 'gameover', reason, ghost });
  }

  _finishEncounter(kind, text) {
    this.stalkerState = 'calm';
    this.stalkerPassProgress = 0;
    this.lightWarnTimer = 0;
    this.shadowBurnProgress = 0;
    this.shadowBeingLit = false;
    this.threatMeter = 0;
    this.safeNoticeTimer = 2.6;
    this.safeNoticeText = text;
    if (kind === 'banish') this.banishCount++;
    else this.hideCount++;
    this.events.push({ type: kind === 'banish' ? 'shadowBanish' : 'survivedPass' });
  }

  step(rawDt) {
    const dt = Math.max(0, Math.min(0.05, rawDt || 0));

    if (this.phase !== 'playing') {
      this.phaseTime += dt;
      return;
    }

    if (this.paused) return;

    if (this.notice) {
      this.notice.timer -= dt;
      if (this.notice.timer <= 0) this.notice = null;
    }
    if (this.safeNoticeTimer > 0) {
      this.safeNoticeTimer = Math.max(0, this.safeNoticeTimer - dt);
    }
    if (this.scareFlash > 0) {
      this.scareFlash = Math.max(0, this.scareFlash - dt * 1.9);
    }

    this.elapsedSec += dt;

    // 昇降口は隠れ場所がないため常に安全地帯
    const isSafeZone = this.roomId === 'entrance';

    if (this.stalkerState === 'calm') {
      if (!isSafeZone) {
        const keyBoost = 1 + this.keys.size * 0.18;
        this.threatMeter += (this.lightOn ? 3.5 : 1.7) * keyBoost * this.diff.threatRate * dt;
      }
      if (this.threatMeter >= 100 && !isSafeZone) {
        this.threatMeter = 0;
        this.spawnGhost();
      }
      return;
    }

    if (isSafeZone && this.stalkerState === 'near') {
      this.stalkerState = 'calm';
      this.threatMeter = 40;
      return;
    }

    const isUrgent = this.stalkerState === 'hunt' || this.stalkerState === 'passing';
    this.heartbeatAccum += dt;
    const hbInterval = isUrgent ? 0.56 : 0.92;
    if (this.heartbeatAccum >= hbInterval) {
      this.heartbeatAccum = 0;
      this.events.push({ type: 'heartbeat', fast: isUrgent });
    }

    if (this.ghostType === 'patrol') {
      this.stepAccum += dt;
      const stInterval = isUrgent ? 0.42 : 0.72;
      if (this.stepAccum >= stInterval) {
        this.stepAccum = 0;
        this.events.push({ type: 'footstep', proximity: isUrgent ? 0.9 : 0.42 });
      }
    }

    // ---- 1) 見回り (patrol) ----
    if (this.ghostType === 'patrol') {
      if (this.stalkerState === 'near') {
        if (this.hiding) {
          this.stalkerState = 'passing';
          this.stalkerPassProgress = 0;
          this.stalkerTimer = this.diff.passDuration;
          this.stalkerMaxTimer = this.diff.passDuration;
          this.events.push({ type: 'stalkerBreath' });
          return;
        }
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this.stalkerState = 'hunt';
          this.stalkerTimer = this.diff.huntDuration;
          this.stalkerMaxTimer = this.diff.huntDuration;
        }
        return;
      }
      if (this.stalkerState === 'hunt') {
        if (this.hiding) {
          this.stalkerState = 'passing';
          this.stalkerPassProgress = 0;
          this.stalkerTimer = this.diff.passDuration;
          this.stalkerMaxTimer = this.diff.passDuration;
          this.events.push({ type: 'stalkerBreath' });
          return;
        }
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this.triggerGameOver('【見回り】に捕まった', 'patrol');
        }
        return;
      }
      if (this.stalkerState === 'passing') {
        this.stalkerTimer -= dt;
        this.stalkerPassProgress = clamp01(1 - this.stalkerTimer / this.diff.passDuration);
        if (this.lightOn) {
          this.lightWarnTimer += dt;
          if (this.lightWarnTimer >= this.diff.lightGrace) {
            this.triggerGameOver('ライトの光で【見回り】に見つかった', 'patrol');
            return;
          }
        } else {
          this.lightWarnTimer = Math.max(0, this.lightWarnTimer - dt * 1.5);
        }
        if (this.stalkerTimer <= 0) {
          this._finishEncounter('hide', '✓ 去っていった — 外に出られる');
        }
      }
      return;
    }

    // ---- 2) 闇の影 (shadow_glare): 光を当てて焼き払う ----
    if (this.ghostType === 'shadow_glare') {
      if (this.stalkerState === 'near') {
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this.stalkerState = 'hunt';
          this.stalkerTimer = this.diff.shadowHunt;
          this.stalkerMaxTimer = this.diff.shadowHunt;
          this.events.push({ type: 'shadowWhisper' });
        }
        return;
      }
      if (this.stalkerState === 'hunt') {
        const hitRadius = this.wideBeam ? 0.30 : 0.24;
        const dist = Math.hypot(this.beamX - this.ghostX, this.beamY - this.ghostY);
        this.shadowBeingLit = this.lightOn && !this.hiding && dist <= hitRadius;
        if (this.shadowBeingLit) {
          this.shadowBurnProgress = clamp01(this.shadowBurnProgress + dt / this.diff.shadowBurnTime);
          if (this.shadowBurnProgress >= 1) {
            this._finishEncounter('banish', '✓ 闇の影を焼き払った！');
            return;
          }
        } else {
          this.shadowBurnProgress = Math.max(0, this.shadowBurnProgress - dt * 0.28);
        }
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this.triggerGameOver('【闇の影】に飲み込まれた', 'shadow_glare');
        }
      }
      return;
    }

    // ---- 3) 教室の影 (statue_girl): 消灯して動かない ----
    if (this.ghostType === 'statue_girl') {
      if (this.stalkerState === 'near') {
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this.stalkerState = 'hunt';
          this.stalkerTimer = this.diff.girlHunt;
          this.stalkerMaxTimer = this.diff.girlHunt;
          this.lightWarnTimer = 0;
          this.events.push({ type: 'eerieChime' });
        }
        return;
      }
      if (this.stalkerState === 'hunt') {
        if (this.lightOn) {
          this.lightWarnTimer += dt;
          if (this.lightWarnTimer >= this.diff.lightGrace) {
            this.triggerGameOver('【教室の影】と目が合ってしまった', 'statue_girl');
            return;
          }
        } else {
          this.lightWarnTimer = Math.max(0, this.lightWarnTimer - dt * 1.4);
        }
        this.stalkerTimer -= dt;
        if (this.stalkerTimer <= 0) {
          this._finishEncounter('hide', '✓ 気配が消えた…');
        }
      }
    }
  }
}
