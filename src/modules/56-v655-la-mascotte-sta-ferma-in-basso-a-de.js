/* ---------- v655: la mascotte sta ferma in basso a destra ----------
   Il JS le dice solo dove parcheggiarsi (--mx/--my): all'avvio e quando apri
   o chiudi la chat. Per il resto non si muove piu' mentre navighi l'app. */
let mfX = 0;
let mfY = 0;
let mfBollaT = 0;
let mfPosaT = 0;
let mfIdleT = 0;
let mfIdleGiri = 0;
let mfPronto = false;
const mfHintVisti = new Set();

// una frase di contesto per i pannelli che si aprono davvero spesso
const MF_HINT = {
  create: "Qui decidi tu, nome, giorno e posto. Ci vuole un minuto.",
  assistant: "Scrivimi che serata ti va e ti cerco qualcosa io.",
  mapSheet: "Sposta la mappa, gli eventi vicini si accendono da soli.",
  fav: "Qui resta quello che hai messo da parte, senza fretta.",
  register: "Bastano due dati e sei dentro, poi crei anche i tuoi eventi.",
};

/* v667: le frasi dipendono da quello che la mascotte ha verificato davvero.
   Prima erano fisse e dicevano "c'è qualcosa qui vicino" anche quando non
   c'era niente. Adesso: "si" solo con eventi trovati ora, "no" con consigli
   su cosa fare o creare, "?" senza affermare nulla. Mai due volte di fila. */
// Frasi corte: la bolla sta accanto alla mascotte, non deve diventare un muro
// di testo. Dicono solo quello che la mascotte ha verificato davvero.
const MF_IDLE_PIENO = [
  "C'è qualcosa nella zona. Te lo mostro?",
  "Ho guardato la zona, c'è qualcosa. Lo apriamo?",
  "Ci sono eventi in zona. Vuoi vederli?",
];

const MF_IDLE_VUOTO = [
  "Qui non ci sono eventi, per ora. Ne vuoi creare uno tu?",
  "Nessun evento qui intorno adesso. Ti va di inventarne uno?",
  "Ancora niente in programma qui. Possiamo rimediare, crealo tu.",
];

const MF_IDLE_NOTO = [
  "Non so dove sei. Attiva la posizione e ti dico cosa c'è.",
  "Mi serve la tua posizione per dirti cosa c'è qui intorno.",
  "Accendi la posizione, così ti dico cosa c'è qui vicino.",
];

let mfIdleUltima = "";
try { mfIdleUltima = localStorage.getItem("fuori.mascotIdleUltima") || ""; } catch {}

function mfIdleFrase(stato) {
  const fonte = stato === "si" ? MF_IDLE_PIENO : stato === "no" ? MF_IDLE_VUOTO : MF_IDLE_NOTO;
  // v705: mai la stessa frase due volte di fila, neanche chiudendo e riaprendo l'app
  const scelte = fonte.filter((x) => x !== mfIdleUltima);
  const frase = scelte[Math.floor(Math.random() * scelte.length)] || fonte[0];
  mfIdleUltima = frase;
  try { localStorage.setItem("fuori.mascotIdleUltima", frase); } catch {}
  return frase;
}

// riguarda la mappa solo se l'ultimo controllo è vecchio: niente richieste a raffica
async function mascotViciniFresco(maxEtaMs) {
  if (Date.now() - mascotViciniQuando < (maxEtaMs || 90000)) return mascotViciniStato;
  await mascotteCerca();
  return mascotViciniStato;
}

function mfLato() {
  const b = $("#aiBtn");
  return (b && b.offsetWidth) || 54;
}

function mfVai(x, y) {
  const b = $("#aiBtn");
  if (!b) return;
  const lato = mfLato();
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  mfX = Math.max(2, Math.min(vw - lato - 2, Math.round(x)));
  mfY = Math.max(2, Math.min(vh - lato - 2, Math.round(y)));
  b.classList.add("mf-mobile");
  // la prima volta la mettiamo li' senza farla sfrecciare da un angolo all'altro
  if (!mfPronto) {
    mfPronto = true;
    b.style.transition = "none";
    setTimeout(() => { b.style.transition = ""; }, 160);
  }
  b.style.setProperty("--mx", mfX + "px");
  b.style.setProperty("--my", mfY + "px");
  mfBollaDove();
}

// la bolla sta attaccata alla mascotte: sopra se c'è posto, altrimenti sotto.
// La misura la prendo DOPO averla resa visibile: prima l'altezza era 0 e la
// bolla finiva a metà schermo, lontana dalla mascotte. La coda (CSS) guarda
// il lato giusto, così si vede che il messaggio è suo.
function mfBollaDove() {
  const b = $("#mascotBubble");
  const btn = $("#aiBtn");
  if (!b || !btn || b.hidden) return;
  // con un pannello aperto la bolla coprirebbe i pulsanti (Partecipo, Salva…):
  // la mascotte resta lì, il messaggio no
  if (document.querySelector(".sheet:not([hidden])")) { b.hidden = true; return; }
  const r = btn.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const vw = window.innerWidth || 360;
  const vh = window.innerHeight || 640;
  b.classList.add("mb-mobile");
  b.style.maxWidth = Math.min(280, Math.round(vw * 0.72)) + "px";
  // larghezza e altezza vere, con il testo già andato a capo
  const br = b.getBoundingClientRect();
  const larg = Math.max(120, Math.min(vw - 16, Math.round(br.width) || Math.min(280, Math.round(vw * 0.72))));
  const alt = Math.round(br.height) || b.offsetHeight || 74;
  const gap = 10;
  let lato = "sopra";
  let by = r.top - alt - gap;
  if (by < 8) { lato = "sotto"; by = r.bottom + gap; }
  if (by + alt > vh - 8) {
    // non ci sta né sopra né sotto: resto dalla parte della mascotte
    lato = r.top > vh / 2 ? "sopra" : "sotto";
    by = lato === "sopra" ? Math.max(8, r.top - alt - gap) : Math.min(vh - alt - 8, r.bottom + gap);
  }
  let bx = r.right - larg;
  bx = Math.max(8, Math.min(vw - larg - 8, bx));
  by = Math.max(8, Math.min(vh - alt - 8, by));
  b.dataset.lato = lato;
  b.style.setProperty("--bx", Math.round(bx) + "px");
  b.style.setProperty("--by", Math.round(by) + "px");
}

// ricalcolo a ogni scorrimento o rotazione: la bolla non si stacca mai
let mfBollaRAF = 0;
function mfBollaSegui() {
  if (mfBollaRAF) return;
  mfBollaRAF = requestAnimationFrame(() => {
    mfBollaRAF = 0;
    mfBollaDove();
  });
}

function chiudiBolla() {
  const b = $("#mascotBubble");
  if (b) b.hidden = true;
  if (mfBollaT) { clearTimeout(mfBollaT); mfBollaT = 0; }
  if (mfPosaT) { clearTimeout(mfPosaT); mfPosaT = 0; }
  mascotteUmore("");
}

// parla in bolla; con "tieniPosa" non le cambia l'espressione (sollievo, ecc.)
function mfDici(testo, ms, tipo, tieniPosa) {
  const b = $("#mascotBubble");
  const tx = $("#mascotTxt");
  if (!b || !tx || !testo) return;
  tx.textContent = testo;
  b.dataset.esito = "";
  b.classList.toggle("mb-info", tipo === "info");
  // solo la prima domanda ha Sì/No: gli avvisi non si "rispondono"
  b.classList.remove("mb-chiedi");
  b.hidden = false;
  mfBollaDove();
  requestAnimationFrame(mfBollaDove);
  if (!tieniPosa) mascotteUmore("chat");
  if (mfBollaT) clearTimeout(mfBollaT);
  mfBollaT = setTimeout(() => { mfBollaT = 0; chiudiBolla(); }, ms || 5200);
}

function mfDentro(id) {
  const el = document.getElementById(id);
  if (!el || el.hidden) return null;
  const box = el.querySelector(".sheet-in") || el;
  const r = box.getBoundingClientRect();
  if (!r || (!r.width && !r.height)) return null;
  return r;
}

function mfBaseBasso() {
  const vh = window.innerHeight || 640;
  const dock = document.getElementById("dock") || document.querySelector(".dock");
  const dr = dock ? dock.getBoundingClientRect() : null;
  return dr && dr.top > 0 && dr.top < vh ? dr.top : vh - 96;
}

/* v655: la mascotte non gira piu' per l'app.
   Sta ferma in basso a destra; si sposta solo quando la tocchi e si apre
   la chat, e allora si affaccia sul bordo del pannello finche' lo chiudi. */
function mascotteSegui() {
  const btn = $("#aiBtn");
  if (!btn) return;
  btn.classList.add("mf-mobile");
  // se l'hai posata tu, resta dove l'hai messa: non torna al suo angolo
  if (btn.dataset.posata === "1") {
    mfVai(Number(btn.dataset.mx) || 0, Number(btn.dataset.my) || 0);
    return;
  }
  const lato = mfLato();
  const vw = window.innerWidth || 360;
  const sopra = strati[strati.length - 1];
  const r = sopra === "assistant" ? mfDentro(sopra) : null;
  const x = vw - lato - 12;
  const y = r ? Math.max(6, r.top - lato - 8) : Math.max(6, mfBaseBasso() - lato - 12);
  mfVai(x, y);
}

function mfRidimensiona() {
  mascotteSegui();
}

// se resti fermo dentro l'app, ogni tanto butta li' una frase
function mfSveglia() {
  if (mfIdleT) clearTimeout(mfIdleT);
  mfIdleT = setTimeout(mfIdle, 30000);
}

async function mfIdle() {
  mfIdleT = 0;
  mfSveglia();
  if (mascotChiusaOra || mfIdleGiri >= 3) return;
  if (document.hidden) return;
  const b = $("#mascotBubble");
  if (b && !b.hidden) return;
  const a = document.activeElement;
  if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
  if (strati.indexOf("assistant") >= 0) return;
  mfIdleGiri++;
  // prima guarda, poi parla: se non ha potuto verificare non afferma niente
  const stato = await mascotViciniFresco(90000);
  const b2 = $("#mascotBubble");
  if (mascotChiusaOra || document.hidden || (b2 && !b2.hidden)) return;
  const frase = mfIdleFrase(stato);
  if (frase) mfDici(frase, 8000, "info");
}

function mfHint(id) {
  const testo = MF_HINT[id];
  if (!testo || mfHintVisti.has(id) || mascotChiusaOra) return;
  mfHintVisti.add(id);
  setTimeout(() => {
    if (mascotChiusaOra || document.hidden) return;
    const b = $("#mascotBubble");
    // il primo avviso (quello con Sì/No) ha la precedenza
    if (b && !b.hidden && !b.classList.contains("mb-info")) return;
    mfDici(testo, 6500, "info");
  }, 900);
}

function mfAvvia() {
  mascotteSegui();
  document.addEventListener("pointerdown", mfSveglia, { passive: true });
  document.addEventListener("keydown", mfSveglia);
  document.addEventListener("wheel", mfSveglia, { passive: true });
  window.addEventListener("resize", mfRidimensiona);
  window.addEventListener("orientationchange", mfRidimensiona);
  // se la pagina scorre o la tastiera cambia l'altezza, la bolla segue
  window.addEventListener("scroll", mfBollaSegui, { passive: true });
  window.addEventListener("resize", mfBollaSegui);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", mfBollaSegui);
    window.visualViewport.addEventListener("scroll", mfBollaSegui);
  }
  mfSveglia();
}

