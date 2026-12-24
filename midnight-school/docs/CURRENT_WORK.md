# 真夜中の校舎 — 現在の状態（CURRENT_WORK）

## 概要
懐中電灯で暗い校舎を探索してカギを3つ集め、気配が近づいたらロッカー等に隠れて消灯する、3〜5分完結の短編ホラー脱出アドベンチャー（`v1.1.0`）。

## いまの機能
- **8部屋マップ（全双方向接続・校内図モーダル付き）**: 昇降口 / 西廊下 / 2年3組 / 保健室 / 東廊下 / 職員室 / 音楽室 / 暗い階段
- **実写ホラー背景8枚＋追跡者1枚（WebP）**: 廊下・教室・保健室・職員室・音楽室・昇降口・ロッカー隙間覗き視点・追跡者
- **懐中電灯探索**: 指ドラッグで光コーンを操作し、照らした時だけ調査ホットスポットが静かに浮かび上がる（電池消費による理不尽な急かしは廃止。保健室の「強化電球の箱」を取ると光が広がる。重要アイテムは金＋アイコン、調査済みは薄い灰＋`✓`）
- **追跡AI＆ロッカー隠れんぼ**: 画面上部に**専用アラートバナー＋残り時間バー**（探索メッセージと完全分離）。`near` → `hunt` → `passing`（通過中は「外に出る」を無効化＋`⏳ 通過中…待て`）→ `safe`（緑の`外に出る（安全）`）
- **迷わない操作＆一時停止地図**: ボタンは行動動詞（`ライトを消す` / `ライトをつける` / `隠れる（ロッカー）`）。校内図を開くと**一時停止**し、探索済み（`✓ 済`）／未探索が分かる。移動ボタンは方角順（`↑ ← → ↓`）
- **マルチエンディング（2種）**: 通常の脱出エンド＋職員室の「古い名札」を見つけた真エンド
- **難易度2段階**: `ふつう` / `こわめ`
- **プロシージャルホラー SE**: スイッチ音、軋むドア、足音、鼓動、鍵取得、ロッカー、息遣い、ピアノ不協和音／黒電話、ゲームオーバー／クリア（共通ミュート連動）

## ファイル構成
- `midnight-school/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v2'`, `gameVersion: '1.1.0'`）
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
