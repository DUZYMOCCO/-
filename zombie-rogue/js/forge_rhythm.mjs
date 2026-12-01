// 加工・武器強化のリズムミニゲーム（3ビート鍛冶タイミング判定）
// Three.js 非依存。

export const FORGE_RESULTS = Object.freeze({
  great_success: {
    grade: 'great_success',
    label: '大成功！ 補正PLUS',
    extraUpgrade: 1,
    qualityPlus: 0.06,
    yieldBonus: 2,
  },
  fine: {
    grade: 'fine',
    label: '上出来！ +補正',
    extraUpgrade: 0,
    qualityPlus: 0.03,
    yieldBonus: 1,
  },
  normal: {
    grade: 'normal',
    label: '成功',
    extraUpgrade: 0,
    qualityPlus: 0,
    yieldBonus: 0,
  },
});

export function createForgeSession(actionId, name, icon) {
  return {
    actionId,
    name,
    icon,
    beats: 3,
    pos: 0.05,
    dir: 1,
    speed: 1.45,
    targetCenter: 0.5,
    perfectHalf: 0.09,
    greatHalf: 0.2,
    hits: [],
    done: false,
    result: null,
    finishWait: 0,
  };
}

export function stepForgeSession(session, dt) {
  if (!session || session.done) return session;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  const beatSpeed = session.speed + session.hits.length * 0.28;
  session.pos += session.dir * beatSpeed * step;
  if (session.pos >= 1) {
    session.pos = 1 - (session.pos - 1);
    session.dir = -1;
  } else if (session.pos <= 0) {
    session.pos = -session.pos;
    session.dir = 1;
  }
  return session;
}

export function evaluateForgeHits(hits) {
  const perf = hits.filter((h) => h === 'perfect').length;
  const good = hits.filter((h) => h === 'good').length;
  const greatOrBetter = hits.length - good;
  if (perf >= 2 && good === 0) return FORGE_RESULTS.great_success;
  if (greatOrBetter >= 2) return FORGE_RESULTS.fine;
  return FORGE_RESULTS.normal;
}

export function strikeForge(session) {
  if (!session || session.done) return null;
  const dist = Math.abs(session.pos - session.targetCenter);
  const judge = dist <= session.perfectHalf ? 'perfect' : dist <= session.greatHalf ? 'great' : 'good';
  session.hits.push(judge);
  if (session.hits.length >= session.beats) {
    session.done = true;
    session.result = evaluateForgeHits(session.hits);
    session.finishWait = 0.75;
  } else {
    // 次ビートは少し端寄りへ戻してリズムを作りやすくする
    session.pos = session.dir > 0 ? 0.12 : 0.88;
  }
  return { judge, done: session.done, result: session.result };
}
