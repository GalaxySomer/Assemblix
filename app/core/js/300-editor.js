"use strict";

/* ================= Editor (CodeMirror 6) und Tabs ================= */
const Ed = (() => {
  const C = window.CM;
  const t = C.tags;
  // Farben über CSS-Klassen, damit helles und dunkles Design dieselben Regeln nutzen
  const hl = C.HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword], class: "tk-kw" },
    { tag: [t.string, t.special(t.string)], class: "tk-str" },
    { tag: [t.number, t.bool, t.null], class: "tk-num" },
    { tag: t.comment, class: "tk-com" },
    { tag: t.function(t.variableName), class: "tk-fn" },
    { tag: t.labelName, class: "tk-def" },
    { tag: t.className, class: "tk-cls" },
    { tag: t.standard(t.variableName), class: "tk-std" },
    { tag: t.meta, class: "tk-meta" },
    { tag: [t.operator, t.punctuation, t.bracket], class: "tk-op" },
    { tag: t.invalid, class: "tk-bad" }
  ]);

  /* Haltepunkte: Klick links neben die Zeilennummer (F9 in der Zeile) */
  const bpEffect = C.StateEffect.define({ map: (v, m) => ({ pos: m.mapPos(v.pos), on: v.on }) });
  const bpMarker = new (class extends C.GutterMarker { toDOM() { const s = document.createElement("span"); s.className = "cm-bp"; return s; } })();
  const bpField = C.StateField.define({
    create: () => C.RangeSet.empty,
    update(set, tr) {
      set = set.map(tr.changes);
      for (const e of tr.effects) if (e.is(bpEffect)) set = e.value.on ? set.update({ add: [bpMarker.range(e.value.pos)], filter: from => from !== e.value.pos }) : set.update({ filter: from => from !== e.value.pos });
      return set;
    }
  });
  const hasBp = (state, pos) => { let has = false; state.field(bpField).between(pos, pos, () => { has = true; }); return has; };
  const bpGutter = [bpField, C.gutter({
    class: "cm-bp-gutter",
    markers: v => v.state.field(bpField),
    initialSpacer: () => bpMarker,
    domEventHandlers: { mousedown(view, line) { view.dispatch({ effects: bpEffect.of({ pos: line.from, on: !hasBp(view.state, line.from) }) }); return true; } }
  })];
  const bpLines = state => { const out = []; const set = state.field(bpField, false); if (set) set.between(0, state.doc.length, from => { out.push(state.doc.lineAt(from).number); }); return [...new Set(out)]; };

  /* Markierte Zeile (Simulation: aktuelle Zeile, Fehler: rote Zeile) */
  const markEffect = C.StateEffect.define();
  const markField = C.StateField.define({
    create: () => C.Decoration.none,
    update(deco, tr) {
      deco = deco.map(tr.changes);
      for (const e of tr.effects) if (e.is(markEffect)) {
        const v = e.value;
        if (!v || !v.line || v.line > tr.state.doc.lines) deco = C.Decoration.none;
        else deco = C.Decoration.set([C.Decoration.line({ class: v.kind === "err" ? "cm-err-line" : "cm-sim-line" }).range(tr.state.doc.line(v.line).from)]);
      }
      return deco;
    },
    provide: f => C.EditorView.decorations.from(f)
  });
  const ro = new C.Compartment();
  let onChange = () => {}, onCursor = () => {}, onBp = () => {};
  function extensions(tab) {
    const asm = tab.lang !== "text";
    return [
      C.lineNumbers(), bpGutter, C.highlightActiveLineGutter(), C.highlightSpecialChars(), C.history(), C.drawSelection(), C.dropCursor(),
      C.EditorState.allowMultipleSelections.of(true), C.indentOnInput(), C.syntaxHighlighting(hl), C.bracketMatching(), C.closeBrackets(),
      C.autocompletion({ activateOnTyping: true, icons: false }), C.rectangularSelection(), C.crosshairCursor(), C.highlightActiveLine(), C.highlightSelectionMatches(),
      C.indentUnit.of("    "), C.EditorState.tabSize.of(4), ...(asm ? [AvrLang.support(), AvrLang.hover] : []),
      C.lintGutter(), markField, ro.of(C.EditorState.readOnly.of(false)),
      C.keymap.of([...C.closeBracketsKeymap, ...C.defaultKeymap, ...C.searchKeymap, ...C.historyKeymap, ...C.completionKeymap, ...C.lintKeymap, C.indentWithTab,
        { key: "Mod-/", run: C.toggleComment }, { key: "F9", run: v => { const l = v.state.doc.lineAt(v.state.selection.main.head); v.dispatch({ effects: bpEffect.of({ pos: l.from, on: !hasBp(v.state, l.from) }) }); return true; } }]),
      C.EditorView.updateListener.of(u => {
        if (u.docChanged) onChange(tab, u);
        if (u.selectionSet || u.docChanged) onCursor(u.state);
        if (u.transactions.some(tr => tr.effects.some(e => e.is(bpEffect)))) onBp(tab);
      }),
      C.placeholder("; Hier programmieren – F5 simuliert, F9 setzt einen Haltepunkt")
    ];
  }
  let view = null;
  function mount() {
    view = new C.EditorView({ parent: $("editorHost"), state: C.EditorState.create({ doc: "" }) });
    view.dom.hidden = true;
    return view;
  }
  return {
    C, bpLines, markEffect,
    get view() { return view; },
    mount,
    state(tab, text, bps) {
      let st = C.EditorState.create({ doc: text, extensions: extensions(tab) });
      if (bps && bps.length) st = st.update({ effects: bps.filter(l => l >= 1 && l <= st.doc.lines).map(l => bpEffect.of({ pos: st.doc.line(l).from, on: true })) }).state;
      return st;
    },
    on(change, cursor, bp) { onChange = change; onCursor = cursor; onBp = bp || (() => {}); },
    // Haltepunkt in einem (auch nicht sichtbaren) Tab setzen oder entfernen
    setBp(tab, line, on) {
      const st = Tabs.stateOf(tab);
      if (line < 1 || line > st.doc.lines) return;
      const pos = st.doc.line(line).from;
      if (on === undefined) on = !hasBp(st, pos);
      const eff = { effects: bpEffect.of({ pos, on }) };
      if (tab === Tabs.cur) view.dispatch(eff); else { tab.state = tab.state.update(eff).state; onBp(tab); }
    },
    setBps(tab, lines) {
      const st = Tabs.stateOf(tab), want = new Set(lines.filter(l => l >= 1 && l <= st.doc.lines));
      const eff = [];
      bpLines(st).forEach(l => { if (!want.has(l)) eff.push(bpEffect.of({ pos: st.doc.line(l).from, on: false })); });
      want.forEach(l => eff.push(bpEffect.of({ pos: st.doc.line(l).from, on: true })));
      if (!eff.length) return;
      if (tab === Tabs.cur) view.dispatch({ effects: eff }); else tab.state = tab.state.update({ effects: eff }).state;
    },
    // ganzen Text ersetzen (z. B. Änderung aus Skriva), Cursor möglichst behalten
    replaceAll(state, text) {
      const old = state.doc.toString();
      if (old === text) return null;
      let a = 0; while (a < old.length && a < text.length && old[a] === text[a]) a++;
      let b = 0; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
      return { changes: { from: a, to: old.length - b, insert: text.slice(a, text.length - b) } };
    },
    mark(line, kind, scroll) {
      if (!view) return;
      view.dispatch({ effects: markEffect.of(line ? { line, kind } : null) });
      if (line && scroll !== false) { const l = view.state.doc.line(Math.min(line, view.state.doc.lines)); view.dispatch({ effects: C.EditorView.scrollIntoView(l.from, { y: "nearest", yMargin: 60 }) }); }
    },
    readOnly(on) { if (view) view.dispatch({ effects: ro.reconfigure(C.EditorState.readOnly.of(!!on)) }); },
    diagnostics(list) {
      if (!view) return;
      const doc = view.state.doc;
      const d = (list || []).filter(x => x.line >= 1 && x.line <= doc.lines).map(x => {
        const l = doc.line(x.line);
        const from = l.from + (l.text.length - l.text.trimStart().length);
        return { from, to: Math.max(from, l.to), severity: x.severity || "error", message: x.message, source: "Assembler" };
      });
      view.dispatch(C.setDiagnostics(view.state, d));
    },
    goto(line) { if (!view) return; const l = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))); view.dispatch({ selection: { anchor: l.from, head: l.to }, effects: C.EditorView.scrollIntoView(l.from, { y: "center" }) }); view.focus(); }
  };
})();

/* ---------- Tabs ---------- */
// Jeder Tab hat ein Objekt „el“ mit derselben Schnittstelle wie ein Assembler-Block in Skriva. Debugger und
// Schaltung arbeiten damit, egal ob der Code aus einer Datei, aus Skriva oder aus Codia kommt.
const Tabs = {
  list: [], cur: null, seq: 0,
  byPath(parts) { const k = parts.join("/"); return this.list.find(t => t.kind === "file" && t.parts.join("/") === k); },
  byJob(job) { return this.list.find(t => t.link && t.link.job === job); },
  make(o) {
    const tab = Object.assign({ id: ++this.seq, dirty: false, mtime: 0, circ: null }, o);
    if (!AvrLang.isAsm(tab.name) && tab.kind === "file") tab.lang = "text";
    if (typeof ZahlenUI !== "undefined") ZahlenUI.prep(tab, o);   // .zahlen-Datei oder Zahlensystem-Block aus Skriva
    tab.state = Ed.state(tab, o.text || "", o.bps);
    tab.saved = tab.state.doc;
    delete tab.text; delete tab.bps;
    tab.el = {
      tab,
      get isConnected() { return Tabs.list.includes(tab); },
      _asmSrc: () => Tabs.text(tab),
      _asmTitle: () => tab.name,
      get _bps() { return new Set(Ed.bpLines(Tabs.stateOf(tab))); },
      _toggleBp: (line, on) => Ed.setBp(tab, line, on),
      _gotoLine: line => { if (Tabs.cur !== tab) Tabs.show(tab); setTimeout(() => Ed.goto(line), 0); },
      _circ: () => tab.circ || (tab.circ = typeof Circuit !== "undefined" ? Circuit.blank() : null),
      _circChanged: light => Tabs.circChanged(tab, light),
      _markPc: (line, kind) => { tab.pc = line ? { line, kind } : null; if (Tabs.cur === tab) Ed.mark(line, kind || "sim", !!line); }
    };
    this.list.push(tab);
    return tab;
  },
  async openFile(parts) {
    let tab = this.byPath(parts);
    if (!tab) {
      let r;
      try { r = await Files.read(parts); } catch (e) { toast(e.message, 4000); return; }
      tab = this.make({ kind: "file", parts, name: parts[parts.length - 1], text: r.text, mtime: r.mtime });
      await this.loadCirc(tab);
      this.remember(parts);
    }
    this.show(tab);
    return tab;
  },
  newUntitled(text, name) {
    const tab = this.make({ kind: "untitled", name: name || "Unbenannt.asm", text: text != null ? text : AVR_EXAMPLES[0][1] });
    tab.dirty = !!text;
    this.show(tab);
    return tab;
  },
  text(tab) { return (tab === this.cur ? Ed.view.state : tab.state).doc.toString(); },
  stateOf(tab) { return tab === this.cur ? Ed.view.state : tab.state; },
  show(tab) {
    if (this.cur && this.cur !== tab) this.cur.state = Ed.view.state;
    this.cur = tab;
    Ed.view.setState(tab.state);
    Ed.view.dom.hidden = false;
    if (tab.pc) Ed.mark(tab.pc.line, tab.pc.kind || "sim");
    this.render(); Files.render(); App.syncWelcome(); App.status();
    if (typeof Link !== "undefined") Link.banner();
    Lint.soon(0);
    if (typeof CircuitEd !== "undefined") CircuitEd.follow(tab.el);
    AvrDebug.tabShown(tab.el);
    if (typeof ZahlenUI !== "undefined") ZahlenUI.shown(tab);
    if (!tab.zahlen) setTimeout(() => Ed.view.focus(), 0);
  },
  async close(tab) {
    if (tab.dirty && tab.kind !== "link") {
      const r = await ask("Änderungen speichern?", [], "Speichern", { text: "„" + esc(tab.name) + "“ hat ungespeicherte Änderungen.", cancel: "Verwerfen" });
      if (r) { if (!await this.save(tab)) return; }
    }
    if (tab.circSave) tab.circSave.flush();
    const i = this.list.indexOf(tab);
    this.list.splice(i, 1);
    AvrDebug.closed(tab.el);
    if (tab.link && typeof Link !== "undefined") Link.closed(tab);
    if (this.cur === tab) {
      this.cur = null;
      const next = this.list[i] || this.list[i - 1];
      if (next) this.show(next);
      else { Ed.view.dom.hidden = true; if (typeof ZahlenUI !== "undefined") ZahlenUI.shown(null); this.render(); Files.render(); App.syncWelcome(); App.status(); if (typeof Link !== "undefined") Link.banner(); if (typeof CircuitEd !== "undefined") CircuitEd.follow(null); Lint.soon(0); }
    } else this.render();
  },
  closeFiles() { for (const t of [...this.list]) if (t.kind === "file") { t.dirty = false; this.close(t); } },
  render() {
    $("tabs").innerHTML = this.list.map(t => '<button class="tab' + (t === this.cur ? " on" : "") + (t.dirty && t.kind !== "link" ? " dirty" : "") + '" data-id="' + t.id + '" title="' + esc(t.kind === "file" ? t.parts.join("/") : t.kind === "link" ? "Assembler aus " + t.link.source + (t.link.note ? " – „" + t.link.note + "“" : "") + " (live verbunden)" : "Noch nicht gespeichert") + '">' +
      (t.kind === "link" ? '<span class="badge-sk ' + (t.link.app || "") + '">' + esc(t.link.source.toUpperCase()) + "</span>" : "<span>" + iconOf(t.name) + "</span>") + '<span class="tn">' + esc(t.name) + '</span><span class="x" title="Schließen">✕</span></button>').join("");
    const on = $("tabs").querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  },
  changed(tab) {
    const d = tab.dirty;
    tab.dirty = !this.stateOf(tab).doc.eq(tab.saved);
    if (d !== tab.dirty) { this.render(); Files.render(); }
  },
  async save(tab = this.cur) {
    if (!tab) return false;
    if (tab.kind === "link") { toast("Dieser Code ist live mit " + tab.link.source + " verbunden und wird dort gespeichert."); return true; }
    if (tab.kind === "untitled") return this.saveAs(tab);
    const st = this.stateOf(tab);
    try { tab.mtime = await Files.write(tab.parts, st.doc.toString()); } catch (e) { toast("Speichern fehlgeschlagen: " + e.message, 4500); return false; }
    tab.saved = st.doc; this.changed(tab);
    return true;
  },
  async saveAs(tab = this.cur, dir) {
    if (!tab) return false;
    const ext = tab.zahlen ? ".zahlen" : ".asm";
    if (!HubFs) { download(tab.name.replace(/\.[^.]+$/, "") + ext, this.text(tab)); return true; }
    if (!Files.root) { await Files.pick(); if (!Files.root) return false; }
    const v = await ask("Als Datei speichern", [{ label: "Dateiname im Ordner " + Files.root.name, value: tab.kind === "file" ? tab.name : cleanName(tab.name.replace(/\s+/g, "_")).replace(/\.(asm|zahlen)$/i, "") + ext }], "Speichern");
    if (!v || !cleanName(v[0])) return false;
    let name = cleanName(v[0]); if (!name.includes(".")) name += ext;
    const parts = [...(dir || Files.dirOf(Files.sel)), name];
    if (await Files.exists(parts) && !await confirmDlg("Ersetzen?", "„" + name + "“ gibt es schon. Ersetzen?", "Ersetzen", true)) return false;
    const text = this.text(tab);
    try { await Files.write(parts, text); if (tab.circ && !Circuit.isEmpty(tab.circ)) await Files.write(Files.side(parts), JSON.stringify(tab.circ)); } catch (e) { toast(e.message, 4000); return false; }
    await Files.refresh();
    if (tab.kind === "untitled") { Object.assign(tab, { kind: "file", parts, name }); tab.saved = this.stateOf(tab).doc; this.changed(tab); this.render(); Files.render(); this.remember(parts); App.status(); }
    else { toast("Gespeichert als " + parts.join("/")); this.openFile(parts); }
    return true;
  },
  /* Schaltung einer Datei: liegt als programm.schaltung neben programm.asm */
  async loadCirc(tab) {
    if (typeof Circuit === "undefined" || tab.kind !== "file") return;
    try { const r = await Files.read(Files.side(tab.parts)); tab.circ = Circuit.normalize(JSON.parse(r.text)); } catch (e) { tab.circ = null; }
  },
  circChanged(tab, light) {
    if (tab.kind === "link" && !(tab.link && tab.link.side)) { if (typeof Link !== "undefined") Link.changed(tab, true); return; }
    if (tab.kind === "link") {
      if (!tab.circSave) tab.circSave = debounce(() => { if (tab.circ && !Circuit.isEmpty(tab.circ)) Files.write(tab.link.side, JSON.stringify(tab.circ)).catch(e => toast(e.message, 4000)); }, light ? 1500 : 500);
      tab.circSave(); return;
    }
    if (tab.kind !== "file") return;
    if (!tab.circSave) tab.circSave = debounce(async () => {
      if (!this.list.includes(tab) && !tab.circ) return;
      try {
        if (tab.circ && !Circuit.isEmpty(tab.circ)) await Files.write(Files.side(tab.parts), JSON.stringify(tab.circ));
        else if (await Files.exists(Files.side(tab.parts))) await HubFs.remove(Files.side(tab.parts));
      } catch (e) { toast("Schaltung nicht gespeichert: " + e.message, 4000); }
    }, light ? 1500 : 600);
    tab.circSave();
  },
  renamed(from, to) {
    const k = from.join("/");
    for (const t of this.list) if (t.kind === "file" && (t.parts.join("/") === k || t.parts.join("/").startsWith(k + "/"))) { t.parts = [...to, ...t.parts.slice(from.length)]; t.name = t.parts[t.parts.length - 1]; }
    this.render(); App.status();
  },
  removed(p) {
    const k = p.join("/");
    for (const t of [...this.list]) if (t.kind === "file" && (t.parts.join("/") === k || t.parts.join("/").startsWith(k + "/"))) { t.dirty = false; t.circ = null; t.circSave = null; this.close(t); }
  },
  // nach dem Zurückholen des Fensters: auf der Platte geänderte, ungeänderte Dateien neu laden (z. B. in Codia bearbeitet)
  async recheck() {
    for (const t of this.list) {
      if (t.kind !== "file" || t.dirty) continue;
      try {
        const st = await HubFs.stat(t.parts);
        if (!st) continue;
        if (st.mtime > t.mtime + 1) {
          const r = await Files.read(t.parts);
          t.mtime = r.mtime;
          const s = this.stateOf(t), ch = Ed.replaceAll(s, r.text);
          if (!ch) continue;
          if (t === this.cur) Ed.view.dispatch(ch); else t.state = t.state.update(ch).state;
          t.saved = this.stateOf(t).doc; this.changed(t);
        }
      } catch (e) {}
    }
  },
  remember(parts) {
    if (!Files.root) return;
    const key = "recent:" + Files.root.path;
    const r = prefs.get(key, []).filter(x => x !== parts.join("/"));
    r.unshift(parts.join("/")); prefs.set(key, r.slice(0, 8));
  }
};
$("tabs").addEventListener("click", e => {
  const b = e.target.closest(".tab"); if (!b) return;
  const tab = Tabs.list.find(t => t.id === +b.dataset.id); if (!tab) return;
  if (e.target.closest(".x")) Tabs.close(tab); else Tabs.show(tab);
});
$("tabs").addEventListener("auxclick", e => { const b = e.target.closest(".tab"); if (b && e.button === 1) { const tab = Tabs.list.find(t => t.id === +b.dataset.id); if (tab) Tabs.close(tab); } });

/* ---------- Fehlerprüfung beim Tippen (der Assembler läuft direkt hier) ---------- */
const Lint = (() => {
  let timer = 0;
  function check() {
    const tab = Tabs.cur;
    if (!tab || tab.lang === "text") return show([]);
    show(AvrLang.diagnostics(Tabs.text(tab)).list);
  }
  function show(list) {
    Ed.diagnostics(list);
    const n = list.filter(x => x.severity === "error").length, w = list.length - n;
    $("probCount").hidden = !list.length; $("probCount").textContent = list.length;
    $("probCount").classList.toggle("warn", !n);
    $("problems").innerHTML = list.length ? list.map(x => '<button class="pr ' + x.severity + '" data-l="' + x.line + '"><span class="pl">Zeile ' + x.line + '</span><span class="pe">' + (x.severity === "warning" ? "Warnung: " : "") + esc(x.message) + "</span></button>").join("")
      : '<div class="tree-empty">Keine Probleme gefunden.</div>';
    App.problems(n, w);
  }
  $("problems").addEventListener("click", e => { const b = e.target.closest(".pr"); if (b) Ed.goto(+b.dataset.l); });
  return { soon(ms) { clearTimeout(timer); timer = setTimeout(check, ms == null ? 350 : ms); } };
})();
