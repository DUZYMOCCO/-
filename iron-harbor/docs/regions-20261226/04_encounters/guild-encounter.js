// 実戦の討伐結果とハンターギルドの契約を結ぶ純粋な規則＋保存境界。
// 通常のゲームプレイで無法者の一団を「退かせた」時だけ証拠を残し、受注中の
// 実戦連携契約（手書き賞金首Bランク見本）を受取待ちへ進める。
// ギルド貨の会計（hunter-guild.js）とは別キーで、作業場・遺棄車体・防衛記録には触れない。
import { NAMED_CONTRACTS, contractById, readGuild, resolveContract } from './hunter-guild.js';

export const EVIDENCE_KEY = 'metal-tank-trial-20261226:guild-encounter:v1';
export const EVIDENCE_VERSION = 1;
export const OUTLAW_BAND_ENCOUNTER = 'outlaw-band';
// outlaw-raids.js が実際に出す退散理由。通過（press）や模擬報告は証拠にしない。
export const ROUT_HOWS = Object.freeze(['leader', 'nerve', 'patience', 'downed']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const natural = (n, max = 1000000000) => Number.isSafeInteger(n) && n >= 0 && n <= max;

function contractsFor(encounter) {
  return NAMED_CONTRACTS.filter(contract => contract.evidence === encounter);
}

export function linkedContractId(encounter = OUTLAW_BAND_ENCOUNTER) {
  return contractsFor(encounter)[0]?.id ?? null;
}

export function emptyEvidence() {
  return { version: EVIDENCE_VERSION, cleared: {} };
}

// 保存された証拠は契約・遭遇・退散理由・件数まで読み戻して検証する。
// 不正な行は落とし、別の遭遇や理由の証拠を討伐として扱わない。
export function normaliseEvidence(raw) {
  if (!object(raw) || raw.version !== EVIDENCE_VERSION || !object(raw.cleared)) return emptyEvidence();
  const cleared = {};
  for (const [id, entry] of Object.entries(raw.cleared)) {
    const contract = contractById(id);
    if (!contract?.evidence || !object(entry)) continue;
    if (entry.contract !== id || entry.encounter !== contract.evidence) continue;
    if (!ROUT_HOWS.includes(entry.how)) continue;
    if (!natural(entry.hits) || !natural(entry.band) || !natural(entry.day)) continue;
    cleared[id] = {
      contract: id, encounter: contract.evidence, how: entry.how,
      hits: entry.hits, band: entry.band, day: entry.day,
    };
  }
  return { version: EVIDENCE_VERSION, cleared };
}

export function readEvidence(storage) {
  try {
    return normaliseEvidence(JSON.parse(storage?.getItem(EVIDENCE_KEY) ?? 'null'));
  } catch {
    return emptyEvidence();
  }
}

export function writeEvidence(storage, ledger) {
  const clean = normaliseEvidence(ledger);
  const given = object(ledger?.cleared) ? Object.keys(ledger.cleared).length : 0;
  if (Object.keys(clean.cleared).length !== given) return false;
  const raw = JSON.stringify(clean);
  try {
    storage?.setItem(EVIDENCE_KEY, raw);
    return storage?.getItem(EVIDENCE_KEY) === raw;
  } catch {
    return false;
  }
}

export function clearEvidence(storage, ids) {
  const ledger = readEvidence(storage);
  let changed = false;
  for (const id of ids) {
    if (ledger.cleared[id]) {
      delete ledger.cleared[id];
      changed = true;
    }
  }
  return changed ? writeEvidence(storage, ledger) : true;
}

// 本物の退散イベントだけを記録する。受注前の退散や通過は記録しない。
// 返り値の recorded は今回証拠を書いた契約ID。保存に失敗した時は ok:false。
export function recordOutlawRout(storage, { how, hits = 0, band = 0, day = 0 } = {}) {
  if (!ROUT_HOWS.includes(how)) return { ok: false, reason: 'not-a-rout', recorded: [], stored: false };
  const guild = readGuild(storage);
  if (!guild) return { ok: false, reason: 'no-guild', recorded: [], stored: false };
  const ledger = readEvidence(storage);
  const recorded = [];
  for (const contract of contractsFor(OUTLAW_BAND_ENCOUNTER)) {
    if (guild.contracts[contract.id]?.status !== 'accepted') continue;
    if (guild.paid[contract.id]) continue;
    if (ledger.cleared[contract.id]) continue;
    ledger.cleared[contract.id] = {
      contract: contract.id, encounter: contract.evidence, how,
      hits: natural(hits) ? hits : 0, band: natural(band) ? band : 0,
      day: natural(day) ? day : 0,
    };
    recorded.push(contract.id);
  }
  if (!recorded.length) return { ok: true, reason: null, recorded, stored: false };
  const stored = writeEvidence(storage, ledger);
  return { ok: stored, reason: stored ? null : 'evidence-not-saved', recorded: stored ? recorded : [], stored };
}

// 受注中で、対応する実戦の証拠がある契約だけを resolveContract で報告済みにする。
// state を直接進める（保存は呼び出し側が writeGuild で1回だけ行う）。
export function resolveEvidenceContracts(state, storage, gameDay = state?.day ?? 0) {
  const evidence = readEvidence(storage);
  const resolved = [];
  for (const contract of NAMED_CONTRACTS) {
    if (!contract.evidence) continue;
    if (state?.contracts?.[contract.id]?.status !== 'accepted') continue;
    const entry = evidence.cleared[contract.id];
    if (!entry || entry.encounter !== contract.evidence) continue;
    const result = resolveContract(state, contract.id, gameDay, { evidence: contract.evidence });
    if (result.ok) resolved.push(contract.id);
  }
  return { resolved };
}
