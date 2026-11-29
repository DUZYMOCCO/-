/**
 * ABYSS DIVE — 3D 空間ハッシュ＆生態系 AI 4 分類シミュレーション（DOM / Three.js 非依存）
 *
 * Web Worker（eco-worker.js）およびメインスレッド・フォールバックの両方から実行できる純粋ロジック。
 * HERMES_3D_SPEC.md §3（ダメージ原則・4 分類 AI・ステルス回避）に完全準拠する。
 *
 * 4 分類:
 *   1. school     : 無害・群生魚（180 匹・空間ハッシュ＋自艇接近で散開）
 *   2. territorial: 縄張り防衛型クラゲ（発光脈動威嚇・マントル楽園は穏やか・接触ダメージ無し）
 *   3. predator   : 巡回・索敵捕食者（騒音・出力依存索敵・静止/バリアでステルス回避）
 *   4. giant      : 巨大回遊マンタ（大軌道遊泳）
 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * 3D 均一グリッド空間ハッシュ（O(1) 近傍探索用）。
 */
export function createSpatialHash(cellSize = 14) {
  const invCell = 1 / Math.max(0.5, cellSize);
  const buckets = new Map();

  function keyOf(ix, iy, iz) {
    return `${ix},${iy},${iz}`;
  }

  function clear() {
    buckets.clear();
  }

  function insert(item, x, y, z) {
    const ix = Math.floor(x * invCell);
    const iy = Math.floor(y * invCell);
    const iz = Math.floor(z * invCell);
    const k = keyOf(ix, iy, iz);
    let arr = buckets.get(k);
    if (!arr) {
      arr = [];
      buckets.set(k, arr);
    }
    arr.push(item);
  }

  function queryRadius(x, y, z, radius, out = []) {
    out.length = 0;
    const r = Math.max(0, radius);
    const minX = Math.floor((x - r) * invCell);
    const maxX = Math.floor((x + r) * invCell);
    const minY = Math.floor((y - r) * invCell);
    const maxY = Math.floor((y + r) * invCell);
    const minZ = Math.floor((z - r) * invCell);
    const maxZ = Math.floor((z + r) * invCell);

    for (let ix = minX; ix <= maxX; ix++) {
      for (let iy = minY; iy <= maxY; iy++) {
        for (let iz = minZ; iz <= maxZ; iz++) {
          const arr = buckets.get(keyOf(ix, iy, iz));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            out.push(arr[i]);
          }
        }
      }
    }
    return out;
  }

  function bucketCount() {
    return buckets.size;
  }

  return { clear, insert, queryRadius, bucketCount };
}

/**
 * 生態系シミュレーション状態を生成する。
 * @param {object} spec { fish: Array, creatures: Array }
 */
export function createEcosystemSim(spec) {
  const fish = (spec.fish || []).map((f) => ({ ...f }));
  const creatures = (spec.creatures || []).map((c, idx) => ({
    idx,
    kind: c.kind,
    cx: c.cx || 0,
    cz: c.cz || 0,
    baseY: c.baseY || 0,
    orbitR: c.orbitR || 4,
    speed: c.speed || 0.3,
    ph: c.ph || 0,
    peaceful: !!c.peaceful,
    alive: c.alive !== false,
    x: c.x ?? (c.cx || 0),
    y: c.y ?? (c.baseY || 0),
    z: c.z ?? (c.cz || 0),
    rotY: 0,
    rotZ: 0,
    lookX: 0,
    lookY: 0,
    lookZ: 0,
    alertT: 0,
    pulse: 0,
    chasing: false,
  }));

  const hash = createSpatialHash(14);
  const queryBuf = [];

  function setCreatureAlive(idx, alive) {
    if (creatures[idx]) creatures[idx].alive = !!alive;
  }

  /**
   * 1 フレーム分の生態系 AI を更新し、レンダリング用のコンパクトな TypedArray とイベントを返す。
   * - fishBuf: 各魚 5 float [x, y, z, rotY, scale]
   * - creatureBuf: 各生物 10 float [x, y, z, rotY, rotZ, lookX, lookY, lookZ, stateFlag, alertPulse]
   */
  function step(input) {
    const dt = clamp(Number(input.dt) || 0.016, 0.001, 0.05);
    const elapsed = Number(input.elapsed) || 0;
    const px = input.playerPos ? input.playerPos.x : 0;
    const py = input.playerPos ? input.playerPos.y : 0;
    const pz = input.playerPos ? input.playerPos.z : 0;
    const noiseFactor = clamp(Number(input.playerNoise) || 0.5, 0.2, 2.0);

    const fishBuf = new Float32Array(fish.length * 5);
    const creatureBuf = new Float32Array(creatures.length * 10);
    const events = [];

    // 空間ハッシュに群生魚を登録しつつ軌道計算＆自艇散開判定
    hash.clear();
    for (let i = 0; i < fish.length; i++) {
      const fd = fish[i];
      const a = fd.ang + elapsed * fd.spd;
      let fx = fd.cx + Math.cos(a) * fd.r;
      let fz = fd.cz + Math.sin(a) * fd.r;
      const fy = fd.baseY + Math.sin(elapsed * 2.1 + fd.bobPh) * 0.65;
      const dxP = fx - px;
      const dyP = fy - py;
      const dzP = fz - pz;
      const dSq = dxP * dxP + dyP * dyP + dzP * dzP;
      if (dSq < 18 && dSq > 0.01) {
        const d = Math.sqrt(dSq);
        const push = (4.2 - d) * 0.55;
        const inv = 1 / d;
        fx += dxP * inv * push;
        fz += dzP * inv * push;
      }
      const rotY = -a + (fd.spd > 0 ? 0 : Math.PI);
      const o = i * 5;
      fishBuf[o] = fx;
      fishBuf[o + 1] = fy;
      fishBuf[o + 2] = fz;
      fishBuf[o + 3] = rotY;
      fishBuf[o + 4] = fd.scale;
      hash.insert(i, fx, fy, fz);
    }

    // プレイヤー周囲の近傍魚数を空間ハッシュで O(1) 参照（音響・環境密度指標として利用可能）
    const nearFishCount = hash.queryRadius(px, py, pz, 12, queryBuf).length;

    // ②〜④ 縄張りクラゲ・巡回捕食者・巨大回遊マンタ
    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      let stateFlag = 0; // 0=idle/patrol, 1=warn, 2=chase
      let alertPulse = 0;

      if (c.kind === 'giant') {
        const a = elapsed * c.speed;
        c.x = c.cx + Math.cos(a) * c.orbitR;
        c.y = c.baseY + Math.sin(elapsed * 0.8) * 1.5;
        c.z = c.cz + Math.sin(a) * c.orbitR;
        c.rotZ = -a;
      } else if (c.kind === 'territorial' && c.alive) {
        const a = c.ph + elapsed * c.speed;
        c.x = c.cx + Math.cos(a) * c.orbitR;
        c.y = c.baseY + Math.sin(elapsed * 1.5 + c.ph) * 0.9;
        c.z = c.cz + Math.sin(a) * c.orbitR;
        c.rotY = -a;
        const dist = Math.hypot(c.x - px, c.y - py, c.z - pz);
        if (!c.peaceful && dist < 11.0) {
          c.alertT = Math.min(2.5, c.alertT + dt);
          alertPulse = 0.5 + 0.5 * Math.sin(elapsed * 14.0);
          stateFlag = 1;
          if (dist < 6.8 && c.alertT > 1.7) {
            c.alertT = 0.2;
            events.push({ kind: 'territorial_pulse', idx: i, x: c.x, y: c.y, z: c.z });
          }
        } else {
          c.alertT = Math.max(0, c.alertT - dt * 1.5);
        }
      } else if (c.kind === 'predator' && c.alive) {
        const dist = Math.hypot(c.x - px, c.y - py, c.z - pz);
        const detectR = 13.5 * noiseFactor;
        if (dist < detectR) c.chasing = true;
        else if (dist > detectR * 1.65) c.chasing = false;

        if (c.chasing) {
          stateFlag = 2;
          alertPulse = 0.5 + 0.5 * Math.sin(elapsed * 16.0);
          if (dist > 4.2) {
            const inv = 1 / (dist || 1);
            c.x += ((px - c.x) * inv) * 5.4 * dt;
            c.y += ((py - c.y) * inv) * 5.4 * dt;
            c.z += ((pz - c.z) * inv) * 5.4 * dt;
          }
          c.lookX = px;
          c.lookY = py;
          c.lookZ = pz;
        } else {
          const a = c.ph + elapsed * c.speed;
          const nx = c.cx + Math.cos(a) * c.orbitR;
          const nz = c.cz + Math.sin(a) * c.orbitR;
          const ny = c.baseY + Math.sin(elapsed * 1.6 + c.ph) * 0.9;
          c.x = lerp(c.x, nx, Math.min(1, dt * 1.6));
          c.y = lerp(c.y, ny, Math.min(1, dt * 2.0));
          c.z = lerp(c.z, nz, Math.min(1, dt * 1.6));
          c.lookX = c.cx + Math.cos(a + 0.2) * c.orbitR;
          c.lookY = ny;
          c.lookZ = c.cz + Math.sin(a + 0.2) * c.orbitR;
        }
      }

      const o = i * 10;
      creatureBuf[o] = c.x;
      creatureBuf[o + 1] = c.y;
      creatureBuf[o + 2] = c.z;
      creatureBuf[o + 3] = c.rotY;
      creatureBuf[o + 4] = c.rotZ;
      creatureBuf[o + 5] = c.lookX;
      creatureBuf[o + 6] = c.lookY;
      creatureBuf[o + 7] = c.lookZ;
      creatureBuf[o + 8] = stateFlag;
      creatureBuf[o + 9] = alertPulse;
    }

    return {
      fishBuf,
      creatureBuf,
      events,
      nearFishCount,
      hashBuckets: hash.bucketCount(),
    };
  }

  return { step, setCreatureAlive, creatures };
}
