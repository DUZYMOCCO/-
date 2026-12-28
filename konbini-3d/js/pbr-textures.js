/**
 * 僕、アルバイトォォ！3D — PBRテクスチャ（Poly Haven CC0 + MatSynth 事前ベイク）＆日本コンビニ看板・商品アトラス
 * 外部WebPマップを非同期で読み込み、全テクスチャを参照リストに保持して dispose() で確実に解放する。
 */

function loadTex(THREE, loader, url, colorSpace, repeatX = 1, repeatY = 1, registry) {
  const tex = loader.load(url);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  registry.push(tex);
  return tex;
}

function makeCanvasTex(THREE, w, h, drawFn, registry, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  registry.push(tex);
  return tex;
}

/**
 * Poly Haven（CC0）＆ MatSynth（事前ベイク WebP）PBRテクスチャセットを一括構築
 */
export function loadPBRSuite(THREE) {
  const loader = new THREE.TextureLoader();
  const textures = [];
  const phUrl = (name) => new URL(`../assets/textures/polyhaven/${name}`, import.meta.url).href;
  const msUrl = (name) => new URL(`../assets/textures/matsynth/${name}`, import.meta.url).href;

  const makePH = (prefix, rx = 1, ry = 1) => ({
    map: loadTex(THREE, loader, phUrl(`${prefix}_diff.webp`), THREE.SRGBColorSpace, rx, ry, textures),
    normalMap: loadTex(THREE, loader, phUrl(`${prefix}_nor.webp`), THREE.NoColorSpace, rx, ry, textures),
    roughnessMap: loadTex(THREE, loader, phUrl(`${prefix}_arm.webp`), THREE.NoColorSpace, rx, ry, textures),
    isPH: true,
  });

  const makeMS = (prefix, rx = 1, ry = 1) => ({
    map: loadTex(THREE, loader, msUrl(`${prefix}_albedo.webp`), THREE.SRGBColorSpace, rx, ry, textures),
    normalMap: loadTex(THREE, loader, msUrl(`${prefix}_normal.webp`), THREE.NoColorSpace, rx, ry, textures),
    roughnessMap: loadTex(THREE, loader, msUrl(`${prefix}_rough.webp`), THREE.NoColorSpace, rx, ry, textures),
    isMS: true,
  });

  const sets = {
    // Poly Haven CC0
    asphalt: makePH('asphalt', 16, 12),
    concrete: makePH('concrete', 4, 2),
    terrazzo: makePH('terrazzo', 8, 6.5),
    facade_tiles: makePH('facade_tiles', 4, 1.8),
    // MatSynth 事前ベイク（NVIDIA WebGPU WGSL → 512px WebP）
    ms_drywall: makeMS('ms_drywall', 3, 2),
    ms_oak: makeMS('ms_oak', 2, 1),
    ms_quartz: makeMS('ms_quartz', 3, 1),
    ms_brushed_steel: makeMS('ms_brushed_steel', 2, 2),
    ms_aluminium: makeMS('ms_aluminium', 2, 2),
    ms_mill_steel: makeMS('ms_mill_steel', 2, 2),
    ms_concrete: makeMS('ms_concrete', 3, 3),
  };

  function makeMat(key, opts = {}) {
    const s = sets[key];
    return new THREE.MeshStandardMaterial({
      color: opts.color ?? '#ffffff',
      map: s.map,
      normalMap: s.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.65, opts.normalScale ?? 0.65),
      roughnessMap: s.roughnessMap,
      roughness: opts.roughness ?? 1.0,
      metalness: opts.metalness ?? 0.0,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 0.0,
      side: opts.side ?? THREE.FrontSide,
    });
  }


  return { sets, textures, makeMat };
}

/**
 * 日本のコンビニ固有の看板・商品パッケージ・食品トレイ・ポスター・UI画面アトラス
 */
export function buildJapaneseAtlases(THREE, registry = []) {
  const mk = (w, h, fn, rx = 1, ry = 1) => makeCanvasTex(THREE, w, h, fn, registry, rx, ry);

  // 看板ファサード（1536x128 = 12:1 比率で実寸 12.35x1.00m と完全一致・ミニストップ所沢美原町店モデル）
  const fasciaSignTex = mk(1536, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    // ミニストップ風 3色ストライプ（ロイヤルブルー＋ウォームイエロー＋ブライトオレンジ）
    ctx.fillStyle = '#005bac';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 24, w, 12);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, h - 18, w, 18);
    // パネル継ぎ目
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    for (let x = 256; x < w; x += 256) ctx.fillRect(x - 1, 0, 2, h);
    // ハウス型エンブレム（ロイヤルブルー＆イエロー）
    ctx.fillStyle = '#005bac';
    ctx.beginPath();
    ctx.roundRect(290, 42, 92, 58, 12);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ミニ撃', 336, 72);
    // メイン店名
    ctx.fillStyle = '#005bac';
    ctx.font = '900 58px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ミニ撃ストップ', 398, 73);
    // 24H バッジ
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.roundRect(872, 43, 212, 56, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('24H OPEN', 978, 72);
    // 所沢美原町店 サブバッジ
    ctx.fillStyle = '#005bac';
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('美原小学校前', 1106, 73);
  });

  // ロードサイド大型ポール看板（ミニストップ風ブルー＆イエロー＆オレンジ）
  const pylonSignTex = mk(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#005bac';
    ctx.fillRect(0, 0, w, 130);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 130, w, 46);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, 176, w, 22);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('ミニ撃', w * 0.5, 48);
    ctx.fillText('ストップ', w * 0.5, 96);
    ctx.fillStyle = '#005bac';
    ctx.font = '900 28px ui-monospace, sans-serif';
    ctx.fillText('24時間', w * 0.5, 154);
    const rows = [
      { bg: '#fef9c3', fg: '#005bac', t: 'ソフトクリーム' },
      { bg: '#ffedd5', fg: '#c2410c', t: '店内イートイン' },
      { bg: '#e0f2fe', fg: '#0369a1', t: 'ATM・銀行' },
      { bg: '#f1f5f9', fg: '#0f172a', t: '駐車場 P' },
    ];
    rows.forEach((r, i) => {
      const y = 216 + i * 70;
      ctx.fillStyle = r.bg;
      ctx.fillRect(14, y, w - 28, 58);
      ctx.strokeStyle = 'rgba(0,91,172,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, y, w - 28, 58);
      ctx.fillStyle = r.fg;
      ctx.font = '900 26px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(r.t, w * 0.5, y + 30);
    });
  });

  // 窓用プロモーションポスター（4種：ミニストップ看板商品！）
  const posterTex = mk(512, 256, (ctx, w, h) => {
    const cards = [
      { bg: '#005bac', band: '#facc15', top: '名物', mid: 'ソフト', price: '¥270' },
      { bg: '#ea580c', band: '#fef08a', top: '大人気', mid: 'ハロハロ', price: '¥410' },
      { bg: '#b45309', band: '#fde047', top: 'サクサク', mid: 'Xポテト', price: '¥240' },
      { bg: '#1e3a8a', band: '#38bdf8', top: '挽きたて', mid: '珈琲', price: '¥120' },
    ];
    cards.forEach((c, i) => {
      const x = i * 128;
      ctx.fillStyle = c.bg;
      ctx.fillRect(x, 0, 128, h);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 4, 4, 120, h - 8);
      ctx.fillStyle = c.band;
      ctx.fillRect(x + 8, 16, 112, 44);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(c.top, x + 64, 45);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(c.mid, x + 64, 134);
      ctx.fillStyle = '#fde047';
      ctx.font = '900 30px ui-monospace, sans-serif';
      ctx.fillText(c.price, x + 64, 210);
    });
  });

  // のぼり旗（ソフトクリーム ¥270）
  const noboriTex = mk(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#005bac';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#005bac';
    ctx.fillRect(28, 28, w - 56, h - 56);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = ['ソ', 'フ', 'ト', 'ク', 'リ', '｜', 'ム'];
    ctx.font = '900 48px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    chars.forEach((ch, i) => ctx.fillText(ch, w * 0.5, 72 + i * 52));
    ctx.fillStyle = '#fde047';
    ctx.font = '900 44px ui-monospace, sans-serif';
    ctx.fillText('¥270', w * 0.5, 444);
  });

  // スナック・カップ麺パッケージ（単色キューブを撲滅）
  const snackPackTex = mk(512, 512, (ctx, w, h) => {
    const designs = [
      { bg: '#c81e1e', stripe: '#fde047', text: 'しょうゆ', sub: 'NOODLE' },
      { bg: '#15803d', stripe: '#fef9c3', text: 'うすしお', sub: 'CHIPS' },
      { bg: '#1d4ed8', stripe: '#93c5fd', text: 'シーフード', sub: 'CUP' },
      { bg: '#b45309', stripe: '#fde68a', text: 'カレー', sub: 'SNACK' },
    ];
    designs.forEach((d, idx) => {
      const gx = (idx % 2) * 256;
      const gy = Math.floor(idx / 2) * 256;
      ctx.fillStyle = d.bg;
      ctx.fillRect(gx, gy, 256, 256);
      ctx.fillStyle = d.stripe;
      ctx.fillRect(gx, gy + 18, 256, 36);
      ctx.fillRect(gx, gy + 188, 256, 22);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.roundRect(gx + 24, gy + 74, 208, 92, 16);
      ctx.fill();
      ctx.fillStyle = d.bg;
      ctx.textAlign = 'center';
      ctx.font = '900 34px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(d.text, gx + 128, gy + 124);
      ctx.fillStyle = '#334155';
      ctx.font = '800 18px ui-monospace, sans-serif';
      ctx.fillText(d.sub, gx + 128, gy + 154);
      // バーコード風飾り
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(gx + 178, gy + 218, 56, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px ui-monospace, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('¥198', gx + 20, gy + 238);
    });
  });

  // ペットボトル・缶の横巻きラベル
  const bottleLabelTex = mk(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(0, 48, w, 152);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, 42, w, 12);
    ctx.fillRect(0, 196, w, 10);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 58px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('お茶', 128, 146);
    ctx.fillText('TEA', 384, 146);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(24, 68, 464, 10);
  });

  // お弁当・おにぎり・サンドイッチトレイ
  const bentoTrayTex = mk(512, 512, (ctx, w, h) => {
    // 幕の内弁当トレイ
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, w, h);
    // 左上: ごはん＋梅干し
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(24, 24, 224, 220, 18);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(136, 134, 26, 0, Math.PI * 2);
    ctx.fill();
    // 右上: 焼き鮭
    ctx.fillStyle = '#3f3f46';
    ctx.beginPath();
    ctx.roundRect(268, 24, 220, 140, 14);
    ctx.fill();
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.roundRect(292, 48, 172, 92, 16);
    ctx.fill();
    ctx.strokeStyle = '#fed7aa';
    ctx.lineWidth = 5;
    for (let x = 318; x < 448; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 54); ctx.lineTo(x + 12, 132); ctx.stroke();
    }
    // 右下: 卵焼き＋唐揚げ
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(268, 186, 108, 118, 14);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(432, 244, 46, 0, Math.PI * 2);
    ctx.fill();
    // 左下: ブロッコリー＋副菜
    ctx.fillStyle = '#15803d';
    ctx.beginPath(); ctx.arc(88, 344, 52, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(166, 368, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath(); ctx.roundRect(24, 412, 224, 72, 12); ctx.fill();
    // 右最下: シールラベル
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(284, 344, 196, 122);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(284, 344, 196, 34);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('特製幕の内', 382, 368);
    ctx.fillStyle = '#111827';
    ctx.font = '900 38px ui-monospace, sans-serif';
    ctx.fillText('¥540', 382, 434);
  });

  // 雑誌表紙（正面傾斜ボードのみ）
  const magazineCoverTex = mk(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
    const mags = [
      { bg: '#f8fafc', head: '#dc2626', t: '週刊コミック', accent: '#f59e0b' },
      { bg: '#1e293b', head: '#38bdf8', t: 'MONSTER', accent: '#f43f5e' },
      { bg: '#fef3c7', head: '#ea580c', t: 'グルメWALK', accent: '#16a34a' },
      { bg: '#f3e8ff', head: '#7c3aed', t: 'STYLE JP', accent: '#ec4899' },
      { bg: '#ecfdf5', head: '#059669', t: 'アウトドア', accent: '#0284c7' },
      { bg: '#fef2f2', head: '#b91c1c', t: 'クルマ情報', accent: '#eab308' },
    ];
    const cw = Math.floor(w / 6);
    mags.forEach((m, i) => {
      const x = i * cw + 3;
      ctx.fillStyle = m.bg;
      ctx.fillRect(x, 6, cw - 6, h - 12);
      ctx.fillStyle = m.head;
      ctx.fillRect(x, 6, cw - 6, 46);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '900 13px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(m.t, x + (cw - 6) * 0.5, 34);
      // グラビア・イラスト風ブロッキング
      ctx.fillStyle = m.accent;
      ctx.beginPath();
      ctx.arc(x + (cw - 6) * 0.5, 134, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,0.75)';
      ctx.fillRect(x + 8, 174, cw - 22, 12);
      ctx.fillRect(x + 8, 194, cw - 30, 8);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + 8, 214, 34, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px ui-monospace, sans-serif';
      ctx.fillText('¥490', x + 25, 228);
    });
  });

  // 屋外自販機フロント
  const vendingTex = mk(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 0, w, 56);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('DRINK 24H', w * 0.5, 38);
    // 展示窓（暗い奥に明るい缶・ペットボトル）
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 68, w - 28, 216);
    const cols = ['#22c55e', '#38bdf8', '#f8fafc', '#f97316', '#ef4444', '#facc15', '#92400e'];
    for (let r = 0; r < 3; r++) {
      const y = 80 + r * 68;
      ctx.fillStyle = r === 2 ? '#dc2626' : '#0284c7';
      ctx.fillRect(18, y + 48, w - 36, 12);
      for (let c = 0; c < 6; c++) {
        const x = 22 + c * 36;
        ctx.fillStyle = cols[(r * 4 + c) % cols.length];
        ctx.fillRect(x, y + 6, 22, 38);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(x + 2, y + 12, 18, 8);
      }
    }
    // 投入口・デジタル表示
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(164, 304, 70, 44);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 20px ui-monospace, sans-serif';
    ctx.fillText('130', 199, 333);
    // 取り出し口
    ctx.fillStyle = '#334155';
    ctx.fillRect(24, 386, w - 48, 88);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(36, 400, w - 72, 60);
  });

  // 屋外3分別ゴミ箱フロント
  const trashBinTex = mk(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, w, h);
    const bins = [
      { label: '燃えるゴミ', col: '#dc2626' },
      { label: 'ペットボトル', col: '#0284c7' },
      { label: '缶・びん', col: '#16a34a' },
    ];
    bins.forEach((b, i) => {
      const x = i * 170 + 8;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, 12, 156, h - 24);
      ctx.fillStyle = b.col;
      ctx.fillRect(x, 12, 156, 42);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '900 20px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(b.label, x + 78, 40);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      if (i === 0) ctx.roundRect(x + 28, 76, 100, 56, 10);
      else ctx.arc(x + 78, 104, 30, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  // たばこ棚（番号付き5段×12列）
  const cigaretteTex = mk(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#181e26';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, w, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('たばこ / TOBACCO（年齢確認にご協力ください）', w * 0.5, 20);
    const cols = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#e2e8f0', '#7c3aed', '#0891b2', '#64748b'];
    for (let r = 0; r < 5; r++) {
      const y = 38 + r * 43;
      ctx.fillStyle = '#475569';
      ctx.fillRect(4, y + 32, w - 8, 5);
      for (let c = 0; c < 12; c++) {
        const x = 10 + c * 41;
        ctx.fillStyle = cols[(r * 5 + c) % cols.length];
        ctx.fillRect(x, y, 32, 30);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(x + 3, y + 4, 26, 7);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px ui-monospace, sans-serif';
        ctx.fillText(String(r * 12 + c + 1), x + 16, y + 25);
      }
    }
  });

  // POSレジ画面
  const posScreenTex = mk(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(8, 8, w - 16, 26);
    ctx.fillStyle = '#f0f9ff';
    ctx.font = 'bold 15px ui-monospace, sans-serif';
    ctx.fillText('POS REG-01   一撃マート', 16, 26);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, 42, 148, 96);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '13px sans-serif';
    ctx.fillText('おにぎり 鮭      ¥160', 16, 66);
    ctx.fillText('緑茶 500ml      ¥130', 16, 90);
    ctx.fillText('からあげ棒       ¥180', 16, 114);
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(164, 42, 84, 44);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(164, 94, 84, 44);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('お会計', 206, 70);
    ctx.fillText('取消', 206, 122);
    ctx.fillStyle = '#090e16';
    ctx.fillRect(8, 146, w - 16, 38);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'right';
    ctx.font = 'bold 24px ui-monospace, sans-serif';
    ctx.fillText('合計 ¥470', w - 18, 173);
  });

  // ATM画面
  const atmScreenTex = mk(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0f8a4c';
    ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 18px sans-serif';
    ctx.fillText('いちげき銀行 ATM 24H', w * 0.5, 24);
    const btns = [
      { x: 16, y: 50, t: 'お引き出し', c: '#0284c7' },
      { x: 136, y: 50, t: 'お預入れ', c: '#16a34a' },
      { x: 16, y: 112, t: '残高照会', c: '#6366f1' },
      { x: 136, y: 112, t: 'お振込み', c: '#ea580c' },
    ];
    btns.forEach((b) => {
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, 104, 48, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 17px sans-serif';
      ctx.fillText(b.t, b.x + 52, b.y + 31);
    });
  });

  // 周囲の住宅・雑居ビル窓（夕方〜夜に暖色/寒色ランダム点灯・基礎帯付き）
  const buildingWindowsTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#333b4a';
    ctx.fillRect(0, 0, w, h);
    // 水平スラブ・バルコニー手すり
    for (let r = 0; r < 6; r++) {
      const y = r * 84;
      ctx.fillStyle = '#444e61';
      ctx.fillRect(0, y + 66, w, 18);
      ctx.fillStyle = 'rgba(15,23,42,0.42)';
      ctx.fillRect(0, y + 62, w, 5);
      for (let c = 0; c < 6; c++) {
        const x = 16 + c * 82;
        const hash = (r * 17 + c * 31) % 10;
        if (hash < 4) ctx.fillStyle = '#182030'; // 消灯
        else if (hash < 8) ctx.fillStyle = '#fbbf74'; // 暖色リビング灯
        else ctx.fillStyle = '#cde8ff'; // 蛍光灯
        ctx.fillRect(x, y + 14, 54, 46);
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y + 14, 54, 46);
        ctx.beginPath();
        ctx.moveTo(x + 27, y + 14);
        ctx.lineTo(x + 27, y + 60);
        ctx.stroke();
      }
    }
  });
  buildingWindowsTex.wrapS = THREE.RepeatWrapping;
  buildingWindowsTex.wrapT = THREE.RepeatWrapping;

  // 床・地面のソフト接地シャドウ（接地AOを少し引き締め）
  const contactShadowTex = mk(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.5);
    g.addColorStop(0.0, 'rgba(6, 8, 14, 0.66)');
    g.addColorStop(0.58, 'rgba(6, 8, 14, 0.28)');
    g.addColorStop(1.0, 'rgba(6, 8, 14, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 軽量な偽ボリューメトリック光柱テクスチャ（上端から下へ滑らかに減衰）
  const volumetricBeamTex = mk(128, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      // 上端付近でふわっと立ち上がり、下に向かって指数的に消える
      const vert = Math.pow(1.0 - v, 1.85) * Math.min(1.0, v * 12.0);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const horiz = Math.sin(u * Math.PI);
        const a = Math.max(0, Math.min(255, Math.round(vert * (0.45 + 0.55 * horiz) * 230)));
        const idx = (y * w + x) * 4;
        img.data[idx] = 255;
        img.data[idx + 1] = 255;
        img.data[idx + 2] = 255;
        img.data[idx + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  // 街灯・入口の路面光だまりテクスチャ
  const lightPoolTex = mk(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.5);
    g.addColorStop(0.0, 'rgba(255, 240, 200, 0.92)');
    g.addColorStop(0.45, 'rgba(255, 210, 140, 0.36)');
    g.addColorStop(1.0, 'rgba(255, 190, 100, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 壁落書きデカール
  const graffitiTex = mk(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.rotate(-0.08);
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#dc2626';
    ctx.strokeText('夜露死苦', 12, 68);
    ctx.fillStyle = '#facc15';
    ctx.fillText('夜露死苦', 12, 68);
    ctx.restore();
    ctx.fillStyle = '#dc2626';
    for (let i = 0; i < 6; i++) ctx.fillRect(34 + i * 32, 74, 4, 16 + (i % 3) * 14);
  });

  // 共通の売場ヘッダーサイン作成ヘルパー
  const makeHeaderTex = (label, bg = '#0f8a4c', fg = '#ffffff') =>
    mk(512, 80, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 34px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
      ctx.fillText(label, w * 0.5, h * 0.46);
    });

  // 都会の縦型・横型ネオン看板（向かい側＆側面の雑居ビル用）
  const makeVerticalSign = (chars, bg, fg, accent) =>
    mk(128, 384, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = (h - 48) / Math.max(1, chars.length);
      ctx.font = `900 ${Math.min(58, Math.floor(step * 0.85))}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif`;
      chars.forEach((ch, i) => ctx.fillText(ch, w * 0.5, 28 + step * (i + 0.5)));
    });

  const urbanSigns = [
    makeVerticalSign(['ラ', '｜', 'メ', 'ン'], '#b91c1c', '#fef08a', '#fde047'),
    makeVerticalSign(['カ', 'ラ', 'オ', 'ケ'], '#1d4ed8', '#ffffff', '#38bdf8'),
    makeVerticalSign(['薬', 'ド', 'ラ', 'ッ', 'グ'], '#047857', '#ecfdf5', '#6ee7b7'),
    makeVerticalSign(['C', 'A', 'F', 'E'], '#78350f', '#fef3c7', '#f59e0b'),
    makeVerticalSign(['居', '酒', '屋'], '#4c1d95', '#fde68a', '#f472b6'),
    makeVerticalSign(['P', '24', 'H'], '#0f172a', '#38bdf8', '#22d3ee'),
  ];

  // バス停時刻表パネル
  const busStopTex = mk(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(8, 8, w - 16, 76);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 32px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('バス停', w * 0.5, 34);
    ctx.font = '800 20px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('一撃町駅前', w * 0.5, 66);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(16, 100, w - 32, 260);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px ui-monospace, sans-serif';
    ctx.textAlign = 'left';
    ['18  05  25  45', '19  00  20  40', '20  10  30  50', '21  05  35', '22  15  45', '23  20'].forEach((row, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#e2e8f0' : '#f8fafc';
      ctx.fillRect(20, 110 + i * 38, w - 40, 32);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(row, 30, 132 + i * 38);
    });
  });

  // 向かい側1F店舗の暖かいショーウィンドウ
  const storefrontTex = mk(512, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#1f2937');
    g.addColorStop(0.28, '#451a03');
    g.addColorStop(1.0, '#78350f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 124;
      ctx.fillStyle = i === 2 ? '#1e3a5f' : '#fef3c7';
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, 24, 108, 146);
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = 'rgba(20, 16, 14, 0.55)';
      ctx.fillRect(x, 128, 108, 42);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(x + 14, 38, 80, 10);
      // シルエット家具・ライト
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(x + 16, 98, 22, 32);
      ctx.fillRect(x + 68, 92, 22, 38);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.strokeRect(x, 24, 108, 146);
    }
  });

  // ぶち抜き穴デカール（天井・壁のギザギザ黒穴＋石膏割れ・木枠・ひび割れ）
  const breachHoleTex = mk(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const pts = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n;
      const r = 74 + ((i * 37) % 34) - 10;
      pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
    }
    // 放射線状のひび割れ
    ctx.strokeStyle = 'rgba(20, 20, 24, 0.85)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8 + 0.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 70, cy + Math.sin(ang) * 70);
      ctx.lineTo(cx + Math.cos(ang + 0.08) * 102, cy + Math.sin(ang + 0.08) * 102);
      ctx.lineTo(cx + Math.cos(ang - 0.05) * 124, cy + Math.sin(ang - 0.05) * 124);
      ctx.stroke();
    }
    // 割れた石膏・白縁
    ctx.fillStyle = '#d6d3cb';
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fill();
    // 暗い破孔内部
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const ix = cx + (px - cx) * 0.82;
      const iy = cy + (py - cy) * 0.82;
      if (i === 0) ctx.moveTo(ix, iy);
      else ctx.lineTo(ix, iy);
    });
    ctx.closePath();
    ctx.fill();
    // 折れた木枠・鉄筋のディテール
    ctx.strokeStyle = '#6b4c32';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy - 28); ctx.lineTo(cx - 22, cy - 18);
    ctx.moveTo(cx + 68, cy + 20); ctx.lineTo(cx + 28, cy + 12);
    ctx.stroke();
    ctx.strokeStyle = '#52525b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 68); ctx.lineTo(cx - 10, cy + 32);
    ctx.moveTo(cx + 12, cy - 70); ctx.lineTo(cx + 8, cy - 36);
    ctx.stroke();
  });

  // 日本の小学校校舎用（横連窓＋コンクリート腰壁＋夕方の教室灯り＋基礎帯＆接地AO）
  const schoolWindowsTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dcd7cb';
    ctx.fillRect(0, 0, w, h);
    const usableH = h - 32;
    const floors = 3;
    const fh = usableH / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      // 庇・コンクリート梁の陰影
      ctx.fillStyle = '#bab3a3';
      ctx.fillRect(0, y0, w, 14);
      ctx.fillStyle = '#e7e2d7';
      ctx.fillRect(0, y0 + 14, w, 20);
      // 教室の横連窓（6スパン・白サッシ）
      for (let c = 0; c < 6; c++) {
        const wx = 12 + c * 83;
        const lit = ((f * 7 + c * 3) % 5 === 0) || (f === 0 && c < 3);
        ctx.fillStyle = lit ? '#ffedc2' : '#354558';
        ctx.fillRect(wx, y0 + 38, 70, fh - 84);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx, y0 + 38, 70, fh - 84);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx + 35, y0 + 38);
        ctx.lineTo(wx + 35, y0 + fh - 46);
        ctx.moveTo(wx, y0 + fh * 0.54);
        ctx.lineTo(wx + 70, y0 + fh * 0.54);
        ctx.stroke();
      }
      // 窓台ライン
      ctx.fillStyle = '#b4ada0';
      ctx.fillRect(0, y0 + fh - 44, w, 7);
    }
    // 基礎巾木＆ソフト接地AOシャドウ帯
    ctx.fillStyle = '#7e7970';
    ctx.fillRect(0, h - 32, w, 32);
    const aoG = ctx.createLinearGradient(0, h - 38, 0, h);
    aoG.addColorStop(0.0, 'rgba(12, 16, 24, 0.0)');
    aoG.addColorStop(1.0, 'rgba(12, 16, 24, 0.62)');
    ctx.fillStyle = aoG;
    ctx.fillRect(0, h - 38, w, 38);
  }, 1, 1);
  schoolWindowsTex.wrapS = THREE.RepeatWrapping;
  schoolWindowsTex.wrapT = THREE.RepeatWrapping;

  // 日本の2階建住宅外壁用（横サイディング＋引き違い小窓＋胴差＋コンクリート基礎＆接地AO）
  const residentialWindowsTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#9aa1ad';
    ctx.fillRect(0, 0, w, h);
    // 繊細なサイディング横目地
    for (let y = 0; y < h - 42; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(0, y, w, 2);
    }
    // 1F/2F 境界の胴差・水切りライン
    ctx.fillStyle = '#5c6472';
    ctx.fillRect(0, 238, w, 10);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, 248, w, 6);
    // 軒下シャドウ帯
    const topAo = ctx.createLinearGradient(0, 0, 0, 32);
    topAo.addColorStop(0.0, 'rgba(10, 14, 22, 0.42)');
    topAo.addColorStop(1.0, 'rgba(10, 14, 22, 0.0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(0, 0, w, 32);

    // リアルな比率の引き違い小窓（約35%がカーテン越しの暖色点灯）
    const winSpecs = [
      { x: 46,  y: 78,  w: 92, h: 72, lit: true },
      { x: 212, y: 84,  w: 74, h: 62, lit: false },
      { x: 374, y: 78,  w: 92, h: 72, lit: false },
      { x: 46,  y: 298, w: 96, h: 80, lit: false },
      { x: 210, y: 298, w: 94, h: 80, lit: true },
      { x: 374, y: 304, w: 72, h: 68, lit: false },
    ];
    for (const wn of winSpecs) {
      // 窓枠シャドウ
      ctx.fillStyle = 'rgba(10, 14, 22, 0.30)';
      ctx.fillRect(wn.x - 4, wn.y + 4, wn.w + 8, wn.h + 6);
      // ガラス面
      ctx.fillStyle = wn.lit ? '#ffdca8' : '#243040';
      ctx.fillRect(wn.x, wn.y, wn.w, wn.h);
      if (wn.lit) {
        ctx.fillStyle = 'rgba(255, 248, 230, 0.42)';
        ctx.fillRect(wn.x + 4, wn.y + 4, wn.w * 0.42, wn.h - 8);
      }
      // アルミサッシ枠＆中央桟
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.strokeRect(wn.x, wn.y, wn.w, wn.h);
      ctx.beginPath();
      ctx.moveTo(wn.x + wn.w * 0.5, wn.y);
      ctx.lineTo(wn.x + wn.w * 0.5, wn.y + wn.h);
      ctx.stroke();
      // 雨戸・水切り下端
      ctx.fillStyle = '#475569';
      ctx.fillRect(wn.x - 5, wn.y + wn.h, wn.w + 10, 6);
    }

    // 玄関ドア表現（1F右端の一部）
    ctx.fillStyle = '#47382e';
    ctx.fillRect(382, 418, 42, 52);
    // コンクリート基礎＋ソフト接地AOシャドウ帯
    ctx.fillStyle = '#5f656e';
    ctx.fillRect(0, h - 42, w, 42);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, h - 42, w, 3);
    const botAo = ctx.createLinearGradient(0, h - 48, 0, h);
    botAo.addColorStop(0.0, 'rgba(8, 12, 18, 0.0)');
    botAo.addColorStop(1.0, 'rgba(8, 12, 18, 0.68)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 48, w, 48);
  }, 1, 1);
  residentialWindowsTex.wrapS = THREE.RepeatWrapping;
  residentialWindowsTex.wrapT = THREE.RepeatWrapping;

  // 小学校 体育館用（縦リブコンクリート外壁＋上部高窓バンド＋基礎AO）
  const gymWindowsTex = mk(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d4d3cc';
    ctx.fillRect(0, 0, w, h);
    // 縦リブ陰影
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(x + 3, 0, 2, h);
    }
    // 上部高窓バンド（夜のバスケ・バレー照明）
    ctx.fillStyle = '#7b8494';
    ctx.fillRect(0, 34, w, 62);
    for (let x = 8; x < w; x += 62) {
      ctx.fillStyle = (x % 124 === 8) ? '#ffe8b5' : '#334155';
      ctx.fillRect(x, 40, 50, 48);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 40, 50, 48);
    }
    // 中間水平ライン
    ctx.fillStyle = '#9aa1ad';
    ctx.fillRect(0, 152, w, 8);
    // コンクリート基礎＋接地AO
    ctx.fillStyle = '#6c727d';
    ctx.fillRect(0, h - 28, w, 28);
    const botAo = ctx.createLinearGradient(0, h - 36, 0, h);
    botAo.addColorStop(0.0, 'rgba(8, 12, 18, 0.0)');
    botAo.addColorStop(1.0, 'rgba(8, 12, 18, 0.65)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 36, w, 36);
  }, 1, 1);
  gymWindowsTex.wrapS = THREE.RepeatWrapping;
  gymWindowsTex.wrapT = THREE.RepeatWrapping;

  // 美原小学校 校門プレート＆交差点標識
  const schoolSignTex = mk(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#1e293b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('所沢市立 美原小学校', w * 0.5, h * 0.52);
  });

  const intersectionSignTex = mk(512, 140, (ctx, w, h) => {
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 50px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('美原小学校前', w * 0.5, h * 0.52);
  });

  // 所沢美原総合病院（8階建・温かみのあるアイボリー＆セージPC板＋水平病棟窓）
  const hospitalFacadeTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e7e4dc';
    ctx.fillRect(0, 0, w, h);
    const floors = 8;
    const fh = (h - 26) / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      // 階間の淡いセージ・アイボリー水平バンド
      ctx.fillStyle = f % 2 === 0 ? '#dcdcd2' : '#cfd7d1';
      ctx.fillRect(0, y0, w, 12);
      ctx.fillStyle = '#f2efe7';
      ctx.fillRect(0, y0 + 12, w, 10);
      // 病棟の水平連続窓（8スパン）
      for (let c = 0; c < 8; c++) {
        const wx = 6 + c * 63;
        const lit = ((f * 5 + c * 7) % 3 !== 0) || f >= 6;
        ctx.fillStyle = lit ? (f >= 6 ? '#e2f1ff' : '#fff0cf') : '#384c60';
        ctx.fillRect(wx, y0 + 24, 54, fh - 30);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, y0 + 24, 54, fh - 30);
        ctx.beginPath();
        ctx.moveTo(wx + 27, y0 + 24);
        ctx.lineTo(wx + 27, y0 + fh - 6);
        ctx.stroke();
      }
      // 縦マリオンのアクセント
      ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
      for (let c = 0; c <= 8; c += 2) {
        ctx.fillRect(c * 63, y0, 4, fh);
      }
    }
    // 1F基壇＆ソフト接地AO
    ctx.fillStyle = '#6c747e';
    ctx.fillRect(0, h - 26, w, 26);
    const botAo = ctx.createLinearGradient(0, h - 34, 0, h);
    botAo.addColorStop(0.0, 'rgba(8, 12, 18, 0.0)');
    botAo.addColorStop(1.0, 'rgba(8, 12, 18, 0.62)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 34, w, 34);
  }, 1, 1);
  hospitalFacadeTex.wrapS = THREE.RepeatWrapping;
  hospitalFacadeTex.wrapT = THREE.RepeatWrapping;

  // 所沢美原総合病院 屋上＆入口看板（緑十字＋紺ティール文字）
  const hospitalSignTex = mk(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);
    // 緑十字マーク
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(38, 30, 20, 68);
    ctx.fillRect(14, 54, 68, 20);
    // 病院名
    ctx.fillStyle = '#0f3d4a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.fillText('所沢美原総合病院', 100, h * 0.52);
  });

  // 10階建アースカラー大規模マンション（オハナ新所沢モデル：タイル柱＋白水平スラブ＋ガラス手すり）
  const condoFacadeTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c5b8a7'; // アースカラーベージュタイル
    ctx.fillRect(0, 0, w, h);
    const floors = 10;
    const fh = (h - 24) / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      // 奥まった室内の掃き出し窓（約45%が暖かい夕方の団らん灯り！）
      for (let c = 0; c < 6; c++) {
        const wx = 10 + c * 83;
        const lit = ((f * 11 + c * 17) % 11) < 5;
        ctx.fillStyle = lit ? '#ffdca4' : '#2a3646';
        ctx.fillRect(wx + 2, y0 + 6, 70, fh - 22);
        if (lit) {
          ctx.fillStyle = 'rgba(255, 248, 232, 0.45)';
          ctx.fillRect(wx + 6, y0 + 8, 28, fh - 26);
        }
        // フロストガラスバルコニー手すり
        ctx.fillStyle = 'rgba(148, 168, 190, 0.58)';
        ctx.fillRect(wx - 4, y0 + fh * 0.50, 78, fh * 0.34);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx - 4, y0 + fh * 0.50, 78, fh * 0.34);
        // 戸境縦タイル柱
        ctx.fillStyle = '#b4a38f';
        ctx.fillRect(wx - 8, y0, 8, fh);
      }
      // 白い水平バルコニースラブ
      ctx.fillStyle = '#ebe6dc';
      ctx.fillRect(0, y0 + fh - 10, w, 10);
      ctx.fillStyle = 'rgba(20, 24, 30, 0.25)';
      ctx.fillRect(0, y0 + fh - 12, w, 2);
    }
    // 1F 石貼り基壇＆接地AO
    ctx.fillStyle = '#6c6258';
    ctx.fillRect(0, h - 24, w, 24);
    const botAo = ctx.createLinearGradient(0, h - 32, 0, h);
    botAo.addColorStop(0.0, 'rgba(8, 12, 18, 0.0)');
    botAo.addColorStop(1.0, 'rgba(8, 12, 18, 0.65)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 32, w, 32);
  }, 1, 1);
  condoFacadeTex.wrapS = THREE.RepeatWrapping;
  condoFacadeTex.wrapT = THREE.RepeatWrapping;

  // ---- 昼間専用外壁テクスチャ（消灯・空反射ガラス・明るい外壁・基礎接地AO帯） ----
  const buildingWindowsDayTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8cbd0';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) {
      const y = r * 84;
      ctx.fillStyle = '#dedcd5';
      ctx.fillRect(0, y + 66, w, 18);
      ctx.fillStyle = 'rgba(20, 28, 38, 0.16)';
      ctx.fillRect(0, y + 64, w, 3);
      for (let c = 0; c < 6; c++) {
        const x = 16 + c * 82;
        ctx.fillStyle = ((r + c) % 3 === 0) ? '#5a7896' : '#4a6680';
        ctx.fillRect(x, y + 14, 54, 46);
        ctx.fillStyle = 'rgba(215, 236, 255, 0.28)';
        ctx.fillRect(x + 3, y + 17, 18, 40);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y + 14, 54, 46);
        ctx.beginPath();
        ctx.moveTo(x + 27, y + 14);
        ctx.lineTo(x + 27, y + 60);
        ctx.stroke();
      }
    }
    const botAo = ctx.createLinearGradient(0, h - 42, 0, h);
    botAo.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    botAo.addColorStop(1.0, 'rgba(14, 18, 24, 0.56)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 42, w, 42);
  }, 1, 1);
  buildingWindowsDayTex.wrapS = THREE.RepeatWrapping;
  buildingWindowsDayTex.wrapT = THREE.RepeatWrapping;

  const residentialWindowsDayTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dad7cf';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h - 42; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? 'rgba(20, 26, 36, 0.08)' : 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(0, y, w, 2);
    }
    ctx.fillStyle = '#8b9098';
    ctx.fillRect(0, 238, w, 10);
    const topAo = ctx.createLinearGradient(0, 0, 0, 28);
    topAo.addColorStop(0.0, 'rgba(16, 20, 28, 0.30)');
    topAo.addColorStop(1.0, 'rgba(16, 20, 28, 0.0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(0, 0, w, 28);
    const winSpecs = [
      { x: 46, y: 78, w: 92, h: 72 }, { x: 212, y: 84, w: 74, h: 62 }, { x: 374, y: 78, w: 92, h: 72 },
      { x: 46, y: 298, w: 96, h: 80 }, { x: 210, y: 298, w: 94, h: 80 }, { x: 374, y: 304, w: 72, h: 68 },
    ];
    for (const wn of winSpecs) {
      ctx.fillStyle = 'rgba(15, 20, 28, 0.22)';
      ctx.fillRect(wn.x - 4, wn.y + 4, wn.w + 8, wn.h + 6);
      ctx.fillStyle = '#4e6a82';
      ctx.fillRect(wn.x, wn.y, wn.w, wn.h);
      ctx.fillStyle = 'rgba(220, 238, 255, 0.26)';
      ctx.fillRect(wn.x + 4, wn.y + 4, wn.w * 0.36, wn.h - 8);
      ctx.strokeStyle = '#d8dee6';
      ctx.lineWidth = 4;
      ctx.strokeRect(wn.x, wn.y, wn.w, wn.h);
      ctx.beginPath();
      ctx.moveTo(wn.x + wn.w * 0.5, wn.y);
      ctx.lineTo(wn.x + wn.w * 0.5, wn.y + wn.h);
      ctx.stroke();
      ctx.fillStyle = '#647080';
      ctx.fillRect(wn.x - 5, wn.y + wn.h, wn.w + 10, 6);
    }
    ctx.fillStyle = '#6c5a4c';
    ctx.fillRect(382, 418, 42, 52);
    ctx.fillStyle = '#8b8f94';
    ctx.fillRect(0, h - 42, w, 42);
    const botAo = ctx.createLinearGradient(0, h - 48, 0, h);
    botAo.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    botAo.addColorStop(1.0, 'rgba(14, 18, 24, 0.58)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 48, w, 48);
  }, 1, 1);
  residentialWindowsDayTex.wrapS = THREE.RepeatWrapping;
  residentialWindowsDayTex.wrapT = THREE.RepeatWrapping;

  const schoolWindowsDayTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8e3d6';
    ctx.fillRect(0, 0, w, h);
    const usableH = h - 32;
    const fh = usableH / 3;
    for (let f = 0; f < 3; f++) {
      const y0 = f * fh;
      ctx.fillStyle = '#c8c0b0';
      ctx.fillRect(0, y0, w, 14);
      ctx.fillStyle = '#f2eee4';
      ctx.fillRect(0, y0 + 14, w, 20);
      for (let c = 0; c < 6; c++) {
        const wx = 12 + c * 83;
        ctx.fillStyle = '#4d6d8a';
        ctx.fillRect(wx, y0 + 38, 70, fh - 84);
        ctx.fillStyle = 'rgba(220, 238, 255, 0.25)';
        ctx.fillRect(wx + 4, y0 + 42, 22, fh - 92);
        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx, y0 + 38, 70, fh - 84);
        ctx.beginPath();
        ctx.moveTo(wx + 35, y0 + 38);
        ctx.lineTo(wx + 35, y0 + fh - 46);
        ctx.moveTo(wx, y0 + fh * 0.54);
        ctx.lineTo(wx + 70, y0 + fh * 0.54);
        ctx.stroke();
      }
      ctx.fillStyle = '#c4bcb0';
      ctx.fillRect(0, y0 + fh - 44, w, 7);
    }
    ctx.fillStyle = '#928c82';
    ctx.fillRect(0, h - 32, w, 32);
    const aoG = ctx.createLinearGradient(0, h - 38, 0, h);
    aoG.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    aoG.addColorStop(1.0, 'rgba(14, 18, 24, 0.54)');
    ctx.fillStyle = aoG;
    ctx.fillRect(0, h - 38, w, 38);
  }, 1, 1);
  schoolWindowsDayTex.wrapS = THREE.RepeatWrapping;
  schoolWindowsDayTex.wrapT = THREE.RepeatWrapping;

  const gymWindowsDayTex = mk(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#dedcd4';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(20, 28, 38, 0.08)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x + 3, 0, 2, h);
    }
    ctx.fillStyle = '#a2aab4';
    ctx.fillRect(0, 34, w, 62);
    for (let x = 8; x < w; x += 62) {
      ctx.fillStyle = '#55718a';
      ctx.fillRect(x, 40, 50, 48);
      ctx.fillStyle = 'rgba(220, 238, 255, 0.28)';
      ctx.fillRect(x + 3, 43, 18, 42);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 40, 50, 48);
    }
    ctx.fillStyle = '#aeb5be';
    ctx.fillRect(0, 152, w, 8);
    ctx.fillStyle = '#8b9098';
    ctx.fillRect(0, h - 28, w, 28);
    const botAo = ctx.createLinearGradient(0, h - 36, 0, h);
    botAo.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    botAo.addColorStop(1.0, 'rgba(14, 18, 24, 0.56)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 36, w, 36);
  }, 1, 1);
  gymWindowsDayTex.wrapS = THREE.RepeatWrapping;
  gymWindowsDayTex.wrapT = THREE.RepeatWrapping;

  const hospitalFacadeDayTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f0ede6';
    ctx.fillRect(0, 0, w, h);
    const floors = 8;
    const fh = (h - 26) / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      ctx.fillStyle = f % 2 === 0 ? '#e3e2da' : '#d6e0d9';
      ctx.fillRect(0, y0, w, 12);
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, y0 + 12, w, 10);
      for (let c = 0; c < 8; c++) {
        const wx = 6 + c * 63;
        ctx.fillStyle = '#547796';
        ctx.fillRect(wx, y0 + 24, 54, fh - 30);
        ctx.fillStyle = 'rgba(225, 242, 255, 0.30)';
        ctx.fillRect(wx + 3, y0 + 26, 20, fh - 34);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, y0 + 24, 54, fh - 30);
        ctx.beginPath();
        ctx.moveTo(wx + 27, y0 + 24);
        ctx.lineTo(wx + 27, y0 + fh - 6);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
      for (let c = 0; c <= 8; c += 2) ctx.fillRect(c * 63, y0, 4, fh);
    }
    ctx.fillStyle = '#8b929a';
    ctx.fillRect(0, h - 26, w, 26);
    const botAo = ctx.createLinearGradient(0, h - 34, 0, h);
    botAo.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    botAo.addColorStop(1.0, 'rgba(14, 18, 24, 0.54)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 34, w, 34);
  }, 1, 1);
  hospitalFacadeDayTex.wrapS = THREE.RepeatWrapping;
  hospitalFacadeDayTex.wrapT = THREE.RepeatWrapping;

  const condoFacadeDayTex = mk(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d8ccbc';
    ctx.fillRect(0, 0, w, h);
    const floors = 10;
    const fh = (h - 24) / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      for (let c = 0; c < 6; c++) {
        const wx = 10 + c * 83;
        ctx.fillStyle = '#4a647c';
        ctx.fillRect(wx + 2, y0 + 6, 70, fh - 22);
        ctx.fillStyle = 'rgba(218, 236, 255, 0.25)';
        ctx.fillRect(wx + 6, y0 + 8, 22, fh - 26);
        ctx.fillStyle = 'rgba(166, 198, 222, 0.64)';
        ctx.fillRect(wx - 4, y0 + fh * 0.50, 78, fh * 0.34);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx - 4, y0 + fh * 0.50, 78, fh * 0.34);
        ctx.fillStyle = '#c6b6a2';
        ctx.fillRect(wx - 8, y0, 8, fh);
      }
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(0, y0 + fh - 10, w, 10);
      ctx.fillStyle = 'rgba(30, 34, 42, 0.16)';
      ctx.fillRect(0, y0 + fh - 12, w, 2);
    }
    ctx.fillStyle = '#8b8075';
    ctx.fillRect(0, h - 24, w, 24);
    const botAo = ctx.createLinearGradient(0, h - 32, 0, h);
    botAo.addColorStop(0.0, 'rgba(14, 18, 24, 0.0)');
    botAo.addColorStop(1.0, 'rgba(14, 18, 24, 0.56)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, h - 32, w, 32);
  }, 1, 1);
  condoFacadeDayTex.wrapS = THREE.RepeatWrapping;
  condoFacadeDayTex.wrapT = THREE.RepeatWrapping;

  return {
    fasciaSignTex,
    pylonSignTex,
    posterTex,
    noboriTex,
    snackPackTex,
    bottleLabelTex,
    bentoTrayTex,
    magazineCoverTex,
    vendingTex,
    trashBinTex,
    cigaretteTex,
    posScreenTex,
    atmScreenTex,
    buildingWindowsTex,
    buildingWindowsDayTex,
    schoolWindowsTex,
    schoolWindowsDayTex,
    residentialWindowsTex,
    residentialWindowsDayTex,
    gymWindowsTex,
    gymWindowsDayTex,
    hospitalFacadeTex,
    hospitalFacadeDayTex,
    hospitalSignTex,
    condoFacadeTex,
    condoFacadeDayTex,
    schoolSignTex,
    intersectionSignTex,
    contactShadowTex,
    volumetricBeamTex,
    lightPoolTex,
    graffitiTex,
    breachHoleTex,
    urbanSigns,
    busStopTex,
    storefrontTex,
    headerCup: makeHeaderTex('カップ麺・インスタント食品', '#f97316'),
    headerSnack: makeHeaderTex('スナック・お菓子・パン', '#eab308', '#0f172a'),
    headerBento: makeHeaderTex('お弁当・おにぎり・サンドイッチ', '#005bac'),
    headerHotSnack: makeHeaderTex('できたてホットスナック・ソフト', '#f97316'),
    headerStaffOnly: makeHeaderTex('関係者以外 立入禁止', '#7f1d1d'),
    headerAtm: makeHeaderTex('ATM 24H', '#005bac'),
    headerAisleL: makeHeaderTex('飲料・お弁当・冷凍', '#005bac'),
    headerAisleR: makeHeaderTex('菓子・カップ麺・日用品', '#f97316'),
  };
}
