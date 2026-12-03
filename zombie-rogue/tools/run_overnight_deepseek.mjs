#!/usr/bin/env node
// 境界街（zombie-rogue）夜間／並行 DeepSeek 4.1 厳格隔離自動ループランナー（Node.js UTF-8 完全対応版）
// ・最新 HEAD から隔離 worktree (D:\工房夜間バッチ-境界街) を作成し、本体 D:\スマホゲーム工房 を一切汚さない。
// ・Codex 枠はゼロ消費。必ず DeepSeek 4.1 Flash (--provider commandcode --reasoning low) のみ実行。
// ・各フェーズで (1) 終了コード0 (2) 新規成果物2ファイルの存在 (3) 許可範囲外の変更ゼロ (4) 新規テスト＆全テストpass を厳格検証。

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAIN_ROOT = 'D:\\スマホゲーム工房';
const WORK_ROOT = 'D:\\工房夜間バッチ-境界街';
const MAX_RETRIES = 2;
const PHASE_TIMEOUT_MS = 20 * 60 * 1000; // 1フェーズ最大20分

const nowStr = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    ...opts,
  });
}

// 1. 隔離 worktree を最新 HEAD でクリーン再作成
if (fs.existsSync(WORK_ROOT)) {
  run('git', ['-C', MAIN_ROOT, 'worktree', 'remove', '--force', WORK_ROOT]);
  if (fs.existsSync(WORK_ROOT)) fs.rmSync(WORK_ROOT, { recursive: true, force: true });
}
const wtRes = run('git', ['-C', MAIN_ROOT, 'worktree', 'add', '--detach', WORK_ROOT, 'HEAD']);
if (wtRes.status !== 0) {
  console.error('Failed to create worktree:', wtRes.stderr);
  process.exit(1);
}

const promptDir = path.join(WORK_ROOT, 'zombie-rogue', 'docs', 'overnight_prompts');
const logDir = path.join(WORK_ROOT, 'zombie-rogue', 'docs', 'overnight_logs');
const reportPath = path.join(WORK_ROOT, 'zombie-rogue', 'docs', 'OVERNIGHT_REPORT.md');
const mainReportPath = path.join(MAIN_ROOT, 'zombie-rogue', 'docs', 'OVERNIGHT_REPORT.md');
fs.mkdirSync(promptDir, { recursive: true });
fs.mkdirSync(logDir, { recursive: true });

const headSha = run('git', ['-C', WORK_ROOT, 'rev-parse', '--short', 'HEAD']).stdout.trim();
const appendReport = (line) => {
  fs.appendFileSync(reportPath, line + '\n', 'utf8');
  fs.copyFileSync(reportPath, mainReportPath);
};

fs.writeFileSync(
  reportPath,
  [
    '# DeepSeek 4.1 隔離バッチ実行レポート（Node.js UTF-8 版）',
    '',
    `- 開始時刻: ${nowStr()}`,
    `- 基点コミット: \`${headSha}\``,
    `- 隔離作業コピー: \`${WORK_ROOT}\`（本体 \`${MAIN_ROOT}\` は無変更）`,
    '',
  ].join('\n'),
  'utf8',
);
fs.copyFileSync(reportPath, mainReportPath);

const COMMON_RULES = [
  '## 絶対厳守ルール（厳格チェッカーにより自動検証されます）',
  '- 作業ディレクトリは隔離コピーです。指定された 2 つの新規ファイル（実装モジュールと新規テスト）および `zombie-rogue/docs/OVERNIGHT_REPORT.md` 以外のファイルは **絶対に編集しないこと**。',
  '- 建築タスクは必ず `d:\\スマホゲーム工房\\.agents\\skills\\postapoc-building-lighting\\SKILL.md` と `zombie-rogue/js/ruin_facade.mjs`（`makeWeatheredSignAtlas`, `createFacadeBatch`）の規格に準拠すること。',
  '- 完了前に必ず `node --test zombie-rogue/tests/*.test.mjs` を実行して全件 pass を確認すること。',
  '- ブラウザ起動・スクショ撮影・git commit は行わないこと。',
].join('\n');

const PHASES = [
  {
    id: 'P01', name: 'gas_station',
    out: 'zombie-rogue/js/landmarks/gas_station.mjs',
    test: 'zombie-rogue/tests/overnight_gas_station.test.mjs',
    body: [
      '# Phase P01: 廃ガソリンスタンド「境界石油」（真っ暗な廃墟）',
      '- 新規作成: `zombie-rogue/js/landmarks/gas_station.mjs` および `zombie-rogue/tests/overnight_gas_station.test.mjs`',
      '- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。',
      '  - `buildGasStationSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（燃料2・部品2、屋内限定回収）、`porchLight: null` を返す。',
      '  - `attachGasStation(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` の `makeWeatheredSignAtlas` と `createFacadeBatch` を使い、追加ドローコール 6 以下で「境界石油」傾きキャノピー・錆びた給油機2基・価格看板・割れた事務所窓・消灯蛍光灯・床の油染み＆ガラス片を描画し、`{ group, dispose }` を返す。',
      '- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放、歩行＆物資座標整合を検証。',
    ].join('\n'),
  },
  {
    id: 'P02', name: 'clinic',
    out: 'zombie-rogue/js/landmarks/clinic.mjs',
    test: 'zombie-rogue/tests/overnight_clinic.test.mjs',
    body: [
      '# Phase P02: 廃診療所「境界内科」（真っ暗な廃墟）',
      '- 新規作成: `zombie-rogue/js/landmarks/clinic.mjs` および `zombie-rogue/tests/overnight_clinic.test.mjs`',
      '- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。',
      '  - `buildClinicSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（28箱以内）、屋内物資（薬品3・布2、屋内限定回収）、`porchLight: null` を返す。',
      '  - `attachClinic(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、退色した赤十字＆診療時間看板、割れガラス受付、傾いた薬品棚、待合長椅子、散乱カルテ・空瓶をドローコール 6 以下で構築し `{ group, dispose }` を返す。',
      '- テスト: 箱数<=28、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。',
    ].join('\n'),
  },
  {
    id: 'P03', name: 'koban',
    out: 'zombie-rogue/js/landmarks/koban.mjs',
    test: 'zombie-rogue/tests/overnight_koban.test.mjs',
    body: [
      '# Phase P03: 廃交番「境界北交番」（真っ暗な廃墟）',
      '- 新規作成: `zombie-rogue/js/landmarks/koban.mjs` および `zombie-rogue/tests/overnight_koban.test.mjs`',
      '- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。',
      '  - `buildKobanSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（24箱以内）、屋内物資（部品2・鉄くず3）、`porchLight: null` を返す。',
      '  - `attachKoban(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、消灯した赤い丸灯（非発光）、錆びた「KOBAN / 境界北交番」看板、退色した掲示板、割れ窓、傾いた机とロッカーをドローコール 6 以下で構築し `{ group, dispose }` を返す。',
      '- テスト: 箱数<=24、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。',
    ].join('\n'),
  },
  {
    id: 'P04', name: 'station_stop',
    out: 'zombie-rogue/js/landmarks/station_stop.mjs',
    test: 'zombie-rogue/tests/overnight_station_stop.test.mjs',
    body: [
      '# Phase P04: 廃無人駅ホーム「旧・境界駅」（真っ暗な廃墟）',
      '- 新規作成: `zombie-rogue/js/landmarks/station_stop.mjs` および `zombie-rogue/tests/overnight_station_stop.test.mjs`',
      '- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。',
      '  - `buildStationStopSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（鉄くず3・布2）、`porchLight: null` を返す。',
      '  - `attachStationStop(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、朽ちた駅名標「旧・境界駅」、錆びた屋根柱、傾いた木製ベンチ、壊れた改札柵、時刻表パネル、割れ待合ガラスをドローコール 6 以下で構築し `{ group, dispose }` を返す。',
      '- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。',
    ].join('\n'),
  },
  {
    id: 'P05', name: 'school_gate',
    out: 'zombie-rogue/js/landmarks/school_gate.mjs',
    test: 'zombie-rogue/tests/overnight_school_gate.test.mjs',
    body: [
      '# Phase P05: 廃校の校門＆守衛室「境界第一小」（真っ暗な廃墟）',
      '- 新規作成: `zombie-rogue/js/landmarks/school_gate.mjs` および `zombie-rogue/tests/overnight_school_gate.test.mjs`',
      '- 仕様: 完全無灯火（`porchLight: null`, `emissive` 0, 追加 `Light` 0）。',
      '  - `buildSchoolGateSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、屋内物資（非常食2・布2）、`porchLight: null` を返す。',
      '  - `attachSchoolGate(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、コンクリート門柱、半開き錆鉄門扉、守衛室の割れ窓、退色校章プレート＆掲示板、傾いた机をドローコール 6 以下で構築し `{ group, dispose }` を返す。',
      '- テスト: 箱数<=26、ドローコール<=6、完全無灯火、`dispose()` 解放を検証。',
    ].join('\n'),
  },
  {
    id: 'P06', name: 'survivor_camp',
    out: 'zombie-rogue/js/landmarks/survivor_camp.mjs',
    test: 'zombie-rogue/tests/overnight_survivor_camp.test.mjs',
    body: [
      '# Phase P06: 生存者の焚き火小屋（生きた建造物・porchLight あり）',
      '- 新規作成: `zombie-rogue/js/landmarks/survivor_camp.mjs` および `zombie-rogue/tests/overnight_survivor_camp.test.mjs`',
      '- 仕様: 生きた建造物（`porchLight: { x, y, z }` を定義して `findCampLight` へ接続できる設計。追加 `PointLight` は 0）。',
      '  - `buildSurvivorCampSpec(origin = { x: 0, z: 0 })`: コライダー最小箱（26箱以内）、`porchLight`（ドラム缶焚き火の位置）、休息・物資座標を返す。',
      '  - `attachSurvivorCamp(THREE, { scene, origin = { x: 0, z: 0 } })`: `../ruin_facade.mjs` のヘルパーを使い、割れ窓のある廃室内、ドラム缶焚き火（木炭・薪・暖色火種）、工具と釘バットが載る作業台、毛布と寝袋をドローコール 7 以下で構築し `{ group, dispose }` を返す。',
      '- テスト: 箱数<=26、ドローコール<=7、追加 Light 0、`porchLight` 存在、`dispose()` 解放を検証。',
    ].join('\n'),
  },
  {
    id: 'P07', name: 'wildlife',
    out: 'zombie-rogue/js/wildlife.mjs',
    test: 'zombie-rogue/tests/overnight_wildlife.test.mjs',
    body: [
      '# Phase P07: 野生動物エコシステム純ロジック（鹿＆鳥の群れ）',
      '- 新規作成: `zombie-rogue/js/wildlife.mjs` および `zombie-rogue/tests/overnight_wildlife.test.mjs`',
      '- 仕様: Three.js 非依存の純 JS。',
      '  - 鹿（`deer`）：水辺での水飲み (`drink`) → 警戒 (`alert`) → 逃走 (`flee`) → 森林への帰還 (`roam`) の状態機械。プレイヤー距離・隠密倍率・懐中電灯 ON/OFF・発砲音に反応。',
      '  - 鳥の群れ（`flock`）：上空旋回 (`circle`)、急接近・発砲音での一斉飛び立ち (`scatter`)、高度＆旋回角更新。',
      '  - `createWildlifeState(seed, anchors)`, `stepWildlife(state, dt, context)` をエクスポート。',
      '- テスト: 決定論的シード再現、隠密接近で逃げにくい vs 懐中電灯＆発砲で即逃走、境界クランプ、全状態遷移を網羅検証。',
    ].join('\n'),
  },
  {
    id: 'P08', name: 'lore_notes',
    out: 'zombie-rogue/js/lore_notes.mjs',
    test: 'zombie-rogue/tests/overnight_lore_notes.test.mjs',
    body: [
      '# Phase P08: 廃墟メモ・無線傍受ログ・世界観アーカイブ（全36通）',
      '- 新規作成: `zombie-rogue/js/lore_notes.mjs` および `zombie-rogue/tests/overnight_lore_notes.test.mjs`',
      '- 仕様: Three.js 非依存。境界街の廃墟4棟・南北ランドマーク・P01〜P06・川・ハイウェイに紐づく日本語テキスト **全36通**（`id`, `location`, `kind: "memo"|"radio"|"diary"`, `title`, `body`）を定義。',
      '  - `createLoreState()`, `collectLoreForLocation(state, location, rng)`, `markLoreRead(state, id)`, `loreProgress(state)`, `serializeLore(state)`, `restoreLore(raw)` を実装。',
      '- テスト: 36通以上のユニークID、空文字なし、ロケーション別抽選、既読＆永続化ラウンドトリップを検証。',
    ].join('\n'),
  },
  {
    id: 'P09', name: 'cooking_recipes',
    out: 'zombie-rogue/js/cooking_recipes.mjs',
    test: 'zombie-rogue/tests/overnight_cooking_recipes.test.mjs',
    body: [
      '# Phase P09: 焚き火サバイバル料理12種＆状態バフシステム',
      '- 新規作成: `zombie-rogue/js/cooking_recipes.mjs` および `zombie-rogue/tests/overnight_cooking_recipes.test.mjs`',
      '- 仕様: Three.js 非依存。焚き火・拠点で調理できる **12種のサバイバル料理**（携帯食・野草スープ・燻製・ハーブ茶・スタミナ煮込み・薬膳粥など）を定義。',
      '  - 消費素材は既存在庫キー（`food`, `meds`, `cloth`, `fuel`, `scrap` 等）に準拠。',
      '  - 効果：満腹回復・HP回復・感染軽減・移動速度バフ・隠密バフ・夜間耐性（上限クランプ付き）。',
      '  - `COOKING_RECIPES`, `canCook(stock, id, hasFire)`, `cookMeal(stock, id, hasFire)`, `applyMealBuffs(buffState, recipe)`, `stepMealBuffs(buffState, dt)` を実装。',
      '- テスト: 12種すべてのコスト・火の有無・素材不足時の無変更・バフ加算と時間減衰・上限クランプを検証。',
    ].join('\n'),
  },
  {
    id: 'P10', name: 'balance_sim',
    out: 'zombie-rogue/tools/balance_sim.mjs',
    test: 'zombie-rogue/tests/overnight_balance_sim.test.mjs',
    body: [
      '# Phase P10: 9,000ラン自動バランスシミュレーター＆夜間統計レポート',
      '- 新規作成: `zombie-rogue/tools/balance_sim.mjs` および `zombie-rogue/tests/overnight_balance_sim.test.mjs`',
      '- 仕様: 既存の `js/growth.mjs`, `js/armor.mjs`, `js/arsenal.mjs`, `js/throwing_knife.mjs`, `js/stealth.mjs`（および存在すれば `js/cooking_recipes.mjs`）を読み込み、3プレイスタイル（隠密暗殺型・軽装機動型・重装正面型）× 昼夜 × 各3,000回（計9,000ラン）の高速決定論シミュレーションを実行する `runBalanceSimulation({ runsPerStyle = 3000, seed = 42 })` を実装。',
      '- CLI 実行（`node zombie-rogue/tools/balance_sim.mjs`）で統計表を標準出力し、要約を `zombie-rogue/docs/OVERNIGHT_REPORT.md` に追記すること。',
      '- テスト: 小規模ラン（各50回）で決定論再現・異常値（NaN/Infinity/範囲外倍率）ゼロを検証。',
    ].join('\n'),
  },
];

const allowed = new Set(['zombie-rogue/docs/overnight_report.md']);

for (const p of PHASES) {
  const tag = `${p.id}_${p.name}`;
  const pFile = path.join(promptDir, `${tag}.md`);
  fs.writeFileSync(pFile, `${p.body}\n\n${COMMON_RULES}\n`, 'utf8');
  allowed.add(p.out.toLowerCase());
  allowed.add(p.test.toLowerCase());

  let passed = false;
  let reason = '';
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    const logFile = path.join(logDir, `${tag}_try${attempt}.log`);
    const res = run(
      'hermes',
      ['chat', '--query-file', pFile, '--oneshot', '--in', WORK_ROOT, '--yolo', '-m', 'deepseek/deepseek-v4.1-flash', '--provider', 'commandcode', '--reasoning', 'low'],
      { cwd: WORK_ROOT, timeout: PHASE_TIMEOUT_MS },
    );
    fs.writeFileSync(logFile, `${res.stdout || ''}\n---STDERR---\n${res.stderr || ''}\nexit=${res.status}\n`, 'utf8');

    // ガード1: 許可範囲外の変更をチェック＆自動ロールバック
    const st = run('git', ['-C', WORK_ROOT, 'status', '--porcelain']).stdout.split(/\r?\n/).filter(Boolean);
    const violations = [];
    for (const line of st) {
      const rel = line.slice(3).trim().replace(/\\/g, '/');
      const low = rel.toLowerCase();
      if (low.startsWith('zombie-rogue/docs/overnight_prompts/') || low.startsWith('zombie-rogue/docs/overnight_logs/')) continue;
      if (!allowed.has(low)) violations.push(rel);
    }
    if (violations.length > 0) {
      reason = `out-of-scope edits: ${violations.join(', ')}`;
      for (const v of violations) {
        const co = run('git', ['-C', WORK_ROOT, 'checkout', '--', v]);
        if (co.status !== 0) {
          const full = path.join(WORK_ROOT, v);
          if (fs.existsSync(full)) fs.rmSync(full, { recursive: true, force: true });
        }
      }
      continue;
    }

    // ガード2: 成果物2ファイルの存在とサイズ
    const outFull = path.join(WORK_ROOT, p.out);
    const testFull = path.join(WORK_ROOT, p.test);
    if (!fs.existsSync(outFull) || fs.statSync(outFull).size < 100 || !fs.existsSync(testFull) || fs.statSync(testFull).size < 100) {
      reason = `missing outputs (${p.out} / ${p.test}), hermesExit=${res.status}`;
      continue;
    }

    // ガード3: 新規テスト単体 pass
    const uRes = run('node', ['--test', p.test], { cwd: WORK_ROOT });
    fs.writeFileSync(path.join(logDir, `${tag}_try${attempt}_unit.log`), `${uRes.stdout || ''}\n${uRes.stderr || ''}`, 'utf8');
    if (uRes.status !== 0) {
      reason = `unit test failed (${p.test})`;
      continue;
    }

    // ガード4: 全テスト suite pass
    const testFiles = fs.readdirSync(path.join(WORK_ROOT, 'zombie-rogue', 'tests'))
      .filter((f) => f.endsWith('.test.mjs'))
      .map((f) => path.join('zombie-rogue', 'tests', f));
    const aRes = run('node', ['--test', ...testFiles], { cwd: WORK_ROOT });
    fs.writeFileSync(path.join(logDir, `${tag}_try${attempt}_all.log`), `${aRes.stdout || ''}\n${aRes.stderr || ''}`, 'utf8');
    if (aRes.status !== 0) {
      reason = 'full test suite failed';
      continue;
    }

    passed = true;
    appendReport(`- [x] **${tag}** (try ${attempt} / ${nowStr()}) — \`${p.out}\` & \`${p.test}\` 生成・範囲外変更0・全テスト通過`);
    break;
  }

  if (!passed) {
    appendReport(`- [ ] **${tag}** (FAILED after ${MAX_RETRIES + 1} tries / ${nowStr()}) — ${reason}`);
  }
}

appendReport(`\n完了時刻: ${nowStr()}\n`);
