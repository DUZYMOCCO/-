/**
 * 50Fエレベーター 一人称 Canvas2D レンダラー
 * 暗い廊下の遠近法・蛍光灯のチラつき・人間/化け物/擬態シルエット・鉄扉演出を描画。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class ElevatorRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 360;
    this.height = 480;
    this.dpr = 1;
    this.time = 0;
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

  render(game, dt = 0.016) {
    this.time += dt;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // 移動中や衝撃時の微振動
    let shakeX = 0;
    let shakeY = 0;
    if (game.phase === 'moving') {
      shakeY = Math.sin(this.time * 42) * 1.1;
    }
    if (game.doorImpact) {
      const mag = game.doorImpact.kind === 'monster' ? 7 : 2.5;
      const decay = game.doorImpact.timer / 0.7;
      shakeX = (Math.sin(this.time * 110) * mag) * decay;
      shakeY = (Math.cos(this.time * 95) * mag * 0.7) * decay;
    }
    if (game.phase === 'gameover') {
      const decay = Math.max(0.15, 1 - game.phaseTime * 0.9);
      shakeX = Math.sin(this.time * 130) * 10 * decay;
      shakeY = Math.cos(this.time * 115) * 8 * decay;
    }
    ctx.translate(shakeX, shakeY);

    // 1. 廊下背景（扉が少しでも開いている時）
    const flicker = game.currentFloor ? game.currentFloor.flicker : 0.15;
    const lightLevel = this._computeFlicker(flicker);
    if (game.doorOpen > 0.01 || game.phase === 'title') {
      this._drawHallway(ctx, w, h, game.floor, lightLevel, game.phase === 'gameover');
      // 2. 接近してくる存在（奥→手前）
      if (game.currentFloor) {
        const visible = game.currentFloor.entities
          .filter((e) => e.state !== 'boarded' && e.state !== 'blocked' && e.spawnDelay <= 0)
          .sort((a, b) => b.z - a.z);
        for (const e of visible) {
          this._drawEntity(ctx, w, h, e, lightLevel);
        }
      } else if (game.phase === 'title') {
        // タイトル画面では奥に不穏な人影をひとつ立たせる
        this._drawSilhouetteTeaser(ctx, w, h, lightLevel);
      }
    }

    // 3. エレベーターの金属スライド扉
    this._drawDoors(ctx, w, h, game.phase === 'title' ? 0.52 : game.doorOpen, game.doorImpact);

    // 4. 外枠（エレベーター内部の暗がりと鉄フレーム）
    this._drawFrame(ctx, w, h);

    // 5. ゲームオーバー時の赤いフラッシュ・ノイズ
    if (game.phase === 'gameover') {
      this._drawGameOverOverlay(ctx, w, h, game.phaseTime);
    }

    // 6. 1階クリア時の柔らかな朝の光
    if (game.phase === 'clear') {
      const a = clamp(game.phaseTime * 0.85, 0, 0.72);
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 10, w * 0.5, h * 0.48, h * 0.75);
      grad.addColorStop(0, `rgba(255, 248, 220, ${a})`);
      grad.addColorStop(1, `rgba(255, 210, 140, ${a * 0.15})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  _computeFlicker(intensity) {
    if (intensity <= 0.05) return 0.92;
    const t = this.time;
    const wave =
      Math.sin(t * 17.3) * Math.sin(t * 7.1) +
      Math.sin(t * 37.9) * 0.45;
    if (wave > 1.08 - intensity * 0.35) {
      return 0.25 + (1 - intensity) * 0.22;
    }
    return 0.76 + (1 - intensity) * 0.2;
  }

  _drawHallway(ctx, w, h, floorNumber, lightLevel, isGameOver) {
    const vpX = w * 0.5;
    const vpY = h * 0.46;
    const backW = w * 0.24;
    const backH = h * 0.28;
    const bx0 = vpX - backW / 2;
    const by0 = vpY - backH / 2;
    const bx1 = vpX + backW / 2;
    const by1 = vpY + backH / 2;

    // ベース背景（奥の暗がり）
    const darkGrad = ctx.createRadialGradient(vpX, vpY, 8, vpX, vpY, h * 0.75);
    if (isGameOver) {
      darkGrad.addColorStop(0, '#2a0508');
      darkGrad.addColorStop(1, '#090204');
    } else {
      const b = Math.round(28 * lightLevel);
      darkGrad.addColorStop(0, `rgb(${b + 10}, ${b + 14}, ${b + 18})`);
      darkGrad.addColorStop(0.55, '#0e1318');
      darkGrad.addColorStop(1, '#050709');
    }
    ctx.fillStyle = darkGrad;
    ctx.fillRect(0, 0, w, h);

    // 左壁
    ctx.fillStyle = isGameOver ? '#22090c' : `rgba(28, 34, 42, ${0.7 + lightLevel * 0.25})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(bx0, by0);
    ctx.lineTo(bx0, by1);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 右壁
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(bx1, by0);
    ctx.lineTo(bx1, by1);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // 天井
    ctx.fillStyle = isGameOver ? '#180507' : '#11161c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(bx1, by0);
    ctx.lineTo(bx0, by0);
    ctx.closePath();
    ctx.fill();

    // 床（手前から奥へ）
    const floorGrad = ctx.createLinearGradient(0, by1, 0, h);
    floorGrad.addColorStop(0, isGameOver ? '#1e0608' : '#121820');
    floorGrad.addColorStop(1, isGameOver ? '#380a0f' : '#252c36');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(bx0, by1);
    ctx.lineTo(bx1, by1);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 床タイル線
    ctx.strokeStyle = isGameOver ? 'rgba(180,30,40,0.22)' : 'rgba(180,198,215,0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      const f = i / 6;
      const y = by1 + (h - by1) * (f * f);
      const xL = bx0 * (1 - f * f);
      const xR = bx1 + (w - bx1) * (f * f);
      ctx.beginPath();
      ctx.moveTo(xL, y);
      ctx.lineTo(xR, y);
      ctx.stroke();
    }
    for (let i = 1; i < 4; i++) {
      const u = i / 4;
      ctx.beginPath();
      ctx.moveTo(bx0 + backW * u, by1);
      ctx.lineTo(w * u, h);
      ctx.stroke();
    }

    // 廊下の脇の住居ドア（奥行き感）
    const doorT = [0.26, 0.56];
    for (const d of doorT) {
      const p1 = d;
      const p2 = d + 0.14;
      const topY1 = by0 * (1 - p1);
      const botY1 = by1 + (h - by1) * p1;
      const topY2 = by0 * (1 - p2);
      const botY2 = by1 + (h - by1) * p2;
      const xL1 = bx0 * (1 - p1);
      const xL2 = bx0 * (1 - p2);

      const dTop1 = botY1 - (botY1 - topY1) * 0.72;
      const dTop2 = botY2 - (botY2 - topY2) * 0.72;
      ctx.fillStyle = isGameOver ? '#190406' : '#0f141a';
      ctx.strokeStyle = 'rgba(200,210,220,0.09)';
      ctx.beginPath();
      ctx.moveTo(xL1, dTop1);
      ctx.lineTo(xL2, dTop2);
      ctx.lineTo(xL2, botY2);
      ctx.lineTo(xL1, botY1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const xR1 = bx1 + (w - bx1) * p1;
      const xR2 = bx1 + (w - bx1) * p2;
      ctx.beginPath();
      ctx.moveTo(xR1, dTop1);
      ctx.lineTo(xR2, dTop2);
      ctx.lineTo(xR2, botY2);
      ctx.lineTo(xR1, botY1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 奥の壁に描かれた階数ステンシル
    ctx.fillStyle = isGameOver ? 'rgba(255,60,60,0.35)' : `rgba(210, 224, 238, ${0.22 * lightLevel})`;
    ctx.font = `700 ${Math.round(backW * 0.34)}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${floorNumber}F`, vpX, vpY - backH * 0.08);

    // 天井の蛍光灯2本＋光円錐
    const lamps = [0.22, 0.62];
    for (const lp of lamps) {
      const ly = by0 * (1 - lp) + 6;
      const lw = backW * 0.45 + (w * 0.25) * lp;
      const lh = 4 + 4 * lp;
      const cone = ctx.createRadialGradient(vpX, ly, 4, vpX, ly + h * 0.32, w * 0.42 * (0.5 + lp * 0.7));
      if (isGameOver) {
        cone.addColorStop(0, `rgba(255, 65, 65, ${0.26 * lightLevel})`);
        cone.addColorStop(1, 'rgba(255, 30, 30, 0)');
      } else {
        cone.addColorStop(0, `rgba(220, 240, 232, ${0.24 * lightLevel})`);
        cone.addColorStop(1, 'rgba(180, 210, 200, 0)');
      }
      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = isGameOver
        ? `rgba(255, 110, 110, ${0.8 * lightLevel})`
        : `rgba(232, 248, 240, ${0.85 * lightLevel})`;
      ctx.fillRect(vpX - lw / 2, ly - lh / 2, lw, lh);
    }

    // コーナークリーズ線
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx0, by0, backW, backH);
  }

  _drawSilhouetteTeaser(ctx, w, h, lightLevel) {
    const cx = w * 0.5;
    const footY = h * 0.68;
    const s = h * 0.24;
    ctx.save();
    ctx.globalAlpha = 0.65 * lightLevel;
    ctx.fillStyle = '#07090c';
    // 長身の影
    ctx.beginPath();
    ctx.ellipse(cx, footY - s * 0.88, s * 0.13, s * 0.15, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - s * 0.16, footY - s * 0.72, s * 0.32, s * 0.72);
    // かすかな白い眼
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx - s * 0.045, footY - s * 0.89, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.045, footY - s * 0.88, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawEntity(ctx, w, h, e, lightLevel) {
    // z: 1.0 (奥) -> 0.0 (扉直前)
    const p = clamp(1 - e.z, 0, 1);
    const persp = 0.28 + Math.pow(p, 1.38) * 0.96;
    const footY = h * 0.60 + Math.pow(p, 1.25) * (h * 0.36);
    const figH = h * 0.58 * persp;
    const figW = figH * 0.38;

    const isRevealedThreat = e.kind === 'monster' || (e.kind === 'mimic' && e.revealed);
    const stride = e.stridePhase;
    const bob = Math.abs(Math.sin(stride)) * figH * 0.028;
    const cx = w * 0.5 + (isRevealedThreat ? Math.sin(this.time * 40 + e.jitterSeed * 12) * 3.2 * persp : 0);

    // 床の接地影
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.42 + p * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(cx, footY, figW * 0.62, Math.max(4, figH * 0.045), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (isRevealedThreat) {
      this._drawThreatFigure(ctx, cx, footY - bob, figW, figH, e, lightLevel);
    } else {
      this._drawHumanFigure(ctx, cx, footY - bob, figW, figH, e, stride, lightLevel);
    }

    // セリフ吹き出し
    const text = e.kind === 'mimic' && e.revealed ? e.revealSpeech : e.speech;
    if (text && p > 0.06 && p < 0.96) {
      const bubbleY = footY - figH * (isRevealedThreat ? 1.12 : 1.08) - bob;
      this._drawSpeechBubble(ctx, cx, Math.max(36, bubbleY), text, isRevealedThreat);
    }
  }

  _drawHumanFigure(ctx, cx, footY, fw, fh, e, stride, lightLevel) {
    const legSwing = Math.sin(stride) * fw * 0.24;
    const armSwing = Math.sin(stride + Math.PI) * fw * 0.22;

    const palette = {
      coat: '#5c6b7a',
      suit: '#384152',
      hoodie: '#5b6c5d',
      office: '#6e5c62',
    };
    const bodyCol = palette[e.style] || '#556372';

    ctx.save();
    // 脚
    ctx.strokeStyle = '#1f2630';
    ctx.lineWidth = Math.max(3, fw * 0.19);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - fw * 0.16, footY - fh * 0.36);
    ctx.lineTo(cx - fw * 0.18 + legSwing, footY - fh * 0.02);
    ctx.moveTo(cx + fw * 0.16, footY - fh * 0.36);
    ctx.lineTo(cx + fw * 0.18 - legSwing, footY - fh * 0.02);
    ctx.stroke();

    // 腕
    ctx.strokeStyle = bodyCol;
    ctx.lineWidth = Math.max(2.5, fw * 0.15);
    ctx.beginPath();
    ctx.moveTo(cx - fw * 0.32, footY - fh * 0.68);
    ctx.lineTo(cx - fw * 0.44 + armSwing * 0.6, footY - fh * 0.38 - Math.abs(armSwing) * 0.35);
    ctx.moveTo(cx + fw * 0.32, footY - fh * 0.68);
    ctx.lineTo(cx + fw * 0.44 - armSwing * 0.6, footY - fh * 0.38 - Math.abs(armSwing) * 0.35);
    ctx.stroke();

    // 胴体
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(cx - fw * 0.34, footY - fh * 0.72, fw * 0.68, fh * 0.4, fw * 0.14);
    ctx.fill();

    // 上部リムライト
    ctx.strokeStyle = `rgba(226, 240, 236, ${0.42 * lightLevel})`;
    ctx.lineWidth = Math.max(1, fw * 0.03);
    ctx.beginPath();
    ctx.moveTo(cx - fw * 0.32, footY - fh * 0.72);
    ctx.lineTo(cx + fw * 0.32, footY - fh * 0.72);
    ctx.stroke();

    // 頭（肌色）
    const headR = fw * 0.25;
    const headY = footY - fh * 0.85;
    ctx.fillStyle = '#d8bfa8';
    ctx.beginPath();
    ctx.arc(cx, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    // 髪
    ctx.fillStyle = '#1d222b';
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.18, headR * 1.03, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();

    // 怯えた目
    ctx.fillStyle = '#111827';
    const eyeR = Math.max(1.2, headR * 0.11);
    ctx.beginPath();
    ctx.arc(cx - headR * 0.32, headY + headR * 0.08, eyeR, 0, Math.PI * 2);
    ctx.arc(cx + headR * 0.32, headY + headR * 0.08, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawThreatFigure(ctx, cx, footY, fw, fh, e, lightLevel) {
    const t = this.time;
    const twitch = Math.sin(t * 28 + e.jitterSeed * 20) * fw * 0.09;
    const isMimic = e.kind === 'mimic';

    // 疑似色収差ゴースト（特にミミック変身直後をスマホで一目で分かるように）
    if (isMimic || e.style === 'hollow') {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.ellipse(cx - 5 + twitch * 0.6, footY - fh * 0.56, fw * 0.42, fh * 0.46, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();

    if (e.style === 'crawler' && !isMimic) {
      // 這いずる蜘蛛型
      const crouchY = footY - fh * 0.32;
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = Math.max(3, fw * 0.14);
      ctx.lineCap = 'round';
      for (let side of [-1, 1]) {
        const wv = Math.sin(t * 14 + side) * fw * 0.18;
        ctx.beginPath();
        ctx.moveTo(cx + side * fw * 0.24, crouchY);
        ctx.lineTo(cx + side * fw * 0.85, crouchY - fh * 0.18 + wv * 0.4);
        ctx.lineTo(cx + side * fw * 0.96, footY - 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(cx + side * fw * 0.2, crouchY + fh * 0.06);
        ctx.lineTo(cx + side * fw * 0.68, crouchY - fh * 0.08 - wv * 0.3);
        ctx.lineTo(cx + side * fw * 0.72, footY - 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#0d0f14';
      ctx.beginPath();
      ctx.ellipse(cx, crouchY, fw * 0.42, fh * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 赤く光る複数の眼
      ctx.fillStyle = '#ef4444';
      for (const [ox, oy, r] of [[-0.18, -0.02, 0.07], [0.18, -0.02, 0.07], [-0.07, -0.08, 0.045], [0.08, -0.07, 0.045]]) {
        ctx.beginPath();
        ctx.arc(cx + fw * ox, crouchY + fh * oy, Math.max(1.5, fw * r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 長身・裂け口・擬態（人型が崩れて歪む）
    const stretch = isMimic ? 1.1 : e.style === 'tall' ? 1.16 : 1.0;
    const hEff = fh * stretch;
    const headTilt = isMimic ? 0.58 + Math.sin(t * 16) * 0.16 : 0.32 + Math.sin(t * 9) * 0.1;

    // 細長く引き伸ばされた腕（床近くまで垂れる）
    ctx.strokeStyle = isMimic ? '#170a0d' : '#0b0d11';
    ctx.lineWidth = Math.max(3, fw * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - fw * 0.32, footY - hEff * 0.7);
    ctx.lineTo(cx - fw * 0.65 + twitch, footY - hEff * 0.38);
    ctx.lineTo(cx - fw * 0.58, footY - hEff * 0.08);
    ctx.moveTo(cx + fw * 0.32, footY - hEff * 0.7);
    ctx.lineTo(cx + fw * 0.68 - twitch, footY - hEff * 0.34);
    ctx.lineTo(cx + fw * 0.56, footY - hEff * 0.06);
    ctx.stroke();

    // 胴体（黒い霧のようなシルエット）
    ctx.fillStyle = isMimic ? '#1a0a0e' : '#0a0c10';
    ctx.beginPath();
    ctx.ellipse(cx, footY - hEff * 0.48, fw * 0.36, hEff * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // 赤黒い輪郭光
    ctx.strokeStyle = `rgba(220, 38, 38, ${0.42 * lightLevel})`;
    ctx.lineWidth = Math.max(1.2, fw * 0.035);
    ctx.stroke();

    // 折れ曲がった頭
    ctx.save();
    ctx.translate(cx + twitch * 0.7, footY - hEff * 0.84);
    ctx.rotate(headTilt);
    const hr = fw * (isMimic ? 0.28 : 0.26);
    ctx.fillStyle = isMimic ? '#cbb2aa' : '#14161a';
    ctx.beginPath();
    ctx.ellipse(0, 0, hr * 0.92, hr * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // 虚ろで光る目
    ctx.fillStyle = isMimic ? '#ef4444' : '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(-hr * 0.34, -hr * 0.16, Math.max(1.8, hr * 0.18), Math.max(2.4, hr * 0.26), -0.1, 0, Math.PI * 2);
    ctx.ellipse(hr * 0.34, -hr * 0.12, Math.max(1.8, hr * 0.2), Math.max(2.6, hr * 0.3), 0.12, 0, Math.PI * 2);
    ctx.fill();

    // 裂けた不気味な笑み
    ctx.fillStyle = '#050507';
    ctx.strokeStyle = isMimic ? '#ef4444' : '#e2e8f0';
    ctx.lineWidth = Math.max(1, hr * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, hr * 0.42, hr * 0.56, hr * (e.style === 'grin' || isMimic ? 0.42 : 0.26), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  _drawSpeechBubble(ctx, cx, y, text, isThreat) {
    ctx.save();
    const fontSize = clamp(Math.round(this.width * 0.036), 12, 15);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    const padX = 10;
    const padY = 6;
    const tw = ctx.measureText(text).width;
    const bw = tw + padX * 2;
    const bh = fontSize + padY * 2;
    const bx = clamp(cx - bw / 2, 10, this.width - bw - 10);
    const by = y - bh / 2;

    const jx = isThreat ? Math.sin(this.time * 55) * 2.2 : 0;
    const jy = isThreat ? Math.cos(this.time * 48) * 1.5 : 0;

    ctx.fillStyle = isThreat ? 'rgba(65, 8, 14, 0.92)' : 'rgba(15, 23, 34, 0.88)';
    ctx.strokeStyle = isThreat ? '#ef4444' : 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = isThreat ? 2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(bx + jx, by + jy, bw, bh, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isThreat ? '#fecaca' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + jx + bw / 2, by + jy + bh / 2 + 0.5);
    ctx.restore();
  }

  _drawDoors(ctx, w, h, doorOpen, impact) {
    const o = clamp(doorOpen, 0, 1);
    const half = w * 0.5;
    const panelW = half * (1 - o * 0.96);

    const drawPanel = (x, isLeft) => {
      const grad = ctx.createLinearGradient(x, 0, x + panelW, 0);
      if (isLeft) {
        grad.addColorStop(0, '#2a3038');
        grad.addColorStop(0.55, '#424b57');
        grad.addColorStop(0.88, '#303740');
        grad.addColorStop(1, '#15181d');
      } else {
        grad.addColorStop(0, '#15181d');
        grad.addColorStop(0.12, '#303740');
        grad.addColorStop(0.45, '#424b57');
        grad.addColorStop(1, '#2a3038');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, panelW, h);

      // ヘアライン金属筋
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(x + panelW * ((i + 0.5) / 6), 0, 1.5, h);
      }

      // 端のゴム縁
      const seamW = Math.min(8, panelW);
      ctx.fillStyle = '#0c0f14';
      ctx.fillRect(isLeft ? x + panelW - seamW : x, 0, seamW, h);
    };

    if (panelW > 0.5) {
      drawPanel(0, true);
      drawPanel(w - panelW, false);
    }

    // 衝撃波（締め出し成功/失敗）
    if (impact && o < 0.2) {
      const a = clamp(impact.timer / 0.7, 0, 1);
      const col = impact.kind === 'monster' ? `rgba(239, 68, 68, ${a * 0.75})` : `rgba(226, 232, 240, ${a * 0.4})`;
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = impact.kind === 'monster' ? 4 : 2;
      const r = (1 - a) * w * 0.45 + 16;
      ctx.beginPath();
      ctx.arc(half, h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
      if (impact.kind === 'monster') {
        ctx.fillStyle = `rgba(239, 68, 68, ${a * 0.22})`;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }
  }

  _drawFrame(ctx, w, h) {
    // 周囲のエレベーター内部の枠・ビネット
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.26, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#181d25';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, w, h);
  }

  _drawGameOverOverlay(ctx, w, h, phaseTime) {
    const flash = Math.max(0, 0.75 - phaseTime * 2.2);
    if (flash > 0) {
      ctx.fillStyle = `rgba(200, 16, 28, ${flash})`;
      ctx.fillRect(0, 0, w, h);
    }
    // 走査線グリッチ
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }
  }
}
