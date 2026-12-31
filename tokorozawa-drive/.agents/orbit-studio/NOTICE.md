# 作者、来源与依赖

ORBIT Studio 由 [@T800-ops](https://github.com/T800-ops) 创建。项目主页为 [T800-ops/orbit-studio](https://github.com/T800-ops/orbit-studio)。

Copyright (c) 2026 T800-ops and ORBIT Studio contributors

分发本项目的副本或实质性部分时，请保留 [LICENSE](LICENSE) 中的版权和许可声明。项目名称和标志的使用见[品牌使用说明](BRAND.md)。

本仓库中的 ORBIT 游戏工坊、realistic-3d 工作流、检测脚本、原创游戏代码、程序生成画面和原始合成音轨按 [MIT](LICENSE) 提供。第三方代码保留各自的许可与署名。

- 两个游戏 HTML 都打包了 Three.js 0.180.0 及其使用的辅助模块，源文件保留内联声明，另见 [Three.js 许可](examples/nival/game/THREE-LICENSE.txt)。
- 游戏源码生成车辆、地形、植被、天空和程序纹理。截图取自《暮雪拉力》两个版本，视频使用实机固定步长采样、程序合成声音和代码绘制的字幕。没有随仓库分发字体、商业素材库、API 密钥或个人服务配置。
- Python 图片分析依赖 NumPy、Pillow。视频分析使用本机的 FFmpeg 和 FFprobe。Blender 采样器在 Blender 内运行。esbuild 与 Playwright 用于打包或测试。安装依赖时请查阅各项目随附的许可。仓库不附带这些工具的安装包或浏览器二进制。
