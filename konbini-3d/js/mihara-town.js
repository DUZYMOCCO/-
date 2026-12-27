/**
 * 僕、アルバイトォォ！3D — 所沢市美原町 1km×1km 実在街並みレンダラー（v3.1.0）
 * 国土地理院（GSI）最適化ベクトルタイル＋5mメッシュ標高＋シームレス空中写真を統合し、
 * 2,231棟（切妻屋根住宅・校舎・かまぼこ屋根体育館）・633本道路（舗装・白線・立体歩道＆縁石）・
 * 実在の並木ベルト＆街灯・プール・西武新宿線をわずか ~18 ドローコールで描画する。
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

function appendOrientedQuad(bucket, p0, p1, p2, p3, u0, v0, u1, v1, wantDir) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const dot = nx * wantDir[0] + ny * wantDir[1] + nz * wantDir[2];
  if (dot >= 0) {
    appendQuad(bucket, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1);
  } else {
    appendQuad(bucket, p0, p3, p2, p1, -nx, -ny, -nz, u0, v0, u1, v1);
  }
}

function appendOrientedTri(bucket, a, b, c, wantDir, uvA = [0.2, 0.72], uvB = [0.8, 0.72], uvC = [0.5, 0.96]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const base = bucket.pos.length / 3;
  const dot = nx * wantDir[0] + ny * wantDir[1] + nz * wantDir[2];
  if (dot >= 0) {
    bucket.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    bucket.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    bucket.uv.push(uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
  } else {
    bucket.pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    bucket.nor.push(-nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz);
    bucket.uv.push(uvA[0], uvA[1], uvC[0], uvC[1], uvB[0], uvB[1]);
  }
  bucket.idx.push(base, base + 1, base + 2);
}

/**
 * 道路ポリラインを maxSegLen=10m ごとに細分割し、DEM凹凸に沿わせた
 * 舗装面・路側帯白線・中央破線・立体歩道＆縁石を生成する（地形突き抜けゼロ！）
 */
function appendRoadNetwork(roadBucket, dashBucket, sidewalkBucket, pts, halfW, cls, townData) {
  const n = pts.length;
  if (n < 2) return;
  const maxSegLen = 10.0;
  const yOff = cls >= 1 ? 0.045 : 0.025;
  const lineYOff = 0.072;
  const swWidth = 1.7;
  const swTopOff = 0.17;
  const swBotOff = -0.02;

  for (let i = 0; i < n - 1; i++) {
    const ax0 = pts[i][0];
    const az0 = pts[i][1];
    const ax1 = pts[i + 1][0];
    const az1 = pts[i + 1][1];
    const totalLen = Math.hypot(ax1 - ax0, az1 - az0);
    if (totalLen < 0.25) continue;

    const ux = (ax1 - ax0) / totalLen;
    const uz = (az1 - az0) / totalLen;
    // 左/右法線
    const nx = -uz;
    const nz = ux;
    const rx = nx * halfW;
    const rz = nz * halfW;

    const steps = Math.max(1, Math.ceil(totalLen / maxSegLen));
    const ext = Math.min(halfW * 0.42, 1.35);

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      let sx0 = ax0 + (ax1 - ax0) * t0;
      let sz0 = az0 + (az1 - az0) * t0;
      let sx1 = ax0 + (ax1 - ax0) * t1;
      let sz1 = az0 + (az1 - az0) * t1;
      const segLen = Math.hypot(sx1 - sx0, sz1 - sz0);
      const mx = (sx0 + sx1) * 0.5;
      const mz = (sz0 + sz1) * 0.5;

      // 店舗敷地エプロン・駐車場内はスキップ
      if (Math.abs(mx) < 12.5 && mz > -8.5 && mz < 13.4) continue;

      if (s === 0) { sx0 -= ux * ext; sz0 -= uz * ext; }
      if (s === steps - 1) { sx1 += ux * ext; sz1 += uz * ext; }

      const y0 = sampleTownGroundY(townData, sx0, sz0) + yOff;
      const y1 = sampleTownGroundY(townData, sx1, sz1) + yOff;
      const uLen = (segLen + (s === 0 || s === steps - 1 ? ext : 0)) / 6.0;
      const vW = (halfW * 2.0) / 6.0;

      appendOrientedQuad(
        roadBucket,
        [sx0 - rx, y0, sz0 - rz],
        [sx0 + rx, y0, sz0 + rz],
        [sx1 + rx, y1, sz1 + rz],
        [sx1 - rx, y1, sz1 - rz],
        0, 0, uLen, vW,
        [0, 1, 0]
      );

      // 店舗正面のローカル横断歩道エリアは白線・歩道上書きを回避
      const inLocalStoreFront = Math.abs(mx) < 27.0 && mz > 9.0 && mz < 23.8;

      if (!inLocalStoreFront && dashBucket) {
        const ly0 = sampleTownGroundY(townData, sx0, sz0) + lineYOff;
        const ly1 = sampleTownGroundY(townData, sx1, sz1) + lineYOff;
        const edgeInset = Math.max(0.2, halfW - 0.14);
        const edgeW = 0.07;
        for (const side of [-1, 1]) {
          const e0x = sx0 + nx * edgeInset * side;
          const e0z = sz0 + nz * edgeInset * side;
          const e1x = sx1 + nx * edgeInset * side;
          const e1z = sz1 + nz * edgeInset * side;
          appendOrientedQuad(
            dashBucket,
            [e0x - nx * edgeW, ly0, e0z - nz * edgeW],
            [e0x + nx * edgeW, ly0, e0z + nz * edgeW],
            [e1x + nx * edgeW, ly1, e1z + nz * edgeW],
            [e1x - nx * edgeW, ly1, e1z - nz * edgeW],
            0, 0, 1, 1,
            [0, 1, 0]
          );
        }
      }

      // 幹線道路（cls >= 1）の立体コンクリート歩道＆縁石
      if (sidewalkBucket && cls >= 1 && !inLocalStoreFront) {
        const g0 = sampleTownGroundY(townData, sx0, sz0);
        const g1 = sampleTownGroundY(townData, sx1, sz1);
        const top0 = g0 + swTopOff;
        const top1 = g1 + swTopOff;
        const bot0 = g0 + swBotOff;
        const bot1 = g1 + swBotOff;
        const swUVu = segLen / 4.0;

        for (const side of [-1, 1]) {
          const inOffX = nx * halfW * side;
          const inOffZ = nz * halfW * side;
          const outOffX = nx * (halfW + swWidth) * side;
          const outOffZ = nz * (halfW + swWidth) * side;

          const p0InT = [sx0 + inOffX, top0, sz0 + inOffZ];
          const p1InT = [sx1 + inOffX, top1, sz1 + inOffZ];
          const p0OutT = [sx0 + outOffX, top0, sz0 + outOffZ];
          const p1OutT = [sx1 + outOffX, top1, sz1 + outOffZ];
          const p0InB = [sx0 + inOffX, bot0, sz0 + inOffZ];
          const p1InB = [sx1 + inOffX, bot1, sz1 + inOffZ];

          // 歩道天面（+Y上向き）
          appendOrientedQuad(sidewalkBucket, p0InT, p0OutT, p1OutT, p1InT, 0, 0, swUVu, 1, [0, 1, 0]);
          // 道路側へ垂直に落ちる縁石面（道路中心向き）
          appendOrientedQuad(sidewalkBucket, p0InB, p0InT, p1InT, p1InB, 0, 0, swUVu, 0.2, [-nx * side, 0, -nz * side]);
        }
      }
    }

    // 幹線道路の中央破線
    if (dashBucket && cls >= 1 && totalLen >= 4.0) {
      const dashLen = 2.6;
      const gapLen = 3.2;
      const stepLen = dashLen + gapLen;
      const drx = nx * 0.10;
      const drz = nz * 0.10;
      for (let d = 1.4; d + dashLen < totalLen - 1.0; d += stepLen) {
        const px0 = ax0 + ux * d;
        const pz0 = az0 + uz * d;
        const px1 = ax0 + ux * (d + dashLen);
        const pz1 = az0 + uz * (d + dashLen);
        const cmx = (px0 + px1) * 0.5;
        const cmz = (pz0 + pz1) * 0.5;
        if (Math.abs(cmx) < 27.0 && cmz > 9.0 && cmz < 23.8) continue;
        const ay = sampleTownGroundY(townData, px0, pz0) + lineYOff;
        const by = sampleTownGroundY(townData, px1, pz1) + lineYOff;
        appendOrientedQuad(
          dashBucket,
          [px0 - drx, ay, pz0 - drz],
          [px0 + drx, ay, pz0 + drz],
          [px1 + drx, by, pz1 + drz],
          [px1 - drx, by, pz1 - drz],
          0, 0, 1, 1,
          [0, 1, 0]
        );
      }
    }
  }
}

/**
 * 4頂点住宅向けの切妻屋根（＋三角形の妻壁）を追加する
 */
function appendGabledRoof(roofBucket, wallBucket, pts, yTop, ridgeH) {
  const d01 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const d12 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
  let a, b, c, d;
  if (d01 >= d12) {
    // 棟は p0-p1 / p2-p3 に平行
    a = pts[0]; b = pts[1]; c = pts[2]; d = pts[3];
  } else {
    a = pts[1]; b = pts[2]; c = pts[3]; d = pts[0];
  }
  const mA = [(d[0] + a[0]) * 0.5, yTop + ridgeH, (d[1] + a[1]) * 0.5];
  const mB = [(b[0] + c[0]) * 0.5, yTop + ridgeH, (b[1] + c[1]) * 0.5];
  const centerX = (a[0] + b[0] + c[0] + d[0]) * 0.25;
  const centerZ = (a[1] + b[1] + c[1] + d[1]) * 0.25;

  const eA = [a[0], yTop, a[1]];
  const eB = [b[0], yTop, b[1]];
  const eC = [c[0], yTop, c[1]];
  const eD = [d[0], yTop, d[1]];

  // 2面の勾配屋根（必ず +Y 上向き）
  appendOrientedQuad(roofBucket, eA, eB, mB, mA, 0, 0, 1, 1, [0, 1, 0]);
  appendOrientedQuad(roofBucket, eC, eD, mA, mB, 0, 0, 1, 1, [0, 1, 0]);

  // 2面の三角妻壁（建物の外向き）
  appendOrientedTri(wallBucket, eD, eA, mA, [mA[0] - centerX, 0, mA[2] - centerZ]);
  appendOrientedTri(wallBucket, eB, eC, mB, [mB[0] - centerX, 0, mB[2] - centerZ]);
}

/**
 * 美原小学校体育館のアーチ型かまぼこ屋根（8分割スムースアーチ）
 */
function appendGymBarrelRoof(roofBucket, wallBucket, pts, yTop, archRise = 3.2) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const segs = 8;
  const zMid = (minZ + maxZ) * 0.5;
  const xMid = (minX + maxX) * 0.5;

  if (spanX >= spanZ) {
    // 棟は X 方向、Z 方向へアーチをかける（美原小体育館の実形状！）
    const halfSpan = spanZ * 0.5;
    for (let s = 0; s < segs; s++) {
      const a0 = Math.PI * (s / segs);
      const a1 = Math.PI * ((s + 1) / segs);
      const z0 = zMid - Math.cos(a0) * halfSpan;
      const y0 = yTop + Math.sin(a0) * archRise;
      const z1 = zMid - Math.cos(a1) * halfSpan;
      const y1 = yTop + Math.sin(a1) * archRise;
      appendOrientedQuad(
        roofBucket,
        [minX - 0.35, y0, z0],
        [maxX + 0.35, y0, z0],
        [maxX + 0.35, y1, z1],
        [minX - 0.35, y1, z1],
        0, s / segs, 1, (s + 1) / segs,
        [0, 1, 0]
      );
      // 両端妻アーチ壁（無地コンクリート面のUVを使用して窓の写り込みを防止！）
      const gUv = [0.06, 0.52];
      appendOrientedTri(wallBucket, [minX, yTop, z0], [minX, yTop, z1], [minX, y1, z1], [-1, 0, 0], gUv, gUv, gUv);
      if (y0 > yTop + 0.05) {
        appendOrientedTri(wallBucket, [minX, yTop, z0], [minX, y1, z1], [minX, y0, z0], [-1, 0, 0], gUv, gUv, gUv);
      }
      appendOrientedTri(wallBucket, [maxX, yTop, z0], [maxX, yTop, z1], [maxX, y1, z1], [1, 0, 0], gUv, gUv, gUv);
      if (y0 > yTop + 0.05) {
        appendOrientedTri(wallBucket, [maxX, yTop, z0], [maxX, y1, z1], [maxX, y0, z0], [1, 0, 0], gUv, gUv, gUv);
      }
    }
  } else {
    const halfSpan = spanX * 0.5;
    for (let s = 0; s < segs; s++) {
      const a0 = Math.PI * (s / segs);
      const a1 = Math.PI * ((s + 1) / segs);
      const x0 = xMid - Math.cos(a0) * halfSpan;
      const y0 = yTop + Math.sin(a0) * archRise;
      const x1 = xMid - Math.cos(a1) * halfSpan;
      const y1 = yTop + Math.sin(a1) * archRise;
      appendOrientedQuad(
        roofBucket,
        [x0, y0, minZ - 0.35],
        [x0, y0, maxZ + 0.35],
        [x1, y1, maxZ + 0.35],
        [x1, y1, minZ - 0.35],
        0, s / segs, 1, (s + 1) / segs,
        [0, 1, 0]
      );
    }
  }
}

function appendBox(bk, cx, cy, cz, w, h, d) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  appendQuad(bk, [cx - hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz + hd], 0, 0, 1, 0, 0, 1, 1);
  appendQuad(bk, [cx + hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz - hd], [cx - hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz - hd], 0, 0, -1, 0, 0, 1, 1);
  appendQuad(bk, [cx - hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz + hd], [cx - hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz - hd], -1, 0, 0, 0, 0, 1, 1);
  appendQuad(bk, [cx + hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz - hd], [cx + hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz + hd], 1, 0, 0, 0, 0, 1, 1);
  appendQuad(bk, [cx - hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz - hd], [cx - hw, cy + hh, cz - hd], 0, 1, 0, 0, 0, 1, 1);
}

function buildSchoolAndRoadsideProps(THREE, townGroup, townData, atlases) {
  const lm = (townData.landmarks || []).find((l) => l.name && l.name.includes('美原小学校'));
  const baseSchoolX = lm ? lm.x : 109.0;
  const baseSchoolZ = lm ? lm.z : 83.4;

  // 美原小学校の実在プール水面（航空写真より x=161.8, z=127.1）
  const poolY = sampleTownGroundY(townData, 161.8, 127.1) + 0.08;
  const poolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(25.0, 13.5),
    new THREE.MeshStandardMaterial({
      color: '#1fa2dc',
      emissive: '#0c4a6e',
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.25,
    })
  );
  poolWater.rotation.x = -Math.PI * 0.5;
  poolWater.position.set(161.8, poolY, 127.1);
  townGroup.add(poolWater);

  // 校庭道路沿いコンクリート塀基礎＋フェンス支柱（x∈[54..138], z=25.5）
  const baseWallBucket = createGeoBucket();
  const fenceBucket = createGeoBucket();
  const fy = sampleTownGroundY(townData, 95, 25.5);
  // 正門開口 x∈[61..67]
  appendBox(baseWallBucket, 57.5, fy + 0.45, 25.5, 7.0, 0.9, 0.35);
  appendBox(baseWallBucket, 102.5, fy + 0.45, 25.5, 71.0, 0.9, 0.35);
  appendBox(baseWallBucket, 61.2, fy + 1.08, 25.5, 0.68, 2.16, 0.68);
  appendBox(baseWallBucket, 67.4, fy + 1.08, 25.5, 0.68, 2.16, 0.68);
  for (let fx = 68.5; fx <= 137.5; fx += 4.5) {
    appendBox(fenceBucket, fx, fy + 1.48, 25.5, 0.08, 1.35, 0.08);
  }
  appendBox(fenceBucket, 103.0, fy + 2.14, 25.5, 70.0, 0.08, 0.08);
  appendBox(fenceBucket, 103.0, fy + 1.50, 25.5, 70.0, 0.06, 0.06);

  const concreteFenceMat = new THREE.MeshStandardMaterial({ color: '#c4beb2', roughness: 0.88 });
  const steelFenceMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.52, metalness: 0.62 });
  finalizeBucket(THREE, baseWallBucket, concreteFenceMat, townGroup, 'school_wall');
  finalizeBucket(THREE, fenceBucket, steelFenceMat, townGroup, 'school_fence');

  // 校門サイン「所沢市立 美原小学校」
  if (atlases.schoolSignTex) {
    const signMat = new THREE.MeshStandardMaterial({
      map: atlases.schoolSignTex,
      emissiveMap: atlases.schoolSignTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.38,
      roughness: 0.4,
    });
    const gateSign = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.14), [
      concreteFenceMat, concreteFenceMat, concreteFenceMat, concreteFenceMat, signMat, signMat,
    ]);
    gateSign.position.set(64.3, fy + 2.48, 25.5);
    townGroup.add(gateSign);
  }

  // 交差点標識「美原小学校前」
  if (atlases.intersectionSignTex) {
    const py = sampleTownGroundY(townData, 16.5, 22.8);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 4.6, 8), steelFenceMat);
    pole.position.set(16.5, py + 2.3, 22.8);
    townGroup.add(pole);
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
    intSign.position.set(16.5, py + 4.35, 22.8);
    townGroup.add(intSign);
  }

  // 校舎屋上の時計塔シルエット
  const schoolClock = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.8, 4.2),
    new THREE.MeshStandardMaterial({ color: '#e5e0d3', roughness: 0.75 })
  );
  schoolClock.position.set(baseSchoolX - 24, sampleTownGroundY(townData, baseSchoolX, baseSchoolZ) + 13.4, baseSchoolZ - 32);
  townGroup.add(schoolClock);

  // ---- 実在の並木ベルト（航空写真から抽出：InstancedMesh 2ドローコール！） ----
  const treeCoords = [];
  // 美原小学校 西側（通り沿い）
  for (let x = 52; x <= 136; x += 6.5) {
    if (x >= 59 && x <= 69) continue; // 正門を開ける
    treeCoords.push([x, 28.4 + ((x * 7) % 3) * 0.7, 1.0 + ((x * 3) % 3) * 0.18]);
  }
  // 美原小学校 南側校庭外周
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    treeCoords.push([16 + t * 38, 65 + t * 69, 1.1 + (i % 3) * 0.2]);
  }
  // 並木四丁目・南側通りのケヤキ並木
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    treeCoords.push([-30 - t * 80, 34 - t * 12, 1.05 + (i % 3) * 0.18]);
  }
  // 体育館わき＆校舎裏の植栽
  for (let x = 18; x <= 50; x += 8) treeCoords.push([x, 26.8, 0.92]);
  for (let z = 62; z <= 132; z += 11) treeCoords.push([142, z, 1.05]);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#45382c', roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#2d503a',
    emissive: '#0e1d14',
    emissiveIntensity: 0.42,
    roughness: 0.88,
  });
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 3.2, 6), trunkMat, treeCoords.length);
  const leaves = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.35, 1), leafMat, treeCoords.length);
  const dm = new THREE.Object3D();
  treeCoords.forEach(([tx, tz, sc], i) => {
    const gy = sampleTownGroundY(townData, tx, tz);
    dm.position.set(tx, gy + 1.5 * sc, tz);
    dm.rotation.set(0, i * 0.9, 0);
    dm.scale.set(sc, sc, sc);
    dm.updateMatrix();
    trunks.setMatrixAt(i, dm.matrix);

    dm.position.set(tx, gy + 4.0 * sc, tz);
    dm.scale.set(sc * 1.05, sc * 0.92, sc * 1.05);
    dm.updateMatrix();
    leaves.setMatrixAt(i, dm.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  trunks.name = 'mihara_tree_trunks';
  leaves.name = 'mihara_tree_canopies';
  townGroup.add(trunks, leaves);

  // ---- 美原小学校前通りの電柱＆街灯（InstancedMesh 2ドローコール！） ----
  const poleSpots = [];
  for (let px = -160; px <= 240; px += 30) {
    if (Math.abs(px) < 18) continue;
    poleSpots.push([px, 23.6]);
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.8 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe8b5' });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6), poleMat, poleSpots.length);
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.14, 0.85), bulbMat, poleSpots.length);
  poleSpots.forEach(([px, pz], i) => {
    const gy = sampleTownGroundY(townData, px, pz);
    dm.position.set(px, gy + 3.78, pz);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(1, 1, 1);
    dm.updateMatrix();
    poles.setMatrixAt(i, dm.matrix);

    dm.position.set(px, gy + 5.75, pz - 0.85);
    dm.updateMatrix();
    bulbs.setMatrixAt(i, dm.matrix);
  });
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.name = 'mihara_ave_poles';
  bulbs.name = 'mihara_ave_lamps';
  townGroup.add(poles, bulbs);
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
  const orthoUrl = new URL('../assets/map/mihara_ortho.webp', import.meta.url).href;
  const texLoader = new THREE.TextureLoader();

  fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      if (disposed) return;
      townData = data;

      // 1a. 外側地平線スカート（シームレス夕暮れ地平線）
      const skirtGeo = new THREE.PlaneGeometry(2200, 2200);
      skirtGeo.rotateX(-Math.PI * 0.5);
      const skirtMat = new THREE.MeshStandardMaterial({
        color: '#25302e',
        emissive: '#0c1215',
        emissiveIntensity: 0.45,
        roughness: 0.98,
      });
      const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
      skirtMesh.position.y = -1.8;
      skirtMesh.name = 'mihara_horizon_skirt';
      townGroup.add(skirtMesh);

      // 1b. 1km×1km 航空写真ドレープ地形（80×80 DEM5A・1ドローコール）
      const terrainGeo = new THREE.PlaneGeometry(1000, 1000, 80, 80);
      terrainGeo.rotateX(-Math.PI * 0.5);
      const tPos = terrainGeo.attributes.position;
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i);
        const vz = tPos.getZ(i);
        const gy = sampleTownGroundY(data, vx, vz);
        const underLocal = Math.abs(vx) < 29 && vz > -6 && vz < 24.5;
        tPos.setY(i, gy - (underLocal ? 0.08 : 0.04));
      }
      terrainGeo.computeVertexNormals();
      const orthoTex = texLoader.load(orthoUrl);
      orthoTex.colorSpace = THREE.SRGBColorSpace;
      orthoTex.anisotropy = 4;
      registry.push(orthoTex);
      const terrainMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: orthoTex,
        emissiveMap: orthoTex,
        emissive: '#a8bdd8',
        emissiveIntensity: 0.36,
        roughness: 0.94,
        metalness: 0.0,
      });
      emissiveMats.push({ mat: terrainMat, eve: 0.36, night: 0.14 });
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.name = 'mihara_terrain_ortho';
      townGroup.add(terrainMesh);

      // 2. 細分割道路ネットワーク＋白線＋立体歩道＆縁石（3ドローコール）
      const roadBucket = createGeoBucket();
      const dashBucket = createGeoBucket();
      const sidewalkBucket = createGeoBucket();
      for (const rd of data.r || []) {
        const halfW = (rd[0] * 0.1) * 0.5;
        const cls = rd[1];
        const pts = [];
        for (let i = 2; i < rd.length; i += 2) {
          pts.push([rd[i] * 0.1, rd[i + 1] * 0.1]);
        }
        appendRoadNetwork(roadBucket, dashBucket, sidewalkBucket, pts, halfW, cls, data);
      }

      const roadAsphaltTex = pbr?.sets?.asphalt?.map || null;
      const roadMat = new THREE.MeshStandardMaterial({
        color: roadAsphaltTex ? '#98a0ad' : '#525e70',
        map: roadAsphaltTex,
        emissive: '#141b26',
        emissiveIntensity: 0.30,
        roughness: 0.86,
        metalness: 0.04,
      });
      const dashMat = new THREE.MeshBasicMaterial({ color: '#dde3ec' });
      const swTex = pbr?.sets?.concrete?.map || null;
      const sidewalkMat = new THREE.MeshStandardMaterial({
        color: swTex ? '#b8b4ac' : '#96928a',
        map: swTex,
        emissive: '#18191c',
        emissiveIntensity: 0.28,
        roughness: 0.88,
        metalness: 0.0,
      });
      finalizeBucket(THREE, roadBucket, roadMat, townGroup, 'mihara_roads');
      finalizeBucket(THREE, dashBucket, dashMat, townGroup, 'mihara_road_lines');
      finalizeBucket(THREE, sidewalkBucket, sidewalkMat, townGroup, 'mihara_sidewalks');

      // 3. 西武新宿線（軌道＋バラスト）
      const railBucket = createGeoBucket();
      for (const line of data.rail || []) {
        const pts = [];
        for (let i = 0; i < line.length; i += 2) pts.push([line[i] * 0.1, line[i + 1] * 0.1]);
        for (let i = 0; i < pts.length - 1; i++) {
          const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
          const len = Math.hypot(x1 - x0, z1 - z0);
          if (len < 0.2) continue;
          const rx = (-(z1 - z0) / len) * 4.2, rz = ((x1 - x0) / len) * 4.2;
          const y0 = sampleTownGroundY(data, x0, z0) + 0.06;
          const y1 = sampleTownGroundY(data, x1, z1) + 0.06;
          appendOrientedQuad(railBucket, [x0 - rx, y0, z0 - rz], [x0 + rx, y0, z0 + rz], [x1 + rx, y1, z1 + rz], [x1 - rx, y1, z1 - rz], 0, 0, len / 6, 1, [0, 1, 0]);
        }
      }
      finalizeBucket(THREE, railBucket, new THREE.MeshStandardMaterial({ color: '#4c5868', roughness: 0.65, metalness: 0.42 }), townGroup, 'mihara_railway');

      // 4. 結合建物群（2,231棟 → 6材質壁＋平屋根＋切妻屋根2色＋体育館かまぼこ屋根！）
      const wallBuckets = [
        createGeoBucket(), // 0: school
        createGeoBucket(), // 1: house_light
        createGeoBucket(), // 2: house_warm
        createGeoBucket(), // 3: apartment
        createGeoBucket(), // 4: commercial_near
        createGeoBucket(), // 5: school_gym
      ];
      const flatRoofBucket = createGeoBucket();
      const slateRoofBucket = createGeoBucket();
      const terraRoofBucket = createGeoBucket();
      const gymRoofBucket = createGeoBucket();
      const newColliders = [];

      data.b.forEach((b, bIdx) => {
        const bk = Math.max(0, Math.min(5, b[0]));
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
        if (pts.length < 3) return;
        newColliders.push({ minX, maxX, minZ, maxZ });

        if (signedAreaXZ(pts) > 0) pts.reverse();

        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const gy = sampleTownGroundY(data, cx, cz);
        const yBot = gy - 2.2;
        const yTop = gy + h;
        const targetWall = wallBuckets[bk];
        const isRes = bk === 1 || bk === 2;
        const vTop = bk === 0 ? (h / 12.0) : (bk === 5 ? 1.0 : (isRes ? Math.max(0.85, h / 6.8) : (h / 12.0)));
        const uScale = bk === 0 ? 16.0 : (bk === 5 ? 14.0 : (isRes ? 11.0 : 10.0));

        // 外壁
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
          const u1 = edgeLen / uScale;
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

        // 屋根の作り分け：体育館＝かまぼこアーチ／4頂点住宅＝切妻屋根／その他＝陸屋根
        if (bk === 5) {
          appendGymBarrelRoof(gymRoofBucket, targetWall, pts, yTop, 3.2);
        } else if (isRes && pts.length === 4 && h >= 4.5) {
          const ridgeH = 1.35 + (bIdx % 6) * 0.1;
          const rBucket = (bIdx % 3 === 0) ? terraRoofBucket : slateRoofBucket;
          appendGabledRoof(rBucket, targetWall, pts, yTop, ridgeH);
        } else {
          const contour2D = pts.map((p) => new THREE.Vector2(p[0], -p[1]));
          const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
          const rBase = flatRoofBucket.pos.length / 3;
          for (const p of pts) {
            flatRoofBucket.pos.push(p[0], yTop, p[1]);
            flatRoofBucket.nor.push(0, 1, 0);
            flatRoofBucket.uv.push((p[0] - minX) * 0.1, (p[1] - minZ) * 0.1);
          }
          for (const tri of tris) {
            const [i0, i1, i2] = tri;
            const a = pts[i0], c = pts[i1], d = pts[i2];
            const ny = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]);
            if (ny >= 0) flatRoofBucket.idx.push(rBase + i0, rBase + i1, rBase + i2);
            else flatRoofBucket.idx.push(rBase + i0, rBase + i2, rBase + i1);
          }
        }
      });

      const schoolWallMat = new THREE.MeshStandardMaterial({
        color: '#e8e2d5',
        map: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        emissive: '#fff4dc',
        emissiveIntensity: 0.50,
        roughness: 0.78,
      });
      const houseLightMat = new THREE.MeshStandardMaterial({
        color: '#aeb6c4',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#f5dfc4',
        emissiveIntensity: 0.44,
        roughness: 0.84,
      });
      const houseWarmMat = new THREE.MeshStandardMaterial({
        color: '#c4b4a2',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#ffd5a2',
        emissiveIntensity: 0.44,
        roughness: 0.84,
      });
      const aptMat = new THREE.MeshStandardMaterial({
        color: '#9aa4b4',
        map: atlases.buildingWindowsTex,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#ffe7be',
        emissiveIntensity: 0.50,
        roughness: 0.74,
      });
      const commMat = new THREE.MeshStandardMaterial({
        color: '#c2cbd8',
        map: atlases.buildingWindowsTex,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#fff1cc',
        emissiveIntensity: 0.58,
        roughness: 0.66,
      });
      const gymWallMat = new THREE.MeshStandardMaterial({
        color: '#e0dfd8',
        map: atlases.gymWindowsTex || atlases.schoolWindowsTex,
        emissiveMap: atlases.gymWindowsTex || atlases.schoolWindowsTex,
        emissive: '#ffecc4',
        emissiveIntensity: 0.48,
        roughness: 0.76,
      });
      const flatRoofMat = new THREE.MeshStandardMaterial({
        color: '#5a667a',
        emissive: '#202938',
        emissiveIntensity: 0.48,
        roughness: 0.82,
        metalness: 0.06,
      });
      const slateRoofMat = new THREE.MeshStandardMaterial({
        color: '#3f4b60',
        emissive: '#171e2b',
        emissiveIntensity: 0.45,
        roughness: 0.78,
        metalness: 0.08,
      });
      const terraRoofMat = new THREE.MeshStandardMaterial({
        color: '#6e4e42',
        emissive: '#241815',
        emissiveIntensity: 0.44,
        roughness: 0.82,
        metalness: 0.04,
      });
      const gymRoofMat = new THREE.MeshStandardMaterial({
        color: '#8f9aac',
        emissive: '#27303e',
        emissiveIntensity: 0.42,
        roughness: 0.45,
        metalness: 0.35,
      });

      emissiveMats.push(
        { mat: schoolWallMat, eve: 0.50, night: 0.68 },
        { mat: houseLightMat, eve: 0.44, night: 0.62 },
        { mat: houseWarmMat, eve: 0.44, night: 0.62 },
        { mat: aptMat, eve: 0.50, night: 0.72 },
        { mat: commMat, eve: 0.58, night: 0.80 },
        { mat: gymWallMat, eve: 0.48, night: 0.65 },
        { mat: flatRoofMat, eve: 0.48, night: 0.25 },
        { mat: slateRoofMat, eve: 0.45, night: 0.22 },
        { mat: terraRoofMat, eve: 0.44, night: 0.22 },
        { mat: gymRoofMat, eve: 0.42, night: 0.22 }
      );

      finalizeBucket(THREE, wallBuckets[0], schoolWallMat, townGroup, 'mihara_school_walls');
      finalizeBucket(THREE, wallBuckets[1], houseLightMat, townGroup, 'mihara_houses_light');
      finalizeBucket(THREE, wallBuckets[2], houseWarmMat, townGroup, 'mihara_houses_warm');
      finalizeBucket(THREE, wallBuckets[3], aptMat, townGroup, 'mihara_apartments');
      finalizeBucket(THREE, wallBuckets[4], commMat, townGroup, 'mihara_commercial');
      finalizeBucket(THREE, wallBuckets[5], gymWallMat, townGroup, 'mihara_gym_walls');
      finalizeBucket(THREE, flatRoofBucket, flatRoofMat, townGroup, 'mihara_roofs_flat');
      finalizeBucket(THREE, slateRoofBucket, slateRoofMat, townGroup, 'mihara_roofs_slate');
      finalizeBucket(THREE, terraRoofBucket, terraRoofMat, townGroup, 'mihara_roofs_terra');
      finalizeBucket(THREE, gymRoofBucket, gymRoofMat, townGroup, 'mihara_gym_roof');

      // 5. 美原小学校プール・校門フェンス・標識・実在並木ベルト・沿道街灯
      buildSchoolAndRoadsideProps(THREE, townGroup, data, atlases);

      colliders = newColliders;
      ready = true;
      if (opts.onCollidersReady) opts.onCollidersReady(colliders);
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[mihara-town] load skipped:', err?.message || err);
      }
    });

  return controller;
}
