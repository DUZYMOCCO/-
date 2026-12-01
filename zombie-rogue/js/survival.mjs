export function createSurvival() {
  return { scrap: 2, cloth: 1, meds: 1, armor: 0, filters: 0, infection: 0 };
}

const caches = [
  [0.35, 3, 1, 0, '工具箱：鉄くず+3、布+1'],
  [0.65, 1, 2, 0, '作業着：鉄くず+1、布+2'],
  [0.90, 0, 1, 2, '救護袋：布+1、薬品+2'],
  [1, 4, 3, 2, '救援物資！ 鉄くず+4、布+3、薬品+2'],
];

export function scavenge(state, rng = Math.random) {
  const roll = rng();
  const [, scrap, cloth, meds, message] = caches.find(([limit]) => roll < limit) ?? caches[3];
  state.scrap += scrap;
  state.cloth += cloth;
  state.meds += meds;
  return message;
}

export function craft(state, id) {
  if (id === 'medkit' && state.cloth >= 1 && state.meds >= 1) {
    state.cloth--;
    state.meds--;
    return true;
  }
  if (id === 'plating' && state.scrap >= 2) {
    state.scrap -= 2;
    state.armor++;
    return true;
  }
  if (id === 'filter' && state.cloth >= 1 && state.scrap >= 1) {
    state.cloth--;
    state.scrap--;
    state.filters++;
    state.infection = Math.max(0, state.infection - 25);
    return true;
  }
  return false;
}

export function tickSurvival(state, seconds) {
  const elapsed = Math.max(0, seconds);
  state.infection = Math.min(100, state.infection + elapsed * 0.5 / (1 + state.filters));
  return state.infection >= 100;
}

export function hordeCap(district = 1, meanFrameMs = 16.7) {
  if (meanFrameMs >= 33) return 32;
  if (meanFrameMs >= 22) return 48;
  const tier = Math.max(0, Math.min(4, Math.floor(district) - 1));
  return 64 + 8 * tier;
}
