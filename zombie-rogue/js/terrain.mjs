// 連続ハイトフィールド地形エンジン（純データ・Three.js 非依存）。
// 任意の座標 (x, z) から標高・法線・勾配・崖衝突・弾道レイキャスト・3D視線遮蔽を O(1) で算出する。
//
// 構成レイヤー:
//   1. バイオーム別の連続起伏（境界街の穏やかなうねり／赤土荒野の段丘／原生林の尾根と谷／湿地／工業地帯）
//   2. 歩いて登れる滑らかな丘（東丘・西丘・外周の丘・追加の小丘）
//   3. 劇的な崖メサ（急斜面は進入不可、崩れた土スロープからのみ登頂可能）
//   4. 深いクレーター・陥没（縁が盛り上がり、1方向のみ崩れた進入ノッチ付き）
//   5. 幹線道路の造成勾配（核は水平 y=0、外周は緩やかにうねる）＋ 両脇の側溝(-0.62m)＆法面・土手
//   6. 池・湖・川の凹地（水面 WATER_Y=0.033 より下へ自然に掘り込む）
//   7. 建物・廃墟・住宅・ランドマークの造成パッド（床浮き・壁めり込み防止）＋ 外周の山縁

export const WATER_Y = 0.033;
export const MAX_WALK_SLOPE = 0.88; // 約 41.3 度。これを超える崖は歩行・ナビ不可

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// 決定論的 2D バリューノイズ（アロケーション 0）
function hash2(ix, iz) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2(x, z) {
  return 0.58 * noise2(x, z)
    + 0.28 * noise2(x * 2.07 + 17.3, z * 2.07 - 11.7)
    + 0.14 * noise2(x * 4.19 - 29.1, z * 4.19 + 23.4);
}

function ridge2(x, z) {
  const n1 = 1 - Math.abs(noise2(x, z) * 2 - 1);
  const n2 = 1 - Math.abs(noise2(x * 2.13 + 9.1, z * 2.13 - 5.4) * 2 - 1);
  return 0.65 * n1 * n1 + 0.35 * n2 * n2;
}

// 4 バイオーム＋中央核の滑らかな重み（返り値配列を使い回さず呼び出し側へ渡すため純計算）
function biomeWeights(x, z) {
  const r = Math.hypot(x, z);
  const outer = smoothstep(92, 152, r);
  const invR = 1 / Math.max(1, r);
  const nx = x * invR, nz = z * invR;
  const wf = nx > 0 ? Math.pow(nx, 2.2) : 0; // 東: 原生林
  const ww = nz > 0 ? Math.pow(nz, 2.2) : 0; // 南: 大湖・湿地
  const wh = nx < 0 ? Math.pow(-nx, 2.2) : 0; // 西: 工業・旧国道
  const ws = nz < 0 ? Math.pow(-nz, 2.2) : 0; // 北: 赤土の荒野
  const inv = outer / (wf + ww + wh + ws + 1e-6);
  return {
    town: 1 - outer,
    wasteland: ws * inv,
    forest: wf * inv,
    wetlands: ww * inv,
    highway: wh * inv,
  };
}

function highwaySegments(highways) {
  const segs = [];
  for (const route of highways || []) {
    const pts = route.points || [];
    const n = route.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-6) continue;
      segs.push({
        ax: a[0], az: a[1], dx, dz, lenSq,
        minX: Math.min(a[0], b[0]) - 18, maxX: Math.max(a[0], b[0]) + 18,
        minZ: Math.min(a[1], b[1]) - 18, maxZ: Math.max(a[1], b[1]) + 18,
      });
    }
  }
  return segs;
}

function highwayJunctions(highways) {
  if (!Array.isArray(highways) || highways.length < 3) return [];
  const [ring, ew, ns] = highways;
  if (!ring?.points || !ew?.points || !ns?.points) return [];
  const r = ring.points[1][0];
  const x = ns.points[ns.points.length - 1][0];
  const a = ew.points[1], b = ew.points[2];
  return [
    ...ring.points,
    [-r, ew.points[0][1]], [r, ew.points[ew.points.length - 1][1]],
    [ns.points[0][0], -r], [x, r],
    [x, a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1)],
  ];
}

function buildFeatures(half) {
  const k = half / 600; // 600m（1200m四方）を基準に自動スケール
  // 劇的な崖メサ（環状線・丘・ランドマーク・クレーターと十分離隔。rampAng 方向のみ崩落スロープで登頂可）
  const ms = Math.min(1.15, Math.max(0.65, k));
  const mesas = [
    { x: -195 * k, z: -265 * k, rx: 32 * ms, rz: 24 * ms, h: 6.4, rampAng:  0.75, rampW: 0.62 },
    { x: -345 * k, z: -180 * k, rx: 34 * ms, rz: 26 * ms, h: 7.6, rampAng: -0.40, rampW: 0.58 },
    { x: -135 * k, z: -350 * k, rx: 30 * ms, rz: 22 * ms, h: 5.8, rampAng:  1.40, rampW: 0.62 },
    { x: -345 * k, z:  245 * k, rx: 32 * ms, rz: 24 * ms, h: 4.8, rampAng: -0.90, rampW: 0.62 },
  ];
  // 爆撃・陥没クレーター（建物・廃墟倉庫・丘・メサから完全離隔）
  const cs = Math.max(0.65, k);
  const craters = [
    { x: -48,      z:  -78,     r: 9.5,       depth: 1.65, rim: 0.55, notchAng:  0.30 },
    { x: -230 * k, z: -160 * k, r: 19.0 * cs, depth: 3.40, rim: 1.15, notchAng:  0.85 },
    { x: -255 * k, z: -375 * k, r: 22.0 * cs, depth: 3.80, rim: 1.25, notchAng: -0.65 },
    { x: -145 * k, z: -185 * k, r: 14.5 * cs, depth: 2.60, rim: 0.85, notchAng:  1.20 },
    { x: -295 * k, z:  155 * k, r: 18.0 * cs, depth: 2.80, rim: 0.90, notchAng: -0.30 },
    { x: -185 * k, z:  325 * k, r: 16.0 * cs, depth: 2.40, rim: 0.80, notchAng: -1.40 },
  ];
  // 中央核の周囲に自然に溶け込む追加の小丘（街の遠景シルエットに高低差を出す）
  const extraHills = [
    { x: 86, z: -82, rBase: 22, rTop: 6.5, height: 2.6 },
    { x: -84, z: 78, rBase: 21, rTop: 6.0, height: 2.3 },
    { x: 24, z: -92, rBase: 20, rTop: 5.5, height: 1.9 },
  ];
  // 郊外の排水路・小溝（街の南東から池へ流れ込む浅い窪み）
  const gullies = [
    { ax: 16, az: 38, bx: 32, bz: 52, width: 3.2, depth: 0.78 },
    { ax: -26, az: -12, bx: -48, bz: -4, width: 3.4, depth: 0.72 },
  ];
  return { mesas, craters, extraHills, gullies };
}

function mesaHeight(x, z, m) {
  const dx = (x - m.x) / m.rx;
  const dz = (z - m.z) / m.rz;
  const d = Math.hypot(dx, dz);
  if (d >= 1.58) return 0;
  const ang = Math.atan2(dz, dx);
  const da = Math.abs(Math.atan2(Math.sin(ang - m.rampAng), Math.cos(ang - m.rampAng)));
  const isRamp = 1 - smoothstep(m.rampW * 0.45, m.rampW, da);
  const cliffProf = 1 - smoothstep(0.84, 1.02, d);
  const rampProf = 1 - smoothstep(0.55, 1.56, d);
  return m.h * lerp(cliffProf, rampProf, isRamp);
}

function craterDelta(x, z, c) {
  const d = Math.hypot(x - c.x, z - c.z);
  const r = c.r;
  if (d >= r * 1.65) return 0;
  const u = d / r;
  const ang = Math.atan2(z - c.z, x - c.x);
  const da = Math.abs(Math.atan2(Math.sin(ang - c.notchAng), Math.cos(ang - c.notchAng)));
  const notch = 1 - smoothstep(0.28, 0.62, da);
  const rimH = c.rim * (1 - notch * 0.85);
  if (u < 0.72) {
    const inner = notch > 0.5 ? 0.24 : 0.48;
    return -c.depth * (1 - smoothstep(inner, 0.72, u));
  }
  if (u < 1.0) return rimH * smoothstep(0.72, 1.0, u);
  return rimH * (1 - smoothstep(1.0, 1.65, u));
}

function distToSeg(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / l2);
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

/**
 * 境界街（frontier）の連続ハイトフィールドを生成する。
 */
export function createFrontierTerrain({
  half = 600,
  highways = [],
  hills = [],
  pond = null,
  lakes = [],
  river = null,
  pads = [],
} = {}) {
  const hwySegs = highwaySegments(highways);
  const junctions = highwayJunctions(highways);
  const { mesas, craters, extraHills, gullies } = buildFeatures(half);
  const allHills = [...hills, ...extraHills];
  const basins = pond ? [pond, ...lakes] : [...lakes];

  // 河川区間の高速空間チェック用キャッシュ
  const riverSegs = [];
  if (river?.sections?.length > 1) {
    const secs = river.sections;
    for (let i = 1; i < secs.length; i++) {
      const a = secs[i - 1], b = secs[i];
      const wa = Math.max(Math.hypot(a.left[0] - a.x, a.left[1] - a.z), Math.hypot(a.right[0] - a.x, a.right[1] - a.z));
      const wb = Math.max(Math.hypot(b.left[0] - b.x, b.left[1] - b.z), Math.hypot(b.right[0] - b.x, b.right[1] - b.z));
      const wMax = Math.max(wa, wb) + 6;
      riverSegs.push({
        ax: a.x, az: a.z, dx: b.x - a.x, dz: b.z - a.z,
        lenSq: (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1,
        wa, wb,
        minX: Math.min(a.x, b.x) - wMax, maxX: Math.max(a.x, b.x) + wMax,
        minZ: Math.min(a.z, b.z) - wMax, maxZ: Math.max(a.z, b.z) + wMax,
      });
    }
  }

  // 造成パッド（矩形 or 円形。建物・廃墟・住宅・高架の敷地を水平に保つ）
  const normPads = pads.map((p) => {
    const fade = p.fade ?? 4.5;
    if (p.shape === 'rect') {
      const hw = (p.w ?? 6) * 0.5, hd = (p.d ?? 6) * 0.5;
      return {
        shape: 'rect', x: p.x, z: p.z, hw, hd, fade, y: p.y ?? 0,
        minX: p.x - hw - fade, maxX: p.x + hw + fade,
        minZ: p.z - hd - fade, maxZ: p.z + hd + fade,
      };
    }
    const r = p.r ?? 5;
    return {
      shape: 'circle', x: p.x, z: p.z, r, fade, y: p.y ?? 0,
      minX: p.x - r - fade, maxX: p.x + r + fade,
      minZ: p.z - r - fade, maxZ: p.z + r + fade,
    };
  });

  function roadDistance(x, z) {
    let best = 1e9;
    for (let i = 0; i < hwySegs.length; i++) {
      const s = hwySegs[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const t = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq);
      const d = Math.hypot(x - s.ax - t * s.dx, z - s.az - t * s.dz);
      if (d < best) best = d;
    }
    return best;
  }

  /** 幹線道路の路面標高。核（r<=105m）は 0、外周は緩やかにうねる。湿地帯は堤防(+1.15m)。 */
  function roadGradeAt(x, z) {
    const r = Math.hypot(x, z);
    const k = smoothstep(105, 185, r);
    if (k <= 0) return 0;
    const n = (fbm2(x * 0.0045 + 3.1, z * 0.0045 - 2.7) - 0.45) * 3.8;
    const bw = biomeWeights(x, z);
    return k * (n * (1 - 0.65 * bw.wetlands) + 1.15 * bw.wetlands);
  }

  /** メインの連続高さ関数（m）。 */
  function heightAt(x, z) {
    const bw = biomeWeights(x, z);

    // 1. バイオーム別ベース起伏
    const hTown = (fbm2(x * 0.022 + 5.1, z * 0.022 + 1.9) - 0.42) * 1.65;
    const rawW = fbm2(x * 0.011 + 11.4, z * 0.011 - 7.2);
    const stepW = Math.floor(rawW * 4) * 0.25 + smoothstep(0.25, 0.75, (rawW * 4) % 1) * 0.25;
    const hWaste = (stepW - 0.35) * 5.2 + ridge2(x * 0.018, z * 0.018) * 1.4;
    const hForest = (ridge2(x * 0.013 - 4.2, z * 0.013 + 8.6) - 0.30) * 6.4 + (fbm2(x * 0.028, z * 0.028) - 0.5) * 1.6;
    const hWet = (fbm2(x * 0.016 + 2.3, z * 0.016 + 14.1) - 0.52) * 2.2;
    const hHwy = (fbm2(x * 0.014 - 8.5, z * 0.014 - 3.3) - 0.42) * 4.2;
    let h = bw.town * hTown + bw.wasteland * hWaste + bw.forest * hForest + bw.wetlands * hWet + bw.highway * hHwy;

    // 2. 滑らかな丘（頂上フラット保証）
    for (let i = 0; i < allHills.length; i++) {
      const hl = allHills[i];
      const dx = x - hl.x, dz = z - hl.z;
      if (Math.abs(dx) >= hl.rBase || Math.abs(dz) >= hl.rBase) continue;
      const d = Math.hypot(dx, dz);
      if (d < hl.rBase) {
        const u = clamp((d - hl.rTop) / Math.max(1, hl.rBase - hl.rTop));
        const prof = 0.5 + 0.5 * Math.cos(Math.PI * u);
        h = lerp(h, hl.height, prof);
      }
    }

    // 3. 急斜面メサ（崖＋崩落スロープ）
    for (let i = 0; i < mesas.length; i++) {
      const m = mesas[i];
      if (Math.abs(x - m.x) > m.rx * 1.6 || Math.abs(z - m.z) > m.rz * 1.6) continue;
      const mh = mesaHeight(x, z, m);
      if (mh > 0.001) h = Math.max(h, mh);
    }

    // 4. 爆撃・陥没クレーター
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      if (Math.abs(x - c.x) > c.r * 1.7 || Math.abs(z - c.z) > c.r * 1.7) continue;
      h += craterDelta(x, z, c);
    }

    // 5. 郊外の小排水路・溝
    for (let i = 0; i < gullies.length; i++) {
      const g = gullies[i];
      const d = distToSeg(x, z, g.ax, g.az, g.bx, g.bz);
      if (d < g.width * 2) {
        const w = 1 - smoothstep(g.width * 0.35, g.width * 1.8, d);
        h = lerp(h, -g.depth, w * 0.85);
      }
    }

    // 6. 幹線道路の整地 ＋ 両脇の側溝(-0.62m)＆法面・土手(+0.62m)
    const hd = roadDistance(x, z);
    if (hd < 16.0) {
      const rg = roadGradeAt(x, z);
      const roadW = 1 - smoothstep(5.2, 6.6, hd);
      h = lerp(h, rg, roadW);
      let nearJ = Math.hypot(x, z - 6) < 7.5;
      if (!nearJ) {
        for (let i = 0; i < junctions.length; i++) {
          if (Math.hypot(x - junctions[i][0], z - junctions[i][1]) < 13.5) { nearJ = true; break; }
        }
      }
      if (!nearJ) {
        const ditchW = smoothstep(5.5, 7.0, hd) * (1 - smoothstep(8.2, 10.2, hd));
        h = lerp(h, rg - 0.62, ditchW * 0.92);
        const bermW = smoothstep(9.6, 11.4, hd) * (1 - smoothstep(12.8, 15.8, hd));
        h += 0.62 * bermW;
      }
    }

    // 7. 池・大湖・川の凹地（水面 WATER_Y=0.033 の下へ掘り込む）
    for (let i = 0; i < basins.length; i++) {
      const b = basins[i];
      const ex = (x - b.x) / (b.rx * 1.42), ez = (z - b.z) / (b.rz * 1.42);
      if (Math.abs(ex) >= 1 || Math.abs(ez) >= 1) continue;
      const u = Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz);
      if (u < 1.38) {
        const bed = u < 0.72 ? -1.25 : lerp(-1.25, 0.12, smoothstep(0.72, 1.12, u));
        const mask = 1 - smoothstep(0.95, 1.38, u);
        h = lerp(h, bed, mask);
      }
    }
    for (let i = 0; i < riverSegs.length; i++) {
      const s = riverSegs[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const t = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq);
      const d = Math.hypot(x - s.ax - t * s.dx, z - s.az - t * s.dz);
      const w = lerp(s.wa, s.wb, t);
      // 遠景の粗い地形メッシュでも細い川筋を草地が横切らないよう、最小掘り込み幅 3.6m を確保
      const wEff = Math.max(w, 3.6);
      if (d < wEff * 1.65) {
        const u = d / wEff;
        const bed = u < 0.78 ? -1.10 : lerp(-1.10, 0.12, smoothstep(0.78, 1.22, u));
        const mask = 1 - smoothstep(0.96, 1.65, u);
        h = lerp(h, bed, mask);
      }
    }

    // 8. 建物・廃墟・住宅・ランドマークの造成パッド（浮き・埋まりゼロ保証）
    for (let i = 0; i < normPads.length; i++) {
      const p = normPads[i];
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      let distOut;
      if (p.shape === 'rect') {
        const ox = Math.max(0, Math.abs(x - p.x) - p.hw);
        const oz = Math.max(0, Math.abs(z - p.z) - p.hd);
        distOut = Math.hypot(ox, oz);
      } else {
        distOut = Math.max(0, Math.hypot(x - p.x, z - p.z) - p.r);
      }
      if (distOut < p.fade) {
        const w = 1 - smoothstep(0, p.fade, distOut);
        h = lerp(h, p.y, w);
      }
    }

    // 9. 外周の山縁（世界の端を自然な丘陵で囲む）
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > half - 26) {
      const rimT = smoothstep(half - 26, half + 54, edge);
      h += rimT * (10.5 + 6.5 * ridge2(x * 0.02, z * 0.02));
    }
    return h;
  }

  /** 解析的（中心差分）法線と勾配 magnitude。 */
  function normalAt(x, z, eps = 0.45) {
    const gx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (eps * 2);
    const gz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (eps * 2);
    const slope = Math.hypot(gx, gz);
    const inv = 1 / Math.hypot(gx, 1, gz);
    return { x: -gx * inv, y: inv, z: -gz * inv, gx, gz, slope };
  }

  function isCliff(x, z) {
    return normalAt(x, z, 0.5).slope > MAX_WALK_SLOPE;
  }

  let forestIndex = null;
  function setForestColliders(index) {
    forestIndex = index || null;
  }

  /** 急斜面（崖・クレーター絶壁）の下り方向押し戻し ＋ 原生林の幹コリジョン。橋・高架・屋上の上では無効。 */
  function collide(x, z, r = 0.35, y = 0) {
    const h0 = heightAt(x, z);
    if (y > h0 + 0.38) return { x, z }; // 橋・高架・2階床など空中構造物の上
    let cx = x, cz = z;
    for (let pass = 0; pass < 2; pass++) {
      const n = normalAt(cx, cz, 0.4);
      if (n.slope <= MAX_WALK_SLOPE) break;
      const push = Math.min(0.32, (n.slope - MAX_WALK_SLOPE) * 0.28 + 0.04);
      cx -= (n.gx / n.slope) * push;
      cz -= (n.gz / n.slope) * push;
    }
    if (forestIndex) {
      const res = forestIndex.collide(cx, cz, r, y);
      cx = res.x;
      cz = res.z;
    }
    return { x: cx, z: cz };
  }

  /** 弾道・カメラ用の地形＋原生林幹レイキャスト。当たらなければ -1。 */
  function rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    if (!(maxT > 0)) return -1;
    let best = -1;
    if (forestIndex) {
      best = forestIndex.rayHit(ox, oy, oz, dx, dy, dz, maxT);
    }
    const limitT = best >= 0 ? best : maxT;
    const step = limitT > 40 ? 1.5 : 0.65;
    let prevT = 0;
    let prevDiff = oy - heightAt(ox, oz);
    if (prevDiff <= 0) return 0;
    for (let t = step; t <= limitT + step * 0.5; t += step) {
      const ct = t > limitT ? limitT : t;
      const diff = (oy + dy * ct) - heightAt(ox + dx * ct, oz + dz * ct);
      if (diff <= 0) {
        let lo = prevT, hi = ct;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) * 0.5;
          if ((oy + dy * mid) - heightAt(ox + dx * mid, oz + dz * mid) <= 0) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      prevT = ct;
      prevDiff = diff;
      if (ct >= limitT) break;
    }
    return best;
  }

  /** 3D 地形＋原生林幹による視線遮蔽判定（側溝・丘・巨木の裏でステルス成立）。 */
  function lineClear(x0, y0, z0, x1, y1, z1) {
    if (forestIndex && !forestIndex.lineClear(x0, y0, z0, x1, y1, z1)) return false;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) return true;
    const steps = Math.max(3, Math.ceil(dist / 1.4));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x0 + dx * t, py = y0 + dy * t, pz = z0 + dz * t;
      if (heightAt(px, pz) > py) return false;
    }
    return true;
  }

  /** クレーター内かどうかの重み（描画シェーディング用）。 */
  function craterMask(x, z) {
    let m = 0;
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.r * 1.1) m = Math.max(m, 1 - smoothstep(c.r * 0.55, c.r * 1.1, d));
    }
    return m;
  }

  return {
    half,
    waterY: WATER_Y,
    maxWalkSlope: MAX_WALK_SLOPE,
    mesas,
    craters,
    hills: allHills,
    pads: normPads,
    heightAt,
    roadGradeAt,
    roadDistance,
    normalAt,
    isCliff,
    collide,
    rayHit,
    lineClear,
    craterMask,
    biomeWeights,
    setForestColliders,
    getForestColliders: () => forestIndex,
  };
}
