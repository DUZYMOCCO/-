// 人間敵のどうでもいいジョーク雑談＆頭上吹き出し管理
// Three.js 非依存。

export const CHATTER_LINES = Object.freeze({
  idle: [
    '缶詰の賞味期限？ 2019年なら熟成期間だろ',
    '誰だよ俺の非常食のプリン食ったの！',
    '腰が痛い…終末世界にも整体院くれ',
    'この鎧、鍋のフタってバレてないよな？',
    '昨日の見張り番、ゾンビに挨拶してたらしいぞ',
    'お前そのモヒカン、ただの寝癖じゃないのか？',
    'そろそろWi-Fiくらい復旧してくれてもいいのに',
    '靴の中に小石入った…でも今脱いだら負けな気がする',
    '今日の晩飯も乾パンかよ、せめてマヨネーズくれ',
    'ゾンビって歯磨きしないから息ヤバいよな',
    '強盗団って名乗ってるけど、ほぼゴミ拾いだよな俺ら',
    'あー、あったかい布団で12時間寝たい',
    'さっきから同じ電柱の周りを3周してる気がする',
    'ボス、俺の給料いつ払ってくれるんです？',
    '終末が来る前に買ったジムの会員権、解約し忘れた',
    'この街、コンビニよりバリケードの方が多いな',
    'なんか視線感じるな…気のせいか、花粉か',
    'マスク蒸れるなぁ…でも外すとキャラが薄いんだよな',
    '次の休みは海でも行くか。…休みなんてないけど',
    '鉄くず拾ってばっかで手がずっと鉄臭い',
    'おい、さっきの足音お前の腹の音だろ',
    '武器磨いてたら自分の爪まで削っちまった',
    'ゾンビより蚊のほうが地味にムカつく',
    'このマント、カッコいいけどドアに挟まるんだよな',
  ],
  alert: [
    'うわっ、誰か来た！ …って俺らが一応悪役か',
    'おい、木の棒しか持ってないのに目がガチだぞ！',
    'ちょっと待って今靴ひも結んでたのに！',
    'お前の物資、ぜんぶ俺のプリン代にしてやる！',
    'そっち行くな、俺の昼寝スポットだぞ！',
    'おい誰か先に行けよ！ 俺きょう腰やってるから！',
    '待て待て、話し合いで解決しない？ ダメ？',
    '不審者だ！ …いや俺らも不審者だったわ',
    'うわスニークしてたのかよ、ビックリさせんな！',
    'くそっ、今日に限って新品のブーツ履いてきたのに！',
  ],
  skirmish: [
    'あっちで別クランが揉めてるぞ、ポップコーンある？',
    'おい噛むな！ そこ昨日縫ったばっかのズボンだぞ！',
    'なんだテメェら、縄張り争いは予約制だぞ！',
    'ゾンビ混ぜるな！ ルール無用すぎるだろ！',
    'ちょ、味方撃つな！ 視力いくつだよ！',
    'この騒ぎ、絶対あとでボスに怒られるやつだ',
    '乱戦だー！ とりあえず強そうなヤツから逃げろ！',
  ],
  clan: {
    iron_wolves: ['鉄狼の誇り？ とりあえず鉄くず拾ってから語ろうぜ'],
    night_crow: ['夜鴉って名前カッコいいけど、朝起きるのツラいよな'],
    rust_tiger: ['錆虎の装備、マジで錆びてて破傷風こわい'],
    crimson_lotus: ['紅蓮って言うけど、赤い布がセールだっただけらしいぞ'],
    frost_wolf: ['毛皮マントあったかいけど夏は普通に熱中症だわ'],
    sand_vipers: ['砂蛇なのにここアスファルトばっかじゃねーか'],
    black_steel: ['黒鋼の兜、前がほぼ見えねぇ…誰か手ぇ引いてくれ'],
    dusk_cult: ['黄昏の預言？ 今日の夕飯がカレーってことかな'],
  },
  female_bandit: {
    idle: [
      'チッ、またボロ服が泥まみれだぜ…クソッタレ',
      'おい、メシも水も足りねぇんだよ！ 誰かカモ通れよ！',
      'ゾンビのうめき声ウゼェな、黙らせに行くか',
      'この街の鉄クズ、ぜんぶアタシのもんだからな',
      'キレイな服？ そんなもん着てるヤツから剥ぎ取りゃいいだろ',
      'ヒマだな…誰か殴らせろよオイ',
    ],
    hurt: [
      'イテェなコラ！',
      'ちくしょう、やりやがったな！',
      'あ痛っ…覚えてろよ！',
      'この野郎…！ 顔はやめろって言っただろ！',
      'いてて…まだ終わってねぇぞ！',
    ],
    alert: [
      'おいオラ！ 持ってる物資ぜんぶ置いてけよ！',
      'テメェ、いいモン持ってんじゃねぇか！ 奪ってやるよ！',
      'アタシに逆らうと痛い目見るぜ？ 覚悟しな！',
      '逃げんじゃねぇよ！ 身ぐるみ剥いでやるからな！',
      'チッ、邪魔すんじゃねぇ！ ぶっ飛ばすぞコラ！',
    ],
    skirmish: [
      'オラァ！ ゾンビも他クランもまとめてブッ潰してやるよ！',
      '噛みつくんじゃねぇよキモい！ ボコボコにしてやる！',
      'テメェらまとめてカタつけてやるぜ！ かかってこい！',
    ],
  },
});

export function createChatterState() {
  return { active: [], cooldown: 1.8, nextId: 1, lastText: '' };
}

export function pickChatterLine(human, situation = 'idle', rng = Math.random) {
  if (human?.isFemaleBandit) {
    const fPool = CHATTER_LINES.female_bandit[situation] || CHATTER_LINES.female_bandit.idle;
    return fPool[Math.floor(rng() * fPool.length)];
  }
  const clanKey = human?.clanId || human?.clan;
  const clanPool = clanKey ? CHATTER_LINES.clan[clanKey] : null;
  if (situation === 'idle' && clanPool && clanPool.length > 0 && rng() < 0.22) {
    return clanPool[Math.floor(rng() * clanPool.length)];
  }
  const pool = CHATTER_LINES[situation] || CHATTER_LINES.idle;
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * 人間敵の吹き出しを更新・抽選する
 * @param {object} state createChatterState()
 * @param {Array} zombies 全エンティティ配列（faction === 'human' のみ対象）
 * @param {{x:number,z:number}} playerPos
 * @param {number} dt
 * @param {function} rng
 */
/** その場で1言させる（被弾時の痛がりなど）。 */
export function sayChatter(state, zombie, text, ttl = 1.6) {
  if (!state || !zombie || !text) return state;
  state.active = (state.active ?? []).filter((b) => b.zombie !== zombie);
  state.active.push({ zombie, text, ttl });
  state.cooldown = Math.max(state.cooldown ?? 0, 0.6);
  return state.active;
}

export function stepChatter(state, zombies, playerPos, dt, rng = Math.random) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  // 既存吹き出しの寿命を減算・死亡者を除外
  const next = [];
  for (const b of state.active ?? []) {
    b.ttl -= step;
    if (b.ttl > 0 && b.zombie && b.zombie.alive !== false && !(b.zombie.ko > 0)) {
      next.push(b);
    }
  }
  state.active = next;

  state.cooldown = Math.max(0, (state.cooldown ?? 0) - step);
  if (state.cooldown > 0 || state.active.length >= 2 || !playerPos) {
    return state.active;
  }

  // プレイヤーから 26m 以内の生存人間敵（いま喋っていない者）を候補にする
  const speakingSet = new Set(state.active.map((b) => b.zombie));
  const candidates = [];
  for (const z of zombies ?? []) {
    if (!z || z.alive === false || z.demo || z.faction !== 'human' || z.ko > 0) continue;
    if (speakingSet.has(z)) continue;
    const d = Math.hypot(z.x - playerPos.x, z.z - playerPos.z);
    if (d <= 26) candidates.push(z);
  }

  if (candidates.length === 0) {
    state.cooldown = 1.5;
    return state.active;
  }

  const speaker = candidates[Math.floor(rng() * candidates.length)];
  const situation = speaker.inSkirmish ? 'skirmish' : speaker.alerted ? 'alert' : 'idle';
  let text = pickChatterLine(speaker, situation, rng);
  if (text === state.lastText) {
    text = pickChatterLine(speaker, situation, rng);
  }
  state.lastText = text;

  const duration = 3.8;
  state.active.push({
    id: `ch${state.nextId++}`,
    zombie: speaker,
    text,
    ttl: duration,
    maxTtl: duration,
  });
  // 次の吹き出しまで 3.2〜6.5 秒（たまに喋る絶妙な間隔）
  state.cooldown = 3.2 + rng() * 3.3;
  return state.active;
}
