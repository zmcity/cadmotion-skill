import { Matrix4 } from "./three.js";
import { snap, isPoint, label, names, localPoint, screen, faceOverlay, faceRange } from "./ruler_pick.js";
const $ = (id) => document.getElementById(id);
const blue = "#08669b",
  amber = "#bd4e0f";
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const length = (d) => (d > 1e-8 && d < 0.001 ? "<0.001" : d.toFixed(3));
// Rigid motion shared by the two targets preserves their local closest points.
function signature([a, b]) {
  const relative = a.clone().invert().multiply(b);
  const linear = a.clone().setPosition(0, 0, 0);
  const metric = linear.clone().transpose().multiply(linear);
  return [...relative.elements, ...metric.elements].map((n) => n.toFixed(9)).join(",");
}
const fieldNames = { d: "直线", x: "X", y: "Y", z: "Z" };
function settings(holder, initial, save) {
  let fields = initial;
  const controls = document.createElement("div");
  controls.className = "measureFields";
  holder.replaceChildren(controls);
  function display() {
    for (const b of controls.querySelectorAll("[data-field]"))
      b.setAttribute("aria-pressed", fields.includes(b.dataset.field));
  }
  for (const [key, title] of Object.entries({ ...fieldNames, all: "全显", none: "全隐" })) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = title;
    if (key.length === 1) b.dataset.field = key;
    b.onclick = () => {
      fields =
        key === "all"
          ? "dxyz"
          : key === "none"
            ? ""
            : [..."dxyz"].filter((c) => (c === key ? !fields.includes(c) : fields.includes(c))).join("");
      display();
      save(fields);
    };
    controls.append(b);
  }
  display();
}
function lines(s, fields) {
  if (!fields) return [];
  const value = [];
  if (fields.includes("d")) value.push("直线 " + s.value);
  const axes = [..."xyz"].flatMap((c, i) =>
    fields.includes(c)
      ? [fieldNames[c] + " " + Number(Math.abs(s.delta.getComponent(i)).toFixed(3))]
      : [],
  );
  if (axes.length) value.push((s.approx ? "≈ " : "") + axes.join("   ") + (value.length ? "" : " mm"));
  return value;
}

export function createRuler(view) {
  const { api, note, viewport, camera, invalidate } = view;
  const canvas = $("rulerLayer"),
    ctx = canvas.getContext("2d");
  const button = $("rulerToggle"),
    tip = $("rulerTip"),
    panel = $("rulerPanel");
  const hoverFace = faceOverlay(0x22c7ff),
    selectedFace = faceOverlay(0xffa12d);
  const filters = [...document.querySelectorAll("[data-snap]")];
  let enabled = false,
    shown = true,
    mode = "auto",
    first = null,
    hover = null,
    drag = null,
    boxes = [];
  let file = null,
    features = null,
    parts = new Map(),
    ticket = 0,
    solving = false,
    fetching = false;
  let results = new WeakMap(),
    hot = null,
    rows = new Map(),
    pendingPointer = null;
  const sources = new Map();
  const status = (msg, warning = false) => {
    $("rulerStatus").textContent = msg;
    $("rulerStatus").classList.toggle("warning", warning);
  };
  function setStatus() {
    if (!file) return;
    $("rulerRetry").hidden = !file.error;
    if (file.error) return status(file.error, true);
    if (file.saving || file.dirty) return status("保存中…");
    if (fetching) return status("正在识别几何特征…");
    if (!file.loaded) return status("读取量尺…");
    if (file.demo) return status("内置示例 · 量尺保留到服务关闭");
    status(
      file.items.length ? "已保存在模型旁 · " + file.items.length + " 条量尺" : "测量后自动保存到模型旁",
    );
  }
  async function save(f) {
    if (f.saving || !f.loaded) return;
    f.saving = true;
    f.error = "";
    setStatus();
    try {
      while (f.dirty) {
        const items = f.items;
        const out = await api("rulers", { path: f.path, items, version: f.version });
        f.version = out.version;
        f.dirty = items !== f.items;
      }
    } catch (e) {
      f.error = "未保存 · " + e.message;
      note(f.error, 5000);
    } finally {
      f.saving = false;
      if (file === f) setStatus();
    }
  }
  function commit(items) {
    file.items = items;
    file.dirty = true;
    hot = null;
    boxes = [];
    refresh();
    save(file);
  }
  function canLeave() {
    if (!file?.dirty) return true;
    if (file.saving) {
      note("正在保存量尺，请稍后重试");
      return false;
    }
    return confirm("部分量尺未保存，仍要离开当前设计吗？");
  }
  window.addEventListener("beforeunload", (e) => {
    if ([...sources.values()].some((f) => f.dirty)) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  async function read(f) {
    if (f.loading) return;
    f.loading = true;
    try {
      const out = await api("rulers", { path: f.path });
      Object.assign(f, out, { loaded: true, error: "" });
    } catch (e) {
      f.error = "读取量尺失败 · " + e.message;
      note(f.error);
    } finally {
      f.loading = false;
      if (file === f) refresh();
    }
  }
  async function loadFeatures(forPlane = false) {
    if (features || fetching || !file?.loaded || file.error) return;
    if (!forPlane && !enabled && !file.items.length) return;
    const tag = ticket;
    fetching = true;
    setStatus();
    try {
      const result = await api("features", { rev: view.revision() });
      if (tag !== ticket) return;
      if (result.error) throw Error(result.error.split("\n").at(-1));
      features = new Map(result.parts.map((p) => [p.name, p]));
    } catch (e) {
      if (tag === ticket) {
        file.error = "特征读取失败 · " + e.message;
        note(file.error);
      }
    } finally {
      if (tag === ticket) {
        fetching = false;
        setStatus();
        hint();
        invalidate();
      }
    }
  }
  // Plane picking and measuring are mutually exclusive and share the same transient overlay.
  function previewFace(hit) {
    if (enabled) return;
    if (hit?.cutNormal) return hoverFace.set(hit);
    if (hit?.faceIndex == null) return hoverFace.clear();
    if (!features) {
      loadFeatures(true);
      return hoverFace.clear();
    }
    const part = hit.part;
    const face = faceRange(features.get(part.name), hit.faceIndex);
    hoverFace.set({ part, face });
  }
  function bind(path, fresh) {
    ticket++;
    fetching = solving = false;
    features = null;
    results = new WeakMap();
    parts = new Map(view.parts().map((p) => [p.name, p]));
    drop();
    hot = drag = null;
    boxes = [];
    if (fresh || file?.path !== path) {
      close();
      if (file && !file.dirty) sources.delete(file.path);
      shown = true;
      file = sources.get(path) || { path, items: [], loaded: false };
      sources.set(path, file);
    } else if (file.loaded && !file.dirty) file.error = "";
    refresh();
    if (!file.loaded) read(file);
  }
  function hint() {
    $("rulerHint").textContent = !features
      ? file?.error
        ? "请重试"
        : "识别几何中…"
      : first
        ? "已选 " + names[first.ref.kind] + " · 选择第二项"
        : "选择第一个对象";
    $("rulerCancel").hidden = !first;
  }
  function leaveHover() {
    pendingPointer = hover = null;
    tip.hidden = true;
    hoverFace.clear();
    invalidate();
  }
  function drop() {
    first = null;
    selectedFace.clear();
    leaveHover();
    hint();
  }
  function close() {
    if (!enabled) return;
    enabled = false;
    hot = null;
    drop();
    document.body.classList.remove("measuring");
    $("timeline").inert = false;
    button.classList.remove("active");
    button.setAttribute("aria-pressed", "false");
    $("rulerDock").hidden = panel.hidden = true;
    $("right").classList.remove("extended");
    refresh();
  }
  function start() {
    if (enabled) return close();
    if (view.reviewActive()) $("reviewToggle").click();
    view.pause();
    enabled = true;
    document.body.classList.add("measuring");
    $("timeline").inert = true;
    button.classList.add("active");
    button.setAttribute("aria-pressed", "true");
    $("rulerDock").hidden = panel.hidden = false;
    $("right").scrollTop = 0;
    refresh();
  }
  function refresh() {
    if (!file) return;
    const n = file.items.length;
    button.disabled = !file.loaded && !file.error;
    $("rulerCount").textContent = n;
    $("rulerCount").hidden = !n;
    syncVisibility();
    $("rulerClear").disabled = !n;
    rows.clear();
    $("rulerRows").replaceChildren();
    if (enabled)
      file.items.forEach((m, i) => {
        const row = document.createElement("article"),
          head = document.createElement("div");
        const value = document.createElement("strong"),
          remove = document.createElement("button");
        value.textContent = "计算中…";
        remove.textContent = "删除";
        remove.title = "删除第 " + (i + 1) + " 条量尺";
        remove.onclick = () => commit(file.items.filter((item) => item !== m));
        const number = document.createElement("b");
        number.textContent = i + 1;
        number.className = "rulerNumber";
        head.append(number, value, remove);
        row.append(head);
        m.refs.forEach((r, j) => {
          const text = document.createElement("small");
          text.textContent = (j ? "B　" : "A　") + label(r);
          row.append(text);
        });
        const delta = document.createElement("small");
        row.append(delta);
        const fields = document.createElement("div");
        fields.className = "fieldBox";
        row.append(fields);
        settings(fields, m.fields, (fields) => {
          const next = { ...m, fields };
          if (results.has(m)) results.set(next, results.get(m));
          const scroll = $("right").scrollTop;
          commit(file.items.map((item) => (item === m ? next : item)));
          $("right").scrollTop = scroll;
        });
        row.onmouseenter = () => {
          hot = m;
          invalidate();
        };
        row.onmouseleave = () => {
          hot = null;
          invalidate();
        };
        $("rulerRows").append(row);
        rows.set(m, { row, value, delta });
      });
    loadFeatures();
    hint();
    setStatus();
    invalidate();
  }
  button.onclick = start;
  $("rulerEnd").onclick = close;
  $("rulerCancel").onclick = drop;
  $("rulerRetry").onclick = () => {
    if (!file.loaded) return read(file);
    if (file.dirty) return save(file);
    file.error = "";
    loadFeatures();
  };
  $("rulerClear").onclick = () => {
    if (confirm("清空当前模型的全部量尺？")) {
      drop();
      commit([]);
    }
  };
  function syncVisibility() {
    view.setLayerEye("rulerEye", "量尺标注", shown, file.loaded);
    $("rulerVisible").textContent = shown ? "隐藏量尺" : "显示量尺";
    $("rulerVisible").disabled = !file.items.length;
    canvas.hidden = !enabled && (!file.items.length || !shown);
    if (!shown) boxes = [];
  }
  $("rulerEye").onclick = $("rulerVisible").onclick = () => {
    shown = !shown;
    syncVisibility();
    invalidate();
  };
  filters.forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.snap;
        filters.forEach((t) => t.setAttribute("aria-pressed", t === b));
        leaveHover();
      }),
  );
  function pick(e) {
    if (!features || !view.ready()) return note("请等模型和特征加载完毕");
    const target = snap(view, features, e, mode);
    if (!target) return note("没有可用的吸附对象，试试放大或切换点、线、面");
    leaveHover();
    if (!first) {
      first = target;
      selectedFace.set(target);
      hint();
      invalidate();
      return;
    }
    const a = first.ref,
      b = target.ref;
    if (
      a.part === b.part &&
      a.kind === b.kind &&
      a.index === b.index &&
      (!isPoint(a) || localPoint(a.at).distanceTo(localPoint(b.at)) < 1e-7)
    )
      return note("请选择另一个测量对象");
    if (file.items.length >= 100) return note("请先移除不用的量尺");
    drop();
    commit([...file.items, { id: crypto.randomUUID(), fields: "dxyz", refs: [a, b], offset: [0, 0] }]);
    $("rulerRows").lastElementChild?.scrollIntoView({ block: "nearest" });
  }
  // The exact closest points are returned in the current pose. Store them locally so orbit,
  // zoom and rigid motion never require an extra query for a point-to-point dimension.
  async function solve(requests) {
    const tag = ticket;
    solving = true;
    try {
      const response = await api("measure", {
        rev: view.revision(),
        pairs: requests.map((r) => r.pair),
      });
      if (tag !== ticket) return;
      if (response.error) throw Error(response.error.split("\n").at(-1));
      response.results.forEach((row, i) => {
        const { item, pair, key } = requests[i];
        if (row.error) {
          results.set(item, { error: row.error, key });
          return;
        }
        const pts = row.points.map((p, j) =>
          localPoint(p).applyMatrix4(new Matrix4().fromArray(pair.matrices[j]).invert()),
        );
        results.set(item, { pts, mesh: row.mesh, key, d: row.distance });
      });
    } catch (e) {
      if (tag === ticket)
        for (const r of requests) results.set(r.item, { error: e.message, key: r.key });
    } finally {
      if (tag === ticket) {
        solving = false;
        invalidate();
      }
    }
  }
  function state(item) {
    const pair = item.refs.map((ref) => parts.get(ref.part));
    if (!pair.every(Boolean)) return { error: "找不到原零件，请重选" };
    const mats = pair.map((p) => p.node.matrix),
      key = signature(mats);
    const last = results.get(item);
    const current = last && (last.key === key || (!last.error && item.refs.every(isPoint)));
    if (current && last.error) return { error: last.error };
    const request = !current
      ? { item, key, pair: { refs: item.refs, matrices: mats.map((m) => m.toArray()) } }
      : null;
    if (!last?.pts) return { request };
    const pts = last.pts.map((p, j) => p.clone().applyMatrix4(mats[j]));
    const delta = pts[1].clone().sub(pts[0]);
    const d = current && last.key === key ? last.d : delta.length();
    const hidden = pair.some((p) => !p.visible) || pts.some(view.clipped);
    const value = (last.mesh || !current ? "≈ " : "") + length(d) + " mm";
    return { pts, delta, request, hidden, value, mesh: last.mesh, approx: last.mesh || !current };
  }
  function options() {
    return (file?.items || []).map((m, i) => ({
      id: m.id,
      title: "量尺 " + (i + 1) + " · " + m.refs.map(label).join(" → "),
    }));
  }
  function annotate(mark) {
    if (!mark.ruler?.fields) return mark;
    const m = file?.items.find((m) => m.id === mark.ruler.id);
    const s = m ? state(m) : null;
    const detail = s?.pts
      ? lines(s, mark.ruler.fields)
      : [
          !file?.loaded
            ? "正在读取量尺"
            : !s
              ? "关联量尺已移除"
              : s.error
                ? "量尺需复核"
                : "正在计算距离",
        ];
    return { ...mark, text: [mark.text, ...detail].filter(Boolean).join(String.fromCharCode(10)) };
  }
  function update() {
    if (!file || !features) return;
    if (pendingPointer && enabled) {
      const e = pendingPointer;
      pendingPointer = null;
      hover = snap(view, features, e, mode);
      hoverFace.set(hover);
      tip.hidden = !hover;
      if (hover) {
        const rect = viewport.getBoundingClientRect();
        tip.textContent = names[hover.ref.kind] + " · " + hover.part.name;
        tip.style.left = clamp(e.clientX - rect.left + 16, 4, rect.width - tip.offsetWidth - 5) + "px";
        tip.style.top = clamp(e.clientY - rect.top - 38, 6, rect.height - tip.offsetHeight - 6) + "px";
      }
    }
    const queue = [];
    for (const m of file.items) {
      const s = state(m);
      if (s.request) queue.push(s.request);
      const r = rows.get(m);
      if (r) {
        const selected = s.pts ? lines(s, m.fields) : [];
        const value = s.error ? "需要复核" : !m.fields ? "已隐藏" : selected[0] || "计算中…";
        if (r.value.textContent !== value) r.value.textContent = value;
        const extra =
          s.error ||
          [s.hidden ? "零件不可见" : "", s.mesh ? "网格" : "", selected[1] || ""]
            .filter(Boolean)
            .join(" · ");
        if (r.delta.textContent !== extra) r.delta.textContent = extra;
        r.row.classList.toggle("active", hot === m);
        r.delta.classList.toggle("warning", !!s.error);
      }
    }
    if (queue.length && !solving && view.ready()) solve(queue);
  }
  function drawTarget(c, t, w, h, color, name) {
    if (!t?.part.visible) return;
    const convert = (v) => screen(localPoint(v).applyMatrix4(t.part.node.matrix), camera, w, h);
    const [x, y] = convert(t.ref.at);
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = 3;
    c.lineJoin = "round";
    if (t.curve) {
      c.beginPath();
      for (const pt of t.curve) c.lineTo(...convert(pt));
      c.stroke();
    }
    c.beginPath();
    c.arc(x, y, 7, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "white";
    c.lineWidth = 2;
    c.stroke();
    if (t.ref.kind === "center") {
      c.beginPath();
      c.moveTo(x - 11, y);
      c.lineTo(x + 11, y);
      c.moveTo(x, y - 11);
      c.lineTo(x, y + 11);
      c.stroke();
    }
    if (name) {
      c.font = "bold 13px Arial";
      c.fillStyle = color;
      c.fillText(name, x + 9, y - 8);
    }
    c.restore();
  }
  function paint(c, w, h, capture = false) {
    if (!capture) boxes = [];
    if (!shown || !file?.items.length) return;
    c.save();
    c.lineJoin = c.lineCap = "round";
    c.font = "600 14px Segoe UI, Microsoft YaHei UI, sans-serif";
    const placed = [];
    for (const m of file.items) {
      const s = state(m);
      if (!s.pts || s.hidden || !m.fields) continue;
      const [[x, y], [a, b]] = s.pts.map((p) => screen(p, camera, w, h));
      const d = Math.hypot(a - x, b - y);
      const ux = d > 2 ? (a - x) / d : 1,
        uy = d > 2 ? (b - y) / d : 0;
      const color = hot === m && !capture ? amber : blue;
      const bx = (x + a) / 2,
        by = (y + b) / 2;
      const labels = lines(s, m.fields),
        bh = labels.length > 1 ? 46 : 29;
      const bw = Math.ceil(Math.max(...labels.map((t) => c.measureText(t).width))) + 24;
      const custom = drag?.item === m ? drag.offset : m.offset;
      const auto = !custom[0] && !custom[1];
      let tx, ty;
      const shift = d < bw + 26 ? (d + bw) / 2 + 19 : 0;
      for (const offset of [-48, 48, -108, 108, -166, 166, -224, 224]) {
        tx = clamp(bx + (auto ? -uy * offset + shift * ux : custom[0]), bw / 2 + 5, w - bw / 2 - 5);
        ty = clamp(
          by + (auto ? ux * offset + shift * uy : custom[1]),
          capture ? bh / 2 + 4 : 90,
          h - (enabled && !capture ? 90 : 44),
        );
        if (
          !auto ||
          !placed.some(
            (r) => Math.abs(r.x - tx) < (r.w + bw) / 2 + 5 && Math.abs(r.y - ty) < (r.h + bh) / 2 + 6,
          )
        )
          break;
      }
      const off = (ty - by) * ux - (tx - bx) * uy;
      const p = [x - uy * off, y + ux * off],
        q = [a - uy * off, b + ux * off];
      const path = () => {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(...p);
        c.lineTo(...q);
        c.lineTo(a, b);
        c.moveTo(...p);
        c.lineTo(tx, ty);
        for (const [i, dir] of [
          [p, 1],
          [q, -1],
        ]) {
          const sign = d < bw + 26 ? -dir : dir;
          if (d < 4) continue;
          for (const direction of [-1, 1]) {
            c.moveTo(...i);
            c.lineTo(
              i[0] + sign * ux * 8 - direction * uy * 3,
              i[1] + sign * uy * 8 + direction * ux * 3,
            );
          }
        }
      };
      path();
      c.lineWidth = 4;
      c.strokeStyle = "#ffffffda";
      c.stroke();
      c.strokeStyle = color;
      c.lineWidth = 1.6;
      c.stroke();
      for (const pt of [
        [x, y],
        [a, b],
      ]) {
        c.beginPath();
        c.arc(...pt, 3.9, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = "white";
        c.lineWidth = 1.6;
        c.stroke();
      }
      const box = { x: tx, y: ty, w: bw, h: bh, item: m, bx, by, color, labels };
      placed.push(box);
      if (!capture) boxes.push(box);
    }
    for (const box of placed) {
      c.beginPath();
      c.roundRect(box.x - box.w / 2, box.y - box.h / 2, box.w, box.h, 8);
      c.fillStyle = box.color;
      c.fill();
      c.lineWidth = 1.6;
      c.strokeStyle = "white";
      c.stroke();
      c.fillStyle = "white";
      c.textAlign = "center";
      c.textBaseline = "middle";
      box.labels.forEach((text, i) => {
        c.font = (i ? "500 12px" : "600 14px") + " Segoe UI, Microsoft YaHei UI, sans-serif";
        c.fillText(text, box.x, box.y + (i - (box.labels.length - 1) / 2) * 19);
      });
    }
    c.restore();
  }
  function draw() {
    if (canvas.hidden) return;
    const w = viewport.clientWidth,
      h = viewport.clientHeight,
      dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paint(ctx, w, h);
    if (enabled) {
      drawTarget(ctx, first, w, h, amber, "A");
      drawTarget(ctx, hover, w, h, blue, first ? "B" : "A");
    }
  }
  function boxAt(e) {
    if (!shown || canvas.hidden || view.reviewActive()) return null;
    const r = viewport.getBoundingClientRect();
    return boxes.find(
      (b) =>
        Math.abs(e.clientX - r.left - b.x) <= b.w / 2 && Math.abs(e.clientY - r.top - b.y) <= b.h / 2,
    );
  }
  viewport.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      const box = boxAt(e);
      if (!box) {
        leaveHover();
        return;
      }
      e.stopImmediatePropagation();
      viewport.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        item: box.item,
        start: [e.clientX, e.clientY],
        offset: [box.x - box.bx, box.y - box.by],
        dx: box.x - box.bx - e.clientX,
        dy: box.y - box.by - e.clientY,
      };
      hot = box.item;
      leaveHover();
    },
    true,
  );
  viewport.addEventListener("pointermove", (e) => {
    if (drag) {
      if (e.pointerId === drag.id) {
        drag.offset = [e.clientX + drag.dx, e.clientY + drag.dy];
        invalidate();
      }
      return;
    }
    if (e.buttons || !enabled || !features) return;
    if (boxAt(e)) {
      leaveHover();
      return;
    }
    pendingPointer = e;
    invalidate();
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopImmediatePropagation();
    const { item, offset, start: pos } = drag;
    drag = null;
    hot = null;
    if (e.type === "pointerup") {
      if (Math.hypot(e.clientX - pos[0], e.clientY - pos[1]) < 4) {
        if (!enabled) start();
        if (innerWidth <= 855) $("right").classList.add("extended");
        rows.get(item)?.row.scrollIntoView({ block: "nearest" });
        hot = item;
        invalidate();
        return;
      }
      const changed = { ...item, offset };
      if (results.has(item)) results.set(changed, results.get(item));
      commit(file.items.map((m) => (m === item ? changed : m)));
    } else invalidate();
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    viewport.addEventListener(name, endDrag, true);
  viewport.addEventListener("pointerleave", () => {
    if (enabled) leaveHover();
  });
  viewport.addEventListener("wheel", leaveHover, { passive: true });
  return {
    get active() {
      return enabled;
    },
    bind,
    show(value) {
      shown = value;
      syncVisibility();
      invalidate();
    },
    prepareFaces: () => loadFeatures(true),
    previewFace,
    update,
    draw,
    paint,
    pick,
    close,
    canLeave,
    options,
    annotate,
    settings,
    reserved: () =>
      shown ? boxes.map((b) => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h })) : [],
    escape() {
      if (first) drop();
      else close();
    },
    showHighlights(v) {
      hoverFace.show(v);
      selectedFace.show(v);
    },
  };
}
