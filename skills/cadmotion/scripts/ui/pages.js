const $ = (id) => document.getElementById(id);
const narrow = matchMedia("(max-width: 1000px)");
const previewWidth = 474,
  previewHeight = 300;

// The thumbnail rail and the overview share the same snapshots. Only the active page
// owns a full viewer. Unvisited pages get an isometric preview from their existing mesh.
export function createPages({ api, icon, change, preview, pause, requestFrame }) {
  const rail = $("pageBar"),
    tabs = $("pageTabs"),
    dialog = $("pageDialog"),
    grid = $("pageGrid");
  let pages = [],
    selected = null,
    signature = "",
    drag = null,
    generating = false;
  const covers = new Map();
  let lastCapture = 0,
    captureTimer;

  function setExpanded(open, remember = false) {
    rail.hidden = !open;
    const toggle = $("togglePages");
    toggle.setAttribute("aria-expanded", open);
    toggle.title = open ? "收起页面栏" : "展开页面栏";
    if (remember && !narrow.matches) sessionStorage.setItem("cadmotion.pages", open ? "open" : "closed");
    if (open) {
      reveal();
      if (selected) requestFrame();
      fill();
    }
  }
  const responsive = () =>
    setExpanded(!narrow.matches && sessionStorage.getItem("cadmotion.pages") !== "closed");
  responsive();
  narrow.addEventListener("change", responsive);
  $("togglePages").onclick = () => setExpanded(rail.hidden, true);
  document.addEventListener("pointerdown", (e) => {
    if (narrow.matches && !rail.hidden && !e.target.closest("#pageBar,#togglePages,#pageDialog"))
      setExpanded(false);
  });
  function activate(id) {
    if (dialog.open) dialog.close();
    if (narrow.matches) setExpanded(false);
    if (id !== selected) change("page", { action: "select", id });
  }
  function add() {
    if (dialog.open) dialog.close();
    change("open");
  }
  $("addPage").onclick = $("addFromGrid").onclick = $("open").onclick = add;
  $("closePage").onclick = () => selected && change("page", { action: "close", id: selected });
  $("closeGrid").onclick = () => dialog.close();
  $("overview").onclick = () => {
    pause();
    renderGrid();
    dialog.showModal();
    grid.querySelector('[aria-current="true"]')?.focus();
    fill();
  };
  dialog.addEventListener("close", () => grid.replaceChildren());

  function reveal() {
    tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }
  function blit(target, source, live = false) {
    const ctx = target.getContext("2d"),
      w = target.width,
      h = target.height;
    ctx.clearRect(0, 0, w, h);
    const scale = Math.min(w / source.width, h / source.height);
    const sw = source.width * scale,
      sh = source.height * scale;
    ctx.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh);
    if (live)
      for (const id of ["rulerLayer", "reviewLayer"]) {
        const layer = $(id);
        if (!layer.hidden && layer.width && layer.height)
          ctx.drawImage(layer, (w - sw) / 2, (h - sh) / 2, sw, sh);
      }
  }
  function cover(page, source) {
    const canvas = covers.get(page.id)?.canvas || document.createElement("canvas");
    if (canvas.width !== previewWidth) {
      canvas.width = previewWidth;
      canvas.height = previewHeight;
    }
    blit(canvas, source, page.id === selected);
    covers.set(page.id, { rev: page.rev, canvas });
    for (const container of [tabs, grid]) {
      const tile = container.querySelector('[data-page="' + page.id + '"] .pageImage');
      if (!tile) continue;
      blit(tile.querySelector("canvas"), canvas);
      if (!page.busy && !page.failed) tile.querySelector(".pageState").hidden = true;
    }
  }
  // Called in the WebGL render task, before the drawing buffer is cleared.
  function capture(id, rev, canvas, force = false) {
    const page = pages.find((p) => p.id === id && p.rev === rev);
    if (!page || !canvas.width || !canvas.height) return;
    const now = performance.now();
    clearTimeout(captureTimer);
    if (!force && covers.get(id)?.rev === rev) {
      if (rail.hidden && !dialog.open) return;
      if (now - lastCapture < 300) {
        captureTimer = setTimeout(
          () => {
            if (selected === id && !rail.hidden) requestFrame();
          },
          320 - (now - lastCapture),
        );
        return;
      }
    }
    lastCapture = now;
    cover(page, canvas);
  }
  async function fill() {
    if (generating || (rail.hidden && !dialog.open)) return;
    generating = true;
    const batch = pages;
    try {
      for (const page of batch) {
        if (page.id === selected || !page.rev || covers.get(page.id)?.rev === page.rev) continue;
        if (rail.hidden && !dialog.open) break;
        try {
          const buf = await api("mesh?page=" + page.id + "&v=" + page.rev);
          if (!pages.some((p) => p.id === page.id && p.rev === page.rev) || selected === page.id)
            continue;
          const image = await preview(buf, page.id);
          if (pages.some((p) => p.id === page.id && p.rev === page.rev) && selected !== page.id)
            cover(page, image);
        } catch (error) {
          if (pages.some((p) => p.id === page.id && p.rev === page.rev)) {
            console.warn("缩略图生成失败", error);
            for (const host of [tabs, grid]) {
              const state = host.querySelector('[data-page="' + page.id + '"] .pageState');
              if (state) state.textContent = "点击查看";
            }
          }
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    } finally {
      generating = false;
      if (batch !== pages) fill();
    }
  }
  // Add just enough parent folders to distinguish equal filenames.
  function labelFor(page) {
    const chunks = page.path.split(/[\\/]/);
    const peers = pages.filter((p) => p.id !== page.id && p.filename === page.filename);
    let depth = 1;
    while (
      depth < chunks.length &&
      peers.some((p) => p.path.split(/[\\/]/).slice(-depth).join("/") === chunks.slice(-depth).join("/"))
    )
      depth++;
    return chunks.slice(-depth).join("/");
  }
  function tile(page, i, large) {
    const row = document.createElement("div"),
      btn = document.createElement("button");
    row.className = "pageRow";
    row.dataset.page = page.id;
    btn.className = "pageTile";
    btn.classList.toggle("failed", page.failed);
    btn.title = page.path;
    const label = labelFor(page);
    btn.setAttribute("aria-label", "第 " + (i + 1) + " 页 · " + label);
    if (!large) {
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-controls", "modelPanel");
      btn.tabIndex = page.id === selected ? 0 : -1;
    }
    btn.setAttribute(large ? "aria-current" : "aria-selected", page.id === selected);
    btn.innerHTML =
      '<span class="pageImage"><canvas aria-hidden="true"></canvas><b class="pageIndex"></b><span class="pageState"></span></span><span class="pageLabel"></span>';
    btn.querySelector(".pageLabel").textContent = label;
    btn.querySelector(".pageIndex").textContent = String(i + 1).padStart(2, "0");
    const canvas = btn.querySelector("canvas"),
      state = btn.querySelector(".pageState"),
      saved = covers.get(page.id);
    canvas.width = previewWidth;
    canvas.height = previewHeight;
    if (saved) blit(canvas, saved.canvas);
    state.textContent = page.failed ? "构建失败" : page.busy ? "构建中…" : "生成预览…";
    state.hidden = !page.busy && !page.failed && saved?.rev === page.rev;
    btn.onclick = () => activate(page.id);
    row.append(btn);
    if (large) return row;
    const close = document.createElement("button");
    close.className = "pageClose icon";
    close.title = "关闭此页，保留文件";
    close.setAttribute("aria-label", "关闭第 " + (i + 1) + " 页 · " + label);
    close.innerHTML = icon("x", 14);
    close.onclick = () => change("page", { action: "close", id: page.id });
    row.append(close);
    row.draggable = true;
    row.addEventListener("dragstart", (e) => {
      drag = page.id;
      row.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", page.filename);
    });
    row.addEventListener("dragend", () => {
      drag = null;
      row.classList.remove("dragging");
      clearDrop();
    });
    row.addEventListener("dragover", (e) => {
      if (!drag || drag === page.id) return;
      e.preventDefault();
      clearDrop();
      row.classList.add(pages.findIndex((p) => p.id === drag) < i ? "after" : "before");
    });
    row.addEventListener("dragleave", (e) => {
      if (!row.contains(e.relatedTarget)) clearDrop();
    });
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      clearDrop();
      if (drag && drag !== page.id) change("page", { action: "move", id: drag, target: page.id });
      drag = null;
    });
    return row;
  }
  function clearDrop() {
    for (const el of tabs.querySelectorAll(".before,.after")) el.classList.remove("before", "after");
  }
  function renderGrid() {
    grid.replaceChildren(...pages.map((p, i) => tile(p, i, true)));
  }
  function sync(s) {
    const next = JSON.stringify([s.page, s.pages]);
    if (signature === next || drag) return;
    signature = next;
    const activeChanged = selected !== s.page;
    const focused = tabs.contains(document.activeElement);
    const gridFocused = grid.contains(document.activeElement);
    const focusId = document.activeElement.closest(".pageRow")?.dataset.page;
    selected = s.page;
    pages = s.pages;
    drag = null;
    for (const id of covers.keys()) if (!pages.some((p) => p.id === id)) covers.delete(id);
    $("pageCount").textContent = pages.length;
    $("overview").disabled = $("closePage").disabled = !pages.length;
    tabs.replaceChildren(...pages.map((p, i) => tile(p, i, false)));
    if (dialog.open) {
      renderGrid();
      if (gridFocused)
        grid.querySelector('[data-page="' + focusId + '"] .pageTile')?.focus({ preventScroll: true });
    }
    if (focused)
      tabs
        .querySelector(
          activeChanged ? '[aria-selected="true"]' : '[data-page="' + focusId + '"] .pageTile',
        )
        ?.focus({ preventScroll: true });
    if (activeChanged || focused) reveal();
    fill();
  }
  function key(e) {
    if (dialog.open) return true;
    if (!pages.length || e.ctrlKey || e.metaKey || e.target.matches("input,textarea,select"))
      return false;
    const tab = e.target.closest(".pageTile");
    if (!tab && !["PageUp", "PageDown"].includes(e.key)) return false;
    const i = pages.findIndex((p) => p.id === selected);
    const index = {
      Home: 0,
      End: pages.length - 1,
      ArrowUp: i - 1,
      PageUp: i - 1,
      ArrowDown: i + 1,
      PageDown: i + 1,
    }[e.key];
    if (tab && e.key === "Delete") {
      e.preventDefault();
      $("closePage").click();
      return true;
    }
    if (!Number.isInteger(index)) return false;
    e.preventDefault();
    if (pages[index] && index !== i) {
      if (e.altKey && tab) change("page", { action: "move", id: selected, target: pages[index].id });
      else activate(pages[index].id);
    }
    return true;
  }
  return { sync, capture, key };
}
