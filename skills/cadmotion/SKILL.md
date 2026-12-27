---
name: cadmotion
description: 用 CadMotion 绘制二维剖面草图，读取用户手绘的装配关系，或用 build123d 实时建模机械装配与玩具白模。支持三维预览、设计批注、截图、尺寸与干涉检查、STEP、STL、分区白模 3MF。Use for CAD section sketches, interactive design review and live parametric modeling.
license: LicenseRef-MITNC-1.1. See LICENSE and the third-party notices in scripts/ui.
---

# CadMotion 实时建模辅助

## 先画剖面沟通

用户要亲自画图、确认安装位置或指定装配关系时，优先调用 `$cmdesign`，传入当前任务的输出目录与简短提示。用户要求从现有草图继续时带上 `-InputFile`。等待「完成」回执后读取 PNG 和毫米 JSON，一并核对尺寸与未确定项。仅需二维草图时直接打开设计器，跳过三维环境配置。用户提供了草图且要求代画时，尽量先转成可编辑的剖面，再让用户调整。具体字段与入口见[剖面草图](references/sketch.md)。

Windows 桌面版自带 Python 与 build123d。存在 `%LOCALAPPDATA%/CadMotion/Desktop/CadMotion.exe` 或 `CADMOTION_DESKTOP` 指定的便携目录时，优先使用该目录的 `CadMotionCLI.cmd` 执行下文的子命令，省略 `python -B $cm`。三维预览可直接用 `CadMotion.exe --preview <可信模型绝对路径>`。仅在没有桌面版或项目另有要求时配置外部环境。

## 先明确设计目标

根据用途和交付物选择流程。用户提到“多色”时，先判断颜色服务于哪个目标。

| 用途 | 设计依据 | 验收重点 |
| --- | --- | --- |
| 玩具、手办、摆件 | 轮廓、比例、表情与可独立涂色的外观区域 | 白模能看清细节，区域便于选择，用户能在 Bambu Studio 自行配色和匹配耗材 |
| 机械零件、工程装配 | 物理零件、功能、接口、制造方式与运动关系 | 尺寸、配合、间隙与装配路径正确，零件能独立修改、制造或运动 |
| 可动玩具、带机构的外壳 | 先按真实关节和装配关系划分物理件，再设计各件的外观区域 | 分别检查运动和涂色。保留活动间隙，按物理件分别交付白模 |

玩具彩模默认交付**可涂色白模**。把涂色边界做进几何，同色区域保持独立。由用户在 Bambu Studio 选择颜色、耗材与槽位。除非另有明确要求，省略预设色板、材料映射、AMS 分配、CMYK 配方和切片工程。

有配色参考时，用 `color_code` 标注色号与色名，`color_hex` 附上六位 HEX。分区名示例为 `10603 青色 #0086D6 · 头发`。优先采用用户给定值。推荐厂商色号时核对相应系列的色卡，使用色卡 HEX 并注明近似匹配。只有设计色值时可单独标注 HEX，未确定配色时保留部位名。详见[玩具白模](references/paintable.md)。

机械件的预览色用于区分零件、功能或运动关系。依照工程要求保留指定的材料或色号，保留独立零件和紧固件。颜色相同的件仍可独立运动，颜色变化本身也不足以决定分件。详见[机械建模与装配](references/modeling.md)。

## 设计评审

点评现有设计时，优先打开原模型并保留当前视角。用 `A` 或「批注」暂停运动，点击表面定位文字，拖动文字卡片排版。普通模式仍显示批注。「复制截图」把含当前视角和全部批注的 PNG 图片写入系统剪贴板，方便直接粘贴。浏览器拒绝写入时保留预览，允许重试或右键复制，禁止自动下载截图。二维草图的「完成」仍按任务输出目录交付 PNG 和 JSON。详见[批注与截图](references/review.md)。

## 实时协作

1. 将 `$cm` 指向本文件旁的 [scripts/cm.py](scripts/cm.py) 绝对路径。从项目目录运行 `python -B $cm doctor`。缺少环境时用 `setup`，白模导出需要 `setup --white`。详见[环境与预览](references/environment.md)。
2. 优先使用用户提供的模型和尺寸。保留原文件，在项目中迭代可编辑副本。可从 `new owl toy.py`、`new start plate.py`、`new carriage slide.py` 或 `new crank linkage.py` 开始。参考 STEP 可做实体检查，STL 仅作网格参考。
3. 交互建模时，首个可用轮廓完成后就运行 `python -B $cm preview toy.py`，向用户提供本机链接。保持服务运行，继续修改同一源文件，稳定零件名称和顺序，让预览自动刷新。每次重建都确认成功，错误时页面可能保留上一版。用户只要批处理、检查或导出时可跳过浏览器。
4. 用滑块试验比例或尺寸，把确定的值写回模型或以相同的 `--set` 参数导出。网页临时参数和手动试动不会自动写回源码。
5. 玩具使用 `white` 验证一体造型并生成白模。机械件使用 `check`、`--samples` 和 `--distance` 验证，再用 `export` 生成 STEP 或单件 STL。按[验证与交付](references/validation.md)区分已验证结果和待实测项。

只运行可信的 Python 模型。先检查来源不明的脚本及依赖。预览、检查、白模处理和导出均会以当前用户权限执行脚本，包括主入口。保存会触发重复执行，将外部写入和设备操作放在独立脚本中。
