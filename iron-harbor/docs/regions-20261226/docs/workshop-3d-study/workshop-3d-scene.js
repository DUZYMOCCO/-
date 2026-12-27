// 工房・立体ライティング試作の Three.js シーン（WebGL レンダラーは UI 側で作る）。
// 既存 05_art の実 3D 車体（foundry.js + cart.js）をそのまま組み、
// 工房の設え（奥行きのある整備床・吊り灯・入口の冷光・接地影・浅い湿りの反射）を
// 新規画像や外部依存なしで手続き的に組む。DOM・時計・保存・通信には触れない。

import * as T from '../../03_field/vendor/three.module.min.js';
import { forge, surface, noiseAtlas } from '../../05_art/foundry.js';
import { buildCart } from '../../05_art/cart.js';
import { STAGE, resolveLook } from './workshop-3d-model.js';

export const STAGE_NAMES = Object.freeze({
  car: '05_art 実3D車体',
  armor: '甲殻装甲',
  floor: '整備床',
  contact: '車輪接地影',
  lamp: '吊り灯',
  bulb: '吊り灯・球',
  chain: '吊り灯・鎖',
  doorGlow: '入口の冷光',
  doorCore: '入口の冷光・芯',
  seam: '床目地',
  rail: '床レール',
  channel: '整備溝',
  wall: '左壁',
  backWall: '奥壁',
  beam: '梁',
});

export const ARMOR_EDGE_CACHE_KEY = 'iron-shallows-r170-1+workshop-armor-edge-1';
export const WET_FLOOR_CACHE_KEY = 'workshop-wet-floor-1';

const EDGE_UNIFORM_NAMES = Object.freeze([
  'uEdgeWarmDir', 'uEdgeWarmColor', 'uEdgeCoolDir', 'uEdgeCoolColor', 'uEdgeGain',
]);
const WET_UNIFORM_NAMES = Object.freeze([
  'uReflectTex', 'uNoise', 'uWet', 'uReflMatrix', 'uReflTexel',
]);

// 装甲（甲殻装甲）専用のマテリアル。既存 surface() のシェーダーをそのまま通し、
// ベベル（vSalt.w）だけが吊り灯の暖色と入口の冷色を拾う項を足す。
// 濁った地金らしく、ムラ（gr）で光り方を鈍らせ、鏡面ではなく縁だけが光る。
export function createArmorEdgeMaterial(base) {
  const mat = base.clone();
  const baseCompile = base.onBeforeCompile;
  const uniforms = {
    uEdgeWarmDir: { value: new T.Vector3(-0.4, 0.6, 0.3) },
    uEdgeWarmColor: { value: new T.Color(0x000000) },
    uEdgeCoolDir: { value: new T.Vector3(0.2, 0.5, 0.8) },
    uEdgeCoolColor: { value: new T.Color(0x000000) },
    uEdgeGain: { value: 0 },
  };
  mat.onBeforeCompile = shader => {
    baseCompile(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader =
      'uniform vec3 uEdgeWarmDir; uniform vec3 uEdgeWarmColor; uniform vec3 uEdgeCoolDir; uniform vec3 uEdgeCoolColor; uniform float uEdgeGain;\n' +
      shader.fragmentShader;
    const chunk = `{
  // 濁った地金の縁（ベベル）だけが吊り灯と入口の縁光を拾う。
  float eLip = smoothstep(.10, .82, vSalt.w);
  vec3 eV = normalize(vViewPosition);
  float eRim = pow(1. - clamp(dot(normal, eV), 0., 1.), 2.4);
  float eW = clamp(dot(normal, uEdgeWarmDir) * .52 + .48, 0., 1.);
  float eC = clamp(dot(normal, uEdgeCoolDir) * .52 + .48, 0., 1.);
  float eCloud = .5 + .5 * smoothstep(.28, .72, gr.g * .55 + gr.r * .45);
  float ePolish = 1. - clamp(roughnessFactor, 0., 1.);
  vec3 eWarm = uEdgeWarmColor * (pow(eW, 2.6) * .92 + eRim * .40);
  vec3 eCool = uEdgeCoolColor * (pow(eC, 2.2) * .84 + eRim * .56);
  outgoingLight += uEdgeGain * eLip * eCloud * (eWarm + eCool) * (.30 + .70 * ePolish);
}
#include <opaque_fragment>`;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', chunk);
  };
  mat.customProgramCacheKey = () => ARMOR_EDGE_CACHE_KEY;
  mat.userData.edgeUniforms = uniforms;
  return mat;
}

// 整備床のマテリアル。濡れた斑（既存の砂鉄ノイズを再利用）で粗さを落とし、
// 映り込んだ工房（別カメラのレンダーターゲット）を浅く足す。全画面効果は使わない。
export function createWetFloorMaterial(reflectionTexture, noiseTexture) {
  const mat = new T.MeshStandardMaterial({ color: 0x2a3439, roughness: 0.88, metalness: 0.06 });
  const uniforms = {
    uReflectTex: { value: reflectionTexture },
    uNoise: { value: noiseTexture },
    uWet: { value: 0 },
    uReflMatrix: { value: new T.Matrix4() },
    uReflTexel: {
      value: new T.Vector2(1 / STAGE.reflection.width, 1 / STAGE.reflection.height),
    },
  };
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'uniform mat4 uReflMatrix; varying vec4 vReflCoord; varying vec3 vWetWorld;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vWetWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vReflCoord = uReflMatrix * vec4(vWetWorld, 1.0);`);
    shader.fragmentShader =
      'uniform sampler2D uReflectTex; uniform sampler2D uNoise; uniform float uWet; uniform vec2 uReflTexel; varying vec4 vReflCoord; varying vec3 vWetWorld;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 wq1 = texture2D(uNoise, vWetWorld.xz * vec2(.041, .059)).rgb;
  vec3 wq2 = texture2D(uNoise, vWetWorld.xz * vec2(.113, .079) + vec2(.31, .17)).rgb;
  float wPuddle = smoothstep(.50, .69, wq1.r * .62 + wq2.g * .38);
  wPuddle *= smoothstep(-7.8, -6.2, vWetWorld.z) * (1. - smoothstep(8.2, 8.9, vWetWorld.z));
  float wDamp = uWet * (.20 + .80 * wPuddle);
  diffuseColor.rgb *= mix(1., .56, wDamp);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor - wDamp * .64, .07, 1.0);`)
        .replace('#include <opaque_fragment>', `{
  vec2 wruv = vReflCoord.xy / max(vReflCoord.w, 1e-4);
  vec2 wwob = (wq2.rg - .5) * .016 * (.35 + wPuddle);
  float wt = uReflTexel.y;
  vec3 wRefl = texture2D(uReflectTex, wruv + wwob).rgb * .40
             + texture2D(uReflectTex, wruv + wwob + vec2(0., wt)).rgb * .20
             + texture2D(uReflectTex, wruv + wwob - vec2(0., wt)).rgb * .20
             + texture2D(uReflectTex, wruv + wwob + vec2(uReflTexel.x, 0.)).rgb * .10
             + texture2D(uReflectTex, wruv + wwob - vec2(uReflTexel.x, 0.)).rgb * .10;
  vec3 wV = normalize(vViewPosition);
  float wFres = .06 + .94 * pow(1. - clamp(dot(normal, wV), 0., 1.), 3.0);
  outgoingLight += wRefl * wDamp * wFres * .80;
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => WET_FLOOR_CACHE_KEY;
  mat.userData.wetUniforms = uniforms;
  return mat;
}

// 床（y = 0）に対してカメラを鏡映した仮想カメラ。カメラは固定なので毎回作らない。
export function mirrorCamera(camera, out = new T.PerspectiveCamera()) {
  out.fov = camera.fov;
  out.aspect = camera.aspect;
  out.near = camera.near;
  out.far = camera.far;
  out.position.set(camera.position.x, -camera.position.y, camera.position.z);
  const forward = new T.Vector3();
  camera.getWorldDirection(forward);
  const target = forward.multiplyScalar(10).add(camera.position);
  out.up.set(0, -1, 0);
  out.lookAt(target.x, -target.y, target.z);
  out.updateMatrixWorld(true);
  out.projectionMatrix.copy(camera.projectionMatrix);
  out.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  return out;
}

export function createWorkshopStage() {
  const scene = new T.Scene();
  scene.name = '工房・立体ライティング試作';
  scene.background = new T.Color(0x0b1115);
  scene.fog = new T.FogExp2(0x0b1115, 0.03);

  // --- 固定の 1 カメラ（A/B で動かさない） --------------------------------
  const camera = new T.PerspectiveCamera(
    STAGE.camera.fov, STAGE.camera.aspect, STAGE.camera.near, STAGE.camera.far);
  camera.name = '固定カメラ';
  camera.position.set(...STAGE.camera.position);
  camera.up.set(...STAGE.camera.up);
  camera.lookAt(new T.Vector3(...STAGE.camera.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const hall = STAGE.hall;
  const floorCfg = hall.floor;
  const wallCfg = hall.wall;
  const doorCfg = hall.door;
  const lampCfg = hall.lamp;
  const floorMinX = floorCfg.minX, floorMaxX = floorCfg.maxX;
  const floorMinZ = floorCfg.minZ, floorMaxZ = floorCfg.maxZ;
  const floorW = floorMaxX - floorMinX;
  const floorD = floorMaxZ - floorMinZ;
  const midX = (floorMinX + floorMaxX) / 2;
  const midZ = (floorMinZ + floorMaxZ) / 2;
  const ceilingY = wallCfg.ceilingY;
  const backZ = wallCfg.backZ;
  const leftX = wallCfg.leftX;

  // --- 既存 05_art の実 3D 車体（新規美術なし・画像なし） -------------------
  const kit = forge(T);
  const env = { uNoise: { value: noiseAtlas(T) }, uDay: { value: STAGE.vehicle.dayUniform }, uThermal: { value: 0 } };
  const baseMaterial = surface(T, env, 0.27, 0.59);
  const built = buildCart(kit, baseMaterial, { passenger: STAGE.vehicle.passenger });
  kit.clear();
  const car = built.car;
  car.name = STAGE_NAMES.car;
  car.position.set(...STAGE.vehicle.position);
  car.rotation.y = STAGE.vehicle.rotationY;
  scene.add(car);

  const shellMesh = car.getObjectByName(STAGE_NAMES.armor);
  if (!shellMesh) throw new Error('05_art の甲殻装甲が見つかりません');
  const edgeMaterial = createArmorEdgeMaterial(shellMesh.material);
  shellMesh.material = edgeMaterial;

  // --- 車輪の接地影（車体に追従する 6 枚の柔らかい楕円） --------------------
  const contactGeo = new T.PlaneGeometry(1.36, 1.92);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uContact: { value: 0 } },
    vertexShader: 'varying vec2 vContactUv; void main(){ vContactUv = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uContact; varying vec2 vContactUv; void main(){ vec2 q = vContactUv / vec2(.68, .96); float d = dot(q, q); float a = (1.0 - smoothstep(.16, 1.0, d)) * uContact; gl_FragColor = vec4(.010, .009, .008, a * .78); }',
  });
  const contactShadows = [];
  for (const side of [-1, 1]) {
    for (const z of hall.wheels.z) {
      const mark = new T.Mesh(contactGeo, contactMat);
      mark.name = STAGE_NAMES.contact;
      mark.position.set(side * hall.wheels.x, 0.012, z);
      mark.renderOrder = 2;
      mark.userData.wheel = Object.freeze({ side, z });
      car.add(mark);
      contactShadows.push(mark);
    }
  }

  // --- 浅い湿りの映り込み用ターゲットと整備床 -----------------------------
  const reflRT = new T.WebGLRenderTarget(
    STAGE.reflection.width, STAGE.reflection.height,
    { depthBuffer: true, stencilBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  reflRT.texture.colorSpace = T.LinearSRGBColorSpace;
  reflRT.texture.generateMipmaps = false;
  const floorMat = createWetFloorMaterial(reflRT.texture, env.uNoise.value);
  const floor = new T.Mesh(new T.PlaneGeometry(floorW, floorD), floorMat);
  floor.name = STAGE_NAMES.floor;
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(midX, 0, midZ);
  floor.receiveShadow = true;
  scene.add(floor);

  const reflCamera = mirrorCamera(camera);
  const bias = new T.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1);
  const reflMatrix = new T.Matrix4();
  reflMatrix.multiplyMatrices(bias, new T.Matrix4().multiplyMatrices(
    reflCamera.projectionMatrix, reflCamera.matrixWorldInverse));
  floorMat.userData.wetUniforms.uReflMatrix.value.copy(reflMatrix);

  // --- 工房の設え（既存素材の色に合わせた手続き形状だけ） -------------------
  const mats = {
    wall: new T.MeshStandardMaterial({ color: 0x27343a, roughness: 0.9, metalness: 0.04 }),
    wallLow: new T.MeshStandardMaterial({ color: 0x1b262b, roughness: 0.92, metalness: 0.04 }),
    beam: new T.MeshStandardMaterial({ color: 0x141d22, roughness: 0.85, metalness: 0.18 }),
    steel: new T.MeshStandardMaterial({ color: 0x39484e, roughness: 0.52, metalness: 0.55 }),
    darkSteel: new T.MeshStandardMaterial({ color: 0x1a2429, roughness: 0.62, metalness: 0.45 }),
    seam: new T.MeshStandardMaterial({ color: 0x0a1013, roughness: 1, metalness: 0 }),
    timber: new T.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.9, metalness: 0.02 }),
    crate: new T.MeshStandardMaterial({ color: 0x3c3325, roughness: 0.92, metalness: 0.02 }),
    rust: new T.MeshStandardMaterial({ color: 0x54301f, roughness: 0.8, metalness: 0.25 }),
    rubber: new T.MeshStandardMaterial({ color: 0x1c1d1e, roughness: 0.95, metalness: 0.02 }),
    shade: new T.MeshStandardMaterial({ color: 0x1d3832, roughness: 0.5, metalness: 0.55, side: T.DoubleSide }),
    coolGlow: new T.MeshBasicMaterial({ color: 0x8ab7dc, side: T.DoubleSide }),
    coolCore: new T.MeshBasicMaterial({ color: 0xa9d2ee, side: T.DoubleSide }),
  };
  const unitBox = new T.BoxGeometry(1, 1, 1);
  const structure = [];

  function addBox(name, mat, x, y, z, w, h, d, opts = {}) {
    const m = new T.Mesh(unitBox, mat);
    m.name = name;
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    scene.add(m);
    structure.push(m);
    return m;
  }
  function addMesh(name, geometry, mat, x, y, z, opts = {}) {
    const m = new T.Mesh(geometry, mat);
    m.name = name;
    m.position.set(x, y, z);
    if (opts.rotation) m.rotation.set(...opts.rotation);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    scene.add(m);
    structure.push(m);
    return m;
  }

  // 床目地（縦横の継ぎ目）と整備溝・床レール。奥へ収束する線が床の奥行きを作る。
  for (const x of [-5.6, -4.2, -2.8, 2.8, 4.2, 5.6]) {
    addBox(STAGE_NAMES.seam, mats.seam, x, 0.004, midZ, 0.035, 0.006, floorD - 0.8, { cast: false });
  }
  for (const z of [-7.4, -5.4, -3.4, -1.4, 0.6, 2.6, 4.6, 6.6, 8.6]) {
    addBox(STAGE_NAMES.seam, mats.seam, midX, 0.004, z, floorW - 0.8, 0.006, 0.035, { cast: false });
  }
  for (const x of [-1.62, 1.62]) {
    addBox(STAGE_NAMES.rail, mats.steel, x, 0.01, 0.5, 0.09, 0.016, 12.6, { cast: false });
  }
  addBox(STAGE_NAMES.channel, mats.seam, 0, 0.003, 0.25, 1.12, 0.006, 7.5, { cast: false });
  for (const sx of [-0.58, 0.58]) {
    addBox(`${STAGE_NAMES.channel}・縁`, mats.steel, sx, 0.012, 0.25, 0.07, 0.022, 7.6, { cast: false });
  }
  for (let i = 0; i < 15; i += 1) {
    addBox(`${STAGE_NAMES.channel}・格子`, mats.darkSteel, 0, 0.013, -3.25 + i * 0.5, 1.08, 0.014, 0.04, { cast: false });
  }

  // 左壁と奥壁（入口の開口を残す）。
  addBox(STAGE_NAMES.wall, mats.wall, leftX - 0.08, ceilingY / 2, 0, 0.16, ceilingY, backZ - floorMinZ, { cast: false });
  addBox(`${STAGE_NAMES.wall}・腰板`, mats.wallLow, leftX + 0.02, 0.45, 0, 0.05, 0.9, backZ - floorMinZ - 0.4, { cast: false });
  for (const z of [-8.4, -5.0, -1.6, 1.8, 5.2, 8.6]) {
    addBox(`${STAGE_NAMES.wall}・柱`, mats.wallLow, leftX + 0.06, ceilingY / 2, z, 0.22, ceilingY, 0.28, { cast: false });
  }
  addBox(STAGE_NAMES.backWall, mats.wall, (doorCfg.x1 + floorMaxX) / 2, ceilingY / 2, backZ + 0.08,
    floorMaxX - doorCfg.x1, ceilingY, 0.16, { cast: false });
  addBox(STAGE_NAMES.backWall, mats.wall, (floorMinX + doorCfg.x0) / 2, ceilingY / 2, backZ + 0.08,
    doorCfg.x0 - floorMinX, ceilingY, 0.16, { cast: false });
  addBox(STAGE_NAMES.backWall, mats.wall, (doorCfg.x0 + doorCfg.x1) / 2, (doorCfg.height + ceilingY) / 2,
    backZ + 0.08, doorCfg.x1 - doorCfg.x0, ceilingY - doorCfg.height, 0.16, { cast: false });
  const doorMid = (doorCfg.x0 + doorCfg.x1) / 2;
  const doorW = doorCfg.x1 - doorCfg.x0;
  addBox('入口枠', mats.darkSteel, doorCfg.x0 - 0.07, 1.75, backZ, 0.16, 3.5, 0.26);
  addBox('入口枠', mats.darkSteel, doorCfg.x1 + 0.07, 1.75, backZ, 0.16, 3.5, 0.26);
  addBox('入口枠', mats.darkSteel, doorMid, doorCfg.height + 0.11, backZ, doorW + 0.3, 0.2, 0.28);
  addBox('入口敷居', mats.steel, doorMid, 0.02, backZ - 0.1, doorW, 0.04, 0.18, { cast: false });
  addMesh(STAGE_NAMES.doorGlow, new T.PlaneGeometry(doorW - 0.12, doorCfg.height - 0.06),
    mats.coolGlow, doorMid, (doorCfg.height - 0.06) / 2 + 0.03, doorCfg.glowZ, { cast: false, receive: false });
  addMesh(STAGE_NAMES.doorCore, new T.PlaneGeometry(doorW * 0.56, doorCfg.height * 0.7),
    mats.coolCore, doorMid, doorCfg.height * 0.52, doorCfg.glowZ - 0.02, { cast: false, receive: false });

  // 天井の梁と桁（奥へ抜けるリズム）。
  for (const z of [-7.4, -5.0, -2.6, -0.2, 2.2, 4.6, 7.0, 8.9]) {
    addBox(STAGE_NAMES.beam, mats.beam, midX, ceilingY - 0.12, z, floorW, 0.24, 0.22, { cast: true, receive: false });
  }
  for (const x of [-3.3, 1.7]) {
    addBox(`${STAGE_NAMES.beam}・桁`, mats.beam, x, ceilingY - 0.05, midZ, 0.2, 0.2, floorD, { cast: false, receive: false });
  }
  // 吊り灯へ向かう天井配管（左壁から片側の灯りまで）。
  addMesh('天井配管', new T.CylinderGeometry(0.045, 0.045, leftX * -1 - Math.abs(lampCfg.x) + 0.2, 10),
    mats.darkSteel, (leftX + lampCfg.x) / 2, ceilingY - 0.28, lampCfg.z,
    { rotation: [0, 0, Math.PI / 2], cast: false, receive: false });

  // 片側の暖かな吊り灯（片側 = 画面右寄り・車体左側 x < 0 に吊る）。
  const lamp = new T.Group();
  lamp.name = STAGE_NAMES.lamp;
  lamp.position.set(lampCfg.x, 0, lampCfg.z);
  scene.add(lamp);
  const shadeGeo = new T.CylinderGeometry(lampCfg.shadeTopR, lampCfg.shadeBottomR, lampCfg.shadeH, 24, 1, true);
  const shade = new T.Mesh(shadeGeo, mats.shade);
  shade.name = `${STAGE_NAMES.lamp}・傘`;
  shade.position.y = (lampCfg.shadeBottomY + lampCfg.shadeTopY) / 2;
  shade.castShadow = true;
  lamp.add(shade);
  const cap = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 0.06, 16), mats.shade);
  cap.name = `${STAGE_NAMES.lamp}・座`;
  cap.position.y = lampCfg.shadeTopY + 0.02;
  cap.castShadow = true;
  lamp.add(cap);
  const chainLen = lampCfg.ceilingMountY - lampCfg.shadeTopY;
  const chain = new T.Mesh(new T.CylinderGeometry(lampCfg.chainR, lampCfg.chainR, chainLen, 8), mats.darkSteel);
  chain.name = STAGE_NAMES.chain;
  chain.position.y = lampCfg.shadeTopY + chainLen / 2;
  lamp.add(chain);
  const plate = new T.Mesh(unitBox, mats.darkSteel);
  plate.name = `${STAGE_NAMES.lamp}・天井座`;
  plate.scale.set(0.26, 0.05, 0.26);
  plate.position.y = lampCfg.ceilingMountY;
  lamp.add(plate);
  const bulbMat = new T.MeshStandardMaterial({
    color: 0xfff0d2, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.35, metalness: 0,
  });
  const bulb = new T.Mesh(new T.SphereGeometry(0.14, 18, 12), bulbMat);
  bulb.name = STAGE_NAMES.bulb;
  bulb.position.y = lampCfg.bulbY;
  lamp.add(bulb);
  structure.push(lamp);

  // 左壁際の作業台・道具掛け・部品棚・樽。
  addBox('作業台', mats.timber, -5.8, 0.92, 0.8, 1.25, 0.09, 2.9);
  addBox('作業台・棚', mats.timber, -5.8, 0.32, 0.8, 1.15, 0.05, 2.7);
  for (const z of [-0.55, 2.15]) for (const x of [-6.32, -5.28]) {
    addBox('作業台・脚', mats.steel, x, 0.46, z, 0.08, 0.9, 0.08);
  }
  addBox('道具箱', mats.rust, -5.78, 1.1, 0.2, 0.5, 0.27, 0.78);
  addBox('道具箱・蓋', mats.darkSteel, -5.78, 1.25, 0.2, 0.52, 0.04, 0.8);
  addBox('万力', mats.steel, -5.72, 1.08, 1.7, 0.26, 0.24, 0.3);
  addBox('部品箱', mats.crate, -5.72, 1.09, 2.0, 0.42, 0.25, 0.4);

  addBox('道具掛け', mats.darkSteel, leftX + 0.06, 2.25, 0.7, 0.06, 1.15, 3.4, { cast: false });
  for (let i = 0; i < 7; i += 1) {
    addBox('道具掛け・工具', mats.steel, leftX + 0.12, 2.62 - (i % 3) * 0.3, -0.5 + i * 0.42, 0.05, 0.34 - (i % 2) * 0.1, 0.07, { cast: false });
  }
  addMesh('コイル', new T.TorusGeometry(0.26, 0.05, 8, 20), mats.rust,
    leftX + 0.16, 2.05, 2.85, { rotation: [0, Math.PI / 2, 0] });

  for (const y of [0.5, 1.25, 2.0]) {
    addBox('部品棚', mats.steel, -6.15, y, 7.0, 0.8, 0.06, 2.8);
  }
  for (const z of [5.68, 8.32]) for (const x of [-6.5, -5.8]) {
    addBox('部品棚・柱', mats.darkSteel, x, 1.15, z, 0.08, 2.3, 0.08);
  }
  for (const [y, z, w] of [[0.92, 6.2, 0.7], [0.92, 7.7, 0.55], [1.67, 6.9, 0.85], [1.67, 7.9, 0.5], [2.42, 6.4, 0.6]]) {
    addBox('部品棚・箱', (z > 7.2 ? mats.rust : mats.crate), -6.15, y + 0.22, z, 0.62, 0.38, w);
  }

  for (const [x, z, mat] of [[-5.62, 4.5, mats.steel], [-5.05, 5.25, mats.darkSteel]]) {
    addMesh('樽', new T.CylinderGeometry(0.31, 0.31, 0.92, 16), mat, x, 0.46, z);
    for (const y of [0.25, 0.68]) {
      addMesh('樽・輪', new T.TorusGeometry(0.325, 0.022, 8, 20), mats.darkSteel, x, y, z, { rotation: [Math.PI / 2, 0, 0] });
    }
  }

  // 入口近くの木箱と、手前の工具台車・転がるタイヤ（奥行きの手前側）。
  for (const [x, y, z, w, h, d, mat] of [
    [0.1, 0.28, 7.9, 0.86, 0.56, 0.72, mats.crate],
    [0.25, 0.8, 7.95, 0.66, 0.46, 0.58, mats.rust],
    [1.35, 0.24, 8.2, 0.78, 0.48, 0.68, mats.crate],
  ]) {
    addBox('木箱', mat, x, y, z, w, h, d);
  }
  addBox('工具台車', mats.rust, 3.55, 0.42, 0.95, 0.85, 0.6, 1.45);
  addBox('工具台車・天板', mats.darkSteel, 3.55, 0.75, 0.95, 0.95, 0.06, 1.55);
  for (const z of [0.42, 1.48]) for (const x of [3.35, 3.75]) {
    addMesh('工具台車・輪', new T.CylinderGeometry(0.11, 0.11, 0.08, 12), mats.rubber, x, 0.11, z, { rotation: [0, 0, Math.PI / 2] });
  }
  addMesh('転がるタイヤ', new T.TorusGeometry(0.36, 0.14, 10, 22), mats.rubber, 3.95, 0.15, 1.9, { rotation: [-Math.PI / 2, 0, 0] });

  // 左壁の配管（天井へ上がる縦管と横管）。
  addMesh('配管', new T.CylinderGeometry(0.055, 0.055, backZ - floorMinZ - 0.6, 10), mats.darkSteel,
    leftX + 0.14, ceilingY - 0.42, 0, { rotation: [Math.PI / 2, 0, 0], cast: false, receive: false });
  addMesh('配管・縦', new T.CylinderGeometry(0.05, 0.05, ceilingY - 0.42, 10), mats.darkSteel,
    leftX + 0.14, (ceilingY - 0.42) / 2, 3.8, { cast: false, receive: false });

  // --- 灯り（暖：片側の吊り灯 / 冷：入口側の縁光 / 比較用の中立キー） --------
  const hemi = new T.HemisphereLight(0xffffff, 0x000000, 0);
  hemi.name = '環境光';
  scene.add(hemi);

  const key = new T.DirectionalLight(0xffffff, 0);
  key.name = '比較用キー';
  key.position.set(...STAGE.lights.A.key.position);
  key.target.position.set(...STAGE.lights.A.key.target);
  scene.add(key, key.target);

  const warm = new T.SpotLight(0xffffff, 0, hall.warm.distance, hall.warm.angle, hall.warm.penumbra, hall.warm.decay);
  warm.name = '吊り灯・暖';
  warm.position.set(...hall.warm.position);
  warm.target.position.set(...hall.warm.target);
  warm.castShadow = true;
  warm.shadow.mapSize.set(1024, 1024);
  warm.shadow.camera.near = 0.5;
  warm.shadow.camera.far = hall.warm.distance;
  warm.shadow.bias = -0.0007;
  warm.shadow.normalBias = 0.02;
  warm.shadow.radius = 3;
  scene.add(warm, warm.target);

  const cool = new T.DirectionalLight(0xffffff, 0);
  cool.name = '入口・冷縁光';
  cool.position.set(...hall.cool.position);
  cool.target.position.set(...hall.cool.target);
  scene.add(cool, cool.target);

  // 装甲の縁が拾う光の向き（ビュー空間）。カメラも灯りも固定なので事前に計算する。
  const carCenter = new T.Vector3(...STAGE.vehicle.position).add(new T.Vector3(0, 1.3, 0.1));
  function toViewDir(position) {
    return new T.Vector3(position[0], position[1], position[2])
      .sub(carCenter).normalize().transformDirection(camera.matrixWorldInverse);
  }
  const viewDirs = {
    warm: toViewDir(hall.warm.position),
    cool: toViewDir(hall.cool.position),
    key: toViewDir(STAGE.lights.A.key.position),
  };

  function applyLook(next) {
    if (!next || typeof next.signature !== 'string') throw new TypeError('resolveLook() の結果が必要です');
    look = next;
    // 環境光（B は A より弱い。全体を一律に明るくしない）。
    hemi.color.setHex(next.hemisphere.sky);
    hemi.groundColor.setHex(next.hemisphere.ground);
    hemi.intensity = next.hemisphere.intensity;

    // 灯り A: 中立キー。B では消灯。
    if (next.key) {
      key.color.setHex(next.key.color);
      key.position.set(...next.key.position);
      key.target.position.set(...next.key.target);
      key.intensity = next.key.intensity;
      key.visible = true;
    } else {
      key.intensity = 0;
      key.visible = false;
    }

    // 灯り B: 片側の暖かな吊り灯（影あり）。
    if (next.warmOn && next.warm) {
      const w = next.warm;
      warm.color.setHex(w.color);
      warm.intensity = w.intensity;
      warm.distance = w.distance;
      warm.angle = w.angle;
      warm.penumbra = w.penumbra;
      warm.decay = w.decay;
      warm.position.set(...w.position);
      warm.target.position.set(...w.target);
      warm.visible = true;
      warm.castShadow = true;
      warm.shadow.camera.far = w.distance;
    } else {
      warm.intensity = 0;
      warm.visible = false;
      warm.castShadow = false;
    }
    bulbMat.emissiveIntensity = next.bulbEmissive;

    // 灯り B: 入口（奥の開口）からの冷たい縁光。影は張らない。
    if (next.coolOn && next.cool) {
      const c = next.cool;
      cool.color.setHex(c.color);
      cool.intensity = c.intensity;
      cool.position.set(...c.position);
      cool.target.position.set(...c.target);
      cool.visible = true;
    } else {
      cool.intensity = 0;
      cool.visible = false;
    }

    // 床の湿り（反射の重み）と車輪の接地影。
    floorMat.userData.wetUniforms.uWet.value = next.wet;
    contactMat.uniforms.uContact.value = next.contact;

    // 装甲の見え方だけを既存 buildCart の update で切り替える（段取りは使わない）。
    built.update({
      armor: next.armorMesh,
      chassis: STAGE.vehicle.chassis,
      light: STAGE.vehicle.dayUniform,
      distance: 0,
      speed: 0,
      steering: 0,
      time: 0,
      thermal: false,
    });

    // 装甲の縁の光。灯りの軸が色と強さの基準、装甲の軸が強さ（素体では 0）を持つ。
    // C は同じ向き・同じ暖冷色のまま、既存の縁の強さだけを小幅に上げる。
    const eu = edgeMaterial.userData.edgeUniforms;
    if (next.warmOn && next.coolOn && next.warm && next.cool) {
      eu.uEdgeWarmDir.value.copy(viewDirs.warm);
      eu.uEdgeCoolDir.value.copy(viewDirs.cool);
      eu.uEdgeWarmColor.value.setHex(next.warm.color).multiplyScalar(next.edgeWarmGain);
      eu.uEdgeCoolColor.value.setHex(next.cool.color).multiplyScalar(next.edgeCoolGain);
    } else {
      eu.uEdgeWarmDir.value.copy(viewDirs.key);
      eu.uEdgeCoolDir.value.copy(viewDirs.key);
      eu.uEdgeWarmColor.value.setHex(STAGE.lights.A.key.color)
        .multiplyScalar(STAGE.edge.keyGain * STAGE.lights.A.key.intensity);
      eu.uEdgeCoolColor.value.setRGB(0, 0, 0);
    }
    eu.uEdgeGain.value = next.armorEdge;
  }

  let look = resolveLook(undefined);
  applyLook(look);

  // --- 描画（需要時のみ UI の scheduler から呼ばれる） ----------------------
  function setMirrorHidden(hidden) {
    floor.visible = !hidden;
    for (const mark of contactShadows) mark.visible = !hidden;
  }

  // 映り込みパス: 床と接地影を隠し、鏡映カメラでシーンを RT へ描く。
  // 床より下に形状は無いのでクリッピング平面は使わない。
  function renderReflection(renderer) {
    if (!look.reflection) return false;
    const prev = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
    setMirrorHidden(true);
    renderer.setRenderTarget(reflRT);
    renderer.render(scene, reflCamera);
    renderer.setRenderTarget(prev ?? null);
    setMirrorHidden(false);
    return true;
  }

  function render(renderer) {
    renderReflection(renderer);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  let disposed = false;
  function dispose() {
    if (disposed) return false;
    disposed = true;
    const seenGeo = new Set();
    const seenMat = new Set();
    scene.traverse(object => {
      if (object.geometry && !seenGeo.has(object.geometry)) {
        seenGeo.add(object.geometry);
        object.geometry.dispose();
      }
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        if (material && !seenMat.has(material)) {
          seenMat.add(material);
          material.dispose();
        }
      }
    });
    reflRT.dispose();
    env.uNoise.value.dispose();
    return true;
  }

  function snapshot() {
    let meshes = 0;
    let shadowCasters = 0;
    scene.traverse(object => {
      if (!object.isMesh) return;
      meshes += 1;
      if (object.castShadow) shadowCasters += 1;
    });
    return Object.freeze({
      look: look.signature,
      meshes,
      shadowCasters,
      contactShadows: contactShadows.length,
      lights: Object.freeze({ hemi: hemi.intensity, key: key.intensity, warm: warm.intensity, cool: cool.intensity }),
      wet: floorMat.userData.wetUniforms.uWet.value,
      armorEdgeGain: edgeMaterial.userData.edgeUniforms.uEdgeGain.value,
      shellVisible: shellMesh.visible,
    });
  }

  return Object.freeze({
    scene,
    camera,
    reflCamera,
    reflRT,
    car,
    floor,
    shellMesh,
    baseMaterial,
    edgeMaterial,
    contactMat,
    contactShadows: Object.freeze(contactShadows),
    bulbMat,
    lights: Object.freeze({ hemi, key, warm, cool }),
    structure: Object.freeze(structure),
    applyLook,
    renderReflection,
    render,
    dispose,
    snapshot,
    getLook: () => look,
  });
}
