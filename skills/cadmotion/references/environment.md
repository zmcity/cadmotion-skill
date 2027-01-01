# 环境与预览

## Windows 桌面版

优先从 `%LOCALAPPDATA%/CadMotion/Desktop` 或 `CADMOTION_DESKTOP` 指向的安装目录启动。`CadMotion.exe` 打开草图窗口，`CadMotion.exe --preview` 打开内置三维示例。若要指定初始模型，向 `--preview` 传入可信文件绝对路径。命令行用 `CadMotionCLI.cmd doctor` 确认解释器位于应用的 `resources/python` 目录，再用同一入口执行 `check`、`white` 或 `export`。独立运行无需系统 Python。用户已配置 `CADMOTION_ENV` 时尊重其选择，不在内置环境中安装额外项目依赖。

## 解释器

用 64 位 CPython 3.12 到 3.14 建立环境。Windows 可先用 `py -0p` 查找解释器。仅有 uv 时可用 `uv run --no-project --python 3.14 python -B <cm.py> setup`。Linux 或 macOS 中 Python 命令通常为 `python3`。使用包含空格的绝对路径时给路径加引号。

```powershell
$root = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$cm = Join-Path $root 'skills/cadmotion/scripts/cm.py'
python -B $cm doctor
if ($LASTEXITCODE -ne 0) { python -B $cm setup }
```

- 使用其他安装位置时以实际 `SKILL.md` 为准。`setup` 优先使用 uv。没有 uv 时走 venv 和 pip，也可指定 `setup --pip`。需要联网下载 [requirements.txt](../scripts/requirements.txt) 中的依赖。查看器资源已随包提供，运行时无需 Node.js。
- 默认目录为 Windows 的 `%LOCALAPPDATA%/CadMotion/build123d-0.15.0`，其他环境使用 `$XDG_CACHE_HOME` 或 `~/.cache` 下的同名路径。要放在指定位置，在各次调用前设 `CADMOTION_ENV` 为专用环境目录的绝对路径。请使用空目录。脚本拒绝改写其他已有环境。
- `doctor` 会构建已知体积的实体，返回 Python 路径、build123d 与 NumPy 版本、Tk 支持状态。`ok` 为真即可批处理。添加项目专用依赖时可从 `doctor` 的 `executable` 获取解释器路径，给有额外依赖的项目指定独立的 `CADMOTION_ENV`。
- 遇到找不到可安装的 wheel，核对解释器架构、版本和包源。切换 Python 大版本或移动目录后，换新环境路径再执行 `setup`。网络超时可检查代理及可用包源后重试。

玩具白模使用独立的可选依赖。`doctor` 返回的 `white_ready` 为 false 或缺失时，运行 `python -B $cm setup --white`，只在本技能专用环境添加 manifold3d。纯机械建模、预览和原有导出命令继续使用基础环境。

## 多文件展示

- 启动桌面版时可用 `CadMotion.exe --preview <路径1> <路径2>`，浏览器版用 `python -B $cm preview <路径1> <路径2>`。含空格的路径分别加引号。所有页面都会构建，只传入可信模型。
- 已在浏览的用户可用左侧「添加页」或顶部「打开文件」多选。点击缩略图或按 Page Up / Page Down 切换，拖动排序。焦点在缩略图上时，Alt 加上下方向键也可排序。点方格查看全部页面。窄窗口从左上角展开页面栏。
- 切换页面前自动暂停播放。每页的参数、相机、分解、试动、零件显隐和剖切单独管理，检查与导出作用于当前页。打开相同路径会定位到已有页，同名文件会补充父目录。构建失败时可切换到其他文件。重试和自动重建只更新相应页面。
- 页码、顺序和临时视角用于当前展示。关闭页面或结束服务会移除相应临时状态。每个模型旁的批注、量尺和模型树分类按原规则独立保存。

## 打开与关闭

`python -B <cm.py> preview model.py` 会打印随机端口的回环地址并打开浏览器。给用户交互预览时保留服务，提供打印出的本机链接。自动测试或远程终端用 `--no-open`。仅需批处理时直接运行 `check` 和 `export`。可选 `--port 8765` 固定端口，端口冲突时去掉此选项。

- 浏览器需支持 WebGL 2。文件选择框需要 Tk 和桌面环境，缺失时用命令行传文件路径。只监听 `127.0.0.1`。模型脚本工作目录为其所在文件夹。
- 三维窗口中按住左键拖动可连续翻过模型顶部和底部，翻转后沿屏幕方向继续旋转。右键平移，滚轮或中键上下拖动缩放。按 F 保持朝向并适配可见零件，H 恢复等轴视图。点击坐标轴的正端或负端可切换正交视图。
- 双击树节点可隔离零件。按 Ctrl 多选后点击「CAD 精确测距」。空格播放，方向键微调，C 剖切，R 重载。滑块数值与手动试动只保存在当前会话。要交付修改后的默认值，请更新模型源文件。
- 保存主脚本或其目录树中导入的 Python 模块会触发重建。数据文件变化时按 R。构建失败时查看左下角日志，修复后保存。单次预览运算超出 150 秒会终止工作进程，宜简化预览几何或改用批处理。
- 关闭标签页后服务仍在。结束时用右上角菜单「停止本地服务」或在启动终端按 Ctrl+C。为一次性测试启动的服务应在完成测试时关闭。
