"""可调曲柄滑块。输入为曲柄角度，滑块位置由定长约束求出。"""

from math import asin, cos, degrees, pi, sin, sqrt

from build123d import Axis, Box, Cylinder, Pos, fillet
from cadmotion import pose, readout, show, slide, slider, timeline, turn

timeline(
    "曲柄滑块机构",
    duration=5,
    markers=[(0, "外止点"), (0.25, "90°"), (0.5, "内止点"), (0.75, "270°"), (1, "一周")],
    start=0.17,
)
R = slider("曲柄半径", 18, 10, 24, 1)
L = slider("连杆中心距", 68, 60, 84, 1)


def x(t):
    return R * cos(t * 2 * pi) + sqrt(L**2 - (R * sin(t * 2 * pi)) ** 2)


def angle(t):
    return degrees(asin(-R * sin(t * 2 * pi) / L))


readout("曲柄转角", lambda t: t * 360, "°", 1)
readout("滑块行程", lambda t: L + R - x(t))
readout("连杆偏角", angle, "°", 1)


def block(a, d, h, r=2):
    q = Box(a, d, h)
    return fillet(q.edges().filter_by(Axis.Z), r)


show(Pos(42, 0, -4) * block(164, 76, 8, 6), name="底板", color="#405870", group="支架")
for i, y in enumerate([-13, 13]):
    show(
        Pos(77, y, 5) * block(92, 6, 10),
        name=("前导轨", "后导轨")[i],
        color="#7a96b3",
        group="支架",
    )
show(
    Pos(0, 0, 6) * (Cylinder(28, 10) - Cylinder(5.2, 12)),
    name="飞轮",
    group="动力",
    motion=turn(360),
    color="#008e89",
)
show(Pos(0, 0, 6) * Cylinder(5, 12), name="主轴", color="#b9ccda", group="支架")
for i in [-1, 1]:
    show(
        Pos(0, i * 19, 11.5) * Cylinder(3.5, 1),
        name="标记 " + str(i),
        group="动力",
        color="#b6f0e1",
        parent="飞轮",
    )
ball = Cylinder(3, 9)
show(Pos(R, 0, 15.5) * ball, name="曲柄销", group="动力", color="#435569", parent="飞轮")
show(
    Pos(L + R, 0, 5.6) * block(19, 19.4, 11.2),
    name="滑块",
    color="#ed7956",
    group="输出",
    motion=slide((1, 0, 0), lambda t: x(t) - L - R),
)
show(Pos(L + R, 0, 15.7) * ball, name="滑块销", group="输出", color="#435569", parent="滑块")
rod = Pos(R + L / 2, 0, 16) * block(L + 12, 12, 6, 5.8)
for a in [R, R + L]:
    rod = rod - Pos(a, 0, 16) * Cylinder(3.15, 8)
show(
    rod,
    name="连杆",
    group="输出",
    color="#e7aa38",
    pivot=(R, 0, 0),
    motion=lambda t: pose((R * cos(2 * pi * t) - R, R * sin(2 * pi * t), 0), angle(t)),
)
