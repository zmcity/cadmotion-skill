const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "cmDesktop",
  Object.freeze({
    init: () => ipcRenderer.invoke("section:init"),
    dirty: (value) => ipcRenderer.send("section:dirty", !!value),
    finish: (design, png) => ipcRenderer.invoke("section:finish", design, png),
    model: () => ipcRenderer.invoke("section:model"),
  }),
);
