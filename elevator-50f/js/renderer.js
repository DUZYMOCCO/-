/**
 * 50Fエレベーター 実写ホラー合成 Canvas2D レンダラー
 * 実写廊下背景3種＋実写開口フレーム・人間4種／異変10種 WebP スプライト合成・
 * 暗がりからの出現・擬態グリッチ変身・停電・金属扉の血痕・ジャンプスケア突進を描画。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// 実写廊下画像（540x720）内の金属エレベーター開口部比率
const APERTURE_REL = { x0: 0.145, y0: 0.068, x1: 0.855, y1: 0.945 };

export class ElevatorRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 360;
    this.height = 480;
    this.dpr = 1;
    this.time = 0;
    this.assets = {};
    this.smudgeTimer = 0;

    // 暗転合成用オフスクリーン（距離で暗がりに溶け込ませる）
    this.scratch = document.createElement('canvas');
    this.scratch.width = 384;
    this.scratch.height = 512;
    this.scratchCtx = this.scratch.getContext('2d');

    // 金属ヘアライン質感キャッシュ
    this.doorTex = this._buildDoorTexture();
    // フィルムグレイン質感キャッシュ
    this.grainTex = this._buildGrainTexture();
  }

  setAssets(assets) {
    this.assets = assets || {};
  }

  _buildDoorTexture() {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#2d343e';
    g.fillRect(0, 0, c.width, c.height);
    for (let x = 0; x < c.width; x++) {
      const v = Math.floor(Math.random() * 24 - 12);
      const a = Math.abs(v) / 255 * 1.4;
      g.fillStyle = v > 0 ? `rgba(220,232,245,${a})` : `rgba(0,0,0,${a * 1.6})`;
      g.fillRect(x, 0, 1, c.height);
    }
    return c;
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
      d[i + 3] = 28;
    }
    g.putImageData(img, 0, 0);
    return c;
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

  _coverTransform(img, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (w - dw) * 0.5;
    const dy = (h - dh) * 0.5;
    return { dx, dy, dw, dh };
  }

  _getBgImage(theme) {
    const key =
      theme === 'red'
        ? 'bg-hallway-red'
        : theme === 'ruin'
        ? 'bg-hallway-ruin'
        : 'bg-hallway-normal';
    const img = this.assets[key];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  _getSprite(key) {
    const img = this.assets[key];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  render(game, dt = 0.016) {
    this.time += dt;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    if (game.doorImpact && game.doorImpact.kind === 'monster') {
      this.smudgeTimer = 2.6;
    } else if (this.smudgeTimer > 0) {
      this.smudgeTimer = Math.max(0, this.smudgeTimer - dt);
    }

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // 振動計算
    let shakeX = 0;
    let shakeY = 0;
    if (game.phase === 'moving') {
      shakeY = Math.sin(this.time * 44) * 1.15;
    }
    if (game.doorImpact) {
      const mag = game.doorImpact.kind === 'monster' ? 8.5 : 2.6;
      const decay = clamp(game.doorImpact.timer / 0.85, 0, 1);
      shakeX = Math.sin(this.time * 118) * mag * decay;
      shakeY = Math.cos(this.time * 98) * mag * 0.72 * decay;
    }
    if (game.phase === 'gameover') {
      const decay = clamp(1.15 - game.phaseTime * 1.1, 0.14, 1.0);
      shakeX = Math.sin(this.time * 145) * 13 * decay;
      shakeY = Math.cos(this.time * 127) * 10 * decay;
    }
    ctx.translate(shakeX, shakeY);

    const theme =
      game.phase === 'title'
        ? 'normal'
        : game.currentFloor
        ? game.currentFloor.hallwayTheme
        : 'normal';
    const bgImg = this._getBgImage(theme);
    const flicker = game.currentFloor ? game.currentFloor.flicker : 0.18;
    const isBlackout = game.blackoutTimer > 0;
    const lightLevel = isBlackout ? 0.06 : this._computeFlicker(flicker);

    // 実写背景の cover 配置と開口部座標
    let rect = { dx: 0, dy: 0, dw: w, dh: h };
    let ap = { x: w * 0.14, y: h * 0.06, w: w * 0.72, h: h * 0.88 };
    if (bgImg) {
      rect = this._coverTransform(bgImg, w, h);
      ap = {
        x: rect.dx + rect.dw * APERTURE_REL.x0,
        y: rect.dy + rect.dh * APERTURE_REL.y0,
        w: rect.dw * (APERTURE_REL.x1 - APERTURE_REL.x0),
        h: rect.dh * (APERTURE_REL.y1 - APERTURE_REL.y0),
      };
      ctx.drawImage(bgImg, rect.dx, rect.dy, rect.dw, rect.dh);
    } else {
      ctx.fillStyle = '#0b0e12';
      ctx.fillRect(0, 0, w, h);
    }

    // ---- 開口部内部クリップ（廊下・暗がり・人物・鉄扉） ----
    ctx.save();
    ctx.beginPath();
    ctx.rect(ap.x, ap.y, ap.w, ap.h);
    ctx.clip();

    const openAmt = game.phase === 'title' ? 0.62 : game.doorOpen;
    if (openAmt > 0.01) {
      // 蛍光灯チラつき＋停電暗幕
      const darkAlpha = clamp(1 - lightLevel, 0, 0.94);
      if (darkAlpha > 0.01) {
        ctx.fillStyle = `rgba(3, 5, 8, ${darkAlpha * 0.92})`;
        ctx.fillRect(ap.x, ap.y, ap.w, ap.h);
      }

      // 階数ステンシル（奥の暗い壁に薄く浮かび上がる）
      ctx.save();
      ctx.fillStyle =
        theme === 'red'
          ? `rgba(255, 110, 110, ${0.26 * lightLevel})`
          : `rgba(220, 232, 230, ${0.2 * lightLevel})`;
      ctx.font = `700 ${Math.round(ap.w * 0.095)}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${game.floor}F`, ap.x + ap.w * 0.5, ap.y + ap.h * 0.36);
      ctx.restore();

      // タイトル画面の不穏な影（奥に佇む警備員異変）
      if (game.phase === 'title') {
        const teaser = this._getSprite('mimic-fake-guard');
        if (teaser) {
          const fh = ap.h * 0.44;
          const fw = fh * (384 / 512);
          this._drawShadedSprite(
            ctx,
            teaser,
            ap.x + ap.w * 0.5 - fw * 0.5,
            ap.y + ap.h * 0.72 - fh,
            fw,
            fh,
            0.34,
            false
          );
        }
      }

      // 接近中の存在を奥→手前に描画
      if (game.currentFloor && game.phase !== 'gameover') {
        const visible = game.currentFloor.entities
          .filter((e) => e.state !== 'boarded' && e.state !== 'blocked' && e.spawnDelay <= 0)
          .sort((a, b) => b.z - a.z);
        for (const e of visible) {
          this._drawEntity(ctx, ap, e, lightLevel, theme);
        }
      }
    }

    // 金属スライド扉
    this._drawDoors(ctx, ap, openAmt, game.doorImpact, theme);

    ctx.restore(); // 開口部クリップ解除

    // 実写フレームの薄い金属エッジを上に薄く戻して立体感を出す
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      // 左枠
      ctx.beginPath();
      ctx.rect(0, 0, ap.x + 2, h);
      ctx.rect(ap.x + ap.w - 2, 0, w - (ap.x + ap.w) + 2, h);
      ctx.rect(0, 0, w, ap.y + 2);
      ctx.rect(0, ap.y + ap.h - 2, w, h - (ap.y + ap.h) + 2);
      ctx.clip();
      ctx.drawImage(bgImg, rect.dx, rect.dy, rect.dw, rect.dh);
      ctx.restore();
    }

    // ゲームオーバー：カメラへ猛スピードで飛び込んでくるジャンプスケア！
    if (game.phase === 'gameover') {
      this._drawJumpScare(ctx, w, h, game);
    }

    // 1Fクリア時の朝の光
    if (game.phase === 'clear') {
      const a = clamp(game.phaseTime * 0.85, 0, 0.72);
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.48, h * 0.78);
      grad.addColorStop(0, `rgba(255, 248, 220, ${a})`);
      grad.addColorStop(1, `rgba(255, 210, 140, ${a * 0.12})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 統一フィルムグレイン＆監視カメラ走査線＆ビネット
    this._drawAtmosphere(ctx, w, h, game.phase === 'gameover');

    ctx.restore();
  }

  _computeFlicker(intensity) {
    if (intensity <= 0.05) return 0.96;
    const t = this.time;
    const wave =
      Math.sin(t * 17.3) * Math.sin(t * 7.1) +
      Math.sin(t * 37.9) * 0.45;
    if (wave > 1.06 - intensity * 0.36) {
      return 0.24 + (1 - intensity) * 0.22;
    }
    return 0.78 + (1 - intensity) * 0.18;
  }

  _drawShadedSprite(ctx, img, x, y, w, h, darkness, redTint) {
    const s = this.scratch;
    const g = this.scratchCtx;
    g.clearRect(0, 0, s.width, s.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, 0, 0, s.width, s.height);

    // 遠方の暗がりに自然に溶け込ませる
    if (darkness > 0.02 || redTint) {
      g.globalCompositeOperation = 'source-atop';
      if (redTint) {
        g.fillStyle = 'rgba(130, 18, 20, 0.22)';
        g.fillRect(0, 0, s.width, s.height);
      }
      if (darkness > 0.02) {
        g.fillStyle = `rgba(4, 6, 9, ${clamp(darkness, 0, 0.92)})`;
        g.fillRect(0, 0, s.width, s.height);
      }
    }
    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(s, x, y, w, h);
  }

  _drawEntity(ctx, ap, e, lightLevel, theme) {
    const p = clamp(1 - e.z, 0, 1);
    const persp = 0.26 + Math.pow(p, 1.38) * 0.94;
    const footY = ap.y + ap.h * (0.50 + Math.pow(p, 1.24) * 0.46);
    const heightBoost =
      e.style === 'shadow_tall'
        ? 1.14
        : e.style === 'tall_stretch'
        ? 1.08
        : e.style === 'doll'
        ? 0.78
        : 1.0;
    const figH = ap.h * 0.78 * persp * heightBoost;
    const figW = figH * (384 / 512);

    const isThreat = e.kind === 'monster' || (e.kind === 'mimic' && e.revealed);
    const isSnap = e.kind === 'mimic' && e.revealed && e.revealTimer < 0.34;
    const isBlink = e.entryStyle === 'blink_teleport';
    const isCeiling = e.entryStyle === 'ceiling_crawl';
    const isPeek = e.entryStyle === 'side_peek';
    const isBursted = e.entryStyle === 'sprint_burst' && e.bursted;
    const isClosePause = e.entryStyle === 'already_close' && e.pauseTimer > 0;

    const stride = e.stridePhase;
    const bob = isBlink || isClosePause || isPeek
      ? 0
      : Math.abs(Math.sin(stride)) * figH * (isBursted ? 0.042 : 0.026);
    let sway = isBlink ? 0 : Math.sin(stride * 0.5) * 0.022;
    if (isPeek) sway = e.peekSide * 0.06;
    else if (isClosePause) sway = Math.sin(this.time * 18 + e.jitterSeed * 9) * 0.04;
    else if (isCeiling) sway = Math.sin(stride * 0.9) * 0.08;
    else if (isBursted) sway = Math.sin(stride * 0.8) * 0.065;

    const corridorHalfW = ap.w * (0.11 + Math.pow(p, 1.15) * 0.22);
    const converge = isPeek ? 1.0 : 0.38 + 0.62 * clamp(e.z / 0.28, 0, 1);
    const laneX = isPeek
      ? (e.lane || 0) * ap.w * 0.34
      : (e.lane || 0) * corridorHalfW * converge;
    const jitterMag = isCeiling ? 5.2 : isBursted ? 4.8 : isThreat && !isBlink ? 2.8 : 0;
    const cx =
      ap.x +
      ap.w * 0.5 +
      laneX +
      (jitterMag > 0 ? Math.sin(this.time * 42 + e.jitterSeed * 15) * jitterMag * persp : 0);

    // 接地影（天井這いは天井側に控えめな影）
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${isCeiling ? 0.28 : 0.34 + p * 0.16})`;
    ctx.beginPath();
    if (isCeiling) {
      const ceilShadowY = ap.y + ap.h * (0.28 - Math.pow(p, 1.1) * 0.20);
      ctx.ellipse(cx, Math.max(ap.y + 4, ceilShadowY), figW * 0.30, Math.max(3, figH * 0.03), 0, 0, Math.PI * 2);
    } else {
      ctx.ellipse(cx, footY - 4, figW * 0.26, Math.max(2.5, figH * 0.022), 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();

    const key = isThreat ? e.revealSpriteKey || e.spriteKey : e.spriteKey;
    const img = this._getSprite(key);

    // 暗がりから光の下へ出てくる減衰
    const distDark = Math.pow(clamp(e.z, 0, 1), 1.65) * 0.72;
    const totalDark = clamp(distDark + (1 - lightLevel) * 0.68, 0, 0.92);

    if (img) {
      ctx.save();
      if (isCeiling) {
        const ceilAnchorY = ap.y + ap.h * (0.26 - Math.pow(p, 1.1) * 0.18) + figH * 0.92;
        ctx.translate(cx, ceilAnchorY - bob);
        ctx.rotate(sway);
        if (e.style !== 'crawler') {
          ctx.translate(0, -figH);
          ctx.scale(1, -1);
          ctx.translate(0, 0);
        }
      } else {
        ctx.translate(cx, footY - bob);
        ctx.rotate(sway);
        if (isPeek && e.style === 'peeker' && e.peekSide < 0) {
          ctx.scale(-1, 1); // 左ドア枠から覗く時は顔を廊下内側へ向ける
        }
      }

      if (isSnap || (isBlink && e.blinkFlash > 0)) {
        // 擬態変身・瞬転の瞬間：残像＋横スライスグリッチ
        const snapP = isSnap ? 1 - e.revealTimer / 0.34 : clamp(e.blinkFlash / 0.16, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.5 * snapP;
        ctx.drawImage(img, -figW * 0.5 - 12 * snapP, -figH, figW, figH);
        ctx.drawImage(img, -figW * 0.5 + 12 * snapP, -figH, figW, figH);
        ctx.restore();

        const slices = 5;
        const sh = img.naturalHeight / slices;
        const dh = figH / slices;
        for (let i = 0; i < slices; i++) {
          const ox = Math.sin(this.time * 90 + i * 2.1) * 18 * snapP;
          ctx.drawImage(
            img,
            0, i * sh, img.naturalWidth, sh,
            -figW * 0.5 + ox, -figH + i * dh, figW, dh
          );
        }
        if ((isSnap && e.revealTimer < 0.08) || (isBlink && e.blinkFlash > 0.09)) {
          ctx.fillStyle = 'rgba(3, 5, 8, 0.58)';
          ctx.fillRect(-ap.w, -ap.h, ap.w * 2, ap.h * 2);
        }
      } else {
        this._drawShadedSprite(ctx, img, -figW * 0.5, -figH, figW, figH, totalDark, theme === 'red');
      }
      ctx.restore();
    } else {
      ctx.fillStyle = isThreat ? '#20060a' : '#1f2937';
      ctx.fillRect(cx - figW * 0.25, footY - figH * 0.8, figW * 0.5, figH * 0.8);
    }

    // 吹き出しセリフ（異変も通常と同じ中立スタイル・見た目で判断させる）
    const text = e.speech;
    if (text && p > 0.06 && p < 0.96) {
      const bubbleY = footY - figH * 0.96 - bob;
      this._drawSpeechBubble(ctx, cx, Math.max(ap.y + 24, bubbleY), text);
    }
  }

  _drawSpeechBubble(ctx, cx, y, text) {
    ctx.save();
    const fontSize = clamp(Math.round(this.width * 0.036), 12, 15);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    const padX = 11;
    const padY = 6;
    const tw = ctx.measureText(text).width;
    const bw = tw + padX * 2;
    const bh = fontSize + padY * 2;
    const bx = clamp(cx - bw / 2, 14, this.width - bw - 14);
    const by = y - bh / 2;

    ctx.fillStyle = 'rgba(12, 18, 26, 0.84)';
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f1f5f9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  _drawDoors(ctx, ap, doorOpen, impact, theme) {
    const o = clamp(doorOpen, 0, 1);
    const half = ap.w * 0.5;
    const panelW = half * (1 - o * 0.98);

    const drawPanel = (x, isLeft) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, ap.y, panelW, ap.h);
      ctx.clip();

      // ヘアライン質感テクスチャをタイル描画
      ctx.drawImage(this.doorTex, x, ap.y, Math.max(panelW, 1), ap.h);

      const grad = ctx.createLinearGradient(x, 0, x + panelW, 0);
      if (isLeft) {
        grad.addColorStop(0, 'rgba(10,13,18,0.62)');
        grad.addColorStop(0.55, 'rgba(72,82,94,0.22)');
        grad.addColorStop(0.92, 'rgba(18,22,28,0.52)');
        grad.addColorStop(1, 'rgba(5,7,9,0.92)');
      } else {
        grad.addColorStop(0, 'rgba(5,7,9,0.92)');
        grad.addColorStop(0.08, 'rgba(18,22,28,0.52)');
        grad.addColorStop(0.45, 'rgba(72,82,94,0.22)');
        grad.addColorStop(1, 'rgba(10,13,18,0.62)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, ap.y, panelW, ap.h);

      // 赤い非常灯の反射
      if (theme === 'red') {
        ctx.fillStyle = 'rgba(200, 32, 32, 0.14)';
        ctx.fillRect(x, ap.y, panelW, ap.h);
      }

      // ゴム縁
      const seamW = Math.min(7, panelW);
      ctx.fillStyle = '#080a0d';
      ctx.fillRect(isLeft ? x + panelW - seamW : x, ap.y, seamW, ap.h);
      ctx.restore();
    };

    if (panelW > 0.5) {
      drawPanel(ap.x, true);
      drawPanel(ap.x + ap.w - panelW, false);
    }

    // 怪物衝突後の閉じた扉に残る血痕・手形スマッジ
    if (this.smudgeTimer > 0 && o < 0.18) {
      const a = clamp(this.smudgeTimer / 2.6, 0, 1) * 0.65;
      const sx = ap.x + ap.w * 0.5;
      const sy = ap.y + ap.h * 0.48;
      ctx.save();
      const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, ap.w * 0.24);
      sg.addColorStop(0, `rgba(110, 12, 16, ${a})`);
      sg.addColorStop(1, 'rgba(60, 4, 8, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(ap.x, ap.y, ap.w, ap.h);
      // 引っかき筋
      ctx.strokeStyle = `rgba(90, 8, 12, ${a * 0.85})`;
      ctx.lineWidth = 3;
      for (const ox of [-18, -6, 7, 19]) {
        ctx.beginPath();
        ctx.moveTo(sx + ox, sy - 42);
        ctx.lineTo(sx + ox + 4, sy + 44);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 衝撃波
    if (impact && o < 0.25) {
      const a = clamp(impact.timer / 0.8, 0, 1);
      ctx.save();
      ctx.strokeStyle =
        impact.kind === 'monster'
          ? `rgba(239, 68, 68, ${a * 0.82})`
          : `rgba(226, 232, 240, ${a * 0.45})`;
      ctx.lineWidth = impact.kind === 'monster' ? 5 : 2;
      const r = (1 - a) * ap.w * 0.52 + 18;
      ctx.beginPath();
      ctx.arc(ap.x + ap.w * 0.5, ap.y + ap.h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawJumpScare(ctx, w, h, game) {
    const t = game.phaseTime;
    const e = game.gameOverEntity;
    const key = e ? e.revealSpriteKey || e.spriteKey : null;
    const img = key ? this._getSprite(key) : null;

    // 最初の0.65秒で画面いっぱいに猛突進
    const lunge = clamp(t / 0.34, 0, 1);
    const scale = 0.85 + Math.pow(lunge, 0.65) * 1.45;
    if (img) {
      const dh = h * 0.96 * scale;
      const dw = dh * (384 / 512);
      const cx = w * 0.5 + Math.sin(this.time * 120) * 10;
      const topY = h * 0.54 - dh * 0.26;
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.drawImage(img, cx - dw * 0.5 - 14, topY, dw, dh);
      ctx.drawImage(img, cx - dw * 0.5 + 14, topY, dw, dh);
      ctx.globalAlpha = 1.0;
      ctx.drawImage(img, cx - dw * 0.5, topY, dw, dh);
      ctx.restore();
    }

    // ストロボフラッシュ
    const strobe = t < 0.55 && Math.floor(t * 28) % 2 === 0;
    if (strobe) {
      ctx.fillStyle = 'rgba(210, 16, 26, 0.42)';
      ctx.fillRect(0, 0, w, h);
    } else if (t < 0.8) {
      ctx.fillStyle = `rgba(120, 8, 16, ${0.42 * (1 - t / 0.8)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawAtmosphere(ctx, w, h, isGameOver) {
    // 控えめなフィルムグレイン（背景と人物を1枚の写真に馴染ませる）
    const ox = Math.floor(Math.random() * 64);
    const oy = Math.floor(Math.random() * 64);
    ctx.save();
    ctx.globalAlpha = isGameOver ? 0.55 : 0.28;
    for (let x = -ox; x < w; x += 128) {
      for (let y = -oy; y < h; y += 128) {
        ctx.drawImage(this.grainTex, x, y);
      }
    }
    ctx.restore();

    // 薄い監視カメラ走査線
    ctx.fillStyle = isGameOver ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.11)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // 暗がりビネット
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.24, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}
