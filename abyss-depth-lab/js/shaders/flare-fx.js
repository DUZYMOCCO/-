/**
 * ABYSS DIVE — リアル水中マグネシウム照明弾システム（固定プール・再コンパイルゼロ）
 *
 * 特徴:
 *   1. 起動時に 3 基分の PointLight・キャニスター・白熱コア・カスタム GLSL 水中散乱ハローを
 *      すべて事前生成して scene へ常駐させる（PointLight の add/remove や visible 切替ゼロ）。
 *   2. 中心が白飛びするマグネシウム白熱コア＋水中チンダル散乱ハロー＋繊細なアナモルフィック光条
 *      ＋着火瞬間フラッシュ波紋＋高周波燃焼フリッカーで、暗闇で際立つ光源の美しさを実現。
 *   3. 全照明弾で共有する単一 Points バッファ（1 ドローコール）により、
 *      激しく立ち上る発光気泡と弾け飛ぶ火の粉スパークを描画（GC・動的確保ゼロ）。
 */

import * as THREE from '../../vendor/three.module.min.js';

const HALO_VERT = /* glsl */ `
uniform float uSize;
varying vec2 vUv;

void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy * uSize;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const HALO_FRAG = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform float uIntensity; // 0..1.5（着火時は 1.4 付近まで跳ねる）
uniform float uFlash;     // 0..1（着火直後の衝撃光輪）
uniform float uFlashAge;  // 0..1（波紋の広がり進行度）
uniform float uSeed;

void main() {
  if (uIntensity <= 0.002) discard;

  vec2 p = vUv;
  float r = length(p);
  if (r > 1.0) discard;

  // 四角い境界が一切見えない滑らかな外縁減衰
  float edgeFade = smoothstep(1.0, 0.22, r);
  edgeFade *= edgeFade;

  // 1) 純白の白熱マグネシウムコア（中心は白飛びする眩しさ）
  float core = exp(-r * 15.0) * 1.65;

  // 2) 高温シャンパンアンバーのコロナ（燃焼の揺らぎ付き）
  float ang = atan(p.y, p.x);
  float flutter = 0.90 + 0.10 * sin(ang * 5.0 + uTime * 9.0 + uSeed * 6.2831);
  float corona = exp(-r * 5.4) * 0.92 * flutter;

  // 3) 水中微粒子による広域チンダル散乱ハロー＋微細な放射光芒
  float rays = 0.78
    + 0.14 * sin(ang * 6.0 + uTime * 1.1 + uSeed * 4.1)
    + 0.08 * cos(ang * 12.0 - uTime * 1.9 + uSeed * 7.3);
  float scatter = exp(-r * 2.55) * 0.44 * rays * edgeFade;

  // 4) 繊細なアナモルフィック・レンズフレア（水平の淡い光条＋細いクロス光芒）
  float streakH = exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 2.4) * 0.52 * edgeFade;
  float streakD1 = exp(-abs(p.x * 0.707 + p.y * 0.707) * 44.0) * exp(-r * 4.2) * 0.18;
  float streakD2 = exp(-abs(p.x * 0.707 - p.y * 0.707) * 44.0) * exp(-r * 4.2) * 0.18;
  float streaks = streakH + streakD1 + streakD2;

  // 5) 着火瞬間の光の波紋リング
  float ringRadius = 0.08 + uFlashAge * 0.72;
  float ring = exp(-pow((r - ringRadius) * 13.0, 2.0)) * uFlash * 0.65 * edgeFade;

  // 色温度グラデーション: 中心(純白) → コロナ(白金アンバー) → 外縁(暖色＋水中シアン散乱)
  vec3 colWhite   = vec3(1.00, 0.99, 0.95);
  vec3 colCorona  = vec3(1.00, 0.80, 0.44);
  vec3 colScatter = mix(vec3(0.95, 0.56, 0.24), vec3(0.36, 0.74, 0.92), smoothstep(0.18, 0.85, r));
  vec3 colStreak  = vec3(1.00, 0.90, 0.70);

  vec3 col = colWhite * core
           + colCorona * corona
           + colScatter * scatter
           + colStreak * streaks
           + colWhite * ring;

  col *= uIntensity;

  float alpha = clamp((core + corona + scatter + streaks + ring) * uIntensity, 0.0, 1.0);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const PARTICLE_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;

varying float vAlpha;
varying vec3 vColor;

void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
  float dist = max(1.2, -mvPos.z);
  gl_PointSize = clamp(aSize * (210.0 / dist), 1.5, 42.0);
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision mediump float;

varying float vAlpha;
varying vec3 vColor;

void main() {
  if (vAlpha <= 0.005) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  // 中心が明るく縁が柔らかい球状パーティクル
  float glow = exp(-r2 * 3.8);
  float alpha = glow * vAlpha;
  gl_FragColor = vec4(vColor * (0.75 + 0.55 * glow), alpha);
}
`;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * 水中マグネシウム照明弾プールを構築して scene へ常駐させる。
 *
 * @param {THREE.Scene} scene
 * @param {object} [opts]
 * @param {number} [opts.poolSize=3] 固定 PointLight プール基数
 * @param {number} [opts.maxParticles=180] 気泡＆火の粉の最大パーティクル数
 */
export function createFlareSystem(scene, opts = {}) {
  const poolSize = opts.poolSize ?? 3;
  const maxParticles = opts.maxParticles ?? 180;
  const FLARE_DURATION = 16.0;

  // 共有ジオメトリ＆マテリアル（起動時 1 回のみ生成）
  const canisterGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.44, 8);
  const canisterMat = new THREE.MeshStandardMaterial({
    color: 0x3b4852,
    metalness: 0.72,
    roughness: 0.36,
    emissive: 0x3a1c08,
    emissiveIntensity: 0.45,
  });

  const nozzleGeo = new THREE.CylinderGeometry(0.066, 0.058, 0.09, 8);
  const nozzleMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });

  const coreGeo = new THREE.SphereGeometry(0.11, 10, 10);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const haloGeo = new THREE.PlaneGeometry(1, 1);

  const slots = [];
  for (let i = 0; i < poolSize; i++) {
    const group = new THREE.Group();
    group.position.set(0, -9999, 0);

    // 1) 金属キャニスター＋燃焼ノズル＋白熱コア（まとめて揺らす小グループ）
    const bodyGroup = new THREE.Group();
    bodyGroup.visible = false;

    const canister = new THREE.Mesh(canisterGeo, canisterMat);
    canister.position.y = -0.18;

    const nozzle = new THREE.Mesh(nozzleGeo, nozzleMat);
    nozzle.position.y = 0.04;

    const flameCore = new THREE.Mesh(coreGeo, coreMat);
    flameCore.position.y = 0.12;

    bodyGroup.add(canister, nozzle, flameCore);

    // 2) カスタム GLSL ボリューメトリック水中散乱ハロー（カメラ正対ビルボード）
    const haloUniforms = {
      uTime:      { value: 0 },
      uSize:      { value: 11.5 },
      uIntensity: { value: 0 },
      uFlash:     { value: 0 },
      uFlashAge:  { value: 1 },
      uSeed:      { value: i * 0.37 + 0.13 },
    };
    const haloMat = new THREE.ShaderMaterial({
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      uniforms: haloUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.y = 0.12;
    haloMesh.visible = false;
    haloMesh.frustumCulled = false;
    haloMesh.renderOrder = 22;

    // 3) 物理ベース強力 PointLight（visible=true のまま intensity=0 で常駐、再コンパイルゼロ！）
    const light = new THREE.PointLight(0xffe4b2, 0, 78, 1.15);
    light.position.y = 0.14;

    group.add(bodyGroup, haloMesh, light);
    scene.add(group);

    slots.push({
      group,
      bodyGroup,
      flameCore,
      haloMesh,
      haloUniforms,
      light,
      vel: new THREE.Vector3(),
      spinAxis: new THREE.Vector3(0.4, 0.2, 0.8).normalize(),
      life: 0,
      age: 0,
      active: false,
      emitCarry: 0,
      seed: i * 1.91 + 0.5,
    });
  }

  // 全照明弾共有の気泡＆火の粉トレイル（単一 Points・1 ドローコール）
  const pPos = new Float32Array(maxParticles * 3);
  const pSize = new Float32Array(maxParticles);
  const pAlpha = new Float32Array(maxParticles);
  const pColor = new Float32Array(maxParticles * 3);
  const pVel = new Float32Array(maxParticles * 3);
  const pLife = new Float32Array(maxParticles);
  const pMaxLife = new Float32Array(maxParticles);
  const pKind = new Uint8Array(maxParticles); // 0=発光気泡, 1=マグネシウム火の粉

  for (let i = 0; i < maxParticles; i++) {
    pPos[i * 3 + 1] = -9999;
    pAlpha[i] = 0;
    pLife[i] = 0;
  }

  const particleGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pPos, 3);
  const sizeAttr = new THREE.BufferAttribute(pSize, 1);
  const alphaAttr = new THREE.BufferAttribute(pAlpha, 1);
  const colorAttr = new THREE.BufferAttribute(pColor, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  colorAttr.setUsage(THREE.DynamicDrawUsage);

  particleGeo.setAttribute('position', posAttr);
  particleGeo.setAttribute('aSize', sizeAttr);
  particleGeo.setAttribute('aAlpha', alphaAttr);
  particleGeo.setAttribute('aColor', colorAttr);

  const particleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 21;
  scene.add(particlePoints);

  let particleCursor = 0;

  function emitParticle(origin, kind) {
    const idx = particleCursor;
    particleCursor = (particleCursor + 1) % maxParticles;
    const i3 = idx * 3;

    const jitter = kind === 1 ? 0.08 : 0.14;
    pPos[i3]     = origin.x + (Math.random() - 0.5) * jitter;
    pPos[i3 + 1] = origin.y + 0.12 + (Math.random() - 0.5) * jitter;
    pPos[i3 + 2] = origin.z + (Math.random() - 0.5) * jitter;

    pKind[idx] = kind;
    if (kind === 1) {
      // マグネシウム火の粉スパーク（鋭く弾け飛ぶ）
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI;
      const spd = 2.2 + Math.random() * 3.8;
      pVel[i3]     = Math.cos(theta) * Math.cos(phi) * spd;
      pVel[i3 + 1] = Math.sin(phi) * spd + 0.6;
      pVel[i3 + 2] = Math.sin(theta) * Math.cos(phi) * spd;
      pMaxLife[idx] = 0.28 + Math.random() * 0.34;
      pSize[idx] = 0.20 + Math.random() * 0.18;
      pColor[i3] = 1.0; pColor[i3 + 1] = 0.94; pColor[i3 + 2] = 0.72;
    } else {
      // 立ち上る発光気泡（水中をゆらゆら浮上）
      pVel[i3]     = (Math.random() - 0.5) * 0.9;
      pVel[i3 + 1] = 1.6 + Math.random() * 1.9;
      pVel[i3 + 2] = (Math.random() - 0.5) * 0.9;
      pMaxLife[idx] = 1.15 + Math.random() * 1.35;
      pSize[idx] = 0.18 + Math.random() * 0.28;
      pColor[i3] = 0.95; pColor[i3 + 1] = 0.90; pColor[i3 + 2] = 0.78;
    }
    pLife[idx] = pMaxLife[idx];
    pAlpha[idx] = 1.0;
  }

  /**
   * 照明弾を発射する（固定プールから再利用）。
   * @param {THREE.Vector3} origin 発射位置
   * @param {THREE.Vector3} dir 正規化済み発射方向
   */
  function spawn(origin, dir) {
    let slot = slots.find((s) => !s.active);
    if (!slot) {
      slot = slots.reduce((oldest, cur) => (cur.life < oldest.life ? cur : oldest), slots[0]);
    }
    slot.group.position.copy(origin);
    slot.vel.copy(dir).multiplyScalar(11.5);
    slot.vel.y += 1.35;
    slot.life = FLARE_DURATION;
    slot.age = 0;
    slot.emitCarry = 0;
    slot.active = true;
    slot.bodyGroup.visible = true;
    slot.bodyGroup.rotation.set(
      (Math.random() - 0.5) * 0.8,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.8
    );
    slot.haloMesh.visible = true;
    slot.haloUniforms.uIntensity.value = 1.45;
    slot.haloUniforms.uFlash.value = 1.0;
    slot.haloUniforms.uFlashAge.value = 0.0;
    slot.light.intensity = 180;

    // 着火瞬間に火の粉＋気泡をバースト放出
    for (let k = 0; k < 14; k++) {
      emitParticle(origin, k < 9 ? 1 : 0);
    }
  }

  /**
   * 毎フレーム更新。
   * @param {number} dt
   * @param {number} elapsed
   * @param {(y3d:number)=>{cx:number, cz:number, r:number}} [canyonProfileAt]
   * @param {boolean} [collideWall=true]
   */
  function update(dt, elapsed, canyonProfileAt, collideWall = true) {
    let anyParticleAlive = false;

    for (let i = 0; i < slots.length; i++) {
      const fl = slots[i];
      if (!fl.active) continue;

      fl.life -= dt;
      fl.age += dt;

      // 水中抵抗＋穏やかな沈降＋微かな水流ゆらぎ
      fl.vel.multiplyScalar(Math.pow(0.18, dt));
      fl.vel.y = THREE.MathUtils.lerp(fl.vel.y, -0.88, Math.min(1, dt * 1.9));
      const swayX = Math.sin(elapsed * 2.1 + fl.seed) * 0.35;
      const swayZ = Math.cos(elapsed * 1.7 + fl.seed * 1.4) * 0.35;
      fl.group.position.x += (fl.vel.x + swayX) * dt;
      fl.group.position.y += fl.vel.y * dt;
      fl.group.position.z += (fl.vel.z + swayZ) * dt;

      // 地球深海の渓谷岩壁とのソフト反射（壁の裏へ消えず、岩壁ギリギリを照らしながら沈む）
      if (collideWall && canyonProfileAt) {
        const pr = canyonProfileAt(fl.group.position.y);
        const dx = fl.group.position.x - pr.cx;
        const dz = fl.group.position.z - pr.cz;
        const dist = Math.hypot(dx, dz);
        const maxR = Math.max(2.0, pr.r - 1.1);
        if (dist > maxR && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          fl.group.position.x = pr.cx + nx * maxR;
          fl.group.position.z = pr.cz + nz * maxR;
          const vn = fl.vel.x * nx + fl.vel.z * nz;
          if (vn > 0) {
            fl.vel.x -= 1.45 * vn * nx;
            fl.vel.z -= 1.45 * vn * nz;
          }
        }
      }

      if (fl.life <= 0) {
        fl.active = false;
        fl.life = 0;
        fl.light.intensity = 0;
        fl.bodyGroup.visible = false;
        fl.haloMesh.visible = false;
        fl.haloUniforms.uIntensity.value = 0;
        fl.group.position.set(0, -9999, 0);
        continue;
      }

      // キャニスターの自然な水中揺らめき
      fl.bodyGroup.rotation.x = Math.sin(elapsed * 2.3 + fl.seed) * 0.32;
      fl.bodyGroup.rotation.z = Math.cos(elapsed * 1.9 + fl.seed) * 0.32;
      fl.bodyGroup.rotation.y += dt * 0.9;

      // 着火フラッシュ（最初の 0.35 秒）＆終盤のチカチカ消灯カーブ
      const igniteBoost = Math.exp(-fl.age * 7.5);
      const fadeOut = clamp(fl.life / 2.8, 0, 1);
      // 残り 2.5 秒でマグネシウムが途切れ途切れに明滅
      const sputter = fl.life < 2.5
        ? (0.55 + 0.45 * Math.sin(elapsed * 38.0 + fl.seed) * Math.cos(elapsed * 19.0))
        : 1.0;
      const flicker = 0.89
        + 0.07 * Math.sin(elapsed * 29.0 + fl.seed * 3.1)
        + 0.04 * Math.sin(elapsed * 67.0 + fl.seed * 5.7);

      const power = fadeOut * sputter * flicker;

      // PointLight: 着火瞬間 180 → 安定燃焼 ~110 で周囲の岩壁・生物をドラマチックに照らす
      fl.light.intensity = (112.0 * power) + (72.0 * igniteBoost);

      // 白熱コアの脈動
      const coreScale = (0.85 + 0.30 * flicker + 0.45 * igniteBoost) * (0.45 + 0.55 * fadeOut);
      fl.flameCore.scale.setScalar(coreScale);

      // ボリューメトリック水中散乱ハロー更新
      fl.haloUniforms.uTime.value = elapsed;
      fl.haloUniforms.uIntensity.value = (0.98 * power) + (0.58 * igniteBoost);
      fl.haloUniforms.uSize.value = (11.2 + 1.4 * flicker + 4.5 * igniteBoost) * (0.55 + 0.45 * fadeOut);
      const flashAge = clamp(fl.age / 0.38, 0, 1);
      fl.haloUniforms.uFlashAge.value = flashAge;
      fl.haloUniforms.uFlash.value = 1.0 - flashAge;

      // 気泡＆火の粉の連続放出（毎秒約 28 粒）
      fl.emitCarry += dt * (26.0 * (0.35 + 0.65 * fadeOut));
      while (fl.emitCarry >= 1.0) {
        fl.emitCarry -= 1.0;
        const kind = Math.random() < 0.36 ? 1 : 0;
        emitParticle(fl.group.position, kind);
      }
    }

    // 全パーティクル更新
    for (let i = 0; i < maxParticles; i++) {
      if (pLife[i] <= 0) continue;
      anyParticleAlive = true;
      pLife[i] -= dt;
      const i3 = i * 3;
      if (pLife[i] <= 0) {
        pLife[i] = 0;
        pAlpha[i] = 0;
        pPos[i3 + 1] = -9999;
        continue;
      }
      const frac = pLife[i] / pMaxLife[i];
      if (pKind[i] === 1) {
        // 火の粉: 水の抵抗で急減速しながら白→黄金→オレンジへ冷える
        const drag = Math.pow(0.06, dt);
        pVel[i3] *= drag;
        pVel[i3 + 1] = pVel[i3 + 1] * drag - 0.5 * dt;
        pVel[i3 + 2] *= drag;
        pPos[i3]     += pVel[i3] * dt;
        pPos[i3 + 1] += pVel[i3 + 1] * dt;
        pPos[i3 + 2] += pVel[i3 + 2] * dt;
        pAlpha[i] = frac * frac * 0.95;
        pColor[i3]     = 1.0;
        pColor[i3 + 1] = 0.45 + 0.52 * frac;
        pColor[i3 + 2] = 0.12 + 0.72 * frac * frac;
      } else {
        // 発光気泡: ゆらゆら浮上しながら照明弾の光→淡い水中シアンへ
        const wobble = Math.sin(elapsed * 5.2 + i * 1.7) * 0.45;
        pPos[i3]     += (pVel[i3] + wobble) * dt;
        pPos[i3 + 1] += pVel[i3 + 1] * dt;
        pPos[i3 + 2] += (pVel[i3 + 2] + Math.cos(elapsed * 4.4 + i) * 0.45) * dt;
        pVel[i3] *= Math.pow(0.4, dt);
        pVel[i3 + 2] *= Math.pow(0.4, dt);
        // 発生直後は暖色反射、上へ離れるほど淡いシアン気泡へ
        const warm = clamp(frac * 1.25 - 0.25, 0, 1);
        pColor[i3]     = 0.55 + 0.45 * warm;
        pColor[i3 + 1] = 0.86 + 0.12 * warm;
        pColor[i3 + 2] = 0.98 - 0.16 * warm;
        pAlpha[i] = Math.sin(frac * Math.PI) * 0.52;
      }
    }

    if (anyParticleAlive) {
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
    }
  }

  function resetAll() {
    for (const fl of slots) {
      fl.active = false;
      fl.life = 0;
      fl.light.intensity = 0;
      fl.bodyGroup.visible = false;
      fl.haloMesh.visible = false;
      fl.haloUniforms.uIntensity.value = 0;
      fl.group.position.set(0, -9999, 0);
    }
    for (let i = 0; i < maxParticles; i++) {
      pLife[i] = 0;
      pAlpha[i] = 0;
      pPos[i * 3 + 1] = -9999;
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  return { spawn, update, resetAll, slots };
}
