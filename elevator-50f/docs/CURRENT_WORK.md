# 50Fエレベーター — 現在の状態（CURRENT_WORK）

## 概要
「人間だけ乗せて、化け物は乗せない」1ボタン完結型の実写ホラーゲーム（**`v1.7.0`** / キャッシュ **`v10`**）。
ビルモード（`50Fビル` / `1階ずつ`）に加え、**ドア閉鎖後ルート選択の宇宙船アドベンチャー（6層15区画・全11種マルチエンディング＝超真エンド1＋基本10）** と **実写シネマティック・エンディングムービー（全12本）** を搭載。

## いまの機能
- **1ボタン操作**: 画面下部の大きな **`▶◀ 閉`**（宇宙船時は **`▶◀ 封鎖`**）ボタン（`pointerdown` ゼロ遅延、`Space` / `Enter` 対応）。分岐選択は `1` / `2` キー、ムービーは `SKIP ›` / タップ / キーでスキップ可。
- **3モード × 3難易度（2段×3ボタン選択）**:
  - `50Fビル`（スキップ下降）: `normal` / `hard` / `extreme`
  - `1階ずつ`（全48階連続）: `all_floors` / `all_floors_hard` / `all_floors_extreme`
  - `宇宙船`（**6層15区画・分岐脱出アドベンチャー**）: `spaceship` / `spaceship_hard` / `spaceship_extreme`
- **宇宙船アドベンチャー＆全11種マルチエンディング**:
  - `艦橋エアロック (BRG)` を出発し、ドアを閉めるたびに6層SVGマップ付きモーダルから次の区画を2択で選択。
  - **超真エンド `END 00【超真】星海を越えて、帰還`（ランク `S+`）**: 他の全10種エンディング達成済み ＋ **`激ムズ`** ＋ 最難関フルルート（`MED → BIO → LAB → WRC → WRP`）＋ 全員救助（見送り0人）でのみ到達。
  - **真エンド `END 01【真】暁の完全帰還`（ランク `S`）**: 最難関フルルート ＋ 全員救助。
  - ほか9種（`END 02`〜`END 10`）。タイトルの **`エンディング X / 11種 ›`** 図鑑から解放済みムービーをいつでも `▶` 再鑑賞可能。
- **実写シネマティック・エンディングムービー（全12本）**:
  - ベクター図形を全廃し、本編の実写背景・実写人物・実写異星体・フォトリアル宇宙/朝焼けバックプレート3種（`movie-bg-dawn` / `movie-bg-deep-space` / `movie-bg-sunrise-lobby`）を逆光リムライト＆カラーグレーディングで合成。
  - 専用プロシージャル音響（`playEndingMovieAudio` / `playSuperTrueEnd`）。
- **記録**: 全9難易度の最高救助・踏破回数、`遭遇した異変 X / 16種`、`遭遇した異星体 X / 8種`、`エンディング X / 11種` を `localStorage` に永続保存。

## ファイル構成
- `elevator-50f/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v10'`, `gameVersion: '1.7.0'`、40 WebP + `js/movie.js`）
- `elevator-50f/assets/` — ビル23 WebP ＋ 宇宙船14 WebP ＋ ムービー背景3 WebP（計40 WebP）
- `elevator-50f/css/elevator.css` — 2段×3選択・SFテーマ・激ムズ警告・分岐マップ・図鑑・真＆超真エンド発光枠
- `elevator-50f/js/engine.js` — 純粋シミュレーション（`SPACE_NODES` 15区画、`SPACE_ENDINGS` 11種、`BASE_SPACE_ENDING_IDS`、`evaluateSpaceEnding`）
- `elevator-50f/js/renderer.js` — 実写開口合成・エアロック・区画OSD・下部字幕テロップ・ジャンプスケア
- `elevator-50f/js/movie.js` — 実写モンタージュ・エンディングムービープレイヤー（12本）
- `elevator-50f/js/sfx.js` — ビル＆宇宙船＆ムービー Web Audio API プロシージャルSE
- `elevator-50f/js/index.js` — 40 WebPプリロード・分岐選択・エンディング図鑑リプレイ・記録
- `elevator-50f/tests/engine.test.mjs` — `node:test` 単体テスト（21件）

## 動作確認手順
1. 単体テスト: `node --test elevator-50f/tests/*.test.mjs`
2. 構文チェック: `node --check elevator-50f/js/index.js elevator-50f/js/engine.js elevator-50f/js/renderer.js elevator-50f/js/sfx.js elevator-50f/js/movie.js elevator-50f/sw-assets.js`
3. 実機確認: ビル/宇宙船の各クリアで実写モンタージュムービーが再生されること、図鑑の `▶` で再鑑賞できること、`END 00` の条件表示を確認する。
