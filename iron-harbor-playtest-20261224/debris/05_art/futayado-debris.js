// Tiny, purely decorative shell-chip effect for the isolated Futayado study.
// It only reuses the study's original finish colours. It owns no game state,
// imports no battle / reward / encounter module, and is not wired into the game.
import {finish} from './limpet-art-study.js';

export const DEBRIS_CAP = 24;
export const DEBRIS_COUNT = 14;
export const DEBRIS_TTL = 1.2;
// Bounded event-id memory so an old event re-arriving after another event is
// still recognised as already burst, without unbounded bookkeeping.
export const DEBRIS_EVENT_MEMORY = DEBRIS_CAP;
export const DEBRIS_COLORS = Object.freeze([
  finish.blue[0], finish.teal[0], finish.edge[0], finish.steel[0],
]);

const TAU = Math.PI * 2;
const GRAVITY = 16;

function seedFrom(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

// Pure lifecycle: bounded particle pool, hard TTL, one burst per wreck event id
// (even when ids arrive interleaved), bounded recent-id memory, and a clear path
// for leaving the preview / leaving the wreck phase.
export function createFutayadoDebrisLifecycle({cap = DEBRIS_CAP, count = DEBRIS_COUNT, ttl = DEBRIS_TTL, eventMemory = DEBRIS_EVENT_MEMORY, colors = DEBRIS_COLORS} = {}) {
  const hardCap = Math.max(1, Math.floor(cap));
  const burstCount = Math.max(0, Math.floor(count));
  const maxAge = Math.max(0.01, Number(ttl) || DEBRIS_TTL);
  const seenLimit = Math.max(1, Math.floor(Number(eventMemory) || DEBRIS_EVENT_MEMORY));
  // 個体ごとの色を混ぜないための受け口。省略時は従来の DEBRIS_COLORS を
  // そのまま使い、既存の1体の見た目を変えない。空/不正な指定も既定に戻す。
  const palette = Array.isArray(colors) && colors.length
    ? (colors === DEBRIS_COLORS ? DEBRIS_COLORS : Object.freeze(colors.slice()))
    : DEBRIS_COLORS;
  let items = [], seen = [], seenIds = new Set(), lastWreckId = null, spawns = 0, clears = 0, peak = 0, trimmed = 0;
  let lastPhase = 'hidden', lastPreview = false;

  function remember(key) {
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    seen.push(key);
    if (seen.length > seenLimit) seenIds.delete(seen.shift());
    return true;
  }

  function spawn(eventId, pose = {}) {
    if (eventId === null || eventId === undefined || eventId === '') return false;
    const key = String(eventId);
    if (!remember(key)) return false;
    lastWreckId = key;
    spawns++;
    const x = Number.isFinite(pose.x) ? pose.x : 0;
    const y = Number.isFinite(pose.y) ? pose.y : 0;
    const z = Number.isFinite(pose.z) ? pose.z : 0;
    const rand = seedFrom('futayado-wreck:' + key + ':' + spawns);
    for (let i = 0; i < burstCount; i++) {
      if (items.length >= hardCap) items.shift();
      const angle = (i / Math.max(1, burstCount) + rand() * 0.06) * TAU;
      const spread = 1.6 + rand() * 2.2;
      const life = Math.max(0.05, Math.min(maxAge, maxAge * (0.55 + rand() * 0.45)));
      items.push({
        x: x + Math.cos(angle) * 0.28,
        y: y + 0.28 + rand() * 0.42,
        z: z + Math.sin(angle) * 0.28,
        vx: Math.cos(angle) * spread,
        vy: 1.4 + rand() * 2.8,
        vz: Math.sin(angle) * spread,
        rx: rand() * TAU, ry: rand() * TAU, rz: rand() * TAU,
        spin: 3 + rand() * 7,
        age: 0, life, scale: 1,
        size: 0.055 + rand() * 0.085,
        baseY: y,
        color: palette[i % palette.length],
      });
    }
    peak = Math.max(peak, items.length);
    return true;
  }

  function update(dt) {
    const step = Number(dt);
    if (!Number.isFinite(step) || step <= 0 || !items.length) return;
    const next = [];
    for (const p of items) {
      p.age += step;
      if (p.age >= p.life) continue;
      p.vy -= GRAVITY * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
      const floor = p.baseY + p.size * 0.35;
      if (p.y < floor) {
        p.y = floor;
        p.vy = p.vy < -0.8 ? -p.vy * 0.32 : 0;
        p.vx *= 0.62;
        p.vz *= 0.62;
      }
      p.scale = Math.sqrt(Math.max(0, Math.min(1, (p.life - p.age) / 0.28)));
      next.push(p);
    }
    items = next;
  }

  function clear() {
    const removed = items.length;
    items = [];
    if (removed) clears++;
    return removed;
  }

  // 共有枠用ヘルパー: 最大 maxActive 個まで残し、古い側（FIFO）から間引く。
  // 新しい破片と各パーティクル自身の色はそのまま。間引いた数を返す。
  // 1体の経路からは呼ばれないので、既存の見た目・TTL は変わらない。
  function limit(maxActive) {
    const max = Math.floor(Number(maxActive));
    if (!Number.isFinite(max) || max < 0 || items.length <= max) return 0;
    const removed = items.length - max;
    items = items.slice(removed);
    trimmed += removed;
    return removed;
  }

  function reset() {
    items = [];
    seen = []; seenIds = new Set();
    lastWreckId = null; spawns = 0; clears = 0; peak = 0; trimmed = 0;
    lastPhase = 'hidden'; lastPreview = false;
  }

  // phase mirrors the study's 'intact' | 'damaged' | 'wreck' | 'hidden'.
  // previewVisible=false represents the preview being left or hidden.
  function sync({phase = 'hidden', eventId = null, pose = null, previewVisible = true} = {}) {
    const visible = Boolean(previewVisible);
    lastPhase = phase; lastPreview = visible;
    if (!visible || phase !== 'wreck') {
      const had = items.length > 0;
      if (had) clear();
      return {spawned: false, cleared: had};
    }
    return {spawned: spawn(eventId, pose || {}), cleared: false};
  }

  function state() {
    return {
      active: items.length, peak, spawns, clears, lastWreckId,
      seenEvents: seen.length, eventMemory: seenLimit,
      phase: lastPhase, previewVisible: lastPreview,
      cap: hardCap, count: burstCount, ttl: maxAge, colors: palette, trimmed,
    };
  }

  return {
    sync, spawn, update, clear, limit, reset, state,
    particles: () => items.map((p) => ({...p})),
  };
}

// Isolated Three.js adapter: one pooled InstancedMesh, original colours carried
// by instance colour, no lights and no edits to the existing limpet study.
export function createFutayadoDebris(T, scene, {heightAt = null, ...options} = {}) {
  if (!T || !scene) throw new Error('createFutayadoDebris requires THREE and a scene');
  const lifecycle = createFutayadoDebrisLifecycle(options);
  const geometry = new T.TetrahedronGeometry(1, 0);
  geometry.name = 'フタヤドの破片（演出専用）';
  const material = new T.MeshBasicMaterial({color: 0xffffff});
  material.name = 'フタヤド破片色（既存色）';
  const mesh = new T.InstancedMesh(geometry, material, lifecycle.state().cap);
  mesh.name = 'フタヤドの破片（演出のみ）';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);

  const dummy = new T.Object3D();
  const color = new T.Color();

  function writeMesh() {
    const ps = lifecycle.particles();
    const n = Math.min(ps.length, lifecycle.state().cap);
    for (let i = 0; i < n; i++) {
      const p = ps[i];
      const s = p.size * p.scale;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx + p.age * p.spin, p.ry + p.age * p.spin * 0.6, p.rz + p.age * p.spin * 0.35);
      dummy.scale.set(s * 1.3, s * 0.62, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(p.color));
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function sync(input = {}) {
    let next = input;
    const pose = input.pose;
    if (heightAt && pose && pose.y === undefined && Number.isFinite(pose.x) && Number.isFinite(pose.z)) {
      next = {...input, pose: {...pose, y: heightAt(pose.x, pose.z)}};
    }
    const result = lifecycle.sync(next);
    writeMesh();
    return result;
  }

  function update(dt) {
    lifecycle.update(dt);
    writeMesh();
    return lifecycle.state();
  }

  function clear() {
    const removed = lifecycle.clear();
    writeMesh();
    return removed;
  }

  // 共有枠用ヘルパー: 最大 maxActive 個まで古い側を間引き、インスタンス
  // バッファを書き直す。形・材質・各自の色には触れない。
  function limit(maxActive) {
    const removed = lifecycle.limit(maxActive);
    if (removed) writeMesh();
    return removed;
  }

  function reset() {
    lifecycle.reset();
    writeMesh();
  }

  function dispose() {
    lifecycle.clear();
    if (mesh.parent) mesh.parent.remove(mesh);
    if (typeof mesh.dispose === 'function') mesh.dispose();
    geometry.dispose();
    material.dispose();
  }

  return {
    mesh, sync, update, clear, limit, reset, dispose,
    state: lifecycle.state,
    particles: lifecycle.particles,
  };
}
