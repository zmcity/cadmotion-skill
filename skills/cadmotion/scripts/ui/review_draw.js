// Canvas coordinates stay in CSS pixels. The PNG and viewport share this layout.
export const palette = ["#D14B30", "#1167B2", "#08786B", "#7C45B5"];
export const labels = { note: "文字", pen: "画笔", arrow: "箭头" };
const font = '14px "Segoe UI", "Microsoft YaHei UI", sans-serif';
const clamp = (v, a, b) => Math.min(Math.max(a, v), Math.max(a, b));
const ink = "#162D44";
const cardSizes = new WeakMap();

function wrap(ctx, text, limit) {
  ctx.font = font;
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const ch of paragraph) {
      if (line && ctx.measureText(line + ch).width > limit) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
    lines.push(line);
  }
  return lines;
}

function badge(ctx, n, x, y, color) {
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "white";
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "bold " + (n >= 100 ? 10 : 12) + "px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(n, x, y + 0.6);
  ctx.textAlign = "left";
}

function stroke(ctx, pts, color, arrow) {
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  if (arrow) {
    const [[a, b], [x, y]] = pts,
      theta = Math.atan2(y - b, x - a);
    const size = Math.min(16, Math.hypot(x - a, y - b) * 0.4);
    for (const angle of [theta - 0.5, theta + 0.5]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x - size * Math.cos(angle), y - size * Math.sin(angle));
    }
  }
  ctx.strokeStyle = "#ffffffcf";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
}

export function trace(ctx, points, pen, color) {
  stroke(ctx, points, palette[color], pen === "arrow");
}

function intersects(r, b) {
  return r.x + r.w + 6 > b.x && b.x + b.w + 6 > r.x && r.y + r.h + 6 > b.y && b.y + b.h + 6 > r.y;
}

function place(ctx, mark, point, width, height, used, manual, top) {
  const limit = Math.max(54, Math.min(214, width - 76));
  let size = cardSizes.get(mark);
  if (!size || size.limit !== limit) {
    const lines = wrap(ctx, mark.text, limit);
    const w = Math.ceil(Math.max(...lines.map((t) => ctx.measureText(t).width), 36)) + 52;
    size = { lines, w, h: lines.length * 20 + 18, limit };
    cardSizes.set(mark, size);
  }
  const { lines, w, h } = size;
  const [px, py] = point,
    side = px < width / 2 ? -1 : 1;
  const box = (x, y) => ({
    x: clamp(x, 9, width - w - 9),
    y: clamp(y, top, height - h - 42),
    w,
    h,
    lines,
    point,
  });
  const [dx, dy] = mark.offset;
  if (dx || dy) {
    const rect = box(px + dx * width, py + dy * height);
    if (manual || !used.some((b) => intersects(rect, b))) return rect;
  }
  // Keep the anchor clear of the label, and take the nearest free row.
  for (const offset of [-1, 1, -2, 2, -3, 3, -4, 4, 0]) {
    for (const dir of [side, -side]) {
      const gap = Math.min(width * 0.11, 105);
      const rect = box(px + (dir < 0 ? -w - gap : gap), py - h / 2 + offset * (h + 18));
      if (
        !used.some((b) => intersects(rect, b)) &&
        !intersects(rect, { x: px - 9, y: py - 9, w: 18, h: 18 })
      )
        return rect;
    }
  }
  return box(px + (side < 0 ? -w - 60 : 60), py - h - 48);
}

function paintCard(ctx, b, n, color) {
  const { x, y, w, h, lines } = b;
  ctx.save();
  ctx.shadowColor = "#1531482b";
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fillStyle = "#fffffffa";
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#cad7e1";
  ctx.stroke();
  badge(ctx, n, x + 19, y + 19, color);
  ctx.fillStyle = ink;
  ctx.font = font;
  ctx.textBaseline = "middle";
  lines.forEach((t, i) => ctx.fillText(t, x + 38, y + 19 + i * 20));
}

// If a text card cannot fit the captured viewport, retain its numbered anchor and
// put the full comment below the image. Never silently clip or omit a comment.
export function layout(
  ctx,
  marks,
  project,
  width,
  height,
  { capture = false, drag = -1, reserved = [], focus = -1 } = {},
) {
  const boxes = [],
    extra = [],
    paths = [],
    pins = [];
  const top = 76;
  marks.forEach((mark, index) => {
    const { point, reason, stroke: projected } = project(mark);
    const color = palette[mark.color],
      n = index + 1;
    if (reason) {
      extra.push({ n, mark, reason });
      return;
    }
    const [x, y] = point;
    if (mark.kind !== "note") {
      const scale = Math.min(width, height);
      const pts = projected || mark.points.slice(1).map(([a, b]) => [x + a * scale, y + b * scale]);
      if (!projected) {
        if (mark.kind === "arrow") pts.push(point);
        else pts.unshift(point);
      }
      paths.push({ index, points: pts });
      if (focus === index) {
        ctx.save();
        ctx.shadowBlur = 7;
        ctx.shadowColor = "#006aaf";
      }
      stroke(ctx, pts, color, mark.kind === "arrow");
      if (focus === index) {
        ctx.restore();
        ctx.save();
        ctx.fillStyle = "white";
        ctx.strokeStyle = "#006aaf";
        ctx.lineWidth = 2;
        for (const q of [pts[0], pts.at(-1)]) {
          ctx.beginPath();
          ctx.arc(...q, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (capture && pts.some(([a, b]) => a < 0 || a > width || b < 0 || b > height))
        extra.push({ n, mark, reason: "笔迹超出视野" });
      if (!mark.text) return;
    }
    const b = place(ctx, mark, point, width, height, [...boxes, ...reserved], index === drag, top);
    const crowded =
      b.y + b.h > height - 8 || b.x + b.w > width - 4 || boxes.some((r) => intersects(b, r));
    if (crowded && index !== drag) {
      pins.push({ x, y, color, n, number: true });
      extra.push({ n, mark, reason: "详见批注" });
      return;
    }
    Object.assign(b, { index, color, n });
    boxes.push(b);
    const bx = clamp(x, b.x, b.x + b.w),
      by = clamp(y, b.y, b.y + b.h);
    paths.push({ index, points: [point, [bx, by]] });
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = "#ffffffdd";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    pins.push({ x, y, color, n });
  });
  for (const { x, y, color, n, number } of pins) {
    if (number) {
      badge(ctx, n, clamp(x, 13, width - 13), clamp(y, 13, height - 13), color);
      continue;
    }
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  for (const b of boxes) paintCard(ctx, b, b.n, b.color);
  const compact = pins
    .filter((p) => p.number)
    .map((p) => ({
      index: p.n - 1,
      x: clamp(p.x, 13, width - 13) - 12,
      y: clamp(p.y, 13, height - 13) - 12,
      w: 24,
      h: 24,
      compact: true,
    }));
  const allBoxes = [...boxes, ...compact];
  if (focus >= 0) {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#0075be";
    for (const b of allBoxes)
      if (b.index === focus) {
        ctx.beginPath();
        ctx.roundRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 10);
        ctx.stroke();
      }
    for (const p of pins)
      if (p.n === focus + 1) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    ctx.restore();
  }
  return { boxes: allBoxes, paths, extra };
}

function appendix(ctx, extra, width, measureOnly = false) {
  let y = 0;
  for (const row of extra) {
    const mark = row.mark;
    const title = (mark.part || "画板") + "  ·  " + row.reason;
    const lines = wrap(
      ctx,
      title + (mark.text ? "\n" + mark.text : " · " + labels[mark.kind]),
      width - 75,
    );
    const h = lines.length * 20 + 24 + (mark.kind === "note" ? 0 : 72);
    if (!measureOnly) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, y, width, h);
      ctx.fillStyle = "#d7e0e7";
      ctx.fillRect(0, y, width, 1);
      badge(ctx, row.n, 28, y + 22, palette[mark.color]);
      ctx.font = font;
      ctx.textBaseline = "middle";
      lines.forEach((t, i) => {
        ctx.fillStyle = i ? ink : "#486378";
        ctx.fillText(t, 50, y + 22 + 20 * i);
      });
      if (mark.kind !== "note") {
        // Hidden plane strokes still need a legible thumbnail, even when edge-on.
        const axes = [0, 1, 2]
          .map((i) => ({
            i,
            span: Math.max(...mark.points.map((p) => p[i])) - Math.min(...mark.points.map((p) => p[i])),
          }))
          .sort((a, b) => b.span - a.span);
        const [col, rowAxis] = axes
          .slice(0, 2)
          .map((a) => a.i)
          .sort();
        const pts = mark.points
          .slice(1)
          .map((p) =>
            mark.planeId
              ? [p[col] - mark.points[0][col], mark.points[0][rowAxis] - p[rowAxis]]
              : p.slice(0, 2),
          );
        if (mark.kind === "arrow") pts.push([0, 0]);
        else pts.unshift([0, 0]);
        const xs = pts.map((p) => p[0]),
          ys = pts.map((p) => p[1]),
          x = Math.min(...xs),
          v = Math.min(...ys);
        const ratio = Math.min(
          (width - 80) / Math.max(0.001, Math.max(...xs) - x),
          56 / Math.max(0.001, Math.max(...ys) - v),
        );
        trace(
          ctx,
          pts.map((p) => [52 + (p[0] - x) * ratio, y + h - 70 + (p[1] - v) * ratio]),
          mark.kind,
          mark.color,
        );
      }
    }
    y += h;
  }
  return y;
}

export function snapshot(view, marks, project) {
  const { renderer, camera, scene, viewport } = view;
  const w = viewport.clientWidth,
    h = viewport.clientHeight;
  if (!w || !h) throw Error("请先展开三维视图");
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  const reserved = view.ruler.reserved();
  const { extra } = layout(ctx, marks, project, w, h, { capture: true, reserved });
  const total = h + appendix(ctx, extra, w, true);
  const max = renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE);
  const ratio = Math.min(2, max / w, max / h, 16384 / total, Math.sqrt(32000000 / (w * total)));
  if (ratio < 0.75) throw Error("批注太多，无法生成清晰图片。请扩大窗口或缩短批注。");
  c.width = Math.ceil(w * ratio);
  c.height = Math.ceil(total * ratio);
  ctx.scale(ratio, ratio);
  const bg = ctx.createRadialGradient(w * 0.47, h * 0.4, 0, w * 0.47, h * 0.4, Math.hypot(w, h) * 0.48);
  bg.addColorStop(0, "#fcfdfd");
  bg.addColorStop(1, "#e8eff4");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, total);
  const previous = renderer.getPixelRatio();
  view.ruler.showHighlights(false);
  try {
    // Render and read in the same task; WebGL clears its drawing buffer after presentation.
    renderer.setPixelRatio(ratio);
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0, w, h);
  } finally {
    renderer.setPixelRatio(previous);
    view.ruler.showHighlights(true);
    view.invalidate();
  }
  view.ruler.paint(ctx, w, h, true);
  layout(ctx, marks, project, w, h, { capture: true, reserved });
  ctx.translate(0, h);
  appendix(ctx, extra, w);
  return c;
}
