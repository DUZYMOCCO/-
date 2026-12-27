import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

export const REN_WALK_SPEED=1.55;
const clamp01=n=>Math.max(0,Math.min(1,n));
export function townRenMotion(dx,dz,yaw){
  const speedDistance=Math.hypot(dx,dz);
  if(speedDistance<1e-5)return {yaw,moving:false};
  return {yaw:Math.atan2(-dx,-dz),moving:true};
}
export async function loadTownRen(){
  const {scene,animations}=await new GLTFLoader().loadAsync(new URL('./assets/harbor-boy-walk-v51.glb',import.meta.url).href);
  const clip=animations[0];
  if(!clip||clip.tracks.length!==60)throw Error('Missing Ren V51 walk');
  let skin;
  scene.traverse(o=>{if(o.isSkinnedMesh){skin=o;o.frustumCulled=false;}});
  if(skin?.skeleton.bones.length!==20)throw Error('Unexpected Ren V51 rig');
  const wrap=new T.Group();
  scene.rotation.y=Math.PI;
  wrap.add(scene);
  const walk=new T.AnimationClip('walk',1,clip.tracks.map(t=>t.clone().shift(-.03125)));
  const standing=new T.AnimationClip('stand',1,walk.tracks.map(t=>{
    const i=t.createInterpolant(),a=i.evaluate(.02).slice(),b=i.evaluate(.52).slice();
    if(a.length===4)new T.Quaternion().fromArray(a).slerp(new T.Quaternion().fromArray(b),.5).toArray(a);
    else for(let j=0;j<a.length;j++)a[j]=(a[j]+b[j])*.5;
    return new t.constructor(t.name,[0],a);
  }));
  const mixer=new T.AnimationMixer(scene);
  const stroll=mixer.clipAction(walk).play(),idle=mixer.clipAction(standing).play();
  let weight=0, initialized=false;
  stroll.setEffectiveWeight(0);idle.setEffectiveWeight(1);mixer.update(0);wrap.updateMatrixWorld(true);
  const v=new T.Vector3();
  let ground=Infinity;
  for(let j=0;j<skin.geometry.attributes.position.count;j++)ground=Math.min(ground,skin.getVertexPosition(j,v).applyMatrix4(skin.matrixWorld).y);
  const idleOffset=T.MathUtils.clamp(.006-ground,-.07,.07);
  return {object:wrap, reset(){initialized=false;weight=0;stroll.time=0;}, update(dt,pose,floor,dx,dz,turning){
    const m=townRenMotion(dx,dz,pose.yaw);
    const target=m.moving?m.yaw:(turning||!initialized?pose.yaw:wrap.rotation.y);
    const turn=Math.atan2(Math.sin(target-wrap.rotation.y),Math.cos(target-wrap.rotation.y));
    wrap.rotation.y=initialized?wrap.rotation.y+turn*Math.min(1,dt*18):target;
    initialized=true;
    wrap.position.set(pose.x,floor,pose.z);
    const prior=weight;
    weight+=(Number(m.moving)-weight)*(1-Math.exp(-dt*17));
    if(prior<.015&&m.moving)stroll.time=0;
    const rate=m.moving?T.MathUtils.clamp(Math.hypot(dx,dz)/Math.max(dt,.001)/REN_WALK_SPEED,.25,1.15):.55;
    stroll.setEffectiveTimeScale(rate).setEffectiveWeight(clamp01(weight));
    idle.setEffectiveWeight(clamp01(1-weight));
    scene.position.y=idleOffset*(1-weight);
    mixer.update(dt);
  }};
}
