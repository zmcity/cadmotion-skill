import { library, appearance, applyStyle, removeGraphics, exportGLB } from "./surface.js";
import { localImage, artwork } from "./decals.js";
const $ = (id) => document.getElementById(id);
const el = (tag, cls = "", text = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};
const empty = () => ({ material: null, appearance: {}, layers: [] });
const textures = {
  smooth: "光面",
  satin: "细喷砂",
  brushed: "拉丝",
  machined: "车削纹",
  fdm: "打印层纹",
  fiber: "短纤维",
  weave: "玻纤编织",
  grain: "粗颗粒",
};
const optics = { solid: "不透光", clear: "清透", tinted: "有色透光", frosted: "磨砂透光" };
const number = (n) => Number(n.toPrecision(6)).toLocaleString("zh-CN", { maximumFractionDigits: 6 });
function button(text, click) {
  const b = el("button", "matBtn", text);
  b.onclick = click;
  return b;
}
function select(id, options, value, change) {
  const s = el("select");
  s.id = id;
  for (const [k, v] of Object.entries(options)) s.add(new Option(v, k));
  s.value = value;
  s.onchange = () => change(s.value);
  return s;
}
function row(parent, title, input, unit = "") {
  const l = el("label", "matRow");
  l.append(el("span", "", title), input);
  if (unit) l.append(el("small", "", unit));
  parent.append(l);
  return input;
}
function numeric(id, v, lo, hi, change, step = "any") {
  const input = el("input");
  Object.assign(input, { type: "number", id, value: v ?? "", min: lo, max: hi, step });
  input.oninput = () => {
    if (input.validity.valid && input.value !== "") change(input.valueAsNumber);
  };
  return input;
}
function swatch(id, value, change) {
  const i = el("input");
  i.type = "color";
  i.id = id;
  i.value = value;
  i.oninput = () => change(i.value);
  return i;
}
function check(label, value, change) {
  const l = el("label", "matCheck"),
    i = el("input");
  i.type = "checkbox";
  i.checked = !!value;
  i.onchange = () => change(i.checked);
  l.append(i, label);
  return l;
}
function section(title, opened = false) {
  const d = el("details", "matGroup");
  d.open = opened;
  d.append(el("summary", "", title));
  return d;
}
function download(name, blob) {
  const a = el("a"),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function readMaterials(api, page) {
  try {
    return await api("materials?page=" + page);
  } catch (e) {
    return { items: [], error: e.message };
  }
}
export function createMaterials(view, ui) {
  const panel = $("materialPanel"),
    partMenu = $("matPart"),
    grade = $("matGrade");
  let session = null,
    editor = null,
    picking = false,
    pending = false,
    refreshTimer,
    layerIndex = 0,
    revision = 0;
  grade.add(new Option("未指定材料", ""));
  const groups = new Map();
  for (const [key, card] of Object.entries(library.materials)) {
    if (!groups.has(card.family)) {
      const group = el("optgroup");
      group.label = card.family;
      groups.set(card.family, group);
      grade.append(group);
    }
    groups.get(card.family).append(new Option(card.name, key));
  }
  const current = (p) => session.items.get(p.name) || p.style || null;
  const targets = () => ui.selection().filter((p) => p.mesh.isMesh);
  const meshes = () => view.parts().filter((p) => p.mesh.isMesh);
  function message(s = "", bad = false) {
    $("matMessage").textContent = s;
    $("matMessage").classList.toggle("matError", bad);
  }
  function bind(status, data) {
    session = {
      page: status.page,
      path: status.active,
      rev: status.rev,
      filename: status.filename,
      version: data.version,
      demo: data.demo,
      error: data.error,
      items: new Map(data.items.map((r) => [r.name, r.style])),
    };
    if (data.error) view.note("材料记录无法读取 · " + data.error, 5500);
    for (const p of meshes()) {
      const style = current(p);
      if (style)
        applyStyle(p, style, view.invalidate)
          .then(() => {
            if (view.parts().includes(p)) ui.refresh();
          })
          .catch((e) => view.note(p.name + " · " + e.message, 4500));
    }
  }
  function unbind() {
    if (editor) finish(false);
    for (const p of view.parts()) removeGraphics(p);
    session = null;
  }
  function summary() {
    if (!session) return;
    const items = targets().length ? targets() : meshes().filter((p) => p.visible);
    const ids = items.map((p) => current(p)?.material?.id);
    const common = items.length && ids.every((k) => k === ids[0]) && library.materials[ids[0]];
    $("materialOpen").disabled = !meshes().length;
    $("matCaption").textContent = common ? common.name : "材料与外观";
    $("materialOpen").style.setProperty("--chip", items.length === 1 ? items[0].color : "#007d70");
    const values = items.map((p) => {
      const m = current(p)?.material;
      const density = m?.values?.density ?? library.materials[m?.id]?.values.density;
      return density && p.volume_mm3 != null ? (density * p.volume_mm3) / 1e6 : null;
    });
    $("massInfo").hidden = !items.length || values.includes(null);
    $("massInfo").textContent = $("massInfo").hidden
      ? ""
      : "实心估重 " + number(values.reduce((a, b) => a + b, 0)) + " g · 不含图文";
  }
  function styleFor(p) {
    if (editor.reset) return p.style || null;
    if (editor.parts.length === 1) return editor.draft;
    const style = structuredClone(current(p) || empty());
    if (editor.changeMat) style.material = editor.draft.material;
    for (const key of editor.changeLook) {
      if (key in editor.draft.appearance) style.appearance[key] = editor.draft.appearance[key];
      else delete style.appearance[key];
    }
    return style;
  }
  async function preview() {
    const ticket = ++revision;
    try {
      const promises = editor.parts.map((p) => applyStyle(p, styleFor(p), view.invalidate));
      ui.refresh();
      await Promise.all(promises);
      if (ticket !== revision || !editor) return false;
      ui.refresh();
      message(editor.reset ? "将恢复模型原设定" : "实时预览 · 尚未保存");
      return true;
    } catch (e) {
      if (ticket === revision) message(e.message, true);
      return false;
    }
  }
  function changed(kind, key) {
    editor.reset = false;
    editor.dirty = true;
    if (kind === "material") editor.changeMat = true;
    if (kind === "appearance") editor.changeLook.add(key);
    if (kind === "values") {
      editor.changeMat = true;
      message("参数已修改 · 尚未保存");
      return;
    }
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(preview, 65);
  }
  function finish(restore = true) {
    if (!editor) return;
    clearTimeout(refreshTimer);
    revision++;
    stopPick();
    const items = editor.parts;
    editor = null;
    panel.hidden = true;
    document.body.classList.remove("matEditing", "pickPrint");
    if (restore)
      for (const p of items)
        applyStyle(p, current(p), view.invalidate)
          .then(() => {
            if (view.parts().includes(p)) ui.refresh();
          })
          .catch((e) => view.note(e.message));
    $("right").classList.remove("extended");
    $("reviewToggle").inert = $("rulerToggle").inert = false;
    $("right").scrollTop = 0;
    ui.reread();
  }
  function canLeave() {
    if (!editor) return true;
    if (pending) return false;
    if (editor.dirty && !confirm("放弃本次未应用的材料与外观修改？")) return false;
    finish();
    return true;
  }
  function tab(id) {
    stopPick();
    for (const b of panel.querySelectorAll("[data-mat-tab]")) {
      const on = b.dataset.matTab === id;
      b.setAttribute("aria-pressed", on);
      $(b.dataset.matTab + "Tab").hidden = !on;
    }
    $("matScroll").scrollTop = 0;
  }
  for (const b of panel.querySelectorAll("[data-mat-tab]")) b.onclick = () => tab(b.dataset.matTab);
  function begin(items) {
    editor = {
      parts: items,
      draft: structuredClone(current(items[0]) || empty()),
      changeMat: false,
      changeLook: new Set(),
      dirty: false,
    };
    layerIndex = 0;
    const multi = items.length > 1;
    panel.querySelector("[data-mat-tab=art]").disabled = multi;
    partMenu.replaceChildren();
    if (multi) partMenu.add(new Option("已选 " + items.length + " 个对象 · 批量应用", "all"));
    for (const p of meshes()) partMenu.add(new Option(p.name, String(p.i)));
    partMenu.value = multi ? "all" : String(items[0].i);
    grade.value = editor.draft.material?.id || "";
    renderProps();
    renderLook();
    renderLayers();
    tab("physical");
    message(
      multi
        ? "只应用改动的属性，保留各自图文"
        : session.demo
          ? "内置示例 · 仅本次服务保留"
          : "按对象保存到模型旁，取消可还原",
    );
    ui.refresh();
  }
  function open() {
    if (!session || !view.ready() || !meshes().length) return view.note("请先打开有效的三维模型");
    if (session.error) return view.note("请先修复材料记录 · " + session.error);
    if (editor) return;
    if (view.reviewActive()) $("reviewDone").click();
    view.ruler.close();
    view.pause();
    panel.hidden = false;
    document.body.classList.add("matEditing");
    $("right").classList.add("extended");
    $("right").scrollTop = 0;
    $("reviewToggle").inert = $("rulerToggle").inert = true;
    begin(targets().length ? targets() : [meshes()[0]]);
  }
  partMenu.onchange = () => {
    if (!editor || pending) return;
    if (editor.dirty && !confirm("切换对象并放弃未应用修改？")) {
      partMenu.value = editor.parts.length > 1 ? "all" : String(editor.parts[0].i);
      return;
    }
    const p = view.parts()[+partMenu.value];
    clearTimeout(refreshTimer);
    revision++;
    for (const old of editor.parts)
      applyStyle(old, current(old), view.invalidate).catch((e) => message(e.message, true));
    begin([p]);
  };
  $("materialOpen").onclick = $("openMaterials").onclick = open;
  $("matCancel").onclick = $("matExit").onclick = () => {
    if (!pending) finish();
  };
  $("matReset").onclick = () => {
    if (editor.parts.length > 1 && !confirm("恢复所有选中对象的原始材料、外观和图文？")) return;
    const parts = editor.parts;
    begin(parts);
    editor.draft = structuredClone(parts[0].style || empty());
    editor.reset = editor.dirty = true;
    grade.value = editor.draft.material?.id || "";
    renderProps();
    renderLook();
    renderLayers();
    preview();
  };
  $("matApply").onclick = async () => {
    if (!editor || pending) return;
    const invalid = panel.querySelector(":invalid");
    if (invalid) {
      message("请检查数值范围与图文尺寸", true);
      invalid.reportValidity();
      return;
    }
    if (!editor.dirty) return finish(false);
    pending = true;
    panel.inert = true;
    clearTimeout(refreshTimer);
    try {
      if (!(await preview())) return;
      const next = new Map(session.items);
      for (const p of editor.parts)
        if (editor.reset) next.delete(p.name);
        else next.set(p.name, styleFor(p));
      const items = [...next].map(([name, style]) => ({ name, style }));
      const saved = await view.api("materials", {
        items,
        path: session.path,
        page: session.page,
        rev: session.rev,
        version: session.version,
      });
      session.version = saved.version;
      session.items = next;
      finish(false);
      view.note(saved.demo ? "材料已应用 · 内置示例仅本次服务保留" : "材料与外观已保存");
    } catch (e) {
      message(e.message, true);
    } finally {
      pending = false;
      panel.inert = false;
    }
  };
  grade.onchange = () => {
    editor.draft.material = grade.value ? { id: grade.value, values: {}, axis: "Z", angle: 0 } : null;
    changed("material");
    renderProps();
    renderLook();
  };
  for (const [id, glb] of [
    ["saveAppearance", true],
    ["saveMaterials", false],
  ])
    $(id).onclick = async () => {
      if (!session || !view.ready()) return view.note("请等模型构建完成");
      if (editor?.dirty) return message("请先应用修改再导出", true);
      const file = session;
      $(id).disabled = true;
      view.pause();
      try {
        const data = glb
          ? await exportGLB(view.parts())
          : await view.api("material_report", { page: file.page, rev: file.rev });
        if (data.error) throw Error(data.error);
        const blob = glb ? data : new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        download(
          file.filename.replace(/\.[^.]+$/, "") + (glb ? "-appearance.glb" : "-materials.json"),
          blob,
        );
      } catch (e) {
        view.note(e.message, 5000);
      } finally {
        $(id).disabled = false;
      }
    };

  function renderProps() {
    const box = $("matPropertyEditor");
    box.replaceChildren();
    const m = editor.draft.material;
    if (!m) {
      box.append(el("p", "matHint", "先选材料查看力学、热胀和湿胀数据。外观和图文也可单独设置。"));
      return;
    }
    const card = library.materials[m.id],
      props = (m.values ??= {});
    const axisNames =
      card.layout === "printed" ? ["xy", "z"] : card.layout === "laminate" ? ["x", "y", "z"] : [""];
    const record = el("div", "matRecord");
    record.append(
      el(
        "b",
        "",
        card.family + " · " + { printed: "打印方向", laminate: "层压方向", iso: "标量参考" }[card.layout],
      ),
      el("p", "", card.condition),
    );
    const src = el("a", "", new URL(card.source).hostname + " ↗");
    src.href = card.source;
    src.target = "_blank";
    src.rel = "noopener noreferrer";
    src.title = card.source;
    record.append(src);
    box.append(record);
    const stats = el("div", "matStats");
    box.append(stats);
    const stat = () => {
      const volume = editor.parts.reduce((s, p) => s + (p.volume_mm3 || 0), 0),
        rho = props.density ?? card.values.density;
      stats.textContent =
        rho && volume && editor.parts.every((p) => p.volume_mm3 > 0)
          ? "实心估重 " + number((volume * rho) / 1e6) + " g  ·  " + number(volume / 1000) + " cm³"
          : "质量待定 · 缺少实体体积或密度";
    };
    stat();
    if (card.layout !== "iso") {
      row(
        box,
        "层法向 · 零件坐标",
        select("matAxis", { X: "X", Y: "Y", Z: "Z" }, m.axis || "Z", (v) => {
          m.axis = v;
          changed("values");
        }),
      );
      row(
        box,
        "面内方向",
        numeric("matAngle", m.angle || 0, -360, 360, (v) => {
          m.angle = v;
          changed("values");
        }),
        "°",
      );
    }
    const source = el("input");
    source.id = "matSource";
    source.value = m.source || "";
    source.maxLength = 512;
    source.placeholder = "实测批次、温湿度、填充率…";
    source.oninput = () => {
      m.source = source.value;
      changed("values");
    };
    const label = el("label", "matStack", "补录数据来源");
    label.append(source);
    box.append(label);
    box.append(
      el("p", "matHint", "灰字为资料值，留空恢复。空缺项需实测。吸水率为质量变化，湿胀系数为长度变化。"),
    );
    const sections = new Map(),
      rows = {};
    for (const [key, f] of Object.entries(library.fields)) {
      const dirs =
        card.layout === "iso" || !f.axes
          ? [""]
          : f.axes === "normal"
            ? axisNames
            : ["xy", "xz", "yz", ...(key === "poisson" && card.layout === "laminate" ? ["yx"] : [])];
      for (const dir of dirs) {
        const k = key + (dir ? "_" + dir : "");
        if (
          ["alpha_post_z", "notched_xy", "combined", "epsilon", "resistivity"].includes(key) &&
          !(k in card.values)
        )
          continue;
        if (!sections.has(f.group)) {
          const s = section(f.group, ["基础物性", "力学性能"].includes(f.group));
          sections.set(f.group, s);
          box.append(s);
        }
        const title = f.label + (dir ? " " + dir.toUpperCase() : "");
        const i = numeric(
          "prop-" + k,
          props[k],
          f.min,
          key === "poisson" && card.layout === "iso" ? 0.499999 : f.max,
          () => {},
        );
        i.placeholder = String(card.values[k] ?? "待测");
        i.setAttribute("aria-label", title);
        rows[k] = i;
        const unit = (card.spread?.[k] != null ? "±" + card.spread[k] + " " : "") + f.unit;
        const holder = sections.get(f.group);
        row(holder, title, i, k in props ? f.unit : unit);
        i.oninput = () => {
          if (i.validity.badInput) return;
          if (i.value === "") delete props[k];
          else if (i.validity.valid) props[k] = i.valueAsNumber;
          i.parentElement.lastElementChild.textContent = k in props ? f.unit : unit;
          changed("values");
          stat();
          estimate();
        };
      }
    }
    if (card.comparison) {
      const c = card.comparison;
      const hint = el(
        "p",
        "matHint",
        "同类材料 α 参考 " + c.value + " ± " + c.spread + " µm/(m·K)。" + c.condition,
      );
      const link = el("a", "", "研究来源 ↗");
      link.href = c.source;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      hint.append(link);
      sections.get("温度与长度").append(hint);
    }
    if (card.moisture_example) {
      const c = card.moisture_example;
      const hint = el("p", "matHint", c.condition);
      const link = el("a", "", "对比来源 ↗");
      link.href = c.source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      hint.append(link);
      sections.get("湿度与长度").append(hint);
    }
    const lab = section("长度变化 · 估算与标定");
    box.append(lab);
    const direction = select(
      "calcAxis",
      Object.fromEntries(axisNames.map((d) => [d, d.toUpperCase() || "标量"])),
      axisNames[0],
      estimate,
    );
    if (axisNames.length > 1) row(lab, "方向", direction);
    const mode = select(
      "calcMode",
      { young: "单轴弹性", alpha: "线性热胀", beta: "相对湿度变化", cme: "含水率变化" },
      "young",
      () => {
        amount.value = mode.value === "young" ? 100 : 10;
        estimate();
      },
    );
    row(lab, "工况", mode);
    const len = row(lab, "初始长度", numeric("calcLength", 100, 0.001, 1e8, estimate), "mm");
    const area = row(lab, "截面积", numeric("calcArea", 50, 0.001, 1e8, estimate), "mm²");
    const amount = row(lab, "变化量", numeric("calcDelta", 100, -1e9, 1e9, estimate), "N");
    const out = el("p", "matStats");
    lab.append(out);
    const change = row(
      lab,
      "实测长度差",
      numeric("measuredLength", null, -1e8, 1e8, () => {}),
      "mm",
    );
    const calibrate = button("用实测长度差反算系数", () => {
      const a = (change.valueAsNumber * 1e6) / len.valueAsNumber / amount.valueAsNumber;
      const input = rows[keyFor()];
      if (!Number.isFinite(a) || !change.checkValidity() || a < +input.min || a > +input.max)
        return message("请输入有效实测差值、长度和非零变化量", true);
      input.value = +a.toPrecision(8);
      input.oninput();
      input.closest("details").open = true;
      if (!source.value) {
        source.value =
          "长度标定 · L0=" +
          len.value +
          " mm，ΔL=" +
          change.value +
          " mm，Δ=" +
          amount.value +
          " " +
          amount.parentElement.lastElementChild.textContent;
        source.oninput();
      }
      message("已写入本对象，应用后保存");
    });
    lab.append(
      calibrate,
      el(
        "p",
        "matHint",
        "线性、小变形和均匀状态下的单因素估算。湿胀输入为相同温度下的平衡差值。不能替代材料试验或有限元验证。",
      ),
    );
    function keyFor() {
      return mode.value + (direction.value ? "_" + direction.value : "");
    }
    function estimate() {
      const k = mode.value,
        elastic = k === "young";
      area.parentElement.hidden = !elastic;
      calibrate.hidden = change.parentElement.hidden = elastic;
      const [name, unit] = {
        young: ["轴向力", "N"],
        alpha: ["温差", "K"],
        beta: ["相对湿度差", "%RH"],
        cme: ["含水率差", "wt%"],
      }[k];
      amount.parentElement.firstElementChild.textContent = name;
      amount.parentElement.lastElementChild.textContent = unit;
      amount.min = k === "beta" ? -100 : -1e9;
      amount.max = k === "beta" ? 100 : 1e9;
      const v = props[keyFor()] ?? card.values[keyFor()];
      const delta =
        len.valueAsNumber * amount.valueAsNumber * (elastic ? 1 / (area.valueAsNumber * v) : v / 1e6);
      out.textContent =
        v == null
          ? "此方向缺少系数，请补录或标定"
          : Number.isFinite(delta) &&
              len.checkValidity() &&
              amount.checkValidity() &&
              (!elastic || area.checkValidity())
            ? "ΔL = " + number(delta) + " mm"
            : "请检查输入";
    }
    estimate();
    box.append(
      el("p", "matHint", "材料卡供对比。未测的泊松比、剪切模量、正交方向和温湿度曲线须在求解前复核。"),
    );
  }
  function renderLook() {
    const box = $("lookTab");
    box.replaceChildren();
    const draft = editor.draft,
      a = draft.appearance,
      look = appearance(editor.parts[0], draft);
    function set(k, v) {
      a[k] = v;
      changed("appearance", k);
    }
    const controls = el("div", "matFinish");
    box.append(controls);
    const tint = swatch("finishColor", look.color, (c) => {
      set("color", c);
      hex.value = c.toUpperCase();
    });
    const hex = el("input");
    hex.value = look.color;
    hex.pattern = "#[A-Fa-f0-9]{6}";
    hex.maxLength = 7;
    hex.id = "finishHex";
    hex.setAttribute("aria-label", "HEX 颜色");
    hex.oninput = () => {
      if (hex.checkValidity() && hex.value) {
        set("color", hex.value);
        tint.value = hex.value;
      }
    };
    controls.append(
      tint,
      hex,
      button("随材料", () => {
        for (const k of Object.keys(a)) {
          delete a[k];
          changed("appearance", k);
        }
        renderLook();
      }),
    );
    const presets = el("div", "matSwatches");
    box.append(presets);
    for (const color of [
      "#F2F2EF",
      "#BDC6D1",
      "#56616D",
      "#192531",
      "#D9423D",
      "#F1983B",
      "#E8C856",
      "#14907B",
      "#1871BA",
      "#8358B2",
    ]) {
      const b = button("", () => {
        tint.value = color;
        tint.oninput();
      });
      b.setAttribute("aria-label", color);
      b.style.background = color;
      presets.append(b);
    }
    row(
      box,
      "表面纹理",
      select("finishTexture", textures, look.texture, (v) => {
        set("texture", v);
        renderLook();
      }),
    );
    if (look.texture !== "smooth") {
      row(
        box,
        "纹理间距",
        numeric("finishScale", look.scale, 0.01, 1000, (v) => set("scale", v)),
        "mm",
      );
      row(
        box,
        "纹理方向",
        numeric("finishRotation", look.rotation, -360, 360, (v) => set("rotation", v)),
        "°",
      );
    }
    function range(k, title, invert = false) {
      const i = el("input");
      Object.assign(i, {
        id: "finish-" + k,
        type: "range",
        min: 0,
        max: 100,
        value: Math.round((invert ? 1 - look[k] : look[k]) * 100),
      });
      row(box, title, i, i.value + "%");
      const paint = () => i.style.setProperty("--pct", i.value + "%");
      paint();
      i.oninput = () => {
        paint();
        i.parentElement.lastElementChild.textContent = i.value + "%";
        set(k, invert ? 1 - i.value / 100 : i.value / 100);
      };
    }
    range("roughness", "粗糙度");
    range("metalness", "金属度");
    range("clearcoat", "清漆");
    range("opacity", "透明度", true);
    row(
      box,
      "透光类型",
      select("finishOptics", optics, look.optics, (v) => {
        set("optics", v);
        if (v === "clear" || v === "tinted") set("roughness", 0.1);
        if (v === "frosted") set("roughness", 0.55);
        renderLook();
      }),
    );
    if (look.optics !== "solid") {
      range("transmission", "透光量");
      row(
        box,
        "折射率",
        numeric("finishIor", look.ior, 1, 2.5, (v) => set("ior", v)),
      );
      row(
        box,
        "光学厚度",
        numeric("finishThickness", look.thickness, 0, 1000, (v) => set("thickness", v)),
        "mm",
      );
    }
    box.append(
      el(
        "p",
        "matHint",
        "透明度控制混合，透光控制折射。透光时采用非金属表面，磨砂会限制最低粗糙度。光学厚度只影响外观。",
      ),
    );
  }

  function addLayer(fields) {
    if (!editor || editor.parts.length !== 1) return;
    const list = editor.draft.layers;
    if (list.length >= 32) return message("每个零件最多 32 个图层", true);
    const bounds = editor.parts[0].geo.boundingBox;
    const width = Math.max(0.1, Math.round((bounds.max.x - bounds.min.x) * 50) / 100);
    list.push({
      face: "+Z",
      kind: "text",
      text: "CadMotion",
      color: "#FFFFFF",
      bold: true,
      x: 0,
      y: 0,
      width,
      height: Math.max(0.1, Math.round(width * 22) / 100),
      angle: 0,
      thickness: 0,
      ...fields,
    });
    layerIndex = list.length - 1;
    changed("layer");
    renderLayers();
  }
  $("addText").onclick = () => addLayer({});
  $("addImage").onchange = async (e) => {
    const file = e.target.files[0],
      target = editor;
    e.target.value = "";
    if (!file) return;
    try {
      const { image, ratio } = await localImage(file);
      if (target !== editor) return;
      const box = editor.parts[0].geo.boundingBox;
      const width = Math.max(0.1, Math.round((box.max.x - box.min.x) * 50) / 100);
      addLayer({
        kind: "image",
        text: "",
        image,
        width,
        height: Math.max(0.01, Math.round((100 * width) / ratio) / 100),
        uv: true,
      });
    } catch (err) {
      message("导入失败 · " + err.message, true);
    }
  };
  function renderLayers() {
    stopPick();
    const list = $("layerList"),
      box = $("layerEditor");
    list.replaceChildren();
    box.replaceChildren();
    const layers = editor.draft.layers;
    if (!layers.length) {
      box.append(
        el(
          "p",
          "matHint",
          "添加彩色文字或透明底图片。先选印刷面，再调整图层宽高、位置与厚度。支持 PNG、JPEG、WebP。",
        ),
      );
      return;
    }
    layers.forEach((l, i) => {
      const row = el("div", "matLayer");
      row.classList.toggle("current", layerIndex === i);
      const name = button(
        i + 1 + "  " + (l.kind === "text" ? l.text : "图片") + (l.uv ? " · UV" : ""),
        () => {
          layerIndex = i;
          stopPick();
          renderLayers();
        },
      );
      const eye = button("", () => {
        l.hidden = !l.hidden;
        changed("layer");
        renderLayers();
      });
      eye.innerHTML = view.icon(l.hidden ? "off" : "eye", 15);
      eye.title = l.hidden ? "显示图层" : "隐藏图层";
      const del = button("×", () => {
        layers.splice(i, 1);
        layerIndex = Math.max(0, Math.min(layerIndex, layers.length - 1));
        changed("layer");
        renderLayers();
      });
      del.title = "移除图层";
      row.append(name, eye, del);
      list.append(row);
    });
    const d = layers[layerIndex];
    if (!d) return;
    const art = el("div", "matArt");
    box.append(art);
    const updatePreview = () => {
      const ticket = (art.ticket = (art.ticket || 0) + 1);
      artwork(d, 600)
        .then((c) => {
          if (ticket === art.ticket) art.replaceChildren(c);
        })
        .catch((e) => message(e.message, true));
    };
    updatePreview();
    const set = (k, v) => {
      d[k] = v;
      changed("layer");
      if (["width", "height", "mirror", "text", "bold", "color", "colors"].includes(k)) updatePreview();
    };
    if (d.kind === "text") {
      const text = el("textarea");
      text.id = "printText";
      text.value = d.text;
      text.rows = 2;
      text.required = true;
      text.maxLength = 500;
      text.setAttribute("aria-label", "图层文字");
      text.oninput = () => {
        d.colors = [];
        set("text", text.value);
        list.children[layerIndex].firstElementChild.textContent = layerIndex + 1 + "  " + d.text;
      };
      box.append(text);
      const inks = el("div", "matInks");
      const ink = swatch("printColor", d.color || "#ffffff", (v) => {
        if (text.selectionStart === text.selectionEnd) {
          d.colors = [];
          set("color", v);
        }
      });
      const paint = button("选区上色", () => {
        const a = Array.from(text.value.slice(0, text.selectionStart)).length,
          b = Array.from(text.value.slice(0, text.selectionEnd)).length;
        if (a === b) {
          d.colors = [];
          set("color", ink.value);
          return;
        }
        const colors = Array.from(d.text, (_, i) =>
          i >= a && i < b ? ink.value : d.colors?.[i] || null,
        );
        set("colors", colors);
      });
      inks.append(
        ink,
        paint,
        check("加粗", d.bold, (v) => set("bold", v)),
      );
      box.append(inks);
    }
    const faces = {
      "+Z": "顶面 +Z",
      "-Z": "底面 −Z",
      "-Y": "前面 −Y",
      "+Y": "后面 +Y",
      "+X": "右面 +X",
      "-X": "左面 −X",
    };
    if (d.face === "picked") faces.picked = "已拾取平面";
    const anchor = el("div", "matInks");
    anchor.append(
      select("printFace", faces, d.face || "+Z", (v) => {
        set("face", v);
      }),
      button("点选模型面", () => {
        picking = true;
        view.ruler.prepareFaces();
        document.body.classList.add("pickPrint");
        message("点击当前对象的平面确定中心 · Esc 取消");
      }),
    );
    box.append(anchor);
    const dims = el("div", "matDims");
    box.append(dims);
    for (const [key, title, min, max] of [
      ["width", "宽", 0.001, 1e6],
      ["height", "高", 0.001, 1e6],
      ["x", "横移", -1e6, 1e6],
      ["y", "纵移", -1e6, 1e6],
      ["angle", "旋转", -360, 360],
      ["thickness", "厚度", 0, 1000],
    ]) {
      const label = el("label", "", title + (key === "angle" ? " °" : " mm"));
      const input = numeric("print-" + key, d[key] || 0, min, max, (v) => set(key, v));
      input.required = true;
      label.append(input);
      dims.append(label);
    }
    const flags = el("div", "matFlags");
    box.append(flags);
    flags.append(
      check("UV 印刷", d.uv, (v) => {
        set("uv", v);
        renderLayers();
      }),
      check("背印镜像", d.mirror, (v) => set("mirror", v)),
    );
    if (d.uv)
      flags.append(
        check("白墨打底", d.white, (v) => set("white", v)),
        check("局部光油", d.gloss, (v) => set("gloss", v)),
      );
    box.append(
      el(
        "p",
        "matHint",
        "尺寸为图文框，原点取面中心或点选位置。0 mm 为贴花，正值为沿法线凸起的网格。按像素轮廓生成，含图文的模型请导出 GLB。",
      ),
    );
  }
  let pointer = null;
  function stopPick() {
    if (!picking) return;
    pointer = null;
    picking = false;
    document.body.classList.remove("pickPrint");
    view.ruler.previewFace(null);
    view.invalidate();
  }
  view.viewport.addEventListener("pointermove", (e) => {
    if (picking) {
      pointer = e.buttons ? null : e;
      view.invalidate();
    }
  });
  view.viewport.addEventListener("pointerleave", () => {
    if (picking) {
      pointer = null;
      view.invalidate();
    }
  });
  function update() {
    if (!picking) return;
    const hit = pointer && view.hitAt(pointer.clientX, pointer.clientY);
    view.ruler.previewFace(hit?.part === editor.parts[0] && hit?.localNormal ? hit : null);
  }
  function pick(e) {
    if (!editor) return false;
    if (!picking) return true;
    const hit = view.hitAt(e.clientX, e.clientY);
    if (!hit?.localNormal || hit.part !== editor.parts[0]) {
      message("请点击当前对象的实体平面", true);
      return true;
    }
    const layer = editor.draft.layers[layerIndex];
    if (layer) {
      Object.assign(layer, {
        face: "picked",
        origin: hit.part.mesh.worldToLocal(hit.point.clone()).toArray(),
        normal: hit.localNormal.normalize().toArray(),
        x: 0,
        y: 0,
      });
      changed("layer");
      renderLayers();
    }
    stopPick();
    return true;
  }
  window.addEventListener("beforeunload", (e) => {
    if (editor?.dirty || pending) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  return {
    bind,
    unbind,
    summary,
    canLeave,
    pick,
    update,
    get editing() {
      return !!editor;
    },
    allowReload() {
      if (!editor) return true;
      if (pending || editor.dirty) {
        message("模型已重建，请取消本次编辑并重新打开", true);
        return false;
      }
      finish(false);
      return true;
    },
    key(e) {
      if (e.key === "Escape") {
        if (picking) {
          stopPick();
          message("已取消拾取");
        } else if (!pending) finish();
        return true;
      }
      if (e.target.closest("#materialPanel")) return true;
      return ["m", "a"].includes(e.key.toLowerCase());
    },
  };
}
