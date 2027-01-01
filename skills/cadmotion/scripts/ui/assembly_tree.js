// Group and body names are scoped paths. Leaves always retain their original part IDs.
const $ = (id) => document.getElementById(id);
const keyOf = (path) => JSON.stringify(path);
const levels = { group: "组", body: "主体", object: "对象" };
const splitTags = (text) => [
  ...new Set(
    text
      .split(/[,，、;；\n]/)
      .map((t) => t.trim())
      .filter(Boolean),
  ),
];

export function createAssemblyTree({
  api,
  note,
  icon,
  el,
  parts,
  invisible,
  setVisible,
  renderTree,
  changed,
}) {
  const dialog = $("classDialog");
  let file = null,
    draft = null,
    groups = new Map(),
    tags = new Map(),
    buttons = [],
    paths = new Map();
  let collapsed = new Set(),
    filteredCollapsed = new Set(),
    filter = "";
  const entries = new Map();
  const defaults = new Map();
  const sourcePath = (p) => [p.group, p.body || "默认主体"];
  const pathOf = (p) => paths.get(p) || sourcePath(p);
  const objectKey = (p) => ["object", p.name];
  const groupKey = (g) => ["group", g];
  const bodyKey = (g, b) => ["body", g, b];
  const stored = (key) => entries.get(keyOf(key));
  const original = (key) => defaults.get(keyOf(key)) || [];
  const direct = (key) => stored(key)?.tags ?? original(key);
  const fullTags = (g, b, p) => [
    ...new Set([...direct(groupKey(g)), ...direct(bodyKey(g, b)), ...direct(objectKey(p))]),
  ];

  function register(key, values) {
    const id = keyOf(key);
    if (values?.length) defaults.set(id, [...new Set([...(defaults.get(id) || []), ...values])]);
  }
  function index() {
    groups.clear();
    tags.clear();
    paths.clear();
    defaults.clear();
    for (const p of parts()) {
      const [g, b] = sourcePath(p);
      register(groupKey(g), p.group_tags);
      register(bodyKey(g, b), p.body_tags);
      register(objectKey(p), p.tags);
    }
    for (const p of parts()) {
      const path = stored(objectKey(p))?.path || sourcePath(p);
      paths.set(p, path);
      const [g, b] = path;
      if (!groups.has(g)) groups.set(g, { items: [], bodies: new Map() });
      const group = groups.get(g);
      group.items.push(p);
      if (!group.bodies.has(b)) group.bodies.set(b, []);
      group.bodies.get(b).push(p);
      for (const tag of fullTags(g, b, p)) {
        if (!tags.has(tag)) tags.set(tag, []);
        tags.get(tag).push(p);
      }
    }
  }
  async function bind(path, saved, fresh) {
    if (!fresh && file?.path === path) {
      if (dialog.open) dialog.close();
      index();
      return;
    }
    if (dialog.open) dialog.close();
    const f = { path };
    file = f;
    entries.clear();
    collapsed = new Set(saved?.collapsed);
    filteredCollapsed = new Set(saved?.filteredCollapsed);
    filter = saved?.filter ?? "";
    $("tagList").hidden = !saved?.tags;
    $("tagToggle").setAttribute("aria-expanded", !!saved?.tags);
    index();
    try {
      const result = await api("tree", { path });
      if (file !== f) return;
      f.version = result.version;
      f.demo = result.demo;
      for (const entry of result.items) entries.set(keyOf(entry.key), entry);
      if (entries.size) {
        index();
        changed();
      }
    } catch (error) {
      if (file === f) {
        file.error = error.message;
        note("分类读取失败 · " + error.message);
      }
    }
  }
  function toggle(items, force) {
    // A mixed branch hides on the first click and shows every child on the second.
    setVisible(items, force ?? items.every(invisible));
  }
  function visibility(name, items, cls, count) {
    const eye = el("button", "icon " + cls);
    eye.onclick = (e) => toggle(items, e.shiftKey ? true : undefined);
    buttons.push({ eye, items, name, count });
    return eye;
  }
  function refresh() {
    for (const { eye, items, name, count } of buttons) {
      const n = items.reduce((sum, p) => sum + Number(!invisible(p)), 0);
      const state = n === 0 ? "off" : n === items.length ? "eye" : "mixed";
      eye.dataset.state = state;
      eye.innerHTML = icon(state, 16);
      eye.parentElement.dataset.visibility = state;
      eye.setAttribute("aria-pressed", state === "mixed" ? "mixed" : String(n > 0));
      const label = (n ? "隐藏" : "显示") + name;
      eye.setAttribute("aria-label", label);
      eye.title =
        label +
        " · " +
        n +
        "/" +
        items.length +
        " 件可见" +
        (state === "mixed" ? " · Shift+点击全部显示" : "");
      count.textContent = state === "mixed" ? n + "/" + items.length : items.length;
      count.title = "当前可见 " + n + " 件，共 " + items.length + " 件";
    }
  }
  function editButton(key, p) {
    const button = el("button", "icon treeEdit");
    button.title = "编辑" + levels[key[0]] + "「" + key.at(-1) + "」的" + (p ? "分类与" : "") + "标签";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = icon("tag", 14);
    button.onclick = () => openEditor(key, p);
    return button;
  }
  function configure(row, key, p) {
    row.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openEditor(key, p);
    };
  }
  function branch(key, items, closed) {
    const name = key.at(-1),
      id = keyOf(key),
      level = key[0];
    const holder = el("div", "branch " + level + "Row");
    holder.dataset.name = name;
    const row = el("div", "branchHead"),
      b = el("button", "group");
    const folded = closed.has(id);
    b.setAttribute("aria-expanded", !folded);
    b.setAttribute("aria-label", (folded ? "展开" : "折叠") + levels[level] + "「" + name + "」");
    b.title = [name, ...direct(key).map((t) => "#" + t)].join("  ");
    b.innerHTML = icon(folded ? "right" : "down", 14);
    const count = el("span", "total");
    b.append(el("b", "branchName", name), count);
    b.onclick = () => {
      if (closed.has(id)) closed.delete(id);
      else closed.add(id);
      // Collapse just this branch without disturbing focus, search or siblings.
      const expanded = !closed.has(id);
      b.setAttribute("aria-expanded", expanded);
      b.setAttribute("aria-label", (expanded ? "折叠" : "展开") + levels[level] + "「" + name + "」");
      b.firstElementChild.outerHTML = icon(expanded ? "down" : "right", 14);
      holder.classList.toggle("folded", !expanded);
    };
    row.append(
      b,
      editButton(key),
      visibility(levels[level] + "「" + name + "」", items, level + "Eye", count),
    );
    configure(row, key);
    holder.append(row);
    holder.classList.toggle("folded", folded);
    return holder;
  }
  function renderTags() {
    const list = $("tagList"),
      top = list.scrollTop;
    list.replaceChildren();
    $("tagCount").textContent = tags.size || "";
    if (!tags.size)
      list.append(el("p", "tagEmpty", "点击行末的标签图标，或右键组、主体、对象添加标签。"));
    for (const [name, items] of tags) {
      const row = el("div", "tagRow"),
        count = el("span", "total");
      const title = el("span", "tagName", name);
      title.title = name;
      const eye = visibility("标签「" + name + "」的全部对象", items, "tagEye", count);
      row.append(title, count, eye);
      list.append(row);
    }
    list.scrollTop = top;
  }
  function render(tree, leaf) {
    buttons = [];
    renderTags();
    const query = $("search").value.toLowerCase().trim();
    if (query !== filter) filteredCollapsed.clear();
    filter = query;
    const closed = filter ? filteredCollapsed : collapsed;
    for (const [g, group] of groups) {
      let parent = null;
      for (const [b, items] of group.bodies) {
        const visible = filter
          ? items.filter((p) =>
              [g, b, p.name, p.region, p.color_code, p.color_hex, ...fullTags(g, b, p)]
                .join(" ")
                .toLowerCase()
                .includes(filter),
            )
          : items;
        if (!visible.length) continue;
        if (!parent) {
          parent = branch(groupKey(g), group.items, closed);
          tree.append(parent);
        }
        const body = branch(bodyKey(g, b), items, closed);
        parent.append(body);
        for (const p of visible) {
          const key = objectKey(p),
            row = leaf(p, editButton(key, p));
          configure(row, key, p);
          body.append(row);
        }
      }
    }
    if (!tree.childElementCount) tree.append(el("p", "bottomhint", "没有匹配的零件"));
    refresh();
  }
  $("tagToggle").onclick = () => {
    const list = $("tagList");
    list.hidden = !list.hidden;
    $("tagToggle").setAttribute("aria-expanded", !list.hidden);
  };
  $("search").oninput = renderTree;
  $("fold").onclick = () => {
    const closed = filter ? filteredCollapsed : collapsed;
    if (closed.size) closed.clear();
    else for (const g of groups.keys()) closed.add(keyOf(groupKey(g)));
    renderTree();
  };

  function setNames(group, body) {
    $("classGroup").value = group;
    $("classBody").value = body;
    $("groupNames").replaceChildren(...Array.from(groups.keys(), (g) => new Option(g, g)));
    $("classGroup").oninput = () => {
      const bodies = groups.get($("classGroup").value.trim())?.bodies;
      $("bodyNames").replaceChildren(...Array.from(bodies?.keys() || [], (b) => new Option(b, b)));
    };
    $("classGroup").oninput();
  }
  function suggestions() {
    const selected = splitTags($("classTags").value),
      choices = $("tagChoices");
    choices.replaceChildren();
    for (const name of new Set([...selected, ...tags.keys()])) {
      const option = el("button", "tagChoice", name);
      option.type = "button";
      option.setAttribute("aria-pressed", selected.includes(name));
      option.onclick = () => {
        const next = selected.includes(name) ? selected.filter((t) => t !== name) : [...selected, name];
        $("classTags").value = next.join("，");
        suggestions();
      };
      choices.append(option);
    }
  }
  function openEditor(key, p) {
    if (!file?.version) return note(file?.error || "正在读取分类，请稍后重试");
    draft = { key, p };
    $("className").textContent = levels[key[0]] + " · " + key.slice(1).join(" / ");
    $("classTitle").textContent = p ? "对象分类与标签" : "编辑" + levels[key[0]] + "标签";
    $("classPath").hidden = !p;
    $("classGroup").disabled = $("classBody").disabled = !p;
    if (p) setNames(...pathOf(p));
    $("classTags").value = direct(key).join("，");
    suggestions();
    $("classError").textContent = "";
    $("classHelp").textContent =
      (p ? "可输入新组名或主体名。" : "标签对下属所有对象生效。") +
      "多个标签用逗号分隔。" +
      (file.demo ? "示例仅本次服务有效。" : "更改保存在模型旁的独立文件中。");
    dialog.showModal();
    $("classTags").focus();
  }
  $("classTags").oninput = suggestions;
  $("classReset").onclick = () => {
    if (draft.p) setNames(...sourcePath(draft.p));
    $("classTags").value = original(draft.key).join("，");
    suggestions();
  };
  $("classClose").onclick = $("classCancel").onclick = () => dialog.close();
  $("classForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!draft || $("classApply").disabled) return;
    const { key, p } = draft,
      f = file,
      next = new Map(entries),
      tags = splitTags($("classTags").value);
    const entry = { key, tags };
    if (p) {
      const path = [$("classGroup").value.trim(), $("classBody").value.trim()];
      if (path.some((n) => !n)) {
        $("classError").textContent = "请填写组名和主体名";
        return;
      }
      if (keyOf(path) !== keyOf(sourcePath(p))) entry.path = path;
    }
    if (!entry.path && keyOf(tags) === keyOf(original(key))) next.delete(keyOf(key));
    else next.set(keyOf(key), entry);
    $("classApply").disabled = true;
    try {
      const saved = await api("tree", { path: f.path, version: f.version, items: [...next.values()] });
      if (f !== file) return;
      f.version = saved.version;
      entries.clear();
      for (const [k, v] of next) entries.set(k, v);
      if (entry.path) {
        collapsed.delete(keyOf(groupKey(entry.path[0])));
        collapsed.delete(keyOf(bodyKey(...entry.path)));
      }
      index();
      changed();
      dialog.close();
      note(f.demo ? "已更新示例分类 · 本次服务有效" : "已保存分类与标签");
    } catch (error) {
      $("classError").textContent = "保存失败 · " + error.message;
    } finally {
      $("classApply").disabled = false;
    }
  };
  function snapshot() {
    return {
      collapsed: [...collapsed],
      filteredCollapsed: [...filteredCollapsed],
      filter,
      tags: !$("tagList").hidden,
    };
  }
  return { bind, render, refresh, toggle, pathOf, snapshot };
}
