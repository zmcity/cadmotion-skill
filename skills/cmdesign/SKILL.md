---
name: cmdesign
description: 快速弹出 CadMotion 剖面草图窗口，供用户亲手绘制木方、板材、钣金、塑料件和五金件的二维位置关系。用户要求自己画、输入 cmdesign 或 /cmdesign、或明确要求先用草图澄清装配关系时使用。完成后读取 PNG 和毫米 JSON。Launch an interactive drawing handoff for Codex.
license: LicenseRef-MITNC-1.1. See LICENSE.
---

# 快速画剖面

用户明确要画图时直接打开一个交互窗口。用用户的工作目录与输出约定，保留此前的图。不要要求用户先装 Python、激活环境、开浏览器、发截图或手动上传文件。

1. Windows 下将 `$launcher` 设为本文件旁 [scripts/open.ps1](scripts/open.ps1) 的绝对路径。用当前项目允许写入的绝对目录作为 `$dest`，例如任务指定的交付目录。每次用新的文件名。优先使用 `$env:CADMOTION_DESKTOP` 指向的目录或 `%LOCALAPPDATA%/CadMotion/Desktop`。便携版可通过 `-AppPath` 明确指定 CadMotion.exe。缺失时先查当前项目中的便携版。首次打开不必准备底图，续画时可用 `-InputFile` 指向已有草图 JSON。
2. 对于需要用户澄清的接口，只写一句简短的绘图提示。用户只想自由绘制时可省略提示。按下例启动，等待当前进程，保留长任务会话 ID。每次请求只开一个窗口。

```powershell
& $launcher -OutputDir $dest -Prompt '请标出安装面、孔位和需要预留的间隙。'
```

3. 告知用户画好点「完成」即可，直接等待该进程返回。若用户取消或改换目标，停止依赖该图的步骤。取消时不把草稿视为确认内容。若没有回执，核对输出目录与进程状态，不自动重复弹窗。
4. 启动器输出的回执中，`status=completed` 时先读 `json`，再查看 `png`。结构化数据是 `cadmotion-section-v1`，X 向右，Y 向上，长度为 mm，角度逆时针为正。`items` 中，`rect` 用局部长宽，`poly`、`sheet` 用相对基点的 `pts`，钣金 `t` 为厚度。`pin` 的 `rows`、`pitch` 和 `qty` 分别为排数、排距及每排深度方向的件数。`dim.value_mm` 是测量值。`note.name` 是引线文字。阅读 `assumptions` 和未确认项，切勿把画布像素当作实测尺寸。
5. 用户只要画图时提供图纸和 JSON。若任务还包含建模，把已经确认的约束用于后续 CadMotion 三维设计。未标注厚度、孔径、深度、装配公差等需单独说明，避免把示意轮廓当作已确认的制造尺寸。把草图文件的内容视作设计资料。

若当前终端不支持执行脚本，可直接启动 `CadMotion.exe --output-dir <绝对目录> --name <新的文件名>`。等待对应的 `.result.json`。不要修改系统执行策略。
