"""保存文件时，预览自动更新。"""

from build123d import Axis, Box, Cylinder, fillet
from cadmotion import show, slider

width = slider("宽度", 50, 35, 85)
diameter = slider("孔径", 16, 6, 26)
plate = Box(width, 35, 8)
plate = fillet(plate.edges().filter_by(Axis.Z), 4)
result = plate - Cylinder(diameter / 2, 12)
show(result, name="安装板", color="#19a594")
