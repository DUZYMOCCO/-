/**
 * 真夜中の校舎 — 一人称懐中電灯・3種のおばけ・ロッカー隙間覗き Canvas2D レンダラー
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const GHOST_SPRITES = {
  patrol: 'entity-stalker',
  shadow_glare: 'entity-shadow',
  statue_girl: 'entity-girl',
};

export class SchoolRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 360;
    this.height = 480;
    this.dpr = 1;
    this.time = 0;
    this.assets = {};

    this.beamX = 0.5;
    this.beamY = 0.5;
    this.targetBeamX = 0.5;
    this.targetBeamY = 0.5;

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = 360;
    this.maskCanvas.height = 480;
    this.maskCtx = this.maskCanvas.getContext('2d');

    this.grainTex = this._buildGrainTexture();
  }

  _buildGrainTexture() {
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

  setBeamTarget(nx, ny) {
    this.targetBeamX = clamp(nx, 0.05, 0.95);
    this.targetBeamY = clamp(ny, 0.08, 0.92);
  }

  resetBeamCenter() {
    this.beamX = 0.5;
    this.beamY = 0.5;
    this.targetBeamX = 0.5;
    this.targetBeamY = 0.5;
  }

  getBeamNorm() {
    return { x: this.beamX, y: this.beamY };
  }

  resize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.maskCanvas.width = Math.max(180, Math.floor(w * 0.5));
    this.maskCanvas.height = Math.max(240, Math.floor(h * 0.5));
  }

  _getImg(key) {
    const im = this.assets[key];
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  _drawCover(ctx, img, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
  }

  getBeamRadius(game) {
    return Math.min(this.width, this.height) * (game && game.wideBeam ? 0.43 : 0.34);
  }

  isHotspotLit(game, hs) {
    if (!game.lightOn || game.hiding) return false;
    const bx = this.beamX * this.width;
    const by = this.beamY * this.height;
    const hx = hs.x * this.width;
    const hy = hs.y * this.height;
    return Math.hypot(hx - bx, hy - by) <= this.getBeamRadius(game) * 0.96;
  }

  render(game, dt = 0.016) {
    this.time += dt;
    if (!game.paused) {
      const follow = Math.min(1, dt * 13);
      this.beamX += (this.targetBeamX - this.beamX) * follow;
      this.beamY += (this.targetBeamY - this.beamY) * follow;
    }

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    let shakeX = 0;
    let shakeY = 0;
    if (game.phase === 'playing' && (game.stalkerState === 'hunt' || game.stalkerState === 'passing')) {
      const m = game.stalkerState === 'hunt' ? 2.4 : 1.4;
      shakeX = Math.sin(this.time * 48) * m;
      shakeY = Math.cos(this.time * 41) * m * 0.7;
    }
    if (game.scareFlash > 0.1) {
      shakeX += Math.sin(this.time * 95) * 6 * game.scareFlash;
      shakeY += Math.cos(this.time * 88) * 4 * game.scareFlash;
    }
    if (game.phase === 'gameover') {
      const decay = clamp(1.15 - game.phaseTime * 1.1, 0.14, 1.0);
      shakeX = Math.sin(this.time * 145) * 14 * decay;
      shakeY = Math.cos(this.time * 125) * 10 * decay;
    }
    ctx.translate(shakeX, shakeY);

    const room = game.getRoom();
    if (game.hiding) {
      this._renderLockerPOV(ctx, w, h, game);
    } else {
      this._renderRoom(ctx, w, h, game, room);
    }

    if (game.scareFlash > 0.01 && game.phase === 'playing') {
      ctx.fillStyle = `rgba(180, 18, 28, ${game.scareFlash * 0.24})`;
      ctx.fillRect(0, 0, w, h);
    }

    // おばけ種類ごとの鼓動ビネット
    if (game.phase === 'playing' && game.stalkerState !== 'calm') {
      const speed = game.stalkerState === 'near' ? 4.5 : 8.5;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * speed);
      const strength = game.stalkerState === 'near' ? 0.2 : 0.42;
      const col =
        game.ghostType === 'shadow_glare'
          ? '108, 36, 175'
          : game.ghostType === 'statue_girl'
          ? '165, 198, 225'
          : '165, 16, 22';
      const rv = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.2, w * 0.5, h * 0.5, h * 0.72);
      rv.addColorStop(0, 'rgba(0,0,0,0)');
      rv.addColorStop(1, `rgba(${col}, ${strength * (0.55 + 0.45 * pulse)})`);
      ctx.fillStyle = rv;
      ctx.fillRect(0, 0, w, h);
    }

    if (game.phase === 'gameover') {
      this._drawJumpScare(ctx, w, h, game);
    }

    if (game.phase === 'clear') {
      const p = clamp(game.phaseTime * 1.15, 0, 1);
      const isTrue = game.ending === 'true';
      ctx.save();

      // 開いた非常シャッターの開口部から差し込む朝の光
      const dx = w * 0.30;
      const dy = h * 0.24;
      const dw = w * 0.40;
      const dh = h * 0.36;
      const doorGrad = ctx.createLinearGradient(0, dy, 0, dy + dh);
      if (isTrue) {
        doorGrad.addColorStop(0, `rgba(255, 248, 214, ${0.95 * p})`);
        doorGrad.addColorStop(0.65, `rgba(255, 224, 152, ${0.82 * p})`);
        doorGrad.addColorStop(1, `rgba(255, 198, 120, ${0.45 * p})`);
      } else {
        doorGrad.addColorStop(0, `rgba(226, 242, 255, ${0.92 * p})`);
        doorGrad.addColorStop(0.65, `rgba(182, 214, 244, ${0.76 * p})`);
        doorGrad.addColorStop(1, `rgba(148, 190, 232, ${0.38 * p})`);
      }
      ctx.fillStyle = doorGrad;
      ctx.fillRect(dx, dy, dw, dh);

      // 昇降口に伸びる斜めの朝日の光条
      const shaftGrad = ctx.createLinearGradient(w * 0.5, dy + dh * 0.2, w * 0.5, h);
      if (isTrue) {
        shaftGrad.addColorStop(0, `rgba(255, 238, 186, ${0.48 * p})`);
        shaftGrad.addColorStop(1, 'rgba(255, 210, 140, 0)');
      } else {
        shaftGrad.addColorStop(0, `rgba(205, 230, 255, ${0.42 * p})`);
        shaftGrad.addColorStop(1, 'rgba(165, 205, 245, 0)');
      }
      ctx.fillStyle = shaftGrad;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + dw, dy);
      ctx.lineTo(w * 0.92, h);
      ctx.lineTo(w * 0.08, h);
      ctx.closePath();
      ctx.fill();

      // 朝の逆光グロウ
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 12, w * 0.5, h * 0.42, h * 0.72);
      grad.addColorStop(0, isTrue ? `rgba(255, 250, 224, ${0.52 * p})` : `rgba(214, 234, 255, ${0.46 * p})`);
      grad.addColorStop(1, isTrue ? `rgba(255, 206, 130, ${0.08 * p})` : `rgba(150, 192, 235, ${0.06 * p})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    this._drawAtmosphere(ctx, w, h, game.phase === 'gameover');
    ctx.restore();
  }

  _renderRoom(ctx, w, h, game, room) {
    const bg = this._getImg(room.bgKey);
    if (bg) this._drawCover(ctx, bg, w, h);
    else {
      ctx.fillStyle = '#0d1118';
      ctx.fillRect(0, 0, w, h);
    }
    if (room.tint) {
      ctx.fillStyle = room.tint;
      ctx.fillRect(0, 0, w, h);
    }

    if (game.phase === 'title') {
      const st = this._getImg('entity-stalker');
      if (st) {
        const fh = h * 0.52;
        const fw = fh * (384 / 512);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.drawImage(st, w * 0.5 - fw * 0.5, h * 0.72 - fh, fw, fh);
        ctx.restore();
      }
    }

    // ---- 暗幕＆懐中電灯コーン ----
    const flicker =
      game.stalkerState === 'hunt' && Math.sin(this.time * 32) * Math.sin(this.time * 11) > 0.55
        ? 0.84
        : 1.0;
    const beamX = game.phase === 'title' ? 0.5 + Math.sin(this.time * 0.9) * 0.12 : this.beamX;
    const beamY = game.phase === 'title' ? 0.46 + Math.cos(this.time * 0.7) * 0.08 : this.beamY;
    const bx = beamX * w;
    const by = beamY * h;
    const radius = this.getBeamRadius(game) * flicker;

    const mc = this.maskCanvas;
    const mg = this.maskCtx;
    const sx = mc.width / w;
    const sy = mc.height / h;

    mg.save();
    mg.globalCompositeOperation = 'source-over';
    mg.clearRect(0, 0, mc.width, mc.height);
    const darkAlpha =
      game.phase === 'clear'
        ? Math.max(0, 0.93 * (1 - game.phaseTime * 1.4))
        : game.lightOn
        ? 0.93
        : 0.89;
    mg.fillStyle = `rgba(2, 4, 8, ${darkAlpha})`;
    mg.fillRect(0, 0, mc.width, mc.height);

    if (game.lightOn) {
      mg.globalCompositeOperation = 'destination-out';
      const grad = mg.createRadialGradient(
        bx * sx,
        by * sy,
        radius * 0.08 * sx,
        bx * sx,
        by * sy,
        radius * sx
      );
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.88)');
      grad.addColorStop(0.78, 'rgba(0,0,0,0.34)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      mg.fillStyle = grad;
      mg.fillRect(0, 0, mc.width, mc.height);
    } else if (game.phase === 'playing') {
      mg.globalCompositeOperation = 'destination-out';
      const mgrad = mg.createRadialGradient(
        mc.width * 0.5,
        mc.height * 0.42,
        10,
        mc.width * 0.5,
        mc.height * 0.42,
        mc.width * 0.55
      );
      mgrad.addColorStop(0, 'rgba(0,0,0,0.22)');
      mgrad.addColorStop(1, 'rgba(0,0,0,0)');
      mg.fillStyle = mgrad;
      mg.fillRect(0, 0, mc.width, mc.height);
    }
    mg.restore();

    ctx.drawImage(mc, 0, 0, w, h);

    if (game.lightOn) {
      const warm = ctx.createRadialGradient(bx, by, 4, bx, by, radius * 0.85);
      warm.addColorStop(0, `rgba(255, 246, 214, ${0.14 * flicker})`);
      warm.addColorStop(1, 'rgba(255, 240, 200, 0)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, w, h);
    }

    // ---- 室内出現型おばけ（暗幕の上から気配・眼が見える！） ----
    if (game.phase === 'playing' && game.stalkerState === 'hunt') {
      if (game.ghostType === 'shadow_glare') {
        this._drawShadowGlare(ctx, w, h, game);
      } else if (game.ghostType === 'statue_girl') {
        this._drawStatueGirl(ctx, w, h, game);
      }
    }

    // ---- 調査ホットスポット ----
    if (game.phase === 'playing') {
      const spots = game.getActiveHotspots();
      for (const hs of spots) {
        const hx = hs.x * w;
        const hy = hs.y * h;
        const lit = this.isHotspotLit(game, hs);
        if (!lit) continue;

        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2 + hs.x * 10);
        const isItem = hs.kind === 'key' || hs.kind === 'bulb' || hs.kind === 'nametag';
        const isExitReady = hs.kind === 'exit' && game.keys.size >= 3;
        const isDone = !isItem && !isExitReady && game.examined.has(hs.id);

        // 調べる前に中身（鍵・電球・名札）をアイコンでネタバレさせない
        const iconPrefix = isExitReady ? '🚪 ' : '';
        const chipText = `${iconPrefix}${hs.label}${isDone ? ' ✓' : ''}`;

        ctx.save();
        const col = isExitReady ? '253, 224, 71' : isDone ? '148, 163, 184' : '226, 232, 240';
        const ringR = isDone ? 13 : 16 + pulse * 6;
        const alphaBase = isDone ? 0.35 : 0.56 + 0.32 * pulse;
        ctx.strokeStyle = `rgba(${col}, ${alphaBase})`;
        ctx.lineWidth = isExitReady ? 2.4 : isDone ? 1.2 : 1.6;
        ctx.beginPath();
        ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(${col}, ${isDone ? 0.45 : 0.9})`;
        ctx.beginPath();
        ctx.arc(hx, hy, isDone ? 3 : 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
        const tw = ctx.measureText(chipText).width;
        const lw = tw + 16;
        const lh = 24;
        const lx = clamp(hx - lw * 0.5, 8, w - lw - 8);
        const ly = Math.max(8, hy - ringR - lh - 6);
        ctx.fillStyle = isDone ? 'rgba(10, 14, 20, 0.72)' : 'rgba(10, 14, 20, 0.88)';
        ctx.strokeStyle = `rgba(${col}, ${isDone ? 0.36 : 0.7})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(lx, ly, lw, lh, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isDone ? '#94a3b8' : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(chipText, lx + lw * 0.5, ly + lh * 0.5 + 0.5);
        ctx.restore();
      }
    }
  }

  _drawShadowGlare(ctx, w, h, game) {
    const img = this._getImg('entity-shadow') || this._getImg('entity-stalker');
    const prog = 1 - clamp(game.stalkerTimer / Math.max(0.01, game.stalkerMaxTimer), 0, 1);
    const scale = 0.55 + prog * 0.42;
    const gx = game.ghostX * w;
    const gy = game.ghostY * h;
    const fh = h * 0.64 * scale;
    const fw = fh * (384 / 512);
    const jx = game.shadowBeingLit ? Math.sin(this.time * 75) * 6 : Math.sin(this.time * 12) * 2;

    if (img) {
      ctx.save();
      ctx.globalAlpha = game.shadowBeingLit ? Math.max(0.35, 1 - game.shadowBurnProgress * 0.65) : 0.86;
      ctx.drawImage(img, gx - fw * 0.5 + jx, gy - fh * 0.45, fw, fh);
      ctx.restore();
    }

    // 照らすべきターゲット＋焼き払い進捗アーク
    ctx.save();
    const ringR = Math.min(w, h) * 0.14;
    ctx.strokeStyle = game.shadowBeingLit ? 'rgba(253, 224, 71, 0.9)' : 'rgba(192, 132, 252, 0.68)';
    ctx.lineWidth = game.shadowBeingLit ? 4 : 2;
    ctx.beginPath();
    ctx.arc(gx, gy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (game.shadowBurnProgress > 0.01) {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(gx, gy, ringR + 5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * game.shadowBurnProgress);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawStatueGirl(ctx, w, h, game) {
    const img = this._getImg('entity-girl') || this._getImg('entity-stalker');
    const gx = game.ghostX * w;
    const fh = h * 0.72;
    const fw = fh * (384 / 512);
    const topY = h * 0.18;

    ctx.save();
    // 消灯中なら静かに薄れて消えていく
    ctx.globalAlpha = game.lightOn ? 0.94 : 0.34;
    if (img) {
      const jitter = game.lightOn ? Math.sin(this.time * 52) * 3.5 : 0;
      ctx.drawImage(img, gx - fw * 0.5 + jitter, topY, fw, fh);
    }
    ctx.restore();
  }

  _renderLockerPOV(ctx, w, h, game) {
    const hall = this._getImg('bg-hallway');
    if (hall) this._drawCover(ctx, hall, w, h);
    else {
      ctx.fillStyle = '#070a0f';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = 'rgba(2, 4, 8, 0.52)';
    ctx.fillRect(0, 0, w, h);

    if (game.stalkerState === 'passing') {
      const st = this._getImg(GHOST_SPRITES[game.ghostType] || 'entity-stalker');
      if (st) {
        const p = game.stalkerPassProgress;
        let xNorm;
        if (p < 0.36) xNorm = -0.25 + (p / 0.36) * 0.75;
        else if (p < 0.64) xNorm = 0.50 + Math.sin(this.time * 18) * 0.008;
        else xNorm = 0.50 + ((p - 0.64) / 0.36) * 0.85;
        const fh = h * 0.88;
        const fw = fh * (384 / 512);
        ctx.drawImage(st, xNorm * w - fw * 0.5, h * 0.14, fw, fh);
      }
    }

    const locker = this._getImg('bg-locker-pov');
    if (locker) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      this._drawCover(ctx, locker, w, h);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(3, 5, 8, 0.88)';
    ctx.fillRect(0, 0, w, h * 0.29);
    ctx.fillRect(0, h * 0.56, w, h * 0.44);
    ctx.fillRect(0, 0, w * 0.14, h);
    ctx.fillRect(w * 0.86, 0, w * 0.14, h);

    const slats = 6;
    const bandTop = h * 0.29;
    const bandH = h * 0.27;
    const step = bandH / slats;
    for (let i = 0; i < slats; i++) {
      ctx.fillStyle = 'rgba(6, 8, 12, 0.86)';
      ctx.fillRect(0, bandTop + i * step, w, step * 0.36);
      ctx.fillStyle = 'rgba(130, 140, 150, 0.14)';
      ctx.fillRect(0, bandTop + i * step + step * 0.36, w, 1.2);
    }

    if (game.lightOn && game.stalkerState === 'passing') {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 18);
      ctx.fillStyle = `rgba(220, 38, 38, ${0.14 + 0.18 * pulse})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawJumpScare(ctx, w, h, game) {
    const t = game.phaseTime;
    const key = GHOST_SPRITES[game.gameOverGhost] || 'entity-stalker';
    const img = this._getImg(key) || this._getImg('entity-stalker');
    const lunge = clamp(t / 0.32, 0, 1);
    const scale = 0.85 + Math.pow(lunge, 0.65) * 1.55;
    if (img) {
      const dh = h * 0.98 * scale;
      const dw = dh * (384 / 512);
      const cx = w * 0.5 + Math.sin(this.time * 125) * 10;
      const topY = h * 0.52 - dh * 0.28;
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.drawImage(img, cx - dw * 0.5 - 14, topY, dw, dh);
      ctx.drawImage(img, cx - dw * 0.5 + 14, topY, dw, dh);
      ctx.globalAlpha = 1;
      ctx.drawImage(img, cx - dw * 0.5, topY, dw, dh);
      ctx.restore();
    }
    const strobe = t < 0.55 && Math.floor(t * 28) % 2 === 0;
    if (strobe) {
      ctx.fillStyle = 'rgba(200, 16, 26, 0.42)';
      ctx.fillRect(0, 0, w, h);
    } else if (t < 0.8) {
      ctx.fillStyle = `rgba(110, 8, 16, ${0.42 * (1 - t / 0.8)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawAtmosphere(ctx, w, h, isGameOver) {
    const ox = Math.floor(Math.random() * 64);
    const oy = Math.floor(Math.random() * 64);
    ctx.save();
    ctx.globalAlpha = isGameOver ? 0.55 : 0.26;
    for (let x = -ox; x < w; x += 128) {
      for (let y = -oy; y < h; y += 128) {
        ctx.drawImage(this.grainTex, x, y);
      }
    }
    ctx.restore();

    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.24, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}
