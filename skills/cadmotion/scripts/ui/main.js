import * as T from "./three.js";
import { createPages } from "./pages.js";
import { createMaterials, readMaterials } from "./materials.js";
import { applyStyle } from "./surface.js";
import { createOrbit } from "./orbit.js";
import { createReview } from "./review.js";
import { createRuler } from "./ruler.js";
import { createAssemblyTree } from "./assembly_tree.js";
const $ = (id) => document.getElementById(id),
  all = (sel) => [...document.querySelectorAll(sel)];
const paths = {
  finish: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  plus: "M5 12h14M12 5v14",
  sidebar: "M3 4h18v16H3zM10 4v16M6 8h1M6 12h1M6 16h1",
  pages: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  pointer: "M4 3l5 17 3-7 7-3Z M12 13l7 7",
  plane: "M2 15l9-11 11 5-9 11ZM7 9l11 5M7 17l9-11",
  review:
    "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M8 9h8M8 13h5",
  camera:
    "M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  pen: "M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4",
  arrow: "M4 20 20 4M8 4h12v12",
  undo: "M4 4v6h6M4 10a8 8 0 1 1 .8 6",
  code: "M8 6 2 12l6 6M16 6l6 6-6 6M14 3l-4 18",
  external: "M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5",
  redo: "M20 4v6h-6M20 10a8 8 0 1 0-.8 6",
  reset: "M4 4v6h6M4 10a8 8 0 1 1 .8 6",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  folder: "M3 18V5a1 1 0 0 1 1-1h6l2 3h7a1 1 0 0 1 1 1v2M3 19l3-9h16l-3 9z",
  more: "M5 11a1 1 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0M19 11a1 1 0 1 0 .01 0",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  terminal: "m4 6 6 6-6 6m9-1h7",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2",
  power: "M12 2v9M7 5a9 9 0 1 0 10 0",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  mixed: "M2 12Q12-3 22 12 12 27 2 12ZM9 12h6",
  tag: "M3 3h8l10 10-8 8L3 11zM9 7.5A1.5 1.5 0 1 1 6 7.5 1.5 1.5 0 1 1 9 7.5",
  isolate: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M8 8h8v8H8z",
  off: "M3 3l18 18M2 12q2-4 5-5m3-2Q17 4 22 12l-3 4M5 15q5 6 11 3M10 10q-2 5 4 4",
  fold: "M6 10l6-6 6 6M6 14l6 6 6-6",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0M15 15l6 6",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4",
  home: "m3 11 9-8 9 8M5 10v10h5v-6h4v6h5V10",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6M8 12h8m-4-4v8",
  edges: "m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M7 14l-1 1m11-1 1 1m-6-8V5",
  grid: "M5 5h14v14H5zM12 2v20M2 12h20",
  slice: "M12 2v20M4 6h5v12H4zM15 6h5v12h-5M15 11l5-5m-5 11 5-5",
  layers: "m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  play: "M7 4v16l13-8z",
  pause: "M7 5v14M17 5v14",
  back: "M5 5v14M18 5l-10 7 10 7z",
  loop: "M4 11V9a3 3 0 0 1 3-3h13m-4-4 4 4-4 4m4 3v2a3 3 0 0 1-3 3H4m4-4-4 4 4 4",
  cube: "m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10",
  flip: "M4 8h16l-4-4M20 16H4l4 4",
  x: "M6 6l12 12M18 6 6 18",
  check: "M3 5h12v11H3zM9 9h12v11H9zM9 12l3-3M9 16l6-6M13 16l2-2",
  ruler: "M2 16 16 2l6 6L8 22ZM6 12l3 3m0-6 2 2m1-5 3 3",
  tree: "M5 3v15h6M5 8h6m1-2h8v5h-8zm0 10h8v5h-8z",
  sliders: "M2 7h6M12 7h10M2 17h11m4 0h5M8 4h4v6H8zm5 10h4v6h-4z",
};
function icon(k, n = 17) {
  return (
    '<svg width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="' +
    (k === "play" ? "currentColor" : "none") +
    '" stroke="currentColor" stroke-width="' +
    (k === "pause" ? 4 : 1.7) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[k] +
    '"/></svg>'
  );
}
all("[data-i]").forEach((el) => (el.innerHTML = icon(el.dataset.i)));
const el = (tag, cls = "", text = "") => {
  let node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};
const on = (id, cb) => ($(id).onclick = cb),
  active = (id, v) => {
    $(id).classList.toggle("active", !!v);
    $(id).setAttribute("aria-pressed", !!v);
  };
function tint(s) {
  s.style.setProperty("--pct", (100 * (s.value - s.min)) / Math.max(0.0001, s.max - s.min) + "%");
}
let noteTimer;
function note(text, ms = 3300) {
  $("notify").textContent = text;
  $("notify").hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => ($("notify").hidden = true), ms);
}
function dialog(title, text) {
  $("dialog").querySelector("h2").textContent = title;
  $("dialog").querySelector("pre").textContent = text;
  $("dialog").showModal();
}
on("close", () => $("dialog").close());
const token = document.querySelector("[name=client]").content;
async function api(cmd, data) {
  let r = await fetch("/api/" + cmd, {
    headers: { "X-CadMotion": token, "Content-Type": "application/json" },
    method: data ? "POST" : "GET",
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!r.ok) throw Error((await r.json()).error || r.status);
  if (!r.headers.get("content-type").includes("json")) return r.arrayBuffer();
  return r.json();
}
let stopped = false,
  meta = null,
  parts = [],
  rev = 0,
  status = {},
  activePath = "",
  displayedPage = null,
  pendingCheck = 0;
let fraction = 0,
  loop = true,
  playing = false,
  lastTime = 0,
  raf = 0,
  visibleEdges = true,
  visibleGrid = true,
  hidden = new Set(),
  beforeIsolation = null,
  selection = new Set(),
  hits = new Set(),
  motions = new Map();
let clip = false,
  clipAxis = "Y",
  sign = 1,
  clipU = 0.5,
  expl = 0,
  worldBox,
  center,
  unit,
  fitBox,
  grid,
  shadow,
  unitSpace = 1,
  span = 1,
  manualAxis = "Z";
const Vec = T.Vector3,
  Mat = T.Matrix4,
  Z = new Vec(0, 0, 1),
  axes = ["X", "Y", "Z"],
  dirs = axes.map((_, i) => new Vec().setComponent(i, 1));
const viewport = $("view"),
  scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10000);
camera.up.set(0, 0, 1);
camera.position.set(1, -2, 1);
let renderer;
try {
  renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    stencil: true,
    powerPreference: "high-performance",
  });
} catch (error) {
  $("loading").querySelector("b").textContent = "无法启动 WebGL 2";
  $("loading").querySelector("small").textContent = "请检查浏览器的硬件加速设置，或改用 Edge / Chrome。";
  $("loading").querySelector(".progress").hidden = true;
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
viewport.append(renderer.domElement);
renderer.localClippingEnabled = true;
const ctl = createOrbit(camera, renderer.domElement, invalidate, pickAt);
const hemi = new T.HemisphereLight(0xffffff, 0xd2dce7, 1.95);
scene.add(hemi);
for (const [x, y, z, p, c] of [
  [4, -6, 8, 1.95, 0xfffafa],
  [-5, -1, 4, 0.85, 0xe2efff],
  [2, 3, 3, 0.7, 0xfafcff],
]) {
  const l = new T.DirectionalLight(c, p);
  l.position.set(x, y, z);
  scene.add(l);
}
const plane = new T.Plane(),
  ray = new T.Raycaster();
const view = {
  api,
  note,
  icon,
  setLayerEye(id, name, shown, ready) {
    const eye = $(id);
    eye.disabled = !ready;
    eye.innerHTML = icon(shown ? "eye" : "off");
    eye.title = (shown ? "隐藏" : "显示") + name;
    eye.setAttribute("aria-label", eye.title);
    eye.setAttribute("aria-pressed", shown);
  },
  dialog,
  invalidate,
  camera,
  renderer,
  scene,
  viewport,
  hitAt,
  target: () => ctl.target.clone(),
  parts: () => parts,
  clipped: (point) => clip && plane.distanceToPoint(point) < -1e-6,
  clipPlanes: () => (clip ? [plane] : null),
  pause: () => play(false),
  ready: () =>
    !!meta &&
    status.page === displayedPage &&
    status.rev === rev &&
    !status.busy &&
    !status.error &&
    status.active === activePath,
  revision: () => rev,
  reviewActive: () => review.active,
};
const ruler = createRuler(view);
view.ruler = ruler;
const review = createReview(view);
const materials = createMaterials(view, {
  selection: () => [...selection].map((i) => parts[i]),
  refresh: () => {
    highlight();
    dimensions();
    invalidate();
  },
  reread: () => {
    renderTree();
    selectInfo();
    invalidate();
  },
});
const assembly = createAssemblyTree({
  api,
  note,
  icon,
  el,
  renderTree,
  parts: () => parts,
  invisible: (p) => hidden.has(p.i),
  setVisible(items, visible) {
    for (const p of items) {
      if (visible) hidden.delete(p.i);
      else {
        hidden.add(p.i);
        selection.delete(p.i);
      }
    }
    resetReport();
    refreshVisibility();
  },
  changed() {
    renderTree();
    selectInfo();
  },
});
function invalidate() {
  if (!raf) raf = requestAnimationFrame(frame);
}
function frame(now) {
  raf = 0;
  if (playing && meta) {
    let dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    let u = fraction + (dt * parseFloat($("speed").value)) / (plan?.duration || meta.duration);
    if (u >= 1) {
      if (loop) u %= 1;
      else {
        u = 1;
        play(false);
      }
    }
    seek(u, false);
    invalidate();
  }
  if (!meta) return;
  updateAxes();
  ruler.update();
  review.update();
  materials.update();
  renderer.render(scene, camera);
  ruler.draw();
  review.draw();
  pages.capture(displayedPage, rev, renderer.domElement);
}
function resize() {
  let w = viewport.clientWidth,
    h = viewport.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.top = span / 2;
  camera.bottom = -span / 2;
  camera.right = (span * 0.5 * w) / h;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  invalidate();
}
new ResizeObserver(resize).observe(viewport);
function orient(v) {
  if (!meta) return;
  ctl.orient(v, unit * 5);
  fit();
}
function fit() {
  if (!meta) return;
  const box = new T.Box3();
  for (const p of parts) if (p.visible) box.union(p.geo.boundingBox.clone().applyMatrix4(p.node.matrix));
  if (box.isEmpty()) box.copy(worldBox);
  fitBox = box;
  const size = box.getSize(new Vec()),
    c = box.getCenter(new Vec()),
    aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight),
    right = new Vec(1, 0, 0).applyQuaternion(camera.quaternion),
    up = new Vec(0, 1, 0).applyQuaternion(camera.quaternion);
  const project = (a) => Math.abs(a.x) * size.x + Math.abs(a.y) * size.y + Math.abs(a.z) * size.z;
  span = Math.max(project(right) / aspect, project(up), unit * 0.01) * 1.3;
  const dir = Z.clone().applyQuaternion(camera.quaternion);
  c.addScaledVector(up, span * 0.012);
  ctl.target.copy(c);
  camera.position.copy(c).addScaledVector(dir, Math.max(5 * unit, span * 3));
  camera.zoom = 1;
  camera.near = Math.max(1e-5, unit * 0.0001);
  camera.far = Math.max(unit * 40, span * 20);
  resize();
  ctl.update();
  invalidate();
}
function home() {
  if (meta) orient(new Vec(1.95, -1.88, 1.18));
}
function updateAxes() {
  let q = camera.quaternion.clone().invert(),
    d = [];
  for (let i = 0; i < 3; i++)
    for (let s of [-1, 1]) d.push({ v: dirs[i].clone().multiplyScalar(s).applyQuaternion(q), i, s });
  let lines = "",
    texts = "";
  for (const { i, s, v } of d.sort((a, z) => a.v.z - z.v.z)) {
    const x = 46 + 30 * v.x,
      y = 46 - 30 * v.y,
      c = ["#d95954", "#229d79", "#467fce"][i];
    lines +=
      '<path d="M46 46L' +
      x +
      " " +
      y +
      '" stroke="' +
      c +
      '" stroke-width="1.6" opacity="' +
      (s > 0 ? 0.85 : 0.3) +
      '"/>';
    texts +=
      '<g data-dir="' +
      (i + 1) * s +
      '"><circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      (s > 0 ? 9 : 4) +
      '" fill="' +
      (s > 0 ? c : "#fff") +
      '" stroke="' +
      c +
      '"/>' +
      (s > 0
        ? '<text x="' +
          x +
          '" y="' +
          (y + 4) +
          '" fill="white" text-anchor="middle">' +
          axes[i] +
          "</text>"
        : "") +
      "</g>";
  }
  const svg = '<svg viewBox="0 0 92 92">' + lines + texts + "</svg>";
  if ($("axis").dataset.svg !== svg) {
    $("axis").innerHTML = svg;
    $("axis").dataset.svg = svg;
  }
  const px = (viewport.clientHeight * camera.zoom) / span;
  const v = 75 / px;
  const step = 10 ** Math.floor(Math.log10(v));
  const len = step * (v / step >= 5 ? 5 : v / step >= 2 ? 2 : 1);
  $("ruler").style.width = len * px + "px";
  $("scale").lastElementChild.textContent = Number(len.toPrecision(4)) + " mm";
}
on("axis", (e) => {
  let j = Number(e.target.closest("[data-dir]")?.dataset.dir);
  if (j) orient(dirs[Math.abs(j) - 1].clone().multiplyScalar(Math.sign(j)));
});
function dispose(obj) {
  if (!obj) return;
  obj.traverse((x) => {
    x.geometry?.dispose();
    x.material?.map?.dispose();
    x.material?.dispose();
  });
  obj.removeFromParent();
}
function floorScene() {
  dispose(grid);
  dispose(shadow);
  const base = worldBox.min.z - unit * 0.008;
  const p = 10 ** Math.floor(Math.log10(unit / 10));
  unitSpace = p * ([1, 2, 5, 10].find((a) => a * p >= unit / 16) || 10);
  grid = new T.GridHelper(unitSpace * 150, 150, 0x94aabd, 0xadbdcb);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = base;
  grid.material.transparent = true;
  grid.material.opacity = 0.16;
  grid.material.depthWrite = false;
  grid.renderOrder = 30001;
  grid.visible = visibleGrid;
  scene.add(grid);
  const tex = document.createElement("canvas");
  tex.width = tex.height = 256;
  let ctx = tex.getContext("2d"),
    grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(20,46,66,.34)");
  grad.addColorStop(0.53, "rgba(34,50,75,.18)");
  grad.addColorStop(1, "rgba(60,98,112,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const sz = worldBox.getSize(new Vec());
  shadow = new T.Mesh(
    new T.PlaneGeometry(Math.max(sz.x, 0.1 * unit) * 1.85, Math.max(sz.y, 0.1 * unit) * 1.85),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(tex), transparent: true, depthWrite: false }),
  );
  shadow.position.set(center.x, center.y, base + 0.001 * unit);
  shadow.renderOrder = 30002;
  scene.add(shadow);
}
function makePart(p, i, buf, start, root = scene, bounds = worldBox) {
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array(buf, start + p.offset, p.nv), 3));
  if (p.nf) {
    geo.setIndex(new T.BufferAttribute(new Uint32Array(buf, start + p.offset + p.nv * 4, p.nf), 1));
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  bounds.union(geo.boundingBox);
  const node = new T.Group();
  node.matrixAutoUpdate = false;
  root.add(node);
  let mesh, edge;
  if (p.kind === "mesh") {
    mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color: p.color,
        roughness: 0.58,
        metalness: 0.08,
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    if (p.nf < 350000 && root === scene) {
      edge = new T.LineSegments(
        new T.EdgesGeometry(geo, 28),
        new T.LineBasicMaterial({ color: 0x253a4a, transparent: true, opacity: 0.34 }),
      );
      edge.renderOrder = 20002;
      node.add(edge);
    }
  } else if (p.kind === "line")
    mesh = new T.LineSegments(geo, new T.LineBasicMaterial({ color: p.color }));
  else
    mesh = new T.Points(geo, new T.PointsMaterial({ color: p.color, size: 7, sizeAttenuation: false }));
  mesh.renderOrder = 20001;
  mesh.userData.id = i;
  node.add(mesh);
  return {
    ...p,
    rawColor: p.color,
    mesh,
    geo,
    node,
    edge,
    base: new Mat(),
    center: geo.boundingBox.getCenter(new Vec()),
    direction: new Vec(...p.axis).normalize(),
    pivot: new Vec(...p.pivot),
    i,
    visible: true,
  };
}
function capFor(p) {
  const masks = [];
  for (const [side, op] of [
    [T.BackSide, T.IncrementWrapStencilOp],
    [T.FrontSide, T.DecrementWrapStencilOp],
  ]) {
    const m = new T.MeshBasicMaterial({
      side,
      depthWrite: false,
      depthTest: false,
      colorWrite: false,
      stencilWrite: true,
      stencilFunc: T.AlwaysStencilFunc,
      stencilFail: op,
      stencilZFail: op,
      stencilZPass: op,
      clippingPlanes: [plane],
    });
    const a = new T.Mesh(p.geo, m);
    a.renderOrder = 3 * p.i + masks.length + 1;
    p.node.add(a);
    masks.push(a);
  }
  const m = new T.MeshStandardMaterial({
    color: p.color,
    side: T.DoubleSide,
    roughness: 0.88,
    stencilWrite: true,
    stencilRef: 0,
    stencilFunc: T.NotEqualStencilFunc,
    stencilFail: T.ReplaceStencilOp,
    stencilZFail: T.ReplaceStencilOp,
    stencilZPass: T.ReplaceStencilOp,
  });
  const cap = new T.Mesh(new T.PlaneGeometry(unit * 16, unit * 16), m);
  cap.renderOrder = 3 * p.i + 3;
  cap.onAfterRender = (r) => r.clearStencil();
  scene.add(cap);
  p.cap = cap;
  p.masks = masks;
}
function section() {
  if (!meta) return;
  const k = axes.indexOf(clipAxis),
    lo = worldBox.min.getComponent(k),
    hi = worldBox.max.getComponent(k),
    x = lo + (hi - lo) * clipU;
  plane.normal.copy(dirs[k]).multiplyScalar(sign);
  plane.constant = -sign * x + unit * 0.000002;
  const cp = plane.projectPoint(center, new Vec());
  for (const p of parts) {
    for (const obj of [p.edge, p.mesh, ...(p.graphics || [])])
      if (obj) {
        const m = obj.material;
        if (!!m.clippingPlanes !== clip) {
          m.clippingPlanes = clip ? [plane] : null;
          m.needsUpdate = true;
        }
      }
    if (p.solid && clip && !p.cap) capFor(p);
    if (p.cap) {
      p.cap.position.copy(cp);
      p.cap.quaternion.setFromUnitVectors(Z, plane.normal);
      p.cap.visible = clip && p.visible;
      for (const m of p.masks) m.visible = clip && p.visible;
    }
  }
  $("planeValue").textContent = x.toFixed(2) + " mm";
  $("sectionBox").hidden = !clip;
  active("clip", clip);
  $("plane").value = clipU * 1000;
  tint($("plane"));
  all("#axes button").forEach((btn) => btn.classList.toggle("active", btn.textContent === clipAxis));
  active("flip", sign < 0);
  invalidate();
}
// Each task is specified in removal order. Assembly evaluates the same poses backwards.
let plan = null,
  backwards = false,
  normalTime = 0,
  previousStage = -1,
  oldLoop = false;
function program() {
  const stages = meta.stages || [];
  let duration = 0;
  for (const q of stages) {
    q.start = duration;
    duration += q.duration;
    q.end = duration;
  }
  return { stages, duration };
}
function stepView(reverse) {
  if (!meta?.stages?.length) return;
  const swap = !!plan;
  if (swap && backwards === reverse) {
    play(!playing);
    return;
  }
  play(false);
  resetReport();
  if (!swap) {
    normalTime = fraction;
    oldLoop = loop;
    motions.clear();
    selection.clear();
    resetVisibility();
    expl = 0;
  }
  const old = swap ? fraction : 0;
  plan = program();
  backwards = reverse;
  previousStage = -1;
  if (!swap || old >= 0.99999 || old <= 0.00001) fraction = 0;
  else fraction = 1 - old;
  loop = false;
  active("loop", false);
  active("explode", !reverse);
  active("assemble", reverse);
  $("normal").hidden = false;
  $("steps").hidden = false;
  $("right").scrollTop = 0;
  $("stats").hidden = true;
  $("design").hidden = true;
  $("timeline").hidden = false;
  $("explodeBox").hidden = true;
  $("stepMode").textContent = reverse ? "分步装配" : "分步拆解";
  $("duration").textContent = "/ " + plan.duration.toFixed(2) + " s";
  $("stageSelect").replaceChildren();
  $("markers").replaceChildren();
  const stages = reverse ? [...plan.stages].reverse() : plan.stages;
  stages.forEach((step, j) => {
    const opt = el("option", "", j + 1 + " · " + (reverse ? step.back : step.title));
    opt.value = j;
    $("stageSelect").append(opt);
  });
  $("stageSelect").onchange = () => gotoStage(+$("stageSelect").value);
  shadow.visible = false;
  refreshVisibility();
  seek(fraction);
  fit();
  play(true);
}
function exitSteps() {
  if (!plan) return;
  play(false);
  plan = null;
  loop = oldLoop;
  active("loop", loop);
  active("explode", false);
  active("assemble", false);
  $("normal").hidden = true;
  $("steps").hidden = true;
  $("stats").hidden = !meta.tracks.length;
  $("design").hidden = !meta.params.length;
  $("duration").textContent = "/ " + meta.duration.toFixed(2) + " s";
  shadow.visible = true;
  previousStage = -1;
  for (const p of parts) {
    p.removed = false;
    p.running = false;
    p.row?.classList.remove("done", "instep");
  }
  buildRail();
  refreshVisibility();
  seek(normalTime);
  fit();
}
function gotoStage(index) {
  if (!plan) return;
  play(false);
  const a = plan.stages,
    N = a.length;
  let f = 0;
  if (index >= N) f = 1;
  else if (index >= 0) {
    const st = a[backwards ? N - 1 - index : index];
    f = ((backwards ? plan.duration - st.end : st.start) + 0.00001) / plan.duration;
  }
  seek(f);
  fit();
}
function animateStages() {
  const { duration, stages } = plan,
    N = stages.length;
  const pos = (backwards ? 1 - fraction : fraction) * duration;
  let ix = stages.findIndex((s) => (backwards ? s.end >= pos : s.end > pos));
  if (ix < 0) ix = N - 1;
  const cur = stages[ix],
    index = backwards ? N - 1 - ix : ix,
    move = previousStage !== index;
  for (const p of parts) {
    p.seqShift.set(0, 0, 0);
    p.removed = false;
    p.running = false;
    p.seqAxis = null;
    p.seqAngle = 0;
  }
  for (const st of stages) {
    if (st.start > pos) break;
    const clock = Math.min(1, Math.max(0, (pos - st.start) / st.duration));
    const f = clock * clock * (3 - 2 * clock);
    for (const a of st.actions) {
      const p = parts[a.i];
      if (!p) continue;
      if (st === cur && fraction < 1) p.running = true;
      if (a.take && clock >= 1 - 1e-8) {
        p.removed = true;
        continue;
      }
      if (a.v) p.seqShift.addScaledVector(new Vec(...a.v), f);
      if (a.path) {
        const h = f * (a.path.length - 1),
          m = Math.min(Math.floor(h), a.path.length - 2),
          u = h - m;
        const v = a.path[m].map((x, j) => x + (a.path[m + 1][j] - x) * u);
        p.seqShift.add(new Vec(...v));
        p.seqAngle += v[3];
        p.seqAxis = a.axis;
        p.seqPivot = a.pivot;
      }
      if (a.spin && clock > 0) {
        p.seqAxis = a.axis;
        p.seqPivot = a.pivot;
        p.seqAngle = Math.min(a.spin, (360 * f * Math.hypot(...a.v)) / a.pitch);
      }
    }
  }
  let count = 0;
  for (const p of parts) {
    let m = p.node.matrix.identity();
    if (p.seqAxis && Math.abs(p.seqAngle) > 1e-9) {
      const axis = new Vec(...p.seqAxis).normalize(),
        point = new Vec(...p.seqPivot);
      m.makeTranslation(...p.seqPivot)
        .multiply(new Mat().makeRotationAxis(axis, (p.seqAngle * Math.PI) / 180))
        .multiply(new Mat().makeTranslation(-point.x, -point.y, -point.z));
    }
    m.premultiply(new Mat().makeTranslation(...p.seqShift.toArray()));
    p.node.matrixWorldNeedsUpdate = true;
    p.node.visible = p.visible = !p.removed && !hidden.has(p.i);
    if (p.cap) p.cap.visible = p.visible && clip;
    p.row?.classList.toggle("done", p.removed);
    p.row?.classList.toggle("instep", p.running);
    if (p.removed) count++;
  }
  const label =
    fraction >= 1
      ? backwards
        ? "装配完成，点击运动返回"
        : "拆解完成，点击装配复原"
      : backwards
        ? cur.back
        : cur.title;
  $("stepTitle").textContent = label;
  $("stepNo").textContent = index + 1 + " / " + N;
  $("stageSelect").value = String(index);
  $("prevStep").disabled = index === 0 && fraction <= 0.0001;
  $("nextStep").disabled = fraction >= 1;
  $("taken").textContent = "当前组 " + cur.actions.length + " 件  ·  已移出 " + count + " 件";
  $("scrub").value = Math.round(fraction * 10000);
  tint($("scrub"));
  $("time").textContent = (fraction * duration).toFixed(2);
  $("frame").textContent = backwards ? "装配" : "拆解";
  if (move || fraction === 1) {
    const b = el("div", "seqbar");
    b.append(el("strong", "", index + 1 + " / " + N), el("span", "", label));
    $("markers").replaceChildren(b);
    highlight();
    previousStage = index;
  }
  if (move) fit();
  dimensions();
  liveDistance();
  invalidate();
}
on("nextStep", () => gotoStage(previousStage + 1));
on("prevStep", () => gotoStage(fraction === 1 ? previousStage : Math.max(0, previousStage - 1)));
on("assemble", () => stepView(true));
on("normal", exitSteps);

function buildRail() {
  const moving = meta.animated || [...motions.values()].some((m) => m.animate);
  $("timeline").hidden = !moving;
  $("markers").replaceChildren();
  const markers = meta.animated
    ? meta.markers
    : [
        [0, "起点"],
        [0.5, "终点"],
        [1, "返回"],
      ];
  for (const [t, label] of markers) {
    let b = el("button", "", label);
    b.style.left = 100 * t + "%";
    b.dataset.t = t;
    b.onclick = () => {
      play(false);
      seek(t);
    };
    $("markers").append(b);
  }
}
function decode(buf) {
  const n = new DataView(buf).getUint32(0, true);
  return { info: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), offset: 4 + n };
}

// Render inactive files on one reusable, small canvas. No model scripts run here.
let thumbRenderer;
async function preview(buf, page) {
  const saved = await readMaterials(api, page);
  if (!thumbRenderer) {
    thumbRenderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    thumbRenderer.setSize(474, 300, false);
  }
  const { info, offset } = decode(buf);
  const root = new T.Scene(),
    box = new T.Box3(),
    cam = new T.OrthographicCamera();
  for (const light of scene.children) if (light.isLight) root.add(light.clone());
  try {
    const items = info.parts.map((p, i) => makePart(p, i, buf, offset, root, box));
    const overrides = new Map(saved.items.map((row) => [row.name, row.style]));
    await Promise.all(
      items.map((p) => {
        const style = overrides.get(p.name) || p.style;
        if (style) return applyStyle(p, style).catch(() => {});
      }),
    );
    const [a, b, t] = bracket(info.start, info);
    box.makeEmpty();
    for (const p of items) {
      posed(p, items, a, b, t);
      p.node.matrix.copy(p.base);
      p.node.matrixWorldNeedsUpdate = true;
      box.union(p.geo.boundingBox.clone().applyMatrix4(p.base));
    }
    const size = Math.max(0.001, box.getSize(new Vec()).length());
    const c = box.getCenter(new Vec());
    const flat = items.every((p) => !p.solid) && box.max.z - box.min.z < 0.0001;
    cam.up.set(0, flat ? 1 : 0, flat ? 0 : 1);
    cam.position.copy(c).addScaledVector(flat ? Z : new Vec(1.95, -1.88, 1.18).normalize(), size * 4);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    const projected = box.applyMatrix4(cam.matrixWorldInverse).getSize(new Vec());
    cam.top = Math.max(projected.y, projected.x / 1.58, size * 0.01) * 0.62;
    cam.right = cam.top * 1.58;
    cam.bottom = -cam.top;
    cam.left = -cam.right;
    cam.near = size * 0.001;
    cam.far = size * 10;
    cam.updateProjectionMatrix();
    thumbRenderer.render(root, cam);
    return thumbRenderer.domElement;
  } finally {
    dispose(root);
  }
}

const pageViews = new Map();
function rememberPage() {
  if (!meta || !displayedPage) return;
  play(false);
  renderer.render(scene, camera);
  pages.capture(displayedPage, rev, renderer.domElement, true);
  pageViews.set(displayedPage, {
    names: JSON.stringify(parts.map((p) => p.name)),
    position: camera.position.clone(),
    orientation: camera.quaternion.clone(),
    target: ctl.target.clone(),
    zoom: camera.zoom,
    near: camera.near,
    far: camera.far,
    span,
    clip,
    clipAxis,
    clipU,
    sign,
    expl,
    fraction,
    steps: !!plan,
    backwards,
    normalTime,
    speed: $("speed").value,
    loop: plan ? oldLoop : loop,
    visibleEdges,
    visibleGrid,
    hidden: new Set(hidden),
    selection: new Set(selection),
    motions: new Map(motions),
    manualAxis,
    isolation: beforeIsolation && new Set(beforeIsolation),
    search: $("search").value,
    notes: $("reviewVisible").getAttribute("aria-pressed"),
    rulers: $("rulerEye").getAttribute("aria-pressed"),
    tree: assembly.snapshot(),
  });
}
function restorePage(saved) {
  if (saved.steps && meta.stages?.length) {
    stepView(saved.backwards);
    play(false);
    seek(saved.fraction);
  }
  camera.position.copy(saved.position);
  camera.quaternion.copy(saved.orientation);
  ctl.target.copy(saved.target);
  camera.zoom = saved.zoom;
  camera.near = saved.near;
  camera.far = saved.far;
  span = saved.span;
  resize();
  ctl.update();
  review.show(saved.notes === "true");
  ruler.show(saved.rulers === "true");
}
function newScene(buf, s, savedMaterials) {
  materials.unbind();
  if (plan) exitSteps();
  const wasPlaying = playing;
  play(false);
  const previous = parts.map((p) => p.name).join("|");
  for (const p of parts) {
    dispose(p.node);
    dispose(p.cap);
  }
  const { info, offset } = decode(buf);
  meta = info;
  worldBox = new T.Box3();
  parts = meta.parts.map((p, i) => makePart(p, i, buf, offset));
  for (const p of parts) p.seqShift = new Vec();
  $("assemble").hidden = !meta.stages?.length;

  const pageChanged = displayedPage !== s.page;
  const keep = !pageChanged && activePath === s.active && previous === parts.map((p) => p.name).join("|");
  const last = pageViews.get(s.page);
  const saved = !keep && last?.names === JSON.stringify(parts.map((p) => p.name)) ? last : null;
  displayedPage = s.page;
  pageViews.delete(s.page);
  activePath = s.active;
  review.bind(activePath, pageChanged);
  rev = s.rev;
  ruler.bind(activePath, pageChanged);
  materials.bind(s, savedMaterials);
  center = worldBox.getCenter(new Vec());
  unit = Math.max(worldBox.getSize(new Vec()).length(), 0.001);
  ray.params.Line.threshold = unit * 0.006;
  ray.params.Points.threshold = unit * 0.01;
  if (!keep) {
    $("right").scrollTop = 0;
    fraction = saved ? (saved.steps ? saved.normalTime : saved.fraction) : meta.start;
    clip = saved?.clip ?? !!meta.section;
    clipAxis = saved?.clipAxis ?? meta.section?.[0] ?? "Y";
    clipU = saved?.clipU ?? meta.section?.[1] ?? 0.5;
    sign = saved?.sign ?? 1;
    expl = saved?.expl ?? 0;
    hidden = saved?.hidden ?? new Set();
    selection = saved?.selection ?? new Set();
    beforeIsolation = saved?.isolation ?? null;
    $("search").value = saved?.search ?? "";
    motions = saved?.motions ?? new Map();
    manualAxis = saved?.manualAxis ?? "Z";
    visibleGrid = saved?.visibleGrid ?? true;
    visibleEdges = saved?.visibleEdges ?? true;
    loop = saved?.loop ?? true;
    $("speed").value = saved?.speed ?? "1×";
    active("grid", visibleGrid);
    active("edges", visibleEdges);
    active("loop", loop);
  }
  for (const p of parts) {
    let v = p.center.clone().sub(center);
    if (v.length() < 0.04 * unit) v.set(0, 0, p.i % 2 ? -1 : 1);
    p.delta = p.explode
      ? new Vec(...p.explode)
      : v.normalize().multiplyScalar(unit * (0.22 + 0.075 * (p.i % 4)));
  }
  floorScene();
  $("count").textContent = parts.length;
  $("loading").hidden = true;
  $("timeline").hidden = !meta.animated;
  document.title = (meta.title || meta.filename) + " · CadMotion";
  buildRail();
  $("readouts").replaceChildren();
  for (const a of meta.tracks) {
    const div = el("div", "readout");
    div.append(el("span", "", a.label));
    const field = el("span");
    a.display = el("b");
    field.append(a.display, el("small", "", a.unit));
    div.append(field);
    $("readouts").append(div);
  }
  $("stats").hidden = !meta.tracks.length;
  $("duration").textContent = "/ " + meta.duration.toFixed(2) + " s";
  $("info").textContent =
    parts.length + " 个对象  ·  " + parts.reduce((s, p) => s + p.nf / 3, 0).toLocaleString() + " 三角面";
  // HTML range steps are relative to min. Keep the origin on the 0.01 mm grid.
  $("offset").min = -Math.ceil(unit);
  $("offset").max = Math.ceil(unit);
  $("offset").step = 0.01;
  $("angle").step = 0.1;
  createParams();
  assembly.bind(activePath, saved?.tree, pageChanged);
  renderTree();
  resetReport();
  refreshVisibility();
  setExplode(expl, false);
  seek(fraction, false);
  section();
  selectInfo();
  resize();
  if (saved) restorePage(saved);
  else if (!keep) {
    if (parts.every((p) => !p.solid) && worldBox.max.z - worldBox.min.z < 0.0001) orient(Z);
    else home();
  } else if (wasPlaying) play(true);
  invalidate();
}
function bracket(t, model = meta) {
  let a = 0,
    z = model.times.length - 1;
  while (z - a > 1) {
    const n = (a + z) >> 1;
    if (model.times[n] < t) a = n;
    else z = n;
  }
  return [a, z, (t - model.times[a]) / (model.times[z] - model.times[a])];
}
function posed(p, items, a, b, t) {
  const m = p.base.identity();
  if (p.keys) {
    const v = p.keys[a].map((e, i) => e + (p.keys[b][i] - e) * t);
    const q = new T.Quaternion().setFromAxisAngle(p.direction, (v[3] * Math.PI) / 180);
    m.compose(new Vec(...v).add(p.pivot), q, new Vec(...v.slice(4))).multiply(
      new Mat().makeTranslation(-p.pivot.x, -p.pivot.y, -p.pivot.z),
    );
  }
  if (p.parent >= 0) m.premultiply(items[p.parent].base);
  return m;
}
function seek(t, clear = true) {
  if (!meta) return;
  if (clear) resetReport();
  fraction = Math.min(1, Math.max(0, t));
  if (plan) {
    animateStages();
    return;
  }
  const [a, b, lerp] = bracket(fraction),
    mix = (x, y) => x + (y - x) * lerp;
  for (const p of parts) {
    const m = posed(p, parts, a, b, lerp);
    const manual = motions.get(p.i);
    if (manual) {
      const factor = manual.animate ? 0.5 - 0.5 * Math.cos(fraction * 2 * Math.PI) : 1;
      const c = p.center.clone().applyMatrix4(m);
      const rot = new Mat();
      for (let k = 0; k < 3; k++)
        rot.premultiply(new Mat().makeRotationAxis(dirs[k], (manual.r[k] * factor * Math.PI) / 180));
      const x = c.clone().add(new Vec(...manual.d).multiplyScalar(factor));
      m.premultiply(
        new Mat()
          .makeTranslation(...x.toArray())
          .multiply(rot)
          .multiply(new Mat().makeTranslation(-c.x, -c.y, -c.z)),
      );
    }
    p.node.matrix.copy(m);
    if (expl > 0) {
      const u = Math.min(1, Math.max(0, expl * parts.length - (parts.length - 1 - p.i)));
      p.node.matrix.premultiply(
        new Mat().makeTranslation(
          ...p.delta
            .clone()
            .multiplyScalar(u * u * (3 - 2 * u))
            .toArray(),
        ),
      );
    }
    p.node.matrixWorldNeedsUpdate = true;
  }
  for (const tr of meta.tracks)
    tr.display.textContent = mix(tr.values[a], tr.values[b]).toFixed(tr.digits);
  $("scrub").value = Math.round(fraction * 10000);
  tint($("scrub"));
  $("time").textContent = (fraction * meta.duration).toFixed(2);
  const list = all("#markers button");
  let current = list.filter((btn) => Number(btn.dataset.t) <= fraction + 0.00001).pop();
  list.forEach((q) => q.classList.toggle("current", q === current));
  $("frame").textContent = playing ? "正在播放" : current?.textContent || "";
  dimensions();
  liveDistance();
  invalidate();
}
function play(v) {
  if (v && (review.active || ruler.active || !meta || $("timeline").hidden || stopped)) return;
  playing = v;
  lastTime = performance.now();
  if (v) {
    resetReport();
    if (fraction >= 0.9999) seek(0, false);
    invalidate();
  }
  $("play").innerHTML = icon(v ? "pause" : "play", 18);
  if (!v && meta && parts.length) seek(fraction, false);
}
function setExplode(value, refit = true) {
  if (!meta) return;
  expl = value;
  shadow.visible = expl === 0;
  grid.position.z = worldBox.min.z - unit * 0.008 + expl * Math.min(0, ...parts.map((p) => p.delta.z));
  $("gap").value = 100 * value;
  tint($("gap"));
  $("explodeValue").textContent = Math.round(100 * value) + "%";
  $("explodeBox").hidden = !expl && refit;
  active("explode", expl > 0);
  if (!value) $("explodeBox").hidden = true;
  seek(fraction);
  if (refit) fit();
}
function renderTree() {
  const tree = $("tree"),
    y = tree.scrollTop;
  tree.replaceChildren();
  for (const p of parts) p.row = null;
  assembly.render(tree, (p, edit) => {
    let row = el("div", "node"),
      item = el("button", "part");
    row.dataset.id = p.i;
    const label = p.color_code ? p.color_code + " · " + p.name : p.name;
    item.title = p.region ? label + " · 涂色区「" + p.region + "」" : label;
    item.innerHTML = icon(p.kind === "line" ? "code" : "cube", 16);
    let svg = item.firstElementChild;
    svg.style.color = p.color;
    svg.style.fill = p.color + "32";
    const caption = el("span", "", label);
    if (p.color_hex) {
      const swatch = el("small", "hexHint", p.color_hex);
      swatch.style.setProperty("--sample", p.color_hex);
      caption.append(swatch);
      item.title += " · " + p.color_hex;
    }
    item.append(caption);
    item.onclick = (e) => select(p.i, e.ctrlKey || e.metaKey || e.shiftKey);
    item.ondblclick = () => {
      selection = new Set([p.i]);
      isolate();
    };
    const eye = el("button", "icon objectEye");
    eye.onclick = () => assembly.toggle([p]);
    const solo = el("button", "icon solo");
    solo.title = "隐藏其他";
    solo.innerHTML = icon("isolate", 16);
    solo.onclick = () => {
      if (!selection.has(p.i)) selection = new Set([p.i]);
      isolate();
    };
    row.append(item, edit, solo, eye);
    p.row = row;
    p.eye = eye;
    p.solo = solo;
    return row;
  });
  tree.scrollTop = y;
  highlight();
}
function highlight() {
  // Keep the original finish when the selection is the entire isolated view.
  const isolated =
    beforeIsolation !== null &&
    hidden.size + selection.size === parts.length &&
    [...selection].every((i) => !hidden.has(i));
  for (const p of parts) {
    let sel = selection.has(p.i),
      tintSelected = sel && !isolated && !materials.editing && !p.displayStyle,
      hit = hits.has(p.i),
      tint = hit
        ? "#ec4c31"
        : tintSelected
          ? selection.size > 1 && [...selection][1] === p.i
            ? "#fa9b32"
            : "#218af0"
          : p.color;
    if (plan && p.running && !hit && !sel) tint = "#f4a734";
    p.mesh.material.color.set(tint);
    if (p.mesh.material.emissive) p.mesh.material.emissive.set(tintSelected ? "#06443e" : "#000000");
    if (p.edge)
      p.edge.material.color.set(
        hit ? "#a72a1c" : sel && !isolated && !materials.editing ? "#00786b" : "#253a4a",
      );
    p.cap?.material.color.set(tint);
    if (p.row) {
      p.row.classList.toggle("sel", sel);
      p.row.classList.toggle("off", hidden.has(p.i));
      p.row.classList.toggle("conflict", hit);
      p.solo.setAttribute(
        "aria-label",
        sel && selection.size > 1
          ? "隐藏其他，保留选中的 " + selection.size + " 个零件"
          : "隐藏其他，仅显示 " + p.name,
      );
      p.eye.title = hidden.has(p.i) ? "显示" : "隐藏";
      p.eye.setAttribute("aria-label", p.eye.title + "对象「" + p.name + "」");
      p.eye.setAttribute("aria-pressed", String(!hidden.has(p.i)));
      p.eye.innerHTML = icon(hidden.has(p.i) ? "off" : "eye", 15);
    }
  }
  invalidate();
}
function resetVisibility() {
  hidden.clear();
  beforeIsolation = null;
}
function refreshVisibility() {
  assembly.refresh();
  $("isolationBar").hidden = beforeIsolation === null;
  $("hiddenCount").textContent = "已隐藏 " + hidden.size + " 件";
  for (const p of parts) {
    p.visible = !hidden.has(p.i) && !p.removed;
    p.node.visible = p.visible;
    if (p.edge) p.edge.visible = visibleEdges;
  }
  section();
  highlight();
  selectInfo();
}
function select(i, multi = false) {
  if (!multi) selection.clear();
  if (i != null) {
    if (multi && selection.has(i)) selection.delete(i);
    else selection.add(i);
  }
  highlight();
  selectInfo();
}
let gapWorker = null,
  nearVersion = 0,
  inFlight = false,
  nearQueued = false;
function liveDistance(reset = false) {
  if (reset) {
    gapWorker?.terminate();
    gapWorker = null;
    inFlight = false;
    nearQueued = false;
    $("pairSection").hidden = true;
  }
  if (selection.size !== 2) return;
  let pair = [...selection].map((i) => parts[i]);
  if (!pair.every((p) => p && p.kind === "mesh")) return;
  $("pairSection").hidden = false;
  nearVersion++;
  if (inFlight) {
    nearQueued = true;
    return;
  }
  const data = { mats: pair.map((p) => p.node.matrix.toArray()), version: nearVersion };
  if (!gapWorker) {
    $("near").textContent = "计算中…";
    gapWorker = new Worker("/measure.js", { type: "module" });
    data.geometry = pair.map((p) => ({ v: p.geo.attributes.position.array, t: p.geo.index.array }));
    gapWorker.onmessage = (e) => {
      const { gap, error } = e.data;
      inFlight = false;
      $("near").textContent = error
        ? "此组合不支持"
        : gap < 0.00001
          ? "接触或相交"
          : gap.toFixed(3) + " mm";
      $("near").classList.toggle("touch", gap < 0.00001);
      if (nearQueued) {
        nearQueued = false;
        liveDistance();
      }
    };
    gapWorker.onerror = () => {
      inFlight = false;
      $("near").textContent = "无法估算";
    };
  }
  inFlight = true;
  gapWorker.postMessage(data);
}
function dimensions() {
  const box = new T.Box3(),
    v = new Vec(),
    selected = selection.size ? [...selection].map((i) => parts[i]) : parts.filter((p) => p.visible);
  for (const p of selected) {
    let m = p.node.matrix,
      e = m.elements;
    for (const g of p.graphics || []) {
      if (g.userData.thickness_mm > 0) {
        const coords = g.geometry.attributes.position;
        for (let k = 0; k < coords.count; k++)
          box.expandByPoint(v.fromBufferAttribute(coords, k).applyMatrix4(m));
      }
    }
    if ([1, 2, 4, 6, 8, 9].every((i) => Math.abs(e[i]) < 1e-9)) {
      box.union(p.geo.boundingBox.clone().applyMatrix4(m));
      continue;
    }
    const verts = p.geo.attributes.position.array;
    for (let k = 0; k < verts.length; k += 3) box.expandByPoint(v.fromArray(verts, k).applyMatrix4(m));
  }
  const sz = box.getSize(v);
  $("size").textContent =
    sz
      .toArray()
      .map((k) => Number(k.toFixed(2)))
      .join(" × ") + " mm";
  $("size").title = "当前可见或所选零件的网格外形尺寸（世界坐标）";
}

function selectInfo() {
  if (!meta) return;
  liveDistance(true);
  let p = selection.size === 1 ? parts[[...selection][0]] : null;
  $("kind").textContent = p
    ? assembly.pathOf(p).join(" / ") + " / " + (p.solid ? "实体" : p.kind === "line" ? "线框" : "曲面")
    : selection.size
      ? "多选"
      : parts.length > 1
        ? "装配体"
        : "单件预览";
  $("title").textContent = p
    ? p.name
    : selection.size
      ? "选中 " + selection.size + " 个零件"
      : meta.title || meta.filename;
  $("selTools").hidden = !selection.size;
  $("manual").hidden = !p || !!plan;
  $("distance").disabled = selection.size !== 2 || [...selection].some((i) => !parts[i].solid);
  $("advice").textContent =
    selection.size === 2 ? "测量包含完整几何，不受剖切影响" : "选中两个零件可测量间距";
  if (p) manualInfo();
  materials.summary();
  dimensions();
}
function isolate() {
  if (!selection.size) return;
  // Switching between parts should keep the original manual visibility choices.
  if (beforeIsolation === null) beforeIsolation = new Set(hidden);
  hidden = new Set(parts.filter((p) => !selection.has(p.i)).map((p) => p.i));
  resetReport();
  refreshVisibility();
  fit();
}
function manualInfo() {
  let id = [...selection][0];
  if (id == null) return;
  const m = motions.get(id) || { d: [0, 0, 0], r: [0, 0, 0] },
    k = axes.indexOf(manualAxis);
  $("offset").value = m.d[k];
  active("oscillate", m.animate);
  $("angle").value = m.r[k];
  $("offsetText").textContent = Number(m.d[k].toFixed(2)) + " mm";
  $("angleText").textContent = m.r[k] + "°";
  $("manualD").value = m.d[k];
  $("manualR").value = m.r[k];
  tint($("angle"));
  tint($("offset"));
  all("#directions button").forEach((b) => b.classList.toggle("active", b.textContent === manualAxis));
}
let paramTimer;
async function flushParams() {
  if (!paramTimer) return;
  clearTimeout(paramTimer);
  paramTimer = null;
  await send("params", { values: Object.fromEntries(meta.params.map((p) => [p.label, p.value])), rev });
}
function createParams() {
  let box = $("params");
  box.replaceChildren();
  $("design").hidden = !meta.params.length;
  for (let p of meta.params) {
    const displayParam = () => p.value + " " + p.unit;
    const row = el("div", "rangeLabel", p.label),
      out = el("span", "", displayParam()),
      slider = el("input");
    row.append(out);
    Object.assign(slider, { type: "range", min: p.low, max: p.high, step: p.step, value: p.value });
    slider.setAttribute("aria-label", p.label);
    tint(slider);
    slider.oninput = () => {
      p.value = Number(slider.value);
      out.textContent = displayParam();
      tint(slider);
      clearTimeout(paramTimer);
      paramTimer = setTimeout(flushParams, 260);
    };
    box.append(row, slider);
  }
}
function resetReport() {
  pendingCheck++;
  if (hits.size) {
    hits.clear();
    highlight();
  }
  $("report").hidden = true;
  $("check").disabled = false;
  $("check").textContent = "检查当前帧干涉";
  $("check").insertAdjacentHTML("afterbegin", icon("check"));
}
async function inspect(type) {
  if (!meta) return;
  play(false);
  resetReport();
  let id = pendingCheck,
    ids = type === "distance" ? [...selection] : parts.filter((p) => p.visible).map((p) => p.i);
  if (!ids.length) return note("没有可见零件");
  let report = $("report");
  report.hidden = false;
  report.className = "";
  report.textContent = "正在计算当前姿态…";
  $("check").disabled = true;
  try {
    const res = await api(type, { ids, rev, matrices: parts.map((p) => p.node.matrix.toArray()) });
    if (id !== pendingCheck) return;
    if (res.error) throw Error(res.error);
    if (type === "export") {
      const url = URL.createObjectURL(new Blob([res]));
      const a = el("a");
      a.download = meta.filename.replace(/\.[^.]+$/, "") + "-pose.step";
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      report.textContent = "已导出 " + ids.length + " 个可见对象";
      return;
    }
    if (type === "distance") {
      report.textContent = "最短距离  " + res.distance.toFixed(4) + " mm";
      return;
    }
    if (res.hits.length || res.failed.length) report.className = "warn";
    let text = [
      res.count < 2
        ? "可检查的实体不足两个"
        : res.hits.length
          ? "发现 " + res.hits.length + " 对干涉"
          : res.failed.length
            ? "部分计算未完成"
            : "当前帧未发现干涉",
    ];
    for (const [i, j, v] of res.hits) {
      hits.add(i);
      hits.add(j);
      text.push(parts[i].name + " / " + parts[j].name + " · " + v.toPrecision(4) + " mm³");
    }
    text.push(
      res.count +
        " 个实体 · " +
        res.tests +
        " 对候选" +
        (res.skipped ? " · 跳过 " + res.skipped + " 件" : ""),
    );
    if (res.failed.length) text.push("计算失败 " + res.failed.length + " 对");
    highlight();
    report.textContent = text.join("\n");
  } catch (e) {
    if (id === pendingCheck) {
      report.className = "warn";
      report.textContent = e.message.slice(-400);
    }
  } finally {
    if (id === pendingCheck) $("check").disabled = false;
  }
}
function menus(id) {
  for (const n of ["commands", "sampleMenu"]) $(n).hidden = n !== id || !$(n).hidden;
}
on("more", () => menus("commands"));
on("samples", () => menus("sampleMenu"));
document.addEventListener("click", (e) => {
  if (!e.target.closest(".drop") || e.target.closest(".menu")) menus("");
});
async function send(cmd, data = {}) {
  try {
    const s = await api(cmd, { ...data, page: status.page });
    if (!stopped && s.page === status.page) status = s;
    return s;
  } catch (e) {
    note(e.message);
  }
}
on("edit", () => send("edit"));
on("file", () => send("edit"));
let changing = false,
  sequence = 0;
async function changePage(cmd, data = {}) {
  if (stopped || changing || !materials.canLeave() || !review.canLeave()) return;
  changing = true;
  const ticket = ++sequence;
  $("open").disabled = $("addPage").disabled = true;
  $("modelPanel").inert = true;
  try {
    await flushParams();
    const s = await api(cmd, data);
    if (!stopped) await present(s, ticket);
  } catch (e) {
    note(e.message);
  } finally {
    changing = false;
    $("modelPanel").inert = !status.page || displayedPage !== status.page;
    $("open").disabled = $("addPage").disabled = false;
  }
}
on("reload", () => send("reload"));
on("watch", () => send("watch", { watch: !status.watch }));
all("[data-example]").forEach(
  (e) => (e.onclick = () => changePage("example", { key: e.dataset.example })),
);
on("stop", async () => {
  if (!materials.canLeave() || !review.canLeave()) return;
  if (!confirm("停止本地预览服务？建模文件会保留。")) return;
  play(false);
  stopped = true;
  await send("quit");
  $("status").lastElementChild.textContent = "服务已停止";
  note("服务已停止，可以关闭此标签页。", 86400000);
});
on("toggleTree", () => $("left").classList.toggle("extended"));
on("togglePanel", () => $("right").classList.toggle("extended"));
on("details", () =>
  dialog(
    "构建日志",
    [status.path, status.error, status.log || (!status.error ? "模型已生成。" : "")]
      .filter(Boolean)
      .join("\n\n"),
  ),
);
on("status", $("details").onclick);
on("banner", $("details").onclick);
on("about", () =>
  dialog(
    "CadMotion 使用说明",
    "左侧页面栏可多选添加模型。拖动缩略图排序，Page Up / Page Down 翻页。点页面栏右上角的方格查看总览。关闭页会保留源文件。\n\n选中零件后点右侧「材料与外观」，可查物性、编辑表面或在平面上添加图文。正厚度图文会形成凸起网格。使用右上角菜单导出 GLB 或材料 JSON。\n\n点击量尺或批注右侧的眼睛，可分别显示或隐藏标注。按 M 开启智能测量，依次选取点、边或面。每把量尺可以独立显示直线和 X、Y、Z 距离。\n\n按 A 进入批注，V 选择标记。点选平面画箭头和笔迹，文字附着于参考点。普通模式点击卡片或编号可读全文。点击「复制截图」可复制当前视角和批注，单独隐藏或按平面隐藏的内容不计入截图，再按 Ctrl+V 粘贴。\n\n打开可信的 .py 文件，保存后自动更新。也可打开 .step、.stp 或 .stl。\n\n按住左键拖动可连续翻过顶部和底部。右键平移，滚轮缩放。点击坐标轴切换方向，双击零件只显示它。点击眼睛切换组、主体或对象的显示，右键编辑标签。Ctrl 多选后测距。\n\nF 保持方向并适配窗口    H 恢复等轴视图    E 轮廓    G 网格\nC 剖切    R 重新生成    空格 播放或暂停\nEsc 清除选择    方向键 逐步移动时间轴\n\n试动绕零件包围盒中心，沿世界坐标轴调整。上层零件的运动会传给子件。检查使用当前可见实体，忽略视觉剖切，包含试动与分解偏移。\n\n脚本定义的是运动学轨迹。分步拆装独立于运动时间轴。未计算受力、变形和摩擦。",
  ),
);
on("fit", fit);
on("reset", home);
on("sideView", () => {
  if (meta) orient(new Vec(1, 0, 0));
});
on("frontView", () => {
  if (meta) orient(new Vec(0, -1, 0));
});
on("grid", () => {
  visibleGrid = !visibleGrid;
  if (grid) grid.visible = visibleGrid;
  active("grid", visibleGrid);
  invalidate();
});
on("edges", () => {
  visibleEdges = !visibleEdges;
  active("edges", visibleEdges);
  if (meta) refreshVisibility();
});
on("clip", () => {
  clip = !clip;
  section();
  if (clip && innerWidth <= 855) $("right").classList.add("extended");
});
on("unclip", $("clip").onclick);
on("flip", () => {
  sign *= -1;
  section();
});
all("#axes button").forEach(
  (b) =>
    (b.onclick = () => {
      clipAxis = b.textContent;
      section();
    }),
);
$("plane").oninput = (e) => {
  clipU = +e.target.value / 1000;
  section();
};
on("explode", () => {
  if (meta?.stages?.length) {
    stepView(false);
    return;
  }
  setExplode(expl ? 0 : 0.48);
  if (expl && innerWidth <= 855) $("right").classList.add("extended");
});
on("collapse", () => setExplode(0));
$("gap").oninput = (e) => {
  const v = +e.target.value / 100;
  setExplode(v, false);
  $("explodeBox").hidden = false;
};
$("gap").onchange = () => fit();
on("back", () => {
  play(false);
  seek(0);
});
on("play", () => play(!playing));
on("loop", () => {
  loop = !loop;
  active("loop", loop);
});
$("scrub").oninput = (e) => {
  const x = +e.target.value / 10000;
  play(false);
  seek(x);
};
on("restoreVisibility", () => {
  if (beforeIsolation === null) return;
  hidden = beforeIsolation;
  beforeIsolation = null;
  selection.clear();
  resetReport();
  refreshVisibility();
  fit();
});
on("showAll", () => {
  resetVisibility();
  resetReport();
  if (meta) {
    refreshVisibility();
    fit();
  }
});
on("hide", () => {
  for (const k of selection) hidden.add(k);
  selection.clear();
  resetReport();
  refreshVisibility();
});
on("clear", () => select(null));
on("isolate", isolate);
on("check", () => inspect("check"));
on("distance", () => inspect("distance"));
on("export", () => inspect("export"));
on("defaults", () => {
  clearTimeout(paramTimer);
  paramTimer = null;
  send("params", { rev, values: {} });
});
all("#directions button").forEach(
  (b) =>
    (b.onclick = () => {
      manualAxis = b.textContent;
      manualInfo();
    }),
);
for (const id of ["offset", "angle"])
  $(id).oninput = () => {
    play(false);
    const i = [...selection][0],
      m = motions.get(i) || { d: [0, 0, 0], r: [0, 0, 0] };
    m[id === "angle" ? "r" : "d"][axes.indexOf(manualAxis)] = +$(id).value;
    motions.set(i, m);
    if (m.animate) {
      m.animate = false;
      buildRail();
    }
    manualInfo();
    seek(fraction);
  };
for (const [num, slider] of [
  ["manualD", "offset"],
  ["manualR", "angle"],
]) {
  $(num).onchange = () => {
    if (!isFinite($(num).valueAsNumber)) return manualInfo();
    $(slider).value = $(num).value;
    $(slider).oninput();
  };
  $(num).onkeydown = (e) => {
    if (e.key === "Enter") $(num).blur();
  };
}
on("oscillate", () => {
  const i = [...selection][0],
    m = motions.get(i);
  if (!m || ![...m.d, ...m.r].some(Boolean)) return note("先调整平移或旋转，再播放往复运动");
  play(false);
  m.animate = !m.animate;
  manualInfo();
  buildRail();
  resize();
  seek(m.animate ? 0 : fraction);
  if (m.animate) {
    loop = true;
    active("loop", true);
    play(true);
  }
});
on("resetPose", () => {
  play(false);
  motions.clear();
  buildRail();
  manualInfo();
  seek(fraction);
});
function pick(e) {
  return hitAt(e.clientX, e.clientY)?.part.i ?? null;
}
function hitAt(clientX, clientY) {
  if (!meta) return null;
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const r = viewport.getBoundingClientRect();
  ray.setFromCamera(
    new T.Vector2((2 * (clientX - r.left)) / r.width - 1, 1 - (2 * (clientY - r.top)) / r.height),
    camera,
  );
  let best = Infinity,
    result = null;
  const cut =
    clip && plane.distanceToPoint(ray.ray.origin) < 0 ? ray.ray.intersectPlane(plane, new Vec()) : null;
  for (const p of parts) {
    if (!p.visible) continue;
    const intersections = ray.intersectObject(p.mesh, false);
    // A cut face is drawn by the stencil pass. Match it instead of picking the far wall.
    if (cut && p.solid) {
      const distance = ray.ray.origin.distanceTo(cut);
      let count = 0,
        previous = -Infinity;
      for (const hit of intersections) {
        if (hit.distance >= distance - 1e-6) break;
        if (hit.distance - previous > 1e-6) count++;
        previous = hit.distance;
      }
      if (count % 2 && distance < best) {
        result = { part: p, point: cut, cutNormal: plane.normal.clone() };
        best = distance;
      }
    }
    for (const hit of intersections) {
      if (!clip || plane.distanceToPoint(hit.point) >= -1e-6) {
        if (hit.distance < best) {
          result = {
            part: p,
            point: hit.point,
            faceIndex: hit.faceIndex,
            lineIndex: hit.index,
            localNormal: hit.face?.normal.clone(),
          };
          best = hit.distance;
        }
        break;
      }
    }
  }
  return result;
}
function pickAt(e) {
  if (!meta) return;
  if (materials.pick(e)) return;
  if (ruler.active) return ruler.pick(e);
  if (review.readAt(e)) return;
  const i = pick(e);
  select(i, e.ctrlKey || e.metaKey || e.shiftKey);
  if (i != null) parts[i].row?.scrollIntoView({ block: "nearest" });
}
viewport.ondblclick = (e) => {
  if ($("dialog").open || materials.editing || ruler.active || ctl.dragged) return;
  const i = pick(e);
  if (i != null) {
    select(i);
    isolate();
  } else {
    $("showAll").click();
  }
};
window.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && e.target.matches(".layerEye")) return;
  if ($("reviewDialog").open || $("copyDialog").open || $("classDialog").open || $("dialog").open) return;
  if (materials.editing && materials.key(e)) return;
  if (changing || pages.key(e) || !status.page || displayedPage !== status.page || review.key(e)) return;
  if (e.key === " " && e.target.closest("#pageBar,#togglePages")) return;
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    !meta ||
    $("dialog").open ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)
  )
    return;
  const key = e.key.toLowerCase();
  if (ruler.active && key === "escape") {
    e.preventDefault();
    ruler.escape();
    return;
  }
  const m = {
    " ": "play",
    f: "fit",
    h: "reset",
    g: "grid",
    e: "edges",
    c: "clip",
    r: "reload",
    a: "reviewToggle",
    m: "rulerToggle",
    escape: "clear",
  }[key];
  if (m) {
    e.preventDefault();
    $(m).click();
  }
  if (["arrowleft", "arrowright"].includes(key) && !$("timeline").hidden) {
    play(false);
    seek(fraction + (key === "arrowleft" ? -1 : 1) / (plan?.duration || meta.duration) / 30);
    e.preventDefault();
  }
});
const pages = createPages({
  api,
  icon,
  change: changePage,
  preview,
  requestFrame: invalidate,
  pause: () => {
    if (!meta || displayedPage !== status.page) return;
    play(false);
    renderer.render(scene, camera);
    pages.capture(displayedPage, rev, renderer.domElement, true);
  },
});
function releaseScene() {
  materials.unbind();
  if (plan) exitSteps();
  play(false);
  if (review.active) $("reviewDone").click();
  ruler.close();
  for (const p of parts) {
    dispose(p.node);
    dispose(p.cap);
  }
  dispose(grid);
  dispose(shadow);
  grid = shadow = meta = displayedPage = null;
  parts = [];
  activePath = "";
  rev = 0;
  selection.clear();
  liveDistance(true);
  $("count").textContent = "0";
  $("tree").replaceChildren();
}
function waitForPage(s, waiting) {
  $("pageHost").classList.toggle("waiting", waiting);
  $("modelPanel").inert = waiting || changing;
  $("pageWait").hidden = !waiting;
  if (!waiting) return;
  const empty = !s.page;
  document.title = empty ? "CadMotion" : s.filename + " · CadMotion";
  $("pageMessage").textContent = empty ? "添加模型页" : s.error ? "当前页构建失败" : "正在构建模型";
  $("pageInfo").textContent = empty
    ? "可同时打开多个 STEP、STL 或可信 Python 文件。"
    : s.error
      ? s.filename + "\n" + s.error.trim().split("\n").pop()
      : s.filename;
  $("pageWait").querySelector(".progress").hidden = empty || !!s.error;
  $("pageAction").hidden = !empty && !s.error;
  $("pageAction").textContent = empty ? "打开文件" : "重新生成";
  $("pageAction").onclick = () => (empty ? changePage("open") : send("reload"));
}
async function present(s, ticket) {
  if (ticket !== sequence || stopped) return;
  if (s.page !== status.page) {
    if (displayedPage === status.page && s.pages.some((p) => p.id === displayedPage)) rememberPage();
    if (!s.rev && meta) releaseScene();
    resetReport();
    clearTimeout(paramTimer);
    paramTimer = null;
    $("left").classList.remove("extended");
    $("right").classList.remove("extended");
  }
  status = s;
  pages.sync(s);
  for (const id of pageViews.keys()) if (!s.pages.some((p) => p.id === id)) pageViews.delete(id);
  $("filename").textContent = s.filename;
  $("file").title = s.path;
  $("file").disabled = $("edit").disabled = !s.path.toLowerCase().endsWith(".py");
  $("watch").disabled = $("reload").disabled = !s.page;
  $("watch").classList.toggle("paused", !s.watch);
  $("watch").lastElementChild.textContent = s.watch ? "实时同步" : "已暂停";
  $("status").className = s.error ? "err" : s.busy ? "busy" : "";
  $("status").lastElementChild.textContent = !s.page
    ? "就绪"
    : s.error
      ? "构建失败"
      : s.busy
        ? "正在构建"
        : "构建成功";
  $("cost").textContent = s.ms ? (s.ms >= 1000 ? (s.ms / 1000).toFixed(2) + " s" : s.ms + " ms") : "";
  $("banner").hidden = !s.error;
  $("banner").textContent = s.error
    ? (s.rev ? "保留本页上次模型 · " : "") + s.error.trim().split("\n").pop() + "  ·  查看详情"
    : "";
  const switching = displayedPage !== s.page || !s.page;
  if (switching) {
    waitForPage(s, true);
    $("rulerToggle").disabled = $("reviewToggle").disabled = $("capture").disabled = true;
    $("rulerEye").disabled = $("reviewVisible").disabled = true;
    $("info").textContent = "";
  }
  $("export").disabled = !s.rev || !!s.error || s.busy;
  if (!s.rev) return;
  if (switching || s.rev !== rev) {
    if (materials.editing && !switching && !materials.allowReload()) return;
    const [buf, savedMaterials] = await Promise.all([
      api("mesh?page=" + s.page + "&v=" + s.rev),
      readMaterials(api, s.page),
    ]);
    if (ticket !== sequence || stopped) return;
    waitForPage(s, false);
    newScene(buf, s, savedMaterials);
  }
}
let fails = 0;
async function poll() {
  if (stopped) return;
  const ticket = sequence;
  try {
    if (changing) return;
    const s = await api("state");
    await present(s, ticket);
    fails = 0;
  } catch (e) {
    if (ticket !== sequence) return;
    if (++fails === 2) {
      $("status").className = "err";
      $("status").lastElementChild.textContent = "连接异常";
      note(e.message, 4500);
      console.error(e);
    }
  } finally {
    if (!stopped) setTimeout(poll, fails ? 1400 : 420);
  }
}
active("grid", visibleGrid);
active("loop", loop);
active("edges", visibleEdges);
resize();
poll();
