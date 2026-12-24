# 真夜中の校舎 — 現在の状態（CURRENT_WORK）

## 概要
懐中電灯で暗い校舎を探索してランダム配置のカギを3つ集め、対処法の異なる3種のおばけをやり過ごして脱出する短編ホラーアドベンチャー（`v1.2.2`）。

## いまの機能
- **8部屋マップ（全双方向接続・校内図モーダル付き）**: 昇降口 / 西廊下 / 2年3組 / 保健室 / 東廊下 / 職員室 / 音楽室 / 暗い階段
- **実写ホラー背景8枚＋追跡者1枚（WebP）**: 廊下・教室・保健室・職員室・音楽室・昇降口・ロッカー隙間覗き視点・追跡者
- **毎プレイ・ランダム配置（`buildRunLayout`）**: 5つの脇部屋（2年3組／保健室／職員室／音楽室／暗い階段）にカギ3つ・強化電球・古い名札を毎回シャッフル配置。未回収アイテムが残っている部屋は絶対に「回収済（✓）」にならない（入室時は `アイテム回収済み（✓）` と表示）
- **昇降口は常時安全地帯**: 隠れ場所のない昇降口ではカギ3つ所持後もおばけが出現せず、追跡中（`near` / `hunt`）に駆け込めば振り切れる（`教室の影` 出現中の移動は即捕獲）
- **操作デッキの高さ固定・脱出朝の光**: 移動ボタン枠を `height: 81px` に固定し、部屋と廊下を切り替えても下部のライト／隠れるボタンが上下しない。脱出時は暗幕がフェードアウトし、開いた非常シャッターから朝日の光条が昇降口へ差し込む（真エンド＝黄金の朝、通常エンド＝蒼白い夜明け）
- **対処法の異なる3種のおばけ**:
  - **見回り**（`entity-stalker`）：足音 → 隠れて消灯してやり過ごす
  - **闇の影**（`entity-shadow`）：囁き声 → ライトを当て続けて焼き払う
  - **教室の影**（`entity-girl`）：不気味なチャイム → 消灯して部屋を動かずにやり過ごす
  - 部屋移動直後は `2.4s` の猶予バッファを付与（`教室の影` 出現中のみ移動NG）
- **ミニチュア SVG 校内図（一時停止対応）**: 通路・ドア・階段・出口鍵（🔒/🔓）・現在地／回収済／未回収／未訪問をアイコン凡例付きで一目で表示
- **誤操作・視認性対策**: タイトル画面で背後HUDを完全非表示、部屋移動時に懐中電灯を中央リセット、ドラッグ離し時の誤タップ調査を防止（移動8px以内・280ms以内のみ調査）
- **マルチエンディング（2種）**: 通常の脱出エンド＋職員室の「古い名札」を見つけた真エンド
- **難易度2段階**: `ふつう` / `こわめ`
- **プロシージャルホラー SE**: スイッチ音、軋むドア、足音、鼓動、鍵取得、ロッカー、息遣い、ピアノ不協和音／黒電話、ゲームオーバー／クリア（共通ミュート連動）

## ファイル構成
- `midnight-school/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v5'`, `gameVersion: '1.2.2'`、11 WebP）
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
