/**
 * 所沢ドライブシミュレータ 3D — 第6段階 鉄道・踏切・高架橋・地下道の独立高度設計
 * 地表面DEM（5mメッシュ・200mメッシュ）から軌道高度を分離し、
 * 1) 掘割・アンダーパス（ガード）上で線路が路面へ落ち込むのを防ぎプレートガーダー橋を通す
 * 2) 高架橋区間（JR武蔵野線・東所沢、西武池袋線・西所沢幹線交差）を滑らかなアプローチ勾配付きで持ち上げる
 * 3) 実在踏切（level crossings）に遮断機・警報灯・渡り板を配置し列車接近に連動させる
 * DOM / WebGL 非依存で単体テスト可能。
 */

const DEG = Math.PI / 180;

function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 掘割・アンダーパス（道路が下がり鉄道がプレートガーダー橋で跨ぐ箇所）
 * 国土地理院 5m実地形の急激な落ち込み実測値から算出。
 */
export const UNDERPASS_BRIDGES = [
  {
    id: 'shin_tokorozawa_south',
    name: '新所沢駅南ガード（地下道）',
    x: -472.4,
    z: -167.9,
    railYaw: -41.8 * DEG,
    roadYaw: 66.9 * DEG,
    roadWidth: 7.8,
    bridgeY: 1.84,
    girderDepth: 1.25,
    spanHalf: 14.5,
    approachHalf: 24.0,
    rampHalf: 38.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'kokukoen_r463',
    name: '航空公園駅南・国道463号ガード（地下道）',
    x: -1455.1,
    z: 943.8,
    railYaw: -41.5 * DEG,
    roadYaw: -157.9 * DEG,
    roadWidth: 8.0,
    bridgeY: -0.68,
    girderDepth: 1.25,
    spanHalf: 16.0,
    approachHalf: 28.0,
    rampHalf: 46.0,
    corridorHalfWidth: 16.0,
  },
  // 第7段階（半径5km圏90セル5m実地形監査）で新規特定した実在掘り割りガード4基
  {
    id: 'nishi_tokorozawa_ik_cut',
    name: '西所沢北・西武池袋線ガード（地下道）',
    x: -1396.2,
    z: -1275.2,
    railYaw: -23.8 * DEG,
    roadYaw: 66.3 * DEG,
    roadWidth: 8.0,
    bridgeY: 13.16,
    girderDepth: 1.25,
    spanHalf: 15.0,
    approachHalf: 26.0,
    rampHalf: 52.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'tokorozawa_west_cut',
    name: '所沢駅西ガード（地下道）',
    x: -2876.8,
    z: 1275.5,
    railYaw: 52.2 * DEG,
    roadYaw: -77.7 * DEG,
    roadWidth: 8.0,
    bridgeY: 5.56,
    girderDepth: 1.25,
    spanHalf: 15.0,
    approachHalf: 26.0,
    rampHalf: 52.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'shimo_yamaguchi_cut',
    name: '下山口北・西武狭山線ガード（地下道）',
    x: -2854.6,
    z: -1006.5,
    railYaw: -95.3 * DEG,
    roadYaw: 44.4 * DEG,
    roadWidth: 8.0,
    bridgeY: 2.85,
    girderDepth: 1.05,
    spanHalf: 14.5,
    approachHalf: 25.0,
    rampHalf: 44.0,
    corridorHalfWidth: 16.0,
  },
  {
    id: 'nishi_tokorozawa_station_cut',
    name: '西所沢駅東ガード（地下道）',
    x: -2001.6,
    z: -415.7,
    railYaw: -52.7 * DEG,
    roadYaw: 5.9 * DEG,
    roadWidth: 8.0,
    bridgeY: 8.10,
    girderDepth: 1.05,
    spanHalf: 14.5,
    approachHalf: 28.0,
    rampHalf: 60.0,
    corridorHalfWidth: 16.0,
  },
];

/**
 * 高架橋区間（連続コンクリート高架橋＋防音壁＋道路クリアランス確保T型橋脚）
 */
export const VIADUCT_SPANS = [
  {
    id: 'musashino_higashi_tokorozawa',
    name: 'JR武蔵野線・東所沢高架橋',
    points: [
      [-1710, 4070],
      [-1463.6, 4288.1],
      [-1347.1, 4416.7],
      [-1040.8, 4854.1],
      [-754.2,5274.6],[-669.5,5389.9],[-647.5,5442.1],
      [-611.7,5541.6],[-580.3,5678.1],[-560,5780],
    ],
    liftHeight: 6.2,
    rampLen: 95,
    corridorHalfWidth: 32,
    deckHalfWidth: 4.5,
    roadClearanceCenters: [
      [-1637.9, 4137.0],
      [-1463.6, 4288.1],
      [-1347.1, 4416.7],
      [-1040.8, 4854.1],
      [-389.6, 5478.1],
      [-575.7, 5699.7],
      [-559.0, 5778.7],
    ],
  },
  {
    id: 'ikebukuro_nishi_tokorozawa',
    name: '西武池袋線・西所沢幹線高架橋',
    points: [
      // Follow the rail centreline. The transverse arterial runs NW-SE.
      [-2541.1,-957.1],[-2486.9,-927.7],[-2446.1,-896.5],[-2418.5,-870.7],
      [-2403.7,-853.1],[-2391.8,-838.9],[-2346.3,-776.5],[-2293,-703.4],
    ],
    liftHeight: 5.8,
    rampLen: 138,
    corridorHalfWidth: 26,
    deckHalfWidth: 4.5,
    roadClearanceCenters: [
      [-2403.7, -853.1],
    ],
  },
];

/**
 * 平面交差の実在踏切（渡り板・黒黄警報柱・X型踏切標・交互点滅赤灯・電動遮断機）
 */
export const LEVEL_CROSSINGS = [
  {
    id: 'shin_tokorozawa_1',
    name: '新所沢北1号踏切',
    x: -173.2,
    z: -510.0,
    railYaw: -41.0 * DEG,
    roadYaw: 90.0 * DEG,
    roadWidth: 4.6,
  },
  {
    id: 'shin_tokorozawa_north',
    name: '新所沢北幹線踏切',
    x: -30.3,
    z: -673.7,
    railYaw: -41.4 * DEG,
    roadYaw: 48.4 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'yayoi_local',
    name: '弥生町踏切',
    x: -495.6,
    z: -141.9,
    railYaw: -41.8 * DEG,
    roadYaw: -6.1 * DEG,
    roadWidth: 4.6,
  },
  {
    id: 'kokukoen_north',
    name: '航空公園北幹線踏切',
    x: -813.3,
    z: 217.0,
    railYaw: -41.2 * DEG,
    roadYaw: -101.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'tokorozawa_north',
    name: '所沢北踏切',
    x: -1755.7,
    z: 1247.0,
    railYaw: -59.7 * DEG,
    roadYaw: 21.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'shin_tokorozawa_far_north',
    name: '新所沢北郊外踏切',
    x: 858.2,
    z: -1676.0,
    railYaw: -41.6 * DEG,
    roadYaw: -90.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'nishi_tokorozawa_east',
    name: '西所沢東踏切',
    x: -2264.8,
    z: -156.2,
    railYaw: -52.0 * DEG,
    roadYaw: 38.0 * DEG,
    roadWidth: 8.0,
  },
  {
    id: 'sayamagaoka_south',
    name: '狭山ヶ丘南踏切',
    x: -237.1,
    z: -3907.6,
    railYaw: -18.0 * DEG,
    roadYaw: 72.0 * DEG,
    roadWidth: 8.0,
  },
];

// 新所沢駅南ガードの西側約20m（掘り割りの実在7.8m幹線道路上・車体とプレートガーダー橋を正面に望む開始位置）
export const STAGE6_GUARD_SPAWN = {
  x: -491.0,
  z: -175.8,
  yaw: 66.9 * DEG,
  label: '新所沢ガード＆踏切（第6段階・独立鉄道高度）',
};

const SHIN_GUARD=UNDERPASS_BRIDGES[0];
const guardSin=Math.sin(SHIN_GUARD.roadYaw), guardCos=Math.cos(SHIN_GUARD.roadYaw);
export function shinGuardRoadCoordinates(x,z){
  const dx=x-SHIN_GUARD.x,dz=z-SHIN_GUARD.z;
  return { along:dx*guardSin+dz*guardCos, across:-dx*guardCos+dz*guardSin };
}

// Heights fitted to the 5 m centre samples between the two undisturbed crests.
// Each knot gives longitudinal metres, height and tangent (rise/run). The road
// is one continuous profile even where the two GSI road layers overlap.
const GUARD_PROFILE=[
  [-208,2.19,-.003],[-174,1.98,-.018],[-141,.94,-.044],[-103,-.88,-.046],
  [-68,-1.94,-.025],[-29,-3.32,-.023],[-6,-3.49,0],[24,-3.51,.003],
  [55,-3.04,.025],[92,-2.14,.033],[135,-.11,.046],[165,.76,.012],[196.2,.94,.002]
];
export function guardAxis(s){
  // Match the small bends in the actual western and eastern approaches.
  if(s< -100)return .016*(s+100);
  if(s< -46)return -.003*(s+100);
  if(s< -29)return .162*(s+29)/17;
  return .0168*Math.max(0,s-47);
}
export function guardPoint(s,d){
  const t=d+guardAxis(s);
  return [SHIN_GUARD.x+s*guardSin-t*guardCos,SHIN_GUARD.z+s*guardCos+t*guardSin];
}
function profile(s,knots=GUARD_PROFILE){
  let i=1;
  while(i<knots.length-1 && s>knots[i][0])i++;
  const [a,h,m]=knots[i-1],[b,k,n]=knots[i];
  const t=Math.max(0,Math.min(1,(s-a)/(b-a)));
  return h+(k-h)*t*t*(3-2*t)+(b-a)*t*(1-t)*((1-t)*m-t*n);
}

// Yayoi is an oblique crossing. Hold rail datum independent of the raised road
// so rebuilding track elevations never adds the 30 cm rail offset twice.
const YAYOI=LEVEL_CROSSINGS.find(c=>c.id==='yayoi_local');
const YAYOI_DATUM=1.78;
const roadSin=Math.sin(YAYOI.roadYaw),roadCos=Math.cos(YAYOI.roadYaw);
export function yayoiDriveHeight(x,z,base){
  const dx=x-YAYOI.x,dz=z-YAYOI.z;
  const s=dx*roadSin+dz*roadCos,d=-dx*roadCos+dz*roadSin;
  const w=(1-smoothstep(10,21,Math.abs(s)))*(1-smoothstep(2.7,5,Math.abs(d)));
  return base+(YAYOI_DATUM+.28-base)*w;
}

export function shinGuardDriveHeight(x,z,base){
  if(Math.abs(x-SHIN_GUARD.x)>211 || Math.abs(z-SHIN_GUARD.z)>104)return base;
  const {along:s,across}=shinGuardRoadCoordinates(x,z);
  const d=Math.abs(across-guardAxis(s));
  if(d>=7.4 || s<=-208 || s>=196.2)return base;
  const weight=smoothstep(-208,-174,s)*(1-smoothstep(165,196.2,s))*(1-smoothstep(5.4,7.4,d));
  // Rounded crown. A tyre straddling the centreline does not see a sharp ridge.
  const road=profile(s)-.011*(Math.sqrt(d*d+.16)-.4);
  return base+(road-base)*weight;
}

export function shinGuardTerrainUndercut(x,z){
  if(Math.abs(x-SHIN_GUARD.x)>211 || Math.abs(z-SHIN_GUARD.z)>104)return 0;
  const {along:s,across}=shinGuardRoadCoordinates(x,z);
  return 1.2*smoothstep(-205,-155,s)*(1-smoothstep(145,194,s))*
    (1-smoothstep(3.8,5.3,Math.abs(across-guardAxis(s))));
}

export function needsShinGuardRoadDetail(ax,az,bx,bz){
  const a=shinGuardRoadCoordinates(ax,az),b=shinGuardRoadCoordinates(bx,bz);
  return Math.max(a.along,b.along)>=-220 && Math.min(a.along,b.along)<=210 &&
    Math.max(a.across,b.across)>=-18 && Math.min(a.across,b.across)<=44;
}

// Subdivide only the trench road quads, along both width and length, before sampling DEM.
// Each short quad stays in the same surface batch; rendering retains the original material and colliders.
export function tessellateGuardSurface(a,b,c,d,sample,emit,step=.8){
  const along=Math.max(1,Math.ceil(Math.max(Math.hypot(d[0]-a[0],d[1]-a[1]),Math.hypot(c[0]-b[0],c[1]-b[1]))/step));
  const across=Math.max(1,Math.ceil(Math.max(Math.hypot(b[0]-a[0],b[1]-a[1]),Math.hypot(c[0]-d[0],c[1]-d[1]))/step));
  const row=t=>Array.from({length:across+1},(_,i)=>{
    const u=i/across;
    const x=(a[0]+(b[0]-a[0])*u)*(1-t)+(d[0]+(c[0]-d[0])*u)*t;
    const z=(a[1]+(b[1]-a[1])*u)*(1-t)+(d[1]+(c[1]-d[1])*u)*t;
    return [x,sample(x,z),z];
  });
  let prev=row(0);
  for(let j=1;j<=along;j++){
    const curr=row(j/along);
    for(let i=0;i<across;i++)emit(prev[i],prev[i+1],curr[i+1],curr[i]);
    prev=curr;
  }
}

function computePolylineTotalLen(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

const VIADUCT_META = VIADUCT_SPANS.map((span) => {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < span.points.length; i++) {
    total += Math.hypot(
      span.points[i][0] - span.points[i - 1][0],
      span.points[i][1] - span.points[i - 1][1]
    );
    cum.push(total);
  }
  return { span, cum, totalLen: total || computePolylineTotalLen(span.points) };
});

function projectToPolyline(x, z, meta) {
  const pts = meta.span.points;
  let bestD2 = Infinity;
  let bestDistAlong = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestDistAlong = meta.cum[i] + Math.sqrt(l2) * t;
    }
  }
  return { dist: Math.sqrt(bestD2), distAlong: bestDistAlong, totalLen: meta.totalLen };
}

// The DEM contains the railway cutting. Once the line is on piers that
// depression would drag the crossing roads 8 m below their adjoining streets.
// Fit the land between the two banks, leaving the surroundings unchanged.
const MUSASHINO_BANKS=[
  [0,-14,0],[90,-14.9,0],[210,-11.4,.008],[326,-10.96,0],[470,-12.55,-.003],
  [610,-12.7,-.002],[810,-13.7,-.004],[1037,-14.75,-.006],[1200,-16.7,-.016],
  [1350,-18.8,0],[1545,-17.8,0],[1689,-20.2,-.008],[1840,-20.8,-.005],
  [1990,-22.7,-.003],[2095,-22,0]
];
const NISHI_BANKS=[[0,7.1,.02],[65,9.2,.04],[135,11.8,.021],[174,12.55,.012],
  [245,13.08,.001],[300,12.7,-.014],[360,12,-.01]];
export function viaductGround(x,z,base){
  const nishi=x>=-2585&&x<=-2250&&z>=-1000&&z<=-660;
  if(!nishi&&(x< -1754||x> -515||z<4026||z>5824))return base;
  const meta=VIADUCT_META[nishi?1:0];
  const {dist,distAlong:t,totalLen}=projectToPolyline(x,z,meta);
  if(dist>=36)return base;
  const w=(1-smoothstep(nishi?14:19,36,dist))*smoothstep(0,58,Math.min(t,totalLen-t));
  // Follow the mild uphill grade of the Nishi arterial through the opening.
  const cross=(x+2403.7)*.654-(z+853.1)*.756;
  const bank=nishi?profile(t,NISHI_BANKS)+.052*cross*(1-smoothstep(20,56,Math.abs(t-174))):
    profile(t,MUSASHINO_BANKS);
  return base+(bank-base)*w;
}

// Soft occlusion on the land and carriageway beneath the elevated deck.
export function deckShade(x,z){
  const west=x>=-2570&&x<=-2260&&z>=-990&&z<=-665;
  if(!west&&(x< -1740||x> -530||z<4040||z>5810))return 1;
  const {dist,distAlong,totalLen}=projectToPolyline(x,z,VIADUCT_META[west?1:0]);
  return 1-.56*(1-smoothstep(3.2,8.6,dist))*smoothstep(25,72,Math.min(distAlong,totalLen-distAlong));
}

export function viaductRoadWeight(x,z){
  const d=Math.min(Math.hypot(x+2403.7,z+853.1),Math.hypot(x+1040.8,z-4854.1));
  return 1-smoothstep(45,65,d);
}

/**
 * 鉄道の独立高度を算出する。
 * 地表面DEM（surfaceGroundY）から分離し、ガード橋・高架橋・一般軌道を判定して返す。
 * @returns {{ y: number, mode: 'surface'|'underpass'|'viaduct'|'approach', clearance: number, structure: object|null }}
 */
export function getRailElevation(x, z, surfaceGroundY) {
  const surface = typeof surfaceGroundY === 'function' ? surfaceGroundY(x, z) : (surfaceGroundY || 0);

  const fromYayoi=Math.hypot(x-YAYOI.x,z-YAYOI.z);
  if(fromYayoi<21){
    const y=YAYOI_DATUM+(surface-YAYOI_DATUM)*smoothstep(13,21,fromYayoi);
    return {y,mode:'surface',clearance:y-surface,structure:null};
  }

  // 1. 掘割・アンダーパス橋梁（地表面が掘り下げられた道路上で線路高を一定に保つ）
  for (let i = 0; i < UNDERPASS_BRIDGES.length; i++) {
    const b = UNDERPASS_BRIDGES[i];
    const ux = Math.sin(b.railYaw);
    const uz = Math.cos(b.railYaw);
    const dx = x - b.x;
    const dz = z - b.z;
    const along = dx * ux + dz * uz;
    const across = -dx * uz + dz * ux;
    const absAlong = Math.abs(along);
    if (Math.abs(across) <= b.corridorHalfWidth && absAlong <= b.rampHalf) {
      const w = absAlong <= b.approachHalf
        ? 1
        : 1 - smoothstep(b.approachHalf, b.rampHalf, absAlong);
      const blendedY = surface + (b.bridgeY - surface) * w;
      const y = Math.max(surface, blendedY);
      const mode = absAlong <= b.spanHalf ? 'underpass' : 'approach';
      return { y, mode, clearance: y - surface, structure: b };
    }
  }

  // 2. 連続コンクリート高架橋（両端を滑らかなコサインランプで接続）
  let bestViaduct = null;
  for (let i = 0; i < VIADUCT_META.length; i++) {
    const meta = VIADUCT_META[i];
    const { span } = meta;
    const proj = projectToPolyline(x, z, meta);
    if (proj.dist > span.corridorHalfWidth) continue;
    const edgeDist = Math.min(proj.distAlong, proj.totalLen - proj.distAlong);
    const ramp = Math.min(1, Math.max(0, edgeDist / span.rampLen));
    const liftFactor = 0.5 - 0.5 * Math.cos(ramp * Math.PI);
    // A diverging branch leaves the corridor gradually instead of dropping
    // the full deck height at the last in-bounds vertex.
    const lift = span.liftHeight * liftFactor * (1-smoothstep(11,span.corridorHalfWidth,proj.dist));
    if (!bestViaduct || lift > bestViaduct.clearance) {
      bestViaduct = {
        y: surface + lift,
        mode: lift > 0.8 ? 'viaduct' : 'approach',
        clearance: lift,
        structure: span,
      };
    }
  }
  if (bestViaduct) return bestViaduct;

  return { y: surface, mode: 'surface', clearance: 0, structure: null };
}

/**
 * 高架橋の橋脚位置 (x, z) が交差道路から十分なクリアランスを確保しているか判定する
 */
export function isPierClearOfRoads(x, z, span, minGap = 13.0) {
  const centers = span?.roadClearanceCenters || [];
  const gapSq = minGap * minGap;
  for (let i = 0; i < centers.length; i++) {
    const cx = centers[i][0];
    const cz = centers[i][1];
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < gapSq) return false;
  }
  return true;
}

/**
 * 列車位置群と経過時刻から踏切遮断機・警報灯の状態を算出する
 */
export function computeCrossingGateState(crossing, trainPositions, elapsed = 0, detectRadius = 145) {
  const r2 = detectRadius * detectRadius;
  let active = false;
  let nearestDist = Infinity;
  if (Array.isArray(trainPositions)) {
    for (let i = 0; i < trainPositions.length; i++) {
      const p = trainPositions[i];
      if (!p) continue;
      const dx = p.x - crossing.x;
      const dz = p.z - crossing.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) {
        active = true;
        const d = Math.sqrt(d2);
        if (d < nearestDist) nearestDist = d;
      }
    }
  }
  const phase = Math.floor(Math.max(0, elapsed) * 2.0) % 2;
  return {
    active,
    targetAngle: active ? 0.0 : 1.34,
    flashLeft: active && phase === 0,
    flashRight: active && phase === 1,
    nearestDist,
  };
}
