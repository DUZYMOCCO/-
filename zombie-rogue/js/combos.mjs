// 爽快感コンボ＆ラン内バフ：薙ぎ倒し・連続暗殺・大爆破を数値と称号で返す
// Three.js 非依存。実ダメージは扱わず、撃破イベントを登録するだけ。

export const COMBO_CFG = Object.freeze({
  duration: 6,       // コンボ継続時間（秒）
  maxScoreMul: 3.0,
  milestones: [5, 10, 20],
});

const BANNERS = {
  stealth: { streak: 2, text: '連続暗殺！' },
  vehicle: { streak: 3, text: '車両無双！' },
  trap: { streak: 3, text: '罠の達人！' },
  blast: { streak: 3, text: '大爆破！' },
};

export function createComboState() {
  return { count: 0, timer: 0, best: 0, streakCause: null, scoreMul: 1, banner: '' };
}

export function comboBuffs(state) {
  const count = state?.count ?? 0;
  if (count >= 10) return { speedMul: 1.2, reloadMul: 1.35 };
  if (count >= 5) return { speedMul: 1.12, reloadMul: 1.2 };
  return { speedMul: 1, reloadMul: 1 };
}

export function registerKill(state, cause = 'gun', count = 1) {
  const gained = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
  const previous = state.count ?? 0;

  state.count = previous + gained;
  state.timer = COMBO_CFG.duration;
  state.best = Math.max(state.best ?? 0, state.count);

  if (state.streakCause === cause) {
    state.streak = (state.streak ?? 0) + gained;
  } else {
    state.streakCause = cause;
    state.streak = gained;
  }

  state.scoreMul = Math.min(COMBO_CFG.maxScoreMul, 1 + state.count * 0.05);
  state.scoreMul = Math.round(state.scoreMul * 100) / 100;

  let banner = '';
  const rule = BANNERS[cause];
  if (rule && (state.streak ?? 0) >= rule.streak) banner = rule.text;
  // 同時爆発（1回の登録で3体以上）も大爆破！
  if (!banner && cause === 'blast' && gained >= 3) banner = BANNERS.blast.text;

  if (!banner) {
    for (const milestone of COMBO_CFG.milestones) {
      if (previous < milestone && state.count >= milestone) banner = `${milestone}コンボ！`;
    }
  }

  state.banner = banner;
  return { count: state.count, scoreMul: state.scoreMul, banner, buff: comboBuffs(state) };
}

export function stepCombo(state, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if ((state.timer ?? 0) <= 0) return state;

  state.timer = Math.max(0, state.timer - step);
  if (state.timer <= 0) {
    state.count = 0;
    state.streakCause = null;
    state.streak = 0;
    state.scoreMul = 1;
    state.banner = '';
  }
  return state;
}
