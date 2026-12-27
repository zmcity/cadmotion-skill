const { contextBridge, ipcRenderer } = require("electron");

// Only a real click on a review copy control authorizes one image, including time to encode it.
if (process.isMainFrame) {
  let expires = 0;
  window.addEventListener(
    "click",
    (event) => {
      if (event.isTrusted && event.target.closest?.("#capture, #copyRetry")) {
        expires = performance.now() + 15000;
      }
    },
    true,
  );
  contextBridge.exposeInMainWorld(
    "cmReview",
    Object.freeze({
      copyPng: (data) => {
        if (!expires || performance.now() > expires) throw Error("请再次点击复制截图");
        expires = 0;
        return ipcRenderer.invoke("review:copy-png", data);
      },
    }),
  );
}
