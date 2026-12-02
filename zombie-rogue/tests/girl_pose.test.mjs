import test from 'node:test';
import assert from 'node:assert/strict';
import { GIRL_JOINTS, GIRL_STATES, banditGirlPose } from '../js/girl_pose.mjs';

const pose = (state, t = 0, attack = 0) => banditGirlPose({ state, t, attack });


test('every state poses a finite, complete skeleton', () => {
  for (const state of GIRL_STATES) for (const t of [0, 0.4, 1.7, 5.2]) {
    const p = pose(state, t, 0.4);
    assert.deepEqual(Object.keys(p.bones).sort(), [...GIRL_JOINTS].sort());
    assert.ok(Number.isFinite(p.hipsY));
    for (const [name, rot] of Object.entries(p.bones)) {
      for (const v of [rot.x, rot.y, rot.z]) assert.ok(Number.isFinite(v), `${state}/${name}`);
      assert.ok(Math.abs(rot.x) <= Math.PI && Math.abs(rot.y) <= Math.PI && Math.abs(rot.z) <= Math.PI, name);
    }
  }
});

test('idle keeps both arms down instead of a T-pose', () => {
  const { bones } = pose('idle', 1.2);
  assert.ok(bones.UpperArm_L.x < -1.0, bones.UpperArm_L.x);
  assert.ok(bones.UpperArm_R.x < -1.0, bones.UpperArm_R.x);
  assert.ok(bones.LowerArm_L.z < -0.2 && bones.LowerArm_L.z > -0.9);
  assert.equal(bones.UpperArm_L.order, 'YXZ');
});

test('walk and run swing the legs in opposite phase and the arms counter-swing', () => {
  for (const state of ['walk', 'run']) {
    const a = pose(state, 0.8).bones, b = pose(state, 0.8 + Math.PI).bones;
    assert.ok(a.UpperLeg_L.x * a.UpperLeg_R.x <= 0, state);
    assert.ok(a.UpperLeg_L.x * b.UpperLeg_L.x < 0, state);
    // 腕は基準姿勢（-1.16）からの振れで脚と逆向きに振れる。
    const armLean = (a.UpperArm_L.y - a.UpperArm_R.y);
    const legLean = (a.UpperLeg_L.x - a.UpperLeg_R.x);
    assert.ok(armLean * legLean < 0, `${state} arms counter the legs`);
  }
  const walk = pose('walk', 0.8).bones, run = pose('run', 0.8).bones;
  assert.ok(Math.abs(run.UpperLeg_L.x) > Math.abs(walk.UpperLeg_L.x));
  assert.ok(run.LowerArm_L.z < walk.LowerArm_L.z, '走りは肘を深く曲げる');
});

test('attack winds up, strikes downward and returns', () => {
  const windup = pose('attack', 0, 0.22).bones.UpperArm_R.x;
  const strike = pose('attack', 0, 0.55).bones.UpperArm_R.x;
  const settle = pose('attack', 0, 1).bones.UpperArm_R.x;
  assert.ok(windup > 0.4, `windup ${windup}`);
  assert.ok(strike < -1.3, `strike ${strike}`);
  assert.ok(settle > -1.6 && settle < -1.2, `settle ${settle}`);
  const twist = pose('attack', 0, 0.22).bones.Spine.y;
  const follow = pose('attack', 0, 0.45).bones.Spine.y;
  assert.ok(twist > 0.2 && follow < 0, `${twist} -> ${follow}`);
});

test('malformed input falls back to a stable idle pose', () => {
  const idle = pose('idle', 0);
  for (const bad of [{ state: 'nope', t: NaN }, { state: null, t: Infinity, attack: -3 }, {}, undefined]) {
    const p = banditGirlPose(bad);
    assert.deepEqual(Object.keys(p.bones), Object.keys(idle.bones));
    for (const rot of Object.values(p.bones)) {
      for (const v of [rot.x, rot.y, rot.z]) assert.ok(Number.isFinite(v));
    }
  }
});

test('poses repeat with the walk cycle and are deterministic', () => {
  assert.deepEqual(pose('walk', 0.3), pose('walk', 0.3));
  assert.deepEqual(pose('walk', 0.3 + 2 * Math.PI), pose('walk', 0.3));
  assert.notDeepEqual(pose('walk', 0.3), pose('walk', 0.9));
});

test('hurt, knockdown, pain and getup poses are finite and distinct', () => {
  const states = ['hurt_light', 'hurt_heavy', 'knockdown', 'pain', 'getup'];
  const seen = new Map();
  for (const state of states) {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      const pose = banditGirlPose({ state, t: 1.2, progress: p });
      for (const [name, rot] of Object.entries(pose.bones)) {
        assert.ok(Number.isFinite(rot.x) && Number.isFinite(rot.y) && Number.isFinite(rot.z), `${state}/${name}`);
      }
      assert.ok(Number.isFinite(pose.hipsY), `${state} hipsY`);
      seen.set(state, (seen.get(state) || 0) + 1);
    }
  }
  assert.equal(seen.size, states.length);
});

test('hurt poses recoil the spine and guard the face', () => {
  const idle = banditGirlPose({ state: 'idle', t: 0 });
  const light = banditGirlPose({ state: 'hurt_light', t: 0, progress: 0.18 });
  const heavy = banditGirlPose({ state: 'hurt_heavy', t: 0, progress: 0.18 });
  assert.ok(light.bones.Spine.x < idle.bones.Spine.x - 0.1, 'light recoil');
  assert.ok(heavy.bones.Spine.x < light.bones.Spine.x - 0.1, 'heavy recoil');
  assert.ok(Math.abs(light.bones.UpperArm_R.x - idle.bones.UpperArm_R.x) > 0.4, 'right arm rises');
});

test('the knockdown ends lying down and the getup ends standing again', () => {
  const end = banditGirlPose({ state: 'knockdown', t: 0, progress: 1 });
  assert.ok(end.bones.Hips.x < -1.0, `hips ${end.bones.Hips.x}`);
  assert.ok(end.hipsY < -0.5, `hipsY ${end.hipsY}`);
  const pain = banditGirlPose({ state: 'pain', t: 0.4, progress: 0.5 });
  assert.ok(pain.bones.UpperArm_L.y > 0.5 && pain.bones.UpperArm_R.y < -0.5, 'hands go to the head');
  const up = banditGirlPose({ state: 'getup', t: 0, progress: 1 });
  const idle = banditGirlPose({ state: 'idle', t: 0 });
  assert.ok(Math.abs(up.bones.Hips.x) < 0.01 && Math.abs(up.hipsY) < 0.02, 'upright');
  assert.ok(Math.abs(up.bones.UpperArm_L.x - idle.bones.UpperArm_L.x) < 0.01);
});

// ── 被弾ポーズの実測：girl_bandit.glb の骨格で手首・肘の位置を求める ──
import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3, Euler } from '../../zombie-tps/vendor/three.module.min.js';

const girlAsset = readFileSync(new URL('../assets/models/girl_bandit.glb', import.meta.url));
const girlJsonEnd = 20 + girlAsset.readUInt32LE(12);
const girlGltf = JSON.parse(girlAsset.toString('utf8', 20, girlJsonEnd));
const girlByName = new Map(girlGltf.nodes.map((node, index) => [node.name, index]));
const girlParent = new Map(girlGltf.nodes.flatMap((node, index) => (node.children ?? []).map((child) => [child, index])));
const GIRL_SCALE = 1.56 / 1.7130954265594482; // anime_girl.mjs の身長正規化
const girlNodes = girlGltf.nodes.map((node) => ({
  t: new Vector3(...(node.translation ?? [0, 0, 0])),
  q: new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
  s: new Vector3(...(node.scale ?? [1, 1, 1])),
}));
const girlBaseQ = new Map(girlNodes.map((node, index) => [index, node.q.clone()]));
const girlHips = girlByName.get('Hips');

function girlBoneWorld(pose, name) {
  const delta = new Quaternion(), euler = new Euler();
  const local = girlNodes.map((node) => new Matrix4().compose(node.t, node.q, node.s));
  const posedQ = new Map();
  for (const [bone, rot] of Object.entries(pose.bones)) {
    const index = girlByName.get(bone);
    if (index === undefined) continue;
    euler.set(rot.x, rot.y, rot.z, rot.order || 'XYZ');
    const quaternion = girlBaseQ.get(index).clone().multiply(delta.setFromEuler(euler));
    posedQ.set(index, quaternion);
    local[index].compose(girlNodes[index].t, quaternion, girlNodes[index].s);
  }
  // 腰の沈み（hipsY）だけを世界で下向きになるローカル軸へ足し、回転は上のポーズを保つ。
  const hips = girlNodes[girlHips].t.clone();
  hips.z += pose.hipsY;
  local[girlHips].compose(hips, posedQ.get(girlHips) ?? girlNodes[girlHips].q, girlNodes[girlHips].s);
  const rootIndex = girlParent.get(girlHips) ?? girlHips;
  local[rootIndex].scale(new Vector3(GIRL_SCALE, GIRL_SCALE, GIRL_SCALE));
  const chain = [];
  for (let index = girlByName.get(name); index !== undefined; index = girlParent.get(index)) chain.push(index);
  const matrix = new Matrix4();
  for (let i = chain.length - 1; i >= 0; i--) matrix.multiply(local[chain[i]]);
  return new Vector3().setFromMatrixPosition(matrix);
}

function guardGeometry(state) {
  const pose = banditGirlPose({ state, t: 0, progress: 0.4 });
  const head = girlBoneWorld(pose, 'Head');
  const parts = {};
  for (const side of ['L', 'R']) {
    parts[side] = {
      hand: girlBoneWorld(pose, `Hand_${side}`),
      elbow: girlBoneWorld(pose, `LowerArm_${side}`),
      shoulder: girlBoneWorld(pose, `UpperArm_${side}`),
    };
    parts[side].reach = parts[side].hand.distanceTo(head);
    parts[side].forward = parts[side].hand.z - head.z;
    parts[side].rise = parts[side].elbow.y - parts[side].shoulder.y;
    parts[side].spread = Math.abs(parts[side].elbow.x - parts[side].shoulder.x);
  }
  return { head, ...parts };
}

test('hurt_light guards the face with the right forearm, not a T-pose', () => {
  const g = guardGeometry('hurt_light');
  assert.ok(g.R.reach <= 0.30, `右手首—頭 ${g.R.reach.toFixed(3)}`);
  assert.ok(g.R.forward >= 0.10 && g.R.forward <= 0.30, `右手首は顔の前 ${g.R.forward.toFixed(3)}`);
  assert.ok(g.L.reach <= 0.45 && g.L.forward > 0.05, '左腕は胸の前');
  for (const side of ['L', 'R']) {
    assert.ok(g[side].rise < 0.10, `${side}肘が肩より高い ${g[side].rise.toFixed(3)}`);
    assert.ok(g[side].spread < 0.11, `${side}肘が横へ張り出す ${g[side].spread.toFixed(3)}`);
  }
});

test('hurt_heavy crosses both forearms in front of the face', () => {
  const g = guardGeometry('hurt_heavy');
  assert.ok(g.R.reach <= 0.32, `右手首—頭 ${g.R.reach.toFixed(3)}`);
  assert.ok(g.L.reach <= 0.32, `左手首—頭 ${g.L.reach.toFixed(3)}`);
  assert.ok(g.R.forward > 0.10 && g.L.forward > 0.10, '両手首が顔より前');
  for (const side of ['L', 'R']) {
    assert.ok(g[side].rise < 0.10, `${side}肘が肩より高い ${g[side].rise.toFixed(3)}`);
    assert.ok(g[side].spread < 0.11, `${side}肘が横へ張り出す ${g[side].spread.toFixed(3)}`);
  }
});

test('knockdown and pain end lying on the ground, not floating', () => {
  for (const [state, progress] of [['knockdown', 1], ['pain', 0.5]]) {
    const lying = banditGirlPose({ state, t: 0.4, progress });
    const hips = girlBoneWorld(lying, 'Hips').y;
    let min = Infinity;
    for (const name of GIRL_JOINTS) min = Math.min(min, girlBoneWorld(lying, name).y);
    assert.ok(hips <= 0.30, `${state} Hips が浮いている ${hips.toFixed(3)}`);
    assert.ok(min >= -0.03 && min <= 0.12, `${state} 最下点 ${min.toFixed(3)}`);
  }
});
