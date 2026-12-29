import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../vendor/r188/three.module.min.js';
import { SITE, RURAL_START, world, centre, localGround, waterPlane, randomStream } from '../js/rural-site.js';
import { findNearestRoadPose, sampleCityDem } from '../js/city-roads.js';
import { paddyMirror } from '../js/rural-water.js';
import { createCountryside } from '../js/rural-landscape.js';

const read = name => JSON.parse(readFileSync(new URL('../assets/map/' + name + '.json',import.meta.url)));
const city = read('city-roads/index');

function contains([,,stage,...rings], {x,z}) {
  let inside = false;
  assert.equal(stage, 2);
  for (const ring of rings) {
    for (let i=0,j=ring.length-2; i<ring.length; j=i,i+=2) {
      const [a,b,c,d]=[ring[j],ring[j+1],ring[i],ring[i+1]];
      if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) inside=!inside;
    }
  }
  return inside;
}

test('both sides of the lane fall in the two Shimotomi wide-area blocks', () => {
  const index = read('plan/city').areas.findIndex(([code,name])=>code==='112080570' && name==='大字下富');
  const outer = read('plan/outer').filter(([town])=>town===index);
  for (const [side,id] of [[-1,7],[1,17]]) {
    const block = outer.find(([,serial])=>serial===id);
    for (let s=SITE.first;s<=SITE.last;s+=5) for(const gap of [5,40,62,125]) {
      const p=world(s,side*gap);
      assert.ok(contains(block,p), 'block '+id+' at '+s+' / '+gap);
      assert.ok(p.x>2000);
    }
  }
});

test('warp and centreline track a 5 m class 0 road clear of the main road', () => {
  function road([width,,...coords]) {
    const points=[];
    for(let i=0;i<coords.length;i+=2)points.push(coords.slice(i,i+2));
    return {width,points};
  }
  const minor = ['c2_-1','c3_-1'].flatMap(key=>read('city-roads/'+key))
    .filter(([w,cls])=>w===5 && cls===0).map(road);
  const major = city.major.map(road);
  const spawn=findNearestRoadPose(minor,RURAL_START.x,RURAL_START.z);
  assert.ok(spawn.dist<1 && Math.abs(spawn.yaw-RURAL_START.yaw)<.04);
  for(let s=SITE.first;s<=SITE.last;s++) {
    const p=world(s,centre(s));
    assert.ok(findNearestRoadPose(minor,p.x,p.z).dist<.5);
    if (s%10===0 || s===SITE.last) assert.ok(findNearestRoadPose(major,p.x,p.z).dist>45);
  }
});

test('tea and rice swap sides, with no plot overlap or roadside trees in the lane', () => {
  const plots=[...SITE.rice,...SITE.tea];
  for(const side of [-1,1]) {
    let prev=SITE.first;
    for(const [a,b] of plots.filter(p=>p[2]===side).sort(([x],[y])=>x-y)) {
      assert.ok(a>=prev && b>a && b<=SITE.last);
      prev=b;
    }
    for(const list of [SITE.rice,SITE.tea])assert.ok(list.some(p=>p[2]===side));
  }
  for(const [s,t] of SITE.trees)assert.ok(Math.abs(t-centre(s))>3.2);
  const [s,t]=SITE.mill;
  const [, ,side,depth]=SITE.rice.find(([a,b,k])=>s>a && s<b && k*t>0);
  assert.ok(side*t>depth+5);
});

test('all five paddy surfaces stay above the field floor and below the dikes on the actual DEM', () => {
  const h=localGround((x,z)=>sampleCityDem(city.dem,x,z));
  const plane=waterPlane(h);
  for(const [a,b,side,outer] of SITE.rice) {
    for(let s=a;s<=b;s++)for(let i=4;i<=outer;i++) {
      const t=side*i;
      const height=plane.level(s,t)-h(s,t);
      assert.ok(height>-.154 && height<0, 'height '+height+' at '+s+','+t);
    }
  }
});

test('site transforms and deterministic planting can be reused away from Shimotomi', () => {
  const other={...SITE,x:10,z:30,yaw:0,axis:[[-25,1],[25,-1]]};
  assert.deepEqual(world(3,4,other),{x:6,z:33});
  assert.equal(centre(0,other),0);
  assert.equal(localGround((x,z)=>x+z,other)(3,4),39);
  const a=randomStream(SITE.seed), b=randomStream(SITE.seed);
  for(let i=0;i<200;i++)assert.equal(a(),b());
});

test('a distant site or a pending city DEM never generates a landscape', () => {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera();
  let calls=0;
  const view=createCountryside(scene,{getCityRoads(){calls++;return {isReady:()=>false};}});
  view.update(.02,camera,null,'noon');
  assert.equal(calls,0);
  camera.position.set(SITE.x,1,SITE.z);
  view.update(.02,camera,null,'noon');
  assert.equal(calls,1);
  assert.equal(scene.children.length,0);
  view.dispose();
});

test('the paddy reflection uses a single target, skips rear views and restores the renderer on errors', () => {
  const root=new T.Group(), camera=new T.PerspectiveCamera(60,1.5,.1,400);
  const water=new T.Mesh(new T.PlaneGeometry(6,6));
  root.add(water);
  camera.position.y=2;
  const reflection=paddyMirror(new T.Scene(),root,[],waterPlane(()=>0));
  const main={};
  let current=main, calls=0, released=0;
  const renderer={
    getRenderTarget:()=>current, setRenderTarget:target=>{current=target;},
    render(scene,cam) {
      calls++;
      assert.ok(cam.position.y<0);
      assert.ok(current.isWebGLRenderTarget);
      current.addEventListener('dispose',()=>released++);
      throw new Error('interrupted draw');
    },
  };
  const draw=()=>reflection.draw(renderer,camera,water,'noon',0);
  water.position.z=25;
  draw();
  assert.equal(calls,0);
  water.position.z=-25;
  assert.throws(draw,/interrupted draw/);
  assert.equal(current,main);
  assert.equal(calls,1);
  reflection.dispose();
  assert.equal(released,1);
  reflection.material.dispose();
  water.geometry.dispose();
  water.material.dispose();
});
