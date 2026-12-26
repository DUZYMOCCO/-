import {Batch} from './geometry.js';
import {SLUICE_Z,SLUICE_RAISE,besideSluice,sluiceReveal,startSluice,walkSluice,sluicePosition,canClaimSluice,takeSluiceScrap,buildSluiceAlcove,buildSluiceLoosePlate,SLUICE_CARGO} from './sluice-alcove.js';
import {SERVICE_NOTE,buildServiceRoom,serviceFork,serviceReveal,startServiceRoom,walkServiceRoom,serviceRoomPosition,canReadServiceMap} from './underground-service-room.js';

const STYLE=`
#underground-gallery{position:fixed;inset:0;z-index:70;pointer-events:none;color:#e6eef0;font:600 15px/1.45 system-ui,sans-serif;}
#underground-gallery[hidden]{display:none}
body.underground-gallery-open #field-hud,body.underground-gallery-open #field-vignette,
body.underground-gallery-open #field-scope,body.underground-gallery-open .adventure-status,
body.underground-gallery-open .adventure-buttons,body.underground-gallery-open .cargo-ribbon{visibility:hidden!important;}
#underground-gallery .ug-readout{position:absolute;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));max-width:min(70vw,360px);padding:10px 14px;background:#172229e8;border-left:3px solid #a89160;border-radius:4px;pointer-events:none;}
#underground-gallery .ug-title:focus{outline:none;}
#underground-gallery .ug-title{display:block;color:#d6bd86;font-size:17px;letter-spacing:.12em;margin-bottom:4px;}
#underground-gallery .ug-note{display:block;color:#dae4e6;font-weight:550;font-size:13px;}
#underground-gallery .ug-return,#underground-gallery .ug-key{pointer-events:auto;min-height:48px;color:#f3f6f2;background:#2e444df2;border:1px solid #8299a4;border-radius:9px;font:700 15px/1.2 system-ui,sans-serif;touch-action:none;user-select:none;}
#underground-gallery .ug-return{position:absolute;right:max(12px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));padding:8px 11px;}
#underground-gallery .ug-action{position:absolute;left:50%;transform:translateX(-50%);bottom:max(72px,calc(env(safe-area-inset-bottom) + 68px));min-height:46px;min-width:130px;padding:8px 13px;pointer-events:auto;touch-action:manipulation;white-space:nowrap;font:700 14px/1.1 system-ui,sans-serif;color:#322211;background:#e0bc7d;border:1px solid #f5d49b;border-radius:8px;}
#underground-gallery .ug-action[hidden]{display:none}
#underground-gallery .ug-controls{display:grid;grid-template-columns:repeat(2,minmax(52px,66px));gap:6px;position:absolute;bottom:max(14px,env(safe-area-inset-bottom));right:max(12px,env(safe-area-inset-right));}
#underground-gallery .ug-controls.ug-walk{right:auto;left:max(12px,env(safe-area-inset-left));}
#underground-gallery button:focus-visible{outline:3px solid #f1cf7c;outline-offset:2px;}
#underground-gallery .ug-key.held{background:#6c7458;color:white;}
@media(max-width:459px){#underground-gallery .ug-readout{max-width:56vw;padding:8px 10px;}#underground-gallery .ug-title:focus{outline:none;}
#underground-gallery .ug-title{font-size:15px;}#underground-gallery .ug-return{font-size:13px;}#underground-gallery .ug-controls{grid-template-columns:repeat(2,minmax(49px,55px));}}
`;
const mix=(a,b,t)=>a+(b-a)*t,clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const pi=Math.PI;
function floorAt(z){return -smooth(1,20,-z)*1.05-.47*smooth(25,39,-z);}
function build(T){
  const scene=new T.Scene();scene.background=new T.Color(0x0b171a);scene.fog=new T.FogExp2(0x122f37,.018);
  const b=new Batch(),rock=[0x514d45,0x504940,0x5a5347,0x494c48,0x55504b],
    shale=[0x47514c,0x4c534c,0x435557,0x4e5956,0x5a5c4e],stone=0x555650,rust=0x784e3a,iron=0x454b47,zinc=0x888679,
    algae=0x5e735e;
  const rows=[8,3,-2,-6,-10,-14,-18,-22,-26,-31,-37,-44,-51,-58,-64,-72];
  const wallSpan=z=>mix(3.45,21,smooth(14,29,-z))*(1-.34*smooth(62,74,-z));
  const roofHeight=z=>mix(4.1,18,smooth(14,31,-z))*(1-.36*smooth(62,74,-z));
  const middle=z=>4.8*smooth(13,32,-z);
  const q=(z,j,side)=>Math.sin(z*.462+j*1.79+side)*.6+Math.sin(z*.108-j*.61)*.40;
  const split=12;
  const arch=(z,j)=>{
    const a=j*pi/split,r=wallSpan(z),h=roofHeight(z),u=q(z,j,1),v=q(z,j,-1),open=smooth(14,32,-z);
    return [middle(z)+Math.cos(a)*(r+open*u*2.04),floorAt(z)+.04+Math.sin(a)*(h+open*v*1.97),z+(j===0||j===split?0:.51*u)];
  };
  for(let i=1;i<rows.length;i++)for(let j=0;j<split;j++){
    const z=rows[i-1],w=rows[i],A=arch(z,j),B=arch(z,j+1),C=arch(w,j+1),D=arch(w,j);
    const palette=i<7?rock:shale,t=(i*7+j*3)%palette.length;
    b.face(palette[t],0,A,B,i%2?C:D);b.face(palette[(t+(j%3?1:2))%palette.length],0,i%2?A:B,C,D);
  }
  // Close the vault with a receding wall rather than a black unmodelled void.
  const endZ=rows[rows.length-1];
  for(let j=0;j<split;j++){
    const a=arch(endZ,j),c=arch(endZ,j+1);
    const mid=[middle(endZ)-.7,floorAt(endZ)+roofHeight(endZ)*.38,endZ-6.3];
    b.face(shale[(j+3)%5],0,c,a,mid);
  }
  b.face(0x414a44,0,arch(endZ,0),arch(endZ,split),[middle(endZ)-.7,floorAt(endZ)+roofHeight(endZ)*.38,endZ-6.3]);
  const slab=(z,j)=>{
    const x=middle(z)+((j-5)/5)*wallSpan(z)*1.075;
    // Pool depression is a real drop in the rendered floor; walking stays on its concrete lip.
    const pit=smooth(0.75,7.8,x)*smooth(23,33,-z)*(1-smooth(63,71,-z));
    const ripple=Math.abs(x)<3?0:.16*Math.sin(x*.881+z*.69);
    return [x,floorAt(z)-pit*1.25+ripple,z];
  };
  for(let i=1;i<rows.length;i++)for(let j=0;j<10;j++){
    const A=slab(rows[i-1],j),B=slab(rows[i-1],j+1),C=slab(rows[i],j+1),D=slab(rows[i],j);
    b.face(i<7?rock[(i+j)%5]:shale[(i+j)%5],0,A,B,C,D);
  }
  // Old inspection arches. Rivets and spalled blocks share the single opaque draw.
  for(const z of [4,-2,-8,-14,-19]){
    const y=floorAt(z),w=z<=-19?3.42:3.22;
    for(const side of [-1,1]){
      b.box(stone,side*w,y+1.02,z,.43,2.13,.52);
      b.box(zinc,side*w,y+.20,z,.58,.23,.72);
      b.box(rust,side*w,y+1.46,z+.31,.10,.38,.055);
    }
    b.beam(stone,[-w,y+1.94,z],[-w*.56,y+3.13,z],.36,.47);
    b.beam(stone,[-w*.56,y+3.13,z],[w*.53,y+3.13,z],.38,.55);
    b.beam(stone,[w*.53,y+3.13,z],[w,y+1.94,z],.37,.49);
    for(const x of [-1.18,.21,1.75])b.box(iron,x,y+3.09,z+.286,.11,.15,.07);
  }
  // Concrete service shelf down the left bank, with breaks in old yellow stripe.
  for(let i=0;i<18;i++){
    const z=7-i*3.82,y=floorAt(z);
    const w=z<-20?5.42:4.42,x=z<-20?-1.43:-.21;
    b.box([0x57554e,0x595b54,0x53564f][i%3],x,y-.086,z,w,.21,3.68,0,0,0,0);
    if(i>6)b.box(i%3?zinc:0xa59763,x+w*.483,y+.027,z+.28,.12,.031,2.27);
    if(i>7&&i%2===0){
      b.box(iron,x+w*.492,y+.44,z,.095,.87,.12);
      b.beam(rust,[x+w*.492,y+.82,z],[x+w*.492,floorAt(z-3.72)+.82,z-3.72],.072,.085);
    }
  }
  // Pipe network crossing the open basin; broad 45° elbows, seams and bolts.
  const pipe=(a,c,rr=.47,col=algae)=>{
    b.beam(col,a,c,rr,rr,1,9);
    for(const k of [.07,.92]){
      const at=a.map((x,i)=>mix(x,c[i],k)),d=a.map((x,i)=>(c[i]-x)*.025);
      b.beam(iron,at.map((p,i)=>p-d[i]),at.map((p,i)=>p+d[i]),rr*1.17,rr*1.17,1,9);
    }
  };
  const spans=[
     [[-7,-1.6,-23],[-7,5.8,-24],[-5.8,7.5,-25],[3.2,8.1,-26],[12.5,8.1,-30],[15.5,6.6,-35],[15.5,1.6,-40],[18.2,-1.8,-43]],
     [[-8.15,-1.7,-26],[-8.15,5.8,-28],[-5.9,6.72,-29],[3.8,7.06,-30],[10.7,6.71,-33],[13.8,5.7,-39],[13.8,1.45,-45],[16.9,-1.8,-46]]
   ];
  for(const [j,path] of spans.entries())for(let i=1;i<path.length;i++)pipe(path[i-1],path[i],j?.35:.62,j?0x776750:algae);
  // Drowned sluice and the remnant of an access bridge on the opposite shore.
  for(const x of [8.1,12.2,16.5]){
    b.box(0x585f58,x,-.30,-56.8,1.55,4.39,1.66,0,0,.017,0);
    b.box(rust,x,1.94,-56.8,1.75,.26,1.91);
    b.box(iron,x,2.24,-57.1,.36,.51,.36);
    b.beam(iron,[x,1.9,-55.9],[x,-1.37,-53.8],.19,.22);
  }
  b.box(0x71715e,12.24,1.76,-56.79,11.63,.36,2.1);b.box(zinc,12.24,2.08,-56.75,10.8,.13,.40);
  // Fallen concrete and mineral crust gather along the banks, outside the promenade.
  for(const [cx,cz,r,k] of [[-3.9,-19,1.03,0],[-5.1,-28,1.38,2],[-6.2,-35,1.65,1],[-5.2,-51,1.55,2],[17.8,-48,2.08,3],[13.7,-61,1.54,1],[4.4,-62,1.21,0]]){
    const h=k>2?.57:.38;
    const ring=Array.from({length:6},(_,i)=>{
      const a=i*2*pi/6,rad=r*(.85+.18*Math.sin(i*13.1+cz));
      return [cx+Math.cos(a)*rad,floorAt(cz)-.09,cz+Math.sin(a)*rad];
    });
    for(let i=0;i<6;i++)b.face(shale[(i+k)%shale.length],0,ring[i],ring[(i+1)%6],[cx-.22,floorAt(cz)+h,cz+.14]);
  }
  const lights=[[-1.72,2.58,-3.15,0xffce85,27,11],[-1.7,2.47,-13.3,0xffbe78,30,12],
    [-2.25,2.67,-23,0xf0b976,58,15],[1,6.25,-32,0x92d4ef,142,31],[12.6,7.3,-49.9,0x67bada,253,37],
    [-3.6,1.37,-42.4,0xf5bb70,52,13],[14.2,2.75,-56.25,0xe0ad62,45,14]];
  for(const [x,y,z,color,power,reach] of lights){
    const l=new T.PointLight(color,power,reach,2);l.position.set(x,y,z);scene.add(l);
    if(color===0x92d4ef||color===0x67bada)continue;
    b.box(iron,x,y+.105,z,.31,.24,.22);
    b.box(0xd5a764,x,y-.054,z,.19,.20,.155);
    b.box(zinc,x,y-.185,z,.29,.06,.23);
  }
  buildServiceRoom(b,floorAt);
  const shutter=new Batch();buildSluiceAlcove(b,shutter,floorAt);
  const shelfEnd=b.i.length;
  buildSluiceLoosePlate(b,floorAt);
  scene.add(new T.HemisphereLight(0x96b8c0,0x372c1b,1.65));
  const opaque=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  opaque.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 strataPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nstrataPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=`varying vec3 strataPos;
      float shaleHash(vec3 x){return fract(sin(dot(x,vec3(123.1,53.9,72.1)))*45221.83);}
      float shaleNoise(vec3 x){
        vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        float lo=mix(mix(shaleHash(i),shaleHash(i+vec3(1,0,0)),f.x),mix(shaleHash(i+vec3(0,1,0)),shaleHash(i+vec3(1,1,0)),f.x),f.y);
        float hi=mix(mix(shaleHash(i+vec3(0,0,1)),shaleHash(i+vec3(1,0,1)),f.x),mix(shaleHash(i+vec3(0,1,1)),shaleHash(i+vec3(1,1,1)),f.x),f.y);
        return mix(lo,hi,f.z);
      }\n`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float weathering=shaleNoise(strataPos*1.46);
      float patina=shaleNoise(strataPos*.43);
      float fine=shaleNoise(strataPos*16.);
      float strata=1.-smoothstep(.018,.15,abs(fract(strataPos.y*.85+strataPos.x*.053+strataPos.z*.028+patina*.44)-.51));
      diffuseColor.rgb*=.79+.23*weathering+.21*patina+.16*fine-.18*strata;
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.73,1.06,1.11),smoothstep(.53,.77,patina)*.42);`);
  };
  const m=b.mesh(opaque,'地底・旧導水坑と配管');
  m.geometry.setAttribute('color',m.geometry.getAttribute('pigment'));scene.add(m);
  const sluiceDoor=shutter.mesh(opaque,'旧水門・巻き上げ式点検戸');
  sluiceDoor.geometry.setAttribute('color',sluiceDoor.geometry.getAttribute('pigment'));scene.add(sluiceDoor);
  // Shallow animated highlight bands, not a second scene render or screen reflection.
  const waterShape=new T.Shape();
  for(const [i,[x,z]] of [[1.30,-28.7],[6.2,-29.8],[13.1,-31.6],[19.7,-38.4],[23.2,-46.9],[22.1,-52.2],[17.8,-57.8],[15.1,-64],[8,-65.4],[5,-62],[1.4,-58],[1.28,-42]].entries())
    if(i)waterShape.lineTo(x,-z);else waterShape.moveTo(x,-z);
  const water=new T.Mesh(new T.ShapeGeometry(waterShape),new T.ShaderMaterial({
    uniforms:{clock:{value:0}},
    vertexShader:`varying vec3 wp;
      void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:`uniform float clock;varying vec3 wp;
      void main(){
       vec3 view=normalize(cameraPosition-wp);
       float ribbon=sin(wp.z*2.18+wp.x*.49+sin(wp.x*.81-clock*.43)*.87+clock*.79);
       float detail=sin(wp.z*3.85-wp.x*.94+clock*.31);
       float sky=exp(-.026*((wp.x-11.)*(wp.x-11.)))*exp(-.004*(wp.z+44.)*(wp.z+44.));
       float fr=pow(1.-max(0.,view.y),2.3);
       vec3 blue=mix(vec3(.015,.042,.055),vec3(.054,.162,.208),sky*.9+fr*.10);
       blue+=vec3(.03,.084,.102)*smoothstep(.35,.99,.71*ribbon+.29*detail)*(sky*.7+.18);
       blue=mix(blue,vec3(.021,.053,.062),1.-exp(-.00029*distance(cameraPosition,wp)*distance(cameraPosition,wp)));
       gl_FragColor=vec4(blue,1.);
       #include <colorspace_fragment>
      }`
  }));
  water.rotation.x=-pi/2;water.position.y=-1.84;scene.add(water);
  const shafts=new T.BufferGeometry(),rayVerts=[],rayUv=[];
  const shaft=(ax,ay,az,bx,by,bz,w)=>{
    rayVerts.push(ax-.17,ay,az,ax+.17,ay,az,bx-w,by,bz,bx+w,by,bz);
    rayUv.push(0,0,1,0,0,1,1,1);
  };
  // Twin translucent faces under a broken vertical shaft. Soft edges, no volumetric pass.
  shaft(12.72,16.25,-44.8,10.8,-1.90,-46.4,3.5);
  shaft(13.19,16.14,-44.7,12.47,-1.90,-46.9,2.60);
  shafts.setAttribute('position',new T.Float32BufferAttribute(rayVerts,3));shafts.setAttribute('uv',new T.Float32BufferAttribute(rayUv,2));
  shafts.setIndex([0,1,2,1,3,2,4,5,6,5,7,6]);
  const lightCone=new T.Mesh(shafts,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;void main(){
      float f=pow(max(0.,1.-abs(2.*v.x-1.)),1.8)*sin(3.14159*clamp(v.y*.88+.09,0.,1.));
      gl_FragColor=vec4(.28,.58,.72,.145*f);
      #include <colorspace_fragment>
    }`
  }));scene.add(lightCone);
  let plateVisible=true;
  function setSluicePlateVisible(visible){
    if(visible===plateVisible)return;
    plateVisible=visible;
    m.geometry.setDrawRange(0,visible?m.geometry.index.count:shelfEnd);
  }
  return {scene,water,sluiceDoor,setSluicePlateVisible};
}

export function installUndergroundGallery(host){
  let world,camera,frame=0,active=false,t0=0,x=0,z=2,yaw=0,priorFocus=null,status='',room=null,reading=false;
  let sluiceOpen=false,sluiceLift=0,sluiceClaimed=-1;
  const keys=new Set(),pointers=new Map();
  const hud=document.createElement('section');hud.id='underground-gallery';hud.hidden=true;hud.setAttribute('aria-labelledby','ug-title');
  const style=document.createElement('style');style.textContent=STYLE;
  hud.innerHTML=`<div class="ug-readout"><strong class="ug-title" id="ug-title" tabindex="-1">旧導水坑</strong><span class="ug-note" role="status"></span></div><button class="ug-return" type="button">地上へ戻る</button><button class="ug-action" type="button" hidden></button><div class="ug-controls ug-walk" aria-label="進む・戻る"><button class="ug-key" type="button" data-key="back">手前へ</button><button class="ug-key" type="button" data-key="forward">奥へ</button></div><div class="ug-controls" aria-label="見回す"><button class="ug-key" type="button" data-key="left" aria-label="左を見る">←</button><button class="ug-key" type="button" data-key="right" aria-label="右を見る">→</button></div>`;
  document.head.append(style);document.body.append(hud);
  const exit=hud.querySelector('.ug-return'),note=hud.querySelector('.ug-note'),action=hud.querySelector('.ug-action'),field=document.querySelector('#field-hud');
  const keyMap={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
  function clear(){
    keys.clear();pointers.clear();for(const n of hud.querySelectorAll('.held'))n.classList.remove('held');
  }
  function close(){
    if(!active)return;
    active=false;cancelAnimationFrame(frame);clear();hud.hidden=true;
    document.body.classList.remove('underground-gallery-open');if(field)field.inert=false;
    host.setPaused(false);requestAnimationFrame(()=>priorFocus?.focus?.({preventScroll:true}));
  }
  function open(e){
    if(active||host.paused||e?.marker?.id!=='digGallery'||e.dungeonId!=='buried-line')return;
    if(!world){world=build(host.THREE);camera=new host.THREE.PerspectiveCamera(61,1,.065,115);}
    active=true;priorFocus=document.activeElement;clear();x=0;z=2;yaw=0;t0=0;room=null;reading=false;
    host.setPaused(true);if(field)field.inert=true;document.body.classList.add('underground-gallery-open');
    hud.hidden=false;status='';note.textContent='';action.hidden=true;hud.querySelector('.ug-title').focus({preventScroll:true});frame=requestAnimationFrame(run);
  }
  function useServiceAction(){
    if(!active)return;
    if(room){
      if(room.kind==='sluice'){
        if(takeSluiceScrap(room,host.state,sluiceClaimed))sluiceClaimed=host.state.trip;
        return;
      }
      if(!canReadServiceMap(room))return;
      reading=!reading;
    }else{
      if(besideSluice(z)){
        if(!sluiceOpen){sluiceOpen=true;clear();return;}
        if(sluiceLift<1)return;
        clear();room=startSluice(z);yaw=0;reading=false;
        return;
      }
      const branch=startServiceRoom(z);
      if(!branch)return;
      clear();room=branch;yaw=0;reading=false;
    }
  }
  function run(now){
    if(!active)return;
    frame=requestAnimationFrame(run);
    if(document.hidden){t0=0;return;}
    const dt=t0?Math.min(.05,(now-t0)*.001):0;t0=now;
    const k=new Set([...keys,...pointers.values()]);
    const drive=Number(k.has('back'))-Number(k.has('forward')),look=Number(k.has('right'))-Number(k.has('left'));
    yaw=clamp(yaw+look*1.10*dt,-1.35,1.35);
    if(room){
      room=room.kind==='sluice'?walkSluice(room,drive,dt):walkServiceRoom(room,drive,dt);
      if(!room){yaw=0;reading=false;}
      if(!canReadServiceMap(room))reading=false;
    }else z=clamp(z+drive*5.9*dt,-60,2);
    const bankView=(host.camera.aspect<.8?.62:.49)*smooth(13,29,-z);
    const atSluice=room?.kind==='sluice';
    const mouthView=mix(mix(bankView,-1.00,serviceReveal(z)*.98),-1.05,sluiceReveal(z)*.93);
    const position=room?(atSluice?sluicePosition(room):serviceRoomPosition(room)):null,depthZ=position?.z??z;
    x=position?.x??-1.12*smooth(14,30,-z);
    const y=floorAt(depthZ)+1.65,aim=yaw+(position?mix(mouthView,-pi/2,position.blend):mouthView);
    const aspect=host.camera.aspect;
    const fov=aspect<.8?69:59;
    if(camera.aspect!==aspect||camera.fov!==fov){camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix();}
    camera.position.set(x,y,depthZ);
    const lookUp=.18+smooth(14,30,-z)*.98;
    const roomPitch=room?(atSluice?mix(.2,-.55,smooth(5.5,8,room.depth)):mix(-.39,-2.9,smooth(5.7,7.5,room.depth))):0;
    camera.lookAt(x+Math.sin(aim)*10,y+(position?mix(lookUp,roomPitch,position.blend):lookUp),depthZ-Math.cos(aim)*10);
    const gateLabel=sluiceOpen?(sluiceLift===1?'保守区画へ':''):'点検戸を開ける';
    const label=room?(atSluice?(canClaimSluice(room,host.state,sluiceClaimed)?'鉄片を拾う':''):
      canReadServiceMap(room)?(reading?'図を閉じる':'地図片を調べる'):''):
      besideSluice(z)?gateLabel:serviceFork(z)?'整備室へ':'';
    if(action.hidden===!!label)action.hidden=!label;
    if(label&&action.textContent!==label)action.textContent=label;
    if(!label&&document.activeElement===action)hud.querySelector('.ug-title').focus({preventScroll:true});
    const next=reading?SERVICE_NOTE:atSluice?(room.depth>=6.75?
      (host.state.cargoGoods[SLUICE_CARGO]?'鉄片×1を荷台へ。端末は「水は町へ」。':
        host.state.sluicePaid?'端末は今も「水は町へ」。棚の鉄片は工房に渡した。':'古い保守端末が点る。「水は町へ」'):
      '旧水門の保守区画 ｜ 手前へで貯水槽に戻る'):
      room?'左岸の整備室 ｜ 手前へで貯水槽に戻る':
      besideSluice(z)?(sluiceOpen&&sluiceLift<1?'点検戸が途中まで上がる':'貯水槽の奥 ｜ 旧水門の点検戸'):
      serviceFork(z)?'地下貯水槽 ｜ 左手に整備室':
      z>-13?'点検坑 ｜ 奥へ進む':z>-25?'通路の先に空間がひらける':z>-55?'地下貯水槽 ｜ 古い導水管': '貯水槽の奥 ｜ 地上へ引き返せる';
    if(next!==status){status=next;note.textContent=next;}
    if(sluiceOpen&&sluiceLift<1){
      sluiceLift=Math.min(1,sluiceLift+dt*1.84);
      const rolled=mix(1,.068,smooth(0,1,sluiceLift));
      world.sluiceDoor.scale.y=rolled;
      world.sluiceDoor.position.y=(floorAt(SLUICE_Z)+.025+SLUICE_RAISE)*(1-rolled);
    }
    world.setSluicePlateVisible(!host.state.sluicePaid&&!host.state.cargoGoods[SLUICE_CARGO]);
    world.water.material.uniforms.clock.value=now*.001;
    host.renderer.render(world.scene,camera);
  }
  for(const el of hud.querySelectorAll('[data-key]')){
    el.addEventListener('pointerdown',e=>{if(!active)return;e.preventDefault();el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,el.dataset.key);el.classList.add('held');});
    for(const kind of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(kind,e=>{
      pointers.delete(e.pointerId);if(![...pointers.values()].includes(el.dataset.key))el.classList.remove('held');
    });
  }
  exit.addEventListener('click',close);
  action.addEventListener('click',useServiceAction);
  addEventListener('keydown',e=>{
    if(!active||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(e.code==='KeyE'&&!action.hidden){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)useServiceAction();return;}
    if(keyMap[e.code]){e.preventDefault();e.stopImmediatePropagation();keys.add(keyMap[e.code]);}
  },true);
  addEventListener('keyup',e=>{if(active&&keyMap[e.code]){e.stopImmediatePropagation();keys.delete(keyMap[e.code]);}},true);
  addEventListener('blur',clear);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
  host.on('underground-enter',open);
}
