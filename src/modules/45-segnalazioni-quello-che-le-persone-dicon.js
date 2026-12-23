/* ---------- segnalazioni: quello che le persone dicono che non va ---------- */
const TIPO_SEG = { auto: "errore automatico", bug: "non funziona", idea: "idea", altro: "altro" };

let segTab = "nuova";       // da risolvere / in sospeso / risolti
let segDati = null;

// come stanno gli avvisi sul telefono: chi è iscritto e se l'ultimo invio è arrivato davvero
async function loadPushStato() {
  const box = $("#pushBox");
  if (!box) return;
  try {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const d = await api("/owner/push?token=" + encodeURIComponent(token));
    const lista = d.avvisi || [];
    const c = d.conteggi || {};
    if (!lista.length) {
      box.innerHTML = `<div class="stat-block"><h3>Avvisi sul telefono</h3><p class="muted">Nessun telefono iscritto: così gli avvisi non possono arrivare a nessuno.</p></div>`;
      return;
    }
    const righe = lista
      .slice(0, 6)
      .map((r) => {
        const quando = r.ok ? `ultimo arrivato: ${dayShort(r.ok)} ${oraShort(r.ok)}` : "nessun invio riuscito";
        const rotto = r.ko && (!r.ok || r.ko > r.ok) ? ` <span class="push-ko">invio fallito (${r.stato || "?"})</span>` : "";
        return `<div class="push-riga"><b>${esc(r.chi)}</b><span>${esc(quando)}${rotto}</span></div>`;
      })
      .join("");
    box.innerHTML =
      `<div class="stat-block"><h3>Avvisi sul telefono</h3>` +
      `<p class="muted">${c.iscritti} ${c.iscritti === 1 ? "telefono iscritto" : "telefoni iscritti"}${
        c.ultimo ? ` · ultimo invio accettato ${dayShort(c.ultimo)} ${oraShort(c.ultimo)}` : ""
      }</p>` +
      righe +
      `<button class="btn ghost wide" type="button" id="pushProva">Manda un avviso di prova</button>` +
      `<p class="tiny">Se qui dice "ultimo arrivato" ma sul telefono non vedi niente, gli avvisi sono spenti nelle impostazioni di Android per Chrome o per FUORI.</p></div>`;
    const b = $("#pushProva");
    if (b)
      b.onclick = async () => {
        if (!person?.email) {
          toast("Prima entra col tuo account: l'avviso va legato a una mail.", "err");
          return;
        }
        try {
          const r = await api("/push/test", { method: "POST", body: JSON.stringify({ email: person.email, device }) });
          toast(r.sent ? `Mandato a ${r.sent} ${r.sent === 1 ? "telefono" : "telefoni"}.` : "Nessun telefono da avvisare.");
          loadPushStato();
        } catch (err) {
          toast(err.data?.error || "Non sono riuscita a mandarlo.", "err");
        }
      };
  } catch {
    box.innerHTML = "";
  }
}

async function loadSegnalazioni() {
  const box = $("#segnalazioniBox");
  if (!box) return;
  try {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const d = await api("/owner/feedback?token=" + encodeURIComponent(token));
    segDati = d;
    const c = d.conteggi || {};
    const nuove = Number(c.nuove) || 0;
    const sospese = Number(c.sospese) || 0;
    const risolte = Number(c.risolte) || 0;
    const mie = Number(c.mie) || 0;
    const totali = Number(c.totali) || 0;
    if (!totali) {
      box.innerHTML = `<div class="stat-block"><h3>Segnalazioni</h3><p class="muted">Nessuna segnalazione, per ora. Se qualcosa non va, lo vedi qui.</p></div>`;
      return;
    }
    const righe = [];
    if (nuove) righe.push(`${nuove} da risolvere`);
    if (sospese) righe.push(`${sospese} in sospeso`);
    if (risolte) righe.push(`${risolte} risolte`);
    box.innerHTML =
      `<div class="stat-block"><h3>Segnalazioni</h3>` +
      `<p class="muted">${esc(righe.join(" · ") || "tutto sistemato")}${
        mie ? (mie === 1 ? " · 1 aspetta una mia mossa" : ` · ${mie} aspettano una mia mossa`) : ""
      }</p>` +
      `<button class="btn primary wide" type="button" id="segApri">${esc(t("seg.apri"))}${
        nuove ? ` (${nuove})` : ""
      }</button></div>`;
    const b = $("#segApri");
    if (b) b.onclick = () => apriSegnalazioni();
  } catch {
    box.innerHTML = "";
  }
}

// cosa ha chiesto lui su quella segnalazione (o se l'ho sistemata da sola)
function richiestaSeg(s) {
  if (!s.azione) return "";
  const cosa =
    s.azione === "auto"
      ? "Sistemata da sola"
      : s.azione === "indietro"
        ? "Hai chiesto: torna come prima"
        : s.azione === "approva"
          ? "Hai chiesto: prima chiedi a me e aspetta l'ok"
          : "Hai chiesto: modifica";
  return `<div class="seg-richiesta">${cosa}${s.risposta ? ` — «${esc(s.risposta)}»` : ""}</div>`;
}

function segBlocco(etichetta, testo, classe) {
  if (!testo) return "";
  return `<div class="seg-riga ${classe || ""}"><span class="seg-lbl">${esc(etichetta)}</span>${esc(testo)}</div>`;
}

function cardSegnalazione(s) {
  const tipo = TIPO_SEG[s.tipo] || "altro";
  const stato = s.stato || "nuova";
  const chi = s.foto
    ? `<img class="seg-av" src="${esc(s.foto)}" alt="" loading="lazy">`
    : `<span class="seg-av seg-av-vuota">${esc((s.chi || "?")[0].toUpperCase())}</span>`;
  const etichettaStato =
    stato === "risolta"
      ? `<span class="seg-stato ok">risolta</span>`
      : stato === "sospesa"
        ? `<span class="seg-stato sospesa">in sospeso</span>`
        : "";
  const auto = s.soluzione === "auto";
  const riquadro = stato === "risolta" ? "" : auto
    ? `<span class="seg-badge auto">posso sistemarlo io</span>`
    : `<span class="seg-badge scelta">prima ti chiedo</span>`;

  // cosa succede, perché e come si risolve: quando la diagnosi c'è la mostro, altrimenti
  // resta la segnalazione scritta dalla persona
  const cosa = s.cosa || s.testo;
  const corpo =
    segBlocco("Cosa succede", cosa, "detto") +
    segBlocco("Perché", s.perche, "") +
    segBlocco("Come si risolve", s.come, "") +
    (s.cosa && s.testo !== s.cosa ? segBlocco("La segnalazione", s.testo, "piccola") : "");

  // la stessa cosa segnalata dieci volte è una sola cosa da sistemare
  const volte = Number(s.volte) > 1 ? `<span class="seg-stato volte" title="Segnalata ${s.volte} volte">×${s.volte}</span>` : "";
  const richiesta = richiestaSeg(s);

  const pulsanti = [];
  if (stato === "risolta") {
    pulsanti.push(`<button class="btn ghost sm" type="button" data-azione="indietro">Torna come prima</button>`);
    pulsanti.push(`<button class="btn ghost sm" type="button" data-stato="nuova">${esc(t("seg.riapri"))}</button>`);
  } else if (stato === "sospesa") {
    pulsanti.push(`<button class="btn primary sm" type="button" data-azione="approva">Approvo, fallo</button>`);
    pulsanti.push(`<button class="btn ghost sm" type="button" data-azione="indietro">Torna come prima</button>`);
    pulsanti.push(`<button class="btn ghost sm" type="button" data-scrivi="1">Modifica</button>`);
    pulsanti.push(`<button class="btn ghost sm" type="button" data-azione="scarta">Scarta</button>`);
  } else {
    pulsanti.push(`<button class="btn primary sm" type="button" data-stato="risolta">${esc(t("seg.risolta"))}</button>`);
    if (!auto) pulsanti.push(`<button class="btn ghost sm" type="button" data-azione="approva">Chiedi prima a me</button>`);
    pulsanti.push(`<button class="btn ghost sm" type="button" data-scrivi="1">Dimmi tu come</button>`);
  }

  return `<div class="seg-card${stato === "risolta" ? " chiusa" : ""}" data-seg="${s.id}">
    <div class="seg-top">${chi}<b>${esc(s.chi)}</b>${etichettaStato}${volte}<span class="seg-tipo ${esc(s.tipo)}">${esc(tipo)}</span></div>
    <div class="seg-quando">${dayShort(s.quando)} ${oraShort(s.quando)}${s.dove ? ` · ${esc(s.dove)}` : ""}${
      s.email && s.email !== s.chi ? ` · ${esc(s.email)}` : ""
    }</div>
    <div class="seg-corpo">${riquadro}${corpo}</div>
    ${richiesta}
    <div class="seg-azioni">${pulsanti.join("")}</div>
    <div class="seg-scrivi" hidden>
      <textarea rows="2" placeholder="Scrivi come lo vuoi tu: lo leggo appena mi scrivi in chat"></textarea>
      <button class="btn primary sm" type="button" data-invia="1">Manda</button>
    </div>
  </div>`;
}

let segTimer = 0;
let statTimer = 0;

async function apriSegnalazioni() {
  show("segnalazioni");
  await disegnaSegnalazioni();
  // nuova segnalazione, o una che si è chiusa da sola: la lista si aggiorna senza toccare niente
  clearInterval(segTimer);
  segTimer = setInterval(() => {
    const el = $("#segnalazioni");
    if (!el || el.hidden) {
      clearInterval(segTimer);
      segTimer = 0;
      return;
    }
    if (!document.hidden) disegnaSegnalazioni(true);
  }, 15000);
}

async function disegnaSegnalazioni(zitta) {
  const box = $("#segnalazioniList");
  if (!box) return;
  // quando si aggiorna da sola non rimetto "Un attimo…": la lista resta quella di prima
  const scorrimento = box.closest(".sheet-body, .sheet")?.scrollTop ?? 0;
  if (!zitta) box.innerHTML = `<p class="muted">Un attimo…</p>`;
  const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
  let d = null;
  try {
    d = await api("/owner/feedback?token=" + encodeURIComponent(token));
  } catch {
    box.innerHTML = `<p class="muted">Adesso non riesco a leggerle: riprova tra poco.</p>`;
    return;
  }
  segDati = d;
  const tutte = d.segnalazioni || [];
  const c = d.conteggi || {};
  const tabs = [
    ["nuova", "Da risolvere", Number(c.nuove) || 0],
    ["sospesa", "In sospeso", Number(c.sospese) || 0],
    ["risolta", "Risolti", Number(c.risolte) || 0],
  ];
  if (!tutte.length) {
    box.innerHTML = `<p class="muted">${esc(t("seg.vuoto"))}</p>`;
    return;
  }
  // la stessa segnalazione arrivata più volte diventa una sola riga: tengo la più recente
  // e dico quante volte è arrivata, così la lista resta leggibile
  const gruppi = new Map();
  for (const s of tutte.filter((x) => (x.stato || "nuova") === segTab)) {
    const chiave =
      String(s.testo || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 160) + "|" + String(s.tipo || "");
    const gia = gruppi.get(chiave);
    if (gia) gia.volte = (Number(gia.volte) || 1) + 1;
    else gruppi.set(chiave, { ...s, volte: 1 });
  }
  const lista = [...gruppi.values()];
  const mie = tutte.filter((s) => s.azione && s.stato !== "risolta");
  box.innerHTML =
    (mie.length
      ? `<button class="btn ghost wide" type="button" id="segCopia">Copia le mie richieste (${mie.length})</button>`
      : "") +
    `<div class="seg-tabs">${tabs
      .map(
        ([k, label, n]) =>
          `<button type="button" data-tab="${k}" class="${segTab === k ? "on" : ""}">${esc(label)}${
            n ? ` (${n})` : ""
          }</button>`
      )
      .join("")}</div>` +
    (lista.length ? lista.map(cardSegnalazione).join("") : `<p class="muted">Niente da fare qui.</p>`);

  box.closest(".sheet-body, .sheet")?.scrollTo?.(0, scorrimento);

  const manda = async (id, corpo) => {
    try {
      await api("/owner/feedback?token=" + encodeURIComponent(token), { method: "POST", body: JSON.stringify({ id, ...corpo }) });
      toast("Ricevuto. Lo leggo io e lo sistemo.");
      await disegnaSegnalazioni();
      loadSegnalazioni();
    } catch {
      toast("Non sono riuscita a salvare: riprova.", "err");
    }
  };

  const copia = $("#segCopia");
  if (copia) {
    copia.onclick = async () => {
      // il testo da incollarmi in chat: così non si perde niente e io so cosa fare
      const righe = mie.map((s) => {
        const cosa =
          s.azione === "indietro"
            ? "torna come prima"
            : s.azione === "approva"
              ? "approvato, fallo"
              : "modifica";
        return `#${s.id} — ${cosa}${s.risposta ? `: «${s.risposta}»` : ""} — ${(s.cosa || s.testo).slice(0, 120)}`;
      });
      const testo = "Le mie richieste sulle segnalazioni:\n" + righe.join("\n");
      try {
        await navigator.clipboard.writeText(testo);
        toast("Copiato. Incollamelo qui in chat e lo faccio.");
      } catch {
        toast("Non riesco a copiare: dimmi a voce il numero della segnalazione.", "err");
      }
    };
  }
  box.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => {
      segTab = b.dataset.tab;
      disegnaSegnalazioni();
    };
  });
  box.querySelectorAll(".seg-card").forEach((el) => {
    const id = Number(el.dataset.seg);
    el.querySelectorAll("[data-stato]").forEach((b) => {
      b.onclick = () => manda(id, { stato: b.dataset.stato });
    });
    el.querySelectorAll("[data-azione]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.azione === "approva") {
          segTab = "sospesa";
          return manda(id, { azione: "approva" });
        }
        return manda(id, { azione: b.dataset.azione });
      };
    });
    const scrivi = el.querySelector("[data-scrivi]");
    const riquadro = el.querySelector(".seg-scrivi");
    if (scrivi && riquadro) {
      scrivi.onclick = () => {
        riquadro.hidden = !riquadro.hidden;
        const ta = riquadro.querySelector("textarea");
        if (ta && !riquadro.hidden) ta.focus();
      };
    }
    const invia = el.querySelector("[data-invia]");
    if (invia && riquadro) {
      invia.onclick = () => {
        const ta = riquadro.querySelector("textarea");
        const testo = (ta?.value || "").trim();
        if (testo.length < 3) {
          toast("Scrivi almeno due parole, così capisco.", "err");
          return;
        }
        manda(id, { azione: "modifica", risposta: testo });
      };
    }
  });
}

// le schede che ho aperto: restano aperte anche quando i numeri si aggiornano
const schedeAperte = new Set();
let peopleFirma = "";

let personeOrdina = "nuovi";
let personeFiltro = "tutti";

async function loadPeople() {
  const box = $("#statsPeople");
  if (!box) return;
  try {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const res = await fetch("/api/owner/people?token=" + encodeURIComponent(token), { cache: "no-store" });
    if (!res.ok) throw new Error("no");
    const data = await res.json();
    peopleRows = data.people || [];
    // nei numeri resta solo un pulsante: dentro c'è tutto
    box.innerHTML = `<button class="btn primary wide" type="button" id="personeApri">${esc(t("persone.apri"))} (${peopleRows.length})</button>`;
    const b = $("#personeApri");
    if (b) b.onclick = () => apriPersone();
    // se non è cambiato niente non ridisegno: così la scheda aperta non si richiude da sola
    const firma = JSON.stringify(peopleRows);
    if (firma === peopleFirma) return;
    peopleFirma = firma;
    const pannello = $("#persone");
    if (pannello && !pannello.hidden) renderPeople();
  } catch {
    if (!peopleRows) box.innerHTML = `<p class="muted">Non riesco a leggere le persone.</p>`;
  }
}

// tutte le persone, con l'ordine e il filtro che scegli tu
function personeScelte() {
  const lista = (peopleRows || []).filter((p) => {
    const v = p.verifiche || {};
    if (personeFiltro === "foto") return Boolean(p.fotoUrl);
    if (personeFiltro === "senzafoto") return !p.fotoUrl;
    if (personeFiltro === "viso") return Boolean(v.viso);
    if (personeFiltro === "visono") return !v.viso;
    if (personeFiltro === "posizione") return Array.isArray(p.posizioni) && p.posizioni.length > 0;
    if (personeFiltro === "senzaposizione") return !(Array.isArray(p.posizioni) && p.posizioni.length);
    return true;
  });
  // il worker manda "age": prima leggevo "eta", che non esisteva, quindi l'ordine per età
  // restava sempre identico (tutti a zero). Chi non ha scritto l'età va in fondo.
  const eta = (p) => { const v = Number(p.age ?? p.eta); return Number.isFinite(v) && v > 0 ? v : null; };
  const quando = (p) => Number(p.iscritto) || 0;
  const out = lista.slice();
  if (personeOrdina === "nuovi") out.sort((a, b) => quando(b) - quando(a));
  else if (personeOrdina === "vecchi") out.sort((a, b) => quando(a) - quando(b));
  else if (personeOrdina === "giovani") out.sort((a, b) => (eta(a) ?? 1e6) - (eta(b) ?? 1e6));
  else if (personeOrdina === "grandi") out.sort((a, b) => (eta(b) ?? -1) - (eta(a) ?? -1));
  return out;
}

function apriPersone() {
  renderPeople();
  show("persone");
}

function renderPeople() {
  const box = $("#personeList");
  if (!box || !peopleRows) return;
  const scelte = personeScelte();
  const sub = $("#personeSub");
  if (sub) sub.textContent = scelte.length === 1 ? t("persone.contaUno") : t("persone.conta", { n: scelte.length });
  if (!peopleRows.length) {
    box.innerHTML = `<p class="muted">Ancora nessuno: appena qualcuno entra lo vedi qui.</p>`;
    return;
  }
  if (!scelte.length) {
    box.innerHTML = `<p class="muted">${esc(t("persone.vuoto"))}</p>`;
    return;
  }
  box.innerHTML = scelte
    .map((p) => {
      const chi = [
        p.age ? p.age + " anni" : "",
        p.sex === "f" ? "donna" : p.sex === "m" ? "uomo" : "",
        p.city,
        p.locale,
      ]
        .filter(Boolean)
        .join(" · ");
      const ver = [
        p.verifiche.email && "mail ✓",
        p.verifiche.telefono && "telefono ✓",
        p.verifiche.viso && "viso ✓",
        p.verifiche.visoInAttesa && "viso in attesa",
        p.verifiche.foto && "foto",
        !p.verifiche.consenso && "consenso negato",
      ]
        .filter(Boolean)
        .join(" · ");
      const nums = [
        p.numeri.creati + (p.numeri.creati === 1 ? " evento creato" : " eventi creati"),
        p.numeri.dentro + (p.numeri.dentro === 1 ? " partecipazione" : " partecipazioni"),
        p.numeri.attesa ? p.numeri.attesa + " in attesa" : "",
        p.numeri.messaggi + (p.numeri.messaggi === 1 ? " messaggio" : " messaggi"),
        p.numeri.reazioni ? p.numeri.reazioni + (p.numeri.reazioni === 1 ? " reazione" : " reazioni") : "",
        p.numeri.download ? p.numeri.download + " download" : "",
        p.numeri.visite + (p.numeri.visite === 1 ? " visita" : " visite"),
      ]
        .filter(Boolean)
        .join(" · ");
      const gusti = [
        p.gusti.interessi.length ? "interessi: " + p.gusti.interessi.join(", ") : "",
        p.gusti.obiettivi.length ? "vuole: " + p.gusti.obiettivi.join(", ") : "",
        p.gusti.conoscere.length ? "conoscere: " + p.gusti.conoscere.join(", ") : "",
        p.gusti.uscite.length ? "uscite: " + p.gusti.uscite.join(", ") : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const tocchi = p.tocchi
        .slice(0, 10)
        .map((x) => `<li>${esc(peekText(x))} <span class="muted">(${agoShort(x.quando)} fa)</span></li>`)
        .join("");
      const eventi = p.eventi.length
        ? `<b>I suoi eventi</b><ul>${p.eventi
            .map(
              (e) =>
                `<li>${esc(e.titolo || "evento cancellato")} <span class="muted">(${
                  e.stato === "pending" ? "in attesa" : e.stato || ""
                }${e.quando ? " · " + dayShort(e.quando) : ""})</span></li>`
            )
            .join("")}</ul>`
        : "";
      const msg = p.ultimoMessaggio
        ? `<b>Ultimo messaggio${p.ultimoMessaggio.evento ? " in " + esc(p.ultimoMessaggio.evento) : ""}</b>
           <div>“${esc(p.ultimoMessaggio.testo)}” <span class="muted">${agoShort(p.ultimoMessaggio.quando)} fa</span></div>`
        : "";
      const testo = [
        p.testo.bio ? `<b>Si racconta</b><div>${esc(p.testo.bio)}</div>` : "",
        p.testo.cerca ? `<b>Cerca</b><div>${esc(p.testo.cerca)}</div>` : "",
        p.testo.fatto ? `<b>Ha fatto</b><div>${esc(p.testo.fatto)}</div>` : "",
      ].join("");
      const pos = righePosizioni(p);
      const faccia = p.fotoUrl
        ? `<img class="pcard-av" src="${esc(p.fotoUrl)}" alt="" loading="lazy" decoding="async">`
        : `<span class="pcard-av pcard-av-vuota">${esc((p.nome || "?")[0].toUpperCase())}</span>`;
      return `<div class="pcard${schedeAperte.has(p.email) ? " open" : ""}" data-people="${esc(p.email || "")}">
        <div class="pcard-top">${faccia}<b>${esc(p.nome)}</b>${p.padrone ? '<span class="pcard-you">tu</span>' : ""}</div>
        ${chi ? `<div class="pcard-sub">${esc(chi)}</div>` : ""}
        <div class="pcard-contatti">
          ${p.email ? `<a href="mailto:${esc(p.email)}">✉ ${esc(p.email)}</a>` : ""}
          ${p.telefono ? `<a href="tel:${esc(p.telefono)}">📞 ${esc(p.telefono)}</a>` : ""}
          ${p.citta ? `<span>📍 ${esc(p.citta)}</span>` : ""}
        </div>
        <div class="pcard-time">iscritta/o il ${dayShort(p.iscritto)} · ultimo accesso ${
          p.ultimo ? agoShort(p.ultimo) + " fa" : "mai"
        }${p.modo ? " · " + esc(p.modo) : ""}${p.aperto ? " · aperta " + agoShort(p.aperto) + " fa" : ""}</div>
        ${pos.riga}
        <div class="pcard-line">${ver ? esc(ver) : "nessuna verifica"}</div>
        <div class="pcard-line">${esc(nums)}</div>
        ${p.schermate.length ? `<div class="pcard-line">Dove va: ${esc(p.schermate.slice(-6).join(", "))}</div>` : ""}
        <div class="pcard-line">${
          p.tocchi.length
            ? "Ultimo tocco: " + esc(peekText(p.tocchi[0])) + " · " + agoShort(p.tocchi[0].quando) + " fa"
            : "nessun tocco registrato"
        }</div>
        <div class="pcard-more">
          ${gusti ? `<b>Gli piace</b><div>${esc(gusti)}</div>` : ""}
          ${testo}
          ${eventi}
          ${msg}
          ${pos.log}
          ${tocchi ? `<b>Cosa tocca</b><ul>${tocchi}</ul>` : ""}
        </div>
      </div>`;
    })
    .join("");
  box.querySelectorAll(".pcard").forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest("a")) return;
      const aperta = card.classList.toggle("open");
      const chi = card.dataset.people || "";
      if (chi) {
        if (aperta) schedeAperte.add(chi);
        else schedeAperte.delete(chi);
      }
    };
  });
}

async function openStats() {
  show("stats");
  peek("numeri_aperti", "");
  loadOwnerFaces();
  loadFotoDaVerificare();
  loadLive();
  loadPeople();
  loadPushStato();
  loadSegnalazioni();
  loadMoodStats();
  loadSecurity();
  // mentre guardi i numeri, avvisi e segnalazioni si rinfrescano da soli
  clearInterval(statTimer);
  statTimer = setInterval(() => {
    const el = $("#stats");
    if (!el || el.hidden) {
      clearInterval(statTimer);
      statTimer = 0;
      return;
    }
    if (document.hidden) return;
    loadPushStato();
    loadSegnalazioni();
    loadMoodStats();
  }, 8000);
  clearInterval(liveTimer);
  // si aggiorna da solo mentre guardi
  liveTimer = setInterval(() => {
    if ($("#stats") && !$("#stats").hidden) {
      loadLive();
      loadPeople();
    }
    else {
      clearInterval(liveTimer);
      liveTimer = null;
    }
  }, 2500);
  const nums = $("#statsNums"), charts = $("#statsCharts");
  if (nums) nums.innerHTML = `<p class="muted">Un attimo…</p>`;
  if (charts) charts.innerHTML = "";
  const range = $("#statsRange");
  if (range) {
    range.querySelectorAll("[data-d]").forEach((b) => {
      b.classList.toggle("on", Number(b.dataset.d) === statsDays);
      b.onclick = () => {
        statsDays = Number(b.dataset.d) || 7;
        openStats();
      };
    });
  }
  // il permesso dei numeri scade: invece di chiedere di rientrare, lo rinnovo da solo
  const leggiNumeri = async () => {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const res = await fetch(`/api/owner/stats?days=${statsDays}&device=${encodeURIComponent(device)}&t=${Date.now()}&token=` + encodeURIComponent(token), {
      headers: { "content-type": "application/json" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error("no");
    return res.json();
  };
  try {
    let dati;
    try {
      dati = await leggiNumeri();
    } catch {
      // permesso scaduto: lo chiedo di nuovo, senza far rifare il login
      try {
        const r = await api("/owner/token", {
          method: "POST",
          body: JSON.stringify({ token: localStorage.getItem(OWNER_TOKEN_KEY) || "" }),
        });
        if (r && r.token) localStorage.setItem(OWNER_TOKEN_KEY, r.token);
      } catch {}
      dati = await leggiNumeri();
    }
    renderStats(dati);
    // mentre guardi, i numeri si aggiornano da soli: la community è viva
    clearInterval(statsDataTimer);
    statsDataTimer = setInterval(async () => {
      if (document.hidden || !$("#stats") || $("#stats").hidden) return;
      try {
        renderStats(await leggiNumeri());
      } catch {}
    }, 30000);
  } catch {
    if (nums) nums.innerHTML = "";
    if (charts)
      charts.innerHTML = `<p class="muted">Non riesco a leggere i numeri adesso. Riprova tra poco: se resta così, rientra con la tua mail.</p>`;
  }
}

