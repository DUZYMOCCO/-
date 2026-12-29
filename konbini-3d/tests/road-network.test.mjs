import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRoadNetwork,blendElevation,streetBuildings,footprintStrips,roadAttitude} from '../js/road-network.js';
import {frontageBounds,avenueSpots} from '../js/avenue.js';
import {SHOP_POLES,EXTERIOR_COLLIDERS,setTownColliders,clearTownColliders,queryTownColliders} from '../js/store-layout.js?v=27';
import {sedan,sweepBox} from '../js/drive.js?v=27';
import {KonbiniActionGame} from '../js/engine.js';
import {createDriver} from '../scripts/road_driver.mjs';
const asset=path=>JSON.parse(readFileSync(new URL('../assets/'+path,import.meta.url)));
const gsi=asset('map/mihara_1km.json');
const patch=asset('avenue/clearance.json');
const net=createRoadNetwork(gsi);

function colliders(legacy=false){
  const boxes=[];
  for(const [b,i] of streetBuildings(gsi.b,legacy?{}:patch)){
    const points=[];
    for(let j=2;j<b.length;j+=2)points.push([b[j]*.1,b[j+1]*.1]);
    const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
    const box={minX:Math.min(...x),maxX:Math.max(...x),minZ:Math.min(...z),maxZ:Math.max(...z),bldId:'bld_'+i};
    const parts=frontageBounds(points,box);
    boxes.push(...(legacy||parts.length>1?parts:footprintStrips(points,box,net)));
  }
  return boxes;
}

test('Roads use actual junctions and retain the shop side street without editing source records',()=>{
  assert.deepEqual(net.school,[109,83.4]);
  assert.deepEqual(gsi.r[395].slice(2,4),[550,186]);
  assert.deepEqual(net.roads.find(r=>r.id===395).points[0],[64.7,18.7]);
  assert.equal(net.nearest(11.8,1,0).width,4.6);
  assert.ok(net.covers(11.6,10));
  for(const [x,z] of [[11.4,14.6],[108.5,15.2],[206.2,14.4],[395.6,11.9]])assert.ok(net.branch(x,z,1,0));
  assert.equal(net.branch(318,12.9,1,0),false);
  assert.equal(net.loops.length,2);
  for(const path of net.loops){
    assert.deepEqual(path[0],path.at(-1));
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i-1],[a,b]=path[i];
      for(let k=0;k<100;k++)assert.ok(net.covers(x+(a-x)*k/100,z+(b-z)*k/100,-1.8));
    }
  }
});

test('A concave building preserves its courtyard and all collision strips reference the same owner',()=>{
  const box={minX:0,maxX:10,minZ:0,maxZ:10,bldId:'courtyard'};
  const pieces=footprintStrips([[0,0],[10,0],[10,10],[8,10],[8,2],[2,2],[2,10],[0,10]],box);
  assert.ok(pieces.every(p=>p.bldId===box.bldId));
  const blocked=x=>pieces.some(b=>sweepBox({x,z:6,...sedan,yaw:0},b,0,0));
  assert.ok(blocked(1)&&blocked(9)&&!blocked(5));
  const buildings=streetBuildings(gsi.b,patch);
  assert.equal(new Set(buildings.map(([,i])=>String(i))).size,buildings.length);
  assert.ok(gsi.b.every((b,i)=>!patch[i]||patch[i].length));
});

test('Vehicle clearance along baked roads at 2 m intervals, before and after the footprint correction',t=>{
  const rows={};
  for(const legacy of [true,false]){
    setTownColliders(colliders(legacy));
    try{
      for(const {points,width} of net.roads)for(let i=1;i<points.length;i++){
        const [a,b]=points[i-1],[u,v]=points[i];
        const len=Math.hypot(u-a,v-b),yaw=Math.atan2(u-a,v-b);
        for(let j=1;j<len;j+=2){
          const car={...sedan,x:a+(u-a)*j/len,z:b+(v-b)*j/len,yaw};
          if(Math.max(Math.abs(car.x),Math.abs(car.z))>480)continue;
          const row=rows[width]??={samples:0,before:0,after:0};
          if(legacy)row.samples++;
          if(queryTownColliders(car.x,car.z,4).some(b=>sweepBox(car,b,0,0)))
            row[legacy?'before':'after']++;
        }
      }
    }finally{clearTownColliders();}
  }
  t.diagnostic(JSON.stringify(rows));
  assert.ok(rows[4.6].samples>6500 && rows[4.6].after<=2);
  assert.equal(rows[7.8].after+rows[15].after,0);
  assert.ok(rows[2.8].after<=10);
});

for(const [i,path] of net.loops.entries()){
  test('Circuit '+(i+1)+' completes via normal steering and throttle without breaking any building',()=>{
    const g=new KonbiniActionGame();
    g.startSpectate();g.setTravelMode('drive');
    setTownColliders(colliders());
    try{
      const cmd=createDriver(path);
      let meters=0,finished=false;
      for(let k=0;k<3500;k++){
        const {x,z}=g.player,d=cmd(g.player);
        if(d.done){finished=true;break;}
        assert.ok(d.miss<.35);
        // A turn may share the two road ribbons. Test all four tyre positions
        // against the union, not a shrunken radius on just one of the roads.
        const s=Math.sin(g.player.carYaw),c=Math.cos(g.player.carYaw);
        for(const a of [-1.32,1.32])for(const b of [-.76,.76]){
          assert.ok(net.covers(x+a*s+b*c,z+a*c-b*s));
        }
        g.movePlayer(d.throttle,d.steer,.05);g.step(.05);
        meters+=Math.hypot(g.player.x-x,g.player.z-z);
      }
      assert.ok(finished && meters>(i?1000:630));
      assert.equal(g.player.damage.serial,0);
      assert.equal(g.destroyedBuildings,0);
    }finally{clearTownColliders();}
  });
}

test('Wheel grades and the 1 km / 4 km transition are continuous, with no spurious hook at the clipped road end',()=>{
  const road=net.roads.find(r=>r.id===368);
  const outer=asset('avenue/arteries.json').r.find(r=>r[2]===455 && r[3]===15 && r[4]===584);
  const z=outer[3]+(outer[5]-outer[3])*(510-outer[2])/(outer[4]-outer[2]);
  assert.ok(Math.abs(road.points.at(-1)[1]-z)<1e-6);
  const sample=x=>blendElevation(x,0,()=>2,()=>-1);
  assert.equal(sample(500),2);assert.equal(sample(580),-1);
  for(let x=499;x<581;x+=.5)assert.ok(Math.abs(sample(x+.5)-sample(x))<.03);
  const g=roadAttitude(4,3,0,(x,z)=>x*.05+z*.1);
  assert.ok(Math.abs(g.y-.5)<1e-6 && Math.abs(g.pitch+Math.atan(.1))<1e-6 && Math.abs(g.roll-Math.atan(.05))<1e-6);
});

test('the road, its turns and the shop lane all exclude planting and solid bollards',()=>{
  const roads=createRoadNetwork(gsi);
  // Conflicts reproduced in 4.6.1, and one on the shoulder in 4.7.0.
  for(const [x,z] of [[-16.08,18.37],[-18.08,21.58],[10.2,6.2],[115.86,23.67],[142,95],[9.02,11.5]]){
    assert.equal(roads.canPlant(x,z),false);
  }
  for(const [x,z,,lot] of avenueSpots([],384))if(lot)assert.ok(roads.canPlant(x,z));
  for(const [x,z] of SHOP_POLES)assert.equal(roads.covers(x,z,.25),false);
  const hedge=EXTERIOR_COLLIDERS.find(b=>b.id==='ext_hedge_right');
  for(const z of [hedge.minZ,hedge.maxZ])assert.ok(!roads.covers(hedge.maxX,z,.15));
  const bare=createRoadNetwork({r:[],landmarks:[]});
  const q=Math.SQRT1_2;
  bare.reserveApron(23.8,-.1,q,q,1.2,2);
  assert.equal(bare.canPlant(24.5,.6),false);
  assert.equal(bare.canPlant(25.1,-1.4),false);
  assert.equal(bare.canPlant(27,3),true);
});
