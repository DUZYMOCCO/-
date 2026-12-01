// 3Dボクセル着せ替えビルダー：人間敵（5.7頭身ベイク人型・8クラン・表情5種・髪型・衣装）＆プレイヤー防具の見た目生成
// zombie-tps のモデル構造（model.head / model.body / model.arms / model.legs）に安全に着脱し、プール再利用時は完全に復元する。
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { buildHumanPartBlueprint } from './human_rig_parts.mjs?v=29';
import { buildPlayerPartBlueprint } from './player_rig_parts.mjs?v=33';

export function createCharVisuals(THREE) {
  const matCache = new Map();
  const bakedMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const tmpColor = new THREE.Color();
  const tmpMat4 = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  const mat = (color, opts = {}) => {
    const key = `${color}_${opts.emissive || 0}_${opts.side || 0}`;
    if (!matCache.has(key)) {
      matCache.set(key, new THREE.MeshLambertMaterial({
        color,
        emissive: opts.emissive || 0x000000,
        side: opts.side ?? THREE.FrontSide,
      }));
    }
    return matCache.get(key);
  };

  function makeUnitGeo(shape) {
    if (shape === 'tank') return new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    if (shape === 'peak') return new THREE.ConeGeometry(0.5, 1, 8);
    if (shape === 'leaf') return new THREE.IcosahedronGeometry(0.5, 0);
    return new THREE.BoxGeometry(1, 1, 1);
  }

  /**
   * 複数パーツ（box/tank/peak/leaf）を頂点カラー付き1メッシュへベイク統合する（通常1＋発光1ドローコール）
   */
  function bakeParts(parts, px = 0, py = 0, pz = 0) {
    const grp = new THREE.Group();
    const geos = [];
    for (const p of parts || []) {
      const sh = p.shape || 'box';
      if (p.emissive) {
        const eg = makeUnitGeo(sh);
        eg.scale(p.w, p.h, p.d);
        const m = new THREE.Mesh(eg, mat(p.color, { emissive: p.emissive }));
        m.position.set(p.x - px, p.y - py, p.z - pz);
        if (p.rx || p.ry || p.rz) m.rotation.set(p.rx, p.ry, p.rz);
        grp.add(m);
        continue;
      }
      const g = makeUnitGeo(sh);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();
      tmpPos.set(p.x - px, p.y - py, p.z - pz);
      tmpEuler.set(p.rx || 0, p.ry || 0, p.rz || 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(p.w, p.h, p.d);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      nonIdx.applyMatrix4(tmpMat4);
      if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
      const count = nonIdx.attributes.position.count;
      const colors = new Float32Array(count * 3);
      tmpColor.setHex(p.color);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
      nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geos.push(nonIdx);
    }
    tmpScale.set(1, 1, 1);
    if (geos.length > 0) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (merged) grp.add(new THREE.Mesh(merged, bakedMat));
    }
    return grp;
  }

  const addBox = (parent, w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0, opts = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  function clearAttached(model) {
    if (model?.zrHiddenBase && model.meshes) {
      for (const m of model.meshes) m.visible = true;
      model.zrHiddenBase = false;
    }
    if (!model?.zrCosmetics) return;
    for (const grp of model.zrCosmetics) {
      grp.removeFromParent();
      grp.traverse((o) => { o.geometry?.dispose?.(); });
    }
    model.zrCosmetics = [];
  }

  /**
   * 人間敵向け：元の2.5頭身ゾンビメッシュを隠し、5.7頭身のベイク人型（6部位＝6ドローコール）をボーンへ装着
   */
  function applyHumanRig(model, look, role = 'bandit', rng = Math.random) {
    if (!model || !look) return;
    clearAttached(model);
    if (model.meshes) {
      for (const m of model.meshes) m.visible = false;
      model.zrHiddenBase = true;
    }
    const bp = buildHumanPartBlueprint(look, { role, facingZ: -1, rng });
    const created = [];
    const attach = (parent, parts, px, py, pz) => {
      if (!parent || !parts?.length) return;
      const g = bakeParts(parts, px, py, pz);
      parent.add(g);
      created.push(g);
    };
    attach(model.head, bp.head, 0, 1.46, 0);
    attach(model.body, bp.body, 0, 0.72, 0);
    attach(model.arms?.[0], bp.arms.left, -0.38, 1.36, 0);
    attach(model.arms?.[1], bp.arms.right, 0.38, 1.36, 0);
    attach(model.legs?.[0], bp.legs.left, -0.13, 0.72, 0);
    attach(model.legs?.[1], bp.legs.right, 0.13, 0.72, 0);
    model.zrCosmetics = created;
  }

  /**
   * 主人公向け：角ばった2.5頭身メッシュを隠し、5.7頭身ベイク人型＋装備中4部位防具を6部位ピボットへ装着
   */
  function applyPlayerRig(playerModel, armorEquipped = {}) {
    if (!playerModel) return;
    clearAttached(playerModel);
    if (playerModel.roleMeshes) {
      for (const m of playerModel.roleMeshes) m.visible = false;
      playerModel.zrHiddenPlayerBase = true;
    }
    const bp = buildPlayerPartBlueprint(armorEquipped, { expression: 'calm', facingZ: -1 });
    const created = [];
    const attach = (parent, parts, px, py, pz) => {
      if (!parent || !parts?.length) return;
      const g = bakeParts(parts, px, py, pz);
      parent.add(g);
      created.push(g);
    };
    attach(playerModel.headPivot, bp.head, 0, 1.46, 0);
    attach(playerModel.torso, bp.body, 0, 0.74, 0);
    attach(playerModel.armL, bp.arms.left, -0.33, 1.36, 0);
    attach(playerModel.armR, bp.arms.right, 0.33, 1.36, 0);
    if (playerModel.armL?.rotation) playerModel.armL.rotation.order = 'YXZ';
    if (playerModel.armR?.rotation) playerModel.armR.rotation.order = 'YXZ';
    attach(playerModel.legs?.[0], bp.legs.left, -0.13, 0.74, 0);
    attach(playerModel.legs?.[1], bp.legs.right, 0.13, 0.74, 0);
    playerModel.zrCosmetics = created;
  }

  /**
   * 外見レシピ（clan_looks.mjs の rollHumanLook 出力や防具レシピ）を3Dモデルへ装着する
   * head の正面は -z 方向。
   */
  function applyLook(model, look) {
    if (!model || !look) return;
    clearAttached(model);
    const created = [];
    const head = model.head || model.headPivot;
    const body = model.body || model.torso;
    const accent = look.accentColor ?? 0xd94b38;
    const primary = look.primaryColor ?? 0x4b5346;
    const hairCol = look.hairColor ?? 0x2a221c;

    // ── 頭部パーツ（顔・耳・髪型・兜・ヒゲ・アクセサリ） ────────
    if (head) {
      const hg = new THREE.Group();
      hg.name = 'zr-head-cosmetics';
      const skin = look.skinTone ?? 0xe2b896;

      // 人間らしい顔パーツ（正面 = -z。ガスマスク時は覆われるため省略）
      if (look.accessory !== 'gasmask') {
        // 白目＋瞳（黒目）＋眉毛
        addBox(hg, 0.09, 0.06, 0.025, 0xf6f8fa, -0.1, 0.04, -0.228);
        addBox(hg, 0.09, 0.06, 0.025, 0xf6f8fa, 0.1, 0.04, -0.228);
        addBox(hg, 0.048, 0.052, 0.03, 0x1b2024, -0.095, 0.038, -0.236);
        addBox(hg, 0.048, 0.052, 0.03, 0x1b2024, 0.095, 0.038, -0.236);
        addBox(hg, 0.11, 0.026, 0.03, hairCol, -0.1, 0.105, -0.232, 0, 0, -0.08);
        addBox(hg, 0.11, 0.026, 0.03, hairCol, 0.1, 0.105, -0.232, 0, 0, 0.08);
        // 立体的な鼻＆口
        addBox(hg, 0.055, 0.075, 0.055, skin, 0, -0.025, -0.242);
        addBox(hg, 0.12, 0.028, 0.028, 0x7d4c42, 0, -0.115, -0.232);
      }
      // 両耳（ヘルメット・フード以外）
      if (look.hairStyle !== 'helmet' && look.hairStyle !== 'hood') {
        addBox(hg, 0.05, 0.11, 0.07, skin, -0.24, 0.0, 0.0);
        addBox(hg, 0.05, 0.11, 0.07, skin, 0.24, 0.0, 0.0);
      }

      // 髪型・被り物
      switch (look.hairStyle) {
        case 'mohawk':
          addBox(hg, 0.11, 0.22, 0.44, hairCol, 0, 0.34, 0.02);
          break;
        case 'spiky':
          addBox(hg, 0.46, 0.12, 0.46, hairCol, 0, 0.26, 0.01);
          addBox(hg, 0.46, 0.18, 0.08, hairCol, 0, 0.12, 0.22);
          addBox(hg, 0.12, 0.14, 0.12, hairCol, -0.14, 0.36, -0.05, 0, 0, 0.3);
          addBox(hg, 0.12, 0.14, 0.12, hairCol, 0.14, 0.36, -0.05, 0, 0, -0.3);
          addBox(hg, 0.12, 0.16, 0.12, hairCol, 0, 0.38, 0.06, -0.25, 0, 0);
          break;
        case 'long':
          addBox(hg, 0.48, 0.13, 0.48, hairCol, 0, 0.26, 0.02);
          addBox(hg, 0.48, 0.44, 0.14, hairCol, 0, 0.02, 0.22);
          addBox(hg, 0.07, 0.3, 0.16, hairCol, -0.23, 0.06, -0.08);
          addBox(hg, 0.07, 0.3, 0.16, hairCol, 0.23, 0.06, -0.08);
          break;
        case 'ponytail':
          addBox(hg, 0.46, 0.13, 0.46, hairCol, 0, 0.26, 0);
          addBox(hg, 0.46, 0.18, 0.1, hairCol, 0, 0.12, 0.21);
          addBox(hg, 0.14, 0.34, 0.14, hairCol, 0, 0.08, 0.3, 0.35, 0, 0);
          addBox(hg, 0.16, 0.06, 0.16, accent, 0, 0.22, 0.25);
          break;
        case 'hood':
          addBox(hg, 0.52, 0.14, 0.52, primary, 0, 0.28, 0.02);
          addBox(hg, 0.52, 0.46, 0.12, primary, 0, 0.05, 0.24);
          addBox(hg, 0.08, 0.42, 0.44, primary, -0.24, 0.06, 0.04);
          addBox(hg, 0.08, 0.42, 0.44, primary, 0.24, 0.06, 0.04);
          break;
        case 'helmet':
          addBox(hg, 0.52, 0.26, 0.52, 0x3b444c, 0, 0.22, 0);
          addBox(hg, 0.48, 0.08, 0.12, accent, 0, 0.08, -0.24);
          addBox(hg, 0.08, 0.24, 0.54, accent, 0, 0.34, 0);
          break;
        default:
          // 短髪ベース（のっぺり坊主を避け自然な前髪＆後頭部）
          if (look.hairStyle !== 'bald') {
            addBox(hg, 0.46, 0.11, 0.46, hairCol, 0, 0.24, 0.01);
            addBox(hg, 0.46, 0.16, 0.08, hairCol, 0, 0.12, 0.21);
          }
          break;
      }

      // ヒゲ
      switch (look.beard) {
        case 'stubble':
          addBox(hg, 0.42, 0.12, 0.06, hairCol, 0, -0.14, -0.22);
          break;
        case 'mustache':
          addBox(hg, 0.28, 0.06, 0.07, hairCol, 0, -0.06, -0.24);
          break;
        case 'goatee':
          addBox(hg, 0.18, 0.16, 0.08, hairCol, 0, -0.17, -0.23);
          break;
        case 'full_beard':
          addBox(hg, 0.44, 0.24, 0.12, hairCol, 0, -0.16, -0.22);
          addBox(hg, 0.3, 0.16, 0.1, hairCol, 0, -0.3, -0.21);
          break;
        default:
          break;
      }

      // アクセサリ
      switch (look.accessory) {
        case 'eyepatch':
          addBox(hg, 0.14, 0.1, 0.05, 0x141414, 0.1, 0.05, -0.24);
          addBox(hg, 0.46, 0.03, 0.46, 0x141414, 0, 0.08, 0, 0, 0, -0.22);
          break;
        case 'goggles':
          addBox(hg, 0.44, 0.12, 0.08, 0x2c3238, 0, 0.1, -0.24);
          addBox(hg, 0.14, 0.09, 0.09, 0x6ce5ff, -0.11, 0.1, -0.25, 0, 0, 0, { emissive: 0x185870 });
          addBox(hg, 0.14, 0.09, 0.09, 0x6ce5ff, 0.11, 0.1, -0.25, 0, 0, 0, { emissive: 0x185870 });
          break;
        case 'bandana':
          addBox(hg, 0.46, 0.16, 0.12, accent, 0, -0.1, -0.22);
          break;
        case 'gasmask':
          addBox(hg, 0.36, 0.22, 0.16, 0x262c28, 0, -0.06, -0.25);
          addBox(hg, 0.12, 0.12, 0.14, 0x4b564e, -0.14, -0.12, -0.3);
          addBox(hg, 0.12, 0.12, 0.14, 0x4b564e, 0.14, -0.12, -0.3);
          addBox(hg, 0.12, 0.08, 0.06, 0x9ef06a, -0.09, 0.04, -0.26, 0, 0, 0, { emissive: 0x245512 });
          addBox(hg, 0.12, 0.08, 0.06, 0x9ef06a, 0.09, 0.04, -0.26, 0, 0, 0, { emissive: 0x245512 });
          break;
        case 'scar':
          addBox(hg, 0.04, 0.2, 0.04, 0xa82828, -0.1, 0.02, -0.24, 0, 0, 0.35);
          break;
        case 'horns':
          addBox(hg, 0.08, 0.26, 0.08, 0xe8dcc4, -0.22, 0.3, -0.05, 0.25, 0, 0.45);
          addBox(hg, 0.08, 0.26, 0.08, 0xe8dcc4, 0.22, 0.3, -0.05, 0.25, 0, -0.45);
          break;
        default:
          break;
      }

      if (hg.children.length) {
        head.add(hg);
        created.push(hg);
      }
    }

    // ── 胴体パーツ（襟・ベルト・鎧プレート・肩当て・マント） ─────────
    if (body) {
      const bg = new THREE.Group();
      bg.name = 'zr-body-cosmetics';
      // 襟＆腰ベルト（単なる箱を服らしい造形へ）
      addBox(bg, 0.46, 0.08, 0.34, accent, 0, 0.34, 0);
      addBox(bg, 0.58, 0.09, 0.33, 0x2c241e, 0, -0.24, 0);
      addBox(bg, 0.12, 0.1, 0.06, 0xd9b86c, 0, -0.24, -0.17);

      // 鎧・タクティカル・肩当て
      if (look.outfit === 'scrap_plate' || look.outfit === 'tactical' || look.outfit === 'knight_armor' || look.armorVisual) {
        const armorCol = look.outfit === 'knight_armor' ? 0x3b444d : look.outfit === 'tactical' ? 0x262f33 : 0x6e736d;
        // 胸甲プレート
        addBox(bg, 0.62, 0.46, 0.36, armorCol, 0, 0.12, 0);
        // 肩当て（ポールダー）
        addBox(bg, 0.24, 0.22, 0.34, accent, -0.42, 0.28, 0, 0, 0, 0.2);
        addBox(bg, 0.24, 0.22, 0.34, accent, 0.42, 0.28, 0, 0, 0, -0.2);
      } else if (look.outfit === 'chainmail') {
        addBox(bg, 0.6, 0.5, 0.34, 0x8b959e, 0, 0.08, 0);
      } else if (look.outfit === 'leather') {
        addBox(bg, 0.58, 0.44, 0.33, 0x6b4428, 0, 0.1, 0);
      }

      // マント（背面 +z 方向）
      switch (look.cape) {
        case 'tattered':
          addBox(bg, 0.54, 0.78, 0.06, primary, 0, -0.04, 0.22, 0.18, 0, 0);
          break;
        case 'clan_banner':
          addBox(bg, 0.64, 0.96, 0.06, accent, 0, -0.1, 0.24, 0.2, 0, 0);
          addBox(bg, 0.22, 0.62, 0.07, primary, 0, -0.06, 0.25, 0.2, 0, 0);
          break;
        case 'fur_cape':
          addBox(bg, 0.76, 0.2, 0.38, 0xd8cfc2, 0, 0.34, 0.08);
          addBox(bg, 0.64, 0.88, 0.08, primary, 0, -0.08, 0.24, 0.18, 0, 0);
          break;
        case 'hooded_cloak':
          addBox(bg, 0.66, 0.92, 0.07, primary, 0, -0.08, 0.23, 0.16, 0, 0);
          break;
        default:
          break;
      }

      if (bg.children.length) {
        body.add(bg);
        created.push(bg);
      }
    }

    model.zrCosmetics = created;
  }

  return {
    applyLook,
    applyHumanRig,
    applyPlayerRig,
    bakeParts,
    clearAttached,
    dispose() {
      bakedMat.dispose();
      for (const m of matCache.values()) m.dispose();
      matCache.clear();
    },
  };
}
