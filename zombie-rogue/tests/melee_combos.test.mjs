import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_COMBOS,
  createMeleeComboState,
  triggerMeleeSwing,
  stepMeleeCombo,
} from '../js/melee_combos.mjs';

const WEAPON_STEPS = { stick: 3, bat: 3, hammer: 3, katana: 4 };
const LIMBS = ['armR', 'armL', 'torso', 'weapon'];
const AXES = ['rx', 'ry', 'rz'];

const NEUTRAL = Object.freeze({
  armR: { rx: 0, ry: 0, rz: 0 },
  armL: { rx: 0, ry: 0, rz: 0 },
  torso: { rx: 0, ry: 0, rz: 0 },
  weapon: { rx: 0, ry: 0, rz: 0 },
  lunge: 0,
});

function assertFinitePose(pose, label) {
  assert.ok(pose && typeof pose === 'object', `${label}: pose must be an object`);
  for (const limb of LIMBS) {
    assert.ok(pose[limb] && typeof pose[limb] === 'object', `${label}: missing ${limb}`);
    for (const axis of AXES) {
      assert.ok(Number.isFinite(pose[limb][axis]), `${label}: ${limb}.${axis} not finite`);
    }
  }
  assert.ok(Number.isFinite(pose.lunge), `${label}: lunge not finite`);
}

function assertNeutral(pose, label) {
  assertFinitePose(pose, label);
  for (const limb of LIMBS) {
    for (const axis of AXES) {
      assert.equal(pose[limb][axis], 0, `${label}: ${limb}.${axis} should recover to 0`);
    }
  }
  assert.equal(pose.lunge, 0, `${label}: lunge should recover to 0`);
}

function magnitude(vec) {
  return Math.hypot(vec.rx, vec.ry, vec.rz);
}

function signature(poseFn, times = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
  const out = [];
  for (const t of times) {
    const p = poseFn(t);
    for (const limb of LIMBS) out.push(p[limb].rx, p[limb].ry, p[limb].rz);
    out.push(p.lunge);
  }
  return out;
}

function meanAbsDiff(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function armSpeed(poseFn, t, dt = 0.005) {
  const a = poseFn(Math.max(0, t - dt));
  const b = poseFn(Math.min(1, t + dt));
  const span = Math.min(1, t + dt) - Math.max(0, t - dt);
  const d = {
    rx: b.armR.rx - a.armR.rx,
    ry: b.armR.ry - a.armR.ry,
    rz: b.armR.rz - a.armR.rz,
  };
  return magnitude(d) / span;
}

test('createMeleeComboState starts idle on the stick', () => {
  assert.deepEqual(createMeleeComboState(), {
    step: 0,
    weaponId: 'stick',
    windowT: 0,
    swingT: 0,
    swingDur: 0,
    activeMove: null,
  });
});

test('all four weapons expose 3/3/3/4 valid and uniquely named steps', () => {
  assert.deepEqual(Object.keys(MELEE_COMBOS).sort(), ['bat', 'hammer', 'katana', 'stick']);

  for (const [weaponId, totalSteps] of Object.entries(WEAPON_STEPS)) {
    const combo = MELEE_COMBOS[weaponId];
    assert.ok(combo, `${weaponId}: combo missing`);
    assert.equal(combo.steps.length, totalSteps, `${weaponId}: step count`);
    assert.equal(combo.id, weaponId);

    const names = new Set();
    combo.steps.forEach((step, index) => {
      assert.equal(typeof step.name, 'string');
      assert.ok(step.name.length > 0, `${weaponId}[${index}]: name`);
      names.add(step.name);

      assert.ok(Number.isFinite(step.dmgMul), `${weaponId}[${index}]: dmgMul`);
      assert.ok(Number.isFinite(step.knockMul), `${weaponId}[${index}]: knockMul`);
      assert.ok(Number.isFinite(step.rangeMul), `${weaponId}[${index}]: rangeMul`);
      assert.ok(Number.isFinite(step.arcDeg), `${weaponId}[${index}]: arcDeg`);

      if (index === 0) {
        assert.equal(step.dmgMul, 1, `${weaponId}: opener deals base damage`);
      } else if (index === totalSteps - 1) {
        assert.ok(step.dmgMul >= 1.45 && step.dmgMul <= 1.65,
          `${weaponId}: finisher dmgMul ${step.dmgMul} outside 1.45..1.65`);
      } else {
        assert.ok(step.dmgMul >= 1.1 && step.dmgMul < 1.45,
          `${weaponId}[${index}]: middle dmgMul ${step.dmgMul}`);
      }

      assert.ok(step.knockMul > 0, `${weaponId}[${index}]: knockMul positive`);
      assert.ok(step.rangeMul > 0, `${weaponId}[${index}]: rangeMul positive`);
      assert.ok(step.arcDeg > 0 && step.arcDeg <= 360, `${weaponId}[${index}]: arcDeg`);
      assert.ok(step.duration > 0.2 && step.duration < 1.2, `${weaponId}[${index}]: duration`);
      assert.ok(step.comboWindow > step.duration,
        `${weaponId}[${index}]: comboWindow must leave grace after the swing`);

      const finisher = combo.steps[totalSteps - 1];
      assert.ok(finisher.knockMul > combo.steps[0].knockMul * 1.4,
        `${weaponId}: finisher must knock harder`);

      assert.equal(typeof step.pose, 'function');
      for (let i = 0; i <= 20; i++) {
        assertFinitePose(step.pose(i / 20), `${weaponId}[${index}] t=${i / 20}`);
      }
      assertNeutral(step.pose(0), `${weaponId}[${index}] start`);
      assertNeutral(step.pose(1), `${weaponId}[${index}] end`);
    });
    assert.equal(names.size, totalSteps, `${weaponId}: step names must be distinct`);
  }
});

test('triggerMeleeSwing advances through every step and wraps back to 0', () => {
  for (const [weaponId, totalSteps] of Object.entries(WEAPON_STEPS)) {
    const state = createMeleeComboState();
    const seen = [];

    for (let i = 0; i < totalSteps; i++) {
      const result = triggerMeleeSwing(state, weaponId);
      seen.push(result.step);
      assert.equal(result.totalSteps, totalSteps);
      assert.equal(result.move, MELEE_COMBOS[weaponId].steps[i]);
      assert.equal(result.isFinisher, i === totalSteps - 1);
      assert.equal(state.step, i);
      assert.equal(state.weaponId, weaponId);
      assert.equal(state.swingT, 0);
      assert.equal(state.swingDur, result.move.duration);
      assert.equal(state.windowT, result.move.comboWindow);
    }

    assert.deepEqual(seen, Array.from({ length: totalSteps }, (_, i) => i));

    const wrapped = triggerMeleeSwing(state, weaponId);
    assert.equal(wrapped.step, 0, `${weaponId}: last step wraps to 0`);
    assert.equal(wrapped.isFinisher, false);
    assert.equal(wrapped.move, MELEE_COMBOS[weaponId].steps[0]);
  }
});

test('a weapon change resets the chain to step 0', () => {
  const state = createMeleeComboState();
  triggerMeleeSwing(state, 'stick');
  triggerMeleeSwing(state, 'stick');
  assert.equal(state.step, 1);

  const changed = triggerMeleeSwing(state, 'bat');
  assert.equal(changed.step, 0);
  assert.equal(changed.totalSteps, 3);
  assert.equal(state.weaponId, 'bat');

  assert.equal(triggerMeleeSwing(state, 'bat').step, 1);
});

test('the chain continues during the grace window and resets once it expires', () => {
  const state = createMeleeComboState();
  const first = triggerMeleeSwing(state, 'stick');

  // Swing itself finished, grace still open -> next step chains.
  stepMeleeCombo(state, first.move.duration);
  assert.equal(state.step, 0);
  assert.ok(state.windowT > 0);
  assert.equal(triggerMeleeSwing(state, 'stick').step, 1);

  // Let the whole window lapse -> state returns to idle step 0.
  const second = MELEE_COMBOS.stick.steps[1];
  stepMeleeCombo(state, second.comboWindow + 0.01);
  assert.equal(state.step, 0);
  assert.equal(state.windowT, 0);
  assert.equal(state.activeMove, null);

  assert.equal(triggerMeleeSwing(state, 'stick').step, 0, 'expired chain restarts');
});

test('stepMeleeCombo reports progress and a neutral recovery pose', () => {
  const state = createMeleeComboState();
  const trigger = triggerMeleeSwing(state, 'stick');
  const move = trigger.move;
  const duration = move.duration;

  const start = stepMeleeCombo(state, 0);
  assert.equal(start.swinging, true);
  assert.equal(start.progress, 0);
  assertFinitePose(start.pose, 'start');
  assert.deepEqual(start.pose, move.pose(0));

  const mid = stepMeleeCombo(state, duration / 2);
  assert.equal(mid.swinging, true);
  assert.ok(Math.abs(mid.progress - 0.5) < 1e-9);
  assert.deepEqual(mid.pose, move.pose(0.5));

  const end = stepMeleeCombo(state, duration);
  assert.equal(end.swinging, false);
  assert.equal(end.progress, 1);
  assertNeutral(end.pose, 'post-swing');

  // Still inside the window: the chain is intact.
  assert.equal(triggerMeleeSwing(state, 'stick').step, 1);
});

test('each step follows a different trajectory with real arm acceleration', () => {
  for (const [weaponId, totalSteps] of Object.entries(WEAPON_STEPS)) {
    const steps = MELEE_COMBOS[weaponId].steps;

    for (let i = 0; i < totalSteps; i++) {
      const poseFn = steps[i].pose;
      const motion = signature(poseFn);
      assert.ok(motion.some((v) => Math.abs(v) > 0.3), `${weaponId}[${i}]: static pose`);

      let peak = 0;
      for (let t = 0; t <= 1; t += 0.01) peak = Math.max(peak, armSpeed(poseFn, t));
      const early = Math.max(armSpeed(poseFn, 0.03), armSpeed(poseFn, 0.06), armSpeed(poseFn, 0.09));
      const late = Math.max(armSpeed(poseFn, 0.91), armSpeed(poseFn, 0.94), armSpeed(poseFn, 0.97));

      assert.ok(peak > 2, `${weaponId}[${i}]: no snap, peak arm speed ${peak}`);
      assert.ok(peak > early * 2.5,
        `${weaponId}[${i}]: strike must accelerate away from the wind-up (${peak} vs ${early})`);
      assert.ok(peak > late * 2.5,
        `${weaponId}[${i}]: strike must decelerate into recovery (${peak} vs ${late})`);

      // Anticipation: weight shifts back before committing forward.
      let minLunge = 0;
      let maxLunge = 0;
      for (let t = 0; t <= 1; t += 0.01) {
        const lunge = poseFn(t).lunge;
        minLunge = Math.min(minLunge, lunge);
        maxLunge = Math.max(maxLunge, lunge);
      }
      assert.ok(minLunge < -0.02, `${weaponId}[${i}]: missing weight shift back`);
      assert.ok(maxLunge > 0.12, `${weaponId}[${i}]: missing forward commitment`);

      // Torso keeps travelling after the hands lead, then returns to neutral.
      assert.ok(magnitude(poseFn(0.7).torso) > 0.05,
        `${weaponId}[${i}]: torso follow-through missing`);

      const a = signature(poseFn);
      for (let j = 0; j < totalSteps; j++) {
        if (j === i) continue;
        const b = signature(steps[j].pose);
        assert.ok(meanAbsDiff(a, b) > 0.08,
          `${weaponId}: steps ${i} and ${j} have near-identical trajectories`);
      }
    }
  }
});

test('prototype property names never select a weapon', () => {
  for (const id of ['constructor', '__proto__', 'toString']) {
    const state = createMeleeComboState();
    state.weaponId = id;
    assert.equal(stepMeleeCombo(state, 1).swinging, false);
    assert.equal(triggerMeleeSwing(state, id).move, MELEE_COMBOS.stick.steps[0]);
  }
});

test('malformed inputs are guarded without throwing or corrupting state', () => {
  assert.deepEqual(triggerMeleeSwing(null, 'katana'), {
    step: 0,
    totalSteps: 0,
    move: null,
    isFinisher: false,
  });

  const state = createMeleeComboState();
  const fallback = triggerMeleeSwing(state, 'not-a-weapon');
  assert.equal(fallback.step, 0);
  assert.equal(fallback.totalSteps, 3);
  assert.equal(state.weaponId, 'stick');

  // Invalid dt is a no-op for timing, but still returns a finite pose.
  const before = { step: state.step, swingT: state.swingT, windowT: state.windowT };
  for (const dt of [NaN, Infinity, -1, undefined]) {
    const result = stepMeleeCombo(state, dt);
    assert.equal(state.swingT, before.swingT);
    assert.equal(state.windowT, before.windowT);
    assert.equal(state.step, before.step);
    assertFinitePose(result.pose, `dt=${String(dt)}`);
  }

  // A forged active move falls back to neutral instead of crashing.
  state.activeMove = {};
  const forged = stepMeleeCombo(state, 0.1);
  assert.equal(forged.swinging, false);
  assertNeutral(forged.pose, 'forged active move');

  // A corrupted step index cannot skip the chain.
  const corrupted = createMeleeComboState();
  corrupted.step = 99;
  corrupted.weaponId = 'katana';
  const recovered = triggerMeleeSwing(corrupted, 'katana');
  assert.equal(recovered.step, 0);
  assert.equal(recovered.totalSteps, 4);

  const nullStep = stepMeleeCombo(null, 0.1);
  assert.equal(nullStep.swinging, false);
  assert.equal(nullStep.progress, 0);
  assertNeutral(nullStep.pose, 'null state');

  // The reported neutral pose is safe to mutate (fresh object per call).
  nullStep.pose.armR.rx = 9;
  assert.equal(stepMeleeCombo(null, 0.1).pose.armR.rx, 0);
});
