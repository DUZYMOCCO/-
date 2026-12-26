// Connects the unmodified Minato 3D flow to the trial-only armor model.
// The 3D flow still performs the one real 3D pickup and the ground return to
// Shio; this wrapper only records the evidence produced by those operations.
import {createArmorTrial, ARMOR_PART} from './minato-armor-model.js';

export {createArmorTrial, ARMOR_PART};

// Replaces nothing: calls the existing flow.collect() once. A pickup is
// recorded only when that call actually returned a reward, using the drop ID
// that was visible in the flow snapshot just before the call.
export function collectToTrial(flow, trial) {
  if (!flow || !trial) return {collected: false, reward: null, collectionId: null, recorded: null};
  const before = flow.snapshot();
  const collectionId = before?.collectible?.id ?? null;
  const reward = flow.collect();
  if (!reward) return {collected: false, reward: null, collectionId: null, recorded: null};
  const recorded = trial.recordPickup({collectionId, materials: reward});
  return {
    collected: true,
    reward: {...reward},
    collectionId,
    recorded,
  };
}

// Reads the real flow snapshot at Shio arrival (done + returned + one pickup
// carried). Calling it every frame is safe: the model dedupes by collection ID.
export function observeShioHandover(flow, trial) {
  if (!flow || !trial) return {ok: false, reason: 'missing-flow'};
  return trial.syncFlow(flow.snapshot());
}

export function stageArmorTrial(trial) {
  return trial.stageArmor();
}

export function unstageArmorTrial(trial) {
  return trial.unstageArmor();
}

export function confirmArmorTrial(trial, options = {part: ARMOR_PART.id}) {
  return trial.confirmArmor(options);
}
