/**
 * 僕、アルバイトォォ！3D — 街の破壊アーキテクチャ（BOB 瓦礫物理・破片飛散・積み上げ高さ場）
 * v4.0.0: 2,225棟の建物・所沢美原総合病院・弥生町歩道橋をリアルタイム崩壊させ、
 * 回転した直方体（BOB: Bounding Oriented Box）の底面高さを厳密計算して地面・既存瓦礫の山へ積み上げる。
 * DestructionSim は DOM / Three.js 非依存で単体テスト可能。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Euler(XYZ) 回転行列の Y 行（r10, r11, r12）から、
 * 回転した直方体（半サイズ hx, hy, hz）の鉛直下方向の投影半高さを厳密計算。
 */
export function computeBobHalfY(rx, ry, rz, hx, hy, hz) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // Standard XYZ intrinsic (R = Rx * Ry * Rz) row 1:
  const r10 = sx * sy * cz + cx * sz;
  const r11 = -sx * sy * sz + cx * cz;
  const r12 = -sx * cy;
  return Math.abs(r10) * hx + Math.abs(r11) * hy + Math.abs(r12) * hz;
}

/**
 * Ray-AABB スラブ交差判定。交差すれば距離 t (>= 0)、外れれば Infinity。
 */
function intersectRayAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  let tmin = 0;
  let tmax = maxDist;
  const axes = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return Infinity;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

function pointToAABBDistXZ(x, z, b) {
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

/**
 * 純粋 JS 破壊＆BOB 瓦礫スタッキング物理シミュレーター
 */
export class DestructionSim {
  constructor({ getGroundY = () => 0, maxChunks = 900, maxDust = 140, cellSize = 2.5 } = {}) {
    this.getGroundY = getGroundY;
    this.maxChunks = maxChunks;
    this.maxDust = maxDust;
    this.cellSize = cellSize;

    this.buildings = [];
    this.chunks = [];
    this.dusts = [];
    this.fx = [];
    this.pileGrid = new Map();
    this._writePtr = 0;
    this._dustPtr = 0;
    this._seed = 13379001;
  }

  _rand() {
    this._seed = (Math.imul(1664525, this._seed) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  _cellKey(cx, cz) {
    return `${cx},${cz}`;
  }

  _toCell(v) {
    return Math.floor(v / this.cellSize);
  }

  getPileHeight(x, z) {
    if (this.pileGrid.size === 0) return 0;
    const ix = this._toCell(x);
    const iz = this._toCell(z);
    let sum = 0;
    let wSum = 0;
    // 3×3 スムージングで自然な瓦礫の山を形成
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const w = (dx === 0 && dz === 0) ? 4 : (dx === 0 || dz === 0 ? 2 : 1);
        const h = this.pileGrid.get(this._cellKey(ix + dx, iz + dz)) || 0;
        sum += h * w;
        wSum += w;
      }
    }
    return sum / wSum;
  }

  _addPileDeposit(chunk, sign = 1) {
    const ix = this._toCell(chunk.x);
    const iz = this._toCell(chunk.z);
    const cAdd = chunk.hy * 0.42 * sign;
    const nAdd = chunk.hy * 0.14 * sign;
    const apply = (cx, cz, delta) => {
      const k = this._cellKey(cx, cz);
      const next = clamp((this.pileGrid.get(k) || 0) + delta, 0, 12.0);
      if (next <= 0.001) this.pileGrid.delete(k);
      else this.pileGrid.set(k, next);
    };
    apply(ix, iz, cAdd);
    apply(ix + 1, iz, nAdd);
    apply(ix - 1, iz, nAdd);
    apply(ix, iz + 1, nAdd);
    apply(ix, iz - 1, nAdd);
    if (sign > 0) {
      chunk.depositX = ix;
      chunk.depositZ = iz;
      chunk.deposited = true;
    } else {
      chunk.deposited = false;
    }
  }

  registerBuilding(meta) {
    const maxHp = Math.max(1, meta.hp ?? 1);
    const rec = {
      id: meta.id,
      name: meta.name || '建物',
      cx: meta.cx,
      cz: meta.cz,
      minX: meta.minX,
      maxX: meta.maxX,
      minZ: meta.minZ,
      maxZ: meta.maxZ,
      gy: meta.gy ?? this.getGroundY(meta.cx, meta.cz),
      h: Math.max(2.0, meta.h ?? 6.0),
      color: meta.color || '#cbd5e1',
      roofColor: meta.roofColor || '#475569',
      hp: maxHp,
      maxHp,
      destroyed: false,
      onCollapse: meta.onCollapse || null,
    };
    this.buildings.push(rec);
    return rec;
  }

  pickTarget(ox, oy, oz, dx, dy, dz, maxDist = 650) {
    const dl = Math.hypot(dx, dy, dz) || 1;
    const ndx = dx / dl;
    const ndy = dy / dl;
    const ndz = dz / dl;

    let bestDist = maxDist;
    let bestBld = null;

    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.destroyed) continue;
      const t = intersectRayAABB(
        ox, oy, oz, ndx, ndy, ndz,
        b.minX, b.gy - 0.5, b.minZ,
        b.maxX, b.gy + b.h, b.maxZ,
        bestDist
      );
      if (t < bestDist) {
        bestDist = t;
        bestBld = b;
      }
    }

    if (bestBld) {
      return {
        building: bestBld,
        x: ox + ndx * bestDist,
        y: oy + ndy * bestDist,
        z: oz + ndz * bestDist,
        dist: bestDist,
      };
    }

    // 建物に当たらなければ地面平面へ着弾
    let groundDist = Math.min(maxDist, 60);
    if (ndy < -0.02) {
      const refY = this.getGroundY(ox, oz);
      const tPlane = (refY - oy) / ndy;
      if (tPlane > 1 && tPlane < maxDist) groundDist = tPlane;
    }
    const hx = ox + ndx * groundDist;
    const hz = oz + ndz * groundDist;
    return {
      building: null,
      x: hx,
      y: this.getGroundY(hx, hz),
      z: hz,
      dist: groundDist,
    };
  }

  _allocChunk(spec) {
    if (this.chunks.length < this.maxChunks) {
      this.chunks.push(spec);
      return spec;
    }
    const old = this.chunks[this._writePtr];
    if (old && old.deposited) this._addPileDeposit(old, -1);
    this.chunks[this._writePtr] = spec;
    this._writePtr = (this._writePtr + 1) % this.maxChunks;
    return spec;
  }

  _allocDust(spec) {
    if (this.dusts.length < this.maxDust) {
      this.dusts.push(spec);
      return spec;
    }
    this.dusts[this._dustPtr] = spec;
    this._dustPtr = (this._dustPtr + 1) % this.maxDust;
    return spec;
  }

  detonate(bx, by, bz, radius = 18, power = 20) {
    const collapsed = [];
    let hitCount = 0;
    let spawnedChunks = 0;

    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.destroyed) continue;
      const dist = pointToAABBDistXZ(bx, bz, b);
      if (dist > radius) continue;

      hitCount++;
      const dmg = power >= 22 ? 99 : (dist < radius * 0.55 ? 2 : 1);
      b.hp -= dmg;
      if (b.hp <= 0) {
        b.destroyed = true;
        collapsed.push(b);
        if (b.onCollapse) b.onCollapse(b);

        // 建物サイズに応じて 16..52 個の BOB 瓦礫を立体配置から吹き飛ばす！
        const bw = Math.max(2, b.maxX - b.minX);
        const bd = Math.max(2, b.maxZ - b.minZ);
        const area = bw * bd;
        const count = clamp(Math.round(14 + Math.sqrt(area) * 1.15 + b.h * 0.55), 16, 52);

        for (let k = 0; k < count; k++) {
          const sx = b.minX + this._rand() * bw;
          const sz = b.minZ + this._rand() * bd;
          const sy = b.gy + 0.8 + this._rand() * b.h;
          const ox = sx - bx;
          const oz = sz - bz;
          const od = Math.hypot(ox, oz) || 1;
          const speed = (6.5 + this._rand() * 11.5) * (0.6 + 0.4 * clamp(power / 24, 0.5, 1.6));
          const slab = this._rand() < 0.35;
          const hx = slab ? (0.85 + this._rand() * 1.15) : (0.45 + this._rand() * 0.72);
          const hy = slab ? (0.28 + this._rand() * 0.32) : (0.42 + this._rand() * 0.65);
          const hz = slab ? (0.75 + this._rand() * 1.05) : (0.45 + this._rand() * 0.72);
          const colorPick = sy > b.gy + b.h * 0.82
            ? b.roofColor
            : (this._rand() < 0.22 ? '#64748b' : (this._rand() < 0.16 ? '#334155' : b.color));

          this._allocChunk({
            x: sx,
            y: sy,
            z: sz,
            vx: (ox / od) * speed + (this._rand() - 0.5) * 4.5,
            vy: 4.5 + this._rand() * 12.5 + (sy - b.gy) * 0.22,
            vz: (oz / od) * speed + (this._rand() - 0.5) * 4.5,
            rx: this._rand() * Math.PI * 2,
            ry: this._rand() * Math.PI * 2,
            rz: this._rand() * Math.PI * 2,
            wx: (this._rand() - 0.5) * 9.5,
            wy: (this._rand() - 0.5) * 8.5,
            wz: (this._rand() - 0.5) * 9.5,
            hx,
            hy,
            hz,
            color: colorPick,
            asleep: false,
            deposited: false,
          });
          spawnedChunks++;
        }
      }
    }

    // 既存のスリープ瓦礫も二次爆風で再飛散（積み上がりからもう一度吹き飛ぶ！）
    const wakeR = radius * 1.15;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (!c.asleep) continue;
      const ox = c.x - bx;
      const oz = c.z - bz;
      const od = Math.hypot(ox, oz);
      if (od > wakeR) continue;
      if (c.deposited) this._addPileDeposit(c, -1);
      c.asleep = false;
      const falloff = 1 - od / wakeR;
      const spd = (5.0 + this._rand() * 9.5) * (0.35 + falloff * 0.9);
      const dSafe = od || 1;
      c.vx = (ox / dSafe) * spd + (this._rand() - 0.5) * 3.0;
      c.vy = 5.0 + this._rand() * 9.0 * (0.4 + falloff);
      c.vz = (oz / dSafe) * spd + (this._rand() - 0.5) * 3.0;
      c.wx = (this._rand() - 0.5) * 9.0;
      c.wy = (this._rand() - 0.5) * 8.0;
      c.wz = (this._rand() - 0.5) * 9.0;
    }

    // 砂煙クラウド（爆心＋崩壊建物の足元）
    const dustCount = collapsed.length > 0 ? clamp(8 + collapsed.length * 4, 10, 22) : 8;
    const baseY = this.getGroundY(bx, bz);
    for (let i = 0; i < dustCount; i++) {
      const ang = this._rand() * Math.PI * 2;
      const r = this._rand() * Math.min(radius * 0.72, 16);
      this._allocDust({
        x: bx + Math.cos(ang) * r,
        y: Math.max(baseY, by) + 1.0 + this._rand() * 3.2,
        z: bz + Math.sin(ang) * r,
        vx: Math.cos(ang) * (1.8 + this._rand() * 3.6),
        vy: 1.6 + this._rand() * 3.8,
        vz: Math.sin(ang) * (1.8 + this._rand() * 3.6),
        scale: 1.6 + this._rand() * 2.2,
        age: 0,
        life: 1.8 + this._rand() * 1.4,
      });
    }

    this.fx.push({ x: bx, y: baseY + 0.45, z: bz, radius: Math.max(12, radius), age: 0, life: 0.48 });

    return { collapsed, hitCount, spawnedChunks };
  }

  step(dt) {
    const d = clamp(dt || 0, 0, 0.06);
    if (d <= 0) return;

    const gravity = 19.6;
    const cs = this.cellSize;

    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (c.asleep) continue;

      c.vy -= gravity * d;
      c.x += c.vx * d;
      c.y += c.vy * d;
      c.z += c.vz * d;
      c.rx += c.wx * d;
      c.ry += c.wy * d;
      c.rz += c.wz * d;

      const botHalf = computeBobHalfY(c.rx, c.ry, c.rz, c.hx, c.hy, c.hz);
      const pileH = this.getPileHeight(c.x, c.z);
      const supportY = this.getGroundY(c.x, c.z) + pileH + botHalf;

      if (c.y <= supportY) {
        c.y = supportY;
        c.vy = -c.vy * 0.24;
        c.vx *= 0.58;
        c.vz *= 0.58;
        c.wx *= 0.58;
        c.wy *= 0.58;
        c.wz *= 0.58;

        // 勾配カスケード（高い山の上から転がり落ちて自然な瓦礫山を作る）
        const hPx = this.getPileHeight(c.x + cs, c.z);
        const hNx = this.getPileHeight(c.x - cs, c.z);
        const hPz = this.getPileHeight(c.x, c.z + cs);
        const hNz = this.getPileHeight(c.x, c.z - cs);
        const gx = hNx - hPx;
        const gz = hNz - hPz;
        if (Math.hypot(gx, gz) > 0.35) {
          c.vx += gx * 2.2 * d;
          c.vz += gz * 2.2 * d;
        }

        if (Math.abs(c.vy) < 0.85 && Math.hypot(c.vx, c.vz) < 1.15) {
          c.vy = 0;
          c.vx = 0;
          c.vz = 0;
          c.wx = 0;
          c.wy = 0;
          c.wz = 0;
          // 落ち着いた角度を水平寄りにスナップし、その角度で厳密に接地高さ(y)を再計算！
          c.rx = Math.round(c.rx / (Math.PI * 0.5)) * (Math.PI * 0.5) * 0.65 + (c.rx % 0.25);
          c.rz = Math.round(c.rz / (Math.PI * 0.5)) * (Math.PI * 0.5) * 0.65 + (c.rz % 0.25);
          const restBot = computeBobHalfY(c.rx, c.ry, c.rz, c.hx, c.hy, c.hz);
          c.y = this.getGroundY(c.x, c.z) + pileH + restBot - 0.08;
          c.asleep = true;
          this._addPileDeposit(c, 1);
        }
      }
    }

    for (let i = this.dusts.length - 1; i >= 0; i--) {
      const puff = this.dusts[i];
      puff.age += d;
      if (puff.age >= puff.life) {
        this.dusts.splice(i, 1);
        continue;
      }
      puff.x += puff.vx * d;
      puff.y += puff.vy * d;
      puff.z += puff.vz * d;
      puff.vx *= 0.94;
      puff.vz *= 0.94;
      puff.vy *= 0.96;
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      this.fx[i].age += d;
      if (this.fx[i].age >= this.fx[i].life) this.fx.splice(i, 1);
    }
  }

  reset() {
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].destroyed = false;
      this.buildings[i].hp = this.buildings[i].maxHp;
    }
    this.chunks.length = 0;
    this.dusts.length = 0;
    this.fx.length = 0;
    this.pileGrid.clear();
    this._writePtr = 0;
    this._dustPtr = 0;
  }

  getStats() {
    let destroyedBuildings = 0;
    for (let i = 0; i < this.buildings.length; i++) {
      if (this.buildings[i].destroyed) destroyedBuildings++;
    }
    let activeChunks = 0;
    let sleepingChunks = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      if (this.chunks[i].asleep) sleepingChunks++;
      else activeChunks++;
    }
    let maxPileHeight = 0;
    for (const h of this.pileGrid.values()) {
      if (h > maxPileHeight) maxPileHeight = h;
    }
    return {
      totalBuildings: this.buildings.length,
      destroyedBuildings,
      activeChunks,
      sleepingChunks,
      maxPileHeight,
    };
  }
}

/**
 * Three.js レンダリング層（わずか3〜4メッシュ：瓦礫InstancedMesh・砂煙InstancedMesh・衝撃波＆上空ビーム）
 */
export function createDestructionView(THREE, parent, pbr, sim) {
  const group = new THREE.Group();
  group.name = 'mihara_destruction_layer';
  parent.add(group);

  const msConc = pbr?.sets?.ms_concrete || null;
  const rubbleGeo = new THREE.BoxGeometry(1, 1, 1);
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: msConc?.roughnessMap || null,
    roughness: 0.88,
    metalness: 0.04,
  });
  const rubbleMesh = new THREE.InstancedMesh(rubbleGeo, rubbleMat, sim.maxChunks);
  rubbleMesh.name = 'destruct_rubble_bob';
  rubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rubbleMesh.frustumCulled = false;
  rubbleMesh.count = 0;
  group.add(rubbleMesh);

  const dustGeo = new THREE.IcosahedronGeometry(1, 1);
  const dustMat = new THREE.MeshStandardMaterial({
    color: '#c9bfb0',
    emissive: '#595044',
    emissiveIntensity: 0.35,
    roughness: 1.0,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, sim.maxDust);
  dustMesh.name = 'destruct_dust_puffs';
  dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dustMesh.frustumCulled = false;
  dustMesh.count = 0;
  group.add(dustMesh);

  const ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#fde047',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shockRing = new THREE.Mesh(ringGeo, ringMat);
  shockRing.name = 'destruct_shock_ring';
  shockRing.visible = false;
  group.add(shockRing);

  const beamGeo = new THREE.CylinderGeometry(1.1, 2.2, 1.0, 12);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fb923c',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const skyBeam = new THREE.Mesh(beamGeo, beamMat);
  skyBeam.name = 'destruct_sky_beam';
  skyBeam.visible = false;
  group.add(skyBeam);

  let beamLife = 0;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  return {
    triggerBeam(tx, ty, tz, fromY) {
      if (fromY == null || fromY <= ty + 4) return;
      const h = fromY - ty;
      skyBeam.position.set(tx, ty + h * 0.5, tz);
      skyBeam.scale.set(1, h, 1);
      skyBeam.visible = true;
      beamLife = 0.42;
      beamMat.opacity = 0.85;
    },
    sync(dt) {
      sim.step(dt);

      const chunks = sim.chunks;
      rubbleMesh.count = chunks.length;
      if (chunks.length > 0) {
        for (let i = 0; i < chunks.length; i++) {
          const c = chunks[i];
          dummy.position.set(c.x, c.y, c.z);
          dummy.rotation.set(c.rx, c.ry, c.rz);
          dummy.scale.set(c.hx * 2, c.hy * 2, c.hz * 2);
          dummy.updateMatrix();
          rubbleMesh.setMatrixAt(i, dummy.matrix);
          colorTmp.set(c.color);
          rubbleMesh.setColorAt(i, colorTmp);
        }
        rubbleMesh.instanceMatrix.needsUpdate = true;
        if (rubbleMesh.instanceColor) rubbleMesh.instanceColor.needsUpdate = true;
      }

      const dusts = sim.dusts;
      dustMesh.count = dusts.length;
      if (dusts.length > 0) {
        for (let i = 0; i < dusts.length; i++) {
          const p = dusts[i];
          const t = p.age / p.life;
          const s = p.scale * (0.65 + t * 1.95) * (t > 0.7 ? Math.max(0.05, (1 - t) / 0.3) : 1.0);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.age * 0.6, 0);
          dummy.scale.set(s, s * 0.78, s);
          dummy.updateMatrix();
          dustMesh.setMatrixAt(i, dummy.matrix);
        }
        dustMesh.instanceMatrix.needsUpdate = true;
      }

      if (sim.fx.length > 0) {
        const f = sim.fx[sim.fx.length - 1];
        const t = f.age / f.life;
        shockRing.visible = true;
        shockRing.position.set(f.x, f.y, f.z);
        shockRing.scale.setScalar(1 + t * f.radius * 1.1);
        ringMat.opacity = Math.max(0, (1 - t) * 0.85);
      } else {
        shockRing.visible = false;
      }

      if (beamLife > 0) {
        beamLife = Math.max(0, beamLife - (dt || 0));
        const t = beamLife / 0.42;
        beamMat.opacity = t * 0.85;
        skyBeam.scale.x = 0.35 + t * 1.25;
        skyBeam.scale.z = 0.35 + t * 1.25;
        if (beamLife <= 0) skyBeam.visible = false;
      }
    },
    dispose() {
      rubbleGeo.dispose();
      rubbleMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
    },
  };
}
