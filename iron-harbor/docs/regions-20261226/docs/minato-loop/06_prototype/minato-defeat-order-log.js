// Deterministic fixed-point inspection log for the Minato defeat display order.
// Runs the legacy display (.204-equivalent: A/B off, immediate body hide /
// thin debris / crate+shell at the defeat frame, no smoke) and the new ordered
// display on the same 1/60s fixed-step flow, at the same frame indices and the
// same elapsed seconds. Node only: no browser, DOM, WebGL context, storage,
// audio or network. Display-only — it never feeds back into the flow.
import * as T from '../../../03_field/vendor/three.module.min.js';
import {ENTRY_ROUTE} from './tidewalk-data.js';
import {anchorDistances} from './tidewalk-model.js';
import {createMinatoLoopFlow, CACHE_SITE} from './minato-loop-flow.js';
import {createMinatoLoopArt} from './minato-loop-art.js';
import {DEFEAT_BURST, defeatDisplayAt} from './minato-defeat-burst.js';

export const CHECK_STEP = 1 / 60;
export const CHECK_FRAMES = Object.freeze([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  18, 21, 24, 27, 30, 36, 42, 48, 60, 75, 90, 120, 150, 180, 216, 217, 240,
]);
const fork = anchorDistances(ENTRY_ROUTE).eastBend;

function openRun({shellBridge, reducedMotion = false}) {
  const scene = new T.Scene();
  const art = createMinatoLoopArt(scene, {shellBridge, reducedMotion});
  return {scene, art, flow: createMinatoLoopFlow(), s: null};
}

function defeatRun({shellBridge, reducedMotion = false}) {
  const run = openRun({shellBridge, reducedMotion});
  const {art, flow} = run;
  flow.advance(fork);
  flow.enterBranch();
  flow.advance(1e6);
  run.s = flow.snapshot();
  art.update(run.s, false);
  run.s = flow.update(CHECK_STEP, {secondary: true});
  art.update(run.s, false);
  for (let i = 0; i < 240 && run.s.enemy.hp > 0; i++) {
    run.s = flow.update(CHECK_STEP, {main: true});
    art.update(run.s, false);
  }
  run.t0 = run.s.action.time;
  return run;
}

function rowOf(run, label) {
  const st = run.art.state();
  const s = run.s;
  const burst = st.defeatBurst;
  return {
    label,
    enemy: +st.enemyVisible,
    debris: +st.debrisVisible,
    crate: +st.collectibleVisible,
    shellGround: +st.shellBridge.groundVisible,
    shellFlight: +st.shellBridge.flightVisible,
    smoke: +burst.visible,
    cover: burst.cover ?? 0,
    phase: st.defeatOrder?.phase ?? 'none',
    pieces: st.debrisSettle?.visibleCount ?? 0,
    settled: st.debrisSettle?.settledCount ?? 0,
    hp: s.enemy ? s.enemy.hp : null,
    available: s.collectible ? +s.collectible.available : 0,
    count: s.collectedCount,
    shell: s.rewards.shell,
    spawned: +s.debris.spawned,
  };
}

function stepBoth(oldRun, newRun) {
  oldRun.s = oldRun.flow.update(CHECK_STEP, {});
  oldRun.art.update(oldRun.s, false);
  newRun.s = newRun.flow.update(CHECK_STEP, {});
  newRun.art.update(newRun.s, false);
}

// Main fixed-point comparison. Returns rows at the same 60Hz frame indices.
export function runDefeatOrderCheck() {
  const oldRun = defeatRun({shellBridge: false});
  const newRun = defeatRun({shellBridge: true});
  const rows = [];
  let frame = 0;
  for (const target of CHECK_FRAMES) {
    while (frame < target) { stepBoth(oldRun, newRun); frame++; }
    const elapsed = +(newRun.s.action.time - newRun.t0).toFixed(4);
    rows.push({
      frame: target,
      elapsed,
      old: rowOf(oldRun, 'old'),
      new: rowOf(newRun, 'new'),
    });
  }
  return {
    step: CHECK_STEP,
    frames: CHECK_FRAMES.slice(),
    sequence: DEFEAT_BURST.sequence,
    rows,
  };
}

// Early pickup during the cover / before the floor reveal.
export function runEarlyCollectCheck({collectFrame = 12} = {}) {
  const run = defeatRun({shellBridge: true});
  let frame = 0;
  while (frame < collectFrame) {
    run.s = run.flow.update(CHECK_STEP, {});
    run.art.update(run.s, false);
    frame++;
  }
  const before = rowOf(run, 'new');
  const collectElapsed = +(run.s.action.time - run.t0).toFixed(4);
  const collectCover = +before.cover.toFixed(3);
  const reward = run.flow.collect();
  run.s = run.flow.snapshot();
  run.art.update(run.s, false);
  const collected = rowOf(run, 'new');
  const after = {
    stage: run.art.state().shellBridge.stage,
    cargoState: run.art.state().shellBridge.cargoState,
    ground: +run.art.state().shellBridge.groundVisible,
    flight: +run.art.state().shellBridge.flightVisible,
    crate: +run.art.state().collectibleVisible,
    debris: +run.art.state().debrisVisible,
    count: run.s.collectedCount,
    reward,
  };
  // Advance to just past the floor reveal (0.5s) and to the end of the 0.5s flight.
  let revealed = null, end = null;
  for (let i = 0; i < 60; i++) {
    run.s = run.flow.update(CHECK_STEP, {});
    run.art.update(run.s, false);
    const st = run.art.state();
    if (!revealed && st.defeatOrder?.revealed) {
      revealed = {
        elapsed: +st.defeatBurst.elapsed.toFixed(4),
        debris: +st.debrisVisible,
        crate: +st.collectibleVisible,
        ground: +st.shellBridge.groundVisible,
        flight: +st.shellBridge.flightVisible,
        cargoState: st.shellBridge.cargoState,
      };
    }
  }
  const st = run.art.state();
  end = {
    elapsed: +st.defeatBurst.elapsed.toFixed(4),
    debris: +st.debrisVisible,
    crate: +st.collectibleVisible,
    ground: +st.shellBridge.groundVisible,
    flight: +st.shellBridge.flightVisible,
    cargoState: st.shellBridge.cargoState,
    count: run.s.collectedCount,
    shell: run.s.rewards.shell,
  };
  return {collectFrame, collectElapsed, collectCover, before, collected, after, revealed, end};
}

function variantText(v) {
  return [
    `enemy=${v.enemy}`, `debris=${v.debris}`, `crate=${v.crate}`,
    `shellG=${v.shellGround}`, `shellF=${v.shellFlight}`,
    `smoke=${v.smoke}`, `cover=${Number(v.cover).toFixed(3)}`, `phase=${v.phase}`,
    `pieces=${v.pieces}/10`, `settled=${v.settled}`,
  ].join(' ');
}

export function formatOrderCheckLog(main, early) {
  const lines = [];
  lines.push('# ミナト試作 フタヤド撃破 表示層 定点検収ログ（Nodeのみ・表示専用）');
  lines.push('# 旧版(.204相当)=A/B off: 本体即非表示・薄片10即表示・煙なし / 新版=表示層順序あり');
  lines.push('# 同じ 60Hz 固定ステップ (1/60 s)、同じフレーム番号・同じ経過秒で両版を並べる。');
  lines.push('# sequence(s): ' + JSON.stringify(main.sequence));
  lines.push('# smoke: 密な覆い(0.05..0.10s)は不変。0.30s以降は薄い外殻が横上へ流れ千切れる(〜1.62s)、火は煤へ。');
  lines.push('# debris: 10片=3群(0.50/0.63/0.76s)に時差表示し、各片は浮いた姿勢から着地して止まる(〜1.85s)。pieces=表示済み片数 settled=停止片数。');
  lines.push('# columns: frame elapsed | old: enemy debris crate shellGround shellFlight smoke cover phase | new: same + pieces settled | gameplay: hp available count shell spawned');
  for (const r of main.rows) {
    const o = r.old, n = r.new;
    const game = `hp=${n.hp} avail=${n.available} count=${n.count} shell=${n.shell} spawned=${n.spawned}`;
    lines.push(`f${String(r.frame).padStart(3, '0')} t=${r.elapsed.toFixed(4)} | OLD ${variantText(o)} | NEW ${variantText(n)} | GAME ${game}`);
  }
  if (early) {
    lines.push('#');
    lines.push(`# 早い回収: 撃破後 frame=${early.collectFrame} t=${early.collectElapsed.toFixed(4)} (cover=${early.collectCover}) で回収を選択`);
    lines.push('# before: ' + variantText(early.before));
    lines.push('# after : ' + variantText(early.collected) +
      ` stage=${early.after.stage} cargoState=${early.after.cargoState} count=${early.after.count} reward=${JSON.stringify(early.after.reward)}`);
    if (early.revealed) lines.push('# reveal: ' + JSON.stringify(early.revealed));
    lines.push('# end   : ' + JSON.stringify(early.end));
  }
  return lines.join('\n') + '\n';
}

// Allocation check for tests / scripts: the CACHE_SITE is the fixed drop spot.
export const CHECK_SITE = CACHE_SITE;
export {defeatDisplayAt};
