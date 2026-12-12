// 筋肉探偵 v0.6.0 エントリ（スマホゲーム工房ハブ接続）
// - 既定は新 v2（world_v2 ＋ Manny-25 腕ポップ0件版 ＋ Inertialization ＋ Foot IK ＋ 自由探索＆プロレス技）。
// - 現行 v0.2.8（bundle.js）も温存しており、必要なら上部トグルからいつでも戻せる。
import { loadCss } from '../../common/js/load-css.js';

const V2_URL = './muscle-detective/play_v2.html?v=24';

export default {
  async prepare() {
    await loadCss('./muscle-detective/css/muscle-detective.css?v=12');
  },
  init(container, onBackToHub) {
    container.innerHTML = '';
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;background:#141828;overflow:hidden;z-index:100;';

    const frame = document.createElement('iframe');
    frame.src = V2_URL;
    frame.title = '筋肉探偵 v0.6.0';
    frame.allow = 'autoplay';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#141828;';
    root.appendChild(frame);

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.textContent = '← 工房';
    backBtn.style.cssText = [
      'position:fixed',
      'top:calc(env(safe-area-inset-top, 0px) + 10px)',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:120',
      'background:rgba(15,23,42,0.82)',
      'color:#f8fafc',
      'border:1px solid rgba(255,255,255,0.24)',
      'border-radius:999px',
      'padding:5px 14px',
      'font-size:12px',
      'font-weight:bold',
      'cursor:pointer',
      'backdrop-filter:blur(6px)',
    ].join(';');
    backBtn.addEventListener('click', () => {
      if (typeof onBackToHub === 'function') onBackToHub();
    });
    root.appendChild(backBtn);

    container.appendChild(root);

    return () => {
      frame.src = 'about:blank';
      root.remove();
    };
  },
};
