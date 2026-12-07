import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=124';
import { attachWastelandGear } from './wasteland_gear.mjs?v=40';

export const SURVIVOR_GLB = '../assets/models/survivor.glb?v=123';
const WEIGHTED_MELEE = new Set(['stick', 'bat', 'hammer']);
export const meleeClipName = (weapon, step) => `Melee_${((weapon==='bat'||weapon==='katana')&&step<3)?'Precision_':WEIGHTED_MELEE.has(weapon)?'Weighted_':''}${weapon}_${step}`;

const ARMOR_COLORS = {
  cloth_hood: 0x958c6d, scrap_helm: 0x8a958f, gasmask_helm: 0x506558, knight_helm: 0x464e58,
  leather_vest: 0x947050, scrap_plate: 0x9e9282, chainmail: 0x9faaa9, kevlar_vest: 0x506d68, exo_armor: 0x9dadaa,
  rag_cloak: 0x9b8561, shadow_cloak: 0x4f536a, warlord_cape: 0x9b3e38,
  cloth_wraps: 0xb29c76, iron_greaves: 0x909a99, tac_boots: 0x546a6d,
};

function cloneRig(THREE, source) {
  const root = source.clone(true);
  const copies = new Map();
  function mapNodes(base, copy) {
    copies.set(base, copy);
    for (let i = 0; i < base.children.length; i++) mapNodes(base.children[i], copy.children[i]);
  }
  mapNodes(source, root);
  const base = source.getObjectByName('SurvivorNear').skeleton;
  const skeleton = new THREE.Skeleton(base.bones.map((bone) => copies.get(bone)), base.boneInverses);
  for (const [original, mesh] of copies) {
    if (!mesh.isSkinnedMesh) continue;
    mesh.bind(skeleton, original.bindMatrix);
    // Covers the widest combo, knockdown and prone poses without frustum pop-out at close range.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .85, 0), 2.4);
    mesh.castShadow = false;
  }
  return { root, skeleton };
}

function variantMaterial(THREE, source, role, look, isArmor) {
  const material = source.clone();
  const color = new THREE.Color();
  const team = new THREE.Color(look?.primaryColor ?? (role === 'zombie' ? 0x676d67 : 0x9c6241));
  const accent = new THREE.Color(look?.accentColor ?? 0xb67848);
  const complexion = new THREE.Color(look?.skinTone ?? 0xd9b196);
  const state = {
    role: { value: role === 'zombie' ? 2 : role === 'player' ? 0 : 1 },
    team: { value: team }, accent: { value: accent }, complexion: { value: complexion },
    extra: { value: isArmor ? 1 : 0 },
    flash: { value: 0 },
    head: { value: color.clone().setRGB(0, 0, 0) }, body: { value: color.clone().setRGB(0, 0, 0) },
    cloak: { value: color.clone().setRGB(0, 0, 0) }, legs: { value: color.clone().setRGB(0, 0, 0) },
  };
  material.onBeforeCompile = (shader) => {
    const declaration = Object.entries(state).map(([key, uniform]) =>
      `uniform ${uniform.value.isColor ? 'vec3' : 'float'} zr_${key};`).join('\n');
    for (const [key, uniform] of Object.entries(state)) shader.uniforms[`zr_${key}`] = uniform;
    shader.fragmentShader = `${declaration}\n${shader.fragmentShader}`.replace('#include <map_fragment>', `
      #include <map_fragment>
      #ifdef USE_MAP
      vec2 grid = floor(vec2(vMapUv.x, 1.0 - vMapUv.y) * 4.0);
      float tile = grid.x + grid.y * 4.0;
      bool face = tile < 2.0 || (tile >= 4.0 && tile < 6.0) || tile == 9.0;
      if (zr_extra > 0.5) {
        vec3 color = tile == 6.0 ? zr_cloak : (tile == 10.0 ? zr_head : (tile == 8.0 ? zr_legs : zr_body));
        if (max(color.r, max(color.g, color.b)) < 0.0001) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, color * (0.75 + diffuseColor.r * 0.41), 0.87);
      } else if (zr_role > 1.5) {
        if (tile == 6.0) discard;
        if (face) {
          float pallor = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.27, 0.19) * (0.59 + pallor), 0.82);
        } else if (tile == 14.0 || tile == 15.0) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.47, 0.40), 0.56);
        } else if (tile == 2.0 || tile == 3.0 || tile == 7.0) {
          vec2 rag = fract(vMapUv * 4.0) * vec2(9.0, 3.0);
          float wear = smoothstep(0.14, 0.74, abs(sin(rag.x + rag.y * 4.0) * sin(rag.x * 2.2 + rag.y)));
          diffuseColor.rgb *= mix(vec3(0.56, 0.60, 0.65), vec3(1.06, 0.78, 0.84), wear);
          if (tile != 7.0) diffuseColor.rgb = mix(diffuseColor.rgb, zr_team * (0.46 + wear * 0.22), 0.24);
        } else if (tile == 13.0) {
          diffuseColor.rgb = mix(diffuseColor.rgb, zr_team * 0.96, 0.62);
        }
      } else if (zr_role > 0.5) {
        if (tile == 6.0) discard;
        if (tile == 2.0 || tile == 3.0) {
          float canvas = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 fabric = mix(zr_team, zr_accent, tile == 3.0 ? 0.35 : 0.13);
          diffuseColor.rgb = mix(diffuseColor.rgb, fabric * (0.65 + canvas * 1.2), 0.89);
        }
        if (tile == 7.0) diffuseColor.rgb = (diffuseColor.rgb * 0.50 + vec3(0.055, 0.044, 0.026));
        if (tile == 13.0) diffuseColor.rgb = mix(diffuseColor.rgb, zr_accent * 0.79, 0.82);
        if (face) diffuseColor.rgb *= vec3(0.85) + zr_complexion * 0.30;
      }
      // ヒットフラッシュ：アーケード的な明るいオレンジ点滅は廃止し、
      // ごく短い暗赤の陰影フラッシュに留める（シリアスなポストアポカリプス質感）。
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.14, 0.12), zr_flash * 0.24);
      #endif`).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
      if (tile == 12.0) roughnessFactor = 0.55;
      else if (face || tile == 10.0) roughnessFactor = 0.72;
      else if (tile == 14.0 || tile == 15.0) roughnessFactor = 0.44;
      #endif`);
  };
  material.customProgramCacheKey = () => 'zr-survivor-atlas-v36';
  return { material: applyHeightFog(material), state };
}

const LOCO_SYNC_CLIPS = new Set([
  'Walk', 'Run', 'GunAimMove', 'RifleAimMove',
  'SneakMove_0', 'SneakMove_1', 'SneakMove_2',
]);
const ANIMATED_GRIP_PREFIXES = ['Melee_Precision_', 'Sneak', 'StealthKill_SkullPair', 'StealthKill_ThroatPair'];
const hasAnimatedGrip = (name) => typeof name === 'string' && ANIMATED_GRIP_PREFIXES.some((p) => name.startsWith(p));

function createActor(THREE, source, clips, { role = 'player', look, seed = 1 } = {}, onDispose) {
  const { root, skeleton } = cloneRig(THREE, source);
  const near = root.getObjectByName('SurvivorNear');
  const far = root.getObjectByName('SurvivorFar');
  const armor = root.getObjectByName('SurvivorArmor');
  const meleeSocket = root.getObjectByName('MeleeGrip');
  const gunSocket = root.getObjectByName('GunGrip');
  const spine = root.getObjectByName('Spine');
  const chest = root.getObjectByName('Chest');
  const head = root.getObjectByName('Head');
  const cloth = variantMaterial(THREE, near.material, role, look, false);
  const gear = variantMaterial(THREE, armor.material, role, look, true);
  let wastelandGear = attachWastelandGear(THREE, root, role, look, seed);
  near.material = cloth.material;
  far.material = cloth.material;
  armor.material = gear.material;
  armor.visible = far.visible = false;

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map();
  const pitchQ = new THREE.Quaternion();
  const pitchAxis = new THREE.Vector3(1, 0, 0);
  const yawAxis = new THREE.Vector3(0, 1, 0);
  const rollAxis = new THREE.Vector3(0, 0, 1);
  const leanQ = new THREE.Quaternion();
  // 停止時上体補正・旋回バンクの基準姿勢（mixer が書いた直後のクォータニオン）。
  const stopBaseQ = new THREE.Quaternion();
  const leanBaseSpineQ = new THREE.Quaternion();
  const leanBaseChestQ = new THREE.Quaternion();
  const leanBaseHeadQ = new THREE.Quaternion();
  let stopApplied = false;
  let leanApplied = false;
  let action;
  let previous;
  let previousClip;
  let previousTime = 0;
  let scrubFade = 0;
  let scrubFadeDur = 0;
  let selected;
  let elapsed = 0;
  let distant = false;
  let hasArmor = role !== 'player' && role !== 'zombie';
  let disposed = false;
  if (hasArmor) {
    gear.state.head.value.copy(gear.state.team.value).lerp(new THREE.Color(0x989686), .33);
    armor.visible = true;
  }

  function update(dt, { clip = 'Idle', progress, pitch = 0, speed = 1, moving = false, stopPitch = 0, turnLean = 0 } = {}) {
    if (disposed) return;
    // 前フレームの停止時補正・旋回バンクを先に剥がし、mixer が書く素の姿勢から測り直す
    // （胸・背骨にトラックが無いクリップでも補正が累積しないようにする）
    if (leanApplied) {
      spine?.quaternion.copy(leanBaseSpineQ);
      chest?.quaternion.copy(leanBaseChestQ);
      head?.quaternion.copy(leanBaseHeadQ);
      leanApplied = false;
    }
    if (stopApplied) { chest.quaternion.copy(stopBaseQ); stopApplied = false; }
    const targetName = clip === 'GunAim' && moving ? 'GunAimMove' : clip;
    const next = clips.get(targetName) ?? clips.get('Idle');
    const scrub = Number.isFinite(progress);
    const changed = selected !== next || (action && action.paused !== scrub);
    if (changed) {
      if (previous && previous !== action) previous.stop();
      previous = action;
      previousClip = selected;
      if (hasAnimatedGrip(previousClip?.name) && !hasAnimatedGrip(next?.name)) {
        meleeSocket?.quaternion.identity();
      }
      selected = next;
      action = actions.get(next);
      if (!action) {
        action = mixer.clipAction(next);
        actions.set(next, action);
      }
      // 歩行・スニーク移動クリップ間は歩行位相を引き継いで足の交差・バタつきを防ぐ
      const syncPhase = !scrub && previous && previousClip && previousClip.duration > 0
        && LOCO_SYNC_CLIPS.has(previousClip.name) && LOCO_SYNC_CLIPS.has(next.name);
      const phase = syncPhase ? ((previous.time % previousClip.duration) + previousClip.duration) % previousClip.duration / previousClip.duration : 0;
      action.reset().setEffectiveWeight(1).play();
      if (syncPhase) action.time = phase * next.duration;
      action.paused = scrub;
      previousTime = 0;
      scrubFade = 0;
      scrubFadeDur = 0;
      if (previous && previous !== action) {
        if (scrub) {
          if (dt > 0) {
            // Precision 近接もごく短い 36ms ブレンドを挟み、腕の瞬間スナップを防ぐ。
            scrubFadeDur = next.name.startsWith('Melee_Precision_') ? .036
              : next.name.startsWith('Melee_') ? .044 : .065;
            scrubFade = scrubFadeDur;
            previous.paused = true;
            previous.setEffectiveWeight(1);
            action.setEffectiveWeight(0.01);
          } else {
            previous.stop();
          }
        } else {
          const fade = previous.paused ? .16 : (syncPhase ? .20 : .22);
          // 復帰中の近接クリップは最後に描いた姿勢で止め、腕が振り直されるのを防ぐ。
          previous.paused = previousClip.name.startsWith('Melee_')
            || previousClip.name.startsWith('StealthKill_German')
            || previousClip.name === 'StealthKill_Chokeslam'
            || previousClip.name.startsWith('StealthKill_Powerbomb')
            || previousClip.name.startsWith('StealthKill_Piledriver');
          previous.setEffectiveWeight(1);
          action.crossFadeFrom(previous, fade, false);
          previousTime = fade;
        }
      }
    }
    const step = Math.max(0, dt || 0);
    elapsed += step;
    if (!changed && distant && !scrub && elapsed < .05) return;
    action.setEffectiveTimeScale(speed);
    if (scrub) {
      action.time = THREE.MathUtils.clamp(progress, 0, .99999) * next.duration;
      if (scrubFade > 0 && previous && previous !== action) {
        scrubFade = Math.max(0, scrubFade - elapsed);
        const w = 1 - scrubFade / scrubFadeDur;
        action.setEffectiveWeight(w);
        previous.setEffectiveWeight(1 - w);
        if (scrubFade <= 0) {
          action.setEffectiveWeight(1);
          previous.stop();
        }
      }
    }
    mixer.update(scrub ? 0 : elapsed);
    if (previousTime > 0 && !scrub) {
      previousTime -= elapsed;
      if (previousTime <= 0 && previous !== action) previous?.stop();
    }
    elapsed = 0;
    if (clip === 'GunAim' && pitch) chest.quaternion.multiply(pitchQ.setFromAxisAngle(pitchAxis, pitch * .75));
    else if ((clip === 'RifleAim' || clip === 'RifleAimMove') && pitch) {
      chest.quaternion.multiply(pitchQ.setFromAxisAngle(pitchAxis, pitch * .30));
    }
    // 停止時の上体だけを小さく前傾させる（見た目のみ。速度・位置へは戻さない）
    if (role === 'player' && stopPitch > 0) {
      stopBaseQ.copy(chest.quaternion);
      chest.quaternion.multiply(pitchQ.setFromAxisAngle(pitchAxis, -stopPitch));
      stopApplied = true;
    }
    // 走行・歩行中の旋回時、背骨と胸を小さく内傾＆先行回旋させ、頭で視線を安定化する（見た目のみ）
    if (role === 'player' && Math.abs(turnLean) > 1e-4 && spine && chest && head) {
      const clamped = THREE.MathUtils.clamp(turnLean, -0.14, 0.14);
      leanBaseSpineQ.copy(spine.quaternion);
      leanBaseChestQ.copy(chest.quaternion);
      leanBaseHeadQ.copy(head.quaternion);
      spine.quaternion.multiply(leanQ.setFromAxisAngle(rollAxis, clamped * 0.45));
      spine.quaternion.multiply(leanQ.setFromAxisAngle(yawAxis, clamped * 0.50));
      chest.quaternion.multiply(leanQ.setFromAxisAngle(rollAxis, clamped * 0.35));
      chest.quaternion.multiply(leanQ.setFromAxisAngle(yawAxis, clamped * 0.45));
      head.quaternion.multiply(leanQ.setFromAxisAngle(yawAxis, -clamped * 0.55));
      head.quaternion.multiply(leanQ.setFromAxisAngle(rollAxis, -clamped * 0.45));
      leanApplied = true;
    }
  }

  const actor = {
    root, meleeSocket, gunSocket, update,
    setHitFlash(on) {
      cloth.state.flash.value = gear.state.flash.value = on ? 1 : 0;
    },
    setArmor(equipped = {}) {
      hasArmor = false;
      for (const slot of ['head', 'body', 'cloak', 'legs']) {
        const color = ARMOR_COLORS[equipped[slot]];
        gear.state[slot].value.setHex(color ?? 0);
        hasArmor ||= color !== undefined;
      }
      armor.visible = hasArmor && !distant;
      if (role === 'player') {
        wastelandGear?.dispose();
        const headId = equipped?.head;
        const playerLook = {
          accessory: headId === 'gasmask_helm' ? 'gasmask' : headId === 'knight_helm' ? 'horns' : 'goggles',
          armorVisual: Boolean(equipped?.body),
        };
        wastelandGear = attachWastelandGear(THREE, root, 'player', playerLook, seed);
      }
    },
    setDistance(distance) {
      if (role === 'player') return;
      distant = distance > (distant ? 17 : 20);
      near.visible = !distant;
      far.visible = distant;
      armor.visible = hasArmor && !distant;
      wastelandGear?.setVisible(!distant);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      wastelandGear?.dispose();
      root.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      skeleton.dispose();
      cloth.material.dispose();
      gear.material.dispose();
      onDispose(actor);
    },
  };
  update(0, { clip: role === 'zombie' ? 'ZombieWalk' : 'Idle' });
  return actor;
}

export async function loadSurvivorVisuals(THREE) {
  if (typeof window === 'undefined') return null;
  let model;
  try {
    model = await new GLTFLoader().loadAsync(new URL(SURVIVOR_GLB, import.meta.url).href);
  } catch (error) {
    console.warn('[zombie-rogue] Survivor GLB unavailable', error);
    return null;
  }
  const { scene, animations } = model;
  // Prone / Knockdown 等の Root.quaternion を動かすクリップから立位クリップへクロスフェードする際、
  // Root.quaternion トラックが無いクリップでも滑らかに立位へ戻るよう identity トラックを補完する。
  const rootObj = scene.getObjectByName('Root');
  if (rootObj) {
    const rq = rootObj.quaternion;
    for (const clip of animations) {
      if (!clip.tracks.some((t) => t.name === 'Root.quaternion')) {
        clip.tracks.push(new THREE.QuaternionKeyframeTrack('Root.quaternion', [0], [rq.x, rq.y, rq.z, rq.w]));
      }
    }
  }
  const clips = new Map(animations.map((clip) => [clip.name, clip]));
  const actors = new Set();
  let disposed = false;
  return {
    create(options) {
      if (disposed) return null;
      const actor = createActor(THREE, scene, clips, options, (removed) => actors.delete(removed));
      actors.add(actor);
      return actor;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const actor of actors) actor.dispose();
      const materials = new Set();
      const textures = new Set();
      const skeletons = new Set();
      scene.traverse((object) => {
        if (!object.isSkinnedMesh) return;
        object.geometry.dispose();
        materials.add(object.material);
        textures.add(object.material.map);
        skeletons.add(object.skeleton);
      });
      for (const material of materials) material.dispose();
      for (const texture of textures) {
        texture?.dispose();
        texture?.source.data?.close?.();
      }
      for (const skeleton of skeletons) skeleton.dispose();
    },
  };
}
