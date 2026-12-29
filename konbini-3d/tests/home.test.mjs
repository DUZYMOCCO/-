import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {KonbiniActionGame} from '../js/engine.js';
import {COMMUTE_SECONDS, HOME, HOME_GATE, HOME_LOTS, HOME_PARK, WINGS, court, homeShot} from '../js/home-plan.js';
import {residenceBounds,residenceTrees} from '../js/home-residence.js';
import {
  APARTMENT_SPAWN,
  APARTMENT_BALCONY_POINT,
  apartmentLocalToWorld,
  worldToApartmentLocal,
  resolveApartmentCollision,
  getApartmentRoomLabel,
} from '../js/home-apartment.js';
import {EXTERIOR_COLLIDERS} from '../js/store-layout.js';
import {sweepBox,sedan} from '../js/drive.js';
import {createRoadNetwork} from '../js/road-network.js';

for (const path of ['clear','early','tenth']){
  test(path+' shift arrives at the same gate with and without skip',()=>{
    for (const skip of [true,false]) {
      const g=new KonbiniActionGame();
      g.start();
      if(path==='early'){
        Object.assign(g.player,{x:0,z:4.6});
      }else{
        if(path==='tenth')g.day=10;
        g.timeLeft=.01;
        g.step(.04);
      }
      if(path!=='tenth')assert.equal(g.goHome(),true);
      assert.equal(g.phase,'commute_home');
      assert.equal(g.goHome(),false);
      const events=g.drainEvents();
      assert.equal(events.filter(e=>e.type==='commuteHome').length,1);
      assert.equal(events.filter(e=>e.type==='clear'||e.creditClear).length,path==='early'?0:1);
      if(skip)g.skipCommute();
      else for(let i=0;i<=COMMUTE_SECONDS*25;i++)g.step(.04);
      assert.equal(g.phase,'commute_done');
      assert.equal(g.commuteTimer,COMMUTE_SECONDS);
      assert.equal(g.commuteEarly,path==='early');
      assert.equal(g.skipCommute(),false);
      assert.equal(g.drainEvents().filter(e=>e.type==='commuteDone').length,1);
      for (const key of ['x','z','yaw'])assert.equal(g.player[key],HOME[key]);
      g.startSpectate(true);
      assert.equal(g.player.travelMode,'walk');
      assert.deepEqual([g.player.x,g.player.z],[HOME.x,HOME.z]);
      g.setTravelMode('drive');
      assert.deepEqual([g.player.x,g.player.z],[HOME_PARK.x,HOME_PARK.z]);
      assert.ok(Math.cos(g.player.carYaw)<0);
    }
  });
}

test('ordinary sightseeing and a passing car are never relocated to the entrance',()=>{
  const g=new KonbiniActionGame();
  g.startSpectate();
  assert.deepEqual([g.player.x,g.player.z],[0,7.4]);
  Object.assign(g.player,{x:HOME.x,z:-105});
  g.setTravelMode('drive');
  assert.deepEqual([g.player.x,g.player.z],[HOME.x,-105]);
});

test('building shells, planting and the drop-off keep the public carriageway clear',()=>{
  const gsi=JSON.parse(readFileSync(new URL('../assets/map/mihara_1km.json',import.meta.url)));
  assert.deepEqual(HOME_LOTS.map(i=>gsi.b[i].slice(0,2)),[[6,315],[3,175]]);
  const net=createRoadNetwork(gsi);
  assert.equal(WINGS.length,3);
  assert.equal(Math.max(...WINGS.map(w=>w.floors)),10);
  const bounds=residenceBounds();
  assert.ok(bounds.every(b=>b.kind==='solid'&&!b.bldId));
  for(const b of bounds){
    for(const x of [b.minX,b.maxX])for(const z of [b.minZ,b.maxZ])
      assert.equal(net.covers(x,z),false,b.id);
  }
  for(const [x,z] of residenceTrees())assert.equal(net.covers(x,z,.6),false);
  const inside=([x,z])=>bounds.some(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ);
  for(let d=-6.5;d<-.4;d+=.2)assert.equal(inside(court(HOME_GATE,d)),false);
  assert.ok(inside(court(HOME_GATE,.4)));
});

test('return shots keep the sedan clear of scene fixtures and open the door only after parking',()=>{
  const obstacles=[...EXTERIOR_COLLIDERS.filter(b=>b.id!=='ext_car_1'),...residenceBounds(),
    ...residenceTrees().map(([x,z])=>({id:'tree',x,z,w:.35,l:.35}))];
  let last=null;
  for(let i=0;i<=COMMUTE_SECONDS*25;i++){
    const shot=homeShot(i/25);
    assert.ok([shot.x,shot.z,shot.yaw,...shot.eye,...shot.look].every(Number.isFinite));
    const sameCut=last?.label===shot.label;
    const dx=sameCut?shot.x-last.x:0,dz=sameCut?shot.z-last.z:0;
    if(sameCut)assert.ok(Math.hypot(dx,dz)<.65);
    const car={...sedan,...(sameCut?last:shot)};
    for(const b of obstacles)assert.ok(!sweepBox(car,b,dx,dz),b.id+' at frame '+i);
    if(shot.door>0){
      assert.equal(shot.x,HOME_PARK.x);
      assert.equal(shot.z,HOME_PARK.z);
      assert.ok(shot.door>=(last.door||0));
    }
    last=shot;
  }
  assert.equal(last.door,1);
  assert.deepEqual(homeShot(COMMUTE_SECONDS+1),last);
});

test('Ohana 3LDK room 704 entry, room labels, collision safety, balcony rail and exit',()=>{
  const g=new KonbiniActionGame();
  g.startSpectate(false);
  g.setTravelMode('drive');
  assert.equal(g.warpToHome(),true);
  assert.equal(g.isNearHomeEntrance(),true);
  assert.equal(g.enterHomeApartment(),true);
  assert.equal(g.player.insideHome,true);
  assert.equal(g.player.travelMode,'walk');

  // Spawn looks straight out (-X) toward the balcony & Tokorozawa view
  assert.equal(Math.round(Math.cos(g.player.yaw)*10),0);
  assert.ok(Math.sin(g.player.yaw)<-0.95);

  // Coordinate round-trip
  const [wx,wz]=apartmentLocalToWorld(1.2,4.5);
  const [rx,rz]=worldToApartmentLocal(wx,wz);
  assert.ok(Math.hypot(rx-1.2,rz-4.5)<1e-6);

  // Every major 3LDK zone label resolves cleanly
  const labelAt=(lx,lz)=>getApartmentRoomLabel(...apartmentLocalToWorld(lx,lz));
  assert.equal(labelAt(1.2,1.0),'バルコニー');
  assert.equal(labelAt(1.2,4.2),'LDK (14帖)');
  assert.equal(labelAt(-1.8,4.2),'和室 (4.5帖)');
  assert.equal(labelAt(2.2,7.5),'キッチン');
  assert.equal(labelAt(-1.5,7.5),'洗面室');
  assert.equal(labelAt(-2.0,9.1),'浴室');
  assert.equal(labelAt(1.3,9.2),'トイレ');
  assert.equal(labelAt(-1.5,11.5),'洋室1 (主寝室)');
  assert.equal(labelAt(1.5,11.5),'洋室2');
  assert.equal(labelAt(0.0,13.2),'玄関');

  // Cannot fall past the 7F glass balcony railing (rz >= 0.39)
  const [bx,bz]=apartmentLocalToWorld(1.2,-2.5);
  const clamped=resolveApartmentCollision(bx,bz,0.25);
  assert.ok(clamped.rz>=0.38,`player must stop at glass balcony railing, got rz=${clamped.rz}`);

  // Walk straight forward from spawn onto the balcony via the open sliding glass door
  const [balX,balZ]=apartmentLocalToWorld(1.25,1.05);
  const balRes=resolveApartmentCollision(balX,balZ,0.25);
  assert.ok(balRes.rz<1.6 && balRes.rz>0.38,'balcony deck must be walkable');

  // Verify walking inside room moves freely toward balcony
  g.movePlayer(1,0,0.4);
  const [,movedRz]=worldToApartmentLocal(g.player.x,g.player.z);
  const [,spawnRz]=worldToApartmentLocal(APARTMENT_SPAWN.x,APARTMENT_SPAWN.z);
  assert.ok(movedRz<spawnRz-0.5,'forward movement walks toward balcony');
  assert.ok(APARTMENT_BALCONY_POINT.x<APARTMENT_SPAWN.x,'balcony is west (-X) of spawn');

  // Exit returns cleanly to parked car outside
  assert.equal(g.exitHomeApartment(),true);
  assert.equal(g.player.insideHome,false);
  assert.equal(g.player.travelMode,'drive');
  assert.deepEqual([g.player.x,g.player.z],[HOME_PARK.x,HOME_PARK.z]);

  // Verify BOB 3LDK furniture GLB exists & contains required named meshes
  const buf=readFileSync(new URL('../assets/models/apartment_furniture_bob.glb',import.meta.url));
  assert.equal(buf.subarray(0,4).toString('ascii'),'glTF');
  const jlen=buf.readUInt32LE(12);
  const doc=JSON.parse(buf.subarray(20,20+jlen).toString('utf8'));
  const names=new Set((doc.meshes||[]).map(m=>m.name));
  for(const n of ['sofa','low_table','tv_unit','tv_screen','table_dining','chair','bed_double_frame','bed_single_frame','desk','fridge','bathtub','toilet','washer','ac_outdoor','plant_pot']){
    assert.ok(names.has(n),'missing furniture mesh: '+n);
  }
  assert.ok(buf.byteLength<350000);
});

test('travel mode switches and warps escape cleanly from room 704',()=>{
  const g=new KonbiniActionGame();
  g.startSpectate(true);
  assert.equal(g.enterHomeApartment(),true);
  assert.equal(g.player.insideHome,true);

  // Staying in walk mode keeps player inside room 704
  assert.equal(g.setTravelMode('walk'),true);
  assert.equal(g.player.insideHome,true);

  // Switching to drive exits to drop-off driveway
  assert.equal(g.setTravelMode('drive'),true);
  assert.equal(g.player.insideHome,false);
  assert.equal(g.player.travelMode,'drive');
  assert.deepEqual([g.player.x,g.player.z],[HOME_PARK.x,HOME_PARK.z]);

  // Re-enter and switch to fly exits above entrance
  assert.equal(g.enterHomeApartment(),true);
  assert.equal(g.setTravelMode('fly'),true);
  assert.equal(g.player.insideHome,false);
  assert.equal(g.player.travelMode,'fly');
  assert.deepEqual([g.player.x,g.player.z],[HOME.x,HOME.z]);
  assert.ok(g.player.alt>=58);

  // Re-enter and warpToStore exits cleanly
  assert.equal(g.enterHomeApartment(),true);
  assert.equal(g.warpToStore(),true);
  assert.equal(g.player.insideHome,false);
  assert.ok(Math.hypot(g.player.x,g.player.z)<28);

  // Re-enter and teleportDrive exits cleanly
  assert.equal(g.enterHomeApartment(),true);
  assert.equal(g.teleportDrive(100,20,0,'test'),true);
  assert.equal(g.player.insideHome,false);
  assert.equal(g.player.travelMode,'drive');
  assert.deepEqual([g.player.x,g.player.z],[100,20]);
});
