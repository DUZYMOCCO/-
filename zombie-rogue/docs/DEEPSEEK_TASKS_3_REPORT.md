# 第3弾 実装報告（DeepSeek 担当分・未統合）

作業指示書: `docs/DEEPSEEK_TASKS_3.md`
状態: **モジュールとテストのみ完成。ゲーム本体へは未統合**（統合は別セッション担当）
既存ファイル: 無変更（`git status` で新規7ファイルのみ）

## 検証結果
`node --test zombie-rogue/tests/*.test.mjs` → **112/112 パス**（既存88＋新規24）

| ファイル | テスト数 |
| --- | --- |
| `tests/refinery.test.mjs` | 6 |
| `tests/melee_arts.test.mjs` | 10 |
| `tests/blueprints.test.mjs` | 8 |

## 追加ファイルと公開API

### `js/refinery.mjs`（材料精製＆生産ルート）
- `MATERIAL_RECIPES` / `MATERIAL_IDS` / `PRODUCTION_STAGES`
  - `gunpowder`（黒色火薬）：`scrap:1, cloth:2` → +2
  - `steel`（強化鋼）：`scrap:3, fuel:1` → +2
  - `spring`（精密バネ）：`scrap:2, parts:1` → +2
  - `explosive`（成形爆薬）：`gunpowder:2, parts:2, fuel:1` → +1
- `createRefineryState()` → `{ queue: [], produced: { gunpowder: 0, steel: 0, spring: 0, explosive: 0 } }`
  - `queue` は将来の非同期精製用に予約（現状は即時精製のため未使用）
- `canRefine(stock, id)` → boolean（stock は変更しない）
- `refineMaterial(state, stock, id, count = 1)` → 成功 `true` / 失敗 `false`
  - 素材を `cost × count` 消費し、`stock[id] += out × count`、`state.produced[id]` も加算
  - 不正ID・`count` が整数以外/0以下・素材不足は**無変更で false**
- `productionStage(state | produced)` → `'原始' | '鍛冶' | '火薬' | '重工業'`
  - explosive > 0 → 重工業 / gunpowder > 0 → 火薬 / steel or spring > 0 → 鍛冶 / それ以外 → 原始

### `js/melee_arts.mjs`（物理近接＆弓・クロスボウ）
- `ARROW_TYPES` / `MELEE_CFG`
  - `wood` 倍率1.0・静音4m（クラフト不可）/ `iron` 1.45・装甲貫通・`scrap:1` で5本 / `fire` 1.2・炎上14dps×4秒・`cloth:1, fuel:1` で3本 / `shock` 1.1・スタン1.2秒・ノックバック6・`scrap:1, parts:1` で3本
- `createMeleeArtsState()` → `{ arrowType: 'wood', arrows: { iron, fire, shock }, durability: 100, sharpT: 0, guardT: 0 }`
- `craftArrows(state, stock, type)`（wood・不正ID・不足は `false`）/ `selectArrow(state, type)`（wood は常に可、他は在庫 > 0）
- `consumeArrow(state)` → `{ type, dmgMul, pierce, burnDps, burnTime, stun, knockback }`（在庫切れは木矢へ自動フォールバックし `arrowType` も戻す）
- `triggerGuard(state)` → 受付窓 `0.45` 秒を開く。`resolveParry(state, incomingDamage)` → 成功時 `{ parried: true, damageTaken: 0, counterMul: 2.2, stun: 1.4 }`（1回で消費）、通常時は素通し
- `sharpenWeapon(state, stock)` → `scrap:1` で耐久100回復＋`sharpT = 30`、`stepMeleeArts(state, dt)` → `{ meleeDmgMul }`（`sharpT > 0` なら 1.3）

### `js/blueprints.mjs`（設計図発見）
- `BLUEPRINT_DEFS` / `BLUEPRINT_IDS` / `RARITIES` — `crossbow(common)` / `katana(uncommon)` / `gunsmith, bike, mine(rare)` / `tank, heli(epic)`。抽選用に `weight` と `tier` 付き
- `createBlueprintState()` → `{ owned: [], duplicates: 0 }`
- `rollBlueprintDrop(state, source = 'loot', rng = Math.random)`
  - 入手元で確率とレア寄り度が変わる：`loot` 55%・ブースト無し / `camp` 90%・レア×1.6 / `boss` 100%・レア×2.4
  - 未所持のみを重み付き抽選 → `{ blueprint: def, duplicate: false, bonusParts: 0, bonusScrap: 0, label }`
  - 取りこぼし → `blueprint: null`（`duplicate: false`、ボーナス0）
  - 全所持 → `{ blueprint: null, duplicate: true, bonusParts: 3, bonusScrap: 4 }` かつ `state.duplicates++`
- `hasBlueprint(state, id)` / `blueprintProgress(state)` → `{ ownedCount, totalCount, ratio }`（比は小数3桁）

## 統合時の注意
1. 素材キー `gunpowder` / `steel` / `spring` / `explosive` は `stock` に同居させる前提（`survival.mjs` の資源に追加が必要）。
2. `arsenal.mjs` の Tier 進行とは独立。設計図の `tier` を `TECH_RECIPES` / `MELEE_RECIPES` の tier に突き合わせて解放条件に使う想定。
3. ダメージ・耐久減算・炎上/スタン適用は呼び出し側。モジュールは数値と状態だけ返す。
4. 失敗系はすべて「状態を変えず `false` / `null`」。
5. `docs/CURRENT_WORK.md` / `docs/WORK_REPORT.md` は既存ファイルのため未編集（統合セッションで追記）。

## 現在地への反映案（統合セッション向け）
- 仕様に「材料精製（火薬・強化鋼・バネ・成形爆薬）と生産段階」「矢種4種・パリィ・研ぎ」「設計図ドロップと重複ボーナス」を追加
- ファイル構成に `refinery.mjs` / `melee_arts.mjs` / `blueprints.mjs` を追加
- テスト件数を 112 件へ更新
