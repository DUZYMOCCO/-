/** Branch styling consumes the shipped world-space gait and reaction tracks.
 * All distances below are right-facing battle pixels relative to the ground. */
import { recruitPortrait } from './recruit-portrait.js?v=16';
import { HERO_CLASSES } from './gear.js?v=6';
import { createGait, gaitActorFor, gaitPose, gaitDrawOps, rigOf, gaitContactPoint } from './gait.js?v=65';
import { combatReactionView, articulatedReaction } from './combat-reaction-art.js?v=65';
import { soldierWeaponPose } from './soldier-melee-art.js?v=2';
import { ALLY_MOTIONS } from './ally-motion.js?v=12';
import { peerClassOf } from './gear.js?v=6';

export const BRANCHES = {
  assault: { job:'soldier', title:'攻撃型', hip:37, stance:18, lean:.13, width:1, head:0, hair:0 },
  guard: { job:'soldier', title:'防御型', hip:30, stance:27, lean:-.045, width:1.14, head:4, hair:2 },
  marksman: { job:'archer', title:'狙撃型', hip:40, stance:12, lean:-.035, width:.98, head:2, hair:3 },
  volley: { job:'archer', title:'中距離連射型', hip:34, stance:21, lean:.26, width:.92, head:5, hair:0 },
  fury: { job:'caster', title:'攻撃型', hip:36, stance:21, lean:.16, width:.96, head:1, hair:0 },
  heal: { job:'caster', title:'回復型', hip:39, stance:11, lean:.04, width:.95, head:4, hair:2 },
  ward: { job:'caster', title:'支援型', hip:39, stance:16, lean:-.08, width:1.05, head:3, hair:3 },
  trap: { job:'shinobi', title:'攻撃罠型', hip:30, stance:23, lean:.39, width:.95, head:0, hair:0 },
  bind: { job:'shinobi', title:'足止め型', hip:36, stance:16, lean:-.06, width:.94, head:6, hair:1 },
};
export const ROBES = { onmyoji:'陰陽師', monk:'僧', priest:'神主', miko:'巫女' };
export const FRAMES = [
  { name:'細身', width:.90, height:.95, head:1.02 },
  { name:'標準', width:1, height:1, head:1 },
  { name:'長身', width:1.06, height:1.085, head:.98 },
  { name:'重厚', width:1.18, height:1, head:1.04 },
];

// Starter stances and equipment must not impersonate a specialization, even
// when a legacy dressing room draft still contains a former branch choice.
const STARTER_LOOKS = {
  soldier: { job:'soldier', hip:37, stance:16, lean:.055, width:1, head:0 },
  archer: { job:'archer', hip:38, stance:14, lean:.08, width:.97, head:2 },
  caster: { job:'caster', hip:38, stance:14, lean:.02, width:1, head:1 },
  shinobi: { job:'shinobi', hip:34, stance:18, lean:.15, width:.93, head:6 },
};
const bodyLook = look => BRANCHES[look.branch] || STARTER_LOOKS[look.job];
const STARTER_FACE_POOL = Object.fromEntries(Object.keys(STARTER_LOOKS).map(job=>[job,
  Object.values(BRANCHES).filter(spec=>spec.job===job).map(spec=>spec.head)]));

export function actorVisualJob(unit) {
  const job=unit.heroClass || peerClassOf(unit);
  return Object.hasOwn(STARTER_LOOKS,job) ? job : 'soldier';
}

function branchFor(job,id) {
  return typeof id==='string' && Object.hasOwn(BRANCHES,id) && BRANCHES[id].job===job ? id : null;
}

export function earnedVisualBranch(unit) {
  return branchFor(actorVisualJob(unit),unit.specialization);
}

function makeLook(unit,selection,previewBranch) {
  const job=actorVisualJob(unit);
  const earned=earnedVisualBranch(unit);
  const isPreview=previewBranch!==undefined;
  const branch=isPreview ? branchFor(job,previewBranch) : earned;
  const peer=unit.isPeer, portrait=peer ? recruitPortrait(unit) : null;
  let seed=0;
  if (peer) for (const ch of String(unit.id)) seed=(seed*31+ch.codePointAt(0))>>>0;
  const valid=(n,max,fallback,min=0)=>Number.isInteger(n)&&n>=min&&n<=max?n:fallback;
  const robe=Object.hasOwn(ROBES,selection.robe)?selection.robe:Object.keys(ROBES)[(seed>>>4)%4];
  // Portrait identity is the same before and after a branch. Only clothing
  // and gait accents change deterministically when no cosmetics were chosen.
  const faces=STARTER_FACE_POOL[job];
  return { job, branch, preview:isPreview && branch!==earned, robe,
    frame:valid(selection.frame,3,peer?(seed>>>9)%4:1),
    face:valid(selection.face,7,peer?faces[seed%faces.length]:0), hair:valid(selection.hair,3,portrait?-1:0,-1),
    glasses:typeof selection.glasses==='boolean'?selection.glasses:portrait?.variant===1,
    portrait:portrait?{...portrait}:null };
}

export function fieldLook(unit,selection={}) {
  return makeLook(unit,selection || {},undefined);
}

function applyLook(unit,look,isPlayer) {
  unit.fieldLook=look;
  const actor=gaitActorFor(unit,isPlayer)||'sword';
  const g=unit.gait??=createGait(actor);
  const {stance}=bodyLook(look), x=rigOf(g.actor).pelvis[0];
  g.stanceNear=g.restNear=x+stance;
  g.stanceFar=g.restFar=x-stance;
}

export function dressPreview(unit,selection,branch) {
  applyLook(unit,makeLook(unit,selection||{},branch??null),!unit.isPeer);
}

export function dressFormation(world, overrides=new Map()) {
  for (const unit of [world.player,...world.allies.filter(a=>a.isPeer)]) {
    applyLook(unit,fieldLook(unit,overrides.get(unit.id)),unit===world.player);
  }
}

const { sin,cos,atan2,hypot,PI } = Math;
const sat = a => Math.min(1, Math.max(0,a));
const ease = a => sat(a)**2*(3-2*sat(a));
export const point = (x,y,r=0) => ({ x,y,r });
export function offset(p,x,y,angle=0) {
  const c=cos(p.r),s=sin(p.r);
  return point(p.x+c*x-s*y,p.y+s*x+c*y,p.r+angle);
}
function bend(a,b,length,side) {
  const x=b.x-a.x,y=b.y-a.y,d=Math.max(.001,hypot(x,y));
  const z=side*Math.sqrt(Math.max(0,length*length-d*d/4));
  return point(a.x+x*.5-z*y/d,a.y+y*.5+z*x/d);
}
function action(u) {
  if (u.meleeWeaponTime>0) return sat(1-u.meleeWeaponTime/u.meleeWeaponDuration);
  if (u.slashAnim>0) return sat(1-u.slashAnim/.22);
  const m=u.attackMotion;
  if (m && ALLY_MOTIONS[m.key]) {
    const a=ALLY_MOTIONS[m.key];
    return sat(m.elapsed/(a.windup+a.contact+a.follow+a.recover));
  }
  if (u.actionAnim>0) return sat(1-u.actionAnim/u.actionDuration);
  if (u.ninjaMeleeAnim>0) return sat(1-u.ninjaMeleeAnim/.19);
  if (u.swingAnim>0) return sat(1-u.swingAnim/.28);
  return 0;
}

// Preserve actual world pins, including the sole pivot while toeing off.
// On interpolated replay frames the original rig supplies interpolated ankles.
function sole(u,gait,ops,side,loc,react) {
  const bone=ops.find(p=>p.part===side+'Foot');
  const near=side==='near', f=loc[side], ground=gait.ground?.[side];
  const r=bone.rot;
  if (react) return point(bone.x,bone.y,r);
  const pin=gaitContactPoint(gait.actor,side,r,ground?.index);
  const flip=u.facingX<0?-1:1;
  let x=bone.x+pin.x,y=bone.y+pin.y;
  if (ground?.contact && (!u.gaitOps||u.stillPlanted?.[side])) {
    x=(ground.pinX-u.x)*flip;y=ground.pinY-u.y;
  } else if (gait.mode==='idle' || (!gait.ground && f.contact)) y=0;
  // Preserve the source sole's direction, including rigs whose rear foot faces back.
  const pts=rigOf(gait.actor).solePts[side];
  const reverse=pts[0][0]>pts[2][0];
  const pivot=(reverse?-1:1)*[-3.8,2.9,9.4][pin.index];
  const ankle=offset(point(x,y,r),-pivot,-4.3);
  ankle.reverse=reverse;
  ankle.pivot=pivot;
  return ankle;
}

export function branchPose(u,time=0,reduced=false) {
  const look=u.fieldLook, spec=bodyLook(look), form=FRAMES[look.frame];
  const g=u.gait || createGait('hero'), actor=g.actor;
  const loc=gaitPose(actor,g), rig=rigOf(actor);
  const hit=combatReactionView(u,reduced);
  const ops=hit ? articulatedReaction(actor,hit).ops : u.gaitOps || gaitDrawOps(actor,loc);
  const torso=ops.find(b=>b.part==='torso');
  const width=form.width*spec.width, tall=form.height;
  const phase=reduced?0:g.phase*2*PI;
  const moving=g.mode==='move'||g.mode==='dash', stride=moving?sin(phase):0;
  const t=hit?0:action(u);
  const drive=sin(t*PI), wind=ease(t/.28)-ease((t-.28)/.32), follow=ease((t-.28)/.32)-ease((t-.64)/.36);
  const breath=reduced||moving||hit?0:sin(time*2.7+look.face);
  const run=reduced?0:g.runMix||0;
  const y=-spec.hip*tall+torso.y-rig.pelvis[1]+drive*2+breath*.55+run*2;
  const root=point(torso.x+drive*4,hit?torso.y:y,torso.rot+(hit?0:spec.lean+drive*.12+stride*.04+.14*run));
  const chest=offset(root,0,-12*tall);
  // Seat the nape inside the robe's collar, just above the shoulder line.
  const neck=offset(root,0,-25.2*tall,-root.r*(hit?.12:.60));
  const legs=['far','near'].map(side=>{
    const sign=side==='near'?1:-1, hip=offset(root,sign*5*width,0,-root.r);
    const foot=sole(u,g,ops,side,loc,hit);
    if (g.mode==='idle' && !hit && !g.ground && g.restNear==null) foot.x=torso.x+sign*spec.stance;
    const kneeBone=ops.find(b=>b.part===side+'Shin');
    const knee=hit && kneeBone ? point(kneeBone.x,kneeBone.y) : bend(hip,foot,19.5*tall,-1);
    return {hip,knee,foot,side};
  });
  const {branch,robe}=look;
  let weapon=u.soldierWeapon || (u.weapon==='spear'?'spear':'sword');
  let angle=-.72 + stride*.13, hand=offset(chest,11*width,2+stride*2), support, bow;
  if (spec.job==='archer') {
    const long=branch==='marksman', base=branch===null, m=u.attackMotion;
    const primary=HERO_CLASSES.archer.kit.primary;
    const elapsed=m?.key==='bow'?m.elapsed:u.actionAnim>0?u.actionDuration-u.actionAnim:-1;
    const pull=m?.key==='bow'?ALLY_MOTIONS.bow.windup:primary.windup;
    const fired=!!u.releasePose || (m?.key==='bow' && elapsed>=pull);
    const aim=u.bowAimAngle ?? m?.angle ?? u.facingAngle ?? 0;
    const tilt=Math.max(-.53,Math.min(.53,atan2(sin(aim),Math.abs(cos(aim)))));
    const draw=hit?0:ease(elapsed/pull)*(1-ease((elapsed-pull-.05)/.105));
    const flex=fired?ease((elapsed-pull-.05)/.058):0;
    angle=(long?-.01:.39)*(1-draw)+tilt*draw;
    const rest=offset(chest,long?25:base?23:21,long?0:(base?4:7)+stride*4);
    const full=offset(point(chest.x,chest.y-7,angle),34,0);
    support=point(rest.x+(full.x-rest.x)*draw,rest.y+(full.y-rest.y)*draw,angle);
    const nock=offset(support,-(long?15:9)-(1-flex)*draw*(long?20:23),0);
    hand=fired?offset(nock,-flex*18,flex*3):nock;
    weapon='bow';
    bow={long,nock,grip:support,draw,fired,length:long?46:41,span:long?103:base?77:66};
  } else if (spec.job==='caster') {
    const gesture={onmyoji:[-2,-7],monk:[8,5],priest:[4,-4],miko:[-4,2]}[robe];
    hand=offset(chest,gesture[0]+drive*9,gesture[1]+stride*2-drive*5);
    if(branch==='fury'||branch===null) {
      support=offset(chest,33+follow*6,-12-8*wind);
      weapon='ofuda';
    } else if(branch==='heal') {
      support=offset(chest,25+drive*6,-4-14*drive+breath);
      hand=offset(hand,-4,4);
      weapon='bell';
    } else {
      angle=-1.26-.21*wind+.36*follow;
      hand=offset(hand,3,6); support=offset(chest,23+8*drive,2-7*wind);
      weapon='wand';
    }
  } else if(spec.job==='shinobi') {
    const trap=branch==='trap';
    hand=offset(chest,(trap?-19:-13)+follow*41-wind*4,(trap?12:9)-wind*15-follow*13);
    support=offset(chest,trap?22:33,trap?7-10*drive:-7-9*drive);
    angle=trap?2.26-2.46*follow:1.29-1.48*follow;
    weapon=trap || u.weapon==='kunai' || u.ninjaMeleeAnim>0?'kunai':'star';
  } else {
    const guard=branch==='guard';
    if (weapon==='axe' || weapon==='hammer') {
      const heavy=soldierWeaponPose(u,reduced);
      angle=Math.min(.48,heavy.angle+(guard?.46:0)*(1-drive));
      hand=offset(chest,heavy.x*.65-(guard?7:0),Math.max(-17,Math.min(9,heavy.y+45)));
    } else if (weapon==='spear') {
      hand=offset(chest,-5+17*follow,3-8*drive);
      angle=-.25+.25*follow;
    } else {
      const rising=u.slashStep===1;
      angle+=(guard?.49:0)+(rising?-1:1)*(-1.32*wind+1.27*follow);
      hand=offset(hand,drive*8-(guard?12:0),-16*(rising?follow:wind));
    }
    if (g.mode==='dash') { angle=-2.94; hand=offset(chest,-12,6); }
  }
  const grip=point(hand.x,hand.y,angle);
  support??=offset(grip,weapon==='sword'?6:(weapon==='hammer'||weapon==='axe')?13:22,0);
  const arm=(sign,wrist)=>{
    const shoulder=offset(root,sign*9*width,-22*tall);
    const elbow=bend(shoulder,wrist,15.6*tall,sign<0 || wrist.x>shoulder.x?1:-1);
    return { shoulder,elbow,wrist,angle:atan2(wrist.y-elbow.y,wrist.x-elbow.x) };
  };
  const near=arm(-1,hand), far=arm(1,support);
  return { root,chest,neck,legs,near,far,grip,weapon,bow,width,tall,form,look,spec,hit,t,drive,stride,phase,moving,run };
}

export function releasedArrow(projectile,pose,unit) {
  const {bowLaunch:l}=projectile;
  const age=Math.max(0,l.life-projectile.life);
  const t=ease((age-.05)/.13), angle=atan2(projectile.vy,projectile.vx);
  const {nock,length}=pose.bow;
  const x=unit.x+nock.x*l.dir, y=unit.y+nock.y;
  const start=l.dir===1?nock.r:PI-nock.r;
  return { x:x+(projectile.x-cos(angle)*16-x)*t,
    y:y+(projectile.y-sin(angle)*16-(l.style==='ally'?20:0)-y)*t,
    angle:start+atan2(sin(angle-start),cos(angle-start))*t,
    length:length+(30-length)*t, contact:t===0 };
}
