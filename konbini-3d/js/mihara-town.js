/**
 * 僕、アルバイトォォ！3D — 所沢市美原町 1km×1km 実在街並みレンダラー（国土地理院 GSI データ）
 * 2,231棟の実在建物・633本の道路・西武新宿線・所沢市立美原小学校を
 * わずか ~12 ドローコールへ結合してモバイル60fpsで描画する。
 */

export function sampleTownGroundY(townData, x, z) {
  if (!townData || !townData.dem || !townData.dem.cm) return 0;
  const r = Math.hypot(x, z);
  if (r <= 24) return 0;
  const { n, step, cm } = townData.dem;
  const half = ((n - 1) * step) * 0.5;
  const fx = (x + half) / step;
  const fz = (z + half) / step;
  const ix = Math.max(0, Math.min(n - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix));
  const tz = Math.max(0, Math.min(1, fz - iz));
  const h00 = cm[iz * n + ix];
  const h10 = cm[iz * n + ix + 1];
  const h01 = cm[(iz + 1) * n + ix];
  const h11 = cm[(iz + 1) * n + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01;
}

function signedAreaXZ(pts) {
  let s = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return 0.5 * s;
}

function createGeoBucket() {
  return { pos: [], nor: [], uv: [], idx: [] };
}

function finalizeBucket(THREE, bucket, mat, parent, name = '') {
  if (bucket.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
  geo.setIndex(bucket.idx);
  const mesh = new THREE.Mesh(geo, mat);
  if (name) mesh.name = name;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

function appendQuad(bucket, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1) {
  const base = bucket.pos.length / 3;
  bucket.pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  bucket.nor.push(
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz
  );
  bucket.uv.push(
    u0, v0,
    u1, v0,
    u1, v1,
    u0, v1
  );
  bucket.idx.push(
    base, base + 1, base + 2,
    base, base + 2, base + 3
  );
}

function appendRoadRibbon(bucket, pts, halfW, townData, yOffset, skipFn, dashBucket = null) {
  const n = pts.length;
  if (n < 2) return;
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i][0];
    const z0 = pts[i][1];
    const x1 = pts[i + 1][0];
    const z1 = pts[i + 1][1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;

    // 店舗敷地エプロン・駐車場内を走る短いセグメントはスキップ（ローカルPBR道路とシームレス接続）
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    if (skipFn && skipFn(mx, mz, len)) continue;

    // 左右法線（XZ平面）
    const rx = (-dz / len) * halfW;
    const rz = (dx / len) * halfW;

    // セグメント終端にわずかなオーバーラップを加えて折れ角の隙間を防止
    const ext = Math.min(halfW * 0.45, 1.6);
    const ox = (dx / len) * ext;
    const oz = (dz / len) * ext;

    const sx0 = x0 - ox;
    const sz0 = z0 - oz;
    const sx1 = x1 + ox;
    const sz1 = z1 + oz;

    const y0 = sampleTownGroundY(townData, sx0, sz0) + yOffset;
    const y1 = sampleTownGroundY(townData, sx1, sz1) + yOffset;

    // 上向き(+Y) CCW: (0L, 0R, 1R, 1L)
    const p0 = [sx0 - rx, y0, sz0 - rz];
    const p1 = [sx0 + rx, y0, sz0 + rz];
    const p2 = [sx1 + rx, y1, sz1 + rz];
    const p3 = [sx1 - rx, y1, sz1 - rz];
    const u = len / Math.max(2, halfW * 2);
    appendQuad(bucket, p0, p1, p2, p3, 0, 1, 0, 0, 0, u, 1);

    // 幹線道路の中央破線
    if (dashBucket && len >= 4.0) {
      const dashLen = 2.6;
      const gapLen = 3.2;
      const stepLen = dashLen + gapLen;
      const ux = dx / len;
      const uz = dz / len;
      const drx = -uz * 0.11;
      const drz = ux * 0.11;
      for (let d = 1.4; d + dashLen < len - 1.0; d += stepLen) {
        const ax = x0 + ux * d;
        const az = z0 + uz * d;
        const bx = x0 + ux * (d + dashLen);
        const bz = z0 + uz * (d + dashLen);
        const cmx = (ax + bx) * 0.5;
        const cmz = (az + bz) * 0.5;
        // ローカル横断歩道エリアを回避
        if (Math.abs(cmx) < 28 && cmz > 10 && cmz < 24) continue;
        const ay = sampleTownGroundY(townData, ax, az) + yOffset + 0.022;
        const by = sampleTownGroundY(townData, bx, bz) + yOffset + 0.022;
        appendQuad(
          dashBucket,
          [ax - drx, ay, az - drz],
          [ax + drx, ay, az + drz],
          [bx + drx, by, bz + drz],
          [bx - drx, by, bz - drz],
          0, 1, 0, 0, 0, 1, 1
        );
      }
    }
  }
}

function buildSchoolDetails(THREE, townGroup, townData, atlases, registry) {
  const lm = (townData.landmarks || []).find((l) => l.name && l.name.includes('美原小学校'));
  const baseSchoolX = lm ? lm.x : 109.0;
  const baseSchoolZ = lm ? lm.z : 83.4;

  // 美原小学校の校庭・運動場（道路寄りスペース: x∈[62..135], z∈[24..40]＋南側オープンヤード）
  const yardY = sampleTownGroundY(townData, 98, 32) + 0.038;
  const yardCanvas = document.createElement('canvas');
  yardCanvas.width = 512;
  yardCanvas.height = 256;
  const yctx = yardCanvas.getContext('2d');
  yctx.fillStyle = '#8b7b62';
  yctx.fillRect(0, 0, 512, 256);
  // 砂地の微妙なムラ
  for (let i = 0; i < 650; i++) {
    const px = (i * 73) % 512;
    const py = (i * 137) % 256;
    yctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,220,0.08)' : 'rgba(60,48,34,0.09)';
    yctx.fillRect(px, py, 10, 6);
  }
  // 白線トラック＆ドッジボールコート
  yctx.strokeStyle = 'rgba(241,245,249,0.72)';
  yctx.lineWidth = 5;
  yctx.beginPath();
  yctx.roundRect(38, 36, 436, 184, 88);
  yctx.stroke();
  yctx.lineWidth = 3;
  yctx.strokeRect(145, 72, 222, 112);
  yctx.beginPath();
  yctx.moveTo(256, 72);
  yctx.lineTo(256, 184);
  yctx.stroke();
  yctx.beginPath();
  yctx.arc(256, 128, 22, 0, Math.PI * 2);
  yctx.stroke();
  const yardTex = new THREE.CanvasTexture(yardCanvas);
  yardTex.colorSpace = THREE.SRGBColorSpace;
  registry.push(yardTex);

  const yardMat = new THREE.MeshStandardMaterial({
    map: yardTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  const yardPlane = new THREE.Mesh(new THREE.PlaneGeometry(76, 17.5), yardMat);
  yardPlane.rotation.x = -Math.PI * 0.5;
  yardPlane.position.set(100.0, yardY, 32.5);
  townGroup.add(yardPlane);

  // 校庭道路沿いコンクリート塀基礎＋フェンス支柱
  const baseWallBucket = createGeoBucket();
  const fenceBucket = createGeoBucket();
  const appendBox = (bk, cx, cy, cz, w, h, d) => {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    appendQuad(bk, [cx - hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz + hd], 0, 0, 1, 0, 0, 1, 1);
    appendQuad(bk, [cx + hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz - hd], [cx - hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz - hd], 0, 0, -1, 0, 0, 1, 1);
    appendQuad(bk, [cx - hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz + hd], [cx - hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz - hd], -1, 0, 0, 0, 0, 1, 1);
    appendQuad(bk, [cx + hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz - hd], [cx + hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz + hd], 1, 0, 0, 0, 0, 1, 1);
    appendQuad(bk, [cx - hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz - hd], [cx - hw, cy + hh, cz - hd], 0, 1, 0, 0, 0, 1, 1);
  };

  // 正門開口 x∈[62..68] を残してフェンスを配置
  const fy = sampleTownGroundY(townData, 100, 23.8);
  appendBox(baseWallBucket, 103.5, fy + 0.45, 23.8, 69.0, 0.9, 0.35);
  appendBox(baseWallBucket, 57.5, fy + 0.45, 23.8, 9.0, 0.9, 0.35);
  // 正門門柱2本
  appendBox(baseWallBucket, 62.2, fy + 1.05, 23.8, 0.65, 2.1, 0.65);
  appendBox(baseWallBucket, 68.4, fy + 1.05, 23.8, 0.65, 2.1, 0.65);
  // フェンス支柱と上枠レール
  for (let fx = 69.5; fx <= 137.5; fx += 4.2) {
    appendBox(fenceBucket, fx, fy + 1.48, 23.8, 0.08, 1.35, 0.08);
  }
  appendBox(fenceBucket, 103.5, fy + 2.14, 23.8, 68.4, 0.08, 0.08);
  appendBox(fenceBucket, 103.5, fy + 1.50, 23.8, 68.4, 0.06, 0.06);

  const concreteFenceMat = new THREE.MeshStandardMaterial({ color: '#b8b2a6', roughness: 0.88 });
  const steelFenceMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.52, metalness: 0.65 });
  finalizeBucket(THREE, baseWallBucket, concreteFenceMat, townGroup, 'school_wall');
  finalizeBucket(THREE, fenceBucket, steelFenceMat, townGroup, 'school_fence');

  // 校門サイン「所沢市立 美原小学校」
  if (atlases.schoolSignTex) {
    const signMat = new THREE.MeshStandardMaterial({
      map: atlases.schoolSignTex,
      emissiveMap: atlases.schoolSignTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const gateSign = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.14), [
      concreteFenceMat, concreteFenceMat, concreteFenceMat, concreteFenceMat, signMat, signMat,
    ]);
    gateSign.position.set(65.3, fy + 2.45, 23.8);
    townGroup.add(gateSign);
    // 交差点標識「美原小学校前」
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 4.6, 8), steelFenceMat);
    pole.position.set(16.5, sampleTownGroundY(townData, 16.5, 22.8) + 2.3, 22.8);
    townGroup.add(pole);
    if (atlases.intersectionSignTex) {
      const intMat = new THREE.MeshStandardMaterial({
        map: atlases.intersectionSignTex,
        emissiveMap: atlases.intersectionSignTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.42,
        roughness: 0.35,
      });
      const intSign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.62, 0.08), [
        steelFenceMat, steelFenceMat, steelFenceMat, steelFenceMat, intMat, intMat,
      ]);
      intSign.position.set(16.5, sampleTownGroundY(townData, 16.5, 22.8) + 4.35, 22.8);
      townGroup.add(intSign);
    }
  }

  // 屋上の目印となる淡い夕方の校舎屋上時計塔シルエット（高さ基準）
  const schoolClock = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.8, 4.2),
    new THREE.MeshStandardMaterial({ color: '#e5e0d3', roughness: 0.75 })
  );
  const sRoofY = sampleTownGroundY(townData, baseSchoolX, baseSchoolZ) + 13.4;
  schoolClock.position.set(baseSchoolX - 24, sRoofY, baseSchoolZ - 32);
  townGroup.add(schoolClock);
}

/**
 * 国土地理院1km×1km町並みローダー＆低ドローコール結合ビルダー
 */
export function buildMiharaTown(THREE, root, pbr, atlases, registry, opts = {}) {
  const townGroup = new THREE.Group();
  townGroup.name = 'mihara_town_1km';
  root.add(townGroup);

  let disposed = false;
  let ready = false;
  let townData = null;
  let colliders = [];

  // 動的ナイトモード調整対象マテリアル
  const emissiveMats = [];

  const controller = {
    isReady: () => ready,
    getGroundY: (x, z) => sampleTownGroundY(townData, x, z),
    getColliders: () => colliders,
    setNight(night01) {
      const k = night01 > 0.5;
      for (const item of emissiveMats) {
        item.mat.emissiveIntensity = k ? item.night : item.eve;
      }
    },
    dispose() {
      disposed = true;
      townGroup.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
        if (obj.material) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of ms) {
            if (m && m.dispose) m.dispose();
          }
        }
      });
    },
  };

  const url = new URL('../assets/map/mihara_1km.json', import.meta.url).href;
  fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      if (disposed) return;
      townData = data;

      // 1. 1km×1km 地形メッシュ＋遠景シームレス地平線エプロン（1ドローコール）
      const terrainGeo = new THREE.PlaneGeometry(1800, 1800, 48, 48);
      terrainGeo.rotateX(-Math.PI * 0.5);
      const tPos = terrainGeo.attributes.position;
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i);
        const vz = tPos.getZ(i);
        const cx = Math.max(-500, Math.min(500, vx));
        const cz = Math.max(-500, Math.min(500, vz));
        const gy = sampleTownGroundY(data, cx, cz);
        // 店舗ローカルPBR舗装下では少し沈めてZファイティング完全防止
        const underLocal = Math.abs(vx) < 30 && vz > -6 && vz < 26;
        tPos.setY(i, gy - (underLocal ? 0.08 : 0.045));
      }
      terrainGeo.computeVertexNormals();
      const terrainMat = new THREE.MeshStandardMaterial({
        color: '#34413e',
        emissive: '#11191a',
        emissiveIntensity: 0.45,
        roughness: 0.96,
        metalness: 0.0,
      });
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.name = 'mihara_terrain';
      townGroup.add(terrainMesh);

      // 2. 結合道路ネットワーク（633本 → 2ドローコール：アスファルト面＋幹線破線）
      const roadBucket = createGeoBucket();
      const dashBucket = createGeoBucket();
      const skipStoreApron = (mx, mz, len) => {
        return Math.abs(mx) < 12.5 && mz > -8.5 && mz < 13.4 && len < 22.0;
      };
      for (const rd of data.r || []) {
        const halfW = (rd[0] * 0.1) * 0.5;
        const cls = rd[1];
        const pts = [];
        for (let i = 2; i < rd.length; i += 2) {
          pts.push([rd[i] * 0.1, rd[i + 1] * 0.1]);
        }
        const yOff = cls >= 1 ? 0.012 : 0.004;
        appendRoadRibbon(
          roadBucket,
          pts,
          halfW,
          data,
          yOff,
          skipStoreApron,
          cls >= 1 ? dashBucket : null
        );
      }
      const roadMat = new THREE.MeshStandardMaterial({
        color: '#525e70',
        emissive: '#181f2b',
        emissiveIntensity: 0.48,
        roughness: 0.86,
        metalness: 0.04,
      });
      const dashMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1' });
      finalizeBucket(THREE, roadBucket, roadMat, townGroup, 'mihara_roads');
      finalizeBucket(THREE, dashBucket, dashMat, townGroup, 'mihara_road_dashes');

      // 3. 西武新宿線（軌道＋バラスト・1ドローコール）
      const railBucket = createGeoBucket();
      for (const line of data.rail || []) {
        const pts = [];
        for (let i = 0; i < line.length; i += 2) {
          pts.push([line[i] * 0.1, line[i + 1] * 0.1]);
        }
        appendRoadRibbon(railBucket, pts, 4.2, data, 0.06, null, null);
      }
      const railMat = new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.65,
        metalness: 0.45,
      });
      finalizeBucket(THREE, railBucket, railMat, townGroup, 'mihara_railway');

      // 4. 結合建物群（2,231棟 → 5材質壁＋1屋根＝計6ドローコール！）
      const wallBuckets = [
        createGeoBucket(), // 0: school
        createGeoBucket(), // 1: house_light
        createGeoBucket(), // 2: house_warm
        createGeoBucket(), // 3: apartment
        createGeoBucket(), // 4: commercial_near
      ];
      const roofBucket = createGeoBucket();
      const newColliders = [];

      for (const b of data.b || []) {
        const bk = Math.max(0, Math.min(4, b[0]));
        const h = b[1] * 0.1;
        const pts = [];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 2; i < b.length; i += 2) {
          const px = b[i] * 0.1;
          const pz = b[i + 1] * 0.1;
          pts.push([px, pz]);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        if (pts.length < 3) continue;

        // 当たり判定用AABBを収集
        newColliders.push({ minX, maxX, minZ, maxZ });

        // XZ平面での符号付き面積を CCW(area < 0) へ揃える（外側法線が保証される）
        if (signedAreaXZ(pts) > 0) pts.reverse();

        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const gy = sampleTownGroundY(data, cx, cz);
        const yBot = gy - 2.2;
        const yTop = gy + h;
        const targetWall = wallBuckets[bk];
        const vTop = h / (bk === 0 ? 12.0 : (bk === 1 || bk === 2 ? 7.0 : 12.0));

        // 外壁（p0→p1 で外向き法線 (-dz, 0, +dx) になる CCW 巻き）
        const pn = pts.length;
        for (let i = 0; i < pn; i++) {
          const p0 = pts[i];
          const p1 = pts[(i + 1) % pn];
          const dx = p1[0] - p0[0];
          const dz = p1[1] - p0[1];
          const edgeLen = Math.hypot(dx, dz);
          if (edgeLen < 0.05) continue;
          const nx = -dz / edgeLen;
          const nz = dx / edgeLen;
          const u1 = edgeLen / (bk === 0 ? 16.0 : (bk === 1 || bk === 2 ? 9.0 : 10.0));
          appendQuad(
            targetWall,
            [p0[0], yBot, p0[1]],
            [p1[0], yBot, p1[1]],
            [p1[0], yTop, p1[1]],
            [p0[0], yTop, p0[1]],
            nx, 0, nz,
            0, 0, u1, vTop
          );
        }

        // 屋根（ShapeUtils で凹多角形・33頂点校舎も正確に三角化！）
        const contour2D = pts.map((p) => new THREE.Vector2(p[0], -p[1]));
        const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
        const rBase = roofBucket.pos.length / 3;
        for (const p of pts) {
          roofBucket.pos.push(p[0], yTop, p[1]);
          roofBucket.nor.push(0, 1, 0);
          roofBucket.uv.push((p[0] - minX) * 0.1, (p[1] - minZ) * 0.1);
        }
        for (const tri of tris) {
          const [i0, i1, i2] = tri;
          const a = pts[i0];
          const c = pts[i1];
          const d = pts[i2];
          // (c - a) × (d - a) の Y 成分 = (c.z - a.z)*(d.x - a.x) - (c.x - a.x)*(d.z - a.z)
          const ny = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]);
          if (ny >= 0) {
            roofBucket.idx.push(rBase + i0, rBase + i1, rBase + i2);
          } else {
            roofBucket.idx.push(rBase + i0, rBase + i2, rBase + i1);
          }
        }
      }

      // 5材質マテリアル（すべて繰り返しテクスチャ＋夕暮れバウンス光で全方向クッキリ立体表示！）
      const schoolWallMat = new THREE.MeshStandardMaterial({
        color: '#e8e2d5',
        map: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        emissive: '#fff4dc',
        emissiveIntensity: 0.52,
        roughness: 0.78,
      });
      const houseLightMat = new THREE.MeshStandardMaterial({
        color: '#a8b2c0',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#f5dfc4',
        emissiveIntensity: 0.46,
        roughness: 0.84,
      });
      const houseWarmMat = new THREE.MeshStandardMaterial({
        color: '#bfb0a0',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#ffd5a2',
        emissiveIntensity: 0.46,
        roughness: 0.84,
      });
      const aptMat = new THREE.MeshStandardMaterial({
        color: '#9aa4b4',
        map: atlases.buildingWindowsTex,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#ffe7be',
        emissiveIntensity: 0.52,
        roughness: 0.74,
      });
      const commMat = new THREE.MeshStandardMaterial({
        color: '#c2cbd8',
        map: atlases.buildingWindowsTex,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#fff1cc',
        emissiveIntensity: 0.62,
        roughness: 0.66,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        color: '#5a667a',
        emissive: '#222b3d',
        emissiveIntensity: 0.55,
        roughness: 0.82,
        metalness: 0.06,
      });

      emissiveMats.push(
        { mat: schoolWallMat, eve: 0.52, night: 0.68 },
        { mat: houseLightMat, eve: 0.46, night: 0.62 },
        { mat: houseWarmMat, eve: 0.46, night: 0.64 },
        { mat: aptMat, eve: 0.52, night: 0.72 },
        { mat: commMat, eve: 0.62, night: 0.82 },
        { mat: roofMat, eve: 0.55, night: 0.30 }
      );

      finalizeBucket(THREE, wallBuckets[0], schoolWallMat, townGroup, 'mihara_school_walls');
      finalizeBucket(THREE, wallBuckets[1], houseLightMat, townGroup, 'mihara_houses_light');
      finalizeBucket(THREE, wallBuckets[2], houseWarmMat, townGroup, 'mihara_houses_warm');
      finalizeBucket(THREE, wallBuckets[3], aptMat, townGroup, 'mihara_apartments');
      finalizeBucket(THREE, wallBuckets[4], commMat, townGroup, 'mihara_commercial');
      finalizeBucket(THREE, roofBucket, roofMat, townGroup, 'mihara_roofs');

      // 5. 所沢市立美原小学校の校庭・フェンス・正門サイン・交差点標識
      buildSchoolDetails(THREE, townGroup, data, atlases, registry);

      colliders = newColliders;
      ready = true;
      if (opts.onCollidersReady) opts.onCollidersReady(colliders);
    })
    .catch((err) => {
      // テスト環境やオフライン失敗時は静かにスキップ（ゲーム本体は継続）
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[mihara-town] load skipped:', err?.message || err);
      }
    });

  return controller;
}
