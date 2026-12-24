# 真夜中の校舎 — 作業報告（WORK_REPORT）

## 2026-12-24 — v1.0.0 新規作成
- **やったこと**:
  - 実写ホラー風アセット9点（WebP）を `midnight-school/assets/` に生成・加工。
  - `world.js`（8部屋・全双方向・カギ3つ・電池・秘密の名札・恐怖演出ホットスポット）と `engine.js`（追跡AI・隠れんぼ・電池・マルチエンド）を作成。
  - `renderer.js`（リアルタイム懐中電灯マスク・光に当たると浮かぶ調査点・ロッカー隙間覗き＋追跡者通過・ジャンプスケア突進）と `sfx.js`（プロシージャルSE）を作成。
  - `school.css`・`index.js`・`sw-assets.js` を作成し、`common/js/games-registry.js` / `sw.js` / `common/js/app.js` / `index.html` に登録（`SHELL_VERSION`: `v239` → `v240`）。
  - `tests/engine.test.mjs` とドキュメントを作成。
- **なぜ**:
  - 「エレベーターは向こうが来るやつだけど、今度はこっちが進むホラー系アドベンチャー（懐中電灯で探索してカギを集め、気配が来たら隠れる）」というユーザー要望に応えるため。
- **検証結果**:
  - `node --test midnight-school/tests/*.test.mjs`: 6/6 通過（約133ms。全8部屋双方向接続・カギ3つ/電池/名札・隠れんぼ消灯生存／点灯発見／追跡失敗・2種エンディングを検証）。
  - `node --check`: `midnight-school/js/*.js` / `sw-assets.js` / `sw.js` / `common/js/app.js` / `common/js/games-registry.js` すべてエラーなし。
  - `school_contact_sheet.png` 目視確認: 全9 WebP（計 262.1 KB）、追跡者クロマキーの緑フリンジ0、各部屋ホットスポット＆ロッカースリット位置を実写写真に合わせて微調整済み。
- **残したこと**:
  - iPhone 実機での懐中電灯半径・暗さ・難易度の手触り確認。
- **つまずいた点**:
  - なし。
