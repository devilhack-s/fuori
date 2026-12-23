/* ---------- come ti senti: idee vicine, meteo e voglia ---------- */
const MOODS = [
  { id: "calma", emoji: "😌" },
  { id: "energia", emoji: "⚡" },
  { id: "divertimento", emoji: "🎉" },
  { id: "scoperta", emoji: "🧭" },
  { id: "gusto", emoji: "🍝" },
  { id: "compagnia", emoji: "👥" },
  { id: "romanticismo", emoji: "💞" },
];
// L'emozione vale per il giorno in cui la scegli: domani si riparte da zero.
// Se oggi non scegli niente, la home non mostra nessuna emozione né eventi filtrati.
let moodPick = (() => {
  try {
    const raw = localStorage.getItem("fuori.mood") || "";
    const oggi = new Date().toISOString().slice(0, 10);
    if (raw.startsWith("{")) {
      const v = JSON.parse(raw);
      return v && v.id && v.day === oggi ? v.id : "";
    }
    // scelta salvata prima di questa versione: vale solo se il giorno è oggi
    if (raw && localStorage.getItem("fuori.moodDay") === oggi) return raw;
    localStorage.removeItem("fuori.mood");
  } catch {}
  return "";
})();
let zones = null;

async function loadZones() {
  if (zones) return zones;
  try {
    const r = await fetch("/zones.json?v=" + VERSION, { cache: "no-cache" });
    zones = await r.json();
  } catch {
    zones = [];
  }
  return zones;
}

function zoneNear(pos) {
  if (!pos || !zones || !zones.length) return null;
  let best = null;
  let bd = Infinity;
  for (const z of zones) {
    const d = distKm(pos, z);
    if (d !== null && d < bd) {
      bd = d;
      best = z;
    }
  }
  // oltre 35 km non è più "qui intorno"
  return best && bd <= 35 ? { ...best, km: Math.round(bd) } : null;
}

// tutte le zone a portata di mezz'ora, dalla più vicina
function zonesAround(pos) {
  if (!pos || !zones || !zones.length) return [];
  return zones
    .map((z) => ({ ...z, km: distKm(pos, z) }))
    .filter((z) => z.km !== null && z.km <= 30)
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
}

const OWNER_EMAIL = "christianguarrera@gmail.com";

function isOwner() {
  const giusta = Boolean(person && String(person.email || "").toLowerCase() === OWNER_EMAIL);
  if (!giusta) return false;
  try {
    return Boolean(localStorage.getItem("fuori.ownerToken"));
  } catch {
    return false;
  }
}

// la versione e i dati del padrone li vede solo il padrone
function paintOwner() {
  const v = $("#version");
  const dot = $("#verDot");
  const line = $("#ownerLine");
  const own = isOwner();
  if (v) v.hidden = !own;
  if (dot) dot.hidden = !own;
  if (line) line.hidden = !own;
  const st = $("#statsBtn");
  if (st) st.hidden = !own;
  const vb = $("#verifyBtn");
  // chi è già verificato non deve più vedere questo tasto
  if (vb) vb.hidden = !person?.email || Boolean(person?.verified);
}

function placeShort(z) {
  if (!z) return "";
  return String(z.n || "")
    .split(" e ")[0]
    .replace(/ (centro|mare|nord|sud)$/i, "")
    .trim();
}

// la testata della home parla alla persona, non al posto: ciao + cosa può fare oggi
let myTown = "";
let myPlaceShort = "";
let myTownCell = "";

// il nome del paese dove sono davvero (non la zona larga): lo dice il worker
function townNow() {
  // prima la frazione/quartiere esatto con la sigla (es. "Lambrate, MI")
  return myPlaceShort || myTown || placeShort(zoneNear(myPos));
}

async function aggiornaPaese() {
  if (!myPos) return;
  // circa cinquecento metri: appena passi il confine il nome cambia
  const cell = myPos.lat.toFixed(3) + "," + myPos.lng.toFixed(3);
  if (cell === myTownCell) return;
  myTownCell = cell;
  try {
    const r = await api(`/where?lat=${myPos.lat.toFixed(5)}&lng=${myPos.lng.toFixed(5)}`);
    const nome = String((r && r.town) || "").trim();
    const breve = String((r && (r.short || r.town)) || "").trim();
    if ((nome && nome !== myTown) || (breve && breve !== myPlaceShort)) {
      myTown = nome || myTown;
      myPlaceShort = breve || myPlaceShort;
      paintHero();
      paintMood();
    }
  } catch {}
}

function paintHero() {
  const hi = $("#heroHi");
  if (!hi) return;
  const ora = new Date().getHours();
  const saluto = ora >= 5 && ora < 13 ? "hero.morning" : ora >= 13 && ora < 18 ? "hero.afternoon" : ora >= 18 && ora < 23 ? "hero.evening" : "hero.night";
  const nome = String((person && person.firstName) || "").trim();
  hi.textContent = nome ? `${t(saluto)}, ${nome}` : t("hero.hello");
  const zoneEl = $("#heroZone");
  if (zoneEl) {
    const nome = townNow();
    // le zone possono arrivare dopo la posizione: appena ci sono, ridisegno
    // la testata invece di lasciare il posto senza nome
    if (!nome && myPos && !zones) {
      loadZones().then(() => paintHero()).catch(() => {});
    }
    zoneEl.hidden = !nome;
    if (nome) {
      zoneEl.textContent = nome;
      zoneEl.title = t("where.exact", { z: nome });
    }
  }
  const sub = $("#heroSub");
  if (!sub) return;
  const adesso = Date.now();
  const giorno = new Date(adesso).toDateString();
  const futuri = events.filter((e) => e && e.startsAt > adesso);
  const oggi = futuri.filter((e) => new Date(e.startsAt).toDateString() === giorno);
  const settimana = futuri.filter((e) => e.startsAt <= adesso + 7 * 864e5);
  if (oggi.length) {
    sub.textContent = t(oggi.length === 1 ? "hero.today1" : "hero.todayN", { n: oggi.length });
  } else if (settimana.length) {
    sub.textContent = t(settimana.length === 1 ? "hero.week1" : "hero.weekN", { n: settimana.length });
  } else if (futuri.length) {
    sub.textContent = t(futuri.length === 1 ? "hero.later1" : "hero.laterN", { n: Math.min(futuri.length, 99) });
  } else {
    sub.textContent = person ? t("hero.none") : t("hero.noneAnon");
  }
}

function weatherWhy() {
  const m = wx && wx.mood;
  if (m === "pioggia" || m === "temporale") return t("mood.why.pioggia");
  if (m === "freddo") return t("mood.why.freddo");
  if (m === "caldo") return t("mood.why.caldo");
  if (m === "sole") return t("mood.why.sole");
  return t("mood.why.mite");
}

// cose che hanno senso solo d'estate o solo con la neve: fuori stagione non si propongono
const SUMMER_ONLY = /acque libere|\bmare\b|spiaggia|snorkeling|\bsup\b|\bsurf\b|windsurf|kitesurf|sci nautico|wakeboard|\bbarca\b|\bvela\b|beach volley|pallanuoto|\bcanoa\b|\bkayak\b|nuotata|\bnuoto\b|\bisola\b/i;
const SNOW_ONLY = /\bsci\b|snowboard|ciaspole|slittino|pattinaggio su ghiaccio|hockey su ghiaccio/i;

// dove sei conta: il mare ha senso se il mare è a portata, la neve se ci sono i monti
const COAST_ZONE = /mare|riviera|isol|ortigia|mondello|marzamemi|vendicari|spiaggia|lido|costa|eolie|pantelleria|lampedusa|ustica|san vito|zingaro|scala dei turchi|cefalù|taormina|trapani|marsala|sciacca|gela|avola|noto|siracusa|catania|palermo|messina/i;
const SNOW_ZONE = /etna|sapienza|nebrodi|madonie|alcantara|montagna|bronte/i;
let placeCache = { key: "", mare: true, neve: true };

function placeFlags() {
  if (!myPos || !zones || !zones.length) return { mare: true, neve: true };
  const key = myPos.lat.toFixed(2) + "," + myPos.lng.toFixed(2);
  if (placeCache.key === key) return placeCache;
  let bestMare = Infinity;
  let bestNeve = Infinity;
  for (const z of zones) {
    const d = distKm(myPos, z);
    if (d === null) continue;
    if (COAST_ZONE.test(z.n) && d < bestMare) bestMare = d;
    if (SNOW_ZONE.test(z.n) && d < bestNeve) bestNeve = d;
  }
  placeCache = { key, mare: bestMare <= 20, neve: bestNeve <= 45 };
  return placeCache;
}

function seasonFit(a) {
  const now = seasonNow();
  const tmax = wx && typeof wx.tmax === "number" ? wx.tmax : null;
  const where = placeFlags();
  if (SUMMER_ONLY.test(a.it)) {
    // mare, nuoto, sub e barca: solo d'estate, col caldo vero e con il mare vicino
    if (now !== "estate" || (tmax != null && tmax < 23)) return 0;
    if (!where.mare) return 0;
  }
  if (SNOW_ONLY.test(a.it)) {
    if (now === "estate") return 0;
    if (!where.neve) return 0;
  }
  return seasonScore(a) > 0 ? 1 : 0;
}

function weatherFit(a) {
  const m = (wx && wx.mood) || "";
  const wet = /nuoto|mare|snorkeling|sup|barca|spiaggia|term|sauna|spa/i;
  const snow = /sci|ciaspole|slittino|snowboard/i;
  if (m === "pioggia" || m === "temporale") return a.out ? -2 : 3;
  if (m === "freddo") return a.out ? (snow.test(a.it) ? 3 : 0) : 2;
  // col caldo stare fuori a correre non è un regalo: meglio acqua, ombra o fresco
  if (m === "caldo") return wet.test(a.it) ? 3 : a.out ? 0 : 2;
  if (m === "sole") return a.out ? 3 : 1;
  return 1;
}

// a che famiglia appartiene un'attività: salsa e bachata sono la stessa cosa,
// nuoto e surf pure. Serve per non proporre cinque varianti dello stesso giro.
const FAMIGLIE = [
  [/salsa|bachata|tango|merengue|latino|ballo|danz|swing|breakdance|hip hop|flamenco|valzer|liscio|reggaeton/, "ballo"],
  [/yoga|pilates|stretching|ginnastica|functional|crossfit|fitwalking|coaching|meditazion|benessere|spa|sauna|massagg/, "benessere"],
  [/calcio|calcetto|basket|pallavolo|beach volley|rugby|pallamano|pallanuoto|hockey|baseball|football|ultimate/, "squadra"],
  [/tennis|padel|ping pong|tennis tavolo|badminton|squash|racchett/, "racchetta"],
  [/nuoto|mare|snorkel|surf|sup|kayak|canoa|vela|canottaggio|wakeboard|immersion|barca|pesca/, "acqua"],
  [/trekking|escursion|camminat|sentier|montagna|grotte|speleolog|orienteering|boulder|arrampica|palestra di roccia|birdwatch/, "montagna"],
  [/bici|mountain bike|ciclismo|skate|pattin|monopattino|roller/, "ruote"],
  [/corsa|running|marcia/, "corsa"],
  [/cinema|film|cineclub|cineforum|documentar/, "cinema"],
  [/concerto|live|jazz|blues|rock|indie|techno|house|reggae|folk|coro|orchestra|band|opera|dj|vinil|karaoke|podcast|musica/, "musica"],
  [/fatta in casa|farsi|cucin|lievito|pane|forno|pasticcer|ricetta|cooking/, "cucinare"],
  [/colazione|merenda|tè pomeridiano|brunch|gelato|dolci|pasticceria|cioccolat|caffè/, "pausa-dolce"],
  [/mercat|sagra|street food|food truck|bancarell/, "mercato"],
  [/pizza|picnic|aperitivo|afterwork|cena|pranzo|burger|sushi|vino|birra|cocktail|degustazion|vegan|vegetar|food/, "cibo"],
  [/quiz|bingo|bowling|biliardo|freccette|bocce|giochi|laser|escape|tombola|scacchi|puzzle|board game|gdr|trivia/, "giochi"],
  [/museo|mostra|teatro|cabaret|stand up|libro|lettura|book club|poesia|arte|fotografia|murales|convention|fiera/, "cultura"],
  [/volontariato|pulizia|raccolta|aiut|donazion|solidal/, "volontariato"],
  [/cane|gatto|animal|pet/, "animali"],
  [/lingu|scambio linguistico|conversazione/, "lingue"],
  [/parapendio|deltaplano|mongolfiera|bungee|quad|go kart|paracadute|soft air|paintball|rafting|canyoning|adrenalin/, "adrenalina"],
];

function famigliaDi(a) {
  const nome = String((a && a.it) || "").toLowerCase();
  for (const [re, fam] of FAMIGLIE) if (re.test(nome)) return fam;
  return "altro:" + String((a && a.cat) || "");
}

// per un umore tranquillo niente roba spericolata: meglio un'idea che si può fare davvero
function troppoForte(a, mood) {
  const nome = String((a && a.it) || "").toLowerCase();
  if (mood === "calma" || mood === "gusto") {
    if (famigliaDi(a) === "adrenalina") return true;
    if (/techno|rave|big party|discoteca|club|heavy metal|hardcore/.test(nome)) return true;
  }
  return false;
}


// le idee già proposte oggi, divise per umore: così la stessa attività
// non esce per "calma" e poi di nuovo per "divertimento"
// le idee cambiano ogni quarto d'ora: stesso umore, cose diverse
const SLOT_MS = 15 * 60 * 1000;
let moodKick = 0;
function slotKey() {
  return new Date().toISOString().slice(0, 10) + "#" + Math.floor(Date.now() / SLOT_MS);
}
function ideaSeed() {
  return Math.floor(Date.now() / SLOT_MS) + moodKick;
}

function leggiIdee() {
  try {
    const d = JSON.parse(localStorage.getItem("fuori.idee") || "null");
    if (d && d.giorno === slotKey() && d.m) return d;
  } catch {}
  return { giorno: slotKey(), m: {} };
}

function salvaIdee(d) {
  try {
    localStorage.setItem("fuori.idee", JSON.stringify(d));
  } catch {}
}

function buildIdeas() {
  const box = $("#moodIdeas");
  if (!box) return;
  if (!moodPick || !taxonomy) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const z = zoneNear(myPos);
  const picked = [];
  const seen = new Set();
  const seenRoots = new Set();
  const key = (a) => String(a.it || "").toLowerCase().replace(/\s+(sportiva|agonistica|amatoriale|indoor|outdoor)$/, "").trim();
  const famiglie = new Set();
  const perCategoria = new Map();
  const memorie = leggiIdee();
  const giaAltrove = new Set();
  for (const [umore, ids] of Object.entries(memorie.m || {})) {
    if (umore !== moodPick && Array.isArray(ids)) ids.forEach((id) => giaAltrove.add(id));
  }
  // ogni attività ha un umore suo: si sposta di umore solo per "gusto",
  // che ha poche cose sue e altrimenti resterebbe a secco
  const primarie = (taxonomy.activities || []).filter((x) => (x.m || [])[0] === moodPick).length;
  const soloPrimarie = primarie >= 30;
  const add = (a, why, livello = 1) => {
    if (!a || picked.length >= 5) return false;
    if (seen.has(key(a)) || chipsShownNames.has(key(a)) || !(a.m || []).includes(moodPick)) return false;
    if (seenRoots.has(ideaRoot(a.it))) return false;
    if (troppoForte(a, moodPick)) return false;
    // già proposta per un altro umore oggi: non si ripete
    if (giaAltrove.has(a.it)) return false;
    // l'umore deve essere il suo, non uno di passaggio
    if (soloPrimarie && (a.m || [])[0] !== moodPick) return false;
    // stessa famiglia (salsa e bachata, nuoto e surf) o troppa roba uguale: salto
    const fam = famigliaDi(a);
    if (livello <= 2 && famiglie.has(fam)) return false;
    const cat = String(a.cat || "");
    if (livello === 1 && (perCategoria.get(cat) || 0) >= 2) return false;
    seen.add(key(a));
    seenRoots.add(ideaRoot(a.it));
    famiglie.add(fam);
    perCategoria.set(cat, (perCategoria.get(cat) || 0) + 1);
    picked.push({ a, why });
    return true;
  };

  // tutti i candidati in ordine di senso: prima quello che è tipico qui intorno
  // (la mia zona e quelle a mezz'ora), poi il resto della Sicilia
  const ordine = [];
  let nVicini = 0;
  const gia = new Set();
  const metti = (a) => {
    if (!a || gia.has(a.it)) return;
    gia.add(a.it);
    ordine.push(a);
  };
  for (const zone of zonesAround(myPos)) {
    for (const name of zone.acts) {
      const a = (taxonomy.activities || []).find((x) => x.it === name);
      if (a && weatherFit(a) >= 1 && seasonFit(a)) metti(a);
    }
  }
  // quante sono "di qui": quelle della mia zona e di quelle a mezz'ora
  nVicini = ordine.length;
  (taxonomy.activities || [])
    .filter((a) => (a.m || []).includes(moodPick))
    .map((a) => ({ a, f: weatherFit(a) }))
    .filter((x) => x.f >= 1 && seasonFit(x.a))
    .sort((x, y) => y.f - x.f || (y.a.pop || 0) - (x.a.pop || 0))
    .forEach((x) => metti(x.a));

  // cosa c'entra davvero un'attività con quell'umore: "gruppo di supporto" non è coccole,
  // "networking" non è voglia di mangiare bene
  const MOOD_WORDS = {
    calma: /yoga|medit|pilates|\bspa\b|massagg|relax|lettura|libro|giardino|orto|uncinetto|maglia|pittura|disegno|acquari|birdwatching|passeggiat|camminat|picnic|tè|fotografia|cinema|teatro|museo|mostra|pesca|nuoto|snorkel|forest|barca|tramonto/i,
    energia: /calcio|padel|tennis|basket|pallavolo|volley|running|corsa|fitwalk|palestra|crossfit|arrampicata|bici|mountain bike|nuoto|surf|quad|go kart|kart|paintball|laser|danza|fitness|boxe|arti marziali|karate|judo|skate|parkour|hiking|trekking/i,
    divertimento: /karaoke|festa|party|quiz|giochi|bowling|biliardo|freccette|escape|laser|paintball|comedy|stand up|cabaret|concerto|live|dj|techno|rave|serata|halloween|swing|salsa|bachata|tango|danza|musical|spettacolo|carnevale|maschera/i,
    scoperta: /tour|museo|mostra|conferenza|visita|escursion|trekking|speleolog|astronomia|planetario|scienza|storia|arte|fotografia|birdwatching|documentari|cineforum|teatro|lingua|corso|workshop|mercat|food tour|vulcan|etna/i,
    gusto: /cibo|cucina|pizza|pasta|pane|vino|birra|degustazione|cena|pranzo|colazione|brunch|aperitivo|street food|food|dolci|pasticceria|cake|cioccolat|mercato|sagra|barbecue|grill|sushi|tapas/i,
    compagnia: /gruppo|community|squadra|club|circolo|volontariato|raccolta|banco|picnic|speed date|cena tra sconosciuti|brunch|tè|giochi|carte|karaoke|coro|teatro|danza|salsa|tango|padel|calcetto|calcio|pallavolo|basket|trekking|escursion|passeggiat|festa|networking|associazione/i,
    romanticismo: /\bspa\b|relax|massagg|cena|tramonto|passeggiat|picnic|vino|degustazione|cinema|teatro|concerto|jazz|weekend|coppia|romantic|ballo|salsa|tango|barca|mare|spiaggia|giardino|museo|mostra|colazione|brunch|dolci|cioccolat|fiori|profumo|stella|cielo/i,
  };
  const pertinenza = (a) => {
    const re = MOOD_WORDS[moodPick];
    if (!re || !a) return 0;
    return re.test(`${a.it || ""} ${a.en || ""}`.toLowerCase()) ? 2 : -1;
  };

  // i gusti della persona: quello che ha scritto nel profilo e quello che usa davvero
  // nell'app. Conta prima dei gusti, ma ogni giorno l'ordine cambia lo stesso.
  const miei = new Set(mieiGusti());
  const gustoDi = (a) => {
    const nome = String((a && a.it) || "").toLowerCase();
    let s = 0;
    if (miei.size && [...miei].some((g) => g && (nome.includes(g) || g.includes(nome)))) s += 1;
    s += Math.min(3, Number(taste.a[actName(a)] || 0));
    s += Math.min(2, Number(taste.c[String((a && a.cat) || "")] || 0));
    return s;
  };
  const semeGiorno = ideaSeed();
  const variazione = (a) => {
    let h = semeGiorno % 9973;
    const s = String((a && a.it) || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
    return h % 10;
  };
  // i gusti pesano dieci volte la variazione del giorno: si sentono, ma non si ripete sempre lo stesso elenco
  const perGusti = (elenco) =>
    elenco
      .map((a, i) => ({ a, i, s: (gustoDi(a) + pertinenza(a)) * 10 + variazione(a) }))
      .sort((x, y) => y.s - x.s || x.i - y.i)
      .map((x) => x.a);

  // se oggi ho già scelto per questo umore, quelle restano: cambiare umore e tornare
  // indietro non deve cambiare le carte in tavola
  // se un'attività non c'entra più con questo umore (l'elenco cambia, o è rimasta
  // in memoria da ieri) la lascio fuori invece di riproporla
  const fissate = (Array.isArray((memorie.m || {})[moodPick]) ? memorie.m[moodPick] : []).filter((id) =>
    (taxonomy.activities || []).some((x) => x.it === id && (x.m || []).includes(moodPick))
  );
  if (fissate.length) {
    for (const id of fissate) {
      const a2 = (taxonomy.activities || []).find((x) => x.it === id);
      if (a2) {
        picked.push({ a: a2, why: "" });
        famiglie.add(famigliaDi(a2));
        const cat2 = String(a2.cat || "");
        perCategoria.set(cat2, (perCategoria.get(cat2) || 0) + 1);
      }
    }
  }

  // tre giri: il primo sceglie cose diverse fra loro, il secondo allarga la mano,
  // il terzo riempie fino a cinque. Così le idee ci sono sempre e non si ripetono.
  const scegli = (elenco) => {
    for (const livello of [1, 2, 3]) {
      for (const a of elenco) {
        if (picked.length >= 5) break;
        add(a, "", livello);
      }
      if (picked.length >= 5) break;
    }
  };
  // ogni giorno l'ordine cambia un po': le stesse regole, ma non sempre le solite cinque
  const seme = ideaSeed();
  const mescola = (elenco) => {
    let s = seme * 9301 + 49297;
    const out = elenco.slice();
    for (let i = out.length - 1; i > 0; i--) {
      s = (s * 9301 + 49297) % 233280;
      const j = Math.floor((s / 233280) * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  // prima le cose che si possono fare qui intorno, poi il resto della Sicilia
  if (picked.length < 5) scegli(perGusti(mescola(ordine.slice(0, nVicini))));
  if (picked.length < 5) scegli(perGusti(mescola(ordine.slice(nVicini))));
  // ricordo cosa ho proposto oggi per questo umore
  if (picked.length) {
    memorie.m = memorie.m || {};
    memorie.m[moodPick] = picked.map((x) => x.a.it);
    salvaIdee(memorie);
  }
  if (!picked.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML =
    `<div class="ideas2-head"><p class="ideas2-label">${esc(t("mood.ideas"))}</p><p class="ideas2-sub">${esc(t("mood.pick"))}</p></div>` +
    `<div class="ideas2-row">` +
    picked
      .map(
        ({ a, why }) =>
          `<button class="idea2" type="button" data-it="${esc(a.it)}" data-cat="${esc(a.cat)}" data-nome="${esc(actName(a))}"><span class="i2-c"><span class="i2-ic">${catIcon(a.cat)}</span> ${esc(catName(a.cat))}</span><span class="i2-t">${esc(actName(a))}</span>${
            why ? `<span class="i2-w">${esc(why)}</span>` : ""
          }<span class="i2-go" aria-hidden="true">›</span></button>`
      )
      .join("") +
    `</div>`;
  box.querySelectorAll("[data-it]").forEach((b) => {
    b.onclick = () => apriIdeaUmore(b.dataset.it, b.dataset.cat, b.dataset.nome);
  });
}

// scelta un'idea: prima si guarda se c'è già un evento uguale, poi semmai si crea
async function apriIdeaUmore(it, catId, nome) {
  if (!it) return;
  const pulito = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const uguale = (a, b) => {
    const x = pulito(a), y = pulito(b);
    return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
  };
  const buoni = (lista) =>
    (lista || [])
      .filter((ev) => ev && ev.id && !ev.mine && (Number(ev.endsAt) || 0) >= Date.now() - 3600e3)
      .filter((ev) => !catId || ev.category === catId)
      .filter((ev) => uguale(ev.activity, it))
      .sort((a, b) => Number(a.startsAt) - Number(b.startsAt))
      .slice(0, 4);
  let trovati = buoni(events);
  if (!trovati.length) {
    try {
      const d = await api("/events?limit=30&q=" + encodeURIComponent(it));
      trovati = buoni(d.events);
    } catch {}
  }
  if (!trovati.length) {
    await apriCreaCon(it, catId);
    toast(t("mood.noneLike"));
    return;
  }
  const emoji = $("#msEmoji"), title = $("#msTitle"), sub = $("#msSub"), list = $("#msList"), crea = $("#msCreate");
  if (emoji) emoji.innerHTML = catIcon(catId);
  if (title) title.textContent = nome || it;
  if (sub) sub.textContent = t("mood.interested");
  if (list) {
    list.innerHTML = trovati
      .map((ev) => {
        const posti = ev.capacity - ev.joined;
        const quando = `${quandoTesto(ev)} · ${luogoDi(ev)}`;
        return `<button class="cs-row" type="button" data-ev="${esc(ev.id)}"><span class="cs-name"><b>${esc(ev.title || nome || it)}</b><span class="cs-sub">${esc(quando)}</span></span><span class="cs-n">${posti > 0 ? esc(t("card.spots", { n: posti })) : esc(t("card.full"))}</span><span class="cs-go" aria-hidden="true">›</span></button>`;
      })
      .join("");
    list.onclick = (e) => {
      const b = e.target.closest("[data-ev]");
      if (!b) return;
      hide("moodSheet");
      openDetail(b.dataset.ev);
    };
  }
  if (crea) {
    crea.textContent = t("mood.createOwn");
    crea.onclick = () => {
      hide("moodSheet");
      apriCreaCon(it, catId);
    };
  }
  show("moodSheet");
}

async function askPosition() {
  const p = await locate();
  if (!p) {
    toastErr(t("mood.noPos"));
    return false;
  }
  useMyPosition(p, { force: true });
  startGeoWatch();
  return true;
}

// l'umore si chiede una volta al giorno, in sovraimpressione, appena apri l'app
let moodPerCreare = false;
function moodDayKey() {
  try { return new Date().toISOString().slice(0, 10); } catch { return ""; }
}
function moodDismesso() {
  try { return localStorage.getItem("fuori.moodOff") === "1"; } catch { return false; }
}
function moodDailyPrompt() {
  // v702: chi l'ha chiuso una volta non se lo vede più chiedere a ogni apertura
  if (moodDismesso()) return;
  try { if (localStorage.getItem("fuori.moodDay") === moodDayKey()) return; } catch {}
  if (!person && !localStorage.getItem("fuori.onbDone")) return;
  setTimeout(() => {
    if (document.querySelector(".sheet:not([hidden])")) return;
    openMoodDaily();
  }, 900);
}
function openMoodDaily() {
  paintMood();
  show("moodDaily");
}
// l'umore va anche negli insight: serve a capire cosa cerca la gente
function salvaUmore(m) {
  try { localStorage.setItem("fuori.moodDay", moodDayKey()); } catch {}
  api("/mood", { method: "POST", body: JSON.stringify({ device, mood: m, day: moodDayKey() }) }).catch(() => {});
}

// scelto l'umore si chiude la domanda e la lista si riordina subito
async function scegliUmore(id) {
  if (!id) return;
  const chiudi = moodPick === id;
  if (!taxonomy && !chiudi) { try { await loadTaxonomy(); } catch {} }
  moodPick = chiudi ? "" : id;
  try {
    if (chiudi) localStorage.removeItem("fuori.mood");
    else localStorage.setItem("fuori.mood", JSON.stringify({ id, day: moodDayKey() }));
  } catch {}
  // scegliere l'emozione filtra davvero la lista: "Mostra tutto" la riapre
  onlyMood = !chiudi;
  try { localStorage.setItem("fuori.moodOnly", onlyMood ? "1" : "0"); } catch {}
  paintMood();
  if (chiudi) {
    renderList();
  }
  if (!chiudi) {
    salvaUmore(id);
    hide("moodDaily");
    renderList();
    if (moodPerCreare) {
      moodPerCreare = false;
      if (possoFareEventi()) openCreate();
    }
  }
}

function paintMood() {
  const chips = $("#moodChips");
  if (!chips) return;
  chips.innerHTML = MOODS.map(
    (m) =>
      `<button class="chip mood-chip ${moodPick === m.id ? "on" : ""}" type="button" data-mood="${m.id}"><span aria-hidden="true">${m.emoji}</span> ${esc(t("mood." + m.id))}</button>`
  ).join("");
  // scelto l'umore compaiono le cinque idee di oggi: da lì si vede se l'evento
  // esiste già, oppure si crea
  chips.querySelectorAll("[data-mood]").forEach((b) => {
    b.onclick = () => scegliUmore(b.dataset.mood);
  });
  const ref = $("#moodRefresh");
  if (ref) ref.hidden = !moodPick;
  const rot = $("#moodRotate");
  if (rot) rot.hidden = !moodPick;
  const where = $("#moodWhere");
  if (where) {
    const z = townNow();
    if (z) {
      where.textContent = t("mood.whereZone", { z });
    } else {
      where.innerHTML = `<button class="mood-loc" type="button" id="moodLocBtn">📍 ${esc(t("mood.whereAsk"))}</button>`;
      const b = $("#moodLocBtn");
      if (b) b.onclick = askPosition;
    }
  }
  paintHero();
  buildIdeas();
  paintMoodSay();
}

function paintWeather() {
  const line = $("#wxLine");
  if (line) {
    if (wx && wx.t != null) {
      const zone = zoneNear(myPos);
      if (!zones && myPos) loadZones().then(() => paintWeather()).catch(() => {});
      line.hidden = false;
      line.textContent = t("wx.line", {
        z: zone ? placeShort(zone) : t("wx.here"),
        t: String(wx.t),
        sky: t("wx.sky." + (wx.sky || "sereno")),
      });
    } else {
      line.hidden = true;
    }
  }
  // la fila lunga delle idee non c'è più: adesso le cose da fare stanno nella matrice
  const bar = $("#ideasBar");
  if (!bar) return;
  if (!taxonomy) { bar.hidden = true; return; }
  const skip = new Set(["volontariato", "viaggi"]);
  let base = taxonomy.activities.filter((a) => !skip.has(a.cat) && seasonFit(a));
  // se ho detto come mi sento, le idee sono di quello stato d'animo
  if (moodPick) {
    const only = base.filter((a) => (a.m || []).includes(moodPick));
    if (only.length >= 3) base = only;
  }
  const pool = rankActivities(base);
  // niente doppioni con le idee già suggerite più sotto nella pagina
  const below = new Set(
    [...document.querySelectorAll("#moodIdeas [data-idea]")].map((x) => String(x.dataset.it || "").toLowerCase())
  );
  const belowRoots = new Set([...below].map(ideaRoot));
  const fresh = (list) =>
    list.filter((a) => !below.has(String(a.it).toLowerCase()) && !belowRoots.has(ideaRoot(a.it)));
  const outdoors = fresh(pool.filter((a) => a.out));
  const indoors = fresh(pool.filter((a) => !a.out));
  const first = pool[0] && pool[0].out ? [outdoors, indoors] : [indoors, outdoors];
  const want = moodPick ? 9 : 7;
  const picks = [];
  const names = new Set();
  const roots = new Set();
  const cats = new Set();
  const take = (list, anyCat) => {
    for (const a of list) {
      const k = String(a.it).toLowerCase();
      if (names.has(k)) continue;
      if (roots.has(ideaRoot(a.it))) continue;
      if (!anyCat && cats.has(a.cat)) continue;
      names.add(k);
      roots.add(ideaRoot(a.it));
      cats.add(a.cat);
      picks.push(a);
      return true;
    }
    return false;
  };
  // alterno all'aperto e al chiuso; se le categorie finiscono, va bene anche ripeterle
  let turn = 0;
  let guard = 0;
  while (picks.length < want && guard++ < 80) {
    const order = turn++ % 2 === 0 ? first : [first[1], first[0]];
    if (!take(order[0], false) && !take(order[1], false)) {
      if (!take(order[0], true) && !take(order[1], true)) break;
    }
  }
  chipsShownNames = new Set(picks.map((a) => String(a.it).toLowerCase()));
  if (!picks.length) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.innerHTML = `<span class="ideas-label">${esc(t("home.ideas"))}</span>` +
    picks.map((a) => `<button class="chip" data-idea="${esc(actName(a))}">${esc(actName(a))}</button>`).join("");
}

function rankActivities(list) {
  return list
    .map((a, i) => ({ a, i, sc: seasonScore(a) * 10 + weatherScore(a) }))
    .sort((x, y) => y.sc - x.sc || x.i - y.i)
    .map((x) => x.a);
}

function eventPos(ev) {
  return Number.isFinite(ev.lat) && Number.isFinite(ev.lng) ? { lat: ev.lat, lng: ev.lng } : null;
}

let aiHistory = [];
const aiCache = new Map();

