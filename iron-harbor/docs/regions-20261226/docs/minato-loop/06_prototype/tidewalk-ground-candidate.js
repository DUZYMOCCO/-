// 隔離候補: ミナト潮路3D（非公開試作）の路面・地面の読みやすさだけを直す。
// Existing previews are never edited; only the isolated candidate page imports
// this module. It keeps the existing tidewalk terrain geometry, 3D models,
// enemies, judgement and camera where they are and changes only how the ground
// is painted and lit:
//
//   1) The existing 2D terrain palette (terrainColorAt in the tidewalk scene) was
//      written straight into a vertex-colour buffer that Three treats as linear.
//      With outputColorSpace = SRGBColorSpace the renderer lifted every colour
//      again (road 138,128,106 -> ~194,186,168; shallow ~170,166,166 -> ~220,218,218),
//      which is the big pale slab seen against the dark background. The palette
//      is converted to the renderer's linear working space here. No colour is
//      invented and the original terrainColorAt stays untouched.
//
//   2) The existing field ground shader and lighting in 03_field/material.js
//      (makeMaterials: wet pools, ruts, salt, damp roadbed, sun/hemisphere
//      uniforms, painted sky and haze) are attached to the SAME terrain mesh,
//      using zone values from the existing 03_field/world.js climate() and a
//      state built from the existing makeState() (default field hour 15.1).
//      The field's wet harbor picture replaces the unlit flat fill. No new
//      THREE.Light, texture, image or external asset is created; the hemi/sun
//      lights made by makeMaterials are removed from this scene again so any
//      existing lit models keep exactly the lights they already had.
//
// 既存資産が使えない環境（canvas の無い Node などで makeMaterials が失敗した
// 場合）は、色変換済みの既存パレット + 既存 MeshBasicMaterial に戻すだけで、
// 代役の色・画像・シェーダーは入れない。その場合は mode に理由を残す。
//
// Pure module: no DOM, clock, storage, network, random or new art of its own.
import * as T from '../../../03_field/vendor/three.module.min.js';
import {makeMaterials} from '../../../03_field/material.js';
import {makeState} from '../../../03_field/travel.js';
import {climate} from '../../../03_field/world.js';
import {lightingAt} from '../../../03_field/observation.js';
import {terrainColorAt} from './tidewalk-3d-scene.js';

export const TERRAIN_NAME = '地形（試作区画）';
export const FIELD_LAND_MODE = 'field-land-shader';
export const FALLBACK_MODE = 'linear-palette-fallback';
export const FALLBACK_REASON = 'field-materials-unavailable';
// Existing minato page camera far is 700 and the existing sky dome radius is
// 1230 (03_field/material.js). Fit that same dome inside the unchanged camera
// by uniform scale; its direction shader only uses normalised position, so the
// painted sky itself is unchanged.
export const CAMERA_FAR = 700;
export const SKY_RADIUS = 1230;
export const SKY_FIT_SCALE = 0.5;

// sRGB byte (authored 2D palette) -> linear working-space channel.
export function srgbToLinearChannel(value) {
  const c = Math.max(0, Math.min(255, Number.isFinite(value) ? value : 0)) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// Existing terrainColorAt (sRGB bytes) -> linear vertex colour.
export function terrainColorLinearAt(x, z) {
  const rgb = terrainColorAt(x, z);
  return [srgbToLinearChannel(rgb[0]), srgbToLinearChannel(rgb[1]), srgbToLinearChannel(rgb[2])];
}

// Same four masks world.js stores per terrain vertex (zones[4*q..4*q+3]):
// [road, shallow, snow, forest] from the existing climate().
export function zoneAt(x, z) {
  const c = climate(x, z);
  return [c.road, c.shallow, c.snow, c.forest];
}

// Linear vertex colour -> displayed sRGB byte (test/diagnostic helper only).
export function linearToSrgbByte(value) {
  const c = Math.max(0, Math.min(1, value));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(1, s)) * 255);
}

export function applyTidewalkGroundCandidate(scene, {
  createMaterials = makeMaterials,
  createState = makeState,
  terrainName = TERRAIN_NAME,
} = {}) {
  const terrain = scene && typeof scene.getObjectByName === 'function'
    ? scene.getObjectByName(terrainName)
    : null;
  const geometry = terrain ? terrain.geometry : null;
  if (!terrain || !geometry || typeof geometry.getAttribute !== 'function' ||
      !geometry.getAttribute('position')) {
    return Object.freeze({
      applied: false,
      mode: 'none',
      reason: 'terrain-mesh-missing',
      terrain: null,
      materials: null,
      sky: null,
      state: null,
      update: () => false,
      snapshot: () => Object.freeze({applied: false, mode: 'none', reason: 'terrain-mesh-missing'}),
    });
  }
  const position = geometry.getAttribute('position');
  const count = position.count;

  // 1) Existing palette -> linear working space. This also keeps the original
  //    unlit material usable as the no-substitute fallback look.
  let colors = geometry.getAttribute('color');
  if (!colors || colors.count !== count || colors.itemSize !== 3) {
    colors = new T.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('color', colors);
  }
  for (let i = 0; i < count; i++) {
    const rgb = terrainColorLinearAt(position.getX(i), position.getZ(i));
    colors.setXYZ(i, rgb[0], rgb[1], rgb[2]);
  }
  colors.needsUpdate = true;

  // 2) Attributes the existing field ground shader (terrainV) reads: the same
  //    zone vec4 layout as geometry.js earth() and a neutral ao (no invented
  //    contact-occlusion data; the shader still applies its own car contact and
  //    the existing solar shadow atlas).
  if (!geometry.getAttribute('zone')) {
    const zone = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const [road, shallow, snow, forest] = zoneAt(position.getX(i), position.getZ(i));
      const k = i * 4;
      zone[k] = road; zone[k + 1] = shallow; zone[k + 2] = snow; zone[k + 3] = forest;
    }
    geometry.setAttribute('zone', new T.BufferAttribute(zone, 4));
  }
  if (!geometry.getAttribute('ao')) {
    geometry.setAttribute('ao', new T.BufferAttribute(new Float32Array(count).fill(1), 1));
  }

  const previousMaterial = terrain.material;
  const before = new Set(Array.from(scene.children || []));
  let materials = null;
  let sky = null;
  let mode = FALLBACK_MODE;
  let reason = FALLBACK_REASON;

  try {
    // Existing 03_field field look: wet ground shader + lighting uniforms + sky.
    materials = createMaterials(scene);
    // Drop only the lights makeMaterials just added. The ground shader reads
    // the same sun/hemisphere values from uniforms via materials.update();
    // any lit model in this scene must keep the lighting it already had.
    for (const child of Array.from(scene.children || [])) {
      if (!before.has(child) && child.isLight) scene.remove(child);
    }
    sky = materials.sky || null;
    if (sky) sky.scale.setScalar(SKY_FIT_SCALE);
    terrain.material = materials.land;
    mode = FIELD_LAND_MODE;
    reason = '';
  } catch (error) {
    // No substitute art: roll back to the corrected existing palette material.
    for (const child of Array.from(scene.children || [])) {
      if (!before.has(child)) scene.remove(child);
    }
    materials = null;
    sky = null;
    terrain.material = previousMaterial;
    mode = FALLBACK_MODE;
    reason = FALLBACK_REASON + (error && error.message ? ': ' + error.message : '');
  }

  let state = null;
  if (materials) {
    state = createState();
    state.day = lightingAt(state.hour).day;
    state.speed = 0;
    state.thermal = false;
  }

  function update(camera, pose = null) {
    if (!materials || !state || !camera) return false;
    if (pose && typeof pose === 'object') {
      const x = Number(pose.x), z = Number(pose.z), heading = Number(pose.heading);
      if (Number.isFinite(x)) state.x = x;
      if (Number.isFinite(z)) state.z = z;
      if (Number.isFinite(heading)) state.heading = heading;
    }
    state.day = lightingAt(state.hour).day;
    materials.update(state, camera);
    return true;
  }

  function snapshot() {
    return Object.freeze({
      applied: true,
      mode,
      reason,
      terrainName: terrain.name,
      vertexCount: count,
      zoneItemSize: geometry.getAttribute('zone') ? geometry.getAttribute('zone').itemSize : 0,
      aoItemSize: geometry.getAttribute('ao') ? geometry.getAttribute('ao').itemSize : 0,
      landShader: Boolean(materials && terrain.material === materials.land),
      sky: Boolean(sky),
      skyScale: sky ? sky.scale.x : null,
      hour: state ? state.hour : null,
    });
  }

  return Object.freeze({
    applied: true,
    get mode() { return mode; },
    get reason() { return reason; },
    terrain,
    materials,
    sky,
    state,
    previousMaterial,
    skyFitScale: SKY_FIT_SCALE,
    update,
    snapshot,
  });
}
