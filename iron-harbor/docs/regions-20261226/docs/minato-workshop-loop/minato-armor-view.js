// View helpers for the trial-only armor step. Reuses the existing workshop
// diagram (02_workshop/garage-art.js -> garageArt/armorStamp) and the existing
// crew-cart pictures. No new art, no DOM globals, no network.
import {garageArt, armorStamp} from '../../02_workshop/garage-art.js';
import {ARMOR_PART} from './minato-armor-model.js';

export const WORKSHOP_PROFILE = Object.freeze({
  chassis: 'cart',
  ribbon: false,
  coil: false,
});

export const EQUIP_IMAGES = Object.freeze({
  bare: '../../02_workshop/crew-cart-bare.webp',
  shell: '../../02_workshop/crew-cart-shell.webp',
});

const CONFIRM_STAMP_PART = Object.freeze({
  recipe: 'shell',
  serial: 1,
  trait: 'stubborn',
  coil: false,
});

export function diagramProfile(viewSnapshot) {
  const armor = viewSnapshot?.diagram?.armor === ARMOR_PART.id ? ARMOR_PART.id : 'bare';
  return {...WORKSHOP_PROFILE, armor};
}

export function diagramStateKey(viewSnapshot) {
  const d = viewSnapshot?.diagram;
  return `${d?.armor ?? 'bare'}:${d?.tentative ? 'tentative' : d?.confirmed ? 'confirmed' : 'plain'}`;
}

// The existing workshop diagram (same garageArt SVG used by the workbench).
// 'bare' shows the vehicle without armor; 'shell' draws the existing shell
// armor plates onto the body. Only a confirmed armor gets the existing stamp.
export function renderWorkshopDiagram(viewSnapshot) {
  const profile = diagramProfile(viewSnapshot);
  const confirmed = Boolean(viewSnapshot?.diagram?.confirmed);
  const stampSrc = {...CONFIRM_STAMP_PART};
  const stamp = profile.armor === ARMOR_PART.id && confirmed ? armorStamp(stampSrc) : null;
  return garageArt(profile, {stamp, active: false});
}

// Human-readable lines for the trial panel, derived only from the model snapshot.
export function trialSummary(viewSnapshot) {
  const s = viewSnapshot || {};
  const armor = s.diagram?.armor === ARMOR_PART.id ? ARMOR_PART.id : 'bare';
  const receipt = s.receipt || {granted: 0, outstanding: 0, consumed: 0};
  return {
    collection: s.pickup?.collectionId ? s.pickup.collectionId : '-',
    handover: s.handover?.success
      ? `成功（${s.handover.collectionId}）`
      : s.pickup?.collectionId ? '未（シオへ地上で戻ると受渡し）' : '未（3Dで拾う前）',
    receipt: `装甲用の鉄殻 ${receipt.granted} / 1・未消費 ${receipt.outstanding}・消費 ${receipt.consumed}`,
    armor: s.armor
      ? `${s.armor.label}×1（装着済み）`
      : s.staged ? `${ARMOR_PART.label}（仮置き・未消費）` : '装甲なし',
    stage: s.stage || 'locked',
    equipmentImage: EQUIP_IMAGES[armor === ARMOR_PART.id ? 'shell' : 'bare'],
    diagramArmor: armor,
    diagramKey: diagramStateKey(s),
    buttons: {
      stage: Boolean(s.canStage),
      unstage: Boolean(s.canUnstage),
      confirm: Boolean(s.canConfirm),
    },
  };
}

// Short status line for the compact overlay (not an explanation; the armor
// itself is shown by the existing workshop diagram).
export const TRIAL_STATUS = Object.freeze({
  locked: '装甲用の鉄殻なし',
  'handed-over': '装甲用の鉄殻なし',
  receipt: '装甲用の鉄殻 1・未消費',
  staged: '仮置き中・未消費',
  confirmed: '装着済み（装甲×1）',
});

export const TRIAL_NOTE = Object.freeze({
  locked: '3Dでフタヤドを倒し、落ちた回収物を拾い、シオへ地上で戻ると受渡し成功。装甲用の鉄殻は1つだけです。',
  pickupless: 'まだ3Dの拾得がありません。拾わずにシオへ戻っても装甲用の鉄殻は出ません。',
  noReceipt: '受渡し成功まで装甲は仮置きできません。',
  receipt: '装甲用の鉄殻1つ。仮置きはまだ消費しません。',
  staged: '車体に仮置き中（装甲用の鉄殻は未消費）。装着で初めて1回だけ消費し装甲を描きます。',
  confirmed: '装着済み。同じ回収IDでは装甲用の鉄殻・消費とも1回だけです。',
});
