# 作業指示書 第3弾：zombie-rogue（ゾンビストライク：境界街）物理サバイバル＆材料開発モジュール

## コンセプト
序盤は **物理的な打撃・斬撃（木の棒・バット・ハンマー・日本刀）と弓矢／スポーツクロスボウだけの泥臭いサバイバル**。
そこから探索・強奪で材料を集め、**材料の精製・生産ルート開発・設計図（ブループリント）発見** を経て、やがて銃火器・爆発物・戦車・ヘリへ到達する本格ローグライク成長体験を深める。

## 厳守ルール
1. **編集・作成してよいのは `zombie-rogue/` 内の新規ファイルのみ**。
   - 既存ファイル（`index.js`, `combat.mjs`, `field.mjs`, `arsenal.mjs`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md` 等）や `zombie-tps/`、ルート共有ファイルは **一切編集しないこと**（統合は別セッションで行う）。
2. Three.js に依存しない **純粋な ES Module（`.mjs`）** で実装し、Node.js 標準テスト（`node:test` + `node:assert/strict`）を書くこと。
3. 完了前に `node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスさせること。
4. `git commit` や `git push` は不要（ファイル作成・テスト通過・実装報告 `docs/DEEPSEEK_TASKS_3_REPORT.md` の作成までで完了）。

---

## タスク1：材料精製＆生産ルート（`zombie-rogue/js/refinery.mjs` ＋ `zombie-rogue/tests/refinery.test.mjs`）
ただの鉄くず・布・部品から、銃器や爆発物・重機を作るための **中間素材（開発材料）** を精製するロジック。

- **中間素材レシピ（`MATERIAL_RECIPES` を export）**：
  1. `gunpowder`（黒色火薬）：`scrap: 1, cloth: 2` → 火薬 +2（銃弾・地雷・火薬開発の素材）
  2. `steel`（強化鋼）：`scrap: 3, fuel: 1` → 強化鋼 +2（日本刀・銃身・戦車装甲の素材）
  3. `spring`（精密バネ）：`scrap: 2, parts: 1` → 精密バネ +2（スポーツクロスボウ・銃の機構・罠の素材）
  4. `explosive`（成形爆薬）：`gunpowder: 2, parts: 2, fuel: 1` → 爆薬 +1（地雷・ロケット弾の素材）
- **必須エクスポート**：
  - `MATERIAL_RECIPES`、`MATERIAL_IDS`
  - `createRefineryState()` → `{ queue: [], produced: { gunpowder: 0, steel: 0, spring: 0, explosive: 0 } }`
  - `canRefine(stock, id)` → 必要素材を満たすか boolean
  - `refineMaterial(state, stock, id, count = 1)` → 素材消費して精製（即時生産して `stock[id]` と `state.produced[id]` を増やす。不足・不正ID・不正countは無変更で `false`）
  - `productionStage(state)` → 生産実績に応じた段階ラベル（`'原始'` / `'鍛冶'` / `'火薬'` / `'重工業'`）を返す

---

## タスク2：物理近接＆弓・クロスボウ戦術（`zombie-rogue/js/melee_arts.mjs` ＋ `zombie-rogue/tests/melee_arts.test.mjs`）
序盤の「物理的打撃・斬撃＋弓・クロスボウ」だけで戦う時間を最高に面白くする戦術ロジック。

- **矢／ボルト種別（`ARROW_TYPES` を export）**：
  1. `wood`（木矢・無料/基本）：ダメージ倍率 `1.0`、静音 `4m`
  2. `iron`（鉄矢・コスト `scrap: 1` で 5本）：ダメージ倍率 `1.45`、装甲貫通 `true`
  3. `fire`（火矢・コスト `cloth: 1, fuel: 1` で 3本）：ダメージ倍率 `1.2`、炎上 `burnDps: 14, burnTime: 4`
  4. `shock`（衝撃ボルト・コスト `scrap: 1, parts: 1` で 3本）：ダメージ倍率 `1.1`、スタン `1.2秒`＋ノックバック `6`
- **近接戦術（パリィ／ジャスト回避カウンター＆武器耐久・研ぎ）**：
  - `createMeleeArtsState()` → `{ arrowType: 'wood', arrows: { iron: 0, fire: 0, shock: 0 }, durability: 100, sharpT: 0, guardT: 0 }`
  - `craftArrows(state, stock, type)` → 矢種をクラフト（`wood` はクラフト不可 `false`）
  - `selectArrow(state, type)` → 矢種切替（`wood` または在庫 > 0 なら切替）
  - `consumeArrow(state)` → 発射時の矢効果 `{ type, dmgMul, pierce, burnDps, burnTime, stun, knockback }` を返す（在庫切れ時は自動で `wood` にフォールバック）
  - `triggerGuard(state)` → 0.45秒のパリィ／ガード受付窓を開く
  - `resolveParry(state, incomingDamage)` → `guardT > 0` ならパリィ成功 `{ parried: true, damageTaken: 0, counterMul: 2.2, stun: 1.4 }`、通常時は `{ parried: false, damageTaken: incomingDamage, counterMul: 1, stun: 0 }`
  - `sharpenWeapon(state, stock)` → `scrap: 1` で耐久全回復＋30秒間「切れ味UP（物理ダメージ 1.3倍）」
  - `stepMeleeArts(state, dt)` → `guardT` と `sharpT` を減算し、現在の物理倍率 `{ meleeDmgMul }` を返す

---

## タスク3：ローグライク設計図（ブループリント）発見システム（`zombie-rogue/js/blueprints.mjs` ＋ `zombie-rogue/tests/blueprints.test.mjs`）
毎ラン、街の探索・山賊キャンプ制圧・武装強盗撃破でランダムに「設計図」を拾い、そのランのビルド方針が変わるローグライク要素。

- **設計図ラインナップ（`BLUEPRINT_DEFS` を export）**：
  - `crossbow`（スポーツクロスボウ設計図・レア度 `common`）
  - `katana`（日本刀鍛造図・`uncommon`）
  - `gunsmith`（旋盤＆火薬製造図・`rare`）
  - `bike`（武装バイク設計図・`rare`）
  - `mine`（対人地雷設計図・`rare`）
  - `tank`（即席戦車設計図・`epic`）
  - `heli`（戦闘ヘリ整備図・`epic`）
- **必須エクスポート**：
  - `BLUEPRINT_DEFS`、`BLUEPRINT_IDS`
  - `createBlueprintState()` → `{ owned: [], duplicates: 0 }`
  - `rollBlueprintDrop(state, source = 'loot', rng = Math.random)`：
    - `source`: `'loot'`（探索） / `'camp'`（山賊キャンプ制圧） / `'boss'`（強盗・ジャガーノート撃破）
    - 未所持の設計図を優先抽選して取得（全所持なら重複ボーナス `{ duplicate: true, bonusParts: 3, bonusScrap: 4 }` を返す）
    - 戻り値：`{ blueprint: def | null, duplicate: boolean, bonusParts, bonusScrap, label }`
  - `hasBlueprint(state, id)` → boolean
  - `blueprintProgress(state)` → `{ ownedCount, totalCount, ratio }`

---

## 完了時の報告
`zombie-rogue/docs/DEEPSEEK_TASKS_3_REPORT.md` を新規作成し、テスト件数と公開APIサマリーを記録すること。
