/**
 * 所沢ドライブシミュレータ 3D — 第6段階 鉄道・踏切・高架橋・地下道の独立高度設計
 * 地表面DEM（5mメッシュ・200mメッシュ）から軌道高度を分離し、
 * 1) 掘割・アンダーパス（ガード）上で線路が路面へ落ち込むのを防ぎプレートガーダー橋を通す
 * 2) 高架橋区間（JR武蔵野線・東所沢、西武池袋線・西所沢幹線交差）を滑らかなアプローチ勾配付きで持ち上げる
 * 3) 実在踏切（level crossings）に遮断機・警報灯・渡り板を配置し列車接近に連動させる
 * DOM / WebGL 非依存で単体テスト可能。
 */

const DEG = Math.PI / 180;

function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 掘割・アンダーパス（道路が下がり鉄道がプレートガーダー橋で跨ぐ箇所）
 * 国土地理院 5m実地形の急激な落ち込み実測値から算出。
 */
export const UNDERPASS_BRIDGES = [
  {
    id: 'shin_tokorozawa_south',
    name: '新所沢駅南ガード（地下道）',
    x: -472.4,
    z: -167.9,
    railYaw: -41.8 * DEG,
    roadYaw: 66.9 * DEG,
    roadWidth: 7.8,
    bridgeY: 1.84,
    girderDepth: 1.25,
    spanHalf: 14.5,
    approachHalf: 24.0,
    rampHalf: 38.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'kokukoen_r463',
    name: '航空公園駅南・国道463号ガード（地下道）',
    x: -1455.1,
    z: 943.8,
    railYaw: -41.5 * DEG,
    roadYaw: -157.9 * DEG,
    roadWidth: 8.0,
    bridgeY: -0.68,
    girderDepth: 1.25,
    spanHalf: 16.0,
    approachHalf: 28.0,
    rampHalf: 46.0,
    corridorHalfWidth: 16.0,
  },
  // 第7段階（半径5km圏90セル5m実地形監査）で新規特定した実在掘り割りガード4基
  {
    id: 'nishi_tokorozawa_ik_cut',
    name: '西所沢北・西武池袋線ガード（地下道）',
    x: -1396.2,
    z: -1275.2,
    railYaw: -23.8 * DEG,
    roadYaw: 66.3 * DEG,
    roadWidth: 8.0,
    bridgeY: 13.16,
    girderDepth: 1.25,
    spanHalf: 15.0,
    approachHalf: 26.0,
    rampHalf: 52.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'tokorozawa_west_cut',
    name: '所沢駅西ガード（地下道）',
    x: -2876.8,
    z: 1275.5,
    railYaw: 52.2 * DEG,
    roadYaw: -77.7 * DEG,
    roadWidth: 8.0,
    bridgeY: 5.56,
    girderDepth: 1.25,
    spanHalf: 15.0,
    approachHalf: 26.0,
    rampHalf: 52.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'shimo_yamaguchi_cut',
    name: '下山口北・西武狭山線ガード（地下道）',
    x: -2854.6,
    z: -1006.5,
    railYaw: -95.3 * DEG,
    roadYaw: 44.4 * DEG,
    roadWidth: 8.0,
    bridgeY: 2.85,
    girderDepth: 1.05,
    spanHalf: 14.5,
    approachHalf: 25.0,
    rampHalf: 44.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'nishi_tokorozawa_station_cut',
    name: '西所沢駅東ガード（地下道）',
    x: -2001.6,
    z: -415.7,
    railYaw: -52.7 * DEG,
    roadYaw: 5.9 * DEG,
    roadWidth: 8.0,
    bridgeY: 8.10,
    girderDepth: 1.05,
    spanHalf: 14.5,
    approachHalf: 28.0,
    rampHalf: 60.0,
    corridorHalfWidth: 16.0,
  },
];

/**
 * 高架橋区間（連続コンクリート高架橋＋防音壁＋道路クリアランス確保T型橋脚）
 */
export const VIADUCT_SPANS = [
  {
    id: 'musashino_higashi_tokorozawa',
    name: 'JR武蔵野線・東所沢高架橋',
    points: [
      [-1710, 4070],
      [-1463.6, 4288.1],
      [-1347.1, 4416.7],
      [-1040.8, 4854.1],
      [-670, 5390],
      [-560, 5780],
    ],
    liftHeight: 6.2,
    rampLen: 95,
    corridorHalfWidth: 32,
    deckHalfWidth: 4.5,
    roadClearanceCenters: [
      [-1637.9, 4137.0],
      [-1463.6, 4288.1],
      [-1347.1, 4416.7],
      [-1040.8, 4854.1],
      [-389.6, 5478.1],
      [-575.7, 5699.7],
      [-559.0, 5778.7],
    ],
  },
  {
    id: 'ikebukuro_nishi_tokorozawa',
    name: '西武池袋線・西所沢幹線高架橋',
    points: [
      [-2520, -760],
      [-2403.7, -853.1],
      [-2290, -950],
    ],
    liftHeight: 5.8,
    rampLen: 80,
    corridorHalfWidth: 26,
    deckHalfWidth: 4.5,
    roadClearanceCenters: [
      [-2403.7, -853.1],
    ],
  },
];

/**
 * 平面交差の実在踏切（渡り板・黒黄警報柱・X型踏切標・交互点滅赤灯・電動遮断機）
 */
export const LEVEL_CROSSINGS = [
  {
    id: 'shin_tokorozawa_1',
    name: '新所沢北1号踏切',
    x: -173.2,
    z: -510.0,
    railYaw: -41.0 * DEG,
    roadYaw: 90.0 * DEG,
    roadWidth: 4.6,
  },
  {
    id: 'shin_tokorozawa_north',
    name: '新所沢北幹線踏切',
    x: -30.3,
    z: -673.7,
    railYaw: -41.4 * DEG,
    roadYaw: 48.4 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'yayoi_local',
    name: '弥生町踏切',
    x: -495.6,
    z: -141.9,
    railYaw: -41.8 * DEG,
    roadYaw: -6.1 * DEG,
    roadWidth: 4.6,
  },
  {
    id: 'kokukoen_north',
    name: '航空公園北幹線踏切',
    x: -813.3,
    z: 217.0,
    railYaw: -41.2 * DEG,
    roadYaw: -101.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'tokorozawa_north',
    name: '所沢北踏切',
    x: -1755.7,
    z: 1247.0,
    railYaw: -59.7 * DEG,
    roadYaw: 21.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'shin_tokorozawa_far_north',
    name: '新所沢北郊外踏切',
    x: 858.2,
    z: -1676.0,
    railYaw: -41.6 * DEG,
    roadYaw: -90.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'nishi_tokorozawa_east',
    name: '西所沢東踏切',
    x: -2264.8,
    z: -156.2,
    railYaw: -52.0 * DEG,
    roadYaw: 38.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'sayamagaoka_south',
    name: '狭山ヶ丘南踏切',
    x: -237.1,
    z: -3907.6,
    railYaw: -18.0 * DEG,
    roadYaw: 72.0 * DEG,
    roadWidth: 8.0,
  },
];

// 新所沢駅南ガードの西側約20m（掘り割りの実在7.8m幹線道路上・車体とプレートガーダー橋を正面に望む開始位置）
export const STAGE6_GUARD_SPAWN = {
  x: -491.0,
  z: -175.8,
  yaw: 66.9 * DEG,
  label: '新所沢ガード＆踏切（第6段階・独立鉄道高度）',
};

function computePolylineTotalLen(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

const VIADUCT_META = VIADUCT_SPANS.map((span) => {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < span.points.length; i++) {
    total += Math.hypot(
      span.points[i][0] - span.points[i - 1][0],
      span.points[i][1] - span.points[i - 1][1]
    );
    cum.push(total);
  }
  return { span, cum, totalLen: total || computePolylineTotalLen(span.points) };
});

function projectToPolyline(x, z, meta) {
  const pts = meta.span.points;
  let bestD2 = Infinity;
  let bestDistAlong = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestDistAlong = meta.cum[i] + Math.sqrt(l2) * t;
    }
  }
  return { dist: Math.sqrt(bestD2), distAlong: bestDistAlong, totalLen: meta.totalLen };
}

/**
 * 鉄道の独立高度を算出する。
 * 地表面DEM（surfaceGroundY）から分離し、ガード橋・高架橋・一般軌道を判定して返す。
 * @returns {{ y: number, mode: 'surface'|'underpass'|'viaduct'|'approach', clearance: number, structure: object|null }}
 */
export function getRailElevation(x, z, surfaceGroundY) {
  const surface = typeof surfaceGroundY === 'function' ? surfaceGroundY(x, z) : (surfaceGroundY || 0);

  // 1. 掘割・アンダーパス橋梁（地表面が掘り下げられた道路上で線路高を一定に保つ）
  for (let i = 0; i < UNDERPASS_BRIDGES.length; i++) {
    const b = UNDERPASS_BRIDGES[i];
    const ux = Math.sin(b.railYaw);
    const uz = Math.cos(b.railYaw);
    const dx = x - b.x;
    const dz = z - b.z;
    const along = dx * ux + dz * uz;
    const across = -dx * uz + dz * ux;
    const absAlong = Math.abs(along);
    if (Math.abs(across) <= b.corridorHalfWidth && absAlong <= b.rampHalf) {
      const w = absAlong <= b.approachHalf
        ? 1
        : 1 - smoothstep(b.approachHalf, b.rampHalf, absAlong);
      const blendedY = surface + (b.bridgeY - surface) * w;
      const y = Math.max(surface, blendedY);
      const mode = absAlong <= b.spanHalf ? 'underpass' : 'approach';
      return { y, mode, clearance: y - surface, structure: b };
    }
  }

  // 2. 連続コンクリート高架橋（両端を滑らかなコサインランプで接続）
  let bestViaduct = null;
  for (let i = 0; i < VIADUCT_META.length; i++) {
    const meta = VIADUCT_META[i];
    const { span } = meta;
    const proj = projectToPolyline(x, z, meta);
    if (proj.dist > span.corridorHalfWidth) continue;
    const edgeDist = Math.min(proj.distAlong, proj.totalLen - proj.distAlong);
    const ramp = Math.min(1, Math.max(0, edgeDist / span.rampLen));
    const liftFactor = 0.5 - 0.5 * Math.cos(ramp * Math.PI);
    const lift = span.liftHeight * liftFactor;
    if (!bestViaduct || lift > bestViaduct.clearance) {
      bestViaduct = {
        y: surface + lift,
        mode: lift > 0.8 ? 'viaduct' : 'approach',
        clearance: lift,
        structure: span,
      };
    }
  }
  if (bestViaduct) return bestViaduct;

  return { y: surface, mode: 'surface', clearance: 0, structure: null };
}

/**
 * 高架橋の橋脚位置 (x, z) が交差道路から十分なクリアランスを確保しているか判定する
 */
export function isPierClearOfRoads(x, z, span, minGap = 13.0) {
  const centers = span?.roadClearanceCenters || [];
  const gapSq = minGap * minGap;
  for (let i = 0; i < centers.length; i++) {
    const cx = centers[i][0];
    const cz = centers[i][1];
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < gapSq) return false;
  }
  return true;
}

/**
 * 列車位置群と経過時刻から踏切遮断機・警報灯の状態を算出する
 */
export function computeCrossingGateState(crossing, trainPositions, elapsed = 0, detectRadius = 145) {
  const r2 = detectRadius * detectRadius;
  let active = false;
  let nearestDist = Infinity;
  if (Array.isArray(trainPositions)) {
    for (let i = 0; i < trainPositions.length; i++) {
      const p = trainPositions[i];
      if (!p) continue;
      const dx = p.x - crossing.x;
      const dz = p.z - crossing.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) {
        active = true;
        const d = Math.sqrt(d2);
        if (d < nearestDist) nearestDist = d;
      }
    }
  }
  const phase = Math.floor(Math.max(0, elapsed) * 2.0) % 2;
  return {
    active,
    targetAngle: active ? 0.0 : 1.34,
    flashLeft: active && phase === 0,
    flashRight: active && phase === 1,
    nearestDist,
  };
}
