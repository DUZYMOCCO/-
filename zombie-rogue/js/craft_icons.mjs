// マイクラ風ドット絵（8x8）インラインSVGアイコン集
// Three.js 非依存。

const PALETTE = Object.freeze({
  '.': null,
  w: '#8d623c', // 木
  W: '#5e3f24', // 濃木
  b: '#b88858', // 明木
  s: '#9aa7b0', // 鉄・銀
  S: '#55626c', // 濃鉄
  d: '#2c343a', // 暗鋼
  c: '#e2d6bc', // 布・砂
  C: '#b09d7a', // 濃布・土嚢
  r: '#d9483b', // 赤・炎
  o: '#f58b2b', // 橙
  y: '#f7d354', // 黄・金
  g: '#4da866', // 緑
  G: '#2d6e42', // 濃緑
  u: '#4ca3d9', // 水・青
  U: '#285e85', // 濃青
  p: '#a264d8', // 紫
  k: '#f2f5f7', // 白
  e: '#78e6ff', // 電撃シアン
  m: '#c8a66e', // 藁・麦
});

function buildSvg(rows, size = 32) {
  let rects = '';
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const col = PALETTE[row[x]];
      if (col) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${col}"/>`;
    }
  }
  return `<svg class="zr-px" width="${size}" height="${size}" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

export const ICON_PATTERNS = Object.freeze({
  // ── 資源（一目で識別できるシルエット） ──
  scrap: ['..ssss..', '.sSSSSs.', 'sSS..SSs', 'sS.kk.Ss', 'sS.kk.Ss', 'sSS..SSs', '.sSSSSs.', '..ssss..'],
  cloth: ['..kkkk..', '.kcccck.', 'kccCCcck', 'kcCCCCck', 'kccCCcck', 'kcccccck', '.kcccck.', '..kkkk..'],
  meds: ['.kkkkkk.', 'kkkrrkkk', 'kkkrrkkk', 'krrrrrrk', 'krrrrrrk', 'kkkrrkkk', 'kkkrrkkk', '.kkkkkk.'],
  parts: ['..s..s..', '.ssssss.', 'sSSkkSSs', '.sSkkSs.', 'sSSkkSSs', '.ssssss.', '..s..s..', '........'],
  fuel: ['..rrrr..', '.r.rr.rr', '.rrrrrrr', '.rryyrr.', '.rryyrr.', '.rrrrrr.', '.rddddr.', '........'],
  gunpowder: ['....yo..', '...dd...', '..dSSd..', '.dSdSdd.', 'ddSSdddd', 'dddddddd', '........', '........'],
  steel: ['........', '...kkkk.', '..kssssk', '.ksSSSSk', 'ksSSSSs.', '.sSSSS..', '..SSSS..', '........'],
  spring: ['..ssss..', '....ss..', '..ssss..', '..ss....', '..ssss..', '....ss..', '..ssss..', '........'],
  explosive: ['...yo...', '..rrrr..', '.rryyrr.', '.rrrrrr.', '.rddddr.', '.rrrrrr.', '..rrrr..', '........'],
  infection: ['..pppp..', '.pggggp.', 'pgdggdgp', 'pggggggp', '.pgddgp.', '..pggp..', '.p.pp.p.', '........'],
  // 食料（缶詰）：金属の胴に赤いラベルとプルタブ
  food: ['..ssss..', '.sSSSSs.', 'ssssssss', 'skkyykss', 'skkyykss', 'skyyyyss', '.sSSSSs.', '..ssss..'],
  // バッグ（リュック）：肩ベルト＋胴＋フラップ＋留め具
  bag: ['..dddd..', '.d.cc.d.', 'd.cccc.d', 'dccccccd', 'dccyyccd', 'dccccccd', '.dccccd.', '..dddd..'],

  // ── 技術 ──
  tech: ['..yyyy..', '.yYYYYy.'.replace(/Y/g, 'o'), '.yokoyy.', '..yyyy..', '..ssss..', '...SS...', '..ssss..', '........'],

  // ── 近接武器 ──
  stick: ['......w.', '.....wW.', '....wW..', '...wW...', '..wW....', '.wW.....', 'wW......', '........'],
  bat: ['.....ss.', '....wsb.', '...wwW..', '..wwW...', '.wW.....', 'wW......', '........', '........'],
  hammer: ['..SSSS..', '.sSSSSs.', '..SWWS..', '...wW...', '...wW...', '...wW...', '...wW...', '........'],
  katana: ['......k.', '.....ks.', '....ks..', '...ks...', '..yy....', '.dW.....', 'd.......', '........'],
  knife: ['.......k', '.....kks', '....kss.', '...kss..', '..kss...', '.dSS....', '.Wd.....', 'Wd......'],
  shuriken: ['...k....', '...ks...', '...sS...', '...sSSsk', 'kssS.s..', '..SSs...', '...sk...', '....k...'],
  kunai: ['...k....', '..kss...', '.ksSSs..', '..sSS...', '...c....', '...C....', '..s.s...', '...s....'],

  // ── 弓・銃 ──
  bow: ['..ww....', '.w..c...', 'w....c..', 'w..ss.c.', 'w....c..', '.w..c...', '..ww....', '........'],
  crossbow: ['..swws..', '.w.ss.w.', 'c..ww..c', '..ssss..', '...ww...', '...ww...', '...WW...', '........'],
  gun: ['........', '.dddddd.', 'dSSSSSSd', '.dssss..', '..dd....', '..dd....', '..d.....', '........'],
  shotgun: ['........', 'ssssssss', 'dSSSSwwW', '..dd.wwW', '.....WW.', '........', '........', '........'],
  rifle: ['........', 'ssssssss', 'dSSSSSSd', '..d.dwwW', '....dWW.', '........', '........', '........'],
  sniper: ['...ss...', 'ssssssss', 'dSSSSSSd', '..d..wwW', '.....WW.', '........', '........', '........'],
  rpg: ['..gg....', 'gGGGGGGg', 'rGGGGGGy', '..dd..g.', '..d.....', '........', '........', '........'],

  // ── 防具 ──
  head: ['..ssss..', '.sSSSSs.', 'sSddddSs', 'sS.dd.Ss', 'sS....Ss', '.s....s.', '........', '........'],
  body: ['.ss..ss.', 'sSSssSSs', 'sSSSSSSs', '.sSSSSs.', '.sSssSs.', '.sSSSSs.', '..ssss..', '........'],
  cloak: ['..pppp..', '.pPPPPp.'.replace(/P/g, 'd'), '.pppppp.', 'pppppppp', 'ppppp.pp', 'pp.pp.pp', 'p..p...p', '........'],
  legs: ['.ss..ss.', '.sS..Ss.', '.sS..Ss.', '.sS..Ss.', '.dS..Sd.', 'ddS..Sdd', '........', '........'],

  // ── 防御用建築 ──
  wood_fence: ['.w....w.', 'wWwbbwWw', '.w....w.', '.w....w.', 'wWwbbwWw', '.w....w.', '.W....W.', '........'],
  barbed_fence: ['s.k..k.s', 'SssssssS', 's..kk..s', 'SssssssS', 's.k..k.s', 'S......S', 'd......d', '........'],
  sandbag: ['........', '..cccc..', '.cCCCCc.', 'ccCccCcc', 'cCCCCCCc', 'CCCCCCCC', '........', '........'],
  steel_wall: ['dSSSSSSd', 'dSssssSd', 'dSSSSSSd', 'dSssssSd', 'dSSSSSSd', 'dyyyyyyd', 'dSSSSSSd', 'dddddddd'],
  watchtower: ['...yy...', '..dddd..', '.sSSSSs.', '.w....w.', '.w.ww.w.', 'wW....Ww', 'w......w', 'W......W'],

  // ── 生活クラフト設備 ──
  fireplace: ['..SSSS..', '.sSSSSs.', '.sSddSs.', '.sSroSs.', '.sSrySs.', 'sSSooSSs', 'SSSSSSSS', '........'],
  cooking_table: ['..dd....', '.dood...', 'bbbbbbbb', 'wWWWWWwW', 'w......w', 'w......w', 'W......W', '........'],
  workbench: ['..s..y..', '.bWWWWb.', 'bbbbbbbb', 'wWssssWw', 'w......w', 'w......w', 'W......W', '........'],
  water_tank: ['..uuuu..', '.uUUUUu.', '.uUuuUu.', '.uUUUUu.', '.uUuuUu.', '.wUUUUw.', '.w....w.', '........'],
  bed: ['........', 'w......w', 'wkgggggw', 'wkkggggw', 'wWWWWWWw', 'w......w', 'W......W', '........'],

  // ── 生活アクション ──
  cook_meal: ['...kk...', '..k..k..', '.oooooo.', 'rroyyorr', '.rrrrrr.', '..dddd..', '........', '........'],
  drink_water: ['...uu...', '..uuuu..', '.uuukku.', '.uuuuuu.', '..uuuu..', '...uu...', '........', '........'],
  sleep_bed: ['....yy..', '...y..y.', '..y.....', '..y..y..', '...yy...', '........', '........', '........'],
  sharpen: ['.....ss.', '....sks.', '...sks..', '..sks...', '.yys....', 'yy......', '........', '........'],

  // ── 矢 ──
  arrow_wood: ['......s.', '.....ss.', '....w...', '...w....', '..w.....', '.kk.....', 'k.......', '........'],
  arrow_iron: ['.....ks.', '....kss.', '...s....', '..s.....', '.s......', 'kk......', '........', '........'],
  arrow_fire: ['.....ry.', '....ory.', '...w....', '..w.....', '.w......', 'kk......', '........', '........'],
  arrow_shock: ['.....ek.', '....eek.', '...s....', '..s.....', '.s......', 'ee......', '........', '........'],

  // ── 拠点・装備 ──
  shelter: ['...oo...', '..wWWw..', '.wWWWWw.', 'wWWddWWw', 'wWWddWWw', 'WWWWWWWW', '........', '........'],
  rest: ['...rr...', '..roor..', '.royyor.', '.rooooor'.slice(0, 8), '..wWWw..', '.wWWWWw.', '........', '........'],
  wall: ['sSSsSSsS', 'SsSSsSSs', 'sSSsSSsS', 'SsSSsSSs', 'sSSsSSsS', 'dddddddd', '........', '........'],
  infirmary: ['...rr...', '..rrrr..', '.kkkkkk.', 'kkkrrkkk', 'kkrrrrkk', 'kkkrrkkk', '.kkkkkk.', '........'],
  raid: ['...ee...', '..e..e..', '...ee...', '...ss...', '...ss...', '..sSSs..', '.sSSSSs.', '........'],
  smoke: ['..kkkk..', '.kssssk.', 'ksskkssk', 'kskkkksk', '.kssssk.', '..kkkk..', '........', '........'],
  suppressor: ['........', '........', '.dddddd.', 'dSSSSSSd', '.dddddd.', '........', '........', '........'],
  filter: ['..eeee..', '.eSSSSSe', 'eSkeekSe', 'eSekkeSe', 'eSkeekSe', '.eSSSSSe', '..eeee..', '........'],
  plating: ['..ssss..', '.sSSSSs.', 'sSssssSs', 'sSssssSs', '.sSSSSs.', '..ssss..', '........', '........'],

  // ── 罠 ──
  spike: ['........', '.k.k.k..', '.s.s.s..', 'ssssssss', 'SSSSSSSS', '........', '........', '........'],
  shock: ['...ee...', '..ekke..', '...ee...', '...ss...', '...ss...', '..SSSS..', '........', '........'],
  mine: ['........', '...rr...', '..dddd..', '.dGGGGd.', 'dGGGGGGd', '.dddddd.', '........', '........'],
  decoy: ['..yyyy..', '.y....y.', '..sSSs..', '..syyS..', '..sSSs..', '..dddd..', '........', '........'],

  // ── 乗り物 ──
  bike: ['.....ss.', '....rr..', '..rrrr..', '.dd..dd.', 'dssd.dss', '.dd..dd.', '........', '........'],
  tank: ['........', '...gg...', '..gGGsss', '.gGGGGg.', 'gGGGGGGg', 'dddddddd', '.d.d.d..', '........'],
  heli: ['ssssssss', '...dd...', '.uSSSSs.', 'uuSSSSSd', '.SSSSSS.', '..d..d..', 'dddddddd', '........'],

  // ── タブ汎用 ──
  growth: ['......g.', '.....gg.', '....gGg.', '...gG...', '.ggG....', 'gGG.....', 'gggggggg', '........'],
});

const svgCache = new Map();

export function resolveIconKey(id) {
  if (!id) return 'scrap';
  if (ICON_PATTERNS[id]) return id;
  if (id.startsWith('tech:')) return 'tech';
  if (id.startsWith('melee:')) return resolveIconKey(id.slice(6));
  if (id.startsWith('gun:')) {
    const g = id.slice(4);
    if (g === 'bow' || g === 'crossbow') return g;
    if (g.includes('shotgun')) return 'shotgun';
    if (g.includes('sniper')) return 'sniper';
    if (g.includes('rocket') || g.includes('rpg')) return 'rpg';
    if (g.includes('rifle') || g.includes('smg')) return 'rifle';
    return 'gun';
  }
  if (id.startsWith('armor:')) {
    const a = id.slice(6);
    if (a.includes('hood') || a.includes('helm') || a.includes('cap')) return 'head';
    if (a.includes('cloak') || a.includes('cape')) return 'cloak';
    if (a.includes('boots') || a.includes('greaves') || a.includes('wraps')) return 'legs';
    return 'body';
  }
  if (id.startsWith('struct:')) return resolveIconKey(id.slice(7));
  if (id.startsWith('living:')) return resolveIconKey(id.slice(7));
  if (id.startsWith('refine:')) return resolveIconKey(id.slice(7));
  if (id.startsWith('arrow_craft:') || id.startsWith('arrow_sel:')) return 'arrow_' + id.split(':')[1];
  if (id.startsWith('gadget:')) return resolveIconKey(id.slice(7));
  if (id.startsWith('trap:')) return resolveIconKey(id.slice(5));
  if (id.startsWith('vehicle:')) return resolveIconKey(id.slice(8));
  if (id === 'shelter_upgrade') return 'shelter';
  if (id === 'shelter_rest') return 'rest';
  if (id === 'use_meds') return 'meds';
  if (id === 'eat_food') return 'food';
  if (id === 'bag' || id === 'craft') return 'bag';
  return 'scrap';
}

export function iconSvg(id, size = 32) {
  const key = resolveIconKey(id);
  const cacheKey = `${key}_${size}`;
  if (!svgCache.has(cacheKey)) {
    svgCache.set(cacheKey, buildSvg(ICON_PATTERNS[key] || ICON_PATTERNS.scrap, size));
  }
  return svgCache.get(cacheKey);
}
