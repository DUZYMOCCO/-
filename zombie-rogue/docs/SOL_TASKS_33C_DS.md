# Round 33-C (DeepSeek 4.1): 廃墟倉庫（`warehouse`）単体の真っ暗廃墟ファサード追加

## 参照
- スキル：`d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md`
- お手本：`zombie-rogue/js/ruin_facade.mjs`（`store` / `office` / `apartment` 実装）
- 建物寸法：`zombie-rogue/js/ruin_buildings.mjs` の `warehouse`

## 目的（ラスト 1 棟 `warehouse` だけ！短く確実に書くこと）
`zombie-rogue/js/ruin_facade.mjs` の `BUILDERS` に **`warehouse`** を追加し、既存廃墟 4 棟（`office` / `store` / `apartment` / `warehouse`）すべての真っ暗廃墟ファサード化を完了する。
あわせて `zombie-rogue/tests/ruin_facade.test.mjs` に `warehouse` の検証（`assertDarkFacade`：ドローコール 8 以下・完全無灯火・`dispose()` 解放、歩行経路・ロフト・物資回収）を追加する。
（※ テスト 2 で全 4 棟の旧発光ランプがすべて隠れていることを検証し、untouched control には建物外の通常マップ箱を使うこと）

## 厳守事項
- 編集対象は `zombie-rogue/js/ruin_facade.mjs` と `zombie-rogue/tests/ruin_facade.test.mjs` のみ（`WORK_REPORT.md` / `CURRENT_WORK.md` / `sw-assets.js` / `index.js` は親エージェントがまとめて更新するため触らないこと）。
- **完全無灯火**：`porchLight` なし・`emissive` なし・追加 `Light` なし。旧 `warehouse` 内の `light` ランプ・平面ガラスは `warehouseLegacyBox` でマスクして完全消灯にする。
- 既存 `ruin_buildings.mjs`・総箱数 1,360・既存テスト 439 件は一切変更しない。
- `warehouse` ビルダーは `store` / `office` / `apartment` と同じ `makeWeatheredSignAtlas` ＋ `createFacadeBatch` を使い、約 110〜150 行で簡潔にまとめる：
  - 外観：Canvas 劣化ステンシル看板「第2整備倉庫 / NO.2 DEPOT」（退色した黄黒警戒帯つき）、大開口上部の巻き上げシャッター収納箱＆途中で止まって歪んだシャッタースラット上部、入口左右の警戒縞ボラード＆錆びた消火器箱、壁面の大型換気フード＆ダクト配管。
  - 室内（`warehouse-floor(1.4,0,1.4)`・`warehouse-loft(-2.6,LOFT,-3.2)`・階段・大開口通路を絶対に塞がない）：壁の「安全第一 / ヘルメット着用」「BAY-2 整備ピット」「関係者以外立入禁止」劣化貼り紙、傾いた工具棚＆作業台、木製パレット＆ドラム缶風の金属樽、消灯した吊り下げ高天井ランプシェード、床の汚れ・破片。
- 最後に `node --test zombie-rogue/tests/ruin_facade.test.mjs` と `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認すること。
