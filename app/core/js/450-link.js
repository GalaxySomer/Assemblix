"use strict";

/* ================= Live-Verbindung zu Skriva und Codia über den HUB =================
   Skriva schickt einen Assembler-Block („◈ Assemblix“) mit Schaltung und Haltepunkten, Codia eine .asm-Datei.
   Jede Änderung hier (Code, Schaltung, Haltepunkte) geht sofort zurück, Änderungen dort kommen sofort hierher.
   „⚡ Auf Arduino“ in Skriva kommt mit action: "upload" und öffnet gleich das Hochladen. */
const Link = {
  tabs() { return Tabs.list.filter(t => t.link); },
  receive(job) {
    const b = job.block || {};
    let tab = Tabs.byJob(job.id);
    const source = job.source || "Skriva", app = job.sourceId || source.toLowerCase();
    const key = job.data && typeof job.data.key === "string" ? job.data.key : "";
    // dieselbe Datei / derselbe Block noch einmal geschickt: vorhandenen Tab weiterverwenden
    const again = !tab && key ? this.tabs().find(t => t.link.app === app && t.link.key === key) : null;
    if (again) {
      tab = again;
      Object.assign(tab.link, { job: job.id, gone: false, sig: "", note: job.note || tab.link.note });
    }
    if (!tab) {
      const zd = b.type === "zahlen" && typeof ZahlenDoc !== "undefined" ? ZahlenDoc.normalize(b.doc) : null;   // Zahlensystem-Block aus Skriva
      tab = Tabs.make(zd ? { kind: "link", name: job.name || "Zahlensysteme", text: ZahlenDoc.stringify(zd), zahlen: zd }
        : { kind: "link", name: job.name || "Assembler-Block", text: String(b.src || ""), bps: Array.isArray(b.bps) ? b.bps : [] });
      tab.link = { job: job.id, source, app, key, note: job.note || "", gone: false, last: String(b.src || ""), stdin: b.stdin || "" };
      // .asm-Datei aus Codia im gemeinsamen Ordner: Schaltung liegt daneben als .schaltung-Datei
      const file = job.data && Array.isArray(job.data.file) ? job.data.file.map(String) : null;
      if (file && Files.root && !b.circuit && file.every(x => x && !/[\\/]/.test(x) && x !== "..")) {
        tab.link.side = Files.side(file);
        Files.read(tab.link.side).then(r => { tab.circ = Circuit.normalize(JSON.parse(r.text)); if (typeof CircuitEd !== "undefined") CircuitEd.blockChanged(tab.el); }).catch(() => {});
      }
      if (b.circuit && typeof Circuit !== "undefined") { try { tab.circ = Circuit.normalize(JSON.parse(JSON.stringify(b.circuit))); } catch (e) {} }
    }
    Tabs.show(tab);
    if (again) this.update({ job: job.id, block: b });
    this.list();
    const action = job.data && job.data.action;
    if (action === "upload" && typeof Arduino !== "undefined") setTimeout(() => Arduino.upload(tab), 250);
    else if (action === "simulate") setTimeout(() => AvrDebug.act("run"), 100);
    else toast("Aus " + source + " geöffnet. Änderungen erscheinen sofort dort.", 3500);
  },
  changed(tab) {
    if (!tab.link || tab.link.gone || tab.link.applying) return;
    if (!tab.link.send) tab.link.send = debounce(() => this.push(tab), 200);
    tab.link.send();
  },
  block(tab) {
    if (tab.zahlen) return { type: "zahlen", doc: tab.zahlen };
    const out = { type: "asm", src: Tabs.text(tab), bps: Ed.bpLines(Tabs.stateOf(tab)).sort((a, b) => a - b) };
    if (tab.link.app === "codia") { out.type = "code"; out.lang = "asm"; return out; }
    if (tab.circ && typeof Circuit !== "undefined") out.circuit = Circuit.isEmpty(tab.circ) ? null : tab.circ;
    if (tab.link.stdin) out.stdin = tab.link.stdin;
    return out;
  },
  async push(tab) {
    if (!Hub || !tab.link || tab.link.gone) return;
    const b = this.block(tab), sig = JSON.stringify(b);
    if (sig === tab.link.sig) return;
    tab.link.sig = sig; tab.link.last = b.src;
    const r = await Hub.reply(tab.link.job, b);
    if (!r || !r.ok) { tab.link.gone = true; this.banner(); this.list(); if (!tab.link.warned) { tab.link.warned = true; toast((r && r.error) || "Die Quelle ist nicht mehr geöffnet.", 4500); } }
  },
  // Änderung aus Skriva oder Codia (Code, Schaltung, Haltepunkte)
  update(u) {
    const tab = Tabs.byJob(u.job);
    if (!tab) return;
    if (u.note) tab.link.note = u.note;
    const b = u.block || {};
    tab.link.applying = true;
    try {
      if (tab.zahlen && b.doc && typeof ZahlenDoc !== "undefined") {
        tab.zahlen = ZahlenDoc.normalize(b.doc);
        const st = Tabs.stateOf(tab), ch = Ed.replaceAll(st, ZahlenDoc.stringify(tab.zahlen));
        if (ch) { if (tab === Tabs.cur) Ed.view.dispatch(ch); else tab.state = tab.state.update(ch).state; }
        ZahlenUI.reload(tab);
      }
      if (typeof b.src === "string" && b.src !== Tabs.text(tab)) {
        tab.link.last = b.src;
        const st = Tabs.stateOf(tab), ch = Ed.replaceAll(st, b.src);
        if (ch) { if (tab === Tabs.cur) Ed.view.dispatch(ch); else tab.state = tab.state.update(ch).state; }
        AvrDebug.srcChanged(tab.el);
      }
      if (Array.isArray(b.bps)) Ed.setBps(tab, b.bps);
      if ("circuit" in b && typeof Circuit !== "undefined") {
        tab.circ = b.circuit ? Circuit.normalize(JSON.parse(JSON.stringify(b.circuit))) : null;
        if (typeof CircuitEd !== "undefined") CircuitEd.blockChanged(tab.el);
      }
      if (typeof b.stdin === "string") tab.link.stdin = b.stdin;
      tab.link.sig = JSON.stringify(this.block(tab));
    } finally { tab.link.applying = false; }
    if (tab === Tabs.cur) { this.banner(); Lint.soon(); }
  },
  closed() { this.list(); },
  banner() {
    let b = $("edBanner");
    const tab = Tabs.cur;
    if (!tab || tab.kind !== "link") { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("div"); b.id = "edBanner"; $("main").insertBefore(b, $("editorHost")); }
    const l = tab.link;
    b.className = "ed-banner " + l.app + (l.gone ? " gone" : "");
    b.innerHTML = (l.gone ? "<span><b>Verbindung getrennt</b> · " + esc(l.source) + " hat die Datei nicht mehr offen</span>"
      : '<span>↔ Live mit <b>' + esc(l.source) + "</b>" + (l.note ? " · " + esc(l.note) : "") + "</span>") +
      (l.app === "skriva" ? '<span class="small">' + (tab.zahlen ? "Die ganze Zahlensystem-Datei wird im Block gespeichert" : "Code, Schaltung und Haltepunkte werden im Block gespeichert") + "</span>" : "") +
      '<span class="spacer"></span><button class="btn sm" id="lbSave">Als Datei speichern</button>' + (l.gone ? "" : '<button class="btn sm" id="lbUnlink" title="Verbindung lösen; der Code bleibt hier offen">Lösen</button>');
    $("lbSave").onclick = () => Tabs.saveAs(tab);
    const un = $("lbUnlink");
    if (un) un.onclick = () => { l.gone = true; tab.kind = "untitled"; tab.dirty = true; delete tab.link; Tabs.render(); this.banner(); this.list(); App.status(); };
  },
  list() {
    const ts = Tabs.list.filter(t => t.kind === "link");
    $("linkHead").hidden = $("linkList").hidden = !ts.length;
    $("linkList").innerHTML = ts.map(t => '<button class="ti link' + (t === Tabs.cur ? " on" : "") + (t.link.gone ? " gone" : "") + '" data-id="' + t.id + '"><span class="tic">' + (t.link.app === "codia" ? "⌘" : "📒") + '</span><span class="tn"><span>' + esc(t.name) + '</span><span class="li-sub">' +
      esc(t.link.gone ? "getrennt" : (t.zahlen ? "Zahlensysteme · " : "") + t.link.source + (t.link.note ? " · " + t.link.note : "")) + "</span></span></button>").join("");
  }
};
$("linkList").addEventListener("click", e => { const b = e.target.closest(".ti"); if (b) { const t = Tabs.list.find(x => x.id === +b.dataset.id); if (t) Tabs.show(t); } });
if (Hub) {
  Hub.onEdit(job => Link.receive(job));
  if (Hub.onUpdate) Hub.onUpdate(u => Link.update(u));
  if (Hub.onSourceClosed) Hub.onSourceClosed(ids => { for (const t of Tabs.list) if (t.link && ids.includes(t.link.job)) t.link.gone = true; Link.banner(); Link.list(); });
}
