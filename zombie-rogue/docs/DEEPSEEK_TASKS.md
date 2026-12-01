# 作業指示書：zombie-rogue（ゾンビストライク：境界街）新規ロジックモジュール実装

## コンセプト
ボクセル／ブロック調のオープンワールド街で、**バイク・戦車・ヘリまでクラフトして乗れる**、そして**ゾンビとその亜種モンスターを乗り物で薙ぎ倒す or 罠に嵌めて一網打尽にする爽快感**を味わうサバイバルTPS。

## 厳守ルール
1. **編集・作成してよいのは `zombie-rogue/` 内の新規ファイルのみ**。
   - 既存ファイル（`zombie-rogue/js/index.js`, `combat.mjs`, `field.mjs`, `survival.mjs`, `base.mjs`, `scenery.mjs`, `css/game.css`, `sw-assets.js` 等）や `zombie-tps/`、ルート共有ファイルは **一切編集しないこと**（統合は別セッションで行う）。
2. Three.js に依存しない **純粋な ES Module（`.mjs`）** で実装し、Node.js 標準テスト（`node:test` + `node:assert/strict`）で単体テストを書くこと。
3. 完了前に `node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスさせること。
4. `git commit` や `git push` は不要（ファイル作成とテスト通過までで完了）。

---

## タスク1：罠システム
- 作成ファイル：
  - `zombie-rogue/js/traps.mjs`
  - `zombie-rogue/tests/traps.test.mjs`

### 仕様
ゾンビの群れを誘い込んで一網打尽にする爽快な罠ロジック。

- **罠の種類（`TRAP_DEFS` を export）**：
  1. `spike`（スパイク床）：踏んだ敵に継続ダメージ＋移動減速（低コスト・複数設置向き）
  2. `shock`（電撃コイル）：一定間隔で周囲の敵に感電ダメージ＋スタン（チェーン連鎖感電）
  3. `mine`（地雷）：敵が踏むと大爆発＋吹き飛ばし（1回使い切り・高火力）
  4. `decoy`（誘引スピーカー）：一定時間、周囲のゾンビを自分の座標へ引き寄せる（地雷や戦車とのコンボ用）
- **必須エクスポート**：
  - `TRAP_DEFS`：各罠の `{ id, name, cost: { scrap, cloth, parts }, radius, damage, duration, maxCharges, knockback }`
  - `createTrapState()`：設置済み罠リストを返す
  - `placeTrap(state, stock, id, x, z, maxTraps = 12)`：物資消費して設置（不足・上限超過・不正IDなら `false`、成功時は設置オブジェクトまたは `true`）
  - `stepTraps(state, zombies, dt)`：
    - `zombies` は `{ id, x, z, alive, speed, stunT? }[]` の配列
    - 戻り値：`{ hits: [{ zombie, damage, stun, knockbackX, knockbackZ, trapId }], attractTarget: { x, z, radius } | null, detonated: [{ id, x, z, radius }] }`
    - 寿命切れ・使い切りの罠は自動除去

---

## タスク2：乗り物クラフト＆挙動
- 作成ファイル：
  - `zombie-rogue/js/vehicles.mjs`
  - `zombie-rogue/tests/vehicles.test.mjs`

### 仕様
バイク・戦車・ヘリをクラフトして乗り降りし、群れを薙ぎ倒すロジック。

- **乗り物の種類（`VEHICLE_DEFS` を export）**：
  1. `bike`（武装バイク）：高スピード・小回り抜群・衝突した敵を勢いよく吹き飛ばす
  2. `tank`（戦車）：鈍足だが超耐久・接触した敵を無双のように轢き潰す・主砲（範囲爆風）を撃てる
  3. `heli`（戦闘ヘリ）：垂直離着陸＆空中ホバリング（`y` 高度あり）・地上ゾンビの攻撃を受けない・機銃＆ロケット掃射
- **必須エクスポート**：
  - `VEHICLE_DEFS`：各乗り物の `{ id, name, cost: { scrap, parts, fuel }, maxHp, maxSpeed, accel, turnRate, ramDamage, ramKnockback, flyHeight, weapon: { name, cooldown, damage, blastRadius, range } }`
  - `createVehicleState()`：マップ上のクラフト済み乗り物一覧と搭乗中IDを管理
  - `craftVehicle(state, stock, id, x, z)`：物資消費してプレイヤー近くに生成（不足・不正IDなら `false`）
  - `toggleMount(state, playerPos, maxDist = 4)`：最寄りの乗り物に乗る／降りる
  - `stepVehicle(state, input, dt, zombies, boundsHalf)`：
    - `input`: `{ mx, my, yaw, fire, ascend?, descend? }`
    - 搭乗中の移動・旋回・高度更新（`boundsHalf` 内に収める）
    - 一定速度以上の体当たり／轢き潰し判定（`ramHits`）と、主砲・機銃発射（`shot`）を返す
    - 戻り値：`{ active, pos, yaw, speed, ramHits: [{ zombie, damage, knockbackX, knockbackZ }], shot: { kind, x, y, z, yaw, damage, blastRadius, range } | null }`

---

## タスク3：ゾンビ亜種モンスター
- 作成ファイル：
  - `zombie-rogue/js/monsters.mjs`
  - `zombie-rogue/tests/monsters.test.mjs`

### 仕様
原作の4種（`walker`, `runner`, `brute`, `spitter`）を拡張し、見た目差分とドロップを持つ亜種モンスター定義。

- **亜種ラインナップ（`MONSTER_DEFS` を export）**：
  - `walker`（徘徊ゾンビ）：基本型
  - `runner`（高速ランナー）：素早い
  - `bomber`（自爆ボマー）：`walker`ベース・赤発光・撃破または接近で周囲を巻き込む爆発（他のゾンビも吹き飛ばせる）
  - `juggernaut`（装甲ジャガーノート）：`brute`ベース・巨大・高HP・倒すと高確率で `parts`（機械部品）を大量ドロップ
  - `stalker`（跳躍ストーカー）：`runner`ベース・暗色・俊敏
  - `spitter`（酸スピッター）：遠距離酸攻撃
- **必須エクスポート**：
  - `MONSTER_DEFS`：各亜種の `{ id, baseKind, name, hpMul, speedMul, scaleMul, tint, emissive?, explodeRadius?, explodeDamage?, drops: { scrap, cloth, parts, fuel } }`
  - `rollMonsterKind(rng = Math.random)`：オープンワールド出現用の重み付きランダム抽選
  - `rollLoot(monsterId, rng = Math.random)`：撃破時のドロップ物資 `{ scrap, cloth, parts, fuel, label }` を返す
  - `chainExplosion(origin, zombies, radius, damage)`：`bomber` 撃破時や地雷・戦車砲の誘爆で周囲の敵に連鎖ダメージ＆吹き飛ばしベクトルを返す

---

## 設計上の注意
- 既存の `zombie-rogue/js/survival.mjs` の資源は `scrap, cloth, meds` なので、新資源として `parts`（機械部品）と `fuel`（燃料）を前提にしてOK（統合時に別セッションで `survival.mjs` へ追加する）。
- 各モジュールは副作用なく単体テストできる純粋関数寄りの設計にすること。
- 最後に `node --test zombie-rogue/tests/*.test.mjs` の実行結果と、各モジュールの公開APIサマリーを報告すること。
