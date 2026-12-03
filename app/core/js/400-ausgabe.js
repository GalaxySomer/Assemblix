"use strict";

/* ================= Ausgabe unten, Werkbank rechts (Schaltung, Register, I/O, Speicher, Seriell, Arduino) ================= */
const Panel = {
  open(view) {
    document.body.classList.remove("panel-zu");
    if (view) document.querySelectorAll(".p-tab").forEach(b => { b.classList.toggle("on", b.dataset.p === view); $(b.dataset.p).classList.toggle("on", b.dataset.p === view); });
  },
  toggle() { document.body.classList.toggle("panel-zu"); prefs.set("panel-zu", document.body.classList.contains("panel-zu")); }
};
document.querySelectorAll(".p-tab").forEach(b => b.onclick = () => Panel.open(b.dataset.p));
$("btnPanel").onclick = () => Panel.toggle();
$("panelHead").ondblclick = e => { if (!e.target.closest("button")) Panel.toggle(); };
// Höhe des unteren Bereichs mit der Maus ändern
$("panel").addEventListener("mousedown", e => {
  const r = $("panel").getBoundingClientRect();
  if (e.clientY > r.top + 4) return;
  e.preventDefault();
  const move = ev => { const h = Math.max(90, Math.min(innerHeight - 220, r.bottom - ev.clientY)); document.documentElement.style.setProperty("--panel-h", h + "px"); };
  const up = () => { removeEventListener("mousemove", move); removeEventListener("mouseup", up); prefs.set("panel-h", getComputedStyle(document.documentElement).getPropertyValue("--panel-h")); };
  addEventListener("mousemove", move); addEventListener("mouseup", up);
});

const Out = {
  el: $("out"), size: 0,
  clear() { this.el.innerHTML = ""; this.size = 0; },
  head(t) { const s = document.createElement("span"); s.className = "o-head"; s.textContent = "▸ " + t; this.el.appendChild(s); this.scroll(); },
  write(text, kind, line) {
    if (!text) return;
    if (this.size > 400000) { this.clear(); this.write("… (ältere Ausgabe entfernt)\n", "info"); }
    this.size += text.length;
    const s = document.createElement("span"); s.className = "o-" + (kind || "out"); s.textContent = text;
    if (line) { s.dataset.l = line; s.classList.add("o-line"); s.title = "Zur Zeile " + line; }
    this.el.appendChild(s);
    this.scroll();
  },
  // Zeilen aus AvrReport ({ k, t, line })
  report(list) { (list || []).forEach(o => this.write(o.t, o.k === "err" ? "err" : o.k === "note" ? "info" : "out", o.line)); },
  scroll() { const e = this.el; e.scrollTop = e.scrollHeight; }
};
Out.el.addEventListener("click", e => { const a = e.target.closest("[data-l]"); if (a && Tabs.cur) Ed.goto(+a.dataset.l); });
$("btnClear").onclick = () => Out.clear();

/* Werkbank rechts: Tabs und Breite */
const Bench = {
  cur: prefs.get("bench", "circ"),
  show(id) {
    const b = document.querySelector('#benchTabs [data-b="' + id + '"]');
    if (!b || getComputedStyle(b).display === "none") id = [...document.querySelectorAll("#benchTabs [data-b]")].find(x => getComputedStyle(x).display !== "none").dataset.b;
    this.cur = id; prefs.set("bench", id);
    document.querySelectorAll("#benchTabs [data-b]").forEach(x => x.classList.toggle("on", x.dataset.b === id));
    document.querySelectorAll(".b-pane").forEach(p => p.hidden = p.dataset.b !== id);
    document.body.classList.remove("bench-zu");
    this.listeners.forEach(f => f(id));
  },
  listeners: [],
  onShow(fn) { this.listeners.push(fn); },
  is(id) { return this.cur === id && !document.body.classList.contains("bench-zu"); }
};
$("benchTabs").addEventListener("click", e => { const b = e.target.closest("[data-b]"); if (b) Bench.show(b.dataset.b); });
$("bench").addEventListener("mousedown", e => {
  const r = $("bench").getBoundingClientRect();
  if (e.clientX > r.left + 5) return;
  e.preventDefault();
  document.body.classList.add("resizing");
  const move = ev => { const w = Math.max(300, Math.min(innerWidth - 520, r.right - ev.clientX)); document.documentElement.style.setProperty("--bench", w + "px"); };
  const up = () => { document.body.classList.remove("resizing"); removeEventListener("mousemove", move); removeEventListener("mouseup", up); prefs.set("bench-w", getComputedStyle(document.documentElement).getPropertyValue("--bench")); window.dispatchEvent(new Event("resize")); };
  addEventListener("mousemove", move); addEventListener("mouseup", up);
});
