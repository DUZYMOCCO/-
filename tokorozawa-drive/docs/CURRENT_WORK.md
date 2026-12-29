# 所沢ドライブシミュレータ 3D — 現在地（`v1.5.0`）

> **次セッション引き継ぎ資料**: 技術仕様・座標系・方針・落とし穴の全体像は [HANDOVER_SPEC.md](HANDOVER_SPEC.md)、ランドマーク差し替え規格は [LANDMARK_SPEC.md](LANDMARK_SPEC.md)、変更履歴は [WORK_REPORT.md](WORK_REPORT.md) を参照。

- **版**: ゲーム `v1.5.0` / SWキャッシュ `game-tokorozawa-drive-v6` / ハブ `studio-shell-v245`
- **美原町の歓迎区画**　[実画面の比較](review/mihara-festival-v150.jpg) ・ [Gemini用の配置手順](FESTIVAL_BLOCK.md)
- **確認結果**　Node 105/105合格。PC Chromiumでハブから起動、Wキーで100m以上を走行、徒歩復帰と終了時の解放を確認。朝・昼・夕・夜、逆方向、390×844の縦画面も確認。オフラインで v5 から v6 への更新後の読み込みを確認（[171ファイル](review/v6-cache.json)）。iPhone実機の速度・発熱は未測定。

### v1.4.0 時点の検証履歴

- **テスト結果**: `node --test --test-concurrency=1 tests\*.test.mjs` → **101/101 PASS**（オハナ新所沢704号室 3LDK入退室・間取りラベル・バルコニー転落防止・BOB家具GLB・BOBヒーローカー・沿道プロップ＆クリアランス検証含む）
- **ブラウザQA（PC Chromium）**:
  - `scripts/terrain_5m_qa.py` PASS（`pageErrors: 0`）：ハブ（`v1.4.0`）・西武球場前・コンパクトメニュー・美原町・スマホ縦画面・オハナ704号室入退室・4km外周5m接地
  - 目視確認済み：3LDK室内リビング/和室/対面キッチン（[07_ohana_3ldk_living.png](review/apartment/07_ohana_3ldk_living.png)）・7階バルコニー眺望（[08_ohana_balcony_view.png](review/apartment/08_ohana_balcony_view.png)）・バルコニーからの室内振り返り（[09_ohana_from_balcony_in.png](review/apartment/09_ohana_from_balcony_in.png)）・西武球場前ガードレール角度修正（[10_seibu_kyujo_smooth_rail.png](review/apartment/10_seibu_kyujo_smooth_rail.png)）
  - **iPhone実機は未検証**
- **オフラインキャッシュ**: `scripts/route_qa.py cache` PASS（`game-tokorozawa-drive-v5`, `1.4.0`, `169` files, `lazyBin: true`, 旧 `v1` パージ確認）
- **分離元**: `konbini-3d/`（`v4.13.1`）は無変更のまま保持

## 美原小学校前のドライブフェス（v1.5.0）

- 「美原町を走る」からそのまま直進。X=16〜104mだけに観客312人、ゲート2基、のぼり24本、三角旗と提灯4列、紙吹雪4か所を設置。校門前の8.5mは開けた。装飾には当たり判定がない。既存の車・空・地形・他の地域は従来どおり。
- `js/festival-block.js` が配置、距離別描画、通行人の経路補正、紙吹雪を管理。`js/festival-art.js` が看板の図柄と観客・旗の形状と動きを担当。`js/mihara-town.js` の詳細街区で初期化・更新・解放する。`js/town-life.js` の補正は幹線の歩行者だけに適用。
- 道幅と学校の塀に合わせた配置。判定と通行人の補正を他の経路へ一律に広げない。紙吹雪は1m/s以上、最大18m手前で発射。23m以上離れると再度発射可能。テストは `tests/festival.test.mjs`。

## 主な機能
- 工房ハブ「オープンワールド（3D試作）」の **所沢ドライブシミュレータ 3D** から直接起動
- **オハナ新所沢 7階 704号室（3LDK・バルコニー眺望、`v1.4.0`）**: メニューの `🏠 オハナ新所沢`（またはマンション前・帰宅完了モーダル）から入室。`south` 棟7階中央の外壁・バルコニー手すりを実空間でくり抜き、透明ガラス手すり越しに所沢市街を一望可能。田の字型3LDK（LDK・モダン和室・対面キッチン・洗面室/浴室・トイレ・洋室1主寝室・洋室2・廊下/玄関・バルコニー）＋自動開閉掃き出し窓＋BOB 1.3.3 家具GLB（169.3 KB、20メッシュ）＋MatSynth PBR 室内仕上げ。マンション前または室内のみ右下に入退室チップを表示（`E`/`Enter`対応）。
- **BOB 1.3.3 ヒーローカー＋MatSynth PBR（`v1.3.0`）**: `assets/models/hero_car_bob.glb`（124.8 KB）のオリジナル JDM GT スポーツクーペ＋クリアコートPBR＋4輪回転/ステア＋サス挙動＋速度連動FOV＋ロー&ワイド追従カメラ。
- **レースゲーム品質の景観＆沿道プロップ（`v1.3.0`〜`v1.4.0`）**: `assets/models/roadside_race_bob.glb`（33.0 KB）＋ `js/roadside-scenery.js` で波形ガードレール（YXZ勾配整合済み）・オレンジ反射デリネーター・LED街灯・杉/広葉樹混交林を配置。MatSynth 派生テクスチャ（`ms_terrain_meadow` / `ms_asphalt_race`）と昼の斜光ライティング。
- **景観重視のミニマルUI（`v1.2.0`）**: 通常ドライブ画面は「3D景観・左上ミニマップ・右上 `☰` ボタン・左下極小数値（`km/h  m  %`）」のみ。
- **無制限の無料破壊＆即時復元**: 徒歩・車・空・復元すべてコスト0・クールダウン0
- **国土地理院 5m実地形（PNG標高タイル DEM5A）優先16セル＋4km外周メッシュ動的追従**
  - 西武球場前・山口・狭山湖：`(-5,-4), (-5,-3), (-5,-2), (-4,-4), (-4,-3), (-4,-2)`（最大高低差 **55.7m**）
  - 美原町・新所沢・航空公園：`(-2,-1), (-2,0), (-1,-1), (-1,0), (0,-1), (0,0)`
  - 所沢駅・西所沢駅：`(-3,-1), (-3,1)`
  - 東所沢駅周辺：`(-2,4), (-1,4)`
  - 全セル `201×201` 共有頂点・`80,802 B`、隣接16組の境界誤差 **`0 cm`**
- **進行方向優先ストリーミング**: `js/terrain-5m.js` がバイナリ取得・解放・未ロード辺28mブレンド・標高陰影メッシュを担当
- **急坂道路追従**: `js/city-roads.js` の `refreshCellFor5m()` が細街路＆幹線を `6 m` 分割で5m路面へ再構築
- **坂道物理＆カメラ**: `js/drive.js` が勾配加速度・ブレーキ時坂道ホールド、`js/scene-controller.js` が前方18m見通しカメラを制御
- **既存機能維持**: 鉄道（6編成32両 PBR）・セブン-イレブン・暫定住宅1,100棟・区画図（Mキー）・破壊＆復元

## 次のステップ（所沢市全域・実地形再現計画の続き）

景観の次の優先事項はiPhoneでの密集区間の負荷確認。別区画への展開は [配置手順](FESTIVAL_BLOCK.md) を使い、区画ごとに道路の空きと見え方を比較する。

1. **第4段階**: 美原町 1km詳細コア（現在 `max(|x|,|z|) <= 515m` は既存DEMで接地固定）の建物基礎・擁壁・駐車場スロープを5m地形へ完全適応
2. **第6段階**: 鉄道・踏切・高架橋・地下道の独立高度設計（地表面DEMとの分離）
3. **第7段階**: 優先16セル以外の所沢市全域へ `bake_terrain_5m.py` を展開
4. **第8段階**: iPhone実機でのメモリ・ストリーミング・走行FPS実測

## 動作確認コマンド
```powershell
Set-Location D:\Konbini_Astra_430\tokorozawa-drive
node --test --test-concurrency=1 tests\*.test.mjs
python -B -X utf8 scripts/terrain_5m_qa.py
python -B -X utf8 scripts/route_qa.py cache
```
