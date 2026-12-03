# Round 33-B (DeepSeek 4.1): 集合住宅跡（`apartment`）単体の真っ暗廃墟ファサード追加

## 参照
- スキル：`d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md`
- お手本：`zombie-rogue/js/ruin_facade.mjs`（`store` および `office` 実装）
- 建物寸法：`zombie-rogue/js/ruin_buildings.mjs` の `apartment`

## 目的（今回は `apartment` 1 棟だけ！短く確実に書くこと）
`zombie-rogue/js/ruin_facade.mjs` の `BUILDERS` に **`apartment`** だけを追加し、`zombie-rogue/tests/ruin_facade.test.mjs` に `apartment` の検証（`assertDarkFacade`：ドローコール 8 以下・完全無灯火・`dispose()` 解放、および歩行経路・物資回収）を追加する。
（※ テスト2の untouched control はまだ未登録の `warehouse` に切り替えること）

## 厳守事項
- 編集対象は `zombie-rogue/js/ruin_facade.mjs` と `zombie-rogue/tests/ruin_facade.test.mjs` のみ。
- **完全無灯火**：`porchLight` なし・`emissive` なし・追加 `Light` なし。旧 `apartment` 内の `light` 蛍光灯・平面ガラスは `apartmentLegacyBox` でマスクして完全消灯にする。
- 既存 `ruin_buildings.mjs`・総箱数 1,360・既存テスト 439 件は一切変更しない。
- `apartment` ビルダーは `store` / `office` と同じ `makeWeatheredSignAtlas` ＋ `createFacadeBatch` を使い、約 110〜150 行で簡潔にまとめる：
  - 外観：Canvas 劣化館銘板「境界ハイツ / KYOUKAI HEIGHTS」、入口脇の錆びた集合ポスト（一部扉開き）、1F/2F 窓サッシ＋割れガラス片（`brokenWindow`）、2F 廊下・ベランダの錆びた手すり格子＆傾いた物干し竿、軒先の室外機。
  - 室内（`apartment-1f(-3.2,0,-2.8)`・`apartment-2f(1.6,F,2.2)`・階段・入口通路を絶対に塞がない）：1F 玄関ドア枠＆部屋番号「101」「102」・朽ちたローテーブル・傾いた本棚・段ボール・消灯シーリング枠、2F 部屋番号「201」「202」・傾いた棚・古カレンダー貼り紙・床ガラス片。
- 最後に `node --test zombie-rogue/tests/ruin_facade.test.mjs` と `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認すること。
