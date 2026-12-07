import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from '../../zombie-tps/vendor/three.module.min.js';
import { PIPE_RIFLE_GRIP_OFFSET } from '../js/pipe_gun_visuals.mjs';
import { STEALTH_FINISHES } from '../js/stealth_finish.mjs';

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

function jointYaw(matrix) {
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(matrix));
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}

const EMPTY_CLIP = { channels: [], samplers: [] };
const restWorld = new Map();
const restMatrix = (name) => {
  if (!restWorld.has(name)) restWorld.set(name, nodeWorldMatrix(EMPTY_CLIP, 0, name));
  return restWorld.get(name);
};

// A rigid point of the boot, given in rest world space, rides the ankle joint.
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
const soleHeights = (clip, time) => ['L', 'R'].flatMap((side) => [
  bootPoint(clip, time, side, toeRest(side)).y,
  bootPoint(clip, time, side, heelRest(side)).y,
]);

const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
const clipDuration = (clip) => Math.max(...clip.samplers.map(({ input }) => gltf.accessors[input].max[0]));
const jointPosition = (clip, time, name) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, name));
const range = (values) => Math.max(...values) - Math.min(...values);
const RIFLE_CLIPS = ['RifleAim', 'RifleAimMove'];
const BANDIT_RIFLE_CLIPS = RIFLE_CLIPS.map((name) => 'Bandit' + name);
const SNEAK_CLIPS = ['SneakIdle_0', 'SneakMove_0', 'SneakIdle_1', 'SneakMove_1', 'SneakIdle_2', 'SneakMove_2'];
const PAIN_TEMPLATES = [
  'Pain_HeadHoldProne', 'Pain_HeadHoldSupine', 'Pain_RapidSupine',
  'Pain_RollAfterRapid', 'Pain_RollProne', 'Pain_RollSupine',
];
const LOOPING = ['Idle', 'Walk', 'Run', 'Crouch', 'Prone', 'GunAim', 'GunAimMove', 'ZombieWalk', 'PainHold',
  ...RIFLE_CLIPS, ...BANDIT_RIFLE_CLIPS, ...SNEAK_CLIPS];
const JOINTS_LOOP = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR', 'ElbowL', 'ElbowR'];

function animationHash(names, prefix = '') {
  const hash = createHash('sha256');
  const channelKey = ({ target }) => `${gltf.nodes[target.node].name}/${target.path}`;
  for (const name of [...names].sort()) {
    const { channels, samplers } = clips.get(prefix + name);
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

test('the 36 original clips retain byte-identical animation data', () => {
  // The tag-move pairs were appended on top of this baseline (the German pair
  // is already part of it).
  const original = [...clips.keys()].filter((name) => !RIFLE_CLIPS.includes(name)
    && !BANDIT_RIFLE_CLIPS.includes(name) && !/^(Melee_(Weighted|Precision)_|Hurt(Horiz|Diag|Crush)$)/.test(name)
    && !PAIRED_MOVES.some((move) => name === move.clip || name === move.victimClip)
    && !LEGACY_PAIRS.flat().includes(name) && !SNEAK_CLIPS.includes(name) && !PAIN_TEMPLATES.includes(name));
  assert.equal(original.length, 36);
  // Baseline updated at v3.2.0 (player locomotion/melee/reaction 60fps & joint-break polish).
  assert.equal(animationHash(original), '2584f6aec10ff2c11cd821b8fd0998e02871ab5e278fa102545211817e3e1342');
});

test('the Bandit pair retains the original RifleAim sampler data under new names', () => {
  // Compare using the original names from 63f73110, excluding the rename from the hash.
  assert.equal(animationHash(RIFLE_CLIPS, 'Bandit'), '5a3d3020834bc80b9742d34c8dc1f5ef3096964944a9064ad5f3bb1ceb127445');
});

test('the military rifle pair holds both prop contacts through the baked cycle', () => {
  const prop = readFileSync(new URL('../assets/models/pipe_guns.glb', import.meta.url));
  const propDoc = JSON.parse(prop.toString('utf8', 20, 20 + prop.readUInt32LE(12)));
  const muzzle = new Vector3(...propDoc.nodes.find(({ name }) => name === 'Muzzle_Rifle').translation);
  const chestRest = restMatrix('Chest').clone().invert();
  const headRest = restMatrix('Head').clone().invert();
  for (const name of RIFLE_CLIPS) {
    const clip = clips.get(name);
    const duration = clipDuration(clip);
    const samples = Math.ceil(duration * 48); // Include between-key samples.
    for (let i = 0; i <= samples; i++) {
      const t = duration * i / samples;
      const at = (joint) => jointPosition(clip, t, joint);
      const label = `${name} at ${t.toFixed(3)}s`;
      const grip = at('GunGrip').add(new Vector3(...PIPE_RIFLE_GRIP_OFFSET));
      const chest = nodeWorldMatrix(clip, t, 'Chest').multiply(chestRest);
      const forward = new Vector3(0, 0, -1).transformDirection(chest);
      const yaw = Math.atan2(forward.x, -forward.z) * 180 / Math.PI;
      assert.ok(yaw >= 25 && yaw <= 32, `${label}: torso yaw ${yaw}°`);
      const head = nodeWorldMatrix(clip, t, 'Head').multiply(headRest);
      const gaze = new Vector3(0, 0, -1).transformDirection(head);
      const up = new Vector3(0, 1, 0).transformDirection(head);
      const roll = Math.atan2(up.x, up.y) * 180 / Math.PI;
      assert.ok(roll >= 10 && roll <= 14 && Math.abs(gaze.x) < .02 && gaze.y < 0, `${label}: head tilt`);
      const barrel = grip.y + muzzle.y;
      assert.ok(barrel >= 1.38 && barrel <= 1.44, `${label}: barrel height ${barrel}m`);
      const shoulder = at('ArmR');
      const pocket = new Vector3(-.078, -.060, -.085).applyMatrix4(new Matrix4().extractRotation(chest)).add(shoulder);
      const butt = grip.clone().add(new Vector3(0, -.039, .341));
      assert.ok(butt.distanceTo(pocket) < .04 && butt.z < shoulder.z, `${label}: butt misses front shoulder pocket`);
      const right = at('HandR');
      assert.ok(right.distanceTo(grip) < .04 && at('ElbowR').y < shoulder.y, `${label}: right grip/elbow`);
      const left = at('HandL');
      assert.ok(left.z < right.z - .19, `${label}: left hand does not reach in front of the grip`);
      const local = left.clone().sub(grip);
      const underside = new Vector3(Math.max(-.024, Math.min(local.x, .024)), .002,
        Math.max(-.410, Math.min(local.z, -.223)));
      assert.ok(local.y < underside.y && local.distanceTo(underside) < .04,
        `${label}: left wrist is not under the wood (${local.toArray()})`);
    }
  }
  const still = clips.get('RifleAim');
  const left = jointPosition(still, 0, 'AnkleL'), right = jointPosition(still, 0, 'AnkleR');
  assert.ok(right.x - left.x > .41 && right.z - left.z > .32, 'static feet are spaced and staggered');
  for (const height of soleHeights(still, 0)) assert.ok(height >= -.015 && height <= .035, 'static feet are grounded');
  const walk = clips.get('RifleAimMove');
  for (const side of ['L', 'R']) {
    const trace = Array.from({ length: 24 }, (_, i) => jointPosition(walk, clipDuration(walk) * i / 24, `Ankle${side}`));
    assert.ok(range(trace.map(({ z }) => z)) > .23 && range(trace.map(({ y }) => y)) > .075,
      `the ${side} foot lifts and completes a step`);
  }
});

test('looping clips close without a position pop or a velocity kink at the seam', () => {
  for (const name of LOOPING) {
    const clip = clips.get(name);
    const duration = clipDuration(clip);
    const count = Math.round(duration * 24);
    const frames = Array.from({ length: count + 1 },
      (_, i) => JOINTS_LOOP.map((joint) => jointPosition(clip, duration * i / count, joint)));
    for (let k = 0; k < JOINTS_LOOP.length; k++) {
      assert.ok(frames[0][k].distanceTo(frames[count][k]) < 1e-4,
        `${name}/${JOINTS_LOOP[k]} does not close`);
    }
    // The seam usually lands on a foot strike, so it may carry the clip's peak
    // acceleration; it must not be an outlier beyond the other contacts.
    let seam = 0;
    let inner = 0;
    for (let k = 0; k < JOINTS_LOOP.length; k++) {
      const step = (i) => frames[i + 1][k].distanceTo(frames[i][k]);
      seam = Math.max(seam, Math.abs(step(0) - step(count - 1)));
      for (let i = 1; i < count - 1; i++) inner = Math.max(inner, Math.abs(step(i) - step(i - 1)));
    }
    assert.ok(seam <= inner * 2 + 1e-3, `${name} seam jump ${seam.toFixed(4)} exceeds ${inner.toFixed(4)}`);
  }
});

test('walk and run plant the soles and shift the pelvis over the stance leg', () => {
  for (const name of ['Walk', 'Run', 'Crouch']) {
    const clip = clips.get(name);
    const duration = clipDuration(clip);
    let lowest = Infinity;
    let plantedFrames = 0;
    const xs = [];
    for (let i = 0; i < 24; i++) {
      const time = duration * i / 24;
      const soles = soleHeights(clip, time);
      lowest = Math.min(lowest, ...soles);
      if (Math.min(...soles) <= .035) plantedFrames++;
      xs.push(jointPosition(clip, time, 'Pelvis').x);
    }
    assert.ok(lowest > -0.02, `${name} sole sinks to ${lowest.toFixed(3)}`);
    if (name !== 'Run') assert.ok(plantedFrames >= 22, `${name} floats for ${24 - plantedFrames} frames`);
    assert.ok(range(xs) > .025, `${name} pelvis sway ${range(xs).toFixed(3)} too small`);
  }
});

test('walking counter-rotates the chest against the pelvis and keeps the head steady', () => {
  for (const name of ['Walk', 'Run', 'Crouch']) {
    const clip = clips.get(name);
    const duration = clipDuration(clip);
    const pelvis = [];
    const chest = [];
    const head = [];
    for (let i = 0; i < 32; i++) {
      const time = duration * i / 32;
      const p = jointYaw(nodeWorldMatrix(clip, time, 'Pelvis'));
      pelvis.push(p);
      chest.push(jointYaw(nodeWorldMatrix(clip, time, 'Chest')) - p);
      head.push(jointYaw(nodeWorldMatrix(clip, time, 'Head')));
    }
    assert.ok(range(chest) > .04, `${name} chest twist ${range(chest).toFixed(3)} too small`);
    assert.ok(range(head) < range(pelvis) * .5, `${name} head sways ${range(head).toFixed(3)}`);
  }
});

test('running tracks forward with a narrow stance and front-to-back arm drive', () => {
  const clip = clips.get('Run');
  const duration = clipDuration(clip);
  const rightArmDepth = [];
  for (let i = 0; i < 24; i++) {
    const time = duration * i / 24;
    const ankleSpacing = jointPosition(clip, time, 'AnkleR').x - jointPosition(clip, time, 'AnkleL').x;
    assert.ok(ankleSpacing > .12 && ankleSpacing < .19, `ankle spacing ${ankleSpacing.toFixed(3)} m`);
    for (const side of ['L', 'R']) {
      const toe = bootPoint(clip, time, side, toeRest(side));
      const heel = bootPoint(clip, time, side, heelRest(side));
      assert.ok(Math.abs(Math.atan2(toe.x - heel.x, heel.z - toe.z)) < .07, `${side} boot splays outward`);
    }
    rightArmDepth.push(jointPosition(clip, time, 'HandR').z - jointPosition(clip, time, 'Chest').z);
  }
  assert.ok(Math.min(...rightArmDepth) < -.20 && Math.max(...rightArmDepth) > .16);
});

test('knockdown and getup pass through staged poses instead of one linear blend', () => {
  const knockdownClip = clips.get('Knockdown');
  const kd = clipDuration(knockdownClip);
  const kdHead = (phase) => jointPosition(knockdownClip, kd * phase, 'Head').y;
  assert.ok(kdHead(.14) > 1.35, `knockdown should still be upright at the hit (${kdHead(.14).toFixed(2)})`);
  assert.ok(kdHead(.34) < 1.25 && kdHead(.34) > .9, `knees should buckle (${kdHead(.34).toFixed(2)})`);
  assert.ok(kdHead(.50) < .9, `hips should be down (${kdHead(.50).toFixed(2)})`);
  assert.ok(kdHead(.75) < .35 && kdHead(1) < .35, 'should be lying at the end');

  const getupClip = clips.get('Getup');
  const gu = clipDuration(getupClip);
  const guHead = (phase) => jointPosition(getupClip, gu * phase, 'Head').y;
  assert.ok(guHead(0) < .35, 'getup starts on the ground');
  assert.ok(guHead(.54) > .6 && guHead(.54) < 1.3, `mid getup rises (${guHead(.54).toFixed(2)})`);
  assert.ok(guHead(.80) > 1.3, 'getup finishes near standing');
  const idle = clips.get('Idle');
  const start = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR']
    .map((joint) => jointPosition(idle, 0, joint));
  const end = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR']
    .map((joint) => jointPosition(getupClip, gu, joint));
  const gaps = start.map((a, i) => a.distanceTo(end[i]));
  assert.ok(Math.max(...gaps) < .06, `getup does not resolve to Idle (${Math.max(...gaps).toFixed(3)})`);
});

test('each melee family keeps its own weight and arc', () => {
  const gripPath = (clip) => {
    const duration = clipDuration(clip);
    let length = 0;
    let previous = null;
    let peakHeight = -Infinity;
    let peakReach = -Infinity;
    for (let i = 0; i <= 60; i++) {
      const grip = jointPosition(clip, duration * i / 60, 'MeleeGrip');
      if (previous) length += grip.distanceTo(previous);
      previous = grip;
      peakHeight = Math.max(peakHeight, grip.y);
      peakReach = Math.max(peakReach, -grip.z);
    }
    return { length, peakHeight, peakReach };
  };
  const stick = gripPath(clips.get('Melee_stick_0'));
  const bat = gripPath(clips.get('Melee_bat_0'));
  const hammer = gripPath(clips.get('Melee_hammer_0'));
  const thrust = gripPath(clips.get('Melee_katana_2'));
  assert.ok(stick.length > 1.8, `stick swing too small (${stick.length.toFixed(2)})`);
  assert.ok(bat.length > stick.length * 1.15, 'bat should carry more travel than the stick');
  assert.ok(hammer.peakHeight > stick.peakHeight + .25, 'hammer should wind up overhead');
  assert.ok(thrust.peakReach > .7, `katana thrust should reach forward (${thrust.peakReach.toFixed(2)})`);
});

test('blunt attack clips accelerate into contact and keep the lead foot planted through the brake', () => {
  for (const weapon of ['stick', 'bat', 'hammer']) {
    for (let stage = 0; stage < 3; stage++) {
      const name = `Melee_Weighted_${weapon}_${stage}`;
      const clip = clips.get(name);
      assert.ok(clip, name);
      assertClipTiming(name, .75);
      const t = (phase, joint) => jointPosition(clip, clipDuration(clip) * phase, joint);
      const travel = (a, b) => t(a, 'HandR').distanceTo(t(b, 'HandR'));
      assert.ok(travel(.38, .50) > travel(.59, .71) * 1.35, `${name}: acceleration/brake`);
      const lead = (stage === 1 || (weapon === 'hammer' && stage === 2)) ? 'AnkleR' : 'AnkleL';
      assert.ok(t(.42, lead).distanceTo(t(.71, lead)) < .03, `${name}: plant`);
      assert.ok(t(.26, 'Pelvis').distanceTo(t(.50, 'Pelvis')) > .14, `${name}: weight transfer`);
    }
  }
});

test('the starting stick swing draws the arm back, reaches forward and crosses the body', () => {
  const clip = clips.get('Melee_stick_0');
  const time = (phase) => clipDuration(clip) * phase;
  const wrist = (phase) => jointPosition(clip, time(phase), 'HandR');
  assert.ok(wrist(.20).z > .10, 'the windup draws the wrist behind the body');
  assert.ok(wrist(.50).z < -.49, 'the contact pose reaches forward');
  assert.ok(wrist(.79).x < -.22, 'the follow-through carries the wrist across the centerline');
  const upperArm = (phase) => {
    const t = time(phase);
    const chestInverse = nodeWorldMatrix(clip, t, 'Chest').invert();
    return jointPosition(clip, t, 'ElbowR').applyMatrix4(chestInverse)
      .sub(jointPosition(clip, t, 'ArmR').applyMatrix4(chestInverse));
  };
  assert.ok(upperArm(.20).angleTo(upperArm(.79)) > 1.4, 'the arm swings relative to the chest');
  const idleWrist = jointPosition(clips.get('Idle'), 0, 'HandR');
  assert.ok(wrist(0).distanceTo(idleWrist) < .01 && wrist(1).distanceTo(idleWrist) < .01);
});

test('survivor, distant survivor and armor share a single 512-pixel atlas and skeleton', () => {
  assert.equal(gltf.materials.length, 1);
  assert.equal(gltf.skins.length, 1);
  assert.equal(gltf.images.length, 1);
  const { bufferView } = gltf.images[0];
  const image = binStart + gltf.bufferViews[bufferView].byteOffset;
  assert.equal(asset.toString('ascii', image + 12, image + 16), 'IHDR');
  assert.equal(asset.readUInt32BE(image + 16), 512);
  assert.equal(asset.readUInt32BE(image + 20), 512);

  const vertices = {};
  for (const name of ['SurvivorNear', 'SurvivorFar', 'SurvivorArmor']) {
    const node = gltf.nodes[byName.get(name)];
    assert.equal(node.skin, 0, name);
    const { primitives } = gltf.meshes[node.mesh];
    assert.equal(primitives.length, 1, name);
    const [{ material, attributes: { POSITION } }] = primitives;
    assert.equal(material, 0, name);
    vertices[name] = gltf.accessors[POSITION].count;
  }
  assert.ok(vertices.SurvivorNear >= 3500 && vertices.SurvivorNear <= 6000);
  assert.ok(vertices.SurvivorFar < vertices.SurvivorNear * .45);
  assert.ok(vertices.SurvivorArmor < 1600);
});

test('the baked hand sockets inherit right-hand motion with no weapon-specific animated offset', () => {
  const names = ['MeleeGrip', 'GunGrip'];
  const indices = names.map((name) => byName.get(name));
  for (const index of indices) {
    assert.equal(parent.get(index), byName.get('HandR'));
    const joint = gltf.nodes[index];
    assert.ok(Math.hypot(...joint.translation) < .08);
    assert.equal(joint.rotation, undefined);
  }
  for (const clip of gltf.animations) {
    assert.ok(clip.channels.every(({ target }) => !indices.includes(target.node)
      || ((clip.name.startsWith('Melee_Precision_') || clip.name.startsWith('Sneak') || /^Hurt(Horiz|Diag|Crush)$/.test(clip.name)
        || /^Stealth(Kill|Victim)_(Choke|Skull|Throat)Pair$/.test(clip.name))
        && target.node === indices[0] && target.path === 'rotation')), clip.name);
  }

  const swing = gltf.animations.find(({ name }) => name === 'Melee_stick_0');
  const duration = Math.max(...swing.samplers.map(({ input }) => gltf.accessors[input].max[0]));
  const windup = nodeWorldMatrix(swing, duration * .27, 'MeleeGrip');
  const contact = nodeWorldMatrix(swing, duration * .51, 'MeleeGrip');
  const center = (matrix) => new Vector3().setFromMatrixPosition(matrix);
  const tip = (matrix) => new Vector3(0, 0, -.65).applyMatrix4(matrix);
  assert.ok(center(windup).distanceTo(center(contact)) > .24);
  assert.ok(tip(windup).distanceTo(tip(contact)) > .55);
});

test('precision sword keeps its left hand on the pommel at all 60 Hz keys', () => {
 for(let k=0;k<3;k++){
  const c=clips.get(`Melee_Precision_katana_${k}`);
  const grip=c.channels.find(x=>x.target.node===byName.get('MeleeGrip'));
  assert.equal(gltf.accessors[c.samplers[grip.sampler].input].count,25);
  for(let i=0;i<=24;i++){
    const t=i/60, gripM=nodeWorldMatrix(c,t,'MeleeGrip');
    // Offhand palm contact: hilt point 0.145 m up the weapon axis from the
    // grip bone, matched to the left palm's offset inside HandL.
    const hilt=new Vector3(0,0,.145).applyMatrix4(gripM);
    const palm=new Vector3(-.005,-.052,-.043).applyMatrix4(nodeWorldMatrix(c,t,'HandL'));
    const error=hilt.distanceTo(palm);
    assert.ok(error<.002,`stage ${k} frame ${i}: ${error}m`);
  }
 }
});

test('a stationary stance keeps lower hips and head even at the first animation key', () => {
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  const position = (clip, name, time = 0) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clips.get(clip), time, name));
  const stand = position('Idle', 'Head');
  const crouch = position('Crouch', 'Head');
  const prone = position('Prone', 'Head');
  assert.ok(stand.y - crouch.y > .2);
  assert.ok(prone.y > .15 && prone.y < .45);
  assert.ok(Math.abs(position('Prone', 'Pelvis').z) < .15);
  assert.ok(position('Prone', 'AnkleL').z - prone.z > 1.15);
  assert.ok(position('GunAimMove', 'AnkleL', .25).distanceTo(position('GunAimMove', 'AnkleL', .75)) > .2);
});

test('lying poses (PainHold and end of Knockdown) stay grounded without floating or sinking', () => {
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  const joints = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR'].filter((n) => byName.has(n));
  const checkPose = (clipName, time, maxMinY = 0.16) => {
    const clip = clips.get(clipName);
    assert.ok(clip, `missing clip ${clipName}`);
    const ys = joints.map((n) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, n)).y);
    const minY = Math.min(...ys);
    const hipsY = new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, 'Pelvis')).y;
    assert.ok(minY >= -0.03 && minY <= maxMinY, `${clipName}@${time}: minY=${minY.toFixed(3)} out of [-0.03, ${maxMinY}]`);
    assert.ok(hipsY <= 0.30, `${clipName}@${time}: Pelvis y=${hipsY.toFixed(3)} > 0.30`);
  };
  checkPose('PainHold', 0, 0.12);
  for (const t of [0.3, 0.6, 0.9]) checkPose('PainHold', t, 0.16);
  const kd = clips.get('Knockdown');
  const kdDur = Math.max(...kd.samplers.map(({ input }) => gltf.accessors[input].max[0]));
  checkPose('Knockdown', kdDur, 0.12);
});

test('ground reactions hand off the same pose and carry weight through asymmetric contacts', () => {
  const sample = (clip, phase, joint) => jointPosition(clips.get(clip), clipDuration(clips.get(clip)) * phase, joint);
  for (const joint of JOINTS_LOOP) {
    const landed = sample('Knockdown', 1, joint);
    assert.ok(landed.distanceTo(sample('PainHold', 0, joint)) < 1e-4, `pain handoff: ${joint}`);
    assert.ok(landed.distanceTo(sample('Getup', 0, joint)) < 1e-4, `getup handoff: ${joint}`);
  }
  for (let i = 35; i <= 100; i++) {
    const pelvis = (phase) => sample('Knockdown', phase, 'Pelvis').y;
    assert.ok(pelvis(i / 100) <= pelvis((i - 1) / 100) + .002, `pelvis rebounds at ${i}%`);
  }
  const hold = (phase, joint) => sample('PainHold', phase, joint);
  assert.ok(hold(.34, 'Chest').y > hold(0, 'Chest').y + .004);
  assert.ok(hold(.40, 'HandR').distanceTo(hold(0, 'HandR')) < .005);
  assert.ok(hold(.40, 'AnkleL').distanceTo(hold(0, 'AnkleL')) < .04);
  const rise = (phase, joint) => sample('Getup', phase, joint);
  assert.ok(rise(.17, 'HandR').distanceTo(rise(.34, 'HandR')) < .03, 'right palm anchors the roll');
  assert.ok(rise(.54, 'KneeR').y < rise(.54, 'KneeL').y - .22, 'rise passes through a half-kneel');
});

function assertClipTiming(name, duration) {
  const clip = clips.get(name);
  assert.ok(clip, name);
  assert.ok(clip.samplers.length > 0, name);
  for (const { input } of clip.samplers) {
    const frames = floats(input, 1);
    assert.equal(frames[0], 0, name);
    assert.ok(Math.abs(frames.at(-1) - duration) < 1e-6, `${name} lasts ${frames.at(-1)} seconds`);
    assert.ok(frames.slice(1).every((t, i) => t > frames[i]), name);
  }
}

test('the five reaction clips keep their exact timing', () => {
  const seconds = { HurtLight: .35, HurtHeavy: .55, Knockdown: .75, PainHold: 1.2, Getup: .75 };
  for (const [name, duration] of Object.entries(seconds)) assertClipTiming(name, duration);
});

const STEALTH = {
  StealthKill_Backstab: [.90, .45],
  StealthKill_Throat: [.92, .46],
  StealthKill_Choke: [1.05, .55],
  StealthKill_Sweep: [.95, .54],
  StealthKill_Skull: [.95, .48],
  StealthKill_Iai: [.88, .42],
};

const GERMAN = ['StealthKill_German', 'StealthVictim_German'];
const GERMAN_FRAMES = 40;
const GERMAN_HIT_FRAME = 25;
// Paired-clip set baked on top of the original clips. The five finishes that are
// currently selectable, plus the legacy headlock pair that is still in the GLB
// (kept byte-identical, no longer reachable from the finish table).
const PAIRED_MOVES = [
  'choke', 'skull', 'throat', 'german', 'german_hold', 'chokeslam',
  'powerbomb_slam', 'powerbomb_release',
  'piledriver_prone', 'piledriver_supine', 'piledriver_prone_pain', 'piledriver_supine_pain',
].map((id) => STEALTH_FINISHES[id]);
const LEGACY_PAIRS = [['StealthKill_Headlock', 'StealthVictim_Headlock']];

test('German variants preserve the source pair trajectory through release or bridge', () => {
  // Source measurements: B minus A, with the same scale and axes applied to both.
  const cases = [
    ['GermanRelease', 86, [[0, -.020, -.440, .026], [44, -.013, -.338, .426], [64, -.425, 1.341, .467], [80, -.632, 1.110, .056]]],
    ['GermanHold', 80, [[0, -.090, -.550, .026], [44, -.083, -.142, .568], [64, -.131, .676, -.123], [80, -.144, .540, -.075]]],
  ];
  for (const [move, sourceEnd, samples] of cases) {
    const a = clips.get(`StealthKill_${move}`), b = clips.get(`StealthVictim_${move}`);
    assert.ok(a && b, `${move} requires a distinct pair`);
    assertClipTiming(a.name, 98 / 24);
    assertClipTiming(b.name, 98 / 24);
    const moveDef = PAIRED_MOVES.find((move) => move.clip === a.name);
    const end = jointPosition(b, moveDef.duration, 'Pelvis');
    assert.ok(Math.abs(end.x - moveDef.pairedPose.x) < .001 && Math.abs(end.z - moveDef.pairedPose.z) < .001,
      'the gameplay corpse anchor must be the GLB landing point');
    for (const [frame, x, depth, height] of samples) {
      const t = frame / 24;
      const relative = jointPosition(b, t, 'Pelvis').sub(jointPosition(a, t, 'Pelvis'));
      assert.ok(relative.distanceTo(new Vector3(-x, height, depth).multiplyScalar(.91)) < .045,
        `${move} source F${frame}: got ${relative.toArray()}`);
    }
    const grip = (frame) => {
      const t = frame / 24;
      return Math.max(...['L', 'R'].map((side) => jointPosition(a, t, `Hand${side}`)
        .distanceTo(jointPosition(b, t, 'Pelvis'))));
    };
    assert.ok(grip(46) < .38, `${move} loses the waist in the lift`);
    if (move === 'GermanHold') {
      assert.ok(grip(70) < .42 && grip(80) < .42, 'hold must keep the grip after impact');
      const t = sourceEnd / 24;
      assert.ok(jointPosition(a, t, 'Pelvis').y > jointPosition(a, t, 'Head').y + .22, 'bridge silhouette');
    } else {
      assert.ok(grip(60) > .65, 'release must open before impact');
    }
  }
});

test('the three new paired finishes share an origin and land on their corpse anchor', () => {
  for (const id of ['choke', 'skull', 'throat']) {
    const move = STEALTH_FINISHES[id];
    const a = clips.get(move.clip), b = clips.get(move.victimClip);
    assert.ok(a && b, `${id}: pair missing`);
    assertClipTiming(a.name, move.duration);
    assertClipTiming(b.name, move.duration);
    // 両クリップとも原点＝Idle の骨盤位置から始まり、共通座標で組んでいる
    for (const name of ['Pelvis', 'Head']) {
      const gap = jointPosition(a, 0, name).distanceTo(jointPosition(b, 0, name));
      assert.ok(gap > .25, `${id}/${name}: the two bodies start apart (${gap.toFixed(3)} m)`);
    }
    // 終端の受け手骨盤 = ゲーム側が死体を置く pairedPose
    const end = jointPosition(b, move.duration, 'Pelvis');
    assert.ok(Math.abs(end.x - move.pairedPose.x) < .001 && Math.abs(end.z - move.pairedPose.z) < .001,
      `${id}: corpse anchor ${end.x.toFixed(3)},${end.z.toFixed(3)} vs ${move.pairedPose.x},${move.pairedPose.z}`);
    // 組み付いて保持する技は頭が食い込まないこと（頭蓋中心 0.20m 以上）。
    // throat は斬撃の瞬間だけ意図的に密着させる技なので対象外。
    if (id !== 'throat') {
      const skull = (clip, t) => {
        const head = nodeWorldMatrix(clip, t, 'Head');
        return new Vector3(0, 0, .105).applyMatrix4(head);
      };
      let closest = Infinity, at = 0;
      const from = id === 'choke' ? .26 : .18;
      for (let i = 0; i <= 24; i++) {
        const t = move.duration * (from + (move.hitAt - from) * i / 24);
        const d = skull(a, t).distanceTo(skull(b, t));
        if (d < closest) { closest = d; at = t; }
      }
      assert.ok(closest > .20, `${id}: heads overlap (${closest.toFixed(3)} m at ${at.toFixed(2)} s)`);
    }
  }
});

test('survivor fits the 96-clip and 19-joint budget', () => {
  assert.ok(asset.length <= 3_000_000, `survivor.glb: ${asset.length} bytes`);
  assert.equal(gltf.animations.length, 58 + 2 * (PAIRED_MOVES.length + LEGACY_PAIRS.length) + SNEAK_CLIPS.length + PAIN_TEMPLATES.length);
  assert.equal(clips.size, gltf.animations.length);
  assert.equal(gltf.skins[0].joints.length, 19);
  assert.deepEqual([...clips.keys()].filter((name) => name.startsWith('StealthKill_')).sort(),
    [...Object.keys(STEALTH), GERMAN[0], ...LEGACY_PAIRS.map(([clip]) => clip),
      ...PAIRED_MOVES.map((move) => move.clip)].sort());
  const sockets = ['MeleeGrip', 'GunGrip'].map((name) => byName.get(name));
  for (const [name, duration] of [...Object.entries(STEALTH).map(([name, [duration]]) => [name, duration]),
    ...GERMAN.map((name) => [name, GERMAN_FRAMES / 24]),
    ...LEGACY_PAIRS.map(([clip]) => [clip, GERMAN_FRAMES / 24]),
    ...LEGACY_PAIRS.map(([, clip]) => [clip, GERMAN_FRAMES / 24]),
    ...PAIRED_MOVES.flatMap((move) => [[move.clip, move.duration], [move.victimClip, move.duration]])]) {
    assertClipTiming(name, duration);
    // 新3技のペアは、武器を持たない技でも MeleeGrip を手首角度に固定するため
    // rotation だけをキーする（並進・スケールはキーしない）。
    const gripOnly = /^Stealth(Kill|Victim)_(Choke|Skull|Throat)Pair$/.test(name);
    assert.ok(clips.get(name).channels.every(({ target }) => !sockets.includes(target.node)
      || (gripOnly && target.node === sockets[0] && target.path === 'rotation')), name);
  }
});

test('the six sneak-evolution clips are keyed at 60 Hz', () => {
  const expected = {
    SneakIdle_0: [1.8, 109], SneakMove_0: [41 / 60, 42],
    SneakIdle_1: [1.6, 97], SneakMove_1: [37 / 60, 38],
    SneakIdle_2: [1.4, 85], SneakMove_2: [34 / 60, 35],
  };
  for (const name of SNEAK_CLIPS) {
    const clip = clips.get(name);
    assert.ok(clip, `${name}: missing`);
    const [duration, keys] = expected[name];
    assert.ok(Math.abs(clipDuration(clip) - duration) < 1e-6, `${name}: duration`);
    const dense = clip.samplers.map(({ input }) => gltf.accessors[input])
      .find((accessor) => accessor.count === keys);
    assert.ok(dense, `${name}: 60 Hz sampler`);
    const times = floats(gltf.accessors.indexOf(dense), 1);
    for (let i = 1; i < times.length; i++) {
      assert.ok(Math.abs(times[i] - times[i - 1] - 1 / 60) < 1e-5, `${name}: key ${i} spacing`);
    }
  }
});

test('stealth clips have distinct wrist paths and hit silhouettes, ground contact and an Idle handoff', () => {
  const hitJoints = ['Head', 'HandL', 'MeleeGrip', 'ElbowL', 'ElbowR', 'AnkleL', 'AnkleR'];
  const shapes = [];
  for (const [name, [duration, hitPhase]] of Object.entries(STEALTH)) {
    const clip = clips.get(name);
    const at = (phase, joint) => jointPosition(clip, phase * duration, joint);
    for (const joint of [...JOINTS_LOOP, 'MeleeGrip', 'GunGrip']) {
      const idle = jointPosition(clips.get('Idle'), 0, joint);
      assert.ok(at(0, joint).distanceTo(idle) < 1e-4, `${name}/${joint} starts outside Idle`);
      assert.ok(at(1, joint).distanceTo(idle) < 1e-4, `${name}/${joint} ends outside Idle`);
    }
    const relative = (phase, joint) => at(phase, joint).sub(at(phase, 'Pelvis'));
    const trail = Array.from({ length: 13 }, (_, i) => relative(i / 12, 'MeleeGrip'));
    const hit = hitJoints.map((joint) => relative(hitPhase, joint));
    for (const other of shapes) {
      const gap = (a, b) => Math.max(...a.map((point, i) => point.distanceTo(b[i])));
      assert.ok(gap(trail, other.trail) > .20, `${name}/${other.name}: coincident wrist paths`);
      assert.ok(gap(hit, other.hit) > .17, `${name}/${other.name}: matching silhouettes at hit`);
    }
    shapes.push({ name, trail, hit });
    for (let i = 0; i <= 96; i++) {
      const ground = Math.min(...soleHeights(clip, duration * i / 96));
      assert.ok(ground >= -.015, `${name} at ${i}/96: sole sinks to ${ground.toFixed(4)}m`);
      assert.ok(ground <= .035, `${name} at ${i}/96: both soles lift (${ground.toFixed(4)}m)`);
    }
  }
});

function nearMeshFloor() {
  const skin = gltf.skins[0];
  const names = skin.joints.map((joint) => gltf.nodes[joint].name);
  const inverses = floats(skin.inverseBindMatrices, 16);
  const bind = names.map((_, i) => new Matrix4().fromArray(inverses, i * 16));
  const mesh = gltf.meshes[gltf.nodes[byName.get('SurvivorNear')].mesh];
  const { POSITION, JOINTS_0, WEIGHTS_0 } = mesh.primitives[0].attributes;
  const positions = floats(POSITION, 3);
  const weights = floats(WEIGHTS_0, 4);
  const { bufferView, byteOffset = 0, componentType } = gltf.accessors[JOINTS_0];
  assert.ok(componentType === 5121 || componentType === 5123);
  const bytes = componentType === 5121 ? 1 : 2;
  const { byteOffset: viewOffset = 0, byteStride = 4 * bytes } = gltf.bufferViews[bufferView];
  const joints = weights.map((_, i) => asset.readUIntLE(
    binStart + viewOffset + byteOffset + Math.floor(i / 4) * byteStride + i % 4 * bytes, bytes,
  ));
  return (clip, time) => {
    const palette = names.map((name, i) => nodeWorldMatrix(clip, time, name).multiply(bind[i]).elements);
    let floor = Infinity;
    // Only the vertical row of linear blend skinning is needed for contact.
    for (let i = 0; i < positions.length / 3; i++) {
      let y = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const m = palette[joints[k]];
        y += weights[k] * (m[1] * positions[3 * i] + m[5] * positions[3 * i + 1] + m[9] * positions[3 * i + 2] + m[13]);
      }
      floor = Math.min(floor, y);
    }
    return floor;
  };
}

test('German pair shares a waist clutch, lifts and rotates backward into the impact', () => {
  const [thrower, victim] = GERMAN.map((name) => clips.get(name));
  const duration = GERMAN_FRAMES / 24;
  assert.equal(clipDuration(thrower), clipDuration(victim));
  const at = (clip, frame, joint) => jointPosition(clip, frame / 24, joint);
  assert.ok(at(victim, 0, 'Pelvis').z < at(thrower, 0, 'Pelvis').z - .35);
  for (const clip of [thrower, victim]) {
    const forward = new Vector3(0, 0, -1).transformDirection(nodeWorldMatrix(clip, 0, 'Chest')
      .multiply(restMatrix('Chest').clone().invert()));
    assert.ok(forward.z < -.95, `${clip.name} does not start facing forward`);
  }
  for (const joint of ['Head', 'Pelvis']) {
    const initial = at(victim, 0, joint);
    const elevated = Array.from({ length: 9 }, (_, i) => at(victim, 13 + i, joint));
    assert.ok(Math.max(...elevated.map((p) => p.y)) - initial.y > (joint === 'Head' ? .16 : .85), `${joint} lift`);
    assert.ok(at(victim, GERMAN_HIT_FRAME, joint).z - initial.z > 1.2, `${joint} rearward travel`);
  }
  for (let frame = 8; frame <= 22; frame += .5) {
    const waist = nodeWorldMatrix(victim, frame / 24, 'Pelvis').multiply(restMatrix('Pelvis').clone().invert());
    const restCenter = jointPosition(EMPTY_CLIP, 0, 'Pelvis');
    for (const [side, sign] of [['R', 1], ['L', -1]]) {
      const anchor = restCenter.clone().add(new Vector3(sign * .12, .135, -.060)).applyMatrix4(waist);
      const gap = at(thrower, frame, `Hand${side}`).distanceTo(anchor);
      assert.ok(gap < .065, `frame ${frame}/${side}: waist gap ${gap.toFixed(3)} m`);
    }
  }
  assert.ok(at(victim, 20, 'AnkleL').y > at(victim, 20, 'Head').y + .65, 'feet pass overhead at the apex');
  const landed = at(victim, GERMAN_FRAMES, 'Pelvis');
  const standing = at(thrower, GERMAN_FRAMES, 'Pelvis');
  assert.ok(Math.abs(landed.z - standing.z - 1.03) < 1e-4, 'backOffset is 1.03 m');
  assert.ok(Math.abs(landed.x - standing.x) < 1e-4, 'victim settles on the common centre line');
  const chest = nodeWorldMatrix(victim, duration, 'Chest').multiply(restMatrix('Chest').clone().invert());
  assert.ok(new Vector3(0, 0, -1).transformDirection(chest).y > .8, 'victim finishes on their back');
});

test('German impact and finish touch the ground and the thrower hands off exactly to Idle', () => {
  const [thrower, victim] = GERMAN.map((name) => clips.get(name));
  const duration = GERMAN_FRAMES / 24;
  const floor = nearMeshFloor();
  for (const clip of [thrower, victim]) {
    for (let frame = 0; frame <= GERMAN_FRAMES; frame += .5) {
      const height = floor(clip, frame / 24);
      assert.ok(height > -.015, `${clip.name} F${frame}: mesh penetrates to ${height.toFixed(3)} m`);
      if (clip === thrower || [0, GERMAN_HIT_FRAME, GERMAN_FRAMES].includes(frame)) {
        assert.ok(height < .025, `${clip.name} F${frame}: no ground contact (${height.toFixed(3)} m)`);
      }
    }
  }
  assert.ok(floor(victim, (GERMAN_HIT_FRAME - 1) / 24) > .12, 'approach precedes contact');
  assert.ok(floor(victim, (GERMAN_HIT_FRAME + 4) / 24) > .04, 'body rebounds after contact');
  for (const index of gltf.skins[0].joints) {
    const { name } = gltf.nodes[index];
    const target = nodeWorldMatrix(clips.get('Idle'), 0, name).elements;
    for (const t of [0, duration]) {
      const actual = nodeWorldMatrix(thrower, t, name).elements;
      assert.ok(actual.every((value, i) => Math.abs(value - target[i]) < 1e-4), `${name} differs from Idle at ${t}s`);
    }
    const end = nodeWorldMatrix(victim, duration, name).elements;
    const hold = nodeWorldMatrix(victim, 38 / 24, name).elements;
    assert.ok(end.every((value, i) => Math.abs(value - hold[i]) < 1e-4), `${name} does not hold the last pose`);
  }
});

test('PowerbombRelease and Piledriver throwers stay grounded after release (no floating)', () => {
  for (const name of ['StealthKill_PowerbombRelease', 'StealthKill_PiledriverProne', 'StealthKill_PiledriverSupine']) {
    const clip = clips.get(name);
    const dur = clipDuration(clip);
    for (let p = 0.65; p <= 1.0; p += 0.05) {
      const ground = Math.min(...soleHeights(clip, dur * p));
      assert.ok(ground >= -0.025 && ground <= 0.035, `${name}@${(p * 100).toFixed(0)}%: sole=${ground.toFixed(4)}m`);
    }
  }
});
