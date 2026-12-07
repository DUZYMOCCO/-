import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from '../../zombie-tps/vendor/three.module.min.js';

// Track A: enemy/ally motion quality gate for the polished clips.
// Mirrors tools/check_motion_quality.py (capsule radii, filtered signed
// flexion, stance slip) so the offline checker and this test agree.

const asset = readFileSync(process.env.SURVIVOR_GLB || new URL('../assets/models/survivor.glb', import.meta.url));
const jsonEnd = 20 + asset.readUInt32LE(12);
const gltf = JSON.parse(asset.toString('utf8', 20, jsonEnd));
const binStart = jsonEnd + 8;
const byName = new Map(gltf.nodes.map((node, index) => [node.name, index]));
const parent = new Map(gltf.nodes.flatMap((node, index) => (node.children ?? []).map((child) => [child, index])));

function floats(index, components) {
  const { count, bufferView, componentType, byteOffset = 0 } = gltf.accessors[index];
  assert.equal(componentType, 5126);
  const { byteOffset: viewOffset = 0, byteStride = components * 4 } = gltf.bufferViews[bufferView];
  return Array.from({ length: count * components }, (_, i) => asset.readFloatLE(
    binStart + viewOffset + byteOffset + Math.floor(i / components) * byteStride + i % components * 4,
  ));
}

function nodeWorldMatrix(clip, time, name) {
  let index = byName.get(name);
  const result = new Matrix4();
  while (index !== undefined) {
    const node = gltf.nodes[index];
    const transform = {
      translation: new Vector3(...node.translation ?? [0, 0, 0]),
      rotation: new Quaternion(...node.rotation ?? [0, 0, 0, 1]),
      scale: new Vector3(...node.scale ?? [1, 1, 1]),
    };
    for (const { sampler, target } of clip.channels) {
      if (target.node !== index) continue;
      const { input, output } = clip.samplers[sampler];
      const rotation = target.path === 'rotation';
      const Track = rotation ? QuaternionKeyframeTrack : VectorKeyframeTrack;
      const track = new Track(target.path, floats(input, 1), floats(output, rotation ? 4 : 3));
      transform[target.path].fromArray(track.createInterpolant().evaluate(time));
    }
    result.premultiply(new Matrix4().compose(transform.translation, transform.rotation, transform.scale));
    index = parent.get(index);
  }
  return result;
}

const EMPTY_CLIP = { channels: [], samplers: [] };
const restWorld = new Map();
const restMatrix = (name) => {
  if (!restWorld.has(name)) restWorld.set(name, nodeWorldMatrix(EMPTY_CLIP, 0, name));
  return restWorld.get(name);
};

function bootPoint(clip, time, side, local) {
  const joint = nodeWorldMatrix(clip, time, `Ankle${side}`);
  const rest = restMatrix(`Ankle${side}`);
  const rotation = new Matrix4().extractRotation(joint)
    .multiply(new Matrix4().extractRotation(rest).invert());
  const origin = new Vector3().setFromMatrixPosition(joint);
  return new Vector3(...local).sub(new Vector3().setFromMatrixPosition(rest))
    .applyMatrix4(rotation).add(origin);
}
const toeRest = (side) => [(side === 'R' ? 1 : -1) * .140, .010, -.145];
const heelRest = (side) => [(side === 'R' ? 1 : -1) * .135, .010, .115];
const soleHeight = (clip, time, side) => Math.min(
  bootPoint(clip, time, side, toeRest(side)).y,
  bootPoint(clip, time, side, heelRest(side)).y,
);

const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
const clipDuration = (clip) => Math.max(...clip.samplers.map(({ input }) => gltf.accessors[input].max[0]));
const jointPosition = (clip, time, name) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, name));
const TARGETS = ['ZombieWalk', 'ZombieAttack', 'HumanAttack'];
const EXPECTED_DURATION = { ZombieWalk: 1.4583333730697632, ZombieAttack: 0.7916666865348816, HumanAttack: 0.625 };
const JOINTS_LOOP = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR', 'ElbowL', 'ElbowR'];

function animationHash(names) {
  const hash = createHash('sha256');
  const channelKey = ({ target }) => `${gltf.nodes[target.node].name}/${target.path}`;
  for (const name of [...names].sort()) {
    const { channels, samplers } = clips.get(name);
    hash.update(JSON.stringify([name, channels.length]));
    for (const channel of [...channels].sort((a, b) => channelKey(a).localeCompare(channelKey(b), 'en'))) {
      const { input, output, interpolation = 'LINEAR' } = samplers[channel.sampler];
      hash.update(JSON.stringify([channelKey(channel), interpolation]));
      for (const index of [input, output]) {
        const { bufferView, byteOffset = 0, ...accessor } = gltf.accessors[index];
        const components = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
        assert.ok(components && accessor.componentType === 5126 && !accessor.sparse);
        const { byteOffset: viewOffset = 0, byteStride = components * 4 } = gltf.bufferViews[bufferView];
        hash.update(JSON.stringify(accessor, Object.keys(accessor).sort()));
        for (let i = 0; i < accessor.count; i++) {
          const start = binStart + viewOffset + byteOffset + i * byteStride;
          hash.update(asset.subarray(start, start + components * 4));
        }
      }
    }
  }
  return hash.digest('hex');
}

function segmentDistance(p1, p2, p3, p4) {
  const d1 = p2.clone().sub(p1);
  const d2 = p4.clone().sub(p3);
  const r = p1.clone().sub(p3);
  const a = d1.lengthSq();
  const e = d2.lengthSq();
  const f = d2.dot(r);
  const eps = 1e-12;
  let s;
  let t;
  if (a <= eps && e <= eps) return r.length();
  if (a <= eps) {
    s = 0;
    t = e > eps ? Math.max(0, Math.min(1, f / e)) : 0;
  } else {
    const c = d1.dot(r);
    if (e <= eps) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1.dot(d2);
      const denom = a * e - b * b;
      s = denom > eps ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }
  return p1.clone().addScaledVector(d1, s).distanceTo(p3.clone().addScaledVector(d2, t));
}

// Signed bend from the A-C line via a parent frame forward axis, counted
// only near straight (deviation <= 35 deg). Mirrors the Python checker.
function signedBend(clip, time, aName, mName, bName, parentName, flexWhenPositive) {
  const a = jointPosition(clip, time, aName);
  const m = jointPosition(clip, time, mName);
  const b = jointPosition(clip, time, bName);
  const va = a.clone().sub(m);
  const vb = b.clone().sub(m);
  const deviation = 180 - va.angleTo(vb) * 180 / Math.PI;
  const line = b.clone().sub(a);
  const denom = Math.max(line.lengthSq(), 1e-12);
  const t = Math.max(0, Math.min(1, m.clone().sub(a).dot(line) / denom));
  const offset = m.clone().sub(a.clone().addScaledVector(line, t));
  const forward = new Vector3().setFromMatrixColumn(nodeWorldMatrix(clip, time, parentName), 2).negate();
  let side = offset.dot(forward);
  if (!flexWhenPositive) side = -side;
  const seg = Math.max(Math.min(va.length(), vb.length()), 1e-9);
  const signed = Math.asin(Math.max(-1, Math.min(1, side / seg))) * 180 / Math.PI;
  return { signed, deviation };
}

const RADII = { Pelvis: .150, Spine: .155, Chest: .160, ElbowR: .050, HandR: .040, ElbowL: .050, HandL: .040 };
const keyTimes = (clip) => floats(clip.samplers[0].input, 1);
const median = (values) => {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

test('all 90 clips are present and target durations are unchanged', () => {
  assert.equal(gltf.animations.length, 90);
  assert.equal(clips.size, 90);
  for (const name of TARGETS) {
    const clip = clips.get(name);
    assert.ok(clip, `${name} missing`);
    assert.ok(Math.abs(clipDuration(clip) - EXPECTED_DURATION[name]) < 1e-6,
      `${name} duration ${clipDuration(clip)}`);
  }
});

test('protected player clips retain byte-identical animation data', () => {
  // Baselines for Melee_Precision_*, Melee_Weighted_*, and active paired stealth clips
  // updated at v3.2.0 (player rig joint-break & 60fps fluidity polish).
  const groups = [
    [[...clips.keys()].filter((n) => n.startsWith('Melee_Precision_')),
      'cdb3d49c111a1fbb3efa254fb7aeb5a1bc2730873a47e49884c8ad68716c14ad'],
    [[...clips.keys()].filter((n) => (n.startsWith('StealthKill_') || n.startsWith('StealthVictim_')) && !n.endsWith('_Chokeslam') && !n.includes('_Powerbomb') && !n.includes('_Piledriver')),
      '5536e7e31d7d615e636fa91615c2bede9a724aa67e45ad1b5c921191c0000851'],
    [[...clips.keys()].filter((n) => n.startsWith('Sneak')),
      'dc1f0741ab0c5f9360f53c306c7f1e4627bebfba216d52267eb257617d58a420'],
    [['RifleAim', 'RifleAimMove', 'BanditRifleAim', 'BanditRifleAimMove'],
      '6f98e66ab928cf02e86696fe26308f474a4ff1802474d522bb24fc4a043cd282'],
    [['HurtHoriz', 'HurtDiag', 'HurtCrush'],
      '5f6829f56aac0b78a76b9825189f6e82af066a22732f7502c861bf8d141294a8'],
    [[...clips.keys()].filter((n) => n.startsWith('Melee_Weighted_')),
      '0407e35618ce356c06b346650e0be46ef35805a8b604022af6d62101147ed9a2'],
  ];
  for (const [names, expected] of groups) {
    assert.equal(animationHash(names), expected, `${names[0]} group (${names.length} clips)`);
  }
});

test('target clips are keyed at ~60fps with finite data and unit quaternions', () => {
  for (const name of TARGETS) {
    const clip = clips.get(name);
    for (const sampler of clip.samplers) {
      const times = floats(sampler.input, 1);
      for (let i = 1; i < times.length; i++) {
        const gap = times[i] - times[i - 1];
        assert.ok(gap >= .014 && gap <= .0185, `${name} key gap ${gap.toFixed(4)}s at ${i}`);
      }
      const values = floats(sampler.output, sampler.output && gltf.accessors[sampler.output].type === 'VEC4' ? 4 : 3);
      assert.ok(values.every((v) => Number.isFinite(v)), `${name} has non-finite values`);
    }
    for (const channel of clip.channels) {
      if (channel.target.path !== 'rotation') continue;
      const values = floats(clip.samplers[channel.sampler].output, 4);
      for (let i = 0; i < values.length; i += 4) {
        const norm = Math.hypot(values[i], values[i + 1], values[i + 2], values[i + 3]);
        assert.ok(norm >= .99 && norm <= 1.01, `${name} quaternion norm ${norm}`);
      }
    }
  }
});

test('ZombieWalk loop closes without a position pop or seam kink', () => {
  const clip = clips.get('ZombieWalk');
  const duration = clipDuration(clip);
  const count = Math.round(duration * 24);
  const frames = Array.from({ length: count + 1 },
    (_, i) => JOINTS_LOOP.map((joint) => jointPosition(clip, duration * i / count, joint)));
  for (let k = 0; k < JOINTS_LOOP.length; k++) {
    assert.ok(frames[0][k].distanceTo(frames[count][k]) < 1e-4,
      `ZombieWalk/${JOINTS_LOOP[k]} does not close`);
  }
  let seam = 0;
  let inner = 0;
  for (let k = 0; k < JOINTS_LOOP.length; k++) {
    const step = (i) => frames[i + 1][k].distanceTo(frames[i][k]);
    seam = Math.max(seam, Math.abs(step(0) - step(count - 1)));
    for (let i = 1; i < count - 1; i++) inner = Math.max(inner, Math.abs(step(i) - step(i - 1)));
  }
  assert.ok(seam <= inner * 2 + 1e-3, `ZombieWalk seam jump ${seam.toFixed(4)} exceeds ${inner.toFixed(4)}`);
});

test('target clips have no knee/elbow hyperextension near straight', () => {
  for (const name of TARGETS) {
    const clip = clips.get(name);
    for (const t of keyTimes(clip)) {
      for (const side of ['R', 'L']) {
        const knee = signedBend(clip, t, `Hip${side}`, `Knee${side}`, `Ankle${side}`, 'Pelvis', true);
        if (knee.deviation <= 35) {
          assert.ok(knee.signed >= -5, `${name} Knee${side} hyperextended ${(-knee.signed).toFixed(1)}deg at ${t.toFixed(3)}s`);
        }
        const elbow = signedBend(clip, t, `Arm${side}`, `Elbow${side}`, `Hand${side}`, 'Chest', false);
        if (elbow.deviation <= 35) {
          assert.ok(elbow.signed >= -5, `${name} Elbow${side} hyperextended ${(-elbow.signed).toFixed(1)}deg at ${t.toFixed(3)}s`);
        }
      }
    }
  }
});

test('target clips have no deep forearm-torso penetration', () => {
  for (const name of TARGETS) {
    const clip = clips.get(name);
    for (const t of keyTimes(clip)) {
      for (const side of ['L', 'R']) {
        const elbow = jointPosition(clip, t, `Elbow${side}`);
        const hand = jointPosition(clip, t, `Hand${side}`);
        const forearmR = (RADII[`Elbow${side}`] + RADII[`Hand${side}`]) / 2;
        for (const [aName, bName] of [['Pelvis', 'Spine'], ['Spine', 'Chest']]) {
          const torsoR = (RADII[aName] + RADII[bName]) / 2;
          const dist = segmentDistance(elbow, hand,
            jointPosition(clip, t, aName), jointPosition(clip, t, bName));
          const depth = torsoR + forearmR - dist;
          assert.ok(depth <= .04, `${name} forearm${side} penetrates ${aName}-${bName} by ${depth.toFixed(3)}m at ${t.toFixed(3)}s`);
        }
      }
    }
  }
});

test('ZombieWalk grounds the soles and keeps stance velocity steady', () => {
  const clip = clips.get('ZombieWalk');
  const duration = clipDuration(clip);
  const times = keyTimes(clip);
  let planted = 0;
  for (const t of times) {
    const soles = [soleHeight(clip, t, 'L'), soleHeight(clip, t, 'R')];
    for (const sole of soles) assert.ok(sole > -.02, `ZombieWalk sole sinks to ${sole.toFixed(3)}m at ${t.toFixed(3)}s`);
    if (Math.min(...soles) <= .035) planted++;
  }
  assert.ok(planted / times.length >= .9, `ZombieWalk planted fraction ${planted / times.length}`);
  // Stance slip: per-run deviation from constant horizontal velocity.
  const dt = duration / (times.length - 1);
  for (const side of ['L', 'R']) {
    const ankles = times.map((t) => jointPosition(clip, t, `Ankle${side}`));
    const restY = jointPosition(EMPTY_CLIP, 0, `Ankle${side}`).y;
    const plantedY = restY + .035;
    const stance = [];
    for (let i = 0; i + 1 < ankles.length; i++) {
      const vy = Math.abs(ankles[i + 1].y - ankles[i].y) / dt;
      const vz = (ankles[i + 1].z - ankles[i].z) / dt;
      stance.push(ankles[i].y < plantedY && ankles[i + 1].y < plantedY && vy < .35 && vz > .05);
    }
    const runs = [];
    let start = null;
    for (let k = 0; k <= stance.length; k++) {
      const active = k < stance.length && stance[k];
      if (active && start === null) start = k;
      else if (!active && start !== null) {
        runs.push([start, k]);
        start = null;
      }
    }
    for (const [a, b] of runs) {
      const [a2, b2] = b - a >= 5 ? [a + 1, b - 1] : [a, b];
      if (b2 - a2 < 2) continue;
      const vels = [];
      for (let i = a2; i < b2; i++) {
        vels.push([(ankles[i + 1].x - ankles[i].x) / dt, (ankles[i + 1].z - ankles[i].z) / dt]);
      }
      const med = [median(vels.map((v) => v[0])), median(vels.map((v) => v[1]))];
      const std = Math.sqrt(vels.reduce((sum, v) => sum + (v[0] - med[0]) ** 2 + (v[1] - med[1]) ** 2, 0) / vels.length);
      assert.ok(std <= .15, `ZombieWalk Ankle${side} stance slip std ${std.toFixed(3)} m/s`);
    }
  }
});

test('attack clips return exactly to their start pose', () => {
  for (const name of ['ZombieAttack', 'HumanAttack']) {
    const clip = clips.get(name);
    const duration = clipDuration(clip);
    for (const joint of JOINTS_LOOP) {
      const gap = jointPosition(clip, 0, joint).distanceTo(jointPosition(clip, duration, joint));
      // HumanAttack's authored ends differ by ~8mm (Pelvis); 2cm still
      // catches any polish-induced pose drift at the handoff.
      assert.ok(gap < .02, `${name}/${joint} start-end gap ${gap.toFixed(4)}m`);
    }
  }
});

test('v3.2.0 polished player locomotion and weighted/precision-bat melee clips stay 60fps and free of joint breaks', () => {
  const playerClips = [
    'Idle', 'Walk', 'Run', 'Crouch', 'GunAim', 'GunAimMove',
    'Melee_Precision_bat_0', 'Melee_Precision_bat_1', 'Melee_Precision_bat_2',
    'Melee_Weighted_bat_0', 'Melee_Weighted_bat_1', 'Melee_Weighted_bat_2',
    'Melee_Weighted_hammer_0', 'Melee_Weighted_hammer_1', 'Melee_Weighted_hammer_2',
    'Melee_Weighted_stick_0', 'Melee_Weighted_stick_1', 'Melee_Weighted_stick_2',
  ];
  for (const name of playerClips) {
    const clip = clips.get(name);
    assert.ok(clip, `${name} missing`);
    const times = keyTimes(clip);
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      assert.ok(gap >= .014 && gap <= .019, `${name} key gap ${gap.toFixed(4)}s at ${i}`);
    }
    for (const t of times) {
      for (const side of ['R', 'L']) {
        const elbow = signedBend(clip, t, `Arm${side}`, `Elbow${side}`, `Hand${side}`, 'Chest', false);
        if (elbow.deviation <= 35) {
          assert.ok(elbow.signed >= -3.0, `${name} Elbow${side} hyperext ${(-elbow.signed).toFixed(1)} deg at ${t.toFixed(3)}s`);
        }
        const ePos = jointPosition(clip, t, `Elbow${side}`);
        const hPos = jointPosition(clip, t, `Hand${side}`);
        const armR = (RADII[`Elbow${side}`] + RADII[`Hand${side}`]) / 2;
        for (const [a, b] of [['Pelvis', 'Spine'], ['Spine', 'Chest']]) {
          const dist = segmentDistance(ePos, hPos, jointPosition(clip, t, a), jointPosition(clip, t, b));
          const pen = (RADII[a] + RADII[b]) / 2 + armR - dist;
          assert.ok(pen < .035, `${name} Elbow${side}-Hand${side} x ${a}-${b} pen=${pen.toFixed(3)}m at ${t.toFixed(3)}s`);
        }
      }
    }
  }
});
