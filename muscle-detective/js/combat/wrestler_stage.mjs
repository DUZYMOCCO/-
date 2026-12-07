// muscle-detective/js/combat/wrestler_stage.mjs
// Manny-25 統一中量リグ（wrestler_m25.glb）の攻め手・受け手ペア同期再生ステージ。
//
// 特徴:
// - 1回の fetch で取得した ArrayBuffer を 2 回 parse して、攻め手（タンク）と受け手（対戦相手）の
//   完全に独立した 25骨 SkinnedMesh を生成。
// - 30fps 生キーフレームをそのまま AnimationMixer で同期再生（余計な ground() 押し戻しなし＝受け手バウンド 100% 保持）。
// - playerFreeAt 到達で攻め手を即解放し、受け手はバウンド完了後に痛がり・転がりテンプレ6種へ自動遷移（12秒余韻）。

import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { applyWorldV2Painterly } from '../world_v2/palette.mjs?v=1';
import {
  createGrappleState,
  beginGrapple,
  stepGrapple,
  getMoveDef,
} from './wrestle_moves.mjs?v=1';

function styleWrestlerMeshes(root, T, worldV2Uniforms, accentHex, skinHex, tag) {
  let meshIdx = 0;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    const color = meshIdx === 0 ? skinHex : accentHex;
    const mat = new T.MeshStandardMaterial({
      color,
      roughness: meshIdx === 0 ? 0.72 : 0.62,
      metalness: 0.04,
    });
    applyWorldV2Painterly(mat, worldV2Uniforms, { tag: `${tag}-${meshIdx}`, rimScale: 1.05 });
    obj.material = mat;
    meshIdx++;
  });
}

/**
 * ファイトサークル中央に攻め手・受け手のペア同期ステージを構築する。
 */
export async function createWrestlerStage(T, scene, worldV2Uniforms, opts = {}) {
  const glbUrl = opts.glbUrl || './assets/models/wrestler_m25.glb';
  const origin = opts.origin || { x: 2.2, y: 0.16, z: -2.8 };

  const resp = await fetch(glbUrl);
  if (!resp.ok) throw new Error(`Failed to fetch ${glbUrl}: ${resp.status}`);
  const buffer = await resp.arrayBuffer();

  const loader = new GLTFLoader();
  const parseOnce = () =>
    new Promise((resolve, reject) => loader.parse(buffer.slice(0), '', resolve, reject));

  const [gltfA, gltfB] = await Promise.all([parseOnce(), parseOnce()]);

  const stageGroup = new T.Group();
  stageGroup.name = 'Wrestler Pair Stage';
  stageGroup.position.set(origin.x, origin.y, origin.z);
  scene.add(stageGroup);

  const attackerRoot = gltfA.scene;
  attackerRoot.name = 'Tank (Attacker)';
  styleWrestlerMeshes(attackerRoot, T, worldV2Uniforms, 0x2563eb, 0xe8b898, 'tank');

  const victimRoot = gltfB.scene;
  victimRoot.name = 'Thug (Victim)';
  styleWrestlerMeshes(victimRoot, T, worldV2Uniforms, 0xdc2626, 0xdfb193, 'thug');

  stageGroup.add(attackerRoot);
  stageGroup.add(victimRoot);

  const mixerA = new T.AnimationMixer(attackerRoot);
  const mixerB = new T.AnimationMixer(victimRoot);

  const clipsA = new Map(gltfA.animations.map((c) => [c.name, c]));
  const clipsB = new Map(gltfB.animations.map((c) => [c.name, c]));

  const state = createGrappleState();
  let curActionA = null;
  let curActionB = null;

  function playClip(mixer, clipMap, name, prevAction, loopOnce = true) {
    const clip = clipMap.get(name);
    if (!clip) return null;
    if (prevAction) prevAction.stop();
    const act = mixer.clipAction(clip);
    act.reset();
    act.setLoop(loopOnce ? T.LoopOnce : T.LoopRepeat, loopOnce ? 1 : Infinity);
    act.clampWhenFinished = loopOnce;
    act.play();
    return act;
  }

  function playMove(moveId, yaw = 0) {
    const def = getMoveDef(moveId);
    stageGroup.rotation.y = yaw;
    beginGrapple(state, def.id, origin, yaw, 1.0);
    curActionA = playClip(mixerA, clipsA, `${def.id}_A`, curActionA, true);
    curActionB = playClip(mixerB, clipsB, `${def.id}_B`, curActionB, true);
    return def;
  }

  // 初期表示としてパワーボム（投げっぱなし）を待機姿勢でセット
  playMove('PowerbombRelease', 0);

  let disposed = false;
  return {
    stageGroup,
    state,
    clipCount: gltfA.animations.length,
    playMove,
    update(dt = 0) {
      if (disposed) return null;
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
      const ev = stepGrapple(state, step);

      if (ev.painJustStarted && state.painClip) {
        curActionB = playClip(mixerB, clipsB, state.painClip, curActionB, false);
      }

      mixerA.update(step);
      mixerB.update(step);
      return ev;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixerA.stopAllAction();
      mixerB.stopAllAction();
      stageGroup.removeFromParent();
    },
  };
}
