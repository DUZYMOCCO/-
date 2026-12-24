# 真夜中の校舎 — 現在の状態（CURRENT_WORK）

## 概要
懐中電灯で暗い校舎を探索してカギを3つ集め、気配が近づいたらロッカー等に隠れて消灯する、3〜5分完結の短編ホラー脱出アドベンチャー（`v1.0.0`）。

## いまの機能
- **8部屋マップ（全双方向接続・校内図モーダル付き）**: 昇降口 / 西廊下 / 2年3組 / 保健室 / 東廊下 / 職員室 / 音楽室 / 暗い階段
- **実写ホラー背景8枚＋追跡者1枚（WebP）**: 廊下・教室・保健室・職員室・音楽室・昇降口・ロッカー隙間覗き視点・追跡者
- **懐中電灯探索**: 指ドラッグで光コーンを操作し、照らした時だけ調査ホットスポットが静かに浮かび上がる（電池消費・予備電池あり・最低限の非常復帰で詰み防止）
- **追跡AI＆ロッカー隠れんぼ**: 気配（`near`）→ 追跡（`hunt`）→ 隙間通過（`passing`）。隙間越しに追跡者が中央で立ち止まって覗き込み、ライトを消さないと発見される
- **マルチエンディング（2種）**: 通常の脱出エンド＋職員室の「古い名札」を見つけた真エンド
- **難易度2段階**: `ふつう` / `こわめ`
- **プロシージャルホラー SE**: スイッチ音、軋むドア、足音、鼓動、鍵取得、ロッカー、息遣い、ピアノ不協和音／黒電話、ゲームオーバー／クリア（共通ミュート連動）

## ファイル構成
- `midnight-school/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v1'`, `gameVersion: '1.0.0'`）
- `midnight-school/assets/` — 実写背景・ロッカー視点・追跡者（WebP）
- `midnight-school/css/school.css` — 1画面完結スタイル（iOS safe-area 対応）
- `midnight-school/js/world.js` — 8部屋グラフ・隠れ場所・ホットスポット定義
- `midnight-school/js/engine.js` — 純粋ゲームシミュレーション（DOM非依存）
- `midnight-school/js/renderer.js` — 懐中電灯マスク・ロッカー隙間・ジャンプスケア Canvas2D
- `midnight-school/js/sfx.js` — Web Audio プロシージャル効果音
- `midnight-school/js/index.js` — アセットプリロード・UI・入力・ループ・記録
- `midnight-school/tests/engine.test.mjs` — `node:test` 単体テスト

## 動作確認手順
1. 単体テスト: `node --test midnight-school/tests/*.test.mjs`
2. 構文チェック: `node --check midnight-school/js/index.js; node --check midnight-school/js/engine.js; node --check midnight-school/js/world.js; node --check midnight-school/js/renderer.js; node --check midnight-school/js/sfx.js; node --check midnight-school/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「真夜中の校舎」を起動し、懐中電灯ドラッグ・調査タップ・ロッカー隠れ＋消灯・2種エンディングを確認する。
