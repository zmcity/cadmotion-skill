const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  session,
  shell,
  clipboard,
  ClipboardItem,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const cad = app.isPackaged
  ? path.join(__dirname, "scripts")
  : path.resolve(__dirname, "../skills/cadmotion/scripts");
const python = path.join(process.resourcesPath, "python", "python.exe");
const page = pathToFileURL(path.join(cad, "ui", "sketch.html")).href;
require(path.join(cad, "ui", "sketch_geometry.js"));
const quiet = process.env.CADMOTION_TEST_HIDDEN === "1";
let editor = null,
  modified = false,
  completed = false,
  closing = false,
  options = null,
  exitCode = 0;
const workers = new Set();
const previewURLs = new WeakMap();
const sources = new Set(
  Object.values(JSON.parse(fs.readFileSync(path.join(cad, "materials.json"), "utf8")).materials)
    .flatMap((record) => [record.source, record.comparison?.source, record.moisture_example?.source])
    .filter((url) => url?.startsWith("https://")),
);
app.setName("CadMotion");
app.setAppUserModelId("CadMotion.Desktop");
function parse(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === "--preview") {
      args.preview ??= [];
      while (argv[i + 1] && !argv[i + 1].startsWith("--")) args.preview.push(argv[++i]);
      continue;
    }
    if (["--output-dir", "--name", "--input", "--prompt"].includes(key)) {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) throw Error("缺少参数 " + key);
      args[key.slice(2)] = argv[++i];
    } else if (!key.startsWith("-") && key.endsWith(".json")) args.input = key;
  }
  const directory = path.resolve(args["output-dir"] || path.join(app.getPath("documents"), "CadMotion"));
  const name =
    args.name ||
    "section-" + new Date().toISOString().replace(/\D/g, "") + "-" + randomUUID().slice(0, 6);
  if (
    !/^[\p{L}\p{N}_. -]{1,112}$/u.test(name) ||
    /^[. ]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)
  )
    throw Error("请用简短的文件名，目录单独传入 --output-dir");
  let input = null;
  if (args.input) {
    const filename = path.resolve(args.input);
    if (fs.statSync(filename).size > 6000000) throw Error("草图超过 6 MB");
    input = SectionGeometry.check(JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, "")));
  }
  const paths = Object.fromEntries(
    ["png", "json", "result.json"].map((ext) => [ext, path.join(directory, name + "." + ext)]),
  );
  if (Object.values(paths).some((f) => fs.existsSync(f)))
    throw Error("目标文件已存在，请指定另一组 --name 或 --output-dir");
  return {
    directory,
    name,
    input,
    prompt: args.prompt || "",
    paths,
    job: !!args["output-dir"],
    preview: args.preview,
  };
}
function result(payload) {
  const data = JSON.stringify(payload, null, 2) + "\n";
  const dest = options.paths["result.json"];
  // Publish the completion signal only after closing both data files.
  const tmp = path.join(options.directory, ".cm-" + randomUUID() + ".tmp");
  fs.writeFileSync(tmp, data, { flag: "wx" });
  try {
    if (fs.existsSync(dest)) throw Error("任务已有结果");
    fs.renameSync(tmp, dest);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
  process.stdout.write(JSON.stringify(payload) + "\n");
}
function windowFor(preview = false) {
  const win = new BrowserWindow({
    title: "CadMotion",
    width: 1460,
    height: 940,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#f7fafc",
    show: false,
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, preview ? "review-preload.cjs" : "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.once("ready-to-show", () => {
    if (!quiet) {
      win.show();
      win.focus();
    }
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    const origin = previewURLs.get(win.webContents);
    if (origin && url === new URL("/sketch.html", origin).href) openEditor();
    if (origin && sources.has(url)) shell.openExternal(url).catch((err) => error(err.message));
    return { action: "deny" };
  });
  return win;
}
function error(message) {
  if (quiet) console.error(message);
  else dialog.showErrorBox("CadMotion", String(message));
}
function openEditor() {
  if (editor && !editor.isDestroyed()) {
    if (!quiet) {
      editor.restore();
      editor.focus();
    }
    return;
  }
  completed = false;
  modified = false;
  editor = windowFor();
  editor.loadURL(page);
  editor.on("close", (e) => {
    if (
      modified &&
      !completed &&
      !quiet &&
      dialog.showMessageBoxSync(editor, {
        type: "question",
        message: "当前绘图尚未交付，确定关闭？",
        buttons: ["继续绘制", "放弃本次交付"],
        cancelId: 0,
      }) === 0
    ) {
      e.preventDefault();
      return;
    }
    if (options.job && !completed && !closing) {
      closing = true;
      exitCode = 2;
      try {
        fs.mkdirSync(options.directory, { recursive: true });
        result({ status: "cancelled", name: options.name });
      } catch (err) {
        error(err.message);
      }
    }
  });
  editor.on("closed", () => {
    editor = null;
    if (options.job) app.quit();
  });
}
function openPreview(models) {
  const exe = app.isPackaged ? python : process.env.CADMOTION_DEV_PYTHON;
  if (!exe || !fs.existsSync(exe)) throw Error("找不到随包 CAD 解释器");
  const args = ["-B", "-E", "-s", "-X", "utf8", path.join(cad, "run.py"), "--no-open"];
  for (const model of models) args.push(path.resolve(model));
  const win = windowFor(true);
  const child = spawn(exe, args, { cwd: cad, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  workers.add(child);
  let line = "",
    log = "",
    started = false;
  const stop = () => {
    if (workers.delete(child)) child.kill();
  };
  win.on("closed", stop);
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (s) => (log = (log + s).slice(-1400)));
  child.stdout.on("data", (s) => {
    if (started || win.isDestroyed()) return;
    line = (line + s).slice(-800);
    const address = line.match(/CadMotion\s+(http:\/\/127\.0\.0\.1:\d+\/)/);
    if (address) {
      started = true;
      previewURLs.set(win.webContents, address[1]);
      win.loadURL(address[1]);
    }
  });
  child.on("error", (err) => {
    error(err.message);
    if (!win.isDestroyed()) win.close();
  });
  child.on("exit", (code) => {
    workers.delete(child);
    if (!win.isDestroyed()) {
      if (code || !started) error(log || "CAD 服务意外关闭");
      win.close();
    }
  });
}
ipcMain.handle("review:copy-png", async (event, bytes) => {
  const expected = previewURLs.get(event.sender);
  if (!expected || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== expected)
    throw Error("请在当前设计预览窗口中复制截图");
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 33 || bytes.byteLength > 135000000)
    throw Error("截图数据大小异常");
  const png = Buffer.from(bytes);
  const w = png.readUInt32BE(16),
    h = png.readUInt32BE(20);
  if (
    png.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452" ||
    !w ||
    !h ||
    w > 16384 ||
    h > 16384 ||
    w * h > 33000000
  )
    throw Error("无效的 PNG 截图");
  const image = new Blob([png], { type: "image/png" });
  // A Windows clipboard owner may still be closing its handle. Retry only this user action.
  for (const delay of [0, 70, 180]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      await clipboard.write([new ClipboardItem({ "image/png": image })]);
      return;
    } catch (err) {
      if (delay === 180) throw err;
    }
  }
});
function check(event) {
  if (!editor || event.sender !== editor.webContents || event.senderFrame.url !== page)
    throw Error("请在设计器内操作");
}
ipcMain.handle("section:init", (event) => {
  check(event);
  const { input, prompt, directory, job, name } = options;
  return { input, prompt, directory, project: job ? directory + "/" + name : "desktop" };
});
ipcMain.on("section:dirty", (event, value) => {
  if (editor && event.sender === editor.webContents) modified = value;
});
ipcMain.handle("section:model", async (event) => {
  check(event);
  const choice = await dialog.showOpenDialog(editor, {
    title: "打开可信模型或脚本",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "CAD", extensions: ["py", "step", "stp", "stl"] }],
  });
  if (choice.canceled) return;
  const scripts = choice.filePaths.filter((file) => file.toLowerCase().endsWith(".py"));
  if (
    scripts.length &&
    dialog.showMessageBoxSync(editor, {
      type: "warning",
      message: "脚本会以你的权限执行，保存时重新运行。仅打开可信文件。",
      detail: scripts.join("\n"),
      buttons: ["取消", "打开可信脚本"],
      cancelId: 0,
    }) !== 1
  )
    return;
  try {
    openPreview(choice.filePaths);
  } catch (err) {
    error(err.message);
  }
});
ipcMain.handle("section:finish", (event, input, image) => {
  check(event);
  if (completed || closing) return { ok: false, message: "当前任务已经结束" };
  const created = [];
  try {
    const data = SectionGeometry.check(input);
    const json = JSON.stringify(data, null, 2) + "\n";
    const png = Buffer.from(image);
    if (
      !data.items.length ||
      Buffer.byteLength(json) > 6000000 ||
      png.byteLength > 40000000 ||
      !png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
    )
      throw Error("图纸格式或大小无效");
    const { directory, paths, name, job } = options;
    fs.mkdirSync(directory, { recursive: true });
    for (const [dest, content] of [
      [paths.json, json],
      [paths.png, png],
    ]) {
      const fd = fs.openSync(dest, "wx");
      created.push(dest);
      try {
        fs.writeFileSync(fd, content);
      } finally {
        fs.closeSync(fd);
      }
    }
    result({
      status: "completed",
      name,
      png: paths.png,
      json: paths.json,
      unit: "mm",
      items: data.items.length,
    });
    modified = false;
    completed = true;
    if (!job && !quiet)
      dialog.showMessageBoxSync(editor, {
        type: "info",
        message: "剖面图和可编辑数据已保存",
        detail: paths.png + "\n" + paths.json,
      });
    setImmediate(() => editor?.close());
    return { ok: true };
  } catch (err) {
    if (!completed) for (const dest of created) fs.unlinkSync(dest);
    return { ok: false, message: "保存失败 · " + err.message };
  }
});
app
  .whenReady()
  .then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    options = parse(process.argv.slice(app.isPackaged ? 1 : 2));
    if (options.preview !== undefined) openPreview(options.preview);
    else openEditor();
  })
  .catch((err) => {
    error(err.message);
    app.exit(1);
  });
app.on("window-all-closed", () => {
  for (const child of workers) child.kill();
  app.exit(exitCode);
});
