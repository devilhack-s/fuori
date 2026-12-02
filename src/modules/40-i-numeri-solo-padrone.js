/* ---------- i numeri (solo padrone) ---------- */
const OWNER_TOKEN_KEY = "fuori.ownerToken";

function statBar(label, n, max) {
  const w = max > 0 ? Math.max(2, Math.round((n / max) * 100)) : 0;
  return `<div class="stat-bar"><span>${esc(label)}</span><i style="width:${w}%"></i><b>${n}</b></div>`;
}

function statBlock(title, rows) {
  const list = (rows || []).filter((r) => r && r.n > 0);
  if (!list.length) return "";
  const max = Math.max(...list.map((r) => r.n));
  return `<div class="stat-block"><h3>${esc(title)}</h3>${list.map((r) => statBar(r.k, r.n, max)).join("")}</div>`;
}

let fotoRows = null;

async function loadFotoDaVerificare() {
  const btn = $("#fotoDaVerificare");
  if (!btn) return;
  try {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const res = await fetch("/api/owner/photos?token=" + encodeURIComponent(token), { cache: "no-store" });
    if (!res.ok) throw new Error("no");
    const data = await res.json();
    fotoRows = data.photos || [];
  } catch {
    fotoRows = null;
    return;
  }
  if (!fotoRows.length) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  btn.textContent = `Foto da verificare (${fotoRows.length})`;
}

// "iscritto adesso", "iscritto da 3 ore", "iscritto da 5 giorni"
function iscrittoDa(ts) {
  const m = Math.floor((Date.now() - Number(ts || 0)) / 60000);
  if (m < 60) return "iscritto adesso";
  const ore = Math.floor(m / 60);
  if (ore < 24) return `iscritto da ${ore} ${ore === 1 ? "ora" : "ore"}`;
  const g = Math.floor(ore / 24);
  return `iscritto da ${g} ${g === 1 ? "giorno" : "giorni"}`;
}

function renderFoto() {
  const box = $("#fotoList");
  if (!box) return;
  if (!fotoRows || !fotoRows.length) {
    box.innerHTML = `<p class="muted">Niente da verificare: sono tutte a posto.</p>`;
    return;
  }
  box.innerHTML = fotoRows
    .map(
      (f) => `<figure class="foto-item">
        <img src="${esc(f.fotoUrl)}" alt="${esc(f.nome)}" loading="lazy" decoding="async">
        <figcaption><b>${esc(f.nome)}</b><span>${esc(f.statoTesto)}</span>${
          f.da ? `<span class="foto-da">${esc(iscrittoDa(f.da))}</span>` : ""
        }</figcaption>
        ${f.selfieUrl ? `<a class="foto-selfie" href="${esc(f.selfieUrl)}" target="_blank" rel="noopener">vedi il selfie</a>` : ""}
      </figure>`
    )
    .join("");
}

function openFoto() {
  renderFoto();
  // non chiudo i numeri: il pannello foto si apre sopra, e "indietro" torna ai numeri
  show("foto");
}

function renderStats(d) {
  const p = d.periodo || {}, o = d.oggi || {}, t = d.totali || {}, com = d.community || {};
  const own = $("#statsOwn");
  if (own) own.textContent = "";
  const nf = (n) => (Number(n) || 0).toLocaleString("it-IT");
  const pc = (n) => (Number(n) || 0) + "%";
  const dec = (n) => String(Number(n) || 0).replace(".", ",");

  // ---- adesso: cinque numeri che si muovono mentre guardi
  const ad = com.adesso || {};
  const boxAdesso = $("#statsAdesso");
  if (boxAdesso) {
    const vivo = Number(ad.online) > 0;
    const cella = (label, v, sub, caldo) =>
      `<div class="now${caldo ? " caldo" : ""}"><b>${nf(v)}</b><span>${esc(label)}</span><i>${esc(sub)}</i></div>`;
    boxAdesso.innerHTML =
      `<div class="now-lab"><span class="pulse${vivo ? "" : " spento"}" aria-hidden="true"></span>${vivo ? "Adesso, nella community" : "Nessuno dentro in questo momento"}</div>` +
      `<div class="now-grid">` +
      cella("online", ad.online, "persone nell'app", vivo) +
      cella("eventi in corso", ad.inCorso, "iniziati da poco") +
      cella("prossime 24 ore", ad.prossime24, "eventi in programma") +
      cella("nuovi oggi", ad.oggiNuovi, "persone iscritte") +
      cella("messaggi nell'ora", ad.msgOra, "nelle chat dei gruppi") +
      `</div>`;
  }

  // ---- le frasi che leggono i numeri al posto tuo: solo sulla community
  const let_ = $("#statsLetture");
  if (let_) {
    const ins = [];
    const cat = (com.categorie || []).slice().sort((a, b) => b.n - a.n)[0];
    const citta = (com.citta || []).slice().sort((a, b) => b.n - a.n)[0];
    const giorno = (com.giorni || []).slice().sort((a, b) => b.n - a.n)[0];
    const fascia = (com.fasce || []).slice().sort((a, b) => b.n - a.n)[0];
    const c = com.crescita || {};
    if (cat && cat.n) ins.push({ v: pc(cat.perc), t: `degli eventi è ${cat.k}`, s: `${nf(cat.n)} ${Number(cat.n) === 1 ? "evento" : "eventi"} su ${nf(com.eventi)}` });
    if (citta && citta.n) ins.push({ v: pc(citta.perc), t: `degli eventi è a ${citta.k}`, s: `la zona più attiva` });
    if (giorno && giorno.n) ins.push({ v: giorno.k, t: `è il giorno con più eventi`, s: `${pc(giorno.perc)} del totale` });
    if (fascia && fascia.n) ins.push({ v: fascia.k, t: `è la fascia preferita`, s: `${pc(fascia.perc)} degli eventi` });
    if (Number(com.riempimento) > 0) ins.push({ v: pc(com.riempimento), t: `dei posti è occupato`, s: `sugli eventi in programma` });
    if (Number(com.ritornoPersone) > 0) ins.push({ v: pc(com.ritornoPersone), t: `torna a un secondo evento`, s: `persone che non si fermano alla prima volta` });
    if (Number(com.etaMedia) > 0) ins.push({ v: com.etaMedia, t: `anni è l'età media`, s: `di chi ha un profilo` });
    if (c.eventi && Number(c.eventi.ora) > 0) ins.push({ v: (c.eventi.perc > 0 ? "+" : "") + pc(c.eventi.perc), t: `eventi questa settimana`, s: `${nf(c.eventi.ora)} contro ${nf(c.eventi.prima)} la settimana prima` });
    if (let_) {
      let_.innerHTML = ins.length
        ? `<div class="stat-block"><h3>Cosa dicono i numeri</h3><div class="insight-grid">${ins
            .slice(0, 6)
            .map((x) => `<div class="insight"><b>${esc(String(x.v))}</b><span>${esc(x.t)}</span><i>${esc(x.s)}</i></div>`)
            .join("")}</div></div>`
        : `<div class="stat-block"><h3>Cosa dicono i numeri</h3><p class="muted">Appena ci saranno eventi e persone, qui trovi le frasi che leggono i numeri.</p></div>`;
    }
  }

  // ---- i numeri, compatti
  const nums = $("#statsNums");
  if (nums) {
    const n = (label, v, sub) =>
      `<div class="num"><b>${v}</b><span>${esc(label)}</span>${sub ? `<i>${esc(sub)}</i>` : ""}</div>`;
    const c = com.crescita || {};
    nums.innerHTML = [
      n("persone nella community", nf(com.persone), "profili veri, senza di te"),
      n("eventi creati in tutto", nf(com.eventi)),
      n("eventi in programma", nf(com.inProgramma)),
      n("partecipazioni", nf(com.partecipazioni)),
      n("persone per evento", dec(com.mediaPartecipanti), "media"),
      n("persone che tornano", pc(com.ritornoPersone), "a più di un evento"),
      n("posti occupati", pc(com.riempimento), "sugli eventi in arrivo"),
      n("ricordi", nf(com.ricordi && com.ricordi.tot), `${nf(com.ricordi && com.ricordi.conFoto)} con foto`),
      n("messaggi nelle chat", nf(com.chat && com.chat.messaggi), `${nf(com.chat && com.chat.eventi)} eventi con chat`),
      n("nuovi questa settimana", nf(c.nuovi && c.nuovi.ora), c.nuovi && c.nuovi.ora ? `${c.nuovi.perc > 0 ? "+" : ""}${pc(c.nuovi.perc)} sulla precedente` : ""),
      n("voto medio dei ricordi", com.ricordi && com.ricordi.votoMedio ? dec(com.ricordi.votoMedio) + " / 5" : "–", com.ricordi && com.ricordi.tot ? `${nf(com.ricordi.tot)} ricordi` : ""),
      n("età media", com.etaMedia ? nf(com.etaMedia) + " anni" : "–"),
    ].join("");
  }

  // ---- per voce, con la percentuale sul totale
  const bloccoPerc = (titolo, righe, nota) => {
    const tot = (righe || []).reduce((a, r) => a + (Number(r.n) || 0), 0);
    if (!righe || !righe.length) return `<div class="stat-block"><h3>${esc(titolo)}</h3><p class="muted">Ancora niente da contare.</p></div>`;
    return `<div class="stat-block"><h3>${esc(titolo)}</h3>${righe
      .map((r) => {
        const perc = Number.isFinite(Number(r.perc)) ? Number(r.perc) : tot ? Math.round(((Number(r.n) || 0) / tot) * 100) : 0;
        return `<div class="stat-riga"><span class="sr-k">${esc(r.k)}</span><span class="sr-n">${r.n} · ${perc}%</span><i style="width:${perc > 0 ? Math.max(2, perc) : 0}%"></i></div>`;
      })
      .join("")}${nota ? `<p class="muted">${esc(nota)}</p>` : ""}</div>`;
  };

  // ---- il grafico giorno per giorno
  const serie = $("#statsSerie");
  if (serie) {
    const rows = d.serie || [];
    const max = Math.max(1, ...rows.map((r) => r.unici));
    const bars = rows
      .map((r) => `<i style="height:${Math.max(3, Math.round((r.unici / max) * 100))}%" title="${r.d}: ${r.unici} persone"></i>`)
      .join("");
    const first = rows[0]?.d ? rows[0].d.slice(5).split("-").reverse().join("/") : "";
    const last = rows.length ? rows[rows.length - 1].d.slice(5).split("-").reverse().join("/") : "";
    serie.innerHTML = `<div class="stat-block"><h3>Persone diverse, giorno per giorno</h3><div class="spark">${bars}</div><div class="spark-x"><span>${first}</span><span>${last}</span></div></div>`;
  }

  // ---- andamento nel tempo
  const trend = $("#statsTrend");
  if (trend) {
    const a = d.andamento || {};
    const nomeMese = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
    const blocchi = [
      { t: "Settimana", punti: a.settimana || [], etichetta: (k) => `${k.slice(8, 10)}/${k.slice(5, 7)}`, nota: "ultimi 7 giorni" },
      { t: "Mesi", punti: a.mesi || [], etichetta: (k) => `${nomeMese[Number(k.slice(5, 7)) - 1] || k} ${k.slice(2, 4)}`, nota: "ultimi 12 mesi" },
      { t: "Anni", punti: a.anni || [], etichetta: (k) => k, nota: "dal primo anno a oggi" },
    ];
    const disegni = blocchi.map((b) => {
      const vals = b.punti.map((x) => Number(x.n) || 0);
      if (!vals.length) return "";
      const disegno = vals.length > 1 ? vals : [vals[0], vals[0]];
      const W = 100, H = 30;
      const max = Math.max(1, ...disegno), min = Math.min(...disegno);
      const scala = Math.max(1, max - min);
      const px = (i) => (i / (disegno.length - 1)) * W;
      const py = (v) => H - ((v - min) / scala) * (H - 4) - 2;
      const linea = disegno.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
      const ultimo = vals[vals.length - 1];
      const prima = vals.length > 1 ? vals[vals.length - 2] : null;
      const perc = prima ? Math.round(((ultimo - prima) / prima) * 100) : null;
      const segno = perc === null ? "" : perc > 0 ? `+${perc}%` : `${perc}%`;
      const classe = perc === null || perc === 0 ? "pari" : perc > 0 ? "su" : "giu";
      return `<div class="trend"><div class="trend-top"><b>${b.t}</b><span class="trend-n">${ultimo} ${ultimo === 1 ? "persona" : "persone"}${segno ? `<i class="trend-d ${classe}">${segno}</i>` : ""}</span></div>
        <svg class="trend-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="${esc(b.t)}: ${esc(b.nota)}"><polygon class="trend-area" points="0,${H} ${linea} ${W},${H}"/><polyline class="trend-line" points="${linea}"/></svg>
        <div class="trend-x"><span>${esc(b.etichetta(b.punti[0].k))}</span><span>${esc(b.nota)}</span><span>${esc(b.etichetta(b.punti[b.punti.length - 1].k))}</span></div></div>`;
    }).join("");
    trend.innerHTML = disegni
      ? `<div class="stat-block"><h3>Come va nel tempo</h3>${disegni}<p class="muted" style="font-size:11px;margin:6px 0 0">Le percentuali confrontano l'ultimo periodo con quello prima.</p></div>`
      : "";
  }

  // ---- gli eventi che stanno riempiendo adesso
  const top = $("#statsTop");
  if (top) {
    const righe = com.top || [];
    top.innerHTML = righe.length
      ? `<h3>Gli eventi che stanno riempiendo</h3>${righe
          .map(
            (e) => `<div class="top-ev"><div class="te-t"><b>${esc(e.title || "Senza titolo")}</b><span>${esc(e.city || "")}</span></div>
              <div class="te-n">${e.going}/${e.capacity || "–"}</div>
              <div class="te-b"><i style="width:${Math.min(100, Math.max(2, e.perc))}%"></i></div></div>`
          )
          .join("")}`
      : `<h3>Gli eventi che stanno riempiendo</h3><p class="muted">Nessun evento in programma con posti prenotati.</p>`;
  }

  const sesso = (d.sesso || []).map((r) => ({
    k: r.k === "f" ? "donne" : r.k === "m" ? "uomini" : r.k === "n" ? "altro" : "non detto",
    n: r.n,
  }));
  const charts = $("#statsCharts");
  if (charts) {
    charts.innerHTML = [
      bloccoPerc("Eventi per categoria", com.categorie, "Percentuale sul totale degli eventi creati."),
      bloccoPerc("Eventi per città", com.citta, "Percentuale sul totale degli eventi creati."),
      bloccoPerc("Come si entra", com.accesso, "Foto, viso verificato o invito: come sono impostati gli eventi."),
      bloccoPerc("Giorni della settimana", com.giorni, "Quando si esce, sugli eventi degli ultimi 3 mesi."),
      bloccoPerc("Fasce della giornata", com.fasce, "Mattina, pomeriggio, sera, notte."),
      bloccoPerc("Donne e uomini", sesso),
      bloccoPerc("Età", d.eta),
      bloccoPerc("Interessi più scelti", d.interessi),
      bloccoPerc("Lingue", d.lingue),
    ].join("");
  }
}


let statsDays = 7;
let statsDataTimer = 0;

async function caricaCodaViso() {
  const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
  const res = await fetch("/api/owner/face?token=" + encodeURIComponent(token), { cache: "no-store" });
  if (!res.ok) throw new Error("no");
  return res.json();
}

async function loadOwnerFaces() {
  const box = $("#faceBox");
  if (!box) return;
  try {
    const d = await caricaCodaViso();
    const c = d.conteggi || {};
    const attesa = Number(c.attesa) || 0;
    const rifiutate = Number(c.rifiutate) || 0;
    const verificate = Number(c.verificate) || 0;
    const daFare = attesa + rifiutate;
    box.innerHTML =
      `<div class="stat-block"><h3>Verifiche del viso</h3>` +
      `<p class="muted">${daFare ? `${attesa} ${t("revisione.attesa")}, ${rifiutate} ${t("revisione.rifiutata")}` : "Nessuno da guardare adesso."}${verificate ? ` · ${t("revisione.verificato").toLowerCase()}: ${verificate}` : ""}</p>` +
      `<button class="btn primary wide" type="button" id="revisioneApri">${esc(t("revisione.apri"))}${
        daFare ? `<span class="btn-num" aria-label="${daFare} da rivedere">${daFare > 99 ? "99+" : daFare}</span>` : ""
      }</button>` +
      (verificate
        ? `<button class="btn ghost wide" type="button" id="verificateApri">${esc(t("revisione.verificateApri", { n: verificate }))}</button>`
        : "") +
      `</div>`;
    const b = $("#revisioneApri");
    if (b) b.onclick = () => apriRevisione("coda");
    const v = $("#verificateApri");
    if (v) v.onclick = () => apriRevisione("ok");
  } catch {
    box.innerHTML = "";
  }
}

// la scheda di una persona da rivedere: foto profilo, selfie, e due pulsanti
function cardRevisione(p) {
  const stato = p.verified ? "verificato" : p.pending ? "attesa" : "rifiutata";
  const contatti = [p.email, p.phone, p.city].filter(Boolean).join(" · ");
  const quando =
    p.verified && p.at ? `<span class="muted">${esc(t("revisione.il", { d: dayShort(p.at) }))}</span>` : "";
  const badge = p.verified
    ? `<span class="rev-badge attesa">${esc(t("revisione.verificato"))}</span>`
    : `<span class="rev-badge ${stato}">${esc(t(stato === "attesa" ? "revisione.attesa" : "revisione.rifiutata"))}</span>`;
  const auto =
    p.score === null || p.score === undefined ? "" : `<span class="muted">${esc(t("revisione.auto", { a: p.score }))}</span>`;
  return `<div class="rev-card${p.verified ? " verificata" : ""}" data-email="${esc(p.email)}">
    <div class="rev-imgs">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : ""}${p.selfie ? `<img src="${esc(p.selfie)}" alt="">` : ""}</div>
    <div class="rev-txt"><b>${esc(p.name)}</b><span class="muted">${esc(contatti)}</span>${badge}${auto}${quando}</div>
    <div class="rev-btns">
      ${p.verified ? "" : `<button class="btn primary sm" type="button" data-ok="1">${esc(t("revisione.verificato"))}</button>`}
      <button class="btn ghost sm" type="button" data-ok="0">${esc(t(p.verified ? "revisione.togli" : "revisione.no"))}</button>
    </div>
  </div>`;
}

let revisioneFiltro = "coda";

async function apriRevisione(filtro) {
  revisioneFiltro = filtro === "ok" ? "ok" : "coda";
  show("revisione");
  const box = $("#revisioneList");
  if (!box) return;
  box.innerHTML = `<p class="muted">Un attimo…</p>`;
  let d = null;
  try {
    d = await caricaCodaViso();
  } catch {
    box.innerHTML = `<p class="muted">Adesso non riesco a leggere la coda: riprova tra poco.</p>`;
    return;
  }
  const tutte = d.people || [];
  const daFare = tutte.filter((p) => p.pending || p.rifiutata);
  const fatte = tutte.filter((p) => p.verified);
  // le due linguette: quello che c'è da guardare, e chi è già stato verificato
  const seg = $("#revisioneFiltro");
  if (seg) {
    seg.hidden = false;
    seg.innerHTML =
      `<button type="button" data-r="coda" class="${revisioneFiltro === "coda" ? "on" : ""}">${esc(t("revisione.coda", { n: daFare.length }))}</button>` +
      `<button type="button" data-r="ok" class="${revisioneFiltro === "ok" ? "on" : ""}">${esc(t("revisione.ok", { n: fatte.length }))}</button>`;
    seg.querySelectorAll("[data-r]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.r === revisioneFiltro) return;
        if (seg) seg.hidden = true;
        apriRevisione(b.dataset.r);
      };
    });
  }
  const lista = revisioneFiltro === "ok" ? fatte : daFare;
  box.innerHTML = lista.length
    ? lista.map(cardRevisione).join("")
    : `<p class="muted">${esc(t(revisioneFiltro === "ok" ? "revisione.nessunaVerificata" : "revisione.vuota"))}</p>`;
  box.querySelectorAll(".rev-card").forEach((el) => {
    el.querySelectorAll("[data-ok]").forEach((b) => {
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
        try {
          await fetch("/api/owner/face?token=" + encodeURIComponent(token), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: el.dataset.email, ok: b.dataset.ok === "1" }),
          });
          // la persona passa da una lista all'altra: ridisegno tutto, numeri compresi
          await apriRevisione(revisioneFiltro);
          loadOwnerFaces();
        } catch {
          b.disabled = false;
        }
      };
    });
  });
}

