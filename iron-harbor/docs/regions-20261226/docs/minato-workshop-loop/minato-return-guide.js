// 非公開試遊: 鉄殻を拾った後のミナト帰路で「現在地・次の操作」の表示だけを
// 既存の地面ルート（帰路は橙の帯と路面目印）と橙の工房扉に合わせる小さな
// 表示ガイド。既存の flow スナップショットと共有 trial スナップショットを
// 読むだけで、ルート・進行・戦闘・受領・消費・経路の数値は一切変えない。
// DOM、時計、乱数、保存、通信、新しい画像やフォントは持たない。
import {displayStageNote, OFFICIAL_MATERIAL_LABEL} from './minato-material-identity.js';

const LABEL = OFFICIAL_MATERIAL_LABEL; // 既存の公式名「鉄殻」

// 既存の帰路ステージ案内と同じ言い方（帰路ステージの既存 note の終点）。
export const SHIO_WORKSHOP_FRONT = 'シオの塩工房前';

// 既存の色だけを参照するための印。実際の色は CSS 側で既存値を使う。
//   route    : 地面の帰路リボン / 路面目印（既存の帰路色 0xf0a05a）
//   workshop : 橙の工房扉（[data-tone="bright"] の #ffda9c）
export const GUIDE_TONE = Object.freeze({
  route: 'return',
  workshop: 'workshop',
});

// 既存の page の modeLabel と同じ対応（「帰路（帰路）」のような重複を避ける）。
export function returnModeLabel(s) {
  const snap = s || {};
  if (snap.onBranch) {
    return snap.phase === 'encounter' ? 'ミナトの寄り道・遭遇'
      : snap.phase === 'approach' ? 'ミナトの寄り道へ' : 'ミナトの寄り道から戻る';
  }
  if (snap.walkPhase === 'outbound') return '進入';
  if (snap.walkPhase === 'atGate') return '入口到達';
  if (snap.walkPhase === 'return') return '帰路';
  return '帰着';
}

const DEFAULT_RUN = Object.freeze({
  short: '入口へ',
  full: '入口まで一気に',
  aria: '入口まで一気に',
});
// 帰路の「一気に」はシオの塩工房前（既存 RETURN_ROUTE の終点）まで。
const SHIO_RUN = Object.freeze({
  short: 'シオへ',
  full: 'シオまで一気に',
  aria: 'シオまで一気に',
});

// 既存の語だけを使った短い表示文。新しいチュートリアル文は追加しない。
export const RETURN_GUIDE_TEXT = Object.freeze({
  forkCollected: `分岐に到着。${LABEL}は回収済み。本道を入口へ進む。`,
  returnCollected: `帰路（${LABEL}を所持）・${SHIO_WORKSHOP_FRONT}へ`,
  doneCollected: `${SHIO_WORKSHOP_FRONT}（装甲用の${LABEL}の受取へ）`,
  doneStaged: `${SHIO_WORKSHOP_FRONT}（装甲を仮置き中）`,
  doneConfirmed: `${SHIO_WORKSHOP_FRONT}（装甲を装着済み）`,
  receiptNote: `${SHIO_WORKSHOP_FRONT}。工房の扉から装甲を仕上げよう。`,
  stagedNote: '装甲を仮置き中。工房で装甲を装着しよう。',
  confirmedNote: '装甲を装着済み。装甲を付けて出発できる。',
  // 短い横向きの1行（既存 #msg の全文はそのまま残す）。
  compactWorkshop: '工房の扉から装甲を仕上げよう。',
  compactMapWorkshop: '地図へ戻り、工房で受け取ろう。',
  receivedNote: '装甲はいつもどおり製作して装着しよう。',
  mapWorkshopBranch: `装甲用の${LABEL}はロカ工房へ`,
  receivedBranch: `装甲用の${LABEL}は受け取り済み`,
});

// このコピー（三入口統合の土台）の既存の受渡しメッセージ（index-r180.html の say()
// と同一）。装甲を装着した後は、既存の 「装甲で出発」 ボタンと note が次の操作を
// 示すため、この古い受渡しトーストだけを片付ける。
export const HANDOVER_MESSAGES = Object.freeze([
  `シオへ帰着。装甲用の${LABEL}を拾った。工房の扉から装甲を仕上げよう。`,
  `シオへ帰着。装甲用の${LABEL}は町の工房に届いた。地図へ戻り、工房で受け取って装甲を仕上げよう。`,
]);

export function atShioDone(s) {
  return Boolean(s && !s.onBranch && s.walkPhase === 'done' && s.returned === true);
}

// 既存状態だけで表示を組み立てる:
//   1) 分岐へ戻る（回収済み・本道）      -> 本道を入口へ（地面は進入ルート）
//   2) シオで渡す（帰路→帰着）           -> 帰路/シオの塩工房前、一気に=シオへ、
//                                           受渡し後は橙の工房扉へ
//   3) 正規工房で受取（receipt/staged/confirmed） -> 既存の受取・仮置き・装着語
//   4) 本編の工房へ受渡し済み（handedOff） -> 地図側の工房へ（既存の案内文）
// 帰着判定は共有trialの状態も見る（本道を初期化して戻った後も、未使用の受取や
// 装着済み装甲があれば扉・出発の案内を残す）。受取済み・消費済みで次の操作が
// 無い時は、扉の案内だけを残さない。
export function returnGuide(s, trialSnapshot, options) {
  const snap = s || {};
  const trial = trialSnapshot || {};
  const opts = options === true ? {handedOff: true} : (options || {});
  const handedOff = Boolean(opts.handedOff || opts.mainWorkshop || opts.delivered);
  const received = Boolean(opts.received || opts.paid || opts.alreadyReceived);
  const collected = Boolean(snap.collected);
  const done = atShioDone(snap);
  const doneCollected = Boolean(done && collected);
  const onReturn = Boolean(collected && !snap.onBranch && snap.walkPhase === 'return');
  const atForkCollected = Boolean(collected && !snap.onBranch &&
    snap.walkPhase === 'outbound' && snap.canEnterBranch);

  const stage = trial.stage;
  const armorCount = Number(trial.armorCount) || 0;
  const confirmed = Boolean(done && (stage === 'confirmed' || armorCount > 0));
  const staged = Boolean(done && !confirmed && (stage === 'staged' || trial.staged === true));
  const outstanding = Number(trial.receipt?.outstanding);
  const receiptReady = Boolean(done && !confirmed && !staged && (
    (Number.isFinite(outstanding) && outstanding > 0) ||
    (stage === 'receipt' && trial.receipt?.consumed !== true)));
  // 受渡しフレームがまだtrialへ届く前の既存表示（受取前は扉へ案内する）。
  const beforeHandover = Boolean(done && collected && !confirmed && !staged && !receiptReady &&
    (stage === undefined || stage === 'locked' ||
      !trial.handover || trial.handover.success !== true));
  const atWorkshopStage = confirmed || staged || receiptReady || beforeHandover;

  const stageName = (doneCollected || atWorkshopStage) ? SHIO_WORKSHOP_FRONT : (snap.stage?.name ?? '');
  const mode = returnModeLabel(snap);
  const stageLabel = !stageName ? mode
    : stageName === mode ? stageName : `${stageName}（${mode}）`;

  let note = displayStageNote(snap.stage?.note ?? '');
  let tone = '';
  let branchText = null;
  let next = '';

  if (confirmed) {
    note = RETURN_GUIDE_TEXT.confirmedNote;
    branchText = RETURN_GUIDE_TEXT.doneConfirmed;
    next = 'depart';
    tone = GUIDE_TONE.workshop;
  } else if (staged) {
    note = RETURN_GUIDE_TEXT.stagedNote;
    branchText = RETURN_GUIDE_TEXT.doneStaged;
    next = 'confirm';
    tone = GUIDE_TONE.workshop;
  } else if (receiptReady) {
    tone = GUIDE_TONE.workshop;
    branchText = RETURN_GUIDE_TEXT.doneCollected;
    if (handedOff && received) {
      note = RETURN_GUIDE_TEXT.receivedNote;
      branchText = RETURN_GUIDE_TEXT.receivedBranch;
      next = 'craft';
    } else if (handedOff) {
      note = RETURN_GUIDE_TEXT.compactMapWorkshop;
      branchText = RETURN_GUIDE_TEXT.mapWorkshopBranch;
      next = 'map';
    } else {
      note = RETURN_GUIDE_TEXT.receiptNote;
      next = 'workshop';
    }
  } else if (beforeHandover) {
    note = RETURN_GUIDE_TEXT.receiptNote;
    tone = GUIDE_TONE.workshop;
    branchText = RETURN_GUIDE_TEXT.doneCollected;
    next = 'workshop';
  } else if (onReturn) {
    tone = GUIDE_TONE.route;
    branchText = RETURN_GUIDE_TEXT.returnCollected;
    next = 'route';
  } else if (atForkCollected) {
    branchText = RETURN_GUIDE_TEXT.forkCollected;
    next = 'route';
  }

  return {
    stageLabel,
    note,
    tone,
    branchText,
    runLabel: onReturn ? SHIO_RUN : DEFAULT_RUN,
    next,
  };
}

// 受渡しメッセージの短い横向き1行。既存の色やボタンを変えず、文字だけ。
export function compactReturnGuide(message) {
  const text = String(message ?? '');
  if (text === HANDOVER_MESSAGES[0]) return RETURN_GUIDE_TEXT.compactWorkshop;
  if (text === HANDOVER_MESSAGES[1]) return RETURN_GUIDE_TEXT.compactMapWorkshop;
  return null;
}

export function isHandoverMessage(message) {
  return HANDOVER_MESSAGES.includes(String(message ?? ''));
}
