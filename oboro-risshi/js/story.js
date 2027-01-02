/**
 * 朧京立志伝 — 物語・地図拠点・昼夜探索・証言帳・マルチエンディング（v0.7.0）
 * 黒幕：白衣の客僧『玉響（たまゆら）』／大術：『無心の鎮め』
 */

export const MAP_NODES = [
  {
    id: 'katsura',
    stageId: 1,
    code: '壱',
    name: '桂里',
    sub: '鍛冶の町',
    dayLabel: '洗脳正規軍',
    nightLabel: '妖魔徘徊',
    nextNodeId: 'kaido',
  },
  {
    id: 'kaido',
    stageId: 2,
    code: '弐',
    name: '街道と関',
    sub: '渡河の宿・古戦場',
    dayLabel: '正規軍・領主軍',
    nightLabel: '夜の戦場跡',
    nextNodeId: 'kaji',
  },
  {
    id: 'kaji',
    stageId: 3,
    code: '参',
    name: '官営鍛冶と廃寺',
    sub: '鉄と呪の跡',
    dayLabel: '無言の職人',
    nightLabel: '炉へ集う妖魔',
    nextNodeId: 'rashomon',
  },
  {
    id: 'rashomon',
    stageId: 4,
    code: '肆',
    name: '羅生門',
    sub: '崩れた都の南門',
    dayLabel: '正規軍本隊',
    nightLabel: '百鬼の門',
    nextNodeId: 'oborokyo',
  },
  {
    id: 'oborokyo',
    stageId: 5,
    code: '伍',
    name: '朧京・大内裏',
    sub: '御簾の奥の真相',
    dayLabel: '静寂の朱雀大路',
    nightLabel: '百鬼夜行の都',
    nextNodeId: null,
  },
];

// Battle narration is selected with the same location and time as its roster.
// Do not carry the older linear campaign's gates, enemies or outcomes across.
const FIELD_ACCOUNTS = {
  katsura: {
    day: ['桂里の初陣','里へ入る官軍を迎え撃て','桂里先遣の将',
      '朱の旗がこっちに向き直った。親父の炉は、あの路地の先だ。','裏の道にも兵が入った！ 皆、散るな！','官軍の刀から小さな鈴が落ちた。……振っても、音がしない。'],
    night: ['桂里・夜の鍛冶場','炉端に寄る影を払え','炉辺の鬼',
      '火を落とした炉の前に、もう一つ影がある。あれは親父じゃない。','屋根の上にもいる。灯りから離れないで！','空の鎧に鈴が残ってる。さっきの声は、どこへ行ったんだ。'],
  },
  kaido: {
    day: ['街道の関・渡河の合戦','渡し場の官軍を退けよ','渡河の将',
      '渡し守が舟を出せない。あの朱旗が、関から一歩も動かないんだ。','橋の向こうに次の槍が並んだよ！','やっと舟が岸を離れた。軒下の町人も、こっちを見てる。'],
    night: ['街道の関・夜の河原','古戦場を渡る妖魔を払え','河霧の鬼',
      '人の泣く声がする。動いてるのは、倒れた鎧じゃなく、その隣だ。','霧の低い方を見て。河原を渡ってくる！','河原は静かになった。耳を澄ますと、まだ一人だけ泣いている。'],
  },
  kaji: {
    day: ['官営鍛冶・街道の護衛','官営の道を押さえた兵と戦え','官営鍛冶の衛将',
      '槍の穂が道を塞いでる。黙ったまま、こっちを通す気はなさそうだ。','後ろの隊まで同じ歩調……誰も号令なんてかけてないのに。','槍が一本、土に落ちた。ようやく道を通れそうだ。'],
    night: ['廃寺・夜の鐘楼','廃寺に集う怨霊を払え','鐘楼の鬼',
      '鐘を撞く者もいないのに、石段に足音が集まってきた。','軒の影がこちらに伸びてくる。気をつけて！','夜風が戻った。石段の上ではもう、足音はしない。'],
  },
  rashomon: {
    day: ['羅生門・南門の合戦','正規軍本隊の門固めを破れ','羅生門の衛将',
      '門が開いても誰も出てこない。朱の槍だけが、一斉にこっちを向いた。','楼の下にも兵がいる。柱に追い込まれるな！','門の向こうは朱雀大路だ。こんなに人がいるのに、声ひとつしない。'],
    night: ['羅生門・百鬼の門','血肉鬼には武を、亡霊には法を','門を渡る大鬼',
      '門の下を行く灯が、ひとつずつ振り返った。あれは提灯じゃない。','門の奥、柱より高い影が動いたよ！','羅生門の先に、都の灯が見える。ここで引くなら、まだ間に合う。'],
  },
  oborokyo: {
    day: ['大内裏・御簾前の決戦','内裏を固める近衛を破れ','大内裏の近衛将',
      '朱雀門はもう背中だ。御簾の前、居並ぶ近衛がひとり残らず刀を抜いた。','御簾は動かない。なのに控えの兵まで、同じ時に踏み出した！','最後の刀が畳に転がった。御簾の下で、鳴らないはずの鈴がひとつ鳴った。'],
    night: ['大内裏・百鬼の決戦','御簾を覆う百鬼の群れを払え','御簾守の骸鬼',
      '内裏の回廊に鬼火が列をなしてる。あの御簾の下から、まだ増えてくる。','御簾の前に骨の影……梁を越える大きさだ！','御簾の前に道が開いた。都の鈴はまだ止まっていない。'],
  },
};

const FIRST_BATTLE_ORDERS = Object.freeze({
  soldier: '撤退命令までは絶対に引くな！ お前が崩れたら隊が崩壊する。',
  archer: '兵の背から、脇へ回る敵を射落とせ。仲間が倒れたら、お前が駆けつけるんだ！',
  caster: '兵の後ろで結界を張れ。傷が深くなる前に癒やせ。妖が出たら、お前の符で道を開け！',
  shinobi: '忍びは正面で張り合うな。横から手裏剣でかき回せ。煙を焚いて、味方の退き道を空けるんだ！',
});

export function battleIntroForRole(stage, heroClass) {
  const lines = stage?.introLines || [];
  if (stage?.id !== 1 || !Object.hasOwn(FIRST_BATTLE_ORDERS, heroClass)) return lines;
  const order = { speaker: '藤堂 厳', text: FIRST_BATTLE_ORDERS[heroClass] };
  const [opening, following, ...rest] = lines;
  if (!opening) return [order];
  // Replace the generic drill on direct entry; on the story route retain its field line.
  if (following?.speaker === '藤堂 厳') return [opening, order, ...rest];
  return [opening, order, ...lines.slice(1)];
}

export function battleMeritAdvice(result) {
  if ((result?.outcome !== 'victory' && result?.outcome !== 'retreat') || result.earnedMerit !== 0) return null;
  return { speaker: '藤堂 厳', text: '後方で逃げてる奴に武功はない、かといって死に急げとは言わない。役に立てるように精進しろ' };
}

export function battleStoryText(stageId, timeOfDay) {
  const node = MAP_NODES.find(n => n.stageId === stageId);
  const row = FIELD_ACCOUNTS[node?.id]?.[timeOfDay];
  if (!row) return {};
  const [title, subtitle, bossName, opening, reinforcement, aftermath] = row;
  const introLines = [
    ...(stageId === 1 ? [{ speaker: '藤堂 厳', text: 'いきなり勝てると思うな。戦果を拾ったら逃げろ。' }] : []),
    { speaker: '主人公', text: opening },
  ];
  return { title, subtitle, bossName, introLines,
    midEvent: { triggerWave: 2, lines: [{ speaker: '小夜', text: reinforcement }] },
    outroLines: [{ speaker: '主人公', text: aftermath }] };
}

export const CLUES = {
  silent_bell: {
    id: 'silent_bell',
    title: '鳴らぬ鉄鈴',
    source: '桂里・官軍の刃',
    text: '倒した正規軍の刀に、音を立てぬ小さな鉄鈴が仕込まれていた。父の炉では見たことのない焼きの跡がある。',
  },
  fathers_past: {
    id: 'fathers_past',
    title: '父の逃亡',
    source: '古老の証言',
    text: '父は昔、京の官営鍛冶場で働いていた。ある夜、図面だけを見て顔色を変え、桂里へ逃げ帰ったという。',
  },
  shadow_voice: {
    id: 'shadow_voice',
    title: '影の呟き',
    source: '夕暮れの初戦',
    text: '倒れた兵の背後から這い出た黒い影が、人の声で「……かえれ……かまどの火が……」と低く呻いた。',
  },
  monk_rumor: {
    id: 'monk_rumor',
    title: '白衣の客僧',
    source: '街道の宿・町人',
    text: '「法師様が袖を振られると、娘の熱も苦しみもすっと引いた。ただ……それきり腹が減っても泣かず、笑うばかりで飯を食わぬのだ」',
  },
  crying_yokai: {
    id: 'crying_yokai',
    title: '夜の戦場跡',
    source: '街道・夜',
    text: '夜、鎧を脱いで虚ろに座る兵の傍らで、小さな妖魔が人の声のまま泣いていた。昼と夜で同じ場所が別の顔を見せる。',
  },
  lords_truth: {
    id: 'lords_truth',
    title: '領主の言い分',
    source: '街道の関・豪族',
    text: '「都の連中はもう人じゃない。嘆くことも怒ることも捨てちまった。だから俺たちは斬り合う前に槍を構えるしかないんだ」',
  },
  furnace_truth: {
    id: 'furnace_truth',
    title: '火を嫌う客僧',
    source: '官営鍛冶・古参職人',
    text: '「あの白衣のお方は一度も炉へ寄らなんだ。軒の陰から鳴らぬ鈴の図面だけ寄越した。『鉄は鳴るもんだ』と親父さんは言い残して逃げた」',
  },
  mio_confession: {
    id: 'mio_confession',
    title: '澪の告白',
    source: '廃寺・夜',
    text: '「大陰陽頭様は、あの方の『心があるゆえ乱れる』という言葉を信じ切っておられた。あの方が通る夜、陰陽寮の番犬が一匹も吠えなかったのです」',
  },
};

export const ENDINGS = {
  noisy_dawn: {
    id: 'noisy_dawn',
    code: '第一結末',
    title: '騒がしき朝',
    lines: [
      '白衣の客僧・玉響の化けの皮を剥がし、大内裏の御簾の下に封じられていた契りを断ち切った。',
      '夜明けとともに都の民へ意志が戻る。飢えへの怒りも、子を呼ぶ泣き声も、言い争う声も一斉に押し寄せ、朧京は再び苦しい乱世の朝を迎えた。',
      'それでも人々は自分の足で立ち上がる。桂里へ戻った鍛冶屋の息子は、焼け跡に再び鞴（ふいご）の火を起こした。',
    ],
  },
  iron_age: {
    id: 'iron_age',
    code: '第二結末',
    title: '鉄の世の始まり',
    lines: [
      '古妖の術も、迷い続ける朝廷の残骸も、ただ太刀の刃で斬り伏せた。',
      '荒れ果てた京に新しい武の秩序が敷かれ、平安の貴族政治は名実ともに幕を下ろした。',
      '鍛冶屋の息子は、新しい世の片隅で鋼の重みだけを見つめている。',
    ],
  },
  quiet_blind: {
    id: 'quiet_blind',
    code: '第三結末',
    title: '御簾の静寂',
    lines: [
      '玉響の差し出す鈴に手を伸ばす。脳裏に浮かんだのは、槍を向けられた里の人々の顔だった。',
      '主人公は父の鉄と白川澪の法力を以て、器を書き換えた――「殺し合いだけは起こらぬ新たな鎮め」を、自らの手で継ぐために。',
      '翌朝、京にも桂里にも穏やかな光が差し、誰も泣かず、誰も怒らず、誰も声を荒げて笑わなくなった。',
    ],
  },
  rashomon_embers: {
    id: 'rashomon_embers',
    code: '第四結末',
    title: '羅生門の余燼',
    lines: [
      '都の奥にはまだ、鳴らぬ鈴が残っている。今はその糸を追わず、待つ人のもとへ戻ることにした。',
      'それでも生き残った仲間と桂里へ引き返し、迫る兵の影だけを退けて今日を生き延びた。',
      '日暮れになると、遠く京の方角へ今も紫の煙が立ち上る。噂の「白衣の法師様」の名だけが、乾いた風の底に残っていた。',
    ],
  },
};

export function createInitialStory() {
  return {
    timeOfDay: 'day', // 'day' | 'night'
    unlockedNodes: ['katsura'],
    clues: [],
    flags: {},
    seenScenes: [],
    endingsSeen: [],
    foughtMainBattles: 0,
    mainVictories: [],
    paidActions: [],
  };
}

export function normalizeStory(raw, clearedStages = []) {
  const base = createInitialStory();
  if (raw && typeof raw === 'object') {
    base.timeOfDay = raw.timeOfDay === 'night' ? 'night' : 'day';
    if (Array.isArray(raw.unlockedNodes)) {
      base.unlockedNodes = [...new Set(['katsura', ...raw.unlockedNodes.filter(id => MAP_NODES.some(n => n.id === id))])];
    }
    if (Array.isArray(raw.clues)) {
      base.clues = [...new Set(raw.clues.filter(id => Boolean(CLUES[id])))];
    }
    if (raw.flags && typeof raw.flags === 'object') {
      base.flags = { ...raw.flags };
      // In older saves a second visit could set both flags. Preserve the fate
      // already shown by the day backdrop, without erasing acquired testimony.
      if (base.flags.burnedFurnace) delete base.flags.furnacePurified;
    }
    if (Array.isArray(raw.seenScenes)) {
      base.seenScenes = [...new Set(raw.seenScenes.map(String))];
    }
    if (Array.isArray(raw.endingsSeen)) {
      base.endingsSeen = [...new Set(raw.endingsSeen.filter(id => Boolean(ENDINGS[id])))];
    }
    if (Array.isArray(raw.paidActions)) base.paidActions = [...new Set(raw.paidActions.filter(id => typeof id === 'string'))];
    if (Array.isArray(raw.mainVictories)) base.mainVictories = [...new Set(raw.mainVictories.filter(id => MAP_NODES.some(node => node.id === id)))];
  }
  // 旧セーブ互換：クリア済みステージに応じて対応・次ノードを開放
  if (Array.isArray(clearedStages)) {
    for (const sid of clearedStages) {
      const node = MAP_NODES.find(n => n.stageId === sid);
      if (node && !base.mainVictories.includes(node.id)) base.mainVictories.push(node.id);
      if (node && !base.unlockedNodes.includes(node.id)) base.unlockedNodes.push(node.id);
      if (node?.nextNodeId && !base.unlockedNodes.includes(node.nextNodeId)) base.unlockedNodes.push(node.nextNodeId);
    }
  }
  base.foughtMainBattles = base.mainVictories.length;
  return base;
}

export function applyStoryAction(save, action = {}) {
  const st = normalizeStory(save.story, save.clearedStages);
  // Reject stale buttons as well as hiding them on future visits.
  if ((action.flags?.burnedFurnace && st.flags.furnacePurified) ||
      (action.flags?.furnacePurified && st.flags.burnedFurnace)) return { ...save, story: st };
  const nextUnlocked = new Set(st.unlockedNodes);
  const nextClues = new Set(st.clues);
  const nextFlags = { ...st.flags };
  const nextSeen = new Set(st.seenScenes);

  if (action.unlockNode) nextUnlocked.add(action.unlockNode);
  if (Array.isArray(action.clues)) {
    for (const c of action.clues) if (CLUES[c]) nextClues.add(c);
  }
  if (action.flags && typeof action.flags === 'object') {
    Object.assign(nextFlags, action.flags);
  }
  if (action.sceneId) nextSeen.add(action.sceneId);

  const victories = new Set(st.mainVictories);
  if (MAP_NODES.some(node => node.id === action.wonAt)) victories.add(action.wonAt);
  const paid = new Set(st.paidActions);
  const key = action.receiptKey || (action.kind === 'story' && action.id ? 'story:' + action.id : null);
  const discovery = nextUnlocked.size > st.unlockedNodes.length || nextClues.size > st.clues.length ||
    Object.entries(action.flags || {}).some(([k,v]) => st.flags[k] !== v);
  // Legacy saves without receipts still remember roads, evidence and choices.
  // Passing through an already opened road without a new discovery earns nothing.
  const eligible = key != null && !paid.has(key) && discovery;
  if (eligible) paid.add(key);
  const meritGain = eligible ? Math.max(0, Math.floor(Number(action.merit) || 0)) : 0;
  const nextMerit = (save.merit || 0) + meritGain;
  const totalMilestones = Math.floor(nextMerit / 100);
  const claimed = save.meritPointsClaimed || 0;
  const milestonePts = Math.max(0, totalMilestones - claimed);
  const bonusPts = eligible ? Math.max(0, Math.floor(Number(action.points) || 0)) : 0;

  return {
    ...save,
    merit: nextMerit,
    meritPointsClaimed: Math.max(claimed, totalMilestones),
    points: (save.points || 0) + milestonePts + bonusPts,
    story: {
      ...st,
      unlockedNodes: [...nextUnlocked],
      clues: [...nextClues],
      flags: nextFlags,
      seenScenes: [...nextSeen],
      mainVictories: [...victories],
      foughtMainBattles: victories.size,
      paidActions: [...paid],
    },
  };
}

// A read-only account of what this specific action actually left in the save.
export function getStoryActionOutcome(before, after, action) {
  const prev = normalizeStory(before.story, before.clearedStages);
  const next = normalizeStory(after.story, after.clearedStages);
  const clues = [...new Set(action.clues || [])]
    .filter(id => CLUES[id] && next.clues.includes(id))
    .map(id => ({ ...CLUES[id], fresh: !prev.clues.includes(id) }));
  const destination = next.unlockedNodes.includes(action.unlockNode)
    ? MAP_NODES.find(node => node.id === action.unlockNode) : null;
  const notes = {
    savedVillagers: '住民を山道へ逃がした。',
    burnedFurnace: '炉を焼き払った。',
    furnacePurified: '炉の瘴気を払った。',
    usedWaterway: '水路を抜け、裏門から京に入った。',
  };
  return {
    clues,
    destination,
    newRoad: Boolean(destination && !prev.unlockedNodes.includes(destination.id)),
    notes: Object.entries(notes)
      .filter(([flag]) => action.flags?.[flag] && !prev.flags[flag] && next.flags[flag])
      .map(([, text]) => text),
    merit: Math.max(0, (after.merit || 0) - (before.merit || 0)),
    points: Math.max(0, (after.points || 0) - (before.points || 0)),
  };
}

/**
 * 終盤までの積み重ねからマルチエンディングを判定
 */
export function evaluateEnding(save, stance = 'auto') {
  const st = normalizeStory(save.story, save.clearedStages);
  const flags = st.flags || {};
  const clueCount = st.clues.length;
  const sk = save.skills || {};
  const buTotal = (sk.bu_blade || 0) + (sk.bu_sweep || 0) + (sk.bu_armor || 0) + (sk.bu_step || 0);
  const houTotal = (sk.hou_talisman || 0) + (sk.hou_barrier || 0) + (sk.hou_spirit || 0) + (sk.hou_ward || 0);

  if (stance === 'withdraw') return ENDINGS.rashomon_embers;
  if (stance === 'quiet' && (clueCount >= 4 || flags.mioConfessed)) return ENDINGS.quiet_blind;
  if (stance === 'iron') return st.mainVictories.includes('oborokyo') ? ENDINGS.iron_age : ENDINGS.rashomon_embers;
  if (stance === 'break' && (clueCount >= 5 || (flags.furnacePurified && flags.mioConfessed))) return ENDINGS.noisy_dawn;

  if (clueCount >= 5 && (flags.savedVillagers || flags.furnacePurified)) {
    return ENDINGS.noisy_dawn;
  }
  if (houTotal >= buTotal + 3 && flags.mioConfessed) {
    return ENDINGS.quiet_blind;
  }
  if (st.foughtMainBattles >= 3 || flags.burnedFurnace || flags.sidedLord || buTotal >= houTotal + 3) {
    return ENDINGS.iron_age;
  }
  return ENDINGS.rashomon_embers;
}

/**
 * 拠点×時間帯（昼・夜）に応じた現地シーン・会話・選択肢
 * 合戦勝利を必須にせず、聞き込み・脇道・夜抜け・撤退でも次拠点へ進める
 */
export function getLocationScene(nodeId, timeOfDay, save) {
  const st = normalizeStory(save.story, save.clearedStages);
  const scene = locationScene(nodeId, timeOfDay, st);
  return { ...scene, actions: scene.actions.map(a => a.kind === 'story'
    ? { ...a, receiptKey: [nodeId, timeOfDay, a.id].join(':') } : a) };
}

function locationScene(nodeId, timeOfDay, st) {
  const flags = st.flags || {};
  const isNight = timeOfDay === 'night';

  if (nodeId === 'katsura') {
    if (!isNight) {
      if (flags.katsuraVisited) {
        return {
          title: '桂里・昼（再訪）',
          ambient: flags.savedVillagers
            ? '住民を山道へ逃がしたあとの桂里。官軍の見張りが無言で立ち、鍛冶場の戸は固く閉ざされている。'
            : '焼け残った鍛冶場の前に、洗脳された正規軍の兵が整然と並んでいる。誰もが息ひとつ乱さない。',
          lines: [
            { speaker: '源太', text: '……昼間は人の気配がまるでない。まるでからくり人形だ。' },
            { speaker: '主人公', text: '夜にまた来れば、父の炉の奥に何か残ってるかもしれない。' },
          ],
          actions: [
            { id: 'battle', kind: 'battle', label: '⚔️ 正規軍と戦う（任意）', sub: '勝利で戦功・鳴らぬ鉄鈴を入手', clues: ['silent_bell', 'shadow_voice'], unlockNode: 'kaido' },
            { id: 'leave', kind: 'story', label: '街道の関へ向かう', sub: '戦わずに先へ進む', unlockNode: 'kaido', merit: 20 },
          ],
        };
      }
      return {
        title: '桂里・軍勢到着（昼）',
        ambient: '京から正規軍が来るという噂が流れ、町は期待と不安で揺れていた。だが到着した朱の旗は、無言のまま刃を向け始める――。',
        lines: [
          { speaker: '町の古老', text: '……来たぞ。朱の旗だ。都の御軍勢だ。' },
          { speaker: '源太', text: 'ほんとうに都からか？ じゃあ、山の盗っ人もこれで追い払ってくれるんだな。' },
          { speaker: '主人公', text: '……待て。足音が、おかしい。馬も兵も、息が上がってない。' },
          { speaker: '主人公', text: '……それに腰の刀だ。あんな錆び方、うちの炉じゃ見たことがない。' },
          { speaker: '小夜', text: '下がれ！ 先頭の槍、こっちに向いてる！' },
          { speaker: '町の古老', text: 'お、お待ちくだされ！ わしらはこの里の民で――' },
        ],
        actions: [
          { id: 'battle', kind: 'battle', label: '⚔️ 町で踏みとどまり戦う', sub: '初陣・倒せば「鳴らぬ鉄鈴」', flags: { katsuraVisited: true, stayedKatsura: true }, clues: ['silent_bell', 'shadow_voice'], unlockNode: 'kaido' },
          { id: 'evacuate', kind: 'story', label: '住民を連れ山道へ撤退', sub: '戦わずに次へ・父の過去を知る', flags: { katsuraVisited: true, savedVillagers: true }, clues: ['fathers_past'], unlockNode: 'kaido', merit: 45,
            resultLines: [
              { speaker: '町の古老', text: '……助かった。実はな、お前の親父さんも昔、京の鍛冶場から逃げ帰ってきたんだ。' },
              { speaker: '主人公', text: '親父が……京から？' },
              { speaker: '小夜', text: '日が暮れたら、また様子を見に戻ろう。今は街道へ抜けるよ。' },
            ] },
        ],
      };
    }
    return {
      title: '桂里・夜の仕事場',
      ambient: '昼の兵は姿を消し、焼け残った父の炉の周りに低い妖霧が這っている。遠くから誰かの呟きが聞こえる。',
      lines: [
        { speaker: '源太', text: '……なんだよ、鎧が動いて――いや、違う。背中からだ……！' },
        { speaker: '影', text: '……かえ、れ……かまど、の、火が……' },
        { speaker: '主人公', text: '……人の、声？' },
        { speaker: '小夜', text: '人のもんじゃないよ、あれは。……引くか、斬り払うか決めな。' },
      ],
      actions: [
        { id: 'battle', kind: 'battle', label: '⚔️ 夜の妖魔を払う（任意）', sub: '法力が有効・影の呟きを記録', flags: { katsuraVisited: true }, clues: ['shadow_voice', 'silent_bell'], unlockNode: 'kaido' },
        { id: 'inspect_forge', kind: 'story', label: '父の炉を静かに調べる', sub: '非戦闘・鉄の刻印を確認', flags: { katsuraVisited: true }, clues: ['fathers_past', 'shadow_voice'], unlockNode: 'kaido', merit: 40,
          resultLines: [
            { speaker: '主人公', text: '炉の灰の下……青白く光る「無銘の楔」がある。包み紙には京の官営鍛冶の印。「今宵、桂里へ発つ」……親父の字だ。' },
            { speaker: '白川 澪', text: '……これは鎮めの術に使う楔。なぜ町の鍛冶場に……？' },
          ] },
      ],
    };
  }

  if (nodeId === 'kaido') {
    if (!isNight) {
      return {
        title: '荒れた街道と関・昼',
        ambient: '地方豪族と正規軍が睨み合う渡河の宿。逃げてきた都の町人が、軒下で静かに湯呑みを握っている。',
        lines: [
          { speaker: '町人', text: '法師様を悪く言うもんじゃないよ。疫病の娘も、あの方が袖を一振りしたら静かになったんだ。' },
          { speaker: '源太', text: 'へえ、じゃあ本当にありがたい坊さんだったのか。' },
          { speaker: '町人', text: '……ああ。ただな。それきり娘は、腹が減っても泣かなくなってな。笑うばかりで飯を食わねえんだ。' },
        ],
        actions: [
          { id: 'battle', kind: 'battle', label: '⚔️ 本隊の合戦に参戦する', sub: '任意・武功大', flags: { foughtKaido: true }, clues: ['monk_rumor'], unlockNode: 'kaji' },
          { id: 'gate_infiltration', kind: 'puzzle', label: '関に忍び込む', sub: '戸を開け、命令書を探す', flags: { gateInfiltrated: true }, clues: ['monk_rumor'], unlockNode: 'kaji', merit: 45,
            resultLines: [{ speaker: '主人公', text: '「官営鍛冶へ鉄を送れ」。兵の割符と同じ印がある。確かめに行こう。' }] },
          { id: 'ask_lord', kind: 'story', label: '地方領主に話を聞く', sub: '非戦闘・豪族の証言を得る', flags: { sidedLord: true }, clues: ['monk_rumor', 'lords_truth'], unlockNode: 'kaji', merit: 55,
            resultLines: [
              { speaker: '藤堂 厳', text: '都の連中はもう人じゃない。嘆くことも怒ることも捨てた――か。' },
              { speaker: '主人公', text: '白衣の法師……。官営の鍛冶場なら、何か知っているはずだ。' },
            ] },
          { id: 'detour', kind: 'story', label: '脇道の渡し舟で抜ける', sub: '非戦闘・安全に先へ', clues: ['monk_rumor'], unlockNode: 'kaji', merit: 30,
            resultLines: [
              { speaker: '小夜', text: '正面からぶつかる必要はない。霧が出る前に渡りきろう。' },
            ] },
        ],
      };
    }
    return {
      title: '街道の古戦場・夜',
      ambient: '昼の喧騒が嘘のように消えた河原。鎧を脱いで座り込む虚ろな兵と、その傍らで泣く小さな妖魔の姿が見える。',
      lines: [
        { speaker: '白川 澪', text: '……見てください。あの兵、槍も手放して空を見ています。' },
        { speaker: '小夜', text: '隣にいる妖魔……あれ、襲ってこない。人の声で泣いてる。' },
      ],
      actions: [
        { id: 'battle', kind: 'battle', label: '⚔️ 夜の妖魔群と戦う（任意）', sub: '妖魔・霊障ブレイクの好機', clues: ['crying_yokai', 'monk_rumor'], unlockNode: 'kaji' },
        { id: 'observe', kind: 'story', label: '隠れて見届け、夜に抜ける', sub: '非戦闘・昼夜の真相へ一歩', clues: ['crying_yokai', 'monk_rumor'], unlockNode: 'kaji', merit: 55,
          resultLines: [
            { speaker: '白川 澪', text: '……昼の兵と夜の妖魔。同じ人間の「器」と「中身」なのかもしれません。' },
          ] },
      ],
    };
  }

  if (nodeId === 'kaji') {
    if (flags.burnedFurnace || flags.furnacePurified) {
      const ashes = Boolean(flags.burnedFurnace);
      const testimony = ashes && isNight && !flags.mioConfessed;
      return {
        title: ashes ? '官営鍛冶の焼け跡' : '鎮まった鍛冶場',
        ambient: ashes
          ? '崩れた梁の下に冷えた灰が積もる。炉も鉄鈴の図面も、もうここにはない。'
          : '戸口に小さな湯気が上がる。昨夜まで槌を打ち続けた職人が、今は自分の手で粥をすくっている。',
        lines: ashes
          ? [{ speaker: '白川 澪', text: '炉の声はもう聞けません。……お話しできるのは、私がこの目で見たことだけ。' }]
          : [{ speaker: '古参鍛冶', text: '……ああ、鉄の鳴りが戻った。ありがとな。今日は皆に、あったかい粥を炊いてやれる。' }],
        actions: [
          ...(testimony ? [{ id: 'hear_mio', kind: 'story', label: '廃寺で澪の話を聞く', sub: '焼け残った軒下で耳を傾ける',
            flags: { mioConfessed: true }, clues: ['mio_confession'], merit: 25,
            resultLines: [{ speaker: '白川 澪', text: '白衣の方がお通りになる夜だけ、陰陽寮の番犬が土に腹をつけ、一声も吠えなかったのです。' }] }] : []),
          { id: 'battle', kind: 'battle', label: isNight ? '⚔️ 廃寺に残る妖魔を払う' : '⚔️ 街道に残る護衛と戦う', sub: '羅生門への道を守る', unlockNode: 'rashomon' },
          { id: 'pass', kind: 'story', label: '羅生門へ向かう', sub: '京の南門を目指す', unlockNode: 'rashomon' },
        ],
      };
    }
    if (!isNight) {
      return {
        title: '官営の鍛冶場・昼',
        ambient: '無言の職人たちが、同じ拍子で刀と小さな鈴を打ち続けている。誰も目を合わせない。',
        lines: [
          { speaker: '古参鍛冶', text: '……何も考えずに済む。苦しくないんだ。だからお前たちも、邪魔をするな。' },
          { speaker: '藤堂 厳', text: '目が死んでいるな。……焼き払えば補給は止まるが、手がかりも灰になるぞ。' },
        ],
        actions: [
          { id: 'battle', kind: 'battle', label: '⚔️ 護衛部隊を破る（任意）', sub: '正面戦・武功大', unlockNode: 'rashomon' },
          { id: 'burn', kind: 'story', label: '炉を武力で焼き払う', sub: '覇道寄り・兵装供給を断つ', flags: { burnedFurnace: true }, unlockNode: 'rashomon', merit: 70,
            resultLines: [
              { speaker: '藤堂 厳', text: '冷酷だが、戦の理屈ではある。……行くぞ、羅生門へ。' },
              { speaker: '白川 澪', text: '……大切な証言が灰にならなければいいのですが。' },
            ] },
          { id: 'pass', kind: 'story', label: '壊さず去り、夜に再訪する', sub: '非戦闘・羅生門へも進行可', unlockNode: 'rashomon', merit: 25 },
        ],
      };
    }
    return {
      title: '廃寺と鍛冶の炉・夜',
      ambient: '夜の炉へ無数の妖魔が群がり、昔の名や家の場所を呟いている。白川澪が深く息を吸い込んだ。',
      lines: [
        { speaker: '白川 澪', text: '……大陰陽頭様は、あの方の言葉に一度も逆らいませんでした。民のためだと、本気で信じておられたのです。' },
        { speaker: '藤堂 厳', text: 'お前はその法師の顔を見たのか。' },
        { speaker: '白川 澪', text: '御簾越しに、一度だけ。あの方が通られた夜だけ、番犬が一匹も吠えず、土に腹を擦りつけて震えていました。' },
      ],
      actions: [
        { id: 'purify', kind: 'story', label: '法力で炉の瘴気を払う', sub: '真相へ到達・澪と職人の証言', flags: { furnacePurified: true, mioConfessed: true }, clues: ['furnace_truth', 'mio_confession'], unlockNode: 'rashomon', merit: 75,
          resultLines: [
            { speaker: '古参鍛冶', text: '……あのお方は一度も炉へ寄らなんだ。軒の陰から図面だけ寄越した。「鉄は鳴るもんだ」と親父は言って逃げた。' },
            { speaker: '主人公', text: '――やっぱり、黒幕は白衣の客僧だ。羅生門の下へ行く。' },
          ] },
        { id: 'battle', kind: 'battle', label: '⚔️ 廃寺の怨霊と戦う（任意）', sub: '法力主体で突破', flags: { mioConfessed: true }, clues: ['mio_confession', 'furnace_truth'], unlockNode: 'rashomon' },
      ],
    };
  }

  if (nodeId === 'rashomon') {
    if (!isNight) {
      return {
        title: '羅生門・昼',
        ambient: '朱の剥げた巨大な南門。その向こうに、塵ひとつ落ちぬ不気味な朱雀大路が延びている。',
        lines: [
          { speaker: '源太', text: '……嘘だろ。ここが、京か？' },
          { speaker: '藤堂 厳', text: '道に塵ひとつ落ちておらん。飢えた乞食も、怒鳴り合う商人もおらん。気味が悪いな。' },
          { speaker: '通行人', text: '――よいお日和でございますこと。' },
          { speaker: '主人公', text: 'あんた、門の外で戦が起きてるんだぞ。聞こえなかったのか。' },
          { speaker: '通行人', text: 'さあ。……よいお日和でございますこと。' },
        ],
        actions: [
          { id: 'battle', kind: 'battle', label: '⚔️ 正規軍本隊を正面突破', sub: '任意・大合戦', unlockNode: 'oborokyo' },
          { id: 'waterway', kind: 'story', label: '水路・裏門から京へ入る', sub: '非戦闘・大内裏へ潜入', flags: { usedWaterway: true }, unlockNode: 'oborokyo', merit: 55,
            resultLines: [
              { speaker: '小夜', text: '門番の書き付けを見つけた。大術の契りは大内裏の御簾の下にある。' },
            ] },
        ],
      };
    }
    return {
      title: '羅生門・夜（百鬼の門）',
      ambient: '朱塗りの軒下を、無数の異形が列をなして歩いている。その中から赤子の泣き声や誰かを呼ぶ声が混じる。',
      lines: [
        { speaker: '白川 澪', text: '息を潜めて。昼の都人たちは、もう家の中から出てきません。' },
        { speaker: '小夜', text: '大通りの向こう、灯りじゃない。……全部、鬼火だ。' },
        { speaker: '藤堂 厳', text: '昼の兵どもは、どこへ消えた。' },
        { speaker: '白川 澪', text: '……空の鎧のまま、門の脇に立っています。抜かれた中身が、いま目の前を歩いているのです。' },
      ],
      actions: [
        { id: 'battle', kind: 'battle', label: '⚔️ 百鬼を払い突破する（任意）', sub: '血肉鬼は武、亡霊は法力しか効かない', unlockNode: 'oborokyo' },
        { id: 'slip_night', kind: 'story', label: '霧に紛れて大内裏へ向かう', sub: '非戦闘・真相の核心へ', unlockNode: 'oborokyo', merit: 50 },
      ],
    };
  }

  // oborokyo (finale)
  const clueCount = st.clues.length;
  const knownMastermind = clueCount >= 5 || (flags.furnacePurified && flags.mioConfessed);
  return {
    title: isNight ? '朧京・大内裏（夜）' : '朧京・大内裏（昼）',
    ambient: knownMastermind
      ? '御簾の奥に、火を嫌う白衣の客僧――玉響が静かに佇んでいる。周囲の空気は甘く腐った香と冷たい瘴気に満ちていた。'
      : '静まり返った大内裏。誰が糸を引いているのか全貌は見えぬまま、ただ異様な大妖の気配だけが迫っている。',
    lines: knownMastermind
      ? [
          { speaker: '白衣の客僧', text: 'よくぞここまで参られましたな、鍛冶の子よ。' },
          { speaker: '白衣の客僧', text: '怒りも、恨みも、飢えの涙も。私が預かれば、都は二度と乱れませぬ。' },
          { speaker: '主人公', text: '……鉄は鳴るもんだ。黙らせたまま生かすなんて、生きちゃいない。' },
        ]
      : [
          { speaker: '藤堂 厳', text: '……御簾の向こうに、とてつもない気配がある。' },
          { speaker: '白川 澪', text: 'ここで決める時です。戦うか、それとも引き返して里を守るか――。' },
        ],
    actions: [
      { id: 'final_battle', kind: 'battle', label: '⚔️ 大内裏の決戦に挑む', sub: '奥の将の護りは、技を極めた者の一撃でしか崩せない', isFinal: true },
      ...(knownMastermind
        ? [
            { id: 'end_break', kind: 'ending', stance: 'break', label: '鳴らぬ鈴に楔を打つ', sub: '集めた真相で「無心の鎮め」を解く' },
            { id: 'end_quiet', kind: 'ending', stance: 'quiet', label: '鈴を取り、新たな鎮めを結ぶ', sub: '殺戮なき鎮めを自らの手で継ぐ' },
          ]
        : []),
      ...(st.mainVictories.includes('oborokyo') ? [
        { id: 'end_iron', kind: 'ending', stance: 'iron', label: '剣を掲げ、朝廷に幕を引く', sub: '御簾を上げ、己の裁きを示す' },
      ] : []),
      { id: 'end_withdraw', kind: 'ending', stance: 'withdraw', label: '仲間と桂里へ引き返す', sub: '都を背に、里の守りにつく' },
    ],
  };
}
