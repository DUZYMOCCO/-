// The two absolute affinities are independent of yokai taxonomy and wards.
export function acceptsAttack(target, channel) {
  return !target?.damageAffinity || target.damageAffinity === channel;
}

// Innate affinity is drawn once. A stable ID provides the migration roll.
export function peerAptitude(peer, salt = 0) {
  const { bu, hou } = peer?.aptitude || {};
  const valid = x => Number.isInteger(x) && x >= 1 && x <= 10;
  if (valid(bu) && valid(hou)) return { bu, hou };
  let seed = (0x811c9dc5 ^ (salt | 0)) >>> 0;
  for (const ch of String(peer?.id || peer?.name || 'peer')) {
    seed = Math.imul(seed ^ ch.codePointAt(0), 0x01000193) >>> 0;
  }
  const roll = mix => {
    let h = (seed ^ mix) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = (h ^ (h >>> 16)) >>> 0;
    return 1 + (h % 10);
  };
  return { bu: roll(0x4157), hou: roll(0x3ea3) };
}

export function canUseSacredArrow(classId, stats) {
  return classId === 'archer' && stats?.harmony?.mode === 'hou_focus';
}
