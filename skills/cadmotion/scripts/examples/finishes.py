"""材料与面板图文示例。尺寸单位 mm，外观演示件。"""

from build123d import Axis, Box, Cylinder, Pos, fillet
from cadmotion import show, timeline

timeline("样机面板 · 材料与印刷")


def slab(w, h, t, r):
    box = Box(w, h, t)
    return fillet(box.edges().filter_by(Axis.Z), r)


def label(text, x, y, width, height, ink="#F6FAFC", raised=0):
    return dict(
        kind="text",
        text=text,
        width=width,
        height=height,
        x=x,
        y=y,
        color=ink,
        thickness=raised,
        uv=True,
        white=True,
        bold=True,
    )


base = slab(136, 80, 7, 7)
show(Pos(0, 0, -5.5) * base, name="底座", group="机身", body="支承", material="pa6-gf")
cover = slab(136, 80, 4, 7) - Pos(-24, 0, 0) * slab(65, 43, 8, 3)
for x in [-60, 60]:
    for y in [-32, 32]:
        cover -= Pos(x, y, 0) * Cylinder(2.7, 9)
badge = dict(
    kind="image",
    face="+Z",
    x=5,
    y=-29,
    width=11,
    height=3,
    thickness=0.16,
    uv=True,
    gloss=True,
    image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAJAAAAAoCAYAAAAR33OgAAABP0lEQVR42u2coQ0CQRBF99ZRCZJQAIIKMFRC0Ag0oRIMFSAogCCpBHlUcMfu3P1/JLxnCfNWvIQgZlICAAAA+D+arg8W90urED5X2ybyvdPrJnnPfr4Ovef92EneM1ueQ+9pjxvJe5rDtfc92RlPdLYqnuhsVTzR2ap4SmZnZzwRhzKeiEMZT8ShjKfEkd3x1Lgc8dS4HPHUuBzxfHPlKeIpcTrjKXE64ylxOuPpc2b+R8AQCAgICAgICAgICICAgICAgICAAAgICAgICAgIgICAgICAgIAACAgICAgICAgICGBQQNGd9STak4/urCfRnnx0Zz2J9uS/7awn0558HuPwgerIgjOiEpczohKXM6IuVx7reobqQocjohqHI6IahyOiPkce8wSL6ryLMqLIbGVEkdnKiKb4qQQAAAD4dT4OjJBAoJcnMgAAAABJRU5ErkJggg==",
)
brand = label("CM   STUDIO", -34, 29, 44, 6, raised=0.4)
brand["colors"] = ["#F9AC42", "#F9AC42"]
show(
    cover,
    name="控制面板",
    group="机身",
    body="外壳",
    material="al6061-t6",
    appearance=dict(color="#354860", texture="brushed", roughness=0.36, metalness=0.68),
    layers=[
        brand,
        badge,
        label("MATERIAL   /   01", 35, 29, 37, 4),
        label("POWER", 35, -18, 21, 4),
        label("AL 6061    +    PMMA", -28, -29, 52, 4, "#B4DFE6"),
        label("●   READY", 35, -29, 24, 4, "#54F4C0"),
    ],
)
for x in [-60, 60]:
    for y in [-32, 32]:
        head = Cylinder(2.5, 4.4) - Pos(0, 0, 2.1) * Box(4, 0.62, 0.55)
        show(Pos(x, y, 0.2) * head, name="紧固件", group="机身", body="紧固件", material="ss304")
show(
    Pos(-24, 0, -1.55) * slab(64.5, 42.5, 0.9, 2.8),
    name="电路板",
    group="电子",
    body="组件",
    material="fr4-370hr",
)
for y in [-12, -8, -4, 0, 4, 8, 12]:
    show(
        Pos(-24, y, -1.02) * Box(54, 0.75, 0.16),
        name="铜走线",
        group="电子",
        body="布线",
        material="cu110",
    )
show(
    Pos(-25, 0, -0.3) * Box(19, 18, 1.2),
    name="陶瓷封装",
    group="电子",
    body="组件",
    material="alumina-a476",
    layers=[label("U1", 0, 0, 9, 5, "#1B3D4B")],
)
show(
    Pos(-24, 0, 1.45) * slab(64.5, 42.5, 1.2, 2.8),
    name="亚克力视窗",
    group="机身",
    body="外壳",
    material="pmma-gs",
    appearance=dict(opacity=0.76, thickness=1.2),
)
show(Pos(35, 2, 3) * Cylinder(15, 2), name="旋钮座", group="操作", body="旋钮", material="brass260")
show(
    Pos(35, 2, 7) * Cylinder(12, 6),
    name="调节旋钮",
    group="操作",
    body="旋钮",
    material="abs",
    appearance=dict(color="#D77136", texture="fdm", scale=0.3),
    layers=[label("I", 0, 7, 2, 6, raised=0.3)],
)
