import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countryRoadMask, COUNTRY_STOREFRONTS, countryShopColliders} from '../js/country-roadside.js';
import {world} from '../js/rural-site.js';
import {isInReservedZone} from '../js/reserved-zones.js';
import {decodePlaceholderHouses} from '../js/placeholder-houses.js';

function data(file){return JSON.parse(readFileSync(new URL('../assets/map/'+file,import.meta.url),'utf8'))}
const roads=[...data('city-roads/index.json').major,...data('city-roads/c3_-1.json'),...data('city-roads/c3_0.json')].map(([width,,...line])=>{
  const points=[];for(let i=0;i<line.length;i+=2)points.push([line[i],line[i+1]]);
  return {width,points};
});
test('six scenery storefront pads and collision envelopes stay off mapped streets and existing houses',()=>{
  const road=countryRoadMask(roads);
  const existing=decodePlaceholderHouses(data('placeholder-houses-near.json'));
  assert.equal(COUNTRY_STOREFRONTS.length,6);
  assert.equal(new Set(COUNTRY_STOREFRONTS.map(x=>x.kind)).size,3);
  for(const p of COUNTRY_STOREFRONTS){
    const side=Math.sign(p.t);
    for(let u=-p.w/2-1.55;u<=p.w/2+1.56;u+=.28)
      for(let v=-p.d/2-3.7;v<=p.d/2+.71;v+=.28){
        const {x,z}=world(p.s+u,p.t+v*side);
        assert.ok(!road(x,z,.14),p.id+' pad over road');
        assert.ok(!isInReservedZone(x,z),p.id+' pad in protected zone');
        assert.ok(!existing.some(f=>x>f.minX&&x<f.maxX&&z>f.minZ&&z<f.maxZ),p.id+' pad over house');
      }
  }
  for(const c of countryShopColliders())
    for(let x=c.minX;x<=c.maxX;x+=.35)for(let z=c.minZ;z<=c.maxZ;z+=.35)
      assert.ok(!road(x,z,.4),c.id+' collision envelope over road');
});
