# 二维剖面草图与建模交接

从三维窗口顶部的「剖面草图」进入，或用 `$cmdesign` 单独启动桌面程序。需要用户绘制时，避免先加载 CAD 内核。任务模式调用方式和输出回执见 `cmdesign` 技能。无桌面程序时，`python -B $cm sketch` 在浏览器打开独立画板，只用标准库。`python -B $cm sketch layout.json --output review.html --no-open` 可生成预填图纸、自带脚本的离线网页。在浏览器里「完成」走下载流程，不能保证写入指定目录。

## 数据约定

保存的 JSON 顶层为 `format: cadmotion-section-v1`、`unit: mm`、`title` 与 `items`。新建草图时应选择清晰基准。以原点为基准，X 向右、Y 向上，角度是逆时针度数。每个图元有唯一 `id`、`name`、`x`、`y`。物体基点为世界坐标，局部点先旋转再平移。用户提供的参考图比例可能不一致，按明确标注优先，假设可以记录到顶层 `assumptions` 数组。不要把沟通图当作已验证加工图。

| kind | 字段与含义 |
| --- | --- |
| rect | 从基点沿局部 +X 和 +Y 伸出 `w` 与 `h`。`mat` 可为 timber 实木木方、board 板材、plastic 塑料或 metal 金属。 |
| poly | 闭合轮廓。`pts` 为局部点，材料同矩形。 |
| sheet | `mat=metal`。`pts` 为开口的折弯中心线，`t` 是全厚，转角为示意尖角，不含折弯半径、展开补偿。 |
| pin | `mat=hardware`。`style` 为 pin、bolt 或 hole。杆沿局部 +X，`d` 直径，`len` 杆长，`rows` 排数，`pitch` 沿局部 −Y 的排距，`qty` 每排在剖面深度方向的数量。圆孔只表达孔位和直径。 |
| guide | `mat=guide`。两个局部端点表示基准线。 |
| dim | `a`、`b` 两个测量点，`axis` 为 x、y 或 aligned。`value_mm` 是从端点重算的读数，`x,y` 是尺寸线位置。 |
| note | `a` 为指向点，`x,y` 为文字引线转折点，`name` 支持多行，`align` 为 left 或 right。 |

标注点用 `[X,Y]` 表示。吸附时多出两项 `[X,Y,图元ID,节点键]`。`v0` 等为顶点，`m0` 等为边中点，`s0` 等为钣金外沿，`center` 为矩形中心。`sketch_geometry.js` 定义节点规则。载入时会按引用重新计算。只掌握绝对位置时用两项坐标。输出时请核对尺寸基准、厚度和每排数量，并检查 PNG 标签是否遮挡。需要三维模型时，再核实剖面以外的深度、连接方式、孔径和装配余量。
