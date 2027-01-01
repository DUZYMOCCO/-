# 初号車「鴎」の塗装

v0.12.2-hearth で本編フィールドの鴎に採用。ガレージと他車は従来どおり。ORBIT Studio の [Nival の塗装](https://github.com/T800-ops/orbit-studio/blob/77d18aefaab3c4a45ab2e65c5bcdf6a1bc44dc4c/examples/nival/game/src/car.js) を参考に、既存の空色・太陽方向から光の帯を近似した。雲や建物を映す反射パスは使わない。パレットから塗膜を識別し、傷・錆・泥で反射を弱める。夜間や暗視では反射を追加しない。

- [制作・判定 Skill](skills/weathered-vehicle-paint/SKILL.md)
- [比較スクリプト](compare.py)：iron-harbor ルートから `python -B docs/paint/compare.py check`。Python、Playwright、Chrome、Pillow、NumPy が必要。試作前の Git 版と現在の版で、ロカを出て同じ位置・カメラ・時刻で描画を比較する。ローカルループバックのみ使用。
- `film`、`stills` で動画・静止画を生成可能（imageio-ffmpeg と Yu Gothic Bold が必要）。`bench` で録画と分けて計測。生成ファイルはコミットせず、不要なら作業終了時に削除する。

PC RTX 2070 SUPER、1280×720。試作の昼 p95 は 33.2→33.3 ms、夕・夜は 33.3→33.3 ms、描画回数中央値 91→91。昼の25 ms超は3走合計63→73回で、試行差か塗装の影響かは未判定。採用版でも同じ画角の描画回数・三角形数に差なし。iPhone実機は未測定。
