import { specializationOf, creditSpecialization } from './specialization.js?v=66';

const contact = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const clock=world=>world.specializationTime ?? world.time;
const ready=(world,a)=> !(a.specializationReadyAt>clock(world));
function cue(world,a,kind, cooldown) {
  a.specializationReadyAt=clock(world)+cooldown;
  a.specializationCue=kind;
  a.specializationCueUntil=world.time+.65;
}
function nearbyFriends(world, a, radius) {
  const found=[];
  if(world.player!==a && world.player?.hp>0 && contact(a,world.player)<=radius)found.push(world.player);
  for(const other of world.allies) if(other!==a && other.alive && other.hp>0 && contact(a,other)<=radius) found.push(other);
  return found;
}

export function specializationRuntime(record, classId) {
  return {specializationClass:classId,specialization:specializationOf(record,classId),specializationTraining:{}};
}

function shield(world, subject, charges, duration) {
  if(!(subject.hp>0))return;
  const live=subject.specializationShieldUntil>clock(world)?subject.specializationShieldCharges||0:0;
  subject.specializationShieldCharges=Math.max(charges,live);
  subject.specializationShieldUntil=Math.max(subject.specializationShieldUntil||0,clock(world)+duration);
}

export function mitigateSpecializationHit(world,target,amount) {
  if(!(amount>0) || !(target.specializationShieldUntil>clock(world))||!(target.specializationShieldCharges>0))return amount;
  target.specializationShieldCharges--;
  world.spawnBurst(target.x,target.y-18,'#d7dc9e',3,68,2.4);
  return Math.max(1,Math.round(amount*.40));
}

export function recordSpecializationControl(actor, enemy) {
  creditSpecialization(actor,'trap',enemy.id);
  creditSpecialization(actor,'bind',enemy.id);
}

export function onClassUpBarrier(world,actor,firstHealed) {
  if(!ready(world,actor))return;
  if(actor.specialization==='ward') {
    shield(world,actor,2,5.0);
    for(const mate of nearbyFriends(world,actor,160).slice(0,5))shield(world,mate,2,5.0);
    cue(world,actor,'ward',2.1);
    world.shockwaves.push({x:actor.x,y:actor.y,radius:95,color:'#f2d685',life:.50,maxLife:.50});
  } else if(actor.specialization==='heal'&&firstHealed) {
    spreadHealing(world,actor,firstHealed,Math.max(15,Math.round(world.stats.barrierHeal*.8)));
  }
}

function spreadHealing(world,actor,anchor,quantity) {
  const around=nearbyFriends(world,actor,178).filter(m=>m!==anchor&&m.hp<m.maxHp&&contact(anchor,m)<116);
  let healed=0;
  for(const subject of [anchor,...around.slice(0,3)]) {
    const amount=Math.min(quantity,subject.maxHp-subject.hp);
    if(amount<=0)continue;
    subject.hp+=amount;
    world.addPopup(subject.x,subject.y-48,'+'+Math.round(amount),'#a7f3d0',13,.6);
    healed++;
  }
  if(healed) {
    cue(world,actor,'heal',3.4);
    world.shockwaves.push({x:anchor.x,y:anchor.y,radius:77,color:'#8ef0ba',life:.44,maxLife:.44});
  }
}

// Called only after an actual hp or ward reduction. Follow-up damage never feeds a second technique.
export function onSpecializationContact(world, actor, target, kind, event, followUp) {
  if(!actor?.specializationTraining||!(actor.hp>0))return;
  if(kind==='melee') creditSpecialization(actor,'assault',target.id);
  if(kind==='arrow') {
    if(event.distance>=132)creditSpecialization(actor,'marksman',target.id);
    if(event.distance<=200)creditSpecialization(actor,'volley',target.id);
  }
  if(kind==='spirit' && target.isYokai) {
    if(event.ward>0)creditSpecialization(actor,'fury',target.id);
    if(event.broke)creditSpecialization(actor,'ward','break:'+target.id);
    // Talismans in the field protect wounded allies before this actor can learn group healing.
    const anchor = nearbyFriends(world,actor,175).find(m=>m.hp<m.maxHp-5 && contact(target,m)<=150);
    if(anchor) {
      creditSpecialization(actor,'heal',anchor.id);
      if(actor.specialization==='heal'&&ready(world,actor)) {
        spreadHealing(world,actor,anchor,Math.max(15,Math.round(actor.atk||world.stats.talismanDmg)));
      }
    }
  }
  if(!ready(world,actor))return;
  const id=actor.specialization;
  if(id==='assault'&&kind==='melee') {
    const neighbors=world.enemies.filter(e=>e!==target&&e.alive&&contact(e,target)<=78).slice(0,3);
    if(neighbors.length) {
      cue(world,actor,id,1.1);
      world.shockwaves.push({x:target.x,y:target.y,radius:79,color:'#ffc078',life:.37,maxLife:.37});
      for(const e of neighbors)followUp(e,'physical',Math.max(12,(event.hp+event.ward)*.63),45);
    }
  } else if(id==='guard'&&kind==='melee') {
    cue(world,actor,id,2.4);
    shield(world,actor,2,4.2);
    const nearby=nearbyFriends(world,actor,92).sort((a,b)=>contact(actor,a)-contact(actor,b));
    for(const mate of nearby.slice(0,2))shield(world,mate,1,4.2);
    world.shockwaves.push({x:actor.x,y:actor.y,radius:67,color:'#dacc9d',life:.35,maxLife:.35});
  } else if(id==='fury'&&kind==='spirit'&&target.isYokai&&event.ward>0) {
    const other=world.enemies.find(e=>e!==target&&e.alive&&e.isYokai&&contact(e,target)<=132);
    if(other) {
      cue(world,actor,id,1.15);
      world.shockwaves.push({x:other.x,y:other.y,radius:55,color:'#75d7fa',life:.41,maxLife:.41});
      followUp(other,'spirit',Math.max(20,(event.hp+event.ward)*.80),36);
    }
  } else if(id==='ward'&&kind==='spirit'&&target.isYokai) {
    const nearby=nearbyFriends(world,actor,148).slice(0,4);
    if(nearby.length)onClassUpBarrier(world,actor,null);
  } else if(id==='bind'&&kind==='throw'&&target.alive) {
    cue(world,actor,id,.9);
    target.slowTimer=Math.max(target.slowTimer||0,2.9);
    target.slowFactor=Math.min(target.slowFactor||1,.26);
    target.disruptedTimer=Math.max(target.disruptedTimer||0,1.05);
    world.shockwaves.push({x:target.x,y:target.y,radius:34,color:'#b0d1ec',life:.36,maxLife:.36});
  }
}

export function pushClassUpArrow(world, pr, actor) {
  if(actor?.specializationTraining) { pr.specializationOriginX=actor.x; pr.specializationOriginY=actor.y; }
  if (actor?.specialization==='marksman') {
    pr.classUpArrow={ hits:new Set(), remaining:2 };
  } else if (actor?.specialization==='volley') {
    const aim=Math.atan2(pr.vy,pr.vx), speed=Math.hypot(pr.vx,pr.vy);
    pr.dmg*=.69;
    // Fan arrows share the release but have independent collision checks.
    for(const offset of [-.21,.21])world.projectiles.push({...pr,vx:Math.cos(aim+offset)*speed,vy:Math.sin(aim+offset)*speed});
  }
  world.projectiles.push(pr);
}
