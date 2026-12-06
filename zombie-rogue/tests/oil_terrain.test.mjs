// 水彩・ガッシュ背景美術調の地面シェーダー（terrain_mesh.mjs）の回帰テスト。
// 追加ドローコール 0 のまま、のっぺりした緑床が光の抜ける水彩ガッシュ色面へ置き換わり、
// 既存の3層木漏れ日（dappled light）と applyHeightFog が壊れていないことを守る。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mapBuilder } from '../../zombie-tps/js/map.js';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { buildFrontierMap } from '../js/frontier_map.mjs';
import { createTerrainVisuals, OIL_TERRAIN_UNIFORM_DEFAULTS } from '../js/terrain_mesh.mjs';
import { WATER_Y } from '../js/terrain.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_PATH = path.resolve(__dirname, '../js/terrain_mesh.mjs');

const readSource = () => fs.readFileSync(SRC_PATH, 'utf8');

// 実シェーダー（onBeforeCompile 適用後）を取り出す。
// WebGL コンテキスト無しでもシェーダー生成だけは完全に走るので、GLSL の実体を検査できる。
function captureShader(vis) {
  const mesh = vis.meshes.find((m) => m.name === 'Boundary City continuous terrain');
  assert.ok(mesh, 'continuous terrain mesh should exist');
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
  };
  mesh.material.onBeforeCompile(shader, {});
  return { mesh, shader };
}

test('terrain paint mode exposes switchable uniform defaults with WATER_Y alignment', () => {
  const d = OIL_TERRAIN_UNIFORM_DEFAULTS;
  assert.equal(d.uOilMode, 1, 'paint mode must default to on');
  assert.equal(d.uOilWaterY, WATER_Y, 'waterline uniform must match terrain WATER_Y');
  assert.equal(d.uOilWaterY, 0.033);
  assert.equal(d.waterBandHeight, 0.75, 'shoreline blend band should be a soft 0.75m');
  // 幅 × 長さ（長辺 8.0m の大ぶりのウォッシュ、短辺 0.35m の紙肌）
  assert.equal(d.strokeLarge[0], 3.5, `large wash width ${d.strokeLarge[0]}`);
  assert.equal(d.strokeLarge[1], 8.0, `large wash length ${d.strokeLarge[1]}`);
  assert.deepEqual([...d.strokeFine], [0.35, 0.9], 'fine paper grain scale');
  assert.equal(d.strokeLarge[1] / d.strokeLarge[0] >= 2.0, true,
    `large wash must be anisotropic, got ${d.strokeLarge}`);
  assert.equal(d.strokeFine[1] / d.strokeFine[0] >= 2.0, true,
    `fine grain must be anisotropic, got ${d.strokeFine}`);
  assert.ok(d.impastoSteps >= 4 && d.impastoSteps <= 8, `wash steps ${d.impastoSteps}`);
  assert.ok(d.impastoStepMix > 0 && d.impastoStepMix < 0.2,
    `wash step mix must stay gentle, got ${d.impastoStepMix}`);
  assert.ok(Object.isFrozen(d), 'defaults should be frozen so callers cannot mutate shared state');
});

test('fragment shader paints broad smoothstepped watercolour washes plus a faint paper grain', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);
  const { shader } = captureShader(vis);

  const fs_ = shader.fragmentShader;
  assert.ok(shader.uniforms.uOilMode, 'uOilMode uniform must be uploaded');
  assert.ok(shader.uniforms.uOilWaterY, 'uOilWaterY uniform must be uploaded');
  assert.ok(fs_.includes('uniform float uOilMode'));
  assert.ok(fs_.includes('uniform float uOilWaterY'));

  // 大ぶりの水彩ウォッシュ 8.0×3.5m と重ね塗り（3.5〜8.0m の柔らかな色移り）
  assert.ok(fs_.includes('vec2(8.0, 3.5)'), 'large watercolour wash scale should exist');
  assert.ok(fs_.includes('vec2(5.5, 4.0)'), 'second large wash direction should exist');
  assert.ok(fs_.includes('vec2(3.5, 3.5)'), 'third wash scale should exist');
  // 角のない色面＝smoothstep ヘルパー（水彩ウォッシュ）
  assert.ok(fs_.includes('float _oilWash('), 'smoothstep wash helper should exist');
  assert.ok(/smoothstep\(0\.22, 0\.86, _oilStroke\(/.test(fs_),
    'washes must be smoothstep-edged, not hard-cornered blocks');
  // 水彩紙の紙肌（淡い粒）0.90×0.35m
  assert.ok(fs_.includes('vec2(0.90, 0.35)'), 'faint paper grain scale should exist');
  // 方向性＝筆致角をノイズから決める異方性サンプリング
  assert.ok(fs_.includes('float _oilStroke('), 'anisotropic stroke helper should exist');
  assert.ok(fs_.includes('_oilStep('), 'wash plane step helper should exist');
  assert.ok(/local \/ cell/.test(fs_), 'stroke helper should scale into cell space (anisotropy)');
  assert.ok(/floor\(v \* steps\) \/ steps/.test(fs_), 'wash step quantisation should exist');
  // 筆致角は1回だけ評価し、各ウォッシュへ振り分ける（sin の評価回数を抑える）
  assert.equal((fs_.match(/_oilNoise\(owp \* 0\.041\)/g) || []).length, 1,
    'wash angle noise should be evaluated exactly once per pixel');
  // 近景だけ紙肌を足し、遠景ではアライヤシングを避ける
  assert.ok(/smoothstep\(38\.0, 95\.0, camD\)/.test(fs_),
    'paper grain layer should fade out with camera distance');
  // 細かいピクセルダブは抑える＝粒の振幅を小さく保つ
  assert.ok(/base \*= mix\(0\.965, 1\.050, grain\)/.test(fs_),
    'grain must stay a faint paper mottle, not heavy impasto relief');

  vis.dispose();
});

test('fragment shader uses a living watercolour palette and warm sun / clear blue-violet shade', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);
  const fs_ = captureShader(vis).shader.fragmentShader;

  // 若草・セージ・柔らかな黄土・乾いた砂色のガッシュパレット
  for (const name of ['C_MEADOW', 'C_SAGE', 'C_OCHRE', 'C_SAND',
    'C_MOSS', 'C_OLIVE', 'C_RUST', 'C_SLATE']) {
    assert.ok(fs_.includes(name), `${name} palette entry should exist`);
  }
  // リファレンス準拠の明るい水彩ガッシュ色（黒潰れしないリニア値）
  assert.ok(/vec3 C_MEADOW = vec3\(0\.4793, 0\.6038, 0\.1746\)/.test(fs_),
    'meadow green should sit at bright sunlit watercolour');
  assert.ok(/vec3 C_OCHRE\s+= vec3\(0\.7605, 0\.6240, 0\.2705\)/.test(fs_),
    'warm ochre should read as sunlit earth');
  assert.ok(/vec3 C_SAND\s+= vec3\(0\.8632, 0\.7682, 0\.4793\)/.test(fs_),
    'dry sand should stay sunlit, not mud-dark');
  assert.ok(/vec3 C_SUNGLOW = vec3\(1\.0000, 0\.9131, 0\.6038\)/.test(fs_),
    'sun-glow cream should reach near full brightness');
  // 彩度は落としすぎない＝控えめな統一感だけ与える
  assert.ok(/const float desat = 0\.10;/.test(fs_), 'desaturation should stay a gentle 0.10');
  // 温色の日差し × 澄んだ青紫〜ラベンダー藍の影
  assert.ok(fs_.includes('C_SUNGLOW'), 'warm sunlight wash colour should exist');
  assert.ok(/vec3 C_SHADOW = vec3\(0\.28, 0\.36, 0\.56\)/.test(fs_),
    'shadows must shift to clear blue-violet, not muddy black');
  assert.ok(/mix\(base, C_SHADOW, cool \* 0\.40\)/.test(fs_),
    'slopes and hollows should be tinted with the blue-violet shadow');
  assert.ok(/mix\(base, C_SUNGLOW,/.test(fs_), 'sunlit hills should receive a warm wash');
  assert.ok(fs_.includes('C_PRUS'), 'deep blue shadow core should still exist');
  assert.ok(fs_.includes('C_GRASS'), 'dry-grass warm highlight colour should exist');
  assert.ok(/darken|mix\(base, C_PRUS/.test(fs_) || fs_.includes('mix(base, C_PRUS'),
    'shadows should shift into prussian blue');
  assert.ok(/dot\(onW, normalize\(uDappleSunDir\)\)/.test(fs_),
    'sun-facing slope should drive the warm/cool split');
  assert.ok(fs_.includes('slopeK'), 'slope term should exist so steep faces go cool');
  // 既存頂点カラーは色相の手掛かりだけに使い、彩度は desat で軽く均す
  assert.ok(/diffuseColor\.rgb = mix\(diffuseColor\.rgb, base, oilK\)/.test(fs_),
    'paint canvas must blend over the legacy vertex colour by uOilMode');
  assert.ok(fs_.includes('float rust =') && fs_.includes('float lush ='),
    'vertex colour should only hint rust vs moss, not drive saturation');
  assert.ok(/vcol = mix\(vcol, vec3\(vcolLum\), desat\)/.test(fs_),
    'vertex colour should be desaturated by the gentle desat term');

  vis.dispose();
});

test('shoreline blends wet sand, pebbles and moss softly near WATER_Y', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);
  const fs_ = captureShader(vis).shader.fragmentShader;

  assert.ok(/smoothstep\(uOilWaterY, uOilWaterY \+ 0\.75, vDappleWorldPos\.y\)/.test(fs_),
    'wetness must ramp softly over 0.75m above uOilWaterY');
  // 硬い境界にしない＝二乗のボカシを重ねて水際を溶かす
  assert.ok(/float shore = wet \* wet \* \(3\.0 - 2\.0 \* wet\)/.test(fs_),
    'shoreline must be a soft smoothstep blur, not a hard edge');
  assert.ok(fs_.includes('C_SHOREMOSS'), 'shore moss colour should exist');
  assert.ok(fs_.includes('C_WETMUD'), 'wet sand palette entry should exist');
  assert.ok(fs_.includes('C_GRAVEL'), 'river pebble palette entry should exist');
  assert.ok(/float pebble = _oilNoise\(/.test(fs_), 'pebble grain noise should exist');
  // 湿り気は少し艶（roughness を下げる）＝湿った砂の質感遷移
  assert.ok(/roughnessFactor = mix\(roughnessFactor, 0\.34, gOilWet \* 0\.78\)/.test(fs_),
    'wet band should reduce roughness for a damp sheen');
  assert.ok(fs_.includes('gOilWet'), 'wetness must be shared with the roughness pass');

  vis.dispose();
});

test('existing 3-layer dapple light and applyHeightFog survive the paint pass', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);
  const { shader } = captureShader(vis);
  const fs_ = shader.fragmentShader;

  // 3層木漏れ日の各スケールと投影計算は従来どおり
  assert.ok(fs_.includes('vec2(0.115, 0.165)'), 'large canopy dapple layer should exist');
  assert.ok(fs_.includes('vec2(0.30, 0.54)'), 'mid branch dapple layer should exist');
  assert.ok(fs_.includes('vec2(0.85, 1.55)'), 'fine leaf dapple layer should exist');
  assert.ok(fs_.includes('float _dappleNoise('), 'dapple noise helper should exist');
  assert.ok(fs_.includes('sway1') && fs_.includes('sway2') && fs_.includes('sway3'),
    'all three sway layers should exist');
  assert.ok(shader.uniforms.uDappleTime && shader.uniforms.uDappleSunDir
    && shader.uniforms.uDappleNight && shader.uniforms.uDappleSunset,
    'all four dapple uniforms should still be uploaded');

  // applyHeightFog の低地ミスト必須パス
  assert.ok(fs_.includes('zrFogElevation'), 'applyHeightFog elevation varying should survive');
  assert.ok(shader.vertexShader.includes('zrFogElevation'), 'applyHeightFog vertex hook should survive');
  assert.ok(/lowMist/.test(fs_), 'low mist term should survive');
  // 水彩ガッシュ（color パス）→ 高さ霧（fog パス）→ 木漏れ日（dithering 直前）の既存順序
  const oilAt = fs_.indexOf('水彩ガッシュの地面');
  const fogAt = fs_.indexOf('#include <fog_fragment>');
  const fogBodyAt = fs_.indexOf('lowMist');
  const dappleAt = fs_.indexOf('木漏れ日（Dappled Light）');
  assert.ok(oilAt > 0 && dappleAt > oilAt, 'dapple must be applied after the paint base colour');
  assert.ok(fogBodyAt > oilAt, 'height fog must still run after the paint base colour');
  assert.ok(dappleAt > fogBodyAt, 'dapple stays in the dithering slot, after the height-fog pass');
  assert.equal(fogAt, -1, 'fog_fragment must be consumed by applyHeightFog, not left unresolved');

  // 波紋・粒子等の追加ドローコールを持ち込まない
  const src = readSource();
  assert.ok(!src.includes('new T.Points'), 'terrain must not add a Points draw call');
  assert.ok(shader.vertexShader.includes('varying vec3 vOilNormalW'),
    'vertex stage should forward the world normal for the warm/cool split');

  vis.dispose();
});

test('createTerrainVisuals keeps the draw-call budget and setOilMode toggles at runtime', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);

  // terrain + 外周リボンの 2 ドローコールを超えない（水彩化しても増えない）
  assert.ok(vis.meshes.length >= 1 && vis.meshes.length <= 2,
    `terrain meshes=${vis.meshes.length} (terrain + optional ribbon only)`);
  assert.equal(vis.meshes.filter((m) => m.isMesh).length, vis.meshes.length);
  assert.equal(vis.meshes.filter((m) => m.isPoints || m.isSprite || m.isLine).length, 0,
    'terrain must not introduce Points/Sprite/Line draw calls');

  // 既定は水彩ガッシュモード
  assert.equal(typeof vis.setOilMode, 'function', 'setOilMode should be part of the public API');
  assert.equal(typeof vis.setPainterlyMode, 'function',
    'setPainterlyMode alias should be part of the public API');
  assert.equal(vis.oilMode, true);
  assert.equal(vis.oilUniforms.uOilMode.value, 1);
  assert.equal(vis.oilUniforms.uOilWaterY.value, WATER_Y);

  // false → 従来モード（uOilMode = 0）／再コンパイル不要の uniform 切替
  assert.equal(vis.setOilMode(false), false);
  assert.equal(vis.oilUniforms.uOilMode.value, 0);
  assert.equal(vis.oilMode, false);
  assert.equal(vis.setOilMode(true), true);
  assert.equal(vis.oilUniforms.uOilMode.value, 1);
  assert.equal(vis.oilMode, true);

  // update は従来どおり木漏れ日 uniform を進める（水彩切替の後でも安全）
  vis.setOilMode(false);
  vis.update(200, 0, 0.016, { sunDir: [0.45, 0.65, 0.60], night: 0, sunset: 0.5 });
  assert.ok(vis.dappleUniforms.uDappleTime.value > 0);
  assert.ok(vis.dappleUniforms.uDappleSunset.value > 0.4);
  vis.update(NaN, undefined, 0, null);
  vis.update(260, -120, 0.016, null);

  // dispose は二重呼び出しでも落ちない
  vis.dispose();
  vis.dispose();
});

test('terrain_mesh.mjs keeps CRLF line endings and imports nothing new', () => {
  const buf = fs.readFileSync(SRC_PATH);
  let crlf = 0, lf = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 10) { lf++; if (i && buf[i - 1] === 13) crlf++; }
  }
  assert.equal(lf - crlf, 0, 'every newline must stay CRLF (no line-ending churn)');

  const src = readSource();
  const imports = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./render_profile.mjs?v=41'],
    'terrain must not add module imports (keeps the bundle and cache graph untouched)');
  assert.ok(src.includes("if (prevCompile) prevCompile(shader, renderer);"),
    'applyHeightFog chaining must stay intact');
});
