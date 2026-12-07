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
  SAFEHOUSE_ATLAS,
  SAFEHOUSE_FURNITURE_TILES,
  SAFEHOUSE_TEX,
  SAFEHOUSE_VISTA_URL,
  SAFEHOUSE_ACTOR_LIGHT,
  planSafehouseClassroom,
  isInsideSafehouse,
  safehouseDoorApproach,
  createSafehouseBlendState,
  stepSafehouseBlend,
  evaluateSafehouseSunsetPalette,
  computeSafehouseFloorBake,
  createSafehouseFloorTexture,
  createSafehouseWallAtlas,
  createSafehouseFurnitureAtlas,
  loadSafehouseWindowVista,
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

/**
 * Node には canvas が無いので、テスト用の「記録するだけの 2D コンテキスト」を差し込む。
 * これで手描きテクスチャの生成コードを実際に走らせ、描かれた色と塗り面積を検証できる
 * （ブラウザ実機では本物の canvas が同じコードを通る）。
 */
function makeRecordingCanvas() {
  const ops = [];
  const state = { ops, fills: 0 };
  const grad = (kind, ...args) => ({
    kind, args,
    addColorStop(pos, color) { ops.push({ call: 'colorStop', kind, pos, color }); },
  });
  const ctx = {
    canvas: null,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    fillRect(x, y, w, h) {
      state.fills++;
      ops.push({ call: 'fillRect', fill: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : null, x, y, w, h, op: ctx.globalCompositeOperation });
    },
    strokeRect() {},
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {},
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    clip() {},
    createLinearGradient(...a) { const g = grad('linear', ...a); ops.push({ call: 'makeGradient', g }); return g; },
    createRadialGradient(...a) { const g = grad('radial', ...a); ops.push({ call: 'makeGradient', g }); return g; },
    fillText() {}, measureText: () => ({ width: 10 }),
  };
  const createCanvas = (w, h) => {
    const canvas = { width: w, height: h };
    canvas.getContext = () => { ctx.canvas = canvas; return ctx; };
    state.canvas = canvas;
    return canvas;
  };
  return { createCanvas, state, ctx };
}

const colorNumbers = (value) => {
  if (typeof value !== 'string') return null;
  const nums = value.match(/-?\d+(\.\d+)?/g);
  return nums ? nums.map(Number) : null;
};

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
  // ランタンは壁に浮かない。物資箱の蓋か机天板の上に、足がぴったり接地している。
  for (const l of plan.lanterns) {
    assert.ok(l.footing === 'crate' || l.footing === 'desk', `lantern stands on ${l.footing}`);
    assert.ok(Math.abs(l.y - (l.supportY + 0.02)) < 1e-9, 'lantern base sits on its support');
    assert.ok(l.y < plan.y + 1.4, `lantern is at furniture height (${l.y}), not floating near the ceiling`);
    assert.ok(l.x > plan.inner.x0 && l.x < plan.inner.x1 && l.z > plan.inner.z0 && l.z < plan.inner.z1, 'lantern is inside the room');
    if (l.footing === 'crate') {
      const crate = plan.crates.find((c) => Math.abs(c.x - l.x) < 1e-9 && Math.abs(c.z - l.z) < 1e-9);
      assert.ok(crate, 'lantern is centred on a crate');
      assert.ok(Math.abs(l.supportY - (plan.y + crate.h)) < 1e-9, 'lantern rests on the crate lid');
    } else {
      assert.ok(Math.abs(l.supportY - (plan.y + 0.70)) < 1e-9, 'lantern rests on a desk top');
    }
  }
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

    // シェル（壁・黒板・窓枠）と床板は別メッシュ。どちらもアトラス＋リムを貼る。
    const floor = room.meshes.find((m) => m.name === 'safehouse_floor');
    const shell = room.meshes.find((m) => m.name === 'safehouse_shell');
    assert.ok(floor, 'floor mesh');
    assert.ok(shell, 'shell mesh');
    assert.equal(floor.geometry.attributes.position.count, 4, 'the floor is a single quad (light is baked into the texture)');
    assert.ok(shell.geometry.attributes.position.count > 300, 'shell bakes the whole classroom');
    assert.ok(shell.geometry.attributes.color, 'shell uses vertex colours');
    assert.equal(shell.material.side, T.DoubleSide);
    for (const mesh of [floor, shell]) {
      assert.ok(mesh.geometry.attributes.uv, `${mesh.name} carries uv for the atlas`);
      assert.equal(mesh.geometry.attributes.uv.count, mesh.geometry.attributes.position.count);
      assert.equal(mesh.geometry.attributes.aTile.itemSize, 4, 'per-face atlas tile rectangle');
    }

    // 黄金のフレネル・リムは onBeforeCompile の注入で入り、実 three の標準シェーダーに載る。
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.standard.vertexShader,
      fragmentShader: T.ShaderLib.standard.fragmentShader,
    };
    shell.material.onBeforeCompile(shader, null);
    assert.ok(shader.uniforms.uSafehouseBlend, 'blend uniform is bound into the shader');
    assert.ok(shader.uniforms.uSheenDir, 'sheen direction is bound into the shader');
    assert.ok(shader.uniforms.uRimStrength, 'rim strength is bound into the shader');
    assert.ok(shader.fragmentShader.includes('uRimColor * snFres'), 'fresnel rim is injected');
    assert.ok(shader.fragmentShader.includes('uniform float uSafehouseBlend;'), 'blend uniform declared');
    assert.ok(shader.fragmentShader.includes('uniform float uRimStrength;'), 'rim strength declared');
    assert.ok(shader.vertexShader.includes('vSnNormal = normalize'), 'world normal is exported');
    assert.ok(shader.vertexShader.includes('vMapUv = uv * aTile.zw + aTile.xy'), 'the atlas tile overrides the map uv');
    assert.ok(shader.vertexShader.includes('attribute vec4 aTile;'), 'the instance tile attribute is declared');
    assert.equal((shader.vertexShader.match(/#include <worldpos_vertex>/g) || []).length, 1,
      'the world-position chunk is replaced exactly once (the replacement re-includes it)');
    assert.equal((shader.vertexShader.match(/#include <uv_vertex>/g) || []).length, 1,
      'the uv chunk is replaced exactly once (the replacement re-includes it)');
    assert.equal((shader.vertexShader.match(/vMapUv = uv \* aTile\.zw \+ aTile\.xy/g) || []).length, 1,
      'the atlas override lands exactly once');
    assert.match(String(shell.material.customProgramCacheKey()), /zr-safehouse-rim/);
    // 家具は 1 本の InstancedMesh にまとまっている。
    const furniture = room.meshes.find((m) => m.isInstancedMesh);
    assert.ok(furniture, 'furniture is instanced');
    assert.ok(furniture.count >= 100, `desks, chairs, lockers, crates (${furniture.count} instances)`);
    assert.equal(room.meshes.filter((m) => m.isInstancedMesh).length, 1, 'a single instanced batch');
    assert.equal(furniture.geometry.attributes.aTile.itemSize, 4, 'furniture tiles are instanced');
    assert.equal(furniture.geometry.attributes.aTile.count, furniture.count, 'one tile rectangle per instance');
    // 影マップは既定で切る（iOS Safari WebGL の再コンパイルフリーズ根絶）。
    assert.equal(furniture.castShadow, false, 'furniture never asks for a shadow map');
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
    assert.equal(room.lights.sun.castShadow, false, 'no shadow map outdoors');

    // opts.shadows === true を明示したときだけ、室内で影マップが点く（既定は切ってある）。
    const shadowedScene = new T.Scene();
    const shadowed = createSafehouseClassroom(T, shadowedScene, plan, { shadows: true, hour: 17 });
    try {
      const inside = { x: plan.bounds.cx, z: plan.bounds.cz };
      const outside = { x: plan.bounds.cx, z: plan.bounds.z0 - 8 };
      for (let i = 0; i < 60; i++) shadowed.update(1 / 60, { hour: 17 }, inside, null);
      assert.equal(shadowed.lights.sun.castShadow, true, 'explicit opts.shadows turns maps on indoors');
      assert.equal(shadowed.getState().shadowEnabled, true);
      for (let i = 0; i < 30; i++) shadowed.update(1 / 60, { hour: 17 }, outside, null);
      assert.equal(shadowed.lights.sun.castShadow, false, 'and back off outdoors');
    } finally {
      shadowed.dispose();
    }
    assert.equal(shadowedScene.children.length, 0);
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
    // カーテンは室内演出グループに居るので、屋外（＝プレイヤーが外）では丸ごと隠れる。
    const curtains = room.meshes.find((m) => m.name === 'safehouse_curtains');
    assert.ok(curtains, 'curtains exist');
    assert.ok(room.root.getObjectByName('safehouse_sunset_effects').children.includes(curtains), 'curtains fade out with the room');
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
    assert.equal(room.lights.sun.castShadow, false, 'no shadow map by default (iOS recompile freeze)');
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
    // 補色対比: 黄金のリムは強め（uRimStrength）、群青の環境光は室内でだけ点く。
    assert.ok(room.uniforms.uRimStrength.value >= 1, `strong golden rim outdoors is off (${room.uniforms.uRimStrength.value})`);
    assert.ok(room.lights.sun.color.getHex() > 0x804000, 'the interior sun stays warm gold');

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

// ── 5. 手描きガッシュ・テクスチャと焼き込みライトマップ ──────────────

test('the floor bake puts golden window patches on the floor and deep ultramarine shadow', () => {
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const bake = computeSafehouseFloorBake(plan);

  assert.ok(Math.abs(bake.width - SAFEHOUSE_CFG.width) < 1e-9);
  assert.ok(Math.abs(bake.depth - SAFEHOUSE_CFG.depth) < 1e-9);

  // 4 連窓それぞれに、窓際から東へ伸びる黄金の光パッチがある。
  assert.equal(bake.patches.length, 4, 'one light patch per window bay');
  for (const [i, patch] of bake.patches.entries()) {
    assert.ok(patch.u0 >= 0 && patch.u0 < patch.u1 && patch.u1 < 0.6, `patch ${i} starts at the window wall`);
    assert.ok(patch.v0 >= 0 && patch.v0 < patch.v1, `patch ${i} has a height on the floor`);
    assert.ok(patch.farV0 <= patch.v0 && patch.farV1 >= patch.v1, `patch ${i} fans out with distance`);
    assert.ok(patch.strength > 0.8, `patch ${i} is bright (${patch.strength})`);
    // パッチは窓の z 区間と一致する（窓の真下の床に落ちる）。
    const win = plan.windows[i];
    const v0 = (win.z0 - plan.bounds.z0) / plan.bounds.depth;
    assert.ok(Math.abs(patch.v0 - v0) < 1e-6);
  }

  // 方立・横桟の影が光の帯を横切る（ゼロではないこと）。
  assert.equal(bake.mullions.length, 4, 'a mullion shadow per bay');
  assert.ok(bake.crossBars.length >= 1, 'the transom shadow crosses the band');
  for (const m of bake.mullions) assert.ok(m.half > 0 && m.u1 - m.u0 > 0.2);

  // 深い群青の影が、東壁・南北の隅・方立の足元に落ちる。
  assert.ok(bake.shadows.length >= 7, `wall and corner shadows (${bake.shadows.length})`);
  const east = bake.shadows.find((s) => s.u0 > 0.7 && s.u1 > 0.99);
  assert.ok(east, 'the blackboard (east) wall casts a deep shadow');
  assert.ok(bake.shadows.some((s) => s.v1 - s.v0 > 0.99), 'a long north-south corner gradient');
  assert.ok(bake.shadows.every((s) => s.strength > 0 && s.strength <= 1), 'shadow strengths are sane');

  // 机 12 台ぶんの接地影。
  assert.equal(bake.deskShadows.length, plan.desks.length);
  for (const ds of bake.deskShadows) {
    assert.ok(ds.u > 0 && ds.u < 1 && ds.v > 0 && ds.v < 1, 'desk shadow stays on the floor');
    assert.ok(ds.ru > 0 && ds.rv > 0 && ds.strength > 0);
  }
});

test('the painterly textures render on a canvas and need document to exist', () => {
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });

  // ブラウザが無い Node では安全に null（呼び側は頂点カラーへ倒れる）。
  assert.equal(createSafehouseFloorTexture(T, plan), null);
  assert.equal(createSafehouseWallAtlas(T), null);
  assert.equal(createSafehouseFurnitureAtlas(T), null);
  assert.equal(createSafehouseFloorTexture(null, plan), null, 'no THREE means no texture');
  assert.equal(createSafehouseFloorTexture(T, plan, { createCanvas: () => null }), null, 'a broken canvas yields null');

  // 床: 焼き込みライトを実際に塗る（加算の光・乗算の影・机の接地影）。
  const floorRec = makeRecordingCanvas();
  const floorTex = createSafehouseFloorTexture(T, plan, { createCanvas: floorRec.createCanvas });
  assert.ok(floorTex && floorTex.isTexture, 'floor texture is a real CanvasTexture');
  assert.equal(floorRec.state.canvas.width, SAFEHOUSE_TEX.floor.w);
  assert.equal(floorRec.state.canvas.height, SAFEHOUSE_TEX.floor.h);
  assert.ok(floorRec.state.fills > 400, `the floor is painted densely (${floorRec.state.fills} fills)`);

  const ops = floorRec.state.ops;
  assert.ok(ops.some((o) => o.op === 'lighter'), 'the golden window light is added on top');
  assert.ok(ops.some((o) => o.op === 'multiply'), 'the ultramarine shadow is multiplied in');
  const goldenFills = ops.filter((o) => o.op === 'lighter' && colorNumbers(o.fill) && colorNumbers(o.fill)[0] > 200 && colorNumbers(o.fill)[1] > 150);
  assert.ok(goldenFills.length >= 40, `golden light slices (${goldenFills.length})`);
  // 光は窓際（西 = 小さい u）から始まり、十分な長さで床へ伸びる。
  assert.ok(Math.min(...goldenFills.map((o) => o.x)) < 0.1 * SAFEHOUSE_TEX.floor.w, 'light starts at the window wall');
  assert.ok(Math.max(...goldenFills.map((o) => o.x + o.w)) > 0.3 * SAFEHOUSE_TEX.floor.w, 'light reaches into the room');
  const ultramarine = ops.filter((o) => o.call === 'colorStop' && colorNumbers(o.color)
    && colorNumbers(o.color).length >= 3 && colorNumbers(o.color)[2] > colorNumbers(o.color)[0] + 15);
  assert.ok(ultramarine.length > 0, 'deep blue-violet shadows are multiplied in');
  assert.ok(ultramarine.every((o) => typeof o.pos === 'number' && o.pos >= 0 && o.pos <= 1), 'gradient stops are in range');
  // 窓光の裾が開く（帯の遠方ほど、より高く＝幅広く塗られている）。
  const heights = goldenFills.map((o) => o.h);
  assert.ok(Math.max(...heights) > Math.min(...heights) * 1.5, 'the light patch fans out toward the blackboard');

  // 壁: 漆喰・黒板・木枠・掲示物が 4 象限に描かれる。
  const wallRec = makeRecordingCanvas();
  const wallTex = createSafehouseWallAtlas(T, { createCanvas: wallRec.createCanvas });
  assert.ok(wallTex && wallTex.isTexture, 'wall atlas is a real CanvasTexture');
  assert.equal(wallRec.state.canvas.width, SAFEHOUSE_TEX.wall.w);
  const wallRect = (slot) => wallRec.state.ops.find((o) => o.call === 'fillRect' && Math.abs(o.x - slot.u * SAFEHOUSE_TEX.wall.w) < 1.5 && Math.abs(o.y - (1 - slot.v - slot.sv) * SAFEHOUSE_TEX.wall.h) < 1.5);
  assert.ok(wallRect(SAFEHOUSE_ATLAS.wall), 'the plaster wall slot is painted');
  assert.ok(wallRect(SAFEHOUSE_ATLAS.board), 'the chalkboard slot is painted');
  assert.ok(wallRect(SAFEHOUSE_ATLAS.wood), 'the wood frame slot is painted');
  assert.ok(wallRect(SAFEHOUSE_ATLAS.notice), 'the notice board slot is painted');
  // 黒板は深い黒板緑で塗られている（明らかに壁の漆喰より暗い）。
  const boardPaint = wallRec.state.ops.find((o) => o.call === 'fillRect' && colorNumbers(o.fill) && Math.abs(o.x - SAFEHOUSE_ATLAS.board.u * SAFEHOUSE_TEX.wall.w) < 1.5 && Math.abs(o.y - (1 - SAFEHOUSE_ATLAS.board.v - SAFEHOUSE_ATLAS.board.sv) * SAFEHOUSE_TEX.wall.h) < 1.5);
  const bc = colorNumbers(boardPaint.fill);
  assert.ok(bc[1] > bc[0] && bc[1] > bc[2], `the board is green (${boardPaint.fill})`);
  assert.ok(bc[1] < 90, 'the board is a deep, dark green');
  assert.ok(wallRec.state.ops.filter((o) => o.call === 'makeGradient').length > 0, 'plaster grain uses gradients');

  // 家具: 机の木目・座面・スチール・物資箱の 4 タイル。
  const furnRec = makeRecordingCanvas();
  const furnTex = createSafehouseFurnitureAtlas(T, { createCanvas: furnRec.createCanvas });
  assert.ok(furnTex && furnTex.isTexture, 'furniture atlas is a real CanvasTexture');
  assert.equal(furnRec.state.canvas.width, SAFEHOUSE_TEX.furniture.w);
  const tiles = Object.values(SAFEHOUSE_FURNITURE_TILES);
  for (const index of tiles) {
    const ox = (index % 2) * SAFEHOUSE_TEX.furniture.w / 2, oy = Math.floor(index / 2) * SAFEHOUSE_TEX.furniture.h / 2;
    assert.ok(furnRec.state.ops.some((o) => o.call === 'fillRect' && Math.abs(o.x - ox) < 1.5 && Math.abs(o.y - oy) < 1.5),
      `furniture tile ${index} is painted`);
  }
  // スチールのタイルは青灰（青が赤より強い塗りが、その象限に必ずある）。
  const steelIndex = SAFEHOUSE_FURNITURE_TILES.steel;
  const sx0 = (steelIndex % 2) * SAFEHOUSE_TEX.furniture.w / 2;
  const sy0 = Math.floor(steelIndex / 2) * SAFEHOUSE_TEX.furniture.h / 2;
  const steelFills = furnRec.state.ops.filter((o) => o.call === 'fillRect'
    && o.x >= sx0 - 1 && o.x < sx0 + SAFEHOUSE_TEX.furniture.w / 2 && o.y >= sy0 - 1 && o.y < sy0 + SAFEHOUSE_TEX.furniture.h / 2
    && colorNumbers(o.fill) && colorNumbers(o.fill).length >= 3);
  assert.ok(steelFills.length > 0, 'the steel tile is painted with solid colours');
  const blueGrey = steelFills.filter((o) => { const c = colorNumbers(o.fill); return c[2] >= c[0] && c[1] >= c[0]; });
  assert.ok(blueGrey.length > 0, 'the locker steel leans blue-grey');

  // three の CanvasTexture は dispose できる（実テクスチャの解放を確認）。
  let disposed = 0;
  for (const tex of [floorTex, wallTex, furnTex]) {
    tex.addEventListener('dispose', () => disposed++);
    tex.dispose();
  }
  assert.equal(disposed, 3, 'all three textures release on dispose');
});

test('the window vista loads an image texture and falls back to the painted sky', () => {
  const uniforms = { uVista: { value: null }, uVistaMix: { value: 0 } };
  assert.equal(SAFEHOUSE_VISTA_URL.endsWith('safehouse_window_vista.webp'), true);

  // TextureLoader が無い / document が無い Node では「読み込まない」を返すだけ。
  const skipped = loadSafehouseWindowVista(null, uniforms);
  assert.equal(skipped.status, 'skipped');
  assert.equal(uniforms.uVistaMix.value, 0, 'the painted sky stays');

  // 実ブラウザ相当: loader が画像を返したら uniform に差し替え、ミックスを上げる。
  const FakeT = {
    TextureLoader: class {
      setCrossOrigin() { return this; }
      load(url, onLoad) { onLoad({ isTexture: true, dispose() {} }); }
    },
    SRGBColorSpace: 'srgb',
  };
  const live = { uVista: { value: null }, uVistaMix: { value: 0 } };
  const loader = {
    setCrossOrigin() { return this; },
    load(url, onLoad) { onLoad({ isTexture: true, dispose() {} }); },
  };
  FakeT.TextureLoader = function TextureLoader() { return loader; };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {} });
  try {
    const result = loadSafehouseWindowVista(FakeT, live);
    assert.equal(result.status, 'ready', 'the vista texture loaded');
    assert.ok(live.uVista.value && live.uVista.value.isTexture);
    assert.equal(live.uVistaMix.value, 1, 'the painted sky crossfades to the real photo');

    // 読み込み失敗は fallback で、絵はそのまま（ミックスは 0 のまま）。
    const failing = {
      setCrossOrigin() { return this; },
      load(url, onLoad, onProgress, onError) { onError(new Error('404')); },
    };
    const brokenT = { TextureLoader: function TextureLoader() { return failing; }, SRGBColorSpace: 'srgb' };
    const brokenU = { uVista: { value: null }, uVistaMix: { value: 0 } };
    const miss = loadSafehouseWindowVista(brokenT, brokenU);
    assert.equal(miss.status, 'fallback');
    assert.equal(brokenU.uVistaMix.value, 0);
    assert.equal(brokenU.uVista.value, null);
  } finally {
    delete globalThis.document;
  }
});

test('the room paints its textures, bakes the floor light and releases everything on dispose', () => {
  const rec = makeRecordingCanvas();
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const room = createSafehouseClassroom(T, scene, plan, { hour: 17, createCanvas: rec.createCanvas, pixelRatio: 2 });
  const disposed = new Set();
  try {
    // 3 枚の手描きテクスチャが meshes に貼られ、公開されている。
    assert.equal(room.textures.length, 3, 'floor, wall atlas and furniture atlas');
    assert.equal(room.getState().textureCount, 3);
    const floor = room.meshes.find((m) => m.name === 'safehouse_floor');
    const shell = room.meshes.find((m) => m.name === 'safehouse_shell');
    const furniture = room.meshes.find((m) => m.isInstancedMesh);
    assert.ok(floor.material.map && floor.material.map.isTexture, 'the floor carries the baked light map');
    assert.ok(shell.material.map && shell.material.map.isTexture, 'the walls carry the plaster/board atlas');
    assert.ok(furniture.material.map && furniture.material.map.isTexture, 'the furniture carries the wood/steel atlas');

    // テクスチャはすべて dispose で解放される（mesh.material.map 経由と明示の双方で消える）。
    for (const tex of room.textures) tex.addEventListener('dispose', () => disposed.add(tex));
    room.dispose();
    assert.equal(disposed.size, 3, 'all hand-painted textures are released');
    assert.equal(room.getState().textureCount, 0);
    assert.equal(scene.children.length, 0);
  } finally {
    room.dispose();
  }

  // 窓外アセットは Node では読まれず、黄金グラデ＋逆光葉のまま（板が白飛びしない）。
  assert.equal(room.uniforms.uVista.value, null);
  assert.equal(room.uniforms.uVistaMix.value, 0);
});

test('the curtains drape and let the sunset glow through', () => {
  const scene = new T.Scene();
  const room = createSafehouseClassroom(T, scene, planSafehouseClassroom({ terrain: flatTerrain(0) }), { hour: 17 });
  try {
    const curtains = room.meshes.find((m) => m.name === 'safehouse_curtains');
    assert.ok(curtains && curtains.material.isShaderMaterial);
    const u = curtains.material.uniforms;
    assert.ok(u.uRose, 'the rose-violet cloth tone is exposed');
    assert.ok(u.uWarm, 'the backlit gold is exposed');
    assert.equal(u.uDrape.value, 1, 'vertical folds are enabled');
    const frag = curtains.material.fragmentShader;
    assert.ok(frag.includes('drape'), 'the shader builds fold stripes');
    assert.ok(frag.includes('backlit'), 'the sunset glows through the cloth');
    assert.ok(/sin\(\s*folds/.test(frag), 'the folds are a sine of the u coordinate');
    // 紫〜薔薇の布色は青＞赤寄り、裏透けの黄金は赤＞青（補色対比）。
    const rose = u.uRose.value, warm = u.uWarm.value;
    assert.ok(rose.b > rose.g, 'the shaded cloth is violet');
    assert.ok(warm.r > warm.b, 'the backlit cloth is golden');
    // 半透明・加算ではない（布は正しい alpha 合成）。
    assert.equal(curtains.material.transparent, true);
    assert.equal(curtains.material.depthWrite, false);
  } finally {
    room.dispose();
  }
});

test('the lanterns are grounded on furniture with a warm flame core', () => {
  const scene = new T.Scene();
  const plan = planSafehouseClassroom({ terrain: flatTerrain(0) });
  const room = createSafehouseClassroom(T, scene, plan, { hour: 19 });
  try {
    const furniture = room.meshes.find((m) => m.isInstancedMesh);
    // インスタンスのうち、物資箱の蓋・机天板の高さに座るランタン筐体（scale.y ≈ 0.38）を数える。
    const dummy = new T.Object3D();
    let grounded = 0;
    for (let i = 0; i < furniture.count; i++) {
      furniture.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      if (Math.abs(dummy.scale.y - 0.38) < 1e-6) {
        assert.ok(dummy.position.y < plan.y + 1.4, 'lantern body is at furniture height');
        assert.ok(dummy.position.y > plan.y + 0.6, 'and above the floor');
        grounded++;
      }
    }
    assert.equal(grounded, plan.lanterns.length, 'every lantern is built as a grounded body');
    // ランタン光の点は筐体のすぐ上（炎の位置）。
    const glow = room.meshes.find((m) => m.name === 'safehouse_lantern_glow');
    const pos = glow.geometry.attributes.position;
    plan.lanterns.forEach((l, i) => {
      assert.ok(Math.abs(pos.getX(i) - l.x) < 1e-6);
      assert.ok(Math.abs(pos.getY(i) - (l.y + 0.26)) < 1e-6, 'the glow sits just above the base');
    });
  } finally {
    room.dispose();
  }
});

// ── 6. Golden Reference 忠実移植（群青リフト・西窓リム・inBeam の埃・actor 共有）──

test('the golden rim shader lifts shadows to ultramarine and rims the west windows', () => {
  const scene = new T.Scene();
  const room = createSafehouseClassroom(T, scene, planSafehouseClassroom({ terrain: flatTerrain(0) }));
  try {
    const shell = room.meshes.find((m) => m.name === 'safehouse_shell');
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.standard.vertexShader,
      fragmentShader: T.ShaderLib.standard.fragmentShader,
    };
    shell.material.onBeforeCompile(shader, null);
    const frag = shader.fragmentShader;
    // 暗部を深い群青へ持ち上げる式（luma しきい値 0.04..0.42）。
    assert.ok(frag.includes('vec3(0.299, 0.587, 0.114)'), 'luma weights match the reference');
    assert.ok(frag.includes('smoothstep(0.04, 0.42, snLuma)'), 'shadow mask is 0.04..0.42');
    assert.ok(frag.includes('uIndigoColor * 0.26 * uIndigoStrength'), 'indigo lift is 0.26 * strength');
    assert.ok(frag.includes('snShadowMask * 0.85 * uSafehouseBlend'), 'lift is gated by the blend');
    // 西窓を向くエッジへの黄金フレネルリム。
    assert.ok(frag.includes('smoothstep(-0.35, 0.75, dot(snN, normalize(uWindowDir)))'), 'window-facing mask');
    assert.ok(frag.includes('pow(1.0 - max(dot(snN, snV), 0.0), 3.0)'), 'fresnel exponent 3');
    assert.ok(frag.includes('pow(max(dot(-snV, normalize(uSunDir)), 0.0), 1.8) * 0.55 + 0.45'), 'back-sun term');
    assert.ok(frag.includes('smoothstep(uWinX1, uWinX0, vSnPos.x)'), 'window proximity uses x0/x1');
    // uniform が公開され、群青は #272b6b。
    assert.ok(shader.uniforms.uIndigoColor && shader.uniforms.uWindowDir, 'uniforms are bound');
    assert.equal(room.uniforms.uIndigoColor.value.getHex(), 0x272b6b, 'indigo is the deep ultramarine');
    // 床・壁とも黄金リムを共有する。
    const floor = room.meshes.find((m) => m.name === 'safehouse_floor');
    assert.match(String(floor.material.customProgramCacheKey()), /zr-safehouse-rim-v3/);
  } finally {
    room.dispose();
  }
});

test('the dust motes only glow inside the west-window beam', () => {
  const scene = new T.Scene();
  const room = createSafehouseClassroom(T, scene, planSafehouseClassroom({ terrain: flatTerrain(0) }));
  try {
    const dust = room.meshes.find((m) => m.name === 'safehouse_dust');
    const frag = dust.material.fragmentShader;
    const vert = dust.material.vertexShader;
    assert.ok(vert.includes('inBeam'), 'the beam mask is computed in the vertex shader');
    assert.ok(vert.includes('0.25 + inBeam * 1.45'), 'beam motes glow bright like the reference');
    assert.ok(vert.includes('clamp((14.0 + inBeam * 10.0)'), 'point size is clamped, no giant snowballs');
    assert.ok(frag.includes('0.05 + vBeam * 0.85'), 'motes outside the beam fade to near-invisible');
    assert.ok(dust.material.uniforms.uBeamTop && dust.material.uniforms.uWinX0, 'beam uniforms are exposed');
  } finally {
    room.dispose();
  }
});

test('the safehouse publishes a shared actor light that is zero outdoors', () => {
  const scene = new T.Scene();
  const room = createSafehouseClassroom(T, scene, planSafehouseClassroom({ terrain: flatTerrain(0) }));
  try {
    assert.equal(SAFEHOUSE_ACTOR_LIGHT.blend.value, 0, 'actors are untouched outdoors');
    const inside = { x: room.plan.bounds.cx, z: room.plan.bounds.cz };
    for (let i = 0; i < 50; i++) room.update(1 / 60, { hour: 17 }, inside, null);
    assert.ok(SAFEHOUSE_ACTOR_LIGHT.blend.value > 0.99, 'blend rises indoors');
    assert.equal(SAFEHOUSE_ACTOR_LIGHT.winX0.value, room.plan.bounds.x0, 'window x0 is shared');
    assert.ok(Array.isArray(SAFEHOUSE_ACTOR_LIGHT.rimColor.value), 'rim colour is a vec3 tuple');

    const outside = { x: room.plan.bounds.cx, z: room.plan.bounds.z0 - 8 };
    for (let i = 0; i < 30; i++) room.update(1 / 60, { hour: 17 }, outside, null);
    assert.equal(SAFEHOUSE_ACTOR_LIGHT.blend.value, 0, 'and drops back to zero outdoors');
  } finally {
    room.dispose();
  }
});
