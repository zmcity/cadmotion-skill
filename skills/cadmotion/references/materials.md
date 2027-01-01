# 材料、外观与 UV 图文

## 实际操作

打开三维预览，在「示例 → 材料与面板印刷」试用。要长期保存，先把示例复制到项目，例如 `cm.py new finishes panel.py`。示例的修改只保留到当前服务结束。

1. 在模型树或视口选对象，点右侧「材料与外观」。也可用右上角菜单打开。顶部列表切换对象。Ctrl 多选可以批量改材料或外观，图文在单个对象上编辑。
2. **材料**里选牌号，核对来源、制样、方向与状态。灰色占位数是资料值，留空恢复。实测值可按对象覆盖，注明来源、批次、工艺和条件。编辑期间的临时修改用「应用」保存，「取消」撤回，「恢复原设定」再应用可去除对象覆盖。
3. **外观**里选颜色与纹理。拉丝、车削、喷砂、打印层纹、短纤维和玻纤编织按对象局部坐标生成，尺寸用 mm。粗糙度、金属度、清漆、透明度和透光量独立控制。清透、着色和磨砂模拟非金属透光。光学厚度用于计算折射与衰减，不改变实体。纹理和光学参数是显示预设，未按具体批次测色或测光。
4. **图文 / UV** 里添加文字或本地 PNG、JPEG、WebP。选择一段文字，挑颜色后点「选区上色」。没有选区时改整段颜色。编辑文字会清除逐字配色。透明底图片适合不规则标识。可以启用白墨打底、局部光油和背印镜像。背印时要选实际背面。
5. 用六个轴向外表面或「点选模型面」定位，轴向默认原点是包围盒对应面的中心，点选时以点击位置为原点。横移、纵移和宽高用 mm，旋转用度。按共面三角形裁切，避开开孔。仅适用于平面，曲面不自动展开。纹理跟随对象运动。图层眼睛单独显隐。
6. **图文厚度**为 0 时在原面显示，正值沿面法向建立顶面、底面与侧壁，计入预览外形尺寸。浮雕根据透明通道离散轮廓建网格，最长方向最多 448 个采样单元，细线和透明边缘可能近似。用于展示和 GLB，不属于 B-rep 实体、精确量尺、干涉检查、质量、STEP、STL 或白模 3MF。需要生产几何时另建实体并验证。

## 交付与文件

- 覆盖记录放在模型旁的 `<模型文件名>.cadmotion-materials.json`。每条按唯一对象名匹配，优先于脚本设定。移动文件时一起携带。重命名、换面或重新定位模型后核对贴图。图层图片内嵌，文件包含图像数据，分享前检查。每个对象最多 32 层，图像编码后单层最多 8 MiB，每份覆盖记录最多 24 MiB。界面导入会等比缩至最长边不超过 1536 像素。
- 「导出外观与图文 GLB」输出当前姿态可见网格，单位转换为米并转为 Y 向上。含基础 PBR 参数、透明度、图文贴图和凸起网格。过程纹理参数保存在节点附加数据中，第三方查看器不自动运行 CadMotion 的着色器。不同查看器对透光和共面贴花的表现可能不同。装配树、参考几何、量尺、剖切和批注仍由 CadMotion 管理。
- 「导出材料数据 JSON」导出全模型原始物性、试验来源、用户补录值、有效值、单位、缺失项和未匹配对象名，不包含图片二进制。命令行可执行 `python -B $cm materials panel.py --report materials.json`。目标使用新文件。报告里的实心估重用未变形 CAD 体积和密度，不含图层、填充率、孔隙、焊料或未建模附件。网格或缺密度时留空。

## 脚本示例

```python
from build123d import Box
from cadmotion import show, material_library, png_texture

show(Box(100, 60, 3), name="显示面板", material="pmma-gs",
     appearance={"color":"#D8F3F5", "optics":"clear", "ior":1.49, "thickness":3},
     layers=[{"kind":"text", "face":"+Z", "text":"AB 面板", "width":42, "height":9,
              "x":0, "y":16, "color":"#153E56", "colors":["#FF7322", "#17998C"],
              "uv":True, "white":True, "gloss":True, "thickness":0.15}])
# 图片层用 kind="image" 和 image=png_texture("logo.png") 替代文字字段。
# material_library()["materials"] 返回可用的代号、资料、条件和外观预设。
```

`appearance` 的 `texture` 可选 `smooth / satin / brushed / machined / fdm / fiber / weave / grain`，`scale` 为节距，`rotation` 为方向。`optics` 可选 `solid / clear / tinted / frosted`。`roughness / metalness / opacity / transmission / clearcoat` 范围 0 到 1，界面透明度为 1 减去 opacity。颜色优先级依次为外观颜色、模型明确给出的颜色、材料默认色、原始预览配色。图层坐标 `face` 选 ±X、±Y、±Z，或 `picked` 配合零件坐标下的 `origin` 和单位 `normal`。

## 工程参数与边界

- 材料可以给代号或字典。例 `material={"id":"pa6-gf", "axis":"Z", "angle":0, "values":{}, "source":"试样批次与制备条件"}`。axis 表示打印层法向或层压板厚度方向，angle 是面内方向的记录。当前不自动旋转本构张量。
- 官方试样中的 XY 面内值和 Z 层间值分开。XY 不能补全正交各向异性的三个方向。PA6-GF 干态和湿态是两张卡，湿态只录入注明为湿态的项目。材料分散值照原表记录，未推断为设计限值。FR-4 为具体基材，不能代替整块有铜线路的 PCB。
- 「长度变化 · 估算与标定」支持单轴弹性、线性热胀、湿胀。单轴弹性为 ΔL = FL/(EA)，力用 N，截面积用 mm²，模量用 MPa。热胀为 ΔL = L₀ α ΔT × 10⁻⁶。湿胀可选 ΔRH 百分点或含水质量分数变化的百分点，各自使用对应系数，不能互换。系数单位均以 µm/m 为应变基准。可输入试样初始长度、环境变化和实测长度差反算系数。应保持另一环境量不变并等到状态稳定，记录温湿区间及方向。
- 吸水率不是尺寸变化率。热变形温度、玻璃化温度和打印收缩也不能换算线膨胀系数。四款拓竹耗材未查到牌号匹配的热湿线胀系数，保持「待测」。同类树脂文献只供比较。缺值不取零，不自动用于估算。缺少泊松比、剪切模量、完整方向常数、温湿度依赖、塑性和疲劳等数据时，不能把材料报告直接用作求解输入。当前版本不执行有限元计算。

## 数据来源

各卡内含原始链接和条件。打印材料采用拓竹 [PLA Basic V3.0](https://wiki.bambulab.com/filament-acc/abs-asa-pc/bambu_pla_basic_technical_data_sheet.pdf)、[PETG Basic V3.0](https://store.bblcdn.com/s7/default/696ec1d873084d049c735f3defc4610c/Bambu_PETG_Basic_Technical_Data_Sheet.pdf)、[ABS V3.0](https://wiki.bambulab.com/filament-acc/abs-asa-pc/bambu_abs_technical_data_sheet_v3.pdf)、[PA6-GF V1.0](https://wiki.bambulab.com/filament-acc/absgf-pa6gf/bambu_pa6-gf_technical_data_sheet.pdf) 和 [PA6-GF 湿态对照](https://us.store.bambulab.com/products/pa6-gf)。面板和电子材料分别采用 [PLEXIGLAS GS/XT](https://www.plexiglas.de/files/plexiglas-content/pdf/technische-informationen/211-1-PLEXIGLAS-GS-XT-EN.pdf)、[Pilkington ATS-129](https://www.pilkington.com/-/media/pilkington/site-content/usa/window-manufacturers/technical-bulletins/ats-129---properties-of-soda-lime-silica-float-glass.pdf)、[Isola 370HR](https://www.isola-group.com/pcb-laminates-prepreg/370hr/) 和 [KYOCERA 封装基材](https://global.kyocera.com/prdct/semicon/search_material/detail/material_property.html)。金属按具体状态查阅材料卡内的 Copper Development Association、MatWeb 或 AZoM 链接。
