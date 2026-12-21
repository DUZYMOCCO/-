# シンプル数独 — 現在の状態（CURRENT_WORK）

## 概要
電車・スキマ時間向けに、iPhone 片手で1画面完結できるシンプルな数独ゲーム（`v1.0.0`）。
広告なし・オフラインPWA対応・自動保存再開・ライト／ダーク切替。

## いまの機能
- **難易度4段階**: `やさしい`（38〜44ヒント）/ `ふつう`（31〜36）/ `むずかしい`（26〜31）/ `エキスパート`（22〜27）
- **一意解保証＋ロジック評価**: `engine.js` がビットマスク MRV ソルバーで一意解（`countSolutions === 1`）を保証し、Naked Single / Hidden Single / Locked Candidates / Naked Pair / Hidden Pair で難易度をグレーディング
- **1画面・片手UI**: 9×9盤面、4アクション（`もどす` / `消す` / `メモ` / `ヒント`）、1行 `1〜9` キーパッド（残数表示・完了数字の薄表示）
- **補助ハイライト**: 選択マス・行/列/ブロックのピア・同数字・メモ内一致・重複エラー（赤）・列/行/ブロック完成フラッシュ
- **自動保存・再開**: 盤面・メモ・経過時間・ヒント回数・履歴（最大100手）を `localStorage` に自動保存
- **記録**: 難易度ごとのクリア回数・自己ベスト時間を保存。累計クリア数をハブカードの `BEST SCORE` に反映
- **テーマ切替**: ウォームペーパー（ライト） / ミッドナイト（ダーク）
- **キーボード対応（PC確認用）**: 矢印移動 / `1..9` / `Backspace`・`Delete` / `m`（メモ） / `z`（もどす）

## ファイル構成
- `sudoku/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v1'`, `gameVersion: '1.0.0'`）
- `sudoku/css/sudoku.css` — 1画面完結スタイル（ライト／ダーク CSS 変数、iOS セーフエリア対応）
- `sudoku/js/engine.js` — 純粋数独エンジン（DOM非依存：生成・解数判定・難易度評価・補助関数）
- `sudoku/js/index.js` — ゲームUI・状態管理・保存・タイマー・効果音
- `sudoku/tests/engine.test.mjs` — `node:test` 単体テスト
- `sudoku/docs/CURRENT_WORK.md` / `WORK_REPORT.md` — ドキュメント

## 壊れやすい箇所・注意点
- **ハブからの版表示**: `sudoku/sw-assets.js` の `version` と `gameVersion` は更新のたびに両方上げる。
- **キャッシュバスター**: `sudoku/js/index.js` 内の `./engine.js?v=` と `../css/sudoku.css?v=` を変更時に更新する。
- **タイマー停止条件**: `document.hidden`・モーダル表示中・クリア後はタイマーを止める設計。
- **問題生成上限**: `generatePuzzle` は最大40試行で最適候補を返すためハングしない。

## 動作確認手順
1. 単体テスト: `node --test sudoku/tests/*.test.mjs`
2. 構文チェック: `node --check sudoku/js/index.js; node --check sudoku/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「シンプル数独」を起動し、難易度切替・メモ・もどす・ヒント・テーマ切替・リロード後の途中再開を確認する。

## 次にやること（必要になったら）
- [ ] iPhone 実機でキーパッド高さと `100dvh` の収まりを確認・微調整
- [ ] 必要であれば「ヒント時にどのロジックで決まるか」の軽量ハイライトや、誤入力自動チェック ON/OFF を検討（シンプルさを壊さない範囲で）
