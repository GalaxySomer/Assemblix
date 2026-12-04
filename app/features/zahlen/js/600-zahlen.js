"use strict";

/* ================= Zahlensysteme in Assemblix =================
   .zahlen-Dateien: eigenes kleines Mitschriften-Werkzeug für Zahlensysteme (Umrechnen mit Rechenweg, schriftlich
   Rechnen in Basis 2/8/16 und im Zweierkomplement, Zahlentabellen, Notizen). Skriva zeigt so eine Datei als Block
   (▦ Zahlensysteme) und schickt sie zum Bearbeiten hierher; Änderungen gehen live zurück.
   Dazu rechts in der Werkbank „🔢 Zahlen“: schneller Umrechner mit Bit-Ansicht, Bits per Klick umschalten. */
const ZahlenUI = (() => {
  const isZ = name => /\.zahlen$/i.test(String(name || ""));
  const BASES = [[2, "2 · Binär"], [8, "8 · Oktal"], [10, "10 · Dezimal"], [16, "16 · Hex"]];
  let view = null, cur = null;

  /* ---------- Tab vorbereiten (aus Tabs.make, bevor der Editor-Zustand entsteht) ---------- */
  function prep(tab, o) {
    if (!o.zahlen && !isZ(tab.name)) return;
    tab.lang = "text";
    try { tab.zahlen = o.zahlen ? ZahlenDoc.normalize(o.zahlen) : ZahlenDoc.parse(o.text || ""); }
    catch (e) { tab.zahlen = null; tab.zahlenErr = "Die Datei ist keine lesbare Zahlensystem-Datei (" + e.message + ")."; }
  }
  function textOf(tab) { return ZahlenDoc.stringify(tab.zahlen); }
  // Änderung im Werkzeug → Text des Tabs (Speichern, „ungespeichert“, Live-Verbindung zu Skriva laufen darüber)
  const commit = debounce(tab => {
    if (!Tabs.list.includes(tab) || !tab.zahlen) return;
    const st = Tabs.stateOf(tab), ch = Ed.replaceAll(st, textOf(tab));
    if (!ch) return;
    if (tab === Tabs.cur) Ed.view.dispatch(ch); else { tab.state = tab.state.update(ch).state; Tabs.changed(tab); if (tab.link) Link.changed(tab); }
  }, 250);

  /* ---------- Ansicht ---------- */
  function build() {
    if (view) return;
    view = document.createElement("div");
    view.id = "zahlenView"; view.hidden = true;
    view.innerHTML = '<div class="zv-head"><span class="zv-ic">🔢</span><input class="zv-titel" placeholder="Titel, z. B. Übung 3 – Zweierkomplement" spellcheck="false"><span class="spacer"></span>' +
      Object.keys(ZahlenDoc.DEF).map(k => '<button class="btn sm" data-add="' + k + '">＋ ' + ZahlenDoc.LABEL[k] + "</button>").join("") + "</div>" +
      '<div class="zv-items"></div><div class="zv-err" hidden></div>';
    $("main").insertBefore(view, $("editorHost").nextSibling);
    view.querySelector(".zv-titel").addEventListener("input", e => { if (cur && cur.zahlen) { cur.zahlen.titel = e.target.value; commit(cur); } });
    view.querySelector(".zv-head").addEventListener("click", e => { const b = e.target.closest("[data-add]"); if (b) add(b.dataset.add); });
  }
  function add(type, values) {
    if (!cur || !cur.zahlen) return;
    const it = Object.assign(ZahlenDoc.fresh(type), values || {});
    cur.zahlen.items.push(it);
    commit(cur); paint();
    const cards = view.querySelectorAll(".zv-card"), last = cards[cards.length - 1];
    if (last) { last.scrollIntoView({ behavior: "smooth", block: "nearest" }); const f = last.querySelector("input:not([type=checkbox]),textarea"); if (f) setTimeout(() => f.focus(), 50); }
  }
  const opt = (list, v) => list.map(([k, t]) => '<option value="' + k + '"' + (String(k) === String(v) ? " selected" : "") + ">" + t + "</option>").join("");
  const num = (k, v, w, min, max, label) => '<label class="zv-f">' + label + ' <input type="number" data-k="' + k + '" value="' + esc(v) + '" min="' + min + '" max="' + max + '" style="width:' + w + 'px"></label>';
  const chk = (k, v, label) => '<label class="zv-c"><input type="checkbox" data-k="' + k + '"' + (v ? " checked" : "") + "> " + label + "</label>";
  function controls(it) {
    if (it.type === "conv") return '<input class="zv-main" data-k="value" value="' + esc(it.value) + '" placeholder="Zahl, z. B. 1001.1010, 101,11 oder −67" spellcheck="false">' +
      '<label class="zv-f">von Basis <select data-k="base" data-n>' + opt(BASES.concat([[it.base, it.base + " · andere"]]).filter((x, i, a) => a.findIndex(y => y[0] === x[0]) === i), it.base) + "</select></label>" +
      num("base", it.base, 56, 2, 36, "oder") + num("extra", it.extra || "", 56, 2, 36, "zusätzlich Basis") + chk("steps", it.steps, "Rechenweg") +
      (it.steps ? '<label class="zv-f">nach <select data-k="stepTo" data-n>' + opt([[0, "automatisch"], [2, "Basis 2"], [8, "Basis 8"], [10, "Basis 10"], [16, "Basis 16"]].concat(+it.extra ? [[+it.extra, "Basis " + it.extra]] : []), it.stepTo) + "</select></label>" : "");
    if (it.type === "calc") return '<input class="zv-main" data-k="expr" value="' + esc(it.expr) + '" placeholder="z. B. 1001.1010 + 0011.0110, 1100 * 1101, 27 − 9" spellcheck="false">' +
      '<label class="zv-f">Basis <select data-k="base" data-n>' + opt(BASES, it.base) + "</select></label>" + chk("zkOn", +it.zk > 0, "Zweierkomplement") +
      (+it.zk ? '<label class="zv-f"><select data-k="zk" data-n>' + opt([[4, "4 Bit"], [8, "8 Bit"], [12, "12 Bit"], [16, "16 Bit"], [32, "32 Bit"]], it.zk) + "</select></label>" : "") +
      '<span class="zv-ex">' + [["1001.1010 + 0011.0110", 2, 0, "Addition"], ["110.1110 - 1.0111", 2, 0, "Subtraktion"], ["1100 * 1101", 2, 0, "Multiplikation"], ["100.0010 : 11", 2, 0, "Division"], ["27 - 9", 10, 8, "ZK: 27 − 9"], ["-7 * -3", 10, 8, "ZK: −7 · −3"], ["1011.1101", 2, 8, "ZK → dezimal"]]
        .map(x => '<button class="btn xs" data-ex="' + esc(JSON.stringify(x)) + '">' + x[3] + "</button>").join("") + "</span>";
    if (it.type === "table") return '<label class="zv-f">Vorlage <select data-k="preset">' + opt([["", "eigene Spalten"], ["hex", "Binär ↔ Hexziffer"], ["oct", "Binär ↔ Oktalziffer"], ["zk", "Zweierkomplement"], ["pow", "Zweierpotenzen"]], it.preset) + "</select></label>" +
      (it.preset === "zk" ? num("bits", it.bits, 56, 2, 10, "Bit") : it.preset === "hex" || it.preset === "oct" ? "" :
        num("from", it.from, 70, -9999, 99999, "von") + num("to", it.to, 70, -9999, 99999, "bis") +
        (it.preset === "pow" ? "" : '<span class="zv-cols">' + chk("dec", it.dec, "Dezimal") + chk("bin", it.bin, "Binär") + chk("oct", it.oct, "Oktal") + chk("hex", it.hex, "Hex") + chk("zk", it.zk, "Zweierkomplement") + "</span>" +
          num("bits", it.bits, 56, 2, 16, "ZK-Breite") + num("pad", it.pad, 56, 0, 64, "Binär auffüllen auf") + num("other", it.other || "", 56, 2, 36, "Basis")));
    return '<textarea class="zv-text" data-k="text" rows="3" placeholder="Notiz, z. B. Merksatz oder Erklärung">' + esc(it.text) + "</textarea>";
  }
  function card(it, i, n) {
    const c = document.createElement("section");
    c.className = "zv-card zv-" + it.type; c.dataset.i = i;
    c.innerHTML = '<div class="zv-ch"><b>' + ZahlenDoc.LABEL[it.type] + '</b><span class="spacer"></span>' +
      '<button class="ib sm" data-a="up" title="Nach oben"' + (i ? "" : " disabled") + '>↑</button><button class="ib sm" data-a="down" title="Nach unten"' + (i < n - 1 ? "" : " disabled") + ">↓</button>" +
      '<button class="ib sm" data-a="dup" title="Duplizieren">⧉</button><button class="ib sm" data-a="del" title="Entfernen">✕</button></div>' +
      '<div class="zv-ctl">' + controls(it) + '</div><div class="zv-res zd"></div>';
    c.querySelector(".zv-res").innerHTML = ZahlenDoc.itemHtml(it);
    return c;
  }
  function paint() {
    build();
    const tab = cur;
    view.querySelector(".zv-err").hidden = !(tab && tab.zahlenErr);
    view.querySelector(".zv-err").textContent = (tab && tab.zahlenErr) || "";
    if (!tab || !tab.zahlen) { view.querySelector(".zv-items").innerHTML = ""; return; }
    const t = view.querySelector(".zv-titel"); if (document.activeElement !== t) t.value = tab.zahlen.titel;
    const box = view.querySelector(".zv-items"), items = tab.zahlen.items;
    box.replaceChildren(...items.map((it, i) => card(it, i, items.length)));
    if (!items.length) box.innerHTML = '<div class="zv-empty"><b>Noch leer.</b> Füge oben eine Umrechnung, Rechnung, Zahlentabelle oder Notiz hinzu.<br>Tipp: Rechts unter „🔢 Zahlen“ rechnest du schnell um und übernimmst das Ergebnis hierher.</div>';
  }
  // Eingaben in einer Karte
  function onInput(e) {
    const c = e.target.closest(".zv-card"); if (!c || !cur || !cur.zahlen) return;
    const it = cur.zahlen.items[+c.dataset.i], k = e.target.dataset.k; if (!it || !k) return;
    let v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (k === "zkOn") { it.zk = v ? (+it.zk || 8) : 0; }
    else if (e.target.type === "number" || e.target.hasAttribute("data-n")) it[k] = v === "" ? 0 : +v;
    else it[k] = v;
    const structural = e.target.tagName === "SELECT" || e.target.type === "checkbox";
    if (structural) { const f = document.activeElement; c.replaceWith(card(it, +c.dataset.i, cur.zahlen.items.length)); if (f && f.dataset && f.dataset.k) { const nf = view.querySelector('.zv-card[data-i="' + c.dataset.i + '"] [data-k="' + f.dataset.k + '"]'); if (nf) nf.focus(); } }
    else c.querySelector(".zv-res").innerHTML = ZahlenDoc.itemHtml(it);
    commit(cur);
  }
  function onClick(e) {
    const c = e.target.closest(".zv-card"); if (!c || !cur || !cur.zahlen) return;
    const items = cur.zahlen.items, i = +c.dataset.i;
    const ex = e.target.closest("[data-ex]");
    if (ex) { const [x, b, zk] = JSON.parse(ex.dataset.ex); Object.assign(items[i], { expr: x, base: b, zk }); commit(cur); paint(); return; }
    const a = e.target.closest("[data-a]"); if (!a) return;
    if (a.dataset.a === "del") items.splice(i, 1);
    if (a.dataset.a === "dup") items.splice(i + 1, 0, JSON.parse(JSON.stringify(items[i])));
    if (a.dataset.a === "up" && i > 0) items.splice(i - 1, 0, items.splice(i, 1)[0]);
    if (a.dataset.a === "down" && i < items.length - 1) items.splice(i + 1, 0, items.splice(i, 1)[0]);
    commit(cur); paint();
  }
  // Tab gewechselt (aus Tabs.show; null = kein Tab mehr)
  function shown(tab) {
    build();
    const on = !!(tab && (tab.zahlen || tab.zahlenErr));
    cur = on ? tab : null;
    document.body.classList.toggle("zahlen-mode", on);
    view.hidden = !on;
    if (on) { Ed.view.dom.hidden = true; paint(); if (typeof Bench !== "undefined" && document.querySelector('#benchTabs [data-b="zahl"]')) Bench.show("zahl"); }
  }
  // Änderung von außen (Skriva) oder neu geladen
  function reload(tab) { if (tab === cur) paint(); }
  function newFile(items) {
    const doc = ZahlenDoc.blank();
    if (items) doc.items = items;
    const tab = Tabs.make({ kind: "untitled", name: "Zahlensysteme.zahlen", text: ZahlenDoc.stringify(doc) });
    tab.dirty = true;
    Tabs.show(tab);
    return tab;
  }

  /* ---------- Werkbank: schneller Umrechner mit Bits ---------- */
  function quick() {
    const pane = $("tabZahl"); if (!pane) return;
    pane.innerHTML = '<div class="zq"><div class="zq-row"><input id="zqIn" placeholder="Zahl: 200, 0xC8, 0b11001000, $C8" spellcheck="false" autocomplete="off">' +
      '<select id="zqBase"><option value="0">automatisch</option>' + opt(BASES, -1) + "</select></div>" +
      '<div id="zqOut"></div><div class="zq-bitsh"><span>Bits</span><select id="zqW"><option>8</option><option>16</option><option>32</option></select><span class="small">Klick schaltet ein Bit um</span></div><div id="zqBits"></div>' +
      '<div class="zq-acts"><button class="btn sm primary" id="zqTake">→ In die Zahlensystem-Datei</button><button class="btn sm" id="zqNew">＋ Neue Zahlensystem-Datei</button></div>' +
      '<p class="small zq-tip">Präfixe: 0x oder $ für Hex, 0b für Binär, 0o für Oktal. Negative Zahlen zeigt der Umrechner im Zweierkomplement.</p></div>';
    const inp = $("zqIn"), bs = $("zqBase"), out = $("zqOut"), bits = $("zqBits"), w = $("zqW");
    w.value = prefs.get("zq-w", "8");
    let val = null;   // BigInt oder null
    function read() {
      let s = inp.value.trim().replace(/[\s_']/g, "").replace(/^−/, "-"), b = +bs.value, neg = false;
      if (!s) return null;
      if (s[0] === "-") { neg = true; s = s.slice(1); }
      if (!b) { if (/^0x/i.test(s)) { b = 16; s = s.slice(2); } else if (/^\$/.test(s)) { b = 16; s = s.slice(1); } else if (/^0b/i.test(s)) { b = 2; s = s.slice(2); } else if (/^0o/i.test(s)) { b = 8; s = s.slice(2); } else if (/^[01]{5,}$/.test(s)) b = 2; else if (/[a-f]/i.test(s)) b = 16; else b = 10; }
      s = s.replace(/\./g, "");
      if (!s) throw new Error("Da fehlt die Zahl.");
      let v = 0n;
      for (const ch of s.toUpperCase()) { const d = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".indexOf(ch); if (d < 0 || d >= b) throw new Error("„" + ch + "“ ist keine Ziffer zur Basis " + b + "."); v = v * BigInt(b) + BigInt(d); }
      return { v: neg ? -v : v, b };
    }
    function show() {
      out.innerHTML = ""; bits.innerHTML = ""; val = null;
      let r;
      try { r = read(); } catch (e) { out.innerHTML = '<div class="zd-err">' + esc(e.message) + "</div>"; return; }
      if (!r) return;
      val = r.v;
      const W = BigInt(+w.value), M = 1n << W, a = val < 0n ? -val : val;
      const row = (k, v, cls) => '<div class="zq-r' + (cls ? " " + cls : "") + '"><span>' + k + "</span><code>" + esc(v) + "</code></div>";
      let h = row("Dezimal", (val < 0n ? "−" : "") + a.toString(10), r.b === 10 ? "from" : "") +
        row("Binär", (val < 0n ? "−" : "") + binGroup(a.toString(2)), r.b === 2 ? "from" : "") + row("Oktal", (val < 0n ? "−" : "") + a.toString(8), r.b === 8 ? "from" : "") +
        row("Hex", (val < 0n ? "−" : "") + a.toString(16).toUpperCase(), r.b === 16 ? "from" : "");
      const fits = val >= -(M >> 1n) && val < M;
      if (fits) {
        const u = (val + M) % M;
        h += row(w.value + " Bit vorzeichenlos", u.toString(10)) + row(w.value + " Bit Zweierkomplement", (u >= M >> 1n ? u - M : u).toString(10).replace("-", "−"));
        if (W === 8n) h += row("Zeichen", u >= 32n && u < 127n ? "„" + String.fromCharCode(Number(u)) + "“" : "–");
        bits.innerHTML = Array.from({ length: Number(W) }, (_, i) => { const k = Number(W) - 1 - i, on = (u >> BigInt(k)) & 1n; return (i && i % 4 === 0 ? '<i class="gap"></i>' : "") + '<button class="zq-bit' + (on ? " on" : "") + '" data-k="' + k + '" title="Bit ' + k + " (Wert " + (1n << BigInt(k)) + ')"><b>' + on + "</b><small>" + k + "</small></button>"; }).join("");
      } else bits.innerHTML = '<div class="small">Passt nicht in ' + w.value + " Bit.</div>";
      out.innerHTML = h;
    }
    bits.addEventListener("click", e => {
      const b = e.target.closest(".zq-bit"); if (!b || val == null) return;
      const W = BigInt(+w.value), M = 1n << W, u = ((val + M) % M) ^ (1n << BigInt(b.dataset.k));
      const base = +bs.value || 10, s = u.toString(base).toUpperCase();
      inp.value = base === 16 && !+bs.value ? "0x" + s : s;
      show();
    });
    [inp, bs].forEach(x => x.addEventListener("input", show));
    w.onchange = () => { prefs.set("zq-w", w.value); show(); };
    $("zqTake").onclick = () => {
      let r; try { r = read(); } catch (e) { toast(e.message); return; }
      const it = r ? { value: (r.v < 0n ? "-" : "") + (r.v < 0n ? -r.v : r.v).toString(r.b).toUpperCase(), base: r.b } : {};
      if (cur && cur.zahlen) add("conv", it); else newFile([Object.assign(ZahlenDoc.fresh("conv"), it)]);
    };
    $("zqNew").onclick = () => newFile();
  }

  build();
  view.addEventListener("input", onInput);
  view.addEventListener("change", e => { if (e.target.tagName === "SELECT" || e.target.type === "checkbox") return; onInput(e); });
  view.addEventListener("click", onClick);
  quick();
  if ($("wlZahlen")) $("wlZahlen").onclick = () => newFile();
  return { prep, shown, reload, newFile, add, isZ, textOf };
})();
