// ステルス＆戦術ガジェット：石ころ投げ・煙幕・サプレッサー
// Three.js 非依存。敵の挙動そのものは扱わず、誘引点・隠れ判定・発砲音半径を返す。

export const GADGET_DEFS = Object.freeze({
  pebble: {
    id: 'pebble',
    name: '石ころ／空き缶',
    cost: {},          // 無料・撃ち放題
    cooldown: 2.5,
    radius: 10,        // 誘引が届く距離
    duration: 5,       // 誘引持続
    noiseRadius: 10,
  },
  smoke: {
    id: 'smoke',
    name: '煙幕弾',
    cost: { cloth: 1, scrap: 1 },
    radius: 5.5,
    duration: 8,
    noiseRadius: 0,    // 視界を遮るだけで音は出さない
  },
  suppressor: {
    id: 'suppressor',
    name: 'サプレッサー',
    cost: { scrap: 2, parts: 2 },
    shots: 18,         // 耐久（発）
    noiseRadius: 5,        // 装着中の銃声警戒半径
    normalNoiseRadius: 22, // 未装着時の銃声警戒半径
  },
});

function costEntries(def) {
  return Object.entries(def.cost ?? {});
}

function canAfford(stock, def) {
  return costEntries(def).every(([res, amount]) => (stock?.[res] ?? 0) >= amount);
}

function pay(stock, def) {
  for (const [res, amount] of costEntries(def)) {
    stock[res] = (stock[res] ?? 0) - amount;
  }
}

function nextIdOf(list) {
  return (list[list.length - 1]?.id ?? 0) + 1;
}

export function createGadgetState() {
  return { smokes: [], lures: [], suppressorShots: 0, pebbleCd: 0 };
}

export function craftGadget(state, stock, id) {
  const def = GADGET_DEFS[id];
  if (!def) return false;
  if (id === 'pebble') return false; // 石ころは拾うだけ（クラフト対象外）
  if (!canAfford(stock, def)) return false;

  pay(stock, def);
  if (id === 'smoke') {
    stock.smokes = (stock.smokes ?? 0) + 1;
  } else {
    state.suppressorShots = (state.suppressorShots ?? 0) + def.shots;
  }
  return true;
}

export function throwPebble(state, x, z) {
  if ((state.pebbleCd ?? 0) > 0) return null;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;

  const def = GADGET_DEFS.pebble;
  state.lures.push({ id: nextIdOf(state.lures), x, z, radius: def.radius, timeLeft: def.duration });
  state.pebbleCd = def.cooldown;
  return { x, z, radius: def.radius, duration: def.duration };
}

export function deploySmoke(state, stock, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const def = GADGET_DEFS.smoke;

  let source = null;
  if ((stock?.smokes ?? 0) > 0) {
    stock.smokes -= 1;
    source = 'stock';
  } else if (canAfford(stock, def)) {
    pay(stock, def);
    source = 'materials';
  }
  if (!source) return false;

  const smoke = { id: nextIdOf(state.smokes), x, z, radius: def.radius, timeLeft: def.duration };
  state.smokes.push(smoke);
  return { ...smoke, source };
}

export function consumeSuppressorShot(state) {
  const def = GADGET_DEFS.suppressor;
  if ((state.suppressorShots ?? 0) > 0) {
    state.suppressorShots -= 1;
    return { suppressed: true, noiseRadius: def.noiseRadius };
  }
  return { suppressed: false, noiseRadius: def.normalNoiseRadius };
}

export function stepGadgets(state, playerPos, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.pebbleCd = Math.max(0, (state.pebbleCd ?? 0) - step);

  state.smokes = (state.smokes ?? []).filter((s) => {
    s.timeLeft = Math.max(0, (s.timeLeft ?? 0) - step);
    return s.timeLeft > 0;
  });
  state.lures = (state.lures ?? []).filter((l) => {
    l.timeLeft = Math.max(0, (l.timeLeft ?? 0) - step);
    return l.timeLeft > 0;
  });

  const px = Number(playerPos?.x ?? NaN);
  const pz = Number(playerPos?.z ?? NaN);
  const hasPlayer = Number.isFinite(px) && Number.isFinite(pz);

  const inSmoke = hasPlayer && state.smokes.some(
    (s) => (s.x - px) ** 2 + (s.z - pz) ** 2 <= s.radius * s.radius,
  );

  let activeLure = null;
  let best = Infinity;
  for (const lure of state.lures) {
    const d = hasPlayer ? (lure.x - px) ** 2 + (lure.z - pz) ** 2 : 0;
    if (d < best) {
      best = d;
      activeLure = { x: lure.x, z: lure.z, radius: lure.radius };
    }
  }

  return { inSmoke, activeLure };
}
