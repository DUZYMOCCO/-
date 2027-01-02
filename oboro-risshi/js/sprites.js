import { ALLY_MOTIONS } from './ally-motion.js?v=12';
import { GAIT_ATLAS } from './gait.js?v=65';
import { SHINOBI_ART } from './shinobi-art.js?v=1';
import { isShinobiWeapon, shinobiActorFor } from './shinobi.js?v=1';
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
  ally_shinobi: { file: 'ally_shinobi.webp', drawH: SHINOBI_ART.shinobi.drawH, footPad: SHINOBI_ART.shinobi.footPad },
  ally_kunoichi: { file: 'ally_kunoichi.webp', drawH: SHINOBI_ART.kunoichi.drawH, footPad: SHINOBI_ART.kunoichi.footPad },
  officer_toudou: { file: 'officer_toudou.webp', drawH: 112, footPad: 4 },
  officer_mio: { file: 'officer_mio.webp', drawH: 100, footPad: 4 },
  enemy_ashigaru: { file: 'enemy_ashigaru.webp', drawH: 92, footPad: 4 },
  enemy_spearman: { file: 'enemy_spearman.webp', drawH: 96, footPad: 4 },
  enemy_archer: { file: 'enemy_archer.webp', drawH: 88, footPad: 4 },
  enemy_captain: { file: 'enemy_captain.webp', drawH: 124, footPad: 4 },
  yokai_gaki: { file: 'yokai_gaki.webp', drawH: 82, footPad: 3 },
  yokai_oni: { file: 'yokai_oni.webp', drawH: 112, footPad: 4 },
  yokai_ghost: { file: 'yokai_ghost.webp', drawH: 118, footPad: 4 },
  yokai_kitsune_spirit: { file: 'yokai_kitsune_spirit.webp', drawH: 93, footPad: 2, version: 4 },
  yokai_spider_fiend: { file: 'yokai_spider_fiend.webp', drawH: 84, footPad: 2, version: 4 },
  yokai_dai_oni: { file: 'yokai_dai_oni.webp', drawH: 152, footPad: 4 },
  yokai_boss_gaiki: { file: 'yokai_boss_gaiki.webp', drawH: 190, footPad: 5 },
};

const PARADE_SPRITES = {
  yokai_onibi: { file: 'yokai_onibi.webp', drawH: 56, footPad: 0 },
  yokai_karakasa: { file: 'yokai_karakasa.webp', drawH: 92, footPad: 2 },
  yokai_kappa: { file: 'yokai_kappa.webp', drawH: 80, footPad: 2 },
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

// Fixed ellipses over the faces and exposed hands in ally-fallen.webp (atlas pixels).
const FALLEN_SKIN = [
  [44,55,14,11],[132,54,9,7],[101,119,14,8],
  [278,76,15,12],[294,93,10,7],[290,119,13,8],
  [526,77,15,13],[544,94,12,7],[541,112,14,8],
];

export function peerPallorOverlay(source, overlay, width, height) {
  for (const [cx,cy,rx,ry] of FALLEN_SKIN) {
    for (let y = Math.max(0,cy-ry); y <= Math.min(height-1,cy+ry); y++) {
      for (let x = Math.max(0,cx-rx); x <= Math.min(width-1,cx+rx); x++) {
        if (((x-cx)/rx)**2 + ((y-cy)/ry)**2 > 1) continue;
        const i = (y*width+x)*4;
        const [r,g,b,a] = [source[i],source[i+1],source[i+2],source[i+3]];
        // Cool only warm, lit skin; preserve ink outlines and neutral armor/fabric.
        const warm = r-b;
        if (a < 60 || r < 90 || r-g < 8 || g-b < 5 || warm < 18) continue;
        overlay[i] = r-Math.min(13,Math.round(warm*.22));
        overlay[i+1] = g+Math.min(3,Math.round(warm*.05));
        overlay[i+2] = b+Math.min(11,Math.round(warm*.20));
        overlay[i+3] = a;
      }
    }
  }
}

class SpriteBank {
  constructor() {
    this.sprites = new Map();
    this.textures = new Map();
    this.heroSlash = null;
    this.allyMotion = Object.create(null);
    this.battleFaces = new Map();
    this.gaitAtlases = new Map();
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
      img.src = `${BASE}${def.file}?v=${def.version ?? 3}`;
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

    const motionGroups = new Map();
    for (const [key, def] of Object.entries(ALLY_MOTIONS)) {
      let group = motionGroups.get(def.file);
      if (!group) {
        group = { keys: [], img: new Image(), w: 0, h: 0 };
        motionGroups.set(def.file, group);
        group.img.decoding = 'async';
        group.img.onload = () => {
          const strip = group.img;
          if (strip.naturalWidth && strip.naturalWidth % 4 === 0 && strip.naturalHeight) {
            const entry = { img: strip, cellW: strip.naturalWidth / 4, cellH: strip.naturalHeight };
            for (const k of group.keys) this.allyMotion[k] = entry;
          }
        };
        group.img.src = BASE + def.file + (def.actor ? '?v=1' : '');
      }
      group.keys.push(key);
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

  // Layered locomotion atlases (art/gait/build_gait.py): loaded lazily the first
  // time a visible actor actually needs one. Pending/failed loads keep the legacy path.
  gaitFor(key) {
    const at = GAIT_ATLAS[key];
    if (!at) return null;
    let entry = this.gaitAtlases.get(key);
    if (entry === undefined) {
      entry = { img: null, white: null, w: at.atlasSize[0], h: at.atlasSize[1] };
      this.gaitAtlases.set(key, entry);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth === entry.w && img.naturalHeight === entry.h) entry.img = img;
      };
      img.src = `${BASE}${at.image}?v=3`;
    }
    return entry.img ? entry : null;
  }

  gaitWhiteFor(key) {
    const entry = this.gaitAtlases.get(key);
    if (!entry || !entry.img) return null;
    if (!entry.white) entry.white = makeTintedSilhouette(entry.img, '#fff8ea');
    return entry;
  }

  peerCorpseStrip() {
    if (this.corpseStrip !== undefined) return this.corpseStrip;
    this.corpseStrip = null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth === 720 && img.naturalHeight === 150) {
        this.corpseStrip = img;
        const bake = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          const source = ctx.getImageData(0,0,c.width,c.height);
          const overlay = ctx.createImageData(c.width,c.height);
          peerPallorOverlay(source.data, overlay.data, c.width, c.height);
          ctx.putImageData(overlay,0,0);
          this.corpsePallor = c;
        };
        if (globalThis.requestIdleCallback) globalThis.requestIdleCallback(bake);
        else setTimeout(bake,0);
      }
    };
    img.src = BASE + 'ally-fallen.webp?v=14';
    return null;
  }

  preloadParade() {
    if (this.paradeStarted) return;
    this.paradeStarted = true;
    for (const [key, def] of Object.entries(PARADE_SPRITES)) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.sprites.set(key, {
          img, white: key === 'yokai_onibi' ? img : makeTintedSilhouette(img, '#fff8ea'),
          drawH: def.drawH, footPad: def.footPad,
          aspect: img.naturalWidth / Math.max(1, img.naturalHeight),
        });
      };
      img.src = `${BASE}${def.file}?v=1`;
    }
  }

  get(key) {
    return this.sprites.get(key) || null;
  }

  // Original shuriken pixels cropped from the approved shinobi source painting.
  shurikenImage() {
    if (this._shuriken !== undefined) return this._shuriken;
    this._shuriken = null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { this._shuriken = img; };
    img.src = `${BASE}shinobi-shuriken.webp?v=1`;
    return null;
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
    if (isShinobiWeapon(u.weapon)) return shinobiActorFor(u) === 'kunoichi' ? 'ally_kunoichi' : 'ally_shinobi';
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
      case 'hollow_wraith':
      case 'ghost_samurai': return 'yokai_ghost';
      case 'blood_ogre': return 'yokai_oni';
      case 'kitsune': return 'yokai_kitsune_spirit';
      case 'tsuchigumo': return 'yokai_spider_fiend';
      case 'dai_oni': return 'yokai_dai_oni';
      case 'boss_yokai': return 'yokai_boss_gaiki';
      case 'karakasa': return 'yokai_karakasa';
      case 'kappa': return 'yokai_kappa';
      default: return null;
    }
  }
}

export const spriteBank = new SpriteBank();
