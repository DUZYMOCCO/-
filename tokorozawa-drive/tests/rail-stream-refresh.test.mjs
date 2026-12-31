import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/r188/three.module.min.js';
import {createRailways} from '../js/railways.js';

test('terrain tile notices coalesce and replace only rail chunks with affected ground samples', () => {
  const nativeLoad=THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
  const scene=new THREE.Group(), maps=[];
  let raised=false, rails;
  try {
    rails=createRailways(THREE,scene,(x,z)=>raised&&x>=1490&&x<=1960&&z>=2190&&z<=2210?1.5:0,maps);
    // One long original segment: its interior crosses the changed DEM
    // region even though neither source point lies in it.
    rails.addTrackPolylines('city',[[[1080,2200],[2800,2200]]],true);
    const layer=scene.getObjectByName('rail_layer_city');
    const ballast=part=>part.getObjectByName('rail_ballast_city');
    const land=part=>ballast(part).geometry.attributes.position;
    const first=layer.children.find(part=>Array.from({length:land(part).count},(_,i)=>land(part).getX(i)).every(x=>x<1450));
    const last=layer.children.find(part=>Array.from({length:land(part).count},(_,i)=>land(part).getX(i)).every(x=>x>2500));
    assert.ok(first&&last);
    const remoteIDs=[first,last].map(part=>ballast(part).geometry.id);
    const changed=layer.children.filter(part=>{
      const p=land(part);
      return Array.from({length:p.count},(_,i)=>p.getX(i)).some(x=>x>=1490&&x<=1960);
    });
    const oldMeshes=[...layer.children];
    const base=rails.getStats().railChunksRebuilt;
    let disposed=0;
    for(const part of changed)ballast(part).geometry.addEventListener('dispose',()=>disposed++);
    raised=true;
    rails.refreshElevations(1490,1960,2190,2210);
    const pending=rails.getStats().pendingTrackChunks;
    assert.ok(pending>=2&&pending<layer.children.length);
    rails.refreshElevations(1490,1960,2190,2210);
    assert.equal(rails.getStats().pendingTrackChunks,pending);
    assert.equal(rails.getStats().railChunksRebuilt,base);
    assert.deepEqual(layer.children,oldMeshes);
    for(let i=0;i<pending;i++){
      rails.update(0,0,{x:1700,z:2200});
      assert.equal(rails.getStats().railChunksRebuilt,base+i+1);
    }
    assert.equal(rails.getStats().pendingTrackChunks,0);
    assert.equal(disposed,changed.length);
    assert.deepEqual([first,last].map(part=>ballast(part).geometry.id),remoteIDs);
    assert.ok(layer.children.includes(first)&&layer.children.includes(last));
    assert.equal(layer.children.length,oldMeshes.length);
    let checked=0;
    for(const part of layer.children){
      const p=land(part);
      for(let i=0;i<p.count;i++){
        if(p.getX(i)<1490||p.getX(i)>1960)continue;
        assert.ok(p.getY(i)>1.2);
        checked++;
      }
    }
    assert.ok(checked>30);
    rails.refreshElevations(3300,3500,2150,2250);
    assert.equal(rails.getStats().pendingTrackChunks,0);
  } finally {
    rails?.dispose();
    for(const t of maps)t.dispose();
    THREE.TextureLoader.prototype.load=nativeLoad;
  }
});
