import { rigOf } from './gait.js?v=10';

// These are drawing poses only. Translation, recovery and immunity belong to BattleWorld.
// Keys: fraction, hip roll, torso follow, hip shift, far thigh/knee, near thigh/knee,
// far/near ankle counter-turn, contact lift. Angles are radians in hit-direction space.
const REST = [0,0,0,0,0,0,0,0,0,0,0];
const REST_END = [1,...REST.slice(1)];
const STILL_DOWN = [0,1.48,.04,.04,-.67,1.05,-.36,-.91,-.56,.38,0];
const TRACKS = {
  stagger: [
    REST,[.19,.08,.24,.09,-.13,.32,.21,-.30,-.10,.10,0],
    [.61,.03,.11,.045,-.05,.12,.06,-.13,0,.05,0],REST_END,
  ],
  down: [
    REST,[.12,.34,.24,.12,-.32,.58,.36,-.71,-.22,.22,.10],
    [.28,1.03,.19,.17,-.59,1.16,.31,-1.30,-.46,.26,.09],
    [.40,1.62,.03,.12,-.79,1.13,-.40,-1.02,-.52,.42,0],
    [.56,...STILL_DOWN.slice(1)],[1,...STILL_DOWN.slice(1)],
  ],
  rise: [
    STILL_DOWN,[.38,.78,.16,.04,-.51,.93,.29,-1.25,-.36,.28,0],
    [.68,.23,-.41,-.07,-.12,.22,.24,-.86,-.29,.35,0],
    [.87,.03,-.15,-.03,-.06,.12,.11,-.25,-.08,.15,0],REST_END,
  ],
};
const clamp = v => Math.max(0, Math.min(1, v));
const eased = v => v * v * (3 - 2 * v);
const turn = (a,b,t) => a + Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

export function combatReactionView(unit, reduced = false) {
  if (!unit || unit.alive === false || unit.hp <= 0 || unit.downed || unit.fainted || unit.needsRescue ||
      !(unit.reactionTime > 0) || !(unit.reactionDuration > 0) ||
      !Object.hasOwn(TRACKS,unit.reactionPhase)) return null;
  const phase = unit.reactionPhase;
  const fraction = clamp(1-unit.reactionTime/unit.reactionDuration);
  const dir = unit.facingX < 0 ? -1 : 1;
  const hit = unit.reactionDir === 1 || unit.reactionDir === -1 ? unit.reactionDir : -dir;
  const target = reduced ? (phase === 'down' ? .68 : phase === 'rise' ? .66 : .36) : fraction;
  const track = TRACKS[phase];
  let i = 1;
  while (i < track.length-1 && track[i][0] < target) i++;
  const a = track[i-1], b = track[i];
  const mix = eased(clamp((target-a[0])/(b[0]-a[0])));
  const key = a.map((x,k)=>k===0?target:x+(b[k]-x)*mix);
  return {phase, fraction, dir, hit, side:dir*hit, key,
    land: phase==='down' && !reduced ? Math.max(0,1-Math.abs(fraction-.44)/.14) : 0,
  };
}

export function articulatedReaction(actor, view, out = []) {
  const rig = rigOf(actor);
  const [,,twist,shift,farHip,farKnee,nearHip,nearKnee,farFoot,nearFoot,lift] = view.key;
  const root = view.key[1] * view.side;
  const lean = root+twist*view.side;
  const size = (rig.thighLen.near+rig.shinLen.near+rig.thighLen.far+rig.shinLen.far)*.5;
  const px = rig.pelvis[0]+shift*size*view.side;
  const py = rig.pelvis[1];
  const c = Math.cos(root), s = Math.sin(root);
  out.length = 0;
  let lowest = py + size*.14;
  const fold=eased(clamp((Math.abs(root)-.43)/1.00));
  // Bone lengths and the painted hips, knees, ankles come from the existing art.
  // Rotate relative joints, never warp the whole actor or detach its equipment.
  const op = (part,x,y,rot) => out.push({part,x,y,rot});
  for (const leg of ['far','near']) {
    const near = leg==='near', hx = rig.hipOff[leg], hy = rig.hipLift[leg];
    const hipX = px+hx*c-hy*s, hipY = py+hx*s+hy*c;
    let thigh = root+(near?nearHip:farHip)*view.side;
    let knee = thigh+(near?nearKnee:farKnee)*view.side;
    let foot = knee+(near?nearFoot:farFoot)*view.side;
    // At impact the legs fold back from the shoulders. Target bend direction in
    // hit space so feet don't push the body up when knocked towards its own front.
    thigh=turn(thigh,Math.atan2(near ? .13 : -.36,-view.side)-rig.thigh0[leg],fold);
    knee=turn(knee,Math.atan2(near ? -.21 : .12,-view.side)-rig.shin0[leg],fold);
    foot=turn(foot,view.side*(near ? .50 : -.34),fold);
    const kneeX = hipX+Math.cos(rig.thigh0[leg]+thigh)*rig.thighLen[leg];
    const kneeY = hipY+Math.sin(rig.thigh0[leg]+thigh)*rig.thighLen[leg];
    const ankleX = kneeX+Math.cos(rig.shin0[leg]+knee)*rig.shinLen[leg];
    const ankleY = kneeY+Math.sin(rig.shin0[leg]+knee)*rig.shinLen[leg];
    for (const [dx,dy] of rig.solePts[leg]) lowest=Math.max(lowest,ankleY+dx*Math.sin(foot)+dy*Math.cos(foot));
    op(leg+'Foot',ankleX,ankleY,foot);
    if (!rig.hem) {
      op(leg+'Shin',kneeX,kneeY,knee);
      op(leg+'Thigh',hipX,hipY,thigh);
    }
  }
  // Body contact point near the shoulder; feet can then stay clear during the land phase
  // without letting the head or hip sink into the actor's existing ground plane.
  const torsoC = Math.cos(lean), torsoS = Math.sin(lean);
  const shoulderY = -.57 * rig.parts.torso.h;
  lowest = Math.max(lowest,py+shoulderY*torsoC+size*.15);
  if (rig.hem) {
    const [x,y] = [rig.hem[0]-rig.pelvis[0],rig.hem[1]-rig.pelvis[1]];
    op('hem',px+x*c-y*s,py+x*s+y*c,root*.85+twist*.45*view.side);
  }
  op('torso',px,py,lean);
  if (rig.action) {
    const x=rig.action[0]-rig.pelvis[0], y=rig.action[1]-rig.pelvis[1];
    op('action',px+x*torsoC-y*torsoS,py+x*torsoS+y*torsoC,lean-twist*.36*view.side);
  }
  const floor=Math.max(rig.ground.near,rig.ground.far);
  const correction=floor-lowest-lift*size;
  for(const part of out)part.y+=correction;
  return {ops:out, torso:out.find(p=>p.part==='torso'), floor, support:lowest+correction};
}

// Without a cut rig (large or nonhuman paintings), lower their weight into the ground
// and let heads/trunks give separately from the planted lower silhouette.
export function unriggedReaction(view, heavy = false) {
  const fall = Math.min(1, view.key[1]/1.48);
  const bend = view.key[2];
  return {fall, lean:view.side*(heavy ? .07 : .13)*fall+view.side*bend*.27,
    upper:1-fall*(heavy ? .22 : .40), lower:1-fall*(heavy ? .12 : .28),
    shift:view.side*(view.key[3]*14+fall*(heavy?2.5:8))};
}
