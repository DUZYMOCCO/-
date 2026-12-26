# 僕、アルバイトォォ！3D — 現在の状態（CURRENT_WORK）

## 概要
Three.js r170 で本格建築した3Dコンビニ（`一撃マート 24H`）を一人称で歩き回り、普通の客はレジ打ち・迷惑客（冷蔵庫ダイバー／店内スモーカー／落書きヤンキー／棚荒らし／ダッシュ万引き）は殴って吹っ飛ばすアクションコメディ（`v1.0.0`）。
`store-builder.js` は `setLightingMode('bright' | 'night')` を備え、将来そのまま深夜ホラー要素を乗せられる土台になっている。

## いまの機能
- **3Dコンビニ建築（`store-builder.js` + `store-layout.js`）**:
  - 60cmタイル床、駐車場白線、街灯、3色ストライプ看板（`一撃マート 24H`）、蛍光灯6本、スタッフ室扉（`関係者以外立入禁止`）
  - 正面ガラスファサード＋スライド自動ドア2枚＋上部センサーLED
  - L字レジカウンター（POS画面・コイントレイ・ホットスナックケース・コーヒーマシン・タバコ棚）
  - 中央ゴンドラ2列、右壁ドリンク冷蔵庫（ヒンジ開閉扉付き）、奥壁お弁当オープンケース、マガジンラック、ATM・コピー機
  - `InstancedMesh` 3バッチ（140+ 商品）＋全プロシージャル `CanvasTexture`（外部画像ゼロ）
- **5種の迷惑客＆通常客**:
  - 🧊 冷蔵庫侵入（扉が実際に開く） / 🚬 店内喫煙（煙パーティクル） / 🎨 壁に落書き（`夜露死苦` デカール） / 🛍️ 棚荒らし（床散乱箱） / 🏃 ダッシュ万引き（逃走）
  - 殴るとヒットストップ・画面シェイク・スパーク・放物線ラグドール吹っ飛び＋コミック叫び（`僕、アルバイトォォ！！` など）
- **スマホ最適化操作**: 全画面3D、左画面タッチ仮想スティック（PC: `WASD`）、右ドラッグ視点回転（PC: `←/→`）、`🥊 殴る！`（PC: `Space`）、文脈切替 `📟 会計 / 🧹 片付ける`（PC: `E` / `Enter`）、3D投影マーカー（画面外追従）
- **90秒シフト＆評価（S/A/B/C）**: 売上・撃退数・評判を管理し、最高売上とクリア回数を永続保存

## ファイル構成
- `konbini-3d/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v1'`, `gameVersion: '1.0.0'`）
- `konbini-3d/vendor/` — `three.module.min.js`（r170 ローカル同梱）＋ライセンス
- `konbini-3d/css/konbini3d.css` — 100%全画面3D・最小フローティングHUD
- `konbini-3d/js/store-layout.js` — 空間寸法・AABB当たり判定・AIスポット定義
- `konbini-3d/js/store-builder.js` — 3Dコンビニ建築＋照明モード切替
- `konbini-3d/js/engine.js` — 純粋シミュレーション（DOM/Three非依存）
- `konbini-3d/js/sfx.js` — Web Audio コメディ＆レジSE
- `konbini-3d/js/scene-controller.js` — 3Dキャラ・手元バット・パーティクル・マーカー投影
- `konbini-3d/js/index.js` — UI・タッチ/キーボード入力・ループ・セーブ
- `konbini-3d/tests/engine.test.mjs` — `node:test` 単体テスト

## 動作確認手順
1. 単体テスト: `node --test konbini-3d/tests/*.test.mjs`
2. 構文チェック: `node --check konbini-3d/js/*.js` 等
3. 実機確認: ハブの「カジュアル・パズル」→「僕、アルバイトォォ！3D」を起動し、左スティック移動・右視点ドラッグ・レジ会計・5種の迷惑客撃退＆片付けを確認する。
