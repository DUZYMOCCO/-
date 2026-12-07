/**
 * world_v2/horizon_parallax.mjs
 *
 * 360° 3重パララックス水彩遠景（最遠連峰・中遠尾根＆森・近遠樹冠＆廃墟シルエット）。
 *
 * 特徴:
 *  - わずか 3 ドローコール（64分割オープンシリンダー × 3、`depthWrite: false`、`depthTest: true`）。
 *  - `sky_water.mjs` のスカイドーム（renderOrder -1000）の手前、かつ全ての前景地形・木・建物の奥に描画
 *    （半径 148m / 142m / 136m — `camera.far = 160` の内側に確実に収まる）。
 *  - プレイヤー移動量 `playerPos.xz` を視線接線へ射影し、層ごとに異なるスクロール係数（パララックス）で
 *    水平方向へ滑らかに視差移動（周期整数倍の三角関数合成なので 360° 完全シームレス・継ぎ目ゼロ）。
 *  - 大気遠近法＋朝光・夕方・夜の時間帯パレット・太陽方向リムライトに自動連動。
 */

export const HORIZON_PARALLAX_LAYERS = Object.freeze([
  {
    id: 'far_peaks',
    name: 'WorldV2 Horizon Far Peaks',
    radius: 148,
    height: 80,
    baseY: -16,
    renderOrder: -900,
    parallax: 0.0014,       // 最も遅い（遥か彼方の連山）
    zoomParallax: 0.0005,
    layerIndex: 0,
  },
  {
    id: 'mid_ridges',
    name: 'WorldV2 Horizon Mid Ridges',
    radius: 142,
    height: 58,
    baseY: -14,
    renderOrder: -899,
    parallax: 0.0036,       // 中速パララックス（中景の尾根と針葉樹林）
    zoomParallax: 0.0011,
    layerIndex: 1,
  },
  {
    id: 'near_treeline',
    name: 'WorldV2 Horizon Near Treeline',
    radius: 136,
    height: 40,
    baseY: -12,
    renderOrder: -898,
    parallax: 0.0072,       // 速めパララックス（手前樹冠＋廃墟シルエット＋朝靄）
    zoomParallax: 0.0019,
    layerIndex: 2,
  },
]);

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vUv = uv;
    // シリンダー局所座標から水平方向単位ベクトルを得る
    vDir = normalize(vec3(position.x, 0.0, position.z));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vDir;

  uniform float uLayer;
  uniform float uParallax;
  uniform float uZoomParallax;
  uniform vec2 uPlayerXZ;
  uniform vec3 uSunDir;
  uniform float uNight;
  uniform float uSunset;
  uniform vec3 uMistColor;
  uniform float uTime;

  // 整数周波数のみの周期波形 → 360°完全シームレス
  float ridgeSum(float th, float seed) {
    float h = 0.0;
    h += sin(th * 3.0 + seed * 1.1) * 0.34;
    h += sin(th * 5.0 - seed * 2.3) * 0.24;
    h += sin(th * 9.0 + seed * 3.7) * 0.16;
    h += sin(th * 15.0 - seed * 5.1) * 0.10;
    h += sin(th * 23.0 + seed * 7.3) * 0.06;
    // 尖った山頂を作るリッジ合成
    float peak = 1.0 - abs(sin(th * 4.0 + seed * 1.7));
    float peak2 = 1.0 - abs(sin(th * 7.0 - seed * 4.1));
    return 0.42 + h * 0.36 + peak * peak * 0.24 + peak2 * peak2 * 0.12;
  }

  float treelineProfile(float th) {
    // 広葉樹・針葉樹が連なる手前樹冠ライン
    float base = 0.26
      + sin(th * 4.0 + 0.9) * 0.09
      + sin(th * 11.0 - 1.4) * 0.055
      + sin(th * 27.0 + 2.2) * 0.028;
    // 針葉樹の細かいギザギザ（整数周波数）
    float conifers = pow(abs(sin(th * 53.0 + sin(th * 13.0) * 0.6)), 1.6) * 0.065
                   + pow(abs(sin(th * 89.0 - 0.5)), 2.0) * 0.035;
    float canopy = base + conifers;

    // ところどころに覗く廃給水塔・送電鉄塔のシルエット（360°で4箇所）
    float a = fract(th / 6.2831853 + 0.125);
    float cell = floor(a * 4.0);
    float local = fract(a * 4.0) - 0.5;
    float ruin = 0.0;
    if (cell < 0.5 || (cell > 1.5 && cell < 2.5)) {
      // 給水塔シルエット（脚＋タンク＋三角屋根）
      float w = abs(local);
      float tank = step(w, 0.011) * step(base + 0.14, vUv.y) * step(vUv.y, base + 0.23);
      float roof = step(w, max(0.0, 0.014 * (1.0 - (vUv.y - (base + 0.23)) / 0.05)))
                 * step(base + 0.23, vUv.y) * step(vUv.y, base + 0.28);
      float legs = step(abs(w - 0.006), 0.0022) * step(vUv.y, base + 0.15);
      ruin = max(max(tank, roof), legs);
    } else {
      // 送電鉄塔シルエット（細いトラス柱＋横腕）
      float w = abs(local);
      float mast = step(w, 0.0028) * step(vUv.y, base + 0.26);
      float arm1 = step(w, 0.014) * step(abs(vUv.y - (base + 0.22)), 0.004);
      float arm2 = step(w, 0.010) * step(abs(vUv.y - (base + 0.17)), 0.0035);
      ruin = max(mast, max(arm1, arm2));
    }
    return max(canopy, ruin > 0.5 ? vUv.y + 0.01 : 0.0);
  }

  void main() {
    vec2 dirXZ = normalize(vDir.xz);
    // 視線接線方向へプレイヤー移動を射影 → 歩くだけで層ごとに滑らかなパララックス視差が発生
    vec2 tangent = vec2(-dirXZ.y, dirXZ.x);
    float lateral = dot(uPlayerXZ, tangent);
    float forward = dot(uPlayerXZ, dirXZ);

    float theta = atan(dirXZ.y, dirXZ.x) - lateral * uParallax;
    // わずかなズームパララックス（前進時に山が少しだけせり上がる奥行き感）
    float zoomShift = sin(forward * uZoomParallax) * 0.025;
    float y = vUv.y - zoomShift;

    float profile = 0.0;
    float dProfile = 0.0;
    float eps = 0.018;
    if (uLayer < 0.5) {
      profile = ridgeSum(theta, 1.3) * 0.84;
      dProfile = (ridgeSum(theta + eps, 1.3) - ridgeSum(theta - eps, 1.3)) * 0.84;
    } else if (uLayer < 1.5) {
      profile = ridgeSum(theta, 4.7) * 0.58 + pow(abs(sin(theta * 37.0)), 1.8) * 0.03;
      dProfile = (ridgeSum(theta + eps, 4.7) - ridgeSum(theta - eps, 4.7)) * 0.58;
    } else {
      profile = treelineProfile(theta);
      dProfile = 0.0;
    }

    // 上端のシルエット抜き（柔らかな水彩アンチエイリアス）
    float mask = 1.0 - smoothstep(profile - 0.010, profile + 0.008, y);
    if (mask < 0.005) discard;

    // 太陽方向に対する稜線ハイライト・大気遠近法
    vec2 sunXZ = normalize(vec2(uSunDir.x, uSunDir.z) + vec2(1e-4, 0.0));
    float sunAlign = dot(dirXZ, sunXZ) * 0.5 + 0.5;
    // 斜面の向き（滑らかな連続勾配）で日向面・影面を塗り分け（硬い縦折り目を出さず水彩ガッシュ調に）
    float slopeNorm = clamp(dProfile * 14.0, -1.0, 1.0);
    float sunSide = clamp(dot(tangent, sunXZ) * slopeNorm * 0.5 + 0.5, 0.0, 1.0);
    float ridgeRim = smoothstep(profile - 0.065, profile, y);

    // 層ごとの昼・夕・夜パレット（4コンセプトアート準拠のラベンダー〜スレート青緑）
    vec3 dayBase;
    vec3 daySun;
    float mistStrength;
    if (uLayer < 0.5) {
      // 最遠連峰：淡いラベンダー霧の連山
      dayBase = vec3(0.56, 0.61, 0.77);
      daySun  = vec3(0.76, 0.78, 0.87);
      mistStrength = 0.58;
    } else if (uLayer < 1.5) {
      // 中遠尾根：深いスレート青緑〜ラベンダー藍
      dayBase = vec3(0.33, 0.43, 0.56);
      daySun  = vec3(0.50, 0.59, 0.64);
      mistStrength = 0.36;
    } else {
      // 近遠樹冠：落ち着いた水彩青緑の森林シルエット
      dayBase = vec3(0.21, 0.32, 0.39);
      daySun  = vec3(0.38, 0.49, 0.42);
      mistStrength = 0.22;
    }

    // 夕焼け・夜への滑らかな色温度遷移
    vec3 sunsetTint = mix(vec3(0.45, 0.34, 0.52), vec3(0.82, 0.56, 0.42), sunAlign * 0.65);
    vec3 nightBase  = mix(vec3(0.035, 0.055, 0.11), vec3(0.07, 0.10, 0.19), (2.0 - uLayer) * 0.4);

    vec3 col = mix(dayBase, daySun, sunSide * 0.55 + sunAlign * 0.25);
    // 稜線へのほのかな逆光リム（朝はクリーム黄金、夕方は茜色）
    vec3 rimCol = mix(vec3(0.95, 0.90, 0.76), vec3(0.98, 0.64, 0.40), uSunset);
    col = mix(col, rimCol, ridgeRim * (0.18 + 0.22 * sunAlign) * (1.0 - uNight * 0.85));

    // 水彩ウォッシュの柔らかな濃淡むら（周期関数）
    float wash = sin(theta * 11.0 + y * 9.0 + uLayer * 2.1) * 0.5 + 0.5;
    col *= mix(0.93, 1.05, wash);

    col = mix(col, sunsetTint, uSunset * (0.45 - uLayer * 0.08));
    col = mix(col, nightBase, uNight * 0.88);

    // 大気遠近法：谷底〜地平線に向かって柔らかな霧へ溶け込ませる
    float valleyMist = smoothstep(profile * 0.85, 0.04, y);
    vec3 mist = mix(uMistColor, vec3(0.03, 0.05, 0.10), uNight * 0.95);
    col = mix(col, mist, clamp(valleyMist * (mistStrength + 0.28) + (1.0 - uLayer * 0.35) * 0.16, 0.0, 0.88));

    // 最下端を地面へ滑らかにフェード
    float bottomFade = smoothstep(0.0, 0.05, vUv.y);
    gl_FragColor = vec4(col, mask * bottomFade);
  }
`;

/**
 * 3重パララックス水彩遠景を生成して parent に追加する。
 * @param {object} T Three.js モジュール
 * @param {object} parent 追加先 Group / Scene
 * @param {object} [worldV2Uniforms] 共有 world_v2 ユニフォーム（uSunDir / uFogColor 等）
 */
export function createWorldV2HorizonParallax(T, parent, worldV2Uniforms = null) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'WorldV2 Horizon Parallax';
  const meshes = [];
  const disposables = [];
  const shared = {
    uPlayerXZ: { value: new T.Vector2(0, 0) },
    uSunDir: { value: new T.Vector3(0.68, 0.52, -0.52).normalize() },
    uNight: { value: 0 },
    uSunset: { value: 0 },
    uMistColor: { value: new T.Color(0xdfd6cb) },
    uTime: { value: 0 },
  };

  for (const spec of HORIZON_PARALLAX_LAYERS) {
    const geo = new T.CylinderGeometry(spec.radius, spec.radius, spec.height, 64, 1, true);
    const mat = new T.ShaderMaterial({
      uniforms: {
        uLayer: { value: spec.layerIndex },
        uParallax: { value: spec.parallax },
        uZoomParallax: { value: spec.zoomParallax },
        uPlayerXZ: shared.uPlayerXZ,
        uSunDir: shared.uSunDir,
        uNight: shared.uNight,
        uSunset: shared.uSunset,
        uMistColor: shared.uMistColor,
        uTime: shared.uTime,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = spec.name;
    mesh.position.y = spec.baseY + spec.height * 0.5;
    mesh.renderOrder = spec.renderOrder;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push({ mesh, spec });
    disposables.push(geo, mat);
  }
  parent.add(group);

  let disposed = false;
  return {
    group,
    meshes,
    layers: HORIZON_PARALLAX_LAYERS,
    update(dt = 0, clock = null, playerPos = null, camera = null) {
      if (disposed) return;
      shared.uTime.value += Math.max(0, dt || 0);
      const px = playerPos?.x ?? camera?.position?.x ?? 0;
      const pz = playerPos?.z ?? camera?.position?.z ?? 0;
      const cx = camera?.position?.x ?? px;
      const cz = camera?.position?.z ?? pz;
      const cy = camera?.position?.y ?? playerPos?.y ?? 0;
      // リング自体はカメラ XZ に追従させ、視差はシェーダー内の uPlayerXZ で 360°シームレス計算
      group.position.set(cx, cy * 0.35, cz);
      shared.uPlayerXZ.value.set(px, pz);

      const night = Math.max(0, Math.min(1, clock?.night ?? 0));
      shared.uNight.value = night;
      const hour = clock?.hour ?? 8.37;
      // 朝焼け(5.5..7.5)と夕焼け(16.2..18.8)で茜色トーンを滑らかに強める
      const dusk = Math.max(0, 1 - Math.abs(hour - 17.5) / 1.4);
      const dawn = Math.max(0, 1 - Math.abs(hour - 6.3) / 1.2) * 0.7;
      shared.uSunset.value = Math.max(dusk, dawn) * (1 - night * 0.7);

      if (worldV2Uniforms?.uSunDir?.value) {
        shared.uSunDir.value.copy(worldV2Uniforms.uSunDir.value).normalize();
      }
      if (worldV2Uniforms?.uFogColor?.value) {
        shared.uMistColor.value.copy(worldV2Uniforms.uFogColor.value);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d.dispose?.();
    },
  };
}
