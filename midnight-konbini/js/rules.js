/**
 * 深夜コンビニ・四番街店 — ルール・商品・顧客・設備投資データ
 * 毎プレイでルール順と組み合わせが変化し、将来の「友好怪異」拡張に備え faction を保持する。
 */

export const SHIFT_HOURS = 5; // 00:00〜04:00（05:00で朝・クリア）
export const CUSTOMERS_PER_HOUR = 2; // 1時間2人＝1夜10人
export const TOTAL_CUSTOMERS = SHIFT_HOURS * CUSTOMERS_PER_HOUR;

export const RULES = [
  {
    id: 'no_shadow',
    title: '影のない客',
    short: '背後に影が落ちない客には売るな',
    hint: '足元と背後の影を確認',
    checkMode: 'counter',
  },
  {
    id: 'cctv_invisible',
    title: 'カメラに映らない客',
    short: '防犯カメラに姿が映らない客には売るな',
    hint: '「カメラ」で姿を確認',
    checkMode: 'cctv',
  },
  {
    id: 'cctv_distorted',
    title: 'カメラで姿が変わる客',
    short: '防犯カメラに異形が映る客には売るな',
    hint: '「カメラ」で正体を確認',
    checkMode: 'cctv',
  },
  {
    id: 'unnatural_smile',
    title: '不自然に笑う客',
    short: '口が裂けたように笑う客には売るな',
    hint: '顔とセリフをよく確認',
    checkMode: 'counter',
  },
  {
    id: 'wrong_item',
    title: '店にない品を出す客',
    short: '当店の取扱商品にない品・奇妙な品を出す客には売るな',
    hint: '「商品・履歴」の取扱品と照合',
    checkMode: 'counter',
  },
  {
    id: 'calls_your_name',
    title: '名前を呼ぶ客',
    short: '名札がないのに名前や個人事を言う客には売るな',
    hint: '吹き出しのセリフを確認',
    checkMode: 'counter',
  },
  {
    id: 'repeat_customer',
    title: '今夜すでに来た客',
    short: 'すでに会計した客が再び来たら売るな',
    hint: '「規則」の来店履歴と照合',
    checkMode: 'history',
  },
];

export const RULES_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

export const CHARACTERS = [
  { id: 'salaryman', portrait: 'cust-salaryman', label: '会社員の男性' },
  { id: 'student', portrait: 'cust-student', label: '女子大生' },
  { id: 'ojisan', portrait: 'cust-ojisan', label: '散歩の男性' },
  { id: 'ol', portrait: 'cust-ol', label: 'コートの女性' },
  { id: 'hoodie', portrait: 'cust-hoodie', label: 'パーカーの青年' },
  { id: 'guard', portrait: 'cust-guard', label: '夜勤の警備員' },
  { id: 'worker', portrait: 'cust-worker', label: '配達員' },
  { id: 'backpack', portrait: 'cust-backpack', label: 'リュックの学生' },
];

export const CHARACTERS_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

export const NORMAL_ITEMS = [
  { id: 'onigiri', icon: '🍙', name: 'ツナマヨおにぎり', price: 160 },
  { id: 'coffee', icon: '☕', name: 'ブラック缶コーヒー', price: 140 },
  { id: 'tea', icon: '🍵', name: '緑茶 600ml', price: 170 },
  { id: 'bento', icon: '🍱', name: 'のり弁当', price: 540 },
  { id: 'bread', icon: '🥖', name: 'メロンパン', price: 150 },
  { id: 'cupnoodle', icon: '🍜', name: 'カップ麺（醤油）', price: 240 },
  { id: 'ice', icon: '🍦', name: 'バニラアイス', price: 190 },
  { id: 'milk', icon: '🥛', name: '低脂肪牛乳', price: 260 },
  // 深夜の品揃え強化（premium_stock >= 1）で解禁される高単価商品
  { id: 'steak_bento', icon: '🥩', name: '牛カルビ弁当（特盛）', price: 780, premium: true },
  { id: 'craft_coffee', icon: '🥤', name: '淹れたてカフェラテ L', price: 420, premium: true },
  { id: 'wine_pack', icon: '🍷', name: '輸入ハーフワイン', price: 960, premium: true },
  { id: 'hot_chicken', icon: '🍗', name: '揚げたてフライドチキン', price: 480, premium: true },
];

export const ANOMALY_ITEMS = [
  { id: 'wet_hair', icon: '🪮', name: '濡れた黒髪の束', price: 0 },
  { id: 'expired_bento', icon: '🍱', name: '消費期限 4/32 の弁当', price: 444 },
  { id: 'cracked_tag', icon: '🪪', name: '割れた店員の名札', price: 0 },
  { id: 'moving_can', icon: '🥫', name: '中身が動く缶詰', price: 333 },
  { id: 'portrait_photo', icon: '🖼️', name: '誰かの遺影', price: 0 },
];

export const NORMAL_LINES = [
  '「これお願いします」',
  '「袋は大丈夫です」',
  '「深夜までお疲れさまです」',
  '「お会計いいですか」',
  '「これだけください」',
  '「レシートいらないです」',
  '「冷えてて助かります」',
  '「外、かなり冷えてきましたね」',
];

export const NAME_CALL_LINES = [
  '「サトウさん、今夜も一人なんだね」',
  '「裏口、さっき少し開いてたよ、サトウくん」',
  '「名札外してるの知ってるよ、サトウさん」',
  '「サトウさん、明日のシフト代わってあげようか？」',
];

export const SMILE_LINES = [
  '「……いい夜ですねぇ」',
  '「ずっと、見てましたよ」',
  '「にっこり。これでいいですか？」',
  '「お釣りは、いりませんよ……」',
];

export const REPEAT_LINES = [
  '「あ、さっきの買い忘れです」',
  '「もう一つだけ、同じのください」',
  '「すみません、また来ちゃいました」',
];

export const UPGRADES = [
  {
    id: 'extra_light',
    icon: '💡',
    name: '予備の蛍光灯',
    desc: '店内灯の最大数 +1',
    maxLevel: 2,
    costs: [1800, 3200],
  },
  {
    id: 'hd_cctv',
    icon: '📹',
    name: '高感度カメラ',
    desc: '映像が鮮明になり異常時にノイズ通知',
    maxLevel: 1,
    costs: [1500],
  },
  {
    id: 'backdoor_sensor',
    icon: '🔔',
    name: '裏口センサー',
    desc: '裏口の猶予延長＆閉扉スピードUP',
    maxLevel: 2,
    costs: [1600, 2800],
  },
  {
    id: 'premium_stock',
    icon: '🍱',
    name: '深夜の品揃え強化',
    desc: '高単価商品解禁＆売上UP',
    maxLevel: 2,
    costs: [2000, 3600],
  },
  {
    id: 'salt_ward',
    icon: '🧿',
    name: '鎮めの盛り塩',
    desc: '客の判断猶予 +25%/Lv',
    maxLevel: 2,
    costs: [1800, 3200],
  },
];

export const UPGRADES_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export function getUpgradeCost(id, currentLevel = 0) {
  const u = UPGRADES_BY_ID[id];
  if (!u || currentLevel >= u.maxLevel) return null;
  return u.costs[currentLevel];
}

export function getStoreLineup(upgrades = {}) {
  const stockLv = (upgrades && upgrades.premium_stock) || 0;
  const revenueMult = stockLv === 0 ? 1 : stockLv === 1 ? 1.35 : 1.7;
  return NORMAL_ITEMS
    .filter((it) => !it.premium || stockLv >= 1)
    .map((base) => ({
      ...base,
      price: Math.round((base.price * revenueMult) / 10) * 10,
    }));
}

function shuffle(arr, rng) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

/**
 * 1夜分のルール順（5つ）と顧客10人（各時間 人間1 + 敵対怪異1）を決定論的に生成する。
 * 制約:
 * - repeat_customer は 00:00（index 0）には絶対に入れない。
 * - repeat_customer が選ばれたら unnatural_smile も含め、5人間＋最大3別顔怪異 <= 8 ポートレートとし、
 *   意図しないポートレート重複を完全にゼロにする。
 */
export function buildShift(day = 1, upgrades = {}, rng = Math.random) {
  const allIds = RULES.map((r) => r.id);
  const shuffledAll = shuffle(allIds, rng);
  let chosen = shuffledAll.slice(0, SHIFT_HOURS);

  // repeat_customer がある場合は unnatural_smile も必ず含めて顔重複ゼロを保証
  if (chosen.includes('repeat_customer') && !chosen.includes('unnatural_smile')) {
    const replaceIdx = chosen.findIndex((id) => id !== 'repeat_customer');
    if (replaceIdx >= 0) chosen[replaceIdx] = 'unnatural_smile';
  }

  // repeat_customer が先頭（00:00）なら後ろ（1..4）と入れ替える
  if (chosen[0] === 'repeat_customer') {
    const swapIdx = 1 + Math.floor(rng() * (SHIFT_HOURS - 1));
    [chosen[0], chosen[swapIdx]] = [chosen[swapIdx], chosen[0]];
  }

  const ruleSequence = chosen.map((id) => RULES_BY_ID[id]);

  // ポートレート重複ゼロの割り当てプール
  const charPool = shuffle(CHARACTERS, rng);
  let charCursor = 0;
  const takeChar = () => {
    const ch = charPool[charCursor % charPool.length];
    charCursor++;
    return ch;
  };

  const itemPool = getStoreLineup(upgrades);

  const pickNormalItem = () => ({ ...pick(itemPool, rng) });

  const schedule = [];
  for (let h = 0; h < SHIFT_HOURS; h++) {
    const newRule = ruleSequence[h];
    const hourChars = [takeChar()];
    const humanChar = hourChars[0];

    const human = {
      uid: `d${day}_h${h}_hum`,
      hour: h,
      faction: 'human',
      characterId: humanChar.id,
      portrait: humanChar.portrait,
      label: humanChar.label,
      hasShadow: true,
      cctvMode: 'normal',
      item: pickNormalItem(),
      line: pick(NORMAL_LINES, rng),
      violatedRule: null,
      isRepeatDynamic: false,
    };

    const anom = createAnomalyForRule(newRule.id, day, h, takeChar, pickNormalItem, rng);

    // 00:00 の最初の1人は人間を先頭にしてルール理解と安心感→緊張の落差を演出
    const pair = h === 0 ? [human, anom] : shuffle([human, anom], rng);
    schedule.push(...pair);
  }

  // 各時間帯（1..4時）に裏口イベント発生スロットを決定（00:00最初の客では出さない）
  const backdoorCandidates = [];
  for (let idx = 2; idx < schedule.length; idx++) {
    backdoorCandidates.push(idx);
  }
  const backdoorTargetCount = Math.min(3, 1 + Math.floor(day / 2) + (rng() < 0.65 ? 1 : 0));
  const backdoorSlots = new Set(shuffle(backdoorCandidates, rng).slice(0, backdoorTargetCount));

  return {
    day,
    ruleSequence,
    schedule,
    backdoorSlots,
  };
}

function createAnomalyForRule(ruleId, day, h, takeChar, pickNormalItem, rng) {
  const base = {
    uid: `d${day}_h${h}_ano_${ruleId}`,
    hour: h,
    faction: 'hostile_anomaly',
    hasShadow: true,
    cctvMode: 'normal',
    item: pickNormalItem(),
    line: pick(NORMAL_LINES, rng),
    violatedRule: ruleId,
    isRepeatDynamic: false,
  };

  if (ruleId === 'unnatural_smile') {
    return {
      ...base,
      characterId: 'anom_smile',
      portrait: 'anom-smile',
      label: '不自然に笑う客',
      line: pick(SMILE_LINES, rng),
    };
  }

  if (ruleId === 'repeat_customer') {
    // 到着時に servedHistory から動的に差し替える（履歴が空のときの保険ポートレートも持つ）
    return {
      ...base,
      characterId: 'repeat_pending',
      portrait: 'cust-salaryman',
      label: '再来の客',
      line: pick(REPEAT_LINES, rng),
      isRepeatDynamic: true,
    };
  }

  const ch = takeChar();
  base.characterId = ch.id;
  base.portrait = ch.portrait;
  base.label = ch.label;

  if (ruleId === 'no_shadow') {
    base.hasShadow = false;
  } else if (ruleId === 'cctv_invisible') {
    base.cctvMode = 'invisible';
  } else if (ruleId === 'cctv_distorted') {
    base.cctvMode = 'distorted';
  } else if (ruleId === 'wrong_item') {
    base.item = { ...pick(ANOMALY_ITEMS, rng) };
  } else if (ruleId === 'calls_your_name') {
    base.line = pick(NAME_CALL_LINES, rng);
  }

  return base;
}
