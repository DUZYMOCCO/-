// Fantasy-only encounter rules. No rendering dependencies. IDs are save keys.
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  }
  return value;
}

const size = {
  small:  {size:'small',radius:1.1,eye:1.25,notice:32,reach:7,windup:1.15,rest:1.35,loss:10,hp:3},
  medium: {size:'medium',radius:3.2,eye:3.6,notice:46,reach:12,windup:1.35,rest:1.55,loss:21,hp:7},
  large:  {size:'large',radius:21,eye:56,notice:88,reach:33,windup:2.1,rest:3.6,loss:39,hp:28},
};
const rows = {
  rustling: { ...size.small, name:'サビコロ', motif:'scarab', behavior:'graze',
    tip:'おとなしい鉄喰い。輪の中で主を長押し。', materials:{scrap:1,shell:1} },
  skipper: { ...size.small, name:'バネトビ', motif:'hopper', behavior:'skip', reach:8, windup:.9,
    tip:'跳び回る。副で足を止めると楽。', materials:{scrap:1,coil:1} },
  limpet: { ...size.small, name:'フタヤド', motif:'bivalve', behavior:'latch',
    tip:'青い殻が開くのを待つか、副で開こう。', materials:{shell:2} },
  kitefin: { ...size.small, name:'レンカイト', motif:'glider', behavior:'glide', reach:5,
    tip:'風を受けて楕円を描く。輪の中にいる間に主。', materials:{coil:1,scrap:1} },
  burrower: { ...size.small, name:'ネジモグラ', motif:'mole', behavior:'burrow', hp:4,
    tip:'砂の下には届かない。顔を出したら副で引き止める。', materials:{scrap:2,shell:1} },
  reedbell: { ...size.small, name:'ワカメベル', motif:'sprout', behavior:'mend', hp:4,
    tip:'近くの仲間を癒やす。副で歌を止められる。', materials:{coil:2} },
  flicker: { ...size.small, name:'ダツムシ', motif:'fin', behavior:'juke', hp:4,
    tip:'光に驚いて左右に跳ねる。副で落ち着かせよう。', materials:{scrap:1,coil:1} },
  sleeper: { ...size.small, name:'ネムリガイ', motif:'conch', behavior:'mimic', notice:15,windup:.8,
    tip:'古い壺そっくり。動きだすまでは眠っている。', materials:{scrap:2,shell:1} },
  dewdrop: { ...size.small, name:'ミズタマ', motif:'drop', behavior:'refresh', hp:5,
    tip:'ひと休みすると水を吸って回復する。', materials:{shell:1,coil:1} },
  driftseed: { ...size.small, name:'オトシバネ', motif:'seed', behavior:'flee', reach:4,
    tip:'車が近づくと綿毛でふわりと逃げていく。', materials:{scrap:2} },

  anvil: { ...size.medium, name:'カナドコガニ', motif:'claw', behavior:'rune',
    tip:'副か特殊で紋が消える。消えている間だけ主が届く。', materials:{shell:3,scrap:1} },
  choir: { ...size.medium, name:'共鳴クラゲ', motif:'jelly', behavior:'chord', hp:8,
    tip:'合唱の青い拍で主の効果が倍。休符の間は届かない。', materials:{coil:3} },
  broadback: { ...size.medium, name:'ヨロイウシ', motif:'ox', behavior:'wander', hp:9,
    tip:'砂州を歩き、端で休む。足を止めた時が好機。', materials:{scrap:3,shell:2} },
  budlord: { ...size.medium, name:'ヤドリガメ', motif:'bud', behavior:'bloom', hp:8,
    tip:'花が咲くと横に揺れ、周りがざわめく。', materials:{scrap:2,shell:1,coil:1} },
  bobbin: { ...size.medium, name:'カラクリ糸車', motif:'spindle', behavior:'unwind', hp:6,
    tip:'主の光を3回重ねると一気に糸がほどける。', materials:{scrap:2,coil:2} },

  cloudray: { ...size.large, name:'雲を渡るもの', motif:'manta', behavior:'soar',eye:69,reach:38,
    tip:'風に乗って進路が変わる巨獣。遠巻きに見送ろう。', materials:{scrap:3,coil:4,shell:3} },
  tideback: { ...size.large, name:'潮を背負うもの', motif:'reef', behavior:'tide',
    tip:'初号車では歯が立たない。遠くから見て引き返そう。', materials:{scrap:4,coil:3,shell:3} }
};
export const CATALOG = freeze(rows);
export const MATERIAL_NAMES = freeze({scrap:'鉄片', shell:'鉄殻', coil:'導線束'});

export const DEFAULT_MARKERS = freeze({
  workshop:{x:0,z:0}, salvage:{x:0,z:-222}, giant:{x:67,z:-755}
});
export function fieldSpawns({salvage=DEFAULT_MARKERS.salvage,giant=DEFAULT_MARKERS.giant}={}) {
  return [
    {id:'first',kind:'rustling',x:salvage.x,z:salvage.z+35},
    // The side trail opens past the first turnaround. It is optional even on sortie one.
    {id:'coil',kind:'skipper',x:salvage.x+4,z:salvage.z-20},
    // Optional tidal shoulder, off the tutorial's signed route.
    {id:'tidal-shell',kind:'limpet',x:salvage.x+61,z:salvage.z-35},
    {id:'giant',kind:'tideback',x:giant.x,z:giant.z}
  ];
}
