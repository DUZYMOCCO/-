---
name: facade-interior-mapping
description: Build and batch low-cost, parallax-correct fake interiors behind exterior windows or recessed apertures in Three.js WebGL browser games. Use for inaccessible storefronts, distant housing and machinery bays; not for rooms the player can enter or interact with.
---

# 遠景の窓・居住区・機関部に疑似室内を量産

## 実装の基準

所沢ドライブでは `tokorozawa-drive/js/interior-windows.js` が実装、`js/yura-house.js` と `js/yuranosato.js` が組み込み見本。公開試験は `preview.html?windows=depth#windows`、比較元は `?windows=flat#windows`。原論文は [Interior Mapping, van Dongen (2008)](https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf)。第三者のデモコード・画像・動画はコピーしない。

- **一棟の窓を一バッチ**。各窓はファサード上の四角形（2三角形）だけ。接線・上方向・建物内向きを用い、視線と仮想の床・壁・天井の交点を計算。窓当たりの家具メッシュ、ライト、反射カメラ、レンダーターゲットは作らない。部屋以外の建物形状・素材・当たり判定は触らない。
- **不透明描画＋深度書き込み**。窓枠・柱・庇・樹木が正しく手前に出る。同じ深さの旧ガラスを残さず、窓枠とガラスの順番を目視で見る。屋内・裏面からの視点は平坦に退避。大きく斜めや遠距離では色だけに落とす。画面内に大きく映る窓や枚数が多い場合、三角形が少なくても描画コストは増え得る。
- **建物の使い方で分ける**。入れる店、工房、通路、壊れた後に中に入れる部屋は本物の3D。外観だけの店なら棚と奥の灯り、住宅ならカーテンと灯りの消えた列。機関部は太い配管、静かな計器、点灯箇所を少し。メタルタンクでは夜を明るく塗りつぶさない。材質は既存アセット、Poly Haven、MatSynthの焼き付けを優先し、ライセンスを記録。初回は追加テクスチャなしで比較する。

## 量産の進め方

1. 対象を一街路または遠景一帯に限定し、窓を「通過のみ／接近のみ／進入可」に分類。進入可は除外。ロケーションごとに開口面、法線、幅・高さ・想定奥行き、点灯の比率、閉じた窓、利用した参考画像と出典を記録。未確認の実在建物は推定と明記。
2. 最初は所沢の窓1列とメタルタンクの遠景居住区・機関部の各1セットだけ。行動や照明を動かしすぎず、開口の中の輪郭だけで用途を読ませる。世界座標が必要な場合は、現行コードの実測点を使い、値を作らない。
3. 同じカメラ・昼夜・解像度で、平面対疑似室内を最低2方向比較。車で横切って棚と奥壁の視差、窓枠の漏れとちらつき、植栽・反射との重なり、外へ戻った時の復元を見る。実行時のバッチ数・描画数・テクスチャ・p95を測る。計時不能は未測定。PCとiPhoneを混同しない。目安は一棟につき増加1描画以内。iPhone未検証で全地区に適用しない。
4. 量産案は一度レビューへ。各案を用途・既存建物への取り付け方・見送り条件つきで出す。量産のために新しいハーネスを作らず、実装見本を流用。承認されていない遠景や室内を書き換えず、比較出力は一時領域、回帰テストと正式な成果物のみ保持。

## 初回の量産試験で提出するデータ

JSONオブジェクトの `packs` 配列。各要素のキーは `id`, `game`, `purpose`, `depthM`, `litRatio`, `palette`（3つの #RRGGBB）、`silhouettes`（最大3件）、`mount`, `rejectIf`。ゲームは `tokorozawa-drive` または `iron-harbor`、奥行きは2〜6m、点灯比率は0〜1。試験用の制作データで、座標や正式配色を確定するものではない。

検証済みの書式例は [Gemini初回3案](references/gemini-pilot-packs.json)。3案は配置・発光を承認したものではない。
