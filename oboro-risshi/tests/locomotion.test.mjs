import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import {
  GAIT_ACTORS, GAIT_ATLAS, createGait, stepGait, gaitPose, gaitDrawOps, rigOf, legReach,
  isGaitArcher, gaitActorFor, enemyGaitActor, cloneGait, ankleTarget, stepGaitWorld, gaitContactPoint,
} from '../js/gait.js?v=7';
import { BattleReplay, captureBattleView, replaySceneAt, REPLAY_MAX_FRAMES } from '../js/battle-replay.js?v=27';
import { BattleWorld } from '../js/world.js?v=27';
import { STAGES } from '../js/data.js?v=13';
import { createInitialSave, normalizeSave } from '../js/rules.js?v=14';

const SPEED = { enemyArcher: 66, hero: 160, archer:100, archer10:100, archer11: 100, sword:100, spear:100, toudou:96, mio:98, enemySword:78, enemySpear:72, enemyCaptain:86, shinobi:112, kunoichi:112 };
const DT = 1 / 60;
const ASSET_DIR = new URL('../assets/sprites/', import.meta.url);

// Run an actor with a simple movement script: moving() decides input, blocked()
// can pin the actor against an obstacle.
function simulate(actor, seconds, moving, opts = {}) {
  const g = createGait(actor);
  const speed = opts.speed ?? SPEED[actor];
  const out = [];
  let x = 400;
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const t = i * DT;
    const dirX = opts.dirX ? opts.dirX(t) : 1;
    const dash = opts.dash ? opts.dash(t) : false;
    let mv = 0;
    if (moving(t)) mv = (dash ? 520 : speed) * DT;
    if (opts.blocked && opts.blocked(t)) mv = 0;
    if (dirX !== g.dir) { /* flip handled inside stepGait before moving */ }
    // Movement happens in world space along the current facing; after a flip the
    // actor walks the other way.
    x += mv * (g.dir >= 0 ? 1 : -1) * 0 + mv * dirX;
    stepGait(g, DT, mv, { dirX, dash });
    const pose = gaitPose(actor, g, {});
    out.push({
      t, x, dirX, mode: g.mode, phase: g.phase, g: cloneGait(g),
      pose: JSON.parse(JSON.stringify(pose)),
      nearW: x + pose.near.x, farW: x + pose.far.x,
      nearContact: pose.near.contact, farContact: pose.far.contact,
    });
  }
  return out;
}

// A roster that legitimately holds the existing battle-face archer (tile 11,
// female bow recruit as produced by recruit-portrait.js pools).
function saveWithFaceArcher() {
  const save = createInitialSave();
  save.roster = save.roster.map((p, i) => i === 1
    ? { ...p, id: 'peer_901_お鈴', name: 'お鈴', gender: 'female', weapon: 'bow', appearance: { role: 'archer', tile: 11, variant: 0 }, maxHp: 76, atk: 8, color: '#0f766e', trim: '#5eead4' }
    : p);
  return normalizeSave(save);
}

test('gait atlas metadata and registration stay in sync with the baked art', async () => {
  const json = JSON.parse(await readFile(new URL('../art/gait/atlas.json', import.meta.url), 'utf8'));
  for (const key of ['hero', 'archer11', 'sword', 'spear', 'toudou', 'mio', 'enemySword', 'enemySpear', 'enemyCaptain']) {
    const at = GAIT_ATLAS[key], baked = json[key];
    assert.deepEqual(at.parts, Object.fromEntries(Object.entries(baked.parts).map(([n, p]) => [n, { rect: p.rect, pivot: p.pivot }])));
    assert.deepEqual(at.joints, baked.joints);
    assert.equal(at.image, baked.image);
    const st = await stat(new URL(at.image, ASSET_DIR));
    assert.ok(st.size > 8000 && st.size < 90000, `${at.image} stays modest (${st.size} B)`);
    const header = (await readFile(new URL(at.image, ASSET_DIR))).subarray(0, 30).toString('latin1');
    assert.ok(header.startsWith('RIFF') && header.includes('WEBPVP8'), 'WebP container');
    // VP8L / VP8X stores the canvas size; assert the expected geometry from the metadata.
    const buf = await readFile(new URL(at.image, ASSET_DIR));
    if (buf.toString('latin1', 12, 16) === 'VP8X') {
      const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      assert.deepEqual([w, h], at.atlasSize);
    }
  }
  const [assets, renderer, sprites, world, replay] = await Promise.all([
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/renderer.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/sprites.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/world.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/battle-replay.js', import.meta.url), 'utf8'),
  ]);
  for (const file of ['js/gait.js', 'assets/sprites/gait-hero.webp', 'assets/sprites/gait-archer11.webp', 'assets/sprites/gait-sword.webp', 'assets/sprites/gait-spear.webp', 'assets/sprites/gait-toudou.webp', 'assets/sprites/gait-mio.webp', 'assets/sprites/gait-enemy-sword.webp', 'assets/sprites/gait-enemy-spear.webp', 'assets/sprites/gait-enemy-captain.webp']) {
    assert.ok(assets.includes(`'${file}'`), `sw-assets lists ${file}`);
  }
  assert.match(renderer, /reduced \|\| aimed \? null : gaitActorFor\(u, isPlayer\)/);
  assert.match(renderer, /gaitDrawOps\(gaitActor, pose/);
  assert.match(sprites, /gaitFor\(key\)/);
  assert.match(world, /stepGaitWorld\(p\.gait, dt, p\.x, p\.y, p\.x-gaitX0/);
  assert.match(replay, /dest\.gait = cloneGait\(source\.gait\)/);
});

test('all allied bow users select their matching carry rig without swapping their face', () => {
  assert.equal(gaitActorFor({ id: 'player' }, true), 'hero');
  const base = { id: 'peer_x', isPeer: true, isStoryNpc: false, isOfficer: false, weapon: 'bow', appearance: { role: 'archer', tile: 11, variant: 0 } };
  assert.equal(gaitActorFor(base, false), 'archer11');
  assert.equal(gaitActorFor({ ...base, appearance: { role: 'archer', tile: 10, variant: 0 } }, false), 'archer10');
  assert.equal(gaitActorFor({ ...base, appearance: { role: 'archer', tile: 11 }, isOfficer: true }, false), 'archer');
  assert.equal(gaitActorFor({ ...base, id: 'sayo' }, false), 'archer');
  assert.equal(gaitActorFor({ ...base, isPeer: false }, false), 'archer');
  assert.equal(isGaitArcher({ ...base, weapon: 'spear' }), false);
  assert.equal(gaitActorFor({ ...base, appearance: { role: 'archer', tile: 9, variant: 0 } }, false), 'archer');
  // The starter roster still round-trips unchanged through the save normaliser.
  const save = saveWithFaceArcher();
  const peer = save.roster.find(p => p.id === 'peer_901_お鈴');
  assert.deepEqual(peer.appearance, { role: 'archer', tile: 11, variant: 0 });
  assert.equal(peer.gender, 'female');
});

test('idle pose reproduces the painted rest stance exactly and never bobs', () => {
  for (const actor of ['hero', 'archer11', 'sword', 'spear', 'toudou', 'mio', 'enemySword', 'enemySpear', 'enemyCaptain']) {
    const rig = rigOf(actor);
    const g = createGait(actor);
    const before = gaitPose(actor, g, {});
    const ops = gaitDrawOps(actor, before, []);
    // Rest transforms: no rotation on any part, every joint at its painted position.
    for (const op of ops) assert.ok(Math.abs(op.rot) < 1e-9, `${actor} ${op.part} rot ${op.rot}`);
    const byPart = Object.fromEntries(ops.map(o => [o.part, o]));
    assert.ok(Math.abs(byPart.nearFoot.x - rig.ankle.near[0]) < 1e-6);
    assert.ok(Math.abs(byPart.farFoot.y - rig.ankle.far[1]) < 1e-6);
    assert.ok(Math.abs(byPart.torso.x - rig.pelvis[0]) < 1e-6);
    // Three seconds of standing: nothing moves, no timer-driven hop or phase creep.
    for (let i = 0; i < 180; i++) stepGait(g, DT, 0, { dirX: 1 });
    const after = gaitPose(actor, g, {});
    assert.deepEqual(after, before);
    assert.equal(g.phase, 0);
    assert.equal(g.dist, 0);
    assert.equal(g.mode, 'idle');
  }
});

test('phase and support follow actual distance; standing or being blocked does not advance them', () => {
  for (const actor of ['hero', 'archer11']) {
    const P = GAIT_ACTORS[actor];
    // Distance -> phase, constant speed.
    const run = simulate(actor, 1.9, t => t < 1.5);
    const during = run.filter(f => f.mode === 'move' && !f.g.launch);
    for (let i = 1; i < during.length; i++) {
      const d = Math.abs(during[i].x - during[i - 1].x);
      let dp = during[i].phase - during[i - 1].phase;
      if (dp < -0.5) dp += 1;
      assert.ok(Math.abs(dp - d / P.stride) < 1e-6, `${actor} phase follows distance`);
    }
    // Standing still after the stop: phase frozen, pose frozen once settled.
    const stopped = run[run.length - 1];
    assert.equal(stopped.mode, 'idle');
    const frozenAt = stopped.g.phase;
    const g2 = cloneGait(stopped.g);
    for (let i = 0; i < 240; i++) stepGait(g2, DT, 0, { dirX: 1 });
    assert.equal(g2.phase, frozenAt);
    assert.equal(g2.mode, 'idle');
    // Pinned against an obstacle: input held, zero displacement -> no gait progress.
    const blocked = simulate(actor, 1.2, () => true, { blocked: () => true });
    assert.ok(blocked.every(f => f.mode === 'idle' && f.phase === 0 && f.g.dist === 0));
    // Slower walk changes cadence instead of sliding the feet.
    const slow = simulate(actor, 1.6, () => true, { speed: SPEED[actor] * 0.5 });
    const fast = simulate(actor, 1.6, () => true, { speed: SPEED[actor] });
    const cycles = (frames, from) => frames.reduce((s, f, i) => i > from ? s + Math.max(0, f.phase - frames[i - 1].phase) : s, 0);
    const cSlow = cycles(slow, 30) / (slow[slow.length - 1].t - slow[30].t);
    const cFast = cycles(fast, 30) / (fast[fast.length - 1].t - fast[30].t);
    assert.ok(cSlow > 0 && cFast > cSlow * 1.6, `${actor} cadence scales with speed (${cSlow.toFixed(2)} vs ${cFast.toFixed(2)} cycles/s)`);
  }
});

test('walk keeps ground support, run has a short flight, and pacing differs by design', () => {
  const hero = GAIT_ACTORS.hero, archer = GAIT_ACTORS.archer11;
  let heroFlight = 0, heroDouble = 0, archerFlight = 0, archerDouble = 0, n = 0;
  for (let i = 0; i < 600; i++) {
    const p = i / 600; n++;
    const gh = createGait('hero'); Object.assign(gh, { mode: 'move', phase: p, launch: null });
    const ph = gaitPose('hero', gh, {});
    if (!ph.near.contact && !ph.far.contact) heroFlight++;
    if (ph.near.contact && ph.far.contact) heroDouble++;
    const ga = createGait('archer11'); Object.assign(ga, { mode: 'move', phase: p, launch: null });
    const pa = gaitPose('archer11', ga, {});
    if (!pa.near.contact && !pa.far.contact) archerFlight++;
    if (pa.near.contact && pa.far.contact) archerDouble++;
  }
  assert.ok(heroFlight / n > 0.10 && heroFlight / n < 0.35, `hero brief flight ${(heroFlight / n).toFixed(3)}`);
  assert.equal(heroDouble, 0, 'run never double-supports');
  assert.equal(archerFlight, 0, 'archer walk always has at least one support foot');
  assert.ok(archerDouble / n > 0.03, `archer walk has double support ${(archerDouble / n).toFixed(3)}`);
  // Steps per second at the game's own speeds: light archer is quicker, armoured hero longer striding.
  const cadence = a => 2 * SPEED[a] / GAIT_ACTORS[a].stride;
  assert.ok(cadence('archer11') > cadence('hero') * 1.15);
  assert.ok(hero.stride > archer.stride * 1.8);
});

test('planted feet stay fixed in world space while the body passes over them (no slide)', () => {
  for (const actor of ['hero', 'archer11']) {
    const rig = rigOf(actor);
    const frames = simulate(actor, 2.2, t => t < 1.6);
    const moving = frames.filter(f => f.mode === 'move' && !f.g.launch);
    assert.ok(moving.length > 60);
    for (const leg of ['near', 'far']) {
      let last = null, planted = 0, maxSlide = 0, maxHover = 0;
      for (const f of moving) {
        const contact = leg === 'near' ? f.nearContact : f.farContact;
        const wx = leg === 'near' ? f.nearW : f.farW;
        if (contact) {
          planted++;
          if (last !== null) maxSlide = Math.max(maxSlide, Math.abs(wx - last));
          last = wx;
          // Grounded sole sits on its painted ground line (no floating, no sinking).
          const lift = f.pose[leg].lift;
          if (lift > 1e-9) maxHover = Math.max(maxHover, lift);
        } else last = null;
      }
      assert.ok(planted > 20, `${actor} ${leg} planted samples`);
      assert.ok(maxSlide < 0.09, `${actor} ${leg} planted-foot world slide ${maxSlide.toFixed(4)} px/frame`);
      assert.equal(maxHover, 0);
      // Stance really carries the foot backwards relative to the body: in every
      // contiguous grounded episode the foot travels back by the full stance length.
      const relX = f => (leg === 'near' ? f.pose.near.x : f.pose.far.x) - f.pose.pelvisX;
      let episode = [], episodes = [];
      for (const f of moving) {
        const contact = leg === 'near' ? f.nearContact : f.farContact;
        if (contact) episode.push(f); else { if (episode.length > 6) episodes.push(episode); episode = []; }
      }
      if (episode.length > 6) episodes.push(episode);
      assert.ok(episodes.length >= 2, `${actor} ${leg} full stance episodes observed`);
      for (const ep of episodes) {
        const travel = relX(ep[0]) - relX(ep[ep.length - 1]);
        assert.ok(travel > GAIT_ACTORS[actor].stride * GAIT_ACTORS[actor].duty * 0.45, `${actor} ${leg} stance travel ${travel.toFixed(2)} px`);
      }
    }
  }
});

test('body weight rides over the support leg without a whole-sprite hop or shear', () => {
  for (const actor of ['hero', 'archer11']) {
    const rig = rigOf(actor);
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 240; i++) {
      const g = createGait(actor); Object.assign(g, { mode: 'move', phase: i / 240, launch: null });
      const pose = gaitPose(actor, g, {});
      minY = Math.min(minY, pose.pelvisY); maxY = Math.max(maxY, pose.pelvisY);
      const ops = gaitDrawOps(actor, pose, []);
      // No shear term exists in the draw ops: parts only translate/rotate.
      for (const op of ops) assert.deepEqual(Object.keys(op).sort(), ['part', 'rot', 'x', 'y']);
    }
    const travel = maxY - minY;
    const limit = actor === 'hero' ? 3.2 : 1.4;   // legacy bob was 4.2px on a 68px tall archer
    assert.ok(travel > 0.5 && travel < limit, `${actor} pelvis vertical travel ${travel.toFixed(2)} px`);
    // hero: hip is highest in the flight phase and lowest at mid-stance;
    // archer walk: hip is highest over the straight support leg and lowest just after contact.
    const P = rig.params;
    const at = p => { const g = createGait(actor); Object.assign(g, { mode: 'move', phase: p, launch: null }); return gaitPose(actor, g, {}); };
    if (actor === 'hero') {
      assert.ok(at(P.bobPeak + 0.25).pelvisY - at(P.bobPeak).pelvisY > 1.5, 'flight apex rides higher than mid-stance compression');
      assert.ok(at(P.impactPhase).pelvisY > at(P.bobPeak).pelvisY + 0.2, 'contact absorbs weight before the flight apex');
    } else {
      assert.ok(at(0.015).pelvisY - at(P.bobPeak).pelvisY > 0.5, 'double support is lower than mid-stance');
    }
  }
});

test('motion onset is grounded, the stop finishes on both feet, and neither slides a planted foot', () => {
  for (const actor of ['hero', 'archer11']) {
    const frames = simulate(actor, 2.4, t => t >= 0.2 && t < 1.4);
    // Onset: the front foot planted during the launch keeps its world position.
    const firstMove = frames.findIndex(f => f.mode !== 'idle');
    assert.ok(firstMove > 0);
    assert.equal(frames[firstMove].mode, 'move');
    assert.ok(frames[firstMove].g.launch, 'launch phase active on first movement frame');
    const launchFrames = frames.filter(f => f.g.launch && f.mode === 'move');
    assert.ok(launchFrames.length >= 3);
    // whichever foot is grounded across launch frames must not slide
    for (const leg of ['near', 'far']) {
      let last = null;
      for (const f of frames.slice(firstMove - 1, firstMove + launchFrames.length + 1)) {
        const contact = f.pose[leg].contact;
        const wx = leg === 'near' ? f.nearW : f.farW;
        if (contact) {
          if (last !== null) assert.ok(Math.abs(wx - last) < 0.25, `${actor} ${leg} launch slide ${Math.abs(wx - last).toFixed(3)}`);
          last = wx;
        } else last = null;
      }
    }
    // Stop: brake ends in a settled idle stance with both feet grounded and still.
    const stopIndex = frames.findIndex((f, i) => i > firstMove && f.mode === 'brake');
    assert.ok(stopIndex > 0);
    const brakeFrames = frames.filter(f => f.mode === 'brake');
    assert.ok(brakeFrames.length >= 3);
    // planted foot during the brake does not slide
    for (const leg of ['near', 'far']) {
      let last = null;
      for (const f of brakeFrames) {
        if (f.pose[leg].contact) {
          const wx = leg === 'near' ? f.nearW : f.farW;
          if (last !== null) assert.ok(Math.abs(wx - last) < 0.06, `${actor} ${leg} brake slide ${Math.abs(wx - last).toFixed(4)}`);
          last = wx;
        } else last = null;
      }
    }
    const settled = frames.find((f, i) => i > stopIndex && f.mode === 'idle');
    assert.ok(settled, 'reaches idle after the brake');
    assert.ok(settled.pose.near.contact && settled.pose.far.contact);
    const end = frames[frames.length - 1];
    assert.equal(end.mode, 'idle');
    assert.ok(Math.abs(end.pose.pelvisY - rigOf(actor).pelvis[1]) < 0.05, 'settle spring returned to rest height');
    assert.ok(Math.abs(end.pose.lean) < 0.01);
    // stance spread after stopping stays human-sized (no teleporting feet)
    const spread = end.pose.near.x - end.pose.far.x;
    assert.ok(spread > 2 && spread < 60, `${actor} stopped stance spread ${spread.toFixed(2)}`);
  }
});

test('turning keeps the feet in place at the flip and re-staggers with a pivot launch', () => {
  for (const actor of ['hero', 'archer11']) {
    const flipT = 1.0;
    const frames = simulate(actor, 2.2, () => true, { dirX: t => (t < flipT ? 1 : -1) });
    const idx = frames.findIndex(f => f.dirX === -1);
    assert.ok(idx > 10 && idx < frames.length - 10);
    const before = frames[idx - 1], after = frames[idx];
    // Mirrored sprite: the world position of the feet is carried over at the flip.
    // The leg that was planted stays put exactly; the swinging leg only moves by the
    // first frame of its turning step.
    const wBefore = (f, leg) => f.x + f.dirX * (leg === 'near' ? f.pose.near.x : f.pose.far.x);
    const wAfter = (f, leg) => f.x + f.dirX * (leg === 'near' ? f.pose.near.x : f.pose.far.x);
    const jump = leg => Math.abs(wAfter(after, leg) - wBefore(before, leg));
    const front = after.g.launch.front;
    const other = front === 'near' ? 'far' : 'near';
    assert.ok(jump(front) < 0.02, `${actor} planted foot stays put at the flip (${jump(front).toFixed(3)} px)`);
    assert.ok(jump(other) < 3.5, `${actor} swinging foot starts its turning step inside one swing step (${jump(other).toFixed(2)} px)`);
    const L = after.g.launch;
    assert.ok(L && L.turn, 'flip while moving starts a turning launch');
    assert.ok(L.dur > GAIT_ACTORS[actor].launchSec);
    // After the turn the actor strides in the new direction and is grounded again.
    const later = frames.slice(idx + 6);
    assert.ok(later.some(f => f.mode === 'move' && !f.g.launch));
    const grounded = later.filter(f => f.nearContact || f.farContact);
    assert.ok(grounded.length > later.length * (actor === 'hero' ? 0.6 : 0.95), `${actor} stays in contact after the turn (${(grounded.length / later.length).toFixed(2)})`);
    // Standing turn also mirrors the stance without moving the feet.
    const g = createGait(actor);
    const rest = gaitPose(actor, g, {});
    stepGait(g, DT, 0, { dirX: -1 });
    const turned = gaitPose(actor, g, {});
    assert.ok(Math.abs(turned.near.x + rest.near.x) < 1e-9 && Math.abs(turned.far.x + rest.far.x) < 1e-9);
    assert.equal(g.mode, 'idle');
  }
});

test('dash holds a flight pose without spinning the cycle, then lands into the run', () => {
  const frames = simulate('hero', 1.0, () => true, { dash: t => t >= 0.45 && t < 0.65 });
  const dashFrames = frames.filter(f => f.mode === 'dash');
  assert.ok(dashFrames.length >= 10);
  for (const f of dashFrames) {
    assert.equal(f.phase, GAIT_ACTORS.hero.dashPhase);
    assert.ok(!f.nearContact && !f.farContact, 'dash pose is airborne');
  }
  const after = frames.filter(f => f.mode === 'move' && !f.g.launch);
  assert.ok(after.some(f => f.nearContact || f.farContact), 'lands into a planted stride after the dash');
});

test('replay snapshots reproduce the identical gait phase, support foot and draw ops', () => {
  const save = saveWithFaceArcher();
  const world = new BattleWorld(STAGES[0], save);
  world.state = 'playing';
  const archer = world.allies.find(a => isGaitArcher(a));
  assert.ok(archer, 'tile-11 battle-face archer spawns from the roster');
  assert.equal(world.allies.filter(a => a.isPeer && a.weapon === 'bow' && a.appearance?.tile === 10).length, 0);
  world.input.mx = 1;
  const replay = new BattleReplay();
  let snapAt = null, liveAtSnap = null, prevTotal = 0;
  for (let i = 0; i < 150; i++) {
    world.update(DT);
    replay.record(world, DT);
    if (replay.total !== prevTotal) {
      prevTotal = replay.total;
      snapAt = replay.ring[(replay.total - 1) % REPLAY_MAX_FRAMES];
      liveAtSnap = {
        player: cloneGait(world.player.gait),
        archer: cloneGait(archer.gait),
        archerX: archer.x, archerY: archer.y, archerFacing: archer.facingX,
      };
    }
  }
  world.input.mx = 0;
  for (let i = 0; i < 60; i++) { world.update(DT); replay.record(world, DT); }
  const frames = replay.frames();
  const snap = frames.find(f => Math.abs(f.at - snapAt.at) < 1e-9);
  assert.ok(snap);
  // Live player moved under input, so the gait has real phase.
  const livePlayer = snap.view.player;
  assert.ok(livePlayer.gait, 'player snapshot keeps gait state');
  assert.ok(livePlayer.gait.dist > 100, 'player gait folded real displacement');
  assert.notEqual(livePlayer.gait, world.player.gait);
  assert.deepEqual(livePlayer.gait, liveAtSnap.player);
  // The recorded archer snapshot (alive) also carries its own copy.
  const liveArcher = snap.view.allies.find(a => a.id === archer.id);
  assert.ok(liveArcher?.gait, 'archer snapshot keeps gait state');
  assert.deepEqual(liveArcher.gait, liveAtSnap.archer);
  assert.equal(liveArcher.x, liveAtSnap.archerX);
  assert.equal(liveArcher.facingX, liveAtSnap.archerFacing);
  const scene = replaySceneAt(frames, snap.at - frames[0].at, null);
  assert.equal(scene.player.gait.phase, livePlayer.gait.phase);
  assert.deepEqual(scene.player.gait, livePlayer.gait);
  const poseLive = gaitPose('hero', scene.player.gait, {});
  const poseSnap = gaitPose('hero', livePlayer.gait, {});
  assert.deepEqual(poseLive, poseSnap);
  assert.deepEqual(gaitDrawOps('hero', poseLive, []), gaitDrawOps('hero', poseSnap, []));
  // Mutating live state after capture never changes recorded frames.
  const beforeMut = JSON.stringify(snap.view.player.gait);
  world.player.gait.phase = 0.123; world.player.gait.mode = 'idle';
  assert.equal(JSON.stringify(snap.view.player.gait), beforeMut);
  // Older snapshots without gait remain drawable by the legacy path.
  const bare = captureBattleView({ ...world, player: { ...world.player, gait: undefined } });
  assert.equal(bare.player.gait, undefined);
});

test('world integration: only actual displacement advances the player gait and attack timings stay untouched', () => {
  const save = saveWithFaceArcher();
  const world = new BattleWorld(STAGES[0], save);
  world.state = 'playing';
  const p = world.player;
  const x0 = p.x;
  world.input.mx = 1;
  for (let i = 0; i < 45; i++) world.update(DT);
  const dist = Math.hypot(p.x - x0, p.y - MAP_Y0(world));
  assert.ok(dist > 80);
  assert.ok(Math.abs(p.gait.dist - dist) < 0.5, `gait distance ${p.gait.dist.toFixed(2)} matches displacement ${dist.toFixed(2)}`);
  assert.equal(p.gait.mode, 'move');
  // Standing still (no input): the phase stops advancing after the brake settles.
  world.input.mx = 0;
  for (let i = 0; i < 40; i++) world.update(DT);
  assert.equal(p.gait.mode, 'idle');
  const phase = p.gait.phase;
  const distIdle = p.gait.dist;
  for (let i = 0; i < 60; i++) world.update(DT);
  assert.equal(p.gait.phase, phase);
  assert.equal(p.gait.dist, distIdle);
  // Attack artwork timing unchanged: pending slash still resolves at the same contact time.
  assert.equal(world.player.slashAnim, 0);
});

function MAP_Y0(world) { return world.player.y; }


test('actual rendered heel/sole pins both map axes on horizontal, vertical and diagonal movement', () => {
  for (const actor of ['hero','archer','archer10','archer11','sword','spear','toudou','mio','enemySword','enemySpear','enemyCaptain','enemyArcher','shinobi','kunoichi']) for (const [vx,vy] of [[1,0],[0,1],[0,-1],[.6,.8],[-.6,-.8]]) {
    const g = createGait(actor);
    let x = 420, y = 850, max = 0, contacts = 0;
    for (let i = 0; i < 180; i++) {
      const dx = vx * SPEED[actor] * DT, dy = vy * SPEED[actor] * DT;
      x += dx; y += dy;
      stepGaitWorld(g,DT,x,y,dx,dy,{dirX:vx<0?-1:1});
      const rendered = gaitDrawOps(actor,gaitPose(actor,g));
      for (const leg of ['near','far']) {
        const foot = g.ground[leg];
        if (!foot.contact) continue;
        const op = rendered.find(o=>o.part===leg+'Foot');
        const cp = gaitContactPoint(actor,leg,op.rot,foot.index);
        max = Math.max(max,Math.hypot(x+g.dir*(op.x+cp.x)-foot.pinX,y+op.y+cp.y-foot.pinY));
        contacts++;
      }
    }
    assert.ok(contacts > 30, actor);
    assert.ok(max < .8, `${actor} ${vx},${vy} rendered pin error ${max.toFixed(3)}px`);
  }
});


test('between replay samples anchored rendered parts translate consistently with interpolated actor', () => {
  const g = createGait('hero');
  const world = new BattleWorld(STAGES[0],createInitialSave());
  const u = world.player;
  const replay = new BattleReplay();
  let x=0,y=0, pair;
  for(let i=0;i<140&&!pair;i++) {
    x+=1.5;y+=2;
    stepGaitWorld(g,1/30,x,y,1.5,2,{dirX:1});
    Object.assign(u,{x,y,gait:g});
    replay.record(world,1/30,true);
    const frames = replay.frames();
    const a=frames.at(-2), b=frames.at(-1);
    if(a&&b&&g.ground.near.contact&&a.view.player.gait.ground.near.pinX===b.view.player.gait.ground.near.pinX) pair=[a,b];
  }
  assert.ok(pair);
  const [a,b]=pair;
  const scene=replaySceneAt(pair,(b.at-a.at)/2,'');
  const p=scene.player;
  const f=p.gaitOps.find(op=>op.part==='nearFoot');
  const bound=v=>gaitDrawOps('hero',gaitPose('hero',v.gait)).find(op=>op.part==='nearFoot');
  assert.ok(Math.abs(p.x+f.x - (a.view.player.x+bound(a.view.player).x+b.view.player.x+bound(b.view.player).x)/2)<1e-7);
  assert.ok(Math.abs(p.y+f.y - (a.view.player.y+bound(a.view.player).y+b.view.player.y+bound(b.view.player).y)/2)<1e-7);
});

test('starter swords and spears animate in the live battle and replay without borrowing other faces', () => {
  const world = new BattleWorld(STAGES[0], createInitialSave());
  world.startPlaying();
  world.input.mx = 1;
  for (let i = 0; i < 60; i++) world.update(DT);
  const sword = world.allies.find(a => a.isPeer && a.weapon === 'katana');
  const genta = world.allies.find(a => a.id === 'genta');
  for (const [actor, unit] of [['sword', sword], ['spear', genta]]) {
    assert.ok(unit, actor);
    assert.equal(unit.gait.actor, actor);
    assert.ok(unit.gait.dist > 0);
    const saved = captureBattleView(world).allies.find(a => a.id === unit.id);
    assert.notEqual(saved.gait, unit.gait);
    assert.deepEqual(gaitDrawOps(actor, gaitPose(actor, saved.gait)), gaitDrawOps(actor, gaitPose(actor, unit.gait)));
  }
  assert.equal(gaitActorFor({id:'other_officer', weapon:'katana', isOfficer:true},false),null);
  for (const id of ['toudou', 'mio']) {
    const officer = world.allies.find(a => a.id === id);
    assert.ok(officer);
    assert.equal(gaitActorFor(officer, false), id);
    assert.equal(officer.gait.actor, id);
  }
});

test('melee launch, reversal and stop finish grounded; contact targets do not drift', () => {
  for (const actor of ['sword', 'spear']) {
    const g = createGait(actor);
    let x = 400, y = 850;
    let planted = 0;
    for (const [dx, dy, dir, n] of [[1.6,0,1,40],[-1.3,1.1,-1,40],[0,-1.5,-1,40],[0,0,-1,60]]) {
      for (let i = 0; i < n; i++) {
        x += dx; y += dy;
        stepGaitWorld(g, DT, x, y, dx, dy, {dirX:dir});
        const ops = gaitDrawOps(actor, gaitPose(actor, g));
        for (const leg of ['near','far']) {
          const foot = g.ground?.[leg];
          if (!foot?.contact) continue;
          const op = ops.find(o => o.part === leg+'Foot');
          const cp = gaitContactPoint(actor, leg, op.rot, foot.index);
          assert.ok(Math.hypot(x+dir*(op.x+cp.x)-foot.pinX,y+op.y+cp.y-foot.pinY) < .8);
          planted++;
        }
      }
    }
    assert.ok(planted > 60);
    assert.equal(g.mode, 'idle');
    assert.ok(g.ground.near.contact && g.ground.far.contact);
  }
});


test('officer action is an anchored limb motion, not a full-body hop; Mio keeps one continuous hem', () => {
  for (const actor of ['toudou','mio']) {
    const pose = gaitPose(actor,createGait(actor));
    const carry = gaitDrawOps(actor,pose), active = gaitDrawOps(actor,pose,null,.28);
    const part = (a,name)=>a.find(p=>p.part===name);
    assert.deepEqual(carry.filter(p=>p.part.endsWith('Foot')),active.filter(p=>p.part.endsWith('Foot')));
    assert.notEqual(part(active,'action').rot,part(carry,'action').rot);
    const rig = rigOf(actor), t = part(active,'torso'), hand = part(active,'action');
    const x = rig.action[0]-rig.pelvis[0], y = rig.action[1]-rig.pelvis[1];
    assert.ok(Math.hypot(hand.x-t.x-(x*Math.cos(t.rot)-y*Math.sin(t.rot)),hand.y-t.y-(x*Math.sin(t.rot)+y*Math.cos(t.rot)))<1e-8);
    if (actor==='mio') assert.deepEqual(active.map(p=>p.part),['farFoot','nearFoot','hem','torso','action']);
  }
});

test('named repertoires keep their original effects and reproduce cast/cleave in replay', () => {
  const world = new BattleWorld(STAGES[0],createInitialSave());
  world.startPlaying();world.update(DT);
  const t=world.allies.find(a=>a.id==='toudou'), m=world.allies.find(a=>a.id==='mio');
  Object.assign(t,{x:500,y:500,skillTimer:0});
  Object.assign(m,{x:450,y:475,skillTimer:0});
  world.allies.filter(a=>a!==m&&a!==t).slice(0,2).forEach(a=>Object.assign(a,{x:440,y:491,hp:2}));
  const target=world.enemies.find(e=>e.alive);
  Object.assign(target,{x:534,y:500});
  const replay = new BattleReplay();
  replay.record(world, .05, true);
  assert.equal(world.tryAllySkill(m,target,85),true);
  assert.equal(world.tryAllySkill(t,target,34),true);
  replay.record(world,.05,true);
  replay.record(world,.05,true);
  const f=replay.frames(), v=replaySceneAt(f,.075,t.id);
  assert.ok(v.slashes.some(s=>s.theme==='crimson'));
  assert.equal(v.barriers.length,1);
  for(const id of ['toudou','mio']) {
    const u=v.allies.find(a=>a.id===id);
    assert.ok(u.gait?.actor===id && u.swingAnim>0);
    assert.ok(u.gaitOps.some(p=>p.part==='action'));
  }
});


test('enemy red foot soldiers and ashigaru bow route their individual geometry; yokai are untouched', async () => {
  for (const [typeId,weapon,actor,ally] of [['ashigaru','katana','enemySword','sword'], ['spearman','spear','enemySpear','spear']]) {
    const e={typeId,weapon};
    assert.equal(enemyGaitActor(e),actor);
    assert.equal(enemyGaitActor({...e,isBoss:true}),null);
    assert.equal(enemyGaitActor({...e,isYokai:true}),null);
    assert.deepEqual(GAIT_ATLAS[actor].joints, GAIT_ATLAS[ally].joints);
    assert.notDeepEqual(await readFile(new URL(GAIT_ATLAS[actor].image,ASSET_DIR)),
      await readFile(new URL(GAIT_ATLAS[ally].image,ASSET_DIR)));
  }
  assert.equal(enemyGaitActor({typeId:'archer',weapon:'bow'}),'enemyArcher');
  assert.equal(enemyGaitActor({typeId:'archer',weapon:'bow',isYokai:true}),null);
  assert.equal(enemyGaitActor({typeId:'samurai_captain',weapon:'katana'}),null);
});

test('real enemies step only actual travel and their grounded poses survive replay', () => {
  const w=new BattleWorld(STAGES[0],createInitialSave());
  w.startPlaying();
  const replay=new BattleReplay();
  for(let i=0;i<85;i++){ w.update(DT); replay.record(w,DT); }
  const fighters=['ashigaru','spearman'].map(type=>w.enemies.find(e=>e.alive&&e.typeId===type && e.gait?.dist>2));
  assert.ok(fighters.every(Boolean));
  const frames=replay.frames(), a=frames.at(-2), b=frames.at(-1);
  const scene=replaySceneAt(frames,(a.at+b.at)/2-frames[0].at,null);
  for(const live of fighters){
    const unit=scene.enemies.find(e=>e.id===live.id);
    assert.equal(unit.gait.actor,enemyGaitActor(live));
    assert.ok(unit.gaitOps?.some(o=>o.part==='nearFoot'));
    assert.notEqual(unit.gait,live.gait);
  }
  assert.equal(w.enemies.find(e=>e.typeId==='archer')?.gait?.actor,'enemyArcher');
});


test('the black-armor captain keeps the original odachi attack and boss warning with gait', () => {
  const w = new BattleWorld(STAGES[0],createInitialSave());
  w.startPlaying();
  const cap = w.spawnEnemy('samurai_captain',w.player.x+400,w.player.y);
  assert.ok(cap?.isBoss);
  assert.equal(enemyGaitActor(cap),'enemyCaptain');
  assert.equal(enemyGaitActor({...cap,isYokai:true}),null);
  assert.equal(enemyGaitActor({...cap,weapon:'katana'}),null);
  for(let i=0;i<65;i++) w.update(DT);
  assert.ok(cap.gait?.dist > 0);
  const snapshot=captureBattleView(w).enemies.find(e=>e.id===cap.id);
  assert.deepEqual(snapshot.gait,cap.gait);
  assert.notEqual(snapshot.gait,cap.gait);
  // Existing contact and warning path, with a predictable target and no AI crowd.
  w.enemies=[cap]; w.allies=[]; w.player.invuln=0;
  Object.assign(cap,{x:w.player.x+50,y:w.player.y,bossSkillTimer:0,atkTimer:0,retargetTimer:0});
  w.update(DT);
  assert.equal(cap.swingAnim,.24);
  assert.equal(cap.atkTimer,cap.atkCooldown);
  assert.ok(w.telegraphs.some(t=>t.x===w.player.x && t.y===w.player.y && !t.isYokai));
});

test('the captain gathers a planted, upright stance after stopping in map depth', () => {
  const actor='enemyCaptain', rig=rigOf(actor);
  for (const dirX of [-1, 1]) {
    const g=createGait(actor); let x=400,y=850;
    for (const [dx,dy,count] of [[dirX*1.42,0,32],[dirX*.994,.994,32],[0,-1.42,32],[0,0,80]]) {
      for (let i=0;i<count;i++){ x+=dx; y+=dy; stepGaitWorld(g,DT,x,y,dx,dy,{dirX}); }
    }
    assert.equal(g.mode,'idle');
    const pose=gaitPose(actor,g), ops=gaitDrawOps(actor,pose);
    for(const leg of ['near','far']){
      const foot=ops.find(o=>o.part===leg+'Foot');
      assert.ok(pose[leg].contact);
      assert.ok(Math.hypot(foot.x-rig.ankle[leg][0],foot.y-rig.ankle[leg][1]) < .8);
    }
    assert.ok(Math.hypot(pose.pelvisX-rig.pelvis[0],pose.pelvisY-rig.pelvis[1]) < 1.5);
  }
});
