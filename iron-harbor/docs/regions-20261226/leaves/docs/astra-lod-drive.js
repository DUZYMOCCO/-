// 非公開・独立試作「秋の実物GLB並木・移動LOD統合（夜間検証 .202）」の Three 側の結線。
// .184 の既存起動（startBlueMapleDrive / startGinkgoAvenue）と、r170 のローカル GLTFLoader を
// 使う既存の読み込み役（createAstraAssetLoader / createAstraLoadSession）だけをそのまま借りる。
// .201/.202 では木 5（左）が画面に映っている間ずっと、既存 mapleMid GLB を持ち上げた局所パッチ
// （patch ロール）で同形を保つ。旧木の幹は残し、冠と枝だけを隠す。画面外へ完全に出た時点で役を
// 解放し、通常の近景・中景へ戻す。GLB の本数・ファイル・落ち葉の海・道・空・走行・フォールバックは変えない。
// 道・空・車・走行・カメラ・フレームポンプ・既存の枝・GLB・葉層は作り直さない。
//
// - 読み込み完了までは手続きの木を一切消さない。失敗時は onApply を呼ばず、そのまま走れる。
// - 読み込みは 1 入口 2 ファイル（*.game.glb と *.mid.glb）を 1 回だけ。走行で配置を付け替えても
//   ファイルは読み直さない。新しい GLB クローンも増やさない（常に 6 インスタンス）。
// - 近景 2 本＋中景 4 本は、いまのカメラ位置から見える左右の木へ付け替える。中継冠 10 枠は
//   共有形状 1 ジオメトリの InstancedMesh 1 つ（1 ドローコール・300 三角形 × 10 枠）。
//   楓は中継冠を可視の前方へ置かない（96m の地平線より先だけ）。イチョウは .188 のまま。
// - 付け替えは 1 回の同期処理で「隠す／戻す／置く」をまとめて行う。同じ木に 2 つ表示しない・
//   消えたままにしない。毎フレームの読込や乱数は無い（計画はカメラが 3.2m 動いたとき、または
//   木 5 の画面内/外が切り替わったときだけ）。
import * as T from '../03_field/vendor/three.module.min.js';
import {
  ASTRA_TREE_MASTERS, createAstraLoadSession,
} from './astra-trees-core.js';
import {createAstraAssetLoader} from './astra-trees-drive.js';
import {
  GINKGO_AVENUE, ginkgoCameraPose, createGinkgoDriveState, ginkgoBranchSpecs, ginkgoFanBudget, ginkgoClusters,
} from './ginkgo-avenue-core.js';
import {startGinkgoAvenue} from './ginkgo-avenue.js';
import {
  mapleCameraPose, createDriveState, roadPoint,
} from './scarlet-maple-core.js';
import {buildBlueMapleScene, startBlueMapleDrive} from './scarlet-maple-drive-blue.js';
import {attachMapleLeafSea} from './astra-leafsea.js';
import {
  LOD_CONTINUITY, speciesPolicy, transitionGeometrySpec, planLodWindow, windowSignature, movedEnough, continuityBudget,
  maplePatchOnScreen,
} from './astra-lod-core.js';

const ZERO_MATRIX = new T.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

// ---- 中継冠の共有形状（低ポリ・頂点色は明度、インスタンス色は黄金／朱） -----------------------
export function buildTransitionGeometry(species = 'ginkgo', config = LOD_CONTINUITY) {
  const spec = transitionGeometrySpec(species, config);
  const seg = spec.radialSegments;
  const prof = spec.profile;
  const rings = [[0, prof[0][1] * 0.92], ...prof.map(([t, r]) => [t, r]), [1, prof[prof.length - 1][1] * 0.52]];
  const pos = [], col = [], idx = [];
  const push = (x, y, z, r, g, b) => { pos.push(x, y, z); col.push(r, g, b); return pos.length / 3 - 1; };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let ri = 0; ri < rings.length; ri++) {
    const [t, rad] = rings[ri];
    const baseLum = 0.80 + 0.28 * t;
    for (let a = 0; a < seg; a++) {
      const ang = (a / seg) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      const l = baseLum + (hash(a * 1.7 + t * 9.1, ri * 0.37 + t * 4.3) - 0.5) * 0.10;
      push(c * rad, t, s * rad, l, l * 0.97, l * 0.86);
    }
  }
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let a = 0; a < seg; a++) {
      const a0 = ri * seg + a, a1 = ri * seg + ((a + 1) % seg), b0 = a0 + seg, b1 = a1 + seg;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const bottomCenter = push(0, rings[0][0], 0, 0.78, 0.76, 0.68);
  for (let a = 0; a < seg; a++) idx.push(bottomCenter, (a + 1) % seg, a);
  const topRing = (rings.length - 1) * seg;
  const topCenter = push(0, rings[rings.length - 1][0], 0, 1.02, 0.99, 0.90);
  for (let a = 0; a < seg; a++) idx.push(topCenter, topRing + a, topRing + ((a + 1) % seg));
  // 枝：冠の中を幹から外へ斜めに通る 4 面の細い錐（5 本）。
  const [br, bg, bb] = spec.branchColor;
  const profileAt = t => {
    let i = 0;
    while (i < rings.length - 2 && rings[i + 1][0] < t) i++;
    const [t0, r0] = rings[i], [t1, r1] = rings[i + 1];
    const u = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0)));
    return r0 + (r1 - r0) * u;
  };
  for (let b = 0; b < spec.branches; b++) {
    const tB = 0.20 + 0.58 * (b + 0.5) / spec.branches;
    const az = b * 2.399963 + 0.53, c = Math.cos(az), s = Math.sin(az);
    const rIn = 0.04, rOut = profileAt(tB) * 0.86;
    const tip = push(c * rOut, tB + 0.055, s * rOut, br, bg, bb);
    const px = -s, pz = c, hw = 0.055, hu = 0.05;
    const q0 = push(c * rIn + px * hw, tB, s * rIn + pz * hw, br, bg, bb);
    const q1 = push(c * rIn, tB + hu, s * rIn, br, bg, bb);
    const q2 = push(c * rIn - px * hw, tB, s * rIn - pz * hw, br, bg, bb);
    const q3 = push(c * rIn, tB - hu, s * rIn, br, bg, bb);
    idx.push(tip, q0, q1, tip, q1, q2, tip, q2, q3, tip, q3, q0);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  if (idx.length / 3 !== spec.triangles) throw new Error(`中継冠の三角形数が合いません: ${idx.length / 3} / ${spec.triangles}`);
  geometry.userData = {astraLodTransition: true, species, triangles: idx.length / 3};
  return geometry;
}

export function buildTransitionMaterial(species = 'ginkgo', config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  const mat = new T.MeshLambertMaterial({
    vertexColors: true, side: T.DoubleSide, emissive: new T.Color(p.palette.emissiveHex),
  });
  mat.emissiveIntensity = p.palette.emissiveIntensity;
  mat.name = `LOD中継冠（${species}・低ポリ共有）`;
  return mat;
}

// ---- イチョウ並木の手続きインスタンスの対応表（木 ID → パーツ範囲） ---------------------------
export function collectGinkgoHandles(trees, seed = GINKGO_AVENUE.seed) {
  const handles = new Map();
  const trunkIndex = new Map(), midIndex = new Map(), farIndex = new Map();
  trees.forEach((tr, i) => trunkIndex.set(tr.id, i));
  const near = trees.filter(t => t.lod === 'near');
  const mid = trees.filter(t => t.lod === 'mid');
  const far = trees.filter(t => t.lod === 'far');
  mid.forEach((tr, i) => midIndex.set(tr.id, i));
  far.forEach((tr, i) => farIndex.set(tr.id, i));
  let bOff = 0, fOff = 0, cOff = 0;
  for (const tr of near) {
    const nb = ginkgoBranchSpecs(tr, seed).length;
    const nf = ginkgoFanBudget(tr);
    const nc = ginkgoClusters(tr, seed).length;
    handles.set(tr.id, {
      tree: tr, trunk: {start: trunkIndex.get(tr.id), count: 1},
      near: {
        branches: {start: bOff, count: nb}, fans: {start: fOff, count: nf}, cores: {start: cOff, count: nc},
      },
    });
    bOff += nb; fOff += nf; cOff += nc;
  }
  for (const tr of mid) handles.set(tr.id, {tree: tr, trunk: {start: trunkIndex.get(tr.id), count: 1}, mid: {start: midIndex.get(tr.id), count: 1}});
  for (const tr of far) handles.set(tr.id, {tree: tr, trunk: {start: trunkIndex.get(tr.id), count: 1}, far: {start: farIndex.get(tr.id), count: 1}});
  return handles;
}

// ---- 楓の手続きインスタンスの対応表（木 ID → 幹・枝・冠層ごとのインスタンス番号） --------------
export function collectMapleHandles(built) {
  const handles = new Map();
  const layerKeys = Object.keys(built.canopies);
  const byTree = new Map();
  for (const key of layerKeys) {
    const items = built.canopies[key].userData?.plan ?? [];
    items.forEach((it, i) => {
      let row = byTree.get(it.treeId);
      if (!row) { row = {}; byTree.set(it.treeId, row); }
      if (!row[key]) row[key] = [];
      row[key].push(i);
    });
  }
  built.trees.forEach((tr, i) => {
    const canopies = {};
    const row = byTree.get(tr.id) ?? {};
    for (const key of layerKeys) canopies[key] = row[key] ?? [];
    handles.set(tr.id, {tree: tr, trunk: {start: i, count: 1}, branches: {start: i, count: 1}, canopies});
  });
  return handles;
}

// インスタンス行列を退避して 0 行列へ。範囲 {start,count} と番号配列の両方を受ける。
function makeHideKeeper() {
  const originals = new Map();     // mesh -> Map(index -> Matrix4)
  function remember(mesh, index) {
    let m = originals.get(mesh);
    if (!m) { m = new Map(); originals.set(mesh, m); }
    if (!m.has(index)) {
      const orig = new T.Matrix4();
      mesh.getMatrixAt(index, orig);
      m.set(index, orig);
    }
  }
  function setRange(mesh, range, hide) {
    if (!mesh || !range) return false;
    const limit = Math.min(mesh.instanceMatrix.count, mesh.count ?? mesh.instanceMatrix.count);
    const list = Array.isArray(range) ? range : Array.from({length: range.count ?? 0}, (_, k) => range.start + k);
    let changed = false;
    for (const i of list) {
      if (!(i >= 0 && i < limit)) continue;
      if (hide) { remember(mesh, i); mesh.setMatrixAt(i, ZERO_MATRIX); }
      else {
        const orig = originals.get(mesh)?.get(i);
        if (orig) mesh.setMatrixAt(i, orig);
      }
      changed = true;
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true;
    return changed;
  }
  return {setRange, originals};
}

function ginkgoCrownRanges(handle) {
  if (handle.near) return [
    ['branches', handle.near.branches], ['fans', handle.near.fans], ['nearCores', handle.near.cores],
  ];
  if (handle.mid) return [['midCrowns', handle.mid]];
  if (handle.far) return [['farCrowns', handle.far]];
  return [];
}

// ---- GLB インスタンス 6 本（近景 2・中景 4）を 1 回だけ作る ------------------------------------
function createGlbSlots(plan, loaded, config) {
  const p = speciesPolicy(plan.kind, config);
  const nearSrc = loaded?.[p.nearAsset]?.scene ?? loaded?.[p.nearAsset];
  const midSrc = loaded?.[p.midAsset]?.scene ?? loaded?.[p.midAsset];
  if (!nearSrc || !midSrc) throw new Error('実物 GLB が読み込まれていません: ' + plan.kind);
  const group = new T.Group();
  group.name = `${p.label}（実物GLB・走行位置で付け替え）`;
  const near = [], mid = [];
  for (const side of [-1, 1]) {
    const inst = nearSrc.clone(true);            // ジオメトリ・材質は共有クローン
    inst.name = `${plan.kind}-near-${side}`;
    inst.userData = {...inst.userData, astraLod: {slot: 'near', side, asset: p.nearAsset, treeId: null}};
    group.add(inst); near.push(inst);
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < config.midPerSide; k++) {
      const inst = midSrc.clone(true);
      inst.name = `${plan.kind}-mid-${side}-${k}`;
      inst.userData = {...inst.userData, astraLod: {slot: 'mid', side, k, asset: p.midAsset, treeId: null}};
      group.add(inst); mid.push(inst);
    }
  }
  group.userData = {astraLod: true, near: near.length, mid: mid.length, kind: plan.kind};
  return {group, near, mid};
}

function placeGlbInstance(inst, slot) {
  if (!slot) { inst.visible = false; inst.userData.astraLod.treeId = null; return; }
  inst.visible = true;
  // patch は既存 GLB を持ち上げた位置（y + lift）に置く。他のスロットは lift 0 で従来同じ。
  const lift = Number.isFinite(slot.lift) ? slot.lift : 0;
  inst.position.set(slot.x, slot.y + lift, slot.z);
  inst.rotation.set(0, slot.yaw, 0, 'YXZ');
  inst.scale.setScalar(slot.scale);
  inst.userData.astraLod.treeId = slot.treeId;
  inst.userData.astraLod.asset = slot.asset;
  inst.userData.astraLod.slot = slot.slot;
  inst.userData.astraLod.lift = lift;
  inst.userData.astraLod.patch = slot.patch === true;
}

// ---- 本体：読み込み済み GLB を、走行位置に合わせて付け替えるコントローラ -----------------------
// イチョウ（parts の手続き InstancedMesh）と楓（built の幹・枝・冠 4 層）の両方を扱う。
export function attachLodContinuity({
  species, scene, built = null, parts = null, trees, seed, loaded,
  config = LOD_CONTINUITY, initialPose, aspect = 16 / 9, initialPlan = null,
}) {
  if (!scene || !Array.isArray(trees)) throw new TypeError('scene / trees が必要です');
  if (species !== 'ginkgo' && species !== 'maple') throw new Error('未定義の樹種です: ' + species);
  if (!initialPose) throw new TypeError('initialPose が必要です');
  if (species === 'ginkgo' && (!parts || !Number.isFinite(seed))) throw new TypeError('ginkgo は parts / seed が必要です');
  if (species === 'maple' && (!built || !built.trunks || !built.branches || !built.canopies)) throw new TypeError('maple は built が必要です');
  const p = speciesPolicy(species, config);
  const isMaple = species === 'maple';
  const numOr = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
  // 画面内の間だけ維持するパッチ対象（木 5・左）。可視状態が変わった時点でだけ計画を見直す。
  const patchCfg = isMaple && p.crownPatch?.enabled ? p.crownPatch : null;
  const patchTree = patchCfg
    ? trees.find(tr => numOr(tr.id) === numOr(patchCfg.treeId) && numOr(tr.side) === numOr(patchCfg.side)) ?? null
    : null;
  const handles = isMaple ? collectMapleHandles(built) : collectGinkgoHandles(trees, seed);
  const keeper = makeHideKeeper();
  const capacity = config.transitionPerSide * 2;
  const glb = createGlbSlots(initialPlan ?? planLodWindow(trees, {pose: initialPose, aspect, species, config}), loaded, config);
  const geometry = buildTransitionGeometry(species, config);
  const material = buildTransitionMaterial(species, config);
  const transitionMesh = new T.InstancedMesh(geometry, material, capacity);
  transitionMesh.name = `LOD中継冠（${species}・低ポリ共有形状・${config.transitionPerSide * 2}枠）`;
  transitionMesh.frustumCulled = false;
  transitionMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const tmpMatrix = new T.Matrix4(), tmpPos = new T.Vector3(), tmpQuat = new T.Quaternion(), tmpEuler = new T.Euler(), tmpScale = new T.Vector3(), tmpColor = new T.Color();
  for (let i = 0; i < capacity; i++) {
    transitionMesh.setMatrixAt(i, ZERO_MATRIX);
    transitionMesh.setColorAt(i, tmpColor.setRGB(1, 1, 1));
  }
  let roles = new Map();        // treeId -> 'glb' | 'transition'
  let currentPlan = null, signature = '', lastPose = initialPose, attached = true;
  scene.add(glb.group, transitionMesh);

  function setCrownHidden(handle, hide) {
    if (isMaple) {
      keeper.setRange(built.branches, handle.branches, hide);
      for (const [key, indices] of Object.entries(handle.canopies)) keeper.setRange(built.canopies[key], indices, hide);
    } else {
      for (const [key, range] of ginkgoCrownRanges(handle)) keeper.setRange(parts[key], range, hide);
    }
  }
  function setTrunkHidden(handle, hide) {
    keeper.setRange(isMaple ? built.trunks : parts.trunks, handle.trunk, hide);
  }
  function applyRoles(desired) {
    const all = new Set([...roles.keys(), ...desired.keys()]);
    for (const id of all) {
      const oldRole = roles.get(id) ?? null, newRole = desired.get(id) ?? null;
      if (oldRole === newRole) continue;
      const handle = handles.get(id);
      if (!handle) continue;
      if (!oldRole) {                         // 手続き → GLB / 中継冠 / 局所パッチ
        setCrownHidden(handle, true);
        if (newRole === 'glb') setTrunkHidden(handle, true);
      } else if (!newRole) {                  // GLB / 中継冠 / 局所パッチ → 手続きへ戻す
        if (oldRole === 'glb') setTrunkHidden(handle, false);
        setCrownHidden(handle, false);
      } else if (oldRole === 'glb' && newRole !== 'glb') {
        setTrunkHidden(handle, false);        // 中継冠・パッチは既存の幹を使う
      } else if (oldRole !== 'glb' && newRole === 'glb') {
        setTrunkHidden(handle, true);
      }
    }
    roles = desired;
  }

  function applyPlan(plan) {
    const desired = new Map();
    for (const s of plan.near) desired.set(s.treeId, 'glb');
    for (const s of plan.mid) desired.set(s.treeId, 'glb');
    for (const s of plan.patch ?? []) desired.set(s.treeId, 'patch');
    for (const s of plan.transition) desired.set(s.treeId, 'transition');
    applyRoles(desired);
    // GLB 6 枠（左右 1 本ずつ近景、左右 2 本ずつ中景）。局所パッチは中景の予備枠を同じ 6 枠の中で使う。
    let ni = 0;
    for (const s of plan.near) placeGlbInstance(glb.near[ni++], s);
    while (ni < glb.near.length) placeGlbInstance(glb.near[ni++], null);
    const usedMid = new Set();
    const placeMidLike = s => {
      let inst = glb.mid.find(o => !usedMid.has(o) && o.userData.astraLod.side === s.side)
        ?? glb.mid.find(o => !usedMid.has(o));
      if (!inst) return false;
      usedMid.add(inst);
      placeGlbInstance(inst, s);
      return true;
    };
    for (const s of plan.mid) placeMidLike(s);
    for (const s of plan.patch ?? []) placeMidLike(s);
    for (const inst of glb.mid) if (!usedMid.has(inst)) placeGlbInstance(inst, null);
    // 中継冠 10 枠（固定インデックス・空きは 0 行列）
    for (let i = 0; i < capacity; i++) {
      transitionMesh.setMatrixAt(i, ZERO_MATRIX);
      transitionMesh.setColorAt(i, tmpColor.setRGB(1, 1, 1));
    }
    for (const s of plan.transition) {
      const idx = (s.side < 0 ? 0 : 1) * config.transitionPerSide + s.k;
      tmpPos.set(s.x, s.y + s.startY, s.z);
      tmpEuler.set(0, s.yaw, 0, 'YXZ'); tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(s.widthX, Math.max(0.2, s.endY - s.startY), s.widthZ);
      tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
      transitionMesh.setMatrixAt(idx, tmpMatrix);
      tmpColor.setRGB(s.color[0], s.color[1], s.color[2], T.SRGBColorSpace);
      transitionMesh.setColorAt(idx, tmpColor);
    }
    transitionMesh.count = capacity;
    transitionMesh.instanceMatrix.needsUpdate = true;
    if (transitionMesh.instanceColor) transitionMesh.instanceColor.needsUpdate = true;
    transitionMesh.computeBoundingSphere();
    currentPlan = plan;
  }

  // 初回は必ず適用。それ以降はカメラが windowStep 以上動いたとき、または木 5 の画面内/外が
  // 切り替わったときだけ計画し直す（同じ pose と 3.2m 未満の連続移動では計画を作らない）。
  const firstPlan = initialPlan ?? planLodWindow(trees, {pose: initialPose, aspect, species, config, roadPoint: isMaple ? roadPoint : null});
  signature = windowSignature(firstPlan);
  applyPlan(firstPlan);

  function patchVisibleAt(pose, nextAspect) {
    if (!patchTree) return false;
    const rp = roadPoint(patchTree.t, patchTree.u);
    const point = {
      x: numOr(rp[0], numOr(patchTree.x)), y: numOr(patchTree.groundY, numOr(rp[1])), z: numOr(rp[2], numOr(patchTree.z)),
    };
    return maplePatchOnScreen(patchTree, point, pose, nextAspect, config);
  }

  function updateAtPose(pose, nextAspect = aspect, {force = false} = {}) {
    if (!attached) return false;
    const moved = movedEnough(lastPose, pose, config.windowStep);
    const patchFlip = !!patchTree && patchVisibleAt(pose, nextAspect) !== (currentPlan?.patch?.length > 0);
    if (!force && !moved && !patchFlip) return false;
    lastPose = pose;
    const next = planLodWindow(trees, {pose, aspect: nextAspect, species, config, roadPoint: isMaple ? roadPoint : null});
    const sig = windowSignature(next);
    if (!force && sig === signature) { currentPlan = next; return false; }
    signature = sig;
    applyPlan(next);
    return true;
  }

  function snapshot() {
    const roleCounts = {glb: 0, transition: 0, patch: 0};
    for (const role of roles.values()) roleCounts[role]++;
    return {
      attached, species, plan: currentPlan, signature, roles: Object.fromEntries([...roles.entries()].sort((a, b) => a[0] - b[0])),
      glbTrees: roleCounts.glb + roleCounts.patch, patchTrees: roleCounts.patch,
      transitionTrees: roleCounts.transition, hiddenTreeIds: [...roles.keys()].sort((a, b) => a - b),
      glbInstances: glb.near.length + glb.mid.length, transitionCapacity: capacity,
      transitionTrianglesPerCrown: geometry.index.count / 3, sceneTreeCount: trees.length,
      relayTrees: currentPlan.transition.filter(s => s.relay).length,
    };
  }

  function dispose() {
    if (!attached) return;
    attached = false;
    const restore = new Map();
    applyRoles(restore);
    scene.remove(glb.group, transitionMesh);
    transitionMesh.dispose?.();
    geometry.dispose?.();
    material.dispose?.();
    // GLB のジオメトリ・材質は読み込み役のキャッシュと共有なので破棄しない（再取込で再利用できる）。
  }

  return {
    updateAtPose, snapshot, dispose, handles,
    get plan() { return currentPlan; }, get attached() { return attached; },
    get group() { return glb.group; }, get transitionMesh() { return transitionMesh; },
    get roles() { return new Map(roles); }, get signature() { return signature; },
  };
}

export function attachGinkgoLodContinuity(args) {
  if (args?.species && args.species !== 'ginkgo') throw new Error('この配線は ginkgo 用です');
  return attachLodContinuity({...args, species: 'ginkgo'});
}

export function attachMapleLodContinuity(args) {
  if (args?.species && args.species !== 'maple') throw new Error('この配線は maple 用です');
  return attachLodContinuity({...args, species: 'maple'});
}

function setNote(note, text) {
  if (!note) return;
  if (text) { note.textContent = text; note.hidden = false; }
  else { note.textContent = ''; note.hidden = true; }
}

// ---- 新しい入口（docs/astra-ginkgo-lod.html）から呼ぶ起動 --------------------------------------
// 既存 .166 の startGinkgoAvenue（.184 の ginkgo-avenue.js）をそのまま呼び、道・空・車・走行・
// カメラ・ループは作り直さない。読み込み前と失敗時は手続きの木のまま走れる。
export function startAstraGinkgoLod(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const note = options.note ?? globalThis.document?.querySelector?.('#lod-note') ?? null;
  const seed = (options.seed ?? GINKGO_AVENUE.seed) >>> 0;
  const baseOnRender = options.onRender;
  let host = null, controller = null;
  host = startGinkgoAvenue(canvas, {
    ...options,
    onRender: state => {
      if (controller && host) {
        const aspect = host.camera?.aspect || 16 / 9;
        const pose = ginkgoCameraPose(state.drive, aspect);
        if (controller.updateAtPose(pose, aspect)) host.draw();
      }
      baseOnRender?.(state);
    },
  });
  const aspect0 = host.camera?.aspect || 16 / 9;
  const initialPose = ginkgoCameraPose(createGinkgoDriveState(), aspect0);
  const initialPlan = planLodWindow(host.trees, {pose: initialPose, aspect: aspect0, species: 'ginkgo', config: LOD_CONTINUITY});
  const loader = options.astraLoader ?? createAstraAssetLoader();
  const session = createAstraLoadSession({
    plan: initialPlan,
    loadAsset: key => loader.loadAsset(key),
    onApply: loaded => {
      controller = attachGinkgoLodContinuity({
        scene: host.scene, parts: host.parts, trees: host.trees, seed, loaded,
        config: LOD_CONTINUITY, initialPose, aspect: aspect0, initialPlan,
      });
    },
    onStateChange: ({note: text, state}) => { setNote(note, text); if (state === 'loaded') host.draw(); },
  });
  const astra = {
    kind: 'ginkgo', plan: initialPlan, session,
    get state() { return session.state; },
    get attached() { return !!controller && controller.attached; },
    get group() { return controller?.group ?? null; },
    get transitionMesh() { return controller?.transitionMesh ?? null; },
    get hidden() { return controller?.snapshot().hiddenTreeIds ?? []; },
    snapshot() {
      const s = host.snapshot();
      const c = controller?.snapshot() ?? null;
      return {...session.snapshot(), attached: !!controller, controller: c, plan: controller?.plan ?? initialPlan,
        budget: continuityBudget(controller?.plan ?? initialPlan), frames: s.frames, drive: s.drive};
    },
  };
  host.astra = astra;
  if (options.expose !== false) globalThis.__astraLod = astra;
  const disposeHost = host.dispose.bind(host);
  host.dispose = () => { session.dispose(); controller?.dispose(); controller = null; disposeHost(); };
  session.start();
  return host;
}

// ---- 新しい入口（docs/astra-maple-lod.html）から呼ぶ起動 ---------------------------------------
// 既存 .184 の startBlueMapleDrive をそのまま呼び、道・空・車・走行・カメラ・フレームポンプを
// 共有する。.184 の落ち葉の海・踏み跡・舞い上がりは既存の attachMapleLeafSea を 1 回だけ
// そのまま重ねる（葉層の中身は変更しない）。読み込み前と失敗時は手続きの木のまま走れる。
export function startAstraMapleLod(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const note = options.note ?? globalThis.document?.querySelector?.('#lod-note') ?? null;
  const baseOnRender = options.onRender;
  let controller = null;
  let wrapped = null;
  const host = startBlueMapleDrive(canvas, {
    ...options,
    buildScene: (scene, o) => {
      wrapped = buildBlueMapleScene(scene, o);
      return wrapped;
    },
    onRender: state => {
      if (controller && host) {
        const aspect = host.camera?.aspect || 16 / 9;
        const pose = mapleCameraPose(state.drive, aspect);
        if (controller.updateAtPose(pose, aspect)) host.draw();
      }
      baseOnRender?.(state);
    },
  });
  // 既存 .184 の葉層（落ち葉の海・踏み跡・舞い上がり）を同じ 1 本のループへ 1 回だけ重ねる。
  const leafSea = attachMapleLeafSea(host, {seed: options.leafSeaSeed ?? options.seed});
  const aspect0 = host.camera?.aspect || 16 / 9;
  const initialPose = mapleCameraPose(createDriveState(), aspect0);
  const initialPlan = planLodWindow(wrapped.trees, {pose: initialPose, aspect: aspect0, species: 'maple', config: LOD_CONTINUITY, roadPoint});
  const loader = options.astraLoader ?? createAstraAssetLoader();
  const session = createAstraLoadSession({
    plan: initialPlan,
    loadAsset: key => loader.loadAsset(key),
    onApply: loaded => {
      controller = attachMapleLodContinuity({
        scene: host.scene, built: wrapped, trees: wrapped.trees, loaded,
        config: LOD_CONTINUITY, initialPose, aspect: aspect0, initialPlan,
      });
    },
    onStateChange: ({note: text, state}) => { setNote(note, text); if (state === 'loaded') host.draw(); },
  });
  const astra = {
    kind: 'maple', plan: initialPlan, session,
    get state() { return session.state; },
    get attached() { return !!controller && controller.attached; },
    get group() { return controller?.group ?? null; },
    get transitionMesh() { return controller?.transitionMesh ?? null; },
    get hidden() { return controller?.snapshot().hiddenTreeIds ?? []; },
    get leafSea() { return leafSea; },
    get leafSeaStats() { return leafSea.stats; },
    snapshot() {
      const s = host.snapshot();
      const c = controller?.snapshot() ?? null;
      return {...session.snapshot(), attached: !!controller, controller: c, plan: controller?.plan ?? initialPlan,
        hidden: controller?.snapshot().hiddenTreeIds ?? [], budget: continuityBudget(controller?.plan ?? initialPlan),
        counts: s.counts, frames: s.frames, drive: s.drive, leafSea: leafSea.counts(), leafSeaStats: leafSea.stats};
    },
  };
  host.astra = astra;
  if (options.expose !== false) globalThis.__astraLod = astra;
  const disposeHost = host.dispose.bind(host);
  host.dispose = () => { session.dispose(); controller?.dispose(); controller = null; disposeHost(); };
  session.start();
  return host;
}
