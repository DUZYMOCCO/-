import test from 'node:test';
import assert from 'node:assert/strict';
import {createRainWeather,selectRainWeather,stepRainWeather,puddleCoverageAt,withWetSurface,
 PUDDLES,MAX_RAIN_STREAKS,MAX_EAVE_STREAKS} from '../js/scene/city_rain.mjs';
import {queryGroundSurface} from '../js/scene/town_district.mjs';
const tick=(x,s)=>{for(let i=0;i<60*s;i++)stepRainWeather(x,1/60);};
test('clearing leaves water and roof drips after rainfall has already stopped',()=>{
 const s=createRainWeather();selectRainWeather(s,'rain');tick(s,4);
 assert.ok(s.rain>.99&&s.wet>.99&&s.drip>.9);
 selectRainWeather(s,'after');tick(s,2.3);
 assert.equal(s.rain,0);assert.ok(s.wet>.93&&s.drip>.60);
 tick(s,18);assert.ok(s.wet>.9&&s.drip>.25);
 selectRainWeather(s,'dry');tick(s,6);assert.deepEqual([s.rain,s.wet,s.drip],[0,0,0]);
});
test('puddles alter hardness only within wet hard street patches and by at most twelve percent',()=>{
 const [x,z,rx]=PUDDLES[0],base=queryGroundSurface(x,z);
 assert.equal(puddleCoverageAt(x,z,0),0);assert.equal(withWetSurface(base,x,z,0),base);
 assert.equal(withWetSurface(base,x,z,1).impactFactor,.88);
 assert.equal(withWetSurface(base,x+rx*1.10,z,1),base);
 assert.equal(withWetSurface(base,x,z,1).y,base.y);
 const steel={...base,material:'steel'};
 assert.equal(withWetSurface(steel,x,z,1),steel);
 const soft={...base,hardness:'soft'};
 assert.equal(withWetSurface(soft,x,z,1),soft);
});
test('retained droplet and puddle workloads are bounded and the street wrestler starts near a wet patch',()=>{
 assert.ok(PUDDLES.length<=16&&MAX_RAIN_STREAKS<=400&&MAX_EAVE_STREAKS>=12&&MAX_EAVE_STREAKS<=24);
 assert.ok(puddleCoverageAt(1.4,-2.4,1)>.8);
 assert.equal(puddleCoverageAt(Number.NaN,4,1),0);
});
