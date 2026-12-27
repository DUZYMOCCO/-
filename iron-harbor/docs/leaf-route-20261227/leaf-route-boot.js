// 葉の海ルート隔離候補（opt-in）の起動。
// 本編の起動処理（startup.js）は変更せず、この候補ページ専用に同じ本編を立ち上げ、
// 最後に隔離された葉の海ルート表示だけを差し込む。外部サービス・保存設定・依存追加なし。
import {startField} from '../../03_field/field.js';
import {installAdventure} from '../../integration/adventure.js';
import {installUndergroundGallery} from '../../03_field/underground-gallery.js';
import {installIntroRide} from '../../03_field/ponco-intro.js';
import {installDistricts} from '../../integration/districts.js';
import {installLeafRoute} from './leaf-route-plugin.js';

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
  const host = startField({standIns: false, plugins: [installAdventure, installUndergroundGallery]});
  host.install(installDistricts);
  const active = host.adventure;
  if (active) host.install(h => installIntroRide(h, active.getProfile()));
  const leafRoute = host.install(installLeafRoute);
  globalThis.__leafRouteCandidate = leafRoute;
  host.ready.then(({missing}) => {
    if (missing.length) host.toast('背景の一部を読み込めませんでした。再読込で戻ります。', 5500);
  });
} catch (error) {
  console.error('葉の海ルート隔離候補：起動できませんでした', error);
  problem(/webgl|context/i.test(String(error))
    ? '描画の準備ができません。ほかのタブを閉じてから、もう一度お試しください。'
    : '必要なデータを読み込めません。通信を確認して、もう一度お試しください。');
}
