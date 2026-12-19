import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

// All solids share a material and all instances of each solid share geometry.
// No texture requests, transparent sprites, rigid-body solver, or extra lights.
export function createPropCrushArt(T,scene,heightAt,places){
  const root=new T.Group();root.name='roadside-crush';scene.add(root);
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.13,roughness:.84,flatShading:true});
  const po=new T.Object3D(),parts=[],meshes=[],resources=new Set();
  const box=(x,y,z,X,Y,Z,c,rz=0,ry=0,rx=0)=>{
    part(new T.BoxGeometry(X,Y,Z),x,y,z,c,rx,ry,rz);
  };
  function part(g,x,y,z,color,rx=0,ry=0,rz=0){
    const c=new T.Color(color),n=g.attributes.position.count,col=new Float32Array(n*3);
    for(let i=0;i<n;i++)c.toArray(col,i*3);
    g.setAttribute('color',new T.BufferAttribute(col,3));
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(1,1,1)));
    parts.push(g);
  }
  function cyl(x,y,z,rt,rb,h,c,n=12){part(new T.CylinderGeometry(rt,rb,h,n),x,y,z,c);}
  function finish(){const g=mergeGeometries(parts);for(const p of parts)p.dispose();parts.length=0;resources.add(g);return g;}
  const wood=['#88643e','#ab8354','#ac7948','#966e43','#bb9860'];
  const pale='#e9c38a',dark='#59432e',iron='#596062',paint='#94533c',paint2='#b36b45',label='#e7d8b2';
  // Slatted sides with open seams, end battens and one crossed shipping brace.
  for(let i=0;i<5;i++){
    const x=(i-2)*.291;
    box(x,1.035,0,.282,.096,1.12,wood[i]);box(x,.53,.54,.28,.98,.081,wood[i]);
    box(x,.53,-.54,.28,.98,.081,wood[(i+2)%5]);
  }
  for(const side of [-1,1]){
    for(let j=0;j<3;j++)box(side*.728,.23+j*.303,0,.082,.287,1.12,wood[(j+1)%5]);
    for(const y of [.13,.925])box(0,y,side*.596,1.54,.146,.076,dark);
    box(0,.532,side*.644,1.58,.117,.056,wood[4],side*.46);
    box(side*.754,.545,-.34,.065,.96,.115,dark);
  }
  box(-.34,.7,.599,.23,.18,.018,label);box(-.34,.7,.612,.09,.08,.012,dark);
  const crate=finish();
  // A dented, banded workshop drum. Its ochre/cream strip reads from overhead.
  cyl(0,.66,0,.51,.50,1.22,paint);cyl(0,.77,0,.515,.515,.22,paint2);
  for(const y of [.075,.355,.962,1.275])cyl(0,y,0,.529,.529,.055,iron);
  cyl(0,1.287,0,.497,.497,.041,'#795d4a');cyl(.22,1.319,.09,.08,.08,.037,iron,8);
  box(0,.66,.501,.265,.245,.025,label);box(0,.661,.519,.131,.044,.012,dark,0);
  const drum=finish();
  // The footprint remains readable long after the flying fragments are gone.
  for(let i=0;i<5;i++)box((i-2)*.245,.055+(i%2)*.036,(i%3-1)*.1,.24,.071,.9+i*.078,wood[i],(i%3-1)*.035,(i-2)*.21);
  box(.12,.13,.06,1.31,.084,.123,pale,0,.51,.04);box(-.39,.16,-.15,.66,.067,.08,dark,.07,-.76);
  const woodHeap=finish();
  // Alternating ring offsets give the collapsed shell a buckled silhouette,
  // rather than simply swapping in a scaled cylinder.
  for(const [x,y,z,rt,rb,h,c] of [
    [.04,.038,0,.53,.49,.069,iron],[-.02,.104,0,.49,.52,.091,paint],
    [-.13,.166,.038,.56,.45,.076,paint2],[-.115,.208,.046,.51,.56,.055,iron],
    [-.065,.245,.014,.43,.5,.073,paint]]){
    cyl(x,y,z,rt,rb,h,c);
  }
  cyl(-.064,.282,.013,.43,.44,.019,'#58483c');const drumHeap=finish();
  // Deliberately irregular splinters: one end has exposed, light end grain.
  box(0,0,0,1,.12,.216,wood[2]);box(.437,.009,0,.124,.127,.223,pale,0,.11);const splinter=finish();
  cyl(0,0,0,.51,.51,.05,'#b9c2b8');cyl(0,.025,0,.439,.439,.022,'#cca979');
  cyl(0,-.031,0,.423,.423,.013,'#9a998b');
  cyl(.19,.048,.043,.070,.070,.026,iron,8);const lid=finish();
  // Each split seam retains the curved profile of the drum.
  for(let i=0;i<3;i++){
    const theta=(i-1)*.48;
    box(.48*Math.sin(theta),.027*Math.abs(i-1),.48*(Math.cos(theta)-1),.257,.22,.055,
      i===0?paint2:paint,0,theta);
    box(.48*Math.sin(theta),.127+.027*Math.abs(i-1),.48*(Math.cos(theta)-1),.252,.031,.065,iron,0,theta);
  }
  const strip=finish();
  function batch(name,g,limit){
    const mesh=new T.InstancedMesh(g,material,limit);mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;root.add(mesh);meshes.push(mesh);return mesh;
  }
  const liveWood=batch('crush-intact-wood',crate,places.length),liveDrum=batch('crush-intact-drum',drum,places.length);
  const lowWood=batch('crush-wood-remains',woodHeap,32),lowDrum=batch('crush-drum-remains',drumHeap,32);
  const flyingWood=batch('crush-flying-splinters',splinter,38),flyingLid=batch('crush-flying-lids',lid,6),flyingBand=batch('crush-flying-seams',strip,16);
  const clouds=[{m:flyingWood,cap:38,q:[]},{m:flyingLid,cap:6,q:[]},{m:flyingBand,cap:16,q:[]}];
  const broken=new Set(),remains=[];
  function place(m,index,x,y,z,yaw,rx=0,rz=0,sx=1,sy=sx,sz=sx){
    po.position.set(x,y,z);po.rotation.set(rx,yaw,rz,'YXZ');po.scale.set(sx,sy,sz);po.updateMatrix();
    m.setMatrixAt(index,po.matrix);
  }
  function count(m,n){m.count=n;m.visible=n>0;m.instanceMatrix.needsUpdate=true;}
  function sync(){
    let a=0,b=0;
    for(const p of places){
      if(broken.has(p.id)||p.kind==='pallet')continue; // existing GLB renders intact pallets
      const y=heightAt(p.x,p.z)-.025;
      if(p.kind==='wood')place(liveWood,a++,p.x,y,p.z,p.yaw,0,0,p.s);
      else place(liveDrum,b++,p.x,y,p.z,p.yaw,0,0,p.s);
    }
    count(liveWood,a);count(liveDrum,b);a=0;b=0;
    for(const p of remains){
      const y=heightAt(p.x,p.z)+.018;
      if(p.kind!=='drum')place(lowWood,a++,p.x,y,p.z,p.yaw,0,0,p.s);
      if(p.kind!=='wood'){
        place(lowDrum,b++,p.x,y+(p.kind==='pallet'?.13:0),p.z,p.yaw+.37,0,0,p.s);
        if(p.kind==='pallet')place(lowDrum,b++,p.x+.56*p.s,y+.14,p.z+.32*p.s,p.yaw-.86,0,0,p.s*.82);
      }
    }
    count(lowWood,a);count(lowDrum,b);
  }
  sync();
  function burst(p){
    if(broken.has(p.id))return false;
    broken.add(p.id);if(remains.length>=16)remains.shift();remains.push(p);sync();
    let seed=13;for(const k of p.id)seed=Math.imul(seed,33)^k.charCodeAt(0);
    const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    function toss(type){
      const {q,cap}=clouds[type];if(q.length>=cap)q.shift();
      // Kick fragments out around the tracks so they read beyond the hull.
      const sign=type===1&&p.side?p.side:(rnd()<.5?-1:1),side=sign*(type===1?5.1+rnd()*1.6:2.2+rnd()*4.8),
        forward=.8+rnd()*2.1+Math.min(9,(p.speed||0)*(type===1?.38:.13)),off=sign*(.32+rnd()*.36),
        x=p.x+p.dz*off,z=p.z-p.dx*off;
      q.push({x,y:heightAt(x,z)+p.s*(type===1?1.24:.52+rnd()*.41),z,
        vx:p.dx*forward+p.dz*side,vz:p.dz*forward-p.dx*side,vy:(type===1?5.95:2)+rnd()*2.8,
        a:0,life:type===1?2.05:.95+rnd()*.58,rx:rnd()*.49,rz:rnd()*.3,yaw:p.yaw+rnd()*5,
        spin:sign*(type===1?7+rnd()*3:4+rnd()*7),size:p.s*(type===1?.99:.41+rnd()*.68),bounces:0});
    }
    if(p.kind!=='drum')for(let i=0;i<(p.kind==='wood'?11:4);i++)toss(0);
    if(p.kind!=='wood'){toss(1);for(let i=0;i<5;i++)toss(2);}
    update(0);return true;
  }
  function update(dt){
    if(!Number.isFinite(dt)||dt<0)return;dt=Math.min(.12,dt);
    for(let type=0;type<clouds.length;type++){
      const {m,q}=clouds[type];if(!q.length&&!m.count)continue;let n=0;
      for(const o of q){
        if((o.a+=dt)>=o.life)continue;
        o.x+=o.vx*dt;o.z+=o.vz*dt;o.y+=o.vy*dt;o.vy-=11.6*dt;
        let ground=heightAt(o.x,o.z)+(type===1?.19:.065)*o.size;
        if(o.y<=ground){
          o.y=ground;
          if(o.vy<-1.25&&o.bounces<2){o.vy*=-.27;o.vx*=.64;o.vz*=.64;o.bounces++;}
          else{o.vy=0;o.vx*=Math.exp(-8*dt);o.vz*=Math.exp(-8*dt);o.spin*=Math.exp(-8*dt);}
        }
        o.rx+=dt*o.spin;o.yaw+=dt*o.spin*.54;o.rz+=dt*o.spin*.17;
        const f=o.size*Math.min(1,(o.life-o.a)/.25);
        place(m,n,o.x,o.y,o.z,o.yaw,o.rx,o.rz,f);q[n++]=o;
      }
      q.length=n;count(m,n);
    }
  }
  function dispose(){root.removeFromParent();for(const m of meshes)m.dispose();for(const g of resources)g.dispose();material.dispose();}
  return {update,burst,dispose};
}
