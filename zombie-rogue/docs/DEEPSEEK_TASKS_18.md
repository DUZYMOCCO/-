# 第18弾 DeepSeek 4.1 Flash 担当指示書：バッグ／クラフト2画面分離＋薬で感染回復＋食料・満腹度システム

ユーザーから以下の2点の要望がありました：
1. **「感染は薬で回復？あと食料の概念はあったほうがリアルだね」**
2. **「所持品と強化・製作が一つのウィンドウに入ってるのかな。わかりにくい」**

これらを一貫したサバイバル体験として実装してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/field.mjs`
  - `zombie-rogue/js/structures.mjs`
  - `zombie-rogue/js/houses.mjs`
  - `zombie-rogue/js/humans.mjs`
  - `zombie-rogue/js/combat.mjs`
  - `zombie-rogue/js/craft_icons.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/css/game.css`
  - `zombie-rogue/tests/food_meds_ui.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/js/survival.mjs`（既存 `survival.test.mjs` の `deepEqual` 契約を壊さないため）、`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。

---

## 仕様

### 1. 薬（`meds`）による感染回復
- **`act(f, g, 'use_meds')`（新アクション：「薬を飲む」）**：
  - 条件：`f.stock.meds >= 1` かつ `(f.stock.infection > 0 || g.hp < g.maxHp)`。
  - 効果：`f.stock.meds -= 1`、`f.stock.infection = Math.max(0, f.stock.infection - 40)`、`g.hp = Math.min(g.maxHp, g.hp + 10)`。
  - メッセージ：`薬を飲んだ（感染-40%・HP+10）`。
- **既存の `act(f, g, 'medkit')`（手当て：布1＋薬1）**：
  - 既存の HP+35 に加え、感染も `-15%` 回復する（`f.stock.infection = Math.max(0, f.stock.infection - 15)`）。
  - HP満タンでも感染が `> 0` なら使用可能にする。

### 2. 食料（`food`）＆満腹度（`hunger`: 100→0%）システム
- **初期値（`field.mjs` の `createField`）**：
  - `stock` に `food: 2, hunger: 100` を追加（`survival.mjs` は触らないこと！）。
- **`act(f, g, 'eat_food')`（新アクション：「非常食を食べる」）**：
  - 条件：`f.stock.food >= 1` かつ `(f.stock.hunger < 100 || g.hp < g.maxHp)`。
  - 効果：`f.stock.food -= 1`、`f.stock.hunger = Math.min(100, (f.stock.hunger ?? 100) + 45)`、`g.hp = Math.min(g.maxHp, g.hp + 12)`。
  - メッセージ：`非常食を食べた（満腹+45%・HP+12）`。
- **時間経過による満腹減少（`field.mjs` の `stepField`）**：
  - `hunger` は `dt * 0.22`（約 7.5 分で 100→0）のペースで減少（下限 0）。
  - 状態効果（`f.hungerSpeedMul` として保持し、`index.js` の `moveMul` へ掛け合わせる）：
    - `hunger >= 70`：`f.hungerSpeedMul = 1.05`（元気ボーナス）
    - `hunger <= 0`：`f.hungerSpeedMul = 0.85`、さらに `g.hp` が毎秒 `1.2` ずつじわじわ減る（ただし HP が 1 未満で即死させず、下限 1 で止めるか 0 で倒れるかは「空腹ダメージで HP が減る（HP 5 以下ではさらにゆっくり 0.4/s）」として急死を防ぐ）。
    - それ以外：`f.hungerSpeedMul = 1.0`。
- **食料の入手ルート**：
  - `field.mjs` の物資漁り（`scavenge` 後や屋内物資回収時）：廃墟コンビニ（`ruinId === 'convenience'` 等）や通常探索で確率的に `food +1〜2` を入手できるようにする。
  - `humans.mjs` の `rollHumanLoot` / `combat.mjs` の `applyLootToStock`：`food` フィールドに対応させ、人間敵撃破時に確率（約35%）で `food +1` をドロップ。
  - `houses.mjs`：
    - 親切な家のギフトに `food +1` と満腹 `+25%` 回復を追加。
    - 行商人の `TRADE_OFFERS` に「非常食×2（鉄くず×1＋布×1）」を追加（アイコンは `'food'`）。
- **調理台の「手料理」（`structures.mjs` の `useLivingStation`）**：
  - `cook_meal` は **`stock.food >= 1` なら `food` を 1 消費** し、`heal: 60, infectReduce: 15, hungerRestore: 85` を返す（`field.mjs` の `living:` 処理で `hunger` も回復させる）。
  - 後方互換：既存テスト（`structures.test.mjs`）で `food` が未定義の `stock` が渡された場合のみ、従来の `cloth >= 1 && meds >= 1` にフォールバックすること。
- **キャンプ休憩（`shelter_rest`）**：満腹 `+15%` 回復も少し付く。
- **アイコン（`craft_icons.mjs`）**：
  - 8×8 ピクセルアイコン **`food`**（一目で分かる缶詰または焼き肉／パンのシルエット）と **`bag`**（バッグ・リュックアイコン）を追加すること。

### 3. 「バッグ（所持品）」と「クラフト（製作・強化）」の2ウィンドウ分離（`index.js`, `css/game.css`）
- **上部ストリップ（`.zr-strip`）の改善**：
  - 右端の `[手帳]` ボタン1個を、**`[バッグ]`**（`data-field="bag"`）と **`[クラフト]`**（`data-field="craft"`）の **2つの明確なボタン** に分離する（横幅はコンパクトに収める）。
  - 感染バーの隣（同じ行または2カラム横並び）に、スリムな **満腹バー（`満腹 XX%`）** を常時表示する（25%以下で黄色警告、10%以下で赤警告）。
  - 上部ストリップの資源表示にも `food`（食料）を含める。
- **ウィンドウ切替（`this.bookMode = 'bag' | 'craft' | 'trade'`）**：
  - **`bag` モード（🎒 バッグ：所持品・使う・装備・ステータス）**：
    - ヘッダーにタイトル「🎒 バッグ」＋「クラフトへ切替」ショートカット＋シンプルな3タブ：**`アイテム` / `装備` / `ステータス`**。
    - **`アイテム` タブ**：
      - 上段に **現在の体調サマリー**（HP・感染%・満腹%の数値＆ミニバー）。
      - 中段に **すぐ使える消費アイテムカード**（ワンタップ実行）：
        1. **薬を飲む**（薬×1 → 感染-40%・HP+10）
        2. **非常食を食べる**（食料×1 → 満腹+45%・HP+12）
        3. **手当て**（布×1＋薬×1 → HP+35・感染-15%）
        4. **ろ過器交換**（鉄×1＋布×1 → 感染進行抑制＆浄化-25%）
      - 下段に **所持素材一覧グリッド**（アイコン＋**日本語名**＋所持数：鉄くず・布・薬・食料・部品・燃料・火薬・鋼鉄・バネ・爆薬）。
    - **`装備` タブ**：
      - **所持済み（解放済み）の武器・銃/弓・4部位防具のみ** を表示して装備切替（未作成レシピは表示しないのでスッキリ！）。
    - **`ステータス` タブ**：
      - 従来の `growth` タブ（レベル・能力・武器熟練・初期化）。
  - **`craft` モード（🔨 クラフト：製作・強化・建築）**：
    - ヘッダーにタイトル「🔨 クラフト」＋「バッグへ切替」ショートカット＋タブ：**`武器` / `防具` / `建築` / `精製` / `拠点` / `罠` / `乗物`**。
    - 武器タブでは製作・技術開発・強化（装備中武器のリズム強化）に専念。
    - 拠点タブからは `medkit`（手当て）をバッグ側へ移設し、建築・防具補強・ガジェット・シェルター管理に整理。
  - **`trade` モード（行商人の売店）**：
    - 行商人と話したときに開く専用画面。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/food_meds_ui.test.mjs` を新規作成し、以下を自動検証すること：
   - `act(f, g, 'use_meds')` で薬1を消費して感染 -40%・HP +10 されること（薬不足時は失敗）。
   - `act(f, g, 'medkit')` で HP +35 かつ感染 -15% されること。
   - `act(f, g, 'eat_food')` で食料1を消費して満腹 +45%・HP +12 されること。
   - `stepField` で時間経過により満腹度が減少し、`hunger >= 70` で `hungerSpeedMul > 1`、`hunger === 0` で `hungerSpeedMul < 1` になること。
   - 調理台 `cook_meal` が `food` を消費して `hungerRestore: 85` を返すこと。
   - `craft_icons.mjs` の `food` / `bag` アイコンが有効な 8×8 グリッドであること。
2. `node --test zombie-rogue/tests/*.test.mjs` を実行し、既存テストを含む **全件パス** を確認すること。
3. 完了したら、変更点とテスト結果を簡潔に報告してください。
