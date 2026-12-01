# 第4弾 実装報告（DeepSeek 担当分・未統合）

作業指示書: `docs/DEEPSEEK_TASKS_4.md`
状態: **モジュールとテストのみ完成。3Dモデルへの反映は未統合**（統合は別セッション担当）
既存ファイル: 無変更

## 検証結果
`node --test zombie-rogue/tests/*.test.mjs` → **123/123 パス**（既存112＋新規11）

- `tests/death_anim.test.mjs` 11件
- 全16スタイルを `createDeathAnim` → `stepDeathAnim` で最後まで回し、**NaN/Infinity なし・最大257フレーム（約4.3秒）で `done: true`・`alpha 0`** を確認
- ラグドール3種の打ち上がり→バウンド→停止、感電痙攣の高周波→横倒し、`dt = 0 / NaN / -5 / 1e9`、ゼロ方向ベクトルも検証

## スタイル一覧（16種）

| id | 名前 | 系統 | ラグドール |
| --- | --- | --- | --- |
| `kneel_collapse` | 膝から崩れ落ち | collapse | – |
| `faceplant` | 前のめりバタン | collapse | – |
| `back_sprawl` | 仰向け大の字 | collapse | – |
| `headshot_whip` | ヘッドショットのけぞり（ヘッド専用） | headshot | – |
| `spin_drop` | 一回転ドサッ | spin | – |
| `side_roll` | 横転ゴロゴロ | ragdoll | ○ |
| `stagger_fall` | よろめき崩れ | collapse | – |
| `homerun_ragdoll` | ホームラン吹っ飛び | ragdoll | ○ |
| `blast_ragdoll` | 爆風舞い上がり | ragdoll | ○ |
| `roadkill_ragdoll` | 轢き飛ばしスキップ | ragdoll | ○ |
| `shock_convulse` | 感電痙攣 | status | – |
| `burn_writhe` | 炎上もがき | status | – |
| `cartwheel_ragdoll` | 側転ラグドール | ragdoll | ○ |
| `dramatic_dramatic` | 大げさ仰け反り（低確率） | dramatic | – |
| `sniper_flip` | 狙撃バク転 | ragdoll | ○ |
| `stumble_twist` | よろけて一回転 | spin | – |

## 公開API

- `DEATH_STYLES` / `DEATH_STYLE_IDS` / `FALLBACK_STYLE` — 各 `{ id, name, category, causes, headshotOnly?, ragdoll, duration, weight }`
- `GRAVITY = 22` / `SETTLE_TIME = 1.4` / `MAX_STEP = 0.1`
- `pickDeathStyle({ cause, head, knock, faction }, rng = Math.random)` → スタイルID
  - `head: true` は `headshot_whip` 固定。該当なし（未知の死因）は `faceplant` にフォールバック
  - `knock >= 7` でラグドール系の重み×2.2、`knock <= 2` で崩れ系×1.6
- `createDeathAnim({ x, y, z, yaw, dirX, dirZ, knock, cause, head, faction, styleId, groundY }, rng)` → アニメ状態
  - `dirX/dirZ` は「吹き飛ばす方向」。ゼロベクトルならキャラの前方向 `(-sin yaw, -cos yaw)` を採用
  - `knock`（既定4）で初速・打ち上げ・回転量をスケール
- `stepDeathAnim(anim, dt)` → `{ pos, yaw, innerRot, innerOffsetY, limbs: { head, body, armL, armR, legL, legR }, bounces, done, alpha }`
  - 毎フレーム呼ぶだけ。`alpha` は静止してから `SETTLE_TIME` かけて 1 → 0、`done` と同時に 0
  - `dt` は 0.1 秒でクランプ（極端な値でも破綻しない）、`dt <= 0` は状態を進めず現在姿勢を返す

## 物理の要点
- 重力 22 m/s²、空気抵抗（`drag`）、着地時の反発（スタイル別 `restitution` 0.30〜0.45）と地面摩擦、バウンドごとに回転（`spinY` / `tiltVel`）と四肢慣性（`limbKick`）を減衰
- ラグドールは接地後に横たわり姿勢（`innerRot.x = ±π/2`, `z = 0`）へ寄せて自然に停止
- 崩れ系は `easeOutCubic` で `innerRot` / `innerOffsetY`（沈み込み）を駆動、`stagger_fall` / `burn_writhe` は前半に揺らぎ、`shock_convulse` は 0.45 秒間 14Hz の痙攣を入れてから横倒し
- 静止判定は速度（並進＋回転）と姿勢完了の両方。上限時間 `duration + 3` 秒で必ず終了

## 統合時の注意
1. `createDeathAnim` を撃破時に1回、`stepDeathAnim` を毎フレーム呼ぶ。`anim.done` になったらエンティティを消す（`alpha` でフェード）。
2. 座標系は zombie-rogue 共通（前方向 `(-sin, -cos)`）。`dirX/dirZ` には攻撃方向（弾の進行方向・乗り物の進行方向）をそのまま渡す。
3. 返す `limbs` はラジアンのローカル回転。既存の3Dモデルのボーン名（`head` / `body` / `armL` / `armR` / `legL` / `legR`）にそのまま対応。
4. `cause` は `'melee' | 'stealth' | 'arrow' | 'gun' | 'shotgun' | 'blast' | 'vehicle' | 'shock' | 'fire'`。既存の `combos.mjs` の `cause` と同じ語彙。
5. `docs/CURRENT_WORK.md` / `docs/WORK_REPORT.md` は既存ファイルのため未編集。

## 現在地への反映案（統合セッション向け）
- 仕様に「撃破モーション16種＋疑似ラグドール（重力・バウンド・四肢慣性・フェードアウト）」を追加
- ファイル構成に `death_anim.mjs` を追加
- テスト件数を 123 件へ更新
