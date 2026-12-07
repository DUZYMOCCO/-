import { QualityGovernor } from '../../zombie-tps/js/rules.js?v=86';
import { PAIN_PHASES, PAIN_EXTEND_MAX } from './hit_reaction.mjs?v=58';

import { DAY_SUN, evaluateDayNight, nightFogRange } from './day_night.mjs?v=2';
import { evaluateWatercolorPalette, evaluateOutdoorPreset } from './painterly_style.mjs?v=113';

export { DAY_SUN };

const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/**
 * ステルス暗殺シネマ中の「演出専用」ライトリグを計算する純関数。
 * プレイヤーのライト（lightOn）はゲーム判定用にそのまま参照するだけで書き換えない。
 * シネマ中だけ既存の torchLight / torchFill を転用して明るくする（ライト数は増やさない）。
 */
export function computeStealthLightRig(input = {}) {
  const o = input && typeof input === 'object' ? input : {};
  const on = Boolean(o.lightOn);
  const night = clamp01(o.night);
  const sl = o.stealthLight && typeof o.stealthLight === 'object' ? o.stealthLight : null;
  const b = clamp01(sl?.blend);
  const hasRig = b > 0 && Boolean(sl?.pos) && Boolean(sl?.target);

  const playerSpot = on ? 8 + 100 * night : 0;
  const playerFill = on ? 1 + 8 * night : 0;
  const stealthSpot = (18 + 110 * night) * b;
  const stealthFill = (3 + 16 * night) * b;

  let torchLightPos = null;
  let torchTarget = null;
  let torchFillPos = null;
  if (hasRig) {
    const px = Number.isFinite(sl.pos.x) ? sl.pos.x : 0;
    const py = Number.isFinite(sl.pos.y) ? sl.pos.y : 0;
    const pz = Number.isFinite(sl.pos.z) ? sl.pos.z : 0;
    const tx = Number.isFinite(sl.target.x) ? sl.target.x : px;
    const ty = Number.isFinite(sl.target.y) ? sl.target.y : py;
    const tz = Number.isFinite(sl.target.z) ? sl.target.z : pz;
    torchLightPos = { x: px, y: py + 0.35, z: pz };
    torchTarget = { x: tx, y: ty, z: tz };
    torchFillPos = { x: tx, y: ty + 0.95, z: tz };
  }

  const baseFog = nightFogRange(Boolean(o.openWorld), Boolean(o.wide), night, on);
  let fog = baseFog;
  if (hasRig) {
    // 暗殺シーンが夜霧で潰れないよう、ライトON相当の視界まで寄せる（光量 b で滑らかに）。
    const litFog = nightFogRange(Boolean(o.openWorld), Boolean(o.wide), night, true);
    fog = {
      near: baseFog.near + (litFog.near - baseFog.near) * b,
      far: baseFog.far + (litFog.far - baseFog.far) * b,
    };
  }

  return {
    blend: b,
    active: hasRig,
    torchLightIntensity: on ? Math.max(playerSpot, stealthSpot) : stealthSpot,
    torchFillIntensity: on ? Math.max(playerFill, stealthFill) : stealthFill,
    torchLightPos,
    torchTarget,
    torchFillPos,
    fog,
  };
}

/**
 * 敵1体の接地影トランスフォームを計算する純関数（テスト可能・追加ドロー0）。
 * 立ち: 0.93×1.38m / opacity 0.55 / yaw .54
 * 横たわり(lie=1): 0.95×2.05m / opacity 0.70 / yaw=enemy.yaw / 頭側へ 0.45m オフセット
 */
export function computeContactShadowTransform(enemy) {
  const scale = Number.isFinite(enemy?.scale) && enemy.scale > 0 ? enemy.scale : 1;
  let lie = 0;
  const st = enemy?.painState;
  if (st && st.phase && st.phase !== 'done') {
    const kd = PAIN_PHASES[0].duration;
    const extra = Math.min(PAIN_EXTEND_MAX, Math.max(0, Number.isFinite(st.extraPain) ? st.extraPain : 0));
    const painDur = PAIN_PHASES[1].duration + extra;
    const getupDur = PAIN_PHASES[2].duration;
    const t = Number.isFinite(st.t) ? st.t : 0;
    if (st.phase === 'knockdown') lie = clamp01(t / kd);
    else if (st.phase === 'pain') lie = 1;
    else if (st.phase === 'getup') lie = 1 - clamp01((t - kd - painDur) / getupDur);
  } else if (enemy && enemy.alive === false && enemy.deathAnim) {
    const da = enemy.deathAnim;
    lie = clamp01((Number.isFinite(da.t) ? da.t : 0.5) / Math.max(0.25, Number.isFinite(da.dur) ? da.dur : 0.5));
  }

  const baseYaw = 0.54;
  const bodyYaw = Number.isFinite(enemy?.yaw) ? enemy.yaw : (Number.isFinite(enemy?.ry) ? enemy.ry : baseYaw);
  const yaw = lie > 0.01 ? bodyYaw : baseYaw;
  const width = (0.93 + (0.95 - 0.93) * lie) * scale;
  const depth = (1.38 + (2.05 - 1.38) * lie) * scale;
  const opacity = 0.55 + (0.70 - 0.55) * lie;
  const headShift = 0.45 * lie * scale;
  const x = (Number.isFinite(enemy?.x) ? enemy.x : 0) - Math.sin(yaw) * headShift;
  const z = (Number.isFinite(enemy?.z) ? enemy.z : 0) - Math.cos(yaw) * headShift;
  const y = Number.isFinite(enemy?.y) ? enemy.y : 0;
  return { x, y, z, width, depth, yaw, opacity, lie };
}

// Local materials opt in so the host game keeps its own shaders and fog.
//
// 方向性空気遠近フォグ（watercolor_meadow_sim.html の applyAtmosphericFog）を
// 全 applyHeightFog マテリアルへ一括反映するための共有ユニフォーム。
// 値は renderProfile.update() が毎フレーム時間帯に応じて書き換える。
// three に依存しないよう {x,y,z} の素のオブジェクトで持つ（uniform3f がそのまま読む）。
export const heightFogUniforms = {
  // 太陽方向を向くほど暖色クリーム、反対側ほどラベンダーブルー
  uZrFogWarm: { value: { x: 0.984, y: 0.941, z: 0.839 } }, // #fbf0d6 morning
  uZrFogCool: { value: { x: 0.718, y: 0.800, z: 0.910 } }, // #b7cce8 morning
  // リニア空間の深夜霧色（sRGB ~ #0f182c 相当）。sRGB値を直接入れるとガンマ補正で白飛びするためリニア値を使う。
  uZrFogNight: { value: { x: 0.004, y: 0.008, z: 0.020 } },
  uZrFogNightMix: { value: 0 },
  uZrFogSunDir: { value: { x: 0.45, y: 0.65, z: 0.6 } },
};

export function applyHeightFog(material) {
  const compile = material.onBeforeCompile;
  const programKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uZrFogWarm = heightFogUniforms.uZrFogWarm;
    shader.uniforms.uZrFogCool = heightFogUniforms.uZrFogCool;
    shader.uniforms.uZrFogNight = heightFogUniforms.uZrFogNight;
    shader.uniforms.uZrFogNightMix = heightFogUniforms.uZrFogNightMix;
    shader.uniforms.uZrFogSunDir = heightFogUniforms.uZrFogSunDir;
    shader.vertexShader = 'varying float zrFogElevation;\n'
      + 'varying vec3 zrFogWorldPos;\n' + shader.vertexShader.replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
      zrFogElevation = cameraPosition.y + dot(mvPosition.xyz, viewMatrix[1].xyz);
      zrFogWorldPos = cameraPosition + vec3(
        dot(viewMatrix[0].xyz, mvPosition.xyz),
        dot(viewMatrix[1].xyz, mvPosition.xyz),
        dot(viewMatrix[2].xyz, mvPosition.xyz));`,
    );
    shader.fragmentShader = 'varying float zrFogElevation;\n'
      + 'varying vec3 zrFogWorldPos;\n'
      + 'uniform vec3 uZrFogWarm;\n'
      + 'uniform vec3 uZrFogCool;\n'
      + 'uniform vec3 uZrFogNight;\n'
      + 'uniform float uZrFogNightMix;\n'
      + 'uniform vec3 uZrFogSunDir;\n'
      + shader.fragmentShader.replace(
      '#include <fog_fragment>', `
      #ifdef USE_FOG
        float distanceFog = smoothstep(fogNear, fogFar, vFogDepth);
        float lowMist = (1.0 - smoothstep(0.0, 9.0, zrFogElevation));
        lowMist *= 0.20 * smoothstep(8.0, fogFar, vFogDepth);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, distanceFog + lowMist * (1.0 - distanceFog));
        // ─── 方向性空気遠近フォグ（Golden Reference の applyAtmosphericFog）───
        vec3 viewVec = zrFogWorldPos - cameraPosition;
        float viewLen = max(length(viewVec), 0.0001);
        float sunAlign = clamp(dot(viewVec / viewLen, normalize(uZrFogSunDir)), 0.0, 1.0);
        vec3 dirFog = mix(uZrFogCool, uZrFogWarm, pow(sunAlign, 1.7) * 0.82 + 0.14);
        // 低い谷ほど霧が溜まる高さ減衰
        float heightAtten = exp(-max(zrFogWorldPos.y - 0.3, 0.0) * 0.048);
        vec3 airCol = mix(dirFog, uZrFogNight, uZrFogNightMix);
        float airK = clamp(distanceFog * (0.62 + 0.50 * heightAtten) + lowMist * 0.30, 0.0, 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, airCol, airK * 0.88);
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `${programKey}:zr-height-fog-v2`;
  material.needsUpdate = true;
  return material;
}

function buildSkyEnvironment(THREE, renderer) {
  const width = 128, height = 64;
  const data = new Uint8Array(width * height * 4);
  const top = new THREE.Color(0x7395bb), horizon = new THREE.Color(0xf6d8b1);
  const ground = new THREE.Color(0x625c4a), bounce = new THREE.Color(0xd6a979);
  const sun = new THREE.Vector3(...DAY_SUN).normalize();
  const direction = new THREE.Vector3(), col = new THREE.Color();
  for (let y = 0; y < height; y++) {
    const pitch = Math.PI * ((y + 0.5) / height - 0.5);
    for (let x = 0; x < width; x++) {
      const yaw = 2 * Math.PI * ((x + 0.5) / width - 0.5);
      direction.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
      if (direction.y >= 0) col.copy(horizon).lerp(top, Math.pow(direction.y, .43));
      else col.copy(horizon).lerp(ground, Math.pow(-direction.y, .27));
      col.lerp(bounce, Math.pow(Math.max(0, sun.dot(direction)), 18) * .5);
      const i = (y * width + x) * 4;
      data[i] = Math.round(col.r * 255);
      data[i + 1] = Math.round(col.g * 255);
      data[i + 2] = Math.round(col.b * 255);
      data[i + 3] = 255;
    }
  }
  const source = new THREE.DataTexture(data, width, height);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.minFilter = source.magFilter = THREE.LinearFilter;
  source.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromEquirectangular(source);
  } finally {
    generator.dispose();
    source.dispose();
  }
}

function buildContactShadows(THREE, scene) {
  const size = 32, capacity = 48;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
      data[(y * size + x) * 4 + 3] = Math.round(235 * Math.max(0, 1 - distance * distance) ** 2.1);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map, color: 0xffffff, transparent: true, opacity: .70, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Boundary City actor contact shadows';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3(), scale = new THREE.Vector3(), axis = new THREE.Vector3(0, 1, 0);
  const orientation = new THREE.Quaternion();
  const standColor = new THREE.Color(0x3b393d);
  const lieColor = new THREE.Color(0x201e22);
  const tint = new THREE.Color();
  let count = 0;
  function write(x, y, z, width, depth, yaw, lie = 0) {
    if (count === capacity) return;
    position.set(x, y + .027, z);
    scale.set(width, 1, depth);
    orientation.setFromAxisAngle(axis, yaw);
    matrix.compose(position, orientation, scale);
    mesh.setMatrixAt(count, matrix);
    tint.copy(standColor).lerp(lieColor, clamp01(lie));
    mesh.setColorAt(count, tint);
    count++;
  }
  return {
    update(game) {
      count = 0;
      const { x, y, z } = game.pos;
      const playerFloor = game.pFloor ?? y;
      if (game.p.root.visible && y - playerFloor < 1.4) {
        write(x, playerFloor, z, .94, 1.42, .54, 0);
      }
      for (const enemy of game.zombies) {
        if ((!enemy.alive && !enemy.deathAnim) || enemy.vis === false || enemy.fly || enemy.y < 0) continue;
        const dx = enemy.x - x, dz = enemy.z - z;
        if (dx * dx + dz * dz > 35 * 35) continue;
        const tr = computeContactShadowTransform(enemy);
        write(tr.x, tr.y, tr.z, tr.width, tr.depth, tr.yaw, tr.lie);
      }
      mesh.count = count;
      if (count) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

export function installRenderProfile(THREE, game) {
  const { renderer, scene } = game;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // 起動時から軽量シャドウを常時ON固定（実行中の shadowMap.enabled 切替ゼロ＝iOSフリーズなし）。
  // 512px PCFShadowMap ＋ ±28m タイトカメラで iPhone 17 60fps を維持しつつ濃い落ち影を出す。
  renderer.shadowMap.enabled = true;
  if (THREE.PCFShadowMap !== undefined) renderer.shadowMap.type = THREE.PCFShadowMap;
  game.shadows = true;
  if (game.sun) {
    game.sun.castShadow = true;
    if (game.sun.shadow) {
      game.sun.shadow.mapSize?.set?.(512, 512);
      const sc = game.sun.shadow.camera;
      if (sc) {
        sc.near = 2; sc.far = 96;
        sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28;
        sc.updateProjectionMatrix?.();
      }
      game.sun.shadow.bias = -0.0008;
      game.sun.shadow.normalBias = 0.035;
    }
  }
  if (game.crowd) game.crowd.blobsOn = false;
  game.gov = new QualityGovernor({ hiMs: 18.8, capMs: 23, loMs: 17.2, win: 1500 });
  game.basePR = Math.min(game.basePR, 1.35);
  game.applyGov();

  const environment = buildSkyEnvironment(THREE, renderer);
  const shadows = buildContactShadows(THREE, scene);
  const drawBackdrop = game.backdrop.draw;
  game.backdrop.mesh.visible = false;
  // Keep host lamp/weather behaviour, but the Rogue dome owns all celestial visuals.
  const hostNightVisible = game.nightGroup.visible;
  const hostSunVisible = game.sunDisk.visible;
  game.backdrop.draw = () => {};
  // 第21弾: 640m 四方以上の広大マップでは視界と遠景霞を広げる（世界の端まで目で追える）。
  if ((game.map?.half ?? 0) >= 200) {
    game.camera.far = Math.max(game.camera.far ?? 0, 420);
    game.camera.updateProjectionMatrix();
    if (game.baseFar == null) game.baseFar = game.camera.far;
  }
  // Only the manually toggled Rogue flashlight should illuminate the player.
  const setSpot = game.setSpot;
  game.setSpot(false);
  game.setSpot = () => {};
  const torchLight = new THREE.SpotLight(0xfff0d4, 0, 34, Math.PI * 0.28, 0.55, 1.4);
  const torchFill = new THREE.PointLight(0xffe6bd, 0, 10, 1.8);
  const campLight = new THREE.PointLight(0xff9c4a, 0, 18, 1.6);
  torchLight.name = 'Rogue flashlight';
  torchFill.name = 'Rogue flashlight fill';
  campLight.name = 'Rogue camp light';
  torchLight.castShadow = torchFill.castShadow = campLight.castShadow = false;
  // Keep the light count constant: toggling intensity avoids shader recompilation.
  scene.add(torchLight, torchLight.target, torchFill, campLight);

  const applyTod = game.applyTod;
  const dayHaze = new THREE.Color(0xa9b6bf), darkHaze = new THREE.Color(0x0b111c);
  const dawnHaze = new THREE.Color(0x58454a), duskHaze = new THREE.Color(0x302637);
  const morning = evaluateDayNight(0);
  function setAtmosphericFog(clock) {
    if ((game.map?.half ?? 44) < 90) return;
    const t = clamp01((clock.sunDir[1]+.09)/.49);
    scene.fog.color.copy(darkHaze).lerp(dayHaze,t*t*(3-2*t))
      .lerp(dawnHaze,clock.dawn*.78).lerp(duskHaze,clock.dusk*.88);
  }
  // 共有フォグ uniform を時間帯に合わせて更新（全 applyHeightFog マテリアルへ一括反映）
  const fogTmpA = new THREE.Color(), fogTmpB = new THREE.Color();
  function syncHeightFogUniforms(pr, clock) {
    fogTmpA.setHex(pr.fogWarm);
    fogTmpB.setHex(pr.fogCool);
    const warm = heightFogUniforms.uZrFogWarm.value;
    const cool = heightFogUniforms.uZrFogCool.value;
    warm.x = fogTmpA.r; warm.y = fogTmpA.g; warm.z = fogTmpA.b;
    cool.x = fogTmpB.r; cool.y = fogTmpB.g; cool.z = fogTmpB.b;
    heightFogUniforms.uZrFogNightMix.value = Number(pr.nightMix) || 0;
    const sd = clock && clock.sunDir;
    if (sd) {
      const v = heightFogUniforms.uZrFogSunDir.value;
      const len = Math.hypot(sd[0] || 0, sd[1] || 0, sd[2] || 0) || 1;
      v.x = (sd[0] || 0) / len; v.y = (sd[1] || 0) / len; v.z = (sd[2] || 0) / len;
    }
  }

  const solar = new THREE.Vector3(), lunar = new THREE.Vector3();
  let lightOn = false;
  let painterlyOn = true;
  let lastWc = evaluateWatercolorPalette(0, 0);
  let lastPreset = evaluateOutdoorPreset(0, 0, 12);
  function updateFog(night, stealthBlend = 0) {
    const half = game.map?.half ?? 44;
    const base = nightFogRange(half >= 200, half >= 90, night, lightOn);
    const b = clamp01(stealthBlend);
    let near = base.near, far = base.far;
    if (b > 0) {
      // 暗殺シネマ中は夜霧で潰れないようライトON相当の視界へ寄せる（プレイ判定は不変）。
      const lit = nightFogRange(half >= 200, half >= 90, night, true);
      near = base.near + (lit.near - base.near) * b;
      far = base.far + (lit.far - base.far) * b;
    }
    if (painterlyOn && lastWc) {
      near *= lastWc.fogNearMul ?? 1;
      far *= lastWc.fogFarMul ?? 1;
    }
    scene.fog.near = near;
    scene.fog.far = far;
  }
  game.applyTod = function (period) {
    // Use Rogue's lighting palette even if the host reapplies a legacy stage (e.g. on restart).
    if (period.env === undefined) period = evaluateDayNight(0).todPeriod;
    applyTod.call(this, period, false);
    this.nightGroup.visible = this.sunDisk.visible = false;
    scene.background = null;
    scene.fog.color.set(period.fog);
    updateFog(period.night);
    scene.environmentIntensity = period.env;
  };
  scene.environment = environment.texture;
  game.applyTod(morning.todPeriod);
  setAtmosphericFog(morning);

  function setLightState({ lightOn: on = false, night = 0, pos = game.pos, yaw = 0, pitch = 0, campPos, time = 0, stealthLight = null }) {
    if (lightOn !== on) {
      lightOn = on;
    }
    const half = game.map?.half ?? 44;
    const rig = computeStealthLightRig({
      lightOn: on,
      night,
      stealthLight,
      openWorld: half >= 200,
      wide: half >= 90,
    });
    updateFog(night, rig.blend);
    torchLight.intensity = rig.torchLightIntensity;
    torchFill.intensity = rig.torchFillIntensity;
    if (rig.active) {
      // 演出専用：シネマカメラの少し上から被写体へ。プレイヤーのライト扱いは変えない。
      torchLight.position.set(rig.torchLightPos.x, rig.torchLightPos.y, rig.torchLightPos.z);
      torchLight.target.position.set(rig.torchTarget.x, rig.torchTarget.y, rig.torchTarget.z);
      torchFill.position.set(rig.torchFillPos.x, rig.torchFillPos.y, rig.torchFillPos.z);
    } else if (on) {
      const y = pos.y + 1.2, forward = Math.cos(pitch) * 18;
      torchLight.position.set(pos.x, y, pos.z);
      torchLight.target.position.set(pos.x - Math.sin(yaw) * forward, y + Math.sin(pitch) * 18, pos.z - Math.cos(yaw) * forward);
      torchFill.position.set(pos.x, y - 0.55, pos.z);
    }
    campLight.intensity = campPos ? night * (42 + 5 * Math.sin(time * 11) + 3 * Math.sin(time * 23)) : 0;
    if (campPos) campLight.position.set(campPos.x, campPos.y, campPos.z);
  }

  return {
    setPainterlyMode(on) {
      painterlyOn = Boolean(on);
    },
    isPainterlyMode() {
      return painterlyOn;
    },
    update(state = {}) {
      const clock = state.clock;
      const sh = state.safehouse;
      const shW = sh && Number.isFinite(sh.weight) ? clamp01(sh.weight) : 0;
      // 重要: 実行中に renderer.shadowMap.enabled を切り替えると iOS Safari WebGL で
      // 全シーンのシェーダーが一斉再コンパイルされフリーズするため、絶対に切り替えない。
      if (clock) {
        if (painterlyOn) {
          const wc = evaluateWatercolorPalette(clock.night ?? 0, clock.sunset ?? 0);
          lastWc = wc;
          // Golden Reference（TIME_PRESETS）の屋外ライティング。夜は nightMix で
          // 既存の星座・暗闇ステルス調へ自動的に落ちる。
          const pr = evaluateOutdoorPreset(
            clock.night ?? 0, clock.sunset ?? 0, clock.hour ?? 12,
          );
          lastPreset = pr;
          if (scene.fog) scene.fog.color.setHex(wc.fogColor);
          if (game.sun) {
            game.sun.color.setHex(pr.sunColor);
            game.sun.intensity = pr.sunIntensity * 1.12 * (1 - 0.78 * shW);
          }
          if (game.hemi) {
            game.hemi.color.setHex(pr.hemiSky);
            game.hemi.groundColor.setHex(pr.hemiGround);
            // Concept Art ①準拠：日向の黄緑と濃い青紫の落ち影の明暗差をくっきり保つ。
            game.hemi.intensity = pr.hemiIntensity * 0.66 * (1 - 0.72 * shW);
          }
          scene.environmentIntensity = wc.envIntensity * 0.44 * (1 - 0.55 * shW);
          if (renderer && Number.isFinite(pr.exposure)) {
            renderer.toneMappingExposure = pr.exposure + (Number(sh?.exposureBoost) || 0) * shW;
          }
          syncHeightFogUniforms(pr, clock);
        } else {
          lastWc = null;
          lastPreset = evaluateOutdoorPreset(0, 0, 12);
          syncHeightFogUniforms(lastPreset, clock);
          if (renderer) renderer.toneMappingExposure = 1.14 + (Number(sh?.exposureBoost) || 0) * shW;
          setAtmosphericFog(clock);
        }
        // Do not run the host's entire TOD pipeline at noon/midnight just to
        // move the key light. Keep a graceful diagonal elevation in painterly mode.
        solar.fromArray(clock.sunDir); lunar.fromArray(clock.moonDir);
        solar.y = painterlyOn ? Math.min(.68, Math.max(.22, solar.y)) : Math.max(.11, solar.y);
        lunar.y = Math.max(.19, lunar.y);
        game.sunOff.copy(solar).normalize().lerp(lunar.normalize(), clock.night).normalize().multiplyScalar(25);
      }
      setLightState(state);
      shadows.update(game);
    },
    dispose() {
      game.applyTod = applyTod;
      game.setSpot = setSpot;
      scene.remove(torchLight, torchLight.target, torchFill, campLight);
      torchLight.dispose();
      game.backdrop.draw = drawBackdrop;
      game.backdrop.mesh.visible = true;
      game.nightGroup.visible = hostNightVisible;
      game.sunDisk.visible = hostSunVisible;
      scene.environment = null;
      shadows.dispose();
      environment.dispose();
    },
  };
}
