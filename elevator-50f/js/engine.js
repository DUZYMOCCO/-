/**
 * 50Fエレベーター 純粋シミュレーションエンジン（DOM非依存）
 * 50Fから1Fへ降りるエレベーターで、人間4種だけを乗せて異変10種（擬態8＋純怪物2）を締め出す。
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
export const BLACKOUT_DURATION = 0.45;
const TRAVEL_TIME = 1.15;

export const HUMAN_TYPES = [
  { id: 'salaryman', label: '会社員', spriteKey: 'human-salaryman' },
  { id: 'office_woman', label: 'OL', spriteKey: 'human-office-woman' },
  { id: 'guard', label: '警備員', spriteKey: 'human-guard' },
  { id: 'student', label: '学生', spriteKey: 'human-student' },
];

export const ANOMALY_CATALOG = [
  // 擬態8種（実写人間ペア完全一致）
  { id: 'neck_snap', name: '首折れ型', kind: 'mimic', pairedHuman: 'salaryman', spriteKey: 'mimic-neck-snap' },
  { id: 'tall_stretch', name: '長身歪み型', kind: 'mimic', pairedHuman: 'salaryman', spriteKey: 'mimic-tall-stretch' },
  { id: 'jaw_split', name: '裂け口型', kind: 'mimic', pairedHuman: 'office_woman', spriteKey: 'mimic-jaw-split' },
  { id: 'faceless', name: 'のっぺら型', kind: 'mimic', pairedHuman: 'office_woman', spriteKey: 'mimic-faceless' },
  { id: 'fake_guard', name: '警備員異変型', kind: 'mimic', pairedHuman: 'guard', spriteKey: 'mimic-fake-guard' },
  { id: 'twin_head', name: '肩乗り双頭型', kind: 'mimic', pairedHuman: 'guard', spriteKey: 'mimic-twin-head' },
  { id: 'vortex_face', name: '渦巻き顔型', kind: 'mimic', pairedHuman: 'student', spriteKey: 'mimic-vortex-face' },
  { id: 'many_eyes', name: '複眼型', kind: 'mimic', pairedHuman: 'student', spriteKey: 'mimic-many-eyes' },
  // 純怪物2種
  { id: 'stalker', name: '赤い追跡者', kind: 'monster', spriteKey: 'monster-stalker' },
  { id: 'inverted', name: '逆さ首', kind: 'monster', spriteKey: 'monster-inverted' },
];

const MIMIC_LIST = ANOMALY_CATALOG.filter((a) => a.kind === 'mimic');
const MONSTER_LIST = ANOMALY_CATALOG.filter((a) => a.kind === 'monster');
const OBVIOUS_POOL = [
  ...MONSTER_LIST,
  ...MIMIC_LIST.filter((a) => ['neck_snap', 'tall_stretch', 'jaw_split', 'fake_guard', 'twin_head'].includes(a.id)),
];
const ANOMALY_BY_ID = Object.fromEntries(ANOMALY_CATALOG.map((a) => [a.id, a]));
const HUMAN_BY_ID = Object.fromEntries(HUMAN_TYPES.map((h) => [h.id, h]));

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

const HUMAN_LINES = [
  '開けて…！',
  '乗せてください！',
  '間に合った…',
  '下にお願いします',
  '閉めないで！',
  'ハァ、ハァ…',
  '誰かいますか！',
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
  '同じ階にいたんです',
];

const MIMIC_REVEAL_LINES = [
  '見 ツ ケ タ',
  '開 ケ ロ',
  '乗 セ ロ',
  '逃 ガ サ ナ イ',
  'イ タ ダ キ',
  'マ ダ マ ダ',
];

const MONSTER_LINES = [
  '………',
];

export function buildFloorSchedule(stops, rng = Math.random) {
  const count = Math.max(1, Math.min(48, Math.floor(stops)));
  const pool = [];
  for (let f = 2; f <= 49; f++) pool.push(f);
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
    baseHumanStyle: opts.baseHumanStyle ?? null,
    anomalyId: opts.anomalyId ?? null,
    anomalyName: opts.anomalyName ?? '',
    spriteKey: opts.spriteKey ?? '',
    revealSpriteKey: opts.revealSpriteKey ?? '',
    z: opts.z ?? 1.0,
    lane: opts.lane ?? 0,
    speed: opts.speed,
    postRevealSpeed: opts.postRevealSpeed ?? opts.speed,
    spawnDelay: opts.spawnDelay ?? 0,
    revealed: opts.kind === 'monster',
    revealZ: opts.revealZ ?? -1,
    revealTimer: 0,
    speech: opts.speech ?? '',
    revealSpeech: opts.revealSpeech ?? '',
    state: 'waiting', // 'waiting' | 'approaching' | 'boarded' | 'blocked'
    stridePhase: 0,
    lastStepPhase: 0,
    jitterSeed: opts.jitterSeed ?? 0,
  };
}

function makeHumanEntity(id, rng, opts = {}) {
  const h = opts.humanType || pick(rng, HUMAN_TYPES);
  return makeEntity({
    id,
    kind: 'human',
    style: h.id,
    baseHumanStyle: h.id,
    spriteKey: h.spriteKey,
    lane: opts.lane,
    speed: opts.speed,
    spawnDelay: opts.spawnDelay,
    speech: opts.speech ?? pick(rng, HUMAN_LINES),
    jitterSeed: rng(),
  });
}

function makeMimicEntity(id, rng, opts = {}) {
  const a = opts.anomaly || pick(rng, MIMIC_LIST);
  const h = HUMAN_BY_ID[a.pairedHuman];
  return makeEntity({
    id,
    kind: 'mimic',
    style: a.id,
    baseHumanStyle: a.pairedHuman,
    anomalyId: a.id,
    anomalyName: a.name,
    spriteKey: h.spriteKey,
    revealSpriteKey: a.spriteKey,
    lane: opts.lane,
    speed: opts.speed,
    postRevealSpeed: opts.postRevealSpeed,
    spawnDelay: opts.spawnDelay,
    revealZ: opts.revealZ,
    speech: opts.speech ?? pick(rng, MIMIC_DISGUISE_LINES),
    revealSpeech: '',
    jitterSeed: rng(),
  });
}

function makeMonsterEntity(id, rng, opts = {}) {
  const a = opts.anomaly || pick(rng, OBVIOUS_POOL);
  return makeEntity({
    id,
    kind: 'monster',
    style: a.id,
    baseHumanStyle: a.pairedHuman ?? null,
    anomalyId: a.id,
    anomalyName: a.name,
    spriteKey: a.spriteKey,
    revealSpriteKey: a.spriteKey,
    lane: opts.lane,
    speed: opts.speed,
    spawnDelay: opts.spawnDelay,
    speech: opts.speech ?? (rng() < 0.2 ? pick(rng, MONSTER_LINES) : ''),
    jitterSeed: rng(),
  });
}

function pickHallwayTheme(pattern, floorNumber, progress, rng) {
  if (pattern === 'chased_human') return 'red';
  if (progress > 0.7 && rng() < 0.34) return 'red';
  if (floorNumber <= 24) return 'ruin';
  return 'normal';
}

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
      'blackout_approach',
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
      'blackout_approach',
      'blackout_approach',
    ];
  }

  const pattern = pick(rng, scenarioPool);
  const hallwayTheme = pickHallwayTheme(pattern, floorNumber, progress, rng);
  const flicker = progress < 0.18 ? 0 : Math.min(0.88, progress * 0.72 + randRange(rng, -0.06, 0.16));
  const entities = [];
  const baseId = `f${floorNumber}_s${stopIndex}`;
  let blackoutAtZ = -1;

  if (pattern === 'solo_human') {
    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, {
        lane: randRange(rng, -0.35, 0.35),
        speed: randRange(rng, 0.52, 0.68) * sm,
        spawnDelay: randRange(rng, 0.05, 0.18),
      })
    );
  } else if (pattern === 'pair_humans') {
    const side = rng() < 0.5 ? -1 : 1;
    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: randRange(rng, 0.58, 0.72) * sm,
        spawnDelay: 0.05,
      }),
      makeHumanEntity(`${baseId}_h1`, rng, {
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: randRange(rng, 0.50, 0.64) * sm,
        spawnDelay: randRange(rng, 0.55, 0.85),
        speech: '私も…！',
      })
    );
  } else if (pattern === 'obvious_monster') {
    entities.push(
      makeMonsterEntity(`${baseId}_m0`, rng, {
        lane: randRange(rng, -0.35, 0.35),
        speed: randRange(rng, 0.34, 0.48) * sm,
        spawnDelay: randRange(rng, 0.05, 0.22),
      })
    );
  } else if (pattern === 'mimic_early' || pattern === 'mimic_late') {
    const isLate = pattern === 'mimic_late';
    const revealZ = isLate ? randRange(rng, 0.52, 0.62) : randRange(rng, 0.66, 0.78);
    const approachSpeed = randRange(rng, 0.38, 0.48) * sm;
    const rawPostSpeed = isLate
      ? randRange(rng, 0.46, 0.56) * sm
      : randRange(rng, 0.44, 0.58) * sm;
    const maxPostSpeed = revealZ / (minMimicWindow + 0.04);
    const postRevealSpeed = Math.min(rawPostSpeed, maxPostSpeed);

    entities.push(
      makeMimicEntity(`${baseId}_x0`, rng, {
        lane: randRange(rng, -0.35, 0.35),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: randRange(rng, 0.05, 0.18),
        revealZ,
      })
    );
  } else if (pattern === 'chased_human') {
    const side = rng() < 0.5 ? -1 : 1;
    const humanSpawn = 0.04;
    const humanSpeed = randRange(rng, 0.62, 0.74) * sm;
    const humanArrival = humanSpawn + 1.0 / humanSpeed;

    const chaserSpeed = randRange(rng, 0.54, 0.68) * sm;
    const targetGap = minChaserGap + randRange(rng, 0.08, 0.34);
    const chaserSpawn = Math.max(humanSpawn + 0.25, humanArrival + targetGap - 1.0 / chaserSpeed);
    const stalker = ANOMALY_BY_ID.stalker;

    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
        speech: pick(rng, CHASED_LINES),
      }),
      makeMonsterEntity(`${baseId}_m1`, rng, {
        anomaly: rng() < 0.72 ? stalker : pick(rng, MONSTER_LIST),
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: chaserSpeed,
        spawnDelay: chaserSpawn,
        speech: '',
      })
    );
  } else if (pattern === 'human_then_mimic') {
    const side = rng() < 0.5 ? -1 : 1;
    const humanSpawn = 0.04;
    const humanSpeed = randRange(rng, 0.66, 0.76) * sm;
    const humanArrival = humanSpawn + 1.0 / humanSpeed;

    const revealZ = randRange(rng, 0.56, 0.68);
    const approachSpeed = randRange(rng, 0.42, 0.52) * sm;
    const maxPostSpeed = revealZ / (minMimicWindow + 0.04);
    const postRevealSpeed = Math.min(randRange(rng, 0.44, 0.56) * sm, maxPostSpeed);

    const timeToReveal = (1.0 - revealZ) / approachSpeed;
    const mimicSpawn = Math.max(0.45, humanArrival + 0.42 - timeToReveal);

    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
      }),
      makeMimicEntity(`${baseId}_x1`, rng, {
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: mimicSpawn,
        revealZ,
      })
    );
  } else if (pattern === 'blackout_approach') {
    blackoutAtZ = randRange(rng, 0.66, 0.76);
    const roll = rng();
    const lane = randRange(rng, -0.35, 0.35);
    if (roll < 0.35) {
      entities.push(
        makeHumanEntity(`${baseId}_h0`, rng, {
          lane,
          speed: randRange(rng, 0.48, 0.60) * sm,
          spawnDelay: 0.06,
          speech: '電気が消えた…！',
        })
      );
    } else if (roll < 0.72) {
      const revealZ = randRange(rng, 0.62, 0.72);
      const approachSpeed = randRange(rng, 0.38, 0.46) * sm;
      const maxPostSpeed = revealZ / (minMimicWindow + 0.08);
      const postRevealSpeed = Math.min(randRange(rng, 0.44, 0.54) * sm, maxPostSpeed);
      entities.push(
        makeMimicEntity(`${baseId}_x0`, rng, {
          lane,
          speed: approachSpeed,
          postRevealSpeed,
          spawnDelay: 0.06,
          revealZ,
        })
      );
    } else {
      const maxSpeed = 0.62 / (minMimicWindow + 0.08);
      entities.push(
        makeMonsterEntity(`${baseId}_m0`, rng, {
          lane,
          speed: Math.min(randRange(rng, 0.36, 0.46) * sm, maxSpeed),
          spawnDelay: 0.06,
          speech: '',
        })
      );
    }
  }

  return {
    stopIndex,
    floorNumber,
    pattern,
    hallwayTheme,
    flicker: Math.max(0, Math.min(0.88, flicker)),
    blackoutAtZ,
    blackoutTriggered: false,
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
    this.blackoutTimer = 0;
    this.rescued = 0;
    this.missedHumans = 0;
    this.narrowEscapes = 0;
    this.doorImpact = null;
    this.statusNotice = null;
    this.encounteredAnomalies = new Set();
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
    this.blackoutTimer = 0;
    this.rescued = 0;
    this.missedHumans = 0;
    this.narrowEscapes = 0;
    this.doorImpact = null;
    this.statusNotice = null;
    this.encounteredAnomalies = new Set();
    this.gameOverReason = '';
    this.gameOverEntity = null;
    this.events = [];

    this._enterMoving();
  }

  _enterMoving() {
    this.phase = 'moving';
    this.phaseTime = 0;
    this.idleTimer = 0;
    this.blackoutTimer = 0;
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
      if (e.kind === 'monster' && e.anomalyId) {
        this.encounteredAnomalies.add(e.anomalyId);
      }

      const activeSpeed = e.kind === 'mimic' && e.revealed ? e.postRevealSpeed : e.speed;
      e.z -= activeSpeed * dt;

      if (e.kind === 'mimic' && e.revealed) {
        e.revealTimer += dt;
      }

      if (
        this.currentFloor.blackoutAtZ > 0 &&
        !this.currentFloor.blackoutTriggered &&
        e.z <= this.currentFloor.blackoutAtZ
      ) {
        this.currentFloor.blackoutTriggered = true;
        this.blackoutTimer = BLACKOUT_DURATION;
        this.events.push({ type: 'blackout' });
      }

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
        e.revealTimer = 0;
        if (e.anomalyId) this.encounteredAnomalies.add(e.anomalyId);
        this.events.push({ type: 'reveal', entityId: e.id, anomalyId: e.anomalyId });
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
            if (e.anomalyId) this.encounteredAnomalies.add(e.anomalyId);
            e.revealed = true;
            this.phase = 'gameover';
            this.phaseTime = 0;
            this.gameOverEntity = e;
            const label = e.anomalyName ? `【${e.anomalyName}】` : e.kind === 'mimic' ? '擬態' : '化け物';
            this.gameOverReason = `${label}をエレベーターに乗せてしまった`;
            this.events.push({ type: 'gameover', kind: e.kind, anomalyId: e.anomalyId });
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
            this.doorImpact = { kind: 'monster', timer: 0.9 };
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

    if (this.blackoutTimer > 0) {
      this.blackoutTimer = Math.max(0, this.blackoutTimer - dt);
    }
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
          this.blackoutTimer = 0;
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
