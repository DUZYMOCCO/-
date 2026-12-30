// Physical bodies exist only between a vehicle contact and the get-up transition.
// All coordinates use metres and +Y up. Bone origins are joints, not centres of mass.
import * as C from '../vendor/cannon-es-0.20.0.js';
import {Quaternion,Vector3,Euler} from '../vendor/r188/three.module.min.js';
import {nearby,sedan,sweepBox} from './drive.js?v=60';

const H=1/120, BODY=1, STATIC=2, VEHICLE=4;
const clothing=new C.Material('clothing'),paint=new C.Material('paint');
const vec=(x=0,y=0,z=0)=>new C.Vec3(x,y,z);
const axisX=vec(1), axisY=vec(0,1);
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const turn=(x=0,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'));

// Two sets of rest proportions, matching the instanced crowd and articulated store rigs.
function skeleton(shop) {
  const hip=shop ? .90:.66, leg=shop ? .88:.632, knee=shop ? .44:.334;
  const waist=shop ? .98:.765, chest=shop?1.21:.964, head=shop?1.475:1.225;
  const shoulder=shop?1.43:1.16, elbow=shop?1.165:.93, wrist=shop ? .91:.72;
  const specs=[];
  function add(name,parent,origin,mass,offset,radius,span,angle,twist,hinge=0){
    specs.push({name,parent,origin,mass,offset,radius,span,angle,twist,hinge});
  }
  add('hips',null,vec(0,hip),10,vec(0,.012),.112,0);
  add('spine','hips',vec(0,waist),7,vec(0,(chest-waist)*.5),.106,0,.45,.44);
  add('chest','spine',vec(0,chest),15,vec(0,.137),.118,.058,.52,.47);
  add('head','chest',vec(0,head),5,vec(0,shop ? .19:.145),shop ? .144:.153,0,.74,.87);
  for(const side of [-1,1]){
    const k=side<0?'L':'R',a=side*.205,b=side*(shop ? .095:.1);
    add('arm'+k,'chest',vec(a,shoulder),2,vec(0,(elbow-shoulder)*.5),.058,(shoulder-elbow)*.5-.047,1.95,1.45);
    add('fore'+k,'arm'+k,vec(a,elbow),1.4,vec(0,(wrist-elbow)*.5),.051,(elbow-wrist)*.5-.048,0,0,-1);
    add('hand'+k,'fore'+k,vec(a,wrist),.58,vec(),.055,0,.76,.62);
    add('leg'+k,'hips',vec(b,leg),7,vec(0,(knee-leg)*.5),.078,(leg-knee)*.5-.062,1.16,.68);
    const ankle=shop ? .035:.042;
    add('shin'+k,'leg'+k,vec(b,knee),3.6,vec(0,(ankle-knee)*.5),.065,(knee-ankle)*.5-.065,0,0,1);
    add('shoe'+k,'shin'+k,vec(b,ankle,shop ? .042:.045),1,vec(0,0,.012),.053,0,.48,.38);
  }
  for(const part of specs){
    part.delta=part.origin.clone();
    if(part.parent)part.delta.vsub(specs.find(s=>s.name===part.parent).origin,part.delta);
  }
  return specs;
}
const street=skeleton(false),customer=skeleton(true);

// A hinge alone allows a full turn. Bound its free axis with a unilateral cone
// centred midway through flexion. Elbows and knees flex in opposite directions.
class Flexion extends C.HingeConstraint {
  constructor(a,b,opts,sign){
    super(a,b,{...opts,axisA:axisX,axisB:axisX});
    this.mid=new C.Quaternion().setFromAxisAngle(axisX,sign*1.15).vmult(axisY);
    this.stop=new C.RotationalEquation(a,b);
    this.stop.maxAngle=1.19;
    this.stop.maxForce=0;
    this.equations.push(this.stop);
  }
  update(){
    super.update();
    this.bodyA.vectorToWorldFrame(this.mid,this.stop.axisA);
    this.bodyB.vectorToWorldFrame(axisY,this.stop.axisB);
  }
}

function assemble(world,actor,shop,base,yaw,hit,onContact){
  const scale=actor.heightScale||1, specs=shop?customer:street;
  const parts={}, joints=[], root=new Vector3(base.x,base.y,base.z);
  for(const spec of specs){
    const {name,mass,offset,span,radius}=spec;
    const parent=parts[spec.parent];
    const local=parent?new Quaternion():turn(0,yaw);
    const sign=name.endsWith('R')?1:-1;
    if(hit.nodes){
      local.multiply(hit.nodes[name].quaternion);
    }else if(!shop && actor.phase!=null){
      // Match the visible gait of the instanced street model on the hand-off frame.
      if(name.startsWith('arm'))local.copy(turn(sign*hit.stride*.78,0,-sign*.05));
      if(name.startsWith('leg'))local.copy(turn(-sign*hit.stride));
    }else{
      if(name.startsWith('arm'))local.copy(turn(-.11,0,sign*.22));
      if(name.startsWith('fore'))local.copy(turn(-.25));
      if(name.startsWith('leg'))local.copy(turn(sign*hit.stride-.09,0,sign*.045));
      if(name.startsWith('shin'))local.copy(turn(.17));
    }
    const q=parent?parent.q.clone().multiply(local):local.clone();
    const origin=new Vector3().copy(spec.delta).multiplyScalar(scale);
    if(parent)origin.applyQuaternion(parent.q).add(parent.origin);
    else origin.add(root);
    if(hit.pose){
      // A fresh collision can interrupt a get-up. Preserve every measured joint.
      local.copy(hit.pose[name].local);
      q.copy(hit.pose[name].q);
      origin.copy(hit.pose[name].origin);
    }
    const centre=new Vector3().copy(offset).multiplyScalar(scale).applyQuaternion(q).add(origin);
    const body=new C.Body({material:clothing,mass:mass*scale,position:vec().copy(centre),
      quaternion:new C.Quaternion().copy(q),linearDamping:.21,angularDamping:.72,
      collisionFilterGroup:BODY,collisionFilterMask:BODY|STATIC|VEHICLE});
    const ball=new C.Sphere(radius*scale);
    if(name.startsWith('shoe')){
      for(const z of [-.062,.022,.094])body.addShape(ball,vec(0,0,z*scale));
    }else if(span){
      const n=Math.ceil(2*span/(1.48*radius));
      for(let i=0;i<=n;i++)body.addShape(ball,vec(0,span*(2*i/n-1)*scale));
    }else body.addShape(ball);
    world.addBody(body);
    body.addEventListener('collide',onContact);
    parts[name]={spec,body,q,origin,local,offset:offset.scale(scale),rest:turn()};
    if(parent){
      const opts={pivotA:spec.delta.scale(scale).vsub(parent.offset),pivotB:offset.scale(-scale),
        collideConnected:false,maxForce:1e5};
      const joint=spec.hinge?new Flexion(parent.body,body,opts,spec.hinge):
        new C.ConeTwistConstraint(parent.body,body,{...opts,axisA:axisY,axisB:axisY,angle:spec.angle,twistAngle:spec.twist});
      for(const eq of joint.equations)eq.setSpookParams(2e7,3,H);
      world.addConstraint(joint);joints.push(joint);
    }
  }
  // The bumper transfers momentum near the pelvis. Off-centre impulse and the
  // actual kinematic car hull provide the torque, with no prescribed fall angle.
  const speed=Math.min(25,hit.speed);
  for(const {body} of Object.values(parts)){
    const lateral=hit.side*speed*.16;
    body.velocity.set(hit.dx*speed*.18+hit.dz*lateral,speed*.078,hit.dz*speed*.18-hit.dx*lateral);
  }
  const impulse=vec(hit.dx*speed*12,speed*5,hit.dz*speed*12).scale(scale);
  const contact=vec(hit.dz*hit.side*.064,-.055,-hit.dx*hit.side*.064);
  parts.hips.body.applyImpulse(impulse.scale(.55),contact);
  parts.spine.body.applyImpulse(impulse.scale(.28),contact);
  parts.chest.body.applyImpulse(impulse.scale(.13),contact);
  parts[hit.side>0?'legR':'legL'].body.applyImpulse(impulse.scale(.23),vec(0,-.045));
  parts[hit.side>0?'legL':'legR'].body.applyImpulse(impulse.scale(.12));
  return {actor,shop,parts,joints,scale,yaw,time:0,quiet:0,contacts:0,phase:'physics'};
}

const tmp=new Vector3();
function readPose(d){
  for(const part of Object.values(d.parts)){
    const parent=d.parts[part.spec.parent];
    part.q.copy(part.body.quaternion);
    if(parent)part.local.copy(parent.q).invert().multiply(part.q);
    else part.local.copy(part.q);
    // Project small solver errors out of the displayed chain. Never stretch a limb.
    if(parent)part.origin.copy(part.spec.delta).multiplyScalar(d.scale).applyQuaternion(parent.q).add(parent.origin);
    else part.origin.copy(part.body.position).sub(tmp.copy(part.offset).applyQuaternion(part.q));
  }
}

// Keep limb lengths fixed while blending the measured resting pose through
// a crouch. Only this stand-up transition uses keyed joint rotations.
function stand(d,dt,ground){
  d.rise+=dt;
  const u=smooth(d.rise/.62),v=smooth((d.rise-.54)/.55);
  for(const part of Object.values(d.parts)){
    const parent=d.parts[part.spec.parent];
    part.local.copy(part.down).slerp(part.crouch,u).slerp(part.rest,v);
    if(parent){
      part.q.copy(parent.q).multiply(part.local);
      part.origin.copy(part.spec.delta).multiplyScalar(d.scale).applyQuaternion(parent.q).add(parent.origin);
    }else{
      part.q.copy(part.local);
      part.origin.copy(d.start).lerp(d.standing,u);
      part.origin.y-=(d.shop ? .26:.19)*d.scale*u*(1-v);
    }
  }
  // A knee or hand may sweep below the pavement during the transition. Lift
  // the complete chain by the minimum amount needed for ground clearance.
  let lift=0;
  for(const p of Object.values(d.parts)){
    tmp.copy(p.offset).applyQuaternion(p.q).add(p.origin);
    const low=p.spec.radius+Math.abs(1-2*(p.q.x*p.q.x+p.q.z*p.q.z))*p.spec.span;
    lift=Math.max(lift,ground(tmp.x,tmp.z)+low*d.scale-tmp.y);
  }
  for(const p of Object.values(d.parts))p.origin.y+=lift*(1-v);
  return d.rise>=1.09;
}

function prepareStand(d,target){
  d.rise=0;d.phase='rising';
  d.start=d.parts.hips.origin.clone();
  d.standing=target;
  for(const [name,p] of Object.entries(d.parts)){
    p.down=p.local.clone();
    p.crouch=turn();
    if(name==='hips'){p.rest=turn(0,d.yaw);p.crouch=turn(.28,d.yaw);}
    if(name==='spine')p.crouch=turn(.39);
    if(name==='head')p.crouch=turn(-.37);
    if(name.startsWith('leg'))p.crouch=turn(-1.14);
    if(name.startsWith('shin'))p.crouch=turn(1.53);
    if(name.startsWith('shoe'))p.crouch=turn(-.58);
    if(name.startsWith('arm'))p.crouch=turn(-1.15,0,name.endsWith('R') ? .23:-.23);
    if(name.startsWith('fore'))p.crouch=turn(-.44);
  }
}

export class Ragdolls {
  constructor(ground=()=>0,road=()=>[]){
    this.ground=ground;
    this.road=road;
    this.active=new Map();
    this.surfaces=new Map();
    this.world=null;
    this.clock=0;this.audioDelay=0;this.thud=false;
  }

  start(actor,shop,x,z,yaw,hit){
    const previous=this.active.get(actor);
    if(previous){
      if(previous.phase!=='rising')return;
      hit={...hit,pose:previous.parts};
    }
    if(!this.world){
      this.world=new C.World({gravity:vec(0,-9.81)});
      this.world.addContactMaterial(new C.ContactMaterial(clothing,paint,{friction:.016,restitution:.08}));
      this.world.solver.iterations=22;
      this.world.solver.tolerance=1e-5;
      Object.assign(this.world.defaultContactMaterial,{friction:.53,restitution:.055,
        contactEquationStiffness:1e7,contactEquationRelaxation:3});
    }
    const bob=hit.nodes ? hit.nodes.hips.position.y-.90 :
      !shop && actor.phase!=null ? Math.abs(Math.sin(actor.phase))*.02 : .025;
    const base={x,y:this.ground(x,z)+bob*(actor.heightScale||1),z};
    const onContact=e=>{
      if(e.body.collisionFilterGroup===STATIC || e.body.collisionFilterGroup===VEHICLE){
        d.contacts++;
        if(!this.audioDelay && Math.abs(e.contact.getImpactVelocityAlongNormal())>2.6){
          this.audioDelay=.32;this.thud=true;
        }
      }
    };
    actor.reaction??={x:0,z:0};
    const d=assemble(this.world,actor,shop,base,yaw,hit,onContact);
    d.anchorX=previous?.anchorX??(x-actor.reaction.x);
    d.anchorZ=previous?.anchorZ??(z-actor.reaction.z);
    this.active.set(actor,d);actor.reaction.active=true;
    readPose(d);
    if(hit.car)this.syncSurfaces(hit.car,0);
    return d;
  }

  release(d){
    for(const j of d.joints)this.world.removeConstraint(j);
    for(const p of Object.values(d.parts))this.world.removeBody(p.body);
    d.joints.length=0;
  }

  remove(actor){
    const d=this.active.get(actor);
    if(!d)return;
    if(d.phase==='physics')this.release(d);
    this.active.delete(actor);
    delete actor.reaction;
    if(!this.active.size)this.clearWorld();
  }

  clearWorld(){
    if(this.world)for(const b of this.surfaces.values())this.world.removeBody(b);
    this.surfaces.clear();this.world=null;this.clock=0;this.audioDelay=0;this.thud=false;
  }
  reset(){
    for(const actor of this.active.keys())this.remove(actor);
  }

  // A terrain tile is shared by all people in the same patch. The heightfield
  // samples the town DEM plus the pavement once and stays in world space.
  terrain(i,j){
    const key='ground/'+i+'/'+j;
    const x=i*8,z=(j+1)*8;
    if(!this.surfaces.has(key)){
      const data=Array.from({length:17},(_,a)=>Array.from({length:17},(_,b)=>this.ground(x+a*.5,z-b*.5)));
      const tile=new C.Body({mass:0,position:vec(x,0,z),shape:new C.Heightfield(data,{elementSize:.5}),
        collisionFilterGroup:STATIC,collisionFilterMask:BODY});
      tile.quaternion.setFromAxisAngle(axisX,-Math.PI/2);
      this.world.addBody(tile);this.surfaces.set(key,tile);
    }
    this.surfaces.get(key).used=true;
  }

  obstacle(b,stepTime){
    const car=b.kind==='player'||b.kind==='traffic';
    const key=car?b.id:b;
    const x=b.x??(b.minX+b.maxX)/2,z=b.z??(b.minZ+b.maxZ)/2;
    const w=b.w??(b.maxX-b.minX)/2,l=b.l??(b.maxZ-b.minZ)/2;
    const y=this.ground(x,z);
    let body=this.surfaces.get(key);
    if(!body){
      body=new C.Body({mass:0,type:car?C.Body.KINEMATIC:C.Body.STATIC,
        collisionFilterGroup:car?VEHICLE:STATIC,collisionFilterMask:BODY,position:vec(x,y,z)});
      if(car){
        body.material=paint;
        // A shallow undertray and sloping fore/aft panels let a body roll off the hood.
        body.addShape(new C.Box(vec(w,.285,l*.73)),vec(0,.39,0));
        for(const side of [-1,1]){
          const slope=new C.Quaternion().setFromAxisAngle(axisX,side*.36);
          body.addShape(new C.Box(vec(.94*w,.18,.57)),vec(0,.495,side*(l-.62)),slope);
        }
        for(const side of [-1,1]){
          const crown=new C.Quaternion().setFromAxisAngle(vec(0,0,1),-side*.16);
          body.addShape(new C.Box(vec(w*.405,.245,l*.57)),vec(side*w*.40,.915,-.19),crown);
        }
      }else{
        const height=b.height??(b.low ? .86 : b.id?.startsWith('ext_car') ? 1.23 : b.kind==='vending' ? 1.94 : 6);
        body.addShape(new C.Box(vec(w,height/2+.4,l)),vec(0,height/2-.4));
      }
      this.world.addBody(body);this.surfaces.set(key,body);
    }
    if(body.used)return;
    body.used=true;
    if(car){
      const dx=x-body.position.x,dz=z-body.position.z;
      if(Math.hypot(dx,dz)>2 || !stepTime){
        body.position.set(x,y,z);body.velocity.setZero();
      }else body.velocity.set(dx/stepTime,(y-body.position.y)/stepTime,dz/stepTime);
    }
    body.quaternion.setFromAxisAngle(axisY,b.yaw||0);
    body.aabbNeedsUpdate=true;
  }

  syncSurfaces(car,stepTime){
    for(const b of this.surfaces.values())b.used=false;
    for(const d of this.active.values()){
      if(d.phase!=='physics')continue;
      const p=d.parts.hips.body.position;
      for(let i=Math.floor((p.x-3)/8);i<=Math.floor((p.x+3)/8);i++)
        for(let j=Math.floor((p.z-3)/8);j<=Math.floor((p.z+3)/8);j++)this.terrain(i,j);
      for(const b of nearby(p,this.road(p.x,p.z))){
        const x=b.x??(b.minX+b.maxX)/2,z=b.z??(b.minZ+b.maxZ)/2;
        if(Math.abs(x-p.x)<(b.w??(b.maxX-b.minX)/2)+4 &&
           Math.abs(z-p.z)<(b.l??(b.maxZ-b.minZ)/2)+4)this.obstacle(b,stepTime);
      }
      if(car && Math.hypot(car.x-p.x,car.z-p.z)<8)
        this.obstacle({...sedan,x:car.x,z:car.z,yaw:car.carYaw,kind:'player',id:'player'},stepTime);
    }
    for(const [key,b] of this.surfaces)if(!b.used){this.world.removeBody(b);this.surfaces.delete(key);}
  }

  standPoint(d,car){
    const p=d.parts.hips.origin,around=nearby(p,this.road(p.x,p.z));
    if(car)around.push({...sedan,x:car.x,z:car.z,yaw:car.carYaw});
    for(let i=0;i<85;i++){
      const r=Math.ceil(i/12)*.48,a=i*2.39996;
      const x=p.x+r*Math.sin(a),z=p.z+r*Math.cos(a);
      const box={x,z,w:.31,l:.31,yaw:0};
      if(!around.some(b=>sweepBox(box,b,0,0)))return new Vector3(x,this.ground(x,z)+d.parts.hips.spec.origin.y*d.scale,z);
    }
    return null;
  }

  interruptRise(car){
    const sign=Math.sign(car.carSpeed),s=Math.sin(car.carYaw)*sign,c=Math.cos(car.carYaw)*sign;
    for(const d of this.active.values()){
      if(d.phase!=='rising')continue;
      const {x,z}=d.parts.hips.origin;
      const along=(x-car.x)*s+(z-car.z)*c,side=(x-car.x)*c-(z-car.z)*s;
      if(along<0 || along>sedan.l+.24 || Math.abs(side)>sedan.w+.24)continue;
      this.start(d.actor,d.shop,x,z,d.yaw,{car,speed:Math.abs(car.carSpeed),dx:s,dz:c,
        side:side<0?-1:1,stride:0});
      car.carSpeed*=.93;
    }
  }

  step(dt,car){
    if(!this.active.size)return;
    if(car && Math.abs(car.carSpeed)>3.3)this.interruptRise(car);
    this.clock+=Math.min(.1,Math.max(0,dt));
    const steps=Math.floor((this.clock+1e-10)/H);
    this.clock-=steps*H;
    if(!steps)return;
    this.syncSurfaces(car,steps*H);
    for(let i=0;i<steps;i++){
      this.audioDelay=Math.max(0,this.audioDelay-H);
      this.world.step(H);
      for(const d of this.active.values())if(d.phase==='physics'){
        d.time+=H;
        let energy=0;
        for(const {body} of Object.values(d.parts)){
          energy+=body.velocity.lengthSquared()+.015*body.angularVelocity.lengthSquared();
        }
        d.quiet=energy<2.4?d.quiet+H:0;
      }
    }
    for(const [actor,d] of this.active){
      if(d.phase==='physics'){
        readPose(d);
        if(d.contacts && d.time>1.15 && d.quiet>.26){
          const target=this.standPoint(d,car);
          if(target){this.release(d);prepareStand(d,target);}
        }
      }else if(stand(d,steps*H,this.ground)){
        const x=d.standing.x-d.anchorX,z=d.standing.z-d.anchorZ;
        this.remove(actor);
        if(d.shop && actor.state==='entering'){
          actor.x=d.standing.x;
          actor.z=d.standing.z;
          actor.reaction={x:0,z:0,alert:0,yaw:d.yaw,active:false,resumeDoor:true};
        }else actor.reaction={x,z,alert:0,yaw:d.yaw,active:false,returning:!d.shop};
      }
    }
  }

  stats(){
    let bodies=0,joints=0,rising=0;
    for(const d of this.active.values()){
      if(d.phase==='physics'){bodies+=Object.keys(d.parts).length;joints+=d.joints.length;}
      else rising++;
    }
    return {active:this.active.size,bodies,joints,rising,surfaces:this.surfaces.size};
  }
}
