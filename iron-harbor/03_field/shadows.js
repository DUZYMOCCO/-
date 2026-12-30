import {surveys} from './waste-art.js';
import {RELAY} from './linebox.js';
import * as T from './vendor/three.module.min.js';
import {trees,structures,dressing,stones,clamp,heightAt,rng} from './world.js';
// Keep the existing falloffs, but use each light's own origin for its occluders.
export const yardLamps=Object.freeze([
  Object.freeze([-5,-2,2.75,.0048]),
  Object.freeze([6,-11,2.85,.016]),
]);
const yardAtlas=[0,-8,1/56];
const yardCasterKinds=new Set(['CarSedan','CarKeiTruck','FurnPalletDrums']);
const yardBounds=[-28,-36,28,20];
export function yardShadowTip(lamp,ground,top){
  const [lx,ly,lz]=lamp,[x,y,z]=ground;
  const distance=Math.hypot(x-lx,z-lz);
  const fraction=Math.min(top/Math.max(.45,ly-y-top),8/Math.max(.01,distance));
  return [x+(x-lx)*fraction,z+(z-lz)*fraction];
}
function hull(points){
  const p=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const half=(xs)=>{const h=[];for(const x of xs){while(h.length>1&&cross(h.at(-2),h.at(-1),x)<=0)h.pop();h.push(x);}return h.slice(0,-1);};
  return half(p).concat(half(p.reverse()));
}
function prepareYardShadows(uniforms,cases){
  const size=192,cv=document.createElement('canvas');cv.width=cv.height=size;
  const c=cv.getContext('2d',{alpha:false});c.fillStyle='#fff';c.fillRect(0,0,size,size);
  const tex=new T.CanvasTexture(cv);tex.flipY=false;
  uniforms.yardShade={value:tex};uniforms.yardShadeBox={value:new T.Vector3(...yardAtlas)};
  uniforms.yardLampA={value:new T.Vector3(yardLamps[0][0],yardLamps[0][1],yardLamps[0][3])};
  uniforms.yardLampB={value:new T.Vector3(yardLamps[1][0],yardLamps[1][1],yardLamps[1][3])};
  // Independent visibility masks: red for the west pool, green for the east.
  // Darken only the lane being painted; overlapping shadows do not erase the other light.
  const worldToPixel=([x,z])=>[(x-yardBounds[0])*size/56,(z-yardBounds[1])*size/56];
  const props=dressing.filter(o=>yardCasterKinds.has(o.name)&&
    o.x>yardBounds[0]+2&&o.x<yardBounds[2]-2&&o.z>yardBounds[1]+2&&o.z<yardBounds[3]-2);
  let frameProps=null,stamp=null;
  return (s)=>{
    // The prop set normally changes only when an object breaks or a save is loaded.
    const sets=s.crushedProps;const n=sets?.size;
    if(frameProps?.[0]===sets&&frameProps?.[1]===n&&stamp!==null)return;
    frameProps=[sets,n];
    const key=props.map(o=>o.propId&&s.crushedProps?.has(o.propId)?'0':'1').join('');
    if(key===stamp)return;stamp=key;
    c.globalCompositeOperation='source-over';c.filter='none';c.fillStyle='#fff';c.fillRect(0,0,size,size);
    c.globalCompositeOperation='darken';
    yardLamps.forEach(([lx,lz,height,falloff],lane)=>{
      const lamp=[lx,heightAt(lx,lz)+height,lz];
      for(const o of props){
        if(o.propId&&s.crushedProps?.has(o.propId))continue;
        const dist=Math.hypot(o.x-lx,o.z-lz);
        if(Math.exp(-falloff*dist*dist)<.10)continue;
        const [w,d,h]=cases[o.name].map(v=>v*o.s);
        const sin=Math.sin(o.yaw),cos=Math.cos(o.yaw),y=heightAt(o.x,o.z);
        const foot=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j])=>
          [o.x+(i*w*cos+j*d*sin)*.5,o.z+(-i*w*sin+j*d*cos)*.5]);
        const tip=foot.map(([x,z])=>yardShadowTip(lamp,[x,y,z],h));
        const poly=hull(foot.concat(tip)).map(worldToPixel);
        if(!poly.length)continue;
        c.filter='blur(1.05px)';c.fillStyle=lane?'#ff68ff':'#68ffff';
        c.beginPath();c.moveTo(...poly[0]);for(const p of poly.slice(1))c.lineTo(...p);c.closePath();c.fill();
      }
    });
    c.filter='none';c.globalCompositeOperation='source-over';tex.needsUpdate=true;
  };
}

// Analytic ground occlusion in a small moving atlas. No depth camera and no second scene pass.
// Contact is static at the roots; the projected silhouettes follow the same solar vector as the sky.
export function prepareShadows(uniforms){
  const size=1024,span=166;
  const cv=document.createElement('canvas');cv.width=size;cv.height=size;
  const c=cv.getContext('2d',{alpha:false});
  const tex=new T.CanvasTexture(cv);tex.flipY=false;tex.generateMipmaps=true;tex.anisotropy=2;
  uniforms.localShade={value:tex};uniforms.shadeBox={value:new T.Vector3()};
  uniforms.track={value:new T.Vector4()};uniforms.lamps={value:new T.Vector4()};
  const cases={
    lighter:[5.1,11.65,3.02],pilothouse:[4.45,3.72,5.35],linebox:[3.62,2.52,4.3],apse:[11.1,1.25,10.3],pier:[1.25,7.55,2.2],boiler:[2.69,2.7,4.9],
    repair:[8.7,7.37,5.35],mill:[8.7,7.37,5.35],shack:[7.6,7.45,4.19],
    salt:[7.6,7.47,5.09],steam:[7.65,7.44,4.1],well:[5.74,3,5],log:[6.4,3.35,1.9],rack:[5.9,3.55,1.9],
    water:[4.1,4.1,8.6],broken:[4.1,4.1,8.6],wreck:[7.32,3.41,3.27],
    CarSedan:[2,4.2,1.16],CarKeiTruck:[1.69,3.42,1.32],CarVan:[2.14,4.34,1.97],FurnPalletDrums:[1.81,1.18,1.2],
    PropGuardrail:[3.5,.33,.68],pile:[3,2.5,.83],
  };
  const updateYard=prepareYardShadows(uniforms,cases);
  let lastX=-999,lastZ=-999,lastH=-999,lastRails=-1;
  function poly(pts,col){
    c.beginPath();c.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);
    c.closePath();c.fillStyle=col;c.fill();
  }
  function ellipse(x,z,w,d,yaw,color){
    c.beginPath();c.ellipse(x,z,w,d,yaw,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function line(x,z,X,Z,r,color){
    c.beginPath();c.moveTo(x,z);c.lineTo(X,Z);c.lineWidth=r;c.strokeStyle=color;c.stroke();
  }
  function update(s){
    const x=s.x,z=s.z;
    if(!s.thermal&&s.day<.99&&Math.abs(x)<75&&Math.abs(z+8)<75)updateYard(s);
    uniforms.track.value.set(x,z,Math.cos(s.heading),Math.sin(s.heading));
    const p=uniforms.sunVector.value,dx=clamp(-p.x/Math.max(.48,p.y),-1.58,1.58),dz=clamp(-p.z/Math.max(.48,p.y),-1.56,1.56);
    uniforms.lamps.value.set(dx,dz,s.speed,s.thermal?0:1-s.day);
    const a=Math.round(x/36)*36,b=Math.round(z/36)*36,t=Math.round(s.hour*2);
    const railCount=(s.crushedRails?.size??0)+(s.crushedProps?.size??0);
    if(lastX===a&&lastZ===b&&lastH===t&&lastRails===railCount)return;
    lastX=a;lastZ=b;lastH=t;lastRails=railCount;
    uniforms.shadeBox.value.set(a,b,1/span);
    c.setTransform(1,0,0,1,0,0);c.fillStyle='white';c.fillRect(0,0,size,size);
    c.translate(size*.5,size*.5);c.scale(size/span,size/span);c.translate(-a,-b);
    const near=(u,v,r=8)=>Math.abs(u-a)<span*.5+r&&Math.abs(v-b)<span*.5+r;
    // Reuse the existing half-hour atlas. Only the green channel carries
    // added contacts, so the terrain shader can fade them with the local art.
    for(const {stones,grass} of surveys){
      for(const o of stones)if(near(o.x,o.z,o.r*2)){
        ellipse(o.x+dx*o.r*.46,o.z+dz*o.r*.46,o.r*1.34,o.r*.91,.02,'#ff96ff');
        ellipse(o.x,o.z,o.r*1.19,o.r*.82,.02,'#ff64ff');
      }
      for(const o of grass)if(near(o.x,o.z,1)){
        ellipse(o.x+o.r*.09,o.z,o.r*.51,o.r*.29,.03,'#ffc4ff');
      }
    }
    const close=[];
    function project(x,z,kind,yaw,scale){
      if(!near(x,z,17))return;
      const dims=cases[kind];
      if(!dims){
        const h=kind==='wind'?9.1:kind==='truss'?10.7:7.32;
        if(kind==='gate'){
          for(const sign of [-1,1])line(x+sign*7,z,x+sign*7+h*dx,z+h*dz,.52,'#898989');
          line(x-7+h*dx,z+h*dz,x+7+h*dx,z+h*dz,.67,'#999');
          line(x-2+h*dx,z+h*dz,x+2+h*dx,z+h*dz,1.51,'#919191');
        }else if(kind==='wind'||kind==='truss'||kind==='crane'){
          line(x,z,x+h*dx,z+h*dz,1,'#a4a4a4');
          for(const sign of [-1,1])line(x+sign*1.47,z,x+sign*.3+h*dx,z+h*dz,.33,'#999');
          if(kind==='wind')ellipse(x+h*dx,z+h*dz,2.2,1.2,.21,'#adadad');
        }else{
          line(x,z,x+h*dx,z+h*dz,.22,'#a5a5a5');
          line(x-1.56+h*dx,z+h*dz,x+1.56+h*dx,z+h*dz,.23,'#a5a5a5');
        }
        return;
      }
      const [w,d,h]=dims.map(v=>v*scale);
      const x0=dx*h,z0=dz*h;
      const cos=Math.cos(yaw),sin=Math.sin(yaw),round=kind==='water'||kind==='broken';
      const unit=round?Array.from({length:13},(_,i)=>[Math.sin(i*Math.PI/6.5),Math.cos(i*Math.PI/6.5)]):[[-1,-1],[-1,1],[1,1],[1,-1]];
      const foot=unit.map(([i,j])=>[x+cos*i*w*.5+sin*j*d*.5,z-sin*i*w*.5+cos*j*d*.5]);
      const head=foot.map(([u,v])=>[u+x0,v+z0]);
      if(!round){
        for(let i=0;i<foot.length;i++){
          let j=(i+1)%foot.length;poly([foot[i],foot[j],head[j],head[i]],'#8e8e8e');
        }
      }else for(const [u,v] of foot)line(u,v,u+x0*.7,v+z0*.7,.19,'#969696');
      poly(head,'#8a8a8a');
      close.push(()=>ellipse(x,z,w*.67,d*.65,-yaw,'#737373'));
    }
    for(const [kind,u,v,yaw,s] of structures)project(u,v,kind,yaw,s);
    if(near(-221,-629,30)){
      // Low-resolution projection of the raised steam line in the existing atlas.
      let prev=null;
      for(const [t,h] of [[0,3],[0,6.6],[.07,7.91],[.30,7.91],[.39,9.84],[.6,9.84],[.69,7.91],[.93,7.91],[1,6.6],[1,3]]){
        const a=-223.918+3.38*t+dx*h,b=-619.159-20.365*t+dz*h;
        if(prev)line(prev[0],prev[1],a,b,.9,'#a6a6a6');
        prev=[a,b];
      }
    }
    project(8.8,-250,'lighter',-.48,1);
    project(9.53,-251.33,'pilothouse',-.48,1);
    project(RELAY.x,RELAY.z,'linebox',0,1);
    if(near(0,0,43)){
      project(2.4,24.3,'apse',0,1);
      for(const side of [-1,1]){
        project(2.4+side*5.1,20,'pier',0,1);
        line(8.4*side,-12.94,8.4*side+9.6*dx,-12.94+9.6*dz,.43,'#919191');
      }
      project(-8.97,-11.3,'boiler',0,1);
      project(9.17,-18.13,'boiler',0,.8);
      line(-8.4+9.6*dx,-12.94+9.6*dz,8.4+9.6*dx,-12.94+9.6*dz,1.21,'#999');
    }
    for(const o of dressing)if(!(o.railId&&s.crushedRails?.has(o.railId))&&!(o.propId&&s.crushedProps?.has(o.propId)))project(o.x,o.z,o.name,o.yaw,o.s);
    for(const o of stones)if(near(o.x,o.z,o.r*2)){
      ellipse(o.x+dx*o.h*.27,o.z+dz*o.h*.27,o.r*1.08,o.r*.79,.21,'#ababab');
    }
    for(const o of trees)if(near(o.x,o.z,18)&&!s.crushedProps?.has(o.propId)){
      const h=(o.kind==='TreeCedar'?14:o.kind==='TreeBirch'?9:7)*o.s;
      const u=o.x+dx*h,v=o.z+dz*h;
      line(o.x,o.z,u,v,Math.max(.16,o.s*.39),'#878787');
      const rand=rng(366+(o.x*30|0));
      for(let i=0;i<9;i++){
        const t=.38+rand()*.52,j=o.x+dx*h*t,k=o.z+dz*h*t;
        if(o.kind==='TreeDead')line(j,k,j+(rand()-.5)*3,k+(rand()-.5)*3,.094,'#969696');
        else ellipse(j+(rand()-.5)*3,k+(rand()-.5)*2,.87+rand()*1.07,.36+rand()*1.61,rand()*3,'#9e9e9e');
      }
    }
    for(const fn of close)fn();
    tex.needsUpdate=true;
  }
  return update;
}

