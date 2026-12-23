/**
 * 50Fエレベーター 純粋シミュレーションエンジン（DOM非依存）
 * 50Fから1Fへ降りるエレベーターで、人間だけを乗せて化け物を締め出す。
 */

export const START_FLOOR = 50;
export const END_FLOOR = 1;

export const DIFFICULTIES = {
  normal: { id: 'normal', label: 'ふつう', stops: 15, doorCloseTime: 0.42, speedMul: 1.0 },
  hard: { id: 'hard', label: 'むずかしい', stops: 18, doorCloseTime: 0.36, speedMul: 1.16 },
};

export const DOOR_OPEN_TIME = 0.42;
export const CLOSE_DEBOUNCE = 0.16;
export const BOARD_DOOR_THRESHOLD = 0.25;
export const IDLE_AUTO_CLOSE = 2.2;
const TRAVEL_TIME = 1.15;

export function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng, min, max) {
  return min + rng() * (max - min);
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

const HUMAN_STYLES = ['coat', 'suit', 'hoodie', 'office'];
const MONSTER_STYLES = ['tall', 'crawler', 'hollow', 'grin'];
const TELL_TYPES = ['neck', 'limbs', 'face', 'glitch'];

const HUMAN_LINES = [
  '開けて…！',
  '乗せてください！',
  '間に合った…',
  '下にお願いします',
  '閉めないで！',
  'ハァ、ハァ…',
];

const CHASED_LINES = [
  '後ろから来る！！',
  '乗ったらすぐ閉めて！',
  'お願い、早く！！',
  '来てる、来てる！！',
];

const MIMIC_DISGUISE_LINES = [
  'あ、開いててよかった',
  '乗せてください',
  'ふぅ…危なかった',
  '1階ですよね？',
  '間に合いましたか？',
];

const MIMIC_REVEAL_LINES = [
  '見 ツ ケ タ',
  '開 ケ ロ',
  '乗 セ ロ',
  '逃 ガ サ ナ イ',
  'イ タ ダ キ',
];

const MONSTER_LINES = [
  '………',
  'ギチ…ギチ…',
  'カエセ…',
  'アケロ…',
];

/**
 * 2〜49階の間で、厳密に降順の停止階リストを生成する。
 */
export function buildFloorSchedule(stops, rng = Math.random) {
  const count = Math.max(1, Math.min(48, Math.floor(stops)));
  const pool = [];
  for (let f = 2; f <= 49; f++) pool.push(f);
  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count).sort((a, b) => b - a);
}

function makeEntity(opts) {
  return {
    id: opts.id,
    kind: opts.kind, // 'human' | 'monster' | 'mimic'
    style: opts.style,
    z: opts.z ?? 1.0,
    speed: opts.speed,
    postRevealSpeed: opts.postRevealSpeed ?? opts.speed,
    spawnDelay: opts.spawnDelay ?? 0,
    revealed: opts.kind === 'monster',
    revealZ: opts.revealZ ?? -1,
    tellType: opts.tellType ?? null,
    speech: opts.speech ?? '',
    revealSpeech: opts.revealSpeech ?? '',
    state: 'waiting', // 'waiting' | 'approaching' | 'boarded' | 'blocked'
    stridePhase: 0,
    lastStepPhase: 0,
    jitterSeed: opts.jitterSeed ?? 0,
  };
}

/**
 * 1フロア分のシナリオを生成する。
 * フェアネス保証:
 * - mimic: revealZ / postRevealSpeed >= diff.doorCloseTime + 0.50
 * - chased_human: chaser到達時刻 - human到達時刻 >= diff.doorCloseTime + 0.38
 */
export function buildFloorScenario(stopIndex, totalStops, floorNumber, diff = DIFFICULTIES.normal, rng = Math.random) {
  const progress = totalStops > 1 ? stopIndex / (totalStops - 1) : 1;
  const sm = diff.speedMul;
  const minMimicWindow = diff.doorCloseTime + 0.50;
  const minChaserGap = diff.doorCloseTime + 0.38;

  let scenarioPool;
  if (stopIndex === 0) {
    scenarioPool = ['solo_human'];
  } else if (stopIndex === 1) {
    scenarioPool = ['obvious_monster'];
  } else if (progress < 0.25) {
    scenarioPool = ['solo_human', 'solo_human', 'obvious_monster', 'obvious_monster'];
  } else if (progress < 0.6) {
    scenarioPool = [
      'solo_human',
      'pair_humans',
      'obvious_monster',
      'mimic_early',
      'mimic_early',
      'chased_human',
      'chased_human',
    ];
  } else {
    scenarioPool = [
      'solo_human',
      'pair_humans',
      'obvious_monster',
      'mimic_early',
      'mimic_late',
      'mimic_late',
      'chased_human',
      'chased_human',
      'human_then_mimic',
    ];
  }

  const pattern = pick(rng, scenarioPool);
  const flicker = progress < 0.2 ? 0 : Math.min(0.85, progress * 0.72 + randRange(rng, -0.08, 0.14));
  const entities = [];
  const baseId = `f${floorNumber}_s${stopIndex}`;

  if (pattern === 'solo_human') {
    entities.push(
      makeEntity({
        id: `${baseId}_h0`,
        kind: 'human',
        style: pick(rng, HUMAN_STYLES),
        speed: randRange(rng, 0.52, 0.68) * sm,
        spawnDelay: randRange(rng, 0.05, 0.2),
        speech: pick(rng, HUMAN_LINES),
        jitterSeed: rng(),
      })
    );
  } else if (pattern === 'pair_humans') {
    const firstSpeed = randRange(rng, 0.58, 0.72) * sm;
    const secondSpeed = randRange(rng, 0.50, 0.64) * sm;
    entities.push(
      makeEntity({
        id: `${baseId}_h0`,
        kind: 'human',
        style: pick(rng, HUMAN_STYLES),
        speed: firstSpeed,
        spawnDelay: 0.05,
        speech: pick(rng, HUMAN_LINES),
        jitterSeed: rng(),
      }),
      makeEntity({
        id: `${baseId}_h1`,
        kind: 'human',
        style: pick(rng, HUMAN_STYLES),
        speed: secondSpeed,
        spawnDelay: randRange(rng, 0.55, 0.85),
        speech: '私も…！',
        jitterSeed: rng(),
      })
    );
  } else if (pattern === 'obvious_monster') {
    entities.push(
      makeEntity({
        id: `${baseId}_m0`,
        kind: 'monster',
        style: pick(rng, MONSTER_STYLES),
        speed: randRange(rng, 0.34, 0.48) * sm,
        spawnDelay: randRange(rng, 0.05, 0.25),
        speech: rng() < 0.55 ? pick(rng, MONSTER_LINES) : '',
        jitterSeed: rng(),
      })
    );
  } else if (pattern === 'mimic_early' || pattern === 'mimic_late') {
    const isLate = pattern === 'mimic_late';
    const revealZ = isLate ? randRange(rng, 0.50, 0.62) : randRange(rng, 0.66, 0.78);
    const approachSpeed = randRange(rng, 0.38, 0.48) * sm;
    const rawPostSpeed = isLate
      ? randRange(rng, 0.46, 0.56) * sm
      : randRange(rng, 0.44, 0.58) * sm;
    // 厳密にフェアネス上限でクランプ（revealZ / postRevealSpeed >= minMimicWindow + 0.04 マージン）
    const maxPostSpeed = revealZ / (minMimicWindow + 0.04);
    const postRevealSpeed = Math.min(rawPostSpeed, maxPostSpeed);

    entities.push(
      makeEntity({
        id: `${baseId}_x0`,
        kind: 'mimic',
        style: pick(rng, HUMAN_STYLES),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: randRange(rng, 0.05, 0.18),
        revealZ,
        tellType: pick(rng, TELL_TYPES),
        speech: pick(rng, MIMIC_DISGUISE_LINES),
        revealSpeech: pick(rng, MIMIC_REVEAL_LINES),
        jitterSeed: rng(),
      })
    );
  } else if (pattern === 'chased_human') {
    const humanSpawn = 0.04;
    const humanSpeed = randRange(rng, 0.62, 0.74) * sm;
    const humanArrival = humanSpawn + 1.0 / humanSpeed;

    const chaserSpeed = randRange(rng, 0.54, 0.68) * sm;
    const targetGap = minChaserGap + randRange(rng, 0.08, 0.34);
    const minChaserSpawn = humanArrival + targetGap - 1.0 / chaserSpeed;
    const chaserSpawn = Math.max(humanSpawn + 0.25, minChaserSpawn);

    entities.push(
      makeEntity({
        id: `${baseId}_h0`,
        kind: 'human',
        style: pick(rng, HUMAN_STYLES),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
        speech: pick(rng, CHASED_LINES),
        jitterSeed: rng(),
      }),
      makeEntity({
        id: `${baseId}_m1`,
        kind: 'monster',
        style: pick(rng, MONSTER_STYLES),
        speed: chaserSpeed,
        spawnDelay: chaserSpawn,
        speech: '',
        jitterSeed: rng(),
      })
    );
  } else if (pattern === 'human_then_mimic') {
    const humanSpawn = 0.04;
    const humanSpeed = randRange(rng, 0.66, 0.76) * sm;
    const humanArrival = humanSpawn + 1.0 / humanSpeed;

    const revealZ = randRange(rng, 0.56, 0.68);
    const approachSpeed = randRange(rng, 0.42, 0.52) * sm;
    const maxPostSpeed = revealZ / (minMimicWindow + 0.04);
    const postRevealSpeed = Math.min(randRange(rng, 0.44, 0.56) * sm, maxPostSpeed);

    // ミミックは人間が到着した後に正体を現す
    const timeToReveal = (1.0 - revealZ) / approachSpeed;
    const mimicSpawn = Math.max(0.45, humanArrival + 0.42 - timeToReveal);

    entities.push(
      makeEntity({
        id: `${baseId}_h0`,
        kind: 'human',
        style: pick(rng, HUMAN_STYLES),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
        speech: pick(rng, HUMAN_LINES),
        jitterSeed: rng(),
      }),
      makeEntity({
        id: `${baseId}_x1`,
        kind: 'mimic',
        style: pick(rng, HUMAN_STYLES),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: mimicSpawn,
        revealZ,
        tellType: pick(rng, TELL_TYPES),
        speech: pick(rng, MIMIC_DISGUISE_LINES),
        revealSpeech: pick(rng, MIMIC_REVEAL_LINES),
        jitterSeed: rng(),
      })
    );
  }

  return {
    stopIndex,
    floorNumber,
    pattern,
    flicker: Math.max(0, Math.min(0.85, flicker)),
    entities,
  };
}

export class ElevatorGame {
  constructor(difficulty = 'normal', rng = Math.random) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.rng = rng;
    this.resetToTitle();
  }

  resetToTitle() {
    this.phase = 'title';
    this.floor = START_FLOOR;
    this.displayFloor = START_FLOOR;
    this.stopIndex = 0;
    this.floors = [];
    this.totalHumans = 0;
    this.currentFloor = null;
    this.doorOpen = 0;
    this.phaseTime = 0;
    this.travelStartFloor = START_FLOOR;
    this.travelTargetFloor = START_FLOOR;
    this.idleTimer = 0;
    this.rescued = 0;
    this.missedHumans = 0;
    this.narrowEscapes = 0;
    this.doorImpact = null;
    this.statusNotice = null;
    this.gameOverReason = '';
    this.gameOverEntity = null;
    this.events = [];
  }

  start(difficulty = this.difficultyId, rng = this.rng) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.rng = rng;

    const schedule = buildFloorSchedule(this.diff.stops, this.rng);
    this.floors = schedule.map((fNum, idx) =>
      buildFloorScenario(idx, schedule.length, fNum, this.diff, this.rng)
    );
    this.totalHumans = 0;
    for (const fl of this.floors) {
      for (const e of fl.entities) {
        if (e.kind === 'human') this.totalHumans++;
      }
    }

    this.floor = START_FLOOR;
    this.displayFloor = START_FLOOR;
    this.stopIndex = 0;
    this.currentFloor = null;
    this.doorOpen = 0;
    this.phaseTime = 0;
    this.idleTimer = 0;
    this.rescued = 0;
    this.missedHumans = 0;
    this.narrowEscapes = 0;
    this.doorImpact = null;
    this.statusNotice = null;
    this.gameOverReason = '';
    this.gameOverEntity = null;
    this.events = [];

    this._enterMoving();
  }

  _enterMoving() {
    this.phase = 'moving';
    this.phaseTime = 0;
    this.idleTimer = 0;
    this.doorOpen = 0;
    this.travelStartFloor = this.floor;
    if (this.stopIndex < this.floors.length) {
      this.travelTargetFloor = this.floors[this.stopIndex].floorNumber;
    } else {
      this.travelTargetFloor = END_FLOOR;
    }
  }

  pressClose() {
    if (this.phase === 'open') {
      this.phase = 'closing';
      this.phaseTime = 0;
      this.events.push({ type: 'doorClose' });
      return true;
    }
    if (this.phase === 'opening' && this.phaseTime >= CLOSE_DEBOUNCE) {
      this.phase = 'closing';
      this.phaseTime = 0;
      this.events.push({ type: 'doorClose' });
      return true;
    }
    return false;
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  _setNotice(text, tone = 'info', duration = 1.1) {
    this.statusNotice = { text, tone, timer: duration };
  }

  _advanceEntities(dt) {
    if (!this.currentFloor) return;
    const entities = this.currentFloor.entities;
    let allResolved = true;

    for (const e of entities) {
      if (e.state === 'boarded' || e.state === 'blocked') continue;
      allResolved = false;

      if (e.spawnDelay > 0) {
        e.spawnDelay -= dt;
        if (e.spawnDelay > 0) continue;
      }

      e.state = 'approaching';
      const activeSpeed = e.kind === 'mimic' && e.revealed ? e.postRevealSpeed : e.speed;
      e.z -= activeSpeed * dt;

      e.stridePhase += activeSpeed * dt * 5.2;
      if (Math.floor(e.stridePhase) > Math.floor(e.lastStepPhase)) {
        e.lastStepPhase = e.stridePhase;
        this.events.push({
          type: 'step',
          z: Math.max(0, e.z),
          isMonster: e.kind === 'monster' || (e.kind === 'mimic' && e.revealed),
        });
      }

      if (e.kind === 'mimic' && !e.revealed && e.z <= e.revealZ) {
        e.revealed = true;
        this.events.push({ type: 'reveal', entityId: e.id });
      }

      if (e.z <= 0) {
        e.z = 0;
        if (this.doorOpen > BOARD_DOOR_THRESHOLD) {
          e.state = 'boarded';
          if (e.kind === 'human') {
            this.rescued++;
            this.events.push({ type: 'rescue', rescued: this.rescued });
            this._setNotice('+1 救助', 'rescue', 1.0);
          } else {
            this.phase = 'gameover';
            this.phaseTime = 0;
            this.gameOverEntity = e;
            this.gameOverReason =
              e.kind === 'mimic'
                ? '人間に化けたものを乗せてしまった'
                : '化け物をエレベーターに乗せてしまった';
            this.events.push({ type: 'gameover', kind: e.kind });
            return;
          }
        } else {
          e.state = 'blocked';
          if (e.kind === 'human') {
            this.missedHumans++;
            this.doorImpact = { kind: 'human', timer: 0.65 };
            this.events.push({ type: 'doorBangHuman' });
            this._setNotice('締め出してしまった…', 'warn', 1.0);
          } else {
            this.narrowEscapes++;
            this.doorImpact = { kind: 'monster', timer: 0.72 };
            this.events.push({ type: 'doorBangMonster' });
            this._setNotice('危機一髪！', 'escape', 1.15);
          }
        }
      }
    }

    if (this.phase === 'open' && allResolved) {
      this.idleTimer += dt;
      if (this.idleTimer >= IDLE_AUTO_CLOSE) {
        this.phase = 'closing';
        this.phaseTime = 0;
        this.events.push({ type: 'doorClose' });
      }
    }
  }

  step(rawDt) {
    const dt = Math.max(0, Math.min(0.05, rawDt || 0));

    if (this.doorImpact) {
      this.doorImpact.timer -= dt;
      if (this.doorImpact.timer <= 0) this.doorImpact = null;
    }
    if (this.statusNotice) {
      this.statusNotice.timer -= dt;
      if (this.statusNotice.timer <= 0) this.statusNotice = null;
    }

    if (this.phase === 'title' || this.phase === 'gameover' || this.phase === 'clear') {
      this.phaseTime += dt;
      return;
    }

    this.phaseTime += dt;

    if (this.phase === 'moving') {
      const t = Math.min(1, this.phaseTime / TRAVEL_TIME);
      const eased = t * t * (3 - 2 * t);
      this.displayFloor = this.travelStartFloor + (this.travelTargetFloor - this.travelStartFloor) * eased;
      if (t >= 1) {
        this.floor = this.travelTargetFloor;
        this.displayFloor = this.travelTargetFloor;
        if (this.stopIndex >= this.floors.length) {
          this.phase = 'clear';
          this.phaseTime = 0;
          this.events.push({ type: 'clear', rank: this.getRank().rank });
        } else {
          this.currentFloor = this.floors[this.stopIndex];
          this.phase = 'opening';
          this.phaseTime = 0;
          this.idleTimer = 0;
          this.events.push({ type: 'chime', floor: this.floor });
          this.events.push({ type: 'doorOpen' });
        }
      }
      return;
    }

    if (this.phase === 'opening') {
      this.doorOpen = Math.min(1, this.phaseTime / DOOR_OPEN_TIME);
      if (this.doorOpen > 0.35) {
        this._advanceEntities(dt);
        if (this.phase === 'gameover') return;
      }
      if (this.doorOpen >= 1 && this.phase === 'opening') {
        this.phase = 'open';
        this.phaseTime = 0;
      }
      return;
    }

    if (this.phase === 'open') {
      this.doorOpen = 1;
      this._advanceEntities(dt);
      return;
    }

    if (this.phase === 'closing') {
      this.doorOpen = Math.max(0, this.doorOpen - dt / this.diff.doorCloseTime);
      this._advanceEntities(dt);
      if (this.phase === 'gameover') return;

      if (this.doorOpen <= 0) {
        this.doorOpen = 0;
        if (this.currentFloor) {
          for (const e of this.currentFloor.entities) {
            if (e.state === 'waiting' || e.state === 'approaching') {
              e.state = 'blocked';
              if (e.kind === 'human') {
                this.missedHumans++;
              } else {
                this.narrowEscapes++;
              }
            }
          }
        }
        this.stopIndex++;
        this._enterMoving();
      }
    }
  }

  getRank() {
    const ratio = this.totalHumans > 0 ? this.rescued / this.totalHumans : 1;
    if (ratio >= 0.9 && this.missedHumans === 0) {
      return { rank: 'S', epilogue: '完璧な判断だ。全員が朝の光を見た。' };
    }
    if (ratio >= 0.72) {
      return { rank: 'A', epilogue: '多くの命を救い、1階へ辿り着いた。' };
    }
    if (ratio >= 0.45) {
      return { rank: 'B', epilogue: '生き延びたが、閉じた扉の向こうに声が残る。' };
    }
    return { rank: 'C', epilogue: 'なんとか1階へ。背後で何かが爪を鳴らした。' };
  }
}
