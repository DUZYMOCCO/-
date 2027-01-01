import { ALLY_MOTIONS } from './ally-motion.js?v=9';
/**
 * 朧京立志伝 — 絵画スプライト＆地面テクスチャローダー（v0.3.0）
 * - WebP透過スプライトの事前読み込み
 * - 被弾用白シルエット＆回避残像用蒼墨シルエットをオフスクリーン自動生成
 */

const BASE = './oboro-risshi/assets/sprites/';

const SPRITE_DEFS = {
  hero: { file: 'hero.webp', drawH: 94, footPad: 4 },
  ally_sword: { file: 'ally_sword.webp', drawH: 92, footPad: 4 },
  ally_spear: { file: 'ally_spear.webp', drawH: 96, footPad: 4 },
  ally_bow: { file: 'ally_bow.webp', drawH: 88, footPad: 4 },
  officer_toudou: { file: 'officer_toudou.webp', drawH: 112, footPad: 4 },
  officer_mio: { file: 'officer_mio.webp', drawH: 100, footPad: 4 },
  enemy_ashigaru: { file: 'enemy_ashigaru.webp', drawH: 92, footPad: 4 },
  enemy_spearman: { file: 'enemy_spearman.webp', drawH: 96, footPad: 4 },
  enemy_archer: { file: 'enemy_archer.webp', drawH: 88, footPad: 4 },
  enemy_captain: { file: 'enemy_captain.webp', drawH: 124, footPad: 4 },
  yokai_gaki: { file: 'yokai_gaki.webp', drawH: 82, footPad: 3 },
  yokai_oni: { file: 'yokai_oni.webp', drawH: 112, footPad: 4 },
  yokai_ghost: { file: 'yokai_ghost.webp', drawH: 118, footPad: 4 },
  yokai_kitsune_spirit: { file: 'yokai_kitsune_spirit.webp', drawH: 102, footPad: 4 },
  yokai_spider_fiend: { file: 'yokai_spider_fiend.webp', drawH: 116, footPad: 4 },
  yokai_dai_oni: { file: 'yokai_dai_oni.webp', drawH: 152, footPad: 4 },
  yokai_boss_gaiki: { file: 'yokai_boss_gaiki.webp', drawH: 190, footPad: 5 },
};

const TEXTURE_DEFS = {
  ground_day: 'tile-ground-day.jpg',
  ground_night: 'tile-ground-night.jpg',
};

function makeTintedSilhouette(img, fillColor) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = fillColor;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

class SpriteBank {
  constructor() {
    this.sprites = new Map();
    this.textures = new Map();
    this.heroSlash = null;
    this.allyMotion = Object.create(null);
    this.battleFaces = new Map();
    this.started = false;
  }

  preloadAll() {
    if (this.started) return;
    this.started = true;

    for (const [key, def] of Object.entries(SPRITE_DEFS)) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.sprites.set(key, {
          img,
          white: makeTintedSilhouette(img, '#fff8ea'),
          cyan: makeTintedSilhouette(img, '#38bdf8'),
          drawH: def.drawH,
          footPad: def.footPad,
          aspect: img.naturalWidth / Math.max(1, img.naturalHeight),
        });
      };
      img.onerror = () => {};
      img.src = `${BASE}${def.file}?v=3`;
    }

    // One strip for the player only. No second posed atlas or crowd animation cost.
    const strip = new Image();
    strip.decoding = 'async';
    strip.onload = () => {
      if (strip.naturalWidth % 4 || !strip.naturalHeight) return;
      this.heroSlash = {
        img: strip, cellW: strip.naturalWidth / 4, cellH: strip.naturalHeight,
      };
    };
    strip.src = `${BASE}hero-slash.webp?v=7`;

    for (const [key, def] of Object.entries(ALLY_MOTIONS)) {
      const strip = new Image();
      strip.decoding = 'async';
      strip.onload = () => {
        if (strip.naturalWidth && strip.naturalWidth % 4 === 0 && strip.naturalHeight) {
          this.allyMotion[key] = { img: strip, cellW: strip.naturalWidth / 4, cellH: strip.naturalHeight };
        }
      };
      strip.src = BASE + def.file;
    }

    for (const [key, file] of Object.entries(TEXTURE_DEFS)) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.textures.set(key, img);
      };
      img.onerror = () => {};
      img.src = `${BASE}${file}?v=3`;
    }
  }

  // Called only for actors inside the padded viewport, never when scanning the save.
  archerFaceFor(u, isPlayer) {
    const p = u.appearance;
    if (isPlayer || !u.isPeer || u.isStoryNpc || u.isOfficer || u.id === 'sayo' ||
        u.weapon !== 'bow' || p?.role !== 'archer' || (p.tile !== 10 && p.tile !== 11)) return null;
    const tile = p.tile;
    if (!this.battleFaces.has(tile)) {
      this.battleFaces.set(tile, null); // pending or failed: don't retry every frame
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth === 1440 && img.naturalHeight === 240) {
          this.battleFaces.set(tile, {img, cellW: 360, cellH: 240});
        }
      };
      img.src = BASE + 'ally-archer-face-' + tile + '.webp?v=13';
    }
    return this.battleFaces.get(tile);
  }

  peerCorpseStrip() {
    if (this.corpseStrip !== undefined) return this.corpseStrip;
    this.corpseStrip = null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth === 720 && img.naturalHeight === 150) {
        this.corpseStrip = img;
      }
    };
    img.src = BASE + 'ally-fallen.webp?v=14';
    return null;
  }

  get(key) {
    return this.sprites.get(key) || null;
  }

  getTexture(key) {
    return this.textures.get(key) || null;
  }

  keyForHuman(u, isPlayer) {
    if (isPlayer) return 'hero';
    if (u.id === 'toudou') return 'officer_toudou';
    if (u.id === 'mio') return 'officer_mio';
    if (u.id === 'genta') return 'ally_spear';
    if (u.id === 'sayo') return 'ally_bow';
    if (u.weapon === 'spear') return 'ally_spear';
    if (u.weapon === 'bow') return 'ally_bow';
    return 'ally_sword';
  }

  keyForEnemy(e) {
    switch (e.typeId) {
      case 'ashigaru': return 'enemy_ashigaru';
      case 'spearman': return 'enemy_spearman';
      case 'archer': return 'enemy_archer';
      case 'samurai_captain': return 'enemy_captain';
      case 'gaki': return 'yokai_gaki';
      case 'oni_minor': return 'yokai_oni';
      case 'ghost_samurai': return 'yokai_ghost';
      case 'kitsune': return 'yokai_kitsune_spirit';
      case 'tsuchigumo': return 'yokai_spider_fiend';
      case 'dai_oni': return 'yokai_dai_oni';
      case 'boss_yokai': return 'yokai_boss_gaiki';
      default: return null; // kitsune & tsuchigumo use painterly brush fallback
    }
  }
}

export const spriteBank = new SpriteBank();
