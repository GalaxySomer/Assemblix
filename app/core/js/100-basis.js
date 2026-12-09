"use strict";

/* ================= Grundlagen: Hilfsfunktionen, Meldungen, Einstellungen ================= */
const $ = id => document.getElementById(id);
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
const HAS = id => !!(window.MS_APP && window.MS_APP.features && window.MS_APP.features.includes(id));
const feat = name => { try { return (0, eval)("typeof " + name) !== "undefined"; } catch (e) { return false; } };
// Brücken zum HUB (nur in der Desktop-Version)
const Hub = window.hubLink || null;
const HubFs = window.hubFs || null;
// Der HUB packt die Antworten schon aus: ports/check/flash/serialOpen liefern den Wert direkt und werfen bei Fehlern.
// Assemblix rechnet mit { ok, v } bzw. { ok: false, error } – hier einheitlich verpacken.
const HubArd = (() => {
  const h = window.hubArduino;
  if (!h) return null;
  const wrap = fn => async (...a) => {
    try { return { ok: true, v: await fn(...a) }; }
    catch (e) { return { ok: false, error: String((e && e.message) || e || "Unbekannter Fehler").replace(/^Error invoking remote method '[^']*': (Error: )?/, "") }; }
  };
  return {
    ports: wrap(h.ports), check: wrap(h.check), flash: wrap(h.flash), tool: wrap(h.tool), serialOpen: wrap(h.serialOpen),
    onLog: h.onLog, onSerial: h.onSerial, serialWrite: h.serialWrite, serialClose: h.serialClose
  };
})();
const debounce = (fn, ms) => { let t = 0; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); fn(...a); }; return d; };

let toastT = 0;
function toast(t, ms) {
  const el = $("toast");
  el.textContent = t; el.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), ms || 2600);
}
const prefs = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem("assemblix-" + k)); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("assemblix-" + k, JSON.stringify(v)); } catch (e) {} }
};

/* Eigener Dialog: Felder abfragen (fields leer = nur bestätigen) */
function ask(title, fields, okLabel, opts = {}) {
  return new Promise(res => {
    const d = $("dlg"), body = $("dlgBody");
    $("dlgTitle").textContent = title;
    $("dlgOk").textContent = okLabel || "OK";
    $("dlgOk").className = "btn " + (opts.danger ? "danger" : "primary");
    $("dlgOk").hidden = !!opts.noOk;
    $("dlgCancel").textContent = opts.cancel || "Abbrechen";
    $("dlgBox").classList.toggle("wide", !!opts.wide);
    body.innerHTML = (opts.text ? '<p class="dlg-text">' + opts.text + "</p>" : "") + (opts.html || "") + fields.map((f, i) => '<label class="ip-f">' + esc(f.label || "") +
      '<input class="in" data-f="' + i + '" spellcheck="false"></label>').join("");
    fields.forEach((f, i) => { const e = body.querySelector('[data-f="' + i + '"]'); e.value = f.value == null ? "" : f.value; if (f.placeholder) e.placeholder = f.placeholder; });
    d.hidden = false;
    const first = body.querySelector("[data-f]");
    setTimeout(() => { if (first) { first.focus(); const v = first.value, dot = v.lastIndexOf("."); first.setSelectionRange(0, dot > 0 ? dot : v.length); } else $("dlgOk").focus(); }, 20);
    const done = v => { d.hidden = true; $("dlgBox").onsubmit = null; $("dlgCancel").onclick = null; d.onkeydown = null; res(v); };
    $("dlgBox").onsubmit = e => { e.preventDefault(); done(fields.length ? fields.map((f, i) => body.querySelector('[data-f="' + i + '"]').value) : true); };
    $("dlgCancel").onclick = () => done(null);
    d.onkeydown = e => { if (e.key === "Escape") done(null); };
    if (opts.onBody) opts.onBody(body, done);
  });
}
const confirmDlg = (title, text, ok, danger) => ask(title, [], ok || "OK", { text: esc(text), danger });

/* Dateinamen */
const extOf = n => (/\.([^.\/]+)$/.exec(n) || [])[1] ? /\.([^.\/]+)$/.exec(n)[1].toLowerCase() : "";
const ASM_EXT = new Set(["asm", "s", "inc"]);
const TEXT_EXT = new Set(["asm", "s", "inc", "zahlen", "txt", "md", "hex", "lss", "map", "csv", "json", "log", "ini", "cfg"]);
const ICON = { zahlen: "🔢", asm: "⚙", s: "⚙", inc: "🧩", hex: "🔢", py: "🐍", pyw: "🐍", txt: "📄", csv: "📊", tsv: "📊", json: "🧾", md: "📝", png: "🖼", jpg: "🖼", jpeg: "🖼", gif: "🖼", svg: "🖼", pdf: "📕", mitschrift: "📒", skriva: "📒", xlsx: "📊", docx: "📃" };
const iconOf = n => ICON[extOf(n)] || "📄";
const cleanName = n => String(n || "").trim().replace(/[<>:"|?*\\/\u0000-\u001f]/g, "_").replace(/^\.+/, "");
// Ablage für Code, der aus Skriva stammt (gleiche Namen wie dort, damit er unverändert läuft)
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
// Datei herunterladen (Browser-Version) bzw. speichern
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
