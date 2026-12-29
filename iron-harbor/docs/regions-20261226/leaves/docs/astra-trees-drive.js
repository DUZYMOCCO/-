// 非公開・独立試作「秋の実物GLB並木（運転視点）」の Three 側の結線。
// 既存 .167 紅葉の道（朱と青）と既存 .166 黄金のイチョウ並木のファイル・操作・カメラ・空・道は
// 1 バイトも変えず、既存の起動関数（startBlueMapleDrive / startGinkgoAvenue）へ
// 実物 GLB（docs/assets/astra-trees、verified-glb のコピー）を後から重ねる。
//
// - GLB は既存 r170 ローカル GLTFLoader（03_field/vendor/GLTFLoader.js）で 1 入口 2 ファイル
//   （*.game.glb と *.mid.glb）を起動時に 1 回だけ読み、InstancedMesh の手続きの木を差し替える。
// - 近景 near LOD は各入口で最大 2 本（*.game.glb）、中景 4 本（*.mid.glb）、遠景は既存の
//   手続きの並木をそのまま残す（高ポリ GLB の複製を並べない）。
// - 毎フレームの処理は無い。描画ループは既存のものを使い、読込完了時に 1 回だけ差し替える。
//   失敗時は手続きの木を一切消さない（穴も二重も出さない）。再読込はページの再読込で新しい状態から。
import * as T from '../03_field/vendor/three.module.min.js';
import {GLTFLoader} from '../03_field/vendor/GLTFLoader.js';
import {
  ASTRA_TREE_MASTERS, planMapleReplacements, planGinkgoReplacements, planBudget, createAstraLoadSession,
} from './astra-trees-core.js';
import {
  roadPoint, mapleCameraPose, createDriveState,
} from './scarlet-maple-core.js';
import {buildBlueMapleScene, startBlueMapleDrive} from './scarlet-maple-drive-blue.js';
import {
  GINKGO_AVENUE, ginkgoCameraPose, createGinkgoDriveState, ginkgoFanBudget, ginkgoClusters, ginkgoBranchSpecs,
} from './ginkgo-avenue-core.js';
import {startGinkgoAvenue} from './ginkgo-avenue.js';
import {attachMapleLeafSea, attachGinkgoLeafSea} from './astra-leafsea.js';

export const ASTRA_ASSET_DIR = new URL('./assets/astra-trees/', import.meta.url);

// 既存のローカル GLTFLoader をそのまま使うアセット読み込み役。
export function createAstraAssetLoader({loader = new GLTFLoader(), baseUrl = import.meta.url} = {}) {
  const cache = new Map();
  function urlFor(key) {
    const meta = ASTRA_TREE_MASTERS.assets[key];
    if (!meta) throw new Error('未定義の実物 GLB: ' + key);
    return new URL(meta.path, baseUrl).href;
  }
  function loadAsset(key) {
    if (cache.has(key)) return cache.get(key);
    const p = Promise.resolve().then(() => loader.loadAsync(urlFor(key))).then(gltf => {
      const root = gltf?.scene ?? gltf?.scenes?.[0] ?? gltf;
      if (!root) throw new Error('GLB にシーンがありません: ' + key);
      return {scene: prepareAstraMaterials(root), gltf};
    });
    cache.set(key, p);
    return p;
  }
  return {urlFor, loadAsset, get pending() {return cache.size;}};
}

// 読み込んだ GLB の材質は作者（Astra 6.2）の値を変えず、両面・霧ありのまま使う。
// 葉は alpha MASK（cutoff 0.43）・emissive 付き。影は落とさない（既存シーンにも影マップは無い）。
export function prepareAstraMaterials(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false;
    const mat = o.material;
    if (!mat) return;
    mat.side = T.DoubleSide;        // GLB の doubleSided: true と同じ
    mat.fog = true;                 // Three の FogExp2 を既存の空と道なじませる
  });
  return root;
}

const ZERO_MATRIX = new T.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

function zeroInstances(mesh, indices) {
  if (!mesh || !mesh.isInstancedMesh || !indices.length) return 0;
  const limit = Math.min(mesh.count ?? mesh.instanceMatrix.count, mesh.instanceMatrix.count);
  let n = 0;
  for (const i of indices) {
    if (!(i >= 0 && i < limit)) continue;
    mesh.setMatrixAt(i, ZERO_MATRIX);
    n++;
  }
  if (n) mesh.instanceMatrix.needsUpdate = true;
  return n;
}

// 置き換える木の手続きインスタンスを 0 スケールにして隠す（紅葉の道・朱と青）。
export function hideMapleInstances(built, plan) {
  const hidden = new Set(plan.hiddenTreeIds);
  const index = new Map();
  built.trees.forEach((tr, i) => index.set(tr.id, i));
  const ids = plan.hiddenTreeIds.map(id => index.has(id) ? index.get(id) : -1).filter(i => i >= 0);
  const counts = {trunks: zeroInstances(built.trunks, ids), branches: zeroInstances(built.branches, ids), canopies: {}};
  for (const [key, mesh] of Object.entries(built.canopies)) {
    const items = mesh.userData?.plan ?? [];
    const idx = [];
    items.forEach((it, n) => { if (hidden.has(it.treeId)) idx.push(n); });
    counts.canopies[key] = zeroInstances(mesh, idx);
  }
  counts.canopy = Object.values(counts.canopies).reduce((s, n) => s + n, 0);
  return counts;
}

// 置き換える木の手続きインスタンスを 0 スケールにして隠す（イチョウ並木）。
// 幹・根元の影・道を横切る幹の影は残す（差し替えた実物の木の根元の影としても読める）。
export function hideGinkgoInstances(host, plan, seed = GINKGO_AVENUE.seed) {
  const {trees, parts} = host;
  const hidden = new Set(plan.hiddenTreeIds);
  const counts = {trunks: 0, branches: 0, fans: 0, nearCores: 0, midCrowns: 0, farCrowns: 0};
  const treeIdx = [];
  trees.forEach((tr, i) => { if (hidden.has(tr.id)) treeIdx.push(i); });
  counts.trunks = zeroInstances(parts.trunks, treeIdx);
  const near = trees.filter(t => t.lod === 'near');
  let branchOffset = 0, fanOffset = 0, coreOffset = 0;
  const branchIdx = [], fanIdx = [], coreIdx = [];
  for (const tree of near) {
    const nb = ginkgoBranchSpecs(tree, seed).length;
    const nf = ginkgoFanBudget(tree);
    const nc = ginkgoClusters(tree, seed).length;
    if (hidden.has(tree.id)) {
      for (let k = 0; k < nb; k++) branchIdx.push(branchOffset + k);
      for (let k = 0; k < nf; k++) fanIdx.push(fanOffset + k);
      for (let k = 0; k < nc; k++) coreIdx.push(coreOffset + k);
    }
    branchOffset += nb; fanOffset += nf; coreOffset += nc;
  }
  counts.branches = zeroInstances(parts.branches, branchIdx);
  counts.fans = zeroInstances(parts.fans, fanIdx);
  counts.nearCores = zeroInstances(parts.nearCores, coreIdx);
  for (const [key, lod] of [['midCrowns', 'mid'], ['farCrowns', 'far']]) {
    const list = trees.filter(t => t.lod === lod);
    const idx = [];
    list.forEach((tr, i) => { if (hidden.has(tr.id)) idx.push(i); });
    counts[key] = zeroInstances(parts[key], idx);
  }
  return counts;
}

// 実物 GLB のクローンを、既存の木と同じ幹位置・同じ接地に置く。ジオメトリと材質は共有（複製しない）。
export function buildRealTreeGroup(plan, loaded) {
  const group = new T.Group();
  group.name = `${plan.label}（実物GLB: 近景${plan.near.length}・中景${plan.mid.length}）`;
  for (const slot of plan.slots) {
    const src = loaded?.[slot.asset]?.scene ?? loaded?.[slot.asset];
    if (!src) throw new Error('実物 GLB が読み込まれていません: ' + slot.asset);
    const inst = src.clone(true);                        // スキン無し: ジオメトリ・材質は共有クローン
    inst.name = `${slot.species}-${slot.slot}-tree${slot.treeId}`;
    inst.position.set(slot.x, slot.y, slot.z);
    inst.rotation.set(0, slot.yaw, 0, 'YXZ');            // 幹は傾けない（ヨーだけ）
    inst.scale.setScalar(slot.scale);
    inst.userData = {...inst.userData, astraTree: {species: slot.species, slot: slot.slot, treeId: slot.treeId, asset: slot.asset}};
    group.add(inst);
  }
  group.userData = {astraTrees: true, near: plan.near.length, mid: plan.mid.length, slots: plan.slots};
  return group;
}

function disposeGroup(group) {
  const geos = new Set(), mats = new Set(), texs = new Set();
  group.traverse(o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        mats.add(m);
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap']) if (m[key]) texs.add(m[key]);
      }
    }
  });
  for (const t of texs) t.dispose?.();
  for (const m of mats) m.dispose?.();
  for (const g of geos) g.dispose?.();
}

function setNote(note, text) {
  if (!note) return;
  if (text) { note.textContent = text; note.hidden = false; }
  else { note.textContent = ''; note.hidden = true; }
}

function sampleTriangles(root) {
  let tris = 0, meshes = 0;
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    meshes++;
    const g = o.geometry;
    const count = g.index ? g.index.count : (g.attributes?.position?.count ?? 0);
    tris += Math.floor(count / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return {tris, meshes};
}

// ---- 既存の紅葉の道（.167 朱と青）へ実物の楓を重ねる ---------------------------------------
// 既存の buildBlueMapleScene の結果を包む。既存の updateBackdrop / updateWind / counts / budget は
// そのまま呼び、実物 GLB の分だけを足して返す。既存の木・道・空・冠・風の関数は変更しない。
export function wrapMapleBuilt(built, scene) {
  const pose = mapleCameraPose(createDriveState(), 16 / 9);
  const plan = planMapleReplacements(built.trees, {pose, aspect: 16 / 9, roadPoint});
  const budget = planBudget(plan);
  const state = {plan, budget, hidden: null, group: null, attached: false};

  function attach(loaded) {
    if (state.attached) return state;
    const group = buildRealTreeGroup(plan, loaded);
    state.hidden = hideMapleInstances(built, plan);
    scene.add(group);
    state.group = group;
    state.attached = true;
    return state;
  }
  function counts() {
    const c = built.counts();
    return {
      ...c,
      realNear: state.attached ? plan.near.length : 0,
      realMid: state.attached ? plan.mid.length : 0,
      realTrees: state.attached ? plan.slots.length : 0,
      realGlbTriangles: state.attached ? budget.total.triangles : 0,
      realState: state.attached ? 'loaded' : 'original',
    };
  }
  function budgetAll() {
    const b = built.budget();
    return {...b, realGlb: budget, realState: state.attached ? 'loaded' : 'original'};
  }
  function unmountReal() {
    if (!state.group) return;
    scene.remove(state.group);
    disposeGroup(state.group);
    state.group = null;
    state.attached = false;
  }
  return {
    ...built, astraState: state, attach,
    counts, budget: budgetAll,
    dispose() { unmountReal(); built.dispose(); },
  };
}

// 新しい入口（docs/astra-maple-drive.html）から呼ぶ起動。既存の startBlueMapleDrive の
// 入力・走行・カメラ・空・道・車・フレームポンプをそのまま共有する。
export function startAstraMapleDrive(canvas, options = {}) {
  const note = options.note ?? globalThis.document?.querySelector?.('#maple-note') ?? null;
  let wrapped = null;
  const host = startBlueMapleDrive(canvas, {
    ...options,
    buildScene: (scene, o) => { wrapped = wrapMapleBuilt(buildBlueMapleScene(scene, o), scene); return wrapped; },
  });
  // 落ち葉の海・踏み跡・舞い上がりを既存の 1 本の描画ループへ重ねる（実物 GLB と手続きの木は不変）。
  const leafSea = attachMapleLeafSea(host, {seed: options.leafSeaSeed ?? options.seed, wideRoute:options.wideRoute});
  const loader = options.astraLoader ?? createAstraAssetLoader();
  const session = createAstraLoadSession({
    plan: wrapped.astraState.plan,
    loadAsset: key => loader.loadAsset(key),
    onApply: loaded => wrapped.attach(loaded),
    onStateChange: ({note: text, state}) => { setNote(note, text); if (state === 'loaded') host.draw(); },
  });
  const astra = {
    kind: 'maple', plan: wrapped.astraState.plan, budget: wrapped.astraState.budget, session, leafSea,
    get state() {return session.state;}, get attached() {return wrapped.astraState.attached;},
    get group() {return wrapped.astraState.group;}, get hidden() {return wrapped.astraState.hidden;},
    get leafSeaStats() {return leafSea.stats;},
    snapshot() {
      const s = host.snapshot();
      return {...session.snapshot(), attached: wrapped.astraState.attached, hidden: wrapped.astraState.hidden,
        budget: wrapped.astraState.budget, counts: s.counts, frames: s.frames, drive: s.drive,
        leafSea: leafSea.counts(), leafSeaStats: leafSea.stats};
    },
  };
  host.astra = astra;
  if (options.expose !== false) globalThis.__astraTrees = astra;
  const disposeHost = host.dispose.bind(host);
  host.dispose = () => { session.dispose(); disposeHost(); };
  session.start();
  return host;
}

// ---- 既存の黄金のイチョウ並木（.166）へ実物のイチョウを重ねる ------------------------------
export function attachGinkgoTrees(host, plan, loaded, seed = GINKGO_AVENUE.seed) {
  const group = buildRealTreeGroup(plan, loaded);
  const hidden = hideGinkgoInstances(host, plan, seed);
  host.scene.add(group);
  return {group, hidden};
}

// 新しい入口（docs/astra-ginkgo-avenue.html）から呼ぶ起動。既存の startGinkgoAvenue の
// 入力・走行・カメラ・空・道・車・フレームポンプをそのまま共有する。
export function startAstraGinkgoAvenue(canvas, options = {}) {
  const note = options.note ?? globalThis.document?.querySelector?.('#ginkgo-note') ?? null;
  const host = startGinkgoAvenue(canvas, {...options});
  // 落ち葉の海・踏み跡・舞い上がりを既存の 1 本の描画ループ（renderer.render の直前）へ重ねる。
  const leafSea = attachGinkgoLeafSea(host, {seed: options.leafSeaSeed ?? options.seed, wideRoute:options.wideRoute});
  const pose = ginkgoCameraPose(createGinkgoDriveState(), 16 / 9);
  const plan = planGinkgoReplacements(host.trees, {pose, aspect: 16 / 9});
  const budget = planBudget(plan);
  const state = {plan, budget, hidden: null, group: null, attached: false};
  const loader = options.astraLoader ?? createAstraAssetLoader();
  const session = createAstraLoadSession({
    plan,
    loadAsset: key => loader.loadAsset(key),
    onApply: loaded => {
      const {group, hidden} = attachGinkgoTrees(host, plan, loaded);
      state.group = group; state.hidden = hidden; state.attached = true;
    },
    onStateChange: ({note: text, state: st}) => { setNote(note, text); if (st === 'loaded') host.draw(); },
  });
  const astra = {
    kind: 'ginkgo', plan, budget, session, leafSea,
    get state() {return session.state;}, get attached() {return state.attached;},
    get group() {return state.group;}, get hidden() {return state.hidden;},
    get leafSeaStats() {return leafSea.stats;},
    snapshot() {
      const s = host.snapshot();
      return {...session.snapshot(), attached: state.attached, hidden: state.hidden, budget,
        counts: {realNear: state.attached ? plan.near.length : 0, realMid: state.attached ? plan.mid.length : 0,
          realTrees: state.attached ? plan.slots.length : 0, realGlbTriangles: state.attached ? budget.total.triangles : 0,
          realState: state.attached ? 'loaded' : 'original', leafSea: leafSea.counts()},
        frames: s.frames, drive: s.drive, leafSea: leafSea.counts(), leafSeaStats: leafSea.stats};
    },
  };
  host.astra = astra;
  if (options.expose !== false) globalThis.__astraTrees = astra;
  const disposeHost = host.dispose.bind(host);
  host.dispose = () => {
    session.dispose();
    if (state.group) { host.scene.remove(state.group); disposeGroup(state.group); state.group = null; state.attached = false; }
    disposeHost();
  };
  session.start();
  return host;
}

export {sampleTriangles};
