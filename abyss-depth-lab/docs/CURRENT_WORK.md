# ABYSS DIVE（`abyss-depth-lab/` 3D 本編） — 現在地

最終更新: 2026-11-30 / 版 **v5.15.0**（`sw-assets.js` `v77`, `package.json` `5.15.0`, `js/index.js`, `dive-3d.js?v=29`, `shaders/flare-fx.js?v=1`, `glb-swap.js?v=6`, `eco-boss-rules.js?v=1`, `eco-leviathan-rules.js?v=1`, `tunnel-runner.js?v=3`, `radio-rules.js?v=3`, `shaders/jupiter-sea.js?v=2`, `shaders/solar-plasma.js?v=2`, `shaders/gpu-sway.js?v=1`, `engine-3d.js?v=1`, `chunk-stream.js?v=1`, `eco-sim.js?v=1`, `eco-worker.js?v=1`, `eco-bridge.js?v=1`, `cabin-intermission.js?v=1`, `tunnel-view.js?v=25`, `tunnel-three.js?v=7`, `shaders/mobius-shield.js?v=1`, `css/abyss-dive.css?v=3`, `css/lab.css?v=18`, `archive-2d.js?v=1`）

- **リアル水中マグネシウム照明弾へ全面刷新（v5.15.0）**:
  - `js/shaders/flare-fx.js` を新設し、単色オレンジ球を **金属キャニスター＋純白マグネシウム白熱コア＋カスタム GLSL 水中チンダル散乱ハロー＆アナモルフィック光条＋着火フラッシュ波紋＋単一 `Points` 発光気泡＆火の粉トレイル（180 粒・1dc）** へ刷新。
  - 3 基固定プール `PointLight`（シェーダー再コンパイルゼロ）を維持したまま光量 `28 → 112`（着火瞬間 `180`）・照射距離 `36 → 78`・寿命 `10s → 16s`・岩壁ソフト反射へ強化し、暗い深海での存在感と美しさを両立（実測 60fps / +3dc）。

- **照明弾 `PointLight` 固定プール化による発射・消滅時フリーズ根絶（v5.14.1）**:
  - 照明弾を撃つ／消えるたびに `new THREE.PointLight()` を `scene.add/remove` していたせいで `NUM_POINT_LIGHTS` が増減し全 PBR シェーダーが同期再コンパイルされていた問題を修正。起動時に 3 基の `PointLight` を `visible = true` のまま `intensity = 0` で常駐プール化（基地・ポータルライトも `intensity` 制御へ統一）。

- **3.5 倍縦スケール拡張＆「狭い回廊 ⇔ 広大な外洋・大空洞」緩急プロファイル（v5.14.0）**:
  - **長旅の距離進行へ調整（`DEPTH_3D_SPAN: 260 → 920`）**: 深度計の進み方が一瞬で終わらないよう縦スケールを約 3.5 倍へ拡張（木星内部海・太陽内部海のリング＆漂流残骸配置も 920m スケールへ拡張）。
  - **閉塞と開放のコントラスト（`canyonProfileAt`）**: 表層スタート（半径 15.5〜17.5m の狭い導入回廊）→ 薄明・外洋大海域（**一気に半径 86m 級の広大な開放海へ開け、マンタや魚群と自由に回遊可能！**）→ 熱水・火山帯（16.5m の緊迫した狭渓谷）→ マントル楽園（**半径 92m 級の澄み切った大空洞**）。カメラ描画距離も `150 → 240`、開放海域フォグ密度を `0.0095〜0.011` へ調整。

- **トグル巡航スロットル＋魚雷長押し連射＆多層 3D 爆発・敵吹っ飛び演出（v5.13.0）**:
  - **両親指 2 本操作の快適化（`js/dive-3d.js`）**: `▲ 前進` / `▼ 後退` を押しっぱなし不要の **トグル巡航（タップで前進/後退維持 ⇔ 再タップで `■ 停止`）** へ変更し、`🔥 魚雷` を **長押し連射対応** に刷新。巡航・引き撃ちしながら右手親指で自由に魚雷・加速・照明弾を撃てるようにした。
  - **戦闘の爽快感強化（第 1 弾）**: 魚雷爆発を **閃光コア＋広がる衝撃波リング＋飛び散るデブリ片** の多層 3D エフェクト（共有ジオメトリ）へ強化。敵への命中ノックバック、撃破時の **回転吹っ飛び＋二次爆発**、短いカメラシェイクを実装。

- **移動時カクつき根絶＆ドローコール半減＋ミニマル絶景 HUD 大整理（v5.12.0）**:
  - **移動時フリーズ／カクつき根絶（`js/dive-3d.js`, `js/glb-swap.js`）**: チャンク切替ごとの `MeshStandardMaterial` 新規作成・破棄によるシェーダー再コンパイルを廃止（共有ジオメトリ＆3 マテリアルを使い回し）。さらに 3D 生物の非発光マテリアルをテンプレート単位で全個体共有し、距離カリング（54m）を導入して実機ドローコールを 217dc → 大幅削減。
  - **絶景を主役にするミニマル HUD 刷新（`js/dive-3d.js`, `js/index.js`, `css/lab.css`）**: 本編画面上部を塞いでいた 7 連ワープバー＆音量ボタンを `☰ メニュー` 内へ格納。無線会話は最上部スリム字幕へ、ボス HP バーは下部モードバー直上へ分離配置し、右下ボタン群もコンパクト＆半透明化して中央視界を完全開放。

- **H11 大型ボス第 2 号「深淵リヴァイアサン」本編統合（H1〜H11 全 11 タスク完全制覇 / v5.11.0）**:
  - Hermes（astla6.2）納品の `boss_leviathan.glb`（全長 26.03m・8,958 三角・4 ドローコール）および不変純粋ボス AI `js/eco-leviathan-rules.js`（単体 35/35 パス）を最深部空洞（`y = -232`）へ本編統合。
  - `Head`/`Jaw`/`BodySeg1`/`BodySeg2`/`TailPivot` 連動、初回描画から予告中のみ `WeakCore` 露出（魚雷大ダメージ）、口腔ビーム 3D エフェクト、突進＆ビームの有効時間のみ被弾・`🛡 バリア` モード完全ガード＆波紋演出まで完備。

- **H10 木星リボンクラゲ＆太陽フェニックスエイ本編統合（v5.10.0）**:
  - Hermes（astla6.2）納品の SkinnedMesh 3D 生物 `jupiter_ribbon_jelly.glb`（3dc・木星内部海へ 6 体配置、`Bell`/`RibbonL`/`RibbonR` 連動）と `solar_phoenix_ray.glb`（3dc・太陽内部海へ 5 体配置、`WingL`/`WingR`/`TailPivot` 連動）を `instantiateGLBCreature()` 経由で独立クローン＆本編統合。

- **H9 3D 環境ランドマーク 3 種本編統合（v5.9.0）**:
  - Hermes（astla6.2）納品の `landmark_base1.glb`（表層・第 1 基地ドーム 2dc）、`landmark_mark1_dock.glb`（父＆Mark I 仮設溶接ドック 3dc）、`landmark_ruins_arch.glb`（中央開口 6.5×6.9m をくぐり抜けられる立体古代遺跡アーチ 1dc）を地球深海の各重要地点へ本編配置。

- **H8 父の愛機「スティングレー号」＆Stage 4 最終進化・太陽内部海共闘（v5.8.0）**:
  - Hermes（astla6.2）納品 `stingray.glb`（9,368 三角・10 ドローコール・1024² Packed ORM・8 可動ノード互換）を取り込み。強化合計 Lv16 以上で自艇 Stage 4 最終完成形へ進化（`?stage=4` 対応）するほか、第 5 章「太陽内部海」で父のスティングレー号が二重メビウス同調リングを纏って自艇の右前方を並走・共闘する演出を実装。

- **H7 潜水艇 Stage 3（深部マントル・超臨界適応型）本編統合（v5.7.0）**:
  - Hermes（astla6.2）納品 `submersible_stage3.glb`（8,664 三角・10 ドローコール・1024² Packed ORM・8 可動ノード互換）を取り込み、強化合計 Lv12 以上または太陽内部海突入時に自動外観進化するよう統合（`dive3d-lab.html?stage=3` 対応）。

- **Hermes 3D アセット＆ボス AI（H1〜H6）全 6 種を本編へ完全統合（v5.6.0）**:
  - **H1〜H3 リッチ質感 3D 深海生物（`predator_hunter.glb`, `giant_manta.glb`, `jelly_territorial.glb`）**: Packed ORM＋法線マップ＋SkinnedMesh ボーン再バインドクローン＋深海 Fresnel リムライト補正（`js/glb-swap.js`）により、ハンター魚（`TailPivot`/`LureEmissive`）・巨大回遊マンタ（`WingL/R`/`TailPivot`）・発光クラゲ（`Bell`/`GlowEmissive`）を本編 3D 深海へ完全差し替え。
  - **H4 潜水艇 Stage 2 外観進化（`submersible_stage2.glb`, 11dc 超軽量版）**: 強化合計 Lv7 以上または木星・太陽内部海突入時に、白銀パール調・メビウス機関実装艇へ自動外観進化（`dive3d-lab.html?stage=2` で即確認可能）。
  - **H5＋H6 大型ボス「地層背負いの巨蟹」（`boss_geocrab.glb`, `js/eco-boss-rules.js`, `tests/eco-boss-rules.test.mjs` 39/39 パス）**: 深海棚〜熱水帯境界（`y = -108`）へ配置。通常接触ダメージ無し・予告（`windup` で `ClawL/R` 振り上げ＆`WeakCore` 露出 → 魚雷大ダメージ）→ 振り下ろし（`strike` のみ被弾・`🛡 バリア` モードで完全ガード＆波紋演出）を本編統合。

- **木星・太陽ノンストップ無線＋回廊/BH Lumina SFX 音響＋Hermes `.glb` 自動差し替え受け皿（v5.5.0）**:
  - **第 4〜5 章ノンストップ無線掛け合い（`js/radio-rules.js`, `js/dive-3d.js`）**: 地球編のネタバレ禁止検査を維持したまま `DEEP_REALM_RADIO_SCRIPTS` を新設し、木星内部海（到達・磁力線回廊・液体金属水素海）と太陽内部海（対流層・磁場ループ＆スティングレー号反応・太陽核）の立ち絵付き掛け合いを実装。
  - **3D 回廊＆BH ランナーの Lumina SFX 音響統合（`js/tunnel-runner.js`）**: Web Audio API で水中ループ・BH 低音ドローン・ブースト加速音・壁擦り衝撃音を速度・進行度連動で再生（右上 `🔊/🔇` 付き・iOS 自動アンロック対応）。
  - **Hermes 納品 `.glb` 自動差し替えローダー（`js/glb-swap.js`, `docs/HERMES_TASKS.md`）**: `predator_hunter.glb` / `giant_manta.glb` / `jelly_territorial.glb` / `submersible_stage2.glb` 等の並行制作指示書を作成し、納品後にフラグ 1 行で可動ノード（`TailPivot` / `WingL/R` / `Bell` / `LureEmissive` / `GlowEmissive`）ごと無縫差し替えできる受け皿を整備。

- **描画極限最適化＆第 4 章「木星内部海（4,000〜40,000 マイル）」実装（v5.4.0）**:
  - **地球深海プロップ＆クリスタル大幅集約（`js/dive-3d.js`, `js/shaders/gpu-sway.js`）**: 64 個の環境プロップを種類別 `InstancedMesh`（6dc）へ、24 個の鉱石クリスタルを `InstancedMesh`（1dc）へ集約し、海草揺れを `onBeforeCompile` GPU 頂点シェーダーへ完全オフロード＋`renderer.compileAsync()` 事前コンパイル導入（地球深海 87fps、木星内部海 **95fps / 80dc**）。
  - **第 4 章「木星内部海」3 層液体金属水素＆スカベンジ海域（`js/shaders/jupiter-sea.js`, `js/dive-3d.js`, `js/tunnel-runner.js`）**: 上層・液体水素大対流／中層・磁力線ホログラム回廊／深層・液体金属水素海の 3 層シェーダー＋磁力線リング 14 本（1dc）＋スカベンジ漂流残骸 24 個（1dc・接近自動回収）を合計 3 ドローコールで実装。上部バー `🪐 木星海` および BH 通過クリア画面の `🪐 木星内部海へ進む` から直結。

- **フローティング・オリジン＆チャンクストリーミング基盤＋生態系 AI Web Worker 化（v5.3.0）**:
  - **40,000 マイル対応フローティング・オリジン（`js/engine-3d.js`）**: 64bit 倍精度 `worldOffset` により、40,000 マイル（約 6,437 万 m）潜航してもローカル座標を原点付近に維持し Float32 精度誤差を解消（`tests/engine-3d.test.mjs` で検証済み）。
  - **縦深海チャンクストリーミング＆厳格 `dispose()`（`js/chunk-stream.js`）**: 深度 52m 単位で立体胞子・浮遊岩塊チャンク（`InstancedMesh` 1dc/チャンク）を動的生成し、範囲外チャンクを `disposeObjectTree()` で即座に GPU 破棄。
  - **生態系 AI の Web Worker オフロード＆3D 空間ハッシュ（`js/eco-sim.js`, `js/eco-worker.js`, `js/eco-bridge.js`）**: 180 匹群生魚・縄張りクラゲ・巡回捕食者・巨大回遊マンタの AI ステップと空間ハッシュ近傍探索を別スレッドの Module Worker へ完全分離し、Transferable `Float32Array` で超軽量転送（非対応環境では自動フォールバック、`tests/eco-sim.test.mjs` で検証済み）。

- **第 5 章「太陽内部海（3 層プラズマ海）」プロトタイプ＆メビウス屈折バリア・シェーダー実装（v5.2.0）**:
  - `docs/STORY.md` に全 5 章の完全プロット（第 4 章「木星内部海 4,000〜40,000 マイル＆スカベンジ」〜第 5 章「太陽内部 3 層プラズマ海・スティングレー号共闘＆二重メビウス場・恒星テラフォーミング結末」）を正式反映。
  - **メビウス断熱バリア・カスタムシェーダー（`js/shaders/mobius-shield.js`）**: 自艇がネオン発光せず絶景を主役にするライティング哲学に沿い、被弾・接近・モード切替時のみ黄金〜エメラルドの Fresnel 輪郭と電磁波紋が広がる半透明屈折シェーダー（1 ドローコール）を `tunnel-three.js` へ組み込み。
  - **太陽内部海 3 層プラズマシェーダー＆ステージ切替（`js/shaders/solar-plasma.js`, `js/dive-3d.js`）**: ①琥珀〜黄金の対流層（プロミネンスの雨）／②蒼白〜紫紺の磁場ループ回廊（12 本の磁場アーチ）／③白銀の太陽核（重力安定層）を GPU シェーダーで描画。上部バーの `☀ 太陽内部` ボタン（または `dive3d-lab.html?realm=solar&layer=convection|magnetic|core`）で地球の海⇔太陽内部海を即時切替可能（実測 98fps / 69dc）。
- **横画面案内オーバーレイ修正（v5.1.1）**: 縦画面時に表示される `.abyss-rotate` の `z-index` を `6` → `200` へ引き上げ、3D 本編 UI（`z-index: 40..80`）に隠れないよう修正（`css/abyss-dive.css?v=3`）。
- **アニメ調・船内インターミッション画面（v5.1.0）**: 3D 本編の `🔧 船内` を、アニメ調船内背景（`cabin-workshop.webp`）＋ 3 人の 4 コマ動きアニメ（エリー・Gem・ponco MarkII）＋ 強化・溶接リアクション掛け合いを備えたフルスクリーン・インターミッション（`js/cabin-intermission.js`）へ刷新。
- **メジャー昇格（v5.0.0）**: **Phase 2（完全 3D 背後視点・深海探査 `dive-3d.js`）＋ Phase 1（3D 回廊＆重力レンズ BH `tunnel-runner.js` / `tunnel-three.js`）を正規の本編（デフォルト起動）へ昇格**。旧 2D 版は `js/archive-2d.js` / `archive-2d.html` へ隔離済み（詳細: [`docs/ARCHIVE_2D.md`](ARCHIVE_2D.md)）。
- **採用モデル＆3 モード物理変形（v4.6.0〜継続）**: Hermes 制作の赤錆・露出鉄・緑青仕上げ初期スカベンジャー艇（`assets/models/submersible_stage1.glb`, 全長 20.066 m・7,784 三角・8 可動ノード）が 3D 深海探査＆回廊・BH の両方で稼働中（`Propeller` / `WingL/R` / `PowerPodL/R` / `CoilF/B` / `SlitEmissive` 実時間連動）。
- **開発方針（完全無料・ローカル完結）**: Three.js r170（MIT・ローカル同梱）、Lumina SFX v1.5、ローカル GPU（ComfyUI + CUDA Depth Anything V2 Small）。課金 API 一切不使用。

---

## 0. 本編の構成（v5.2.0）

### 1) 完全 3D 背後視点・探索エンジン（`js/dive-3d.js` / `js/audio-3d.js` / `js/shaders/`）
- **起動**: ハブから `ABYSS DIVE` を開くと即座に 3D 本編として起動（単体ラボは `dive3d-lab.html?wy=160|2300|5200|7900`、太陽内部海は `dive3d-lab.html?realm=solar&layer=convection|magnetic|core`）。
- **3D 操縦**: ニュートラル完全静止ホバリング、船首ピッチ角ホールド（真下 `-89°` 直下潜航対応）＋`⌖ 水平` ボタン、スプリングアーム・カメラ衝突引き寄せ、長押し式 `▲ 前進` / `▼ 後退`（撃ちながら後退＋背後障害物の自動回り込み）、`⚡ 加速`、`🔥 魚雷`、`💡 照明弾`（本物の 3D `PointLight`）。
- **潜水艇 3 モード物理変形（`STORY.md` §2.7）**: 下部バー（`⚡ 機動` / `🔥 パワー` / `🛡 バリア`、PC は `1/2/3`）で操作を止めずに 2.5 秒物理変形。バリア時は `mobius-shield.js` の Fresnel＋電磁波紋シェーダーが発動。
- **舞台切替＆3D 空間内の 3 つの回廊・BH ポータル**:
  - 地球の海（表層基地〜深海棚〜熱水帯〜マントル楽園）⇔ `☀ 太陽内部`（3 層プラズマ海）を上部ワープバーから切替可能。
  - 熱水帯下部（`y = -182`）: `▼ 下降海流回廊` → 完走でマントル楽園（`wy = 7900`）へ着水
  - マントル楽園西端（`y = -212`）: `▲ 上昇海流リフト` → 完走で表層基地（`wy = 160`）へ帰還
  - 最深部（`y = -254`）: `◉ 3,960 マイル BH 境界ポータル` → 完走でブラックホール通過クリア演出＆資源ボーナス
- **生態系 AI 4 分類＆ダメージ規約**: ①`InstancedMesh` 180 匹群生魚、②縄張り防衛型クラゲ（発光脈動威嚇・マントル楽園は穏やか）、③立体 3D 巡回・索敵捕食者（騒音依存索敵・ステルス回避可）、④巨大回遊マンタ。**通常探索中の接触・環境スリップダメージは無し**（予告付き敵攻撃・トラップ・崩落のみ）。
- **船内インターミッション・無線・音響**: `🔧 船内`（`cabin-intermission.js`＋共通資源台帳 `game_studio_abyss_resources`＋`abyss_3d_upgrades_v1`）、ノンストップ無線会話＆父の痕跡（`radio-rules.js`、地球ステージ限定トリガー）、Lumina SFX v1.5 × Three.js 3D 空間音響（`audio-3d.js`）。

### 2) 3D 回廊＆重力レンズ・ブラックホール（`js/tunnel-runner.js` / `js/tunnel-three.js` / `js/tunnel-view.js`）
- 2D `game.js` から完全独立。3D 深海探査の物理ポータルまたは右上 `☰ メニュー` からいつでも出撃でき、完走するとボーナス資源を共通台帳へ加算して 3D 深海探査へシームレス復帰する。
- 単体ラボは `tunnel-lab.html?theme=blackhole&p=0.38&pause=1`。

### 3) 旧 2D 版アーカイブ（`js/archive-2d.js` / `archive-2d.html`）
- 本編 `☰ メニュー` → `📦 旧 2D 版アーカイブ` から遅延ロードで起動可能（詳細は `docs/ARCHIVE_2D.md`）。

---

## 1. 体制・開発ルール

- **正規開発先**: `abyss-depth-lab/` のみ編集・ステージする（`git add -A` 禁止・共有ファイル不干渉）。
- **Antigravity × Hermes × Gemini の 3D 分業規約（衝突ゼロ境界）**: [`docs/HERMES_3D_SPEC.md`](HERMES_3D_SPEC.md)。
  - **Antigravity**: 3D ワールド・カメラ・操縦・3 モード制御・カスタムシェーダー・回廊ランナー・音響・UI 統合（`js/dive-3d.js`, `js/shaders/*.js`, `js/tunnel-runner.js`, `js/tunnel-three.js`, `js/audio-3d.js`, `js/index.js`, `css/lab.css`）。
  - **Hermes**: Blender `.glb` 3D モデル制作（自艇・深海生物・大型敵）＋ 3D 生態系 AI 純粋ロジック＆単体テスト（`assets/models/*.glb`, `js/eco-*.js`, `tests/eco-*.test.mjs`）。
  - **Gemini**: プロット正本・無線会話台詞（`docs/STORY.md`）。

---

## 2. 主要ファイル構成（v5.2.0）

| ファイル | 役割 |
|---|---|
| `js/index.js` | **3D 本編エントリー**: 3D 深海探査をデフォルト起動、回廊ランナー統合、旧 2D は遅延ロード |
| `js/dive-3d.js` | **3D 深海探査本編**: 3 モード変形・地球⇔太陽内部海切替・3 ポータル物理接続・生態系 AI・無線 |
| `js/cabin-intermission.js` | **アニメ調・船内インターミッション**: 4 コマ動きアニメ・掛け合い・強化ドック |
| `js/shaders/flare-fx.js` | **水中マグネシウム照明弾システム**: 固定プール `PointLight`＋GLSL 水中散乱ハロー＋発光気泡＆火の粉トレイル |
| `js/shaders/mobius-shield.js` | **メビウス屈折バリアシェーダー**: Fresnel 輪郭＋被弾・接近時の電磁波紋（1 ドローコール） |
| `js/shaders/solar-plasma.js` | **太陽内部海 3 層プラズマシェーダー**: 対流層／磁場ループ回廊／太陽核＋磁場アーチ 12 本 |
| `js/tunnel-runner.js` | **3D 回廊＆BH 独立ランナー**: 2D 非依存の回廊・BH 実行＆完走帰還・クリア演出 |
| `js/tunnel-three.js` / `js/tunnel-view.js` | Three.js 3D 自艇リグ（Hermes `.glb`＋`mobius-shield.js` 統合）・PBR 洞窟・重力レンズ BH |
| `js/audio-3d.js` | Lumina SFX v1.5 WAV 6 種 × Three.js 3D 空間音響 |
| `assets/models/submersible_stage1.glb` | Hermes 制作・赤錆仕上げ初期スカベンジャー艇（20m 規格・8 可動ノード） |
| `js/world-biomes.js` / `js/radio-rules.js` / `js/resources.js` | バイオーム・ノンストップ無線・共通資源台帳（純粋ロジック） |
| `js/archive-2d.js` / `archive-2d.html` | 旧 2D 版アーカイブ（遅延ロード専用） |
| `docs/STORY.md` | 全 5 章（地球〜BH〜木星内部海〜太陽内部海・完結）の正本プロット＆設定集 |
| `sw-assets.js` | `version: 'v77'`, `gameVersion: '5.15.0'` |

---

## 3. 壊れやすい箇所・実装上の注意

- **キャッシュ更新確認**: 実機では左下バッジが `THREE-3D v5.15.0` になっていることで最新版反映を確認する。
- **モバイル WebGL シェーダー再コンパイル厳禁**:
  - `chunkStreamer.buildChunk()` 内で `new THREE.MeshStandardMaterial()` を作らない（共有ジオメトリ・共有マテリアル維持）。
  - `PointLight` / `SpotLight` / `DirectionalLight` を動的に `scene.add/remove` したり `.visible` を切り替えない（`NUM_*_LIGHTS` 変化で全 PBR シェーダーが再コンパイルされ固まる）。必ず固定プール＋`intensity = 0` で制御する。
  - SkinnedMesh GLB（`giant_manta.glb` / `jupiter_ribbon_jelly.glb` / `solar_phoenix_ray.glb`）は `clone(true)` 禁止、`instantiateGLBCreature()` を使う。
- **`world-biomes.js` の引数順**: `sampleBiomeAt(x, y, layout)` / `zoneNameAt(x, y, layout)` は **`x` が第 1 引数、`y` が第 2 引数**。
- **地球ステージ限定トリガー**: `dive-3d.js` の父の痕跡・深度無線トリガー・地球ボス更新は `activeRealm === 'earth'` ガードを維持すること。地球編 `RADIO_SCRIPTS` へネタバレ語句を入れない（木星・太陽は `DEEP_REALM_RADIO_SCRIPTS` へ）。
- **アセット・JS 更新時の版上げ**: `sw-assets.js` の `version` / `gameVersion` / `files`、`package.json`、および `?v=` クエリを必ず同時に更新する（`tests/assets.test.mjs` で検査）。

---

## 4. 次にやること（優先度順）

1. **【最優先・次セッション冒頭】v5.15.0 リアル水中照明弾の実機確認**:
   - スマホ実機で深海（熱水帯や暗がり）にて照明弾を撃ち、白熱コア・水中散乱ハロー・気泡＆火の粉・壁の照らし出し・連発時の軽快さをユーザーと確認する。
2. **操作性＆戦闘爽快感のさらなる磨き込み**:
   - トグル巡航＋長押し魚雷の実機フィードバックに応じた微調整、ボス戦のヒットストップ・撃破演出・音響の強化。
3. **長旅スケールの密度調整**:
   - 920m 拡張に伴う各深度帯（外洋ゾーン・狭渓谷・マントル大空洞）の生物・ランドマーク・探索イベント密度の調整。

---

## 5. 動作確認・テスト手順

```powershell
# 主要テスト 91件（コミット前必須）
node --test abyss-depth-lab/tests/assets.test.mjs abyss-depth-lab/tests/tunnel-dive.test.mjs abyss-depth-lab/tests/radio-and-corridor.test.mjs abyss-depth-lab/tests/world-biomes.test.mjs abyss-depth-lab/tests/engine-3d.test.mjs abyss-depth-lab/tests/eco-sim.test.mjs abyss-depth-lab/tests/eco-boss-rules.test.mjs abyss-depth-lab/tests/eco-leviathan-rules.test.mjs
```
