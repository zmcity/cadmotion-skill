import * as T from "./three.js";

const V = T.Vector3;
const directions = {
  "+X": [1, 0, 0],
  "-X": [-1, 0, 0],
  "+Y": [0, 1, 0],
  "-Y": [0, -1, 0],
  "+Z": [0, 0, 1],
  "-Z": [0, 0, -1],
};
function frame(part, layer) {
  const face = layer.face || "+Z";
  const n = new V().fromArray(face === "picked" ? layer.normal : directions[face]);
  const origin =
    face === "picked" ? new V().fromArray(layer.origin) : part.geo.boundingBox.getCenter(new V());
  if (face !== "picked")
    origin.addScaledVector(
      n,
      part.geo.boundingBox.getSize(new V()).getComponent("XYZ".indexOf(face[1])) / 2,
    );
  const u = (Math.abs(n.z) > 0.999 ? new V(0, 1, 0) : new V(0, 0, 1)).cross(n).normalize();
  const v = n.clone().cross(u);
  origin.addScaledVector(u, layer.x || 0).addScaledVector(v, layer.y || 0);
  u.applyAxisAngle(n, ((layer.angle || 0) * Math.PI) / 180);
  v.crossVectors(n, u);
  return { origin, u, v, n };
}
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
export async function localImage(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error("请选择 PNG、JPEG 或 WebP");
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height));
    const c = canvas(
      Math.max(1, Math.round(bitmap.width * ratio)),
      Math.max(1, Math.round(bitmap.height * ratio)),
    );
    c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
    return { image: c.toDataURL("image/png"), ratio: bitmap.width / bitmap.height };
  } finally {
    bitmap.close();
  }
}
export async function artwork(layer, maxSize = 1024) {
  const scale = maxSize / Math.max(layer.width, layer.height);
  const w = Math.max(2, Math.round(layer.width * scale)),
    h = Math.max(2, Math.round(layer.height * scale));
  const c = canvas(w, h),
    ctx = c.getContext("2d");
  if (layer.mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  if (layer.kind === "image") {
    if (!layer.image?.startsWith("data:image/png;base64,")) throw Error("需要一张本地图片");
    const img = new Image();
    img.src = layer.image;
    await img.decode();
    ctx.drawImage(img, 0, 0, w, h);
  } else {
    const lines = layer.text.split("\n");
    ctx.font = (layer.bold ? "700 " : "500 ") + '100px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.textBaseline = "middle";
    const lengths = lines.map((l) => Array.from(l).reduce((x, ch) => x + ctx.measureText(ch).width, 0));
    const zoom = Math.min((w * 0.97) / Math.max(1, ...lengths), (h * 0.93) / (lines.length * 116));
    ctx.scale(zoom, zoom);
    let offset = 0;
    lines.forEach((line, i) => {
      let x = (w / zoom - lengths[i]) / 2;
      for (const ch of line) {
        ctx.fillStyle = layer.colors?.[offset++] || layer.color || "#ffffff";
        ctx.fillText(ch, x, h / (2 * zoom) + (i - (lines.length - 1) / 2) * 116);
        x += ctx.measureText(ch).width;
      }
      offset++;
    });
  }
  return c;
}

// Rasterize the actual coplanar triangles in local millimetres, including cutouts.
// Filling them in one path avoids hairlines where adjacent triangles meet.
function trim(part, frame, layer, c) {
  const { origin, n, u, v } = frame,
    { position } = part.geo.attributes,
    index = part.geo.index;
  if (!index) throw Error("图文需要实体或网格平面");
  const tol = Math.max(0.00001, part.geo.boundingBox.getSize(new V()).length() * 1e-6);
  const mask = canvas(c.width, c.height),
    ctx = mask.getContext("2d");
  const points = [new V(), new V(), new V()];
  const a = new V(),
    b = new V();
  let faces = 0;
  ctx.beginPath();
  for (let i = 0; i < index.count; i += 3) {
    let onPlane = true;
    for (let j = 0; j < 3; j++) {
      const p = points[j].fromBufferAttribute(position, index.getX(i + j)).sub(origin);
      if (Math.abs(p.dot(n)) > tol) {
        onPlane = false;
        break;
      }
    }
    if (
      !onPlane ||
      a.subVectors(points[1], points[0]).cross(b.subVectors(points[2], points[0])).dot(n) <= 0
    )
      continue;
    faces++;
    for (let j = 0; j < 3; j++) {
      const p = points[j],
        x = c.width * (0.5 + p.dot(u) / layer.width),
        y = c.height * (0.5 - p.dot(v) / layer.height);
      if (j) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  if (!faces) throw Error("找不到对应平面，请重新点选平面或更改方向");
  ctx.fill();
  const art = c.getContext("2d");
  art.setTransform(1, 0, 0, 1, 0, 0);
  art.globalCompositeOperation = "destination-in";
  art.drawImage(mask, 0, 0);
  art.globalCompositeOperation = "source-over";
}

// A zero-height decal is a coplanar alpha mask. Raised ink has real top, bottom
// and contour walls (also around holes). The normal coordinate is always in mm.
function relief(c, layer, basis) {
  const { origin, n, u, v } = basis,
    t = layer.thickness || 0,
    pos = [],
    uv = [],
    idx = [];
  const factor = Math.min(1, 448 / Math.max(c.width, c.height));
  const w = Math.max(1, Math.round(c.width * factor)),
    h = Math.max(1, Math.round(c.height * factor));
  const pixels = canvas(w, h).getContext("2d", { willReadFrequently: true });
  pixels.drawImage(c, 0, 0, w, h);
  const rgba = pixels.getImageData(0, 0, w, h).data;
  const inside = (x, y) => x >= 0 && x < w && y >= 0 && y < h && rgba[4 * (y * w + x) + 3] >= 32;
  function vertex(x, y, z, tx = x, ty = y) {
    const a = (x / w - 0.5) * layer.width,
      b = (0.5 - y / h) * layer.height;
    pos.push(
      origin.x + a * u.x + b * v.x + z * n.x,
      origin.y + a * u.y + b * v.y + z * n.y,
      origin.z + a * u.z + b * v.z + z * n.z,
    );
    uv.push(tx / w, 1 - ty / h);
  }
  function quad() {
    const i = pos.length / 3;
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function cap(x, y, r, b, z, front) {
    quad();
    vertex(x, y, z);
    if (front) vertex(x, b, z);
    else vertex(r, y, z);
    vertex(r, b, z);
    if (front) vertex(r, y, z);
    else vertex(x, b, z);
  }
  if (!t) {
    if (!rgba.some((a, i) => i % 4 === 3 && a > 0)) throw Error("图文没有覆盖所选表面");
    cap(0, 0, w, h, 0, true);
  } else {
    const wall = (x, y, xx, yy, px, py) => {
      quad();
      vertex(x, y, 0, px, py);
      vertex(xx, yy, 0, px, py);
      vertex(xx, yy, t, px, py);
      vertex(x, y, t, px, py);
    };
    for (let y = 0; y < h; y++) {
      let start = -1;
      for (let x = 0; x <= w; x++) {
        if (!inside(x, y)) {
          if (start >= 0) {
            cap(start, y, x, y + 1, t, true);
            cap(start, y, x, y + 1, 0, false);
            start = -1;
          }
          continue;
        }
        if (start < 0) start = x;
        if (!inside(x - 1, y)) wall(x, y, x, y + 1, x + 0.5, y + 0.5);
        if (!inside(x + 1, y)) wall(x + 1, y + 1, x + 1, y, x + 0.5, y + 0.5);
        if (!inside(x, y - 1)) wall(x + 1, y, x, y, x + 0.5, y + 0.5);
        if (!inside(x, y + 1)) wall(x, y + 1, x + 1, y + 1, x + 0.5, y + 0.5);
      }
    }
    if (!pos.length) throw Error("图文没有覆盖所选表面");
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new T.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}
export async function graphic(part, layer, index) {
  const basis = frame(part, layer),
    c = await artwork(layer);
  trim(part, basis, layer, c);
  if (layer.uv && layer.white) {
    const ctx = c.getContext("2d"),
      im = ctx.getImageData(0, 0, c.width, c.height),
      a = im.data;
    for (let j = 0; j < a.length; j += 4)
      if (a[j + 3] > 15) {
        const k = a[j + 3] / 255;
        for (let i = 0; i < 3; i++) a[j + i] = a[j + i] * k + 255 * (1 - k);
        a[j + 3] = 255;
      }
    ctx.putImageData(im, 0, 0);
  }
  const geometry = relief(c, layer, basis);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  const settings = {
    map: texture,
    alphaTest: 0.06,
    side: T.DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: !!layer.thickness,
    polygonOffset: true,
    polygonOffsetUnits: -2 - index,
    polygonOffsetFactor: -1,
  };
  const material =
    layer.uv || layer.thickness
      ? new T.MeshPhysicalMaterial({
          ...settings,
          roughness: layer.gloss ? 0.2 : 0.64,
          clearcoat: layer.gloss ? 0.7 : 0.05,
        })
      : new T.MeshBasicMaterial(settings);
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 21000 + index;
  mesh.name = (layer.uv ? "UV · " : "") + (layer.kind === "image" ? "图片" : layer.text.substring(0, 32));
  mesh.userData = { layer: index, thickness_mm: layer.thickness || 0, uv_print: !!layer.uv };
  return mesh;
}
