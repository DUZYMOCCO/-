// 非公開・独立試作「シオ道路→塩湖入口B：約57mの見える支道（隔離候補）」の
// DOM / WebGL 非依存モデル。既存の地形・道路・障害物・塩湖シーン定義は
// 読み取り専用で参照し、実判定で接続できるときだけ支道として扱う。
//
// - 支道は既存のシオ東道路の終点 (414, -312) から、フィールド境界手前の
//   塩湖入口B (470, -304) までの約57m。既存 heightAt に沿う路面（見える段差
//   付きの帯）を頂点データとして持ち、障害物・境界・幅を isBlocked で判定する。
// - 入口Bはフィールド上の点、行先（515, -250）は塩湖子シーンの開始地点で別物。
//   子シーンへの進入はワープ。地上の見える支道には含めない。
// - 停車・明示選択・戻った場所は、既存の遠征の仕組み（salt-lookout-core の
//   停車判定 canLook、DISTRICTS.salt / createDistrictSession、fieldPlaceName /
//   returnNotice）で検証できる範囲だけを実装する。
// - 既定では無効。この試作の外へは配線しない。新しい絵（画像・テクスチャ）は持たない。
import {bounds, byId, heightAt, isBlocked, roadDistance, roads, terrainAt} from '../../03_field/world.js';
import {fieldPlaceName} from '../../03_field/controls.js';
import {DISTRICTS, createDistrictSession, returnNotice} from '../../integration/districts.js';
import {SALT_LOOKOUT, canLook} from '../regions-20261226/docs/salt-lake-loop/docs/salt-lookout-core.js';
import {SALT_METEOR_LOOKOUT} from '../regions-20261226/docs/salt-lake-loop/docs/salt-meteor-lookout-core.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const point = (x, z) => Object.freeze({x, z});
const copyPoint = source => point(source.x, source.z);
const samePoint = (a, b) => !!a && !!b && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.z - b.z) < 1e-9;
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};
const fixed = (value, digits = 1) => finite(value) ? value.toFixed(digits) : '—';

export const POLICY = Object.freeze({
  // 既存ゲームの既定では無効。この試作の外へは配線しない。
  enabledByDefault: false,
  autoEnter: false,
  warpIsGroundRoute: false,
  manual: true,
  explicitDecisionRequired: true,
  // 既存の sea-routes.test.mjs と同じ車両確認 1.75m と、支道・入口で使う余裕 2.3m。
  roadHalfWidth: 1.75,
  requiredHalfWidth: 2.3,
  requiredWidth: 4.6,
  sampleStep: 0.5,
  // 依頼の「約57m」。直線 56.5685m をこの範囲に収める。
  minLength: 55,
  maxLength: 58.5,
  // 停車判定は既存 salt-lookout-core の stopSpeed と canLook を使う。
  stopSpeed: SALT_LOOKOUT.stopSpeed,
  // 既存候補Bと同じ、確認半径 2.3m 以内。
  stopRadius: 2.3,
  // 見える路面: 既存シェーダの路面内側の全塗り半径 3.25m に合わせる（material.js の
  // smoothstep(3.25, 5.65, q)）。高さは既存 heightAt + lift、断面は 4 点。
  ribbonHalfWidth: 3.25,
  ribbonLift: 0.06,
  ribbonRowStep: 1,
  ribbonColumns: 4,
  minVisibleMargin: 0.02,
});

// 既存の塩湖子シーンの行先。シーン開始地点はフィールド境界の外にあり、
// 地上経路の終点にも入口にもしない。
export const SCENE_DESTINATION = deepFreeze({
  kind: 'child-scene',
  districtId: DISTRICTS?.salt?.id ?? null,
  districtName: DISTRICTS?.salt?.name ?? null,
  entry: DISTRICTS?.salt?.src ?? null,
  sceneEntry: SALT_METEOR_LOOKOUT?.entry ?? null,
  sceneStart: point(SALT_LOOKOUT.start.x, SALT_LOOKOUT.start.z),
  sceneHeading: SALT_LOOKOUT.start.heading,
  insideWorldBounds: SALT_LOOKOUT.start.x > bounds.x0 && SALT_LOOKOUT.start.x < bounds.x1
    && SALT_LOOKOUT.start.z > bounds.z0 && SALT_LOOKOUT.start.z < bounds.z1,
  note: '塩湖子シーンの行先。フィールド側の入口Bとは別で、地上の支道には含めない。',
});

// 入口B（フィールド上の点）。既存の確認用入口と同じ、境界 x1=478 の手前 8m。
export const ENTRANCE_B = point(bounds.x1 - 8, -304);

// 既存の路床色（03_field/open-basin-link.js の路床 0x7b684e / 0x786448）を
// 読み取り専用で流用する。新しい画像・テクスチャ・マテリアルは作らない。
export const RIBBON_TINTS = Object.freeze({bed: 0x7b684e, edge: 0x786448, surface: 2});

export const APPROACH_DESIGN = deepFreeze({
  id: 'shio-to-salt-entrance-b-visible-branch',
  kind: 'visible-ground-branch',
  label: 'シオ道路→塩湖入口B 約57mの見える支道（隔離候補）',
  summary: '既存のシオ道路終点から塩湖入口Bまで、既存地形に沿って見える支道。入口Bはフィールド上の点で、塩湖子シーンの行先とは別。',
  entrance: {x: ENTRANCE_B.x, z: ENTRANCE_B.z},
  boundaryMargin: 8,
  visible: true,
  autoEnter: false,
  enabledByDefault: false,
  ribbon: {
    halfWidth: POLICY.ribbonHalfWidth,
    lift: POLICY.ribbonLift,
    rowStep: POLICY.ribbonRowStep,
    columns: POLICY.ribbonColumns,
  },
});

function findShioEastRoad() {
  const tide = byId?.tide;
  if (!tide || !finite(tide.x) || !finite(tide.z)) return null;
  const road = roads.find(candidate => Array.isArray(candidate) && candidate.length > 1
    && candidate.some(([x, z]) => x === tide.x && z === tide.z)
    && candidate.at(-1)[0] > tide.x);
  return road ?? null;
}

const insideBounds = p => !!p && finite(p.x) && finite(p.z)
  && p.x > bounds.x0 && p.x < bounds.x1 && p.z > bounds.z0 && p.z < bounds.z1;

function sampleCenterline(points, step = POLICY.sampleStep) {
  if (!Array.isArray(points) || points.length < 2) return null;
  for (const p of points) if (!p || !finite(p.x) || !finite(p.z)) return null;
  const samples = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!(length > 0)) continue;
    const count = Math.max(1, Math.ceil(length / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      samples.push(point(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t));
    }
  }
  const last = points.at(-1);
  if (samples.length === 0 || !samePoint(samples.at(-1), last)) samples.push(point(last.x, last.z));
  return samples;
}

// 実測: その地点で車を置ける最大のクリア半径（m）。isBlocked の実際の判定を
// 二分探索するだけで、新しい座標や地形は作らない。
export function measureClearRadius(x, z, {blocked = isBlocked} = {}) {
  if (!finite(x) || !finite(z)) return 0;
  if (blocked(x, z, 0, {treads: true})) return 0;
  const ceiling = Math.min(x - bounds.x0, bounds.x1 - x, z - bounds.z0, bounds.z1 - z);
  if (!(ceiling > 0)) return 0;
  let low = 0;
  let high = ceiling;
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (blocked(x, z, middle, {treads: true})) high = middle;
    else low = middle;
  }
  return low;
}

function failedPath(requiredHalfWidth) {
  return deepFreeze({
    ok: false, length: 0, sampleCount: 0, blockedAt: null, blockedIndex: -1,
    minClearRadius: 0, safeWidth: 0, minAt: null, requiredHalfWidth,
    requiredWidth: requiredHalfWidth * 2,
  });
}

// 経路全体の中心線を 0.5m 間隔で実判定し、必要半径を満たすか、実測の最小
// クリア半径と確認幅（2×半径）を返す。
export function inspectPath(points, {
  requiredHalfWidth = POLICY.requiredHalfWidth, blocked = isBlocked, step = POLICY.sampleStep,
} = {}) {
  const samples = sampleCenterline(points, step);
  if (!samples || !(requiredHalfWidth > 0)) return failedPath(requiredHalfWidth);
  let length = 0;
  for (let i = 1; i < samples.length; i++) {
    length += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
  }
  let minClearRadius = Infinity;
  let minAt = null;
  let blockedAt = null;
  let blockedIndex = -1;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    if (blocked(p.x, p.z, requiredHalfWidth, {treads: true})) {
      blockedAt = p;
      blockedIndex = i;
      break;
    }
    const radius = measureClearRadius(p.x, p.z, {blocked});
    if (radius < minClearRadius) {
      minClearRadius = radius;
      minAt = p;
    }
  }
  const ok = blockedAt === null && finite(minClearRadius) && minClearRadius >= requiredHalfWidth;
  return deepFreeze({
    ok,
    length: length,
    sampleCount: samples.length,
    blockedAt,
    blockedIndex,
    minClearRadius: finite(minClearRadius) ? minClearRadius : 0,
    safeWidth: finite(minClearRadius) ? minClearRadius * 2 : 0,
    minAt,
    requiredHalfWidth,
    requiredWidth: requiredHalfWidth * 2,
  });
}

// 折れ線に沿って等間隔の断面（中心・接線）を作る。見える路面の頂点はここから
// 作るだけで、新しい地形は作らない。
function sectionRows(points, rowStep) {
  if (!Array.isArray(points) || points.length < 2 || !(rowStep > 0)) return null;
  for (const p of points) if (!p || !finite(p.x) || !finite(p.z)) return null;
  const segments = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!(length > 0)) continue;
    segments.push({a, b, length, start: total, tx: (b.x - a.x) / length, tz: (b.z - a.z) / length});
    total += length;
  }
  if (!(total > 0)) return null;
  const count = Math.max(1, Math.ceil(total / rowStep));
  const sections = [];
  for (let k = 0; k <= count; k++) {
    const d = total * k / count;
    let index = segments.findIndex(segment => d <= segment.start + segment.length + 1e-9);
    if (index < 0) index = segments.length - 1;
    const segment = segments[index];
    const local = Math.max(0, Math.min(segment.length, d - segment.start));
    const t = local / segment.length;
    const x = segment.a.x + (segment.b.x - segment.a.x) * t;
    const z = segment.a.z + (segment.b.z - segment.a.z) * t;
    let tx = segment.tx;
    let tz = segment.tz;
    // 折れ線の内部頂点では前後の接線を均す（継ぎ目のずれを防ぐ）。
    if (d > 1e-9 && d < total - 1e-9) {
      const previous = segments[index - 1];
      const next = segments[index + 1];
      const atStart = Math.abs(local) < 1e-9 && previous;
      const atEnd = Math.abs(local - segment.length) < 1e-9 && next;
      if (atStart || atEnd) {
        const before = atEnd ? segment : previous;
        const after = atEnd ? next : segment;
        tx = before.tx + after.tx;
        tz = before.tz + after.tz;
        const norm = Math.hypot(tx, tz);
        tx /= norm;
        tz /= norm;
      }
    }
    sections.push({x, z, tx, tz, distance: d});
  }
  return {sections, length: total, rowStep: total / count};
}

const crossY = (p, q, r) => (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z);

function upwardTriangle(vertices) {
  // Three.js / Batch.face の表向き（法線 +Y）になる順序へ揃える。
  const [a, b, c] = vertices;
  return crossY(a, b, c) >= 0 ? [a, b, c] : [a, c, b];
}

// 既存 heightAt に沿う見える路面の頂点・三角形。幅・高さ・刻みは設計値だけから
// 決め、地形は既存の heightAt を読む。すべての三角形は +Y を向き、地形より
// lift 以上上に出る（下に潜る三角形があれば minTerrainMargin が下がる）。
export function buildVisibleRibbon(points, options = {}) {
  const halfWidth = options.halfWidth ?? POLICY.ribbonHalfWidth;
  const lift = options.lift ?? POLICY.ribbonLift;
  const rowStep = options.rowStep ?? POLICY.ribbonRowStep;
  const columns = options.columns ?? POLICY.ribbonColumns;
  if (!(halfWidth > 0) || !(lift > 0) || !(rowStep > 0) || !Number.isInteger(columns) || columns < 2) return null;
  const layout = sectionRows(points, rowStep);
  if (!layout) return null;
  const rows = layout.sections.map(section => {
    const lateral = {x: -section.tz, z: section.tx};
    const row = [];
    for (let c = 0; c < columns; c++) {
      const u = -1 + 2 * c / (columns - 1);
      const x = section.x + lateral.x * halfWidth * u;
      const z = section.z + lateral.z * halfWidth * u;
      const ground = heightAt(x, z);
      row.push(deepFreeze({x, z, ground, y: ground + lift, u: Object.freeze(u), distance: section.distance}));
    }
    return Object.freeze(row);
  });
  // 内側の列（床）と外側の列（縁）。列数 4 なら床 1 本・縁 2 本。
  const strips = [];
  let triangleCount = 0;
  const vertexCount = rows.length * columns;
  let minTerrainMargin = Infinity;
  let minAt = null;
  let minNormalY = Infinity;
  const samples = 4;
  for (let c = 0; c < columns - 1; c++) {
    const edge = c === 0 || c === columns - 2;
    const triangles = [];
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i][c];
      const b = rows[i][c + 1];
      const d = rows[i + 1][c];
      const e = rows[i + 1][c + 1];
      for (const triangle of [upwardTriangle([a, d, b]), upwardTriangle([b, d, e])]) {
        const [p, q, r] = triangle;
        const nx = (q.y - p.y) * (r.z - p.z) - (q.z - p.z) * (r.y - p.y);
        const ny = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z);
        const nz = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        const norm = Math.hypot(nx, ny, nz) || 1;
        minNormalY = Math.min(minNormalY, ny / norm);
        for (let si = 0; si <= samples; si++) {
          for (let sj = 0; sj <= samples - si; sj++) {
            const wa = si / samples;
            const wb = sj / samples;
            const wd = 1 - wa - wb;
            const x = wa * p.x + wb * q.x + wd * r.x;
            const y = wa * p.y + wb * q.y + wd * r.y;
            const z = wa * p.z + wb * q.z + wd * r.z;
            const margin = y - heightAt(x, z);
            if (margin < minTerrainMargin) {
              minTerrainMargin = margin;
              minAt = point(x, z);
            }
          }
        }
        triangles.push(Object.freeze(triangle));
        triangleCount++;
      }
    }
    strips.push(Object.freeze({
      column: c,
      role: edge ? 'edge' : 'bed',
      pigment: edge ? RIBBON_TINTS.edge : RIBBON_TINTS.bed,
      surface: RIBBON_TINTS.surface,
      triangles: Object.freeze(triangles),
    }));
  }
  const ok = trianglesFinite(strips) && minNormalY > 0 && finite(minTerrainMargin);
  return deepFreeze({
    ok,
    length: layout.length,
    rowStep: layout.rowStep,
    rowCount: rows.length,
    columns,
    vertexCount,
    triangleCount,
    width: halfWidth * 2,
    halfWidth,
    lift,
    minTerrainMargin: finite(minTerrainMargin) ? minTerrainMargin : 0,
    minAt,
    minNormalY: finite(minNormalY) ? minNormalY : 0,
    rows: Object.freeze(rows),
    strips: Object.freeze(strips),
  });
}

function trianglesFinite(strips) {
  for (const strip of strips) {
    for (const triangle of strip.triangles) {
      for (const v of triangle) if (!finite(v.x) || !finite(v.y) || !finite(v.z)) return false;
    }
  }
  return true;
}

function ribbonSummary(ribbon) {
  if (!ribbon) {
    return deepFreeze({
      ok: false, length: 0, rowStep: 0, rowCount: 0, columns: 0, vertexCount: 0, triangleCount: 0,
      width: 0, halfWidth: 0, lift: 0, minTerrainMargin: 0, minNormalY: 0, minAt: null,
      clearOfObstacles: false, blockedAt: null,
    });
  }
  return deepFreeze({
    ok: ribbon.ok, length: ribbon.length, rowStep: ribbon.rowStep, rowCount: ribbon.rowCount,
    columns: ribbon.columns, vertexCount: ribbon.vertexCount, triangleCount: ribbon.triangleCount,
    width: ribbon.width, halfWidth: ribbon.halfWidth, lift: ribbon.lift,
    minTerrainMargin: ribbon.minTerrainMargin, minNormalY: ribbon.minNormalY, minAt: ribbon.minAt,
  });
}

function inspectShioRoad({blocked = isBlocked} = {}) {
  const tide = byId?.tide;
  const road = findShioEastRoad();
  if (!tide || !finite(tide.x) || !finite(tide.z) || !road) {
    return deepFreeze({
      exists: false, reachable: false, name: tide?.name ?? null,
      start: null, end: null, pointCount: 0, length: 0,
      minClearRadius: 0, safeWidth: 0, blockedAt: null,
    });
  }
  const route = road.map(([x, z]) => point(x, z));
  const path = inspectPath(route, {requiredHalfWidth: POLICY.roadHalfWidth, blocked});
  return deepFreeze({
    exists: true,
    reachable: path.ok,
    name: tide.name ?? 'シオ',
    start: point(tide.x, tide.z),
    end: route.at(-1),
    pointCount: road.length,
    length: path.length,
    minClearRadius: path.minClearRadius,
    safeWidth: path.safeWidth,
    blockedAt: path.blockedAt,
  });
}

function reasonList(shio, attached, path, lengthOk, entranceInside, nearBoundary, entranceClear,
  separate, ribbonOk, ribbon, ribbonClear) {
  const reasons = [];
  if (!shio.exists) {
    reasons.push({code: 'no-shio-road', text: '既存のシオ側道路が見つかりません。'});
  } else if (!shio.reachable) {
    reasons.push({code: 'shio-road-blocked', text: '既存のシオ側道路に通行できない地点があります。'});
  }
  if (shio.exists && !attached) {
    reasons.push({code: 'not-attached', text: '支道の起点を既存のシオ道路終点に確認できません。'});
  }
  if (!path.ok) {
    reasons.push({code: 'branch-not-passable', text: '約57mの支道に、確認幅を満たせない地点があります。'});
  }
  if (!lengthOk) {
    reasons.push({code: 'branch-length', text: '支道の全長が約57mの確認範囲に入りません。'});
  }
  if (!entranceInside) {
    reasons.push({code: 'entrance-outside-bounds', text: '入口Bがフィールド境界の外です。'});
  } else if (!nearBoundary) {
    reasons.push({code: 'entrance-too-near-boundary', text: '入口Bが境界に近すぎます。'});
  }
  if (entranceClear < POLICY.requiredHalfWidth) {
    reasons.push({code: 'entrance-too-narrow', text: '入口Bに確認幅がありません。'});
  }
  if (!separate) {
    reasons.push({code: 'entrance-is-scene-start', text: '入口Bが塩湖子シーンの行先と同じ点です。'});
  }
  if (!ribbon?.ok || ribbon.minTerrainMargin < POLICY.minVisibleMargin || !(ribbon.minNormalY > 0)) {
    reasons.push({code: 'ribbon-not-visible', text: '既存地形に沿う見える路面を確認できません。'});
  } else if (!ribbonClear) {
    reasons.push({code: 'ribbon-clearance', text: '見える路面の頂点が障害物または境界に掛かっています。'});
  }
  return reasons;
}

export function inspectApproach({design = APPROACH_DESIGN, blocked = isBlocked} = {}) {
  const shio = inspectShioRoad({blocked});
  const road = findShioEastRoad();
  const entrance = copyPoint(design.entrance ?? ENTRANCE_B);
  const route = shio.end ? deepFreeze([copyPoint(shio.end), copyPoint(entrance)]) : null;
  const path = route ? inspectPath(route, {blocked}) : failedPath(POLICY.requiredHalfWidth);
  const attached = !!(shio.exists && shio.reachable && road && route
    && samePoint(route[0], shio.end) && samePoint(shio.end, point(road.at(-1)[0], road.at(-1)[1]))
    && roadDistance(route[0].x, route[0].z) <= 1e-6);
  const lengthOk = path.ok && path.length >= POLICY.minLength && path.length <= POLICY.maxLength;

  const entranceInside = insideBounds(entrance);
  const margin = bounds.x1 - entrance.x;
  const entranceClear = entranceInside ? measureClearRadius(entrance.x, entrance.z, {blocked}) : 0;
  const nearBoundary = entranceInside && margin >= POLICY.requiredHalfWidth;
  const entranceSafe = entranceInside && nearBoundary && entranceClear >= POLICY.requiredHalfWidth;
  const separate = !samePoint(entrance, SCENE_DESTINATION.sceneStart);

  const ribbonDesign = design.ribbon ?? APPROACH_DESIGN.ribbon;
  const fullRibbon = route ? buildVisibleRibbon(route, ribbonDesign) : null;
  let ribbonClear = false;
  let ribbonBlockedAt = null;
  if (fullRibbon?.ok) {
    ribbonClear = true;
    outer: for (const row of fullRibbon.rows) {
      for (const vertex of row) {
        if (blocked(vertex.x, vertex.z, 0, {treads: true})) {
          ribbonClear = false;
          ribbonBlockedAt = point(vertex.x, vertex.z);
          break outer;
        }
      }
    }
  }
  const ribbonOk = !!(fullRibbon?.ok && fullRibbon.minTerrainMargin >= POLICY.minVisibleMargin
    && fullRibbon.minNormalY > 0 && ribbonClear);
  const silhouette = ribbonSummary(fullRibbon);
  const ribbon = deepFreeze({
    ...silhouette,
    ok: ribbonOk,
    clearOfObstacles: ribbonClear,
    blockedAt: ribbonBlockedAt,
    ground: fullRibbon ? fullRibbon.length : 0,
    startTerrain: fullRibbon ? terrainAt(route?.[0]?.x ?? entrance.x, route?.[0]?.z ?? entrance.z).type : null,
    note: '既存 heightAt に lift を足した帯。画像・テクスチャは持たない。',
  });

  const connected = !!(shio.exists && shio.reachable && attached && path.ok && lengthOk
    && entranceSafe && separate && ribbonOk);
  const reasons = reasonList(shio, attached, path, lengthOk, entranceInside, nearBoundary,
    entranceClear, separate, ribbonOk, fullRibbon, ribbonClear);
  const stop = connected ? deepFreeze({
    maxSpeed: POLICY.stopSpeed,
    radius: POLICY.stopRadius,
    manual: true,
    explicitSelection: true,
    autoEnter: false,
  }) : null;
  const transition = connected ? deepFreeze({
    kind: 'child-scene-transition',
    isGroundRoute: false,
    warp: true,
    destination: SCENE_DESTINATION,
    rule: {
      manual: true,
      explicitDecision: true,
      autoEnter: false,
      stopSpeed: POLICY.stopSpeed,
    },
    returnTo: copyPoint(entrance),
  }) : null;
  return deepFreeze({
    id: design.id ?? APPROACH_DESIGN.id,
    kind: design.kind ?? APPROACH_DESIGN.kind,
    label: design.label ?? APPROACH_DESIGN.label,
    summary: design.summary ?? APPROACH_DESIGN.summary,
    status: connected ? 'available' : 'unavailable',
    connected,
    enabledByDefault: false,
    autoEnter: false,
    isSaltScene: false,
    entranceIsFieldPoint: true,
    policy: POLICY,
    shioRoad: shio,
    destination: SCENE_DESTINATION,
    junction: route ? route[0] : null,
    entrance,
    entranceB: copyPoint(entrance),
    entranceInsideBounds: entranceInside,
    marginFromBoundary: margin,
    nearBoundary,
    entranceClearRadius: entranceClear,
    attachedToShioRoad: attached,
    separateFromDestination: separate,
    groundVisibleRoad: true,
    groundRoute: connected ? route : null,
    route: route,
    routeLength: path.length,
    minClearRadius: path.minClearRadius,
    safeWidth: path.safeWidth,
    requiredHalfWidth: POLICY.requiredHalfWidth,
    requiredWidth: POLICY.requiredWidth,
    blockedAt: path.blockedAt,
    minAt: path.minAt,
    ribbon,
    stop,
    transition,
    reasons,
  });
}

// 停車判定。速度は既存 salt-lookout-core の canLook（|speed| <= stopSpeed）をそのまま使う。
export function canStopAtEntrance(approach, vehicle) {
  if (!approach || approach.kind !== APPROACH_DESIGN.kind) return false;
  if (approach.connected !== true || !approach.stop) return false;
  if (approach.stop.manual !== true || approach.stop.explicitSelection !== true
    || approach.stop.autoEnter !== false) return false;
  if (!vehicle || !finite(vehicle.x) || !finite(vehicle.z) || !finite(vehicle.speed)) return false;
  if (!canLook({speed: vehicle.speed})) return false;
  if (!(approach.stop.radius > 0)) return false;
  return Math.hypot(vehicle.x - approach.entrance.x, vehicle.z - approach.entrance.z)
    <= approach.stop.radius + 1e-9;
}

// 停車したうえでの「入口Bを選ぶ」明示選択。進入そのものではない。
export function selectEntrance(approach, vehicle) {
  if (!canStopAtEntrance(approach, vehicle)) return null;
  return deepFreeze({
    kind: 'explicit-selection',
    target: 'salt-entrance-b',
    selected: true,
    auto: false,
    entrance: copyPoint(approach.entrance),
  });
}

// 停車 + 明示選択 + 明示決定（true）のときだけ、塩湖子シーンへのワープを返す。
// ワープは地上の見える支道に含めない。
export function enterSaltScene(approach, vehicle, selection, decision) {
  if (decision !== true) return null;
  if (!approach || !canStopAtEntrance(approach, vehicle)) return null;
  if (!selection || selection.kind !== 'explicit-selection' || selection.selected !== true
    || selection.auto !== false || !selection.entrance) return null;
  if (!samePoint(selection.entrance, approach.entrance)) return null;
  const transition = approach.transition;
  if (!transition || transition.kind !== 'child-scene-transition'
    || transition.isGroundRoute !== false || transition.warp !== true) return null;
  if (transition.rule?.manual !== true || transition.rule?.explicitDecision !== true
    || transition.rule?.autoEnter !== false) return null;
  return deepFreeze({
    kind: 'child-scene-transition',
    isGroundRoute: false,
    warp: true,
    districtId: SCENE_DESTINATION.districtId,
    districtName: SCENE_DESTINATION.districtName,
    entry: SCENE_DESTINATION.entry,
    sceneEntry: SCENE_DESTINATION.sceneEntry,
    destination: copyPoint(SCENE_DESTINATION.sceneStart),
    from: copyPoint(approach.entrance),
    returnTo: copyPoint(approach.entrance),
  });
}

// 子シーンから戻る場所は入口B。既存の fieldPlaceName と returnNotice で場所名と
// 通知を確かめる。入口Bの停車半径の外や不正な座標では null（推測しない）。
export function returnedPlace(approach, state) {
  if (!approach || approach.kind !== APPROACH_DESIGN.kind || approach.connected !== true
    || !approach.transition || !approach.stop) return null;
  if (!state || !finite(state.x) || !finite(state.z) || !(approach.stop.radius > 0)) return null;
  if (Math.hypot(state.x - approach.entrance.x, state.z - approach.entrance.z) > approach.stop.radius + 1e-9) return null;
  const placeName = fieldPlaceName(state);
  return deepFreeze({
    kind: 'expedition-return',
    x: approach.entrance.x,
    z: approach.entrance.z,
    placeName,
    notice: returnNotice(placeName),
    atEntrance: true,
  });
}

// 既存の遠征セッション（integration/districts.js の createDistrictSession）を
// そのまま使い、明示選択・決定のときだけ塩湖（DISTRICTS.salt）を開く。
// タイマーは options で差し替えられる（Node テストは偽タイマーで位相を確かめる）。
export function createApproachExpedition(approach, options = {}) {
  if (!approach || approach.kind !== APPROACH_DESIGN.kind || approach.connected !== true
    || !approach.transition) return null;
  const session = createDistrictSession({...options});
  let current = null;
  return Object.freeze({
    get phase() { return session.phase; },
    get entry() { return session.entry; },
    get transition() { return current; },
    enter(vehicle, selection, decision) {
      if (session.phase !== 'idle' || current) return null;
      const transition = enterSaltScene(approach, vehicle, selection, decision);
      if (!transition) return null;
      current = transition;
      session.begin(Object.freeze({
        id: DISTRICTS.salt.id,
        name: DISTRICTS.salt.name,
        src: DISTRICTS.salt.src,
        candidate: approach.id,
        from: transition.from,
        returnTo: transition.returnTo,
        warp: true,
        isGroundRoute: false,
      }));
      session.loaded();
      return transition;
    },
    finish(state) {
      if (session.phase === 'idle' || !current) return null;
      const back = returnedPlace(approach, state);
      if (!back) return null;
      session.end();
      current = null;
      return back;
    },
    cancel() {
      session.end();
      current = null;
    },
  });
}

export function approachRows(inspection = inspectApproach()) {
  const shio = inspection.shioRoad;
  const ribbon = inspection.ribbon;
  const d = inspection.destination;
  const place = `${fieldPlaceName(inspection.entrance)}の入口`;
  return deepFreeze([
    {
      id: 'shio-road',
      label: '既存のシオ側道路（読み取り専用）',
      ok: !!(shio.exists && shio.reachable),
      detail: shio.exists && shio.reachable
        ? `既存のシオ側道路は終点 (${fixed(shio.end.x)}, ${fixed(shio.end.z)}) まで通行できます。終点の位置は変えません。`
        : '既存のシオ道路が見つからないか、通行できません。',
    },
    {
      id: 'visible-branch',
      label: '見える支道（既存地形に沿う・約57m）',
      ok: !!inspection.connected,
      detail: inspection.junction
        ? `既存のシオ道路終点 (${fixed(inspection.junction.x)}, ${fixed(inspection.junction.z)}) から${place} (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)}) までの見える支道。全長 ${fixed(inspection.routeLength)}m（約57m）、路面幅 ${fixed(ribbon.width)}m、地形追従 +${fixed(ribbon.lift, 2)}m、${ribbon.rowCount}断面×${ribbon.columns}点・${ribbon.triangleCount}三角形、地形との最小余裕 ${fixed(ribbon.minTerrainMargin, 2)}m、最小クリア半径 ${fixed(inspection.minClearRadius)}m（確認幅 ${fixed(inspection.safeWidth)}m）。`
        : '支道の起点を既存のシオ道路終点に確認できません。',
    },
    {
      id: 'entrance-vs-scene',
      label: `${place}と塩湖子シーンの区別`,
      ok: !!(inspection.connected && inspection.separateFromDestination && inspection.entranceIsFieldPoint && inspection.isSaltScene === false),
      detail: `${place}は境界手前 ${fixed(inspection.marginFromBoundary)}m のフィールド上の点 (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)})。塩湖子シーンの行先（開始 ${fixed(d.sceneStart.x)}, ${fixed(d.sceneStart.z)}、既存ページ ${d.entry}）は${d.insideWorldBounds ? '境界内' : '境界の外'}の別点で、進入はワープです。`,
    },
    {
      id: 'expedition-check',
      label: '既存遠征の仕組みで検証できる範囲（停車・明示選択・戻り）',
      ok: !!(inspection.connected && inspection.stop && inspection.transition),
      detail: inspection.connected
        ? `停車は既存の |速度|≤${POLICY.stopSpeed}（salt-lookout-core の canLook）かつ${place}から半径 ${fixed(inspection.stop.radius)}m 以内。停車後に${place}を明示選択し、決定したときだけ既存の遠征セッション（DISTRICTS.salt）を開きます。戻る場所は${place}で、既存の場所名は「${fieldPlaceName(inspection.entrance)}」、通知は「${returnNotice(fieldPlaceName(inspection.entrance))}」です。体感走行は Node 未確認です。`
        : '接続できないため、停車・明示選択・戻りの検証は行いません。',
    },
    {
      id: 'default-off',
      label: '既定無効・既存への非配線',
      ok: POLICY.enabledByDefault === false && inspection.enabledByDefault === false && inspection.autoEnter === false,
      detail: '既定無効（enabledByDefault=false, autoEnter=false）。既存の道路・地図入口・塩湖シーンの空と水鏡・固定敵・セーブには配線しません。新規美術は Astra に任せます。',
    },
  ]);
}
