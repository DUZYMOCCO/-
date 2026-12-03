# 境界街（zombie-rogue）夜間 DeepSeek 4.1 厳格隔離自動ループランナー
# ・最新 HEAD から隔離 worktree (D:\工房夜間バッチ-境界街) を作成し、本体 D:\スマホゲーム工房 を一切汚さない。
# ・Codex 枠はゼロ消費。必ず DeepSeek 4.1 Flash (--provider commandcode --reasoning low) のみ実行。
# ・各フェーズで (1) 終了コード0 (2) 新規成果物2ファイルの存在 (3) 許可範囲外の変更ゼロ (4) 新規テスト＆全テストpass を厳格検証。
param(
  [int]$StartPhase = 1,
  [int]$EndPhase = 10,
  [int]$MaxRetries = 2,
  [string]$WorkRoot = 'D:\工房夜間バッチ-境界街'
)

$ErrorActionPreference = 'Continue'
$mainRoot = 'D:\スマホゲーム工房'

# 既存の隔離 worktree があればクリーンに作り直す（最新 HEAD 基準）
if (Test-Path $WorkRoot) {
  & git -C $mainRoot worktree remove --force $WorkRoot 2>$null
  if (Test-Path $WorkRoot) { Remove-Item -Recurse -Force $WorkRoot }
}
& git -C $mainRoot worktree add --detach $WorkRoot HEAD
if ($LASTEXITCODE -ne 0) {
  Write-Error "Failed to create isolated worktree at $WorkRoot"
  exit 1
}

$promptDir = Join-Path $WorkRoot 'zombie-rogue\docs\overnight_prompts'
$logDir = Join-Path $WorkRoot 'zombie-rogue\docs\overnight_logs'
$reportPath = Join-Path $WorkRoot 'zombie-rogue\docs\OVERNIGHT_REPORT.md'
$mainReportPath = Join-Path $mainRoot 'zombie-rogue\docs\OVERNIGHT_REPORT.md'
New-Item -ItemType Directory -Force -Path $promptDir, $logDir | Out-Null

$headSha = (& git -C $WorkRoot rev-parse --short HEAD).Trim()
@"
# 夜間 DeepSeek 4.1 バッチ実行レポート（隔離 worktree 版）

- 開始時刻: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
- 基点コミット: ``$headSha``
- 隔離作業コピー: ``$WorkRoot``（本体 ``$mainRoot`` は無変更）

"@ | Set-Content -Encoding UTF8 $reportPath

$commonRules = @"
## 絶対厳守ルール（厳格チェッカーにより自動検証されます）
- 作業ディレクトリは隔離コピーです。指定された 2 つの新規ファイル（実装モジュールと新規テスト）および `zombie-rogue/docs/OVERNIGHT_REPORT.md` 以外のファイルは **絶対に編集しないこと**。
- 建築タスクは必ず `d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md` と `zombie-rogue/js/ruin_facade.mjs`（`makeWeatheredSignAtlas`, `createFacadeBatch`）の規格に準拠すること。
- 完了前に必ず `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認すること。
- ブラウザ起動・スクショ撮影・git commit は行わないこと。
"@

$phases = @(
  @{ id='P01'; name='gas_station'; out='zombie-rogue/js/landmarks/gas_station.mjs'; test='zombie-rogue/tests/overnight_gas_station.test.mjs'; prompt=@"
# Phase P01: 廃ガソリンスタンド「境界石油」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/gas_station.mjs` および `zombie-rogue/tests/overnight_gas_station.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildGasStationSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（燃料2・部品2、屋内限定回収）、`porchLight: null` を返す。
  - `attachGasStation(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` の `makeWeatheredSignAtlas` と `createFacadeBatch` を使い、追加ドローコール 6 以下で「境界石油」傾きキャノピー・錆びた給油機2基・価格看板・割れた事務所窓・消灯蛍光灯・床の油染み＆ガラス片を描画し、`{ group, dispose }` を返す。
- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放、歩行＆物資座標整合を検証。
"@ },
  @{ id='P02'; name='clinic'; out='zombie-rogue/js/landmarks/clinic.mjs'; test='zombie-rogue/tests/overnight_clinic.test.mjs'; prompt=@"
# Phase P02: 廃診療所「境界内科」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/clinic.mjs` および `zombie-rogue/tests/overnight_clinic.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildClinicSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（薬品3・布2、屋内限定回収）、`porchLight: null` を返す。
  - `attachClinic(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、退色した赤十字＆診療時間看板、割れガラス受付、傾いた薬品棚、待合長椅子、散乱カルテ・空瓶をドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P03'; name='koban'; out='zombie-rogue/js/landmarks/koban.mjs'; test='zombie-rogue/tests/overnight_koban.test.mjs'; prompt=@"
# Phase P03: 廃交番「境界北交番」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/koban.mjs` および `zombie-rogue/tests/overnight_koban.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildKobanSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（24箱以内）、屋内物資（部品2・鉄くず3）、`porchLight: null` を返す。
  - `attachKoban(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、消灯した赤い丸灯（非発光）、錆びた「KOBAN / 境界北交番」看板、退色した掲示板、割れ窓、傾いた机とロッカーをドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=24、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P04'; name='station_stop'; out='zombie-rogue/js/landmarks/station_stop.mjs'; test='zombie-rogue/tests/overnight_station_stop.test.mjs'; prompt=@"
# Phase P04: 廃無人駅ホーム「旧・境界駅」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/station_stop.mjs` および `zombie-rogue/tests/overnight_station_stop.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildStationStopSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（鉄くず3・布2）、`porchLight: null` を返す。
  - `attachStationStop(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、朽ちた駅名標「旧・境界駅」、錆びた屋根柱、傾いた木製ベンチ、壊れた改札柵、時刻表パネル、割れ待合ガラスをドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P05'; name='school_gate'; out='zombie-rogue/js/landmarks/school_gate.mjs'; test='zombie-rogue/tests/overnight_school_gate.test.mjs'; prompt=@"
# Phase P05: 廃校の校門＆守衛室「境界第一小」（真っ暗な廃墟）
- 新規作成: `zombie-rogue/js/landmarks/school_gate.mjs` および `zombie-rogue/tests/overnight_school_gate.test.mjs`
- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。
  - `buildSchoolGateSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（非常食2・布2）、`porchLight: null` を返す。
  - `attachSchoolGate(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、コンクリート門柱、半開き錆鉄門扉、守衛室の割れ窓、退色校章プレート＆掲示板、傾いた机をドローコール 6 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。
"@ },
  @{ id='P06'; name='survivor_camp'; out='zombie-rogue/js/landmarks/survivor_camp.mjs'; test='zombie-rogue/tests/overnight_survivor_camp.test.mjs'; prompt=@"
# Phase P06: 生存者の焚き火小屋（生きた建造物・porchLight あり）
- 新規作成: `zombie-rogue/js/landmarks/survivor_camp.mjs` および `zombie-rogue/tests/overnight_survivor_camp.test.mjs`
- 仕様: 生きた建造物（`porchLight: { x, y, z }` を定義して `findCampLight` へ接続できる設計。追加 `PointLight` は 0）。
  - `buildSurvivorCampSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、`porchLight`（ドラム缶焚き火の位置）、休息・物資座標を返す。
  - `attachSurvivorCamp(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、割れ窓のある廃室内、ドラム缶焚き火（木炭・薪・暖色火種）、工具と釘バットが載る作業台、毛布と寝袋をドローコール 7 以下で構築し `{ group, dispose }` を返す。
- テスト: 箱数<=26、ドローコール<=7、追加 Light 0、`porchLight` 存在、`dispose()` 解放を検証。
"@ },
  @{ id='P07'; name='wildlife'; out='zombie-rogue/js/wildlife.mjs'; test='zombie-rogue/tests/overnight_wildlife.test.mjs'; prompt=@"
# Phase P07: 野生動物エコシステム純ロジック（鹿＆鳥の群れ）
- 新規作成: `zombie-rogue/js/wildlife.mjs` および `zombie-rogue/tests/overnight_wildlife.test.mjs`
- 仕様: Three.js 非依存の純 JS。
  - 鹿（`deer`）：水辺での水飲み (`drink`) → 警戒 (`alert`) → 逃走 (`flee`) → 森林への帰還 (`roam`) の状態機械。プレイヤー距離・隠密倍率・懐中電灯 ON/OFF・発砲音に反応。
  - 鳥の群れ（`flock`）：上空旋回 (`circle`)、急接近・発砲音での一斉飛び立ち (`scatter`)、高度＆旋回角更新。
  - `createWildlifeState(seed, anchors)`, `stepWildlife(state, dt, context)` をエクスポート。
- テスト: 決定論的シード再現、隠密接近で逃げにくい vs 懐中電灯＆発砲で即逃走、境界クランプ、全状態遷移を網羅検証。
"@ },
  @{ id='P08'; name='lore_notes'; out='zombie-rogue/js/lore_notes.mjs'; test='zombie-rogue/tests/overnight_lore_notes.test.mjs'; prompt=@"
# Phase P08: 廃墟メモ・無線傍受ログ・世界観アーカイブ（全36通）
- 新規作成: `zombie-rogue/js/lore_notes.mjs` および `zombie-rogue/tests/overnight_lore_notes.test.mjs`
- 仕様: Three.js 非依存。境界街の廃墟4棟・南北ランドマーク・P01〜P06・川・ハイウェイに紐づく日本語テキスト **全36通**（`id`, `location`, `kind: 'memo'|'radio'|'diary'`, `title`, `body`）を定義。
  - `createLoreState()`, `collectLoreForLocation(state, location, rng)`, `markLoreRead(state, id)`, `loreProgress(state)`, `serializeLore(state)`, `restoreLore(raw)` を実装。
- テスト: 36通以上のユニークID、空文字なし、ロケーション別抽選、既読＆永続化ラウンドトリップを検証。
"@ },
  @{ id='P09'; name='cooking_recipes'; out='zombie-rogue/js/cooking_recipes.mjs'; test='zombie-rogue/tests/overnight_cooking_recipes.test.mjs'; prompt=@"
# Phase P09: 焚き火サバイバル料理12種＆状態バフシステム
- 新規作成: `zombie-rogue/js/cooking_recipes.mjs` および `zombie-rogue/tests/overnight_cooking_recipes.test.mjs`
- 仕様: Three.js 非依存。焚き火・拠点で調理できる **12種のサバイバル料理**（携帯食・野草スープ・燻製・ハーブ茶・スタミナ煮込み・薬膳粥など）を定義。
  - 消費素材は既存在庫キー（`food`, `meds`, `cloth`, `fuel`, `scrap` 等）に準拠。
  - 効果：満腹回復・HP回復・感染軽減・移動速度バフ・隠密バフ・夜間耐性（上限クランプ付き）。
  - `COOKING_RECIPES`, `canCook(stock, id, hasFire)`, `cookMeal(stock, id, hasFire)`, `applyMealBuffs(buffState, recipe)`, `stepMealBuffs(buffState, dt)` を実装。
- テスト: 12種すべてのコスト・火の有無・素材不足時の無変更・バフ加算と時間減衰・上限クランプを検証。
"@ },
  @{ id='P10'; name='balance_sim'; out='zombie-rogue/tools/balance_sim.mjs'; test='zombie-rogue/tests/overnight_balance_sim.test.mjs'; prompt=@"
# Phase P10: 9,000ラン自動バランスシミュレーター＆夜間統計レポート
- 新規作成: `zombie-rogue/tools/balance_sim.mjs` および `zombie-rogue/tests/overnight_balance_sim.test.mjs`
- 仕様: 既存の `js/growth.mjs`, `js/armor.mjs`, `js/arsenal.mjs`, `js/throwing_knife.mjs`, `js/stealth.mjs`（および存在すれば `js/cooking_recipes.mjs`）を読み込み、3プレイスタイル（隠密暗殺型・軽装機動型・重装正面型）× 昼夜 × 各3,000回（計9,000ラン）の高速決定論シミュレーションを実行する `runBalanceSimulation({ runsPerStyle = 3000, seed = 42 })` を実装。
- CLI 実行（`node zombie-rogue/tools/balance_sim.mjs`）で統計表を標準出力し、要約を `zombie-rogue/docs/OVERNIGHT_REPORT.md` に追記すること。
- テスト: 小規模ラン（各50回）で決定論再現・異常値（NaN/Infinity/範囲外倍率）ゼロを検証。
"@ }
)

$allowedSoFar = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
[void]$allowedSoFar.Add('zombie-rogue/docs/OVERNIGHT_REPORT.md')

Push-Location $WorkRoot
try {
  for ($i = $StartPhase; $i -le $EndPhase; $i++) {
    $p = $phases[$i - 1]
    $tag = "$($p.id)_$($p.name)"
    $pFile = Join-Path $promptDir "$tag.md"
    "$($p.prompt)`n`n$commonRules" | Set-Content -Encoding UTF8 $pFile

    [void]$allowedSoFar.Add($p.out)
    [void]$allowedSoFar.Add($p.test)

    $passed = $false
    $failReason = ''
    for ($try = 1; $try -le ($MaxRetries + 1); $try++) {
      $logFile = Join-Path $logDir "${tag}_try${try}.log"
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Starting $tag (try $try)..." -ForegroundColor Cyan
      & hermes chat --query-file $pFile --oneshot --in $WorkRoot --yolo -m "deepseek/deepseek-v4.1-flash" --provider commandcode --reasoning low *> $logFile
      $hermesExit = $LASTEXITCODE

      # ガード1: 許可範囲外の変更ファイルがないか検証（あれば即ロールバック）
      $dirtyLines = & git -C $WorkRoot status --porcelain
      $violations = @()
      foreach ($line in $dirtyLines) {
        if (-not $line) { continue }
        $rel = $line.Substring(3).Trim().Replace('\', '/')
        if ($rel -like 'zombie-rogue/docs/overnight_prompts/*' -or $rel -like 'zombie-rogue/docs/overnight_logs/*') { continue }
        if (-not $allowedSoFar.Contains($rel)) {
          $violations += $rel
        }
      }
      if ($violations.Count -gt 0) {
        $failReason = "out-of-scope edits: $($violations -join ', ')"
        foreach ($v in $violations) {
          & git -C $WorkRoot checkout -- $v 2>$null
          if ($LASTEXITCODE -ne 0) { Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $WorkRoot $v) }
        }
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] REJECT $tag (try $try): $failReason" -ForegroundColor Yellow
        continue
      }

      # ガード2: 期待成果物2ファイルが存在＆非空か検証
      $outFull = Join-Path $WorkRoot $p.out
      $testFull = Join-Path $WorkRoot $p.test
      if (-not (Test-Path $outFull) -or (Get-Item $outFull).Length -lt 100 -or -not (Test-Path $testFull) -or (Get-Item $testFull).Length -lt 100) {
        $failReason = "missing output files ($($p.out) / $($p.test)), hermesExit=$hermesExit"
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] REJECT $tag (try $try): $failReason" -ForegroundColor Yellow
        continue
      }

      # ガード3: 新規テスト単体 pass
      & node --test $p.test *> (Join-Path $logDir "${tag}_try${try}_unit.log")
      if ($LASTEXITCODE -ne 0) {
        $failReason = "unit test failed ($($p.test))"
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] REJECT $tag (try $try): $failReason" -ForegroundColor Yellow
        continue
      }

      # ガード4: 全テスト pass
      & node --test zombie-rogue/tests/*.test.mjs *> (Join-Path $logDir "${tag}_try${try}_all.log")
      if ($LASTEXITCODE -ne 0) {
        $failReason = "full test suite failed"
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] REJECT $tag (try $try): $failReason" -ForegroundColor Yellow
        continue
      }

      $passed = $true
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] PASS: $tag" -ForegroundColor Green
      "- [x] **$tag** (try $try / $(Get-Date -Format 'HH:mm:ss')) — ``$($p.out)`` & ``$($p.test)`` 生成・範囲外変更0・全テスト通過" | Add-Content -Encoding UTF8 $reportPath
      Copy-Item -Force $reportPath $mainReportPath
      break
    }

    if (-not $passed) {
      "- [ ] **$tag** (FAILED after $($MaxRetries + 1) tries / $(Get-Date -Format 'HH:mm:ss')) — $failReason" | Add-Content -Encoding UTF8 $reportPath
      Copy-Item -Force $reportPath $mainReportPath
    }
  }
} finally {
  Pop-Location
}

"`n完了時刻: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`n" | Add-Content -Encoding UTF8 $reportPath
Copy-Item -Force $reportPath $mainReportPath
Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Overnight batch finished. See $reportPath" -ForegroundColor Magenta
