# 作業指示書 第4弾：zombie-rogue 敵の多彩な倒れ方・吹っ飛び＆疑似ラグドール物理モジュール

## コンセプト
ゾンビ亜種や人間の敵（山賊・盗賊・強盗）を倒したとき、**死因・武器・ヘッドショット・攻撃方向に応じて、多彩な倒れ方・吹っ飛び方・多関節疑似ラグドール** で死ぬ爽快感を演出する。

## 厳守ルール
1. **編集・作成してよいのは `zombie-rogue/` 内の新規ファイルのみ**。
   - 既存ファイル（`index.js`, `combat.mjs`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md` 等）や `zombie-tps/`、ルート共有ファイルは **一切編集しないこと**（3Dモデルへの反映は別セッションで行う）。
2. Three.js に依存しない **純粋な ES Module（`.mjs`）** で実装し、Node.js 標準テスト（`node:test` + `node:assert/strict`）を書くこと。
3. 完了前に `node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスさせること。
4. `git commit` や `git push` は不要（ファイル作成・テスト通過・実装報告 `docs/DEEPSEEK_TASKS_4_REPORT.md` の作成までで完了）。

---

## タスク：多彩な撃破モーション＆疑似ラグドール物理
- 作成ファイル：
  - `zombie-rogue/js/death_anim.mjs`
  - `zombie-rogue/tests/death_anim.test.mjs`
  - `zombie-rogue/docs/DEEPSEEK_TASKS_4_REPORT.md`

### 1. バリエーション定義（`DEATH_STYLES` を export — 最低14種類以上！）
死因（`cause`: `'melee' | 'stealth' | 'arrow' | 'gun' | 'shotgun' | 'blast' | 'vehicle' | 'shock' | 'fire'`）や `head`（ヘッドショット）に応じて選ばれる多彩なスタイルを用意すること。

例（最低14種、さらに増やしてもOK）：
1. `kneel_collapse`（膝から崩れ落ち・ステルスキルや通常撃破）
2. `faceplant`（前のめりにバタン・背後打撃やステルスキル）
3. `back_sprawl`（仰向けに大の字・正面からの銃撃／弓）
4. `headshot_whip`（頭が強くのけぞって後ろへ倒れる・ヘッドショット専用）
5. `spin_drop`（くるっと1回転してドサッと倒れる・斬撃／銃撃）
6. `side_roll`（横に吹っ飛んでゴロゴロ転がる・横殴り／ショットガン）
7. `stagger_fall`（2歩よろめいてから崩れ落ち・弓矢／ハンドガン）
8. `homerun_ragdoll`（ホームラン大回転吹っ飛び＋地面多段バウンド・ハンマー／バット／バイク）
9. `blast_ragdoll`（爆風で高空へ舞い上がり手足バタバタ＋着地バウンド・地雷／ボマー／戦車砲）
10. `roadkill_ragdoll`（前方へ弾き飛ばされて低空スキップ＆スライディング・戦車／バイク轢き）
11. `shock_convulse`（感電ブルブル痙攣硬直してからバタンと横倒し・電撃コイル）
12. `burn_writhe`（炎上もがきながら膝折れ横倒し・火矢／炎）
13. `cartwheel_ragdoll`（側転のように縦横クルクル回転しながら飛ぶ・ショットガン／爆風）
14. `dramatic_dramatic`（大げさに両手を広げてスロー気味に仰け反り倒れ・レア演出）

### 2. 疑似ラグドール物理＋パーツ姿勢出力
統合側の3Dモデルは以下のボーン構造を持つ：
- ルート位置：`pos: { x, y, z }`、`yaw`
- 体全体の傾き：`innerRot: { x, y, z }`、`innerOffsetY`
- 各部位のローカル回転（ラジアン）：
  - `head: { x, y, z }`
  - `body: { x, y, z }`
  - `armL: { x, y, z }`、`armR: { x, y, z }`
  - `legL: { x, y, z }`、`legR: { x, y, z }`

`stepDeathAnim(anim, dt)` を毎フレーム呼ぶと：
- 重力（`gravity = 22`）、空気抵抗、地面（`y = groundY`）との多段バウンド（反発係数 `restitution` と地面摩擦）、バウンド時の角速度減衰・四肢の慣性揺れ（ラグドール的なブラブラ感＋着地後の脱力）を計算して更新する。
- 地面に完全に静止してから一定時間（例：`settleTime = 1.4` 秒）経過したら `anim.done = true` にする（全体の上限時間も設定し無限ループしないこと）。

### 3. 必須エクスポート
- `DEATH_STYLES`：全スタイルの定義辞書（各 `{ id, name, category, causes, headshotOnly?, ragdoll: boolean, duration }`）
- `DEATH_STYLE_IDS`：全スタイルIDの配列（14個以上）
- `pickDeathStyle({ cause, head, knock, faction }, rng = Math.random)`：条件に合うスタイルIDを重み／ランダムで1つ返す（該当なしでも必ず有効なスタイルにフォールバック）
- `createDeathAnim({ x, y, z, yaw, dirX, dirZ, knock, cause, head, faction, styleId, groundY }, rng = Math.random)`：
  - 初期速度・角速度・ラグドールパラメータを持つ状態オブジェクト `anim` を返す
  - `styleId` 省略時は `pickDeathStyle` で自動選択
- `stepDeathAnim(anim, dt)`：
  - `anim` を `dt` 秒進めて、3Dモデルにそのまま流し込める姿勢オブジェクト `{ pos, yaw, innerRot, innerOffsetY, limbs: { head, body, armL, armR, legL, legR }, bounces, done, alpha }` を返す（`alpha` は消滅直前のフェードアウト用 `1 -> 0`）
  - すべての数値は `Number.isFinite` であること（`NaN` や `Infinity` を絶対に出さない）

### 4. テスト要件（`zombie-rogue/tests/death_anim.test.mjs`）
- 14種類以上のスタイルが定義され、全スタイルが `createDeathAnim` → `stepDeathAnim` で `NaN` なし＆有限時間内に `done: true` になることを網羅テスト
- 死因別選択（`stealth` / `shock` / `blast` / `vehicle` / `head: true`）が適切なスタイルを選ぶこと
- ラグドール系（`blast_ragdoll`, `homerun_ragdoll`, `roadkill_ragdoll`）が打ち上がり → 地面バウンド（`bounces >= 1`）→ 減衰停止すること
- `shock_convulse` が前半で高周波振動（痙攣）してから倒れること
- `dt = 0` や極端な `dt`、ゼロベクトル `(dirX=0, dirZ=0)` でも壊れないこと
