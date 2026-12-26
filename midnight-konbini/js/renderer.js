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

  _computeCoverRect(img, w, h, zoom = 1, offsetY = 0) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    return {
      dx: (w - dw) * 0.5,
      dy: (h - dh) * 0.5 + offsetY,
      dw,
      dh,
    };
  }

  _drawCover(ctx, img, w, h, zoom = 1, offsetY = 0) {
    const r = this._computeCoverRect(img, w, h, zoom, offsetY);
    ctx.drawImage(img, r.dx, r.dy, r.dw, r.dh);
    return r;
  }

  _drawRainSilhouette(ctx, cx, footY, silH, alpha = 0.72) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#070b0f';
    const headR = silH * 0.12;
    const bodyW = silH * 0.34;
    // 頭部
    ctx.beginPath();
    ctx.ellipse(cx, footY - silH * 0.85, headR * 0.92, headR, 0, 0, Math.PI * 2);
    ctx.fill();
    // 肩〜胴体
    ctx.beginPath();
    ctx.moveTo(cx - bodyW * 0.5, footY);
    ctx.lineTo(cx - bodyW * 0.44, footY - silH * 0.58);
    ctx.quadraticCurveTo(cx - bodyW * 0.38, footY - silH * 0.72, cx, footY - silH * 0.74);
    ctx.quadraticCurveTo(cx + bodyW * 0.38, footY - silH * 0.72, cx + bodyW * 0.44, footY - silH * 0.58);
    ctx.lineTo(cx + bodyW * 0.5, footY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _renderDoorwayAndOutside(ctx, imgRect, game, isCctv = false) {
    if (!imgRect) return;
    const xOf = (ix) => imgRect.dx + imgRect.dw * ix;
    const yOf = (iy) => imgRect.dy + imgRect.dh * iy;

    const frameL = xOf(0.350);
    const frameR = xOf(0.772);
    const doorL = xOf(0.468);
    const doorR = xOf(0.654);
    const doorCx = xOf(0.561);
    const doorTop = yOf(0.365);
    const doorBot = yOf(0.602);
    const doorW = doorR - doorL;
    const doorH = doorBot - doorTop;

    // 1) 開口部の雨＋外の人影（ガラス扉より奥にクリップ）
    ctx.save();
    ctx.beginPath();
    ctx.rect(doorL, doorTop, doorW, doorH);
    ctx.clip();

    // 夜の雨スジ
    ctx.strokeStyle = isCctv ? 'rgba(170, 225, 190, 0.24)' : 'rgba(195, 220, 232, 0.28)';
    ctx.lineWidth = 1;
    const streakCount = isCctv ? 16 : 24;
    for (let i = 0; i < streakCount; i++) {
      const seed = (i * 73.17) % 1;
      const speed = 1.65 + (i % 4) * 0.28;
      const phase = (this.time * speed + seed) % 1;
      const sx = doorL + ((i * 29.7 + phase * -18) % doorW + doorW) % doorW;
      const sy = doorTop - 20 + phase * (doorH + 36);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 4, sy + 14);
      ctx.stroke();
    }

    // 通り過ぎる人影（無人の間）
    if (game.phase === 'playing' && game.passerby && game.passerby.active) {
      const p = clamp(game.passerby.progress, 0, 1);
      const t = game.passerby.dir >= 0 ? p : 1 - p;
      const px = doorL - doorW * 0.35 + t * (doorW * 1.7);
      this._drawRainSilhouette(ctx, px, doorBot, doorH * 0.88, 0.78);
    }

    // ドアの外に立ち止まる来店客のシルエット
    const cust = game.currentCustomer;
    if (game.phase === 'playing' && cust && game.customerStage === 'outside') {
      const hiddenOnCam = isCctv && cust.cctvMode === 'invisible';
      if (!hiddenOnCam) {
        const silKey = isCctv && cust.cctvMode === 'distorted' ? 'anom-cctv' : cust.portrait;
        const silImg = this._getImg(silKey);
        const fh = doorH * 0.94;
        const fw = fh * (384 / 512);
        if (silImg) {
          ctx.save();
          ctx.globalAlpha = 0.56;
          ctx.drawImage(silImg, doorCx - fw * 0.5, doorBot - fh, fw, fh);
          ctx.restore();
          this._drawRainSilhouette(ctx, doorCx, doorBot, doorH * 0.92, 0.42);
        } else {
          this._drawRainSilhouette(ctx, doorCx, doorBot, doorH * 0.92, 0.82);
        }
      }
    }
    ctx.restore();

    // 2) 左右にスライドする自動ドア（ガラス扉＋アルミ枠＋すりガラス帯）
    const openAmt = clamp(game.doorOpen || 0, 0, 1);
    const leafW = doorW * 0.5;
    const slideOffset = leafW * openAmt * 0.92;
    const bandTop = yOf(0.475);
    const bandH = yOf(0.500) - bandTop;

    ctx.save();
    ctx.beginPath();
    ctx.rect(frameL, doorTop, frameR - frameL, doorH);
    ctx.clip();

    const drawLeaf = (lx) => {
      // ガラス面
      ctx.fillStyle = isCctv ? 'rgba(130, 185, 155, 0.14)' : 'rgba(155, 182, 184, 0.16)';
      ctx.fillRect(lx, doorTop, leafW, doorH);

      // 斜めの冷たい反射光
      ctx.fillStyle = isCctv ? 'rgba(180, 235, 200, 0.08)' : 'rgba(225, 240, 242, 0.10)';
      ctx.beginPath();
      ctx.moveTo(lx + leafW * 0.18, doorTop);
      ctx.lineTo(lx + leafW * 0.46, doorTop);
      ctx.lineTo(lx + leafW * 0.14, doorBot);
      ctx.lineTo(lx, doorBot);
      ctx.closePath();
      ctx.fill();

      // すりガラス安全帯（背景のドアと揃える）
      ctx.fillStyle = isCctv ? 'rgba(180, 215, 195, 0.36)' : 'rgba(218, 226, 224, 0.46)';
      ctx.fillRect(lx + 2, bandTop, leafW - 4, bandH);

      // アルミサッシ枠
      ctx.strokeStyle = isCctv ? 'rgba(110, 145, 125, 0.72)' : 'rgba(112, 122, 120, 0.85)';
      ctx.lineWidth = Math.max(1.5, doorW * 0.022);
      ctx.strokeRect(lx + 0.75, doorTop + 0.75, leafW - 1.5, doorH - 1.5);
    };

    drawLeaf(doorL - slideOffset);
    drawLeaf(doorCx + slideOffset);

    // 閉じた状態の中央ゴムパッキン
    if (openAmt < 0.12) {
      ctx.fillStyle = 'rgba(20, 24, 24, 0.65)';
      ctx.fillRect(doorCx - 1, doorTop, 2, doorH);
    }
    ctx.restore();

    // 3) 上部センサーLED
    const ledX = xOf(0.561);
    const ledY = yOf(0.355);
    const ledR = Math.max(2, imgRect.dw * 0.0045);
    if (game.sensorActive) {
      ctx.save();
      ctx.fillStyle = 'rgba(74, 222, 128, 0.36)';
      ctx.beginPath();
      ctx.arc(ledX, ledY, ledR * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(ledX, ledY, ledR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(30, 40, 38, 0.7)';
      ctx.beginPath();
      ctx.arc(ledX, ledY, ledR * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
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

  _computeStageMotion(game) {
    const stage = game.customerStage || 'at_counter';
    if (stage === 'at_counter') {
      return { walk: 1, alpha: 1, bobPhase: 0, glareShake: 0 };
    }
    if (stage === 'entering') {
      const p = clamp(game.approachProgress, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2.2);
      return { walk: ease, alpha: clamp(p * 3.5, 0.2, 1), bobPhase: p * Math.PI * 5, glareShake: 0 };
    }
    if (stage === 'leaving') {
      const lp = clamp(1 - game.stageTimer / Math.max(0.01, game.stageDuration), 0, 1);
      if (game.leavingOutcome === 'refused_anomaly') {
        if (lp < 0.32) {
          return {
            walk: 1,
            alpha: 1,
            bobPhase: 0,
            glareShake: Math.sin(this.time * 58) * 3.5,
          };
        }
        const back = clamp((lp - 0.32) / 0.68, 0, 1);
        return {
          walk: 1 - back,
          alpha: back > 0.72 ? clamp((1 - back) / 0.28, 0, 1) : 1,
          bobPhase: back * Math.PI * 4,
          glareShake: 0,
        };
      }
      return {
        walk: 1 - lp,
        alpha: lp > 0.72 ? clamp((1 - lp) / 0.28, 0, 1) : 1,
        bobPhase: lp * Math.PI * 4,
        glareShake: 0,
      };
    }
    return { walk: 0, alpha: 0, bobPhase: 0, glareShake: 0 };
  }

  _drawCustomerSprite(ctx, w, h, img, isCctv = false, hasShadow = true, compact = false, stageOpts = null) {
    if (!img) return null;
    const motion = stageOpts || { walk: 1, alpha: 1, bobPhase: 0, glareShake: 0, imgRect: null };
    const walk = clamp(motion.walk, 0, 1);
    const breathe = walk >= 0.99 ? Math.sin(this.time * 2.1) * (compact ? 1.5 : 2.5) : 0;
    const bob = motion.bobPhase ? Math.abs(Math.sin(motion.bobPhase)) * (compact ? 2.5 : 5.5) : 0;

    let endFh;
    let endBottomY;
    if (isCctv && compact) {
      endFh = h * 0.86;
      endBottomY = h * 0.98;
    } else {
      const trayH = 56;
      const stageH = Math.max(120, h - trayH);
      endFh = stageH * 0.90;
      endBottomY = h - trayH + 8;
    }

    const r = motion.imgRect;
    const doorCx = r ? r.dx + r.dw * 0.561 : w * 0.5;
    const doorBot = r ? r.dy + r.dh * 0.602 : h * 0.6;
    const doorH = r ? r.dh * (0.602 - 0.365) : h * 0.24;
    const startFh = Math.max(40, doorH * 1.15);
    const startBottomY = doorBot + startFh * 0.14;

    const fh = startFh + (endFh - startFh) * walk;
    const fw = fh * (384 / 512);
    const cx = doorCx + (w * 0.5 - doorCx) * walk + (motion.glareShake || 0);
    const bottomY = startBottomY + (endBottomY - startBottomY) * walk + breathe - bob;
    const topY = bottomY - fh;

    // 影の有無（「影のない客」ルールがスマホで一目でわかるよう純Canvas2Dで描写・iOS Safari互換）
    if (hasShadow && !isCctv && walk > 0.25) {
      ctx.save();
      ctx.globalAlpha = clamp((walk - 0.25) / 0.55, 0, 1) * (motion.alpha ?? 1);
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
    const baseAlpha = isCctv ? 0.9 : 1;
    ctx.globalAlpha = baseAlpha * clamp(motion.alpha ?? 1, 0, 1);
    if (isCctv) {
      ctx.filter = 'grayscale(1) contrast(1.25) brightness(0.92)';
    } else if (walk < 0.9) {
      // ドア付近の暗がりから店内の蛍光灯下へ歩いてくる明暗表現
      const bright = 0.58 + walk * 0.42;
      ctx.filter = `brightness(${bright.toFixed(2)})`;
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
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillStyle = isCctv ? 'rgba(134, 239, 172, 0.4)' : 'rgba(148, 163, 184, 0.45)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('待機中…', w * 0.5, trayY + trayH * 0.5);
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
    let imgRect = null;
    if (bg) imgRect = this._drawCover(ctx, bg, w, h);
    else {
      ctx.fillStyle = '#0b1016';
      ctx.fillRect(0, 0, w, h);
    }

    this._renderDoorwayAndOutside(ctx, imgRect, game, false);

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
    const stage = game.customerStage || 'at_counter';
    const showInside = cust && (stage === 'entering' || stage === 'at_counter' || stage === 'leaving');
    if (showInside) {
      const img = this._getImg(cust.portrait);
      const motion = this._computeStageMotion(game);
      this._drawCustomerSprite(ctx, w, h, img, false, cust.hasShadow, false, { ...motion, imgRect });
      if (stage === 'at_counter') {
        this._drawSpeechBubble(ctx, w, h, cust.line);
      }
    }
    this._drawCounterTray(ctx, w, h, stage === 'at_counter' ? cust : null, false);
  }

  _renderCctv(ctx, w, h, game, compact = false) {
    const bg = this._getImg('bg-counter');
    let imgRect = null;
    ctx.save();
    if (bg) {
      ctx.filter = game.hasHdCctv
        ? 'grayscale(0.85) sepia(0.18) hue-rotate(85deg) contrast(1.18) brightness(0.96)'
        : 'grayscale(1) sepia(0.28) hue-rotate(85deg) contrast(1.22) brightness(0.82)';
      imgRect = this._drawCover(ctx, bg, w, h, compact ? 1.06 : 1.09, compact ? -4 : -12);
    } else {
      ctx.fillStyle = '#07120d';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    this._renderDoorwayAndOutside(ctx, imgRect, game, true);

    const cust = game.currentCustomer;
    const stage = game.customerStage || 'at_counter';
    const showInside = cust && (stage === 'entering' || stage === 'at_counter' || stage === 'leaving');
    if (showInside) {
      if (cust.cctvMode === 'invisible') {
        // カメラには一切映らない（ドアだけが開いて無人の店内！）
      } else {
        const motion = this._computeStageMotion(game);
        if (cust.cctvMode === 'distorted') {
          const ghost = this._getImg('anom-cctv') || this._getImg('anom-smile');
          const jitter = Math.sin(this.time * 42) * (compact ? 2.2 : 3);
          ctx.save();
          ctx.translate(jitter, 0);
          this._drawCustomerSprite(ctx, w, h, ghost, true, false, compact, { ...motion, imgRect });
          ctx.restore();
        } else {
          const img = this._getImg(cust.portrait);
          this._drawCustomerSprite(ctx, w, h, img, true, false, compact, { ...motion, imgRect });
        }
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
