import { nightParadeSpirits, PARADE_ATTACKS } from './yokai-night.js?v=1';
import { RecruitFieldHeads, fieldHeadSlot } from './recruit-field-head.js?v=4';
import { FieldFigures } from './branch-field.js?v=68';
import { loadBranchArt, artReady, drawBranch } from './branch-art.js?v=68';
import { Scenery } from './scenery.js?v=84';
import { NightArt, drawEyes } from './night-art.js?v=84';
import { allyHeavyWeaponPose, soldierWeaponPose, drawSoldierProp, drawSoldierForearm, drawSoldierFist } from './soldier-melee-art.js?v=2';
import { combatReactionView, articulatedReaction, unriggedReaction } from './combat-reaction-art.js?v=65';
import { PLAYER_SHINOBI_ART, ninjaThrowVisual } from './ninja-player.js?v=1';
import { BOW_NOCK_PULL, bowVisualFrame } from './bow-visual.js?v=65';
import { ReplayScenery } from './replay-scenery.js?v=14';
import { ALLY_MOTIONS, allyMotionCell } from './ally-motion.js?v=12';
/**
 * 朧京立志伝 — iPhone 17品質 2.5D絵画「水墨×浮世絵」レンダラ（v0.3.0）
 * - 全キャラ・妖怪を透過済み手描きWebPスプライトでYソート立ち姿描画
 * - 呼吸・歩行バウンド＋前傾シアー・攻撃踏み込み・被弾白シルエット・回避蒼墨3連残像・吹っ飛び戦死アニメ
 * - シームレス地面テクスチャ＋川波紋アニメ＋戦痕デカール＋斜め陽光/月光レイ＋前景ボケ粒子＋多層霧
 */
import { MAP_WIDTH, MAP_HEIGHT } from './data.js?v=84';
import { spriteBank } from './sprites.js?v=84';
import { SLASH_CONTACT, SLASH_DURATION, heroSlashCell, slashCanEnhanceNext, slashTimingGrade } from './slash-timing.js?v=9';
import { gaitActorFor, enemyGaitActor, createGait, gaitPose, gaitDrawOps, rigOf } from './gait.js?v=65';
import { SHINOBI_ART } from './shinobi-art.js?v=1';
import { isShinobiWeapon, shinobiActorFor } from './shinobi.js?v=1';
import { heroKitFor, heroPartPoint, heroHandPoint, heroRangedPose, HERO_WEAPON_CUTS, HERO_GAIT_SOURCE_OFFSET, equippedGearVisuals } from './hero-kit.js?v=65';

export function peerBloodPoolScale(d, reduced = false) {
  if (!d.permanentPeer || d.pending || d.fainted || d.life <= 0 || !Number.isFinite(d.confirmedLife)) return 0;
  const confirmedFor = d.confirmedLife - d.life;
  if (reduced) return 1;
  const sinceFall = d.maxLife - d.life - .61;
  const t = Math.max(0, Math.min(1, Math.min(confirmedFor, sinceFall) / .54));
  return 1 - (1 - t) ** 2;
}

const INK = '#151013';
const GROUND_SQUASH = 0.6;
const FIELD_TREES = {
  pine: { src: new URL('../assets/scenery/field-pine.webp', import.meta.url).href, rootX: .258, height: 136, shadow: 57 },
  willow: { src: new URL('../assets/scenery/field-willow.webp', import.meta.url).href, rootX: .4735, height: 141, shadow: 50 },
};
const fieldTreeImages = new Map();

function getFieldTreeImage(kind) {
  if (!fieldTreeImages.has(kind)) {
    const img = new Image();
    fieldTreeImages.set(kind, img);
    img.src = FIELD_TREES[kind].src;
  }
  return fieldTreeImages.get(kind);
}

function createSeeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getThemePalette(theme) {
  switch (theme) {
    case 'fog_river':
      return {
        groundBase: '#4c5b56',
        roadTint: 'rgba(130, 122, 108, 0.36)',
        roadEdge: 'rgba(42, 54, 50, 0.58)',
        mistColor: 'rgba(148, 172, 186, 0.22)',
        rayColor: 'rgba(220, 236, 248, 0.08)',
        vignette: 'rgba(14, 24, 30, 0.54)',
        isNight: false,
      };
    case 'night_temple':
      return {
        groundBase: '#272939',
        roadTint: 'rgba(82, 74, 104, 0.24)',
        roadEdge: 'rgba(18, 16, 28, 0.68)',
        mistColor: 'rgba(104, 72, 158, 0.24)',
        rayColor: 'rgba(182, 206, 255, 0.08)',
        vignette: 'rgba(8, 6, 18, 0.66)',
        isNight: true,
      };
    case 'crimson_pass':
      return {
        groundBase: '#33222a',
        roadTint: 'rgba(110, 62, 68, 0.28)',
        roadEdge: 'rgba(28, 14, 20, 0.66)',
        mistColor: 'rgba(146, 48, 78, 0.24)',
        rayColor: 'rgba(255, 166, 140, 0.075)',
        vignette: 'rgba(20, 6, 14, 0.64)',
        isNight: true,
      };
    case 'hyakki_gate':
      return {
        groundBase: '#221c2f',
        roadTint: 'rgba(92, 68, 118, 0.25)',
        roadEdge: 'rgba(16, 10, 24, 0.72)',
        mistColor: 'rgba(128, 48, 162, 0.28)',
        rayColor: 'rgba(196, 172, 255, 0.09)',
        vignette: 'rgba(10, 4, 18, 0.7)',
        isNight: true,
      };
    case 'daylight':
    default:
      return {
        groundBase: '#aa997c',
        roadTint: 'rgba(218, 200, 168, 0.34)',
        roadEdge: 'rgba(72, 82, 48, 0.45)',
        mistColor: 'rgba(242, 228, 198, 0.1)',
        rayColor: 'rgba(255, 242, 202, 0.11)',
        vignette: 'rgba(28, 20, 12, 0.34)',
        isNight: false,
      };
  }
}

export class BattleRenderer {
  constructor(canvas, minimapCanvas) {
    this.recruitHeads = new RecruitFieldHeads();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.minimapCanvas = minimapCanvas;
    this.mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

    this.viewW = 390;
    this.viewH = 844;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.scale = 1;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.scenery = new URLSearchParams(window.location.search).get('astraScenery') === '0' ? null : new Scenery();
    this.lighting = new NightArt();
    this.figures=new FieldFigures();
    loadBranchArt().catch(()=>{});
    this.replayScenery = new ReplayScenery(new URLSearchParams(window.location.search).get('depthScenery') !== '0');
    this.legacyFieldTrees = new URLSearchParams(window.location.search).get('fieldTrees') === 'legacy';

    this.groundCanvas = null;
    this.decalCanvas = null;
    this.decalCtx = null;
    this.bakedStageId = null;
    this.hasDecalInk = false;
    this.vignetteBrush = null;
    this.bakedWithTex = false;
    this.palette = getThemePalette('daylight');

    // Pre-baked soft elliptical shadow sprite (avoids 160+ radial gradients per frame!)
    const sc = document.createElement('canvas');
    sc.width = 96;
    sc.height = 48;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(48, 24, 2, 48, 24, 46);
    sg.addColorStop(0, 'rgba(10, 6, 10, 0.9)');
    sg.addColorStop(0.65, 'rgba(10, 6, 10, 0.5)');
    sg.addColorStop(1, 'rgba(10, 6, 10, 0)');
    sctx.fillStyle = sg;
    sctx.beginPath();
    sctx.ellipse(48, 24, 46, 20, 0, 0, Math.PI * 2);
    sctx.fill();
    this.shadowCanvas = sc;
  }

  resize(width, height) {
    this.viewW = Math.max(240, Math.round(width));
    this.viewH = Math.max(240, Math.round(height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.vignetteBrush = null;
    const shortSide = Math.min(this.viewW, this.viewH);
    // Slightly wider camera framing to take in the grand army clashes
    this.scale = Math.max(0.62, Math.min(1.14, shortSide / 580));
  }

  ensureTerrainBaked(stage) {
    const texKey = stage.theme === 'daylight' || stage.theme === 'fog_river' ? 'ground_day' : 'ground_night';
    const tex = spriteBank.getTexture(texKey);
    const hasTex = Boolean(tex);
    if (this.bakedStageId === stage.id && this.groundCanvas && this.bakedWithTex === hasTex) return;
    this.bakedStageId = stage.id;
    this.bakedWithTex = hasTex;
    this.palette = getThemePalette(stage.theme);
    const pal = this.palette;

    const bScale = 0.5;
    const gw = Math.round(MAP_WIDTH * bScale);
    const gh = Math.round(MAP_HEIGHT * bScale);

    const gCanvas = document.createElement('canvas');
    gCanvas.width = gw;
    gCanvas.height = gh;
    const gctx = gCanvas.getContext('2d');
    gctx.scale(bScale, bScale);

    const rand = createSeeded(stage.id * 9187 + 1337);

    // 1. Seamless painted texture base (or tonal fallback while loading)
    if (tex) {
      const pat = gctx.createPattern(tex, 'repeat');
      gctx.fillStyle = pat;
      gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      // Stage mood color wash
      if (stage.theme === 'fog_river') {
        gctx.fillStyle = 'rgba(42, 72, 74, 0.34)';
        gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      } else if (stage.theme === 'crimson_pass') {
        gctx.fillStyle = 'rgba(92, 24, 38, 0.32)';
        gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      } else if (stage.theme === 'hyakki_gate') {
        gctx.fillStyle = 'rgba(54, 22, 82, 0.28)';
        gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      }
    } else {
      gctx.fillStyle = pal.groundBase;
      gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
    }

    // 2. Organic sun/shade depth washes across battlefield
    for (let i = 0; i < 42; i++) {
      const px = rand() * MAP_WIDTH;
      const py = rand() * MAP_HEIGHT;
      const rx = 110 + rand() * 190;
      const ry = rx * (0.42 + rand() * 0.28);
      gctx.fillStyle = i % 2 === 0 ? 'rgba(12, 8, 12, 0.08)' : 'rgba(255, 246, 224, 0.045)';
      gctx.beginPath();
      gctx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      gctx.fill();
    }

    // 3. Soft-edged main Heian highway / Suzaku courtyard avenue
    const roadTop = MAP_HEIGHT * 0.5 - 180;
    const roadH = 360;
    const roadGrad = gctx.createLinearGradient(0, roadTop - 40, 0, roadTop + roadH + 40);
    roadGrad.addColorStop(0, 'rgba(0,0,0,0)');
    roadGrad.addColorStop(0.14, pal.roadEdge);
    roadGrad.addColorStop(0.24, pal.roadTint);
    roadGrad.addColorStop(0.5, pal.isNight ? 'rgba(116, 102, 138, 0.16)' : 'rgba(244, 232, 206, 0.22)');
    roadGrad.addColorStop(0.76, pal.roadTint);
    roadGrad.addColorStop(0.86, pal.roadEdge);
    roadGrad.addColorStop(1, 'rgba(0,0,0,0)');
    gctx.fillStyle = roadGrad;
    gctx.fillRect(0, roadTop - 40, MAP_WIDTH, roadH + 80);

    // Subtle wheel tracks / stone curb stones
    if (!pal.isNight) {
      gctx.fillStyle = 'rgba(54, 42, 28, 0.11)';
      gctx.fillRect(0, roadTop + 88, MAP_WIDTH, 22);
      gctx.fillRect(0, roadTop + roadH - 110, MAP_WIDTH, 22);
    } else {
      gctx.strokeStyle = 'rgba(196, 184, 212, 0.12)';
      gctx.lineWidth = 3;
      for (let x = 20; x < MAP_WIDTH; x += 120) {
        gctx.strokeRect(x, roadTop + 6, 98, 22);
        gctx.strokeRect(x, roadTop + roadH - 28, 98, 22);
      }
    }

    // Scattered subtle mossy watercolor dabs along borders
    for (let i = 0; i < 120; i++) {
      const side = rand() < 0.5 ? roadTop - 16 + rand() * 34 : roadTop + roadH - 18 + rand() * 34;
      const gx = rand() * MAP_WIDTH;
      gctx.fillStyle = pal.isNight ? 'rgba(30, 48, 44, 0.16)' : 'rgba(72, 88, 46, 0.14)';
      gctx.beginPath();
      gctx.ellipse(gx, side, 22 + rand() * 34, 8 + rand() * 10, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
      gctx.fill();
    }

    // Stage 2 river banks & wooden bridges (animated ripples drawn live!)
    if (stage.river) {
      const r = stage.river;
      const rw = r.xMax - r.xMin;
      gctx.fillStyle = '#4e4c44';
      gctx.fillRect(r.xMin - 28, 0, rw + 56, MAP_HEIGHT);
      const wGrad = gctx.createLinearGradient(r.xMin, 0, r.xMax, 0);
      wGrad.addColorStop(0, '#172f3f');
      wGrad.addColorStop(0.5, '#26536b');
      wGrad.addColorStop(1, '#142936');
      gctx.fillStyle = wGrad;
      gctx.fillRect(r.xMin, 0, rw, MAP_HEIGHT);
      for (const b of r.bridges || []) {
        gctx.fillStyle = '#5c3f28';
        gctx.fillRect(r.xMin - 20, b.yMin, rw + 40, b.yMax - b.yMin);
        gctx.strokeStyle = 'rgba(18, 12, 10, 0.72)';
        gctx.lineWidth = 3;
        for (let bx = r.xMin - 12; bx < r.xMax + 18; bx += 22) {
          gctx.beginPath(); gctx.moveTo(bx, b.yMin); gctx.lineTo(bx, b.yMax); gctx.stroke();
        }
        gctx.fillStyle = '#992222';
        gctx.fillRect(r.xMin - 22, b.yMin - 7, rw + 44, 12);
        gctx.fillRect(r.xMin - 22, b.yMax - 5, rw + 44, 12);
        gctx.strokeRect(r.xMin - 22, b.yMin - 7, rw + 44, 12);
        gctx.strokeRect(r.xMin - 22, b.yMax - 5, rw + 44, 12);
      }
    }

    // Subtle ink-frame border at world boundary
    gctx.strokeStyle = 'rgba(10, 8, 12, 0.75)';
    gctx.lineWidth = 36;
    gctx.strokeRect(18, 18, MAP_WIDTH - 36, MAP_HEIGHT - 36);

    this.groundCanvas = gCanvas;

  }

  flushDecals(world) {
    const decals = world.consumeDecals();
    if (!decals.length) return;
    if (!this.decalCanvas) {
      const dCanvas = document.createElement('canvas');
      dCanvas.width = Math.round(MAP_WIDTH * .5);
      dCanvas.height = Math.round(MAP_HEIGHT * .5);
      this.decalCanvas = dCanvas;
      this.decalCtx = dCanvas.getContext('2d');
      this.decalCtx.scale(.5,.5);
    }
    this.hasDecalInk = true;
    const dctx = this.decalCtx;
    for (const d of decals) {
      dctx.save();
      dctx.translate(d.x, d.y);
      dctx.scale(1, GROUND_SQUASH);
      dctx.rotate(d.angle || 0);
      dctx.fillStyle = d.color;
      if (d.kind === 'slash') {
        dctx.beginPath();
        dctx.ellipse(0, 0, d.size, d.size * 0.16, 0, 0, Math.PI * 2);
        dctx.fill();
      } else {
        dctx.beginPath();
        dctx.arc(0, 0, d.size, 0, Math.PI * 2);
        dctx.fill();
        for (let i = 0; i < 4; i++) {
          const a = i * 1.58 + (d.angle || 0);
          dctx.beginPath();
          dctx.arc(Math.cos(a) * d.size * 0.95, Math.sin(a) * d.size * 0.95, d.size * 0.22, 0, Math.PI * 2);
          dctx.fill();
        }
      }
      dctx.restore();
    }
  }

  render(world) {
    const scenery = this.scenery;
    scenery?.select(world.stage);
    if (this.decalStage !== world.stage) {
      this.decalStage = world.stage;
      this.palette = getThemePalette(world.stage.theme);
      if (this.hasDecalInk) this.decalCtx?.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      this.hasDecalInk = false;
      this.vignetteBrush = null;
    }
    if (!scenery?.ready) this.ensureTerrainBaked(world.stage);
    this.flushDecals(world);

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = scenery?.palette.ink ?? (this.palette.isNight ? '#0a0812' : '#261e16');
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const cameraScale = this.scale * (world.replayFocus ? 1.35 : 1);
    const sx = world.shake > 0.2 ? (Math.random() - 0.5) * world.shake * 1.5 : 0;
    const sy = world.shake > 0.2 ? (Math.random() - 0.5) * world.shake * 1.5 : 0;

    ctx.save();
    ctx.translate(this.viewW * 0.5 + sx, this.viewH * 0.5 + sy);
    ctx.scale(cameraScale, cameraScale);
    ctx.translate(-world.camX, -world.camY);

    // Paint before combat markers; maintain the old terrain while the WebP decodes.
    const lit = this.lighting;
    this.figures.begin(lit,world.time,!!this.reducedMotion?.matches);
    const hw = this.viewW / (2 * cameraScale) + 24, hh = this.viewH / (2 * cameraScale) + 24;
    const painted = scenery?.ready;
    if (painted) {
      const scene = this.reducedMotion?.matches ? { ...world, time: 0 } : world;
      scenery.drawGround(ctx, scene, hw, hh);
      lit.begin(scene, hw, hh);
    } else {
      lit.active = false;
      if (this.groundCanvas) ctx.drawImage(this.groundCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT);
      if (world.stage.river) this.drawRiverRipples(ctx, world.stage.river, world.time);
    }
    if (this.hasDecalInk) ctx.drawImage(this.decalCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT);
    lit.drawGround(ctx);
    const stall = world.udonStall;
    const stallNight = world.stage.timeOfDay ? world.stage.timeOfDay === 'night' : this.palette.isNight;
    if (stallNight && stall && Math.abs(stall.x-world.camX) < hw+150 && Math.abs(stall.y-world.camY) < hh+110) {
      this.drawUdonGroundLight(ctx, stall);
    }
    if (world.replayPlayback) this.replayScenery.draw(ctx, world, this.viewW, this.viewH, this.dpr, this.reducedMotion?.matches);
    if (painted && lit.active) {
      const cast = (u, key) => {
        const figure=this.figures.get(u);
        if(figure)return this.figures.cast(ctx,figure);
        const sp = spriteBank.get(key);
        if (sp) lit.cast(ctx, u, sp.img, sp.drawH * sp.aspect, sp.drawH, sp.footPad);
      };
      const visible = o => Math.abs(o.x-world.camX) <= hw+140 && Math.abs(o.y-world.camY) <= hh+150;
      for (const p of world.pillars) if (visible(p)) scenery.drawLandmark(ctx,p,world,lit,true);
      // Keep the ordinary contact shadow for every actor. Only nearby units
      // get the costly stretched silhouette, and each side has a hard budget.
      let allyBudget = 6, enemyBudget = 6;
      const nearby = o => Math.abs(o.x-world.player.x) < 275 && Math.abs(o.y-world.player.y) < 220 && visible(o);
      for (const a of world.allies) if (allyBudget && a.alive && !a.downed && nearby(a)) {
        cast(a,spriteBank.keyForHuman(a,false)); --allyBudget;
      }
      for (const e of world.enemies) if (enemyBudget && e.alive && nearby(e)) {
        cast(e,spriteBank.keyForEnemy(e)); --enemyBudget;
      }
      cast(world.player,'hero');
    }

    // 2. Ground projections: telegraphs, barriers, shockwaves, slashes, traps, smoke
    this.drawTelegraphs(ctx, world);
    this.drawBarriers(ctx, world);
    this.drawShockwaves(ctx, world);
    this.drawCaltrops(ctx, world);
    this.drawSlashes(ctx, world);
    this.drawThrusts(ctx, world);
    this.drawSmokeClouds(ctx, world);

    // 3. Dash real-silhouette cyan/indigo afterimages
    for (const af of world.afterimages) {
      const t = af.life / af.maxLife;
      const heroClass = world.stats?.heroClass || world.player?.heroClass || 'soldier';
      const sp = spriteBank.get(heroClass==='shinobi' ? 'ally_shinobi' : 'hero');
      ctx.save();
      ctx.globalAlpha = t * 0.5;
      ctx.translate(af.x, af.y);
      ctx.scale(af.facingX, 1);
      const hero=this.figures.get(world.player);
      if(hero)this.figures.trace(ctx,hero);
      else if (sp) {
        const dh = sp.drawH;
        const dw = dh * sp.aspect;
        const variant=heroClass==='soldier'&&soldierWeaponPose(world.player);
        const trace=heroClass==='shinobi'||(heroClass==='soldier'&&!variant)?sp.cyan:this.heroWithoutSword(sp.cyan);
        ctx.drawImage(trace, -dw * 0.5, -dh + sp.footPad, dw, dh);
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(0, -28, 16, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Y-SORT all visible 2.5D standing entities (viewport-culled for silky 160+ unit FPS!)
    const halfW = (this.viewW * 0.5) / cameraScale + 160;
    const halfH = (this.viewH * 0.5) / cameraScale + 220;
    const minX = world.camX - halfW;
    const maxX = world.camX + halfW;
    const minY = world.camY - halfH;
    const maxY = world.camY + halfH + 80;
    const inView = (obj) => obj.x >= minX && obj.x <= maxX && obj.y >= minY && obj.y <= maxY;

    const drawList = [];
    const cage = world.capturedWarrior;
    if (cage && inView(cage)) drawList.push({ y: cage.y, draw: () => this.drawWarriorCage(ctx,cage) });
    const rescue = world.civilianRescue;
    if (rescue && inView(rescue) && (rescue.phase === 'waiting' || rescue.phase === 'active' || rescue.labelTime > 0)) {
      drawList.push({ y: rescue.y, draw: () => this.drawCivilianRescue(ctx, rescue) });
    }
    if (world.udonStall && inView(world.udonStall)) {
      const stall = world.udonStall;
      drawList.push({ y: stall.y, draw: () => this.drawUdonStall(ctx, stall, this.reducedMotion?.matches ? 1.5 : world.time, stallNight) });
    }
    for (const pil of world.pillars) {
      if (inView(pil)) drawList.push({ y: pil.y, draw: () => { if (!painted || !scenery.drawLandmark(ctx, pil, world, lit)) this.drawPillar(ctx, pil, world.time); } });
    }
    for (const r of world.rifts) {
      if (r.alive && inView(r)) drawList.push({ y: r.y, draw: () => this.drawRift(ctx, r, world.time) });
    }
    for (const drop of world.loot || []) {
      if (inView(drop)) drawList.push({ y: drop.y, draw: () => this.drawLoot(ctx, drop, world.time) });
    }
    for (const d of world.dyingUnits) {
      if (d.life > 0 && inView(d)) drawList.push({ y: d.y - 2, draw: () => this.drawDyingUnit(ctx, d) });
    }
    for (const a of world.allies) {
      if (a.alive && inView(a)) drawList.push({ y: a.y, draw: () => this.drawHumanUnit(ctx, a, false, world) });
    }
    const inNightParade = world.paradeTime !== undefined;
    for (const e of world.enemies) {
      if (e.alive && inView(e)) drawList.push({ y: e.y, draw: () => this.drawEnemy(ctx, e, world.time, inNightParade) });
    }
    if (world.paradeTime > 0) {
      for (const spirit of nightParadeSpirits(world.paradeTime)) {
        if (inView(spirit)) drawList.push({ y: spirit.y, draw: () => this.drawParadeSpirit(ctx, spirit) });
      }
    }
    drawList.push({ y: world.player.y, draw: () => this.drawHumanUnit(ctx, world.player, true, world) });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 5. Projectiles, particles & world ambient
    this.drawProjectiles(ctx, world, hw, hh);
    this.drawParticles(ctx, world, hw, hh);
    this.drawAmbient(ctx, world, hw, hh);

    // 6. Floating combat popups
    this.drawPopups(ctx, world, hw, hh);

    ctx.restore(); // exit camera transform

    // 7. Cinematic screen-space atmosphere (god rays + soft drifting mist + vignette)
    if (painted) scenery.drawAtmosphere(ctx, this.reducedMotion?.matches ? { ...world, time: 0 } : world, this.viewW, this.viewH, cameraScale);
    else {
      this.drawGodRays(ctx, world.time);
      this.drawScreenMist(ctx, world.time);
    }

    if (!this.vignetteBrush) {
      const vig = ctx.createRadialGradient(
        this.viewW * 0.5, this.viewH * 0.5, Math.min(this.viewW, this.viewH) * 0.32,
        this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.74
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, this.palette.vignette);
      this.vignetteBrush = vig;
    }
    ctx.fillStyle = this.vignetteBrush;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    this.drawEdgeIndicator(ctx, world);
    ctx.restore();

    this.drawMinimap(world);
  }

  drawWarriorCage(ctx, cage) {
    ctx.save(); ctx.translate(cage.x,cage.y);
    const freed = cage.phase === 'freed';
    ctx.fillStyle = '#160f1399'; ctx.beginPath();
    ctx.ellipse(0,-1,37,12,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = '#322727'; ctx.strokeStyle = '#1f1719'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-26,-42); ctx.lineTo(-15,-54); ctx.lineTo(37,-54); ctx.lineTo(26,-42);
    ctx.lineTo(26,0); ctx.lineTo(-26,0); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!freed) {
      ctx.fillStyle = '#8d99a6'; ctx.strokeStyle = '#1f1719';
      ctx.beginPath(); ctx.moveTo(-4,-31); ctx.lineTo(6,-31); ctx.lineTo(13,-18);
      ctx.lineTo(9,-7); ctx.lineTo(-11,-7); ctx.lineTo(-12,-18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c29374'; ctx.beginPath(); ctx.ellipse(1,-34,5,6,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = '#34313b'; ctx.fillRect(-4,-39,10,4);
    }
    ctx.lineWidth = 4; ctx.strokeStyle = '#9d7961';
    ctx.strokeRect(-26,-44,52,44);
    for (const x of [-17, -8, 1, 10, 19]) {
      if (freed && x >= -8 && x <= 10) continue;
      ctx.beginPath(); ctx.moveTo(x,-43); ctx.lineTo(x,-1); ctx.stroke();
    }
    if (freed) {
      ctx.strokeStyle = '#ad8567';
      ctx.beginPath(); ctx.moveTo(-8,-36); ctx.lineTo(-29,-30); ctx.lineTo(-29,6); ctx.lineTo(-8,1); ctx.stroke();
    } else {
      ctx.fillStyle = cage.phase === 'unlocked' ? '#d2edac' : '#e7c1e9';
      ctx.fillRect(2,-21,5,6);
    }
    ctx.restore();
  }

  drawCivilianRescue(ctx, scene) {
    ctx.save();
    ctx.translate(scene.x, scene.y);
    if (scene.phase === 'saved' || scene.phase === 'expired') {
      ctx.globalAlpha = Math.min(1, scene.labelTime / 1.2);
      // A short departing silhouette, not an ally or a combat hitbox.
      ctx.translate((scene.phase === 'saved' ? 5 - scene.labelTime : 0) * 11, 0);
    }
    ctx.lineJoin = 'round';
    const injured = scene.group === '負傷者';
    for (const [i, dx, dy] of [[0,-13,0],[1,13,4]]) {
      ctx.save();
      const hurt = injured && i === 0;
      ctx.translate(dx, dy);
      if (hurt) ctx.rotate(-.69);
      ctx.fillStyle = '#16121799';
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 4, 0, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = i ? '#536e6f' : '#a7886c'; ctx.strokeStyle = '#2a2020'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-5,-29); ctx.quadraticCurveTo(0,-35,6,-29);
      ctx.lineTo(10,-21); ctx.lineTo(7,-14); ctx.lineTo(9,-2);
      ctx.lineTo(-8,-2); ctx.lineTo(-6,-14); ctx.lineTo(-10,-21);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d8a183';
      ctx.beginPath(); ctx.ellipse(0,-34,5.3,6.4,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2e2927';
      ctx.beginPath(); ctx.ellipse(-1,-38,5.4,2.7,-.2,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#ead8bc'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-4,-27); ctx.lineTo(5,-19); ctx.lineTo(-6,-17); ctx.stroke();
      if (hurt) {
        ctx.strokeStyle = '#f2dec9'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-4,-36); ctx.lineTo(4,-34); ctx.stroke();
      }
      ctx.restore();
    }
    const active = scene.phase === 'active';
    if (active || scene.phase === 'waiting') {
      ctx.translate(0,-62);
      ctx.fillStyle = active ? '#ffe1a6' : '#f0dec0'; ctx.strokeStyle = '#35201b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0,-12); ctx.lineTo(11,0);
      ctx.lineTo(0,12); ctx.lineTo(-11,0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#452e25'; ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!',0,1);
    }
    ctx.restore();
  }

  drawRiverRipples(ctx, r, time) {
    const rw = r.xMax - r.xMin;
    ctx.save();
    ctx.strokeStyle = 'rgba(204, 232, 245, 0.28)';
    ctx.lineWidth = 2.4;
    for (let y = (time * 32) % 44; y < MAP_HEIGHT; y += 44) {
      ctx.beginPath();
      ctx.moveTo(r.xMin + 14, y);
      ctx.quadraticCurveTo(r.xMin + rw * 0.5, y + Math.sin(time * 2 + y * 0.04) * 10, r.xMax - 14, y + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawGroundShadow(ctx, x, y, rx, alpha = 0.42) {
    const ry = rx * 0.42;
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    ctx.drawImage(this.shadowCanvas, x - rx, y + 2 - ry, rx * 2, ry * 2);
    ctx.globalAlpha = 1;
  }

  drawPillar(ctx, pil, time) {
    const x = pil.x;
    const y = pil.y;
    if (pil.kind === 'pine') {
      if (!this.legacyFieldTrees) {
        // Only the artwork differs. The pillar still sorts and collides at its original root.
        const kind = y >= MAP_HEIGHT / 2 ? 'willow' : 'pine';
        const art = FIELD_TREES[kind];
        const img = getFieldTreeImage(kind);
        if (img.complete && img.naturalWidth && img.naturalHeight) {
          const w = art.height * img.naturalWidth / img.naturalHeight;
          this.drawGroundShadow(ctx, x + 13, y + 3, art.shadow, .28);
          ctx.drawImage(img, x - w * art.rootX, y - art.height + 4, w, art.height);
          return;
        }
      }
      this.drawGroundShadow(ctx, x + 16, y + 6, 72, 0.36);
      // Mossy base boulders
      ctx.fillStyle = '#4e4942';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x - 18, y + 2, 20, 10, -0.1, 0, Math.PI * 2);
      ctx.ellipse(x + 18, y + 4, 16, 8, 0.14, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();

      // Sweeping gnarled trunk
      const tg = ctx.createLinearGradient(x - 14, y, x + 14, y);
      tg.addColorStop(0, '#362319');
      tg.addColorStop(0.5, '#62422d');
      tg.addColorStop(1, '#2b1b13');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(x - 13, y + 6);
      ctx.quadraticCurveTo(x - 18, y - 34, x - 5, y - 78);
      ctx.lineTo(x + 7, y - 84);
      ctx.quadraticCurveTo(x + 14, y - 38, x + 14, y + 6);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Layered painterly pine needle clouds
      const drawCanopy = (cx, cy, rx, ry, col, hi) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i <= 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const m = i % 2 === 0 ? 1.1 : 0.86;
          const px = cx + Math.cos(a) * rx * m;
          const py = cy + Math.sin(a) * ry * m;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.quadraticCurveTo(cx + Math.cos(a - 0.3) * rx * 1.16, cy + Math.sin(a - 0.3) * ry * 1.16, px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = hi;
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.14, cy - ry * 0.25, rx * 0.56, ry * 0.34, -0.06, 0, Math.PI * 2);
        ctx.fill();
      };
      const c1 = this.palette.isNight ? '#162928' : '#213a2d';
      const c2 = this.palette.isNight ? '#1e3934' : '#2e5138';
      const hi = this.palette.isNight ? 'rgba(92, 138, 126, 0.35)' : 'rgba(136, 170, 96, 0.42)';
      drawCanopy(x - 26, y - 62, 42, 20, c1, hi);
      drawCanopy(x + 28, y - 70, 38, 18, c1, hi);
      drawCanopy(x + 2, y - 92, 44, 22, c2, hi);
      drawCanopy(x - 3, y - 118, 28, 15, c2, hi);
      return;
    }

    if (pil.kind === 'torii_post') {
      this.drawGroundShadow(ctx, x + 10, y + 6, 30, 0.42);
      const vg = ctx.createLinearGradient(x - 14, y, x + 14, y);
      vg.addColorStop(0, '#6e1918');
      vg.addColorStop(0.42, '#c8342e');
      vg.addColorStop(1, '#581313');
      ctx.fillStyle = vg;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillRect(x - 13, y - 102, 26, 106);
      ctx.strokeRect(x - 13, y - 102, 26, 106);
      ctx.fillStyle = '#272326';
      ctx.fillRect(x - 18, y - 16, 36, 20);
      ctx.strokeRect(x - 18, y - 16, 36, 20);
      ctx.fillStyle = '#9e2220';
      ctx.fillRect(x - 26, y - 112, 52, 13);
      ctx.strokeRect(x - 26, y - 112, 52, 13);
      ctx.fillStyle = '#1b171b';
      ctx.fillRect(x - 30, y - 120, 60, 9);
      ctx.strokeRect(x - 30, y - 120, 60, 9);
      return;
    }

    if (pil.kind === 'temple_pillar') {
      this.drawGroundShadow(ctx, x + 8, y + 5, 34, 0.44);
      const pg = ctx.createLinearGradient(x - 18, y, x + 18, y);
      pg.addColorStop(0, '#3a271c');
      pg.addColorStop(0.45, '#6e4e38');
      pg.addColorStop(1, '#2b1c14');
      ctx.fillStyle = pg;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillRect(x - 18, y - 96, 36, 100);
      ctx.strokeRect(x - 18, y - 96, 36, 100);
      ctx.fillStyle = '#5c5854';
      ctx.fillRect(x - 23, y - 12, 46, 16);
      ctx.strokeRect(x - 23, y - 12, 46, 16);
      ctx.fillStyle = '#33241c';
      ctx.fillRect(x - 26, y - 106, 52, 14);
      ctx.strokeRect(x - 26, y - 106, 52, 14);
      return;
    }

    // Warm mossy stone lantern (toro)
    this.drawGroundShadow(ctx, x + 6, y + 4, 26, 0.4);
    const pulse = 0.84 + Math.sin(time * 5.2 + x * 0.05) * 0.16;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.fillStyle = '#6b655c';
    ctx.fillRect(x - 10, y - 40, 20, 42);
    ctx.strokeRect(x - 10, y - 40, 20, 42);
    ctx.fillRect(x - 16, y - 58, 32, 20);
    ctx.strokeRect(x - 16, y - 58, 32, 20);
    ctx.fillStyle = `rgba(255, 208, 118, ${pulse})`;
    ctx.fillRect(x - 9, y - 54, 18, 12);
    ctx.fillStyle = '#4e4a44';
    ctx.beginPath();
    ctx.moveTo(x - 24, y - 56);
    ctx.quadraticCurveTo(x, y - 76, x + 24, y - 56);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y - 48, 3, x, y - 48, 92);
    g.addColorStop(0, `rgba(255, 196, 98, ${0.38 * pulse})`);
    g.addColorStop(0.5, `rgba(255, 142, 48, ${0.14 * pulse})`);
    g.addColorStop(1, 'rgba(255, 120, 32, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - 48, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawRift(ctx, r, time) {
    if (r.humanRelay) {
      ctx.save();
      ctx.translate(r.x, r.y);
      this.drawGroundShadow(ctx, 0, 4, r.radius * .9, .48);
      ctx.strokeStyle = '#21141a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-15, 0); ctx.lineTo(-15, -77);
      ctx.moveTo(13, -1); ctx.lineTo(13, -77);
      ctx.stroke();
      ctx.fillStyle = r.hurtFlash > 0 ? '#f2c3a1' : '#86372e';
      ctx.strokeStyle = '#bd795e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-15, -73); ctx.lineTo(13, -73); ctx.lineTo(11, -20);
      ctx.lineTo(-1, -25); ctx.lineTo(-12, -20); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e9cb9d';
      ctx.beginPath();
      ctx.ellipse(-1, -49, 6.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#231817'; ctx.fillRect(-22, -88, 44, 5);
      ctx.fillStyle = '#e69762'; ctx.fillRect(-22, -88, 44 * r.hp / r.maxHp, 5);
      ctx.restore();
      return;
    }
    const pulse = 1 + Math.sin(time * 4.2) * 0.08;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.save();
    ctx.scale(1, GROUND_SQUASH);
    const rg = ctx.createRadialGradient(0, 0, 6, 0, 0, r.radius * 2.1 * pulse);
    rg.addColorStop(0, 'rgba(8, 2, 18, 0.96)');
    rg.addColorStop(0.52, 'rgba(139, 44, 208, 0.62)');
    rg.addColorStop(1, 'rgba(139, 44, 208, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius * 2.1 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = r.hurtFlash > 0 ? '#fff' : '#e9d5ff';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius * 1.2 * pulse, time * 2.2, time * 2.2 + Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();

    const cg = ctx.createLinearGradient(0, 0, 0, -118);
    cg.addColorStop(0, 'rgba(168, 85, 247, 0.58)');
    cg.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.quadraticCurveTo(-12 + Math.sin(time * 3) * 10, -58, -5, -118);
    ctx.lineTo(5, -118);
    ctx.quadraticCurveTo(14 + Math.cos(time * 3) * 10, -58, 28, 0);
    ctx.closePath();
    ctx.fill();

    const bw = 58;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(-bw / 2, -124, bw, 6);
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(-bw / 2 + 1, -123, Math.max(0, (bw - 2) * (r.hp / r.maxHp)), 4);
    ctx.restore();
  }

  fieldPeerSprite(unit, key, art, source=art?.img, tone='ordinary') {
    if(!source)return source;
    return this.recruitHeads?.frame(source,[0,0,source.width,source.height],unit,'static',key,0,tone)||source;
  }

  fieldPeerStrip(ctx, unit, strip, key, cell, x, y, width, height) {
    const src=[cell*strip.cellW,0,strip.cellW,strip.cellH];
    const dressed=this.recruitHeads?.frame(strip.img,src,unit,'strip',key,cell);
    if(dressed)ctx.drawImage(dressed,x,y,width,height);
    else ctx.drawImage(strip.img,...src,x,y,width,height);
  }

  drawPeerCollapse(ctx, d) {
    const age = Math.max(0, d.maxLife - d.life);
    const reduced = this.reducedMotion?.matches;
    const clamp01 = n => Math.max(0, Math.min(n, 1));
    const buckle = clamp01(age / .28);
    const fall = reduced ? 1 : clamp01((age - .20) / .49) ** 1.45;
    const lower = reduced ? 1 : clamp01((age - .68) / .18);
    const weapon = d.unit.weapon;
    const role = weapon === 'bow' ? 2 : weapon === 'spear' ? 1 : 0;
    const bodyKey = d.unit.weapon==='talisman'&&fieldHeadSlot(d.unit)>=0 ? 'officer_mio' : spriteBank.keyForHuman(d.unit,false);
    const sp = spriteBank.get(bodyKey);
    // Decide at the beginning of the fall; a decode mid-shot can't swap a settled body.
    const corpse = spriteBank.peerCorpseStrip();
    const face = spriteBank.archerFaceFor(d.unit, false);
    this.peerFallArt ||= new WeakMap();
    if (!this.peerFallArt.has(d) && lower > 0) this.peerFallArt.set(d, corpse);
    const dressedPeer=d.unit.fieldLook && artReady();
    const settled = !dressedPeer && this.peerFallArt.get(d);

    ctx.save();
    ctx.globalAlpha = d.pending ? 1 : clamp01(d.life / .50);
    ctx.translate(d.x, d.y);
    ctx.scale(d.facingX >= 0 ? 1 : -1, 1);
    const pool = peerBloodPoolScale(d, reduced);
    if (pool > 0) {
      ctx.save();
      ctx.translate(-42, 14);
      ctx.scale(pool, pool);
      ctx.globalAlpha *= .58;
      ctx.fillStyle = '#65282c';
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 9, -.13, 0, Math.PI * 2);
      ctx.ellipse(-17, 3, 13, 6, -.29, 0, Math.PI * 2);
      ctx.ellipse(16, 4, 11, 4, .24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha *= .63;
      ctx.fillStyle = '#421c23';
      ctx.beginPath();
      ctx.ellipse(-3, 1, 18, 6, -.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (age >= .18 || reduced) {
      const flight = reduced ? 1 : clamp01((age - .18) / .52);
      ctx.save();
      ctx.translate(24 + flight * 34, -42 * (1 - flight) + 9 - 15 * Math.sin(flight * Math.PI));
      ctx.rotate(-.8 + 3.65 * flight);
      ctx.strokeStyle = role === 0 ? '#b0ae9b' : '#745334';
      ctx.lineWidth = role === 0 ? 2.7 : 2.1;
      ctx.beginPath();
      if (role === 2) {
        ctx.moveTo(-20, 0); ctx.quadraticCurveTo(0, -17, 20, 0); ctx.stroke();
        ctx.lineWidth = 0.8; ctx.strokeStyle = '#b8a68b';
        ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0);
      } else {
        ctx.moveTo(role === 1 ? -29 : -15, 0);
        ctx.lineTo(role === 1 ? 29 : 15, 0);
      }
      ctx.stroke(); ctx.restore();
    }
    ctx.translate(-8 * fall, 9 * buckle);
    const alpha = ctx.globalAlpha;
    if (!settled || lower < 1) {
      ctx.save();
      ctx.globalAlpha = alpha * (settled ? 1 - lower : 1);
      ctx.scale(1, 1 - .53 * fall + .06 * Math.sin(fall * Math.PI));
      ctx.rotate(-.16 * buckle - 1.26 * fall);
      ctx.scale(1 - .12 * buckle, 1 - .22 * buckle);
      if (dressedPeer) {
        const person={...d.unit,x:0,y:0,facingX:1,fieldLook:{...d.unit.fieldLook,unarmed:age>=.18||reduced}};
        drawBranch(ctx,person,0,true);
      } else if (sp && face) {
        const h = sp.drawH * ALLY_MOTIONS.bow.bodyRatio / .66;
        const w = h * face.cellW / face.cellH;
        ctx.drawImage(face.img, 3 * face.cellW, 0, face.cellW, face.cellH, -w / 2, -h * .90 + 2, w, h);
      } else if (sp) {
        const w = sp.drawH * sp.aspect;
        ctx.drawImage(this.fieldPeerSprite(d.unit,bodyKey,sp), -w / 2, -sp.drawH + sp.footPad, w, sp.drawH);
      } else {
        ctx.fillStyle = '#414837';
        ctx.fillRect(-11, -57, 22, 56);
      }
      ctx.restore();
    }
    if (settled && lower > 0) {
      ctx.globalAlpha = alpha * lower;
      const src=[role*240,0,240,150];
      const dressed=this.recruitHeads?.frame(settled,src,d.unit,'corpse','settled',role);
      if(dressed)ctx.drawImage(dressed,-90,-52.5,120,75);
      else ctx.drawImage(settled,...src,-90,-52.5,120,75);
      if (pool > 0 && spriteBank.corpsePallor) {
        ctx.globalAlpha *= pool;
        const pale=this.recruitHeads?.frame(spriteBank.corpsePallor,src,d.unit,'corpse','settled',role,'pallor');
        if(pale)ctx.drawImage(pale,-90,-52.5,120,75);
        else ctx.drawImage(spriteBank.corpsePallor,...src,-90,-52.5,120,75);
      }
    }
    ctx.restore();
    if (d.pending && d.life > 0) {
      const remaining = d.evacuationWaiting ? 1 : clamp01((d.rescueRemaining ?? 4) / 4);
      ctx.save();
      ctx.translate(d.x, d.y - 26);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#1a1816';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = d.evacuationWaiting ? '#9ddfff' : '#82e7db';
      ctx.beginPath(); ctx.arc(0, 0, 9, -Math.PI / 2, -Math.PI / 2 + remaining * Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.moveTo(0, -3); ctx.lineTo(0, 3); ctx.stroke();
      ctx.restore();
      if (d.evacuationWaiting) {
        ctx.save();
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#171415';
        ctx.fillStyle = '#9ddfff';
        ctx.strokeText('搬送待ち', d.x, d.y - 40);
        ctx.fillText('搬送待ち', d.x, d.y - 40);
        ctx.restore();
      }
    }
  }

  drawUdonGroundLight(ctx, stall) {
    ctx.save();
    ctx.translate(stall.x+22, stall.y+4);
    ctx.scale(1,.46);
    const glow=ctx.createRadialGradient(0,0,3,0,0,90);
    glow.addColorStop(0,'#f8aa5248');
    glow.addColorStop(.50,'#d777281e');
    glow.addColorStop(1,'#ce6e1800');
    ctx.fillStyle=glow;
    ctx.fillRect(-90,-90,180,180);
    ctx.restore();
  }

  drawUdonStall(ctx, stall, time, night) {
    ctx.save();
    ctx.translate(stall.x, stall.y);
    ctx.fillStyle = '#21170e66';
    ctx.beginPath(); ctx.ellipse(1, -2, 48, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#31221d'; ctx.fillRect(-35, -61, 70, 58);
    ctx.fillStyle = '#704b34'; ctx.fillRect(-39, -63, 6, 62); ctx.fillRect(33, -63, 6, 62);
    ctx.fillStyle = '#4e3327'; ctx.fillRect(-33, -24, 66, 22);
    ctx.strokeStyle = '#996b45'; ctx.lineWidth = 1;
    for (let x=-30;x<34;x+=8) {
      ctx.beginPath(); ctx.moveTo(x,-23); ctx.lineTo(x,-4); ctx.stroke();
    }
    ctx.fillStyle = '#c6915d'; ctx.fillRect(-40,-27,80,5);
    ctx.fillStyle = '#6b4131';
    ctx.beginPath(); ctx.moveTo(-47,-62); ctx.lineTo(-37,-80); ctx.lineTo(35,-80);
    ctx.lineTo(46,-62); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b97955'; ctx.lineWidth = 1;
    for(let x=-38;x<35;x+=8) {ctx.beginPath();ctx.moveTo(x,-79);ctx.lineTo(x*1.18,-63);ctx.stroke();}
    ctx.fillStyle = '#354955';
    ctx.fillRect(-43,-63,86,17);
    ctx.strokeStyle = '#d1bea18a';
    for(let x=-32;x<=34;x+=22) {ctx.beginPath();ctx.moveTo(x,-61);ctx.lineTo(x,-46);ctx.stroke();}
    ctx.fillStyle = '#efe1c4'; ctx.font = 'bold 12px serif'; ctx.textAlign = 'center';
    ctx.fillText('う ど ん',0,-50);
    ctx.fillStyle = '#292829'; ctx.fillRect(13,-34,19,8);
    ctx.beginPath();ctx.ellipse(22,-35,10,3,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle = '#b0a18e';ctx.beginPath();ctx.ellipse(22,-36,9,2.6,0,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle = '#debc8d';
    ctx.beginPath();ctx.arc(-19,-39,4.3,0,Math.PI*2);ctx.fill();
    ctx.fillStyle = '#685142';ctx.fillRect(-25,-34,12,8);
    // The lantern stays lit after serving the last bowl.
    ctx.strokeStyle = '#231713'; ctx.lineWidth = 1.3;
    ctx.beginPath();ctx.moveTo(34,-63);ctx.lineTo(34,-49);ctx.stroke();
    const lamp=ctx.createRadialGradient(34,-43,1,34,-43,night ? 33 : 12);
    lamp.addColorStop(0,night ? '#ffe4a7dd' : '#ffdf9c77');
    lamp.addColorStop(1,'#e6793100');
    ctx.fillStyle=lamp;ctx.fillRect(0,-78,68,68);
    ctx.fillStyle=night ? '#fbc77d' : '#cb8859';
    ctx.beginPath();ctx.ellipse(34,-43,5.5,7.4,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#8d4b35';ctx.lineWidth=.65;
    for (const d of [-2.7,0,2.7]) {
      ctx.beginPath();ctx.moveTo(30,-43+d);ctx.quadraticCurveTo(34,-42+d,38,-43+d);ctx.stroke();
    }
    if (!stall.served) {
      // Two pale ribbons emerge from the pot; the outer wisps dissolve into the dark.
      const ribbons = ctx.createLinearGradient(0,-35,0,-87);
      ribbons.addColorStop(0,night ? '#ffe5bfa0' : '#f8edcfb5');
      ribbons.addColorStop(.48,night ? '#ffdbac76' : '#fff6dd88');
      ribbons.addColorStop(1,'#fff0d300');
      ctx.strokeStyle=ribbons;
      ctx.lineCap='round';
      for(let i=0;i<2;i++) {
        const sway=Math.sin(time*1.7+i*1.5)*4.2;
        ctx.lineWidth=i===0 ? 2.2 : 3.1;
        ctx.beginPath(); ctx.moveTo(20+4*i,-36);
        ctx.bezierCurveTo(14+4*i,-47,36+6*i+sway,-55,31+6*i+sway,-64);
        ctx.quadraticCurveTo(27+8*i+sway,-76,44+7*i+sway,-86);
        ctx.stroke();
      }
      // Soft wisps grow and fade as they drift sideways beyond the curtain.
      for (let i=5;i>=0;i--) {
        const age=((time*.49+i/6)%1+1)%1;
        const x=23+age*22+Math.sin(age*8+i)*3.4*age;
        const y=-38-age*46;
        const size=1.8+age*6;
        const opacity=(night ? .30 : .46)*Math.sin(age*Math.PI);
        const mist=ctx.createRadialGradient(x,y,0,x,y,size*1.8);
        mist.addColorStop(0,night ? 'rgba(255,220,173,'+opacity+')' : 'rgba(255,243,211,'+opacity+')');
        mist.addColorStop(1,'rgba(255,235,196,0)');
        ctx.fillStyle=mist;ctx.fillRect(x-size*2,y-size*2,size*4,size*4);
      }
    } else {
      ctx.fillStyle = '#d9ac79'; ctx.font = '9px serif'; ctx.fillText('売り切れ',0,-13);
    }
    ctx.restore();
  }

  drawLoot(ctx, drop, time) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.1 + (drop.phase || 0));
    ctx.save();
    ctx.translate(drop.x, drop.y);
    this.drawGroundShadow(ctx, 1, 2, 13, 0.34);
    if (drop.kind === 'secretSeal') {
      const rise = 2 * Math.sin(time * 3.8 + (drop.phase || 0));
      ctx.strokeStyle = `rgba(255,176,103,${.42 + pulse * .38})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + pulse * 3, 8 + pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.translate(0, -17 + rise);
      ctx.rotate(-.13);
      ctx.fillStyle = '#812f39';
      ctx.strokeStyle = '#f6c47e';
      ctx.lineWidth = 2;
      ctx.fillRect(-7,-10,14,20);
      ctx.strokeRect(-7,-10,14,20);
      ctx.fillStyle = '#fff1ac';
      ctx.font = '900 11px "Hiragino Mincho ProN", serif';
      ctx.textAlign = 'center';
      ctx.fillText('印',0,4);
      ctx.restore();
      return;
    }
    // Quiet golden ring so a dropped forge scrap reads at a glance.
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.2 + pulse * 0.25})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15 + pulse * 2.5, 6.5 + pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Broken steel offcut.
    ctx.fillStyle = '#475066';
    ctx.strokeStyle = '#141018';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-10, -4); ctx.lineTo(-3, -13); ctx.lineTo(8, -11);
    ctx.lineTo(11, -3); ctx.lineTo(3, 1); ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-5, -5); ctx.lineTo(6, -10);
    ctx.stroke();
    // Gold glint.
    ctx.fillStyle = `rgba(253, 224, 71, ${0.55 + pulse * 0.45})`;
    ctx.beginPath();
    ctx.moveTo(1, -22); ctx.lineTo(3.2, -17.5); ctx.lineTo(7.5, -15.5); ctx.lineTo(3.2, -13.5);
    ctx.lineTo(1, -9); ctx.lineTo(-1.2, -13.5); ctx.lineTo(-5.5, -15.5); ctx.lineTo(-1.2, -17.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawDyingUnit(ctx, d) {
    if (d.permanentPeer) return this.drawPeerCollapse(ctx, d);
    const t = Math.max(0, d.life / d.maxLife);
    const key = d.kind === 'human'
      ? spriteBank.keyForHuman(d.unit, false)
      : spriteBank.keyForEnemy(d.unit);
    const sp = key ? spriteBank.get(key) : null;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.globalAlpha = d.fainted ? t * 0.72 + 0.16 : t * 0.92;
    const fallAngle = (1 - t) * (d.fainted ? 1.15 : 1.35) * d.rotDir;
    ctx.rotate(fallAngle);
    ctx.scale(d.facingX, 1);
    if (sp) {
      const dh = sp.drawH;
      const dw = dh * sp.aspect;
      const picture=d.kind==='human'&&allyHeavyWeaponPose(d.unit)
        ?this.allyHeavyWeaponPicture(sp.img,false):sp.img;
      ctx.drawImage(picture, -dw * 0.5, -dh + sp.footPad, dw, dh);
    } else {
      ctx.fillStyle = d.unit.color || '#334155';
      ctx.beginPath();
      ctx.ellipse(0, -24, 18, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawReactionShadow(ctx, u, view, base, heavy = false, human = false) {
    const key = human && view.backKey ? view.backKey : view.key;
    const spread = Math.min(1, key[1] / 1.48);
    const contactSide = human && view.backKey ? -view.dir : view.hit;
    this.drawGroundShadow(ctx, u.x + contactSide * spread * (heavy ? 12 : 14), u.y,
      base*(1+.40*spread), .43);
    const land = human && view.backKey && view.phase==='down' && !view.reduced
      ? Math.max(0,1-Math.abs(view.fraction-.56)/.13) : view.land;
    if (!land) return;
    // A short patch of displaced ground pigment, not death blood or a rescue ring.
    ctx.save();
    ctx.fillStyle = `rgba(212,192,156,${land*.48})`;
    for (let i=0;i<4;i++) {
      const d = 8+i*6+(1-land)*7;
      ctx.beginPath();
      ctx.ellipse(u.x+contactSide*d, u.y+3-i%2*7, 3.3+land*2, 1.8, 0, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawUnriggedReaction(ctx, sp, unit, view) {
    const f = unriggedReaction(view, !!unit.isBoss);
    ctx.save();
    ctx.translate(unit.x,unit.y);
    ctx.scale(view.dir,1);
    if (sp) {
      const h = sp.drawH,w=h*sp.aspect;
      const img = sp.img, iw=img.naturalWidth || img.width, ih=img.naturalHeight || img.height;
      // Grounded legs/paws and a staggered upper plane: bend from the trunk rather
      // than spinning a rectangular painting, and retain the source face.
      const split = unit.isYokai ? .57 : .58;
      const seam = Math.floor(ih*split), overlap = Math.max(2,Math.round(ih*.045));
      const lower = h*(1-split)*f.lower;
      ctx.drawImage(img,0,seam-overlap,iw,ih-seam+overlap,-w*.5,sp.footPad-lower-overlap*h/ih,w,lower+overlap*h/ih);
      ctx.translate(f.shift,sp.footPad-lower);
      ctx.transform(1,0,-f.lean,1,0,0);
      ctx.drawImage(img,0,0,iw,seam,-w*.5,-h*split*f.upper,w,h*split*f.upper);
      ctx.restore();
      return h*(split*f.upper+(1-split)*f.lower);
    }
    ctx.fillStyle=unit.color || '#334155';
    ctx.beginPath();
    ctx.ellipse(f.shift,-20*f.upper,16,20*f.upper,Math.atan(f.lean),0,Math.PI*2);
    ctx.fill();
    ctx.restore();
    return 48*f.upper;
  }

  drawArticulatedReaction(ctx, unit, view, actor, image) {
    const pose = articulatedReaction(actor,view,this._reactionOps || (this._reactionOps=[]));
    ctx.save();
    this.drawLayeredGait(ctx,unit,actor,view.dir,image,false,pose.ops);
    ctx.restore();
    return {pelvisX:pose.torso.x, pelvisY:pose.torso.y, lean:pose.torso.rot, scaleY:pose.torso.scaleY};
  }

  soldierMeleePicture(original, atlas) {
    this._soldierMeleeClean ||= new WeakMap();
    if(this._soldierMeleeClean.has(original))return this._soldierMeleeClean.get(original);
    const source=this.heroWithoutSword(original,atlas);
    const c=document.createElement('canvas');
    c.width=source.width;c.height=source.height;
    const pen=c.getContext('2d');pen.drawImage(source,0,0);
    const [ox,oy]=atlas?HERO_GAIT_SOURCE_OFFSET:[0,0];
    const shape=points=>{
      pen.beginPath();
      points.forEach(([x,y],i)=>i?pen.lineTo(ox+x,oy+y):pen.moveTo(ox+x,oy+y));
      pen.closePath();
    };
    // Clear only the painted folded forearm/hands. The hat, face, shoulders,
    // and the original shoulder-to-sleeve paint are not touched.
    pen.globalCompositeOperation='destination-out';
    shape([[91,101],[103,98],[121,104],[136,106],[149,113],[151,126],[143,135],[126,134],[117,124],[100,117],[91,112]]);
    pen.fill();
    pen.globalCompositeOperation='source-over';
    pen.save();
    shape([[91,101],[103,98],[121,104],[131,117],[127,131],[117,124],[100,117],[91,112]]);
    pen.clip();
    // A sample of the underlying actor's chest/waist paint fills the small
    // covered area, not the surrounding transparent contour.
    pen.drawImage(source,ox+83,oy+77,36,23,ox+90,oy+97,44,39);
    pen.restore();
    this._soldierMeleeClean.set(original,c);
    return c;
  }

  allyHeavyWeaponPicture(original,atlas) {
    this._allyHeavyWeaponClean ||= new WeakMap();
    if (this._allyHeavyWeaponClean.has(original)) return this._allyHeavyWeaponClean.get(original);
    const c=document.createElement('canvas');
    c.width=original.width; c.height=original.height;
    const pen=c.getContext('2d');
    pen.drawImage(original,0,0);
    // Exact same ally-sword artwork from the single portrait and gait-torso atlas.
    // Preserve the painted face/helmet/flag/upper sleeve; only clear blade, grip
    // and the folded forearm. Sample the original upper armour to fill the cut.
    const [ox,oy]=atlas?[231,-4]:[0,0];
    const mask=(points)=>{
      pen.beginPath();
      points.forEach(([x,y],i)=>i?pen.lineTo(x+ox,y+oy):pen.moveTo(x+ox,y+oy));
      pen.closePath();
    };
    pen.globalCompositeOperation='destination-out';
    mask([[157,58],[157,115],[101,137],[96,142],[82,141],[73,150],
      [64,146],[67,133],[54,130],[46,122],[45,111],[53,108],[70,112],
      [82,109],[92,107],[104,94]]);
    pen.fill();
    pen.globalCompositeOperation='source-over';
    pen.save();
    mask([[45,111],[53,108],[70,112],[81,110],[85,116],[84,124],
      [80,132],[83,139],[77,144],[73,150],[64,146],[63,138],[57,131],[48,126]]);
    pen.clip();
    pen.drawImage(original,ox+61,oy+90,17,18,ox+43,oy+107,45,45);
    // Continue the old cloth belt across the fill, underneath the replacement grip.
    pen.drawImage(original,ox+35,oy+122,19,10,ox+43,oy+126,39,10);
    pen.restore();
    this._allyHeavyWeaponClean.set(original,c);
    return c;
  }

  drawSoldierWeaponAndHands(ctx,u,tool,body,dir,actor='hero') {
    const base=rigOf(actor);
    const ally=actor==='sword';
    const f=(x,y)=>{
      const px=x-base.pelvisRestX,py=(y-base.pelvisRestY)*(body.scaleY || 1);
      const c=Math.cos(body.lean),s=Math.sin(body.lean);
      return [base.pelvisRestX+px*c-py*s,base.pelvisRestY+px*s+py*c];
    };
    ctx.save();
    ctx.translate(u.x+dir*(body.pelvisX-base.pelvisRestX),u.y+base.params.anchorY+body.pelvisY-base.pelvisRestY);
    ctx.scale(dir,1);
    const [hx,hy]=f(tool.x,tool.y);
    const turn=tool.angle+body.lean*.82;
    const rX=hx-12*Math.cos(turn),rY=hy-12*Math.sin(turn);
    // Keep elbows close to the painted sleeves even in the heavy overhead raise.
    const near=f(Math.min(5,-4+tool.x*.16)-(ally?6:0),(ally?-51:-58)+Math.max(-5,Math.min(4,(tool.y+48)*.18)));
    const far=f(Math.min(13,8+tool.x*.09)-(ally?6:0),(ally?-55:-62)+Math.max(-5,Math.min(4,(tool.y+48)*.28)));
    if (tool.twoHand) drawSoldierForearm(ctx,far[0],far[1],rX,rY,true);
    else {
      const brace=f(ally?4:8,ally?-42:-49);
      drawSoldierForearm(ctx,far[0],far[1],brace[0],brace[1],true);
      drawSoldierFist(ctx,brace[0],brace[1],.36,true);
    }
    drawSoldierForearm(ctx,near[0],near[1],hx,hy);
    ctx.save();ctx.translate(hx,hy);ctx.rotate(turn);drawSoldierProp(ctx,tool.weapon);ctx.restore();
    if(tool.twoHand)drawSoldierFist(ctx,rX,rY,turn,true);
    drawSoldierFist(ctx,hx,hy,turn);
    ctx.restore();
  }

  drawAlternativeSoldier(ctx,u,world,tool) {
    const dir = u.facingX >= 0 ? 1 : -1;
    const {x,y}=u;
    this.drawGroundShadow(ctx,x,y,24,.44);
    ctx.save();ctx.translate(x,y+2);ctx.scale(1,GROUND_SQUASH);
    ctx.strokeStyle=world.stats?.harmony?.mode==='unified'?'#67e8f9':'#fde047';
    ctx.lineWidth=3.2;ctx.beginPath();ctx.arc(0,0,28,0,Math.PI*2);ctx.stroke();ctx.restore();
    const atlas=spriteBank.gaitFor('hero'),sp=spriteBank.get('hero');
    const gait=this.reducedMotion?.matches ? null : u.gait;
    const body=gaitPose('hero',gait || (this._soldierStill ||= createGait('hero')));
    body.lean+=tool.lean;
    body.pelvisX+=tool.dx;
    body.pelvisY+=tool.dy;
    if(tool.phase!=='idle'){
      // Keep the gait's existing planted soles while the pelvis loads under the prop.
      body.near.pitch+=.0001;body.far.pitch+=.0001;
    }
    ctx.save();
    if(u.hurtFlash>0&&!(u.reactionGrace>.26))ctx.globalAlpha*=.80;
    if(atlas){
      const source=this.soldierMeleePicture(atlas.img,true);
      const ops=gaitDrawOps('hero',body,this._meleeOps||(this._meleeOps=[]));
      this.drawLayeredGait(ctx,u,'hero',dir,source,false,ops);
    }else if(sp){
      const h=sp.drawH,w=h*sp.aspect;
      ctx.translate(x,y);ctx.scale(dir,1);
      ctx.drawImage(this.soldierMeleePicture(sp.img,false),-w*.5,-h+sp.footPad,w,h);
    }
    ctx.restore();
    this.drawEquippedGearOverlay(ctx,u,atlas?body:null,!!atlas);
    if(atlas || sp) this.drawSoldierWeaponAndHands(ctx,u,tool,body,dir);
  }

  drawAllyHeavyWeapon(ctx,u,world,tool) {
    // The simulation owns contact/heading; the gait still derives support
    // from actual foot travel so posing the torso never moves the ground anchor.
    const dir=u.facingX>=0?1:-1;
    const atlas=spriteBank.gaitFor('sword'),sp=spriteBank.get('ally_sword');
    this.drawGroundShadow(ctx,u.x,u.y,21,.44);
    if(!atlas&&!sp){
      ctx.save();ctx.translate(u.x,u.y);
      ctx.fillStyle=u.color||'#334155';ctx.beginPath();
      ctx.ellipse(0,-28,13,22,0,0,Math.PI*2);ctx.fill();ctx.restore();
    }else{
      const gait=this.reducedMotion?.matches?null:u.gait;
      const body=gaitPose('sword',gait||(this._allyHeavyStill ||= createGait('sword')));
      body.lean+=tool.lean;body.pelvisX+=tool.dx;body.pelvisY+=tool.dy;
      ctx.save();
      if(u.hurtFlash>0&&!(u.reactionGrace>.26))ctx.globalAlpha*=.78;
      if(atlas){
        const source=this.allyHeavyWeaponPicture(atlas.img,true);
        let ops;
        if(tool.phase==='idle') ops=u.gaitOps;
        ops=ops||gaitDrawOps('sword',body,this._allyHeavyOps||(this._allyHeavyOps=[]));
        ctx.save();this.drawLayeredGait(ctx,u,'sword',dir,source,false,ops);ctx.restore();
        // Replay stores support-foot interpolation. Keep the hand transform
        // anchored to that same interpolated torso, rather than the old sample.
        const torso=ops.find(op=>op.part==='torso');
        if(torso){body.pelvisX=torso.x;body.pelvisY=torso.y;body.lean=torso.rot;}
      }else{
        const h=sp.drawH,w=h*sp.aspect;
        ctx.save();ctx.translate(u.x,u.y);ctx.scale(dir,1);
        ctx.drawImage(this.fieldPeerSprite(u,'ally_sword',sp,this.allyHeavyWeaponPicture(sp.img,false)),-w*.5,-h+sp.footPad,w,h);
        ctx.restore();
        const rig=rigOf('sword');
        body.pelvisX=rig.pelvisRestX;body.pelvisY=rig.pelvisRestY;body.lean=0;
      }
      this.drawSoldierWeaponAndHands(ctx,u,tool,body,dir,'sword');
      ctx.restore();
    }
    this.drawHumanStatus(ctx,u,world,u.y-90);
  }

  drawHumanReaction(ctx,u,isPlayer,world,view,heroClass) {
    this.drawReactionShadow(ctx,u,view,isPlayer?24:u.isOfficer?26:21,false,true);
    if (isPlayer && heroClass !== 'shinobi') {
      ctx.save();ctx.translate(u.x,u.y+2);ctx.scale(1,GROUND_SQUASH);
      ctx.strokeStyle=world.stats?.harmony?.mode==='unified'?'#67e8f9':'#fde047';
      ctx.lineWidth=3.2;ctx.beginPath();ctx.arc(0,0,28,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
    const actor=gaitActorFor(u,isPlayer);
    const atlas=actor?spriteBank.gaitFor(actor):null;
    const rangedHero=isPlayer&&(heroClass==='archer'||heroClass==='caster');
    const restingUnit={...u,meleeWeaponTime:0};
    const allyAlternative=!isPlayer&&actor==='sword'?allyHeavyWeaponPose(restingUnit):null;
    const alternative=isPlayer&&heroClass==='soldier'?soldierWeaponPose(restingUnit):null;
    let height=95;
    if (atlas) {
      const source=isPlayer&&actor==='shinobi'?this.playerShinobiPicture(atlas.img,'gait')
        :allyAlternative?this.allyHeavyWeaponPicture(atlas.img,true)
        :alternative?this.soldierMeleePicture(atlas.img,true):rangedHero?this.heroWithoutSword(atlas.img,true):atlas.img;
      const pose=this.drawArticulatedReaction(ctx,u,view,actor,source);
      height=Math.max(30,-pose.pelvisY+Math.max(0,Math.cos(pose.lean))*rigOf(actor).parts.torso.pivotY*pose.scaleY);
      if (allyAlternative) this.drawSoldierWeaponAndHands(ctx,u,allyAlternative,pose,view.dir,'sword');
      if (isPlayer && actor==='shinobi') this.drawShinobiGear(ctx,u,view.dir,pose,true);
      if (isPlayer && actor==='hero') {
        const resting = {...u, slashAnim:0, pendingRelease:false, releasePose:false};
        this.drawEquippedGearOverlay(ctx,resting,pose,true);
        this.drawHeroKitOverlay(ctx,resting,heroClass,pose);
        if(alternative) this.drawSoldierWeaponAndHands(ctx,u,alternative,pose,view.dir);
      }
    } else {
      const key=isPlayer&&heroClass==='shinobi'?'ally_shinobi'
        :u.weapon==='talisman'&&fieldHeadSlot(u)>=0?'officer_mio':spriteBank.keyForHuman(u,isPlayer);
      const art=spriteBank.get(key);
      let sprite = art&&allyAlternative ? {...art,img:this.allyHeavyWeaponPicture(art.img,false)}
        : art&&alternative ? {...art,img:this.soldierMeleePicture(art.img,false)} : art&&rangedHero ? {...art,img:this.heroWithoutSword(art.img)} : art;
      if(!isPlayer&&sprite){
        const img=this.fieldPeerSprite(u,key,sprite);
        if(img!==sprite.img)sprite={...sprite,img};
      }
      height=this.drawUnriggedReaction(ctx,sprite,u,view);
    }
    if (!isPlayer) this.drawHumanStatus(ctx,u,world,u.y-height);
  }

  humanGround(ctx,u,isPlayer,world,rank) {
    const {x,y}=u;
    this.drawGroundShadow(ctx, x, y, isPlayer ? 24 : u.isOfficer ? 26 : 21, 0.44);

    if (isPlayer) {
      ctx.save();
      ctx.translate(x, y + 2);
      ctx.scale(1, GROUND_SQUASH);
      const unified = world.stats.harmony.mode === 'unified';
      ctx.strokeStyle = unified ? '#67e8f9' : '#fde047';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      if (rank.appearanceTier >= 3) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ag = ctx.createRadialGradient(x, y - 40, 6, x, y - 40, 56);
        ag.addColorStop(0, rank.appearanceTier >= 4 ? 'rgba(251, 191, 36, 0.3)' : 'rgba(56, 189, 248, 0.24)');
        ag.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(x, y - 40, 56, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  timingCue(ctx,u,isPlayer,playerSlash,heroClass,dir,grip) {
    const {x,y}=u;
    // Readable muted cue at the sword hand during the recovery/stance timing window.
    if (isPlayer && playerSlash && u.slashAnim > 0 && !u.slashTimingConsumed && slashCanEnhanceNext(u)) {
      const grade = slashTimingGrade(u.slashAnim);
      if (grade === 'good' || grade === 'perfect') {
        const hand = grip || heroHandPoint(heroClass, x, y, dir);
        const perfect = grade === 'perfect';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = perfect ? 'rgba(253, 224, 71, 0.92)' : 'rgba(226, 232, 240, 0.68)';
        ctx.lineWidth = perfect ? 2.4 : 1.4;
        ctx.beginPath();
        ctx.arc(hand.x, hand.y - 3, perfect ? 7.5 : 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(hand.x - (perfect ? 11 : 8), hand.y - 3);
        ctx.lineTo(hand.x + (perfect ? 11 : 8), hand.y - 3);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawHumanUnit(ctx, u, isPlayer, world) {
    const figure=this.figures.get(u);
    if (figure) {
      const {p,dir}=figure;
      this.humanGround(ctx,u,isPlayer,world,world.stats.rank);
      this.figures.draw(ctx,figure);
      this.timingCue(ctx,u,isPlayer,u.heroClass==='soldier',u.heroClass,dir,
        {x:u.x+dir*p.grip.x,y:u.y+p.grip.y});
      if(!isPlayer)this.drawHumanStatus(ctx,u,world,u.y+p.neck.y-30);
      return;
    }
    const reaction=combatReactionView(u,!!this.reducedMotion?.matches);
    const classForReaction=isPlayer?(world.stats?.heroClass || u.heroClass || 'soldier'):null;
    if (reaction) {
      this.drawHumanReaction(ctx,u,isPlayer,world,reaction,classForReaction);
      return;
    }
    const alternative = isPlayer && classForReaction==='soldier'
      ? soldierWeaponPose(u,!!this.reducedMotion?.matches) : null;
    if (alternative) {
      this.drawAlternativeSoldier(ctx,u,world,alternative);
      return;
    }
    const allyHeavy=!isPlayer?allyHeavyWeaponPose(u,!!this.reducedMotion?.matches):null;
    if (allyHeavy) {
      this.drawAllyHeavyWeapon(ctx,u,world,allyHeavy);
      return;
    }
    if (isPlayer && (world.stats?.heroClass || u.heroClass) === 'shinobi') {
      this.drawPlayerShinobi(ctx,u);
      return;
    }
    const x = u.x;
    const y = u.y;
    const dir = u.facingX >= 0 ? 1 : -1;
    const heroClass = isPlayer ? (world.stats?.heroClass || u.heroClass || 'soldier') : null;
    const playerSlash = isPlayer && heroClass === 'soldier';
    const rank = isPlayer ? world.stats.rank : null;
    const isMoving = isPlayer ? u.moving : Math.abs(Math.sin(u.walkPhase)) > 0.08;
    const isBow = !isPlayer && u.weapon === 'bow';
    const isNinja = !isPlayer && isShinobiWeapon(u.weapon);
    const bob = (isBow || isNinja) ? 0 : Math.abs(Math.sin(u.walkPhase)) * (isPlayer && !u.moving ? 0.9 : 4.2);
    const breath = (isBow || isNinja) ? 0 : Math.sin(u.walkPhase * 0.65) * 0.025;
    const swingProgress = isPlayer ? (u.slashAnim > 0 && u.slashAnim <= SLASH_CONTACT ? u.slashAnim / SLASH_CONTACT : 0) : (u.swingAnim > 0 ? u.swingAnim / 0.2 : 0);
    const lunge = swingProgress > 0 ? Math.sin(swingProgress * Math.PI) * 9 * dir : 0;
    const skew = (!isBow && !isNinja && isMoving ? Math.sin(u.walkPhase) * 0.055 : 0) + (swingProgress > 0 ? -0.14 : 0);

    this.humanGround(ctx,u,isPlayer,world,rank);
    const key = !isPlayer&&u.weapon==='talisman'&&fieldHeadSlot(u)>=0?'officer_mio':spriteBank.keyForHuman(u,isPlayer);
    const sp = spriteBank.get(key);
    const flash = u.hurtFlash > 0 && !(u.reactionGrace > .26);

    // Start the single shared image decode before the first visible casualty.
    if (!isPlayer && u.isPeer) spriteBank.peerCorpseStrip();
    const motion = isPlayer ? null : u.attackMotion;
    const reduced = !!this.reducedMotion?.matches;
    const face = reduced && isBow && motion ? null : spriteBank.archerFaceFor(u, isPlayer);
    const rangedHero = isPlayer && !playerSlash;
    const aimed = rangedHero && (u.pendingRelease || u.releasePose);
    const carryPose = isPlayer ? heroRangedPose(u.gait, aimed || u.slashAnim > 0, reduced) : null;
    const gaitActor = reduced || aimed ? null : gaitActorFor(u, isPlayer);
    const gaitAtlas = gaitActor ? spriteBank.gaitFor(gaitActor) : null;
    const allyAttackCell = motion && !reduced ? allyMotionCell(motion) : -1;
    const attackCell = isPlayer ? (playerSlash && !reduced && !flash ? heroSlashCell(u.slashAnim) : -1) : allyAttackCell;
    const carry = isBow && !motion && !(u.swingAnim > 0);
    const strip = face || (carry ? spriteBank.allyMotion.bow : (!flash || isBow) && !reduced
      ? (isPlayer ? (playerSlash ? spriteBank.heroSlash : null) : motion && spriteBank.allyMotion[motion.key]) : null);
    const cell = strip ? (carry ? 3 : face ? (allyAttackCell >= 0 ? allyAttackCell : 3)
      : isPlayer ? (playerSlash ? heroSlashCell(u.slashAnim) : -1) : allyAttackCell) : -1;
    ctx.save();
    if (gaitActor && gaitAtlas && u.gait && attackCell < 0 && (gaitActor === 'toudou' || gaitActor === 'mio' || !(isPlayer ? u.slashAnim > 0 : u.swingAnim > 0))) {
      // Locomotion prototype: layered painted parts with distance-driven foot plants.
      // Attack artwork (slash / bow strip) and the reduced-motion path stay untouched.
      const img = isPlayer && flash ? (spriteBank.gaitWhiteFor(gaitActor)?.white || gaitAtlas.img) : gaitAtlas.img;
      if (!isPlayer && flash) ctx.globalAlpha *= 0.65;
      const source = rangedHero ? this.heroWithoutSword(img, true) : img;
      this.drawLayeredGait(ctx, u, gaitActor, dir, source);
    } else if (cell >= 0 && sp) {
      // The baked poses supply their own articulation. Don't bob, shear or lunge
      // a second time: the simulation already moved the character at contact.
      ctx.translate(x, y);
      if ((face || carry) && flash) ctx.globalAlpha *= 0.65;
      const motionDef = motion ? ALLY_MOTIONS[motion.key] : null;
      const heading = motion?.dir ?? dir;
      ctx.scale(heading, 1);
      if (motionDef?.anchorPx) {
        // Throw strip: anchor is the character's ground point from the baked atlas.
        const w = strip.cellW * motionDef.scale;
        const h = strip.cellH * motionDef.scale;
        this.fieldPeerStrip(ctx,u,strip,motionDef.actor,cell,-motionDef.anchorPx[0],-motionDef.anchorPx[1],w,h);
        if (cell === 0) {
          const [hx, hy] = motionDef.handDraw[0];
          this.drawHeldWeapon(ctx, u.weapon, hx, hy);
        }
      } else {
        const h = sp.drawH * (isPlayer ? 240 / 252 : ALLY_MOTIONS[isBow ? 'bow' : motion.key].bodyRatio) / 0.66;
        const w = h * strip.cellW / strip.cellH;
        const soleY = sp.footPad - sp.drawH * (6 / 252);
        if (isPlayer && playerSlash && u.slashEnhanced && cell >= 0) {
          const special = u.slashStep === 2;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha *= (special ? 0.4 : 0.22) * Math.min(1, u.slashAnim / SLASH_DURATION * 1.7);
          const m = special ? 1.13 : 1.06;
          ctx.scale(m, m);
          ctx.drawImage(strip.img, cell * strip.cellW, 0, strip.cellW, strip.cellH,
            -w / 2, soleY - 0.90 * h, w, h);
          ctx.restore();
        }
        this.fieldPeerStrip(ctx,u,strip,isBow?'bow':motion?.key,cell,-w/2,soleY-.90*h,w,h);
      }
    } else {
      ctx.translate(x + (rangedHero || isBow ? 0 : lunge), y - (rangedHero || isBow ? 0 : bob));
      const heading = isBow ? u.attackMotion?.dir ?? dir : dir;
      ctx.scale(heading * (rangedHero || isBow ? 1 : 1 - breath * 0.4), rangedHero || isBow ? 1 : 1 + breath + (swingProgress > 0 ? 0.04 : 0));
      if (!rangedHero && !isBow) ctx.transform(1, 0, skew, 1, 0, 0);
      if (sp) {
        const dh = sp.drawH;
        const dw = dh * sp.aspect;
        const original = flash ? sp.white : sp.img;
        const picture = rangedHero ? this.heroWithoutSword(original)
          : isBow && (u.attackMotion || u.swingAnim > 0) ? this.bowWithoutPaintedShaft(original) : original;
        const presented=this.fieldPeerSprite(u,key,sp,picture,flash?'flash':'ordinary');
        if (flash) ctx.drawImage(presented, -dw * 0.5, -dh + sp.footPad, dw, dh);
        else this.lighting.drawSurface(ctx, u, presented, -dw * 0.5, -dh + sp.footPad, dw, dh, null, heading < 0);
        if (isNinja) {
          const art = SHINOBI_ART[shinobiActorFor(u)];
          this.drawHeldWeapon(ctx, u.weapon, art.restHandDraw[0], art.restHandDraw[1]);
        }
      } else {
        // Initial decode fallback.
        ctx.fillStyle = flash ? '#fff' : isPlayer ? rank.coatColor : u.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, -28, 13, 22, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();

    this.timingCue(ctx,u,isPlayer,playerSlash,heroClass,dir);

    if (isPlayer) {
      this.drawEquippedGearOverlay(ctx, u, gaitActor && gaitAtlas ? carryPose : null, !aimed && gaitActor === 'hero' && !!gaitAtlas);
      this.drawHeroKitOverlay(ctx, u, heroClass, gaitActor && gaitAtlas ? carryPose : null);
    }

    // Status labels above named companions / rescue alerts
    if (!isPlayer) this.drawHumanStatus(ctx,u,world,y-(u.isOfficer?102:90));
  }

  drawHumanStatus(ctx,u,world,topY) {
    const x=u.x;
    if (u.needsRescue) {
      ctx.fillStyle = '#fb7185';
      ctx.font = '900 14px "Hiragino Mincho ProN", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText('救!', x, topY - 12 - Math.sin(world.time * 8) * 3);
      ctx.fillText('救!', x, topY - 12 - Math.sin(world.time * 8) * 3);
    } else if (u.fearTimer > 0) {
      ctx.fillStyle = '#c4b5fd';
      ctx.font = '900 13px "Hiragino Mincho ProN", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 2.8;
      ctx.strokeText('怯', x, topY - 10);
      ctx.fillText('怯', x, topY - 10);
    } else if (u.isStoryNpc || (u.isPeer && u.survived >= 3)) {
      ctx.font = 'bold 11px "Hiragino Mincho ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(10,6,12,0.92)';
      ctx.lineWidth = 3;
      const lbl = u.epithet ? `${u.epithet}${u.name}` : u.name;
      ctx.strokeText(lbl, x, topY - 4);
      ctx.fillStyle = u.isOfficer ? '#fde68a' : u.isStoryNpc ? '#bae6fd' : '#f8fafc';
      ctx.fillText(lbl, x, topY - 4);
    }
    if (u.hp < u.maxHp) {
      const bw = u.isOfficer ? 38 : 28;
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(x - bw / 2, topY + 2, bw, 4);
      ctx.fillStyle = u.isOfficer ? '#fbbf24' : u.isPeer ? '#38bdf8' : '#4ade80';
      ctx.fillRect(x - bw / 2, topY + 2, bw * Math.max(0, u.hp / u.maxHp), 4);
    }
  }

  // Reuse the approved indigo cloth silhouette, never the soldier coat/hat/blade.
  // The protagonist's own painted eye and brow crop sits inside the original face opening.
  // Cached per underlying sprite; allies' original pictures remain byte-for-byte untouched.
  playerShinobiPicture(source, layout) {
    const hero=spriteBank.get('hero')?.img;
    if(!hero)return source;
    this._playerShinobi ||= new WeakMap();
    if(this._playerShinobi.has(source))return this._playerShinobi.get(source);
    const c=document.createElement('canvas');
    c.width=source.naturalWidth||source.width;c.height=source.naturalHeight||source.height;
    const pen=c.getContext('2d');pen.drawImage(source,0,0);
    const data=PLAYER_SHINOBI_ART,tw=data.throw;
    const offsets=layout==='gait'?[[146,68]]
      :layout==='throw'?Array.from({length:4},(_,i)=>[i*tw.cellW+Math.round(tw.anchorPx[0]/tw.scale-data.origin[0]),Math.round(tw.anchorPx[1]/tw.scale-data.origin[1])])
      :[[0,0]];
    for(const [ox,oy] of offsets){
      // Cool existing cloth pixels; retain the painted folds and exclude neighboring atlas parts.
      pen.save();
      pen.globalCompositeOperation='source-atop';pen.fillStyle='rgba(38,76,143,.23)';
      pen.fillRect(ox+39,oy+71,161,84);
      if(layout!=='gait')pen.fillRect(ox+30,oy+166,168,110);
      pen.restore();
      pen.save();pen.translate(ox,oy);pen.beginPath();
      pen.moveTo(136,43);pen.lineTo(154,39);pen.lineTo(171,39);pen.lineTo(168,51);
      pen.lineTo(152,54);pen.lineTo(137,52);pen.closePath();pen.clip();
      pen.drawImage(hero,89,31,31,18,134,36,37,22);
      pen.restore();
      // A small faded blue tie across existing folds makes this the same shinobi even at play scale.
      pen.save();pen.translate(ox,oy);
      pen.strokeStyle='rgba(136,175,198,.68)';pen.lineWidth=2.2;pen.lineCap='round';
      pen.beginPath();pen.moveTo(111,59);pen.quadraticCurveTo(131,74,153,67);pen.stroke();pen.restore();
    }
    this._playerShinobi.set(source,c);
    return c;
  }

  drawPlayerShinobi(ctx,u) {
    const {x,y}=u,dir=u.facingX<0?-1:1;
    const data=PLAYER_SHINOBI_ART;
    const art=spriteBank.get('ally_shinobi'),strip=spriteBank.allyMotion.shinobi_shuriken;
    const attacking=!!(u.pendingRelease || u.releasePose || u.ninjaMeleeAnim>0);
    const gaitAtlas=!attacking&&!this.reducedMotion?.matches&&u.gait?spriteBank.gaitFor('shinobi'):null;
    const hand=data.throw.handDraw;
    this.drawGroundShadow(ctx,x,y,23,.44);
    ctx.save();
    if(u.hurtFlash>0 && !(u.reactionGrace>.26))ctx.globalAlpha*=.72;
    if(gaitAtlas){
      this.drawLayeredGait(ctx,u,'shinobi',dir,this.playerShinobiPicture(gaitAtlas.img,'gait'));
    }else{
      ctx.translate(x,y);ctx.scale(dir,1);
      if(attacking&&strip){
        const melee=u.ninjaMeleeAnim>0;
        const cell=melee?(u.pendingNinjaMelee?0:1):u.pendingRelease?0:u.actionAnim>.075?1:2;
        const tw=data.throw;
        const img=this.playerShinobiPicture(strip.img,'throw');
        ctx.drawImage(img,cell*tw.cellW,0,tw.cellW,tw.cellH,-tw.anchorPx[0],-tw.anchorPx[1],tw.cellW*tw.scale,tw.cellH*tw.scale);
        if(melee){
          const [hx,hy]=hand[cell];ctx.save();ctx.translate(hx,hy);ctx.rotate(cell===0?-2.4:.58);
          this.drawKunai(ctx,14);ctx.restore();
        }else if(u.pendingRelease){
          this.drawShuriken(ctx,hand[0][0],hand[0][1],7.5,-.54);
        }
      }else if(art){
        const h=art.drawH,w=h*art.aspect;
        const pic=this.playerShinobiPicture(art.img,'still');
        ctx.drawImage(pic,-data.origin[0]*data.scale,-h+art.footPad,w,h);
        if(!u.releasePose){
          const [hx,hy]=data.restHandDraw;
          if(u.ninjaMeleeAnim>0){ctx.save();ctx.translate(hx,hy);ctx.rotate(.55);this.drawKunai(ctx,14);ctx.restore();}
          else this.drawShuriken(ctx,hx,hy,7.5,-.54);
        }
      }else{
        ctx.fillStyle='#263951';ctx.beginPath();ctx.ellipse(0,-39,14,31,0,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
    if (!attacking) this.drawShinobiGear(ctx,u,dir,u.gait&&gaitAtlas?gaitPose('shinobi',u.gait):null);
    if(u.ninjaAim&&u.pendingRelease){
      ctx.save();ctx.translate(u.ninjaAim.x,u.ninjaAim.y);ctx.scale(1,GROUND_SQUASH);
      ctx.strokeStyle='rgba(215,234,245,.84)';ctx.lineWidth=1.4;ctx.beginPath();
      for(const angle of [0,Math.PI*.5,Math.PI,Math.PI*1.5]){
        ctx.moveTo(12*Math.cos(angle-.21),12*Math.sin(angle-.21));ctx.arc(0,0,12,angle-.21,angle+.21);
      }
      ctx.stroke();ctx.restore();
    }
  }

  drawShinobiGear(ctx,u,dir,pose,reacting=false) {
    if (!u.equipment) return;
    const fitted=equippedGearVisuals(u.equipment);
    if (!fitted.some(v=>!v.itemId.includes('_iron_'))) return;
    const cues={
      head:[[-2,-93],[3,-92],[10,-92]],torso:[[-8,-75],[-5,-67],[2,-63]],
      hand:[[4,-69],[6,-68]],waist:[[-15,-53],[-9,-52],[2,-54]],
      charm:[[-13,-56],[-12,-50],[-10,-52]],foot:[[-24,0],[-21,-1],[-18,0]],
    };
    ctx.save();ctx.translate(u.x,u.y);ctx.scale(dir,1);
    if(pose){
      const rig=rigOf('shinobi');
      ctx.translate(pose.pelvisX,pose.pelvisY);ctx.rotate(pose.lean);
      if (pose.scaleY) ctx.scale(1,pose.scaleY);
      ctx.translate(-rig.pelvisRestX,-rig.pelvisRestY);
    }
    ctx.lineWidth=1.2;ctx.lineCap='round';ctx.globalAlpha=.62;
    for(const v of fitted){
      if(v.itemId.includes('_iron_')||(v.slot==='foot'&&(u.moving||reacting)))continue;
      const pts=cues[v.slot];if(!pts)continue;
      ctx.strokeStyle=v.color;ctx.beginPath();ctx.moveTo(...pts[0]);pts.slice(1).forEach(pt=>ctx.lineTo(...pt));ctx.stroke();
    }
    ctx.restore();
  }

  drawLayeredGait(ctx, u, gaitActor, dir, img, staticPose = false, reactionOps = null) {
    const rig = rigOf(gaitActor);
    let ops;
    if (reactionOps) {
      ops = reactionOps;
    } else if (staticPose) {
      ops = this._quietEnemyArcher || (this._quietEnemyArcher =
        gaitDrawOps(gaitActor, gaitPose(gaitActor, createGait(gaitActor))));
    } else {
      const pose = gaitPose(gaitActor, u.gait, this._gaitPose || (this._gaitPose = {}));
      ops = u.gaitOps || gaitDrawOps(gaitActor, pose, this._gaitOps || (this._gaitOps = []), u.swingAnim);
    }
    ctx.translate(u.x, u.y + (rig.params.anchorY || 0));
    ctx.scale(dir, 1);
    const footGear = gaitActor === 'hero' && u.equipment?.foot ? equippedGearVisuals({ foot: u.equipment.foot })[0] : null;
    const stripe = (op) => {
      if (!footGear || !op.part.endsWith('Foot')) return;
      const side = op.part === 'nearFoot' ? 1 : -1;
      ctx.beginPath();
      ctx.strokeStyle = footGear.color; ctx.lineWidth = 1.35;
      ctx.moveTo(-1 * side, 2.3); ctx.lineTo(2.6 * side, 1.2); ctx.lineTo(5.2 * side, 2.2); ctx.stroke();
    };
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i], pt = rig.parts[op.part];
      const face = op.part==='torso' ? this.recruitHeads?.frame(img,pt.rect,u,'gait',gaitActor) : null;
      if (op.rot || (op.scaleY && op.scaleY!==1)) {
        ctx.save();
        ctx.translate(op.x, op.y);
        ctx.rotate(op.rot);
        if (op.scaleY) ctx.scale(1,op.scaleY);
        if(face)ctx.drawImage(face,-pt.pivotX,-pt.pivotY,pt.w,pt.h);
        else ctx.drawImage(img,...pt.rect,-pt.pivotX,-pt.pivotY,pt.w,pt.h);
        stripe(op);
        ctx.restore();
      } else {
        if(face)ctx.drawImage(face,op.x-pt.pivotX,op.y-pt.pivotY,pt.w,pt.h);
        else ctx.drawImage(img,...pt.rect,op.x-pt.pivotX,op.y-pt.pivotY,pt.w,pt.h);
        if (footGear && op.part.endsWith('Foot')) { ctx.save(); ctx.translate(op.x, op.y); stripe(op); ctx.restore(); }
      }
    }
    if (gaitActor === 'shinobi' || gaitActor === 'kunoichi') {
      const torso = ops.find(op => op.part === 'torso');
      const hand = SHINOBI_ART[gaitActor].restHandDraw;
      const hx = hand[0] - rig.pelvisRestX, hy = hand[1] - rig.pelvisRestY;
      const c = Math.cos(torso.rot), s = Math.sin(torso.rot);
      if (reactionOps) {
        ctx.save();ctx.translate(torso.x,torso.y);ctx.rotate(torso.rot);
        if (torso.scaleY) ctx.scale(1,torso.scaleY);
        this.drawHeldWeapon(ctx,u.weapon,hx,hy);ctx.restore();
      } else this.drawHeldWeapon(ctx, u.weapon, torso.x + hx*c-hy*s, torso.y + hx*s+hy*c);
    }
  }

  drawParadeSpirit(ctx, spirit) {
    const sprite = spriteBank.get('yokai_onibi');
    const h = (sprite?.drawH || 56) * spirit.scale;
    this.drawGroundShadow(ctx, spirit.x, spirit.y, h * .22, .14 * spirit.alpha);
    const y = spirit.y - spirit.height;
    ctx.save();
    ctx.globalAlpha = spirit.alpha;
    if (sprite) {
      const w = h * sprite.aspect;
      ctx.drawImage(sprite.img, spirit.x - w / 2, y - h, w, h);
    } else {
      ctx.fillStyle = '#84b6cd';
      ctx.beginPath();
      ctx.moveTo(spirit.x, y - h * .82);
      ctx.quadraticCurveTo(spirit.x + h * .36, y - h * .45, spirit.x, y - h * .20);
      ctx.quadraticCurveTo(spirit.x - h * .36, y - h * .32, spirit.x, y - h * .82);
      ctx.fill();
    }
    ctx.restore();
  }

  drawParadeEnemyCue(ctx, e, attack, variant) {
    // Warm umbrella crescent, cool pond ring: readable without relying on hue.
    ctx.save();
    ctx.translate(attack.x, attack.y);
    ctx.scale(1, .6);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = variant.cue;
    ctx.globalAlpha = .65 + .35 * (1 - attack.left / attack.duration);
    ctx.beginPath();
    if (e.typeId === 'karakasa') {
      ctx.arc(0, 0, attack.radius, Math.PI * .15, Math.PI * .85);
      ctx.moveTo(-attack.radius, 0);
      ctx.arc(0, 0, attack.radius, Math.PI, Math.PI * 2);
    } else {
      ctx.arc(0, 0, attack.radius, 0, Math.PI * 2);
      ctx.moveTo(attack.radius * .63, 0);
      ctx.arc(0, 0, attack.radius * .63, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawEnemy(ctx, e, time, inNightParade = false) {
    const x = e.x;
    const y = e.y;
    const dir = e.weapon === 'bow' && e.swingAnim > 0 && e.bowShotDir ? e.bowShotDir : (e.facingX >= 0 ? 1 : -1);
    const variant = Object.hasOwn(PARADE_ATTACKS, e.typeId) ? PARADE_ATTACKS[e.typeId] : null;
    const tell = variant ? e.paradeAttack : null;
    const reduced = !!this.reducedMotion?.matches;
    const ghost = e.damageAffinity === 'spirit';
    const flesh = e.damageAffinity === 'physical';
    const bob = e.brokenTimer > 0 || e.weapon === 'bow' || (variant && reduced) ? 0 :
      Math.abs(Math.sin(e.walkPhase)) * (e.typeId === 'karakasa' ? 9 : e.typeId === 'kappa' ? 2.2 : e.isBoss ? 5.5 : 3.8);
    if (tell) this.drawParadeEnemyCue(ctx, e, tell, variant);
    const breath = e.weapon === 'bow' ? 0 : Math.sin(e.walkPhase * 0.6) * 0.025;
    const swingProgress = e.swingAnim > 0 ? e.swingAnim / 0.24 : 0;
    const lunge = e.weapon !== 'bow' && swingProgress > 0 ? Math.sin(swingProgress * Math.PI) * 10 * dir : 0;
    const skew = e.weapon === 'bow' ? 0 : (e.brokenTimer > 0 ? 0.08 : Math.sin(e.walkPhase) * 0.05) + (swingProgress > 0 ? -0.14 : 0);
    const flash = e.hurtFlash > 0 && !(e.reactionGrace > .26);

    const reaction=combatReactionView(e,!!this.reducedMotion?.matches);
    if (reaction) this.drawReactionShadow(ctx,e,reaction,e.isBoss?44:e.radius*1.45,e.isBoss,!!enemyGaitActor(e));
    else this.drawGroundShadow(ctx, x, y, e.isBoss ? 44 : e.radius * 1.45, ghost ? .16 : e.isBoss ? 0.54 : 0.42);

    if(e.smokeAffectedTimer>0){
      ctx.save();ctx.translate(x,y-3);ctx.scale(1,GROUND_SQUASH);
      ctx.strokeStyle='rgba(202,235,242,.83)';ctx.lineWidth=1.8;ctx.beginPath();
      ctx.arc(0,0,19,.16,1.94);ctx.moveTo(-19,1);ctx.arc(0,0,19,Math.PI,Math.PI+1.55);ctx.stroke();
      ctx.restore();
    }

    if (e.slowTimer > 0) {
      ctx.save();
      ctx.translate(x, y + 2);
      ctx.scale(1, GROUND_SQUASH);
      ctx.strokeStyle = 'rgba(148,163,184,0.85)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Boss miasma halo
    if (e.isBoss && e.isYokai) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(x, y - 70, 12, x, y - 70, 108);
      hg.addColorStop(0, 'rgba(225, 29, 72, 0.34)');
      hg.addColorStop(0.55, 'rgba(139, 44, 208, 0.16)');
      hg.addColorStop(1, 'rgba(139, 44, 208, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(x, y - 70, 108, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 霊障 (spirit ward) oblique glowing ring
    if (e.isYokai && e.ward > 0) {
      ctx.save();
      ctx.translate(x, y + 2);
      ctx.scale(1, GROUND_SQUASH);
      // In the dense procession, keep wards visible without turning the road into neon rings.
      const quietWard = inNightParade && !e.isBoss;
      ctx.strokeStyle = quietWard ? 'rgba(240,171,252,.45)' : '#f0abfc';
      ctx.lineWidth = quietWard ? 1.65 : e.isBoss ? 4.8 : 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.35 + 10 + Math.sin(time * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
      if (!quietWard) {
        ctx.strokeStyle = 'rgba(255,255,255,0.82)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * 1.35 + 16, time * 2.2, time * 2.2 + Math.PI * 1.15);
        ctx.stroke();
      }
      ctx.restore();
    }

    const key = spriteBank.keyForEnemy(e);
    const sp = key ? spriteBank.get(key) : null;

    const type = enemyGaitActor(e);
    const staticArcher = type === 'enemyArcher' && !!this.reducedMotion?.matches;
    // Normal approach/idle uses the undrawn carry art. True shot swing always
    // returns to the original full-draw image (including on a replay frame).
    const gaitActor = (!this.reducedMotion?.matches || staticArcher) && !swingProgress && !(e.brokenTimer > 0)
      ? type : null;
    const gaitAtlas = gaitActor && (e.gait || staticArcher) ? spriteBank.gaitFor(gaitActor) : null;
    let reactionHeight=0;
    ctx.save();
    if (reaction) {
      const body=type?spriteBank.gaitFor(type):null;
      if (body) {
        const pose=this.drawArticulatedReaction(ctx,e,reaction,type,body.img);
        reactionHeight=Math.max(26,-pose.pelvisY+Math.max(0,Math.cos(pose.lean))*rigOf(type).parts.torso.pivotY*pose.scaleY);
      } else reactionHeight=this.drawUnriggedReaction(ctx,sp,e,reaction);
    } else if (gaitAtlas) {
      const img = flash ? spriteBank.gaitWhiteFor(gaitActor)?.white || gaitAtlas.img : gaitAtlas.img;
      this.drawLayeredGait(ctx, e, gaitActor, dir, img, staticArcher);
    } else {
      const windup = tell ? Math.max(0, Math.min(1, 1 - tell.left / tell.duration)) : 0;
      ctx.translate(x + lunge, y - (ghost ? 13 + (!reduced ? Math.sin(time * 3 + e.walkPhase) * 4 : 0) : bob));
      if (ghost) ctx.globalAlpha *= .64;
      if (flesh) ctx.scale(1.22, 1.10);
      if (windup && !reduced) {
        if (e.typeId === 'karakasa') {
          ctx.rotate(-dir * .17 * windup);
          ctx.scale(1 + .15 * windup, 1 - .08 * windup);
        } else ctx.scale(1 + .14 * windup, 1 - .22 * windup);
      }
      ctx.scale(dir * (1 - breath * 0.35), 1 + breath);
      ctx.transform(1, 0, skew, 1, 0, 0);

      if (sp) {
        const dh = sp.drawH;
        const dw = dh * sp.aspect;
        const original = flash ? sp.white : sp.img;
        const picture = e.weapon === 'bow' && swingProgress > 0 ? this.bowWithoutPaintedShaft(original) : original;
        if (flash) ctx.drawImage(picture, -dw * 0.5, -dh + sp.footPad, dw, dh);
        else {
          this.lighting.drawSurface(ctx, e, picture, -dw * 0.5, -dh + sp.footPad, dw, dh, null, dir < 0);
          if (e.isYokai && this.lighting.night && this.lighting.active) {
            drawEyes(ctx, e, key, dw, dh, sp.footPad, time, this.lighting.sample(e).a);
          }
        }
      } else if (e.typeId === 'kitsune') {
        // Painterly inked multi-tail Kitsune fallback
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        for (let t = -2; t <= 2; t++) {
          const tw = Math.sin(time * 7 + t * 1.2) * 7;
          ctx.fillStyle = flash ? '#fff' : '#f4eee2';
          ctx.beginPath();
          ctx.moveTo(-6, -24);
          ctx.quadraticCurveTo(-30, -34 + t * 12 + tw, -42, -52 + t * 14 + tw);
          ctx.quadraticCurveTo(-22, -48 + t * 8, -4, -30);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = flash ? '#fff' : '#f4eee2';
        ctx.beginPath();
        ctx.ellipse(0, -30, 18, 19, 0.1, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(2, -48); ctx.lineTo(5, -66); ctx.lineTo(14, -46);
        ctx.moveTo(-6, -46); ctx.lineTo(-8, -64); ctx.lineTo(1, -46);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(6, -42, 7, 3);
      } else if (e.typeId === 'tsuchigumo') {
        // Painterly Tsuchigumo spider yokai fallback
        const lw = Math.sin(time * 11 + x) * 6;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.2;
        for (let i = -1; i <= 1; i++) {
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(i * 9, -20);
            ctx.lineTo(side * 34, -34 + i * 7 + lw * side * (i === 0 ? -1 : 1));
            ctx.lineTo(side * 46, 2 + i * 5);
            ctx.stroke();
          }
        }
        ctx.fillStyle = flash ? '#fff' : '#1e1433';
        ctx.beginPath();
        ctx.ellipse(-4, -26, 28, 22, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#be123c';
        ctx.beginPath();
        ctx.arc(-8, -30, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(12, -32, 4, 4);
      } else {
        ctx.fillStyle = flash ? '#fff' : e.color;
        ctx.beginPath();
        ctx.ellipse(0, -28, 16, 24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    const topY = y - (reactionHeight || (sp ? sp.drawH : e.isBoss ? 140 : 78) + (ghost ? 16 : flesh ? 10 : 0));

    if (ghost || flesh) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '900 14px "Hiragino Mincho ProN", serif';
      ctx.strokeStyle = '#19151e';
      ctx.lineWidth = 3;
      const label = ghost ? '法のみ' : '武のみ';
      ctx.strokeText(label, x, topY - 9);
      ctx.fillStyle = ghost ? '#aef0ff' : '#ffc994';
      ctx.fillText(label, x, topY - 9);
      ctx.restore();
    }

    if (e.brokenTimer > 0 && !ghost) {
      ctx.font = '900 15px "Hiragino Mincho ProN", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText('破', x, topY - 12);
      ctx.fillStyle = '#67e8f9';
      ctx.fillText('破', x, topY - 12);
    }

    if (e.lastStand) {
      const label = e.lastStand.open > 0 ? `隙 ${Math.ceil(e.lastStand.open)}` : '護り';
      ctx.save();
      ctx.font = '900 13px "Hiragino Mincho ProN", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#14111c';
      ctx.lineWidth = 3;
      ctx.strokeText(label, x, topY - 27);
      ctx.fillStyle = e.lastStand.open > 0 ? '#ffdc98' : '#e6c1ff';
      ctx.fillText(label, x, topY - 27);
      ctx.restore();
    }

    if (e.isBoss || e.hp < e.maxHp || e.ward < e.maxWard) {
      const bw = e.isBoss ? 86 : 34;
      const barY = topY - 2;
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(x - bw / 2, barY, bw, e.isBoss ? 7 : 4.5);
      ctx.fillStyle = e.isYokai ? '#c026d3' : '#ef4444';
      ctx.fillRect(x - bw / 2, barY, bw * Math.max(0, e.hp / e.maxHp), e.isBoss ? 7 : 4.5);
      if (e.maxWard > 0 && e.ward > 0) {
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(x - bw / 2, barY - 4.5, bw * Math.max(0, e.ward / e.maxWard), 3);
      }
    }
  }

  drawSoldierContact(ctx, s, remaining) {
    const alpha=Math.max(0,remaining);
    ctx.save();ctx.translate(s.x,s.y-18);ctx.scale(1,.70);ctx.rotate(s.angle);
    ctx.lineCap='round';
    if(s.meleeWeapon==='spear'){
      for(let i=-1;i<=1;i++){
        const y=i*4;
        ctx.strokeStyle=`rgba(221,228,217,${alpha*(i===0?.92:.44)})`;
        ctx.lineWidth=i===0?2.4:1.1;
        ctx.beginPath();ctx.moveTo(s.range*.31,y);ctx.lineTo(s.range*(i===0?1:.89),y*.52);ctx.stroke();
      }
    }else if(s.meleeWeapon==='hammer'){
      const reach=s.range*(.95-.10*alpha);
      ctx.fillStyle=`rgba(35,29,30,${.44*alpha})`;
      ctx.beginPath();ctx.ellipse(reach,2,15+7*(1-alpha),7,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=`rgba(225,194,147,${alpha})`;
      ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(reach,-16*alpha);ctx.lineTo(reach-3,3);ctx.lineTo(reach-15,9);ctx.stroke();
      for(let i=-2;i<=2;i++){
        ctx.strokeStyle=`rgba(218,192,148,${alpha*.58})`;
        ctx.beginPath();ctx.moveTo(reach+i*5,5);ctx.lineTo(reach+i*(9+6*(1-alpha)),3+Math.abs(i)*4);ctx.stroke();
      }
    }else{
      ctx.strokeStyle=`rgba(44,33,29,${.68*alpha})`;ctx.lineWidth=7;
      ctx.beginPath();ctx.arc(0,0,s.range*.87,-s.arc*.43,s.arc*.38);ctx.stroke();
      ctx.strokeStyle=`rgba(232,222,183,${.99*alpha})`;ctx.lineWidth=2.3;
      ctx.beginPath();ctx.arc(0,0,s.range,-s.arc*.36,s.arc*.39);ctx.stroke();
    }
    ctx.restore();
  }

  drawSlashes(ctx, world) {
    for (const s of world.slashes) {
      const t = s.life / s.maxLife;
      if (s.meleeWeapon && s.meleeWeapon!=='sword') { this.drawSoldierContact(ctx,s,t); continue; }
      if(s.ninja){
        ctx.save();ctx.translate(s.x,s.y-31);ctx.rotate(s.angle);
        const a=Math.max(0,t);
        ctx.strokeStyle=`rgba(41,50,70,${.86*a})`;ctx.lineWidth=8*a;ctx.lineCap='round';ctx.beginPath();
        ctx.arc(0,0,s.range*.76,-.60,.52);ctx.stroke();
        ctx.strokeStyle=`rgba(213,230,240,${.94*a})`;ctx.lineWidth=2.4*a;ctx.beginPath();
        ctx.arc(0,0,s.range*.77,-.52,.37);ctx.stroke();ctx.restore();continue;
      }
      const special = !!s.special;
      const enhanced = s.enhanced || null;
      ctx.save();
      ctx.translate(s.x, s.y - 26);
      ctx.scale(1, GROUND_SQUASH + 0.14);
      ctx.rotate(s.angle);
      // Timed finishing accents reuse the same crescent geometry in gold/cyan behind the ink arc.
      if (enhanced) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = enhanced === 'perfect'
          ? `rgba(253, 224, 71, ${t * (special ? 0.8 : 0.55)})`
          : `rgba(125, 211, 252, ${t * (special ? 0.65 : 0.45)})`;
        ctx.lineCap = 'round';
        ctx.lineWidth = (special ? 36 : 24) * t;
        ctx.beginPath();
        ctx.arc(0, 0, s.range * (special ? 0.9 : 0.88), -s.arc * (special ? 0.56 : 0.52), s.arc * (special ? 0.56 : 0.52));
        ctx.stroke();
        if (special) {
          ctx.strokeStyle = `rgba(255, 252, 242, ${t * 0.8})`;
          ctx.lineWidth = 8 * t;
          ctx.beginPath();
          ctx.arc(0, 0, s.range * 0.82, -s.arc * 0.43, s.arc * 0.43);
          ctx.stroke();
        }
        ctx.restore();
      }
      // Outer sumi-e ink brush crescent (color-coded for hero, Toudou crimson, veteran ally)
      let outerCol = `rgba(18, 12, 16, ${t * 0.85})`;
      let midCol = `rgba(180, 48, 36, ${t * 0.45})`;
      if (s.unified) {
        outerCol = `rgba(56, 189, 248, ${t * 0.92})`;
        midCol = `rgba(253, 224, 71, ${t * 0.72})`;
      } else if (s.theme === 'crimson') {
        outerCol = `rgba(153, 27, 27, ${t * 0.9})`;
        midCol = `rgba(251, 191, 36, ${t * 0.72})`;
      } else if (s.theme === 'ally') {
        outerCol = `rgba(30, 58, 138, ${t * 0.75})`;
        midCol = `rgba(147, 197, 253, ${t * 0.6})`;
      }
      ctx.strokeStyle = outerCol;
      ctx.lineWidth = (special ? 34 : s.step === 2 ? 30 : enhanced ? 24 : 20) * t;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.88, -s.arc * 0.52, s.arc * 0.52);
      ctx.stroke();

      // Secondary dry-brush trail
      ctx.strokeStyle = midCol;
      ctx.lineWidth = (special ? 16 : s.step === 2 ? 14 : enhanced ? 11 : 9) * t;
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.76, -s.arc * 0.46, s.arc * 0.46);
      ctx.stroke();

      // White steel glint core
      ctx.strokeStyle = `rgba(255, 252, 242, ${t})`;
      ctx.lineWidth = (special ? 13 : s.step === 2 ? 11 : enhanced ? 9 : 7) * t;
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.9, -s.arc * 0.46, s.arc * 0.46);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawThrusts(ctx, world) {
    for (const th of world.thrusts || []) {
      const t = th.life / th.maxLife;
      ctx.save();
      ctx.translate(th.x, th.y - 26);
      ctx.rotate(th.angle);
      ctx.globalAlpha = t;
      // Outer ink lance stroke
      ctx.fillStyle = th.color || '#93c5fd';
      ctx.beginPath();
      ctx.moveTo(0, -th.width * 0.28 * t);
      ctx.lineTo(th.length * (1.12 - t * 0.12), 0);
      ctx.lineTo(0, th.width * 0.28 * t);
      ctx.closePath();
      ctx.fill();
      // White piercing core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(8, -th.width * 0.12 * t);
      ctx.lineTo(th.length * (1.06 - t * 0.1), 0);
      ctx.lineTo(8, th.width * 0.12 * t);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawShockwaves(ctx, world) {
    for (const sw of world.shockwaves) {
      const t = 1 - sw.life / sw.maxLife;
      ctx.save();
      ctx.translate(sw.x, sw.y);
      ctx.scale(1, GROUND_SQUASH);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius * (0.25 + t * 0.85), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawBarriers(ctx, world) {
    for (const b of world.barriers) {
      const t = b.life / b.maxLife;
      const rad = b.radius * (1.1 - t * 0.16);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(1, GROUND_SQUASH);
      ctx.globalAlpha = t;
      ctx.rotate((1 - t) * 1.45);

      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, rad);
      g.addColorStop(0, b.unified ? 'rgba(56, 189, 248, 0.38)' : 'rgba(125, 211, 252, 0.32)');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = b.unified ? '#fde047' : '#38bdf8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) {
        const idx = (i * 2) % 5;
        const a = -Math.PI / 2 + (idx * Math.PI * 2) / 5;
        const px = Math.cos(a) * rad * 0.78;
        const py = Math.sin(a) * rad * 0.78;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  drawTelegraphs(ctx, world) {
    for (const tg of world.telegraphs) {
      const progress = 1 - tg.timer / tg.maxTimer;
      ctx.save();
      ctx.translate(tg.x, tg.y);
      ctx.scale(1, GROUND_SQUASH);
      ctx.fillStyle = tg.isYokai ? 'rgba(168, 85, 247, 0.16)' : 'rgba(220, 38, 38, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = tg.isYokai ? '#e879f9' : '#ef4444';
      ctx.lineWidth = 3.8;
      ctx.stroke();
      ctx.fillStyle = tg.isYokai ? 'rgba(192, 132, 252, 0.36)' : 'rgba(239, 68, 68, 0.36)';
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius * progress, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCaltrops(ctx, world) {
    for (const c of world.caltrops || []) {
      const fadeIn = Math.min(1, Math.max(0.2, (c.maxLife - c.life) / 0.16));
      const fadeOut = Math.min(1, c.life / 0.5);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(1, GROUND_SQUASH);
      ctx.globalAlpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
      ctx.fillStyle = 'rgba(148,163,184,0.16)';
      ctx.strokeStyle = 'rgba(30,41,59,0.75)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) {
        const ang = i * 1.2566 + 0.3;
        const px = Math.cos(ang) * c.radius * 0.55;
        const py = Math.sin(ang) * c.radius * 0.55;
        ctx.beginPath();
        ctx.moveTo(px - 3, py + 2);
        ctx.lineTo(px, py - 4);
        ctx.lineTo(px + 3, py + 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ninjaSmokePuff() {
    if(this._ninjaSmokePuff)return this._ninjaSmokePuff;
    const c=document.createElement('canvas');c.width=c.height=64;const pen=c.getContext('2d');
    const g=pen.createRadialGradient(29,24,4,32,32,30);
    g.addColorStop(0,'rgba(239,247,246,.96)');g.addColorStop(.53,'rgba(174,202,209,.85)');g.addColorStop(1,'rgba(101,139,151,0)');
    pen.fillStyle=g;pen.fillRect(0,0,64,64);this._ninjaSmokePuff=c;return c;
  }

  drawSmokeClouds(ctx, world) {
    for (const c of world.smokeClouds || []) {
      const age = (c.maxLife || 1) - c.life;
      const t = Math.max(0, Math.min(1, c.life / Math.max(0.001, c.maxLife || 1)));
      if(c.playerControl){
        ctx.save();ctx.translate(c.x,c.y);
        // A ground ellipse matches the area actually used by the simulation.
        ctx.save();
        ctx.fillStyle=`rgba(39,70,84,${.19*t})`;
        ctx.strokeStyle=`rgba(210,238,242,${.78*Math.min(1,t*2.2)})`;
        ctx.lineWidth=2.3;ctx.setLineDash([7,4]);ctx.beginPath();ctx.arc(0,0,c.radius,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
        const puff=this.ninjaSmokePuff();
        for(let i=0;i<8;i++){
          const angle=i*2.399+age*.44;
          const d=c.radius*(.24+.32*(i%3)/2)*Math.min(1,.55+age*3);
          const size=c.radius*(.68+(i%3)*.13);
          const px=Math.cos(angle)*d-size/2, py=Math.sin(angle)*d*.52-size*.67-age*(11+(i%3)*3);
          ctx.globalAlpha=Math.min(1,t*2.2)*(.66-(i%3)*.075);
          ctx.drawImage(puff,px,py,size,size*.79);
        }
        ctx.restore();continue;
      }
      const grow = Math.min(1, age / 0.22);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.globalAlpha = Math.min(0.86, 0.25 + t * 0.7);
      for (let i = 0; i < 6; i++) {
        const ang = i * 1.047 + age * 0.6;
        const rad = (i === 0 ? 0 : (c.radius || 34) * 0.58) * grow;
        const r = (c.radius || 34) * (0.58 + 0.12 * Math.sin(age * 5 + i));
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad * 0.55 - age * 10;
        const g = ctx.createRadialGradient(px, py - 18, 2, px, py - 18, r);
        g.addColorStop(0, 'rgba(241,245,249,0.92)');
        g.addColorStop(0.65, 'rgba(203,213,225,0.55)');
        g.addColorStop(1, 'rgba(148,163,184,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py - 18, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Bake the weapon-free variant only once per actual image. Original soldier pixels never change.
  heroWithoutSword(original, atlas = false) {
    this._unarmedHero ||= new WeakMap();
    if (this._unarmedHero.has(original)) return this._unarmedHero.get(original);
    const clean = document.createElement('canvas');
    clean.width = original.naturalWidth || original.width;
    clean.height = original.naturalHeight || original.height;
    const pen = clean.getContext('2d');
    pen.drawImage(original, 0, 0);
    const [ox, oy] = atlas ? HERO_GAIT_SOURCE_OFFSET : [0, 0];
    pen.globalCompositeOperation = 'destination-out';
    for (const cut of HERO_WEAPON_CUTS) {
      pen.beginPath();
      cut.forEach(([x, y], i) => i ? pen.lineTo(ox + x, oy + y) : pen.moveTo(ox + x, oy + y));
      pen.closePath();
      pen.fill();
    }
    this._unarmedHero.set(original, clean);
    return clean;
  }

  // Props follow the painted grip. In the windup we use the planted release pose, so the point
  // the projectile leaves is also the arrow tip, paper corner or throwing hand on this frame.
  reactionHeroPoint(point,u,dir,pose) {
    const baseY=rigOf('hero').pelvisRestY;
    return heroPartPoint([point[0],baseY+(point[1]-baseY)*pose.scaleY],u.x,u.y,dir,pose);
  }

  drawHeroKitOverlay(ctx, u, heroClass, pose) {
    if (!heroClass || heroClass === 'soldier') return;
    const geo = heroKitFor(heroClass);
    const dir = u.facingX >= 0 ? 1 : -1;
    const active = !!u.pendingRelease;
    const actionT = u.actionDuration ? 1 - (u.actionAnim || 0) / u.actionDuration : 0;
    const hand = pose?.scaleY && pose.scaleY!==1
      ? this.reactionHeroPoint(geo.hand,u,dir,pose) : heroHandPoint(heroClass,u.x,u.y,dir,pose);
    if (u.releasePose && geo.item !== 'bow') return;
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.scale(dir, 1);
    if (geo.item === 'bow' && (active || u.releasePose) && Number.isFinite(u.bowAimAngle)) {
      ctx.rotate(Math.atan2(Math.sin(u.bowAimAngle)*dir, Math.cos(u.bowAimAngle)*dir));
    } else if (pose?.lean) ctx.rotate(pose.lean);
    if (pose?.scaleY) ctx.scale(1,pose.scaleY);
    if (geo.item === 'bow') {
      const recoilSec = Math.max(0, actionT * (u.actionDuration || 0) - .1 - .05);
      const pull = active ? Math.min(1, actionT * 3) : u.releasePose ? Math.max(0, 1 - recoilSec/.06) : 0;
      const nock = -6 - pull * (BOW_NOCK_PULL - 6);
      ctx.strokeStyle = '#422c1d';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, -20);
      ctx.quadraticCurveTo(8, 0, -7, 20);
      ctx.stroke();
      ctx.strokeStyle = '#b28c56'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-5.8, -18);
      ctx.quadraticCurveTo(6.2, 0, -6.1, 18.2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245,240,225,0.88)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-7, -20);
      ctx.lineTo(nock, 0);
      ctx.lineTo(-7, 20);
      ctx.stroke();
      if (active) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(nock, 0);
        ctx.lineTo(nock + 17, 0);
        ctx.stroke();
        ctx.fillStyle = '#fff8ea';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(4, -1.9);
        ctx.lineTo(4, 1.9);
        ctx.closePath();
        ctx.fill();
      }
    } else if (geo.item === 'ofuda') {
      const lift = active ? 0 : 1;
      ctx.save();
      ctx.translate(2, lift);
      ctx.rotate(active ? -0.22 + actionT * 0.44 : -0.16);
      ctx.fillStyle = '#fff9ec';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, -8); ctx.lineTo(4, -9); ctx.lineTo(5, 7);
      ctx.lineTo(-3.5, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#a64539'; ctx.lineWidth = .9;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(2, -2); ctx.lineTo(-1, 0); ctx.lineTo(1, 4); ctx.stroke();
      ctx.restore();
      if (active) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(4, 0, 1, 4, 0, 13);
        g.addColorStop(0, 'rgba(56,189,248,0.55)');
        g.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(4, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (geo.item === 'shuriken') {
      const px = active ? 6 : 2;
      this.drawShuriken(ctx, px, 0, 7.5, active ? -0.5 + actionT * 2.4 : -0.5);
      ctx.fillStyle = '#e6d8b6';
      ctx.beginPath(); ctx.arc(px, 0, 1, 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }

  // Follow the painted body, never rectangular stickers over the eyes, hand or background.
  drawEquippedGearOverlay(ctx, u, pose = null, walking = false) {
    const visuals = equippedGearVisuals(u.equipment);
    if (!visuals.length) return;
    // Attack poses are separately painted, so don't glue a neutral overlay to a moving head.
    if (u.heroClass === 'soldier' && u.slashAnim > 0) return;
    const dir = u.facingX >= 0 ? 1 : -1;
    const anchor = pose?.scaleY && pose.scaleY!==1
      ? this.reactionHeroPoint([0,0],u,dir,pose) : heroPartPoint([0,0],u.x,u.y,dir,pose);
    ctx.save();
    ctx.translate(anchor.x, anchor.y);
    ctx.scale(dir, 1);
    if (pose?.lean) ctx.rotate(pose.lean);
    if (pose?.scaleY) ctx.scale(1,pose.scaleY);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const v of visuals) {
      if (v.slot === 'foot' && walking) continue;
      let trace, accent, width = 1.5;
      switch (v.shape) {
        case 'band': trace = [[-6,-78],[0,-76.8],[5.5,-77]]; break;
        case 'kabuto': trace = [[-12,-77],[-7.1,-81],[-2,-83],[4,-82],[11,-77.7]]; width=3; break;
        case 'robe': trace = [[-7,-65],[-3,-57],[1,-54],[3,-52]]; accent=[[3,-64],[-1,-58],[-4,-54]]; break;
        case 'do': trace = [[-7,-66],[-10,-59],[-4,-53],[2,-55],[3,-63]]; accent=[[-8,-60],[1,-58],[-6,-56]]; width=2.6; break;
        case 'tekko': trace = [[3,-50],[7,-48],[8,-46.4]]; width=2.1; break;
        case 'foot': trace = [[-31,-.8],[-29,-2],[-27,-.4]]; accent=[[19,-2],[21,-3.4],[23,-2]]; break;
        case 'waist': trace = [[-11,-39],[-6,-38],[-1,-39.5]]; width=2.1; break;
        case 'charm': trace = [[-7,-40],[-7,-36],[-5.5,-33],[-4,-36],[-6,-39]]; width=1.8; break;
      }
      if (!trace) continue;
      const path = pts => {
        ctx.beginPath(); ctx.moveTo(...pts[0]);
        for (const pt of pts.slice(1)) ctx.lineTo(...pt);
      };
      ctx.strokeStyle = 'rgba(45,34,31,.7)'; ctx.lineWidth = width + .65;
      path(trace); ctx.stroke();
      ctx.strokeStyle = v.color; ctx.lineWidth = width; ctx.globalAlpha = .78;
      path(trace); ctx.stroke();
      if (accent) { ctx.lineWidth = 1.25; path(accent); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawHeldWeapon(ctx, weapon, x, y) {
    ctx.save();
    ctx.translate(x, y);
    if (weapon === 'shuriken') {
      this.drawShuriken(ctx, 0, 0, 9, -0.5);
    } else {
      ctx.rotate(-0.5);
      this.drawKunai(ctx, 15);
    }
    ctx.restore();
  }

  drawShuriken(ctx, x, y, size, rot = 0) {
    const img = spriteBank.shurikenImage();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    if (img) {
      const s = size * 1.45;
      ctx.drawImage(img, -s / 2, -s / 2, s, s);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? size : size * 0.36;
        const a = (i / 8) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Fictional in-game throwing blade silhouette (not a real device).
  drawKunai(ctx, len) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(len * 0.55, 0);
    ctx.lineTo(len * 0.05, -len * 0.17);
    ctx.lineTo(-len * 0.10, 0);
    ctx.lineTo(len * 0.05, len * 0.17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#3f3a36';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-len * 0.10, 0);
    ctx.lineTo(-len * 0.45, 0);
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-len * 0.52, 0, len * 0.10, 0, Math.PI * 2);
    ctx.stroke();
  }

  bowWithoutPaintedShaft(source) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
    if (w !== 133 || h !== 237) return source;
    this._noPaintedShaft ||= new WeakMap();
    if (this._noPaintedShaft.has(source)) return this._noPaintedShaft.get(source);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const pen = canvas.getContext('2d');
    pen.drawImage(source, 0, 0);
    // Remove the free shaft and its tip; preserve the grip (x108–116), face,
    // bow outline and string apex. Actual sprite WebPs remain untouched.
    pen.clearRect(59, 76, 48, 4);
    pen.clearRect(117, 75, 12, 6);
    this._noPaintedShaft.set(source, canvas);
    return canvas;
  }

  drawProjectiles(ctx, world, hx = Infinity, hy = Infinity) {
    const {camX,camY} = world;
    for (const pr of world.projectiles) {
      // A fresh bow/throw shot can still be drawn from the articulated hand.
      // Other projectiles fit their location plus a conservative glow margin.
      if (!pr.bowLaunch && !pr.ninjaLaunch &&
          (Math.abs(pr.x-camX)>hx+48 || Math.abs(pr.y-camY)>hy+48)) continue;
      const ang = Math.atan2(pr.vy, pr.vx);
      ctx.save();
      if (pr.bowLaunch) {
        const bow = pr.bowLaunch;
        let painted = 'static';
        if (bow.style === 'ally') {
          const faceReady = bow.tile && spriteBank.battleFaces.get(bow.tile);
          if (faceReady && !this.reducedMotion?.matches) painted = bow.tile;
          else if (spriteBank.allyMotion.bow && !this.reducedMotion?.matches) painted = 'shared';
        }
        const f = this.figures.arrow(pr) || bowVisualFrame(pr, painted, bow.style === 'hero' ? world.player : null);
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        const tip = f.length;
        ctx.strokeStyle = pr.sacred ? '#75e7ff' : pr.team === 'ally' ? '#fde68a' : '#c97a67';
        if (pr.sacred) { ctx.shadowColor = '#56cfff'; ctx.shadowBlur = 9; }
        ctx.lineWidth = f.contact ? 1.5 : 2.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(tip - 2, 0); ctx.stroke();
        ctx.fillStyle = pr.sacred ? '#e8faff' : '#fff3d6';
        ctx.beginPath(); ctx.moveTo(tip, 0); ctx.lineTo(tip-4,-1.65); ctx.lineTo(tip-4,1.65); ctx.closePath(); ctx.fill();
        ctx.restore();
        continue;
      }
      if(pr.ninjaLaunch){
        const f=ninjaThrowVisual(pr,!!spriteBank.allyMotion.shinobi_shuriken,world.player);
        ctx.translate(f.x,f.y);
      }else ctx.translate(pr.x, pr.y);
      ctx.rotate(ang);
      if (pr.heroPrimary === 'ofuda') {
        // Modest straight shot; reserve the larger luminous bundle for the paid homing skill.
        ctx.fillStyle = 'rgba(134,176,171,.24)'; ctx.fillRect(-15,-2,11,4);
        ctx.fillStyle = '#f9edd2'; ctx.strokeStyle = '#8b4e3c'; ctx.lineWidth = 1.15;
        ctx.beginPath(); ctx.moveTo(-6,-4); ctx.lineTo(6,-4.5); ctx.lineTo(7,3);
        ctx.lineTo(-5,4.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#9d4a36';
        ctx.beginPath(); ctx.moveTo(-3,0); ctx.lineTo(0,1); ctx.lineTo(3,-1); ctx.stroke();
      } else if (pr.kind === 'talisman') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const tg = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        tg.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
        tg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#fff9ec';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.8;
        ctx.fillRect(-11, -6, 22, 12);
        ctx.strokeRect(-11, -6, 22, 12);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(-4, -2.5, 8, 5);
      } else if (pr.kind === 'foxfire') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        fg.addColorStop(0, 'rgba(232, 121, 249, 0.9)');
        fg.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      } else if (pr.kind === 'kunai') {
        ctx.fillStyle = 'rgba(226,232,240,0.35)';
        ctx.fillRect(-22, -1, 15, 2);
        this.drawKunai(ctx, 18);
      } else if (pr.kind === 'shuriken') {
        if(pr.ninjaLaunch){
          ctx.strokeStyle='rgba(211,231,242,.60)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-19,0);ctx.lineTo(-5,0);ctx.stroke();
        }
        this.drawShuriken(ctx,0,0,pr.ninjaLaunch?10.5:9,-(world.time||0)*16);
      } else if (pr.kind === 'powder_ball') {
        ctx.fillStyle = 'rgba(241,245,249,0.45)';
        ctx.beginPath(); ctx.arc(-11, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(-18, 2, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.strokeStyle = pr.team === 'ally' ? '#fde68a' : '#f87171';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(12, 0); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(8, -2.5); ctx.lineTo(8, 2.5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  drawParticles(ctx, world, hx = Infinity, hy = Infinity) {
    const {camX,camY} = world;
    for (const pt of world.particles) {
      const y = pt.y - (pt.z || 0);
      if (Math.abs(pt.x-camX)>hx+pt.size || Math.abs(y-camY)>hy+pt.size) continue;
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawAmbient(ctx, world, hx = Infinity, hy = Infinity) {
    const {camX,camY} = world;
    for (const am of world.ambient) {
      const margin = am.size * 3.4 + 40;
      if (Math.abs(am.x-camX)>hx+margin || Math.abs(am.y-camY)>hy+margin) continue;
      if (am.kind === 'mist') {
        ctx.fillStyle = this.palette.mistColor;
        ctx.beginPath();
        ctx.ellipse(am.x, am.y, am.size, am.size * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (am.kind === 'hitodama') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(am.x, am.y - 30 + Math.sin(am.phase) * 8, 1, am.x, am.y - 30 + Math.sin(am.phase) * 8, am.size * 3.4);
        g.addColorStop(0, 'rgba(103, 232, 249, 0.72)');
        g.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(am.x, am.y - 30 + Math.sin(am.phase) * 8, am.size * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (am.kind === 'ember') {
        ctx.fillStyle = 'rgba(251, 146, 60, 0.8)';
        ctx.beginPath();
        ctx.arc(am.x, am.y - 24, am.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(am.x, am.y);
        ctx.rotate(am.phase);
        ctx.fillStyle = world.stage.theme === 'daylight' ? '#c84b36' : '#cbd5e1';
        ctx.beginPath();
        ctx.ellipse(0, 0, am.size * 1.15, am.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  drawGodRays(ctx, time) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const shift = Math.sin(time * 0.25) * 40;
    for (let i = 0; i < 3; i++) {
      const rx = this.viewW * (0.18 + i * 0.34) + shift;
      const g = ctx.createLinearGradient(rx, 0, rx - 140, this.viewH);
      g.addColorStop(0, this.palette.rayColor);
      g.addColorStop(0.65, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(rx - 40, 0);
      ctx.lineTo(rx + 60, 0);
      ctx.lineTo(rx - 140, this.viewH);
      ctx.lineTo(rx - 260, this.viewH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawScreenMist(ctx, time) {
    const mistY = this.viewH * 0.78;
    const g = ctx.createLinearGradient(0, mistY - 60, 0, this.viewH);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, this.palette.mistColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, mistY - 60, this.viewW, this.viewH - mistY + 60);

    // Subtle drifting wisp ribbon
    const wx = ((time * 22) % (this.viewW + 400)) - 200;
    ctx.fillStyle = this.palette.mistColor;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(wx, this.viewH * 0.14, 180, 38, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawPopups(ctx, world, hx = Infinity, hy = Infinity) {
    const {camX,camY} = world;
    ctx.textAlign = 'center';
    for (const pop of world.popups) {
      // Bound the text conservatively (up to two em per UTF-16 unit).
      const margin = pop.size * 2 + 10;
      if (Math.abs(pop.y-camY)>hy+margin || Math.abs(pop.x-camX)>hx+pop.text.length*pop.size+margin) continue;
      const a = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.font = `900 ${pop.size}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
      ctx.strokeStyle = 'rgba(12, 8, 12, 0.94)';
      ctx.lineWidth = 3.8;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  drawEdgeIndicator(ctx, world) {
    const target = world.enemies.find(e => e.alive && e.isBoss) || world.rifts.find(r => r.alive);
    if (!target) return;
    const dx = (target.x - world.camX) * this.scale;
    const dy = (target.y - world.camY) * this.scale;
    if (Math.abs(dx) < this.viewW * 0.44 && Math.abs(dy) < this.viewH * 0.44) return;
    const ang = Math.atan2(dy, dx);
    const pad = 42;
    const ex = Math.max(pad, Math.min(this.viewW - pad, this.viewW * 0.5 + Math.cos(ang) * (this.viewW * 0.42)));
    const ey = Math.max(pad + 44, Math.min(this.viewH - pad - 110, this.viewH * 0.5 + Math.sin(ang) * (this.viewH * 0.36)));
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.fillStyle = target.isBoss ? '#fbbf24' : '#c084fc';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-5, 0); ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawMinimap(world) {
    if (!this.mctx || !this.minimapCanvas) return;
    const mc = this.mctx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    mc.fillStyle = 'rgba(18, 16, 22, 0.85)';
    mc.fillRect(0, 0, w, h);

    const sx = w / MAP_WIDTH;
    const sy = h / MAP_HEIGHT;

    if (world.stage.river) {
      mc.fillStyle = '#2b5870';
      mc.fillRect(world.stage.river.xMin * sx, 0, (world.stage.river.xMax - world.stage.river.xMin) * sx, h);
    }

    mc.fillStyle = '#d8b4fe';
    for (const r of world.rifts) {
      if (!r.alive) continue;
      mc.fillRect(r.x * sx - 3, r.y * sy - 3, 6, 6);
    }

    mc.fillStyle = '#fde047';
    for (const drop of world.loot || []) {
      mc.fillRect(drop.x * sx - 2, drop.y * sy - 2, 4, 4);
    }

    mc.fillStyle = '#cbd5e1';
    for (const c of world.caltrops || []) {
      mc.fillRect(c.x * sx - 1.5, c.y * sy - 1.5, 3, 3);
    }

    for (const a of world.allies) {
      if (!a.alive) continue;
      mc.fillStyle = a.needsRescue ? '#fb7185' : a.isStoryNpc ? '#fbbf24' : a.isPeer ? '#38bdf8' : '#60a5fa';
      mc.fillRect(a.x * sx - 1.5, a.y * sy - 1.5, 3, 3);
    }

    for (const e of world.enemies) {
      if (!e.alive) continue;
      mc.fillStyle = e.isBoss ? '#fbbf24' : e.isYokai ? '#c084fc' : '#ef4444';
      const sz = e.isBoss ? 5 : 2.6;
      mc.fillRect(e.x * sx - sz / 2, e.y * sy - sz / 2, sz, sz);
    }

    const rescue = world.civilianRescue;
    if (rescue?.phase === 'active') {
      const x = rescue.x * sx, y = rescue.y * sy;
      mc.fillStyle = '#ffe1a6'; mc.strokeStyle = '#241c19'; mc.lineWidth = 1.5;
      mc.beginPath(); mc.moveTo(x,y-6); mc.lineTo(x+6,y); mc.lineTo(x,y+6); mc.lineTo(x-6,y);
      mc.closePath(); mc.fill(); mc.stroke();
    }

    const cage = world.capturedWarrior;
    if (cage?.phase === 'guarded' || cage?.phase === 'unlocked') {
      const x = cage.x*sx, y = cage.y*sy;
      mc.fillStyle = '#d9b8ed'; mc.fillRect(x-4,y-4,8,8);
      mc.strokeStyle = '#241c19'; mc.lineWidth = 1.5; mc.strokeRect(x-4,y-4,8,8);
    }

    mc.fillStyle = '#ffffff';
    mc.beginPath();
    mc.arc(world.player.x * sx, world.player.y * sy, 3.2, 0, Math.PI * 2);
    mc.fill();
  }
}
