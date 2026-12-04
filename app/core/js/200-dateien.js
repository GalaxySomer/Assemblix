"use strict";

/* ================= Dateien im Ordner (über den HUB) ================= */
const Files = {
  root: null,
  open: new Set(prefs.get("open-dirs", [])),   // aufgeklappte Ordner ("a/b")
  cache: new Map(),                             // "a/b" → Einträge
  sel: null,
  async init() {
    if (!HubFs) { this.root = null; this.render(); return; }
    try { this.root = await HubFs.root(); } catch (e) { this.root = null; }
    this.showRoot();
    await this.refresh();
  },
  showRoot() {
    $("folderName").textContent = this.root ? this.root.name : "Kein Ordner";
    $("btnFolder").title = this.root ? this.root.path + (this.root.shared ? "\n(Ordner von " + this.root.shared + ")" : "") + "\nKlicken, um einen anderen Ordner zu wählen" : "Ordner wählen";
  },
  async pick() {
    if (!HubFs) { toast("Ordner gibt es nur in der Desktop-Version über den HUB."); return; }
    let r = null;
    try { r = await HubFs.pick(); } catch (e) { toast(e.message); }
    if (!r) return;
    this.root = r; this.cache.clear(); this.open.clear(); prefs.set("open-dirs", []);
    Tabs.closeFiles();
    this.showRoot();
    await this.refresh();
    App.syncWelcome();
  },
  key: parts => parts.join("/"),
  // Schaltung zu einer Datei: programm.asm → programm.schaltung (JSON) im selben Ordner
  side: parts => [...parts.slice(0, -1), parts[parts.length - 1].replace(/\.[^.]+$/, "") + ".schaltung"],
  async list(parts) {
    const all = await HubFs.list(parts);
    const out = all.filter(e => !e.name.startsWith(".") && e.name !== "__pycache__" && !e.name.endsWith(".hub-tmp") && !(e.kind === "file" && /\.schaltung$/i.test(e.name)))
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "dir" ? -1 : 1) || a.name.localeCompare(b.name, "de", { numeric: true }));
    this.cache.set(this.key(parts), out);
    return out;
  },
  async refresh() {
    if (!this.root) { this.render(); return; }
    this.cache.clear();
    try {
      await this.list([]);
      for (const k of [...this.open]) { try { await this.list(k.split("/")); } catch (e) { this.open.delete(k); } }
    } catch (e) { this.root = null; this.showRoot(); }
    this.render();
  },
  render() {
    const t = $("tree");
    if (!HubFs) { t.innerHTML = '<div class="tree-empty">Dateien gibt es nur in der Desktop-Version über den HUB.</div>'; return; }
    if (!this.root) { t.innerHTML = '<div class="tree-empty">Noch kein Ordner gewählt.<br><button class="btn sm primary" id="treePick">Ordner wählen</button></div>'; $("treePick").onclick = () => this.pick(); return; }
    const rows = [];
    const walk = (parts, depth) => {
      for (const e of this.cache.get(this.key(parts)) || []) {
        const p = [...parts, e.name], k = this.key(p), isDir = e.kind === "dir", open = isDir && this.open.has(k);
        const tab = !isDir && Tabs.byPath(p);
        rows.push('<button class="ti' + (Tabs.cur && Tabs.cur.kind === "file" && this.key(Tabs.cur.parts) === k ? " on" : "") + (!isDir && !TEXT_EXT.has(extOf(e.name)) ? " dim" : "") +
          '" data-k="' + esc(k) + '" data-d="' + (isDir ? 1 : 0) + '" style="padding-left:' + (8 + depth * 14) + 'px" title="' + esc(e.name) + '"><span class="tw">' + (isDir ? (open ? "▾" : "▸") : "") +
          '</span><span class="tic">' + (isDir ? (open ? "📂" : "📁") : iconOf(e.name)) + '</span><span class="tn">' + esc(e.name) + "</span>" + (tab && tab.dirty ? '<span class="dirty"></span>' : "") + "</button>");
        if (open) walk(p, depth + 1);
      }
    };
    walk([], 0);
    t.innerHTML = rows.join("") || '<div class="tree-empty">Der Ordner ist leer.<br><button class="btn sm primary" id="treeNew">＋ Neue Assembler-Datei</button></div>';
    const tn = $("treeNew"); if (tn) tn.onclick = () => this.create([]);
  },
  async toggle(k) {
    if (this.open.has(k)) this.open.delete(k);
    else { this.open.add(k); try { await this.list(k.split("/")); } catch (e) { toast(e.message); } }
    prefs.set("open-dirs", [...this.open]);
    this.render();
  },
  async read(parts) {
    const r = await HubFs.read(parts);
    return { text: new TextDecoder("utf-8").decode(r.data), mtime: r.mtime };
  },
  async write(parts, text) {
    await HubFs.write(parts, new TextEncoder().encode(text));
    const st = await HubFs.stat(parts);
    return st ? st.mtime : Date.now();
  },
  async exists(parts) { try { return !!(await HubFs.stat(parts)); } catch (e) { return false; } },
  dirOf(k) {   // Zielordner für „Neu“: ausgewählter Ordner oder Ordner der ausgewählten Datei
    if (!k) return [];
    const p = k.split("/"), e = (this.cache.get(this.key(p.slice(0, -1))) || []).find(x => x.name === p[p.length - 1]);
    return e && e.kind === "dir" ? p : p.slice(0, -1);
  },
  async create(dir, kind = "file", text) {
    if (!this.root) { await this.pick(); if (!this.root) return; }
    if (dir == null) dir = this.dirOf(this.sel);
    const v = await ask(kind === "dir" ? "Neuer Ordner" : "Neue Assembler-Datei", [{ label: "Name" + (dir.length ? " (in " + dir.join("/") + ")" : ""), value: kind === "dir" ? "neuer_ordner" : "programm.asm" }], "Anlegen");
    if (!v) return;
    let name = cleanName(v[0]);
    if (!name) return;
    if (kind === "file" && !name.includes(".")) name += ".asm";
    if (kind === "file" && text == null && ASM_EXT.has(extOf(name)) && extOf(name) !== "inc") text = AVR_EXAMPLES[0][1];
    const p = [...dir, name];
    if (await this.exists(p)) { toast("„" + name + "“ gibt es schon."); return; }
    try {
      if (kind === "dir") await HubFs.mkdir(p);
      else await this.write(p, text != null ? text : "");
    } catch (e) { toast(e.message, 4000); return; }
    if (dir.length) { this.open.add(this.key(dir)); prefs.set("open-dirs", [...this.open]); }
    await this.refresh();
    if (kind === "file") Tabs.openFile(p);
    return p;
  },
  async rename(k) {
    const p = k.split("/"), old = p[p.length - 1];
    const v = await ask("Umbenennen", [{ label: "Neuer Name", value: old }], "Umbenennen");
    if (!v || !cleanName(v[0]) || cleanName(v[0]) === old) return;
    const to = [...p.slice(0, -1), cleanName(v[0])];
    try { await HubFs.move(p, to); } catch (e) { toast(e.message, 4000); return; }
    // Schaltung neben der Datei mitnehmen
    try { if (await this.exists(Files.side(p))) await HubFs.move(Files.side(p), Files.side(to)); } catch (e) {}
    Tabs.renamed(p, to);
    await this.refresh();
  },
  async remove(k) {
    const p = k.split("/");
    if (!await confirmDlg("Löschen", "„" + p[p.length - 1] + "“ wirklich löschen? Das lässt sich nicht rückgängig machen.", "Löschen", true)) return;
    try { await HubFs.remove(p); } catch (e) { toast(e.message, 4000); return; }
    try { if (await this.exists(Files.side(p))) await HubFs.remove(Files.side(p)); } catch (e) {}
    Tabs.removed(p);
    await this.refresh();
  },
  menu(x, y, k, isDir) {
    document.querySelectorAll(".ctx").forEach(m => m.remove());
    const m = document.createElement("div");
    m.className = "drop open ctx"; m.style.left = x + "px"; m.style.top = y + "px"; m.style.minWidth = "210px";
    const items = isDir ? [["file", "＋", "Neue Datei hier"], ["dir", "🗀", "Neuer Ordner hier"], ["ren", "✎", "Umbenennen"], ["reveal", "📂", "Im Explorer zeigen"], ["del", "🗑", "Löschen"]]
      : [["open", "↗", "Öffnen"], ["run", "▶", "Simulieren"], ["ren", "✎", "Umbenennen"], ["reveal", "📂", "Im Explorer zeigen"], ["del", "🗑", "Löschen"]];
    m.innerHTML = items.map(i => '<button data-a="' + i[0] + '"><span>' + i[1] + "</span>" + i[2] + "</button>").join("");
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    if (r.bottom > innerHeight - 8) m.style.top = (innerHeight - 8 - r.height) + "px";
    m.onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      m.remove();
      const p = k.split("/");
      ({ file: () => this.create(p), dir: () => this.create(p, "dir"), ren: () => this.rename(k), del: () => this.remove(k), reveal: () => HubFs.reveal(p),
        open: () => Tabs.openFile(p), run: async () => { await Tabs.openFile(p); AvrDebug.act("run"); } })[b.dataset.a]();
    };
    setTimeout(() => document.addEventListener("mousedown", function h(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("mousedown", h); } }), 0);
  }
};
$("tree").addEventListener("click", async e => {
  const b = e.target.closest(".ti"); if (!b) return;
  const k = b.dataset.k; Files.sel = k;
  if (b.dataset.d === "1") Files.toggle(k);
  else {
    const p = k.split("/"), ext = extOf(k);
    if (await OpenWith.send(p)) return;   // gehört zu einer anderen App (z. B. Mitschrift → Skriva)
    if (TEXT_EXT.has(ext)) Tabs.openFile(p);
    else if (ext === "skriva" || ext === "mitschrift") toast("Das ist eine Mitschrift – öffne sie in Skriva.");
    else { HubFs.reveal(p); }
  }
});
$("tree").addEventListener("contextmenu", e => {
  const b = e.target.closest(".ti"); if (!b) return;
  e.preventDefault(); Files.sel = b.dataset.k;
  Files.menu(e.clientX, e.clientY, b.dataset.k, b.dataset.d === "1");
});
$("btnNewFile").onclick = () => Files.create();
$("btnNewDir").onclick = () => Files.create(null, "dir");
$("btnRefresh").onclick = () => Files.refresh();
$("btnFolder").onclick = () => Files.pick();
