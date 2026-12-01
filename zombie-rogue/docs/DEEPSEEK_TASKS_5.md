# 作業指示書 第5弾：zombie-rogue 防具システム＆クラン拡張・人間敵外見ジェネレータ

## コンセプト
1. **防具システム**：頭・胴・マント・脚の4部位に防具をクラフト＆装備できる。序盤のボロ布・革ベスト・廃材プレートから、隠密マント、重装鎧・タクティカルアーマーまで段階的に成長（ステルス寄り／重装カチカチ寄りなどビルド選択あり）。
2. **クラン増量＆人間敵の外見バリエーション**：山賊・盗賊・強盗たちのクランを豊富に増やし、1人1人に **顔（肌色・傷）・髪型・ヒゲ・アクセサリ（眼帯・ゴーグル・ガスマスク等）・服／鎧・マント** をランダム生成して、街を歩く人間敵とクラン抗争を圧倒的に賑やかにする。

## 厳守ルール
1. **編集・作成してよいのは `zombie-rogue/` 内の新規ファイルのみ**。
   - 既存ファイル（`index.js`, `combat.mjs`, `factions.mjs`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md` 等）や `zombie-tps/`、ルート共有ファイルは **一切編集しないこと**（3Dパーツ描画とUI統合は別セッションで行う）。
2. Three.js に依存しない **純粋な ES Module（`.mjs`）** で実装し、Node.js 標準テスト（`node:test` + `node:assert/strict`）を書くこと。
3. 完了前に `node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスさせること。
4. `git commit` や `git push` は不要（ファイル作成・テスト通過・実装報告 `docs/DEEPSEEK_TASKS_5_REPORT.md` の作成までで完了）。

---

## タスク1：部位別防具システム（`zombie-rogue/js/armor.mjs` ＋ `zombie-rogue/tests/armor.test.mjs`）
- **部位（`ARMOR_SLOTS`）**：`['head', 'body', 'cloak', 'legs']`
- **防具レシピ（`ARMOR_DEFS` を export — 最低14種類以上、T0〜T5 対応）**：
  - `head`（頭）：
    - `cloth_hood`（ボロ布フード・T0・隠密UP・軽防御）
    - `scrap_helm`（廃材ヘルメット・T1・防御UP）
    - `gasmask_helm`（ガスマスク兜・T2・感染耐性大幅UP＋防御）
    - `knight_helm`（黒鋼フルヘルム・T4・高防御）
  - `body`（胴）：
    - `leather_vest`（革ベスト・T0・軽防御＋移動そのまま）
    - `scrap_plate`（廃材プレート鎧・T1・中防御）
    - `chainmail`（鎖帷子・T2・斬撃打撃に強い）
    - `kevlar_vest`（防弾タクティカルベスト・T3・高防御＋HP+25）
    - `exo_armor`（重装強化鎧・T5・超高防御＋HP+60、やや重い）
  - `cloak`（マント・肩）：
    - `rag_cloak`（ボロマント・T0・隠密UP）
    - `shadow_cloak`（夜鴉の隠密マント・T2・視認距離大幅短縮＋移動UP）
    - `warlord_cape`（真紅の覇王マント・T3・HP+20＋防御）
  - `legs`（脚）：
    - `cloth_wraps`（布レギンス・T0・軽防御＋移動UP）
    - `iron_greaves`（鉄のすね当て・T2・中防御）
    - `tac_boots`（重装タクティカルブーツ・T4・高防御＋移動UP）
- **各防具のプロパティ**：
  `{ id, slot, tier, reqTech?, name, color, defense, hpBonus, speedMul, stealthMul, infectResist, cost: { scrap, cloth, parts, fuel } }`
- **必須エクスポート**：
  - `ARMOR_SLOTS`, `ARMOR_DEFS`, `ARMOR_IDS`
  - `createArmorState()` → `{ equipped: { head: null, body: null, cloak: null, legs: null }, unlocked: [] }`
  - `craftArmor(state, stock, id, unlockedTech = [])` → 解放＆即装備（既解放なら無料で着替え、前提技術不足・物資不足・不正IDは無変更で `false`）
  - `unequipArmor(state, slot)` → 指定部位を外す
  - `armorTotals(state)` → 全装備部位の合算 `{ defense, dmgMul, hpBonus, speedMul, stealthMul, infectResist }`
    - `dmgMul = 1 / (1 + defense * 0.025)`（防御が上がるほど被ダメ軽減）
    - `stealthMul` は下限 `0.55`、`speedMul` は `0.75〜1.25` でクランプ、`infectResist` は `0〜0.8` でクランプ

---

## タスク2：拡張クラン＆人間敵外見ジェネレータ（`zombie-rogue/js/clan_looks.mjs` ＋ `zombie-rogue/tests/clan_looks.test.mjs`）
既存の3クラン（`iron_fang`, `night_crow`, `scrap_dogs`）を含む **8クラン** のカラー＆特徴と、人間敵1人1人の **顔・髪型・ヒゲ・アクセサリ・服／鎧・マント** を生成するモジュール。

- **拡張クラン定義（`EXTENDED_CLANS` を export — 8クラン）**：
  1. `iron_fang`（鉄牙団：赤・モヒカン＆トゲ鎧系）
  2. `night_crow`（夜鴉組：紫紺・フード＆隠密マント系）
  3. `scrap_dogs`（廃鉄犬：黄土・ゴーグル＆廃材プレート系）
  4. `crimson_lotus`（紅蓮衆：深紅・侍風＆ポニーテール＆陣羽織マント系）
  5. `frost_wolf`（氷狼団：氷青・毛皮マント＆ヒゲ豪傑系）
  6. `sand_vipers`（砂塵の牙：砂金・バンダナマスク＆軽装盗賊系）
  7. `black_steel`（黒鋼騎士団：黒鉄・フルヘルム＆重装鎧＆大マント系）
  8. `dusk_cult`（黄昏教団：深緑＆金・ガスマスク＆ローブマント系）
- **パーツカタログを export**：
  - `SKIN_TONES`（5色以上の `0xRRGGBB`）
  - `HAIR_STYLES`（`['bald', 'mohawk', 'spiky', 'long', 'ponytail', 'hood', 'helmet']` など7種以上）
  - `HAIR_COLORS`（6色以上）
  - `BEARD_STYLES`（`['none', 'stubble', 'goatee', 'mustache', 'full_beard']` 5種以上）
  - `ACCESSORIES`（`['none', 'eyepatch', 'goggles', 'bandana', 'gasmask', 'scar', 'horns']` 7種以上）
  - `OUTFIT_STYLES`（`['rags', 'leather', 'chainmail', 'scrap_plate', 'tactical', 'knight_armor']` 6種以上）
  - `CAPE_STYLES`（`['none', 'tattered', 'clan_banner', 'fur_cape', 'hooded_cloak']` 5種以上）
- **必須エクスポート**：
  - `EXTENDED_CLANS`, `EXTENDED_CLAN_IDS`
  - `rollExtendedClan(rng = Math.random)` → 8クランから1つ抽選
  - `rollHumanLook(clanId, variant = 'bandit', rng = Math.random)`：
    - クランの雰囲気に寄せた重み付きランダムで外見レシピを返す：
      `{ clanId, clanName, primaryColor, accentColor, skinTone, hairStyle, hairColor, beard, accessory, outfit, cape, armorVisual: boolean, label }`
    - `robber`（武装強盗）は重装鎧・兜・ガスマスクになりやすく、`thief`（盗賊）はフード・バンダナ・隠密マントになりやすいなど、役職らしさも反映すること

---

## 完了時の報告
`zombie-rogue/docs/DEEPSEEK_TASKS_5_REPORT.md` を新規作成し、テスト件数と公開APIサマリーを記録すること。
