// 真夜中の校舎 の Service Worker 用アセット一覧
// このファイルはゲーム側の更新専用。バージョンを上げる＝このゲームのキャッシュだけが作り直される。
self.GAME_ASSETS = self.GAME_ASSETS || {};
self.GAME_ASSETS['midnight-school'] = {
  version: 'v3',
  gameVersion: '1.2.0',
  files: [
    'css/school.css',
    'js/index.js',
    'js/world.js',
    'js/engine.js',
    'js/renderer.js',
    'js/sfx.js',
    'assets/bg-entrance.webp',
    'assets/bg-hallway.webp',
    'assets/bg-hallway-east.webp',
    'assets/bg-classroom.webp',
    'assets/bg-infirmary.webp',
    'assets/bg-staffroom.webp',
    'assets/bg-music.webp',
    'assets/bg-locker-pov.webp',
    'assets/entity-stalker.webp',
    'assets/entity-shadow.webp',
    'assets/entity-girl.webp',
  ]
};
