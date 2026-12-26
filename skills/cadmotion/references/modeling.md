# 机械建模与装配

## 机械件的配色目标

先按结构、载荷、基准面和装配路径划分物理件。标清单侧间隙和直径差。预览中可以给运动件、固定件、警示区或不同材料设置区分色。保存用户指定的功能色、物料、表面处理与版本信息，避免从屏幕 RGB 反推耗材规格。需要多色标记、嵌件或双色包胶时，按真实工艺设计界面，核对薄壁与配合公差。

举例来说，滑块和导轨即使采用同种颜色也要各自建模。手柄上的撞色标记可以独立显示，但不能改变手柄外形或干涉行程。保留 STEP 装配层级中需要的零件标识，并按实体分别导出制造文件。禁止把活动件通过白模融合成一个整体。涉及玩具外观时，按[玩具白模](paintable.md)设计各个物理件的表面。

## 定义零件

以毫米、角度和秒为单位。声明坐标系与装配基准，把尺寸集中为具名参数。build123d 的 Box 与 Cylinder 默认居中，圆柱首参为半径。通孔刀具体应越过两个端面，防止共面残留。先做主体和配合特征，核对截面后再倒角或圆角。

- [安装板](../scripts/examples/start.py) 展示布尔切孔和 `slider`。整数参数会取整，需小数时使用浮点步长。标签唯一，默认值在上下限内。改变参数后检查孔边余量及极端值。
- [直线滑台](../scripts/examples/carriage.py) 展示装配间隙、父子件和分步拆装。两根导轨之间的距离等于滑块宽度加两倍单侧间隙。示例省略紧固和导向约束，适合作为建模起点。
- [曲柄滑块](../scripts/examples/crank.py) 从曲柄角与连杆长度推导滑块位置，保持连杆孔距。计算其他机构时也应让读数与运动共用同一个驱动函数。

查看器依次使用显式注册的 `show(...)`、无参数 `preview()` 返回值和 `result`、`assembly`、`model`、`part` 等变量或末尾几何表达式。使用了 `show` 就显式列出每个需要展示的零件。布尔结果可由多个实体组成，若需要逐件检查，请按物理零件分别命名。辅助包络可设 `check=False`，并说明其用途。

## 运动接口

```python
from build123d import Box, Pos
from cadmotion import show, timeline, turn, slider, readout

angle = slider("开启角", 95, 30, 120, 1, "°")
timeline("翻板", duration=3, markers=[(0, "合上"), (1, "打开")], samples=121)
show(
    Pos(20, 0, 0) * Box(40, 30, 3),
    name="翻板",
    axis=(0, -1, 0),
    pivot=(0, 0, 0),
    motion=turn(angle),
)
show(Pos(35, 0, 3) * Box(4, 15, 3), name="拉手", parent="翻板")
readout("转角", lambda t: angle * t, unit="°", digits=1)
```

- 初始几何使用世界坐标，所有回调的 `t` 在 0 到 1 之间。`timeline` 的 `duration` 为播放秒数，`start` 是默认姿态。`markers` 和 `samples` 决定关键帧。`section=('Y', 0.5)` 表示沿 Y 在包围盒中点剖切。
- `slide(direction, travel)` 按单位化方向平移。`turn(degrees)` 使用 `show` 上的轴和支点。常数随 t 线性增长，回调返回该时刻的总位移或角度。复合运动可传 `motion=lambda t: pose(xyz=(0, 0, 5*t), angle=90*t)`。
- 先围绕支点缩放和旋转，再平移，最后应用父件变换。父件应先声明且名称唯一。子件随父件运动，额外驱动只写相对运动。`group` 控制分组，`color` 可用十六进制颜色，`explode` 表示分解位移。
- `cached(factory, *args)` 仅用于按参数生成的只读几何。把外部依赖值传为实参，避免读取过期缓存。

## 分步拆装

用 `sequence([...])` 注册拆除顺序。装配反向播放。每步提供 `title`、反向提示 `back`、秒数 `duration` 和 `actions`。如 `dict(i=2, v=(0,0,15), take=True)` 表示第 3 件沿世界 Z 移动 15 mm 后隐藏。索引按展开后的模型树叶件从 0 开始，最稳妥的写法是每次 `show` 注册一个零件。动作从参考几何开始，移动量逐步累加。父件与子件要同步拆除时，把两件都列入该步。旋转路径见 [cadmotion.py](../scripts/cadmotion.py) 中的 `sequence`。
