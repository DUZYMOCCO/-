// muscle-detective/js/scene/office_details.mjs
// タンク私立探偵事務所「内装ディテール＆ソフト夕陽強化」追加セット。
//
// 設計（iPhone Safari WebGL 60fps 厳守）:
// - 既存 createDetectiveOffice(T, parent) が返す officeGroup のローカル空間
//   （中心 x=2.2, z=-9.5 / w=8.4, d=7.0, h=3.4）にそのまま収まる座標だけを使う。
// - 室内リアルタイム影マップ・castShadow は一切追加しない（影トグルゼロ）。
// - テクスチャはすべて手描き CanvasTexture（最大 512×512）。
// - 静的プロップ（デスク小物・回転椅子・ダンベル3ペア・ベンチプレス台・ランプ本体）は
//   頂点カラー付きの 1 ジオメトリへマージし、モジュール全体のドローコールを 8 以下に抑える。
//
// エクスポート:
// - OFFICE_DETAIL_SPECS     … 純データ（室内収容検証の対象）
// - validateOfficeBounds(s) … 純関数の収容検証（Node でテスト可能）
// - createOfficeDetails(T, officeGroup) … { group, update(dt, clock), dispose(), ... }

import { OFFICE_CFG } from '../scene/office_sunset.mjs?v=1';

// ---------------------------------------------------------------------------
// 室内ローカル寸法（officeGroup 原点 = 床面中心）
// ---------------------------------------------------------------------------
const HW = OFFICE_CFG.width * 0.5;      // 4.2
const HD = OFFICE_CFG.depth * 0.5;      // 3.5
const H = OFFICE_CFG.height;            // 3.4
const T_WALL = OFFICE_CFG.wallThickness; // 0.22

/** 内壁面までの半寸法（壁は境界線中心に厚み t なので、内側面は -t/2）。 */
export const OFFICE_INNER = Object.freeze({
  halfW: HW - T_WALL * 0.5, // 4.09
  halfD: HD - T_WALL * 0.5, // 3.39
  height: H,
});

/** 南口ドア通路（ローカル）。ここを塞ぐ家具は置けない。 */
export const OFFICE_DOOR_PASSAGE = Object.freeze({
  x0: -1.1,
  x1: 1.1,
  z0: 1.5,
  z1: 3.5,
  yHead: OFFICE_CFG.doorHeight, // 2.35m 未満の高さで通路を塞がない
});

// ---------------------------------------------------------------------------
// 日用品ディテールの配置スペック（純データ）
// kind: 'fx' = 光の演出 / 'wall' = 壁掛け / 'desk' = デスク上 / 'floor' = 床上
// w/d = 足元の占有寸法, y0/h = 占有高さ
// ---------------------------------------------------------------------------
export const OFFICE_DETAIL_SPECS = Object.freeze([
  { id: 'god_rays', label: '西窓ゴッドレイ光柱', kind: 'fx', x: -1.75, z: -0.90, w: 4.60, d: 0.45, y0: 0.42, h: 2.40 },
  { id: 'investigation_board', label: '事件捜査ボード', kind: 'wall', x: -0.80, z: -3.29, w: 2.70, d: 0.06, y0: 1.20, h: 1.30 },
  { id: 'entrance_sign', label: '入口レトロ看板', kind: 'wall', x: 0.00, z: 3.28, w: 2.00, d: 0.06, y0: 2.46, h: 0.50 },
  { id: 'champ_belt', label: 'チャンピオンベルト額縁', kind: 'wall', x: 4.06, z: 0.40, w: 0.06, d: 1.10, y0: 1.78, h: 0.54 },
  { id: 'bankers_lamp', label: '真鍮バンカーズランプ', kind: 'desk', x: 1.12, z: -1.42, w: 0.34, d: 0.34, y0: 0.78, h: 0.40 },
  { id: 'file_stack', label: '書類ファイル山', kind: 'desk', x: -0.30, z: -1.02, w: 0.34, d: 0.26, y0: 0.78, h: 0.16 },
  { id: 'mug', label: 'マグカップ', kind: 'desk', x: 0.05, z: -1.55, w: 0.10, d: 0.10, y0: 0.78, h: 0.11 },
  { id: 'protein_shaker', label: 'プロテインシェイカー', kind: 'desk', x: 0.80, z: -1.62, w: 0.12, d: 0.12, y0: 0.78, h: 0.27 },
  { id: 'swivel_chair', label: '回転椅子', kind: 'floor', x: 0.40, z: -0.30, w: 0.56, d: 0.56, y0: 0.00, h: 0.92 },
  { id: 'bench_press', label: 'ベンチプレス台', kind: 'floor', x: 3.00, z: -2.75, w: 1.50, d: 0.90, y0: 0.00, h: 1.10 },
  { id: 'dumbbell_pair_a', label: '鉄ダンベルA(小)', kind: 'floor', x: 3.40, z: -1.95, w: 0.66, d: 0.30, y0: 0.00, h: 0.30 },
  { id: 'dumbbell_pair_b', label: '鉄ダンベルB(中)', kind: 'floor', x: 3.40, z: -1.42, w: 0.80, d: 0.34, y0: 0.00, h: 0.34 },
  { id: 'dumbbell_pair_c', label: '鉄ダンベルC(大)', kind: 'floor', x: 3.40, z: -0.90, w: 0.86, d: 0.38, y0: 0.00, h: 0.38 },
  { id: 'sandbag', label: 'サンドバッグ', kind: 'floor', x: 3.30, z: 1.75, w: 0.36, d: 0.36, y0: 1.36, h: 1.10 },
]);

const rectsOverlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/**
 * 内装ディテールの室内収容検証（純関数）。
 * - 内壁面（壁厚を除く）からはみ出していないか
 * - 天井高を超えていないか
 * - 南口ドア通路（x:-1.1..+1.1, z:+1.5..+3.5, 高さ 2.35m 未満）を塞いでいないか
 * 返り値: { ok: boolean, violations: Array<{id, reason}> }
 */
export function validateOfficeBounds(specs = OFFICE_DETAIL_SPECS) {
  const violations = [];
  const eps = 1e-6;
  for (const s of specs) {
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) {
      violations.push({ id: s?.id ?? '(unknown)', reason: 'invalid x/z' });
      continue;
    }
    const w = Number.isFinite(s.w) ? s.w : 0;
    const d = Number.isFinite(s.d) ? s.d : 0;
    const y0 = Number.isFinite(s.y0) ? s.y0 : 0;
    const h = Number.isFinite(s.h) ? s.h : 0;

    if (Math.abs(s.x) + w * 0.5 > OFFICE_INNER.halfW + eps) {
      violations.push({ id: s.id, reason: `x が内壁を越える (|${s.x}|+${w / 2} > ${OFFICE_INNER.halfW})` });
    }
    if (Math.abs(s.z) + d * 0.5 > OFFICE_INNER.halfD + eps) {
      violations.push({ id: s.id, reason: `z が内壁を越える (|${s.z}|+${d / 2} > ${OFFICE_INNER.halfD})` });
    }
    if (y0 < -eps) {
      violations.push({ id: s.id, reason: `y0 が床下 (${y0})` });
    }
    if (y0 + h > OFFICE_INNER.height + eps) {
      violations.push({ id: s.id, reason: `天井を突き抜ける (${y0 + h} > ${OFFICE_INNER.height})` });
    }

    // ドア通路との干渉（通路の頭上が空いていればセーフ）
    const blocksDoorHeight = y0 < OFFICE_DOOR_PASSAGE.yHead - eps && y0 + h > 0.06;
    if (blocksDoorHeight) {
      const footprint = {
        x0: s.x - w * 0.5,
        x1: s.x + w * 0.5,
        z0: s.z - d * 0.5,
        z1: s.z + d * 0.5,
      };
      if (rectsOverlap(footprint, OFFICE_DOOR_PASSAGE)) {
        violations.push({ id: s.id, reason: '南口ドア通路を塞ぐ' });
      }
    }
  }
  return { ok: violations.length === 0, violations };
}

// ---------------------------------------------------------------------------
// テクスチャ（手描きガッシュ・ノワール調。すべて CanvasTexture / 最大 512）
// ---------------------------------------------------------------------------
const hasDom = () => typeof document !== 'undefined' && typeof document.createElement === 'function';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * ソフトグラデーション夕陽ゴッドレイ（512×512）。
 * 3本の光柱を傾けて描き、最後に destination-in の多重フェードで
 * 四角いエッジを完全に消す（直線＋放射の滑らかな減衰）。
 */
function createGodRayTexture(T) {
  if (!hasDom()) return null;
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const slope = 96;
  const beams = [
    { y0: 22, y1: 168, w: 74, a: 0.92 },
    { y0: 172, y1: 336, w: 82, a: 0.96 },
    { y0: 340, y1: 494, w: 72, a: 0.90 },
  ];
  for (const b of beams) {
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, `rgba(255, 226, 158, ${0.86 * b.a})`);
    g.addColorStop(0.38, `rgba(255, 198, 116, ${0.46 * b.a})`);
    g.addColorStop(0.72, `rgba(255, 178, 96, ${0.18 * b.a})`);
    g.addColorStop(1, 'rgba(255, 168, 92, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, b.y0);
    ctx.lineTo(512, b.y0 + slope);
    ctx.lineTo(512, b.y1 + slope);
    ctx.lineTo(0, b.y1);
    ctx.closePath();
    ctx.fill();
  }

  // 光柱の芯（ほのかに明るいライン）
  ctx.globalCompositeOperation = 'lighter';
  for (const b of beams) {
    const cy = (b.y0 + b.y1) * 0.5;
    const core = ctx.createLinearGradient(0, 0, 512, 0);
    core.addColorStop(0, 'rgba(255, 246, 214, 0.55)');
    core.addColorStop(0.5, 'rgba(255, 236, 186, 0.24)');
    core.addColorStop(1, 'rgba(255, 232, 180, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, cy, 512, Math.max(8, b.w * 0.16));
  }

  // ── エッジ消し：横方向（窓側の立ち上がり＋遠方の減衰）
  ctx.globalCompositeOperation = 'destination-in';
  const fadeX = ctx.createLinearGradient(0, 0, 512, 0);
  fadeX.addColorStop(0, 'rgba(255,255,255,0)');
  fadeX.addColorStop(0.09, 'rgba(255,255,255,0.92)');
  fadeX.addColorStop(0.45, 'rgba(255,255,255,0.68)');
  fadeX.addColorStop(0.82, 'rgba(255,255,255,0.16)');
  fadeX.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fadeX;
  ctx.fillRect(0, 0, 512, 512);

  // ── エッジ消し：縦方向（上下の帯をぼかす）
  const fadeY = ctx.createLinearGradient(0, 0, 0, 512);
  fadeY.addColorStop(0, 'rgba(255,255,255,0)');
  fadeY.addColorStop(0.1, 'rgba(255,255,255,0.85)');
  fadeY.addColorStop(0.5, 'rgba(255,255,255,1)');
  fadeY.addColorStop(0.9, 'rgba(255,255,255,0.85)');
  fadeY.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fadeY;
  ctx.fillRect(0, 0, 512, 512);

  // ── エッジ消し：光源側の放射フェード（四隅を確実に落とす）
  const rad = ctx.createRadialGradient(60, 256, 40, 240, 256, 470);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.62, 'rgba(255,255,255,0.82)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 事件捜査ボード（512×256）。
 * コルクボード＋パンプアップ・シティ地図＋ケルビン誘拐の写真カード＋赤糸＋付箋。
 */
function createInvestigationBoardTexture(T) {
  if (!hasDom()) return null;
  const canvas = makeCanvas(512, 256);
  const ctx = canvas.getContext('2d');

  // コルク地
  const base = ctx.createLinearGradient(0, 0, 512, 256);
  base.addColorStop(0, '#b98a52');
  base.addColorStop(0.55, '#a97a45');
  base.addColorStop(1, '#8d6238');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);
  // コルク粒
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const v = Math.random();
    ctx.fillStyle = v > 0.5 ? 'rgba(255,226,178,0.16)' : 'rgba(74,48,26,0.18)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  // 額縁の内側の影
  ctx.strokeStyle = 'rgba(48,30,16,0.55)';
  ctx.lineWidth = 7;
  ctx.strokeRect(3, 3, 506, 250);

  // 地図（ノワール調の街区網）
  ctx.save();
  ctx.translate(30, 22);
  ctx.strokeStyle = 'rgba(236, 222, 196, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(52, 96);
  ctx.lineTo(110, 108);
  ctx.lineTo(150, 66);
  ctx.lineTo(214, 78);
  ctx.lineTo(236, 40);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(60, 152);
  ctx.lineTo(128, 140);
  ctx.lineTo(196, 158);
  ctx.lineTo(236, 132);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(236, 222, 196, 0.3)';
  for (let gx = 0; gx < 240; gx += 24) {
    ctx.beginPath();
    ctx.moveTo(gx, 34);
    ctx.lineTo(gx, 162);
    ctx.stroke();
  }
  for (let gy = 34; gy < 164; gy += 24) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(240, gy);
    ctx.stroke();
  }
  // 街名の手書き
  ctx.fillStyle = 'rgba(255, 240, 214, 0.9)';
  ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText('PUMP-UP CITY', 6, 20);
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = 'rgba(255, 232, 200, 0.7)';
  ctx.fillText('DISTRICT 1', 6, 34);
  ctx.restore();

  // 写真カード
  const cards = [
    { x: 22, y: 58, w: 64, h: 72, rot: -0.08, tone: '#20304a', label: 'KELVIN' },
    { x: 112, y: 34, w: 58, h: 64, rot: 0.05, tone: '#2a2438', label: 'VAN' },
    { x: 300, y: 44, w: 66, h: 76, rot: 0.07, tone: '#1d2b3b', label: 'WAREHOUSE' },
    { x: 386, y: 96, w: 58, h: 66, rot: -0.06, tone: '#2f2230', label: 'GIRL' },
    { x: 208, y: 132, w: 62, h: 70, rot: 0.09, tone: '#242c3c', label: 'BOSS?' },
  ];
  for (const c of cards) {
    ctx.save();
    ctx.translate(c.x + c.w * 0.5, c.y + c.h * 0.5);
    ctx.rotate(c.rot);
    ctx.fillStyle = 'rgba(20, 14, 10, 0.35)';
    ctx.fillRect(-c.w * 0.5 + 3, -c.h * 0.5 + 3, c.w, c.h);
    ctx.fillStyle = '#e8e1d0';
    ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
    ctx.fillStyle = c.tone;
    ctx.fillRect(-c.w * 0.5 + 5, -c.h * 0.5 + 5, c.w - 10, c.h - 18);
    // 人物シルエット
    ctx.fillStyle = 'rgba(240, 226, 196, 0.55)';
    ctx.beginPath();
    ctx.arc(0, -c.h * 0.5 + 26, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-11, c.h * 0.5 - 20);
    ctx.quadraticCurveTo(0, -c.h * 0.5 + 24, 11, c.h * 0.5 - 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a1d12';
    ctx.font = 'bold 9px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.label, 0, c.h * 0.5 - 5);
    ctx.textAlign = 'left';
    ctx.restore();
    // 画鋲
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.arc(c.x + c.w * 0.5, c.y + 4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 赤糸のネットワーク
  ctx.strokeStyle = 'rgba(196, 40, 38, 0.85)';
  ctx.lineWidth = 1.9;
  ctx.shadowColor = 'rgba(120, 12, 12, 0.55)';
  ctx.shadowBlur = 3;
  ctx.beginPath();
  const pins = cards.map((c) => [c.x + c.w * 0.5, c.y + 4]);
  ctx.moveTo(pins[0][0], pins[0][1]);
  for (let i = 1; i < pins.length; i++) ctx.lineTo(pins[i][0], pins[i][1]);
  ctx.lineTo(pins[0][0], pins[0][1]);
  ctx.moveTo(pins[1][0], pins[1][1]);
  ctx.lineTo(pins[3][0], pins[3][1]);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 付箋メモ
  const notes = [
    { x: 74, y: 158, w: 44, h: 40, rot: -0.12, bg: '#f4d35e' },
    { x: 250, y: 22, w: 42, h: 38, rot: 0.10, bg: '#9ad6e8' },
    { x: 330, y: 150, w: 46, h: 40, rot: 0.06, bg: '#f4d35e' },
    { x: 428, y: 28, w: 44, h: 38, rot: -0.09, bg: '#efe6a0' },
  ];
  for (const n of notes) {
    ctx.save();
    ctx.translate(n.x + n.w * 0.5, n.y + n.h * 0.5);
    ctx.rotate(n.rot);
    ctx.fillStyle = 'rgba(30, 20, 10, 0.3)';
    ctx.fillRect(-n.w * 0.5 + 2, -n.h * 0.5 + 3, n.w, n.h);
    ctx.fillStyle = n.bg;
    ctx.fillRect(-n.w * 0.5, -n.h * 0.5, n.w, n.h);
    ctx.strokeStyle = 'rgba(80, 62, 24, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-n.w * 0.5 + 5, -n.h * 0.5 + 11 + i * 7);
      ctx.lineTo(n.w * 0.5 - 6, -n.h * 0.5 + 11 + i * 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 手書きの横断メモ
  ctx.fillStyle = 'rgba(255, 236, 206, 0.92)';
  ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
  ctx.fillText('KELVIN GONE 3/11', 150, 250);
  ctx.fillStyle = 'rgba(255, 190, 120, 0.9)';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.fillText('NO BODY. NO RANSOM.', 316, 246);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 入口上のレトロ看板（512×128）。手描き風の金文字。
 */
function createEntranceSignTexture(T) {
  if (!hasDom()) return null;
  const canvas = makeCanvas(512, 128);
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#211710');
  bg.addColorStop(0.5, '#150e09');
  bg.addColorStop(1, '#241a11');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  // 板の木目
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(90, 62, 34, ${0.05 + Math.random() * 0.09})`;
    ctx.lineWidth = 1 + Math.random() * 1.6;
    ctx.beginPath();
    const y = Math.random() * 128;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + 5, 330, y - 6, 512, y + 2);
    ctx.stroke();
  }

  // 金の二重枠
  const gold = ctx.createLinearGradient(0, 0, 512, 128);
  gold.addColorStop(0, '#d9ae5c');
  gold.addColorStop(0.5, '#f6dc9c');
  gold.addColorStop(1, '#b8893f');
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.lineWidth = 1.4;
  ctx.strokeRect(16, 16, 480, 96);

  // 金文字（手描き風に2回重ねる）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 40px Georgia, "Times New Roman", serif';
  ctx.fillStyle = 'rgba(255, 238, 190, 0.95)';
  ctx.fillText('TANK DETECTIVE', 258, 50);
  ctx.fillStyle = gold;
  ctx.fillText('TANK DETECTIVE', 256, 48);
  ctx.font = 'bold 22px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#f0cf8a';
  ctx.fillText('A G E N C Y   —   2 4 H', 256, 90);
  // 小さな星
  const star = (cx, cy, r) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r : r * 0.42;
      const x = cx + Math.cos(ang) * rr;
      const y = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };
  ctx.fillStyle = '#e8c477';
  star(48, 64, 10);
  star(464, 64, 10);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // 古びたシミ
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = `rgba(20, 10, 4, ${0.05 + Math.random() * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(Math.random() * 512, Math.random() * 128, 12 + Math.random() * 30, 6 + Math.random() * 14, Math.random(), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * チャンピオンベルト額縁（256×128）。
 */
function createChampionBeltTexture(T) {
  if (!hasDom()) return null;
  const canvas = makeCanvas(256, 128);
  const ctx = canvas.getContext('2d');

  // 額縁
  const frame = ctx.createLinearGradient(0, 0, 0, 128);
  frame.addColorStop(0, '#4a3320');
  frame.addColorStop(0.5, '#6d4c2c');
  frame.addColorStop(1, '#3a2718');
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#f2e8d0';
  ctx.fillRect(10, 10, 236, 108);

  // 革ベルト（左右）
  const leather = ctx.createLinearGradient(0, 40, 0, 88);
  leather.addColorStop(0, '#5a2c1c');
  leather.addColorStop(0.5, '#3d1c12');
  leather.addColorStop(1, '#2a110b');
  ctx.fillStyle = leather;
  ctx.fillRect(18, 42, 220, 44);
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = 'rgba(220, 190, 140, 0.35)';
    ctx.fillRect(26 + i * 24, 60, 3, 8);
  }

  // 中央の金プレート
  const plate = ctx.createRadialGradient(128, 62, 8, 128, 62, 52);
  plate.addColorStop(0, '#ffeeb4');
  plate.addColorStop(0.45, '#e7c469');
  plate.addColorStop(0.8, '#b68a34');
  plate.addColorStop(1, '#7d5a1e');
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.ellipse(128, 62, 50, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff2c4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(128, 62, 44, 28, 0, 0, Math.PI * 2);
  ctx.stroke();

  // プレート内の刻印
  ctx.fillStyle = 'rgba(70, 44, 10, 0.85)';
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText('TANK', 128, 58);
  ctx.font = 'bold 9px Georgia, serif';
  ctx.fillText('WORLD CHAMPION', 128, 72);
  // 両脇の小プレート
  for (const sx of [62, 194]) {
    ctx.fillStyle = '#d9b463';
    ctx.beginPath();
    ctx.ellipse(sx, 64, 20, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9a7327';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.textAlign = 'left';

  // ガラスの映り込み
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(20, 16);
  ctx.lineTo(120, 16);
  ctx.lineTo(60, 112);
  ctx.lineTo(20, 112);
  ctx.closePath();
  ctx.fill();

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * ランプの温かいグロー（放射グラデーション 64×64）。
 */
function createGlowTexture(T) {
  if (!hasDom()) return null;
  const canvas = makeCanvas(64, 64);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 186, 92, 0.45)');
  g.addColorStop(0.72, 'rgba(255, 166, 74, 0.14)');
  g.addColorStop(1, 'rgba(255, 160, 70, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 頂点カラー付きジオメトリのマージ（ドローコール削減の要）
// ---------------------------------------------------------------------------
function mergeColoredParts(T, parts) {
  const prepared = [];
  const v = new T.Vector3();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const s = new T.Vector3();
  const m = new T.Matrix4();
  let vertexCount = 0;
  let indexCount = 0;

  for (const p of parts) {
    const g = p.geometry;
    if (p.position) {
      e.set(p.rotation?.[0] ?? 0, p.rotation?.[1] ?? 0, p.rotation?.[2] ?? 0);
      q.setFromEuler(e);
      v.set(p.position[0], p.position[1], p.position[2]);
      s.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1);
      m.compose(v, q, s);
      g.applyMatrix4(m);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    const col = new Float32Array(count * 3);
    const c = p.color;
    for (let i = 0; i < count; i++) {
      col[i * 3] = c[0];
      col[i * 3 + 1] = c[1];
      col[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    vertexCount += count;
    indexCount += g.index ? g.index.count : count;
    prepared.push(g);
  }

  const pos = new Float32Array(vertexCount * 3);
  const nor = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const colOut = new Float32Array(vertexCount * 3);
  const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
  const idx = new IndexArray(indexCount);

  let vOff = 0;
  let iOff = 0;
  for (const g of prepared) {
    const count = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, count * 3), vOff * 3);
    nor.set(g.attributes.normal.array.subarray(0, count * 3), vOff * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, count * 2), vOff * 2);
    colOut.set(g.attributes.color.array.subarray(0, count * 3), vOff * 3);
    if (g.index) {
      const arr = g.index.array;
      for (let i = 0; i < g.index.count; i++) idx[iOff + i] = arr[i] + vOff;
      iOff += g.index.count;
    } else {
      for (let i = 0; i < count; i++) idx[iOff + i] = i + vOff;
      iOff += count;
    }
    vOff += count;
    g.dispose();
  }

  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new T.BufferAttribute(nor, 3));
  merged.setAttribute('uv', new T.BufferAttribute(uv, 2));
  merged.setAttribute('color', new T.BufferAttribute(colOut, 3));
  merged.setIndex(new T.BufferAttribute(idx, 1));
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------------------
// 静的プロップ（デスク小物・椅子・ダンベル3ペア・ベンチプレス・ランプ本体）
// ---------------------------------------------------------------------------
function buildPropsGeometry(T) {
  const parts = [];
  const colorOf = (hex) => {
    const c = new T.Color(hex);
    return [c.r, c.g, c.b];
  };
  // マージ後のワールド座標を直接渡す（Part には位置のみ指定）
  const box = (w, h, d, px, py, pz) => new T.BoxGeometry(w, h, d).translate(px, py, pz);
  const cyl = (rt, rb, h, px, py, pz, rot = null, seg = 14) => {
    const g = new T.CylinderGeometry(rt, rb, h, seg);
    if (rot) {
      g.rotateX(rot[0] || 0);
      g.rotateY(rot[1] || 0);
      g.rotateZ(rot[2] || 0);
    }
    return g.translate(px, py, pz);
  };
  const add = (geometry, hex) => {
    parts.push({ geometry, color: colorOf(hex) });
  };

  // ── 真鍮バンカーズランプ本体（デスク x1.12 / デスク天板 y0.78）
  const LX = 1.12;
  const LZ = -1.42;
  add(cyl(0.10, 0.115, 0.035, LX, 0.80, LZ, null, 20), '#b08a3c');
  add(cyl(0.016, 0.016, 0.30, LX, 0.95, LZ, null, 10), '#c9a250');
  add(cyl(0.10, 0.17, 0.13, LX, 1.145, LZ, null, 18), '#1f5c39');     // 緑シェード
  add(cyl(0.19, 0.19, 0.012, LX, 1.085, LZ, null, 20), '#2f7a4c');     // シェードの縁
  add(cyl(0.005, 0.02, 0.055, LX, 1.075, LZ, null, 8), '#e8cc82');     // 口金

  // ── 書類ファイル山（3冊を少しずらして積む）
  add(box(0.34, 0.05, 0.26, -0.30, 0.805, -1.02), '#8a6a3e');
  add(box(0.32, 0.05, 0.25, -0.29, 0.855, -1.01), '#6d4a34');
  add(box(0.30, 0.05, 0.24, -0.31, 0.905, -1.03), '#a8845a');
  add(box(0.32, 0.004, 0.255, -0.30, 0.933, -1.02), '#efe6cf');        // はみ出た紙

  // ── マグカップ（温かいコーヒー）
  add(cyl(0.045, 0.038, 0.10, 0.05, 0.83, -1.55, null, 16), '#d8cfc0');
  add(cyl(0.032, 0.032, 0.006, 0.05, 0.884, -1.55, null, 14), '#2a1a10');
  // ── プロテインシェイカー（筋肉探偵らしさ）
  add(cyl(0.05, 0.045, 0.20, 0.80, 0.88, -1.62, null, 16), '#e8edf2');
  add(cyl(0.052, 0.052, 0.035, 0.80, 0.995, -1.62, null, 16), '#7d3ea8'); // 紫の蓋
  add(cyl(0.02, 0.024, 0.03, 0.80, 1.02, -1.62, null, 10), '#4a235f');

  // ── 回転椅子（座面・背もたれ・支柱・5本脚）
  const CX = 0.40;
  const CZ = -0.30;
  add(cyl(0.26, 0.28, 0.05, CX, 0.03, CZ, null, 18), '#2b2f38');      // 脚ベース
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(box(0.26, 0.035, 0.06, CX + Math.cos(a) * 0.13, 0.045, CZ + Math.sin(a) * 0.13), '#333844');
    add(cyl(0.025, 0.025, 0.04, CX + Math.cos(a) * 0.26, 0.025, CZ + Math.sin(a) * 0.26, [Math.PI / 2, 0, 0], 8), '#181a1f');
  }
  add(cyl(0.035, 0.045, 0.34, CX, 0.25, CZ, null, 12), '#3a3f4a');     // ガスシリンダー
  add(box(0.50, 0.07, 0.48, CX, 0.46, CZ), '#5a3326');                 // 座面（革）
  add(box(0.48, 0.52, 0.07, CX, 0.75, CZ - 0.24), '#5a3326');          // 背もたれ
  add(box(0.44, 0.10, 0.06, CX, 1.00, CZ - 0.28), '#7b4a36');

  // ── ベンチプレス台（東北コーナー x3.0 / z-2.55）
  const BX = 3.00;
  const BZ = -2.75;
  add(box(0.09, 1.02, 0.09, BX - 0.5, 0.51, BZ - 0.28), '#2f3542');
  add(box(0.09, 1.02, 0.09, BX + 0.5, 0.51, BZ - 0.28), '#2f3542');
  add(cyl(0.028, 0.028, 1.16, BX, 1.04, BZ - 0.28, [0, 0, Math.PI / 2], 12), '#4a5260'); // バーベルシャフト
  add(cyl(0.10, 0.10, 0.06, BX - 0.56, 1.04, BZ - 0.28, [0, 0, Math.PI / 2], 14), '#1c2027');
  add(cyl(0.10, 0.10, 0.06, BX + 0.56, 1.04, BZ - 0.28, [0, 0, Math.PI / 2], 14), '#1c2027');
  add(box(1.44, 0.07, 0.40, BX, 0.46, BZ), '#3d2a20');                 // ベンチパッド
  add(box(1.30, 0.07, 0.42, BX, 0.40, BZ), '#2f3542');                 // パッド下フレーム
  add(box(0.08, 0.10, 0.86, BX - 0.62, 0.05, BZ), '#2f3542');
  add(box(0.08, 0.10, 0.86, BX + 0.62, 0.05, BZ), '#2f3542');
  // 台の上の小ダンベル
  add(cyl(0.05, 0.05, 0.30, BX - 0.05, 0.52, BZ + 0.05, [0, 0, Math.PI / 2], 10), '#30363f');

  // ── ダンベル3ペア（床置き・バーは横方向、サイズ違いでラック前に並ぶ）
  const dumbbell = (x, z, len, r) => {
    const y = r + 0.005;
    add(cyl(0.018, 0.018, len, x, y, z, [0, 0, Math.PI / 2], 10), '#454c58');
    for (const sgn of [-1, 1]) {
      const xx = x + sgn * (len * 0.5 - 0.035);
      add(cyl(r, r, 0.07, xx, y, z, [0, 0, Math.PI / 2], 16), '#22262e');
      add(cyl(r * 0.72, r * 0.72, 0.074, xx, y, z, [0, 0, Math.PI / 2], 14), '#2d323c');
    }
  };
  dumbbell(3.40, -1.95, 0.66, 0.095);
  dumbbell(3.40, -1.42, 0.80, 0.120);
  dumbbell(3.40, -0.90, 0.86, 0.145);

  return mergeColoredParts(T, parts);
}

/**
 * サンドバッグ（鎖付き・天井吊り）。ジオメトリ原点 = 吊り元（天井）。
 * update(dt) で鎖を支点に微かに揺れる。
 */
function buildSandbagGeometry(T) {
  const colorOf = (hex) => {
    const c = new T.Color(hex);
    return [c.r, c.g, c.b];
  };
  const parts = [];
  const add = (geometry, hex) => {
    parts.push({ geometry, color: colorOf(hex) });
  };

  // 天井の吊り金具
  add(new T.CylinderGeometry(0.05, 0.05, 0.05, 10).translate(0, 0, 0), '#3a4048');
  // 鎖3本（バッグ天面へ向かう）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    add(
      new T.CylinderGeometry(0.011, 0.011, 0.62, 6)
        .rotateX(Math.cos(a) * 0.16)
        .rotateZ(-Math.sin(a) * 0.16)
        .translate(Math.cos(a) * 0.045, -0.32, Math.sin(a) * 0.045),
      '#5a626e',
    );
    add(new T.CylinderGeometry(0.014, 0.014, 0.05, 6).translate(Math.cos(a) * 0.055, -0.62, Math.sin(a) * 0.055), '#7d8694');
  }
  // バッグ本体（牛革）
  add(new T.CylinderGeometry(0.165, 0.165, 0.96, 18).translate(0, -1.16, 0), '#5b3a24');
  add(new T.CylinderGeometry(0.17, 0.17, 0.05, 18).translate(0, -0.66, 0), '#7a5232');
  add(new T.CylinderGeometry(0.17, 0.17, 0.05, 18).translate(0, -1.66, 0), '#7a5232');
  add(new T.CylinderGeometry(0.155, 0.10, 0.05, 16).translate(0, -1.70, 0), '#3d2617');
  // 革の補強テープ
  for (const yy of [-0.95, -1.37]) {
    add(new T.CylinderGeometry(0.168, 0.168, 0.035, 18).translate(0, yy, 0), '#2f1c10');
  }
  // 白い一文字
  add(new T.BoxGeometry(0.16, 0.16, 0.012).translate(0, -1.16, 0.166), '#e9e1d0');

  return mergeColoredParts(T, parts);
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------
export function createOfficeDetails(T, officeGroup) {
  if (!T || !officeGroup) return null;

  const group = new T.Group();
  group.name = 'Tank Detective Office Details';
  const disposables = [];
  const textures = [];
  let meshCount = 0;

  const track = (obj) => {
    obj.traverse((o) => {
      o.castShadow = false;      // 影トグルゼロ厳守
      if (o.isMesh) {
        o.receiveShadow = true;
        meshCount += 1;
      }
    });
    group.add(obj);
    return obj;
  };

  const propMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.22,
  });
  disposables.push(propMat);

  // 1. ゴッドレイ光柱（1ドローコール・加算合成）
  const rayTex = createGodRayTexture(T);
  const rayGeo = new T.PlaneGeometry(4.6, 2.4);
  const rayMat = new T.MeshBasicMaterial({
    map: rayTex,
    transparent: true,
    opacity: 0.5,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const rayMesh = new T.Mesh(rayGeo, rayMat);
  rayMesh.name = 'Office Details God Rays';
  rayMesh.position.set(-1.75, 1.62, -0.9);
  rayMesh.rotation.set(0, Math.PI * 0.16, -0.10);
  rayMesh.renderOrder = 6;
  track(rayMesh);
  disposables.push(rayGeo, rayMat);
  if (rayTex) textures.push(rayTex);

  // 2. 事件捜査ボード（既存ボード面の直前 y1.85 に重ねる）
  const boardTex = createInvestigationBoardTexture(T);
  const boardGeo = new T.PlaneGeometry(2.7, 1.3);
  const boardMat = new T.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.9,
    metalness: 0.02,
  });
  const boardMesh = new T.Mesh(boardGeo, boardMat);
  boardMesh.name = 'Office Details Investigation Board';
  boardMesh.position.set(-0.8, 1.85, -3.21);
  track(boardMesh);
  disposables.push(boardGeo, boardMat);
  if (boardTex) textures.push(boardTex);

  // 3. 入口レトロ看板（南壁の内側・ドアの真上）
  const signTex = createEntranceSignTexture(T);
  const signGeo = new T.PlaneGeometry(2.0, 0.5);
  const signMat = new T.MeshStandardMaterial({
    map: signTex,
    roughness: 0.55,
    metalness: 0.3,
    emissive: new T.Color(0x2a1d0c),
    emissiveIntensity: 0.35,
  });
  const signMesh = new T.Mesh(signGeo, signMat);
  signMesh.name = 'Office Details Entrance Sign';
  signMesh.position.set(0, 2.71, 3.16);
  signMesh.rotation.y = Math.PI; // 室内（-Z）向き（南壁内側 z=3.28 の手前）
  track(signMesh);
  disposables.push(signGeo, signMat);
  if (signTex) textures.push(signTex);

  // 4. チャンピオンベルト額縁（東壁・ダンベルラックの真上）
  const beltTex = createChampionBeltTexture(T);
  const beltGeo = new T.PlaneGeometry(1.1, 0.55);
  const beltMat = new T.MeshStandardMaterial({
    map: beltTex,
    roughness: 0.4,
    metalness: 0.45,
  });
  const beltMesh = new T.Mesh(beltGeo, beltMat);
  beltMesh.name = 'Office Details Champion Belt';
  beltMesh.position.set(4.06, 2.05, 0.4);
  beltMesh.rotation.y = -Math.PI / 2; // 室内（-X）向き
  track(beltMesh);
  disposables.push(beltGeo, beltMat);
  if (beltTex) textures.push(beltTex);

  // 5. 静的プロップ一括（デスク小物・椅子・ダンベル・ベンチプレス・ランプ本体）
  const propsGeo = buildPropsGeometry(T);
  const propsMesh = new T.Mesh(propsGeo, propMat);
  propsMesh.name = 'Office Details Props';
  track(propsMesh);
  disposables.push(propsGeo);

  // 6. サンドバッグ（吊り元を支点に微かに揺れる）
  const sandbagGeo = buildSandbagGeometry(T);
  const sandbagMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.1,
  });
  const sandbagMesh = new T.Mesh(sandbagGeo, sandbagMat);
  sandbagMesh.name = 'Office Details Sandbag';
  const sandbagPivot = new T.Group();
  sandbagPivot.position.set(3.30, H - 0.04, 1.75);
  sandbagPivot.add(sandbagMesh);
  track(sandbagPivot);
  disposables.push(sandbagGeo, sandbagMat);

  // 7. バンカーズランプの温かいグロー（加算スプライト相当の小さな板）
  const glowTex = createGlowTexture(T);
  const glowGeo = new T.PlaneGeometry(0.6, 0.6);
  const glowMat = new T.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.75,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const glowMesh = new T.Mesh(glowGeo, glowMat);
  glowMesh.name = 'Office Details Lamp Glow';
  glowMesh.position.set(1.12, 1.20, -1.42);
  glowMesh.renderOrder = 7;
  track(glowMesh);
  disposables.push(glowGeo, glowMat);
  if (glowTex) textures.push(glowTex);

  // 8. ジムコーナーの補助照明（影なし・ドローコール増ゼロ）
  const gymFill = new T.PointLight(0xffb877, 0.62, 5.2, 1.9);
  gymFill.position.set(2.75, 2.15, -1.35);
  gymFill.castShadow = false;
  group.add(gymFill);

  officeGroup.add(group);

  const bounds = validateOfficeBounds(OFFICE_DETAIL_SPECS);
  let elapsed = 0;
  let disposed = false;

  return {
    group,
    specs: OFFICE_DETAIL_SPECS,
    drawCalls: meshCount,
    bounds,
    update(dt = 0, clock = null) {
      if (disposed) return;
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      elapsed += step;
      const night = Math.max(0, Math.min(1, clock?.night ?? 0));
      const sunset = Math.max(0, Math.min(1, clock?.sunset ?? 0.85));
      const sunWarm = 1 - night * 0.8;

      // 光柱は夕陽が強いほど濃く、夜はほぼ消える（白飛び防止に低めに保つ）
      rayMat.opacity = (0.07 + 0.19 * sunset) * sunWarm;
      // ランプは常夜灯として夜ほど存在感が増す
      glowMat.opacity = 0.45 + 0.30 * night;
      signMat.emissiveIntensity = 0.22 + 0.30 * night;

      // サンドバッグの微かな揺れ（鎖の支点回転）
      const swing = Math.sin(elapsed * 0.9);
      sandbagPivot.rotation.z = swing * 0.035;
      sandbagPivot.rotation.x = Math.cos(elapsed * 0.7 + 0.6) * 0.022;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d?.dispose?.();
      for (const tex of textures) tex?.dispose?.();
      disposables.length = 0;
      textures.length = 0;
    },
  };
}
