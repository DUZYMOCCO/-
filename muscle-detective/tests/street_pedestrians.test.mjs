import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {
  WEST_PEDESTRIAN_ROUTES as routes, samplePedestrianRoute, samplePedestrianPose,
  createStreetPedestrians,
} from '../js/scene/street_pedestrians.mjs';

const three=await import('../../zombie-tps/vendor/three.module.min.js');
const {sampleWestSurface}=await import('../js/scene/west_block.mjs');
const terrain=(x,z)=>sampleWestSurface(x,z)?.y;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const area=(r)=>2*(r.x1-r.x0+Math.PI*r.radius);

test('3 normal civilian routes stay on real western sidewalks and clear crate bay',()=>{
  assert.equal(routes.length,3);
  for(const r of routes)for(let k=0;k<1800;k++){
    const p=samplePedestrianPose(r,k/1800*area(r),terrain);
    assert.equal(p.ground,.16);
    assert.ok(p.x>-59&&p.x<-39.5);
    assert.ok((p.z<= -1.509999&&p.z>= -2.290001)||(p.z>8.6&&p.z<10.1));
    // -52,-4 is the independently built crate yard. Keep even the rounded
    // walking radius well outside its +/-0.45 m boundary in this direction.
    assert.ok(Math.abs(p.z+4)>.9);
    for(const f of p.feet){
      assert.equal(terrain(f.sole.x,f.sole.z),.16);
      // Check all four outer points of the displayed shoe, not just its ankle.
      for(const X of [-.061,.061])for(const Z of [-.07,.154]){
        const dx=(X*Math.cos(f.yaw)+Z*Math.sin(f.yaw))*r.scale;
        const dz=(-X*Math.sin(f.yaw)+Z*Math.cos(f.yaw))*r.scale;
        assert.equal(terrain(f.sole.x+dx,f.sole.z+dz),.16);
        if(r.look<2) assert.ok(f.sole.z+dz<=-1.32);
      }
      assert.ok(f.sole.y+.00001>=p.ground);
      assert.ok(f.sole.y<p.ground+.12);
      assert.ok(dist(f.hip,f.knee)>.38&&dist(f.hip,f.knee)<.53);
      assert.ok(dist(f.ankle,f.knee)>.35&&dist(f.ankle,f.knee)<.52);
    }
    assert.ok(p.feet.some(f=>f.planted));
  }
});

test('racetrack turn is periodic and tangent direction does not snap',()=>{
  for(const r of routes){
    assert.deepEqual(samplePedestrianRoute(r,0),samplePedestrianRoute(r,area(r)));
    for(let k=1;k<2400;k++){
      const d=k*area(r)/2400;
      const a=samplePedestrianRoute(r,d-.001),b=samplePedestrianRoute(r,d+.001);
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.002001);
      assert.ok(Math.hypot(a.dx-b.dx,a.dz-b.dz)<.002/r.radius+1e-8);
    }
  }
});

test('support interval feet do not move, swing height and heading stay finite',()=>{
  let planted=0, maxDrift=0, airborne=0;
  for(const r of routes)for(let i=-10;i<1900;i++){
    const D=i*area(r)/1900, p=samplePedestrianPose(r,D,terrain), q=samplePedestrianPose(r,D+.00001,terrain);
    for(let j=0;j<2;j++){
      const a=p.feet[j], b=q.feet[j];
      if(a.planted&&b.planted){
        const drift=dist(a.sole,b.sole);maxDrift=Math.max(drift,maxDrift);
        assert.ok(drift<1e-9);
        assert.equal(a.yaw,b.yaw);
        planted++;
      }else if(a.sole.y>p.ground+.05){airborne++;}
    }
    assert.ok(Number.isFinite(p.yaw));
  }
  assert.ok(planted>5000&&airborne>1000);
  console.log({planted,maxDrift,airborne});
});

test('actual Three object uses <=5 shared draw calls, no shadow casts, and no combat handles',()=>{
  const scene=new three.Scene(), api=createStreetPedestrians(three,scene,{sampleHeight:terrain});
  const initial=api.getState();
  assert.equal(initial.count,3);
  assert.equal(initial.drawCalls,5);
  assert.ok(initial.triangles<5000&&initial.triangles>2900);
  assert.equal(scene.children.length,1);
  assert.ok(scene.children[0].children.every(m=>m.isInstancedMesh&&!m.castShadow));
  assert.ok(scene.children[0].children.every(m=>m.count<=m.instanceMatrix.count));
  api.update(.066,{x:0,z:0});
  assert.equal(scene.children[0].visible,false);
  assert.equal(api.getState().active,false);
  api.update(.031,{x:-50,z:-2.1});
  const live=api.getState();
  assert.ok(live.active&&scene.children[0].visible);
  assert.ok(live.people.every((p,i)=>Math.hypot(initial.people[i].x-p.x,initial.people[i].z-p.z)>.06));
  assert.deepEqual(Object.keys(api).sort(),['dispose','getState','update']);
  api.dispose();
  assert.equal(scene.children.length,0);
  console.log({people:initial.count,drawCalls:initial.drawCalls,triangles:initial.triangles});
});
