// Kept separate from ordinary metal scrap and rolled only when a boss falls.
export const SECRET_SEAL_ID = 'secretSeal';
export const SECRET_SEAL_LABEL = '奥義の印';
export const SECRET_SEAL_STACK_MAX = 99;
export const SECRET_SEAL_DROP_CHANCES = Object.freeze({3: .12, 4: .16, 5: .22});
export function shouldDropSecretSeal(stageId, enemy, random = Math.random) {
  const chance = SECRET_SEAL_DROP_CHANCES[stageId];
  return Boolean(enemy?.isBoss && chance && random() < chance);
}