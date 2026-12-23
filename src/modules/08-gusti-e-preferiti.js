/* ---------- gusti e preferiti ---------- */
function bump(map, key, w) {
  if (!key) return;
  const v = Math.round(((map[key] || 0) + w) * 10) / 10;
  if (v > 0) map[key] = v;
  else delete map[key];
}

function learn(ev, w) {
  if (!ev) return;
  bump(taste.c, ev.category, w);
  bump(taste.a, ev.activity, w);
  if (w > 0) taste.n = (taste.n || 0) + 1;
  save(K.taste, taste);
  renderCats();
}

function sawEvent(id) {
  if (!id) return;
  seenIds[id] = Date.now();
  const keys = Object.keys(seenIds);
  if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete seenIds[k];
  save(K.seen, seenIds);
}

function tasteScore(ev) {
  let s = (taste.c[ev.category] || 0) * 1.2 + (taste.a[ev.activity] || 0) * 2;
  const ints = person && Array.isArray(person.interests) ? person.interests : [];
  if (ints.length && ev.activity) {
    const a = String(ev.activity).toLowerCase();
    if (ints.some((i) => String(i).toLowerCase() === a)) s += 6;
  }
  if (savedIds.includes(ev.id)) s += 4;
  const left = ev.startsAt - Date.now();
  if (left > 0 && left < 36 * 3600 * 1000) s += 1.2;
  if (seenIds[ev.id]) s += 0.2;
  return s;
}

function paintFav() {
  const n = savedIds.length;
  const badge = $("#favCount");
  if (badge) {
    badge.textContent = n > 99 ? "99" : String(n);
    badge.hidden = !n;
  }
  const b = $("#favBtn");
  if (b) b.classList.toggle("has", n > 0);
}

let favOrder = localStorage.getItem("fuori.favOrder") || "recenti";
let favCat = "";
let favAll = [];

async function openFav() {
  paintFav();
  const box = $("#favList");
  const chips = $("#favFiltri");
  const ids = savedIds.slice().reverse();
  if (chips) chips.innerHTML = "";
  show("fav");
  ricordaPannello("fav");
  box.onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    e.stopPropagation();
    openDetail(b.dataset.id);
  };
  if (!ids.length) {
    $("#favSub").textContent = t("fav.sub");
    box.innerHTML = `<div class="empty"><b>${esc(t("fav.empty"))}</b></div>`;
    return;
  }
  const first = ids.map((id) => favCache[id] || events.find((e) => e.id === id)).filter(Boolean);
  box.innerHTML = first.length ? first.map(card).join("") : `<p class="muted">${esc(t("home.loading"))}</p>`;
  $("#favSub").textContent = t(savedIds.length === 1 ? "fav.one" : "fav.count", { n: savedIds.length });
  const miss = ids.filter((id) => !favCache[id] && !events.some((e) => e.id === id));
  if (miss.length) {
    // quelli non ancora caricati li chiedo al server, in pochi alla volta
    const got = await Promise.all(
      miss.slice(0, 40).map((id) => api(`/events/${id}`).then((d) => d.event).catch(() => null))
    );
    for (const ev of got) if (ev) favCache[ev.id] = ev;
  }
  favAll = ids.map((id) => favCache[id] || events.find((e) => e.id === id)).filter(Boolean);
  if (!favAll.length) {
    box.innerHTML = `<div class="empty"><b>${esc(t("fav.gone"))}</b></div>`;
    return;
  }
  renderFav();
}

// i preferiti si filtrano e si ordinano insieme: categoria + modo
function renderFav() {
  const chips = $("#favFiltri");
  const box = $("#favList");
  if (!chips || !box) return;
  const cats = [...new Set(favAll.map((e) => e.category).filter(Boolean))];
  chips.innerHTML =
    [
      ["recenti", t("fav.ordRecenti")],
      ["presto", t("fav.ordPresto")],
      ["voto", t("fav.ordVoto")],
    ]
      .map(([k, l]) => `<button class="chip ${favOrder === k ? "on" : ""}" type="button" data-fo="${k}">${esc(l)}</button>`)
      .join("") +
    `<button class="chip ${!favCat ? "on" : ""}" type="button" data-fc="">${esc(t("fav.allCats"))}</button>` +
    cats.map((c) => `<button class="chip ${favCat === c ? "on" : ""}" type="button" data-fc="${esc(c)}">${esc(catName(c))}</button>`).join("");
  chips.querySelectorAll("[data-fo]").forEach((b) => {
    b.onclick = () => { favOrder = b.dataset.fo; localStorage.setItem("fuori.favOrder", favOrder); renderFav(); };
  });
  chips.querySelectorAll("[data-fc]").forEach((b) => {
    b.onclick = () => { favCat = b.dataset.fc; renderFav(); };
  });
  let list = favAll.filter((e) => !favCat || e.category === favCat);
  const rank = new Map(savedIds.map((id, i) => [id, i]));
  if (favOrder === "presto") list = list.slice().sort((a, b) => prossimaVolta(a) - prossimaVolta(b));
  else if (favOrder === "voto") list = list.slice().sort((a, b) => (b.media || 0) - (a.media || 0) || (b.stelle || 0) - (a.stelle || 0));
  else list = list.slice().sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0));
  box.innerHTML = list.length ? list.map(card).join("") : `<div class="empty"><b>${esc(t("fav.filterEmpty"))}</b></div>`;
}

// v702: un evento che non c'è più (annullato o finito) sparisce subito da liste, cache e preferiti
function eventoNonPiu(id) {
  if (!id) return;
  events = events.filter((e) => e.id !== id);
  if (typeof mapTuttiEv !== "undefined" && Array.isArray(mapTuttiEv)) mapTuttiEv = mapTuttiEv.filter((e) => e.id !== id);
  try { delete favCache[id]; } catch {}
  try {
    const c = load("fuori.eventsCache", null);
    if (c && Array.isArray(c.list)) { c.list = c.list.filter((e) => e.id !== id); save("fuori.eventsCache", c); }
  } catch {}
  events = events.filter((e) => e.id !== id);
  if (typeof renderList === "function") renderList();
}

function spotsPill(ev) {
  const left = ev.capacity - ev.joined;
  if (left <= 0) return `<span class="pill done">${esc(t("card.full"))}</span>`;
  if (left === 1) return `<span class="pill hot">${esc(t("card.oneSpot"))}</span>`;
  return `<span class="pill">${esc(t("card.spots", { n: left }))}</span>`;
}

// come si vive un evento: l'energia e quanto porta fuori dalla comfort zone
const EV_VIBE = { calmo: "😌 Calmo", sociale: "🙂 Sociale", vivace: "🔥 Vivace", avventura: "⛰ Avventuroso" };
const EV_COMFORT = { comodo: "🙂 Facile", medio: "⚖️ Medio", osa: "🚀 Impegnativo" };
const PREZZO_TESTO = { gratis: "Gratis", pagamento: "A pagamento", offerta: "Offerta libera", consumo: "Consumo obbligatorio", arci: "Tessera ARCI" };
function prezzoTesto(p) {
  return PREZZO_TESTO[String(p || "")] || "";
}
// cosa vuol dire davvero quel "quanto osa": chi guarda l'evento lo legge in chiaro
const COMFORT_WHY = {
  comodo: "Facile: si partecipa senza sforzo, va bene anche la prima volta.",
  medio: "Medio: serve un po' di impegno, ma si fa.",
  osa: "Impegnativo: ti mette alla prova e chiede un po' di coraggio.",
};

function card(ev) {
  const c = filterCenter();
  const d = c ? distKm(c, eventPos(ev)) : null;
  const km = d !== null && d <= 100 ? `<span class="pill">${esc(t("card.km", { n: d < 1 ? "0,9" : String(Math.round(d)) }))}</span>` : "";
  const close = ev.signupUntil ? until(ev.signupUntil) : null;
  const closed = ev.signupUntil && ev.signupUntil < Date.now();
  const bits = [spotsPill(ev)];
  // il meteo di adesso dove si trova l'evento: piccolo, ma si vede
  if (ev.meteo && ev.meteo.t != null) bits.push(`<span class="pill wx-pill" title="${esc(t("wx.pillTitle"))}">${ev.meteo.emoji || "🌡️"} ${ev.meteo.t}°</span>`);
  if (km) bits.push(km);
  if (ev.pending) bits.push(`<span class="pill req">${esc(t("card.pending", { n: ev.pending }))}</span>`);
  if (ev.ageMin || ev.ageMax) bits.push(`<span class="pill">${esc(ageLabel(ev))}</span>`);
  // chi c'è dentro: dai più piccoli ai più grandi
  if (ev.ageLo || ev.ageHi) {
    const lo = ev.ageLo || ev.ageHi;
    const hi = ev.ageHi || ev.ageLo;
    bits.push(`<span class="pill">${esc(t(lo === hi ? "card.ageOne" : "card.ages", { a: lo, b: hi }))}</span>`);
  }
  if (ev.online) bits.push(`<span class="pill online-p">💻 Online</span>`);
  if (prezzoTesto(ev.price)) bits.push(`<span class="pill price-p">${esc(prezzoTesto(ev.price))}</span>`);
  if (ev.access && ev.access !== "open") bits.push(`<span class="pill">${esc(t("access." + ev.access))}</span>`);
  // come si vive l'evento: si capisce subito se è nelle tue corde
  if (ev.vibe && EV_VIBE[ev.vibe]) bits.push(`<span class="pill vibe-p">${EV_VIBE[ev.vibe]}</span>`);
  if (ev.comfort && EV_COMFORT[ev.comfort]) bits.push(`<span class="pill vibe-p">${EV_COMFORT[ev.comfort]}</span>`);
  if (closed) bits.push(`<span class="pill done">${esc(t("card.closed"))}</span>`);
  else if (close) bits.push(`<span class="pill">${esc(t("card.closing", { when: close }))}</span>`);
  const newMsgs = Number(unread[ev.id] || 0);
  const unreadTag = newMsgs ? `<span class="unread">${newMsgs > 9 ? "9+" : newMsgs}</span>` : "";
  const fotoCard = Array.isArray(ev.photos) && ev.photos.length
    ? `<div class="ev-photos">${ev.photos.slice(0, 3).map((u) => `<img src="${esc(u)}" alt="${esc(t("detail.photos"))}" loading="lazy" decoding="async">`).join("")}</div>`
    : "";
  return `<button class="event${newMsgs ? " has-unread" : ""}" data-id="${ev.id}">${unreadTag}
    <div class="ev-top"><span class="tag">${esc(catName(ev.category))}${ev.activity ? " · " + esc(ev.activity) : ""}</span><span class="when">${esc(quandoTesto(ev))}</span></div>
    <h3 class="ev-title">${esc(ev.title)}</h3>
    ${ev.short ? `<p class="ev-short">${esc(ev.short)}</p>` : ""}
    ${fotoCard}
    <p class="ev-place">${esc(luogoDi(ev))}</p>
    <div class="ev-foot">${bits.join("")}</div>
  </button>`;
}

// ordine della lista: per data (predefinito) oppure appena pubblicati
let ordine = (() => {
  const scelto = localStorage.getItem("fuori.ordine");
  return scelto === "nuovi" ? "nuovi" : "prima";
})();

// "ultimo tocco": creato o modificato che sia, l'ultimo lavoro fatto va in cima
function ultimoTocco(ev) {
  return Math.max(Number(ev.createdAt) || 0, Number(ev.updatedAt) || 0);
}

// se hai detto come ti senti, prima gli eventi che hanno a che fare con quello
function moodFit(ev) {
  if (!moodPick || !taxonomy || !ev) return 0;
  const nome = String(ev.activity || "").toLowerCase().trim();
  if (!nome) return 0;
  const a = (taxonomy.activities || []).find((x) => String(x.it || "").toLowerCase() === nome);
  return a && Array.isArray(a.m) && a.m.includes(moodPick) ? 1 : 0;
}

function applicaOrdine(shown) {
  const umore = (a, b) => moodFit(b) - moodFit(a);
  if (ordine === "prima") shown.sort((a, b) => umore(a, b) || prossimaVolta(a) - prossimaVolta(b));
  else if (ordine === "dopo") shown.sort((a, b) => umore(a, b) || prossimaVolta(b) - prossimaVolta(a));
  else shown.sort((a, b) => umore(a, b) || ultimoTocco(b) - ultimoTocco(a) || prossimaVolta(a) - prossimaVolta(b));
  return shown;
}

let ultimaImpronta = "";
function renderList() {
  paintHero();
  try { ultimaImpronta = JSON.stringify(events); } catch { ultimaImpronta = ""; }
  // v702: la home non mostra più l'elenco automatico. La lista compare solo
  // quando la persona cerca, sceglie una categoria/attività, un umore o i preferiti.
  const wrapEv = $("#eventsWrap");
  const listaAttiva = Boolean(q.trim() || cat || actFilter || onlyMood || onlySaved || mascotFiltro.length);
  if (wrapEv) wrapEv.hidden = !listaAttiva;
  // chi cerca resta in alto: la lista compare subito sotto
  if (listaAttiva && wrapEv) wrapEv.scrollIntoView && document.activeElement === $("#search") && wrapEv.scrollIntoView({ block: "nearest" });
  const list = $("#list");
  const term = q.trim().toLowerCase();
  const center = filterCenter();
  const near = Boolean(center);
  let shown = events.filter((ev) => {
    // v686: i filtri scelti valgono per tutto quello che si vede
    if (typeof passaFiltri === "function" && !passaFiltri(ev)) return false;
    if (cat && ev.category !== cat) return false;
    if (actFilter && String(ev.activity || "") !== actFilter) return false;
    // quello che non ti è piaciuto di una persona non te lo ripropongo
    if (evitati[ev.host + "|" + ev.category]) return false;
    if (near) {
      const d = distKm(center, eventPos(ev));
      if (d === null || d > radiusKm) return false;
    }
    if (!term) return true;
    return (ev.title + " " + ev.place + " " + (ev.description || "") + " " + (ev.activity || "") + " " + catName(ev.category)).toLowerCase().includes(term);
  });
  if (onlySaved) shown = shown.filter((ev) => savedIds.includes(ev.id));
  // la mascotte ha proposto questi: restano finché non scegli un filtro tuo
  if (mascotFiltro.length) {
    if (cat || actFilter || q.trim() || onlySaved || onlyMood || Date.now() > mascotFiltroScade) mascotFiltro = [];
    else shown = shown.filter((ev) => mascotFiltro.includes(ev.id));
  }
  // l'umore sceglie davvero cosa vedi: se hai chiesto "solo questi", resta solo quello
  if (onlyMood) shown = shown.filter((ev) => moodFit(ev));
  applicaOrdine(shown);
  const note = $("#forYouNote");
  if (note) {
    note.hidden = !onlyForYou;
    note.textContent = onlyForYou ? t("forYou.note") : "";
  }
  if (!shown.length) {
    const cercato = term || ideaPick || "";
    const att = onlySaved || !cercato ? null : cercaAttivita(cercato);
    if (typeof contaFiltri === "function" && contaFiltri() > 0) {
      list.innerHTML = `<div class="empty"><b>Nessun evento con questi filtri</b>
        <span>Prova a togliere qualcosa o ad allargare la zona: quasi sempre c'è un evento che aspetta.</span>
        <button class="btn primary sm" type="button" data-filtri-reset="1">Cancella i filtri</button></div>`;
      const rf = list.querySelector("[data-filtri-reset]");
      if (rf) rf.onclick = () => azzeraFiltri();
    } else if (att) {
      // è un'attività vera che conosco: non dico "non c'è", dico "nessuno l'ha ancora proposto"
      list.innerHTML = `<div class="empty"><b>«${esc(att.nome)}»: nessuno l'ha ancora proposto</b>
        <span>L'attività c'è, manca l'evento. Puoi organizzarlo tu, anche stasera.</span>
        <button class="btn primary sm" type="button" data-crea-att="${esc(att.nome)}" data-crea-cat="${esc(att.cat)}">Crea un evento di ${esc(att.nome)}</button></div>`;
      if (!vuoteViste.has("att:" + att.nome)) {
        vuoteViste.add("att:" + att.nome);
        sendFriction("attivita_vuota", att.nome.slice(0, 40));
      }
    } else if (onlyMood && moodPick) {
      // l'emozione scelta non ha eventi: dico questo, non "non c'è niente"
      list.innerHTML = `<div class="empty"><b>Nessun evento per «${esc(moodName(moodPick))}»</b>
        <span>Puoi crearlo tu, oppure vedere tutti gli eventi della zona.</span>
        <button class="btn primary sm" type="button" data-mood-all="1">Mostra tutti gli eventi</button></div>`;
      const all = list.querySelector("[data-mood-all]");
      if (all) all.onclick = () => { onlyMood = false; try { localStorage.setItem("fuori.moodOnly", "0"); } catch {} renderList(); paintMoodSay(); };
    } else {
      const msg = onlySaved
        ? t("matrix.favEmpty")
        : near && !term
          ? t("radius.none")
          : cercato
            ? t("home.emptySearch", { a: cercato })
            : t("home.emptyText");
      list.innerHTML = `<div class="empty"><b>${esc(t("home.emptyTitle"))}</b><span>${esc(msg)}</span></div>`;
      if (cercato && !vuoteViste.has(cercato)) {
        vuoteViste.add(cercato);
        sendFriction("ricerca_vuota", cercato.slice(0, 40));
      }
    }
  } else {
    list.innerHTML = shown.map(card).join("");
  }
  const mb = $("#moreBtn");
  if (mb) mb.hidden = !cursor || Boolean(term);
  paintMoodSay();
  if (typeof paintFiltri === "function") paintFiltri();
  // v702: "Appena successo" in fondo alla home non c'è più: i ricordi hanno la loro sezione.
}

// in fondo alla home: quello che è appena successo, senza rubare il posto a quello che arriva
let homePastAt = 0;
async function caricaHomePassati() {
  const box = $("#homePast");
  if (!box) return;
  // con un filtro o una ricerca accesa i ricordi non c'entrano
  if (cat || actFilter || q.trim() || onlySaved || onlyMood || (typeof contaFiltri === "function" && contaFiltri() > 0)) { box.hidden = true; return; }
  if (Date.now() - homePastAt < 10 * 60 * 1000) { box.hidden = !box.innerHTML; return; }
  homePastAt = Date.now();
  let d = null;
  try {
    d = await api("/past?limit=4");
  } catch {
    return;
  }
  const lista = (d && d.passati) || [];
  if (!lista.length) {
    box.hidden = true;
    return;
  }
  const giorno = (ms) => new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short" }).format(new Date(ms));
  box.innerHTML =
    `<p class="sec">Appena successo</p>` +
    lista
      .map(
        (x) =>
          `<button class="hp-row" type="button" data-ricordi="1"><span class="hp-em" aria-hidden="true">${catIcon(x.cat)}</span><span class="hp-t"><b>${esc(x.cosa || "Evento")}</b><span>${esc(
            [giorno(x.quando), x.zona, x.persone ? x.persone + (x.persone === 1 ? " persona" : " persone") : ""].filter(Boolean).join(" · ")
          )}</span></span></button>`
      )
      .join("") +
    `<button class="btn ghost wide" type="button" data-ricordi="1">Vedi tutti i ricordi</button>`;
  box.hidden = false;
  box.onclick = (e) => {
    if (e.target.closest("[data-ricordi]")) openPassati();
  };
}

// "salsa", "laser game": se è un'attività che conosciamo, non è una ricerca a vuoto
function cercaAttivita(testo) {
  const pulisci = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const q2 = pulisci(testo);
  if (!q2 || !taxonomy) return null;
  const trovate = (taxonomy.activities || []).filter((a) => {
    const n = pulisci(actName(a));
    if (!n) return false;
    if (n === q2) return true;
    if (q2.length >= 4 && (n.startsWith(q2) || n.includes(q2))) return true;
    if (n.length >= 4 && q2.startsWith(n)) return true;
    return false;
  });
  if (!trovate.length) return null;
  trovate.sort((a, b) => pulisci(actName(a)).length - pulisci(actName(b)).length);
  const a = trovate[0];
  return { nome: actName(a), cat: a.cat };
}

async function apriCreaCon(nome, cat) {
  await openCreate();
  const pannello = $("#create");
  // se il pannello non si è aperto (manca la verifica o l'accesso) non tocco niente
  if (!pannello || pannello.hidden) return;
  const sel = $("#catSelect");
  if (sel && cat && [...sel.options].some((o) => o.value === cat)) { sel.value = cat; fillActivityOptions(); }
  const form = $("#createForm");
  if (form && form.activity) form.activity.value = nome;
  const title = form && form.title;
  if (title) setTimeout(() => title.focus(), 120);
}

function paintCacheEventi() {
  try {
    const c = load("fuori.eventsCache", null);
    if (!c || !Array.isArray(c.list) || !c.list.length) return;
    if (Date.now() - (c.at || 0) > 6 * 3600 * 1000) return;
    if (events.length) return;
    events = c.list.filter((e) => e && e.startsAt);
    renderList();
  } catch (e) { console.warn("copia locale eventi", e && e.message); }
}

// la home si rinfresca da sola: gli eventi nuovi compaiono senza tirare giù niente.
// Lo faccio solo se sei fermo in cima e non hai finestre aperte, così non ti sposto la pagina.
let listaViva = 0;
function avviaListaViva() {
  clearInterval(listaViva);
  listaViva = setInterval(async () => {
    if (document.hidden) return;
    if (view !== "home") return;
    if (loading) return;
    if (document.querySelector(".sheet:not([hidden])")) return;
    if (window.scrollY > 60) return;
    await loadEvents(true);
  }, 45000);
}

// ogni minuto chiedo se c'è una versione nuova: se c'è, mi aggiorno senza che tu tocchi niente
let versioneVista = 0;
async function controllaVersione(forza) {
  if (document.hidden) return;
  if (!forza && Date.now() - versioneVista < 45000) return;
  versioneVista = Date.now();
  try {
    const r = await fetch("/api/version?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const d = await r.json();
    if (!d.v || String(d.v) === VERSION) return;
    const reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.update().catch(() => {});
    // se stai scrivendo qualcosa non ti interrompo: aggiorno appena chiudi
    const scrive = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (scrive) return;
    if (sessionStorage.getItem("fuori.aggiornato") === String(d.v)) return;
    sessionStorage.setItem("fuori.aggiornato", String(d.v));
    location.reload();
  } catch {}
}

// eventi già visti in questa sessione: serve per accorgermi di quelli nuovi
const vistiPrima = new Set();
let primoCarico = true;

async function loadEvents(reset) {
  if (loading) return;
  loading = true;
  // la lista vecchia resta a schermo mentre arriva quella nuova: niente salto nel vuoto
  if (reset) {
    cursor = null;
    // i numeri della matrice seguono la stessa lista: si rinfrescano insieme
    if (Date.now() - contiAt > 15000) { contiChiesti = false; loadConti(); }
  }
  try {
    const p = new URLSearchParams({ limit: "20" });
    if (cursor) p.set("cursor", cursor);
    if (cat) p.set("cat", cat);
    // l'ha già chiesta boot.js appena aperta la pagina: non si aspetta due volte
    let data = null;
    if (reset && !cursor && !cat && window.__eventiPronti) {
      data = await window.__eventiPronti;
      window.__eventiPronti = null;
    }
    if (!data || !data.events) data = await api("/events?" + p);
    const arrivati = data.events || [];
    events = reset ? arrivati : events.concat(arrivati);
    cursor = data.next || null;
    // se è identica a quella già a schermo non c'è niente da ridisegnare
    if (reset && JSON.stringify(events) === ultimaImpronta && document.querySelector("#list .event")) {
      // niente da fare: quello che si vede è già giusto
    } else {
      renderList();
    }
    // se l'app è aperta e spunta un evento nuovo, lo dico subito: nessun permesso da chiedere
    const freschi = arrivati.filter((e) => e && e.id && !vistiPrima.has(e.id));
    arrivati.forEach((e) => e && e.id && vistiPrima.add(e.id));
    if (primoCarico) {
      primoCarico = false;
    } else if (freschi.length && !document.hidden && !view?.startsWith?.("chat")) {
      const primo = freschi.find((e) => !e.mine) || freschi[0];
      if (primo) toast(`C'è un evento nuovo: ${primo.title}`);
    }
    if (!cursor) save("fuori.eventsCache", { at: Date.now(), list: events.slice(0, 30) });
    // un evento che ho messo da parte e che sta per cominciare: lo dico appena entro
    remindSalvati();
  } catch {
    // la copia tenuta nel telefono potrebbe essere il motivo: la butto e riprovo al prossimo giro
    try { localStorage.removeItem("fuori.eventsCache"); } catch {}
    if (!events.length) $("#list").innerHTML = `<div class="empty"><b>${esc(t("toast.offline"))}</b></div>`;
    else renderList();
  } finally {
    loading = false;
  }
}

