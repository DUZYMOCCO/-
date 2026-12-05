// サイズ非依存の超軽量ローカル窓ナビ（Three.js 非依存・純関数）。
//
// zombie-tps の FlatNav はマップ全域（half*2 四方）を毎フレーム BFS するため、
// 640m（half=320）→1200m→2000m（half=1000）へ広げると計算量とメモリが面積で増える。
// ここでは「プレイヤー周囲 ±56m」だけのローカル窓（2m セル × 56 マス ＝ 3,136 セル）で BFS し、
// マップが何 m 四方でも計算量・メモリを完全に一定（O(1)）に保つ。
//
// インターフェースは FlatNav と同一（layered:false / update / dir / lineClear / reachable / free / openCells）。
// boxes は 16m の空間ハッシュで事前索引するので、free / lineClear は窓の外でも爆速で判定できる。

export const OPEN_NAV = Object.freeze({
  cell: 2.0,        // ナビのマス（m）
  windowHalf: 56,   // プレイヤー周囲の局所窓（±m）→ 112m 四方 = 3,136 セル
  hashCell: 16,     // boxes の空間ハッシュ（m）
  inflate: 0.4,     // マスの膨らませ（FlatNav と同じ当たり判定の余裕）
  minHeight: 0.5,   // これより低い箱はまたげる（FlatNav 互換）
});

const floor = Math.floor;

function hashKey(ix, iz) {
  return (ix + 32768) * 65536 + (iz + 32768);
}

/**
 * 空間ハッシュ（16m セル）で boxes を索引する。
 * @returns {{near:Function, blockedAt:Function, boxes:Array}}
 */
function buildHash(boxes, hashCell, inflate) {
  const cells = new Map();
  const solid = [];
  for (const b of boxes) {
    if (!b || !b.collide) continue;
    if (b.maxY < OPEN_NAV.minHeight) continue; // またげる低い箱はナビに入れない
    solid.push(b);
    const x0 = floor((b.minX - inflate) / hashCell);
    const x1 = floor((b.maxX + inflate) / hashCell);
    const z0 = floor((b.minZ - inflate) / hashCell);
    const z1 = floor((b.maxZ + inflate) / hashCell);
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const k = hashKey(ix, iz);
        const list = cells.get(k);
        if (list) list.push(b);
        else cells.set(k, [b]);
      }
    }
  }
  const blockedAt = (x, z) => {
    const list = cells.get(hashKey(floor(x / hashCell), floor(z / hashCell)));
    if (!list) return false;
    for (const b of list) {
      if (x > b.minX - inflate && x < b.maxX + inflate && z > b.minZ - inflate && z < b.maxZ + inflate) return true;
    }
    return false;
  };
  return { cells, solid, blockedAt };
}

/**
 * Map-size independent local-window BFS navigation.
 * @param {Array} boxes  コライダー（{minX,maxX,minY,maxY,minZ,maxZ,collide}）
 * @param {number} half  マップ半幅（m）。窓サイズには影響しない（O(1) を保証するため保持だけ）
 * @param {{cell?:number,windowHalf?:number,hashCell?:number,inflate?:number}} [options]
 */
export function createOpenWorldNav(boxes, half = 320, options = {}) {
  const cell = Math.max(0.5, Number(options.cell) || OPEN_NAV.cell);
  const windowHalf = Math.max(cell * 2, Number(options.windowHalf) || OPEN_NAV.windowHalf);
  const hashCell = Math.max(cell, Number(options.hashCell) || OPEN_NAV.hashCell);
  const inflate = Number.isFinite(options.inflate) ? options.inflate : OPEN_NAV.inflate;
  const terrain = options.terrain || null;
  const W = Math.max(2, Math.round((windowHalf * 2) / cell)); // 56 マス（2m セル）
  const N = W * W; // 3,136 セル

  const hash = buildHash(Array.isArray(boxes) ? boxes : [], hashCell, inflate);
  const blocked = new Uint8Array(N);
  const dist = new Int32Array(N).fill(-1);
  const queue = new Int32Array(N);

  let ox = 0; // 窓の原点（m、cell にスナップ）
  let oz = 0;
  let px = NaN;
  let pz = NaN;
  let seeded = false;

  const toLocal = (x, z) => {
    const gx = floor((x - ox) / cell);
    const gz = floor((z - oz) / cell);
    if (gx < 0 || gz < 0 || gx >= W || gz >= W) return -1;
    return gz * W + gx;
  };
  const cellCenterX = (i) => ox + ((i % W) + 0.5) * cell;
  const cellCenterZ = (i) => oz + (((i / W) | 0) + 0.5) * cell;

  // 窓の blocked を作り直す（空間ハッシュのセルを走査して該当マスだけ立てる）
  function rebuildWindow() {
    blocked.fill(0);
    const x0 = floor(ox / hashCell), x1 = floor((ox + W * cell) / hashCell);
    const z0 = floor(oz / hashCell), z1 = floor((oz + W * cell) / hashCell);
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const list = hash.cells.get(hashKey(ix, iz));
        if (!list) continue;
        for (const b of list) {
          const gx0 = Math.max(0, floor((b.minX - inflate - ox) / cell));
          const gx1 = Math.min(W - 1, floor((b.maxX + inflate - ox) / cell));
          const gz0 = Math.max(0, floor((b.minZ - inflate - oz) / cell));
          const gz1 = Math.min(W - 1, floor((b.maxZ + inflate - oz) / cell));
          if (gx1 < gx0 || gz1 < gz0) continue;
          for (let gz = gz0; gz <= gz1; gz++) {
            const cz = oz + (gz + 0.5) * cell;
            if (cz <= b.minZ - inflate || cz >= b.maxZ + inflate) continue;
            const row = gz * W;
            for (let gx = gx0; gx <= gx1; gx++) {
              const cx = ox + (gx + 0.5) * cell;
              if (cx <= b.minX - inflate || cx >= b.maxX + inflate) continue;
              blocked[row + gx] = 1;
            }
          }
        }
      }
    }
    if (terrain?.isCliff) {
      for (let gz = 0; gz < W; gz++) {
        const cz = oz + (gz + 0.5) * cell;
        const row = gz * W;
        for (let gx = 0; gx < W; gx++) {
          if (blocked[row + gx]) continue;
          const cx = ox + (gx + 0.5) * cell;
          if (terrain.isCliff(cx, cz)) blocked[row + gx] = 1;
        }
      }
    }
    seeded = true;
  }

  // 局所 BFS（8方向・角はすり抜けない）。プレイヤーのマスから全セルへの距離を出す。
  function bfs(start) {
    dist.fill(-1);
    if (start < 0) return;
    let head = 0, tail = 0;
    dist[start] = 0;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++];
      const d = dist[i] + 1;
      const gx = i % W, gz = (i / W) | 0;
      for (let oz2 = -1; oz2 <= 1; oz2++) {
        const nz = gz + oz2;
        if (nz < 0 || nz >= W) continue;
        for (let ox2 = -1; ox2 <= 1; ox2++) {
          if (!ox2 && !oz2) continue;
          const nx = gx + ox2;
          if (nx < 0 || nx >= W) continue;
          const j = nz * W + nx;
          if (blocked[j] || dist[j] >= 0) continue;
          if (ox2 && oz2 && (blocked[gz * W + nx] || blocked[nz * W + gx])) continue; // 角
          dist[j] = d;
          queue[tail++] = j;
        }
      }
    }
  }

  function ensureWindow(x, z) {
    const nox = floor((x - windowHalf) / cell) * cell;
    const noz = floor((z - windowHalf) / cell) * cell;
    if (seeded && nox === ox && noz === oz) return false;
    ox = nox; oz = noz;
    seeded = false;
    rebuildWindow();
    return true;
  }

  const api = {
    layered: false,
    cell,
    windowHalf,
    half,
    size: W,
    boxes: hash.solid,

    // プレイヤー位置から流れ場を作り直す（窓がずれたときだけ箱を貼り直す）
    update(x, y, z) {
      const pxp = Number.isFinite(x) ? x : 0;
      const pzp = Number.isFinite(z) ? z : 0;
      if (!seeded || pxp !== px || pzp !== pz) {
        ensureWindow(pxp, pzp);
        px = pxp; pz = pzp;
      }
      const start = toLocal(pxp, pzp);
      if (start >= 0 && !blocked[start]) {
        bfs(start);
      } else {
        // 壁の中／窓の外: 近傍の空きマスから BFS する（埋もれても動けるように）
        bfs(nearestOpen(start, pxp, pzp));
      }
    },

    /** プレイヤーへ近づく次の1歩（単位ベクトル）。窓の外・到達不能なら null（FlatNav 互換）。 */
    dir(x, y, z) {
      const i = toLocal(x, z);
      if (i >= 0 && dist[i] >= 0) {
        const gx = i % W, gz = (i / W) | 0;
        let best = dist[i], bx = 0, bz = 0;
        for (let oz2 = -1; oz2 <= 1; oz2++) {
          const nz = gz + oz2;
          if (nz < 0 || nz >= W) continue;
          for (let ox2 = -1; ox2 <= 1; ox2++) {
            if (!ox2 && !oz2) continue;
            const nx = gx + ox2;
            if (nx < 0 || nx >= W) continue;
            const d = dist[nz * W + nx];
            if (d >= 0 && d < best) { best = d; bx = ox2; bz = oz2; }
          }
        }
        if (bx || bz) {
          const tx = ox + (gx + bx + 0.5) * cell - x;
          const tz = oz + (gz + bz + 0.5) * cell - z;
          const len = Math.hypot(tx, tz) || 1;
          return { x: tx / len, z: tz / len, y: 0 };
        }
      }
      // 窓の外・到達不能: null（ホストは null のとき目的地方向へ直進する＝FlatNav と同じ挙動）
      return null;
    },

    lineClear(x0, y0, z0, x1, y1, z1) {
      const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (cell * 0.5));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        if (hash.blockedAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
      }
      if (terrain?.lineClear && !terrain.lineClear(x0, y0, z0, x1, y1, z1)) return false;
      return true;
    },

    /**
     * FlatNav 互換のため常に false。ホストの game.js は「reachable=false なら
     * 箱の上へよじ登る/回り込む」分岐に使っており、ここで true を返すと
     * 車や瓦礫への乗り上げ挙動が変わってしまう（挙動そのものは dir/free が担う）。
     */
    reachable() { return false; },

    /** 立てる場所か。窓の外は空間ハッシュの遮蔽判定だけを使う（スポーン判定の互換）。 */
    free(x, y, z) {
      if (hash.blockedAt(x, z)) return false;
      const i = toLocal(x, z);
      if (i < 0) return true;
      return dist[i] >= 0;
    },

    /** プレイヤー周囲の広い空きマス（周囲8マスも空き）。[x,z,y] の配列。 */
    openCells(limit = half - 3) {
      const out = [];
      const lim = Number.isFinite(limit) ? limit : half - 3;
      for (let i = 0; i < N; i++) {
        if (blocked[i] || dist[i] < 0) continue;
        const gx = i % W, gz = (i / W) | 0;
        if (gx < 1 || gz < 1 || gx >= W - 1 || gz >= W - 1) continue;
        if ((gx & 1) || (gz & 1)) continue; // まばらに（数をへらす）
        let ok = true;
        for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (blocked[i + dz * W + dx]) { ok = false; break; }
        }
        if (!ok) continue;
        const x = cellCenterX(i), z = cellCenterZ(i);
        if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
        out.push([x, z, terrain ? terrain.heightAt(x, z) : 0]);
      }
      return out;
    },

    distAt(x, y, z) {
      const i = toLocal(x, z);
      return i < 0 ? -1 : dist[i];
    },
  };

  function nearestOpen(start, x, z) {
    if (start >= 0 && !blocked[start]) return start;
    // 窓内の空きマスを渦巻き状に探す（最大 8m ぶん）
    const r = Math.ceil(8 / cell);
    const gx0 = Math.min(W - 1, Math.max(0, floor((x - ox) / cell)));
    const gz0 = Math.min(W - 1, Math.max(0, floor((z - oz) / cell)));
    let best = -1, bestD = Infinity;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const nx = gx0 + dx, nz = gz0 + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
      const i = nz * W + nx;
      if (blocked[i]) continue;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  return api;
}
