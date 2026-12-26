// 非公開・独立試作「秋の実物GLB並木（運転視点）」の DOM / WebGL / Three 非依存コア。
// 読み取り専用の Astra 6.2 実物 GLB（verified-glb の 4 ファイル）を、既存 .167 紅葉の道（朱と青）と
// 既存 .166 黄金のイチョウ並木の運転視点へ置くための、配置・LOD・負荷・読込状態だけを持つ。
// 描画・イベント購読・ファイル読込そのものは docs/astra-trees-drive.js が持つ。
//
// - 近景 near LOD（*.game.glb）は各入口で最大 2 本。その次の中景に *.mid.glb を 4 本だけ。
//   遠景は GLB を複製せず、既存の手続きの並木（紅葉の冠 / イチョウの紡錘）をそのまま残す。
// - 置く場所は既存の木の幹位置と同じ。向きは ±8° 以内の小さなヨー、スケールは小さなゆらぎだけ。
// - 4 ファイルを毎フレーム読むことはしない。1 入口で使うのは 2 ファイル（game と mid）だけ。
export const ASTRA_TREE_MASTERS = Object.freeze({
  version: 'Astra 6.2',
  source: 'MetalTank_TreeSource_20261225/verified-glb',
  nearMaxPerEntry: 2,
  midPerEntry: 4,
  atlas: Object.freeze({width: 1024, height: 1024, format: 'PNG RGBA（GLB 内蔵・外部画像なし）'}),
  assets: Object.freeze({
    mapleGame: Object.freeze({
      key: 'mapleGame', species: 'maple', lod: 'near', file: 'Maple.game.glb',
      path: './assets/astra-trees/Maple.game.glb', bytes: 2033080, sha256: '6241595502ad8cc109de3101f6ec0d0987b160998ecaa1281a7818691b2c065e',
      meshes: 2, nodes: Object.freeze(['Maple • boughs', 'Maple • leaves']),
      triangles: 41672, vertices: 35544, height: 8.7683, crownRadiusX: Object.freeze([5.59, 7.04]), crownRadiusZ: Object.freeze([5.94, 7.08]),
      leafMinY: 1.556, atlasMeanSrgb: Object.freeze([0.86, 0.21, 0.12]), emissiveFactor: 0.54, alphaCutoff: 0.43,
    }),
    mapleMid: Object.freeze({
      key: 'mapleMid', species: 'maple', lod: 'mid', file: 'Maple.mid.glb',
      path: './assets/astra-trees/Maple.mid.glb', bytes: 1203740, sha256: 'c3968535096b668ecd53641e65b845d761e74dc2d9d32fe8db5c6c69cdf7a233',
      meshes: 2, nodes: Object.freeze(['Maple • boughs', 'Maple • leaves']),
      triangles: 12764, vertices: 15542, height: 8.7683, crownRadiusX: Object.freeze([5.59, 7.04]), crownRadiusZ: Object.freeze([5.94, 7.08]),
      leafMinY: 1.556, atlasMeanSrgb: Object.freeze([0.86, 0.21, 0.12]), emissiveFactor: 0.54, alphaCutoff: 0.43,
    }),
    ginkgoGame: Object.freeze({
      key: 'ginkgoGame', species: 'ginkgo', lod: 'near', file: 'Ginkgo.game.glb',
      path: './assets/astra-trees/Ginkgo.game.glb', bytes: 2624184, sha256: '2d53153be98644d874f15b90d4da71575dc27d78194c7513935233d5dc906315',
      meshes: 2, nodes: Object.freeze(['Ginkgo • boughs', 'Ginkgo • leaves']),
      triangles: 60522, vertices: 51732, height: 13.9212, crownRadiusX: Object.freeze([4.52, 5.58]), crownRadiusZ: Object.freeze([4.60, 4.81]),
      leafMinY: 2.055, atlasMeanSrgb: Object.freeze([0.97, 0.79, 0.29]), emissiveFactor: 0.64, alphaCutoff: 0.43,
    }),
    ginkgoMid: Object.freeze({
      key: 'ginkgoMid', species: 'ginkgo', lod: 'mid', file: 'Ginkgo.mid.glb',
      path: './assets/astra-trees/Ginkgo.mid.glb', bytes: 1418096, sha256: '9fa5a27e25045c62980688ba389a4ec038419c2be77f72c3c22c9bbfcd089eea',
      meshes: 2, nodes: Object.freeze(['Ginkgo • boughs', 'Ginkgo • leaves']),
      triangles: 18516, vertices: 22622, height: 13.9212, crownRadiusX: Object.freeze([4.52, 5.58]), crownRadiusZ: Object.freeze([4.60, 4.81]),
      leafMinY: 2.055, atlasMeanSrgb: Object.freeze([0.97, 0.79, 0.29]), emissiveFactor: 0.64, alphaCutoff: 0.43,
    }),
  }),
});

// 既存の紅葉の道（.167 朱と青）へ置くときの条件。
// 樹冠が横に広い実物の楓なので、既存の木と同じ幹位置のうち幹が道から十分離れた木（|u| >= 8.6m）だけを使う。
// スケールは「低い枝葉（木の上の高さ 2.5m 以下）が車の最大車線端（|u|=3.2 + 車体半幅 1.82m）＋余白から
// はみ出さない」ように、実物 GLB の高さ別の張り出し表（GLB 頂点の実測・道の向きのずれ ±18° 込み）から
// 逆算する。スケールは木ごとに少し（0.96〜1.0 倍）だけゆらす。
export const MAPLE_REAL = Object.freeze({
  kind: 'maple', label: '紅葉の道・実物GLB',
  minVerge: 8.6,           // 既存の木の |u|（m）
  carEnvelope: 5.02,       // 車線端 3.2m + 既存車両の半幅 1.82m
  clearanceMargin: 0.25,
  lowCanopyTop: 2.5,       // 低い枝葉とみなす高さ（m）
  // [この生の高さ(m)以下での最大張り出し(m), ...]。GLB の枝葉と幹の頂点から測った上限。
  reachSteps: Object.freeze([[1.5, 0.75], [1.75, 5.28], [2.25, 5.54], [2.75, 6.40], [4.75, 6.54], [6.25, 7.10], [8.0, 7.25]]),
  heightMin: 4.4, heightMax: 8.6,   // 既存の楓の高さの範囲
  scaleMin: 0.50, scaleMax: 0.80,
  scaleVariation: Object.freeze([0.96, 1.0]),
  yawPatternDeg: Object.freeze([-8, -4, 0, 4, 8]),
  visibleNdcLimit: 0.95,
  nearPerSide: 1, midPerSide: 2,
  nearAsset: 'mapleGame', midAsset: 'mapleMid',
});

// 生の高さ rawTop 以下の枝葉が幹から横へ張り出す最大距離（GLB 実測の累積上限）。
export function mapleReachUpTo(rawTop) {
  const steps = MAPLE_REAL.reachSteps;
  let reach = steps[0][1];
  for (const [top, value] of steps) { if (rawTop >= top) reach = value; else break; }
  return reach;
}

// |u| の木に置ける最大スケール（低い枝葉を車の通り道＋余白の外に保つ）。置けないときは null。
export function fitMapleScale(u, config = MAPLE_REAL) {
  const allowed = Math.abs(num(u)) - config.carEnvelope - config.clearanceMargin;
  if (!(allowed > 0)) return null;
  for (let s = config.scaleMax; s >= config.scaleMin - 1e-9; s -= 0.005) {
    if (s * mapleReachUpTo(config.lowCanopyTop / s) <= allowed + 1e-9) return round4(s);
  }
  return null;
}

// 既存の黄金のイチョウ並木（.166）へ置くときの条件。
// イチョウの GLB は生の高さ 13.92m（既存の 12.4〜14.6m とほぼ同じ）。道からの余白を残すため
// 0.86 倍前後（高さ 11.6〜12.3m）に置き、向きは ±8° の小さなヨーだけを変える。
export const GINKGO_REAL = Object.freeze({
  kind: 'ginkgo', label: '黄金のイチョウ並木・実物GLB',
  minAbsX: 7.0,
  baseScale: 0.86, scaleClamp: Object.freeze([0.80, 0.90]),
  scaleVariation: Object.freeze([0.97, 1.025]),
  yawPatternDeg: Object.freeze([-8, -4, 0, 4, 8]),
  visibleNdcLimit: 0.95,
  nearPerSide: 1, midPerSide: 2,
  nearAsset: 'ginkgoGame', midAsset: 'ginkgoMid',
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
const unit = seed => {
  let a = (Number(seed) >>> 0) || 0;
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const round4 = v => Math.round(v * 1e4) / 1e4;

// ヨーは木の ID だけで決まる ±8° 以内の小さなゆれ。乱数・時刻・毎フレームの計算は使わない。
export function astraYawDeg(id, config) {
  const p = config.yawPatternDeg;
  return p[Math.abs(Math.trunc(num(id))) % p.length];
}

// 既存の通常運転視点（position / target / fov[縦]）へ点を投影する純関数（NDC と奥行き）。
export function projectToNdc(pose, point, aspect = 16 / 9) {
  if (!pose || !pose.position || !pose.target) return null;
  const [cx, cy, cz] = pose.position;
  let fx = pose.target[0] - cx, fy = pose.target[1] - cy, fz = pose.target[2] - cz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = fz, rz = -fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx;    // up = forward × right
  const dx = point[0] - cx, dy = point[1] - cy, dz = point[2] - cz;
  const depth = dx * fx + dy * fy + dz * fz;
  if (!(depth > 1e-3)) return null;
  const xr = dx * rx + dz * rz;
  const yr = dx * ux + dy * uy + dz * uz;
  const tv = Math.tan(num(pose.fov, 56) * Math.PI / 360);
  const th = tv * num(aspect, 16 / 9);
  return {x: xr / (depth * th), y: yr / (depth * tv), depth};
}

// ---- 配置計画（既存の木を置き換える：同じ幹位置・同じ本数） ---------------------------------

function buildSlot(config, tree, {slot, assetKey, scale, x, y, z, depth}) {
  const asset = ASTRA_TREE_MASTERS.assets[assetKey];
  const yawDeg = astraYawDeg(tree.id, config);
  const s = round4(scale);
  return Object.freeze({
    species: config.kind, slot, asset: assetKey, lod: asset.lod, treeId: tree.id, side: tree.side,
    x: round4(x), y: round4(y), z: round4(z), depth: round4(depth),
    yawDeg, yaw: Math.round(yawDeg * Math.PI / 180 * 1e6) / 1e6,
    scale: s, height: round4(asset.height * s),
  });
}

function planOf(config, nearSlots, midSlots, extra = {}) {
  const slots = Object.freeze([...nearSlots, ...midSlots]);
  const near = Object.freeze(nearSlots), mid = Object.freeze(midSlots);
  const hiddenTreeIds = Object.freeze([...new Set(slots.map(s => s.treeId))].sort((a, b) => a - b));
  return Object.freeze({
    kind: config.kind, label: config.label, nearMax: config.nearPerSide * 2, slots, near, mid,
    hiddenTreeIds, far: Object.freeze([]),
    files: Object.freeze([config.nearAsset, config.midAsset]),
    ...extra,
  });
}

// 既存の楓（scarlet-maple-core の buildTrees）を実物 GLB に置き換える計画。
// trees: [{id, side, t, u, height, groundY, ...}] / roadPoint(t,u) は既存の純関数。
export function planMapleReplacements(trees, {pose, aspect = 16 / 9, roadPoint, config = MAPLE_REAL} = {}) {
  if (typeof roadPoint !== 'function') throw new TypeError('roadPoint(t, u) が必要です');
  const candidates = [];
  for (const tr of trees) {
    if (Math.abs(num(tr.u)) < config.minVerge) continue;
    if (fitMapleScale(tr.u, config) === null) continue;
    const p = roadPoint(tr.t, tr.u);
    const x = p[0], z = p[2], groundY = num(tr.groundY, num(p[1], 0));
    const ndc = projectToNdc(pose, [x, groundY + num(tr.height, 6) * 0.55, z], aspect);
    if (!ndc || Math.abs(ndc.x) > config.visibleNdcLimit || Math.abs(ndc.y) > 1.25) continue;
    candidates.push({tr, x, z, groundY, depth: ndc.depth});
  }
  const sides = [-1, 1];
  const nearTrees = [], midTrees = [];
  for (const side of sides) {
    const row = candidates.filter(c => c.tr.side === side).sort((a, b) => a.depth - b.depth);
    nearTrees.push(...row.slice(0, config.nearPerSide));
    midTrees.push(...row.slice(config.nearPerSide, config.nearPerSide + config.midPerSide));
  }
  const mapleScale = tree => {
    const fit = fitMapleScale(tree.u, config) ?? config.scaleMin;
    const [lo, hi] = config.scaleVariation;
    const vary = lo + (hi - lo) * unit(((num(tree.id) + 1) * 0x9E3779B1) ^ 0x61737472);
    // 高さが既存の楓の範囲（4.4〜8.6m）に収まるよう軽く丸める（通常はそのまま）。
    const h = ASTRA_TREE_MASTERS.assets[config.nearAsset].height;
    return clamp(fit * vary, config.heightMin / h, config.heightMax / h);
  };
  const toSlot = (c, slot, assetKey) => buildSlot(config, c.tr, {
    slot, assetKey, scale: mapleScale(c.tr), x: c.x, y: c.groundY, z: c.z, depth: c.depth,
  });
  const nearSlots = nearTrees.map(c => toSlot(c, 'near', config.nearAsset));
  const midSlots = midTrees.map(c => toSlot(c, 'mid', config.midAsset));
  return planOf(config, nearSlots, midSlots);
}

// 既存のイチョウ（ginkgo-avenue-core の ginkgoTrees）を実物 GLB に置き換える計画。
// 候補は既存の近景 LOD（distance <= 80m）の木だけ。遠景の紡錘・中景の塊はそのまま残す。
export function planGinkgoReplacements(trees, {pose, aspect = 16 / 9, config = GINKGO_REAL} = {}) {
  const candidates = [];
  for (const tr of trees) {
    if (tr.lod && tr.lod !== 'near') continue;
    if (Math.abs(num(tr.x)) < config.minAbsX) continue;
    const ndc = projectToNdc(pose, [tr.x, num(tr.groundY, 0), tr.z], aspect);
    if (!ndc || Math.abs(ndc.x) > config.visibleNdcLimit || Math.abs(ndc.y) > 1.05) continue;
    candidates.push({tr, x: tr.x, z: tr.z, groundY: num(tr.groundY, 0), depth: ndc.depth});
  }
  const sides = [-1, 1];
  const nearTrees = [], midTrees = [];
  for (const side of sides) {
    const row = candidates.filter(c => c.tr.side === side).sort((a, b) => a.depth - b.depth);
    nearTrees.push(...row.slice(0, config.nearPerSide));
    midTrees.push(...row.slice(config.nearPerSide, config.nearPerSide + config.midPerSide));
  }
  const ginkgoScale = tree => {
    const [lo, hi] = config.scaleVariation;
    const vary = lo + (hi - lo) * unit(((num(tree.id) + 1) * 0x85EBCA6B) ^ 0x67696E6B);
    return clamp(config.baseScale * vary, config.scaleClamp[0], config.scaleClamp[1]);
  };
  const toSlot = (c, slot, assetKey) => buildSlot(config, c.tr, {
    slot, assetKey, scale: ginkgoScale(c.tr), x: c.x, y: c.groundY, z: c.z, depth: c.depth,
  });
  const nearSlots = nearTrees.map(c => toSlot(c, 'near', config.nearAsset));
  const midSlots = midTrees.map(c => toSlot(c, 'mid', config.midAsset));
  return planOf(config, nearSlots, midSlots);
}

// 負荷の見積り（実ファイルから測った三角形数・頂点数・ドローコールを使う）。
export function planBudget(plan) {
  const assets = ASTRA_TREE_MASTERS.assets;
  const sum = slots => slots.reduce((acc, s) => {
    const a = assets[s.asset];
    acc.triangles += a.triangles; acc.vertices += a.vertices; acc.meshes += a.meshes; acc.instances += 1;
    return acc;
  }, {triangles: 0, vertices: 0, meshes: 0, instances: 0});
  const near = sum(plan.near), mid = sum(plan.mid);
  const total = {triangles: near.triangles + mid.triangles, vertices: near.vertices + mid.vertices, meshes: near.meshes + mid.meshes, instances: near.instances + mid.instances};
  return Object.freeze({
    kind: plan.kind, nearTrees: plan.near.length, midTrees: plan.mid.length, farGlbTrees: 0,
    near: Object.freeze(near), mid: Object.freeze(mid), total: Object.freeze(total),
    drawCalls: total.meshes, files: plan.files.length, fileKeys: plan.files,
    geometryCopies: total.instances, uniqueGeometriesPerAsset: 1,
  });
}

// 実物 GLB の葉の色（sRGB 平均）・emissive 係数・照明 irradiance（線形）から、Three の
// MeshStandard/Physical 相当（拡散 albedo*E/π + emissive albedo*係数）で見え方を概算する。
// 描画ではなく、写真の「朱と青」「輝く黄金」が濁らないことを数値で確かめるための純関数。
export function estimateLeafSrgb(atlasSrgb, emissiveFactor, irradiance) {
  const lin = v => (v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const srgb = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.min(1, v), 1 / 2.4) - 0.055);
  const out = atlasSrgb.map((c, i) => {
    const albedo = lin(c);
    const lit = albedo * num(irradiance[i], 0) / Math.PI + albedo * num(emissiveFactor, 0);
    return {linear: lit, srgb: srgb(lit)};
  });
  const [r, g, b] = out.map(o => o.srgb);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hue = 0;
  if (d > 1e-6) {
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60; if (hue < 0) hue += 360;
  }
  const sat = max <= 1e-6 ? 0 : d / max;
  return Object.freeze({r, g, b, hue, sat, value: max, linear: Object.freeze(out.map(o => o.linear))});
}

// ---- 読み込みの状態（idle → loading → loaded / failed、reload、dispose） --------------------
export const ASTRA_NOTE = Object.freeze({
  maple: Object.freeze({
    loading: '実物の楓を読み込んでいます…',
    failed: '実物の楓を読み込めませんでした。これまでの楓で続けます。',
  }),
  ginkgo: Object.freeze({
    loading: '実物のイチョウを読み込んでいます…',
    failed: '実物のイチョウを読み込めませんでした。これまでのイチョウで続けます。',
  }),
});

export function astraNote(kind, state) {
  const table = ASTRA_NOTE[kind];
  if (!table) return '';
  if (state === 'loading') return table.loading;
  if (state === 'failed') return table.failed;
  return '';
}

// 1 つの入口で使う 2 ファイル（*.game.glb と *.mid.glb）を 1 回だけ読む。
// - start() は何度呼んでも同じ Promise（同じ読込）を返し、onApply は 1 回だけ。
// - 失敗（どちらかの読込が拒否）では onApply を呼ばない = 既存の手続きの木がそのまま残る。
// - 完了前に reload()/dispose() されたら、遅れて届いた結果は適用しない。
// - 描画ループから呼ぶ処理は無い（毎フレーム読込をしない）。
export function createAstraLoadSession({plan, loadAsset, onApply = () => {}, onFail = () => {}, onStateChange = () => {}} = {}) {
  if (!plan || !Array.isArray(plan.slots)) throw new TypeError('plan が必要です');
  if (typeof loadAsset !== 'function') throw new TypeError('loadAsset(assetKey) が必要です');
  let state = 'idle', disposed = false, promise = null, generation = 0, applyCount = 0, failCount = 0, loadCount = 0, error = null, result = null, applied = false;
  const emit = detail => { try { onStateChange({state, note: astraNote(plan.kind, state), ...detail}); } catch {} };
  const setState = (next, detail = {}) => { state = next; emit(detail); };

  function start() {
    if (disposed) return Promise.resolve({state: 'disposed'});
    if (promise) return promise;
    const gen = ++generation;
    setState('loading');
    const files = [...new Set(plan.files)];
    const calls = files.map(key => { loadCount++; return Promise.resolve().then(() => loadAsset(key, ASTRA_TREE_MASTERS.assets[key])); });
    const p = Promise.all(calls).then(list => {
      if (disposed || gen !== generation) return {state, cancelled: true};
      const loaded = {};
      files.forEach((key, i) => { loaded[key] = list[i]; });
      try {
        onApply(loaded, plan);
        applied = true; applyCount++; result = loaded; error = null;
        setState('loaded', {files});
        return {state: 'loaded'};
      } catch (e) {
        error = e; failCount++;
        setState('failed', {error: e});
        try { onFail(e); } catch {}
        return {state: 'failed', error: e};
      }
    }, e => {
      if (disposed || gen !== generation) return {state, cancelled: true};
      error = e; failCount++;
      setState('failed', {error: e});
      try { onFail(e); } catch {}
      return {state: 'failed', error: e};
    });
    promise = p;
    return p;
  }

  // 再読込：状態を idle に戻し、同じ 2 ファイルをもう一度読み直す（古い結果は無視）。
  function reload() {
    if (disposed) return Promise.resolve({state: 'disposed'});
    generation++;
    promise = null; applied = false; error = null;
    setState('idle');
    return start();
  }

  function dispose() {
    if (disposed) return;
    disposed = true; generation++;
    state = 'disposed';
    emit({});
  }

  const snapshot = () => ({
    kind: plan.kind, state, note: astraNote(plan.kind, state), applied, disposed,
    loads: loadCount, applyCount, failCount, error: error ? String(error.message || error) : null,
    files: plan.files.length, appliedFiles: result ? Object.keys(result) : [],
  });
  return {
    plan, start, reload, dispose, snapshot,
    get state() { return state; }, get applied() { return applied; }, get disposed() { return disposed; },
    get loads() { return loadCount; }, get applyCount() { return applyCount; }, get failCount() { return failCount; },
  };
}
