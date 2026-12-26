# 深夜コンビニ・四番街店 — 現在の状態（CURRENT_WORK）

## 概要
深夜のコンビニで 00:00〜05:00 のワンオペ夜勤をこなしながら、「人間のお客様には売る／怪異だけはお断りする」ホラー仕分け＆店舗運営シミュレーションの土台（`v1.2.0`）。
将来の「お化けも客として運営するコンビニ経営」へ拡張しやすいよう、全顧客に `faction`（現状 `'human' | 'hostile_anomaly'`）を持たせた設計になっている。

## いまの機能
- **実写ホラー風アセット 13点（WebP）**: レジ視点背景、裏口廊下背景、裏口怪異、笑顔怪異、監視カメラ異形、人間客 8種
- **毎時間ルール追加（00:00〜04:00、全5ルール／7種プールから毎回シャッフル）**:
  - 影のない客／カメラに映らない客／カメラで姿が変わる客／不自然に笑う客／店にない品を出す客／名前を呼ぶ客／今夜すでに来た客
  - `repeat_customer` は 00:00 には配置されず、`unnatural_smile` と同時選択して顔重複ゼロを保証
- **来店・退店の演出サイクル**: `idle`（無人の静けさ・約45%で雨のドア外を人影が通過） → `outside`（閉じたガラス扉の外に立つ人影＋上部センサーLED点灯） → `entering`（自動ドア開閉＋入店チャイム＋足音 ※影なし／カメラ不可視怪異は無音） → `at_counter`（接客・セリフ・待ち時間開始） → `leaving`（会計後はすぐ退店／追い返した怪異は一瞬睨んでから退店）
- **雨・スライド自動ドア・環境音**: `bg-counter.webp` の開口部座標に雨スジ・すりガラス帯付きアルミサッシ自動ドア・センサーLEDを同期描画（レジ＆`CAM-01` 共通。カメラ不可視怪異は「ドアだけが無人の雨道へ開く」恐怖演出になる）。深夜の雨音＋かすかな蛍光灯ハム音・ドア開閉音・接近足音を Web Audio で合成
- **常時表示の防犯カメラモニタ＆3カラム監視デスク（横／縦対応）**: タップ切替なしで常に `CAM-01`（モノクロ走査線＋ノイズ検知・ゲームオーバー時 `NO SIGNAL`）と申し送り付箋を表示。横画面は **左＝防犯カメラ＋付箋、中＝レジ正面／背後、右＝来客・売上＋台帳／背後＋売る・断る** の3カラムで左右の黒帯ゼロ。縦画面は上部にカメラ＋付箋の2分割ストリップを配置。セリフはレジトレイ直上（下部固定）に表示し、どの画面比率でも絶対に顔へ被らない
- **ミス・緊張感**: 怪異へ販売 or 時間切れ＝即営業終了（違反ルールを明示）／人間を拒否・放置・裏口放置＝蛍光灯が1灯消灯（0灯で真っ暗閉店）
- **営業日報＆設備投資（マルチデイ永続セーブ）**: 売上＋危険手当（追い返し `+¥300`）＋灯りボーナス（残灯 `×¥200`）で以下5種を強化可能：
  - `extra_light`（予備の蛍光灯） / `hd_cctv`（高感度カメラ） / `backdoor_sensor`（裏口センサー） / `premium_stock`（深夜の品揃え強化） / `salt_ward`（鎮めの盛り塩）
- **店舗台帳（一時停止）**: 有効ルール一覧・**当店の取扱商品（ラインナップ＋売価、強化反映）**・今夜会計した客のミニサムネイル一覧（`wrong_item` / `repeat_customer` 照合用）
- **プロシージャル効果音**: 入店チャイム（通常／不気味）、レジ会計、お断り、カメラ切替、裏口軋み／閉扉、蛍光灯消灯、メモ追加、ゲームオーバー、朝5時クリア、設備購入（共通ミュート連動）

## ファイル構成
- `midnight-konbini/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v5'`, `gameVersion: '1.2.0'`、13 WebP）
- `midnight-konbini/assets/` — 実写背景2枚＋怪異3枚＋人間客8枚（WebP）
- `midnight-konbini/css/konbini.css` — 1画面完結スタイル（iOS safe-area・固定下部デッキ）
- `midnight-konbini/js/rules.js` — 7ルール・8キャラ・商品・設備投資・`buildShift`
- `midnight-konbini/js/engine.js` — 純粋シミュレーションエンジン（DOM非依存）
- `midnight-konbini/js/renderer.js` — レジ／防犯カメラ／裏口／ジャンプスケア／朝の光 Canvas2D
- `midnight-konbini/js/sfx.js` — Web Audio プロシージャル効果音
- `midnight-konbini/js/index.js` — プリロード・UI・履歴・営業日報ショップ・セーブ
- `midnight-konbini/tests/engine.test.mjs` — `node:test` 単体テスト

## 動作確認手順
1. 単体テスト: `node --test midnight-konbini/tests/*.test.mjs`
2. 構文チェック: `node --check midnight-konbini/js/rules.js; node --check midnight-konbini/js/engine.js; node --check midnight-konbini/js/renderer.js; node --check midnight-konbini/js/sfx.js; node --check midnight-konbini/js/index.js; node --check midnight-konbini/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「深夜コンビニ・四番街店」を起動し、レジ判断・防犯カメラ切替・裏口監視・規則モーダル一時停止・朝5時の営業日報＆設備購入を確認する。
