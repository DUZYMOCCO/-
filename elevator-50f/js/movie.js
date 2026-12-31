/**
 * 50Fエレベーター シネマティック・エンディングムービープレイヤー（Canvas2D 60fps）
 * 宇宙船モード全10種＋ビルクリア1種の計11本の短編ムービー（3.8〜5.2秒）を描画。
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
  true_savior: {
    id: 'true_savior',
    duration: 5.2,
    scene: 'true_savior',
    badge: '★ TRUE END 01',
    title: '【真】暁の完全帰還',
    accent: '#facc15',
    lines: [
      '全隔壁を突破し、実験型ワープ艇が射出された――',
      '蒼い母星の夜明けが、全員の顔を照らした。',
    ],
  },
  warp_sacrifice: {
    id: 'warp_sacrifice',
    duration: 4.6,
    scene: 'warp_sacrifice',
    badge: 'END 02',
    title: '光速の代償',
    accent: '#38bdf8',
    lines: [
      '背後で母船が閃光を上げ、艇は光速へ突入した。',
      '途切れた通信の向こうに、残した声がある。',
    ],
  },
  warp_alone: {
    id: 'warp_alone',
    duration: 4.6,
    scene: 'warp_alone',
    badge: 'END 03',
    title: '凍てつく星間航路',
    accent: '#93c5fd',
    lines: [
      '蒼灰色の星雲を抜け、艇は静かに減速した。',
      '赤い恒星だけが、遠い行き先を示している。',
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
      '格納庫ハッチが開き、満員の輸送艇が発進した。',
      '灯りの並んだ船窓が、青い大気へと昇っていく。',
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
      '火花を引きながら、傷ついたシャトルは軌道へ出た。',
      '救難信号の輪が、暗い宇宙へ広がっていく。',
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
      '観測窓の向こうで、母船が傾きながら沈んでいく。',
      '広い船室に、赤い非常灯だけが脈打っていた。',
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
      '母船から切り離されたポッドが、残骸を縫って飛ぶ。',
      '暖かい灯りを抱えたまま、青い星へ向かった。',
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
      '小さな救命艇が、星の海をゆっくりと漂う。',
      '青いビーコンだけが、返事のない闇を叩く。',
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
      '重い隔壁が閉じ、無音の宇宙へ弾き出された。',
      '母船の灯りが最後に赤く瞬き――完全に消えた。',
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
      '持ち出した検体カプセルが、貨物室で脈打っている。',
      '真相を乗せたシャトルは、星々を抜けていった。',
    ],
  },
  building_clear: {
    id: 'building_clear',
    duration: 3.8,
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

export class EndingMoviePlayer {
  constructor() {
    this.active = false;
    this.script = null;
    this.time = 0;
    this.rescued = 0;
    this.totalHumans = 0;
    this.replayOnly = false;
    this.stars = Array.from({ length: 76 }, (_, i) => ({
      x: ((i * 67 + 13) % 1000) / 1000,
      y: ((i * 43 + 29) % 1000) / 1000,
      r: 0.6 + (i % 4) * 0.45,
      a: 0.32 + ((i * 17) % 68) / 100,
      ang: (i / 76) * Math.PI * 2 + (i % 5) * 0.08,
      spd: 0.4 + (i % 7) * 0.18,
    }));
    this.debris = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 89 + 11) % 100) / 100,
      y: ((i * 53 + 7) % 100) / 100,
      s: 2 + (i % 4) * 1.6,
      rot: i * 0.7,
    }));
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

  render(ctx, w, h) {
    if (!this.script) return;
    const t = this.time;
    const dur = this.script.duration;
    const p = clamp(t / dur, 0, 1);

    ctx.save();
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, w, h);

    // シーン本体
    switch (this.script.scene) {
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

    // 上下レターボックス（映画の黒帯）
    const barMax = Math.round(h * 0.115);
    const barOpen = easeOutCubic(Math.min(1, t / 0.45));
    const barH = Math.round(barMax * barOpen);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // 2段階の字幕テキスト（黒帯の上部に美しく配置）
    const lineIdx = p < 0.48 ? 0 : 1;
    const localP = p < 0.48 ? p / 0.48 : (p - 0.48) / 0.52;
    const subAlpha =
      localP < 0.16 ? localP / 0.16 : localP > 0.84 ? (1 - localP) / 0.16 : 1;
    const text = this.script.lines[lineIdx] || '';
    if (text && subAlpha > 0.02) {
      this._drawSubtitle(ctx, w, h, barH, text, clamp(subAlpha, 0, 1));
    }

    // 後半でエンディングタイトル＆バッジを静かにフェードイン
    if (p > 0.54) {
      const ta = clamp((p - 0.54) / 0.18, 0, 1) * (p > 0.92 ? (1 - p) / 0.08 : 1);
      this._drawTitleCard(ctx, w, h, ta);
    }

    // 薄い走査線＆開始/終了フェード
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);

    const fadeIn = t < 0.35 ? 1 - t / 0.35 : 0;
    const fadeOut = p > 0.88 ? (p - 0.88) / 0.12 : 0;
    const black = clamp(Math.max(fadeIn, fadeOut), 0, 1);
    if (black > 0.005) {
      ctx.fillStyle = `rgba(0,0,0,${black})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  _drawStars(ctx, w, h, t, alpha = 1, count = this.stars.length) {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const s = this.stars[i];
      const tw = 0.65 + 0.35 * Math.sin(t * 2.4 + i);
      ctx.fillStyle = `rgba(226, 240, 255, ${s.a * tw * alpha})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawWarpStreaks(ctx, w, h, t, intensity, color = '186,230,253') {
    const cx = w * 0.5;
    const cy = h * 0.48;
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const s = this.stars[i % this.stars.length];
      const speed = (140 + s.spd * 260) * (0.6 + intensity);
      const r0 = ((t * speed + i * 31) % (Math.max(w, h) * 0.72));
      const len = 36 + intensity * 120 * s.spd;
      ctx.strokeStyle = `rgba(${color}, ${clamp(intensity * s.a * 0.85, 0, 0.9)})`;
      ctx.lineWidth = 1.0 + (i % 3) * 0.75;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(s.ang) * r0, cy + Math.sin(s.ang) * r0);
      ctx.lineTo(cx + Math.cos(s.ang) * (r0 + len), cy + Math.sin(s.ang) * (r0 + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawShipSilhouette(ctx, x, y, scale, kind = 'warp', glowColor = '#38bdf8', tilt = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);

    // 推進炎
    const fl = 16 + Math.sin(this.time * 48) * 6;
    const eg = ctx.createLinearGradient(0, 0, -fl * 1.9, 0);
    eg.addColorStop(0, glowColor);
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.moveTo(-14, -5);
    ctx.lineTo(-14 - fl * 1.8, 0);
    ctx.lineTo(-14, 5);
    ctx.closePath();
    ctx.fill();

    if (kind === 'warp') {
      // 実験型ワープ艇（流線型＋リング）
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(-6, 0, 10, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(6, -8);
      ctx.lineTo(-16, -6);
      ctx.lineTo(-16, 6);
      ctx.lineTo(6, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.ellipse(12, 0, 6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'shuttle') {
      // 大型輸送シャトル
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(14, -12);
      ctx.lineTo(-20, -12);
      ctx.lineTo(-26, -6);
      ctx.lineTo(-26, 6);
      ctx.lineTo(-20, 12);
      ctx.lineTo(14, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 明るい船窓
      ctx.fillStyle = '#fef3c7';
      for (const wx of [-10, -2, 6, 14]) {
        ctx.fillRect(wx, -3, 4.5, 3.5);
      }
    } else {
      // 丸い脱出ポッド
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(4, -2, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawMothership(ctx, cx, cy, scale, alertAlpha = 0.8, tilt = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#090e17';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-120, -18);
    ctx.lineTo(-50, -34);
    ctx.lineTo(42, -26);
    ctx.lineTo(108, -10);
    ctx.lineTo(118, 8);
    ctx.lineTo(50, 26);
    ctx.lineTo(-60, 28);
    ctx.lineTo(-122, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 非常赤ランプ
    if (alertAlpha > 0.02) {
      ctx.fillStyle = `rgba(248, 113, 113, ${alertAlpha})`;
      for (const lx of [-80, -32, 14, 62]) {
        ctx.beginPath();
        ctx.arc(lx, -6, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _sceneTrueSavior(ctx, w, h, t, dur) {
    if (t < 1.8) {
      // 前半：母船からワープ艇射出
      const p = t / 1.8;
      this._drawStars(ctx, w, h, t, 0.9);
      const redBlink = 0.4 + 0.6 * Math.abs(Math.sin(t * 7));
      this._drawMothership(ctx, w * 0.25 - p * 40, h * 0.44, 0.95, redBlink, -0.06);
      const sx = w * 0.30 + easeOutCubic(p) * w * 0.38;
      const sy = h * 0.48 - p * 18;
      this._drawShipSilhouette(ctx, sx, sy, 1.1 + p * 0.25, 'warp', '#38bdf8', -0.08);
      // ワープリング展開
      ctx.save();
      ctx.strokeStyle = `rgba(125, 211, 252, ${p * 0.7})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(sx + 26, sy, 10 + p * 22, 34 + p * 70, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (t < 3.0) {
      // 中盤：高速ワープ跳躍→ホワイトフラッシュ
      const p = (t - 1.8) / 1.2;
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, h * 0.7);
      bg.addColorStop(0, `rgba(186, 230, 253, ${0.35 + p * 0.45})`);
      bg.addColorStop(0.5, 'rgba(12, 74, 110, 0.7)');
      bg.addColorStop(1, '#020617');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      this._drawWarpStreaks(ctx, w, h, t, 0.7 + p * 0.7, '224,242,254');
      this._drawShipSilhouette(ctx, w * 0.5, h * 0.50, 1.25 - p * 0.3, 'warp', '#fef08a', -0.02);
      if (p > 0.78) {
        const fa = (p - 0.78) / 0.22;
        ctx.fillStyle = `rgba(254, 249, 195, ${fa * 0.88})`;
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      // 後半：蒼い母星のカーブ地平線＆黄金の夜明け
      const p = (t - 3.0) / Math.max(0.1, dur - 3.0);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#020617');
      sky.addColorStop(0.52, '#0c4a6e');
      sky.addColorStop(0.75, '#0284c7');
      sky.addColorStop(1, '#0369a1');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      this._drawStars(ctx, w, h, t, 0.9, 52);

      // 昇る黄金の朝日コロナ
      const sunY = h * (0.72 - p * 0.14);
      const sun = ctx.createRadialGradient(w * 0.5, sunY, 8, w * 0.5, sunY, w * 0.75);
      sun.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
      sun.addColorStop(0.18, 'rgba(253, 224, 71, 0.78)');
      sun.addColorStop(0.45, 'rgba(56, 189, 248, 0.28)');
      sun.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);

      // 母星の巨大な地平線カーブ
      ctx.save();
      ctx.fillStyle = '#07223d';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 1.44, h * 0.80, Math.PI * 1.15, Math.PI * 1.85);
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // 滑空するワープ艇＋寄り添う希望の光点（救出人数分）
      const sx = w * (0.28 + p * 0.42);
      const sy = h * (0.43 - p * 0.04);
      this._drawShipSilhouette(ctx, sx, sy, 1.05, 'warp', '#fef08a', -0.05);
      const lights = Math.min(8, Math.max(1, this.rescued));
      for (let i = 0; i < lights; i++) {
        const lx = sx - 28 - i * 11 + Math.sin(t * 3 + i) * 3;
        const ly = sy + Math.sin(t * 2.6 + i * 1.3) * 14;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.beginPath();
        ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // 突入直後の名残フラッシュ
      if (p < 0.25) {
        ctx.fillStyle = `rgba(254, 249, 195, ${(1 - p / 0.25) * 0.72})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }

  _sceneWarpSacrifice(ctx, w, h, t, dur) {
    const p = t / dur;
    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, w, h);
    this._drawWarpStreaks(ctx, w, h, t, 0.4 + p * 0.9, '125,211,252');
    // 遠方の母船爆発閃光
    if (p < 0.55) {
      const bp = p / 0.55;
      const g = ctx.createRadialGradient(w * 0.24, h * 0.36, 2, w * 0.24, h * 0.36, 40 + bp * 120);
      g.addColorStop(0, `rgba(255, 247, 237, ${(1 - bp) * 0.9})`);
      g.addColorStop(0.4, `rgba(251, 146, 60, ${(1 - bp) * 0.65})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    this._drawShipSilhouette(ctx, w * (0.42 + p * 0.28), h * 0.48, 1.15 - p * 0.25, 'warp', '#38bdf8', -0.06);
    // 途切れていく通信波形
    ctx.save();
    ctx.strokeStyle = `rgba(226, 232, 240, ${clamp(0.75 * (1 - p * 0.8), 0, 1)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = 28; x < w - 28; x += 6) {
      const fade = p > 0.55 && x > w * (1 - (p - 0.55) * 1.4) ? 0 : 1;
      const wy = h * 0.66 + Math.sin(x * 0.14 + t * 24) * 9 * fade * (Math.random() * 0.5 + 0.5);
      if (x === 28) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  _sceneWarpAlone(ctx, w, h, t, dur) {
    const p = t / dur;
    const neb = ctx.createRadialGradient(w * 0.62, h * 0.42, 10, w * 0.5, h * 0.5, h * 0.72);
    neb.addColorStop(0, 'rgba(51, 65, 85, 0.55)');
    neb.addColorStop(0.55, 'rgba(15, 23, 42, 0.85)');
    neb.addColorStop(1, '#020617');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.9);
    // 遠い赤い恒星
    const sun = ctx.createRadialGradient(w * 0.74, h * 0.36, 2, w * 0.74, h * 0.36, 48);
    sun.addColorStop(0, 'rgba(254, 202, 202, 0.9)');
    sun.addColorStop(0.35, 'rgba(220, 38, 38, 0.45)');
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    this._drawShipSilhouette(ctx, w * (0.24 + p * 0.42), h * (0.52 - p * 0.10), 1.0 - p * 0.5, 'warp', '#93c5fd', -0.14);
  }

  _sceneShuttleArk(ctx, w, h, t, dur) {
    const p = t / dur;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(0.65, '#0c4a6e');
    bg.addColorStop(1, '#0369a1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.95);
    // 青い惑星カーブ
    ctx.save();
    ctx.fillStyle = '#0b3556';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 1.38, h * 0.76, Math.PI * 1.15, Math.PI * 1.85);
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    // 格納庫ゲートシルエット（左端から後退）
    const open = easeOutCubic(Math.min(1, p * 1.8));
    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.fillRect(0, 0, w * 0.18 * (1 - open * 0.7), h);
    // 大型シャトル上昇
    this._drawShipSilhouette(ctx, w * (0.18 + easeOutCubic(p) * 0.58), h * (0.58 - p * 0.24), 1.25, 'shuttle', '#7dd3fc', -0.18);
  }

  _sceneShuttleSurvivors(ctx, w, h, t, dur) {
    const p = t / dur;
    ctx.fillStyle = '#040914';
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.88);
    const sx = w * (0.20 + p * 0.48);
    const sy = h * (0.52 - p * 0.12);
    // SOS 救助信号リング
    for (let k = 0; k < 3; k++) {
      const rp = ((t * 0.9 + k * 0.33) % 1);
      ctx.strokeStyle = `rgba(103, 232, 249, ${(1 - rp) * 0.55})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 18 + rp * 120, 0, Math.PI * 2);
      ctx.stroke();
    }
    this._drawShipSilhouette(ctx, sx, sy, 1.15, 'shuttle', '#fb923c', -0.08);
    // 尾を引く火花
    ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
    for (let i = 0; i < 6; i++) {
      const fx = sx - 28 - i * 14 - Math.sin(t * 20 + i) * 6;
      const fy = sy + 6 + Math.cos(t * 17 + i) * 9;
      ctx.fillRect(fx, fy, 3, 2);
    }
  }

  _sceneShuttleGhost(ctx, w, h, t, dur) {
    const p = t / dur;
    ctx.fillStyle = '#05060b';
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.72);
    const red = 0.25 + 0.45 * Math.abs(Math.sin(t * 4.2));
    this._drawMothership(ctx, w * 0.52, h * (0.44 + p * 0.08), 1.05, red, 0.16 + p * 0.08);
    // シャトル観測窓の暗いフレーム越しの構図
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.95)';
    ctx.lineWidth = 42;
    ctx.strokeRect(0, 0, w, h);
    ctx.fillStyle = `rgba(185, 28, 28, ${red * 0.16})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  _scenePodHero(ctx, w, h, t, dur) {
    const p = t / dur;
    ctx.fillStyle = '#040a16';
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.92);
    // デブリ
    ctx.fillStyle = '#475569';
    for (const d of this.debris) {
      const dx = ((d.x - p * 0.28 + 1) % 1) * w;
      const dy = d.y * h;
      ctx.fillRect(dx, dy, d.s, d.s * 0.7);
    }
    // 遠方の青い星
    const pl = ctx.createRadialGradient(w * 0.80, h * 0.34, 4, w * 0.80, h * 0.34, 58);
    pl.addColorStop(0, 'rgba(186, 230, 253, 0.88)');
    pl.addColorStop(0.55, 'rgba(14, 116, 144, 0.55)');
    pl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pl;
    ctx.fillRect(0, 0, w, h);
    this._drawShipSilhouette(ctx, w * (0.18 + easeOutCubic(p) * 0.52), h * (0.56 - p * 0.16), 1.35, 'pod', '#fbbf24', -0.14);
  }

  _scenePodDrift(ctx, w, h, t, dur) {
    const p = t / dur;
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, h * 0.72);
    bg.addColorStop(0, '#0c1830');
    bg.addColorStop(1, '#02040a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.85);
    const px = w * (0.44 + p * 0.08);
    const py = h * 0.46 + Math.sin(t * 1.4) * 8;
    // 規則的な青い救命ビーコン波紋
    const bp = (t * 0.75) % 1;
    ctx.strokeStyle = `rgba(125, 211, 252, ${(1 - bp) * 0.65})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 16 + bp * 110, 0, Math.PI * 2);
    ctx.stroke();
    this._drawShipSilhouette(ctx, px, py, 1.25, 'pod', '#7dd3fc', t * 0.28);
  }

  _sceneLoneWolf(ctx, w, h, t, dur) {
    const p = t / dur;
    ctx.fillStyle = '#010205';
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.45, 30);
    // 背後の母船：途中で赤く瞬いて完全消灯
    const lamp = p < 0.42 ? 0.85 : p < 0.54 ? 0.85 * Math.sin(t * 36) : 0;
    this._drawMothership(ctx, w * 0.50, h * 0.36, 0.9 - p * 0.28, Math.max(0, lamp), 0.04);
    this._drawShipSilhouette(ctx, w * 0.50, h * (0.58 + p * 0.14), 0.95 - p * 0.38, 'pod', '#64748b', 0.05);
  }

  _sceneLabTruth(ctx, w, h, t, dur) {
    const p = t / dur;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#021216');
    bg.addColorStop(0.5, '#04232a');
    bg.addColorStop(1, '#02090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    this._drawStars(ctx, w, h, t, 0.55, 36);

    // シアン走査グリッド
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 24; x < w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    const scanY = h * (0.28 + ((t * 0.55) % 0.42));
    ctx.fillStyle = 'rgba(45, 212, 191, 0.35)';
    ctx.fillRect(w * 0.26, scanY, w * 0.48, 2);

    // 脈打つガラス検体カプセル
    const cx = w * 0.5;
    const cy = h * 0.47;
    const pulse = 0.72 + 0.28 * Math.sin(t * 5.2);
    const cg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 110);
    cg.addColorStop(0, `rgba(45, 212, 191, ${0.55 * pulse})`);
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = 'rgba(13, 148, 136, 0.22)';
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(cx - 42, cy - 82, 84, 164, 38);
    ctx.fill();
    ctx.stroke();

    // 内部で蠢く異星体の影
    ctx.fillStyle = 'rgba(2, 18, 22, 0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 12 + Math.sin(t * 3.1) * 6, 18, 30, Math.sin(t * 2.2) * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.6)';
    ctx.lineWidth = 2;
    for (const tx of [-12, 0, 12]) {
      ctx.beginPath();
      ctx.moveTo(cx + tx, cy + 16);
      ctx.quadraticCurveTo(cx + tx + Math.sin(t * 5 + tx) * 14, cy + 40, cx + tx * 0.5, cy + 62);
      ctx.stroke();
    }
    ctx.restore();
    // 遠方の窓外を通過するシャトル（タイトル文字と重ならない下層軌道）
    if (p > 0.1) {
      this._drawShipSilhouette(ctx, w * (0.08 + p * 0.84), h * 0.72, 0.56, 'shuttle', '#5eead4', -0.05);
    }
  }

  _sceneBuildingClear(ctx, w, h, t, dur) {
    const p = t / dur;
    // 朝の光背景
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#fff7ed');
    sky.addColorStop(0.55, '#fde68a');
    sky.addColorStop(1, '#78350f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 差し込む光の筋
    const rays = ctx.createRadialGradient(w * 0.5, h * 0.38, 12, w * 0.5, h * 0.5, h * 0.72);
    rays.addColorStop(0, `rgba(255, 255, 240, ${0.85 * p})`);
    rays.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = rays;
    ctx.fillRect(0, 0, w, h);

    // 救助人数分の人影シルエット（最大6体・肩と脚のある自然なシルエット）
    const count = Math.min(6, this.rescued);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.76)';
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) * 0.5) * 34;
      const sx = w * 0.5 + off;
      const walk = Math.sin(t * 4.5 + i * 1.1);
      const sy = h * 0.64 + Math.abs(walk) * 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy - 54, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx - 11, sy - 42);
      ctx.quadraticCurveTo(sx, sy - 46, sx + 11, sy - 42);
      ctx.lineTo(sx + 9, sy - 14);
      ctx.lineTo(sx + 5 + walk * 2.5, sy + 16);
      ctx.lineTo(sx + 1 + walk * 2.5, sy + 16);
      ctx.lineTo(sx, sy - 8);
      ctx.lineTo(sx - 1 - walk * 2.5, sy + 16);
      ctx.lineTo(sx - 5 - walk * 2.5, sy + 16);
      ctx.lineTo(sx - 9, sy - 14);
      ctx.closePath();
      ctx.fill();
    }

    // 舞う光の塵
    for (let i = 0; i < 20; i++) {
      const dx = ((this.stars[i].x + Math.sin(t * 0.8 + i) * 0.04) * w);
      const dy = ((this.stars[i].y - t * 0.05 + 1) % 1) * h;
      ctx.fillStyle = 'rgba(255, 251, 235, 0.55)';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // ゆっくり開く1Fの重い鉄扉
    const open = easeInOutQuad(Math.min(1, p * 1.35));
    const half = w * 0.5;
    const panelW = half * (1 - open * 0.94);
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, panelW, h);
    ctx.fillRect(w - panelW, 0, panelW, h);
  }

  _drawSubtitle(ctx, w, h, barH, text, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const fontSize = clamp(Math.round(w * 0.036), 12, 14);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    const y = h - barH - 28;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    const tw = Math.min(w - 36, ctx.measureText(text).width + 24);
    ctx.beginPath();
    ctx.roundRect((w - tw) * 0.5, y - 16, tw, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.5, y + 0.5, w - 48);
    ctx.restore();
  }

  _drawTitleCard(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const cy = h * 0.25;
    const isLightBg = this.script.scene === 'building_clear';
    ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isLightBg ? '#78350f' : (this.script.accent || '#7dd3fc');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.script.badge, w * 0.5, cy - 18);

    const titleSize = clamp(Math.round(w * 0.056), 18, 24);
    ctx.font = `900 ${titleSize}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
    ctx.shadowColor = isLightBg ? 'rgba(255, 251, 235, 0.9)' : (this.script.accent || '#38bdf8');
    ctx.shadowBlur = isLightBg ? 12 : 18;
    ctx.fillStyle = isLightBg ? '#292524' : '#ffffff';
    ctx.fillText(this.script.title, w * 0.5, cy + 12, w - 32);
    ctx.restore();
  }
}
