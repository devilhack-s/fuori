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

// v676: la mascotte si prende col dito e si posa dove vuoi; resta li' anche dopo
function mascotteTrascina() {
  const el = $("#aiBtn");
  if (!el || el.dataset.trascina === "1") return;
  el.dataset.trascina = "1";
  const CHIAVE = "fuori.mascotPos";
  let inizio = null, spostata = false, appena = false;
  const metti = (x, y) => {
    const w = el.offsetWidth || 56, h = el.offsetHeight || 56;
    const cx = Math.min(Math.max(6, x), Math.max(6, innerWidth - w - 6));
    const cy = Math.min(Math.max(6, y), Math.max(6, innerHeight - h - 6));
    el.style.left = cx + "px";
    el.style.top = cy + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
  };
  const bolla = () => {
    const b = $("#mascotBubble");
    if (!b || !el.style.top) return;
    const yTop = parseFloat(el.style.top) || 0;
    // la bolla si mette sopra la mascotte, senza uscire dallo schermo
    b.style.left = "auto";
    b.style.right = "14px";
    b.style.bottom = Math.min(Math.max(96, innerHeight - yTop + 8), innerHeight - 96) + "px";
  };
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE) || "null");
    if (p && typeof p.x === "number") { metti(p.x, p.y); bolla(); }
  } catch {}
  addEventListener("resize", () => {
    if (!el.style.left) return;
    metti(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
    bolla();
  });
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
    if (!spostata) { spostata = true; try { el.setPointerCapture(e.pointerId); } catch {} }
    metti(inizio.x + dx, inizio.y + dy);
  });
  const fine = () => {
    if (!inizio) return;
    inizio = null;
    el.classList.remove("in-mano");
    if (!spostata) return;
    appena = true;
    setTimeout(() => { appena = false; }, 350);
    try { localStorage.setItem(CHIAVE, JSON.stringify({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) })); } catch {}
    el.classList.add("posata");
    setTimeout(() => el.classList.remove("posata"), 380);
    bolla();
  };
  el.addEventListener("pointerup", fine);
  el.addEventListener("pointercancel", fine);
  // trascinarla non deve aprire la chat: dopo uno spostamento il tocco e' ignorato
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
  if (mascotConteggio() >= 3) return;
  // un solo avviso per apertura dell'app: il refresh della pagina non ne manda un altro
  try { if (sessionStorage.getItem("fuori.mascotShown")) return; sessionStorage.setItem("fuori.mascotShown", "1"); } catch {}
  try { localStorage.setItem("fuori.mascotCount", moodDayKey() + ":" + (mascotConteggio() + 1)); } catch {}
  mascotteUmore("chat");
  b.hidden = false;
  mfBollaDove();
}

// v631b: la mascotte prima guarda cosa c'è vicino a te, poi parla: niente frasi a caso
let mascotEventiVicini = [];
// v667: se non ha guardato la mappa non può dire "c'è qualcosa qui vicino".
// "si" = ci sono eventi (visti ora), "no" = non ce ne sono, "?" = non lo so.
let mascotViciniQuando = 0;
let mascotViciniStato = "?";

function mascotteRispondi(si) {
  nascondiMascotte();
  if (!si) return;
  openAi();
  if (mascotEventiVicini.length) {
    const n = mascotEventiVicini.length;
    aiBubble(n === 1 ? "Ecco l'evento vicino a te:" : `Ecco i ${n} eventi vicino a te:`, "bot", mascotEventiVicini);
  } else {
    aiBubble("Qui intorno non c'è ancora niente in programma. Se ti va possiamo inventarlo: un aperitivo, una camminata, una partita a carte. Dimmi che aria ti va e ti aiuto a crearlo.", "bot");
  }
}

async function mascotteCerca() {
  mascotteUmore("pensa");
  mascotEventiVicini = [];
  const pos = myPos || lastPos();
  if (!pos) return null;
  try {
    const data = await api(`/map?device=${encodeURIComponent(device)}&lat=${pos.lat}&lng=${pos.lng}&r=10`);
    mascotEventiVicini = (data.events || []).filter((e) => e.distance <= 10000);
    mascotViciniQuando = Date.now();
    mascotViciniStato = mascotEventiVicini.length ? "si" : "no";
    return mascotEventiVicini.length;
  } catch {
    mascotViciniQuando = Date.now();
    mascotViciniStato = "?";
    return null;
  }
}

function mascotteFrase(n) {
  if (n === null) return mascotteOra();
  if (n > 0) return `Ci sono ${n === 1 ? "un evento" : n + " eventi"} a meno di 10 km da te. Vuoi che te li mostri?`;
  // niente bugie: qui non c'è nulla, quindi propone cose da fare o da creare
  return "Qui intorno non c'è ancora niente in programma. Ti va un caffè, una camminata o una partita a carte con qualcuno della zona? Puoi crearlo tu in un minuto.";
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

