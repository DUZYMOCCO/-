import {
  approachRows, enterSaltScene, inspectApproach, POLICY, returnedPlace, selectEntrance,
} from './approach-model.js';
import {fieldPlaceName} from '../../03_field/controls.js';

const fixed = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';
const placeNameOf = inspection => fieldPlaceName(inspection?.entrance) || '干海盆';

function branchDetail(inspection) {
  const ribbon = inspection.ribbon;
  const place = placeNameOf(inspection);
  if (!inspection.connected || !inspection.junction) {
    return `見える支道は接続条件（既存シオ道路終点からの起点・約57mの全長・確認幅・${place}の入口の安全な位置・既存地形に沿う路面）を満たせないため、不接続のままです。`;
  }
  return `既存のシオ道路終点 (${fixed(inspection.junction.x)}, ${fixed(inspection.junction.z)}) から${place}の入口 (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)}) までの見える支道です。全長 ${fixed(inspection.routeLength)}m（約57m）、路面幅 ${fixed(ribbon.width)}m（片側 ${fixed(ribbon.halfWidth, 2)}m）、既存 heightAt +${fixed(ribbon.lift, 2)}m の地形追従、${ribbon.rowCount}断面×${ribbon.columns}点・${ribbon.vertexCount}頂点・${ribbon.triangleCount}三角形、地形との最小余裕 ${fixed(ribbon.minTerrainMargin, 2)}m、最小クリア半径 ${fixed(inspection.minClearRadius)}m（確認幅 ${fixed(inspection.safeWidth)}m）。`;
}

function expeditionDetail(inspection) {
  const place = placeNameOf(inspection);
  if (!inspection.connected || !inspection.stop) {
    return '支道が不接続のため、停車・明示選択・戻った場所の検証は行いません。';
  }
  const back = returnedPlace(inspection, inspection.entrance);
  const d = inspection.destination;
  return `既存の遠征の仕組みで確かめられる範囲だけを実装しています。停車は既存 canLook（|速度|≤${POLICY.stopSpeed}）かつ${place}の入口から半径 ${fixed(inspection.stop.radius)}m 以内。そのうえで${place}の入口を明示選択し、明示決定したときだけ既存の遠征セッション（DISTRICTS.salt）を開く想定です。戻る場所は${place}の入口 (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)}) で、既存の場所名は「${back?.placeName ?? '—'}」、通知は「${back?.notice ?? '—'}」。行先（子シーン開始 ${fixed(d.sceneStart.x)}, ${fixed(d.sceneStart.z)}）は境界の外の別点で、進入はワープです。`;
}

// 画面に出す状態と文言。接続できない候補の操作は無効のままにする。
export function approachViewState(inspection = inspectApproach()) {
  const connected = inspection.connected === true;
  const available = !!(connected && inspection.stop && inspection.transition);
  const back = available ? returnedPlace(inspection, inspection.entrance) : null;
  const d = inspection.destination;
  const place = placeNameOf(inspection);
  return Object.freeze({
    state: inspection.status,
    enabledByDefault: POLICY.enabledByDefault,
    summary: connected
      ? `既存地形に沿う約57mの見える支道を、シオ道路終点から${place}の入口まで実判定で確認できました。既存ゲームの既定では無効の隔離候補です。`
      : '見える支道の接続条件を確認できません。確認できない候補は不接続のままにします。',
    rows: approachRows(inspection),
    branch: Object.freeze({state: connected ? 'available' : 'unavailable', detail: branchDetail(inspection)}),
    expedition: Object.freeze({state: available ? 'available' : 'unavailable', detail: expeditionDetail(inspection)}),
    enter: Object.freeze({
      label: `停車して${place}の入口へ入る（検証）`,
      disabled: !available,
      reason: available
        ? `${place}の入口で停車（既存 canLook: |速度|≤${POLICY.stopSpeed}）してから入口を選び、明示決定したときだけ塩湖子シーンへ移る想定です。進入はワープで、地上の見える支道には含めません。この画面では実際には移動しません。`
        : '支道が不接続のため、子シーンへ入る検証は無効です。',
    }),
    exit: Object.freeze({
      label: `${place}へ戻る（検証）`,
      disabled: !available,
      reason: available
        ? `子シーンから戻る場所は${place}の入口 (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)}) です。既存の場所名は「${back?.placeName ?? '—'}」、通知は「${back?.notice ?? '—'}」。行先（${fixed(d.sceneStart.x)}, ${fixed(d.sceneStart.z)}）には戻しません。この画面では実際には移動しません。`
        : '支道が不接続のため、戻りの検証は無効です。',
    }),
    note: `${place}の入口はフィールド上の入口、行先（${fixed(d.sceneStart.x)}, ${fixed(d.sceneStart.z)}）は塩湖子シーンの別点です。地上の支道は約57mで、ワープは含めません。既定無効・非公開の独立試作で、体感走行は Node 未確認です。`,
  });
}

function setText(doc, selector, text) {
  const node = doc.querySelector(selector);
  if (node && node.textContent !== text) node.textContent = text;
}

export function installApproachPreview(doc = globalThis.document, options = {}) {
  const app = doc?.querySelector?.('#approach-app');
  if (!app) return null;
  const inspection = options.inspection ?? inspectApproach();
  const view = approachViewState(inspection);

  const status = doc.querySelector('#approach-status');
  if (status) status.dataset.state = view.state;
  setText(doc, '#approach-summary', view.summary);

  const list = doc.querySelector('#approach-checks');
  if (list) {
    const items = view.rows.map(row => {
      const li = doc.createElement('li');
      li.className = 'check-row';
      li.dataset.check = row.id;
      li.dataset.ok = String(row.ok);
      const mark = doc.createElement('span');
      mark.className = 'check-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = row.ok ? '○' : '×';
      const body = doc.createElement('span');
      body.className = 'check-body';
      const label = doc.createElement('strong');
      label.textContent = row.label;
      const detail = doc.createElement('span');
      detail.textContent = row.detail;
      body.append(label, detail);
      li.append(mark, body);
      return li;
    });
    list.replaceChildren(...items);
  }

  setText(doc, '#approach-branch-detail', view.branch.detail);
  setText(doc, '#approach-expedition-detail', view.expedition.detail);
  const branchCard = doc.querySelector('#approach-branch-card');
  if (branchCard) branchCard.dataset.state = view.branch.state;
  const expeditionCard = doc.querySelector('#approach-expedition-card');
  if (expeditionCard) expeditionCard.dataset.state = view.expedition.state;

  const enter = doc.querySelector('#approach-enter');
  if (enter) {
    enter.disabled = view.enter.disabled;
    enter.textContent = view.enter.label;
    enter.title = view.enter.reason;
  }
  const exit = doc.querySelector('#approach-exit');
  if (exit) {
    exit.disabled = view.exit.disabled;
    exit.textContent = view.exit.label;
    exit.title = view.exit.reason;
  }
  setText(doc, '#approach-enter-reason', view.enter.reason);
  setText(doc, '#approach-exit-reason', view.exit.reason);
  setText(doc, '#approach-note', view.note);

  // 検証ボタンはモデルの判定結果を文章で返すだけで、移動や遷移をしない。
  if (enter && typeof enter.addEventListener === 'function') {
    enter.addEventListener('click', () => {
      const vehicle = {x: inspection.entrance.x, z: inspection.entrance.z, speed: 0};
      const selection = selectEntrance(inspection, vehicle);
      const transition = selection ? enterSaltScene(inspection, vehicle, selection, true) : null;
      const d = inspection.destination;
      const place = placeNameOf(inspection);
      setText(doc, '#approach-result', transition
        ? `検証: ${place}の入口 (${fixed(transition.from.x)}, ${fixed(transition.from.z)}) で停車（既存 canLook: |速度|≤${POLICY.stopSpeed}）→ 明示選択 → 明示決定の順で、塩湖子シーン（行先 ${fixed(transition.destination.x)}, ${fixed(transition.destination.z)}、既存ページ ${transition.entry}）へのワープが成立する想定です。地上の見える支道（${fixed(inspection.routeLength)}m）とは別扱いで、この画面では移動しません。`
        : '検証: 支道が不接続、または停車・明示選択・決定が揃わないため、子シーンへは入りません。');
    });
  }
  if (exit && typeof exit.addEventListener === 'function') {
    exit.addEventListener('click', () => {
      const back = returnedPlace(inspection, {x: inspection.entrance.x, z: inspection.entrance.z});
      const d = inspection.destination;
      const place = placeNameOf(inspection);
      setText(doc, '#approach-result', back
        ? `検証: 子シーンから戻る場所は${place}の入口 (${fixed(back.x)}, ${fixed(back.z)})。既存の場所名は「${back.placeName}」、通知は「${back.notice}」です。行先（${fixed(d.sceneStart.x)}, ${fixed(d.sceneStart.z)}）には戻しません。この画面では移動しません。`
        : '検証: 支道が不接続のため、戻り位置を確認できません。');
    });
  }

  const api = Object.freeze({
    state: view.state,
    summary: view.summary,
    note: view.note,
    enabledByDefault: view.enabledByDefault,
    rows: view.rows,
    branch: view.branch,
    expedition: view.expedition,
    enter: view.enter,
    exit: view.exit,
    inspection,
  });
  const win = options.window ?? globalThis.window;
  if (options.expose !== false && win) {
    Object.defineProperty(win, '__saltShioApproach', {
      value: api,
      writable: false,
      configurable: true,
      enumerable: false,
    });
  }
  return api;
}

if (typeof document !== 'undefined') installApproachPreview(document);
