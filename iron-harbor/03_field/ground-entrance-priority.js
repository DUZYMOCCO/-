// 非公開・ローカルオプトイン用の地上入口コーディネータ（DOM / WebGL 非依存）。
// 同じ地上に複数の地上入口（塩湖入口B / 瓦礫の海の路上入口 / 葉の海ルート）が
// 同時に opt-in されたときの規則をここだけで決める。
//   - 同じ地上で複数の入口が成立した場合は GROUND_ENTRANCE_PRIORITY の先頭を優先する。
//   - ただし、実際に成立している場所（入口ごとの実座標と表示半径）が重なる入口どうしは
//     優先順位で相手を隠さず、両方を表示・操作できる。先に開いた1つだけが所有権を持つ。
//     離れた場所にある入口の優先順位は従来のまま変えない。
//   - どれか1つが開いている間は、他の入口を表示・クリック・キー入力で反応させない。
// 座標・セーブ・進行・既存シーン・既存UIには触れない。既定の index/startup からは
// 読み込まれず、各 opt-in プラグインからのみ使う。既定では三入口とも無効のまま。
export const GROUND_ENTRANCE_PRIORITY = Object.freeze(['salt-branch', 'rubble-road', 'leaf-route']);

const STATE = new WeakMap();

function recordFor(host) {
  if (!host || (typeof host !== 'object' && typeof host !== 'function')) return null;
  let record = STATE.get(host);
  if (!record) {
    record = { open: null, entries: new Map() };
    STATE.set(host, record);
  }
  return record;
}

function isGroundEntranceId(id) {
  return typeof id === 'string' && GROUND_ENTRANCE_PRIORITY.includes(id);
}

// 入口の実座標（既存定義から渡された値）を読み取り専用で保持する。
// 不正値は null として扱い、従来どおり優先順位だけで判定する。
function spotFor(spot) {
  if (!spot || typeof spot !== 'object') return null;
  const x = Number(spot.x);
  const z = Number(spot.z);
  const r = Number(spot.r);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r) || !(r > 0)) return null;
  return Object.freeze({x, z, r});
}

// 2つの入口の「表示・操作できる場所」が実際に重なるか。
// 座標も半径も既存定義由来の値だけで、ここでは新しい地点を作らない。
export function groundEntranceSpotsOverlap(a, b) {
  if (!a || !b) return false;
  if (![a.x, a.z, a.r, b.x, b.z, b.r].every(value => typeof value === 'number' && Number.isFinite(value))) return false;
  if (!(a.r > 0) || !(b.r > 0)) return false;
  return Math.hypot(a.x - b.x, a.z - b.z) <= a.r + b.r;
}

// 各入口の「現在の地上条件で成立しているか」を共有する。開閉の所有権は触らない。
// spot はその入口が実座標で成立している場所（表示半径を含む）。省略時は従来の優先順位のみ。
export function publishGroundEntrance(host, id, { eligible = false, spot = null } = {}) {
  if (!isGroundEntranceId(id)) return false;
  const record = recordFor(host);
  if (!record) return false;
  const current = record.entries.get(id) ?? { eligible: false, open: false, spot: null };
  record.entries.set(id, {
    eligible: eligible === true,
    open: current.open === true,
    spot: spotFor(spot),
  });
  return true;
}

// この入口より優先順位が高く、かつ同じ場所に重なっていない入口が成立しているか。
// 同じ場所に重なる入口は、実ユーザーから同時に見えるのが自然なので相手を隠さない。
function blockedByHigherPriority(record, id) {
  const selfSpot = record.entries.get(id)?.spot ?? null;
  for (const other of GROUND_ENTRANCE_PRIORITY) {
    if (other === id) break;
    const entry = record.entries.get(other);
    if (entry?.eligible !== true) continue;
    if (groundEntranceSpotsOverlap(selfSpot, entry.spot ?? null)) continue;
    return true;
  }
  return false;
}

// 入口を開く直前に所有権を取る。別の入口が開いている、または同じ地上で
// 優先順位の高い入口が（重ならない場所で）成立しているときは開かせない。
export function claimGroundEntrance(host, id) {
  if (!isGroundEntranceId(id)) return false;
  const record = recordFor(host);
  if (!record) return false;
  if (record.open && record.open !== id) return false;
  if (record.open === id) return true;
  if (blockedByHigherPriority(record, id)) return false;
  record.open = id;
  const current = record.entries.get(id) ?? { eligible: false, open: false, spot: null };
  record.entries.set(id, {
    eligible: current.eligible === true,
    open: true,
    spot: current.spot ?? null,
  });
  return true;
}

export function releaseGroundEntrance(host, id) {
  if (!isGroundEntranceId(id)) return false;
  const record = recordFor(host);
  if (!record) return false;
  if (record.open === id) record.open = null;
  const current = record.entries.get(id);
  if (current) record.entries.set(id, {
    eligible: current.eligible === true,
    open: false,
    spot: current.spot ?? null,
  });
  return true;
}

export function activeGroundEntrance(host) {
  const record = recordFor(host);
  return record?.open ?? null;
}

// この入口を今表示・操作してよいか。別入口が開いていれば常に false。
// 自分が成立していて、より優先順位の高い入口が同じ場所に重ならず成立していれば false。
// 同じ場所に重なる入口どうしは、先に開いた1つだけが所有権を持つ。
export function groundEntranceAllowed(host, id) {
  if (!isGroundEntranceId(id)) return false;
  const record = recordFor(host);
  if (!record) return true;
  if (record.open && record.open !== id) return false;
  if (record.entries.get(id)?.eligible !== true) return true;
  return !blockedByHigherPriority(record, id);
}
