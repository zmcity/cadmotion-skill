# CadMotion for Codex

用一句话描述机械零件或机构，让 Codex 生成可编辑的 build123d 模型。保存脚本即可在本机浏览器中预览，调整尺寸、剖切、播放运动、测量间隙和检查干涉。

![直线滑台示例在远端工位的 CadMotion 预览](docs/cadmotion.png)

## 安装

将下面这句话发给带有 Skill Installer 的 Codex。

> 请用 $skill-installer 从 https://github.com/zmcity/cadmotion-skill/tree/main/skills/cadmotion 安装 cadmotion。

下一轮对话中试试这个任务。

> 用 $cadmotion 配置环境，创建行程 40 mm 的直线滑台示例。把单侧间隙设为 0.30 mm，打开预览，在往返过程中检查 81 个位置，导出远端 STEP 和单独的滑块 STL。

可安装目录为 [skills/cadmotion](skills/cadmotion)。需要复现特定版本时，将安装链接中的 `main` 换成提交号。若本机已有同名技能，先检查有无本地改动并保留备份，再安装更新。

## 命令行试用

准备 64 位 CPython 3.12 至 3.14。首次配置需要网络，自动优先使用 uv，也可通过 `setup --pip` 使用标准 venv 和 pip。专用环境与项目源文件分开放置。预览使用支持 WebGL 2 的浏览器，命令行检查可在无图形界面的环境运行。

在已安装技能的 Windows 电脑上进入自己的项目目录，运行下列 PowerShell 命令。

```powershell
$root = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$cm = Join-Path $root 'skills/cadmotion/scripts/cm.py'
python -B $cm setup
python -B $cm doctor
python -B $cm new carriage slide.py
python -B $cm check slide.py --samples 81 --distance 滑块 前导轨 --report fit.json
python -B $cm export slide.py assembly.step --at 0.5
python -B $cm export slide.py slider.stl --part 滑块
python -B $cm preview slide.py
```

直接从仓库运行时，将 `$cm` 设为仓库下 `skills/cadmotion/scripts/cm.py` 的绝对路径。macOS 或 Linux 可使用以下命令。

```bash
cm="${CODEX_HOME:-$HOME/.codex}/skills/cadmotion/scripts/cm.py"
python3 -B "$cm" setup
python3 -B "$cm" new start plate.py
python3 -B "$cm" check plate.py --set '孔径=12'
python3 -B "$cm" preview plate.py
```

| 模板 | 对应场景 | 关键操作 |
| --- | --- | --- |
| [start](skills/cadmotion/scripts/examples/start.py) | 参数化安装板 | 调宽度和孔径，导出单件 |
| [carriage](skills/cadmotion/scripts/examples/carriage.py) | 往复滑台 | 移动到远端、拆解、反向装配，复核两件的间隙 |
| [crank](skills/cadmotion/scripts/examples/crank.py) | 曲柄滑块 | 改曲柄半径和连杆中心距，查看运动读数 |

## 使用边界

只打开可信 Python 脚本。预览、检查和导出会以当前用户权限执行脚本。预览默认监听保存事件并重新执行代码。服务仅绑定回环地址，关闭标签页后仍在运行。可从菜单停止服务或在启动终端按 Ctrl+C。

STEP 支持实体操作，STL 按网格预览。浏览器检查当前可见件所在的一帧。命令行采样检查普通运动时间轴，分步拆装独立播放。采样结果不能保证两帧之间无干涉，也不能代替实物装配和载荷测试。

详见[环境与预览](skills/cadmotion/references/environment.md)、[建模与装配](skills/cadmotion/references/modeling.md)和[验证与交付](skills/cadmotion/references/validation.md)。

## 开发验证

用 `doctor` 返回的 `executable` 作为解释器，从仓库根目录依次运行 `python -B tests/geometry.py`、`python -B tests/motion.py` 和 `python -B tests/watch.py`。覆盖几何识别、STEP 与 STL 回读、参数变化、运动插值、碰撞、错误恢复和文件监听。当前实测平台为 Windows x64、CPython 3.14、build123d 0.15.0 与 Edge。

## 许可

项目自有代码使用 [MITNC-1.1](LICENSE)，即 [MIT + No Capture](https://github.com/the-shop/mitnc/tree/v1.1) 源码可用许可，含特定适用限制。安装目录也附带完整许可。

浏览器本地资源 `three.js` 由 [vendor-entry.js](skills/cadmotion/scripts/ui/vendor-entry.js) 打包，包含 Three.js 0.174.0 和 three-mesh-bvh 0.9.0。它们分别保留原有的 [Three.js MIT 许可](skills/cadmotion/scripts/ui/THREE-LICENSE.txt)与 [three-mesh-bvh MIT 许可](skills/cadmotion/scripts/ui/BVH-LICENSE.txt)。另行安装的 Python 依赖遵循各自许可。
