# 境界街 — 現在地（v1.5.0 / キャッシュ v7）

## 現在の仕様
- **ゼロスタート・ローグライク武装進行（`js/arsenal.mjs`）**：銃なし・木の棒1本・部品0・燃料0からスタート。手帳「武器」タブから近接（木の棒→くぎバット→鉄ハンマー→日本刀）や銃器6種（ハンドガン→ショットガン→ライフル→マグナム→スナイパー→ロケット）を1からクラフト。
- **オープンワールド＆クラン派閥抗争（`js/combat.mjs`, `js/humans.mjs`, `js/factions.mjs`）**：ゾンビ亜種6種＋人間の敵3種（山賊・盗賊・武装強盗）がランダム出現。人間敵は **鉄牙団／夜鴉組／廃鉄犬** の3クランに所属し、異クラン同士や人間 vs ゾンビが鉢合わせると自動で喧嘩・抗争を開始。
- **動的エンカウンター（`js/encounters.mjs`, `js/props3d.mjs`）**：山賊の物資キャンプ／投下物資クレート／三つ巴の小競り合いが街に自動生成（宝箱＋光柱表示）。制圧またはスニーク強奪で大量物資獲得。
- **ステルス＆ガジェット（`js/stealth.mjs`, `js/gadgets.mjs`）**：スニーク移動、視界コーン（ゾンビ＝黄、人間＝オレンジ赤＆広め）、背後ステルスキル、石ころ投げ（`G`・視線誘導）、煙幕展開（`X`・視線遮断＆再ステルス）、サプレッサー（消音18発）。
- **罠4種＆乗り物3種＆コンボバフ（`js/traps.mjs`, `js/vehicles.mjs`, `js/combos.mjs`）**：スパイク・電撃コイル・地雷・誘引スピーカー／武装バイク・戦車・戦闘ヘリ／連続暗殺・車両無双・罠の達人・大爆破の称号と移動速度バフ。
- **横持ち画面対応**：最上段中央情報バー、左アクションドック、手帳4タブ、セーフエリア＆画面回転追従。

## ファイル構成
- `zombie-rogue/js/index.js` / `combat.mjs` / `field.mjs` / `props3d.mjs` / `arsenal.mjs`
- `zombie-rogue/js/stealth.mjs` / `gadgets.mjs` / `traps.mjs` / `vehicles.mjs`
- `zombie-rogue/js/monsters.mjs` / `humans.mjs` / `factions.mjs` / `encounters.mjs` / `combos.mjs`
- `zombie-rogue/js/base.mjs` / `survival.mjs` / `scenery.mjs`
- `zombie-rogue/css/game.css` / `sw-assets.js`（`v7` / `1.5.0`）

## 動作確認手順
- `node --test zombie-rogue/tests/*.test.mjs`（88件）
