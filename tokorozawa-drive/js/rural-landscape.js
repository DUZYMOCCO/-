import * as T from '../vendor/r188/three.module.min.js';
import { farmBlocksTree } from './rural-clearance.js?v=67';
import { SITE, centre, localGround, waterPlane, randomStream, world } from './rural-site.js?v=67';
import { batch, tree, windmill, farm } from './rural-art.js?v=67';
import { createInteriorWindowBatch, cityInteriorEnabled } from './interior-windows.js?v=67';
import { tuft, shadeTexture, contactTexture, meadowGrain } from './rural-flora.js?v=67';
import { paddyMirror } from './rural-water.js?v=67';
import { foliageCards, hedgeRows } from './rural-shared-geometry.js?v=67';

const {sin,cos,PI,abs,max,min} = Math;
const sides = [-1,1];
const turf = '#718c29';
const clamp = x => max(0,min(1,x));
const smooth = t => { const a=clamp(t); return a*a*(3-2*a); };

// Honour the road at ground level, then gently crown only the growing beds.
// Painted vertex light makes individual ridges legible even in shade.
function* plantation(tea, soil, h, [start,end,side,bend], rng, site) {
  const count = Math.round((end-start)/2.22);
  const width = (end-start)/count;
  const edge = 4.95, depth = 57;
  const point = (row,j) => {
    const d = j/20;
    const s = start + row*width + sin(row*PI/count) * (bend*d*41+sin(d*4.8)*2.4);
    const t = centre(s,site) + side*(edge+d*depth);
    const rise = smooth((d+.02)*1.24) * (5.4+sin(s*.084)*.91) + .58*sin(d*PI*1.8);
    return [s,h(s,t)+rise*(.19+.81*smooth(row/6)*smooth((count-row)/6)),t];
  };
  function skirt(a,b){
    const bottom = p=>[p[0],h(p[0],p[2])-.23,p[2]];
    soil.quad(bottom(a),bottom(b),b,a,'#487125',.34,.97);
  }
  const profile=[[0,-.03,.09],[.045,.36,.21],[.104,.79,.45],[.24,.966,1.09],
    [.49,1.02,1.65],[.77,.96,1.27],[.93,.74,.71],[.97,.27,.21],[1,-.03,.09]];
  const greens = ['#73be32', '#5ab033', '#67bc2a', '#9acb34', '#79b529'];
  for(let row=0;row<count;row++){
    const tint=greens[Math.floor(rng()*greens.length)];
    const height=.83+rng()*.17;
    let previous;
    for(let j=0;j<=20;j++){
      const left=point(row,j), right=point(row+1,j);
      const [x,y,z]=left;
      const size=right[0]-x;
      const c = 1+.068*sin(row*.52+j*.42)+rng()*.046;
      const line=[];
      for(const [f,top,light] of profile){
        const u=x+f*size, v=y+f*(right[1]-y), w=z+f*(right[2]-z);
        const id=tea.pt([u,v+top*height,w],tint,c*light,(row+f)*.79,j*1.18);
        const k=line.length;
        if(previous && k)tea.face(previous[k-1],previous[k],id,line[k-1]);
        line.push(id);
        if((j===0 || j===20) && k){
          const [lastF,lastH,lastL]=profile[k-1];
          const lastX=x+lastF*size, lastY=y+lastF*(right[1]-y), lastZ=z+lastF*(right[2]-z);
          tea.face(tea.pt([lastX,lastY-.02,lastZ],tint,.13,lastF,0),tea.pt([u,v-.02,w],tint,.13,f,0),
            tea.pt([u,v+top*height,w],tint,light*.71,f,top*.57),
            tea.pt([lastX,lastY+lastH*height,lastZ],tint,lastL*.71,lastF,lastH*.57));
        }
      }
      if(j>0){
        if(!row)skirt(point(0,j-1),left);
        if(row===count-1)skirt(right,point(count,j-1));
      }
      if(j===20)skirt(left,right);
      previous=line;
    }
    if(row%6===5)yield;
  }
}

// Thin grassy dikes leave the mirror open between the small groups of rice shoots.
function* riceField(water, bank, shoots, plane, h, [a,b,side,outer], rng) {
  const inner=4.48;
  const waterPoint=(s,d)=>[s,plane.level(s,d*side),d*side];
  water.quad(waterPoint(a,inner),waterPoint(b,inner),waterPoint(b,outer),waterPoint(a,outer),'white');
  function dike(p,q,normal,ht){
    const offset=(v,d,y)=>[v[0]+normal[0]*d,v[1]+y,v[2]+normal[1]*d];
    const repeat=[0,0,Math.hypot(q[0]-p[0],q[2]-p[2])/2,.35];
    for(const k of sides){
      bank.quad(offset(p,k*.48,-.48),offset(q,k*.48,-.48),offset(q,k*.21,ht),offset(p,k*.21,ht),
        '#739a25',.31,.99,repeat);
    }
    bank.quad(offset(p,-.21,ht),offset(q,-.21,ht),offset(q,.21,ht),offset(p,.21,ht),'#b7cd51',1,1,repeat);
  }
  for (const s of [a,b]) dike(waterPoint(s,inner),waterPoint(s,outer),[1,0],.21);
  for (const d of [inner,outer]) dike(waterPoint(a,d),waterPoint(b,d),[0,1],.165);
  const rows=[1.3,2,2.7,5.8,6.5,7.2,12.5,13.2,18.5,19.2,22.4,23.1,23.8];
  for(let i=0;i<rows.length;i++){
    if(i%2===0)yield;
    for(let s=a+1;s<b-.5;s+=.81) {
      const [x,y,z]=waterPoint(s,inner+rows[i]);
      if(z*side>=outer-.4 || rng()<.095) continue;
      const ht=.15+rng()*.148;
      const angle=rng()*.8+.9;
      tuft(shoots,x,y-.009,z,ht,.31,i%2,angle);
      if(i<6)tuft(shoots,x,y-.009,z,ht*.95,.23,(i+1)%2,angle-1.5);
    }
  }
  for(let i=0;i<90;i++){
    const s=a+(b-a)*rng(), t=side*(outer+.1+rng()*1.33);
    const y=h(s,t);
    bank.quad([s-.12,y,t],[s+.11,y,t],[s+.04,y+.4,t-.09],[s,y+.32,t+.07],turf,.38,1.1);
  }
}

function* verge(b, grass, detail, h, rand, site, roadLift = 0) {
  for(const side of sides) {
    const p=(x,d,dy=0)=>{
      const z=centre(x,site)+side*d;
      return [x,h(x,z)+dy,z];
    };
    for(let x=site.first;x<site.last;x++){
      if((x-site.first)%24===0)yield;
      function strip(d,e,y,col,light=1) {
        b.quad(p(x,d,y),p(x+1,d,y),p(x+1,e,y),p(x,e,y),col,light);
      }
      strip(2.22,2.32,.089+roadLift,'#f5efd0',.85);
      strip(2.48,2.94,.063+roadLift,'#b8b28a',.81+rand()*.2);
      b.quad(p(x,2.94,.063+roadLift),p(x+1,2.94,.063+roadLift),p(x+1,4.33,.018+roadLift),p(x,4.33,.018+roadLift),turf,.85+rand()*.14);
      if((x+150)%27===0) {
        const pole=p(x,2.98);
        const at=y=>[pole[0],pole[1]+y,pole[2]];
        detail.rod(at(-.25),at(.64+roadLift),.052,'#e4e5d8',.045);
        detail.rod(at(.64+roadLift),at(.76+roadLift),.055,'#373c39');
        detail.rod(at(.76+roadLift),at(.86+roadLift),.074,'#fbb323');
      }
      // Open sections between split timber rails, so the water is visible at road height.
      if(site.rails.some(([a,b,k])=>k===side && x>=a && x<b) && x%4===0 && abs(x%56)>8){
        const q=(i,y)=>p(x+i,3.64,y);
        detail.rod(q(0,-.25),q(0,.84+roadLift),.075,'#886236',.066,5);
        if (abs((x+4)%56)>8)for(const ht of [.39+roadLift,.72+roadLift]) detail.rod(q(0,ht),q(4,ht),.048,'#ab8153');
      }
      const patch=sin(x*.145+side*1.7)+sin(x*.46)*.64;
      for(let i=0;i<7;i++) {
        const [s,y,t]=p(x+rand(),3.14+rand()*.95);
        const type=patch>.21 && i%2===0 ? (patch>1.05 ? 4 : 5+i%3) : (2+i%2);
        const angle = i%2===0 ? (.5+rand()) : -.74;
        tuft(grass,s,y-.008+roadLift,t,(type>=4 ? .44 : .23)+rand()*.27,.56+rand()*.41,type,angle,.78+rand()*.32);
      }
    }
  }
}

function* grove(trees,shade,h,rand,site,roadMask) {
  const tones=['#b8d6c2','#e0ffd0','#d1e7de','#eff9c5','#cee7d3'];
  function plant(s,t,size,type){
    // Draw RNG values even for blocked trees so every other tree stays unchanged.
    const tint=tones[Math.floor(rand()*tones.length)], angle=rand()*PI;
    if(farmBlocksTree(site,s,t,size))return;
    if(roadMask){
      const {x,z}=world(s,t,site);
      if(roadMask(x,z,size*.49))return;
    }
    const y=h(s,t);
    tree(trees,s,y-.19,t,size,type,tint,angle);
    const p=(a,b)=>[s+a,h(s+a,t+b)+.114,t+b];
    const w=size*.44;
    shade.quad(p(-w,-w),p(w,-w),p(w,w),p(-w,w),'#ffffff');
  }
  for(const side of sides) {
    // Forest margin. Separate the green bands at different distances with softer hues.
    for(let j=0;j<4;j++)for(let i=0;i<53;i++){
      if(i===0||i===27)yield;
      const s=site.first+9+i*(site.last-site.first-18)/53+rand()*3;
      const t=side*(73+j*14+rand()*10+6*sin(s*.082+side));
      plant(s,t,8+j*1.8+rand()*10,rand()<.27?2:Math.floor(rand()*2));
    }
    for(const end of [site.first+9,site.last-8])for(let i=0;i<36;i++){
      plant(end+rand()*9-4,side*(6+rand()*73),7+rand()*10,i%4);
    }
  }
  for(const [x,z] of site.groves) {
    for(let i=0;i<9;i++)plant(x+rand()*13-6,z+rand()*9-4,5+rand()*9,i%4);
  }
  for(const [s,t,size,type] of site.trees)plant(s,t,size,type);
}


function* backdrop(b, elevation, rand) {
  // Hazy overlapping ridges, beyond the tree canopy. Only visible inside this landscape.
  for (let layer=0; layer<3; layer++) {
    const r=545-layer*95;
    let last;
    for(let j=0; j<=512;j++) {
      if(j%96===0)yield;
      const phi=2*PI*j/512;
      const crest = .084 + .056*sin(phi*4+layer*3) + .021*sin(14*phi+layer)
        + .014*sin(27*phi-layer) + .007*sin(79*phi) + .003*sin(213*phi) + .007*rand();
      const y=elevation+r*(crest+.072-.059*layer);
      const col=['#96bedb','#7b9fb5','#5a8185'][layer];
      const light=1+.052*cos(phi*25);
      const line=[];
      for(let k=0;k<=10;k++) {
        const v=k/10, a=phi+(1-v)*(.067*sin(8*phi+.88*layer)+.013*cos(23*phi));
        const shade=light+.039*sin(189*phi+v*3.7)+.043*cos(57*phi+v*5+sin(12*phi))
          +.09*rand()+.068*sin(113*phi+v*12+sin(83*phi))-.06;
        const id=b.pt([r*cos(a),elevation-30+(y-elevation+30)*v,r*sin(a)],col,shade+.53*(1-v));
        if(last && k)b.face(last[k-1],line[k-1],id,last[k]);
        line.push(id);
      }
      last=line;
    }
  }
}

export function createRuralSharedAssets() {
  const loader = new T.TextureLoader();
  const load = (name) => {
    const tex = loader.load(new URL('../assets/textures/rural/' + name + '.webp', import.meta.url).href);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    if (name === 'tea') tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  const teaTex = load('tea');
  const riceTex = load('rice');
  const groveTex = load('grove');
  const cloudTex = load('cloud');
  const grainTex = meadowGrain();
  grainTex.wrapS = grainTex.wrapT = T.RepeatWrapping;
  const shadeTex = shadeTexture();
  const contactTex = contactTexture();
  return {
    teaTex, riceTex, groveTex, cloudTex, grainTex, shadeTex, contactTex,
    dispose() {
      [teaTex, riceTex, groveTex, cloudTex, grainTex, shadeTex, contactTex].forEach(t => t.dispose());
    },
  };
}

// The browser director advances this generator on its frame budget; callers
// that build a standalone study can still drain it synchronously.
export function buildCountryside(scene, ground, site, shared = null, opts = {}) {
  const steps=buildCountrysideSteps(scene,ground,site,shared,opts);
  let step;
  do { step=steps.next(); } while(!step.done);
  return step.value;
}
export function* buildCountrysideSteps(scene, ground, site, shared = null, opts = {}) {
  const roadLift = Number.isFinite(opts.roadLift) ? opts.roadLift : 0;
  const h=localGround(ground,site), waterBase=waterPlane(h,site);
  const group=new T.Group();
  group.name=site.id ? ('rural_' + site.id) : 'shimotomi-countryside';
  group.position.set(site.x,0,site.z);
  group.rotation.y=site.yaw-PI*.5;
  (opts.parent||scene).add(group);
  const rng=randomStream(site.seed);
  const sharedGeometry=site.id === "shimotomi_flagship" &&
    new URLSearchParams(globalThis.location?.search).get("teaGeometry") !== "legacy";
  const shoots=sharedGeometry?foliageCards():batch(), paddy=batch();
  const tea=sharedGeometry?hedgeRows():batch(), skyline=batch(), trees=sharedGeometry?foliageCards():batch(), trim=batch();
  const field=batch(), houses=batch(), shade=batch(), clouds=batch();
  for(const plot of (site.tea||[]))yield* plantation(tea,field,h,plot,rng,site);

  // Filter paddies dynamically against live ground height (accommodating real 5m micro-relief)
  const safeRice=(site.rice||[]).filter(([a,b,side,outer])=>{
    for(let s=a;s<=b;s+=Math.max(4,(b-a)/6))for(const d of [5,outer*0.5,outer]){
      const diff=waterBase.level(s,side*d)-h(s,side*d);
      if(diff<-0.75||diff>0.55)return false;
    }
    return true;
  });
  for(const plot of safeRice)yield* riceField(paddy,field,shoots,waterBase,h,plot,rng);

  const floorHeight=(s,t)=>{
    let y=h(s,t)-.154;
    for(let i=0;i<safeRice.length;i++){
      const [a,b,side,outer]=safeRice[i];
      if(s>=a-3&&s<=b+3&&side*t>=3.5&&side*t<=outer+2){
        y=min(y,waterBase.level(s,t)-.14);
      }
    }
    return y;
  };
  for (const side of sides) {
    for(let a=site.first-1;a<site.last;a+=6) {
      if((a-site.first+1)%48===0)yield;
      let before;
      for(let j=0;j<=21;j++){
        const t=side*(3.65+j*6);
        const pts=[a,a+6].map(s=>[s,floorHeight(s,t),t]);
        if(before)field.quad(before[0],before[1],pts[1],pts[0],j>13?'#527c2b':'#82a237',.89,.97);
        before=pts;
      }
    }
  }
  yield* verge(field,shoots,trim,h,rng,site,roadLift);
  yield* grove(trees,shade,h,rng,site,opts.roadMask);
  yield* backdrop(skyline,h(0,0),randomStream(site.seed));
  yield;
  for (let j=0;j<14;j++){
    const a=j*2*PI/14-.16+.13*sin(j*17), w=58+rng()*82, height=32+rng()*72;
    const top=height+w*(.69+.24*cos(a*7));
    const pt=(d,y)=>[355*cos(a)+d*sin(a),y,355*sin(a)-d*cos(a)];
    clouds.quad(pt(-w,height),pt(w,height),pt(w,top),pt(-w,top),'#ffffff',.81,1.19,j%2 ? [1,0,0,1] : [0,0,1,1]);
  }
  const useFarmInterior=cityInteriorEnabled(globalThis.location?.search);
  const farmWindowBatch=useFarmInterior ? createInteriorWindowBatch(group) : null;
  for(const [s,t,k,col] of (site.farms||[]))farm(houses,s,h(s,t),t,k,col,farmWindowBatch?.add);
  const farmInteriorMesh=farmWindowBatch?.build();

  const basic=(options={})=>new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false,...options});
  const ownTextures=!shared;
  const assets=shared||createRuralSharedAssets();
  const earth=basic({map:assets.grainTex}), greens=basic({map:assets.teaTex}), wood=basic(), ridge=basic();
  const leaf=basic({map:assets.groveTex,alphaTest:.42});
  const add=(b,m,n)=>{const obj=b.mesh(m,n);group.add(obj);return obj;};
  yield;
  const fields=add(tea,greens,'tea-hedges');
  yield;
  const distant=add(skyline,ridge,'mist-ridges');
  const vapor=basic({map:assets.cloudTex,depthWrite:false,transparent:true,fog:false});
  const cloudLayer=add(clouds,vapor,'summer-cloudbanks');
  const forest=add(trees,leaf,'broadleaf-groves');
  yield;
  const buildings=add(houses,wood,'farmhouses');
  add(trim,wood,'verge-rails');
  add(field,earth,'field-banks');
  const blades=basic({map:assets.riceTex,alphaTest:.39});
  yield;
  const reeds=add(shoots,blades,'rice-and-flowers');
  yield;
  add(shade,basic({map:assets.shadeTex,transparent:true,opacity:.73,depthWrite:false}),'leaf-shade');
  const contact=new T.Mesh(new T.PlaneGeometry(2.9,5.48),
    new T.MeshBasicMaterial({map:assets.contactTex,opacity:.84,transparent:true,depthWrite:false,toneMapped:false}));
  contact.name='lane-contact';
  const inverse=group.quaternion.clone().invert();
  group.add(contact);

  let millBody=null, millSails=null;
  const mirrorSources=[fields,distant,cloudLayer,forest,buildings];
  if(site.mill){
    const [s,t]=site.mill;
    const built=windmill(wood);
    millBody=built.body;
    millSails=built.sails;
    millBody.position.set(s,h(s,t),t);
    millBody.rotation.y=-1.04+(site.seed%7)*0.11;
    group.add(millBody);
    mirrorSources.push(millBody,millSails);
  }

  const mirror=safeRice.length>0 ? paddyMirror(scene,group,mirrorSources,waterBase) : null;
  const water=mirror ? add(paddy,mirror.material,'sky-paddies') : null;
  const palettes={
    morning:['#fff6d4','#ffeece','#fff1cf','#ffebea'],
    noon:['#ffffff','#ffffff','#ffffff','#ffffff'],
    evening:['#b59274','#ad9b96','#ffc1a2','#c896a6'],
    night:['#47547a','#526388','#6a7a9b','#364773'],
  };
  let time=0;
  return {
    hasWater:!!water,
    update(dt,camera,renderer,tod,range,carShadow) {
      reeds.visible=!!blades.map.image;
      forest.visible=!!leaf.map.image;
      cloudLayer.visible=!!vapor.map.image;
      fields.visible=!!greens.map.image;
      contact.visible=false;
      if(carShadow?.visible){
        const q=contact.position.copy(carShadow.position).sub(group.position).applyQuaternion(inverse);
        contact.visible=q.x>site.first && q.x<site.last && abs(q.z-centre(q.x,site))<3.1;
        q.y+=.032+roadLift;
        contact.quaternion.copy(inverse).multiply(carShadow.quaternion);
      }
      time+=dt;
      if(millSails)millSails.rotation.z=.42+time*.37;
      const [land,foliage,plaster,sky]=palettes[tod]||palettes.noon;
      earth.color.set(land); greens.color.set(land);
      blades.color.set(land);
      vapor.color.set(tod==='evening'?'#ffb096':tod==='night'?'#324168':'#ffffff');
      vapor.opacity=(tod==='night' ? .23 : tod==='evening' ? .53 : .82)*(1-smooth((range-130)/125));
      if(farmInteriorMesh)farmInteriorMesh.material.uniforms.windowLight.value=tod==='night'?1:tod==='evening'?.78:tod==='morning'?.28:.18;
      leaf.color.set(foliage); wood.color.set(plaster); ridge.color.set(sky);
      distant.position.y=-190*max(smooth((range-130)/130),smooth((camera.position.y-waterBase.base-8)/48));
      distant.visible=range<275;
      if(mirror && water)mirror.draw(renderer,camera,water,tod,time);
    },
    dispose() {
      mirror?.dispose();
      group.removeFromParent();
      const materials=new Set();
      group.traverse(obj=>{
        obj.geometry?.userData.table?.dispose();
        obj.geometry?.dispose();
        if(obj.material)materials.add(obj.material);
      });
      for(const material of materials){
        material.dispose();
      }
      if(ownTextures)assets.dispose();
      group.clear();
    },
  };
}

// A self-contained roadside scene. Nothing gets built until the matching city elevation is ready.
export function createCountryside(scene, town, site=SITE) {
  let active;
  return {
    update(dt, camera, renderer, tod, carShadow) {
      const p=camera.position;
      const range=Math.hypot(p.x-site.x,p.z-site.z);
      if(range>430){active?.dispose();active=null;return;}
      if(!active && range<365 && town.getCityRoads()?.isReady())active=buildCountryside(scene,town.getGroundY,site);
      active?.update(dt,camera,renderer,tod,range,carShadow);
    },
    dispose(){active?.dispose();active=null;},
  };
}
