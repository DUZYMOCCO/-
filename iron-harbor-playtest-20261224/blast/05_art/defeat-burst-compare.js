// 非公開試作（撃破の瞬間の見た目だけ・独立比較プレビュー用・本編未接続）
//
// 既存の演出・美術・衝突・回収・ステージ・設定・公開版には触れない新規ファイル。
// 参照元の表示コード（D:/ih-muse-publish-1224/repo/iron-harbor の読み取りのみ）:
//   integration/debris.js      … 小型撃破の3D破片（共有28枠・1回14粒・寿命1.45秒）
//   integration/cannon-ink.js  … 画面2Dの着弾表現（同時16件・0.80秒）
//   integration/adventure.js   … 'drop' / 'ram_shatter' の小型個体だけが発生源
// ここでは「旧演出の再現（原本の切り出しではない）」と「B案」を独立に持つ。
// 再現できたのは数値・色・上限・時間・発生位置の範囲で、実画面の切り出しではない。
//
// B案の考え方（新規美術・テクスチャ・追加ライト・音・全画面フラッシュなし）:
//   1. 殻の内側の一瞬の小さな閃光（0.10秒・最大半径0.16。巨大な発光球にしない）
//   2. 敵の材質色（既存 finish の青・殻・鋼・縁・酸化物）の小さな破片6粒
//   3. 低い煙4粒と残火3粒へ連続（煙は低く、残火は短命）
//   1回の撃破で合計14粒（既存の1回14粒と同じ）、同時保持は既存の共有28枠を上限にする。
//   イベントIDで重複を抑え、退避→復帰（再進入）では再バーストしない。
//   粒子はすべて既存 finish の色だけを使い、乱数は敵ID＋イベントIDの固定シード。
//   プレビューの形状は仮の手続き形状で、本番の新規美術は Astra の担当。
import {finish} from './limpet-art-study.js';

const TAU = Math.PI * 2;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}
function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}
function mix(a, b, t) {
  return a + (b - a) * t;
}
function randIn(rng, range) {
  return range[0] + rng() * (range[1] - range[0]);
}
function seedFrom(key) {
  let h = 2166136261;
  const text = String(key);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

// ── 参照元から特定した既存仕様（値は参照コードのまま） ──────────────────
export const REFERENCE_SOURCE = '<reference-only> D:/ih-muse-publish-1224/repo/iron-harbor';

export const OLD_DEBRIS = Object.freeze({
  cap: 28,
  perBurst: 14,
  fragmentsPerBurst: 9,
  sparksPerBurst: 5,
  lifetime: 1.45,
  fragmentLife: Object.freeze([0.97, 1.45]),
  sparkLife: Object.freeze([0.38, 0.58]),
  gravity: 20,
  spawnRadius: 0.3,
  heightNormal: 0.70,
  heightCrushed: 0.34,
  material: Object.freeze({roughness: 0.63, metalness: 0.33, emissive: 0x221908, emissiveIntensity: 0.28}),
  skipperPalette: Object.freeze([0x79806d, 0x3f4f51, 0xaeb3a4]),
  otherPalette: Object.freeze([0x61716c, 0x8b6150, 0xa6ae9b]),
  sparkColors: Object.freeze([0xffbd67, 0xffe8bf]),
});

export const OLD_INK = Object.freeze({
  jobCap: 16,
  impactLife: 0.80,
  starUntil: 0.20,
  fireOuterUntil: 0.50,
  fireUntil: 0.46,
  sparkLinesUntil: 0.63,
  smokeUntil: 0.80,
  smokeStamps: 6,
  fireStamps: 3,
  sparkLines: 7,
  baseRatio: 0.087,
  baseMin: 24,
  baseMax: 51,
  enemyScale: 1.34,
  plainScale: 1.02,
  starColors: Object.freeze(['#b44822', '#ffbb45', '#fffbd3']),
  fireStops: Object.freeze(['#fff9b5', '#ffc459', '#f06e2add', '#bd372500']),
  smokeStops: Object.freeze(['#a49882d6', '#7b746bd5', '#464448bd', '#3d3c4300']),
  sparkLineColors: Object.freeze(['#ffd076', '#6a402e']),
});

export const REFERENCE_SPEC = Object.freeze({
  trigger: "adventure.js: drop / ram_shatter の small 個体だけ（射撃撃破は着弾到着まで土煙を待つ）",
  smallEnemyEye: 1.25,
  debrisSpawn: 'enemy.x/z + 半径0.3の円、高さ=heightAt+0.70+lift（踏み潰しは+0.34）',
  inkSpawn: '射撃の着弾点（小型は heightAt+lift+eye=+1.25）を画面へ投影した位置',
  debris: OLD_DEBRIS,
  ink: OLD_INK,
});

// ── B案の仕様（既存予算を超えない） ────────────────────────────────
export const B_CAP = 28;
export const B_PER_BURST = 14;
export const B_EVENT_MEMORY = 32;

export const B_COUNTS = Object.freeze({flash: 1, fragment: 6, ember: 3, smoke: 4});
export const B_KINDS = Object.freeze(['flash', 'fragment', 'ember', 'smoke']);

export const B_DELAYS = Object.freeze({flash: 0, fragment: 0.035, ember: 0.08, smoke: 0.12});
export const B_FLASH_LIFE = 0.10;
export const B_FRAGMENT_LIFE = Object.freeze([0.55, 0.88]);
export const B_EMBER_LIFE = Object.freeze([0.28, 0.52]);
export const B_SMOKE_LIFE = Object.freeze([0.55, 0.95]);

export const B_TOTAL_LIFE = Object.freeze({
  flash: B_FLASH_LIFE,
  fragment: B_DELAYS.fragment + B_FRAGMENT_LIFE[1],
  ember: B_DELAYS.ember + B_EMBER_LIFE[1],
  smoke: B_DELAYS.smoke + B_SMOKE_LIFE[1],
  max: Math.max(
    B_FLASH_LIFE,
    B_DELAYS.fragment + B_FRAGMENT_LIFE[1],
    B_DELAYS.ember + B_EMBER_LIFE[1],
    B_DELAYS.smoke + B_SMOKE_LIFE[1],
  ),
});

export const B_FLASH = Object.freeze({
  centerY: 0.47,
  radius: 0.16,
  startRadius: 0.06,
});

export const B_FRAGMENT_RADIUS = Object.freeze([0.07, 0.13]);
export const B_EMBER_RADIUS = Object.freeze([0.026, 0.048]);
export const B_SMOKE_RADIUS = Object.freeze([0.14, 0.20]);
export const B_SMOKE_GROWTH = Object.freeze([0.34, 0.46]);

export const B_FRAGMENT_GRAVITY = 10;
export const B_EMBER_GRAVITY = 4;

// 既存 finish の色だけを使う（新しい色値は定義しない）。
export const B_FRAGMENT_COLORS = Object.freeze([
  finish.blue[0], finish.hull[0], finish.steel[0], finish.edge[0], finish.oxide[0],
]);
export const B_SMOKE_COLORS = Object.freeze([finish.void[0], finish.dark[0]]);
export const B_EMBER_COLORS = Object.freeze([finish.amber[0], finish.oxide[0]]);
export const B_FLASH_COLOR = finish.bulb[0];

// 既存の display cap をそのまま使うための宣言（テストで照合）。
export const B_BUDGET = Object.freeze({
  poolCap: B_CAP,
  perBurst: B_PER_BURST,
  counts: B_COUNTS,
  totalLife: B_TOTAL_LIFE.max,
  maxFlashRadius: B_FLASH.radius,
  maxFlashLife: B_FLASH_LIFE,
  noLights: true,
  noFullscreenFlash: true,
  singleActiveVariantInPreview: true,
});

// ── 旧演出の再現（原本の切り出しではなく、参照値からの再構成） ────────────
export function oldInkFrame(age, enemy = true) {
  const t = age / OLD_INK.impactLife;
  return {
    visible: Number.isFinite(age) && age >= 0 && age <= OLD_INK.impactLife,
    t: clamp(t, 0, 1),
    star: age >= 0 && age < OLD_INK.starUntil,
    smoke: age >= 0 && age < OLD_INK.smokeUntil,
    fireOuter: age >= 0 && age < OLD_INK.fireOuterUntil,
    fireCore: age >= 0 && age < OLD_INK.fireUntil,
    sparkLines: age >= 0 && age < OLD_INK.sparkLinesUntil,
    scale: enemy ? OLD_INK.enemyScale : OLD_INK.plainScale,
  };
}

// 旧 debris.js の createDebris と同じ手順の純粋モデル（Three 非依存）。
export function createOldDebrisRepro({heightAt = () => 0} = {}) {
  const cap = OLD_DEBRIS.cap;
  let pool = [];
  let bursts = 0;
  let peak = 0;

  function burst(enemy, dx, dz, crush = false) {
    if (enemy?.size !== 'small') return false;
    const next = seedFrom(`${enemy.id}:${bursts++}`);
    const d = Math.hypot(dx, dz);
    const ux = d > 0.01 ? dx / d : 0;
    const uz = d > 0.01 ? dz / d : -1;
    const palette = enemy.kind === 'skipper' ? OLD_DEBRIS.skipperPalette : OLD_DEBRIS.otherPalette;
    for (let i = 0; i < OLD_DEBRIS.perBurst; i++) {
      if (pool.length >= cap) pool.shift();
      const phase = (i / OLD_DEBRIS.perBurst + next() * 0.055) * TAU;
      const spread = 3 + next() * 5;
      const spark = i >= OLD_DEBRIS.fragmentsPerBurst;
      pool.push({
        x: enemy.x + OLD_DEBRIS.spawnRadius * Math.cos(phase),
        y: heightAt(enemy.x, enemy.z) + (crush ? OLD_DEBRIS.heightCrushed : OLD_DEBRIS.heightNormal) + (enemy.lift || 0),
        z: enemy.z + OLD_DEBRIS.spawnRadius * Math.sin(phase),
        vx: ux * (crush ? 5.5 : 3.3) + Math.cos(phase) * spread,
        vz: uz * (crush ? 5.5 : 3.3) + Math.sin(phase) * spread,
        vy: (2.6 + next() * 5.9) * (crush ? 0.63 : 1),
        rx: next() * 6.28, ry: next() * 6.28, rz: next() * 6.28,
        spin: 3 + next() * 9,
        age: 0,
        life: spark
          ? OLD_DEBRIS.sparkLife[0] + next() * (OLD_DEBRIS.sparkLife[1] - OLD_DEBRIS.sparkLife[0])
          : OLD_DEBRIS.fragmentLife[0] + next() * (OLD_DEBRIS.fragmentLife[1] - OLD_DEBRIS.fragmentLife[0]),
        radius: spark ? 0.055 + next() * 0.035 : 0.22 + next() * 0.20,
        spark,
        tint: spark
          ? (i % 2 ? OLD_DEBRIS.sparkColors[0] : OLD_DEBRIS.sparkColors[1])
          : palette[i % palette.length],
      });
    }
    peak = Math.max(peak, pool.length);
    return true;
  }

  function update(rawDt) {
    if (!pool.length) return 0;
    const dt = clamp(finiteOr(rawDt, 0), 0, 0.17);
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vy -= OLD_DEBRIS.gravity * dt;
      p.y += p.vy * dt;
      const remaining = clamp((p.life - p.age) / 0.31, 0, 1);
      const r = p.radius * Math.sqrt(remaining);
      const floor = heightAt(p.x, p.z) + r * 0.35;
      if (p.y < floor) {
        p.y = floor;
        p.vy = p.vy < -0.9 ? -p.vy * 0.33 : 0;
        p.vx *= 0.63;
        p.vz *= 0.63;
      }
      p.renderRadius = r;
      pool[n++] = p;
    }
    pool.length = n;
    return n;
  }

  function state() {
    return {active: pool.length, peak, bursts, pool: pool.map((p) => ({...p}))};
  }
  function clear() {
    const cleared = pool.length;
    pool.length = 0;
    return cleared;
  }

  return {burst, update, state, clear};
}

// 旧 cannon-ink.js の impact() と同じ時間・色・上限の2D再現（DOM は draw 時だけ）。
export function createOldInkRepro() {
  let fireTile = null;
  let smokeTile = null;
  function makeTile(fire) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const g = tile.getContext('2d');
    const bulbs = [[0, 0, 25], [-15, 4, 17], [10, -13, 18], [16, 8, 14], [-8, -16, 14], [4, 18, 15]];
    for (const [x, y, r] of bulbs) {
      const q = g.createRadialGradient(46 + x - r * 0.22, 45 + y - r * 0.27, 1, 48 + x, 48 + y, r);
      if (fire) {
        [0, 0.36, 0.70, 1].forEach((offset, index) => q.addColorStop(offset, OLD_INK.fireStops[index]));
      } else {
        [0, 0.45, 0.82, 1].forEach((offset, index) => q.addColorStop(offset, OLD_INK.smokeStops[index]));
      }
      g.fillStyle = q;
      g.fillRect(47 + x - r, 47 + y - r, 2 * r + 2, 2 * r + 2);
    }
    return tile;
  }
  function ensureTiles() {
    if (fireTile) return;
    fireTile = makeTile(true);
    smokeTile = makeTile(false);
  }
  function stamp(g, image, x, y, r, alpha, angle = 0) {
    if (r < 0.25 || alpha <= 0) return;
    g.save();
    g.globalAlpha = clamp(alpha, 0, 1);
    g.translate(x, y);
    g.rotate(angle);
    g.drawImage(image, -r, -r, r * 2, r * 2);
    g.restore();
  }
  function star(g, x, y, r, rot) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    for (const [s, col] of [[1, OLD_INK.starColors[0]], [0.83, OLD_INK.starColors[1]], [0.53, OLD_INK.starColors[2]]]) {
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = i * TAU / 16;
        const n = s * r * (i % 2 ? 0.29 : (0.74 + Math.cos(i * 1.7) * 0.26));
        const X = Math.cos(a) * n;
        const Y = Math.sin(a) * n;
        if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
      }
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
    g.restore();
  }
  function draw(g, w, h, point, age, seed = 0, enemy = true) {
    const frame = oldInkFrame(age, enemy);
    if (!frame.visible || !g || !point) return false;
    ensureTiles();
    const base = clamp(Math.min(w, h) * OLD_INK.baseRatio, OLD_INK.baseMin, OLD_INK.baseMax);
    const sz = base * frame.scale;
    const t = frame.t;
    const fade = Math.min(1, (1 - t) * 2.1);
    for (let i = 0; i < OLD_INK.smokeStamps; i++) {
      const a = (i / OLD_INK.smokeStamps + seed * 0.3) * TAU;
      const off = sz * (0.18 + 0.81 * t);
      const x = point.x + Math.cos(a) * off;
      const y = point.y + Math.sin(a) * off * 0.61 - sz * t * 0.64;
      stamp(g, smokeTile, x, y, sz * (0.24 + 0.70 * Math.sqrt(t)), fade * 0.92, a * 0.72 + t * 0.48);
      if (frame.fireOuter && i % 2 === 0) {
        stamp(g, fireTile, x, y, sz * (0.32 + 0.50 * Math.sin(t * 5.1)), Math.min(1, (0.50 - t) * 3.8), a + t);
      }
    }
    if (frame.fireCore) {
      stamp(g, fireTile, point.x, point.y - sz * 0.32 * t, sz * (0.55 + 0.33 * Math.sqrt(t)), Math.min(0.92, (0.46 - t) * 3.4), seed);
    }
    if (frame.star) {
      star(g, point.x, point.y, sz * (0.83 + Math.sin(t * 11) * 0.62), seed * TAU);
    }
    if (frame.sparkLines) {
      g.lineCap = 'round';
      for (let i = 0; i < OLD_INK.sparkLines; i++) {
        const a = (i / OLD_INK.sparkLines + seed) * TAU + 0.08 * Math.sin(i);
        const rad = (0.43 + 2 * t) * sz;
        const rr = rad + sz * 0.23 * (1 - t);
        g.beginPath();
        g.moveTo(point.x + Math.cos(a) * rad, point.y + Math.sin(a) * rad * 0.74 + 14 * t * t);
        g.lineTo(point.x + Math.cos(a) * rr, point.y + Math.sin(a) * rr * 0.74 + 14 * t * t);
        g.lineWidth = Math.max(1, 2.5 * (1 - t));
        g.strokeStyle = OLD_INK.sparkLineColors[i % OLD_INK.sparkLineColors.length];
        g.globalAlpha = 1 - t;
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    return true;
  }
  function clear(g, w, h) {
    if (g) g.clearRect(0, 0, w, h);
  }
  function dispose() {
    fireTile = null;
    smokeTile = null;
  }
  return {draw, clear, dispose};
}

// ── イベントゲート（再送・再進入で再発させない） ──────────────────────
export function createDefeatEventGate({memory = B_EVENT_MEMORY} = {}) {
  const order = [];
  const set = new Set();
  let reentries = 0;
  let lastId = null;
  function accept(eventId) {
    if (eventId === null || eventId === undefined || eventId === '') {
      return {ok: false, reason: 'missing-event'};
    }
    if (set.has(eventId)) return {ok: false, reason: 'duplicate'};
    order.push(eventId);
    set.add(eventId);
    lastId = eventId;
    while (order.length > memory) set.delete(order.shift());
    return {ok: true};
  }
  function reenter() {
    reentries += 1;
    return {reentries, lastId, accepted: order.length};
  }
  function state() {
    return {seen: order.slice(), reentries, lastId};
  }
  return {accept, reenter, state};
}

// ── B案の純粋モデル ─────────────────────────────────────────────
export function createBDefeatBurstModel(options = {}) {
  const heightAt = options.heightAt ?? (() => 0);
  const cap = options.cap ?? B_CAP;
  const memory = options.eventMemory ?? B_EVENT_MEMORY;
  const seen = [];
  const seenSet = new Set();
  const pool = [];
  let bursts = 0;
  let emitted = 0;
  let peak = 0;
  let trims = 0;
  let reentries = 0;
  let suspended = false;
  const emittedByKind = {flash: 0, fragment: 0, ember: 0, smoke: 0};

  function remember(eventId) {
    seen.push(eventId);
    seenSet.add(eventId);
    while (seen.length > memory) seenSet.delete(seen.shift());
  }
  function add(particle) {
    if (pool.length >= cap) {
      pool.shift();
      trims += 1;
    }
    pool.push(particle);
  }
  function trigger(spec = {}) {
    const {
      eventId = null,
      enemyId = 'limpet',
      size = 'small',
      kind = 'limpet',
      x = 0,
      z = 0,
      lift = 0,
      crush = false,
    } = spec;
    if (suspended) return {triggered: false, reason: 'suspended'};
    if (!eventId) return {triggered: false, reason: 'missing-event'};
    if (seenSet.has(eventId)) return {triggered: false, reason: 'duplicate'};
    if (size !== 'small') return {triggered: false, reason: 'not-small'};
    remember(eventId);
    const ground = finiteOr(heightAt(x, z), 0);
    const rng = seedFrom(`${enemyId}:${eventId}`);
    const baseY = ground + (crush ? OLD_DEBRIS.heightCrushed : OLD_DEBRIS.heightNormal) + finiteOr(lift, 0);

    // 1. 殻の内側の一瞬の小さな閃光（1粒）。
    add({
      kind: 'flash', delay: B_DELAYS.flash, life: B_FLASH_LIFE,
      x, y: ground + B_FLASH.centerY, z,
      vx: 0, vy: 0, vz: 0, gravity: 0,
      radius0: B_FLASH.startRadius, radius1: B_FLASH.radius,
      tint: B_FLASH_COLOR, rx: 0, ry: rng() * TAU, rz: 0, spin: 0,
      age: -B_DELAYS.flash,
    });
    // 2. 敵の材質色の破片（6粒）。低い放物線で殻の外へ散る。
    for (let i = 0; i < B_COUNTS.fragment; i++) {
      const a = (i / B_COUNTS.fragment + rng() * 0.24) * TAU;
      const r = 0.38 + rng() * 0.34;
      const tint = B_FRAGMENT_COLORS[(i + Math.floor(rng() * B_FRAGMENT_COLORS.length)) % B_FRAGMENT_COLORS.length];
      add({
        kind: 'fragment', delay: B_DELAYS.fragment, life: randIn(rng, B_FRAGMENT_LIFE),
        x: x + Math.cos(a) * r, y: ground + 0.34 + rng() * 0.14, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * (1.2 + rng() * 1.1),
        vz: Math.sin(a) * (1.2 + rng() * 1.1),
        vy: 0.9 + rng() * 1.0,
        gravity: B_FRAGMENT_GRAVITY,
        radius0: randIn(rng, B_FRAGMENT_RADIUS), radius1: 0,
        tint, rx: rng() * 6.28, ry: rng() * 6.28, rz: rng() * 6.28,
        spin: 2.5 + rng() * 6.5,
        age: -B_DELAYS.fragment,
      });
    }
    // 3. 低い残火（3粒）。短命で低く落ちる。
    for (let i = 0; i < B_COUNTS.ember; i++) {
      const a = (i / B_COUNTS.ember + 0.2 + rng() * 0.25) * TAU;
      const r = 0.34 + rng() * 0.38;
      add({
        kind: 'ember', delay: B_DELAYS.ember, life: randIn(rng, B_EMBER_LIFE),
        x: x + Math.cos(a) * r, y: ground + 0.22 + rng() * 0.12, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.55 + rng() * 0.55),
        vz: Math.sin(a) * (0.55 + rng() * 0.55),
        vy: 0.45 + rng() * 0.55,
        gravity: B_EMBER_GRAVITY,
        radius0: randIn(rng, B_EMBER_RADIUS), radius1: 0,
        tint: B_EMBER_COLORS[(i + Math.floor(rng() * B_EMBER_COLORS.length)) % B_EMBER_COLORS.length],
        rx: rng() * 6.28, ry: rng() * 6.28, rz: rng() * 6.28,
        spin: 1.5 + rng() * 3.0,
        age: -B_DELAYS.ember,
      });
    }
    // 4. 低い煙（4粒）。上へ伸びず、横へ薄く広がって縮む。
    for (let i = 0; i < B_COUNTS.smoke; i++) {
      const a = (i / B_COUNTS.smoke + 0.1 + rng() * 0.22) * TAU;
      const r = 0.20 + rng() * 0.45;
      add({
        kind: 'smoke', delay: B_DELAYS.smoke, life: randIn(rng, B_SMOKE_LIFE),
        x: x + Math.cos(a) * r, y: ground + 0.18 + rng() * 0.08, z: z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.18 + rng() * 0.20),
        vz: Math.sin(a) * (0.18 + rng() * 0.20),
        vy: 0.12 + rng() * 0.10,
        gravity: 0,
        radius0: randIn(rng, B_SMOKE_RADIUS), radius1: randIn(rng, B_SMOKE_GROWTH),
        tint: B_SMOKE_COLORS[i % B_SMOKE_COLORS.length],
        rx: 0, ry: rng() * TAU, rz: 0, spin: 0.25 + rng() * 0.35,
        age: -B_DELAYS.smoke,
      });
    }
    bursts += 1;
    emitted += B_PER_BURST;
    for (const key of B_KINDS) emittedByKind[key] += B_COUNTS[key];
    peak = Math.max(peak, pool.length);
    return {triggered: true, emitted: B_PER_BURST, eventId};
  }

  function update(rawDt) {
    const dt = clamp(finiteOr(rawDt, 0), 0, 0.17);
    if (!(dt > 0)) return state();
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      p.age += dt;
      if (p.age < 0) {
        pool[n++] = p;
        continue;
      }
      if (p.age >= p.life) continue;
      if (p.kind === 'fragment' || p.kind === 'ember') {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const floor = finiteOr(heightAt(p.x, p.z), 0) + p.radius0 * 0.35;
        if (p.y < floor) {
          p.y = floor;
          p.vy = p.vy < -0.5 ? -p.vy * (p.kind === 'fragment' ? 0.28 : 0.22) : 0;
          p.vx *= 0.55;
          p.vz *= 0.55;
        }
      } else if (p.kind === 'smoke') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const drag = Math.exp(-1.25 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.vy *= Math.exp(-0.9 * dt);
      }
      pool[n++] = p;
    }
    pool.length = n;
    return state();
  }

  function activeParticles() {
    const out = [];
    for (const p of pool) {
      if (p.age < 0 || p.age >= p.life) continue;
      const progress = clamp(p.age / p.life, 0, 1);
      const remaining = 1 - progress;
      let radius;
      if (p.kind === 'flash') {
        radius = p.radius1 * Math.max(0, Math.sin(Math.PI * Math.min(1, progress * 1.1)));
      } else if (p.kind === 'fragment') {
        radius = p.radius0 * (0.18 + 0.82 * Math.sqrt(remaining)) * Math.min(1, remaining * 6);
      } else if (p.kind === 'ember') {
        radius = p.radius0 * (1 - progress * 0.55);
      } else {
        radius = mix(p.radius0, p.radius1, progress) * Math.min(1, remaining * 2.5);
      }
      out.push({...p, progress, remaining, radius});
    }
    return out;
  }

  function counts() {
    const result = {flash: 0, fragment: 0, ember: 0, smoke: 0, total: 0};
    for (const p of pool) {
      if (p.age >= 0 && p.age < p.life) {
        result[p.kind] += 1;
        result.total += 1;
      }
    }
    return result;
  }

  function state() {
    return {
      bursts,
      emitted,
      emittedByKind: {...emittedByKind},
      counts: counts(),
      pool: pool.length,
      pending: pool.filter((p) => p.age < 0).length,
      peak,
      trims,
      reentries,
      suspended,
      seenEventIds: seen.slice(),
    };
  }

  function leave() {
    if (suspended) return {suspended: false, cleared: 0, bursts, emitted, reentries};
    suspended = true;
    reentries += 1;
    const cleared = pool.length;
    pool.length = 0;
    return {suspended: true, cleared, bursts, emitted, reentries};
  }
  function enter() {
    if (!suspended) return {resumed: false, bursts, emitted, reentries};
    suspended = false;
    return {resumed: true, bursts, emitted, reentries};
  }
  function reenter() {
    leave();
    return enter();
  }
  function clear() {
    const cleared = pool.length;
    pool.length = 0;
    return cleared;
  }

  return {trigger, update, activeParticles, state, leave, enter, reenter, clear, heightAt};
}

export function bParticleSpec() {
  return {
    cap: B_CAP,
    perBurst: B_PER_BURST,
    counts: B_COUNTS,
    delays: B_DELAYS,
    life: {
      flash: B_FLASH_LIFE,
      fragment: B_FRAGMENT_LIFE,
      ember: B_EMBER_LIFE,
      smoke: B_SMOKE_LIFE,
    },
  };
}

export function createBDefeatBurst(T, scene, options = {}) {
  const heightAt = options.heightAt ?? (() => 0);
  const model = createBDefeatBurstModel({heightAt});
  const root = new T.Group();
  root.name = 'defeat-burst-b';
  root.userData.defeatBurst = 'b';
  scene.add(root);

  const flashGeo = new T.SphereGeometry(1, 8, 6);
  const flashMat = new T.MeshBasicMaterial({
    color: B_FLASH_COLOR, transparent: true, opacity: 0.95, depthWrite: false,
    blending: T.AdditiveBlending, toneMapped: false,
  });
  const fragmentGeo = new T.TetrahedronGeometry(1, 0);
  const fragmentMat = new T.MeshStandardMaterial({
    color: 0xffffff, roughness: OLD_DEBRIS.material.roughness,
    metalness: OLD_DEBRIS.material.metalness,
    emissive: OLD_DEBRIS.material.emissive,
    emissiveIntensity: OLD_DEBRIS.material.emissiveIntensity,
  });
  const emberGeo = new T.OctahedronGeometry(1, 0);
  const emberMat = new T.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false,
  });
  const smokeGeo = new T.SphereGeometry(1, 8, 6);
  const smokeMat = new T.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.34, depthWrite: false,
    side: T.DoubleSide, toneMapped: false,
  });

  const meshes = {
    flash: new T.InstancedMesh(flashGeo, flashMat, B_CAP),
    fragment: new T.InstancedMesh(fragmentGeo, fragmentMat, B_CAP),
    ember: new T.InstancedMesh(emberGeo, emberMat, B_CAP),
    smoke: new T.InstancedMesh(smokeGeo, smokeMat, B_CAP),
  };
  for (const [kind, mesh] of Object.entries(meshes)) {
    mesh.name = `defeat-b-${kind}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.userData.defeatBurst = 'b';
    root.add(mesh);
  }

  const dummy = new T.Object3D();
  const color = new T.Color();
  function sync() {
    const active = model.activeParticles();
    const used = {flash: 0, fragment: 0, ember: 0, smoke: 0};
    for (const p of active) {
      const mesh = meshes[p.kind];
      if (!mesh || used[p.kind] >= B_CAP) continue;
      const index = used[p.kind]++;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(
        p.rx + p.age * p.spin,
        p.ry - p.age * p.spin * 0.62,
        p.rz + p.age * p.spin * 0.38,
      );
      if (p.kind === 'fragment') {
        dummy.scale.set(p.radius * 1.35, p.radius * 0.55, p.radius * 1.1);
      } else if (p.kind === 'smoke') {
        dummy.scale.set(p.radius, p.radius * 0.78, p.radius);
      } else {
        dummy.scale.setScalar(p.radius);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, color.setHex(p.tint));
    }
    for (const kind of B_KINDS) {
      const mesh = meshes[kind];
      mesh.count = used[kind];
      mesh.visible = used[kind] > 0;
      if (used[kind] > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  function update(dt) {
    model.update(dt);
    sync();
  }
  function trigger(spec) {
    const result = model.trigger(spec);
    sync();
    return result;
  }
  function leave() {
    const result = model.leave();
    sync();
    return result;
  }
  function enter() {
    const result = model.enter();
    sync();
    return result;
  }
  function reenter() {
    const result = model.reenter();
    sync();
    return result;
  }
  function clearFx() {
    const cleared = model.clear();
    sync();
    return cleared;
  }
  function state() {
    return {...model.state(), rootName: root.name, drawCalls: B_KINDS.filter((k) => meshes[k].visible).length};
  }
  function dispose() {
    scene.remove(root);
    for (const geo of [flashGeo, fragmentGeo, emberGeo, smokeGeo]) geo.dispose();
    for (const mat of [flashMat, fragmentMat, emberMat, smokeMat]) mat.dispose();
  }
  return {root, meshes, trigger, update, leave, enter, reenter, clear: clearFx, state, dispose};
}

// 旧表示の3D破片アダプタ（参照 integration/debris.js の形状・材質・枠を再現）。
export function createOldDebrisBurst(T, scene, options = {}) {
  const heightAt = options.heightAt ?? (() => 0);
  const model = createOldDebrisRepro({heightAt});
  const plate = new T.Shape();
  plate.moveTo(-0.96, -0.62);
  for (const [x, y] of [[0.12, -0.76], [0.88, -0.54], [1, 0.12], [0.43, 0.21], [0.58, 0.56], [-0.67, 0.70], [-1, 0.27]]) {
    plate.lineTo(x, y);
  }
  plate.closePath();
  const geometry = new T.ExtrudeGeometry(plate, {
    depth: 0.36, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.05, bevelSegments: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.center();
  const material = new T.MeshStandardMaterial({
    roughness: OLD_DEBRIS.material.roughness,
    metalness: OLD_DEBRIS.material.metalness,
    emissive: OLD_DEBRIS.material.emissive,
    emissiveIntensity: OLD_DEBRIS.material.emissiveIntensity,
  });
  const mesh = new T.InstancedMesh(geometry, material, OLD_DEBRIS.cap);
  mesh.name = 'Shell fragments';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.userData.defeatBurst = 'old-repro';
  scene.add(mesh);

  const part = new T.Object3D();
  const flat = new T.Quaternion();
  const up = new T.Vector3(0, 1, 0);
  const color = new T.Color();
  function sync() {
    const {pool} = model.state();
    let n = 0;
    for (const p of pool) {
      const r = p.renderRadius ?? 0;
      part.position.set(p.x, p.y, p.z);
      const tumble = clamp((p.y - heightAt(p.x, p.z)) / 0.53, 0, 1);
      const yaw = p.ry - p.age * p.spin * 0.62;
      part.rotation.set(p.rx + p.age * p.spin, yaw, p.rz + p.age * p.spin * 0.38);
      if (tumble < 1) part.quaternion.slerp(flat.setFromAxisAngle(up, yaw), 1 - tumble);
      part.scale.set(r * (p.spark ? 2.4 : 1.25), r * 0.88, r * (p.spark ? 0.64 : 1.02));
      part.updateMatrix();
      mesh.setMatrixAt(n, part.matrix);
      mesh.setColorAt(n, color.setHex(p.tint));
      n += 1;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  function burst(enemy, dx, dz, crush = false) {
    const ok = model.burst(enemy, dx, dz, crush);
    sync();
    return ok;
  }
  function update(dt) {
    model.update(dt);
    sync();
  }
  function clearFx() {
    const cleared = model.clear();
    sync();
    return cleared;
  }
  function state() {
    return {...model.state(), drawCalls: Number(mesh.visible), name: mesh.name};
  }
  function dispose() {
    scene.remove(mesh);
    mesh.dispose();
    geometry.dispose();
    material.dispose();
  }
  return {mesh, burst, update, clear: clearFx, state, dispose};
}
