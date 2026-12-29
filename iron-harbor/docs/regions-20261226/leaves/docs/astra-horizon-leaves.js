import * as T from '../03_field/vendor/three.module.min.js';
import {attachGinkgoWideRoute,attachMapleWideRoute,attachWideLeafHorizon} from './wide-leaf-horizon.js';
import {startAstraMapleDrive, startAstraGinkgoAvenue} from './astra-trees-drive.js';
import {mapleTerrainTriangleY, buildLeafSeaLeafGeometry} from './astra-leafsea.js';
import {SCARLET_MAPLE_DRIVE, roadCenterY, roadFrame, terrainHeightAt} from './scarlet-maple-core.js';
import {GINKGO_AVENUE, ginkgoGroundHeight} from './ginkgo-avenue-core.js';

export const HORIZON_LEAF_BUDGET = Object.freeze({
  extraDraws: 1, // above terrain and road; takes the place of the old near/far pack draws
  cols: 46, rows: 44, cell: .68, tile: 4.65,
  // count bounds do not depend on speed, travel length or time
  instances: 46 * 44,
});
const {cols, rows, cell, tile} = HORIZON_LEAF_BUDGET;
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = (a,b,x) => {const f=clamp((x-a)/(b-a),0,1);return f*f*(3-2*f);};

function scatterHash(j, k, salt) {
  let a = Math.imul(j, 374761393) ^ Math.imul(k, 668265263) ^ Math.imul(salt,1442695041);
  a = Math.imul(a ^ (a >>> 13),1274126177);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}

// Stable global cells with jitter, so the ground never swims with the camera.
// Rebuild only when the drive moves to a new grid cell. Softer edge is for mesh detail only;
// the textured bed continues independently in every direction.
export function leafReliefPoint(j, k, seed, region, roadWidth, minT, maxT) {
  const h = i => scatterHash(j,k,(seed ^ (i*311))|0);
  const t = (j+.10+h(1)*.80)*cell, u = (k+.10+h(2)*.80)*cell;
  const d = Math.hypot((t-region.t-3.7)*.87,(u-region.u)*1.0);
  const envelope = 1-smooth(9.0,13.4,d);
  if (t < minT || t > maxT || envelope < .005) return null;
  // Patches formed by many individuals, not rectangles of geometry.
  const swell=.53+.15*Math.sin(t*.38+u*.56)+.11*Math.cos(t*.86-u*.31)+.12*Math.sin(u*1.4+t*.23);
  const loose = smooth(1.25,1.85,Math.abs(u));
  if (h(3) > swell+.22+loose*.13) return null;
  const span = mix(.062,.124,h(4)); // radii; silhouette 0.12–0.25 m
  return {t,u,j,k,scale:span*envelope*(.79+loose*.21),turn:h(5)*Math.PI*2,tint:h(6),
    roll:mix(-.29,.29,h(7)), pitch:mix(-.28,.28,h(8)), lift:mix(.008,.038,h(9))};
}

function oldVisuals(host, kind) {
  const field = host.leafSea, objects = [field.meshes.near,field.meshes.far];
  // Remove only sparse old appearance for the optional horizon route. Preserve old sources,
  // track behavior, tree meshes, camera, motion preferences and the existing draw pump.
  if (kind==='maple') objects.push(host.built.groundLeaves);
  else objects.push(host.parts.litter,host.parts.fallen);
  for (const o of objects) if (o) o.visible=false;
}
function bounds(mesh) {
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox;
}

// Coordinates are world XZ for the two meshes: zero UV seam at the road shoulder.
// Existing lighting, fog and relief remain; new coloration is continuously varied in broad
// windswept shapes, so far-off tarmac streaks and rectangle patch edges do not telegraph.
export function textureLeafSurface(mesh, tex, kind, isRoad) {
  const g=mesh.geometry, pos=g.getAttribute('position'), old=g.getAttribute('color'), uv=[], tones=[];
  const limit=kind==='maple'?43:149;
  const before=bounds(mesh).clone();
  for (let i=0;i<pos.count;i++) {
    let x=pos.getX(i), z=pos.getZ(i);
    if (!isRoad) {
      // The verified Maple mesh has 46 x 17 points but its old coordinate function
      // clamps [-30,420] to the driven road. Restore the outer rows to the actual
      // perspective distance so the leaf bed has no cutoff beyond the last bend.
      if (kind==='maple' && pos.count===46*17) {
        const t=-30+10*Math.floor(i/17), q=clamp(t,0,SCARLET_MAPLE_DRIVE.road.length);
        if (t<0) {const f=roadFrame(q);x+=f.fx*(t-q);z+=f.fz*(t-q);}
      }
      const beyond = Math.max(0,Math.abs(x)-limit);
      // Extra terrain under the existing horizon fog; exactly preserve nearby Y and placement.
      x += Math.sign(x)*beyond*(kind==='maple'?4.1:2.7);
      pos.setXYZ(i,x,pos.getY(i),z);
    }
    uv.push(x/tile,z/tile);
    const oldL=old ? old.getX(i)*.25+old.getY(i)*.64+old.getZ(i)*.11 : .46;
    const bands=Math.sin(.173*x+.087*z+.78*Math.cos(z*.098-x*.072))*.049+
      Math.cos(.303*x-.112*z+.72*Math.sin(z*.062))*.037+
      Math.sin(.61*x+.43*z)*.012;
    // Same leaf bed over the full road; gentle contrast in the pressed surface preserves steering.
    const compaction=isRoad?(.89+clamp(oldL,.02,.8)*.11):1;
    const tone=(.96+bands)*compaction;
    // compensate for dry canopy-colored ambient; still respond to original lighting.
    tones.push(tone, tone*(kind==='ginkgo'?1.012:.99),tone*(kind==='ginkgo'?.90:.97));
  }
  pos.needsUpdate=true;
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(tones,3));
  if(!isRoad)g.computeVertexNormals();
  g.computeBoundingBox();g.computeBoundingSphere();
  const original=mesh.material;
  mesh.material=new T.MeshLambertMaterial({map:tex,vertexColors:true,side:original.side,
    emissive:kind==='maple'?0x3b1007:0x382605,emissiveIntensity:.30});
  original.dispose();
  return {before,after:bounds(mesh).clone()};
}

function roadRenderedHeight(kind,t,u) {
  if (kind==='maple') {
    const R=SCARLET_MAPLE_DRIVE.road;
    if(t>R.length)return Math.abs(u)<=R.halfWidth?roadCenterY(t)+.03:t<=420?mapleTerrainTriangleY(t,u):terrainHeightAt(t,u);
    // Actual 2 m road strips and the actual triangulated shoulder from .231.
    const base=clamp(Math.floor(t/2)*2,0,R.length);
    const yRoad=mix(roadCenterY(base),roadCenterY(Math.min(R.length,base+2)),clamp((t-base)/2,0,1))+.03;
    return Math.abs(u)<=R.halfWidth && t>=0 && t<=R.length ?
      Math.max(yRoad,mapleTerrainTriangleY(t,u)) : mapleTerrainTriangleY(t,u);
  }
  // Same bilinear cell diagonal as the existing 48 x 112 ground.
  const x=clamp(u,-240,240),z=clamp(t-60,-90,1300),dx=10,dz=1390/112;
  const u0=Math.min(230,Math.floor(x/dx)*dx);
  const z0=-90+Math.min(111,Math.floor((z+90)/dz))*dz;
  const a=(x-u0)/dx,b=(z-z0)/dz;
  const v00=ginkgoGroundHeight(u0,z0),v10=ginkgoGroundHeight(u0+dx,z0);
  const v01=ginkgoGroundHeight(u0,z0+dz),v11=ginkgoGroundHeight(u0+dx,z0+dz);
  const g=a+b<1?v00*(1-a-b)+v10*a+v01*b:v11*(a+b-1)+v01*(1-a)+v10*(1-b);
  return Math.abs(u)<=GINKGO_AVENUE.road.halfWidth && z>=-60 ? Math.max(g,GINKGO_AVENUE.road.top) : g;
}

function createRelief(field, kind, tex, wideRoute=false) {
  const geo=buildLeafSeaLeafGeometry(field.preset);
  const p=geo.attributes.position;
  // Very low curls give actual overlapping silhouettes at wheel distance.
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), z=p.getZ(i);
    p.setY(i,Math.abs(x)*.14+z*z*.09);
  }
  geo.computeVertexNormals();geo.computeBoundingSphere();
  const material=new T.MeshLambertMaterial({side:T.DoubleSide,
    emissive:kind==='maple'?0x4a0b04:0x694202,emissiveIntensity:.48});
  const mesh=new T.InstancedMesh(geo,material,HORIZON_LEAF_BUDGET.instances);
  mesh.name='海面の落ち葉、車のそばの実形状';mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;
  field.group.add(mesh);
  const dummy = new T.Object3D(), color=new T.Color();
  const memo=new Map();
  let last='',active=0,updates=0;
  const road=field.road;
  function update(drive) {
    if (!drive || !Number.isFinite(drive.t) || !Number.isFinite(drive.u)) return;
    const ci=Math.floor(drive.t/cell),cj=Math.floor(drive.u/cell);
    const id=ci+'/'+cj;
    if (id===last) return;
    last=id;updates++;
    const region={t:ci*cell,u:cj*cell};
    active=0;
    for(let j=ci-rows/2;j<ci+rows/2;j++) for(let k=cj-cols/2;k<cj+cols/2;k++) {
      const point=leafReliefPoint(j,k,field.seed,region,road.halfWidth,-29,kind==='maple'?(wideRoute?4406:419):wideRoute?4459:1359);
      if(!point) continue;
      let g=memo.get(j+'/'+k);
      if(!g) {
        const world=road.point(point.t,point.u);
        if(kind==='maple') {
          const q=clamp(point.t,0,SCARLET_MAPLE_DRIVE.road.length);
          if(q!==point.t) {const f=roadFrame(q);world[0]+=f.fx*(point.t-q);world[2]+=f.fz*(point.t-q);}
        }
        const y=kind==='ginkgo'&&wideRoute&&point.t>1260
          ? (Math.abs(point.u)<=road.halfWidth?.019:-.15) : roadRenderedHeight(kind,point.t,point.u);
        g=[world[0],y,world[2]];
        if(memo.size>8900)memo.clear();
        memo.set(j+'/'+k,g);
      }
      dummy.position.set(g[0],g[1]+point.lift,g[2]);
      dummy.rotation.set(point.pitch,point.turn,point.roll,'YXZ');
      dummy.scale.setScalar(point.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(active,dummy.matrix);
      const colors=field.preset.colors.tones;
      color.setHex(colors[Math.floor(point.tint*colors.length)]).multiplyScalar(.92+point.tint*.076);
      mesh.setColorAt(active++,color);
    }
    mesh.count=active;
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  return {mesh,update, dispose(){field.group.remove(mesh);mesh.dispose();geo.dispose();material.dispose();},
    get stats(){return {count:active,updates,triangles:active*p.count/3};}};
}

export function attachHorizonLeafOcean(host,kind,texture,{wide=false,wideRoute=false,proxyTexture=null}={}) {
  if (!host?.leafSea || !host?.draw) throw new TypeError('Host missing baseline leaf scene');
  const field=host.leafSea;
  oldVisuals(host, kind);
  const ground=kind==='maple'?host.built.terrain:host.parts.ground;
  const road=kind==='maple'?host.built.road:host.parts.road;
  const extent=textureLeafSurface(ground,texture,kind,false);
  textureLeafSurface(road,texture,kind,true);
  const distant=wide?attachWideLeafHorizon(host.scene,host.camera,ground,texture,kind):null;
  const route=wide&&wideRoute?(kind==='ginkgo'?attachGinkgoWideRoute(host,texture,proxyTexture):attachMapleWideRoute(host,texture,proxyTexture)):null;
  const relief=createRelief(field,kind,texture,wideRoute);
  const prevUpdate=field.update;
  field.update=(drive,dt,flags)=>{
    relief.update(drive);
    route?.update(drive.t-(kind==='ginkgo'?60:0));
    return prevUpdate(drive,dt,flags);
  };
  // Escape from the same base: route-specific motion, texture and relief only, no second loop.
  const prev=host.dispose.bind(host);
  host.dispose=()=>{route?.dispose();proxyTexture?.dispose();distant?.dispose();relief.dispose();texture.dispose();prev();};
  const stats=()=>({kind,mode:'horizon',depth:[extent.after.min.z,extent.after.max.z],
    width:extent.after.max.x-extent.after.min.x, distant:distant?.stats??null, route:route?.stats()??null, relief:relief.stats, budget:HORIZON_LEAF_BUDGET,
    wakes:field.counts(), shaderLayers:2, rendered:host.renderer?.info?.render});
  host.horizonLeaves={stats};
  host.draw();
  return host;
}

export async function startHorizonLeafOcean(canvas, kind='maple',options={}) {
  if (kind!=='maple' && kind!=='ginkgo') throw new Error('Unknown leaf ocean');
  const open=kind==='maple'?startAstraMapleDrive:startAstraGinkgoAvenue;
  const tx=await new T.TextureLoader().loadAsync(new URL('./leaf-ocean-material/'+kind+'-bed.webp',import.meta.url).href);
  tx.colorSpace=T.SRGBColorSpace;tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.anisotropy=4;
  let proxyTexture=null;
  if(options.wide&&options.wideRoute&&options.treeProxy!==false){
    try{
      proxyTexture=await new T.TextureLoader().loadAsync(new URL('./assets/astra-trees/'+(kind==='ginkgo'?'Ginkgo':'Maple')+'.mid.proxy.webp',import.meta.url).href);
      proxyTexture.colorSpace=T.SRGBColorSpace;proxyTexture.anisotropy=2;
    }catch{/* The prior procedural silhouette remains available. */}
  }
  let host;
  try {host=open(canvas,{...options,treeProxyTexture:proxyTexture});return attachHorizonLeafOcean(host,kind,tx,{...options,proxyTexture});}
  catch(err) {host?.dispose?.();proxyTexture?.dispose();tx.dispose();throw err;}
}
