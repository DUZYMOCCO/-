/**
 * ABYSS DIVE — GPU 頂点揺れシェーダー注入ヘルパー（onBeforeCompile）
 *
 * 海草・深淵植物の揺れアニメーションを CPU ループから GPU 頂点シェーダーへ完全オフロードし、
 * InstancedMesh と組み合わせて 1 ドローコール＆CPU 負荷ゼロで自然な潮流の揺らぎを表現する。
 */

/**
 * MeshStandardMaterial へ GPU 頂点揺れを注入し、共有 uniform { value: elapsed } を返す。
 * @param {THREE.MeshStandardMaterial} material
 * @param {object} [opts] { amp?: number, freq?: number, timeUniform?: { value: number } }
 */
export function attachGpuSway(material, opts = {}) {
  const amp = Number.isFinite(opts.amp) ? opts.amp : 0.35;
  const freq = Number.isFinite(opts.freq) ? opts.freq : 1.45;
  const uSwayTime = opts.timeUniform || { value: 0 };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = uSwayTime;
    shader.vertexShader = `uniform float uSwayTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float swayMask = clamp(uv.y, 0.0, 1.0);
      float instPhase = 0.0;
      #ifdef USE_INSTANCING
        instPhase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][1] * 0.21 + instanceMatrix[3][2] * 0.31;
      #endif
      float swayWave = sin(uSwayTime * ${freq.toFixed(2)} + instPhase + position.y * 0.35);
      transformed.x += swayWave * ${amp.toFixed(3)} * swayMask * swayMask;
      transformed.z += cos(uSwayTime * ${(freq * 0.82).toFixed(2)} + instPhase * 1.3) * ${(amp * 0.55).toFixed(3)} * swayMask * swayMask;`
    );
  };
  material.customProgramCacheKey = () => `abyss_gpu_sway_${amp.toFixed(2)}_${freq.toFixed(2)}`;
  return uSwayTime;
}
