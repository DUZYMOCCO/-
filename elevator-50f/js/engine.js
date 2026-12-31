/**
 * 50Fエレベーター 純粋シミュレーションエンジン（DOM非依存）
 * 50Fから1Fへ降りるビルモード（人間4種・異変16種）と、
 * ドアを閉めるたびに行き先を選ぶ宇宙船アドベンチャーモード（6層15区画・10種マルチエンディング）。
 */

export const START_FLOOR = 50;
export const END_FLOOR = 1;
export const SPACE_LAYERS = 6;

export const DIFFICULTIES = {
  // 50Fビル（スキップ下降）
  normal: { id: 'normal', label: '50Fビル ふつう', modeGroup: 'building', tier: 'normal', themeMode: 'building', stops: 15, stepMode: 'skip', doorCloseTime: 0.42, speedMul: 1.0, travelTime: 1.15 },
  hard: { id: 'hard', label: '50Fビル むずかしい', modeGroup: 'building', tier: 'hard', themeMode: 'building', stops: 18, stepMode: 'skip', doorCloseTime: 0.36, speedMul: 1.16, travelTime: 1.05 },
  extreme: { id: 'extreme', label: '50Fビル 激ムズ', modeGroup: 'building', tier: 'extreme', themeMode: 'building', stops: 22, stepMode: 'skip', doorCloseTime: 0.31, speedMul: 1.32, travelTime: 0.92 },
  // 1階ずつ（全48階連続）
  all_floors: { id: 'all_floors', label: '1階ずつ ふつう', modeGroup: 'all_floors', tier: 'normal', themeMode: 'building', stops: 48, stepMode: 'every', doorCloseTime: 0.40, speedMul: 1.06, travelTime: 0.56 },
  all_floors_hard: { id: 'all_floors_hard', label: '1階ずつ むずかしい', modeGroup: 'all_floors', tier: 'hard', themeMode: 'building', stops: 48, stepMode: 'every', doorCloseTime: 0.35, speedMul: 1.20, travelTime: 0.50 },
  all_floors_extreme: { id: 'all_floors_extreme', label: '1階ずつ 激ムズ', modeGroup: 'all_floors', tier: 'extreme', themeMode: 'building', stops: 48, stepMode: 'every', doorCloseTime: 0.30, speedMul: 1.34, travelTime: 0.44 },
  // 宇宙船（6層分岐脱出アドベンチャー）
  spaceship: { id: 'spaceship', label: '宇宙船 ふつう', modeGroup: 'spaceship', tier: 'normal', themeMode: 'spaceship', stops: 6, stepMode: 'skip', doorCloseTime: 0.38, speedMul: 1.08, travelTime: 0.95 },
  spaceship_hard: { id: 'spaceship_hard', label: '宇宙船 むずかしい', modeGroup: 'spaceship', tier: 'hard', themeMode: 'spaceship', stops: 6, stepMode: 'skip', doorCloseTime: 0.34, speedMul: 1.22, travelTime: 0.88 },
  spaceship_extreme: { id: 'spaceship_extreme', label: '宇宙船 激ムズ', modeGroup: 'spaceship', tier: 'extreme', themeMode: 'spaceship', stops: 6, stepMode: 'skip', doorCloseTime: 0.29, speedMul: 1.36, travelTime: 0.80 },
};

export function resolveDifficultyId(modeGroup = 'building', tier = 'normal') {
  const safeMode = modeGroup === 'all_floors' || modeGroup === 'spaceship' ? modeGroup : 'building';
  const safeTier = tier === 'hard' || tier === 'extreme' ? tier : 'normal';
  if (safeMode === 'building') {
    return safeTier === 'extreme' ? 'extreme' : safeTier === 'hard' ? 'hard' : 'normal';
  }
  if (safeMode === 'all_floors') {
    return safeTier === 'extreme' ? 'all_floors_extreme' : safeTier === 'hard' ? 'all_floors_hard' : 'all_floors';
  }
  return safeTier === 'extreme' ? 'spaceship_extreme' : safeTier === 'hard' ? 'spaceship_hard' : 'spaceship';
}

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

export const SPACE_CREW_TYPES = [
  { id: 'astronaut', label: '宇宙服クルー', spriteKey: 'space-crew-astronaut' },
  { id: 'engineer', label: '機関士', spriteKey: 'space-crew-engineer' },
  { id: 'medic', label: '船医', spriteKey: 'space-crew-medic' },
];

export const SPACE_ANOMALY_CATALOG = [
  // 宇宙船擬態3種（乗員ペア完全一致）
  { id: 'visor_parasite', name: 'バイザー寄生型', kind: 'mimic', pairedHuman: 'astronaut', spriteKey: 'space-mimic-visor' },
  { id: 'rogue_android', name: '暴走シンセティック', kind: 'mimic', pairedHuman: 'engineer', spriteKey: 'space-mimic-android' },
  { id: 'spore_host', name: '胞子感染型', kind: 'mimic', pairedHuman: 'medic', spriteKey: 'space-mimic-spore' },
  // 純異星体5種
  { id: 'xeno_hunter', name: '漆黒の捕食者', kind: 'monster', spriteKey: 'space-alien-xeno' },
  { id: 'hull_crawler', name: '天井寄生虫', kind: 'monster', spriteKey: 'space-alien-crawler' },
  { id: 'zero_g_jelly', name: '無重力クラゲ体', kind: 'monster', spriteKey: 'space-alien-parasite' },
  { id: 'hollow_suit', name: '空洞スーツ体', kind: 'monster', spriteKey: 'space-alien-stalker' },
  { id: 'bio_drone', name: '生体監視ドローン', kind: 'monster', spriteKey: 'space-alien-eye' },
];

// ---- 宇宙船 6層・15区画 分岐DAG ----
export const SPACE_NODES = {
  // Layer 0
  bridge: { id: 'bridge', name: '艦橋エアロック', short: 'BRG', layer: 0, danger: 1, tag: '出発区画', next: ['crew_deck', 'med_bay'], exitType: null },
  // Layer 1
  crew_deck: { id: 'crew_deck', name: '居住区', short: 'CRW', layer: 1, danger: 1, tag: '生存者多', next: ['hydroponics', 'cryo_bay'], exitType: null },
  med_bay: { id: 'med_bay', name: '医療・検疫棟', short: 'MED', layer: 1, danger: 2, tag: '擬態・停電', next: ['cryo_bay', 'bio_ward'], exitType: null },
  // Layer 2
  hydroponics: { id: 'hydroponics', name: '水耕栽培区', short: 'HYD', layer: 2, danger: 1, tag: '安全ルート', next: ['cargo_bay', 'reactor'], exitType: null },
  cryo_bay: { id: 'cryo_bay', name: '冷凍睡眠室', short: 'CRY', layer: 2, danger: 2, tag: '無重力', next: ['cargo_bay', 'reactor'], exitType: null },
  bio_ward: { id: 'bio_ward', name: '隔離病棟', short: 'BIO', layer: 2, danger: 3, tag: '擬態・追跡', next: ['reactor', 'xeno_lab'], exitType: null },
  // Layer 3
  cargo_bay: { id: 'cargo_bay', name: '貨物連絡路', short: 'CRG', layer: 3, danger: 1, tag: '無重力', next: ['airlock_b', 'hangar_gate'], exitType: null },
  reactor: { id: 'reactor', name: '機関部リアクター', short: 'RCT', layer: 3, danger: 2, tag: '減圧・赤警報', next: ['hangar_gate', 'warp_corridor'], exitType: null },
  xeno_lab: { id: 'xeno_lab', name: '閉鎖研究ラボ', short: 'LAB', layer: 3, danger: 3, tag: '最難関・極秘', next: ['hangar_gate', 'warp_corridor'], exitType: null },
  // Layer 4
  airlock_b: { id: 'airlock_b', name: '救命艇連絡口', short: 'ALB', layer: 4, danger: 1, tag: '最短脱出', next: ['escape_pod', 'shuttle_hangar'], exitType: null },
  hangar_gate: { id: 'hangar_gate', name: '格納庫ゲート', short: 'HNG', layer: 4, danger: 2, tag: '減圧・混戦', next: ['escape_pod', 'shuttle_hangar'], exitType: null },
  warp_corridor: { id: 'warp_corridor', name: 'ワープ制御室', short: 'WRC', layer: 4, danger: 3, tag: '最高危険度', next: ['shuttle_hangar', 'warp_dock'], exitType: null },
  // Layer 5（最終脱出口）
  escape_pod: { id: 'escape_pod', name: '緊急脱出ポッド', short: 'POD', layer: 5, danger: 1, tag: '小型救命艇', next: [], exitType: 'pod' },
  shuttle_hangar: { id: 'shuttle_hangar', name: '補助シャトル格納庫', short: 'SHT', layer: 5, danger: 2, tag: '大型輸送艇', next: [], exitType: 'shuttle' },
  warp_dock: { id: 'warp_dock', name: '実験型ワープ艇ドック', short: 'WRP', layer: 5, danger: 3, tag: '最終防衛', next: [], exitType: 'warp' },
};

// 最難関フルルート（真エンド必須経路）
export const TRUE_END_REQUIRED_NODES = ['med_bay', 'bio_ward', 'xeno_lab', 'warp_corridor'];

// ---- 宇宙船 マルチエンディング全11種（超真エンド1＋基本10） ----
export const SPACE_ENDINGS = [
  {
    id: 'super_true',
    no: 0,
    title: '【超真】星海を越えて、帰還',
    tier: 'super',
    visual: 'super_dawn',
    hint: '他の全10種のエンディングを見た上で、激ムズで最難関ルート全員救助を達成する。',
    epilogue: 'すべての記憶と命を乗せて――長い航海は、ここに終わった。蒼い母星が俺たちを迎え入れる。',
  },
  {
    id: 'true_savior',
    no: 1,
    title: '【真】暁の完全帰還',
    tier: 'true',
    visual: 'dawn',
    hint: '最難関の全区画を通り、誰一人見送らずワープ艇で脱出する。',
    epilogue: '全区画を突破し、すべての乗員と共に実験型ワープ艇で跳躍した。蒼い母星の夜明けが窓を満たす。',
  },
  {
    id: 'warp_sacrifice',
    no: 2,
    title: '光速の代償',
    tier: 'good',
    visual: 'warp',
    hint: '実験型ワープ艇で、多くの乗員（70%以上）を救って脱出する。',
    epilogue: '青い光の奔流が船体を包む。失った仲間の名を胸に、俺たちは星間航路へ消えた。',
  },
  {
    id: 'warp_alone',
    no: 3,
    title: '凍てつく星間航路',
    tier: 'normal',
    visual: 'warp',
    hint: '実験型ワープ艇に辿り着く。',
    epilogue: '少数の乗員とワープ艇を起動した。静寂のブリッジに、閉じた隔壁の記憶だけが残る。',
  },
  {
    id: 'shuttle_ark',
    no: 4,
    title: '希望の箱舟',
    tier: 'good',
    visual: 'ark',
    hint: '補助シャトル格納庫で、全員を救って脱出する。',
    epilogue: '輸送艇の座席はすべて埋まった。歓声と涙が入り混じる中、青い大気が視界に広がる。',
  },
  {
    id: 'shuttle_survivors',
    no: 5,
    title: '生き残った乗員たち',
    tier: 'normal',
    visual: 'ark',
    hint: '補助シャトル格納庫で、半数以上の乗員を救う。',
    epilogue: '満身創痍の輸送艇は軌道へ出た。助けられなかった声は、もう通信には乗らない。',
  },
  {
    id: 'shuttle_ghost',
    no: 6,
    title: '空席だらけの格納庫',
    tier: 'dark',
    visual: 'drift',
    hint: '補助シャトル格納庫で、救助率が半分未満のまま脱出する。',
    epilogue: '広すぎるシャトルに数人だけが座る。誰も口を開かず、非常灯だけが頬を照らした。',
  },
  {
    id: 'pod_hero',
    no: 7,
    title: '満員の救命艇',
    tier: 'good',
    visual: 'ark',
    hint: '緊急脱出ポッドで、出会った全員を救って脱出する。',
    epilogue: '狭いポッドはぎゅうぎゅう詰めだった。肩を寄せ合いながら、母船が遠ざかるのを見守った。',
  },
  {
    id: 'pod_drift',
    no: 8,
    title: '静かな漂流',
    tier: 'normal',
    visual: 'drift',
    hint: '緊急脱出ポッドへ辿り着く。',
    epilogue: '救命信号を発信しながら暗い宙を漂う。いつ届くとも知れない救助を、ただ待ち続ける。',
  },
  {
    id: 'lone_wolf',
    no: 9,
    title: 'たった一人の生還者',
    tier: 'dark',
    visual: 'void',
    hint: '誰一人乗せずに脱出口へ到達する。',
    epilogue: 'すべての隔壁を封鎖し、生き残ったのは自分だけだった。宇宙は恐ろしいほど静かだった。',
  },
  {
    id: 'lab_truth',
    no: 10,
    title: '禁断の検体サンプル',
    tier: 'good',
    visual: 'lab',
    hint: '閉鎖研究ラボを通り、補助シャトルで60%以上救って脱出する。',
    epilogue: '研究ラボの記録をシャトルへ運び出した。真相が明るみに出る日、人類は選択を迫られる。',
  },
];

export const BASE_SPACE_ENDING_IDS = SPACE_ENDINGS.filter((e) => e.id !== 'super_true').map((e) => e.id);

const SPACE_ENDING_BY_ID = Object.fromEntries(SPACE_ENDINGS.map((e) => [e.id, e]));

export function evaluateSpaceEnding({
  exitType,
  route = [],
  rescued = 0,
  totalHumans = 0,
  missedHumans = 0,
  difficultyTier = 'normal',
  seenEndingIds = [],
}) {
  const ratio = totalHumans > 0 ? rescued / totalHumans : 0;
  const fullRescue = totalHumans > 0 && missedHumans === 0 && rescued === totalHumans;
  const routeSet = new Set(route);
  const seenSet = seenEndingIds instanceof Set ? seenEndingIds : new Set(seenEndingIds || []);
  const hasAllBase = BASE_SPACE_ENDING_IDS.every((id) => seenSet.has(id));

  if (rescued === 0) return SPACE_ENDING_BY_ID.lone_wolf;

  const tookHardestPath = TRUE_END_REQUIRED_NODES.every((id) => routeSet.has(id));
  if (exitType === 'warp' && tookHardestPath && fullRescue && difficultyTier === 'extreme' && hasAllBase) {
    return SPACE_ENDING_BY_ID.super_true;
  }
  if (exitType === 'warp' && tookHardestPath && fullRescue) {
    return SPACE_ENDING_BY_ID.true_savior;
  }
  if (exitType === 'warp' && ratio >= 0.7) {
    return SPACE_ENDING_BY_ID.warp_sacrifice;
  }
  if (exitType === 'warp') {
    return SPACE_ENDING_BY_ID.warp_alone;
  }
  if (routeSet.has('xeno_lab') && exitType === 'shuttle' && ratio >= 0.6) {
    return SPACE_ENDING_BY_ID.lab_truth;
  }
  if (exitType === 'shuttle' && fullRescue) {
    return SPACE_ENDING_BY_ID.shuttle_ark;
  }
  if (exitType === 'shuttle' && ratio >= 0.5) {
    return SPACE_ENDING_BY_ID.shuttle_survivors;
  }
  if (exitType === 'shuttle') {
    return SPACE_ENDING_BY_ID.shuttle_ghost;
  }
  if (exitType === 'pod' && fullRescue) {
    return SPACE_ENDING_BY_ID.pod_hero;
  }
  return SPACE_ENDING_BY_ID.pod_drift;
}

const MIMIC_LIST = ANOMALY_CATALOG.filter((a) => a.kind === 'mimic');
const MONSTER_LIST = ANOMALY_CATALOG.filter((a) => a.kind === 'monster');
const OBVIOUS_POOL = [
  ...MONSTER_LIST,
  ...MIMIC_LIST.filter((a) => ['neck_snap', 'tall_stretch', 'jaw_split', 'fake_guard', 'twin_head'].includes(a.id)),
];
const ANOMALY_BY_ID = Object.fromEntries(ANOMALY_CATALOG.map((a) => [a.id, a]));
const HUMAN_BY_ID = Object.fromEntries(HUMAN_TYPES.map((h) => [h.id, h]));

const SPACE_MIMIC_LIST = SPACE_ANOMALY_CATALOG.filter((a) => a.kind === 'mimic');
const SPACE_MONSTER_LIST = SPACE_ANOMALY_CATALOG.filter((a) => a.kind === 'monster');
const SPACE_OBVIOUS_POOL = [...SPACE_MONSTER_LIST, ...SPACE_MIMIC_LIST];
const SPACE_ANOMALY_BY_ID = Object.fromEntries(SPACE_ANOMALY_CATALOG.map((a) => [a.id, a]));
const SPACE_CREW_BY_ID = Object.fromEntries(SPACE_CREW_TYPES.map((h) => [h.id, h]));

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

const SPACE_CREW_LINES = [
  '隔壁を開けてくれ！',
  '脱出区画まで頼む！',
  '酸素が持たない…',
  '間に合ったか…！',
  '封鎖しないでくれ！',
  '生存者だ、乗せて！',
];

const SPACE_CHASED_LINES = [
  '通気口から来た！！',
  '乗ったらすぐ封鎖を！',
  '後ろだ、撃つな！',
  '追いつかれる、早く！！',
];

const SPACE_MIMIC_DISGUISE_LINES = [
  '開いててよかった',
  '脱出口はこっちですね？',
  '検疫はクリア済みです',
  '機関部から来ました',
  '閉めないで、同僚です',
  '間に合いましたか？',
];

const MONSTER_LINES = [
  '………',
];

function getThemeSets(isSpace) {
  return isSpace
    ? {
        humans: SPACE_CREW_TYPES,
        humanById: SPACE_CREW_BY_ID,
        mimics: SPACE_MIMIC_LIST,
        monsters: SPACE_MONSTER_LIST,
        obvious: SPACE_OBVIOUS_POOL,
        anomalyById: SPACE_ANOMALY_BY_ID,
        humanLines: SPACE_CREW_LINES,
        chasedLines: SPACE_CHASED_LINES,
        mimicLines: SPACE_MIMIC_DISGUISE_LINES,
      }
    : {
        humans: HUMAN_TYPES,
        humanById: HUMAN_BY_ID,
        mimics: MIMIC_LIST,
        monsters: MONSTER_LIST,
        obvious: OBVIOUS_POOL,
        anomalyById: ANOMALY_BY_ID,
        humanLines: HUMAN_LINES,
        chasedLines: CHASED_LINES,
        mimicLines: MIMIC_DISGUISE_LINES,
      };
}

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
    kind: opts.kind,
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
    state: 'waiting',
    stridePhase: 0,
    lastStepPhase: 0,
    jitterSeed: opts.jitterSeed ?? 0,
    entryStyle: opts.entryStyle ?? 'walk',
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
    floating: Boolean(opts.floating),
  };
}

function makeHumanEntity(id, rng, sets, opts = {}) {
  const h = opts.humanType || pick(rng, sets.humans);
  return makeEntity({
    id,
    kind: 'human',
    style: h.id,
    baseHumanStyle: h.id,
    spriteKey: h.spriteKey,
    lane: opts.lane,
    speed: opts.speed,
    spawnDelay: opts.spawnDelay,
    speech: opts.speech ?? pick(rng, sets.humanLines),
    jitterSeed: rng(),
    floating: opts.floating,
  });
}

function makeMimicEntity(id, rng, sets, opts = {}) {
  const a = opts.anomaly || pick(rng, sets.mimics);
  const h = sets.humanById[a.pairedHuman];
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
    speech: opts.speech ?? pick(rng, sets.mimicLines),
    revealSpeech: '',
    jitterSeed: rng(),
    floating: opts.floating,
  });
}

function makeMonsterEntity(id, rng, sets, opts = {}) {
  const a = opts.anomaly || pick(rng, sets.obvious);
  const isFloat =
    opts.floating !== undefined
      ? opts.floating
      : a.id === 'zero_g_jelly' || a.id === 'bio_drone';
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
    floating: isFloat,
  });
}

function pickHallwayTheme(pattern, floorNumber, progress, rng, isSpace, spaceHazard) {
  if (isSpace) {
    if (spaceHazard === 'hull_breach') return 'breach';
    if (pattern === 'chased_human') return 'red';
    if (progress > 0.68 && rng() < 0.36) return 'red';
    if (floorNumber <= 24) return 'breach';
    return 'normal';
  }
  if (pattern === 'chased_human') return 'red';
  if (progress > 0.7 && rng() < 0.34) return 'red';
  if (floorNumber <= 24) return 'ruin';
  return 'normal';
}

function populateScenarioEntities(pattern, baseId, diff, sm, sets, isSpace, zeroG, isExtreme, rng) {
  const minMimicWindow = diff.doorCloseTime + 0.50;
  const minChaserGap = diff.doorCloseTime + 0.38;
  const entities = [];
  let blackoutAtZ = -1;
  let autoCloseTime = 0;

  if (pattern === 'solo_human') {
    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, sets, {
        lane: randRange(rng, -0.35, 0.35),
        speed: randRange(rng, 0.52, 0.68) * sm,
        spawnDelay: randRange(rng, 0.05, 0.18),
        floating: zeroG,
      })
    );
  } else if (pattern === 'pair_humans') {
    const side = rng() < 0.5 ? -1 : 1;
    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, sets, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: randRange(rng, 0.58, 0.72) * sm,
        spawnDelay: 0.05,
        floating: zeroG,
      }),
      makeHumanEntity(`${baseId}_h1`, rng, sets, {
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: randRange(rng, 0.50, 0.64) * sm,
        spawnDelay: 0.55 + rng() * 0.30,
        speech: isSpace ? '私も乗せてくれ！' : '私も…！',
        floating: zeroG,
      })
    );
  } else if (pattern === 'obvious_monster') {
    let anom = undefined;
    if (isSpace && zeroG && rng() < 0.65) {
      anom = rng() < 0.55 ? sets.anomalyById.zero_g_jelly : sets.anomalyById.bio_drone;
    }
    entities.push(
      makeMonsterEntity(`${baseId}_m0`, rng, sets, {
        anomaly: anom,
        lane: randRange(rng, -0.35, 0.35),
        speed: randRange(rng, 0.34, 0.48) * sm,
        spawnDelay: randRange(rng, 0.05, 0.22),
        floating: zeroG ? true : undefined,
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
      makeMimicEntity(`${baseId}_x0`, rng, sets, {
        lane: randRange(rng, -0.35, 0.35),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: randRange(rng, 0.05, 0.18),
        revealZ,
        floating: zeroG,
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
    const stalker = isSpace ? sets.anomalyById.xeno_hunter : sets.anomalyById.stalker;

    entities.push(
      makeHumanEntity(`${baseId}_h0`, rng, sets, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
        speech: pick(rng, sets.chasedLines),
        floating: zeroG,
      }),
      makeMonsterEntity(`${baseId}_m1`, rng, sets, {
        anomaly: rng() < 0.72 ? stalker : pick(rng, sets.monsters),
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: chaserSpeed,
        spawnDelay: chaserSpawn,
        speech: '',
        floating: zeroG ? true : undefined,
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
      makeHumanEntity(`${baseId}_h0`, rng, sets, {
        lane: side * randRange(rng, 0.48, 0.72),
        speed: humanSpeed,
        spawnDelay: humanSpawn,
        floating: zeroG,
      }),
      makeMimicEntity(`${baseId}_x1`, rng, sets, {
        lane: -side * randRange(rng, 0.48, 0.75),
        speed: approachSpeed,
        postRevealSpeed,
        spawnDelay: mimicSpawn,
        revealZ,
        floating: zeroG,
      })
    );
  } else if (pattern === 'blackout_approach') {
    blackoutAtZ = randRange(rng, 0.66, 0.76);
    const roll = rng();
    const lane = randRange(rng, -0.35, 0.35);
    if (roll < 0.35) {
      entities.push(
        makeHumanEntity(`${baseId}_h0`, rng, sets, {
          lane,
          speed: randRange(rng, 0.48, 0.60) * sm,
          spawnDelay: 0.06,
          speech: isSpace ? '主電源が落ちた…！' : '電気が消えた…！',
          floating: zeroG,
        })
      );
    } else if (roll < 0.72) {
      const revealZ = randRange(rng, 0.62, 0.72);
      const approachSpeed = randRange(rng, 0.38, 0.46) * sm;
      const maxPostSpeed = revealZ / (minMimicWindow + 0.08);
      const postRevealSpeed = Math.min(randRange(rng, 0.44, 0.54) * sm, maxPostSpeed);
      entities.push(
        makeMimicEntity(`${baseId}_x0`, rng, sets, {
          lane,
          speed: approachSpeed,
          postRevealSpeed,
          spawnDelay: 0.06,
          revealZ,
          floating: zeroG,
        })
      );
    } else {
      const maxSpeed = 0.62 / (minMimicWindow + 0.08);
      entities.push(
        makeMonsterEntity(`${baseId}_m0`, rng, sets, {
          lane,
          speed: Math.min(randRange(rng, 0.36, 0.46) * sm, maxSpeed),
          spawnDelay: 0.06,
          speech: '',
          floating: zeroG ? true : undefined,
        })
      );
    }
  } else if (pattern === 'ceiling_crawl') {
    const anom = isSpace
      ? sets.anomalyById.hull_crawler
      : rng() < 0.75
      ? sets.anomalyById.crawler
      : sets.anomalyById.inverted;
    entities.push(
      makeMonsterEntity(`${baseId}_cc0`, rng, sets, {
        anomaly: anom,
        lane: randRange(rng, -0.22, 0.22),
        speed: randRange(rng, 0.36, 0.48) * sm,
        spawnDelay: randRange(rng, 0.06, 0.22),
        speech: '',
        entryStyle: 'ceiling_crawl',
        floating: false,
      })
    );
  } else if (pattern === 'side_peek') {
    const side = rng() < 0.5 ? -1 : 1;
    const pool = isSpace
      ? [sets.anomalyById.hollow_suit, sets.anomalyById.xeno_hunter, sets.anomalyById.bio_drone]
      : [sets.anomalyById.peeker, sets.anomalyById.long_hair, sets.anomalyById.faceless];
    const anom = isSpace ? pick(rng, pool) : rng() < 0.65 ? sets.anomalyById.peeker : pick(rng, pool);
    const pauseDur = Math.max(diff.doorCloseTime + 0.56, 0.92);
    const maxLunge = 0.56 / (diff.doorCloseTime + 0.45);
    entities.push(
      makeMonsterEntity(`${baseId}_sp0`, rng, sets, {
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
        floating: false,
      })
    );
  } else if (pattern === 'blink_teleport') {
    const pool = isSpace
      ? [sets.anomalyById.hollow_suit, sets.anomalyById.bio_drone, sets.anomalyById.zero_g_jelly]
      : [sets.anomalyById.long_hair, sets.anomalyById.doll, sets.anomalyById.shadow_tall];
    const interval = isExtreme ? randRange(rng, 0.42, 0.50) : randRange(rng, 0.52, 0.62);
    entities.push(
      makeMonsterEntity(`${baseId}_bt0`, rng, sets, {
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
    const pool = isSpace
      ? [sets.anomalyById.hollow_suit, sets.anomalyById.zero_g_jelly, sets.anomalyById.bio_drone, sets.anomalyById.visor_parasite]
      : [sets.anomalyById.doll, sets.anomalyById.shadow_tall, sets.anomalyById.nurse, sets.anomalyById.faceless];
    const pauseDur = Math.max(diff.doorCloseTime + 0.56, 0.96);
    entities.push(
      makeMonsterEntity(`${baseId}_ac0`, rng, sets, {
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
    const pool = isSpace
      ? [sets.anomalyById.xeno_hunter, sets.anomalyById.rogue_android, sets.anomalyById.spore_host]
      : [sets.anomalyById.stalker, sets.anomalyById.nurse, sets.anomalyById.neck_snap];
    const burstZ = randRange(rng, 0.64, 0.72);
    const burstSpeed = Math.min(0.76 * sm, burstZ / (minMimicWindow + 0.04));
    entities.push(
      makeMonsterEntity(`${baseId}_sb0`, rng, sets, {
        anomaly: pick(rng, pool),
        lane: randRange(rng, -0.28, 0.28),
        speed: randRange(rng, 0.28, 0.34) * sm,
        burstZ,
        burstSpeed,
        spawnDelay: 0.08,
        speech: '',
        entryStyle: 'sprint_burst',
        floating: zeroG ? true : undefined,
      })
    );
  } else if (pattern === 'fake_empty') {
    const delay = randRange(rng, 0.85, 1.15);
    if (rng() < 0.45) {
      entities.push(
        makeHumanEntity(`${baseId}_fe_h0`, rng, sets, {
          lane: randRange(rng, -0.28, 0.28),
          speed: randRange(rng, 0.58, 0.72) * sm,
          spawnDelay: delay,
          speech: isSpace ? '待ってくれ、生存者だ！' : '待って、乗せて！',
          floating: zeroG,
        })
      );
    } else {
      const pool = isSpace
        ? [sets.anomalyById.hull_crawler, sets.anomalyById.xeno_hunter, sets.anomalyById.bio_drone]
        : [sets.anomalyById.crawler, sets.anomalyById.peeker, sets.anomalyById.nurse];
      entities.push(
        makeMonsterEntity(`${baseId}_fe_m0`, rng, sets, {
          anomaly: pick(rng, pool),
          lane: randRange(rng, -0.28, 0.28),
          speed: randRange(rng, 0.38, 0.50) * sm,
          spawnDelay: delay,
          speech: '',
          floating: zeroG ? true : undefined,
        })
      );
    }
  } else if (pattern === 'empty_floor') {
    autoCloseTime = 1.15;
  }

  return { entities, blackoutAtZ, autoCloseTime };
}

export function buildFloorScenario(stopIndex, totalStops, floorNumber, diff = DIFFICULTIES.normal, rng = Math.random) {
  const isSpace = diff.themeMode === 'spaceship';
  const isExtreme = diff.tier === 'extreme';
  const isHardPlus = diff.tier === 'hard' || isExtreme;
  const sets = getThemeSets(isSpace);
  const progress = totalStops > 1 ? stopIndex / (totalStops - 1) : 1;
  const sm = diff.speedMul;

  let scenarioPool;
  if (stopIndex === 0) {
    scenarioPool = ['solo_human'];
  } else if (stopIndex === 1) {
    scenarioPool = ['obvious_monster'];
  } else if (isExtreme) {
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
  } else if (progress < 0.25) {
    scenarioPool = isHardPlus
      ? [
          'solo_human',
          'obvious_monster',
          'mimic_early',
          'chased_human',
          'ceiling_crawl',
          'side_peek',
          'blink_teleport',
          'already_close',
        ]
      : [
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
  const emptyChance = isExtreme ? 0.05 : isHardPlus ? 0.08 : 0.12;
  if (diff.stepMode === 'every' && stopIndex >= 2 && rng() < emptyChance) {
    pattern = 'empty_floor';
  }

  let spaceHazard = 'none';
  if (isSpace && stopIndex >= 2 && pattern !== 'empty_floor') {
    const zeroGChance = isExtreme ? 0.32 : isHardPlus ? 0.28 : 0.25;
    const breachChance = isExtreme ? 0.30 : isHardPlus ? 0.24 : 0.20;
    const hzRoll = rng();
    if (hzRoll < zeroGChance) {
      spaceHazard = 'zero_g';
    } else if (stopIndex >= 3 && hzRoll < zeroGChance + breachChance) {
      spaceHazard = 'hull_breach';
    }
  }
  const zeroG = spaceHazard === 'zero_g';

  const hallwayTheme = pickHallwayTheme(pattern, floorNumber, progress, rng, isSpace, spaceHazard);
  const flicker = isExtreme
    ? Math.max(0.22, Math.min(0.94, 0.28 + progress * 0.62 + randRange(rng, -0.04, 0.16)))
    : progress < 0.18
    ? 0
    : Math.min(0.88, progress * 0.72 + randRange(rng, -0.06, 0.16));

  const baseId = `f${floorNumber}_s${stopIndex}`;
  const { entities, blackoutAtZ, autoCloseTime } = populateScenarioEntities(
    pattern, baseId, diff, sm, sets, isSpace, zeroG, isExtreme, rng
  );

  return {
    stopIndex,
    floorNumber,
    pattern,
    hallwayTheme,
    spaceHazard,
    flicker: Math.max(0, Math.min(isExtreme ? 0.94 : 0.88, flicker)),
    blackoutAtZ,
    blackoutTriggered: false,
    autoCloseTime,
    entities,
  };
}

// 宇宙船アドベンチャー：1ノード＝1エアロック戦のシナリオ生成
export function buildSpaceNodeScenario(node, diff = DIFFICULTIES.spaceship, rng = Math.random) {
  const sets = getThemeSets(true);
  const isExtreme = diff.tier === 'extreme';
  const dangerMul = node.danger === 3 ? 1.09 : node.danger === 2 ? 1.04 : 1.0;
  const sm = diff.speedMul * dangerMul;

  let pool;
  if (node.id === 'bridge') {
    pool = ['solo_human'];
  } else if (node.layer === 1 || node.layer === 3 || node.layer === 5) {
    // 生存者保証レイヤー（1ランで必ず4〜7人の生存者が登場する）
    if (node.danger === 1) {
      pool = ['solo_human', 'pair_humans'];
    } else if (node.danger === 2) {
      pool = ['chased_human', 'human_then_mimic', 'solo_human'];
    } else {
      pool = ['chased_human', 'human_then_mimic', 'chased_human'];
    }
  } else {
    // Layer 2 / Layer 4：区画特性の異星体・擬態・ハザード戦
    if (node.id === 'hydroponics') {
      pool = ['solo_human', 'mimic_early', 'obvious_monster', 'side_peek'];
    } else if (node.id === 'cryo_bay') {
      pool = ['blink_teleport', 'already_close', 'obvious_monster', 'mimic_early'];
    } else if (node.id === 'bio_ward') {
      pool = ['mimic_late', 'human_then_mimic', 'blackout_approach', 'ceiling_crawl', 'sprint_burst'];
    } else if (node.id === 'airlock_b') {
      pool = ['obvious_monster', 'solo_human', 'side_peek', 'mimic_early'];
    } else if (node.id === 'hangar_gate') {
      pool = ['chased_human', 'sprint_burst', 'blackout_approach', 'already_close', 'mimic_late'];
    } else {
      pool = ['human_then_mimic', 'chased_human', 'sprint_burst', 'blink_teleport', 'blackout_approach', 'ceiling_crawl'];
    }
  }

  const pattern = pick(rng, pool);
  let spaceHazard = 'none';
  if (node.id === 'cryo_bay' || node.id === 'cargo_bay') {
    spaceHazard = rng() < 0.72 ? 'zero_g' : 'none';
  } else if (node.id === 'reactor' || node.id === 'hangar_gate' || node.id === 'warp_corridor') {
    spaceHazard = rng() < (isExtreme ? 0.72 : 0.52) ? 'hull_breach' : 'none';
  } else if (node.id === 'xeno_lab' || node.id === 'bio_ward' || node.id === 'warp_dock') {
    const r = rng();
    spaceHazard = r < 0.34 ? 'hull_breach' : r < 0.58 ? 'zero_g' : 'none';
  } else if (node.layer >= 2 && rng() < 0.22) {
    spaceHazard = rng() < 0.55 ? 'zero_g' : 'hull_breach';
  }
  const zeroG = spaceHazard === 'zero_g';

  let hallwayTheme = 'normal';
  if (spaceHazard === 'hull_breach' || node.id === 'xeno_lab') {
    hallwayTheme = 'breach';
  } else if (pattern === 'chased_human' || node.id === 'reactor' || node.id === 'bio_ward' || node.id === 'warp_corridor' || node.id === 'warp_dock') {
    hallwayTheme = 'red';
  }

  const baseFlicker = node.danger === 3 ? 0.58 : node.danger === 2 ? 0.34 : 0.14;
  const flicker = Math.max(0, Math.min(isExtreme ? 0.94 : 0.88, baseFlicker + (isExtreme ? 0.18 : 0)));

  const baseId = `sp_${node.id}_l${node.layer}`;
  const { entities, blackoutAtZ, autoCloseTime } = populateScenarioEntities(
    pattern, baseId, diff, sm, sets, true, zeroG, isExtreme, rng
  );

  return {
    stopIndex: node.layer,
    floorNumber: SPACE_LAYERS - node.layer,
    nodeId: node.id,
    nodeShort: node.short,
    nodeName: node.name,
    pattern,
    hallwayTheme,
    spaceHazard,
    flicker,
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
    this.themeMode = this.diff.themeMode || 'building';
    this.isAdventure = this.themeMode === 'spaceship';
    this.seenSpaceEndings = new Set();
    this.rng = rng;
    this.resetToTitle();
  }

  setSeenSpaceEndings(ids) {
    this.seenSpaceEndings = new Set(Array.isArray(ids) ? ids : Array.from(ids || []));
  }

  setDifficulty(difficulty) {
    this.difficultyId = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficultyId];
    this.themeMode = this.diff.themeMode || 'building';
    this.isAdventure = this.themeMode === 'spaceship';
  }

  resetToTitle(difficulty = this.difficultyId) {
    this.setDifficulty(difficulty);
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
    this.route = this.isAdventure ? ['bridge'] : [];
    this.currentNode = this.isAdventure ? SPACE_NODES.bridge : null;
    this.branchChoices = [];
    this.ending = null;
    this.events = [];
  }

  start(difficulty = this.difficultyId, rng = this.rng) {
    this.setDifficulty(difficulty);
    this.rng = rng;

    this.floors = [];
    this.totalHumans = 0;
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
    this.branchChoices = [];
    this.ending = null;
    this.events = [];

    if (this.isAdventure) {
      this.route = ['bridge'];
      this.currentNode = SPACE_NODES.bridge;
      const firstScenario = buildSpaceNodeScenario(this.currentNode, this.diff, this.rng);
      this.floors = [firstScenario];
      for (const e of firstScenario.entities) {
        if (e.kind === 'human') this.totalHumans++;
      }
      this.floor = SPACE_LAYERS;
      this.displayFloor = SPACE_LAYERS;
    } else {
      this.route = [];
      this.currentNode = null;
      const schedule = buildFloorSchedule(this.diff.stops, this.rng, this.diff.stepMode);
      this.floors = schedule.map((fNum, idx) =>
        buildFloorScenario(idx, schedule.length, fNum, this.diff, this.rng)
      );
      for (const fl of this.floors) {
        for (const e of fl.entities) {
          if (e.kind === 'human') this.totalHumans++;
        }
      }
      this.floor = START_FLOOR;
      this.displayFloor = START_FLOOR;
    }

    this._enterMoving();
  }

  chooseBranch(nodeId) {
    if (!this.isAdventure || this.phase !== 'branch') return false;
    if (!this.currentNode || !this.currentNode.next.includes(nodeId)) return false;
    const nextNode = SPACE_NODES[nodeId];
    if (!nextNode) return false;

    this.route.push(nodeId);
    this.currentNode = nextNode;
    this.branchChoices = [];
    const scenario = buildSpaceNodeScenario(nextNode, this.diff, this.rng);
    this.floors.push(scenario);
    for (const e of scenario.entities) {
      if (e.kind === 'human') this.totalHumans++;
    }
    this.stopIndex = this.floors.length - 1;
    this.events.push({ type: 'branchChosen', node: nextNode });
    this._enterMoving();
    return true;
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
    const isSpace = this.themeMode === 'spaceship';
    const isBreach = this.currentFloor.spaceHazard === 'hull_breach';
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
        const gustMul = isBreach ? 1 + Math.sin(this.phaseTime * 7.5 + e.jitterSeed * 9) * 0.08 : 1;
        e.z -= activeSpeed * gustMul * dt;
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
        if (!e.floating) {
          this.events.push({
            type: 'step',
            z: Math.max(0, e.z),
            isMonster: e.kind === 'monster' || (e.kind === 'mimic' && e.revealed),
            scuttle: e.entryStyle === 'ceiling_crawl',
            zeroG: false,
          });
        }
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
            const label = e.anomalyName ? `【${e.anomalyName}】` : e.kind === 'mimic' ? '擬態' : isSpace ? '異星体' : '化け物';
            this.gameOverReason = isSpace
              ? `${label}をリフトに乗せてしまった`
              : `${label}をエレベーターに乗せてしまった`;
            this.events.push({ type: 'gameover', kind: e.kind, anomalyId: e.anomalyId });
            return;
          }
        } else {
          e.state = 'blocked';
          if (e.kind === 'human') {
            this.missedHumans++;
            this.doorImpact = { kind: 'human', timer: 0.65 };
            this.events.push({ type: 'doorBangHuman' });
            this._setNotice(isSpace ? '隔離してしまった…' : '締め出してしまった…', 'warn', 1.0);
          } else {
            this.narrowEscapes++;
            this.doorImpact = { kind: 'monster', timer: 0.9 };
            this.events.push({ type: 'doorBangMonster' });
            this._setNotice(isSpace ? '封鎖成功！' : '危機一髪！', 'escape', 1.15);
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

    if (this.phase === 'title' || this.phase === 'gameover' || this.phase === 'clear' || this.phase === 'branch') {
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
        if (!this.isAdventure && this.stopIndex >= this.floors.length) {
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
          if (this.currentFloor.spaceHazard === 'zero_g') {
            this.events.push({ type: 'zeroG' });
          } else if (this.currentFloor.spaceHazard === 'hull_breach') {
            this.events.push({ type: 'hullBreach' });
          }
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
        if (this.isAdventure) {
          // ドアを閉めた直後に行き先を選択（最終脱出口を閉じたら即クリア）
          if (this.currentNode && this.currentNode.next.length > 0) {
            this.phase = 'branch';
            this.phaseTime = 0;
            this.branchChoices = this.currentNode.next.map((id) => SPACE_NODES[id]);
            this.events.push({ type: 'branchReady', choices: this.branchChoices });
          } else {
            this.phase = 'clear';
            this.phaseTime = 0;
            this.ending = this.evaluateSpaceEnding();
            this.events.push({ type: 'clear', rank: this.getRank().rank, ending: this.ending });
          }
        } else {
          this.stopIndex++;
          this._enterMoving();
        }
      }
    }
  }

  evaluateSpaceEnding() {
    const exitType = this.currentNode?.exitType || 'pod';
    return evaluateSpaceEnding({
      exitType,
      route: this.route,
      rescued: this.rescued,
      totalHumans: this.totalHumans,
      missedHumans: this.missedHumans,
      difficultyTier: this.diff?.tier || 'normal',
      seenEndingIds: this.seenSpaceEndings,
    });
  }

  getRank() {
    const ratio = this.totalHumans > 0 ? this.rescued / this.totalHumans : 1;
    if (this.themeMode === 'spaceship') {
      const end = this.ending || this.evaluateSpaceEnding();
      if (end.id === 'super_true') return { rank: 'S+', epilogue: end.epilogue };
      if (end.id === 'true_savior') return { rank: 'S', epilogue: end.epilogue };
      if (end.tier === 'good') return { rank: 'A', epilogue: end.epilogue };
      if (end.tier === 'normal') return { rank: 'B', epilogue: end.epilogue };
      return { rank: 'C', epilogue: end.epilogue };
    }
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
