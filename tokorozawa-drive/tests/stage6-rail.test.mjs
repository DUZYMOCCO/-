import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  YURAKU_NO_SATO_ZONE,
  isInReservedZone,
  intersectsReservedZone,
  segmentHitsReservedZone,
} from '../js/reserved-zones.js';
import {
  UNDERPASS_BRIDGES,
  VIADUCT_SPANS,
  LEVEL_CROSSINGS,
  STAGE6_GUARD_SPAWN,
  getRailElevation,
  needsShinGuardRoadDetail,
  tessellateGuardSurface,
  viaductGround, yayoiDriveHeight, shinGuardDriveHeight,
  shinGuardTerrainUndercut,
  isPierClearOfRoads,
  computeCrossingGateState,
} from '../js/railway-grade.js';
import { generateRoadsideLayout } from '../js/roadside-scenery.js';
import { underpassChaseY } from '../js/scene-controller.js';
import { SITE } from '../js/rural-site.js';

const MAP_DIR = path.resolve('assets/map');
const T5_DIR = path.join(MAP_DIR, 'terrain-5m');

function load5m(key) {
  const buf = fs.readFileSync(path.join(T5_DIR, `t${key}.bin`));
  return new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const t5Cells = new Map();
function sample5m(x, z) {
  const gx = Math.floor(x / 1000);
  const gz = Math.floor(z / 1000);
  const key = `${gx}_${gz}`;
  if (!t5Cells.has(key)) {
    const p = path.join(T5_DIR, `t${key}.bin`);
    t5Cells.set(key, fs.existsSync(p) ? load5m(key) : null);
  }
  const arr = t5Cells.get(key);
  if (!arr) return 0;
  const fx = Math.max(0, Math.min(200, (x - gx * 1000) / 5));
  const fz = Math.max(0, Math.min(200, (z - gz * 1000) / 5));
  const ix = Math.min(199, Math.floor(fx));
  const iz = Math.min(199, Math.floor(fz));
  const tx = fx - ix;
  const tz = fz - iz;
  const n = 201;
  const h00 = arr[iz * n + ix] * 0.01;
  const h10 = arr[iz * n + ix + 1] * 0.01;
  const h01 = arr[(iz + 1) * n + ix] * 0.01;
  const h11 = arr[(iz + 1) * n + ix + 1] * 0.01;
  return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
}

test('Yuraku-no-Sato reserved zone encloses block 0570-072 and stays clear of Shimotomi SITE', () => {
  assert.equal(isInReservedZone(2079.7, 598.3), true);
  assert.equal(isInReservedZone(SITE.x, SITE.z, 200), false);
  const city = JSON.parse(fs.readFileSync(path.join(MAP_DIR, 'plan/city.json'), 'utf8'));
  const outer = JSON.parse(fs.readFileSync(path.join(MAP_DIR, 'plan/outer.json'), 'utf8'));
  const ti = city.areas.findIndex(([code]) => code === '112080570');
  const block = outer.find(([t, serial]) => t === ti && serial === 72);
  assert.ok(block, '0570-072 must exist in outer.json');
  const ring = block[3];
  for (let i = 0; i < ring.length; i += 2) {
    assert.equal(
      isInReservedZone(ring[i], ring[i + 1]),
      true,
      `0570-072 vertex (${ring[i]}, ${ring[i + 1]}) must be protected`
    );
  }
  assert.equal(intersectsReservedZone(1900, 1980, 500, 600), true);
  assert.equal(intersectsReservedZone(2800, 3200, -400, -50), false);
  assert.equal(segmentHitsReservedZone(1900, 600, 2600, 600), true);
  assert.equal(segmentHitsReservedZone(2800, -200, 3100, -200), false);
});

test('generateRoadsideLayout places zero props inside Yuraku-no-Sato reserved zone', () => {
  const major = [
    { width: 8, cls: 1, points: [[2081, 317], [2064, 478], [2035, 603], [2009, 694]] },
  ];
  const layout = generateRoadsideLayout(2, 0, major, [], () => 0);
  const all = [
    ...layout.guardrails,
    ...layout.delineators,
    ...layout.lamps,
    ...layout.pines,
    ...layout.broadleaves,
  ];
  for (const item of all) {
    assert.equal(
      isInReservedZone(item.x, item.z, 19),
      false,
      `Unexpected roadside prop at (${item.x.toFixed(1)}, ${item.z.toFixed(1)}) inside Yuraku-no-Sato`
    );
  }
  assert.ok(YURAKU_NO_SATO_ZONE.bounds.minX <= 1945 && YURAKU_NO_SATO_ZONE.bounds.maxX >= 2510);
});

test('all 6 underpass bridges maintain safe clearance over depressed 5m DEM roads', () => {
  assert.equal(UNDERPASS_BRIDGES.length, 6);
  for (const b of UNDERPASS_BRIDGES) {
    const roadY = sample5m(b.x, b.z);
    const ev = getRailElevation(b.x, b.z, sample5m);
    assert.equal(ev.mode, 'underpass');
    const minRailClear = b.girderDepth <= 1.1 ? 3.5 : 4.4;
    const minBeamClear = b.girderDepth <= 1.1 ? 2.5 : 3.3;
    assert.ok(
      ev.y - roadY >= minRailClear,
      `${b.id}: rail-to-road clearance ${ev.y - roadY} must be >= ${minRailClear}m`
    );
    const girderBottomClear = ev.y - b.girderDepth - roadY;
    assert.ok(
      girderBottomClear >= minBeamClear,
      `${b.id}: girder bottom clearance ${girderBottomClear} must allow cars cleanly`
    );

    // Rail grade along the actual bridge + ramp span (|d| <= spanHalf + 18) stays smooth (< 4.5%)
    const ux = Math.sin(b.railYaw);
    const uz = Math.cos(b.railYaw);
    const spanCheck = Math.min(40, b.approachHalf + 10);
    let maxGrade = 0;
    let prev = getRailElevation(b.x - ux * spanCheck, b.z - uz * spanCheck, sample5m).y;
    for (let d = -spanCheck + 5; d <= spanCheck; d += 5) {
      const cur = getRailElevation(b.x + ux * d, b.z + uz * d, sample5m).y;
      maxGrade = Math.max(maxGrade, Math.abs(cur - prev) / 5);
      prev = cur;
    }
    assert.ok(maxGrade < 0.045, `${b.id}: rail grade ${(maxGrade * 100).toFixed(2)}% too steep`);
  }
  assert.ok(Number.isFinite(STAGE6_GUARD_SPAWN.x) && Number.isFinite(STAGE6_GUARD_SPAWN.z));
});

test('Stage 6 viaduct spans elevate smoothly and keep piers clear of road crossings', () => {
  for (const span of VIADUCT_SPANS) {
    const mid = span.points[Math.floor(span.points.length / 2)];
    const ev = getRailElevation(mid[0], mid[1], () => 10.0);
    assert.equal(ev.mode, 'viaduct');
    assert.ok(ev.clearance >= span.liftHeight - 0.15, `${span.id}: clearance=${ev.clearance}`);
    // Ends blend back smoothly to surface
    const end = span.points[0];
    const endEv = getRailElevation(end[0], end[1], () => 10.0);
    assert.ok(endEv.clearance < 0.05, `${span.id}: end must meet surface cleanly`);

    for (const [rx, rz] of span.roadClearanceCenters) {
      assert.equal(isPierClearOfRoads(rx, rz, span, 13.0), false);
      assert.equal(isPierClearOfRoads(rx + 25, rz, span, 13.0), true);
    }
  }
});

test('level crossing gates lower and alternate red warning lamps when trains approach', () => {
  assert.ok(LEVEL_CROSSINGS.length >= 6);
  const c = LEVEL_CROSSINGS[0];
  const idle = computeCrossingGateState(c, [{ x: c.x + 300, z: c.z }], 0.25);
  assert.equal(idle.active, false);
  assert.ok(idle.targetAngle > 1.2);
  assert.equal(idle.flashLeft, false);
  assert.equal(idle.flashRight, false);

  const app0 = computeCrossingGateState(c, [{ x: c.x + 90, z: c.z }], 0.1);
  const app1 = computeCrossingGateState(c, [{ x: c.x + 90, z: c.z }], 0.6);
  assert.equal(app0.active, true);
  assert.equal(app0.targetAngle, 0.0);
  assert.equal(app0.flashLeft, true);
  assert.equal(app0.flashRight, false);
  assert.equal(app1.flashLeft, false);
  assert.equal(app1.flashRight, true);
});

test('Shin-Tokorozawa guard road splits wide quads over the 5m DEM trench', () => {
  const b=UNDERPASS_BRIDGES[0];
  const sin=Math.sin(b.roadYaw),cos=Math.cos(b.roadYaw);
  const point=(along,side)=>[b.x+sin*along-cos*side,b.z+cos*along+sin*side];
  const sample=(x,z)=>sample5m(x,z)+.045;
  const a=point(17,-3.9),c=point(23,3.9);
  assert.ok(needsShinGuardRoadDetail(...a,...c));
  assert.equal(needsShinGuardRoadDetail(2000,2000,2016,2012),false);
  const quads=[];
  const rim=[a,point(17,3.9),c,point(23,-3.9)];
  tessellateGuardSurface(...rim,sample,(...corners)=>quads.push(corners));
  const mid=point(20,0);
  function height(corners){
    for(const [a,b,c] of [[corners[0],corners[1],corners[2]],[corners[0],corners[2],corners[3]]]){
      const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
      const u=((b[2]-c[2])*(mid[0]-c[0])+(c[0]-b[0])*(mid[1]-c[2]))/den;
      const v=((c[2]-a[2])*(mid[0]-c[0])+(a[0]-c[0])*(mid[1]-c[2]))/den;
      const w=1-u-v;
      if(Math.min(u,v,w)>-1e-8)return a[1]*u+b[1]*v+c[1]*w;
    }
  }
  assert.ok(height(rim.map(([x,z])=>[x,sample(x,z),z]))-sample(...mid)>1);
  const result=quads.find(q=>height(q)!==undefined);
  assert.ok(result);
  assert.ok(Math.abs(height(result)-sample(...mid))<.1);
});

test('the Shin guard blends the 5m DEM banks into a continuous road grade only inside the trench', () => {
  const b=UNDERPASS_BRIDGES[0];
  const sin=Math.sin(b.roadYaw),cos=Math.cos(b.roadYaw);
  const point=(along,side)=>[b.x+sin*along-cos*side,b.z+cos*along+sin*side];
  const h=(s,d)=>{const [x,z]=point(s,d);return shinGuardDriveHeight(x,z,sample5m(x,z),sample5m);};
  for(let s=-35;s<=35;s+=.5){
    assert.ok(Math.abs(h(s,3.9)-h(s,0))<.052);
    assert.ok(Math.abs(h(s+.5,0)-h(s,0))<.08);
    const [x,z]=point(s,0);
    assert.ok(shinGuardTerrainUndercut(x,z)>=1.18);
  }
  assert.equal(h(0,17),sample5m(...point(0,17)));
  // Both approaches are still cut into the banks 70 m from the bridge.
  for(const s of [-215,202])assert.equal(h(s,0),sample5m(...point(s,0)));
  for(let s=-162;s<160;s+=.5){
    const a=h(s,0),b=h(s+.5,0),c=h(s+1,0);
    assert.ok(Math.abs(b-a)<.031,'longitudinal grade at '+s);
    assert.ok(Math.abs(h(s,2.6)-h(s,-2.6))<.054,'crossfall at '+s);
    assert.ok(Math.abs(a-2*b+c)<.002,'abrupt pitch change at '+s);
  }
});

test('roads cross viaducts at a continuous grade and the Nishi line follows the GSI rail',()=>{
  const ground=(x,z)=>viaductGround(x,z,sample5m(x,z));
  for(const [x,z,dx,dz] of [[-1040.8,4854.1,.84,-.54],[-2403.7,-853.1,.654,-.756]]){
    for(const d of [-2,0,2])for(let i=-30;i<=30;i+=.5){
      const y=t=>ground(x+dx*t-dz*d,z+dz*t+dx*d);
      assert.ok(Math.abs(y(i+.5)-y(i))<.05,'step at '+[x,z,i,d]);
    }
    assert.ok(getRailElevation(x,z,ground).clearance>=5.8);
  }
  for(const [x,z] of [[-2446.1,-896.5],[-2391.8,-838.9],[-2346.3,-776.5]]){
    assert.ok(getRailElevation(x,z,ground).clearance>3);
  }
  assert.equal(viaductGround(0,0,17),17);
});

test('Yayoi rail heads and the tyre plane coincide throughout the skew crossing',()=>{
  const c=LEVEL_CROSSINGS.find(c=>c.id==='yayoi_local');
  const u=Math.sin(c.roadYaw),v=Math.cos(c.roadYaw);
  for(let s=-9;s<=9;s+=.25)for(const d of [-1.7,0,1.7]){
    const x=c.x+u*s-v*d,z=c.z+v*s+u*d;
    const h=(a,b)=>yayoiDriveHeight(a,b,sample5m(a,b));
    assert.ok(Math.abs(h(x,z)+.02-getRailElevation(x,z,h).y-.30)<1e-6);
  }
  assert.equal(yayoiDriveHeight(c.x+30,c.z,8),8);
});

test('underpass chase stays below the deck only when tracking the lower road',()=>{
  const b=UNDERPASS_BRIDGES[0], ceiling=b.bridgeY-b.girderDepth-.35;
  assert.equal(underpassChaseY(b.x,b.z,b.bridgeY,-3),ceiling);
  assert.equal(underpassChaseY(b.x,b.z,4,b.bridgeY),4);
  assert.equal(underpassChaseY(b.x+100,b.z,4,-3),4);
});
