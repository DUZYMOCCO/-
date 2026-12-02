# 第19弾 DeepSeek 4.1 Flash 担当指示書：ゾーン読み込み連動スポーン（亜空間タイマースポーン廃止）

ユーザーから「ランダムスポーンだけど、いきなり亜空間から現れるのではなくて、ゾーンを読み込んだ時に敵も一緒にスポーン判定してほしい」という要望がありました。
従来の「6.3秒ごとにタイマーで周囲の亜空間からポンッと湧く」方式をやめ、**マップをゾーン（チャンク）に分割し、ゾーンが読み込み圏内に入った瞬間に1回だけそのゾーンの敵を抽選・配置する仕組み** へ刷新してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/zone_spawn.mjs`（新規：純データ＆決定論テスト可能なゾーン管理モジュール）
  - `zombie-rogue/js/combat.mjs`
  - `zombie-rogue/tests/zone_spawn.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認したら即座に完了報告してください。

---

## 仕様

### 1. `zombie-rogue/js/zone_spawn.mjs`（純データ・Three.js 非依存）
- **ゾーン分割**：
  - `ZONE_SIZE = 44`（44m × 44m のグリッド。`frontier` 216m四方なら `-2..+2` の 5×5 = 25 ゾーン）。
  - `zoneKey(zx, zz)` → `${zx},${zz}`、`coordToZone(x, z)` → `{ zx: Math.floor((x + ZONE_SIZE / 2) / ZONE_SIZE), zz: Math.floor((z + ZONE_SIZE / 2) / ZONE_SIZE) }`。
  - `zoneCenter(zx, zz)` → `{ x: zx * ZONE_SIZE, z: zz * ZONE_SIZE }`。
- **ゾーン特性（`zoneProfile(zx, zz)`）**：
  - スタート地点直近（`zx === 0 && zz === 0`）：安全ゾーン（スポーン数 0、`maxCount: 0`）。
  - 西の工業＆山賊エリア（`x < -25`）：人間敵（山賊・盗賊・強盗）が多め（`humanChance: 0.65`, `minCount: 1, maxCount: 2`）。
  - 東の住宅集落＆南東の池（`x > 20 && z > -20`）：控えめ（`humanChance: 0.45`, `minCount: 0, maxCount: 1`）。
  - 北西〜中央のハイウェイ＆廃墟・その他：ゾンビやや多め（`humanChance: 0.35`, `minCount: 0, maxCount: 2`）。
- **`createZoneSpawnState()`**：
  - `{ loaded: new Map(), elapsed: 0 }`（`loaded` は `key -> { loadedAt, cleared }`）。
- **`pollZoneSpawns(state, playerPos, mapHalf, dt, options = {})`**：
  - `state.elapsed += Math.max(0, dt || 0)`。
  - **読み込み圏内（`loadRadius = 92`m）** にある全ゾーン（マップ境界 `[-mapHalf + 8, mapHalf - 8]` 内に中心があるもの）をチェック。
  - 未ロードのゾーン（`!state.loaded.has(key)`）を見つけたら、即座に `state.loaded.set(key, { loadedAt: state.elapsed })` とマークし、そのゾーンの特性に従って **0〜2 体のスポーン予定リスト**（`{ x, z, faction: 'human' | 'zombie', zoneKey }`）を生成して返す！
    - 各スポーン地点はそのゾーン内のランダム座標（ただし `playerPos` から最低 `minPlayerDist = 26m` 離す。初回開始時でも視界の遠く・物陰にいるようにする）。
  - **自然な再流入（冷却リセット）**：
    - すでにロード済みで、かつプレイヤーから **`unloadRadius = 110m` 以上離れていて**、`state.elapsed - rec.loadedAt >= respawnCooldownSec`（既定 `240` 秒＝4分）経過したゾーンだけ `state.loaded.delete(key)` して、次に遠くから近づいたときに再抽選されるようにする。
    - プレイヤーの目の前や 110m 以内にある探索済みゾーンは **絶対に再スポーンしない**！

### 2. `zombie-rogue/js/combat.mjs` への統合
- `connectCombat` 内で `zoneState = createZoneSpawnState()` を保持し、`reset()` で再初期化する。
- `game.updateWaves(dt)` を刷新：
  - **通常探索時（`!f.defending`）**：
    - 従来のタイマーによる亜空間スポーン（`state.spawnT` によるループ湧き）を **完全廃止**！
    - 代わりに `pollZoneSpawns(zoneState, this.pos, half, dt, { rng })` を呼び、**新しく読み込み圏内に入ったゾーンから返された敵だけ** を、`alive < cap` かつ `alive < maxActive`（例：`wide ? 8 : 6`）の範囲内で、`pickZonePoint`（`nav.free` 等の安全チェック付き、ゾーン内座標を優先）でスポーンさせる！
    - デスポーン距離は `despawn = wide ? Math.max(spCfg.despawnDist, 120) : DESPAWN_DIST` にして、読み込み圏内の敵が勝手に消えないようにする。
  - **拠点防衛イベント時（`f.defending`）**：
    - 救援信号でプレイヤー自身が襲撃を呼んだときだけは、従来通り遠く（30〜70m）の外縁から襲撃隊が押し寄せてくる挙動を維持する。
- 既存の `world_scale.test.mjs` 等が壊れないこと（`WORLD_SCALE` の定数自体は変更不要）。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/zone_spawn.test.mjs` を新規作成し、以下を検証：
   - スタート地点（`0,0`）では直近ゾーン（`0,0`）からスポーンせず、周囲のゾーンからだけ初回スポーン判定が行われること。
   - 同じ場所に留まり続けて 60 秒経過しても、**亜空間からの追加スポーンが 0 件** であること。
   - プレイヤーが新しいエリアへ移動して未ロードのゾーンが読み込み圏内に入ったとき、その新ゾーンの敵がスポーン判定されること。
   - すべてのスポーン座標がプレイヤーから 26m 以上離れていること。
   - 110m 以上離れて 240 秒以上経過したゾーンのみ再抽選対象になること。
2. `node --test zombie-rogue/tests/*.test.mjs` を実行し、全件パスを確認して簡潔に報告してください。
