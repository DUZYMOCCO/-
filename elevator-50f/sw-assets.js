// 50Fエレベーター の Service Worker 用アセット一覧
// このファイルはゲーム側の更新専用。バージョンを上げる＝このゲームのキャッシュだけが作り直される。
self.GAME_ASSETS = self.GAME_ASSETS || {};
self.GAME_ASSETS['elevator-50f'] = {
  version: 'v3',
  gameVersion: '1.1.1',
  files: [
    'css/elevator.css',
    'js/index.js',
    'js/engine.js',
    'js/renderer.js',
    'js/sfx.js',
    'assets/bg-hallway-normal.webp',
    'assets/bg-hallway-red.webp',
    'assets/bg-hallway-ruin.webp',
    'assets/human-salaryman.webp',
    'assets/human-office-woman.webp',
    'assets/human-guard.webp',
    'assets/human-student.webp',
    'assets/mimic-neck-snap.webp',
    'assets/mimic-tall-stretch.webp',
    'assets/mimic-jaw-split.webp',
    'assets/mimic-faceless.webp',
    'assets/mimic-fake-guard.webp',
    'assets/mimic-twin-head.webp',
    'assets/mimic-vortex-face.webp',
    'assets/mimic-many-eyes.webp',
    'assets/monster-stalker.webp',
    'assets/monster-inverted.webp',
  ]
};
