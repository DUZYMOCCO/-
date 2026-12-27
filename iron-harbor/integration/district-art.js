// 遠征先サムネイル（#district-map）の素材表。docs/district-thumbnails の候補を
// 統合候補の実際の地図タイルへ結線するために integration/ へ移したもの。
//
// 方針:
//  - 新しい美術は足さない。既存の風景画像と既存の地図アイコン(SVG)だけを使う。
//  - 選択・到着・フォーカス復帰（districts.js の既存処理）には触れず、タイルの
//    画像と表示指定だけを当てる。
//  - 塩湖は夜の一枚絵（painted-night-sky.webp）をタイルに使わず、既存の塩工房
//    アイコン tide.svg（水面・塩屋・星印）を既存の昼の空に置く。水鏡と星の印象を
//    残しつつ、32×31 で判別できる明るさを確保する。
//  - パスは integration/districts.js の DISTRICTS と同じく docs/regions-20261226/
//    からの相対。

// 既存の配色だけを使う（harbor.css の #f5ede1 / #f7bc78 / #302a2b、
// および salt-meteor-lookout.html の a[data-sky="day"] と同じ昼の空）。
export const DISTRICT_ART_COLORS = Object.freeze({
  cream: '#f5ede1',       // harbor.css #district-map button の文字色（昼の紙色）
  ember: '#f7bc78',       // harbor.css の focus 色（工房の昼光）
  button: '#302a2b',      // harbor.css #district-map button の地色
  daySky: 'radial-gradient(circle at 34% 28%,#d6e7ec,#7ba0b4 72%)', // 塩湖試遊の既存「昼の空」
  emberDay: 'radial-gradient(circle at 34% 28%,#f5ede1,#f7bc78 85%)', // 既存2色の昼光グラデ
});

const art = (src, {fit = 'contain', position = '50% 50%', filter = 'none', background = DISTRICT_ART_COLORS.cream} = {}) =>
  Object.freeze({src, fit, position, filter, background});

const entry = (primary, fallback) => Object.freeze({primary, fallback});

export const DISTRICT_ART = Object.freeze({
  // ミナト: 港のクレーン（既存アイコン relay.svg）を昼の紙色に。
  minato: entry(
    art('03_field/assets/relay.svg'),
    art('03_field/assets/stockyard.svg'),
  ),
  // 流星の塩湖: 水面・塩工房・回る星印の既存アイコン tide.svg を、既存の「昼の空」に置く。
  // painted-night-sky.webp は本編（星空・流星・水鏡）に残し、サムネイルには使わない。
  salt: entry(
    art('03_field/assets/tide.svg', {background: DISTRICT_ART_COLORS.daySky}),
    art('03_field/assets/steam.svg', {background: DISTRICT_ART_COLORS.daySky}),
  ),
  // 工房: 模様（歯車）と煙突のある既存アイコン furonokubo.svg（再生工房の絵）を昼光に。
  // 車の描画（crew-cart-*）は工房のサムネイルから外し、車庫だけが車を持つ。
  workshop: entry(
    art('03_field/assets/furonokubo.svg', {background: DISTRICT_ART_COLORS.emberDay}),
    art('03_field/assets/timber.svg', {background: DISTRICT_ART_COLORS.emberDay}),
  ),
  // 車庫: 既存の車両描画 crew-cart-patch.webp を主役に寄せて(cover)明るさを昼側へ。
  // 中央の車体に合わせたトリミングなので 32×31 でも車の形と灯火が残る。
  garage: entry(
    art('02_workshop/crew-cart-patch.webp', {fit: 'cover', filter: 'brightness(3.0) contrast(1.18)', background: DISTRICT_ART_COLORS.button}),
    art('02_workshop/crew-cart-bare.webp', {fit: 'cover', filter: 'brightness(3.4) contrast(1.22)', background: DISTRICT_ART_COLORS.button}),
  ),
  // 葉の海: 既存の見た目を維持（金色の落葉）。読み込み不能時は既存の紅葉面へ。
  leaves: entry(
    art('leaves/docs/leaf-ocean-material/ginkgo-bed.webp', {fit: 'cover', background: DISTRICT_ART_COLORS.button}),
    art('leaves/docs/leaf-ocean-material/maple-bed.webp', {fit: 'cover', background: DISTRICT_ART_COLORS.button}),
  ),
  // 瓦礫の海: 既存の見た目を維持（瓦礫の面）。読み込み不能時は既存の塔アイコンへ。
  rubble: entry(
    art('rubble/private-rubble-r180/rubble-sea-bed.webp', {fit: 'cover', background: DISTRICT_ART_COLORS.button}),
    art('03_field/assets/tower.svg'),
  ),
});

// integration/ から既存の遠征先ルート（docs/regions-20261226/）を見る。
export const DISTRICT_ART_ROOT = new URL('../docs/regions-20261226/', import.meta.url);

export function districtArtSource(id, step = 0) {
  const candidate = Object.hasOwn(DISTRICT_ART, id) ? DISTRICT_ART[id] : null;
  if (!candidate) return null;
  return step === 0 ? candidate.primary : step === 1 ? candidate.fallback : null;
}

export function districtArtUrl(source, base = DISTRICT_ART_ROOT) {
  return new URL(source.src, base).href;
}

// 画像そのものに載せる表示指定。harbor.css の 32×31 / border-radius:4px は変えない。
export function districtArtStyle(source) {
  return {
    objectFit: source.fit,
    objectPosition: source.position,
    background: source.background,
    filter: source.filter,
  };
}

// 既存の #district-map のボタンへ当てる適用関数。
// 地図の選択・到着（districts.js）には触れず、画像と表示だけを差し替える。
// 読み込み不能時は primary → fallback → 背景のみ（画像を隠す）の順に落とす。
export function installDistrictArt({doc = globalThis.document, root = doc, base = DISTRICT_ART_ROOT} = {}) {
  const nav = root?.querySelector?.('#district-map');
  if (!nav) return 0;
  let applied = 0;
  for (const button of nav.querySelectorAll('button[data-district]')) {
    const id = button.dataset?.district;
    if (!Object.hasOwn(DISTRICT_ART, id)) continue;
    const img = button.querySelector('img');
    if (!img) continue;
    let step = 0;
    const paint = () => {
      const source = districtArtSource(id, step);
      if (!source) {
        img.hidden = true;
        img.dataset.artState = 'unavailable';
        return;
      }
      const style = districtArtStyle(source);
      img.style.objectFit = style.objectFit;
      img.style.objectPosition = style.objectPosition;
      img.style.background = style.background;
      img.style.filter = style.filter;
      img.src = districtArtUrl(source, base);
      img.hidden = false;
      img.dataset.artState = step === 0 ? 'primary' : 'fallback';
    };
    img.alt = '';
    img.setAttribute?.('aria-hidden', 'true');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.onerror = () => {
      if (step >= 2) return;
      step += 1;
      paint();
    };
    paint();
    applied += 1;
  }
  return applied;
}
