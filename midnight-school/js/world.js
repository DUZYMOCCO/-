/**
 * 真夜中の校舎 — 部屋グラフ・隠れ場所・探索ホットスポット定義（DOM非依存）
 * 8部屋・全双方向接続・迷わない一本道＋左右分岐構造。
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
      { to: 'classroom', label: '2年3組', dir: '←' },
      { to: 'infirmary', label: '保健室', dir: '→' },
      { to: 'hall_east', label: '東廊下へ', dir: '↑' },
      { to: 'entrance', label: '昇降口へ', dir: '↓' },
    ],
    hideSpot: { label: '掃除ロッカーに隠れる', short: 'ロッカー' },
    hotspots: [
      {
        id: 'west_window',
        x: 0.80,
        y: 0.42,
        r: 0.10,
        label: '暗い窓',
        kind: 'scare',
        scareKind: 'whisper',
        text: 'ガラスに映る自分の後ろに、もう一つ影があった気がした。',
      },
      {
        id: 'west_locker_note',
        x: 0.24,
        y: 0.62,
        r: 0.09,
        label: '床のメモ',
        kind: 'clue',
        text: '「足音がしたら隠れて。光は絶対に消せ。」',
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
        id: 'key_classroom',
        x: 0.76,
        y: 0.48,
        r: 0.11,
        label: '教卓の引き出し',
        kind: 'key',
        itemId: 'key_1',
        text: '「昇降口のカギ（1）」を見つけた！',
      },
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
        id: 'key_infirmary',
        x: 0.82,
        y: 0.52,
        r: 0.11,
        label: '薬品棚の奥',
        kind: 'key',
        itemId: 'key_2',
        text: '「昇降口のカギ（2）」を見つけた！',
      },
      {
        id: 'bulb_infirmary',
        x: 0.24,
        y: 0.66,
        r: 0.11,
        label: '強化電球の箱',
        kind: 'bulb',
        text: '高輝度電球を取り付けた！ライトの光が広がった。',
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
      { to: 'staffroom', label: '職員室', dir: '←' },
      { to: 'music', label: '音楽室', dir: '→' },
      { to: 'stairwell', label: '暗い階段', dir: '↑' },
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
      {
        id: 'secret_nametag',
        x: 0.84,
        y: 0.40,
        r: 0.11,
        label: '書類棚の隙間',
        kind: 'nametag',
        text: '「古い名札」を見つけた。裏に『2年3組 忘れ物』とある。',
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
        id: 'key_music',
        x: 0.50,
        y: 0.49,
        r: 0.12,
        label: 'ピアノの鍵盤',
        kind: 'key',
        itemId: 'key_3',
        text: '「昇降口のカギ（3）」を見つけた！…鍵盤が一つ勝手に沈んだ。',
      },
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
        id: 'stairs_memo',
        x: 0.54,
        y: 0.64,
        r: 0.11,
        label: '落ちているメモ',
        kind: 'clue',
        text: '「職員室の書類棚に、あの子の名札が残っている…」',
      },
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

export const ROOM_IDS = Object.keys(ROOMS);
export const TOTAL_KEYS = 3;

const COLLECTIBLE_KINDS = new Set(['key', 'bulb', 'nametag']);

/**
 * 部屋に未取得の重要アイテム（カギ・強化電球・名札）が残っておらず、
 * かつアイテムの無い部屋では全ての調べ物を確認済みなら true。
 */
export function isRoomCleared(roomId, game) {
  const room = ROOMS[roomId];
  if (!room) return false;
  if (roomId === 'entrance') return game.keys.size >= TOTAL_KEYS;

  const collectibles = room.hotspots.filter((h) => COLLECTIBLE_KINDS.has(h.kind));
  if (collectibles.length > 0) {
    return collectibles.every((h) => {
      if (h.kind === 'key') return game.keys.has(h.itemId);
      if (h.kind === 'bulb') return game.wideBeam;
      if (h.kind === 'nametag') return game.hasNameTag;
      return true;
    });
  }
  return room.hotspots.every((h) => game.examined.has(h.id));
}
