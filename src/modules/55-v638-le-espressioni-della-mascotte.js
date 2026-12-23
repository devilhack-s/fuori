/* ---------- v638: le espressioni della mascotte ----------
   Ogni posa sceglie occhi, bocca, mani e decoro: il disegno li mostra
   insieme, quindi la faccia e le mani sono sempre d'accordo. Per aggiungere
   un'espressione basta una riga qui dentro. */
const MASCOT_EXPR = [
  { n: "sorriso", e: "open", m: "smile", h: "rest", x: "", ms: 2600 },
  { n: "risata", e: "happy", m: "laugh", h: "cheer", x: "", ms: 2200 },
  { n: "cuore", e: "heart", m: "kiss", h: "heart", x: "hearts", ms: 2600 },
  { n: "occhiolino", e: "wink", m: "smile", h: "wave", x: "", ms: 2200 },
  { n: "sorpresa", e: "big", m: "ooh", h: "up", x: "", ms: 1900 },
  { n: "pensa", e: "look", m: "flat", h: "think", x: "dots", ms: 2500 },
  { n: "triste", e: "closed", m: "sad", h: "down", x: "", ms: 2400 },
  { n: "sonno", e: "closed", m: "yawn", h: "mouth", x: "zzz", ms: 2800 },
  { n: "festa", e: "star", m: "laugh", h: "party", x: "confetti", ms: 2300 },
  { n: "bacio", e: "happy", m: "kiss", h: "cheek", x: "hearts", ms: 2400 },
  { n: "linguaccia", e: "open", m: "tongue", h: "wave", x: "", ms: 2200 },
  { n: "timido", e: "happy", m: "small", h: "shy", x: "", ms: 2500 },
  { n: "ok", e: "wink", m: "grin", h: "thumbs", x: "", ms: 2400 },
  { n: "saluta", e: "happy", m: "smile", h: "wave", x: "", ms: 2400 },
  { n: "dubbio", e: "look", m: "wavy", h: "shrug", x: "qmark", ms: 2500 },
];

let mascotExprIdx = -1;
let mascotExprBag = [];
let mascotExprTimer = 0;

function mascotPosa(posa) {
  const faccia = $("#aiBtn .mascot-face");
  if (!faccia || !posa) return;
  faccia.dataset.eyes = posa.e;
  faccia.dataset.mouth = posa.m;
  faccia.dataset.hands = posa.h;
  faccia.dataset.extra = posa.x || "";
  faccia.dataset.posa = posa.n || "";
}

// giro mescolato: passano tutte, mai la stessa due volte di fila
function mascotProssima() {
  if (!mascotExprBag.length) {
    const ordine = MASCOT_EXPR.map((_, i) => i);
    for (let i = ordine.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = ordine[i]; ordine[i] = ordine[j]; ordine[j] = t;
    }
    if (ordine[ordine.length - 1] === mascotExprIdx) {
      const t = ordine[0]; ordine[0] = ordine[ordine.length - 1]; ordine[ordine.length - 1] = t;
    }
    mascotExprBag = ordine;
  }
  mascotExprIdx = mascotExprBag.pop();
  return MASCOT_EXPR[mascotExprIdx];
}

function mascotCiclo(attivo) {
  if (mascotExprTimer) { clearTimeout(mascotExprTimer); mascotExprTimer = 0; }
  if (!attivo) return;
  const passo = () => {
    const posa = mascotProssima();
    mascotPosa(posa);
    // v644: le espressioni restano piu' a lungo, cosi' si leggono
    mascotExprTimer = setTimeout(passo, Math.round(posa.ms * 2.6) + Math.floor(Math.random() * 1200));
  };
  passo();
}

// v678b: la mascotte si prende col dito e si posa dove vuoi.
// La posizione passa dalle stesse variabili che usa l'app (--mx/--my): prima
// scrivevo left/top e cambiavo il transform, e le due cose si cancellavano
// (sparita, poi il testo della bolla finiva fuori posto).
function mascotteTrascina() {
  const el = $("#aiBtn");
  if (!el || el.dataset.trascina === "1") return;
  el.dataset.trascina = "1";
  const CHIAVE = "fuori.mascotPos";
  const dentro = (x, y) => {
    const l = el.offsetWidth || 54;
    return [
      Math.max(2, Math.min((innerWidth || 360) - l - 2, Math.round(x))),
      Math.max(2, Math.min((innerHeight || 640) - l - 2, Math.round(y))),
    ];
  };
  // l'unico modo di spostarla: le variabili che il CSS già usa per il transform.
  // La posizione resta sull'elemento (dataset), non nelle variabili del modulo 56:
  // all'avvio questa funzione gira prima che quelle esistano, e scriverle le rompeva.
  const metti = (x, y) => {
    const [cx, cy] = dentro(x, y);
    el.classList.add("mf-mobile");
    el.style.setProperty("--mx", cx + "px");
    el.style.setProperty("--my", cy + "px");
    el.dataset.mx = String(cx);
    el.dataset.my = String(cy);
    // la bolla si riposiziona da sola sopra o sotto, sempre dentro lo schermo
    if (typeof mfBollaDove === "function") mfBollaDove();
    return [cx, cy];
  };
  const dove = () => [Number(el.dataset.mx) || 0, Number(el.dataset.my) || 0];
  // riprendo dove l'avevi lasciata; se lo schermo è più piccolo la riporto dentro
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE) || "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      metti(p.x, p.y);
      el.dataset.posata = "1";
    }
  } catch {}
  let inizio = null, spostata = false, appena = false;
  el.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const r = el.getBoundingClientRect();
    inizio = { x: r.left, y: r.top, px: e.clientX, py: e.clientY };
    spostata = false;
    el.classList.add("in-mano");
  });
  el.addEventListener("pointermove", (e) => {
    if (!inizio) return;
    const dx = e.clientX - inizio.px, dy = e.clientY - inizio.py;
    if (!spostata && Math.hypot(dx, dy) < 7) return;
    if (!spostata) {
      spostata = true;
      try { el.setPointerCapture(e.pointerId); } catch {}
    }
    metti(inizio.x + dx, inizio.y + dy);
  });
  const fine = () => {
    if (!inizio) return;
    inizio = null;
    el.classList.remove("in-mano");
    if (!spostata) return;
    appena = true;
    setTimeout(() => { appena = false; }, 350);
    const [cx, cy] = metti(...dove());
    el.dataset.posata = "1";
    try { localStorage.setItem(CHIAVE, JSON.stringify({ x: cx, y: cy })); } catch {}
    el.classList.add("posata");
    setTimeout(() => el.classList.remove("posata"), 380);
  };
  el.addEventListener("pointerup", fine);
  el.addEventListener("pointercancel", fine);
  // ruotando il telefono la posizione salvata può non stare più nello schermo
  addEventListener("resize", () => {
    if (el.dataset.posata === "1") metti(...dove());
  });
  // trascinarla non deve aprire la chat: dopo uno spostamento il tocco è ignorato
  el.addEventListener("click", (e) => {
    if (!appena) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}

// v636/v638: la mascotte cambia posa e guance secondo quello che sta facendo
// ("chat" = parla e saluta, "pensa" = si tiene il mento, "" = giro di emozioni)
function mascotteUmore(nome) {
  const btn = $("#aiBtn");
  if (!btn) return;
  btn.classList.toggle("mf-chat", nome === "chat");
  btn.classList.toggle("mf-pensa", nome === "pensa");
  if (nome === "chat") {
    mascotCiclo(false);
    mascotPosa({ n: "chat", e: "happy", m: "smile", h: "wave", x: "" });
    return;
  }
  if (nome === "pensa") {
    mascotCiclo(false);
    mascotPosa({ n: "pensa", e: "look", m: "flat", h: "think", x: "dots" });
    return;
  }
  mascotCiclo(true);
}

function nascondiMascotte() {
  const b = $("#mascotBubble");
  if (b) b.hidden = true;
  mascotteUmore("");
  // la X la nasconde per questa apertura, non per tutto il giorno:
  // prima restava via fino a domani, ed e' per questo che sembrava "dopo 1 anno"
  mascotChiusaOra = true;
  if (mascotTimer) { clearTimeout(mascotTimer); mascotTimer = 0; }
}

// la bolla della mascotte è l'unica con Sì/No: gli avvisi la nascondono
function mascotteBollaChiedi(b) {
  if (b) b.classList.add("mb-chiedi");
}

function mascotConteggio() {
  try {
    const salvato = localStorage.getItem("fuori.mascotCount") || "";
    return salvato.startsWith(moodDayKey() + ":") ? Number(salvato.split(":")[1]) || 0 : 0;
  } catch { return 0; }
}

function mascotteMostra(b) {
  // 3 secondi e si mostra: prima aspettava che si chiudesse un pannello
  // (e se l'app ne riapriva uno all'avvio, non arrivava mai)
  if (mascotChiusaOra) return;
  // con un pannello aperto la bolla coprirebbe i pulsanti: meglio niente
  if (document.querySelector(".sheet:not([hidden])")) return;
  if (mascotConteggio() >= 3) return;
  // un solo avviso per apertura dell'app: il refresh della pagina non ne manda un altro
  try { if (sessionStorage.getItem("fuori.mascotShown")) return; sessionStorage.setItem("fuori.mascotShown", "1"); } catch {}
  try { localStorage.setItem("fuori.mascotCount", moodDayKey() + ":" + (mascotConteggio() + 1)); } catch {}
  mascotteUmore("chat");
  mascotteBollaChiedi(b);
  b.hidden = false;
  mfBollaDove();
  requestAnimationFrame(mfBollaDove);
}

// v631b: la mascotte prima guarda cosa c'è vicino a te, poi parla: niente frasi a caso
let mascotEventiVicini = [];
// v667: se non ha guardato la mappa non può dire "c'è qualcosa qui vicino".
// "si" = ci sono eventi (visti ora), "no" = non ce ne sono, "?" = non lo so.
let mascotViciniQuando = 0;
let mascotViciniStato = "?";

// gli eventi che la mascotte ha trovato: restano in cima alla lista finché
// non scegli un filtro tuo (categoria, ricerca o raggio)
let mascotFiltro = [];
let mascotFiltroScade = 0;

function mascotteRispondi(si) {
  nascondiMascotte();
  if (!si) return;
  // "Sì" vuol dire: fammi vedere gli eventi. Non una chat vuota.
  const lista = (mascotEventiVicini && mascotEventiVicini.length ? mascotEventiVicini : events || []).filter((e) => e && e.id);
  if (lista.length) {
    mascotFiltro = lista.slice(0, 10).map((e) => e.id);
    mascotFiltroScade = Date.now() + 120000;
    cat = "";
    actFilter = "";
    q = "";
    onlySaved = false;
    onlyMood = false;
    renderCats();
    renderList();
    document.querySelectorAll(".sheet:not([hidden])").forEach((s) => { try { hide(s.id); } catch {} });
    const box = $("#list");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
    toast(lista.length === 1 ? "Ecco l'evento che ho trovato." : `Ecco ${lista.length} eventi da vedere.`);
    return;
  }
  if (mascotViciniStato === "no") {
    toast(mascotScegliFrase("vuoto"));
  } else {
    toast("Guarda la lista, gli eventi della zona sono lì.");
  }
  const box = $("#list");
  if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
}

// il raggio che guarda la mascotte è lo stesso che hai scelto tu per la lista:
// se hai detto 30 km, non può dire "qui non c'è niente" guardando 10 km
function mascotRaggio() {
  return radiusKm > 0 ? radiusKm : 10;
}

// come si dice il raggio: se non ne hai scelto uno, non posso dire "che hai scelto"
function mascotRaggioTesto() {
  return radiusKm > 0 ? `nel raggio di ${radiusKm} km che hai scelto` : "nella zona che stai guardando";
}

async function mascotteCerca() {
  mascotteUmore("pensa");
  mascotEventiVicini = [];
  // guardo con la stessa regola della lista. Senza filtro di raggio non esiste
  // un "qui vicino": guardo tutta la zona che vedi tu, non 10 km inventati.
  // (prima diceva "non c'è niente" perché contava solo 10 km intorno a una
  // posizione vecchia, mentre la lista sotto mostrava gli eventi)
  // v704: senza una posizione VERA non si afferma niente e non si contano gli
  // eventi di tutta Italia (diceva "ci sono 4 eventi in zona" a Milano).
  const centro = myPos || null;
  if (!centro) {
    mascotViciniQuando = Date.now();
    mascotViciniStato = "?";
    return null;
  }
  const raggio = radiusKm > 0 ? radiusKm : 60;
  try {
    const p = new URLSearchParams({ t: String(Date.now()) });
    p.set("lat", String(centro.lat)); p.set("lng", String(centro.lng)); p.set("r", String(raggio));
    // gli stessi numeri che vedi sulla matrice
    const d = await api("/counts?" + p.toString());
    const totale = Number(d && d.totale) || 0;
    // da mostrare: solo gli eventi davvero nel raggio, già filtrati come li vedi tu
    mascotEventiVicini = (events || []).filter((e) => {
      if (!e || !e.id) return false;
      if (cat && e.category !== cat) return false;
      if (actFilter && String(e.activity || "") !== actFilter) return false;
      const dd = distKm(centro, eventPos(e));
      return dd !== null && dd <= raggio;
    }).slice(0, 10);
    mascotViciniQuando = Date.now();
    mascotViciniStato = totale ? "si" : "no";
    return totale;
  } catch {
    mascotViciniQuando = Date.now();
    mascotViciniStato = "?";
    return null;
  }
}

// v705: frasi brevi e chiare, mai due volte di fila neanche riaprendo l'app
const MASCOT_GIRO = {
  uno: [
    "C'è un evento qui vicino. Vuoi vederlo?",
    "Ho trovato un evento qui vicino. Lo apriamo?",
    "Un evento qui vicino, ti va di dare un'occhiata?",
  ],
  molti: [
    "Ci sono {n} eventi qui vicino. Vuoi vederli?",
    "Ho trovato {n} eventi qui vicino. Te li mostro?",
    "{n} eventi qui vicino, dai un'occhiata?",
  ],
  filtro: [
    "Con questo filtro non esce niente. Toglielo e guarda tutta la zona.",
    "Il filtro che hai acceso nasconde tutto. Prova a toglierlo.",
  ],
  vuoto: [
    "Qui non ci sono eventi, per ora. Vuoi crearne uno tu?",
    "Nessun evento qui intorno adesso. Ti va di crearne uno?",
    "Ancora niente in programma qui. Lo creiamo insieme?",
  ],
  pos: [
    "Non so dove sei, attiva la posizione e ti dico cosa c'è intorno.",
    "Accendi la posizione e ti dico cosa c'è qui vicino.",
    "Mi serve la tua posizione per dirti cosa c'è qui intorno.",
  ],
};

function mascotScegliFrase(tipo) {
  const lista = MASCOT_GIRO[tipo] || [""];
  let ultima = "";
  try { ultima = localStorage.getItem("fuori.mascotUltima") || ""; } catch {}
  const scelte = lista.filter((x) => x !== ultima);
  const frase = scelte[Math.floor(Math.random() * scelte.length)] || lista[0];
  try { localStorage.setItem("fuori.mascotUltima", frase); } catch {}
  return frase;
}

function mascotteFrase(n) {
  // "?" vuol dire che non lo so: non invento, dico che mi serve la posizione
  if (n === null) return mascotScegliFrase("pos");
  if (n > 0) return mascotScegliFrase(n === 1 ? "uno" : "molti").replace("{n}", String(n));
  // con un filtro acceso il vuoto può essere del filtro, non della zona
  if (cat || actFilter) return mascotScegliFrase("filtro");
  return mascotScegliFrase("vuoto");
}

async function mascotteAvvia() {
  const b = $("#mascotBubble");
  if (!b || mascotTimer) return;
  if (mascotConteggio() >= 3) return;
  if (sessionStorage.getItem("fuori.mascotShown")) return;
  const n = await mascotteCerca();
  const tx = $("#mascotTxt");
  if (tx) tx.textContent = mascotteFrase(n);
  b.dataset.esito = n === null ? "" : n > 0 ? "vicini" : "nulla";
  // 3 secondi dopo l'apertura, non subito e non dopo un anno
  mascotTimer = setTimeout(() => { mascotTimer = 0; mascotteMostra(b); }, 3000);
}

