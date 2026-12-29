// 統合コピー限定: 0546 の隔離候補（tidewalk-ground-candidate.js）を、既定無効の
// 表示切替として Minato の統合ページへ接続するための純粋モジュール。
//
// 既定は元の床（既存の MeshBasicMaterial と既存の頂点色）。明示的に有効化した
// ときだけ、既存の地形ジオメトリ・3D模型・敵・判定・カメラには触れずに、
// 接地シェーダー（既存 03_field/material.js の land）と既存の照明・空・霞を
// 同じ地形メッシュへ差し替える。
//
// GPU 側のシェーダー失敗や WebGL コンテキスト喪失、または候補の適用に失敗した
// ときは、元の床（元の材質・元の頂点色配列・元の属性・元の子オブジェクト・元の
// fog）へ完全に巻き戻す。代役の色・画像・シェーダー・ライトは作らない。
//
// Pure module: no DOM, clock, storage, network, random or new art of its own.
import {
  applyTidewalkGroundCandidate,
  FIELD_LAND_MODE,
  TERRAIN_NAME,
} from './tidewalk-ground-candidate.js';

// Query switch: default OFF. Only an explicit alternate value turns it on.
// Canonical: ?ground=alt / ?ground=b  (aliases: ?ground=1 / ?groundCandidate=1 / ?ground-candidate=1)
export const GROUND_QUERY_KEYS = Object.freeze([
  'minato-ground',
  'ground',
  'groundCandidate',
  'ground-candidate',
  'groundView',
  'ground-view',
]);
export const GROUND_ENABLE_VALUES = Object.freeze([
  '1', 'on', 'true', 'alt', 'alternate', 'candidate', 'new', 'field', 'b',
]);

export const ORIGINAL_MODE = 'original-floor';
export const ALTERNATE_MODE = FIELD_LAND_MODE;
export const SAFE_FALLBACK_MODE = 'original-floor-fallback';

// Pure parser. Anything not explicitly listed above stays disabled (fail closed).
export function groundCandidateEnabled(search = '') {
  const text = String(search || '');
  if (!text || text === '?') return false;
  try {
    const query = new URLSearchParams(text[0] === '?' ? text.slice(1) : text);
    for (const key of GROUND_QUERY_KEYS) {
      if (!query.has(key)) continue;
      const value = String(query.get(key) ?? '').trim().toLowerCase();
      return GROUND_ENABLE_VALUES.includes(value);
    }
  } catch {
    return false;
  }
  return false;
}
export {groundCandidateEnabled as groundCandidateRequested};

function hasGroundQuery(search = '') {
  const text = String(search || '');
  if (!text || text === '?') return false;
  try {
    const query = new URLSearchParams(text[0] === '?' ? text.slice(1) : text);
    return GROUND_QUERY_KEYS.some(key => query.has(key));
  } catch {
    return false;
  }
}

// 通常入口の親フレーム URL からも B を選べるようにする純粋判定。
// 子画面自身に ground 系キーがあればそれを優先し（明示 A で親 B を打ち消せる）、
// 無ければ同一オリジンの親 search を見る。既定・不正値は false（A）。
// window/document は参照しない。親 search の取得と同一オリジン確認は呼び出し側。
export function groundCandidateRequestedInFrame(search = '', parentSearch = '') {
  if (hasGroundQuery(search)) return groundCandidateEnabled(search);
  if (hasGroundQuery(parentSearch)) return groundCandidateEnabled(parentSearch);
  return new URLSearchParams(search).get('groundDefault') === 'b';
}

function errorText(error) {
  if (!error) return '';
  const name = error.name ? String(error.name) : '';
  const message = error.message ? String(error.message) : String(error);
  return name && !message.startsWith(name) ? `${name}: ${message}` : message;
}

// scene + optional dependency injection for Node tests (createMaterials/createState).
// `enabled` is the initial requested state (default false). When true the switch
// applies immediately; when false the scene is not touched at all.
export function createTidewalkGroundSwitch({
  scene,
  enabled = false,
  createMaterials,
  createState,
} = {}) {
  const terrain = scene && typeof scene.getObjectByName === 'function'
    ? scene.getObjectByName(TERRAIN_NAME)
    : null;
  const geometry = terrain ? terrain.geometry : null;
  const materialOptions = {};
  if (createMaterials) materialOptions.createMaterials = createMaterials;
  if (createState) materialOptions.createState = createState;

  let requested = Boolean(enabled);
  let active = false;
  let failed = false;
  let reason = '';
  let mode = ORIGINAL_MODE;
  let candidate = null;
  let original = null;

  function canRestore() {
    return Boolean(original && scene && terrain && geometry);
  }

  // Captured once before the first alternate application. Default-off pages
  // never reach this, so their scene stays byte-for-byte untouched.
  function snapshotOriginal() {
    if (original || !scene || !terrain || !geometry) return original;
    const color = typeof geometry.getAttribute === 'function'
      ? geometry.getAttribute('color')
      : null;
    original = {
      material: terrain.material,
      colorAttribute: color,
      colorArray: color && color.array ? new Float32Array(color.array) : null,
      hadZone: typeof geometry.getAttribute === 'function' ? Boolean(geometry.getAttribute('zone')) : false,
      hadAo: typeof geometry.getAttribute === 'function' ? Boolean(geometry.getAttribute('ao')) : false,
      children: Array.from(scene.children || []),
      fog: scene.fog ?? null,
    };
    return original;
  }

  function disposeAlternate(made) {
    if (!made) return;
    try {
      const sky = made.sky;
      if (sky && sky.parent === scene) scene.remove(sky);
      if (sky && sky.geometry && typeof sky.geometry.dispose === 'function') sky.geometry.dispose();
      if (sky && sky.material && typeof sky.material.dispose === 'function') sky.material.dispose();
      const mats = made.materials;
      if (mats && matteDisposable(mats.land, original && original.material)) {
        mats.land.dispose();
      }
    } catch {
      // Rollback must never throw.
    }
  }

  function matteDisposable(material, originalMaterial) {
    return Boolean(material && material !== originalMaterial && typeof material.dispose === 'function');
  }

  // Put the exact original floor back: original material, original vertex colour
  // array, original geometry attributes, original scene children and fog.
  function restoreOriginal() {
    if (!canRestore()) {
      candidate = null;
      active = false;
      return false;
    }
    for (const child of Array.from(scene.children || [])) {
      if (!original.children.includes(child)) scene.remove(child);
    }
    if (original.colorAttribute) {
      const current = typeof geometry.getAttribute === 'function'
        ? geometry.getAttribute('color')
        : null;
      if (original.colorArray) {
        if (current === original.colorAttribute && current.array && current.array.length === original.colorArray.length) {
          current.array.set(original.colorArray);
          current.needsUpdate = true;
        } else if (typeof geometry.setAttribute === 'function') {
          original.colorAttribute.array.set(original.colorArray);
          original.colorAttribute.needsUpdate = true;
          geometry.setAttribute('color', original.colorAttribute);
        }
      }
    } else if (typeof geometry.getAttribute === 'function' && geometry.getAttribute('color') &&
      typeof geometry.deleteAttribute === 'function') {
      geometry.deleteAttribute('color');
    }
    if (!original.hadZone && typeof geometry.getAttribute === 'function' && geometry.getAttribute('zone') &&
      typeof geometry.deleteAttribute === 'function') {
      geometry.deleteAttribute('zone');
    }
    if (!original.hadAo && typeof geometry.getAttribute === 'function' && geometry.getAttribute('ao') &&
      typeof geometry.deleteAttribute === 'function') {
      geometry.deleteAttribute('ao');
    }
    terrain.material = original.material;
    scene.fog = original.fog;
    const made = candidate;
    candidate = null;
    active = false;
    disposeAlternate(made);
    return true;
  }

  function enable() {
    requested = true;
    if (active && candidate) return true;
    if (!terrain || !geometry || typeof geometry.getAttribute !== 'function' ||
        !geometry.getAttribute('position')) {
      failed = true;
      reason = 'terrain-mesh-missing';
      mode = SAFE_FALLBACK_MODE;
      return false;
    }
    failed = false;
    reason = '';
    mode = ORIGINAL_MODE;
    snapshotOriginal();
    let made = null;
    try {
      made = applyTidewalkGroundCandidate(scene, materialOptions);
    } catch (error) {
      candidate = null;
      restoreOriginal();
      failed = true;
      reason = 'apply-failed' + (errorText(error) ? ': ' + errorText(error) : '');
      mode = SAFE_FALLBACK_MODE;
      return false;
    }
    if (!made || made.mode !== FIELD_LAND_MODE) {
      // The candidate's own fallback still changes the palette. For the
      // integrated copy, any unavailable shader path must show the original
      // floor instead of a third look.
      const why = made && made.reason ? made.reason : 'field-land-shader-unavailable';
      candidate = made || null;
      restoreOriginal();
      failed = true;
      reason = why;
      mode = SAFE_FALLBACK_MODE;
      return false;
    }
    candidate = made;
    active = true;
    failed = false;
    reason = '';
    mode = FIELD_LAND_MODE;
    return true;
  }

  function disable() {
    requested = false;
    restoreOriginal();
    failed = false;
    reason = '';
    mode = ORIGINAL_MODE;
    return true;
  }

  function toggle() {
    if (requested) {
      disable();
      return false;
    }
    enable();
    return active;
  }

  // Safe GPU/runtime failure entry. Only affects an actually requested alternate;
  // with the default original view this is a no-op so unrelated renderer errors
  // keep their original behaviour.
  function handleGpuFailure(why = 'gpu-failure') {
    if (!requested && !active && !candidate) return false;
    if (!active && !candidate) return false;
    restoreOriginal();
    failed = true;
    reason = String(why || 'gpu-failure');
    mode = SAFE_FALLBACK_MODE;
    return true;
  }

  function update(camera, pose = null) {
    if (!active || !candidate) return false;
    try {
      return candidate.update(camera, pose);
    } catch (error) {
      handleGpuFailure('update-failed' + (errorText(error) ? ': ' + errorText(error) : ''));
      return false;
    }
  }

  function snapshot() {
    const inner = candidate && typeof candidate.snapshot === 'function'
      ? candidate.snapshot()
      : null;
    return Object.freeze({
      requested,
      active,
      failed,
      mode,
      reason,
      applied: Boolean(active && candidate && candidate.applied),
      terrainName: TERRAIN_NAME,
      vertexCount: geometry && typeof geometry.getAttribute === 'function' &&
        geometry.getAttribute('position') ? geometry.getAttribute('position').count : 0,
      landShader: Boolean(active && inner && inner.landShader),
      sky: Boolean(active && inner && inner.sky),
      hour: inner && inner.hour !== undefined ? inner.hour : null,
    });
  }

  if (requested) enable();

  return Object.freeze({
    get requested() { return requested; },
    get active() { return active; },
    get failed() { return failed; },
    get mode() { return mode; },
    get reason() { return reason; },
    enable,
    disable,
    toggle,
    update,
    handleGpuFailure,
    snapshot,
  });
}
