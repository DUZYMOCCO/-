# 第5弾 実装報告（DeepSeek 担当分・未統合）

作業指示書: `docs/DEEPSEEK_TASKS_5.md`
状態: **モジュールとテストのみ完成。3D描画・UI統合は別セッション担当**
既存ファイル: 無変更（`factions.mjs` の3クランは色・名前を参照しただけ）

## 検証結果
`node --test zombie-rogue/tests/*.test.mjs` → **143/143 パス**（既存126＋新規17）

| ファイル | テスト数 |
| --- | --- |
| `tests/armor.test.mjs` | 9 |
| `tests/clan_looks.test.mjs` | 8 |

## 追加ファイルと公開API

### `js/armor.mjs`（部位別防具 15種）
- `ARMOR_SLOTS` = `['head', 'body', 'cloak', 'legs']`
- `ARMOR_DEFS` / `ARMOR_IDS` / `armorsForSlot(slot)`（UI用の補助）
  - head: `cloth_hood`(T0 隠密) / `scrap_helm`(T1) / `gasmask_helm`(T2 感染耐性0.45) / `knight_helm`(T4)
  - body: `leather_vest`(T0) / `scrap_plate`(T1) / `chainmail`(T2) / `kevlar_vest`(T3 HP+25) / `exo_armor`(T5 HP+60・速度0.70)
  - cloak: `rag_cloak`(T0 隠密0.80) / `shadow_cloak`(T2 隠密0.62・速度1.14) / `warlord_cape`(T3 HP+20)
  - legs: `cloth_wraps`(T0 速度1.04) / `iron_greaves`(T2) / `tac_boots`(T4 速度1.14)
  - T1〜T5 は `reqTech` = `workshop` / `pipe_arms` / `gunsmith` / `military` / `ordnance`（`arsenal.mjs` の技術IDと一致）
- `createArmorState()` → `{ equipped: { head, body, cloak, legs }, unlocked: [] }`
- `craftArmor(state, stock, id, unlockedTech = [])` → 成功 `true` / 失敗 `false`
  - 初回は技術＆物資チェック＋消費して `unlocked` に追加、同時に装備
  - 既に解放済みなら**無料で着替え**（物資も `unlocked` も変化しない）
- `unequipArmor(state, slot)` → 外す（不正スロットは `false`）
- `armorTotals(state)` → `{ defense, dmgMul, hpBonus, speedMul, stealthMul, infectResist }`
  - `dmgMul = 1 / (1 + defense * 0.025)`、`speedMul` は 0.75〜1.25、`stealthMul` は下限0.55、`infectResist` は 0〜0.8 でクランプ（表示用に小数3桁丸め）

### `js/clan_looks.mjs`（8クラン＆外見ジェネレータ）
- カタログ：`SKIN_TONES`(5) / `HAIR_STYLES`(7) / `HAIR_COLORS`(7) / `BEARD_STYLES`(5) / `ACCESSORIES`(7) / `OUTFIT_STYLES`(6) / `CAPE_STYLES`(5)
- `EXTENDED_CLANS` / `EXTENDED_CLAN_IDS` — 8クラン
  `iron_fang`(0xd94b38) / `night_crow`(0x5c4b8a) / `scrap_dogs`(0xd4a438) / `crimson_lotus`(0x9e1f2e) / `frost_wolf`(0x7fb8d6) / `sand_vipers`(0xc9a45c) / `black_steel`(0x2f353b) / `dusk_cult`(0x24452f)
  各クランは `{ id, name, blurb, primaryColor, accentColor, armorVisual, weights: { hairStyle, beard, accessory, outfit, cape } }`
- `rollExtendedClan(rng)` → 8クランから一様抽選
- `rollHumanLook(clanId, variant = 'bandit', rng)` →
  `{ clanId, clanName, primaryColor, accentColor, skinTone, hairStyle, hairColor, beard, accessory, outfit, cape, armorVisual, label }`
  - クラン重み × 役職バイアスの重み付き抽選。`thief` はフード/バンダナ/隠密マント寄り、`robber` はヘルメット/ガスマスク/重装鎧寄り
  - 重装系 `outfit`（`scrap_plate` / `tactical` / `knight_armor`）は必ず `armorVisual: true`
  - 未知クランは `iron_fang`、未知役職は `bandit` にフォールバック
- `LOOK_LABEL_TABLES` — 日本語ラベル辞書（UI表示用）

## 統合時の注意
1. **`js/char_visuals.mjs` が既にこのAPIを前提に書かれています**（`applyLook(model, look)` が `primaryColor` / `accentColor` / `hairStyle` / `hairColor` / `beard` / `accessory` / `outfit` / `cape` / `armorVisual` を参照）。フィールド名は変更していません。
2. 防具の `color` は3D側のプレート色にそのまま使えます。装備変更時は `equipped` を読み直して `applyLook` を呼び直す想定。
3. `craftArmor` の `stock` は `scrap / cloth / parts / fuel` を直接書き換えます（`survival.mjs` の資源キーと同じ）。
4. 失敗系はすべて「状態を変えず `false`」。
5. `docs/CURRENT_WORK.md` / `docs/WORK_REPORT.md` / `factions.mjs` は既存ファイルのため未編集。

## 現在地への反映案（統合セッション向け）
- 仕様に「部位別防具15種（T0〜T5）」「8クラン＆外見ジェネレータ（顔・髪・ヒゲ・アクセサリ・鎧・マント）」を追加
- ファイル構成に `armor.mjs` / `clan_looks.mjs` を追加
- テスト件数を 143 件へ更新
