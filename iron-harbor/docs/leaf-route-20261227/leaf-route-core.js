// 葉の海ルート隔離候補（opt-in）の純粋モデル。
// ここは DOM / WebGL / Three.js / 保存 / 時計 / 乱数 / 通信に触れない。
//
// 根拠の置き方:
// - 判定に使う地点は、本編の既存データ 03_field/world.js の roads にある
//   「シオ(325,-315) → 東の道の終点(414,-312)」の最後の 1 辺だけ。
// - 葉の海のシーンには本編の地図座標が存在しない（未確認）。だからこの候補は
//   葉の海へ位置を与えず、ワープも置かず、到着したことにもしない。
// - 本編の車両が実際に走って既存道路の終点へ着いた時だけ、既存の葉の海シーンを
//   「景色だけ別場面で開く」入口を出す。車両・位置・積荷は引き継がない。
import {
  roads as WORLD_ROADS,
  byId as WORLD_BY_ID,
  bounds as WORLD_BOUNDS,
  roadDistance as worldRoadDistance,
} from '../../03_field/world.js';

export const LEAF_ROUTE_ID = 'tide-east-road';
export const LEAF_ROUTE_PAGE = 'docs/leaf-route-20261227/index.html';
// 既存の葉の海入口（このフォルダーから見た相対パス）。素材と葉舞いは再作成しない。
export const LEAF_ENTRY_SRC = '../regions-20261226/leaves/docs/leaf-ocean-entry.html';
export const LEAF_ROUTE_KINDS = Object.freeze(['maple', 'ginkgo']);
// 到着とみなす距離は、既存道路の終点そのもの（点）からの半径。
export const GATE_RADIUS = 9;
// 到着に必要な、道路上を連続で走った距離。ワープや置換の直後は 0 から数え直す。
export const MIN_DRIVEN_M = 20;
// 03_field/world.js terrainAt と同じ「道路上」の閾値。
export const ROAD_HALF_WIDTH = 4.3;
// 1 step(1/60 s) で連続とみなす最大移動 m。本編の速度上限 22 m/s でも 0.37 m。
export const MAX_STEP_M = 0.6;
export const WORLD_MAX_SPEED = 22;

// 同じ開始地点（位置と向き）を保てたかを照合するときの許容差。
// 停止中は一致するはずで、ずれは「本編の状態が動いた」事実として扱う。
export const POSE_EPSILON = 1e-9;
// 子シーン（既存の葉の海）の車は本編の自車ではない、という事実の文言。
export const CHILD_VEHICLE_NOTE = 'この画面の車は本編とは別です。本編の車・位置・積荷はそのままです。';
export const RETURN_KEPT_NOTE = '本編は同じ位置・同じ向きのままです。';
export const RETURN_DRIFT_NOTE = '本編にもどりました。景色を見ている間に本編が動いていたので、同じ地点へは戻さず、今いる場所・向きのまま再開します。';

export const MODE_LABELS = Object.freeze({
  main: Object.freeze({id: 'main-field', text: '走行中'}),
  arrived: Object.freeze({id: 'main-field-arrived', text: 'シオ東の道の先に到着'}),
  scenery: Object.freeze({id: 'scenery-only', text: '葉の海を表示中'}),
});

// この入口候補の現在の規模。ここでは 4〜5km 化はしない（塩湖検証の後）。
// 走行しきい値・ゲート半径・道路範囲は変えない（実移動距離の水増しもしない）。
export const SCALE_LABEL = '入口検証';
export const SCALE_NOTE = '現在の規模は入口検証です。4〜5km化は塩湖検証の後なので、ここでは変更しません（走行範囲・必要な実走距離は増やしていません）。';

// 開く／戻るを文章を読まず見分けるための記号。形も色も別にする（▶ は開く、↩ は戻る）。
export const ACTION_ICONS = Object.freeze({open: '▶', back: '↩'});

// 「地面の葉の海が見える場所」という意味。難しい説明ではなく、既存の地点名
// （葉の海・朱／黄金の落ち葉の海）と既存サムネイルで伝えるための短い言葉だけを残す。
export const PLACE_MEANING = '地面いっぱいに広がる落ち葉の海';

// 既存の地点サムネイルの再利用。integration/district-art.js の DISTRICT_ART.leaves が
// 使っている leaf-ocean-material の 2 枚と同じファイルで、新しい絵は足さない。
// どちらも地面を覆う落ち葉を真上から見た既存の絵（遠征先「葉の海」のサムネイル）。
export const LEAF_THUMBNAILS = Object.freeze({
  maple: Object.freeze({
    kind: 'maple',
    src: '../regions-20261226/leaves/docs/leaf-ocean-material/maple-bed.webp',
    alt: '地面いっぱいに広がる朱の落ち葉の海',
  }),
  ginkgo: Object.freeze({
    kind: 'ginkgo',
    src: '../regions-20261226/leaves/docs/leaf-ocean-material/ginkgo-bed.webp',
    alt: '地面いっぱいに広がる黄金の落ち葉の海',
  }),
});

export function leafThumbnail(kind) {
  return typeof kind === 'string' && Object.hasOwn(LEAF_THUMBNAILS, kind) ? LEAF_THUMBNAILS[kind] : null;
}

function frozenPoint(x, z) {
  return Object.freeze({x, z});
}

function distanceBetween(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

// 線分 [a,b] と点 p の距離。既存の道路 1 辺をそのまま使う。
export function segmentDistance(ax, az, bx, bz, px, pz) {
  const dx = bx - ax;
  const dz = bz - az;
  const span = dx * dx + dz * dz;
  if (!(span > 0)) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / span;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// 既存の roads から、シオの印（byId.tide）を始点に持つ最後の 1 辺を探す。
// 見つからない・範囲外・道路上でないときは null を返し、入口を出さない（fail closed）。
export function createLeafRoutePlan(world = {}) {
  const roads = world.roads ?? WORLD_ROADS;
  const markers = world.markers ?? WORLD_BY_ID;
  const bounds = world.bounds ?? WORLD_BOUNDS;
  const roadDistance = world.roadDistance ?? worldRoadDistance;
  const tide = markers?.tide;
  if (!tide || !Array.isArray(roads)) return null;

  let found = null;
  for (let r = 0; r < roads.length && !found; r++) {
    const road = roads[r];
    if (!Array.isArray(road) || road.length < 2) continue;
    const i = road.length - 2;
    const from = road[i];
    const to = road[i + 1];
    if (!Array.isArray(from) || !Array.isArray(to)) continue;
    if (from[0] === tide.x && from[1] === tide.z) {
      found = {roadIndex: r, edgeIndex: i, from: frozenPoint(from[0], from[1]), to: frozenPoint(to[0], to[1])};
    }
  }
  if (!found) return null;

  const {from, to} = found;
  if (!(to.x > bounds.x0 && to.x < bounds.x1 && to.z > bounds.z0 && to.z < bounds.z1)) return null;
  // 既存の地形で本当に道路上（roadDistance 0）の点だけを終点として認める。
  if (!(roadDistance(to.x, to.z) <= 0.01)) return null;

  return Object.freeze({
    id: LEAF_ROUTE_ID,
    mode: 'main-field',
    label: 'シオ東の既存道路 終点',
    markerId: tide.id,
    markerName: tide.name,
    from,
    to,
    gate: Object.freeze({x: to.x, z: to.z, r: GATE_RADIUS}),
    length: distanceBetween(from.x, from.z, to.x, to.z),
    roadIndex: found.roadIndex,
    edgeIndex: found.edgeIndex,
    halfWidth: ROAD_HALF_WIDTH,
    maxSpeed: WORLD_MAX_SPEED,
    minDriven: MIN_DRIVEN_M,
    // この候補が葉の海へ与える位置は無い、という事実を明示しておく。
    leafPosition: null,
    note: '葉の海は本編の地形・地図座標ではない（未確認）。既存道路の終点に実走で着いた時だけ、既存の葉の海を景色として別場面で開く。',
  });
}

export function createRouteWatch(plan) {
  return {
    plan: plan ?? null,
    arrived: false,
    inZone: false,
    driven: 0,
    total: 0,
    samples: 0,
    rejectedJumps: 0,
    distanceToGate: Infinity,
    x: NaN,
    z: NaN,
    last: null,
  };
}

// host の 'step' ごとに、本編の車両の実座標だけを渡してもらう。
// - 連続しない移動（高速移動・読込・置換）は rejectedJumps に数え、driven を 0 に戻す。
// - driven は既存の道路 1 辺の路上（半幅以内）を連続で進んだ距離だけ。
// - 到着は「終点から GATE_RADIUS 以内」かつ「driven >= MIN_DRIVEN_M」のときだけ。
// 同じ状態を破壊的に更新して同じ watch を返す（no-op でも同じ object）。
export function observe(watch, sample, plan = watch?.plan) {
  if (!watch || typeof watch !== 'object') return watch;
  if (!plan || !plan.gate) return watch;
  const x = Number(sample?.x);
  const z = Number(sample?.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return watch;
  const dtValue = Number(sample?.dt);
  const dt = Number.isFinite(dtValue) && dtValue > 0 ? dtValue : 1 / 60;

  const next = frozenPoint(x, z);
  const last = watch.last;
  if (last) {
    const moved = distanceBetween(last.x, last.z, x, z);
    const maxStep = Math.max(MAX_STEP_M, (plan.maxSpeed ?? WORLD_MAX_SPEED) * dt * 1.25 + 0.05);
    if (moved > maxStep) {
      // 根拠のない移動で到着を装わない：連続走行を 0 から数え直す。
      watch.rejectedJumps += 1;
      watch.driven = 0;
      watch.arrived = false;
      watch.last = next;
      watch.samples += 1;
      watch.distanceToGate = distanceBetween(x, z, plan.gate.x, plan.gate.z);
      // inZone は実座標が円内かどうか。到着（arrived）は連続走行 0 なので false のまま。
      watch.inZone = watch.distanceToGate <= (plan.gate.r ?? GATE_RADIUS);
      watch.x = x;
      watch.z = z;
      return watch;
    }
    watch.total += moved;
    const onRoad = segmentDistance(plan.from.x, plan.from.z, plan.to.x, plan.to.z, x, z) <= (plan.halfWidth ?? ROAD_HALF_WIDTH);
    if (onRoad) watch.driven += moved;
    else watch.driven = 0;
  }
  watch.last = next;
  watch.samples += 1;
  watch.x = x;
  watch.z = z;
  watch.distanceToGate = distanceBetween(x, z, plan.gate.x, plan.gate.z);
  watch.inZone = watch.distanceToGate <= (plan.gate.r ?? GATE_RADIUS);
  watch.arrived = watch.inZone && watch.driven >= (plan.minDriven ?? MIN_DRIVEN_M);
  return watch;
}

function round1(value) {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

export function routeSnapshot(watch) {
  const available = !!watch?.plan;
  const driven = available ? watch.driven : 0;
  const distanceToGate = available && Number.isFinite(watch.distanceToGate) ? watch.distanceToGate : null;
  const mode = !available ? 'unavailable' : watch.arrived ? 'main-field-arrived' : 'main-field';
  return Object.freeze({
    available,
    mode,
    arrived: !!(available && watch.arrived),
    inZone: !!(available && watch.inZone),
    drivenM: round1(driven),
    totalM: round1(available ? watch.total : 0),
    distanceToGate: distanceToGate === null ? null : round1(distanceToGate),
    rejectedJumps: available ? watch.rejectedJumps : 0,
    samples: available ? watch.samples : 0,
    x: available && Number.isFinite(watch.x) ? watch.x : null,
    z: available && Number.isFinite(watch.z) ? watch.z : null,
    gate: available ? watch.plan.gate : null,
    leafPosition: null,
  });
}

export function statusText(watch) {
  if (!watch?.plan) return '葉の海への入口は、今は出せません。';
  const snap = routeSnapshot(watch);
  if (snap.arrived) {
    return `シオ東の道の先に着きました。${ACTION_ICONS.open} で葉の海を開けます。`;
  }
  if (snap.distanceToGate === null) {
    return 'シオ東の道の先まで走ると、葉の海を開けます。';
  }
  return `シオ東の道の先まで あと ${Math.ceil(snap.distanceToGate)} m。`;
}

export function sceneryLabel(kind) {
  return kind === 'maple' ? '朱の落ち葉の海' : kind === 'ginkgo' ? '黄金の落ち葉の海' : '';
}

// 子シーンを開いている間の表示。地名と既存アイコンだけで、開いている場所と戻り方を伝える。
export function sceneryStatusText(kind) {
  const label = sceneryLabel(kind) || '葉の海';
  return `${label}を開いています。本編はその場で止まっています。${ACTION_ICONS.back} で戻ると、同じ場所から走れます。`;
}

// 実状態の位置と向きを、書き換えずに写し取る。数値でないときは null。
export function poseSnapshot(source) {
  const x = source?.x;
  const z = source?.z;
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  if (typeof z !== 'number' || !Number.isFinite(z)) return null;
  const h = source?.heading;
  const heading = typeof h === 'number' && Number.isFinite(h) ? h : null;
  return Object.freeze({x, z, heading});
}

// 2 つの姿勢の差。向きは ±π をまたいでも同じ向きを 0 と数える。
export function poseDelta(anchor, pose) {
  if (!anchor || !pose) return null;
  if (![anchor.x, anchor.z, pose.x, pose.z].every(value => typeof value === 'number' && Number.isFinite(value))) return null;
  const moved = Math.hypot(pose.x - anchor.x, pose.z - anchor.z);
  let heading = 0;
  if (typeof anchor.heading === 'number' && Number.isFinite(anchor.heading)
    && typeof pose.heading === 'number' && Number.isFinite(pose.heading)) {
    const raw = pose.heading - anchor.heading;
    heading = Math.abs(Math.atan2(Math.sin(raw), Math.cos(raw)));
  }
  return Object.freeze({moved, heading});
}

export function samePose(anchor, pose, epsilon = POSE_EPSILON) {
  const delta = poseDelta(anchor, pose);
  return !!delta && delta.moved <= epsilon && delta.heading <= epsilon;
}

// 閉じた時の照合結果。位置・向きは一切書き換えず、判定だけを返す。
export function returnCheckFor(anchor, pose) {
  const delta = poseDelta(anchor, pose);
  if (!delta) return Object.freeze({known: false, samePlace: null, moved: null, heading: null});
  return Object.freeze({
    known: true,
    samePlace: delta.moved <= POSE_EPSILON && delta.heading <= POSE_EPSILON,
    moved: delta.moved,
    heading: delta.heading,
  });
}

export function returnStatusText(check) {
  if (!check?.known) return '本編にもどりました。';
  if (check.samePlace) return '本編にもどりました。' + RETURN_KEPT_NOTE;
  return RETURN_DRIFT_NOTE;
}

// 景色を開く要求。到着していない・種類が不正なら ok:false。
// 成功しても返るのは既存入口の URL だけで、位置・向き・座標は一切含めない。
export function openSceneryRequest(watch, kind) {
  if (!watch?.plan) return Object.freeze({ok: false, reason: '葉の海への入口は、今は出せません。'});
  if (!LEAF_ROUTE_KINDS.includes(kind)) return Object.freeze({ok: false, reason: '葉の海を開けません。'});
  const snap = routeSnapshot(watch);
  if (!snap.arrived) {
    return Object.freeze({ok: false, reason: 'シオ東の道の先に着くと、葉の海を開けます。'});
  }
  const label = sceneryLabel(kind);
  const thumb = leafThumbnail(kind);
  return Object.freeze({
    ok: true,
    kind,
    label,
    action: 'open',
    icon: ACTION_ICONS.open,
    meaning: PLACE_MEANING,
    scale: SCALE_LABEL,
    thumb: thumb.src,
    thumbAlt: thumb.alt,
    mode: 'scenery-only',
    sceneryOnly: true,
    title: label + '（葉の海）',
    src: LEAF_ENTRY_SRC + '?leaf=' + kind,
    note: '葉の海を別の画面で開きます。この画面の車は本編とは別で、本編の車・位置・積荷はそのままです。',
    childVehicleNote: CHILD_VEHICLE_NOTE,
  });
}
