"use strict";

/* ================= AVR-Assembler für CodeMirror: Farben, Vorschläge, Erklärung beim Überfahren, Fehlerprüfung =================
   Gleiche Datei in Assemblix und Codia. Braucht CM (CodeMirror mit StreamLanguage) und AvrAsm (Assembler). */
const AvrLang = (() => {
  const C = window.CM;
  const MN = new Set(AvrAsm.MNEMONICS);
  const REG = /^r([12]?\d|3[01])$/i;
  const PTR = /^[xyz]$/i;
  const language = C.StreamLanguage.define({
    name: "avr-asm",
    startState: () => ({ col0: true, afterMn: false }),
    token(stream, st) {
      if (stream.sol()) { st.afterMn = false; }
      if (stream.eatSpace()) return null;
      const ch = stream.peek();
      if (ch === ";" || stream.match("//")) { stream.skipToEnd(); return "comment"; }
      if (stream.match("/*")) { while (!stream.eol() && !stream.match("*/")) stream.next(); return "comment"; }
      if (ch === '"' || ch === "'") { stream.next(); let esc = false, c; while ((c = stream.next()) != null) { if (c === ch && !esc) break; esc = !esc && c === "\\"; } return "string"; }
      if (stream.match(/^\.[A-Za-z]+/)) return "meta";
      if (stream.match(/^#\s*[a-z]+/i)) return "meta";
      if (stream.match(/^(0x[0-9a-f]+|\$[0-9a-f]+|0b[01]+|[0-9]+)\b/i)) return "number";
      const w = stream.match(/^[A-Za-z_][\w]*/);
      if (w) {
        const word = w[0];
        if (stream.peek() === ":") { stream.next(); return "labelName"; }
        if (!st.afterMn && MN.has(word.toLowerCase())) { st.afterMn = true; return "keyword"; }
        if (REG.test(word) || PTR.test(word)) return "variableName.standard";
        if (/^(low|high|byte[1-4]|lwrd|hwrd|page|exp2|log2)$/i.test(word) && stream.peek() === "(") return "variableName.function";
        if (AvrAsm.DEF[word.toUpperCase()] != null) return "className";
        return "variableName";
      }
      if (stream.match(/^[-+*\/&|^~<>=!%(),]/)) return "operator";
      stream.next();
      return null;
    },
    languageData: { commentTokens: { line: ";" }, indentOnInput: /^\s*[A-Za-z_]\w*:$/ }
  });

  /* Vorschläge: Befehle mit Kurzbeschreibung, Direktiven, Register, I/O-Namen, eigene Marken */
  const KIND = { kw: "keyword", local: "variable", bi: "constant", snip: "text" };
  function complete(ctx) {
    const src = ctx.state.doc.toString();
    const s = AvrAsm.suggest(src, ctx.pos);
    if (!s || (!s.prefix && !ctx.explicit)) return null;
    return {
      from: ctx.pos - s.prefix.length,
      options: s.items.map(it => {
        const d = it.k === "kw" && AvrAsm.DOC[it.w];
        return { label: it.w, type: KIND[it.k] || "text", detail: d ? d[0] : it.k === "bi" && /^r\d/i.test(it.w) ? "Register" : it.k === "local" ? "eigener Name" : "", info: d ? d[1] : undefined };
      }),
      validFor: /^[\w.]*$/
    };
  }
  // Erklärung des Befehls unter der Maus (wie in Microchip Studio)
  const hover = C.hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const d = AvrAsm.docFor(view.state.doc.toString(), pos);
    if (!d) return null;
    const m = new RegExp("\\b" + d.mn + "\\b", "i").exec(line.text);
    if (!m || pos < line.from + m.index || pos > line.from + m.index + m[0].length) return null;
    return { pos: line.from + m.index, end: line.from + m.index + m[0].length, above: true, create() {
      const dom = document.createElement("div");
      dom.className = "avr-tip";
      dom.innerHTML = "<b>" + esc(d.mn) + (d.syntax ? " " + esc(d.syntax) : "") + "</b><div>" + esc(d.text) + "</div>" + (d.op ? '<code>' + esc(d.op) + "</code>" : "") +
        '<small>Flags: ' + esc(d.flags) + " · Takte: " + esc(d.cycles) + "</small>";
      return { dom };
    } };
  });
  // Fehler und Warnungen des Assemblers als Markierungen im Editor
  function diagnostics(src) {
    const r = AvrAsm.assemble(src);
    const list = r.errors.map(x => ({ line: x.line, message: x.msg, severity: "error" })).concat(r.warnings.map(x => ({ line: x.line, message: x.msg, severity: "warning" })));
    return { r, list };
  }
  const isAsm = name => /\.(asm|s|inc)$/i.test(name || "");
  return { language, support: () => new C.LanguageSupport(language, [language.data.of({ autocomplete: complete })]), hover, complete, diagnostics, isAsm };
})();
