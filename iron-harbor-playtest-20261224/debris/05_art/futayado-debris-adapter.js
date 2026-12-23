// 非公開アダプター（候補・本編未接続）: フタヤドの破片演出を、既存の
// 戦闘スナップショットや破壊通知に「接続できる」形にする。見た目は
// 既存の createFutayadoDebris / createFutayadoDebrisLifecycle のまま使い、
// ここでは色・形・材質・照明を一切持たない。
//
// 破片イベントの寿命と回収物の寿命を切り離す:
//  - 破片は「破壊イベントID」ごとに一度だけ発生し、TTL・消去・画面退避で
//    破棄されても、アダプター側のイベント記憶が同じIDを二度と発火させない。
//  - スナップショットや通知は読むだけで、戦闘状態・drops（回収物）・回収済み
//    フラグを書き換えないし、回収・削除のAPIも持たない。
//  - 退避（画面非表示）・画面再開（再マウント）・二重通知でも再発火しない。
//  - 破片が消えても既存の回収物（鉄殻）はそのまま残る。
import {
  DEBRIS_EVENT_MEMORY,
  createFutayadoDebrisLifecycle,
} from './futayado-debris.js';

export const FUTAYADO_ENEMY_ID = 'east-cache-limpet';
export const WRECK_EVENT_PREFIX = 'futayado-wreck:';
export const WRECK_EVENT_MEMORY = DEBRIS_EVENT_MEMORY;

function present(id) {
  return id !== null && id !== undefined && id !== '';
}

export function wreckEventId(sourceId) {
  if (!present(sourceId)) return null;
  const raw = String(sourceId);
  return raw.startsWith(WRECK_EVENT_PREFIX) ? raw : WRECK_EVENT_PREFIX + raw;
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

// 有界のイベントID記憶。破片インスタンス（Three メッシュやライフサイクル）の
// 外に置くので、画面退避で破片を破棄して再マウントしても同じIDを覚えている。
export function createWreckEventMemory({limit = WRECK_EVENT_MEMORY} = {}) {
  const cap = Math.max(1, Math.floor(Number(limit) || WRECK_EVENT_MEMORY));
  const order = [];
  const ids = new Set();
  return {
    spend(eventId) {
      if (!present(eventId)) return false;
      const key = String(eventId);
      if (ids.has(key)) return false;
      ids.add(key);
      order.push(key);
      if (order.length > cap) ids.delete(order.shift());
      return true;
    },
    has(eventId) {
      return present(eventId) && ids.has(String(eventId));
    },
    state() {
      return {limit: cap, size: order.length, spent: order.slice()};
    },
    reset() {
      order.length = 0;
      ids.clear();
    },
    get size() {
      return order.length;
    },
  };
}

function snapshotPhase(snapshot) {
  if (!snapshot || snapshot.phase !== 'encounter' || snapshot.onBranch !== true || !snapshot.battle) {
    return 'hidden';
  }
  const enemy = Array.isArray(snapshot.battle.enemies) ? snapshot.battle.enemies[0] : null;
  if (enemy && enemy.hp > 0) return enemy.hp < enemy.maxHp ? 'damaged' : 'intact';
  return 'hidden';
}

// 既存の encounterView スナップショット（createPortCache().snapshot()）から、
// フタヤドの破壊候補を読むだけ。drops は複製して返し、元状態には触れない。
export function wreckCandidateFromSnapshot(snapshot, {enemyId = FUTAYADO_ENEMY_ID} = {}) {
  if (!snapshot || snapshot.phase !== 'encounter' || snapshot.onBranch !== true) return null;
  if (snapshot.collected || !snapshot.battle) return null;
  const drops = Array.isArray(snapshot.battle.drops) ? snapshot.battle.drops : [];
  const item = drops.find((d) => d && d.enemyId === enemyId && d.materials && d.materials.shell > 0);
  if (!item || !present(item.id)) return null;
  return {
    eventId: wreckEventId(item.id),
    sourceId: String(item.id),
    enemyId: item.enemyId,
    phase: 'wreck',
    x: finiteOr(item.x, 0),
    z: finiteOr(item.z, 0),
    y: Number.isFinite(item.y) ? item.y : undefined,
    materials: {...item.materials},
  };
}

// 既存の戦闘イベント（type:'drop'）を破片の発生通知として読むだけ。
// 他種のイベントや別の敵、回収通知は無視する。
export function wreckCandidateFromEvent(event, {enemyId = FUTAYADO_ENEMY_ID} = {}) {
  if (!event || event.type !== 'drop' || !present(event.id)) return null;
  if (event.enemyId && event.enemyId !== enemyId) return null;
  const materials = event.materials || {};
  if (!(materials.shell > 0)) return null;
  return {
    eventId: wreckEventId(event.id),
    sourceId: String(event.id),
    enemyId: event.enemyId || enemyId,
    phase: 'wreck',
    x: Number.isFinite(event.x) ? event.x : undefined,
    z: Number.isFinite(event.z) ? event.z : undefined,
    y: Number.isFinite(event.y) ? event.y : undefined,
    materials: {...materials},
  };
}

// 破片アダプター本体。mount は Three 用の createFutayadoDebris(T, scene, opts) を
// 包む関数、または何もしなければヘッドレスの lifecycle を作る。既存の debris
// インスタンスを渡すこともできる。アダプターは破片だけを管理し、回収物には
// 一切の書き込みAPIを持たない。
export function createFutayadoDebrisAdapter({
  mount = null,
  debris = null,
  memory = null,
  eventLimit = WRECK_EVENT_MEMORY,
  visible = true,
  enemyId = FUTAYADO_ENEMY_ID,
} = {}) {
  if (mount !== null && debris !== null) {
    throw new TypeError('pass either mount or debris, not both');
  }
  const events = memory || createWreckEventMemory({limit: eventLimit});
  let current = debris;
  let mounted = Boolean(debris);
  let shown = visible !== false;
  let disposed = false;
  let lastSnapshot = null;
  let lastCandidate = null;
  let bursts = 0;
  let suspends = 0;
  let resumes = 0;
  // 移植時の計測用: 破片インスタンスの生成と解放の回数。常に
  // mounts - releases === (mounted ? 1 : 0) になるように保つ。
  let mounts = debris ? 1 : 0;
  let releases = 0;

  function makeDefault() {
    return createFutayadoDebrisLifecycle();
  }

  function ensureMounted() {
    if (current || disposed) return current;
    const factory = mount || makeDefault;
    current = factory();
    mounted = Boolean(current);
    if (current) mounts++;
    return current;
  }

  function poseFor(candidate) {
    let x = candidate.x;
    let z = candidate.z;
    let y = candidate.y;
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      const previous = lastCandidate && lastCandidate.sourceId === candidate.sourceId ? lastCandidate : null;
      const fromSnapshot = lastSnapshot?.battle?.drops?.find?.((d) => d && d.id === candidate.sourceId);
      if (!Number.isFinite(x)) x = finiteOr(fromSnapshot?.x, finiteOr(previous?.x, 0));
      if (!Number.isFinite(z)) z = finiteOr(fromSnapshot?.z, finiteOr(previous?.z, 0));
      if (!Number.isFinite(y)) y = Number.isFinite(fromSnapshot?.y) ? fromSnapshot.y : previous?.y;
    }
    const pose = {x, z};
    if (Number.isFinite(y)) pose.y = y;
    return pose;
  }

  function releaseCurrent() {
    if (!current) return {cleared: false, released: false};
    let cleared = false;
    if (typeof current.sync === 'function') {
      const result = current.sync({phase: 'hidden', eventId: null, pose: null, previewVisible: false});
      cleared = Boolean(result?.cleared);
    }
    if (typeof current.dispose === 'function') current.dispose();
    else if (typeof current.reset === 'function') current.reset();
    else if (typeof current.clear === 'function') cleared = Boolean(current.clear()) || cleared;
    current = null;
    mounted = false;
    releases++;
    return {cleared, released: true};
  }

  // 移植先から明示的に初期化するための入口。既にマウント済みなら
  // 二重に生成せず true を返す。dispose 後は再初期化しない。
  function init() {
    if (disposed) return false;
    return Boolean(ensureMounted());
  }

  function syncChild(phase, candidate, {visibleNow}) {
    if (disposed) return {spawned: false, cleared: false};
    if (!visibleNow) {
      // 画面が隠れている間は新しい破片をマウントしない。新しい破壊は
      // 発火済みとして記録し、再表示で遅れて再発火しないようにする。
      if (candidate && !events.has(candidate.eventId)) events.spend(candidate.eventId);
      if (!current) return {spawned: false, cleared: false};
      const result = current.sync({phase: 'hidden', eventId: null, pose: null, previewVisible: false});
      return {spawned: false, cleared: Boolean(result?.cleared)};
    }
    const child = ensureMounted();
    if (!child) return {spawned: false, cleared: false};
    if (phase !== 'wreck' || !candidate) {
      const result = child.sync({phase: phase || 'hidden', eventId: null, pose: null, previewVisible: true});
      return {spawned: false, cleared: Boolean(result?.cleared)};
    }
    // 既に発火済みのIDは、再マウントされた破片（自前の記憶を持たない）に
    // 渡さない。これが退避・画面再開・二重通知での再発火を防ぐ。
    const spent = events.has(candidate.eventId);
    const result = child.sync({
      phase: 'wreck',
      eventId: spent ? null : candidate.eventId,
      pose: poseFor(candidate),
      previewVisible: true,
    });
    if (result?.spawned) {
      events.spend(candidate.eventId);
      bursts++;
    }
    return {spawned: Boolean(result?.spawned), cleared: Boolean(result?.cleared)};
  }

  function result(extra, candidate) {
    return {
      spawned: Boolean(extra.spawned),
      cleared: Boolean(extra.cleared),
      eventId: candidate ? candidate.eventId : null,
      sourceId: candidate ? candidate.sourceId : null,
    };
  }

  function observe(snapshot, {visible: shownNow = shown} = {}) {
    if (disposed) return result({spawned: false, cleared: false}, null);
    if (snapshot !== undefined) lastSnapshot = snapshot;
    shown = shownNow !== false;
    const candidate = wreckCandidateFromSnapshot(lastSnapshot, {enemyId});
    lastCandidate = candidate;
    return result(
      syncChild(candidate ? 'wreck' : snapshotPhase(lastSnapshot), candidate, {visibleNow: shown}),
      candidate,
    );
  }

  function notify(notification, {visible: shownNow = shown} = {}) {
    if (disposed) return result({spawned: false, cleared: false}, null);
    shown = shownNow !== false;
    const candidate = wreckCandidateFromEvent(notification, {enemyId});
    if (!candidate) return result({spawned: false, cleared: false, ignored: true}, null);
    lastCandidate = candidate;
    return result(syncChild('wreck', candidate, {visibleNow: shown}), candidate);
  }

  function suspend() {
    if (disposed) return {cleared: false, released: false};
    suspends++;
    shown = false;
    return releaseCurrent();
  }

  // 画面表示状態を変えずに破片インスタンスだけを解放する。イベント記憶は
  // 保持するので、同じ破壊イベントが再表示や再接続で再発火しない。
  function release() {
    if (disposed) return {cleared: false, released: false};
    return releaseCurrent();
  }

  function resume(snapshot, {visible: shownNow = true} = {}) {
    if (disposed) return result({spawned: false, cleared: false}, null);
    resumes++;
    shown = shownNow !== false;
    if (snapshot !== undefined) lastSnapshot = snapshot;
    if (lastSnapshot !== null) return observe(lastSnapshot, {visible: shown});
    if (!shown) return result({spawned: false, cleared: false}, null);
    ensureMounted();
    if (!lastCandidate) return result({spawned: false, cleared: false}, null);
    // 再マウント直後の破片は空だが、候補IDは発火済みなので増殖しない。
    return result(syncChild('wreck', lastCandidate, {visibleNow: true}), lastCandidate);
  }

  function update(dt) {
    if (disposed || !current || typeof current.update !== 'function') return null;
    return current.update(dt);
  }

  function clear() {
    if (!current || typeof current.clear !== 'function') return 0;
    return current.clear();
  }

  // 共有枠用ヘルパー: 許容する同時数を破片インスタンスへ渡すだけ。
  // 1体の呼び出し元はこれを呼ばないので、既存の見た目はそのまま。
  function limit(maxActive) {
    if (disposed || !current || typeof current.limit !== 'function') return 0;
    return current.limit(maxActive);
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    releaseCurrent();
    return true;
  }

  function metrics() {
    const child = current && typeof current.state === 'function' ? current.state() : null;
    const mem = typeof events.state === 'function' ? events.state() : {limit: eventLimit, size: 0};
    return {
      mounted: Boolean(current),
      visible: shown,
      disposed,
      mounts,
      releases,
      liveInstances: current ? 1 : 0,
      bursts,
      suspends,
      resumes,
      active: child ? child.active : 0,
      peak: child ? child.peak : 0,
      spawns: child ? child.spawns : 0,
      spentCount: mem.size,
      spentLimit: mem.limit,
    };
  }

  function state() {
    const child = current && typeof current.state === 'function' ? current.state() : null;
    const mem = events.state();
    return {
      mounted,
      visible: shown,
      disposed,
      active: child ? child.active : 0,
      bursts,
      suspends,
      resumes,
      mounts,
      releases,
      lastEventId: lastCandidate ? lastCandidate.eventId : null,
      lastSourceId: lastCandidate ? lastCandidate.sourceId : null,
      spentCount: mem.size,
      spentLimit: mem.limit,
      spentIds: mem.spent,
      child,
    };
  }

  return {
    init, release, metrics,
    observe, notify, suspend, resume, update, clear, limit, dispose, state,
    memory: events,
  };
}
