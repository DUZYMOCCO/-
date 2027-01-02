import { isShinobiWeapon, shinobiActorFor } from './shinobi.js?v=1';
/**
 * 朧京立志伝 — 足の運び（locomotion prototype）
 * Presentation only.  The simulation keeps its own positions, speeds, attack
 * timing and collision; this module only decides where each foot is planted and
 * how the body weight rides over it, for player and allied combatants:
 *   - 'hero'     : the player (armoured, heavy run with a short flight phase)
 *   - 'archer11' : the existing battle-face archer variant (tile 11, female
 *                  archer face strip ally-archer-face-11.webp); light, grounded walk
 *
 * Phase and foot support are driven by the distance the actor actually moved
 * (never by a timer while standing), so planted feet stay put in world space.
 * The painted parts come from art/gait/build_gait.py (see GAIT_ATLAS); no new
 * artwork and no runtime dependency is added.
 */

/* ATLAS_JSON_BEGIN */
export const GAIT_ATLAS = {
  "hero":{
  "image":"gait-hero.webp","atlasSize":[322,221],"origin":[104.0,241.3],"scale":0.373015873015873,"parts":{
  "farFoot":{
  "rect":[2,2,30,19],"pivot":[19.0,4.0]},
  "farShin":{
  "rect":[34,2,61,44],"pivot":[33.0,1.0]},
  "farThigh":{
  "rect":[97,2,84,50],"pivot":[64.0,13.0]},
  "nearFoot":{
  "rect":[183,2,43,21],"pivot":[13.0,4.5]},
  "nearShin":{
  "rect":[2,54,53,43],"pivot":[20.0,2.0]},
  "nearThigh":{
  "rect":[57,54,67,59],"pivot":[12.0,23.0]},
  "torso":{
  "rect":[126,54,194,165],"pivot":[78.5,151.0]}},
  "joints":
  {"pelvis":[86.5,157.0],"nearHip":[101.0,157.0],"farHip":[72.0,157.0],"nearKnee":[137.0,190.0],"farKnee":[41.0,190.0],"nearAnkle":[146.0,229.5],"farAnkle":[25.0,231.0],"nearSole":[154.0,242.5],"farSole":[19.5,245.5]}},
  "archer11":{
  "image":"gait-archer11.webp","atlasSize":[255,142],"origin":[180.0,215.5],"scale":0.4326241134751773,"parts":{
  "farFoot":{
  "rect":[2,2,21,18],"pivot":[14.0,7.0]},
  "farShin":{
  "rect":[25,2,31,25],"pivot":[11.0,4.0]},
  "farThigh":{
  "rect":[58,2,33,48],"pivot":[18.0,20.0]},
  "nearFoot":{
  "rect":[93,2,22,18],"pivot":[6.5,6.5]},
  "nearShin":{
  "rect":[117,2,31,26],"pivot":[12.0,6.0]},
  "nearThigh":{
  "rect":[150,2,32,50],"pivot":[8.0,23.0]},
  "torso":{
  "rect":[184,2,69,138],"pivot":[32.0,95.0]}},
  "joints":
  {"pelvis":[177.0,157.0],"nearHip":[188.0,158.0],"farHip":[166.0,158.0],"nearKnee":[193.0,184.0],"farKnee":[161.0,183.0],"nearAnkle":[200.5,204.5],"farAnkle":[159.0,205.0],"nearSole":[206.0,215.5],"farSole":[153.5,214.5]}},
  "archer":{
  "image":"gait-archer.webp","atlasSize":[300,126],"origin":[180.0,216.0],"scale":0.4326241134751773,"parts":{
  "farFoot":{
  "rect":[2,2,27,22],"pivot":[11.0,8.0]},
  "farShin":{
  "rect":[31,2,33,31],"pivot":[12.0,6.0]},
  "farThigh":{
  "rect":[66,2,30,43],"pivot":[17.0,21.0]},
  "nearFoot":{
  "rect":[98,2,27,21],"pivot":[9.0,8.0]},
  "nearShin":{
  "rect":[127,2,37,29],"pivot":[24.0,4.0]},
  "nearThigh":{
  "rect":[166,2,45,48],"pivot":[14.0,24.0]},
  "torso":{
  "rect":[213,2,85,122],"pivot":[34.0,108.0]}},
  "joints":
  {"pelvis":[178.0,151.0],"nearHip":[193.0,155.0],"farHip":[168.0,155.0],"nearKnee":[204.0,177.0],"farKnee":[160.0,176.0],"nearAnkle":[205.0,204.0],"farAnkle":[151.0,203.0],"nearSole":[210.0,215.5],"farSole":[146.0,215.5]}},
  "archer10":{
  "image":"gait-archer10.webp","atlasSize":[271,140],"origin":[180.0,216.0],"scale":0.4326241134751773,"parts":{
  "farFoot":{
  "rect":[2,2,22,22],"pivot":[10.0,8.0]},
  "farShin":{
  "rect":[26,2,31,28],"pivot":[8.0,6.0]},
  "farThigh":{
  "rect":[59,2,33,45],"pivot":[18.0,19.0]},
  "nearFoot":{
  "rect":[94,2,24,22],"pivot":[7.0,9.0]},
  "nearShin":{
  "rect":[120,2,31,26],"pivot":[16.0,5.0]},
  "nearThigh":{
  "rect":[153,2,38,47],"pivot":[12.0,19.0]},
  "torso":{
  "rect":[193,2,76,136],"pivot":[33.0,92.0]}},
  "joints":
  {"pelvis":[176.0,150.0],"nearHip":[190.0,153.0],"farHip":[165.0,153.0],"nearKnee":[197.0,179.0],"farKnee":[157.0,178.0],"nearAnkle":[202.0,203.0],"farAnkle":[153.0,202.0],"nearSole":[208.0,215.0],"farSole":[148.0,214.0]}},
"sword":{"image":"gait-sword.webp","atlasSize":[383,163],"origin":[78.0,231.47826086956522],"scale":0.38016528925619836,"parts":{"farFoot":{"rect":[2,2,22,22],"pivot":[11.0,6.0]},"farShin":{"rect":[26,2,40,38],"pivot":[19.0,3.0]},"farThigh":{"rect":[68,2,51,46],"pivot":[33.0,10.0]},"nearFoot":{"rect":[121,2,34,19],"pivot":[9.0,4.0]},"nearShin":{"rect":[157,2,36,40],"pivot":[19.0,3.0]},"nearThigh":{"rect":[195,2,40,43],"pivot":[11.0,12.0]},"torso":{"rect":[237,2,144,159],"pivot":[56.0,147.0]}},"joints":{"pelvis":[62.0,153.0],"nearHip":[76.0,153.0],"farHip":[48.0,153.0],"nearKnee":[91.0,180.0],"farKnee":[28.0,185.0],"nearAnkle":[88.0,215.0],"farAnkle":[17.0,220.0],"nearSole":[96.0,225.0],"farSole":[13.0,235.0]}},
"spear":{"image":"gait-spear.webp","atlasSize":[350,226],"origin":[130.0,236.70833333333334],"scale":0.38866396761133604,"parts":{"farFoot":{"rect":[2,2,29,23],"pivot":[17.0,7.0]},"farShin":{"rect":[33,2,52,39],"pivot":[25.0,8.0]},"farThigh":{"rect":[87,2,55,56],"pivot":[40.0,14.0]},"nearFoot":{"rect":[144,2,38,22],"pivot":[11.0,6.0]},"nearShin":{"rect":[2,60,41,41],"pivot":[26.0,8.0]},"nearThigh":{"rect":[45,60,53,54],"pivot":[15.0,15.0]},"torso":{"rect":[100,60,248,164],"pivot":[85.0,149.0]}},"joints":{"pelvis":[91.0,155.0],"nearHip":[106.0,156.0],"farHip":[77.0,156.0],"nearKnee":[127.0,189.0],"farKnee":[54.0,193.0],"nearAnkle":[128.0,222.0],"farAnkle":[37.0,225.0],"nearSole":[136.0,234.0],"farSole":[33.0,239.0]}},
"toudou":{"image":"gait-toudou.webp","atlasSize":[373,263],"origin":[78.5,276.75],"scale":0.3902439024390244,"parts":{"farFoot":{"rect":[2,2,30,24],"pivot":[17.0,8.0]},"farShin":{"rect":[34,2,51,44],"pivot":[22.0,11.0]},"farThigh":{"rect":[87,2,51,35],"pivot":[33.0,2.0]},"nearFoot":{"rect":[140,2,38,19],"pivot":[11.0,4.0]},"nearShin":{"rect":[2,48,51,46],"pivot":[16.0,6.0]},"nearThigh":{"rect":[55,48,43,43],"pivot":[3.0,10.0]},"torso":{"rect":[100,48,124,213],"pivot":[69.0,190.0]},"action":{"rect":[226,48,145,74],"pivot":[28.0,7.0]}},"joints":{"pelvis":[75.0,196.0],"nearHip":[91.0,196.0],"farHip":[57.0,196.0],"nearKnee":[113.0,222.0],"farKnee":[39.0,230.0],"nearAnkle":[111.0,260.0],"farAnkle":[25.0,265.0],"nearSole":[118.0,273.0],"farSole":[19.0,279.0],"action":[34.0,174.0]}},
"mio":{"image":"gait-mio.webp","atlasSize":[344,182],"origin":[74.0,251.51999999999998],"scale":0.3816793893129771,"parts":{"farFoot":{"rect":[2,2,30,24],"pivot":[10.0,7.0]},"nearFoot":{"rect":[34,2,26,21],"pivot":[13.0,8.0]},"hem":{"rect":[62,2,96,80],"pivot":[59.0,1.0]},"torso":{"rect":[160,2,131,178],"pivot":[60.0,165.0]},"action":{"rect":[293,2,49,118],"pivot":[0.0,57.0]}},"joints":{"pelvis":[66.0,171.0],"nearHip":[55.0,174.0],"farHip":[75.0,172.0],"nearKnee":[51.0,209.0],"farKnee":[74.0,207.0],"nearAnkle":[54.0,243.0],"farAnkle":[73.0,238.0],"nearSole":[57.0,253.0],"farSole":[79.0,246.5],"hem":[66.0,171.0],"action":[93.0,95.0]}},
"enemySword":{"image":"gait-enemy-sword.webp","atlasSize":[383,163],"origin":[78.0,231.47826086956522],"scale":0.38016528925619836,"parts":{"farFoot":{"rect":[2,2,22,22],"pivot":[11.0,6.0]},"farShin":{"rect":[26,2,40,38],"pivot":[19.0,3.0]},"farThigh":{"rect":[68,2,51,46],"pivot":[33.0,10.0]},"nearFoot":{"rect":[121,2,34,19],"pivot":[9.0,4.0]},"nearShin":{"rect":[157,2,36,40],"pivot":[19.0,3.0]},"nearThigh":{"rect":[195,2,40,43],"pivot":[11.0,12.0]},"torso":{"rect":[237,2,144,159],"pivot":[56.0,147.0]}},"joints":{"pelvis":[62.0,153.0],"nearHip":[76.0,153.0],"farHip":[48.0,153.0],"nearKnee":[91.0,180.0],"farKnee":[28.0,185.0],"nearAnkle":[88.0,215.0],"farAnkle":[17.0,220.0],"nearSole":[96.0,225.0],"farSole":[13.0,235.0]}},
"enemySpear":{"image":"gait-enemy-spear.webp","atlasSize":[350,226],"origin":[130.0,236.70833333333334],"scale":0.38866396761133604,"parts":{"farFoot":{"rect":[2,2,29,23],"pivot":[17.0,7.0]},"farShin":{"rect":[33,2,52,39],"pivot":[25.0,8.0]},"farThigh":{"rect":[87,2,55,56],"pivot":[40.0,14.0]},"nearFoot":{"rect":[144,2,38,22],"pivot":[11.0,6.0]},"nearShin":{"rect":[2,60,41,41],"pivot":[26.0,8.0]},"nearThigh":{"rect":[45,60,53,54],"pivot":[15.0,15.0]},"torso":{"rect":[100,60,248,164],"pivot":[85.0,149.0]}},"joints":{"pelvis":[91.0,155.0],"nearHip":[106.0,156.0],"farHip":[77.0,156.0],"nearKnee":[127.0,189.0],"farKnee":[54.0,193.0],"nearAnkle":[128.0,222.0],"farAnkle":[37.0,225.0],"nearSole":[136.0,234.0],"farSole":[33.0,239.0]}},
"enemyCaptain":{"image":"gait-enemy-captain.webp","atlasSize":[488,244],"origin":[105.5,301.93548387096774],"scale":0.3974358974358974,"parts":{"farFoot":{"rect":[2,2,27,23],"pivot":[16.0,6.0]},"farShin":{"rect":[31,2,55,47],"pivot":[30.0,10.0]},"farThigh":{"rect":[88,2,60,40],"pivot":[44.0,9.0]},"nearFoot":{"rect":[150,2,40,22],"pivot":[11.0,7.0]},"nearShin":{"rect":[192,2,44,44],"pivot":[28.0,9.0]},"nearThigh":{"rect":[238,2,56,35],"pivot":[20.0,8.0]},"torso":{"rect":[296,2,190,240],"pivot":[63.0,214.0]}},"joints":{"pelvis":[78.0,220.0],"nearHip":[95.0,220.0],"farHip":[59.0,221.0],"nearKnee":[114.0,246.0],"farKnee":[39.0,252.0],"nearAnkle":[110.0,282.0],"farAnkle":[22.0,289.0],"nearSole":[124.0,295.0],"farSole":[16.0,305.0]}},
"enemyArcher":{"image":"gait-enemy-archer.webp","atlasSize":[351,210],"origin":[126.0,228.7],"scale":0.33433,"parts":{"farFoot":{"rect":[2,2,30,26],"pivot":[13.0,7.0]},"farShin":{"rect":[34,2,40,37],"pivot":[16.0,6.0]},"farThigh":{"rect":[76,2,44,58],"pivot":[30.0,22.0]},"nearFoot":{"rect":[122,2,32,26],"pivot":[8.0,8.0]},"nearShin":{"rect":[156,2,39,35],"pivot":[17.0,5.0]},"nearThigh":{"rect":[197,2,39,58],"pivot":[14.0,23.0]},"torso":{"rect":[238,2,111,206],"pivot":[46.0,138.0]}},"joints":{"pelvis":[125.0,146.0],"nearHip":[139.0,151.0],"farHip":[112.0,151.0],"nearKnee":[143.0,185.0],"farKnee":[102.0,184.0],"nearAnkle":[146.0,217.0],"farAnkle":[94.0,216.0],"nearSole":[153.0,232.5],"farSole":[90.0,233.0]}},
"shinobi":{"image":"gait-shinobi.webp","atlasSize":[370,284],"origin":[118.0,344.0],"scale":0.2882882882882883,"parts":{"farFoot":{"rect":[2,2,28,33],"pivot":[44.0,2.0]},"farShin":{"rect":[32,2,77,75],"pivot":[55.0,9.0]},"farThigh":{"rect":[111,2,87,75],"pivot":[65.0,24.0]},"nearFoot":{"rect":[200,2,53,32],"pivot":[3.0,4.0]},"nearShin":{"rect":[2,79,76,75],"pivot":[42.0,11.0]},"nearThigh":{"rect":[80,79,104,74],"pivot":[22.0,23.0]},"torso":{"rect":[186,79,182,203],"pivot":[78.0,191.0]}},"joints":{"pelvis":[118.0,202.0],"nearHip":[140.0,205.0],"farHip":[96.0,205.0],"nearKnee":[160.0,258.0],"farKnee":[75.0,256.0],"nearAnkle":[166.0,320.0],"farAnkle":[55.0,318.0],"nearSole":[188.0,344.0],"farSole":[48.0,343.0]}},
"kunoichi":{"image":"gait-kunoichi.webp","atlasSize":[394,197],"origin":[82.0,345.0],"scale":0.2754491017964072,"parts":{"farFoot":{"rect":[2,2,31,33],"pivot":[31.0,0.0]},"farShin":{"rect":[35,2,39,75],"pivot":[39.0,9.0]},"farThigh":{"rect":[76,2,50,79],"pivot":[35.0,25.0]},"nearFoot":{"rect":[128,2,41,29],"pivot":[14.0,7.0]},"nearShin":{"rect":[171,2,33,72],"pivot":[18.0,9.0]},"nearThigh":{"rect":[206,2,47,75],"pivot":[20.0,24.0]},"torso":{"rect":[255,2,137,193],"pivot":[67.0,189.0]}},"joints":{"pelvis":[78.0,200.0],"nearHip":[95.0,201.0],"farHip":[60.0,201.0],"nearKnee":[105.0,253.0],"farKnee":[55.0,256.0],"nearAnkle":[116.0,317.0],"farAnkle":[45.0,316.0],"nearSole":[124.0,334.0],"farSole":[40.0,345.0]}}
};
/* ATLAS_JSON_END */

const TAU = Math.PI * 2;
const LEGS = ['near', 'far'];

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap01 = (p) => p - Math.floor(p);
export const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/**
 * Per-actor parameters.  All lengths are draw pixels (the sprite's native render
 * size at camera scale 1: hero drawH 94, archer strip h = 88*(183/235)/0.66).
 */
const BASE_ACTORS = Object.freeze({
  hero: Object.freeze({
    atlas: 'hero',
    stride: 90, duty: 0.36, lift: 5.6,
    hipDrop: 1.4, bobAmp: 1.4, bobPeak: 0.43,
    impact: 0.9, impactNod: 0.022, impactPhase: 0.045, impactWidth: 0.055,
    leanBase: 0.085, leanAmp: 0.022, leanPeak: 0.36,
    swayAmp: 0.45, swayPeak: 0.10,
    heelStrike: 0.16, toeOff: 0.34, hsDur: 0.10, riseDur: 0.30,
    launchSec: 0.11, launchDip: 1.1, turnSec: 0.15, turnLean: 0.085,
    brakeSec: 0.115, gatherSec: 0.125, gather: 0.60,
    settleK: 95, settleC: 14, settleKick: 30, leanSettK: 70, leanSettC: 9.5,
    dashPhase: 0.43, dashLean: 0.14, dashDrop: 1.2,
    anchorY: 0.0087,   // legacy hero.webp anchor (footPad 4, drawH 94) in draw px
  }),
  archer11: Object.freeze({
    atlas: 'archer11',
    stride: 42, duty: 0.53, lift: 2.8,
    hipDrop: 3.4, bobAmp: 0.45, bobPeak: 0.265,
    impact: 0.25, impactNod: 0.006, impactPhase: 0.05, impactWidth: 0.06,
    leanBase: 0.030, leanAmp: 0.010, leanPeak: 0.265,
    swayAmp: 0.25, swayPeak: 0.15,
    heelStrike: 0.10, toeOff: 0.30, hsDur: 0.10, riseDur: 0.32,
    launchSec: 0.12, launchDip: 0.5, turnSec: 0.16, turnLean: 0.06,
    brakeSec: 0.11, gatherSec: 0.105, gather: 0.60,
    settleK: 150, settleC: 17, settleKick: 18, leanSettK: 85, leanSettC: 10.5,
    dashPhase: 0.43, dashLean: 0, dashDrop: 0,
    anchorY: 1.6885,   // legacy face-strip anchor (50%, 90% of a 360x240 cell at the bow size)
  }),
});

const ALLIED_ACTORS = {
  ...BASE_ACTORS,
  archer: Object.freeze({...BASE_ACTORS.archer11,atlas:'archer',stride:39}),
  archer10: Object.freeze({...BASE_ACTORS.archer11,atlas:'archer10',stride:39}),
  sword: Object.freeze({...BASE_ACTORS.archer11, atlas:'sword',
    stride:44, duty:.51, lift:4.9, hipDrop:3.7, bobAmp:.53,
    leanBase:.061, leanAmp:.014, launchDip:.8, turnLean:.055, gather:.55, anchorY:0 }),
  toudou: Object.freeze({...BASE_ACTORS.archer11, atlas:'toudou',
    stride:49, duty:.53, lift:4.2, hipDrop:3.1, bobAmp:.46,
    leanBase:.038, leanAmp:.013, launchDip:.65, turnLean:.05, gather:.50, anchorY:0 }),
  mio: Object.freeze({...BASE_ACTORS.archer11, atlas:'mio',
    stride:31, duty:.57, lift:2.0, hipDrop:.75, bobAmp:.26,
    leanBase:.021, leanAmp:.006, launchDip:.35, turnLean:.025, gather:.65, anchorY:0 }),
  spear: Object.freeze({...BASE_ACTORS.archer11, atlas:'spear',
    stride:47, duty:.53, lift:4.4, hipDrop:3.6, bobAmp:.46,
    leanBase:.025, leanAmp:.008, launchDip:.60, turnLean:.035, gather:.51, anchorY:0 }),
  shinobi: Object.freeze({...BASE_ACTORS.archer11, atlas:'shinobi',
    stride:72, duty:.48, lift:5.2, hipDrop:3.2, bobAmp:.50,
    leanBase:.045, leanAmp:.012, launchDip:.70, turnLean:.050, gather:.55, anchorY:0}),
  kunoichi: Object.freeze({...BASE_ACTORS.archer11, atlas:'kunoichi',
    stride:46, duty:.50, lift:3.2, hipDrop:2.0, bobAmp:.35,
    leanBase:.030, leanAmp:.009, launchDip:.45, turnLean:.035, gather:.60, anchorY:0}),
};
export const GAIT_ACTORS = Object.freeze({
  ...ALLIED_ACTORS,
  enemySword: Object.freeze({...ALLIED_ACTORS.sword, atlas:'enemySword'}),
  enemySpear: Object.freeze({...ALLIED_ACTORS.spear, atlas:'enemySpear'}),
  enemyArcher: Object.freeze({...ALLIED_ACTORS.archer, atlas:'enemyArcher', stride:32, lift:2.6, hipDrop:2.2}),
  enemyCaptain: Object.freeze({...ALLIED_ACTORS.sword, atlas:'enemyCaptain',
    stride:50, duty:.55, lift:3.9, hipDrop:3.1, bobAmp:.44,
    leanBase:.038, leanAmp:.009, launchDip:.78, turnLean:.045, gather:.48}),
});

// -------------------------------------------------------------- rig data ---

const RIGS = Object.create(null);

// Sole outlines relative to the ankle in draw px (heel, ball, toe) measured on
// the painted sandal/shoe so heel-strike and toe-off keep the touching point on
// the ground line.
const SOLE_OUTLINE = {
  hero: {
    near: [[-4.6, 4.85], [3.0, 4.85], [9.6, 4.2]],
    far: [[3.2, 5.41], [-3.0, 5.41], [-8.0, 4.75]],
  },
  enemyCaptain: {
    near: [[-3.1, 5.2], [7.1, 5.2], [11.7, 4.8]],
    far: [[3.1, 6.4], [-2.7, 6.4], [-6.3, 6.0]],
  },
  toudou: {
    near: [[-2.4, 5.1], [6.2, 5.1], [9.2, 4.9]],
    far: [[2.4, 5.5], [-2.3, 5.5], [-5.4, 5.1]],
  },
  mio: {
    near: [[-1.7, 3.8], [3.2, 3.8], [4.0, 3.6]],
    far: [[-1.4, 3.2], [3.0, 3.2], [3.8, 3.1]],
  },
  sword: {
    near: [[-1.5, 4], [5.4, 4], [8.1, 3.7]],
    far: [[2.3, 5.7], [-2, 5.7], [-4.7, 5.2]],
  },
  spear: {
    near: [[-2.0, 4.7], [5.4, 4.7], [9, 4.3]],
    far: [[1.9, 5.4], [-2.6, 5.4], [-4.6, 5.0]],
  },
  archer11: {
    near: [[-1.8, 4.76], [2.4, 4.76], [6.3, 4.15]],
    far: [[1.9, 4.11], [-2.4, 4.11], [-6.2, 3.7]],
  },
  shinobi: {
    near: [[-3.0, 6.92], [4.5, 6.92], [11.0, 5.8]],
    far: [[3.0, 7.21], [-4.0, 7.21], [-10.0, 6.2]],
  },
  kunoichi: {
    near: [[-3.0, 4.68], [3.5, 4.68], [9.0, 4.0]],
    far: [[3.0, 7.99], [-4.0, 7.99], [-9.5, 6.9]],
  },
};

export function rigOf(actor) {
  if (RIGS[actor]) return RIGS[actor];
  const A = GAIT_ACTORS[actor];
  const at = GAIT_ATLAS[A.atlas];
  const k = at.scale, ox = at.origin[0], oy = at.origin[1];
  const j = at.joints;
  const D = (p) => [(p[0] - ox) * k, (p[1] - oy) * k];
  const parts = {};
  for (const [name, p] of Object.entries(at.parts)) {
    parts[name] = {
      rect: p.rect,
      pivotX: p.pivot[0] * k, pivotY: p.pivot[1] * k,
      w: p.rect[2] * k, h: p.rect[3] * k,
    };
  }
  const rig = {
    actor,
    scale: k,
    atlasKey: A.atlas,
    parts,
    pelvis: D(j.pelvis),
    hip: { near: D(j.nearHip), far: D(j.farHip) },
    knee: { near: D(j.nearKnee), far: D(j.farKnee) },
    ankle: { near: D(j.nearAnkle), far: D(j.farAnkle) },
    sole: { near: D(j.nearSole), far: D(j.farSole) },
    action: j.action && D(j.action), hem: j.hem && D(j.hem),
  };
  rig.hipOff = { near: rig.hip.near[0] - rig.pelvis[0], far: rig.hip.far[0] - rig.pelvis[0] };
  rig.hipLift = { near: rig.hip.near[1] - rig.pelvis[1], far: rig.hip.far[1] - rig.pelvis[1] };
  rig.thighLen = {}; rig.shinLen = {}; rig.thigh0 = {}; rig.shin0 = {};
  rig.ankleH = {}; rig.ground = {}; rig.ankleDx = {}; rig.solePts = {};
  for (const leg of LEGS) {
    const h = rig.hip[leg], kn = rig.knee[leg], an = rig.ankle[leg], so = rig.sole[leg];
    rig.thighLen[leg] = Math.hypot(kn[0] - h[0], kn[1] - h[1]);
    rig.shinLen[leg] = Math.hypot(an[0] - kn[0], an[1] - kn[1]);
    rig.thigh0[leg] = Math.atan2(kn[1] - h[1], kn[0] - h[0]);
    rig.shin0[leg] = Math.atan2(an[1] - kn[1], an[0] - kn[0]);
    rig.ankleH[leg] = so[1] - an[1];     // ankle height above its sole when flat
    rig.ground[leg] = so[1];              // painted sole line (hero's far foot sits 1px lower)
    rig.ankleDx[leg] = an[0] - so[0];     // ankle x relative to the sole reference point
    // Heel and ball sit exactly on the sole line (ankleH below the ankle); the toe tip is slightly raised.
    const soleShape = actor === 'enemySword' ? 'sword' : actor === 'enemySpear' ? 'spear' : actor;
    rig.solePts[leg] = (SOLE_OUTLINE[soleShape] || SOLE_OUTLINE.archer11)[leg].map(([x, dy], i) => [x, i === 2 ? dy : rig.ankleH[leg]]);
  }
  rig.restNear = rig.sole.near[0];
  rig.restFar = rig.sole.far[0];
  rig.restCenterX = (rig.restNear + rig.restFar) / 2;
  rig.restStagger = rig.restNear - rig.restFar;
  rig.pelvisRestX = rig.pelvis[0];
  rig.pelvisRestY = rig.pelvis[1];
  // Trajectories are written for the ankle travelling symmetrically about its
  // hip; the sole reference point is shifted by this bias so the painted ankle
  // (not the painted sole centre) reaches the stride limits.
  rig.bias = { near: -rig.ankleDx.near, far: -rig.ankleDx.far };

  // Derived parameter table: the frozen GAIT_ACTORS entry plus rest geometry and
  // half-stance, so solver functions read everything from one object.
  const P = Object.create(A);
  P.actor = actor;
  P.pelvisRestX = rig.pelvisRestX;
  P.pelvisRestY = rig.pelvisRestY;
  P.hipOff = rig.hipOff;
  P.hipLift = rig.hipLift;
  P.bias = rig.bias;
  P.halfStance = (A.stride * A.duty) / 2;
  P.restNear = rig.restNear;
  P.restFar = rig.restFar;
  P.restCenterX = rig.restCenterX;
  P.restStagger = rig.restStagger;
  rig.params = P;
  RIGS[actor] = rig;
  return rig;
}

// --------------------------------------------------------------- gait state ---

export function createGait(actor) {
  const rig = rigOf(actor), P = rig.params;
  return {
    actor,
    mode: 'idle',              // 'idle' | 'move' | 'brake' | 'dash'
    phase: 0,                  // cycle position; unwrapped (may be < 0) while launching
    dir: 1,
    stanceNear: P.restNear,    // sprite-space sole x of each foot while idle
    stanceFar: P.restFar,
    pelvisShift: 0,            // idle weight shift toward the stance centre
    pelvisOff: 0,              // pelvis x offset of the current facing frame (0 painted right-facing)
    launch: null,
    brake: null,
    settleY: 0, settleV: 0,    // stop settle (pelvis dip spring)
    settleLean: 0, settleLeanV: 0,
    dashT: 0,
    dist: 0,                   // actual distance folded into the gait (evidence/debug)
  };
}

export function archerGaitActor(u) {
  if (u?.weapon !== 'bow') return null;
  const p = u.appearance;
  if (u.isPeer && !u.isStoryNpc && !u.isOfficer && u.id !== 'sayo' && p?.role === 'archer') {
    if (p.tile === 10 || p.tile === 11) return 'archer' + p.tile;
  }
  return 'archer';
}

export function isGaitArcher(u) { return archerGaitActor(u) !== null; }

export function enemyGaitActor(e) {
  if (!e || e.isYokai) return null;
  if (e.isBoss) return e.typeId === 'samurai_captain' && e.weapon === 'odachi' ? 'enemyCaptain' : null;
  return e.typeId === 'ashigaru' && e.weapon === 'katana' ? 'enemySword'
    : e.typeId === 'spearman' && e.weapon === 'spear' ? 'enemySpear'
    : e.typeId === 'archer' && e.weapon === 'bow' ? 'enemyArcher'
    : null;
}

export function gaitActorFor(u, isPlayer) {
  if (isPlayer) return u?.heroClass === 'shinobi' ? 'shinobi' : 'hero';
  const bow = archerGaitActor(u);
  if (bow) return bow;
  if (u?.id === 'toudou' && u.weapon === 'katana') return 'toudou';
  if (u?.id === 'mio' && u.weapon === 'talisman') return 'mio';
  // Never substitute a generic animation for another officer's painting.
  if (!u || u.isOfficer || u.id === 'toudou' || u.id === 'mio') return null;
  if (isShinobiWeapon(u.weapon)) return shinobiActorFor(u);
  if (u.isPeer && u.weapon === 'talisman') return 'mio';
  return u.weapon === 'spear' ? 'spear' : u.weapon === 'katana' ? 'sword' : null;
}

/** Deep copy of the plain gait state for replay snapshots. */
export function cloneGait(g) {
  if (!g) return null;
  const out = {};
  for (const k in g) {
    const v = g[k];
    if (v === null || typeof v !== 'object') out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice();
    else {
      const o = {};
      for (const kk in v) {
        const vv = v[kk];
        o[kk] = vv && typeof vv === 'object' ? { ...vv } : vv;
      }
      out[k] = o;
    }
  }
  return out;
}

// ------------------------------------------------------------- cycle solver ---

const _pel = { x: 0, y: 0, lean: 0 };
const _pose = makePose();
const _flipPose = makePose();

function makePose() {
  return {
    near: { x: 0, lift: 0, pitch: 0, contact: true, u: 0, v: 0 },
    far: { x: 0, lift: 0, pitch: 0, contact: true, u: 0, v: 0 },
    pelvisX: 0, pelvisY: 0, lean: 0,
  };
}

function cyclePelvis(P, p, out, poff) {
  let imp = 0;
  for (let i = 0; i < 2; i++) {
    let d = p - (P.impactPhase + i * 0.5);
    d -= Math.round(d);
    imp += Math.exp(-((d / P.impactWidth) ** 2));
  }
  // poff is the pelvic side-to-side/painted offset: 0 in the painted right-facing
  // frame, -2*pelvisRestX in the mirrored frame (same place the legacy flipped art puts it).
  out.x = P.pelvisRestX + (poff || 0) + P.swayAmp * Math.sin(TAU * (p - P.swayPeak));
  // bobPeak is the highest pelvis point of the cycle: the flight apex for the run,
  // mid-stance (straight support leg) for the walk. hipDrop is the mean crouch.
  out.y = P.pelvisRestY + P.hipDrop - P.bobAmp * Math.cos(2 * TAU * (p - P.bobPeak)) - P.impact * imp;
  out.lean = P.leanBase + P.leanAmp * Math.cos(2 * TAU * (p - P.leanPeak)) + P.impactNod * imp;
  return out;
}

/**
 * Foot targets of the in-place cycle.  Stance is linear in phase (so a planted
 * foot moves back exactly with the distance the actor travels), swing is a
 * cosine reach with a lifted arc.  `frontLeg` lets a launching leg use the
 * linear stance rule before its contact phase (u < 0).
 */
function cycleFeet(P, rig, p, pelvisX, out, frontLeg) {
  for (const leg of LEGS) {
    const off = leg === 'near' ? 0 : 0.5;
    const uRaw = p + off;
    const o = out[leg];
    if (leg === frontLeg && uRaw < 0) {
      const s = uRaw / P.duty;
      o.x = pelvisX + P.hipOff[leg] + P.bias[leg] + P.halfStance - P.stride * uRaw;
      o.lift = 0;
      o.pitch = -P.heelStrike * Math.pow(clamp(1 - s / P.hsDur, 0, 1.4), 1.5);
      o.contact = true; o.u = uRaw; o.v = 0;
      continue;
    }
    const u = wrap01(uRaw);
    if (u < P.duty) {
      const s = u / P.duty;
      o.x = pelvisX + P.hipOff[leg] + P.bias[leg] + P.halfStance - P.stride * u;
      o.lift = 0;
      let pitch = 0;
      if (s < P.hsDur) pitch = -P.heelStrike * Math.pow(1 - s / P.hsDur, 1.5);
      else if (s > 1 - P.riseDur) pitch = P.toeOff * Math.pow(smooth01((s - (1 - P.riseDur)) / P.riseDur), 1.3);
      o.pitch = pitch; o.contact = true; o.u = u; o.v = 0;
    } else {
      const v = (u - P.duty) / (1 - P.duty);
      o.x = pelvisX + P.hipOff[leg] + P.bias[leg] - P.halfStance * Math.cos(Math.PI * v);
      o.lift = P.lift * Math.pow(Math.sin(Math.PI * v), 0.8);
      const a = smooth01(Math.min(1, v / 0.45));
      const b = smooth01(Math.max(0, (v - 0.55) / 0.45));
      o.pitch = P.toeOff * (1 - a) - P.heelStrike * b;
      o.contact = false; o.u = u; o.v = v;
    }
  }
  return out;
}

function launchWeight(L) {
  return 1 - smooth01(clamp(L.t / L.dur, 0, 1));
}

/** Full presentation pose for the current gait state.  Pure; never mutates g. */
export function gaitPose(actor, g, out) {
  const rig = rigOf(actor), P = rig.params;
  out = out && out.near && out.far ? out : makePose();
  let px, py, lean;
  if (g.mode === 'idle') {
    px = P.pelvisRestX + g.pelvisOff + g.pelvisShift;
    py = P.pelvisRestY + g.settleY;
    lean = g.settleLean;
    for (const leg of LEGS) {
      const f = out[leg];
      f.x = leg === 'near' ? g.stanceNear : g.stanceFar;
      f.lift = 0; f.pitch = 0; f.contact = true; f.u = 0; f.v = 0;
    }
  } else if (g.mode === 'brake') {
    const b = g.brake;
    const s = clamp(b.t / b.dur, 0, 1);
    const e = 1 - (1 - s) * (1 - s);
    px = lerp(b.pelX, P.pelvisRestX + g.pelvisOff + b.shift, e);
    py = lerp(b.pelY, P.pelvisRestY, e);
    lean = (b.lean || 0) * (1 - e);
    for (const leg of LEGS) {
      const f = out[leg], from = b.from[leg], to = b.to[leg];
      f.x = lerp(from.x, to.x, e);
      f.pitch = lerp(from.pitch, 0, smooth01(s));
      if (b.step[leg] > 0) {
        // Stepping foot: short lifted arc (a real closing step, never a ground slide).
        f.lift = Math.max(0, from.lift * (1 - s) + P.lift * b.step[leg] * Math.sin(Math.PI * s));
      } else {
        // Natural landing: falls along its own arc.
        f.lift = Math.max(0, from.lift * Math.pow(1 - s, 1.5) * (1 + 0.6 * Math.sin(Math.PI * s)));
      }
      f.contact = f.lift <= 1e-4;
      f.u = 0; f.v = 0;
    }
  } else {
    const p = g.mode === 'dash' ? P.dashPhase : g.phase;
    const L = g.launch;
    const pel = cyclePelvis(P, p, _pel, g.pelvisOff);
    if (L) {
      // Residual only when the pelvic offset had to be clamped: blend it out.
      pel.x += (L.psx - L.psx0) * launchWeight(L);
    }
    cycleFeet(P, rig, p, pel.x, out, L ? L.front : null);
    px = pel.x; py = pel.y; lean = pel.lean;
    if (g.mode === 'dash') { lean += P.dashLean; py += P.dashDrop; }
    if (L) {
      const w = launchWeight(L);
      const o = out[L.other], s0 = L.stance[L.other];
      o.x = lerp(s0.x, o.x, 1 - w);
      o.lift = Math.max(0, lerp(s0.lift, o.lift, 1 - w));
      o.pitch = lerp(s0.pitch, o.pitch, 1 - w);
      o.contact = o.lift <= 1e-4;
      px = lerp(L.pelvisX, px, 1 - w);
      py = lerp(L.pelvisY, py, 1 - w) - P.launchDip * w * (L.turn ? 0.25 : 1);
      lean = lerp(L.lean, lean, 1 - w) + (L.turn ? P.turnLean * w : 0);
    }
  }
  out.pelvisX = px; out.pelvisY = py; out.lean = lean;
  for (const leg of LEGS) {
    out[leg].targetX = g.ground?.[leg]?.targetX;
    out[leg].targetY = g.ground?.[leg]?.targetY;
  }
  if (g.ground) fitPelvisToContacts(rig, out);
  return out;
}

// ---------------------------------------------------------------- stepping ---

function idleShiftFor(P, nearX, farX, poff) {
  return clamp(0.45 * ((nearX + farX) / 2 - (P.restCenterX + (poff || 0))), -2.6, 2.6);
}

function offRange(P) {
  // Painted frame: off 0. Mirrored frame: off -2*pelvisRestX. Allow a small margin.
  return [-2.6, -2 * P.pelvisRestX + 2.6];
}

function beginLaunch(g, P, stance, ctx) {
  const front = stance.near.x >= stance.far.x ? 'near' : 'far';
  const other = front === 'near' ? 'far' : 'near';
  const off = front === 'near' ? 0 : 0.5;
  // Pick the pelvic offset of this facing frame so that the cycle's pelvis at the
  // entry phase equals the pelvis that is on screen now (planted leg stays put).
  let q0 = (ctx.pelvisX + P.hipOff[front] + P.bias[front] + P.halfStance - stance[front].x) / P.stride;
  const swayAt = (p) => P.swayAmp * Math.sin(TAU * (p - P.swayPeak));
  const rng = offRange(P);
  g.pelvisOff = clamp(ctx.pelvisX - P.pelvisRestX - swayAt(q0), rng[0], rng[1]);
  g.phase = q0 - off;
  g.launch = {
    front, other, t: 0, dur: ctx.turn ? P.turnSec : P.launchSec, turn: !!ctx.turn,
    stance: {
      near: { x: stance.near.x, lift: stance.near.lift, pitch: stance.near.pitch },
      far: { x: stance.far.x, lift: stance.far.lift, pitch: stance.far.pitch },
    },
    pelvisX: ctx.pelvisX, pelvisY: ctx.pelvisY, lean: ctx.lean,
    psx: ctx.pelvisX, psx0: cyclePelvis(P, g.phase, _pel, g.pelvisOff).x,
  };
  g.mode = 'move';
  g.brake = null;
}

function advanceLaunch(g, P, dt, moved) {
  const L = g.launch;
  L.t += dt;
  g.phase += moved / P.stride;
  g.dist += moved;
  const q = g.phase + (L.front === 'far' ? 0.5 : 0);
  if (L.t >= L.dur || q >= P.duty - 0.035) {
    g.phase = wrap01(g.phase);
    g.launch = null;
    return true;
  }
  return false;
}

function startBrake(g, P) {
  const p0 = wrap01(g.phase);
  const pel = cyclePelvis(P, p0, _pel, g.pelvisOff);
  const f = cycleFeet(P, rigOf(g.actor), p0, pel.x, _pose, null);
  const from = {
    near: { x: f.near.x, lift: f.near.lift, pitch: f.near.pitch, contact: f.near.contact, v: f.near.v },
    far: { x: f.far.x, lift: f.far.lift, pitch: f.far.pitch, contact: f.far.contact, v: f.far.v },
  };
  if (f.near.contact && f.far.contact) {
    // Both feet are already down: no landing needed, only the weight settle and
    // (if the stagger is off) the closing step handled by nextBrakeStage.
    g.brake = {
      stage: 'land', c: p0 < 0.5 ? 0.5 : 1.0, t: 0, dur: 0.0001, from,
      to: { near: { x: f.near.x, lift: 0, pitch: 0 }, far: { x: f.far.x, lift: 0, pitch: 0 } },
      step: { near: 0, far: 0 }, pelX: pel.x, pelY: pel.y, lean: pel.lean,
      shift: idleShiftFor(P, f.near.x, f.far.x, g.pelvisOff), landingLeg: 'near',
    };
    g.mode = 'brake';
    return;
  }
  const c = p0 < 0.5 ? 0.5 : 1.0;
  const landingLeg = c === 0.5 ? 'far' : 'near';
  const otherLeg = landingLeg === 'near' ? 'far' : 'near';
  const contactX = (leg) => pel.x + P.hipOff[leg] + P.bias[leg] + P.halfStance;
  const to = {}, step = {};
  for (const leg of LEGS) {
    if (from[leg].contact) {
      to[leg] = { x: from[leg].x, lift: 0, pitch: 0 };       // planted: never slides
      step[leg] = 0;
      continue;
    }
    const hipX = pel.x + P.hipOff[leg];
    // Airborne legs land where a person stopping here would put them down:
    // a late swing simply lands ahead at its natural contact; an early swing is a
    // closing step that lands one rest stagger behind (in front of) the anchor foot.
    const anchor = from[otherLeg].contact ? from[otherLeg].x : contactX(landingLeg);
    let tx;
    if (from[leg].v > 0.55) tx = contactX(leg);
    else tx = clamp(anchor + (leg === 'far' ? -1 : 1) * P.restStagger, hipX - P.halfStance * 0.94, hipX + P.halfStance * 0.94);
    step[leg] = clamp(Math.abs(tx - from[leg].x) / (P.lift * 4), 0, 0.5);
    to[leg] = { x: tx, lift: 0, pitch: 0 };
  }
  g.brake = {
    stage: 'land', p0, c, t: 0, dur: P.brakeSec, from, to, step,
    pelX: pel.x, pelY: pel.y, lean: pel.lean,
    shift: idleShiftFor(P, to.near.x, to.far.x, g.pelvisOff),
    landingLeg,
  };
  g.mode = 'brake';
}

// After the landing stage: take short closing steps (one foot at a time, the
// other foot stays planted) until the actor stands in the painted stance of the
// current facing frame. No sliding, no simultaneous hop, no dangling stagger.
function nextBrakeStage(g, P, stepped) {
  const b = g.brake;
  const square = P.actor === 'enemyCaptain' && Math.abs(g.ground?.mixY || 0) > .38;
  // Turning offsets preserve a pose during the turn. As the captain closes his
  // feet, settle back over the mirrored original stance.
  if (square) g.pelvisOff = 0;
  const off = g.pelvisOff;
  const rest = { near: (g.restNear ?? P.restNear) + off, far: (g.restFar ?? P.restFar) + off };
  const from = {
    near: { x: b.to.near.x, lift: 0, pitch: 0 },
    far: { x: b.to.far.x, lift: 0, pitch: 0 },
  };
  const gap = { near: rest.near - from.near.x, far: rest.far - from.far.x };
  let move = null;
  let reach = 1.2;
  // A heavily armored captain takes a short closing step if a real map-depth
  // pin was left far ahead or behind his neutral stance. Keep the other pin
  // fixed; do not creep a planted ankle back toward the center of the sprite.
  const squared = (b.squared || 0) | (b.squareLeg === 'near' ? 1 : b.squareLeg === 'far' ? 2 : 0);
  const rig = square ? rigOf(P.actor) : null;
  for (const leg of LEGS) {
    if (square && (squared & (leg === 'near' ? 1 : 2))) continue;
    const f = square && g.ground?.[leg];
    const depth = f?.contact ? rig.ankle[leg][1] - f.targetY : 0;
    const score = Math.max(Math.abs(gap[leg]), Math.abs(depth)*.85);
    if (score > reach) { move = leg; reach = score; }
  }
  if (!move) { finishBrake(g, P, stepped); return; }
  const to = { near: { x: from.near.x, lift: 0, pitch: 0 }, far: { x: from.far.x, lift: 0, pitch: 0 } };
  to[move] = { x: rest[move], lift: 0, pitch: 0 };
  const step = { near: 0, far: 0 };
  step[move] = clamp(reach / (P.lift * 3.6), 0.22, 0.55);
  g.brake = {
    stage: 'gather', t: 0, dur: P.gatherSec, from, step, to,
    pelX: square ? P.pelvisRestX : b.pelX, pelY: P.pelvisRestY, lean: 0, shift: 0, c: b.c, landingLeg: b.landingLeg,
    settled: false, squareLeg: square ? move : null, squared,
  };
}

function finishBrake(g, P, stepped) {
  const b = g.brake;
  if (stepped) {
    // A closing step just set the foot down: absorb the weight with the full settle.
    g.stanceNear = b.to.near.x;
    g.stanceFar = b.to.far.x;
    g.pelvisShift = 0;
    g.settleV = P.settleKick;
    g.settleLeanV = 0;
  } else {
    g.stanceNear = b.to.near.x;
    g.stanceFar = b.to.far.x;
    g.pelvisShift = idleShiftFor(P, g.stanceNear, g.stanceFar, g.pelvisOff);
    g.settleV = P.settleKick * 0.35;
    g.settleLeanV = 0;
  }
  g.mode = 'idle';
  g.brake = null;
  g.phase = wrap01(b.c);
  g.settleY = 0;
  g.settleLean = 0;
}

function springStep(y, v, k, c, dt) {
  const h = dt / 2;
  for (let i = 0; i < 2; i++) { v += (-k * y - c * v) * h; y += v * h; }
  if (Math.abs(y) < 0.002 && Math.abs(v) < 0.02) return [0, 0];
  return [y, v];
}

function stepSettle(g, P, dt) {
  [g.settleY, g.settleV] = springStep(g.settleY, g.settleV, P.settleK, P.settleC, dt);
  [g.settleLean, g.settleLeanV] = springStep(g.settleLean, g.settleLeanV, P.leanSettK, P.leanSettC, dt);
}

function flipGait(g, P, dirX) {
  const cur = gaitPose(g.actor, g, _flipPose);
  const stance = {
    near: { x: -cur.near.x, lift: cur.near.lift, pitch: cur.near.pitch },
    far: { x: -cur.far.x, lift: cur.far.lift, pitch: cur.far.pitch },
  };
  const ctx = { turn: g.mode !== 'idle', pelvisX: -cur.pelvisX, pelvisY: cur.pelvisY, lean: cur.lean };
  g.dir = dirX;
  if (g.mode === 'idle') {
    // Mirror the standing stance and the pelvic offset (exact mirror of the painted frame).
    g.pelvisOff = -(g.pelvisOff + 2 * P.pelvisRestX);
    g.stanceNear = stance.near.x;
    g.stanceFar = stance.far.x;
    g.pelvisShift = -g.pelvisShift;
    g.settleLean = Math.max(g.settleLean, P.turnLean * 0.6);
    g.settleV += P.settleKick * 0.25;
    return;
  }
  if (g.mode === 'dash') return;
  g.pelvisOff = -(g.pelvisOff + 2 * P.pelvisRestX);
  beginLaunch(g, P, stance, ctx);
}

/**
 * Advance the gait for one simulation step.
 *   dt    : seconds
 *   moved : distance the actor actually travelled this step (px, after collision)
 *   opts  : { dirX, dash }
 */
export function stepGait(g, dt, moved, opts) {
  const P = rigOf(g.actor).params;
  moved = moved > 0 ? moved : 0;
  opts = opts || {};
  const dirX = opts.dirX === undefined ? g.dir : (opts.dirX >= 0 ? 1 : -1);
  if (dirX !== g.dir) flipGait(g, P, dirX);

  if (opts.dash) {
    if (g.mode !== 'dash') {
      g.mode = 'dash'; g.launch = null; g.brake = null;
      g.phase = P.dashPhase; g.dashT = 0;
    }
    g.dashT += dt;
    g.dist += moved;
    return g;
  }
  if (g.mode === 'dash') { g.mode = 'move'; g.phase = wrap01(g.phase); }

  if (g.mode === 'idle') {
    stepSettle(g, P, dt);
    if (moved > 0.003) {
      const stance = {
        near: { x: g.stanceNear, lift: 0, pitch: 0 },
        far: { x: g.stanceFar, lift: 0, pitch: 0 },
      };
      beginLaunch(g, P, stance, {
        turn: false,
        pelvisX: P.pelvisRestX + g.pelvisOff + g.pelvisShift,
        pelvisY: P.pelvisRestY + g.settleY,
        lean: g.settleLean,
      });
      g.pelvisShift = 0;
      advanceLaunch(g, P, dt, moved);
    }
    return g;
  }

  if (g.mode === 'move') {
    if (g.launch) {
      const done = advanceLaunch(g, P, dt, moved);
      if (done && moved <= 0.003) startBrake(g, P);
      return g;
    }
    g.phase += moved / P.stride;
    g.dist += moved;
    if (moved <= 0.003) { g.phase = wrap01(g.phase); startBrake(g, P); return g; }
    if (g.phase >= 1) g.phase -= Math.floor(g.phase);
    return g;
  }

  if (g.mode === 'brake') {
    g.dist += moved;
    if (moved > 0.2) {
      // movement resumed mid-brake: launch from the pose that is on screen
      const cur = gaitPose(g.actor, g, _flipPose);
      const stance = {
        near: { x: cur.near.x, lift: cur.near.lift, pitch: cur.near.pitch },
        far: { x: cur.far.x, lift: cur.far.lift, pitch: cur.far.pitch },
      };
      beginLaunch(g, P, stance, { turn: false, pelvisX: cur.pelvisX, pelvisY: cur.pelvisY, lean: cur.lean });
      advanceLaunch(g, P, dt, moved);
      return g;
    }
    g.brake.t += dt;
    if (g.brake.t >= g.brake.dur) {
      // 'land' finished -> closing step(s); 'gather' finished -> next foot or idle.
      nextBrakeStage(g, P, g.brake.stage === 'gather');
    }
    return g;
  }
  return g;
}

// ------------------------------------------------------------------ drawing ---

const _ank = { x: 0, y: 0 };
const _ik = { hipX: 0, hipY: 0, kneeX: 0, kneeY: 0, ankleX: 0, ankleY: 0, thighRot: 0, shinRot: 0, stretch: 0 };

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/** Ankle target for a sole reference point, lifted and pitched about the ankle. */
export function ankleTarget(rig, leg, x, lift, pitch, out) {
  const pts = rig.solePts[leg];
  const s = Math.sin(pitch), c = Math.cos(pitch);
  let low = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const y = pts[i][0] * s + pts[i][1] * c;
    if (y > low) low = y;
  }
  out = out || { x: 0, y: 0 };
  out.x = x + rig.ankleDx[leg];
  out.y = rig.ground[leg] - lift - low;
  return out;
}

/**
 * Keep the rendered ankle reachable by riding the pelvis over the locked soles.
 * Constraint projection moves the body, not the contact points or gameplay actor.
 */
function fitPelvisToContacts(rig, pose) {
  for (let iteration = 0; iteration < 4; iteration++) for (const leg of LEGS) {
    const f = pose[leg];
    if (!f.contact || f.targetX === undefined) continue;
    const dx = f.targetX - pose.pelvisX - rig.hipOff[leg];
    const dy = f.targetY - pose.pelvisY - rig.hipLift[leg];
    const length = Math.hypot(dx, dy);
    const limit = rig.thighLen[leg] + rig.shinLen[leg] - .28;
    if (length > limit) {
      const k = (length - limit) / length;
      pose.pelvisX += dx * k;
      pose.pelvisY += dy * k;
    }
  }
}

const _worldPose = makePose();
const _ankleFrom = {x:0,y:0};
const _contactPoint = {x:0,y:0,index:0};

export function gaitContactPoint(actor, leg, pitch, index, out = {}) {
  const pts = rigOf(actor).solePts[leg];
  const s = Math.sin(pitch), c = Math.cos(pitch);
  if (!Number.isInteger(index)) {
    index = 0;
    let max = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const y = pts[i][0]*s + pts[i][1]*c;
      if (y > max) { max = y; index = i; }
    }
  }
  const [x,y] = pts[index];
  out.x = x*c - y*s;
  out.y = x*s + y*c;
  out.index = index;
  return out;
}

/** Advance the presentation controller after collision, then pin the active sole in map X/Y. */
export function stepGaitWorld(g, dt, x, y, dx, dy, options = {}) {
  const moved = Math.hypot(dx,dy), actual = g.dist, previousDir = g.dir;
  if (g.restNear!=null && dt>0) {
    // Smoothed visual speed only. The physical pins still use displacement.
    const target=Math.min(1,Math.max(0,(moved/dt-62)/85));
    g.runMix=(g.runMix||0)+(target-(g.runMix||0))*Math.min(1,dt*12);
  }
  let ground = g.ground;
  const previousSquare = g.brake?.squareLeg;
  let mixX = ground?.mixX ?? 1, mixY = ground?.mixY ?? 0;
  if (moved > .015) {
    mixX = Math.abs(dx) / moved;
    mixY = dy / moved;
  }
  // A steep step covers less map distance than a long horizontal stride.
  const melee = g.actor === 'sword' || g.actor === 'spear' || g.actor === 'toudou' || g.actor === 'enemySword' || g.actor === 'enemySpear' || g.actor === 'enemyCaptain';
  const robe = g.actor === 'mio';
  stepGait(g, dt, moved * (1 + (robe ? 1.15 : melee ? 1.4 : .9) * Math.abs(mixY)), options);
  g.dist = actual + moved;
  if (options.dash || moved > 42) { g.ground = null; return g; }
  if (!ground && moved <= .015) return g;
  const pose = gaitPose(g.actor, g, _worldPose);
  const rig = rigOf(g.actor), P = rig.params;
  const dir = g.dir;
  if (!ground) ground = {near:{},far:{}};
  ground.mixX = mixX; ground.mixY = mixY;
  for (const leg of LEGS) {
    const f = pose[leg], foot = ground[leg];
    const rest = leg === 'near' ? g.restNear ?? P.restNear : g.restFar ?? P.restFar;
    const travel = f.x - rest;
    const raw = ankleTarget(rig, leg, rest + travel * mixX, f.lift, f.pitch, _ankleFrom);
    const squareLeg = g.brake?.squareLeg === leg || (moved <= .015 && previousSquare === leg && f.contact);
    const ax = x + dir*raw.x, ay = y + raw.y + (squareLeg ? 0 : travel*mixY*(robe ? .27 : melee ? .24 : .54));
    if (f.contact) {
      if (!foot.contact) {
        const cp = gaitContactPoint(g.actor, leg, f.pitch, undefined, _contactPoint);
        foot.index = cp.index;
        foot.pinX = ax + dir*cp.x;
        foot.pinY = ay + cp.y;
      }
      const cp = gaitContactPoint(g.actor, leg, f.pitch, foot.index, _contactPoint);
      foot.targetX = dir*(foot.pinX-x) - cp.x;
      foot.targetY = foot.pinY-y - cp.y;
      foot.swing = 0;
    } else {
      if (foot.contact) {
        foot.releaseX = x-dx + previousDir*foot.targetX;
        foot.releaseY = y-dy + foot.targetY;
        foot.swing = 0;
      }
      foot.swing = (foot.swing || 0) + dt;
      const fade = smooth01(foot.swing / .09);
      foot.targetX = dir*(lerp(foot.releaseX ?? ax, ax, fade)-x);
      foot.targetY = lerp(foot.releaseY ?? ay, ay, fade)-y;
    }
    foot.contact = f.contact;
  }
  g.ground = ground;
  return g;
}

/** Two-bone IK with the knee bending forward (+x). */
export function solveLeg(rig, leg, hipX, hipY, ax, ay, out) {
  const a = rig.thighLen[leg], b = rig.shinLen[leg];
  let dx = ax - hipX, dy = ay - hipY;
  let d = Math.hypot(dx, dy);
  const full = a + b;
  const maxD = full - 0.02, minD = Math.abs(a - b) + 0.3;
  out = out || _ik;
  out.stretch = d / full;
  if (d > maxD) { const s = maxD / d; dx *= s; dy *= s; d = maxD; }
  else if (d < minD) { const s = minD / Math.max(d, 1e-6); dx *= s; dy *= s; d = minD; }
  const base = Math.atan2(dy, dx);
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const thigh = base - Math.acos(cosA);
  const kx = hipX + a * Math.cos(thigh), ky = hipY + a * Math.sin(thigh);
  const ex = hipX + dx, ey = hipY + dy;
  const shin = Math.atan2(ey - ky, ex - kx);
  out.hipX = hipX; out.hipY = hipY;
  out.kneeX = kx; out.kneeY = ky;
  out.ankleX = ex; out.ankleY = ey;
  out.thighRot = wrapAngle(thigh - rig.thigh0[leg]);
  out.shinRot = wrapAngle(shin - rig.shin0[leg]);
  return out;
}

/**
 * Draw operations (sprite draw coordinates, right-facing, anchor at 0,0) in the
 * same back-to-front order the parts were baked in.
 */
export function gaitDrawOps(actor, pose, out, swing = 0) {
  const rig = rigOf(actor);
  const ops = out || [];
  ops.length = 0;
  const px = pose.pelvisX, py = pose.pelvisY;
  const robe = !!rig.hem;
  const named = !!rig.action;
  // Legacy officer swing timer represents the aftermath of real contact. The
  // painted forearm follows through and settles; no combat timestamps change.
  const impact = swing > 0 ? smooth01(swing / .09) : 0;
  const bodyLean = pose.lean + (named ? impact * (robe ? -.015 : .037) : 0);
  for (const leg of ['far', 'near']) {
    const f = pose[leg];
    const hipX = px + rig.hipOff[leg], hipY = py + rig.hipLift[leg];
    ankleTarget(rig, leg, f.x, f.lift, f.pitch, _ank);
    if (f.targetX !== undefined) { _ank.x = f.targetX; _ank.y = f.targetY; }
    // Idle in the painted rest stance: keep the original artwork untouched
    // (the painted knees are not the IK solution of the painted ankles).
    if (Math.abs(f.pitch) < 1e-9 && Math.abs(_ank.x - rig.ankle[leg][0]) < 1e-3 && Math.abs(_ank.y - rig.ankle[leg][1]) < 1e-3) {
      ops.push({ part: leg + 'Foot', x: rig.ankle[leg][0], y: rig.ankle[leg][1], rot: 0 });
      if (!robe) ops.push({ part: leg + 'Shin', x: rig.knee[leg][0], y: rig.knee[leg][1], rot: 0 });
      if (!robe) ops.push({ part: leg + 'Thigh', x: rig.hip[leg][0], y: rig.hip[leg][1], rot: 0 });
      continue;
    }
    solveLeg(rig, leg, hipX, hipY, _ank.x, _ank.y, _ik);
    ops.push({ part: leg + 'Foot', x: _ik.ankleX, y: _ik.ankleY, rot: f.pitch });
    if (!robe) ops.push({ part: leg + 'Shin', x: _ik.kneeX, y: _ik.kneeY, rot: _ik.shinRot });
    if (!robe) ops.push({ part: leg + 'Thigh', x: _ik.hipX, y: _ik.hipY, rot: _ik.thighRot });
  }
  if (robe) {
    const clothSwing = clamp((pose.near.lift - pose.far.lift) * .018, -.035, .035);
    ops.push({ part:'hem', x:px + rig.hem[0]-rig.pelvis[0], y:py + rig.hem[1]-rig.pelvis[1], rot:bodyLean*.58 + clothSwing });
  }
  ops.push({ part: 'torso', x: px, y: py, rot: bodyLean });
  if (named) {
    const dx = rig.action[0]-rig.pelvis[0], dy = rig.action[1]-rig.pelvis[1];
    const c = Math.cos(bodyLean), s = Math.sin(bodyLean);
    const followThrough = impact * (robe ? -.20 : -.29);
    ops.push({part:'action', x:px + dx*c-dy*s, y:py + dx*s+dy*c, rot:bodyLean+followThrough});
  }
  return ops;
}

/** Max extension ratio of the two legs for a pose (1 = fully straight). */
export function legReach(actor, pose) {
  const rig = rigOf(actor);
  const res = {};
  for (const leg of LEGS) {
    const f = pose[leg];
    const hipX = pose.pelvisX + rig.hipOff[leg], hipY = pose.pelvisY + rig.hipLift[leg];
    ankleTarget(rig, leg, f.x, f.lift, f.pitch, _ank);
    res[leg] = Math.hypot(_ank.x - hipX, _ank.y - hipY) / (rig.thighLen[leg] + rig.shinLen[leg]);
  }
  return res;
}
