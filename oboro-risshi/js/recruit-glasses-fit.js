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
// Roster art is hand-fitted in 160-unit portrait space. Field rigs keep the
// measured eye geometry above against their separate head art.
// Each row: palette, rim thickness, four native corners of each lens (outside
// top, inside top, inside bottom, outside bottom), nose bridge apex, left and
// right temple endpoints. Zero endpoint means the temple is hidden by hair.
const FITS = {
  'soldier:0': ['brass',.91,55,35,75,32,75,45,58,48, 100,29,81,27,82,41,99,43, 78,32, 50,44, 0,0],
  'soldier:1': ['rose',.80,47,56,63,55,64,66,49,69, 90,47,68,50,69,62,88,60, 65,55, 0,0, 99,49],
  'soldier:2': ['oak',.94,49,47,62,46,63,56,51,60, 89,39,68,43,69,54,87,52, 65,47, 0,0, 100,46],
  'soldier:3': ['lacquer',.97,54,37,67,35,68,47,55,49, 93,29,73,31,75,45,92,43, 70,37, 0,0, 101,39],
  'soldier:4': ['brass',.79,45,45,57,42,58,52,46,55, 82,37,62,37,63,47,80,47, 59.4,42.8, 43,46, 98,46],
  'soldier:5': ['oak',.91,48,52,63,51,64,62,50,65, 91,44,69,47,70,60,89,57, 66,52, 0,0, 100,54],
  'soldier:6': ['ash',.78,46,41,62,42,63,54,48,54, 90,37,67,37,68,49,88,51, 64,42, 42,45, 101,40],
  'soldier:7': ['brass',.86,57,38,73,36,74,50,59,51, 96,33,77,33,77,46,94,48, 75,37, 51,40, 100,38],
  'soldier:8': ['scarlet',.91,41,45,54,44,55,55,42,57, 82,35,59,38,61,50,79,49, 56,44, 0,0, 91,43],
  'soldier:9': ['lacquer',1.17,49,62,70,61,71,72,53,75, 107,51,77,56,79,68,104,64, 74,59.5, 0,0, 116,61],
  'soldier:10': ['rose',1.13,67,42,94,43,95,55,71,56, 125,42,101,43,102,56,123,56, 98,45, 58,49, 0,0],
  'soldier:11': ['ash',1.05,70,40,96,42,95,58,71,56, 124,49,101,48,100,62,123,65, 98,47, 59,48, 0,0],
  'soldier:12': ['brass',1.04,62,71,89,74,89,87,63,88, 120,74,94,76,94,90,118,89, 92,77, 53,74, 0,0],
  'soldier:13': ['scarlet',1.03,45,66,68,65,69,79,48,80, 106,53,74,56,75,73,104,70, 71,66, 0,0, 113,61],
  'soldier:14': ['lacquer',1.12,57,77,82,77,81,91,59,93, 118,75,90,76,90,91,115,91, 85,81, 53,79, 122,81],
  'soldier:15': ['rose',1.07,55,65,78,64,79,78,57,81, 113,55,85,59,87,75,110,72, 82,65, 0,0, 120,67],
  'archer:0': ['brass',.76,54,32,66,31,66,43,55,43, 91,29,70,28,71,42,90,43, 68.2,34.1, 0,0, 99,35],
  'archer:1': ['rose',.73,90,49,106,50,105,62,91,61, 123,53,111,52,111,63,122,66, 108.8,53.5, 82,56, 0,0],
  'archer:2': ['oak',.86,91,44,108,44,107,55,92,55, 128,44,114,45,113,55,127,57, 110.4,46.6, 81,47, 0,0],
  'archer:3': ['ash',.9,72,30,91,32,90,44,73,43, 110,33,95,33,95,45,109,47, 93,35, 68,34, 0,0],
  'archer:4': ['oak',.95,84,43,104,43,102,55,87,55, 121,45,110,44,109,54,121,53, 106.7,45.1, 66,51, 0,0],
  'archer:5': ['brass',.82,91,47,106,48,105,60,90,61, 123,50,111,50,110,62,122,62, 108.1,51.8, 76,55, 0,0],
  'archer:6': ['oak',.81,94,39,111,40,110,52,96,54, 126,42,115,43,115,55,125,56, 113,43.8, 79,42, 0,0],
  'archer:7': ['oak',.84,71,33,89,37,88,46,74,46, 105,39,94,38,93,51,105,51, 92,41, 61,36, 0,0],
  'archer:8': ['scarlet',.86,89,44,105,45,104,57,91,57, 124,46,110,47,109,58,122,60, 107.2,48.4, 74,53, 0,0],
  'archer:9': ['rose',.93,57,47,77,44,79,55,63,58, 108,35,89,38,91,49,105,46, 83.4,43, 53,52, 0,0],
  'archer:10': ['oak',.98,64,39,93,41,92,52,67,51, 118,40,101,40,100,53,117,54, 97,44, 56,46, 0,0],
  'archer:11': ['brass',1.02,72,55,100,59,99,72,75,72, 128,60,107,61,106,75,126,77, 103.2,64.7, 66,60, 0,0],
  'archer:12': ['brass',1,64,64,89,64,91,76,67,80, 120,56,95,60,96,75,117,72, 92,64, 59,68, 0,0],
  'archer:13': ['rose',.92,67,56,93,55,94,69,71,70, 124,56,100,58,100,71,121,71, 97,61.5, 58,62, 0,0],
  'archer:14': ['oak',1.12,69,67,97,70,95,82,72,82, 129,72,102,73,101,87,126,87, 99.2,75.8, 61,74, 0,0],
  'archer:15': ['rose',1.02,54,76,76,74,77,87,57,88, 113,61,83,67,85,82,109,79, 79.8,74.3, 0,0, 126,67],
  'onmyoji:0': ['ash',.86,85,53,101,53,101,64,86,65, 123,52,107,54,107,64,121,65, 104,55, 75,59, 0,0],
  'onmyoji:1': ['brass',.76,69,25,86,25,87,37,71,40, 104,24,90,24,90,35,103,37, 88.5,28, 56,43, 0,0],
  'onmyoji:2': ['rose',.90,77,52,96,55,95,67,80,65, 113,56,101,58,100,73,112,72, 98.5,59.3, 69,59, 0,0],
  'onmyoji:3': ['oak',.86,87,40,103,41,102,51,88,53, 119,44,108,45,107,54,118,57, 105.5,44.1, 77,47, 0,0],
  'onmyoji:4': ['scarlet',.84,80,43,99,43,99,54,83,56, 116,45,104,45,104,56,116,56, 101.7,46.7, 73,51, 0,0],
  'onmyoji:5': ['lacquer',.88,74,31,91,35,91,44,75,43, 106,37,96,39,95,51,105,50, 94.1,41.2, 69,34, 0,0],
  'onmyoji:6': ['brass',.88,66,27,85,29,84,41,69,42, 107,23,91,26,92,37,106,37, 88,29.5, 58,40, 0,0],
  'onmyoji:7': ['ash',.78,82,37,100,38,101,51,84,53, 118,37,105,38,105,50,117,50, 103.2,40.7, 74,47, 0,0],
  'onmyoji:8': ['ash',.8,80,35,99,36,98,46,82,46, 112,37,102,37,102,45,111,46, 100.8,38.7, 66,43, 0,0],
  'onmyoji:9': ['rose',1.13,75,44,104,44,105,56,79,59, 130,37,111,38,111,50,129,50, 108.4,43, 67,50, 0,0],
  'onmyoji:10': ['brass',.97,67,52,92,54,92,69,68,68, 117,57,99,57,99,71,116,73, 96.2,59.3, 60,56, 0,0],
  'onmyoji:11': ['lacquer',.95,44,48,62,48,61,59,48,61, 91,38,66,45,68,55,90,53, 63.5,48.8, 0,0, 103,50],
  'onmyoji:12': ['oak',1.1,63,64,90,66,89,80,66,83, 121,65,96,65,96,81,120,80, 93.2,70, 51,69, 0,0],
  'onmyoji:13': ['brass',.97,59,48,85,49,84,64,61,65, 118,51,92,51,92,66,116,68, 89,53, 0,0, 125,55],
  'onmyoji:14': ['rose',1.09,70,70,98,71,97,84,73,86, 128,69,103,70,103,83,125,83, 100.5,74, 61,72, 0,0],
  'onmyoji:15': ['brass',.97,54,67,79,65,79,80,56,84, 109,56,85,61,86,75,108,72, 82,66, 0,0, 115,63],
  'kunoichi:1': ['scarlet',.91,66,62,93,63,92,76,69,78, 123,67,100,67,99,81,120,82, 96,68, 56,66, 0,0],
  'kunoichi:2': ['lacquer',1.03,55,74,73,73,73,82,58,86, 103,62,81,65,82,78,102,77, 76.8,70.5, 0,0, 112,66],
  'kunoichi:3': ['oak',.90,63,66,90,67,90,82,65,83, 121,66,96,67,96,82,119,82, 93.2,71, 57,69, 0,0],
  'kunoichi:4': ['rose',.97,65,61,92,61,92,75,68,76, 125,51,99,54,100,69,122,68, 95.2,61, 63,63, 130,58],
};
const COLORS = {
  brass:['#645039','#b0966c','#35271a'], ash:['#5f5546','#b1a286','#392f20'],
  oak:['#49382c','#8c6b4f','#2d2118'], lacquer:['#36272b','#846568','#211719'],
  rose:['#713940','#bc7674','#48222a'], scarlet:['#8d423f','#c38274','#542825'],
};
const shape = {
  // Curves cut back from the four individually drawn corners.
  round:[.48,.48,.48,.48], angular:[.20,.26,.31,.27], vermilion:[.045,.31,.32,.29],
};
const lean=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const xy=(...xs)=>xs.map(n=>+n.toFixed(3)).join(' ');
function rim(corners, style) {
  const curve=shape[style];
  const inAt=i=>lean(corners[i],corners[(i+3)%4],curve[i]);
  const outAt=i=>lean(corners[i],corners[(i+1)%4],curve[i]);
  return [`M${xy(...outAt(3))}`,...corners.map((p,i)=>`L${xy(...inAt(i))}Q${xy(...p)} ${xy(...outAt(i))}`),'Z'].join('');
}
function aperture(c,t) {
  const center=c.reduce((a,p)=>[a[0]+p[0]*.25,a[1]+p[1]*.25],[0,0]);
  return c.map(p=>{
    const factor=(p[1]<center[1]?1.10:.79)*t;
    return [p[0]+(p[0]<center[0]?factor:-factor),p[1]+(p[1]<center[1]?factor:-factor)];
  });
}
function stats(name,r){return {id:name,color:r[0],rimWidth:r[1],left:r.slice(2,10),right:r.slice(10,18),bridge:r.slice(18,20),leftArm:r.slice(20,22),rightArm:r.slice(22,24)};}
export function handDrawnGlasses(role,tile) {
  const key=role+':'+tile,r=FITS[key];
  return r?stats(key,r):null;
}
function renderGlasses(fit, style) {
  const {color,rimWidth:t,left,right,bridge:nose,leftArm,rightArm}=fit;
  const [body,light,shadow]=COLORS[color];
  const xyPair=r=>[0,1,2,3].map(i=>r.slice(i*2,i*2+2));
  const l=xyPair(left),r=xyPair(right);
  const shadowY=style==='round'?.38:.55;
  const arm=(c,ear)=>{
    if(!ear[0])return '';
    const hinge=lean(c[0],c[3],style==='vermilion'?.20:.25);
    const p=lean(hinge,ear,.6),end=lean(hinge,ear,.94);
    return `<path d="M${xy(...hinge)} Q${xy(...p)} ${xy(...ear)} Q${xy(...end)} ${xy(ear[0],ear[1]+.6)} Q${xy(p[0],p[1]+1.15)} ${xy(hinge[0],hinge[1]+1.22)}Z" fill="${shadow}" opacity=".74"/><path d="M${xy(...hinge)} Q${xy(...p)} ${xy(...end)}" fill="none" stroke="${light}" stroke-width=".36" opacity=".54"/>`;
  };
  const a=lean(l[1],l[2],.36),b=lean(r[1],r[2],.36);
  const bridge=`M${xy(...a)}Q${xy(...nose)} ${xy(...b)}L${xy(b[0],b[1]+t*.9)}Q${xy(nose[0],nose[1]+t*1.2)} ${xy(a[0],a[1]+t*.9)}Z`;
  const lens=c=>{
    const outer=rim(c,style),inside=rim(aperture(c,t),style);
    const cut=shape[style],start=lean(c[0],c[1],cut[0]),end=lean(c[1],c[0],cut[1]);
    const topA=lean(start,end,.17),topB=lean(start,end,.72);
    return `<path d="${outer} ${inside}" fill-rule="evenodd" fill="${shadow}" opacity=".20" transform="translate(.16 ${shadowY})"/><path d="${outer} ${inside}" fill-rule="evenodd" fill="${body}"/><path d="M${xy(topA[0],topA[1]+.29)}L${xy(topB[0],topB[1]+.29)}" stroke="${light}" stroke-width=".32" opacity=".72" stroke-linecap="round"/>`;
  };
  const nosePad=(p,dir)=>`<path d="M${xy(p[0],p[1]+.3)}q${dir*.8} 1 ${dir*.4} 1.55" fill="none" stroke="${shadow}" opacity=".30" stroke-width=".64" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" preserveAspectRatio="none">${arm(l,leftArm)}${arm(r,rightArm)}${nosePad(a,1)}${nosePad(b,-1)}<path d="${bridge}" fill="${body}"/>${lens(l)}${lens(r)}</svg>`;
}
const handCache=new Map();
export function fittedPortraitGlassesUrl(p) {
  if(p?.variant!==1)return null;
  const key=p.role+':'+p.tile;
  if(handCache.has(key))return handCache.get(key);
  const data=handDrawnGlasses(p.role,p.tile);
  if(!data)return null;
  handCache.set(key,'url("data:image/svg+xml,'+encodeURIComponent(renderGlasses(data,portraitFrameStyle(p.role,p.tile)))+'")');
  return handCache.get(key);
}
