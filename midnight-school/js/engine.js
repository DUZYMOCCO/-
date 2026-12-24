/**
 * 真夜中の校舎 — 純粋ゲームシミュレーションエンジン（DOM非依存）
 * 懐中電灯での探索・カギ3つ収集・追跡AI・ロッカー隠れんぼ・マルチエンディング。
 */
import { ROOMS, ROOM_IDS, TOTAL_KEYS } from './world.js';

export { ROOMS, ROOM_IDS, TOTAL_KEYS };

export const DIFFICULTIES = {
  normal: {
    id: 'normal',
    label: 'ふつう',
    batteryDrain: 1.15,
    threatRate: 1.0,
    nearDuration: 4.6,
    huntDuration: 3.1,
    passDuration: 3.2,
    lightGrace: 1.25,
  },
  hard: {
    id: 'hard',
    label: 'こわめ',
    batteryDrain: 1.65,
    threatRate: 1.32,
    nearDuration: 3.6,
    huntDuration: 2.35,
    passDuration: 3.5,
    lightGrace: 0.95,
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

export class SchoolHorrorGame {
  constructor(difficulty = 'normal', rng = Math.random) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.rng = rng;
    this.resetToTitle();
  }

  resetToTitle() {
    this.phase = 'title';
    this.roomId = 'entrance';
    this.keys = new Set();
    this.hasNameTag = false;
    this.examined = new Set();
    this.visited = new Set(['entrance']);
    this.lightOn = true;
    this.battery = 100;
    this.hiding = false;
    this.stalkerState = 'calm'; // 'calm' | 'near' | 'hunt' | 'passing'
    this.stalkerTimer = 0;
    this.threatMeter = 0;
    this.stalkerPassProgress = 0;
    this.lightWarnTimer = 0;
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
    this._setNotice('カギを3つ集めて昇降口から脱出しよう', 'info', 2.8);
  }

  getRoom() {
    return ROOMS[this.roomId];
  }

  getActiveHotspots() {
    const room = this.getRoom();
    if (!room) return [];
    return room.hotspots.filter((hs) => {
      if (hs.kind === 'key' && this.keys.has(hs.itemId)) return false;
      if (hs.kind === 'battery' && this.examined.has(hs.id)) return false;
      if (hs.kind === 'nametag' && this.hasNameTag) return false;
      return true;
    });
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

  moveTo(nextRoomId) {
    if (this.phase !== 'playing') return false;
    if (this.hiding) {
      this._setNotice('隠れている間は動けない', 'warn', 1.2);
      return false;
    }
    const room = this.getRoom();
    if (!room.exits.some((ex) => ex.to === nextRoomId)) return false;

    this.roomId = nextRoomId;
    this.visited.add(nextRoomId);
    this.events.push({ type: 'doorCreak', roomId: nextRoomId });

    // 部屋移動で少しずつ気配が高まる
    const addThreat = this.keys.size >= TOTAL_KEYS ? 26 : 14;
    if (this.stalkerState === 'calm') {
      this.threatMeter += addThreat * this.diff.threatRate;
    }

    if (nextRoomId === 'entrance' && this.keys.size >= TOTAL_KEYS) {
      this._setNotice('非常シャッターの鍵が揃っている！', 'good', 2.2);
    }
    return true;
  }

  toggleLight() {
    if (this.phase !== 'playing') return false;
    this.lightOn = !this.lightOn;
    this.events.push({ type: 'lightClick', on: this.lightOn });
    return this.lightOn;
  }

  toggleHide() {
    if (this.phase !== 'playing') return false;
    const room = this.getRoom();
    if (!room.hideSpot) {
      this._setNotice('ここには隠れられる場所がない', 'warn', 1.4);
      return false;
    }
    if (this.hiding && this.stalkerState === 'passing') {
      this._setNotice('まだ目の前にいる…出られない！', 'danger', 1.2);
      return false;
    }

    this.hiding = !this.hiding;
    this.lightWarnTimer = 0;
    this.events.push({ type: 'lockerToggle', entering: this.hiding });

    if (this.hiding && (this.stalkerState === 'near' || this.stalkerState === 'hunt')) {
      this.stalkerState = 'passing';
      this.stalkerPassProgress = 0;
      this.stalkerTimer = this.diff.passDuration;
      this.events.push({ type: 'stalkerBreath' });
      if (this.lightOn) {
        this._setNotice('ライトを消せ！！', 'danger', 1.6);
      } else {
        this._setNotice('息を殺して…', 'warn', 1.6);
      }
    }
    return this.hiding;
  }

  inspectHotspot(hotspotId) {
    if (this.phase !== 'playing' || this.hiding) return false;
    const hs = this.getActiveHotspots().find((h) => h.id === hotspotId);
    if (!hs) return false;

    this.examined.add(hs.id);

    if (hs.kind === 'key') {
      this.keys.add(hs.itemId);
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      this._setNotice(hs.text, 'good', 2.4);
      // カギを取ると強く気配が近づく（緊張の山場）
      if (this.stalkerState === 'calm') {
        this.threatMeter = Math.max(this.threatMeter, 86);
      }
      if (this.keys.size >= TOTAL_KEYS) {
        this._setNotice('カギが3つ揃った！急いで昇降口へ！', 'good', 3.0);
        this.threatMeter = Math.max(this.threatMeter, 94);
      }
      return true;
    }

    if (hs.kind === 'battery') {
      this.battery = 100;
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      this._setNotice(hs.text, 'good', 2.2);
      return true;
    }

    if (hs.kind === 'nametag') {
      this.hasNameTag = true;
      this.events.push({ type: 'keyPickup', count: this.keys.size });
      this._setNotice(hs.text, 'good', 2.8);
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
      this._setNotice(`鎖と南京錠で閉じられている（カギ ${this.keys.size}/${TOTAL_KEYS}）`, 'warn', 2.2);
      return true;
    }

    if (hs.kind === 'scare') {
      this.scareFlash = 0.85;
      this.events.push({ type: 'scare', scareKind: hs.scareKind || 'knock' });
      this._setNotice(hs.text, 'danger', 2.8);
      if (this.stalkerState === 'calm') {
        this.threatMeter += 18 * this.diff.threatRate;
      }
      return true;
    }

    this._setNotice(hs.text, 'info', 2.6);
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

    if (this.notice) {
      this.notice.timer -= dt;
      if (this.notice.timer <= 0) this.notice = null;
    }
    if (this.scareFlash > 0) {
      this.scareFlash = Math.max(0, this.scareFlash - dt * 1.9);
    }

    if (this.phase !== 'playing') {
      this.phaseTime += dt;
      return;
    }

    this.elapsedSec += dt;

    // 電池の消費／最低限の非常復帰（詰み防止）
    if (this.lightOn && !this.hiding) {
      this.battery = Math.max(0, this.battery - this.diff.batteryDrain * dt);
    } else if (!this.lightOn && this.battery < 12) {
      this.battery = Math.min(12, this.battery + 1.8 * dt);
    }

    // 昇降口はカギ3つ揃う前だけ安全地帯
    const isSafeZone = this.roomId === 'entrance' && this.keys.size < TOTAL_KEYS;

    if (this.stalkerState === 'calm') {
      if (!isSafeZone) {
        const keyBoost = 1 + this.keys.size * 0.22;
        this.threatMeter += (this.lightOn ? 4.4 : 2.1) * keyBoost * this.diff.threatRate * dt;
      }
      if (this.threatMeter >= 100 && !isSafeZone) {
        this.threatMeter = 0;
        this.stalkerState = 'near';
        this.stalkerTimer = this.diff.nearDuration;
        this.stepAccum = 0;
        this.heartbeatAccum = 0;
        this._setNotice('遠くで足音が聞こえる…', 'warn', 2.2);
      }
      return;
    }

    // 足音・心音タイマー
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
        this.events.push({ type: 'stalkerBreath' });
        return;
      }
      this.stalkerTimer -= dt;
      if (this.stalkerTimer <= 0) {
        this.stalkerState = 'hunt';
        this.stalkerTimer = this.diff.huntDuration;
        this._setNotice('来る！今すぐ隠れてライトを消せ！', 'danger', 2.4);
      }
      return;
    }

    if (this.stalkerState === 'hunt') {
      if (this.hiding) {
        this.stalkerState = 'passing';
        this.stalkerPassProgress = 0;
        this.stalkerTimer = this.diff.passDuration;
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
      this.stalkerPassProgress = Math.max(0, Math.min(1, 1 - this.stalkerTimer / this.diff.passDuration));

      if (this.lightOn) {
        this.lightWarnTimer += dt;
        if (this.lightWarnTimer > 0.15 && (!this.notice || this.notice.tone !== 'danger')) {
          this._setNotice('ライトを消せ！！', 'danger', 1.0);
        }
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
        this.events.push({ type: 'survivedPass' });
        this._setNotice('…去っていった。', 'good', 2.0);
      }
    }
  }
}
