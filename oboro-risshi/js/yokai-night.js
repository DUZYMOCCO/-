// 朱雀門だけの新しい配役。同じ頭数・撃破戦功のまま、間合いと予告を変える。
const smallYokai = {
  isYokai: true, isBoss: false, radius: 14, hp: 56, atk: 18,
  atkRange: 28, atkCooldown: 0.92, maxWard: 38, merit: 18,
};
export const PARADE_ENEMIES = {
  karakasa: { ...smallYokai, id: 'karakasa', name: '唐傘お化け', speed: 98,
    color: '#97604b', trim: '#eac58b', weapon: 'claw' },
  kappa: { ...smallYokai, id: 'kappa', name: '河童', speed: 96,
    color: '#698776', trim: '#cbe4b4', weapon: 'claw' },
};
export const PARADE_ATTACKS = {
  karakasa: { duration: 0.52, radius: 24, cue: '#e8bd8a' },
  kappa: { duration: 0.40, radius: 28, cue: '#a9d7c8' },
};
const WAVE_REPLACEMENTS = [[5, 5], [4, 5], [5, 4]];
export const isNightParade = (stage) => stage?.id === 5 && stage.theme === 'hyakki_gate';

export function nightParadeGroups(stage, waveIndex, groups) {
  const mix = isNightParade(stage) && WAVE_REPLACEMENTS[waveIndex];
  if (!mix) return groups;
  const original = groups.find(group => group.type === 'gaki');
  if (!original || original.count < mix[0] + mix[1]) return groups;
  return groups.flatMap(group => group === original ? [
    { type: 'gaki', count: original.count - mix[0] - mix[1] },
    { type: 'karakasa', count: mix[0] },
    { type: 'kappa', count: mix[1] },
  ] : [group]);
}

// Not units: deterministic painted spirits drifting one after another west.
export const MAX_PARADE_SPIRITS = 4;
const SPIRITS = [
  [1.0, 1060, 705, 0.0],
  [1.65, 1100, 721, 1.2],
  [2.4, 1148, 687, 2.3],
  [3.1, 1194, 711, 3.4],
];
export function nightParadeSpirits(time) {
  if (!Number.isFinite(time) || time < SPIRITS[0][0] || time > 26) return [];
  const spirits = [];
  for (let i = 0; i < SPIRITS.length && spirits.length < MAX_PARADE_SPIRITS; i++) {
    const [delay, x, y, phase] = SPIRITS[i];
    const elapsed = time - delay;
    const currentX = x - elapsed * 49;
    if (elapsed < 0 || currentX < 250) continue;
    spirits.push({
      x: currentX, y: y + Math.sin(elapsed * .54 + phase) * 9,
      height: 44 + Math.sin(elapsed * 2.0 + phase) * 5,
      scale: 1 - phase * .08,
      alpha: Math.min(1, elapsed * 2, (currentX - 250) / 65),
    });
  }
  return spirits;
}
