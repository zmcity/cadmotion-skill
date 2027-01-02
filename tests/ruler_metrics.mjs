// Node 22+ uses the same offline vector math as the preview.
import assert from "node:assert/strict";
import { Matrix4, BufferGeometry, BufferAttribute } from "../skills/cadmotion/scripts/ui/three.js";
import { featureMetric } from "../skills/cadmotion/scripts/ui/ruler.js";

const matrix = new Matrix4();
const geo = new BufferGeometry();
geo.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 3, 0, 0, 3, 4, 0]), 3));
geo.setIndex([0, 1, 2]);
const part = { node: { matrix }, geo };
const metric = (kind, data, index = 0) => featureMetric({ part, ref: { kind, index }, ...data });
const normal = [0, 0, 1];
const edge = { kind: "CIRCLE", normal, diameter_mm: 8, closed: true };
const face = { kind: "CYLINDER", normal, area_mm2: 64 * Math.PI, diameter_mm: 8, first: 0, count: 1 };
matrix.makeRotationX(0.35).setPosition(30, 10, -40);
assert.equal(metric("center", { edge }), "直径 Ø8.000 mm");
assert.equal(metric("face", { face }), "面积 201.062 mm²\n直径 Ø8.000 mm");
assert.equal(
  metric("mid", { edge: { ...edge, closed: false, length_mm: Math.PI * 2 } }),
  "直径 Ø8.000 mm\n弧长 6.283 mm",
);
assert.equal(metric("triangle", { face }), "面积 ≈ 6.000 mm²");
assert.equal(metric("segment", {}, 2), "长度 ≈ 5.000 mm");
matrix.makeScale(2, 2, 3);
assert.equal(metric("face", { face }), "面积 1206.372 mm²\n直径 Ø16.000 mm");
matrix.makeScale(2, 3, 4);
assert.equal(metric("edge", { edge }), "长轴 24.000 mm\n短轴 16.000 mm");
assert.equal(metric("face", { face: { kind: "PLANE", normal, area_mm2: 16 } }), "面积 96.000 mm²");
assert.equal(
  metric("edge", {
    edge: {
      kind: "LINE",
      points: [
        [0, 0, 0],
        [0, 0, 4],
      ],
    },
  }),
  "长度 16.000 mm",
);
assert.equal(metric("meshMid", {}, 1), "长度 ≈ 12.000 mm");
assert.equal(metric("face", { face: { kind: "OTHER", first: 0, count: 1 } }), "面积 ≈ 36.000 mm²");
console.log("PASS rotated, scaled, cylindrical, arc and mesh readouts");
