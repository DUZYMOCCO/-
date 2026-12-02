// 廃墟ビル内部の「屋内度」と間接光ベイク。Three.js 非依存の純関数。
//
// ruin_buildings.mjs が返す各棟の openigs（入口・窓帯）/ floors / top / interior から、
// 任意点の屋内度 indoor (0..1) と、灯りからの照り返し aBounce(vec3) を CPU で求める。
// environment_surfaces.mjs が頂点属性として焼き込み、actor_scene.mjs が人物の明るさに使う。

export const RUIN_WALL = 0.4;
const LAMP_COLOR = Object.freeze([1.0, 0.843, 0.635]); // 0xffd7a2
const BOUNCE_COLOR = Object.freeze([0.549, 0.498, 0.416]); // 0x8c7f6a の床照り返し

const smoothstep = (t) => t * t * (3 - 2 * t);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// 壁面の内側の頂点（内壁の面）も屋内に入れるため、内側矩形を壁厚の半分だけ外へ広げる。
const RECT_PAD = 0.2;

function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const length2 = dx * dx + dz * dz;
  const t = length2 > 1e-9 ? clamp(((px - ax) * dx + (pz - az) * dz) / length2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** 棟の開口一覧（{ax,az,bx,bz,y0,y1} の配列）。未定義なら空。 */
export function ruinOpenings(ruin) {
  return Array.isArray(ruin?.openings) ? ruin.openings : [];
}

/** 点から最も近い開口までの 3D 距離（開口 y 帯の外は縦方向も距離に含める）。 */
export function openingClearance(ruin, x, y, z) {
  let best = Infinity;
  for (const o of ruinOpenings(ruin)) {
    const horizontal = segmentDistance(x, z, o.ax, o.az, o.bx, o.bz);
    const vertical = y < o.y0 ? o.y0 - y : y > o.y1 ? y - o.y1 : 0;
    const distance = Math.hypot(horizontal, vertical);
    if (distance < best) best = distance;
  }
  return best;
}

function interiorRect(ruin) {
  const r = ruin?.interior;
  if (!r) return null;
  return { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 };
}

/**
 * 1棟ぶんの屋内度。外壁の外側と屋上は 0、内側は最寄りの開口からの距離 0..4m で
 * 0.35 -> 1.0 へ滑らかに上がる。
 */
export function ruinIndoorFactor(ruin, x, y, z) {
  const rect = interiorRect(ruin);
  if (!rect) return 0;
  const top = Number.isFinite(ruin.top) ? ruin.top : (ruin.height ?? 0) - 0.2;
  if (y < 0.02 || y >= top - 0.02) return 0; // 地面より下・屋上スラブより上
  if (x <= rect.x0 - RECT_PAD || x >= rect.x1 + RECT_PAD
    || z <= rect.z0 - RECT_PAD || z >= rect.z1 + RECT_PAD) return 0;
  const clearance = openingClearance(ruin, x, y, z);
  if (!Number.isFinite(clearance)) return 1;
  return 0.35 + 0.65 * smoothstep(clamp(clearance / 4, 0, 1));
}

/** 全棟のうち最大の屋内度（棟の外は 0）。 */
export function indoorFactor(ruins, x, y, z) {
  if (!Array.isArray(ruins) || !ruins.length) return 0;
  let best = 0;
  for (const ruin of ruins) {
    const value = ruinIndoorFactor(ruin, x, y, z);
    if (value > best) best = value;
  }
  return best;
}

/** 屋内度が最大になる棟（無ければ null）。間接光ベイクの対象選びに使う。 */
export function dominantRuin(ruins, x, y, z) {
  let best = null, bestFactor = 0;
  for (const ruin of ruins ?? []) {
    const value = ruinIndoorFactor(ruin, x, y, z);
    if (value > bestFactor) { best = ruin; bestFactor = value; }
  }
  return best ? { ruin: best, factor: bestFactor } : null;
}

/** 天井灯の中心座標一覧（ruin_buildings の ceilingLamps が置いたもの）。 */
export function ruinLampSources(ruin) {
  return Array.isArray(ruin?.lamps) ? ruin.lamps : [];
}

/** 入隅（壁・床・天井の取り合い）から 0.6m 以内を 0.65 倍にする簡易AO。 */
function cornerShade(ruin, x, y, z, ny) {
  const rect = interiorRect(ruin);
  if (!rect) return 1;
  let slabGap = Infinity;
  for (const floor of ruin.floors ?? [0]) slabGap = Math.min(slabGap, Math.abs(y - floor));
  if (Number.isFinite(ruin.top)) slabGap = Math.min(slabGap, Math.abs(ruin.top - y));
  // 壁面の頂点は壁からの距離が常に 0 なので、上下（床・天井）だけで暗くする。
  let gap = slabGap;
  if (Math.abs(ny) > 0.5) {
    const wallGap = Math.min(x - rect.x0, rect.x1 - x, z - rect.z0, rect.z1 - z);
    gap = Math.min(slabGap, wallGap);
  }
  gap = Math.max(0, gap);
  if (gap >= 0.6) return 1;
  return 0.65 + 0.35 * smoothstep(gap / 0.6);
}

/** 灯具からの暖色の照り返し。下向き面（天井）にも床からの照り返しを足す。 */
function bounceFor(ruin, x, y, z, nx, ny, nz, indoor) {
  if (indoor <= 0) return [0, 0, 0];
  let lamp = 0;
  for (const source of ruinLampSources(ruin)) {
    const lx = source.x - x, ly = source.y - y, lz = source.z - z;
    const distance2 = lx * lx + ly * ly + lz * lz;
    const distance = Math.sqrt(distance2);
    if (distance < 1e-4) continue;
    const facing = (nx * lx + ny * ly + nz * lz) / distance;
    if (facing <= 0) continue;
    lamp += facing / (1 + distance2 * 0.35);
  }
  lamp = Math.min(lamp, 0.62);
  const down = Math.max(0, -ny);
  const ao = cornerShade(ruin, x, y, z, ny);
  // 天井（下向き面）には床からの照り返しを多めに足し、焦げ茶一色にしない。
  const floorLift = 0.10 + 0.36 * down;
  return [
    (LAMP_COLOR[0] * lamp + BOUNCE_COLOR[0] * floorLift) * ao,
    (LAMP_COLOR[1] * lamp + BOUNCE_COLOR[1] * floorLift) * ao,
    (LAMP_COLOR[2] * lamp + BOUNCE_COLOR[2] * floorLift) * ao,
  ];
}

/**
 * 頂点ベイク。positions / normals は同一要素数の flat 配列。
 * どの頂点も屋内でなければ null（属性を付けない＝屋外は完全に従来どおり）。
 */
export function bakeInteriorAttributes(ruins, positions, normals) {
  if (!Array.isArray(ruins) || !ruins.length) return null;
  const count = (positions?.length ?? 0) / 3;
  if (!count) return null;
  const indoor = new Float32Array(count);
  const bounce = new Float32Array(count * 3);
  let touched = false;
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const hit = dominantRuin(ruins, x, y, z);
    if (!hit) continue;
    indoor[i] = hit.factor;
    const [r, g, b] = bounceFor(hit.ruin, x, y, z, normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2], hit.factor);
    bounce[i * 3] = r; bounce[i * 3 + 1] = g; bounce[i * 3 + 2] = b;
    touched = true;
  }
  return touched ? { indoor, bounce } : null;
}

/** 棟の矩形（内側の床面積）。光だまりの配置に使う。 */
export function ruinInteriorRect(ruin) {
  return interiorRect(ruin);
}
