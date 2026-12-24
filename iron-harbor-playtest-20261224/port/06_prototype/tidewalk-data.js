// Private prototype data for one continuous eastern walk:
// シオの浅瀬 (mirror flat) -> ミナト (floating derelict passenger ship) -> 瓦礫の海の入口.
// Data only. Nothing here is imported by startup, the service worker, saved
// game data or the published build.
//
// Reused published/reference sources:
//   - tide marker and road end: 03_field/world.js (markers / roads)
//   - sea-gate portal: 03_field/sea-routes.js (SEA_ROUTES['wreck-sea'].portal)
//   - ferry and quay anchors + hull/pier collision layout:
//     references/port-prototype/03_field/world.js (ruinLandmarks, derelict-ferry,
//     broken-pier) and the hull ring proportions of ruin-landmarks.js.
// The airport runway from that reference is intentionally not part of this
// prototype (no 空港 stage, landmark, collision or art).

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const TIDEWALK_VERSION = 1;

// Tank clearance used by the prototype checks. A tank is wider than a person:
// the scenic entry/return needs 3.2 m from every collider; the back route keeps
// 3.4 m so it stays usable even when the quay lane is busy.
export const TANK = Object.freeze({
  radius: 3.2,
  bypassRadius: 3.4,
  stepSize: 0.4,
  maxVertexGap: 36,
  maxGrade: 0.5,
});

// ミナト・まだ浮く朽ちた旅客船. Position and hull rings follow the reference art.
// floatY is the reference art's waterline offset (-.12), so the hull still floats.
export const FERRY = deepFreeze({
  id: 'ferry',
  x: 400, z: -270,
  yaw: Math.PI * .49,
  floatY: -.12,
  // [local z, half width, half height] from ruin-landmarks.js (ferry rings).
  rings: [
    [-25, 4.2, 4.5], [-22, 6, 4.7], [-11, 6.65, 4.65], [3, 6.8, 4.6],
    [13, 6.34, 4.9], [21, 3.7, 5.8], [26, .18, 6.65],
  ],
  // Reference collision row along the hull: offsets along yaw and radius.
  colliders: [
    {u: -18, r: 6}, {u: -10, r: 6}, {u: -2, r: 6},
    {u: 6, r: 6}, {u: 14, r: 6}, {u: 20, r: 3.5},
  ],
  name: 'ミナト・浮いたままの旅客船',
});

// ミナト・途切れた桟橋. Pier blocks follow the reference (x 382, z -290).
export const QUAY = deepFreeze({
  id: 'quay',
  x: 382, z: -290,
  yaw: .06,
  deckY: .62,
  colliders: [
    {dz: -7, r: 2.4}, {dz: -2, r: 2.4}, {dz: 4, r: 2.4}, {dz: 8, r: 2.4},
  ],
  name: 'ミナト・途切れた桟橋',
});

// Waypoint anchors are indices into each route's points array.
// Scenic entry: tide road -> shore -> mirror flat -> quay -> south of the hull
// -> east bend -> sea-gate portal. Tank-safe (3.2 m) along its full length.
export const ENTRY_ROUTE = deepFreeze({
  id: 'entry',
  kind: 'tank',
  name: '進入ルート（シオの浅瀬回り）',
  note: 'シオの塩工房前の道から浅瀬へ入り、途切れた桟橋の脇、旅客船の南側、東の曲がりを経て瓦礫の海の入口へ。',
  points: [
    [325, -315],   // 0 tide marker
    [350, -313.3], // 1 on the tide road
    [356, -306],   // 2 shore: road ends, mirror flat begins
    [361, -301],   // 3
    [366, -296],   // 4
    [369, -288],   // 5 beside the quay
    [369, -280],   // 6
    [370, -272],   // 7
    [369, -264],   // 8 west of the hull
    [374, -258],   // 9
    [386, -256],   // 10
    [400, -256],   // 11 ferry viewpoint (south of the hull)
    [412, -257],   // 12
    [423, -259],   // 13
    [432, -270],   // 14 east bend
    [434, -286],   // 15
    [428, -295],   // 16
    [420, -300],   // 17 sea-gate portal (瓦礫の海の入口)
  ],
  anchors: {tide: 0, shore: 2, deepFork: 4, quay: 5, shipWest: 8, ferryView: 11, eastBend: 14, gate: 17},
});

// Return: gate -> road end -> tide. Same corridor as the real east road.
export const RETURN_ROUTE = deepFreeze({
  id: 'return',
  kind: 'tank',
  name: '帰路（入口から道へ戻る）',
  note: '瓦礫の海の入口から浅瀬を抜けて東端の道へ合流し、シオの塩工房前まで戻る。',
  points: [
    [420, -300], // 0 gate
    [416, -307], // 1
    [414, -312], // 2 east road end
    [390, -314], // 3
    [360, -316], // 4
    [326, -316], // 5 tide
  ],
  anchors: {gate: 0, roadEnd: 2, tide: 5},
});

// Tank-only back route: leaves the shore to the west and loops south of the
// hull and quay, keeping more clearance than the scenic entry. It exists as
// route data only; no new colliders or flat-terrain edits are made for it.
export const BYPASS_ROUTE = deepFreeze({
  id: 'bypass',
  kind: 'tank',
  name: '裏側の経路（戦車用・港の外回り）',
  note: '桟橋と旅客船の外側（西→南→東）を回って入口へ抜ける。観光路が混む時の予備。',
  points: [
    [356, -306], // 0 shore (same entry point)
    [346, -298], // 1
    [342, -280], // 2
    [348, -262], // 3
    [368, -247], // 4
    [394, -244], // 5
    [418, -249], // 6
    [430, -263], // 7
    [432, -286], // 8
    [428, -294], // 9
    [420, -300], // 10 gate
  ],
  anchors: {shore: 0, southBend: 5, eastBend: 8, gate: 10},
});

// 浅瀬の深み（1か所だけ）.
// Chosen where the existing heightAt already dips lowest inside the shallow flat
// (about -0.38m at the centre versus about -0.18m at the shallows midpoint and
// -0.11m on the open mirror flat).
// No reusable underwater asset or underwater transition exists in this build
// (水没洞 / 潜航設備 are locked text only), so this stops at a visible deep spot
// and an explicit 未開通 notice. Normal shallow driving never enters it.
export const DEEP_SPOT = deepFreeze({
  id: 'shallows-deep',
  name: '浅瀬の深み',
  x: 354, z: -286,
  coreRadius: 5,
  rimRadius: 9,
  status: '未開通',
  open: false,
  underwaterPrototype: false,
  reuse: false,
  required: '潜航設備',
  note: '浅瀬でいちばん低い窪み。水中へ移る既存の遷移・水中アセットが無いため未開通。',
  blockedNote: 'この先の水中は未開通。潜航設備が必要。',
});

// 深みへの導線: a deliberate side path from the shallow entry route (the fork
// between shore and quay) to the rim of the depression. Separate from the
// entry/return/bypass routes, so simply running the shallows never diverts.
export const DEEP_SPUR_ROUTE = deepFreeze({
  id: 'deep-spur',
  kind: 'tank',
  name: '深みへの導線（浅瀬の分かれ道から窪みの縁へ）',
  note: '浅瀬の分かれ道から西の窪みへ寄る導線。窪みの縁で止まり、その先の水中は未開通。',
  points: [
    [366, -296], // 0 fork: on ENTRY_ROUTE between shore and quay
    [363, -291], // 1
    [360, -284], // 2
    [355, -279], // 3 rim overlook (about 7.1m from the deep centre)
  ],
  anchors: {fork: 0, rim: 3},
});

// Stages along the scenic entry, by anchor names. The model turns anchors into
// distances along ENTRY_ROUTE. Names match the order the walker meets them.
export const STAGES = deepFreeze([
  {id: 'approach', name: '進入路', from: 'tide', to: 'shore',
   note: 'シオの道から浅瀬の縁へ。'},
  {id: 'shallows', name: 'シオの浅瀬', from: 'shore', to: 'quay',
   note: '鏡のような浅瀬を渡る。空と星と波紋は既存の水面表現のまま。'},
  {id: 'harbor', name: 'ミナト跡', from: 'quay', to: 'eastBend',
   note: '途切れた桟橋の脇から、まだ浮く朽ちた旅客船の南側へ。'},
  {id: 'gate', name: '瓦礫の海の入口', from: 'eastBend', to: 'gate',
   note: '東の曲がりから海路の入口へ。先は未実装。'},
]);

// Landmarks used to keep orientation. Near ones are part of the harbor scene;
// far ones are existing world markers kept as distant bearings only (no new
// geometry or lighting is added for them).
export const LANDMARKS = deepFreeze([
  {id: 'ferry', name: 'ミナト・浮いたままの旅客船', x: 400, z: -270, range: 'near',
   note: '港跡の主役。煙突と傾いた船尾を浅瀬のどこからでも目印にする。'},
  {id: 'quay', name: 'ミナト・途切れた桟橋', x: 382, z: -290, range: 'near',
   note: '浅瀬の入口側にある桟橋。進入路と裏側の経路の分かれ目。'},
  {id: 'tower', name: 'ミズトウ', x: 302, z: -585, range: 'far',
   note: '浅瀬から南西に見える既存の遠景。帰路の向き確認に使う。'},
  {id: 'giant', name: '移動体', x: 67, z: -755, range: 'far',
   note: '南西の地平の外を歩く既存の遠景。'},
  {id: 'steam', name: 'ユゲ', x: -208, z: -628, range: 'far',
   note: '南西の山あいの既存の町。'},
]);

// Far landmarks must stay recognisable in the same direction from the mirror
// shoreline and from the sea gate.
export const FAR_BEARING_TOLERANCE_DEG = 12;

// Final design scale is 10 km square. That is not what this prototype builds.
export const FINAL_DESIGN = deepFreeze({
  sideM: 10000,
  areaM2: 100000000,
  implemented: false,
  note: '最終設計は10km四方。今回の試作はシオの東の約120m×90mだけを使い、地形・敵・報酬・遷移は未実装。',
});

export const SCOPE = deepFreeze({
  airport: false,
  newLighting: false,
  externalAssets: false,
  note: '参照試作の空港（滑走路）は追加しない。新しい照明・外部アセット・音声は使わない。',
});

export const TIDEWALK_ROUTES = deepFreeze({
  entry: ENTRY_ROUTE,
  return: RETURN_ROUTE,
  bypass: BYPASS_ROUTE,
  deepSpur: DEEP_SPUR_ROUTE,
});
