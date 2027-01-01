import { planeTools, hitMark } from "./review_planes.js";
import { palette, labels, layout, snapshot } from "./review_draw.js";
import { createInk } from "./review_ink.js";
import { createCapture } from "./review_copy.js";

const $ = (id) => document.getElementById(id);
const dialog = $("reviewDialog"),
  field = $("reviewText"),
  canvas = $("reviewLayer");
const ctx = canvas.getContext("2d");
const names = ["朱红", "海蓝", "墨绿", "紫色"];
const tools = [...document.querySelectorAll("[data-tool]")];
const clamp = (x) => Math.max(0, Math.min(1, x));
const button = (text, fn, cls = "") => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.className = cls;
  b.onclick = fn;
  return b;
};

export function createReview(view) {
  const planes = planeTools(view, canvas);
  const { projector } = planes;
  const renderInk = createInk(view, palette);
  let frameMarks = [],
    frameProject;
  let chosen = -1,
    activePlane = null,
    paths = [],
    planeMarkers = [];
  const cards = new Map();
  let file = null,
    editing = false,
    shown = true,
    mode = "note",
    color = 0;
  let panels = [],
    linkedFields = "dxyz",
    gesture = null,
    pending = null,
    relocate = -1,
    draftColor = 0;
  const { camera, api, invalidate, note } = view;
  const capture = createCapture(note);
  const sources = new Map();
  function displayStatus(message, warn = false) {
    $("reviewStatus").textContent = message;
    $("reviewStatus").classList.toggle("warn", warn);
    $("reviewRetry").hidden = !warn;
  }
  function status(f) {
    if (!f || f !== file) return;
    if (f.error) displayStatus(f.error, true);
    else if (!f.loaded) displayStatus("正在读取批注…");
    else if (f.saving || f.dirty) displayStatus("保存中…");
    else
      displayStatus(
        f.demo
          ? "示例批注仅保留到服务关闭"
          : f.items.length || f.planes.length
            ? "已保存到设计文件旁"
            : "在模型上点选位置，添加第一条批注。",
      );
  }
  async function load(f) {
    if (f.loading) return;
    f.loading = true;
    try {
      const result = await api("review", { path: f.path });
      Object.assign(f, result, { loaded: true, error: "" });
    } catch (e) {
      f.error = "读取失败 · " + e.message;
      if (f === file) note(f.error);
    } finally {
      f.loading = false;
      if (f === file) refresh();
    }
  }
  async function save(f) {
    if (f.saving || !f.loaded) return;
    f.saving = true;
    f.error = "";
    status(f);
    try {
      while (f.dirty) {
        const items = f.items,
          refs = f.planes;
        const saved = await api("review", { path: f.path, version: f.version, items, planes: refs });
        f.version = saved.version;
        f.dirty = items !== f.items || refs !== f.planes;
      }
    } catch (e) {
      f.error = "未保存 · " + e.message;
      note(f.error, 5500);
    } finally {
      f.saving = false;
      status(f);
    }
  }
  function current() {
    return { items: file.items, planes: file.planes };
  }
  function apply(state) {
    Object.assign(file, state);
    if (!file.planes.some((p) => p.id === activePlane && !p.hidden)) activePlane = null;
    chosen = -1;
    file.dirty = true;
    relocate = -1;
    refresh();
    save(file);
  }
  function commit(items, refs = file.planes) {
    if (items.length > 200) return note("每个模型最多保留 200 条批注");
    if (refs.length > 400) return note("请删除未使用的参考平面");
    file.undo.push(current());
    if (file.undo.length > 40) file.undo.shift();
    file.redo = [];
    apply({ items, planes: refs });
  }
  function change(i, mark, newPlane = null) {
    const next = file.items.slice();
    if (i < 0) next.push(mark);
    else if (mark) next[i] = mark;
    else next.splice(i, 1);
    commit(next, newPlane ? [...file.planes, newPlane] : file.planes);
  }
  function history(from, to) {
    if (!file?.[from].length || gesture) return;
    file[to].push(current());
    apply(file[from].pop());
  }
  $("reviewRetry").onclick = () => (file.loaded ? save(file) : load(file));
  $("reviewUndo").onclick = () => history("undo", "redo");
  $("reviewRedo").onclick = () => history("redo", "undo");
  window.addEventListener("beforeunload", (e) => {
    if ([...sources.values()].some((f) => f.dirty)) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  function choose(id, which) {
    [...$(id).children].forEach((b, i) => b.setAttribute("aria-pressed", i === which));
  }
  for (const id of ["noteColors", "reviewColors"]) {
    palette.forEach((value, i) => {
      const b = button("", () => {
        if (id === "noteColors") draftColor = i;
        else color = i;
        choose(id, i);
      });
      b.title = names[i];
      b.setAttribute("aria-label", names[i]);
      b.style.setProperty("--mark", value);
      $(id).append(b);
    });
    choose(id, 0);
  }
  function setTool(tool) {
    clearHover();
    mode = tool;
    if (mode === "plane" && view.ready()) view.ruler.prepareFaces();
    if (mode === "plane" || mode === "note") activePlane = null;
    if (mode !== "select") chosen = -1;
    $("reviewColors").hidden = mode === "select" || mode === "plane";
    canvas.style.cursor = mode === "select" ? "default" : "crosshair";
    relocate = -1;
    gesture = null;
    for (const b of tools) {
      const active = b.dataset.tool === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", active);
    }
    highlight();
    invalidate();
  }
  function hint() {
    $("reviewHint").textContent =
      relocate >= 0
        ? "点选新的锚点 · Esc 取消"
        : {
            select:
              chosen >= 0
                ? "已选择批注 " + (chosen + 1) + " · Enter 编辑 · Delete 删除"
                : "点选批注或已有平面 · Alt+点击选取卡片下的笔迹",
            plane: "悬停高亮零件表面，点击创建参考平面 · 点击背景创建视图平面",
            note: "点选表面建立参考点 · 拖动文字排版",
            pen: activePlane ? "在选定平面上拖动圈画" : "先点选绘图平面，或直接拖动画笔",
            arrow: activePlane ? "在选定平面上拖动绘制箭头" : "先点选绘图平面，或直接拖出箭头",
          }[mode];
  }
  tools.forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $("releasePlane").onclick = () => {
    activePlane = null;
    chosen = -1;
    highlight();
  };
  function highlight() {
    const index = file?.planes.findIndex((p) => p.id === activePlane) ?? -1;
    const point = file?.items[chosen]?.pointId;
    $("planeBar").hidden = mode === "note" || (mode === "select" && index < 0);
    $("planeName").textContent =
      index < 0 ? "自动取面" : "已选平面 " + (index + 1) + " · " + (file.planes[index].part || "视图");
    $("releasePlane").hidden = index < 0;
    for (const [i, card] of cards) card.classList.toggle("focus", i === chosen || i === relocate);
    for (const root of $("reviewList").querySelectorAll("[data-plane]"))
      root.classList.toggle("selectedPlane", root.dataset.plane === activePlane);
    for (const root of $("reviewList").querySelectorAll("[data-point]"))
      root.classList.toggle("selectedPoint", root.dataset.point === point);
    hint();
    invalidate();
  }
  function focusMark(index, scroll = true) {
    chosen = index;
    const plane = file.planes.find((p) => p.id === file.items[index]?.planeId);
    activePlane = plane && !plane.hidden ? plane.id : null;
    highlight();
    if (scroll) cards.get(index)?.scrollIntoView({ block: "nearest" });
  }
  function focusPlane(id) {
    chosen = -1;
    activePlane = id;
    highlight();
    if (innerWidth <= 855) $("right").classList.remove("extended");
  }
  function reviewEye(item, i, plane = false, inherited = false) {
    const kind = plane ? "参考平面" : "批注";
    const visible = !item.hidden && !inherited;
    const eye = button(
      "",
      () => {
        const scroll = $("right").scrollTop;
        const next = (plane ? file.planes : file.items).slice();
        next[i] = { ...item, hidden: !item.hidden };
        if (plane) commit(file.items, next);
        else commit(next);
        $("right").scrollTop = scroll;
        const restored = plane
          ? $("reviewList").querySelectorAll(".planeEye")[i]
          : cards.get(i)?.querySelector(".markEye");
        restored?.focus({ preventScroll: true });
      },
      "reviewEye " + (plane ? "planeEye" : "markEye"),
    );
    eye.disabled = inherited;
    eye.innerHTML = view.icon(visible ? "eye" : "off", 16);
    eye.title = inherited ? "请先显示所属参考平面" : (visible ? "隐藏" : "显示") + kind + " " + (i + 1);
    eye.setAttribute("aria-label", eye.title);
    eye.setAttribute("aria-pressed", visible);
    return eye;
  }
  const hiddenPlanes = new Set();
  const isVisible = (mark) => !mark.hidden && !hiddenPlanes.has(mark.planeId);
  // Keep original indices for selection, undo and screenshot numbering.
  function visibleMarks(items) {
    return items.map((m) => (isVisible(m) ? view.ruler.annotate(m) : null));
  }
  function refresh() {
    const n = file.items.length;
    $("reviewToggle").disabled = !file.loaded && !file.error;
    $("capture").disabled = !file.loaded || capture.busy;
    $("reviewCount").hidden = !n;
    $("reviewCount").textContent = n;
    syncVisibility();
    $("reviewUndo").disabled = !file.undo.length;
    $("reviewRedo").disabled = !file.redo.length;
    status(file);
    hint();
    invalidate();
    const list = $("reviewList");
    list.replaceChildren();
    cards.clear();
    if (!editing) return;
    const roots = new Map(),
      points = new Map();
    for (const [i, ref] of file.planes.entries()) {
      const root = document.createElement("div");
      root.className = "planeRoot";
      root.dataset.plane = ref.id;
      const line = document.createElement("div");
      line.className = "refLine";
      const name = button(
        "参考平面 " + (i + 1) + " · " + (ref.part || "视图"),
        () => {
          setTool("select");
          focusPlane(ref.id);
        },
        "planePick",
      );
      name.title =
        "选用平面 " +
        (i + 1) +
        " · " +
        (ref.part || "视图") +
        " · 法向 " +
        ref.normal.map((n) => +n.toFixed(3)).join(", ");
      root.classList.toggle("mutedPlane", !!ref.hidden);
      name.disabled = !!ref.hidden;
      line.append(name, reviewEye(ref, i, true));
      if (!file.items.some((m) => m.planeId === ref.id) && !pending) {
        line.append(
          button(
            "移除",
            () =>
              commit(
                file.items,
                file.planes.filter((p) => p.id !== ref.id),
              ),
            "removePlane",
          ),
        );
      }
      root.append(line);
      list.append(root);
      roots.set(ref.id, root);
    }
    const all = pending?.i === -1 ? [...file.items, pending.mark] : file.items;
    all.forEach((m, i) => {
      let parent = list;
      if (m.kind === "note") {
        const key = m.pointId || "legacy-" + i;
        if (!points.has(key)) {
          const group = document.createElement("div");
          group.className = "pointRoot";
          group.dataset.point = key;
          const label =
            "参考点 " + (points.size + 1) + " · " + (m.part || (m.pointId ? "空间" : "旧画板"));
          const line = document.createElement("div");
          line.className = "refLine";
          const pt = button(
            label,
            () => {
              setTool("select");
              focusMark(i);
            },
            "pointPick",
          );
          pt.title = label + " · " + m.points[0].map((v) => +v.toFixed(3)).join(", ");
          line.append(pt);
          if (m.pointId && i < file.items.length)
            line.append(
              button(
                "＋文字",
                () =>
                  openEditor(
                    {
                      kind: "note",
                      color,
                      part: m.part,
                      points: m.points,
                      pointId: m.pointId,
                      text: "",
                      offset: [0, 0],
                    },
                    -1,
                  ),
                "addNote",
              ),
            );
          group.append(line);
          list.append(group);
          points.set(key, group);
        }
        parent = points.get(key);
      } else {
        parent = roots.get(m.planeId) || list;
      }
      if (i === file.items.length) {
        parent.classList.add("draftPoint");
        parent.scrollIntoView({ block: "nearest" });
        return;
      }
      const card = document.createElement("article");
      cards.set(i, card);
      card.dataset.mark = i;
      card.onclick = (e) => {
        if (!e.target.closest("button")) {
          setTool("select");
          focusMark(i, false);
        }
      };
      card.style.setProperty("--mark", palette[m.color]);
      const title = document.createElement("strong"),
        badge = document.createElement("b");
      badge.textContent = i + 1;
      title.append(
        badge,
        document.createTextNode(m.planeId || m.pointId ? labels[m.kind] : m.part || "画板"),
      );
      const inherited = hiddenPlanes.has(m.planeId);
      card.classList.toggle("mutedMark", !!m.hidden || inherited);
      title.append(reviewEye(m, i, false, inherited));
      card.append(title);
      const content = document.createElement("div");
      content.className = "body";
      content.textContent = view.ruler.annotate(m).text || labels[m.kind];
      card.append(content);
      const bar = document.createElement("div");
      bar.className = "actions";
      bar.append(button("编辑", () => openEditor(m, i)));
      bar.append(
        button("重定位", () => {
          activePlane = null;
          setTool("note");
          relocate = i;
          hint();
          card.classList.add("focus");
          if (innerWidth <= 855) $("right").classList.remove("extended");
        }),
        button("删除", () => change(i, null), "removeMark"),
      );
      card.append(bar);
      parent.append(card);
    });
    highlight();
  }
  function toggle(next) {
    if (!file) return;
    if (next) view.ruler.close();
    editing = next;
    chosen = -1;
    activePlane = null;
    if (editing) {
      view.pause();
      $("right").scrollTop = 0;
    }
    document.body.classList.toggle("reviewing", editing);
    $("reviewPanel").hidden = $("reviewTools").hidden = $("reviewHint").hidden = !editing;
    $("timeline").inert = editing;
    $("reviewToggle").classList.toggle("active", editing);
    $("reviewToggle").setAttribute("aria-pressed", editing);
    $("reviewToggle").querySelector("span").textContent = editing ? "完成批注" : "批注";
    $("right").classList.remove("extended");
    setTool("note");
    refresh();
  }
  $("reviewToggle").onclick = () => toggle(!editing);
  $("reviewDone").onclick = () => toggle(false);
  function syncVisibility() {
    view.setLayerEye("reviewVisible", "批注", shown, file.loaded);
    // Keep the input surface active for new strokes while existing marks are hidden.
    hiddenPlanes.clear();
    for (const plane of file.planes) if (plane.hidden) hiddenPlanes.add(plane.id);
    canvas.hidden = !editing && (!shown || !file.items.some(isVisible));
    if (!shown || canvas.hidden) {
      panels = [];
      paths = [];
      planeMarkers = [];
    }
  }
  $("reviewVisible").onclick = () => {
    shown = !shown;
    syncVisibility();
    invalidate();
  };
  function bind(path, fresh) {
    clearHover();
    if (!fresh && file?.path === path) {
      invalidate();
      return;
    }
    if (dialog.open) dialog.close();
    if (editing) toggle(false);
    if (file && !file.dirty) sources.delete(file.path);
    shown = true;
    panels = [];
    paths = [];
    planeMarkers = [];
    file = sources.get(path) || {
      path,
      items: [],
      planes: [],
      undo: [],
      redo: [],
      dirty: false,
      loaded: false,
    };
    sources.set(path, file);
    refresh();
    if (!file.loaded) load(file);
  }

  function draftStroke() {
    if (!gesture?.pts) return null;
    const arrow = mode === "arrow";
    const pts = arrow ? gesture.pts.slice().reverse() : gesture.pts;
    const ref =
      file.planes.find((p) => p.id === activePlane) ||
      planes.planeAt(pts[0], file.planes, null) ||
      planes.create(pts[0]);
    try {
      const points = planes.onPlane(ref, pts);
      return { mark: { kind: mode, part: ref.part, planeId: ref.id, points, color }, plane: ref };
    } catch {
      // A hidden or edge-on drawing plane is reported by the commit handler on release.
      return null;
    }
  }
  function update() {
    updateHover();
    if (!file || canvas.hidden) {
      frameMarks = [];
      frameProject = null;
      return renderInk([]);
    }
    frameProject = projector(canvas.clientWidth, canvas.clientHeight, file.planes);
    frameMarks = visibleMarks(file.items);
    if (gesture?.move && isVisible(gesture.move))
      frameMarks[gesture.index] = view.ruler.annotate(gesture.move);
    renderInk(shown ? frameMarks : [], frameProject, editing ? chosen : -1, draftStroke());
  }
  function draw() {
    if (!file || canvas.hidden || !frameProject) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (editing)
      file.items.forEach((raw, i) => {
        const mark = frameMarks[i] || view.ruler.annotate(raw);
        if (!mark.ruler) return;
        const body = cards.get(i)?.querySelector(".body");
        const text = mark.text || labels[mark.kind];
        if (body && body.textContent !== text) body.textContent = text;
      });
    const project = frameProject;
    const plane = file.planes.find((p) => p.id === activePlane);
    if (shown && editing && plane && !plane.hidden) planes.guide(ctx, plane, w, h);
    const drawing = layout(ctx, shown ? frameMarks : [], project, w, h, {
      drag: gesture?.index,
      focus: editing ? chosen : -1,
      reserved: view.ruler.reserved(),
    });
    panels = drawing.boxes;
    paths = drawing.paths;
    planeMarkers = [];
    if (shown && editing && mode === "select") {
      for (const [i, ref] of file.planes.entries()) {
        if (ref.hidden) continue;
        const pt = project({
          part: ref.part,
          planeId: ref.id,
          points: [ref.origin],
          kind: "note",
        }).point;
        if (!pt) continue;
        const x = Math.max(14, Math.min(w - 14, pt[0] + 18)),
          y = Math.max(14, Math.min(h - 14, pt[1] - 18));
        planeMarkers.push({ id: ref.id, x, y });
        ctx.save();
        ctx.strokeStyle = "#087c76";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(...pt);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(x - 12, y - 9, 24, 18, 5);
        ctx.fillStyle = ref.id === activePlane ? "#087c76" : "#fff";
        ctx.fill();
        ctx.stroke();
        ctx.font = "bold 11px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = ref.id === activePlane ? "#fff" : "#087c76";
        ctx.fillText("P" + (i + 1), x, y);
        ctx.restore();
      }
    }
    if (pending) {
      const p = projector(w, h)(pending.mark).point;
      if (p) {
        ctx.beginPath();
        ctx.arc(...p, 6, 0, Math.PI * 2);
        ctx.fillStyle = palette[draftColor];
        ctx.fill();
      }
    }
  }
  function openEditor(mark, i) {
    pending = { mark, i };
    if (i < 0) refresh();
    draftColor = mark.color;
    choose("noteColors", draftColor);
    $("reviewTitle").textContent = i < 0 ? "添加批注" : "编辑批注 " + (i + 1);
    $("reviewPart").textContent =
      (mark.part ? "定位零件 · " + mark.part : "画板 · 空白区域") +
      (mark.pointId ? "　参考点 (" + mark.points[0].map((x) => +x.toFixed(2)).join(", ") + ") mm" : "");
    field.required = mark.kind === "note";
    field.placeholder = field.required ? "写下修改建议或待确认的问题…" : "可填写说明或只关联量尺";
    field.value = mark.text;
    const select = $("reviewRuler"),
      options = view.ruler.options();
    $("reviewMeasure").hidden = !options.length && !mark.ruler;
    select.replaceChildren(new Option("不关联量尺", ""));
    for (const option of options) select.add(new Option(option.title, option.id));
    if (mark.ruler && !options.some((o) => o.id === mark.ruler.id))
      select.add(new Option("原量尺已移除", mark.ruler.id));
    select.value = mark.ruler?.id || "";
    linkedFields = mark.ruler?.fields ?? "dxyz";
    select.onchange = () => {
      $("reviewFields").hidden = !select.value;
      view.ruler.settings($("reviewFields"), linkedFields, (value) => {
        linkedFields = value;
      });
    };
    select.onchange();
    dialog.showModal();
    field.focus();
    invalidate();
  }
  $("reviewCancel").onclick = $("reviewClose").onclick = () => dialog.close();
  dialog.onclose = () => {
    // A queued close from the previous note can arrive after the next editor opens.
    if (dialog.open) return;
    pending = null;
    if (editing) refresh();
    invalidate();
  };
  field.onkeydown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault();
      $("reviewForm").requestSubmit();
    }
  };
  $("reviewForm").onsubmit = (e) => {
    e.preventDefault();
    if (!pending || (field.required && !field.value.trim())) return field.focus();
    const { mark, i } = pending;
    const edited = { ...mark, text: field.value.trim(), color: draftColor };
    const id = $("reviewRuler").value;
    if (id) edited.ruler = { id, fields: linkedFields };
    else delete edited.ruler;
    pending = null;
    change(i, edited);
    dialog.close();
    if (i < 0) cards.get(file.items.length - 1)?.scrollIntoView({ block: "nearest" });
  };
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  function boxAt([x, y]) {
    return panels.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  }
  function readAt(e) {
    if (editing || canvas.hidden) return false;
    const box = hitMark(pos(e), panels, paths);
    if (!box) return false;
    const mark = view.ruler.annotate(file.items[box.index]);
    view.pause();
    view.dialog(
      "批注 " + (box.index + 1) + " · " + (mark.part || "画板"),
      mark.text || labels[mark.kind],
    );
    return true;
  }
  function markerAt([x, y]) {
    return planeMarkers.find((m) => Math.abs(m.x - x) <= 12 && Math.abs(m.y - y) <= 10);
  }
  let planePointer = null;
  function clearHover() {
    if (!planePointer) return;
    planePointer = null;
    view.ruler.previewFace(null);
    invalidate();
  }
  // Resolve only the last pointer position per frame, including after the CAD index arrives.
  function updateHover() {
    if (!planePointer) return;
    if (!view.ready() || !file?.loaded) return clearHover();
    const { clientX, clientY } = planePointer;
    const hit = view.hitAt(clientX, clientY);
    if (
      mode === "select" &&
      (!shown || !planes.planeAt(pos(planePointer), file.planes, activePlane, hit))
    ) {
      canvas.style.cursor = "default";
      return clearHover();
    }
    if (mode === "select") canvas.style.cursor = "pointer";
    view.ruler.previewFace(hit);
  }
  canvas.onpointerleave = clearHover;
  window.addEventListener("blur", clearHover);
  canvas.onpointerdown = (e) => {
    clearHover();
    if (!editing || e.button !== 0 || !e.isPrimary || !file.loaded) return;
    if (!view.ready()) return note("请等待当前设计构建成功");
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const start = pos(e);
    if (mode === "plane") {
      const plane = planes.create(start);
      commit(file.items, [...file.planes, plane]);
      setTool("select");
      focusPlane(plane.id);
      return;
    }
    let box = mode === "note" && relocate < 0 && boxAt(start);
    if (mode === "select") {
      const marker = markerAt(start);
      if (marker) {
        focusPlane(marker.id);
        return;
      }
      const target = hitMark(start, e.altKey ? [] : panels, paths);
      if (!target) {
        focusPlane(planes.planeAt(start, file.planes, activePlane)?.id || null);
        return;
      }
      focusMark(target.index);
      box = target.box;
      if (!box) return;
    }
    gesture = {
      id: e.pointerId,
      start,
      box,
      index: box?.index,
      pts: mode === "pen" || mode === "arrow" ? [start, start] : null,
    };
  };
  canvas.onpointermove = (e) => {
    if (!gesture) {
      if (mode === "plane" || mode === "select") {
        const p = pos(e);
        const mark = mode === "select" && (markerAt(p) || hitMark(p, e.altKey ? [] : panels, paths));
        canvas.style.cursor = mode === "plane" ? "crosshair" : mark ? "pointer" : "default";
        if (e.buttons || mark || (mode === "select" && (!shown || !file.planes.length)))
          return clearHover();
        planePointer = e;
        invalidate();
        return;
      }
      canvas.style.cursor = mode === "note" && relocate < 0 && boxAt(pos(e)) ? "move" : "crosshair";
      return;
    }
    if (gesture.id !== e.pointerId) return;
    const g = gesture,
      p = pos(e),
      [x, y] = p,
      dx = x - g.start[0],
      dy = y - g.start[1];
    if (g.box && !g.box.compact && Math.hypot(dx, dy) > 3) {
      const b = g.box;
      g.move = {
        ...file.items[b.index],
        offset: [
          (b.x + dx - b.point[0]) / canvas.clientWidth,
          (b.y + dy - b.point[1]) / canvas.clientHeight,
        ],
      };
    } else if (g.pts) {
      if (mode === "arrow") g.pts[1] = p;
      else {
        const q = g.pts.at(-1);
        if (g.pts.length < 4095 && Math.hypot(x - q[0], y - q[1]) >= 2) g.pts.push(p);
      }
    }
    invalidate();
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    clearHover();
    if (e.pointerId === gesture?.id) {
      gesture = null;
      invalidate();
    }
  };
  canvas.onpointerup = (e) => {
    if (gesture?.id !== e.pointerId) return;
    const g = gesture,
      end = pos(e);
    gesture = null;
    invalidate();
    if (g.move) return change(g.index, g.move);
    if (g.box) return mode === "select" ? focusMark(g.index) : openEditor(file.items[g.index], g.index);
    try {
      if (mode === "note" && (relocate < 0 || file.items[relocate].kind === "note")) {
        const ref = planes.pickPoint(relocate >= 0 ? end : g.start);
        const anchor = { pointId: crypto.randomUUID(), part: ref.part, points: [ref.origin] };
        if (relocate >= 0) return change(relocate, { ...file.items[relocate], ...anchor });
        return openEditor({ kind: "note", color, text: "", offset: [0, 0], ...anchor }, -1);
      }
      if (relocate >= 0) {
        const item = file.items[relocate],
          ref = planes.create(end);
        const w = canvas.clientWidth,
          h = canvas.clientHeight,
          projected = projector(w, h, file.planes)(item);
        const coords = projected.stroke;
        if (item.planeId && !coords) throw Error("请先显示原笔迹并将它移入视野");
        const offsets = coords
          ? (item.kind === "arrow" ? coords.slice().reverse() : coords)
              .slice(1)
              .map((p) => [p[0] - projected.point[0], p[1] - projected.point[1]])
          : item.points.slice(1).map(([x, y]) => [x * Math.min(w, h), y * Math.min(w, h)]);
        const pts = planes.onPlane(ref, [end, ...offsets.map(([x, y]) => [x + end[0], y + end[1]])]);
        return change(
          relocate,
          {
            ...item,
            part: ref.part,
            planeId: ref.id,
            points: pts,
          },
          ref,
        );
      }
      const base = mode === "arrow" ? end : g.start;
      const chosenPlane =
        file.planes.find((p) => p.id === activePlane) || planes.planeAt(base, file.planes, null);
      const ref = chosenPlane || planes.create(base),
        fresh = chosenPlane ? null : ref;
      const mark = { kind: mode, color, part: ref.part, planeId: ref.id, text: "", offset: [0, 0] };
      const stroke = mode === "arrow" ? [end, g.start] : [g.start, ...g.pts.slice(2), end];
      if (!stroke.some((p) => Math.hypot(p[0] - base[0], p[1] - base[1]) > 3)) {
        if (fresh) commit(file.items, [...file.planes, ref]);
        focusPlane(ref.id);
        return;
      }
      mark.points = planes.onPlane(ref, stroke);
      change(-1, mark, fresh);
    } catch (error) {
      note(error.message);
    }
  };
  canvas.ondblclick = (e) => {
    if (mode === "select" && chosen >= 0 && hitMark(pos(e), panels, paths)?.index === chosen)
      openEditor(file.items[chosen], chosen);
  };
  $("capture").onclick = async () => {
    if (!file?.loaded) return;
    if (!view.ready()) return note("请等待设计构建成功后再截图");
    if (gesture) return note("请先完成当前笔迹");
    const marks = visibleMarks(file.items);
    await capture.copy(() => {
      const { clientWidth: w, clientHeight: h } = view.viewport;
      camera.updateMatrixWorld();
      const project = projector(w, h, file.planes);
      renderInk(marks, project);
      try {
        return snapshot(view, marks, project);
      } finally {
        invalidate();
      }
    }, marks.filter(Boolean).length);
    $("capture").disabled = !file?.loaded || capture.busy;
  };
  function canLeave() {
    if (!view.ruler.canLeave()) return false;
    if (file?.dirty) {
      if (!file.saving) return confirm("存在未保存的批注。仍要离开当前设计吗？");
      note("正在保存批注，请稍后重试");
      return false;
    }
    return true;
  }
  function key(e) {
    if (!editing) return false;
    if (e.target.matches("input,select,textarea") || $("dialog").open) return true;
    if (e.key === "Enter" && e.target.matches(".reviewEye")) return true;
    if (mode === "select" && chosen >= 0 && (e.key === "Delete" || e.key === "Enter") && !gesture) {
      e.preventDefault();
      if (e.key === "Delete") change(chosen, null);
      else openEditor(file.items[chosen], chosen);
    } else if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      setTool("select");
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      $(e.shiftKey ? "reviewRedo" : "reviewUndo").click();
    } else if (
      e.key === "Escape" ||
      (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "a")
    ) {
      if (e.key === "Escape" && mode === "select" && (chosen >= 0 || activePlane)) {
        focusPlane(null);
      } else if (relocate >= 0 || gesture) {
        setTool("note");
        refresh();
      } else toggle(false);
      e.preventDefault();
    }
    return true;
  }
  return {
    bind,
    show(value) {
      shown = value;
      syncVisibility();
      invalidate();
    },
    update,
    draw,
    key,
    canLeave,
    readAt,
    get active() {
      return editing;
    },
  };
}
