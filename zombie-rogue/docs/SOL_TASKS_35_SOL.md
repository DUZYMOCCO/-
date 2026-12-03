# Round 35 (Sol 6.2): 手製パイプ銃 2 種（リボルバー＆ボルトアクションライフル）Blender GLB 造形＆ゲーム統合タスク

## リファレンス 4 面図（最初に必ず Vision で目視確認すること・読み取り専用）
1. **手製パイプ・リボルバー（`pipe_pistol` 用）**：
   `D:\スマホゲーム工房\アセット倉庫\アート倉庫\Gemini_Generated_Image_9kaky69kaky69kak.jfif`
   - 錆びた水道管バレル＋先端の**釘フロントサイト**、溶接跡むき出しの 6 連シリンダー、露出したハンマー＆コイルスプリング、鉄筋芯を粗い廃材木板とダクトテープで巻いたグリップ、曲げ針金のトリガーガード。
2. **手製パイプ・ボルトアクションライフル（`pipe_shotgun` / 長物パイプ銃用）**：
   `D:\スマホゲーム工房\アセット倉庫\アート倉庫\Gemini_Generated_Image_g5ioa8g5ioa8g5io.jfif`
   - 長尺の錆水道管バレル＋釘フロントサイト、ボルトハンドル、角型ボックスマガジン、廃材木製フォアエンド＆針金バンド、ダクトテープ＆鉄プレートで補強した廃材木製ストック。

## 目的
Tier 2 でプレイヤーが初めて手にする手製銃 2 種（`pipe_pistol` と `pipe_shotgun`）を、リファレンス 4 面図に忠実な高品質ローポリ 3D モデルとして Blender 4.5 で制作し、**単一 GLB（`zombie-rogue/assets/models/pipe_guns.glb`）** に格納したうえで、`zombie-rogue` のプレイヤー手持ち（`GunGrip` ソケット）へ統合する。

## 制作＆統合要件
1. **Blender 4.5 再現可能ビルダー（`zombie-rogue/tools/build_pipe_guns.py`）**：
   - 以下のコマンドで 100% 再現ビルドできること：
     `& 'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe' -b --factory-startup --python 'zombie-rogue/tools/build_pipe_guns.py'`
   - 出力：`zombie-rogue/assets/models/pipe_guns.glb`（サイズ予算：300 KB 以下、各銃は **1〜2 メッシュ／頂点カラーまたは軽量プロシージャル PBR 質感** で高密度な錆・木目・ダクトテープ・溶接金属を表現）。
   - ノード名は明確に `PipeRevolver`（`pipe_pistol` 用）と `PipeRifle`（`pipe_shotgun` 用）とし、**グリップ中心を原点 `(0, 0, 0)`、銃口方向を `-Z`（`survivor.glb` の `GunGrip` ソケットおよび既存 `game.weapons` の向きと完全一致）** に揃えること。
   - マズル位置（`Muzzle_Revolver`, `Muzzle_Rifle` 空ノードまたは定数）も正確に合わせる。
2. **ランタイム統合（`zombie-rogue/js/pipe_gun_visuals.mjs` + `actor_scene.mjs` + `index.js`）**：
   - `pipe_gun_visuals.mjs` で `pipe_guns.glb` を非同期ロードし、プレイヤーが `pipe_pistol`（手製パイプ・リボルバー）または `pipe_shotgun`（手製パイプ・ライフル）を構えているとき、原作ブロック銃メッシュの代わりに `PipeRevolver` / `PipeRifle` を `player.gunSocket`（`gunRig`）上に表示する（リコイルキック `game.kick` にも連動、他の銃や近接・暗殺中は自動切替）。
   - 原作 `zombie-tps/` は一切変更しない。`dispose()` でジオメトリ・マテリアルを確実に解放。
   - 既存テスト 458 件は無改変・総箱数 1,360 不変。
3. **テスト＆視覚検品（省消費：静止画 2 枚のみ）**：
   - `zombie-rogue/tests/pipe_guns_gltf.test.mjs` を追加し、`pipe_guns.glb` の存在・サイズ上限・`PipeRevolver` / `PipeRifle` ノード・グリップ原点＆銃口向き・ドローコール予算を検証。`node --test zombie-rogue/tests/*.test.mjs` 全件 pass を確認。
   - 静止画 2 枚のみ生成＆Vision 目視検品（動画不要）：
     - `zombie-rogue/docs/previews/sol35/pipe_guns_sheet.png`（Blender レンダリング：2 丁それぞれの側面・斜め 45 度・後ろ斜めのターンアラウンドシート）
     - `zombie-rogue/docs/previews/sol35/ingame_pipe_guns.png`（実ゲーム内でサバイバーが実際に構えている様子：手持ちグリップ位置・銃口向き・スケールに破綻がないこと）
   - 出荷コードにデバッグ用グローバル（`window.__zrDebug` 等）を残さないこと。
   - `sw-assets.js` / `WORK_REPORT.md` / `CURRENT_WORK.md` / `git commit` は親エージェントが行うため触らないこと。
