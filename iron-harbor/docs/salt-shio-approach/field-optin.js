// 非公開・ローカルオプトイン試作の入口。
// 実ゲームの地上描画（03_field/field.js の startField）と通常の遠征入口
// （integration/districts.js の installDistricts）をそのまま使い、
// URL に ?salt-branch=1 があるときだけ「塩湖入口B」の支道ブリッジを足す。
// 既定の index.html / startup.js からは読み込まない。公開候補には混ぜない。
import {createSaltEntrancePlugin, isSaltBranchOptIn} from './field-bridge.js';
import {startField} from '../../03_field/field.js';
import {installAdventure} from '../../integration/adventure.js';
import {installUndergroundGallery} from '../../03_field/underground-gallery.js';
import {installIntroRide} from '../../03_field/ponco-intro.js';
import {installDistricts} from '../../integration/districts.js';

// No splash or boot menu. A failed load must never leave the player stuck.
const cover = document.querySelector('#field-loading');
function problem(message) {
  const card = document.createElement('div');
  const note = document.createElement('p');
  note.textContent = message;
  const button = document.createElement('button');
  button.className = 'press';
  button.textContent = 'もう一度開く';
  button.addEventListener('click', () => location.reload());
  card.append(note, button);
  cover.replaceChildren(card);
  cover.hidden = false;
}

try {
  // 既定無効。クエリが明示的に salt-branch=1 のときだけプラグインを足す。
  const saltBranch = isSaltBranchOptIn(location.search)
    ? createSaltEntrancePlugin({enabled: true, doc: document})
    : null;
  const host = startField({
    standIns: false,
    plugins: [
      installAdventure,
      installUndergroundGallery,
      ...(saltBranch ? [saltBranch] : []),
    ],
  });
  // 通常の遠征入口（地図 → 遠征先 → 入る）はそのまま残す。
  host.install(installDistricts);
  const active = host.adventure;
  if (active) host.install(h => installIntroRide(h, active.getProfile()));
  host.ready.then(({missing}) => {
    if (missing.length) host.toast('背景の一部を読み込めませんでした。再読込で戻ります。', 5500);
  });
} catch (error) {
  console.error('メタルタンク：起動できませんでした', error);
  problem(/webgl|context/i.test(String(error))
    ? '描画の準備ができません。ほかのタブを閉じてから、もう一度お試しください。'
    : '必要なデータを読み込めません。通信を確認して、もう一度お試しください。');
}
