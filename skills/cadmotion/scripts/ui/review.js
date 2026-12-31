import { Vector3 } from "./three.js";
import { palette, labels, layout, trace, snapshot } from "./review_draw.js";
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
          : f.items.length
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
        const items = f.items;
        const saved = await api("review", { path: f.path, version: f.version, items });
        f.version = saved.version;
        f.dirty = items !== f.items;
      }
    } catch (e) {
      f.error = "未保存 · " + e.message;
      note(f.error, 5500);
    } finally {
      f.saving = false;
      status(f);
    }
  }
  function apply(items) {
    file.items = items;
    file.dirty = true;
    relocate = -1;
    shown = true;
    refresh();
    save(file);
  }
  function commit(items) {
    if (items.length > 200) return note("每个模型最多保留 200 条批注");
    file.undo.push(file.items);
    if (file.undo.length > 40) file.undo.shift();
    file.redo = [];
    apply(items);
  }
  function change(i, mark) {
    const next = file.items.slice();
    if (i < 0) next.push(mark);
    else if (mark) next[i] = mark;
    else next.splice(i, 1);
    commit(next);
  }
  function history(from, to) {
    if (!file?.[from].length || gesture) return;
    file[to].push(file.items);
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
    mode = tool;
    relocate = -1;
    gesture = null;
    for (const b of tools) {
      const active = b.dataset.tool === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", active);
    }
    hint();
    invalidate();
  }
  function hint() {
    $("reviewHint").textContent =
      relocate >= 0
        ? "点选新的锚点 · Esc 取消"
        : {
            note: "点选表面添加批注 · 拖动文字调整位置 · 点击文字编辑",
            pen: "按住拖动圈画 · 起笔点跟随零件",
            arrow: "拖向目标位置 · 箭头尖端跟随零件",
          }[mode];
  }
  tools.forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  function refresh() {
    const n = file.items.length;
    $("reviewToggle").disabled = !file.loaded && !file.error;
    $("capture").disabled = !file.loaded || capture.busy;
    $("reviewCount").hidden = !n;
    $("reviewCount").textContent = n;
    $("reviewVisible").hidden = !n || editing;
    $("reviewVisible").innerHTML = view.icon(shown ? "eye" : "off");
    $("reviewVisible").title = shown ? "隐藏批注" : "显示批注";
    $("reviewVisible").setAttribute("aria-label", $("reviewVisible").title);
    $("reviewVisible").setAttribute("aria-pressed", shown);
    canvas.hidden = !editing && (!n || !shown);
    $("reviewUndo").disabled = !file.undo.length;
    $("reviewRedo").disabled = !file.redo.length;
    status(file);
    hint();
    invalidate();
    const list = $("reviewList");
    list.replaceChildren();
    if (!editing) return;
    file.items.forEach((m, i) => {
      const card = document.createElement("article");
      card.style.setProperty("--mark", palette[m.color]);
      const title = document.createElement("strong"),
        badge = document.createElement("b");
      badge.textContent = i + 1;
      title.append(badge, document.createTextNode(m.part || "画板"));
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
          setTool("note");
          relocate = i;
          hint();
          card.classList.add("focus");
          if (innerWidth <= 855) $("right").classList.remove("extended");
        }),
        button("删除", () => change(i, null), "removeMark"),
      );
      card.append(bar);
      list.append(card);
    });
  }
  function toggle(next) {
    if (!file) return;
    if (next) view.ruler.close();
    editing = next;
    shown = true;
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
  $("reviewVisible").onclick = () => {
    shown = !shown;
    refresh();
  };
  function bind(path) {
    if (file?.path === path) {
      invalidate();
      return;
    }
    if (dialog.open) dialog.close();
    if (editing) toggle(false);
    if (file && !file.dirty) sources.delete(file.path);
    shown = true;
    panels = [];
    file = sources.get(path) || {
      path,
      items: [],
      undo: [],
      redo: [],
      dirty: false,
      loaded: false,
    };
    sources.set(path, file);
    refresh();
    if (!file.loaded) load(file);
  }

  // Anchor in the part's reference coordinates, before any parent, motion or explode transform.
  // Marks on blank space use viewport fractions. Strokes keep their screen-plane shape.
  function anchor([x, y]) {
    const r = canvas.getBoundingClientRect();
    const hit = view.hitAt(r.left + x, r.top + y);
    if (!hit) return { part: null, point: [clamp(x / r.width), clamp(y / r.height), 0] };
    return { part: hit.part.name, point: hit.part.mesh.worldToLocal(hit.point.clone()).toArray() };
  }
  function projector(w, h) {
    const objects = new Map(view.parts().map((p) => [p.name, p]));
    return (mark) => {
      const a = mark.points[0];
      if (!mark.part) return { point: [w * a[0], h * a[1]] };
      const part = objects.get(mark.part);
      if (!part) return { reason: "零件已更名或移除" };
      if (!part.visible) return { reason: "零件已隐藏" };
      const v = new Vector3(...a).applyMatrix4(part.node.matrix);
      if (view.clipped(v)) return { reason: "锚点已被剖切" };
      v.project(camera);
      if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) > 1.00001)
        return { reason: "锚点在视野外" };
      return { point: [(w * (1 + v.x)) / 2, (h * (1 - v.y)) / 2] };
    };
  }
  function draw() {
    if (!file || canvas.hidden) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const marks = file.items.slice();
    if (gesture?.move) marks[gesture.index] = gesture.move;
    const shownMarks = marks.map(view.ruler.annotate);
    if (editing)
      shownMarks.forEach((mark, i) => {
        if (!mark.ruler) return;
        const body = $("reviewList").children[i]?.querySelector(".body");
        const text = mark.text || labels[mark.kind];
        if (body && body.textContent !== text) body.textContent = text;
      });
    panels = layout(ctx, shownMarks, projector(w, h), w, h, {
      drag: gesture?.index,
      reserved: view.ruler.reserved(),
    }).boxes;
    if (gesture?.pts) trace(ctx, gesture.pts, mode, color);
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
    draftColor = mark.color;
    choose("noteColors", draftColor);
    $("reviewTitle").textContent = i < 0 ? "添加批注" : "编辑批注 " + (i + 1);
    $("reviewPart").textContent = mark.part ? "定位零件 · " + mark.part : "画板 · 空白区域";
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
    pending = null;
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
    change(i, edited);
    dialog.close();
    if (i < 0) $("reviewList").lastElementChild?.scrollIntoView({ block: "nearest" });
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
    const box = boxAt(pos(e));
    if (!box) return false;
    const mark = view.ruler.annotate(file.items[box.index]);
    view.pause();
    view.dialog("批注 " + (box.index + 1) + " · " + (mark.part || "画板"), mark.text);
    return true;
  }
  canvas.onpointerdown = (e) => {
    if (!editing || e.button !== 0 || !e.isPrimary || !file.loaded) return;
    if (!view.ready()) return note("请等待当前设计构建成功");
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const start = pos(e),
      box = mode === "note" && relocate < 0 && boxAt(start);
    gesture = {
      id: e.pointerId,
      start,
      box,
      index: box?.index,
      pts: mode === "note" ? null : [start, start],
    };
  };
  canvas.onpointermove = (e) => {
    if (!gesture) {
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
        if (g.pts.length < 4096 && Math.hypot(x - q[0], y - q[1]) >= 2) g.pts.push(p);
      }
    }
    invalidate();
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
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
    if (g.box) return openEditor(file.items[g.index], g.index);
    if (relocate >= 0) {
      const m = file.items[relocate],
        a = anchor(end);
      return change(relocate, { ...m, part: a.part, points: [a.point, ...m.points.slice(1)] });
    }
    const base = mode === "arrow" ? end : g.start;
    const { part, point } = anchor(base);
    const mark = { kind: mode, color, points: [point], part, text: "", offset: [0, 0] };
    if (mode === "note") return openEditor(mark, -1);
    const points = mode === "arrow" ? [g.start] : g.pts.slice(2);
    const scale = Math.min(canvas.clientWidth, canvas.clientHeight);
    for (const [x, y] of points) {
      mark.points.push([(x - base[0]) / scale, (y - base[1]) / scale, 0]);
    }
    if (points.length && points.some((p) => Math.hypot(p[0] - base[0], p[1] - base[1]) > 3))
      change(-1, mark);
  };
  $("capture").onclick = async () => {
    if (!file?.loaded) return;
    if (!view.ready()) return note("请等待设计构建成功后再截图");
    if (gesture) return note("请先完成当前笔迹");
    const marks = file.items.map(view.ruler.annotate);
    await capture.copy(() => {
      const { clientWidth: w, clientHeight: h } = view.viewport;
      camera.updateMatrixWorld();
      return snapshot(view, marks, projector(w, h));
    }, marks.length);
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      $(e.shiftKey ? "reviewRedo" : "reviewUndo").click();
    } else if (
      e.key === "Escape" ||
      (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "a")
    ) {
      if (relocate >= 0 || gesture) {
        setTool("note");
        refresh();
      } else toggle(false);
      e.preventDefault();
    }
    return true;
  }
  return {
    bind,
    draw,
    key,
    canLeave,
    readAt,
    get active() {
      return editing;
    },
  };
}
