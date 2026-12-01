// 罠・乗り物（バイク・戦車・ヘリ）・ステルス視界のボクセル調3Dモデル管理
import { loadAnimeGirl } from './anime_girl.mjs?v=28';

export function createProps3D(scene, THREE) {
  const root = new THREE.Group();
  scene.add(root);

  const trapMeshes = new Map();
  const vehicleMeshes = new Map();
  const encMeshes = new Map();
  const smokeMeshes = new Map();
  const lureMeshes = new Map();
  const structMeshes = new Map();
  const houseMeshes = new Map();
  const visionPool = [];
  const matCache = new Map();

  const mat = (color, opts = {}) => {
    const key = `${color}_${opts.emissive || 0}_${opts.opacity ?? 1}_${opts.side || 0}`;
    if (!matCache.has(key)) {
      matCache.set(key, new THREE.MeshLambertMaterial({
        color,
        emissive: opts.emissive || 0x000000,
        transparent: opts.opacity != null && opts.opacity < 1,
        opacity: opts.opacity ?? 1,
        side: opts.side ?? THREE.FrontSide,
      }));
    }
    return matCache.get(key);
  };

  const box = (parent, w, h, d, color, x, y, z, opts = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ── 罠メッシュ ─────────────────────────────────────
  function makeTrapMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'spike') {
      box(g, 2.2, 0.08, 2.2, 0x4b585e, 0, 0.04, 0);
      const coneGeo = new THREE.ConeGeometry(0.11, 0.42, 4);
      const spikeMat = mat(0xcfd8dc);
      for (const sx of [-0.7, 0, 0.7]) {
        for (const sz of [-0.7, 0, 0.7]) {
          const sp = new THREE.Mesh(coneGeo, spikeMat);
          sp.position.set(sx, 0.25, sz);
          g.add(sp);
        }
      }
    } else if (kind === 'shock') {
      box(g, 0.8, 0.3, 0.8, 0x3b4856, 0, 0.15, 0);
      box(g, 0.26, 1.35, 0.26, 0x627c92, 0, 0.95, 0);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), mat(0x5ae6ff, { emissive: 0x1ca8d8 }));
      orb.position.set(0, 1.8, 0);
      g.add(orb);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 18).rotateX(-Math.PI / 2), mat(0x63e8ff, { emissive: 0x1ca8d8, opacity: 0.45, side: THREE.DoubleSide }));
      ring.position.y = 0.06;
      g.add(ring);
      g.userData.pulse = orb;
      g.userData.ring = ring;
    } else if (kind === 'mine') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.16, 10), mat(0x4b5346));
      base.position.y = 0.08;
      g.add(base);
      const led = box(g, 0.18, 0.09, 0.18, 0xff3b30, 0, 0.2, 0, { emissive: 0xcc1810 });
      g.userData.led = led;
    } else if (kind === 'decoy') {
      box(g, 0.65, 0.95, 0.65, 0x36423d, 0, 0.48, 0);
      box(g, 0.48, 0.36, 0.72, 0xf2c94c, 0, 0.72, 0, { emissive: 0x553d00 });
      const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 24).rotateX(-Math.PI / 2), mat(0xffd452, { emissive: 0x805a00, opacity: 0.55, side: THREE.DoubleSide }));
      wave.position.y = 0.08;
      g.add(wave);
      g.userData.wave = wave;
    }
    return g;
  }

  // ── 乗り物ボクセルメッシュ（前方向 = +z）──────────────
  function makeVehicleMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'bike') {
      // 武装バイク
      box(g, 0.52, 0.42, 1.85, 0xd94b38, 0, 0.62, 0);
      box(g, 0.32, 0.52, 0.52, 0x1e2226, 0, 0.32, 0.78);
      box(g, 0.34, 0.52, 0.52, 0x1e2226, 0, 0.32, -0.78);
      box(g, 0.92, 0.1, 0.12, 0x9aa6b2, 0, 0.98, 0.55);
      box(g, 0.14, 0.14, 0.7, 0x3a4046, -0.34, 0.72, 0.68);
      box(g, 0.14, 0.14, 0.7, 0x3a4046, 0.34, 0.72, 0.68);
      box(g, 0.24, 0.18, 0.12, 0xfff0a0, 0, 0.78, 0.96, { emissive: 0xc0a030 });
    } else if (kind === 'tank') {
      // ボクセル戦車
      box(g, 0.52, 0.62, 3.4, 0x262b24, -1.12, 0.31, 0);
      box(g, 0.52, 0.62, 3.4, 0x262b24, 1.12, 0.31, 0);
      box(g, 1.9, 0.78, 3.1, 0x556b46, 0, 0.72, 0);
      box(g, 1.4, 0.62, 1.45, 0x677e54, 0, 1.38, -0.1);
      box(g, 0.26, 0.26, 2.35, 0x3e4b35, 0, 1.42, 1.45);
      box(g, 0.34, 0.34, 0.28, 0x2b3426, 0, 1.42, 2.62);
    } else if (kind === 'heli') {
      // ボクセル戦闘ヘリ
      box(g, 1.4, 1.05, 2.9, 0x3e525c, 0, 1.1, 0.1);
      box(g, 1.25, 0.52, 0.85, 0x7fd6ff, 0, 1.2, 1.25, { emissive: 0x104058 });
      box(g, 0.36, 0.38, 2.3, 0x32434b, 0, 1.22, -2.1);
      box(g, 0.16, 0.85, 0.45, 0x28353c, 0, 1.55, -3.15);
      // スキッド
      box(g, 0.12, 0.12, 2.4, 0x222a2e, -0.82, 0.12, 0.1);
      box(g, 0.12, 0.12, 2.4, 0x222a2e, 0.82, 0.12, 0.1);
      // ロケットポッド
      box(g, 0.38, 0.32, 0.85, 0x4b4b4b, -0.95, 0.92, 0.35);
      box(g, 0.38, 0.32, 0.85, 0x4b4b4b, 0.95, 0.92, 0.35);
      // メインローター
      const rotor = new THREE.Group();
      rotor.position.set(0, 1.82, 0.1);
      box(rotor, 5.2, 0.06, 0.24, 0x1a2024, 0, 0, 0);
      box(rotor, 0.24, 0.06, 5.2, 0x1a2024, 0, 0, 0);
      g.add(rotor);
      // テールローター
      const tail = new THREE.Group();
      tail.position.set(0.18, 1.68, -3.15);
      box(tail, 0.06, 0.95, 0.12, 0x1a2024, 0, 0, 0);
      g.add(tail);
      g.userData.rotor = rotor;
      g.userData.tail = tail;
    }
    return g;
  }

  // ── 敵の視界コーンプール（スニーク中に近くの未発見ゾンビの視界を可視化）──
  const coneGeo = new THREE.CircleGeometry(1, 14, Math.PI / 2 - (55 * Math.PI) / 180, (110 * Math.PI) / 180);
  coneGeo.rotateX(-Math.PI / 2);
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffdf6b,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const humanVisionMat = new THREE.MeshBasicMaterial({
    color: 0xff7b42,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const targetMat = new THREE.MeshBasicMaterial({
    color: 0x5cff9a,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(coneGeo, visionMat);
    m.visible = false;
    m.renderOrder = 2;
    root.add(m);
    visionPool.push(m);
  }

  // ── エンカウンター・煙幕・石ころメッシュ ─────────────
  function makeEncounterMesh(kind) {
    const g = new THREE.Group();
    const col = kind === 'supply_drop' ? 0x38d9ff : kind === 'skirmish' ? 0xc06cff : 0xff9f38;
    box(g, 1.35, 0.85, 0.95, col, 0, 0.43, 0, { emissive: 0x221608 });
    box(g, 1.4, 0.16, 1.0, 0x2d3436, 0, 0.88, 0);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.35, 11, 8, 1, true),
      mat(col, { emissive: col, opacity: 0.28, side: THREE.DoubleSide })
    );
    beam.position.y = 5.5;
    g.add(beam);
    g.userData.beam = beam;
    return g;
  }

  function makeSmokeMesh(radius) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 8),
      mat(0xdce6e8, { opacity: 0.38, side: THREE.DoubleSide })
    );
    m.position.y = radius * 0.35;
    return m;
  }

  function makeLureMesh() {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.7, 20).rotateX(-Math.PI / 2),
      mat(0x98ffce, { emissive: 0x2a8858, opacity: 0.65, side: THREE.DoubleSide })
    );
    m.position.y = 0.08;
    return m;
  }

  // ── 防御建築＆生活クラフト設備メッシュ ────────────────
  function makeStructureMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'wood_fence') {
      for (const sx of [-1.1, -0.37, 0.37, 1.1]) box(g, 0.16, 1.18, 0.16, 0x6b4b2e, sx, 0.59, 0);
      box(g, 2.5, 0.14, 0.1, 0x825d3a, 0, 0.92, 0);
      box(g, 2.5, 0.14, 0.1, 0x825d3a, 0, 0.42, 0);
    } else if (kind === 'barbed_fence') {
      for (const sx of [-1.2, 0, 1.2]) box(g, 0.14, 1.45, 0.14, 0x4b565e, sx, 0.72, 0);
      for (const sy of [0.35, 0.75, 1.15]) box(g, 2.6, 0.06, 0.06, 0x9aa8b2, 0, sy, 0);
      for (const sx of [-0.9, -0.3, 0.3, 0.9]) {
        const coil = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), mat(0xc2ced6));
        coil.position.set(sx, 1.48, 0);
        g.add(coil);
      }
    } else if (kind === 'sandbag') {
      for (const sx of [-0.85, 0, 0.85]) box(g, 0.8, 0.32, 0.56, 0xa89474, sx, 0.16, 0);
      for (const sx of [-0.45, 0.45]) box(g, 0.82, 0.32, 0.52, 0x968262, sx, 0.48, 0);
      box(g, 1.1, 0.3, 0.46, 0xb29e7d, 0, 0.78, 0);
    } else if (kind === 'steel_wall') {
      box(g, 2.8, 1.9, 0.36, 0x4b5862, 0, 0.95, 0);
      for (const sx of [-1.1, 0, 1.1]) box(g, 0.22, 1.96, 0.46, 0x323c44, sx, 0.98, 0);
      box(g, 2.84, 0.18, 0.4, 0xd8a22a, 0, 0.22, 0);
    } else if (kind === 'watchtower') {
      for (const sx of [-0.72, 0.72]) for (const sz of [-0.72, 0.72]) box(g, 0.18, 2.7, 0.18, 0x5c4430, sx, 1.35, sz);
      box(g, 1.85, 0.18, 1.85, 0x725438, 0, 2.65, 0);
      for (const side of [-0.85, 0.85]) {
        box(g, 1.85, 0.48, 0.12, 0x4c5860, 0, 2.98, side);
        box(g, 0.12, 0.48, 1.85, 0x4c5860, side, 2.98, 0);
      }
      box(g, 0.52, 0.38, 0.75, 0x3b4852, 0, 3.35, 0);
      const lamp = box(g, 0.24, 0.24, 0.24, 0xffe478, 0, 3.68, 0, { emissive: 0xc09020 });
      g.userData.flame = lamp;
    } else if (kind === 'fireplace') {
      box(g, 1.3, 0.28, 1.0, 0x6b7075, 0, 0.14, 0);
      box(g, 0.26, 0.88, 0.92, 0x5d6268, -0.52, 0.68, 0);
      box(g, 0.26, 0.88, 0.92, 0x5d6268, 0.52, 0.68, 0);
      box(g, 1.3, 0.92, 0.24, 0x55595e, 0, 0.7, -0.38);
      box(g, 1.36, 0.22, 1.0, 0x777c82, 0, 1.18, 0);
      box(g, 0.62, 0.95, 0.56, 0x63686e, 0, 1.72, -0.16);
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), mat(0xff8426, { emissive: 0xd9480f }));
      flame.position.set(0, 0.52, 0.08);
      g.add(flame);
      g.userData.flame = flame;
    } else if (kind === 'cooking_table') {
      for (const sx of [-0.68, 0.68]) for (const sz of [-0.36, 0.36]) box(g, 0.14, 0.86, 0.14, 0x5e4128, sx, 0.43, sz);
      box(g, 1.65, 0.12, 0.92, 0x8a6440, 0, 0.88, 0);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.26, 10), mat(0x2e3438));
      pot.position.set(-0.34, 1.07, 0);
      g.add(pot);
      box(g, 0.36, 0.05, 0.32, 0xd8be94, 0.38, 0.96, 0.04);
      box(g, 0.36, 0.06, 0.36, 0xe08234, -0.34, 1.2, 0, { emissive: 0x5a2808 });
    } else if (kind === 'workbench') {
      for (const sx of [-0.74, 0.74]) for (const sz of [-0.38, 0.38]) box(g, 0.16, 0.88, 0.16, 0x563c24, sx, 0.44, sz);
      box(g, 1.76, 0.14, 0.96, 0x765436, 0, 0.9, 0);
      box(g, 1.76, 0.85, 0.1, 0x5c422c, 0, 1.38, -0.44);
      box(g, 0.34, 0.24, 0.28, 0x52626e, -0.52, 1.08, 0.22);
      box(g, 0.14, 0.42, 0.06, 0xb8c4cc, 0.22, 1.42, -0.36);
      box(g, 0.12, 0.38, 0.06, 0xc8a048, -0.22, 1.42, -0.36);
    } else if (kind === 'water_tank') {
      for (const sx of [-0.42, 0.42]) for (const sz of [-0.42, 0.42]) box(g, 0.14, 0.48, 0.14, 0x5c4228, sx, 0.24, sz);
      box(g, 1.05, 0.1, 1.05, 0x725436, 0, 0.48, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.05, 12), mat(0x3a7ca5));
      barrel.position.set(0, 1.05, 0);
      g.add(barrel);
      const topWater = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), mat(0x6ad4f8, { emissive: 0x165c78 }));
      topWater.position.set(0, 1.56, 0);
      g.add(topWater);
      box(g, 0.12, 0.12, 0.28, 0x7a868e, 0, 0.72, 0.52);
    } else if (kind === 'bed') {
      for (const sx of [-0.44, 0.44]) for (const sz of [-0.88, 0.88]) box(g, 0.12, 0.34, 0.12, 0x5e4128, sx, 0.17, sz);
      box(g, 1.02, 0.14, 1.92, 0x725236, 0, 0.34, 0);
      box(g, 0.94, 0.18, 1.82, 0xdce0e4, 0, 0.49, 0);
      box(g, 0.96, 0.12, 1.24, 0x4b7c64, 0, 0.56, 0.26);
      box(g, 0.72, 0.14, 0.34, 0xf2f5f8, 0, 0.62, -0.66);
    }
    return g;
  }

  // ── 誰かの家（普通・親切・行商人・山賊アジト）メッシュ ──
  function makeHouseMesh(kind) {
    const g = new THREE.Group();
    const wallCol = kind === 'friendly' ? 0xd8d2c2 : kind === 'trader' ? 0xc29e6d : kind === 'bandit' ? 0x5c4b3c : 0xa88f70;
    const roofCol = kind === 'friendly' ? 0x3b7a8c : kind === 'trader' ? 0xd68c28 : kind === 'bandit' ? 0x4b5358 : 0x7a4834;
    // 家本体・屋根・ドア・窓
    box(g, 3.6, 2.5, 3.2, wallCol, 0, 1.25, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.0, 1.45, 4), mat(roofCol));
    roof.position.set(0, 3.2, 0);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    box(g, 0.85, 1.55, 0.12, 0x4a3320, 0, 0.78, 1.62);
    // 窓（温かい光。山賊の家は薄暗い赤）
    const winCol = kind === 'bandit' ? 0xd9483b : 0xffe48c;
    const winEm = kind === 'bandit' ? 0x55120c : 0x705818;
    box(g, 0.65, 0.65, 0.1, winCol, -1.1, 1.5, 1.62, { emissive: winEm });
    box(g, 0.65, 0.65, 0.1, winCol, 1.1, 1.5, 1.62, { emissive: winEm });
    // 煙突
    box(g, 0.52, 1.3, 0.52, 0x62686e, 1.15, 3.2, -0.8);

    if (kind === 'trader') {
      // 行商人の庇＆カウンター
      box(g, 2.8, 0.14, 1.1, 0xe8a82e, 0, 2.15, 2.1);
      box(g, 2.2, 0.85, 0.6, 0x7c5634, 0, 0.43, 2.25);
      box(g, 0.35, 0.25, 0.35, 0x52c4e8, -0.5, 0.98, 2.25);
      box(g, 0.35, 0.25, 0.35, 0xe05248, 0.45, 0.98, 2.25);
    } else if (kind === 'bandit') {
      // 山賊アジトの赤旗＆バリケード
      box(g, 0.1, 2.4, 0.1, 0x3b332c, -1.7, 2.8, 1.5);
      box(g, 0.9, 0.55, 0.08, 0xb82e28, -1.25, 3.65, 1.5);
      box(g, 1.4, 0.75, 0.25, 0x4f5a60, 1.25, 0.38, 2.1);
    }

    // 非敵対の家には玄関先に顔・髪・腕・服のある住人ボクセルを配置（正面 = +z）
    if (kind !== 'bandit') {
      const npc = new THREE.Group();
      npc.position.set(1.05, 0, 2.35);
      const skin = kind === 'trader' ? 0xdcb089 : kind === 'friendly' ? 0xefcaa8 : 0xe4be9b;
      const hair = kind === 'friendly' ? 0x5c3a22 : kind === 'trader' ? 0x3b2d22 : 0x2a2420;
      const shirt = kind === 'friendly' ? 0x4ca874 : kind === 'trader' ? 0xc48228 : 0x56748e;
      const jacket = kind === 'friendly' ? 0x336e50 : kind === 'trader' ? 0x6b4528 : 0x3b4e60;
      // ブーツ＆ズボン
      box(npc, 0.2, 0.14, 0.28, 0x2a221c, -0.13, 0.07, 0.03);
      box(npc, 0.2, 0.14, 0.28, 0x2a221c, 0.13, 0.07, 0.03);
      box(npc, 0.19, 0.54, 0.21, 0x343f48, -0.13, 0.4, 0);
      box(npc, 0.19, 0.54, 0.21, 0x343f48, 0.13, 0.4, 0);
      // ベルト＆胴体（シャツ＋ベスト/ジャケット）
      box(npc, 0.5, 0.08, 0.29, 0x2c221a, 0, 0.7, 0);
      box(npc, 0.1, 0.08, 0.04, 0xe2c068, 0, 0.7, 0.15);
      box(npc, 0.48, 0.58, 0.27, shirt, 0, 1.02, 0);
      box(npc, 0.17, 0.56, 0.29, jacket, -0.16, 1.02, 0);
      box(npc, 0.17, 0.56, 0.29, jacket, 0.16, 1.02, 0);
      // 首
      box(npc, 0.18, 0.12, 0.18, skin, 0, 1.35, 0);
      // 両腕＆手（親切な隣人は右手を上げて挨拶ポーズ）
      box(npc, 0.15, 0.46, 0.16, jacket, -0.33, 1.04, 0);
      box(npc, 0.13, 0.13, 0.13, skin, -0.33, 0.76, 0.02);
      const rArm = new THREE.Group();
      rArm.position.set(0.33, 1.24, 0);
      box(rArm, 0.15, 0.46, 0.16, jacket, 0, -0.2, 0);
      box(rArm, 0.13, 0.13, 0.13, skin, 0, -0.48, 0.02);
      if (kind === 'friendly') { rArm.rotation.z = 2.45; rArm.rotation.x = -0.3; }
      npc.add(rArm);
      // 頭部＋顔（白目・瞳・眉・鼻・口・耳）
      const hd = new THREE.Group();
      hd.position.set(0, 1.58, 0);
      box(hd, 0.38, 0.38, 0.38, skin, 0, 0, 0);
      box(hd, 0.05, 0.1, 0.07, skin, -0.21, 0, 0);
      box(hd, 0.05, 0.1, 0.07, skin, 0.21, 0, 0);
      // 目・眉・鼻・口（+z が正面）
      box(hd, 0.08, 0.055, 0.02, 0xf7f9fb, -0.09, 0.03, 0.195);
      box(hd, 0.08, 0.055, 0.02, 0xf7f9fb, 0.09, 0.03, 0.195);
      box(hd, 0.045, 0.048, 0.025, 0x1b2024, -0.085, 0.028, 0.202);
      box(hd, 0.045, 0.048, 0.025, 0x1b2024, 0.085, 0.028, 0.202);
      box(hd, 0.095, 0.024, 0.024, hair, -0.09, 0.09, 0.198);
      box(hd, 0.095, 0.024, 0.024, hair, 0.09, 0.09, 0.198);
      box(hd, 0.05, 0.065, 0.05, skin, 0, -0.03, 0.21);
      box(hd, 0.11, 0.028, 0.022, 0x8f4e45, 0, -0.105, 0.198);
      // 髪型・帽子
      box(hd, 0.42, 0.11, 0.42, hair, 0, 0.2, -0.01);
      box(hd, 0.42, 0.24, 0.1, hair, 0, 0.05, -0.18);
      box(hd, 0.06, 0.16, 0.14, hair, -0.19, 0.07, -0.06);
      box(hd, 0.06, 0.16, 0.14, hair, 0.19, 0.07, -0.06);
      if (kind === 'friendly') {
        // バンダナ＋ふんわりボブ
        box(hd, 0.43, 0.06, 0.43, 0xe89ca8, 0, 0.15, 0);
        box(hd, 0.42, 0.28, 0.12, hair, 0, -0.02, -0.17);
      } else if (kind === 'trader') {
        // 行商人のつば広帽＋あごヒゲ＋旅リュック
        box(hd, 0.62, 0.06, 0.62, 0x5c3e22, 0, 0.22, 0);
        box(hd, 0.38, 0.16, 0.38, 0x4b321a, 0, 0.32, 0);
        box(hd, 0.22, 0.1, 0.06, hair, 0, -0.15, 0.19);
        box(npc, 0.4, 0.5, 0.24, 0x7c5a34, 0, 1.04, -0.25);
      }
      npc.add(hd);
      g.add(npc);
      g.userData.npc = npc;
      g.userData.rArm = rArm;

      // 「親切な家」の隣人（1体限定）はアニメ調の女の子モデル（doll_f.glb）へ差し替え
      if (kind === 'friendly') {
        loadAnimeGirl(THREE).then((res) => {
          if (!res?.group || !g.parent) return;
          const girl = res.group.clone(true);
          girl.position.copy(npc.position);
          npc.visible = false;
          g.add(girl);
          g.userData.animeGirl = girl;
        });
      }
    }
    return g;
  }

  let clock = 0;

  return {
    sync(trapState, vehicleState, zombies, playerPos, sneaking, stealthTarget, dt, extras = {}) {
      clock += dt;

      // 1. 罠の同期
      const activeTrapIds = new Set();
      for (const t of trapState?.traps || []) {
        activeTrapIds.add(t.id);
        let mesh = trapMeshes.get(t.id);
        if (!mesh) {
          mesh = makeTrapMesh(t.trapId);
          root.add(mesh);
          trapMeshes.set(t.id, mesh);
        }
        mesh.position.set(t.x, 0, t.z);
        if (mesh.userData.pulse) {
          mesh.userData.pulse.rotation.y += dt * 3;
          const s = 1 + Math.sin(clock * 8) * 0.12;
          mesh.userData.pulse.scale.setScalar(s);
        }
        if (mesh.userData.ring) {
          const k = 1 + ((clock * 1.4) % 1) * 3.5;
          mesh.userData.ring.scale.setScalar(k);
        }
        if (mesh.userData.led) {
          mesh.userData.led.visible = Math.floor(clock * 4) % 2 === 0;
        }
        if (mesh.userData.wave) {
          const w = 1 + ((clock * 1.8) % 1) * 5.5;
          mesh.userData.wave.scale.setScalar(w);
        }
      }
      for (const [id, mesh] of trapMeshes.entries()) {
        if (!activeTrapIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          trapMeshes.delete(id);
        }
      }

      // 2. 乗り物の同期
      const activeVehIds = new Set();
      for (const v of vehicleState?.vehicles || []) {
        activeVehIds.add(v.id);
        let mesh = vehicleMeshes.get(v.id);
        if (!mesh) {
          mesh = makeVehicleMesh(v.vehicleId);
          root.add(mesh);
          vehicleMeshes.set(v.id, mesh);
        }
        mesh.position.set(v.x, v.y || 0, v.z);
        mesh.rotation.y = v.yaw || 0;
        if (mesh.userData.rotor) {
          const spin = (vehicleState.mountedId === v.id || (v.y || 0) > 0.1) ? 22 : 3;
          mesh.userData.rotor.rotation.y += dt * spin;
          mesh.userData.tail.rotation.x += dt * spin * 1.4;
        }
      }
      for (const [id, mesh] of vehicleMeshes.entries()) {
        if (!activeVehIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          vehicleMeshes.delete(id);
        }
      }

      // 3. スニーク中（または至近の未発見敵）の視界コーン表示
      let used = 0;
      if (playerPos && zombies) {
        const range = sneaking ? 22 : 12;
        const coneLen = sneaking ? 7 : 12;
        for (const z of zombies) {
          if (used >= visionPool.length) break;
          if (!z.alive || z.demo || z.alerted) continue;
          const d = Math.hypot(z.x - playerPos.x, z.z - playerPos.z);
          if (d > range) continue;
          const cone = visionPool[used++];
          cone.visible = true;
          cone.position.set(z.x, (z.y || 0) + 0.06, z.z);
          cone.rotation.y = z.yaw || 0;
          const vMul = z.visionMul || 1;
          cone.scale.setScalar(z === stealthTarget ? 2.6 : coneLen * vMul);
          cone.material = z === stealthTarget ? targetMat : z.faction === 'human' ? humanVisionMat : visionMat;
        }
      }
      for (let i = used; i < visionPool.length; i++) visionPool[i].visible = false;

      // 4. エンカウンター（宝箱＋光柱）同期
      const activeEncIds = new Set();
      for (const enc of extras.encounters?.active || []) {
        if (enc.done) continue;
        activeEncIds.add(enc.id);
        let mesh = encMeshes.get(enc.id);
        if (!mesh) {
          mesh = makeEncounterMesh(enc.kind);
          root.add(mesh);
          encMeshes.set(enc.id, mesh);
        }
        mesh.position.set(enc.x, 0, enc.z);
        if (mesh.userData.beam) mesh.userData.beam.rotation.y += dt * 1.4;
      }
      for (const [id, mesh] of encMeshes.entries()) {
        if (!activeEncIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          encMeshes.delete(id);
        }
      }

      // 5. 煙幕＆石ころ誘引同期
      const activeSmokeIds = new Set();
      for (const sm of extras.gadgets?.smokes || []) {
        activeSmokeIds.add(sm.id);
        let mesh = smokeMeshes.get(sm.id);
        if (!mesh) {
          mesh = makeSmokeMesh(sm.radius || 5.5);
          root.add(mesh);
          smokeMeshes.set(sm.id, mesh);
        }
        mesh.position.set(sm.x, (sm.radius || 5.5) * 0.35, sm.z);
      }
      for (const [id, mesh] of smokeMeshes.entries()) {
        if (!activeSmokeIds.has(id)) {
          root.remove(mesh);
          mesh.geometry?.dispose?.();
          smokeMeshes.delete(id);
        }
      }

      const activeLureIds = new Set();
      for (const lu of extras.gadgets?.lures || []) {
        activeLureIds.add(lu.id);
        let mesh = lureMeshes.get(lu.id);
        if (!mesh) {
          mesh = makeLureMesh();
          root.add(mesh);
          lureMeshes.set(lu.id, mesh);
        }
        mesh.position.set(lu.x, 0.08, lu.z);
        mesh.scale.setScalar(1 + ((clock * 2.2) % 1) * 4.5);
      }
      for (const [id, mesh] of lureMeshes.entries()) {
        if (!activeLureIds.has(id)) {
          root.remove(mesh);
          mesh.geometry?.dispose?.();
          lureMeshes.delete(id);
        }
      }

      // 6. 防御建築＆生活クラフト設備同期
      const activeStructIds = new Set();
      for (const st of extras.structures?.items || []) {
        if (st.hp <= 0) continue;
        activeStructIds.add(st.id);
        let mesh = structMeshes.get(st.id);
        if (!mesh) {
          mesh = makeStructureMesh(st.kind);
          root.add(mesh);
          structMeshes.set(st.id, mesh);
        }
        mesh.position.set(st.x, 0, st.z);
        mesh.rotation.y = st.yaw || 0;
        if (mesh.userData.flame) {
          mesh.userData.flame.rotation.y += dt * 4;
          const sc = 0.92 + Math.sin(clock * 11) * 0.14;
          mesh.userData.flame.scale.setScalar(sc);
        }
      }
      for (const [id, mesh] of structMeshes.entries()) {
        if (!activeStructIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          structMeshes.delete(id);
        }
      }

      // 7. 誰かの家同期
      const activeHouseIds = new Set();
      for (const hs of extras.houses?.items || []) {
        activeHouseIds.add(hs.id);
        let mesh = houseMeshes.get(hs.id);
        if (!mesh) {
          mesh = makeHouseMesh(hs.kind);
          root.add(mesh);
          houseMeshes.set(hs.id, mesh);
        }
        mesh.position.set(hs.x, 0, hs.z);
        mesh.rotation.y = hs.yaw || 0;
        if (mesh.userData.animeGirl) {
          mesh.userData.animeGirl.position.y = Math.abs(Math.sin(clock * 2.2)) * 0.025;
          mesh.userData.animeGirl.rotation.y = Math.sin(clock * 1.1) * 0.14;
        } else if (mesh.userData.npc) {
          mesh.userData.npc.position.y = Math.abs(Math.sin(clock * 2.5)) * 0.03;
          if (mesh.userData.rArm && hs.kind === 'friendly') {
            mesh.userData.rArm.rotation.z = 2.45 + Math.sin(clock * 4.5) * 0.22;
          }
        }
      }
      for (const [id, mesh] of houseMeshes.entries()) {
        if (!activeHouseIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          houseMeshes.delete(id);
        }
      }
    },

    dispose() {
      root.removeFromParent();
      for (const mesh of trapMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of vehicleMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of encMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of smokeMeshes.values()) mesh.geometry?.dispose?.();
      for (const mesh of lureMeshes.values()) mesh.geometry?.dispose?.();
      for (const mesh of structMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of houseMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      trapMeshes.clear();
      vehicleMeshes.clear();
      encMeshes.clear();
      smokeMeshes.clear();
      lureMeshes.clear();
      structMeshes.clear();
      houseMeshes.clear();
      coneGeo.dispose();
      visionMat.dispose();
      humanVisionMat.dispose();
      targetMat.dispose();
      for (const m of matCache.values()) m.dispose();
      matCache.clear();
    },
  };
}
