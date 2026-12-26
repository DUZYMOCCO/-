// 非公開試作: 工房Bの固定カメラで、既存の甲殻装甲メッシュそのものを投影し、
// 画面内で実際に見えている板のシルエット・図心・操作hitの基準を作る純粋な計算。
// 新しい装甲形状・画像・材質・保存・通信・音は持たない。入力は既存 stage の
// shellMesh / camera と、同じ車の遮蔽メッシュだけ。DOM や時計、乱数は使わない。
//
// 見え方: カメラに近い面だけを z バッファで残す。車体・車輪など同じ車の遮蔽物も
// 先に同じ投影で描くので、反対側の板や窓・ボンネットの奥に隠れた板は入らない。
// 戻り値の loops は、その見えている板の輪郭（画面に対する % 座標）。
import * as T from '../../03_field/vendor/three.module.min.js';

export const ARMOR_SILHOUETTE_VIEW = Object.freeze({
  width: 320,
  height: 200,
  aspect: 1.6,
  hintPx: 8,
  hitPx: 44,
});

const EPS = 1e-5;
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const pct = (value, total) => value / total * 100;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function isVisibleInTree(object, root) {
  let node = object;
  while (node && node !== root.parent) {
    if (node.visible === false) return false;
    if (node === root) return true;
    node = node.parent;
  }
  return true;
}

// 同じ車の中で装甲より手前になり得る既存メッシュ。接地影の透明な板は遮蔽に使わない。
// stage を書き換えず、参照だけを返す。
export function armorOccluders(stage, shellMesh = stage && stage.shellMesh) {
  const root = stage && stage.car;
  const shell = shellMesh || (stage && stage.shellMesh) || null;
  if (!root || typeof root.traverse !== 'function') return [];
  const list = [];
  root.traverse(object => {
    if (!object || object.isMesh !== true || object === shell) return;
    if (object.name === '車輪接地影') return;
    if (!object.geometry || !object.geometry.attributes || !object.geometry.attributes.position) return;
    if (!isVisibleInTree(object, root)) return;
    list.push(object);
  });
  return list;
}

function triangleSink(mesh, camera, width, height, visit) {
  const geom = mesh && mesh.geometry;
  const pos = geom && geom.attributes && geom.attributes.position;
  if (!pos || typeof pos.getX !== 'function') return 0;
  if (typeof mesh.updateWorldMatrix === 'function') mesh.updateWorldMatrix(true, false);
  if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(true);
  // projection * view * model。Three の project() と同じ行列順。
  const mvp = new T.Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(mesh.matrixWorld);
  const e = mvp.elements;
  const index = geom.index;
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);

  function projected(j) {
    const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
    const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (!(cw > EPS)) return null;
    const nx = cx / cw, ny = cy / cw, nz = cz / cw;
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return null;
    if (nz < -1 || nz > 1) return null;
    return {
      x: (nx + 1) * 0.5 * width,
      y: (1 - ny) * 0.5 * height,
      z: nz,
    };
  }

  for (let t = 0; t < triCount; t += 1) {
    const o = t * 3;
    const ia = index ? index.getX(o) : o;
    const ib = index ? index.getX(o + 1) : o + 1;
    const ic = index ? index.getX(o + 2) : o + 2;
    const a = projected(ia), b = projected(ib), c = projected(ic);
    if (!a || !b || !c) continue;
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    if (minX > maxX || minY > maxY) continue;
    const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = minY; y <= maxY; y += 1) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const w1 = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / den;
        const w2 = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / den;
        const w3 = 1 - w1 - w2;
        if (w1 < 0 || w2 < 0 || w3 < 0) continue;
        visit(y * width + x, w1 * a.z + w2 * b.z + w3 * c.z, x, y);
      }
    }
  }
  return triCount;
}

// z バッファの塗り済みセルから、外周と穴の輪郭を閉じたループとして取り出す。
// 画面座標は y 下向き。塗りセルの右側を内側に保つ向きで辺をたどる。
function traceLoops(mask, width, height) {
  const edges = [];
  const out = new Map();
  const pointKey = (x, y) => y * (width + 1) + x;
  const add = (ax, ay, bx, by) => {
    const dir = ay === by ? (bx > ax ? 0 : 2) : (by > ay ? 1 : 3); // E,S,W,N
    const edge = {ax, ay, bx, by, dir, used: false};
    const key = pointKey(ax, ay);
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(edges.length);
    edges.push(edge);
  };
  const filled = (x, y) => x >= 0 && x < width && y >= 0 && y < height && mask[y * width + x] === 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!filled(x, y)) continue;
      if (!filled(x, y - 1)) add(x, y, x + 1, y);             // 上辺 → 右
      if (!filled(x + 1, y)) add(x + 1, y, x + 1, y + 1);     // 右辺 → 下
      if (!filled(x, y + 1)) add(x + 1, y + 1, x, y + 1);     // 下辺 → 左
      if (!filled(x - 1, y)) add(x, y + 1, x, y);             // 左辺 → 上
    }
  }

  const used = new Uint8Array(edges.length);
  const loops = [];
  for (let start = 0; start < edges.length; start += 1) {
    if (used[start]) continue;
    const points = [];
    let current = start;
    let guard = 0;
    while (current !== undefined && !used[current] && guard <= edges.length + 1) {
      guard += 1;
      const edge = edges[current];
      used[current] = 1;
      if (points.length === 0) points.push({x: edge.ax, y: edge.ay});
      points.push({x: edge.bx, y: edge.by});
      const candidates = out.get(pointKey(edge.bx, edge.by)) || [];
      // 交差した角では右折を優先し、斜め接触の別ループを混ぜない。
      const preference = [(edge.dir + 1) % 4, edge.dir, (edge.dir + 3) % 4, (edge.dir + 2) % 4];
      let next;
      for (const dir of preference) {
        const hit = candidates.find(i => !used[i] && edges[i].dir === dir);
        if (hit !== undefined) { next = hit; break; }
      }
      current = next;
    }
    if (points.length < 4) continue;
    // 同じ向きの連続辺を詰める（輪郭の角だけ残す）。
    const simplified = [];
    for (let i = 0; i < points.length - 1; i += 1) {
      const prev = i === 0 ? points[points.length - 2] : points[i - 1];
      const cur = points[i];
      const next = points[i + 1];
      const collinear = (prev.x === cur.x && cur.x === next.x) ||
        (prev.y === cur.y && cur.y === next.y);
      if (!collinear) simplified.push(cur);
    }
    if (simplified.length < 3) continue;
    let twice = 0;
    for (let i = 0; i < simplified.length; i += 1) {
      const p = simplified[i], q = simplified[(i + 1) % simplified.length];
      twice += p.x * q.y - q.x * p.y;
    }
    const area = twice / 2;
    if (Math.abs(area) < 0.5) continue; // 1ピクセル未満のノイズ
    loops.push({points: simplified, areaPx: area});
  }
  loops.sort((a, b) => Math.abs(b.areaPx) - Math.abs(a.areaPx));
  return loops;
}

function loopCentroid(loop) {
  let twice = 0, cx = 0, cy = 0;
  const pts = loop.points;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const cross = p.x * q.y - q.x * p.y;
    twice += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  if (Math.abs(twice) < 1e-9) return null;
  return {x: cx / (3 * twice), y: cy / (3 * twice), area: twice / 2};
}

function pixelCentroid(mask, width, height) {
  let count = 0, sx = 0, sy = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      count += 1;
      sx += x + 0.5;
      sy += y + 0.5;
    }
  }
  if (!count) return null;
  return {count, x: sx / count, y: sy / count};
}

function nearestCovered(mask, width, height, x, y) {
  const cx = clamp(Math.floor(x), 0, width - 1);
  const cy = clamp(Math.floor(y), 0, height - 1);
  if (mask[cy * width + cx]) return {x: cx + 0.5, y: cy + 0.5, distance: 0, onPlate: true};
  let best = null;
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      if (!mask[py * width + px]) continue;
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const d2 = dx * dx + dy * dy;
      if (!best || d2 < best.d2) best = {x: px + 0.5, y: py + 0.5, d2};
    }
  }
  if (!best) return null;
  return {x: best.x, y: best.y, distance: Math.sqrt(best.d2), onPlate: false};
}

export function projectArmorSilhouette(mesh, camera, {
  occluders = [],
  width = ARMOR_SILHOUETTE_VIEW.width,
  height = ARMOR_SILHOUETTE_VIEW.height,
} = {}) {
  if (!mesh || !mesh.geometry || !camera || !camera.projectionMatrix || !camera.matrixWorldInverse) return null;
  if (!(width > 0) || !(height > 0)) return null;
  if (typeof mesh.updateWorldMatrix === 'function') mesh.updateWorldMatrix(true, false);
  if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(true);

  const depth = new Float32Array(width * height).fill(Infinity);
  const mask = new Uint8Array(width * height);
  let occluderTriangles = 0;

  // 同じ車の遮蔽物を先に奥行きへ描く。透明な接地影などは呼び出し側で除く。
  for (const occ of Array.isArray(occluders) ? occluders : []) {
    if (!occ || occ === mesh) continue;
    occluderTriangles += triangleSink(occ, camera, width, height, (cell, z) => {
      if (z < depth[cell]) depth[cell] = z;
    });
  }

  // 装甲は遮蔽物より手前の画素だけ残す。装甲同士の重なりも近い面だけが残る。
  const armorTriangles = triangleSink(mesh, camera, width, height, (cell, z) => {
    if (z < depth[cell] - 1e-6) {
      depth[cell] = z;
      mask[cell] = 1;
    }
  });

  const pc = pixelCentroid(mask, width, height);
  if (!pc) return null;
  const loopsRaw = traceLoops(mask, width, height);
  if (!loopsRaw.length) return null;

  // 面積図心は輪郭（穴は負の面積）から求める。画素図心も比較用に返す。
  let signedArea = 0, cx = 0, cy = 0;
  for (const loop of loopsRaw) {
    const c = loopCentroid(loop);
    if (!c) continue;
    signedArea += c.area;
    cx += c.area * c.x;
    cy += c.area * c.y;
  }
  const centroidX = signedArea !== 0 ? cx / signedArea : pc.x;
  const centroidY = signedArea !== 0 ? cy / signedArea : pc.y;
  const anchorPx = nearestCovered(mask, width, height, centroidX, centroidY);
  if (!anchorPx) return null;

  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }

  const loops = loopsRaw.map(loop => Object.freeze({
    hole: loop.areaPx < 0,
    areaPct: loop.areaPx / (width * height) * 100,
    points: Object.freeze(loop.points.map(p => Object.freeze({
      xPct: pct(p.x, width),
      yPct: pct(p.y, height),
    }))),
  }));

  const bounds = Object.freeze({
    leftPct: pct(minX, width),
    topPct: pct(minY, height),
    widthPct: pct(maxX + 1 - minX, width),
    heightPct: pct(maxY + 1 - minY, height),
  });
  const centroid = Object.freeze({xPct: pct(centroidX, width), yPct: pct(centroidY, height)});
  const anchor = Object.freeze({
    xPct: pct(anchorPx.x, width),
    yPct: pct(anchorPx.y, height),
    onPlate: anchorPx.onPlate === true,
    centroidDistancePx: anchorPx.distance,
    hintPx: ARMOR_SILHOUETTE_VIEW.hintPx,
    hitPx: ARMOR_SILHOUETTE_VIEW.hitPx,
  });

  return deepFreeze({
    view: {width, height, aspect: width / height},
    meshName: mesh.name || '',
    armorTriangles,
    occluderTriangles,
    coveredPixels: pc.count,
    areaPct: pc.count / (width * height) * 100,
    bounds,
    centroid,
    pixelCentroid: {xPct: pct(pc.x, width), yPct: pct(pc.y, height)},
    anchor,
    hit: {sizePx: ARMOR_SILHOUETTE_VIEW.hitPx, center: {xPct: anchor.xPct, yPct: anchor.yPct}},
    loops,
    componentCount: loops.filter(loop => !loop.hole).length,
    hintCount: 1,
  });
}
