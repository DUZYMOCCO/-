// Arcade-only presentation: endpoints are provided by gameplay; this module never
// chooses a target, performs a hit test, or alters a combat result.
export function createShotArt(THREE,scene){
  const shellGeometry=new THREE.CapsuleGeometry(.19,.49,3,8);
  const trailGeometry=new THREE.CapsuleGeometry(1,1,2,6);
  const flareGeometry=new THREE.OctahedronGeometry(1,0);
  const shellPaint=new THREE.MeshBasicMaterial({color:0xfff8c9,fog:false,toneMapped:false});
  const trailPaint=new THREE.MeshBasicMaterial({
    color:0xff9d27,transparent:true,opacity:.79,depthWrite:false,fog:false,toneMapped:false
  });
  const flashPaint=new THREE.MeshBasicMaterial({
    color:0xffcf65,transparent:true,depthWrite:false,fog:false,toneMapped:false
  });
  const pool=[];
  const up=new THREE.Vector3(0,1,0), direction=new THREE.Vector3(), tail=new THREE.Vector3();
  let clock=0,disposed=false;
  for(let i=0;i<6;i++){
    const shell=new THREE.Mesh(shellGeometry,shellPaint);
    const trail=new THREE.Mesh(trailGeometry,trailPaint);
    const flash=new THREE.Mesh(flareGeometry,flashPaint.clone());
    shell.name='arcade-shot-shell';trail.name='arcade-shot-streak';flash.name='arcade-shot-flash';
    trail.renderOrder=11;shell.renderOrder=12;flash.renderOrder=13;
    for(const mesh of [trail,shell,flash]){mesh.visible=false;scene.add(mesh);}
    pool.push({shell,trail,flash,from:new THREE.Vector3(),to:new THREE.Vector3(),active:false});
  }
  const isPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&Number.isFinite(p?.z);
  function sample(o,t,out){
    out.lerpVectors(o.from,o.to,t);
    out.y+=Math.sin(Math.PI*t)*o.lift;
    return out;
  }
  function pose(o){
    const t=Math.min(1,o.age/o.duration);
    sample(o,t,o.shell.position);
    sample(o,Math.max(0,t-.29),tail);
    direction.subVectors(o.shell.position,tail);
    const span=direction.length();
    o.trail.visible=span>.14;
    if(span>.14){
      direction.multiplyScalar(1/span);
      o.shell.quaternion.setFromUnitVectors(up,direction);
      o.trail.quaternion.copy(o.shell.quaternion);
      o.trail.position.lerpVectors(tail,o.shell.position,.5);
      o.trail.scale.set(.11,span/3,.11);
    }
    const ft=Math.min(1,o.age/.095);
    o.flash.visible=ft<1;
    if(ft<1){
      o.flash.material.opacity=(1-ft)*.88;
      o.flash.scale.setScalar(.39+ft*.86);
    }
  }
  function finish(o,notify){
    o.active=false;o.shell.visible=o.trail.visible=o.flash.visible=false;
    const impact=o.impact;o.impact=null;
    if(notify&&typeof impact==='function')impact();
  }
  function fire({from,to,impact}={}){
    if(disposed||!isPoint(from)||!isPoint(to))return false;
    const o=pool.find(s=>!s.active)??pool.reduce((a,b)=>a.order<b.order?a:b);
    if(o.active)finish(o,true);
    o.active=true;o.impact=impact;o.age=0;o.order=++clock;
    o.from.copy(from);o.to.copy(to);
    const span=o.from.distanceTo(o.to);
    o.duration=.20+Math.min(.12,span*.004);
    o.lift=Math.min(1.45,span*.058);
    o.shell.visible=true;o.flash.position.copy(o.from);
    direction.subVectors(o.to,o.from);
    if(direction.lengthSq()>0)o.shell.quaternion.setFromUnitVectors(up,direction.normalize());
    else o.shell.quaternion.identity();
    pose(o);
    return true;
  }
  function update(dt){
    if(!Number.isFinite(dt)||dt<0||disposed)return;
    for(const o of pool){
      if(!o.active)continue;
      o.age+=dt;
      if(o.age>=o.duration)finish(o,true);
      else pose(o);
    }
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const o of pool){
      finish(o,false);
      scene.remove(o.shell,o.trail,o.flash);o.flash.material.dispose();
    }
    shellGeometry.dispose();trailGeometry.dispose();flareGeometry.dispose();
    shellPaint.dispose();trailPaint.dispose();flashPaint.dispose();
  }
  return {fire,update,dispose};
}
