# 50Fエレベーター — 現在の状態（CURRENT_WORK）

## 概要
「人間だけ乗せて、化け物は乗せない」1ボタン完結型の実写ホラー・エレベーターゲーム（**`v1.4.1`** / キャッシュ **`v7`**）。
3つのモード（`50Fビル` / `1階ずつ` / `宇宙船`）それぞれに **`ふつう` / `むずかしい` / `激ムズ`** の3段階難易度（**全9通り**）を搭載。

## いまの機能
- **1ボタン操作**: 画面下部の大きな **`▶◀ 閉`**（宇宙船時は **`▶◀ 封鎖`**）ボタンだけ（`pointerdown` ゼロ遅延、PCでは `Space` / `Enter` 対応）。
- **3モード × 3難易度（2段×3ボタン選択）**:
  - `50Fビル`（スキップ下降）: `normal`（15階） / `hard`（18階） / `extreme`（22階・高速＆早期高緊張）
  - `1階ずつ`（全48階連続）: `all_floors` / `all_floors_hard` / `all_floors_extreme`（無人階5%・高速テンポ）
  - `宇宙船`（`50D 宇宙船リフト`）: `spaceship`（16デッキ） / `spaceship_hard`（19デッキ） / `spaceship_extreme`（23デッキ・ハザード62%）
- **激ムズ演出**: 選択時に深紅×ローズの危険アクセント（宇宙船時はシアン×レッド）、蛍光灯チラつき強化、瞬転間隔短縮。全9通りでフェアネス猶予を厳守。
- **ビルモード素材（23 WebP）**:
  - 実写廊下3種（通常・非常赤・廃墟）、実写人間4種（会社員・OL・警備員・学生）、異変16種（擬態8＋純怪物8）
- **宇宙船モード素材（14 WebP・全37 WebP 合計）**:
  - SF廊下3種（冷青LED・赤警報・減圧破損）— 開口部座標をビル背景と完全一致
  - 乗員3種（宇宙服クルー・機関士・船医）
  - 異星体8種（擬態3: バイザー寄生型 / 暴走シンセティック / 胞子感染型、純異星体5: 漆黒の捕食者 / 天井寄生虫 / 無重力クラゲ体 / 空洞スーツ体 / 生体監視ドローン）
- **宇宙船モード専用演出・ハザード**:
  - 無重力デッキ（`zero_g`）、船体減圧デッキ（`hull_breach`）、エアロック隔壁ドア、蛍光グリーン酸液スプラッシュ、非常電源パルス停電、星空クリア演出、極小OSD、SF効果音7種。
- **記録**: 全9通りそれぞれの最高救助人数・踏破回数と、`遭遇した異変 X / 16種`・`遭遇した異星体 X / 8種` を `localStorage` に別保存。

## ファイル構成
- `elevator-50f/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v7'`, `gameVersion: '1.4.1'`、37 WebP含む）
- `elevator-50f/assets/` — ビル実写23 WebP ＋ 宇宙船14 WebP（計37 WebP）
- `elevator-50f/css/elevator.css` — 2段×3ボタン選択・`.space-mode` SFテーマ・`.extreme-mode` 危険アクセント
- `elevator-50f/js/engine.js` — 純粋シミュレーション（9難易度・`resolveDifficultyId`・ビル＆宇宙船カタログ・フェアネス保証）
- `elevator-50f/js/renderer.js` — 実写開口合成・エアロック隔壁・無重力/減圧・酸液スマッジ・下部字幕テロップ（顔被り防止）・ジャンプスケア
- `elevator-50f/js/sfx.js` — ビル＆宇宙船 Web Audio API プロシージャルSE
- `elevator-50f/js/index.js` — 37 WebPプリロード・2段×3モードUI・ループ・記録
- `elevator-50f/tests/engine.test.mjs` — `node:test` 単体テスト（17件）

## 動作確認手順
1. 単体テスト: `node --test elevator-50f/tests/*.test.mjs`
2. 構文チェック: `node --check elevator-50f/js/index.js elevator-50f/js/engine.js elevator-50f/js/renderer.js elevator-50f/js/sfx.js elevator-50f/sw-assets.js`
3. 実機確認: タイトル画面で `50Fビル` / `1階ずつ` / `宇宙船` × `ふつう` / `むずかしい` / `激ムズ` の全9通りが切替でき、テーマ・LED・最高記録・図鑑表示が連動することを確認する。
