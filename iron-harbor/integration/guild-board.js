// 町のハンターギルドに置く賞金掲示板。実ゲームの町から開く唯一の入口。
// Contracts and guild scrip live in 04_encounters/hunter-guild.js; this file owns
// only DOM and the existing workshop day count. Guild scrip is a separate ledger
// from town salvage, and one payout per stable contract id is enforced there.
// The 討伐報告 button is a scripted check, labelled as such: no real fight is
// being reported, so it is never dressed up as a defeated monster.
import {
  GUILD_KEY, contractById, createGuild, setGameDay, acceptContract, resolveContract, claimContract,
  guildView, readGuild, updateGuild,
} from '../04_encounters/hunter-guild.js';
import { MASKED_POSTER, publicPoster, verifyPoster } from '../04_encounters/wanted-poster.js';
import { clearEvidence, resolveEvidenceContracts } from '../04_encounters/guild-encounter.js';
import { silhouetteSvg } from '../05_art/wanted-poster-art.js';

const STATUS_JA = { open: '未受注', accepted: '受注中', resolved: '報告済み', paid: '支払い済み' };
const PAYOUT_JA = { unpaid: '賞金 未払い', claimable: '賞金 受取待ち', paid: '賞金 受取済み' };
const REASON_JA = {
  unknown: '契約が見つからない', paid: '支払い済み', 'already-paid': '支払い済み',
  'already-accepted': 'すでに受注している', 'already-resolved': 'すでに報告済み',
  'not-accepted': 'まだ受注していない', 'not-resolved': 'まだ討伐報告がない', 'not-today': '本日の掲示ではない',
  'needs-encounter': '実戦で退かせる必要がある',
  'not-saved': '記録を保存できません。もう一度お試しください',
  changed: '別の画面で記録が更新されました。もう一度お試しください',
  unreadable: 'ギルドの記録を読めません。元の記録を保護しています',
};
const STYLE = `
.guild-board{position:fixed;inset:0;z-index:31;display:grid;grid-template-rows:auto minmax(0,1fr);gap:0;
  background:radial-gradient(circle at 50% 0,#22343d 0,#0e151a 58%) #0e151a;color:#fff3d6;
  font:15px/1.55 system-ui,"Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif;
  overscroll-behavior:contain}
.guild-board[hidden]{display:none}
.guild-board .gb-top{display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 8px) 12px 6px;
  border-bottom:1px solid #38505c;background:#121c22f2}
.guild-board .gb-top small{display:block;color:#ffd7a0;font-size:11px;letter-spacing:.16em}
.guild-board .gb-top b{display:block;font-size:18px;line-height:1.2;letter-spacing:.05em}
.guild-board .gb-top button{min-height:44px;min-width:84px;margin-left:auto;padding:0 14px;border-radius:9px;
  border:1px solid #8fb0ba;background:linear-gradient(#2c4450,#1b2a33);color:#dfeff3;font-weight:800}
.guild-board .gb-scroll{overflow:auto;padding:10px 12px calc(env(safe-area-inset-bottom,0px) + 20px)}
.guild-board .gb-inner{max-width:880px;margin:0 auto}
.guild-board .gb-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 10px}
.guild-board .gb-stats div{background:#16232cf2;border:1px solid #38505c;border-radius:9px;padding:6px 10px;min-width:0}
.guild-board .gb-stats span{display:block;font-size:10px;letter-spacing:.12em;color:#a9c0c7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.guild-board .gb-stats b{display:block;font:800 20px/1.15 system-ui;color:#ffe08a;font-variant-numeric:tabular-nums}
.guild-board .gb-day{margin:0 0 12px;color:#a9c0c7;font-size:12px;letter-spacing:.04em}
.guild-board h2{margin:18px 0 6px;padding-left:9px;border-left:3px solid #d7a35c;font-size:16px;line-height:1.3}
.guild-board h2 small{margin-left:8px;color:#a9c0c7;font-size:11px;font-weight:400}
.guild-board .gb-note{margin:0 0 8px;color:#a9c0c7;font-size:12px;line-height:1.5}
.guild-board .gb-mock{margin:0 0 10px;padding:7px 10px;border-left:3px solid #ffb35c;border-radius:0 7px 7px 0;
  background:#3a2a1ae6;color:#ffe6c4;font-size:12px;line-height:1.5}
.guild-board .gb-real{margin:0 0 10px;padding:7px 10px;border-left:3px solid #8fd3b0;border-radius:0 7px 7px 0;
  background:#16302ae6;color:#d8f5e8;font-size:12px;line-height:1.5}
.guild-board .gb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:9px}
.guild-board .gb-card{background:linear-gradient(180deg,#182731,#111b21);border:1px solid #38505c;
  border-top:3px solid #b5793f;border-radius:10px;padding:10px;display:grid;gap:8px;min-width:0}
.guild-board .gb-card.rank-silver{border-top-color:#b9c7cc}
.guild-board .gb-card.rank-gold{border-top-color:#e8c15a}
.guild-board .gb-card.rank-b{border-top-color:#e0b86a}
.guild-board .gb-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:7px}
.guild-board .gb-rank{display:inline-grid;place-items:center;min-width:38px;padding:2px 5px;border:1px solid #c8a06c;
  border-radius:6px;background:#2a2018;color:#ffd9a0;font-weight:800;font-size:13px;line-height:1.3}
.guild-board .gb-rank small{display:block;font-size:9px;letter-spacing:.08em;color:#c8a06c;font-weight:400}
.guild-board .gb-head h3{margin:0;font-size:15px;line-height:1.35;min-width:0;overflow-wrap:anywhere}
.guild-board .gb-pay{display:grid;justify-items:end;white-space:nowrap;line-height:1.1}
.guild-board .gb-pay b{font:800 18px/1.1 system-ui;color:#ffe08a;font-variant-numeric:tabular-nums}
.guild-board .gb-pay small{font-size:9px;letter-spacing:.06em;color:#a9c0c7}
.guild-board .gb-facts{margin:0;display:grid;gap:4px;font-size:12px;line-height:1.45}
.guild-board .gb-facts div{display:grid;grid-template-columns:4.2em minmax(0,1fr);gap:5px}
.guild-board .gb-facts dt{color:#a9c0c7;font-size:11px}
.guild-board .gb-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
.guild-board .gb-meta{display:flex;flex-wrap:wrap;gap:3px 10px;color:#a9c0c7;font-size:11px}
.guild-board .gb-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}
.guild-board .gb-chip{display:inline-block;padding:2px 8px;border:1px solid #38505c;border-radius:999px;font-size:11px;line-height:1.4;color:#d7e6ea}
.guild-board .gb-chip.unpaid{color:#ffd9a0;border-color:#8a6a3c;background:#2a2116}
.guild-board .gb-chip.claimable{color:#ffe08a;border-color:#ffca7a;background:#33280f}
.guild-board .gb-chip.paid{color:#8fd3b0;border-color:#4b7d66;background:#142a21}
.guild-board .gb-card button{min-height:44px;min-width:132px;padding:0 14px;border-radius:9px;border:2px solid #ffca7a;
  background:linear-gradient(#5c4227,#33241a);color:#ffeccd;font-weight:800;letter-spacing:.04em}
.guild-board .gb-card button.claim{border-color:#8fd3b0;background:linear-gradient(#235041,#14302a);color:#e8fff3}
.guild-board .gb-card button.report{border-color:#c8a06c;background:linear-gradient(#4a4028,#2c2618);color:#fff1cf}
.guild-board .gb-empty{margin:0;padding:8px 2px;color:#a9c0c7;font-size:12px}
.guild-board #gb-ledger{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.guild-board #gb-ledger li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 9px;background:#16232cf2;
  border:1px solid #38505c;border-radius:8px;padding:7px 10px;font-size:12px}
.guild-board #gb-ledger .name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
.guild-board #gb-ledger .amount{color:#8fd3b0;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.guild-board #gb-ledger .day{grid-column:1;color:#a9c0c7;font-size:11px}
.guild-board .gb-wanted{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px;align-items:center;
  background:#1a201d;border:1px solid #4a4d43;border-radius:10px;padding:10px}
.guild-board .gb-wanted figure{margin:0;display:grid;place-items:center;background:#d8d0b8;border-radius:6px;padding:4px 3px}
.guild-board .gb-wanted figure svg{display:block;width:120px;height:auto}
.guild-board .gb-wanted div{min-width:0}
.guild-board .gb-wanted b{display:block;font-size:20px;letter-spacing:.14em;line-height:1.2}
.guild-board .gb-wanted span{display:block;margin-top:3px;color:#e6d489;font-size:12px;letter-spacing:.08em}
.guild-board #gb-toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);z-index:3;
  max-width:calc(100vw - 30px);transform:translate(-50%,10px);padding:9px 14px;border-radius:9px;
  border:1px solid #d7a35c;background:#101b22f5;color:#ffeccd;font-size:13px;text-align:center;
  opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}
.guild-board #gb-toast.on{opacity:1;transform:translate(-50%,0)}
.guild-board[data-motion=reduce] #gb-toast{transition:none}
@media(max-width:420px){
  .guild-board .gb-stats{gap:6px}
  .guild-board .gb-stats div{padding:5px 7px}
  .guild-board .gb-card button{min-width:100%}
  .guild-board .gb-wanted{grid-template-columns:auto minmax(0,1fr)}
  .guild-board .gb-wanted figure svg{width:98px}
}
`;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function mountGuildBoard(host, { storage = null, getDay = () => 0, toast = text => host.toast?.(text), onClose = null } = {}) {
  if (!document.getElementById('guild-board-style')) {
    const style = document.createElement('style');
    style.id = 'guild-board-style';
    style.textContent = STYLE;
    document.head.append(style);
  }
  const root = document.createElement('section');
  root.className = 'guild-board';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'gb-title');
  root.innerHTML = '<header class="gb-top"><span><small>炉ノ窪 ／ ハンターギルド</small><b>賞金掲示板</b></span>'
    + '<button type="button" class="gb-close" aria-label="掲示板を閉じる">閉じる</button></header>'
    + '<div class="gb-scroll"><div class="gb-inner">'
    + '<div class="gb-stats" aria-live="polite"><div><span>ギルド貨</span><b data-gb-total>0</b></div>'
    + '<div><span>受注中</span><b data-gb-accepted-count>0</b></div><div><span>受取待ち</span><b data-gb-ready>0</b></div></div>'
    + '<p class="gb-day" data-gb-day aria-live="polite"></p>'
    + '<section aria-labelledby="gb-wanted-title"><h2 id="gb-wanted-title">掲示 <small>覆面・危険度 A</small></h2>'
    + '<p class="gb-note">ギルドが回している公開掲示。別名と似顔、危険度だけが載る。</p>'
    + '<div class="gb-wanted" data-gb-wanted></div></section>'
    + '<section aria-labelledby="gb-permanent-title"><h2 id="gb-permanent-title">常設の賞金 <small>毎日掲示</small></h2>'
    + '<p class="gb-note">どの日も同じ内容。支払いは契約ごとに一度だけ。</p>'
    + '<div class="gb-cards" data-gb-permanent></div></section>'
    + '<section aria-labelledby="gb-rotating-title"><h2 id="gb-rotating-title">本日の回転契約 <small>ゲーム日で決定</small></h2>'
    + '<p class="gb-note">工房へ積み荷を降ろした回数が、そのままギルドのゲーム日になる。</p>'
    + '<div class="gb-cards" data-gb-rotating></div></section>'
    + '<section aria-labelledby="gb-named-title"><h2 id="gb-named-title">手書き賞金首 <small>危険度 B・実戦連携</small></h2>'
    + '<p class="gb-note">受注すると、北の道の無法者の一団を実際に退かせて戻った時だけ討伐報告になる。模擬報告はない。</p>'
    + '<div class="gb-cards" data-gb-named></div></section>'
    + '<section data-gb-accepted-section hidden aria-labelledby="gb-accepted-title"><h2 id="gb-accepted-title">受注中・報告待ち</h2>'
    + '<p class="gb-mock"><b>動作確認のための模擬報告。</b>この報告は実際の討伐とは結びついていない。受注と支払いの記録だけが本物。</p>'
    + '<p class="gb-real">実戦連携の<strong>真鍮の判事</strong>は、北の道の無法者の一団を退かせて戻った時だけ報告済みになる。</p>'
    + '<div class="gb-cards" data-gb-accepted></div></section>'
    + '<section data-gb-ledger-section hidden aria-labelledby="gb-ledger-title"><h2 id="gb-ledger-title">ギルド貨の支払い履歴</h2>'
    + '<ol id="gb-ledger"></ol></section>'
    + '</div></div><div id="gb-toast" role="status" aria-live="polite"></div>';
  document.body.append(root);

  const closeBtn = root.querySelector('.gb-close');
  const totalRead = root.querySelector('[data-gb-total]'), acceptedRead = root.querySelector('[data-gb-accepted-count]'),
    readyRead = root.querySelector('[data-gb-ready]'), dayRead = root.querySelector('[data-gb-day]'),
    wantedBox = root.querySelector('[data-gb-wanted]'),
    permanentBox = root.querySelector('[data-gb-permanent]'), rotatingBox = root.querySelector('[data-gb-rotating]'),
    namedBox = root.querySelector('[data-gb-named]'),
    acceptedSection = root.querySelector('[data-gb-accepted-section]'), acceptedBox = root.querySelector('[data-gb-accepted]'),
    ledgerSection = root.querySelector('[data-gb-ledger-section]'), ledgerBox = root.querySelector('#gb-ledger'),
    toastBox = root.querySelector('#gb-toast');
  let state = null, active = false, visit = 0, closeHook = null, priorFocus = null, wonPause = false, toastTimer = 0;

  function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} }
  function say(text) {
    toastBox.textContent = text;
    toastBox.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.remove('on'), 2400);
    toast?.(text);
  }
  function reasonText(reason) { return REASON_JA[reason] || reason || '見送り'; }

  function fact(list, label, value) {
    const row = el('div');
    row.append(el('dt', null, label), el('dd', null, value));
    list.append(row);
  }
  function card(contract, mode) {
    const article = el('article', 'gb-card rank-' + contract.rank);
    article.dataset.id = contract.id;
    const head = el('div', 'gb-head');
    const rank = el('span', 'gb-rank');
    rank.append(el('small', null, '階級'), document.createTextNode(contract.rankLabel));
    const pay = el('span', 'gb-pay');
    pay.append(el('b', null, String(contract.payout)), el('small', null, 'ギルド貨'));
    head.append(rank, el('h3', null, contract.name), pay);
    const facts = el('dl', 'gb-facts');
    fact(facts, '地域', contract.region);
    fact(facts, '手掛かり', contract.clue);
    fact(facts, '車台痕', contract.chassis.code + ' ｜ 幅 ' + contract.chassis.width.toFixed(2) + 'm ｜ ' + contract.chassis.trace);
    article.append(head, facts);
    if (contract.acceptedDay != null) {
      const meta = el('div', 'gb-meta');
      meta.append(el('span', null, '受注：ゲーム日 ' + contract.acceptedDay));
      if (contract.resolvedDay != null) meta.append(el('span', null, '報告：ゲーム日 ' + contract.resolvedDay));
      if (contract.paidDay != null) meta.append(el('span', null, '受取：ゲーム日 ' + contract.paidDay));
      article.append(meta);
    }
    const foot = el('div', 'gb-foot');
    foot.append(el('span', 'gb-chip ' + contract.payoutState, PAYOUT_JA[contract.payoutState]));
    if (mode === 'board' && contract.status === 'open') {
      const button = el('button', null, '受注する');
      button.type = 'button';
      button.dataset.act = 'accept';
      foot.append(button);
    } else if (mode === 'board') {
      foot.append(el('span', 'gb-chip ' + contract.payoutState, STATUS_JA[contract.status]));
    } else if (contract.status === 'accepted') {
      if (contract.evidence) {
        // 実戦連携の契約は模擬報告ボタンを出さない。通常プレイの討伐結果だけが報告になる。
        foot.append(el('span', 'gb-chip unpaid', '討伐待ち（実戦）'));
        article.append(el('p', 'gb-note', '北の道の無法者の一団を退かせて戻ると、ここが受取待ちになる。'));
      } else {
        const button = el('button', 'report', '討伐を報告（動作確認・模擬）');
        button.type = 'button';
        button.dataset.act = 'resolve';
        foot.append(button);
      }
    } else if (contract.status === 'resolved') {
      const button = el('button', 'claim', '賞金を受け取る');
      button.type = 'button';
      button.dataset.act = 'claim';
      foot.append(button);
    }
    article.append(foot);
    return article;
  }
  function fill(container, contracts, mode) {
    container.replaceChildren();
    if (!contracts.length) { container.append(el('p', 'gb-empty', '掲示はありません。')); return; }
    for (const contract of contracts) container.append(card(contract, mode));
  }
  function renderWanted() {
    wantedBox.replaceChildren();
    const poster = publicPoster(MASKED_POSTER);
    if (verifyPoster(poster).length) return; // A poster with a leak is not shown at all.
    const figure = el('figure');
    figure.innerHTML = silhouetteSvg(poster, { width: 120, height: 180, label: '覆面の似顔' });
    const info = el('div');
    info.append(el('b', null, poster.alias), el('span', null, '危険度 ' + poster.dangerRank));
    wantedBox.append(figure, info);
  }
  function renderLedger(entries) {
    ledgerBox.replaceChildren();
    for (const entry of entries) {
      const contract = contractById(entry.id);
      const item = el('li');
      item.append(el('span', 'name', contract ? contract.name : entry.id),
        el('span', 'amount', '+' + entry.amount + ' ギルド貨'),
        el('span', 'day', 'ゲーム日 ' + entry.day + ' ／ ' + (contract ? contract.region : '')));
      ledgerBox.append(item);
    }
  }
  function render() {
    if (!state) return;
    const view = guildView(state, state.day);
    totalRead.textContent = String(view.total);
    acceptedRead.textContent = String(view.acceptedCount);
    readyRead.textContent = String(view.readyCount);
    dayRead.textContent = 'ゲーム日 ' + view.day + ' の掲示　／　一度の支払いは契約ごとに固定';
    fill(permanentBox, view.permanent, 'board');
    fill(rotatingBox, view.rotating, 'board');
    fill(namedBox, view.named, 'board');
    acceptedSection.hidden = view.accepted.length === 0;
    fill(acceptedBox, view.accepted, 'accepted');
    ledgerSection.hidden = view.ledger.length === 0;
    renderLedger(view.ledger);
  }
  const currentDay = () => Math.max(0, Math.trunc(Number(getDay()) || 0));
  function serialize(op) {
    const ticket = visit;
    const run = () => { if (active && ticket === visit) op(); };
    // Origin-wide lock on browsers that support it; updateGuild also checks
    // for a changed snapshot on browsers without the lock.
    const locks = globalThis.navigator?.locks;
    if (!locks) { run(); return; }
    try {
      locks.request(GUILD_KEY, run).catch(() => {
        if (active && ticket === visit) say(reasonText('not-saved'));
      });
    } catch { run(); }
  }

  function act(event) {
    const button = event.target?.closest?.('button[data-act]');
    if (!button) return;
    const id = button.closest('[data-id]')?.dataset.id;
    const contract = contractById(id);
    if (!contract) { say('契約が見つかりません'); return; }
    const kind = button.dataset.act;
    const choice = kind === 'accept' ? [acceptContract, '受注できない：']
      : kind === 'resolve' ? [resolveContract, '報告できない：']
      : kind === 'claim' ? [claimContract, '受け取れない：'] : null;
    if (!choice) return;
    serialize(() => {
      const result = updateGuild(storage, currentDay(), next => choice[0](next, id, next.day));
      state = result.state;
      render();
      if (!result.ok) { say(choice[1] + reasonText(result.reason)); buzz(4); return; }
      if (kind === 'accept') { say('受注した：' + contract.name); buzz(10); }
      else if (kind === 'resolve') { say('模擬の討伐報告を記録した。賞金を受け取れる。'); buzz(12); }
      else { say('ギルド貨 +' + result.amount + '（合計 ' + result.total + '）'); buzz(18); }
    });
  }

  function open(opts = {}) {
    if (active) return false;
    const day = currentDay();
    state = readGuild(storage) ?? createGuild(day);
    setGameDay(state, day);
    active = true;++visit;
    closeHook = opts.onClose || onClose;
    wonPause = !host.paused;
    priorFocus = document.activeElement;
    host.setPaused?.(true);
    renderWanted();
    render();
    root.dataset.motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'reduce' : '';
    root.hidden = false;
    closeBtn.focus({ preventScroll: true });
    serialize(() => {
      // A real retreat becomes claimable only after its status is durable.
      const result = updateGuild(storage, day, next => ({
        ok:true, ...resolveEvidenceContracts(next, storage, day)
      }));
      state = result.state;
      if (result.ok && result.resolved.length) clearEvidence(storage, result.resolved);
      else if (!result.ok) say(reasonText(result.reason));
      render();
    });
    return true;
  }
  function close() {
    if (!active) return false;
    active = false;
    root.hidden = true;
    clearTimeout(toastTimer);
    toastBox.classList.remove('on');
    if (wonPause) host.setPaused?.(false);
    const target = priorFocus?.isConnected ? priorFocus : document.querySelector('#field-action');
    target?.focus?.({ preventScroll: true });
    priorFocus = null;
    const hook = closeHook;
    closeHook = null;
    hook?.();
    return true;
  }

  closeBtn.addEventListener('click', () => close());
  root.addEventListener('click', act);
  const key = event => {
    if (!active || event.type !== 'keydown' || event.code !== 'Escape' || event.repeat) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  window.addEventListener('keydown', key, true);

  return {
    open, close, refresh: render,
    get active() { return active; },
    dispose() {
      if (active) close();
      window.removeEventListener('keydown', key, true);
      root.remove();
    },
  };
}
