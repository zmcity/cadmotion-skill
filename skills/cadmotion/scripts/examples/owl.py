"""猫头鹰白模。使用 cm.py white 导出。后声明的浮雕占据相交区域。"""

from build123d import Box, Pos, Rot, Sphere, fillet, scale
from cadmotion import show, slider

spacing = slider("眼距", 16, 15, 17, 0.5)


def oval(name, region, position, radii, angle=0):
    shape = scale(Sphere(1), by=radii)
    show(Pos(*position) * Rot(0, angle, 0) * shape, name=name, region=region, group=region)


# 平底支座与身体连接。让涂色区沿双翼、眼圈和胸羽自然收边。
base = Box(32, 24, 3)
show(Pos(0, 0, 1.5) * fillet(base.edges(), 1.25), name="栖木", region="底座")
oval("身体", "羽毛", (0, 0, 19), (17, 13, 19))
for sign, side in [(-1, "左"), (1, "右")]:
    oval(side + "耳羽", "羽毛", (sign * 10, 0, 31), (4.5, 5.5, 8), sign * 28)
    oval(side + "翼", "双翼", (sign * 14, -1, 16), (4.5, 8, 10), sign * -15)
    oval(side + "足", "脚爪", (sign * 6, -7, 4.5), (4.2, 5.5, 2.45))
oval("胸前浅浮雕", "胸羽", (0, -9.7, 14.3), (9.4, 4.4, 9.1))
for sign, side in [(-1, "左"), (1, "右")]:
    x = sign * spacing / 2
    oval(side + "眼圈", "眼圈", (x, -9.6, 25), (7.35, 5.1, 7.6))
    oval(side + "眼珠", "眼珠", (x, -13.3, 25.3), (3.6, 2.6, 4.2))
    oval(side + "眼睛高光", "高光", (x - 1.0, -15.35, 26.5), (1.25, 1.0, 1.25))
oval("喙", "喙", (0, -13.1, 21.9), (2.75, 3.4, 3.1))
