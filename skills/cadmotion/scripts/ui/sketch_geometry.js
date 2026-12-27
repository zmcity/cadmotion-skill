// Millimetres throughout. World X points right and Y points up.
globalThis.SectionGeometry = (() => {
  const fmt = "cadmotion-section-v1";
  const materials = {
    timber: ["实木木方", "#e8b77d"],
    board: ["板材", "#f5d9a1"],
    metal: ["钣金", "#809bb5"],
    plastic: ["塑料件", "#8dd6c7"],
    hardware: ["五金件", "#e4a045"],
    guide: ["基准线", "#7295ad"],
    dim: ["尺寸", "#d04c38"],
    note: ["引线说明", "#355a70"],
  };
  const round = (n) => Math.round(n * 10000) / 10000;
  const xy = (x, y) => [round(x), round(y)];
  const add = (a, b) => xy(a[0] + b[0], a[1] + b[1]);
  const sub = (a, b) => xy(a[0] - b[0], a[1] - b[1]);
  const mul = (a, n) => xy(a[0] * n, a[1] * n);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mid = (a, b) => mul(add(a, b), 0.5);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const rot = ([x, y], angle) => {
    const r = (angle * Math.PI) / 180;
    return xy(x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r));
  };
  const world = (o, p) => add([o.x, o.y], rot(p, o.angle));
  const local = (o, p) => rot(sub(p, [o.x, o.y]), -o.angle);
  const geometry = (o) => o.kind !== "dim" && o.kind !== "note";
  function band(ps, t) {
    const ns = ps.slice(1).map((b, i) => {
      const a = ps[i],
        L = dist(a, b) || 1;
      return [(a[1] - b[1]) / L, (b[0] - a[0]) / L];
    });
    const edge = (k) =>
      ps.map((p, i) => {
        const a = ns[i - 1] || ns[i],
          b = ns[i] || a;
        const m = add(a, b);
        return add(p, mul(m, (k * t) / (2 * Math.max(0.125, 1 + a[0] * b[0] + a[1] * b[1]))));
      });
    return [...edge(1), ...edge(-1).reverse()];
  }
  function nodes(o) {
    if (o.kind === "rect")
      return [
        [0, 0],
        [o.w, 0],
        [o.w, o.h],
        [0, o.h],
      ].map((v) => world(o, v));
    if (o.kind === "pin") {
      const result = [];
      for (let i = 0; i < o.rows; i++) {
        const y = -i * o.pitch,
          r = o.d / 2;
        result.push(
          [0, y],
          [o.len, y],
          [0, y + r],
          [0, y - r],
          [o.len, y + r],
          [o.len, y - r],
          [-r, y],
          [r, y],
        );
      }
      return result.map((p) => world(o, p));
    }
    return o.pts.map((p) => world(o, p));
  }
  function outline(o) {
    if (o.kind === "sheet") return band(nodes(o), o.t);
    if (o.kind === "pin") {
      const r = o.d / 2,
        lo = o.style === "hole" ? -r : -o.d * 0.55,
        hi = o.style === "hole" ? r : o.len;
      return [
        [lo, r * 1.9],
        [hi, r * 1.9],
        [hi, -(o.rows - 1) * o.pitch - r * 1.9],
        [lo, -(o.rows - 1) * o.pitch - r * 1.9],
      ].map((p) => world(o, p));
    }
    return nodes(o);
  }
  function snaps(o) {
    const v = nodes(o),
      a = Object.create(null);
    v.forEach((p, i) => {
      if (o.kind !== "pin" || o.style !== "hole" || ![1, 4, 5].includes(i % 8)) a["v" + i] = p;
    });
    if (o.kind !== "pin") {
      const closed = o.kind === "rect" || o.kind === "poly";
      v.forEach((p, i) => {
        if (closed || i + 1 < v.length) a["m" + i] = mid(p, v[(i + 1) % v.length]);
      });
      if (o.kind === "rect") a.center = mid(v[0], v[2]);
      if (o.kind === "sheet") outline(o).forEach((p, i) => (a["s" + i] = p));
    }
    return a;
  }
  function sync(doc) {
    const features = new Map(doc.items.filter(geometry).map((o) => [o.id, snaps(o)]));
    for (const obj of doc.items.filter((o) => !geometry(o))) {
      for (const k of obj.kind === "dim" ? ["a", "b"] : ["a"]) {
        const p = obj[k];
        if (!p[2]) continue;
        const point = features.get(p[2])?.[p[3]];
        obj[k] = point ? [...point, p[2], p[3]] : p.slice(0, 2);
      }
      if (obj.kind === "dim") obj.value_mm = dimension(obj).value;
    }
    return doc;
  }
  function dimension(o) {
    const [a, b] = [o.a, o.b],
      v = sub(b, a),
      L = dist(a, b);
    const dir = o.axis === "x" ? [1, 0] : o.axis === "y" ? [0, 1] : L ? [v[0] / L, v[1] / L] : [1, 0];
    const n = [-dir[1], dir[0]];
    const project = (p) => add(p, mul(n, (o.x - p[0]) * n[0] + (o.y - p[1]) * n[1]));
    const p = project(a),
      q = project(b);
    return {
      p,
      q,
      value: round(o.axis === "x" ? Math.abs(v[0]) : o.axis === "y" ? Math.abs(v[1]) : L),
      dir,
      n,
    };
  }
  function bounds(items) {
    const pts = [];
    for (const o of items) {
      if (geometry(o)) pts.push(...outline(o));
      else if (o.kind === "note") pts.push(o.a, [o.x, o.y]);
      else {
        const { p, q } = dimension(o);
        pts.push(o.a, o.b, p, q);
      }
    }
    if (!pts.length) return [-80, -55, 80, 55];
    return pts.reduce(
      ([l, b, r, t], [x, y]) => [Math.min(l, x), Math.min(b, y), Math.max(r, x), Math.max(t, y)],
      [Infinity, Infinity, -Infinity, -Infinity],
    );
  }
  function check(data) {
    const ok = (v) => {
      if (!v) throw Error("请使用有效的 CadMotion 毫米草图 JSON");
    };
    const num = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6;
    const point = (p) => Array.isArray(p) && p.length === 2 && p.every(num);
    const label = (s) =>
      typeof s === "string" && s.length <= 360 && !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(s);
    const validId = (s) => typeof s === "string" && /^[a-zA-Z0-9_-]{1,60}$/.test(s);
    const anchor = (p) =>
      point(p) ||
      (Array.isArray(p) && p.length === 4 && num(p[0]) && num(p[1]) && validId(p[2]) && validId(p[3]));
    ok(
      data?.format === fmt &&
        data.unit === "mm" &&
        label(data.title) &&
        Array.isArray(data.items) &&
        data.items.length <= 1000,
    );
    const ids = new Set();
    for (const o of data.items) {
      ok(o && validId(o.id) && !ids.has(o.id) && num(o.x) && num(o.y) && label(o.name));
      ids.add(o.id);
      if (geometry(o)) ok(num(o.angle) && Object.hasOwn(materials, o.mat));
      if (o.kind === "rect")
        ok(
          ["board", "timber", "plastic", "metal"].includes(o.mat) &&
            num(o.w) &&
            num(o.h) &&
            o.w > 0 &&
            o.h > 0,
        );
      else if (["sheet", "poly", "guide"].includes(o.kind)) {
        ok(
          Array.isArray(o.pts) &&
            o.pts.length >= (o.kind === "poly" ? 3 : 2) &&
            o.pts.length <= 500 &&
            o.pts.every(point),
        );
        if (o.kind === "sheet") ok(num(o.t) && o.t > 0 && o.mat === "metal");
        if (o.kind === "poly") ok(["board", "timber", "plastic", "metal"].includes(o.mat));
        if (o.kind === "guide") ok(o.mat === "guide");
      } else if (o.kind === "pin")
        ok(
          o.mat === "hardware" &&
            ["pin", "bolt", "hole"].includes(o.style) &&
            [o.d, o.len, o.pitch].every((n) => num(n) && n > 0) &&
            [o.rows, o.qty].every((n) => Number.isInteger(n) && n >= 1 && n <= 64),
        );
      else if (o.kind === "dim") ok(anchor(o.a) && anchor(o.b) && ["x", "y", "aligned"].includes(o.axis));
      else if (o.kind === "note") ok(anchor(o.a) && ["left", "right"].includes(o.align));
      else ok(false);
    }
    return sync(data);
  }
  function sample() {
    return check({
      format: fmt,
      unit: "mm",
      title: "层板与托架 · 剖面示例",
      items: [
        {
          id: "post",
          kind: "rect",
          mat: "timber",
          name: "实木立柱",
          x: -36,
          y: -118,
          w: 36,
          h: 136,
          angle: 0,
        },
        { id: "shelf", kind: "rect", mat: "board", name: "层板", x: 0, y: 0, w: 164, h: 18, angle: 0 },
        {
          id: "support",
          kind: "sheet",
          mat: "metal",
          name: "折弯托架",
          x: 1,
          y: -89,
          t: 2,
          pts: [
            [0, 0],
            [0, 88],
            [108, 88],
          ],
          angle: 0,
        },
        {
          id: "stop",
          kind: "poly",
          mat: "plastic",
          name: "塑料挡块",
          x: 137,
          y: 18,
          pts: [
            [0, 0],
            [27, 0],
            [27, 23],
            [12, 23],
          ],
          angle: 0,
        },
        {
          id: "fastener",
          kind: "pin",
          mat: "hardware",
          name: "固定螺钉",
          x: 2,
          y: -66,
          d: 5,
          len: 28,
          pitch: 46,
          rows: 2,
          qty: 1,
          angle: 180,
          style: "bolt",
        },
        {
          id: "h",
          kind: "dim",
          axis: "y",
          name: "",
          x: 179,
          y: 9,
          a: [164, 0, "shelf", "v1"],
          b: [164, 18, "shelf", "v2"],
        },
        {
          id: "length",
          kind: "dim",
          axis: "x",
          name: "",
          x: 64,
          y: 56,
          a: [0, 18, "shelf", "v3"],
          b: [164, 18, "shelf", "v2"],
        },
        {
          id: "postwidth",
          kind: "dim",
          axis: "x",
          name: "",
          x: -18,
          y: -136,
          a: [-36, -118, "post", "v0"],
          b: [0, -118, "post", "v1"],
        },
        {
          id: "boardNote",
          kind: "note",
          name: "层板",
          x: 74,
          y: 35,
          a: [82, 18, "shelf", "m2"],
          align: "right",
        },
        {
          id: "postNote",
          kind: "note",
          name: "实木立柱",
          x: -53,
          y: -28,
          a: [-36, -50, "post", "m3"],
          align: "right",
        },
        {
          id: "note1",
          kind: "note",
          name: "折弯托架  t = 2 mm",
          x: 72,
          y: -38,
          a: [55, -1, "support", "m1"],
          align: "left",
        },
        {
          id: "note2",
          kind: "note",
          name: "塑料挡块",
          x: 187,
          y: 37,
          a: [164, 41, "stop", "v2"],
          align: "left",
        },
        {
          id: "note3",
          kind: "note",
          name: "螺钉 × 2",
          x: 36,
          y: -88,
          a: [2, -66, "fastener", "v0"],
          align: "left",
        },
      ],
    });
  }
  return {
    fmt,
    materials,
    round,
    xy,
    add,
    sub,
    mul,
    dist,
    mid,
    rot,
    clamp,
    world,
    local,
    geometry,
    nodes,
    outline,
    snaps,
    sync,
    dimension,
    bounds,
    check,
    sample,
  };
})();
