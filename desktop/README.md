# CadMotion 桌面版

Windows x64 便携应用。完整解压到短路径后打开 `CadMotion.exe`。保留整个文件夹。二维绘图由 Electron 直接运行。三维预览与命令行使用随包的 CPython 3.14.6、build123d 0.15.0 和 manifold3d。使用时无需安装 Python、Node.js 或其他运行库管理器。

## 快速画图

三维窗口的模型树按「组 → 主体 → 对象」组织。右侧眼睛可以逐级显示或隐藏。右键行名可编辑标签，并可给对象换组、换主体。「标签」面板独立控制跨组的同类对象。部分隐藏时，Shift+点击眼睛可全部显示。

批注中按 V 选择标记或平面。参考点与参考平面是同级节点。点「文字」直接拾取参考点，右侧的「＋文字」可在同一点增加说明。画笔和箭头附着于平面，选择 P 编号可复用平面。

- 左侧选木方、板材或塑料件，在画布拖出截面。右侧可输入尺寸、材料、基点、角度和名称。选中后拖动蓝点调整，方向键微调，R 旋转，Ctrl+D 复制，Ctrl+Z 撤销，F 适配。
- 钣金默认沿折线中心线绘制，厚度向两侧平分。逐点点选后按 Enter 结束，或插入 L、U、Z 截面。Shift 切换自由角度。自定轮廓可画斜坡和卡槽，点回起点闭合。
- 销钉、螺钉可拖动定位，圆孔点选圆心。每排深度方向的数量计入数据，图中每排显示一个。尺寸先点两处再放置尺寸线。吸附到蓝点的标注随部件更新。引线先点目标、再点文字位置。
- 「保存草图」下载可重新编辑的 JSON。「导出」可另存 PNG 或 SVG。普通启动点击「完成」将 PNG、JSON 和回执写入系统文档目录的 CadMotion 文件夹。已有图纸用「打开」或 `--input` 继续。程序中的临时草稿不是长期备份。
- 「三维预览」支持 STEP、STP、STL 和可信 Python 文件。脚本会以当前用户权限执行并在保存时重跑。剖面草图用于沟通，不能代替实体建模、公差与装配验证。
- 三维窗口中按住左键拖动，可连续翻过模型顶部和底部。右键平移，滚轮或中键上下拖动缩放。按 F 保持朝向并适配窗口，按 H 恢复等轴视图。点击坐标轴两端可切换正交视图。
- 按 M 打开「量尺」，依次点选两处。自动吸附端点、边中点、圆心、边和面，支持混选。保留量尺后可拖动读数排版。各量尺和关联批注的直线、X、Y、Z 分量单独设置。XYZ 表示最近点间的世界轴绝对距离，网格近似值带 ≈。分享可编辑的设计时附上同名 .cadmotion-rulers.json 和 .cadmotion.json 文件。
- 三维预览中点击「复制截图」，即可把当前视角及全部批注以图片形式复制到系统剪贴板。按 Ctrl+V 粘贴。若系统剪贴板暂时忙，可在预览框重新复制。此操作不自动下载图片。

## 安装与启动

双击即可运行。若希望让 Codex 自动找到程序，可在解压目录中运行 `.\Install-CadMotion.ps1`，它把整个程序复制到 `%LOCALAPPDATA%\CadMotion\Desktop`，遇到已有目录会停止。也可设置当前进程的 `CADMOTION_DESKTOP` 指向包含 exe 的解压目录。独立桌面应用不自动编辑技能或系统 PATH。

```powershell
.\CadMotion.exe --preview
.\CadMotionCLI.cmd doctor
.\CadMotionCLI.cmd check .\plate.py
```

## Harness 调用

```powershell
.\CadMotion.exe --output-dir "D:\Project\review" --name rack-01 --prompt "请画出两排销钉的位置和排距"
```

可选 `--input <现有草图.json>`。传入输出目录后才进入任务模式。Windows GUI 程序可能立即把控制权还给终端，调用方应等待回执或等待进程结束。每次选新文件名，不覆盖已有结果。省略 `--name` 时生成带时间戳的名称。

| 文件 | 内容 |
| --- | --- |
| `rack-01.png` | 适配全部图元的高清剖面图，含尺寸、说明、单位和材料图例 |
| `rack-01.json` | 可编辑的 `cadmotion-section-v1` 毫米数据，保留真实坐标、节点及关联 |
| `rack-01.result.json` | 最后写入的完成回执，含 `status`、`png`、`json` 等字段 |

`completed` 表示文件已经写完。主动关闭返回 `cancelled` 和退出码 2，不输出完成图。参数错误或启动失败时检查进程状态，不把目录里较早的文件当成本次结果。推荐直接使用 `skills/cmdesign/scripts/open.ps1` 等待并读取回执。

## 从源码打包

仅开发电脑需 Windows x64、Node 22.12 以上、npm、uv 和 Python。进入仓库的 desktop 目录，用下列命令打包至新目录。运行时与依赖版本见锁文件。请保留随包许可和第三方声明。

```powershell
npm ci
npm run install-runtime
python -B build.py dist/CadMotion --zip dist/CadMotion-Windows-x64.zip
```
