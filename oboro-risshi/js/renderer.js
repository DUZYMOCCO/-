/**
 * 朧京立志伝 — 2.5D斜め見下ろし「浮世絵×水墨絵巻」レンダラ
 * - すべてのキャラ・妖怪・鳥居・松・灯籠を足元Yソートで立ち姿描画
 * - 接地影・斬撃アーク・五芒星結界・霊障輪・ボス予兆を斜め楕円投影（Y=0.62）
 * - ステージ開始時に和紙繊維・石畳・川・草むらをオフスクリーンCanvasへ焼き付け
 * - 戦痕デカール（墨痕・霊炎焼け跡）もオフスクリーン合成
 */
import { MAP_WIDTH, MAP_HEIGHT } from './data.js?v=2';

const INK = '#151013';
const GROUND_SQUASH = 0.62;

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
        groundBase: '#4d5d58',
        groundAlt: '#3f4f4b',
        road: '#6b675c',
        roadEdge: '#3e3d36',
        grass: '#3b5748',
        mistColor: 'rgba(130, 152, 168, 0.24)',
        vignette: 'rgba(18, 28, 36, 0.5)',
        isNight: false,
      };
    case 'night_temple':
      return {
        groundBase: '#2d3142',
        groundAlt: '#242736',
        road: '#4a4752',
        roadEdge: '#23202a',
        grass: '#263839',
        mistColor: 'rgba(92, 66, 138, 0.26)',
        vignette: 'rgba(10, 8, 22, 0.62)',
        isNight: true,
      };
    case 'crimson_pass':
      return {
        groundBase: '#3d282e',
        groundAlt: '#2f1e24',
        road: '#584440',
        roadEdge: '#2a1e1d',
        grass: '#3d3328',
        mistColor: 'rgba(128, 42, 74, 0.26)',
        vignette: 'rgba(22, 8, 18, 0.6)',
        isNight: true,
      };
    case 'hyakki_gate':
      return {
        groundBase: '#261f33',
        groundAlt: '#1d1729',
        road: '#4c4352',
        roadEdge: '#241d2e',
        grass: '#24223a',
        mistColor: 'rgba(116, 48, 148, 0.3)',
        vignette: 'rgba(12, 6, 20, 0.68)',
        isNight: true,
      };
    case 'daylight':
    default:
      return {
        groundBase: '#b7a688',
        groundAlt: '#a59373',
        road: '#cbbba0',
        roadEdge: '#7d6e58',
        grass: '#6e7f52',
        mistColor: 'rgba(235, 222, 196, 0.1)',
        vignette: 'rgba(32, 24, 18, 0.32)',
        isNight: false,
      };
  }
}

export class BattleRenderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.minimapCanvas = minimapCanvas;
    this.mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

    this.viewW = 390;
    this.viewH = 844;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.scale = 1;

    this.groundCanvas = null;
    this.decalCanvas = null;
    this.decalCtx = null;
    this.bakedStageId = null;
    this.palette = getThemePalette('daylight');
  }

  resize(width, height) {
    this.viewW = Math.max(240, Math.round(width));
    this.viewH = Math.max(240, Math.round(height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    // Keep readable 2.5D character scale on both portrait & landscape mobile
    const shortSide = Math.min(this.viewW, this.viewH);
    this.scale = Math.max(0.68, Math.min(1.18, shortSide / 520));
  }

  ensureTerrainBaked(stage) {
    if (this.bakedStageId === stage.id && this.groundCanvas) return;
    this.bakedStageId = stage.id;
    this.palette = getThemePalette(stage.theme);
    const pal = this.palette;

    // 0.5x scale offscreen canvas for fast baking & low memory on mobile
    const bScale = 0.5;
    const gw = Math.round(MAP_WIDTH * bScale);
    const gh = Math.round(MAP_HEIGHT * bScale);

    const gCanvas = document.createElement('canvas');
    gCanvas.width = gw;
    gCanvas.height = gh;
    const gctx = gCanvas.getContext('2d');
    gctx.scale(bScale, bScale);

    const rand = createSeeded(stage.id * 9187 + 1337);

    // Base wash
    const bgGrad = gctx.createLinearGradient(0, 0, 0, MAP_HEIGHT);
    bgGrad.addColorStop(0, pal.groundAlt);
    bgGrad.addColorStop(0.5, pal.groundBase);
    bgGrad.addColorStop(1, pal.groundAlt);
    gctx.fillStyle = bgGrad;
    gctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // Organic sumi/washi patches
    for (let i = 0; i < 160; i++) {
      const px = rand() * MAP_WIDTH;
      const py = rand() * MAP_HEIGHT;
      const rx = 55 + rand() * 140;
      const ry = rx * (0.45 + rand() * 0.35);
      gctx.fillStyle = i % 3 === 0 ? 'rgba(20,16,18,0.06)' : i % 3 === 1 ? 'rgba(255,246,225,0.05)' : `${pal.grass}33`;
      gctx.beginPath();
      gctx.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      gctx.fill();
    }

    // Subtle tapered grassy verge & worn earth highway
    const roadTop = MAP_HEIGHT * 0.5 - 175;
    const roadH = 350;
    // Soft ink-wash dirt edges (organic instead of hard straight bar)
    gctx.fillStyle = pal.roadEdge;
    gctx.beginPath();
    gctx.moveTo(0, roadTop - 20);
    for (let x = 0; x <= MAP_WIDTH; x += 120) {
      gctx.lineTo(x, roadTop - 16 + Math.sin(x * 0.011 + stage.id) * 14);
    }
    gctx.lineTo(MAP_WIDTH, roadTop + roadH + 20);
    for (let x = MAP_WIDTH; x >= 0; x -= 120) {
      gctx.lineTo(x, roadTop + roadH + 16 + Math.cos(x * 0.013 + stage.id) * 14);
    }
    gctx.closePath();
    gctx.fill();

    const roadGrad = gctx.createLinearGradient(0, roadTop, 0, roadTop + roadH);
    roadGrad.addColorStop(0, pal.roadEdge);
    roadGrad.addColorStop(0.1, pal.road);
    roadGrad.addColorStop(0.5, pal.isNight ? '#564c5d' : '#d5c6ac');
    roadGrad.addColorStop(0.9, pal.road);
    roadGrad.addColorStop(1, pal.roadEdge);
    gctx.fillStyle = roadGrad;
    gctx.fillRect(0, roadTop, MAP_WIDTH, roadH);

    // Subtle mossy grass edge tufts along both borders of the road
    for (let x = 20; x < MAP_WIDTH; x += 44) {
      const topY = roadTop - 4 + Math.sin(x * 0.015) * 9;
      const botY = roadTop + roadH + 4 + Math.cos(x * 0.015) * 9;
      gctx.fillStyle = pal.isNight ? 'rgba(42, 58, 56, 0.72)' : 'rgba(84, 102, 58, 0.68)';
      gctx.beginPath();
      gctx.ellipse(x, topY, 24 + rand() * 14, 9 + rand() * 6, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
      gctx.ellipse(x + 18, botY, 26 + rand() * 14, 9 + rand() * 6, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
      gctx.fill();
    }

    // Scattered fallen autumn maple leaves (daylight) / dark ash & petals (night)
    for (let i = 0; i < 180; i++) {
      const lx = rand() * MAP_WIDTH;
      const ly = rand() * MAP_HEIGHT;
      gctx.save();
      gctx.translate(lx, ly);
      gctx.rotate(rand() * Math.PI * 2);
      gctx.fillStyle = pal.isNight
        ? (i % 3 === 0 ? 'rgba(139, 92, 246, 0.2)' : 'rgba(203, 213, 225, 0.14)')
        : (i % 2 === 0 ? 'rgba(192, 68, 42, 0.42)' : 'rgba(218, 152, 56, 0.36)');
      gctx.beginPath();
      gctx.ellipse(0, 0, 5 + rand() * 4, 2.5 + rand() * 2, 0, 0, Math.PI * 2);
      gctx.fill();
      gctx.restore();
    }

    // Fine washi paper grain speckles across entire map
    for (let i = 0; i < 420; i++) {
      gctx.fillStyle = i % 2 === 0 ? 'rgba(20, 14, 10, 0.065)' : 'rgba(255, 248, 232, 0.055)';
      gctx.fillRect(rand() * MAP_WIDTH, rand() * MAP_HEIGHT, 2 + rand() * 5, 1 + rand() * 2);
    }

    // Stone paving blocks / cart ruts
    gctx.strokeStyle = 'rgba(28, 20, 18, 0.16)';
    gctx.lineWidth = 2;
    if (stage.id >= 3) {
      // Temple / Suzaku Gate grand flagstones
      for (let x = 0; x < MAP_WIDTH; x += 68) {
        const offset = (Math.floor(x / 68) % 2) * 24;
        for (let y = roadTop; y < roadTop + roadH; y += 44) {
          gctx.strokeRect(x + 2, y + (offset % 12), 62, 38);
          if (rand() < 0.2) {
            gctx.fillStyle = 'rgba(255,248,230,0.05)';
            gctx.fillRect(x + 4, y + 2, 58, 34);
          }
        }
      }
    } else {
      // Packed earth road wheel ruts & pebbles
      for (let k = 0; k < 2; k++) {
        const ry = roadTop + 90 + k * 170;
        gctx.fillStyle = 'rgba(40, 30, 22, 0.12)';
        gctx.fillRect(0, ry - 12, MAP_WIDTH, 24);
      }
      for (let i = 0; i < 240; i++) {
        gctx.fillStyle = i % 2 === 0 ? 'rgba(30,22,18,0.14)' : 'rgba(255,245,220,0.12)';
        gctx.beginPath();
        gctx.ellipse(rand() * MAP_WIDTH, roadTop + rand() * roadH, 4 + rand() * 8, 2 + rand() * 4, rand() * Math.PI, 0, Math.PI * 2);
        gctx.fill();
      }
    }

    // Subtle vermilion border banner stones along road edges
    for (let x = 60; x < MAP_WIDTH; x += 92) {
      gctx.fillStyle = 'rgba(24, 18, 20, 0.26)';
      gctx.fillRect(x, roadTop - 10, 48, 8);
      gctx.fillRect(x, roadTop + roadH + 2, 48, 8);
    }

    // Grass tufts outside the road
    for (let i = 0; i < 260; i++) {
      const gx = rand() * MAP_WIDTH;
      let gy = rand() * MAP_HEIGHT;
      if (gy > roadTop - 25 && gy < roadTop + roadH + 25) continue;
      gctx.strokeStyle = pal.isNight ? 'rgba(72, 108, 102, 0.48)' : 'rgba(66, 88, 44, 0.55)';
      gctx.lineWidth = 2.4;
      for (let b = -1; b <= 1; b++) {
        gctx.beginPath();
        gctx.moveTo(gx + b * 4, gy);
        gctx.quadraticCurveTo(gx + b * 8, gy - 11, gx + b * 11, gy - 17 - rand() * 7);
        gctx.stroke();
      }
    }

    // Washi paper fiber overlay strokes
    gctx.strokeStyle = 'rgba(255, 245, 224, 0.045)';
    gctx.lineWidth = 1.2;
    for (let i = 0; i < 280; i++) {
      const fx = rand() * MAP_WIDTH;
      const fy = rand() * MAP_HEIGHT;
      gctx.beginPath();
      gctx.moveTo(fx, fy);
      gctx.lineTo(fx + 28 + rand() * 44, fy + (rand() - 0.5) * 8);
      gctx.stroke();
    }

    // Stage 2 river + wooden bridges
    if (stage.river) {
      const r = stage.river;
      const rw = r.xMax - r.xMin;
      // Gravel bank
      gctx.fillStyle = '#5e5b52';
      gctx.fillRect(r.xMin - 24, 0, rw + 48, MAP_HEIGHT);
      // Water
      const wGrad = gctx.createLinearGradient(r.xMin, 0, r.xMax, 0);
      wGrad.addColorStop(0, '#1e3a4c');
      wGrad.addColorStop(0.5, '#2b5870');
      wGrad.addColorStop(1, '#1c3342');
      gctx.fillStyle = wGrad;
      gctx.fillRect(r.xMin, 0, rw, MAP_HEIGHT);
      // Ukiyo-e ripple lines
      gctx.strokeStyle = 'rgba(195, 226, 238, 0.28)';
      gctx.lineWidth = 2;
      for (let y = 20; y < MAP_HEIGHT; y += 36) {
        gctx.beginPath();
        gctx.moveTo(r.xMin + 14 + (y % 22), y);
        gctx.quadraticCurveTo(r.xMin + rw * 0.5, y + 10, r.xMax - 14 - (y % 18), y);
        gctx.stroke();
      }
      // Bridges with vermilion railings
      for (const b of r.bridges || []) {
        gctx.fillStyle = '#6f4e32';
        gctx.fillRect(r.xMin - 18, b.yMin, rw + 36, b.yMax - b.yMin);
        gctx.strokeStyle = INK;
        gctx.lineWidth = 3;
        for (let bx = r.xMin - 12; bx < r.xMax + 18; bx += 22) {
          gctx.beginPath();
          gctx.moveTo(bx, b.yMin);
          gctx.lineTo(bx, b.yMax);
          gctx.stroke();
        }
        // Vermilion rails
        gctx.fillStyle = '#a62c2b';
        gctx.fillRect(r.xMin - 20, b.yMin - 6, rw + 40, 10);
        gctx.fillRect(r.xMin - 20, b.yMax - 4, rw + 40, 10);
        gctx.strokeRect(r.xMin - 20, b.yMin - 6, rw + 40, 10);
        gctx.strokeRect(r.xMin - 20, b.yMax - 4, rw + 40, 10);
      }
    }

    // Battlefield camp banners ground circle on west edge
    gctx.strokeStyle = 'rgba(196, 162, 92, 0.28)';
    gctx.lineWidth = 4;
    gctx.beginPath();
    gctx.ellipse(220, MAP_HEIGHT * 0.5, 110, 110 * GROUND_SQUASH, 0, 0, Math.PI * 2);
    gctx.stroke();

    // Border walls / dark ink edges
    gctx.strokeStyle = 'rgba(15, 10, 12, 0.65)';
    gctx.lineWidth = 28;
    gctx.strokeRect(14, 14, MAP_WIDTH - 28, MAP_HEIGHT - 28);

    this.groundCanvas = gCanvas;

    // Decal layer
    const dCanvas = document.createElement('canvas');
    dCanvas.width = gw;
    dCanvas.height = gh;
    this.decalCanvas = dCanvas;
    this.decalCtx = dCanvas.getContext('2d');
    this.decalCtx.scale(bScale, bScale);
  }

  flushDecals(world) {
    const decals = world.consumeDecals();
    if (!decals.length || !this.decalCtx) return;
    const dctx = this.decalCtx;
    for (const d of decals) {
      dctx.save();
      dctx.translate(d.x, d.y);
      dctx.scale(1, GROUND_SQUASH);
      dctx.rotate(d.angle || 0);
      dctx.fillStyle = d.color;
      if (d.kind === 'slash') {
        dctx.beginPath();
        dctx.ellipse(0, 0, d.size, d.size * 0.22, 0, 0, Math.PI * 2);
        dctx.fill();
      } else {
        dctx.beginPath();
        dctx.arc(0, 0, d.size, 0, Math.PI * 2);
        dctx.fill();
        // Sumi ink droplets
        for (let i = 0; i < 3; i++) {
          const a = i * 2.1 + (d.angle || 0);
          dctx.beginPath();
          dctx.arc(Math.cos(a) * d.size * 0.9, Math.sin(a) * d.size * 0.9, d.size * 0.24, 0, Math.PI * 2);
          dctx.fill();
        }
      }
      dctx.restore();
    }
  }

  render(world) {
    this.ensureTerrainBaked(world.stage);
    this.flushDecals(world);

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Background fill outside map
    ctx.fillStyle = this.palette.isNight ? '#0e0b16' : '#261f18';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Camera transform with subtle screen shake
    const sx = world.shake > 0.2 ? (Math.random() - 0.5) * world.shake * 1.4 : 0;
    const sy = world.shake > 0.2 ? (Math.random() - 0.5) * world.shake * 1.4 : 0;

    ctx.save();
    ctx.translate(this.viewW * 0.5 + sx, this.viewH * 0.5 + sy);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-world.camX, -world.camY);

    // 1. Baked washi terrain + decals
    if (this.groundCanvas) ctx.drawImage(this.groundCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT);
    if (this.decalCanvas) ctx.drawImage(this.decalCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT);

    // 2. Ground projections: telegraphs, barriers, slashes
    this.drawTelegraphs(ctx, world);
    this.drawBarriers(ctx, world);
    this.drawSlashes(ctx, world);

    // 3. Dash afterimages
    for (const af of world.afterimages) {
      const t = af.life / af.maxLife;
      ctx.save();
      ctx.globalAlpha = t * 0.42;
      ctx.translate(af.x, af.y);
      ctx.scale(af.facingX, 1);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(0, -24, 14, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Y-SORT all 2.5D standing objects (pillars, rifts, allies, enemies, player)
    const drawList = [];
    for (const pil of world.pillars) {
      drawList.push({ y: pil.y, draw: () => this.drawPillar(ctx, pil, world.time) });
    }
    for (const r of world.rifts) {
      if (r.alive) drawList.push({ y: r.y, draw: () => this.drawRift(ctx, r, world.time) });
    }
    for (const a of world.allies) {
      if (a.alive) drawList.push({ y: a.y, draw: () => this.drawHumanUnit(ctx, a, false, world) });
    }
    for (const e of world.enemies) {
      if (e.alive) drawList.push({ y: e.y, draw: () => this.drawEnemy(ctx, e, world.time) });
    }
    drawList.push({ y: world.player.y, draw: () => this.drawHumanUnit(ctx, world.player, true, world) });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 5. Projectiles & particles
    this.drawProjectiles(ctx, world);
    this.drawParticles(ctx, world);

    // 6. Ambient falling leaves / mist bands / hitodama
    this.drawAmbient(ctx, world);

    // 7. Damage & status popups
    this.drawPopups(ctx, world);

    ctx.restore(); // exit world camera

    // 8. Atmospheric mist vignette
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5, this.viewH * 0.5, Math.min(this.viewW, this.viewH) * 0.34,
      this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, this.palette.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Off-screen objective directional chevron for active boss or rift
    this.drawEdgeIndicator(ctx, world);

    ctx.restore();

    // 9. Minimap
    this.drawMinimap(world);
  }

  drawGroundShadow(ctx, x, y, rx, alpha = 0.36) {
    ctx.fillStyle = `rgba(12, 8, 10, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 2, rx, rx * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPillar(ctx, pil, time) {
    const x = pil.x;
    const y = pil.y;
    if (pil.kind === 'pine') {
      this.drawGroundShadow(ctx, x + 12, y + 6, 56, 0.32);
      // Mossy stone base
      ctx.fillStyle = '#5c5850';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x - 12, y + 2, 16, 8, -0.1, 0, Math.PI * 2);
      ctx.ellipse(x + 14, y + 3, 12, 6, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Gnarled ukiyo-e pine trunk
      ctx.fillStyle = '#4f3524';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - 11, y + 5);
      ctx.quadraticCurveTo(x - 13, y - 22, x - 4, y - 54);
      ctx.lineTo(x + 6, y - 62);
      ctx.quadraticCurveTo(x + 11, y - 26, x + 12, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bark lines
      ctx.strokeStyle = 'rgba(20, 12, 10, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 4); ctx.quadraticCurveTo(x - 5, y - 24, x - 1, y - 44);
      ctx.moveTo(x + 4, y - 6); ctx.quadraticCurveTo(x + 6, y - 22, x + 3, y - 40);
      ctx.stroke();

      // Organic scalloped sumi-e pine needle clusters
      const drawCluster = (cx, cy, rx, ry, baseCol, hiCol) => {
        ctx.fillStyle = baseCol;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        const lobes = 7;
        for (let i = 0; i <= lobes; i++) {
          const a = (i / lobes) * Math.PI * 2;
          const bump = i % 2 === 0 ? 1.12 : 0.88;
          const px = cx + Math.cos(a) * rx * bump;
          const py = cy + Math.sin(a) * ry * bump;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.quadraticCurveTo(cx + Math.cos(a - 0.35) * rx * 1.18, cy + Math.sin(a - 0.35) * ry * 1.18, px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Top sunlit foliage highlight
        ctx.fillStyle = hiCol;
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.14, cy - ry * 0.25, rx * 0.58, ry * 0.36, -0.08, 0, Math.PI * 2);
        ctx.fill();
      };
      const dark = this.palette.isNight ? '#1b312f' : '#264234';
      const mid = this.palette.isNight ? '#24403a' : '#35593f';
      const hi = this.palette.isNight ? 'rgba(90, 134, 120, 0.42)' : 'rgba(130, 162, 92, 0.48)';
      drawCluster(x - 18, y - 48, 34, 16, dark, hi);
      drawCluster(x + 20, y - 54, 30, 15, dark, hi);
      drawCluster(x + 2, y - 72, 34, 17, mid, hi);
      drawCluster(x - 2, y - 92, 22, 13, mid, hi);
      return;
    }

    if (pil.kind === 'torii_post') {
      this.drawGroundShadow(ctx, x + 6, y + 4, 24, 0.38);
      // Vermilion pillar standing tall
      ctx.fillStyle = '#b42b29';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillRect(x - 13, y - 88, 26, 92);
      ctx.strokeRect(x - 13, y - 88, 26, 92);
      // Base stone collar
      ctx.fillStyle = '#332f2e';
      ctx.fillRect(x - 17, y - 14, 34, 18);
      ctx.strokeRect(x - 17, y - 14, 34, 18);
      // Crossbeam cap
      ctx.fillStyle = '#92201f';
      ctx.fillRect(x - 24, y - 96, 48, 12);
      ctx.strokeRect(x - 24, y - 96, 48, 12);
      ctx.fillStyle = '#1b1718';
      ctx.fillRect(x - 27, y - 102, 54, 7);
      return;
    }

    if (pil.kind === 'temple_pillar') {
      this.drawGroundShadow(ctx, x + 6, y + 4, 28, 0.4);
      ctx.fillStyle = '#5c4130';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.fillRect(x - 18, y - 82, 36, 86);
      ctx.strokeRect(x - 18, y - 82, 36, 86);
      ctx.fillStyle = '#736f6a';
      ctx.fillRect(x - 22, y - 10, 44, 14);
      ctx.strokeRect(x - 22, y - 10, 44, 14);
      ctx.fillStyle = '#3b2b22';
      ctx.fillRect(x - 24, y - 90, 48, 12);
      ctx.strokeRect(x - 24, y - 90, 48, 12);
      return;
    }

    // Stone lantern with warm fire glow
    this.drawGroundShadow(ctx, x + 5, y + 4, 22, 0.38);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.fillStyle = '#726d66';
    ctx.fillRect(x - 9, y - 34, 18, 36);
    ctx.strokeRect(x - 9, y - 34, 18, 36);
    ctx.fillRect(x - 14, y - 50, 28, 18);
    ctx.strokeRect(x - 14, y - 50, 28, 18);
    // Warm paper window
    const pulse = 0.8 + Math.sin(time * 5 + x) * 0.2;
    ctx.fillStyle = `rgba(255, 200, 102, ${pulse})`;
    ctx.fillRect(x - 8, y - 46, 16, 11);
    // Roof cap
    ctx.fillStyle = '#54504b';
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 48);
    ctx.lineTo(x, y - 64);
    ctx.lineTo(x + 20, y - 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Additive warm glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y - 40, 2, x, y - 40, 56);
    g.addColorStop(0, `rgba(255, 180, 72, ${0.32 * pulse})`);
    g.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - 40, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawRift(ctx, r, time) {
    const pulse = 1 + Math.sin(time * 4) * 0.08;
    ctx.save();
    ctx.translate(r.x, r.y);
    // Swirling violet ground vortex
    ctx.save();
    ctx.scale(1, GROUND_SQUASH);
    const rg = ctx.createRadialGradient(0, 0, 6, 0, 0, r.radius * 1.9 * pulse);
    rg.addColorStop(0, 'rgba(12, 4, 24, 0.92)');
    rg.addColorStop(0.55, 'rgba(139, 44, 208, 0.56)');
    rg.addColorStop(1, 'rgba(139, 44, 208, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius * 1.9 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = r.hurtFlash > 0 ? '#fff' : '#d8b4fe';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius * 1.15 * pulse, time * 2, time * 2 + Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();

    // Rising miasma column
    const cg = ctx.createLinearGradient(0, 0, 0, -90);
    cg.addColorStop(0, 'rgba(168, 85, 247, 0.55)');
    cg.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.quadraticCurveTo(-12 + Math.sin(time * 3) * 8, -48, -6, -90);
    ctx.lineTo(6, -90);
    ctx.quadraticCurveTo(14 + Math.cos(time * 3) * 8, -48, 24, 0);
    ctx.closePath();
    ctx.fill();

    // Rift HP bar
    const bw = 54;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(-bw / 2, -98, bw, 6);
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(-bw / 2 + 1, -97, Math.max(0, (bw - 2) * (r.hp / r.maxHp)), 4);
    ctx.restore();
  }

  drawHumanUnit(ctx, u, isPlayer, world) {
    const x = u.x;
    const y = u.y;
    const bob = Math.abs(Math.sin(u.walkPhase)) * (isPlayer && !u.moving ? 1.1 : 3.2);
    const tilt = Math.sin(u.walkPhase) * (isPlayer && !u.moving ? 0.02 : 0.08);
    const dir = u.facingX >= 0 ? 1 : -1;
    const rank = isPlayer ? world.stats.rank : null;

    this.drawGroundShadow(ctx, x, y, isPlayer ? 18 : u.isOfficer ? 17 : 14, 0.36);

    // Subtle ground ring under player so they pop cleanly in huge swarms
    if (isPlayer) {
      ctx.save();
      ctx.translate(x, y + 1);
      ctx.scale(1, GROUND_SQUASH);
      const unified = world.stats.harmony.mode === 'unified';
      ctx.strokeStyle = unified ? '#67e8f9' : '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Taisho aura
      if (rank.appearanceTier >= 4) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ag = ctx.createRadialGradient(x, y - 28, 4, x, y - 28, 44);
        ag.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
        ag.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
        ag.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(x, y - 28, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(x, y - bob);
    ctx.scale(dir, 1);
    ctx.rotate(tilt);

    const flash = u.hurtFlash > 0;
    const bodyColor = flash ? '#fff' : isPlayer ? rank.coatColor : u.color;
    const trimColor = flash ? '#fff' : isPlayer ? (rank.appearanceTier >= 4 ? '#fbbf24' : '#e2e8f0') : u.trim;

    // Sashimono back banner (adds classic Japanese swarming army silhouette!)
    if (!isPlayer || rank.appearanceTier >= 2) {
      const wave = Math.sin(world.time * 6 + x * 0.03) * 4.5;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-7, -18);
      ctx.lineTo(-9, -62);
      ctx.stroke();
      ctx.fillStyle = isPlayer ? '#a61c1c' : u.isOfficer ? '#a61c1c' : '#203b6e';
      ctx.beginPath();
      ctx.moveTo(-9, -61);
      ctx.quadraticCurveTo(-18, -60 + wave * 0.3, -25 + wave, -58);
      ctx.quadraticCurveTo(-22 + wave * 0.6, -45, -24 + wave * 0.8, -32);
      ctx.lineTo(-9, -35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Subtle woven fabric stripe + crest
      ctx.fillStyle = isPlayer || u.isOfficer ? '#f5c75d' : '#ede6d6';
      ctx.beginPath();
      ctx.arc(-16 + wave * 0.4, -46, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-22 + wave * 0.6, -37, 11, 2);
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;

    // Legs / hakama + shin guards (suneate)
    const legSwing = Math.sin(u.walkPhase) * 4.2;
    ctx.fillStyle = '#252936';
    ctx.beginPath();
    ctx.moveTo(-9, -15);
    ctx.lineTo(-10 + legSwing * 0.3, 0);
    ctx.lineTo(-2 + legSwing * 0.3, 0);
    ctx.lineTo(-1, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1, -15);
    ctx.lineTo(2 - legSwing * 0.3, 0);
    ctx.lineTo(10 - legSwing * 0.3, 0);
    ctx.lineTo(9, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Flared kusazuri armor skirt + torso (do-maru)
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(-11, -34);
    ctx.lineTo(11, -34);
    ctx.lineTo(14, -12);
    ctx.quadraticCurveTo(0, -9, -14, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Shoulder pauldrons (sode)
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-15, -24);
    ctx.lineTo(-11, -35);
    ctx.lineTo(-5, -33);
    ctx.lineTo(-7, -21);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Armor lacing lines (odoshi) + waist sash
    if (!flash) {
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-11, -19); ctx.lineTo(11, -19);
      ctx.moveTo(-10, -25); ctx.lineTo(10, -25);
      ctx.moveTo(-9, -30); ctx.lineTo(9, -30);
      ctx.stroke();
      ctx.fillStyle = isPlayer ? '#991b1b' : '#18141c';
      ctx.fillRect(-11, -21, 22, 3.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
    }

    // Head / face with warm shading
    ctx.fillStyle = flash ? '#fff' : '#edc5a6';
    ctx.beginPath();
    ctx.arc(0, -40.5, 7.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sharp eye + brow line
    if (!flash) {
      ctx.fillStyle = '#181214';
      ctx.fillRect(2, -41.5, 3, 1.8);
    }

    // Headgear (rank evolution for player!)
    if (isPlayer) {
      if (rank.appearanceTier >= 3) {
        // Samurai kabuto with golden horns
        ctx.fillStyle = '#201c26';
        ctx.beginPath();
        ctx.arc(0, -44, 10, Math.PI, 0);
        ctx.lineTo(12, -40);
        ctx.lineTo(-12, -40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(2, -47);
        ctx.quadraticCurveTo(9, -58, 13, -61);
        ctx.moveTo(0, -47);
        ctx.quadraticCurveTo(-7, -58, -11, -60);
        ctx.stroke();
      } else if (rank.appearanceTier === 2) {
        ctx.fillStyle = '#9f1239';
        ctx.fillRect(-9, -46, 18, 5);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(5, -43.5, 2.5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Curved woven bamboo jingasa hat with sheen
        const hg = ctx.createLinearGradient(-16, -42, 16, -50);
        hg.addColorStop(0, '#6e583f');
        hg.addColorStop(0.5, '#a88c65');
        hg.addColorStop(1, '#5a4630');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.moveTo(-17, -42);
        ctx.quadraticCurveTo(0, -56, 17, -42);
        ctx.quadraticCurveTo(0, -39, -17, -42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (u.id === 'mio') {
      ctx.fillStyle = '#1d1a2e';
      ctx.beginPath();
      ctx.moveTo(-7, -45);
      ctx.lineTo(-5, -63);
      ctx.lineTo(7, -59);
      ctx.lineTo(8, -45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // White silk hair edges
      ctx.fillStyle = '#18141c';
      ctx.fillRect(-8, -44, 3, 14);
    } else if (u.id === 'peer_genta') {
      ctx.fillStyle = '#f5efe2';
      ctx.fillRect(-8, -46, 16, 4);
      ctx.strokeRect(-8, -46, 16, 4);
      ctx.fillStyle = '#1c1614';
      ctx.beginPath();
      ctx.arc(-1, -46, 7, Math.PI, 0);
      ctx.fill();
    } else if (u.id === 'peer_sayo') {
      ctx.fillStyle = '#181416';
      ctx.beginPath();
      ctx.arc(-1, -43, 8.6, Math.PI * 0.85, Math.PI * 2.15);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-11, -44, 6, 4);
    } else if (u.id === 'toudou') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(0, -44, 10.5, Math.PI, 0);
      ctx.lineTo(13, -40);
      ctx.lineTo(-13, -40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5c75d';
      ctx.fillRect(-1, -54, 3.5, 9);
    } else {
      const hg = ctx.createLinearGradient(-15, -42, 15, -50);
      hg.addColorStop(0, '#2a394e');
      hg.addColorStop(0.5, '#4b6587');
      hg.addColorStop(1, '#1e2a3a');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(-15, -42);
      ctx.quadraticCurveTo(0, -54, 15, -42);
      ctx.quadraticCurveTo(0, -39, -15, -42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Weapon in hand
    const swing = isPlayer ? (u.slashAnim > 0 ? -0.95 : 0.25) : (u.swingAnim > 0 ? -0.8 : 0.15);
    ctx.save();
    ctx.translate(8, -24);
    ctx.rotate(swing);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    const weapon = isPlayer ? 'katana' : u.weapon;
    if (weapon === 'spear') {
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(-2, -28, 4, 46);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(-3.5, -28);
      ctx.lineTo(0, -42);
      ctx.lineTo(3.5, -28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (weapon === 'bow') {
      ctx.strokeStyle = '#6b4226';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(2, -6, 18, -1.2, 1.2);
      ctx.stroke();
    } else if (weapon === 'talisman') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-2, -16, 10, 14);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-2, -16, 10, 14);
    } else {
      // Katana blade
      ctx.fillStyle = isPlayer && world.stats.harmony.mode === 'unified' ? '#bae6fd' : '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(1.5, -28);
      ctx.lineTo(4.5, -24);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-4, -2, 9, 3);
    }
    ctx.restore();
    ctx.restore();

    // Status indicators above allies (fear / rescue / inspired)
    if (!isPlayer) {
      if (u.needsRescue) {
        ctx.fillStyle = '#fb7185';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('救!', x, y - 64 - Math.sin(world.time * 8) * 3);
      } else if (u.fearTimer > 0) {
        ctx.fillStyle = '#c4b5fd';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('怯', x, y - 60);
      } else if (u.isOfficer || (u.isPeer && (u.survived >= 3 || u.id === 'peer_genta' || u.id === 'peer_sayo'))) {
        ctx.fillStyle = u.isOfficer ? '#fde68a' : 'rgba(255,255,255,0.88)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.82)';
        ctx.lineWidth = 2.5;
        const lbl = u.epithet ? `${u.epithet}${u.name}` : u.name;
        ctx.strokeText(lbl, x, y - 62);
        ctx.fillText(lbl, x, y - 62);
      }
      if (u.hp < u.maxHp) {
        const bw = u.isOfficer ? 32 : 22;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(x - bw / 2, y - 56, bw, 3.5);
        ctx.fillStyle = u.isDirectPeer ? '#38bdf8' : '#4ade80';
        ctx.fillRect(x - bw / 2, y - 56, bw * (u.hp / u.maxHp), 3.5);
      }
    }
  }

  drawEnemy(ctx, e, time) {
    const x = e.x;
    const y = e.y;
    const dir = e.facingX >= 0 ? 1 : -1;
    const bob = e.brokenTimer > 0 ? 0 : Math.abs(Math.sin(e.walkPhase)) * (e.isBoss ? 5 : 3.2);
    const flash = e.hurtFlash > 0;

    this.drawGroundShadow(ctx, x, y, e.radius * 1.15, e.isBoss ? 0.48 : 0.36);

    // 霊障 (spirit ward) oblique white-violet ring
    if (e.isYokai && e.ward > 0) {
      ctx.save();
      ctx.translate(x, y + 1);
      ctx.scale(1, GROUND_SQUASH);
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = e.isBoss ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 9 + Math.sin(time * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 14, time * 2, time * 2 + Math.PI * 1.1);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y - bob);
    ctx.scale(dir, 1);
    ctx.strokeStyle = INK;
    ctx.lineWidth = e.isBoss ? 3.2 : 2.2;

    if (e.typeId === 'gaki') {
      // Hunched gaunt pale-violet hungry ghost
      ctx.fillStyle = flash ? '#fff' : '#6c5a8a';
      ctx.beginPath();
      ctx.ellipse(-2, -18, 12, 14, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Rib lines
      if (!flash) {
        ctx.strokeStyle = '#2d1b4e';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-6, -21); ctx.lineTo(2, -19);
        ctx.moveTo(-7, -16); ctx.lineTo(1, -14);
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
      }
      // Head + glowing eyes
      ctx.fillStyle = flash ? '#fff' : '#8069a3';
      ctx.beginPath();
      ctx.arc(8, -28, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(10, -30, 3, 2.5);
    } else if (e.typeId === 'tsuchigumo') {
      // Animated 8-leg spider yokai with red oni face pattern
      const legWave = Math.sin(time * 12 + x) * 4;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      for (let i = -1; i <= 1; i++) {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(i * 6, -12);
          ctx.lineTo(side * 22, -22 + i * 5 + legWave * side * (i === 0 ? -1 : 1));
          ctx.lineTo(side * 30, 2 + i * 4);
          ctx.stroke();
        }
      }
      ctx.fillStyle = flash ? '#fff' : '#1f1633';
      ctx.beginPath();
      ctx.ellipse(-4, -18, 20, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Red demon face pattern
      if (!flash) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(-8, -20, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(8, -22, 3, 3);
      }
    } else if (e.typeId === 'kitsune') {
      // White fox with waving tails
      for (let t = -1; t <= 1; t++) {
        const tw = Math.sin(time * 7 + t * 1.4) * 5;
        ctx.fillStyle = flash ? '#fff' : '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(-6, -16);
        ctx.quadraticCurveTo(-24, -24 + t * 10 + tw, -30, -34 + t * 12 + tw);
        ctx.quadraticCurveTo(-18, -32 + t * 6, -6, -20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = flash ? '#fff' : '#f1f5f9';
      ctx.beginPath();
      ctx.ellipse(0, -19, 12, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Fox ears & crimson markings
      ctx.beginPath();
      ctx.moveTo(2, -32); ctx.lineTo(4, -44); ctx.lineTo(9, -31);
      ctx.moveTo(-4, -31); ctx.lineTo(-4, -42); ctx.lineTo(1, -31);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(4, -28, 5, 2.5);
    } else if (e.typeId === 'ghost_samurai') {
      // Floating shattered armor with ghostly wisps
      ctx.fillStyle = flash ? '#fff' : 'rgba(49, 46, 129, 0.88)';
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(-11, -36);
      ctx.lineTo(11, -36);
      ctx.lineTo(14, 0);
      ctx.lineTo(6, -6);
      ctx.lineTo(0, 2);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Helmet + cyan spirit eyes
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.arc(0, -42, 10, Math.PI, 0);
      ctx.lineTo(11, -39);
      ctx.lineTo(-11, -39);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(3, -41, 4, 2.5);
      // Katana
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(9, -48, 3.5, 32);
    } else if (e.typeId === 'oni_minor' || e.typeId === 'dai_oni' || e.typeId === 'boss_yokai') {
      const s = e.typeId === 'boss_yokai' ? 1.85 : e.typeId === 'dai_oni' ? 1.45 : 1.0;
      ctx.scale(s, s);
      // Boss miasma halo
      if (e.isBoss) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createRadialGradient(0, -34, 6, 0, -34, 46);
        hg.addColorStop(0, 'rgba(225, 29, 72, 0.35)');
        hg.addColorStop(1, 'rgba(139, 44, 208, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, -34, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Tiger-stripe loincloth + muscular red/obsidian body
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-13, -18, 26, 12);
      ctx.strokeRect(-13, -18, 26, 12);
      ctx.fillStyle = flash ? '#fff' : e.color;
      ctx.beginPath();
      ctx.roundRect(-16, -42, 32, 28, 7);
      ctx.fill();
      ctx.stroke();
      // Skull/bead necklace for boss
      if (e.isBoss && !flash) {
        ctx.fillStyle = '#f1f5f9';
        for (let b = -2; b <= 2; b++) {
          ctx.beginPath();
          ctx.arc(b * 6, -34 + Math.abs(b) * 1.4, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      // Head + horns
      ctx.fillStyle = flash ? '#fff' : e.color;
      ctx.beginPath();
      ctx.arc(0, -49, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath();
      ctx.moveTo(-7, -56); ctx.lineTo(-12, -70); ctx.lineTo(-2, -59);
      ctx.moveTo(7, -56); ctx.lineTo(12, -70); ctx.lineTo(2, -59);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Eyes
      ctx.fillStyle = '#fde047';
      ctx.fillRect(2, -51, 4, 3);
      // Heavy iron club / halberd
      ctx.save();
      ctx.translate(15, -28);
      ctx.rotate(e.swingAnim > 0 ? -0.9 : 0.25);
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(-4, -34, 8, 38);
      ctx.strokeRect(-4, -34, 8, 38);
      ctx.restore();
    } else {
      // Human Kurogane soldiers (ashigaru, spearman, archer, samurai_captain)
      const s = e.isBoss ? 1.45 : 1.0;
      ctx.scale(s, s);
      // Red-diamond Kurogane sashimono banner
      const wave = Math.sin(time * 5.8 + x * 0.04) * 3.5;
      ctx.beginPath();
      ctx.moveTo(-8, -16);
      ctx.lineTo(-10, -52);
      ctx.stroke();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.moveTo(-10, -51);
      ctx.lineTo(-23 + wave, -48);
      ctx.lineTo(-22 + wave * 0.6, -29);
      ctx.lineTo(-10, -31);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-16 + wave * 0.4, -44);
      ctx.lineTo(-13 + wave * 0.4, -39);
      ctx.lineTo(-16 + wave * 0.4, -34);
      ctx.lineTo(-19 + wave * 0.4, -39);
      ctx.closePath();
      ctx.fill();

      // Legs / hakama for Kurogane soldiers
      const legSwing = Math.sin(e.walkPhase) * 4.2;
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.moveTo(-8, -14); ctx.lineTo(-9 + legSwing * 0.3, 0); ctx.lineTo(-2 + legSwing * 0.3, 0); ctx.lineTo(-1, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1, -14); ctx.lineTo(2 - legSwing * 0.3, 0); ctx.lineTo(9 - legSwing * 0.3, 0); ctx.lineTo(8, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Body
      ctx.fillStyle = flash ? '#fff' : e.color;
      ctx.beginPath();
      ctx.moveTo(-13, -12);
      ctx.lineTo(-10, -34);
      ctx.lineTo(10, -34);
      ctx.lineTo(13, -12);
      ctx.quadraticCurveTo(0, -10, -13, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : e.trim;
      ctx.fillRect(-11, -24, 22, 3.5);

      // Head + Jingasa / Kabuto
      ctx.fillStyle = flash ? '#fff' : '#d6b49c';
      ctx.beginPath();
      ctx.arc(0, -40, 7.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#27272a';
      if (e.isBoss) {
        ctx.beginPath();
        ctx.arc(0, -43, 10, Math.PI, 0);
        ctx.lineTo(12, -40);
        ctx.lineTo(-12, -40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-2, -47); ctx.lineTo(-10, -58);
        ctx.moveTo(2, -47); ctx.lineTo(10, -58);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(-14, -41);
        ctx.lineTo(0, -51);
        ctx.lineTo(14, -41);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Weapon
      ctx.fillStyle = '#cbd5e1';
      ctx.save();
      ctx.translate(9, -23);
      ctx.rotate(e.swingAnim > 0 ? -0.9 : 0.2);
      if (e.weapon === 'spear') ctx.fillRect(-1.5, -38, 3, 44);
      else if (e.weapon === 'bow') {
        ctx.strokeStyle = '#7c2d12';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(2, -6, 15, -1.2, 1.2);
        ctx.stroke();
      } else {
        ctx.fillRect(-2, -26, 4, 28);
      }
      ctx.restore();
    }
    ctx.restore();

    // Break stun marker
    if (e.brokenTimer > 0) {
      ctx.fillStyle = '#67e8f9';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('破', x, y - e.radius * 2.2 - 18);
    }

    // HP & Ward bars above non-full enemies (always on bosses)
    if (e.isBoss || e.hp < e.maxHp || e.ward < e.maxWard) {
      const bw = e.isBoss ? 72 : 30;
      const barY = y - (e.isBoss ? e.radius * 2.45 + 24 : e.radius * 2 + 22);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(x - bw / 2, barY, bw, e.isBoss ? 7 : 4);
      ctx.fillStyle = e.isYokai ? '#c026d3' : '#ef4444';
      ctx.fillRect(x - bw / 2, barY, bw * Math.max(0, e.hp / e.maxHp), e.isBoss ? 7 : 4);
      if (e.maxWard > 0 && e.ward > 0) {
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(x - bw / 2, barY - 4, bw * Math.max(0, e.ward / e.maxWard), 3);
      }
    }
  }

  drawSlashes(ctx, world) {
    for (const s of world.slashes) {
      const t = s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x, s.y - 12);
      ctx.scale(1, GROUND_SQUASH + 0.14);
      ctx.rotate(s.angle);
      // Outer sumi brush stroke
      ctx.strokeStyle = s.unified ? `rgba(56, 189, 248, ${t * 0.85})` : `rgba(20, 16, 18, ${t * 0.72})`;
      ctx.lineWidth = (s.step === 2 ? 24 : 16) * t;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.82, -s.arc * 0.5, s.arc * 0.5);
      ctx.stroke();

      // Inner crisp white blade glint
      ctx.strokeStyle = `rgba(255, 250, 240, ${t * 0.95})`;
      ctx.lineWidth = (s.step === 2 ? 10 : 6.5) * t;
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.84, -s.arc * 0.45, s.arc * 0.45);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawBarriers(ctx, world) {
    for (const b of world.barriers) {
      const t = b.life / b.maxLife;
      const rad = b.radius * (1.08 - t * 0.16);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(1, GROUND_SQUASH);
      ctx.globalAlpha = t;
      ctx.rotate((1 - t) * 1.4);

      // Glow fill
      const g = ctx.createRadialGradient(0, 0, 8, 0, 0, rad);
      g.addColorStop(0, b.unified ? 'rgba(56, 189, 248, 0.35)' : 'rgba(125, 211, 252, 0.28)');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      // Outer ring + inner pentagram (seimei kikyo!)
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = b.unified ? '#fbbf24' : '#38bdf8';
      ctx.lineWidth = 3;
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
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.fillStyle = tg.isYokai ? 'rgba(192, 132, 252, 0.34)' : 'rgba(239, 68, 68, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, tg.radius * progress, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawProjectiles(ctx, world) {
    for (const pr of world.projectiles) {
      const ang = Math.atan2(pr.vy, pr.vx);
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(ang);
      if (pr.kind === 'talisman') {
        // Glowing paper ofuda
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-9, -5.5, 18, 11);
        ctx.strokeRect(-9, -5.5, 18, 11);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-4, -2, 8, 4);
      } else if (pr.kind === 'foxfire') {
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(2, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Arrow
        ctx.strokeStyle = pr.team === 'ally' ? '#fde68a' : '#f87171';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawParticles(ctx, world) {
    for (const pt of world.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - (pt.z || 0), pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawAmbient(ctx, world) {
    for (const am of world.ambient) {
      if (am.kind === 'mist') {
        ctx.fillStyle = this.palette.mistColor;
        ctx.beginPath();
        ctx.ellipse(am.x, am.y, am.size, am.size * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (am.kind === 'hitodama') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(103, 232, 249, 0.55)';
        ctx.beginPath();
        ctx.arc(am.x, am.y - 30 + Math.sin(am.phase) * 8, am.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (am.kind === 'ember') {
        ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
        ctx.beginPath();
        ctx.arc(am.x, am.y - 20, am.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Autumn leaf / sakura petal
        ctx.save();
        ctx.translate(am.x, am.y);
        ctx.rotate(am.phase);
        ctx.fillStyle = world.stage.theme === 'daylight' ? '#d95b43' : '#cbd5e1';
        ctx.beginPath();
        ctx.ellipse(0, 0, am.size, am.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  drawPopups(ctx, world) {
    ctx.textAlign = 'center';
    for (const pop of world.popups) {
      const a = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.font = `900 ${pop.size}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
      ctx.strokeStyle = 'rgba(12, 8, 12, 0.9)';
      ctx.lineWidth = 3.5;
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
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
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

    // Rifts
    mc.fillStyle = '#d8b4fe';
    for (const r of world.rifts) {
      if (!r.alive) continue;
      mc.fillRect(r.x * sx - 3, r.y * sy - 3, 6, 6);
    }

    // Allies
    for (const a of world.allies) {
      if (!a.alive) continue;
      mc.fillStyle = a.needsRescue ? '#fb7185' : a.isOfficer ? '#fbbf24' : a.isPeer ? '#38bdf8' : '#60a5fa';
      mc.fillRect(a.x * sx - 1.5, a.y * sy - 1.5, 3, 3);
    }

    // Enemies
    for (const e of world.enemies) {
      if (!e.alive) continue;
      mc.fillStyle = e.isBoss ? '#fbbf24' : e.isYokai ? '#c084fc' : '#ef4444';
      const sz = e.isBoss ? 5 : 2.6;
      mc.fillRect(e.x * sx - sz / 2, e.y * sy - sz / 2, sz, sz);
    }

    // Player
    mc.fillStyle = '#ffffff';
    mc.beginPath();
    mc.arc(world.player.x * sx, world.player.y * sy, 3.2, 0, Math.PI * 2);
    mc.fill();
  }
}
