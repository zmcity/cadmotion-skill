import {
  Vector3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  BufferGeometry,
  BufferAttribute,
  DoubleSide,
} from "./three.js";

export const names = {
  vertex: "端点",
  center: "圆心",
  mid: "边中点",
  edge: "边",
  face: "面",
  surface: "面上点",
  point: "拾取点",
  meshVertex: "网格顶点",
  meshMid: "网格中点",
  segment: "网格边",
  triangle: "三角面",
};
export const isPoint = (ref) => !["edge", "face", "segment", "triangle"].includes(ref.kind);
export const label = (ref) => ref.part + " · " + names[ref.kind];
export const localPoint = (at) => new Vector3().fromArray(at);
export const screen = (v, camera, w, h) => {
  const p = v.clone().project(camera);
  return [(p.x + 1) * w * 0.5, (1 - p.y) * h * 0.5];
};
// Tessellation keeps the triangles of each CAD face in one ordered range.
export function faceRange(feature, index) {
  if (!feature || index == null) return null;
  if (feature.mesh) return { first: index, count: 1 };
  const faces = feature.faces;
  let low = 0,
    high = faces.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const face = faces[mid];
    if (index < face.first) high = mid;
    else if (index >= face.first + face.count) low = mid + 1;
    else return face;
  }
  return null;
}

const clamp = (value) => Math.min(1, Math.max(0, value));

// Search projected CAD features in screen pixels. Additional rays reject hidden candidates,
// including points on a rear edge of the very same part.
export function snap(view, features, event, mode) {
  const { camera, viewport, hitAt } = view;
  const { clientX, clientY, altKey } = event;
  const r = viewport.getBoundingClientRect(),
    w = r.width,
    h = r.height;
  const x = clientX - r.left,
    y = clientY - r.top;
  const hit = hitAt(clientX, clientY);
  const result = [];
  const points = !altKey && (mode === "auto" || mode === "point");
  const lines = !altKey && (mode === "auto" || mode === "edge");
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const radius = event.pointerType === "touch" ? 17 : 10;
  const pixel = (camera.top - camera.bottom) / (camera.zoom * h);
  for (const p of view.parts()) {
    if (!p.visible) continue;
    const f = features.get(p.name);
    if (!f) continue;
    const matrix = projection.clone().multiply(p.node.matrix);
    if (p !== hit?.part) {
      if (!points && !lines) continue;
      const bounds = p.geo.boundingBox.clone().applyMatrix4(matrix);
      if (
        (bounds.min.x + 1) * w * 0.5 > x + radius ||
        (bounds.max.x + 1) * w * 0.5 < x - radius ||
        (1 - bounds.max.y) * h * 0.5 > y + radius ||
        (1 - bounds.min.y) * h * 0.5 < y - radius
      )
        continue;
    }
    const project = (a) => {
      const s = localPoint(a).applyMatrix4(matrix);
      return [(s.x + 1) * w * 0.5, (1 - s.y) * h * 0.5, s.z];
    };
    function offer(kind, index, at, priority, range, detail = {}) {
      const [px, py, z] = project(at),
        d = Math.hypot(px - x, py - y);
      if (d > range || !Number.isFinite(d)) return;
      const wp = localPoint(at).applyMatrix4(p.node.matrix);
      if (view.clipped(wp)) return;
      const stamp = f.mesh || kind === "point" || kind === "surface" ? f.geometry : f.topology;
      const ref = { kind, index, at, part: p.name, stamp };
      result.push({ ref, part: p, wp, px, py, z, d, priority, ...detail });
    }
    function segment(a, b, i, kind, curve, edge) {
      const start = project(a),
        end = project(b);
      const dx = end[0] - start[0],
        dy = end[1] - start[1];
      const t = clamp(((x - start[0]) * dx + (y - start[1]) * dy) / (dx * dx + dy * dy || 1));
      if (Math.hypot(start[0] + dx * t - x, start[1] + dy * t - y) > radius * 0.82) return;
      offer(
        kind,
        i,
        a.map((v, k) => v + (b[k] - v) * t),
        1,
        radius * 0.82,
        { curve, edge },
      );
    }
    if (!f.mesh) {
      if (points) f.vertices.forEach((at, i) => offer("vertex", i, at, 0, radius));
      for (const e of f.edges) {
        if (points && e.center) offer("center", e.index, e.center, 0, radius * 1.18, { edge: e });
        if (points && e.mid) offer("mid", e.index, e.mid, 0, radius * 0.85, { edge: e });
        if (lines)
          for (let j = 1; j < e.points.length; j++)
            segment(e.points[j - 1], e.points[j], e.index, "edge", e.points, e);
      }
    }
    if (p !== hit?.part) continue;
    const at = p.mesh.worldToLocal(hit.point.clone()).toArray();
    const index = hit.faceIndex;
    if (index == null) {
      if ((mode !== "face" && mode !== "edge") || altKey) offer("point", 0, at, 2, radius);
      continue;
    }
    if (f.mesh) {
      const tri = [0, 1, 2].map((k) =>
        new Vector3()
          .fromBufferAttribute(p.geo.attributes.position, p.geo.index.getX(index * 3 + k))
          .toArray(),
      );
      for (let k = 0; k < 3; k++) {
        const a = tri[k],
          b = tri[(k + 1) % 3],
          id = index * 3 + k;
        if (points) {
          offer("meshVertex", id, a, 0, radius);
          offer(
            "meshMid",
            id,
            a.map((t, j) => (t + b[j]) / 2),
            0,
            radius * 0.85,
          );
        }
        if (lines) segment(a, b, id, "segment", [a, b]);
      }
      if (mode === "point" || altKey) offer("point", 0, at, 2, radius);
      else if (mode !== "edge") offer("triangle", index, at, 2, radius, { face: faceRange(f, index) });
    } else {
      const face = faceRange(f, index);
      if (!face) continue;
      if (mode === "point" || altKey) offer("surface", face.index, at, 2, radius);
      else if (mode !== "edge") offer("face", face.index, at, 2, radius, { face });
    }
  }
  result.sort((a, b) => a.priority - b.priority || a.d - b.d || a.z - b.z);
  for (const candidate of result) {
    if (candidate.priority < 2) {
      const front = hitAt(candidate.px + r.left, candidate.py + r.top);
      if (
        front &&
        front.point.clone().sub(candidate.wp).dot(camera.getWorldDirection(new Vector3())) <
          -pixel * 0.7 - 1e-5
      )
        continue;
    }
    if (candidate.ref.kind === "vertex") {
      const edges = features.get(candidate.part.name).edges;
      candidate.edge = edges.find((e) => e.seam === candidate.ref.index);
    }
    return candidate;
  }
  return null;
}

// A small overlay mesh shares only the underlying typed arrays, not the renderer resources.
export function faceOverlay(color) {
  let current = null,
    node = null;
  function show(value) {
    if (node) node.visible = value;
    if (current?.cap) {
      const { cap, original } = current;
      cap.material.emissive.copy(original);
      if (value) cap.material.emissive.set(color).multiplyScalar(0.42);
    }
  }
  function clear() {
    show(false);
    if (node) {
      node.removeFromParent();
      node.geometry.dispose();
      node.material.dispose();
    }
    current = null;
    node = null;
  }
  function set(candidate) {
    // A section cap is drawn through a stencil and has no triangle range.
    const cap = candidate?.cutNormal && candidate.part.cap;
    if (cap) {
      if (current?.cap === cap) return;
      clear();
      current = { cap, original: cap.material.emissive.clone() };
      show(true);
      return;
    }
    if (!candidate?.face) {
      clear();
      return;
    }
    if (current?.part === candidate.part && current.face.first === candidate.face.first) return;
    clear();
    current = candidate;
    const { part, face } = candidate,
      geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(part.geo.attributes.position.array, 3));
    geo.setIndex(
      new BufferAttribute(
        part.geo.index.array.subarray(3 * face.first, 3 * (face.first + face.count)),
        1,
      ),
    );
    const material = new MeshBasicMaterial({
      color,
      side: DoubleSide,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      clippingPlanes: part.mesh.material.clippingPlanes,
    });
    node = new Mesh(geo, material);
    node.renderOrder = 20003;
    part.node.add(node);
  }
  return { set, clear, show };
}
