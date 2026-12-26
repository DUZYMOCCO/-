/**
 * 深夜コンビニ・四番街店 — レジ視点・防犯カメラ・裏口監視・朝の光 Canvas2D レンダラー
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export class KonbiniRenderer {
  constructor(canvas, cctvCanvas = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 360;
    this.height = 480;
    this.cctvCanvas = cctvCanvas;
    this.cctvCtx = cctvCanvas ? cctvCanvas.getContext('2d') : null;
    this.cctvWidth = 200;
    this.cctvHeight = 150;
    this.dpr = 1;
    this.time = 0;
    this.assets = {};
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
      d[i + 3] = 30;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  setAssets(assets) {
    this.assets = assets || {};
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
  }

  resizeCctv(width, height) {
    if (!this.cctvCanvas || !this.cctvCtx) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cctvWidth = w;
    this.cctvHeight = h;
    this.cctvCanvas.width = Math.floor(w * dpr);
    this.cctvCanvas.height = Math.floor(h * dpr);
    this.cctvCanvas.style.width = `${w}px`;
    this.cctvCanvas.style.height = `${h}px`;
    this.cctvCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  renderCctvFeed(game) {
    if (!this.cctvCtx) return;
    const ctx = this.cctvCtx;
    const w = this.cctvWidth;
    const h = this.cctvHeight;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    this._renderCctv(ctx, w, h, game, true);

    if (game.phase === 'gameover') {
      ctx.fillStyle = `rgba(6, 12, 8, ${Math.floor(this.time * 10) % 2 === 0 ? 0.72 : 0.45})`;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f87171';
      ctx.font = '900 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NO SIGNAL', w * 0.5, h * 0.5);
    }

    this._drawVignette(ctx, w, h, true);
    ctx.restore();
  }

  _getImg(key) {
    const im = this.assets[key];
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  _drawCover(ctx, img, w, h, zoom = 1, offsetY = 0) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.5 + offsetY, dw, dh);
  }

  render(game, dt = 0.016) {
    this.time += dt;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    let sx = 0;
    let sy = 0;
    if (game.phase === 'gameover') {
      const decay = clamp(1.1 - game.phaseTime * 1.1, 0.14, 1.0);
      sx = Math.sin(this.time * 135) * 13 * decay;
      sy = Math.cos(this.time * 118) * 9 * decay;
    } else if (game.lightFlicker > 0.05) {
      sx = Math.sin(this.time * 80) * 3 * game.lightFlicker;
    }
    ctx.translate(sx, sy);

    if (game.phase === 'playing' && game.viewMode === 'backdoor') {
      this._renderBackdoor(ctx, w, h, game);
    } else if (game.phase === 'playing' && game.viewMode === 'cctv') {
      this._renderCctv(ctx, w, h, game);
    } else {
      this._renderCounter(ctx, w, h, game);
    }

    if (game.phase === 'gameover') {
      this._drawJumpScare(ctx, w, h, game);
    } else if (game.phase === 'dawn') {
      this._drawDawnLight(ctx, w, h, game);
    }

    // 蛍光灯が消えた分の暗さ＋不安定な明滅
    if (game.phase !== 'dawn' && game.phase !== 'gameover') {
      const ratio = game.lights / Math.max(1, game.maxLights);
      let dim = (1 - ratio) * 0.48;
      if (game.lights <= 1 && Math.sin(this.time * 27) * Math.sin(this.time * 9) > 0.62) {
        dim += 0.24;
      }
      if (game.lightFlicker > 0.05) {
        dim += Math.sin(this.time * 42) > 0 ? 0.35 * game.lightFlicker : 0.05;
      }
      if (dim > 0.01) {
        ctx.fillStyle = `rgba(3, 6, 10, ${clamp(dim, 0, 0.78)})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    this._drawVignette(ctx, w, h, game.viewMode === 'cctv');
    ctx.restore();
  }

  _drawCustomerSprite(ctx, w, h, img, progress, isCctv = false, hasShadow = true, compact = false) {
    if (!img) return null;
    const ease = 1 - Math.pow(1 - clamp(progress, 0, 1), 3);
    const scale = 0.68 + ease * 0.32;
    const breathe = Math.sin(this.time * 2.1) * (compact ? 1.5 : 2.5);
    let fh;
    let bottomY;
    if (isCctv && compact) {
      fh = h * 0.86 * scale;
      bottomY = h * 0.98 + breathe;
    } else {
      const trayH = 56;
      const stageH = Math.max(120, h - trayH);
      fh = stageH * 0.90 * scale;
      bottomY = h - trayH + 8 + (1 - ease) * (-stageH * 0.08) + breathe;
    }
    const fw = fh * (384 / 512);
    const cx = w * 0.5;
    const topY = bottomY - fh;

    // 影の有無（「影のない客」ルールがスマホで一目でわかるよう純Canvas2Dで描写・iOS Safari互換）
    if (hasShadow && !isCctv) {
      ctx.save();
      // 床に落ちる濃密な足元・胴体シルエット影
      const floorShadow = ctx.createRadialGradient(
        cx - fw * 0.24,
        bottomY - fh * 0.05,
        fw * 0.06,
        cx - fw * 0.24,
        bottomY - fh * 0.05,
        fw * 0.62
      );
      floorShadow.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
      floorShadow.addColorStop(0.55, 'rgba(0, 0, 0, 0.44)');
      floorShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = floorShadow;
      ctx.beginPath();
      ctx.ellipse(cx - fw * 0.22, bottomY - fh * 0.04, fw * 0.54, fh * 0.25, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // 背後に少しズレて落ちる濃い影（頭部＋胴体の楕円グラデーション）
      const bodyX = cx - fw * 0.24;
      const bodyY = topY + fh * 0.62;
      const bodyGrad = ctx.createRadialGradient(bodyX, bodyY, fw * 0.06, bodyX, bodyY, fw * 0.42);
      bodyGrad.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
      bodyGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.36)');
      bodyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(bodyX, bodyY, fw * 0.34, fh * 0.38, -0.08, 0, Math.PI * 2);
      ctx.fill();

      const headX = cx - fw * 0.22;
      const headY = topY + fh * 0.20;
      const headGrad = ctx.createRadialGradient(headX, headY, fw * 0.02, headX, headY, fw * 0.22);
      headGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
      headGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.32)');
      headGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.ellipse(headX, headY, fw * 0.17, fh * 0.16, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (isCctv) {
      ctx.filter = 'grayscale(1) contrast(1.25) brightness(0.92)';
      ctx.globalAlpha = 0.9;
    }
    ctx.drawImage(img, cx - fw * 0.5, topY, fw, fh);
    ctx.restore();

    return { cx, topY, bottomY, fw, fh };
  }

  _drawCounterTray(ctx, w, h, cust, isCctv = false) {
    const trayH = 56;
    const trayY = h - trayH;
    ctx.save();
    ctx.fillStyle = isCctv ? 'rgba(10, 18, 16, 0.88)' : 'rgba(11, 15, 22, 0.9)';
    ctx.fillRect(0, trayY, w, trayH);
    ctx.strokeStyle = isCctv ? 'rgba(74, 222, 128, 0.35)' : 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, trayY);
    ctx.lineTo(w, trayY);
    ctx.stroke();

    if (!cust) {
      ctx.restore();
      return;
    }

    const it = cust.item;
    const cardW = Math.min(w - 20, 300);
    const cardH = 40;
    const cx = (w - cardW) * 0.5;
    const cy = trayY + (trayH - cardH) * 0.5;

    ctx.fillStyle = isCctv ? 'rgba(14, 28, 22, 0.9)' : 'rgba(20, 27, 38, 0.95)';
    ctx.strokeStyle = isCctv ? 'rgba(74, 222, 128, 0.45)' : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '20px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(it.icon, cx + 10, cy + cardH * 0.5 + 1);

    ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillStyle = isCctv ? '#bbf7d0' : '#f1f5f9';
    ctx.fillText(it.name, cx + 38, cy + cardH * 0.5 + 0.5);

    const priceText = `¥${it.price.toLocaleString()}`;
    ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = isCctv ? '#86efac' : '#fde68a';
    ctx.fillText(priceText, cx + cardW - 12, cy + cardH * 0.5 + 0.5);
    ctx.restore();
  }

  _drawSpeechBubble(ctx, w, h, text) {
    if (!text) return;
    ctx.save();
    ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    const lineH = 18;
    const maxTextW = Math.max(120, Math.min(w - 40, 340));
    const lines = wrapText(ctx, text, maxTextW);
    const bw = Math.min(w - 24, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 24);
    const bh = lines.length * lineH + 12;
    const bx = (w - bw) * 0.5;
    // レジトレイ（56px）のすぐ上に固定し、どの画面比率でも絶対に顔へ被らせない
    const by = h - 56 - bh - 8;

    ctx.fillStyle = 'rgba(10, 15, 24, 0.90)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 11);
    ctx.fill();
    ctx.stroke();

    // 上向きの小さなしっぽ（お客さんの方向を指す）
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 6, by);
    ctx.lineTo(w * 0.5, by - 7);
    ctx.lineTo(w * 0.5 + 6, by);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      ctx.fillText(ln, w * 0.5, by + 6 + lineH * i + lineH * 0.5);
    });
    ctx.restore();
  }

  _renderCounter(ctx, w, h, game) {
    const bg = this._getImg('bg-counter');
    if (bg) this._drawCover(ctx, bg, w, h);
    else {
      ctx.fillStyle = '#0b1016';
      ctx.fillRect(0, 0, w, h);
    }

    // タイトル背景のうっすらホラー演出
    if (game.phase === 'title') {
      const smile = this._getImg('anom-smile');
      if (smile) {
        ctx.save();
        ctx.globalAlpha = 0.28 + Math.sin(this.time * 1.4) * 0.08;
        const fh = h * 0.56;
        const fw = fh * (384 / 512);
        ctx.drawImage(smile, w * 0.5 - fw * 0.5, h * 0.78 - fh, fw, fh);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(4, 8, 14, 0.42)';
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const cust = game.currentCustomer;
    if (cust) {
      const img = this._getImg(cust.portrait);
      this._drawCustomerSprite(ctx, w, h, img, game.approachProgress, false, cust.hasShadow, false);
      if (game.approachProgress >= 0.55) {
        this._drawSpeechBubble(ctx, w, h, cust.line);
      }
    }
    this._drawCounterTray(ctx, w, h, cust, false);
  }

  _renderCctv(ctx, w, h, game, compact = false) {
    const bg = this._getImg('bg-counter');
    ctx.save();
    if (bg) {
      ctx.filter = game.hasHdCctv
        ? 'grayscale(0.85) sepia(0.18) hue-rotate(85deg) contrast(1.18) brightness(0.96)'
        : 'grayscale(1) sepia(0.28) hue-rotate(85deg) contrast(1.22) brightness(0.82)';
      this._drawCover(ctx, bg, w, h, compact ? 1.06 : 1.09, compact ? -4 : -12);
    } else {
      ctx.fillStyle = '#07120d';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    const cust = game.currentCustomer;
    if (cust) {
      if (cust.cctvMode === 'invisible') {
        // カメラには一切映らない（無人の店内！）
      } else if (cust.cctvMode === 'distorted') {
        const ghost = this._getImg('anom-cctv') || this._getImg('anom-smile');
        const jitter = Math.sin(this.time * 42) * (compact ? 2.2 : 3);
        ctx.save();
        ctx.translate(jitter, 0);
        this._drawCustomerSprite(ctx, w, h, ghost, game.approachProgress, true, false, compact);
        ctx.restore();
      } else {
        const img = this._getImg(cust.portrait);
        this._drawCustomerSprite(ctx, w, h, img, game.approachProgress, true, false, compact);
      }
    }

    // 緑がかった監視カメラティント＋走査線
    ctx.fillStyle = game.hasHdCctv ? 'rgba(18, 42, 28, 0.16)' : 'rgba(16, 40, 26, 0.26)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.4);
    }

    // ノイズ粒子
    const ox = Math.floor(Math.random() * 64);
    const oy = Math.floor(Math.random() * 64);
    const isAnomOnCam = cust && cust.cctvMode !== 'normal';
    ctx.save();
    ctx.globalAlpha = isAnomOnCam && game.hasHdCctv ? 0.52 : game.hasHdCctv ? 0.18 : 0.34;
    for (let x = -ox; x < w; x += 128) {
      for (let y = -oy; y < h; y += 128) {
        ctx.drawImage(this.grainTex, x, y);
      }
    }
    ctx.restore();

    // カメラオーバーレイUI（● REC / CAM-01 / 時刻）
    ctx.save();
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.55)';
    ctx.lineWidth = compact ? 1.5 : 2;
    const m = compact ? 8 : 14;
    const cl = compact ? 12 : 18;
    const bot = compact ? h - m : h - 70;
    ctx.beginPath();
    ctx.moveTo(m, m + cl); ctx.lineTo(m, m); ctx.lineTo(m + cl, m);
    ctx.moveTo(w - m - cl, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + cl);
    ctx.moveTo(m, bot - cl); ctx.lineTo(m, bot); ctx.lineTo(m + cl, bot);
    ctx.moveTo(w - m - cl, bot); ctx.lineTo(w - m, bot); ctx.lineTo(w - m, bot - cl);
    ctx.stroke();

    const recBlink = Math.floor(this.time * 2) % 2 === 0;
    const recY = compact ? 18 : 32;
    if (recBlink) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(compact ? 17 : 30, recY, compact ? 3.5 : 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = compact
      ? '800 10px ui-monospace, SFMono-Regular, Menlo, monospace'
      : '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#dcfce7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(compact ? 'REC CAM-01' : 'REC  CAM-01', compact ? 24 : 42, recY);
    ctx.textAlign = 'right';
    ctx.fillText(game.getClockText(), w - (compact ? 14 : 24), recY);

    if (isAnomOnCam && game.hasHdCctv) {
      const bw = compact ? Math.min(w - 16, 114) : 132;
      const bh = compact ? 18 : 22;
      const by = compact ? h - bh - 10 : 52;
      ctx.fillStyle = 'rgba(185, 28, 28, 0.88)';
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - bw * 0.5, by, bw, bh, 5);
      ctx.fill();
      ctx.fillStyle = '#fef2f2';
      ctx.textAlign = 'center';
      ctx.font = compact
        ? '800 10px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif'
        : '800 12px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText('⚠ 映像ノイズ検知', w * 0.5, by + bh * 0.5 + 0.5);
    }
    ctx.restore();

    if (!compact) {
      this._drawCounterTray(ctx, w, h, cust, true);
    }
  }

  _renderBackdoor(ctx, w, h, game) {
    const bg = this._getImg('bg-backdoor');
    if (bg) this._drawCover(ctx, bg, w, h);
    else {
      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, w, h);
    }

    if (game.backdoorState !== 'closed') {
      const openWide = game.backdoorState === 'open';
      const slitW = openWide ? w * 0.24 : w * 0.14;
      ctx.fillStyle = 'rgba(2, 4, 6, 0.92)';
      ctx.fillRect(w * 0.5 - slitW * 0.5, h * 0.16, slitW, h * 0.68);

      const entity = this._getImg('anom-backdoor');
      if (entity) {
        ctx.save();
        const fh = h * 0.62;
        const fw = fh * (384 / 512);
        const shift = openWide ? 0 : fw * 0.12;
        ctx.globalAlpha = clamp(1 - game.backdoorCloseProgress * 0.72, 0.28, 0.98);
        ctx.drawImage(entity, w * 0.5 - fw * 0.5 + shift, h * 0.18, fw, fh);
        ctx.restore();
      }

      // 睨んで閉める進捗リング
      const cx = w * 0.5;
      const cy = h * 0.52;
      const r = 46;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 16, 0.72)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * game.backdoorCloseProgress);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('見張り中', cx, cy - 8);
      ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`${Math.round(game.backdoorCloseProgress * 100)}%`, cx, cy + 12);
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 16, 0.72)';
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 88, h * 0.78, 176, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('裏口は閉まっている', w * 0.5, h * 0.78 + 15);
      ctx.restore();
    }
  }

  _drawJumpScare(ctx, w, h, game) {
    const t = game.phaseTime;
    const key = game.gameOverPortrait || 'anom-smile';
    const img = this._getImg(key) || this._getImg('anom-smile') || this._getImg('anom-backdoor');
    const lunge = clamp(t / 0.28, 0, 1);
    const scale = 0.9 + Math.pow(lunge, 0.6) * 1.45;
    if (img) {
      const dh = h * 0.96 * scale;
      const dw = dh * (384 / 512);
      const cx = w * 0.5 + Math.sin(this.time * 120) * 10;
      const topY = h * 0.52 - dh * 0.28;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(img, cx - dw * 0.5 - 12, topY, dw, dh);
      ctx.drawImage(img, cx - dw * 0.5 + 12, topY, dw, dh);
      ctx.globalAlpha = 1;
      ctx.drawImage(img, cx - dw * 0.5, topY, dw, dh);
      ctx.restore();
    }
    const strobe = t < 0.5 && Math.floor(t * 28) % 2 === 0;
    if (strobe) {
      ctx.fillStyle = 'rgba(210, 18, 28, 0.44)';
      ctx.fillRect(0, 0, w, h);
    } else if (t < 0.8) {
      ctx.fillStyle = `rgba(110, 8, 16, ${0.42 * (1 - t / 0.8)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawDawnLight(ctx, w, h, game) {
    const p = clamp(game.phaseTime * 1.1, 0, 1);
    ctx.save();
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.34, 16, w * 0.5, h * 0.34, h * 0.82);
    grad.addColorStop(0, `rgba(255, 248, 212, ${0.86 * p})`);
    grad.addColorStop(0.45, `rgba(255, 224, 152, ${0.48 * p})`);
    grad.addColorStop(1, `rgba(255, 196, 120, ${0.1 * p})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  _drawVignette(ctx, w, h, isCctv) {
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.25, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, isCctv ? 'rgba(0, 12, 6, 0.65)' : 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}
