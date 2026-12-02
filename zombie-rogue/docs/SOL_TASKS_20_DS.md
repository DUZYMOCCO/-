# 第20弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：ノックバック物理・死亡崩れ落ち・ヒット演出の脱コミカル＆リアル化

ユーザーから「敵のノックバックや痛がり方を自然にしたい。ゾンビストライクの時のコミカル感は無くす」というフィードバックを受けました。
`survivor.glb` と `girl_pose.mjs` のモーション自体は並行セッション（Sol 6.2）が担当するため、あなたは **ランタイム側のノックバック物理・死亡演出（`death_anim.mjs`）・死亡時の新スキン連動・ヒットフラッシュ抑制** を担当し、コミカル感を払拭してリアルで重みのある戦闘手応えに仕上げてください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/death_anim.mjs`
  - `zombie-rogue/js/combat.mjs`
  - `zombie-rogue/js/actor_scene.mjs`
  - `zombie-rogue/js/survivor_visuals.mjs`
  - `zombie-rogue/js/hit_reaction.mjs`
  - `zombie-rogue/tests/death_anim.test.mjs`（必要に応じた調整・追加）
  - `zombie-rogue/tests/hit_reaction.test.mjs`（必要に応じた調整・追加）
- **絶対に触らないこと**：`zombie-rogue/tools/build_survivor.py`、`assets/models/survivor.glb`、`js/girl_pose.mjs`、`sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 脱コミカル＆リアル化の実装要件

### 1. 死亡演出（`death_anim.mjs`）の脱コミカル化
- 既存テスト（`death_anim.test.mjs`）が要求する全16スタイルの ID・構造・原因マッチ契約は維持しつつ、**マンガ的な大吹っ飛び・空中大回転を廃止して重力の効いたリアルな崩れ落ち** に刷新する：
  - `homerun_ragdoll` / `cartwheel_ragdoll` / `sniper_flip` / `dramatic_dramatic` / `spin_drop` などのコミカル系は、`weight` を極小（例 `0.05` 以下）または地上崩れ落ち系（`kneel_collapse`, `faceplant`, `back_sprawl`, `stagger_fall`, `headshot_whip`）の `weight` を高く（`1.5〜2.5`）して、通常戦闘ではリアルな崩れ落ちが選ばれるようにする。
  - `MOTION` のパラメータ自体も脱コミカル化：
    - `homerun_ragdoll`：`lift: 1.6, push: 3.2, tiltVelX: 3.2, spinY: 2.0`（空高くクルクル飛ばない、重い吹き飛び倒れに）。
    - `cartwheel_ragdoll` / `sniper_flip` / `side_roll`：`lift` を `0.8〜1.6`、`tiltVelX` / `spinY` を `2.0〜3.5` 以下に抑え、低い軌道でドサッと転がるリアルな物理に。
    - `blast_ragdoll` / `roadkill_ragdoll` も `lift <= 3.2`, `push <= 5.5`, `spinY <= 3.5` の現実的な範囲に収める。
    - `restitution`（跳ね返り係数）を `0.12〜0.20` に下げ、ゴムボールのようにポヨンポヨン跳ねず、地面に「ドサッ」と重く落ちるようにする。
    - `spin_drop` の `spinY` も `2.2` 以下に抑える。
- ※ `death_anim.test.mjs` の中で「heavy knockback leans toward ragdoll styles」等の既存アサーションが壊れないか確認し、必要があればリアル化に合わせて整合させること。

### 2. 死亡時の新スキン連動（`actor_scene.mjs`）
- 現状は `!enemy.alive` のとき `actor_scene.mjs` が `if (!enemy.alive) continue;` でアニメーション更新を完全に止めてしまい、**立ったままの棒人形が `old.inner.rotation` で板のように倒れて見えていた**！
- これを修正：
  - `!enemy.alive` のときも、新スキン（`actor`）に対して **`Knockdown` クリップを `deadProgress`（死亡からの経過時間 `0 → 0.55s` で `0 → 1` に進む、すでにダウン中だった敵は即 `1.0`）で再生** し、体自身が自然に脱力して仰向けに崩れるようにする！
  - その代わり、新スキンが自分で倒れポーズを演じるので、`old.inner.rotation` の極端な板倒れ・空中大回転が二重に乗らないよう、`!enemy.alive` かつ新スキン表示中は `old.inner.rotation.x` / `z` を穏やか（または 0 付近）に抑制し、`old.inner.position.y` が地面下に潜らないように補正する（`death_anim` の水平移動・フェードアウト縮小はそのまま活かす！）。
  - 女山賊（`record.femaleBandit`）も死亡時は `Knockdown` を再生して `groundLyingGirl` で自然に地面へ横たわるようにする。

### 3. 生存時ノックバックの重み＆ヒットフラッシュ抑制（`combat.mjs`, `survivor_visuals.mjs`, `hit_reaction.mjs`）
- **ノックバックのリアルな摩擦減衰（`combat.mjs` / `actor_scene.mjs`）**：
  - 生存敵のノックバック初速上限をさらに自然な値へ調整（通常近接・銃：`maxAliveKnock = 2.0` m/s、爆風：`3.4` m/s）。
  - 生存敵がのけぞり（`hurtT > 0`）やダウン（`painState`）中は、ノックバック速度 `kvx / kvz` を強い地面摩擦（`Math.exp(-12 * dt)`）でスッと減衰させ、ツルツル氷上を滑るように後退せず「一歩踏ん張って止まる」手応えにする。
  - さらに、生存時の被弾直後に原作 `game.js` が設定する `z.vy` の不自然なピョン跳ねを抑制（爆風以外で生存敵が宙に浮かないようにする）。
- **ヒットフラッシュの脱コミカル化（`survivor_visuals.mjs`）**：
  - 現状の `mix(diffuseColor.rgb, vec3(0.93, 0.53, 0.32), zr_flash * 0.58)`（ピカッと明るいオレンジに点滅）はアーケード・コミカル感が強い。
  - これを **`mix(diffuseColor.rgb, vec3(0.42, 0.14, 0.12), zr_flash * 0.24)`**（ごく短い暗赤の陰影フラッシュ）に抑え、シリアスなポストアポカリプス質感に統一する。
- **ダウン判定の自然化（`hit_reaction.mjs`）**：
  - 軽い攻撃や普通の打撃では毎回バタバタ倒れず、強い一撃（フィニッシャー・ヘッドショット・爆風・強ノックバック等）でズシンとダウンするようにバランスを保つ（既存テスト `hit_reaction.test.mjs` をすべてパスさせる）。

---

## テスト＆確認（必須）
1. `node --test zombie-rogue/tests/*.test.mjs` を実行し、全テストがパスすることを確認。
2. 変更点とテスト結果を簡潔に報告してください。
