/** Canvas 2D night lighting. The low-resolution field affects the ground only.
 * Transparent surfaces are lit in their own alpha masks, before UI and hit flashes. */
import { NIGHTS, collectLights, sampleLights } from './night-lights.js?v=53';

const sin = Math.sin;
function buffer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  return c.getContext('2d');
}

// Small reusable alpha masks avoid constructing and evaluating many large
// radial gradients every night frame. The cache is shared by the two fields.
const haloBrushes = new Map();
function halo(ctx, x, y, r, color, alpha, ratio = 1) {
  let brush = haloBrushes.get(color);
  if (!brush) {
    if (haloBrushes.size >= 24) haloBrushes.delete(haloBrushes.keys().next().value);
    const c = buffer(96, 96);
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, color);
    g.addColorStop(0.27, color + 'a0');
    g.addColorStop(0.6, color + '3c');
    g.addColorStop(1, color + '00');
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
    brush = c.canvas;
    haloBrushes.set(color, brush);
  }
  const opacity = ctx.globalAlpha;
  ctx.globalAlpha = opacity * Math.min(1, alpha);
  ctx.drawImage(brush, x-r, y-r*ratio, 2*r, 2*r*ratio);
  ctx.globalAlpha = opacity;
}

// Build a lit silhouette once per sprite, hue and side. The displaced alpha
// copy leaves a narrow rim along hair, blade, clothing and irregular edges.
function shadeSprite(base, hue, side) {
  const { width: w, height: h } = base;
  const c = buffer(w, h);
  c.drawImage(base, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  c.drawImage(base, -side * w * 0.038, h * 0.024);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = hue;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'destination-over';
  c.drawImage(base, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  const dark = side === 0;
  const g = dark ? c.createLinearGradient(0, 0, 0, h)
    : c.createLinearGradient(side > 0 ? w : 0, 0, side > 0 ? 0 : w, h * 0.3);
  g.addColorStop(0, dark ? '#19336379' : hue + '98');
  g.addColorStop(0.48, dark ? '#0b19479c' : hue + '26');
  g.addColorStop(1, dark ? '#040922cb' : '#0b113c87');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  return c.canvas;
}

function material(image, frame) {
  const [x, y, w, h] = frame;
  const ratio = Math.min(1, 256 / Math.max(w, h));
  const c = buffer(w * ratio, h * ratio);
  c.drawImage(image, x, y, w, h, 0, 0, c.canvas.width, c.canvas.height);
  const mask = buffer(c.canvas.width, c.canvas.height);
  mask.drawImage(c.canvas, 0, 0);
  mask.globalCompositeOperation = 'source-in';
  mask.fillStyle = '#03051a';
  mask.fillRect(0, 0, c.canvas.width, c.canvas.height);
  return { base: c.canvas, shadow: mask.canvas, dark: shadeSprite(c.canvas, '#8cbbef', 0), tints: new Map() };
}

export class NightArt {
  constructor() {
    this.materials = new WeakMap();
    this.lights = [];
    this.field = buffer(1, 1);
    this.glow = buffer(1, 1);
    this.composites = new Map();
    this.nextMaterial = 0;
  }

  begin(world, halfW, halfH) {
    if (this.stage !== world.stage || world.time < this.time) this.fieldMarker = null;
    this.stage = world.stage;
    this.night = NIGHTS[world.stage.theme];
    this.time = world.time;
    this.lights = collectLights(world, halfW, halfH);
    this.samples = new WeakMap();
    this.compositeBudget = 3;
    this.active = !!this.night || !!this.lights.length;
    this.x = world.camX - halfW;
    this.y = world.camY - halfH;
    this.w = 2 * halfW;
    this.h = 2 * halfH;
  }

  sample(obj) {
    let value = this.samples.get(obj);
    if (!value) {
      value = sampleLights(this.lights, obj);
      this.samples.set(obj, value);
    }
    return value;
  }

  surface(image, frame) {
    let frames = this.materials.get(image);
    if (!frames) { frames = new Map(); this.materials.set(image, frames); }
    const key = frame ? frame.join(',') : 'full';
    if (!frames.has(key)) frames.set(key, { ...material(image, frame || [0, 0, image.width, image.height]), id: this.nextMaterial++ });
    return frames.get(key);
  }

  drawSurface(ctx, obj, img, x, y, w, h, frame = null, flipped = false) {
    if (!this.active || obj.receiveLight === false) {
      if (frame) ctx.drawImage(img, ...frame, x, y, w, h);
      else ctx.drawImage(img, x, y, w, h);
      return;
    }
    const m = this.surface(img, frame);
    const { first, second, a, b } = this.sample(obj);
    const opacity = ctx.globalAlpha;
    const base = this.night ? m.dark : m.base;
    const passes = [];
    const layer = (light, side, intensity) => {
      const level = Math.round(Math.min(1,intensity) * 12);
      if (level > 0) passes.push([light.color, side, level]);
    };
    const illuminate = (light, intensity) => {
      if (!light || intensity < 0.012) return;
      const direction = light.diffuse ? -1 : Math.max(-1, Math.min(1, (light.x - obj.x) / 43));
      const right = intensity * (0.5 + 0.5 * direction * (flipped ? -1 : 1));
      if (right < 1) layer(light, -1, (intensity - right) / (1 - right));
      layer(light, 1, right);
    };
    const exposure = Math.min(1, a + b * 0.6);
    const mix = b > 0 ? exposure * b / (a + b) : 0;
    illuminate(first, (exposure - mix) / (1 - mix));
    illuminate(second, mix);

    // An ordered, quantized source-over composite is equivalent to painting the
    // same passes separately. Cache only opaque sprites (landmark fade uses its
    // original per-pass opacity). Bound both pool memory and cold build work.
    const key = passes.length && opacity === 1 ? [m.id, this.night ? 1 : 0, ...passes.flat()].join(':') : '';
    const paint = (target, dx, dy, dw, dh) => {
      target.drawImage(base, dx, dy, dw, dh);
      for (const [color, side, level] of passes) {
        const id = color + side;
        if (!m.tints.has(id)) {
          if (m.tints.size >= 18) m.tints.delete(m.tints.keys().next().value);
          m.tints.set(id, shadeSprite(m.base, color, side));
        }
        target.globalAlpha = opacity * level / 12;
        target.drawImage(m.tints.get(id), dx, dy, dw, dh);
      }
      target.globalAlpha = opacity;
    };
    let composite = key && this.composites.get(key);
    if (!composite && key && this.compositeBudget > 0) {
      this.compositeBudget--;
      const c = buffer(base.width, base.height);
      paint(c, 0, 0, base.width, base.height);
      if (this.composites.size >= 96) this.composites.delete(this.composites.keys().next().value);
      this.composites.set(key, composite = c.canvas);
    }
    if (composite) ctx.drawImage(composite, x, y, w, h);
    else paint(ctx, x, y, w, h);
  }

  cast(ctx, obj, img, w, h, pad, frame) {
    if (!this.active || obj.castShadow === false) return;
    const { dx, dy, strength } = this.sample(obj);
    if (strength < 0.08 || Math.abs(dx) + Math.abs(dy) < 0.09) return;
    ctx.save();
    ctx.translate(obj.x, obj.y);
    const side = obj.facingX < 0 ? -1 : 1;
    // Keep the width of a shadow when the lamp and receiver share a row.
    const norm = Math.hypot(dx, dy);
    ctx.transform(side * dy / norm, -side * dx * 0.62 / norm, dx * 1.45, dy * 0.94, 0, 0);
    ctx.globalAlpha = strength * 0.51;
    ctx.drawImage(this.surface(img, frame).shadow, -w / 2, -h + pad, w, h);
    ctx.restore();
  }

  drawGround(ctx) {
    if (!this.active) return;
    const { field: c, glow: g, w, h, night } = this;
    // Lighting is a soft world-space wash. Reuse its raster for four visual
    // frames at a time, with extra border so the camera never reveals its edge.
    // Per-fixture fire cores, projectiles and contact indicators still draw live.
    const margin = 32;
    const timeSlice = Math.floor(this.time * 15);
    const marker = this.fieldMarker;
    const refresh = !marker || marker.night !== night || marker.w !== w || marker.h !== h
      || marker.timeSlice !== timeSlice || Math.abs(this.x-marker.x) > 24 || Math.abs(this.y-marker.y) > 24;
    if (refresh) {
      this.fieldMarker = { night, w, h, x: this.x, y: this.y, timeSlice };
      const x = this.x-margin, y = this.y-margin, sw = w+2*margin, sh = h+2*margin;
      const mw = Math.ceil(sw/4), mh = Math.ceil(sh/4);
      const fit = target => {
        if (target.canvas.width !== mw || target.canvas.height !== mh) {
          target.canvas.width = mw; target.canvas.height = mh;
        }
        target.setTransform(1, 0, 0, 1, 0, 0);
        target.clearRect(0, 0, mw, mh);
        target.setTransform(mw/sw, 0, 0, mh/sh, -x*mw/sw, -y*mh/sh);
      };
      fit(c);
      c.fillStyle = night?.shade || '#ffffff';
      c.fillRect(x-1,y-1,sw+2,sh+2);
      c.globalCompositeOperation = 'lighter';
      for (const l of this.lights) halo(c,l.x,l.y,l.radius,l.color,l.power,0.76);
      c.globalCompositeOperation = 'source-over';

      fit(g);
      g.globalCompositeOperation = 'lighter';
      for (const l of this.lights) {
        const { x: lx, y: ly, radius, color, power, fixture } = l;
        halo(g,lx,ly,radius*0.86,color,power*(l.diffuse?0.13:0.27),0.63);
        if (fixture && night !== NIGHTS.crimson_pass) {
          const sign = ly > 1450 ? -1 : 1;
          halo(g,lx,ly+sign*60,29,color,0.29*power,3.5);
          g.fillStyle = '#ffc36a';
          for (let j=1;j<22;j++) {
            const u=j/22;
            g.globalAlpha=(1-u)*(0.15+0.09*sin(j*11+this.time*3+lx));
            const len=(15+sin(j*35)*11)*(1-u*0.6);
            g.fillRect(lx+sin(j*5+lx)*12-len/2,ly+sign*(6+128*u),len,1.6);
          }
          g.globalAlpha=1;
        }
      }
      g.globalCompositeOperation = 'source-over';
    }
    const view = this.fieldMarker;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(c.canvas,view.x-margin,view.y-margin,w+2*margin,h+2*margin);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(g.canvas,view.x-margin,view.y-margin,w+2*margin,h+2*margin);
    for (const l of this.lights) {
      if (l.fixture === 'votive') this.votive(ctx, l);
      if (l.fixture === 'wall' || l.fixture === 'votive') this.firelight(ctx, l);
    }
    ctx.restore();
  }

  votive(ctx, l) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(l.x, l.y);
    for (const [x, y, h] of [[-12, 0, 11], [5, -6, 15], [14, 3, 7]]) {
      ctx.fillStyle = '#22131e';
      ctx.beginPath(); ctx.ellipse(x, y, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bf6929';
      ctx.fillRect(x - 3, y - h, 6, h);
      ctx.fillStyle = '#ffe09a';
      ctx.fillRect(x - 2, y - h, 3, h - 2);
      flame(ctx, x, y - h, 3.5, this.time * 6 + x + l.phase, '#ff8d15');
    }
    // Two wisps of incense, catching light close to the offering.
    const g = ctx.createLinearGradient(0, -22, 0, -134);
    g.addColorStop(0, '#ffbf7b62');
    g.addColorStop(0.52, '#ffcfa42d');
    g.addColorStop(1, '#91bbfa00');
    ctx.fillStyle = g;
    for (const sign of [-1, 1]) {
      const sway = 21 * sin(this.time * 1.6 + l.phase + sign);
      const tip = 28 * sin(this.time * 1.25 + l.phase) - 26;
      ctx.beginPath();
      ctx.moveTo(5, -28);
      ctx.bezierCurveTo(4 + sway, -65, -34 - sway, -70, tip, -142);
      ctx.bezierCurveTo(-24 - sway, -72, 9 + sway, -64, 5, -28);
      ctx.fill();
    }
    ctx.restore();
  }

  firelight(ctx, l) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = l.x, y = l.y - l.height, a = l.power;
    halo(ctx, x, y, 124, l.color, a * 0.24);
    halo(ctx, x, y, 52, '#ff6b14', a * 0.53);
    halo(ctx, x, y, 16, '#ffda7b', a * 0.91);
    halo(ctx, x, y, 67, '#ffb742', a * 0.34, 0.055);
    for (let j = 0; j < 6; j++) {
      const u = (this.time * (0.42 + (j % 3) * 0.08) + l.phase + j * 0.382) % 1;
      ctx.globalAlpha = Math.max(0, sin(Math.PI * u)) * 0.86;
      ctx.fillStyle = '#ffb843';
      ctx.fillRect(x + sin(j * 7 + u * 4) * (11 + 20 * u), y - 82 * u, 1.7, 2.9);
    }
    ctx.restore();
  }

  fixture(ctx, pillar) {
    const l = this.lights.find(light => light.owner === pillar);
    if (!l?.fixture) return;
    if (l.fixture === 'paper') {
      ctx.save();
      ctx.translate(l.x, l.y - l.height);
      ctx.strokeStyle = '#32171c';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pillar.x - l.x + Math.sign(l.x - pillar.x) * 40, -40);
      ctx.lineTo(0, -15); ctx.stroke();
      ctx.fillStyle = '#310f19';
      ctx.fillRect(-8, -19, 16, 36);
      const g = ctx.createLinearGradient(-12, 0, 12, 0);
      g.addColorStop(0, '#ae2418'); g.addColorStop(0.5, '#ffcf68'); g.addColorStop(1, '#c92e0c');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8e171598';
      for (let y = -12; y <= 12; y += 4) ctx.fillRect(-10, y, 20, 1);
      ctx.fillStyle = '#e54423'; ctx.fillRect(-1.5, 17, 3, 14);
      ctx.restore();
    }
    this.firelight(ctx, l);
  }
}

export function flame(ctx, x, y, size, phase, color) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  halo(ctx, x, y - size, size * 6.3, color, 0.54);
  ctx.translate(x, y);
  ctx.scale(size, size);
  const tip = sin(phase) * 1.25;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-1.5, -0.2, -0.48, -2, tip, -3.6 + sin(phase * 1.8) * 0.63);
  ctx.bezierCurveTo(tip - 0.62, -1.82, 1.85, -0.38, 0, 0);
  ctx.fill();
  ctx.fillStyle = '#fff5d5';
  ctx.beginPath(); ctx.ellipse(0, -0.63, 0.34, 0.65, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Optional emissive details in normalized, unflipped sprite coordinates.
const ogre = [[0.742, 0.252], [0.812, 0.256]];
const ghoul = [[0.648, 0.171], [0.709, 0.175]];
const helmet = [[0.432, 0.383], [0.483, 0.382]];
const eyes = {
  yokai_oni: ogre, yokai_boss_gaiki: ogre, yokai_dai_oni: ogre,
  yokai_gaki: ghoul, yokai_spider_fiend: ghoul,
  yokai_ghost: helmet, yokai_kitsune_spirit: helmet,
};

export function drawEyes(ctx, obj, key, w, h, pad, t, exposure) {
  const points = obj.eyes ?? eyes[key];
  if (!points || obj.brokenTimer > 0) return;
  const hue = /^#[0-9a-f]{6}$/i.test(obj.eyeColor) ? obj.eyeColor : (key === 'yokai_ghost' ? '#28edff' : '#ff3115');
  const pulse = 0.87 + 0.13 * sin(t * 3 + obj.walkPhase);
  const size = Math.max(1.25, h * 0.013);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = pulse * (1 - 0.47 * Math.min(1, exposure));
  for (const [u, v] of points) {
    const x = (u - 0.5) * w, y = (v - 1) * h + pad;
    halo(ctx, x, y, size * 5, hue, 0.94, 0.74);
    ctx.fillStyle = '#ffdc87';
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.3, size * 0.65, 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
