# 深夜コンビニ・四番街店 — 作業報告（WORK_REPORT）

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
