"""直线滑台示教装配。以底板上表面为 Z=0，导轨沿 X 布置。"""

from math import cos, pi

from build123d import Axis, Box, Cylinder, Pos, fillet
from cadmotion import readout, sequence, show, slide, slider, timeline

stroke = slider("行程", 40, 20, 60, 1)
gap = slider("单侧间隙", 0.30, 0.10, 0.60, 0.05)
timeline("直线滑台", duration=5, markers=[(0, "原点"), (0.5, "远端"), (1, "返回")])


def travel(t):
    return stroke * (1 - cos(2 * pi * t)) / 2


def plate(x, y, z, dx, dy, radius):
    stock = Box(x, y, z)
    stock = fillet(stock.edges().filter_by(Axis.Z), radius=3)
    for a in [-dx, dx]:
        for b in [-dy, dy]:
            stock -= Pos(a, b, 0) * Cylinder(radius, z + 2)
    return stock


show(
    Pos(0, 0, -3) * plate(110, 52, 6, 48, 21, 2.2),
    name="底板",
    color="#425974",
    group="固定机构",
    body="底座",
    group_tags=["固定件"],
    tags=["安装面"],
)
for side, label in [(-1, "前导轨"), (1, "后导轨")]:
    show(
        Pos(0, side * (15 + gap), 4) * Box(96, 6, 8),
        name=label,
        color="#83a8c4",
        group="固定机构",
        body="导轨副",
        body_tags=["滑动配合"],
    )
show(
    Pos(-stroke / 2, 0, 5) * Box(26, 24, 10),
    name="滑块",
    group="移动机构",
    body="滑座",
    group_tags=["运动件"],
    tags=["滑动配合"],
    color="#048e84",
    motion=slide((1, 0, 0), travel),
)
show(
    Pos(-stroke / 2, 0, 12.5) * plate(36, 36, 5, 12, 14, 1.7),
    name="工作台",
    group="移动机构",
    body="台面",
    tags=["安装面"],
    color="#f29842",
    parent="滑块",
)
readout("位移", travel)
sequence(
    [
        dict(
            title="抬起工作台",
            back="放回工作台",
            duration=1.5,
            actions=[dict(i=4, v=(0, 0, 24), take=True)],
        ),
        dict(
            title="移出滑块",
            back="装入滑块",
            duration=1.5,
            actions=[dict(i=3, v=(0, 0, 24), take=True)],
        ),
        dict(
            title="取下两根导轨",
            back="装上两根导轨",
            duration=2,
            actions=[dict(i=i, v=(0, 0, 20), take=True) for i in (1, 2)],
        ),
    ]
)
