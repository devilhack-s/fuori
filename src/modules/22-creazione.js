/* ---------- creazione ---------- */
let placeGeo = null;
// il paese del suggerimento scelto: cosi l'evento salva la citta giusta
let placeCity = "";
let editingId = null; // se stai modificando un evento che esiste già
let placeTimer = null;

let activityChoices = [];
function actNorm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// tutte le attività, divise per categoria: la categoria scelta viene prima
function renderActivityDrop(q) {
  const drop = $("#activityDrop");
  if (!drop) return;
  const inp = $("#activityInput");
  const selCat = $("#catSelect")?.value || "";
  const qn = actNorm(q || "");
  const cats = (taxonomy?.categories || []).slice().sort((a, b) => (a.id === selCat ? 0 : 1) - (b.id === selCat ? 0 : 1));
  let html = "";
  let found = 0;
  for (const c of cats) {
    const list = activityChoices.filter((a) => a.cat === c.id && (!qn || actNorm(a.it).includes(qn) || actNorm(actName(a)).includes(qn)));
    if (!list.length) continue;
    found += list.length;
    html += `<div class="act-grp">${esc(catName(c.id))}</div>` + list.map((a) =>
      `<button type="button" class="act-opt${inp && inp.value.trim().toLowerCase() === String(a.it).toLowerCase() ? " on" : ""}" data-act="${esc(a.it)}" data-cat="${esc(a.cat)}">${esc(actName(a))}</button>`
    ).join("");
  }
  if (!found) html = `<p class="act-none">Nessun risultato: scrivilo tu.</p>`;
  drop.innerHTML = html;
}

function scegliAttivita(it, cat) {
  const inp = $("#activityInput");
  const drop = $("#activityDrop");
  const arrow = $("#activityArrow");
  const sel = $("#catSelect");
  if (inp) inp.value = it;
  if (cat && sel && sel.value !== cat) sel.value = cat;
  fillActivityOptions();
  if (drop) drop.hidden = true;
  if (arrow) arrow.setAttribute("aria-expanded", "false");
  if (inp) inp.dispatchEvent(new Event("change", { bubbles: true }));
}

function fillActivityOptions() {
  const sel = $("#catSelect");
  if (!sel || !taxonomy) return;
  activityChoices = rankActivities(taxonomy.activities.filter((a) => a && a.it));
  renderActivityDrop($("#activityInput")?.value || "");
}

// il pannello serve sia per creare sia per modificare: cambia solo il testo
function setBtnText(btn, testo) {
  if (!btn) return;
  const why = btn.querySelector(":scope > .why");
  btn.textContent = testo;
  if (why) btn.appendChild(why);
}

function paintCreateMode() {
  const ttl = $("#createTitle"), sub = $("#createSub"), btn = $("#publishBtn");
  const edit = Boolean(editingId);
  if (ttl) {
    const q = ttl.querySelector(":scope > .q-aiuto");
    ttl.textContent = t(edit ? t("edit.title") : t("create.title"));
    if (q) ttl.appendChild(q);
  }
  if (sub) sub.textContent = t(edit ? t("edit.sub") : t("create.sub"));
  if (btn) setBtnText(btn, t(edit ? t("edit.save") : t("create.publish")));
}

// apre lo stesso pannello con dentro i dati dell'evento
async function openEdit(ev) {
  if (!person) { openRegister(); return; }
  await openCreate();
  editingId = ev.id;
  const form = $("#createForm");
  form.title.value = ev.title || "";
  form.category.value = ev.category || "Altro";
  form.activity.value = ev.activity || "";
  form.place.value = ev.place || "";
  form.capacity.value = ev.capacity || 12;
  form.host.value = ev.host || person.firstName || "";
  form.description.value = ev.description || "";
  if (form.short) form.short.value = ev.short || "";
  aggiornaShort();
  impostaPrezzo(ev.price || "gratis");
  impostaOnline(ev.online ? 1 : 0);
  // "solo chi ha una foto" non esiste più: gli eventi vecchi restano leggibili
  form.access.value = ["verified", "invite"].includes(ev.access) ? ev.access : "verified";
  form.approval.value = ev.approval ? "1" : "0";
  // com'era impostata la ripetizione
  const mode = ev.weeklyDay !== null && ev.weeklyDay !== undefined ? "weekly"
    : Array.isArray(ev.days) && ev.days.length ? "days"
    : ev.endsAt ? "range" : "single";
  const aLocale = (ms, taglio) => {
    const d = new Date(Number(ms) - new Date(Number(ms)).getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, taglio);
  };
  if (form.mode) form.mode.value = mode;
  if (form.endWhen) form.endWhen.value = ev.endsAt ? aLocale(ev.endsAt, 16) : "";
  if (form.weekday && ev.weeklyDay !== null && ev.weeklyDay !== undefined) form.weekday.value = String(ev.weeklyDay);
  if (form.repeatUntil) form.repeatUntil.value = ev.repeatUntil ? aLocale(ev.repeatUntil, 10) : "";
  dayList = Array.isArray(ev.days) ? ev.days.filter((n) => n !== ev.startsAt) : [];
  weekdaysList = Array.isArray(ev.weekdays) ? ev.weekdays.slice() : [];
  paintRipetizione();
  paintGiorniScelti();
  // la data nel formato del modulo, nel fuso del telefono
  const d = new Date(Number(ev.startsAt) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  form.when.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const lo = $("#ageMin"), hi = $("#ageMax");
  if (lo) lo.value = ev.ageMin || AGE_LO;
  if (hi) hi.value = ev.ageMax || AGE_HI;
  paintAge();
  // se l'evento chiudeva le iscrizioni N ore prima, lo stesso N resta scelto
  if (form.signupHours) {
    const hrs = ev.signupUntil ? Math.round((Number(ev.startsAt) - Number(ev.signupUntil)) / 3600000) : 0;
    form.signupHours.value = ["0", "2", "12", "24"].includes(String(hrs)) ? String(hrs) : "0";
  }
  impostaChip("vibePick", ev.vibe || "");
  impostaChip("comfortPick", ev.comfort || "");
  placeGeo = ev.lat && ev.lng ? { lat: ev.lat, lng: ev.lng } : null;
  fotoEvento = (ev.photos || []).map((u) => String(u).split("/").pop()).filter(Boolean).slice(0, 3);
  disegnaFotoEvento();
  paintCreateMode();
  show("create");
}


// le scelte a chip del modulo: una sola scelta per riga, si tocca di nuovo e si toglie
function scegliChip(boxId, valore) {
  const box = $("#" + boxId);
  if (!box) return;
  box.querySelectorAll("[data-vibe],[data-comfort]").forEach((b) => {
    const suo = b.dataset.vibe || b.dataset.comfort;
    b.classList.toggle("on", Boolean(valore) && suo === valore);
  });
}

function impostaChip(boxId, valore) {
  const box = $("#" + boxId);
  if (!box) return;
  box.querySelectorAll("[data-vibe],[data-comfort]").forEach((b) => {
    b.onclick = () => {
      const suo = b.dataset.vibe || b.dataset.comfort;
      const campo = b.dataset.vibe ? $("#vibeValue") : $("#comfortValue");
      const gia = campo && campo.value === suo;
      if (campo) campo.value = gia ? "" : suo;
      scegliChip(boxId, gia ? "" : suo);
    };
  });
  scegliChip(boxId, valore || "");
}

// prezzo: una scelta sola, sempre visibile nel modulo
function impostaPrezzo(valore) {
  const box = $("#pricePick");
  const campo = $("#priceValue");
  const v = String(valore || "gratis");
  if (campo) campo.value = v;
  if (!box) return;
  box.querySelectorAll("[data-price]").forEach((b) => {
    b.classList.toggle("on", b.dataset.price === v);
    b.onclick = () => impostaPrezzo(b.dataset.price);
  });
}

function impostaOnline(valore) {
  const box = $("#onlinePick");
  const campo = $("#onlineValue");
  const v = Number(valore) ? 1 : 0;
  if (campo) campo.value = String(v);
  if (!box) return;
  box.querySelectorAll("[data-online]").forEach((b) => {
    b.classList.toggle("on", Number(b.dataset.online) === v);
    b.onclick = () => impostaOnline(Number(b.dataset.online));
  });
  // online: il posto non serve più, basta il nome della stanza o il link
  const place = $("#createForm")?.place;
  if (place) place.placeholder = v ? "Nome della stanza o link della diretta" : "Cerca o scegli un posto…";
}

function aggiornaShort() {
  const inp = $("#createForm")?.short;
  const out = $("#shortCount");
  if (inp && out) out.textContent = `${inp.value.length}/140`;
}

async function openCreate() {
  if (!possoFareEventi()) return;
  if (!person) { openRegister(); toast(t("create.errLogin")); return; }
  editingId = null; // "nuovo evento" parte sempre da zero
  paintCreateMode();
  const tax = await loadTaxonomy().catch(() => null);
  const sel = $("#catSelect");
  if (tax && !sel.options.length) {
    sel.innerHTML = tax.categories.map((c) => `<option value="${c.id}">${esc(catName(c.id))}</option>`).join("");
  }
  fillActivityOptions();
  const form = $("#createForm");
  // il modulo riparte davvero vuoto: niente testi, date o luoghi rimasti da prima
  form.reset();
  const ad = $("#activityDrop");
  if (ad) ad.hidden = true;
  const aa = $("#activityArrow");
  if (aa) aa.setAttribute("aria-expanded", "false");
  placeGeo = null;
  dayList = [];
  weekdaysList = [];
  fotoEvento = [];
  disegnaFotoEvento();
  impostaChip("vibePick", "");
  const vv = $("#vibeValue"); if (vv) vv.value = "";
  impostaChip("comfortPick", "");
  const cv = $("#comfortValue"); if (cv) cv.value = "";
  if (form.short) form.short.value = "";
  aggiornaShort();
  impostaPrezzo("gratis");
  impostaOnline(0);
  if (form.mode) form.mode.value = "single";
  if (form.endWhen) form.endWhen.value = "";
  if (form.repeatUntil) form.repeatUntil.value = "";
  if ($("#repVaryTimes")) $("#repVaryTimes").checked = false;
  paintRipetizione();
  paintGiorniScelti();
  if (!form.host.value) form.host.value = person.firstName || "";
  $("#formError").hidden = true;
  paintAge();
  show("create");
}

// le foto dell'evento scelte nel modulo (chiavi delle immagini sul server)
let fotoEvento = [];

function disegnaFotoEvento() {
  const box = $("#evPhotos");
  const add = $("#evPhotoAdd");
  const inp = $("#evPhotoInput");
  if (!box) return;
  box.innerHTML = fotoEvento
    .map(
      (k, i) =>
        `<div class="ph"><img src="/api/photo/${esc(k)}" alt="" loading="lazy" decoding="async"><span class="ph-n">${i + 1}</span><button type="button" data-nophoto="${i}" aria-label="${esc(t("create.photoRemove"))}">×</button></div>`
    )
    .join("");
  if (add) {
    add.hidden = fotoEvento.length >= 3;
    // il riquadro dice sempre cosa fare e quante ne hai messe
    add.innerHTML = `<span class="pp-plus" aria-hidden="true">+</span>
      <span class="pp-t"><b>${esc(t(fotoEvento.length ? "create.photoMore" : "create.photoAdd2"))}</b>
      <i>${esc(t("create.photoSub", { n: fotoEvento.length }))}</i></span>`;
  }
  box.querySelectorAll("[data-nophoto]").forEach((b) => {
    b.onclick = () => {
      fotoEvento.splice(Number(b.dataset.nophoto), 1);
      disegnaFotoEvento();
    };
  });
  if (add && !add.dataset.on) {
    add.dataset.on = "1";
    add.onclick = () => { if (fotoEvento.length >= 3) return toast(t("create.photoMax")); apriSceltaFoto("event"); };
  }
  if (inp && !inp.dataset.on) {
    inp.dataset.on = "1";
    inp.onchange = async () => {
      const files = [...(inp.files || [])];
      inp.value = "";
      for (const f of files) {
        if (fotoEvento.length >= 3) { toast(t("create.photoMax")); break; }
        await aggiungiFotoEvento(f);
      }
    };
  }
}

// una foto del telefono rimpicciolita: pesa poco e si carica in un attimo
function riduciFoto(file, lato = 1600, qualita = 0.82) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scala = Math.min(1, lato / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scala));
        c.height = Math.max(1, Math.round(img.height * scala));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", qualita));
      } catch (e) { URL.revokeObjectURL(url); rej(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("foto")); };
    try { img.src = url; } catch (e) { rej(e); }
  });
}

async function aggiungiFotoEvento(file) {
  const box = $("#evPhotos");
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
    fotoEvento.push(r.key);
  } catch (e) {
    toast(String((e && e.message) || "").slice(0, 120) || t("create.photoMax"));
  } finally {
    if (segnaposto) segnaposto.remove();
    disegnaFotoEvento();
  }
}

// i giorni scelti a mano per un evento "a saltare", ognuno con la sua ora
let dayList = [];
// i giorni della settimana per l'evento che si ripete, ognuno con la sua ora
let weekdaysList = [];

function fmtDayMonth(ms) {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short" }).format(new Date(ms));
}

function paintRipetizione() {
  const mode = $("#repMode")?.value || "single";
  const end = $("#repEndWrap"), days = $("#repDaysWrap"), week = $("#repWeekWrap");
  if (end) end.hidden = mode !== "range";
  if (days) days.hidden = mode !== "days";
  if (week) week.hidden = mode !== "weekly";
  paintOrariDiversi();
}

// "più giorni di fila": se gli orari cambiano, si sceglie l'ora di ogni giorno
function paintOrariDiversi() {
  const box = $("#repRangeRows");
  const acceso = $("#repVaryTimes");
  if (!box) return;
  const mode = $("#repMode")?.value || "single";
  if (mode !== "range" || !acceso || !acceso.checked) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const form = $("#createForm");
  const inizio = new Date(form.when.value);
  const fine = new Date(form.endWhen.value);
  if (!Number.isFinite(inizio.getTime()) || !Number.isFinite(fine.getTime()) || fine <= inizio) {
    box.hidden = true;
    box.innerHTML = `<p class="hint">Metti prima il primo e l'ultimo giorno.</p>`;
    return;
  }
  const ore = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  const righe = [];
  const d = new Date(inizio.getTime());
  d.setHours(12, 0, 0, 0);
  const ultimo = new Date(fine.getTime());
  ultimo.setHours(23, 59, 59, 999);
  let guardia = 0;
  while (d.getTime() <= ultimo.getTime() && guardia < 62) {
    d.setHours(inizio.getHours(), inizio.getMinutes(), 0, 0);
    righe.push({ giorno: d.getTime(), ora: ore(d) });
    d.setDate(d.getDate() + 1);
    guardia += 1;
  }
  box.hidden = false;
  box.innerHTML = righe
    .map((r, i) => `<label class="rr"><span>${esc(fmtDayMonth(r.giorno))}</span><input type="time" data-rr="${i}" value="${r.ora}"></label>`)
    .join("");
}

function fmtOra(ms) {
  return new Intl.DateTimeFormat(LOCALES[lang], { hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
}

function paintGiorniScelti() {
  const box = $("#dayChips");
  if (box) {
    box.innerHTML = dayList
      .map((ms, i) => `<button class="chip" type="button" data-togli="${i}">${esc(fmtDayMonth(ms))} ${esc(fmtOra(ms))} ×</button>`)
      .join("");
  }
  const wbox = $("#weekdayChips");
  if (wbox) {
    wbox.innerHTML = weekdaysList
      .map((g, i) => `<button class="chip" type="button" data-toglig="${i}">${esc(fmtProxGiorno(g.d))}${g.t ? " " + esc(g.t) : ""} ×</button>`)
      .join("");
  }
}

// gli altri giorni prendono la stessa ora del primo
function giornoConOra(dateStr, oraScelta) {
  const d = new Date(dateStr + "T00:00:00");
  if (!Number.isFinite(d.getTime())) return null;
  const ora = String(oraScelta || "");
  if (/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(ora)) {
    const [hh, mm] = ora.split(":").map(Number);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  }
  // senza ora sua, vale quella dell'evento
  const base = new Date($("#createForm").when.value);
  if (!Number.isFinite(base.getTime())) return null;
  d.setHours(base.getHours(), base.getMinutes(), 0, 0);
  return d.getTime();
}

// ---------- v720: se i campi restano vuoti, li riempiamo con qualcosa di coerente ----------
const VIBE_TXT = { calmo: "Calmo", sociale: "Sociale", vivace: "Vivace", avventura: "Avventuroso" };
const VIBE_AGG = { calmo: "calma", sociale: "sociale", vivace: "vivace", avventura: "avventurosa" };
const COMFORT_TXT = { comodo: "Facile", medio: "Medio", osa: "Impegnativo" };
const PREZZO_TXT = { gratis: "Ingresso gratuito", pagamento: "Ingresso a pagamento", offerta: "Offerta libera", consumo: "Consumo obbligatorio", arci: "Richiede tessera ARCI" };
const ATT_PREDEF = { sport: "Camminate in città", sociale: "Aperitivo", cinema: "Cinema", musica: "Musica dal vivo", serate: "Serata in un pub", giochi: "Serata giochi da tavolo", creativita: "Cucinare insieme", natura: "Escursioni", benessere: "Yoga e meditazione", lingue: "Scambio linguistico", tech: "Programmazione", animali: "Passeggiata con cani", volontariato: "Volontariato", viaggi: "Weekend fuori porta" };
const ATT_ALIAS = {
  alba: ["Escursione all'alba", "Falò e tramonti", "Osservare le stelle"],
  etna: ["Volcano trekking", "Escursione all'alba", "Trekking", "Escursioni"],
  vulcano: ["Volcano trekking", "Escursione all'alba"],
  montagna: ["Trekking", "Escursioni", "Gita in montagna"],
  mare: ["Gita al mare", "Mare e snorkeling", "Barca a vela"],
  spiaggia: ["Pulizia di spiagge", "Gita al mare"],
  cena: ["Cena fuori", "Cena tra sconosciuti"],
  pranzo: ["Brunch", "Cena fuori"],
  aperitivo: ["Aperitivo", "Afterwork"],
  concerto: ["Concerto", "Musica dal vivo"],
  musica: ["Musica dal vivo", "Concerto"],
  cinema: ["Cinema", "Cinema all'aperto"],
  festa: ["Festa a tema", "Festa in piazza", "Big party"],
  ballo: ["Danza", "Salsa", "Bachata"],
  corsa: ["Corsa", "Corsa al parco"],
  bici: ["Ciclismo", "Tour in bici", "Mountain bike"],
  bicicletta: ["Ciclismo", "Tour in bici"],
  yoga: ["Yoga e meditazione", "Yoga all'aperto"],
  lettura: ["Book club", "Fiera del libro"],
  libro: ["Book club", "Fiera del libro"],
  cucina: ["Cucinare insieme", "Corso di cucina"],
  cucinare: ["Cucinare insieme"],
  picnic: ["Picnic"],
  trekking: ["Trekking", "Escursioni"],
  arrampicata: ["Arrampicata", "Boulder", "Palestra di roccia"],
  arrampicare: ["Arrampicata", "Boulder"],
  gioco: ["Serata giochi da tavolo", "Giochi di carte"],
  giochi: ["Serata giochi da tavolo", "Giochi di carte"],
  calcio: ["Calcio", "Calcetto"],
  pizza: ["Pizza in compagnia", "Pizza fatta in casa"],
  vino: ["Vino e degustazione"],
  birra: ["Birra artigianale"],
  volontariato: ["Volontariato", "Pulizia di spiagge"],
  cane: ["Passeggiata con cani", "Cani"],
  cani: ["Passeggiata con cani", "Cani"],
  animali: ["Passeggiata con cani", "Cani"],
  viaggio: ["Viaggio di gruppo", "Weekend fuori porta"],
  gita: ["Gita al mare", "Gita in montagna"],
  stelle: ["Osservare le stelle", "Astronomia"],
  camminata: ["Camminate in città", "Passeggiata consapevole"],
  natura: ["Escursioni", "Trekking", "Falò e tramonti"],
};

function tagliaTesto(s, max) {
  s = String(s || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[.,;: ]+$/, "") + "…";
}

function quandoParole(ms) {
  if (!Number.isFinite(ms)) return "";
  try {
    return new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
  } catch { return ""; }
}

function doveFrase(place, online) {
  if (online) return place && !/^online$/i.test(place) ? `online (${place})` : "online";
  if (/^sicilia$/i.test(place)) return "in Sicilia";
  return `a ${place}`;
}

function inferisciAttivita(testo, categoria) {
  const att = (taxonomy && taxonomy.activities) || [];
  if (!att.length) return null;
  const tn = actNorm(testo);
  const words = new Set(tn.split(" ").filter(Boolean));
  const aliases = [];
  for (const [k, list] of Object.entries(ATT_ALIAS)) if (words.has(k)) for (const nome of list) aliases.push(actNorm(nome));
  let best = null, bestScore = 0;
  for (const a of att) {
    const nome = actNorm(a.it);
    if (!nome) continue;
    let score = 0;
    const toks = nome.split(" ").filter((w) => w.length >= 4);
    if (words.has(nome) || tn.includes(" " + nome + " ")) score += toks.length === 1 ? 16 : 24;
    const hits = toks.filter((w) => words.has(w)).length;
    if (toks.length >= 2 && hits === toks.length) score += 10;
    score += hits * 6;
    if (aliases.includes(nome)) score += 18;
    if (categoria && a.cat === categoria) score += 6;
    if (a.extra) score -= 20;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  if (best && bestScore >= 10) return best;
  const lista = att.filter((a) => a.cat === categoria);
  const pref = ATT_PREDEF[categoria] ? att.find((a) => a.cat === categoria && actNorm(a.it) === actNorm(ATT_PREDEF[categoria])) : null;
  return pref || lista[0] || att[0] || null;
}

function inferisciVibe(testo, categoria) {
  const wl = actNorm(testo).split(" ").filter(Boolean);
  const ha = (...ks) => ks.some((k) => wl.some((w) => w === k || (k.length >= 4 && (w.startsWith(k) || w.includes(k)))));
  if (ha("yoga", "medita", "respira", "spa", "terme", "sauna", "relax", "lettura", "leggere", "libro", "cinema", "film", "teatro", "museo", "mostra", "dipin", "disegn", "ceramica", "giardin", "orto", "picnic", "tramonto", "stelle", "astronomia", "birdwatching", "fotografia", "cucin", "pasticceria", "colazione", "pomeridiano", "tranquill", "calma", "silenzio", "benessere")) return "calmo";
  if (ha("festa", "discoteca", "ballo", "ballare", "salsa", "bachata", "tango", "concerto", "live", "musica", "karaoke", "rave", "carnevale", "halloween", "capodanno", "compleanno", "party", "aperitivo", "afterwork", "birra", "cocktail", "streetfood", "street", "sagra", "stadio", "partita", "torneo", "gara", "competizione", "vivace")) return "vivace";
  if (ha("arrampic", "trekking", "escursion", "cammino", "sentiero", "montagna", "etna", "vulcano", "alba", "avventura", "rafting", "kayak", "canoa", "surf", "vela", "barca", "immersione", "snorkeling", "speleologia", "grotta", "campeggio", "tenda", "viaggio", "roadtrip", "interrail", "ciclismo", "mountain", "bici", "parapendio", "bungee", "zipline", "orienteering", "snowboard", "gita", "natura")) return "avventura";
  const base = { sport: "vivace", sociale: "sociale", cinema: "calmo", musica: "vivace", serate: "vivace", giochi: "sociale", creativita: "calmo", natura: "avventura", benessere: "calmo", lingue: "calmo", tech: "calmo", animali: "calmo", volontariato: "sociale", viaggi: "avventura" };
  return base[categoria] || "sociale";
}

function inferisciComfort(testo, categoria) {
  const wl = actNorm(testo).split(" ").filter(Boolean);
  const ha = (...ks) => ks.some((k) => wl.some((w) => w === k || (k.length >= 4 && (w.startsWith(k) || w.includes(k)))));
  if (ha("arrampic", "trekking", "escursion", "cammino", "alpinismo", "rafting", "speleologia", "grotta", "immersione", "snorkeling", "apnea", "surf", "windsurf", "kitesurf", "parapendio", "bungee", "paracadute", "zipline", "parkour", "crossfit", "trail", "maratona", "mountain", "downhill", "snowboard", "ciaspole", "equitazione", "cavallo", "campeggio", "volcano", "etna", "avventura", "marziali", "boxe", "kickboxing", "judo", "karate", "functional", "calisthenics", "kayak", "canoa", "vela")) return "osa";
  if (ha("aperitivo", "cena", "brunch", "pizza", "colazione", "caffe", "picnic", "cinema", "film", "teatro", "museo", "mostra", "lettura", "libro", "bookclub", "yoga", "medita", "respira", "spa", "terme", "massaggi", "sauna", "bagno", "relax", "gioco", "giochi", "carte", "scacchi", "dama", "burraco", "concerto", "musica", "karaoke", "streetfood", "mercato", "sagra", "degustazione", "vino", "birra", "cocktail", "giardinaggio", "orto", "pittura", "disegno", "ceramica", "fotografia", "animali", "cane", "cani", "gatto", "gatti", "volontariato")) return "comodo";
  const base = { sport: "medio", sociale: "comodo", cinema: "comodo", musica: "comodo", serate: "comodo", giochi: "comodo", creativita: "comodo", natura: "medio", benessere: "comodo", lingue: "comodo", tech: "medio", animali: "comodo", volontariato: "comodo", viaggi: "medio" };
  return base[categoria] || "medio";
}

function autocompletaEvento(form, when) {
  const online = Number($("#onlineValue")?.value) || 0;
  let place = form.place.value.trim();
  if (!place) {
    place = online ? "Online" : (placeCity || person?.city || "Sicilia");
    form.place.value = place;
    if (!online && !placeCity) placeCity = person?.city || "";
  }
  let category = form.category.value || "sport";
  let title = form.title.value.trim();
  const activityIn = form.activity ? form.activity.value.trim() : "";
  let activity = activityIn;
  if (!activity) {
    const scelta = inferisciAttivita([title, form.short?.value || "", form.description?.value || "", place].join(" "), category);
    if (scelta && scelta.it) {
      activity = scelta.it;
      form.activity.value = activity;
      if (scelta.cat && scelta.cat !== category) {
        category = scelta.cat;
        if (form.category) form.category.value = category;
      }
      fillActivityOptions();
    }
  }
  if (!title) {
    const dove = online ? "online" : (/^sicilia$/i.test(place) ? "in Sicilia" : `a ${place}`);
    title = activity ? `${activity} ${dove}` : `${catName(category)} ${dove}`;
    title = tagliaTesto(title, 80);
    form.title.value = title;
  }
  const testo = [title, activity, form.short?.value || "", form.description?.value || "", place].join(" ");
  let vibe = $("#vibeValue")?.value || "";
  if (!vibe) {
    vibe = inferisciVibe(testo, category);
    const el = $("#vibeValue"); if (el) el.value = vibe;
    scegliChip("vibePick", vibe);
  }
  let comfort = $("#comfortValue")?.value || "";
  if (!comfort) {
    comfort = inferisciComfort(testo, category);
    const el = $("#comfortValue"); if (el) el.value = comfort;
    scegliChip("comfortPick", comfort);
  }
  if (form.host && !form.host.value.trim()) form.host.value = person?.firstName || "FUORI";
  if (!Number(form.capacity.value)) form.capacity.value = 12;
  if (!when) return;
  const prezzo = $("#priceValue")?.value || "gratis";
  const priceTxt = PREZZO_TXT[prezzo] || PREZZO_TXT.gratis;
  const vibeAgg = VIBE_AGG[vibe] || "sociale";
  const comfortTxt = COMFORT_TXT[comfort] || "Medio";
  const q = quandoParole(when);
  const dove = doveFrase(place, online);
  const actLower = (activity || catName(category)).toLowerCase();
  if (form.short && !form.short.value.trim()) {
    const tit = title.toLowerCase();
    const ripete = tit.includes(actLower) || tit.includes(place.toLowerCase());
    const s = ripete
      ? `${title}. ${q ? `Ci vediamo ${q}. ` : ""}${priceTxt}. Livello ${comfortTxt.toLowerCase()}.`
      : `${title}: ${actLower} ${dove}${q ? `, ${q}` : ""}. ${priceTxt}. Livello ${comfortTxt.toLowerCase()}.`;
    form.short.value = tagliaTesto(s, 140);
    aggiornaShort();
  }
  if (form.description && !form.description.value.trim()) {
    const cap = Math.max(2, Math.min(500, Number(form.capacity.value) || 12));
    const amin = Number($("#ageMin")?.value) || 18, amax = Number($("#ageMax")?.value) || 90;
    let eta = "";
    if (amin > 18 && amax < 90) eta = ` Età: ${amin}-${amax} anni.`;
    else if (amin > 18) eta = ` Età: dai ${amin} anni in su.`;
    else if (amax < 90) eta = ` Età: fino a ${amax} anni.`;
    const accesso = form.access?.value === "invite" ? "Evento privato: solo su invito, indirizzo nascosto." : "Possono partecipare solo persone verificate.";
    const approv = form.approval?.value === "1" ? " L'organizzatore approva le richieste." : "";
    const host = form.host.value.trim() || person?.firstName || "un membro FUORI";
    const righe = [
      `Facciamo ${actLower}? Ci ritroviamo per "${title}" ${dove}${q ? `, ${q}` : ""}.`,
      `In programma: ${actLower}. Atmosfera ${vibeAgg}, livello ${comfortTxt.toLowerCase()}.`,
      `${priceTxt}. ${accesso}`,
      `Posti disponibili: ${cap}.${eta} Organizza ${host}.${approv}`,
    ];
    form.description.value = tagliaTesto(righe.join(" "), 500);
  }
}

async function submitCreate(e) {
  e.preventDefault();
  const form = $("#createForm");
  const err = $("#formError");
  const btn = $("#publishBtn");
  err.hidden = true;
  const editId = editingId;
  const when = new Date(form.when.value).getTime();
  if (!editId) autocompletaEvento(form, Number.isFinite(when) ? when : null);
  if (!Number.isFinite(when) || (!editId && when < Date.now() - 60000)) {
    err.textContent = t("create.errDate");
    err.hidden = false;
    return;
  }
  // senza foto e verifica non si crea: la regola vale prima di chiedere al server
  if (!editId && !possoFareEventi()) {
    hide("create");
    return;
  }
  const payload = {
    title: form.title.value.trim(),
    category: form.category.value,
    activity: form.activity.value.trim(),
    lat: placeGeo ? placeGeo.lat : null,
    lng: placeGeo ? placeGeo.lng : null,
    city: placeCity || "",
    description: form.description.value.trim(),
    short: form.short ? form.short.value.trim().slice(0, 140) : "",
    price: $("#priceValue") ? $("#priceValue").value : "gratis",
    online: $("#onlineValue") ? Number($("#onlineValue").value) || 0 : 0,
    startsAt: when,
    place: form.place.value.trim(),
    photos: fotoEvento.slice(0, 3),
    capacity: Number(form.capacity.value) || 12,
    host: form.host.value.trim() || person.firstName,
    approval: form.approval.value === "1",
    access: form.access ? form.access.value : "photo",
    vibe: $("#vibeValue") ? $("#vibeValue").value : "",
    comfort: $("#comfortValue") ? $("#comfortValue").value : "",
    signupHours: Number(form.signupHours.value) || 0,
    ageMin: Number($("#ageMin")?.value) || AGE_LO,
    ageMax: Number($("#ageMax")?.value) || AGE_HI,
    mode: form.mode ? form.mode.value : "single",
    device,
  };
  // eventi lunghi: giorni di fila, giorni scelti o stesso giorno ogni settimana
  if (payload.mode === "range" && !$("#repVaryTimes")?.checked) {
    const fine = new Date(form.endWhen.value).getTime();
    if (!Number.isFinite(fine) || fine <= payload.startsAt) {
      err.textContent = "Scegli l'ultimo giorno: deve venire dopo il primo.";
      err.hidden = false;
      return;
    }
    payload.endWhen = fine;
  } else if (payload.mode === "range") {
    // gli orari cambiano giorno per giorno: diventa un elenco di giorni con la loro ora
    const giorni = [];
    document.querySelectorAll("#repRangeRows [data-rr]").forEach((inp) => {
      const riga = inp.closest(".rr");
      const base = new Date(payload.startsAt);
      const i = Number(inp.dataset.rr);
      const d = new Date(base.getTime());
      d.setDate(d.getDate() + i);
      const [hh, mm] = String(inp.value || "").split(":").map(Number);
      if (Number.isFinite(hh) && Number.isFinite(mm)) d.setHours(hh, mm, 0, 0);
      giorni.push(d.getTime());
      void riga;
    });
    if (giorni.length < 2) {
      err.textContent = "Metti la data di fine, poi gli orari di ogni giorno.";
      err.hidden = false;
      return;
    }
    payload.mode = "days";
    // il primo giorno porta anche la sua ora
    payload.startsAt = giorni[0];
    payload.days = giorni.slice(1);
  } else if (payload.mode === "days") {
    if (!dayList.length) {
      err.textContent = "Aggiungi almeno un altro giorno, oppure scegli un giorno solo.";
      err.hidden = false;
      return;
    }
    payload.days = dayList.slice();
  } else if (payload.mode === "weekly") {
    const until = form.repeatUntil.value ? new Date(form.repeatUntil.value + "T23:59:00").getTime() : null;
    let giorni = weekdaysList.slice();
    if (!giorni.length) {
      const d = Number(form.weekday.value);
      const t = $("#weekdayTime")?.value || "";
      giorni = [{ d, t }];
    }
    if (until && until < payload.startsAt) {
      err.textContent = "L'ultima data deve venire dopo la prima.";
      err.hidden = false;
      return;
    }
    payload.weekday = giorni[0].d;
    payload.weekdays = giorni;
    payload.repeatUntil = until;
  }

  // online non ha un indirizzo: basta il nome della stanza o il link
  if (payload.online && !payload.place) payload.place = "Online";
  if (!payload.title || !payload.place) {
    err.textContent = t("reg.err");
    err.hidden = false;
    return;
  }
  btn.disabled = true;
  setBtnText(btn, t("create.publishing"));
  try {
    const data = editId
      ? await api(`/events/${editId}`, { method: "PUT", body: JSON.stringify(payload) })
      : await api("/events", { method: "POST", body: JSON.stringify(payload) });
    form.title.value = "";
    form.place.value = "";
    form.activity.value = "";
    placeGeo = null;
    placeCity = "";
    fotoEvento = [];
    disegnaFotoEvento();
    form.description.value = "";
    if (form.short) form.short.value = "";
    aggiornaShort();
    impostaPrezzo("gratis");
    impostaOnline(0);
    dayList = [];
    weekdaysList = [];
    if (form.mode) form.mode.value = "single";
    if (form.endWhen) form.endWhen.value = "";
    if (form.repeatUntil) form.repeatUntil.value = "";
    if ($("#repVaryTimes")) $("#repVaryTimes").checked = false;
    if ($("#timePick")) $("#timePick").value = "";
    if ($("#weekdayTime")) $("#weekdayTime").value = "";
    paintRipetizione();
    paintGiorniScelti();
    hide("create");
    resetAge();
    peek(editId ? "evento_modificato" : "evento_creato", $("#titleInput")?.value || "");
    toast(t(editId ? "edit.ok" : "create.ok"));
    if (editId) {
      editingId = null;
      paintCreateMode();
      await loadEvents(true);
      openDetail(editId);
      return;
    }
    // se l'attività era nuova, da adesso è nella lista di tutti
    if (taxonomy && payload.activity) {
      const known = taxonomy.activities.some((a) => a.it.toLowerCase() === payload.activity.toLowerCase());
      if (!known) {
        await loadExtras();
        fillActivityOptions();
        if (taxonomy.activities.some((a) => a.extra && a.it.toLowerCase() === payload.activity.toLowerCase())) {
          toast(t("map.added"));
        }
      }
    }
    // apro subito il nuovo evento e ricarico la lista dietro, senza farlo aspettare
    openDetail(data.id);
    loadEvents(true).catch(() => {});
  } catch (e2) {
    if (e2.data?.needRegister) { hide("create"); openRegister(); return; }
    err.textContent = e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    paintCreateMode();
  }
}


// il contatore della descrizione breve resta sempre allineato
(() => {
  const inp = document.querySelector('#createForm [name="short"]');
  if (!inp) return;
  inp.addEventListener("input", aggiornaShort);
  aggiornaShort();
})();

// la tendina compatta delle attività: si apre col triangolo, con un tocco o scrivendo
(() => {
  const inp = $("#activityInput"), drop = $("#activityDrop"), arrow = $("#activityArrow");
  if (!inp || !drop) return;
  const chiudi = () => {
    drop.hidden = true;
    if (arrow) arrow.setAttribute("aria-expanded", "false");
  };
  const apri = () => {
    if (!activityChoices.length) fillActivityOptions();
    renderActivityDrop(inp.value);
    drop.hidden = false;
    if (arrow) arrow.setAttribute("aria-expanded", "true");
  };
  inp.addEventListener("focus", apri);
  inp.addEventListener("click", apri);
  inp.addEventListener("input", () => { apri(); renderActivityDrop(inp.value); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { chiudi(); inp.blur(); }
    else if (e.key === "Enter" && !drop.hidden) {
      const first = drop.querySelector(".act-opt");
      if (first) { e.preventDefault(); scegliAttivita(first.dataset.act, first.dataset.cat); }
    }
  });
  if (arrow) {
    arrow.addEventListener("mousedown", (e) => e.preventDefault());
    arrow.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (drop.hidden) apri(); else chiudi();
    });
  }
  drop.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const b = e.target.closest("[data-act]");
    if (b) scegliAttivita(b.dataset.act, b.dataset.cat);
  });
  document.addEventListener("click", (e) => {
    if (!drop.hidden && !e.target.closest("#activityPick")) chiudi();
  });
})();
