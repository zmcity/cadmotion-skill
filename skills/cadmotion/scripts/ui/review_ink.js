import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial } from "./three.js";

// Share the same projected shaft and wings between WebGL and pointer picking.
export function strokePaths(points, arrow) {
  if (!arrow) return [points];
  const [[a, b], [x, y]] = points;
  const theta = Math.atan2(y - b, x - a);
  const size = Math.min(16, Math.hypot(x - a, y - b) * 0.4);
  const wing = (angle) => [x - size * Math.cos(angle), y - size * Math.sin(angle)];
  return [points, [wing(theta - 0.5), [x, y], wing(theta + 0.5)]];
}

// One depth-tested mesh for the entire review. Expand strokes in CSS pixels, then
// put every corner (including the arrowhead and outline) back onto its 3D plane.
export function createInk(view, palette) {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 30003;
  view.scene.add(mesh);
  const colors = palette.map((hex) => new Color(hex)),
    white = new Color(0xffffff),
    blue = new Color(0x0075be);
  const circle = Array.from({ length: 13 }, (_, i) => [
    Math.cos((i * Math.PI) / 6),
    Math.sin((i * Math.PI) / 6),
  ]);
  let capacity = 0,
    count = 0,
    positions,
    rgb,
    width,
    height;

  function reserve(n) {
    if (count + n <= capacity) return;
    capacity = Math.max(1024, 2 * capacity, count + n);
    const pos = new Float32Array(capacity * 3),
      col = new Float32Array(capacity * 3);
    if (count) {
      pos.set(positions);
      col.set(rgb);
    }
    positions = pos;
    rgb = col;
    mesh.geometry.dispose();
    mesh.geometry = new BufferGeometry();
    mesh.geometry.setAttribute("position", new BufferAttribute(pos, 3));
    mesh.geometry.setAttribute("color", new BufferAttribute(col, 3));
  }
  function vertex(x, y, depth, color) {
    const i = count++ * 3;
    positions[i] = (2 * x) / width - 1;
    positions[i + 1] = 1 - (2 * y) / height;
    positions[i + 2] = depth(x, y);
    color.toArray(rgb, i);
  }
  function disk([x, y], r, depth, color) {
    reserve(36);
    for (let i = 0; i < 12; i++) {
      vertex(x, y, depth, color);
      vertex(x + circle[i][0] * r, y + circle[i][1] * r, depth, color);
      vertex(x + circle[i + 1][0] * r, y + circle[i + 1][1] * r, depth, color);
    }
  }
  function line(path, r, depth, color) {
    disk(path[0], r, depth, color);
    let [x, y] = path[0];
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i],
        length = Math.hypot(a - x, b - y);
      if (length < 0.25) continue;
      const dx = ((b - y) * r) / length,
        dy = ((x - a) * r) / length;
      reserve(6);
      vertex(x + dx, y + dy, depth, color);
      vertex(x - dx, y - dy, depth, color);
      vertex(a + dx, b + dy, depth, color);
      vertex(a + dx, b + dy, depth, color);
      vertex(a - dx, b - dy, depth, color);
      vertex(x - dx, y - dy, depth, color);
      disk(path[i], r, depth, color);
      x = a;
      y = b;
    }
  }
  function add(mark, projection, selected) {
    const { stroke, depth } = projection;
    if (!stroke || !depth) return;
    const paths = strokePaths(stroke, mark.kind === "arrow");
    if (selected) for (const path of paths) line(path, 3.5, depth, blue);
    for (const path of paths) line(path, 2.5, depth, white);
    for (const path of paths) line(path, 1.5, depth, colors[mark.color]);
    if (selected)
      for (const pt of [stroke[0], stroke.at(-1)]) {
        disk(pt, 6, depth, blue);
        disk(pt, 4, depth, white);
      }
  }
  return function renderInk(marks, project, focus = -1, draft = null) {
    mesh.visible = false;
    count = 0;
    width = view.viewport.clientWidth;
    height = view.viewport.clientHeight;
    if (!width || !height) return;
    marks.forEach((m, i) => {
      if (m && m.kind !== "note") add(m, project(m), i === focus);
    });
    if (draft) add(draft.mark, project(draft.mark, draft.plane), false);
    if (!count) return;
    const { camera } = view;
    mesh.matrix.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    mesh.matrixWorldNeedsUpdate = true;
    material.clippingPlanes = view.clipPlanes();
    mesh.geometry.setDrawRange(0, count);
    for (const attr of Object.values(mesh.geometry.attributes)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * 3);
      attr.needsUpdate = true;
    }
    mesh.visible = true;
  };
}
