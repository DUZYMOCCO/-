// ハンターギルドの賞金掲示板。架空の契約規則だけを持つ純粋なモジュール。
// DOM・描画・実時刻・保存グローバルには触れない。呼び出し側が storage を渡す。
// 常設の名つき契約と、ゲーム日から決定論的に作る回転契約を扱う。
// 手作りの物語ランク（ボス）は別レーンの担当なので、ここでは作らない。
// 賞金は町の鉄片・鉄殻とは別会計の「ギルド貨」で、契約IDごとに一度だけ支払う。
// 手書き賞金首のBランク見本（真鍮の判事）は実戦連携の別枠として掲示し、
// 受注・報告・受取の記録だけをこの会計で扱う（実戦の証拠は guild-encounter.js）。
import { BRASS_VERDICT } from './named-bounty.js';

export const GUILD_KEY = 'metal-tank-trial-20261226:hunter-guild:v1';
export const GUILD_VERSION = 1;
export const ROTATIONS_PER_DAY = 3;
export const GUILD_CURRENCY = 'guild';

export const RANKS = Object.freeze([
  Object.freeze({id:'bronze', label:'銅', order:0, min:40, max:70}),
  Object.freeze({id:'silver', label:'銀', order:1, min:90, max:140}),
  Object.freeze({id:'gold', label:'金', order:2, min:160, max:240}),
]);
export const REGIONS = Object.freeze(['泥炭窪','錆ヶ浜','灰羽の丘','鉄鳴き坑','灯落としの谷']);
export const CONTRACT_STATUSES = Object.freeze(['open','accepted','resolved','paid']);

const CREATURES = Object.freeze(['鉄猪','驢馬','狼','山羊','亀']);
const TRACES = Object.freeze(['左履帯に補修痕','右車輪に泥詰まり','前照灯の片側が欠け','装甲板に青い塗料','排気に塩の結晶']);
const TIMES = Object.freeze(['夜明け前','昼下がり','日没後','真夜中']);
const SIGNS = Object.freeze(['折れ杭','油膜の水たまり','壁の擦り跡','落ちた鋲','焦げた藁']);

const rankById = id => RANKS.find(rank => rank.id === id) ?? RANKS[0];

// 常設の名つき契約。物語ではなく、どの日にも同じ内容で掲示される短期の賞金。
const PERMANENT_DEFS = Object.freeze([
  Object.freeze({slug:'north-slope-boar', name:'北坂の灰鉄猪', rank:'bronze', region:'灰羽の丘',
    clue:'北坂の切り通しに夜ごと蹄の跡。積荷を荒らす前に止めたい。',
    chassis:{code:'T-04', width:0.42, trace:'左履帯に補修痕'}, payout:60}),
  Object.freeze({slug:'lakeside-rust-wolf', name:'湖岸道の錆狼', rank:'silver', region:'灯落としの谷',
    clue:'湖岸道の反射板が毎晩鳴る。塩を舐めた車台が一台、往復している。',
    chassis:{code:'T-07', width:0.55, trace:'前照灯の片側が欠け'}, payout:110}),
  Object.freeze({slug:'iron-cry-turtle', name:'鉄鳴き坑の古亀', rank:'gold', region:'鉄鳴き坑',
    clue:'坑口の鉄骨が軋む。装甲を背負ったまま坑道をふさいでいる。',
    chassis:{code:'T-09', width:0.68, trace:'装甲板に青い塗料'}, payout:200}),
]);

export const PERMANENT_CONTRACTS = Object.freeze(PERMANENT_DEFS.map(def => Object.freeze({
  id:'permanent:' + def.slug, kind:'permanent', name:def.name, rank:def.rank,
  rankLabel:rankById(def.rank).label, region:def.region, clue:def.clue,
  chassis:Object.freeze({code:def.chassis.code, width:def.chassis.width, trace:def.chassis.trace}),
  payout:def.payout, currency:GUILD_CURRENCY, day:null,
})));

// 手書き賞金首のBランク見本を、通常の無法者の一団（北の道）と結びつける契約。
// 討伐報告は模擬ではなく、実戦で一団を退かせた時だけ guild-encounter.js が書く。
export const NAMED_CONTRACTS = Object.freeze([
  Object.freeze({
    id:BRASS_VERDICT.id, kind:'named', name:BRASS_VERDICT.alias,
    rank:BRASS_VERDICT.rank, rankLabel:BRASS_VERDICT.rank, region:'ロカ・北の道',
    clue:'北の道を塞ぐ無法者の一団。旗手が真鍮の判を提げている。一団を退かせて戻れば受取待ちになる。',
    chassis:Object.freeze({code:'T-11', width:0.58, trace:'真鍮の判を提げた旗手'}),
    payout:160, currency:GUILD_CURRENCY, day:null, evidence:'outlaw-band',
  }),
]);

const clampDay = value => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1000000000, Math.trunc(n)));
};

// 32bit mix so consecutive game days do not share a visible pattern.
function daySeed(day) {
  let h = (Math.imul(day >>> 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h >>> 0;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Same game day in, same board out. The day is the only input.
export function boardForDay(gameDay = 0) {
  const day = clampDay(gameDay);
  const rng = makeRng(daySeed(day));
  const regions = shuffle(rng, [...REGIONS]);
  const creatures = shuffle(rng, [...CREATURES]);
  const rotating = [];
  for (let slot = 0; slot < ROTATIONS_PER_DAY; slot++) {
    const rank = RANKS[Math.floor(rng() * RANKS.length) % RANKS.length];
    const region = regions[slot % regions.length];
    const creature = creatures[slot % creatures.length];
    const code = 'T-' + String(1 + Math.floor(rng() * 12)).padStart(2, '0');
    const width = Math.round((0.32 + rng() * 0.42) * 100) / 100;
    const trace = pick(rng, TRACES);
    const sign = pick(rng, SIGNS);
    const time = pick(rng, TIMES);
    const payout = Math.round((rank.min + rng() * (rank.max - rank.min)) / 10) * 10;
    rotating.push(Object.freeze({
      id:'rotating:' + day + ':' + slot, kind:'rotating', name:region + 'の' + creature,
      rank:rank.id, rankLabel:rank.label, region,
      clue:time + '、' + region + 'の' + sign + 'の先。車台痕は幅' + width.toFixed(2) + 'm、' + trace + '。',
      chassis:Object.freeze({code, width, trace}),
      payout, currency:GUILD_CURRENCY, day,
    }));
  }
  return {day, permanent:PERMANENT_CONTRACTS, rotating:Object.freeze(rotating)};
}

// Stable ID lookup. A rotating contract carries its game day inside the ID, so an
// accepted contract still resolves after the board has moved to another day.
export function contractById(id) {
  if (typeof id !== 'string') return null;
  const permanent = PERMANENT_CONTRACTS.find(contract => contract.id === id);
  if (permanent) return permanent;
  const named = NAMED_CONTRACTS.find(contract => contract.id === id);
  if (named) return named;
  const match = /^rotating:(\d{1,10}):(\d)$/.exec(id);
  if (!match) return null;
  const day = Number(match[1]);
  const slot = Number(match[2]);
  if (!Number.isFinite(day) || slot < 0 || slot >= ROTATIONS_PER_DAY) return null;
  return boardForDay(day).rotating[slot] ?? null;
}

function publicContract(contract) {
  return {
    id:contract.id, kind:contract.kind, name:contract.name, rank:contract.rank,
    rankLabel:contract.rankLabel, region:contract.region, clue:contract.clue,
    chassis:{code:contract.chassis.code, width:contract.chassis.width, trace:contract.chassis.trace},
    payout:contract.payout, currency:contract.currency, day:contract.day ?? null,
    ...(contract.evidence ? {evidence:contract.evidence} : {}),
  };
}

export function createGuild(gameDay = 0) {
  return {version:GUILD_VERSION, day:clampDay(gameDay), contracts:{}, paid:{}, ledger:[]};
}

export function setGameDay(state, gameDay) {
  if (!state) return 0;
  state.day = clampDay(gameDay);
  return state.day;
}

function statusOf(state, id) {
  if (state.paid[id]) return 'paid';
  return state.contracts[id]?.status ?? 'open';
}

function payoutStateFor(status) {
  if (status === 'paid') return 'paid';
  if (status === 'resolved') return 'claimable';
  return 'unpaid';
}

export function acceptContract(state, id, gameDay = state?.day ?? 0) {
  const contract = contractById(id);
  if (!state || !contract) return {ok:false, reason:'unknown'};
  if (contract.kind === 'rotating' && contract.day !== clampDay(gameDay)) return {ok:false, reason:'not-today'};
  if (state.paid[id]) return {ok:false, reason:'paid'};
  const current = state.contracts[id];
  if (current) return {ok:false, reason:'already-' + current.status};
  state.contracts[id] = {status:'accepted', acceptedDay:clampDay(gameDay), resolvedDay:null, paidDay:null};
  return {ok:true, reason:null, status:'accepted', contract:publicContract(contract)};
}

export function resolveContract(state, id, gameDay = state?.day ?? 0, opts = {}) {
  const contract = contractById(id);
  if (!state || !contract) return {ok:false, reason:'unknown'};
  if (state.paid[id]) return {ok:false, reason:'paid'};
  const entry = state.contracts[id];
  if (!entry) return {ok:false, reason:'not-accepted'};
  if (entry.status !== 'accepted') return {ok:false, reason:'already-' + entry.status};
  // 実戦連携の契約は、本物の討伐の証拠が渡された時だけ報告できる。
  if (contract.evidence && opts?.evidence !== contract.evidence) {
    return {ok:false, reason:'needs-encounter'};
  }
  entry.status = 'resolved';
  entry.resolvedDay = clampDay(gameDay);
  return {ok:true, reason:null, status:'resolved', contract:publicContract(contract)};
}

// One payment per stable contract ID, ever. The paid ledger is checked before the
// contract entry, so a lost or duplicated entry cannot pay the same ID twice.
export function claimContract(state, id, gameDay = state?.day ?? 0) {
  const contract = contractById(id);
  if (!state || !contract) return {ok:false, reason:'unknown', amount:0};
  if (state.paid[id]) return {ok:false, reason:'already-paid', amount:0};
  const entry = state.contracts[id];
  if (!entry) return {ok:false, reason:'not-accepted', amount:0};
  if (entry.status !== 'resolved') {
    return {ok:false, reason:entry.status === 'accepted' ? 'not-resolved' : 'already-' + entry.status, amount:0};
  }
  const day = clampDay(gameDay);
  state.paid[id] = {amount:contract.payout, day};
  entry.status = 'paid';
  entry.paidDay = day;
  state.ledger.push({id, amount:contract.payout, day});
  return {ok:true, reason:null, amount:contract.payout, currency:GUILD_CURRENCY, total:guildTotal(state)};
}

export function guildTotal(state) {
  return Object.values(state?.paid ?? {}).reduce((sum, paid) => {
    return sum + (Number.isFinite(paid?.amount) ? paid.amount : 0);
  }, 0);
}

function contractView(state, contract) {
  const entry = state.contracts[contract.id];
  const status = statusOf(state, contract.id);
  return {
    ...publicContract(contract), status, payoutState:payoutStateFor(status),
    acceptedDay:entry?.acceptedDay ?? null, resolvedDay:entry?.resolvedDay ?? null,
    paidDay:entry?.paidDay ?? null,
  };
}

export function guildView(state, gameDay = state?.day ?? 0) {
  const day = clampDay(gameDay);
  const board = boardForDay(day);
  const accepted = Object.keys(state?.contracts ?? {})
    .filter(id => state.contracts[id].status === 'accepted' || state.contracts[id].status === 'resolved')
    .map(id => contractById(id))
    .filter(Boolean)
    .map(contract => contractView(state, contract))
    .sort((a, b) => (a.acceptedDay ?? 0) - (b.acceptedDay ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    version:GUILD_VERSION, day,
    permanent:board.permanent.map(contract => contractView(state, contract)),
    rotating:board.rotating.map(contract => contractView(state, contract)),
    named:NAMED_CONTRACTS.map(contract => contractView(state, contract)),
    accepted,
    ledger:(state?.ledger ?? []).map(entry => ({...entry})),
    total:guildTotal(state),
    paidCount:Object.keys(state?.paid ?? {}).length,
    acceptedCount:accepted.filter(contract => contract.status === 'accepted').length,
    readyCount:accepted.filter(contract => contract.status === 'resolved').length,
  };
}

export function guildRecord(state) {
  const contracts = {};
  for (const [id, entry] of Object.entries(state?.contracts ?? {})) {
    contracts[id] = {
      status:entry.status, acceptedDay:clampDay(entry.acceptedDay),
      resolvedDay:entry.resolvedDay == null ? null : clampDay(entry.resolvedDay),
      paidDay:entry.paidDay == null ? null : clampDay(entry.paidDay),
    };
  }
  const paid = {};
  for (const [id, entry] of Object.entries(state?.paid ?? {})) {
    paid[id] = {amount:Math.max(0, Math.trunc(Number(entry?.amount) || 0)), day:clampDay(entry?.day)};
  }
  const ledger = (state?.ledger ?? []).map(entry => ({
    id:entry.id, amount:Math.max(0, Math.trunc(Number(entry?.amount) || 0)), day:clampDay(entry?.day),
  }));
  return {version:GUILD_VERSION, day:clampDay(state?.day ?? 0), contracts, paid, ledger};
}

export function writeGuild(storage, state) {
  try {
    if (!storage) return false;
    const raw = JSON.stringify(guildRecord(state));
    storage.setItem(GUILD_KEY, raw);
    return storage.getItem(GUILD_KEY) === raw;
  } catch {
    return false;
  }
}

// Fail closed: an unknown ID, a bad status or a mismatched payout rejects the whole
// record, because a half-trusted ledger could pay a contract twice.
function decodeGuild(text) {
  try {
    const raw = JSON.parse(text ?? 'null');
    if (!raw || raw.version !== GUILD_VERSION || !Number.isFinite(raw.day)) return null;
    if (typeof raw.contracts !== 'object' || raw.contracts === null) return null;
    if (typeof raw.paid !== 'object' || raw.paid === null) return null;
    if (!Array.isArray(raw.ledger)) return null;

    const state = createGuild(raw.day);
    for (const [id, entry] of Object.entries(raw.contracts)) {
      if (!contractById(id)) return null;
      if (!entry || !['accepted','resolved','paid'].includes(entry.status)) return null;
      if (!Number.isFinite(entry.acceptedDay)) return null;
      if (entry.status === 'accepted' && entry.resolvedDay != null) return null;
      if (entry.status === 'resolved' && !Number.isFinite(entry.resolvedDay)) return null;
      if (entry.status === 'paid' && (!Number.isFinite(entry.resolvedDay) || !Number.isFinite(entry.paidDay))) return null;
      state.contracts[id] = {
        status:entry.status, acceptedDay:clampDay(entry.acceptedDay),
        resolvedDay:entry.resolvedDay == null ? null : clampDay(entry.resolvedDay),
        paidDay:entry.paidDay == null ? null : clampDay(entry.paidDay),
      };
    }

    for (const [id, entry] of Object.entries(raw.paid)) {
      const contract = contractById(id);
      if (!contract || !entry || !Number.isFinite(entry.amount)) return null;
      if (Math.trunc(entry.amount) !== contract.payout) return null;
      state.paid[id] = {amount:contract.payout, day:clampDay(entry.day)};
      if (state.contracts[id]?.status !== 'paid') return null;
    }

    for (const entry of raw.ledger) {
      const contract = entry && contractById(entry.id);
      if (!contract || !Number.isFinite(entry.amount)) return null;
      if (Math.trunc(entry.amount) !== contract.payout) return null;
      state.ledger.push({id:entry.id, amount:contract.payout, day:clampDay(entry.day)});
    }

    // Exactly one ledger line per paid contract, and no paid contract without a line.
    const paidIds = Object.keys(state.paid);
    if (state.ledger.length !== paidIds.length) return null;
    for (const id of paidIds) {
      if (state.ledger.filter(entry => entry.id === id).length !== 1) return null;
    }
    for (const [id, entry] of Object.entries(state.contracts)) {
      if (entry.status === 'paid' && !state.paid[id]) return null;
    }
    return state;
  } catch {
    return null;
  }
}

export function readGuild(storage) {
  try { return decodeGuild(storage?.getItem(GUILD_KEY)); }
  catch { return null; }
}

// Build the operation from the current on-disk ledger, never the board's old
// display snapshot. Keep both the visible state and field evidence on failure.
export function updateGuild(storage, day, change) {
  const empty = createGuild(day);
  let prior = empty;
  try {
    if (!storage) return {ok:false, reason:'not-saved', state:prior};
    const raw = storage.getItem(GUILD_KEY);
    if (raw !== null) {
      const saved = decodeGuild(raw);
      if (!saved) return {ok:false, reason:'unreadable', state:prior};
      prior = saved;
    }
    const next = guildRecord(prior);
    setGameDay(next, day);
    const result = change(next);
    if (!result.ok) return {...result, state:prior};
    // Courtesy check for Web Storage implementations without an origin lock.
    if (storage.getItem(GUILD_KEY) !== raw)
      return {ok:false, reason:'changed', state:readGuild(storage) ?? prior};
    if (!writeGuild(storage, next)) return {ok:false, reason:'not-saved', state:prior};
    return {...result, state:next};
  } catch { return {ok:false, reason:'not-saved', state:prior}; }
}

export function clearGuild(storage) {
  try {
    storage?.removeItem(GUILD_KEY);
    return true;
  } catch {
    return false;
  }
}
