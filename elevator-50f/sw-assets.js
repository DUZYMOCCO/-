// 50Fエレベーター の Service Worker 用アセット一覧
// このファイルはゲーム側の更新専用。バージョンを上げる＝このゲームのキャッシュだけが作り直される。
self.GAME_ASSETS = self.GAME_ASSETS || {};
self.GAME_ASSETS['elevator-50f'] = {
  version: 'v1',
  gameVersion: '1.0.0',
  files: [
    'css/elevator.css',
    'js/index.js',
    'js/engine.js',
    'js/renderer.js',
    'js/sfx.js',
  ]
};
