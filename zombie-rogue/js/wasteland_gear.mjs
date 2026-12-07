// 世紀末外観アクセサリ（眼帯・ゴーグル・ガスマスク・バンダナ・モヒカン・角・トゲ肩当て）
// survivor.glb の Head / Chest ボーンへ 1ドローコール統合メッシュとして装着する。
// 女の子モデル（friendly_girl / girl_casual / girl_trader / girl_bandit）には使用しない。
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { applyHeightFog } from './render_profile.mjs?v=113';

const ACCESSORIES = ['eyepatch', 'goggles', 'gasmask', 'bandana', 'horns'];

function seeded(seed = 1) {
  let s = (Math.imul(Math.floor(seed * 100000) || 1, 2654435761) >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * ロールとルックから世紀末アクセサリ構成を決定する（純関数）
 */
export function resolveWastelandGear(role, look = {}, seed = 1) {
  if (role === 'girl' || role === 'resident') return { head: [], chest: [] };
  const rng = seeded(seed);
  const accent = look?.accentColor ?? (role === 'zombie' ? 0x6b7c54 : 0xc84b36);
  const primary = look?.primaryColor ?? (role === 'zombie' ? 0x4b5448 : 0x444c54);
  const hairCol = look?.hairColor ?? (role === 'zombie' ? 0x2d332c : 0x2b221c);

  let acc = look?.accessory;
  let mohawk = look?.hairStyle === 'mohawk';
  let spikes = Boolean(look?.armorVisual || look?.outfit === 'scrap_plate' || look?.outfit === 'knight_armor');

  if (role === 'player') {
    // 主人公は未装備でもおでこゴーグル＋首バンダナで世紀末サバイバー感を演出
    if (!acc || acc === 'none') acc = 'goggles';
  } else if (role === 'human') {
    if (!acc || acc === 'none') {
      acc = rng() < 0.85 ? ACCESSORIES[Math.floor(rng() * ACCESSORIES.length)] : 'none';
    }
    if (!mohawk && rng() < 0.42) mohawk = true;
    if (!spikes && rng() < 0.45) spikes = true;
  } else if (role === 'zombie') {
    if (!acc || acc === 'none') {
      acc = rng() < 0.72 ? ACCESSORIES[Math.floor(rng() * 4)] : 'none';
    }
    if (!mohawk && rng() < 0.28) mohawk = true;
    if (!spikes && rng() < 0.25) spikes = true;
  }

  const head = [];
  const chest = [];

  // ── 眼帯（右目カバー＋斜め黒ストラップ） ──
  if (acc === 'eyepatch') {
    head.push(
      { w: 0.068, h: 0.052, d: 0.022, x: 0.042, y: 0.128, z: -0.106, color: 0x16181a },
      { w: 0.215, h: 0.018, d: 0.215, x: 0, y: 0.14, z: -0.004, rz: -0.18, color: 0x1a1c1f },
    );
  }

  // ── ゴーグル（フレーム＋光るレンズ＋バンド） ──
  if (acc === 'goggles') {
    const lensCol = role === 'player' ? 0xe8b85a : role === 'zombie' ? 0x82b860 : 0x58d8f0;
    const gy = role === 'player' ? 0.172 : 0.132;
    const gz = role === 'player' ? -0.102 : -0.11;
    head.push(
      { w: 0.185, h: 0.048, d: 0.036, x: 0, y: gy, z: gz, color: 0x2a2f34 },
      { w: 0.064, h: 0.042, d: 0.022, x: -0.046, y: gy, z: gz - 0.014, color: lensCol },
      { w: 0.064, h: 0.042, d: 0.022, x: 0.046, y: gy, z: gz - 0.014, color: lensCol },
      { w: 0.215, h: 0.024, d: 0.21, x: 0, y: gy, z: -0.005, color: 0x262422 },
    );
  }

  // ── ガスマスク（防毒本体＋左右フィルター＋緑レンズ＋バンド） ──
  if (acc === 'gasmask') {
    head.push(
      { w: 0.155, h: 0.13, d: 0.08, x: 0, y: 0.075, z: -0.108, color: 0x262c28 },
      { w: 0.058, h: 0.058, d: 0.065, x: -0.072, y: 0.042, z: -0.128, ry: 0.25, color: 0x4b564e },
      { w: 0.058, h: 0.058, d: 0.065, x: 0.072, y: 0.042, z: -0.128, ry: -0.25, color: 0x4b564e },
      { w: 0.052, h: 0.042, d: 0.024, x: -0.042, y: 0.128, z: -0.122, color: 0x98e664 },
      { w: 0.052, h: 0.042, d: 0.024, x: 0.042, y: 0.128, z: -0.122, color: 0x98e664 },
      { w: 0.215, h: 0.026, d: 0.21, x: 0, y: 0.12, z: -0.005, color: 0x202522 },
    );
  }

  // ── 口元バンダナマスク ──
  if (acc === 'bandana' || role === 'player') {
    const by = role === 'player' ? 0.02 : 0.065;
    const bz = role === 'player' ? -0.088 : -0.106;
    const bCol = role === 'player' ? 0x8f3c2e : accent;
    head.push(
      { w: 0.195, h: 0.072, d: 0.065, x: 0, y: by, z: bz, color: bCol },
      { w: 0.205, h: 0.045, d: 0.19, x: 0, y: by + 0.005, z: -0.008, color: bCol },
    );
  }

  // ── 世紀末モヒカンヘアー（5段トサカ） ──
  if (mohawk) {
    const mohawkCol = role === 'human' && rng() < 0.65 ? accent : hairCol;
    for (let i = 0; i < 5; i++) {
      const f = i / 4;
      head.push({
        w: 0.048 - f * 0.008,
        h: 0.115 - Math.abs(f - 0.35) * 0.04,
        d: 0.055,
        x: 0,
        y: 0.245 + Math.sin(f * Math.PI) * 0.025,
        z: -0.065 + f * 0.175,
        rx: -0.35 + f * 0.72,
        color: mohawkCol,
      });
    }
  }

  // ── 骨の角（ホーン） ──
  if (acc === 'horns') {
    for (const side of [-1, 1]) {
      head.push(
        { w: 0.036, h: 0.11, d: 0.036, x: side * 0.092, y: 0.23, z: -0.02, rz: -side * 0.45, color: 0xd8cbb2 },
        { w: 0.024, h: 0.09, d: 0.024, x: side * 0.135, y: 0.30, z: -0.035, rz: -side * 0.15, color: 0xe6dcc8 },
      );
    }
  }

  // ── 世紀末トゲ肩当て（Chestボーン左右） ──
  if (spikes) {
    for (const side of [-1, 1]) {
      chest.push(
        { w: 0.14, h: 0.055, d: 0.17, x: side * 0.225, y: 0.185, z: 0.0, rz: -side * 0.22, color: primary },
        { w: 0.024, h: 0.085, d: 0.024, x: side * 0.26, y: 0.235, z: -0.035, rz: -side * 0.48, color: 0xb6bec4 },
        { w: 0.024, h: 0.085, d: 0.024, x: side * 0.26, y: 0.235, z: 0.035, rz: -side * 0.48, color: 0xb6bec4 },
      );
    }
  }

  return { head, chest };
}

function bakeGearMesh(THREE, parts, sharedMat) {
  if (!parts?.length) return null;
  const geos = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();

  for (const p of parts) {
    const g = new THREE.BoxGeometry(p.w, p.h, p.d).toNonIndexed();
    euler.set(p.rx || 0, p.ry || 0, p.rz || 0);
    quat.setFromEuler(euler);
    pos.set(p.x || 0, p.y || 0, p.z || 0);
    mat4.compose(pos, quat, scale);
    g.applyMatrix4(mat4);

    col.setHex(p.color ?? 0x808080);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  }

  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, sharedMat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * survivor.glb の Head / Chest ボーンへ世紀末アクセサリを装着する
 */
export function attachWastelandGear(THREE, root, role, look = {}, seed = 1) {
  const plan = resolveWastelandGear(role, look, seed);
  if (!plan.head.length && !plan.chest.length) return null;

  const mat = applyHeightFog(new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.15,
  }));

  const meshes = [];
  const headBone = root.getObjectByName('Head');
  const chestBone = root.getObjectByName('Chest');

  if (headBone && plan.head.length) {
    const m = bakeGearMesh(THREE, plan.head, mat);
    if (m) {
      headBone.add(m);
      meshes.push(m);
    }
  }
  if (chestBone && plan.chest.length) {
    const m = bakeGearMesh(THREE, plan.chest, mat);
    if (m) {
      chestBone.add(m);
      meshes.push(m);
    }
  }

  return {
    setVisible(v) {
      for (const m of meshes) m.visible = v;
    },
    dispose() {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry?.dispose?.();
      }
      mat.dispose();
    },
  };
}
