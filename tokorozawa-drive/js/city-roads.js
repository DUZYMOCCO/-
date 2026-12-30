import { kyujoRoadBlend } from './terrain-5m.js?v=56';
import { needsShinGuardRoadDetail, tessellateGuardSurface } from './railway-grade.js?v=51';
import { createStreamScanGate, STREAM_MOVEMENT_M } from './stream-scan.js?v=44';

/**
 * 僕、アルバイトォォ！3D — 所沢市全域 道路網・鉄道・地形ストリーミング（v4.11.0）
 * 4km四方（±2,000m）の外側に広がる所沢市165町丁の実在道路・鉄道・200m標高を
 * 低ドローコール（常駐幹線3メッシュ＋周辺1kmセルのオンデマンド取得＆解放）で描画する。
 * sampleCityDem / blendCityElevation / findNearestRoadPose は DOM / WebGL 非依存で単体テスト可能。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 全市200m DEMグリッドの双線形補間（範囲外は端へクランプ）
 */
export function sampleCityDem(dem, x, z) {
  if (!dem || !dem.cm || !dem.nx || !dem.nz) return 0;
  const { x0, z0, nx, nz, step, cm } = dem;
  const fx = clamp((x - x0) / step, 0, nx - 1.0001);
  const fz = clamp((z - z0) / step, 0, nz - 1.0001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = cm[iz * nx + ix];
  const h10 = cm[iz * nx + ix + 1];
  const h01 = cm[(iz + 1) * nx + ix];
  const h11 = cm[(iz + 1) * nx + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01;
}

/**
 * 4km地形（±1860m）と全市200m DEM（±2000m外側）を滑らかに接続（段差0.00m）
 */
export function blendCityElevation(x, z, outerHeight, cityHeight) {
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m <= 1860) return outerHeight(x, z);
  if (m >= 2000) return cityHeight(x, z);
  const t = (m - 1860) / 140;
  const s = t * t * (3 - 2 * t);
  const a = outerHeight(x, z);
  const b = cityHeight(x, z);
  return a + (b - a) * s;
}

/**
 * 道路リスト（{ points, width }[]）から指定座標に最も近い路面座標と走行方位 yaw を返す
 */
export function findNearestRoadPose(roads, x, z) {
  let bestD2 = Infinity;
  let best = null;
  if (!Array.isArray(roads)) return null;
  for (let i = 0; i < roads.length; i++) {
    const rd = roads[i];
    const pts = rd?.points;
    if (!pts || pts.length < 2) continue;
    for (let j = 0; j < pts.length - 1; j++) {
      const ax = pts[j][0], az = pts[j][1];
      const bx = pts[j + 1][0], bz = pts[j + 1][1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d2 < bestD2) {
        bestD2 = d2;
        const len = Math.sqrt(l2);
        const ux = dx / len, uz = dz / len;
        best = {
          x: px,
          z: pz,
          yaw: Math.atan2(ux, uz),
          width: rd.width || 6,
          dist: Math.sqrt(d2),
        };
      }
    }
  }
  return best;
}

function makeBucket() {
  return { pos: [], nor: [], uv: [], idx: [] };
}

function pushQuad(b, p0, p1, p2, p3, u0, v0, u1, v1) {
  const s = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  b.nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  b.uv.push(u0, v0, u0, v1, u1, v1, u1, v0);
  // Winding (p0->p1->p2) has +Y upward normal for p0=L0, p1=R0, p2=R1, p3=L1
  b.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
}

function buildMesh(THREE, b, mat, parent, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setIndex(b.idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function decodeMajor(rows) {
  const out = [];
  for (const r of rows || []) {
    const pts = [];
    for (let i = 2; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
    if (pts.length >= 2) out.push({ width: r[0], cls: r[1], points: pts });
  }
  return out;
}

/**
 * 所沢市全域（4km外側）の常駐幹線・鉄道・1kmセル細街路＋地形ストリーミング
 */
export function createCityRoads(THREE, parent, getGroundY, mats, onMapChange, onRailReady) {
  const group = new THREE.Group();
  group.name = 'tokorozawa_city_roads';
  parent.add(group);

  let disposed = false;
  let ready = false;
  let data = null;
  let majorRoads = [];
  let railPolylines = [];
  let cellList = [];
  let cellSet = new Set();
  const cellGroups = new Map();
  const cellRoadsMap = new Map();
  const scanGate = createStreamScanGate();
  const loading = new Map();
  const failed = new Map();
  const major5mOverlays = new Map();
  const has5mCell = new Set();
  let majorRoadsMesh = null;
  let majorLinesMesh = null;
  let loadedCount = 0;
  let evictedCount = 0;

  const baseUrl = new URL('../assets/map/city-roads/', import.meta.url).href;
  const lineMat = new THREE.MeshBasicMaterial({
    color: '#f1f5f9',
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    emissive: '#1e293b',
    emissiveIntensity: 0.35,
    roughness: 0.62,
    metalness: 0.45,
  });

  function appendRoadRibbon(roadB, dashB, width, cls, pts, yOff, subLen = 28) {
    const halfW = width * 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax0 = pts[i][0], az0 = pts[i][1];
      const ax1 = pts[i + 1][0], az1 = pts[i + 1][1];
      const tLen = Math.hypot(ax1 - ax0, az1 - az0);
      if (tLen < 0.6) continue;
      const ux = (ax1 - ax0) / tLen, uz = (az1 - az0) / tLen;
      const rx = -uz * halfW, rz = ux * halfW;
      const steps = Math.max(1, Math.ceil(tLen / subLen));
      for (let s = 0; s < steps; s++) {
        const k0 = s / steps, k1 = (s + 1) / steps;
        const sx0 = ax0 + (ax1 - ax0) * k0, sz0 = az0 + (az1 - az0) * k0;
        const sx1 = ax0 + (ax1 - ax0) * k1, sz1 = az0 + (az1 - az0) * k1;
        const fineStadium = subLen === 6 && (kyujoRoadBlend(sx0, sz0) > 0 || kyujoRoadBlend(sx1, sz1) > 0);
        const gy = (x, z) => getGroundY(x, z) + (fineStadium ? yOff + (0.032-yOff)*kyujoRoadBlend(x,z) : yOff);
        if (fineStadium) {
          tessellateGuardSurface([sx0-rx,sz0-rz],[sx0+rx,sz0+rz],[sx1+rx,sz1+rz],[sx1-rx,sz1-rz],gy,
            (a,b,c,d)=>pushQuad(roadB,a,b,c,d,0,0,.14,.14),1);
          continue;
        }
        if(needsShinGuardRoadDetail(sx0,sz0,sx1,sz1)){
          tessellateGuardSurface([sx0-rx,sz0-rz],[sx0+rx,sz0+rz],[sx1+rx,sz1+rz],[sx1-rx,sz1-rz],gy,
            (a,b,c,d)=>pushQuad(roadB,a,b,c,d,0,0,.14,.14));
          continue;
        }
        pushQuad(
          roadB,
          [sx0 - rx, gy(sx0 - rx, sz0 - rz), sz0 - rz],
          [sx0 + rx, gy(sx0 + rx, sz0 + rz), sz0 + rz],
          [sx1 + rx, gy(sx1 + rx, sz1 + rz), sz1 + rz],
          [sx1 - rx, gy(sx1 - rx, sz1 - rz), sz1 - rz],
          0, 0, Math.hypot(sx1 - sx0, sz1 - sz0) / 10, halfW / 5
        );
      }
      if (dashB && cls >= 1 && tLen >= 10.0) {
        const nx = -uz * 0.14, nz = ux * 0.14;
        for (let d = 3.0; d + 4.5 < tLen; d += 11.0) {
          const px0 = ax0 + ux * d, pz0 = az0 + uz * d;
          const px1 = ax0 + ux * (d + 4.5), pz1 = az0 + uz * (d + 4.5);
          const ay = getGroundY(px0, pz0) + yOff + 0.09;
          const by = getGroundY(px1, pz1) + yOff + 0.09;
          pushQuad(
            dashB,
            [px0 - nx, ay, pz0 - nz],
            [px0 + nx, ay, pz0 + nz],
            [px1 + nx, by, pz1 + nz],
            [px1 - nx, by, pz1 - nz],
            0, 0, 1, 1
          );
        }
      }
    }
  }

  function buildCell(key, gx, gz, rows) {
    const cg = new THREE.Group();
    cg.name = `city_cell_${key}`;

    // 1. 郊外地面パッチ（4km内側へ潜らせてシームレス接続！5mメッシュがあるセルは非表示にして重ねない）
    const cx = gx * 1000 + 500;
    const cz = gz * 1000 + 500;
    const gGeo = new THREE.PlaneGeometry(1000, 1000, 24, 24);
    gGeo.rotateX(-Math.PI * 0.5);
    const pos = gGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const inside4k = Math.max(Math.abs(wx), Math.abs(wz)) < 1995;
      pos.setY(i, getGroundY(wx, wz) - (inside4k ? 0.55 : 0.22));
    }
    gGeo.computeVertexNormals();
    const gMesh = new THREE.Mesh(gGeo, mats.groundMat);
    gMesh.position.set(cx, 0, cz);
    gMesh.name = `city_ground_${key}`;
    if (has5mCell.has(key)) gMesh.visible = false;
    cg.add(gMesh);

    // 2. セル内の細街路＆生活道路（cls === 0 を中心に描画。5mセルでは6m分割で坂に追従！）
    const roadB = makeBucket();
    const dashB = makeBucket();
    const segs = [];
    const localSubLen = has5mCell.has(key) ? 6 : 16;
    for (const r of rows) {
      const w = r[0], cls = r[1], x0 = r[2], z0 = r[3], x1 = r[4], z1 = r[5];
      segs.push({ width: w, cls, points: [[x0, z0], [x1, z1]] });
      if (cls === 0) {
        appendRoadRibbon(roadB, null, w, cls, [[x0, z0], [x1, z1]], has5mCell.has(key) ? 0.16 : 0.055, localSubLen);
      }
    }
    buildMesh(THREE, roadB, mats.roadMat, cg, `city_roads_${key}`);
    buildMesh(THREE, dashB, lineMat, cg, `city_lines_${key}`);

    group.add(cg);
    cellGroups.set(key, cg);
    cellRoadsMap.set(key, segs);
    if (has5mCell.has(key)) rebuildMajor5mOverlay(key, gx, gz);
    loadedCount++;
    if (onMapChange) onMapChange();
  }

  function rebuildMajor5mOverlay(key, gx, gz) {
    const old = major5mOverlays.get(key);
    if (old) {
      old.removeFromParent();
      old.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      major5mOverlays.delete(key);
    }
    if (!majorRoads.length) return;
    const x0 = gx * 1000 - 20, x1 = (gx + 1) * 1000 + 20;
    const z0 = gz * 1000 - 20, z1 = (gz + 1) * 1000 + 20;
    const ov = new THREE.Group();
    ov.name = `city_major_5m_${key}`;
    const roadB = makeBucket();
    const dashB = makeBucket();
    for (const rd of majorRoads) {
      const pts = rd.points;
      let hit = false;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][0] >= x0 && pts[i][0] <= x1 && pts[i][1] >= z0 && pts[i][1] <= z1) { hit = true; break; }
      }
      if (!hit) continue;
      appendRoadRibbon(roadB, dashB, rd.width, rd.cls, pts, 0.24, 6);
      // Crisp white edge lines along 5m slope roads so hill contours pop while driving
      const halfW = rd.width * 0.5 - 0.18;
      for (const side of [-1, 1]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const ax0 = pts[i][0], az0 = pts[i][1];
          const ax1 = pts[i + 1][0], az1 = pts[i + 1][1];
          const tLen = Math.hypot(ax1 - ax0, az1 - az0);
          if (tLen < 1.0) continue;
          const ux = (ax1 - ax0) / tLen, uz = (az1 - az0) / tLen;
          const ex = -uz * side * halfW, ez = ux * side * halfW;
          const nx = -uz * 0.09, nz = ux * 0.09;
          const steps = Math.max(1, Math.ceil(tLen / 6));
          for (let s = 0; s < steps; s++) {
            const k0 = s / steps, k1 = (s + 1) / steps;
            const px0 = ax0 + (ax1 - ax0) * k0 + ex, pz0 = az0 + (az1 - az0) * k0 + ez;
            const px1 = ax0 + (ax1 - ax0) * k1 + ex, pz1 = az0 + (az1 - az0) * k1 + ez;
            if (kyujoRoadBlend(px0,pz0) > 0 || kyujoRoadBlend(px1,pz1) > 0) {
              const lineY=(x,z)=>getGroundY(x,z)+.31+(.046-.31)*kyujoRoadBlend(x,z);
              tessellateGuardSurface([px0-nx,pz0-nz],[px0+nx,pz0+nz],[px1+nx,pz1+nz],[px1-nx,pz1-nz],lineY,
                (a,b,c,d)=>pushQuad(dashB,a,b,c,d,0,0,1,1),1);
              continue;
            }
            const ay = getGroundY(px0, pz0) + 0.31;
            const by = getGroundY(px1, pz1) + 0.31;
            pushQuad(dashB, [px0 - nx, ay, pz0 - nz], [px0 + nx, ay, pz0 + nz], [px1 + nx, by, pz1 + nz], [px1 - nx, by, pz1 - nz], 0, 0, 1, 1);
          }
        }
      }
    }
    buildMesh(THREE, roadB, mats.roadMat, ov, `city_major_5m_roads_${key}`);
    buildMesh(THREE, dashB, lineMat, ov, `city_major_5m_lines_${key}`);
    if (ov.children.length > 0) {
      group.add(ov);
      major5mOverlays.set(key, ov);
    }
  }

  function depressCoarseMajorInCell(gx, gz) {
    const x0 = gx * 1000 - 8, x1 = (gx + 1) * 1000 + 8;
    const z0 = gz * 1000 - 8, z1 = (gz + 1) * 1000 + 8;
    for (const mesh of [majorRoadsMesh, majorLinesMesh]) {
      const pos = mesh?.geometry?.attributes?.position;
      if (!pos) continue;
      let dirty = false;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        if (vx < x0 || vx > x1 || vz < z0 || vz > z1) continue;
        pos.setY(i, getGroundY(vx, vz) - 1.5);
        dirty = true;
      }
      if (dirty) pos.needsUpdate = true;
    }
  }

  function rebuildCell5mRoads(key, gx, gz) {
    const cg = cellGroups.get(key);
    if (cg) {
      const gMesh = cg.getObjectByName(`city_ground_${key}`);
      if (gMesh) gMesh.visible = false;
      const oldRoads = cg.getObjectByName(`city_roads_${key}`);
      if (oldRoads) { oldRoads.removeFromParent(); oldRoads.geometry?.dispose(); }
      const segs = cellRoadsMap.get(key) || [];
      const roadB = makeBucket();
      for (const s of segs) {
        if (s.cls === 0) appendRoadRibbon(roadB, null, s.width, s.cls, s.points, 0.16, 6);
      }
      buildMesh(THREE, roadB, mats.roadMat, cg, `city_roads_${key}`);
    }
    depressCoarseMajorInCell(gx, gz);
    rebuildMajor5mOverlay(key, gx, gz);
  }

  function refreshCellFor5m(key, gx, gz) {
    if (disposed) return;
    has5mCell.add(key);
    rebuildCell5mRoads(key, gx, gz);
    // Neighbor cells may have built their 28m blend borders while this cell was still coarse DEM.
    for (const [nx, nz] of [[gx - 1, gz], [gx + 1, gz], [gx, gz - 1], [gx, gz + 1]]) {
      const nk = `${nx}_${nz}`;
      if (has5mCell.has(nk)) rebuildCell5mRoads(nk, nx, nz);
    }
  }

  function releaseCell(key) {
    const cg = cellGroups.get(key);
    if (!cg) return;
    cg.removeFromParent();
    cg.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    cellGroups.delete(key);
    cellRoadsMap.delete(key);
    evictedCount++;
    if (onMapChange) onMapChange();
  }

  fetch(`${baseUrl}index.json?v=31`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((json) => {
      if (disposed) return;
      data = json;
      majorRoads = decodeMajor(json.major);
      cellList = json.cells || [];
      cellSet = new Set(cellList.map(([x, z]) => `${x}_${z}`));
      // Set ready=true BEFORE building meshes so getGroundY() uses the real citywide DEM!
      ready = true;

      // 常駐の全市幹線道路＋中央破線＋鉄道（3ドローコール）
      const roadB = makeBucket();
      const dashB = makeBucket();
      for (const rd of majorRoads) {
        appendRoadRibbon(roadB, dashB, rd.width, rd.cls, rd.points, 0.075, 24);
      }
      majorRoadsMesh = buildMesh(THREE, roadB, mats.roadMat, group, 'city_major_roads');
      majorLinesMesh = buildMesh(THREE, dashB, lineMat, group, 'city_major_lines');

      railPolylines = [];
      for (const line of json.rail || []) {
        const pts = [];
        for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
        if (pts.length >= 2) railPolylines.push(pts);
      }
      if (onRailReady) {
        onRailReady(railPolylines);
      } else {
        const railB = makeBucket();
        for (const pts of railPolylines) appendRoadRibbon(railB, null, 9.6, 0, pts, 0.18, 36);
        buildMesh(THREE, railB, railMat, group, 'city_railways');
      }
      // If any 5m terrain cells finished loading before city-roads index, depress coarse major & overlay 5m roads now.
      for (const key of has5mCell) {
        const [gx, gz] = key.split('_').map(Number);
        depressCoarseMajorInCell(gx, gz);
        rebuildMajor5mOverlay(key, gx, gz);
      }

      if (onMapChange) onMapChange();
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[city-roads] load skipped:', err?.message || err);
      }
    });

  return {
    isReady: () => ready,
    getDem: () => data?.dem || null,
    sampleGroundY(x, z) {
      return data?.dem ? sampleCityDem(data.dem, x, z) : 0;
    },
    getLandmarks: () => data?.landmarks || [],
    getMajorRoads: () => majorRoads,
    getRailPolylines: () => railPolylines,
    getCellRoadsAt(gx, gz) {
      const key = gx + '_' + gz;
      return cellRoadsMap.get(key) ?? (cellSet.has(key) ? null : []);
    },
    getCellRoads() {
      const out = [];
      for (const segs of cellRoadsMap.values()) {
        for (let i = 0; i < segs.length; i++) out.push(segs[i]);
      }
      return out;
    },
    update(player) {
      if (!ready || !player || disposed) return;
      const now = Date.now();
      if (!scanGate.shouldScan(player, now)) return;
      const px = player.x, pz = player.z;
      const maxDist = (player.travelMode === 'fly' ? 2350 : 1650) + STREAM_MOVEMENT_M;
      const evictDist = (player.travelMode === 'fly' ? 3100 : 2300) + STREAM_MOVEMENT_M;

      // 遠方の解放
      for (const key of [...cellGroups.keys()]) {
        const [gx, gz] = key.split('_').map(Number);
        const d = Math.hypot(
          Math.max(0, Math.abs(px - (gx * 1000 + 500)) - 500),
          Math.max(0, Math.abs(pz - (gz * 1000 + 500)) - 500)
        );
        if (d > evictDist) releaseCell(key);
      }

      // 4km境界に近づいたとき／外側で近い順にロード（同時最大2本）
      if (loading.size >= 2) return;
      const todo = [];
      for (const [gx, gz] of cellList) {
        const key = `${gx}_${gz}`;
        if (cellGroups.has(key) || loading.has(key)) continue;
        const d = Math.hypot(
          Math.max(0, Math.abs(px - (gx * 1000 + 500)) - 500),
          Math.max(0, Math.abs(pz - (gz * 1000 + 500)) - 500)
        );
        if (d > maxDist) continue;
        const retry = failed.get(key) || 0;
        if (retry > now) scanGate.retryAt(retry);
        else todo.push({ key, gx, gz, d });
      }
      todo.sort((a, b) => a.d - b.d);
      for (const item of todo.slice(0, 2 - loading.size)) {
        const ac = new AbortController();
        loading.set(item.key, ac);
        fetch(`${baseUrl}c${item.key}.json?v=31`, { signal: ac.signal })
          .then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          })
          .then((rows) => {
            if (disposed || ac.signal.aborted) return;
            buildCell(item.key, item.gx, item.gz, rows);
          })
          .catch(() => {
            if (!ac.signal.aborted) failed.set(item.key, Date.now() + 10000);
          })
          .finally(() => {
            loading.delete(item.key);
            scanGate.invalidate();
          });
      }
    },
    hasCell: (gx, gz) => cellSet.has(`${gx}_${gz}`),
    refreshCellFor5m,
    getStats: () => ({
      ready,
      majorCount: majorRoads.length,
      cellCount: cellList.length,
      resident: [...cellGroups.keys()],
      loaded: loadedCount,
      evicted: evictedCount,
    }),
    dispose() {
      disposed = true;
      for (const ac of loading.values()) ac.abort();
      loading.clear();
      for (const key of [...cellGroups.keys()]) releaseCell(key);
      for (const ov of major5mOverlays.values()) {
        ov.removeFromParent();
        ov.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      }
      major5mOverlays.clear();
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      lineMat.dispose();
      railMat.dispose();
      group.removeFromParent();
    },
  };
}
