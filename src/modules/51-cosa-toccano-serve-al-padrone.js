/* ---------- cosa toccano: serve al padrone ---------- */
let peekQueue = [];
let peekTimer = null;
function peek(cosa, su) {
  try {
    if (!device) return;
    peekQueue.push({ k: String(cosa).slice(0, 24), d: String(su == null ? "" : su).slice(0, 80) });
    if (peekQueue.length >= 12) flushPeek();
    else if (!peekTimer) peekTimer = setTimeout(flushPeek, 6000);
  } catch {}
}
function flushPeek() {
  try { clearTimeout(peekTimer); } catch {}
  peekTimer = null;
  const items = peekQueue.splice(0, 12);
  if (!items.length) return;
  const body = JSON.stringify({ device, items });
  try {
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon && navigator.sendBeacon("/api/peek", blob)) return;
  } catch {}
  api("/peek", { method: "POST", body }).catch(() => {});
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushPeek();
});

// quanti giorni fa: "oggi", "ieri", "3 giorni fa"
function quandoFa(ts) {
  const g = Math.floor((Date.now() - Number(ts || 0)) / 864e5);
  if (g <= 0) return t("past.oggi");
  if (g === 1) return t("past.ieri");
  return t("past.giorni", { n: g });
}

let pastCaricati = 0;
let pastLetto = false;
let passatiVoti = [];
let pastPadrone = false;
let pastInCorso = null;

// i generi che non mi piacciono di una persona: "chi organizza|categoria"
let evitati = load(K.evitati, {}) || {};

function bumpEvitato(p, on) {
  const chi = String((p && p.host) || "").trim();
  if (!chi) return;
  const k = chi + "|" + String(p.cat || "");
  if (on) {
    evitati[k] = Date.now();
    toast(t("voti.meno"));
  } else {
    delete evitati[k];
  }
  save(K.evitati, evitati);
  renderList();
}

function stelleHtml(n, id) {
  const piene = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  const stelle = [1, 2, 3, 4, 5]
    .map((i) =>
      id
        ? `<button class="st ${i <= piene ? "on" : ""}" type="button" data-stelle="${i}" data-ev="${esc(id)}" aria-label="${i}">★</button>`
        : `<span class="st ${i <= piene ? "on" : ""}" aria-hidden="true">★</span>`
    )
    .join("");
  return `<span class="sts">${stelle}</span>`;
}

function giornoBreve(ms) {
  try { return new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short" }).format(new Date(ms)); } catch { return ""; }
}

// la categoria di un ricordo anche quando non è salvata: la ricavo dal nome
const CAT_REGOLE = [
  [/yoga|meditazion|spa|sauna|massagg|benessere|respiraz|pilates|stretch/, "benessere"],
  [/corsa|calcio|padel|tennis|palestra|bici|nuoto|trekking|escursion|sport|arrampic/, "sport"],
  [/musica|concerto|live|jazz|dj|karaoke|coro|band/, "musica"],
  [/cinema|film|teatro|museo|mostra|libro|arte|fotografia|cultura/, "cinema"],
  [/cena|pranzo|aperitivo|pizza|vino|birra|cucin|food|brunch|caffè|gelato/, "serate"],
  [/gioco|giochi|quiz|biliardo|bowling|scacchi|escape|laser/, "giochi"],
  [/pittura|disegno|ceramica|fotografia creativa|creativ|scrittura|musica/, "creativita"],
  [/mare|montagna|parco|natura|orto|giardin|picnic|campeggio/, "natura"],
  [/cane|gatto|animal|pet/, "animali"],
  [/volontariato|pulizia|raccolta|aiuto|donazion/, "volontariato"],
  [/lingua|inglese|spagnolo|conversazione/, "lingue"],
  [/viaggio|gita|tour|visita/, "viaggi"],
  [/code|tech|computer|robot|coding/, "tech"],
  [/conoscere|incontro|amici|gruppo|community/, "sociale"],
];
function catDaTesto(txt) {
  const s = String(txt || "").toLowerCase();
  for (const [re, id] of CAT_REGOLE) if (re.test(s)) return id;
  return "creativita";
}

// emoji per l'evento specifico: prima le cose precise (Natale, Etna), poi il genere
const EMO_EVENTO = [
  [/natale|albero|presepe|babbo/, "🎄"],
  [/autunno/, "🍂"],
  [/etna|vulcan|crater|lava/, "🌋"],
  [/tramonto|alba\b/, "🌅"],
  [/festa|party|compleanno|festegg/, "🥳"],
  [/fontana|grafica|linguagg/, "🎨"],
  [/schiena|trek|escursion|sentiero|camminat|passeggi|montagna|trail/, "🥾"],
  [/mare|spiaggia|snorkel|bagno|bagni/, "🏖️"],
  [/barca|vela|kayak|\bsup\b/, "⛵"],
  [/pizza/, "🍕"],
  [/aperitivo|vino|birra|cocktail|drink/, "🍷"],
  [/gelato/, "🍦"],
  [/caff[eè]|colazion|brunch/, "☕"],
  [/cena|pranzo|ristor|cucin|food|pasta/, "🍽️"],
  [/karaoke/, "🎤"],
  [/concerto|live|jazz|band|\bdj\b/, "🎸"],
  [/musica|coro/, "🎶"],
  [/cinema|film|cineforum/, "🎬"],
  [/teatro|cabaret|stand ?up|spettacol/, "🎭"],
  [/comics|fumett|libro|lettura|book|poesia/, "📚"],
  [/museo|mostra|arte|galleria/, "🖼️"],
  [/foto/, "📸"],
  [/pittura|ceramica|disegno|creativ|scrittura|murales/, "✏️"],
  [/calcio/, "⚽"],
  [/padel|tennis/, "🎾"],
  [/basket/, "🏀"],
  [/corsa|running|maratona/, "🏃"],
  [/bici|ciclo/, "🚴"],
  [/nuoto|piscina/, "🏊"],
  [/arrampic|boulder/, "🧗"],
  [/yoga|pilates|medit|palestra|benessere/, "🧘"],
  [/gioc|quiz|biliardo|bowling|scacchi|escape|laser/, "🎲"],
  [/cane|gatto|animal|pet/, "🐾"],
  [/volontari|pulizia|raccolta|donazion/, "🌱"],
  [/lingu|inglese|spagnolo|conversazione/, "🗣️"],
  [/viaggi|gita|tour|visita/, "🧳"],
  [/code|tech|computer|robot|coding/, "💻"],
  [/picnic|parco|giardin|orto/, "🧺"],
  [/bosco|campeggio|natura|montagn/, "🌲"],
  [/incontr|amici|conoscere|community|gruppo|sociale/, "🤝"],
];
const EMO_CATEGORIA = {
  sport: "🏅", musica: "🎶", cinema: "🎬", natura: "🌲", benessere: "🧘", serate: "🍸",
  sociale: "🤝", viaggi: "🧳", animali: "🐾", creativita: "🎨", giochi: "🎲",
  volontariato: "🌱", lingue: "🗣️", tech: "💻",
};
function emojiRicordo(p, cat) {
  const txt = `${p.titolo || ""} ${p.att || ""}`.toLowerCase();
  for (const [re, e] of EMO_EVENTO) if (re.test(txt)) return e;
  return EMO_CATEGORIA[cat] || "✨";
}

// la copertina di un ricordo senza foto: gradiente + emoji dell'evento, mai vuota
function copertinaRicordo(p, grande) {
  const cat = p.cat || catDaTesto((p.att || "") + " " + (p.titolo || ""));
  return `<span class="past-cover${grande ? " past-cover--big" : ""}" data-cat="${esc(cat)}" aria-hidden="true">
    <span class="pc-emo">${emojiRicordo(p, cat)}</span><i>${esc(catName(cat) !== cat ? catName(cat) : "")}</i></span>`;
}

// una riga di ricordo: si tocca e si apre tutto (foto, voti, com'è andata)
function pastCard(p) {
  const v = p.voti || { media: 0, stelle: 0, like: 0, dislike: 0, mio: 0, mie: 0 };
  const dove = [p.luogo, p.citta].filter(Boolean).join(", ");
  const quando = giornoBreve(p.quando);
  const persone = p.persone ? (p.persone === 1 ? t("past.persona") : t("past.persone", { n: p.persone })) : "";
  const luogo = p.privato && !p.luogo
    ? `<span class="pcard-priv">🔒 ${esc(t("past.privato"))}</span>`
    : dove ? `<span class="pcard-where">${esc(dove)}</span>` : "";
  return `<button class="pcard pcard--mini" type="button" data-past="${esc(p.id)}">
    ${p.foto
      ? `<img class="pcard-foto" src="${esc(p.foto)}" alt="" loading="lazy" decoding="async">`
      : copertinaRicordo(p)}
    <span class="pcard-go" aria-hidden="true">›</span>
    <span class="pcard-t">
      <b>${esc(p.titolo || t("past.generico"))}</b>
      <span class="pcard-sub">
        ${luogo}
        <span class="pcard-meta">
          <span class="pcard-when">${esc(quando)}</span>${persone ? `<span class="pcard-dot" aria-hidden="true">·</span><span class="pcard-who">${esc(persone)}</span>` : ""}
        </span>
      </span>
      <span class="pcard-voto">${v.mie ? `<span class="pv-mine">★ ${v.mie}/5</span> · ` : ""}${v.stelle ? `${v.stelle} ${v.stelle === 1 ? "voto" : "voti"}` : esc(t("voti.nessuno"))}</span>
    </span>
  </button>`;
}

// ---- la ricerca mentre si scrive --------------------------------------------
// un solo motore per la home e per i ricordi: scrivi, e sotto arrivano i nomi
function piega(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function dataSug(ms) {
  const n = Number(ms) || 0;
  if (!n) return "";
  return new Date(n).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}

let sugSeq = 0;
const sugStato = new WeakMap();

function chiudiSug(out, input) {
  if (!out) return;
  out.classList.remove("up");
  out.hidden = true;
  out.innerHTML = "";
  if (input) input.setAttribute("aria-expanded", "false");
  sugStato.delete(out);
}

async function cercaSuggerimenti(testo, out, input, scegli) {
  const scritto = String(testo || "").trim();
  if (!out) return;
  if (scritto.length < 2) return chiudiSug(out, input);
  const mio = ++sugSeq;
  out.hidden = false;
  if (input) input.setAttribute("aria-expanded", "true");
  // se sotto il campo c'è poco spazio i suggerimenti salgono sopra: si vedono lo stesso
  if (input) {
    const r = input.getBoundingClientRect();
    const sotto = window.innerHeight - r.bottom;
    out.classList.toggle("up", sotto < 260 && r.top > sotto);
  }
  out.innerHTML = `<p class="sg-wait">${esc(t("search.wait"))}</p>`;
  let r;
  try {
    r = await api("/search?q=" + encodeURIComponent(scritto) + "&device=" + encodeURIComponent(device));
  } catch {
    if (mio === sugSeq) out.innerHTML = `<p class="sg-wait">${esc(t("toast.error"))}</p>`;
    return;
  }
  if (mio !== sugSeq) return;
  // ogni campo cerca solo nel suo mondo: eventi in programma o ricordi
  const soloRicordi = input && input.id === "pastSearchIn";
  const soloEventi = input && input.id === "search";
  const voci = [
    ...(soloRicordi ? [] : (r.events || []).map((x) => ({ ...x, tipo: "ev" }))),
    ...(soloEventi ? [] : (r.past || []).map((x) => ({ ...x, tipo: "past" }))),
  ];
  if (!voci.length) {
    out.innerHTML = `<p class="sg-wait">${esc(t("search.none", { q: scritto }))}</p>`;
    sugStato.delete(out);
    return;
  }
  const riga = (x, i) => {
    const sotto = [dataSug(x.when), x.place || "", x.joined ? t("search.people", { n: x.joined }) : ""]
      .filter(Boolean)
      .join(" · ");
    return `<button class="sg-i" type="button" role="option" data-sg="${i}">
      <span class="sg-main"><b>${esc(x.title || "—")}</b>${sotto ? `<i>${esc(sotto)}</i>` : ""}</span>
      <span class="sg-go" aria-hidden="true">›</span>
    </button>`;
  };
  const gruppo = (titolo, lista) =>
    lista.length ? `<p class="sg-sec">${esc(t(titolo))}</p>${lista.map((x) => riga(x, voci.indexOf(x))).join("")}` : "";
  out.innerHTML =
    gruppo("search.soon", voci.filter((x) => x.tipo === "ev")) +
    gruppo("search.past", voci.filter((x) => x.tipo === "past"));
  sugStato.set(out, { voci, scelto: -1, scegli });
  out.querySelectorAll("[data-sg]").forEach((b) => {
    // senza questo il campo perderebbe il fuoco prima del tocco
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      const x = voci[Number(b.dataset.sg)];
      if (!x) return;
      chiudiSug(out, input);
      scegli(x);
    };
  });
}

function sugTasti(e, out, input, scegli) {
  const st = out ? sugStato.get(out) : null;
  if (!st || !st.voci.length) return;
  const n = st.voci.length;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (st.scelto < 0) st.scelto = e.key === "ArrowDown" ? 0 : n - 1;
    else st.scelto = (st.scelto + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
    out.querySelectorAll("[data-sg]").forEach((b) => b.classList.toggle("on", Number(b.dataset.sg) === st.scelto));
    const att = out.querySelector("[data-sg].on");
    if (att) att.scrollIntoView({ block: "nearest" });
    return;
  }
  if (e.key === "Escape") return chiudiSug(out, input);
  if (e.key === "Enter" && st.scelto >= 0) {
    e.preventDefault();
    const x = st.voci[st.scelto];
    chiudiSug(out, input);
    scegli(x);
  }
}

// un suggerimento scelto: l'evento si apre, il ricordo pure (caricandolo se serve)
function apriSuggerimento(x, daiRicordi) {
  if (!x) return;
  if (x.tipo !== "past") {
    if (daiRicordi) hide("passati");
    openDetail(x.id);
    return;
  }
  const vai = () => {
    if (daiRicordi) hide("passati");
    openPast(x.id);
  };
  if (passatiVoti.some((p) => p.id === x.id)) return vai();
  loadPast()
    .then(() => {
      if (passatiVoti.some((p) => p.id === x.id)) vai();
      else toastErr(t("toast.error"));
    })
    .catch(() => toastErr(t("toast.error")));
}

// dentro la community i ricordi stanno in una cartella: gli ultimi tre e "vedi tutti"
let passatiAperti = false;

function paintPastFolder() {
  const box = $("#pastBox");
  if (!box) return;
  if (!passatiVoti.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<div class="past-folder">
    <div class="past-folder-top">
      <span class="pf-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><defs><linearGradient id="pfIcoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2ffa6"/><stop offset=".55" stop-color="#d7ff3e"/><stop offset="1" stop-color="#7fd21c"/></linearGradient></defs><path d="M10.2 2.4c1.15 5.1 3.3 7.25 8.4 8.4-5.1 1.15-7.25 3.3-8.4 8.4-1.15-5.1-3.3-7.25-8.4-8.4 5.1-1.15 7.25-3.3 8.4-8.4z" fill="url(#pfIcoGrad)"/><path d="M10.2 8.4c.35 1.55 1 2.2 2.55 2.55-1.55.35-2.2 1-2.55 2.55-.35-1.55-1-2.2-2.55-2.55 1.55-.35 2.2-1 2.55-2.55z" fill="#fbffe0" opacity=".45"/><path d="M18.3 13.2c.45 1.95 1.25 2.75 3.2 3.2-1.95.45-2.75 1.25-3.2 3.2-.45-1.95-1.25-2.75-3.2-3.2 1.95-.45 2.75-1.25 3.2-3.2z" fill="#d7ff3e"/><circle cx="19" cy="5.6" r="1.15" fill="#ecff8a"/></svg></span>
      <span class="pf-txt"><b>${esc(t("past.folder"))}</b><i>${esc(t("past.folderSub"))}</i></span>
      <span class="pf-n">${passatiVoti.length}</span>
    </div>
    <div class="pcards pcards--h">${passatiVoti.slice(0, 8).map(pastCard).join("")}</div>
    <button class="past-go" type="button" data-past-all="1">${esc(t("past.vediTutti"))} <span class="past-go-n">${passatiVoti.length}</span> ›</button>
  </div>`;
  box.hidden = false;
  box.querySelectorAll("[data-past]").forEach((b) => { b.onclick = () => openPast(b.dataset.past); });
  const all = box.querySelector("[data-past-all]");
  if (all) all.onclick = openPassati;
}

async function loadPast() {
  const box = $("#pastBox");
  if (!box) return;
  if (pastLetto && Date.now() - pastCaricati < 60000) return paintPastFolder();
  // se la richiesta è già partita (prefetch o ingresso in Community) aspetto quella
  if (pastInCorso) return pastInCorso;
  pastCaricati = Date.now();
  pastInCorso = (async () => {
    try {
      const qs = new URLSearchParams({ full: "1", limit: "200", device });
      if (meEmail()) qs.set("email", meEmail());
      const d = await api("/past?" + qs.toString());
      passatiVoti = d.passati || [];
      pastLetto = true;
      pastPadrone = Boolean(d.padrone);
      paintPastFolder();
      if (passatiAperti) renderPassati();
    } catch {
      box.hidden = true;
    } finally {
      pastInCorso = null;
    }
  })();
  return pastInCorso;
}

let passatiFiltro = "recenti";
let passatiQ = "";

function openPassati() {
  passatiAperti = true;
  // ogni volta si riparte dal campo vuoto: i ricordi sono tutti lì
  const inp = $("#pastSearchIn");
  if (inp) inp.value = "";
  passatiQ = "";
  const x = $("#pastSearchX");
  if (x) x.hidden = true;
  chiudiSug($("#pastSug"), inp);
  renderPassati();
  show("passati");
}

function passatiScelti() {
  let list = passatiVoti.slice();
  const f = passatiFiltro;
  // quello che scrivi vale anche qui: i ricordi si assottigliano mentre digiti
  const teso = piega(passatiQ).trim();
  if (teso)
    list = list.filter((p) =>
      piega([p.titolo, p.att, p.luogo, p.citta, catName(p.cat)].join(" ")).includes(teso)
    );
  if (f === "preferiti") list = list.filter((p) => savedIds.includes(p.id));
  else if (f === "passioni") {
    const gusti = new Set(
      [
        ...((person && person.interests) || []),
        ...Object.keys(taste.a || {}),
        ...Object.keys(taste.c || {}),
      ].map((x) => String(x).toLowerCase())
    );
    list = list.filter(
      (p) => gusti.has(String(p.att || "").toLowerCase()) || gusti.has(String(catName(p.cat) || "").toLowerCase())
    );
  } else if (f.indexOf("cat:") === 0) {
    const id = f.slice(4);
    list = list.filter((p) => p.cat === id);
  }
  if (f === "voto") list.sort((a, b) => ((b.voti && b.voti.media) || 0) - ((a.voti && a.voti.media) || 0) || (b.quando || 0) - (a.quando || 0));
  else list.sort((a, b) => (b.quando || 0) - (a.quando || 0));
  return list;
}

function renderPassati() {
  const filtri = $("#pastFiltriList");
  const box = $("#passatiList");
  if (!box) return;
  const cats = [...new Set(passatiVoti.map((p) => p.cat).filter(Boolean))];
  const chips = [
    ["recenti", t("past.filtroRecenti")],
    ["voto", t("past.filtroVoto")],
    ["preferiti", t("past.filtroFav")],
    ["passioni", t("past.filtroPassioni")],
    ...cats.map((c) => ["cat:" + c, catName(c)]),
  ];
  // v708: tutti i filtri stanno in un pannello solo, aperto dal tasto Filtri
  if (filtri) {
    filtri.innerHTML = chips
      .map(([k, label]) => `<button class="pf-opt ${passatiFiltro === k ? "on" : ""}" type="button" data-pf="${esc(k)}"><span>${k === "preferiti" ? heartIcon(true) : ""}${esc(label)}</span><i>${passatiFiltro === k ? "✓" : ""}</i></button>`)
      .join("");
    filtri.querySelectorAll("[data-pf]").forEach((b) => {
      b.onclick = () => { passatiFiltro = b.dataset.pf; renderPassati(); hide("pastFiltri"); };
    });
  }
  const fc = $("#pastFilterCount");
  if (fc) {
    const n = passatiFiltro && passatiFiltro !== "recenti" ? 1 : 0;
    fc.textContent = String(n);
    fc.hidden = !n;
  }
  const list = passatiScelti();
  const vuoto = passatiQ.trim()
    ? t("search.none", { q: passatiQ.trim() })
    : passatiFiltro === "preferiti"
      ? t("past.favEmpty")
      : t("past.passEmpty");
  box.innerHTML = list.length ? list.map(pastCard).join("") : `<div class="empty"><b>${esc(vuoto)}</b></div>`;
  box.querySelectorAll("[data-past]").forEach((b) => { b.onclick = () => openPast(b.dataset.past); });
}

// v708: il tasto Filtri accanto alla ricerca dei ricordi
(function initPastFiltri708() {
  const b = $("#pastFilterBtn");
  if (b) b.onclick = () => { renderPassati(); show("pastFiltri"); };
  const r = $("#pastFiltriReset");
  if (r) r.onclick = () => { passatiFiltro = "recenti"; renderPassati(); hide("pastFiltri"); };
})();

// l'evento passato si apre per intero: le foto, chi c'era, e sotto le recensioni
function openPast(id) {
  const p = passatiVoti.find((x) => x.id === id);
  if (!p) return;
  const box = $("#pastDetailBody");
  if (!box) return;
  const v = p.voti || { media: 0, stelle: 0, like: 0, dislike: 0, mio: 0, mie: 0 };
  const dove = [p.luogo, p.citta].filter(Boolean).join(", ");
  // se il ricordo non ha foto sue, mostro quelle che la community ha taggato con lui
  const com = Array.isArray(p.communityFotos) ? p.communityFotos : [];
  const comN = Number(p.communityN || com.length) || 0;
  const sue = Array.isArray(p.fotos) && p.fotos.length;
  const daCommunity = !sue && com.length > 0;
  const foto = sue
    ? `<div class="det-photos">${p.fotos.map((u) => `<img src="${esc(u)}" alt="${esc(t("detail.photos"))}" loading="lazy" decoding="async">`).join("")}</div>`
    : com.length
      ? `<div class="det-photos det-photos-tag">${com.map((u) => `<img src="${esc(u)}" alt="${esc(t("detail.photos"))}" loading="lazy" decoding="async">`).join("")}</div>`
      : copertinaRicordo(p, true);
  // il tag del ricordo: la sua raccolta di foto, e per chi c'era il modo di aggiungerne
  const possoTag = Boolean(p.elenco && p.elenco.some((x) => x.io));
  const communityBlocco = comN || possoTag
    ? `<div class="evcom">
        <div class="evcom-top"><span class="evcom-tag">#${esc(p.titolo || t("past.generico"))}</span>${comN ? `<span class="evcom-n">${esc(t("com.n", { n: comN }))}</span>` : ""}</div>
        ${!daCommunity && com.length ? `<div class="evcom-grid">${com.map((u) => `<img class="evcom-ph" src="${esc(u)}" alt="" loading="lazy" decoding="async">`).join("")}</div>` : ""}
        ${possoTag ? `<button class="evcom-add" id="pastComAdd" type="button"><span aria-hidden="true">+</span>${esc(t("com.add"))}</button>` : ""}
        ${comN ? "" : `<p class="evcom-sub">${esc(t("com.none"))}</p>`}
      </div>`
    : "";
  box.innerHTML = `
    <button class="x" data-close type="button" aria-label="Chiudi">×</button>
    <div class="det-tags"><span class="tag">${esc(catName(p.cat))}</span><span class="when">${esc(giornoBreve(p.quando))} · ${esc(t("past.eventoPassato"))}</span></div>
    <h2 class="det-title">${esc(p.titolo || t("past.generico"))}</h2>
    ${(p.modificabile || pastPadrone) ? `<button class="btn ghost wide" id="pastEditBtn" type="button">Modifica il ricordo</button>` : ""}
    ${foto}
    ${communityBlocco}
    <p class="det-sub">${esc(dove)}${p.persone ? `${dove ? " · " : ""}${esc(p.persone === 1 ? t("past.persona") : t("past.persone", { n: p.persone }))}` : ""}</p>
    ${p.att ? `      <p class="hint">${esc(p.att)}</p>` : ""}
    ${p.short ? `<p class="det-short">${esc(p.short)}</p>` : ""}
    ${(p.online || prezzoTesto(p.price)) ? `<div class="det-meta">${p.online ? `<span class="pill online-p">💻 Era online</span>` : ""}${prezzoTesto(p.price) ? `<span class="pill price-p">${esc(prezzoTesto(p.price))}</span>` : ""}</div>` : ""}
    ${p.privato && !p.luogo ? `<p class="hint priv-note">🔒 ${esc(t("past.privatoNota"))}</p>` : ""}
    ${p.descrizione ? `<div class="det-desc"><p class="sec">${esc(t("past.descrizione"))}</p><p class="body">${esc(p.descrizione)}</p></div>` : ""}
    ${Array.isArray(p.elenco) && p.elenco.length
      ? `<div class="det-desc"><p class="sec">Chi c'era</p><div class="chi-cera">${p.elenco
          .map((q) => `<span class="chi${q.io ? " io" : ""}">${esc(q.nome)}${q.io ? " (tu)" : ""}</span>`)
          .join("")}</div></div>`
      : p.posso
        ? `<p class="hint">Nessun nome registrato per questo ricordo.</p>`
        : `<p class="hint">🔒 L'elenco di chi c'era lo vedono solo le persone che hanno partecipato.</p>`}
    <p class="sec">${esc(t("past.recensioni"))}</p>
    <div class="rec-box">
      <div class="rec-media">${v.stelle ? `<b>${esc(String(v.media))}</b><span>${esc(t("voti.su5", { n: v.stelle }))}</span>` : `<b>–</b><span>${esc(t("voti.nessuno"))}</span>`}</div>
      <div class="rec-stelle">${stelleHtml(v.mie || 0, p.posso ? p.id : "")}<span class="why" data-why="ricordi.voto" aria-hidden="true">?</span></div>
      ${v.stelle ? `<span class="rec-voti">${v.stelle} ${v.stelle === 1 ? "voto" : "voti"}${v.media ? ` · media ${v.media}` : ""}${v.mie ? ` · il tuo: ${v.mie}/5` : ""}</span>` : ""}
      ${p.posso
        ? `<div class="pcard-voti rec-pollice">
            <button class="pv up ${v.mio === 1 ? "on" : ""}" type="button" data-pvoto="1" data-ev="${esc(p.id)}">👍 ${esc(t("voti.like"))}</button>
            <button class="pv down ${v.mio === -1 ? "on" : ""}" type="button" data-pvoto="-1" data-ev="${esc(p.id)}">👎 ${esc(t("voti.dislike"))}</button>
          </div>`
        : `<p class="hint">${esc(t("past.soloChi"))}</p>`}
      <p class="hint">${esc(t("past.recensioniNota"))}</p>
    </div>`;
  box.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => hide("pastDetail"); });
  // due tocchi sulla stessa stella (o sullo stesso pollice) annullano il voto
  box.querySelectorAll("[data-stelle]").forEach((b) => {
    b.onclick = () => {
      const s = Number(b.dataset.stelle);
      votaPassato(b.dataset.ev, v.mio || 0, s === (v.mie || 0) ? 0 : s);
    };
  });
  box.querySelectorAll("[data-pvoto]").forEach((b) => {
    b.onclick = () => {
      const pv = Number(b.dataset.pvoto);
      votaPassato(b.dataset.ev, pv === v.mio ? 0 : pv, v.mie || 0);
    };
  });
  const changeBtn = box.querySelector("#pastEditBtn");
  if (changeBtn) changeBtn.onclick = () => openPastEdit(p);
  const addTag = box.querySelector("#pastComAdd");
  if (addTag) addTag.onclick = () => openPostTag(p.id, p.titolo);
  show("pastDetail");
  ricordaPannello("pastDetail", { ev: id });
}

// le foto di un ricordo: si vedono subito e si possono aggiungere o togliere
// anche quando l'evento passato non ne aveva nessuna
let fotoRicordo = [];
// quante foto si stanno ancora caricando: il ricordo non si salva a metà
let fotoInCorso = 0;

function disegnaFotoRicordo() {
  const box = $("#pastPhotos");
  const add = $("#pastPhotoAdd");
  const inp = $("#pastPhotoInput");
  if (!box) return;
  box.innerHTML = fotoRicordo
    .map(
      (k, i) =>
        `<div class="ph"><img src="/api/photo/${esc(k)}" alt="" loading="lazy" decoding="async"><span class="ph-n">${i + 1}</span><button type="button" data-nophoto-ricordo="${i}" aria-label="${esc(t("create.photoRemove"))}">×</button></div>`
    )
    .join("");
  if (add) {
    add.hidden = fotoRicordo.length >= 3;
    add.innerHTML = `<span class="pp-plus" aria-hidden="true">+</span>
      <span class="pp-t"><b>${esc(t(fotoRicordo.length ? "create.photoMore" : "create.photoAdd2"))}</b>
      <i>${esc(t("create.photoSub", { n: fotoRicordo.length }))}</i></span>`;
    add.onclick = () => {
      if (fotoRicordo.length >= 3) return toast(t("create.photoMax"));
      apriSceltaFoto("past");
    };
  }
  box.querySelectorAll("[data-nophoto-ricordo]").forEach((b) => {
    b.onclick = () => {
      fotoRicordo.splice(Number(b.dataset.nophotoRicordo), 1);
      disegnaFotoRicordo();
    };
  });
  if (inp) {
    inp.onchange = async () => {
      const files = [...(inp.files || [])];
      inp.value = "";
      for (const f of files) {
        if (fotoRicordo.length >= 3) { toast(t("create.photoMax")); break; }
        await aggiungiFotoRicordo(f);
      }
    };
  }
}

async function aggiungiFotoRicordo(file) {
  fotoInCorso += 1;
  const box = $("#pastPhotos");
  let segnaposto = null;
  if (box) {
    segnaposto = document.createElement("div");
    segnaposto.className = "ph loading";
    segnaposto.textContent = "…";
    box.appendChild(segnaposto);
  }
  try {
    let data = await riduciFoto(file);
    for (let i = 0; i < 2 && data.length > 380 * 1024; i++) data = await riduciFoto(file, 1100 - i * 300, 0.7);
    const r = await api("/event/photo", { method: "POST", body: JSON.stringify({ device, data }) });
    if (!r || !r.key) throw new Error((r && r.error) || "foto");
    fotoRicordo.push(r.key);
  } catch (e) {
    toast(String((e && e.message) || "").slice(0, 120) || t("create.photoMax"));
  } finally {
    fotoInCorso = Math.max(0, fotoInCorso - 1);
    if (segnaposto) segnaposto.remove();
    disegnaFotoRicordo();
  }
}

// chi ha creato il ricordo o il padrone sistema tutto: quello che scrive resta nei ricordi
function openPastEdit(p) {
  if (!p) return;
  const f = $("#pastEditForm");
  if (!f) return;
  fotoRicordo = (Array.isArray(p.fotos) && p.fotos.length ? p.fotos : (p.foto ? [p.foto] : []))
    .map((u) => String(u).split("/").pop())
    .filter(Boolean)
    .slice(0, 3);
  disegnaFotoRicordo();
  const pad = (n) => String(n).padStart(2, "0");
  const d = new Date(Number(p.quando) || Date.now());
  f.title.value = p.titolo || "";
  f.description.value = p.descrizione || "";
  f.place.value = p.posto || p.luogo || "";
  f.city.value = p.citta || "";
  f.activity.value = p.att || "";
  f.host.value = p.host || "";
  f.when.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const cats = (taxonomy && taxonomy.categories) || [];
  const scelte = cats.length ? cats : [{ id: p.cat }];
  f.category.innerHTML = scelte.map((c) => `<option value="${esc(c.id)}">${esc(catName(c.id))}</option>`).join("");
  f.category.value = p.cat || (scelte[0] && scelte[0].id) || "";
  const err = $("#pastEditErr");
  if (err) err.hidden = true;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const quando = f.when.value ? new Date(f.when.value).getTime() : Number(p.quando) || 0;
    const btn = f.querySelector('button[type="submit"]');
    const err0 = $("#pastEditErr");
    // la foto deve essere arrivata al server prima di salvare, sennò il ricordo
    // si scrive senza e la foto sembra sparita
    if (fotoInCorso > 0) {
      if (err0) {
        err0.textContent = "La foto si sta ancora caricando: aspetta un attimo e poi salva.";
        err0.hidden = false;
      }
      return;
    }
    if (btn) btn.disabled = true;
    try {
      await api(`/past/${p.id}`, {
        method: "POST",
        body: JSON.stringify({
          device,
          title: f.title.value.trim(),
          description: f.description.value.trim(),
          place: f.place.value.trim(),
          city: f.city.value.trim(),
          activity: f.activity.value.trim(),
          host: f.host.value.trim(),
          category: f.category.value,
          startsAt: quando,
          photos: fotoRicordo.slice(0, 3),
        }),
      });
      peek("ricordo_modificato", f.title.value.trim());
      hide("pastEdit");
      toast("Salvato");
      pastCaricati = 0;
      await loadPast();
      openPast(p.id);
    } catch (e2) {
      if (err) {
        err.textContent = (e2 && e2.data && e2.data.error) || t("toast.error");
        err.hidden = false;
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  show("pastEdit");
}

// il voto si può cambiare quando vuoi: conta l'ultimo
async function votaPassato(evId, vote, stars) {
  if (!evId) return;
  try {
    const body = { device, eventId: evId, vote, stars };
    if (meEmail()) body.email = meEmail();
    const r = await api("/rate", { method: "POST", body: JSON.stringify(body) });
    const p = passatiVoti.find((x) => x.id === evId);
    if (p && r && r.numeri) p.voti = r.numeri;
    if (!vote && !stars) toast(t("voti.annullato"));
    // il dislike dice che quel genere, con quella persona, non fa per me
    if (p) bumpEvitato(p, vote === -1);
    paintPastFolder();
    if (passatiAperti) renderPassati();
    if (!$("#pastDetail").hidden) openPast(evId);
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

function setView(name, push) {
  if (name === "profile") {
    openProfile();
    return;
  }
  if (name !== "home" && name !== "feed") name = "home";
  view = name;
  statoUI.v = name;
  salvaStato();
  peek("schermata", name);
  const home = $("#homeView");
  const feed = $("#feedView");
  if (home) home.hidden = name !== "home";
  if (feed) feed.hidden = name !== "feed";
  paintNav();
  if (push && !(view === name && storiaPila.length && storiaPila[storiaPila.length - 1].fuori === "view" && storiaPila[storiaPila.length - 1].v === name)) {
    spingiStato({ fuori: "view", v: name, stack: [] });
  }
  window.scrollTo(0, 0);
  try {
    sendView(name);
  } catch {}
  mascotteSegui();
  if (name === "feed") {
    loadPast();
    loadFeed(false);
  }
}

// riapro la schermata e i pannelli di prima: dopo un aggiornamento resti dove eri
async function riprendiDoveEri() {
  if (Date.now() - (statoUI.at || 0) > 3 * 3600 * 1000) {
    statoUI.s = [];
    salvaStato();
    return;
  }
  const pannelli = statoUI.s.filter((x) => x && PANNELLI_RIPRESA.has(x.id)).slice(-3);
  for (const p of pannelli) {
    try {
      if (p.id === "detail" && p.ev) await openDetail(p.ev);
      else if (p.id === "chat" && p.ev) await openChat(p.ev, p.t || "");
      else if (p.id === "pastDetail" && p.ev) { await loadPast(); openPast(p.ev); }
      else if (p.id === "profile") { if (person) openProfile(); else scordaPannello("profile"); }
      else if (p.id === "fav") openFav();
      else scordaPannello(p.id);
    } catch { scordaPannello(p.id); }
  }
}

function viewOpened() {
  return view !== "home";
}

function wireBack() {
  // v705: "indietro" riporta esattamente di una schermata. Ogni pannello aperto
  // ha la sua voce nella storia: si chiude solo quello in cima.
  window.addEventListener("popstate", (ev) => {
    if (ignoraIndietro > 0) {
      ignoraIndietro--;
      return;
    }
    const st = ev.state || {};
    // riallinea la pila delle voci nostre a dove siamo tornati
    if (st.fuori) {
      let trovata = -1;
      for (let k = storiaPila.length - 1; k >= 0; k--) {
        const x = storiaPila[k];
        if (x.fuori === st.fuori && x.id === st.id && x.v === st.v) { trovata = k; break; }
      }
      storiaPila.length = trovata >= 0 ? trovata + 1 : 0;
    } else {
      storiaPila.length = 0;
    }
    if (st.fuori === "sheet" && Array.isArray(st.stack)) {
      const tenere = new Set(st.stack);
      for (let k = strati.length - 1; k >= 0; k--) {
        if (!tenere.has(strati[k])) hide(strati[k], true);
      }
      return;
    }
    // qui non ci sono pannelli: chiudi quelli rimasti e torna alla vista giusta
    for (let k = strati.length - 1; k >= 0; k--) hide(strati[k], true);
    const v = st.fuori === "view" && st.v === "feed" ? "feed" : "home";
    if (view !== v) setView(v, false);
  });
  // toccare lo spazio vuoto attorno a una scheda la chiude
  document.querySelectorAll(".sheet").forEach((sh) => {
    sh.addEventListener("click", (e) => {
      if (e.target === sh) hide(sh.id);
    });
  });
}

