// 非公開試遊「ミナト3D回収 → シオ受渡し → 試遊キー受領票1枚 → 装甲」.
// Pure model only: no DOM, no clock, no random, no storage, no imports.
// State lives in this instance's memory. A reload starts empty again, so it
// can never add a second receipt or a second armor for the same collection ID.

export const ARMOR_PART = Object.freeze({
  id: 'shell',
  label: '鉄殻の装甲',
  cost: Object.freeze({shell: 1}),
  chassis: 'cart',
});

export const TRIAL_LIMITS = Object.freeze({
  receiptsPerCollection: 1,
  receiptsTotal: 1,
  armorTotal: 1,
  pickupTotal: 1,
});

const MAX_ID_LENGTH = 160;

function cleanId(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function copyEvent(event) {
  return {...event};
}

export function createArmorTrial() {
  const pickupIds = [];
  const handoverIds = [];
  let handoverEvents = 0;
  let receipt = null; // {collectionId, consumed}
  let receiptGranted = 0;
  let receiptConsumed = 0;
  let staged = false;
  let armors = [];
  let events = [];

  function log(type, fields = {}) {
    events.push({type, ...fields});
    if (events.length > 40) events.splice(0, events.length - 40);
  }

  // Called by the page wrapper ONLY after the existing 3D flow.collect()
  // actually returned a reward for the drop that was on screen.
  function recordPickup({collectionId, materials} = {}) {
    const id = cleanId(collectionId);
    if (!id || id.length > MAX_ID_LENGTH) return {ok: false, reason: 'invalid-collection-id'};
    const shell = Number(materials?.shell);
    if (!Number.isFinite(shell) || shell <= 0) return {ok: false, reason: 'no-shell-reward'};
    if (pickupIds.includes(id)) return {ok: false, reason: 'duplicate-pickup'};
    if (pickupIds.length >= TRIAL_LIMITS.pickupTotal) return {ok: false, reason: 'pickup-limit'};
    pickupIds.push(id);
    log('pickup-recorded', {collectionId: id});
    return {ok: true, collectionId: id, pickupCount: pickupIds.length};
  }

  // Requires both a recorded actual pickup and the Shio return evidence.
  // Repeating it for the same collection ID never grants another receipt.
  function noteHandoverSuccess({collectionId} = {}) {
    const id = cleanId(collectionId);
    if (!id) return {ok: false, reason: 'invalid-collection-id'};
    if (!pickupIds.includes(id)) return {ok: false, reason: 'pickup-not-recorded'};
    if (handoverIds.includes(id)) return {ok: false, reason: 'already-handed-over'};
    if (handoverIds.length >= TRIAL_LIMITS.receiptsPerCollection) return {ok: false, reason: 'handover-limit'};
    handoverIds.push(id);
    handoverEvents++;
    log('handover-success', {collectionId: id});
    if (receiptGranted < TRIAL_LIMITS.receiptsTotal) {
      receipt = {collectionId: id, consumed: false};
      receiptGranted++;
      log('receipt-granted', {collectionId: id, count: 1});
      return {ok: true, collectionId: id, receiptGranted: true, receiptCount: 1};
    }
    return {ok: true, collectionId: id, receiptGranted: false, receiptCount: 0};
  }

  // Pure read of the existing flow snapshot. It is evidence, not a command:
  // empty cargo, an earlier branch entry or a fresh model have no receipt.
  function syncFlow(snapshot) {
    const s = snapshot;
    if (!s || typeof s !== 'object') return {ok: false, reason: 'no-snapshot'};
    if (s.onBranch) return {ok: false, reason: 'on-branch'};
    const atShio = s.walkPhase === 'done' && s.returned === true;
    const carriesOne = s.collected === true && s.collectedCount === 1;
    if (!atShio) return {ok: false, reason: 'not-at-shio'};
    if (!carriesOne) return {ok: false, reason: 'empty-load'};
    if (pickupIds.length === 0) return {ok: false, reason: 'pickup-not-recorded'};
    return noteHandoverSuccess({collectionId: pickupIds[0]});
  }

  function stageArmor() {
    if (!receipt) return {ok: false, reason: 'no-receipt'};
    if (receipt.consumed) return {ok: false, reason: 'already-consumed'};
    if (armors.length) return {ok: false, reason: 'already-confirmed'};
    if (staged) return {ok: false, reason: 'already-staged'};
    staged = true;
    log('armor-staged', {collectionId: receipt.collectionId});
    return {ok: true, stage: 'staged', collectionId: receipt.collectionId};
  }

  // Taking the tentative armor back never consumes the receipt.
  function unstageArmor() {
    if (!staged) return {ok: false, reason: 'not-staged'};
    if (armors.length) return {ok: false, reason: 'already-confirmed'};
    staged = false;
    log('armor-unstaged', {collectionId: receipt?.collectionId ?? null});
    return {ok: true, stage: receipt ? 'receipt' : 'none'};
  }

  function confirmArmor({part = ARMOR_PART.id} = {}) {
    if (part !== ARMOR_PART.id) return {ok: false, reason: 'wrong-part'};
    if (!receipt) return {ok: false, reason: 'no-receipt'};
    if (receipt.consumed) return {ok: false, reason: 'already-consumed'};
    if (armors.length) return {ok: false, reason: 'already-confirmed'};
    if (!staged) return {ok: false, reason: 'not-staged'};
    const id = receipt.collectionId;
    if (!pickupIds.includes(id) || !handoverIds.includes(id)) {
      return {ok: false, reason: 'no-handover'};
    }
    if (receiptConsumed >= TRIAL_LIMITS.receiptsTotal) {
      return {ok: false, reason: 'consumption-limit'};
    }
    receipt.consumed = true;
    receiptConsumed++;
    staged = false;
    armors = [{
      id: `armor:${ARMOR_PART.id}:${id}`,
      collectionId: id,
      part: ARMOR_PART.id,
      label: ARMOR_PART.label,
    }];
    log('armor-confirmed', {collectionId: id, part: ARMOR_PART.id, count: 1});
    return {ok: true, part: ARMOR_PART.id, collectionId: id, armorCount: 1};
  }

  function snapshot() {
    const collected = armors.length > 0;
    const activeId = receipt?.collectionId ?? handoverIds.at(-1) ?? pickupIds.at(-1) ?? null;
    const handoverOk = Boolean(activeId && handoverIds.includes(activeId));
    const stage = collected ? 'confirmed'
      : staged ? 'staged'
        : receipt && !receipt.consumed ? 'receipt'
          : handoverIds.length > 0 ? 'handed-over'
            : 'locked';
    const diagramArmor = (staged && !collected) || collected ? ARMOR_PART.id : 'bare';
    return {
      pickup: {
        count: pickupIds.length,
        collectionId: pickupIds.at(-1) ?? null,
        ids: pickupIds.slice(),
      },
      handover: {
        count: handoverEvents,
        success: handoverOk,
        collectionId: handoverOk ? activeId : null,
        ids: handoverIds.slice(),
      },
      receipt: {
        granted: receiptGranted,
        outstanding: receipt && !receipt.consumed ? 1 : 0,
        consumed: receiptConsumed,
        collectionId: receipt ? receipt.collectionId : null,
      },
      stage,
      staged: Boolean(staged && !collected),
      armorCount: armors.length,
      armor: armors[0] ? {...armors[0]} : null,
      armors: armors.map(a => ({...a})),
      diagram: {
        armor: diagramArmor,
        part: ARMOR_PART.id,
        tentative: Boolean(staged && !collected),
        confirmed: collected,
      },
      canStage: Boolean(receipt && !receipt.consumed && !staged && !collected),
      canUnstage: Boolean(staged && !collected),
      canConfirm: Boolean(staged && receipt && !receipt.consumed && !collected),
      events: events.slice(-20).map(copyEvent),
    };
  }

  return {
    recordPickup,
    noteHandoverSuccess,
    syncFlow,
    stageArmor,
    unstageArmor,
    confirmArmor,
    snapshot,
  };
}
