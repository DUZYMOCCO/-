import * as T from './vendor/three.module.min.js';
import {markers,byId,heightAt,terrainAt,surfaceAt,obstacles,isBlocked,canSee,clamp,angle} from './world.js';
import {makeState,tick,interact,turnAround,setHour,objective,actionFor,navigate} from './travel.js';
import {lensAt} from './observation.js';
import {makeMaterials} from './material.js';
import {earth,cliffs} from './geometry.js';
import {buildSettlements} from './settlements.js';
import {glbAssets} from './objects.js';
import {addWeather,addSigns} from './weather.js';
import {fieldControls} from './controls.js';

export function startField(options={}){
  const canvas=document.querySelector('#field-view');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(51,1,.2,1600);
  const state=makeState(),materials=makeMaterials(scene);
  const updateEarth=earth(scene,materials.land),updateCliffs=cliffs(scene,materials.paint);
  const town=buildSettlements(scene,materials.paint),props=glbAssets(scene);
  const weather=addWeather(scene,materials.uniforms),signs=addSigns(scene);
  const carRoot=new T.Group(),giantRoot=new T.Group();
  carRoot.name='初号車・接地点';giantRoot.name='遠景・旅するもの';scene.add(carRoot,giantRoot);
  const giant=byId.giant;
  giantRoot.position.set(giant.x,heightAt(giant.x,giant.z),giant.z);

  const listeners=new Map(),plugins=[],events=[],direction=new T.Vector3();
  let paused=false,menu=false,lost=false,disposed=false,raf=null,previous=0,carry=0,heading=0;
  let w=0,h=0,counter=0,boom=1;
  function on(key,fn){
    if(!listeners.has(key))listeners.set(key,new Set());
    const set=listeners.get(key);set.add(fn);return ()=>set.delete(fn);
  }
  function emit(key,payload){for(const fn of listeners.get(key)||[])fn(payload)}
  function event(e){
    events.push({type:e.type,id:e.marker?.id??null,at:+state.time.toFixed(2)});
    if(events.length>32)events.shift();
    if(e.type==='overlook')controls.toast('峠を越えた。そのまま前進で積み場へ',2300);
    if(e.type==='salvage')controls.toast('鉄片 ×2 回収　切り返して工房へ',1800);
    if(e.type==='return')controls.toast('帰着。工房で装甲を作ろう',1700);
    if(e.type==='ruin'||e.type==='town')controls.toast(e.marker.good+'を積んだ。工房へ戻ろう');
    if(e.type==='impact')controls.toast(e.edge?'この先は調査範囲の外。切り返そう':'後退して向きを変えよう',1350);
    if(e.type==='discover'&&e.marker.type!=='salvage')controls.toast(e.marker.name+'　｜　'+e.marker.trade);
    if(e.type==='workshop'&&!listeners.get('event')?.size)
      controls.toast('炉ノ窪工房　｜　'+(Object.entries(state.delivered).map(([k,v])=>k+' ×'+v).join('、')||'積み場から鉄片を持ち帰ろう'));
    emit('event',e);emit(e.type,e);
  }
  const host={THREE:T,scene,camera,renderer,state,markers,byId,terrainAt,surfaceAt,heightAt,isBlocked,canSee,obstacles,carRoot,giantRoot,
    on,get paused(){return paused||menu||lost||document.hidden},
    get ready(){return props.ready},
    install(plugin){
      if(typeof plugin!=='function')throw new TypeError('plugin(host) is required');
      const result=plugin(host);if(result)plugins.push(result);return result;
    },
    setPaused(v){paused=!!v;controls.release();carry=0},
    setHour(h){setHour(state,h)},
    setLens(n){state.tier=clamp(Math.round(Number(n)||0),0,2)},
    setDestination(id){return navigate(state,id)},
    toast(text,ms){controls.toast(text,ms)},
    interact(){return interact(state,event)},turnAround(){turnAround(state)},
    snapshot(){
      const info=renderer.info;
      return {
        x:state.x,y:state.y,z:state.z,heading:state.heading,speed:state.speed,time:state.time,
        distance:state.distance,stage:state.stage,hour:state.hour,day:state.day,cargo:state.cargo,
        atHome:state.atHome,trip:state.trip,returns:state.returns,surface:state.surface,hold:state.hold,
        turnTarget:state.turnTarget,scenic:state.scenic,tier:state.tier,thermal:state.thermal,paused:host.paused,
        objective:objective(state).id,action:actionFor(state)?.type??null,delivered:{...state.delivered},
        visited:[...state.visited],excavated:[...state.excavated],events:events.slice(),
        camera:{x:camera.position.x,y:camera.position.y,z:camera.position.z,fov:camera.fov},
        assets:{loaded:[...props.status.loaded],missing:[...props.status.missing]},
        frame:counter,calls:info.render.calls,triangles:info.render.triangles,textures:info.memory.textures,
        pixelRatio:renderer.getPixelRatio(),width:w,height:h,worldPasses:1,
      };
    },
    dispose(){disposed=true;cancelAnimationFrame(raf);for(const ext of plugins)typeof ext==='function'?ext():ext.dispose?.();renderer.dispose()},
  };
  const controls=fieldControls(host,{menu(v){menu=v;carry=0}});
  function resize(){
    w=Math.max(1,innerWidth);h=Math.max(1,innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.45,Math.sqrt(1710000/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  resize();addEventListener('resize',resize);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;controls.release();controls.toast('描画を待っています',12000)});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;previous=0;resize();controls.toast('描画を再開しました')});
  document.addEventListener('visibilitychange',()=>{previous=0;carry=0});
  function pose(dt){
    const {x,y,z,heading:a}=state,fx=Math.sin(a),fz=-Math.cos(a);
    carRoot.position.set(x,y+.046,z);
    const roll=Math.atan2(heightAt(x-fz*1.22,z+fx*1.22)-heightAt(x+fz*1.22,z-fx*1.22),2.44);
    carRoot.rotation.set(state.slope,-a,roll,'YXZ');
    heading=dt>0?angle(heading+angle(a-heading)*(1-Math.exp(-10.9*dt))):a;
    const ax=Math.sin(heading),az=-Math.cos(heading),narrow=camera.aspect<.83;
    const v=s=>s*(narrow?.67:1);
    const zoom=state.tier,view=lensAt(zoom,state.thermal);
    // A stationary lookout has a marked sight line at the horizon. It re-frames
    // only the optical camera, never the steering, hit circle or visibility test.
    const vistaYaw=Math.atan2(giant.x-x,z-giant.z);
    const scenic=!!zoom&&Math.abs(state.speed)<.12&&Math.abs(state.steering)<.035&&state.turnTarget===null
      &&Math.hypot(x-byId.overlook.x,z-byId.overlook.z)<33&&Math.abs(angle(a-vistaYaw))<.42;
    state.scenic=scenic;
    // 30° shows the silhouette; 18° inspects the shell and face. No hidden auto zoom.
    const fov=zoom?view.fov:(narrow?65:50.5);
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
    const distance=zoom?-.21:(narrow?12.53:11.72)+clamp(Math.abs(state.speed)/22)*.69;
    const offset=zoom?0:v(1.7-.94*clamp(Math.abs(state.speed)/15));
    let behindX=x-ax*distance-az*offset,behindZ=z-az*distance+ax*offset;
    const slope=clamp(state.slope,-.30,.29);
    let cy=y+(zoom?3.28:narrow?5.3:5.09)-distance*Math.sin(slope)*.62;
    // Sweep the boom from the car outwards. A trunk or a wall shortens it; the eye
    // rises to preserve the car's framing. Nothing is hidden to solve occlusion.
    let free=1;
    if(!zoom){
      const dx=behindX-x,dz=behindZ-z,len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len;
      for(const o of obstacles){
        const vx=o.x-x,vz=o.z-z,along=vx*ux+vz*uz;
        if(along<.25||along>len+o.r+4)continue;
        const t=Math.min(1,along/len);
        if(o.base+o.h+.31<y+1.41+(cy-y-1.41)*t)continue;
        const r=o.tag==='trunk'?(o.h>=6.2?2.94:1.32):o.r+.47;
        const across=vx*uz-vz*ux,sq=r*r-across*across;
        if(sq<=0)continue;
        free=Math.min(free,Math.max(.11,(along-Math.sqrt(sq)-.24)/len));
      }
      for(let i=1;i<=9;i++){
        const t=i/9;
        if(heightAt(x+t*dx,z+t*dz)+.74>y+1.42+(cy-y-1.42)*t)free=Math.min(free,Math.max(.14,t-.11));
      }
      boom=dt>0&&free>boom?Math.min(free,boom+dt*1.5):free;
      behindX=x+dx*boom;behindZ=z+dz*boom;
      cy=Math.max(heightAt(behindX,behindZ)+1.08,cy+(1-boom)*4.2);
    }
    camera.position.set(behindX,cy,behindZ);
    const offsetPitch=Math.atan2(cy-y-1.16,Math.max(.2,boom*distance))-Math.atan2(cy-y-1.16-(1-boom)*4.2,distance);
    const pitch=scenic?Math.atan2(giantRoot.position.y+55-cy,Math.hypot(giant.x-behindX,giant.z-behindZ)):zoom?.023-.018*(zoom-1):(narrow?-.175:-.173)+slope*.42-offsetPitch;
    const aim=scenic?Math.atan2(giant.x-behindX,behindZ-giant.z):zoom?heading:heading-Math.atan2(offset*boom,distance*boom+6.5);
    direction.set(Math.sin(aim)*Math.cos(pitch),Math.sin(pitch),-Math.cos(aim)*Math.cos(pitch));
    camera.lookAt(direction.add(camera.position));camera.updateMatrixWorld();
  }
  function render(dt){
    pose(dt);materials.update(state,camera);updateEarth(camera);updateCliffs(camera);town(state,camera);
    weather(state);signs(state);props.update(state,camera);
    emit('render',{dt,state});controls.update();renderer.render(scene,camera);counter++;
  }
  function run(now){
    if(disposed)return;
    const dt=previous?clamp((now-previous)/1000,0,.17):0;
    previous=now;
    if(!host.paused){
      const input=controls.input();carry+=dt;
      const step=1/60;
      while(carry>=step&&!host.paused){
        carry-=step;tick(state,input,step,event);emit('step',{dt:step,state,input});
      }
    }else carry=0;
    if(!lost&&!paused&&!document.hidden)render(host.paused?0:dt);
    raf=requestAnimationFrame(run);
  }
  for(const plugin of options.plugins||[])host.install(plugin);
  render(0);document.querySelector('#field-loading').hidden=true;
  raf=requestAnimationFrame(run);
  return host;
}

