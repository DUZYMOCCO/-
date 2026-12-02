import { QualityGovernor } from '../../zombie-tps/js/rules.js?v=46';
import { PAIN_PHASES, PAIN_EXTEND_MAX } from './hit_reaction.mjs?v=58';

export const DAY_SUN = Object.freeze([-15, 12, 11]);

const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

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
export function applyHeightFog(material) {
  const compile = material.onBeforeCompile;
  const programKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.vertexShader = 'varying float zrFogElevation;\n' + shader.vertexShader.replace(
      '#include <fog_vertex>',
      '#include <fog_vertex>\nzrFogElevation = cameraPosition.y + dot(mvPosition.xyz, viewMatrix[1].xyz);',
    );
    shader.fragmentShader = 'varying float zrFogElevation;\n' + shader.fragmentShader.replace(
      '#include <fog_fragment>', `
      #ifdef USE_FOG
        float distanceFog = smoothstep(fogNear, fogFar, vFogDepth);
        float lowMist = (1.0 - smoothstep(0.0, 9.0, zrFogElevation));
        lowMist *= 0.20 * smoothstep(8.0, fogFar, vFogDepth);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, distanceFog + lowMist * (1.0 - distanceFog));
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `${programKey}:zr-height-fog-v1`;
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
  renderer.shadowMap.enabled = false;
  game.shadows = false;
  game.sun.castShadow = false;
  if (game.crowd) game.crowd.blobsOn = false;
  game.gov = new QualityGovernor({ hiMs: 18.8, capMs: 23, loMs: 17.2, win: 1500 });
  game.basePR = Math.min(game.basePR, 1.35);
  game.applyGov();

  const environment = buildSkyEnvironment(THREE, renderer);
  const shadows = buildContactShadows(THREE, scene);
  const drawBackdrop = game.backdrop.draw;
  game.backdrop.mesh.visible = false;
  // Retain the host's lightning timing and lamp behaviour while the cyclorama supplies the sky.
  game.backdrop.draw = () => {};
  // 第21弾: 640m 四方以上の広大マップでは視界と遠景霞を広げる（世界の端まで目で追える）。
  if ((game.map?.half ?? 0) >= 200) {
    game.camera.far = Math.max(game.camera.far ?? 0, 420);
    game.camera.updateProjectionMatrix();
    if (game.baseFar == null) game.baseFar = game.camera.far;
  }
  const applyTod = game.applyTod;
  const dayFog = new THREE.Color(0xb6b9ba), wideFog = new THREE.Color(0xdccdb6), daySun = new THREE.Color(0xffdbad);
  const daySky = new THREE.Color(0xbecfeb), dayGround = new THREE.Color(0x93826a);
  game.applyTod = function (period) {
    // The scenery's gradient cyclorama is already a full-screen background.
    applyTod.call(this, period, false);
    scene.background = null;
    const day = 1 - period.night;
    // 広大マップは遠くのランドマークまで見せる。狭い従来マップは今までどおり。
    const wide = (this.map?.half ?? 44) >= 90;
    scene.fog.color.lerp(wide ? wideFog : dayFog, day);
    // 640m 以上は遠景の霞を強める（近景はクリア、水平線は自然に溶ける）
    const openWorld = (this.map?.half ?? 44) >= 200;
    scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, openWorld ? 65 : wide ? 38 : 23, day);
    scene.fog.far = THREE.MathUtils.lerp(scene.fog.far, openWorld ? 240 : wide ? 140 : 76, day);
    this.hemi.color.lerp(daySky, day);
    this.hemi.groundColor.lerp(dayGround, day);
    this.baseHemiI = THREE.MathUtils.lerp(this.baseHemiI, .82, day);
    this.hemi.intensity = this.baseHemiI;
    this.sun.color.lerp(daySun, day);
    this.sun.intensity = THREE.MathUtils.lerp(this.sun.intensity, 2.25, day);
    this.sunOff.set(
      THREE.MathUtils.lerp(this.sunOff.x, DAY_SUN[0], day),
      THREE.MathUtils.lerp(this.sunOff.y, DAY_SUN[1], day),
      THREE.MathUtils.lerp(this.sunOff.z, DAY_SUN[2], day),
    );
    this.sunDisk.visible = this.sunCore.visible = false;
    scene.environmentIntensity = .12 + .45 * day;
  };
  scene.environment = environment.texture;
  if (game.todP) game.applyTod(game.todP);

  return {
    update() { shadows.update(game); },
    dispose() {
      game.applyTod = applyTod;
      game.backdrop.draw = drawBackdrop;
      game.backdrop.mesh.visible = true;
      scene.environment = null;
      shadows.dispose();
      environment.dispose();
    },
  };
}
