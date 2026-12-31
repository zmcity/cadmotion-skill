import { Vector3, Raycaster, Vector2, Plane } from "./three.js";

const V = (a) => new Vector3().fromArray(a);
const measure = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Directions are stored in reference coordinates. A normal is a covector, so
// converting a world normal to part space uses the transpose of the part matrix.
function inPart(normal, part) {
  return part
    ? normal.clone().transformDirection(part.node.matrix.clone().transpose())
    : normal.clone().normalize();
}

export function planeTools(view, canvas) {
  const { camera } = view;
  function rayAt([x, y], part) {
    const ray = new Raycaster();
    camera.updateMatrixWorld();
    ray.setFromCamera(
      new Vector2((x * 2) / canvas.clientWidth - 1, 1 - (y * 2) / canvas.clientHeight),
      camera,
    );
    if (part) ray.ray.applyMatrix4(part.node.matrix.clone().invert());
    return ray.ray;
  }
  function getPart(plane) {
    return plane.part ? view.parts().find((p) => p.name === plane.part) : null;
  }
  function projector(w, h) {
    const parts = new Map(view.parts().map((p) => [p.name, p]));
    return (mark) => {
      const a = mark.points[0];
      if (!mark.planeId && !mark.pointId && !mark.part) return { point: [w * a[0], h * a[1]] };
      const part = parts.get(mark.part);
      if (mark.part && !part) return { reason: "零件已更名或移除" };
      if (part && !part.visible) return { reason: "零件已隐藏" };
      const world = (at) => (part ? V(at).applyMatrix4(part.node.matrix) : V(at));
      const pt = world(a);
      if (part && view.clipped(pt)) return { reason: "锚点已被剖切" };
      pt.project(camera);
      if (Math.max(Math.abs(pt.x), Math.abs(pt.y), Math.abs(pt.z)) > 1.00001)
        return { reason: "锚点在视野外" };
      const screen = (v) => [(v.x + 1) * w * 0.5, (1 - v.y) * h * 0.5];
      const point = screen(pt);
      if (!mark.planeId || mark.kind === "note") return { point };
      const stroke = mark.points.map((p) => screen(world(p).project(camera)));
      if (mark.kind === "arrow") stroke.reverse();
      return { point, stroke };
    };
  }
  function hit(pos) {
    const r = canvas.getBoundingClientRect();
    return view.hitAt(r.left + pos[0], r.top + pos[1]);
  }
  function pickPoint(pos, picked = hit(pos)) {
    const part = picked?.part;
    const forward = camera.getWorldDirection(new Vector3());
    const origin = picked
      ? part.mesh.worldToLocal(picked.point.clone())
      : rayAt(pos).intersectPlane(
          new Plane().setFromNormalAndCoplanarPoint(forward, view.target()),
          new Vector3(),
        );
    return { part: part?.name || null, origin: origin.toArray() };
  }
  function create(pos) {
    const picked = hit(pos);
    const normal =
      picked?.localNormal?.normalize() ||
      inPart(picked?.cutNormal || camera.getWorldDirection(new Vector3()), picked?.part);
    return { id: crypto.randomUUID(), ...pickPoint(pos, picked), normal: normal.toArray() };
  }
  function onPlane(plane, positions) {
    const part = getPart(plane);
    if (plane.part && !part?.visible) throw Error("请先显示参考平面所在的零件");
    const target = new Plane().setFromNormalAndCoplanarPoint(V(plane.normal), V(plane.origin));
    return positions.map((pos) => {
      const ray = rayAt(pos, part),
        point = new Vector3();
      if (Math.abs(ray.direction.dot(target.normal)) < 1e-4 || !ray.intersectPlane(target, point))
        throw Error("当前视角与参考平面平行，请退出批注并旋转视角后重试");
      return point.toArray();
    });
  }
  function planeAt(pos, planes, active) {
    const picked = hit(pos);
    if (!picked) return null;
    const at = picked.part.mesh.worldToLocal(picked.point.clone());
    const n = picked.localNormal || (picked.cutNormal ? inPart(picked.cutNormal, picked.part) : null);
    if (!n) return null;
    const matches = planes.filter(
      (p) =>
        p.part === picked.part.name &&
        Math.abs(V(p.normal).dot(n)) > 0.99999 &&
        Math.abs(V(p.normal).dot(at.clone().sub(V(p.origin)))) < 1e-4,
    );
    return matches.find((p) => p.id !== active) || matches[0];
  }
  function guide(ctx, plane, w, h) {
    const part = getPart(plane);
    if (plane.part && !part?.visible) return;
    const n = V(plane.normal),
      o = V(plane.origin);
    const u = n
      .clone()
      .cross(Math.abs(n.z) < 0.85 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0))
      .normalize();
    const v = n.clone().cross(u);
    const size = part
      ? part.geo.boundingBox.getSize(new Vector3()).length() * 0.6
      : ((camera.top - camera.bottom) / camera.zoom) * 0.35;
    function pt(x, y) {
      const a = o
        .clone()
        .addScaledVector(u, x * size)
        .addScaledVector(v, y * size);
      if (part) a.applyMatrix4(part.node.matrix);
      a.project(camera);
      return [((1 + a.x) * w) / 2, ((1 - a.y) * h) / 2];
    }
    ctx.save();
    ctx.strokeStyle = "#008e88b8";
    ctx.fillStyle = "#4cc9b51a";
    ctx.lineWidth = 1.3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (const p of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      ctx.lineTo(...pt(...p));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#008e883d";
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(...pt(-1, i / 4));
      ctx.lineTo(...pt(1, i / 4));
      ctx.moveTo(...pt(i / 4, -1));
      ctx.lineTo(...pt(i / 4, 1));
      ctx.stroke();
    }
    ctx.restore();
  }
  return { create, pickPoint, onPlane, projector, guide, planeAt };
}

function nearSegment(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
  return measure(p, [a[0] + x * t, a[1] + y * t]) <= 7;
}
export function hitMark(pos, boxes, paths) {
  const [x, y] = pos;
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { index: b.index, box: b };
  }
  for (let i = paths.length - 1; i >= 0; i--) {
    const { index, points } = paths[i];
    for (let j = 1; j < points.length; j++)
      if (nearSegment(pos, points[j - 1], points[j])) return { index };
  }
  return null;
}
