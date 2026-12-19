// 炉ノ窪 | A borrowed town. Worn brick, cold ironwork and a sun wheel in the apse.
// Local, seeded geometry: no network assets, no offscreen scene, no extra light.
import * as T from './vendor/three.module.min.js';
import {CHURCH} from './refuge-site.js';
import {Batch} from './geometry.js';
import {rng, TAU, heightAt, smooth} from './world.js';

const coal=0x352d31, brass=0xbe9252, copper=0xae6037, verdigris=0x487875,
  oak=0x76503d, rust=0x814836, ash=0x514648, mortar=0x8a7664, sandstone=0xc9ac84;
const PI=Math.PI;

function arch(b,x,y,z,r,segments,start,end,w,tint,depth=.28){
  for(let i=0;i<segments;i++){
    const a=start+(end-start)*i/segments;
    const h=(end-start)/segments;
    b.box(i%5?tint:mortar,x+r*Math.cos(a+h*.5),y+r*Math.sin(a+h*.5),z,
      w,2*r*Math.tan(h*.5)*.982,depth,0,0,a+h*.5,3);
  }
}
function apse(b,flagstones){
  const rand=rng(337),bank=[0x907362,0x846350,0x986952,0x79594b,0xa67d5d];
  // Stepped silhouette: the north aisle and roof have fallen, the east pier still stands.
  const heights=[4.2,6.3,7.7,8.6,9.3,10.4,10.96,10.6,11.75,11.27,10.4,9.5,9.94,8.6,8.3,7.35];
  for(let i=0;i<16;i++){
    const x=(i-7.5)*.685,h=heights[i];
    b.box(bank[i%5],x,h*.5-.41,0,.689,h+.82,1,0,0,0,3);
    b.box(mortar,x,h+.04,-.04,.73,.23,1.12,.02,0,.22*(rand()-.5),3);
    for(let j=0;j<h/.395;j++){
      const y=j*.394+.14;
      if(Math.hypot(x,y-6.45)<2.73||rand()<.40)continue;
      b.box(bank[(rand()*5)|0],x+.055*(rand()-.5),y,-.499,.63,.357,.06+rand()*.08,0,0,0,3);
    }
  }
  for(const [x,h] of [[-5.22,5.23],[-3.65,8.46],[3.65,9.68],[5.22,10.38]]){
    b.box(ash,x,h*.49,-.61,.82,h,1.16,0,0,0,3);
    for(let j=0;j<h-.45;j+=.67)b.box(j%2<1?mortar:0xa18c72,x,j+.26,-.74,.84,.63,1.08,0,0,0,3);
    for(const [w,y,t] of [[1.35,.26,.71],[1.13,.76,.24],[1.17,3.14,.21],[1.14,h,.21],[1,h+.24,.29]]){
      b.box(sandstone,x,y,-.69,w,t,w+.27,0,0,0,3);
    }
  }
  // Rose and three bricked-up lancets framed in chipped stone.
  b.cyl(coal,0,6.45,-.62,3.26,.19,48,PI*.5);
  for (const [r,w,z,c] of [[3.16,.26,-.79,mortar],[2.97,.09,-.91,sandstone],[2.845,.17,-.77,0x463632]]){
    arch(b,0,6.45,z,r,32,0,TAU,w,c);
  }
  b.box(mortar,0,3.07,-.66,7.15,.28,.8,0,0,0,3);
  b.box(sandstone,0,3.25,-.65,7.21,.12,.92,0,0,0,3);
  for(const x of [-2.09,0,2.09]){
    b.cyl(coal,x,1.81,-.612,.75,.19,16,PI*.5);
    b.box(coal,x,.92,-.63,1.51,1.8,.16);
    arch(b,x,1.81,-.74,.83,10,0,PI,.22,0xa89378);
    for(const sign of [-1,1]){
      b.box(mortar,x+.84*sign,.85,-.73,.21,1.91,.33,0,0,0,3);
      b.box(oak,x+.34*sign,.92,-.738,.56,1.8,.12,0,0,.035*sign,2);
    }
    for(let j=0;j<3;j++)b.box(j===1?ash:oak,x,1+j*.41,-.85,1.56,.19,.119,0,0,j===1?.51:-.1,2);
  }
  // Roof ribs and slate remnants stop short of the rose. A single brass bell still hangs.
  b.beam(ash,[-4.7,8.35,-.93],[.69,12.04,-.93],.31,.26,2);
  b.beam(oak,[-4.5,8.25,-.94],[.75,11.87,-.94],.15,.33,2);
  b.beam(oak,[.48,12,-.95],[3.6,9.95,-.95],.24,.35,2);
  for(let i=0;i<7;++i)b.box(i===4?rust:ash,-2.79+i*.388,9.86+i*.268,-.12,.46,.1,2+rand()*1.84,0,0,.603);
  for(const x of [3.68,5.24])b.box(mortar,x,10.11,-.62,.57,3.32,.65,0,0,0,3);
  arch(b,4.46,11.75,-.62,.78,10,0,PI,.56,mortar,.78);
  b.box(oak,4.46,11.84,-.64,1.58,.16,.18,0,0,-.07,2);
  b.cyl(coal,4.46,11.53,-.67,.065,.64,7);
  for(const [y,r,h] of [[11.45,.2,.11],[11.24,.31,.36],[11.03,.39,.11],[10.95,.48,.1],[10.8,.09,.2]])b.cyl(brass,4.46,y,-.67,r,h,10);

  // A fractured stone floor, low walls, collapsed pews: the open aisle stays clear.
  b.box(ash,0,-.19,-4.5,10.43,.4,8.44,0,0,0,3);
  for(let k=-3;k<=3;k++)b.box(k%2?mortar:0x9e8772,1.3*k,-.29,-8.91,1.28,.35,.64,0,.02*k,0,3);
  for(let row=0;row<9;row++)for(let col=0;col<9;col++){
    const x=(col-4)*1.147;
    if((row>=7&&rand()<.24&&col!==4)||row===8&&col<=1)continue;
    flagstones.push([x,-1.12-row*.89]);
    b.box([0x958478,0x88786e,0x968572,0xa29079][rand()*4|0],x,.036,-1.12-row*.89,1.115,.064,.862,0,(rand()-.5)*.028,0,3);
  }
  for(const s of [-1,1]){
    const h=s<0?1.38:3.29;
    for(let j=0;j<7;++j){
      const y=h*(1-j*.136)+.4*rand();
      b.box(bank[j%5],s*5.21,y*.5-.32,-1.72-j*.98,.61,y+.57,1,0,0,0,3);
      b.box(mortar,s*5.2,y,-1.72-j*.98,.69,.16,1,.06*rand(),0,.04,3);
    }
    b.box(mortar,s*5.18,h*.62,-5.66,.81,h*1.57,.9,0,0,0,3);
    b.box(sandstone,s*5.18,h*1.34,-5.66,1.08,.29,1.21,0,0,0,3);
    b.beam(ash,[s*5,5.45+s*1.47,-1],[s*5,1.54,-6.45],.22,.18,2);
    for(let i=0;i<25;i++){
      const a=(rand()-.5)*.51,x=s*(3.96+.94*rand()),y=.19+rand()*.19,z=-.94-6.78*rand(),yaw=rand()*PI;
      if(s<0&&i<4)continue; // The four cleared rubble pieces pay for the mended cloth.
      b.box(bank[i%5],x,y,z,.44,.25,.72,a,yaw,a+.13,3);
    }
    for(const z of [-2.75,-5.27]){
      const x=3.9*s,a=z< -4?-.27*s:.08*s;
      b.box(oak,x,.63,z,1.82,.13,.55,0,a,.04,2);
      b.box(0x644434,x,.99,z-.32,1.85,.53,.11,-.2,a,s<0?.04:.16,2);
      for(const i of [-1,1])b.box(ash,x+.61*i,.34,z-.61*i*a,.12,.62,.53,.06,a,.06,2);
    }
  }
}
// Shared circular pattern for the glass and the light on the flagstones.
// Offsets use the clock only, not a second camera or a shadow-map pass.
function roseMap(){
  const cv=document.createElement('canvas');cv.width=cv.height=512;
  const c=cv.getContext('2d'),rand=rng(29007);
  c.translate(256,256);c.fillStyle='#181d30';c.fillRect(-256,-256,512,512);
  c.lineJoin='round';c.strokeStyle='#241d2c';
  function lead(col,w=3.6){
    c.fillStyle=col;c.fill();c.lineWidth=w;c.stroke();
  }
  function circle(x,y,r,col,w){
    c.beginPath();c.arc(x,y,r,0,TAU);lead(col,w);
  }
  function petal(y1,y2,w,col){
    c.beginPath();c.moveTo(0,y1);c.bezierCurveTo(w,y1+(y2-y1)*.45,w,y2-18,0,y2);
    c.bezierCurveTo(-w,y2-18,-w,y1+(y2-y1)*.45,0,y1);lead(col);
  }
  for(let i=0;i<48;i++){
    c.rotate(TAU/48);c.beginPath();c.arc(0,0,247,-PI/48,PI/48);
    c.arc(0,0,208,PI/48,-PI/48,true);c.closePath();
    lead(['#f09d41','#983749','#53bbb9','#365f9c'][i%4],4);
    if(i%2===0)circle(226,0,8.8,'#ffdf88',2);
  }
  circle(0,0,206,'#efd494');circle(0,0,198,'#144275');
  for(let k=0;k<12;k++){
    c.rotate(TAU/12);petal(67,197,49,k%2?'#308dcc':'#60ddd8');
    petal(91,179,28,k%2?'#8bf9ee':'#207cba');
    c.save();c.rotate(PI/12);
    circle(0,178,22,'#b84251');circle(0,178,12,'#ffb453',2.8);
    petal(31,158,29,'#e85735');petal(32,124,17,'#ffcf63');c.restore();
  }
  circle(0,0,76,'#963147');circle(0,0,67,'#f6a143');
  for(let j=0;j<12;j++){
    c.rotate(TAU/12);petal(17,64,14,'#fff6ab');
  }
  circle(0,0,24,'#fffde7');
  for(let k=0;k<2100;k++){
    c.fillStyle=rand()>.5?'#ffface1f':'#35162932';c.fillRect(512*rand()-256,512*rand()-256,7*rand(),1+8*rand());
  }
  const sun=c.createRadialGradient(0,0,0,0,0,183);sun.addColorStop(0,'#fffbbece');sun.addColorStop(.45,'#ffd87446');sun.addColorStop(1,'#ffe98200');
  c.fillStyle=sun;c.fillRect(-256,-256,512,512);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=2;
  return tex;
}
export function hearth(scene,material){
  const {x:cx,z:cz,yaw}=CHURCH,cy=heightAt(cx,cz),b=new Batch();
  const precinct=new T.Group();precinct.name='朽ちた聖堂跡';precinct.position.set(cx,cy,cz);precinct.rotation.y=yaw;scene.add(precinct);
  const flagstones=[];
  apse(b,flagstones);
  const shell=b.mesh(material,'炉ノ窪｜崩れた石の側廊');precinct.add(shell);
  const map=roseMap();
  const disk=new T.Mesh(new T.CircleGeometry(2.81,48),new T.MeshBasicMaterial({map}));
  disk.rotation.y=PI;disk.position.set(0,6.45,-.766);disk.name='壊れなかった薔薇窓';precinct.add(disk);
  // Clip the projection to the individual stones; the missing ones and grout stay dark.
  const points=[],poolGeometry=new T.BufferGeometry();
  for(const [x,z] of flagstones){
    for(const [u,v] of [[-1,-1],[-1,1],[1,-1],[1,-1],[-1,1],[1,1]])
      points.push(x+.54*u,0,z+.417*v);
  }
  poolGeometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const light={rose:{value:map},shift:{value:new T.Vector2()},strength:{value:0}};
  const pool=new T.Mesh(poolGeometry,new T.ShaderMaterial({uniforms:light,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec2 stone;
      void main(){
        stone=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 stone;uniform sampler2D rose;uniform vec2 shift;uniform float strength;
      void main(){
        vec2 q=(stone-shift)/vec2(-5.44,6.47);
        float edge=1.-smoothstep(.34,.5,length(q));
        gl_FragColor=vec4(texture2D(rose,q+.5).rgb,strength*edge);
        #include <colorspace_fragment>
      }`
  }));
  pool.name='割れた敷石に落ちる色';pool.position.set(0,.073,0);pool.renderOrder=1;precinct.add(pool);
  return (s,camera)=>{
    const dist=Math.hypot(camera.position.x-cx,camera.position.z-cz);
    shell.visible=dist<195;
    disk.visible=dist<170;
    const local=1-smooth(47,77,dist);
    const transmission=local*(.07+1.19*s.day+.37*Math.exp(-((s.hour-17)**2)/3));
    // Let the colored rose read beyond the gate as a small return landmark.
    // The near glass and the separate projection on the stones stay unchanged.
    const dim=1-smooth(.15,.64,s.day);
    const distant=(1-local)*(1-smooth(117,156,dist))*dim*(.14+.42*Math.exp(-((s.hour-18.65)**2)/2.2));
    disk.material.color.setScalar(s.thermal?.085:transmission+distant);
    const sun=smooth(8.4,11,s.hour)*(1-smooth(16.5,18.8,s.hour));
    const moon=(1-s.day)*.20;const beam=Math.max(sun,moon)*local;
    pool.visible=!s.thermal && beam>.002;
    light.strength.value=.53*beam;
    light.shift.value.set(.63*Math.sin((s.hour-12)*.22),-4.84-.47*Math.sin((s.hour-14)*.28));
  };
}
