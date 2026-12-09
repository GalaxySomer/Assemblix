"use strict";

/* ================= Echter Arduino: suchen, prüfen, hochladen, serieller Monitor, Bauteil-Scan =================
   Alles läuft über window.hubArduino (HUB ab 2.6.0): avrdude und die serielle Schnittstelle sitzen im HUB. */
const Arduino = (() => {
  const A = HubArd;
  const root = $("tabArd");
  const st = {
    ports: [], port: prefs.get("ard-port", ""), info: {}, busy: "", ser: null, serBuf: "", serBaud: prefs.get("ard-baud", 9600),
    scanning: null, lastScan: 0
  };
  const BAUDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
  const PROBE_BAUD = 38400;
  const enc = new TextEncoder();

  root.innerHTML = `
<div class="ar-sec">
  <div class="ar-h">Verbindung</div>
  <div class="ar-row"><select class="ar-port" title="Anschluss (COM-Port)"></select><button class="btn sm ar-refresh" title="Anschlüsse neu suchen">↻</button></div>
  <div class="ar-board"><span class="ar-dot"></span><span class="ar-btext">Noch nicht gesucht</span></div>
  <div class="ar-acts">
    <button class="btn sm ar-check" title="Board über den Bootloader ansprechen und den Chip lesen (das Programm auf dem Arduino bleibt)">Board prüfen</button>
    <button class="btn sm primary ar-up" title="Programm aus dem aktiven Tab übersetzen und hochladen (Strg+U)">⚡ Programm hochladen</button>
    <button class="btn sm ar-scan" title="Board prüfen und angeschlossene Bauteile erkennen">🔍 Bauteile scannen</button>
  </div>
  <div class="ar-msg small" hidden></div>
</div>
<div class="ar-sec ar-scanres" hidden></div>
<div class="ar-sec ar-sersec">
  <div class="ar-h">Serieller Monitor <span class="ar-sstate small"></span></div>
  <div class="ar-row"><select class="ar-baud" title="Baudrate">${BAUDS.map(b => "<option" + (b === st.serBaud ? " selected" : "") + ">" + b + "</option>").join("")}</select>
    <button class="btn sm ar-conn">Verbinden</button><span class="spacer"></span><button class="btn sm ar-sclr" title="Ausgabe leeren">Leeren</button></div>
  <pre class="ar-ser"></pre>
  <div class="ar-row"><input class="in ar-sin" placeholder="An den Arduino senden (Enter) …" spellcheck="false" disabled><label class="small ar-nl"><input type="checkbox" checked> \\n</label></div>
</div>
<details class="ar-sec ar-logbox"><summary class="small">Protokoll (avrdude)</summary><pre class="ar-log"></pre></details>
<div class="ar-nohub small" hidden>Die Verbindung zum echten Arduino gibt es nur, wenn Assemblix im HUB (ab Version 2.6.0) läuft. Simulation, Schaltung und HEX-Export gehen auch so.</div>`;
  const q = s => root.querySelector(s);
  const chip = $("boardChip"), chipText = $("boardText");

  /* ---------- Anzeige ---------- */
  function log(t) { const p = q(".ar-log"); p.textContent = (p.textContent + t).slice(-40000); p.scrollTop = p.scrollHeight; }
  function msg(t, kind) { const m = q(".ar-msg"); m.hidden = !t; m.className = "ar-msg small" + (kind ? " " + kind : ""); m.innerHTML = t || ""; }
  function cur() { return st.ports.find(p => p.port === st.port) || null; }
  function render() {
    const sel = q(".ar-port");
    sel.innerHTML = st.ports.length ? st.ports.map(p => '<option value="' + esc(p.port) + '"' + (p.port === st.port ? " selected" : "") + ">" + esc(p.port + (p.board ? " · " + p.board : p.name && p.name !== p.port ? " · " + p.name : "")) + "</option>").join("") : "<option value=''>Kein Anschluss gefunden</option>";
    sel.disabled = !st.ports.length || !!st.busy;
    const p = cur(), inf = p && st.info[p.port];
    let t, k = "";
    if (!A) { t = "Nur im HUB verfügbar"; k = "off"; }
    else if (st.busy) { t = st.busy + " …"; k = "busy"; }
    else if (!p) { t = st.ports.length ? "Anschluss wählen" : "Kein Arduino angeschlossen"; k = "warn"; }
    else if (inf && inf.ok) { t = (p.board || "Arduino") + " · " + inf.chip + " an " + p.port; k = inf.supported ? "ok" : "warn"; }
    else if (inf && !inf.ok) { t = (p.board || p.name) + " an " + p.port + " antwortet nicht"; k = "warn"; }
    else { t = (p.board || p.name || "Gerät") + " an " + p.port; k = p.board && p.kind !== "" ? "ok" : "warn"; }
    q(".ar-btext").textContent = t;
    q(".ar-board").className = "ar-board " + k;
    chip.className = "board-chip " + (k === "ok" ? "ok" : k === "busy" ? "busy" : k === "warn" && st.ports.length ? "warn" : "");
    chipText.textContent = !A ? "Kein HUB" : st.busy ? st.busy + " …" : p ? (p.board ? p.board.replace(/^Arduino /, "") : "Gerät") + " · " + p.port : "Kein Arduino";
    chip.title = t;
    const dis = !A || !!st.busy || !p;
    ["ar-check", "ar-up", "ar-scan"].forEach(c => q("." + c).disabled = dis);
    $("btnUpload").disabled = !A || !!st.busy;
    q(".ar-conn").disabled = !A || (!p && !st.ser) || (!!st.busy && !st.ser);
    q(".ar-conn").textContent = st.ser ? "Trennen" : "Verbinden";
    q(".ar-sin").disabled = !(st.ser && st.ser.open);
    q(".ar-sstate").textContent = st.ser ? (st.ser.open ? "● verbunden, " + st.ser.baud + " Baud" : "verbinde …") : "";
    q(".ar-nohub").hidden = !!A;
  }
  function busy(what) { st.busy = what || ""; document.body.classList.toggle("ard-busy", !!what); render(); }

  /* ---------- Anschlüsse ---------- */
  let refreshing = null;
  async function refresh(quiet) {
    if (!A) { render(); return []; }
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const r = await A.ports();
      refreshing = null;
      if (!r.ok) { if (!quiet) msg("Anschlüsse ließen sich nicht lesen: " + esc(r.error), "err"); return st.ports; }
      st.ports = r.v || [];
      // bevorzugt: gemerkter Anschluss, sonst ein erkanntes Board, sonst der erste
      if (!st.ports.some(p => p.port === st.port)) {
        const best = st.ports.find(p => p.kind === "uno") || st.ports.find(p => p.board) || st.ports[0];
        st.port = best ? best.port : "";
      }
      render();
      return st.ports;
    })();
    return refreshing;
  }
  q(".ar-port").onchange = e => { st.port = e.target.value; prefs.set("ard-port", st.port); render(); };
  q(".ar-refresh").onclick = () => refresh();
  chip.onclick = () => { Bench.show("ard"); refresh(); };

  /* avrdude ab 7.x schreibt die Signatur als „1E 95 0F“ und ab 8.x gar nicht mehr, wenn sie zum Chip passt.
     Der HUB (bis 2.10) erkennt dann kein Board und probiert die nächste Baudrate, die natürlich scheitert.
     Darum jede Baudrate einzeln prüfen und das Protokoll selbst auswerten. */
  const CHIPS = { "1e950f": "ATmega328P", "1e9514": "ATmega328", "1e9516": "ATmega328PB", "1e9406": "ATmega168", "1e940b": "ATmega168P", "1e9801": "ATmega2560", "1e9587": "ATmega32U4" };
  function fromLog(log, port, baud) {
    const L = String(log || "");
    const m = /device signature\s*=\s*(?:0x)?\s*([0-9a-f]{2})\s*([0-9a-f]{2})\s*([0-9a-f]{2})/i.exec(L);
    let sig = m ? (m[1] + m[2] + m[3]).toLowerCase() : "";
    // keine Signatur, kein Fehler, avrdude fertig: Signatur passte zu -p m328p
    if (!sig && /done\.\s+Thank you/i.test(L) && !/error|not in sync|not responding|timeout|can'?t open|cannot open/i.test(L)) sig = "1e950f";
    if (!sig || sig === "ffffff" || sig === "000000") return null;
    return { ok: true, port, baud, signature: sig, chip: CHIPS[sig] || "unbekannter Chip (0x" + sig + ")", supported: sig === "1e950f" || sig === "1e9514" };
  }
  async function readBoard(port) {
    let last = null;
    for (const baud of [115200, 57600]) {
      const r = await A.check({ port, bauds: [baud] });
      if (!r.ok || r.v.ok) return r;
      const v = fromLog(r.v.log, port, baud);
      if (v) return { ok: true, v };
      last = r;
    }
    return last;
  }
  async function check(quiet) {
    const p = cur();
    if (!p) return null;
    const wasOpen = await closeSerialFor(p.port);
    busy("Board prüfen");
    log("\n— Board prüfen an " + p.port + " —\n");
    const r = await readBoard(p.port);
    busy("");
    if (!r.ok) { msg(esc(r.error), "err"); reopen(wasOpen); return null; }
    st.info[p.port] = r.v;
    if (!r.v.ok) { if (!quiet) msg("✗ Kein Bootloader antwortet an " + esc(p.port) + ". " + esc(explain(r.v.log || "", p.port)), "err"); }
    else if (!r.v.supported) msg("Am Anschluss hängt ein " + esc(r.v.chip) + ". Assemblix simuliert und übersetzt für den ATmega328P (Arduino Uno, Nano) – für dieses Board passt das Programm nicht.", "warn");
    else if (!quiet) msg("✓ " + esc((p.board || "Arduino") + " mit " + r.v.chip) + " gefunden (Bootloader " + r.v.baud + " Baud).", "ok");
    render();
    reopen(wasOpen);
    return r.v;
  }

  /* ---------- Hochladen ---------- */
  async function upload(tab, hexOverride, label) {
    if (!A) { toast("Hochladen geht nur im HUB."); return false; }
    tab = tab || Tabs.cur;
    let hex = hexOverride;
    if (!hex) {
      if (!tab) { toast("Kein Programm offen."); return false; }
      const r = AvrAsm.assemble(Tabs.text(tab));
      if (!r.ok) {
        Out.head(tab.name + " übersetzen");
        r.errors.forEach(e => Out.write("Zeile " + e.line + ": " + e.msg, "err", e.line));
        Panel.open("out");
        toast("Der Code hat Fehler – erst korrigieren, dann hochladen.", 3500);
        return false;
      }
      hex = AvrAsm.hex(r);
    }
    if (!st.ports.length || !cur()) await refresh(true);
    let p = cur();
    if (!p) { Bench.show("ard"); msg("Kein Arduino gefunden. USB-Kabel einstecken, dann ↻.", "err"); return false; }
    if (st.ports.length > 1 && !prefs.get("ard-port", "")) {
      Bench.show("ard"); msg("Mehrere Anschlüsse gefunden – bitte oben den richtigen wählen und nochmal hochladen.", "warn");
      prefs.set("ard-port", st.port); return false;
    }
    let inf = st.info[p.port];
    if (!inf || !inf.ok) { inf = await check(true); if (!inf || !inf.ok) { Bench.show("ard"); return false; } }
    if (!inf.supported) { Bench.show("ard"); return false; }
    const wasOpen = await closeSerialFor(p.port);
    busy("Hochladen");
    log("\n— " + (label || tab.name) + " hochladen an " + p.port + " —\n");
    const t0 = Date.now();
    const r = await A.flash({ port: p.port, hex, baud: inf.baud || 115200 });
    busy("");
    const ok = r.ok && r.v && r.v.code === 0;
    if (ok) {
      if (!hexOverride) { msg("✓ " + esc(tab.name) + " läuft jetzt auf dem Arduino (" + ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",") + " s).", "ok"); toast("⚡ Läuft auf dem Arduino"); }
    } else {
      const L = r.ok ? r.v.log || "" : r.error;
      msg("✗ Hochladen fehlgeschlagen. " + esc(explain(L, p.port) || "Details im Protokoll unten."), "err");
      q(".ar-logbox").open = true;
      Bench.show("ard");
    }
    render();
    if (ok && wasOpen && !hexOverride) setTimeout(() => reopen(wasOpen), 600);
    return ok;
  }
  function explain(log, port) {
    const L = String(log);
    if (/avrdude fehlt|nicht gefunden|ENOENT/i.test(L)) return "avrdude wurde nicht gefunden. Im HUB bei Assemblix „Reparieren“ wählen.";
    if (/gerade offen|beschäftigt/i.test(L)) return L;
    if (/can'?t open device|could not open|cannot open port|unable to open port|ser_open\(\)|access is denied|zugriff verweigert|permission denied/i.test(L)) return "Der Anschluss " + port + " lässt sich nicht öffnen. Ist noch ein anderes Programm (Arduino IDE, Microchip Studio, ein serieller Monitor) mit dem Arduino verbunden?" + (/permission denied/i.test(L) ? " Unter Linux muss der Benutzer in der Gruppe „dialout“ sein." : "");
    if (/not in sync|not responding|stk500_getsync|stk500_recv|protocol expects sync|timeout/i.test(L)) return "Der Arduino antwortet nicht. Meist ist es der falsche Anschluss, oder ein Nachbau mit altem Bootloader (57600 Baud). Hilft das nicht, kurz die Reset-Taste drücken und gleich nochmal versuchen.";
    if (/signature.*(mismatch|doesn'?t match|expected)/i.test(L)) return "Am Anschluss hängt ein anderer Chip als der ATmega328P.";
    if (/verification error|mismatch at/i.test(L)) return "Beim Prüfen nach dem Schreiben stimmte der Flash nicht. Nochmal versuchen, eventuell mit einem anderen USB-Kabel.";
    return "";
  }

  /* ---------- Serielle Verbindung ---------- */
  if (A) A.onLog(t => log(t));
  if (A) A.onSerial(ev => {
    const s = st.ser;
    if (!s || ev.id !== s.id) return;
    if (ev.kind === "open") { s.open = true; render(); if (s.onOpen) s.onOpen(); }
    else if (ev.kind === "data") { const t = ev.data || ""; if (s.onData) s.onData(t); else serOut(t); }
    else if (ev.kind === "error") { serOut("\n[Fehler: " + (ev.text || "") + "]\n"); if (!s.open) msg("Serielle Verbindung fehlgeschlagen: " + esc(ev.text || ""), "err"); }
    else if (ev.kind === "close") { st.ser = null; render(); if (s.onClose) s.onClose(); }
  });
  function serOut(t) {
    const pre = q(".ar-ser");
    st.serBuf = (st.serBuf + t.replace(/\r\n?/g, "\n")).slice(-30000);
    const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    pre.textContent = st.serBuf;
    if (atEnd) pre.scrollTop = pre.scrollHeight;
  }
  async function openSerial(baud, hooks) {
    const p = cur();
    if (!A || !p) return null;
    if (st.ser) await closeSerial();
    const r = await A.serialOpen({ port: p.port, baud });
    if (!r.ok) { msg("Serielle Verbindung: " + esc(r.error), "err"); return null; }
    st.ser = Object.assign({ id: r.v, port: p.port, baud, open: false }, hooks || {});
    render();
    return st.ser;
  }
  function closeSerial() {
    const s = st.ser;
    if (!s) return Promise.resolve();
    return new Promise(res => {
      const prev = s.onClose;
      s.onClose = () => { if (prev) prev(); res(); };
      A.serialClose(s.id);
      setTimeout(() => { if (st.ser === s) { st.ser = null; render(); } res(); }, 2500);
    });
  }
  // vor avrdude: offenen Monitor schließen und danach wieder öffnen
  async function closeSerialFor(port) {
    if (!st.ser || st.ser.port !== port) return null;
    const was = { baud: st.ser.baud, hooks: st.ser.onData ? null : {} };
    await closeSerial();
    await new Promise(r => setTimeout(r, 300));
    return was.hooks ? was : null;
  }
  function reopen(was) { if (was) openSerial(was.baud); }
  q(".ar-conn").onclick = () => st.ser ? closeSerial() : openSerial(+q(".ar-baud").value);
  q(".ar-baud").onchange = e => { st.serBaud = +e.target.value; prefs.set("ard-baud", st.serBaud); if (st.ser && !st.ser.onData) openSerial(st.serBaud); };
  q(".ar-sclr").onclick = () => { st.serBuf = ""; q(".ar-ser").textContent = ""; };
  q(".ar-sin").addEventListener("keydown", e => {
    if (e.key !== "Enter" || !st.ser || !st.ser.open) return;
    const t = e.target.value + (q(".ar-nl input").checked ? "\n" : "");
    A.serialWrite(st.ser.id, t);
    serOut(t.replace(/^/, "› ").replace(/\n?$/, "\n"));
    e.target.value = "";
  });

  /* ---------- Bauteil-Scan ---------- */
  // Prüfprogramm: nur Pull-ups an und aus, kein Pin wird Ausgang (siehe data/arduino_sonde.asm)
  let probeHex = null;
  function probe() {
    if (probeHex) return probeHex;
    const el = document.getElementById("arduino_sonde");
    const r = AvrAsm.assemble(el ? el.textContent : "");
    if (!r.ok) throw new Error("Prüfprogramm fehlerhaft: " + r.errors.map(e => e.line + ": " + e.msg).join(", "));
    return (probeHex = AvrAsm.hex(r));
  }
  // Pin-Liste in der Reihenfolge der Sonde: PIND (D0–D7), PINB (D8–D13), PINC (A0–A5)
  const PINS = [];
  for (let i = 2; i < 8; i++) PINS.push({ n: "D" + i, reg: 0, bit: i });
  for (let i = 0; i < 6; i++) PINS.push({ n: "D" + (8 + i), reg: 1, bit: i });
  for (let i = 0; i < 6; i++) PINS.push({ n: "A" + i, reg: 2, bit: i, ch: i });
  function parseLine(l) {
    const m = /^S ([0-9A-F]{6}) ([0-9A-F]{6}) ([0-9A-F]{12}) ([0-9A-F]{12})$/.exec(l.trim());
    if (!m) return null;
    const h = (s, n) => [...Array(n)].map((_, i) => parseInt(s.substr(i * 2, 2), 16));
    return { pu: h(m[1], 3), fl: h(m[2], 3), apu: h(m[3], 6), afl: h(m[4], 6) };
  }
  // Auswertung aller Messungen
  function interpret(samples) {
    const out = [];
    if (!samples.length) return out;
    const ledColor = v => v < 1.8 ? "rot" : v < 2.05 ? "gelb" : v < 2.4 ? "grün" : "blau";
    PINS.forEach(p => {
      const pu = samples.map(s => (s.pu[p.reg] >> p.bit) & 1);
      const lo = pu.filter(x => !x).length, hi = pu.length - lo;
      if (p.ch != null) {
        const a = samples.map(s => s.apu[p.ch] * 5 / 255), af = samples.map(s => s.afl[p.ch] * 5 / 255);
        const amin = Math.min(...a), amax = Math.max(...a), avg = a.reduce((x, y) => x + y, 0) / a.length;
        const fmin = Math.min(...af), fmax = Math.max(...af), favg = af.reduce((x, y) => x + y, 0) / af.length;
        if (amax < 4.7) {
          // etwas hält die Spannung trotz Pull-up unten
          if (amax - amin > 0.5 || fmax - fmin > 0.5) {
            if (lo && hi && amax > 4.5 && amin < 0.5) out.push({ kind: "btn", pin: p.n, pull: "up", why: "springt beim Drücken zwischen 5 V und 0 V" });
            else out.push({ kind: "pot", pin: p.n, why: "Spannung ändert sich (" + fmtV(fmin) + " … " + fmtV(fmax) + ")" });
          } else if (avg > 1.3 && avg < 3.4 && Math.abs(favg - avg) > 0.4) out.push({ kind: "led", pin: p.n, color: ledColor(avg), guess: true, why: "Durchlassspannung ≈ " + fmtV(avg) + " (LED nach GND?)" });
          else if (Math.abs(favg - avg) < 0.3 && avg > 0.3 && avg < 4.7) out.push({ kind: "pot", pin: p.n, why: "feste Spannung ≈ " + fmtV(avg) + " (Poti oder Sensor)" });
          else if (avg <= 0.3) out.push({ kind: "led", pin: p.n, guess: true, why: "liegt fest auf 0 V (LED, Bauteil nach GND oder Kurzschluss)" });
        }
        return;
      }
      if (lo && hi) {
        if (lo <= hi) out.push({ kind: "btn", pin: p.n, pull: "up", why: "wurde " + lo + "× nach GND gezogen" });
        else out.push({ kind: "btn", pin: p.n, pull: "down", why: "wurde " + hi + "× nach 5V gezogen" });
      } else if (!hi) out.push({ kind: "led", pin: p.n, guess: true, why: "zieht den Pull-up nach unten (LED nach GND?)" });
    });
    let li = 0;
    out.forEach(x => { if (x.kind === "led" && !x.color) x.color = ["rot", "gelb", "grün", "blau"][li++ % 4]; });
    return out;
  }
  const fmtV = v => v.toLocaleString("de-DE", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + " V";

  async function scan() {
    Bench.show("ard");
    if (!A) { msg("Der Scan braucht den HUB (ab 2.6.0).", "err"); return; }
    if (st.busy) return;
    msg("Suche Anschlüsse …");
    await refresh(true);
    const p = cur();
    if (!p) { msg("<b>Kein Arduino gefunden.</b> USB-Kabel einstecken (ein reines Ladekabel reicht nicht) und dann ↻ oder nochmal scannen.", "err"); return; }
    msg("Prüfe " + esc(p.port) + " …");
    const inf = await check(true);
    if (!inf || !inf.ok) { msg("✗ An " + esc(p.port) + " antwortet kein Arduino-Bootloader. " + esc(explain((inf && inf.log) || "", p.port)), "err"); return; }
    if (!inf.supported) return;
    msg("✓ " + esc((p.board || "Arduino") + " mit " + inf.chip) + " an " + esc(p.port) + ".", "ok");
    const go = await ask("Bauteile erkennen", [], "Prüfprogramm laden und scannen", {
      text: "Assemblix kann erkennen, was an den Pins hängt. Dafür lädt es ein kleines Prüfprogramm auf den Arduino. <b>Das Programm, das gerade auf dem Arduino ist, wird dabei überschrieben.</b><br><br>Das Prüfprogramm schaltet keinen Pin als Ausgang, es misst nur mit den schwachen internen Pull-ups. Während des Scans (ca. 8 Sekunden) bitte <b>jeden Taster ein paarmal drücken</b> und <b>jedes Poti einmal drehen</b>.",
      cancel: "Nur Board prüfen"
    });
    if (!go) return;
    let hex;
    try { hex = probe(); } catch (e) { msg(esc(e.message), "err"); return; }
    msg("Prüfprogramm wird hochgeladen …");
    const ok = await upload(null, hex, "Prüfprogramm");
    if (!ok) return;
    const samples = [];
    let buf = "", hello = false;
    const secs = 8;
    busy("Scan");
    const box = q(".ar-scanres");
    box.hidden = false;
    box.innerHTML = '<div class="ar-h">Scan läuft</div><div class="ar-prog"><i></i></div><div class="small ar-live">Warte auf das Prüfprogramm …</div><div class="small muted">Jetzt Taster drücken und Potis drehen.</div>';
    await new Promise(res => {
      let t0 = 0, timer = 0;
      const finish = () => { clearInterval(timer); closeSerial().then(res); };
      openSerial(PROBE_BAUD, {
        onOpen: () => { t0 = Date.now(); timer = setInterval(() => {
          const f = Math.min(1, (Date.now() - t0) / (secs * 1000));
          const bar = box.querySelector(".ar-prog i"); if (bar) bar.style.width = (f * 100).toFixed(0) + "%";
          if (f >= 1 || (!hello && Date.now() - t0 > 5000 && !samples.length)) finish();
        }, 150); },
        onData: t => {
          buf += t;
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const l = buf.slice(0, i); buf = buf.slice(i + 1);
            if (/ASSEMBLIX-SONDE/.test(l)) hello = true;
            const s = parseLine(l);
            if (s) { samples.push(s); const live = interpret(samples); const el = box.querySelector(".ar-live"); if (el) el.textContent = samples.length + " Messungen · " + (live.length ? live.map(x => KIND[x.kind] + " " + x.pin).join(", ") : "noch nichts erkannt"); }
          }
        },
        onClose: () => { clearInterval(timer); res(); }
      }).then(s => { if (!s) res(); });
    });
    busy("");
    if (!samples.length) { box.hidden = true; msg("✗ Das Prüfprogramm hat nichts gesendet. Nochmal versuchen; hilft das nicht, kurz Reset drücken.", "err"); return; }
    const found = interpret(samples);
    msg("✓ Scan fertig: " + samples.length + " Messungen, " + (found.length ? found.length + " Bauteil" + (found.length > 1 ? "e" : "") + " erkannt." : "nichts erkannt.") + " Auf dem Arduino läuft jetzt das Prüfprogramm, bis du ein eigenes hochlädst.", "ok");
    showResult(found, p, inf);
  }
  const KIND = { led: "LED", btn: "Taster", pot: "Poti", buz: "Summer" };
  function showResult(found, p, inf) {
    const box = q(".ar-scanres");
    box.hidden = false;
    const row = (x, i) => '<div class="ar-item" data-i="' + i + '"><input type="checkbox" checked><select class="ar-kind">' + Object.entries(KIND).map(([k, n]) => '<option value="' + k + '"' + (k === x.kind ? " selected" : "") + ">" + n + "</option>").join("") + '</select><b>' + esc(x.pin) + '</b><small>' + esc(x.why || "") + (x.guess ? " · vermutet" : "") + "</small></div>";
    box.innerHTML = '<div class="ar-h">Gefunden an ' + esc(p.port) + "</div>" +
      (found.length ? '<div class="ar-items">' + found.map(row).join("") + "</div>" : '<div class="small">Keine Bauteile erkannt. Hängen sie an den Pins D2–D13 und A0–A5? Taster während des Scans drücken, Potis drehen.</div>') +
      '<div class="small muted ar-note">LEDs mit Vorwiderstand erkennt der Scan nur als Vermutung, Summer gar nicht sicher (sie verhalten sich ohne Strom wie ein offener Pin). Bei Bedarf hier anpassen oder in der Schaltung ergänzen.</div>' +
      '<div class="ar-row"><select class="ar-addpin"><option value="">＋ Pin hinzufügen …</option>' + PINS.map(x => "<option>" + x.n + "</option>").join("") + '</select><span class="spacer"></span><button class="btn sm primary ar-open">Schaltung öffnen</button></div>';
    const items = found.slice();
    box.querySelector(".ar-addpin").onchange = e => { const n = e.target.value; if (!n) return; items.push({ kind: "led", pin: n, color: "rot", why: "von Hand" }); showResult(items, p, inf); };
    box.querySelector(".ar-open").onclick = () => {
      const needs = [];
      box.querySelectorAll(".ar-item").forEach(r => {
        if (!r.querySelector("input").checked) return;
        const x = Object.assign({}, items[+r.dataset.i], { kind: r.querySelector(".ar-kind").value });
        if (x.kind === "btn" && !x.pull) x.pull = "up";
        needs.push(x);
      });
      openCircuit(needs, p, inf);
    };
  }
  // neues Programm mit der erkannten Schaltung
  function openCircuit(needs, p, inf) {
    const circ = Circuit.build(needs);
    const tab = Tabs.newUntitled(starter(needs, p, inf), "arduino_scan.asm");
    tab.circ = circ;
    CircuitEd.follow(null); CircuitEd.follow(tab.el);
    Bench.show("circ");
    setTimeout(() => CircuitEd.fit(), 60);
    toast("Schaltung aus dem Scan geöffnet – F5 startet die Simulation, Strg+U lädt aufs Board.", 5000);
  }
  function starter(needs, p, inf) {
    const io = n => Circuit.IO_BY_NAME[n];
    const L = [];
    L.push("; Erkannt mit dem Arduino-Scan: " + (p.board || "Arduino") + " (" + inf.chip + ") an " + p.port);
    needs.forEach(x => L.push(";   " + Circuit.describe(x)));
    L.push('.include "m328pdef.inc"', "", ".org 0x0000", "    rjmp reset", "", "reset:",
      "    ldi r16, high(RAMEND)", "    out SPH, r16", "    ldi r16, low(RAMEND)", "    out SPL, r16");
    needs.forEach(x => {
      const q = io(x.pin); if (!q) return;
      if (x.kind === "led" || x.kind === "buz") L.push("    sbi DDR" + q.port + ", DD" + q.port + q.bit + "          ; " + x.pin + " als Ausgang (" + KIND[x.kind] + ")");
      if (x.kind === "btn" && x.pull !== "down") L.push("    sbi PORT" + q.port + ", PORT" + q.port + q.bit + "        ; Pull-up für den Taster an " + x.pin);
    });
    if (needs.some(x => x.kind === "pot")) L.push("    ldi r16, (1<<REFS0)|(1<<ADLAR)", "    sts ADMUX, r16                ; ADC: Referenz 5 V, Ergebnis linksbündig", "    ldi r16, (1<<ADEN)|(1<<ADPS2)|(1<<ADPS1)|(1<<ADPS0)", "    sts ADCSRA, r16");
    L.push("", "loop:", "    ; hier kommt dein Programm hin", "    rjmp loop", "");
    return L.join("\n");
  }

  root.querySelector(".ar-refresh").title = "Anschlüsse neu suchen";
  q(".ar-check").onclick = () => check(false);
  q(".ar-up").onclick = () => upload(Tabs.cur);
  q(".ar-scan").onclick = () => scan();
  $("btnUpload").onclick = () => upload(Tabs.cur);
  // beim Start und wenn das Fenster wieder aktiv wird nach Boards schauen (nicht während avrdude läuft)
  if (A) {
    setTimeout(() => refresh(true), 600);
    window.addEventListener("focus", () => { if (!st.busy && Date.now() - (st.lastFocus || 0) > 3000) { st.lastFocus = Date.now(); refresh(true); } });
    setInterval(() => { if (!st.busy && !document.hidden && Bench.is("ard") && !st.ports.length) refresh(true); }, 5000);
  }
  render();
  return { scan, upload, refresh, check, interpret, parseLine, _st: st, openCircuit };
})();
