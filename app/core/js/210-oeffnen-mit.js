"use strict";

/* ================= Dateien mit der passenden App öffnen =================
   Im HUB (ab 2.6.1): Dateien, die eine andere App öffnet (Mitschriften und PDFs → Skriva, .py → Codia,
   .asm → Assemblix, .diaplot → Diaplot), gehen beim Anklicken im Explorer direkt dorthin.
   Umgekehrt öffnet Assemblix Dateien, die eine andere App aus ihrem Explorer weiterreicht. */
const OpenWith = (() => {
  const H = window.hubFile && typeof window.hubFile.file === "function" ? window.hubFile : null;
  // Assemblix gibt nichts ab, was es selbst öffnet (der HUB nennt nie die eigene App)
  const keep = () => false;
  // Datei weitergeben; true, wenn eine andere App sie öffnet
  async function send(parts) {
    const name = parts[parts.length - 1];
    if (!H || keep(extOf(name))) return false;
    const t = H.target(name);
    if (!t) return false;
    const r = await H.file(parts);
    if (r && r.ok) { toast("„" + name + "“ wird in " + t.name + " geöffnet."); return true; }
    toast("„" + name + "“ ließ sich nicht in " + t.name + " öffnen" + (r && r.error ? ": " + r.error : "."), 6000);
    return !!(r && r.outside);
  }
  // Datei aus einer anderen App empfangen
  async function receive(f) {
    if (!f || !f.parts) { toast("„" + (f && f.name) + "“ aus " + (f && f.source) + " liegt nicht im Ordner von Assemblix.", 6000); return; }
    for (let i = 1; i < f.parts.length; i++) Files.open.add(Files.key(f.parts.slice(0, i)));
    prefs.set("open-dirs", [...Files.open]);
    try { await Files.refresh(); } catch (e) {}
    await Tabs.openFile(f.parts);
  }
  if (H) H.onFile(f => receive(f));   // Hub.ready() in 900-start holt wartende Dateien ab
  return { send, receive };
})();
