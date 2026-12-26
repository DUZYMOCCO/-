// 非公開試遊の表示用「素材の同一性」だけを扱う純粋モジュール（鉄殻 / shell）。
// 正式な素材名は既存の報酬定義 04_encounters/catalog.js の MATERIAL_NAMES.shell、
// 青い殻の色・形は既存の表示ブリッジ minato-shell-bridge.js の SHELL_BRIDGE と
// SHELL_SILHOUETTE をそのまま参照する。受領票の小さいピクトは既存の
// 02_workshop/return-summary.js の icons.shell（同じ描画・同じ色）を再利用する。
// 拾う前（回収ボタン）・積荷（cargoSlot）・立体Bの出所行で、同じ青い殻の図と
// 短い「鉄殻」を実際に見える文字として共有する。数字・報酬ID・所持数・3Dの
// 形や位置・取引には触れない。Bの受領票（受領 0 / 1・未消費・消費）は出所の
// 鉄殻とは別の行・別のピクトのまま残し、1と2を混同しない。
// DOM、時計、乱数、保存、通信、新しい画像アセットは持たない。
import {MATERIAL_NAMES} from '../../04_encounters/catalog.js';
import {SHELL_BRIDGE, shellCssColor, shellClipPathCss} from '../minato-loop/06_prototype/minato-shell-bridge.js';

export const OFFICIAL_MATERIAL_LABEL = MATERIAL_NAMES.shell;
export const BRIDGE_MATERIAL_LABEL = SHELL_BRIDGE.label;

// 既存の受領票（return-ledger-glyph）の小さな殻ピクト。path と色は
// 02_workshop/return-summary.js の icons.shell / .return-ledger-glyph と同じ。
export const RECEIPT_SHELL_PICTOGRAM = Object.freeze({
  viewBox: '0 0 24 24',
  path: 'M9 3h6v3l3 3v9H6V9l3-3zm-3 15v3h12v-3M8 10h8M9 14h6',
  strokeWidth: 1.6,
  color: '#c7e5ff',
});

// 試遊一周で使う短い表示語はすべてここから共有する。
export const MATERIAL_IDENTITY = Object.freeze({
  key: 'shell',
  material: SHELL_BRIDGE.material,
  label: OFFICIAL_MATERIAL_LABEL,
  bridgeLabel: BRIDGE_MATERIAL_LABEL,
  bridgeMatchesOfficial: BRIDGE_MATERIAL_LABEL === OFFICIAL_MATERIAL_LABEL,
  // 短横（data-short）でも「鉄殻」を実表示する。短い表示語は4文字以内に保つ。
  shortLabel: OFFICIAL_MATERIAL_LABEL,
  collectLabel: `落ちた${OFFICIAL_MATERIAL_LABEL}を回収`,
  collectedLabel: '回収済み（再回収なし）',
  collectedShort: '回収済',
  collectibleName: `回収物（${OFFICIAL_MATERIAL_LABEL}）`,
  // 積荷（cargoSlot）: 拾った後のスタックに添える短い名。数量は出さない。
  cargoCaption: OFFICIAL_MATERIAL_LABEL,
  cargoAriaLabel: `所持：${OFFICIAL_MATERIAL_LABEL}`,
  // 立体Bの出所行: 回収物としての鉄殻。青い殻の図と短い名を実表示する。
  // 受領票（制作の受領）とは別の行・別のピクトで、数字は出さない。
  originTag: '回収物',
  originLabel: OFFICIAL_MATERIAL_LABEL,
  originAriaLabel: `回収物：${OFFICIAL_MATERIAL_LABEL}`,
  handoverMessage: `シオ受渡し成功：${OFFICIAL_MATERIAL_LABEL}・受領票 1 枚`,
  // 受領票の小ピクトは「受領票」だけを名乗る（出所の鉄殻と見分ける）。
  receiptAriaLabel: '受領票',
  shellColor: shellCssColor(),
  shellClipPath: shellClipPathCss(),
  pictogram: RECEIPT_SHELL_PICTOGRAM,
});

// 拾った通知。数量は既存の報酬値をそのまま表示するだけで変更しない。
export function pickupMessage(shellAmount) {
  const amount = Number(shellAmount);
  const shown = Number.isFinite(amount) ? amount : 0;
  return `${OFFICIAL_MATERIAL_LABEL}×${shown}を回収（試作内の一時記録）。シオへ地上で戻ると受渡し。`;
}

// 既存フローの場所メモは変えず、この試遊の表示だけ漂着箱→共有素材名にする。
export function displayStageNote(note) {
  return String(note ?? '').replaceAll('漂着箱', OFFICIAL_MATERIAL_LABEL);
}

export function collectedPrompt() {
  return `${OFFICIAL_MATERIAL_LABEL}を回収済み。本道へ戻って入口から帰れます。`;
}

export function dropPrompt() {
  return `敵は止まった。落ちた${OFFICIAL_MATERIAL_LABEL}を1回だけ回収できる。`;
}

// 既存受領票の小ピクトをそのまま描く（色は CSS の currentColor = #c7e5ff）。
export function receiptPictogramMarkup() {
  const p = RECEIPT_SHELL_PICTOGRAM;
  return `<svg viewBox="${p.viewBox}" fill="none" stroke="currentColor" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${p.path}"/></svg>`;
}
