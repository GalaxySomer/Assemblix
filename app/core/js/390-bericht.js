"use strict";

/* ================= Baudrate, Zeiten und Zusammenfassung nach einem Lauf (gleich wie in Skriva) ================= */
function avrBaud(freq, d) {
  const ubrr = d[0xC4] | (d[0xC5] & 0x0F) << 8, u2x = d[0xC0] & 2, b = freq / ((u2x ? 8 : 16) * (ubrr + 1));
  const std = [300, 600, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 76800, 115200, 230400, 250000, 500000, 1000000, 2000000].find(x => Math.abs(b - x) / x < 0.03);
  return { ubrr, u2x, text: std ? std + " Baud" + (Math.abs(b - std) / std > 0.001 ? " (genau " + Math.round(b) + ", Abweichung " + (Math.abs(b - std) / std * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %)" : "") : Math.round(b) + " Baud" };
}
function fmtTime(s) {
  const f = (v, d) => v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (s >= 1) return f(s, 3) + " s";
  if (s >= 1e-3) return f(s * 1e3, 3) + " ms";
  return f(s * 1e6, 3) + " µs";
}

/* ================= Zusammenfassung nach einem Lauf ================= */
const AvrReport = (() => {
  const h2 = v => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
  const h4 = v => "0x" + v.toString(16).toUpperCase().padStart(4, "0");
  const b8 = v => "0b" + v.toString(2).padStart(8, "0");
  const signed = v => v > 127 ? v - 256 : v;
  function why2text(S, r, why, runMs) {
    const pc = S.cpu.pc, line = r.lineOf[pc] > 0 ? r.lineOf[pc] : null;
    const prevLine = (() => { for (let a = Math.min(pc, 0x3FFF); a >= 0; a--) if (r.lineOf[a] > 0) return r.lineOf[a]; return null; })();
    if (why === "loop") return ["Programm wartet in der Endlosschleife" + (line ? " in Zeile " + line : "") + " – fertig.", line];
    if (why === "break") return ["Angehalten bei BREAK" + (prevLine ? " in Zeile " + prevLine : "") + ".", prevLine];
    if (why === "limit") return ["Nach " + fmtTime(runMs / 1000) + " simulierter Zeit angehalten – das Programm läuft in einer Schleife weiter.", null];
    if (why === "user") return ["Vom Benutzer gestoppt.", null];
    if (why === "live") return ["Läuft endlos wie auf dem echten Arduino, bis du ■ Stopp drückst. Simuliert: " + fmtTime(S.cpu.cycles / S.freq) + ".", null];
    if (why === "stopped") return ["Endlos-Lauf nach " + fmtTime(S.cpu.cycles / S.freq) + " gestoppt.", null];
    if (why === "pc") {
      if (pc < 52 && pc % 2 === 0 && pc > 0) return ["Interrupt " + AvrAsm.VEC_NAMES[pc / 2] + " wurde ausgelöst, aber an Adresse " + h4(pc) + " steht kein Sprung (Vektor fehlt – „.org " + h4(pc) + "“ + rjmp einfügen).", null];
      return ["Programm ist über das Ende hinausgelaufen (PC = " + h4(pc) + ")" + (prevLine ? " nach Zeile " + prevLine : "") + ". Tipp: Am Ende eine Endlosschleife „ende: rjmp ende“ einbauen.", prevLine];
    }
    return [why, null];
  }
  function summary(S, r, why, runMs) {
    const out = [], d = S.cpu.data, cyc = S.cpu.cycles;
    out.push({ k: "note", t: "✓ Übersetzt: " + r.words + " Wörter = " + 2 * r.words + " Bytes Flash (" + (r.words / 0x4000 * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %)" + (r.dataUsed ? " · SRAM reserviert: " + r.dataUsed + " Bytes" : "") + "\n" });
    r.warnings.forEach(x => out.push({ k: "note", t: "Zeile " + x.line + ": Warnung: " + x.msg + "\n", line: x.line }));
    const [wt, wl] = why2text(S, r, why, runMs);
    out.push({ k: why === "pc" ? "err" : "note", t: wt + "\n", line: wl || undefined });
    out.push({ k: "note", t: "Laufzeit: " + cyc.toLocaleString("de-DE") + " Takte = " + fmtTime(cyc / S.freq) + " bei " + S.freq / 1e6 + " MHz\n\n" });
    const regs = [];
    for (let i = 0; i < 32; i++) if (d[i]) regs.push("r" + i + " = " + h2(d[i]) + " = " + d[i] + (d[i] > 127 ? " (" + signed(d[i]) + ")" : ""));
    out.push({ k: "out", t: "Register: " + (regs.length ? "\n  " + regs.join("\n  ") : "alle 0") + "\n" });
    const sreg = d[0x5F];
    out.push({ k: "out", t: "SREG:  I T H S V N Z C\n       " + [...b8(sreg).slice(2)].join(" ") + "\n" });
    const ptr = [["X", 26], ["Y", 28], ["Z", 30]].filter(([, i]) => d[i] | d[i + 1]).map(([n, i]) => n + " = " + h4(d[i] | d[i + 1] << 8));
    out.push({ k: "out", t: "SP = " + h4(S.cpu.SP) + (ptr.length ? " · " + ptr.join(" · ") : "") + " · PC = " + h4(S.cpu.pc) + "\n" });
    ["B", "C", "D"].forEach(p => {
      const [pin] = AvrSim.PORTS[p], ddr = d[pin + 1], port = d[pin + 2];
      if (ddr || port) out.push({ k: "out", t: "PORT" + p + " = " + b8(port) + " · DDR" + p + " = " + b8(ddr) + " · PIN" + p + " = " + b8(d[pin]) + "\n" });
    });
    if (d[0x24] & 0x20) out.push({ k: "out", t: "LED L (Pin 13 = PB5): " + (d[0x25] & 0x20 ? "AN 💡" : "aus") + "\n" });
    // Pin-Verlauf
    const byPin = {};
    S.pinLog.forEach(e => (byPin[e.pin] = byPin[e.pin] || []).push(e));
    const pins = Object.keys(byPin);
    if (pins.length) {
      let t = "\nPin-Verlauf (Ausgänge):\n";
      pins.slice(0, 8).forEach(p => {
        const ev = byPin[p];
        t += "  " + p + ": " + ev.slice(0, 10).map(e => (e.v ? "↑" : "↓") + fmtTime(e.t / S.freq)).join("  ") + (ev.length > 10 ? "  … (" + ev.length + " Wechsel)" : "");
        const ups = ev.filter(e => e.v).map(e => e.t);
        if (ups.length >= 3) {
          const per = (ups[ups.length - 1] - ups[1]) / (ups.length - 2) / S.freq;
          if (per > 0) t += "\n     ≈ " + (1 / per).toLocaleString("de-DE", { maximumFractionDigits: 3 }) + " Hz (Periode " + fmtTime(per) + ")";
        }
        t += "\n";
      });
      out.push({ k: "out", t });
    }
    if (r.dataUsed) {
      const n = Math.min(r.dataUsed, 64), row = [];
      for (let i = 0; i < n; i++) row.push(d[0x100 + i].toString(16).toUpperCase().padStart(2, "0"));
      let t = "\nSRAM ab 0x0100:";
      for (let i = 0; i < row.length; i += 16) t += "\n  " + h4(0x100 + i) + ": " + row.slice(i, i + 16).join(" ");
      out.push({ k: "out", t: t + (r.dataUsed > 64 ? "\n  …" : "") + "\n" });
    }
    if (S.serial.length) {
      out.push({ k: "note", t: "\nSerielle Ausgabe (" + avrBaud(S.freq, d).text + "):\n" });
      out.push({ k: "out", t: S.serialText().replace(/\r\n?/g, "\n").slice(-20000) + "\n" });
    }
    if (S.maxStackDepth > 0) out.push({ k: "note", t: "Stapel: höchstens " + S.maxStackDepth + " Bytes benutzt\n" });
    return out;
  }
  // Zusammenfassung der Schaltung nach ▶ Ausführen
  const SEG_DIGITS = { "abcdef": "0", "bc": "1", "abdeg": "2", "abcdg": "3", "bcfg": "4", "acdfg": "5", "acdefg": "6", "abc": "7", "abcdefg": "8", "abcdfg": "9", "abcefg": "A", "cdefg": "b", "adef": "C", "bcdeg": "d", "adefg": "E", "aefg": "F", "g": "-" };
  function circuit(rt) {
    const d = rt.frame(true), out = [], lines = [];
    const fin = d.cur;
    const pct = x => Math.round(x * 100) + " %";
    rt.circ.parts.forEach(p => {
      const L = Circuit.labelOf(p);
      if (p.t === "led") {
        const id = p.id + ":0", avg = d.led[id] || 0, mx = d.ledMax[id] || 0, now = fin.led[id] || 0;
        lines.push(L + " (" + p.props.color + "): " + (now > 0.0005 ? "leuchtet am Ende (" + (now * 1000).toFixed(1) + " mA)" : "am Ende aus") + (mx > 0.0005 ? " · im Mittel " + pct(avg / mx) + " der vollen Helligkeit" : " · hat nie geleuchtet"));
      } else if (p.t === "rgb") {
        lines.push(L + ": " + ["R", "G", "B"].map(c => c + " " + ((fin.led[p.id + ":" + c] || 0) * 1000).toFixed(1) + " mA").join(" · "));
      } else if (p.t === "seg") {
        const on = "abcdefg".split("").filter(k => (fin.led[p.id + ":" + k] || 0) > 0.0005).join("");
        lines.push(L + ": zeigt " + (on ? "„" + (SEG_DIGITS[on] || "?") + "“ (Segmente " + on + ")" : "nichts") + ((fin.led[p.id + ":dp"] || 0) > 0.0005 ? " mit Punkt" : ""));
      } else if (p.t === "buz") {
        const z = d.buz[p.id];
        lines.push(L + ": " + (z && z.on > 0.01 ? "war " + pct(z.on) + " der Zeit an" : "blieb still"));
      }
    });
    if (lines.length || d.warn.length) out.push({ k: "note", t: "\nSchaltung:\n" });
    if (lines.length) out.push({ k: "out", t: "  " + lines.join("\n  ") + "\n" });
    d.warn.forEach(w => out.push({ k: "err", t: "⚠ " + w + "\n" }));
    rt.detach();
    return out;
  }
  return { summary, circuit, why2text, h2, h4, b8 };
})();
