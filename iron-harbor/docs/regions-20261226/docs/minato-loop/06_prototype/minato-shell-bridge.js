// Minato-loop prototype: display-only plan for ONE material (鉄殻 / shell).
// It moves the SAME iron-shell silhouette from the ground-side drop display to
// the small cargo slot on the actual pickup, and keeps the same icon traceable
// at the Shio handover point once the town return is confirmed.
//
// Pure data + pure plan only: no DOM, no timers, no hit detection, no reward,
// no save and no route/placement change. The caller (art/DOM) reads this plan.
import {P} from '../../../05_art/foundry.js';

export const SHELL_BRIDGE = Object.freeze({
  id: 'iron-shell',
  material: 'shell',
  label: '鉄殻',
  color: P.blue[0],       // reuses the existing limpet shell palette
  flightSeconds: 0.5,
  flightLift: 0.45,
  flightScaleTo: 0.38,
  flightGain: 0.25,
  groundLift: 1.95,
  handoverLift: 1.75,
  handoverScale: 1.35,
  handoverPeriod: 1.5,
  handoverMin: 1,
  handoverMax: 1.35,
});

// Iron-shell silhouette: a ridged cap (three/five crests) over a shallow foot.
// Unit coordinates, y up. Shared by the 3D ShapeGeometry and the DOM clip-path
// so every place shows the exact same outline.
export const SHELL_SILHOUETTE = Object.freeze([
  [-0.92, 0.30], [-0.80, 0.58], [-0.62, 0.76], [-0.45, 0.52], [-0.28, 0.86],
  [-0.10, 0.62], [0.02, 0.96], [0.14, 0.62], [0.32, 0.86], [0.48, 0.52],
  [0.65, 0.76], [0.82, 0.58], [0.92, 0.30], [0.78, 0.10], [0.55, -0.12],
  [0.28, -0.28], [0, -0.34], [-0.28, -0.28], [-0.55, -0.12], [-0.78, 0.10],
]);

export function shellCssColor() {
  return `#${SHELL_BRIDGE.color.toString(16).padStart(6, '0')}`;
}

// CSS polygon() for the small slot icon (percent, y flipped to CSS down).
export function shellClipPathCss() {
  const pct = n => `${(n * 100).toFixed(2)}%`;
  const parts = SHELL_SILHOUETTE.map(([x, y]) => `${pct((x + 1) / 2)} ${pct((1 - y) / 2)}`);
  return `polygon(${parts.join(',')})`;
}

// A/B switch: default is the new visual bridge; ?cargoBridge=off (or 0/false/
// old/none/no) restores the previous display without touching any state.
export function cargoBridgeEnabled(search = '') {
  const text = String(search || '');
  if (!text || text === '?') return true;
  let value = '';
  try {
    const query = new URLSearchParams(text[0] === '?' ? text.slice(1) : text);
    value = String(query.get('cargoBridge') ?? query.get('shellBridge') ?? query.get('cargo') ?? '').toLowerCase();
  } catch {
    return true;
  }
  return !['off', '0', 'false', 'old', 'none', 'no'].includes(value);
}

// Pure display stage read from the existing snapshot. Nothing here feeds back
// into flow/encounter state.
//   off      : never collected, or not at an available drop / done state
//   ground   : the one drop is available on the branch (ground-side display)
//   cargo    : the one collection really happened (slot icon, carried)
//   handover : safely back in Shio after that collection (same icon at handover)
export function planShellBridge(snapshot, {enabled = true} = {}) {
  const off = {
    enabled: Boolean(enabled), icon: SHELL_BRIDGE.id, material: SHELL_BRIDGE.material,
    stage: 'off', groundVisible: false, cargoVisible: false, cargoState: 'off', handoverVisible: false,
  };
  if (!enabled) return off;
  const s = snapshot || {};
  const collected = Boolean(s.collected && s.collectedCount === 1);
  const drop = s.collectible;
  const onEncounter = Boolean(s.onBranch && s.phase === 'encounter');
  let stage = 'off';
  if (collected && !s.onBranch && s.walkPhase === 'done' && s.returned) stage = 'handover';
  else if (collected) stage = 'cargo';
  else if (onEncounter && drop && drop.available && !s.collected) stage = 'ground';
  return {
    enabled: true, icon: SHELL_BRIDGE.id, material: SHELL_BRIDGE.material,
    stage,
    groundVisible: stage === 'ground',
    cargoVisible: stage === 'cargo' || stage === 'handover',
    cargoState: stage === 'handover' ? 'handover' : stage === 'cargo' ? 'held' : 'off',
    handoverVisible: stage === 'handover',
  };
}
