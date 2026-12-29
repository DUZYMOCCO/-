import {P, clamp} from './foundry.js';

// 環掘り (Ringbore) — a private cave-digger study, not wired into the roster.
// All geometry is built from the shared local foundry batches; no imported assets.
// The two big open ring joints carry the front silhouette, and the tail weight
// sits loose in an open cradle so it can be lifted away as one visible part.
export const RINGBORE_PALETTE = Object.freeze({
  scouredBrass: Object.freeze([0xb78d51, .35, .73, .34]),
  wornSteel:    Object.freeze([0x9bacad, .30, .79, .21]),
  caveChalk:    Object.freeze([0xe1d7ad, .66, .13, .49]),
  oilShale:     Object.freeze([0x253532, .89, .08, .12]),
  rustHide:     Object.freeze([0x814928, .76, .27, .81]),
  patinaGreen:  Object.freeze([0x39837e, .54, .29, .56]),
  caveDark:     Object.freeze([0x121d20, .96, .04, .08])
});

export const RINGBORE_RING = Object.freeze({major:.34, minor:.072});
export const RINGBORE_WEIGHT_SEAT = Object.freeze([0, .37, .76]);
export const RINGBORE_WEIGHT_REST = Object.freeze([1.14, -.224, .27]);
export const RINGBORE_FOOTPRINT = Object.freeze({width:3.05, depth:3.8, height:1.7});

// Creature-local finish pass: cross-grain scoring on exposed tool steel, sediment
// on the underside. Reuses the shared noise atlas; no new image or material slot.
export function ringboreFinish(base) {
  const shader=base.onBeforeCompile.bind(base);
  base.customProgramCacheKey=()=> 'ringbore-brushed-v1';
  base.onBeforeCompile=(s,r)=>{
    shader(s,r);
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>', `
      float rbSteel=smoothstep(.60,.77,vFinish.y)*(1.-smoothstep(.33,.42,vFinish.x));
      vec2 rbUV=vec2(vSalt.z*1.4+vSalt.y*.27,(vSalt.y-vSalt.x*.67)*13.);
      float rbGrain=texture2D(uNoise,rbUV).r;
      float rbScore=smoothstep(.56,.70,rbGrain)*rbSteel;
      diffuseColor.rgb*=1.-.34*rbScore;
      roughnessFactor=clamp(roughnessFactor+.19*rbScore,.19,1.);
      float rbDust=smoothstep(.55,.76,gr.r)*smoothstep(.16,.41,-vSlant.y)*vFinish.z;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.126,.068),rbDust*.30);
      #include <normal_fragment_begin>`);
  };
  return base;
}

function mark(mesh, part, extra = {}) {
  mesh.userData.breakPart = part;
  Object.assign(mesh.userData, extra);
  return mesh;
}

function ringJoint(Batch, W, group, material, core, side, key) {
  const joint = group('ringbore.joint.' + key, core, [side * .67, .80, -.34]);
  const ring = new Batch();
  const lean = [0, side * .24, side * .06];
  ring.ring(W.wornSteel, [0, 0, 0], RINGBORE_RING.major, RINGBORE_RING.minor, lean, 22, 8);
  ring.ring(W.scouredBrass, [side * .012, .015, .003], RINGBORE_RING.major * .68, .031, lean, 18, 6);
  ring.cyl(W.caveChalk, [side * .078, 0, 0], .098, .15, [0, 0, Math.PI / 2], 12);
  ring.cyl(W.caveDark, [side * .158, 0, 0], .047, .028, [0, 0, Math.PI / 2], 9);
  ring.spar(W.rustHide, [-side * .24, -.11, .11], [0, 0, 0], .17, .24, .042);
  ring.oval(W.scouredBrass, [-side * .19, -.07, .16], [.055, .055, .028], [0, side * .24, 0], 8, 5);
  const mesh = ring.finish(material, 'ringbore.ring.' + key, joint);
  mark(mesh, 'ring-joint-' + key, {ringJoint:true});
  return joint;
}

function digArm(Batch, W, group, material, joint, side, key) {
  const arm = group('ringbore.arm.' + key, joint);
  const b = new Batch();
  // Upper limb climbs out from the open ring, so daylight shows through the joint.
  b.arc(W.rustHide, [
    [side * .02, .07, -.02, .132],
    [side * .16, .32, -.055, .150],
    [side * .31, .54, -.10, .128],
    [side * .38, .68, -.145, .096]
  ], 9);
  b.arc(W.caveChalk, [
    [side * .105, .245, -.135, .045],
    [side * .225, .445, -.195, .050],
    [side * .315, .585, -.225, .030]
  ], 6);
  // Small exposed elbow ring echoes the shoulder joint without matching its scale.
  b.ring(W.scouredBrass, [side * .395, .68, -.145], .178, .042, [0, side * .24, side * .06], 16, 5);
  b.cyl(W.wornSteel, [side * .398, .68, -.145], .138, .16, [0, 0, Math.PI / 2], 11);
  b.cyl(W.scouredBrass, [side * .477, .68, -.145], .088, .027, [0, 0, Math.PI / 2], 9);
  b.cyl(W.caveDark, [side * .496, .68, -.145], .041, .022, [0, 0, Math.PI / 2], 7);
  // Forearm folds down and forward, ending in three unequal pick tines.
  b.arc(W.wornSteel, [
    [side * .405, .665, -.155, .107],
    [side * .522, .515, -.355, .124],
    [side * .64, .315, -.64, .106],
    [side * .672, .205, -.785, .085]
  ], 9);
  b.arc(W.caveChalk, [
    [side * .503, .555, -.335, .052],
    [side * .584, .425, -.495, .060],
    [side * .646, .298, -.655, .043]
  ], 6);
  b.ring(W.scouredBrass, [side * .672, .205, -.785], .125, .041, [0, side * .24, side * .06], 14, 5);
  b.cyl(W.caveDark, [side * .672, .205, -.785], .086, .15, [0, 0, Math.PI / 2], 9);
  b.oval(W.rustHide, [side * .632, .20, -.87], [.132, .10, .20], [-.25, 0, 0], 10, 5);
  b.arc(W.wornSteel, [
    [side * .672, .21, -.80, .074],
    [side * .711, .13, -1.03, .069],
    [side * .668, .056, -1.27, .052],
    [side * .592, .018, -1.44, .031],
    [side * .538, .012, -1.54, .008]
  ], 8);
  b.arc(W.scouredBrass, [
    [side * .522, .208, -.82, .060],
    [side * .48, .14, -1.02, .054],
    [side * .42, .059, -1.24, .037],
    [side * .38, .018, -1.39, .007]
  ], 7);
  b.arc(W.caveChalk, [
    [side * .718, .268, -.80, .052],
    [side * .79, .22, -.96, .041],
    [side * .802, .15, -1.12, .008]
  ], 6);
  for (let i = 0; i < 2; i++) {
    b.oval(W.caveChalk, [side * (.55 + i * .045), .50 - i * .085, -.42 - i * .19],
      [.036, .024, .036], [0, 0, 0], 7, 4);
  }
  const mesh = b.finish(material, 'ringbore.arm.' + key, arm);
  mark(mesh, 'dig-arm-' + key);
  return arm;
}

export function buildRingbore(K, material) {
  const {Batch, group, xaxis, zaxis} = K;
  const W = RINGBORE_PALETTE;
  const root = group('環掘り / ground -Z');
  const core = group('ringbore.core', root);

  const body = new Batch();
  // Low, long trunk under a row of scraped chalk plates.
  body.shell(W.rustHide, [
    [0, .58, 1.04, .13, .12],
    [0, .60, .82, .32, .27],
    [0, .58, .42, .52, .37],
    [0, .59, .02, .57, .42],
    [0, .59, -.42, .50, .38],
    [0, .56, -.76, .36, .30],
    [0, .53, -.98, .24, .22]
  ], 14, 2, .45);
  body.oval(W.caveDark, [0, .35, .08], [.40, .18, .76], null, 12, 6);
  // Three roof scutes; rims are separate worn strips and rivets.
  const scutes = [
    [0, .865, .58, .74, .08, .44, -.18],
    [0, .985, .11, .86, .09, .50, .02],
    [0, .93, -.34, .75, .08, .41, .20]
  ];
  for (const [x, y, z, w, h, d, tilt] of scutes) {
    body.box(W.scouredBrass, [x, y - .047, z], [w + .06, h, d + .045], [tilt, 0, 0], .05);
    body.box(W.caveChalk, [x, y + .018, z], [w, h + .035, d], [tilt, 0, 0], .058);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      body.oval(W.wornSteel, [sx * w * .36, y + .043, z + sz * d * .31],
        [.036, .018, .036], [tilt, 0, 0], 7, 4);
    }
    // Inlaid, unevenly worn twin enamel bands follow each shingled plate.
    for (const [offset,width] of [[-.24,.058],[-.145,.023]]) {
      const yy=y+.081;
      body.box(W.patinaGreen,[offset*w,yy,z],[width*w,.008,d*.74],[tilt,0,0],.003);
    }
    body.box(W.oilShale, [w * .13, y + .075, z - .02], [w * .24, .018, d * .22], [tilt, .24, 0], .008);
  }
  // Side flank plates, green patina and pale scrape lines.
  for (const side of [-1, 1]) {
    body.rounded(W.patinaGreen, [side * .55, .63, .20], [.20, .38, .72],
      [0, side * .04, side * .07], [.09, .10, .10], 2);
    body.arc(W.caveChalk, [
      [side * .50, .80, -.24, .054],
      [side * .62, .74, -.02, .064],
      [side * .62, .64, .26, .058],
      [side * .52, .56, .46, .048]
    ], 6);
    for (const z of [-.11, .15, .41]) {
      body.oval(W.scouredBrass, [side * .652, .67, z], [.026, .050, .034], null, 7, 4);
    }
    // Short folded hind leg with a broad worn pad.
    body.arc(W.oilShale, [
      [side * .37, .38, .45, .122],
      [side * .51, .24, .48, .114],
      [side * .62, .10, .44, .10],
      [side * .66, .048, .48, .058]
    ], 8);
    body.box(W.wornSteel, [side * .66, .047, .47], [.31, .086, .42], [0, side * .18, 0], .036);
    body.box(W.caveChalk, [side * .69, .095, .35], [.14, .035, .14], [.06, side * .18, 0], .014);
    body.pipe(W.scouredBrass, [side * .68, .07, .64], [side * .72, .035, .82], .038, .018, 6);
  }
  // Blind head: smooth dark pits instead of eyes, a heavy chalk brow and two picks.
  body.oval(W.rustHide, [0, .55, -.90], [.32, .26, .38], [-.12, 0, 0], 12, 7);
  body.oval(W.oilShale, [0, .53, -1.04], [.25, .19, .26], [-.22, 0, 0], 10, 6);
  body.box(W.caveChalk, [0, .625, -1.16], [.44, .15, .25], [-.48, 0, 0], .06);
  body.box(W.wornSteel, [0, .505, -1.15], [.34, .085, .20], [-.24, 0, 0], .035);
  for (const side of [-1, 1]) {
    body.oval(W.caveDark, [side * .16, .605, -1.075], [.072, .064, .05], [-.25, side * .22, 0], 8, 5);
    body.ring(W.scouredBrass, [side * .16, .605, -1.085], .082, .017, [-.25, side * .22, 0], 12, 4);
    body.box(W.patinaGreen, [side * .25, .55, -.86], [.12, .24, .26], [0, side * .22, side * .12], .045);
    body.arc(W.wornSteel, [
      [side * .23, .44, -1.12, .047],
      [side * .262, .385, -1.25, .039],
      [side * .28, .322, -1.37, .016]
    ], 7);
  }
  // A worn chalk crest stays below the raised ring elbows.
  for (let i = 0; i < 3; i++) {
    const z = .46 - i * .19, h = .20 - i * .024;
    body.arc(W.caveChalk, [
      [0, .975, z, .044],
      [0, .975 + h * .55, z + .025, .032],
      [0, .975 + h, z + .085, .005]
    ], 6);
  }
  const bodyMesh = body.finish(material, 'ringbore.body', core);
  mark(bodyMesh, 'core');

  for (const [side, key] of [[-1, 'L'], [1, 'R']]) {
    const joint = ringJoint(Batch, W, group, material, core, side, key);
    digArm(Batch, W, group, material, joint, side, key);
  }

  // Tail: a tiny open cradle, exposed socket and loose counterweight wheel.
  const tail = group('ringbore.tail', core, [0, .58, 1.02]);
  const tailB = new Batch();
  tailB.arc(W.rustHide, [
    [0, 0, 0, .18],
    [0, .10, .22, .16],
    [0, .22, .44, .13],
    [0, .30, .62, .10]
  ], 8);
  tailB.spar(W.caveChalk, [0, .13, .22], [0, .285, .52], .21, .13, .045);
  tailB.oval(W.caveDark, [0, .36, .63], [.23, .23, .075], null, 14, 7);
  tailB.oval(P.amber, [0, .36, .555], [.084, .084, .022], null, 10, 5);
  tailB.spar(W.wornSteel, [-.38, .43, .59], [.38, .43, .59], .072, .11, .018);
  for (const side of [-1, 1]) {
    tailB.pipe(W.wornSteel, [side * .37, .43, .59], [side * .39, .37, .72], .047, .039, 7);
    tailB.box(W.scouredBrass, [side * .39, .365, .705], [.082, .075, .105], null, .02);
  }
  const tailMesh = tailB.finish(material, 'ringbore.tail.mount', tail);
  mark(tailMesh, 'tail-mount');

  const weight = group('ringbore.tailWeight', tail, [...RINGBORE_WEIGHT_SEAT]);
  weight.userData.separable = true;
  weight.userData.part = '尾錘';
  const wb = new Batch();
  wb.ring(W.scouredBrass, [0, 0, 0], .27, .095, [.10, 0, .06], 22, 9);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI / 3 + .26, dx = Math.cos(a) * .205, dy = Math.sin(a) * .205;
    wb.spar(W.wornSteel, [-dx, -dy, 0], [dx, dy, 0], .066, .085, .024);
  }
  wb.cyl(W.caveChalk, [0, 0, 0], .112, .16, zaxis, 12);
  wb.cyl(W.scouredBrass, [0, 0, .092], .076, .03, zaxis, 10);
  wb.cyl(W.scouredBrass, [0, 0, -.092], .076, .03, zaxis, 10);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + .45;
    wb.oval(W.caveDark, [Math.cos(a) * .27, Math.sin(a) * .27, -.082],
      [.036, .036, .018], [0, 0, a], 7, 4);
  }
  const weightMesh = wb.finish(material, 'ringbore.tailWeight.mesh', weight);
  mark(weightMesh, 'tail-weight', {separable:true});
  return root;
}

// data.dig crouches into a digging beat, data.detached lifts the tail weight to
// rest. A numeric data.separation (0..1) lets a preview lerp that single move.
export function moveRingbore(root, data = {}, time = 0) {
  const W = RINGBORE_WEIGHT_SEAT, R = RINGBORE_WEIGHT_REST;
  const k = clamp(Number(data.separation ?? (data.detached ? 1 : 0)), 0, 1);
  const mix=(a,b,t)=>a+(b-a)*t, wave=t=>Math.sin(t*2*Math.PI);
  const amount=clamp(data.drive ?? (data.dig?1:0),0,1);
  const phase=(time*.60)%1;
  // Slow wind-up, fast strike, loaded hold, long withdrawal. Right arm follows.
  const keys=[[0,-.12],[.23,.29],[.37,-.51],[.50,-.53],[.83,-.09],[1,-.12]];
  function stroke(p){
    for(let i=1;i<keys.length;i++) if(p<=keys[i][0]){
      const [t0,a]=keys[i-1],[t1,b]=keys[i],u=(p-t0)/(t1-t0);
      return mix(a,b,u*u*(3-2*u));
    }
    return keys[0][1];
  }
  const core=root.getObjectByName('ringbore.core'), tail=root.getObjectByName('ringbore.tail');
  const idle=.006*wave(time*.32);
  core.position.y=mix(idle,-.029+.013*wave(phase-.08),amount);
  core.rotation.x=amount*(.025+.038*wave(phase-.06));
  core.rotation.z=.004*wave(time*.26)+amount*.023*wave(phase-.18);
  for(const [key,side] of [['L',-1],['R',1]]){
    const arm=root.getObjectByName('ringbore.arm.'+key),p=(phase+(side===1?.76:0))%1;
    arm.rotation.x=mix(-.05+.024*wave(time*.29+side*.08),stroke(p),amount);
    arm.rotation.z=side*amount*.045*wave(p+.12);
    arm.rotation.y=side*amount*.055*wave(p-.1);
  }
  tail.rotation.x=(1-k)*(.022*wave(time*.33+.07)+amount*.074*wave(phase-.23));
  tail.rotation.y=(1-k)*(.034*wave(time*.23)+amount*.04*wave(phase-.16));
  const weight=root.getObjectByName('ringbore.tailWeight');
  // Lift clear of the saddle, drop, then roll to rest; detached mass stays in root space.
  const u=k*k*(3-2*k),hop=Math.sin(Math.PI*k);
  weight.position.set(mix(W[0],R[0],u),mix(W[1],R[1],u)+.26*hop*hop,mix(W[2],R[2],u));
  weight.rotation.set(.10,0,.06-2*Math.PI*u);
  if(k>0){
    root.updateWorldMatrix(true,false);tail.updateWorldMatrix(true,false);
    const v=weight.position.clone().set(R[0],.416,R[2]+1.02);
    tail.worldToLocal(root.localToWorld(v));
    weight.position.x+=(v.x-R[0])*u;
    weight.position.y+=(v.y-R[1])*u;
    weight.position.z+=(v.z-R[2])*u;
  }
}
