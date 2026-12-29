import * as T from './vendor/three.module.min.js';
import {markers,byId,heightAt,terrainAt,surfaceAt,obstacles,isBlocked,canSee,clamp,angle} from './world.js';
import {makeState,tick,interact,turnAround,setHour,objective,actionFor,navigate} from './travel.js';
import {canBoard} from '../04_encounters/town-watch.js';
import {seatView,mainSeat,turretSeat,createPassengerViewOwnership} from '../04_encounters/seat-aim.js';
import {lensAt} from './observation.js';
import {makeMaterials} from './material.js';
import {earth,cliffs} from './geometry.js';
import {buildSettlements} from './settlements.js';
import {glbAssets} from './objects.js';
import {addWeather,addSigns} from './weather.js';
import {fieldControls} from './controls.js';
import {applyFastTravel,fastTravelStatus} from './fast-travel.js';
import {crushProps} from './world.js';
import {clockStopped,frameDelta} from './clock-pause.js';
import {createPropCrushArt} from './prop-crush-art.js';
import {propCrushCheckpoint} from './prop-crush-checkpoint.js';
import {createRailCrushArt} from './rail-crush-art.js';
import {putSaltCache} from './salt-cache-art.js';

// Run the expensive first GPU frame only after the loading cover has been
// painted hidden, and after startField has returned so existing host.ready
// handlers can settle without waiting behind shader compilation. The caller
// reaches this only after all synchronous world/plugin initialization succeeded
// (an init failure never hides the cover). A first-frame failure restores the
// cover and reports through onError so startup.js shows its existing retry card.
export function startFirstFrameAfterPaint({
  cover,draw,start,
  requestFrame=(typeof globalThis.requestAnimationFrame==='function'
    ?cb=>globalThis.requestAnimationFrame(cb):null),
  later=(typeof globalThis.setTimeout==='function'
    ?(cb,ms)=>globalThis.setTimeout(cb,ms):null),
  onError=null,
}={}){
  if(!cover||typeof draw!=='function'||typeof start!=='function')
    throw new TypeError('startFirstFrameAfterPaint needs cover, draw and start');
  cover.hidden=true;
  const run=()=>{
    try{draw();}
    catch(error){
      cover.hidden=false;
      onError?.(error);
      return;
    }
    start();
  };
  const schedule=cb=>{
    if(typeof requestFrame==='function')requestFrame(()=>{
      if(typeof later==='function')later(cb,0);else cb();
    });
    else if(typeof later==='function')later(cb,0);
    else cb();
  };
  try{schedule(run);}
  catch(error){
    cover.hidden=false;
    onError?.(error);
  }
}

export function startField(options={}){
  const canvas=document.querySelector('#field-view');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(51,1,.2,1600);
  const state=makeState(),materials=makeMaterials(scene);
  // Fixed local arrival arguments only from an explicit caller (the road
  // entrance). Without options.arrival the start pose stays makeState() ロカ.
  const arrival=options.arrival;
  if(arrival&&Number.isFinite(arrival.x)&&Number.isFinite(arrival.z)&&Number.isFinite(arrival.heading)){
    Object.assign(state,{
      x:arrival.x,z:arrival.z,heading:arrival.heading,
      y:heightAt(arrival.x,arrival.z),speed:0,steering:0,drift:0,
      surface:terrainAt(arrival.x,arrival.z).type,
      atHome:false,departed:true,roadBiome:arrival.roadBiome??null,
    });
  }
  // options.persist===false (road entrance only) keeps prop-crush checkpoint
  // out of user storage: propCrushCheckpoint(null) reads and writes nothing.
  const smashed=propCrushCheckpoint(crushProps,options.persist===false?null:undefined);
  for(const id of smashed.restore())state.crushedProps.add(id);
  const updateEarth=earth(scene,materials.land),updateCliffs=cliffs(scene,materials.paint);
  const town=buildSettlements(scene,materials.paint),props=glbAssets(scene);
  const railArt=createRailCrushArt(T,scene,heightAt);
  const propArt=createPropCrushArt(T,scene,heightAt,crushProps,state.crushedProps);
  const fieldSee=(x,y,z,X,Y,Z)=>canSee(x,y,z,X,Y,Z,state.crushedRails,state.crushedProps);
  const fieldBlocked=(x,z,r,options)=>isBlocked(x,z,r,{...options,destroyedRails:state.crushedRails,destroyedProps:state.crushedProps});
  const weather=addWeather(scene,materials.uniforms),signs=addSigns(scene),saltCache=putSaltCache(T,scene);
  const carRoot=new T.Group(),giantRoot=new T.Group();
  carRoot.name='初号車・接地点';giantRoot.name='遠景・旅するもの';scene.add(carRoot,giantRoot);
  const giant=byId.giant;
  giantRoot.position.set(giant.x,heightAt(giant.x,giant.z),giant.z);

  const listeners=new Map(),plugins=[],events=[],direction=new T.Vector3();
  let paused=false,menu=false,lost=false,disposed=false,raf=null,previous=0,carry=0,heading=state.heading,wasStopped=null;
  let w=0,h=0,counter=0,boom=1,roadCargoGate=null;
  state.crewView="drive";
  const passengerView=createPassengerViewOwnership();
  let parked=null,introInput=null,previousSeat=null,seatCamYaw=0,seatCamPitch=0,autoDriving=false;
  function on(key,fn){
    if(!listeners.has(key))listeners.set(key,new Set());
    const set=listeners.get(key);set.add(fn);return ()=>set.delete(fn);
  }
  function emit(key,payload){for(const fn of listeners.get(key)||[])fn(payload)}
  function event(e){
    events.push({type:e.type,id:e.id??e.marker?.id??null,at:+state.time.toFixed(2)});
    if(events.length>32)events.shift();
    // The default route teaches the stockyard; a pinned trip already has its own guide.
    if(e.type==='overlook'&&(!state.destination||state.destination==='salvage'))
      controls.toast('峠を越えた。そのまま前進で積み場へ',2300);
    if(e.type==='cache')controls.toast('銅巻を積んだ。帰着で導線束 ×1',1750);
    if(e.type==='salvage')controls.salvageReceipt();
    if(e.type==='return')controls.toast('帰着。工房で装甲を作ろう',1700);
    if(e.type==='ruin'||e.type==='town')controls.toast(e.marker.good+'を積んだ。工房へ戻ろう');
    if(e.type==='propCrush'){propArt.burst(e);smashed.remember(state.crushedProps);}
    if(e.type==='railCrush'){railArt.burst(e);controls.toast('ガードレールを踏破',820);}
    if(e.type==='obstacleScrape')controls.toast('障害物に沿って走行',820);
    if(e.type==='impact')controls.toast(e.edge?'この先は調査範囲の外。切り返そう':'後退して向きを変えよう',1350);
    if(e.type==='discover'&&e.marker.type!=='salvage')controls.toast(e.marker.name+'　｜　'+e.marker.trade);
    if(e.type==='workshop'&&!listeners.get('event')?.size)
      controls.toast('ロカ工房　｜　'+(Object.entries(state.delivered).map(([k,v])=>k+' ×'+v).join('、')||'積み場から鉄片を持ち帰ろう'));
    emit('event',e);emit(e.type,e);
  }
  const host={THREE:T,scene,camera,renderer,state,markers,byId,terrainAt,surfaceAt,heightAt,isBlocked:fieldBlocked,canSee:fieldSee,obstacles,carRoot,giantRoot,
    on,get paused(){return clockStopped({menu,paused,lost,hidden:document.hidden})},
    get ready(){return props.ready},
    install(plugin){
      if(typeof plugin!=='function')throw new TypeError('plugin(host) is required');
      const result=plugin(host);if(result)plugins.push(result);return result;
    },
    setPaused(v){paused=!!v;controls.release();carry=0},
    setHour(h){setHour(state,h)},
    setIntroInput(fn){introInput=fn},
    setAutoDriving(v){autoDriving=!!v},
    get autoDriving(){return autoDriving},
    preferPassengerView(){
      if(state.crewView!=='drive')return false;
      const from=state.crewView;
      host.cycleCrewView();
      return state.crewView!==from&&passengerView.claim(from,state.crewView);
    },
    releasePassengerView(){
      const view=passengerView.take(state.crewView);
      if(!view)return false;
      state.crewView=view;state.seatYaw=state.seatPitch=0;state.seatManual=false;state.seatFocus=null;
      return true;
    },
    cancelPassengerView(){passengerView.cancel()},
    toggleTownSeat(){
      if(host.paused)return false;
      if(state.townSeat){Object.assign(state,parked);parked=null;state.townSeat=false;}
      else{if(!canBoard(state))return false;
        host.releasePassengerView();
        parked={crewView:state.crewView,seatYaw:state.seatYaw??0,seatPitch:state.seatPitch??0,seatManual:!!state.seatManual};
        Object.assign(state,{townSeat:true,crewView:'turret',seatYaw:0,seatPitch:0,seatManual:false,speed:0,steering:0,drift:0,turnTarget:null});}
      previousSeat=null;state.seatFocus=null;controls.release();emit('town-seat',{mounted:state.townSeat});return true;
    },
    cycleCrewView(){
      passengerView.cancel();
      if(host.paused||state.townSeat||state.tier||state.evacuationMode&&state.evacuationMode!=='vehicle')return state.crewView;
      const list=['drive','main','secondary','turret'];
      state.crewView=list[(list.indexOf(state.crewView)+1)%list.length];state.seatYaw=state.seatPitch=0;state.seatManual=false;state.seatFocus=null;return state.crewView;
    },
    setLens(n){if(state.townSeat)return;state.tier=clamp(Math.round(Number(n)||0),0,2)},
    setDestination(id){return navigate(state,id)},
    previewRoadRestrictions(){return host.restrictions()},
    // 救助者を乗せている間は高速移動させない。既存の restrictions 契約に
    // rescuePassenger を足すだけで、専用の仕組みは作らない。
    restrictions(){const extra=options.fastTravelRestrictions?.(state)||{};
      return (state.rescuePassenger>0)?{...extra,rescuePassenger:true}:extra},
    // Mission / rescue rules can be connected here when they have real state.
    fastTravelStatus(id){return state.evacuationMode&&state.evacuationMode!=='vehicle'?'evacuation':fastTravelStatus(state,id,host.restrictions())},
    fastTravel(id){
      if(state.townSeat||!menu||paused||lost||document.hidden)return {reason:'unavailable'};
      if(state.evacuationMode&&state.evacuationMode!=='vehicle')return {reason:'evacuation'};
      const result=applyFastTravel(state,id,host.restrictions());
      if(result.marker){
        carry=0;previous=0;heading=state.heading;boom=1;
        controls.release();
        event({type:'fast-travel',marker:result.marker});
      }
      return result;
    },
    toast(text,ms){controls.toast(text,ms)},
    setRoadCargoGate(fn){roadCargoGate=fn;},
    interact(){if(!state.townSeat)return interact(state,event,roadCargoGate)},turnAround(){if(!state.townSeat)turnAround(state)},
    reportExcavation(marker){
      if(marker.id==='digGallery'&&state.digGalleryOpen)
        event({type:'excavationDone',marker,entryOpen:true,dungeonId:marker.dungeonId});
    },
    snapshot(){
      const info=renderer.info;
      return {
        x:state.x,y:state.y,z:state.z,heading:state.heading,speed:state.speed,time:state.time,
        evacuation:state.evacuationSnapshot??null,crushedRails:[...state.crushedRails],crushedProps:[...state.crushedProps],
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
    dispose(){disposed=true;cancelAnimationFrame(raf);for(const ext of plugins)typeof ext==='function'?ext():ext.dispose?.();saltCache.dispose();railArt.dispose();propArt.dispose();renderer.dispose()},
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
    carRoot.position.set(x,y+.046+(state.treadLift||0)+.14*Math.sin(Math.PI*(state.railJolt??0)/.26),z);
    const roll=Math.atan2(heightAt(x-fz*1.22,z+fx*1.22)-heightAt(x+fz*1.22,z-fx*1.22),2.44);
    carRoot.rotation.set(state.slope+(state.treadPitch||0),-a,roll+(state.treadRoll||0),'YXZ');
    heading=dt>0?angle(heading+angle(a-heading)*(1-Math.exp(-10.9*dt))):a;
    const ax=Math.sin(heading),az=-Math.cos(heading),narrow=camera.aspect<.83;
    const v=s=>s*(narrow?.67:1);
    if(!state.townSeat&&(state.evacuationMode==='foot'||state.evacuationMode==='down')){
      const wreck=state.evacuationSnapshot?.wreck;
      const fov=narrow?61:52;
      if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
      let chosen=[x,y+5,z+.01];
      // The broken vehicle is the only new obstruction. Try either shoulder,
      // then a closer/high camera if the ruin blocks the normal foot framing.
      for(const [back,side,lift] of [[4.8,.92,2.95],[4.8,-.92,2.95],[3,1.9,3.3],[3,-1.9,3.3],[1,0,4.8]]){
        const qx=x-ax*back-az*side,qz=z-az*back+ax*side,qy=Math.max(y+lift,heightAt(qx,qz)+1);
        if(wreck&&Math.hypot(qx-wreck.x,qz-wreck.z)<3.35&&qy<heightAt(wreck.x,wreck.z)+4.05)continue;
        if(fieldSee(qx,qy,qz,x,y+1.18,z)){chosen=[qx,qy,qz];break;}
      }
      state.scenic=false;
      camera.position.set(...chosen);
      camera.lookAt(x+ax*.72,y+.97,z+az*.72);camera.updateMatrixWorld();
      return;
    }
    if(!state.tier&&state.crewView!=='drive'){
      const main=mainSeat(state.crewView),turret=turretSeat(state.crewView);
      // The forward seat uses the same heading as the game's ground ring.
      // Camera shake, hull roll and follow-camera lag never change this view.
      const aim=seatView(state,main,heightAt);
      const fov=turret?(narrow?75:65):(narrow?67:54);
      if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
      state.scenic=false;
      const {origin,yaw,pitch}=aim;
      let viewYaw=yaw,viewPitch=pitch;
      const lock=!aim.manual&&state.seatFocus;
      if(lock){
        viewYaw=Math.atan2(lock.x-origin.x,origin.z-lock.z);
        viewPitch=Math.atan2(lock.y-origin.y,Math.hypot(lock.x-origin.x,lock.z-origin.z));
      }
      const k=dt>0?1-Math.exp(-12*dt):1;
      if(previousSeat!==state.crewView||aim.manual){seatCamYaw=viewYaw;seatCamPitch=viewPitch;}
      else {seatCamYaw+=angle(viewYaw-seatCamYaw)*k;seatCamPitch+=(viewPitch-seatCamPitch)*k;}
      previousSeat=state.crewView;
      camera.position.set(origin.x,origin.y,origin.z);
      direction.set(Math.sin(seatCamYaw)*Math.cos(seatCamPitch),Math.sin(seatCamPitch),-Math.cos(seatCamYaw)*Math.cos(seatCamPitch));
      camera.lookAt(direction.add(camera.position));camera.updateMatrixWorld();
      return;
    }
    previousSeat=null;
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
        if((o.railId&&state.crushedRails.has(o.railId))||(o.propId&&state.crushedProps.has(o.propId)))continue;
        const vx=o.x-x,vz=o.z-z,along=vx*ux+vz*uz;
        if(along<.25||along>len+o.r+4)continue;
        const t=Math.min(1,along/len);
        if(o.base+o.h+.31<y+1.41+(cy-y-1.41)*t)continue;
        const r=o.tag==='trunk'?(o.h>=6.2?2.94:1.32):o.r+.47;
        const across=Math.abs(vx*uz-vz*ux),sq=r*r-across*across;
        if(sq>0)free=Math.min(free,Math.max(.11,(along-Math.sqrt(sq)-.24)/len));
        // Ease in before the hard sweep begins clipping. The safety bound above
        // still takes effect immediately; the shoulder can only shorten the boom.
        const edge=clamp((r+2.65-across)/2.65);
        if(edge>0){
          const insetSmoothing=1.35*r;
          const inset=Math.sqrt((sq+Math.hypot(sq,insetSmoothing))*.5);
          const near=Math.max(.11,(along-inset-.24)/len);
          free=Math.min(free,1-(1-near)*edge*edge*(3-2*edge));
        }
      }
      for(let i=1;i<=9;i++){
        const t=i/9;
        if(heightAt(x+t*dx,z+t*dz)+.74>y+1.42+(cy-y-1.42)*t)free=Math.min(free,Math.max(.14,t-.11));
      }
      boom=dt>0&&free>boom?Math.min(free,boom+dt*1.5):free;
      behindX=x+dx*boom;behindZ=z+dz*boom;
      cy=Math.max(heightAt(behindX,behindZ)+1.08,cy+(1-boom)*4.2);
    }
    // Portrait only: when the boom retracts past a wall, lift over the near
    // tailgate and frame the deck above the pedals. No lens or steering change.
    const closeUp=!zoom ? clamp((.68-camera.aspect)/.23)*clamp((.87-boom)/.53) : 0;
    const lift=closeUp*3.34;
    cy+=lift;
    camera.position.set(behindX,cy,behindZ);
    const offsetPitch=Math.atan2(cy-y-1.16,Math.max(.2,boom*distance))-Math.atan2(cy-y-1.16-(1-boom)*4.2-lift,distance)+.096*closeUp;
    const pitch=scenic?Math.atan2(giantRoot.position.y+55-cy,Math.hypot(giant.x-behindX,giant.z-behindZ)):zoom?.023-.018*(zoom-1):(narrow?-.175:-.173)+slope*.42-offsetPitch;
    const aim=scenic?Math.atan2(giant.x-behindX,behindZ-giant.z):zoom?heading:heading-Math.atan2(offset*boom,distance*boom+6.5);
    direction.set(Math.sin(aim)*Math.cos(pitch),Math.sin(pitch),-Math.cos(aim)*Math.cos(pitch));
    camera.lookAt(direction.add(camera.position));camera.updateMatrixWorld();
  }
  // A glimpse only after the climb. The horizon model alone uses a stippled fade;
  // the other creatures, road, sky, fog, visibility queries and camera are unchanged.
  const horizonPaint=new Set();
  function revealPass(){
    const u=clamp((Math.hypot(state.x,state.z)-62)/28);
    giantRoot.visible=u>0;
    for(const paint of horizonPaint)paint.opacity=u*u*(3-2*u);
  }
  function render(dt){
    revealPass();railArt.update(dt);propArt.update(dt);
    pose(dt);materials.update(state,camera);updateEarth(camera);updateCliffs(camera);town(state,camera);
    weather(state);signs(state);saltCache.update(state);props.update(state,camera);
    emit('render',{dt,state});controls.update();renderer.render(scene,camera);counter++;
  }
  function run(now){
    if(disposed)return;
    const stopped=host.paused;
    const frame=frameDelta(now,previous,stopped,wasStopped);
    const dt=frame.dt;previous=frame.previous;wasStopped=frame.stopped;
    if(state.inUnderhall&&host.refugeVisit){
      carry=0;if(!lost&&!document.hidden)host.refugeVisit.draw(renderer,camera.aspect,dt);
      raf=requestAnimationFrame(run);return;
    }
    if(!host.paused){
      const input=controls.input();carry+=dt;
      const step=1/60;
      while(carry>=step&&!host.paused){
        const before=state.evacuationMode??'vehicle';
        const travelFrom=before==='vehicle'?{x:state.x,z:state.z}:null;
        carry-=step;tick(state,state.townSeat?{brake:true}:introInput?introInput(input):input,step,event,roadCargoGate);emit('step',{dt:step,state,input,travelFrom});
        if((state.evacuationMode??'vehicle')!==before){
          // A held pedal/stick/key belongs to the previous body. This frame's
          // captured input must not be reused after ejection or garage recovery.
          controls.release();carry=0;
        }
      }
    }else carry=0;
    if(!lost&&!paused&&!document.hidden)render(host.paused?0:dt);
    raf=requestAnimationFrame(run);
  }
  for(const plugin of options.plugins||[])host.install(plugin);
  const gl=renderer.getContext(),stableFade=gl.getParameter(gl.SAMPLES)>=4;
  giantRoot.traverse(o=>{
    if(!o.isMesh||!o.material?.isMeshStandardMaterial)return;
    // This model owns its own iron material; configure it before the first draw.
    // Write only covered MSAA samples instead of speckling whole screen
    // pixels. Devices with too few samples keep the original alpha hash.
    o.material.alphaHash=!stableFade;
    o.material.alphaToCoverage=stableFade;
    horizonPaint.add(o.material);
  });
  // All synchronous initialization (including plugins) succeeded. Reveal the
  // scene through the painted cover step, then schedule the frame loop. Do not
  // hide the cover at startup top-level or from an init failure path.
  startFirstFrameAfterPaint({
    cover:document.querySelector('#field-loading'),
    draw:()=>{if(!disposed)render(0);},
    start:()=>{if(!disposed)raf=requestAnimationFrame(run);},
    onError:options.onFirstFrameError,
  });
  return host;
}

