/* ---------- lista ---------- */
function nBadge(n) {
  return n ? ` <b class="cat-n">${n}</b>` : "";
}

// la matrice delle cose da fare: le categorie (macro) con dentro le attività (micro),
// ognuna col suo numero. Tre per fila, più i preferiti.
const NEW_SEEN = "fuori.newSeen";

function segnaVisto(c, a) {
  const seen = load(NEW_SEEN, {}) || {};
  const ora = Date.now();
  if (c) seen["c:" + c] = ora;
  if (c && a) seen["a:" + c + "|" + a] = ora;
  save(NEW_SEEN, seen);
}

function renderCats() {
  if (!taxonomy) return;
  const box = $("#catMatrix");
  if (!box) return;
  if (!conti && !contiChiesti) {
    // quante cose ci sono adesso: arriva dopo, senza far aspettare la lista
    contiChiesti = true;
    dopoAvvio(() => loadConti(), 400);
  }
  const per = (conti && conti.cats) || [];
  const info = (id) => per.find((c) => c.id === id) || { n: 0, newest: 0, atts: [] };
  const salvato = load(NEW_SEEN, null);
  // la prima volta non c'è niente di "già visto": non segno tutto come nuovo
  const primoGiro = !salvato;
  const seen = salvato || {};
  let segnato = false;
  // "New" solo se è arrivato qualcosa dopo l'ultima volta che l'hai guardata
  const tag = (chiave, ultimo) => {
    if (!ultimo) return "";
    if (primoGiro) { seen[chiave] = Number(ultimo) || 0; segnato = true; return ""; }
    // chiave mai vista (una cosa nuova che prima non c'era): è nuova, si vede
    if (seen[chiave] === undefined) { seen[chiave] = 0; segnato = true; return `<span class="mc-new">${esc(t("matrix.new"))}</span>`; }
    return Number(ultimo) > Number(seen[chiave]) ? `<span class="mc-new">${esc(t("matrix.new"))}</span>` : "";
  };
  // ordine: prima le categorie dei tuoi interessi CHE HANNO eventi, poi le
  // altre con eventi, in fondo quelle vuote (dentro ogni gruppo, chi ha più
  // eventi sta davanti). Una categoria vuota non deve mai stare davanti a una
  // che ha qualcosa: erano i "buchi" scorrendo la home.
  // le categorie dei tuoi interessi: dal profilo o dalla registrazione, con lo stesso confronto
  const mieiInteressi = new Set();
  for (const g of mieiGusti()) {
    const a = (taxonomy.activities || []).find((x) => String(x.it).toLowerCase().trim() === g);
    if (a) mieiInteressi.add(a.cat);
  }
  const gruppo = (id) => {
    const n = info(id).n || 0;
    if (!n) return 2;
    return mieiInteressi.has(id) ? 0 : 1;
  };
  // finché i numeri non sono arrivati non riordino a caso: interessi in cima,
  // il resto nell'ordine naturale della tassonomia (il sort stabile lo tiene)
  const ordinate = [...taxonomy.categories].sort((a, b) => {
    if (!conti) {
      const ia = mieiInteressi.has(a.id) ? 0 : 1, ib = mieiInteressi.has(b.id) ? 0 : 1;
      return ia - ib;
    }
    const ga = gruppo(a.id), gb = gruppo(b.id);
    if (ga !== gb) return ga - gb;
    const na = info(a.id).n || 0, nb = info(b.id).n || 0;
    if (na !== nb) return nb - na;
    return String(catName(a.id)).localeCompare(String(catName(b.id)), LOCALES[lang] || "it");
  });
  // dentro ogni tessera al massimo tre nomi: se ce ne sono di più si apre la sottofinestra
  const cards = ordinate.map((c, idx) => {
    const d = info(c.id);
    const lista = d.atts || [];
    const atts = lista.slice(0, 3);
    const resto = lista.length - atts.length;
    const dentro = atts.length
      ? `<span class="mc-acts">${atts
          .map(
            (x) =>
              `<span class="mact ${cat === c.id && actFilter === x.a ? "on" : ""}" data-cat="${c.id}" data-act="${esc(x.a)}" role="button" tabindex="0" title="${esc(x.a)}"><span class="mat">${esc(x.a)}</span><span class="mn">${x.n}</span>${tag("a:" + c.id + "|" + x.a, x.newest)}</span>`
          )
          .join("")}${resto > 0 ? `<span class="mc-more">+${resto}</span>` : ""}</span>`
      : `<span class="mc-empty">${d.n ? `${d.n} ${d.n === 1 ? "evento" : "eventi"}` : esc(t("matrix.none"))}</span>`;
    return `<div class="mcat ${cat === c.id ? "on" : ""}" style="--k:${idx % 7}" data-cat="${c.id}" role="button" tabindex="0">
      ${tag("c:" + c.id, d.newest)}
      <span class="mc-head"><span class="mc-emoji" aria-hidden="true">${catIcon(c.id)}</span><span class="mc-n">${d.n || 0}</span></span>
      <span class="mc-name">${esc(catName(c.id))}</span>
      ${dentro}
      <span class="mc-open">${d.n ? esc(t("matrix.open")) : ""}<i aria-hidden="true">›</i></span>
    </div>`;
  });
  // i preferiti: dentro solo quello che hai salvato tu
  cards.push(`<div class="mcat fav ${onlySaved ? "on" : ""}" data-saved="1" role="button" tabindex="0" style="--k:7">
    <span class="mc-head"><span class="mc-emoji" aria-hidden="true">${heartIcon(true)}</span><span class="mc-n">${savedIds.length}</span></span>
    <span class="mc-name">${esc(t("cat.saved"))}</span>
    <span class="mc-favhint">${esc(t("matrix.favHint"))}</span>
    <span class="mc-open">${esc(t("matrix.openFav"))}<i aria-hidden="true">›</i></span>
  </div>`);
  // l'ultimo tassello: qui non c'è quello che cerchi, crealo tu
  cards.push(`<button class="mcat matrix-plus" type="button" data-create="1" style="--k:8" title="${esc(t("matrix.createHint"))}">
    <span class="mc-plus" aria-hidden="true">+</span>
    <span class="mc-name">${esc(t("matrix.create"))}</span>
  </button>`);
  box.innerHTML = cards.join("");
  if (segnato) save(NEW_SEEN, seen);
  // l'elenco completo si costruisce solo quando serve: 393 pulsanti all'avvio
  // rallentavano il telefono senza che nessuno li stesse guardando
  if (actIndexVisto) {
    renderActivityIndex();
    paintActIndex();
  }
}

// l'indice completo: tutte le attività di tutte le categorie.
let actIndexKey = "";
let actIndexVisto = false;
function attivaActIndex() {
  actIndexVisto = true;
  renderActivityIndex();
  paintActIndex();
}

function renderActivityIndex() {
  const box = $("#actIndex");
  if (!box || !taxonomy) return;
  const key = lang + "|" + cat + "|" + (taxonomy.activities || []).length;
  if (key === actIndexKey) return;
  actIndexKey = key;
  box.innerHTML = (taxonomy.categories || [])
    .filter((c) => !cat || c.id === cat)
    .map((c) => {
      const lista = (taxonomy.activities || [])
        .filter((a) => a.cat === c.id)
        .slice()
        .sort((a, b) => String(actName(a)).localeCompare(String(actName(b)), LOCALES[lang] || "it"));
      if (!lista.length) return "";
      return `<div class="act-group">
        <p class="act-cat"><span class="act-ic" aria-hidden="true">${catIcon(c.id)}</span>${esc(catName(c.id))}<span class="act-n">${lista.length}</span></p>
        <div class="act-links">${lista
          .map(
            (a) => `<button class="act-link" type="button" data-cat="${esc(c.id)}" data-act="${esc(a.it)}">${esc(actName(a))}${whyHtml(a.it)}</button>`
          )
          .join("")}</div>
      </div>`;
    })
    .join("");
}

function paintActIndex() {
  const box = $("#actIndex");
  if (!box) return;
  box.querySelectorAll("[data-act]").forEach((b) => {
    b.classList.toggle("on", b.dataset.cat === cat && b.dataset.act === actFilter);
  });
}

// una riga evento: con la foto chi ce l'ha, senza chi non ce l'ha
function eventRow(ev) {
  if (!ev) return "";
  const foto = Array.isArray(ev.photos) && ev.photos.length
    ? `<img src="${esc(ev.photos[0])}" alt="" loading="lazy" decoding="async">`
    : `<span class="ev-emoji" aria-hidden="true">${catIcon(ev.category)}</span>`;
  const genere = [catName(ev.category), ev.activity].filter(Boolean).join(" · ");
  const che = String(ev.description || "").replace(/\s+/g, " ").trim().slice(0, 96) || luogoDi(ev);
  return `<button class="ev-row" type="button" data-ev="${esc(ev.id)}">${foto}
    <span class="ev-txt"><span class="ev-gen">${esc(genere)}</span><b>${esc(ev.title)}</b><span>${esc(che)}</span></span></button>`;
}

// la sottofinestra di una categoria: tutte le attività con il loro numero.
// Si apre sempre, anche quando l'attività è una sola.
function openCatSheet(id) {
  const c = (taxonomy && taxonomy.categories || []).find((x) => x.id === id);
  if (!c) return;
  const d = (conti && conti.cats || []).find((x) => x.id === id) || { n: 0, atts: [] };
  const emoji = $("#csEmoji"), title = $("#csTitle"), sub = $("#csSub"), list = $("#csList");
  if (emoji) emoji.innerHTML = catIcon(id);
  if (title) title.textContent = catName(id);
  if (sub) sub.textContent = t("cat.sheetSub", { n: d.n || 0 });
  const rows = [];
  rows.push(`<button class="cs-row all ${cat === id && !actFilter ? "on" : ""}" type="button" data-cs-cat="${id}" data-cs-act=""><span class="cs-name">${esc(t("cat.all"))}</span><span class="cs-n">${d.n || 0}</span><span class="cs-go" aria-hidden="true">›</span></button>`);
  for (const a of d.atts || []) {
    rows.push(`<button class="cs-row ${cat === id && actFilter === a.a ? "on" : ""}" type="button" data-cs-cat="${id}" data-cs-act="${esc(a.a)}"><span class="cs-name">${esc(a.a)}</span><span class="cs-n">${a.n}</span><span class="cs-go" aria-hidden="true">›</span></button>`);
  }
  if (!(d.atts || []).length) rows.push(`<div class="empty small"><b>${esc(t("cat.empty"))}</b></div>`);
  // "Vedi gli eventi" solo se ci sono eventi da mostrare: a zero non serve a niente
  if ((d.n || 0) > 0) rows.push(`<button class="cs-row cs-go-list" type="button" data-cs-go="1"><span class="cs-name">${esc(t("cat.see"))}</span><span class="cs-go" aria-hidden="true">↓</span></button>`);
  if (list) {
    list.dataset.cat = id;
    list.innerHTML = rows.join("");
    // sotto le attività, gli eventi di questa categoria: foto se ci sono,
    // titolo, che genere è e di cosa si tratta. Toccandone uno si apre.
    // la lista la prende dal server per questa categoria: stessi eventi del numero
    api("/events?" + new URLSearchParams({ limit: "40", cat: id })).then((data) => {
      const evs = (data && data.events || []).filter((e) => e && e.category === id).slice(0, 24);
      if (!evs.length || list.dataset.cat !== id) return;
      list.insertAdjacentHTML("beforeend", `<div class="cs-events">${evs.map(eventRow).join("")}</div>`);
    }).catch(() => {});
    list.onclick = (e) => {
      // un evento della lista: si chiude la finestra e si apre la sua scheda
      const evb = e.target.closest("[data-ev]");
      if (evb) {
        // la categoria resta aperta sotto l'evento: chiudendolo torni qui,
        // dentro la macro con gli altri eventi, non alla home
        openDetail(evb.dataset.ev);
        return;
      }
      // "vedi gli eventi": chiude solo quando lo chiedi tu
      const vai = e.target.closest("[data-cs-go]");
      if (vai) {
        // scorre fino agli eventi sotto la finestra: la finestra resta aperta
        const evs = list.querySelector(".cs-events");
        if (evs) evs.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const b = e.target.closest("[data-cs-cat]");
      if (!b) return;
      const nuovoCat = b.dataset.csCat || "";
      const nuovoAct = b.dataset.csAct || "";
      // premere di nuovo lo stesso filtro lo toglie e ti lascia dov'eri
      const era = cat === nuovoCat && actFilter === nuovoAct;
      cat = era ? "" : nuovoCat;
      actFilter = era ? "" : nuovoAct;
      segnaVisto(cat, actFilter);
      onlySaved = false;
      renderCats();
      renderList();
      loadEvents(true);
      // la finestra resta aperta: scegli e togli quanto vuoi
      openCatSheet(id);
      show("catSheet");
    };
  }
  // aprirla vuol dire che l'hai vista: il "New" di quella categoria sparisce
  segnaVisto(id);
  renderCats();
  show("catSheet");
}

// i numeri di adesso: eventi per categoria e per attività (dentro il raggio scelto)
let conti = null;
let contiChiesti = false;
let contiAt = 0;
let actFilter = "";
let onlySaved = false;

async function loadConti() {
  contiChiesti = true;
  try {
    const c = radiusKm > 0 ? filterCenter() : null;
    const p = new URLSearchParams({ t: String(Date.now()) });
    if (c) { p.set("lat", String(c.lat)); p.set("lng", String(c.lng)); p.set("r", String(radiusKm)); }
    const d = await api("/counts?" + p.toString());
    if (!d || !Array.isArray(d.cats)) return;
    conti = d;
    contiAt = Date.now();
    renderCats();
  } catch {}
}

