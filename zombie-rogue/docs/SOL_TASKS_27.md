# 第27弾 Sol 6.2（Codex 枠）担当指示書：序盤から作れる投擲暗殺武器3種（手製投げナイフ・手製手裏剣・手製クナイ）＆遠距離無音ステルスキル

ユーザーから「しばらく銃は手に入れられないけど、投げナイフとかは作れる。遠距離からでもステルスキル可能」「手製の 手裏剣 クナイ なんかもあると面白いね」という要望を受けました。

銃が手に入る前の序盤から鉄くず・布で作れ、**無音で遠距離から未警戒の敵をステルスキルできる投擲武器 3 種（手製投げナイフ・手製手裏剣・手製クナイ）** を実装してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/throwing_knife.mjs`（新規：純データ・Three.js 非依存の投擲武器3種モジュール）
  - `zombie-rogue/js/craft_icons.mjs`（8×8 `knife`, `shuriken`, `kunai` アイコン追加）
  - `zombie-rogue/js/field.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/tests/throwing_knife.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/js/gadgets.mjs`（既存 `gadgets.test.mjs` 契約保護のため）、`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様

### 1. 投擲武器3種モジュール（`zombie-rogue/js/throwing_knife.mjs`）
- **`THROWABLE_DEFS`**（3種、すべて開始直後からクラフト可能・技術要件なし）：
  1. **`knife`（手製投げナイフ）**：
     - `stockKey: 'knives'`, `cost: { scrap: 1 }`, `yield: 3`
     - `range: 18`, `speed: 36`, `cooldown: 0.48`, `hitRadius: 0.85`
     - `baseDamage: 42`, `stealthDamage: 999`, `knock: 1.0`, `noiseRadius: 1.8`, `bleed: null`
     - 説明：バランス型の無音投擲（射程18m・遠距離暗殺可）
  2. **`shuriken`（手製手裏剣）**：
     - `stockKey: 'shurikens'`, `cost: { scrap: 1 }`, `yield: 4`
     - `range: 15`, `speed: 40`, `cooldown: 0.24`, `hitRadius: 0.90`
     - `baseDamage: 30`, `stealthDamage: 999`, `knock: 0.6`, `noiseRadius: 1.5`, `bleed: { dps: 7, time: 3.5 }`
     - 説明：超連射＆出血付与の十字手裏剣（射程15m・遠距離暗殺可）
  3. **`kunai`（手製クナイ）**：
     - `stockKey: 'kunais'`, `cost: { scrap: 1, cloth: 1 }`, `yield: 3`
     - `range: 24`, `speed: 44`, `cooldown: 0.58`, `hitRadius: 0.85`
     - `baseDamage: 58`, `stealthDamage: 999`, `knock: 1.8`, `noiseRadius: 1.8`, `bleed: null`
     - 説明：長射程24m＆高威力・強よろめきの忍びクナイ（遠距離暗殺可）
- `THROWABLE_IDS = Object.freeze(['knife', 'shuriken', 'kunai'])`
- `createKnifeState()`：`{ selected: 'knife', cd: 0, flights: [] }`
- `craftThrowable(stock, id = 'knife')`：指定 ID のコストを消費して `stock[def.stockKey] += def.yield`（成功 `true` / 不足 `false`）。
- `selectThrowable(state, id)`：有効な ID なら `state.selected = id` で `true`。
- `activeThrowableId(state, stock)`：`state.selected` の在庫が 1 以上ならそれを返し、0 のときは在庫がある別種があれば自動でそれを返す（全種 0 なら `state.selected`）。
- `findKnifeTarget(origin, dir, zombies, options = {})`：射程 `range` 以内・前方線分距離 `<= hitRadius` の最寄り生存敵を返す（`options.lineClear` で壁遮蔽判定）。
- `throwKnife(state, stock, origin, dir, zombies, options = {})`：
  - `activeThrowableId` の武器を使用（`options.id` 明示指定も可）。クールダウン中または在庫 0 なら `null`。
  - 在庫を 1 減らし、`state.cd = def.cooldown`。
  - 命中時：未警戒（`!target.alerted`）なら **`stealthKill: true`, `damage: def.stealthDamage (999)`**、警戒済みなら `stealthKill: false, damage: def.baseDamage`。
  - 飛翔データ `{ id, from, to, dist, duration, elapsed: 0 }` を `state.flights` に追加して結果を返す（`bleed`, `knock`, `noiseRadius`, `name` も含む）。
- `stepKnives(state, dt)`：`state.cd` 減算と `flights` 進行・完了除去。

### 2. アイコン・フィールド・UI＆3D飛翔演出（`craft_icons.mjs`, `field.mjs`, `index.js`）
- **`craft_icons.mjs`**：
  - `ICON_PATTERNS` に 8×8 ピクセルアイコン **`knife`**（斜め銀刃＋柄）、**`shuriken`**（十字の銀色手裏剣＋中央穴）、**`kunai`**（菱形刃＋布巻き柄＋リング）を追加。
- **`field.mjs`**：
  - `createField` の `stock` に `knives: 0, shurikens: 0, kunais: 0`、`field` に `knives: createKnifeState()` を追加。
  - `act(f, g, 'throw_craft:<id>')` で `craftThrowable(f.stock, id)` を実行（作成した武器を自動で `selectThrowable` しておくとすぐ投げられて快適！）。
  - `act(f, g, 'throw_sel:<id>')` で `selectThrowable(f.knives, id)` を実行。
- **`index.js`**：
  - **クラフト → `weapons` タブ（先頭付近・技術要件なし）**：
    - `手製投げナイフ ×3`、`手製手裏剣 ×4`、`手製クナイ ×3` の 3 カードを並べて、序盤からどれでも作れるようにする（すでに所持している場合は `装備/切替` または作成時に自動選択）。
  - **バッグ → `アイテム` 画面**：所持素材一覧に `投げナイフ / 手裏剣 / クナイ` の所持数を表示。**`装備` タブ**でも所持している投擲武器の切替が可能。
  - **左ドック（`.zr-dock`）**：`[投擲]` ボタン（`data-field="knife"` / キーボード **`KeyQ`**）を追加。
    - 現在の投擲武器と残数を表示（例：`ナイフ(3)` / `手裏剣(4)` / `クナイ(3)`、全種0本なら `投擲(0)` で `disabled`）。
  - **投擲＆3D飛翔演出（`doThrowKnife()`）**：
    - 3種それぞれ形状が異なる軽量3Dメッシュ（細身ナイフ／十字回転する手裏剣／輪っか付きクナイ、共有ジオメトリ・破棄対応）を `from → to` へ高速飛翔・回転させる！
    - 命中時：`g.hitZombie(...)` に加えて、`bleed`（手裏剣）なら `target.bleedT / bleedDps` を付与。
    - `stealthKill` なら **`遠距離暗殺！`** バナー表示（`{ zr: true }`）、`f.stealthKills++`、`stealth` XP +48、`blade` XP +24 付与！通常命中なら `blade` XP +14。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/throwing_knife.test.mjs` を新規作成し、以下を検証：
   - 3種（`knife`, `shuriken`, `kunai`）すべてのクラフト消費・作成数（3 / 4 / 3）と素材不足時の拒否。
   - 3種それぞれの射程（18m / 15m / 24m）・連射CD（手裏剣が最速）・ダメージ差（クナイが最高）・手裏剣の出血付与。
   - 未警戒敵への遠距離ステルスキル（`stealthKill === true`, `damage === 999`）と、警戒済み敵への通常ダメージ、壁遮蔽（`lineClear === false`）の非命中。
   - 選択中の種が尽きたとき在庫のある別種へ自動フォールバックする `activeThrowableId`。
   - `craft_icons.mjs` の `knife` / `shuriken` / `kunai` アイコンがすべて有効な 8×8 グリッドであること。
2. `node --test zombie-rogue/tests/*.test.mjs` を実行し、**全件パス** を確認して簡潔に報告してください。
