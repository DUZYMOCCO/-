/**
 * 50Fエレベーター 実写ホラー合成 Canvas2D レンダラー
 * ビルモード（実写廊下3種・人間4種・異変16種）と
 * 宇宙船モード（SF廊下3種・乗員3種・異星体8種・エアロック隔壁・無重力・減圧ミスト・酸液スマッジ）を描画。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// 実写廊下画像（540x720）内の金属エレベーター開口部比率（宇宙船背景3種も同一座標に整列済み）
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
    // 宇宙船用：無重力デブリ・減圧ミスト・星空の固定シードデータ
    this.debris = Array.from({ length: 22 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.4 + (i % 4) * 0.9,
      sp: 0.04 + (i % 5) * 0.02,
      ph: i * 1.7,
    }));
    this.stars = Array.from({ length: 56 }, (_, i) => ({
      x: ((i * 61 + 17) % 100) / 100,
      y: ((i * 37 + 29) % 100) / 100,
      r: 0.7 + (i % 3) * 0.55,
      a: 0.35 + ((i * 19) % 60) / 100,
    }));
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

  _getBgImage(theme, isSpace) {
    let key;
    if (isSpace) {
      key =
        theme === 'red'
          ? 'space-bg-red'
          : theme === 'breach'
          ? 'space-bg-breach'
          : 'space-bg-normal';
    } else {
      key =
        theme === 'red'
          ? 'bg-hallway-red'
          : theme === 'ruin'
          ? 'bg-hallway-ruin'
          : 'bg-hallway-normal';
    }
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
    const isSpace = game.themeMode === 'spaceship';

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
      shakeY = Math.sin(this.time * (isSpace ? 52 : 44)) * 1.15;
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
    const spaceHazard = game.currentFloor ? game.currentFloor.spaceHazard || 'none' : 'none';
    const bgImg = this._getBgImage(theme, isSpace);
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
      ctx.fillStyle = isSpace ? '#060a10' : '#0b0e12';
      ctx.fillRect(0, 0, w, h);
    }

    // ---- 開口部内部クリップ（廊下・暗がり・人物・鉄扉/エアロック） ----
    ctx.save();
    ctx.beginPath();
    ctx.rect(ap.x, ap.y, ap.w, ap.h);
    ctx.clip();

    const openAmt = game.phase === 'title' ? 0.62 : game.doorOpen;
    if (openAmt > 0.01) {
      // 蛍光灯チラつき＋停電暗幕（宇宙船時は赤い非常電源パルス）
      const darkAlpha = clamp(1 - lightLevel, 0, 0.94);
      if (darkAlpha > 0.01) {
        ctx.fillStyle = `rgba(3, 5, 8, ${darkAlpha * 0.92})`;
        ctx.fillRect(ap.x, ap.y, ap.w, ap.h);
      }
      if (isSpace && isBlackout) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 18);
        ctx.fillStyle = `rgba(190, 22, 32, ${0.14 + pulse * 0.16})`;
        ctx.fillRect(ap.x, ap.y, ap.w, ap.h);
      }

      // 階数/区画ステンシル（奥の暗い壁に薄く浮かび上がる）
      ctx.save();
      const deckLabel = isSpace && game.currentNode
        ? game.currentNode.short
        : `${game.floor}F`;
      ctx.fillStyle =
        theme === 'red'
          ? `rgba(255, 110, 110, ${0.28 * lightLevel})`
          : isSpace
          ? `rgba(103, 232, 249, ${0.24 * lightLevel})`
          : `rgba(220, 232, 230, ${0.2 * lightLevel})`;
      ctx.font = `700 ${Math.round(ap.w * 0.095)}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(deckLabel, ap.x + ap.w * 0.5, ap.y + ap.h * 0.36);
      ctx.restore();

      // タイトル画面の不穏な影
      if (game.phase === 'title') {
        const teaserKey = isSpace ? 'space-mimic-visor' : 'mimic-fake-guard';
        const teaser = this._getSprite(teaserKey);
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
            isSpace ? 0.38 : 0.34,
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
          this._drawEntity(ctx, ap, e, lightLevel, theme, isSpace);
        }
      }

      // 宇宙船専用ハザード環境オーバーレイ（開口部内）
      if (isSpace && game.phase !== 'title') {
        if (spaceHazard === 'zero_g') {
          this._drawZeroGDebris(ctx, ap);
        } else if (spaceHazard === 'hull_breach') {
          this._drawBreachMist(ctx, ap);
        }
      }
    }

    // スライド扉（ビル用 / 宇宙船エアロック隔壁）
    if (isSpace) {
      this._drawSpaceDoors(ctx, ap, openAmt, game.doorImpact, theme, spaceHazard);
    } else {
      this._drawDoors(ctx, ap, openAmt, game.doorImpact, theme);
    }

    ctx.restore(); // 開口部クリップ解除

    // 実写フレームの薄い金属エッジを上に薄く戻して立体感を出す
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.rect(0, 0, ap.x + 2, h);
      ctx.rect(ap.x + ap.w - 2, 0, w - (ap.x + ap.w) + 2, h);
      ctx.rect(0, 0, w, ap.y + 2);
      ctx.rect(0, ap.y + ap.h - 2, w, h - (ap.y + ap.h) + 2);
      ctx.clip();
      ctx.drawImage(bgImg, rect.dx, rect.dy, rect.dw, rect.dh);
      ctx.restore();
    }

    // セリフ字幕テロップ（顔や上半身に一切被らない画面下部に表示）
    if (
      openAmt > 0.15 &&
      game.phase !== 'title' &&
      game.phase !== 'gameover' &&
      game.phase !== 'clear' &&
      game.currentFloor
    ) {
      const lines = game.currentFloor.entities
        .filter((e) => e.state !== 'boarded' && e.state !== 'blocked' && e.spawnDelay <= 0 && e.speech)
        .sort((a, b) => a.z - b.z)
        .filter((e) => {
          const p = clamp(1 - e.z, 0, 1);
          return p > 0.06 && p < 0.96;
        })
        .map((e) => e.speech)
        .slice(0, 2);
      if (lines.length > 0) {
        this._drawSubtitles(ctx, w, h, ap, lines, isSpace);
      }
    }

    // 宇宙船モード時の極小カメラOSD
    if (isSpace && game.phase !== 'title' && game.phase !== 'gameover' && game.phase !== 'clear') {
      this._drawSpaceOsd(ctx, ap, game, spaceHazard);
    }

    // ゲームオーバー：カメラへ猛スピードで飛び込んでくるジャンプスケア！
    if (game.phase === 'gameover') {
      this._drawJumpScare(ctx, w, h, game, isSpace);
    }

    // クリア時の光演出（ビル：朝の光 / 宇宙船：エンディング別5種）
    if (game.phase === 'clear') {
      if (isSpace) {
        const a = clamp(game.phaseTime * 0.85, 0, 0.92);
        const vis = game.ending?.visual || 'ark';
        if (vis === 'dawn') {
          // 真エンド：黄金＋蒼い惑星地平線の夜明け
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, `rgba(2, 6, 23, ${a * 0.92})`);
          grad.addColorStop(0.52, `rgba(14, 116, 144, ${a * 0.72})`);
          grad.addColorStop(0.76, `rgba(253, 224, 71, ${a * 0.62})`);
          grad.addColorStop(1, `rgba(254, 249, 195, ${a * 0.82})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          for (const st of this.stars) {
            if (st.y > 0.68) continue;
            const twinkle = 0.65 + 0.35 * Math.sin(this.time * 2.5 + st.x * 20);
            ctx.fillStyle = `rgba(254, 249, 195, ${st.a * twinkle * a})`;
            ctx.beginPath();
            ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (vis === 'warp') {
          // ワープ跳躍ストリーク
          const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, h * 0.78);
          grad.addColorStop(0, `rgba(224, 242, 254, ${a * 0.78})`);
          grad.addColorStop(0.4, `rgba(14, 165, 233, ${a * 0.55})`);
          grad.addColorStop(1, `rgba(2, 6, 23, ${a * 0.94})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          for (let i = 0; i < 36; i++) {
            const ang = (i / 36) * Math.PI * 2;
            const r0 = 20 + ((this.time * 180 + i * 29) % 120);
            const r1 = r0 + 95 + (i % 4) * 35;
            ctx.strokeStyle = `rgba(186, 230, 253, ${0.42 * a})`;
            ctx.lineWidth = 1.4 + (i % 3) * 0.8;
            ctx.beginPath();
            ctx.moveTo(w * 0.5 + Math.cos(ang) * r0, h * 0.5 + Math.sin(ang) * r0);
            ctx.lineTo(w * 0.5 + Math.cos(ang) * r1, h * 0.5 + Math.sin(ang) * r1);
            ctx.stroke();
          }
          ctx.restore();
        } else if (vis === 'void') {
          // 単独生還：冷たい暗黒宇宙
          ctx.fillStyle = `rgba(2, 4, 10, ${a * 0.92})`;
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          for (let i = 0; i < this.stars.length; i += 3) {
            const st = this.stars[i];
            ctx.fillStyle = `rgba(203, 213, 225, ${st.a * 0.55 * a})`;
            ctx.beginPath();
            ctx.arc(st.x * w, st.y * h, st.r * 0.85, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (vis === 'drift') {
          // 静かな漂流
          const grad = ctx.createRadialGradient(w * 0.5, h * 0.44, 16, w * 0.5, h * 0.48, h * 0.82);
          grad.addColorStop(0, `rgba(30, 58, 138, ${a * 0.42})`);
          grad.addColorStop(1, `rgba(2, 6, 23, ${a * 0.92})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          for (const st of this.stars) {
            ctx.fillStyle = `rgba(226, 232, 240, ${st.a * 0.72 * a})`;
            ctx.beginPath();
            ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else {
          // ark / lab：青い惑星大気光
          const grad = ctx.createRadialGradient(w * 0.5, h * 0.44, 16, w * 0.5, h * 0.48, h * 0.82);
          grad.addColorStop(0, vis === 'lab' ? `rgba(167, 243, 208, ${a * 0.52})` : `rgba(186, 230, 253, ${a * 0.65})`);
          grad.addColorStop(0.45, vis === 'lab' ? `rgba(15, 118, 110, ${a * 0.54})` : `rgba(14, 116, 144, ${a * 0.52})`);
          grad.addColorStop(1, `rgba(2, 6, 23, ${a * 0.86})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          for (const st of this.stars) {
            const twinkle = 0.65 + 0.35 * Math.sin(this.time * 2.5 + st.x * 20);
            ctx.fillStyle = `rgba(224, 242, 254, ${st.a * twinkle * a})`;
            ctx.beginPath();
            ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      } else {
        const a = clamp(game.phaseTime * 0.85, 0, 0.72);
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.48, h * 0.78);
        grad.addColorStop(0, `rgba(255, 248, 220, ${a})`);
        grad.addColorStop(1, `rgba(255, 210, 140, ${a * 0.12})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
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

  _drawEntity(ctx, ap, e, lightLevel, theme, isSpace) {
    const p = clamp(1 - e.z, 0, 1);
    const persp = 0.26 + Math.pow(p, 1.38) * 0.94;
    const isFloat = Boolean(e.floating);
    const floatLift = isFloat
      ? ap.h * (0.08 + 0.03 * Math.sin(this.time * 1.9 + e.jitterSeed * 12))
      : 0;
    const footY = ap.y + ap.h * (0.50 + Math.pow(p, 1.24) * 0.46) - floatLift;
    const heightBoost =
      e.style === 'shadow_tall' || e.style === 'hollow_suit'
        ? 1.12
        : e.style === 'tall_stretch' || e.style === 'xeno_hunter'
        ? 1.07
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
    const bob =
      isBlink || isClosePause || isPeek || isFloat
        ? 0
        : Math.abs(Math.sin(stride)) * figH * (isBursted ? 0.042 : 0.026);
    let sway = isBlink ? 0 : Math.sin(stride * 0.5) * 0.022;
    if (isFloat && !isPeek && !isClosePause) sway = Math.sin(this.time * 1.3 + e.jitterSeed * 10) * 0.095;
    else if (isPeek) sway = e.peekSide * 0.06;
    else if (isClosePause) sway = Math.sin(this.time * 18 + e.jitterSeed * 9) * 0.04;
    else if (isCeiling) sway = Math.sin(stride * 0.9) * 0.08;
    else if (isBursted) sway = Math.sin(stride * 0.8) * 0.065;

    const corridorHalfW = ap.w * (0.11 + Math.pow(p, 1.15) * 0.22);
    const converge = isPeek ? 1.0 : 0.38 + 0.62 * clamp(e.z / 0.28, 0, 1);
    const laneX = isPeek
      ? (e.lane || 0) * ap.w * 0.34
      : (e.lane || 0) * corridorHalfW * converge;
    const jitterMag = isCeiling ? 5.2 : isBursted ? 4.8 : isThreat && !isBlink && !isFloat ? 2.8 : 0;
    const cx =
      ap.x +
      ap.w * 0.5 +
      laneX +
      (jitterMag > 0 ? Math.sin(this.time * 42 + e.jitterSeed * 15) * jitterMag * persp : 0);

    // 接地影（浮遊中は床影を省略、スプライト下端余白に合わせて接地感を調整）
    if (!isFloat) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${isCeiling ? 0.28 : 0.42 + p * 0.16})`;
      ctx.beginPath();
      if (isCeiling) {
        const ceilShadowY = ap.y + ap.h * (0.28 - Math.pow(p, 1.1) * 0.20);
        ctx.ellipse(cx, Math.max(ap.y + 4, ceilShadowY), figW * 0.30, Math.max(3, figH * 0.03), 0, 0, Math.PI * 2);
      } else {
        const footAnchorY = isSpace ? footY - figH * 0.028 : footY - 4;
        ctx.ellipse(cx, footAnchorY, figW * 0.26, Math.max(2.5, figH * 0.022), 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    const key = isThreat ? e.revealSpriteKey || e.spriteKey : e.spriteKey;
    const img = this._getSprite(key);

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
        }
      } else {
        ctx.translate(cx, footY - bob);
        ctx.rotate(sway);
        if (isPeek && e.style === 'peeker' && e.peekSide < 0) {
          ctx.scale(-1, 1);
        }
      }

      if (isSnap || (isBlink && e.blinkFlash > 0)) {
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

    // セリフは render() 側で画面下部テロップ（_drawSubtitles）として描画し、顔に被らせない
  }

  _drawSubtitles(ctx, w, h, ap, lines, isSpace = false) {
    ctx.save();
    const fontSize = clamp(Math.round(w * 0.038), 12, 15);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    const padX = 13;
    const padY = 7;
    const bh = fontSize + padY * 2;
    const gap = 6;
    const bottomY = Math.min(h - 22, ap.y + ap.h - 20);

    // 近いキャラのセリフを一番下にして上方向へ最大2行積み上げる
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i];
      const maxTextW = Math.max(80, w - 44 - padX * 2);
      const tw = Math.min(maxTextW, ctx.measureText(text).width);
      const bw = tw + padX * 2;
      const bx = (w - bw) * 0.5;
      const cy = bottomY - bh * 0.5 - i * (bh + gap);
      const by = cy - bh * 0.5;

      ctx.fillStyle = isSpace ? 'rgba(6, 16, 26, 0.86)' : 'rgba(12, 18, 26, 0.84)';
      ctx.strokeStyle = isSpace ? 'rgba(103, 232, 249, 0.45)' : 'rgba(226, 232, 240, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, isSpace ? 6 : 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isSpace ? '#e0f2fe' : '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w * 0.5, cy + 0.5, maxTextW);
    }
    ctx.restore();
  }

  _drawZeroGDebris(ctx, ap) {
    ctx.save();
    for (const d of this.debris) {
      const x = ap.x + ((d.x + Math.sin(this.time * 0.4 + d.ph) * 0.04 + 1) % 1) * ap.w;
      const y = ap.y + ((d.y - this.time * d.sp * 0.35 + 10) % 1) * ap.h;
      ctx.fillStyle = d.r > 2.2 ? 'rgba(165, 243, 252, 0.34)' : 'rgba(203, 213, 225, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBreachMist(ctx, ap) {
    ctx.save();
    // 奥から手前へ吹き付ける減圧ミスト筋
    for (let i = 0; i < 8; i++) {
      const prog = (this.time * (0.9 + (i % 3) * 0.28) + i * 0.31) % 1;
      const sx = ap.x + ap.w * (0.12 + ((i * 37) % 76) / 100);
      const sy = ap.y + ap.h * (0.16 + prog * 0.78);
      const len = ap.h * (0.12 + prog * 0.16);
      const alpha = Math.sin(prog * Math.PI) * 0.22;
      const grad = ctx.createLinearGradient(sx, sy - len * 0.4, sx, sy + len);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0)');
      grad.addColorStop(0.5, `rgba(224, 242, 254, ${alpha})`);
      grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4 + prog * 8;
      ctx.beginPath();
      ctx.moveTo(sx + Math.sin(this.time * 4 + i) * 6, sy - len * 0.3);
      ctx.lineTo(sx - Math.sin(this.time * 3 + i) * 10, sy + len);
      ctx.stroke();
    }
    // 時折散る配線スパーク
    const sparkCycle = (this.time * 1.7) % 1;
    if (sparkCycle < 0.08) {
      const spx = ap.x + ap.w * (0.28 + 0.44 * Math.abs(Math.sin(Math.floor(this.time * 1.7) * 5.3)));
      const spy = ap.y + ap.h * 0.18;
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 5; k++) {
        const ang = k * 1.2 + this.time * 13;
        ctx.beginPath();
        ctx.moveTo(spx, spy);
        ctx.lineTo(spx + Math.cos(ang) * (10 + k * 4), spy + Math.sin(ang) * 14 + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawSpaceOsd(ctx, ap, game, spaceHazard) {
    ctx.save();
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';
    const x = ap.x + 10;
    const y = ap.y + 10;
    const label = game.currentNode
      ? `${game.currentNode.short} ${game.route.length}/6`
      : `DECK ${String(game.floor).padStart(2, '0')}`;
    ctx.fillStyle = 'rgba(103, 232, 249, 0.78)';
    ctx.fillText(label, x, y);
    if (spaceHazard === 'zero_g') {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.fillText('0G', x, y + 13);
    } else if (spaceHazard === 'hull_breach') {
      const blink = Math.floor(this.time * 4) % 2 === 0;
      ctx.fillStyle = blink ? 'rgba(251, 146, 60, 0.92)' : 'rgba(251, 146, 60, 0.45)';
      ctx.fillText('BREACH', x, y + 13);
    }
    ctx.restore();
  }

  _drawSpaceDoors(ctx, ap, doorOpen, impact, theme, spaceHazard) {
    const o = clamp(doorOpen, 0, 1);
    const half = ap.w * 0.5;
    const panelW = half * (1 - o * 0.98);

    const drawAirlockPanel = (x, isLeft) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, ap.y, panelW, ap.h);
      ctx.clip();

      ctx.drawImage(this.doorTex, x, ap.y, Math.max(panelW, 1), ap.h);

      // 重いチタン鋼鉄シェーディング
      const grad = ctx.createLinearGradient(x, 0, x + panelW, 0);
      if (isLeft) {
        grad.addColorStop(0, 'rgba(7, 11, 16, 0.76)');
        grad.addColorStop(0.5, 'rgba(48, 62, 78, 0.30)');
        grad.addColorStop(0.9, 'rgba(15, 23, 34, 0.62)');
        grad.addColorStop(1, 'rgba(4, 7, 11, 0.96)');
      } else {
        grad.addColorStop(0, 'rgba(4, 7, 11, 0.96)');
        grad.addColorStop(0.1, 'rgba(15, 23, 34, 0.62)');
        grad.addColorStop(0.5, 'rgba(48, 62, 78, 0.30)');
        grad.addColorStop(1, 'rgba(7, 11, 16, 0.76)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, ap.y, panelW, ap.h);

      // 構造リブ（水平の補強梁）
      ctx.fillStyle = 'rgba(12, 18, 26, 0.55)';
      ctx.fillRect(x, ap.y + ap.h * 0.24, panelW, 10);
      ctx.fillRect(x, ap.y + ap.h * 0.74, panelW, 10);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(x, ap.y + ap.h * 0.24 + 10, panelW, 2);
      ctx.fillRect(x, ap.y + ap.h * 0.74 + 10, panelW, 2);

      // 黄黒ハザードストライプ（内側縁の上下）
      const stripeW = Math.min(20, panelW);
      const sx = isLeft ? x + panelW - stripeW - 6 : x + 6;
      if (panelW > 18) {
        for (const bandY of [ap.y + ap.h * 0.08, ap.y + ap.h * 0.84]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(sx, bandY, stripeW, ap.h * 0.07);
          ctx.clip();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(sx, bandY, stripeW, ap.h * 0.07);
          ctx.fillStyle = 'rgba(234, 179, 8, 0.72)';
          for (let yy = bandY - 24; yy < bandY + ap.h * 0.09; yy += 12) {
            ctx.beginPath();
            ctx.moveTo(sx - 4, yy);
            ctx.lineTo(sx + stripeW + 4, yy + 8);
            ctx.lineTo(sx + stripeW + 4, yy + 13);
            ctx.lineTo(sx - 4, yy + 5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 非常灯の色反射
      if (theme === 'red') {
        ctx.fillStyle = 'rgba(200, 32, 32, 0.16)';
        ctx.fillRect(x, ap.y, panelW, ap.h);
      } else if (spaceHazard === 'hull_breach') {
        ctx.fillStyle = 'rgba(251, 146, 60, 0.10)';
        ctx.fillRect(x, ap.y, panelW, ap.h);
      }

      // ゴム縁＆ステータスLEDシーム
      const seamW = Math.min(7, panelW);
      const seamX = isLeft ? x + panelW - seamW : x;
      ctx.fillStyle = '#05080c';
      ctx.fillRect(seamX, ap.y, seamW, ap.h);

      const ledColor =
        theme === 'red' || spaceHazard === 'hull_breach'
          ? 'rgba(248, 113, 113, 0.85)'
          : o > 0.04
          ? 'rgba(251, 191, 36, 0.78)'
          : 'rgba(56, 189, 248, 0.88)';
      ctx.fillStyle = ledColor;
      ctx.fillRect(isLeft ? seamX + 1 : seamX + seamW - 3, ap.y + 8, 2, ap.h - 16);

      ctx.restore();
    };

    if (panelW > 0.5) {
      drawAirlockPanel(ap.x, true);
      drawAirlockPanel(ap.x + ap.w - panelW, false);
    }

    // 閉鎖時の電磁ロックバー
    if (o < 0.05) {
      const mx = ap.x + ap.w * 0.5;
      ctx.save();
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = theme === 'red' ? '#f87171' : '#38bdf8';
      ctx.lineWidth = 1.5;
      for (const ry of [0.34, 0.66]) {
        ctx.beginPath();
        ctx.roundRect(mx - 14, ap.y + ap.h * ry - 7, 28, 14, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 異星体締め出し後の酸液スプラッシュ（蛍光グリーン飛沫＋不規則な垂れ筋＋腐食スモーク）
    if (this.smudgeTimer > 0 && o < 0.18) {
      const a = clamp(this.smudgeTimer / 2.6, 0, 1) * 0.78;
      const sx = ap.x + ap.w * 0.5;
      const sy = ap.y + ap.h * 0.48;
      ctx.save();
      const sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, ap.w * 0.26);
      sg.addColorStop(0, `rgba(163, 230, 53, ${a})`);
      sg.addColorStop(0.45, `rgba(101, 163, 13, ${a * 0.46})`);
      sg.addColorStop(1, 'rgba(20, 83, 45, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(ap.x, ap.y, ap.w, ap.h);

      // 不規則な酸の飛沫ドット
      const blobs = [
        [-28, -22, 6.5], [-12, -16, 10], [8, -24, 5.5], [22, -12, 8.5],
        [-19, 8, 7], [4, 2, 12], [29, 14, 5], [-34, 6, 4.5],
        [15, 22, 6], [-8, 28, 5.5], [38, -28, 3.8], [-40, -14, 3.6],
      ];
      ctx.fillStyle = `rgba(190, 242, 100, ${a * 0.85})`;
      for (const [bx, by, br] of blobs) {
        ctx.beginPath();
        ctx.ellipse(sx + bx, sy + by, br, br * 1.15, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // 不規則に垂れ落ちる筋と先端の雫
      const drips = [
        [-22, -8, 48, 3.2], [-10, -14, 72, 4.0], [5, -6, 62, 3.6],
        [19, -12, 44, 2.8], [28, 4, 34, 2.4],
      ];
      for (const [ox, oy, len, lw] of drips) {
        ctx.strokeStyle = `rgba(163, 230, 53, ${a * 0.9})`;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx + ox, sy + oy);
        ctx.quadraticCurveTo(sx + ox + (ox > 0 ? 3 : -3), sy + oy + len * 0.5, sx + ox, sy + oy + len);
        ctx.stroke();
        ctx.fillStyle = `rgba(217, 249, 157, ${a * 0.95})`;
        ctx.beginPath();
        ctx.arc(sx + ox, sy + oy + len, lw * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      // 腐食の薄い煙
      for (let k = 0; k < 3; k++) {
        const rise = (2.6 - this.smudgeTimer) * (14 + k * 5);
        ctx.fillStyle = `rgba(217, 249, 157, ${a * (0.16 - k * 0.03)})`;
        ctx.beginPath();
        ctx.arc(
          sx + (k - 1) * 18 + Math.sin(this.time * 3.5 + k * 1.4) * 7,
          sy - 20 - rise - k * 12,
          18 + k * 7,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }

    // 衝撃波
    if (impact && o < 0.25) {
      const a = clamp(impact.timer / 0.8, 0, 1);
      ctx.save();
      ctx.strokeStyle =
        impact.kind === 'monster'
          ? `rgba(163, 230, 53, ${a * 0.82})`
          : `rgba(125, 211, 252, ${a * 0.5})`;
      ctx.lineWidth = impact.kind === 'monster' ? 5 : 2;
      const r = (1 - a) * ap.w * 0.52 + 18;
      ctx.beginPath();
      ctx.arc(ap.x + ap.w * 0.5, ap.y + ap.h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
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

      if (theme === 'red') {
        ctx.fillStyle = 'rgba(200, 32, 32, 0.14)';
        ctx.fillRect(x, ap.y, panelW, ap.h);
      }

      const seamW = Math.min(7, panelW);
      ctx.fillStyle = '#080a0d';
      ctx.fillRect(isLeft ? x + panelW - seamW : x, ap.y, seamW, ap.h);
      ctx.restore();
    };

    if (panelW > 0.5) {
      drawPanel(ap.x, true);
      drawPanel(ap.x + ap.w - panelW, false);
    }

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

  _drawJumpScare(ctx, w, h, game, isSpace) {
    const t = game.phaseTime;
    const e = game.gameOverEntity;
    const key = e ? e.revealSpriteKey || e.spriteKey : null;
    const img = key ? this._getSprite(key) : null;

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

    const strobe = t < 0.55 && Math.floor(t * 28) % 2 === 0;
    if (strobe) {
      ctx.fillStyle = isSpace ? 'rgba(132, 204, 22, 0.30)' : 'rgba(210, 16, 26, 0.42)';
      ctx.fillRect(0, 0, w, h);
    } else if (t < 0.8) {
      ctx.fillStyle = `rgba(120, 8, 16, ${0.42 * (1 - t / 0.8)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawAtmosphere(ctx, w, h, isGameOver) {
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

    ctx.fillStyle = isGameOver ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.11)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.24, w * 0.5, h * 0.5, h * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}
