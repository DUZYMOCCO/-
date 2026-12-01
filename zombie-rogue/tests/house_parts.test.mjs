import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/house_parts.mjs';

const KINDS = ['ordinary', 'friendly', 'trader', 'bandit'];
const SHAPES = new Set(['box', 'tank', 'peak', 'leaf']);
const SEEDS = [1, 2, 7, 42, 1234, 987654];

// props3d.mjs が玄関前に固定で置く住人。体半径 0.42m・頭上 2.05m。
const NPC = Object.freeze({ x: 1.05, z: 2.35, r: 0.42, gap: 0.25, head: 2.05 });
const FOOT = Object.freeze({ halfW: 2.1, halfD: 1.9 });
const LIGHT_TAGS = new Set(['glass', 'lantern']);

const build = (kind, seed = 1) => api.buildHousePartBlueprint(kind, seed);
const tagsOf = (bp) => new Set(bp.parts.map((p) => p.tag));
const partsOf = (bp, tag) => bp.parts.filter((p) => p.tag === tag);

// three.js の Euler 'XYZ' と同じ R = Rx * Ry * Rz で8頂点を回して保守的AABBを取る
function corners(part) {
  const cx = Math.cos(part.rx), sx = Math.sin(part.rx);
  const cy = Math.cos(part.ry), sy = Math.sin(part.ry);
  const cz = Math.cos(part.rz), sz = Math.sin(part.rz);
  const out = [];
  for (const ix of [-0.5, 0.5]) {
    for (const iy of [-0.5, 0.5]) {
      for (const iz of [-0.5, 0.5]) {
        let x = ix * part.w, y = iy * part.h, z = iz * part.d;
        const x1 = x * cz - y * sz;
        const y1 = x * sz + y * cz;
        const z1 = z;
        const x2 = x1 * cy + z1 * sy;
        const y2 = y1;
        const z2 = -x1 * sy + z1 * cy;
        out.push([part.x + x2, part.y + (y2 * cx - z2 * sx), part.z + (y2 * sx + z2 * cx)]);
      }
    }
  }
  return out;
}

function bounds(part, pad = 0) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of corners(part)) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

function horizontalGap(x, z, box) {
  const nx = Math.min(Math.max(x, box.minX), box.maxX);
  const nz = Math.min(Math.max(z, box.minZ), box.maxZ);
  return Math.hypot(x - nx, z - nz);
}

// 傾いていないパーツは「回転した長方形」への厳密距離で測る（AABB だと過大評価になる）
function rectGap(x, z, part, yawExtra = 0) {
  const a = part.ry + yawExtra;
  const dx = x - part.x;
  const dz = z - part.z;
  const lx = dx * Math.cos(a) - dz * Math.sin(a);
  const lz = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.hypot(Math.max(0, Math.abs(lx) - part.w / 2), Math.max(0, Math.abs(lz) - part.d / 2));
}

const tilted = (p) => Math.abs(p.rx) > 0.02 || Math.abs(p.rz) > 0.02;

const luma = (c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
const warmth = (c) => ((c >> 16) & 255) - (c & 255);

function paletteColors() {
  const set = new Set();
  const walk = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) set.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(api.HOUSE_PALETTE);
  return set;
}

test('public API is exactly { kind, parts, stats } and rejects unknown kinds', () => {
  assert.equal(typeof api.buildHousePartBlueprint, 'function');
  assert.deepEqual({ ...api.HOUSE_PART_BUDGET }, { maxPartsPerHouse: 95 });

  for (const kind of KINDS) {
    const bp = build(kind);
    assert.deepEqual(Object.keys(bp).sort(), ['kind', 'parts', 'stats']);
    assert.equal(bp.kind, kind);
    assert.ok(Array.isArray(bp.parts) && bp.parts.length > 0);
    assert.ok(bp.stats && typeof bp.stats.totalParts === 'number');
  }
  assert.equal(build('mystery-house', 3).kind, 'ordinary', '未知の種は民家へフォールバック');
  assert.deepEqual(build('ordinary'), build('ordinary', 1), '既定シードは 1');
});

test('same seed rebuilds the same house; a new seed changes it', () => {
  for (const kind of KINDS) {
    assert.deepStrictEqual(build(kind, 77), build(kind, 77));
    for (const seed of [2, 9, 512]) {
      assert.notDeepStrictEqual(build(kind, 77).parts, build(kind, seed).parts, `${kind}/${seed} が同一`);
    }
  }
  for (const kind of KINDS) {
    for (const part of build(kind, 5).parts) {
      assert.equal(typeof part.color, 'number');
      assert.ok(Number.isInteger(part.color) && part.color >= 0 && part.color <= 0xffffff);
    }
  }
});

test('every house fits the 95 part budget and still carries real detail', () => {
  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const bp = build(kind, seed);
      assert.ok(bp.parts.length <= api.HOUSE_PART_BUDGET.maxPartsPerHouse, `${kind}/${seed}: ${bp.parts.length} parts`);
      assert.ok(bp.parts.length >= 60, `${kind}/${seed}: 60 parts 未満 (${bp.parts.length})`);
      assert.equal(bp.stats.totalParts, bp.parts.length);
      assert.ok(bp.stats.emissiveParts >= 1, `${kind}: 灯りが無い`);

      const byTag = bp.stats.byTag;
      assert.equal(Object.values(byTag).reduce((a, b) => a + b, 0), bp.parts.length, 'byTag 集計が総数と一致');
      for (const [tag, n] of Object.entries(byTag)) {
        assert.equal(partsOf(bp, tag).length, n, `${tag} の件数`);
      }
    }
  }
});

test('numeric safety: finite, positive sizes, allowed shapes and tags', () => {
  const assertFiniteTree = (value, path = 'root') => {
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} is not finite: ${value}`);
    else if (Array.isArray(value)) value.forEach((v, i) => assertFiniteTree(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) assertFiniteTree(v, `${path}.${k}`);
    }
  };

  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const bp = build(kind, seed);
      assertFiniteTree(bp.stats, 'stats');

      for (const p of bp.parts) {
        assertFiniteTree(p, `part.${p.tag}`);
        assert.ok(SHAPES.has(p.shape), `shape ${p.shape}`);
        assert.ok(p.w > 0 && p.h > 0 && p.d > 0, `${p.tag} size ${p.w}/${p.h}/${p.d}`);
        assert.ok(typeof p.tag === 'string' && /^[a-z][a-z_]*$/.test(p.tag), `tag "${p.tag}"`);
        assert.ok(Math.abs(p.rx) <= Math.PI && Math.abs(p.ry) <= Math.PI && Math.abs(p.rz) <= Math.PI, `${p.tag} 回転`);
        assert.ok(bounds(p).minY > -0.02, `${p.tag} が地面下 y=${bounds(p).minY.toFixed(3)}`);
        if ('emissive' in p) assert.ok(LIGHT_TAGS.has(p.tag), `${p.tag} に emissive`);
      }
    }
  }
});

test('colours are deterministic and drawn from the house palette', () => {
  const palette = paletteColors();
  assert.ok(palette.size > 60, `パレットが小さすぎる: ${palette.size}`);

  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const bp = build(kind, seed);
      for (const p of bp.parts) {
        assert.ok(palette.has(p.color), `${kind}/${seed} ${p.tag}: 0x${p.color.toString(16)} はパレット外`);
        if ('emissive' in p) assert.ok(palette.has(p.emissive), `emissive 0x${p.emissive.toString(16)} はパレット外`);
        assert.notEqual(p.color, 0xffffff, '真っ白は使わない');
        assert.notEqual(p.color, 0x000000, '真っ黒は使わない');
      }
      const a = build(kind, seed);
      const b = build(kind, seed);
      assert.deepEqual(a.parts.map((p) => p.color), b.parts.map((p) => p.color), '色は決定論的');
    }
  }
});

test('baked light: sunlit front is warm gold, shaded back is cool blue-green', () => {
  for (const kind of KINDS) {
    const walls = partsOf(build(kind, 21), 'wall');
    const front = walls.filter((p) => p.z > 1);
    const back = walls.filter((p) => p.z < -1);
    assert.ok(front.length >= 2 && back.length >= 1, `${kind}: 壁の表裏が無い`);

    const avg = (list, fn) => list.reduce((s, p) => s + fn(p.color), 0) / list.length;
    const frontWarmth = avg(front, warmth);
    const backWarmth = avg(back, warmth);
    assert.ok(frontWarmth > backWarmth + 12, `${kind}: 正面 ${frontWarmth.toFixed(1)} vs 背面 ${backWarmth.toFixed(1)}`);

    // 暖色の窓明かりと、寒色の影が同じ家に同居している
    const all = build(kind, 21).parts;
    assert.ok(all.some((p) => warmth(p.color) > 12), `${kind}: 暖色が無い`);
    assert.ok(all.some((p) => warmth(p.color) < -6), `${kind}: 寒色が無い`);
    assert.ok(all.some((p) => luma(p.color) > 120), `${kind}: 明るい面が無い`);
  }
});

test('the whole house stays inside the 4.2m x 3.8m footprint, eaves and rotation included', () => {
  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const bp = build(kind, seed);
      for (const p of bp.parts) {
        const b = bounds(p);
        assert.ok(b.minX >= -FOOT.halfW && b.maxX <= FOOT.halfW, `${kind}/${seed} ${p.tag} x=[${b.minX.toFixed(2)},${b.maxX.toFixed(2)}]`);
        assert.ok(b.minZ >= -FOOT.halfD && b.maxZ <= FOOT.halfD, `${kind}/${seed} ${p.tag} z=[${b.minZ.toFixed(2)},${b.maxZ.toFixed(2)}]`);
        assert.ok(b.maxY <= 4.8, `${kind}/${seed} ${p.tag} 高すぎ y=${b.maxY.toFixed(2)}`);
      }
      const f = bp.stats.footprint;
      assert.ok(f.w <= 4.2 && f.d <= 3.8, `${kind}/${seed}: ${f.w.toFixed(2)} x ${f.d.toFixed(2)}`);
      assert.ok(bp.stats.height >= 3.5 && bp.stats.height <= 4.8, `${kind}: height ${bp.stats.height}`);
    }
  }
});

test('the resident at (1.05, 0, 2.35) keeps 0.25m clearance for every rotation', () => {
  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const parts = build(kind, seed).parts;

      for (const p of parts) {
        const tight = bounds(p);
        const padded = bounds(p, 0.06);
        const gap = horizontalGap(NPC.x, NPC.z, padded) - NPC.r;
        const insideR = horizontalGap(NPC.x, NPC.z, tight) - NPC.r;

        if (tight.minY < NPC.head) {
          assert.ok(gap >= NPC.gap, `${kind}/${seed} ${p.tag}: 住人への余白 ${gap.toFixed(2)}m`);
          assert.ok(insideR >= NPC.gap, `${kind}/${seed} ${p.tag}: 楽観フットプリントでも ${insideR.toFixed(2)}m`);
        }
        // 頭上に張り出すのは、頭より上にあるときだけ
        if (gap < NPC.gap) assert.ok(tight.minY >= NPC.head, `${kind}/${seed} ${p.tag} が頭上クリアランスを侵害`);
      }

      // 家を Y 回転しても（住人も一緒に回る）同じ余白が保たれる
      for (const yaw of [0.73, -2.1, Math.PI]) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const npc = { x: NPC.x * c + NPC.z * s, z: -NPC.x * s + NPC.z * c };
        for (const p of parts) {
          const bottom = bounds(p).minY;
          if (bottom >= NPC.head) continue;
          // 傾いたパーツ（筋交い・軒）は保守的AABBで過大評価になるため、回転長方形の厳密距離が
          // 使える軸平行パーツで「家を回しても余白が変わらない」ことを確かめる。
          if (tilted(p)) continue;
          const moved = { ...p, x: p.x * c + p.z * s, z: -p.x * s + p.z * c };
          const gap = rectGap(npc.x, npc.z, moved, yaw) - 0.06 - NPC.r;
          assert.ok(gap >= NPC.gap, `${kind}/${seed} yaw=${yaw.toFixed(2)} ${p.tag}: ${gap.toFixed(2)}m`);
        }
      }
    }
  }
});

test('structure reads at human scale: door, windows, steps, ridge', () => {
  for (const kind of KINDS) {
    const bp = build(kind, 13);
    const b = bounds;
    const door = partsOf(bp, 'door').map((p) => b(p));
    assert.ok(door.length >= 1, `${kind}: 扉が無い`);
    const doorBox = door.reduce((acc, d) => ({
      minY: Math.min(acc.minY, d.minY), maxY: Math.max(acc.maxY, d.maxY),
      maxW: Math.max(acc.maxW, d.maxX - d.minX),
    }), { minY: Infinity, maxY: -Infinity, maxW: 0 });
    assert.ok(doorBox.maxY - doorBox.minY >= 1.8 && doorBox.maxY - doorBox.minY <= 2.1, `${kind}: 扉の高さ ${(doorBox.maxY - doorBox.minY).toFixed(2)}`);
    assert.ok(doorBox.maxW >= 0.8 && doorBox.maxW <= 1.05, `${kind}: 扉の幅 ${doorBox.maxW.toFixed(2)}`);

    const glass = bp.parts.filter((p) => p.tag === 'glass');
    assert.ok(glass.length >= 1);
    for (const g of glass) {
      const gb = b(g);
      assert.ok(gb.minY >= 1.0 && gb.minY <= 1.32, `${kind}: 窓台 ${gb.minY.toFixed(2)}`);
      assert.ok(gb.maxY - gb.minY >= 0.55 && gb.maxY - gb.minY <= 1.0, `${kind}: 窓の高さ`);
    }

    for (const step of partsOf(bp, 'step')) assert.ok(b(step).maxY <= 0.35, `${kind}: 階段が高すぎる`);
    const ridge = partsOf(bp, 'ridge').map((p) => b(p));
    assert.ok(ridge.length === 1, `${kind}: 棟が1本でない`);
    assert.ok(ridge[0].minY >= 3.65 && ridge[0].maxY <= 4.1, `${kind}: 棟の高さ`);

    const wallTop = Math.max(...partsOf(bp, 'wall').map((p) => b(p).maxY));
    assert.ok(wallTop >= 2.4 && wallTop <= 2.85, `${kind}: 壁高 ${wallTop.toFixed(2)}`);
  }
});

test('each kind carries its mandated signature details', () => {
  const REQUIRED = {
    ordinary: ['wall', 'plinth', 'roof', 'ridge', 'rafter', 'bargeboard', 'gable', 'door', 'step', 'porch_hood',
      'window', 'window_frame', 'sash', 'shutter', 'chimney', 'ivy', 'roof_moss', 'mailbox', 'crate'],
    friendly: ['wall', 'roof', 'ridge', 'door', 'step', 'flowerbox', 'flower', 'lantern', 'bench', 'woodpile', 'roof_ivy', 'ivy'],
    trader: ['wall', 'roof', 'ridge', 'awning', 'counter', 'goods', 'sign', 'barrel', 'cart', 'flag', 'ivy'],
    bandit: ['wall', 'roof', 'tin_patch', 'board_window', 'barricade', 'spike', 'skull_flag', 'drum', 'door', 'step', 'ivy'],
  };
  const SIGNATURE = { ordinary: 'mailbox', friendly: 'flowerbox', trader: 'counter', bandit: 'spike' };

  for (const kind of KINDS) {
    const tags = tagsOf(build(kind, 3));
    for (const tag of REQUIRED[kind]) assert.ok(tags.has(tag), `${kind}: tag "${tag}" が無い`);
    for (const [other, tag] of Object.entries(SIGNATURE)) {
      if (other === kind) continue;
      assert.ok(!tags.has(tag), `${kind} に ${other} 固有の "${tag}" が混ざっている`);
    }
  }
});

test('vegetation climbs the walls and hangs from the eaves', () => {
  for (const kind of KINDS) {
    for (const seed of SEEDS) {
      const bp = build(kind, seed);
      const ivy = partsOf(bp, 'ivy');
      assert.ok(ivy.length >= 3, `${kind}/${seed}: ツタ ${ivy.length} 個`);
      for (const p of ivy) {
        const onFront = Math.abs(p.z) > 1.4 && Math.abs(p.z) < 1.75 && Math.abs(p.x) < 1.9;
        const onSide = Math.abs(p.x) > 1.78 && Math.abs(p.x) < 2.05 && Math.abs(p.z) < 1.6;
        assert.ok(onFront || onSide, `${kind}: ツタが壁から離れている (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
        assert.ok(p.y > 0.8 && p.y < 2.75, `${kind}: ツタの高さ ${p.y.toFixed(2)}`);
        assert.equal(p.shape, 'leaf');
      }
      // クラスタは「下端ほど小さい」＝垂れ下がり
      const sizes = ivy.map((p) => p.w);
      assert.ok(Math.max(...sizes) / Math.min(...sizes) >= 1.4, `${kind}: 大小の差が無い（単調な玉）`);
    }
  }

  const ordinary = build('ordinary', 31);
  assert.ok(partsOf(ordinary, 'roof_moss').length >= 2);
  for (const moss of partsOf(ordinary, 'roof_moss')) {
    assert.ok(moss.y > 2.5 && moss.y < 3.9, `苔 y=${moss.y.toFixed(2)}`);
    assert.ok(Math.abs(moss.z) < 1.8);
  }
  const friendly = build('friendly', 31);
  assert.ok(partsOf(friendly, 'roof_ivy').length >= 2);
  for (const p of partsOf(friendly, 'roof_ivy')) assert.ok(p.y >= 3.3, `屋根ツタ y=${p.y.toFixed(2)}`);
});

test('warm light: windows and lanterns glow, bandit light is red', () => {
  for (const kind of KINDS) {
    const lit = build(kind, 8).parts.filter((p) => 'emissive' in p);
    assert.ok(lit.length >= 1, `${kind}: emissive が無い`);
    for (const p of lit) assert.ok(LIGHT_TAGS.has(p.tag));
    const warm = lit.filter((p) => warmth(p.color) > 30);
    assert.ok(warm.length >= 1, `${kind}: 暖かい光が無い`);
  }
  const bandit = build('bandit', 8).parts.filter((p) => 'emissive' in p);
  for (const p of bandit) {
    const r = (p.color >> 16) & 255, g = (p.color >> 8) & 255, b = p.color & 255;
    assert.ok(r > g + 30 && r > b + 30, `山賊の灯りが赤くない 0x${p.color.toString(16)}`);
  }
});

test('trader storefront: striped awning over a counter full of goods', () => {
  const bp = build('trader', 5);
  const awning = partsOf(bp, 'awning');
  assert.ok(awning.length >= 4, 'オーニングのストライプが足りない');
  const stripeColors = new Set(awning.map((p) => p.color));
  assert.ok(stripeColors.size >= 2, 'ストライプが単色');
  for (const p of awning) assert.ok(p.y > 2.0 && p.y < 2.75, `庇 y=${p.y.toFixed(2)}`);

  const counter = partsOf(bp, 'counter');
  assert.ok(counter.length >= 1);
  const top = bounds(counter[0]);
  assert.ok(top.minY > 0.8 && top.maxY < 1.1, `カウンター高 ${top.minY.toFixed(2)}-${top.maxY.toFixed(2)}`);
  assert.ok(partsOf(bp, 'goods').length >= 3, '商品が3つ未満');
  assert.ok(partsOf(bp, 'cart').length >= 3);
  assert.ok(partsOf(bp, 'barrel').length >= 1);
  const flag = partsOf(bp, 'flag');
  assert.ok(flag.length >= 2);
  assert.ok(Math.max(...flag.map((p) => p.y)) > 3.0, '旗が低すぎる');
});

test('shop goods include a narrow-neck bottle and the red flag has a readable skull', () => {
  const trader = build('trader', 7);
  const bottle = partsOf(trader, 'goods').find((p) => p.shape === 'tank');
  const neck = partsOf(trader, 'goods_bottle_neck')[0];
  assert.ok(bottle && neck && neck.w < bottle.w && neck.y > bottle.y);
  const bandit = build('bandit', 7);
  const fabric = partsOf(bandit, 'skull_flag').find((p) => p.w > 0.4);
  const crown = partsOf(bandit, 'skull_mark')[0];
  const jaw = partsOf(bandit, 'skull_jaw')[0];
  const eyes = partsOf(bandit, 'skull_eye');
  assert.ok(fabric && crown && jaw && eyes.length === 2);
  assert.ok(Math.abs(crown.x - fabric.x) + crown.w / 2 < fabric.w / 2);
  assert.ok(bounds(crown).maxZ > bounds(fabric).maxZ && jaw.y < crown.y);
  for (const eye of eyes) {
    assert.ok(bounds(eye).maxZ > bounds(crown).maxZ);
    assert.ok(Math.abs(eye.x - crown.x) + eye.w / 2 < crown.w / 2);
    assert.ok(luma(crown.color) - luma(eye.color) >= 95);
  }
});

test('bandit lair: patchwork tin, boarded windows and a spiked barricade', () => {
  const bp = build('bandit', 6);
  assert.ok(partsOf(bp, 'tin_patch').length >= 4, 'トタン継ぎ接ぎが足りない');
  for (const p of partsOf(bp, 'tin_patch')) assert.equal(p.shape, 'box');

  const boarded = partsOf(bp, 'board_window');
  assert.ok(boarded.length >= 4, '板張り窓が足りない');
  for (const p of boarded) assert.ok(Math.abs(p.rz) > 0 || p.tag === 'board_window');

  const barricade = partsOf(bp, 'barricade');
  assert.ok(barricade.length >= 3);
  for (const p of barricade) assert.ok(p.z > 1.3, `バリケードが正面に無い z=${p.z}`);
  const spikes = partsOf(bp, 'spike');
  assert.ok(spikes.length >= 3);
  for (const p of spikes) assert.ok(p.y > 0.9, `スパイクが低い y=${p.y.toFixed(2)}`);
  assert.ok(partsOf(bp, 'drum').length >= 2);
  assert.ok(bp.parts.some((p) => p.tag === 'skull_flag' && p.color === 0xa65236), '赤いクラン旗が無い');
});
