# Sol 6.2 作業指示書 第8弾：近接コンボ・主人公造形・謎スコア徹底調査・家の高ディテール化

## 0. 必ず最初に読むリファレンス＆ルール
- 景観・建築の美術基準＆スキル：
  - `.agents/skills/lowpoly-scenery/SKILL.md`（緑の侵食・色彩・`part`/`beam` 統一形式）
  - `zombie-rogue/docs/ART_DIRECTION.md` / `zombie-rogue/docs/art_reference.jpg`
- **編集範囲（厳守）**：
  - 今回のタスクは **純JSモジュール＋ユニットテスト＋調査報告書** に限定する。
  - **触らないファイル**：`zombie-tps/`（読み取り専用で調査のみ可）・`index.js`・`props3d.mjs`・`char_visuals.mjs`・`combat.mjs`・`sw-assets.js`（ゲーム本体への配線はレビュー後に統合セッションが担当）。
  - Three.js をインポートしない。`git add -A` / `git add .` 禁止。

---

## タスク1：近接スイングのバリエーション＆コンボシステム（`js/melee_combos.mjs`）
現状の近接攻撃が単調な1パターン振りのみのため、武器種ごとに **3〜4段の気持ちいいコンボ** を純JSで設計する。

### 仕様要件
- **対象武器種**：`stick`（木の棒・3段）、`bat`（くぎバット・3段）、`hammer`（鉄ハンマー・3段）、`katana`（日本刀・4段）。
- **各段（ステップ）が持つデータ**：
  - `name`（例：`横薙ぎ` / `逆袈裟` / `叩きつけ` / `踏み込み突き` / `居合回転斬り`）
  - `dmgMul`（初段 1.0 → 中段 1.15 → フィニッシュ 1.45〜1.65）
  - `knockMul`（フィニッシュは吹き飛ばし強め）
  - `rangeMul` / `arcDeg`（突きは細く長く、薙ぎは広く）
  - `duration`（振り時間秒）、`comboWindow`（次段へ繋げる猶予秒、例 `0.85s`）
  - `pose(t)`（`t ∈ [0..1]` からプレイヤーの `armR` / `armL` / `torso` / `weapon` の `{ rx, ry, rz }` 回転角＆前進ステップ量 `lunge` を返す純関数！全ステップで明確に軌道が違うこと）
- **公開API**：
  - `MELEE_COMBOS`
  - `createMeleeComboState()` → `{ step: 0, weaponId: 'stick', windowT: 0, swingT: 0, swingDur: 0, activeMove: null }`
  - `triggerMeleeSwing(state, weaponId)` → `{ step, totalSteps, move, isFinisher }`（猶予時間内なら次段へ進み、最終段の次は0へ戻る。武器変更や猶予切れで0へリセット）
  - `stepMeleeCombo(state, dt)` → `{ swinging, progress, pose: { armR, armL, torso, weapon, lunge } }`
- **テスト**：`zombie-rogue/tests/melee_combos.test.mjs`（全4武器種のコンボ遷移・猶予切れリセット・フィニッシュ倍率・`t=0..1` の有限値＆段ごとの軌道差を検証）。

---

## タスク2：主人公の5.7頭身人型＆防具4部位デザイン（`js/human_rig_parts.mjs` 拡張 or `js/player_rig_parts.mjs`）
主人公がまだ `zombie-tps` 由来の角ばったマイクラ風2.5頭身素体のままなので、敵と同じ **5.7頭身ローポリ人型** かつ **装備中の防具4部位（`armor.mjs`：頭・胴・マント・脚）がリアルタイムに見た目へ反映される** 設計図ビルダーを作る。

### 仕様要件
- 新規 `zombie-rogue/js/player_rig_parts.mjs` を作成（既存の `human_rig_parts.mjs` を再利用・拡張してOK）。
- `buildPlayerPartBlueprint(armorEquipped, opts = {})`：
  - `armorEquipped`：`{ head, body, cloak, legs }`（`armor.mjs` の全15種ID＋`null` の未装備状態すべてに対応）。
  - 未装備時でも「生き延びる放浪サバイバー」らしいカッコいい素体（顔・表情・髪型・首・ジャケット・バックパック・ベルト・グローブ・ブーツ）を返す。
  - `head`（フード・ガスマスク兜・騎士兜等）、`body`（レザー・鉄板・鎖帷子・ケブラー・強化外骨格）、`cloak`（ボロマント・影マント・軍閥マント）、`legs`（布巻き・鉄すね当て・タクティカルブーツ）を着けるごとに明確なシルエット変化が出ること。
  - 出力形式は `human_rig_parts.mjs` と完全互換（`{ head, body, arms: { left, right }, legs: { left, right }, stats }`、正面 `-z`、足元原点 `1.72m`）。
  - モバイル予算：頭 `<= 28` / 胴 `<= 26` / 手足 `<= 16` パーツ（統合時に `mergeGeometries` で6ドローコールにベイクするため、1部位あたりの見栄えを存分に高めてよい）。
- **テスト**：`zombie-rogue/tests/player_rig_parts.test.mjs`（未装備＋全15種防具の組み合わせ検証・予算・有限値・シルエット差分検証）。

---

## タスク3：家の高ディテール建築ジェネレータ（`js/house_parts.mjs`）
現状の「誰かの家」が単純な箱＋三角錐で安っぽいため、**iPhone 17 の描画余力を活かして**（統合時は `mergeGeometries` で **1軒＝1〜2ドローコール** にベイクする前提で）、見応えのある4種の家を作る。

### 仕様要件
- `.agents/skills/lowpoly-scenery/SKILL.md` と `ART_DIRECTION.md` のカラーパレット＆4層侵食ルール（構造→風化→植生→生活の光）に準拠すること。
- 新規 `zombie-rogue/js/house_parts.mjs` を作成。
- 公開API：`HOUSE_PART_BUDGET = { maxPartsPerHouse: 95 }`、`buildHousePartBlueprint(kind, seed = 1)`
  - `kind`: `'ordinary' | 'friendly' | 'trader' | 'bandit'`
  - 戻り値：`{ kind, parts: [{ shape: 'box'|'tank'|'peak'|'leaf', w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag }], stats }`
  - 正面 `+z` 方向、足元 `y = 0`、フットプリントは概ね `幅 4.2m × 奥行 3.8m` 以内（玄関前の住人位置 `(1.05, 0, 2.35)` と干渉しないこと！）。
- **4種それぞれの必須ディテール**：
  - **`ordinary`（民家）**：切妻屋根＋軒の垂木＆破風・玄関ポーチと木製階段・窓枠＆十字サッシ＆鎧戸・煙突・壁のツタと屋根の苔・玄関先の郵便受けや木箱。
  - **`friendly`（親切な家）**：温かなクリーム壁＋青緑の切妻屋根・窓辺のフラワーボックス（色とりどりの花）・玄関ランタン（`emissive`）・ベンチ＆薪棚・屋根を這う緑のツタ。
  - **`trader`（行商人の家）**：ストライプ模様の庇（オーニング）・木製カウンターに並ぶ商品（瓶・木箱・鉄塊・ランタン）・看板・軒下の荷車や樽・旅の旗。
  - **`bandit`（山賊の住処）**：トタン継ぎ接ぎ屋根・板を斜めに打ち付けた窓（内側から赤い光）・錆びた鉄板バリケード＆スパイク柵・赤いドクロ風クラン旗・ドラム缶。
- **テスト**：`zombie-rogue/tests/house_parts.test.mjs`（4種すべて予算内・有限値・`w,h,d > 0`・決定論性・玄関住人座標 `(1.05, 0, 2.35)` 非干渉・4種それぞれの固有 `tag` 存在検証）。

---

## タスク4：「何もしていないのに謎の得点が勝手に入る」原因の徹底調査
ユーザーから「まだ謎の得点が勝手に入る」と報告あり。推測ではなく **コード全体の全数調査** を行い、すべての加算経路を洗い出すこと。

### 調査対象（読み取り専用で全精査）
- `zombie-tps/js/game.js`（`this.score +=`, `this.kills`, `this.bank`, `hitZombie`, `updateZombies`, `updateBullets`, `updateAllies` 等、スコアや撃破が増える全行！）
- `zombie-rogue/js/combat.mjs` / `index.js` / `field.mjs` / `factions.mjs` / `structures.mjs` / `traps.mjs`
- **特に怪しい箇所を重点チェック**：
  1. `zombie-tps/js/game.js` 側で、`hitZombie` を経由せずに `score` が増える箇所（出血 `bleed` 死・炎上死・落下死・味方/警察/酔っ払いおじさんの自動出現・車爆発・時間経過ボーナス等）がないか？
  2. `factions.mjs` のクラン抗争ダメージが `origHit` を通った際に、`score` 以外に増えている数値（`bank`, `hud` 通知、XPなど）がないか？
  3. もし `zombie-rogue` 側のパッチ（`combat.mjs` / `index.js`）で完全に塞ぐとしたら、どのフック・どの行をどう直すべきかの具体的な修正案を提示すること。

---

## タスク5：広大なオープンワールドスケール（面積約5倍・敵＆ランドマーク密度1/5）の設計
現状のマップ（`half ≈ 44m`＝`88m × 88m`）に家・倉庫・エンカウンター・敵が密集しすぎて窮屈なため、**面積約5倍（例：`half ≈ 100〜110m`＝約 `200m × 200m`）かつ敵＆ランドマークの密度を今の約 1/5** にする広大スケール設計を行う。

### 調査＆実装要件
1. **境界＆地面の調査（読み取り専用）**：`zombie-tps/js/game.js`・`world.js`・`map.js` で `map.half`、地面メッシュサイズ、移動クランプ、フォグ距離、カリング距離（`levelVisible` 等）がどこで参照されているか調査し、レポートに明記する。
2. **純JSスケール＆配置モジュール（`zombie-rogue/js/world_scale.mjs`）の作成**：
   - `WORLD_SCALE` 定数：
     - 推奨ワールド半径（`half: 105` ≒ 面積約 5.7倍）
     - 敵スポーン距離レンジ（`minDist: 28`, `maxDist: 82`, `despawnDist: 115`）と密度調整（初期スポーン＆目標同時数・リスポーン間隔を約 1/3〜1/5 のゆったり感に）
     - ランドマーク（資材置場・誰かの家・エンカウンター）の最小離間距離（家同士 `>= 42m`、スタート地点から `>= 32m`、倉庫同士 `>= 55m`）
   - `planWideSites(start, half, rng)` / `planWideHouses(start, half, rng)`：広いマップ全体にポツポツと「旅して見つける」距離感で配置する決定論的関数。
   - テスト：`zombie-rogue/tests/world_scale.test.mjs`（最小離間距離・マップ範囲内・密度1/5の検証）。

---

## 完了時の提出物
1. `zombie-rogue/js/melee_combos.mjs` ＋ `tests/melee_combos.test.mjs`
2. `zombie-rogue/js/player_rig_parts.mjs` ＋ `tests/player_rig_parts.test.mjs`
3. `zombie-rogue/js/house_parts.mjs` ＋ `tests/house_parts.test.mjs`
4. `zombie-rogue/js/world_scale.mjs` ＋ `tests/world_scale.test.mjs`
5. `zombie-rogue/docs/SOL_TASKS_8_REPORT.md`（タスク1〜3・5のAPI・実測統計 ＋ **タスク4の謎スコア全数調査レポート** ＋ **タスク5の `zombie-tps` マップ拡張ポイント調査**）
6. `node --test zombie-rogue/tests/*.test.mjs` 全件パス確認。
