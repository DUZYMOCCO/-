/**
 * 僕、アルバイトォォ！3D — 街の破壊アーキテクチャ（BOB 瓦礫物理・割れ傾倒・連鎖崩壊・着弾プレビュー）
 * v4.3.0: 建物崩壊を「割れ・傾倒する大型壁/屋根セクション → 隣棟衝突での時間差連鎖崩壊 →
 * 着地砕け散り（部位別スラブ・鉄骨・コンクリート塊・窓ガラス片）→ 焦げ跡＆瓦礫山」へ刷新。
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
  if (b.bounds) {
    let distance=Infinity;
    for(const c of b.bounds)distance=Math.min(distance,pointToAABBDistXZ(x,z,c));
    return distance;
  }
  const dx = Math.max(b.minX - x, 0, x - b.maxX);
  const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

/**
 * 純粋 JS 破壊＆BOB 瓦礫スタッキング物理シミュレーター
 */
export class DestructionSim {
  constructor({
    getGroundY = () => 0,
    maxChunks = 900,
    maxDust = 140,
    maxFalling = 90,
    maxGlass = 260,
    maxScorch = 160,
    cellSize = 2.5,
  } = {}) {
    this.getGroundY = getGroundY;
    this.maxChunks = maxChunks;
    this.maxDust = maxDust;
    this.maxFalling = maxFalling;
    this.maxGlass = maxGlass;
    this.maxScorch = maxScorch;
    this.cellSize = cellSize;

    this.buildings = [];
    this.chunks = [];
    this.dusts = [];
    this.fallingParts = [];
    this.glassShards = [];
    this.scorchMarks = [];
    this.pendingChainCollapsed = [];
    this.fx = [];
    this.pileGrid = new Map();
    this.panelRevision=0;
    this.panelSoundDelay=0;
    this.panelContact=null;
    this._writePtr = 0;
    this._dustPtr = 0;
    this._glassPtr = 0;
    this._scorchPtr = 0;
    this._seed = 13379001;
  }

  _rand() {
    this._seed = (Math.imul(1664525, this._seed) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  _cellKey(cx, cz) {
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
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
    if(chunk.panel)this.panelRevision++;
    const thickness=chunk.panel?.thickness??chunk.hy;
    const cAdd = thickness * 0.42 * sign;
    const nAdd = thickness * 0.14 * sign;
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
      bounds: meta.bounds?.length>1 ? meta.bounds : null,
      staged: !!meta.staged,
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
      let t = intersectRayAABB(
        ox, oy, oz, ndx, ndy, ndz,
        b.minX, b.gy - 0.5, b.minZ,
        b.maxX, b.gy + b.h, b.maxZ,
        bestDist
      );
      if (b.bounds && t<bestDist) {
        t=Infinity;
        for (const c of b.bounds) t=Math.min(t,intersectRayAABB(
          ox,oy,oz,ndx,ndy,ndz,c.minX,b.gy-.5,c.minZ,c.maxX,b.gy+b.h,c.maxZ,bestDist));
      }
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

  _allocGlass(spec) {
    if (this.glassShards.length < this.maxGlass) {
      this.glassShards.push(spec);
      return spec;
    }
    this.glassShards[this._glassPtr] = spec;
    this._glassPtr = (this._glassPtr + 1) % this.maxGlass;
    return spec;
  }

  _allocScorch(spec) {
    if (this.scorchMarks.length < this.maxScorch) {
      this.scorchMarks.push(spec);
      return spec;
    }
    this.scorchMarks[this._scorchPtr] = spec;
    this._scorchPtr = (this._scorchPtr + 1) % this.maxScorch;
    return spec;
  }

  // A direct hit in the demonstration lot plays only the modular set piece.
  _demoHit(x,z) {
    return this.buildings.find(b=>b.staged && !b.destroyed && pointToAABBDistXZ(x,z,b)<.001);
  }

  scatterFacade(x,y,z) {
    for(let i=0;i<54;i++) {
      const r=()=>this._rand()-.5;
      this._allocGlass({x:x+r()*9,y:y+1.2+this._rand()*2,z,
        vx:r()*6,vy:1+this._rand()*4,vz:this._rand()*5,
        rx:r(),ry:r(),rz:r(),wx:r()*29,wy:r()*25,wz:r()*30,
        sx:.08+this._rand()*.28,sy:.028,sz:.12+this._rand()*.3,color:'#cff5ff',
        age:0,life:1.15+this._rand()*1.16});
    }
  }

  landPanel(x,y,z,contact=false,dustStyle='standard') {
    for (let i=0;i<10;i++) {
      const a=i*2.4;
      const lift=this._rand(), size=this._rand(), duration=this._rand();
      // Keep the RNG sequence (and resulting fragments) identical between visual variants.
      if(dustStyle==='low'&&i%2===0){
        this._allocDust({x:x+Math.cos(a)*.7,y:y+.25,z:z+Math.sin(a)*.9,
          vx:Math.cos(a)*2.65,vy:.18+lift*.27,vz:Math.sin(a)*2.7,
          scale:.8+size*.58,color:'#b9a890',age:0,life:1.03+duration*.54,groundHug:true});
      } else if(dustStyle==='standard'){
        this._allocDust({x:x+Math.cos(a),y:y+.55,z:z+Math.sin(a)*2,
          vx:Math.cos(a)*2.3,vy:.65+lift,vz:Math.sin(a)*3.1,
          scale:(contact?.45:1)*(.74+size*.9),color:'#b5a794',age:0,life:1.25+duration*.96});
      }
      this._allocChunk({x,y:y+.81,z,vx:Math.cos(a)*3.45,vy:1+this._rand()*4,vz:Math.sin(a)*3.62,
        rx:a,ry:0,rz:-a,wx:4,wy:3,wz:2,hx:.16+this._rand()*.3,hy:.12,hz:.24,
        color:i%3?'#b4a69a':'#a25438',asleep:false,deposited:false});
    }
  }

  countInRadius(bx, bz, radius = 14) {
    if(this._demoHit(bx,bz))return 1;
    let count = 0;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.destroyed) continue;
      if(bx<b.minX-radius || bx>b.maxX+radius || bz<b.minZ-radius || bz>b.maxZ+radius)continue;
      if (pointToAABBDistXZ(bx, bz, b) <= radius) count++;
    }
    return count;
  }

  drainChainCollapsed() {
    if (this.pendingChainCollapsed.length === 0) return [];
    const out = this.pendingChainCollapsed;
    this.pendingChainCollapsed = [];
    return out;
  }

  _collapseBuilding(b, bx, bz, power, chainDepth = 0) {
    b.destroyed = true;
    if (b.onCollapse) b.onCollapse(b);
    if (b.staged) return 0;

    const bw = Math.max(2, b.maxX - b.minX);
    const bd = Math.max(2, b.maxZ - b.minZ);
    const area = bw * bd;
    const dustPalette = ['#8f8578', '#787066', '#a39889'];

    // 1. 跡地に焦げ・亀裂クレーターデカールを配置（ただの更地感を解消！）
    this._allocScorch({
      x: b.cx,
      y: b.gy + 0.055,
      z: b.cz,
      w: Math.min(54, bw * 1.18 + 2.0),
      d: Math.min(54, bd * 1.18 + 2.0),
      rotY: this._rand() * Math.PI * 2,
    });

    // 2. 割れ・傾倒する大型建物セクション（2〜4塊：上階壁・屋根板・側壁スラブ）
    const dirX0 = b.cx - bx;
    const dirZ0 = b.cz - bz;
    const dirD0 = Math.hypot(dirX0, dirZ0) || 1;
    const pushX = dirX0 / dirD0;
    const pushZ = dirZ0 / dirD0;
    const fallCount = b.h >= 12 ? 4 : (bw * bd >= 140 ? 3 : 2);
    for (let s = 0; s < fallCount && this.fallingParts.length < this.maxFalling; s++) {
      const isRoof = s === 0;
      const sideSign = s % 2 === 0 ? -1 : 1;
      const spreadX = (s === 0 ? 0 : sideSign * bw * 0.22);
      const spreadZ = (s === 0 ? 0 : -sideSign * bd * 0.18);
      const hx = isRoof ? clamp(bw * 0.44, 1.8, 7.5) : clamp(bw * 0.30, 1.3, 5.2);
      const hy = isRoof ? clamp(0.45 + b.h * 0.04, 0.45, 1.3) : clamp(b.h * (0.24 + this._rand() * 0.12), 1.4, 6.2);
      const hz = isRoof ? clamp(bd * 0.44, 1.8, 7.5) : clamp(bd * 0.28, 1.3, 4.8);
      const sy = isRoof
        ? b.gy + b.h * 0.88
        : b.gy + b.h * (0.38 + this._rand() * 0.26);
      const sideAng = this._rand() * Math.PI * 2;
      const lateral = 3.2 + this._rand() * 5.0 + (chainDepth === 0 ? 2.0 : 0.4);
      const fx = pushX * lateral + Math.cos(sideAng) * 2.2;
      const fz = pushZ * lateral + Math.sin(sideAng) * 2.2;
      this.fallingParts.push({
        sourceId: b.id,
        chainDepth,
        x: b.cx + spreadX,
        y: sy,
        z: b.cz + spreadZ,
        vx: fx,
        vy: (isRoof ? 3.8 : 1.6) + this._rand() * 2.8,
        vz: fz,
        rx: (this._rand() - 0.5) * 0.25,
        ry: this._rand() * 0.4,
        rz: (this._rand() - 0.5) * 0.25,
        // 爆心から離れる方向へ倒れ込むトルク！
        wx: fz * 0.28 + (this._rand() - 0.5) * 0.6,
        wy: (this._rand() - 0.5) * 0.5,
        wz: -fx * 0.28 + (this._rand() - 0.5) * 0.6,
        hx,
        hy,
        hz,
        color: isRoof ? b.roofColor : (this._rand() < 0.28 ? '#94a3b8' : b.color),
        roofColor: b.roofColor,
        wallColor: b.color,
        shattered: false,
      });
    }

    // 3. 部位別の初期飛散破片（外壁スラブ・屋根板・細長い鉄骨・コンクリート塊）
    const count = clamp(Math.round(14 + Math.sqrt(area) * 1.15 + b.h * 0.55), 16, 52);
    let spawnedChunks = 0;
    for (let k = 0; k < count; k++) {
      const sx = b.minX + this._rand() * bw;
      const sz = b.minZ + this._rand() * bd;
      const sy = b.gy + 0.8 + this._rand() * b.h;
      const ox = sx - bx;
      const oz = sz - bz;
      const od = Math.hypot(ox, oz) || 1;
      const speed = (6.2 + this._rand() * 11.2) * (0.6 + 0.4 * clamp(power / 24, 0.5, 1.6));

      const kindRoll = this._rand();
      let hx, hy, hz, colorPick;
      if (kindRoll < 0.22) {
        // 細長い鉄骨・柱梁（beam_rebar）
        hx = 0.12 + this._rand() * 0.08;
        hy = 0.12 + this._rand() * 0.08;
        hz = 1.05 + this._rand() * 0.85;
        colorPick = this._rand() < 0.5 ? '#364152' : '#4b5563';
      } else if (kindRoll < 0.50) {
        // 外壁スラブ（wall_slab）
        hx = 0.92 + this._rand() * 1.18;
        hy = 0.22 + this._rand() * 0.24;
        hz = 0.78 + this._rand() * 1.05;
        colorPick = b.color;
      } else if (kindRoll < 0.68) {
        // 屋根板（roof_plate）
        hx = 0.95 + this._rand() * 1.15;
        hy = 0.20 + this._rand() * 0.22;
        hz = 0.85 + this._rand() * 1.05;
        colorPick = b.roofColor;
      } else {
        // 無骨なコンクリート塊（concrete_chunk）
        hx = 0.42 + this._rand() * 0.68;
        hy = 0.38 + this._rand() * 0.62;
        hz = 0.42 + this._rand() * 0.68;
        colorPick = this._rand() < 0.5 ? '#7c828a' : '#5e646c';
      }

      this._allocChunk({
        x: sx,
        y: sy,
        z: sz,
        vx: (ox / od) * speed + (this._rand() - 0.5) * 4.5,
        vy: 4.5 + this._rand() * 12.2 + (sy - b.gy) * 0.22,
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

    // 4. キラキラ舞う窓ガラス片（8〜18片）
    const glassCount = clamp(Math.round(8 + b.h * 0.45), 8, 18);
    for (let g = 0; g < glassCount; g++) {
      const sx = b.minX + this._rand() * bw;
      const sz = b.minZ + this._rand() * bd;
      const sy = b.gy + 1.5 + this._rand() * b.h * 0.85;
      const ox = sx - bx;
      const oz = sz - bz;
      const od = Math.hypot(ox, oz) || 1;
      const spd = 7.5 + this._rand() * 11.5;
      this._allocGlass({
        x: sx,
        y: sy,
        z: sz,
        vx: (ox / od) * spd + (this._rand() - 0.5) * 5.0,
        vy: 3.0 + this._rand() * 8.0,
        vz: (oz / od) * spd + (this._rand() - 0.5) * 5.0,
        rx: this._rand() * Math.PI * 2,
        ry: this._rand() * Math.PI * 2,
        rz: this._rand() * Math.PI * 2,
        wx: (this._rand() - 0.5) * 18.0,
        wy: (this._rand() - 0.5) * 18.0,
        wz: (this._rand() - 0.5) * 18.0,
        sx: 0.36 + this._rand() * 0.48,
        sy: 0.04 + this._rand() * 0.03,
        sz: 0.32 + this._rand() * 0.45,
        color: this._rand() < 0.5 ? '#b9e2fb' : '#dff3ff',
        age: 0,
        life: 1.9 + this._rand() * 1.4,
      });
    }

    // 5. 低く横に広がるコンクリート粉塵（白い玉ではなく薄茶粉塵サージ）
    const dCount = 4;
    for (let i = 0; i < dCount; i++) {
      const ang = this._rand() * Math.PI * 2;
      const r = this._rand() * Math.max(bw, bd) * 0.45;
      this._allocDust({
        x: b.cx + Math.cos(ang) * r,
        y: b.gy + 0.9 + this._rand() * 1.8,
        z: b.cz + Math.sin(ang) * r,
        vx: Math.cos(ang) * (3.2 + this._rand() * 4.4),
        vy: 0.8 + this._rand() * 2.0,
        vz: Math.sin(ang) * (3.2 + this._rand() * 4.4),
        scale: 1.7 + this._rand() * 2.0,
        color: dustPalette[i % dustPalette.length],
        age: 0,
        life: 1.9 + this._rand() * 1.2,
      });
    }

    return spawnedChunks;
  }

  // Drive contacts address one collision ID. Blast tools retain their own radius and chain rules.
  ram({id,x,z,speed,nx,nz}) {
    const b=this.buildings.find(v=>v.id===id && !v.destroyed);
    if(!b || speed<6)return null;
    const y=this.getGroundY(x,z);
    for(let i=0;i<22;i++) {
      const u=this._rand()-.5;
      this._allocGlass({x:x+nz*u*2,y:y+.8+this._rand()*1.6,z:z-nx*u*2,
        vx:nx*3+u*5,vy:this._rand()*4,vz:nz*3-u*4,rx:0,ry:u,rz:0,
        wx:u*18,wy:8,wz:16,sx:.13,sy:.018,sz:.19,color:'#bcd8df',age:0,life:1.5});
    }
    this.landPanel(x,y,z,true);
    if(speed<=14.5)return null;
    if(b.staged){this._collapseBuilding(b,x,z,24);return b;}
    b.destroyed=true;
    b.onCollapse?.(b);
    // Replace the static batch with small generic panels. Release the hit bay first,
    // then the other bays by distance and height. No upward blast or secondary hits.
    const wall=(x0,z0,dx,dz)=>{
      const len=Math.hypot(dx,dz);
      const count=Math.min(8,Math.max(2,Math.ceil(len/2.6)));
      const rows=Math.min(4,Math.max(2,Math.ceil(b.h/2.2)));
      for(let j=0;j<rows;j++)for(let i=0;i<count;i++){
        const u=(i+.5)/count,a=x0+dx*u,c=z0+dz*u;
        const height=(j+.5)*b.h/rows,dist=Math.hypot(a-x,c-z);
        if(dist<1.55 && height<2.4)continue;
        const r=this._rand()-.5;
        const lateral=(a-x)*nz-(c-z)*nx;
        const side=lateral<0?-1:1;
        const outward=side*Math.max(0,2.35-Math.abs(lateral));
        this._allocChunk({x:a,y:b.gy+height,z:c,
          panel:{flatX:!!dx,thickness:.12,side,ox:x,oz:z,nx,nz},
          delay:Math.min(.76,dist*.055)+.08*j,
          vx:clamp((b.cx-a)*.26,-1.4,1.4)+r+nz*outward*1.8,vy:-.4,vz:clamp((b.cz-c)*.26,-1.4,1.4)-r-nx*outward*1.8,
          rx:0,ry:0,rz:0,wx:dx?2+r:0,wy:r*2,wz:dz?2+r:0,
          hx:dx?Math.min(1.35,Math.abs(dx)/count*.495):.12,
          hy:Math.min(1.25,b.h/rows*.49),hz:dz?Math.min(1.35,Math.abs(dz)/count*.495):.12,
          color:j===rows-1?b.roofColor:b.color,asleep:false,deposited:false});
      }
    };
    for(const a of [b.minX,b.maxX])wall(a,b.minZ,0,b.maxZ-b.minZ);
    for(const c of [b.minZ,b.maxZ])wall(b.minX,c,b.maxX-b.minX,0);
    return b;
  }

  detonate(bx, by, bz, radius = 18, power = 20) {
    const demo=this._demoHit(bx,bz);
    if(demo) {
      this._collapseBuilding(demo,bx,bz,power);
      return {collapsed:[demo],hitCount:1,spawnedChunks:0};
    }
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
        collapsed.push(b);
        spawnedChunks += this._collapseBuilding(b, bx, bz, power, 0);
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

    // 爆心の粉塵クラウド（薄茶コンクリート粉塵・横拡散）
    const dustPalette = ['#8f8578', '#787066', '#a39889'];
    const dustCount = collapsed.length > 0 ? clamp(6 + collapsed.length * 2, 8, 16) : 6;
    const baseY = this.getGroundY(bx, bz);
    for (let i = 0; i < dustCount; i++) {
      const ang = this._rand() * Math.PI * 2;
      const r = this._rand() * Math.min(radius * 0.65, 14);
      this._allocDust({
        x: bx + Math.cos(ang) * r,
        y: Math.max(baseY, by) + 0.8 + this._rand() * 1.9,
        z: bz + Math.sin(ang) * r,
        vx: Math.cos(ang) * (3.0 + this._rand() * 4.5),
        vy: 0.9 + this._rand() * 2.1,
        vz: Math.sin(ang) * (3.0 + this._rand() * 4.5),
        scale: 1.8 + this._rand() * 2.2,
        color: dustPalette[i % dustPalette.length],
        age: 0,
        life: 1.7 + this._rand() * 1.2,
      });
    }

    this.fx.push({ x: bx, y: baseY + 0.45, z: bz, radius: Math.max(12, radius), age: 0, life: 0.48 });

    return { collapsed, hitCount, spawnedChunks };
  }

  step(dt) {
    const d = clamp(dt || 0, 0, 0.06);
    if (d <= 0) return;

    this.panelSoundDelay=Math.max(0,this.panelSoundDelay-d);
    const gravity = 19.6;
    const cs = this.cellSize;

    // 1. 割れ・傾倒中の大型建物セクション（隣棟へ衝突→連鎖崩壊、着地→砕け散り！）
    for (let i = this.fallingParts.length - 1; i >= 0; i--) {
      const fp = this.fallingParts[i];
      fp.vy -= gravity * d;
      fp.x += fp.vx * d;
      fp.y += fp.vy * d;
      fp.z += fp.vz * d;
      fp.rx += fp.wx * d;
      fp.ry += fp.wy * d;
      fp.rz += fp.wz * d;

      // 隣棟への連鎖崩壊判定（無限ドミノ防止のため chainDepth < 1 のみ1段階まで！）
      if (fp.chainDepth < 1) {
        const hitPad = Math.max(fp.hx, fp.hz) + 1.2;
        for (let bi = 0; bi < this.buildings.length; bi++) {
          const nb = this.buildings[bi];
          if (nb.destroyed || nb.id === fp.sourceId) continue;
          if (fp.y > nb.gy + nb.h) continue;
          if (pointToAABBDistXZ(fp.x, fp.z, nb) <= hitPad) {
            nb.hp -= 2;
            if (nb.hp <= 0) {
              this._collapseBuilding(nb, fp.x, fp.z, 18, fp.chainDepth + 1);
              this.pendingChainCollapsed.push(nb);
            }
            fp.vx *= 0.4;
            fp.vz *= 0.4;
            break;
          }
        }
      }

      const botHalf = computeBobHalfY(fp.rx, fp.ry, fp.rz, fp.hx, fp.hy, fp.hz);
      const pileH = this.getPileHeight(fp.x, fp.z);
      const supportY = this.getGroundY(fp.x, fp.z) + pileH + botHalf * 0.72;
      if (fp.y <= supportY) {
        // 大型セクションが地面へ激突して砕け散る！
        const shatterCount = 6 + Math.floor(this._rand() * 4);
        for (let k = 0; k < shatterCount; k++) {
          const ang = this._rand() * Math.PI * 2;
          const spd = 2.6 + this._rand() * 5.8;
          const isBeam = this._rand() < 0.25;
          this._allocChunk({
            x: fp.x + (this._rand() - 0.5) * fp.hx,
            y: Math.max(this.getGroundY(fp.x, fp.z) + 0.5, fp.y),
            z: fp.z + (this._rand() - 0.5) * fp.hz,
            vx: Math.cos(ang) * spd + fp.vx * 0.3,
            vy: 2.8 + this._rand() * 5.5,
            vz: Math.sin(ang) * spd + fp.vz * 0.3,
            rx: fp.rx + (this._rand() - 0.5),
            ry: fp.ry + (this._rand() - 0.5),
            rz: fp.rz + (this._rand() - 0.5),
            wx: (this._rand() - 0.5) * 9.0,
            wy: (this._rand() - 0.5) * 8.0,
            wz: (this._rand() - 0.5) * 9.0,
            hx: isBeam ? 0.14 : (0.55 + this._rand() * 0.75),
            hy: isBeam ? 0.14 : (0.24 + this._rand() * 0.42),
            hz: isBeam ? (1.1 + this._rand() * 0.7) : (0.52 + this._rand() * 0.72),
            color: isBeam ? '#3b4452' : (this._rand() < 0.5 ? fp.color : '#6f757e'),
            asleep: false,
            deposited: false,
          });
        }
        // 着地衝撃で横に広がる粉塵
        for (let j = 0; j < 2; j++) {
          const ang = this._rand() * Math.PI * 2;
          this._allocDust({
            x: fp.x + Math.cos(ang) * 1.4,
            y: this.getGroundY(fp.x, fp.z) + 0.75,
            z: fp.z + Math.sin(ang) * 1.4,
            vx: Math.cos(ang) * (4.0 + this._rand() * 3.0),
            vy: 0.7 + this._rand() * 1.2,
            vz: Math.sin(ang) * (4.0 + this._rand() * 3.0),
            scale: 1.9 + this._rand() * 1.8,
            color: '#8e8477',
            age: 0,
            life: 1.6 + this._rand() * 0.9,
          });
        }
        this.fallingParts.splice(i, 1);
      }
    }

    // 2. 窓ガラス片の落下・跳ね返り
    for (let i = this.glassShards.length - 1; i >= 0; i--) {
      const gs = this.glassShards[i];
      gs.age += d;
      if (gs.age >= gs.life) {
        this.glassShards.splice(i, 1);
        continue;
      }
      gs.vy -= gravity * 0.85 * d;
      gs.x += gs.vx * d;
      gs.y += gs.vy * d;
      gs.z += gs.vz * d;
      gs.rx += gs.wx * d;
      gs.ry += gs.wy * d;
      gs.rz += gs.wz * d;
      const gY = this.getGroundY(gs.x, gs.z) + 0.08;
      if (gs.y < gY) {
        gs.y = gY;
        gs.vy = -gs.vy * 0.30;
        gs.vx *= 0.65;
        gs.vz *= 0.65;
      }
    }

    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (c.asleep) continue;
      if(c.delay>0){c.delay-=d;continue;}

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
        if(c.panel && c.vy < -5 && !this.panelSoundDelay){
          this.panelSoundDelay=.39;
          this.panelContact={x:c.x,z:c.z};
          this._allocDust({x:c.x,y:c.y,z:c.z,vx:0,vy:.61,vz:0,scale:.64,
            age:0,life:.86,color:'#958c80'});
        }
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
          if(c.panel){
            const {flatX,side,ox,oz,nx,nz}=c.panel;
            const lean=.21*Math.sin(c.x*8+c.z);
            c.rx=flatX?Math.PI*.5+lean:lean;
            c.rz=flatX?lean:Math.PI*.5+lean;
            const lateral=(c.x-ox)*nz-(c.z-oz)*nx;
            const shift=side*Math.max(0,2.1-side*lateral);
            c.x+=nz*shift;c.z-=nx*shift;
          }
          const restBot = computeBobHalfY(c.rx, c.ry, c.rz, c.hx, c.hy, c.hz);
          c.y = this.getGroundY(c.x, c.z) + (c.panel?this.getPileHeight(c.x,c.z):pileH) + restBot - 0.08;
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
    this.fallingParts.length = 0;
    this.glassShards.length = 0;
    this.scorchMarks.length = 0;
    this.pendingChainCollapsed.length = 0;
    this.fx.length = 0;
    this.panelRevision++;
    this.panelContact=null;
    this.panelSoundDelay=0;
    this.pileGrid.clear();
    this._writePtr = 0;
    this._dustPtr = 0;
    this._glassPtr = 0;
    this._scorchPtr = 0;
  }

  // Only settled, stacked pieces block the lane. Nearby piles share one collider per metre.
  rubbleBounds() {
    const piles=new Map();
    for(const c of this.chunks){
      if(!c.panel || !c.asleep)continue;
      const key=((Math.round(c.x)+32768)<<16)|((Math.round(c.z)+32768)&0xffff);
      const pile=piles.get(key);
      if(!pile || pile.y<c.y)piles.set(key,c);
    }
    const boxes=[];
    for(const c of piles.values()){
      const height=c.y-this.getGroundY(c.x,c.z);
      if(height<.39)continue;
      const top=height+computeBobHalfY(c.rx,c.ry,c.rz,c.hx,c.hy,c.hz);
      boxes.push({kind:'rubble',low:true,rideHeight:clamp(top*.45,.13,.52),
        minX:c.x-.47,maxX:c.x+.47,minZ:c.z-.47,maxZ:c.z+.47});
    }
    return boxes;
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
      fallingParts: this.fallingParts.length,
      dust: this.dusts.length, effects: this.fx.length,
      glassShards: this.glassShards.length,
      scorchMarks: this.scorchMarks.length,
      maxPileHeight,
    };
  }
}

function createScorchTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // 柔らかいコンクリート粉塵＋焦げ跡ベース（放射状の蜘蛛の脚に見える直線ひび割れを廃止！）
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(32, 29, 26, 0.84)');
  g.addColorStop(0.45, 'rgba(54, 49, 43, 0.62)');
  g.addColorStop(0.75, 'rgba(98, 90, 78, 0.28)');
  g.addColorStop(1.0, 'rgba(98, 90, 78, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // 建物の基礎跡っぽい不揃いな焦げ斑点＆コンクリート瓦礫の粒
  let s = 48271;
  const rnd = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 28; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 38;
    const px = 64 + Math.cos(a) * r;
    const py = 64 + Math.sin(a) * r;
    const rad = 4 + rnd() * 11;
    ctx.fillStyle = rnd() < 0.55
      ? `rgba(22, 20, 18, ${0.18 + rnd() * 0.28})`
      : `rgba(116, 108, 96, ${0.16 + rnd() * 0.22})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // 内側だけの短い有機的亀裂（外縁まで飛び出さない）
  ctx.strokeStyle = 'rgba(14, 12, 11, 0.52)';
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = 6 + rnd() * 10;
    const r1 = r0 + 8 + rnd() * 10;
    const r2 = r1 + 6 + rnd() * 10;
    ctx.lineWidth = 1.1 + rnd() * 1.1;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    ctx.lineTo(64 + Math.cos(a + (rnd() - 0.5) * 0.35) * r1, 64 + Math.sin(a + (rnd() - 0.5) * 0.35) * r1);
    ctx.lineTo(64 + Math.cos(a + (rnd() - 0.5) * 0.45) * r2, 64 + Math.sin(a + (rnd() - 0.5) * 0.45) * r2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Three.js レンダリング層（瓦礫・大型倒壊セクション・ガラス片・焦げ跡・粉塵・衝撃波＆上空ビーム・着弾プレビュー）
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

  // 割れ・傾倒中の大型壁/屋根セクション
  const fallingMesh = new THREE.InstancedMesh(rubbleGeo, rubbleMat, sim.maxFalling);
  fallingMesh.name = 'destruct_falling_slabs';
  fallingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fallingMesh.frustumCulled = false;
  fallingMesh.count = 0;
  group.add(fallingMesh);

  // キラキラ舞う窓ガラス片
  const glassGeo = new THREE.BoxGeometry(1, 1, 1);
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#d8f0ff',
    roughness: 0.12,
    metalness: 0.78,
    envMapIntensity: 1.6,
  });
  const glassMesh = new THREE.InstancedMesh(glassGeo, glassMat, sim.maxGlass);
  glassMesh.name = 'destruct_glass_shards';
  glassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  glassMesh.frustumCulled = false;
  glassMesh.count = 0;
  group.add(glassMesh);

  // 崩壊跡地の焦げ・亀裂デカール
  const scorchTex = createScorchTex(THREE);
  const scorchGeo = new THREE.PlaneGeometry(1, 1);
  scorchGeo.rotateX(-Math.PI * 0.5);
  const scorchMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    map: scorchTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const scorchMesh = new THREE.InstancedMesh(scorchGeo, scorchMat, sim.maxScorch);
  scorchMesh.name = 'destruct_scorch_marks';
  scorchMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scorchMesh.frustumCulled = false;
  scorchMesh.count = 0;
  group.add(scorchMesh);

  // 落ち着いたコンクリート粉塵クラウド（薄く横へ広がる砂煙・白い玉＆濃い気泡感を廃止！）
  const dustGeo = new THREE.IcosahedronGeometry(1, 1);
  const dustMat = new THREE.MeshStandardMaterial({
    color: '#a89e90',
    emissive: '#474139',
    emissiveIntensity: 0.24,
    roughness: 1.0,
    metalness: 0.0,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  // Fade the edges even at close range instead of drawing hard polygon silhouettes.
  dustMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a *= smoothstep(0.04, 0.88, abs(dot(normal, normalize(vViewPosition))));\n#include <opaque_fragment>');
  };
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

  // 3D リアルタイム着弾範囲プレビュー（外周リング＋内側塗り円＋中心十字）
  const previewGroup = new THREE.Group();
  previewGroup.name = 'destruct_preview_group';
  previewGroup.visible = false;
  const pvOuterGeo = new THREE.RingGeometry(0.92, 1.0, 40);
  pvOuterGeo.rotateX(-Math.PI * 0.5);
  const pvOuterMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.90,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pvOuter = new THREE.Mesh(pvOuterGeo, pvOuterMat);
  const pvFillGeo = new THREE.CircleGeometry(0.92, 32);
  pvFillGeo.rotateX(-Math.PI * 0.5);
  const pvFillMat = new THREE.MeshBasicMaterial({
    color: '#f97316',
    transparent: true,
    opacity: 0.20,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pvFill = new THREE.Mesh(pvFillGeo, pvFillMat);
  const pvCrossGeo = new THREE.BoxGeometry(0.28, 0.02, 0.04);
  const pvCrossA = new THREE.Mesh(pvCrossGeo, pvOuterMat);
  const pvCrossB = new THREE.Mesh(pvCrossGeo, pvOuterMat);
  pvCrossB.rotation.y = Math.PI * 0.5;
  previewGroup.add(pvFill, pvOuter, pvCrossA, pvCrossB);
  group.add(previewGroup);

  let beamLife = 0;
  let previewPhase = 0;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color('#ffffff');
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  // Pre-allocate instanceColor buffers before shader warmup so USE_INSTANCING_COLOR compiles once upfront
  for (const m of [rubbleMesh, fallingMesh, glassMesh, dustMesh]) {
    m.setMatrixAt(0, zeroMat);
    m.setColorAt(0, colorTmp);
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  }
  scorchMesh.setMatrixAt(0, zeroMat);
  scorchMesh.instanceMatrix.needsUpdate = true;

  let dirtyRubble = true;
  let lastScorchCount = -1;
  let lastViewerCell = -1;
  let lastChunkCount = -1;

  return {
    warmup(renderer, camera, scene) {
      if (!renderer?.compile) return;
      const saved = [rubbleMesh, fallingMesh, glassMesh, scorchMesh, dustMesh].map((m) => m.count);
      const savedRing = shockRing.visible;
      const savedBeam = skyBeam.visible;
      const savedPv = previewGroup.visible;
      for (const m of [rubbleMesh, fallingMesh, glassMesh, scorchMesh, dustMesh]) {
        m.count = Math.max(1, m.count);
      }
      shockRing.visible = true;
      skyBeam.visible = true;
      previewGroup.visible = true;
      try {
        renderer.compile(group, camera, scene);
      } finally {
        [rubbleMesh, fallingMesh, glassMesh, scorchMesh, dustMesh].forEach((m, i) => { m.count = saved[i]; });
        shockRing.visible = savedRing;
        skyBeam.visible = savedBeam;
        previewGroup.visible = savedPv;
      }
    },
    triggerBeam(tx, ty, tz, fromY) {
      if (fromY == null || fromY <= ty + 4) return;
      const h = fromY - ty;
      skyBeam.position.set(tx, ty + h * 0.5, tz);
      skyBeam.scale.set(1, h, 1);
      skyBeam.visible = true;
      beamLife = 0.42;
      beamMat.opacity = 0.85;
    },
    setBlastPreview(tx, ty, tz, radius, hitCount, visible, driving=false) {
      previewGroup.visible = !!visible;
      if (!visible) return;
      const gY = sim.getGroundY ? sim.getGroundY(tx, tz) : 0;
      const py = Math.max(ty, gY) + 0.14;
      const pulse = 1.0 + Math.sin(previewPhase * 6.5) * 0.035;
      previewGroup.position.set(tx, py, tz);
      previewGroup.scale.set(radius * pulse, 1, radius * pulse);
      pvOuterMat.opacity=driving?.21:.90;
      pvFill.visible=!driving;
      if (hitCount > 0) {
        pvOuterMat.color.set('#ef4444');
        pvFillMat.color.set('#f97316');
        pvFillMat.opacity = 0.22;
      } else {
        pvOuterMat.color.set('#38bdf8');
        pvFillMat.color.set('#38bdf8');
        pvFillMat.opacity = 0.12;
      }
    },
    reset(){
      beamLife=previewPhase=0;
      dirtyRubble=true;lastScorchCount=-1;lastViewerCell=-1;lastChunkCount=-1;
      skyBeam.visible=shockRing.visible=previewGroup.visible=false;
      this.sync(0);
    },
    sync(dt, viewer) {
      previewPhase += Math.max(0, Math.min(0.1, dt || 0));
      sim.step(dt);

      const chunks = sim.chunks;
      let anyActive = false;
      for (let i = 0; i < chunks.length; i++) {
        if (!chunks[i].asleep) { anyActive = true; break; }
      }
      const vCell = viewer ? (((Math.floor(viewer.x / 20) + 16384) << 15) | ((Math.floor(viewer.z / 20) + 16384) & 0x7fff)) : 0;
      const needRubbleSync = dirtyRubble || anyActive || chunks.length !== lastChunkCount || vCell !== lastViewerCell;
      if (needRubbleSync) {
        rubbleMesh.count = 0;
        if (chunks.length > 0) {
          for (let i = 0; i < chunks.length; i++) {
            const c = chunks[i];
            if (viewer && c.asleep && Math.hypot(viewer.x - c.x, viewer.z - c.z) > 100 && i % 6) continue;
            const slot = rubbleMesh.count++;
            dummy.position.set(c.x, c.y, c.z);
            dummy.rotation.set(c.rx, c.ry, c.rz);
            dummy.scale.set(c.hx * 2, c.hy * 2, c.hz * 2);
            dummy.updateMatrix();
            rubbleMesh.setMatrixAt(slot, dummy.matrix);
            colorTmp.set(c.color);
            rubbleMesh.setColorAt(slot, colorTmp);
          }
          rubbleMesh.instanceMatrix.needsUpdate = true;
          if (rubbleMesh.instanceColor) rubbleMesh.instanceColor.needsUpdate = true;
        }
        dirtyRubble = anyActive;
        lastChunkCount = chunks.length;
        lastViewerCell = vCell;
      }

      const fps = sim.fallingParts;
      fallingMesh.count = fps.length;
      if (fps.length > 0) {
        for (let i = 0; i < fps.length; i++) {
          const fp = fps[i];
          dummy.position.set(fp.x, fp.y, fp.z);
          dummy.rotation.set(fp.rx, fp.ry, fp.rz);
          dummy.scale.set(fp.hx * 2, fp.hy * 2, fp.hz * 2);
          dummy.updateMatrix();
          fallingMesh.setMatrixAt(i, dummy.matrix);
          colorTmp.set(fp.color);
          fallingMesh.setColorAt(i, colorTmp);
        }
        fallingMesh.instanceMatrix.needsUpdate = true;
        if (fallingMesh.instanceColor) fallingMesh.instanceColor.needsUpdate = true;
      }

      const gss = sim.glassShards;
      glassMesh.count = gss.length;
      if (gss.length > 0) {
        for (let i = 0; i < gss.length; i++) {
          const gs = gss[i];
          const fade = gs.age > gs.life * 0.7 ? Math.max(0.05, (1 - gs.age / gs.life) / 0.3) : 1.0;
          dummy.position.set(gs.x, gs.y, gs.z);
          dummy.rotation.set(gs.rx, gs.ry, gs.rz);
          dummy.scale.set(gs.sx * fade, gs.sy * fade, gs.sz * fade);
          dummy.updateMatrix();
          glassMesh.setMatrixAt(i, dummy.matrix);
          colorTmp.set(gs.color);
          glassMesh.setColorAt(i, colorTmp);
        }
        glassMesh.instanceMatrix.needsUpdate = true;
        if (glassMesh.instanceColor) glassMesh.instanceColor.needsUpdate = true;
      }

      const sms = sim.scorchMarks;
      if (sms.length !== lastScorchCount) {
        scorchMesh.count = sms.length;
        if (sms.length > 0) {
          for (let i = 0; i < sms.length; i++) {
            const sm = sms[i];
            dummy.position.set(sm.x, sm.y, sm.z);
            dummy.rotation.set(0, sm.rotY, 0);
            dummy.scale.set(sm.w, 1, sm.d);
            dummy.updateMatrix();
            scorchMesh.setMatrixAt(i, dummy.matrix);
          }
          scorchMesh.instanceMatrix.needsUpdate = true;
        }
        lastScorchCount = sms.length;
      }

      const dusts = sim.dusts;
      dustMesh.count = dusts.length;
      if (dusts.length > 0) {
        for (let i = 0; i < dusts.length; i++) {
          const p = dusts[i];
          const t = p.age / p.life;
          const s = p.scale * (0.65 + t * 2.1) * (t > 0.7 ? Math.max(0.05, (1 - t) / 0.3) : 1.0);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.age * 0.5, 0);
          if(p.groundHug) dummy.scale.set(s*1.66,s*.24,s*1.46);
          else dummy.scale.set(s * 1.45, s * 0.52, s * 1.45);
          dummy.updateMatrix();
          dustMesh.setMatrixAt(i, dummy.matrix);
          colorTmp.set(p.color || '#8e8477');
          dustMesh.setColorAt(i, colorTmp);
        }
        dustMesh.instanceMatrix.needsUpdate = true;
        if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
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
      glassGeo.dispose();
      glassMat.dispose();
      scorchGeo.dispose();
      scorchMat.dispose();
      if (scorchTex) scorchTex.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      pvOuterGeo.dispose();
      pvOuterMat.dispose();
      pvFillGeo.dispose();
      pvFillMat.dispose();
      pvCrossGeo.dispose();
    },
  };
}
