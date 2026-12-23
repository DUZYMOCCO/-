# 50Fエレベーター — 現在の状態（CURRENT_WORK）

## 概要
「人間だけ乗せて、化け物は乗せない」1ボタン完結型のエレベーターホラー・アクションゲーム（`v1.0.0`）。
50階から1階へ降りる約1分の短時間プレイで、iPhone 片手の親指だけで遊べる。

## いまの機能
- **1ボタン操作**: 画面下部の大きな **`▶◀ 閉`** ボタンだけ（`pointerdown` でゼロ遅延反応。PCでは `Space` / `Enter` 対応）。
- **2つの難易度**: `ふつう`（15階停車）/ `むずかしい`（18階停車・高速）
- **登場パターン（終盤に向けて段階的に増加）**:
  - 一般人（1人 / 2人連続）
  - 化け物（長身・這いずる蜘蛛型・虚ろ・裂け口）
  - 擬態（人間として近づき、途中で首の傾き・長い腕・赤く光る眼とセリフ変容で正体を現す）
  - 追われる人（人間が乗った直後に化け物が迫る）
  - 人間＋後から擬態
- **フェアネス保証**: 擬態の正体露見後の猶予時間、および追われる人と追跡者の到達時間差を `doorCloseTime` 基準で数学的に保証。
- **一人称 Canvas2D 演出**: 奥へ伸びる暗い廊下、蛍光灯のチラつき、接地影、吹き出しセリフ、金属スライド扉、開閉振動、衝撃波、クリア時の朝の光。
- **プロシージャル SE**: チャイム、扉スライド、距離連動の足音、正体露見の不協和音、救助音、扉への衝突音、ゲームオーバー／クリア音（スタジオ共通のミュート設定と連動）。
- **記録**: 難易度ごとの最高救助人数・踏破回数を `localStorage` に保存（累計ベストをハブカードの `BEST SCORE` に反映）。

## ファイル構成
- `elevator-50f/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v1'`, `gameVersion: '1.0.0'`）
- `elevator-50f/css/elevator.css` — 暗がりステンレス質感の1画面スタイル
- `elevator-50f/js/engine.js` — 純粋シミュレーションエンジン（DOM非依存）
- `elevator-50f/js/renderer.js` — 一人称 Canvas2D レンダラー
- `elevator-50f/js/sfx.js` — Web Audio API プロシージャル効果音
- `elevator-50f/js/index.js` — UI・状態管理・入力・ループ
- `elevator-50f/tests/engine.test.mjs` — `node:test` 単体テスト

## 壊れやすい箇所・注意点
- **ハブ版管理**: 更新時は `elevator-50f/sw-assets.js` の `version` と `gameVersion` を両方上げる。
- **内部キャッシュバスター**: `elevator-50f/js/index.js` 内の `./engine.js?v=` / `./renderer.js?v=` / `./sfx.js?v=` / `../css/elevator.css?v=` を更新時に上げる。
- **フェアネス不変条件**: `buildFloorScenario` の `minMimicWindow` と `minChaserGap` は `engine.test.mjs` で32シード×全2難易度で検証される。

## 動作確認手順
1. 単体テスト: `node --test elevator-50f/tests/*.test.mjs`
2. 構文チェック: `node --check elevator-50f/js/index.js; node --check elevator-50f/js/engine.js; node --check elevator-50f/js/renderer.js; node --check elevator-50f/js/sfx.js; node --check elevator-50f/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「50Fエレベーター」を起動し、音・扉ボタンの反応速度・擬態の見やすさ・ゲームオーバー／1Fクリアを確認する。

## 次にやること（必要になったら）
- [ ] 実機プレイ後の速度・セリフ・不気味さの微調整
- [ ] 必要なら「途中で擬態が来る直前のわずかな予兆（首のピクつき／足音のズレ）」を追加してさらに奥深くする
