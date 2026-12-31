# 检测工具

从本次加载的 SKILL.md 所在目录取得绝对路径作为 `SKILL`。以下命令从项目临时目录运行。脚本只处理本地数据。检查结果写到标准输出，使用新的报告名。退出码 0 表示完成计算。看报告中的样本覆盖、异常和未检查项再给结论。

## 动作、相机与接触

```sh
python3 "$SKILL/scripts/motion.py" trace.json --contact-mm 8 --speed 15 --accel 120 --turn 720 --fps 60 --top 8 > motion-report.json
```

依赖 Python 3.9+ 标准库。可用 [Blender 采样器](blender.md) 或 [JS 采样器](realtime.md)，也可直接生成下面的结构。

```json
{
  "version": 1, "units": "m",
  "frames": [
    {"frame": 0, "t": 0, "points": {"p": [0, 1, 0], "q": [0, 1, 0]}, "locks": {"grip": ["p","q"]}},
    {"frame": 1, "t": 0.02, "points": {"p": [0.05, 1, 0], "q": [0.04, 1, 0]}, "locks": {"grip": ["p","q"]}}
  ]
}
```

- 帧号 `frame` 和秒数 `t` 都严格递增。`points` 为世界坐标，`rotations` 可选，值为同一顺序的世界四元数，约定 [x,y,z,w]。同一镜头内保持轨迹名集合不变。`cut: true` 仅断开前后运动差分。选定的采样段内按实际时间计算，`missing_ranges` 提醒有未采样的帧。
- `locks` 只在应当重合的时刻提供。两点间欧氏距离是接触标记误差，不能区分滑动、悬空或穿入方向。缺少标记时没有接触结论。穿透深度另查有符号距离、碰撞体或网格。高速、抓握和遮挡变化处逐帧看。
- `speed` 为米/秒，`accel` 为米/秒²，`turn` 为度/秒，`contact-mm` 为毫米。按模型比例、用途和速度调阈值。示例参数只用于初筛。高速车辆与慢速角色可分组检测。`peaks` 给出峰值，`suspect_counts` 统计全部超限样本，`suspects` 每类仅列最突出的若干项。加速度取相邻两段速度之差，标为后一段的终点帧，回看前两帧。
- `dt_ms` 是可选的实测帧间隔。按 `--fps` 设定帧预算，看 `frame_time` 中位数、第 95 百分位、超预算次数和慢帧。`run_count` 是连续超预算区间总数。`longest_runs` 按长度列出前 `--top` 段，含起止帧和帧数，缺帧、无计时或切镜会切断区间。核对样本量。`unchecked` 表示没有相应输入或样本不足。

## 明暗、偏色与闪烁

```sh
python3 "$SKILL/scripts/picture.py" frame.png --reference ref.png --edge 960 --roi 0.1 0.45 0.5 0.4 > tone.json
python3 "$SKILL/scripts/picture.py" take.mp4 --start 48 --frames 48 --reference ref.mp4 --ref-start 24 --edge 320 > temporal.json
```

需要 Python 3.9+、NumPy、Pillow。视频还需 PATH 中有 FFmpeg 和 FFprobe。输入使用相同显示变换的 8 位 SDR 成片或静帧。静帧先按目标背景合成透明区域。优先分析恒定帧率的短片段。视频可用 MP4、MOV、M4V、MKV、WebM 或 AVI，无需转存整套帧。没有参考就省略参考相关选项。缺依赖时优先选现有环境，无法运行的项目用人工回看并说明。

- `--start`、`--ref-start` 从各自视频第 0 帧开始计数。默认各取至多 48 个连续帧。选择接触、急转、细纹理等窗口，按镜头切分。帧数以实际解码为准。`--edge` 限制分析长边，默认 320 像素。细绳等区域单独裁取后提高分辨率，另看原尺寸。
- `--roi` 为归一化的左、上、宽、高，参考默认沿用，可用 `--ref-roi` 指定另一位置。避开黑边、字幕与无关背景。不同构图选择材质和受光相近的区域。
- `tone` 是逐帧统计的中位数。按显示 RGB 加权计算亮度近似值 0–255，报告第 1、50、99 百分位、接近纯黑或纯白的面积百分比、最暗两成像素的 R−G 和 B−G。仅用于同条件比较，不能当作物理照度。`tone_delta` 是本版减参考。
- `temporal` 用双向金字塔 Lucas–Kanade 光流对齐相邻帧，剔除越界和往返不一致的像素。有效区域不足或疑似切镜时跳过。对照 `evaluated`、`pairs`、`coverage` 和 `skipped_counts`，未对齐的区间另看。`top_texture` 是高频残差最大的帧对，`top_shift` 是整体亮度偏移最大的帧对，帧号指后一帧。两者即便全零也会排序。至少 6 对有效样本时，`spikes` 按片段内中位数和绝对中位差标出孤立突变。
- `temporal_p95_delta` 只在分析尺寸、帧数和平均帧率一致且没有跳过帧对时输出。仍要检查视角、运动量与压缩是否相当。持续闪烁可能不触发突变，另看 `texture`、`texture_p95` 和同镜头基线。平坦区域、遮挡、快速运动、反光、曝光变化和有意特效都可能干扰判断。该工具不自动修改画面。
