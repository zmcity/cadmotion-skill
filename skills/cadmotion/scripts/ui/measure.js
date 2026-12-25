import { MeshBVH, BufferGeometry, BufferAttribute, Matrix4 } from "./three.js";
let pair;
onmessage = ({ data }) => {
  try {
    if (data.geometry)
      pair = data.geometry.map((g) => {
        let geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(g.v, 3));
        geo.setIndex(new BufferAttribute(g.t, 1));
        geo.boundsTree = new MeshBVH(geo);
        return geo;
      });
    const [a, b] = data.mats.map((q) => new Matrix4().fromArray(q));
    let hitA = {},
      hitB = {};
    pair[0].boundsTree.closestPointToGeometry(
      pair[1],
      a.clone().invert().multiply(b),
      hitA,
      hitB,
      0.000001,
    );
    hitA.point.applyMatrix4(a);
    hitB.point.applyMatrix4(b);
    postMessage({ gap: hitA.point.distanceTo(hitB.point), version: data.version });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
