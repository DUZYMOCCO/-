// Minato-loop prototype: display-only defeat burst for the one limpet.
// 非公開試作・本編未接続。新規美術は作らず、既存の Astra 体積煙
// （D:/ih-25-night-108/.../night-condition.js の ASTRA_SMOKE、smoke-study.js 由来）の
// シェーダ文字列・箱寸法・38ステップ・横上へ流れてゆっくり消える密度式を
// そのまま小さく再利用する。固定プールは 1 メッシュだけ。ライト・音・
// パーティクル・保存・ゲーム判定・カメラ・装甲には触れない。
//
// 表示層の順序（同じ 1/60s の表示時計。ゲーム内の回収状態・計数・操作タイミングは不変）:
//
//   1. ごく短く既存殻（フタヤド本体）を残す        elapsed < bodyHideAt
//   2. 暗い芯と火で敵の全シルエットを瞬間的に覆う    coverFullAt..coverEnd
//   3. その覆いの中で見た目の本体を消す              elapsed >= bodyHideAt
//   4. 横上へ煙が抜ける                              elapsed >= ventAt
//   5. 厚みのある既存色破片と鉄殻が床で遅れて読める　elapsed >= revealAt
//
// 煙は手前（カメラ側）へ伸び続けず、短い覆いの後は横上へ抜ける。前面の車や
// 道のHUDを覆い続けない（depthTest は既存のまま、カメラ側の密度を切る）。
import * as T from '../../../03_field/vendor/three.module.min.js';
import {heightAt} from '../../../03_field/world.js';
import {CAMERA} from './minato-loop-view.js';

const smooth = (a, b, x) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

export const DEFEAT_BURST = Object.freeze({
  id: 'astra-smoke-minato-defeat',
  label: '既存Astra体積煙（暗い芯と火で覆う→本体を消す→横上へ抜ける）',
  source: 'Astra ASTRA_SMOKE (smoke-study.js / night-condition.js)',
  duration: 3.6,             // 既存密度式 fade=1-smoothstep(.87,3.6,a) が消える時刻
  span: 1.0,                 // 既存 span = max(1.0, size.y*0.58) の最小値
  seamHeight: 0.85,          // 既存 seam.y = min + size.y*0.61 相当（フタヤドの高さ）
  poolSize: 1,
  maxMeshes: 1,
  maxDrawCalls: 1,
  raySteps: 38,              // 既存シェーダの固定ステップ数（変更なし）
  // 秒。すべて既存の 1/60s 表示時計の上での表示順序だけを決める。
  sequence: Object.freeze({
    coverFullAt: 0.05,       // 全シルエットを覆い切るまで（1/60s で 3〜4 コマ）
    bodyHideAt: 0.10,        // 既存殻を残すのはごく短く。覆いの中でのみ本体を消す
    ventAt: 0.22,            // 横上へ煙が抜け始める
    coverEnd: 0.30,          // 密な覆いは終わる（薄い外殻は残り、ゆっくり千切れる）
    revealAt: 0.50,          // 破片の第1群・鉄殻・漂着箱が床で読めるようになる
  }),
  // 密な覆い（0.05..0.10 で本体を隠す合格部分）はそのまま。coverEnd 以降に
  // 小玉へ急に縮まず、薄い外殻が横上へ流れながら穴あきで千切れ、火が煤へ
  // 冷めるための表示タイミング（シェーダ定数と同じ値。秒）。
  smoke: Object.freeze({
    veilIn: Object.freeze([0.14, 0.29]),      // 密な覆いが消える前に外殻を重ねる
    veilOut: Object.freeze([0.82, 1.62]),     // 外殻はゆっくり消える（急な縮みなし）
    tear: Object.freeze([0.26, 1.35]),        // 横上へのずれ＋fbm穴あきの進行
    ember: Object.freeze([0.16, 0.64]),       // 既存の暖かい火が弱まる区間
    soot: Object.freeze([0.20, 0.95]),        // 暖かい芯が煤へ冷める区間
  }),
  // 破片10片の表示だけの群分け。同時に10片ポンと出さず、3つの見える群を
  // 時差で出し、各片は少し浮いた姿勢から落ち着いて止まる（ゲーム値は不変）。
  debris: Object.freeze({
    groups: 3,
    split: Object.freeze([3, 3, 4]),
    groupRevealAt: Object.freeze([0.50, 0.63, 0.76]),
    subDelayMax: 0.12,
    settleMin: 0.50,
    settleMax: 0.76,
    settleBy: 1.85,          // 全片が止まり切る上限（第3群 0.76+0.12+0.76 < 1.85）
  }),
  // 覆いの芯（seam 基準の局所座標）。フタヤドの実寸（約 2.84 x 1.28 x 2.24m、
  // 中心は seam から下）を丸ごと含む半径。箱全体を一様に満たさない。
  cover: Object.freeze({rx: 2.75, ry: 2.15, rz: 2.40, y: -0.16, z: 0.04}),
  // カメラ側（into 正方向）の密度を切る位置。手前の車や道のHUDを覆い続けない。
  frontCut: Object.freeze({start: 0.86, end: 1.46}),
  volume: Object.freeze({width: 8.50, height: 5.592, depth: 8.50, y: 2.804, renderOrder: 8}),
});

// 覆いの強さだけを返す純関数（表示のみ）。瞬間的に 1 になり、coverEnd で 0。
export function coverStrengthAt(elapsed) {
  const a = Number(elapsed);
  if (!Number.isFinite(a) || a <= 0) return 0;
  const s = DEFEAT_BURST.sequence;
  const rise = smooth(0, s.coverFullAt, a);
  const fall = 1 - smooth(s.coverEnd * 0.62, s.coverEnd, a);
  return Math.max(0, Math.min(1, rise * fall));
}

// 薄い外殻・千切り・火→煤の進行を返す純関数（表示のみ・シェーダと同じ区間）。
export function smokeEnvelopeAt(elapsed) {
  const a = Math.max(0, Number.isFinite(Number(elapsed)) ? Number(elapsed) : 0);
  const S = DEFEAT_BURST.smoke;
  const step = (r) => smooth(r[0], r[1], a);
  return {
    denseCover: +coverStrengthAt(a).toFixed(3),
    veil: +(step(S.veilIn) * (1 - step(S.veilOut))).toFixed(3),
    tear: +step(S.tear).toFixed(3),
    ember: +(1 - step(S.ember)).toFixed(3),
    soot: +step(S.soot).toFixed(3),
  };
}

// 撃破後の経過秒から表示層の段階を返す純関数。ゲーム状態には一切使わない。
export function defeatDisplayAt(elapsed) {
  const a = Math.max(0, Number.isFinite(Number(elapsed)) ? Number(elapsed) : 0);
  const s = DEFEAT_BURST.sequence;
  const D = DEFEAT_BURST.debris;
  const cover = coverStrengthAt(a);
  const env = smokeEnvelopeAt(a);
  return {
    elapsed: a,
    shellHold: a < s.bodyHideAt,
    bodyHidden: a >= s.bodyHideAt,
    cover,
    coverFull: cover >= 1 - 1e-9,
    venting: a >= s.ventAt && a < DEFEAT_BURST.duration,
    tearing: a >= s.coverEnd && a < DEFEAT_BURST.smoke.veilOut[1],
    soot: env.soot,
    revealed: a >= s.revealAt,
    debrisGroups: D.groupRevealAt.map((t, i) => ({
      group: i,
      count: D.split[i],
      revealed: a >= t - 1e-9,
    })),
    settled: a >= D.settleBy,
  };
}

// 既存 Astra の頂点シェーダ（smoke-study.js / ASTRA_SMOKE.vertexShader と同一）。
export const ASTRA_BURST_VERTEX = `
varying vec3 vp;
void main(){vec4 p=modelMatrix*vec4(position,1.);vp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}
`;

// 既存 Astra の体積煙フラグメント（ASTRA_SMOKE.fragmentShader と同一の核）に、
// 短い覆い（暗い芯と火）・横上へ抜ける流れ・カメラ側の切取りだけを足す。
// 追加のライト・パス・テクスチャはなし。38 ステップ固定のまま。
export const ASTRA_BURST_FRAGMENT = `
varying vec3 vp;
uniform vec3 origin,eye,seam,side,into;
uniform float span,smokeTime,cover;
float hash(vec3 p){p=fract(p*.3183099+vec3(.17,.11,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 p){
 vec3 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),u.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),u.x),u.y),
 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),u.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),u.x),u.y),u.z);
}
float fbm(vec3 p){return .54*n3(p)+.29*n3(p*2.12+vec3(8.,7.,2.))+.12*n3(p*4.15)+.055*n3(p*8.32);}
float mixS(float a,float b,float r){float h=clamp(.5+.5*(b-a)/r,0.,1.);return mix(b,a,h)-r*h*(1.-h);}
float puff(vec3 p,vec3 ctr,vec3 rad){return length((p-ctr)/rad)-1.;}
vec3 local(vec3 p){vec3 q=(p-seam)/span;return vec3(dot(q,side),q.y,dot(q,into));}
float dens(vec3 q,float a){
 float rise=(1.-exp(-.94*a)), flare=smoothstep(0.,.36,a),gather=smoothstep(.045,.33,a);
 float fade=1.-smoothstep(.87,3.6,a);
 // Connected envelope: root goes from the visible metal seam downward, crown lifts and leans.
 vec3 x=q;
 x.x-=rise*(.54+.52*x.y);
 // After the short cover the same plume keeps venting sideways-up.
 x.x-=smoothstep(.22,.9,a)*.16*(.55+.45*smoothstep(-.25,.75,q.y));
 x.z+=.09*sin(x.y*4.+a*.55)*gather;
 vec3 root=vec3(-.07,-.22-.14*gather,.06);
 vec3 upper=vec3(-.25+rise*.57,.10+rise*.33,-.16-rise*.08);
 vec3 lower=vec3(.22,-.28-.23*gather,-.12);
 float a0=puff(x,root,vec3(.31+.71*gather,.26+.49*gather,.30+.49*gather));
 float a1=puff(x,upper,vec3(.31+.59*gather,.35+.16*gather,.28+.38*gather));
 float a2=puff(x,lower,vec3(.25+.55*gather,.25+.14*gather,.27+.34*gather));
 float body=mixS(mixS(a0,a1,.48),a2,.44);
 // Domains rotate and fold around the centerline instead of individual billboards.
 vec3 flow=x*4.04+vec3(-.29*a,-1.16*a,.10*a);
 float low=n3(flow*.43+vec3(5.,8.,2.));
 float f=fbm(flow+vec3(1.55,-.84,.96)*(low-.49));
 float edge=body+(f-.51)*1.27+rise*.09;
 float cut=(1.-smoothstep(-.51,.23,edge));
 float liftWeight=.54+.46*smoothstep(-.33,.75,q.y);
 float thinning=1.-smoothstep(1.04,2.82,a);
 float soff=mix(.31,1.,thinning+(.1*liftWeight*(1.-thinning)));
 float seamStart=smoothstep(.008,.095,a);
 float plume=cut*(.75+.38*f)*fade*seamStart*soff;
 // Short cover pulse: dark core with seam fire around the whole enemy
 // silhouette. Radial falloff + the same fbm keep it uneven, not a flat slab.
 float rc=length((q-vec3(0.,-.16,.04))/vec3(2.75,2.15,2.40));
 float coverShape=1.-smoothstep(.98,1.12,rc+(f-.5)*.30);
 float sleeve=cover*coverShape*(.84+.42*f);
 // Thin outer layer left behind when the dense cover leaves: it keeps the
 // dome's rim, drifts sideways-up and tears open slowly (fbm holes) instead
 // of snapping down to a small ball. No extra pass, step or particle.
 float veilIn=smoothstep(.14,.29,a);
 float veilLife=1.-smoothstep(.82,1.62,a);
 float tearT=smoothstep(.26,1.35,a);
 vec3 qv=q-vec3(0.,-.16,.04);
 qv.x-=tearT*(.95+.35*smoothstep(-.45,.75,q.y));
 qv.y+=tearT*(.22+.12*smoothstep(-.3,.7,q.y));
 float qr=length(qv/vec3(2.86,2.26,2.52));
 float rim=smoothstep(.42,.90,qr);
 float veilShape=(1.-smoothstep(.92,1.08,qr+(f-.5)*.28))*rim;
 float holes=smoothstep(tearT*.90-.22,tearT*.90+.02,f);
 float veil=veilIn*veilLife*veilShape*holes*(.40+.28*f);
 // After the cover, lift the density clear of the floor so the thick pieces
 // and iron shell read late on the ground while the plume vents sideways-up.
 float clearFloor=smoothstep(.28,.62,a)*(1.-smoothstep(-.85,-.05,q.y));
 // Never keep density toward the camera/foreground car: cut the eye side.
 float front=1.-smoothstep(.86,1.46,q.z);
 return max(max(plume,sleeve),veil)*front*(1.-.86*clearFloor);
}
void main(){
 vec3 ray=normalize(vp-eye);
 vec3 safe=sign(ray+vec3(1.e-6))*max(abs(ray),vec3(1.e-5));
 vec3 aa=(origin+vec3(-4.25,.008,-4.25)-eye)/safe;
 vec3 bb=(origin+vec3(4.25,5.60,4.25)-eye)/safe;
 vec3 tmin=min(aa,bb),tmax=max(aa,bb);
 float lo=max(max(tmin.x,tmin.y),max(tmin.z,0.)),hi=min(min(tmax.x,tmax.y),tmax.z);
 if(hi<=lo) discard;
 float age=max(smokeTime,0.);
 vec4 outc=vec4(0.);
 float stepS=(hi-lo)/38.;
 for(int i=0;i<38;i++){
  float t=lo+(float(i)+.5)*stepS;
  vec3 w=eye+ray*t,q=local(w);
  float d=dens(q,age)*smoothstep(.01,.15,w.y)*(1.-smoothstep(3.64,4.48,w.y));
  if(d<.009)continue;
  float az=1.-exp(-d*(4.07*stepS/span));
  // Directional scattering: daylight on the curling ridge, ash in its core;
  // the amber source is at the broken seam and is visible only at first.
  float l0=dens(q+vec3(-.19,.13,-.12),age);
  float l1=dens(q+vec3(-.38,.26,-.24),age);
  float shade=clamp(.25+(d-l0)*1.25+(d-l1)*.40,0.,1.);
  float trans=exp(-l0*1.7-l1*.62);
  float aFade=1.-smoothstep(.16,.64,age);
  float amber=exp(-dot(q*vec3(1.22,1.15,1.0),q*vec3(1.22,1.15,1.0))*(2.15-cover*.85))*aFade;
  vec3 ash=mix(vec3(.137,.158,.160),vec3(.64,.66,.64),clamp(shade*.65+trans*.42,0.,1.));
  float cool=(1.-aFade)*max(0.,q.y)*.065;
  vec3 col=ash+vec3(.01,.05,.085)*cool+vec3(.92,.44,.12)*amber*(.37+.34*trans+cover*.62);
  // Warm fire cools into soot in the same core (no extra point drawing).
  float sootK=smoothstep(.20,.95,age)*exp(-dot(q,q)*.75)*(.45+.55*trans);
  col=mix(col,vec3(.066,.074,.079),clamp(sootK*.62,0.,.62));
  outc.rgb+=(1.-outc.a)*col*az;outc.a+=(1.-outc.a)*az;
  if(outc.a>.98)break;
 }
 if(outc.a<.006)discard;
 gl_FragColor=vec4(outc.rgb/max(outc.a,.001),outc.a*.97);
}`;

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function fallbackEye(origin) {
  const c = CAMERA.combat;
  const ce = Math.cos(c.el);
  return {
    x: origin.x + Math.sin(c.az) * ce * c.dist,
    y: origin.y + Math.sin(c.el) * c.dist + c.lift,
    z: origin.z + Math.cos(c.az) * ce * c.dist,
  };
}

// Fixed one-mesh pool. Created once per art instance; every defeat reuses the
// same geometry, material and mesh (no per-burst allocation, no extra light or
// pass). The clock is the existing display clock snap.action.time, so pause or
// repeat calls never advance it. A defeat plays once: leaving and re-entering
// the branch (or feeding a fresh instance an already-defeated snapshot) never
// replays it. Reduced motion skips the burst and never catches up later.
// Default OS preference for entries whose original page is hash-pinned and
// cannot be edited (Node has no matchMedia, so tests stay deterministic).
function defaultReducedMotion() {
  const q = typeof globalThis.matchMedia === 'function'
    ? globalThis.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  return Boolean(q && q.matches);
}

export function createMinatoDefeatBurst(scene, {reducedMotion} = {}) {
  const V = DEFEAT_BURST.volume;
  const geometry = new T.BoxGeometry(V.width, V.height, V.depth);
  const uniforms = {
    smokeTime: {value: 0},
    origin: {value: new T.Vector3()},
    eye: {value: new T.Vector3(0, 10, 0)},
    seam: {value: new T.Vector3()},
    side: {value: new T.Vector3(1, 0, 0)},
    into: {value: new T.Vector3(0, 0, 1)},
    span: {value: DEFEAT_BURST.span},
    cover: {value: 0},
  };
  // depthTest stays on so the opaque car / existing iron-shell / crate keep
  // their real depth and ordering. No permanent hide and no full-screen pass.
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: ASTRA_BURST_VERTEX,
    fragmentShader: ASTRA_BURST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'フタヤド破壊の体積煙（既存Astra・表示のみ）';
  mesh.renderOrder = V.renderOrder;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  let reduced = reducedMotion === undefined ? defaultReducedMotion() : Boolean(reducedMotion);
  let armed = false;
  let defeatSeen = false;
  let active = false;
  let startedAt = 0;
  let elapsed = 0;
  let plays = 0;
  let skipped = 0;
  let cameraAt = null;
  let last = null;

  function hide() {
    active = false;
    elapsed = 0;
    mesh.visible = false;
    uniforms.cover.value = 0;
  }

  function snapshot() {
    const phase = active ? 'active'
      : defeatSeen ? (plays > 0 ? 'done' : 'suppressed')
        : armed ? 'armed' : 'idle';
    const seq = active ? defeatDisplayAt(elapsed) : null;
    return {
      enabled: true,
      id: DEFEAT_BURST.id,
      material: DEFEAT_BURST.source,
      phase,
      active,
      visible: Boolean(mesh.visible),
      plays,
      skipped,
      suppressed: skipped > 0 && plays === 0,
      reducedMotion: reduced,
      elapsed: +elapsed.toFixed(4),
      duration: DEFEAT_BURST.duration,
      progress: active ? +Math.max(0, Math.min(1, elapsed / DEFEAT_BURST.duration)).toFixed(3) : 0,
      poolSize: DEFEAT_BURST.poolSize,
      meshCount: DEFEAT_BURST.maxMeshes,
      drawCalls: mesh.visible ? 1 : 0,
      raySteps: DEFEAT_BURST.raySteps,
      span: DEFEAT_BURST.span,
      depthTest: Boolean(material.depthTest),
      depthWrite: Boolean(material.depthWrite),
      cover: seq ? +seq.cover.toFixed(3) : 0,
      sequence: seq ? {
        shellHold: seq.shellHold,
        bodyHidden: seq.bodyHidden,
        coverFull: seq.coverFull,
        venting: seq.venting,
        tearing: seq.tearing,
        soot: seq.soot,
        revealed: seq.revealed,
        settled: seq.settled,
        envelope: smokeEnvelopeAt(elapsed),
        debrisGroups: seq.debrisGroups,
        timing: {
          coverFullAt: DEFEAT_BURST.sequence.coverFullAt,
          bodyHideAt: DEFEAT_BURST.sequence.bodyHideAt,
          ventAt: DEFEAT_BURST.sequence.ventAt,
          coverEnd: DEFEAT_BURST.sequence.coverEnd,
          revealAt: DEFEAT_BURST.sequence.revealAt,
        },
      } : null,
    };
  }

  function place(enemy) {
    const x = finiteOr(enemy?.x, 0);
    const z = finiteOr(enemy?.z, 0);
    const ground = heightAt(x, z);
    const origin = {x, y: ground, z};
    const seam = {x, y: ground + DEFEAT_BURST.seamHeight, z};
    const eye = cameraAt ? cameraAt : fallbackEye({x, y: ground, z});
    let tx = eye.x - origin.x, tz = eye.z - origin.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    uniforms.origin.value.set(origin.x, origin.y, origin.z);
    uniforms.seam.value.set(seam.x, seam.y, seam.z);
    uniforms.eye.value.set(eye.x, eye.y, eye.z);
    uniforms.into.value.set(tx, 0, tz);
    uniforms.side.value.set(-tz, 0, tx);
    uniforms.span.value = DEFEAT_BURST.span;
    uniforms.smokeTime.value = elapsed;
    uniforms.cover.value = coverStrengthAt(elapsed);
    mesh.position.set(origin.x, origin.y + V.y, origin.z);
  }

  function update(input = {}) {
    const enemy = input.enemy || null;
    const hp = finiteOr(enemy?.hp, NaN);
    const alive = Boolean(enemy && hp > 0);
    const defeated = Boolean(input.defeated || (enemy && hp <= 0) || input.debrisSpawned);
    const onBranch = Boolean(input.onBranch);
    const inEncounter = input.inEncounter !== false; // caller passes phase === 'encounter'
    const t = finiteOr(input.t, 0);

    if (!defeated) {
      // Before a defeat (including after an explicit reset) the one next
      // defeat is armed. Any old burst is cleared and never resumes.
      defeatSeen = false;
      armed = alive || input.debrisSpawned === false;
      if (active) hide();
    } else if (!defeatSeen) {
      defeatSeen = true;
      if (armed && !reduced) {
        plays++;
        startedAt = t;
        elapsed = 0;
        active = true;
      } else {
        skipped++;
        hide();
      }
    }

    if (active) {
      elapsed = t - startedAt;
      if (!onBranch || !inEncounter || !Number.isFinite(elapsed) || elapsed < 0 ||
          elapsed >= DEFEAT_BURST.duration || !enemy) {
        hide();
      } else {
        place(enemy);
        mesh.visible = true;
      }
    } else if (mesh.visible) {
      hide();
    }

    last = snapshot();
    return last;
  }

  function state() {
    return last ? {...last} : snapshot();
  }

  function setReducedMotion(value) {
    const next = Boolean(value);
    if (next && !reduced && active) hide();
    reduced = next;
    last = snapshot();
    return last;
  }

  // Only reads the live camera position (no camera mutation). If the page has
  // not supplied it (the hash-pinned original entry), the shared combat
  // camera constants are used as the same approximation.
  function setCamera(camera) {
    const p = camera?.position;
    cameraAt = p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
      ? {x: p.x, y: p.y, z: p.z} : null;
  }

  function dispose() {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return {mesh, geometry, material, uniforms, update, state, setReducedMotion, setCamera, dispose};
}
