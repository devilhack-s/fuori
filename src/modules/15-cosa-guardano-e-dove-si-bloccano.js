/* ---------- cosa guardano e dove si bloccano ---------- */
function consensoOk() {
  return localStorage.getItem(K.consent) === "all";
}

let lastView = "";
let regOpenedAt = 0;
const vuoteViste = new Set();
// i nomi delle schermate, in italiano: così le statistiche si leggono da sole
const SCHERMATE = {
  home: "home", detail: "evento", register: "registrazione", profile: "profilo",
  stats: "statistiche", quick: "tre domande", gloss: "spiegazioni", feedback: "consigli",
  privacy: "privacy", map: "mappa", chat: "chat", settings: "impostazioni",
};

// la fascia d'età, scritta come la direbbe una persona
function ageLabel(ev) {
  const lo = Number(ev?.ageMin) || 0, hi = Number(ev?.ageMax) || 0;
  if (!lo && !hi) return "";
  if (lo && hi) return t("age.range", { a: lo, b: hi });
  if (lo) return t("age.min", { a: lo });
  return t("age.max", { b: hi });
}

// perché un evento ha un limite d'età: spiegato in una riga
function ageWhy(ev) {
  return `Questo evento è per ${ageWho(ev)}. Se l'età scritta nel tuo profilo non rientra, qui non puoi iscriverti: decide chi organizza.`;
}

// come si dice a voce: "chi ha tra i 30 e i 40 anni"
function ageWho(ev) {
  const lo = Number(ev?.ageMin) || 0, hi = Number(ev?.ageMax) || 0;
  if (lo && hi) return t("age.whoRange", { a: lo, b: hi });
  if (lo) return t("age.whoMin", { a: lo });
  if (hi) return t("age.whoMax", { b: hi });
  return t("age.all");
}

const AGE_LO = 18, AGE_HI = 90;

function paintAge() {
  const lo = $("#ageMin"), hi = $("#ageMax"), fill = $("#ageFill"), hint = $("#ageHint");
  if (!lo || !hi) return;
  let a = Number(lo.value), b = Number(hi.value);
  if (a > b - 1) { a = Math.min(a, b - 1); lo.value = String(a); }
  if (b < a + 1) { b = Math.max(b, a + 1); hi.value = String(b); }
  const span = AGE_HI - AGE_LO;
  if (fill) {
    fill.style.left = `${((a - AGE_LO) / span) * 100}%`;
    fill.style.width = `${((b - a) / span) * 100}%`;
  }
  if (hint) {
    const ev = { ageMin: a > AGE_LO ? a : null, ageMax: b < AGE_HI ? b : null };
    // sotto il cursore si leggono sempre i due numeri scelti
    hint.textContent = ev.ageMin || ev.ageMax ? t("age.span", { a, b }) : t("age.all");
  }
}

function resetAge() {
  const lo = $("#ageMin"), hi = $("#ageMax");
  if (!lo || !hi) return;
  lo.value = String(AGE_LO);
  hi.value = String(AGE_HI);
  paintAge();
}

function sendView(name) {
  if (!consensoOk()) return;
  const v = String(SCHERMATE[name] || name || "home").slice(0, 40);
  if (v === lastView) return; // niente doppioni se riapri la stessa cosa
  lastView = v;
  api("/track", {
    method: "POST",
    body: JSON.stringify({
      path: v,
      lang,
      device,
      app: isStandalone() ? 1 : 0,
      // se nell'indirizzo c'è test=1 questa è una mia prova: non entra nei numeri
      prova: new URLSearchParams(location.search).get("test") === "1" ? 1 : 0,
      tz: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })(),
    }),
  }).catch(() => {});
}

function sendFriction(kind, detail) {
  if (!consensoOk()) return;
  api("/friction", { method: "POST", body: JSON.stringify({ kind, detail: String(detail || "").slice(0, 60) }) }).catch(() => {});
}

// tre tocchi di fila sullo stesso punto: qualcosa non risponde come uno si aspetta
let rages = { el: null, n: 0, at: 0 };
document.addEventListener(
  "pointerdown",
  (e) => {
    const el = e.target && e.target.closest ? e.target.closest("button,a,[data-act],[data-idea],[data-chip]") : null;
    if (!el) return;
    const now = Date.now();
    if (rages.el === el && now - rages.at < 1200) rages.n += 1;
    else rages = { el, n: 1, at: now };
    rages.at = now;
    if (rages.n === 3) {
      const lab = el.id || el.dataset.act || el.dataset.idea || el.dataset.chip || (el.textContent || "").trim().slice(0, 24) || el.className;
      sendFriction("tocco_furioso", lab);
      rages.n = 0;
    }
  },
  true
);

/* presenza: dice al server "ci sono", così il contatore online è vero */
let presenceTimer = null;
function startPresence() {
  if (!device || presenceTimer) return;
  const ping = () => {
    if (document.hidden) return;
    api("/presence", { method: "POST", body: JSON.stringify({ device }) }).catch(() => {});
  };
  ping();
  presenceTimer = setInterval(ping, 120 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ping(); });
}

/* quanto tempo resti dentro: apertura, un battito al minuto e chiusura vanno al server.
   Così negli insight si legge il tempo di ogni profilo e la media di tutti. */
let sessioneId = "";
let sessioneTimer = 0;
const modoApp = () => (isStandalone() ? "app" : "browser");

function idSessione() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch {}
  return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function mandaSessione(stato, conBeacon) {
  if (!device || !sessioneId) return;
  const prova = new URLSearchParams(location.search).get("test") === "1" ? 1 : 0;
  const body = JSON.stringify({ device, id: sessioneId, stato, modo: modoApp(), test: prova });
  if (conBeacon) {
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/sessione", new Blob([body], { type: "application/json" }))) return;
    } catch {}
  }
  api("/sessione", { method: "POST", body }).catch(() => {});
}
function apriSessione() {
  if (!device) return;
  sessioneId = idSessione();
  mandaSessione("inizio");
  try { clearInterval(sessioneTimer); } catch {}
  sessioneTimer = setInterval(() => { if (!document.hidden) mandaSessione("battito"); }, 60000);
}
function chiudiSessione() {
  mandaSessione("fine", true);
  sessioneId = "";
  try { clearInterval(sessioneTimer); } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (!device) return;
  if (document.hidden) chiudiSessione();
  else if (!sessioneId) apriSessione();
});
window.addEventListener("pagehide", chiudiSessione);

