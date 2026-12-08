// muscle-detective/tests/playwright_pose_sanity.mjs
// WebGL 実機相当の動的体勢監査（S1〜S4）。
//
// 使い方:
//   node tests/playwright_pose_sanity.mjs            … 横 844x390 / 縦 390x844 の両方で S1〜S4 を実行
//   POSE_SMOKE=1 node tests/playwright_pose_sanity.mjs … 起動確認だけ（1 秒待機・サマリ出力）
//
// 出力先: D:\MuscleDetective\runs\pose_sanity_gate_v1\
//   playwright_pose_sanity.json / pose_sanity_<viewport>_S1..S4.png
//
// 前提: D:\forest-hq-review\node_modules\playwright-core と
//       %LOCALAPPDATA%\ms-playwright\chromium-1248 が存在すること（既存の検証環境と同じ）。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/forest-hq-review/node_modules/playwright-core');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve('D:/スマホゲーム工房');
const OUT_DIR = 'D:/MuscleDetective/runs/pose_sanity_gate_v1';
const SMOKE = process.env.POSE_SMOKE === '1';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    const filePath = path.join(ROOT, urlPath.replace(/^\/+/, ''));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream' });
    res.end(data);
  } catch (err) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end(String(err && err.message));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const PAGE_URL = `http://127.0.0.1:${port}/muscle-detective/play_v2.html?audit=1`;

const executablePath = `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1248\\chrome-win64\\chrome.exe`;
const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});

const VIEWPORTS = [
  { name: 'landscape_844x390', width: 844, height: 390 },
  { name: 'portrait_390x844', width: 390, height: 844 },
];

function compactSummary(s) {
  return {
    frames: s.frames,
    framesByState: s.framesByState,
    maxTiltDeg: s.maxTiltDeg,
    maxTiltByState: s.maxTiltByState,
    pelvisHeightMinM: s.pelvisHeightMinM,
    pelvisHeightMaxM: s.pelvisHeightMaxM,
    minFootClearanceM: s.minFootClearanceM,
    headingMaxDeg: s.headingMaxDeg,
    maxTransitionSpikeM: s.maxTransitionSpikeM,
    violations: s.violations,
    violationsByRule: s.violationsByRule,
    violationsByState: s.violationsByState,
    baseline: s.baseline,
  };
}

async function setInput(page, inp) {
  await page.evaluate((i) => window.__MD_AUDIT__.setInput(i), inp);
}
async function stop(page) {
  await setInput(page, { up: false, down: false, left: false, right: false, sprint: false, jump: false });
}
async function hold(page, inp, ms) {
  await setInput(page, inp);
  await page.waitForTimeout(ms);
  await stop(page);
}
async function teleport(page, x, y, z) {
  await page.evaluate((p) => window.__MD_AUDIT__.setPlayerPos(p.x, p.y, p.z), { x, y, z });
  await page.waitForTimeout(200);
}
async function playerState(page) {
  return page.evaluate(() => window.__MD_AUDIT__.getPlayerState());
}

async function waitPlayerFree(page, timeoutMs = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const st = await playerState(page);
    if (st.playerFree) return { ok: true, state: st, waitedMs: Date.now() - t0 };
    await page.waitForTimeout(80);
  }
  return { ok: false, state: await playerState(page), waitedMs: Date.now() - t0 };
}

async function waitComboIdle(page, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const st = await playerState(page);
    if (!st.comboActive) return st;
    await page.waitForTimeout(80);
  }
  return playerState(page);
}

async function runScenario(page, vpName, name, fn, options = {}) {
  await page.evaluate(() => window.__MD_AUDIT__.reset());
  await page.waitForTimeout(120);
  const t0 = Date.now();
  const extra = (await fn()) || {};
  await stop(page);
  await page.waitForTimeout(160);
  const summary = await page.evaluate(() => window.__MD_AUDIT__.getSummary());
  const violations = await page.evaluate(() => window.__MD_AUDIT__.getViolations());
  const convergence = options.checkConvergence
    ? await page.evaluate(() => window.__MD_AUDIT__.checkConvergence())
    : null;
  const shot = path.join(OUT_DIR, `pose_sanity_${vpName}_${name}.png`);
  await page.screenshot({ path: shot, type: 'png' });
  return {
    name,
    durationMs: Date.now() - t0,
    summary: compactSummary(summary),
    violationsTotal: violations.length,
    violations: violations.slice(0, 60),
    convergence,
    extra,
    screenshot: shot,
  };
}

// ---- S1 全方位移動（前後左右＋斜め4方向の連続歩行＆ダッシュ） ----
async function scenarioS1(page) {
  const dirs = [
    { name: 'north', up: true },
    { name: 'south', down: true },
    { name: 'west', left: true },
    { name: 'east', right: true },
    { name: 'nw', up: true, left: true },
    { name: 'ne', up: true, right: true },
    { name: 'sw', down: true, left: true },
    { name: 'se', down: true, right: true },
  ];
  const legs = [];
  for (const d of dirs) {
    await teleport(page, 2.2, 0.16, -4.2);
    const input = { up: !!d.up, down: !!d.down, left: !!d.left, right: !!d.right };
    const walkStart = await playerState(page);
    await hold(page, input, 700);
    const walkEnd = await playerState(page);
    await hold(page, { ...input, sprint: true }, 700);
    const sprintEnd = await playerState(page);
    legs.push({
      dir: d.name,
      walk: { start: walkStart, end: walkEnd },
      sprintEnd,
    });
    await page.waitForTimeout(120);
  }
  return { legs };
}

// ---- S2 10 往復ストレステスト → 収束確認 ----
async function scenarioS2(page) {
  await teleport(page, 2.2, 0.16, -4.2);
  const trips = [];
  for (let i = 0; i < 10; i++) {
    await hold(page, { left: true }, 600);
    await page.waitForTimeout(60);
    await hold(page, { right: true }, 600);
    await page.waitForTimeout(60);
    if (i === 0 || i === 9) trips.push({ leg: 'lr', i, state: await playerState(page) });
  }
  for (let i = 0; i < 10; i++) {
    await hold(page, { up: true }, 600);
    await page.waitForTimeout(60);
    await hold(page, { down: true }, 600);
    await page.waitForTimeout(60);
    if (i === 0 || i === 9) trips.push({ leg: 'fb', i, state: await playerState(page) });
  }
  // 静止してドリフト収束を待つ
  await stop(page);
  await page.waitForTimeout(1200);
  const finalState = await playerState(page);
  return { trips, finalState };
}

// ---- S3 高低差・ジャンプ（テラス階段の昇降＋テラスからの飛び降り） ----
async function scenarioS3(page) {
  // 階段を上る（camYaw=0 で W = -Z。階段は z -2.0 → -6.1）
  await teleport(page, 7.6, 0.16, -1.75);
  await hold(page, { up: true }, 1900);
  const topState = await playerState(page);
  // 階段を下りる
  await hold(page, { down: true }, 1900);
  const bottomState = await playerState(page);
  // テラスデッキ北端から歩いて落ちる（3.2m の自由落下着地）＋空中でジャンプ入力
  await teleport(page, 7.6, 3.36, -7.3);
  const deckState = await playerState(page);
  await setInput(page, { up: true });
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__MD_AUDIT__.triggerAction('jump'));
  await page.waitForTimeout(700);
  await stop(page);
  await page.waitForTimeout(1800);
  const landedState = await playerState(page);
  // 代表スクショ用に開けたファイトサークル前へ戻す（カメラが壁内に入るのを避ける）
  await teleport(page, 2.2, 0.16, -4.2);
  await page.waitForTimeout(400);
  return { topState, bottomState, deckState, landedState };
}

// ---- S4 戦闘遷移ループ（打撃 → 投げ → 即解放 → 即移動復帰 ×3） ----
async function scenarioS4(page) {
  const cycles = [];
  await teleport(page, 1.4, 0.16, -0.9);
  for (let i = 0; i < 3; i++) {
    await teleport(page, 1.4, 0.16, -0.9);
    const strikeStart = await playerState(page);
    const strikeTriggered = await page.evaluate(() => window.__MD_AUDIT__.triggerAction('strike'));
    await page.waitForTimeout(500);
    const strikeMid = await playerState(page);
    const afterCombo = await waitComboIdle(page, 5000);

    const throwTriggered = await page.evaluate(() => window.__MD_AUDIT__.triggerAction('throw'));
    const throwStart = await playerState(page);
    const released = await waitPlayerFree(page, 7000);
    const releaseAt = Date.now();
    // 即移動復帰: 解放を検知したら即座に歩き出し、Walk（speed>1）に乗るまでの実測遅延を取る
    await setInput(page, { left: true });
    let moveLatencyMs = null;
    for (let p = 0; p < 40; p++) {
      const st = await playerState(page);
      if (st.speed > 1) { moveLatencyMs = Date.now() - releaseAt; break; }
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(600);
    const movingState = await playerState(page);
    await stop(page);
    await page.waitForTimeout(250);
    cycles.push({
      cycle: i + 1,
      strikeTriggered,
      strikeStart,
      strikeMid,
      afterCombo,
      throwTriggered,
      throwStart,
      released,
      moveLatencyMs,
      movingState,
    });
  }
  return { cycles };
}

const results = { generatedAt: new Date().toISOString(), url: PAGE_URL, mode: SMOKE ? 'smoke' : 'full', viewports: [] };

for (const vp of VIEWPORTS) {
  if (SMOKE && vp.name !== VIEWPORTS[0].name) continue;
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));
  const viewportResult = { name: vp.name, viewport: { width: vp.width, height: vp.height }, consoleErrors, pageErrors, scenarios: {} };

  console.log(`[${vp.name}] load ${PAGE_URL}`);
  await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__MD_AUDIT__ && window.__MD_AUDIT__.isReady()', null, { timeout: 90000 });

  if (SMOKE) {
    await page.waitForTimeout(1200);
    const summary = await page.evaluate(() => window.__MD_AUDIT__.getSummary());
    const sample = await page.evaluate(() => window.__MD_AUDIT__.getSample());
    const st = await playerState(page);
    viewportResult.smoke = { summary: compactSummary(summary), playerState: st, sample };
    const shot = path.join(OUT_DIR, `pose_sanity_smoke_${vp.name}.png`);
    await page.screenshot({ path: shot, type: 'png' });
    viewportResult.smoke.screenshot = shot;
    results.viewports.push(viewportResult);
    await context.close();
    continue;
  }

  await page.waitForTimeout(600);
  await page.evaluate(() => window.__MD_AUDIT__.reset());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__MD_AUDIT__.takeBaseline());
  viewportResult.baseline = await page.evaluate(() => window.__MD_AUDIT__.getBaseline());

  const plan = [
    ['S1', scenarioS1, {}],
    ['S2', scenarioS2, { checkConvergence: true }],
    ['S3', scenarioS3, {}],
    ['S4', scenarioS4, {}],
  ];
  for (const [name, fn, opts] of plan) {
    console.log(`[${vp.name}] ${name} start`);
    const r = await runScenario(page, vp.name, name, () => fn(page), opts);
    viewportResult.scenarios[name] = r;
    console.log(`[${vp.name}] ${name} done frames=${r.summary.frames} violations=${r.summary.violations}`);
    fs.writeFileSync(path.join(OUT_DIR, 'playwright_pose_sanity.partial.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  }
  results.viewports.push(viewportResult);
  await context.close();
}

fs.writeFileSync(path.join(OUT_DIR, 'playwright_pose_sanity.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  url: PAGE_URL,
  mode: results.mode,
  viewports: results.viewports.map((v) => ({
    name: v.name,
    consoleErrors: v.consoleErrors.length,
    pageErrors: v.pageErrors.length,
    scenarios: Object.fromEntries(Object.entries(v.scenarios).map(([k, s]) => [k, {
      frames: s.summary.frames,
      violations: s.summary.violations,
      violationsByRule: s.summary.violationsByRule,
      maxTiltDeg: s.summary.maxTiltDeg,
      pelvis: [s.summary.pelvisHeightMinM, s.summary.pelvisHeightMaxM],
      minFootClearanceM: s.summary.minFootClearanceM,
      maxTransitionSpikeM: s.summary.maxTransitionSpikeM,
      convergence: s.convergence,
      extra: s.extra,
    }])),
  })),
}, null, 2));

await browser.close();
server.close();
