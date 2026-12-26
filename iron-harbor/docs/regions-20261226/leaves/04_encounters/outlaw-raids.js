// 無法者（outlaw）の一団：北の道を塞ぐ、人間の追い剥ぎ。
// 怪物の群れ（town-watch.js / town-defense.js）とは別系統の勢力として扱う。
// 旗手を落とす・気勢を削ぐ・時間を稼ぐ、のどれでも退かせられる。
// 全員を倒す必要はなく、倒した者は「倒れている」だけで、ドロップも賞金も出さない。
//
// ── 統合インターフェース（狭い契約） ────────────────────────────────
// stepOutlawRaid(d, seconds, ctx) は 04_encounters/town-defense.js の
// stepDefense(d, dt, ctx) と同じ形の ctx を受ける:
//   ctx = { inTown, pause, api:{spawn,remove,hp,damage,move,emit,pose?} }
//   spawn({id,kind,x,z,heading,hp}) -> id   一団の一人を戦闘状態へ出す
//   remove()                                この一団の敵だけを消す
//   hp(id) -> number                        現在HP。被弾はHPの差分だけで拾う
//   damage(id,n)                            既存戦闘規則との互換（本moduleは使わない）
//   move(id,x,z,lift)                       位置と浮き
//   pose?(id,pose)                          任意。'roam'/'down' などの見た目
//   emit(type,data)                         共通イベント列へ（型は必ず outlaw- 接頭辞）
//
// attachOutlawRaid(battle, opts) は createEncounters() の状態に api をつなぐ。
// 呼び出し順は tick() の後（被弾はHP差分で拾うので、イベントの取り合いをしない）。
// 戦闘・HP・イベントは既存のものを使い、保存・報酬・ドロップは一切作らない。
// 一団の敵は townRaider=true を借りる（怪物AIを止め、戦利品の発生源にしないため）。
// 系統の識別は outlaw=true で行う。
import {CATALOG} from './catalog.js';

export const OUTLAW_FACTION = 'outlaw';
// 怪物の群れの「⚠」とは別の、ひと目で分かる印。
export const OUTLAW_ICON = Object.freeze({
  mark: '⚑', label: '無法者', tone: '#ff7a4d',
  note: '旗を落とすか、気勢を削げ。全員倒す必要はない。'
});
export const OUTLAW_RADIO = '北門より通達。無法者の一団、北の道。退かせろ。';
export const OUTLAW_PHASES = Object.freeze(['quiet', 'radio', 'raid', 'routed', 'passed']);
export const OUTLAW_EVENTS = Object.freeze([
  'outlaw-warning', 'outlaw-hesitate', 'outlaw-down', 'outlaw-routed', 'outlaw-passed', 'outlaw-quiet'
]);

export const RADIO_SECONDS = 4;
export const BAND_SIZE = 4;
export const LEADER_INDEX = 1;
export const RIDER_HP = 4;
export const LEADER_HP = 6;
export const NERVE_MAX = 100;
export const RIDER_NERVE = 12;
export const LEADER_NERVE = 18;
// 一発くらうと、その一団はこれだけ足を止めて撃ち返す体勢に入る。
export const HESITATE_SECONDS = 2.4;
export const CHOKE_Z = -17.6;
// 無線の間は射程（23m）の外にいる。警告が終わってから詰めてくる。
export const SPAWN_Z = -30.5;
export const ADVANCE_SPEED = 1.15;
export const RETREAT_SPEED = 3.2;
export const PASS_SPEED = 2.8;
export const PRESS_SECONDS = 9;
export const RAID_SECONDS = 24;
export const EXIT_SECONDS = 3.2;
// 静穏へ戻ってから、次の一団が来るまで。
export const QUIET_WAIT = Object.freeze({min: 60, max: 110});
// 北の道の車線。seed から再現できるよう固定。
export const LANES = Object.freeze([1.4, 3.35, 5.3, 7.25]);

const FRAME = 1 / 60;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const finite = (n, def) => Number.isFinite(n) ? n : def;
const random = w => { w.seed = (Math.imul(1664525, w.seed) + 1013904223) >>> 0; return w.seed / 4294967296; };

function quietWait(counter, forced) {
  if (forced) return 1.6;
  return QUIET_WAIT.min + (QUIET_WAIT.max - QUIET_WAIT.min) * random(counter);
}

export function createOutlawRaid({seed = 20261219, wait = null, forced = false} = {}) {
  const counter = {seed: seed >>> 0};
  return {
    seed: counter.seed, forced: !!forced, phase: 'quiet',
    wait: Number.isFinite(wait) ? wait : quietWait(counter, forced),
    age: 0, seq: 0, fraction: 0, events: [], raiders: [],
    band: 0, hits: 0, nerve: NERVE_MAX, nerveMax: NERVE_MAX, press: 0, stall: 0,
    outcome: null, how: null, exit: 0, _counter: counter
  };
}

function notify(d, ctx, type, data) {
  d.events.push({type, ...data});
  ctx.api.emit(type, data);
}

function startRaid(d, ctx) {
  d.phase = 'radio'; d.wait = RADIO_SECONDS; d.age = 0; d.seq = 0;
  d.raiders = []; d.band = BAND_SIZE; d.hits = 0;
  d.nerve = d.nerveMax = NERVE_MAX; d.press = 0; d.stall = 0;
  d.outcome = null; d.how = null; d.exit = 0;
  for (let i = 0; i < BAND_SIZE; i++) {
    const leader = i === LEADER_INDEX;
    const hp = leader ? LEADER_HP : RIDER_HP;
    const x = LANES[i], z = SPAWN_Z - (i % 2) * .9;
    const id = 'outlaw:' + d.seed + ':' + (d.seq++);
    ctx.api.spawn({id, kind: 'skipper', x, z, heading: Math.PI, hp});
    d.raiders.push({id, slot: i, leader, homeX: x, x, z, hp, maxHp: hp, age: 0, down: false, stall: 0});
  }
  notify(d, ctx, 'outlaw-warning', {band: d.band, line: OUTLAW_RADIO, icon: OUTLAW_ICON.mark});
}

function messaging(d, ctx, how, standing) {
  const staggered = d.raiders.filter(r => r.down).length;
  return {how, standing, staggered, hits: d.hits, nerve: Math.max(0, d.nerve)};
}

function breakOff(d, ctx, how) {
  if (d.phase !== 'raid' && d.phase !== 'radio') return;
  const standing = d.raiders.filter(r => !r.down).length;
  d.phase = 'routed'; d.outcome = 'routed'; d.how = how; d.exit = EXIT_SECONDS;
  notify(d, ctx, 'outlaw-routed', messaging(d, ctx, how, standing));
}

function passThrough(d, ctx) {
  if (d.phase !== 'raid') return;
  const standing = d.raiders.filter(r => !r.down).length;
  d.phase = 'passed'; d.outcome = 'passed'; d.how = 'press'; d.exit = EXIT_SECONDS;
  notify(d, ctx, 'outlaw-passed', {standing, hits: d.hits, nerve: Math.max(0, d.nerve)});
}

function finish(d, ctx) {
  ctx.api.remove();
  d.phase = 'quiet'; d.wait = quietWait(d._counter, d.forced);
  d.raiders = []; d.band = 0; d.press = 0; d.exit = 0; d.stall = 0;
  d.nerve = d.nerveMax = NERVE_MAX; d.hits = 0;
  d.outcome = null; d.how = null; d.age = 0;
  notify(d, ctx, 'outlaw-quiet', {wait: Math.round(d.wait)});
}

function moveRider(d, ctx, r, x, z, pose) {
  r.x = x; r.z = z;
  ctx.api.move(r.id, x, z, 0);
  if (pose) ctx.api.pose?.(r.id, pose);
}

// 被弾と気勢はどの段階でもHPの差分だけで拾う。無線中に撃たれても数え落とさない。
function scanDamage(d, ctx) {
  for (const r of d.raiders) {
    const hp = finite(ctx.api.hp(r.id), 0);
    if (hp < r.hp) {
      // 一発くらうと一団まるごとが足を止める。誰か一人を狙うだけで
      // 全員を止められるので、倒さずに押し返せる。
      const cut = r.hp - hp;
      d.hits += 1;
      d.nerve = Math.max(0, d.nerve - (r.leader ? LEADER_NERVE : RIDER_NERVE) * cut);
      d.stall = HESITATE_SECONDS;
      notify(d, ctx, 'outlaw-hesitate', {id: r.id, leader: r.leader, nerve: d.nerve});
    }
    r.hp = hp;
    if (hp <= 0 && !r.down) {
      r.down = true;
      notify(d, ctx, 'outlaw-down', {id: r.id, leader: r.leader, leaderDown: r.leader && d.raiders.every(o => o.leader ? o.down : true)});
      if (r.leader) breakOff(d, ctx, 'leader');
    }
  }
  if (d.nerve <= 0) breakOff(d, ctx, 'nerve');
  if (d.raiders.length && d.raiders.every(r => r.down)) breakOff(d, ctx, 'downed');
}

function stepRaid(d, ctx, dt) {
  d.stall = Math.max(0, d.stall - dt);
  for (const r of d.raiders) r.age += dt;
  let atLine = false;
  for (const r of d.raiders) {
    if (r.down) { moveRider(d, ctx, r, r.x, r.z, 'down'); continue; }
    if (d.stall > 0) {
      // 撃たれた一団はその場で撃ち返す。止まるだけで誰も倒れない。
      moveRider(d, ctx, r, r.homeX + Math.sin(r.age * 1.3 + r.slot) * .35, r.z, 'roam');
    } else {
      const z = Math.min(CHOKE_Z, r.z + ADVANCE_SPEED * dt);
      moveRider(d, ctx, r, r.homeX + Math.sin(r.age * 1.05 + r.slot) * .55, z, 'roam');
    }
    if (r.z >= CHOKE_Z - .05) atLine = true;
  }
  if (atLine) d.press = Math.min(PRESS_SECONDS, d.press + dt);
  else d.press = Math.max(0, d.press - 2 * dt);
}

function stepExit(d, ctx, dt) {
  d.exit = Math.max(0, d.exit - dt);
  for (const r of d.raiders) {
    if (r.down) { moveRider(d, ctx, r, r.x, r.z, 'down'); continue; }
    if (d.phase === 'passed') {
      // 通していく。止めきれなかっただけで、誰も倒していない。
      moveRider(d, ctx, r, r.x + (r.homeX - 4.6) * dt, r.z + PASS_SPEED * dt, 'roam');
    } else {
      // 退散。道の北へ走り去る。
      moveRider(d, ctx, r, r.x + (r.homeX - 4.6) * .8 * dt, r.z - RETREAT_SPEED * dt, 'roam');
    }
  }
  if (d.exit <= 0) finish(d, ctx);
}

function simulate(d, ctx, dt) {
  if (ctx.pause) return;
  if (d.phase === 'quiet') {
    if (!ctx.inTown) return;
    d.wait -= dt;
    if (d.wait <= 0) startRaid(d, ctx);
    return;
  }
  if (d.phase === 'radio') {
    scanDamage(d, ctx);
    if (d.phase !== 'radio') return;
    d.wait -= dt;
    // 無線の間に、一団は北の道をゆっくり下ってくる。
    for (const r of d.raiders) {
      r.age += dt;
      moveRider(d, ctx, r, r.homeX + Math.sin(r.age * .8 + r.slot) * .3,
        Math.max(SPAWN_Z, r.z + ADVANCE_SPEED * .3 * dt), 'roam');
    }
    if (d.wait <= 0) { d.phase = 'raid'; d.age = 0; }
    return;
  }
  if (d.phase === 'raid') {
    scanDamage(d, ctx);
    if (d.phase !== 'raid') return;
    d.age += dt;
    stepRaid(d, ctx, dt);
    if (d.phase === 'raid' && d.press >= PRESS_SECONDS) passThrough(d, ctx);
    // 気勢を削がれ続けた一団は、時間切れで引き上げる（一人も倒さずに済む道）。
    if (d.phase === 'raid' && d.age >= RAID_SECONDS && d.hits > 0) breakOff(d, ctx, 'patience');
    return;
  }
  stepExit(d, ctx, dt);
}

// 固定60Hzの累積。encounters.js と同じ刻みなので、テストと実画面が一致する。
export function stepOutlawRaid(d, seconds, ctx = {}) {
  if (!d || !ctx.api) return d;
  d.events = [];
  d.fraction += clamp(finite(seconds, 0), 0, .25);
  while (d.fraction + 1e-10 >= FRAME) {
    d.fraction = Math.max(0, d.fraction - FRAME);
    simulate(d, ctx, FRAME);
  }
  return d;
}

// createEncounters() の状態に接続する api。戦闘規則は encounters.js のものをそのまま使う。
export function createOutlawApi(battle) {
  const field = id => battle.enemies.find(e => e.outlaw && e.id === id);
  return {
    owns: id => !!field(id),
    spawn(spec) {
      const b = CATALOG[spec.kind] ?? CATALOG.skipper;
      battle.enemies.push({
        id: spec.id, kind: spec.kind, size: b.size, x: spec.x, z: spec.z,
        homeX: spec.x, homeZ: spec.z, baseHeading: spec.heading ?? Math.PI,
        heading: spec.heading ?? Math.PI, phase: 0, hp: spec.hp, maxHp: spec.hp,
        alert: true, pose: 'roam', warn: 0, recover: 0, stun: 0, flash: 0,
        age: 0, lift: 0, openFor: 0, beat: 0, still: 0, jump: 0, thread: 0, buried: false,
        // townRaider は「怪物AIを止め、戦利品の発生源にしない」ためだけに借りる。
        townRaider: true, defense: false, outlaw: true
      });
      return spec.id;
    },
    remove() {
      for (let i = battle.enemies.length - 1; i >= 0; i--) if (battle.enemies[i].outlaw) battle.enemies.splice(i, 1);
    },
    hp(id) { return field(id)?.hp ?? 0; },
    damage(id, n) {
      const e = field(id); if (!e) return;
      e.hp = Math.max(0, Math.round((e.hp - n) * 100) / 100);
      e.flash = .18; e.still = 0;
      if (!e.hp) e.pose = 'down';
    },
    move(id, x, z, lift) {
      const e = field(id); if (!e) return;
      e.x = x; e.z = z; e.homeX = x; e.homeZ = z;
      e.lift = lift ?? 0; e.alert = true;
    },
    pose(id, pose) {
      const e = field(id); if (!e) return;
      e.pose = pose;
    },
    emit(type, data) { battle.events.push({type, ...data}); }
  };
}

// 実ゲーム用の小さなアダプタ。tick() の後に step() を呼ぶ。
export function attachOutlawRaid(battle, opts = {}) {
  const raid = createOutlawRaid(opts);
  const api = createOutlawApi(battle);
  return {
    raid, api,
    step(dt, ctx = {}) {
      stepOutlawRaid(raid, dt, {...ctx, api: ctx.api ?? api});
      return outlawView(raid);
    },
    view() { return outlawView(raid); },
    dispose() { api.remove(); }
  };
}

const OUTCOME_COPY = Object.freeze({
  leader: {title: '無法者 退散', note: '旗手が崩れ、残りは走り去った。'},
  nerve: {title: '無法者 退散', note: '気勢が切れ、一団は引き返した。'},
  patience: {title: '無法者 退散', note: '道を空けさせた。誰も倒していない。'},
  downed: {title: '無法者 退散', note: '全員が倒れて動けない。あとは町が引き取る。'},
  press: {title: '無法者 通過', note: '止めきれず、一団は街道を抜けていった。'}
});

export function outlawOutcome(d) {
  if (!d || (d.outcome !== 'routed' && d.outcome !== 'passed')) return null;
  const copy = OUTCOME_COPY[d.how ?? (d.outcome === 'passed' ? 'press' : 'nerve')] ?? OUTCOME_COPY.press;
  return {
    outcome: d.outcome, how: d.how,
    standing: d.raiders.filter(r => !r.down).length,
    staggered: d.raiders.filter(r => r.down).length,
    hits: d.hits, nerve: Math.max(0, d.nerve), nerveMax: d.nerveMax,
    icon: OUTLAW_ICON.mark, title: copy.title, note: copy.note
  };
}

export function outlawView(d) {
  const standing = d.raiders.filter(r => !r.down && r.hp > 0).length;
  return {
    faction: OUTLAW_FACTION, icon: OUTLAW_ICON, phase: d.phase,
    outcome: d.outcome, how: d.how, band: d.band,
    standing, staggered: d.raiders.filter(r => r.down).length,
    hits: d.hits, nerve: Math.max(0, d.nerve), nerveMax: d.nerveMax,
    press: d.press, pressMax: PRESS_SECONDS, hesitate: d.stall,
    age: d.age, left: d.phase === 'raid' ? Math.max(0, RAID_SECONDS - d.age) : 0,
    radioLeft: d.phase === 'radio' ? Math.max(0, d.wait) : 0,
    quietLeft: d.phase === 'quiet' ? Math.max(0, d.wait) : 0,
    raiders: d.raiders.map(r => ({id: r.id, slot: r.slot, leader: r.leader, x: r.x, z: r.z,
      hp: r.hp, maxHp: r.maxHp, down: r.down})),
    result: outlawOutcome(d),
    events: d.events.map(e => ({...e}))
  };
}
