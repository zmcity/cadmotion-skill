---
name: cadmotion
description: 用 CadMotion 与 build123d 创建、修改和验证参数化机械零件、3D 打印件和装配体，预览 STEP、STL 与 Python CAD，模拟关节运动、分步拆装，检查配合间隙与干涉，导出 STEP 和 STL。Use for parametric CAD, mechanical assemblies, motion and fit checks.
license: LicenseRef-MITNC-1.1. See LICENSE and the third-party notices in scripts/ui.
---

# CadMotion

## 开始工作

将下文的 `cm.py` 解析为本文件旁的 [scripts/cm.py](scripts/cm.py) 绝对路径。命令从用户的项目目录运行。模型、报告和导出文件写入项目。保留用户已有的源文件与版本，内置示例通过 `new` 复制后再改。

- 首次使用或解释器变化时运行 `python -B <cm.py> doctor`。缺少专用环境时运行 `python -B <cm.py> setup`，完成后确认 `ok` 为真。安装失败、平台选择和预览启动方式见[环境与预览](references/environment.md)。
- 预览、检查和导出都会以当前用户权限执行 Python 模型，包括主入口和同目录导入。先检查来源不明的代码及其依赖。只运行可信脚本。预览会在保存时重复执行，耗时导出、外部写入与设备操作应放在独立脚本中。
- 已有 STEP 可直接做实体检查。STL 可查看网格。若要求精确改孔、测量实体间隙或输出可编辑实体，优先使用原始参数或 STEP，并注明根据网格重建的假设。

## 建模与迭代

1. 从用户尺寸、参考模型和装配约束提取基准面、轴向、行程、禁入区和配合面。明确单侧间隙与直径差。缺失尺寸影响装配时说明假设，保留可调参数。仅在无法继续时询问关键尺寸。
2. 静态件可从 `new start plate.py` 开始，直线机构用 `new carriage slide.py`，旋转连杆用 `new crank linkage.py`。自建脚本可返回 `result` 或显式 `show`。分开注册需要相互检查、导出或运动的零件。按需阅读[建模与装配](references/modeling.md)。
3. 在项目中修改模型，先跑 `check` 验证几何及尺寸。需要可视化时使用 `preview`，复用已打开的查看器。错误时界面可能保留旧模型，确认新一轮构建成功后再判断。
4. 有运动时覆盖端点、换向、最窄间隙与用户指定工位。用 `--samples` 扫描普通运动时间轴并用 `--distance` 指定关键配合副。拆装步骤独立播放。如需验证拆装路径，将其另建为运动时间轴再检查。详见[验证与交付](references/validation.md)。
5. 按用户需要导出指定姿态的 STEP 或逐件 STL。复读导出文件，核对对象数、尺寸与单位。交付可编辑源文件、所需依赖和用户请求的格式。说明已验证的参数、样本范围、跳过项、失败项与待实测部分。

## 可执行示例

下例中的 `$cm` 指向启动脚本。输出名已存在时选择新版本名。

```powershell
python -B $cm new carriage slide.py
python -B $cm check slide.py --samples 81 --distance 滑块 前导轨 --report fit.json
python -B $cm export slide.py assembly.step --at 0.5
python -B $cm export slide.py slider.stl --part 滑块
python -B $cm preview slide.py
```
