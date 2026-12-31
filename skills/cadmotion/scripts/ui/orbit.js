import { Quaternion, Vector3 } from "./three.js";

// Orthographic CAD navigation. Only preset views have a preferred world up.
export function createOrbit(camera, canvas, invalidate, onPick) {
  const target = new Vector3();
  const rotation = new Quaternion(),
    axis = new Vector3(),
    offset = new Vector3();
  const pointers = new Map();
  let action,
    dragged = false,
    ctrlKey = false;
  const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const threshold = 4;

  function update() {
    camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.updateMatrixWorld();
    invalidate();
  }

  function orient(direction, radius) {
    const dir = direction.clone().normalize();
    camera.position.copy(target).addScaledVector(dir, radius);
    // At either pole choose a nonparallel up vector that keeps +X to the right.
    if (Math.hypot(dir.x, dir.y) < 1e-10) camera.up.set(0, Math.sign(dir.z), 0);
    else camera.up.set(0, 0, 1);
    camera.lookAt(target);
    update();
  }

  function orbit(dx, dy) {
    const length = Math.hypot(dx, dy);
    if (!length) return;
    const radius = camera.position.distanceTo(target);
    // Post-multiply in camera space so the drag axes follow the view through both poles.
    axis.set(-dy, -dx, 0).normalize();
    rotation.setFromAxisAngle(axis, (2 * Math.PI * length) / Math.max(1, canvas.clientHeight));
    camera.quaternion.multiply(rotation).normalize();
    camera.position.set(0, 0, radius).applyQuaternion(camera.quaternion).add(target);
    update();
  }

  function pan(dx, dy) {
    const width = (camera.right - camera.left) / Math.max(1, canvas.clientWidth);
    const height = (camera.top - camera.bottom) / Math.max(1, canvas.clientHeight);
    offset
      .set(-dx * width, dy * height, 0)
      .multiplyScalar(1 / camera.zoom)
      .applyQuaternion(camera.quaternion);
    camera.position.add(offset);
    target.add(offset);
    update();
  }

  function zoom(factor) {
    camera.zoom = Math.min(150, Math.max(0.02, camera.zoom * factor));
    camera.updateProjectionMatrix();
    invalidate();
  }

  function dolly(delta) {
    zoom(Math.pow(0.95, delta * 0.01));
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  // Trackpads can send Ctrl+wheel without a physical key press.
  window.addEventListener("keydown", (e) => {
    if (e.key === "Control") ctrlKey = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === "Control") ctrlKey = false;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      dolly(e.deltaY * unit * (e.ctrlKey && !ctrlKey ? 10 : 1));
    },
    { passive: false },
  );

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button < 0 || e.button > 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    dragged = pointers.size > 1;
    const modified = e.ctrlKey || e.shiftKey || e.metaKey;
    const panning = (e.button === 2) !== modified;
    action = e.button === 1 ? "zoom" : panning ? "pan" : "orbit";
  });

  canvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || (!dragged && distance(e, prev) < threshold)) return;
    dragged = true;
    pointers.set(e.pointerId, e);
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p !== e);
      const before = distance(other, prev),
        after = distance(other, e);
      if (before && after) zoom(after / before);
      pan(dx / 2, dy / 2);
    } else if (pointers.size === 1) {
      if (action === "pan") pan(dx, dy);
      else if (action === "zoom") dolly(dy);
      else orbit(dx, dy);
    }
  });

  function end(e) {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.delete(e.pointerId);
    if (pointers.size === 1) action = "orbit";
    // A drag returning to its starting pixel must not pick a part or a ruler point.
    if (e.type !== "pointerup" || distance(e, prev) >= threshold) dragged = true;
    if (e.button === 0 && !dragged) onPick(e);
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(name, end);
  window.addEventListener("blur", () => {
    ctrlKey = false;
    pointers.clear();
    dragged = true;
  });
  return {
    target,
    orient,
    update,
    get dragged() {
      return dragged;
    },
  };
}
