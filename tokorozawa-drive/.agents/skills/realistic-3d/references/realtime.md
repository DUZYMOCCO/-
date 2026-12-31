# 实时游戏与着色器

## 先验证玩家实际看到的东西

- 保留可交互版本。固定种子、输入序列、画幅、设备像素比、相机与质量档。走一次典型路线，再测试急转、贴近表面、跳落或刹停、暂停和重开。只测项目里实际存在的动作。
- 让模拟使用稳定步长或等价的时间一致性方案。对比不同显示帧率下的位移、碰撞和控制手感。区分模拟轨迹和最终显示姿态，必要时分别记录，避免拿插值后的脚对比未插值的地面。
- 物理世界与渲染网格共用地面高度和朝向。脚跟和脚尖分相检查，车辆核对轮胎半径、压缩行程、接触法线与滚动距离。轮胎正常滚动和手沿绳滑行时，不要把同一对材料点一直锁住。
- 大景先排查深度精度、层级切换和阴影随镜头跳动。检查纹理 mip、掠射角过滤、远距高频法线、片元噪声与反射。颜色纹理和数据纹理分开处理，避免重复色调映射。对水面或风雪先确认流向和遮挡，区分真实变化和采样闪烁。
- 固定视角、移动相机、移动物体各做一次短回放。逐项开关阴影、反射、抗锯齿和后处理定位成因。用最终构建验证输入、碰撞和性能。测量预热后的真实帧间隔，说明设备、分辨率和测试时长，不从离线录屏推断设备性能。

## JS 轨迹采样

把 `scripts/trace.mjs` 临时放到项目的测试目录并以模块导入。模块只在内存中记录值，导出后移除测试入口。以下片段假定使用 Three.js，标记都已按实际接触点放置。调用者提供递增的帧号和秒数，以及锁定状态。每次录制使用新的记录器。

```js
import { makeTrace } from './trace.mjs'

const trace = makeTrace(1) // 每个世界单位的米数
const pos = o => o.getWorldPosition(new THREE.Vector3())
const rot = o => o.getWorldQuaternion(new THREE.Quaternion())

function samplePose(frame, t, planted, elapsedMs, cut = false) {
  scene.updateMatrixWorld(true)
  trace.sample({
    frame, t, cut,
    points: { sole: pos(shoeMarker), deck: pos(deckMarker), eye: pos(camera) },
    rotations: { eye: rot(camera) },
    locks: planted ? { left: ['sole', 'deck'] } : {},
    dt_ms: elapsedMs
  })
}

function exportTrace() { return JSON.stringify(trace) }
```

用项目本身的测试入口将 `exportTrace()` 结果留在本地临时目录。原生 WebGL 或其他引擎可传世界坐标数组和四元数数组。GLSL 中的顶点形变需要共享的位移函数、着色器读回或独立观测，CPU 场景图可能看不到位移。采样在最终姿态求值后进行。切镜、传送或重生时标记 `cut`。暂停导致模拟时间不再前进时，结束本次采样再开始下一段。

`dt_ms` 只填写真实显示循环间隔，首帧可省略该字段。固定模拟步长、后台标签页、录制开销和开发调试器都会影响判断。不要把固定步长当作实测帧耗。用 [工具说明](checks.md) 解释结果。
