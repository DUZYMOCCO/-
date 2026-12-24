/**
 * 真夜中の校舎 — 部屋グラフ・ランダム配置スロット・探索ホットスポット定義（DOM非依存）
 * 8部屋・全双方向接続。毎プレイごとにカギ3つ／強化電球／古い名札を5部屋へランダム配置する。
 */

export const ROOMS = {
  entrance: {
    id: 'entrance',
    name: '昇降口',
    bgKey: 'bg-entrance',
    tint: null,
    grid: { x: 0, y: 2 },
    exits: [
      { to: 'hall_west', label: '西廊下へ', dir: '↑' },
    ],
    hideSpot: null,
    hotspots: [
      {
        id: 'exit_shutter',
        x: 0.50,
        y: 0.42,
        r: 0.15,
        label: '非常シャッター',
        kind: 'exit',
        text: '錆びた鎖と3つの南京錠で閉ざされている。',
      },
      {
        id: 'shoe_locker',
        x: 0.14,
        y: 0.52,
        r: 0.11,
        label: '古い下駄箱',
        kind: 'scare',
        scareKind: 'knock',
        text: '中から小さく、コン…と爪で叩く音がした。',
      },
    ],
  },

  hall_west: {
    id: 'hall_west',
    name: '西廊下',
    bgKey: 'bg-hallway',
    tint: null,
    grid: { x: 0, y: 1 },
    exits: [
      { to: 'hall_east', label: '東廊下へ', dir: '↑' },
      { to: 'classroom', label: '2年3組', dir: '←' },
      { to: 'infirmary', label: '保健室', dir: '→' },
      { to: 'entrance', label: '昇降口へ', dir: '↓' },
    ],
    hideSpot: { label: '掃除ロッカーに隠れる', short: 'ロッカー' },
    hotspots: [
      {
        id: 'west_window',
        x: 0.80,
        y: 0.40,
        r: 0.10,
        label: '暗い窓',
        kind: 'scare',
        scareKind: 'whisper',
        text: 'ガラスに映る自分の後ろに、もう一つ影があった気がした。',
      },
      {
        id: 'west_locker_note',
        x: 0.26,
        y: 0.56,
        r: 0.09,
        label: '床のメモ',
        kind: 'clue',
        text: '「見回りは隠れて消灯。闇の影は光を当てろ。教室の影は消灯して動くな。」',
      },
    ],
  },

  classroom: {
    id: 'classroom',
    name: '2年3組',
    bgKey: 'bg-classroom',
    tint: null,
    grid: { x: -1, y: 1 },
    exits: [
      { to: 'hall_west', label: '西廊下へ', dir: '→' },
    ],
    hideSpot: { label: '教卓の下に隠れる', short: '教卓の下' },
    hotspots: [
      {
        id: 'chalkboard',
        x: 0.52,
        y: 0.34,
        r: 0.12,
        label: '黒板の跡',
        kind: 'scare',
        scareKind: 'whisper',
        text: '消されたチョークの下に「カエシテ」の跡が浮いている。',
      },
    ],
  },

  infirmary: {
    id: 'infirmary',
    name: '保健室',
    bgKey: 'bg-infirmary',
    tint: null,
    grid: { x: 1, y: 1 },
    exits: [
      { to: 'hall_west', label: '西廊下へ', dir: '←' },
    ],
    hideSpot: { label: 'カーテンの奥に隠れる', short: 'カーテン奥' },
    hotspots: [
      {
        id: 'infirmary_bed',
        x: 0.24,
        y: 0.66,
        r: 0.11,
        label: '古いベッド',
        kind: 'scare',
        scareKind: 'breath',
        text: 'シーツにまだ、小さな寝跡のくぼみが残っていた。',
      },
    ],
  },

  hall_east: {
    id: 'hall_east',
    name: '東廊下',
    bgKey: 'bg-hallway-east',
    tint: 'rgba(10, 18, 28, 0.25)',
    grid: { x: 0, y: 0 },
    exits: [
      { to: 'stairwell', label: '暗い階段', dir: '↑' },
      { to: 'staffroom', label: '職員室', dir: '←' },
      { to: 'music', label: '音楽室', dir: '→' },
      { to: 'hall_west', label: '西廊下へ', dir: '↓' },
    ],
    hideSpot: { label: '物置ロッカーに隠れる', short: 'ロッカー' },
    hotspots: [
      {
        id: 'east_floor_scratch',
        x: 0.50,
        y: 0.72,
        r: 0.11,
        label: '床の引きずり跡',
        kind: 'scare',
        scareKind: 'breath',
        text: '新しい引きずり跡が、暗い階段の奥へ続いている。',
      },
    ],
  },

  staffroom: {
    id: 'staffroom',
    name: '職員室',
    bgKey: 'bg-staffroom',
    tint: null,
    grid: { x: -1, y: 0 },
    exits: [
      { to: 'hall_east', label: '東廊下へ', dir: '→' },
    ],
    hideSpot: { label: 'スチール机の下に隠れる', short: '机の下' },
    hotspots: [
      {
        id: 'rotary_phone',
        x: 0.42,
        y: 0.68,
        r: 0.11,
        label: '古い黒電話',
        kind: 'scare',
        scareKind: 'phone',
        text: '受話器から、誰かの荒い呼吸音だけが聞こえた。',
      },
    ],
  },

  music: {
    id: 'music',
    name: '音楽室',
    bgKey: 'bg-music',
    tint: null,
    grid: { x: 1, y: 0 },
    exits: [
      { to: 'hall_east', label: '東廊下へ', dir: '←' },
    ],
    hideSpot: { label: 'ピアノの影に隠れる', short: 'ピアノの影' },
    hotspots: [
      {
        id: 'portraits',
        x: 0.48,
        y: 0.25,
        r: 0.12,
        label: '作曲家の肖像画',
        kind: 'scare',
        scareKind: 'piano',
        text: '並んだ額縁の中で、一番右の目線だけがこちらを向いていた。',
      },
    ],
  },

  stairwell: {
    id: 'stairwell',
    name: '暗い階段',
    bgKey: 'bg-hallway-east',
    tint: 'rgba(18, 6, 8, 0.34)',
    grid: { x: 0, y: -1 },
    exits: [
      { to: 'hall_east', label: '東廊下へ', dir: '↓' },
    ],
    hideSpot: { label: '階段の踊り場陰に隠れる', short: '踊り場陰' },
    hotspots: [
      {
        id: 'stairs_up',
        x: 0.48,
        y: 0.34,
        r: 0.12,
        label: '上の踊り場',
        kind: 'scare',
        scareKind: 'knock',
        text: '上から湿った足音が一つだけ降りてきて、止まった。',
      },
    ],
  },
};

export const SEARCH_SLOTS = [
  { roomId: 'classroom', spotId: 'spot_classroom', x: 0.76, y: 0.48, r: 0.12, label: '教卓の引き出し' },
  { roomId: 'infirmary', spotId: 'spot_infirmary', x: 0.82, y: 0.52, r: 0.12, label: '薬品棚の奥' },
  { roomId: 'staffroom', spotId: 'spot_staffroom', x: 0.84, y: 0.40, r: 0.12, label: '書類棚の隙間' },
  { roomId: 'music', spotId: 'spot_music', x: 0.50, y: 0.49, r: 0.12, label: 'ピアノの鍵盤' },
  { roomId: 'stairwell', spotId: 'spot_stairwell', x: 0.54, y: 0.64, r: 0.12, label: '踊り場の古箱' },
];

export const ROOM_IDS = Object.keys(ROOMS);
export const TOTAL_KEYS = 3;

const COLLECTIBLE_KINDS = new Set(['key', 'bulb', 'nametag']);

/**
 * 1プレイごとにカギ3つ・強化電球1つ・古い名札1つを5部屋へランダム配置する。
 */
export function buildRunLayout(rng = Math.random) {
  const slots = SEARCH_SLOTS.slice();
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }

  const layout = {};
  const specs = [
    { kind: 'key', itemId: 'key_1', text: '「昇降口のカギ（1）」を見つけた！' },
    { kind: 'key', itemId: 'key_2', text: '「昇降口のカギ（2）」を見つけた！' },
    { kind: 'key', itemId: 'key_3', text: '「昇降口のカギ（3）」を見つけた！' },
    { kind: 'bulb', itemId: 'bulb', text: '強化電球を取り付けた！ライトの光が広がった。' },
    { kind: 'nametag', itemId: 'nametag', text: '「古い名札」を見つけた。裏に『2年3組 忘れ物』とある。' },
  ];

  slots.forEach((slot, idx) => {
    const spec = specs[idx];
    layout[slot.roomId] = {
      id: slot.spotId,
      x: slot.x,
      y: slot.y,
      r: slot.r,
      label: slot.label,
      kind: spec.kind,
      itemId: spec.itemId,
      text: spec.text,
    };
  });

  return layout;
}

export function getRoomHotspots(roomId, layout) {
  const room = ROOMS[roomId];
  if (!room) return [];
  const item = layout && layout[roomId] ? [layout[roomId]] : [];
  return [...item, ...room.hotspots];
}

/**
 * 未回収の重要アイテム（カギ・強化電球・名札）が残っている間は絶対に false。
 * 廊下のように配置スロットがない部屋は、調べ物をすべて確認済みで true。
 */
export function isRoomCleared(roomId, game) {
  const room = ROOMS[roomId];
  if (!room) return false;
  if (roomId === 'entrance') return game.keys.size >= TOTAL_KEYS;

  const active = game.getActiveHotspotsFor(roomId);
  if (active.some((h) => COLLECTIBLE_KINDS.has(h.kind))) {
    return false;
  }
  // 5部屋（配置スロットあり）は重要アイテム回収済みならクリア扱い
  if (game.layout && game.layout[roomId]) {
    return true;
  }
  return room.hotspots.every((h) => game.examined.has(h.id));
}
