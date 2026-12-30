import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import {SHOP_VERGE_X} from './store-layout.js?v=34';
import {fixture,fixtureFall} from './drive.js?v=57';
import { HERO_AVENUE_ROUTE } from './town-life.js?v=57';

export function streetZ(x) {
  for (let i = 1; i < HERO_AVENUE_ROUTE.length; i++) {
    const [a,b] = HERO_AVENUE_ROUTE[i-1], [c,d] = HERO_AVENUE_ROUTE[i];
    if (x <= c) return b + (d-b) * (x-a)/(c-a);
  }
  return 15;
}

// A single box on a long slanted frontage can occupy the clear sidewalk.
// Clip the footprint to narrow strips. All strips share one destruction ID.
export function frontageBounds(points,box) {
  const {minX,maxX,minZ,maxZ,bldId}=box;
  if (maxX<0 || minX>384 || maxZ<8 || minZ>29 || maxX-minX<32 || maxZ-minZ>8) return [box];
  const strips=[];
  for (let lo=minX;lo<maxX;lo+=3) {
    const hi=Math.min(lo+3,maxX), values=[];
    for(let i=0;i<points.length;i++) {
      const [a,b]=points[i], [c,d]=points[(i+1)%points.length];
      if(a>=lo && a<=hi)values.push(b);
      if(c===a)continue;
      for(const edge of [lo,hi]) {
        const t=(edge-a)/(c-a);
        if(t>=0 && t<=1)values.push(b+t*(d-b));
      }
    }
    if (values.length)strips.push({minX:lo,maxX:hi,minZ:Math.min(...values),maxZ:Math.max(...values),bldId});
  }
  return strips;
}

const url = name => new URL('../assets/avenue/' + name, import.meta.url).href;
const gap = x => (x > 195 && x < 219) || (x > 308 && x < 327);
export function avenueSpots(spots, limit) {
  const list = spots.filter(([x,z]) => x < 0 || x >= limit || Math.abs(z-streetZ(x)) > 8);
  for (const sign of [-1,1]) {
    for (let i = 0, x = sign > 0 ? 25 : 19; x < limit; i++, x += 11.3+1.45*Math.sin(i*7.1+sign)) {
      if (gap(x) || (sign>0&&x>218&&x<225) || (sign>0 && (Math.abs(x-64)<7 || Math.abs(x-Math.round(x/28)*28)<1.25))
          || (sign<0 && ((x>224 && x<247) || (x>94 && x<113)))) continue;
      list.push([x,streetZ(x)+sign*4.68,1.02+.12*Math.cos(i*3.63+sign)]);
    }
  }
  for (const x of [-10.2,SHOP_VERGE_X]) list.push([x,6.2,.84,true],[x,x>0?10.7:11.5,.85,true]);
  return list;
}

export function buildAvenue(T, parent, registry, heightAt, atlases, pageCount) {
  const tex = name => {
    const map = new T.TextureLoader().load(url(name+'.webp'));
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    registry.push(map);
    return map;
  };
  const soil = tex('loam'), grit = tex('grit'), curb = tex('curb'), spray = tex('spray');
  const lambert = opts => new T.MeshLambertMaterial(opts);
  const bark = lambert({map:tex('bark')});
  const foliage = lambert({color:0xb6c0aa, map:spray, vertexColors:true, side:T.DoubleSide, alphaTest:.44, alphaToCoverage:true});
  const hedge = lambert({color:0xbabbad,map:spray, side:T.DoubleSide, alphaTest:.42});
  const masonry = lambert({map:curb});
  const gravel = lambert({map:grit});
  const lampMaterial=new T.MeshBasicMaterial();
  const shade = new T.MeshBasicMaterial({map:atlases.contactShadowTex,transparent:true,depthWrite:false,opacity:.8});
  const box = new T.BoxGeometry(), plane = new T.PlaneGeometry();
  const current = new Map(), loading = new Map(), failed = new Map(), treeSets = [];
  const point = new T.Object3D(), tint = new T.Color();
  let dead = false, px = 0, pz = 15, lastX = Infinity, lastZ = Infinity;
  let loaded = 0, evicted = 0, roads = [], roadFactory, treesReady = 0;
  const limit = pageCount*64;
  function batch(root,name,geo,mat,n,casts=false) {
    const mesh = new T.InstancedMesh(geo,mat,Math.max(1,n));
    mesh.name = name; mesh.count = 0; mesh.receiveShadow = true; mesh.castShadow = casts;
    root.add(mesh); return mesh;
  }
  function place(mesh,x,y,z,w,h,d,color,rx=0,ry=0,rz=0) {
    point.position.set(x,y,z); point.scale.set(w,h,d); point.rotation.set(rx,ry,rz,'YXZ');
    point.updateMatrix();
    mesh.setMatrixAt(mesh.count,point.matrix);
    if (color) mesh.setColorAt(mesh.count,tint.set(color));
    mesh.count++;
  }
  let planting=[],roadNetwork=null;
  const fixtures=[],tilt=new T.Matrix4(),axis=new T.Vector3(),fallingTrees=new Set();
  function initTrees(spots,network) {
    roadNetwork=network;
    // One final list for trunks, shadows, every LOD and the collision hulls.
    // The shop frontage and school garden must pass the same test as the avenue.
    const all=planting=avenueSpots(spots,limit).filter(([x,z])=>
      network.canPlant(x,z) && Math.hypot(x-190,z-13.32)>7 &&
        Math.hypot(x-384,z-10.92)>7 && Math.hypot(x-114.7,z-23.5)>5);
    const border=batch(parent,'shop_hedge',plane,hedge,260,true);
    for (const side of [-1,1]) for(let i=0;i<130;i++) {
      place(border,(side<0?-9.2:SHOP_VERGE_X)+.41*Math.sin(i*4.1),.43,6.48+i*.036,.72,.91+.1*Math.cos(i*3),1,'#95bb88',.24,i*1.717);
    }
    const shadow = batch(parent,'root_contact',plane,shade,all.length);
    all.forEach(([x,z,s,lot]) => place(shadow,x,heightAt(x,z)+(lot ? .052:.176),z,1.68*s,1.44*s,1,'#201910',-Math.PI/2));
    const loader = new GLTFLoader();
    for (const [k,file] of ['spreading','upright'].entries()) {
      const members = all.filter((_,i) => Number((i*7+3)%5 < 2)===k);
      loader.load(url(file+'.glb'),({scene})=>{
        const geo = {};
        scene.traverse(m=>{
          if (!m.isMesh) return;
          geo[m.name] = m.geometry;
          m.material.dispose();
          if (dead) m.geometry.dispose();
        });
        if (dead) return;
        const stem = new T.CylinderGeometry(.095,.21,4.45,6);
        stem.translate(0,2.225,0);
        const meshes = [geo.wood,stem,geo.crown,geo.mid,geo.far].map((g,i)=>
          batch(parent,file+'_'+i,g,i<2?bark:foliage,members.length,i===0||i===2));
        const trees=members.map(([x,z,s,lot],i)=>({
          x,z,s,base:heightAt(x,z)+(lot ? .015:.16),rot:i*2.39996+k,
          hue:['#dbedb9','#b5daac','#deed92','#e9edc9','#badc92'][i%5],lod:-1,
          offset:5*Math.sin(i*3.422+x)
        }));
        for(const t of trees){
          fixtures.push(fixture('wood',t.x,t.z,.19*t.s,.19*t.s,(x,z,hit)=>{
            if(hit) {
              t.fall={x,z,at:performance.now(),distance:Math.min(2.2,.3+hit.speed*.09)};
              fallingTrees.add(t);
            } else {
              t.fall=null;
              fallingTrees.delete(t);
              t.lod=-1;lastX=Infinity;
            }
          },{breakaway:true}));
        }
        treeSets.push({meshes,members:trees});
        treesReady++; lastX=Infinity;
        updateTrees();
      },undefined,err=>console.warn('avenue GLB',file,err));
    }
  }
  function placeFallenTree(t,now) {
    if(!t.visibleTrunk||!t.visibleCrown)return false;
    const {x,z,base,rot,s,fall}=t;
    const {travel,rise,tilt:angle,done}=fixtureFall(fall.at,now,fall.distance,1.43);
    const ox=x+fall.x*travel, oz=z+fall.z*travel;
    const y=heightAt(ox,oz)+(base-heightAt(x,z))+rise;
    tilt.makeRotationAxis(axis.set(fall.z,0,-fall.x),angle);
    point.position.set(0,0,0);point.rotation.set(0,rot,0);
    const w=s*(1+.1*Math.cos(rot));
    point.scale.set(w,s*(1+.07*Math.sin(rot)),w);point.updateMatrix();
    point.matrix.premultiply(tilt).setPosition(ox,y,oz);
    for(const [mesh,i] of [t.visibleTrunk,t.visibleCrown]){
      mesh.setMatrixAt(i,point.matrix);mesh.instanceMatrix.needsUpdate=true;
    }
    return done;
  }
  function updateTrees() {
    const now=performance.now();
    for(const t of fallingTrees)if(placeFallenTree(t,now))fallingTrees.delete(t);
    if (Math.hypot(px-lastX,pz-lastZ)<2.4) return;
    lastX=px; lastZ=pz;
    for (const {members,meshes} of treeSets) {
      let dirty=false;
      for (const t of members) {
        const d=Math.hypot(px-t.x,pz-t.z)+t.offset;
        const next=d<(t.lod===0?39:33)?0:d<(t.lod===1?103:92)?1:2;
        if (next!==t.lod) { t.lod=next; dirty=true; }
      }
      if (!dirty) continue;
      for (const m of meshes) m.count=0;
      for (const t of members) {
        const {x,z,s,base,rot,hue,lod}=t;
        const w=s*(1+.1*Math.cos(rot)), h=s*(1+.07*Math.sin(rot));
        const trunk=meshes[lod===0?0:1], crown=meshes[2+lod];
        t.visibleTrunk=[trunk,trunk.count];t.visibleCrown=[crown,crown.count];
        place(trunk,x,base,z,w,h,w,null,0,rot);
        place(crown,x,base,z,w,h,w,hue,0,rot);
        if(t.fall)placeFallenTree(t,now);
      }
      for (const m of meshes) {
        m.instanceMatrix.needsUpdate=true;
        if (m.instanceColor) m.instanceColor.needsUpdate=true;
        m.computeBoundingSphere();
      }
    }
  }
  function junction(root) {
    const poles=batch(root,'crossing_hardware',box,masonry,95,true);
    const signal=batch(root,'crossing_signal',new T.CylinderGeometry(.14,.14,.12,16),lampMaterial,6);
    const y=heightAt(206,18);
    for (const [x,z,side] of [[217,23.5,1],[198,12.8,-1]]) {
      place(poles,x,y+2.85,z,.17,5.7,.17,'#9ca19f');
      place(poles,x,y+5.45,z-side*1.55,.12,.12,3.22,'#aaacab');
      place(poles,x,y+5.16,z-side*3,.26,.54,1.54,'#393f43');
      for (let j=-1;j<=1;j++) {
        const a=z-side*(3+j*.46);
        place(signal,x-side*.16,y+5.15,a,1,1,1,j===-1?'#44ffb7':j===0?'#4e4026':'#4e2120',0,0,Math.PI/2);
        place(poles,x-side*.25,y+5.34,a,.34,.06,.34,'#3e4644');
      }
    }
    for (const s of [-1,1]) {
      for(let i=0;i<9;i++) {
        place(poles,198.9+i*.31,heightAt(200,18.35)+.098,18.35+s*4.34,.296,.024,.45,'#ffcc42');
      }
    }
    for(const x of [197.8,215.3]) {
      const z=22.85;
      for(let i=0;i<5;i++) {
        const a=x+(x<210?-1:1)*.88*i;
        place(poles,a,y+.48,z,.075,.86,.075,'#fffce9');
        place(poles,a,y+.73,z,.084,.13,.084,'#fca329');
      }
      place(poles,x+(x<210?-1:1)*1.77,y+.88,z,3.68,.08,.08,'#fffce9');
    }
  }
  function streetPage(root,data) {
    const n=data.hedge.length;
    if (root.name==='cell_a3') junction(root);
    const leaves=batch(root,'azalea',plane,hedge,n*12,true);
    const stone=batch(root,'kerb',box,masonry,data.fixtures.length*21+24,true);
    const bed=batch(root,'soil_edges',box,gravel,data.fixtures.length*2);
    for (const [x,z,side,h,seed] of data.hedge) {
      if((side<0 && x>=94 && x<113) || (roadNetwork && !roadNetwork.canPlant(x,z+side*4.68,.5)) ||
        roadNetwork?.branch(x,z+side*4.68,1,0,1.4))continue;
      const tz=z+side*4.68, y=heightAt(x,z)+.164;
      const nearTree=planting.some(([a,b])=>Math.abs(a-x)<1.12 && Math.abs(b-tz)<1);
      for (let i=0;i<12;i++) {
        const f=(i*.618+seed*.037)%1, g=(i*.397+seed*.113)%1;
        const grass=nearTree||i<3;
        const a=grass ? .16+.19*g:h*(.8+f*.5);
        place(leaves,x+f-.5,y+a*.44,tz+(g-.5)*(grass?1.16:.73),
          grass ? .32:.83,a,1,grass?'#bad171':i%3?'#90bc85':'#cacc7b',g*.9-.35,i*2.4+seed,g-.5);
      }
    }
    for (const [x,z,s] of data.fixtures) {
      if(gap(x-2)||gap(x+2)||(s<0 && x>=95 && x<=110) ||
        roadNetwork?.branch(x,z+s*4.68,1,0,3.2))continue;
      const y=heightAt(x,z);
      const yaw=-Math.atan((streetZ(x+1)-streetZ(x-1))*.5);
      // individual kerb blocks, gravel margins, drain slots, and a sidewalk seam
      for (let j=-2;j<=2;j++) {
        const a=x+j, b=streetZ(a), g=heightAt(a,b);
        place(stone,a,g+.106,b+3.995*s,.985,.205,.195,'#e2dcd2',0,yaw);
        place(stone,a,g+.153,b+5.4*s,.976,.066,.126,'#dad7cb',0,yaw);
      }
      place(bed,x,y+.165,z+4.19*s,4.99,.014,.171,'#deddd9',0,yaw);
      place(stone,x,y+.153,z+6.72*s,.017,.009,2.51,'#666456',0,yaw);
      place(stone,x,y+.018,z+3.61*s,.69,.018,.31,'#494a47',0,yaw);
      for(let k=-4;k<=4;k++) place(stone,x+.07*k,y+.031,z+3.61*s,.024,.009,.29,'#aaa99f',0,yaw);
    }
  }
  function release(root) {
    root.userData.onRoadRelease?.();
    root.removeFromParent();
    root.traverse(m=>{
      if (m.isInstancedMesh) m.dispose();
      else if (m.geometry) m.geometry.dispose();
      if (m.name==='crossing_signal') m.geometry.dispose();
    });
  }
  function update(p) {
    if (!p || dead) return;
    px=p.x; pz=p.z;
    updateTrees();
    const candidates=[];
    function need(key,d,factory) {
      if (d>105) {
        if(current.has(key)){release(current.get(key));current.delete(key);evicted++;}
        loading.get(key)?.abort();
      } else if (d<76 && !current.has(key) && !loading.has(key) && !(failed.get(key)>performance.now())) {
        candidates.push({key,d,factory});
      }
    }
    for(let i=0;i<pageCount;i++) {
      need('a'+i,Math.hypot(Math.max(0,Math.abs(px-64*i-32)-32),Math.max(0,Math.abs(pz-18)-12)),streetPage);
    }
    for(const [x,z] of roads) {
      const r=Math.max(490-Math.max(Math.abs(px),Math.abs(pz)),Math.hypot(Math.max(0,Math.abs(px-x*500-250)-250),Math.max(0,Math.abs(pz-z*500-250)-250)));
      need('r'+x+'_'+z,r/3,roadFactory);
    }
    if (!candidates.length || loading.size>=2) return;
    const {key,factory}=candidates.sort((a,b)=>a.d-b.d)[0];
    const abort = new AbortController();
    loading.set(key,abort);
    fetch(url('cells/'+key+'.json'),{signal:abort.signal}).then(res=>{
      if (!res.ok) throw Error(res.status);
      return res.json();
    }).then(data=>{
      if (dead || abort.signal.aborted) return;
      const group=new T.Group(); group.name='cell_'+key;
      factory(group,data); parent.add(group); current.set(key,group); loaded++;
    }).catch(e=>{
      if (!abort.signal.aborted) {failed.set(key,performance.now()+15000);console.warn('cell',key,e);}
    }).finally(()=>loading.delete(key));
  }
  function refreshRoadHeights(getY, x0 = -Infinity, x1 = Infinity, z0 = -Infinity, z1 = Infinity) {
    if (typeof getY !== 'function') return 0;
    let updated = 0;
    for (const [key, root] of current.entries()) {
      if (!key.startsWith('r')) continue;
      const mesh = root.getObjectByName('minor_roads');
      const pos = mesh?.geometry?.attributes?.position;
      if (!pos) continue;
      let dirty = false;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        if (vx < x0 || vx > x1 || vz < z0 || vz > z1) continue;
        pos.setY(i, getY(vx, vz) + 0.032);
        dirty = true;
        updated++;
      }
      if (dirty) {
        pos.needsUpdate = true;
        mesh.geometry.computeBoundingSphere?.();
      }
    }
    return updated;
  }
  return {soil,grit,initTrees,update,refreshRoadHeights,fixtures,
    setRoads(pages,factory){roads=pages;roadFactory=factory;},
    stats:()=>({resident:[...current.keys()],loaded,evicted,treesReady,limit,failed:failed.size,
      treeLOD:treeSets.map(s=>s.meshes.slice(2).map(m=>m.count))}),
    dispose(){
      dead=true;
      for(const a of loading.values())a.abort();
      for(const g of current.values())release(g);
      for(const set of treeSets) for(const m of set.meshes)m.dispose();
      for(const resource of [box,plane,bark,foliage,hedge,masonry,gravel,shade,lampMaterial])resource.dispose();
    }
  };
}
