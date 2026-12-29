# 所沢ドライブシミュレータ 3D — 現在地（`v1.7.0`）

> **次セッション引き継ぎ資料**: 技術仕様・座標系・方針・落とし穴の全体像は [HANDOVER_SPEC.md](HANDOVER_SPEC.md)、ランドマーク差し替え規格は [LANDMARK_SPEC.md](LANDMARK_SPEC.md)、変更履歴は [WORK_REPORT.md](WORK_REPORT.md) を参照。

- **手元の版**　ゲーム `v1.7.0` / SWキャッシュ `game-tokorozawa-drive-v8` / ハブ `studio-shell-v245`。第4段階 `f6e5d562` の上に田園見本を実装。専用ブランチ `tokorozawa-rural-template`。
- **下富の茶畑**　[走行画面](review/rural-drive-v170.jpg) ・ [描画の比較と上空・縦画面](review/rural-comparison-v170.jpg) ・ [Gemini向け展開手順](RURAL_TEMPLATE.md)
- **起動**　タイトル「下富の茶畑を走る」または走行メニュー「下富の茶畑」。工房を経由せず手元で見るときは `田園を試す.cmd`。ブラウザで起動した後、コンソールを閉じると終了する。
- **確認結果**　Node 113件合格。PC Chromiumでハブから264m走行、美原町の5mコア読み込み、再入場、終了時の解放、4時間帯、飛行、縦画面と短い横画面を確認。SW v7の削除とv8でのオフライン読み込みを確認（[185件](review/v8-cache.json)）。実機での負荷は未測定。

## 下富の田園区間（v1.7.0）

- 大字下富の広域計画 0570-007、0570-017 の間の313mだけを対象とする。茶畑3枚、水田5枚、回転風車1基、農家6棟、林、野花を追加。実在の道路形状を使い、作物と遠景は演出用に創作。装飾に当たり判定はない。
- `js/rural-site.js` は配置表と地面のサンプリング、`js/rural-landscape.js` は365m以内で生成し430m超で解放、`js/rural-art.js` と `js/rural-flora.js` は形状・植生、`js/rural-water.js` は水田5枚で共有する反射。樹冠など4枚は `scripts/bake_rural.py` で生成済み。
- 見本は幅5mのほぼ直線の道と浅い勾配用。新しい5mセルを入れるときは水位、畦と道路の離隔を再検証する。全市展開は未実施。隣接する区画では雲・山と水面反射の重複や進入時の引っかかりに注意。

## 第4段階の検証履歴（v1.6.0）

- **第4段階：美原町1kmコア 5m実地形適応＆質感統合**　[美原フェス＆一般車](review/stage4/09_mihara_festival_5m_day.png) ・ [急斜面擁壁＆安全柵](review/stage4/10_mihara_steep_retaining_day.png) ・ [セブン駐車場スロープ](review/stage4/11_seven_eleven_slope_apron.png) ・ [美原町出発点](review/v1-0/03_mihara_drive_day.png)
- **確認結果（PC Chromium）**:
  - Node 単体テスト **106/106 合格**（実5mコア4セル×全2,225棟の基礎埋設・埋没ゼロ検証、急斜面擁壁＆安全柵検証、長塀分割・スロープ連続性を含む）
  - `scripts/terrain_5m_qa.py` **合格**（`coreLoaded: true`, `storeOriginY: 0`, `coreSeamDiff: 0.00164 m`, `roadMinusGround: 0.065 m`, `roadMinusTerr: 0.36 m`, `hasFoundations: true`, `hasRetainingRails: true`, `hasSevenRamp: true`, `greenDup: false`, エラー0）
  - 目視レビュー反映：一般車28台（`js/town-life.js`）を箱型から `sedan_cc0.glb` クリアコート＋アルミホイール（`rimCount: 28, rimVerts: 3408`）へ刷新、急斜面安全柵を `#3b4450` に引き締め、`09`〜`11` で確認済み
  - オフラインキャッシュ：`scripts/route_qa.py cache` **合格**（`game-tokorozawa-drive-v7`, `1.6.0`, `176` ファイル, `coreBinOk: true`, `lazyBin: true`, 旧 `v6` パージ確認）
  - **iPhone実機は未検証**
- **美原町の歓迎区画（v1.5.0）**　[実画面の比較](review/mihara-festival-v150.jpg) ・ [Gemini用の配置手順](FESTIVAL_BLOCK.md)
- **分離元**: `konbini-3d/`（別セッション担当）は無変更のまま保持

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

1. **第6段階**: 鉄道・踏切・高架橋・地下道の独立高度設計（地表面DEMとの分離）
2. **第7段階**: 優先16セル以外の所沢市全域へ `bake_terrain_5m.py` を展開（幹線は [FESTIVAL_BLOCK.md](FESTIVAL_BLOCK.md) 手順でお祭り区画、その他は[下富の見本](RURAL_TEMPLATE.md)を使って森と田園に分ける）
3. **第8段階**: iPhone実機でのメモリ・ストリーミング・走行FPS実測（特にフェス密集区間と田園進入時）

## 動作確認コマンド
```powershell
Set-Location D:\Tokorozawa_Rural\tokorozawa-drive
node --test --test-concurrency=1 tests\*.test.mjs
python -B -X utf8 scripts/terrain_5m_qa.py
python -B -X utf8 scripts/route_qa.py cache
```
