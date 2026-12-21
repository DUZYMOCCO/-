import test from 'node:test';
import assert from 'node:assert/strict';
import {SEA_ROUTES,SEA_ROUTE_MARKERS,routeFrom} from './sea-routes.js';
import {byId,terrainAt,heightAt,isBlocked,roadDistance,roads,bounds,obstacles} from './world.js';
import {makeState,navigate,objective,pathTo} from './travel.js';
import {fastTravelStatus} from './fast-travel.js';

test('data-only route connects 潮敷 to 瓦礫の海 through an eastern shallows portal',()=>{
  const route=routeFrom('wreck-sea');
  assert.ok(route);
  assert.equal(SEA_ROUTES['wreck-sea'],route);
  assert.equal(route.from,'tide');
  assert.equal(byId[route.from].name,'潮敷');
  assert.equal(route.name,'瓦礫の海');
  assert.equal(route.futureScale.implemented,undefined);
  assert.equal(route.futureScale.status,'not-implemented');
  const p=route.portal;
  assert.equal(terrainAt(p.x,p.z).type,'shallow');
  assert.ok(p.x>byId.tide.x&&Math.abs(p.z-byId.tide.z)<40);
  assert.ok(p.x>bounds.x0&&p.x<bounds.x1&&p.z>bounds.z0&&p.z<bounds.z1);
  assert.ok(Math.abs(Math.sin(p.heading)-1)<1e-9&&Math.abs(Math.cos(p.heading))<1e-9);
  assert.ok(heightAt(p.x,p.z)<.2);
  assert.ok(!isBlocked(p.x,p.z,2.3,{treads:true}));
  assert.ok(roadDistance(p.x,p.z)>3);
});

test('east shallows map marker is frozen, selectable and reachable without adding the sea route',()=>{
  const route=SEA_ROUTES['wreck-sea'],marker=route.marker,p=route.portal;
  assert.ok(Object.isFrozen(SEA_ROUTES)&&Object.isFrozen(route));
  assert.ok(Object.isFrozen(route.portal)&&Object.isFrozen(route.futureScale)&&Object.isFrozen(marker));
  assert.ok(Object.isFrozen(SEA_ROUTE_MARKERS));
  assert.equal(SEA_ROUTE_MARKERS.length,1);
  assert.equal(SEA_ROUTE_MARKERS[0],marker);
  assert.equal(routeFrom('unknown'),null);
  assert.equal(routeFrom('toString'),null);
  assert.equal(byId[marker.id],marker);
  assert.deepEqual(Object.keys(marker),Object.keys(byId.tide));
  assert.equal(marker.type,'sea-route');
  assert.equal(marker.name,'東の浅瀬');
  assert.equal(marker.x,p.x);
  assert.equal(marker.z,p.z);
  assert.equal(marker.r,p.r);
  assert.equal(terrainAt(marker.x,marker.z).type,'shallow');
  assert.ok(!isBlocked(marker.x,marker.z,2.3,{treads:true}));
  assert.ok(!Object.values(byId).some(m=>m.name===route.name));
  assert.equal(obstacles.filter(o=>o.tag===route.kind).length,0);
  // Reachable along the existing coastal road end, and the map pin can be pinned.
  const [endX,endZ]=roads[3].at(-1);
  for(let i=0;i<=20;i++){
    const f=i/20,x=endX+(marker.x-endX)*f,z=endZ+(marker.z-endZ)*f;
    assert.ok(!isBlocked(x,z,1.75,{treads:true}),'clear to the crossing at '+x+','+z);
  }
  const s=makeState();
  assert.equal(navigate(s,marker.id),true);
  assert.equal(s.destination,marker.id);
  assert.equal(objective(s),marker);
  assert.equal(pathTo(s,marker)[0],marker);
  assert.equal(fastTravelStatus(s,marker.id),'unsupported');
});
