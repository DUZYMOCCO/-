// ゲーム一覧（ハブ用メタデータのみ）。ゲームを追加するときだけ編集する。
// ゲーム本体は起動時に動的 import される（モジュールの ?v= キャッシュバスターは各ゲームのフォルダ内で管理）。
// 入口モジュールは default export で { init(container, onBackToHub), prepare?() } を返すこと。
export const sections = [
  { id: 'main', label: 'IRON SQUAD · 雑兵立身出世録' },
  { id: 'strategy', label: 'リアルタイム部隊シミュレーション（試作）' },
  { id: 'sandbox', label: 'オープンワールド（3D試作）' },
  { id: 'casual', label: 'カジュアル・パズル' },
  { id: 'action', label: 'アクション' },
  { id: 'kids', label: 'こどもの ゲーム' },
];

export const games = [
  {
    id: 'iron-harbor', section: 'sandbox', title: 'メタルタンク', subtitle: '戦車で探索するオープンワールド（3D試作）',
    icon: '⚙️', color: '#bc884c',
    description: '戦車で荒野を巡り、集めた素材を持ち帰ろう。廃墟の地下に隠れた町、ロカへ。',
    launchUrl: './iron-harbor/?v=20261229.03',
  },
  {
    id: 'tokorozawa-drive', section: 'sandbox', title: '所沢ドライブシミュレータ 3D', subtitle: '実地形5mメッシュ・所沢市全域ドライブ＆空散歩',
    icon: '🚗', color: '#0ea5e9',
    description: '国土地理院5m実地形（PNG標高タイル）で所沢市の坂道や起伏をそのままドライブ！西武球場前の急坂・美原町・東所沢・鉄道・破壊＆復元に対応。',
    load: () => import('../../tokorozawa-drive/js/index.js'),
  },
  {
    id: 'iron-journey', section: 'main', title: 'IRON SQUAD 3D', subtitle: '遠い旅路',
    icon: '🏔️', color: '#edbf72',
    description: '朝霧の湖から雪の峠へ。30人の旅団を見守り、倒れた仲間を救おう。魔王を倒したあとも旅は続く。',
    load: () => import('../../iron-journey/js/index.js?v=1'),
  },
  {
    id: 'oboro-risshi', section: 'action', title: '朧京立志伝', subtitle: '平安百鬼・2.5D見下ろし立身アクション',
    icon: '⛩️', color: '#dc2626',
    description: '名もなき新兵から始まり、同期たちと戦場を駆けて出世せよ。人間同士の合戦に妖魔が混じり始める中、武力と法力の両方を修め「武法合一」で百鬼夜行を討ち払え！',
    load: () => import('../../oboro-risshi/js/index.js'),
  },
  {
    id: 'zombie-rogue', section: 'action', title: 'ポストアポカリプスウォーク', subtitle: 'オープンワールド・サバイバルTPS',
    icon: '🚁', color: '#ed9f45',
    description: '同じ街を歩いて物資を探し、拠点を築いて群れを迎え撃つ。次にどこへ向かうかは自分で決めよう。',
    load: () => import('../../zombie-rogue/js/index.js'),
  },
  {
    id: 'iron-squad', section: 'main', title: 'IRON SQUAD', subtitle: '雑兵立身出世録',
    icon: '🛡️', color: '#ffaa00',
    description: '自律行動する部隊と共に生き残れ！部隊と離れると危険だがソロ冒険も自由。伍長・隊長へ出世して初めて指揮権を掴み取れ。',
    load: () => import('../../iron-squad/js/index.js'),
  },
  {
    id: 'muscle-detective', section: 'sandbox', title: '筋肉探偵', subtitle: 'プロレス技で事件を解決（3D試作）',
    icon: '💪', color: '#2563eb',
    description: '探偵事務所前のファイトサークルで、柔らかい投げ技と頭打ちラグドールを3Dで触れる試作版。街中／リング切替、スロー再生、カメラ視点切替に対応。',
    load: () => import('../../muscle-detective/js/index.js'),
  },
  {
    id: 'color-ants', section: 'casual', title: 'カラー・アント', subtitle: '色をたべつくす、わらわらあり軍団！',
    icon: '🐜', color: '#f59e0b',
    description: '同じ色のアリがカラフルな絵をガリガリ食べつくす！タップで超加速、軍団を強化して全ピクセルを完食しよう！',
    load: () => import('../../color-ants/js/index.js'),
  },
  {
    id: 'sudoku', section: 'casual', title: 'シンプル数独', subtitle: '電車で片手・4段階の本格パズル',
    icon: '🔢', color: '#4f46e5',
    description: 'やさしい〜エキスパートの4段階。メモ・もどす・ヒント・ダークモード・途中自動保存に対応。',
    load: () => import('../../sudoku/js/index.js'),
  },
  {
    id: 'elevator-50f', section: 'casual', title: '50Fエレベーター', subtitle: '人間だけを乗せて1階へ',
    icon: '🛗', color: '#dc2626',
    description: '開いた扉の先を見極め、「閉」ボタン1つで化け物や擬態を締め出そう。1プレイ約1分。',
    load: () => import('../../elevator-50f/js/index.js'),
  },
  {
    id: 'midnight-school', section: 'casual', title: '真夜中の校舎', subtitle: '懐中電灯と隠れんぼ・短編脱出ホラー',
    icon: '🔦', color: '#991b1b',
    description: '暗い校舎を懐中電灯で照らし、カギ3つで脱出。足音がしたらロッカーに隠れて光を消せ。',
    load: () => import('../../midnight-school/js/index.js'),
  },
  {
    id: 'midnight-konbini', section: 'casual', title: '深夜コンビニ・四番街店', subtitle: '怪異を見抜く深夜レジ運営ホラー',
    icon: '🏪', color: '#0f766e',
    description: '人間のお客様にだけ売り、怪異はお断り。毎時間の申し送り・防犯カメラ・裏口を見張り、売上で店を強化しよう。',
    load: () => import('../../midnight-konbini/js/index.js'),
  },
  {
    id: 'konbini-3d', section: 'casual', title: '僕、アルバイトォォ！3D', subtitle: '3Dコンビニ防衛＆迷惑客ブッ飛ばしバイト',
    icon: '🥊', color: '#ea580c',
    description: '3Dで本格建築したコンビニでワンオペバイト！普通にレジ打ちしつつ、冷蔵庫ダイバーや店内スモーカーなど迷惑客をぶん殴って吹っ飛ばせ！',
    load: () => import('../../konbini-3d/js/index.js'),
  },
  {
    id: 'dada-survivor', section: 'kids', title: 'ダダサバイバーもどき', subtitle: 'ゆびで うごいて いきのこれ！',
    icon: '🐱', color: '#22c55e',
    description: 'こうげきは じどう！ 5つの ステージで ボスを たおして、たからばこの そうびで つよくなろう！',
    load: () => import('../../dada-survivor/js/index.js'),
  },
  {
    id: 'math-runner', section: 'kids', title: 'さんすうシューター', subtitle: 'けいさんして たまを ふやせ！',
    icon: '🎯', color: '#3b82f6',
    description: '青いゲートを通って足し算・かけ算で弾を大量増殖！立ちはだかるブロックや巨大ウォールを粉砕しよう！',
    load: () => import('../../math-runner/js/index.js'),
  },
  {
    id: 'zombie-tps', section: 'kids', title: 'ゾンビストライク', subtitle: 'ゾンビを うって まちを まもれ！',
    icon: '🧟', color: '#4caf50',
    description: 'アサルトライフルで ゾンビを うて！ ロケットで まとめて ふっとばせ！ まわって ズダダダ！の ミニガンも あるよ。まち・ショッピングモール・ぐんの きち・びょういん・もりの キャンプじょう・みなと・やねの まち・はいきょの ビル の 8つの ひろい マップ。やねの うえや ビルの なかは かいだんや はしごで のぼれるよ。たてを もった ゾンビ・ふくらむ ゾンビ・さけぶ ゾンビ など 12しゅるいの ゾンビが でるよ。ウェーブごとに くらい ゆうぐれ・ゆうやけ・よると かわり、3ウェーブごとに ボスが くるよ。おそわれてる おじさんを たすけると ふくが もらえる！ ゾンビが おとす そうび（ヘルメット・ベスト・くつ・うでわ）で つよく なろう（いちばん つよいのを じどうで そうび できる）。',
    load: () => import('../../zombie-tps/js/index.js'),
  },
  {
    id: 'side-action', section: 'kids', title: 'ガンキック ヒーローズ', subtitle: 'やみを けちらせ！ キックと じゅうで すすめ',
    icon: '🥋', color: '#5a1a1a',
    description: 'よこに すすむ アクション！ はしって ジャンプ、とびげり・かいてんげり・アッパーで コンボを つなげよう。ハンドガン・サブマシンガン・ライフル・ショットガン・バズーカ・ミニガン・ビームブラスターを ひろって うちまくれ！ コンバットスーツの なかま アオと モモも いっしょに たたかうよ。まっくらで こわ〜い ステージと だんだん あかるくなる ステージ、ぜんぶで 18の ステージ（けんきゅうじょ・おやしき・あめの まち・ちかてつ・あかい とう・びょういん・きち・きりの もり・こうじょう・はし・ふね・ゆきやま・むしの す・ひこうじょう・さいごの けんきゅうじょ・いせきの どうくつ・よあけの こうや・とびらの そうこ）。ふつうの ゾンビ・けいびいん ゾンビ・ぐんじん ゾンビ・へんいした ゾンビ、かべから はいでる かげや でっかい ボスたちを たおせ！ あたらしい ステージ17「よあけの こうや」は まっくらな よるから すすむほど あさやけ→あおぞらへ！ すなから でてくる さそりや ボス「よあけの おおさそり」を たおせ！ あたらしい ステージ18「とびらの そうこ」は ドアや シャッターが バーン！と ひらいて スーツの てきが 200にん いじょう どんどん でてくる！ ショットガンと けりの ドミノで まとめて やっつけろ！ ズームも えらべるよ。',
    load: () => import('../../side-action/js/index.js'),
  },
  {
    id: 'abyss-depth-lab', section: 'action', title: 'ABYSS DIVE', subtitle: '深淵潜航 ─ 多層2D深海と巨大生物',
    icon: '🌊', color: '#0ea5a8',
    description: '',
    load: () => import('../../abyss-depth-lab/js/index.js'),
  },
];
export function getGameById(id) { return games.find(game => game.id === id); }
