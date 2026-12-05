import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { DAY_CYCLE_SEC, evaluateDayNight } from '../js/day_night.mjs';
import { buildFrontierMap, highwayDistance } from '../js/frontier_map.mjs';
import { attachScenery } from '../js/scenery.mjs';
import { buildBoundaryRiver, createSkyWater, frontierRiver, riverBankDetails, waterwayExclusion } from '../js/sky_water.mjs';
import { planRoadProps } from '../js/road_props.mjs';

const clock = (h) => evaluateDayNight((h-8)*15);
const close = (a,b,tolerance = 1e-9) => assert.ok(Math.abs(a-b) <= tolerance, `${a} != ${b}`);
const map = () => buildFrontierMap(mapBuilder);
const skyName = 'Painted mountain pass';
const waterName = 'Boundary River · pond and lakes';
const stoneName = 'Boundary River shore stones';
const reedName = 'Boundary River shore reeds';

test('celestial extension leaves the legacy clock, HUD and renderer fields unchanged', () => {
  const dn = clock(18.25);
  assert.deepEqual([dn.hour,dn.clockText,dn.phase,dn.phaseLabel,dn.icon,dn.night,dn.sunset],
    [18.25,'18:15','sunset','夕','🌇',.5,1]);
  assert.deepEqual(Object.keys(dn.todPeriod), [
    'night','sunset','moon','lamps','fog','near','far','sun','sunI','off','hemiSky','hemiGround','hemiI','env','sky','disk','boost',
  ]);
  assert.equal(dn.todPeriod.fog,0xd98758);
  assert.deepEqual(evaluateDayNight(NaN),evaluateDayNight(0));
  assert.deepEqual(evaluateDayNight(DAY_CYCLE_SEC),evaluateDayNight(0));
  assert.deepEqual(evaluateDayNight(-DAY_CYCLE_SEC),evaluateDayNight(0));
});

test('sun and moon are continuous unit vectors through midnight and the six-minute wrap', () => {
  for (let h=0; h<24; h+=1/60) {
    const cur = clock(h), next = clock(h+1/60);
    for (const key of ['sunDir','moonDir']) {
      close(Math.hypot(...cur[key]),1);
      assert.ok(Math.hypot(...cur[key].map((v,i)=>v-next[key][i])) < .01);
    }
    for (const key of ['twilight','dawn','dusk','aurora']) {
      assert.ok(cur[key]>=0 && cur[key]<=1);
      assert.ok(Math.abs(cur[key]-next[key]) < .06);
    }
  }
  assert.ok(clock(5.75).sunDir[0]>.8 && clock(18.58).sunDir[0]<-.8);
  assert.ok(clock(12).sunDir[1]>.70 && clock(23).sunDir[1]<-.65);
  assert.ok(clock(18.58).moonDir[1]>0 && clock(23).moonDir[2]<-.8);
  assert.ok(clock(5).sunDir[1] < clock(6).sunDir[1] && clock(6).sunDir[1] < clock(7).sunDir[1]);
  assert.ok(clock(17).sunDir[1] > clock(18).sunDir[1] && clock(18).sunDir[1] > clock(19).sunDir[1]);
  assert.ok(clock(20).moonDir[1] < clock(22).moonDir[1] && clock(22).moonDir[1] < clock(23).moonDir[1]);
  assert.ok(clock(23).moonDir[1] > clock(0).moonDir[1] && clock(0).moonDir[1] > clock(1).moonDir[1]);
});

test('dawn, dusk and polar lights fade in separate windows', () => {
  assert.ok(clock(5.75).dawn>.9 && clock(5.75).dusk===0);
  assert.ok(clock(18+35/60).dusk>.6 && clock(18+35/60).dawn===0);
  for (const h of [0,12,23]) assert.equal(clock(h).twilight,0);
  for (const h of [3.5,5.75,12,18+35/60,20.5]) assert.equal(clock(h).aurora,0);
  assert.ok(clock(21).aurora < clock(22).aurora && clock(22).aurora < clock(23).aurora);
  assert.ok(clock(23).aurora>.9 && clock(0).aurora===1);
  assert.ok(clock(1).aurora > clock(2).aurora && clock(2).aurora > clock(3).aurora);
  for (const h of [4.5,5.25,5.75,17.75,18.58,19.25]) {
    const state = clock(h);
    close(state.dusk+state.dawn,state.twilight);
  }
});

// Separating axis test in XZ: checks the triangulated strip against whole
// boxes (including non-solid scenery/road slabs), not just its centreline.
function hitsBox(points, b) {
  const axes = [[1,0],[0,1],...points.map(([x,z],i)=>{
    const [u,v]=points[(i+1)%points.length]; return [z-v,u-x];
  })];
  const corners = [[b.minX,b.minZ],[b.maxX,b.minZ],[b.minX,b.maxZ],[b.maxX,b.maxZ]];
  return axes.every(([dx,dz])=>{
    const a=points.map(([x,z])=>dx*x+dz*z), c=corners.map(([x,z])=>dx*x+dz*z);
    return Math.min(...a)<Math.max(...c) && Math.min(...c)<Math.max(...a);
  });
}

test('the connected river strip clears all 1360 boxes, highways and the two roadside landmarks', () => {
  const m = map(), lake = m.lakes.find(w=>w.id==='south_lake'), river = buildBoundaryRiver(m.pond,lake);
  const boxes = JSON.stringify(m.boxes);
  assert.ok(m.boxes.length > 900 && m.boxes.length <= 1400);
  assert.equal(m.ruins.length,4);
  assert.equal(m.roadsideLandmarks.length,2);
  assert.equal(river.source.w,m.pond);
  assert.equal(river.sink.w,lake);
  assert.ok(river.sections.at(-1).distance > 130);
  for (let i=1;i<river.sections.length;i++) {
    const a=river.sections[i-1], b=river.sections[i];
    assert.ok(b.distance>a.distance);
    for (const point of [a.left,a.right,b.left,b.right]) {
      assert.ok(highwayDistance(m.highways,...point)>m.highways[0].width*.5+4);
    }
    for (const tri of [[a.left,a.right,b.left],[a.right,b.right,b.left]]) {
      const [xs,zs] = [tri.map(p=>p[0]),tri.map(p=>p[1])];
      for (const box of m.boxes) {
        if (box.maxX < Math.min(...xs) || box.minX > Math.max(...xs) || box.maxZ < Math.min(...zs) || box.minZ > Math.max(...zs)) continue;
        assert.ok(!hitsBox(tri,box),`river section ${i} intersects ${box.mat}`);
      }
    }
  }
  assert.equal(JSON.stringify(m.boxes),boxes);
});

test('the water batch is front-facing, watertight at the mouths, and shallow enough to walk through', () => {
  const m=map(), root=new T.Group(), river=buildBoundaryRiver(m.pond,m.lakes[0]);
  const art=createSkyWater(T,root,{pond:m.pond,lakes:m.lakes,river});
  const { geometry }=root.getObjectByName(waterName);
  const pos=geometry.getAttribute('position'), channel=geometry.getAttribute('channel'), index=geometry.index.array;
  const seam=new Map();
  const first=0, last=(river.sections.length-1)*9;
  for (let j=0;j<8;j++) for (const row of [first,last]) seam.set(`${row+j}:${row+j+1}`,0);
  for (let j=0;j<pos.count;j++) close(pos.getY(j),.033,1e-7);
  for (let i=0;i<index.length;i+=3) {
    const [a,b,c]=[index[i],index[i+1],index[i+2]];
    const x = pos.getX(b)-pos.getX(a), z=pos.getZ(b)-pos.getZ(a);
    const u = pos.getX(c)-pos.getX(a), v=pos.getZ(c)-pos.getZ(a);
    assert.ok(z*u-x*v>0,`triangle ${i/3} has flipped`);
    for (const [p,q] of [[a,b],[b,c],[c,a]]) {
      const key=`${Math.min(p,q)}:${Math.max(p,q)}`;
      if (seam.has(key)) seam.set(key,seam.get(key)+1);
    }
  }
  for (const count of seam.values()) assert.equal(count,2);
  close(channel.getX(0),0);
  assert.ok(channel.getX(4)>.5);
  art.dispose();
});

test('sky and water share one set of live atmosphere parameters, including scene fog', () => {
  const m=map(), root=new T.Group();
  const art=createSkyWater(T,root,{pond:m.pond,lakes:m.lakes,river:buildBoundaryRiver(m.pond,m.lakes[0])});
  assert.equal(root.children.length,2);
  const u=root.getObjectByName(skyName).material.uniforms;
  assert.equal(root.getObjectByName(waterName).material.uniforms,u);
  const state=clock(23), fog=new T.Fog(0x161f30,6,30);
  art.update(.5,state,fog);
  assert.deepEqual(u.uSun.value.toArray(),state.sunDir);
  assert.deepEqual(u.uMoon.value.toArray(),state.moonDir);
  assert.equal(u.uAurora.value,state.aurora);
  assert.ok(u.uFog.value.equals(fog.color));
  assert.deepEqual(u.uFogRange.value.toArray(),[6,30]);
  assert.equal(u.uTime.value,.5);
  art.dispose(); art.update(1,clock(12),fog);
  assert.equal(u.uTime.value,.5);
});

test('bank dressing is deterministic and honors scenery exclusions', () => {
  const m=map(), river=buildBoundaryRiver(m.pond,m.lakes[0]);
  const gather=()=>{
    const out=[];
    riverBankDetails(river,p=>out.push(p),(x,z,r)=>x+r>96);
    return out;
  };
  const bank=gather();
  assert.deepEqual(gather(),bank);
  assert.ok(bank.some(p=>p.kind==='reed')&&bank.some(p=>p.kind==='rock'));
  assert.ok(bank.every(p=>p.x<96));
});

test('scattered road props leave the new water corridor and existing basins clear', () => {
  const m=map(), water=waterwayExclusion(m.pond,m.lakes,frontierRiver(m));
  assert.equal(water(m.pond.x,m.pond.z),true);
  assert.equal(water(85,65),true);
  assert.equal(water(90,31),false);
  const props=planRoadProps(m);
  assert.ok(props.length>40);
  for (const p of props) assert.ok(!water(p.x,p.z,Math.hypot(p.shadow.w,p.shadow.d)*.5),`${p.kind} placed in the water`);
});

test('Frontier adds no collider or extra sky/night passes and releases the new render resources once', () => {
  const m=map(), before=JSON.stringify(m.boxes), scene=new T.Scene(), host=new T.Group();
  scene.fog=new T.Fog(0xaabbcc,65,240); scene.add(host);
  const art=attachScenery(scene,T,{map:m});
  const features=[skyName,waterName,stoneName,reedName].map(n=>scene.getObjectByName(n));
  assert.ok(features.every(m=>m?.isMesh));
  assert.ok(features.reduce((calls,m)=>calls+Math.max(1,m.geometry.groups.length)* (m.material.side===T.DoubleSide && m.material.transparent ? 2 : 1),0)<=4);
  assert.ok(features[2].isInstancedMesh && features[3].isInstancedMesh);
  const disposals=new Map();
  for (const o of features) for (const resource of [o.geometry,o.material,...(o.isInstancedMesh?[o]:[])]) {
    if (disposals.has(resource)) continue;
    disposals.set(resource,0);
    resource.addEventListener('dispose',()=>disposals.set(resource,disposals.get(resource)+1));
  }
  art.update(1/60,clock(23));
  art.dispose(); art.dispose();
  assert.deepEqual(scene.children,[host]);
  assert.ok([...disposals.values()].every(n=>n===1));
  assert.equal(JSON.stringify(m.boxes),before);
});
