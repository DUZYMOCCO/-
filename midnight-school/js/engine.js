/**
 * 真夜中の校舎 — 純粋ゲームシミュレーションエンジン（DOM非依存）
 * 懐中電灯での探索・カギ3つ収集・強化電球・追跡AI・ロッカー隠れんぼ・マルチエンディング。
 */
import { ROOMS, ROOM_IDS, TOTAL_KEYS, isRoomCleared } from './world.js';

export { ROOMS, ROOM_IDS, TOTAL_KEYS, isRoomCleared };

export const DIFFICULTIES = {
  normal: {
    id: 'normal',
    label: 'ふつう',
    threatRate: 0.92,
    nearDuration: 5.2,
    huntDuration: 4.2,
    passDuration: 3.2,
    lightGrace: 1.8,
  },
  hard: {
    id: 'hard',
    label: 'こわめ',
    threatRate: 1.28,
    nearDuration: 4.0,
    huntDuration: 3.0,
    passDuration: 3.5,
    lightGrace: 1.25,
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
    this.keys = new Set();
    this.wideBeam = false;
    this.hasNameTag = false;
    this.examined = new Set();
    this.visited = new Set(['entrance']);
    this.lightOn = true;
    this.hiding = false;
    this.stalkerState = 'calm'; // 'calm' | 'near' | 'hunt' | 'passing'
    this.stalkerTimer = 0;
    this.stalkerMaxTimer = 1;
    this.threatMeter = 0;
    this.stalkerPassProgress = 0;
    this.lightWarnTimer = 0;
    this.safeNoticeTimer = 0;
    this.elapsedSec = 0;
    this.hideCount = 0;
    this.stepAccum = 0;
    this.heartbeatAccum = 0;
    this.ending = null; // 'normal' | 'true'
    this.gameOverReason = '';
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

  getRoom() {
    return ROOMS[this.roomId];
  }

  getActiveHotspots() {
    const room = this.getRoom();
    if (!room) return [];
    return room.hotspots.filter((hs) => {
      if (hs.kind === 'key' && this.keys.has(hs.itemId)) return false;
      if (hs.kind === 'bulb' && this.wideBeam) return false;
      if (hs.kind === 'nametag' && this.hasNameTag) return false;
      return true;
    });
  }

  getStalkerBanner() {
    if (this.phase !== 'playing') return null;
    if (this.stalkerState === 'near') {
      return {
        level: 'near',
        text: '足音が近づいている… 隠れる準備を',
        progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
      };
    }
    if (this.stalkerState === 'hunt') {
      return {
        level: 'hunt',
        text: '来る！！ 今すぐ「隠れる」を押せ！',
        progress: clamp01(this.stalkerTimer / Math.max(0.01, this.stalkerMaxTimer)),
      };
    }
    if (this.stalkerState === 'passing') {
      if (this.lightOn) {
        return {
          level: 'light_warn',
          text: '⚠ ライトを消せ！！',
          progress: clamp01(1 - this.lightWarnTimer / Math.max(0.01, this.diff.lightGrace)),
        };
      }
      return {
        level: 'passing',
        text: '通過中… 息を殺して待て',
        progress: clamp01(this.stalkerPassProgress),
      };
    }
    if (this.safeNoticeTimer > 0) {
      return {
        level: 'safe',
        text: '✓ 去っていった — 外に出られる',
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

    this.roomId = nextRoomId;
    this.visited.add(nextRoomId);
    // 前室のメッセージを次の部屋へ持ち越さない
    this.notice = null;
    this.events.push({ type: 'doorCreak', roomId: nextRoomId });

    const addThreat = this.keys.size >= TOTAL_KEYS ? 22 : 12;
    if (this.stalkerState === 'calm') {
      this.threatMeter += addThreat * this.diff.threatRate;
    }

    if (nextRoomId === 'entrance' && this.keys.size >= TOTAL_KEYS) {
      this._setNotice('非常シャッターを照らして開けよう！', 'good', 2.8);
    } else if (isRoomCleared(nextRoomId, this)) {
      this._setNotice('この部屋は探索済み（✓）', 'info', 1.8);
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

    if (this.hiding && (this.stalkerState === 'near' || this.stalkerState === 'hunt')) {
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
        this.threatMeter = Math.max(this.threatMeter, 92);
      } else {
        this._setNotice(`${hs.text}（${this.keys.size}/${TOTAL_KEYS}）`, 'good', 3.0);
        if (this.stalkerState === 'calm') {
          this.threatMeter = Math.max(this.threatMeter, 82);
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

  triggerGameOver(reason) {
    this.phase = 'gameover';
    this.phaseTime = 0;
    this.hiding = false;
    this.gameOverReason = reason;
    this.events.push({ type: 'gameover', reason });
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

    // 昇降口はカギ3つ揃う前だけ安全地帯
    const isSafeZone = this.roomId === 'entrance' && this.keys.size < TOTAL_KEYS;

    if (this.stalkerState === 'calm') {
      if (!isSafeZone) {
        const keyBoost = 1 + this.keys.size * 0.2;
        this.threatMeter += (this.lightOn ? 3.8 : 1.8) * keyBoost * this.diff.threatRate * dt;
      }
      if (this.threatMeter >= 100 && !isSafeZone) {
        this.threatMeter = 0;
        this.safeNoticeTimer = 0;
        this.stalkerState = 'near';
        this.stalkerTimer = this.diff.nearDuration;
        this.stalkerMaxTimer = this.diff.nearDuration;
        this.stepAccum = 0;
        this.heartbeatAccum = 0;
      }
      return;
    }

    const isUrgent = this.stalkerState === 'hunt' || this.stalkerState === 'passing';
    this.heartbeatAccum += dt;
    const hbInterval = isUrgent ? 0.56 : 0.92;
    if (this.heartbeatAccum >= hbInterval) {
      this.heartbeatAccum = 0;
      this.events.push({ type: 'heartbeat', fast: isUrgent });
    }

    this.stepAccum += dt;
    const stInterval = isUrgent ? 0.42 : 0.72;
    if (this.stepAccum >= stInterval) {
      this.stepAccum = 0;
      this.events.push({ type: 'footstep', proximity: isUrgent ? 0.9 : 0.42 });
    }

    if (this.stalkerState === 'near') {
      if (isSafeZone) {
        this.stalkerState = 'calm';
        this.threatMeter = 40;
        return;
      }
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
        this.triggerGameOver('暗闇から現れた「それ」に捕まった');
      }
      return;
    }

    if (this.stalkerState === 'passing') {
      this.stalkerTimer -= dt;
      this.stalkerPassProgress = clamp01(1 - this.stalkerTimer / this.diff.passDuration);

      if (this.lightOn) {
        this.lightWarnTimer += dt;
        if (this.lightWarnTimer >= this.diff.lightGrace) {
          this.triggerGameOver('ライトの光で見つかってしまった');
          return;
        }
      } else {
        this.lightWarnTimer = Math.max(0, this.lightWarnTimer - dt * 1.5);
      }

      if (this.stalkerTimer <= 0) {
        this.stalkerState = 'calm';
        this.stalkerPassProgress = 0;
        this.lightWarnTimer = 0;
        this.threatMeter = 0;
        this.hideCount++;
        this.safeNoticeTimer = 2.6;
        this.events.push({ type: 'survivedPass' });
      }
    }
  }
}
