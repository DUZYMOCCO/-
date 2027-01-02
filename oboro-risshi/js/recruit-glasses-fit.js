// Native pupil centers (closed eyes: center of lid), measured on this exact atlas.
// Each row: left x/y, right x/y, projected half-widths (% of pupil separation), frame.
// Legacy tiles: 160 px. Added faces: 256 px. Coordinates are local to the tile.
const FACES = {
  soldier: [
    [66, 39, 89, 35, 41, 43, 'round'],
    [55, 62, 77, 56, 36, 44, 'vermilion'],
    [56, 53, 75, 47, 33, 45, 'angular'],
    [61, 42, 82, 36, 35, 43, 'angular'],
    [51, 48, 72, 41, 33, 46, 'round'],
    [57, 58, 80, 52, 36, 45, 'angular'],
    [56, 48, 78, 44, 34, 44, 'round'],
    [66, 44, 84, 40, 38, 41, 'round'],
    [48, 50, 70, 44, 33, 44, 'vermilion'],
    [61, 66, 92, 60, 38, 44, 'angular'],
    [82, 48, 114, 48, 44, 36, 'vermilion'],
    [84, 49, 113, 56, 44, 38, 'round'],
    [122, 127, 171, 130, 42, 38, 'round'],
    [90, 114, 146, 100, 36, 47, 'vermilion'],
    [113, 135, 164, 134, 40, 41, 'angular'],
    [106, 115, 157, 104, 37, 43, 'vermilion'],
  ],
  archer: [
    [61, 38, 78, 35, 34, 47, 'round'],
    [101, 56, 116, 59, 44, 32, 'vermilion'],
    [101, 50, 121, 50, 44, 32, 'angular'],
    [82, 36, 102, 40, 44, 37, 'round'],
    [96, 49, 114, 51, 45, 30, 'angular'],
    [101, 54, 117, 56, 45, 33, 'round'],
    [104, 46, 120, 49, 46, 29, 'angular'],
    [82, 40, 99, 44, 43, 35, 'round'],
    [101, 51, 117, 53, 45, 31, 'vermilion'],
    [68, 51, 98, 44, 38, 45, 'vermilion'],
    [79, 45, 109, 46, 45, 36, 'angular'],
    [87, 64, 117, 68, 45, 37, 'round'],
    [125, 113, 175, 105, 42, 38, 'round'],
    [127, 99, 177, 104, 44, 37, 'vermilion'],
    [135, 120, 184, 131, 45, 38, 'angular'],
    [106, 129, 157, 118, 39, 44, 'vermilion'],
  ],
  onmyoji: [
    [95, 59, 115, 59, 45, 35, 'round'],
    [79, 32, 96, 30, 45, 33, 'round'],
    [88, 60, 107, 65, 46, 34, 'vermilion'],
    [97, 46, 113, 50, 45, 30, 'angular'],
    [92, 49, 109, 51, 45, 32, 'vermilion'],
    [84, 39, 100, 45, 45, 35, 'angular'],
    [78, 35, 99, 31, 44, 34, 'round'],
    [93, 46, 110, 44, 44, 30, 'round'],
    [92, 41, 106, 42, 47, 28, 'round'],
    [90, 51, 120, 46, 46, 34, 'vermilion'],
    [80, 61, 107, 65, 46, 33, 'round'],
    [53, 55, 78, 48, 36, 46, 'angular'],
    [125, 117, 175, 115, 42, 38, 'angular'],
    [114, 90, 165, 94, 41, 41, 'round'],
    [135, 124, 183, 122, 45, 36, 'vermilion'],
    [107, 117, 157, 107, 43, 40, 'round'],
  ],
  kunoichi: [
    [130, 110, 180, 116, 45, 36, 'vermilion'],
    [99, 127, 150, 114, 36, 45, 'angular'],
    [124, 119, 175, 119, 42, 41, 'round'],
    [128, 108, 178, 97, 42, 38, 'vermilion'],
  ],
};
const FRAMES = {
  round: { ink:'#5c4436', weight:.052, height:.33 },
  angular: { ink:'#332c2e', weight:.065, height:.275 },
  vermilion: { ink:'#973c46', weight:.068, height:.275 },
};
function faceRow(role,tile){
  if (!Object.hasOwn(FACES,role) || !Number.isInteger(tile)) return null;
  return FACES[role][tile-(role==='kunoichi'?1:0)] || null;
}
export function portraitFrameStyle(role,tile) {
  return faceRow(role,tile)?.[6] || null;
}
export function fittedPortraitGlasses({role,tile,variant}){
  const row=variant===1&&faceRow(role,tile);
  if(!row)return null;
  const [ax,ay,bx,by,lw,rw,style]=row, scale=role==='kunoichi'||tile>=12?1:256/160;
  return {x:(ax+bx)*scale/2,y:(ay+by)*scale/2,gap:Math.hypot(bx-ax,by-ay)*scale,
    angle:Math.atan2(by-ay,bx-ax)*180/Math.PI,left:lw/100,right:rw/100,style};
}

// Unit lens outline runs from the nose side (+x) to the temple side (-x).
// The outer wing points upward only on the vermilion frames; it never crosses the pupil.
const LENS = {
  round:[['M',1,0],['C',1,.60,.55,1,0,1],['C',-.57,1,-1,.55,-1,0],['C',-1,-.60,-.56,-1,0,-1],['C',.59,-1,1,-.56,1,0],['Z']],
  angular:[['M',1,-.36],['Q',1,-.85,.72,-.91],['Q',0,-1.07,-.84,-.92],['Q',-1.06,-.86,-1,-.48],['L',-.87,.58],['Q',-.78,1.02,-.31,1],['L',.50,.92],['Q',.82,.91,.92,.50],['Z']],
  vermilion:[['M',1,-.24],['Q',.98,-.62,.62,-.7],['Q',.05,-.94,-1.12,-1.19],['Q',-1.13,-.84,-.91,-.21],['Q',-.78,.90,-.16,.99],['Q',.43,1.12,.82,.55],['Q',1,.22,1,-.24],['Z']],
};
export function frameGeometry(fit) {
  const {gap:g,left:l,right:r,style}=fit, f=FRAMES[style];
  const lens=(side,width)=>{
    const cx=side*g/2,rx=g*width,ry=g*f.height*Math.sqrt(width/.40);
    return LENS[style].map(([cmd,...pts])=>[cmd,...pts.map((v,i)=>i%2?v*ry:cx-side*v*rx)]);
  };
  const lBridge=(-.5+l)*g,rBridge=(.5-r)*g;
  const bridge=[['M',lBridge,-g*.055],['Q',(lBridge+rBridge)/2,-g*.20,rBridge,-g*.055]];
  const temple=(side,w)=>{
    const outside=.5+w*.94,ext=Math.max(.012,(w-.27)*1.1);
    return [['M',side*outside*g,-g*.105],['Q',side*(outside+ext*.55)*g,-g*.16,side*(outside+ext)*g,-g*.19]];
  };
  return {ink:f.ink,weight:g*f.weight,paths:[temple(-1,l),temple(1,r),lens(-1,l),lens(1,r),bridge]};
}
const urls=new Map();
export function fittedPortraitGlassesUrl(p) {
  if(p.variant!==1)return null;
  const key=p.role+':'+p.tile;
  if(urls.has(key))return urls.get(key);
  const fit=fittedPortraitGlasses(p);
  if(!fit)return null;
  const geo=frameGeometry(fit),fmt=n=>Number(n.toFixed(3)), paths=geo.paths.map((path,i)=>{
    const d=path.map(([cmd,...vs])=>cmd+vs.map(fmt).join(' ')).join('');
    return '<path d="'+d+'" fill="'+(i===2||i===3?'#ede6d0':'none')+'" fill-opacity=".035"/>';
  }).join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" preserveAspectRatio="none"><g transform="translate('+fmt(fit.x)+' '+fmt(fit.y)+') rotate('+fmt(fit.angle)+')" stroke="'+geo.ink+'" stroke-width="'+fmt(geo.weight)+'" stroke-linecap="round" stroke-linejoin="round">'+paths+'</g></svg>';
  const url='url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';urls.set(key,url);return url;
}
