window.SectionRender = (() => {
  const { materials, round, add, sub, mul, dist, mid, rot, geometry, nodes, outline, dimension, bounds } =
    SectionGeometry;
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c],
    );
  const ink = "#233e50",
    red = "#c84c38",
    blue = "#066fc4";
  const font = "Segoe UI, Microsoft YaHei UI, Microsoft YaHei, sans-serif";
  const measure = document.createElement("canvas").getContext("2d");
  function width(text, size = 14) {
    measure.font = "500 " + size + "px " + font;
    return Math.max(...text.split("\n").map((s) => measure.measureText(s).width));
  }
  const line = (a, b, style = "") => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" ${style}/>`;
  const point = (p, r, c) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${c}"/>`;
  const text = (p, t, c = ink, size = 14, anchor = "middle") =>
    `<text x="${p[0]}" y="${p[1]}" font-size="${size}" fill="${c}" stroke="none" text-anchor="${anchor}" dominant-baseline="central" font-weight="500">${esc(t)}</text>`;
  const poly = (pts, fill, attrs = "") =>
    `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${fill}" ${attrs}/>`;
  function defs() {
    return `<defs>
<pattern id="timber" width="32" height="26" patternUnits="userSpaceOnUse"><rect width="32" height="26" fill="#f7d5a4"/><path d="M-2 18C5 5 22 5 34 18M-2 25C9 13 23 13 34 25M-2 4Q16 -3 34 4" fill="none" stroke="#bf8245" opacity=".78" stroke-width="1"/></pattern>
<pattern id="board" width="20" height="12" patternUnits="userSpaceOnUse"><rect width="20" height="12" fill="#ffeecc"/><path d="M0 1H20M0 4H20M0 8H20M1 4L5 8M11 4l4 4" stroke="#c49754" stroke-width=".9" fill="none"/></pattern>
<pattern id="metal" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#bfd3e5"/><path d="M-2 2L2 -2M0 7L7 0M5 9L9 5" stroke="#527699" stroke-width="1.2"/></pattern>
<pattern id="plastic" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#c2eee1"/><path d="M0 0l10 10" stroke="#72b9a6" stroke-width="1"/></pattern></defs>`;
  }
  function toolIcon(key) {
    const shapes = {
      select: '<path d="M7 3l6 21 4-8 9-2Z" fill="#d9e8f0"/>',
      timber:
        '<rect x="5" y="2" width="22" height="22" fill="#f7d5a4"/><path d="M5 17Q16 2 27 17M5 23Q16 8 27 23M5 11Q16 -3 27 11" stroke="#b78040"/>',
      board:
        '<rect x="1" y="6" width="30" height="15" fill="#ffeecc"/><path d="M1 10H31M1 17H31M3 10l7 7m0-7 7 7m0-7 7 7" stroke="#b2884c"/>',
      sheet: '<path d="M3 3H8V18H25V8H30V23H3Z" fill="#b9cfe3"/>',
      plastic:
        '<rect x="2" y="4" width="28" height="19" rx="4" fill="#b6e6d8"/><path d="M8 5L25 22M2 9l13 13M18 5l12 12" stroke="#6fb29e"/>',
      poly: '<path d="M3 23L6 10L23 3L29 23Z" fill="#b6e6d8"/><path d="M6 10L23 3" stroke="#00796d" stroke-width="3"/>',
      pin: '<path d="M7 9H29v8H7Z M2 5H7V21H2Z" fill="#ffd893"/><path d="M0 13H32" stroke-dasharray="3 2"/>',
      bolt: '<path d="M8 9H29V17H8ZM2 4H8V22H2Z" fill="#ffd893"/><path d="M14 9l-3 8m8-8-3 8m8-8-3 8m8-8-3 8"/>',
      hole: '<circle cx="16" cy="13" r="9" fill="#fff"/><path d="M3 13H29M16 0V26" stroke-dasharray="4 2"/>',
      dim: '<path d="M3 4V22M29 4V22M3 13H29M8 10l-5 3 5 3m16-6 5 3-5 3" stroke="#cc4e37"/>',
      note: '<path d="M4 22L13 8H30M15 13H28M15 18H24"/><circle cx="4" cy="22" r="2" fill="#285d85"/>',
      guide: '<path d="M2 21L30 5" stroke-dasharray="4 3"/>',
      pan: '<path d="M3 13H29M16 1V25M12 5l4-4 4 4m-8 16 4 4 4-4M7 9l-4 4 4 4M25 9l4 4-4 4"/>',
    };
    return `<svg viewBox="0 0 32 26" fill="none" stroke="#31556b" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${shapes[key]}</svg>`;
  }
  function view(w, h, k, x, y) {
    return {
      w,
      h,
      k,
      x,
      y,
      to: ([a, b]) => [x + a * k, y - b * k],
      from: ([a, b]) => [(a - x) / k, (y - b) / k],
    };
  }
  function fit(doc, w, h, pad = 40) {
    const [l, b, r, t] = bounds(doc.items);
    let left = pad,
      right = pad;
    for (const o of doc.items) {
      if (o.kind === "note") {
        const extra = Math.min(width(o.name) + 32, w * 0.36);
        if (o.align === "right") left = Math.max(left, extra);
        else right = Math.max(right, extra);
      }
    }
    const k = Math.max(
      0.001,
      Math.min((w - left - right) / Math.max(r - l, 1), (h - 2 * pad) / Math.max(t - b, 1), 48),
    );
    return view(w, h, k, left + (w - left - right) / 2 - ((l + r) * k) / 2, h / 2 + ((t + b) * k) / 2);
  }
  function grid(v, step) {
    let size = v.k * step;
    while (size < 10) size *= size < 3 ? 5 : 2;
    const big = size * 5;
    return `<defs><pattern id="minor" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><path d="M0 ${size}V0H${size}" fill="none" stroke="#e4ebf1" stroke-width="1"/></pattern><pattern id="major" x="${v.x % big}" y="${v.y % big}" width="${big}" height="${big}" patternUnits="userSpaceOnUse"><rect width="100%" height="100%" fill="url(#minor)"/><path d="M0 ${big}V0H${big}" fill="none" stroke="#c8d7e1" stroke-width="1.25"/></pattern></defs><rect width="100%" height="100%" fill="url(#major)"/><path d="M${v.x} 0V${v.h}M0 ${v.y}H${v.w}" stroke="#aac6d1" stroke-width="1"/>`;
  }
  function draw(o, v, selected = false, exporting = false) {
    const { k, to } = v,
      [x, y] = to([o.x, o.y]),
      stroke = selected ? blue : ink;
    let body = "";
    if (o.kind === "pin") {
      const d = o.d * k,
        L = o.len * k;
      for (let j = 0; j < o.rows; j++) {
        let r = d / 2;
        let piece =
          o.style === "hole"
            ? `<circle r="${r}" fill="white"/>`
            : `<path fill="#ffda93" d="M0 ${-r}H${L - d * 0.18}L${L} ${-0.64 * r}V${r * 0.64}L${L - d * 0.18} ${r}H0Z"/><rect x="${-0.55 * d}" y="${-0.91 * d}" width="${0.55 * d}" height="${1.82 * d}" rx="${Math.min(2, d * 0.15)}" fill="#f7ae49"/>`;
        if (o.style === "bolt") {
          const pitch = Math.max(4, d * 0.32, L / 180);
          for (let j = L - pitch * 0.6; j > pitch * 0.7; j -= pitch)
            piece += line([j, -r], [j - pitch * 0.5, r], 'stroke="#996d2a" stroke-width="1"');
        }
        const end = o.style === "hole" ? r : L;
        piece += line(
          [-d - 3, 0],
          [end + 6, 0],
          'stroke="#82632b" stroke-width="1" stroke-dasharray="8 3 2 3"',
        );
        if (o.style === "hole")
          piece += line([0, -r - 6], [0, r + 6], 'stroke-width="1" stroke-dasharray="8 3 2 3"');
        body += `<g transform="translate(${x} ${y}) rotate(${-o.angle}) translate(0 ${j * o.pitch * k})">${piece}</g>`;
      }
    } else if (o.kind === "guide") {
      const [a, b] = nodes(o).map(to);
      body =
        line(a, b, 'stroke-dasharray="10 4 2 4" stroke="' + (selected ? blue : "#778fa4") + '"') +
        line(a, b, 'stroke="transparent" stroke-width="10"');
    } else if (geometry(o)) {
      const vertices = outline(o).map(to);
      const weight = o.kind === "sheet" ? Math.min(1.45, Math.max(0.45, k * o.t * 0.27)) : 1.55;
      body = poly(vertices, `url(#${o.mat})`, `stroke-width="${selected ? 2 : weight}"`);
      if (o.kind === "rect" && o.mat === "timber")
        body +=
          line(vertices[0], vertices[2], 'stroke="#916230" stroke-width="1"') +
          line(vertices[1], vertices[3], 'stroke="#916230" stroke-width="1"');
    } else if (o.kind === "dim") {
      const dd = dimension(o),
        p = to(dd.p),
        q = to(dd.q),
        a = to(o.a),
        b = to(o.b),
        cx = mid(p, q);
      const L = dist(p, q),
        u = L ? mul(sub(q, p), 1 / L) : [1, 0],
        color = selected ? blue : red;
      const label = (o.name ? o.name + " " : "") + Number(dd.value.toFixed(3));
      const tw = width(label) + 14,
        small = L < tw + 24;
      let deg = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg <= -90) deg += 180;
      const extension = (a, p) => {
        const D = dist(a, p),
          s = mul(sub(p, a), 1 / Math.max(0.01, D));
        return line(add(a, mul(s, Math.min(4, D * 0.3))), add(p, mul(s, 6)), 'stroke-width="1"');
      };
      const head = (p, d) => {
        const a = add(p, mul(u, 8 * d)),
          h = [-u[1] * 3, u[0] * 3];
        return poly([p, add(a, h), sub(a, h)], color, 'stroke="none"');
      };
      body =
        extension(a, p) +
        extension(b, q) +
        line(p, q) +
        line(p, q, 'stroke="transparent" stroke-width="12"') +
        head(p, small ? -1 : 1) +
        head(q, small ? 1 : -1);
      if (small) {
        body += line(sub(p, mul(u, 12)), add(q, mul(u, 12)));
      }
      const tx = small ? add(cx, rot([0, -15], deg)) : cx;
      body += `<g transform="translate(${tx.join(" ")}) rotate(${deg})"><rect x="${-tw / 2}" y="-10" width="${tw}" height="20" rx="4" fill="white" stroke="none"/>${text([0, 0], label, color, 14)}</g>`;
    } else {
      const a = to(o.a),
        side = o.align === "left" ? 1 : -1,
        lines = o.name.split("\n"),
        w = width(o.name) + 18,
        h = lines.length * 20 + 9;
      body = line(a, [x, y]) + point(a, 3.1, stroke) + line([x, y], [x + side * 8, y]);
      body += `<rect x="${x + (side > 0 ? 8 : -w - 8)}" y="${y - h / 2}" width="${w}" height="${h}" rx="4" fill="#ffffff" fill-opacity=".96" stroke="${selected ? blue : "#d0dde5"}" stroke-width="1"/>`;
      lines.forEach(
        (s, i) =>
          (body += text(
            [x + side * 17, y + (i - (lines.length - 1) / 2) * 20],
            s,
            stroke,
            14,
            side > 0 ? "start" : "end",
          )),
      );
    }
    const id = exporting ? "" : `data-item="${o.id}"`;
    return `<g ${id} stroke="${o.kind === "dim" && !selected ? red : stroke}" stroke-width="${selected ? 2 : 1.35}" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
  }
  function scene(doc, v, chosen = null, exporting = false) {
    const sorted = [...doc.items.filter(geometry), ...doc.items.filter((o) => !geometry(o))];
    return sorted.map((o) => draw(o, v, o.id === chosen, exporting)).join("");
  }
  function output(doc) {
    const [l, b, r, t] = bounds(doc.items);
    const ratio = (r - l) / Math.max(1, t - b);
    const W = ratio < 0.9 ? 970 : 1376,
      H = ratio < 0.9 ? 1190 : Math.max(780, Math.min(1140, 1010 / Math.max(0.85, ratio)));
    const begin = 88,
      end = 60,
      v = fit(doc, W - 80, H - begin - end, 64);
    const frame = view(W, H, v.k, v.x + 40, v.y + begin);
    const used = Object.keys(materials).filter((k) => doc.items.some((o) => o.mat === k) && k !== "guide");
    let tags = "",
      offset = 36;
    for (const key of used) {
      const title = materials[key][0];
      tags +=
        `<rect x="${offset}" y="${H - 37}" width="22" height="15" rx="2" stroke="#748796" fill="${key === "hardware" ? "#ffda93" : "url(#" + key + ")"}"/>` +
        text([offset + 30, H - 30], title, ink, 14, "start");
      offset += width(title) + 59;
    }
    const titleSize = Math.min(25, (25 * (W - 306)) / Math.max(1, width(doc.title, 25)));
    return {
      W,
      H,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}"><rect width="100%" height="100%" fill="#fff"/>${defs()}<rect x="36" y="27" width="5" height="28" fill="#00796d"/>${text([55, 41], doc.title, ink, titleSize, "start")}${text([W - 36, 41], "剖面草图    /    单位 mm", "#517184", 15, "end")}<path d="M36 78H${W - 36}M36 ${H - 58}H${W - 36}" stroke="#cedce5"/>${scene(doc, frame, null, true)}${tags}${text([W - 36, H - 30], "CadMotion   /   沟通示意", "#617d8f", 13, "end")}</svg>`,
    };
  }
  return { esc, width, defs, grid, toolIcon, view, fit, line, point, poly, text, scene, draw, output };
})();
