"use strict";

/* ================= KI-Assistent in Assemblix: Programm, Simulation und Schaltung ================= */
(() => {
  const hasCirc = () => typeof Circuit !== "undefined" && typeof CircuitEd !== "undefined";
  const clone = o => JSON.parse(JSON.stringify(o));
  const numbered = t => t.split("\n").map((l, i) => String(i + 1).padStart(4) + "| " + l).join("\n");
  function tab() { if (!Tabs.cur) throw new Error("Es ist kein Programm geöffnet. Öffne oder erstelle zuerst eins (neues_programm)."); return Tabs.cur; }
  // Text eines Tabs ersetzen, so dass Speichern, Live-Verbindung zu Skriva/Codia und Fehlerprüfung wie beim Tippen laufen
  function setText(t, text) {
    const ch = Ed.replaceAll(Tabs.stateOf(t), text);
    if (!ch) return false;
    if (t === Tabs.cur) Ed.view.dispatch(ch);
    else { t.state = t.state.update(ch).state; Tabs.changed(t); if (t.kind === "file") autosave(); if (t.kind === "link" && typeof Link !== "undefined") Link.changed(t); }
    return true;
  }
  function check(text) {
    const r = AvrAsm.assemble(text);
    const msgs = [...(r.errors || []).map(e => "Fehler Zeile " + e.line + ": " + e.msg), ...(r.warnings || []).map(e => "Warnung Zeile " + e.line + ": " + e.msg)];
    return { ok: r.ok, text: r.ok ? "Übersetzt ohne Fehler" + (r.words != null ? " (" + r.words + " Wörter Flash)" : "") + "." + (msgs.length ? "\n" + msgs.join("\n") : "") : msgs.join("\n") || "Fehler beim Übersetzen." };
  }

  /* ---------- Schaltung ---------- */
  const circ = () => { const t = tab(); if (!hasCirc()) throw new Error("Das Feature „Arduino-Schaltung“ ist nicht installiert."); return Circuit.normalize(t.el._circ()); };
  const pinsLocal = (t, props, r) => Circuit.DEFS[t].pins({ t, x: 0, y: 0, r: r || 0, props: Object.assign({}, Circuit.DEFS[t].props || {}, props || {}) });
  function apply(c, why) {
    const t = tab();
    if (CircuitEd._ed && CircuitEd._ed.el !== t.el) CircuitEd.follow(t.el);
    CircuitEd.setCirc(c);
    if (typeof Bench !== "undefined" && Bench.cur !== "circ") Bench.show("circ");
    if (why) KI.note(why);
  }
  // Ort „BB1:f10“ (Loch im Steckbrett) oder „uno:D13“ → Koordinaten
  function holePos(c, ort) {
    const m = String(ort || "").match(/^\s*([A-Za-z0-9]+)\s*[:|]\s*([A-Za-z0-9+−-]+)\s*$/);
    if (!m) throw new Error("Ort „" + ort + "“ verstehe ich nicht. Beispiel: \"BB1:f10\" (Steckbrett 1, Reihe f, Spalte 10).");
    const part = c.parts.find(p => p.id.toLowerCase() === m[1].toLowerCase());
    if (!part) throw new Error("Bauteil „" + m[1] + "“ gibt es nicht.");
    const q = Circuit.pinsOf(part).find(x => x.n.toLowerCase() === m[2].toLowerCase());
    if (!q) throw new Error(part.id + " hat keinen Anschluss „" + m[2] + "“.");
    return q;
  }
  function nextId(c, t) {
    const pre = Circuit.DEFS[t].prefix || t.toUpperCase();
    let n = 1; while (c.parts.some(p => p.id === pre + n)) n++;
    return pre + n;
  }
  function place(c, part, a) {
    const r = [0, 90, 180, 270].includes(+a.drehung) ? +a.drehung : part.r || 0;
    part.r = r;
    if (a.ort) {
      const h = holePos(c, a.ort), lp = pinsLocal(part.t, part.props, 0);
      const anchor = a.anker ? lp.find(q => q.n.toLowerCase() === String(a.anker).toLowerCase()) : lp[0];
      if (!anchor) throw new Error(part.t + " hat keinen Anschluss „" + a.anker + "“. Anschlüsse: " + lp.map(q => q.n).join(", "));
      const [dx, dy] = Circuit.rot(anchor.x, anchor.y, r);
      part.x = h.x - dx; part.y = h.y - dy;
    } else if (a.x != null && a.y != null) { part.x = Math.round(+a.x / 10) * 10; part.y = Math.round(+a.y / 10) * 10; }
  }
  // Wo stecken die Anschlüsse eines Bauteils und womit sind sie verbunden?
  function partInfo(c, part, topo) {
    topo = topo || Circuit.topology(c, { pressed: new Set() });
    const holes = new Map();
    c.parts.filter(p => p.t === "bb" || p.t === "uno").forEach(b => Circuit.pinsOf(b).forEach(q => holes.set(q.x + "," + q.y, b.id + ":" + q.n)));
    return Circuit.pinsOf(part).map(q => {
      const hole = part.t === "bb" || part.t === "uno" ? null : holes.get(q.x + "," + q.y);
      const net = topo.netPins[topo.netOf.get(q.key)] || [];
      const others = net.filter(o => o.key !== q.key && o.part.t !== "bb").map(o => o.part.id + ":" + o.n);
      return q.n + (hole ? " steckt in " + hole : " (frei, steckt nirgends)") + (others.length ? " → verbunden mit " + others.slice(0, 12).join(", ") : " → mit nichts verbunden");
    });
  }
  function describeCirc(c) {
    const topo = Circuit.topology(c, { pressed: new Set() }), lines = [];
    lines.push("Bauteile:");
    c.parts.forEach(p => {
      const props = Object.entries(p.props || {}).map(([k, v]) => k + "=" + v).join(", ");
      lines.push("- " + p.id + " (" + p.t + ", " + (Circuit.DEFS[p.t].title || p.t) + ")" + (p.label ? " „" + p.label + "“" : "") + " bei x=" + p.x + " y=" + p.y + (p.r ? " gedreht " + p.r + "°" : "") + (props ? " [" + props + "]" : ""));
      if (p.t !== "bb" && p.t !== "uno") partInfo(c, p, topo).forEach(l => lines.push("    " + l));
    });
    lines.push("Kabel:");
    c.wires.forEach(w => lines.push("- " + w.id + ": " + w.a.p + ":" + w.a.n + " ↔ " + w.b.p + ":" + w.b.n + (w.c ? " (" + w.c + ")" : "")));
    if (!c.wires.length) lines.push("(keine)");
    lines.push("Arduino-Pins mit Anschluss:");
    topo.io.filter(q => q.connected).forEach(q => lines.push("- " + q.n + " → " + topo.netPins[q.net].filter(o => o.part.t !== "bb" && o.key !== "uno|" + q.n).map(o => o.part.id + ":" + o.n).join(", ")));
    const gnd = [...topo.ground].flatMap(n => topo.netPins[n].filter(o => o.part.t !== "bb" && o.part.t !== "uno").map(o => o.part.id + ":" + o.n));
    lines.push("An GND: " + (gnd.join(", ") || "nichts"));
    const v5 = topo.netPins[topo.netOf.get("uno|5V")].filter(o => o.part.t !== "bb" && o.part.t !== "uno").map(o => o.part.id + ":" + o.n);
    lines.push("An 5V: " + (v5.join(", ") || "nichts"));
    return lines.join("\n");
  }
  function catalog() {
    return Object.entries(Circuit.DEFS).filter(([t]) => t !== "uno").map(([t, d]) => {
      const pins = pinsLocal(t, d.props, 0);
      return "- " + t + ": " + (d.title || t) + (d.props ? " · Eigenschaften " + JSON.stringify(d.props) : "") + " · Anschlüsse (Abstand in Raster 10, relativ zum ersten): " +
        (t === "bb" ? "Löcher a1…j30 (Spalte 1–30), Stromschienen tp1…tp30 (+ oben), tn1…tn30 (− oben), bp1…bp30 (+ unten), bn1…bn30 (− unten)" :
        pins.map(q => q.n + "(" + (q.x - pins[0].x) / 10 + "," + (q.y - pins[0].y) / 10 + ")").join(" "));
    }).join("\n") +
      "\nUno-Anschlüsse: D0…D13, A0…A5, 5V, 3V3, GND1, GND2, GND3, VIN, AREF, IOREF, RESET, SCL, SDA." +
      "\nSteckbrett: im selben Steckbrett sind a–e einer Spalte miteinander verbunden, ebenso f–j einer Spalte; jede Stromschiene (tp, tn, bp, bn) ist über die ganze Länge verbunden. " +
      "Ein Bauteil, dessen Anschluss genau auf einem Loch sitzt, ist damit verbunden. Eine Spalte entspricht 10 Einheiten, Reihen: tp 10, tn 20, a 40, b 50, c 60, d 70, e 80, f 100, g 110, h 120, i 130, j 140, bp 160, bn 170 (relativ zum Steckbrett)." +
      "\nLED-Farben: rot, gelb, grün, blau, weiß. Eine LED braucht einen Vorwiderstand (z. B. 220 Ω), Anode (a) zum Pin, Kathode (k) zu GND.";
  }

  /* ---------- Werkzeuge ---------- */
  const T = [];
  const tool = (level, name, description, properties, required, run) => T.push({ level, name, description, schema: { type: "object", properties: properties || {}, required: required || [] }, run });
  tool("sehen", "programm_lesen", "Liest das Programm (Assembler) im aktiven Tab mit Zeilennummern.", {}, [], () => { const t = tab(); return t.name + "\n" + numbered(Tabs.text(t)); });
  tool("sehen", "tabs_liste", "Listet alle offenen Tabs auf.", {}, [], () => Tabs.list.map(t => (t === Tabs.cur ? "* " : "  ") + t.name + " (" + (t.kind === "file" ? t.parts.join("/") : t.kind === "link" ? "live aus " + t.link.source : "nicht gespeichert") + ")").join("\n") || "(keine)");
  tool("sehen", "uebersetzen", "Übersetzt das Programm im aktiven Tab und meldet Fehler und Warnungen.", {}, [], () => check(Tabs.text(tab())).text);
  tool("dokument", "programm_schreiben", "Ersetzt das ganze Programm im aktiven Tab durch neuen Assembler-Code (Syntax wie Microchip Studio, ATmega328P). Danach wird es übersetzt und das Ergebnis gemeldet.",
    { code: { type: "string" } }, ["code"], a => { const t = tab(); setText(t, String(a.code)); KI.note("Programm geändert"); return check(String(a.code)).text; });
  tool("dokument", "programm_ersetzen", "Ändert eine Stelle im Programm des aktiven Tabs: ersetzt den Text „suchen“ (muss genau einmal vorkommen) durch „ersetzen“.",
    { suchen: { type: "string" }, ersetzen: { type: "string" } }, ["suchen", "ersetzen"], a => {
      const t = tab(), old = Tabs.text(t), n = old.split(a.suchen).length - 1;
      if (!a.suchen || n !== 1) throw new Error(n ? "Der Text kommt " + n + "-mal vor. Nimm mehr Umgebung dazu." : "Den Text gibt es im Programm nicht.");
      const text = old.replace(a.suchen, () => a.ersetzen);
      setText(t, text); KI.note("Programm geändert");
      return check(text).text;
    });
  tool("dokument", "neues_programm", "Legt ein neues Programm an und öffnet es als aktiven Tab (im Ordner als .asm-Datei, ohne Ordner als ungespeicherten Tab).",
    { name: { type: "string", description: "Dateiname, z. B. lauflicht.asm" }, code: { type: "string" } }, ["name", "code"], async a => {
      let name = cleanName(a.name) || "programm.asm"; if (!/\.(asm|s|inc)$/i.test(name)) name += ".asm";
      if (Files.root && HubFs) {
        let base = name.replace(/\.[^.]+$/, ""), ext = name.slice(base.length), n = 2;
        while (await Files.exists([name])) name = base + "_" + n++ + ext;
        await Files.write([name], String(a.code)); await Files.refresh(); await Tabs.openFile([name]);
      } else Tabs.newUntitled(String(a.code), name);
      KI.note(name + " angelegt");
      return "Geöffnet: " + name + "\n" + check(String(a.code)).text;
    });
  tool("dokument", "haltepunkte_setzen", "Setzt die Haltepunkte im aktiven Tab (Liste von Zeilennummern; leere Liste entfernt alle).",
    { zeilen: { type: "array", items: { type: "integer" } } }, ["zeilen"], a => { const t = tab(); Ed.setBps(t, (a.zeilen || []).map(Number)); KI.note("Haltepunkte gesetzt"); return "Haltepunkte: " + (Ed.bpLines(Tabs.stateOf(t)).join(", ") || "keine"); });
  tool("dokument", "simulation", "Steuert den Simulator wie die Knöpfe oben: start (übersetzen und laufen lassen / weiter), pause, schritt (Einzelschritt), ueber (Prozedurschritt), raus (Rücksprung), reset (neu laden).",
    { aktion: { type: "string", enum: ["start", "pause", "schritt", "ueber", "raus", "reset"] } }, ["aktion"], a => {
      tab(); AvrDebug.act({ start: "run", pause: "pause", schritt: "into", ueber: "over", raus: "out", reset: "reset" }[a.aktion] || "run");
      return "Simulator: " + a.aktion + (AvrDebug.isRunning && AvrDebug.isRunning() ? " (läuft)" : "");
    });
  if (hasCirc()) {
    tool("sehen", "schaltung_lesen", "Beschreibt die Schaltung des aktiven Programms: Bauteile mit Ort, wo jeder Anschluss steckt und womit er verbunden ist, Kabel, belegte Arduino-Pins.", {}, [], () => describeCirc(circ()));
    tool("sehen", "bauteile_katalog", "Listet alle Bauteilarten mit Anschlüssen und Eigenschaften und erklärt das Steckbrett. Vor dem Bauen einer eigenen Schaltung aufrufen.", {}, [], catalog);
    tool("dokument", "schaltung_aufbauen", "Baut automatisch eine fertig verkabelte Schaltung (Uno + Steckbrett) aus einer Liste einfacher Bauteile und ersetzt die vorhandene. Für LEDs, Taster, Potis und Summer an bestimmten Pins am schnellsten.",
      { bauteile: { type: "array", items: { type: "object", properties: {
        art: { type: "string", enum: ["led", "btn", "pot", "buz"], description: "led = LED mit 220 Ω, btn = Taster, pot = Potentiometer (an A0–A5), buz = Summer" },
        pin: { type: "string", description: "Arduino-Pin, z. B. D13 oder A0" },
        farbe: { type: "string", enum: ["rot", "gelb", "grün", "blau"] },
        pull: { type: "string", enum: ["up", "down"], description: "Taster: up = gegen GND mit internem Pull-up (Standard), down = gegen 5V mit 10 kΩ nach GND" } }, required: ["art", "pin"] } } }, ["bauteile"], a => {
        const needs = (a.bauteile || []).map(b => ({ kind: b.art, pin: String(b.pin || "").toUpperCase(), color: b.farbe, pull: b.pull }));
        const bad = needs.find(n => !Circuit.IO_BY_NAME[n.pin]); if (bad) throw new Error("Pin „" + bad.pin + "“ gibt es nicht (D0–D13, A0–A5).");
        apply(Circuit.build(needs), "Schaltung aufgebaut");
        return "Aufgebaut: " + needs.map(Circuit.describe).join("; ") + "\n\n" + describeCirc(circ());
      });
    tool("dokument", "schaltung_aus_code", "Leitet die nötigen Bauteile aus dem Programm ab (wie „✨ Aus dem Code“) und baut sie verkabelt auf. Ersetzt die vorhandene Schaltung.", {}, [], () => {
      const r = AvrAsm.assemble(Tabs.text(tab()));
      if (!r.ok) throw new Error("Das Programm hat noch Fehler:\n" + check(Tabs.text(tab())).text);
      const d = Circuit.derive(r);
      if (!d.needs.length) return d.notes[0] || "Das Programm benutzt keine Pins, für die ein Bauteil nötig wäre.";
      apply(Circuit.build(d.needs), "Schaltung aus dem Code aufgebaut");
      return "Aufgebaut: " + d.needs.map(Circuit.describe).join("; ");
    });
    tool("dokument", "bauteil_hinzufuegen", "Setzt ein Bauteil in die Schaltung. Mit „ort“ steckt sein Anschluss „anker“ (Standard: erster Anschluss) genau in dieses Loch, z. B. \"BB1:f10\". Ohne ort mit x/y (Raster 10). Gibt die belegten Löcher zurück.",
      { typ: { type: "string", description: "Bauteilart aus bauteile_katalog, z. B. led, res, btn, sw, pot, rgb, seg, buz, bb" }, ort: { type: "string" }, anker: { type: "string" }, x: { type: "number" }, y: { type: "number" },
        drehung: { type: "integer", enum: [0, 90, 180, 270] }, eigenschaften: { type: "object", description: "z. B. {\"color\":\"grün\"} oder {\"ohm\":220}" }, name: { type: "string" } }, ["typ"], a => {
        const t = String(a.typ || "").toLowerCase();
        if (!Circuit.DEFS[t] || t === "uno") throw new Error("Bauteilart „" + a.typ + "“ gibt es nicht. Siehe bauteile_katalog.");
        const c = clone(circ());
        const part = { id: nextId(c, t), t, x: 0, y: 0, r: 0, props: Object.assign({}, Circuit.DEFS[t].props || {}, a.eigenschaften || {}) };
        if (a.name) part.label = String(a.name);
        if (!a.ort && (a.x == null || a.y == null)) { const b = Circuit.bounds(c); part.x = Math.round(((b && b[2]) || 280) / 10) * 10 + 40; part.y = 0; }
        place(c, part, a);
        c.parts.push(part);
        apply(c, "Bauteil " + part.id + " hinzugefügt");
        return part.id + " gesetzt bei x=" + part.x + " y=" + part.y + ".\n" + partInfo(circ(), circ().parts.find(p => p.id === part.id)).join("\n");
      });
    tool("dokument", "bauteil_aendern", "Ändert ein Bauteil: neuer Ort (wie bei bauteil_hinzufuegen), Drehung, Eigenschaften (z. B. Farbe, Widerstand, Poti-Stellung pos 0–1, Schalterstellung) oder Name.",
      { id: { type: "string" }, ort: { type: "string" }, anker: { type: "string" }, x: { type: "number" }, y: { type: "number" }, drehung: { type: "integer", enum: [0, 90, 180, 270] }, eigenschaften: { type: "object" }, name: { type: "string" } }, ["id"], a => {
        const c = clone(circ()), part = c.parts.find(p => p.id === a.id);
        if (!part) throw new Error("Bauteil „" + a.id + "“ gibt es nicht.");
        if (a.eigenschaften) Object.assign(part.props, a.eigenschaften);
        if (a.name != null) part.label = String(a.name);
        if (a.ort || (a.x != null && a.y != null) || a.drehung != null) place(c, part, a);
        apply(c, "Bauteil " + part.id + " geändert");
        return partInfo(circ(), circ().parts.find(p => p.id === part.id)).join("\n");
      });
    tool("dokument", "bauteil_entfernen", "Entfernt Bauteile (und die Kabel an ihren Anschlüssen). Die Uno-Platine bleibt immer.",
      { ids: { type: "array", items: { type: "string" } } }, ["ids"], a => {
        const c = clone(circ()), ids = new Set((a.ids || []).filter(id => id !== "uno"));
        const missing = [...ids].filter(id => !c.parts.some(p => p.id === id)); if (missing.length) throw new Error("Gibt es nicht: " + missing.join(", "));
        c.parts = c.parts.filter(p => !ids.has(p.id)); c.wires = c.wires.filter(w => !ids.has(w.a.p) && !ids.has(w.b.p));
        apply(c, "Bauteile entfernt"); return "Entfernt: " + [...ids].join(", ");
      });
    tool("dokument", "kabel_verbinden", "Verbindet zwei Anschlüsse mit einem Kabel, z. B. von \"uno:D13\" nach \"BB1:j5\" oder \"uno:GND3\" nach \"BB1:bn1\".",
      { von: { type: "string" }, nach: { type: "string" }, farbe: { type: "string", description: "CSS-Farbe, z. B. #222 für GND, #e5383b für 5V" } }, ["von", "nach"], a => {
        const c = clone(circ()), A1 = holePos(c, a.von), B1 = holePos(c, a.nach);
        let n = 1; while (c.wires.some(w => w.id === "w" + n)) n++;
        c.wires.push({ id: "w" + n, a: { p: A1.part.id, n: A1.n }, b: { p: B1.part.id, n: B1.n }, c: a.farbe || "#2f7bff", pts: [] });
        apply(c, "Kabel verlegt"); return "Kabel w" + n + ": " + A1.part.id + ":" + A1.n + " ↔ " + B1.part.id + ":" + B1.n;
      });
    tool("dokument", "kabel_entfernen", "Entfernt Kabel anhand ihrer IDs (siehe schaltung_lesen).", { ids: { type: "array", items: { type: "string" } } }, ["ids"], a => {
      const c = clone(circ()), ids = new Set(a.ids || []), before = c.wires.length;
      c.wires = c.wires.filter(w => !ids.has(w.id));
      apply(c, "Kabel entfernt"); return (before - c.wires.length) + " Kabel entfernt.";
    });
    tool("dokument", "schaltung_leeren", "Entfernt alle Bauteile und Kabel (nur die Uno-Platine bleibt).", {}, [], () => { apply(Circuit.blank(), "Schaltung geleert"); return "Leer."; });
  }
  // Datei aus dem Ordner als Tab öffnen
  tool("ordner", "datei_oeffnen", "Öffnet eine Datei aus dem Ordner als aktiven Tab (z. B. ein anderes .asm-Programm).", { pfad: { type: "string" } }, ["pfad"], async a => {
    const p = String(a.pfad || "").split(/[\\/]+/).filter(Boolean);
    const t = await Tabs.openFile(p); if (!t) throw new Error("Konnte „" + a.pfad + "“ nicht öffnen.");
    KI.docChanged(); return "Geöffnet: " + p.join("/");
  });

  KI.register({
    app: "Assemblix", key: "assemblix",
    about: "Assemblix ist eine Arduino-Werkstatt: AVR-Assembler für den Arduino Uno (ATmega328P) mit der Syntax von Microchip Studio (.include \"m328pdef.inc\", .def, .equ, .org, Makros), " +
      "Simulator mit Debugger und eine virtuelle Schaltung mit Steckbrett, LEDs, Tastern, Potis, 7-Segment-Anzeige und Summer, an der das Programm live läuft. " +
      "Schreibe korrekten Assembler für den ATmega328P (16 MHz). Wenn du eine eigene Schaltung baust, schau zuerst in bauteile_katalog und prüfe am Ende mit schaltung_lesen, ob alle Anschlüsse richtig verbunden sind (LED mit Vorwiderstand, Kathode an GND).",
    hint: "Ich kann Programme schreiben und erklären, Fehler finden, die Simulation steuern und Schaltungen aufbauen.",
    doc: () => Tabs.cur ? Tabs.cur.name : null,
    view() {
      const t = Tabs.cur;
      if (!t) return "Kein Programm geöffnet." + (Files.root ? " Ordner: " + Files.root.name : "");
      let s = "Aktiver Tab: " + t.name + (t.kind === "link" ? " (live verbunden mit " + t.link.source + ")" : "") + "\nProgramm:\n" + numbered(Tabs.text(t)) + "\n\n" + check(Tabs.text(t)).text;
      if (hasCirc() && t.circ && !Circuit.isEmpty(t.circ)) s += "\n\nSchaltung:\n" + describeCirc(Circuit.normalize(t.circ));
      const bps = Ed.bpLines(Tabs.stateOf(t)); if (bps.length) s += "\nHaltepunkte in Zeile " + bps.join(", ");
      return s;
    },
    tools: T,
    snapshot() { const t = Tabs.cur; return t ? { t, text: Tabs.text(t), circ: t.circ ? clone(t.circ) : null } : null; },
    restore(s) {
      if (!s || !Tabs.list.includes(s.t)) throw new Error("Der Tab ist nicht mehr offen.");
      if (Tabs.cur !== s.t) Tabs.show(s.t);
      setText(s.t, s.text);
      if (hasCirc()) CircuitEd.setCirc(s.circ ? clone(s.circ) : Circuit.blank());
    },
    files: KI.hubFiles(async (p, removed) => { await Files.refresh(); if (!removed) { const t = Tabs.byPath(p); if (t && !t.dirty) await Tabs.recheck(); } })
  });
})();
