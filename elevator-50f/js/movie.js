/**
 * 50Fエレベーター 実写シネマティック・エンディングムービープレイヤー（v1.7.0）
 * 本編の実写背景・実写人物・実写異星体・フォトリアル宇宙/朝焼けバックプレートのみを使用した
 * 映画モンタージュ（ケン・バーンズカメラワーク・カラーグレーディング・アナモルフィック光条・フィルムグレイン）。
 * 宇宙船11種（超真エンド含む）＋ビルクリア1種の計12本。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export const MOVIE_SCRIPTS = {
  super_true: {
    id: 'super_true',
    duration: 6.4,
    scene: 'super_true',
    badge: '✦ SUPER TRUE END 00',
    title: '【超真】星海を越えて、帰還',
    accent: '#fef08a',
    lines: [
      'すべての記憶と命を抱え、最後の隔壁を閉じた――',
      '蒼い母星が、帰還する俺たちを光で迎え入れる。',
    ],
  },
  true_savior: {
    id: 'true_savior',
    duration: 5.4,
    scene: 'true_savior',
    badge: '★ TRUE END 01',
    title: '【真】暁の完全帰還',
    accent: '#facc15',
    lines: [
      '全隔壁を突破し、実験型ワープ艇が跳躍した――',
      '蒼い母星の夜明けが、全員の顔を照らした。',
    ],
  },
  warp_sacrifice: {
    id: 'warp_sacrifice',
    duration: 4.8,
    scene: 'warp_sacrifice',
    badge: 'END 02',
    title: '光速の代償',
    accent: '#38bdf8',
    lines: [
      '閃光の向こうへ、俺たちは確かに飛び込んだ。',
      '途切れた通信の向こうに、残した声がある。',
    ],
  },
  warp_alone: {
    id: 'warp_alone',
    duration: 4.8,
    scene: 'warp_alone',
    badge: 'END 03',
    title: '凍てつく星間航路',
    accent: '#93c5fd',
    lines: [
      '蒼い星雲の向こう、艇は静かに減速した。',
      '遠い赤い恒星だけが、進む方角を示している。',
    ],
  },
  shuttle_ark: {
    id: 'shuttle_ark',
    duration: 4.8,
    scene: 'shuttle_ark',
    badge: 'END 04',
    title: '希望の箱舟',
    accent: '#7dd3fc',
    lines: [
      '格納庫の扉が閉ざされ、満員の輸送艇が上昇した。',
      'すべての仲間と共に、青い大気へと還る。',
    ],
  },
  shuttle_survivors: {
    id: 'shuttle_survivors',
    duration: 4.6,
    scene: 'shuttle_survivors',
    badge: 'END 05',
    title: '生き残った乗員たち',
    accent: '#67e8f9',
    lines: [
      '煙と火花の中を抜け、傷ついた艇は軌道へ出た。',
      '救難信号が、静かな宇宙へ広がっていく。',
    ],
  },
  shuttle_ghost: {
    id: 'shuttle_ghost',
    duration: 4.6,
    scene: 'shuttle_ghost',
    badge: 'END 06',
    title: '空席だらけの格納庫',
    accent: '#f87171',
    lines: [
      '非常灯の赤が、誰もいない通路を照らしていた。',
      '生き残った者の呼吸だけが、やけに大きく響く。',
    ],
  },
  pod_hero: {
    id: 'pod_hero',
    duration: 4.6,
    scene: 'pod_hero',
    badge: 'END 07',
    title: '満員の救命艇',
    accent: '#fbbf24',
    lines: [
      '狭い救命艇に、出会った全員の体温が満ちていた。',
      '肩を寄せ合いながら、青い星の光を待った。',
    ],
  },
  pod_drift: {
    id: 'pod_drift',
    duration: 4.6,
    scene: 'pod_drift',
    badge: 'END 08',
    title: '静かな漂流',
    accent: '#94a3b8',
    lines: [
      '窓の外には、ただ深い星野が広がっていた。',
      '返事のない闇へ、青白い救難灯が瞬き続ける。',
    ],
  },
  lone_wolf: {
    id: 'lone_wolf',
    duration: 4.8,
    scene: 'lone_wolf',
    badge: 'END 09',
    title: 'たった一人の生還者',
    accent: '#e2e8f0',
    lines: [
      '閉じた隔壁の向こうに、置き去りにした影が消えた。',
      '宇宙は、恐ろしいほど静まり返っていた。',
    ],
  },
  lab_truth: {
    id: 'lab_truth',
    duration: 4.8,
    scene: 'lab_truth',
    badge: 'END 10',
    title: '禁断の検体サンプル',
    accent: '#2dd4bf',
    lines: [
      '研究ラボの極秘記録を、確かに持ち出した。',
      '――だが、本当に持ち出したのは記録だけだったか？',
    ],
  },
  building_clear: {
    id: 'building_clear',
    duration: 4.2,
    scene: 'building_clear',
    badge: '1F ARRIVAL',
    title: '生還',
    accent: '#fde68a',
    lines: [
      '重い鉄扉が、きしむ音と共にゆっくりと開いた。',
      '眩しい朝の光が、長い夜の終わりを告げた。',
    ],
  },
};

const BUILDING_HUMANS = [
  'human-salaryman',
  'human-office-woman',
  'human-guard',
  'human-student',
];

export class EndingMoviePlayer {
  constructor() {
    this.active = false;
    this.script = null;
    this.time = 0;
    this.rescued = 0;
    this.totalHumans = 0;
    this.replayOnly = false;
    this.assets = {};

    // オフスクリーン合成用（色グレーディング・逆光リムライト・シルエット残像）
    this.scratch = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.scratch) {
      this.scratch.width = 384;
      this.scratch.height = 512;
      this.scratchCtx = this.scratch.getContext('2d');
    }
    this.grainTex = this._buildGrainTexture();
    this.dust = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 73 + 17) % 100) / 100,
      y: ((i * 41 + 29) % 100) / 100,
      r: 0.9 + (i % 4) * 0.65,
      sp: 0.025 + (i % 5) * 0.015,
      ph: i * 1.37,
    }));
  }

  _buildGrainTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 26;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  setAssets(assets) {
    this.assets = assets || {};
  }

  _getImg(key) {
    const img = this.assets[key];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  start({ isSpace = false, ending = null, rescued = 0, totalHumans = 0, replayOnly = false } = {}) {
    const id = isSpace ? (ending?.id || 'pod_drift') : 'building_clear';
    this.script = MOVIE_SCRIPTS[id] || MOVIE_SCRIPTS.pod_drift;
    this.time = 0;
    this.rescued = Math.max(0, rescued || 0);
    this.totalHumans = Math.max(0, totalHumans || 0);
    this.replayOnly = Boolean(replayOnly);
    this.active = true;
    return this.script;
  }

  isActive() {
    return this.active;
  }

  stop() {
    this.active = false;
    this.script = null;
    this.time = 0;
  }

  skip() {
    if (!this.active) return false;
    this.active = false;
    return true;
  }

  update(dt) {
    if (!this.active || !this.script) return false;
    this.time += Math.max(0, Math.min(0.05, dt || 0));
    if (this.time >= this.script.duration) {
      this.active = false;
      return true;
    }
    return false;
  }

  // ---- 実写画像合成ヘルパー ----

  _drawCover(ctx, img, w, h, zoom = 1.0, panX = 0, panY = 0) {
    if (!img) {
      ctx.fillStyle = '#03060c';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (w - dw) * 0.5 + panX;
    const dy = (h - dh) * 0.5 + panY;
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  _drawGradedSprite(ctx, img, cx, footY, figH, opts = {}) {
    if (!img || !this.scratch) return;
    const {
      alpha = 1.0,
      tintColor = null,
      tintAlpha = 0,
      darkness = 0,
      flipX = false,
      glitch = 0,
      rimColor = null,
    } = opts;
    const s = this.scratch;
    const g = this.scratchCtx;
    g.clearRect(0, 0, s.width, s.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, 0, 0, s.width, s.height);

    if (tintColor && tintAlpha > 0.01) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = tintColor;
      g.globalAlpha = clamp(tintAlpha, 0, 0.92);
      g.fillRect(0, 0, s.width, s.height);
      g.globalAlpha = 1;
    }
    if (darkness > 0.01) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(3, 5, 9, ${clamp(darkness, 0, 0.95)})`;
      g.fillRect(0, 0, s.width, s.height);
    }
    g.globalCompositeOperation = 'source-over';

    const figW = figH * (384 / 512);
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(cx, footY);
    if (flipX) ctx.scale(-1, 1);

    // 逆光リムライト（背景の光と人物を一体に馴染ませる）
    if (rimColor) {
      ctx.save();
      ctx.shadowColor = rimColor;
      ctx.shadowBlur = 22;
      ctx.globalAlpha = clamp(alpha * 0.52, 0, 0.65);
      ctx.drawImage(s, -figW * 0.5, -figH, figW, figH);
      ctx.restore();
    }

    if (glitch > 0.02) {
      const slices = 7;
      const sh = s.height / slices;
      const dh = figH / slices;
      for (let i = 0; i < slices; i++) {
        const ox = Math.sin(this.time * 85 + i * 2.3) * 16 * glitch;
        ctx.drawImage(s, 0, i * sh, s.width, sh, -figW * 0.5 + ox, -figH + i * dh, figW, dh);
      }
    } else {
      ctx.drawImage(s, -figW * 0.5, -figH, figW, figH);
    }
    ctx.restore();
  }

  _drawAnamorphicFlare(ctx, w, y, colorRgb, alpha, height = 26) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createLinearGradient(0, y - height, 0, y + height);
    g.addColorStop(0, `rgba(${colorRgb}, 0)`);
    g.addColorStop(0.5, `rgba(${colorRgb}, ${clamp(alpha, 0, 0.95)})`);
    g.addColorStop(1, `rgba(${colorRgb}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y - height, w, height * 2);

    const core = ctx.createRadialGradient(w * 0.5, y, 2, w * 0.5, y, w * 0.6);
    core.addColorStop(0, `rgba(255,255,255,${clamp(alpha * 0.85, 0, 0.9)})`);
    core.addColorStop(0.35, `rgba(${colorRgb},${clamp(alpha * 0.5, 0, 0.7)})`);
    core.addColorStop(1, `rgba(${colorRgb},0)`);
    ctx.fillStyle = core;
    ctx.fillRect(0, y - w * 0.35, w, w * 0.7);
    ctx.restore();
  }

  _drawClosingDoors(ctx, w, h, closedFrac, isSpace = true, alertRed = false) {
    const o = clamp(closedFrac, 0, 1);
    const panelW = w * 0.5 * o;
    if (panelW <= 0.5) return;
    ctx.save();
    for (const isLeft of [true, false]) {
      const x = isLeft ? 0 : w - panelW;
      const g = ctx.createLinearGradient(x, 0, x + panelW, 0);
      if (isLeft) {
        g.addColorStop(0, '#070a0f');
        g.addColorStop(0.6, '#1f2937');
        g.addColorStop(1, '#040608');
      } else {
        g.addColorStop(0, '#040608');
        g.addColorStop(0.4, '#1f2937');
        g.addColorStop(1, '#070a0f');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, panelW, h);
      if (isSpace) {
        ctx.fillStyle = alertRed ? 'rgba(248, 113, 113, 0.82)' : 'rgba(56, 189, 248, 0.78)';
        ctx.fillRect(isLeft ? x + panelW - 3 : x + 1, 0, 2, h);
      }
    }
    ctx.restore();
  }

  _drawFloatingDust(ctx, w, h, t, colorRgb = '254,240,138', alpha = 0.55) {
    ctx.save();
    for (const d of this.dust) {
      const x = ((d.x + Math.sin(t * 0.45 + d.ph) * 0.035 + 1) % 1) * w;
      const y = ((d.y - t * d.sp + 2) % 1) * h;
      ctx.fillStyle = `rgba(${colorRgb}, ${alpha * (0.45 + 0.55 * Math.abs(Math.sin(t * 1.8 + d.ph)))})`;
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawLightStreaks(ctx, w, h, t, intensity, colorRgb = '186,230,253') {
    const cx = w * 0.5;
    const cy = h * 0.48;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + (i % 5) * 0.06;
      const spd = 180 + (i % 7) * 55;
      const r0 = ((t * spd + i * 29) % (Math.max(w, h) * 0.7));
      const len = 55 + intensity * 150;
      ctx.strokeStyle = `rgba(${colorRgb}, ${clamp(intensity * 0.62, 0, 0.8)})`;
      ctx.lineWidth = 1.0 + (i % 3) * 0.65;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawVignette(ctx, w, h, strength = 0.56) {
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.22, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  _drawGrain(ctx, w, h, alpha = 0.28) {
    if (!this.grainTex) return;
    const ox = Math.floor(Math.random() * 64);
    const oy = Math.floor(Math.random() * 64);
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let x = -ox; x < w; x += 128) {
      for (let y = -oy; y < h; y += 128) {
        ctx.drawImage(this.grainTex, x, y);
      }
    }
    ctx.restore();
  }

  // ---- 実写グループ構図（逆光リムライト付き） ----
  _drawCrewLineup(ctx, w, h, keys, opts = {}) {
    const {
      baseY = h * 0.80,
      scaleH = h * 0.44,
      tintColor = null,
      tintAlpha = 0,
      darkness = 0.08,
      rimColor = null,
      alpha = 1,
      spread = 0.26,
      zoomShift = 0,
    } = opts;
    const count = keys.length;
    if (count === 0) return;

    // 奥（左右）→手前（中央）の順に描くことで映画的な奥行きを出す
    const order = count === 3 ? [0, 2, 1] : count === 4 ? [0, 3, 1, 2] : keys.map((_, i) => i);
    for (const idx of order) {
      const img = this._getImg(keys[idx]);
      if (!img) continue;
      const t = count === 1 ? 0 : (idx - (count - 1) * 0.5);
      const isCenter = Math.abs(t) < 0.6;
      const cx = w * 0.5 + t * w * spread;
      const figH = scaleH * (isCenter ? 1.04 : 0.94) * (1 + zoomShift);
      const footY = baseY + (isCenter ? 10 : -4);
      this._drawGradedSprite(ctx, img, cx, footY, figH, {
        alpha,
        tintColor,
        tintAlpha,
        darkness: darkness + (isCenter ? 0 : 0.06),
        rimColor,
      });
    }
  }

  render(ctx, w, h) {
    if (!this.script) return;
    const t = this.time;
    const dur = this.script.duration;
    const p = clamp(t / dur, 0, 1);

    ctx.save();
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, w, h);

    switch (this.script.scene) {
      case 'super_true':
        this._sceneSuperTrue(ctx, w, h, t, dur);
        break;
      case 'true_savior':
        this._sceneTrueSavior(ctx, w, h, t, dur);
        break;
      case 'warp_sacrifice':
        this._sceneWarpSacrifice(ctx, w, h, t, dur);
        break;
      case 'warp_alone':
        this._sceneWarpAlone(ctx, w, h, t, dur);
        break;
      case 'shuttle_ark':
        this._sceneShuttleArk(ctx, w, h, t, dur);
        break;
      case 'shuttle_survivors':
        this._sceneShuttleSurvivors(ctx, w, h, t, dur);
        break;
      case 'shuttle_ghost':
        this._sceneShuttleGhost(ctx, w, h, t, dur);
        break;
      case 'pod_hero':
        this._scenePodHero(ctx, w, h, t, dur);
        break;
      case 'pod_drift':
        this._scenePodDrift(ctx, w, h, t, dur);
        break;
      case 'lone_wolf':
        this._sceneLoneWolf(ctx, w, h, t, dur);
        break;
      case 'lab_truth':
        this._sceneLabTruth(ctx, w, h, t, dur);
        break;
      default:
        this._sceneBuildingClear(ctx, w, h, t, dur);
        break;
    }

    // 統一フィルム質感
    this._drawVignette(ctx, w, h, 0.56);
    this._drawGrain(ctx, w, h, 0.28);
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);

    // 上下シネマティック・レターボックス
    const barMax = Math.round(h * 0.105);
    const barH = Math.round(barMax * easeOutCubic(Math.min(1, t / 0.4)));
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // 2段階字幕
    const lineIdx = p < 0.47 ? 0 : 1;
    const localP = p < 0.47 ? p / 0.47 : (p - 0.47) / 0.53;
    const subAlpha = localP < 0.14 ? localP / 0.14 : localP > 0.86 ? (1 - localP) / 0.14 : 1;
    const text = this.script.lines[lineIdx] || '';
    if (text && subAlpha > 0.02) {
      this._drawSubtitle(ctx, w, h, barH, text, clamp(subAlpha, 0, 1));
    }

    // 後半タイトルカード
    if (p > 0.54) {
      const ta = clamp((p - 0.54) / 0.16, 0, 1) * (p > 0.93 ? (1 - p) / 0.07 : 1);
      this._drawTitleCard(ctx, w, h, ta);
    }

    // フェードイン/アウト
    const fadeIn = t < 0.30 ? 1 - t / 0.30 : 0;
    const fadeOut = p > 0.90 ? (p - 0.90) / 0.10 : 0;
    const black = clamp(Math.max(fadeIn, fadeOut), 0, 1);
    if (black > 0.005) {
      ctx.fillStyle = `rgba(0,0,0,${black})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  // ---- 各エンディングの実写カット割り ----

  _sceneSuperTrue(ctx, w, h, t, dur) {
    if (t < 1.6) {
      // Cut 1：2体の異星体が迫る赤警報廊下を、重厚な隔壁で完全封鎖
      const p = t / 1.6;
      const sx = Math.sin(t * 70) * 2.5 * (1 - p * 0.5);
      this._drawCover(ctx, this._getImg('space-bg-red'), w, h, 1.04 + p * 0.10, sx, 0);
      this._drawGradedSprite(ctx, this._getImg('space-alien-stalker'), w * 0.68, h * 0.82, h * 0.50, {
        tintColor: 'rgba(180,20,28,1)', tintAlpha: 0.25, darkness: 0.28,
      });
      this._drawGradedSprite(ctx, this._getImg('space-alien-xeno'), w * 0.38, h * 0.85, h * 0.54, {
        tintColor: 'rgba(180,20,28,1)', tintAlpha: 0.22, darkness: 0.18,
      });
      this._drawClosingDoors(ctx, w, h, easeOutCubic(Math.max(0, (p - 0.28) / 0.62)), true, true);
      if (p > 0.82) this._drawAnamorphicFlare(ctx, w, h * 0.5, '186,230,253', (p - 0.82) / 0.18 * 0.9, 32);
    } else if (t < 2.9) {
      // Cut 2：蒼金の二重アナモルフィック閃光＆高速ワープ跳躍
      const p = (t - 1.6) / 1.3;
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.0 + p * 0.25);
      this._drawLightStreaks(ctx, w, h, t, 0.7 + p * 0.9, '224,242,254');
      this._drawLightStreaks(ctx, w, h, t + 0.4, 0.35 + p * 0.45, '253,224,71');
      this._drawAnamorphicFlare(ctx, w, h * 0.49, '125,211,252', 0.45 + p * 0.4, 28);
      this._drawAnamorphicFlare(ctx, w, h * 0.51, '253,224,71', 0.35 + p * 0.45, 18);
      if (p > 0.72) {
        ctx.fillStyle = `rgba(255, 252, 235, ${((p - 0.72) / 0.28) * 0.95})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      // Cut 3：ISS実写級の蒼い母星＆黄金の朝日を背に、実写クルー3人全員が並ぶ超真フィナーレ
      const p = (t - 2.9) / Math.max(0.1, dur - 2.9);
      this._drawCover(ctx, this._getImg('movie-bg-dawn'), w, h, 1.0 + p * 0.08, 0, -p * 12);
      this._drawFloatingDust(ctx, w, h, t, '254,240,138', 0.65);
      this._drawCrewLineup(
        ctx, w, h,
        ['space-crew-engineer', 'space-crew-astronaut', 'space-crew-medic'],
        {
          baseY: h * 0.84,
          scaleH: h * 0.46,
          tintColor: 'rgba(255, 214, 138, 1)',
          tintAlpha: 0.20,
          darkness: 0.14,
          rimColor: 'rgba(254, 240, 138, 0.95)',
          spread: 0.27,
          zoomShift: p * 0.04,
        }
      );
      this._drawAnamorphicFlare(ctx, w, h * 0.58, '254,240,138', 0.28 + 0.12 * Math.sin(t * 2.2), 20);
      if (p < 0.26) {
        ctx.fillStyle = `rgba(255, 252, 235, ${(1 - p / 0.26) * 0.85})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  _sceneTrueSavior(ctx, w, h, t, dur) {
    if (t < 1.8) {
      const p = t / 1.8;
      this._drawCover(ctx, this._getImg('space-bg-red'), w, h, 1.03 + p * 0.09);
      this._drawGradedSprite(ctx, this._getImg('space-alien-xeno'), w * 0.5, h * 0.84, h * 0.52, {
        tintColor: 'rgba(180,20,28,1)', tintAlpha: 0.24, darkness: 0.20,
      });
      this._drawClosingDoors(ctx, w, h, easeOutCubic(Math.max(0, (p - 0.30) / 0.58)), true, true);
      if (p > 0.72) {
        const fp = (p - 0.72) / 0.28;
        this._drawAnamorphicFlare(ctx, w, h * 0.5, '125,211,252', fp * 0.92, 34);
        ctx.fillStyle = `rgba(224,242,254,${fp * 0.72})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      const p = (t - 1.8) / Math.max(0.1, dur - 1.8);
      this._drawCover(ctx, this._getImg('movie-bg-dawn'), w, h, 1.02 + p * 0.06, 0, -p * 8);
      this._drawFloatingDust(ctx, w, h, t, '253,224,71', 0.48);
      this._drawCrewLineup(
        ctx, w, h,
        ['space-crew-engineer', 'space-crew-astronaut', 'space-crew-medic'],
        {
          baseY: h * 0.84,
          scaleH: h * 0.45,
          tintColor: 'rgba(255, 220, 150, 1)',
          tintAlpha: 0.16,
          darkness: 0.16,
          rimColor: 'rgba(253, 224, 71, 0.85)',
          spread: 0.27,
          zoomShift: p * 0.03,
        }
      );
      if (p < 0.22) {
        ctx.fillStyle = `rgba(224,242,254,${(1 - p / 0.22) * 0.78})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  _sceneWarpSacrifice(ctx, w, h, t, dur) {
    if (t < 1.9) {
      const p = t / 1.9;
      this._drawCover(ctx, this._getImg('space-bg-red'), w, h, 1.05 + p * 0.14);
      this._drawLightStreaks(ctx, w, h, t, 0.4 + p * 0.6, '125,211,252');
      this._drawAnamorphicFlare(ctx, w, h * 0.5, '56,189,248', 0.28 + p * 0.58, 28);
    } else {
      const p = (t - 1.9) / Math.max(0.1, dur - 1.9);
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.0 + p * 0.06);
      this._drawAnamorphicFlare(ctx, w, h * 0.36, '56,189,248', 0.34, 24);
      // 生き残った2人
      this._drawCrewLineup(ctx, w, h, ['space-crew-astronaut', 'space-crew-engineer'], {
        baseY: h * 0.84, scaleH: h * 0.45, tintColor: 'rgba(125,211,252,1)', tintAlpha: 0.14,
        darkness: 0.18, rimColor: 'rgba(56,189,248,0.65)', spread: 0.25,
      });
      // 横で消えゆく3人目のノイズ残像
      const ghostA = clamp(0.68 * (1 - p * 0.88), 0, 0.68);
      if (ghostA > 0.03) {
        this._drawGradedSprite(ctx, this._getImg('space-crew-medic'), w * 0.78, h * 0.82, h * 0.42, {
          alpha: ghostA, tintColor: 'rgba(203,213,225,1)', tintAlpha: 0.55, darkness: 0.25, glitch: 0.3 + p * 0.6,
        });
      }
    }
  }

  _sceneWarpAlone(ctx, w, h, t, dur) {
    if (t < 1.8) {
      const p = t / 1.8;
      this._drawCover(ctx, this._getImg('space-bg-breach'), w, h, 1.0 + p * 0.08);
      this._drawClosingDoors(ctx, w, h, easeOutCubic(p), true, false);
    } else {
      const p = (t - 1.8) / Math.max(0.1, dur - 1.8);
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.02 + p * 0.05);
      // 遠い赤い恒星フレア
      const rg = ctx.createRadialGradient(w * 0.76, h * 0.30, 4, w * 0.76, h * 0.30, 120);
      rg.addColorStop(0, 'rgba(254,202,202,0.72)');
      rg.addColorStop(0.35, 'rgba(185,28,28,0.34)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      this._drawGradedSprite(ctx, this._getImg('space-crew-astronaut'), w * 0.5, h * 0.83, h * (0.48 - p * 0.07), {
        tintColor: 'rgba(147,197,253,1)', tintAlpha: 0.24, darkness: 0.24 + p * 0.14, rimColor: 'rgba(147,197,253,0.45)',
      });
    }
  }

  _sceneShuttleArk(ctx, w, h, t, dur) {
    if (t < 1.7) {
      const p = t / 1.7;
      this._drawCover(ctx, this._getImg('space-bg-normal'), w, h, 1.0 + p * 0.08);
      this._drawAnamorphicFlare(ctx, w, h * 0.5, '125,211,252', p * 0.55, 22);
      this._drawClosingDoors(ctx, w, h, easeOutCubic(p), true, false);
    } else {
      const p = (t - 1.7) / Math.max(0.1, dur - 1.7);
      this._drawCover(ctx, this._getImg('movie-bg-dawn'), w, h, 1.06 - p * 0.04, 0, 8 - p * 10);
      this._drawFloatingDust(ctx, w, h, t, '186,230,253', 0.42);
      this._drawCrewLineup(ctx, w, h, ['space-crew-engineer', 'space-crew-astronaut', 'space-crew-medic'], {
        baseY: h * 0.84, scaleH: h * 0.45, tintColor: 'rgba(125,211,252,1)', tintAlpha: 0.10,
        darkness: 0.12, rimColor: 'rgba(125,211,252,0.8)', spread: 0.27,
      });
    }
  }

  _sceneShuttleSurvivors(ctx, w, h, t, dur) {
    if (t < 1.7) {
      const p = t / 1.7;
      this._drawCover(ctx, this._getImg('space-bg-breach'), w, h, 1.08 + p * 0.08, Math.sin(t * 45) * 2, 0);
      this._drawFloatingDust(ctx, w, h, t, '253,224,71', 0.35);
    } else {
      const p = (t - 1.7) / Math.max(0.1, dur - 1.7);
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.0 + p * 0.05);
      // 脈打つ青い救難信号
      const pulse = 0.25 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 4.5), 2);
      const sg = ctx.createRadialGradient(w * 0.84, h * 0.22, 2, w * 0.84, h * 0.22, 95);
      sg.addColorStop(0, `rgba(103,232,249,${pulse})`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h);
      this._drawCrewLineup(ctx, w, h, ['space-crew-engineer', 'space-crew-medic'], {
        baseY: h * 0.84, scaleH: h * 0.45, tintColor: 'rgba(103,232,249,1)', tintAlpha: 0.14,
        darkness: 0.22, rimColor: 'rgba(103,232,249,0.55)', spread: 0.28,
      });
    }
  }

  _sceneShuttleGhost(ctx, w, h, t, dur) {
    const p = t / dur;
    const red = 0.14 + 0.18 * Math.abs(Math.sin(t * 2.8));
    this._drawCover(ctx, this._getImg('space-bg-red'), w, h, 1.12 - p * 0.12);
    this._drawGradedSprite(ctx, this._getImg('space-crew-engineer'), w * 0.5, h * 0.84, h * (0.48 - p * 0.08), {
      tintColor: 'rgba(220,38,38,1)', tintAlpha: red, darkness: 0.28 + p * 0.16,
    });
  }

  _scenePodHero(ctx, w, h, t, dur) {
    if (t < 1.6) {
      const p = t / 1.6;
      this._drawCover(ctx, this._getImg('space-bg-normal'), w, h, 1.0 + p * 0.06);
      this._drawClosingDoors(ctx, w, h, easeOutCubic(p), true, false);
    } else {
      const p = (t - 1.6) / Math.max(0.1, dur - 1.6);
      this._drawCover(ctx, this._getImg('movie-bg-dawn'), w, h, 1.05 + p * 0.04);
      this._drawCrewLineup(ctx, w, h, ['space-crew-engineer', 'space-crew-astronaut', 'space-crew-medic'], {
        baseY: h * 0.86, scaleH: h * 0.49, tintColor: 'rgba(251,191,36,1)', tintAlpha: 0.18,
        darkness: 0.12, rimColor: 'rgba(251,191,36,0.72)', spread: 0.22,
      });
    }
  }

  _scenePodDrift(ctx, w, h, t, dur) {
    const p = t / dur;
    this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.0 + p * 0.06, p * 8, 0);
    // 窓ガラスに薄く映り込む宇宙服クルー
    this._drawGradedSprite(ctx, this._getImg('space-crew-astronaut'), w * 0.52, h * 0.86, h * 0.54, {
      alpha: 0.42, tintColor: 'rgba(148,163,184,1)', tintAlpha: 0.35, darkness: 0.35, rimColor: 'rgba(125,211,252,0.45)',
    });
    const pulse = 0.2 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4), 3);
    this._drawAnamorphicFlare(ctx, w, h * 0.28, '125,211,252', pulse, 16);
  }

  _sceneLoneWolf(ctx, w, h, t, dur) {
    if (t < 2.2) {
      const p = t / 2.2;
      this._drawCover(ctx, this._getImg('space-bg-red'), w, h, 1.04 + p * 0.08);
      this._drawCrewLineup(ctx, w, h, ['space-crew-astronaut', 'space-crew-engineer'], {
        baseY: h * 0.82, scaleH: h * 0.44, tintColor: 'rgba(153,27,27,1)', tintAlpha: 0.32,
        darkness: 0.26 + p * 0.55, spread: 0.28, alpha: 1 - p * 0.35,
      });
      this._drawClosingDoors(ctx, w, h, easeInOutQuad(Math.max(0, (p - 0.15) / 0.72)), true, true);
    } else {
      const p = (t - 2.2) / Math.max(0.1, dur - 2.2);
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.08 - p * 0.06);
      ctx.fillStyle = `rgba(2, 4, 8, ${0.42 + p * 0.32})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _sceneLabTruth(ctx, w, h, t, dur) {
    if (t < 2.1) {
      // Cut 1：監視カメラOSD＋実写の胞子感染型＆浮遊クラゲ体
      const p = t / 2.1;
      this._drawCover(ctx, this._getImg('space-bg-breach'), w, h, 1.06 + p * 0.08);
      ctx.fillStyle = 'rgba(13, 148, 136, 0.18)';
      ctx.fillRect(0, 0, w, h);
      this._drawGradedSprite(ctx, this._getImg('space-alien-parasite'), w * 0.72, h * 0.74, h * 0.42, {
        alpha: 0.82, tintColor: 'rgba(45,212,191,1)', tintAlpha: 0.16, darkness: 0.22,
      });
      this._drawGradedSprite(ctx, this._getImg('space-mimic-spore'), w * 0.36, h * 0.84, h * 0.48, {
        tintColor: 'rgba(45,212,191,1)', tintAlpha: 0.22, darkness: 0.18, glitch: p > 0.7 ? (p - 0.7) * 1.4 : 0,
      });
      // 監視カメラREC表示
      ctx.save();
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = Math.floor(t * 3) % 2 === 0 ? 'rgba(248,113,113,0.92)' : 'rgba(248,113,113,0.35)';
      ctx.fillText('● REC  BIO-SPECIMEN // CLASSIFIED', 16, h * 0.145);
      ctx.restore();
    } else {
      // Cut 2：実写船医＆機関士の背後に一瞬だけ映り込む実写エイリアン影！
      const p = (t - 2.1) / Math.max(0.1, dur - 2.1);
      this._drawCover(ctx, this._getImg('movie-bg-deep-space'), w, h, 1.02 + p * 0.04);
      const flash = p > 0.34 && p < 0.62 ? 0.46 : 0.08;
      this._drawGradedSprite(ctx, this._getImg('space-alien-xeno'), w * 0.50, h * 0.78, h * 0.56, {
        alpha: flash, tintColor: 'rgba(45,212,191,1)', tintAlpha: 0.38, darkness: 0.25, glitch: p > 0.34 && p < 0.46 ? 0.45 : 0,
      });
      this._drawCrewLineup(ctx, w, h, ['space-crew-medic', 'space-crew-engineer'], {
        baseY: h * 0.86, scaleH: h * 0.44, tintColor: 'rgba(45,212,191,1)', tintAlpha: 0.14,
        darkness: 0.18, rimColor: 'rgba(45,212,191,0.55)', spread: 0.28,
      });
    }
  }

  _sceneBuildingClear(ctx, w, h, t, dur) {
    if (t < 1.6) {
      // Cut 1：本編の暗い金属扉が開き、実写1F朝焼け光が溢れ込む
      const p = t / 1.6;
      this._drawCover(ctx, this._getImg('movie-bg-sunrise-lobby'), w, h, 1.0 + p * 0.06);
      this._drawClosingDoors(ctx, w, h, 1 - easeInOutQuad(p), false, false);
    } else {
      // Cut 2：実写1F朝焼けに包まれた、本編の実写人間たち（救助0人なら不穏な影）
      const p = (t - 1.6) / Math.max(0.1, dur - 1.6);
      this._drawCover(ctx, this._getImg('movie-bg-sunrise-lobby'), w, h, 1.04 + p * 0.06, 0, -p * 8);
      this._drawFloatingDust(ctx, w, h, t, '255,244,200', 0.58);
      const count = Math.min(4, this.rescued);
      if (count > 0) {
        const picked = BUILDING_HUMANS.slice(0, count);
        this._drawCrewLineup(ctx, w, h, picked, {
          baseY: h * 0.85,
          scaleH: h * 0.45,
          tintColor: 'rgba(255, 214, 138, 1)',
          tintAlpha: 0.24,
          darkness: 0.12,
          rimColor: 'rgba(255, 238, 185, 0.9)',
          spread: count === 4 ? 0.20 : 0.26,
          zoomShift: p * 0.03,
        });
      } else {
        this._drawGradedSprite(ctx, this._getImg('mimic-fake-guard'), w * 0.5, h * 0.84, h * 0.46, {
          alpha: p > 0.25 ? 0.45 : 0.15, darkness: 0.45,
        });
      }
    }
  }

  _drawSubtitle(ctx, w, h, barH, text, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const fontSize = clamp(Math.round(w * 0.035), 12, 14);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    const y = h - barH - 26;
    const maxW = w - 36;
    const tw = Math.min(maxW, ctx.measureText(text).width + 26);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.beginPath();
    ctx.roundRect((w - tw) * 0.5, y - 16, tw, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.5, y + 0.5, maxW - 12);
    ctx.restore();
  }

  _drawTitleCard(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const cy = h * 0.24;
    const isLightBg = this.script.scene === 'building_clear';
    ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isLightBg ? '#78350f' : (this.script.accent || '#7dd3fc');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.script.badge, w * 0.5, cy - 18);

    const titleSize = clamp(Math.round(w * 0.056), 18, 24);
    ctx.font = `900 ${titleSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    ctx.shadowColor = isLightBg ? 'rgba(255, 251, 235, 0.92)' : (this.script.accent || '#38bdf8');
    ctx.shadowBlur = isLightBg ? 12 : 20;
    ctx.fillStyle = isLightBg ? '#292524' : '#ffffff';
    ctx.fillText(this.script.title, w * 0.5, cy + 12, w - 28);
    ctx.restore();
  }
}
