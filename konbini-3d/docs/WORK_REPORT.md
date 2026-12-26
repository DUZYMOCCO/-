# 僕、アルバイトォォ！3D — 作業報告（WORK_REPORT）

## 2026-12-26 — v1.0.1 レジ裏から出られない不具合の修正
- **やったこと**:
  - `store-layout.js`: `counter_main` を左壁寄り（`x: -5.75 .. -1.65`, `z: -3.20 .. -2.55`）に調整し、`counter_side` を `z: -3.35 .. -2.55` に短縮。奥壁（`z = -4.8`）との間に **`1.45m`** のスタッフ出入口を確保（プレイヤー直径 `0.84m` に対して十分な余白）。`SPOTS.playerStart` を `{ x: -3.1, z: -3.95, yaw: 0.32 }` に調整。
  - `store-builder.js`: 3Dメッシュ（`counterBody` / `counterStripe` / `counterTop` / `counterSide` / `counterSideTop`）を新しい当たり判定寸法に完全一致させた。
  - バージョン更新: `sw-assets.js`（`version: 'v2'`, `gameVersion: '1.0.1'`）、内部 `?v=2`（`store-builder.js` / `engine.js` / `scene-controller.js` / `index.js`）、タイトル表示版 `v1.0.1`。
  - `tests/engine.test.mjs`: `SPOTS.playerStart` から `movePlayer()` でレジ裏を右（`x > -1.0`）→売場側（`z > -2.0`）へ抜けられる回帰テストを追加。
- **なぜ**:
  - `v1.0.0` では `counter_side` の奥端（`z = -4.35`）と奥壁（`z = -4.8`）の隙間が `0.45m` しかなく、プレイヤーの当たり判定直径 `0.84m`（半径 `0.42m`）が通れずレジ内に閉じ込められていたため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **6/6 通過**（85.5ms。追加したレジ脱出テストを含む）。
  - `node --check`: `konbini-3d/js/{store-layout,store-builder,engine,sfx,scene-controller,index}.js` および `konbini-3d/sw-assets.js` すべてエラーなし（`CHECK_EXIT=0`）。
- **残したこと**:
  - スマホ実機でのレジ出入り・操作感・3Dフレームレート確認。
  - 次期フェーズ: 夜のライティング（`setLightingMode('night')`）を使ったホラー客・怪異イベントモード追加。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.0.0 新規作成（3Dコンビニ建築＆迷惑客アクション再現）
- **やったこと**:
  - `iron-journey/vendor/` から `three.module.min.js`（r170）を `konbini-3d/vendor/` へ同梱し、完全オフライン3D構成を構築。
  - `store-layout.js`（空間寸法・什器AABB・`resolvePlayerCollision`・AIスポット）と `store-builder.js`（タイル床・駐車場・3色看板・蛍光灯6本・スライド自動ドア・L字レジ・ホットスナックケース・コーヒーマシン・タバコ棚・ゴンドラ2列・開閉扉付き冷蔵庫・弁当ケース・マガジンラック・ATM/コピー機・`InstancedMesh` 140+商品）を実装。将来のホラーモード用に `setLightingMode('bright' | 'night')` を内蔵。
  - `engine.js`（90秒シフト、通常客レジ打ち、5種迷惑客＝冷蔵庫侵入／喫煙／落書き／棚荒らし／万引き、ヒットストップ・放物線ラグドール吹っ飛び・誤殴りペナルティ・片付け・評価S/A/B/C）と `sfx.js`（Web Audio 効果音）を作成。
  - `scene-controller.js`（表情テクスチャ付き3Dキャラ・小道具・手元バール風バット・ヒットスパーク・喫煙煙・落書き・散乱箱・3Dマーカー投影）、`konbini3d.css`、`index.js`、`sw-assets.js` を作成。
  - 共有ハブ（`common/js/games-registry.js` / `sw.js` / `common/js/app.js` / `index.html`、`SHELL_VERSION`: `v243` → `v244`）へ登録。
- **なぜ**:
  - 2D写真の奥行き破綻で仕切り直し、まず3Dでしっかりコンビニを建築してYouTubeで話題の『僕、アルバイトォォ！！』風の爽快アクションを再現し、その上に今後ホラー要素を乗せる土台を作るため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **5/5 通過**（97.3ms。壁・什器当たり判定、通常客の自動ドア入店〜レジ会計、全5種迷惑客の行動・冷蔵庫開閉・放物線吹っ飛び、誤殴りペナルティ、ゴミ片付け、評価0ゲームオーバー、90秒クリア評価を検証）。
  - `node --check`: `konbini-3d/js/{store-layout,store-builder,engine,sfx,scene-controller,index}.js` / `konbini-3d/sw-assets.js` / `sw.js` / `common/js/games-registry.js` / `common/js/app.js` すべて **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - スマホ実機での3Dフレームレート・操作感・カメラ視野角の確認。
  - 次期フェーズ: 夜のライティング（`setLightingMode('night')`）を使ったホラー客・怪異イベントモード追加。
- **つまずいた点**:
  - なし。
