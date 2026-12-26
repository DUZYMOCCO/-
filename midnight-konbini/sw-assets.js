// 深夜コンビニ・四番街店 の Service Worker 用アセット一覧
// このファイルはゲーム側の更新専用。バージョンを上げる＝このゲームのキャッシュだけが作り直される。
self.GAME_ASSETS = self.GAME_ASSETS || {};
self.GAME_ASSETS['midnight-konbini'] = {
  version: 'v3',
  gameVersion: '1.1.0',
  files: [
    'css/konbini.css',
    'js/index.js',
    'js/rules.js',
    'js/engine.js',
    'js/renderer.js',
    'js/sfx.js',
    'assets/bg-counter.webp',
    'assets/bg-backdoor.webp',
    'assets/anom-backdoor.webp',
    'assets/anom-smile.webp',
    'assets/anom-cctv.webp',
    'assets/cust-salaryman.webp',
    'assets/cust-student.webp',
    'assets/cust-ojisan.webp',
    'assets/cust-ol.webp',
    'assets/cust-hoodie.webp',
    'assets/cust-guard.webp',
    'assets/cust-worker.webp',
    'assets/cust-backpack.webp',
  ],
};
