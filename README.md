# CadMotion for Codex

CadMotion 帮助用户和 Codex 从一张剖面草图开始讨论设计，再用 build123d 实时建模和评审。可在桌面窗口或浏览器中预览，修改脚本并保存即可更新。

## 剖面草图与桌面版

![层板、木方、折弯支架与塑料挡块的剖面草图](docs/sketch.png)

从三维窗口点「剖面草图」，或在已安装桌面版的电脑上调用 `$cmdesign`。拖出实木木方、板材和塑料件，逐点绘制斜坡或折弯钣金，放置销钉、螺钉和孔位。点击端点标注尺寸。移动或改变部件尺寸后，吸附的尺寸与引线会跟随。

Windows x64 桌面应用内置 Python 和 build123d。绘图窗口直接由 Electron 运行。其他程序可传入 `--output-dir`、`--name`、`--prompt` 和已有的 `--input` 草图。点击「完成」后自动写出高清 PNG、结构化毫米 JSON 和完成回执。请阅读[桌面版打包和调用说明](desktop/README.md)及[数据格式](skills/cadmotion/references/sketch.md)。

仅需浏览器版时，直接打开 [sketch.html](skills/cadmotion/scripts/ui/sketch.html) 的本地副本并保留同目录脚本与样式。也可用 `python -B cm.py sketch --output drawing.html --no-open` 生成单文件离线版。浏览器按下载设置保存文件。

## 按用途选择设计目标

| 设计对象 | CadMotion 的任务 | 交付 |
| --- | --- | --- |
| 玩具、手办 | 做好造型、表情和涂色边界。按眼圈、瞳孔、饰品等部位划区，由用户在 Bambu Studio 自行涂色和匹配材料 | 带命名区域的无材料 3MF 白模，或供表面涂色的一体 STL |
| 机械零件 | 按真实零件保留尺寸、配合与装配关系。用颜色区分功能或体现用户指定的材料 | STEP 装配、逐件 STL 和所需的检查结果 |
| 可动玩具 | 按真实关节拆分物理件，给每件设计涂色区，复核组装与行程 | 分件白模与运动预览 |

![直线滑台示例在远端工位的 CadMotion 预览](docs/cadmotion.png)

## 材料与外观

在三维预览的「示例」中打开「材料与面板印刷」。选中零件后点右侧「材料与外观」。可按对象指定材料、查阅数据来源和试验条件。支持多选批量修改。21 张离线材料卡覆盖拓竹 PLA Basic、PETG Basic、ABS、PA6-GF 干态与湿态，以及铜、黄铜、铝合金、钢、亚克力、玻璃、FR-4 基板和电子封装陶瓷。

![材料、双色图文与透光视窗](docs/materials.png)

外观可调颜色、纹理、金属度、粗糙度、清漆、透明度和透光类型。使用「图文 / UV」导入图片、设置文字分色和白墨打底。厚度为 0 时使用贴花，正值沿平面法线生成可见的立体图文。右上角菜单可导出 GLB 和材料 JSON。STEP、STL 和白模仍按原 CAD 实体导出。

材料报告包含来源、单位、打印方向、实测覆盖和缺失项。力学及热湿长度变化仅作单因素估算，未提供有限元求解。查看[材料说明与脚本示例](skills/cadmotion/references/materials.md)了解标定方法、缺省值与输出边界。

## 多页展示

在三维窗口左侧点「添加页」或顶部「打开文件」，可一次选中多个 STEP、STP、STL 或可信 Python 模型。每个文件独占一页。左侧缩略图显示模型和页码，右邻的模型树只对应当前页。点缩略图切换，拖动排序，点右上角的方格查看全部页面。也可以用 Page Up 和 Page Down 翻页。窗口较窄时点左上角的侧栏按钮展开页面。

![多页缩略图栏和当前模型](docs/pages.png)

切页会暂停播放，保留各页的视角、缩放、零件显隐、剖切、参数和时间轴位置。再次打开同一文件会选中已有页。点缩略图右上角的 × 关闭页面，源文件和已保存的批注、量尺都会保留。页面列表属于本次预览，关闭服务后需重新选择文件。

命令行可在同一个预览命令后连续给出多个文件路径。

~~~powershell
python -B $cm preview .\plate.step .\cover.stl .\slide.py
~~~

## 三维视角

按住左键上下拖动，可以连续翻过模型顶部或底部。翻到背面后，横向拖动仍沿屏幕水平方向旋转。右键拖动平移，滚轮或中键上下拖动缩放。

按 **F** 保持当前朝向并让可见零件适配窗口。按 **H** 恢复等轴视图。点击坐标轴的正端或负端可切换到对应的正交视图。

## 三维智能量尺

按 **M** 后悬停即可读数。面显示扣除孔洞后的面积，直线边及其中点显示整条边长，圆边和圆心显示直径。圆弧还显示弧长，圆柱面同时显示面积和直径。点选第一项后，读数暂留在右侧，便于与第二项比较。网格近似值带 ≈。

顶部「量尺」和「批注」右侧各有一个眼睛。点眼睛只切换对应标注的显示，点左侧按钮进入或退出工具。两种标注可单独查看，也可同时隐藏。量尺眼睛与侧栏的「隐藏量尺」同步。

按 **M**，把鼠标移到零件上，等吸附提示出现后依次点选两处。可跨零件、混合选取点、边与面。量孔距用两个圆心，量净空用两条边或两个面。完成后读数留在模型上，拖动读数即可排版。

![同一模型上独立显示孔距、空间对角线与滑块间隙](docs/ruler.png)

每把量尺和每条关联批注都可独立显示直线距离、X、Y、Z，支持全显和全隐。复制截图保留这些选择。几何含义、吸附控制和保存方式见[智能量尺](skills/cadmotion/references/ruler.md)。

## 批注与截图

模型树只展示「组 → 主体 → 对象」。点每层右侧的眼睛切换可见性，点名称折叠或展开。右键行名可编辑本级标签。对象可改组和主体。用树外的「标签」面板跨组显示或隐藏全部匹配对象。部分显示时点击隐藏全部，Shift+点击全部显示。详见[装配分类](skills/cadmotion/references/modeling.md)。

在批注里选「平面」，鼠标移到零件表面时会像量尺一样高亮整个面，点击后建立参考平面。移到空白处会清除高亮。按 **V** 可悬停预览可复用的平面，点选文字、引线、笔迹、箭头或参考平面。设计批注栏将参考点与参考平面并列显示。文字直接挂在参考点下，画笔和箭头挂在参考平面下。选中已有平面后可继续绘图，切换到「文字」会独立拾取参考点。

画笔和箭头按参考平面的深度显示。零件挡住笔迹时，只有露出的部分可见、可点选。右侧「设计批注」中，点一条批注旁的眼睛可以单独隐藏它，点参考平面旁的眼睛可同时收起该平面的画笔和箭头。恢复平面会保留各条批注原来的开关。

![三级模型树、独立标签和共享参考平面的批注](docs/assembly-review.png)

把模型转到想讨论的角度，按 **A** 或点击「批注」。点选零件表面写下意见，拖动文字卡片排版，也可以用画笔圈出细节、用箭头指向修改位置。点击「完成批注」后，锚点跟随零件移动，文字始终水平朝向屏幕。

![直线滑台的批注示例，三条定位文字、一处圈画和一个箭头](docs/review.png)

点击「复制截图」将当前模型画面和批注写入剪贴板，按 Ctrl+V 即可粘贴。单条隐藏和按平面隐藏的批注不会出现在截图或附注中。顶部眼睛只临时收起批注，不影响截图。视野外、所属零件隐藏或放不下的内容会列在图片下方。桌面版使用系统剪贴板。浏览器拒绝写入时会保留原图，供右键复制或重试，整个过程不自动下载截图。

自己的模型会在同目录生成 `模型文件名.cadmotion.json`，重新打开时自动恢复。内置示例的批注只在本次服务中保留。详见[批注与截图](skills/cadmotion/references/review.md)。

## 安装

将下面这句话发给带有 Skill Installer 的 Codex。

> 请用 $skill-installer 从 GitHub 的 zmcity/cadmotion-skill 安装 skills/cadmotion 和 skills/cmdesign。

第二个技能负责快速打开桌面窗口。桌面版单独打包，安装技能不会自动下载可执行文件。没有预装桌面版时可按[构建说明](desktop/README.md)准备程序。

下一轮对话中试试这个任务。

> 用 $cmdesign 让我画一张层板和托架的位置图，完成后核对排距和板厚。

> 用 $cadmotion 设计一只猫头鹰手办，先打开实时预览。眼圈、眼珠和高光分别保留涂色区，交付白模，我在 Bambu Studio 中自己选耗材。

> 用 $cadmotion 设计一套行程 40 mm 的滑台，先预览运动。把单侧间隙设为 0.30 mm，检查往返过程并导出远端 STEP。

可安装目录为 [skills/cadmotion](skills/cadmotion)。需要复现特定版本时，将安装链接中的 `main` 换成提交号。若本机已有同名技能，先检查有无本地改动并保留备份，再安装更新。

## 外部 Python 环境试用

准备 64 位 CPython 3.12 至 3.14。首次配置需要网络，自动优先使用 uv，也可通过 `setup --pip` 使用标准 venv 和 pip。专用环境与项目源文件分开放置。预览使用支持 WebGL 2 的浏览器，命令行检查可在无图形界面的环境运行。

在已安装技能的 Windows 电脑上进入自己的项目目录，运行下列 PowerShell 命令。

```powershell
$root = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$cm = Join-Path $root 'skills/cadmotion/scripts/cm.py'
python -B $cm setup --white
python -B $cm doctor
python -B $cm new owl toy.py
python -B $cm preview toy.py
```

另开终端，设置同样的 `$cm` 路径并进入同一项目目录。导出需要的格式。

```powershell
python -B $cm white toy.py toy.3mf
python -B $cm white toy.py toy.stl
```

`white` 按造型语义组织区域，输出时忽略预览色。3MF 保留一个对象及其命名部位，不含打印机、耗材或 AMS 配置。STL 将各造型体融合成连续外壳。详见[玩具白模指南](skills/cadmotion/references/paintable.md)。仅做机械建模时使用 `setup` 即可。

需要对照色卡时，可写 `show(hair, name="刘海", region="头发", color_code="10603 青色", color_hex="#0086D6")`。Bambu Studio 对象树中会显示 `10603 青色 #0086D6 · 头发`。CadMotion 支持按色号或 HEX 搜索。两项均为可选提示，同色部件仍可独立选料。

直接从仓库运行时，将 `$cm` 设为仓库下 `skills/cadmotion/scripts/cm.py` 的绝对路径。macOS 或 Linux 可使用以下命令。

```bash
cm="${CODEX_HOME:-$HOME/.codex}/skills/cadmotion/scripts/cm.py"
python3 -B "$cm" setup
python3 -B "$cm" new start plate.py
python3 -B "$cm" preview plate.py
```

调整安装板以后，在另一个终端用相同的 `cm` 路径核对设计并导出机械件。

```bash
python3 -B "$cm" check plate.py --set '孔径=12'
python3 -B "$cm" export plate.py plate.step --set '孔径=12'
```

| 模板 | 对应场景 | 关键操作 |
| --- | --- | --- |
| [owl](skills/cadmotion/scripts/examples/owl.py) | 玩具白模 | 调整眼距，导出九个命名涂色区或连续外壳 |
| [start](skills/cadmotion/scripts/examples/start.py) | 参数化安装板 | 调宽度和孔径，导出单件 |
| [carriage](skills/cadmotion/scripts/examples/carriage.py) | 往复滑台 | 移动到远端、拆解、反向装配，复核两件的间隙 |
| [crank](skills/cadmotion/scripts/examples/crank.py) | 曲柄滑块 | 改曲柄半径和连杆中心距，查看运动读数 |

## 使用边界

只打开可信 Python 脚本。预览、检查和导出会以当前用户权限执行脚本。预览默认监听保存事件并重新执行代码。服务仅绑定回环地址，关闭标签页后仍在运行。可从菜单停止服务或在启动终端按 Ctrl+C。

STEP 支持实体操作，STL 按网格预览。浏览器检查当前可见件所在的一帧。命令行采样检查普通运动时间轴，分步拆装独立播放。采样结果不能保证两帧之间无干涉，也不能代替实物装配和载荷测试。

详见[环境与预览](skills/cadmotion/references/environment.md)、[建模与装配](skills/cadmotion/references/modeling.md)和[验证与交付](skills/cadmotion/references/validation.md)。

## 开发验证

用 CAD 解释器运行 `python -B tests/materials.py` 检查材料卡、单位、估重和覆盖记录。用带 Playwright 的解释器运行 `python -B tests/materials_browser.py <CAD解释器路径>` 验证热湿标定、图文、厚度、保存重开、材料报告和 GLB。前端依赖固定为 Three.js 0.174.0 和 three-mesh-bvh 0.9.0，可在依赖所在目录用 esbuild 0.25.12 对 `vendor-entry.js` 执行 `--bundle --format=esm --minify --legal-comments=eof`，输出为 `three.js`。

用带 Playwright 的解释器运行 `python -B tests/pages_browser.py <CAD解释器路径>`，验证缩略图、排序、同名文件、页面切换、视角与参数隔离、错误恢复和关闭页面。

`python -B tests/assembly_browser.py <CAD解释器路径>` 使用 Edge 和 Playwright 验证三级显隐、标签继承、参考平面复用和批注选取。

`node tests/ruler_metrics.mjs` 检查旋转、缩放、圆弧、圆柱和网格的吸附读数。`python -B tests/ruler.py` 覆盖六种点线面组合、圆心与圆弧、装配运动、网格与保存格式。用带 Playwright 的解释器运行 `python -B tests/ruler_browser.py <CAD解释器路径>` 验证吸附、显示开关、批注关联、移动更新与剪贴板图像。

用带 Playwright 的解释器运行 `python -B tests/sketch_browser.py`，覆盖绘制、吸附、尺寸联动、撤销、保存与重开。安装 playwright-core 后，可用 `node tests/desktop.cjs <CadMotion.exe 路径> <新的测试目录>` 验证 Windows 桌面交付、取消和内置 CAD 服务，包括四元数连续翻转、视角适配和复位。

`python -B tests/occlusion_browser.py <CAD解释器路径>` 使用 Edge 和 Playwright 检查部分遮挡、背面、点选、单条和平面显隐、撤销、重开与截图。

`python -B tests/review.py` 检查批注存储和文件隔离。端到端测试额外使用 Edge 和 Python Playwright。用安装了 Playwright 的解释器运行 `python -B tests/review_browser.py <CAD解释器路径>`，可在临时项目中验证画板交互、姿态切换、文件重开、PNG 复制和拒绝授权后的重试。自动化测试使用内存接收图片，避免覆盖用户已有的剪贴板。

配置 `setup --white` 后，使用同一 CAD 解释器运行 `python -B tests/white.py`，检查区域命名、体积、整体外壳和工程零件保护。

用 `doctor` 返回的 `executable` 作为解释器，从仓库根目录依次运行 `python -B tests/geometry.py`、`python -B tests/motion.py` 和 `python -B tests/watch.py`。覆盖几何识别、STEP 与 STL 回读、参数变化、运动插值、碰撞、错误恢复和文件监听。当前实测平台为 Windows x64、CPython 3.14、build123d 0.15.0 与 Edge。

## 许可

项目自有代码使用 [MITNC-1.1](LICENSE)，即 [MIT + No Capture](https://github.com/the-shop/mitnc/tree/v1.1) 源码可用许可，含特定适用限制。安装目录也附带完整许可。

浏览器本地资源 `three.js` 由 [vendor-entry.js](skills/cadmotion/scripts/ui/vendor-entry.js) 打包，包含 Three.js 0.174.0 和 three-mesh-bvh 0.9.0。它们分别保留原有的 [Three.js MIT 许可](skills/cadmotion/scripts/ui/THREE-LICENSE.txt)与 [three-mesh-bvh MIT 许可](skills/cadmotion/scripts/ui/BVH-LICENSE.txt)。另行安装的 Python 依赖遵循各自许可。
