// Only the user-initiated review action writes an image. No clipboard read or file fallback.
function encode(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.size) resolve(blob);
      else reject(Error("无法生成 PNG，请缩小窗口再试"));
    }, "image/png");
  });
}

async function writeImage(data) {
  if (window.cmReview) {
    const image = await data;
    await window.cmReview.copyPng(await image.arrayBuffer());
    return;
  }
  if (!window.isSecureContext || !navigator.clipboard?.write || !window.ClipboardItem)
    throw Error("此页面不支持直接复制图片");
  // Start write() in the click task, before awaiting rendering, encoding or permission queries.
  return navigator.clipboard.write([new ClipboardItem({ "image/png": data })]);
}

export function createCapture(note) {
  const button = document.getElementById("capture");
  const dialog = document.getElementById("copyDialog");
  const preview = document.getElementById("copyPreview");
  const retry = document.getElementById("copyRetry");
  const reason = document.getElementById("copyReason");
  let busy = false,
    pending = null;

  function message(error) {
    if (window.cmReview) return "系统剪贴板可能正被占用。请稍后点击「重新复制」。";
    const advice = "也可直接右键下图，选择「复制图片」。";
    if (!window.isSecureContext) return "请使用 CadMotion 启动时给出的本机地址打开预览。" + advice;
    if (!navigator.clipboard?.write || !window.ClipboardItem)
      return "浏览器不支持直接写入图片。请右键下图，选择「复制图片」。";
    if (!document.hasFocus()) return "请切回这个标签页，再点击「重新复制」。" + advice;
    if (error.name === "NotAllowedError" || error.name === "SecurityError")
      return "浏览器未允许写入剪贴板。可在当前站点设置中允许剪贴板写入，再点「重新复制」。" + advice;
    return "未能写入剪贴板，请点击「重新复制」。" + advice;
  }
  function clear() {
    if (pending) URL.revokeObjectURL(pending.url);
    preview.removeAttribute("src");
    pending = null;
  }
  function success(summary) {
    note("截图已复制到剪贴板 · " + summary + " · 可直接粘贴");
  }
  dialog.addEventListener("close", clear);
  retry.onclick = async () => {
    if (!pending || retry.disabled) return;
    const current = pending;
    retry.disabled = true;
    try {
      // Reuse the exact captured frame and a fresh click. Some browsers accept only a resolved Blob.
      await writeImage(current.blob);
      if (pending === current) dialog.close();
      success(current.summary);
    } catch (error) {
      if (pending === current) reason.textContent = message(error);
    } finally {
      retry.disabled = false;
    }
  };

  async function copy(render, count) {
    if (busy || dialog.open) return;
    busy = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    let summary;
    const png = Promise.resolve().then(() => {
      const canvas = render();
      summary = canvas.width + " × " + canvas.height + " · " + count + " 条批注";
      return encode(canvas);
    });
    try {
      const [write, encoded] = await Promise.allSettled([writeImage(png), png]);
      if (encoded.status === "rejected") {
        note("截图失败 · " + encoded.reason.message);
      } else if (write.status === "fulfilled") {
        success(summary);
      } else {
        const blob = encoded.value;
        pending = { blob, summary, url: URL.createObjectURL(blob) };
        preview.src = pending.url;
        reason.textContent = message(write.reason);
        dialog.showModal();
      }
    } finally {
      busy = false;
      button.removeAttribute("aria-busy");
    }
  }
  return {
    copy,
    get busy() {
      return busy;
    },
  };
}
