# Round 33-A (DeepSeek 4.1): 廃墟オフィス（`office`）単体の真っ暗廃墟ファサード追加

## 参照
- スキル：`d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md`
- お手本：`zombie-rogue/js/ruin_facade.mjs`（`store` 実装）
- 建物寸法：`zombie-rogue/js/ruin_buildings.mjs` の `office`

## 目的（今回は `office` 1 棟だけ！短く確実に書くこと）
`zombie-rogue/js/ruin_facade.mjs` の `BUILDERS` に **`office`** だけを追加し、`zombie-rogue/tests/ruin_facade.test.mjs` に `office` の検証（ドローコール 8 以下・完全無灯火・`dispose()` 解放）を追加する。

## 厳守事項
- 編集対象は `zombie-rogue/js/ruin_facade.mjs` と `zombie-rogue/tests/ruin_facade.test.mjs` のみ。
- **完全無灯火**：`porchLight` なし・`emissive` なし・追加 `Light` なし。
- 既存 `ruin_buildings.mjs`・総箱数 1,360・既存テスト 439 件は一切変更しない。
- `office` ビルダーは `store` と同じ `makeWeatheredSignAtlas` ＋ `createFacadeBatch` を使い、約 100〜140 行で簡潔にまとめる：
  - 外観：Canvas 劣化看板「境界開発ビル / KYOUKAI BLDG」、少し傾いたエントランス庇、1F/2F 窓サッシ＋割れガラス片（`brokenWindow` 再利用）、軒先の室外機＆配管、屋上の看板鉄骨枠＆空調ユニット。
  - 室内（`office-lobby(-3.4,0,4.0)` と `office-2f(4.0,3.75,1.4)` と階段を塞がない）：1F 受付カウンター＆フロア案内プレート＆消灯蛍光灯＆床ガラス片、2F 傾いた事務デスク 2 台＆非常口プレート。
- 最後に `node --test zombie-rogue/tests/ruin_facade.test.mjs` と `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認すること。
