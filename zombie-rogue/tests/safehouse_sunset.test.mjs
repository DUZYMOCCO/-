// 黄金の夕陽差し込み教室セーフハウスの検証。
//
// - 実マップ（frontier_map.mjs の buildFrontierMap）の既存建物・道路・池と干渉しない配置
// - 出入口の開口、室内判定、0.75s / 0.35s のブレンド
// - 黄金（17:00）→ 茜（18:00）→ 逢魔時（19:30）の色温度遷移と有限性
// - 描画のドローコール予算、update / setBloomEnabled / dispose、null 入力の安全性
import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { FRONTIER, buildFrontierMap } from '../js/frontier_map.mjs';
import {
  SAFEHOUSE_CFG,
  planSafehouseClassroom,
  isInsideSafehouse,
  safehouseDoorApproach,
  createSafehouseBlendState,
  stepSafehouseBlend,
  evaluateSafehouseSunsetPalette,
  createSafehouseClassroom,
} from '../js/safehouse_sunset.mjs';

const rgb = (hex) => [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
const luma = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const warmth = (hex) => { const [r, , b] = rgb(hex); return r - b; };
const hueish = (hex) => { // 0..360 の色相
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 1e-9) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
};

const flatTerrain = (y = 0.25) => ({ heightAt: () => y });

let cachedMap = null;
const map = () => (cachedMap ??= buildFrontierMap(mapBuilder));

// ── 1. 配置 ────────────────────────────────────────────────────

test('safehouse sits on a clear patch of the real frontier map', () => {
  const m = map();
  const plan = planSafehouseClassroom({ terrain: m.terrain });
  const b = plan.bounds;
  assert.equal(plan.bounds.width, 13.5);
  assert.equal(plan.bounds.depth, 9.2);
  assert.equal(SAFEHOUSE_CFG.height, 3.8);

  // スタート地点から歩いて行ける距離にあり、室内でも重ならない。
  const start = m.playerStart;
  assert.ok(Math.hypot(b.cx - start.x, b.cz - start.z) < 40, 'near the start point');
  assert.ok(!isInsideSafehouse(start.x, start.z, plan), 'start point is outdoors');

  // 既存のコライダーと重ならない（余白 2m 以上）。
  let closest = Infinity, closestBox = null;
  for (const box of m.boxes) {
    if (!box.collide || box.barrier) continue;
    const dx = Math.max(box.minX - b.x1, b.x0 - box.maxX, 0);
    const dz = Math.max(box.minZ - b.z1, b.z0 - box.maxZ, 0);
    const gap = Math.hypot(dx, dz);
    if (gap < closest) { closest = gap; closestBox = box; }
    assert.ok(!(b.x0 < box.maxX && b.x1 > box.minX && b.z0 < box.maxZ && b.z1 > box.minZ),
      `footprint overlaps ${box.mat}@(${box.minX},${box.minZ})`);
  }
  assert.ok(closest >= 2, `keeps ${closest.toFixed(2)}m clear of ${closestBox?.mat}`);

  // 道路・池・丘・ランドマーク・獣道・住宅集落のいずれにも掛からない。
  for (const road of FRONTIER.roads) {
    if (road.axis === 'z') assert.ok(Math.abs(b.cx - road.at) > road.width / 2 + b.width / 2, 'off the north-south road');
    else assert.ok(Math.abs(b.cz - road.at) > road.width / 2 + b.depth / 2, 'off the east-west road');
  }
  const pond = FRONTIER.pond;
  const pondDist = Math.hypot((b.cx - pond.x) / pond.rx, (b.cz - pond.z) / pond.rz);
  assert.ok(pondDist > 1.6, 'away from the pond');
  for (const hill of FRONTIER.hills) assert.ok(Math.hypot(b.cx - hill.x, b.cz - hill.z) > hill.rBase + 6, `off ${hill.id}`);
  for (const mark of FRONTIER.landmarks) assert.ok(Math.hypot(b.cx - mark.x, b.cz - mark.z) > mark.radius + 6, `off ${mark.id}`);
  for (const house of FRONTIER.villageHouses) assert.ok(Math.hypot(b.cx - house.x, b.cz - house.z) > 13, `away from ${house.id}`);
  for (const trail of FRONTIER.trails) {
    for (let i = 0; i < trail.points.length - 1; i++) {
      const [ax, az] = trail.points[i], [bx, bz] = trail.points[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = dx * dx + dz * dz;
      const t = len > 1e-9 ? Math.max(0, Math.min(1, ((b.cx - ax) * dx + (b.cz - az) * dz) / len)) : 0;
      assert.ok(Math.hypot(b.cx - (ax + dx * t), b.cz - (az + dz * t)) > 6, `off trail ${trail.id}`);
    }
  }
});

test('the walk from the start point to the door is unobstructed', () => {
  const m = map();
  const plan = planSafehouseClassroom({ terrain: m.terrain });
  const door = plan.door;
  const approach = safehouseDoorApproach(plan);
  assert.equal(door.side, 'north');
  assert.equal(door.width, 2.4);
  assert.ok(approach.z < door.z, 'approach point is outside the north wall');

  const legs = [[m.playerStart, approach, 1.3], [approach, door.inside, 1.1]];
  for (const [a, b, radius] of legs) {
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t;
      for (const box of m.boxes) {
        if (!box.collide || box.barrier || box.maxY - box.minY <= 0.55) continue;
        assert.ok(!(px + radius > box.minX && px - radius < box.maxX && pz + radius > box.minZ && pz - radius < box.maxZ),
          `path blocked by ${box.mat}@(${box.minX},${box.minZ})`);
      }
    }
  }
});

test('classroom plan grounds on the terrain and opens the door', () => {
  const plan = planSafehouseClassroom({ terrain: flatTerrain(1.4) });
  assert.equal(plan.y, 1.4);
  assert.ok(Math.abs(plan.bounds.y - 1.4) < 1e-9);
  assert.equal(plan.colliders.length, 5, '4 walls with the north face split by the door');
  const north = plan.colliders.filter((c) => c.id.startsWith('wall_north'));
  assert.equal(north.length, 2);
  assert.ok(Math.abs(north[0].maxX - plan.door.x0) < 1e-9, 'left wall stops at the door jamb');
  assert.ok(Math.abs(north[1].minX - plan.door.x1) < 1e-9, 'right wall starts at the door jamb');
  assert.ok(Math.abs((plan.door.x1 - plan.door.x0) - 2.4) < 1e-9, 'door opening is 2.4m wide');
  assert.equal(plan.door.height, 2.4);
  // 扉の開口にはコライダーが無い（通り抜けられる）。
  const midX = (plan.door.x0 + plan.door.x1) / 2, midZ = plan.bounds.z0 + 0.12;
  for (const c of plan.colliders) {
    assert.ok(!(midX > c.minX && midX < c.maxX && midZ > c.minZ && midZ < c.maxZ), `door blocked by ${c.id}`);
  }
  // 4 連の大窓は西〜南西向きで、壁の内側に収まる。
  assert.equal(plan.windows.length, 4);
  assert.equal(plan.windows[0].side, 'west');
  const span = plan.depth - 2 * SAFEHOUSE_CFG.wallThickness;
  const covered = plan.windows.reduce((sum, w) => sum + w.width, 0);
  assert.ok(covered < span && covered > span * 0.6, 'the 4 bays fill most of the west wall');
  for (const w of plan.windows) {
    assert.ok(w.y0 > plan.y + 0.5 && w.y1 < plan.y + SAFEHOUSE_CFG.height, 'glazing sits between sill and ceiling');
    assert.ok(w.z0 >= plan.inner.z0 - 1e-9 && w.z1 <= plan.inner.z1 + 1e-9);
  }
  // 3 列 × 4 行の机と椅子、ロッカー、黒板、物資箱。
  assert.equal(plan.desks.length, 12);
  assert.ok(plan.desks.every((d) => d.chair && d.top > 0.6));
  assert.ok(plan.lockers.length >= 3);
  assert.ok(plan.chalkboard.width > 4);
  assert.ok(plan.props.some((p) => p.kind === 'crate'));
  assert.ok(plan.lanterns.length >= 2);
  // 机は室内に収まる。
  for (const d of plan.desks) {
    assert.ok(d.x - d.w / 2 > plan.inner.x0 && d.x + d.w / 2 < plan.inner.x1, 'desk inside east-west walls');
    assert.ok(d.z - d.d / 2 > plan.inner.z0 && d.z + d.d / 2 < plan.inner.z1, 'desk inside north-south walls');
  }
});

// ── 2. 室内判定とブレンド ───────────────────────────────────────

test('isInsideSafehouse marks the room, the doorway, and rejects the outdoors', () => {
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const b = plan.bounds;
  assert.ok(isInsideSafehouse(b.cx, b.cz, plan), 'centre is indoors');
  assert.ok(isInsideSafehouse(b.x0 + 0.01, b.z0 + 0.01, plan), 'inside the north-west corner');
  assert.ok(isInsideSafehouse(plan.door.x, b.z0 + 0.02, plan), 'doorway counts as indoors');
  assert.ok(!isInsideSafehouse(b.x0 - 0.2, b.cz, plan), 'west of the window wall is outdoors');
  assert.ok(!isInsideSafehouse(b.cx, b.z0 - 0.2, plan), 'north of the door is outdoors');
  assert.ok(!isInsideSafehouse(b.x1 + 0.2, b.cz, plan));
  assert.ok(!isInsideSafehouse(b.cx, b.z1 + 0.2, plan));
  assert.ok(!isInsideSafehouse(NaN, b.cz, plan), 'NaN is never inside');
  assert.ok(!isInsideSafehouse(b.cx, b.cz, null), 'null plan is never inside');
});

test('the blend fades in over 0.75s and out over 0.35s with smoothstep weights', () => {
  assert.ok(SAFEHOUSE_CFG.blendInSeconds >= 0.6 && SAFEHOUSE_CFG.blendInSeconds <= 1.0);
  assert.ok(SAFEHOUSE_CFG.blendOutSeconds < SAFEHOUSE_CFG.blendInSeconds);
  const state = createSafehouseBlendState();
  const step = 1 / 60;
  const samples = [];
  for (let i = 0; i < 44; i++) {                     // 44 フレーム = 0.7333s
    samples.push(stepSafehouseBlend(state, true, step));
  }
  const atHalf = stepSafehouseBlend(createSafehouseBlendState(), true, 0.375);
  assert.ok(atHalf > 0.4 && atHalf < 0.6, `smoothstep midpoint (${atHalf})`);
  assert.ok(samples.every((w) => w < 1), 'not fully blended before 0.75s');
  assert.ok(samples[samples.length - 1] > 0.93, `nearly blended at 0.73s (${samples[samples.length - 1]})`);
  // 単調増加。
  for (let i = 1; i < samples.length; i++) assert.ok(samples[i] >= samples[i - 1] - 1e-12);
  // 0.75s でちょうど 1。
  const full = createSafehouseBlendState();
  stepSafehouseBlend(full, true, 0.75);
  assert.ok(Math.abs(full.blend - 1) < 1e-9);
  assert.equal(full.weight, 1);
  assert.ok(full.inside);

  // 屋外へ出ると 0.35s で戻る。
  const out = createSafehouseBlendState({ blend: 1, weight: 1, inside: true });
  const partial = stepSafehouseBlend(out, false, 0.2);
  assert.ok(partial > 0 && partial < 0.5, `fading out (${partial})`);
  stepSafehouseBlend(out, false, 0.2);
  assert.equal(out.blend, 0);
  assert.equal(out.weight, 0);
  assert.equal(out.inside, false);
  // 0.35 秒ぶんを一度に入れても 0 で止まる（オーバーシュートしない）。
  const fast = createSafehouseBlendState({ blend: 1 });
  assert.equal(stepSafehouseBlend(fast, false, 1.0), 0);
  // 壊れた入力でも落ちない。
  assert.equal(stepSafehouseBlend(null, true, 0.1), 0);
  const broken = createSafehouseBlendState();
  assert.ok(Number.isFinite(stepSafehouseBlend(broken, true, NaN)));
  assert.ok(Number.isFinite(stepSafehouseBlend(broken, true, -5)));
  // 屋外に居続けても 0 から動かない。
  const idle = createSafehouseBlendState();
  assert.equal(stepSafehouseBlend(idle, false, 0.5), 0);
});

// ── 3. 時間帯パレット ──────────────────────────────────────────

test('the palette runs gold → madder → dusk → night without holes', () => {
  const keys = ['sunColor', 'windowTopColor', 'windowGlowColor', 'shadowAmbientColor',
    'rimColor', 'rayColor', 'dustColor', 'sunIntensity', 'exposureBoost'];
  for (let h = 0; h <= 24; h += 0.25) {
    const p = evaluateSafehouseSunsetPalette(h);
    for (const key of keys) {
      assert.ok(key in p, `${key} present at ${h}`);
      if (typeof p[key] === 'number') assert.ok(Number.isFinite(p[key]), `${key} finite at ${h}`);
    }
    for (const key of keys.slice(0, 7)) {
      assert.ok(p[key] >= 0 && p[key] <= 0xffffff, `${key} is a packed colour at ${h}`);
    }
    assert.ok(p.sunIntensity > 0 && p.sunIntensity < 3, `sun intensity sane at ${h}`);
    assert.ok(p.exposureBoost >= 0 && p.exposureBoost < 1, `exposure boost sane at ${h}`);
  }
  // 既定は 17:30（黄金の夕方）。
  const noon = evaluateSafehouseSunsetPalette(12);
  const gold = evaluateSafehouseSunsetPalette(17);
  const madder = evaluateSafehouseSunsetPalette(18);
  const dusk = evaluateSafehouseSunsetPalette(19.5);
  const night = evaluateSafehouseSunsetPalette(22);

  // 黄金（17:00）は明るく暖かい。
  assert.ok(warmth(gold.sunColor) > 0.25, `gold sunlight is warm (${warmth(gold.sunColor)})`);
  assert.ok(luma(gold.windowGlowColor) > 0.7, 'the window glow is nearly blown out');
  assert.ok(gold.sunIntensity > noon.sunIntensity * 0.6, 'still a strong low sun');
  assert.ok(gold.exposureBoost > 0, 'interior needs a slight exposure lift');
  // 茜（18:00）は黄金より赤く、青が落ちる。
  assert.ok(rgb(madder.sunColor)[0] >= rgb(gold.sunColor)[0] - 0.02, 'madder keeps the red');
  assert.ok(rgb(madder.sunColor)[2] < rgb(gold.sunColor)[2] + 1e-9, 'madder loses blue');
  assert.ok(hueish(madder.rayColor) < 30, 'the rays go orange-red');
  // 逢魔時（19:30）は紫紺へ寄り、光量が落ちる。
  assert.ok(luma(dusk.windowGlowColor) < luma(gold.windowGlowColor), 'dusk glow dims');
  assert.ok(rgb(dusk.windowTopColor)[2] > rgb(dusk.windowTopColor)[0], 'dusk sky leans blue-violet');
  assert.ok(dusk.sunIntensity < gold.sunIntensity * 0.6, 'the sun is nearly gone');
  // 夜はランタン前提で暗いが、室内の温かさ（暖色のリム）は残る。
  assert.ok(luma(night.shadowAmbientColor) < luma(gold.shadowAmbientColor) + 1e-9, 'night ambience is deep');
  assert.ok(warmth(night.rimColor) > 0.1, 'lantern warmth survives at night');
  assert.ok(night.sunIntensity < 0.3, 'sunlight is gone at night');
  // 遷移はなめらか（隣接する刻みで色が飛ばない）。
  let maxJump = 0;
  for (let h = 12; h < 22; h += 0.1) {
    const a = evaluateSafehouseSunsetPalette(h), b2 = evaluateSafehouseSunsetPalette(h + 0.1);
    maxJump = Math.max(maxJump, Math.abs(luma(a.windowGlowColor) - luma(b2.windowGlowColor)));
  }
  assert.ok(maxJump < 0.09, `glow changes smoothly (max step ${maxJump.toFixed(3)})`);
  // 既定値と範囲外の時刻。
  assert.equal(evaluateSafehouseSunsetPalette().hour, SAFEHOUSE_CFG.baseHour);
  assert.equal(evaluateSafehouseSunsetPalette(-2).hour, 22);
  assert.equal(evaluateSafehouseSunsetPalette(30).hour, 6);
  assert.ok(Number.isFinite(evaluateSafehouseSunsetPalette(NaN).sunIntensity));
});

// ── 4. 描画 ────────────────────────────────────────────────────

test('createSafehouseClassroom stays inside the draw-call budget', () => {
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0.2) });
  const room = createSafehouseClassroom(T, scene, plan);
  try {
    assert.ok(room.root, 'root group exists');
    assert.equal(room.root.parent, scene);
    assert.ok(room.meshes.length >= 6, `real meshes (${room.meshes.length})`);
    assert.ok(room.meshes.length <= 12, `draw calls within budget (${room.meshes.length})`);
    assert.ok(room.drawCallCount <= 10, `tight budget respected (${room.drawCallCount})`);
    assert.ok(room.uniforms.uSafehouseBlend, 'blend uniform is exposed');
    assert.ok(room.uniforms.uTime, 'time uniform is exposed');
    assert.equal(room.uniforms.uSafehouseBlend.value, 0, 'starts outdoors');

    // シェルは 1 メッシュで、窓枠・黒板・床板まで含む。
    const shell = room.meshes.find((m) => m.name === 'safehouse_shell');
    assert.ok(shell, 'shell mesh');
    assert.ok(shell.geometry.attributes.position.count > 300, 'shell bakes the whole classroom');
    assert.ok(shell.geometry.attributes.color, 'shell uses vertex colours');
    assert.equal(shell.material.side, T.DoubleSide);

    // 黄金のフレネル・リムは onBeforeCompile の注入で入り、実 three の標準シェーダーに載る。
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.standard.vertexShader,
      fragmentShader: T.ShaderLib.standard.fragmentShader,
    };
    shell.material.onBeforeCompile(shader, null);
    assert.ok(shader.uniforms.uSafehouseBlend, 'blend uniform is bound into the shader');
    assert.ok(shader.uniforms.uSheenDir, 'sheen direction is bound into the shader');
    assert.ok(shader.fragmentShader.includes('uRimColor * snFres'), 'fresnel rim is injected');
    assert.ok(shader.fragmentShader.includes('uniform float uSafehouseBlend;'), 'blend uniform declared');
    assert.ok(shader.vertexShader.includes('vSnNormal = normalize'), 'world normal is exported');
    assert.equal((shader.vertexShader.match(/#include <worldpos_vertex>/g) || []).length, 1,
      'the world-position chunk is replaced exactly once');
    assert.match(String(shell.material.customProgramCacheKey()), /zr-safehouse-rim/);
    // 家具は 1 本の InstancedMesh にまとまっている。
    const furniture = room.meshes.find((m) => m.isInstancedMesh);
    assert.ok(furniture, 'furniture is instanced');
    assert.ok(furniture.count >= 100, `desks, chairs, lockers, crates (${furniture.count} instances)`);
    assert.equal(room.meshes.filter((m) => m.isInstancedMesh).length, 1, 'a single instanced batch');
    // 埃は 1 つの Points で 220 粒。
    const dust = room.meshes.find((m) => m.isPoints && m.material.isShaderMaterial);
    assert.ok(dust, 'dust points exist');
    assert.equal(dust.geometry.attributes.position.count, 220);
    // 光の筋は加算合成。
    const rays = room.meshes.find((m) => m.name === 'safehouse_godrays');
    assert.equal(rays.material.blending, T.AdditiveBlending);
    assert.equal(rays.material.transparent, true);
    // 室内専用の太陽光は低仰角で、屋外では消えている。
    const sun = room.lights.sun;
    assert.ok(sun.isDirectionalLight);
    assert.equal(sun.intensity, 0, 'sunlight is off while outdoors');
    assert.equal(sun.castShadow, false, 'no shadow cost outdoors');
    const el = Math.asin(plan.sun.direction.y) * 180 / Math.PI;
    assert.ok(Math.abs(el - 14) < 1.5, `low sun elevation (${el.toFixed(1)}°)`);
    assert.ok(plan.sun.direction.x < -0.9, 'sun comes from the west (window side)');
    // 室内の環境光は群青。
    assert.ok(room.lights.ambient.isHemisphereLight);
  } finally {
    room.dispose();
  }
  assert.equal(scene.children.length, 0, 'dispose detaches the room');
});

test('the window vista stacks sky, backlit branches and glare in the right order', () => {
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0.1) });
  const room = createSafehouseClassroom(T, scene, plan, { hour: 17 });
  try {
    const box = (name) => {
      const mesh = room.meshes.find((m) => m.name === name);
      assert.ok(mesh, `${name} exists`);
      mesh.updateWorldMatrix(true, false);
      return new T.Box3().setFromObject(mesh);
    };
    const sky = box('safehouse_window_sky');
    const branches = box('safehouse_branches');
    const glare = box('safehouse_glare');
    const windowX = plan.bounds.x0 + SAFEHOUSE_CFG.wallThickness;

    // 外から内へ: 空 → 逆光の枝 → 窓面。枝が空の手前に無いと影絵として見えない。
    assert.ok(sky.max.x < branches.min.x, `sky (${sky.max.x.toFixed(2)}) is behind the branches (${branches.min.x.toFixed(2)})`);
    assert.ok(branches.max.x < windowX, `branches (${branches.max.x.toFixed(2)}) stay outside the window (${windowX.toFixed(2)})`);
    // 枝葉は 4 連の窓すべてを Z 方向に覆う。
    const z0 = Math.min(...plan.windows.map((w) => w.z0));
    const z1 = Math.max(...plan.windows.map((w) => w.z1));
    assert.ok(branches.min.z <= z0 + 0.4 && branches.max.z >= z1 - 0.4, 'branches cover every window bay');
    // グレアは窓面に平行（Z 方向に長く、X は薄い）。
    assert.ok(glare.max.z - glare.min.z > 9, 'glare spans the whole window wall');
    assert.ok(glare.max.x - glare.min.x < 1, 'glare lies flat on the window plane');
    // 光の筋は窓から室内（東）へ伸び、16° 下って机・床の高さへ着地する。
    const rays = box('safehouse_godrays');
    assert.ok(rays.min.x >= plan.bounds.x0 && rays.max.x > windowX + 4, 'rays reach from the window into the room');
    assert.ok(rays.max.x < plan.bounds.x1, 'rays stop before the blackboard wall');
    assert.ok(rays.max.y < plan.y + SAFEHOUSE_CFG.windowHead,
      `rays descend instead of rising (top ${rays.max.y.toFixed(2)})`);
    assert.ok(rays.min.y > plan.y + 0.2, 'rays land on the desks and floor, not under it');
    // 室内の小物はすべて壁の内側。
    const furniture = box('safehouse_furniture');
    assert.ok(furniture.min.x > plan.bounds.x0 && furniture.max.x < plan.bounds.x1, 'furniture stays inside');
    assert.ok(furniture.min.z > plan.bounds.z0 && furniture.max.z < plan.bounds.z1, 'furniture stays inside');
    assert.ok(Math.abs(furniture.min.y - plan.y) < 0.06, 'furniture stands on the floor');
  } finally {
    room.dispose();
  }
});

test('update tracks the player, dims the sun outdoors and lifts it indoors', () => {
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const room = createSafehouseClassroom(T, scene, plan, { hour: 17 });
  try {
    const outside = { x: plan.bounds.cx, z: plan.bounds.z0 - 6 };
    const inside = { x: plan.bounds.cx, z: plan.bounds.cz };

    room.update(1 / 60, { hour: 17 }, outside, null);
    assert.equal(room.getState().weight, 0, 'stays blended out');
    assert.equal(room.lights.sun.intensity, 0);
    const effects = room.root.getObjectByName('safehouse_sunset_effects');
    assert.equal(effects.visible, false, 'indoor effects are hidden outdoors');

    for (let i = 0; i < 50; i++) room.update(1 / 60, { hour: 17 }, inside, null);
    const st = room.getState();
    assert.equal(st.inside, true);
    assert.ok(st.weight > 0.99, `blend reaches 1 (${st.weight})`);
    assert.ok(room.lights.sun.intensity > 0.5, 'the low sun lights up');
    assert.equal(room.lights.sun.castShadow, true, 'shadows switch on indoors only');
    assert.equal(effects.visible, true, 'effects are shown indoors');
    assert.equal(room.uniforms.uSafehouseBlend.value, st.weight);
    assert.ok(room.uniforms.uTime.value > 0.7, 'time accumulates');

    // パレットは時刻に追従する。
    room.update(1 / 60, { hour: 19.5 }, inside, null);
    assert.equal(room.getState().hour, 19.5);
    assert.ok(room.getState().palette.sunIntensity < 0.6, 'dusk sun is weak');

    // 屋外へ戻ると素早くフェードアウトし、太陽も消える。
    for (let i = 0; i < 30; i++) room.update(1 / 60, { hour: 19.5 }, outside, null);
    assert.equal(room.getState().weight, 0);
    assert.equal(room.lights.sun.intensity, 0);
    assert.equal(effects.visible, false);

    // clock が null でも、壊れた dt でも落ちない。
    room.update(NaN, null, null, null);
    room.update(1 / 60, null, { x: plan.bounds.cx, z: plan.bounds.cz }, { position: { x: 0, y: 1, z: 0 } });
    assert.ok(Number.isFinite(room.uniforms.uTime.value));
    assert.ok(Number.isFinite(room.getState().weight));
  } finally {
    room.dispose();
  }
});

test('every indoor light is exactly zero outdoors so the world is untouched', () => {
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const room = createSafehouseClassroom(T, scene, plan, { hour: 17 });
  try {
    const outside = { x: plan.bounds.cx, z: plan.bounds.z0 - 8 };
    room.update(1 / 60, { hour: 17 }, outside, null);
    assert.equal(room.lights.sun.intensity, 0, 'sun off');
    assert.equal(room.lights.ambient.intensity, 0, 'hemisphere light off (it is global, not local)');
    assert.equal(room.lights.lamp.intensity, 0, 'lantern fill off');
    assert.equal(room.lights.sun.castShadow, false);

    const inside = { x: plan.bounds.cx, z: plan.bounds.cz };
    for (let i = 0; i < 60; i++) room.update(1 / 60, { hour: 17 }, inside, null);
    assert.ok(room.lights.ambient.intensity > 0.3, 'hemisphere light returns indoors');
    assert.ok(room.lights.lamp.intensity > 0, 'lantern fill returns indoors');

    // 太陽の位置は仰角 14°・方位 258° の方向と一致する（光の向きと陰影が食い違わない）。
    const s = room.lights.sun;
    const dx = s.position.x - s.target.position.x;
    const dy = s.position.y - s.target.position.y;
    const dz = s.position.z - s.target.position.z;
    const len = Math.hypot(dx, dy, dz);
    const elevation = Math.asin(dy / len) * 180 / Math.PI;
    assert.ok(Math.abs(elevation - 14) < 0.6, `sun elevation ${elevation.toFixed(2)}°`);
    assert.ok(Math.abs(dx / len - plan.sun.direction.x) < 1e-6, 'sun sits in the palette direction');
    assert.ok(Math.abs(dz / len - plan.sun.direction.z) < 1e-6);
    // 影のカメラは室内サイズに絞られている。
    assert.equal(s.shadow.camera.left, -8);
    assert.equal(s.shadow.camera.right, 8);
    assert.ok(s.shadow.mapSize.x <= 1024 && s.shadow.mapSize.y <= 1024);
  } finally {
    room.dispose();
  }
});

test('bloom can be toggled and falls back to a cheap glare', () => {
  const scene = new T.Scene();
  const room = createSafehouseClassroom(T, scene, planSafehouseClassroom({ terrain: flatTerrain(0) }));
  try {
    const glare = room.meshes.find((m) => m.name === 'safehouse_glare');
    assert.ok(glare, 'glare mesh exists');
    assert.equal(glare.material.blending, T.AdditiveBlending);
    assert.equal(room.bloomEnabled, true);
    const strong = glare.material.uniforms.uStrength.value;
    room.setBloomEnabled(false);
    assert.equal(room.bloomEnabled, false);
    assert.equal(room.getState().bloomEnabled, false);
    const weak = glare.material.uniforms.uStrength.value;
    assert.ok(weak < strong, `fallback dims the glare (${weak} < ${strong})`);
    assert.equal(glare.visible, false, 'glare is skipped entirely when off');
    room.setBloomEnabled(true);
    assert.equal(glare.visible, true);
    assert.equal(room.getState().bloomEnabled, true);

    // 重いフレームが続くと自動で落ちる。
    room.update(1 / 4, { hour: 17 }, { x: room.plan.bounds.cx, z: room.plan.bounds.cz }, null);
    for (let i = 0; i < 120; i++) room.update(0.05, { hour: 17 }, { x: room.plan.bounds.cx, z: room.plan.bounds.cz }, null);
    assert.equal(room.getState().bloomAutoDisabled, true, 'slow frames disable the glare');
    assert.equal(room.bloomEnabled, false);
  } finally {
    room.dispose();
  }
});

test('createSafehouseClassroom survives null, THREE-less and repeated disposal', () => {
  // plan が null でも既定配置で立ち上がる。
  const scene = new T.Scene();
  const fallback = createSafehouseClassroom(T, scene, null);
  assert.ok(fallback.root);
  assert.equal(fallback.plan.bounds.width, 13.5);
  fallback.dispose();
  assert.equal(scene.children.length, 0);

  // parent が null でも落ちない。
  const orphan = createSafehouseClassroom(T, null, planSafehouseClassroom());
  assert.ok(orphan.root);
  orphan.update(1 / 60, { hour: 17 }, { x: 0, z: 0 }, null);
  orphan.dispose();
  orphan.dispose();

  // THREE が無くても API は返る。
  const noThree = createSafehouseClassroom(null, null, null);
  assert.equal(noThree.root, null);
  assert.equal(noThree.drawCallCount, 0);
  assert.equal(noThree.meshes.length, 0);
  const s1 = noThree.update(1 / 60, { hour: 17 }, { x: 0, z: 0 }, null);
  assert.equal(s1.drawCallCount, 0);
  assert.ok(noThree.setBloomEnabled(true));
  assert.ok(noThree.getState());
  noThree.dispose();
  noThree.dispose();

  // 実メッシュ側の二重 dispose と、破棄後の update も安全。
  const scene2 = new T.Scene();
  const room = createSafehouseClassroom(T, scene2, planSafehouseClassroom());
  room.dispose();
  room.dispose();
  assert.equal(scene2.children.length, 0);
  const after = room.update(1 / 60, { hour: 17 }, { x: 0, z: 0 }, null);
  assert.equal(after.drawCallCount, 0, 'a disposed room reports no draw calls');
});

test('planSafehouseClassroom is safe without terrain and with junk coordinates', () => {
  const plain = planSafehouseClassroom();
  assert.equal(plain.y, 0);
  assert.equal(plain.x, SAFEHOUSE_CFG.x);
  assert.equal(planSafehouseClassroom({ terrain: {} }).y, 0, 'a terrain without heightAt is ignored');
  const junk = planSafehouseClassroom({ terrain: flatTerrain(2), x: NaN, z: undefined });
  assert.equal(junk.x, SAFEHOUSE_CFG.x);
  assert.equal(junk.z, SAFEHOUSE_CFG.z);
  assert.equal(junk.y, 2);
  assert.ok(isInsideSafehouse(junk.x, junk.z, junk));
});
