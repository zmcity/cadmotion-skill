"""Material-free geometry for one paintable figurine. Mechanical exports stay separate."""

import io
import struct
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import engine
import numpy as np

CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
TYPES = b"""<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
<Default Extension="config" ContentType="application/xml"/>
</Types>"""
RELS = b"""<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>"""


def _body(md, obj, name):
    # CAD faces use separate vertex buffers. Join their coincident boundary vertices.
    points, triangles = obj.tessellate(0.02, 0.15)
    vertices = np.array([tuple(v) for v in points], dtype=np.float64)
    faces = np.array(triangles, dtype=np.uint64)
    if not len(faces) or not np.isfinite(vertices).all():
        raise ValueError(f"Empty or nonfinite geometry in {name}")
    mesh = md.Mesh64(vertices, faces).merge(1e-6)
    body = md.Manifold(mesh)
    if body.status() != md.Error.NoError or body.is_empty() or body.volume() <= 0:
        raise ValueError(f"Cannot form a closed solid for {name}: {body.status()}")
    return body


def _partition(md, shapes, whole):
    # A later sculpted feature owns its intersection with an earlier region.
    # Equal display colors are deliberately irrelevant to this calculation.
    groups = {}
    bounds = [np.asarray(body.bounding_box()).reshape(2, 3) for _, body in shapes]
    for i, (name, body) in enumerate(shapes):
        lo, hi = bounds[i]
        cuts = [
            other
            for j, (label, other) in enumerate(shapes[i + 1 :], i + 1)
            if name != label and (lo < bounds[j][1]).all() and (hi > bounds[j][0]).all()
        ]
        fragment = md.Manifold.batch_boolean([body, *cuts], md.OpType.Subtract) if cuts else body
        groups.setdefault(name, []).append(fragment)
    regions = {}
    for name, pieces in groups.items():
        part = md.Manifold.batch_boolean(pieces, md.OpType.Add)
        if part.is_empty() or part.volume() <= 1e-7 or part.status() != md.Error.NoError:
            raise ValueError(f"Region has no usable volume: {name}. Check the feature order.")
        regions[name] = part.as_original()
    if not np.isclose(
        sum(x.volume() for x in regions.values()), whole.volume(), rtol=1e-7, atol=1e-6
    ):
        raise ValueError("Paint regions do not conserve the volume of the figurine")
    # A fully buried insert has positive volume but offers no surface to paint.
    joined = md.Manifold.batch_boolean(list(regions.values()), md.OpType.Add)
    if joined.status() != md.Error.NoError or not np.isclose(
        joined.volume(), whole.volume(), rtol=1e-7, atol=1e-6
    ):
        raise ValueError("Rejoining the regions did not reproduce the figurine")
    skin = joined.to_mesh64()
    exposed = {key for key, n in zip(skin.run_original_id, np.diff(skin.run_index)) if n > 0}
    for name, part in regions.items():
        if part.original_id() not in exposed:
            raise ValueError(f"No exposed surface for region {name}. Check its depth and position.")
    return regions


def _three_mf(regions, title, labels):
    model = ET.Element("model", unit="millimeter", xmlns=CORE)
    resources = ET.SubElement(model, "resources")
    top = str(len(regions) + 1)
    # Studio replaces Core object names with numbered aliases on import.
    # Duplicate only the region labels in its object tree, without print settings.
    config = ET.Element("config")
    group = ET.SubElement(config, "object", id=top)
    ET.SubElement(group, "metadata", key="name", value=title)
    for i, (name, body) in enumerate(regions.items(), 1):
        part = ET.SubElement(group, "part", id=str(i), subtype="normal_part")
        ET.SubElement(part, "metadata", key="name", value=labels[name])
        data = body.to_mesh64()
        obj = ET.SubElement(resources, "object", id=str(i), name=labels[name], type="model")
        mesh = ET.SubElement(obj, "mesh")
        points = ET.SubElement(mesh, "vertices")
        for x, y, z in data.vert_properties[:, :3]:
            ET.SubElement(points, "vertex", x=f"{x:.12g}", y=f"{y:.12g}", z=f"{z:.12g}")
        triangles = ET.SubElement(mesh, "triangles")
        for a, b, c in data.tri_verts:
            ET.SubElement(triangles, "triangle", v1=str(a), v2=str(b), v3=str(c))
    obj = ET.SubElement(resources, "object", id=top, name=title, type="model")
    components = ET.SubElement(obj, "components")
    for i in range(1, len(regions) + 1):
        ET.SubElement(components, "component", objectid=str(i))
    ET.SubElement(ET.SubElement(model, "build"), "item", objectid=top)
    buf = io.BytesIO()
    with ZipFile(buf, "w", compression=ZIP_DEFLATED) as package:
        package.writestr("[Content_Types].xml", TYPES)
        package.writestr("_rels/.rels", RELS)
        package.writestr(
            "3D/3dmodel.model", ET.tostring(model, encoding="utf-8", xml_declaration=True)
        )
        package.writestr(
            "Metadata/model_settings.config",
            ET.tostring(config, encoding="utf-8", xml_declaration=True),
        )
    return buf.getvalue()


def _stl(body):
    data = body.to_mesh64()
    vertices = data.vert_properties[:, :3].astype("<f4")[data.tri_verts]
    normals = np.cross(vertices[:, 1] - vertices[:, 0], vertices[:, 2] - vertices[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    if np.any(lengths == 0):
        raise ValueError("STL precision collapsed a triangle. Adjust the intersecting features.")
    records = np.zeros(
        len(vertices), dtype=[("normal", "<f4", 3), ("vertices", "<f4", (3, 3)), ("attr", "<u2")]
    )
    records["normal"] = normals / lengths[:, None]
    records["vertices"] = vertices
    return struct.pack("<80sI", b"CadMotion unpainted model (mm)", len(records)) + records.tobytes()


def write_white(target, objects, parts, transforms):
    extension = target.suffix.lower()
    if extension not in (".3mf", ".stl"):
        raise ValueError("Use .3mf for paint regions or .stl for a unified skin")
    try:
        import manifold3d as md
    except ImportError as err:
        raise RuntimeError("Run cm.py setup --white to enable toy exports") from err
    shapes = []
    for obj, part, mat in zip(objects, parts, transforms, strict=True):
        if not part["solid"] or not obj.is_valid:
            raise ValueError(f"Expected a solid for {part['name']}. Remove reference geometry.")
        if len(parts) > 1 and not part["region"]:
            raise ValueError(
                "Mark every toy feature with show(..., region=...). Use export for mechanical assemblies."
            )
        shape = engine.transform(obj, mat)
        shapes.append((part["region"] or part["name"], _body(md, shape, part["name"])))
    whole = md.Manifold.batch_boolean([body for _, body in shapes], md.OpType.Add)
    if whole.status() != md.Error.NoError or len(whole.decompose()) != 1:
        raise ValueError(
            "A white model must be one connected body. Join floating details or export moving parts separately."
        )
    regions = _partition(md, shapes, whole) if extension == ".3mf" else {}
    # Label only after partitioning. Shared color codes never combine distinct regions.
    hints = {
        p["region"]: " ".join(filter(None, (p.get("color_code"), p.get("color_hex"))))
        for p in parts
    }
    labels = {name: f"{hints[name]} · {name}" if hints.get(name) else name for name in regions}
    if len(set(labels.values())) != len(labels):
        raise ValueError("Duplicate region labels after adding color codes")
    data = _three_mf(regions, target.stem, labels) if regions else _stl(whole)
    bounds = np.array(whole.bounding_box()).reshape(2, 3)
    return data, dict(
        regions=list(regions),
        region_labels=labels,
        size_mm=(bounds[1] - bounds[0]).tolist(),
        volume_mm3=whole.volume(),
        connected_bodies=1,
    )
