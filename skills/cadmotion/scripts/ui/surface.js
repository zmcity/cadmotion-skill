import * as T from "./three.js";
import { graphic } from "./decals.js";

export const library = await fetch("/materials.json").then((r) => r.json());
const defaults = {
  texture: "smooth",
  roughness: 0.48,
  metalness: 0,
  opacity: 1,
  transmission: 0.9,
  ior: 1.5,
  optics: "solid",
  clearcoat: 0,
  scale: 1,
  rotation: 0,
  thickness: 2,
};
export function appearance(p, style) {
  const preset = library.materials[style?.material?.id]?.appearance || {};
  return {
    ...defaults,
    ...preset,
    color: p.explicit_color ? p.rawColor : preset.color || p.rawColor,
    ...style?.appearance,
  };
}

// A procedural studio environment gives polished metal and glass real reflections offline.
let lighting;
function studio() {
  if (lighting) return lighting;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d"),
    g = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [t, col] of [
    [0, "#e5eff8"],
    [0.38, "#8596a8"],
    [0.49, "#34465b"],
    [0.51, "#9baab9"],
    [1, "#e8eef5"],
  ])
    g.addColorStop(t, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  for (const [x, y, w, h] of [
    [8, 46, 70, 68],
    [104, 65, 16, 160],
    [175, 55, 96, 60],
    [351, 43, 24, 148],
    [411, 29, 73, 68],
  ]) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, w, h);
  }
  lighting = new T.CanvasTexture(c);
  lighting.colorSpace = T.SRGBColorSpace;
  lighting.mapping = T.EquirectangularReflectionMapping;
  return lighting;
}
const patterns = {
  brushed: "float cmGrain = cmNoise(vec3(q.x*.25,q.y*23.,q.z*21.))*.22;",
  machined: "float cmGrain=.10*sin(length(q.xy)*38.+q.z*9.) + .032*cmNoise(q*23.);",
  satin: "float cmGrain=.1*cmNoise(q*11.);",
  grain: "float cmGrain=.27*cmNoise(q*4.)+.09*cmNoise(q*28.);",
  fdm: "float cmGrain=.09*sin(6.283185*(abs(vCmN.z)>.88 ? q.x*.4+q.y*.4 : q.z));",
  fiber: "float cmGrain=.23*cmNoise(q*vec3(4.,24.,10.))+.11*cmNoise(q*32.);",
  weave: "float cmGrain=.075*sin(q.x*19.)*sin(q.y*19.)+.045*sin(q.z*40.);",
};
function finish(mat, look) {
  const pattern = patterns[look.texture];
  if (!pattern) return;
  mat.customProgramCacheKey = () => "cadmotion-" + look.texture;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.cmPitch = { value: look.scale };
    shader.uniforms.cmAngle = { value: (look.rotation * Math.PI) / 180 };
    const vary = "varying vec3 vCmP; varying vec3 vCmN;\n";
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vCmP=position; vCmN=normal;",
      );
    shader.fragmentShader =
      vary +
      "uniform float cmPitch; uniform float cmAngle; float cmNoise(vec3 p){p=fract(floor(p)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z)-.5;}\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          [
            "#include <map_fragment>",
            "vec3 q=vCmP/cmPitch; float cs=cos(cmAngle); float sn=sin(cmAngle);q.xy=mat2(cs,sn,-sn,cs)*q.xy;",
            pattern,
            "cmGrain*=1.0-smoothstep(.65,2.,length(fwidth(q)));diffuseColor.rgb*=1.+cmGrain;",
          ].join("\n"),
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+cmGrain,.03,1.);",
        );
  };
}
export function surface(p, style) {
  const look = appearance(p, style);
  const physical = !!style && (style.material || Object.keys(style.appearance || {}).length);
  if (!physical)
    return new T.MeshStandardMaterial({
      color: p.rawColor,
      roughness: 0.58,
      metalness: 0.08,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
  const transmit = look.optics !== "solid";
  const mat = new T.MeshPhysicalMaterial({
    color: look.color,
    roughness: look.optics === "frosted" ? Math.max(0.48, look.roughness) : look.roughness,
    metalness: transmit ? 0 : look.metalness,
    clearcoat: look.clearcoat,
    ior: look.ior,
    opacity: look.opacity,
    transparent: look.opacity < 1,
    depthWrite: look.opacity >= 1,
    transmission: transmit ? look.transmission : 0,
    thickness: look.thickness,
    attenuationColor: look.optics === "tinted" ? look.color : "#ffffff",
    attenuationDistance: look.optics === "tinted" ? Math.max(look.thickness, 0.1) : Infinity,
    envMap: studio(),
    envMapIntensity: look.metalness > 0.5 ? 1.16 : 0.52,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  finish(mat, look);
  return mat;
}
export function removeGraphics(p) {
  p.graphicTicket = (p.graphicTicket || 0) + 1;
  for (const mesh of p.graphics || []) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.map.dispose();
    mesh.material.dispose();
  }
  p.graphics = [];
}
export async function applyStyle(p, style, redraw) {
  if (!p.mesh.isMesh) return;
  const old = p.mesh.material;
  const look = appearance(p, style);
  const mat = surface(p, style);
  mat.clippingPlanes = old.clippingPlanes;
  p.mesh.material = mat;
  old.dispose();
  p.color = look.color;
  p.cap?.material.color.set(look.color);
  p.displayStyle = style;
  const layers = style?.layers || [];
  const key = JSON.stringify(layers);
  if (p.graphicKey === key) return p.pendingGraphics;
  removeGraphics(p);
  p.graphicKey = key;
  const ticket = p.graphicTicket;
  p.pendingGraphics = Promise.all(
    layers.map(async (layer, i) => {
      if (layer.hidden) return;
      const obj = await graphic(p, layer, i);
      if (ticket !== p.graphicTicket) {
        obj.geometry.dispose();
        obj.material.map.dispose();
        obj.material.dispose();
        return;
      }
      obj.material.clippingPlanes = p.mesh.material.clippingPlanes;
      p.node.add(obj);
      p.graphics.push(obj);
      redraw?.();
    }),
  );
  return p.pendingGraphics;
}
export async function exportGLB(parts) {
  const root = new T.Group();
  root.name = "CadMotion";
  root.scale.setScalar(0.001);
  root.rotation.x = -Math.PI / 2;
  for (const p of parts) {
    if (!p.visible || !p.mesh.isMesh) continue;
    await p.pendingGraphics;
    const item = new T.Group();
    item.name = p.name;
    item.matrixAutoUpdate = false;
    item.matrix.copy(p.node.matrix);
    item.userData = {
      material: p.displayStyle?.material || null,
      appearance: appearance(p, p.displayStyle),
    };
    const solid = p.mesh.clone();
    solid.name = p.name;
    solid.material = p.mesh.material.clone();
    solid.material.color.set(p.color);
    solid.material.emissive?.set(0);
    solid.material.envMap = null;
    item.add(solid);
    for (const obj of p.graphics || []) item.add(obj.clone());
    root.add(item);
  }
  if (!root.children.length) throw Error("没有可导出的可见网格");
  const data = await new T.GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
  return new Blob([data], { type: "model/gltf-binary" });
}
