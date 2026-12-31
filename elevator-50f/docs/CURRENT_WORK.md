# 50Fエレベーター — 現在の状態（CURRENT_WORK）

## 概要
「人間だけ乗せて、化け物は乗せない」1ボタン完結型の実写ホラーゲーム（**`v1.6.0`** / キャッシュ **`v9`**）。
ビルモード（`50Fビル` / `1階ずつ`）に加え、**ドアを閉めるたびに行き先を2択で選んで脱出口を目指す宇宙船アドベンチャー（6層15区画・10種マルチエンディング）** を搭載。

## いまの機能
- **1ボタン操作**: 画面下部の大きな **`▶◀ 閉`**（宇宙船時は **`▶◀ 封鎖`**）ボタン（`pointerdown` ゼロ遅延、`Space` / `Enter` 対応）。分岐選択時は `1` / `2` キー対応。
- **3モード × 3難易度（2段×3ボタン選択）**:
  - `50Fビル`（スキップ下降）: `normal` / `hard` / `extreme`
  - `1階ずつ`（全48階連続）: `all_floors` / `all_floors_hard` / `all_floors_extreme`
  - `宇宙船`（**6層15区画・分岐脱出アドベンチャー**）: `spaceship` / `spaceship_hard` / `spaceship_extreme`
- **宇宙船アドベンチャーの進行**:
  - `艦橋エアロック (BRG)` を出発し、**1区画ごとにドアを閉めた直後**、6層SVGマップ付きモーダルから次の区画を2択で選択。
  - 最終層（`緊急脱出ポッド` / `補助シャトル格納庫` / `実験型ワープ艇ドック`）を封鎖し終えると、**辿った経路＋救助人数** に応じて **全10種マルチエンディング** へ分岐。
  - **真エンド `END 01【真】暁の完全帰還`**: 最難関フルルート（`MED → BIO → LAB → WRC → WRP`）かつ最大救助（見送り0人・全員救助）でのみ到達。
  - タイトル画面の **`エンディング X / 10種 ›`** から図鑑（未達成は1行ヒント）を閲覧可能。
- **演出・表現**:
  - ビルモード（23 WebP）: 廊下3種・人間4種・異変16種（擬態8＋純怪物8）
  - 宇宙船モード（14 WebP）: SF廊下3種・乗員3種・異星体8種（擬態3＋純異星体5）、エアロック隔壁、酸液スプラッシュ、無重力/減圧、エンディング別5種クリア背景、SF SE（`playBranchSelect` / `playTrueEnd` 含む）
  - セリフは **画面下部の映画字幕風テロップ**（顔や上半身に被らない）。
  - **シネマティック・エンディングムービー（全11本）**: クリア時に上下レターボックス・2段階字幕・専用音響付きの約4〜5秒 Canvas2D ムービーを再生（`SKIP ›`・タップ・キーでスキップ可）。図鑑の解放済みエンディングから **`▶` 再鑑賞** 可能。
- **記録**: 全9難易度の最高救助・踏破回数、`遭遇した異変 X / 16種`、`遭遇した異星体 X / 8種`、`エンディング X / 10種` を `localStorage` に永続保存。

## ファイル構成
- `elevator-50f/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v9'`, `gameVersion: '1.6.0'`、37 WebP + `js/movie.js`）
- `elevator-50f/js/movie.js` — Canvas2D エンディングムービープレイヤー（`EndingMoviePlayer` / `MOVIE_SCRIPTS` 11本）
- `elevator-50f/assets/` — ビル23 WebP ＋ 宇宙船14 WebP（計37 WebP）
- `elevator-50f/css/elevator.css` — 2段×3選択・宇宙船SFテーマ・激ムズ警告・分岐マップ・エンディング図鑑・真エンド黄金枠
- `elevator-50f/js/engine.js` — 純粋シミュレーション（`SPACE_NODES` 15区画、`SPACE_ENDINGS` 10種、`evaluateSpaceEnding`、`buildSpaceNodeScenario`）
- `elevator-50f/js/renderer.js` — 実写開口合成・エアロック・区画OSD・エンディング別5背景・下部字幕テロップ
- `elevator-50f/js/sfx.js` — ビル＆宇宙船 Web Audio API プロシージャルSE
- `elevator-50f/js/index.js` — 37 WebPプリロード・分岐選択モーダル・エンディング図鑑・記録
- `elevator-50f/tests/engine.test.mjs` — `node:test` 単体テスト（21件）

## 動作確認手順
1. 単体テスト: `node --test elevator-50f/tests/*.test.mjs`
2. 構文チェック: `node --check elevator-50f/js/index.js elevator-50f/js/engine.js elevator-50f/js/renderer.js elevator-50f/js/sfx.js elevator-50f/sw-assets.js`
3. 実機確認: `宇宙船` を選んで `探索開始` → 各区画のドア閉鎖後に2択ルート選択が出ることを確認し、タイトルの `エンディング X / 10種` から図鑑が開けることを確認する。
