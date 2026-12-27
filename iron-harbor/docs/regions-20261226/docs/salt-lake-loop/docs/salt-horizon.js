// 非公開・ローカル比較「流星の塩湖（岸なし4.5km = B）・水平線の手がかり」。
// ?salt-horizon=1 のときだけ、B の夜の水面シェーダ（既存 mirror.material の
// fragmentShader）に小さな関数を 1 つ足し、既存の nBandWater の直後で呼ぶ。
// 空ドーム・星・流星・車体・走行・地形・描画パスは変えない。
//
// - 対象は B（salt-wide=1 かつ salt-from=ground の子画面）だけ。他のシーン、
//   既定の起動、地図の遠征先、B の昼・四空・?night=before では何もしない。
// - 星雲の明暗（nDens / nAxis / nWidth / nLane / nGate の既存値）を手がかりに、
//   地平近くの反射側だけをわずかに深い青へ寄せ、星雲の輪郭を反射側で少しずらした
//   差（edge）を淡い青銀でなぞる。地平から離れるほど滑らかに消え、星雲の暗い
//   隙間では 0 になるので、画面を横切る「べたな水平線」にはならない。
// - 追加するのは GLSL の関数と 1 行の呼び出しだけ。新しい uniform / sampler /
//   テクスチャ / 画像 / マテリアル / メッシュ / 描画パス / 水平線の板は作らない。
// - スイッチが無いときは extend も apply も呼ばれず、シェーダ文字列は既存と同一。
import {saltNightDensity, saltNightAxis, saltNightWidth, saltNightLane} from './salt-night-panorama.js';

export const SALT_HORIZON_PARAM = 'salt-horizon';
export const SALT_HORIZON_VALUE = '1';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const f4 = x => {
  const s = Number(x).toFixed(4);
  return s === '-0.0000' ? '0.0000' : s;
};
const v3 = c => `vec3(${f4(c[0])},${f4(c[1])},${f4(c[2])})`;

// 値は下の GLSL リテラルと一致させる（Node 検査で照合）。
export const SALT_HORIZON_ART = Object.freeze({
  zoneWidth: 0.14,             // rad。地平近くの反射だけに効く滑らかな幅（約8度）
  bandShift: 0.016,            // rad。反射側で星雲の輪郭をずらす最大量（約0.9度）
  colorMix: 0.22,              // 星雲が明るい所・地平直下での最大の色の寄せ量
  rimMix: 0.14,                // 星雲の明暗差（輪郭）をなぞる最大の淡い色
  tone: Object.freeze([0.045, 0.060, 0.155]),   // 反射側の深い青（空の星雲よりわずかに沈める）
  rimTone: Object.freeze([0.48, 0.60, 0.92]),   // 輪郭の淡い青銀
});

export const SALT_HORIZON = Object.freeze({
  id: 'salt-horizon-reflection',
  param: SALT_HORIZON_PARAM,
  value: SALT_HORIZON_VALUE,
  base: 'salt-wide-4500（B: 岸なし4.5km）のみ',
  render: Object.freeze({
    waterShaderOnly: true,
    skyShaderUntouched: true,
    addedShaderFunctions: 1,
    addedShaderCalls: 1,
    newPasses: 0,
    newUniforms: 0,
    newSamplers: 0,
    newTextures: 0,
    newImages: 0,
    newMaterials: 0,
    newMeshes: 0,
    horizonLineGeometry: false,
    shoreGeometry: false,
  }),
});

function queryValue(search, key) {
  if (typeof search !== 'string') return null;
  try {
    return new URLSearchParams(search).get(key);
  } catch {
    return null;
  }
}

// 既定は無効。値が完全に '1' のときだけ有効（'0' / 'true' / '11' / 無しは無効）。
export function isSaltHorizonOptIn(search) {
  return queryValue(search, SALT_HORIZON_PARAM) === SALT_HORIZON_VALUE;
}

// B の子画面だけで有効かどうかの判定。スイッチなし・B 以外・昼・?night=before は
// 無効のまま（before の水シェーダには星雲の関数が無い）。
export function resolveSaltHorizon(search, wide, plan = null) {
  if (!isSaltHorizonOptIn(search)) {
    return Object.freeze({switchOn: false, requested: false, active: false, reason: 'no-switch'});
  }
  if (wide !== true) {
    return Object.freeze({switchOn: true, requested: false, active: false, reason: 'not-wide-b'});
  }
  if (plan?.kind !== 'night') {
    return Object.freeze({switchOn: true, requested: true, active: false, reason: 'not-night'});
  }
  if (plan?.nightVariant === 'before') {
    return Object.freeze({switchOn: true, requested: true, active: false, reason: 'night-before-no-nebula'});
  }
  return Object.freeze({switchOn: true, requested: true, active: true, reason: 'night-nebula'});
}

// ---- GLSL と双子の純関数 -------------------------------------------------------
// 既存 NIGHT_GLSL の星雲の明暗（帯の中心からのずれ・幅・濃さ・暗い筋）をそのまま使う。
// nBandWater と同じ式だが、細波（rip）と雲の覆いは足さず、星雲そのものの明暗だけを見る。
export function saltHorizonNebula(az, el, w = saltNightWidth(az), dens = saltNightDensity(az)) {
  const s = el - saltNightAxis(az);
  const env = Math.exp(-(s / w) * (s / w));
  const lane = saltNightLane(az, s, w);
  return clamp01(env * (0.16 + 0.84 * Math.min(dens, 1)) * (1 - 0.86 * lane));
}

// 1 点の反射に対する地平の手がかり。GLSL の sHorizonWater と同じ式・同じ定数。
export function saltHorizonReflection({az = 0, el = 0, gate = 1} = {}) {
  const H = SALT_HORIZON_ART;
  const w = saltNightWidth(az), dens = saltNightDensity(az);
  const neb = saltHorizonNebula(az, el, w, dens) * gate;
  const hz = Math.exp(-(el / H.zoneWidth) * (el / H.zoneWidth));
  const elShift = el + H.bandShift * hz;
  const nebShift = saltHorizonNebula(az, elShift, w, dens) * gate;
  const edge = Math.abs(nebShift - neb);
  const colorAmt = clamp01(neb * hz * H.colorMix);
  const rimAmt = edge * hz * H.rimMix;
  return Object.freeze({
    az, el, gate, w, dens, neb, hz, elShift, nebShift, edge, colorAmt, rimAmt,
    zoneWidth: H.zoneWidth, bandShift: H.bandShift, colorMix: H.colorMix, rimMix: H.rimMix,
    tone: H.tone, rimTone: H.rimTone,
  });
}

// 既存 NIGHT_GLSL の後ろに一度だけ足す関数。uniform / sampler / texture / 反復は持たない。
export const SALT_HORIZON_GLSL = `
// 水平線の手がかり：星雲の明暗を手がかりに、既存の水面シェーダ内で反射側の色と輪郭だけをわずかに変える。
// 空には当てない。地平から離れるほど滑らかに消え、星雲の暗い隙間では 0 になる。
float sHorizonNebula(float az,float el,float w,float dens){
  float s=el-nAxis(az);
  float env=exp(-(s/w)*(s/w));
  float lane=nLane(az,s,w);
  return clamp(env*(.16+.84*min(dens,1.))*(1.-.86*lane),0.,1.);
}
void sHorizonWater(inout vec3 col,vec3 dir){
  float el=asin(clamp(dir.y,-1.,1.)),az=atan(dir.z,dir.x);
  float w=nWidth(az),dens=nDens(az);
  float gate=nGate(daylight,thermal,deepNight,1.);
  float neb=sHorizonNebula(az,el,w,dens)*gate;
  float hz=exp(-(el/${f4(SALT_HORIZON_ART.zoneWidth)})*(el/${f4(SALT_HORIZON_ART.zoneWidth)}));
  float nebNext=sHorizonNebula(az,el+${f4(SALT_HORIZON_ART.bandShift)}*hz,w,dens)*gate;
  float edge=abs(nebNext-neb);
  col=mix(col,${v3(SALT_HORIZON_ART.tone)},clamp(neb*hz*${f4(SALT_HORIZON_ART.colorMix)},0.,1.));
  col+=${v3(SALT_HORIZON_ART.rimTone)}*edge*hz*${f4(SALT_HORIZON_ART.rimMix)};
}
`;

// 既存の水面（mirror）用 fragmentShader だけを受け取り、同じ文字列に 1 関数と 1 呼び出しを足す。
// 必要な既存関数（nBandWater / nAxis / nWidth / nLane / nDens / nGate）が無い場合は例外。
// すでに足済みなら同じ文字列を返す（二重に足さない）。
export function saltHorizonMirrorFragmentSource(source) {
  if (typeof source !== 'string' || source === '') {
    throw new Error('既存の水面シェーダが必要です');
  }
  if (source.includes('void sHorizonWater(')) return source;
  const call = 'nBandWater(c,mirrorDir,wp,dist);';
  const needed = ['void main(){', call, 'float nGate(', 'float nAxis(', 'float nWidth(', 'float nLane(', 'float nDens('];
  for (const token of needed) {
    if (!source.includes(token)) {
      throw new Error(`水平線の手がかりを足せない水面シェーダです（${token} がありません）`);
    }
  }
  const withFunction = source.replace('void main(){', `${SALT_HORIZON_GLSL}\nvoid main(){`);
  // nBandWater の直後（流星がある場合は流星の加算より前）で呼ぶ。星空・流星は変えない。
  return withFunction.replace(call, `${call}\n  sHorizonWater(c,mirrorDir);`);
}

// 既存の mirror.material の fragmentShader だけを差し替える。空・uniform・材質・メッシュは
// 触らない。戻り値は比較と記録用の小さな情報。
export function applySaltHorizonToMirror(mirror, options = {}) {
  const material = mirror?.material;
  if (!material || typeof material.fragmentShader !== 'string') {
    throw new Error('既存の水面マテリアルが見つかりません');
  }
  const before = material.fragmentShader;
  const next = saltHorizonMirrorFragmentSource(before);
  const changed = next !== before;
  if (changed) {
    material.fragmentShader = next;
    material.needsUpdate = true;
  }
  return Object.freeze({
    applied: changed,
    idempotent: !changed,
    waterShaderOnly: true,
    skyShaderTouched: false,
    newPasses: 0,
    newUniforms: 0,
    newTextures: 0,
    newMaterials: 0,
    variant: options.variant ?? null,
    sourceBefore: before.length,
    sourceAfter: next.length,
    addedChars: next.length - before.length,
  });
}

// 子画面内の空切替リンク（#salt-meteor-skies）に salt-horizon=1 を保つ。行き先・data-sky・
// 既存のクエリは変えず、既に =1 があるリンクは触らない。
export function withSaltHorizonParam(href) {
  if (typeof href !== 'string' || href === '') return href;
  const hashAt = href.indexOf('#');
  const base = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const hash = hashAt >= 0 ? href.slice(hashAt) : '';
  if (new RegExp(`(?:^|[?&])${SALT_HORIZON_PARAM}=1(?:&|$)`).test(base)) return href;
  return `${base}${base.includes('?') ? '&' : '?'}${SALT_HORIZON_PARAM}=${SALT_HORIZON_VALUE}${hash}`;
}

export function preserveSaltHorizonSkyLinks(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let changed = 0;
  for (const link of root.querySelectorAll('a[data-sky]')) {
    const href = link?.getAttribute?.('href');
    if (!href) continue;
    const next = withSaltHorizonParam(href);
    if (next !== href) {
      link.setAttribute('href', next);
      changed++;
    }
  }
  return changed;
}
