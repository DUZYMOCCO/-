/**
 * 50Fエレベーター 純粋シミュレーションエンジン（DOM非依存）
 * 50Fから1Fへ降りるエレベーターで、人間4種だけを乗せて異変10種（擬態8＋純怪物2）を締め出す。
 */

export const START_FLOOR = 50;
export const END_FLOOR = 1;

export const DIFFICULTIES = {
  normal: { id: 'normal', label: 'ふつう', stops: 15, stepMode: 'skip', doorCloseTime: 0.42, speedMul: 1.0, travelTime: 1.15 },
  hard: { id: 'hard', label: 'むずかしい', stops: 18, stepMode: 'skip', doorCloseTime: 0.36, speedMul: 1.16, travelTime: 1.05 },
  all_floors: { id: 'all_floors', label: '1階ずつ', stops: 48, stepMode: 'every', doorCloseTime: 0.40, speedMul: 1.06, travelTime: 0.56 },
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
  // 純怪物8種
  { id: 'stalker', name: '赤い追跡者', kind: 'monster', spriteKey: 'monster-stalker' },
  { id: 'inverted', name: '逆さ首', kind: 'monster', spriteKey: 'monster-inverted' },
  { id: 'crawler', name: '天井這い', kind: 'monster', spriteKey: 'monster-crawler' },
  { id: 'long_hair', name: '濡れ女', kind: 'monster', spriteKey: 'monster-long-hair' },
  { id: 'peeker', name: '隙間覗き', kind: 'monster', spriteKey: 'monster-peeker' },
  { id: 'doll', name: '市松人形', kind: 'monster', spriteKey: 'monster-doll' },
  { id: 'shadow_tall', name: '八尺影', kind: 'monster', spriteKey: 'monster-shadow-tall' },
  { id: 'nurse', name: '包帯の女', kind: 'monster', spriteKey: 'monster-nurse' },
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

export function buildFloorSchedule(stops, rng = Math.random, stepMode = 'skip') {
  if (stepMode === 'every') {
    const seq = [];
    for (let f = START_FLOOR - 1; f >= END_FLOOR + 1; f--) seq.push(f);
    return seq;
  }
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
    entryStyle: opts.entryStyle ?? 'walk', // 'walk' | 'ceiling_crawl' | 'side_peek' | 'blink_teleport' | 'already_close' | 'sprint_burst'
    peekSide: opts.peekSide ?? 0,
    pauseTimer: opts.pauseTimer ?? 0,
    pauseDuration: opts.pauseDuration ?? opts.pauseTimer ?? 0,
    blinkStep: opts.blinkStep ?? 0,
    blinkInterval: opts.blinkInterval ?? 0.56,
    blinkTimer: opts.blinkTimer ?? 0,
    blinkFlash: 0,
    burstZ: opts.burstZ ?? -1,
    burstSpeed: opts.burstSpeed ?? opts.speed,
    bursted: false,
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
    z: opts.z,
    lane: opts.lane,
    speed: opts.speed,
    spawnDelay: opts.spawnDelay,
    speech: opts.speech ?? (rng() < 0.2 ? pick(rng, MONSTER_LINES) : ''),
    jitterSeed: rng(),
    entryStyle: opts.entryStyle,
    peekSide: opts.peekSide,
    pauseTimer: opts.pauseTimer,
    pauseDuration: opts.pauseDuration,
    blinkStep: opts.blinkStep,
    blinkInterval: opts.blinkInterval,
    blinkTimer: opts.blinkTimer,
    burstZ: opts.burstZ,
    burstSpeed: opts.burstSpeed,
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
    scenarioPool = [
      'solo_human',
      'solo_human',
      'obvious_monster',
      'obvious_monster',
      'ceiling_crawl',
      'side_peek',
    ];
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
      'ceiling_crawl',
      'side_peek',
      'blink_teleport',
      'already_close',
      'sprint_burst',
      'fake_empty',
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
      'ceiling_crawl',
      'side_peek',
      'blink_teleport',
      'already_close',
      'sprint_burst',
      'fake_empty',
    ];
  }

  let pattern = pick(rng, scenarioPool);
  if (diff.stepMode === 'every' && stopIndex >= 2 && rng() < 0.12) {
    pattern = 'empty_floor';
  }
  const hallwayTheme = pickHallwayTheme(pattern, floorNumber, progress, rng);
  const flicker = progress < 0.18 ? 0 : Math.min(0.88, progress * 0.72 + randRange(rng, -0.06, 0.16));
  const entities = [];
  const baseId = `f${floorNumber}_s${stopIndex}`;
  let blackoutAtZ = -1;
  let autoCloseTime = 0;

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
  } else if (pattern === 'ceiling_crawl') {
    const anom = rng() < 0.75 ? ANOMALY_BY_ID.crawler : ANOMALY_BY_ID.inverted;
    entities.push(
      makeMonsterEntity(`${baseId}_cc0`, rng, {
        anomaly: anom,
        lane: randRange(rng, -0.22, 0.22),
        speed: randRange(rng, 0.36, 0.48) * sm,
        spawnDelay: randRange(rng, 0.06, 0.22),
        speech: '',
        entryStyle: 'ceiling_crawl',
      })
    );
  } else if (pattern === 'side_peek') {
    const side = rng() < 0.5 ? -1 : 1;
    const pool = [ANOMALY_BY_ID.peeker, ANOMALY_BY_ID.long_hair, ANOMALY_BY_ID.faceless];
    const anom = rng() < 0.65 ? ANOMALY_BY_ID.peeker : pick(rng, pool);
    const pauseDur = Math.max(diff.doorCloseTime + 0.56, 0.92);
    const maxLunge = 0.56 / (diff.doorCloseTime + 0.45);
    entities.push(
      makeMonsterEntity(`${baseId}_sp0`, rng, {
        anomaly: anom,
        z: 0.56,
        lane: side * 0.98,
        peekSide: side,
        pauseTimer: pauseDur,
        pauseDuration: pauseDur,
        speed: Math.min(0.54 * sm, maxLunge),
        spawnDelay: 0.30,
        speech: '',
        entryStyle: 'side_peek',
      })
    );
  } else if (pattern === 'blink_teleport') {
    const pool = [ANOMALY_BY_ID.long_hair, ANOMALY_BY_ID.doll, ANOMALY_BY_ID.shadow_tall];
    const interval = randRange(rng, 0.52, 0.62);
    entities.push(
      makeMonsterEntity(`${baseId}_bt0`, rng, {
        anomaly: pick(rng, pool),
        z: 0.94,
        lane: randRange(rng, -0.26, 0.26),
        speed: 0.35 * sm,
        spawnDelay: 0.06,
        speech: '',
        entryStyle: 'blink_teleport',
        blinkStep: 0,
        blinkInterval: interval,
        blinkTimer: interval,
      })
    );
  } else if (pattern === 'already_close') {
    const pool = [ANOMALY_BY_ID.doll, ANOMALY_BY_ID.shadow_tall, ANOMALY_BY_ID.nurse, ANOMALY_BY_ID.faceless];
    const pauseDur = Math.max(diff.doorCloseTime + 0.56, 0.96);
    entities.push(
      makeMonsterEntity(`${baseId}_ac0`, rng, {
        anomaly: pick(rng, pool),
        z: 0.46,
        lane: randRange(rng, -0.2, 0.2),
        pauseTimer: pauseDur,
        pauseDuration: pauseDur,
        speed: 0.58 * sm,
        spawnDelay: 0.02,
        speech: '',
        entryStyle: 'already_close',
      })
    );
  } else if (pattern === 'sprint_burst') {
    const pool = [ANOMALY_BY_ID.stalker, ANOMALY_BY_ID.nurse, ANOMALY_BY_ID.neck_snap];
    const burstZ = randRange(rng, 0.64, 0.72);
    const burstSpeed = Math.min(0.76 * sm, burstZ / (minMimicWindow + 0.04));
    entities.push(
      makeMonsterEntity(`${baseId}_sb0`, rng, {
        anomaly: pick(rng, pool),
        lane: randRange(rng, -0.28, 0.28),
        speed: randRange(rng, 0.28, 0.34) * sm,
        burstZ,
        burstSpeed,
        spawnDelay: 0.08,
        speech: '',
        entryStyle: 'sprint_burst',
      })
    );
  } else if (pattern === 'fake_empty') {
    const delay = randRange(rng, 0.85, 1.15);
    if (rng() < 0.45) {
      entities.push(
        makeHumanEntity(`${baseId}_fe_h0`, rng, {
          lane: randRange(rng, -0.28, 0.28),
          speed: randRange(rng, 0.58, 0.72) * sm,
          spawnDelay: delay,
          speech: '待って、乗せて！',
        })
      );
    } else {
      const pool = [ANOMALY_BY_ID.crawler, ANOMALY_BY_ID.peeker, ANOMALY_BY_ID.nurse];
      entities.push(
        makeMonsterEntity(`${baseId}_fe_m0`, rng, {
          anomaly: pick(rng, pool),
          lane: randRange(rng, -0.28, 0.28),
          speed: randRange(rng, 0.38, 0.50) * sm,
          spawnDelay: delay,
          speech: '',
        })
      );
    }
  } else if (pattern === 'empty_floor') {
    autoCloseTime = 1.15;
  }

  return {
    stopIndex,
    floorNumber,
    pattern,
    hallwayTheme,
    flicker: Math.max(0, Math.min(0.88, flicker)),
    blackoutAtZ,
    blackoutTriggered: false,
    autoCloseTime,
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

    const schedule = buildFloorSchedule(this.diff.stops, this.rng, this.diff.stepMode);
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

      if (e.blinkFlash > 0) e.blinkFlash = Math.max(0, e.blinkFlash - dt);

      e.state = 'approaching';
      if (e.kind === 'monster' && e.anomalyId) {
        this.encounteredAnomalies.add(e.anomalyId);
      }

      if (e.entryStyle === 'side_peek' && e.pauseTimer > 0) {
        e.pauseTimer = Math.max(0, e.pauseTimer - dt);
        const dur = Math.max(0.01, e.pauseDuration || 0.92);
        const p = Math.min(1, 1 - e.pauseTimer / dur);
        e.lane = e.peekSide * (0.98 - 0.48 * p);
        continue;
      }

      if (e.entryStyle === 'already_close' && e.pauseTimer > 0) {
        e.pauseTimer = Math.max(0, e.pauseTimer - dt);
        continue;
      }

      if (e.entryStyle === 'blink_teleport') {
        e.blinkTimer -= dt;
        if (e.blinkTimer <= 0) {
          e.blinkFlash = 0.16;
          if (e.blinkStep === 0) {
            e.z = 0.68;
            e.blinkStep = 1;
            e.blinkTimer = e.blinkInterval;
          } else if (e.blinkStep === 1) {
            e.z = 0.42;
            e.blinkStep = 2;
            e.blinkTimer = Math.max(e.blinkInterval, this.diff.doorCloseTime + 0.54);
          } else {
            e.z = 0;
            e.blinkStep = 3;
          }
          this.events.push({ type: 'blinkStep', z: e.z });
        }
        if (e.z > 0) continue;
      }

      const activeSpeed = e.kind === 'mimic' && e.revealed ? e.postRevealSpeed : e.speed;
      if (e.entryStyle !== 'blink_teleport') {
        e.z -= activeSpeed * dt;
      }

      if (e.entryStyle === 'sprint_burst' && !e.bursted && e.z <= e.burstZ) {
        e.bursted = true;
        e.speed = e.burstSpeed;
        this.events.push({ type: 'reveal', entityId: e.id, anomalyId: e.anomalyId });
      }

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

      const strideMul = e.entryStyle === 'ceiling_crawl' ? 11.5 : e.bursted ? 8.2 : 5.2;
      e.stridePhase += activeSpeed * dt * strideMul;
      if (e.entryStyle !== 'blink_teleport' && Math.floor(e.stridePhase) > Math.floor(e.lastStepPhase)) {
        e.lastStepPhase = e.stridePhase;
        this.events.push({
          type: 'step',
          z: Math.max(0, e.z),
          isMonster: e.kind === 'monster' || (e.kind === 'mimic' && e.revealed),
          scuttle: e.entryStyle === 'ceiling_crawl',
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
      const autoClose = this.currentFloor.autoCloseTime || IDLE_AUTO_CLOSE;
      if (this.idleTimer >= autoClose) {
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
      const travelTime = this.diff.travelTime || TRAVEL_TIME;
      const t = Math.min(1, this.phaseTime / travelTime);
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
