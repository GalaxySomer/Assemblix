"use strict";

/* ================= Start ================= */
(async function start() {
  Mode.init();
  if (prefs.get("panel-h", "")) document.documentElement.style.setProperty("--panel-h", prefs.get("panel-h", ""));
  if (prefs.get("bench-w", "")) document.documentElement.style.setProperty("--bench", prefs.get("bench-w", ""));
  if (prefs.get("panel-zu", false)) document.body.classList.add("panel-zu");
  Ed.mount();
  Ed.on((tab, u) => {
    Tabs.changed(tab);
    if (tab.kind === "link") Link.changed(tab);
    if (tab.kind === "file") autosave();
    if (tab.pc && tab.pc.kind === "err") tab.el._markPc(null);
    Lint.soon();
    AvrDebug.srcChanged(tab.el);
  }, st => App.status(st), tab => {
    AvrDebug.bpsChanged(tab.el);
    if (tab.kind === "link") Link.changed(tab);
  });
  AvrDebug.build();
  Bench.show(Bench.cur);
  await Files.init();
  App.syncWelcome(); App.status();
  if (Hub) Hub.ready();   // Aufträge aus Skriva oder Codia abholen, die beim Start schon warteten
})();
// für automatische Tests
window.__assemblix = { App, Tabs, Files, Link, Ed, Out, Mode, Palette, Bench, AvrDebug };
