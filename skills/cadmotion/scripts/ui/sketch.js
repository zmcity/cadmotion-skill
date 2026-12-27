(() => {
  "use strict";
  const G = window.SectionGeometry,
    R = window.SectionRender;
  const {
    fmt,
    materials,
    xy,
    add,
    sub,
    mul,
    dist,
    mid,
    rot,
    geometry,
    nodes,
    outline,
    snaps,
    sync,
    world,
    local,
    dimension,
    round,
    clamp,
  } = G;
  const { esc } = R,
    $ = (id) => document.getElementById(id),
    paper = $("paper"),
    stage = $("stage"),
    desktop = window.cmDesktop;
  const tools = [
    ["编辑"],
    ["select", "选择 / 移动", "V"],
    ["pan", "平移", "H"],
    ["截面"],
    ["timber", "实木木方", "W"],
    ["board", "板材", "B"],
    ["sheet", "折弯钣金", "S"],
    ["plastic", "塑料件", "P"],
    ["poly", "自定轮廓", "L"],
    ["五金"],
    ["pin", "销钉", "I"],
    ["bolt", "螺钉", "K"],
    ["hole", "圆孔", "O"],
    ["标注"],
    ["dim", "尺寸", "D"],
    ["note", "引线说明", "T"],
    ["guide", "基准线", "G"],
  ];
  const info = {
    select: "单击选中，拖动移动，拖蓝点修改轮廓。双击说明文字可编辑。",
    pan: "拖动画布改变视野，滚轮以光标为中心缩放。",
    timber: "拖出矩形截面，或点击放置标准木方。",
    board: "从一端拖向另一端。自动水平或竖直，按住 Shift 可倾斜。",
    plastic: "拖出矩形，斜面和异形支架可选自定轮廓。",
    poly: "逐点勾勒外沿，点回起点或按 Enter 闭合。",
    sheet: "点击放折弯点，按 Enter 结束。按住 Shift 切换自由角度。",
    pin: "点击放置，或拖动确定长度与方向。头部位于起点。",
    bolt: "点击放置，或从螺帽拖向末端。可设置多排。",
    hole: "点击放置圆孔中心，拖动可设半径。",
    dim: "点击两个测量点，再点击放置尺寸线。吸附到蓝点后标注会跟随。",
    note: "先点指向位置，再点文字位置并填写说明。",
    guide: "拖出一条辅助基准线，按住 Shift 保持水平或竖直。",
  };
  const defaults = {
    timber: { w: 40, h: 40 },
    board: { w: 100, h: 18 },
    plastic: { w: 40, h: 20 },
    poly: { mat: "plastic" },
    sheet: { t: 0.6, ortho: true },
    dim: { axis: "auto" },
  };
  for (const k of ["pin", "bolt", "hole"])
    defaults[k] = { d: 4, len: 16, rows: 1, pitch: 20, qty: 1, angle: 0 };
  const blank = () => ({ format: fmt, title: "未命名剖面", unit: "mm", items: [] });
  let doc = blank(),
    view = R.view(100, 100, 4, 0, 0),
    mode = "select",
    selected = null,
    handleIndex = 0,
    action = null,
    space = false;
  let points = [],
    hover = null,
    snapped = null,
    undo = [],
    redo = [],
    grid = true,
    snap = true,
    dirty = false,
    pending = null,
    busy = false,
    baseDoc = null,
    tipTimer,
    frame = 0;
  let draftKey = "cadmotion.section.v1." + location.pathname,
    serial = 0;
  const active = () => doc.items.find((i) => i.id === selected),
    id = () => {
      do {
        serial++;
      } while (doc.items.some((i) => i.id === "p" + serial));
      return "p" + serial;
    };
  const copy = (d) => structuredClone(d);
  const makeName = (kind) => materials[kind][0];
  const param = (s, n, extra = "") =>
    `<label>${esc(s)}<input data-prop="${n}" type="number" step="any" ${extra} /></label>`;
  const pair = (a, b) => `<div class="pair">${a}${b}</div>`;
  const btn = (s, key) => `<button data-action="${key}">${s}</button>`;
  const menu = (title, key, options) =>
    `<label>${title}<select data-prop="${key}">${Object.entries(options)
      .map(([k, t]) => `<option value="${k}">${t}</option>`)
      .join("")}</select></label>`;
  function tip(msg) {
    $("tip").textContent = msg;
    $("tip").hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => ($("tip").hidden = true), 3200);
  }
  function track() {
    dirty = true;
    desktop?.dirty(true);
    try {
      localStorage.setItem(draftKey, JSON.stringify(doc));
      $("status").textContent = "草稿已暂存 · 单位 mm";
    } catch {
      $("status").textContent = "请手动保存 JSON 草图";
    }
  }
  function finish(before) {
    sync(doc);
    if (JSON.stringify(before) === JSON.stringify(doc)) return;
    try {
      G.check(doc);
    } catch {
      doc = before;
      choose("select");
      tip("数值无效，请检查尺寸、点数或数量");
      return;
    }
    undo.push(before);
    if (undo.length > 80) undo.shift();
    redo = [];
    track();
    refresh();
  }
  function mutate(fn) {
    const before = copy(doc);
    fn();
    finish(before);
  }
  function history(back) {
    const a = back ? undo : redo,
      b = back ? redo : undo;
    if (action || !a.length) return;
    b.push(doc);
    doc = a.pop();
    if (!active()) selected = null;
    choose("select", selected);
    track();
  }
  function setDoc(d, save = false) {
    doc = G.check(copy(d));
    undo = [];
    redo = [];
    dirty = false;
    choose("select");
    fit();
    if (save) track();
    else $("status").textContent = "剖面草图 · 单位 mm";
  }
  function getStep() {
    return parseFloat($("step").value);
  }
  function changeView(k, anchor) {
    const a = anchor || [view.w / 2, view.h / 2],
      p = view.from(a);
    k = clamp(k, 0.001, 400);
    view = R.view(view.w, view.h, k, a[0] - p[0] * k, a[1] + p[1] * k);
    render();
  }
  function fit() {
    view = R.fit(doc, stage.clientWidth, stage.clientHeight, Math.min(68, stage.clientHeight * 0.17));
    render();
  }
  function choose(tool, object = null) {
    mode = tool;
    selected = object;
    handleIndex = 0;
    action = null;
    points = [];
    hover = snapped = null;
    $("toolList")
      .querySelectorAll("button")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === tool));
    refresh();
  }
  function refresh() {
    $("title").value = doc.title;
    $("count").textContent = doc.items.length;
    $("undo").disabled = !undo.length;
    $("redo").disabled = !redo.length;
    $("stats").textContent = doc.items.filter(geometry).length + " 个截面与基准";
    $("list").innerHTML =
      doc.items
        .slice()
        .reverse()
        .map((o) => {
          const c = materials[geometry(o) ? o.mat : o.kind][1];
          const meta =
            o.kind === "rect"
              ? o.w + "×" + o.h
              : o.kind === "sheet"
                ? "t " + o.t
                : o.kind === "pin"
                  ? "Ø" + o.d + " ×" + o.rows * o.qty
                  : o.kind === "dim"
                    ? Number(dimension(o).value.toFixed(3)) + " mm"
                    : "";
          return `<button class="layer ${o.id === selected ? "active" : ""}" data-id="${o.id}" title="${esc(o.name)}"><i style="--c:${c}"></i><span>${esc(o.name || "尺寸")}</span><small>${meta}</small></button>`;
        })
        .join("") || "<p>绘制的部件会显示在这里。</p>";
    inspector();
    render();
  }
  function inspector() {
    const o = active(),
      type = o?.kind || mode,
      props = $("props");
    const config = o || defaults[mode] || {};
    const pins = ["pin", "bolt", "hole"].includes(type),
      style = o?.style || mode;
    const matOptions = { board: "板材", timber: "实木木方", plastic: "塑料件", metal: "钢板" };
    const heading = o
      ? geometry(o)
        ? makeName(o.mat)
        : makeName(type)
      : tools.find((t) => t[0] === mode)[1];
    let html = `<h2>${o ? "编辑 · " : ""}${heading}<small>mm</small></h2>`;
    if (!o && mode === "select")
      html +=
        '<p>从左侧选工具，在画布上拖出截面。点击已画部件可输入尺寸和位置。</p><p class="info">X 向右，Y 向上。<br/>蓝点可吸附，标注会跟随端点。<br/>Shift 切换方向约束。</p>';
    else if (!o) html += `<p class="info">${info[mode]}</p>`;
    if (o) {
      html +=
        o.kind === "note"
          ? '<label>说明文字<textarea data-prop="name" rows="3" maxlength="360"></textarea></label>'
          : `<label>${type === "dim" ? "尺寸前缀" : "部件名称"}<input data-prop="name" maxlength="80" /></label>`;
      if (type === "dim")
        html += `<p class="info">实测 ${Number(dimension(o).value.toFixed(3))} mm · ${Number(!!o.a[2]) + Number(!!o.b[2])} 个关联点</p>`;
      html += pair(
        param(type === "dim" ? "线位 X" : "位置 X", "x"),
        param(type === "dim" ? "线位 Y" : "位置 Y", "y"),
      );
    }
    if (type === "poly" || type === "rect") html += menu("截面材料", "mat", matOptions);
    if (["rect", "timber", "board", "plastic"].includes(type)) {
      html += pair(
        param("长度", "w", 'min="0.01"'),
        param(mode === "board" || o?.mat === "board" ? "板厚" : "高度", "h", 'min="0.01"'),
      );
      if (mode === "board" || config.mat === "board")
        html +=
          '<div class="actions">' + [5, 9, 12, 15, 18, 25].map((n) => btn(n, "h:" + n)).join("") + "</div>";
      if (mode === "timber" || config.mat === "timber")
        html +=
          '<div class="actions">' +
          [20, 30, 40, 50].map((n) => btn(n + " 方", "w:" + n)).join("") +
          "</div>";
    }
    if (type === "sheet") {
      html +=
        param("板厚 t · 沿中心线两侧分配", "t", 'min="0.01"') +
        '<div class="actions">' +
        [0.6, 0.8, 1, 1.5, 2, 3].map((n) => btn(n, "t:" + n)).join("") +
        "</div>";
      if (!o)
        html +=
          menu("折线约束", "ortho", { true: "水平 / 竖直", false: "自由角度" }) +
          '<h4>常用截面 · 插入后可拖动端点</h4><div class="actions">' +
          btn("L 形", "L") +
          btn("U 形", "U") +
          btn("Z 形", "Z") +
          "</div>";
    }
    if (o?.pts) {
      handleIndex = clamp(handleIndex, 0, o.pts.length - 1);
      html +=
        menu(
          "轮廓节点",
          "index",
          Object.fromEntries(o.pts.map((p, i) => [i, "节点 " + (i + 1) + " / " + o.pts.length])),
        ) + pair(param("节点 X", "vx"), param("节点 Y", "vy"));
      if (type !== "guide")
        html += '<div class="actions">' + btn("加中点", "insert") + btn("删节点", "remove") + "</div>";
    }
    if (pins) {
      if (o) html += menu("五金形式", "style", { pin: "销钉侧视", bolt: "螺钉侧视", hole: "孔位端视" });
      html += pair(param("直径 Ø", "d"), style !== "hole" ? param("杆长", "len") : "");
      html += pair(param("排数", "rows"), param("排距", "pitch")) + param("每排件数 · 沿剖面深度", "qty");
      html += "<p>每排只画一件，件数记入草图。排距沿零件局部 −Y 方向。</p>";
    }
    if (type === "dim")
      html += menu("标注方向", "axis", {
        ...(!o ? { auto: "自动判断" } : {}),
        x: "水平",
        y: "竖向",
        aligned: "沿两点连线",
      });
    if (type === "note" && o)
      html += menu("文本位置", "align", { left: "在引线右侧", right: "在引线左侧" });
    if ((o && geometry(o)) || (!o && pins)) html += param("角度 ° · 逆时针", "angle");
    if (o) {
      html +=
        '<div class="actions">' +
        btn("复制", "copy") +
        (geometry(o) ? btn("旋转 90°", "rotate") : "") +
        btn("置顶", "top") +
        btn("置底", "bottom") +
        '<button id="del" data-action="del">删除</button></div>';
      if (!geometry(o)) html += "<p>拖动蓝色端点重新吸附，拖文字或尺寸线移动标注。</p>";
    }
    props.innerHTML = html;
    for (const el of props.querySelectorAll("[data-prop]")) {
      const key = el.dataset.prop;
      el.value =
        key === "index"
          ? handleIndex
          : key === "vx" || key === "vy"
            ? nodes(o)[handleIndex][key === "vx" ? 0 : 1]
            : config[key];
      el.addEventListener("change", () => {
        if (key === "index") {
          handleIndex = +el.value;
          inspector();
          render();
          return;
        }
        let val = el.type === "number" ? el.valueAsNumber : el.value.trim();
        if (key === "ortho") val = val === "true";
        if (el.type === "number") {
          if (
            !Number.isFinite(val) ||
            Math.abs(val) > 1e6 ||
            (["w", "h", "d", "t", "pitch", "len"].includes(key) && val < 0.01) ||
            (["qty", "rows"].includes(key) && (!Number.isInteger(val) || val < 1 || val > 64))
          ) {
            tip("请输入有效的尺寸或数量");
            inspector();
            return;
          }
          val = round(val);
        }
        if (key === "name" && type !== "dim" && !val) {
          inspector();
          return;
        }
        const update = () => {
          if (key === "vx" || key === "vy") {
            const p = nodes(o)[handleIndex];
            p[key === "vx" ? 0 : 1] = val;
            o.pts[handleIndex] = local(o, p);
          } else config[key] = val;
        };
        if (o) mutate(update);
        else {
          update();
          inspector();
          render();
        }
      });
    }
  }
  function newItem(shape) {
    const item = { id: id(), ...shape };
    mutate(() => doc.items.push(item));
    choose("select", item.id);
    return item;
  }
  function clone() {
    const o = active();
    if (!o) return;
    const item = copy(o);
    delete item.id;
    item.x += getStep() * 4;
    item.y -= getStep() * 4;
    newItem(item);
  }
  function doAction(k) {
    const o = active();
    if (k.includes(":")) {
      const [p, n] = k.split(":"),
        dest = o || defaults[mode];
      const set = () => {
        dest[p] = +n;
        if (p === "w") dest.h = +n;
      };
      if (o) mutate(set);
      else {
        set();
        inspector();
        render();
      }
      return;
    }
    if (["L", "U", "Z"].includes(k)) {
      const [x, y] = view.from([view.w / 2, view.h / 2]);
      const pts = {
        L: [
          [0, 25],
          [0, 0],
          [36, 0],
        ],
        U: [
          [0, 25],
          [0, 0],
          [36, 0],
          [36, 25],
        ],
        Z: [
          [0, 25],
          [18, 25],
          [18, 0],
          [36, 0],
        ],
      }[k];
      newItem({
        kind: "sheet",
        mat: "metal",
        name: k + " 形钣金",
        x: Math.round(x - 18),
        y: Math.round(y - 12),
        angle: 0,
        t: defaults.sheet.t,
        pts,
      });
      return;
    }
    if (!o) return;
    if (k === "copy") return clone();
    if (k === "rotate") return mutate(() => (o.angle = (o.angle + 90) % 360));
    if (k === "insert" || k === "remove") {
      if (k === "remove" && o.pts.length <= (o.kind === "poly" ? 3 : 2)) return tip("已达到最小节点数");
      return mutate(() => {
        const n = handleIndex;
        const oldPoints = snaps(o);
        if (k === "remove") o.pts.splice(n, 1);
        else {
          const i = o.kind === "sheet" && n === o.pts.length - 1 ? n - 1 : n;
          o.pts.splice(i + 1, 0, mid(o.pts[i], o.pts[(i + 1) % o.pts.length]));
          handleIndex = i + 1;
        }
        const newPoints = Object.entries(snaps(o));
        for (const mark of doc.items.filter((item) => !geometry(item))) {
          for (const key of ["a", "b"]) {
            const ref = mark[key];
            if (ref?.[2] !== o.id) continue;
            const oldPoint = oldPoints[ref[3]];
            const match =
              oldPoint && newPoints.find(([key, p]) => key[0] === ref[3][0] && dist(p, oldPoint) < 0.0001);
            mark[key] = match ? [...match[1], o.id, match[0]] : ref.slice(0, 2);
          }
        }
      });
    }
    mutate(() => {
      doc.items.splice(doc.items.indexOf(o), 1);
      if (k === "top") doc.items.push(o);
      else if (k === "bottom") doc.items.unshift(o);
      else selected = null;
    });
  }
  function target(client, ignore) {
    const raw = view.from(client),
      s = getStep(),
      p = raw.map((n) => round(snap ? Math.round(n / s) * s : n));
    snapped = null;
    if (snap) {
      let best = 9 / view.k;
      for (const o of doc.items) {
        if (!geometry(o) || o.id === ignore) continue;
        for (const [key, q] of Object.entries(snaps(o))) {
          const delta = dist(raw, q);
          if (delta < best) {
            snapped = [...q, o.id, key];
            best = delta;
          }
        }
      }
    }
    return snapped || p;
  }
  function position(e, exclude = null) {
    const rect = paper.getBoundingClientRect(),
      client = [e.clientX - rect.left, e.clientY - rect.top];
    let p = target(client, exclude);
    if (e.altKey) {
      snapped = null;
      p = view.from(client).map(round);
    }
    if (
      points.length &&
      (mode === "sheet" && defaults.sheet.ortho) !== e.shiftKey &&
      ["poly", "sheet"].includes(mode)
    ) {
      const a = points.at(-1);
      p = Math.abs(p[0] - a[0]) > Math.abs(p[1] - a[1]) ? [p[0], a[1]] : [a[0], p[1]];
    }
    return p;
  }
  function dimAt(a, b, p) {
    let axis = defaults.dim.axis;
    if (axis === "auto") {
      const dx = Math.abs(b[0] - a[0]),
        dy = Math.abs(b[1] - a[1]);
      const outX = (p[0] - a[0]) * (p[0] - b[0]) > 0,
        outY = (p[1] - a[1]) * (p[1] - b[1]) > 0;
      axis =
        dx < 0.0001 ? "y" : dy < 0.0001 ? "x" : outX !== outY ? (outX ? "y" : "x") : dx >= dy ? "x" : "y";
    }
    return { kind: "dim", name: "", x: p[0], y: p[1], a, b, axis };
  }
  function objectAt(a, p, tool, free = false, click = false) {
    const [x, y] = a,
      [dx, dy] = sub(p, a),
      c = defaults[tool],
      L = round(dist(a, p)),
      A = round((Math.atan2(dy, dx) * 180) / Math.PI);
    if (tool === "guide")
      return {
        kind: "guide",
        mat: "guide",
        name: "基准线",
        x,
        y,
        angle: 0,
        pts: [[0, 0], free ? (Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy]) : [dx, dy]],
      };
    if (["pin", "bolt", "hole"].includes(tool))
      return {
        kind: "pin",
        name: { pin: "销钉", bolt: "螺钉", hole: "圆孔" }[tool],
        mat: "hardware",
        x,
        y,
        ...c,
        style: tool,
        ...(click
          ? {}
          : tool === "hole"
            ? { d: Math.max(0.01, 2 * L) }
            : {
                angle: free ? A : Math.round(A / 90) * 90,
                len: Math.max(0.01, free ? L : Math.max(Math.abs(dx), Math.abs(dy))),
              }),
      };
    const o = { kind: "rect", mat: tool, name: makeName(tool), x, y, angle: 0, ...c };
    if (click) return o;
    if (tool === "board")
      return {
        ...o,
        w: Math.max(0.01, free ? L : Math.max(Math.abs(dx), Math.abs(dy))),
        angle: free ? A : Math.round(A / 90) * 90,
      };
    return { ...o, x: Math.min(x, p[0]), y: Math.min(y, p[1]), w: Math.abs(dx), h: Math.abs(dy) };
  }
  function finishPath() {
    if (!["sheet", "poly"].includes(mode)) return;
    if (points.length < (mode === "poly" ? 3 : 2)) return tip("请继续选择轮廓点");
    const [x, y] = points[0],
      pts = points.map((p) => sub(p, [x, y]));
    const o = { kind: mode, angle: 0, x, y, pts };
    if (mode === "sheet") Object.assign(o, { mat: "metal", name: "折弯钣金", t: defaults.sheet.t });
    else Object.assign(o, { mat: defaults.poly.mat, name: "异形轮廓" });
    newItem(o);
  }
  function editNote(o) {
    pending = o;
    $("note").value = o.name;
    $("labelBox").showModal();
    $("note").focus();
  }
  $("labelForm").onsubmit = (e) => {
    e.preventDefault();
    const s = $("note").value.trim();
    if (!s || !pending) return;
    if (pending.id) mutate(() => (pending.name = s));
    else newItem({ ...pending, name: s });
    $("labelBox").close();
  };
  $("labelBox").onclose = () => {
    points = [];
    pending = null;
    render();
  };
  $("cancelNote").onclick = () => $("labelBox").close();
  function click(p) {
    if (mode === "sheet" || mode === "poly") {
      if (mode === "poly" && points.length >= 3 && dist(p, points[0]) * view.k < 9) return finishPath();
      if (!points.length || dist(p, points.at(-1)) > 0.0001) points.push(p.slice(0, 2));
    } else if (mode === "dim") {
      if (points.length < 2) {
        if (points.length === 0 || dist(p, points[0]) > 0.0001) points.push(p);
      } else newItem(dimAt(points[0], points[1], p));
    } else if (mode === "note") {
      if (!points.length) points.push(p);
      else
        editNote({
          kind: "note",
          a: points[0],
          name: "",
          x: p[0],
          y: p[1],
          align: p[0] >= points[0][0] ? "left" : "right",
        });
    }
    render();
  }
  function handles(o) {
    if (!o) return [];
    if (!geometry(o)) return o.kind === "note" ? [o.a] : [o.a, o.b];
    if (o.kind === "pin") return [nodes(o)[o.style === "hole" ? 7 : 1]];
    return nodes(o);
  }
  function reshape(o, old, index, p) {
    if (!geometry(o)) {
      o[index ? "b" : "a"] = p;
      return;
    }
    if (o.kind === "rect") {
      const opposite = nodes(old)[(index + 2) % 4],
        rel = rot(sub(p, opposite), -old.angle);
      if (Math.min(Math.abs(rel[0]), Math.abs(rel[1])) < 0.01) return;
      const origin = add(opposite, rot([Math.min(0, rel[0]), Math.min(0, rel[1])], old.angle));
      Object.assign(o, { x: origin[0], y: origin[1], w: Math.abs(rel[0]), h: Math.abs(rel[1]) });
    } else if (o.kind === "pin") {
      const v = local(old, p);
      if (o.style === "hole") o.d = Math.max(0.1, round(2 * dist([0, 0], v)));
      else o.len = Math.max(0.1, v[0]);
    } else o.pts[index] = local(old, p);
  }
  const client = (e) => {
    let r = paper.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  paper.onpointerdown = (e) => {
    if (!e.isPrimary || e.button > 1 || busy) return;
    e.preventDefault();
    paper.focus();
    const cp = client(e);
    if (space || e.button === 1 || mode === "pan") action = { kind: "pan", cp, v: view };
    else if (mode === "select") {
      const h = e.target.closest("[data-handle]"),
        target = e.target.closest("[data-item]");
      if (!h) {
        selected = target?.dataset.item || null;
        handleIndex = 0;
        refresh();
      }
      const o = active();
      if (!o) return;
      if (h) {
        handleIndex = +h.dataset.handle;
        inspector();
      }
      action = { kind: h ? "handle" : "move", index: handleIndex, cp, old: copy(o), before: copy(doc) };
    } else if (["poly", "sheet", "note", "dim"].includes(mode)) {
      const p = position(e);
      if (["poly", "sheet"].includes(mode) && points.length && dist(points.at(-1), p) < 0.0001) {
        finishPath();
        return;
      }
      click(p);
      return;
    } else action = { kind: "draw", cp, a: position(e), tool: mode };
    action.pointer = e.pointerId;
    paper.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if (action && action.pointer !== e.pointerId) return;
    const a = action,
      cp = client(e),
      p = position(e, mode === "select" ? selected : null);
    hover = p;
    $("coords").textContent = "X  " + p[0] + "    Y  " + p[1] + "    mm";
    if (a) {
      const d = sub(cp, a.cp),
        o = active();
      a.moved = a.moved || dist(cp, a.cp) > 2;
      if (a.kind === "pan") view = R.view(view.w, view.h, view.k, a.v.x + d[0], a.v.y + d[1]);
      else if (a.kind === "draw") a.preview = objectAt(a.a, p, a.tool, e.shiftKey, !a.moved);
      else if (a.moved && a.kind === "handle") reshape(o, a.old, a.index, p);
      else if (a.moved && a.kind === "move") {
        const step = getStep(),
          snapDelta = (n) => (snap && !e.altKey ? round(Math.round(n / step) * step) : round(n));
        o.x = round(a.old.x + snapDelta(d[0] / view.k));
        o.y = round(a.old.y - snapDelta(d[1] / view.k));
        if (geometry(o) && snap && !e.altKey) {
          let best = 8 / view.k,
            offset = null;
          snapped = null;
          const moving = Object.values(snaps(o));
          for (const candidate of doc.items)
            if (geometry(candidate) && candidate.id !== o.id) {
              for (const q of Object.values(snaps(candidate)))
                for (const m of moving) {
                  const d = dist(q, m);
                  if (d < best) {
                    best = d;
                    offset = sub(q, m);
                    snapped = q;
                  }
                }
            }
          if (offset) {
            o.x = round(o.x + offset[0]);
            o.y = round(o.y + offset[1]);
          }
        }
      }
      sync(doc);
    }
    schedule();
  }
  paper.onpointermove = move;
  paper.onpointerup = (e) => {
    if (!action || action.pointer !== e.pointerId) return;
    move(e);
    const a = action;
    action = null;
    if (a.kind === "draw") {
      const obj = a.preview;
      if ((obj.kind === "rect" && (!obj.w || !obj.h)) || (obj.kind === "guide" && !a.moved)) {
        tip("请拖出有长度的截面");
        render();
        return;
      }
      newItem(obj);
    } else if (a.before) {
      finish(a.before);
      inspector();
    }
    render();
  };
  function abort() {
    if (action?.before) doc = action.before;
    action = null;
    points = [];
    choose("select");
  }
  paper.onpointercancel = abort;
  paper.oncontextmenu = (e) => {
    e.preventDefault();
    if (points.length && ["sheet", "poly"].includes(mode)) finishPath();
    else abort();
  };
  paper.ondblclick = (e) => {
    if (mode === "select" && active()?.kind === "note") editNote(active());
  };
  paper.onwheel = (e) => {
    e.preventDefault();
    if (!action) changeView(view.k * Math.exp(-clamp(e.deltaY, -300, 300) * 0.0015), client(e));
  };
  paper.onpointerleave = () => {
    if (!action) {
      snapped = hover = null;
      render();
    }
  };
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
      });
  }
  function render() {
    const v = view,
      sel = active();
    let html =
      R.defs() +
      (grid ? R.grid(v, getStep()) : "") +
      `<g font-family="Segoe UI, Microsoft YaHei UI, sans-serif">${R.scene(doc, v, selected)}</g>`;
    let metric = "",
      message = info[mode];
    if (sel) {
      handles(sel).forEach((p, n) => {
        let [x, y] = v.to(p);
        html += `<circle data-handle="${n}" cx="${x}" cy="${y}" r="5" stroke="#0766b0" stroke-width="2" fill="${sel.pts && n === handleIndex ? "#96dfff" : "white"}" style="cursor:move"/>`;
      });
      if (action?.kind === "move") metric = "基点  " + sel.x + " , " + sel.y;
    }
    if (action?.preview) {
      const o = action.preview;
      html += `<g opacity="0.8" pointer-events="none">${R.draw(o, v, true)}</g>`;
      metric =
        (o.kind === "rect"
          ? o.w + " × " + o.h
          : o.kind === "pin"
            ? "Ø" + o.d + (o.style === "hole" ? "" : " × " + o.len)
            : round(dist(...o.pts))) + " mm";
    }
    if (points.length) {
      const pts = points.map(v.to),
        a = points.at(-1);
      let extra = "";
      if (hover && points.length === 2 && mode === "dim") {
        extra = R.draw(dimAt(points[0], points[1], hover), v);
        message = "点击确定尺寸线位置";
      } else {
        if (hover) pts.push(v.to(hover));
        if (hover && mode === "sheet" && dist(hover, a) > 0) {
          const b = {
            kind: "sheet",
            x: 0,
            y: 0,
            mat: "metal",
            angle: 0,
            t: defaults.sheet.t,
            pts: [...points, hover],
          };
          extra = R.draw(b, v, true);
        }
        extra += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" stroke="#087f90" fill="${mode === "poly" ? "#94d9c75a" : "none"}" stroke-width="1.6" stroke-dasharray="5 3"/>`;
        if (hover) metric = "长度 " + Number(dist(a, hover).toFixed(2)) + " mm";
        if (mode === "note") message = "点击确定说明框位置";
        if (mode === "dim") message = "点选第二个测量点";
      }
      html += `<g pointer-events="none">${extra}${points.map((p) => R.point(v.to(p), 4, "#00796d")).join("")}</g>`;
    }
    if (hover && mode !== "select" && mode !== "pan" && !action) {
      const p = v.to(hover);
      html += `<path pointer-events="none" stroke="#138678" d="M${p[0] - 9} ${p[1]}h18M${p[0]} ${p[1] - 9}v18"/>`;
    }
    if (snapped) {
      const [x, y] = v.to(snapped);
      html += `<rect pointer-events="none" x="${x - 5}" y="${y - 5}" width="10" height="10" stroke="#0270c0" stroke-width="2" fill="#ffffff99"/>`;
    }
    paper.innerHTML = html;
    paper.style.cursor =
      action?.kind === "pan"
        ? "grabbing"
        : space || mode === "pan"
          ? "grab"
          : mode === "select"
            ? "default"
            : "crosshair";
    $("empty").hidden = doc.items.length > 0 || !!action || points.length > 0 || mode !== "select";
    $("metric").textContent = metric;
    $("hint").textContent = message;
    $("zoom").textContent = Number((view.k * 25).toFixed(1)) + "%";
    $("finishPath").hidden = !["sheet", "poly"].includes(mode) || !points.length;
    $("backPath").hidden = !points.length;
    $("cancel").hidden = mode === "select";
  }
  function download(blob, ext) {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = (doc.title.replace(/[\\/:*?"<>|]/g, "_") || "草图") + "." + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function png(result) {
    const url = URL.createObjectURL(new Blob([result.svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = Math.ceil(result.W * 2);
      c.height = Math.ceil(result.H * 2);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((resolve, reject) =>
        c.toBlob((blob) => (blob ? resolve(blob) : reject(Error("无法生成图片"))), "image/png"),
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function deliver(what) {
    if (busy) return;
    if (action || points.length) return tip("请先结束当前绘制，或按 Esc 取消");
    if (!doc.items.length) return tip("请先绘制至少一个截面");
    busy = true;
    $("output").open = false;
    try {
      const data = G.check(copy(doc)),
        json = JSON.stringify(data, null, 2);
      if (new Blob([json]).size > 6000000) throw Error("草图超过 6 MB，请分图保存");
      const result = R.output(data);
      if (what === "svg") return download(new Blob([result.svg], { type: "image/svg+xml" }), "svg");
      const image = what === "json" ? null : await png(result);
      if (what === "png") return download(image, "png");
      if (what === "done" && desktop) {
        const response = await desktop.finish(data, await image.arrayBuffer());
        if (!response.ok) throw Error(response.message);
        dirty = false;
        desktop.dirty(false);
        $("status").textContent = "已完成";
        return;
      }
      download(new Blob([json], { type: "application/json" }), "section.json");
      if (image) download(image, "png");
      dirty = false;
      desktop?.dirty(false);
      $("status").textContent = image ? "已请求下载 JSON 和 PNG" : "已下载可编辑 JSON";
      if (image) tip("已生成 JSON 与 PNG。若浏览器限制多文件下载，可从「导出」单独保存图片。");
    } catch (e) {
      tip(e.message);
    } finally {
      busy = false;
    }
  }
  function replace(next) {
    if (!dirty || !doc.items.length) return setDoc(next, true);
    $("confirmTitle").textContent = "替换当前草图？";
    $("confirmMessage").textContent = "当前修改只在本地暂存。需要留存时请先取消并保存草图。";
    const dlg = $("confirmBox");
    dlg.returnValue = "cancel";
    dlg.onclose = () => {
      if (dlg.returnValue === "ok") setDoc(next, true);
    };
    dlg.showModal();
  }
  $("toolList").innerHTML = tools
    .map(([key, title, keycap]) =>
      !title
        ? `<h4>${key}</h4>`
        : `<button class="row" data-tool="${key}" title="${title} · ${keycap}">${R.toolIcon(key)}${title}<small>${keycap}</small></button>`,
    )
    .join("");
  $("toolList").onclick = (e) => {
    const b = e.target.closest("[data-tool]");
    if (b) choose(b.dataset.tool);
  };
  $("props").onclick = (e) => {
    const action = e.target.dataset.action;
    if (action) doAction(action);
  };
  $("list").onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (b) choose("select", b.dataset.id);
  };
  $("undo").onclick = () => history(true);
  $("redo").onclick = () => history(false);
  $("fit").onclick = fit;
  $("minus").onclick = () => changeView(view.k / 1.25);
  $("plus").onclick = () => changeView(view.k * 1.25);
  $("zoom").onclick = () => changeView(4);
  $("grid").onclick = () => {
    $("grid").setAttribute("aria-pressed", (grid = !grid));
    render();
  };
  $("snap").onclick = () => {
    $("snap").setAttribute("aria-pressed", (snap = !snap));
    render();
  };
  $("step").onchange = render;
  $("backPath").onclick = () => {
    points.pop();
    render();
  };
  $("finishPath").onclick = finishPath;
  $("cancel").onclick = abort;
  $("new").onclick = () => replace(blank());
  $("demo").onclick = () => replace(baseDoc || G.sample());
  $("open").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const f = $("file").files[0];
    if (!f) return;
    try {
      if (f.size > 6000000) throw Error("草图超过 6 MB");
      replace(G.check(JSON.parse((await f.text()).replace(/^\uFEFF/, ""))));
    } catch (e) {
      tip(e.message);
    } finally {
      $("file").value = "";
    }
  };
  $("save").onclick = () => deliver("json");
  $("done").onclick = () => deliver("done");
  $("svg").onclick = () => deliver("svg");
  $("png").onclick = () => deliver("png");
  $("title").onchange = () =>
    mutate(() => {
      doc.title = $("title").value.trim() || "未命名剖面";
    });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("details")) $("output").open = false;
  });
  window.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.isComposing) return;
    const key = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && key === "s") {
      e.preventDefault();
      e.target.blur();
      deliver("json");
      return;
    }
    if (e.target.matches("input,textarea,select")) {
      if (key === "enter" && !e.target.matches("textarea")) {
        e.preventDefault();
        e.target.blur();
      }
      return;
    }
    if (key === "escape") {
      abort();
      return;
    }
    if (key === " ") {
      e.preventDefault();
      space = true;
      render();
      return;
    }
    if (action) return;
    if (ctrl) {
      if (["z", "y", "d"].includes(key)) {
        e.preventDefault();
        if (key === "d") clone();
        else history(key === "z" && !e.shiftKey);
      }
      return;
    }
    if (key === "enter") {
      e.preventDefault();
      finishPath();
      return;
    }
    if (key === "backspace" && points.length) {
      e.preventDefault();
      points.pop();
      render();
      return;
    }
    if (key === "delete" || key === "backspace") {
      e.preventDefault();
      doAction("del");
      return;
    }
    if (key === "f") return fit();
    if (key === "r") return doAction("rotate");
    const move = { arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] }[key];
    if (move && active()) {
      e.preventDefault();
      const d = mul(move, e.altKey ? 0.1 : e.shiftKey ? 10 * getStep() : getStep());
      mutate(() => {
        const o = active();
        o.x = round(o.x + d[0]);
        o.y = round(o.y + d[1]);
      });
      return;
    }
    const t = tools.find((t) => t[2]?.toLowerCase() === key);
    if (t) choose(t[0]);
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === " ") {
      space = false;
      render();
    }
  });
  window.addEventListener("blur", () => {
    space = false;
  });
  new ResizeObserver(() => {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    view = R.view(w, h, view.k, view.x + (w - view.w) / 2, view.y + (h - view.h) / 2);
    render();
  }).observe(stage);
  async function start() {
    let init = null;
    if (desktop) {
      const cfg = await desktop.init();
      if (cfg.prompt) {
        $("request").textContent = cfg.prompt;
        $("request").hidden = false;
      }
      if (cfg.input) baseDoc = G.check(cfg.input);
      draftKey += "." + cfg.project;
      init = baseDoc || blank();
      $("model").hidden = false;
      $("model").onclick = () => desktop.model();
      $("done").title = "写入 PNG 和 JSON 到 " + cfg.directory;
    } else {
      const seed = document.documentElement.dataset.seed;
      if (seed) {
        baseDoc = G.check(
          JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(seed), (s) => s.charCodeAt(0)))),
        );
        init = baseDoc;
      }
    }
    if (!baseDoc) {
      try {
        const stored = localStorage.getItem(draftKey);
        if (stored) init = G.check(JSON.parse(stored));
      } catch {
        tip("暂存草图无法读取，请打开已保存的 JSON 文件");
      }
    }
    if (baseDoc) $("demo").textContent = "还原示例";
    setDoc(init || G.sample());
  }
  start().catch((err) => {
    setDoc(blank());
    tip(err.message);
  });
})();
