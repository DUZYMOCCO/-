# 境界街（zombie-rogue）夜間 DeepSeek 4.1 自動ループランナー
# Sol 6.2 実行領域（sky_water / day_night / scenery / render_profile / index.js / frontier_map）には一切触れない。
param(
  [int]$StartPhase = 1,
  [int]$EndPhase = 10,
  [int]$MaxRetries = 2
)

$ErrorActionPreference = 'Continue'
$root = 'D:\スマホゲーム工房'
$promptDir = Join-Path $root 'zombie-rogue\docs\overnight_prompts'
$logDir = Join-Path $root 'zombie-rogue\docs\overnight_logs'
$reportPath = Join-Path $root 'zombie-rogue\docs\OVERNIGHT_REPORT.md'
New-Item -ItemType Directory -Force -Path $promptDir, $logDir | Out-Null

if (-not (Test-Path $reportPath)) {
  "# 夜間 DeepSeek 4.1 バッチ実行レポート`n`n開始時刻: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`n" | Set-Content -Encoding UTF8 $reportPath
}

$commonRules = @"
## 絶対厳守（Sol 6.2 との衝突防止）
- 編集してよいのは指定された新規モジュール・新規テスト・`zombie-rogue/docs/OVERNIGHT_REPORT.md` のみ。
- 以下のファイルは絶対に編集しないこと:
  `js/sky_water.mjs`, `js/day_night.mjs`, `js/scenery.mjs`, `js/render_profile.mjs`, `js/index.js`, `js/frontier_map.mjs`, `sw-assets.js`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md`, 既存のテストファイルすべて。
- 建築タスクは必ず `d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md` と `zombie-rogue/js/ruin_facade.mjs`（`makeWeatheredSignAtlas`, `createFacadeBatch`）の規格に厳密準拠すること。
- 完了前に必ず `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認し、結果の要約を `zombie-rogue/docs/OVERNIGHT_REPORT.md` 末尾に追記すること。
- ブラウザ起動・スクショ撮影・git commit は行わないこと。
"@

$phases = @(
  @{ id='P01'; name='gas_station'; prompt=@"
# Phase P01: 廃ガソリンスタンド「境界石油」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/gas_station.mjs` および `zombie-rogue/tests/overnight_gas_station.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildGasStationSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（燃料2・部品2、屋内限定回収）、`porchLight: null` を返す。
  - `attachGasStation(THREE, { scene, origin = { x: 0, z: 0 } })`: `ruin_facade.mjs` の `makeWeatheredSignAtlas` と `createFacadeBatch` を使い、追加ドローコール 6 以下で「境界石油」傾きキャノピー・錆びた給油機2基・価格看板・割れた事務所窓・消灯蛍光灯・床の油染み＆ガラス片を描画し、`{ group, dispose }` を返す。
- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放、歩行＆物資座標整合を検証。
"@ },
  @{ id='P02'; name='clinic'; prompt=@"
# Phase P02: 廃診療所「境界内科」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/clinic.mjs` および `zombie-rogue/tests/overnight_clinic.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildClinicSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（薬品3・布2、屋内限定回収）、`porchLight: null` を返す。
  - `attachClinic(THREE, { scene, origin = { x: 0, z: 0 } })`: 退色した赤十字＆診療時間看板、割れガラス受付、傾いた薬品棚、待合長椅子、散乱カルテ・空瓶をドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P03'; name='koban'; prompt=@"
# Phase P03: 廃交番「境界北交番」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/koban.mjs` および `zombie-rogue/tests/overnight_koban.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildKobanSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（24箱以内）、屋内物資（部品2・鉄くず3）、`porchLight: null` を返す。
  - `attachKoban(THREE, { scene, origin = { x: 0, z: 0 } })`: 消灯した赤い丸灯（非発光）、錆びた「KOBAN / 境界北交番」看板、退色した掲示板、割れ窓、傾いた机とロッカーをドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=24、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P04'; name='station_stop'; prompt=@"
# Phase P04: 廃無人駅ホーム「旧・境界駅」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/station_stop.mjs` および `zombie-rogue/tests/overnight_station_stop.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildStationStopSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（鉄くず3・布2）、`porchLight: null` を返す。
  - `attachStationStop(THREE, { scene, origin = { x: 0, z: 0 } })`: 朽ちた駅名標「旧・境界駅」、錆びた屋根柱、傾いた木製ベンチ、壊れた改札柵、時刻表パネル、割れ待合ガラスをドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P05'; name='school_gate'; prompt=@"
# Phase P05: 廃校の校門＆守衛室「境界第一小」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/school_gate.mjs` および `zombie-rogue/tests/overnight_school_gate.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildSchoolGateSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（非常食2・布2）、`porchLight: null` を返す。
  - `attachSchoolGate(THREE, { scene, origin = { x: 0, z: 0 } })`: コンクリート門柱、半開き錆鉄門扉、守衛室の割れ窓、退色校章プレート＆掲示板、傾いた机をドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P06'; name='survivor_camp'; prompt=@"
# Phase P06: 生存者の焚き火小屋（生きた建造物・porchLight あり）
- 新規作成: `zombie-rogue/js/landmarks/survivor_camp.mjs` および `zombie-rogue/tests/overnight_survivor_camp.test.mjs`
- 仕様: 生きた建造物（`porchLight: { x, y, z }` を定義して `findCampLight` へ接続できる設計。追加 `PointLight` は 0）。
  - `buildSurvivorCampSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、`porchLight`（ドラム缶焚き火の位置）、休息・物資座標を返す。
  - `attachSurvivorCamp(THREE, { scene, origin = { x: 0, z: 0 } })`: 割れ窓のある廃室内、ドラム缶焚き火（木炭・薪・控えめな暖色火種）、工具と釘バットが載る作業台、毛布と寝袋をドローコール 7 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=7、追加 Light 0、`porchLight` 存在、`dispose()` 解放を検証。
"@ },
  @{ id='P07'; name='wildlife'; prompt=@"
# Phase P07: 野生動物エコシステム純ロジック（鹿＆鳥の群れ）
- 新規作成: `zombie-rogue/js/wildlife.mjs` および `zombie-rogue/tests/overnight_wildlife.test.mjs`
- 仕様: Three.js 非依存の純 JS。
  - 鹿（`deer`）：水辺での水飲み (`drink`) → 警戒 (`alert`) → 逃走 (`flee`) → 森林への帰還 (`roam`) の状態機械。プレイヤー距離・隠密倍率・懐中電灯 ON/OFF・発砲音に反応。
  - 鳥の群れ（`flock`）：上空旋回 (`circle`)、急接近・発砲音での一斉飛び立ち (`scatter`)、高度＆旋回角更新。
  - `createWildlifeState(seed, anchors)`, `stepWildlife(state, dt, context)` をエクスポート。
- テスト: 決定論的シード再現、隠密接近で逃げにくい vs 懐中電灯＆発砲で即逃走、境界クランプ、全状態遷移を網羅検証。
"@ },
  @{ id='P08'; name='lore_notes'; prompt=@"
# Phase P08: 廃墟メモ・無線傍受ログ・世界観アーカイブ（全36通）
- 新規作成: `zombie-rogue/js/lore_notes.mjs` および `zombie-rogue/tests/overnight_lore_notes.test.mjs`
- 仕様: Three.js 非依存。境界街の廃墟4棟・南北ランドマーク・P01〜P06・川・ハイウェイに紐づく日本語テキスト **全36通**（`id`, `location`, `kind: 'memo'|'radio'|'diary'`, `title`, `body`）を定義。
  - `createLoreState()`, `collectLoreForLocation(state, location, rng)`, `markLoreRead(state, id)`, `loreProgress(state)`, `serializeLore(state)`, `restoreLore(raw)` を実装。
  - 未取得優先抽選、全取得後の重複防止、安全な復元を保証。
- テスト: 36通以上のユニークID、空文字なし、ロケーション別抽選、既読＆永続化ラウンドトリップを検証。
"@ },
  @{ id='P09'; name='cooking_recipes'; prompt=@"
# Phase P09: 焚き火サバイバル料理12種＆状態バフシステム
- 新規作成: `zombie-rogue/js/cooking_recipes.mjs` および `zombie-rogue/tests/overnight_cooking_recipes.test.mjs`
- 仕様: Three.js 非依存。焚き火・拠点で調理できる **12種のサバイバル料理**（携帯食・野草スープ・燻製・ハーブ茶・スタミナ煮込み・薬膳粥など）を定義。
  - 消費素材は既存在庫キー（`food`, `meds`, `cloth`, `fuel`, `scrap` 等）に準拠。
  - 効果：満腹回復・HP回復・感染軽減・移動速度バフ・隠密バフ・夜間耐性（上限クランプ付き）。
  - `COOKING_RECIPES`, `canCook(stock, id, hasFire)`, `cookMeal(stock, id, hasFire)`, `applyMealBuffs(buffState, recipe)`, `stepMealBuffs(buffState, dt)` を実装。
- テスト: 12種すべてのコスト・火の有無・素材不足時の無変更・バフ加算と時間減衰・上限クランプを検証。
"@ },
  @{ id='P10'; name='balance_sim'; prompt=@"
# Phase P10: 9,000ラン自動バランスシミュレーター＆夜間統計レポート
- 新規作成: `zombie-rogue/tools/balance_sim.mjs` および `zombie-rogue/tests/overnight_balance_sim.test.mjs`
- 仕様: 既存の `js/growth.mjs`, `js/armor.mjs`, `js/arsenal.mjs`, `js/throwing_knife.mjs`, `js/stealth.mjs`, `js/cooking_recipes.mjs` を読み込み、3プレイスタイル（隠密暗殺型・軽装機動型・重装正面型）× 昼夜 × 各3,000回（計9,000ラン）の高速決定論シミュレーションを実行する `runBalanceSimulation({ runsPerStyle = 3000, seed = 42 })` を実装。
- CLI 実行（`node zombie-rogue/tools/balance_sim.mjs`）で統計表（生存率・平均撃破・ステルス成功率・隠密倍率分布・異常値検知）を標準出力し、その要約を `zombie-rogue/docs/OVERNIGHT_REPORT.md` に追記すること。
- テスト: 小規模ラン（各50回）で決定論再現・異常値（NaN/Infinity/範囲外倍率）ゼロを検証。
"@ }
)

for ($i = $StartPhase; $i -le $EndPhase; $i++) {
  $p = $phases[$i - 1]
  $tag = "$($p.id)_$($p.name)"
  $pFile = Join-Path $promptDir "$tag.md"
  "$($p.prompt)`n`n$commonRules" | Set-Content -Encoding UTF8 $pFile

  $passed = $false
  for ($try = 1; $try -le ($MaxRetries + 1); $try++) {
    $logFile = Join-Path $logDir "${tag}_try${try}.log"
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Starting $tag (try $try)..." -ForegroundColor Cyan
    & hermes chat --query-file $pFile --oneshot --in $root --yolo -m "deepseek/deepseek-v4.1-flash" --provider commandcode --reasoning low *> $logFile
    $testOut = & node --test zombie-rogue/tests/*.test.mjs 2>&1
    if ($LASTEXITCODE -eq 0) {
      $passed = $true
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] PASS: $tag" -ForegroundColor Green
      "- [x] **$tag** (try $try / $(Get-Date -Format 'HH:mm:ss')) — 全テスト通過" | Add-Content -Encoding UTF8 $reportPath
      break
    } else {
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] FAIL: $tag (try $try), retrying..." -ForegroundColor Yellow
    }
  }
  if (-not $passed) {
    "- [ ] **$tag** (FAILED after $($MaxRetries + 1) tries / $(Get-Date -Format 'HH:mm:ss'))" | Add-Content -Encoding UTF8 $reportPath
  }
}

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Overnight batch finished. See $reportPath" -ForegroundColor Magenta
