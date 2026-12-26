// 非公開試作: B 工房の直接装着ビューで、既存の本物の甲殻装甲メッシュに
// ガイド（既存材質の表示時プレビュー・離れた位置）と収まり動作の姿勢を適用する表示層。
// 新しいメッシュ・新しい画像・光・音・保存・通信は持たない。既存 stage の
// shellMesh（05_art/cart.js の甲殻装甲）と edgeMaterial をそのまま使う。
// 仮置きの見分けは「既存材質のクローン」と「既存の縁（uEdgeGain）の表示時だけの
// 強め」で付ける。元の edgeMaterial 自体は書き換えないので、取消・リセット・
// 再プレビュー後や確定装甲にはプレビューの見分けが残らない。
// モジュール分離: .158 の実車統合には触れず、three 以外を import しない。
import * as T from '../../03_field/vendor/three.module.min.js';

export const ARMOR_GUIDE_STYLE = Object.freeze({
  // 既存材質を複製できない場合だけ使う暗い半透明のフォールバック色。
  color: 0x0d171b,
  // 仮置き中だけ薄くする（0.7 未満）。下の車体フェンダーが透けて読める濃さ。
  opacity: 0.58,
  transparent: true,
  depthWrite: false,
  doubleSided: true,
  // 既存の装甲マテリアルが持つ縁（ベベル/リム）の項を仮置き中だけ持ち上げる。
  // 向きと色は B の既存灯り（吊り灯の暖色・入口の冷色）をそのまま共有する。
  edgeGain: 1.9,
});

export function createArmorDockPresenter(stage) {
  const shell = stage && stage.shellMesh ? stage.shellMesh : null;
  const realMaterial = stage && stage.edgeMaterial
    ? stage.edgeMaterial
    : (shell ? shell.material : null);
  const hasExistingMaterial = Boolean(realMaterial && typeof realMaterial.clone === 'function');
  let guideMaterial;
  let guideGainUniform = null;
  let usesExistingMaterial = false;

  if (hasExistingMaterial) {
    // 既存の装甲マテリアル（surface + 装甲の縁）をそのまま複製する。
    // 図形・色・灯りの向きは変えず、透明・両面・縁の強さだけを表示時に調整する。
    guideMaterial = realMaterial.clone();
    guideMaterial.name = '装甲プレビュー（既存材質の表示時調整）';
    guideMaterial.transparent = ARMOR_GUIDE_STYLE.transparent;
    guideMaterial.opacity = ARMOR_GUIDE_STYLE.opacity;
    guideMaterial.depthWrite = ARMOR_GUIDE_STYLE.depthWrite;
    guideMaterial.side = ARMOR_GUIDE_STYLE.doubleSided ? T.DoubleSide : T.FrontSide;
    const baseCompile = realMaterial.onBeforeCompile;
    guideGainUniform = {value: ARMOR_GUIDE_STYLE.edgeGain};
    if (typeof baseCompile === 'function') {
      // 既存の onBeforeCompile を通してから、縁の強さだけ別の uniform に差し替える。
      // 暖色/冷色の色と向きは元の uniform を共有し、B の既存灯りに追従する。
      guideMaterial.onBeforeCompile = shader => {
        baseCompile(shader);
        shader.uniforms.uEdgeGain = guideGainUniform;
      };
    }
    if (typeof realMaterial.customProgramCacheKey === 'function') {
      const realKey = realMaterial.customProgramCacheKey;
      guideMaterial.customProgramCacheKey = () => realKey.call(realMaterial);
    }
    const realEdge = realMaterial.userData && realMaterial.userData.edgeUniforms;
    guideMaterial.userData = {
      ...(guideMaterial.userData || {}),
      edgeUniforms: realEdge
        ? {...realEdge, uEdgeGain: guideGainUniform}
        : {uEdgeGain: guideGainUniform},
    };
    usesExistingMaterial = true;
  } else {
    // 既存材質が無いテスト用 stage 向けの最小フォールバック（新規美術なし）。
    guideMaterial = new T.MeshBasicMaterial({
      color: ARMOR_GUIDE_STYLE.color,
      transparent: ARMOR_GUIDE_STYLE.transparent,
      opacity: ARMOR_GUIDE_STYLE.opacity,
      depthWrite: ARMOR_GUIDE_STYLE.depthWrite,
      side: ARMOR_GUIDE_STYLE.doubleSided ? T.DoubleSide : T.FrontSide,
    });
    guideMaterial.name = '装甲ガイド（暗い半透明）';
  }
  let phase = 'idle';

  function apply(dock) {
    if (!shell) return false;
    const d = dock && typeof dock === 'object' ? dock : {};
    const visible = d.armorVisible === true;
    if (!visible) {
      shell.visible = false;
      shell.position.set(0, 0, 0);
      shell.rotation.set(0, 0, 0);
      shell.scale.set(1, 1, 1);
      shell.material = realMaterial;
      shell.castShadow = true;
      shell.receiveShadow = true;
      phase = 'idle';
      return true;
    }
    const guide = d.material === 'guide' || d.phase === 'guide';
    const off = d.offset && typeof d.offset === 'object' ? d.offset : null;
    shell.visible = true;
    shell.position.set(
      Number.isFinite(Number(off?.x)) ? Number(off.x) : 0,
      Number.isFinite(Number(off?.y)) ? Number(off.y) : 0,
      Number.isFinite(Number(off?.z)) ? Number(off.z) : 0,
    );
    shell.rotation.set(0, 0, 0);
    shell.scale.set(1, 1, 1);
    // 仮置きプレビュー: 既存材質の半透明＋既存の縁を強め、影は落とさない。
    // 確定動作・確定後: 既存の本物のマテリアルと影をそのまま戻す。
    if (guide && guideGainUniform) guideGainUniform.value = ARMOR_GUIDE_STYLE.edgeGain;
    shell.material = guide ? guideMaterial : realMaterial;
    shell.castShadow = !guide;
    shell.receiveShadow = !guide;
    phase = d.phase || (guide ? 'guide' : 'docked');
    return true;
  }

  function snapshot() {
    if (!shell) {
      return Object.freeze({
        attached: false, phase: 'idle', visible: false, guide: false,
        material: 'none', offset: {x: 0, y: 0, z: 0},
        guideOpacity: guideMaterial.opacity,
        guideTransparent: guideMaterial.transparent,
        guideColor: guideMaterial.color ? guideMaterial.color.getHex() : ARMOR_GUIDE_STYLE.color,
        guideDepthWrite: guideMaterial.depthWrite,
        guideUsesExistingMaterial: usesExistingMaterial,
        guideEdgeGain: guideGainUniform ? guideGainUniform.value : 0,
      });
    }
    const guide = shell.material === guideMaterial;
    return Object.freeze({
      attached: true,
      phase,
      visible: shell.visible === true,
      guide,
      // 'guide' = existing-material translucent preview with strengthened rim;
      // 'shell' = existing real ribbed shell material; 'none' when hidden.
      material: !shell.visible ? 'none' : guide ? 'guide' : shell.material === realMaterial ? 'shell' : 'other',
      offset: {x: shell.position.x, y: shell.position.y, z: shell.position.z},
      castShadow: shell.castShadow === true,
      receiveShadow: shell.receiveShadow === true,
      guideOpacity: guideMaterial.opacity,
      guideTransparent: guideMaterial.transparent,
      guideColor: guideMaterial.color ? guideMaterial.color.getHex() : ARMOR_GUIDE_STYLE.color,
      guideDepthWrite: guideMaterial.depthWrite,
      guideUsesExistingMaterial: usesExistingMaterial,
      guideEdgeGain: guideGainUniform ? guideGainUniform.value : 0,
    });
  }

  function dispose() {
    guideMaterial.dispose();
    return true;
  }

  return Object.freeze({apply, snapshot, dispose, guideMaterial});
}
