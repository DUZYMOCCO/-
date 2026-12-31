import { makeTrace } from './orbit-trace.mjs?v=73';
import { Vector3, Quaternion } from '../vendor/r188/three.module.min.js';

export const ROUTES = Object.freeze({
  guard: {label:'新所沢南ガード',x:-491,z:-175.8,yaw:66.9*Math.PI/180,distance:55},
  shops: {label:'商店街',x:-382,z:135,yaw:-.96,distance:90},
  stadium: {label:'西武球場前',x:-4274.1,z:-3708.2,yaw:.748,distance:44},
});
const clamp = (x,a,b) => Math.max(a, Math.min(b,x));
const angle = (a) => Math.atan2(Math.sin(a),Math.cos(a));
const SPEED = 7;
const CONTACT_INTERVAL = 100;

// Use the regular driving input and collision path, not frame-by-frame teleports.
export function routeInput(route,player) {
  const sx=Math.sin(route.yaw), cz=Math.cos(route.yaw);
  const dx=player.x-route.x, dz=player.z-route.z;
  const along=dx*sx+dz*cz;
  const target=Math.min(route.distance+2,along+10);
  const yaw=Math.atan2(route.x+sx*target-player.x,route.z+cz*target-player.z);
  return {along, cross:dx*cz-dz*sx,
    fwd:clamp((SPEED-player.carSpeed)*.75,-.75,1),
    strafe:clamp(-angle(yaw-player.carYaw)*2.1,-.65,.65)};
}
export function frameStats(rows) {
  const sorted=rows.map(r=>r.dt_ms).sort((a,b)=>a-b);
  const q=p=>sorted.length ? sorted[Math.ceil(p*sorted.length)-1] : null;
  return {count:sorted.length,median_ms:q(.5),p95_ms:q(.95),max_ms:sorted.at(-1)??null,
    over_50ms:rows.filter(r=>r.dt_ms>50)};
}
function probe(view) {
  const car=view.playerCar;
  if(!car?.visible || view.playerCarWheels.length!==4) return null;
  car.updateWorldMatrix(true,true);
  const points={car:car.getWorldPosition(new Vector3()),camera:view.camera.position};
  const rotations={car:car.getWorldQuaternion(new Quaternion()),camera:view.camera.quaternion};
  const locks={}, signed={};
  for(const {spinGroup} of view.playerCarWheels) {
    const tire=spinGroup.children.find(v=>v.name.endsWith('_tire'));
    if(!tire) return null;
    if(!tire.geometry.boundingBox) tire.geometry.computeBoundingBox();
    const bounds=tire.geometry.boundingBox;
    const center=bounds.getCenter(new Vector3());
    const radius=(bounds.max.y-bounds.min.y)/2;
    const world=tire.localToWorld(center.clone());
    const axis=tire.localToWorld(center.clone().add(new Vector3(1,0,0))).sub(world).normalize();
    const down=new Vector3(0,-1,0).addScaledVector(axis,axis.y).normalize();
    const scale=new Vector3().setFromMatrixScale(tire.matrixWorld).y;
    const low=world.clone().addScaledVector(down,radius*scale);
    const y=view.driveSurfaceY?.(low.x,low.z);
    if(!Number.isFinite(y)) return null;
    points[tire.name]=low;
    points[tire.name+'_ground']=[low.x,y,low.z];
    locks[tire.name]=[tire.name,tire.name+'_ground'];
    signed[tire.name]=1000*(low.y-y);
  }
  return {points,rotations,locks,signed};
}

export function createTrial(app) {
  let active=null, report=null;
  const el=app.rootEl.querySelector('#k3-trial-status');
  const startBtn=app.rootEl.querySelector('#k3-trial-start');
  const exportBtn=app.rootEl.querySelector('#k3-trial-report');

  function finish(reason) {
    const a=active;
    if(!a) return;
    active=null;
    if(app.game.phase==='spectate'&&app.game.player.travelMode==='drive') {
      app.game.player.carSteer=0;
      if(reason!=='操作で中止') app.game.player.carSpeed=0;
    }
    const entry=frameStats(a.frames.filter(r=>r.stage==='entry'));
    const moving=frameStats(a.frames.filter(r=>r.stage==='drive'));
    report={...a.trace.toJSON(),trial:{route:a.id,label:a.route.label,reason,time_of_day:a.tod,
      build:app.titleMeta.textContent,viewport:[innerWidth,innerHeight,devicePixelRatio],
      distance_m:a.along,entry,drive:moving,frames:a.frames,impacts:a.impacts,contact_mm_signed:a.contact}};
    el.textContent=a.route.label+'：'+reason+' ／ '+a.along.toFixed(1)+'m ｜ 走行p95 '+(moving.p95_ms?.toFixed(1)??'—')+'ms ｜ 50ms超 '+moving.over_50ms.length+'回'+(a.contact.length?'':' ｜ 接地未計測');
    startBtn.textContent='試験走行を開始';
    exportBtn.hidden=false;
  }
  return {
    running:()=>!!active,
    result:()=>report,
    collision:()=>active?.collision??null,
    finish,
    pause(ms) { if(active) active.paused=(active.paused||0)+Math.max(0,ms); },
    start(id) {
      if(active) { finish('中止'); return; }
      const route=ROUTES[id];
      if(!route || app.game.phase!=='spectate') return;
      app.game.setTravelMode('drive');
      if(!app.game.teleportDrive(route.x,route.z,route.yaw)) return;
      app.setMenuOpen(false);
      active={id,route,tod:app.game.timeOfDay,trace:makeTrace(1),frames:[],contact:[],along:0,
        started:performance.now(),lastSample:-Infinity,sampleCount:0,lastFrame:0};
      const run=active;
      run.impacts=[];
      run.collision={seen:new WeakSet(),hit(e){run.impacts.push({kind:e.kind,id:e.id,x:e.x,z:e.z,distance_m:run.along});}};
      startBtn.textContent='試験走行を中止';
      exportBtn.hidden=true;
      el.textContent=route.label+'：試験走行中';
    },
    input(now,fwd,strafe) {
      if(!active) return null;
      if(Math.hypot(fwd,strafe)>.1||app.keys.has('arrowleft')||app.keys.has('arrowright')) {finish('操作で中止');return null;}
      if(document.hidden||app.game.phase!=='spectate'||app.game.player.travelMode!=='drive'||app.game.player.insideHome){finish('中止');return null;}
      if(app.menuOpen) return {fwd:0,strafe:0,paused:true};
      const input=routeInput(active.route,app.game.player);
      active.along=Math.max(0,input.along);
      if(input.along>=active.route.distance){finish('完走');return null;}
      if(Math.abs(input.cross)>5 || now-active.started-(active.paused||0)>24000){finish('未完走');return null;}
      return input;
    },
    sample(now,frameMs) {
      const a=active;
      if(!a||app.menuOpen||frameMs<=0||now<a.started)return;
      const p=app.game.player, c=app.view.camera;
      const stage=a.along<1?'entry':'drive';
      const row={dt_ms:frameMs,stage,x:p.x,z:p.z,distance_m:a.along};
      a.frames.push(row);
      if(now-a.lastSample<CONTACT_INTERVAL)return;
      a.lastSample=now;
      const contact=probe(app.view);
      const pose=contact??{points:{car:[p.x,p.elevationM||0,p.z],camera:c.position},rotations:{camera:c.quaternion}};
      const t=(now-a.started)/1000;
      a.trace.sample({frame:a.sampleCount++,t,points:pose.points,rotations:pose.rotations,locks:pose.locks,dt_ms:frameMs});
      if(contact) a.contact.push({t,x:p.x,z:p.z,gaps:contact.signed});
    },
    download() {
      if(!report)return;
      const link=document.createElement('a');
      const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      link.href=url;
      link.download='tokorozawa-orbit-'+report.trial.route+'.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
  };
}