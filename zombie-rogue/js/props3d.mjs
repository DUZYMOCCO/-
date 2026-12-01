// 罠・乗り物（バイク・戦車・ヘリ）・ステルス視界のボクセル調3Dモデル管理
export function createProps3D(scene, THREE) {
  const root = new THREE.Group();
  scene.add(root);

  const trapMeshes = new Map();
  const vehicleMeshes = new Map();
  const encMeshes = new Map();
  const smokeMeshes = new Map();
  const lureMeshes = new Map();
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
    },

    dispose() {
      root.removeFromParent();
      for (const mesh of trapMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of vehicleMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of encMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of smokeMeshes.values()) mesh.geometry?.dispose?.();
      for (const mesh of lureMeshes.values()) mesh.geometry?.dispose?.();
      trapMeshes.clear();
      vehicleMeshes.clear();
      encMeshes.clear();
      smokeMeshes.clear();
      lureMeshes.clear();
      coneGeo.dispose();
      visionMat.dispose();
      humanVisionMat.dispose();
      targetMat.dispose();
      for (const m of matCache.values()) m.dispose();
      matCache.clear();
    },
  };
}
