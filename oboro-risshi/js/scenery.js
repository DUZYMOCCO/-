/** 戦場の絵と動く層。地形・通行判定の座標はすべて stage から受け取る。 */
import { MAP_WIDTH as W, MAP_HEIGHT as H } from './data.js?v=89';

const THEMES = {
  daylight:     { ink: '#0b201c', haze: '#d6ef98', light: '#ffdf76', mote: '#ffd76d', mist: 0.12, speed: 12 },
  fog_river:    { ink: '#071e28', haze: '#97ffec', light: '#8beadd', mote: '#f3d787', mist: 0.36, speed: 26 },
  night_temple: { ink: '#060f25', haze: '#599ddf', light: '#53ccff', mote: '#fbbd49', mist: 0.24, speed: 10 },
  crimson_pass: { ink: '#210e17', haze: '#e03b2a', light: '#ff7635', mote: '#ff471b', mist: 0.22, speed: 32 },
  hyakki_gate:  { ink: '#10091e', haze: '#9855ea', light: '#e46aff', mote: '#ffbc5f', mist: 0.26, speed: 17 },
};

// Leave room for eaves and dense woods beyond the walkable ground.
const PX = 160, PY = 240;
const AW = W + PX * 2, AH = H + PY * 2;
const TAU = Math.PI * 2;
const sin = Math.sin;
const wrap = (v, limit) => v - Math.floor(v / limit) * limit;
const loaded = img => img?.complete && img.naturalWidth > 0;

function picture(name) {
  const img = new Image();
  img.decoding = 'async';
  img.src = new URL('../assets/scenery/' + name + '.webp?v=53', import.meta.url).href;
  return img;
}

function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}

function bloom(ctx, x, y, radius, color, alpha, aspect = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, aspect);
  ctx.globalAlpha *= alpha;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  g.addColorStop(0, color);
  g.addColorStop(0.4, color + '66');
  g.addColorStop(1, color + '00');
  ctx.fillStyle = g;
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  ctx.restore();
}

// One feathered, irregular ink wash shared by the drifting fog layers.
function mistBrush(color) {
  const c = surface(384, 96);
  for (let i = 0; i < 42; i++) {
    const t = (i + 0.5) / 42;
    bloom(c, 52 + t * 280, 50 + sin(t * 11) * 11 + sin(i * 8) * 7,
      36 + sin(i * 13) * 14, color, 0.32 * sin(t * Math.PI), 0.24 + 0.16 * sin(i * 4));
  }
  return c.canvas;
}

// Source rectangles in the transparent 1254² landmark sheet. Heights in world units.
const LANDMARKS = {
  pine:          [0, 0, 627, 619, 182],
  torii_post:    [714, 15, 468, 600, 149],
  temple_pillar: [164, 633, 294, 613, 135],
  lantern:       [745, 636, 390, 609, 98],
};

export class Scenery {
  constructor() {
    this.landmarks = picture('landmarks');
    this.branches = picture('branches');
    this.theme = 'daylight';
    this.art = picture(this.theme);
    this.palette = THEMES[this.theme];
    this.fog = mistBrush(this.palette.haze);
  }

  select(stage) {
    if (this.stage === stage) return;
    this.stage = stage;
    if (this.theme !== stage.theme) {
      this.theme = stage.theme;
      this.art = picture(this.theme);
      this.palette = THEMES[this.theme] || THEMES.daylight;
      this.fog = mistBrush(this.palette.haze);
    }
    this.stream = stage.river ? picture('stream') : null;
    this.bridge = stage.river ? picture('bridge') : null;
    this.banks = null;
  }

  get ready() {
    return loaded(this.art) && loaded(this.landmarks) && loaded(this.branches) &&
      (!this.stage?.river || (loaded(this.stream) && loaded(this.bridge)));
  }

  drawGround(ctx, world, halfW, halfH, fallback) {
    const { camX, camY, time } = world;
    const p = this.palette;
    if (loaded(this.art)) {
      // Keep the temple walls beyond the play area. Bring wildflower banks
      // closer to the road on the open stages, extending only the outer fringe.
      if (['daylight', 'fog_river', 'crimson_pass'].includes(this.theme)) {
        const { naturalWidth: w, naturalHeight: h } = this.art;
        const margin = 90;
        ctx.drawImage(this.art, 0, 0, w, margin, -PX, -PY, AW, PY + 42);
        ctx.drawImage(this.art, 0, margin, w, h - margin * 2, -PX, 41, AW, H - 82);
        ctx.drawImage(this.art, 0, h - margin, w, margin, -PX, H - 42, AW, PY + 42);
      } else {
        ctx.drawImage(this.art, -PX, -PY, AW, AH);
      }
    } else if (fallback) {
      ctx.fillStyle = ctx.createPattern(fallback, 'repeat');
      ctx.fillRect(-PX, -PY, AW, AH);
    }
    if (this.stage.river) this.drawRiver(ctx, world, halfW, halfH);
    if (this.theme === 'crimson_pass') {
      const dusk = ctx.createLinearGradient(0, 0, 0, H);
      dusk.addColorStop(0, '#db061627');
      dusk.addColorStop(0.36, '#68002947');
      dusk.addColorStop(0.56, '#40123427');
      dusk.addColorStop(0.8, '#9a001538');
      dusk.addColorStop(1, '#e92c0b15');
      ctx.fillStyle = dusk;
      ctx.fillRect(-PX, -PY, AW, AH);
    }
    // Brush the playable boundary into dark ink instead of cutting the painting off.
    const edge = (x, y, dx, dy) => {
      const g = ctx.createLinearGradient(x, y, x + dx, y + dy);
      g.addColorStop(0, p.ink);
      g.addColorStop(0.58, p.ink + '55');
      g.addColorStop(1, p.ink + '00');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, dx || AW, dy || AH);
    };
    if (camX - halfW < 120) edge(-PX, -PY, PX + 120, 0);
    if (camX + halfW > W - 120) edge(W + PX, -PY, -PX - 120, 0);
    if (camY - halfH < 150) edge(-PX, -PY, 0, PY + 150);
    if (camY + halfH > H - 150) edge(-PX, H + PY, 0, -PY - 150);

    if (this.theme !== 'daylight' && this.theme !== 'fog_river') return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // The night field replaces the daytime canopy wash.
    for (let i = 0; i < 12; i++) {
      const x = 110 + (i * 629) % W + 45 * sin(time * 0.55 + i * 2);
      const y = 180 + (i * 431) % 1380 + 26 * sin(time * 0.78 + i);
      if (Math.abs(x - camX) > halfW + 240 || Math.abs(y - camY) > halfH + 120) continue;
      bloom(ctx, x, y, 190 + 45 * sin(i * 5), p.light, 0.11 + 0.075 * sin(time * 1.1 + i), 0.49);
    }
    ctx.restore();
  }

  makeBanks(r) {
    const width = r.xMax - r.xMin + 144;
    const c = surface(width, AH);
    // Hide the joins under the bridge decks; alternate the banks.
    const cuts = [-PY, ...r.bridges.map(b => (b.yMin + b.yMax) / 2), H + PY];
    for (let i = 1; i < cuts.length; i++) {
      c.save();
      if (i % 2 === 0) { c.translate(width, 0); c.scale(-1, 1); }
      c.drawImage(this.stream, 0, cuts[i - 1] + PY, width, cuts[i] - cuts[i - 1]);
      c.restore();
    }
    const mask = c.createLinearGradient(0, 0, width, 0);
    mask.addColorStop(0, 'transparent');
    mask.addColorStop(0.18, '#000');
    mask.addColorStop(0.82, '#000');
    mask.addColorStop(1, 'transparent');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = mask;
    c.fillRect(0, 0, width, AH);
    return c.canvas;
  }

  drawRiver(ctx, world, halfW, halfH) {
    const r = this.stage.river;
    const { camX, camY, time: t } = world;
    if (camX + halfW < r.xMin - 72 || camX - halfW > r.xMax + 72) return;
    const w = r.xMax - r.xMin;
    const y0 = Math.max(-PY, Math.floor((camY - halfH) / 5) * 5);
    const end = Math.min(H + PY, camY + halfH);
    if (loaded(this.stream)) {
      this.banks ??= this.makeBanks(r);
      ctx.drawImage(this.banks, r.xMin - 72, -PY);
      // Raster scroll in world space. The unwarped base fills subpixel seams.
      for (let y = y0; y < end; y += 5) {
        if (r.bridges.some(b => y >= b.yMin && y + 5 <= b.yMax)) continue;
        const dx = 3.3 * sin(y * 0.08 - t * 3.4) + 1.8 * sin(y * 0.21 + t * 2.6);
        const dy = 3 * sin(y * 0.051 - t * 2.1);
        ctx.drawImage(this.banks, 72 + dx, y + PY + dy, w, 5.6, r.xMin, y, w, 5.6);
      }
    } else {
      ctx.fillStyle = '#07696d';
      ctx.fillRect(r.xMin, -PY, w, AH);
    }
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#e1fff5';
    for (let i = 0; i < 76; i++) {
      const y = wrap(i * 239 + t * (26 + i % 7 * 3), AH) - PY;
      if (y < y0 || y > end || r.bridges.some(b => y >= b.yMin - 4 && y <= b.yMax + 4)) continue;
      const x = r.xMin + 22 + (i * 73) % (w - 44) + 6 * sin(y * 0.06);
      const phase = t * 2.8 + i * 45;
      ctx.globalAlpha = 0.6 * sin(phase) ** 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + 5 * sin(phase), 2.4, 0, 0.2, 2.9);
      ctx.stroke();
    }
    ctx.restore();
    for (const b of r.bridges) {
      const h = b.yMax - b.yMin;
      const left = r.xMin - 52;
      ctx.fillStyle = '#07152591';
      ctx.fillRect(left + 5, b.yMin + 12, w + 94, h + 9);
      if (loaded(this.bridge)) {
        ctx.drawImage(this.bridge, left, b.yMin - h * 0.125, w + 104, h * 1.25);
      } else {
        ctx.fillStyle = '#92644a';
        ctx.fillRect(left, b.yMin, w + 104, h);
      }
    }
  }

  drawLandmark(ctx, pil, world, lighting, shadow = false) {
    if (!loaded(this.landmarks) || !LANDMARKS[pil.kind]) return false;
    const [sx, sy, sw, sh, h] = LANDMARKS[pil.kind];
    const k = this.landmarks.naturalWidth / 1254;
    const w = h * sw / sh;
    const { x, y, kind } = pil;
    const frame = [sx * k, sy * k, sw * k, sh * k];
    if (shadow) {
      lighting.cast(ctx, pil, this.landmarks, w, h, 9, frame);
      return true;
    }
    const t = world.time;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'pine') {
      if (x > W / 2) ctx.scale(-1, 1);
      ctx.transform(1, 0, 0.018 * sin(t * 1.7 + x) + 0.007 * sin(t * 3.6), 1, 0, 0);
    }
    const hero = world.player;
    if (Math.abs(hero.x - x) < w * 0.5 + 18 && hero.y < y && hero.y > y - h - 10) ctx.globalAlpha = 0.45;
    lighting.drawSurface(ctx, pil, this.landmarks, -w / 2, 9 - h, w, h, frame, kind === 'pine' && x > W / 2);
    if (kind === 'lantern' && !lighting.night) {
      ctx.globalCompositeOperation = 'lighter';
      bloom(ctx, 0, -52, 107, '#ff8524', 0.32 + 0.07 * sin(t * 5 + x) + 0.055 * sin(t * 11 + y));
    }
    ctx.restore();
    if (lighting.night) lighting.fixture(ctx, pil);
    return true;
  }

  drawAtmosphere(ctx, { time: t, camX, camY }, width, height, scale) {
    const p = this.palette;
    ctx.save();
    // Dappled shafts with feathered edges.
    if (this.theme === 'daylight' || this.theme === 'night_temple') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.transform(1, 0, -0.48, 1, 0, 0);
      for (let i = 0; i < 5; i++) {
        const x = width * (i * 0.32 + 0.17) + 36 * sin(t * 0.43 + i) - (camX - W / 2) * scale * 0.1;
        const r = i % 2 ? 39 : 88;
        const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
        g.addColorStop(0, p.light + '00');
        g.addColorStop(0.48, p.light + '22');
        g.addColorStop(1, p.light + '00');
        ctx.fillStyle = g;
        ctx.globalAlpha = (this.theme === 'daylight' ? 1 : 0.48) * (0.54 + 0.24 * sin(t * 0.85 + i * 4));
        ctx.fillRect(x - r, 0, 2 * r, height);
      }
      ctx.restore();
    }
    // Two depths. Wind and camera motion both contribute to the drift.
    for (let i = 0; i < 9; i++) {
      const depth = i % 2 ? 0.64 : 1.18;
      const span = (430 + i % 3 * 140) * scale;
      const x = wrap(i * 457 - (camX * scale + t * p.speed) * depth, width + span) - span;
      const y = wrap(i * 339 - camY * scale * depth + 17 * sin(t * 0.65 + i), height + span / 4) - span / 4;
      ctx.globalAlpha = p.mist * (0.78 + 0.21 * sin(t + i * 4));
      if (i % 3) {
        if (x + span < -2 || x > width + 2 || y + span / 4 < -2 || y > height + 2) continue;
        ctx.drawImage(this.fog, x, y, span, span / 4);
      } else {
        // Keep the same shear and overlap; skip only fully clipped ribbons.
        const stripH = span / 64 + 0.3, shear = 0.043 * span;
        if (x + span + shear < -2 || x - shear > width + 2) continue;
        for (let row = 0; row < 96; row += 6) {
          const rowY = y + row * span / 384;
          if (rowY + stripH < -2 || rowY > height + 2) continue;
          const shift = shear * sin(row * 0.09 + t * 1.2 + i);
          if (x+shift+span < -2 || x+shift > width+2) continue;
          ctx.drawImage(this.fog, 0, row, 384, 6, x + shift, rowY, span, stripH);
        }
      }
    }
    if (loaded(this.branches)) {
      const cell = { daylight: 0, fog_river: 0, night_temple: 2, crimson_pass: 1, hyakki_gate: 3 }[this.theme];
      const sw = this.branches.naturalWidth / 2, sh = this.branches.naturalHeight / 2;
      const size = Math.min(width * 0.53, height * 0.5, 370);
      for (let i = 0; i < 2; i++) {
        const angle = t * 1.15 + i * 4;
        const drift = 0.09 * sin(camX * 0.005 + i * 2) + 0.028 * sin(angle);
        ctx.save();
        const bottom = i && this.theme !== 'hyakki_gate';
        ctx.translate(i ? width : 0, bottom ? height : 0);
        ctx.scale(i ? -1 : 1, bottom ? -1 : 1);
        ctx.translate(-size * (0.3 + drift + i * 0.13), -size * (0.11 + 0.08 * sin(camY * 0.006 + i)));
        ctx.rotate(0.09 * sin(angle) + 0.022 * sin(2.4 * angle));
        ctx.globalAlpha = (i ? 0.76 : 0.9) * (this.theme === 'daylight' || this.theme === 'fog_river' ? 1 : 0.54);
        ctx.drawImage(this.branches, (cell % 2) * sw, Math.floor(cell / 2) * sh, sw, sh, 0, 0, size, size * sh / sw);
        ctx.restore();
      }
    }
    const maple = this.theme === 'crimson_pass';
    const gold = this.theme === 'night_temple';
    const rising = this.theme === 'hyakki_gate';
    const count = Math.min(54, Math.ceil(width * height / 14000));
    for (let i = 0; i < count; i++) {
      const depth = 0.75 + (i % 5) * 0.16;
      const phase = t * (1.15 + (i % 3) * 0.45) + i * 17;
      const x = wrap(i * 157 - (camX * scale + t * p.speed) * depth + 24 * sin(phase), width + 32) - 16;
      const y = wrap(i * 283 - (camY * scale + t * (rising ? 29 : -21)) * depth + 10 * sin(phase * 1.3), height + 32) - 16;
      const size = (i % 3 === 1 ? 5 : 2.5) * depth;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(phase * 0.9);
      ctx.scale(size, size * (0.25 + 0.75 * Math.abs(sin(phase))));
      ctx.globalAlpha = 0.6 + 0.26 * sin(phase);
      ctx.fillStyle = p.mote;
      ctx.beginPath();
      if (maple) {
        ctx.moveTo(0, 0.4);
        for (let j = 0; j < 9; j++) {
          const a = (j - 4) * 0.51;
          const r = j % 2 ? 0.4 : 1.5 - Math.abs(j - 4) * 0.14;
          ctx.lineTo(r * sin(a), -r * Math.cos(a));
        }
      } else if (gold) {
        ctx.moveTo(0, 0.55);
        ctx.arc(0, 0.55, 1.43, -2.46, -0.68);
      } else {
        ctx.ellipse(0, 0, 1, rising ? 0.35 : 0.58, 0, 0, TAU);
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
