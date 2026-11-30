/**
 * ABYSS DIVE — Phase 2: 完全 3D 背後視点・深海探査エンジン（Three.js）
 *
 * 2D 版『ABYSS DIVE』の広大な縦深海世界（表層サンゴ礁 → 薄明海草帯 → 深海棚 →
 * 狭洞窟・熱水火山帯 → 大空洞・マントル上層の楽園 → 最深海溝・BH 接続）を、
 * 背後視点の完全 3D 空間として再現する。
 *
 * 既存の純粋資産をそのまま活用:
 *   - world-biomes.js: sampleBiomeAt / zoneNameAt / depthMetersAt / formatDepthDisplay
 *   - tunnel-three.js: createSubmarineRig（マット塗装 3D 潜水艇＋PBR スポットライト）
 *   - ComfyUI + Depth Anything V2 の法線・発光付き WebP アセット群
 */

import * as THREE from '../vendor/three.module.min.js';
import { createSubmarineRig } from './tunnel-three.js?v=7';
import { createSolarPlasmaRealm } from './shaders/solar-plasma.js?v=2';
import { createJupiterSeaRealm } from './shaders/jupiter-sea.js?v=2';
import { attachGpuSway } from './shaders/gpu-sway.js?v=1';
import { createAudio3D } from './audio-3d.js?v=1';
import { createCabinIntermission } from './cabin-intermission.js?v=1';
import { createFloatingOrigin } from './engine-3d.js?v=1';
import { createChunkStreamer, disposeObjectTree } from './chunk-stream.js?v=1';
import { createEcoBridge } from './eco-bridge.js?v=1';
import { loadSharedGLB, instantiateGLBCreature } from './glb-swap.js?v=6';
import { createBoss, stepBoss, damageBoss, bossPose } from './eco-boss-rules.js?v=1';
import {
  createBoss as createLeviathan,
  stepBoss as stepLeviathan,
  damageBoss as damageLeviathan,
  leviathanPose,
} from './eco-leviathan-rules.js?v=1';
import { createRadioChat, SPEAKERS } from './radio-rules.js?v=3';
import { createResourceLedger, RESOURCE_KEY } from './resources.js?v=2';
import { storage } from '../../common/js/storage.js';
import { sampleBiomeAt, zoneNameAt, depthMetersAt, formatDepthDisplay } from './world-biomes.js?v=3';

const UPGRADE_3D_KEY = 'abyss_3d_upgrades_v1';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

// 3D ワールド Y（0 = 海面 .. -920 = マントル深部） ↔ world-biomes.js の worldY（0 .. 9200）
// 長旅の手応えを出すため 920m スケールへ拡張（1/10 の自然な距離進行＋狭い回廊⇔広大な外洋の緩急）
const WORLD_Y_SPAN = 9200;
const DEPTH_3D_SPAN = 920;
const depthY = (frac) => -frac * DEPTH_3D_SPAN;
const y3dToWorldY = (y3d) => clamp((-y3d / DEPTH_3D_SPAN) * WORLD_Y_SPAN, 0, WORLD_Y_SPAN);
const worldYToY3d = (wy) => -(clamp(wy, 0, WORLD_Y_SPAN) / WORLD_Y_SPAN) * DEPTH_3D_SPAN;

/**
 * 深度に応じた 3D 海底地形の横幅半径と中心蛇行を返す。
 *   - 0.00..0.16 (表層スタート〜導入回廊): 15〜18m の狭い海底回廊を抜けていく導入
 *   - 0.16..0.44 (薄明・外洋大海域): 一気に 86m 級の広大な外洋へ開け、自由に回遊できる開放空間！
 *   - 0.44..0.72 (熱水・火山帯): 再び 15〜19m へ絞られる緊迫の狭渓谷
 *   - 0.72..1.00 (マントル上層・楽園): 再び 92m 級の澄み切った巨大大空洞へ開ける！
 */
function canyonProfileAt(y3d) {
  const t = clamp(-y3d / DEPTH_3D_SPAN, 0, 1);
  const cx = Math.sin(t * Math.PI * 3.2) * 8.5 + Math.cos(t * Math.PI * 6.0) * 3.2;
  const cz = Math.cos(t * Math.PI * 2.6) * 7.5 - Math.sin(t * Math.PI * 5.4) * 2.8;

  const smooth = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); };
  let r;
  if (t < 0.14) {
    // スタート地点の狭い導入回廊
    r = lerp(15.5, 17.5, t / 0.14);
  } else if (t < 0.22) {
    // 回廊を抜けて一気に外洋大海域へ開ける！
    r = lerp(17.5, 86.0, smooth((t - 0.14) / 0.08));
  } else if (t < 0.38) {
    // 広大な外洋・回遊ゾーン（マンタや魚群と自由に泳げる！）
    r = 86.0 + Math.sin((t - 0.22) / 0.16 * Math.PI) * 10.0;
  } else if (t < 0.46) {
    // 熱水・火山帯の狭渓谷へ再び絞り込み
    r = lerp(86.0, 16.5, smooth((t - 0.38) / 0.08));
  } else if (t < 0.70) {
    // 熱水・火山帯の狭い渓谷・洞窟
    r = 16.5 + Math.sin((t - 0.46) / 0.24 * Math.PI * 2.0) * 2.4;
  } else if (t < 0.78) {
    // マントル楽園の大空洞へ一気に開放！
    r = lerp(17.0, 92.0, smooth((t - 0.70) / 0.08));
  } else {
    // マントル上層・果てしない楽園の海
    r = 92.0 + Math.sin((t - 0.78) / 0.22 * Math.PI) * 12.0;
  }
  return { cx, cz, r };
}

function createGlowTex(innerCol, midCol) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, innerCol);
  grad.addColorStop(0.38, midCol);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** 縦に深く沈み込む 3D 海底渓谷＆大海域シャフトメッシュを構築。 */
function buildAbyssShaft(textures) {
  const segY = 180;
  const segT = 36;
  const vertCount = (segY + 1) * (segT + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices = [];

  let vi = 0, ui = 0, ci = 0;
  for (let iy = 0; iy <= segY; iy++) {
    const fy = iy / segY;
    const y3d = 6.0 - fy * (DEPTH_3D_SPAN + 18.0);
    const prof = canyonProfileAt(y3d);

    // バイオームごとの岩盤色味（表層: 明るい砂岩青 / 中層: 暗玄武岩 / 熱水帯: 溶岩赤褐 / マントル: 蒼金鉱脈）
    const volcanic = Math.exp(-Math.pow((fy - 0.56) / 0.14, 2));
    const mantle = clamp((fy - 0.72) / 0.20, 0, 1);

    for (let it = 0; it <= segT; it++) {
      const ft = it / segT;
      const ang = ft * TAU;
      const crag =
        Math.sin(ang * 5.0 + y3d * 0.14) * Math.cos(y3d * 0.09 - ang * 3.0) * 1.45 +
        Math.sin(ang * 11.0 - y3d * 0.32) * 0.65 +
        Math.cos(ang * 3.0 + y3d * 0.22) * 0.90;
      const rad = prof.r + crag;

      positions[vi++] = prof.cx + Math.cos(ang) * rad;
      positions[vi++] = y3d;
      positions[vi++] = prof.cz + Math.sin(ang) * rad;

      uvs[ui++] = ft * 6.0;
      uvs[ui++] = fy * 68.0;

      const ao = 0.65 + 0.35 * clamp((crag + 2.2) / 4.4, 0, 1);
      const rCol = ao * (0.78 + volcanic * 0.52 + mantle * 0.12);
      const gCol = ao * (0.90 - volcanic * 0.24 + mantle * 0.28);
      const bCol = ao * (1.00 - volcanic * 0.42 + mantle * 0.32);
      colors[ci++] = rCol;
      colors[ci++] = gCol;
      colors[ci++] = bCol;
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let it = 0; it < segT; it++) {
      const a = iy * (segT + 1) + it;
      const b = a + (segT + 1);
      const c = b + 1;
      const d = a + 1;
      // 内向き法線
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // 360° 継ぎ目の法線を平均化
  const nAttr = geo.attributes.normal;
  for (let iy = 0; iy <= segY; iy++) {
    const i0 = iy * (segT + 1);
    const i1 = i0 + segT;
    const nx = nAttr.getX(i0) + nAttr.getX(i1);
    const ny = nAttr.getY(i0) + nAttr.getY(i1);
    const nz = nAttr.getZ(i0) + nAttr.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    nAttr.setXYZ(i0, nx / len, ny / len, nz / len);
    nAttr.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  nAttr.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: textures.wallAlbedo,
    normalMap: textures.wallNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    emissiveMap: textures.wallEmissive,
    emissive: new THREE.Color(0x30c8f0),
    emissiveIntensity: 1.15,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.10,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** 2 枚の交差板を 1 つの BufferGeometry（1 ドローコール）に結合して 360° 立体配置するヘルパー。 */
function createCrossProp(tex, normalTex, emissiveTex, width, height, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    normalMap: normalTex || null,
    emissiveMap: emissiveTex || null,
    emissive: new THREE.Color(opts.emissiveColor ?? (emissiveTex ? 0x62e8ff : 0x000000)),
    emissiveIntensity: opts.emissiveIntensity ?? (emissiveTex ? 1.2 : 0),
    transparent: true,
    alphaTest: 0.14,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const hw = width * 0.5, hh = height * 0.5;
  // 2 枚の直交クワッドを 1 ジオメトリに結合（ドローコール半減！）
  const positions = new Float32Array([
    -hw, -hh, 0,   hw, -hh, 0,   hw, hh, 0,  -hw, hh, 0,
     0, -hh, -hw,  0, -hh, hw,   0, hh, hw,   0, hh, -hw,
  ]);
  const normals = new Float32Array([
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return new THREE.Mesh(geo, mat);
}

/** 本物の 3D 立体深海魚メッシュ（どの角度・真上・真下から見ても完全 3D・尾びれが泳ぐ！）。 */
function createPredatorFish3D(bodyMat, finMat, lureMat) {
  const g = new THREE.Group();
  // 流線型の 3D 魚体（+Z が頭方向にして lookAt と一致させる）
  const bodyGeo = new THREE.SphereGeometry(0.42, 12, 10);
  bodyGeo.scale(0.52, 0.76, 2.25);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  g.add(body);

  // 背びれ＆左右胸びれ
  const dorsalGeo = new THREE.ConeGeometry(0.24, 0.72, 4);
  dorsalGeo.scale(0.18, 1.0, 1.35);
  dorsalGeo.rotateX(-0.55);
  const dorsal = new THREE.Mesh(dorsalGeo, finMat);
  dorsal.position.set(0, 0.36, -0.05);
  g.add(dorsal);

  const pecGeo = new THREE.BoxGeometry(0.62, 0.05, 0.28);
  for (const side of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, finMat);
    pec.position.set(side * 0.34, -0.08, 0.18);
    pec.rotation.y = -side * 0.42;
    pec.rotation.z = -side * 0.22;
    g.add(pec);
  }

  // アニメーションする 3D 尾びれ
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.88);
  const tailGeo = new THREE.ConeGeometry(0.36, 0.62, 4);
  tailGeo.scale(0.14, 1.0, 1.0);
  tailGeo.rotateX(Math.PI * 0.5);
  tailGeo.translate(0, 0, -0.26);
  const tail = new THREE.Mesh(tailGeo, finMat);
  tailPivot.add(tail);
  g.add(tailPivot);

  // 発光眼＆側面の発光器官（索敵・追跡時に赤橙へ変化）
  const eyeGeo = new THREE.SphereGeometry(0.068, 8, 8);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, lureMat);
    eye.position.set(side * 0.16, 0.08, 0.68);
    g.add(eye);
    for (let k = 0; k < 3; k++) {
      const dot = new THREE.Mesh(eyeGeo, lureMat);
      dot.scale.setScalar(0.65);
      dot.position.set(side * 0.20, -0.02, 0.32 - k * 0.34);
      g.add(dot);
    }
  }
  return { group: g, tailPivot };
}

/**
 * 完全 3D 背後視点・深海探査セッションを生成する。
 * @param {object} opts { container, onExit, onLaunchTunnel }
 */
export function createDive3D(opts) {
  const container = opts.container;
  const onExit = opts.onExit || (() => {});
  const onLaunchTunnel = opts.onLaunchTunnel || null;
  const embeddedMain = !!opts.embeddedMain;
  const onOpenMenu = opts.onOpenMenu || null;

  const rootEl = document.createElement('div');
  rootEl.className = 'd3d-root';
  rootEl.innerHTML = `
    <canvas class="d3d-canvas" id="d3d-canvas"></canvas>
    <div class="d3d-hud-top">
      <div class="d3d-zone-card">
        <div class="d3d-zone-name" id="d3d-zone">表層・サンゴ礁</div>
        <div class="d3d-depth-val" id="d3d-depth">30 m</div>
        <div class="d3d-hp-row">
          <div class="d3d-hp-track"><div class="d3d-hp-fill" id="d3d-hp-fill"></div></div>
          <span class="d3d-hp-txt" id="d3d-hp-txt">100</span>
        </div>
        <div class="d3d-heat-row hidden" id="d3d-heat-row">
          <span class="d3d-heat-lbl">熱</span>
          <div class="d3d-heat-track"><div class="d3d-heat-fill" id="d3d-heat-fill"></div></div>
        </div>
      </div>
      ${embeddedMain ? '' : `<div class="d3d-warp-bar" id="d3d-warps">
        <button type="button" class="d3d-pill active" data-wy="160">表層</button>
        <button type="button" class="d3d-pill" data-wy="2300">深海棚</button>
        <button type="button" class="d3d-pill" data-wy="5200">熱水帯</button>
        <button type="button" class="d3d-pill" data-wy="7900">マントル楽園</button>
        <button type="button" class="d3d-pill bh" data-action="bh">◉ BH</button>
        <button type="button" class="d3d-pill jupiter" data-action="jupiter">🪐 木星海</button>
        <button type="button" class="d3d-pill solar" data-action="solar">☀ 太陽内部</button>
      </div>`}
      <div class="d3d-right-meta">
        <span class="d3d-res" id="d3d-res">0</span>
        <button type="button" class="d3d-pill cabin" id="d3d-cabin-btn" title="船内ドック">🔧 船内</button>
        ${embeddedMain
          ? '<button type="button" class="d3d-pill menu-btn" id="d3d-menu-btn">☰</button>'
          : '<button type="button" class="d3d-pill" id="d3d-mute" title="音量切替">🔊</button><button type="button" class="d3d-exit-btn" id="d3d-exit">× 戻る</button>'}
      </div>
    </div>
    <button type="button" class="d3d-portal-prompt hidden" id="d3d-portal-prompt"></button>
    <div class="d3d-boss-bar hidden" id="d3d-boss-bar">
      <div class="d3d-boss-name" id="d3d-boss-name">地層背負いの巨蟹</div>
      <div class="d3d-boss-track"><div class="d3d-boss-fill" id="d3d-boss-fill"></div></div>
    </div>
    <div class="d3d-radio hidden" id="d3d-radio">
      <img class="d3d-radio-face" id="d3d-radio-face" alt="" />
      <div class="d3d-radio-body">
        <div class="d3d-radio-name" id="d3d-radio-name"></div>
        <div class="d3d-radio-text" id="d3d-radio-text"></div>
      </div>
    </div>
    <div class="d3d-hit-flash" id="d3d-hit-flash"></div>
    <div class="d3d-crosshair" id="d3d-crosshair"></div>
    <div class="d3d-stick-zone" id="d3d-stick-zone">
      <div class="d3d-stick-base" id="d3d-stick-base">
        <div class="d3d-stick-knob" id="d3d-stick-knob"></div>
      </div>
    </div>
    <div class="d3d-actions">
      <div class="d3d-throttle-row">
        <button type="button" class="d3d-act-btn thrust" id="d3d-btn-thrust">▲ 前進</button>
        <button type="button" class="d3d-act-btn reverse" id="d3d-btn-reverse">▼ 後退</button>
      </div>
      <button type="button" class="d3d-act-btn boost" id="d3d-btn-boost">⚡ 加速</button>
      <button type="button" class="d3d-act-btn fire" id="d3d-btn-fire">🔥 魚雷</button>
      <button type="button" class="d3d-act-btn flare" id="d3d-btn-flare">💡 照明弾</button>
    </div>
    <div class="d3d-mode-bar" id="d3d-modes">
      <button type="button" class="d3d-mode-btn speed active" data-mode="speed">⚡ 機動</button>
      <button type="button" class="d3d-mode-btn power" data-mode="power">🔥 パワー</button>
      <button type="button" class="d3d-mode-btn barrier" data-mode="barrier">🛡 バリア</button>
      <button type="button" class="d3d-mode-btn level" id="d3d-btn-level" title="水平に戻す (R)">⌖ 水平</button>
    </div>
    <div class="d3d-badge" id="d3d-badge">THREE-3D DIVE v4.3.0</div>
  `;
  container.appendChild(rootEl);

  const canvas = rootEl.querySelector('#d3d-canvas');
  const zoneEl = rootEl.querySelector('#d3d-zone');
  const depthEl = rootEl.querySelector('#d3d-depth');
  const hpFillEl = rootEl.querySelector('#d3d-hp-fill');
  const hpTxtEl = rootEl.querySelector('#d3d-hp-txt');
  const heatRowEl = rootEl.querySelector('#d3d-heat-row');
  const heatFillEl = rootEl.querySelector('#d3d-heat-fill');
  const resEl = rootEl.querySelector('#d3d-res');
  const cabinBtnEl = rootEl.querySelector('#d3d-cabin-btn');
  const badgeEl = rootEl.querySelector('#d3d-badge');
  const portalPromptEl = rootEl.querySelector('#d3d-portal-prompt');
  const bossBarEl = rootEl.querySelector('#d3d-boss-bar');
  const bossNameEl = rootEl.querySelector('#d3d-boss-name');
  const bossFillEl = rootEl.querySelector('#d3d-boss-fill');

  // 本編共通の資源台帳（game_studio_abyss_resources）＋ 3D 船内強化セーブ
  const ledger = createResourceLedger({
    load: () => storage.get(RESOURCE_KEY, 0),
    save: (v) => storage.set(RESOURCE_KEY, v),
  });
  const savedUpg = storage.get(UPGRADE_3D_KEY, null) || {};
  const upgrades = {
    speed:   clamp(Number(savedUpg.speed)   || 1, 1, 5),
    power:   clamp(Number(savedUpg.power)   || 1, 1, 5),
    barrier: clamp(Number(savedUpg.barrier) || 1, 1, 5),
    hull:    clamp(Number(savedUpg.hull)    || 1, 1, 5),
  };
  const saveUpgrades = () => storage.set(UPGRADE_3D_KEY, upgrades);
  let dockOpen = false;
  const radioEl = rootEl.querySelector('#d3d-radio');
  const radioFaceEl = rootEl.querySelector('#d3d-radio-face');
  const radioNameEl = rootEl.querySelector('#d3d-radio-name');
  const radioTextEl = rootEl.querySelector('#d3d-radio-text');
  const hitFlashEl = rootEl.querySelector('#d3d-hit-flash');
  const stickZone = rootEl.querySelector('#d3d-stick-zone');
  const stickBase = rootEl.querySelector('#d3d-stick-base');
  const stickKnob = rootEl.querySelector('#d3d-stick-knob');

  // ノンストップ無線会話（時間停止なし・操作中断なし）
  const radio = createRadioChat();
  let lastRadioKey = '';

  // Three.js レンダラー初期化
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0x0b5a78, 0.022);
  scene.fog = fog;
  scene.background = new THREE.Color(0x0b5a78);

  const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 240);
  const audio3d = createAudio3D(camera, scene);
  const unlockAudioOnce = () => audio3d.unlock();
  rootEl.addEventListener('pointerdown', unlockAudioOnce, { passive: true });

  function resize() {
    const w = rootEl.clientWidth || window.innerWidth;
    const h = rootEl.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // 環境光＆太陽光（表層ほど明るく、深海ほど減衰）
  const hemiLight = new THREE.HemisphereLight(0x88eeff, 0x0b2638, 1.3);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xd8fbff, 1.6);
  sunLight.position.set(12, 45, 8);
  scene.add(sunLight);

  // テクスチャ読み込み
  const loader = new THREE.TextureLoader();
  const loadTex = (rel, isSRGB = true, repeat = false) => {
    const tex = loader.load(new URL('../assets/' + rel, import.meta.url).href);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.anisotropy = 4;
    return tex;
  };
  const tex = {
    wallAlbedo: loadTex('tunnel_canyon_wall.webp', true, true),
    wallNormal: loadTex('tunnel_canyon_wall_n.webp', false, true),
    wallEmissive: loadTex('tunnel_canyon_wall_e.webp', true, true),
    coral: loadTex('flora_coral_cyan.webp'),
    coralN: loadTex('flora_coral_cyan_n.webp', false),
    coralE: loadTex('flora_coral_cyan_e.webp'),
    kelp: loadTex('flora_kelp.webp'),
    kelpN: loadTex('flora_kelp_n.webp', false),
    hallKelp: loadTex('hall_giant_kelp.webp'),
    hallKelpN: loadTex('hall_giant_kelp_n.webp', false),
    hallKelpE: loadTex('hall_giant_kelp_e.webp'),
    vent: loadTex('volcanic_vent.webp'),
    ventN: loadTex('volcanic_vent_n.webp', false),
    ventE: loadTex('volcanic_vent_e.webp'),
    stalactite: loadTex('cave_stalactite.webp'),
    stalactiteN: loadTex('cave_stalactite_n.webp', false),
    jelly: loadTex('creature_jelly.webp'),
    jellyE: loadTex('creature_jelly_e.webp'),
    manta: loadTex('creature_manta.webp'),
    mantaE: loadTex('creature_manta_e.webp'),
    lantern: loadTex('fish_lantern.webp'),
    lanternE: loadTex('fish_lantern_e.webp'),
    ruins: loadTex('mid_ruins_arch.webp'),
    ruinsN: loadTex('mid_ruins_arch_n.webp', false),
    dotCyan: createGlowTex('rgba(255,255,255,1)', 'rgba(130,238,255,0.65)'),
    dotGold: createGlowTex('rgba(255,252,220,1)', 'rgba(255,180,82,0.65)'),
  };

  // 1) 縦深海 3D 渓谷シャフト ＋ InstancedMesh 3D 岩柱・張り出し岩棚（1ドローコールで 48 個の立体地形！）
  const earthGroup = new THREE.Group();
  scene.add(earthGroup);
  const jupiterRealm = createJupiterSeaRealm();
  scene.add(jupiterRealm.group);
  const solarRealm = createSolarPlasmaRealm();
  scene.add(solarRealm.group);
  let activeRealm = 'earth'; // 'earth' | 'jupiter' | 'solar'

  // フローティング・オリジン（40,000 マイル対応 64bit 絶対座標オフセット管理）
  const floatingOrigin = createFloatingOrigin({ threshold: 48 });

  // 縦深海チャンクストリーマー（共有ジオメトリ＆共有マテリアルを使い回し、移動時のシェーダー再コンパイルによるカクつきを根絶！）
  const chunkRoot = new THREE.Group();
  earthGroup.add(chunkRoot);
  const sharedChunkGeo = new THREE.IcosahedronGeometry(0.42, 0);
  const sharedChunkMats = {
    shallow: new THREE.MeshStandardMaterial({ color: 0x62eeff, emissive: 0x24c6f0, emissiveIntensity: 1.15, roughness: 0.35, metalness: 0.2 }),
    volcanic: new THREE.MeshStandardMaterial({ color: 0xff8c52, emissive: 0xff5422, emissiveIntensity: 1.15, roughness: 0.35, metalness: 0.2 }),
    mantle: new THREE.MeshStandardMaterial({ color: 0xffe69c, emissive: 0xffc862, emissiveIntensity: 1.5, roughness: 0.35, metalness: 0.2 }),
  };
  const chunkStreamer = createChunkStreamer({
    chunkSize: 64,
    activeRadius: 2,
    minChunk: 0,
    maxChunk: Math.ceil(DEPTH_3D_SPAN / 64),
    buildChunk: (chunkIdx) => {
      const grp = new THREE.Group();
      const count = 16;
      const chunkFy = (chunkIdx * 64) / DEPTH_3D_SPAN;
      const mat = chunkFy >= 0.70 ? sharedChunkMats.mantle : ((chunkFy >= 0.44) ? sharedChunkMats.volcanic : sharedChunkMats.shallow);
      const inst = new THREE.InstancedMesh(sharedChunkGeo, mat, count);
      const dm = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const y3d = -(chunkIdx * 64 + (i + 0.5) * (64 / count));
        const pr = canyonProfileAt(y3d);
        const ang = (chunkIdx * 7.3 + i * 2.399963) % TAU;
        const rad = Math.min(pr.r - 3.0, 6.0 + (i % 5) * 6.5);
        dm.position.set(pr.cx + Math.cos(ang) * rad, y3d, pr.cz + Math.sin(ang) * rad);
        dm.rotation.set(i * 0.7, ang, i * 0.4);
        dm.scale.setScalar(0.65 + (i % 4) * 0.28);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      grp.add(inst);
      chunkRoot.add(grp);
      return grp;
    },
    disposeChunk: (grp) => {
      // 共有ジオメトリ・マテリアルは破棄せず、InstancedMesh のインスタンスバッファのみ安全解放
      chunkRoot.remove(grp);
      grp.traverse((o) => { if (o.isInstancedMesh && o.dispose) o.dispose(); });
    },
  });

  const shaft = buildAbyssShaft(tex);
  earthGroup.add(shaft.mesh);

  const LEDGE_COUNT = 48;
  const ledgeGeo = new THREE.DodecahedronGeometry(2.6, 1);
  ledgeGeo.scale(1.55, 0.58, 1.15);
  const ledgeMat = new THREE.MeshStandardMaterial({
    map: tex.wallAlbedo,
    normalMap: tex.wallNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.86,
    metalness: 0.12,
    color: 0x5c7c8e,
  });
  const ledgeInstanced = new THREE.InstancedMesh(ledgeGeo, ledgeMat, LEDGE_COUNT);
  const ledgeDummy = new THREE.Object3D();
  for (let i = 0; i < LEDGE_COUNT; i++) {
    const fy = 0.04 + (i / LEDGE_COUNT) * 0.92;
    const y3d = -fy * DEPTH_3D_SPAN;
    const prof = canyonProfileAt(y3d);
    const ang = (i * 2.399963 + 0.5) % TAU;
    const r = prof.r - 0.6;
    ledgeDummy.position.set(prof.cx + Math.cos(ang) * r, y3d, prof.cz + Math.sin(ang) * r);
    ledgeDummy.rotation.set((i % 3) * 0.25, ang, ((i + 1) % 3) * 0.18);
    const sc = 0.85 + (i % 4) * 0.45;
    ledgeDummy.scale.set(sc, sc * 0.85, sc);
    ledgeDummy.updateMatrix();
    ledgeInstanced.setMatrixAt(i, ledgeDummy.matrix);
  }
  ledgeInstanced.instanceMatrix.needsUpdate = true;
  scene.add(ledgeInstanced);

  // 1.3) 3D 横分岐（中央玄武岩分水嶺スパイア: 西=狭洞窟ルート / 東=熱水・火山帯ルート）
  const dividerGeo = new THREE.CylinderGeometry(2.6, 3.8, 92, 10, 12);
  const dPos = dividerGeo.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    const vx = dPos.getX(i), vy = dPos.getY(i), vz = dPos.getZ(i);
    const n = 1.0 + Math.sin(vy * 0.22 + vx * 0.8) * 0.22 + Math.cos(vy * 0.13 - vz * 0.7) * 0.16;
    dPos.setXYZ(i, vx * n, vy, vz * n);
  }
  dividerGeo.computeVertexNormals();
  const dividerProf = canyonProfileAt(-132);
  const dividerMesh = new THREE.Mesh(dividerGeo, ledgeMat);
  dividerMesh.position.set(dividerProf.cx, -132, dividerProf.cz);
  scene.add(dividerMesh);

  // 1.5) 父の物理的痕跡 2 箇所（スティングレー号パージ外装 / Mark I 仮設ドック溶接跡）
  const traces = [];
  function createTraceSite(id, y3d, ang, colHex) {
    const prof = canyonProfileAt(y3d);
    const r = prof.r - 3.6;
    const g = new THREE.Group();
    g.position.set(prof.cx + Math.cos(ang) * r, y3d, prof.cz + Math.sin(ang) * r);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.26, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x4b6270, metalness: 0.45, roughness: 0.58 })
    );
    plate.rotation.set(0.32, ang, -0.24);
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.9 })
    );
    beacon.position.y = 1.25;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.25;
    g.add(plate, beacon, ring);
    scene.add(g);
    traces.push({ id, group: g, beacon, ring, found: false });
  }
  createTraceSite('trace_stingray_hull', depthY(0.53), 1.1, 0xffc86e);
  createTraceSite('trace_mark1_weld', depthY(0.80), 4.2, 0x72f6ff);

  // 2) 海面＋ボリューメトリック太陽光シャフト（表層 0..38m）
  const surfaceGeo = new THREE.CircleGeometry(36, 40);
  surfaceGeo.rotateX(Math.PI * 0.5);
  const surfaceMat = new THREE.MeshBasicMaterial({
    color: 0x7ef2ff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
  surfaceMesh.position.set(0, 4.0, 0);
  scene.add(surfaceMesh);

  const godRays = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const r = 4.5 + (i % 3) * 4.2;
    const rayGeo = new THREE.CylinderGeometry(0.9, 3.8, 34, 12, 1, true);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x9cf8ff,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ray = new THREE.Mesh(rayGeo, rayMat);
    ray.position.set(Math.cos(a) * r, -13, Math.sin(a) * r);
    ray.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
    ray.rotation.x = 0.08;
    scene.add(ray);
    godRays.push(ray);
  }

  // 3) マントル上層の楽園（depthY(0.75..0.98)）：黄金＆蒼の巨大光柱（修羅 vs 楽園の対比！）
  const mantlePillars = [];
  const mantleMidY = depthY(0.86);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const prof = canyonProfileAt(mantleMidY);
    const pGeo = new THREE.CylinderGeometry(2.4, 5.2, 180, 12, 1, true);
    const pMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x62f4ff : 0xffdf8c,
      transparent: true,
      opacity: 0.052,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(pGeo, pMat);
    pillar.position.set(prof.cx + Math.cos(a) * 26.0, mantleMidY, prof.cz + Math.sin(a) * 26.0);
    scene.add(pillar);
    mantlePillars.push(pillar);
  }

  // 4) 第1基地ビーコン（表層）＆ 最深部 BH 突入ゲート
  const base1Y = -16;
  const base1Prof = canyonProfileAt(base1Y);
  const base1Group = new THREE.Group();
  base1Group.position.set(base1Prof.cx + 7.5, base1Y, base1Prof.cz - 4.0);
  const baseDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 20, 14, 0, TAU, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x324b5c, roughness: 0.55, metalness: 0.35 })
  );
  const basePad = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.6, 0.8, 20),
    new THREE.MeshStandardMaterial({ color: 0x263844, roughness: 0.7, metalness: 0.3 })
  );
  basePad.position.y = -0.35;
  const baseBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  baseBeacon.position.y = 2.6;
  const baseLight = new THREE.PointLight(0xffcf78, 12, 22, 1.5);
  baseLight.position.set(base1Group.position.x, base1Group.position.y + 3.0, base1Group.position.z);
  base1Group.add(baseDome, basePad, baseBeacon);
  scene.add(base1Group, baseLight);

  // 3D 空間内の 3 つの回廊＆BH 突入ポータル（物理接近またはボタンでシームレス遷移）
  const portals = [];

  // 4a) 下降海流回廊ゲート（熱水・火山帯の下部 → マントル楽園へ高速下降）
  const downGateY = depthY(0.70);
  const downProf = canyonProfileAt(downGateY);
  const downRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.8, 0.24, 12, 36),
    new THREE.MeshBasicMaterial({ color: 0x5ae8ff, transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  );
  downRing.rotation.x = Math.PI * 0.5;
  downRing.position.set(downProf.cx, downGateY, downProf.cz);
  scene.add(downRing);
  portals.push({
    theme: 'corridor_down',
    mesh: downRing,
    pos: downRing.position,
    promptText: '▼ 下降海流回廊へ進入（マントル楽園へ）',
    promptClass: 'corridor',
    enterDist: 4.5,
    promptDist: 12.5,
  });

  // 4b) 上昇海流リフトゲート（マントル楽園の西側端 → 表層基地へ高速帰還）
  const upGateY = depthY(0.82);
  const upProf = canyonProfileAt(upGateY);
  const upRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.22, 12, 36),
    new THREE.MeshBasicMaterial({ color: 0xffd984, transparent: true, opacity: 0.54, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  );
  upRing.rotation.x = Math.PI * 0.5;
  upRing.position.set(upProf.cx - 14.5, upGateY, upProf.cz - 3.5);
  scene.add(upRing);
  portals.push({
    theme: 'corridor_up',
    mesh: upRing,
    pos: upRing.position,
    promptText: '▲ 上昇海流リフトで帰還（表層基地へ）',
    promptClass: 'lift',
    enterDist: 4.3,
    promptDist: 12.0,
  });

  // 4c) 最深部のブラックホール境界ポータル（近づくと 3,960mi BH 突入へ接続！）
  const deepGateY = depthY(0.985);
  const deepProf = canyonProfileAt(deepGateY);
  const portalMat = new THREE.MeshBasicMaterial({
    color: 0xffb85c,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const portalMesh = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.36, 12, 40), portalMat);
  portalMesh.rotation.x = Math.PI * 0.5;
  portalMesh.position.set(deepProf.cx, deepGateY, deepProf.cz);
  const portalCore = new THREE.Mesh(
    new THREE.CircleGeometry(5.2, 32),
    new THREE.MeshBasicMaterial({ color: 0x05020c, side: THREE.DoubleSide })
  );
  portalCore.rotation.x = Math.PI * 0.5;
  portalCore.position.set(deepProf.cx, deepGateY - 0.2, deepProf.cz);
  const portalLight = new THREE.PointLight(0xffb85c, 22, 38, 1.4);
  portalLight.position.set(deepProf.cx, deepGateY + 4, deepProf.cz);
  scene.add(portalMesh, portalCore, portalLight);
  // 最深部 BH ポータルへ 3D 立体低音ドローンを配置
  audio3d.attachSpatialLoop(portalMesh, 'drone', { refDist: 10, maxDist: 55, volume: 0.72 });
  portals.push({
    theme: 'blackhole',
    mesh: portalMesh,
    pos: portalMesh.position,
    promptText: '◉ 3,960 マイル 宇宙境界・ブラックホール突入',
    promptClass: 'bh',
    enterDist: 5.0,
    promptDist: 14.5,
  });

  // 5) バイオームごとの 3D 環境プロップ（64 個を種類別 InstancedMesh 6 ドローコールへ集約＋GPU 頂点揺れ！）
  function createCrossQuadGeo(w, h) {
    const hw = w * 0.5;
    const pos = new Float32Array([
      -hw, 0, 0,   hw, 0, 0,   hw, h, 0,  -hw, h, 0,
      0, 0, -hw,   0, 0, hw,   0, h, hw,   0, h, -hw,
    ]);
    const uvs = new Float32Array([
      0, 0,  1, 0,  1, 1,  0, 1,
      0, 0,  1, 0,  1, 1,  0, 1,
    ]);
    const idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  const gpuSwayTime = { value: 0 };
  const propBuckets = {
    coral: [],
    kelp: [],
    ruins: [],
    vent: [],
    stalactite: [],
    hallKelp: [],
  };
  for (let i = 0; i < 64; i++) {
    const fy = (i + 0.5) / 64;
    const y3d = -6 - fy * (DEPTH_3D_SPAN - 12);
    const prof = canyonProfileAt(y3d);
    const ang = (i * 2.399963) % TAU;
    const wallR = prof.r - 1.3;
    const item = { x: prof.cx + Math.cos(ang) * wallR, y: y3d, z: prof.cz + Math.sin(ang) * wallR, rotY: ang + Math.PI * 0.5, scale: 1 };
    if (fy < 0.22) {
      if (i % 2 === 0) propBuckets.coral.push(item);
      else propBuckets.kelp.push(item);
    } else if (fy < 0.44) {
      if (i % 4 === 0) propBuckets.ruins.push(item);
      else { item.scale = 1.08; propBuckets.kelp.push(item); }
    } else if (fy < 0.72) {
      if (i % 2 === 0) propBuckets.vent.push(item);
      else propBuckets.stalactite.push(item);
    } else {
      if (i % 2 === 0) propBuckets.hallKelp.push(item);
      else { item.scale = 1.1; propBuckets.coral.push(item); }
    }
  }

  const propInstMeshes = [];
  function buildPropInstanced(items, w, h, map, normalMap, emissiveMap, opts = {}) {
    if (!items.length) return null;
    const geo = createCrossQuadGeo(w, h);
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap: normalMap || null,
      emissiveMap: emissiveMap || null,
      emissive: new THREE.Color(opts.emissiveColor ?? 0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: true,
      alphaTest: 0.14,
      roughness: 0.78,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    if (opts.sway) {
      attachGpuSway(mat, { amp: opts.swayAmp ?? 0.35, freq: opts.swayFreq ?? 1.4, timeUniform: gpuSwayTime });
    }
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    const dm = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dm.position.set(it.x, it.y - h * 0.45, it.z);
      dm.rotation.set(0, it.rotY, 0);
      dm.scale.setScalar(it.scale);
      dm.updateMatrix();
      inst.setMatrixAt(i, dm.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    earthGroup.add(inst);
    propInstMeshes.push(inst);
    return inst;
  }

  buildPropInstanced(propBuckets.coral, 4.4, 3.8, tex.coral, tex.coralN, tex.coralE, { emissiveColor: 0x4ae8ff, emissiveIntensity: 1.15 });
  buildPropInstanced(propBuckets.kelp, 3.6, 7.8, tex.kelp, tex.kelpN, null, { sway: true, swayAmp: 0.42, swayFreq: 1.45 });
  buildPropInstanced(propBuckets.ruins, 7.2, 6.2, tex.ruins, tex.ruinsN, null);
  buildPropInstanced(propBuckets.vent, 4.6, 6.4, tex.vent, tex.ventN, tex.ventE, { emissiveColor: 0xff6222, emissiveIntensity: 1.8 });
  buildPropInstanced(propBuckets.stalactite, 4.2, 5.8, tex.stalactite, tex.stalactiteN, null);
  buildPropInstanced(propBuckets.hallKelp, 5.2, 11.5, tex.hallKelp, tex.hallKelpN, tex.hallKelpE, { emissiveColor: 0x52f6ff, emissiveIntensity: 1.5, sway: true, swayAmp: 0.55, swayFreq: 1.15 });
  const allProps = propInstMeshes;

  // 6) 3D 生態系 AI 4分類（STORY.md §5: 無害群生 / 縄張り防衛 / 巡回索敵捕食者 / 巨大回遊型）
  const creatures = [];

  // ④ 巨大回遊・環境そのもの型: 表層〜薄明層を優雅に旋回する巨大マンタ
  const mantaMat = new THREE.MeshStandardMaterial({
    map: tex.manta,
    emissiveMap: tex.mantaE,
    emissive: new THREE.Color(0x6ae8ff),
    emissiveIntensity: 0.85,
    transparent: true,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
  });
  const mantaMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 6.6), mantaMat);
  mantaMesh.rotation.x = -Math.PI * 0.42;
  scene.add(mantaMesh);
  creatures.push({ kind: 'giant', mesh: mantaMesh, baseY: depthY(0.28), orbitR: 26.0, speed: 0.16, ph: 0, hp: 999, hostile: false, alive: true });

  // ① 無害・環境生物（InstancedMesh 1ドローコールで 180 匹の流線形 3D 発光魚を GPU 描画！）
  const SCHOOL_COUNT = 180;
  const fishGeo = new THREE.OctahedronGeometry(0.14, 0);
  fishGeo.scale(0.45, 0.75, 2.2);
  const fishMat = new THREE.MeshStandardMaterial({
    color: 0x8ef2ff,
    emissive: 0x38d8ff,
    emissiveIntensity: 0.9,
    roughness: 0.35,
  });
  const fishInstanced = new THREE.InstancedMesh(fishGeo, fishMat, SCHOOL_COUNT);
  fishInstanced.frustumCulled = false;
  const fishData = [];
  for (let i = 0; i < SCHOOL_COUNT; i++) {
    const flock = i % 6;
    const baseFy = [0.06, 0.14, 0.28, 0.76, 0.84, 0.91][flock];
    const y3d = -baseFy * DEPTH_3D_SPAN + (Math.random() - 0.5) * 9.0;
    const prof = canyonProfileAt(y3d);
    fishData.push({
      cx: prof.cx,
      cz: prof.cz,
      baseY: y3d,
      r: 3.0 + Math.random() * (prof.r - 5.5),
      ang: Math.random() * TAU,
      spd: (0.28 + Math.random() * 0.36) * (flock % 2 === 0 ? 1 : -1),
      bobPh: Math.random() * TAU,
      scale: 0.7 + Math.random() * 0.65,
    });
  }
  scene.add(fishInstanced);

  // ② 縄張り防衛型: 発光クラゲ（境界外は無害。近づくと発光脈動で威嚇し、居座ると防御パルス）
  for (let i = 0; i < 16; i++) {
    const fy = 0.10 + (i / 16) * 0.84;
    const y3d = -fy * DEPTH_3D_SPAN;
    const prof = canyonProfileAt(y3d);
    const ang = (i * 1.9) % TAU;
    const r = 2.5 + (i % 4) * 2.2;
    const isMantle = fy > 0.72;
    const baseCol = isMantle ? 0xffe494 : 0x5ae8ff;
    const jMesh = createCrossProp(tex.jelly, null, tex.jellyE, isMantle ? 2.4 : 1.9, isMantle ? 2.9 : 2.3, {
      emissiveColor: baseCol,
      emissiveIntensity: 1.4,
    });
    jMesh.position.set(prof.cx + Math.cos(ang) * r, y3d, prof.cz + Math.sin(ang) * r);
    scene.add(jMesh);
    creatures.push({
      kind: 'territorial',
      mesh: jMesh,
      mat: jMesh.material,
      baseCol: new THREE.Color(baseCol),
      warnCol: new THREE.Color(0xff96e8),
      baseY: y3d,
      cx: prof.cx,
      cz: prof.cz,
      orbitR: r,
      speed: 0.20 + (i % 3) * 0.07,
      ph: ang,
      peaceful: isMantle, // マントル楽園は穏やか（修羅 vs 楽園）
      alertT: 0,
      hp: 2,
      hostile: false,
      alive: true,
    });
  }

  // ③ 巡回・索敵捕食者: 本物の 3D 立体深海魚メッシュ（平面交差を廃止し真上・真下からも完全立体！）
  const predBodyMat = new THREE.MeshStandardMaterial({ color: 0x162430, roughness: 0.58, metalness: 0.22 });
  const predFinMat  = new THREE.MeshStandardMaterial({ color: 0x243b4c, roughness: 0.65, metalness: 0.15 });
  for (let i = 0; i < 14; i++) {
    const fy = 0.24 + (i / 14) * 0.46;
    const y3d = -fy * DEPTH_3D_SPAN;
    const prof = canyonProfileAt(y3d);
    const ang = (i * 2.6) % TAU;
    const r = 3.2 + (i % 3) * 2.4;
    const lureMat = new THREE.MeshStandardMaterial({
      color: 0xffb86c,
      emissive: 0xff9248,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const { group: fMesh, tailPivot } = createPredatorFish3D(predBodyMat, predFinMat, lureMat);
    fMesh.scale.setScalar(1.25);
    fMesh.position.set(prof.cx + Math.cos(ang) * r, y3d, prof.cz + Math.sin(ang) * r);
    scene.add(fMesh);
    creatures.push({
      kind: 'predator',
      mesh: fMesh,
      tailPivot,
      mat: lureMat,
      baseCol: new THREE.Color(0xff9248),
      huntCol: new THREE.Color(0xff3824),
      baseY: y3d,
      cx: prof.cx,
      cz: prof.cz,
      orbitR: r,
      speed: 0.52 + (i % 4) * 0.14,
      ph: ang,
      chasing: false,
      hp: 2,
      hostile: true,
      alive: true,
    });
  }

  // Hermes 納品 `.glb` 3D 生物の自動差し替え受け皿（assets/models/*.glb が登録されると即座に無縫差し替え）
  function attachGLBSwaps() {
    loadSharedGLB('predator_hunter').then((tpl) => {
      if (!tpl || destroyed) return;
      for (const c of creatures) {
        if (c.kind !== 'predator') continue;
        const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: true, rimHex: 0x3ec8f0 });
        root.position.copy(c.mesh.position);
        root.rotation.copy(c.mesh.rotation);
        root.scale.setScalar(1.15);
        root.visible = c.mesh.visible;
        scene.remove(c.mesh);
        scene.add(root);
        c.mesh = root;
        if (nodes.tailPivot) c.tailPivot = nodes.tailPivot;
        if (nodes.emissiveMat) c.mat = nodes.emissiveMat;
      }
    });
    loadSharedGLB('giant_manta').then((tpl) => {
      if (!tpl || destroyed) return;
      for (const c of creatures) {
        if (c.kind !== 'giant') continue;
        const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: false, rimHex: 0x5ae8ff });
        root.position.copy(c.mesh.position);
        root.visible = c.mesh.visible;
        scene.remove(c.mesh);
        scene.add(root);
        c.mesh = root;
        c.is3DManta = true;
        c.wingL = nodes.wingL;
        c.wingR = nodes.wingR;
        c.tailPivot = nodes.tailPivot;
      }
    });
    loadSharedGLB('jelly_territorial').then((tpl) => {
      if (!tpl || destroyed) return;
      for (const c of creatures) {
        if (c.kind !== 'territorial') continue;
        const { root, nodes } = instantiateGLBCreature(tpl, { rimHex: 0x72f6ff });
        root.position.copy(c.mesh.position);
        root.visible = c.mesh.visible;
        scene.remove(c.mesh);
        scene.add(root);
        c.mesh = root;
        c.bell = nodes.bell;
        if (nodes.emissiveMat) c.mat = nodes.emissiveMat;
      }
    });
    // H5 + H6: 深海巨大症「修羅」大型ボス（地層背負いの巨蟹）
    loadSharedGLB('boss_geocrab').then((tpl) => {
      if (!tpl || destroyed) return;
      const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: false, rimHex: 0xff8c42 });
      root.position.set(geoBoss.x, geoBoss.y, geoBoss.z);
      root.rotation.y = geoBoss.yaw;
      root.visible = activeRealm === 'earth' && !geoBoss.dead;
      scene.add(root);
      geoBossVisual.mesh = root;
      geoBossVisual.clawL = nodes.clawL;
      geoBossVisual.clawR = nodes.clawR;
      geoBossVisual.weakCore = nodes.weakCore;
      geoBossVisual.weakMat = nodes.emissiveMat;
    });
    // H9: 3D 環境ランドマーク 3 種（第1基地ドーム / 父とMark I仮設溶接ドック / 立体古代遺跡アーチ）
    loadSharedGLB('landmark_base1').then((tpl) => {
      if (!tpl || destroyed) return;
      const m = tpl.clone(true);
      m.scale.setScalar(0.85);
      m.position.y = -0.6;
      baseDome.visible = false;
      basePad.visible = false;
      baseBeacon.visible = false;
      base1Group.add(m);
    });
    loadSharedGLB('landmark_mark1_dock').then((tpl) => {
      if (!tpl || destroyed) return;
      const tr = traces.find((t) => t.id === 'trace_mark1_weld');
      if (!tr) return;
      const m = tpl.clone(true);
      m.scale.setScalar(0.88);
      m.position.y = -1.2;
      tr.group.add(m);
    });
    loadSharedGLB('landmark_ruins_arch').then((tpl) => {
      if (!tpl || destroyed) return;
      for (const archFy of [0.25, 0.76]) {
        const archY = depthY(archFy);
        const pr = canyonProfileAt(archY);
        const m = tpl.clone(true);
        m.position.set(pr.cx, archY - 4.8, pr.cz - 2.5);
        m.rotation.y = archFy < 0.5 ? 0.18 : -0.35;
        earthGroup.add(m);
      }
    });
    // H10: 木星内部海・リボンクラゲ（6 体）＆ 太陽内部海・フェニックスエイ（5 体）
    loadSharedGLB('jupiter_ribbon_jelly').then((tpl) => {
      if (!tpl || destroyed) return;
      for (let i = 0; i < 6; i++) {
        const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: false, rimHex: 0x76e8ff });
        const fy = 0.12 + (i / 6) * 0.78;
        const baseY = -fy * DEPTH_3D_SPAN;
        const orbitR = 7.5 + (i % 3) * 4.0;
        const ph = i * 1.15;
        root.position.set(Math.cos(ph) * orbitR, baseY, Math.sin(ph) * orbitR);
        jupiterRealm.group.add(root);
        jupiterFauna.push({ root, nodes, baseY, orbitR, ph, spd: 0.18 + (i % 3) * 0.05 });
      }
    });
    loadSharedGLB('solar_phoenix_ray').then((tpl) => {
      if (!tpl || destroyed) return;
      for (let i = 0; i < 5; i++) {
        const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: false, rimHex: 0xffc864 });
        const fy = 0.14 + (i / 5) * 0.74;
        const baseY = -fy * DEPTH_3D_SPAN;
        const orbitR = 11.0 + (i % 3) * 4.5;
        const ph = i * 1.35;
        root.position.set(Math.cos(ph) * orbitR, baseY, Math.sin(ph) * orbitR);
        solarRealm.group.add(root);
        solarFauna.push({ root, nodes, baseY, orbitR, ph, spd: 0.22 + (i % 2) * 0.07 });
      }
    });
    // H11: 大型ボス第 2 号「深淵リヴァイアサン」（全長 26m・4dc・マントル最深部空洞）
    loadSharedGLB('boss_leviathan').then((tpl) => {
      if (!tpl || destroyed) return;
      const { root, nodes } = instantiateGLBCreature(tpl, { flipForLookAt: false, rimHex: 0x62f4ff });
      root.position.set(levBoss.x, levBoss.y, levBoss.z);
      root.rotation.y = levBoss.yaw;
      root.visible = activeRealm === 'earth' && !levBoss.dead;
      if (nodes.weakCore) nodes.weakCore.visible = false; // 初回描画から予告中のみ表示を厳守
      // 口腔ビーム照射エフェクト（beam 攻撃中のみ表示）
      const beamGeo = new THREE.CylinderGeometry(0.45, 1.35, 44, 12, 1, true);
      beamGeo.rotateX(Math.PI * 0.5);
      beamGeo.translate(0, 0, -34);
      const beamMesh = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({ color: 0x72f6ff, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      beamMesh.visible = false;
      root.add(beamMesh);
      scene.add(root);
      levBossVisual.mesh = root;
      levBossVisual.nodes = nodes;
      levBossVisual.beamMesh = beamMesh;
    });
  }

  const jupiterFauna = [];
  const solarFauna = [];
  // H11: 最深部空洞（depthY(0.89)）に深淵リヴァイアサンを配置
  const levY = depthY(0.89);
  const levProf = canyonProfileAt(levY);
  let levBoss = createLeviathan({ x: levProf.cx, y: levY, z: levProf.cz - 10.0, yaw: 0.0, seed: 7 });
  const levBossVisual = { mesh: null, nodes: null, beamMesh: null };

  // H6: 地層背負いの巨蟹ボス（深海棚〜熱水帯の境界 depthY(0.46) に配置）
  const bossY = depthY(0.46);
  const bossProf = canyonProfileAt(bossY);
  let geoBoss = createBoss({ x: bossProf.cx + 4.5, y: bossY, z: bossProf.cz - 3.0, yaw: 0.4 });
  const geoBossVisual = { mesh: null, clawL: null, clawR: null, weakCore: null, weakMat: null };
  attachGLBSwaps();

  // Web Worker 生態系 AI ブリッジ（空間ハッシュ＋4分類 AI を別スレッドで実行、非対応時は自動フォールバック）
  const ecoBridge = createEcoBridge({
    fish: fishData,
    creatures: creatures.map((c) => {
      const pM = c.kind === 'giant' ? canyonProfileAt(c.baseY) : null;
      return {
        kind: c.kind,
        cx: pM ? pM.cx : c.cx,
        cz: pM ? pM.cz : c.cz,
        baseY: c.baseY,
        orbitR: c.orbitR,
        speed: c.speed,
        ph: c.ph || 0,
        peaceful: !!c.peaceful,
        alive: c.alive !== false,
        x: c.mesh.position.x,
        y: c.mesh.position.y,
        z: c.mesh.position.z,
      };
    }),
  });

  // 7) 回収できる深海鉱石クリスタル（InstancedMesh 1 ドローコールへ集約・近づくだけで自動回収）
  const CRYSTAL_COUNT = 24;
  const crystals = [];
  const crysGeo = new THREE.OctahedronGeometry(0.52, 0);
  const crysMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x22c8ff,
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.35,
  });
  const crystalInstanced = new THREE.InstancedMesh(crysGeo, crysMat, CRYSTAL_COUNT);
  const _crysCol = new THREE.Color();
  for (let i = 0; i < CRYSTAL_COUNT; i++) {
    const fy = 0.05 + (i / CRYSTAL_COUNT) * 0.90;
    const y3d = -fy * DEPTH_3D_SPAN;
    const prof = canyonProfileAt(y3d);
    const ang = (i * 2.1 + 0.7) % TAU;
    const r = 3.0 + (i % 4) * 2.0;
    const pos = new THREE.Vector3(prof.cx + Math.cos(ang) * r, y3d, prof.cz + Math.sin(ang) * r);
    _crysCol.setHex(fy > 0.70 ? 0xffe488 : 0x62f0ff);
    crystalInstanced.setColorAt(i, _crysCol);
    crystals.push({ pos, collected: false, value: 15 + Math.round(fy * 45) });
  }
  if (crystalInstanced.instanceColor) crystalInstanced.instanceColor.needsUpdate = true;
  earthGroup.add(crystalInstanced);

  // 8) 3D マリンスノー＆気泡パーティクル（カメラ周囲を常時周回）
  const P_COUNT = 260;
  const pPos = new Float32Array(P_COUNT * 3);
  for (let i = 0; i < P_COUNT; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 34;
    pPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xc2f6ff,
    map: tex.dotCyan,
    size: 0.26,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const waterPoints = new THREE.Points(pGeo, pMat);
  waterPoints.frustumCulled = false;
  scene.add(waterPoints);

  // 9) 自艇 3D リグ（Stage1 赤錆艇 → Stage2 メビウス艇 → Stage3 超臨界艇 → Stage4 完成形スティングレー規格へ進化！）
  const sub = createSubmarineRig();
  sub.root.scale.setScalar(2.8);
  sub.spotLight.distance = 48;
  sub.spotLight.intensity = 52;
  scene.add(sub.root);

  let currentSubStage = 1;
  const STAGE2_URL = new URL('../assets/models/submersible_stage2.glb', import.meta.url).href;
  const STAGE3_URL = new URL('../assets/models/submersible_stage3.glb', import.meta.url).href;
  const STAGE4_URL = new URL('../assets/models/stingray.glb', import.meta.url).href;
  function checkSubEvolution(minStage = 1) {
    const totalLv = upgrades.speed + upgrades.power + upgrades.barrier + upgrades.hull;
    let targetStage = Math.max(currentSubStage, minStage);
    if (totalLv >= 16) targetStage = Math.max(targetStage, 4);
    else if (totalLv >= 12 || activeRealm === 'solar') targetStage = Math.max(targetStage, 3);
    else if (totalLv >= 7 || activeRealm === 'jupiter') targetStage = Math.max(targetStage, 2);
    if (targetStage > currentSubStage) {
      currentSubStage = targetStage;
      if (currentSubStage === 4) sub.attachGLBModel(STAGE4_URL);
      else if (currentSubStage === 3) sub.attachGLBModel(STAGE3_URL);
      else if (currentSubStage === 2) sub.attachGLBModel(STAGE2_URL);
    }
  }
  if (opts.initialStage >= 4) checkSubEvolution(4);
  else if (opts.initialStage === 3) checkSubEvolution(3);
  else if (opts.initialStage === 2) checkSubEvolution(2);
  else checkSubEvolution(1);

  // H8: 第 5 章「太陽内部海」で父の愛機「スティングレー号」が並走・共闘する 3D 僚機
  const stingrayEscort = { root: null, prop: null, ring: null };
  loadSharedGLB('stingray').then((tpl) => {
    if (!tpl || destroyed) return;
    const grp = new THREE.Group();
    const model = tpl.clone(true);
    // 20m モデルを自艇と揃えたスケール（2.8 * 0.145 ≒ 0.406）へ調整
    model.scale.setScalar(0.406);
    model.traverse((o) => {
      if (o.name === 'Propeller') stingrayEscort.prop = o;
    });
    // 二重メビウス場の淡い黄金・蒼白同調リング
    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.08, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe49c, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ringMesh.rotation.x = Math.PI * 0.5;
    grp.add(model, ringMesh);
    grp.visible = activeRealm === 'solar';
    scene.add(grp);
    stingrayEscort.root = grp;
    stingrayEscort.ring = ringMesh;
  });

  // プレイヤー 3D 状態（ニュートラル時は完全静止ホバリング・船首ピッチ角は保持）
  const player = {
    pos: new THREE.Vector3(0, -10, 4),
    yaw: 0,          // ラジアン（0 = -Z 方向を向く）
    pitch: 0.0,      // 0 = 水平（正 = 上昇、負 = 下降。手を離しても角度を保持！）
    leveling: false, // ⌖ 水平ボタン押下時のみ滑らかに 0 へ戻す
    roll: 0,
    speed: 0,        // 現在の前後速度（正=前進、負=後退、ニュートラル時は 0 へ減衰）
    vSpeed: 0,       // 上下昇降速度
    thrustHeld: false,
    reverseHeld: false,
    cruiseDir: 0,    // トグル巡航: 1=前進巡航 / 0=静止 / -1=後退巡航
    fireHeld: false, // 魚雷長押し連射
    camShake: 0,     // 発射・命中・撃破の短いカメラシェイク
    boostT: 0,
    fireCd: 0,
    flareCd: 0,
    hp: 100 + (upgrades.hull - 1) * 25,
    maxHp: 100 + (upgrades.hull - 1) * 25,
    heat: 0,         // 熱水帯での熱負荷 (0..100)。バリアモードで断熱冷却！
    invulnT: 0,
    hitFlash: 0,
    guardFlash: 0,
  };

  function addResources(n) {
    ledger.add(n);
  }

  // アニメ調・船内インターミッション画面（背景イラスト＋3人の4コマ動きアニメ＋強化ドック）
  const cabin = createCabinIntermission({
    parentEl: rootEl,
    ledger,
    upgrades,
    getPlayer: () => player,
    onUpgrade: (key) => {
      upgrades[key]++;
      saveUpgrades();
      player.maxHp = 100 + (upgrades.hull - 1) * 25;
      if (key === 'hull') player.hp = player.maxHp;
      checkSubEvolution(1);
    },
    onRepair: () => {
      player.hp = player.maxHp;
      player.heat = 0;
    },
    onClose: () => { dockOpen = false; },
    playPing: () => audio3d.playSonarPing(),
  });

  function setDockOpen(next) {
    dockOpen = !!next;
    if (dockOpen) {
      player.thrustHeld = false;
      player.reverseHeld = false;
      player.speed = 0;
      player.vSpeed = 0;
      cabin.setOpen(true, getStatus().zone);
    } else {
      cabin.setOpen(false);
    }
  }

  function damagePlayer(amount) {
    if (player.invulnT > 0) return;
    const mW = sub.getModeState().weights;
    if (mW.barrier > 0.55) {
      // バリアモード展開中は被弾をガード！
      player.invulnT = 0.75;
      player.guardFlash = 0.85;
      audio3d.playSonarPing();
      return;
    }
    player.hp = Math.max(0, player.hp - amount);
    player.invulnT = 0.95;
    player.hitFlash = 0.95;
    audio3d.playTorpedoHit(player.pos);
    if (player.hp <= 0) {
      // 船体破損時は表層・第1基地へ緊急浮上（ソフトロック無し）
      player.hp = player.maxHp;
      warpToWorldY(160);
    }
  }

  // 3D 魚雷＆3D 照明弾＆多層爆発エフェクト・吹っ飛び演出（共有ジオメトリ＆固定ライトプールでコンパイルスパイクゼロ）
  const torpedoes = [];
  const sparks = [];
  const knockedEnemies = [];

  const torpGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.9, 8);
  torpGeo.rotateX(Math.PI * 0.5);
  const torpMat = new THREE.MeshBasicMaterial({ color: 0x9ef8ff });
  const flareGeo = new THREE.SphereGeometry(0.18, 10, 10);
  const flareMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const shockRingGeo = new THREE.TorusGeometry(0.55, 0.08, 8, 20);
  const debrisFragGeo = new THREE.OctahedronGeometry(0.22, 0);

  // 照明弾用 PointLight を起動時に 3 基固定プールで scene に常駐（visible=true のまま intensity=0 待機）
  // 動的に PointLight を add/remove すると NUM_POINT_LIGHTS が変化し全 PBR シェーダーが同期再コンパイルされて固まるため
  const FLARE_POOL_SIZE = 3;
  const flarePool = [];
  for (let i = 0; i < FLARE_POOL_SIZE; i++) {
    const group = new THREE.Group();
    group.position.set(0, -9999, 0);
    const orb = new THREE.Mesh(flareGeo, flareMat);
    orb.visible = false;
    const light = new THREE.PointLight(0xffc966, 0, 36, 1.35);
    group.add(orb, light);
    scene.add(group);
    flarePool.push({ group, orb, light, vel: new THREE.Vector3(), life: 0, active: false });
  }

  function fireTorpedo() {
    if (player.fireCd > 0) return;
    const mW = sub.getModeState().weights;
    const isPower = mW.power > 0.55;
    const fireMul = 1.0 - (upgrades.power - 1) * 0.11;
    player.fireCd = (isPower ? 0.20 : 0.30) * fireMul;
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')).normalize();
    // 前方の敵性魚への軽いオートエイム補助
    let bestTarget = null, bestDot = 0.86;
    for (const c of creatures) {
      if (!c.hostile || !c.alive) continue;
      const toC = c.mesh.position.clone().sub(player.pos);
      const dist = toC.length();
      if (dist > 36 || dist < 1) continue;
      const d = toC.divideScalar(dist).dot(dir);
      if (d > bestDot) { bestDot = d; bestTarget = c; }
    }
    if (bestTarget) {
      dir.copy(bestTarget.mesh.position).sub(player.pos).normalize();
    }
    // パワーモード時は左右の展開エミッターから 2 連装高威力斉射！
    const offsets = isPower ? [-0.45, 0.45] : [0];
    const rightVec = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, player.yaw, 0, 'YXZ'));
    for (const off of offsets) {
      const mesh = new THREE.Mesh(torpGeo, torpMat);
      mesh.position.copy(player.pos).addScaledVector(dir, 1.35).addScaledVector(rightVec, off);
      mesh.lookAt(mesh.position.clone().add(dir));
      scene.add(mesh);
      torpedoes.push({ mesh, dir: dir.clone(), dmg: (isPower ? 2 : 1) + Math.floor((upgrades.power - 1) * 0.6), life: 2.4 });
    }
    audio3d.playTorpedoFire();
    player.camShake = Math.max(player.camShake, 0.05);
  }

  function dropFlare() {
    if (player.flareCd > 0) return;
    player.flareCd = 0.9;
    // 固定プールから未使用（または最も寿命が短い）スロットを再利用（PointLight の add/remove ゼロ）
    let slot = flarePool.find((f) => !f.active);
    if (!slot) {
      slot = flarePool.reduce((oldest, cur) => (cur.life < oldest.life ? cur : oldest), flarePool[0]);
    }
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')).normalize();
    slot.group.position.copy(player.pos).addScaledVector(dir, 1.8);
    slot.orb.visible = true;
    slot.light.intensity = 28;
    slot.vel.copy(dir).multiplyScalar(7.5).add(new THREE.Vector3(0, -1.2, 0));
    slot.life = 10.0;
    slot.active = true;
    audio3d.playFlareIgnite();
  }

  const sparkGeo = new THREE.SphereGeometry(0.45, 8, 8);
  function spawnBurst(pos, colHex, power = 1.0) {
    // 1) 閃光コア球
    const core = new THREE.Mesh(
      sparkGeo,
      new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    core.position.copy(pos);
    core.scale.setScalar(0.75 * power);
    scene.add(core);
    sparks.push({ mesh: core, life: 0.36, maxLife: 0.36, grow: 6.2 * power, vel: null, spin: 0 });

    // 2) 広がる衝撃波リング
    const ring = new THREE.Mesh(
      shockRingGeo,
      new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.position.copy(pos);
    ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    ring.scale.setScalar(0.6 * power);
    scene.add(ring);
    sparks.push({ mesh: ring, life: 0.44, maxLife: 0.44, grow: 9.5 * power, vel: null, spin: 3.0 });

    // 3) 放射状に飛び散るデブリ／火花片（6 個）
    const fragCount = power >= 1.3 ? 8 : 5;
    for (let i = 0; i < fragCount; i++) {
      const f = new THREE.Mesh(
        debrisFragGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfff4c2 : colHex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      f.position.copy(pos);
      f.scale.setScalar(0.8 * power);
      const a = (i / fragCount) * TAU + Math.random() * 0.5;
      const el = (Math.random() - 0.35) * 1.4;
      const spd = (5.5 + Math.random() * 6.5) * power;
      const vel = new THREE.Vector3(Math.cos(a) * Math.cos(el) * spd, Math.sin(el) * spd, Math.sin(a) * Math.cos(el) * spd);
      scene.add(f);
      sparks.push({ mesh: f, life: 0.52, maxLife: 0.52, grow: -0.6, vel, spin: 8.5 });
    }
  }

  function setRealm(nextRealm) {
    activeRealm = (nextRealm === 'solar' || nextRealm === 'jupiter') ? nextRealm : 'earth';
    const isEarth = activeRealm === 'earth';
    const isJupiter = activeRealm === 'jupiter';
    const isSolar = activeRealm === 'solar';
    earthGroup.visible = isEarth;
    ledgeInstanced.visible = isEarth;
    dividerMesh.visible = isEarth;
    surfaceMesh.visible = isEarth;
    for (const r of godRays) r.visible = isEarth;
    for (const mp of mantlePillars) mp.visible = isEarth;
    base1Group.visible = isEarth;
    baseLight.intensity = isEarth ? 12 : 0;
    portalMesh.visible = isEarth;
    portalCore.visible = isEarth;
    portalLight.intensity = isEarth ? 22 : 0;
    downRing.visible = isEarth;
    upRing.visible = isEarth;
    for (const tr of traces) tr.group.visible = isEarth;
    for (const c of creatures) c.mesh.visible = isEarth && c.alive;
    if (geoBossVisual.mesh) geoBossVisual.mesh.visible = isEarth && !geoBoss.dead;
    if (levBossVisual.mesh) levBossVisual.mesh.visible = isEarth && !levBoss.dead;
    fishInstanced.visible = isEarth;
    jupiterRealm.group.visible = isJupiter;
    solarRealm.group.visible = isSolar;
    if (stingrayEscort.root) stingrayEscort.root.visible = isSolar;
    if (isSolar) checkSubEvolution(3);
    else if (isJupiter) checkSubEvolution(2);
    rootEl.querySelectorAll('.d3d-pill[data-action="jupiter"]').forEach((b) => b.classList.toggle('active', isJupiter));
    rootEl.querySelectorAll('.d3d-pill[data-action="solar"]').forEach((b) => b.classList.toggle('active', isSolar));
    if (!isEarth) {
      rootEl.querySelectorAll('.d3d-pill[data-wy]').forEach((b) => b.classList.remove('active'));
      player.pos.set(0, -30, 8);
      player.yaw = 0;
      player.pitch = -0.15;
      player.speed = 0;
      sub.setMode(isSolar ? 'barrier' : 'speed');
      const mId = isSolar ? 'barrier' : 'speed';
      rootEl.querySelectorAll('.d3d-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mId));
    }
  }

  function warpToWorldY(wy) {
    if (activeRealm !== 'earth') setRealm('earth');
    const y3d = worldYToY3d(wy);
    const prof = canyonProfileAt(y3d);
    // 分水嶺スパイア区間 (0.46..0.70) では東側の熱水ルートへ安全にワープ
    const xOff = (y3d < depthY(0.46) && y3d > depthY(0.70)) ? 4.8 : 0;
    player.pos.set(prof.cx + xOff, y3d, prof.cz + 2.5);
    player.yaw = 0;
    player.pitch = 0.0;
    player.speed = 0;
    player.vSpeed = 0;
    player.heat = 0;
    portalCooldown = 2.5;
    syncWarpButtons(wy);
  }

  let portalCooldown = 2.5;
  let activePortal = null;
  function enterTunnel(theme) {
    if (destroyed) return;
    const fromWorldY = y3dToWorldY(player.pos.y);
    destroy();
    if (onLaunchTunnel) onLaunchTunnel(theme, { fromWorldY });
    else onExit();
  }

  function syncWarpButtons(wy) {
    rootEl.querySelectorAll('.d3d-pill[data-wy]').forEach((b) => {
      const targetWy = Number(b.dataset.wy);
      b.classList.toggle('active', Math.abs(targetWy - wy) < 1200);
    });
  }

  function selectMode(modeId) {
    if (sub.setMode(modeId)) {
      audio3d.playSonarPing();
    }
    rootEl.querySelectorAll('.d3d-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === modeId);
    });
  }

  // 入力（キーボード + 仮想スティック + 右アクションボタン + 3モード切替）
  const keys = {};
  const onKeyDown = (e) => {
    audio3d.unlock();
    keys[e.code] = true;
    if (e.code === 'Escape' && dockOpen) { setDockOpen(false); return; }
    if (dockOpen) return;
    if (e.code === 'Space') fireTorpedo();
    if (e.code === 'KeyF') dropFlare();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') player.boostT = 1.2;
    if (e.code === 'Digit1') selectMode('speed');
    if (e.code === 'Digit2') selectMode('power');
    if (e.code === 'Digit3') selectMode('barrier');
    if (e.code === 'KeyR' || e.code === 'KeyC') { player.leveling = true; audio3d.playSonarPing(); }
    if (e.code === 'Enter' && activePortal) { enterTunnel(activePortal.theme); }
  };
  const onKeyUp = (e) => { keys[e.code] = false; };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const stick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  stickZone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    stick.active = true; stick.id = e.pointerId;
    stick.ox = e.clientX; stick.oy = e.clientY;
    stick.dx = 0; stick.dy = 0;
    stickZone.setPointerCapture(e.pointerId);
  });
  stickZone.addEventListener('pointermove', (e) => {
    if (!stick.active || e.pointerId !== stick.id) return;
    const maxR = 46;
    const dx = (e.clientX - stick.ox) / maxR;
    const dy = (e.clientY - stick.oy) / maxR;
    const m = Math.hypot(dx, dy);
    stick.dx = m > 1 ? dx / m : dx;
    stick.dy = m > 1 ? dy / m : dy;
    stickKnob.style.transform = `translate(${(stick.dx * 34).toFixed(1)}px, ${(stick.dy * 34).toFixed(1)}px)`;
  });
  const endStick = (e) => {
    if (e.pointerId === stick.id) {
      stick.active = false; stick.dx = 0; stick.dy = 0;
      stickKnob.style.transform = 'translate(0px, 0px)';
    }
  };
  stickZone.addEventListener('pointerup', endStick);
  stickZone.addEventListener('pointercancel', endStick);

  const thrustBtn = rootEl.querySelector('#d3d-btn-thrust');
  const reverseBtn = rootEl.querySelector('#d3d-btn-reverse');
  const setCruise = (dir) => {
    player.cruiseDir = dir;
    thrustBtn.classList.toggle('active', dir === 1);
    reverseBtn.classList.toggle('active', dir === -1);
    thrustBtn.textContent = dir === 1 ? '■ 停止' : '▲ 前進';
    reverseBtn.textContent = dir === -1 ? '■ 停止' : '▼ 後退';
  };
  thrustBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio3d.unlock();
    setCruise(player.cruiseDir === 1 ? 0 : 1);
  });
  reverseBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio3d.unlock();
    setCruise(player.cruiseDir === -1 ? 0 : -1);
  });

  const fireBtn = rootEl.querySelector('#d3d-btn-fire');
  const setFireHeld = (on) => {
    player.fireHeld = on;
    fireBtn.classList.toggle('active', on);
  };
  fireBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio3d.unlock();
    setFireHeld(true);
    fireTorpedo();
    fireBtn.setPointerCapture(e.pointerId);
  });
  fireBtn.addEventListener('pointerup', (e) => { e.stopPropagation(); setFireHeld(false); });
  fireBtn.addEventListener('pointercancel', () => setFireHeld(false));

  rootEl.querySelector('#d3d-btn-flare').addEventListener('pointerdown', (e) => { e.stopPropagation(); audio3d.unlock(); dropFlare(); });
  rootEl.querySelector('#d3d-btn-boost').addEventListener('pointerdown', (e) => { e.stopPropagation(); audio3d.unlock(); player.boostT = 1.4; });
  const muteBtn = rootEl.querySelector('#d3d-mute');
  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio3d.unlock();
      const next = !audio3d.isMuted();
      audio3d.setMuted(next);
      muteBtn.textContent = next ? '🔇' : '🔊';
    });
  }
  cabinBtnEl.addEventListener('click', (e) => { e.stopPropagation(); audio3d.unlock(); setDockOpen(!dockOpen); });
  const exitBtnEl = rootEl.querySelector('#d3d-exit');
  if (exitBtnEl) {
    exitBtnEl.addEventListener('click', (e) => { e.stopPropagation(); destroy(); onExit(); });
  }
  const menuBtnEl = rootEl.querySelector('#d3d-menu-btn');
  if (menuBtnEl && onOpenMenu) {
    menuBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      audio3d.unlock();
      onOpenMenu();
    });
  }
  portalPromptEl.addEventListener('click', (e) => {
    e.stopPropagation();
    audio3d.unlock();
    if (activePortal) enterTunnel(activePortal.theme);
  });

  rootEl.querySelectorAll('.d3d-mode-btn[data-mode]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio3d.unlock();
      selectMode(btn.dataset.mode);
    });
  });
  rootEl.querySelector('#d3d-btn-level').addEventListener('click', (e) => {
    e.stopPropagation();
    audio3d.unlock();
    player.leveling = true;
    audio3d.playSonarPing();
  });

  rootEl.querySelectorAll('.d3d-pill[data-wy], .d3d-pill[data-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio3d.unlock();
      if (btn.dataset.action === 'bh') {
        enterTunnel('blackhole');
        return;
      }
      if (btn.dataset.action === 'jupiter') {
        setRealm('jupiter');
        audio3d.playSonarPing();
        return;
      }
      if (btn.dataset.action === 'solar') {
        setRealm('solar');
        audio3d.playSonarPing();
        return;
      }
      if (btn.dataset.wy) {
        warpToWorldY(Number(btn.dataset.wy));
        audio3d.playSonarPing();
      }
    });
  });

  // URL パラメータ（テストラボ用 ?wy=5200&cabin=1 / ?realm=jupiter|solar&layer=0.5 等）
  if (opts.initialRealm === 'solar' || opts.initialRealm === 'jupiter') {
    setRealm(opts.initialRealm);
    if (Number.isFinite(opts.initialLayer)) {
      player.pos.y = -clamp(opts.initialLayer, 0, 1) * DEPTH_3D_SPAN;
    }
  } else if (Number.isFinite(opts.initialWorldY)) {
    warpToWorldY(opts.initialWorldY);
  }
  if (opts.openCabinOnStart) {
    setDockOpen(true);
  }

  // three-best-practices 準拠: シェーダーの事前非同期コンパイルで初回フレームのスパイクを防止
  if (typeof renderer.compileAsync === 'function') {
    renderer.compileAsync(scene, camera).catch(() => {});
  }

  let rafId = 0;
  let destroyed = false;
  let lastT = performance.now();
  let elapsed = 0;
  let fps = 60;
  // GC スパイク回避用の事前確保ワーク変数（three-best-practices 準拠）
  const colBg = new THREE.Color();
  const colVein = new THREE.Color();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _fwd = new THREE.Vector3();
  const _camBack = new THREE.Vector3();
  const _camTarget = new THREE.Vector3();
  const _lookTarget = new THREE.Vector3();
  const _camUp = new THREE.Vector3(0, 1, 0);
  const _tmpVec = new THREE.Vector3();
  const _dummy = new THREE.Object3D();
  // スプリングアーム・カメラ衝突判定用（壁・岩柱・岩棚がカメラと船体の間に入ったら手前へ自動引き寄せ）
  const _camRay = new THREE.Raycaster();
  const _camDir = new THREE.Vector3();
  const _camHits = [];
  const camColliders = [shaft.mesh, dividerMesh, ledgeInstanced];
  let curCamDist = 5.3;

  function loop(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(loop);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    if (dockOpen) {
      renderer.render(scene, camera);
      return;
    }
    elapsed += dt;
    fps = fps * 0.92 + (1 / dt) * 0.08;

    player.boostT = Math.max(0, player.boostT - dt);
    player.fireCd = Math.max(0, player.fireCd - dt);
    player.flareCd = Math.max(0, player.flareCd - dt);
    player.invulnT = Math.max(0, player.invulnT - dt);
    player.hitFlash = Math.max(0, player.hitFlash - dt * 2.4);
    player.guardFlash = Math.max(0, player.guardFlash - dt * 2.4);

    // 入力集計
    let ix = stick.active ? stick.dx : 0;
    let iy = stick.active ? stick.dy : 0;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (keys.KeyW || keys.ArrowUp) iy -= 1;
    if (keys.KeyS || keys.ArrowDown) iy += 1;
    ix = clamp(ix, -1, 1);
    iy = clamp(iy, -1, 1);

    // 背後視点 3D 操縦:
    // - ニュートラル（入力なし）なら完全静止ホバリング（勝手に前進しない）
    // - 上入力 (iy < 0 / W / ↑) = 上昇（非リバース！）
    // - 下入力 (iy > 0 / S / ↓) = 下降（非リバース！）
    // - 左/右入力 (ix) = 旋回
    // - ▲ 前進ボタン長押し（または KeyE / Shift / ⚡加速）= 向いている方向へ前進
    // 3モード物理変形を更新（変形中も操作・回避・発射は途切れない）
    sub.updateTransform(dt, elapsed);
    const mW = sub.getModeState().weights;
    const speedBonus = (1.0 + mW.speed * 0.35 - mW.barrier * 0.12) * (1.0 + (upgrades.speed - 1) * 0.10);
    const yawRate = (1.75 + mW.speed * 0.42) * (1.0 + (upgrades.speed - 1) * 0.08);

    player.yaw -= ix * yawRate * dt;
    // 船首の傾きは真下 (-89°)〜真上 (+85°) まで完全対応！手を離しても保持し、直下潜航が思いのまま
    if (Math.abs(iy) > 0.05) {
      player.leveling = false;
      player.pitch = clamp(player.pitch - iy * 1.65 * dt, -1.55, 1.48);
    } else if (player.leveling) {
      player.pitch = lerp(player.pitch, 0.0, Math.min(1, dt * 8.5));
      if (Math.abs(player.pitch) < 0.008) {
        player.pitch = 0.0;
        player.leveling = false;
      }
    }
    player.roll = lerp(player.roll, -ix * 0.45, Math.min(1, dt * 8));

    const boostAmt = Math.min(1, player.boostT / 0.6);
    const forwardInput = player.cruiseDir === 1 || player.thrustHeld || keys.KeyE || keys.ShiftLeft || keys.ShiftRight || boostAmt > 0.05;
    const reverseInput = !forwardInput && (player.cruiseDir === -1 || player.reverseHeld || keys.KeyQ || keys.KeyX);
    if ((player.fireHeld || keys.Space) && !dockOpen) fireTorpedo();
    player.camShake = Math.max(0, player.camShake - dt * 1.8);
    const targetSpd = boostAmt > 0.05
      ? (10.5 + boostAmt * 8.5) * speedBonus
      : (forwardInput ? 9.5 * speedBonus : (reverseInput ? -7.2 * speedBonus : 0.0));
    player.speed = lerp(player.speed, targetSpd, Math.min(1, dt * (Math.abs(targetSpd) > Math.abs(player.speed) ? 6.2 : 5.4)));

    // ニュートラル時は完全静止。前進・後退中は保持した船首角度のまま移動（撃ちながら後退 OK！）
    player.vSpeed = 0;

    _euler.set(player.pitch, player.yaw, 0, 'YXZ');
    _fwd.set(0, 0, -1).applyEuler(_euler).normalize();
    if (Math.abs(player.speed) > 0.02) {
      player.pos.addScaledVector(_fwd, player.speed * dt);
    }

    // 後退時の自動オブジェクト回避・回り込み（背後の岩壁・分水嶺・岩棚を検知して滑らかに横へ避ける！）
    if (player.speed < -0.25) {
      _tmpVec.copy(_fwd).negate();
      _camRay.set(player.pos, _tmpVec);
      _camRay.near = 0.5;
      _camRay.far = 4.6;
      _camHits.length = 0;
      _camRay.intersectObjects(camColliders, false, _camHits);
      if (_camHits.length > 0) {
        const hit = _camHits[0];
        const urgency = clamp((4.6 - hit.distance) / 4.1, 0, 1);
        // 渓谷中心方向へ滑らかに回り込む回避ベクトルを加算して引っかかりゼロ
        const avoidProf = canyonProfileAt(player.pos.y);
        const toCx = avoidProf.cx - player.pos.x;
        const toCz = avoidProf.cz - player.pos.z;
        const cLen = Math.hypot(toCx, toCz) || 1;
        // 分水嶺近くなら接線方向へ大きく回り込む
        const nearDiv = player.pos.y < depthY(0.46) && player.pos.y > depthY(0.70) &&
          Math.hypot(player.pos.x - dividerProf.cx, player.pos.z - dividerProf.cz) < 7.5;
        let slideX, slideZ;
        if (nearDiv) {
          const rx = player.pos.x - dividerProf.cx;
          const rz = player.pos.z - dividerProf.cz;
          const rLen = Math.hypot(rx, rz) || 1;
          slideX = (-rz / rLen) * 0.8 + (rx / rLen) * 0.6;
          slideZ = (rx / rLen) * 0.8 + (rz / rLen) * 0.6;
        } else {
          slideX = toCx / cLen;
          slideZ = toCz / cLen;
        }
        const avoidSpd = Math.abs(player.speed) * (0.65 + urgency * 0.85);
        player.pos.x += slideX * avoidSpd * dt;
        player.pos.z += slideZ * avoidSpd * dt;
      }
    }

    // 海面と最深部のクランプ＋3D 渓谷壁・中央分水嶺スパイアとの滑らかな押し戻し
    player.pos.y = clamp(player.pos.y, -DEPTH_3D_SPAN, -2.2);
    const prof = canyonProfileAt(player.pos.y);
    const dxW = player.pos.x - prof.cx;
    const dzW = player.pos.z - prof.cz;
    const distW = Math.hypot(dxW, dzW);
    const maxR = prof.r - 2.2;
    if (distW > maxR) {
      const k = maxR / (distW || 1);
      player.pos.x = prof.cx + dxW * k;
      player.pos.z = prof.cz + dzW * k;
    }
    // 中央分水嶺スパイア内部へのめり込み防止
    if (player.pos.y < depthY(0.46) && player.pos.y > depthY(0.70)) {
      const dDivX = player.pos.x - dividerProf.cx;
      const dDivZ = player.pos.z - dividerProf.cz;
      const dDiv = Math.hypot(dDivX, dDivZ);
      const minDivR = 4.4;
      if (dDiv < minDivR) {
        const inv = 1 / (dDiv || 0.001);
        player.pos.x = dividerProf.cx + (dDiv > 0.001 ? dDivX * inv : 1) * minDivR;
        player.pos.z = dividerProf.cz + (dDiv > 0.001 ? dDivZ * inv : 0) * minDivR;
      }
    }

    // 最深部の BH ポータルへ飛び込んだら BH 突入シーケンスへ自動遷移！
    if (player.pos.y < depthY(0.96) && player.pos.distanceTo(portalMesh.position) < 6.2 && onLaunchTunnel) {
      destroy();
      onLaunchTunnel('blackhole');
      return;
    }

    // 自艇 3D ポーズ更新（静止中はアイドリング、後退中はプロペラ逆回転）
    const moveFactor = clamp(Math.abs(player.speed) / 9.5, 0, 1.5);
    const propDir = player.speed < -0.2 ? -1 : 1;
    sub.root.position.copy(player.pos);
    sub.root.rotation.order = 'YXZ';
    sub.root.rotation.set(player.pitch, player.yaw, player.roll);
    sub.spinPropeller(dt * propDir * (2.5 + moveFactor * 18 + boostAmt * 22));
    sub.jet.scale.set(0.55 + moveFactor * 0.45 + boostAmt * 0.35, 0.55 + moveFactor * 0.45 + boostAmt * 0.35, 0.25 + moveFactor * 0.85 + boostAmt * 0.95);
    sub.jetMat.opacity = 0.08 + moveFactor * 0.28 + boostAmt * 0.42;

    // 3D 背後追従スプリングアーム・カメラ（真下 -89° 直下潜航でもジンバルロックせず真下を見下ろせる！）
    _euler.set(player.pitch * 0.92, player.yaw, 0, 'YXZ');
    _camBack.set(0, 0.92, 5.2).applyEuler(_euler);
    _camUp.set(0, 1, 0).applyEuler(_euler).normalize();
    const idealDist = _camBack.length();
    _camDir.copy(_camBack).divideScalar(idealDist);

    // 1) 船体中心からカメラ予定位置へレイキャスト（太陽内部海では遮蔽物なしで広大視界）
    let safeDist = idealDist;
    if (activeRealm === 'earth') {
      _camRay.set(player.pos, _camDir);
      _camRay.near = 0.4;
      _camRay.far = idealDist + 0.35;
      _camHits.length = 0;
      _camRay.intersectObjects(camColliders, false, _camHits);
      if (_camHits.length > 0) {
        safeDist = Math.max(1.65, _camHits[0].distance - 0.55);
      }
    }
    // 近づくときは即座に反応（視界を塞がない）、戻るときは滑らかに復帰
    const pullRate = safeDist < curCamDist ? 18.0 : 5.5;
    curCamDist = lerp(curCamDist, safeDist, Math.min(1, dt * pullRate));

    _camTarget.copy(player.pos).addScaledVector(_camDir, curCamDist);
    // 渓谷外壁の外へ飛び出さない安全クランプ
    const camProf = canyonProfileAt(_camTarget.y);
    const cDx = _camTarget.x - camProf.cx;
    const cDz = _camTarget.z - camProf.cz;
    const cDist = Math.hypot(cDx, cDz);
    const camMaxR = camProf.r - 1.1;
    if (cDist > camMaxR) {
      const ck = camMaxR / (cDist || 1);
      _camTarget.x = camProf.cx + cDx * ck;
      _camTarget.z = camProf.cz + cDz * ck;
    }
    camera.position.lerp(_camTarget, Math.min(1, dt * 14.0));
    if (player.camShake > 0.005) {
      const sh = player.camShake * 0.42;
      camera.position.x += (Math.random() - 0.5) * sh;
      camera.position.y += (Math.random() - 0.5) * sh;
    }
    camera.up.lerp(_camUp, Math.min(1, dt * 12.0)).normalize();
    _lookTarget.copy(player.pos).addScaledVector(_fwd, 9.5).addScaledVector(_camUp, -0.45);
    camera.lookAt(_lookTarget);

    // 2) 太陽内部海・木星内部海では熱水帯の熱負荷バーを非表示、カメラ FOV のみ更新
    camera.fov = lerp(camera.fov, 64 + boostAmt * 10, Math.min(1, dt * 7));
    camera.updateProjectionMatrix();

    // 深度バイオーム連動（world-biomes.js の公式パレット・濁度・環境光を 3D 空間へ完全同期！）
    const worldY = y3dToWorldY(player.pos.y);
    const biome = sampleBiomeAt(0, worldY);
    const depthFrac = clamp(-player.pos.y / DEPTH_3D_SPAN, 0, 1);
    const inMantle = depthFrac > 0.72;
    const inVolcanic = depthFrac > 0.44 && depthFrac <= 0.72;

    const [bgR, bgG, bgB] = biome.waterMid || [10, 42, 68];
    colBg.setRGB(bgR / 255, bgG / 255, bgB / 255);
    if (inVolcanic) colBg.lerp(new THREE.Color(0x1f0d0c), 0.55);
    if (inMantle) colBg.lerp(new THREE.Color(0x0b364a), 0.65);
    scene.background.copy(colBg);
    fog.color.copy(colBg);
    // マントル上層・外洋開放海域は遠くまで澄んで見渡せる広大な視界に！
    const inOpenOcean = prof.r > 40;
    fog.density = inMantle ? 0.0095 : (inOpenOcean ? 0.011 : lerp(0.018, 0.032, clamp(biome.turbidity ?? 0.5, 0, 1)));

    const sunFade = Math.exp(-depthFrac * 7.5);
    sunLight.intensity = 1.8 * sunFade;
    hemiLight.intensity = inMantle ? 1.05 : lerp(1.35, 0.42, clamp(depthFrac * 1.4, 0, 1));
    sub.spotLight.intensity = lerp(24, 68, clamp(depthFrac * 1.6, 0, 1)) + boostAmt * 20;

    if (inVolcanic) colVein.setHex(0xff5a22);
    else if (inMantle) colVein.setHex(0x62f4ff);
    else colVein.setHex(0x32c8f0);
    shaft.mat.emissive.copy(colVein);

    // フローティング・オリジン＆縦深海チャンクストリーミング更新（40,000 マイル対応）
    floatingOrigin.snapToWorld(player.pos);
    if (activeRealm === 'earth') {
      chunkStreamer.update(player.pos.y);
    }

    // GPU 頂点揺れ時間 uniform のみ 1 行更新（CPU 植物揺れループを完全撤廃！）
    gpuSwayTime.value = elapsed;

    // 騒音・出力レベル（静止やバリア時は低く、捕食者からステルス回避できる）
    const noiseFactor = clamp(0.35 + (player.speed / 12) * 0.75 + boostAmt * 0.6 - mW.barrier * 0.35, 0.25, 1.6);

    const ecoFrame = ecoBridge.update({
      dt,
      elapsed,
      playerPos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
      playerNoise: noiseFactor,
    });
    if (ecoFrame) {
      // ① 無害・群生魚（180 匹を 1 InstancedMesh へゼロアロケーション反映）
      const fBuf = ecoFrame.fishBuf;
      for (let i = 0; i < SCHOOL_COUNT; i++) {
        const o = i * 5;
        _dummy.position.set(fBuf[o], fBuf[o + 1], fBuf[o + 2]);
        _dummy.rotation.set(0, fBuf[o + 3], 0);
        _dummy.scale.setScalar(fBuf[o + 4]);
        _dummy.updateMatrix();
        fishInstanced.setMatrixAt(i, _dummy.matrix);
      }
      fishInstanced.instanceMatrix.needsUpdate = true;

      // ②〜④ 縄張りクラゲ・巡回捕食者・巨大回遊マンタ（距離カリング 54m で画面外ドローコールを完全削減！）
      const cBuf = ecoFrame.creatureBuf;
      const isEarthActive = activeRealm === 'earth';
      for (let i = 0; i < creatures.length; i++) {
        const c = creatures[i];
        const o = i * 10;
        const cx = cBuf[o], cy = cBuf[o + 1], cz = cBuf[o + 2];
        const rotY = cBuf[o + 3], rotZ = cBuf[o + 4];
        const lx = cBuf[o + 5], ly = cBuf[o + 6], lz = cBuf[o + 7];
        const stateFlag = cBuf[o + 8];
        const alertPulse = cBuf[o + 9];

        const dSqP = (cx - player.pos.x) ** 2 + (cy - player.pos.y) ** 2 + (cz - player.pos.z) ** 2;
        const cullSq = c.kind === 'giant' ? 85 * 85 : 54 * 54;
        const vis = isEarthActive && c.alive && dSqP < cullSq;
        c.mesh.visible = vis;
        if (!vis) continue;

        if (c.kind === 'giant') {
          c.mesh.position.set(cx, cy, cz);
          if (c.is3DManta) {
            c.mesh.rotation.set(0.08, rotZ, Math.sin(elapsed * 0.7) * 0.08);
          } else {
            c.mesh.rotation.z = rotZ;
          }
          if (c.wingL && c.wingR) {
            const flap = Math.sin(elapsed * 1.35) * 0.28;
            c.wingL.rotation.z = flap;
            c.wingR.rotation.z = -flap;
          }
          if (c.tailPivot) {
            c.tailPivot.rotation.x = Math.sin(elapsed * 1.35 - 0.6) * 0.14;
          }
        } else if (c.kind === 'territorial' && c.alive) {
          c.mesh.position.set(cx, cy, cz);
          c.mesh.rotation.y = rotY;
          if (c.bell) {
            const pSc = 1.0 + Math.sin(elapsed * 2.4 + c.ph) * 0.08;
            c.bell.scale.set(pSc, 1 / pSc, pSc);
          }
          if (stateFlag === 1) {
            c.mat.emissive.copy(c.baseCol).lerp(c.warnCol, alertPulse * 0.85);
            c.mat.emissiveIntensity = 1.6 + alertPulse * 1.6;
          } else {
            c.mat.emissive.copy(c.baseCol);
            c.mat.emissiveIntensity = 1.35;
          }
        } else if (c.kind === 'predator' && c.alive) {
          c.chasing = stateFlag === 2;
          c.mesh.position.set(cx, cy, cz);
          _tmpVec.set(lx, ly, lz);
          c.mesh.lookAt(_tmpVec);
          if (c.tailPivot) {
            c.tailPivot.rotation.y = Math.sin(elapsed * (c.chasing ? 14.0 : 7.5) + c.ph) * 0.42;
          }
          if (c.chasing) {
            c.mat.emissive.copy(c.huntCol);
            c.mat.emissiveIntensity = 2.1 + alertPulse * 0.5;
          } else {
            c.mat.emissive.copy(c.baseCol);
            c.mat.emissiveIntensity = 1.35;
          }
        }
      }
      if (ecoFrame.events && ecoFrame.events.length > 0) {
        for (let i = 0; i < ecoFrame.events.length; i++) {
          const ev = ecoFrame.events[i];
          if (ev.kind === 'territorial_pulse') {
            _tmpVec.set(ev.x, ev.y, ev.z);
            spawnBurst(_tmpVec, 0xff96e8);
          }
        }
      }
    }
    if (activeRealm === 'earth') {
      for (let i = 0; i < crystals.length; i++) {
        const cr = crystals[i];
        if (cr.collected) {
          _dummy.position.set(0, -9999, 0);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          crystalInstanced.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.copy(cr.pos);
        _dummy.rotation.set(0, elapsed * 1.8 + i * 0.5, 0);
        _dummy.scale.setScalar(1.0);
        _dummy.updateMatrix();
        crystalInstanced.setMatrixAt(i, _dummy.matrix);
        if (cr.pos.distanceToSquared(player.pos) < 6.2) {
          cr.collected = true;
          addResources(cr.value);
          spawnBurst(cr.pos, 0x8ef8ff);
          audio3d.playSonarPing();
        }
      }
      crystalInstanced.instanceMatrix.needsUpdate = true;
    }

    // 魚雷・照明弾・エフェクト更新
    for (let i = torpedoes.length - 1; i >= 0; i--) {
      const tr = torpedoes[i];
      tr.life -= dt;
      tr.mesh.position.addScaledVector(tr.dir, 34 * dt);
      let hit = false;
      for (let ci = 0; ci < creatures.length; ci++) {
        const c = creatures[ci];
        if (!c.hostile || !c.alive) continue;
        if (tr.mesh.position.distanceToSquared(c.mesh.position) < 4.5) {
          c.hp -= (tr.dmg || 1);
          hit = true;
          const killed = c.hp <= 0;
          spawnBurst(c.mesh.position, killed ? 0xff7832 : 0xffbe55, killed ? 1.55 : 0.95);
          audio3d.playTorpedoHit(c.mesh.position);
          player.camShake = Math.max(player.camShake, killed ? 0.28 : 0.14);
          if (killed) {
            c.alive = false;
            ecoBridge.setCreatureAlive(ci, false);
            addResources(35);
            // 撃破した敵がクルクル回転しながら後方へ豪快に吹っ飛ぶ爽快演出！
            knockedEnemies.push({
              mesh: c.mesh,
              vel: tr.dir.clone().multiplyScalar(17.5).add(new THREE.Vector3(0, 3.8, 0)),
              spinX: 7.5 + Math.random() * 5,
              spinY: 10.0 + Math.random() * 6,
              life: 0.65,
              maxLife: 0.65,
              initScale: c.mesh.scale.x || 1,
            });
          } else {
            // 命中ノックバック
            c.mesh.position.addScaledVector(tr.dir, 1.35);
          }
          break;
        }
      }
      // H5/H6: 巨蟹ボスへの魚雷命中判定（予告中 WeakCore 露出時は大ダメージ！）
      if (!hit && activeRealm === 'earth' && !geoBoss.dead && geoBossVisual.mesh) {
        const bdx = tr.mesh.position.x - geoBoss.x;
        const bdy = tr.mesh.position.y - (geoBoss.y + 3.5);
        const bdz = tr.mesh.position.z - geoBoss.z;
        if (bdx * bdx + bdy * bdy + bdz * bdz < 38.0) {
          const bPose = bossPose(geoBoss);
          const dealt = (tr.dmg || 1) * (bPose.weakExposed ? 55 : 16);
          const dmgRes = damageBoss(geoBoss, dealt);
          geoBoss = dmgRes.boss;
          hit = true;
          spawnBurst(tr.mesh.position, bPose.weakExposed ? 0xffef78 : 0xff8844);
          audio3d.playTorpedoHit(tr.mesh.position);
          if (geoBoss.dead) {
            geoBossVisual.mesh.visible = false;
            addResources(250);
            audio3d.playSonarPing();
          }
        }
      }
      // H11: 深淵リヴァイアサンへの魚雷命中判定（予告中 WeakCore 露出時は大ダメージ！）
      if (!hit && activeRealm === 'earth' && !levBoss.dead && levBossVisual.mesh) {
        const ldx = tr.mesh.position.x - levBoss.x;
        const ldy = tr.mesh.position.y - levBoss.y;
        const ldz = tr.mesh.position.z - levBoss.z;
        if (ldx * ldx + ldy * ldy + ldz * ldz < 95.0) {
          const lPose = leviathanPose(levBoss);
          const dealt = (tr.dmg || 1) * (lPose.weakExposed ? 75 : 20);
          const dmgRes = damageLeviathan(levBoss, dealt);
          levBoss = dmgRes.boss;
          hit = true;
          spawnBurst(tr.mesh.position, lPose.weakExposed ? 0x72f6ff : 0xffaa44);
          audio3d.playTorpedoHit(tr.mesh.position);
          if (levBoss.dead) {
            levBossVisual.mesh.visible = false;
            addResources(500);
            audio3d.playSonarPing();
          }
        }
      }
      if (hit || tr.life <= 0) {
        scene.remove(tr.mesh);
        torpedoes.splice(i, 1);
      }
    }
    for (let i = 0; i < flarePool.length; i++) {
      const fl = flarePool[i];
      if (!fl.active) continue;
      fl.life -= dt;
      fl.vel.multiplyScalar(Math.pow(0.28, dt));
      fl.vel.y -= 1.6 * dt;
      fl.group.position.addScaledVector(fl.vel, dt);
      if (fl.life <= 0) {
        fl.active = false;
        fl.life = 0;
        fl.light.intensity = 0;
        fl.orb.visible = false;
        fl.group.position.set(0, -9999, 0);
      } else {
        fl.light.intensity = 28 * clamp(fl.life / 2.5, 0, 1) * (0.92 + 0.08 * Math.sin(elapsed * 22 + i));
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life -= dt;
      if (sp.vel) {
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.vel.multiplyScalar(Math.pow(0.18, dt));
      }
      if (sp.grow > 0) sp.mesh.scale.addScalar(dt * sp.grow);
      else if (sp.grow < 0) sp.mesh.scale.multiplyScalar(Math.max(0.05, 1 + dt * sp.grow));
      if (sp.spin) {
        sp.mesh.rotation.x += dt * sp.spin;
        sp.mesh.rotation.y += dt * sp.spin * 0.7;
      }
      sp.mesh.material.opacity = clamp(sp.life / (sp.maxLife || 0.42), 0, 1);
      if (sp.life <= 0) {
        scene.remove(sp.mesh);
        if (sp.mesh.material) sp.mesh.material.dispose();
        sparks.splice(i, 1);
      }
    }
    // 撃破されて吹っ飛ぶ敵の回転・縮小アニメ
    for (let i = knockedEnemies.length - 1; i >= 0; i--) {
      const ke = knockedEnemies[i];
      ke.life -= dt;
      ke.mesh.visible = true;
      ke.mesh.position.addScaledVector(ke.vel, dt);
      ke.vel.multiplyScalar(Math.pow(0.24, dt));
      ke.mesh.rotation.x += ke.spinX * dt;
      ke.mesh.rotation.y += ke.spinY * dt;
      const frac = clamp(ke.life / ke.maxLife, 0, 1);
      ke.mesh.scale.setScalar(ke.initScale * (0.25 + 0.75 * frac));
      if (ke.life <= 0) {
        ke.mesh.visible = false;
        ke.mesh.scale.setScalar(ke.initScale);
        spawnBurst(ke.mesh.position, 0xffaa44, 1.15);
        knockedEnemies.splice(i, 1);
      }
    }

    // 水中パーティクルをプレイヤー周囲へループ再配置
    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < P_COUNT; i++) {
      let x = arr[i * 3] - player.pos.x;
      let y = arr[i * 3 + 1] - player.pos.y;
      let z = arr[i * 3 + 2] - player.pos.z;
      if (x > 17) x -= 34; else if (x < -17) x += 34;
      if (y > 14) y -= 28; else if (y < -14) y += 28;
      if (z > 17) z -= 34; else if (z < -17) z += 34;
      arr[i * 3] = player.pos.x + x;
      arr[i * 3 + 1] = player.pos.y + y;
      arr[i * 3 + 2] = player.pos.z + z;
    }
    pGeo.attributes.position.needsUpdate = true;
    portalCooldown = Math.max(0, portalCooldown - dt);
    let nearPortal = null;
    for (const pt of portals) {
      pt.mesh.rotation.z = elapsed * (pt.theme === 'corridor_up' ? -1.1 : 0.9);
      const d = pt.pos.distanceTo(player.pos);
      if (portalCooldown <= 0 && d < pt.enterDist) {
        enterTunnel(pt.theme);
        return;
      }
      if (d < pt.promptDist && !nearPortal) nearPortal = pt;
    }
    activePortal = nearPortal;
    if (activePortal) {
      portalPromptEl.textContent = activePortal.promptText;
      portalPromptEl.className = `d3d-portal-prompt ${activePortal.promptClass}`;
    } else {
      portalPromptEl.classList.add('hidden');
    }

    // H6: 地層背負いの巨蟹ボス ＆ H11: 深淵リヴァイアサン AI ステップ
    if (activeRealm === 'earth') {
      let activeHudBoss = null;
      if (!geoBoss.dead) {
        const bRes = stepBoss(geoBoss, {
          dt,
          playerPos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
          playerMode: sub.getModeState().target,
          playerAlive: player.hp > 0,
        });
        geoBoss = bRes.boss;
        const pose = bossPose(geoBoss);
        if (geoBossVisual.mesh) {
          geoBossVisual.mesh.position.set(geoBoss.x, geoBoss.y, geoBoss.z);
          geoBossVisual.mesh.rotation.y = geoBoss.yaw;
          if (geoBossVisual.clawL) geoBossVisual.clawL.rotation.x = pose.clawL;
          if (geoBossVisual.clawR) geoBossVisual.clawR.rotation.x = pose.clawR;
          if (geoBossVisual.weakCore) geoBossVisual.weakCore.visible = pose.weakExposed;
          if (geoBossVisual.weakMat && geoBossVisual.weakMat.emissiveIntensity !== undefined) {
            geoBossVisual.weakMat.emissiveIntensity = pose.weakExposed ? (1.6 + pose.coreGlow * 2.2) : 0.0;
          }
        }
        for (const ev of bRes.events) {
          if (ev.type === 'boss_strike_damage') {
            damagePlayer(ev.damage);
          } else if (ev.type === 'boss_strike_guard') {
            player.guardFlash = 0.92;
            sub.triggerShieldRipple(0, 0, -1);
            audio3d.playSonarPing();
          }
        }
        const bDist = Math.hypot(player.pos.x - geoBoss.x, player.pos.y - geoBoss.y, player.pos.z - geoBoss.z);
        if (geoBoss.state !== 'dormant' && bDist < 42) {
          activeHudBoss = { name: '地層背負いの巨蟹', hp: geoBoss.hp, maxHp: geoBoss.maxHp };
        }
      }

      // H11: 深淵リヴァイアサン AI ステップ＆6 可動ノード＋口腔ビーム連動
      if (!levBoss.dead) {
        const lRes = stepLeviathan(levBoss, {
          dt,
          playerPos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
          playerMode: sub.getModeState().target,
          playerAlive: player.hp > 0,
        });
        levBoss = lRes.boss;
        const lPose = leviathanPose(levBoss);
        if (levBossVisual.mesh && levBossVisual.nodes) {
          const n = levBossVisual.nodes;
          levBossVisual.mesh.position.set(levBoss.x, levBoss.y, levBoss.z);
          levBossVisual.mesh.rotation.y = levBoss.yaw;
          if (n.jaw) n.jaw.rotation.x = lPose.jaw;
          if (n.head) n.head.rotation.x = lPose.headPitch;
          if (n.bodySeg1) n.bodySeg1.rotation.x = lPose.seg1;
          if (n.bodySeg2) n.bodySeg2.rotation.x = lPose.seg2;
          if (n.tailPivot) n.tailPivot.rotation.y = lPose.tail;
          if (n.weakCore) n.weakCore.visible = lPose.weakExposed;
          if (n.emissiveMat && n.emissiveMat.emissiveIntensity !== undefined) {
            n.emissiveMat.emissiveIntensity = lPose.weakExposed ? (1.8 + lPose.coreGlow * 2.4) : 0.0;
          }
          if (levBossVisual.beamMesh) {
            levBossVisual.beamMesh.visible = levBoss.state === 'beam';
          }
        }
        for (const ev of lRes.events) {
          if (ev.type === 'boss_leviathan_damage') {
            damagePlayer(ev.damage);
          } else if (ev.type === 'boss_leviathan_guard') {
            player.guardFlash = 0.92;
            sub.triggerShieldRipple(0, 0, -1);
            audio3d.playSonarPing();
          }
        }
        const lDist = Math.hypot(player.pos.x - levBoss.x, player.pos.y - levBoss.y, player.pos.z - levBoss.z);
        if (levBoss.state !== 'dormant' && lDist < 62) {
          activeHudBoss = { name: '深淵リヴァイアサン', hp: levBoss.hp, maxHp: levBoss.maxHp };
        }
      }

      bossBarEl.classList.toggle('hidden', !activeHudBoss);
      if (activeHudBoss) {
        bossNameEl.textContent = activeHudBoss.name;
        bossFillEl.style.width = `${Math.max(0, Math.round((activeHudBoss.hp / activeHudBoss.maxHp) * 100))}%`;
      }
    } else {
      bossBarEl.classList.add('hidden');
    }

    audio3d.updateMotion(boostAmt, depthFrac);

    // 父の物理的痕跡チェック＆深度到達によるノンストップ無線トリガー（地球海域のみ）
    if (activeRealm === 'earth') {
      for (const tr of traces) {
        tr.beacon.rotation.y = elapsed * 1.6;
        tr.ring.rotation.z = -elapsed * 1.2;
        if (!tr.found && tr.group.position.distanceTo(player.pos) < 8.5) {
          tr.found = true;
          addResources(80);
          spawnBurst(tr.group.position, 0xffe494);
          audio3d.playSonarPing();
          radio.trigger(tr.id);
        }
      }
      if (depthFrac > 0.22) radio.trigger('trench_enter');
      if (depthFrac > 0.45) radio.trigger('confluence_enter');
      if (depthFrac > 0.72) radio.trigger('mantle_upper_enter');
    } else if (activeRealm === 'jupiter') {
      radio.trigger('jupiter_enter');
      if (depthFrac > 0.36) radio.trigger('jupiter_magnetic');
      if (depthFrac > 0.72) radio.trigger('jupiter_metal_sea');
    } else if (activeRealm === 'solar') {
      radio.trigger('solar_enter');
      if (depthFrac > 0.36) radio.trigger('solar_magnetic_loop');
      if (depthFrac > 0.72) radio.trigger('solar_core_sanctuary');
    }

    // 熱水・火山帯（東側）での熱負荷表示（通常探索ではスリップダメージ無し・🛡 バリアモードで即冷却）
    const inEastVolcanic = inVolcanic && player.pos.x > prof.cx - 1.5;
    const barrierCool = mW.barrier > 0.55;
    if (inEastVolcanic && !barrierCool) {
      const heatRate = 11.5 * Math.max(0.32, 1.0 - (upgrades.barrier - 1) * 0.16);
      player.heat = Math.min(100, player.heat + heatRate * dt);
    } else {
      const coolRate = barrierCool ? (26 + upgrades.barrier * 6) : 18;
      player.heat = Math.max(0, player.heat - coolRate * dt);
    }
    heatRowEl.classList.toggle('hidden', player.heat < 4 || activeRealm !== 'earth');
    heatFillEl.style.width = `${Math.round(player.heat)}%`;

    const activeLine = radio.tick(dt);
    if (activeLine) {
      const key = `${activeLine.scriptId}:${activeLine.text}`;
      if (key !== lastRadioKey) {
        lastRadioKey = key;
        const sp = SPEAKERS[activeLine.speaker] || SPEAKERS.ponco;
        radioNameEl.textContent = sp.name;
        radioNameEl.style.color = sp.accent;
        radioTextEl.textContent = activeLine.text;
        radioFaceEl.src = new URL(`../assets/${activeLine.face}.webp`, import.meta.url).href;
      }
      radioEl.classList.remove('hidden');
    } else {
      radioEl.classList.add('hidden');
    }

    // 被弾／バリアガードの視覚フィードバック
    if (player.hitFlash > 0.02) {
      hitFlashEl.style.background = `radial-gradient(circle, rgba(255,60,30,0) 48%, rgba(255,68,42,${(player.hitFlash * 0.48).toFixed(3)}) 100%)`;
    } else if (player.guardFlash > 0.02) {
      hitFlashEl.style.background = `radial-gradient(circle, rgba(100,248,210,0) 52%, rgba(92,244,196,${(player.guardFlash * 0.36).toFixed(3)}) 100%)`;
    } else {
      hitFlashEl.style.background = 'none';
    }

    // 木星内部海 / 太陽内部海モード時の 3 層シェーダー＆ライティング更新
    if (activeRealm === 'jupiter') {
      jupiterRealm.update(elapsed, camera.position, depthFrac, player.pos, (val, hitPos) => {
        addResources(val);
        _tmpVec.set(hitPos.x, hitPos.y, hitPos.z);
        spawnBurst(_tmpVec, 0x76e8ff);
        audio3d.playSonarPing();
      });
      fog.density = 0.0;
      sunLight.intensity = 1.1;
      hemiLight.intensity = 1.25;
      sub.spotLight.intensity = 32;
      // H10: 木星リボンクラゲの優雅な回遊・傘拍動・リボン揺らぎ
      for (const jf of jupiterFauna) {
        const a = jf.ph + elapsed * jf.spd;
        jf.root.position.set(Math.cos(a) * jf.orbitR, jf.baseY + Math.sin(elapsed * 1.1 + jf.ph) * 1.4, Math.sin(a) * jf.orbitR);
        jf.root.rotation.y = -a;
        if (jf.nodes.bell) {
          const ps = 1.0 + Math.sin(elapsed * 2.1 + jf.ph) * 0.09;
          jf.nodes.bell.scale.set(ps, 1 / ps, ps);
        }
        if (jf.nodes.ribbonL) jf.nodes.ribbonL.rotation.z = Math.sin(elapsed * 2.2 + jf.ph) * 0.28;
        if (jf.nodes.ribbonR) jf.nodes.ribbonR.rotation.z = -Math.sin(elapsed * 2.2 + jf.ph + 0.5) * 0.28;
      }
    } else if (activeRealm === 'solar') {
      solarRealm.update(elapsed, camera.position, depthFrac);
      fog.density = 0.0;
      sunLight.intensity = 2.1;
      hemiLight.intensity = 1.45;
      sub.spotLight.intensity = 18;
      // H10: 太陽フェニックスエイの翼羽ばたき＆大回遊
      for (const sf of solarFauna) {
        const a = sf.ph + elapsed * sf.spd;
        sf.root.position.set(Math.cos(a) * sf.orbitR, sf.baseY + Math.sin(elapsed * 0.9 + sf.ph) * 1.6, Math.sin(a) * sf.orbitR);
        sf.root.rotation.set(0.06, -a, Math.sin(elapsed * 0.8 + sf.ph) * 0.1);
        const flap = Math.sin(elapsed * 1.9 + sf.ph) * 0.30;
        if (sf.nodes.wingL) sf.nodes.wingL.rotation.z = flap;
        if (sf.nodes.wingR) sf.nodes.wingR.rotation.z = -flap;
        if (sf.nodes.tailPivot) sf.nodes.tailPivot.rotation.x = Math.sin(elapsed * 1.9 + sf.ph - 0.5) * 0.18;
      }
      // 父の愛機「スティングレー号」が太陽内部海で自艇の右前方を優雅に並走・共闘する
      if (stingrayEscort.root) {
        stingrayEscort.root.visible = true;
        _tmpVec.set(6.2 + Math.sin(elapsed * 0.6) * 0.8, 1.4 + Math.cos(elapsed * 0.8) * 0.7, -8.5).applyEuler(new THREE.Euler(0, player.yaw, 0, 'YXZ'));
        stingrayEscort.root.position.copy(player.pos).add(_tmpVec);
        stingrayEscort.root.rotation.set(player.pitch * 0.7, player.yaw, Math.sin(elapsed * 0.6) * 0.12, 'YXZ');
        if (stingrayEscort.prop) stingrayEscort.prop.rotation.z += dt * 14.0;
        if (stingrayEscort.ring) stingrayEscort.ring.rotation.z = elapsed * 0.75;
      }
    }

    // HUD 更新
    let zLabel;
    if (activeRealm === 'jupiter') {
      zLabel = depthFrac < 0.35 ? '木星・液体水素大対流層'
        : (depthFrac < 0.72 ? '木星・磁力線ホログラム回廊' : '木星・液体金属水素海');
      const jupMiles = Math.round(4000 + depthFrac * 36000);
      depthEl.textContent = `${jupMiles.toLocaleString()} mi`;
    } else if (activeRealm === 'solar') {
      zLabel = depthFrac < 0.35 ? '太陽・対流層（黄金オーロラ海）'
        : (depthFrac < 0.72 ? '太陽・磁場ループ回廊' : '太陽核・白銀極光聖域');
      depthEl.textContent = `SOLAR ${Math.round(depthFrac * 100)}%`;
    } else {
      zLabel = inMantle ? 'マントル上層・楽園' : (inVolcanic ? '熱水・火山帯' : zoneNameAt(0, worldY));
      depthEl.textContent = formatDepthDisplay(worldY);
    }
    zoneEl.textContent = zLabel;
    hpFillEl.style.width = `${Math.round((player.hp / player.maxHp) * 100)}%`;
    hpTxtEl.textContent = `${Math.round(player.hp)}`;
    resEl.textContent = `💎 ${ledger.total().toLocaleString()}`;
    const chStats = chunkStreamer.getStats();
    const ecoTag = ecoBridge.isUsingWorker() ? 'W' : 'S';
    badgeEl.textContent = `THREE-3D v5.14.1 | ${Math.round(fps)}fps | ${renderer.info.render.calls}dc | ch:${chStats.activeCount} ${ecoTag}`;

    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(loop);

  function getStatus() {
    const wy = y3dToWorldY(player.pos.y);
    const inM = wy > 6600;
    const inV = wy > 3900 && wy <= 6600;
    return {
      worldY: wy,
      depthStr: formatDepthDisplay(wy),
      zone: inM ? 'マントル上層・楽園' : (inV ? '熱水・火山帯' : zoneNameAt(0, wy)),
      resources: ledger.total(),
      hp: Math.round(player.hp),
      maxHp: player.maxHp,
    };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    ecoBridge.destroy();
    chunkStreamer.disposeAll();
    cabin.destroy();
    audio3d.destroy();
    // three-best-practices 準拠: geometry / material / texture を厳格破棄してメモリリークを防止
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    for (const t of Object.values(tex)) {
      if (t && t.dispose) t.dispose();
    }
    renderer.dispose();
    if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
  }

  return {
    destroy,
    warpToWorldY: (wy) => { setRealm('earth'); warpToWorldY(wy); audio3d.playSonarPing(); },
    setRealm: (r) => { setRealm(r); audio3d.playSonarPing(); },
    toggleMute: () => {
      audio3d.unlock();
      const next = !audio3d.isMuted();
      audio3d.setMuted(next);
      return next;
    },
    isMuted: () => audio3d.isMuted(),
    openDock: () => setDockOpen(true),
    getStatus,
    setMode: selectMode,
  };
}
