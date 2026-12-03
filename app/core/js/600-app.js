"use strict";

/* ================= App: Startseite, Statuszeile, Menüs, Tastenkürzel ================= */
const App = {
  syncWelcome() {
    const none = !Tabs.cur;
    $("welcome").hidden = !none;
    document.body.classList.toggle("nofile", none);
    if (!none) return;
    const r = Files.root ? prefs.get("recent:" + Files.root.path, []) : [];
    $("recentHead").hidden = !r.length;
    $("recent").innerHTML = r.map(k => '<button class="rc" data-k="' + esc(k) + '"><span>' + iconOf(k) + "</span><span>" + esc(k.split("/").pop()) + "</span><small>" + esc(k.split("/").slice(0, -1).join("/") || Files.root.name) + "</small></button>").join("");
  },
  status(state) {
    const t = Tabs.cur;
    $("stFile").textContent = t ? (t.kind === "file" ? t.parts.join("/") : t.kind === "link" ? "Assembler aus " + t.link.source + (t.link.note ? " · " + t.link.note : "") : t.name + " (nicht gespeichert)") : "";
    $("stLink").textContent = t && t.kind === "link" && !t.link.gone ? "↔ Live" : "";
    const s = state || (t && Ed.view.state);
    if (t && s) {
      const p = s.selection.main.head, l = s.doc.lineAt(p);
      $("stPos").textContent = "Zl " + l.number + ", Sp " + (p - l.from + 1);
    } else $("stPos").textContent = "";
  },
  problems(errors, warnings) {
    const b = $("btnRun");
    b.classList.toggle("has-err", errors > 0);
    b.title = errors ? errors + (errors === 1 ? " Fehler" : " Fehler") + " im Code – siehe Probleme unten" : "Übersetzen und in der Simulation starten / weiterlaufen lassen (F5)";
  },
  async examples() {
    let pick = null;
    await ask("Beispiele", [], "OK", { wide: true, noOk: true, cancel: "Schließen", html: '<div class="ex-grid">' + AVR_EXAMPLES.map((x, i) => '<button type="button" class="ex" data-i="' + i + '"><b>' + esc(x[0]) + "</b><small>" + esc(((x[1].match(/^\s*;\s*(.+)$/m) || [])[1] || "").slice(0, 90)) + "</small></button>").join("") + "</div>",
      onBody: (body, done) => body.querySelectorAll(".ex").forEach(b => b.onclick = () => { pick = AVR_EXAMPLES[+b.dataset.i]; done(null); }) });
    if (!pick) return;
    const base = pick[0].toLowerCase().replace(/[äöüß]/g, c => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "beispiel";
    if (Files.root && HubFs) {
      let name = base + ".asm", n = 2;
      while (await Files.exists(["beispiele", name])) name = base + "_" + n++ + ".asm";
      try { await HubFs.mkdir(["beispiele"]); await Files.write(["beispiele", name], pick[1]); } catch (e) { Tabs.newUntitled(pick[1], base + ".asm"); return; }
      Files.open.add("beispiele"); prefs.set("open-dirs", [...Files.open]);
      await Files.refresh();
      await Tabs.openFile(["beispiele", name]);
    } else Tabs.newUntitled(pick[1], base + ".asm");
    toast("F5 startet die Simulation. " + (typeof CircuitEd !== "undefined" ? "Unter 🔌 Schaltung lassen sich die Bauteile aus dem Code ableiten." : ""), 4500);
  },
  hex() {
    const t = Tabs.cur; if (!t) return;
    const r = AvrAsm.assemble(Tabs.text(t));
    if (!r.ok) { toast("Der Code hat Fehler – siehe Probleme."); Panel.open("problems"); return; }
    download(t.name.replace(/\.[^.]+$/, "") + ".hex", AvrAsm.hex(r));
  },
  fontSize() { return prefs.get("fs", 14); },
  font(d) { const f = Math.max(11, Math.min(24, this.fontSize() + d)); prefs.set("fs", f); document.documentElement.style.setProperty("--fs", f + "px"); if (Ed.view) Ed.view.requestMeasure(); }
};

/* Menü ⋯ */
$("btnMore").onclick = e => { e.stopPropagation(); $("moreMenu").classList.toggle("open"); };
document.addEventListener("mousedown", e => { if (!e.target.closest(".dd")) document.querySelectorAll(".drop.open:not(.ctx)").forEach(d => d.classList.remove("open")); });
$("moreMenu").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  $("moreMenu").classList.remove("open");
  ({ new: () => Files.root ? Files.create() : Tabs.newUntitled(), save: () => Tabs.save(), saveas: () => Tabs.saveAs(), hex: () => App.hex(), examples: () => App.examples(),
    palette: () => Palette.open(), settings: () => Mode.settings(), font: () => App.font(App.fontSize() >= 18 ? -5 : 1),
    reveal: () => Files.root && HubFs.reveal([]), folder: () => Files.pick() })[b.dataset.m]();
};
$("wlNew").onclick = () => Files.root ? Files.create() : Tabs.newUntitled();
$("wlExamples").onclick = () => App.examples();
$("wlScan").onclick = () => typeof Arduino !== "undefined" && Arduino.scan();
$("recent").onclick = e => { const b = e.target.closest(".rc"); if (b) Tabs.openFile(b.dataset.k.split("/")); };

/* Tastenkürzel wie in Microchip Studio: F5 Start/Weiter, Umschalt+F5 Anhalten, F10 Über, F11 Schritt, F9 Haltepunkt */
document.addEventListener("keydown", e => {
  const mod = e.ctrlKey || e.metaKey;
  if (/^F(5|10|11)$/.test(e.key)) { const k = AvrDebug.keyAction(e.key, e.shiftKey, e.ctrlKey); if (k) { e.preventDefault(); e.stopPropagation(); AvrDebug.act(k); } return; }
  if (mod && e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); Palette.open(); }
  else if (mod && !e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); Palette.open("files"); }
  else if (mod && e.key.toLowerCase() === "g" && Tabs.cur) { e.preventDefault(); Palette.open("line"); }
  else if (mod && e.key === "j") { e.preventDefault(); Panel.toggle(); }
  else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); e.shiftKey ? Tabs.saveAs() : Tabs.save(); }
  else if (mod && e.key.toLowerCase() === "n") { e.preventDefault(); $("wlNew").click(); }
  else if (mod && e.key.toLowerCase() === "w") { e.preventDefault(); if (Tabs.cur) Tabs.close(Tabs.cur); }
  else if (mod && e.key.toLowerCase() === "u" && typeof Arduino !== "undefined") { e.preventDefault(); Arduino.upload(); }
  else if (mod && (e.key === "+" || e.key === "=")) { e.preventDefault(); App.font(1); }
  else if (mod && e.key === "-") { e.preventDefault(); App.font(-1); }
  else if (mod && e.key === "Enter") { e.preventDefault(); AvrDebug.act("run"); }
}, true);
// F10/F11 schickt der HUB als eigenes Ereignis (Windows fängt sie sonst ab)
window.addEventListener("app-fkey", e => { const [key, sh] = String(e.detail || "").split("|"); const k = AvrDebug.keyAction(key, sh === "1", false); if (k) AvrDebug.act(k); });
// Dateien speichern sich von selbst kurz nach dem Tippen (wie „Automatisch speichern“ in VS Code)
const autosave = debounce(() => { for (const t of Tabs.list) if (t.kind === "file" && t.dirty) Tabs.save(t); }, 1200);
window.addEventListener("beforeunload", () => { autosave.flush(); for (const t of Tabs.list) if (t.circSave) t.circSave.flush(); });
window.addEventListener("focus", () => { if (Files.root) { Files.refresh(); Tabs.recheck(); } });
