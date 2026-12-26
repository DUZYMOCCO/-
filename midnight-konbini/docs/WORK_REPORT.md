# 深夜コンビニ・四番街店 — 作業報告（WORK_REPORT）

## 2026-12-26 — v1.2.2 ハブのキャッシュ更新バグ修正・実シルエット影・商品ラインナップ明示
- **やったこと**:
  - **共有ハブ修正（`common/js/app.js` / `sw.js` `SHELL_VERSION`: `v242` → `v243` / `index.html`）**: 各ゲームの `sw-assets.js` から `version` を取得し、起動時の動的 `import` URL に `?v=<version>` を付与（`meta.load()` フォールバック付き）。これにより、iOS Safari が古い `index.js` をメモリ・HTTPキャッシュに握り続ける問題を根本解消。
  - **実シルエット影（`renderer.js`）**: 丸い楕円グラデーション影を廃止し、オフスクリーン `shadowCanvas`＋`globalCompositeOperation = 'source-in'` で客本人そのままの頭・肩・胴体シルエット影を左後方へ傾けて描画（iOS Safari 互換、`ctx.filter` 不使用）。
  - **商品ラインナップの見落とし解消（`rules.js` / `engine.js` / `index.js` / `konbini.css`）**:
    - ボタン名を `📋 台帳` から **`📋 商品・履歴`** へ変更し、`wrong_item` ルール追加時のモーダルにも**全取扱商品の2列グリッド**を直接表示。
    - 一時停止モーダル見出しを `商品・履歴（一時停止）`・`🛒 当店の取扱商品（これ以外は断る）` に整理。
  - `sw-assets.js` を `v7` / `1.2.2`、`rules.js?v=3`、`engine.js?v=4`、`renderer.js?v=6`、`konbini.css?v=6` に更新。
- **なぜ**:
  - ユーザー実機が古い `v1.1.0` を掴み続けていたため「断るボタン押し出し」「商品ラインナップが見えない」が再発し、さらに「丸い影が人影に見えない」という的確な指摘を受けたため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **8/8 通過**（112.0ms）。
  - `node --check`: `midnight-konbini/js/{rules,engine,renderer,sfx,index}.js` / `sw-assets.js` / `common/js/app.js` / `sw.js` すべて **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - スマホで一度「🔄 最新データに更新」後、タイトル **`v1.2.2`** の表示と影・商品ラインナップ・ボタン配置を確認してもらう。
- **つまずいた点**:
  - ハブが `?v=` なしで `index.js` を動的 import していたため、ゲーム側で `sw-assets.js` を上げても iOS Safari が旧 `index.js` を使い続ける構造になっていた（今回ハブ側で恒久対策）。

## 2026-12-26 — v1.2.1 コンビニ画面を全画面化・最小フローティングHUD＆自然な影へ刷新
- **やったこと**:
  - 外側の枠・巨大な左右サイドパネル・黒い下部レジ帯を全廃し、**コンビニ映像（`#mk-viewport` / `#mk-canvas`）を100%フルスクリーン（`position: absolute; inset: 0;`）**に変更。
  - UI を半透明の最小フローティングHUDへ整理（`index.js` / `konbini.css`）：
    - 左上：コンパクトステータス（`00:00`・`1日目`・`1/10`・`💡`・`¥`）＋**内容に合わせて伸縮する自動高さの申し送り付箋**（無駄な空きボックスゼロ）。
    - 右上：小型の常時ライブ `CAM-01` CRTモニタ（横 `152×96px` / 縦 `120×78px`）＋消音ボタン。
    - 下部：横画面は左右端に `📋 台帳 / 🚪 背後` と `✕ 断る / ✓ 売る` を配置して中央を完全開放。縦画面はコンパクト2段。
  - `renderer.js` で下部黒帯・待機ボックスを削除し、接客中のみ中央下に半透明の**商品ピル＋直上セリフピル**を浮かせる構成に変更（顔被りゼロ）。
  - 客の影から「頭上の丸い黒にじみ」を削除し、**床に伸びる接地影＋首より下の胴体ドロップシャドウ**へ改善。
  - `sw-assets.js` を `v6` / `1.2.1`、`konbini.css?v=5`、`renderer.js?v=5` に更新。
- **なぜ**:
  - ユーザーから「デカい無駄なウインドウが画面を占めてコンビニ部分が4分の1しかない」とのスクリーンショット指摘を受けたため（併せて頭上の不自然な丸い影も修正）。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **8/8 通過**（107.1ms）。
  - `node --check midnight-konbini/js/renderer.js; node --check midnight-konbini/js/index.js; node --check midnight-konbini/sw-assets.js`: **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - 実機での全画面表示・四隅HUDバランス確認。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.2.0 無人の間・自動ドア開閉・外の人影・入退店演出を追加
- **やったこと**:
  - `engine.js` に来店ステージ機械（`idle` → `outside` → `entering` → `at_counter` → `leaving`）を導入。
    - `idle`（無人の静かな間。2人目以降は約45%で雨のドア外を人影が通過し、時には無人の間に裏口も軋む）。
    - `outside`（閉じたガラス扉の向こうに立つ人影＋センサーLED点灯）。
    - `entering`（自動ドア開閉・チャイム・3段階の接近足音。※`no_shadow` / `cctv_invisible` は無音で歩いてくる）。
    - `at_counter`（ここでのみ待ち時間が減り判断ボタンが有効化）。
    - `leaving`（追い返した怪異は一瞬睨んで振動してから後退、ドアが再度開いて退店）。
    - 一時停止（`setPaused(true)`）で `stageTimer` / `doorOpen` も完全停止。
  - `renderer.js` に `_computeCoverRect` と `_renderDoorwayAndOutside` を追加し、`bg-counter.webp` の開口部座標（`ix: 0.468..0.654, iy: 0.365..0.602`）へ**雨スジ・外の人影・アルミサッシ＆すりガラス帯付きスライド自動ドア・センサーLED**をレジ＆`CAM-01`の両方で同期描画。カメラ不可視怪異は「`CAM-01` 上で無人の雨道へドアだけが開く」恐怖演出になる。
  - `renderer.js` で客の入退店（奥のドア位置・小スケール・暗がり＋歩行上下揺れ ⇄ 手前のレジ）と、待機中トレイ表記（`待機中…`）を追加。
  - `sfx.js` に `playDoorSlide` / `playFootstep` / `startAmbience`（極小の雨音＋蛍光灯ハム）/ `stopAmbience` を追加し、`index.js` でミュート・タイトル・ゲームオーバー・クリア・破棄と連動。
  - `sw-assets.js` を `v5` / `1.2.0`、`engine.js?v=3`、`renderer.js?v=4`、`sfx.js?v=2` に更新。
  - `tests/engine.test.mjs` に `waitUntilAtCounter`（裏口防衛対応）と入退店ライフサイクル・ドアイベント・一時停止テストを追加（8件）。
- **なぜ**:
  - ユーザーから「ドアも開けずに唐突に入ってくるから流れ作業みたい。誰もいない瞬間や、自動ドアの向こうに人影が見える演出がほしい」とのフィードバックを受け、原作らしい静寂と緊張の緩急を作るため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **8/8 通過**（106.1ms）。
  - `node --check midnight-konbini/js/{rules,engine,renderer,sfx,index}.js` / `sw-assets.js`: **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - 実機でのテンポ・雨音音量・ドア開閉の見え方チェック。
  - 次期フェーズ: お化けも含めたコンビニ運営シミュレーション要素（友好怪異・専用商品・仕入れ等）。
- **つまずいた点**:
  - なし（テスト側で無人の間に発生した裏口イベントを防衛するようにしたら、全3灯生存の朝5時クリアまで整合）。

## 2026-12-26 — v1.1.1 店舗台帳に取扱商品ラインナップを追加
- **やったこと**:
  - `rules.js` に `getStoreLineup(upgrades)` を追加し、`buildShift` と UI が同じ単一データ源（`premium_stock` 解禁と価格倍率を反映）を参照するように統一。`wrong_item` の文言を「当店の取扱商品にない品・奇妙な品を出す客には売るな／「台帳」の取扱商品と照合」へ改善。
  - `engine.js` に `getStoreLineup()` を公開・再エクスポート。
  - `index.js` / `konbini.css` でモーダルを **「店舗台帳（一時停止）」**（ボタン `📋 台帳 (N)`）へ改め、**「当店の取扱商品（ラインナップ）」** の2列グリッド（アイコン・商品名・現在売価）を追加。`wrong_item` ルール追加時のメモ通知にも取扱品の抜粋プレビューを表示。
  - `sw-assets.js` を `v4` / `1.1.1`、`engine.js?v=2`、`konbini.css?v=4`、`rules.js?v=2` に更新。
  - `tests/engine.test.mjs` に `getStoreLineup` 整合性テスト（初期8品／強化12品、全人間品の一致、全 `wrong_item` 怪異品の非含有）を追加。
- **なぜ**:
  - ユーザーから「店にないものを出すとダメという条件が出たが、そもそも店のラインナップが分からない」という的確な指摘を受けたため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **7/7 通過**（102.8ms）。
  - `node --check midnight-konbini/js/rules.js; node --check midnight-konbini/js/engine.js; node --check midnight-konbini/js/index.js; node --check midnight-konbini/sw-assets.js`: **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - 実機での確認・次期のお化け客込みコンビニ運営シム要素の設計。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.1.0 常時表示の防犯カメラモニタ・横3カラム化・セリフ下部配置
- **やったこと**:
  - `renderer.js` をデュアルキャンバス対応（`new KonbiniRenderer(canvas, cctvCanvas)` / `resizeCctv` / `renderCctvFeed`）にし、**防犯カメラ `CAM-01` をタップ切替なしで常時ライブ表示**（コンパクト描画では下部レジトレイを省き、無人化／異形化が一目で分かる）。ゲームオーバー時は `NO SIGNAL` が点滅。
  - セリフ吹き出しをレジトレイ（56px）直上の下部固定（ダーク透過ピル＋上向きしっぽ）に変更し、**どの解像度・縦横比でも絶対に顔へ被らない**よう修正。通知トーストも上部配置へ変更。
  - `index.js` / `konbini.css` を刷新：
    - 横画面（`@media (min-aspect-ratio: 11/10) and (min-width: 560px)`）＝**3カラム監視デスク**（左＝常時 `CAM-01`＋申し送り付箋、中＝レジ映像、右＝来客/本日売上＋履歴/背後＋縦積み `✓ 売る` / `✕ 断る`）。
    - 縦画面＝上部ストリップに `CAM-01`＋申し送り付箋を並列配置。
    - 冗長になった `📹 カメラ` 切替ボタンを廃止し、`📋 履歴 (N)` / `🚪 背後` の2ボタンへ整理。付箋タップでも履歴・規則モーダルを開けるようにした。
    - タイトル画面のメタ情報に版番号（`v1.1.0`）を表示し、キャッシュ反映を目視確認可能にした。
  - `sw-assets.js` を `v3` / `1.1.0`、`index.js` の `renderer.js?v=3`・`konbini.css?v=3` を更新。
- **なぜ**:
  - ユーザーから「直ってないように見える（端末キャッシュに v1.0.0 が残っていた可能性）」「カメラがいちいちタップしないと見えないのが不便。死んでるスペースに監視カメラモニタを常時置いてほしい」との要望を受けたため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **6/6 通過**（100.2ms）。
  - `node --check midnight-konbini/js/renderer.js; node --check midnight-konbini/js/index.js; node --check midnight-konbini/sw-assets.js`: **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - 実機（ハブ更新後、`v1.1.0` 表示を確認）での横3カラム／縦ストリップ操作感チェック。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.0.1 吹き出し位置修正＆横画面2カラム対応
- **やったこと**:
  - `renderer.js` の `_drawCustomerSprite` を修正し、下部レジトレイ（60px）上のステージ領域基準で客サイズ・位置を算出（横画面は `stageH * 0.90` で大きく見やすく、縦画面は上部に吹き出し余白68pxを確保）。レイアウト情報 `{ cx, topY, bottomY, fw, fh, isWide }` を返すように変更。
  - 通常の客の背後に落ちる影のオフセットをやや左（`-fw * 0.24`）へ調整し、明るい棚・扉枠に対する視認性を向上。
  - `_drawSpeechBubble` をレイアウト連動にし、横画面（`w >= h * 1.15` かつ右側余白あり）は**顔の右横**に左向きしっぽ付きで表示、縦画面は**頭の上**に下向きしっぽ付きで表示。
  - `index.js` で `#mk-viewport` と `.mk-deck` を `.mk-main` で囲み、全モーダルを `#mk-root` 直下へ移動。横画面で右パネルに常時表示される **申し送り付箋（`#mk-side-rules`）** を追加。
  - `konbini.css` に `@media (orientation: landscape) and (min-width: 600px)` の2カラムレイアウト（左＝フル高さのレジ画面、右＝`252px` 申し送り＋操作デッキ）を追加し、左右の黒い空きスペースを解消。縦画面の最大幅も `480px` → `540px` に拡張。
  - `sw-assets.js` を `v2` / `1.0.1`、`index.js` の `renderer.js?v=2`・`konbini.css?v=2` を更新。
- **なぜ**:
  - ユーザー報告スクリーンショットで、横画面時に「吹き出しが顔に被って見えない」「`max-width: 480px` 固定で左右の余白が広すぎる」問題が確認されたため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **6/6 通過**（100.6ms）。
  - `node --check midnight-konbini/js/renderer.js; node --check midnight-konbini/js/index.js; node --check midnight-konbini/sw-assets.js`: **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - 実機（縦・横画面）での見え方確認。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.0.0 新規作成（深夜コンビニ仕分けホラー＆運営土台）
- **やったこと**:
  - 実写ホラー風アセット13点（背景2枚・怪異3枚・人間客8枚、計 **316.7 KB** WebP）を `midnight-konbini/assets/` に生成・加工（新規生成10枚＋クオータ到達のため残り3枚 `cust-ol` / `cust-guard` / `cust-backpack` は `elevator-50f/assets/` の実写人物をウエストアップ切り抜き＋冷蛍光色味調整）。クロマキー縁の緑かぶり除去・再検査で全カットアウトの品質を確認済み。
  - `rules.js`（7種ルール・8キャラ・通常/高単価商品・怪異品・設備投資5種・顔重複ゼロ保証の `buildShift`）を作成。
  - `engine.js`（00:00〜05:00 シフト進行、毎時間の申し送り追加、防犯カメラ・裏口監視・待ち時間減速、営業日報・マルチデイ強化、`faction` 拡張構造）を作成。
  - `renderer.js`（影の有無を明示したレジ描画※iOS Safari互換の純Canvas2D楕円グラデーション影、モノクロ走査線＋ノイズ検知 `CAM-01`、裏口隙間覗き＋閉扉リング、ジャンプスケア、朝の光）と `sfx.js`（プロシージャルSE）を作成。
  - `konbini.css`・`index.js`・`sw-assets.js` を作成し、共有ハブ（`common/js/games-registry.js` / `sw.js` / `common/js/app.js` / `index.html`、`SHELL_VERSION`: `v241` → `v242`）へ登録。
  - `tests/engine.test.mjs` とドキュメントを作成。
- **なぜ**:
  - 『人間のお客様に限ります』風の「毎時間ルールが増えていく深夜コンビニ仕分けホラー」の雰囲気を土台に、今後「お化けも客として運営するコンビニ経営」へ発展させられる構造を作るため。
- **検証結果**:
  - `node --test midnight-konbini/tests/*.test.mjs`: **6/6 通過**（約105ms。ルール決定性・`repeat_customer` 制約・人間無違反・会計／拒否・灯り消滅・裏口閉扉／放置・一時停止・営業日報＆設備投資・翌日反映を検証）。
  - `node --check`: `midnight-konbini/js/{rules,engine,renderer,sfx,index}.js` / `midnight-konbini/sw-assets.js` / `sw.js` / `common/js/games-registry.js` / `common/js/app.js` すべてエラーなし（`CHECK_EXIT=0`）。
  - `konbini_contact_sheet.png` 目視確認: 全13 WebP（316.7 KB）、緑フリンジなし・髪先まで自然・8キャラすべて見分けやすい。
- **残したこと**:
  - ユーザー実機でのプレイ感確認。
  - 次期フェーズ: `faction: 'friendly_ghost'`（お化け専用商品・特殊通貨・棚の仕入れ・バイト雇用などコンビニ運営シム要素）の拡張。
- **つまずいた点**:
  - 画像生成途中で `HTTP 429 RESOURCE_EXHAUSTED`（クオータ上限）が発生したが、背景2枚・怪異3枚・人間客5枚の計10枚は生成済みだったため、残り3枠を既存 `elevator-50f/assets/` の実写人物のウエストアップ切り抜きで補完。
  - 初期クロマキーでは `anom-smile` / `anom-cctv` の髪先にわずかな緑かぶりが残ったが、4px幅エッジの強い despill と孤立ポケット抜きで解消。
