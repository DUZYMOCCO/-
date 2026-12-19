import {P} from './foundry.js';

// 無法者の「狩り機」：ハンターギルドの二足車台を奪って、装甲と旗を継ぎ足したもの。
// 形は guild の歩行機そのまま（同じ腰・同じ膝ドラム・同じ足）、塗装だけが剝げて
// 無法者の赤い旗と継ぎ接ぎの殻が載る。遠目でも「人型の機械」と分かる背丈にする。
// 座標は他の小型アクターと同じ ground -Z。接地影は呼び出し側が付ける。
export function buildOutlawHunter(K, material) {
  const {Batch, group, xaxis} = K;
  const model = group('無法者ハンター機 / ground -Z');
  const hips = group('outlaw.hips', model, [0, 1.42, 0]);
  const torso = group('outlaw.torso', hips, [0, .62, 0]);

  const pelvis = new Batch();
  pelvis.box(P.iron, [0, -.06, 0], [.66, .3, .42], null, .06);
  pelvis.box(P.teal, [0, .1, -.02], [.72, .24, .46], null, .07);
  pelvis.box(P.ochre, [0, .1, -.26], [.38, .13, .06], null, .02);
  // 腰の横に吊るした索と鉤。略奪品をぶら下げる癖。
  for (const d of [-1, 1]) {
    pelvis.cyl(P.brass, [d * .4, -.06, .03], .06, .2, xaxis, 8);
    pelvis.arc(P.rope, [[d * .38, -.16, .05, .02], [d * .3, -.3, .12, .018], [d * .24, -.36, .2, .01]], 5);
  }
  pelvis.finish(material, '腰と索', hips);

  // ギルドの二足そのまま：股関節・膝ドラム・前へ張り出した足。
  for (const d of [-1, 1]) {
    const leg = group('outlaw.leg.' + d, hips, [d * .3, 0, .02]);
    const frame = new Batch();
    frame.pipe(P.iron, [0, -.02, 0], [d * .06, -.62, -.08], .13, .11, 9);
    frame.cyl(P.steel, [d * .06, -.66, -.08], .15, .24, xaxis, 10);
    frame.cyl(P.brass, [d * .2, -.66, -.08], .1, .04, xaxis, 9);
    frame.pipe(P.steel, [d * .04, -.7, -.08], [d * .02, -1.24, .02], .1, .085, 8);
    frame.cyl(P.iron, [d * .02, -1.27, .02], .1, .16, xaxis, 9);
    frame.box(P.dark, [d * .02, -1.32, .14], [.34, .14, .62], null, .05);
    frame.box(P.teal, [d * .02, -1.23, .14], [.28, .09, .5], null, .03);
    for (let j = 0; j < 3; j++) frame.box(P.nickel, [d * .02, -1.39, -.06 + j * .2], [.32, .03, .05], null, .008);
    // 足首の巻き布。走るときに砂を噛む音の元。
    frame.arc(P.rope, [[d * .12, -1.05, .02, .02], [d * .14, -1.14, .08, .018], [d * .13, -1.22, .14, .01]], 5);
    frame.finish(material, '脚 ' + d, leg);
  }

  const chest = new Batch();
  chest.box(P.hull, [0, .2, 0], [.78, .58, .5], null, .08);
  chest.box(P.teal, [0, .22, -.2], [.6, .4, .14], [.06, 0, 0], .04);
  chest.box(P.ivory, [0, .2, -.281], [.26, .17, .03], null, .008);
  // ギルドの意匠（胸の三角）を残したまま、赤い布が斜めに張られている。
  chest.box(P.stop, [.04, .28, -.291], [.12, .38, .012], [0, 0, .5], .003);
  chest.box(P.dark, [0, -.08, 0], [.5, .16, .34], null, .04);
  // 継ぎ接ぎの怪物殻。左右で形が違うのが「奪ってきた」読みになる。
  chest.oval(P.shell, [-.4, .19, .09], [.16, .27, .3], [0, .3, .2], 8, 5);
  chest.oval(P.creature, [.42, .12, .12], [.13, .2, .24], [0, -.34, -.18], 8, 5);
  chest.arc(P.fang, [[.34, .34, .05, .03], [.48, .4, .16, .02], [.52, .36, .3, .008]], 5);
  // 肩の歩行補助アーム（車台の名残）。武器ではなく、塀をよじ登るためのもの。
  for (const d of [-1, 1]) {
    chest.cyl(P.steel, [d * .42, .34, 0], .13, .18, xaxis, 10);
    chest.arc(P.iron, [[d * .47, .3, .02, .07], [d * .62, .12, .12, .055], [d * .66, -.12, .18, .03], [d * .58, -.26, .22, .006]], 6);
  }
  chest.finish(material, '胸と継ぎ接ぎ', torso);

  const rider = group('outlaw.rider', torso, [0, .58, .1]);
  const body = new Batch();
  body.box(P.timber, [0, .18, 0], [.34, .3, .24], null, .05);
  body.box(P.ochre, [0, .2, -.13], [.3, .24, .06], null, .02);
  body.oval(P.nickel, [0, .44, -.02], [.17, .18, .16], null, 8, 5);
  // つばの広い狩人帽：町のハンターと同じ帽子で、人だと分からせる。
  body.cyl(P.timber, [0, .54, -.02], .3, .045, null, 12);
  body.cyl(P.timber, [0, .61, -.02], .18, .16, null, 10);
  body.box(P.stop, [0, .66, -.02], [.05, .09, .34], null, .01);
  for (const d of [-1, 1]) {
    body.arc(P.teal, [[d * .17, .3, 0, .05], [d * .28, .06, -.12, .045], [d * .3, -.16, -.2, .03]], 5);
    body.box(P.dark, [d * .21, -.05, -.2], [.08, .13, .08], null, .02);
  }
  body.finish(material, '騎手と帽子', rider);

  // 識別の要：長い旗竿と赤い旗。怪物の群れと取り違えないための目印。
  const pole = group('outlaw.pennant', torso, [.44, .52, .1]);
  const staff = new Batch();
  staff.cyl(P.dark, [0, .34, 0], .028, .7, null, 6);
  staff.oval(P.brass, [0, .7, 0], [.05, .05, .05], null, 7, 5);
  staff.finish(material, '旗竿', pole);
  const flag = new Batch();
  // 先細りの三角旗。多少の風でなびくよう、旗だけ別グループに置く。
  flag.box(P.stop, [.24, .56, 0], [.46, .16, .012], [0, 0, -.13], .004);
  flag.box(P.stop, [.42, .5, 0], [.18, .1, .011], [0, 0, -.3], .003);
  flag.box(P.ivory, [.1, .57, -.007], [.1, .05, .008], [0, 0, 0], .002);
  flag.finish(material, '赤旗', pole);

  // 胸の警告灯。気勢が残っている間は脈打つ。
  const lampMat = new K.T.MeshBasicMaterial({color: 0xffb35c});
  const lamp = new K.T.Mesh(new K.T.SphereGeometry(.075, 9, 6), lampMat);
  lamp.name = 'outlaw.lamp';
  lamp.position.set(-.2, .3, -.3);
  torso.add(lamp);
  const rear = new K.T.Mesh(new K.T.SphereGeometry(.05, 8, 5), new K.T.MeshBasicMaterial({color: 0xff5a2c}));
  rear.name = 'outlaw.tail';
  rear.position.set(0, .06, .27);
  hips.add(rear);
  return model;
}

// moveSpringback() と同じ形の呼び口。ゲーム側は既存の敵ビューをそのまま渡せる。
// data: {lift, pose, heading} / time: 秒
export function moveOutlawHunter(root, data = {}, time = 0) {
  const hips = root.getObjectByName('outlaw.hips');
  const rider = root.getObjectByName('outlaw.rider');
  const pole = root.getObjectByName('outlaw.pennant');
  const lamp = root.getObjectByName('outlaw.lamp');
  if (!hips) return;
  const down = data.pose === 'down';
  const dazed = data.pose === 'dazed';
  const stride = Math.sin(time * 4.6) * .5;
  hips.position.y = down ? .62 : 1.42 + (dazed ? -.12 : .035 * Math.abs(Math.sin(time * 4.6)));
  hips.rotation.z = down ? 1.02 : .022 * Math.sin(time * 2.3);
  hips.rotation.x = down ? .18 : .015 * Math.sin(time * 1.9);
  for (const sign of [-1, 1]) {
    const leg = root.getObjectByName('outlaw.leg.' + sign);
    if (!leg) continue;
    leg.rotation.x = down ? (sign > 0 ? .36 : -.18) : sign * stride;
    leg.position.y = down ? 0 : .055 * Math.max(0, Math.sin(sign * time * 4.6));
  }
  if (rider) {
    rider.rotation.x = down ? .5 : .05 * Math.sin(time * 4.6 + .8) + (dazed ? .22 : 0);
    rider.rotation.z = down ? .24 : .02 * Math.sin(time * 2.1);
  }
  if (pole) pole.rotation.z = .1 * Math.sin(time * 3.1) + (data.pose === 'windup' ? .18 : 0);
  if (lamp) {
    const beat = Math.max(0, Math.sin(time * 3.4));
    const k = down ? .25 : .7 + .5 * beat;
    lamp.scale.setScalar(k);
    lamp.visible = !down;
  }
}

// 一団をこの車台で組むときの寸法（プレビューとテストの共通の読み）。
export const OUTLAW_HUNTER_FOOTPRINT = Object.freeze({radius: 1.05, eye: 2.9, height: 3.25});
