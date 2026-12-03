"use strict";

/* ================= Farben: hell, dunkel oder automatisch =================
   Stellt man im HUB unter Assemblix → Einstellungen ein (HUB ab 2.6.0 gibt die Wahl über hubApp weiter und meldet
   Änderungen sofort). Ohne hubApp (Browser-Version) gilt die Wahl im Menü ⋯ → Farben. */
const HubApp = window.hubApp || null;
const Mode = {
  o: { design: "system" }, listeners: [],
  get dark() { return this.o.design === "dunkel" || this.o.design === "system" && matchMedia("(prefers-color-scheme: dark)").matches; },
  onChange(fn) { this.listeners.push(fn); },
  init() {
    let o = null;
    if (HubApp) { try { o = HubApp.options(); } catch (e) {} }
    if (!o || !o.design) o = { design: prefs.get("design", "system") };
    this.set(o, true);
    if (HubApp) HubApp.onOptions(n => this.set(n));
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (this.o.design === "system") this.apply(); });
  },
  set(o) {
    this.o = { design: ["hell", "dunkel", "system"].includes(o && o.design) ? o.design : "system" };
    if (!HubApp) prefs.set("design", this.o.design);
    this.apply();
  },
  apply() {
    document.body.classList.toggle("dark", this.dark);
    document.documentElement.style.colorScheme = this.dark ? "dark" : "light";
    document.documentElement.style.setProperty("--fs", App.fontSize() + "px");
    this.listeners.forEach(f => { try { f(this.o); } catch (e) { console.error(e); } });
  },
  // im HUB einstellen; ohne HUB direkt hier umschalten
  settings() {
    if (HubApp) return HubApp.openSettings();
    ask("Farben", [], "OK", { noOk: true, cancel: "Schließen", html: '<div class="mode-pick">' +
      [["hell", "Hell"], ["dunkel", "Dunkel"], ["system", "Automatisch"]]
        .map(([v, n]) => '<button type="button" class="btn' + (this.o.design === v ? " primary" : "") + '" data-v="' + v + '">' + n + "</button>").join("") + "</div>",
      onBody: (body, done) => body.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { this.set({ design: b.dataset.v }); done(null); }) });
  }
};
