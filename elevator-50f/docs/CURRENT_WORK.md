# 50Fエレベーター — 現在の状態（CURRENT_WORK）

## 概要
「人間だけ乗せて、化け物は乗せない」1ボタン完結型の実写ホラー・エレベーターゲーム（`v1.1.0`）。
50階から1階へ降りる約1分の短時間プレイで、iPhone 片手の親指だけで遊べる。

## いまの機能
- **1ボタン操作**: 画面下部の大きな **`▶◀ 閉`** ボタンだけ（`pointerdown` でゼロ遅延反応。PCでは `Space` / `Enter` 対応）。
- **2つの難易度**: `ふつう`（15階停車）/ `むずかしい`（18階停車・高速）
- **実写ホラー背景3種（540×720 WebP）**:
  - 通常廊下（冷たい蛍光灯・コンクリート）
  - 非常灯の赤い廊下（追われる人・終盤）
  - 朽ちた下層廊下（剥がれた壁紙・水たまり）
- **実写人間4種（クロマキー透過 WebP）**: 会社員 / OL / 警備員 / 学生
- **異変10種（合計 287KB / 全17ファイル）**:
  - **擬態8種**（各実写人間と完全ペア）：首折れ型 / 長身歪み型 / 裂け口型 / のっぺら型 / 警備員異変型 / 肩乗り双頭型 / 渦巻き顔型 / 複眼型
  - **純怪物2種**：赤い追跡者 / 逆さ首
- **シナリオ**: 一般人（1人 / 2人連続）、化け物、擬態（早期・遅め）、追われる人、人間＋後から擬態、**停電アプローチ**（`0.45s` の暗転）。
- **ホラー演出**:
  - 実写エレベーター開口部クリッピング＋ヘアライン金属扉
  - 暗がりからの出現減衰、擬態変身時の横スライスグリッチ＋RGB残像＋赤フラッシュ
  - 怪物締め出し後の扉の血痕・爪痕スマッジ
  - ゲームオーバー時の**ジャンプスケア突進**（`0.62s` 後にモーダル表示）
  - フィルムグレイン・薄い監視カメラ走査線・ビネット
  - 停電音を含む Web Audio プロシージャル SE（共通ミュート連動）
- **記録**: 難易度ごとの最高救助人数・踏破回数・`遭遇した異変 X / 10種` を `localStorage` に保存。

## ファイル構成
- `elevator-50f/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v2'`, `gameVersion: '1.1.0'`、17 WebP含む）
- `elevator-50f/assets/` — 実写廊下3種・人間4種・異変10種（WebP、計約287KB）
- `elevator-50f/css/elevator.css` — 暗がりステンレス質感の1画面スタイル
- `elevator-50f/js/engine.js` — 純粋シミュレーション（DOM非依存・フェアネス保証）
- `elevator-50f/js/renderer.js` — 実写開口合成＋ホラー演出 Canvas2D レンダラー
- `elevator-50f/js/sfx.js` — Web Audio API プロシージャル効果音
- `elevator-50f/js/index.js` — アセットプリロード・UI・ループ・記録
- `elevator-50f/tests/engine.test.mjs` — `node:test` 単体テスト

## 壊れやすい箇所・注意点
- **開口部座標**: `renderer.js` の `APERTURE_REL`（`x0: 0.145, y0: 0.068, x1: 0.855, y1: 0.945`）は実写3背景の金属フレームに合わせた比率。背景差し替え時は再確認する。
- **ハブ版管理**: 更新時は `elevator-50f/sw-assets.js` の `version` と `gameVersion` を両方上げ、`index.js` の `?v=` と `ASSET_VER` も揃える。

## 動作確認手順
1. 単体テスト: `node --test elevator-50f/tests/*.test.mjs`
2. 構文チェック: `node --check elevator-50f/js/index.js; node --check elevator-50f/js/engine.js; node --check elevator-50f/js/renderer.js; node --check elevator-50f/js/sfx.js; node --check elevator-50f/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「50Fエレベーター」を起動し、背景3種・擬態変身・停電・ジャンプスケア・異変図鑑カウントを確認する。
