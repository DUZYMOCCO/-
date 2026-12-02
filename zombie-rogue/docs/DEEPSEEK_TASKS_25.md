# 第25弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：序盤の謎飛び道具廃止・近接チャンバラ世界観統一＆人間敵への武器装着

ユーザーから「敵の飛び道具がいまいちなんなのかわからないけど、序盤は敵も銃器を持っている可能性は低く、チャンバラの世界」というフィードバックを受けました。

原因を調査したところ：
1. **`humans.mjs` の `bandit`（山賊：人間敵の 45%）の `baseKind` が `'spitter'`（酸弾を吐くゾンビ）** になっており、普通の山賊が口から謎の緑の弾を飛ばしてきていました。
2. ゾンビ側の `spitter`（酸スピッター）も序盤・中央エリアから無制限に出現していました。
3. 人間敵の手が素手で、チャンバラ感が薄い状態でした。

これらを修正し、序盤〜通常探索を **「謎の飛び道具なし・近接武器で斬り合うチャンバラの世界」** へ統一してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/humans.mjs`
  - `zombie-rogue/js/combat.mjs`
  - `zombie-rogue/js/actor_scene.mjs`
  - `zombie-rogue/tests/humans.test.mjs`
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様

### 1. 山賊（`bandit`）の謎飛び道具を廃止し、近接チャンバラへ統一（`humans.mjs`）
- `HUMAN_DEFS.bandit.baseKind` を `'spitter'` → **`'walker'`** へ変更する（全人間敵 `bandit`, `thief`, `robber` が近接戦闘ベースになる）。
- 各人間敵が携行する近接武器を決める純粋関数 **`pickHumanWeapon(variant, seed = 1)`** を `humans.mjs` からエクスポート：
  - `bandit`：`'stick'` または `'bat'`（シードで決定論選択）
  - `thief`：`'katana'` または `'stick'`（シードで決定論選択）
  - `robber`：`'hammer'` または `'bat'`（シードで決定論選択）

### 2. 序盤・中央エリアでの `spitter`（酸弾ゾンビ）出現をブロック（`combat.mjs`）
- `combat.mjs` のゾンビ抽選（`spawnCustom` / `spawnEnemy` / `spawnZoneEnemies`）で、以下の条件では `spitter` を近接ゾンビ（`'walker'` または `'runner'`）へ置き換える：
  - プレイヤーの武装 Tier が `2` 未満（`currentTier(f.arsenal) < 2`：序盤〜中盤前半のチャンバラ期）
  - または出現座標が中央の境界街（`Math.hypot(x, z) < 120`）
- ※ `monsters.mjs` の `MONSTER_DEFS` 定義自体は既存テスト契約のため変更しないこと。

### 3. 人間敵の手に近接武器を持たせてチャンバラ感を強化（`actor_scene.mjs`）
- `actor_scene.mjs` で、男性の人間敵（`human && !femaleBandit`）を `library.create(...)` で生成した直後：
  - `melee`（すでに `installActors` 内で生成済みの `buildMeleeVisuals(THREE)`）の対応武器メッシュ（`pickHumanWeapon(enemy.variant, seedNum)` で選んだ `'stick' | 'bat' | 'hammer' | 'katana'`）を **ジオメトリ・マテリアル共有で `clone()`** し、`actor.meleeSocket.add(weaponMesh)` へ装着する！（新規ジオメトリや新規マテリアルを作らないのでメモリ負荷・GC 負荷ゼロ、破棄時は `actor.dispose()` で親ごと外れる）。
  - 遠距離 LOD（`useFarSkin` / `distance > 20`）時は `weaponMesh.visible = !useFarSkin && distance <= 20` として遠景負荷も抑える。

### 4. テスト（`zombie-rogue/tests/humans.test.mjs`）
以下を追加して検証：
- `HUMAN_DEFS` のすべての人間敵（`bandit`, `thief`, `robber`）が `baseKind !== 'spitter'`（謎の酸弾飛び道具を撃たない近接ベース）であること。
- `pickHumanWeapon` が全人間タイプに対して有効な近接武器 ID（`stick` / `bat` / `hammer` / `katana`）を決定論的に返すこと。
- `node --test zombie-rogue/tests/*.test.mjs` が **全件パス** することを確認して簡潔に報告してください。
