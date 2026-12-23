/* FUORI — client. Nessuna dipendenza esterna.
   Il codice vive qui, nei moduli di src/modules: build.sh li unisce in src/app.js
   (che è un file generato) e poi lo minifica. Le modifiche si fanno nei moduli. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const VERSION = "748";
// se arrivi da un link d'invito, il codice resta con te fino all'iscrizione
const inviteFromUrl = (new URLSearchParams(location.search).get("invite") || "").trim();
const LOCALES = { it: "it-IT", en: "en-GB", es: "es-ES", pt: "pt-BR" };
const K = { person: "fuori.person", saved: "fuori.saved", onb: "fuori.onb", consent: "fuori.consent", lang: "fuori.lang", device: "fuori.device", taste: "fuori.taste", seen: "fuori.seen", evitati: "fuori.evitati" };

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let person = load(K.person, null);
let savedIds = load(K.saved, []);
// gusti: quello che apri, salvi e a cui ti iscrivi pesa. Più usi l'app, più si affina.
let taste = load(K.taste, { c: {}, a: {}, n: 0 });
let seenIds = load(K.seen, {});
let onlyForYou = false;
const favCache = {};
let lang = localStorage.getItem(K.lang) || guessLang();
let L = {};
let events = [];
let cursor = null;
let cat = "";
let q = "";
let ideaPick = "";
let loading = false;
let taxonomy = null;
let active = null;
let chatTimer = null;
let chatLast = 0;
let onb = load(K.onb, { goals: [], meet: [], outings: [], interests: [], categories: [], step: 0 });
let deferredPrompt = null;

// com'è il telefono e la rete: su quelli modesti si carica meno roba
const RETE = (() => { try { return navigator.connection || {}; } catch { return {}; } })();
const TELEFONO_LENTO =
  Boolean(RETE.saveData) ||
  /(^|-)2g$|^3g$/.test(String(RETE.effectiveType || "")) ||
  (Number(navigator.deviceMemory) || 4) <= 2;

const device = (() => {
  let d = localStorage.getItem(K.device);
  if (!d) { d = crypto.randomUUID(); localStorage.setItem(K.device, d); }
  return d;
})();

function guessLang() {
  const l = (navigator.language || "it").slice(0, 2).toLowerCase();
  return ["it", "en", "es", "pt"].includes(l) ? l : "en";
}

/* ---------- lingua ---------- */
let langLoaded = null;
function loadLang(l) {
  if (langLoaded === l) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = `/lang/${l}.js?v=${VERSION}`;
    s.onload = () => {
      L = window.LANG_DATA || {};
      langLoaded = l;
      // i testi restano sul telefono: alla prossima apertura si vede subito, senza aspettare la rete
      try { localStorage.setItem("fuori.langData." + l, JSON.stringify(L)); } catch {}
      res();
    };
    s.onerror = () => rej(new Error("lang"));
    document.head.appendChild(s);
  });
}

function t(key, vars) {
  let s = (L && L[key]) || key;
  if (vars) for (const k in vars) s = s.replaceAll("{" + k + "}", vars[k]);
  return s;
}

function applyStatic() {
  document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  for (const el of $$("[data-i]")) {
    const tieni = [...el.querySelectorAll(":scope > .why, :scope > .q-aiuto")];
    el.textContent = t(el.dataset.i);
    for (const k of tieni) el.appendChild(k);
  }
  for (const el of $$("[data-ph]")) el.placeholder = t(el.dataset.ph);
  $("#langLabel").textContent = lang.toUpperCase();
  document.title = lang === "it" ? "FUORI — Cosa ti va di fare oggi?" : "FUORI — " + t("onb.catTitle");
  if (typeof traduci702 === "function") traduci702();
}

async function setLang(l) {
  lang = l;
  localStorage.setItem(K.lang, l);
  await loadLang(l);
  applyStatic();
  renderCats();
  paintWeather();
  paintMood();
  renderList();
  syncMe();
  paintOwner();
  if (active) renderDetail(active);
  if (taxonomy) { renderTaxonomy(); fillActivityOptions(); }
  if (onboardingOpen) renderOnboarding();
  if (chatOpen) renderChat();
  paintFav();
  if (typeof paintMoodSay === "function") paintMoodSay();
  if (typeof clubPaint === "function" && clubDati) clubPaint();
  if (typeof meetPaintCard === "function" && meet.persone && meet.persone.length) meetPaintCard();
  if (typeof paintNotifList === "function") paintNotifList();
  if (typeof paintPushBar === "function") paintPushBar();
  aiHistory = [];
  // renderAi non è mai esistita: qui si rompeva tutto e l'app segnalava un errore
  if (aiOpen) { renderAiMode(); renderVoice(); }
  // ultima passata: anche quello che è stato ridisegnato adesso cambia lingua
  if (typeof traduci702 === "function") traduci702();
}

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const vai = () =>
    fetch("/api" + path, {
      headers: { "content-type": "application/json" },
      ...opts,
    });
  let res;
  try {
    res = await vai();
  } catch {
    // un intoppo di rete non deve diventare un errore per chi guarda: riprovo una volta
    await new Promise((r) => setTimeout(r, 600));
    res = await vai();
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error(data.error || "error");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// l'assistente risponde mentre scrive: le parole compaiono una dopo l'altra
function meteoPerAI() {
  try {
    if (wx && wx.t != null) return { t: Number(wx.t), sky: String(wx.sky || "") };
  } catch {}
  return null;
}

let luogoCache = { k: "", v: "", at: 0 };
// il nome vero del posto dove sono (quartiere o città): lo chiedo al server una volta ogni mezz'ora
async function luogoDiPos() {
  try {
    if (!myPos) return "";
    const k = myPos.lat.toFixed(2) + "," + myPos.lng.toFixed(2);
    if (luogoCache.k === k && Date.now() - luogoCache.at < 30 * 60 * 1000) return luogoCache.v;
    const r = await fetch(`/api/where?lat=${myPos.lat}&lng=${myPos.lng}`).then((x) => (x.ok ? x.json() : null));
    const v = String((r && (r.short || r.town || r.label)) || "").slice(0, 60);
    luogoCache = { k, v, at: Date.now() };
    return v;
  } catch { return ""; }
}

async function contestoAI() {
  const luogo = await luogoDiPos();
  return { meteo: meteoPerAI(), pos: myPos || null, citta: String(cityTerm || "").slice(0, 40), luogo };
}

async function askStreamed(text, history, onDelta) {
  const ctx = await contestoAI();
  const res = await fetch("/api/askstream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, lang, device, history: history.slice(-10), ...ctx }),
  });
  if (!res.ok || !res.body) {
    let data = {};
    try { data = await res.json(); } catch {}
    const err = new Error(data.error || "error");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const sse = (res.headers.get("content-type") || "").includes("event-stream");
  let grezzo = "";
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    grezzo += dec.decode(value, { stream: true });
    if (!sse) {
      out = grezzo;
      if (onDelta) onDelta(aggiustaTestoAI(out));
      continue;
    }
    const righe = grezzo.split("\n");
    grezzo = righe.pop() || "";
    for (const riga of righe) {
      const r = riga.trim();
      if (!r.startsWith("data:")) continue;
      const dato = r.slice(5).trim();
      if (!dato || dato === "[DONE]") continue;
      let j = null;
      try { j = JSON.parse(dato); } catch { continue; }
      const pezzo = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("");
      if (!pezzo) continue;
      out += pezzo;
      if (onDelta) onDelta(aggiustaTestoAI(out));
    }
  }
  // se si è fermata troppo presto (a volte capita), chiedo la risposta intera
  const testo = out.trim();
  // "completa" vuol dire che finisce come una frase: se è stata tagliata a metà la riprendo intera
  if (testo.length >= 12) return testo;
  try {
    const intera = await api("/ask", {
      method: "POST",
      body: JSON.stringify({ text, lang, device, history: history.slice(-10), ...ctx }),
    });
    if (intera.answer && intera.answer.length > testo.length) {
      if (onDelta) onDelta(intera.answer);
      return intera.answer;
    }
  } catch {}
  return testo;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// la spunta blu: una sola forma in tutta l'app
const vcheck = (on) => (on ? '<span class="vcheck" title="Utente verificato">✓</span>' : "");
// un solo cuore per tutta l'app: stessa forma, stessa misura, mai schiacciato
const heartIcon = (pieno) => `<svg class="ic-heart" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.6C9.1 18.6 2.8 13.9 2.8 8.9c0-3 2.2-5.1 4.9-5.1 1.8 0 3.5 1 4.3 2.6.8-1.6 2.5-2.6 4.3-2.6 2.7 0 4.9 2.1 4.9 5.1 0 5-6.3 9.7-9.2 11.7z" fill="${pieno ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;

function fmtWhen(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

// la data di un evento, scritta come la direbbe una persona
// "Via Etnea 5" da solo non dice dove: negli elenchi si vede sempre anche la città
function luogoDi(ev) {
  if (!ev) return "";
  if (ev.placeHidden) return t("invite.hidden");
  // online non ha un indirizzo: la città non c'entra
  if (ev.online) return "Online";
  const place = String(ev.place || "").trim();
  const city = String(ev.city || "").trim();
  if (!city) return place;
  if (!place) return city;
  const re = new RegExp(`(^|[^a-zà-ÿ])${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  return re.test(place) ? place : `${place}, ${city}`;
}

function quandoTesto(ev) {
  const t0 = Number(ev.startsAt) || 0;
  if (!t0) return "";
  const fmt = (ms, opts) => new Intl.DateTimeFormat(LOCALES[lang], opts).format(new Date(ms));
  const ora = fmt(t0, { hour: "2-digit", minute: "2-digit" });
  const giornoBreve = (ms) => fmt(ms, { day: "numeric", month: "short" });
  if (ev.weeklyDay !== null && ev.weeklyDay !== undefined) {
    const sett = Array.isArray(ev.weekdays) ? ev.weekdays.filter((g) => g && g.d >= 0) : [];
    let base;
    if (sett.length > 1) {
      // più giorni a settimana, ognuno con la sua ora
      base = sett
        .map((g) => fmtProxGiorno(g.d) + (g.t ? " " + g.t : ""))
        .join(" · ");
      base = t("when.ogni2", { g: base });
    } else {
      // la prossima volta vera, non solo il giorno della settimana:
      // così si capisce perché un evento settimanale sta in quel posto della lista
      const prossima = prossimaVolta(ev);
      base = t("when.ogniData", {
        d: fmt(prossima, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
      });
    }
    if (ev.repeatUntil) return base + " · " + t("when.fino", { d: giornoBreve(ev.repeatUntil) });
    return base;
  }
  const giorni = Array.isArray(ev.days) ? ev.days.filter((n) => Number(n) > 0) : [];
  const oreUguali = giorni.every((g) => fmt(g, { hour: "2-digit", minute: "2-digit" }) === ora);
  if (giorni.length > 2) {
    if (!oreUguali) return giorni.map((g) => giornoBreve(g) + " " + fmt(g, { hour: "2-digit", minute: "2-digit" })).join(" · ");
    return giorni.map(giornoBreve).join(" · ") + " · " + ora;
  }
  if (giorni.length === 2) {
    if (!oreUguali) return giorni.map((g) => giornoBreve(g) + " " + fmt(g, { hour: "2-digit", minute: "2-digit" })).join(" · ");
    return t("when.dal", { a: giornoBreve(giorni[0]), b: giornoBreve(giorni[1]) }) + " · " + ora;
  }
  if (ev.endsAt && Number(ev.endsAt) > t0 + 3600e3) {
    return t("when.dal", { a: giornoBreve(t0), b: giornoBreve(ev.endsAt) }) + " · " + ora;
  }
  return fmtWhen(t0);
}

// Quando torna davvero un evento: per quelli settimanali non conta la prima
// data salvata, ma la prossima volta che si svolge. Serve per ordinarli bene.
function prossimaVolta(ev) {
  const base = Number(ev?.startsAt) || 0;
  if (!base) return 0;
  const now = Date.now();
  if (ev.weeklyDay !== null && ev.weeklyDay !== undefined) {
    const regole = Array.isArray(ev.weekdays) && ev.weekdays.length
      ? ev.weekdays.filter((g) => g && Number.isInteger(Number(g.d)))
      : [{ d: Number(ev.weeklyDay), t: "" }];
    const dataBase = new Date(base);
    let migliore = Infinity;
    for (const g of regole) {
      const d = Number(g.d);
      if (!Number.isInteger(d) || d < 0 || d > 6) continue;
      const orario = /^(\d{1,2}):(\d{2})$/.exec(String(g.t || ""));
      const hh = orario ? Number(orario[1]) : dataBase.getHours();
      const mm = orario ? Number(orario[2]) : dataBase.getMinutes();
      const cand = new Date(now);
      cand.setHours(hh, mm, 0, 0);
      cand.setDate(cand.getDate() + ((d - cand.getDay() + 7) % 7));
      if (cand.getTime() <= now) cand.setDate(cand.getDate() + 7);
      if (ev.repeatUntil && cand.getTime() > Number(ev.repeatUntil)) continue;
      if (cand.getTime() < migliore) migliore = cand.getTime();
    }
    return Number.isFinite(migliore) ? migliore : base;
  }
  const giorni = Array.isArray(ev.days) ? ev.days.map(Number).filter((n) => n > 0).sort((a, b) => a - b) : [];
  if (giorni.length) {
    // un evento lungo è ancora in corso: resta davanti a quelli che devono iniziare
    if (ev.endsAt && Number(ev.endsAt) >= now && base <= now) return base;
    const prossimo = giorni.find((n) => n >= now - 60 * 60 * 1000);
    if (prossimo) return prossimo;
  }
  return base;
}

// nome breve del giorno della settimana (0 = domenica)
function fmtProxGiorno(d) {
  const base = new Date(2024, 0, 7); // una domenica
  base.setDate(base.getDate() + Number(d));
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short" }).format(base);
}

function until(ms) {
  const diff = ms - Date.now();
  if (diff <= 0) return null;
  const h = diff / 36e5;
  if (h >= 24) return t("unit.d", { n: Math.floor(h / 24) });
  if (h >= 1) return t("unit.h", { n: Math.round(h) });
  return t("unit.m", { n: Math.max(1, Math.round(diff / 6e4)) });
}

function catName(id) {
  const c = taxonomy?.categories.find((x) => x.id === id);
  return c ? c[lang] || c.it : id;
}

function actName(a) { return a[lang] || a.it; }

/* ---------- avvisi ---------- */
// Tutti gli avvisi restano lo stesso tempo. Se ne arrivano due insieme,
// il secondo aspetta il suo turno invece di sparire dopo un istante.
let toastTimer;
let toastDentro = false;
const toastCoda = [];
function toast(msg, kind) {
  if (!msg) return;
  toastCoda.push({ msg, kind });
  if (toastCoda.length > 4) toastCoda.shift();
  if (!toastDentro) mostraToast();
}
function mostraToast() {
  const el = $("#toast");
  if (!el) { toastDentro = false; toastCoda.length = 0; return; }
  const prossimo = toastCoda.shift();
  if (!prossimo) {
    toastDentro = false;
    el.hidden = true;
    el.classList.remove("err");
    el.onclick = null;
    return;
  }
  toastDentro = true;
  const bad = prossimo.kind === "err";
  el.textContent = prossimo.msg;
  el.hidden = false;
  el.classList.toggle("err", bad);
  if (bad) el.setAttribute("role", "alert");
  else el.removeAttribute("role");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(chiudiToast, 3500);
  el.onclick = chiudiToast;
}
function chiudiToast() {
  clearTimeout(toastTimer);
  const el = $("#toast");
  if (el) {
    el.hidden = true;
    el.classList.remove("err");
    el.onclick = null;
  }
  if (toastCoda.length) mostraToast();
  else toastDentro = false;
}

// gli avvisi di errore: rossi, grandi e lunghi
function toastErr(msg) {
  toast(msg, "err");
}

/* ---------- campi: occhio sulla password, altezza che segue il testo ---------- */
function tuneFields(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.dataset.eye) return;
    inp.dataset.eye = "1";
    const wrap = document.createElement("span");
    wrap.className = "eye-wrap";
    if (inp.parentNode) {
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
    } else return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "eye";
    btn.setAttribute("aria-label", t("login.showPass"));
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 12S6 5.6 12 5.6 21.8 12 21.8 12 18 18.4 12 18.4 2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
    btn.onclick = () => {
      const hidden = inp.type === "password";
      inp.type = hidden ? "text" : "password";
      btn.classList.toggle("on", hidden);
      btn.setAttribute("aria-label", hidden ? t("login.hidePass") : t("login.showPass"));
    };
    wrap.appendChild(btn);
  });
  scope.querySelectorAll("textarea").forEach((ta) => {
    if (ta.dataset.grow) return;
    ta.dataset.grow = "1";
    const fit = () => {
      if (!ta.offsetParent) return;
      ta.style.height = "auto";
      // nel modulo "Crea evento" i campi di testo sono più bassi, per tenere tutto compatto
      const inCrea = ta.closest("#create");
      const min = inCrea ? (ta.name === "short" ? 64 : 84) : 132;
      const max = inCrea ? 160 : 460;
      ta.style.height = Math.max(min, Math.min(max, ta.scrollHeight + 4)) + "px";
    };
    ta.addEventListener("input", fit);
    fit();
    setTimeout(fit, 60);
  });
}

/* ---------- pannelli ---------- */
const openSheets = new Set();
// i pannelli aperti, dal più in basso al più in alto: "indietro" chiude sempre l'ultimo
let strati = [];
let segnaleStoria = false;   // nella storia c'è un segnale pronto per il tasto indietro
let ignoraIndietro = 0;      // quando tolgo io il segnale, il ritorno non deve chiudere altro

/* ---------- dove eri rimasto ---------- */
// aggiornare la pagina non deve riportarti alla home né chiudere quello che stavi guardando
const K_STATO = "fuori.stato";
const PANNELLI_RIPRESA = new Set(["detail", "chat", "pastDetail", "profile", "fav"]);
let statoUI = { v: "home", s: [], at: 0 };
try {
  const x = JSON.parse(localStorage.getItem(K_STATO) || "null");
  if (x && typeof x.v === "string" && Array.isArray(x.s)) statoUI = { v: x.v, s: x.s, at: Number(x.at) || 0 };
} catch {}
function salvaStato() {
  statoUI.at = Date.now();
  try { localStorage.setItem(K_STATO, JSON.stringify(statoUI)); } catch {}
}
function ricordaPannello(id, dati) {
  if (!PANNELLI_RIPRESA.has(id)) return;
  statoUI.s = statoUI.s.filter((x) => x.id !== id).concat(Object.assign({ id }, dati || {}));
  salvaStato();
}
function scordaPannello(id) {
  const prima = statoUI.s.length;
  statoUI.s = statoUI.s.filter((x) => x.id !== id);
  if (statoUI.s.length !== prima) salvaStato();
}

// v705: una schermata = una voce nella storia. "Indietro" toglie sempre e solo
// quella in cima: prima una sola voce copriva tutto e si tornava alla home.
let storiaPila = [];
function spingiStato(st) {
  try { history.pushState(st, ""); } catch {}
  storiaPila.push(st);
  segnaleStoria = true;
}
function assicuraSegnale() {
  // resta per compatibilità: ora ogni show/vista spinge il suo stato
  if (!strati.length && view === "home") return;
  if (storiaPila.length) return;
  const id = strati[strati.length - 1] || view;
  spingiStato({ fuori: strati.length ? "sheet" : "view", id, v: view, stack: strati.slice() });
}

function show(id) {
  if (id !== "assistant") stopVoce();
  if (id === "register") regOpenedAt = Date.now();
  const el = document.getElementById(id);
  if (!el) return;
  const gia = openSheets.has(id);
  // la finestra appena aperta va davanti alle altre, non dietro
  const casa = el.parentElement || document.body;
  if (casa.lastElementChild !== el) casa.appendChild(el);
  el.hidden = false;
  tuneFields(el);
  sendView(id);
  openSheets.add(id);
  if (!gia) {
    strati = strati.filter((x) => x !== id).concat(id);
    spingiStato({ fuori: "sheet", id, stack: strati.slice() });
  }
  document.body.style.overflow = "hidden";
  document.body.classList.add("has-sheet");
  // v639: la mascotte si affaccia sul pannello appena aperto e dice cosa si fa
  mascotteSegui();
  mfHint(id);
  setTimeout(mascotteSegui, 320);
}
function hide(id, daIndietro) {
  if (id === "assistant" || id === "permFix" || id === "perms") stopVoce();
  if (id === "register" && regOpenedAt && !person) {
    sendFriction("abbandono", "registrazione");
    regOpenedAt = 0;
  }
  const el = document.getElementById(id);
  if (el) el.hidden = true;
  const eraInCima = strati.length > 0 && strati[strati.length - 1] === id;
  openSheets.delete(id);
  strati = strati.filter((x) => x !== id);
  scordaPannello(id);
  // v639: chiuso il pannello torna al suo posto (o su quello sotto)
  mascotteSegui();
  // chiuso col dito: tolgo dalla storia solo la voce di QUESTA schermata
  if (eraInCima && !daIndietro) {
    const st = storiaPila[storiaPila.length - 1];
    if (st && st.fuori === "sheet" && st.id === id) {
      storiaPila.pop();
      ignoraIndietro++;
      try { history.back(); } catch { ignoraIndietro--; }
    }
  }
  if (!strati.length && view === "home") segnaleStoria = false;
  if (!openSheets.size) {
    document.body.style.overflow = "";
    document.body.classList.remove("has-sheet");
  }
  if (id === "chat") stopChat();
  // chiudo un evento aperto dalla chat: torno alla chat, non alla home
  if (id === "detail" && aiRitorno) {
    aiRitorno = false;
    setTimeout(() => { if (!person || true) openAi(); }, 80);
  }
  if (id === "mapSheet") clearInterval(mapTimer);
  if (id === "assistant") {
    if (dialogOn) stopDialog();
    stopVoice();
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch {}
  }
  if (id === "detail") active = null;
  if (id === "crop") {
    cropState = null;
    if (person) setTimeout(() => {
      const torna = typeof cropReturn !== "undefined" && openSheets.has(cropReturn) ? cropReturn : "profile";
      show(torna);
    }, 0);
  }
}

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

/* ---------- tassonomia ---------- */
async function loadTaxonomy() {
  if (taxonomy) return taxonomy;
  const res = await fetch(`/activities.json?v=${VERSION}`);
  taxonomy = await res.json();
  // due voglie in più, senza riscrivere l'elenco delle attività: chi cerca compagnia
  // trova gli incontri, chi cerca coccole trova le serate e le cose romantiche
  const CON_GENTE = /gruppo|community|squadra|club|circolo|volontariato|raccolta|banco|picnic|speed date|cena tra sconosciuti|brunch|tè|giochi|carte|karaoke|coro|teatro|danza|salsa|tango|padel|calcetto|calcio|pallavolo|basket|trekking|escursion|passeggiat|festa|networking|associazione/i;
  const COCCOLE = /\bspa\b|relax|massagg|cena|tramonto|passeggiat|picnic|vino|degustazione|cinema|teatro|concerto|jazz|weekend|coppia|romantic|ballo|salsa|tango|barca|mare|spiaggia|giardino|museo|mostra|colazione|brunch|dolci|cioccolat|fiori|profumo|stella|cielo/i;
  for (const a of taxonomy.activities || []) {
    const m = Array.isArray(a.m) ? a.m : [];
    const nome = `${a.it || ""} ${a.en || ""}`.toLowerCase();
    if ((a.cat === "sociale" || a.cat === "volontariato" || CON_GENTE.test(nome)) && !m.includes("compagnia")) m.push("compagnia");
    if ((a.cat === "serate" || a.cat === "benessere" || COCCOLE.test(nome)) && !m.includes("romanticismo")) m.push("romanticismo");
    a.m = m;
  }
  // le attività scritte dalle persone arrivano dopo: le categorie non aspettano
  dopoAvvio(() => {
    loadExtras()
      .then((n) => { if (n) fillActivityOptions(); })
      .catch(() => {});
  }, 700);
  return taxonomy;
}

// quello che le persone scrivono creando un evento resta in memoria
async function loadExtras() {
  if (!taxonomy) return 0;
  let added = 0;
  try {
    const x = await api("/extras");
    const known = new Set(taxonomy.activities.map((a) => a.it.toLowerCase()));
    for (const a of x.activities || []) {
      const k = String(a.it || "").toLowerCase();
      if (!k || known.has(k)) continue;
      known.add(k);
      const cat = taxonomy.categories.some((c) => c.id === a.cat) ? a.cat : taxonomy.categories[0].id;
      taxonomy.activities.push({ it: a.it, cat, season: "sempre", out: false, extra: true });
      added++;
    }
  } catch {}
  return added;
}

/* ---------- profilo in alto ---------- */
function syncMe() {
  const btn = $("#meBtn");
  if (!btn) return;
  const loginBtn = $("#loginBtn");
  if (loginBtn) loginBtn.hidden = Boolean(person?.firstName);
  if (person?.firstName) {
    btn.classList.toggle("verified", Boolean(person.photo));
    if (person.photo) btn.innerHTML = `<img src="${esc(person.photo)}" alt="">`;
    else btn.textContent = person.firstName[0].toUpperCase();
    btn.setAttribute("aria-label", person.firstName);
  	} else {
    btn.classList.remove("verified");
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c1.3-3.4 4.2-5 7.5-5s6.2 1.6 7.5 5"/></svg>`;
    btn.setAttribute("aria-label", "Profilo");
  }
  renderFlags();
  const flags = $("#flags");
  if (flags) flags.hidden = Boolean(person?.firstName);
  paintHero();
  // gli interessi arrivano col profilo: la griglia si riordina quando ci sono
  renderCats();
}

const LANGS = [
  ["it", "Italiano"],
  ["en", "English"],
  ["es", "Español"],
  ["pt", "Português"],
];

function renderFlags() {
  const box = $("#flags");
  if (!box) return;
  box.innerHTML = LANGS.map(
    ([c, n]) => `<button type="button" data-lang="${c}" class="${c === lang ? "on" : ""}">${esc(n)}</button>`
  ).join("");
}

function openLang() {
  const box = $("#langs");
  if (box) {
    box.innerHTML = LANGS.map(
      ([c, n]) => `<button class="lang-row ${c === lang ? "on" : ""}" type="button" data-lang="${c}">
        <span class="lname">${esc(n)}</span><span class="tick">${c === lang ? "✓" : ""}</span>
      </button>`
    ).join("");
  }
  show("lang");
}

async function refreshMe() {
  if (!person?.email) return;
  try {
    const data = await api("/profile?device=" + encodeURIComponent(device));
    person = { ...person, ...data.person, device };
    save(K.person, person);
    promemoriaVerifica();
    syncMe();
    if (typeof renderProfilePhotos === "function" && $("#profile") && !$("#profile").hidden) renderProfilePhotos();
  paintOwner();
  } catch (err) {
    if (err.status === 404) { person = null; localStorage.removeItem(K.person); syncMe(); }
  }
}

/* ---------- mappa: io, chi c'è intorno, gli eventi ---------- */
const CAT_EMOJI = {
  sport: "🏃", sociale: "👥", cinema: "🎬", musica: "🎵", serate: "🌙", giochi: "🎲",
  creativita: "🎨", natura: "🌿", benessere: "🧘", lingue: "🗣️", tech: "💻",
  animali: "🐾", volontariato: "🤝", viaggi: "🧭",
};

/* icone di categoria stilizzate: tratto elegante, un gradiente per genere */
const CAT_ICON = {
  sport: { g: ["#ff9a3d", "#ff5d3d"], p: `<path d="M3 12.5h4l2.2-5.2 4 10.4 2.2-5.2H21"/>` },
  sociale: { g: ["#5ac8fa", "#2f7bff"], p: `<circle cx="9" cy="8" r="3.4"/><path d="M3.5 19.5c.8-3.2 2.9-4.8 5.5-4.8s4.7 1.6 5.5 4.8"/><circle cx="16.5" cy="8.5" r="2.7"/><path d="M15.5 14.8c2.5.2 4.2 1.7 5 4.7"/>` },
  cinema: { g: ["#e9b8ff", "#c084fc"], p: `<rect x="2.9" y="4.9" width="18.2" height="14.2" rx="3"/><path d="M7.5 4.9v14.2M16.5 4.9v14.2"/><path d="M11 8.7l4.4 3.3-4.4 3.3Z"/>` },
  musica: { g: ["#ff5da2", "#c9184a"], p: `<path d="M9 18.2V6.5l11-2.3V15"/><circle cx="6.8" cy="18.2" r="2.6"/><circle cx="17.8" cy="15" r="2.6"/>` },
  serate: { g: ["#ffd166", "#ff9e2c"], p: `<path d="M20 14.2A8.6 8.6 0 1 1 9.8 3.8a7.2 7.2 0 0 0 10.2 10.4Z"/><path d="M17.5 3.5v3M16 5h3"/>` },
  giochi: { g: ["#4ade80", "#16a34a"], p: `<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="8.8" cy="8.8" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.2" cy="8.8" r="1.25" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="8.8" cy="15.2" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.2" cy="15.2" r="1.25" fill="currentColor" stroke="none"/>` },
  creativita: { g: ["#ff7ad9", "#a855f7"], p: `<path d="M12 3.2 13.9 8.1l4.9 1.9-4.9 1.9L12 16.8l-1.9-4.9L5.2 10l4.9-1.9Z"/><path d="M18.6 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/>` },
  natura: { g: ["#bbf7d0", "#4ade80"], p: `<path d="M5 19.5C5 10.8 11 4.8 20 4.2c0 9-6 15.3-14.5 15.3"/><path d="M5 19.5c2.8-6.4 7-10 12.5-12"/><path d="M14 9.5c1.2 1.2 1.2 3 0 4.2"/>` },
  benessere: { g: ["#e0f2fe", "#7dd3fc"], p: `<path d="M12 19c-4.5-1.8-7-5.2-7.5-9.8 4.3.6 6.7 2.4 7.5 5.4.8-3 3.2-4.8 7.5-5.4-.5 4.6-3 8-7.5 9.8Z"/><path d="M12 19v-4.4"/><circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none"/>` },
  lingue: { g: ["#fbbf24", "#f97316"], p: `<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>` },
  tech: { g: ["#67e8f9", "#6366f1"], p: `<path d="M8 6 3.5 12 8 18M16 6l4.5 6L16 18M13.5 4.5l-3 15"/>` },
  animali: { g: ["#fda4af", "#e11d63"], p: `<ellipse cx="12" cy="15.5" rx="4.6" ry="3.8"/><circle cx="5.6" cy="9.5" r="1.9"/><circle cx="9.6" cy="6.8" r="1.9"/><circle cx="14.4" cy="6.8" r="1.9"/><circle cx="18.4" cy="9.5" r="1.9"/>` },
  volontariato: { g: ["#99f6e4", "#2dd4bf"], p: `<circle cx="12" cy="8.1" r="3"/><path d="M7.6 19.6c.4-3.1 2.1-4.7 4.4-4.7s4 1.6 4.4 4.7"/><circle cx="5" cy="11.4" r="2.2"/><path d="M1.9 18.9c.3-2.5 1.5-3.9 3.1-3.9"/><circle cx="19" cy="11.4" r="2.2"/><path d="M22.1 18.9c-.3-2.5-1.5-3.9-3.1-3.9"/>` },
  viaggi: { g: ["#5eead4", "#0d9488"], p: `<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5 13 13l-4.5 2.5L11 11Z"/>` },
};

let catIconSeq = 0;
function catIcon(id) {
  const d = CAT_ICON[id] || CAT_ICON.natura;
  // id sempre diverso: due icone uguali nella pagina non si rubano il colore
  const gid = "cg-" + String(id || "x").replace(/[^a-z0-9]/gi, "") + "-" + (++catIconSeq);
  return `<svg class="cat-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="url(#${gid})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${d.g[0]}"/><stop offset="1" stop-color="${d.g[1]}"/></linearGradient></defs>${d.p}</svg>`;
}

let lmap = null;
let mapLayer = null;
let mapTimer = null;
let mapRosterId = null;
let mapEvents = [];
let mapShare = localStorage.getItem("fuori.mapShare") === "1";

function mapIcon(cls, html) {
  const size = cls === "mk-me" ? 18 : cls === "mk-event" ? 40 : 22;
  return window.L.divIcon({
    className: "mkraw",
    html: `<div class="mk ${cls}">${html}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function awayText(m) {
  if (!Number.isFinite(m)) return "";
  if (m < 950) return t("map.away", { n: Math.max(20, Math.round(m / 10) * 10) });
  return t("map.awayKm", { n: (m / 1000).toFixed(1).replace(".", ",") });
}

function personPopup(p) {
  const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
  const face = p.photo ? `<img src="${esc(p.photo)}" alt="">` : `<span>${ini}</span>`;
  const meta = [p.age ? String(p.age) : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null]
    .filter(Boolean).join(" · ");
  const kw = (p.keywords || []).map((k) => `<span>${esc(typeof k === "string" ? k : k.it || "")}</span>`).join("");
  return `<div class="map-pop">
    <div style="display:flex;gap:9px;align-items:center">
      <div class="mk mk-person" style="position:static;border-radius:50%;overflow:hidden">${face}</div>
      <div><b>${esc(p.name)}</b><div class="mt" style="color:#8a8a8a;font-size:11.5px">${esc(meta)}</div></div>
    </div>
    ${kw ? `<div class="kw">${kw}</div>` : ""}
    ${p.bio ? `<div>${esc(p.bio.slice(0, 110))}</div>` : ""}
    <div style="color:#8a8a8a;font-size:11px;margin-top:6px">${esc(awayText(p.distance))}</div>
  </div>`;
}

function eventPopup(ev) {
  return `<div class="map-pop">
    <div><b>${esc(ev.title)}</b></div>
    <div style="color:#9a9a9a;font-size:11.5px">${esc(fmtWhen(prossimaVolta(ev)))} · ${esc(luogoDi(ev))}</div>
    <div style="color:#9a9a9a;font-size:11.5px;margin-top:2px">${esc(awayText(ev.distance))} · ${esc(t("detail.capacity", { joined: ev.joined || 0, cap: ev.capacity }))}</div>
    <button class="go go-open" data-open-ev="${esc(ev.id)}">Apri l'evento e partecipa ›</button>
    <button class="go" data-roster="${esc(ev.id)}">${esc(t("map.who"))} ›</button>
    <button class="go" data-dir="${esc(ev.id)}">${esc(t("dir.btn"))} ↗</button>
  </div>`;
}

let mapFitted = false;
// quali eventi far vedere sulla mappa: tutti, solo i preferiti, o quelli scelti a mano
let mapFiltro = (() => {
  const v = localStorage.getItem("fuori.mapFiltro");
  return ["tutti", "preferiti", "scelti", "interessi"].includes(v) ? v : "tutti";
})();
let mapScelti = (() => {
  try { const v = JSON.parse(localStorage.getItem("fuori.mapScelti") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
})();
let mapTuttiEv = [];

// cosa gli piace davvero: dal profilo, o da quello che ha scelto durante la registrazione
function mieiGusti() {
  const dalProfilo = person && Array.isArray(person.interests) ? person.interests : [];
  const scelti = Array.isArray(onb?.interests) ? onb.interests : [];
  const lista = (dalProfilo.length ? dalProfilo : scelti).map((x) => String(x).toLowerCase().trim());
  return [...new Set(lista.filter(Boolean))];
}

// un evento "fa per lui" se l'attività è una delle sue, o se la sua passione si legge nel titolo
function eventoNeiGusti(ev, gusti) {
  const att = String(ev.activity || "").toLowerCase().trim();
  if (att && gusti.includes(att)) return true;
  const testo = `${ev.title || ""} ${ev.activity || ""} ${ev.description || ""}`.toLowerCase();
  return gusti.some((g) => g.length > 2 && testo.includes(g));
}

function eventiSullaMappa(tutti) {
  // un evento senza coordinate non può stare sulla mappa: se lo contassi,
  // direi "4 eventi" e poi non ne disegnerei nessuno
  tutti = tutti.filter((ev) => ev && Number.isFinite(Number(ev.lat)) && Number.isFinite(Number(ev.lng)));
  if (mapFiltro === "preferiti") return tutti.filter((ev) => savedIds.includes(ev.id));
  if (mapFiltro === "scelti") return tutti.filter((ev) => mapScelti.includes(ev.id));
  if (mapFiltro === "interessi") {
    const gusti = mieiGusti();
    if (!gusti.length) return tutti;
    return tutti.filter((ev) => eventoNeiGusti(ev, gusti));
  }
  return tutti;
}

function dipingiFiltro() {
  const box = $("#mapFiltro");
  if (box) box.querySelectorAll("[data-mf]").forEach((b) => b.classList.toggle("on", b.dataset.mf === mapFiltro));
  const conta = $("#mapConta");
  if (conta) {
    const n = eventiSullaMappa(mapTuttiEv).length;
    // con uno solo si parla al singolare: "1 evento", non "1 eventi"
    const quanti = (chiave, uno) => (n === 1 ? t(uno) : t(chiave, { n }));
    conta.textContent =
      mapFiltro === "preferiti"
        ? n ? quanti("map.contaPreferiti", "map.contaPreferitiUno") : t("map.contaNoPreferiti")
        : mapFiltro === "scelti"
          ? n ? t("map.contaScelti", { n }) : t("map.contaNoScelti")
          : mapFiltro === "interessi"
            ? !mieiGusti().length
              ? t("map.noInteressi")
              : n ? quanti("map.contaInteressi", "map.contaInteressiUno") : t("map.contaNoInteressi")
            : n ? quanti("map.contaTutti", "map.contaTuttiUno") : t("map.contaNessuno");
  }
}

function cambiaFiltroMappa(nuovo, taci) {
  mapFiltro = nuovo;
  localStorage.setItem("fuori.mapFiltro", mapFiltro);
  if (mapFiltro === "preferiti" && !savedIds.length && !taci) toast(t("map.noPreferiti"));
  if (mapFiltro === "scelti" && !mapScelti.length && !taci) return void apriSceltaMappa();
  // senza sapere cosa gli piace non posso filtrare niente: glielo chiedo subito
  if (mapFiltro === "interessi" && !mieiGusti().length && !taci) {
    toast(t("map.noInteressi"));
    openInterests();
  }
  dipingiFiltro();
  mapFitted = false;
  refreshMap();
}

async function apriSceltaMappa() {
  show("mapScelta");
  const box = $("#mapSceltaList");
  if (!box) return;
  box.innerHTML = `<p class="muted">Un attimo…</p>`;
  if (!mapTuttiEv.length) await refreshMap();
  const lista = mapTuttiEv.slice().sort((a, b) => prossimaVolta(a) - prossimaVolta(b));
  box.innerHTML = lista.length
    ? lista
        .map(
          (ev) => `<label class="map-scelta-riga"><input type="checkbox" value="${esc(ev.id)}"${
            mapScelti.includes(ev.id) ? " checked" : ""
          }><span class="ms-emoji">${catIcon(ev.category)}</span><span class="ms-txt"><b>${esc(
            ev.title
          )}</b><span>${esc(fmtWhen(prossimaVolta(ev)))} · ${esc(luogoDi(ev))}</span></span></label>`
        )
        .join("")
    : `<p class="muted">Nessun evento in programma adesso.</p>`;
}

function drawMap(base, pos, data) {
  if (!lmap) return;
  if (mapLayer) { mapLayer.clearLayers(); } else { mapLayer = window.L.layerGroup().addTo(lmap); }
  const punti = [];
  if (pos) punti.push([pos.lat, pos.lng]);
  if (pos) {
    window.L.marker([pos.lat, pos.lng], { icon: mapIcon("mk-me", ""), keyboard: false })
      .bindPopup(`<div class="map-pop"><b>${esc(t("map.you"))}</b></div>`)
      .addTo(mapLayer);
  }
  for (const p of data.people || []) {
    const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
    const face = p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<span>${ini}</span>`;
    punti.push([p.lat, p.lng]);
    window.L.marker([p.lat, p.lng], { icon: mapIcon("mk-person", face), keyboard: false })
      .bindPopup(personPopup(p), { maxWidth: 240 })
      .addTo(mapLayer);
  }
  mapTuttiEv = data.events || [];
  const visibili = eventiSullaMappa(mapTuttiEv);
  mapEvents = visibili;
  dipingiFiltro();
  const puntiEventi = [];
  for (const ev of visibili) {
    const emoji = catIcon(ev.category);
    const n = ev.joined || 0;
    puntiEventi.push([Number(ev.lat), Number(ev.lng)]);
    punti.push([Number(ev.lat), Number(ev.lng)]);
    window.L.marker([Number(ev.lat), Number(ev.lng)], { icon: mapIcon("mk-event", `${emoji}${n ? `<span class="n">${n}</span>` : ""}`), keyboard: false })
      .bindPopup(eventPopup(ev), { maxWidth: 260 })
      .on("popupopen", (e) => {
        // il pulsante dentro la bolla apre l'evento vero: dettagli e "Partecipo"
        const el = e.popup.getElement();
        if (!el) return;
        el.querySelectorAll("[data-open-ev]").forEach((b) => {
          b.onclick = () => {
            hide("mapSheet");
            openDetail(b.dataset.openEv);
          };
        });
      })
      .addTo(mapLayer);
  }
  aggiornaTemaMappa();
  // la prima volta li faccio stare tutti dentro lo schermo, anche quelli lontani
  if (!mapFitted) {
    mapFitted = true;
    try {
      // con gli eventi in mappa, la mappa li inquadra tutti: così non dice
      // "4 eventi" lasciandoli fuori dallo schermo
      if (puntiEventi.length) {
        lmap.fitBounds(puntiEventi, { padding: [46, 46], maxZoom: 14, animate: false });
      } else if (pos) {
        lmap.setView([pos.lat, pos.lng], 14, { animate: false });
      } else if (lastPos()) {
        const lp = lastPos();
        lmap.setView([lp.lat, lp.lng], 13, { animate: false });
      } else if (centroEventi()) {
        const c = centroEventi();
        lmap.setView([c.lat, c.lng], 10, { animate: false });
      } else {
        lmap.setView([37.5, 14.0], 7, { animate: false });
      }
    } catch {}
  }
  paintMapScope();
}

let mapWarned = false;

function lastPos() {
  try {
    const p = JSON.parse(localStorage.getItem("fuori.pos") || "null");
    if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Date.now() - Number(p.at || 0) < 7 * 86400e3) return { lat: p.lat, lng: p.lng };
  } catch {}
  return null;
}

// senza GPS la mappa parte dagli eventi che conosci già, non da Roma:
// altrimenti dice "nessun evento" mentre in home ce ne sono quattro
function centroEventi() {
  const punti = (events || []).map((e) => eventPos(e)).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (!punti.length) return null;
  const somma = punti.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: somma.lat / punti.length, lng: somma.lng / punti.length };
}

async function refreshMap({ pos, warn = false } = {}) {
  if (!lmap) return;
  // la mappa segue dove sei DAVVERO: GPS ora, altrimenti ultima posizione
  // salvata, altrimenti la zona degli eventi. Mai Roma per abitudine.
  const here = pos === undefined ? myPos : pos;
  const base = here || lastPos() || centroEventi() || { lat: 37.5, lng: 14.0 };
  if (!here && warn && !mapWarned) { mapWarned = true; toast(t("map.needPos")); }
  // col GPS vale il raggio scelto; senza GPS mostro la zona degli eventi
  const r = here ? (radiusKm || 300) : 300;
  try {
    const data = await api(`/map?device=${encodeURIComponent(device)}&lat=${base.lat}&lng=${base.lng}&r=${r}`);
    drawMap(base, here, data);
  } catch {
    toastErr(t("map.noLib"));
  }
}

async function applyRadius() {
  const range = $("#radiusRange");
  radiusKm = Number(range?.value) || 0;
  localStorage.setItem("fuori.radius", String(radiusKm));
  if (radiusKm > 0 && !myPos) {
    const p = await locate();
    if (!p) {
      toastErr(t("radius.needPos"));
      radiusKm = 0;
      if (range) range.value = "0";
      localStorage.setItem("fuori.radius", "0");
    } else {
      useMyPosition(p, { force: true });
      startGeoWatch();
    }
  }
  updateRadiusLabel();
  // numeri della matrice e lista guardano lo stesso raggio: la mappa resta d'accordo
  contiChiesti = false;
  loadConti();
  renderList();
  if (lmap) refreshMap();
}

let leafletLoading = null;

// la mappa pesa: la scarichiamo solo quando serve davvero
function loadLeaflet() {
  if (window.L) return Promise.resolve(true);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((resolve) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `/vendor/leaflet.css?v=${VERSION}`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `/vendor/leaflet.js?v=${VERSION}`;
    js.onload = () => resolve(true);
    js.onerror = () => { leafletLoading = null; resolve(false); };
    document.head.appendChild(js);
  });
  return leafletLoading;
}

async function openMap() {
  mapFitted = false;
  show("mapSheet");
  const box = $("#mapCanvas");
  if (!window.L) {
    if (box) box.innerHTML = `<p class="muted" style="padding:16px">${esc(t("map.loading"))}</p>`;
    await loadLeaflet();
  }
  if (!window.L) {
    if (box) box.innerHTML = `<p class="muted" style="padding:16px">${esc(t("map.noLib"))}</p>`;
    return;
  }
  const chk = $("#mapShare");
  if (chk) chk.checked = mapShare;
  if (!lmap) {
    if (box) box.innerHTML = "";
    lmap = window.L.map(box, { zoomControl: true, attributionControl: true, preferCanvas: false, minZoom: 2, worldCopyJump: true });
    lmap.on("zoomend", () => paintMapScope());
    aggiornaTemaMappa();
    // la mappa appare subito, poi si sposta su di te appena arriva la posizione
    // si parte dalla tua ultima zona nota, mai dalla Sicilia di default
    const lp = lastPos();
    if (lp) lmap.setView([lp.lat, lp.lng], 13);
    else if (myPos) lmap.setView([myPos.lat, myPos.lng], 13);
    else if (centroEventi()) { const c = centroEventi(); lmap.setView([c.lat, c.lng], 10); }
    else lmap.setView([37.5, 14.0], 7);
  }
  setTimeout(() => { try { lmap.invalidateSize(); } catch {} }, 250);
  // prima disegno gli eventi con quello che so già; il GPS lavora dopo
  await refreshMap();
  locate().then(async (pos) => {
    if (!pos) {
      if (!mapWarned) { mapWarned = true; toast(t("map.needPos")); }
      return;
    }
    useMyPosition(pos, { force: true });
    if (mapShare && person) {
      try { await api("/map/ping", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng, on: true }) }); } catch {}
    }
    if (!$("#mapSheet")?.hidden) await refreshMap({ pos });
    // DOPO il disegno centro su di te, ma solo se non ci sono eventi da mostrare:
    // con gli eventi la mappa resta inquadrata su di loro.
    try {
      if (!$("#mapSheet")?.hidden && !mapEvents.length) {
        lmap.setView([pos.lat, pos.lng], 15, { animate: false });
        mapFitted = true;
        paintMapScope();
      }
    } catch {}
  });
  clearInterval(mapTimer);
  mapTimer = setInterval(() => { if (!$("#mapSheet")?.hidden) refreshMap(); }, 60000);
}

async function toggleMapShare(on) {
  mapShare = Boolean(on);
  localStorage.setItem("fuori.mapShare", mapShare ? "1" : "0");
  if (!mapShare) {
    try { await api("/map/ping", { method: "POST", body: JSON.stringify({ device, on: false }) }); } catch {}
    await refreshMap();
    return;
  }
  if (!person) { toast(t("map.needPos")); openRegister(); return; }
  const pos = await locate();
  if (!pos) { toast(t("map.needPos")); $("#mapShare").checked = false; mapShare = false; localStorage.setItem("fuori.mapShare", "0"); return; }
  try {
    await api("/map/ping", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng, on: true }) });
  } catch { toast(t("map.noLib")); }
  await refreshMap({ pos });
}

function dirOptions(ev) {
  const hasGeo = Number.isFinite(ev.lat) && Number.isFinite(ev.lng);
  const city = ev.city || "Catania";
  // se il posto contiene già la città non la ripeto
  const addr = new RegExp(city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(ev.place)
    ? ev.place
    : `${ev.place}, ${city}`;
  const q = hasGeo ? `${ev.lat},${ev.lng}` : `${addr}, Italia`;
  const enc = encodeURIComponent(q);
  const encAddr = encodeURIComponent(addr);
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const list = [];

  if (ios) {
    list.push({ ic: "🧭", label: t("dir.apple"), url: `https://maps.apple.com/?daddr=${enc}&dirflg=d` });
  }
  list.push({ ic: "📍", label: t("dir.google"), url: `https://www.google.com/maps/dir/?api=1&destination=${enc}&travelmode=driving` });
  list.push({
    ic: "🚗",
    label: t("dir.waze"),
    url: hasGeo
      ? `https://waze.com/ul?ll=${ev.lat}%2C${ev.lng}&navigate=yes&zoom=17`
      : `https://waze.com/ul?q=${encAddr}&navigate=yes`,
  });
  if (android) {
    // geo: fa scegliere al telefono tra le app di mappe installate
    list.push({
      ic: "🗺️",
      label: t("dir.other"),
      url: hasGeo ? `geo:${ev.lat},${ev.lng}?q=${ev.lat},${ev.lng}(${encodeURIComponent(ev.place)})` : `geo:0,0?q=${encAddr}`,
      geo: true,
    });
  }
  return { list, addr };
}

function openDirections(ev) {
  if (!ev) return;
  const { list, addr } = dirOptions(ev);
  const where = $("#dirWhere");
  if (where) {
    const hasCity = new RegExp(String(ev.city || "Catania").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(ev.place);
    where.textContent = hasCity ? ev.place : `${ev.place}, ${ev.city || "Catania"}`;
  }
  const box = $("#dirList");
  if (!box) return;
  box.innerHTML =
    list
      .map(
        (o) =>
          `<a href="${esc(o.url)}"${o.geo ? "" : ' target="_blank" rel="noopener"'}><span class="ic">${o.ic}</span><span>${esc(o.label)}</span></a>`
      )
      .join("") +
    `<button type="button" data-copy="${esc(addr)}"><span class="ic">📋</span><span>${esc(t("dir.copy"))}<span class="sm">${esc(addr)}</span></span></button>`;
  box.querySelectorAll("[data-copy]").forEach((b) => {
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        toast(t("dir.copied"));
      } catch {
        toast(b.dataset.copy);
      }
    };
  });
  show("directions");
}

let rosterPeople = [];

async function openRoster(id) {
  mapRosterId = id;
  $("#rosterTitle").textContent = t("map.rosterTitle");
  $("#rosterSub").textContent = "";
  $("#rosterBody").innerHTML = `<p class="muted">${esc(t("chat.loading"))}</p>`;
  show("roster");
  try {
    const d = await api(`/events/${encodeURIComponent(id)}?device=${encodeURIComponent(device)}`);
    const ev = d.event;
    $("#rosterTitle").textContent = ev.title;
    $("#rosterSub").textContent = `${t("map.rosterSub", { n: ev.joined || 0, cap: ev.capacity })} · ${fmtWhen(prossimaVolta(ev))}`;
    const people = (d.people || []).filter((p) => p.status !== "pending");
    rosterPeople = people;
    $("#rosterBody").innerHTML = people.length
      ? people.map((p, i) => rosterRow(p, i)).join("")
      : `<p class="muted">${esc(t("map.rosterEmpty"))}</p>`;
    $("#rosterBody").querySelectorAll("[data-roster-person]").forEach((b) => {
      b.onclick = () => openPerson(rosterPeople[Number(b.dataset.rosterPerson)]);
    });
  } catch {
    // v702: l'evento non c'è più: lo tolgo dalla mappa, così non ci si torna a sbattere
    mapTuttiEv = (mapTuttiEv || []).filter((x) => x.id !== id);
    if (typeof eventoNonPiu === "function") eventoNonPiu(id);
    $("#rosterSub").textContent = "";
    $("#rosterBody").innerHTML = `<p class="muted">Questo evento non c'è più: l'ho tolto dalla mappa.</p>`;
  }
}

function rosterRow(p, i) {
  const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
  const face = p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<span class="ini">${ini}</span>`;
  const meta = [p.age ? String(p.age) : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null]
    .filter(Boolean).join(" · ");
  const kw = (p.interests || []).slice(0, 3).map((k) => `<span>${esc(typeof k === "string" ? k : k.it || "")}</span>`).join("");
  const line = p.bio || p.done || p.lookingFor || "";
  // ogni riga e' un pulsante: si tocca e si apre la sua scheda
  return `<button class="who" type="button" data-roster-person="${i == null ? 0 : i}">
    ${face}
    <div>
      <div class="nm">${esc(p.name)}${meta ? ` <span class="mt">· ${esc(meta)}</span>` : ""}</div>
      ${kw ? `<div class="kw">${kw}</div>` : ""}
      ${line ? `<div class="mt">${esc(String(line).slice(0, 110))}</div>` : ""}
    </div>
  </button>`;
}

/* ---------- installazione ---------- */
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; paintInstall(); });

// dentro l'app installata il pulsante "Installa" non serve più: sparisce
function isStandalone() {
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      navigator.standalone === true
    );
  } catch {
    return false;
  }
}

function paintInstall() {
  const btn = $("#installBtn");
  const hint = $("#installHint");
  if (!btn) return;
  // il tasto resta sempre: se l'app è già aperta come app, non serve
  const inApp = isStandalone();
  btn.hidden = inApp;
  if (hint) {
    hint.hidden = inApp;
  }
  const share = $("#shareBtn");
  if (share) share.className = inApp ? "btn primary" : "btn ghost";
}

window.addEventListener("appinstalled", () => {
  localStorage.setItem("fuori.installed", "1");
  paintInstall();
});

// il link da mandare agli amici: corto e pulito, porta alla pagina di invito
const SHARE_LINK = "https://fuori.fuori-catania.workers.dev/";
let chipsShownNames = new Set();

// due nomi che dicono la stessa cosa: "calcio" e "calcetto" non sono due idee
function ideaRoot(name) {
  const k = String(name || "")
    .toLowerCase()
    .trim()
    .replace(/\s+(a\s*5|a\s*7|a\s*11)$/, "")
    .replace(/calcetto|calcio a 5/g, "calcio")
    .replace(/table tennis/g, "ping pong")
    .replace(/\s+/g, " ");
  return k.split(" ")[0] || k;
}

let shareText = "";
let shareTitle = "FUORI";
let shareLink = "";

// la finestra dove scegli dove mandarlo: WhatsApp, Telegram, Facebook, X, Instagram, email, SMS
function apriCondivisione(testo, titolo, link) {
  shareText = String(testo || t("share.text")).replace(/\s*¶\s*/g, "\n\n");
  shareTitle = titolo || "FUORI";
  shareLink = link || SHARE_LINK;
  const p = $("#sharePreview");
  if (p) p.textContent = shareText.length > 190 ? shareText.slice(0, 190).replace(/\s+\S*$/, "") + "…" : shareText;
  show("share");
}

async function condividiCon(app) {
  const u = encodeURIComponent(shareLink);
  const tx = encodeURIComponent(shareText);
  const insieme = encodeURIComponent(shareText + "\n" + shareLink);
  const apri = (url, stessaScheda) => {
    if (stessaScheda) { location.href = url; return; }
    const w = window.open(url, "_blank", "noopener,noreferrer");
    if (!w) location.href = url;
  };
  if (app === "whatsapp") return apri(`https://wa.me/?text=${insieme}`);
  if (app === "telegram") return apri(`https://t.me/share/url?url=${u}&text=${tx}`);
  if (app === "facebook") return apri(`https://www.facebook.com/sharer/sharer.php?u=${u}`);
  if (app === "x") return apri(`https://twitter.com/intent/tweet?text=${tx}&url=${u}`);
  if (app === "mail") return apri(`mailto:?subject=${encodeURIComponent(shareTitle)}&body=${insieme}`, true);
  if (app === "sms") return apri(`sms:?&body=${insieme}`, true);
  if (app === "copia") {
    try { await navigator.clipboard.writeText(shareText + " " + shareLink); toast(t("share.copied")); }
    catch { toast(shareLink); }
    return;
  }
  // Instagram (e le altre app del telefono): passa dal foglio di sistema
  if (navigator.share) {
    try { await navigator.share({ title: shareTitle, text: shareText, url: shareLink }); }
    catch (err) { if (err && err.name !== "AbortError") condividiCon("copia"); }
    return;
  }
  condividiCon("copia");
}

async function onShare() {
  apriCondivisione(t("share.text"), "FUORI");
}

// i tre tocchi, spiegati uno per uno: servono quando Chrome non ci lascia
// installare da qui (per esempio in navigazione anonima)
function passiInstall() {
  return `<b>${esc(t("install.passiTitolo"))}</b><ol class="passi"><li>${esc(t("install.passo1"))}</li><li>${esc(t("install.passo2"))}</li><li>${esc(t("install.passo3"))}</li></ol>`;
}

async function copiaLink() {
  try {
    await navigator.clipboard.writeText(SHARE_LINK);
    toast(t("install.copiato"));
  } catch {
    toast(SHARE_LINK);
  }
}

function installSheet(android) {
  const ttl = $("#installTitle"), body = $("#installBody"), how = $("#installHow");
  const pwa = $("#installPwa"), apk = $("#installApk"), note = $("#installNote");
  if (ttl) ttl.textContent = t("install.title");
  if (body) body.hidden = true;
  // l'APK aggiornato serve a chi ha già l'app: gli avvisi passano dal canale FUORI,
  // con suono e vibrazione, invece che dal canale silenzioso di Chrome
  if (apk) apk.hidden = true;
  if (!android) {
    if (how) how.textContent = t("install.iosBody");
    if (pwa) pwa.hidden = true;
    if (note) { note.hidden = true; note.textContent = ""; }
    show("install");
    return;
  }
  const pronto = Boolean(deferredPrompt);
  if (apk) {
    apk.hidden = false;
    apk.textContent = t("install.apkdl");
  }
  if (how) {
    if (pronto) how.textContent = t("install.pwaBody");
    else how.innerHTML = passiInstall();
  }
  if (pwa) {
    pwa.hidden = false;
    pwa.textContent = pronto ? t("install.ora") : t("install.copia");
    pwa.dataset.modo = pronto ? "prompt" : "copia";
  }
  if (note) {
    note.hidden = false;
    note.textContent = pronto ? t("install.vecchia") : t("install.anonimo") + " " + t("install.vecchia");
  }
  show("install");
}

// scarica il file dell'app: parte subito, senza passare da nessun negozio
function downloadApk() {
  peek("download_apk", "");
  const url = "/fuori.apk?d=" + encodeURIComponent(device) + "&t=" + Date.now();
  // il file arriva come "allegato": il browser lo scarica e la pagina resta qui
  window.location.href = url;
  const ttl = $("#installTitle"), how = $("#installHow");
  if (ttl) ttl.textContent = t("install.apkTitle");
  if (how) how.textContent = t("install.apkBody");
}

async function onInstall() {
  const android = /Android/i.test(navigator.userAgent || "");
  // dall'Android si può installare senza scaricare niente: è la strada che
  // non si chiude da sola e si aggiorna da sola. Il file APK resta come seconda scelta.
  if (android) {
    // se Chrome ci ha dato il permesso di installare da qui, lo faccio subito (è la strada giusta)
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === "accepted") toast(t("install.done"));
      deferredPrompt = null;
      return;
    }
    installSheet(true);
    return;
  }
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === "accepted") toast(t("install.done"));
    deferredPrompt = null;
    return;
  }
  installSheet(false);
}

/* ---------- cookie e statistica ---------- */
function initConsent() {
  const choice = localStorage.getItem(K.consent);
  const veil = $("#cookieVeil");
  if (!choice) {
    // prima della registrazione non chiediamo niente: niente avvisi sovrapposti alle domande.
    // Cookie e permessi arrivano alla fine, quando il profilo c'è già (o l'app è installata).
    const wel = $("#welcome");
    const pronto = Boolean(person) || isInstalled();
    if (veil) veil.hidden = !pronto || Boolean(wel && !wel.hidden);
    return;
  }
  if (veil) veil.hidden = true;
  if (choice === "all") track();
}
function chooseConsent(choice) {
  localStorage.setItem(K.consent, choice);
  const veil = $("#cookieVeil");
  if (veil) veil.hidden = true;
  if (choice === "all") track();
}

/* ---------- benvenuto: permessi e cookie spiegati bene, subito ---------- */
function openWelcome(force) {
  const el = $("#welcome");
  if (!el) return;
  if (force) localStorage.removeItem("fuori.welDone");
  if (localStorage.getItem("fuori.welDone")) return;
  // questa schermata chiede tutto: niente avviso separato sulle sole notifiche
  sessionStorage.setItem("fuori.pushAsked", "1");
  const now = $("#welNow");
  if (now) now.hidden = true;
  const all = $("#welAll");
  if (all) { all.disabled = false; all.textContent = t("wel.all"); }
  const cv = $("#cookieVeil");
  if (cv) cv.hidden = true;
  el.hidden = false;
}

function closeWelcome() {
  const el = $("#welcome");
  if (el) el.hidden = true;
  localStorage.setItem("fuori.welDone", "1");
  const veil = $("#cookieVeil");
  if (veil && !localStorage.getItem(K.consent)) veil.hidden = false;
  if (person && !person.photo) setTimeout(() => { if (!document.querySelector(".sheet:not([hidden])")) openProfile(); }, 600);
}

async function welcomeAll() {
  const all = $("#welAll");
  const now = $("#welNow");
  const say = (k) => { if (now) { now.textContent = t(k); now.hidden = false; } };
  if (all) { all.disabled = true; all.textContent = t("wel.busy"); }
  // ogni richiesta ha un tetto di tempo: se il telefono non risponde, si va avanti lo stesso
  const vTimer = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(r, ms))]);
  const askMedia = (kind) =>
    vTimer(
      navigator.mediaDevices
        .getUserMedia({ [kind]: true })
        .then((s) => s.getTracks().forEach((x) => x.stop()))
        .catch(() => null),
      4500
    );
  try {
    if ("Notification" in window && Notification.permission === "default") {
      say("wel.s1");
      await vTimer(Notification.requestPermission(), 4000);
    }
    say("wel.s2");
    await vTimer(locate(), 4500);
    say("wel.s3");
    await askMedia("video");
    say("wel.s4");
    await askMedia("audio");
  } catch {}
  localStorage.setItem("fuori.permsAsked", "1");
  if (now) now.hidden = true;
  if (all) { all.disabled = false; all.textContent = t("wel.all"); }
  chooseConsent("all");
  // se il telefono ha concesso le notifiche, l'iscrizione push parte da qui
  await ensurePush();
  closeWelcome();
  toast(t("wel.ok"));
}

let tracked = false;
function track() {
  if (tracked) return;
  tracked = true;
  lastView = "";
  sendView("home");
  startPresence();
}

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

function paintAge(normalize = true) {
  const lo = $("#ageMin"), hi = $("#ageMax"), hint = $("#ageHint");
  if (!lo || !hi) return;
  let a = lo.value === "" ? NaN : Number(lo.value);
  let b = hi.value === "" ? NaN : Number(hi.value);
  if (normalize) {
    if (!Number.isFinite(a)) a = AGE_LO;
    if (!Number.isFinite(b)) b = AGE_HI;
    a = Math.max(AGE_LO, Math.min(AGE_HI, Math.round(a)));
    b = Math.max(AGE_LO, Math.min(AGE_HI, Math.round(b)));
    if (a > b) [a, b] = [b, a];
    lo.value = String(a);
    hi.value = String(b);
  }
  if (hint) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      hint.textContent = t("create.ageHint");
      return;
    }
    const aa = Math.max(AGE_LO, Math.min(AGE_HI, Math.round(Math.min(a, b))));
    const bb = Math.max(AGE_LO, Math.min(AGE_HI, Math.round(Math.max(a, b))));
    const ev = { ageMin: aa > AGE_LO ? aa : null, ageMax: bb < AGE_HI ? bb : null };
    hint.textContent = ev.ageMin || ev.ageMax ? t("age.span", { a: aa, b: bb }) : t("age.all");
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

/* ---------- dettaglio ---------- */
// quello che sto scrivendo nella nota della richiesta: non si perde a ogni aggiornamento
let bozzaNota = "";

// gli eventi già aperti: la seconda volta si vedono subito, senza aspettare la rete
const detailCache = new Map();
const detailFirma = new Map();

async function openDetail(id) {
  show("detail");
  ricordaPannello("detail", { ev: id });
  const prima = detailCache.get(id);
  if (prima) {
    active = prima;
    renderDetail(prima);
  } else {
    $("#detailBody").innerHTML = `<p class="muted">${esc(t("home.loading"))}</p>`;
  }
  let data;
  try {
    data = await api(`/events/${id}?device=${encodeURIComponent(device)}`);
  } catch (err) {
    // v708: solo un errore vero del server dice "non c'è più". Un errore mentre
    // disegno la scheda non deve far credere che l'evento sia stato annullato.
    detailCache.delete(id);
    detailFirma.delete(id);
    active = null;
    if (typeof eventoNonPiu === "function") eventoNonPiu(id);
    const finito = err && err.status === 404;
    $("#detailBody").innerHTML = `<button class="x" data-close type="button" aria-label="Chiudi">×</button>
      <h2>${esc(finito ? "Questo evento non c'è più" : t("cancel.gone"))}</h2>
      <p class="muted">${esc(finito ? "Chi organizzava l'ha annullato oppure è già finito. L'ho tolto dalla lista: non lo vedrai più." : t("home.emptyTitle"))}</p>
      <button class="btn ghost wide" data-close type="button">${esc(t("common.close"))}</button>`;
    return;
  }
  const firma = JSON.stringify(data);
  const cambiato = firma !== detailFirma.get(id);
  detailFirma.set(id, firma);
  detailCache.set(id, data);
  if (detailCache.size > 12) {
    const vecchio = detailCache.keys().next().value;
    detailCache.delete(vecchio);
    detailFirma.delete(vecchio);
  }
  active = data;
  peek("evento_aperto", data.event?.title || "");
  if (cambiato || !prima) {
    // se sopra c'è un'altra finestra aperta (chi c'è, invita…) non gliela chiudo sotto
    const sopra = document.querySelectorAll(".sheet:not([hidden])").length > 1;
    if (!(sopra && prima)) {
      renderDetail(data);
      sawEvent(id);
      learn(data.event, 0.5);
      // l'hai aperto: quel "New" non è più nuovo
      if (data.event) { segnaVisto(data.event.category, data.event.activity); renderCats(); }
    }
  }
}

function personRow(p, i) {
  const status = p.status === "pending" ? `<span class="ps">${esc(t("card.waiting"))}</span>` : "";
  const img = p.photo
    ? `<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">`
    : esc((p.name || "?")[0].toUpperCase());
  // due parole su chi è: età, sesso e quello che ha scritto di sé
  const bits = [];
  if (p.age) bits.push(t("people.age", { n: p.age }));
  if (p.sex === "f") bits.push(t("reg.sexF"));
  else if (p.sex === "m") bits.push(t("reg.sexC"));
  const about = String(p.bio || p.lookingFor || "").replace(/\s+/g, " ").trim();
  if (about) bits.push(about.slice(0, 70) + (about.length > 70 ? "…" : ""));
  else if (p.activity) bits.push(String(p.activity));
  if (p.city) bits.push(p.city);
  const gusti = (p.interests || []).slice(0, 3);
  if (gusti.length) bits.push(gusti.join(", ") + ((p.interests || []).length > 3 ? "…" : ""));
  if (!bits.length) bits.push("profilo essenziale");
  const meta = bits.join(" · ");
  const check = p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : "";
  // quante cose avete in comune: un invito a parlarsi, mai un voto alle persone
  const aff = p.affinita && p.affinita.testo ? `<span class="aff" title="Quello che avete in comune, calcolato dai vostri interessi">✦ ${esc(p.affinita.testo)}</span>` : "";
  return `<button class="person" data-person="${i}">
    <span class="av">${img}</span>
    <span class="pinfo"><span class="pn">${esc(p.name)}${check}</span>${status}${aff}${meta ? `<span class="pmeta">${esc(meta)}</span>` : ""}</span>
  </button>`;
}

// se sto scrivendo dentro il pannello, ridisegnarlo mi cancellerebbe il testo:
// aspetto che esca dal campo (il prossimo giro, 12 secondi, lo aggiorna comunque)
function stoScrivendoDentro(sel) {
  const el = document.activeElement;
  if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "")) return false;
  const box = $(sel);
  return Boolean(box && box.contains(el));
}

function renderDetail(d) {
  if (stoScrivendoDentro("#detailBody")) return;
  const ev = d.event;
  const closed = ev.signupUntil && ev.signupUntil < Date.now();
  const full = ev.joined >= ev.capacity;
  const left = ev.capacity - ev.joined;
  const isSaved = savedIds.includes(ev.id);
  const when = quandoTesto(ev);
  const close = ev.signupUntil ? until(ev.signupUntil) : null;
  const going = (d.people || []).filter((p) => p.status !== "pending");
  const waiting = (d.people || []).filter((p) => p.status === "pending");
  // senza registrazione i nomi e le facce restano coperti
  const locked = Boolean(d.locked);

  let actions = "";
  if (d.owner) {
    actions = `<button class="btn primary wide" id="editBtn">${esc(t("detail.edit"))}</button>
      ${ev.inviteCode ? `<button class="btn ghost wide" id="inviteBtn">${esc(t("invite.share"))}</button>` : ""}
      <div class="det-actions">
      <button class="btn ghost" id="delBtn">${esc(t("detail.delete"))}</button>
      <button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
    // chi amministra l'app ma non ha creato questo evento partecipa come chiunque altro
    if (!d.organizer) {
      if (d.imIn) {
        actions += `<button class="btn ghost wide" id="leaveBtn">${esc(t("detail.cancel"))}</button>`;
      } else if (d.imPending) {
        actions += `<div class="notice">${esc(t("detail.pending"))}</div>
          <button class="btn ghost wide" id="leaveBtn">${esc(t("detail.cancel"))}</button>`;
      } else if (closed) {
        actions += `<div class="notice">${esc(t("detail.closedMsg"))}</div>`;
      } else if (full) {
        actions += `<div class="notice">${esc(t("detail.full"))}</div>`;
      } else if (ev.access === "invite" && !d.inviteOk && !inviteFromUrl) {
        actions += `<div class="notice">${esc(t("invite.onlyInvited"))}</div>`;
      } else {
        actions += `${ev.approval ? `<label class="field" style="margin-top:16px"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>` : ""}
          <button class="btn primary wide" id="joinBtn">${esc(ev.approval ? t("detail.join") : t("detail.take"))}</button>`;
      }
    }
  } else if (d.imIn) {
    actions = `<div class="det-actions">
      <button class="btn ghost" id="leaveBtn">${esc(t("detail.cancel"))}</button>
      <button class="btn primary" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (d.imPending) {
    actions = `<div class="notice">${esc(t("detail.pending"))}</div>
      <div class="det-actions"><button class="btn ghost" id="leaveBtn">${esc(t("detail.cancel"))}</button>
      <button class="btn primary" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (closed) {
    actions = `<div class="notice">${esc(t("detail.closedMsg"))}</div>
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (full) {
    actions = `<div class="notice">${esc(t("detail.full"))}</div>
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (ev.access === "invite" && !d.inviteOk && !inviteFromUrl) {
    // evento privato e nessun invito in mano: si può chiedere di entrare
    actions = `<div class="notice">${esc(t("invite.onlyInvited"))}</div>
      ${person ? `<p class="hint">${esc(t("invite.askHint"))}</p>
      <label class="field"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>
      <button class="btn primary wide" id="askBtn">${esc(t("invite.ask"))}</button>` : ""}
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else {
    const accessNote = ev.access && ev.access !== "open" ? `<p class="hint access-note">${esc(t("access." + ev.access))}</p>` : "";
    actions = `${accessNote}${ev.approval ? `<label class="field" style="margin-top:16px"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>` : ""}
      <div class="det-actions">
        <button class="btn primary" id="joinBtn">${esc(ev.approval ? t("detail.join") : t("detail.take"))}</button>
        <button class="iconbtn" id="shareBtn" aria-label="Condividi">↗</button>
        <button class="btn ghost fav-inline" id="saveBtn" type="button">${heartIcon(isSaved)}<span>${esc(isSaved ? "Salvato" : "Salva")}</span></button>
      </div>`;
  }

  // le foto della community taggate con questo evento: se l'evento non ha foto
  // sono loro a prenderne il posto, le più care prima
  const com = locked ? [] : Array.isArray(d.community) ? d.community : [];
  const comN = Number(d.communityN || com.length) || 0;
  const fotoEvento = ev.photos && ev.photos.length ? ev.photos : com.map((c) => c.photo).filter(Boolean);
  const daCommunity = fotoEvento !== ev.photos && fotoEvento.length > 0;
  // le foto dell'evento: si scorrono col dito
  const fotoBlocco = fotoEvento.length
    ? `<div class="det-photos${daCommunity ? " det-photos-tag" : ""}">${fotoEvento
        .map((u) => `<img src="${esc(u)}" alt="${esc(t("detail.photos"))}" loading="lazy" decoding="async">`)
        .join("")}</div>`
    : "";
  const possoTag = Boolean(d.imIn || d.owner || d.organizer) && !locked;
  const communityBlocco = (com.length || possoTag) && !locked
    ? `<div class="evcom">
        <div class="evcom-top"><span class="evcom-tag">#${esc(ev.title)}</span>${comN ? `<span class="evcom-n">${esc(t("com.n", { n: comN }))}</span>` : ""}</div>
        ${!daCommunity && com.length ? `<div class="evcom-grid">${com.map((c) => `<img class="evcom-ph" src="${esc(c.photo)}" alt="${esc(c.caption || c.name || ev.title)}" loading="lazy" decoding="async">`).join("")}</div>` : ""}
        ${possoTag ? `<button class="evcom-add" id="comAdd" type="button"><span aria-hidden="true">+</span>${esc(t("com.add"))}</button>` : ""}
        ${com.length ? "" : `<p class="evcom-sub">${esc(t("com.none"))}</p>`}
      </div>`
    : "";
  const chatBar = (d.imIn || d.owner)
    ? `<button class="chatbar" id="chatBtn"><span><b>${esc(t("detail.chat"))}</b><br><span>${esc(t("chat.members", { n: going.length }))}</span></span><span>${unread[ev.id] ? `<span class="unread">${unread[ev.id] > 9 ? "9+" : unread[ev.id]}</span>` : ""}›</span></button>`
    : `<button class="chatbar chatbar-lock" id="chatLocked" type="button"><span><b>Partecipa all'evento</b><br><span>La chat si apre dopo l'iscrizione</span></span><span>›</span></button>`;

  const requests = waiting.length
    ? `<p class="sec">${esc(t("detail.requests"))} · ${waiting.length}</p>` + waiting.map((p, i) => {
        const idx = (d.people || []).indexOf(p);
        // il badge dice se la persona ha verificato l'email
        return `<div class="req"><div class="vhead" style="margin:0"><b>${esc(p.name)}</b><span class="badge ${p.photo ? "ok" : "todo"}">${esc(p.photo ? t("prof.withPhoto") : t("prof.noPhoto"))}</span></div>
          ${p.message ? `<p class="rmsg">“${esc(p.message)}”</p>` : ""}
          <div class="req-actions"><button class="btn ghost sm" data-decide="decline" data-target="${esc(p.device || "")}">${esc(t("detail.decline"))}</button>
          ${p.photo
            ? `<button class="btn primary sm" data-decide="accept" data-target="${esc(p.device || "")}">${esc(t("detail.accept"))}</button>`
            : `<span class="tiny" style="opacity:.7;align-self:center">Senza foto non può entrare: può solo essere rifiutata.</span>`}</div>
          <button class="tiny" data-person="${idx}">${esc(t("prof.title"))} ›</button></div>`;
      }).join("")
    : "";

  $("#detailBody").innerHTML = `
    <button class="x" data-close type="button" aria-label="Chiudi">×</button>
    <div class="det-tags"><span class="tag">${esc(catName(ev.category))}</span><span class="when">${esc(when)}</span></div>
    <h2 class="det-title">${esc(ev.title)}</h2>
    ${ev.short ? `<p class="det-short">${esc(ev.short)}</p>` : ""}
    ${(ev.online || prezzoTesto(ev.price)) ? `<div class="det-meta">${ev.online ? `<span class="pill online-p">💻 Evento online</span>` : ""}${prezzoTesto(ev.price) ? `<span class="pill price-p">${esc(prezzoTesto(ev.price))}</span>` : ""}</div>` : ""}
    ${(ev.vibe || ev.comfort) ? `        <div class="vibe-row">${ev.vibe ? `<span class="vibe ${esc(ev.vibe)}">${EV_VIBE[ev.vibe] || esc(ev.vibe)}</span>` : ""}${ev.comfort ? `<span class="vibe ${esc(ev.comfort)}">${EV_COMFORT[ev.comfort] || esc(ev.comfort)}</span>` : ""}</div>` : ""}
    ${ev.comfort ? `<p class="hint vibe-why">${esc(COMFORT_WHY[ev.comfort] || "")}</p>` : ""}
    ${fotoBlocco}
    ${communityBlocco}
    <p class="det-sub">${ev.online ? `<b>💻 Online</b> · link visibile ai partecipanti` : esc(luogoDi(ev))} · <details class="det-q inline"><summary>${esc(t("detail.capacity", { joined: ev.joined, cap: ev.capacity }))}</summary><p class="hint">I posti sono ${esc(String(ev.capacity))} in tutto e ne restano ${esc(String(Math.max(0, ev.capacity - ev.joined)))}. Chi organizza può decidere chi entra.</p></details></p>
    ${ageLabel(ev) ? `<details class="det-q"><summary class="det-age">◗ ${esc(ageLabel(ev))}</summary><p class="hint">${esc(ageWhy(ev))}</p></details>` : ""}
    ${ev.activity ? `<p class="hint">${esc(ev.activity)}</p>` : ""}
    ${ev.online
      ? `<p class="hint online-hint">Stai a casa: il link per entrare lo ricevi qui dopo l'iscrizione.</p>`
      : ev.placeHidden
        ? `<p class="hint">L'indirizzo è nascosto perché l'evento è privato: non ci sono indicazioni da aprire. Il posto lo ricevi da chi organizza, insieme all'invito.</p>`
        : `<button class="btn primary det-go" id="dirTop" type="button">📍 ${esc(t("dir.big"))}</button>`}
    ${close ? `<details class="det-q"><summary class="deadline">◗ ${esc(t("card.closing", { when: close }))}</summary><p class="hint">Le iscrizioni chiudono ${esc(close)} prima dell'inizio: dopo non si entra più. Puoi comunque chiedere a chi organizza.</p></details>` : ""}
    ${d.organizer ? `<p class="hint">${esc(t("detail.owner"))}</p>` : ""}
    ${ev.description ? `<p class="sec">${esc(t("detail.about"))}</p><p class="about">${esc(ev.description)}</p>` : ""}
    ${actions}
    ${chatBar}
    ${!locked && d.organizzatore ? `<p class="sec">${esc(t("detail.organizer"))}</p><div class="people">${personRow(d.organizzatore, -1)}</div>` : ""}
    <p class="sec">${esc(t("detail.people"))} · ${ev.joined}/${ev.capacity}</p>
    ${locked
      ? `<div class="locked">
          <div class="lk-row">${Array.from({ length: Math.max(3, Math.min(ev.joined || 3, 6)) }).map(() => `<span class="lk-av"></span>`).join("")}</div>
          <p class="lk-t">${esc(t("lock.title"))}</p>
          <p class="muted">${esc(t(ev.joined === 1 ? "lock.sub1" : "lock.sub", { n: ev.joined }))}</p>
          <button class="btn primary wide" id="unlockBtn" type="button">${esc(t("lock.btn"))}</button>
        </div>`
      : `<div class="people">${going.length ? going.map((p) => personRow(p, (d.people || []).indexOf(p))).join("") : `<p class="muted">${esc(t("detail.peopleEmpty"))}</p>`}</div>
        ${requests}`}
    ${actions.includes('id="saveBtn"') ? "" : ""}
    `;

  $("#detailBody").style.paddingTop = "4px";

  const shareBtn = $("#shareBtn");
  if (shareBtn) shareBtn.onclick = () => shareEvent(ev);
  const invBtn = $("#inviteBtn");
  if (invBtn) invBtn.onclick = () => copyInvite(ev);
  const joinBtn = $("#joinBtn");
  if (joinBtn) joinBtn.onclick = () => joinActive();
  const askBtn = $("#askBtn");
  if (askBtn) askBtn.onclick = () => joinActive(true);
  const nota = $("#joinNote");
  if (nota) {
    if (bozzaNota) nota.value = bozzaNota;
    nota.addEventListener("input", () => { bozzaNota = nota.value; });
  }
  const leaveBtn = $("#leaveBtn");
  if (leaveBtn) leaveBtn.onclick = leaveActive;
  const delBtn = $("#delBtn");
  if (delBtn) delBtn.onclick = deleteActive;
  const editBtn = $("#editBtn");
  if (editBtn) editBtn.onclick = () => openEdit(ev);
  const chatBtn = $("#chatBtn");
  if (chatBtn) chatBtn.onclick = () => openChat(ev.id, ev.title);
  const chatLock = $("#chatLocked");
  if (chatLock) chatLock.onclick = () => {
    const j = $("#joinBtn") || $("#askBtn");
    if (j) {
      j.scrollIntoView({ behavior: "smooth", block: "center" });
      j.classList.add("pulse-once");
      setTimeout(() => j.classList.remove("pulse-once"), 1600);
      toast("Tocca «Partecipo»: la chat si apre subito dopo.");
    } else {
      toast(t("detail.chatLocked"));
    }
  };
  const unlockB = $("#unlockBtn");
  if (unlockB) unlockB.onclick = () => { hide("detail"); openRegister(); };
  const dirB = $("#dirBtn");
  if (dirB) dirB.onclick = () => openDirections(ev);
  const dirTop = $("#dirTop");
  if (dirTop) dirTop.onclick = () => openDirections(ev);
  const comAdd = $("#comAdd");
  if (comAdd) comAdd.onclick = () => openPostTag(ev.id, ev.title);
  // v708: il cuore "Salva" c'è solo per chi non è iscritto e non organizza:
  // senza questo controllo la scheda andava in errore e sembrava un evento annullato.
  const saveB = $("#saveBtn");
  if (saveB) saveB.onclick = () => {
    const had = savedIds.includes(ev.id);
    savedIds = had ? savedIds.filter((x) => x !== ev.id) : savedIds.concat(ev.id);
    save(K.saved, savedIds);
    syncSaved();
    learn(ev, had ? -2 : 3);
    paintFav();
    toast(t(had ? "fav.removed" : "fav.added"));
    renderDetail(active);
  };
  $$("[data-decide]", $("#detailBody")).forEach((b) => {
    b.onclick = () => decide(b.dataset.target, b.dataset.decide);
  });
  $$("[data-person]", $("#detailBody")).forEach((b) => {
    b.onclick = () => {
      const i = Number(b.dataset.person);
      if (i < 0) return openPerson(active.organizzatore);
      openPerson(active.people[i]);
    };
  });
}

async function joinActive(richiesta = false) {
  if (!person) { hide("detail"); openRegister(); return; }
  if (!possoFareEventi()) return;
  const lo = Number(active.event.ageMin) || 0, hi = Number(active.event.ageMax) || 0;
  const age = Number(person.age) || 0;
  if (age && (lo || hi) && ((lo && age < lo) || (hi && age > hi))) {
    toastErr(t("age.blocked", { who: ageWho(active.event), age }));
    return;
  }
  const note = $("#joinNote")?.value.trim() || "";
  const btn = $("#joinBtn");
  if (btn) { btn.disabled = true; setBtnText(btn, t("common.sending")); }
  try {
    const r = await api(`/events/${active.event.id}/join`, {
      method: "POST",
      body: JSON.stringify({ name: person.firstName, device, message: note, invite: inviteFromUrl || "", request: richiesta ? true : undefined }),
    });
    sendView("iscrizione");
    learn(active.event, 4);
    peek("iscrizione", (active && active.event ? active.event.title : "") + (r.status === "pending" ? " (in attesa)" : ""));
    toast(r.status === "pending" ? t("detail.pending") : t("toast.joined"));
    bozzaNota = "";
    await openDetail(active.event.id);
    loadEvents(true);
  } catch (err) {
    if (err.data?.needRegister) { hide("detail"); openRegister(); return; }
    if (err.data?.needPhoto) {
      hide("detail");
      avvisoLungo("Prima la foto profilo", err.data.error, { label: "Carica la foto", run: () => openProfile() });
      return;
    }
    if (err.data?.needVerify) {
      hide("detail");
      avvisoLungo("Manca la verifica del viso", err.data.error, { label: "Fai la verifica", run: () => openVerify() });
      return;
    }
    toastErr(err.data?.error || t("toast.error"));
    if (btn) { btn.disabled = false; setBtnText(btn, t("detail.take")); }
  }
}

async function leaveActive() {
  try {
    await api(`/events/${active.event.id}/leave`, { method: "POST", body: JSON.stringify({ device }) });
    peek("ritirato", active.event?.title || "");
    toast(t("toast.left"));
    await openDetail(active.event.id);
    loadEvents(true);
  } catch { toast(t("toast.error")); }
}

async function decide(target, action) {
  try {
    await api(`/events/${active.event.id}/decide`, { method: "POST", body: JSON.stringify({ device, target, action }) });
    await openDetail(active.event.id);
    loadEvents(true);
  } catch { toast(t("toast.error")); }
}

// annullare un evento: il motivo e' obbligatorio e arriva a tutti gli iscritti
let cancellaId = "";
function deleteActive() {
  if (!active || !active.event) return;
  cancellaId = active.event.id;
  const why = $("#delWhy"), err = $("#delErr");
  if (why) why.value = "";
  if (err) err.hidden = true;
  show("delEvent");
  setTimeout(() => { try { why.focus(); } catch {} }, 120);
}

async function confermaAnnulla() {
  const why = $("#delWhy"), err = $("#delErr"), ok = $("#delOk");
  const motivo = String(why?.value || "").replace(/\s+/g, " ").trim();
  if (motivo.length < 5) {
    if (err) { err.textContent = "Scrivi perché lo annulli (almeno 5 caratteri): lo leggono tutti gli iscritti."; err.hidden = false; }
    return;
  }
  try {
    if (ok) { ok.disabled = true; ok.textContent = "Annullo…"; }
    await api(`/events/${encodeURIComponent(cancellaId)}`, { method: "DELETE", body: JSON.stringify({ device, motivo }) });
    toast(t("toast.deleted"));
    hide("delEvent");
    hide("detail");
    loadEvents(true);
  } catch {
    toast(t("toast.error"));
  } finally {
    if (ok) { ok.disabled = false; ok.textContent = "Annulla l'evento e avvisa tutti"; }
  }
}

async function shareEvent(ev) {
  peek("condivisione", ev?.title || "");
  const code = ev.mine && ev.inviteCode ? ev.inviteCode : "";
  const url = location.origin + "/?e=" + ev.id + (code ? "&invite=" + code : "");
  const text = `${ev.title} · ${fmtWhen(prossimaVolta(ev))}${ev.place ? " · " + ev.place : ""}`;
  apriCondivisione(text, ev.title, url);
}

// il link da mandare a chi vuoi far entrare
async function copyInvite(ev) {
  const url = location.origin + "/?e=" + ev.id + (ev.inviteCode ? "&invite=" + ev.inviteCode : "");
  peek("invito_copiato", ev?.title || "");
  try {
    await navigator.clipboard.writeText(url);
    toast(t("invite.copied"));
  } catch {
    toast(t("toast.noShare"));
  }
}

/* ---------- persona ---------- */
function openPerson(p) {
  if (!p) return;
  const meta = [p.age ? p.age : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null].filter(Boolean).join(" · ");
  $("#personBody").innerHTML = `
    <div class="prof-top">
      <span class="avatar">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : esc((p.name || "?")[0].toUpperCase())}</span>
      <div class="prof-id"><p class="prof-name">${esc(p.name)}${p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : ""}</p><p class="hint">${esc(meta)}</p></div>
    </div>
    <div id="profTrofei"></div>
    <div id="profStorie"></div>
    <div id="profGriglia"></div>
    ${p.bio ? `<p class="sec">${esc(t("prof.bio"))}</p><p class="about">${esc(p.bio)}</p>` : ""}
    ${p.lookingFor ? `<p class="sec">${esc(t("prof.looking"))}</p><p class="about">${esc(p.lookingFor)}</p>` : ""}
    ${p.done ? `<p class="sec">${esc(t("prof.done"))}</p><p class="about">${esc(p.done)}</p>` : ""}`;
  // città, verifiche e numeri subito sotto il nome
  $("#personBody").insertAdjacentHTML("afterbegin", `
    ${p.city ? `<p class="hint">${esc(p.city)}</p>` : ""}
    <div class="det-actions" style="margin:12px 0 0">
      <span class="badge ${p.photo ? "ok" : "todo"}">${p.photo ? "foto ✓" : "senza foto"}</span>
      <span class="badge ${p.faceVerified ? "ok" : "todo"}">${p.faceVerified ? "viso verificato" : "viso non verificato"}</span>
    </div>`);
  // interessi, cosa cerca, i suoi eventi
  const più = [];
  const muto = !p.bio && !p.lookingFor && !p.done && !(p.interests || []).length && !(p.goals || []).length;
  if (muto) più.push(`<p class="hint">Non ha ancora scritto niente di sé. Se vuoi sapere qualcosa, chiedilo nella chat dell'evento.</p>`);
  if ((p.interests || []).length) più.push(`<p class="sec">Gli piace</p><p class="about">${esc(p.interests.join(", "))}</p>`);
  if ((p.goals || []).length) più.push(`<p class="sec">Cerca</p><p class="about">${esc(p.goals.join(", "))}</p>`);
  if ((p.outings || []).length) più.push(`<p class="sec">Uscite</p><p class="about">${esc(p.outings.join(", "))}</p>`);
  const num = [
    p.organizza ? p.organizza + (p.organizza === 1 ? " evento creato" : " eventi creati") : "nessun evento creato",
    p.dentro ? p.dentro + (p.dentro === 1 ? " partecipazione" : " partecipazioni") : "nessuna partecipazione",
    p.since && p.since > 946684800000 ? "su FUORI dal " + new Date(p.since).toLocaleDateString(LOCALES[lang], { day: "numeric", month: "long", year: "numeric" }) : "",
  ].filter(Boolean);
  più.push(`<p class="hint">${esc(num.join(" · "))}</p>`);
  const suoiTitoli = (p.titoli || []).filter(Boolean);
  if (suoiTitoli.length) {
    const primi = suoiTitoli.slice(0, 3);
    const resto = suoiTitoli.slice(3);
    più.push(`<p class="sec">I suoi eventi · ${suoiTitoli.length}</p>
      <p class="about">${esc(primi.join(" · "))}${resto.length ? `<span class="suoi-resto" hidden> · ${esc(resto.join(" · "))}</span>` : ""}</p>
      ${resto.length ? `<button class="btn ghost wide" id="suoiTutti" type="button">Vedi tutti i suoi eventi (${suoiTitoli.length})</button>` : ""}`);
  }
  $("#personBody").insertAdjacentHTML("beforeend", più.join(""));
  const suoiBtn = $("#suoiTutti");
  if (suoiBtn) suoiBtn.onclick = () => {
    const resto = document.querySelector("#personBody .suoi-resto");
    if (resto) resto.hidden = false;
    suoiBtn.remove();
  };
  show("person");
  caricaExtraPersona(p);
  caricaEventiPassati(p);
}

// gli eventi passati di una persona: quelli che ha creato e quelli a cui ha partecipato
async function caricaEventiPassati(p) {
  if (!p || !p.device) return;
  let lista = [];
  try {
    const r = await api("/person/past?device=" + encodeURIComponent(p.device));
    lista = r.events || [];
  } catch {
    return;
  }
  const box = $("#personBody");
  if (!lista.length || !box) return;
  const giorno = (ms) =>
    new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short", year: "numeric" }).format(new Date(ms));
  const html =
    `<p class="sec">Eventi passati</p>` +
    lista
      .map(
        (e) => `<div class="ppast">
          <b>${esc(e.title)}</b>
          <span>${esc(giorno(e.starts_at))}${e.place ? " · " + esc(luogoDi({ place: e.place, city: e.city })) : ""} · ${
            e.role === "host" ? "l'ha creato" : "ha partecipato"
          }</span>
        </div>`
      )
      .join("");
  box.insertAdjacentHTML("beforeend", html);
}

/* ---------- la scheda di una persona: numeri, trofei, storie, foto ---------- */
// Una sola richiesta riempie tutto: la scheda si apre subito e si completa da sola.
let personaAperta = "";

// prima i trofei già sbloccati, poi quelli ancora da prendere
function ordinaTrofei(lista) {
  return (Array.isArray(lista) ? lista : []).slice().sort((a, b) => Number(Boolean(b && b.got)) - Number(Boolean(a && a.got)));
}

async function caricaExtraPersona(p) {
  personaAperta = (p && p.device) || "";
  if (!p || !p.device) return;
  const storie = $("#profStorie");
  const trofei = $("#profTrofei");
  const griglia = $("#profGriglia");
  let d = null;
  try {
    d = await api(`/person/extra?device=${encodeURIComponent(p.device)}&viewer=${encodeURIComponent(device)}`);
  } catch {
    return;
  }
  // se nel frattempo hai aperto un'altra persona, quello che è arrivato non serve più
  if (!d || personaAperta !== p.device) return;

  // storie: "ora" (la persona) e poi i momenti vissuti
  if (storie) {
    const frames = [];
    frames.push({
      photo: p.photo || "",
      name: p.name || "",
      title: p.name || "",
      sub: [p.city, p.age ? p.age + " anni" : ""].filter(Boolean).join(" · ") || "Su FUORI",
      emoji: "✨",
    });
    for (const s of d.storie || []) {
      frames.push({
        photo: s.photo || "",
        name: p.name || "",
        title: s.title || "",
        sub: [s.role === "host" ? "l'ha creato" : "c'era", s.place || "", s.startsAt ? new Date(s.startsAt).toLocaleDateString(LOCALES[lang], { month: "short", year: "numeric" }) : ""]
          .filter(Boolean)
          .join(" · "),
        emoji: catIcon(s.category),
      });
    }
    storie.innerHTML = `<div class="stories">${frames
      .map(
        (f, i) =>
          `<button class="story" type="button" data-story="${i}" aria-label="${esc(f.title || "Storia")}"><span class="s-ring${f.photo ? " has" : ""}"><span class="s-in">${f.photo ? `<img src="${esc(f.photo)}" alt="" loading="lazy" decoding="async">` : esc(f.emoji || "✨")}</span></span><span class="s-lab">${esc(i === 0 ? "Ora" : f.title || "Momento")}</span></button>`
      )
      .join("")}</div>`;
    storie.querySelectorAll("[data-story]").forEach((b) => {
      b.onclick = () => apriStoria(frames, Number(b.dataset.story) || 0);
    });
  }

  // trofei: quelli presi si accendono, gli altri dicono cosa manca
  if (trofei) {
    const lista = ordinaTrofei(d.trophies);
    const presi = lista.filter((x) => x.got).length;
    trofei.innerHTML = lista.length
      ? `<p class="sec">Trofei · ${presi}/${lista.length}</p><div class="troph-row">${lista
          .map(
            (x) =>
              `<button class="troph ${x.got ? "got" : "off"}" type="button" data-trofeo="${esc(x.id)}" title="${esc(x.che || "")}"><span class="t-emoji">${x.emoji}</span><span class="t-name">${esc(x.nome)}</span></button>`
          )
          .join("")}</div>`
      : "";
    trofei.querySelectorAll("[data-trofeo]").forEach((b) => {
      const x = lista.find((y) => y.id === b.dataset.trofeo);
      if (!x) return;
      b.onclick = () =>
        toast(
          x.got
            ? `${x.emoji} ${x.nome}: ${x.che}`
            : `${x.emoji} ${x.nome} — ${x.che} (${Math.min(x.now || 0, x.need || 1)}/${x.need || 1})`
        );
    });
  }

  // le foto pubblicate: tre per fila, come una griglia
  if (griglia) {
    const posts = d.posts || [];
    griglia.innerHTML = posts.length
      ? `<p class="sec">Foto · ${posts.length}</p><div class="pgrid">${posts
          .map(
            (x, i) =>
              `<button class="pg" type="button" data-pg="${i}"><img src="${esc(x.photo)}" alt="${esc(x.caption || "Foto")}" loading="lazy" decoding="async"><span class="pg-l">${heartIcon(true)} ${x.likes || 0}</span></button>`
          )
          .join("")}</div>`
      : `<p class="hint">Non ha ancora pubblicato foto nella community.</p>`;
    griglia.querySelectorAll("[data-pg]").forEach((b) => {
      b.onclick = () => {
        const x = posts[Number(b.dataset.pg) || 0];
        if (!x) return;
        vediFoto(x.photo, x.caption || "", b.querySelector("img"));
      };
    });
  }
}

// le storie a tutto schermo: si guardano da sole e si toccano per cambiare
let storiaDati = [];
let storiaIdx = 0;
let storiaT = null;

function apriStoria(dati, inizio) {
  if (!dati || !dati.length) return;
  storiaDati = dati;
  storiaIdx = Math.max(0, Number(inizio) || 0);
  let box = $("#storyView");
  if (!box) {
    box = document.createElement("div");
    box.id = "storyView";
    box.className = "story-view";
    box.innerHTML = `<div class="sv-bars"></div><div class="sv-top"><span class="sv-name"></span><button class="sv-x" type="button" aria-label="Chiudi">×</button></div><div class="sv-photo"></div><div class="sv-cap"><b></b><span></span></div><button class="sv-nav sv-prev" type="button" aria-label="Prima">‹</button><button class="sv-nav sv-next" type="button" aria-label="Dopo">›</button>`;
    document.body.appendChild(box);
    box.querySelector(".sv-x").onclick = chiudiStoria;
    box.querySelector(".sv-prev").onclick = (e) => { e.stopPropagation(); passoStoria(-1); };
    box.querySelector(".sv-next").onclick = (e) => { e.stopPropagation(); passoStoria(1); };
  }
  box.hidden = false;
  document.body.style.overflow = "hidden";
  disegnaStoria();
}

function disegnaStoria() {
  const box = $("#storyView");
  if (!box) return;
  const f = storiaDati[storiaIdx] || {};
  box.querySelector(".sv-bars").innerHTML = storiaDati
    .map((_, i) => `<span class="sv-bar ${i < storiaIdx ? "done" : i === storiaIdx ? "on" : ""}"><i></i></span>`)
    .join("");
  box.querySelector(".sv-name").textContent = f.name || "";
  box.querySelector(".sv-photo").innerHTML = f.photo
    ? `<img src="${esc(f.photo)}" alt="" decoding="async">`
    : `<span class="sv-emoji">${f.emoji || "✨"}</span>`;
  box.querySelector(".sv-cap b").textContent = f.title || "";
  box.querySelector(".sv-cap span").textContent = f.sub || "";
  clearTimeout(storiaT);
  const on = box.querySelector(".sv-bar.on i");
  if (on) on.style.animation = "svFill 6s linear forwards";
  storiaT = setTimeout(() => passoStoria(1), 6000);
}

function passoStoria(d) {
  const n = storiaDati.length;
  if (!n) return chiudiStoria();
  storiaIdx += d;
  if (storiaIdx < 0) { storiaIdx = 0; return disegnaStoria(); }
  if (storiaIdx >= n) return chiudiStoria();
  disegnaStoria();
}

function chiudiStoria() {
  clearTimeout(storiaT);
  const box = $("#storyView");
  if (box) {
    box.hidden = true;
    const i = box.querySelector(".sv-photo img");
    if (i) i.removeAttribute("src");
  }
  storiaDati = [];
  storiaIdx = 0;
  const big = $("#fotoBig");
  if (!openSheets.size && (!big || big.hidden)) document.body.style.overflow = "";
}

// il tuo profilo: numeri, trofei e le tue foto, senza uscire dalla finestra
async function caricaMioProfilo() {
  const box = $("#myProfileExtra");
  if (!box || !person) return;
  box.innerHTML = `<p class="hint">Un attimo: carico i tuoi numeri.</p>`;
  let d = null;
  try {
    d = await api(`/person/extra?device=${encodeURIComponent(device)}&viewer=${encodeURIComponent(device)}`);
  } catch {}
  if (!box.isConnected) return;
  if (!d) { box.innerHTML = ""; return; }
  const c = d.counts || {};
  const lista = ordinaTrofei(d.trophies);
  const presi = lista.filter((x) => x.got).length;
  const posts = d.posts || [];
  box.innerHTML = `
    ${lista.length ? `<div class="troph-top"><p class="sec troph-sec">Trofei · ${presi}/${lista.length}</p><div class="troph-row">${lista.map((x) => `<button class="troph ${x.got ? "got" : "off"}" type="button" title="${esc(x.che || "")}"><span class="t-emoji">${x.emoji}</span><span class="t-name">${esc(x.nome)}</span></button>`).join("")}</div></div>` : ""}
    <div class="my-num">
      <span><b>${c.creati || 0}</b>creati</span>
      <span><b>${c.dentro || 0}</b>partecipati</span>
      <span><b>${c.post || 0}</b>foto</span>
      <span><b>${c.like || 0}</b>❤</span>
    </div>
    ${posts.length ? `<p class="sec">Le tue foto · ${posts.length}</p><div class="pgrid">${posts.map((x) => `<button class="pg" type="button"><img src="${esc(x.photo)}" alt="${esc(x.caption || "Foto")}" loading="lazy" decoding="async"><span class="pg-l">${heartIcon(true)} ${x.likes || 0}</span></button>`).join("")}</div>` : `<p class="hint">Non hai ancora pubblicato foto: dalla Community puoi aggiungerne una.</p>`}`;
  box.querySelectorAll(".troph").forEach((b, i) => {
    const x = lista[i];
    if (!x) return;
    b.onclick = () =>
      toast(
        x.got
          ? `${x.emoji} ${x.nome}: ${x.che}`
          : `${x.emoji} ${x.nome} — ${x.che} (${Math.min(x.now || 0, x.need || 1)}/${x.need || 1})`
      );
  });
  box.querySelectorAll(".pg").forEach((b, i) => {
    const x = posts[i];
    const img = b.querySelector("img");
    if (!x || !img) return;
    b.onclick = () => vediFoto(x.photo, x.caption || "", img);
  });
}

/* ---------- chat ---------- */
let chatOpen = false;
let chatId = null;
let unread = {}; // quanti messaggi nuovi, evento per evento
let msgReacts = {}; // reaction per messaggio
const STICKER_PACK = [
  { id: "love", emoji: "❤️" }, { id: "party", emoji: "🎉" }, { id: "fire", emoji: "🔥" }, { id: "lol", emoji: "😂" },
  { id: "wow", emoji: "😮" }, { id: "cry", emoji: "😢" }, { id: "clap", emoji: "👏" }, { id: "dance", emoji: "💃" },
  { id: "star", emoji: "⭐" }, { id: "think", emoji: "🤔" }, { id: "cool", emoji: "😎" }, { id: "hug", emoji: "🤗" },
  { id: "cake", emoji: "🎂" }, { id: "coffee", emoji: "☕" }, { id: "pizza", emoji: "🍕" }, { id: "wave", emoji: "👋" },
];
const REACT_EMOJI = ["❤️", "😂", "👍", "😮", "😢", "🔥"];
let unreadTimer = null;
let chatBusy = false; // una sola richiesta di chat per volta
let typingSentAt = 0; // per non tempestare il server a ogni tasto


/* ---------- preferiti: promemoria quando l'evento si avvicina ---------- */
// il server sa quali eventi hai messo da parte: così può mandarti l'avviso
// anche quando l'app è chiusa, e non solo quando la apri
async function syncSaved() {
  try {
    await api("/saved", {
      method: "POST",
      body: JSON.stringify({ device, ids: savedIds.slice(0, 200) }),
    });
  } catch {}
}

function remindSalvati() {
  if (!events || !events.length) return;
  let visto = {};
  try {
    visto = JSON.parse(localStorage.getItem("fuori.rimS") || "{}") || {};
  } catch {
    visto = {};
  }
  const oggi = new Date().toISOString().slice(0, 10);
  const adesso = Date.now();
  const vicini = events
    .filter((e) => savedIds.includes(e.id) && e.startsAt > adesso && e.startsAt - adesso < 3 * 864e5)
    .sort((x, y) => x.startsAt - y.startsAt);
  for (const e of vicini) {
    const chiave = e.id + ":" + oggi;
    if (visto[e.id] === oggi) continue;
    const ore = (e.startsAt - adesso) / 36e5;
    const quando =
      ore <= 12
        ? t("fav.remindOggi", { o: fmtOra(e.startsAt) })
        : ore <= 36
          ? t("fav.remindDomani", { o: fmtOra(e.startsAt) })
          : t("fav.remindTra", { n: Math.max(2, Math.round(ore / 24)) });
    toast(t("fav.remindTitolo", { t: e.title }) + " · " + quando);
    visto[e.id] = oggi;
    try {
      localStorage.setItem("fuori.rimS", JSON.stringify(visto));
    } catch {}
    break;
  }
}

/* ---------- notifiche dei gruppi: accese o silenziate ---------- */
let mutes = { all: null, groups: {} };
let muteTarget = null; // 'all' oppure l'id dell'evento

const mutedAll = () => mutes.all !== null && mutes.all !== undefined;
const mutedGroup = (id) => Boolean(id) && Object.prototype.hasOwnProperty.call(mutes.groups, id);

// la campanella dice a colpo d'occhio se questo gruppo è silenziato
function paintMute() {
  const btn = $("#muteBtn");
  if (!btn) return;
  const off = mutedAll() || mutedGroup(chatId);
  btn.textContent = off ? "🔕" : "🔔";
  btn.classList.toggle("muted", off);
}

async function loadMutes() {
  try {
    const d = await api("/mutes?device=" + encodeURIComponent(device));
    mutes = { all: d.all ?? null, groups: d.groups || {} };
  } catch {}
  paintMute();
}

function paintMuteSheet() {
  const off = muteTarget === "all" ? mutedAll() : mutedGroup(muteTarget);
  const state = $("#muteState");
  if (state) state.textContent = t(off ? "mute.stateOff" : "mute.stateOn");
  const back = $('[data-mute="off"]');
  if (back) back.hidden = !off;
}

function openMute(scope) {
  muteTarget = scope || "all";
  const all = muteTarget === "all";
  const ttl = $("#muteTitle"), sub = $("#muteSub");
  if (ttl) ttl.textContent = t(all ? "mute.titleAll" : "mute.titleGroup");
  if (sub) sub.textContent = t(all ? "mute.subAll" : "mute.subGroup");
  paintMuteSheet();
  show("mute");
}

async function saveMute(kind) {
  if (!muteTarget) return;
  const body = { device };
  if (muteTarget === "all") body.scope = "all";
  else body.eventId = muteTarget;
  if (kind === "off") body.off = true;
  else body.days = Number(kind);
  try {
    const d = await api("/mutes", { method: "POST", body: JSON.stringify(body) });
    mutes = { all: d.all ?? null, groups: d.groups || {} };
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
    return;
  }
  paintMute();
  hide("mute");
  toast(t(kind === "off" ? "mute.onToast" : "mute.okToast"));
}

let unreadKey = "";

async function loadUnread() {
  try {
    const d = await api("/unread?device=" + encodeURIComponent(device));
    unread = d.events || {};
  } catch {
    return;
  }
  // arrivato qualcosa di nuovo mentre guardi: un colpo di vibrazione, niente popup
  const chiave = JSON.stringify(unread);
  // niente di nuovo: non ridisegno la lista (era il motivo per cui scattava ogni 12 secondi)
  if (chiave === unreadKey) return;
  if (unreadKey && chiave !== unreadKey && !chatOpen) {
    try { navigator.vibrate?.([60, 40, 60]); } catch {}
  }
  unreadKey = chiave;
  renderList();
  if (active) renderDetail(active);
}

function startUnread() {
  loadUnread();
  clearInterval(unreadTimer);
  // con tanta gente dentro, ogni telefonata si paga: 45 secondi bastano e avanzano
  unreadTimer = setInterval(() => {
    if (chatOpen || document.hidden || navigator.onLine === false) return;
    loadUnread();
  }, 45000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !chatOpen) loadUnread();
    // tornando sull'app: se gli avvisi sono permessi ma l'iscrizione è caduta, la rifaccio
    if (!document.hidden) ensurePush();
  });
}

async function openChat(id, title) {
  peek("chat_aperta", title || "");
  chatOpen = true;
  chatId = id;
  chatLast = 0;
  msgReacts = {};
  $("#chatTitle").textContent = title || t("detail.chat");
  $("#chatList").innerHTML = `<p class="muted">${esc(t("home.loading"))}</p>`;
  show("chat");
  ricordaPannello("chat", { ev: id, t: title || "" });
  paintMute();
  loadMutes();
  chatNeedRead = true;
  await loadChat(true);
  clearInterval(chatTimer);
  chatTimer = setInterval(() => {
    // chat chiusa o schermo spento: nessuna richiesta inutile
    if (document.hidden || navigator.onLine === false) return;
    loadChat(false);
  }, 2500);
}

let chatFirma = "";
let chatNeedRead = true;

function stopChat() {
  chatOpen = false;
  chatFirma = "";
  clearInterval(chatTimer);
  chatTimer = null;
  paintTyping([]);
  loadUnread();
}

// "Luca sta scrivendo…": la riga sparisce da sola quando smette
function paintTyping(names) {
  const el = $("#chatTyping");
  if (!el) return;
  const list = (names || []).filter(Boolean);
  if (!list.length) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  // con più di due: "Bruno, Anna e Luca"
  const shown = list.length > 3 ? list.slice(0, 3).concat("…") : list;
  const label =
    shown.length === 1
      ? shown[0]
      : shown.length === 2
        ? `${shown[0]} e ${shown[1]}`
        : `${shown.slice(0, -1).join(", ")} e ${shown[shown.length - 1]}`;
  const scritto = t(list.length === 1 ? "chat.typingOne" : "chat.typingMany", { n: label });
  if (el.textContent !== scritto) el.textContent = scritto;
}

// dico agli altri che sto scrivendo, al massimo ogni due secondi
function pingTyping() {
  if (!chatOpen || !chatId) return;
  const input = $("#chatInput");
  if (!input || !input.value.trim()) return;
  const now = Date.now();
  if (now - typingSentAt < 2000) return;
  typingSentAt = now;
  api(`/events/${chatId}/typing`, {
    method: "POST",
    body: JSON.stringify({ device, name: person?.firstName || "" }),
  }).catch(() => {});
}

function msgHtml(m) {
  const at = new Intl.DateTimeFormat(LOCALES[lang], { hour: "2-digit", minute: "2-digit" }).format(new Date(m.at));
  let body = esc(m.text);
  if (m.kind === "sticker") {
    const s = STICKER_PACK.find((x) => x.id === m.text) || STICKER_PACK[0];
    body = `<span class="sticker">${s.emoji}</span>`;
  }
  return `<div class="msg ${m.mine ? "mine" : ""}" data-id="${m.id}">${m.mine ? "" : `<span class="who">${esc(m.name)}</span>`}${body}<span class="at">${esc(at)}</span></div>`;
}

// disegna i pallini delle reaction sotto ai messaggi
function paintReacts() {
  const box = $("#chatList");
  if (!box) return;
  box.querySelectorAll(".msg").forEach((el) => {
    const list = msgReacts[el.dataset.id] || [];
    let holder = el.querySelector(".reacts");
    if (!list.length) {
      if (holder) holder.remove();
      return;
    }
    if (!holder) {
      holder = document.createElement("div");
      holder.className = "reacts";
      el.appendChild(holder);
    }
    holder.innerHTML = list
      .map((r) => `<button type="button" class="react-chip${r.mine ? " mine" : ""}" data-msg="${esc(el.dataset.id)}" data-emoji="${r.e}">${r.e}${r.n > 1 ? `<b>${r.n}</b>` : ""}</button>`)
      .join("");
  });
}

function closePicker() {
  document.querySelectorAll("#chatList .react-pick").forEach((el) => el.remove());
}

function openPicker(msgEl) {
  closePicker();
  const pick = document.createElement("div");
  pick.className = "react-pick";
  pick.innerHTML = REACT_EMOJI.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join("");
  msgEl.insertAdjacentElement("afterend", pick);
}

async function sendReact(msgId, emoji) {
  try {
    const d = await api(`/events/${chatId}/messages/${msgId}/react`, {
      method: "POST",
      body: JSON.stringify({ device, emoji }),
    });
    msgReacts[msgId] = d.reactions || [];
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
  }
  closePicker();
  paintReacts();
}

// figurine e GIF
function buildStickers() {
  const grid = $("#stickerGrid");
  if (!grid) return;
  grid.innerHTML = STICKER_PACK.map((s) => `<button type="button" data-sticker="${s.id}" aria-label="${s.id}">${s.emoji}</button>`).join("");
}

async function sendMedia(kind, extra) {
  try {
    await api(`/events/${chatId}/messages`, {
      method: "POST",
      body: JSON.stringify({ device, name: person?.firstName || "", kind, ...extra }),
    });
    $("#stickerPad") && ($("#stickerPad").hidden = true);
    await loadChat(false);
  } catch (err) {
    toastErr(err.data?.error || t("chat.err"));
  }
}



async function loadChat(first) {
  if (!chatId || chatBusy) return;
  chatBusy = true;
  try {
    const leggi = chatNeedRead ? "&read=1" : "";
    const data = await api(`/events/${chatId}/messages?device=${encodeURIComponent(device)}&since=${chatLast}${leggi}`);
    chatNeedRead = false;
    unread[chatId] = 0;
    // il pallino sulla barra sparisce appena la chat è davanti agli occhi
    document.querySelectorAll("#chatBtn .unread").forEach((el) => el.remove());
    $("#chatMembers").textContent = t("chat.members", { n: data.members || 0 });
    paintTyping(data.typing || []);
    const box = $("#chatList");
    // scarto quello che è già nello schermo: così non compare due volte
    const fresh = data.messages.filter((m) => !box.querySelector(`.msg[data-id="${m.id}"]`));
    if (first && !fresh.length) {
      box.innerHTML = data.messages.length ? "" : `<p class="muted">${esc(t("chat.empty"))}</p>`;
    }
    if (data.reactions) {
      msgReacts = {};
      for (const r of data.reactions) {
        (msgReacts[r.m] = msgReacts[r.m] || []).push({ e: r.e, n: r.n, mine: r.mine });
      }
    }
    if (fresh.length) {
      // ci sono messaggi nuovi: al prossimo giro segno che li hai visti
      chatNeedRead = true;
      if (box.querySelector(".muted")) box.innerHTML = "";
      box.insertAdjacentHTML("beforeend", fresh.map(msgHtml).join(""));
      chatLast = Math.max(chatLast, fresh[fresh.length - 1].id);
      box.scrollTop = box.scrollHeight;
    }
    paintReacts();
  } catch (err) {
    if (first) $("#chatList").innerHTML = `<p class="muted">${esc(err.data?.error || t("chat.locked"))}</p>`;
  }
  chatBusy = false;
}

async function sendChat(e) {
  e.preventDefault();
  const input = $("#chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  if (input.tagName === "TEXTAREA") input.style.height = "auto";
  try {
    await api(`/events/${chatId}/messages`, { method: "POST", body: JSON.stringify({ text, device, name: person?.firstName || "" }) });
    peek("messaggio", (active && active.event ? active.event.title : "") + " · " + text.slice(0, 50));
    typingSentAt = 0;
    paintTyping([]);
    await loadChat(false);
  } catch (err) {
    toastErr(err.data?.error || t("chat.err"));
    input.value = text;
  }
}

function renderChat() {
  chatLast = 0;
  chatNeedRead = true;
  loadChat(true);
}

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
/* ---------- registrazione ---------- */
let regCityAuto = "";
let regCityBusy = null;

function bindRegCity() {
  const inp = $("#regCity");
  if (!inp || inp.dataset.bound === "1") return;
  inp.dataset.bound = "1";
  inp.addEventListener("input", () => {
    inp.dataset.touched = "1";
  });
}

// la città la prende da dove sei: posizione precisa (se c'è) oppure dalla rete
async function trovaCittaRegistrazione() {
  let pos = typeof myPos !== "undefined" && myPos ? myPos : null;
  if (!pos && navigator.geolocation) {
    pos = await new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      try {
        navigator.geolocation.getCurrentPosition(
          (p) => fin({ lat: p.coords.latitude, lng: p.coords.longitude }),
          () => fin(null),
          { enableHighAccuracy: false, timeout: 4500, maximumAge: 600000 }
        );
      } catch { fin(null); }
      setTimeout(() => fin(null), 5000);
    });
  }
  let nome = "";
  try {
    const r = await api(pos ? `/where?lat=${pos.lat.toFixed(5)}&lng=${pos.lng.toFixed(5)}` : "/where");
    nome = String((r && (r.town || r.city || r.prov)) || "").trim();
  } catch {}
  if (!nome && typeof myTown !== "undefined" && myTown) {
    nome = String(myTown).split(",").pop().trim();
  }
  return nome;
}

async function cittaRegistrazione(forza) {
  const inp = $("#regCity");
  if (!inp) return "";
  if (!forza && inp.dataset.touched === "1") return inp.value.trim();
  if (!inp.value.trim() || inp.value.trim() === regCityAuto) {
    if (!regCityBusy) {
      regCityBusy = trovaCittaRegistrazione().finally(() => { regCityBusy = null; });
    }
    const nome = await regCityBusy;
    if (nome && inp.dataset.touched !== "1") {
      inp.value = nome;
      regCityAuto = nome;
    }
  }
  return inp.value.trim();
}

function openRegister() {
  const f = $("#regForm");
  bindRegCity();
  if (person) {
    f.firstName.value = person.firstName || "";
    f.lastName.value = person.lastName || "";
    f.email.value = person.email || "";
    f.phone.value = person.phone || "";
    f.age.value = person.age || "";
    if (person.city && !f.city.value.trim()) f.city.value = person.city;
  }
  // niente Catania fissa: se il campo è vuoto riempie la città vera appena la trova
  if (!f.city.value.trim()) cittaRegistrazione().catch(() => {});
  $("#regError").hidden = true;
  show("register");
}

function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v); }
function validPhone(v) { return /^\+?[0-9\s.\-()]{8,18}$/.test(v); }

async function submitRegister(e) {
  e.preventDefault();
  const f = $("#regForm");
  const err = $("#regError");
  const btn = $("#regBtn");
  if (!f.city.value.trim()) await cittaRegistrazione();
  const citta = f.city.value.trim();
  const data = {
    firstName: f.firstName.value.trim(),
    lastName: f.lastName.value.trim(),
    email: f.email.value.trim().toLowerCase(),
    phone: f.phone.value.trim(),
    age: Number(f.age.value),
    sex: f.sex.value,
    password: f.password.value,
    city: citta,
    consent: f.consent.checked,
    interests: onb.interests || [],
    categories: onb.categories || [],
    goals: (onb.goals || []).map(label),
    meet: (onb.meet || []).map(label),
    outings: (onb.outings || []).map(label),
    locale: lang,
    device,
  };
  let bad = "";
  if (!data.firstName || !data.lastName) bad = t("reg.err");
  else if (!validEmail(data.email)) bad = t("reg.errEmail");
  else if (!validPhone(data.phone)) bad = t("reg.errPhone");
  else if (!(data.age >= 18 && data.age <= 99)) bad = t("reg.errAge");
  else if (!data.password || data.password.length < 8) bad = t("reg.errPassword");
  else if (!citta) { bad = "Scrivi la città dove vivi."; data.city = "Catania"; }
  if (bad) {
    err.textContent = bad;
    err.hidden = false;
    sendFriction("errore_campo", bad.slice(0, 50));
    return;
  }
  btn.disabled = true;
  btn.textContent = t("common.sending");
  try {
    const res = await api("/register", { method: "POST", body: JSON.stringify(data) });
    person = res.person ? { ...res.person, device } : { ...data, photo: "", bio: "", lookingFor: "", done: "" };
    regOpenedAt = 0;
    save(K.person, person);
    save(K.onb, onb);
    syncMe();
    paintOwner();
    hide("register");
    toast(t("toast.registered"));
    openWelcome(true);
  } catch (e2) {
    if (e2.data?.emailTaken) { hide("register"); openLogin(data.email); return; }
    err.textContent = e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("reg.submit");
  }
}
/* ---------- accesso ---------- */
function openLogin(mail) {
  const f = $("#loginForm");
  if (mail) f.email.value = mail;
  $("#loginError").hidden = true;
  show("login");
}

let resetToken = "";

function openForgot(mail) {
  const f = $("#forgotForm");
  if (!f) return;
  if (mail) f.email.value = mail;
  $("#forgotError").hidden = true;
  $("#forgotDone").hidden = true;
  $("#forgotSubmit").hidden = false;
  show("forgot");
}

async function submitForgot(e) {
  e.preventDefault();
  const f = $("#forgotForm");
  const err = $("#forgotError");
  const btn = $("#forgotSubmit");
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    const r = await api("/forgot", { method: "POST", body: JSON.stringify({ email: f.email.value.trim().toLowerCase() }) });
    btn.hidden = true;
    const done = $("#forgotDone");
    done.hidden = false;
    if (r && r.link) {
      done.innerHTML = `${esc(t("forgot.link"))} <a class="tiny" href="${esc(r.link)}">${esc(t("forgot.open"))}</a>`;
    } else if (r && r.known === false) {
      done.innerHTML = esc(t("forgot.none"));
    } else if (r && r.mail === false) {
      done.innerHTML = `${esc(t("forgot.off"))} <a href="mailto:christianguarrera@gmail.com">christianguarrera@gmail.com</a>`;
    } else {
      done.innerHTML = esc(t("forgot.done"));
    }
  } catch (e2) {
    err.textContent = e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("forgot.send");
  }
}

function openReset(token) {
  if (!token) return;
  resetToken = token;
  const err = $("#resetError");
  if (err) err.hidden = true;
  show("reset");
}

async function submitReset(e) {
  e.preventDefault();
  const f = $("#resetForm");
  const err = $("#resetError");
  const btn = $("#resetSubmit");
  err.hidden = true;
  if (f.password.value !== f.password2.value) {
    err.textContent = t("reset.mismatch");
    err.hidden = false;
    return;
  }
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    await api("/reset", { method: "POST", body: JSON.stringify({ token: resetToken, password: f.password.value }) });
    hide("reset");
    resetToken = "";
    history.replaceState(null, "", location.pathname);
    toast(t("reset.done"));
    openLogin();
  } catch (e2) {
    err.textContent = e2.data?.error === "Link scaduto o già usato. Chiedine un altro." ? t("reset.bad") : e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("reset.send");
  }
}

async function submitLogin(e) {
  e.preventDefault();
  const f = $("#loginForm");
  const err = $("#loginError");
  const btn = $("#loginSubmit");
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    const r = await api("/login", {
      method: "POST",
      body: JSON.stringify({ email: f.email.value.trim().toLowerCase(), password: f.password.value, device }),
    });
    person = { ...r.person, device };
    save(K.person, person);
    if (r.owner) localStorage.setItem(OWNER_TOKEN_KEY, r.owner);
    syncMe();
    try { askPushSoon(); } catch {}
    paintOwner();
    hide("login");
    f.password.value = "";
    toast(t("reg.done"));
    if (!localStorage.getItem("fuori.welDone")) openWelcome();
    loadEvents(true);
  } catch (e2) {
    err.textContent = e2.data?.error || t("login.err");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("login.enter");
  }
}

async function logout() {
  if (!confirm(t("prof.logoutConfirm"))) return;
  try {
    await api("/logout", { method: "POST", body: JSON.stringify({ device }) });
  } catch {}
  person = null;
  localStorage.removeItem(K.person);
  syncMe();
  paintOwner();
  hide("profile");
  toast(t("prof.logout"));
  loadEvents(true);
}

/* ---------- profilo ---------- */
function renderPhotoBad() {
  const box = $("#photoBadBox");
  if (box) box.hidden = !person?.photoBad;
}

function renderProfileBadges() {
  renderPhotoBad();
  const box = $("#profileBadges");
  if (!box) return;
  box.innerHTML =
    `<span class="badge ${person?.photo ? "ok" : "todo"}">${esc(person?.photo ? t("prof.withPhoto") : t("prof.noPhoto"))}</span>` +
    (person?.verified
      ? `<span class="badge ok">${esc(t("badge.verified"))}</span>`
      : person?.facePending
      ? `<span class="badge todo">${esc(t("verify.pending"))}</span>`
      : "") +
    // v687: il livello del club si vede anche qui
    (typeof clubBadgeHtml === "function" ? clubBadgeHtml() : "");
}

// il nome sta su un solo rigo se ci entra, anche rimpicciolendolo un po'.
// Solo i nomi molto lunghi vanno su due righe. La spunta resta allineata al primo rigo.
function fitProfileName() {
  const el = $("#profileName");
  if (!el) return;
  const txt = el.querySelector(".pn-text");
  if (!txt || !el.offsetParent) return;
  el.classList.remove("oneline", "wrap2");
  el.style.fontSize = "20px";
  const lineCount = () => {
    const rects = [...txt.getClientRects()].filter((r) => r.width > 1);
    return new Set(rects.map((r) => Math.round(r.top))).size || 1;
  };
  // prima prova: tutto su un rigo
  el.classList.add("oneline");
  let size = 20;
  while (size > 14 && el.scrollWidth > el.clientWidth + 1) {
    size -= 0.5;
    el.style.fontSize = size + "px";
  }
  if (el.scrollWidth <= el.clientWidth + 1) return;
  // nome molto lungo: fino a due righe
  el.classList.remove("oneline");
  el.classList.add("wrap2");
  size = 17;
  el.style.fontSize = size + "px";
  while ((lineCount() > 2 || el.scrollWidth > el.clientWidth + 1) && size > 11) {
    size -= 0.5;
    el.style.fontSize = size + "px";
  }
}

function openProfile() {
  if (!person) { openRegister(); return; }
  const set = (sel, v) => { const el = $(sel); if (el) el.value = v || ""; };
  const nomeCompleto = [person.firstName, person.lastName].filter(Boolean).join(" ") || t("prof.title");
  const paroleNome = nomeCompleto.split(/\s+/).filter(Boolean);
  const ultimaParola = paroleNome.pop() || "";
  const primeParole = paroleNome.map(esc).join(" ");
  const spuntaBlu = person.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : "";
  $("#profileName").innerHTML =
    `<span class="pn-text">${primeParole ? primeParole + " " : ""}<span class="pn-last">${esc(ultimaParola)}</span></span>${spuntaBlu}`;
  set("#profileBio", person.bio);
  set("#profileLooking", person.lookingFor);
  set("#profileDone", person.done);
  set("#profileAge", person.age);
  $("#profileSex").value = person.sex || "n";
  const pz = $("#profileZodiac"); if (pz) pz.value = person.zodiac || "";
  // v709: la scheda più ricca, come in un profilo vero
  set("#profileJob", person.job);
  set("#profileEducation", person.education);
  set("#profileHometown", person.hometown);
  set("#profileHeight", person.height ? String(person.height) : "");
  set("#profileSport", person.sport);
  set("#profileSchool", person.school);
  set("#profileAlcohol", person.alcohol);
  set("#profileSmoking", person.smoking);
  set("#profileChildren", person.children);
  set("#profileFamily", person.family);
  set("#profilePolitics", person.politics);
  set("#profileReligion", person.religion);
  const img = $("#profilePhoto");
  if (person.photo) { img.src = person.photo; img.style.display = "block"; } else { img.removeAttribute("src"); img.style.display = "none"; }
  photoEditIdx = -1;
  pfSavingPhoto = false;
  window.__pfPhotoNoClick = false;
  renderProfilePhotos();
  renderProfileBadges();
  if (typeof paintProfileScelte === "function") paintProfileScelte();
  else if (typeof paintProfileHobby === "function") paintProfileHobby();
  caricaMioProfilo();
  if (typeof clubLoad === "function") clubLoad();
  show("profile");
  // il pannello deve essere visibile per misurare il nome
  requestAnimationFrame(() => fitProfileName());
  ricordaPannello("profile");
}

async function saveProfile() {
  if (!person) return;
  const body = {
    email: person.email,
    bio: $("#profileBio").value.trim(),
    lookingFor: $("#profileLooking").value.trim(),
    done: $("#profileDone").value.trim(),
    age: Number($("#profileAge").value) || null,
    sex: $("#profileSex").value,
    zodiac: ($("#profileZodiac") && $("#profileZodiac").value) || "",
    job: ($("#profileJob") && $("#profileJob").value.trim()) || "",
    education: ($("#profileEducation") && $("#profileEducation").value.trim()) || "",
    hometown: ($("#profileHometown") && $("#profileHometown").value.trim()) || "",
    height: Number($("#profileHeight") && $("#profileHeight").value) || null,
    sport: ($("#profileSport") && $("#profileSport").value) || "",
    school: ($("#profileSchool") && $("#profileSchool").value) || "",
    alcohol: ($("#profileAlcohol") && $("#profileAlcohol").value) || "",
    smoking: ($("#profileSmoking") && $("#profileSmoking").value) || "",
    children: ($("#profileChildren") && $("#profileChildren").value) || "",
    family: ($("#profileFamily") && $("#profileFamily").value) || "",
    politics: ($("#profilePolitics") && $("#profilePolitics").value) || "",
    religion: ($("#profileReligion") && $("#profileReligion").value) || "",
    device,
  };
  try {
    await api("/profile", { method: "POST", body: JSON.stringify(body) });
    person = { ...person, ...body };
    save(K.person, person);
    toast(t("prof.saved"));
    hide("profile");
    if (active) openDetail(active.event.id);
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
  }
}

let cropState = null;
let cropReturn = "profile";
let photoAskPer = "main";

// il pannello per la foto: principale (viso) oppure una delle altre del profilo
function openPhotoAsk(target) {
  photoAskPer = target === "extra" ? "extra" : "main";
  const h = $("#photoAskTitle"), p = $("#photoAskSub");
  const extra = photoAskPer === "extra";
  if (h) h.textContent = extra || !person?.photo ? "Aggiungi una foto" : "Cambia la foto";
  if (p) p.textContent = extra
    ? "Scegli come aggiungere la nuova foto al profilo."
    : "Scegli come prendere la nuova foto del viso.";
  show("photoAsk");
}

function openPhotoAlbum() {
  if (!person) return;
  photoEditIdx = -1;
  pfSavingPhoto = false;
  window.__pfPhotoNoClick = false;
  albumIndex = 0;
  renderProfilePhotos();
  show("photoAlbum");
  requestAnimationFrame(() => {
    centraFotoAlbum(0);
    aggiornaPagerAlbum();
  });
}

let photoEditIdx = -1;
let albumIndex = 0;
let pfDragDa = -1;
let pfDragSu = -1;
let pfLongTimer = null;
let pfLongFired = false;
let pfSavingPhoto = false;
let pfPressX = 0;
let pfPressY = 0;

// tutte le foto del profilo: prima la principale, poi le altre
function profilePhotoList() {
  const out = [];
  if (person?.photo) out.push(person.photo);
  for (const u of person?.photos || []) if (u && !out.includes(u)) out.push(u);
  return out;
}

// applica la risposta del server: foto principale, elenco e ordine
function applyProfilePhotos(result) {
  if (!person || !result) return;
  if (Object.prototype.hasOwnProperty.call(result, "photo")) person.photo = result.photo || "";
  if (Array.isArray(result.photos)) {
    const viste = new Set();
    person.photos = result.photos
      .filter((u) => u && u !== person.photo && !viste.has(u) && (viste.add(u), true))
      .slice(0, 8);
  }
  save(K.person, person);
  const img = $("#profilePhoto");
  if (img) {
    if (person.photo) { img.src = person.photo; img.style.display = "block"; }
    else { img.removeAttribute("src"); img.style.display = "none"; }
  }
  renderProfileBadges();
  renderProfilePhotos();
  if (typeof syncMe === "function") { try { syncMe(); } catch {} }
}

function aggiornaPagerAlbum() {
  const pager = $("#profileAlbumPager"), dots = $("#profileAlbumDots"), pos = $("#profileAlbumPos");
  if (!pager || !dots || !pos) return;
  const lista = profilePhotoList();
  const n = lista.length;
  pager.hidden = n === 0 || photoEditIdx >= 0;
  if (pager.hidden) return;
  const suAggiungi = albumIndex >= n;
  dots.hidden = n < 2;
  dots.innerHTML = lista.map((_, i) => `<i${!suAggiungi && i === Math.min(albumIndex, n - 1) ? ' class="on"' : ""}></i>`).join("");
  pos.textContent = suAggiungi ? "Aggiungi" : `${Math.min(albumIndex, n - 1) + 1} / ${n}`;
}

function centraFotoAlbum(i) {
  const grid = $("#profilePhotosGrid"), album = $("#photoAlbum");
  if (!grid || !album || album.hidden) return;
  const cards = [...grid.children];
  if (!cards.length) return;
  const card = cards[Math.max(0, Math.min(cards.length - 1, Number(i) || 0))];
  if (!card) return;
  const gr = grid.getBoundingClientRect(), cr = card.getBoundingClientRect();
  if (!gr.width) return;
  const target = grid.scrollLeft + (cr.left - gr.left) - (grid.clientWidth - cr.width) / 2;
  grid.scrollLeft = Math.max(0, target);
}

function renderProfilePhotos() {
  const grid = $("#profilePhotosGrid");
  if (!grid) return;
  const lista = profilePhotoList();
  if (photoEditIdx >= lista.length) photoEditIdx = lista.length ? lista.length - 1 : -1;
  const editing = photoEditIdx >= 0;
  const count = $("#profilePhotosCount");
  if (count) count.textContent = `${lista.length}/9`;
  grid.classList.toggle("editing", editing);
  grid.classList.toggle("empty", lista.length === 0);
  grid.oncontextmenu = (e) => e.preventDefault();
  const parts = [];
  lista.forEach((u, i) => {
    const picked = editing && i === photoEditIdx;
    parts.push(`<div class="pf-photo-wrap${picked ? " picked" : ""}">
      <button type="button" class="pf-photo${i === 0 ? " main" : ""}${picked ? " picked" : ""}" data-photo="${esc(u)}" data-photo-index="${i}" aria-label="${i === 0 ? "Foto principale" : "Foto del profilo"} ${i + 1} di ${lista.length}">
        <img src="${esc(u)}" alt="${i === 0 ? "Foto principale" : "Foto del profilo"}" loading="lazy" decoding="async">
        ${lista.length > 1 ? `<span class="pf-photo-drag" data-drag-index="${i}" aria-hidden="true">≡</span>` : ""}
        ${i === 0 ? '<span class="pf-photo-tag">Principale</span>' : ""}
        ${picked ? '<span class="pf-photo-picked" aria-hidden="true">✎</span>' : ""}
      </button>
    </div>`);
  });
  if (lista.length < 9) {
    const etichetta = lista.length ? "Aggiungi" : "Aggiungi una foto";
    parts.push(`<button type="button" class="pf-photo pf-photo-add" id="profileAddPhoto" aria-label="${etichetta}"><span aria-hidden="true">+</span><b>${etichetta}</b></button>`);
  }
  grid.innerHTML = parts.join("");
  grid.querySelectorAll("[data-photo]").forEach((b) => {
    const idx = Number(b.dataset.photoIndex);
    b.onclick = (e) => {
      if (window.__pfPhotoNoClick) { e.preventDefault(); e.stopPropagation(); return; }
      if (photoEditIdx >= 0) { window.__pfSelectPhoto(b.dataset.photo); return; }
      // toccando la foto si apre per intero, con le frecce per le altre
      const img = b.querySelector("img");
      if (img) vediFoto(b.dataset.photo, img.alt || "", img);
    };
    b.addEventListener("pointerdown", (e) => iniziaPressioneFoto(e, idx));
  });
  grid.querySelectorAll(".pf-photo-drag").forEach((h) => {
    h.addEventListener("pointerdown", (e) => iniziaTrascinaFoto(e, Number(h.dataset.dragIndex)));
  });
  if (!grid.dataset.albumScroll) {
    grid.dataset.albumScroll = "1";
    let raf = 0;
    grid.addEventListener("scroll", () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const cards = [...grid.children];
        if (!cards.length) return;
        const gr = grid.getBoundingClientRect();
        const mid = gr.left + gr.width / 2;
        let best = 0, bestD = Infinity;
        cards.forEach((c, i) => {
          const r = c.getBoundingClientRect();
          const d = Math.abs(r.left + r.width / 2 - mid);
          if (d < bestD) { bestD = d; best = i; }
        });
        if (best !== albumIndex) {
          albumIndex = best;
          aggiornaPagerAlbum();
        }
      });
    }, { passive: true });
  }
  const add = $("#profileAddPhoto");
  if (add) add.onclick = () => {
    if (window.__pfPhotoNoClick) return;
    if (!person?.photo) { openPhotoAsk("main"); return; }
    if (profilePhotoList().length >= 9) { toast("Puoi mettere al massimo 9 foto nel profilo."); return; }
    openPhotoAsk("extra");
  };
  const tools = $("#profilePhotoTools");
  if (tools) tools.hidden = !editing;
  const msg = $("#profilePhotoToolsMsg");
  if (msg) msg.textContent = editing ? `Foto ${photoEditIdx + 1} di ${lista.length}` : "Sposta o elimina";
  const left = $("#pfMoveLeft");
  const right = $("#pfMoveRight");
  const del = $("#pfDeletePhoto");
  const done = $("#pfDoneEdit");
  if (left) { left.disabled = !editing || photoEditIdx <= 0 || pfSavingPhoto; left.onclick = () => muoviFoto(-1); }
  if (right) { right.disabled = !editing || photoEditIdx >= lista.length - 1 || pfSavingPhoto; right.onclick = () => muoviFoto(1); }
  if (del) { del.disabled = !editing || pfSavingPhoto; del.onclick = () => { const u = profilePhotoList()[photoEditIdx]; if (u) removeExtraPhoto(u); }; }
  if (done) { done.disabled = pfSavingPhoto; done.onclick = () => { photoEditIdx = -1; albumIndex = Math.max(0, Math.min(albumIndex, profilePhotoList().length - 1)); renderProfilePhotos(); }; }
  aggiornaPagerAlbum();
  if (!$("#photoAlbum").hidden) requestAnimationFrame(() => centraFotoAlbum(photoEditIdx >= 0 ? photoEditIdx : albumIndex));
}

async function removeExtraPhoto(url) {
  if (!person || !url || pfSavingPhoto) return;
  const editing = photoEditIdx >= 0;
  const eraIdx = Math.max(0, profilePhotoList().indexOf(url));
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photo/remove", { method: "POST", body: JSON.stringify({ email: person.email, photo: url, device }) });
    pfSavingPhoto = false;
    applyProfilePhotos(r);
    const resto = profilePhotoList();
    photoEditIdx = editing && resto.length ? Math.min(eraIdx, resto.length - 1) : -1;
    albumIndex = Math.max(0, Math.min(eraIdx, Math.max(0, resto.length - 1)));
    renderProfilePhotos();
    toast("Foto tolta.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

async function muoviFoto(dir) {
  if (!person || pfSavingPhoto || photoEditIdx < 0) return;
  const lista = profilePhotoList();
  const j = photoEditIdx + dir;
  if (j < 0 || j >= lista.length) return;
  const nuova = lista.slice();
  [nuova[photoEditIdx], nuova[j]] = [nuova[j], nuova[photoEditIdx]];
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photos/order", { method: "POST", body: JSON.stringify({ email: person.email, device, order: nuova }) });
    pfSavingPhoto = false;
    photoEditIdx = j;
    albumIndex = j;
    applyProfilePhotos(r);
    const resto = profilePhotoList();
    if (photoEditIdx >= resto.length) photoEditIdx = resto.length - 1;
    renderProfilePhotos();
    toast("Ordine delle foto salvato.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

// riordino trascinando le due linee ≡: la foto prende il posto di quella su cui la lasci
async function riordinaFoto(da, su) {
  if (!person || pfSavingPhoto) return;
  const lista = profilePhotoList();
  if (da < 0 || su < 0 || da >= lista.length || su >= lista.length || da === su) return;
  const nuova = lista.slice();
  const [spostata] = nuova.splice(da, 1);
  nuova.splice(su, 0, spostata);
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photos/order", { method: "POST", body: JSON.stringify({ email: person.email, device, order: nuova }) });
    pfSavingPhoto = false;
    applyProfilePhotos(r);
    const dopo = profilePhotoList();
    if (dopo.join("|") !== nuova.join("|")) {
      person.photo = nuova[0] || "";
      person.photos = nuova.slice(1);
      save(K.person, person);
      const img = $("#profilePhoto");
      if (img) {
        if (person.photo) { img.src = person.photo; img.style.display = "block"; }
        else { img.removeAttribute("src"); img.style.display = "none"; }
      }
    }
    albumIndex = Math.max(0, Math.min(su, profilePhotoList().length - 1));
    photoEditIdx = -1;
    renderProfilePhotos();
    toast("Ordine delle foto salvato.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

function fineTrascinaFoto() {
  document.querySelectorAll(".pf-photo-wrap.dragging,.pf-photo-wrap.drag-over").forEach((w) => w.classList.remove("dragging", "drag-over"));
  document.body.classList.remove("pf-reordering");
}

function iniziaTrascinaFoto(e, idx) {
  if (!person || pfSavingPhoto) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (profilePhotoList().length < 2) return;
  e.preventDefault();
  e.stopPropagation();
  window.__pfPhotoNoClick = true;
  pfDragDa = idx;
  pfDragSu = idx;
  const wrap = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest(".pf-photo-wrap") : null;
  if (wrap) wrap.classList.add("dragging");
  document.body.classList.add("pf-reordering");
  try { if (navigator.vibrate) navigator.vibrate(8); } catch {}
}

document.addEventListener("pointermove", (e) => {
  if (pfDragDa < 0) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const wrap = el && el.closest ? el.closest("#profilePhotosGrid .pf-photo-wrap") : null;
  document.querySelectorAll("#profilePhotosGrid .pf-photo-wrap.drag-over").forEach((w) => { if (w !== wrap) w.classList.remove("drag-over"); });
  if (!wrap) return;
  const b = wrap.querySelector("[data-photo-index]");
  if (!b) return;
  const i = Number(b.dataset.photoIndex);
  if (!Number.isFinite(i)) return;
  pfDragSu = i;
  wrap.classList.toggle("drag-over", i !== pfDragDa);
}, { passive: true });

document.addEventListener("pointerup", () => {
  if (pfDragDa < 0) return;
  const da = pfDragDa, su = pfDragSu;
  pfDragDa = -1;
  pfDragSu = -1;
  fineTrascinaFoto();
  setTimeout(() => { window.__pfPhotoNoClick = false; }, 320);
  if (da !== su) riordinaFoto(da, su);
});

document.addEventListener("pointercancel", () => {
  if (pfDragDa < 0) return;
  pfDragDa = -1;
  pfDragSu = -1;
  fineTrascinaFoto();
  setTimeout(() => { window.__pfPhotoNoClick = false; }, 320);
});

// pressione prolungata su una foto: si entra in modifica per spostarla o toglierla
function iniziaPressioneFoto(e, idx) {
  if (!person) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (photoEditIdx >= 0) return;
  pfPressX = e.clientX;
  pfPressY = e.clientY;
  clearTimeout(pfLongTimer);
  window.__pfPhotoNoClick = false;
  pfLongFired = false;
  pfLongTimer = setTimeout(() => {
    pfLongTimer = null;
    pfLongFired = true;
    window.__pfPhotoNoClick = true;
    const lista = profilePhotoList();
    if (!lista.length) return;
    photoEditIdx = Math.min(idx, lista.length - 1);
    albumIndex = photoEditIdx;
    try { if (navigator.vibrate) navigator.vibrate(14); } catch {}
    renderProfilePhotos();
  }, 480);
}

function finePressioneFoto() {
  if (pfLongTimer) { clearTimeout(pfLongTimer); pfLongTimer = null; }
  if (pfLongFired) {
    pfLongFired = false;
    setTimeout(() => { window.__pfPhotoNoClick = false; }, 420);
  }
}

document.addEventListener("pointerup", finePressioneFoto);
document.addEventListener("pointercancel", finePressioneFoto);
document.addEventListener("pointermove", (e) => {
  if (!pfLongTimer) return;
  if (Math.abs(e.clientX - pfPressX) > 10 || Math.abs(e.clientY - pfPressY) > 10) {
    clearTimeout(pfLongTimer);
    pfLongTimer = null;
  }
}, { passive: true });
window.__pfSelectPhoto = (url) => {
  if (!person || photoEditIdx < 0) return;
  const i = profilePhotoList().indexOf(url);
  if (i < 0) return;
  photoEditIdx = i;
  albumIndex = i;
  renderProfilePhotos();
};

async function sendExtraPhoto(dataUrl) {
  if (!person) return;
  try {
    const r = await api("/profile/photo", { method: "POST", body: JSON.stringify({ email: person.email, data: dataUrl, device, extra: true }) });
    photoEditIdx = -1;
    applyProfilePhotos({ photos: r.photos });
    albumIndex = Math.max(0, profilePhotoList().length - 1);
    renderProfilePhotos();
    toast("Foto aggiunta.");
  } catch (err) {
    toastErr(err.data?.error || t("prof.photoErr"));
  }
}

function openCrop(file, target) {
  if (!person) return;
  const fr = new FileReader();
  fr.onerror = () => toast(t("prof.photoErr"));
  fr.onload = () => {
    const img = new Image();
    img.onerror = () => toast(t("prof.photoErr"));
    img.onload = async () => {
      cropState = { img, z: 1, ox: 0, oy: 0, target: target === "extra" ? "extra" : "main" };
      const zoom = $("#cropZoom");
      if (zoom) zoom.value = "1";
      // il ritaglio torna al pannello da cui è partito: l'album oppure il profilo
      cropReturn = openSheets.has("photoAlbum") ? "photoAlbum" : "profile";
      show("crop");
      requestAnimationFrame(() => drawCrop());
      // se il telefono sa trovarmi la faccia, la metto al centro e la ingrandisco io:
      // così nella foto profilo si vede la faccia, non una figura intera a caso
      try {
        if ("FaceDetector" in window) {
          const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
          const volti = await fd.detect(img);
          const bb = volti && volti[0] && volti[0].boundingBox;
          const c = $("#cropCanvas");
          if (bb && c && bb.height > 8) {
            const base = Math.max(c.width / img.width, c.height / img.height);
            // la faccia deve occupare circa metà del riquadro
            const s = (c.width * 0.5) / bb.height;
            const z = Math.min(3, Math.max(1, s / base));
            cropState.z = Math.round(z * 100) / 100;
            const k = base * cropState.z;
            cropState.ox = c.width / 2 - (bb.x + bb.width / 2) * k;
            cropState.oy = c.height / 2 - (bb.y + bb.height / 2) * k;
            if (zoom) zoom.value = String(cropState.z);
            drawCrop();
          }
        }
      } catch {}
    };
    img.src = fr.result;
  };
  fr.readAsDataURL(file);
}

function cropGeom() {
  const c = $("#cropCanvas");
  const W = c.width;
  const H = c.height;
  const { img, z } = cropState;
  const base = Math.max(W / img.width, H / img.height);
  const s = base * z;
  const w = img.width * s;
  const h = img.height * s;
  const mx = Math.max(0, (w - W) / 2);
  const my = Math.max(0, (h - H) / 2);
  cropState.ox = Math.min(mx, Math.max(-mx, cropState.ox || 0));
  cropState.oy = Math.min(my, Math.max(-my, cropState.oy || 0));
  return { W, H, w, h, x: (W - w) / 2 + cropState.ox, y: (H - h) / 2 + cropState.oy };
}

function drawCrop() {
  if (!cropState) return;
  const c = $("#cropCanvas");
  const ctx = c.getContext("2d");
  const g = cropGeom();
  ctx.fillStyle = "#0d0d0d";
  ctx.fillRect(0, 0, g.W, g.H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cropState.img, g.x, g.y, g.w, g.h);
}

async function confirmCrop() {
  if (!cropState) return;
  const btn = $("#cropOk");
  btn.disabled = true;
  btn.textContent = t("crop.working");
  try {
    const OUT = 720;
    const g = cropGeom();
    const k = OUT / g.W;
    const out = document.createElement("canvas");
    out.width = OUT;
    out.height = OUT;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cropState.img, g.x * k, g.y * k, g.w * k, g.h * k);
    const dataUrl = out.toDataURL("image/jpeg", 0.92);
    const target = cropState.target === "extra" ? "extra" : "main";
    cropState = null;
    hide("crop");
    if (target === "extra") await sendExtraPhoto(dataUrl);
    else await sendPhoto(dataUrl);
  } catch (err) {
    toastErr(err.data?.error || t("prof.photoErr"));
  } finally {
    btn.disabled = false;
    btn.textContent = t("crop.ok");
  }
}

// dice a voce alta che la foto si sta caricando, così non sembra che non sia successo niente
function photoState(testo) {
  let el = document.getElementById("photoState");
  if (!el) {
    el = document.createElement("p");
    el.id = "photoState";
    el.className = "hint";
    const img = $("#profilePhoto");
    const dove = img && img.parentElement ? img.parentElement : document.querySelector("#profile .sheet-in");
    if (dove) dove.appendChild(el);
  }
  el.textContent = testo;
  el.hidden = false;
  return el;
}

async function sendPhoto(dataUrl) {
  const stato = photoState("Sto caricando la foto…");
  try {
    const r = await api("/profile/photo", { method: "POST", body: JSON.stringify({ email: person.email, data: dataUrl, device }) });
    person.photo = r.photo;
    person.photoBad = false;
    // foto nuova = la verifica va rifatta su questa foto
    person.verified = false;
    person.facePending = false;
    save(K.person, person);
    const img = $("#profilePhoto");
    img.src = person.photo;
    img.style.display = "block";
    renderProfilePhotos();
    vShotData = "";
    const vImg = $("#vShot");
    if (vImg) vImg.hidden = true;
    syncMe();
    paintOwner();
    renderProfileBadges();
    paintVerify();
    if (stato) stato.textContent = "Foto caricata. Ora verifica il viso: due minuti e sei a posto.";
    toast(t("prof.photoVerify"));
    avvisoLungo(
      "Foto caricata, manca la verifica",
      "Adesso fai la verifica del viso: è un selfie veloce. Senza la verifica non puoi creare eventi né partecipare.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
    refreshMe();
  } catch (err) {
    if (stato) stato.textContent = err.data?.error || "Non sono riuscito a caricarla: riprova.";
    if (err.status === 400 && /persona vera/i.test(String(err.data?.error || ""))) {
      person.photoBad = true;
      save(K.person, person);
      renderProfileBadges();
    }
    toastErr(err.data?.error || t("prof.photoErr"));
  }
}

function shrink(file, max, quality) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/* ---------- errori: l'app se ne accorge e li manda al padrone ---------- */
const erroriMandati = new Set();

function mandaErrore(msg, where) {
  try {
    const testo = String(msg || "").slice(0, 280);
    if (testo.length < 4) return;
    const firma = testo.slice(0, 100) + "|" + String(where || "");
    if (erroriMandati.has(firma)) return;
    erroriMandati.add(firma);
    fetch("/api/error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        msg: testo,
        where: String(where || ""),
        path: location.pathname + location.hash,
        version: VERSION,
        device,
        email: person?.email || "",
      }),
    }).catch(() => {});
  } catch {}
}

window.addEventListener("error", (e) => {
  if (!e || !e.message) return;
  const dove = e.filename ? String(e.filename).split("/").pop() + ":" + (e.lineno || 0) : "";
  mandaErrore(e.message, dove);
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e && e.reason;
  mandaErrore(r && (r.message || r), "promise");
});

/* ---------- pareri ---------- */
async function submitFeedback(e) {
  e.preventDefault();
  const text = $("#fbText").value.trim();
  const err = $("#fbError");
  err.hidden = true;
  if (text.length < 3) { err.textContent = t("fb.err"); err.hidden = false; return; }
  const btn = $("#fbBtn");
  btn.disabled = true;
  try {
    await api("/feedback", {
      method: "POST",
      body: JSON.stringify({
        text,
        email: $("#fbEmail").value.trim(),
        kind: $("#fbKind").value,
        path: location.pathname + location.hash,
        device,
      }),
    });
    $("#fbText").value = "";
    hide("feedback");
    toast(t("fb.ok"));
  } catch {
    err.textContent = t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- glossario: cosa vuol dire quella parola ---------- */
let glossario = {};

async function loadGlossario() {
  if (Object.keys(glossario).length) return glossario;
  try {
    const cached = localStorage.getItem("fuori.gloss");
    if (cached) {
      const preso = JSON.parse(cached);
      // vale solo se è della versione attuale: le spiegazioni nuove devono arrivare
      if (preso && preso.v === VERSION && preso.g) glossario = preso.g || {};
      else localStorage.removeItem("fuori.gloss");
    }
    if (Object.keys(glossario).length) return glossario;
  } catch {}
  try {
    const r = await fetch(`/glossario.json?v=${VERSION}`, { cache: "force-cache" });
    if (r.ok) {
      glossario = await r.json();
      localStorage.setItem("fuori.gloss", JSON.stringify({ v: VERSION, g: glossario }));
    }
  } catch {}
  return glossario;
}

function helpOf(name) {
  const k = HELP_ALIAS[name] || name;
  return HELP[k] || null;
}

function glossOf(name) {
  const h = helpOf(name);
  return h ? h.s : (glossario[name] || "");
}

function whyHtml(name) {
  return glossOf(name)
    ? `<span class="why" data-why="${esc(name)}" role="button" tabindex="0" aria-label="Come funziona">?</span>`
    : "";
}

function openGloss(name) {
  const h = helpOf(name);
  const g = glossOf(name);
  if (!g) return;
  $("#glossTitle").textContent = h ? h.t : name;
  $("#glossText").textContent = g;
  const link = $("#glossGuida");
  if (link) {
    link.hidden = !h;
    if (h) link.dataset.guida = h.g;
  }
  show("gloss");
}

/* ---------- ogni funzione ha la sua spiegazione, presa dalla guida ---------- */
const HELP = {
  home: { t: "🏠 Home", g: "home", s: "È il punto di partenza per esplorare le attività. Da qui puoi creare un evento, partecipare a uno esistente, scegliere come ti senti, esplorare le categorie, aprire la mappa o cercare un evento con i filtri. Puoi filtrare gli eventi per distanza, categoria e preferenze oppure esplorarli tutti." },
  "home.crea": { t: "Crea un evento", g: "home", s: "Organizza qualcosa di nuovo e invita altre persone. Premi il pulsante Crea in alto oppure il + al centro per scegliere titolo, fotografie, categoria, date, luogo e descrizione." },
  "home.partecipa": { t: "Partecipa a un evento", g: "home", s: "Scopri le attività disponibili e unisciti a quelle che preferisci." },
  "home.umore": { t: "Come ti senti oggi", g: "home", s: "Scegli il tuo stato d'animo e ricevi suggerimenti di attività già pronti." },
  "home.categorie": { t: "Categorie", g: "home", s: "Esplora eventi per argomento, dalle attività sportive alla musica, dai viaggi alla cultura." },
  "home.mappa": { t: "Mappa", g: "home", s: "Visualizza sulla mappa gli eventi e le persone in zona." },
  "home.filtri": { t: "Filtri", g: "home", s: "Puoi filtrare gli eventi per distanza, categoria e preferenze oppure esplorarli tutti." },

  crea: { t: "➕ Crea un evento", g: "crea", s: "Premi il pulsante Crea in alto oppure il + al centro per organizzare la tua attività. Scegli titolo, fotografie, categoria e attività, date, luogo, descrizione, prezzo, se è online, aria e quanto è impegnativo. Puoi anche stabilire il numero di partecipanti, la fascia d'età, chi può entrare, chi si può aggiungere e la scadenza delle iscrizioni." },
  "crea.titolo": { t: "Titolo", g: "crea", s: "Scegli il titolo del tuo evento: è la prima cosa che gli altri leggono." },
  "crea.foto": { t: "Fotografie", g: "crea", s: "Aggiungi fino a tre fotografie del tuo evento: si vedono nella scheda e nella community." },
  "crea.categoria": { t: "Categoria", g: "crea", s: "Scegli la categoria giusta: aiuta gli altri a trovare il tuo evento tra le attività sportive, la musica, i viaggi e la cultura." },
  "crea.date": { t: "Date", g: "crea", s: "Scegli quando si svolge l'evento. Puoi ripeterlo in più giorni di fila, in giorni scelti oppure ogni settimana." },
  "crea.luogo": { t: "Luogo", g: "crea", s: "Scegli il luogo dell'evento. Con Portami lì chi partecipa può aprire direttamente il navigatore e raggiungerlo." },
  "crea.descrizione": { t: "Descrizione", g: "crea", s: "Scrivi una breve descrizione: cosa farete, cosa portare e quello che serve per stare bene insieme." },
  "crea.partecipanti": { t: "Numero di partecipanti", g: "crea", s: "Puoi stabilire il numero di partecipanti. Una volta pubblicato, gli altri utenti potranno scoprirlo e partecipare secondo le condizioni che hai stabilito." },
  "crea.eta": { t: "Fascia d'età", g: "crea", s: "Scrivi l'età minima e massima: da 18 a 90 anni vale per tutti." },
  "crea.accesso": { t: "Requisiti di accesso", g: "crea", s: "Scegli chi può entrare all'evento: solo persone verificate oppure solo su invito, con indirizzo nascosto." },
  "crea.approvazione": { t: "Modalità di approvazione", g: "crea", s: "Scegli chi può aggiungersi: chiunque oppure solo chi approvi tu." },
  "crea.scadenza": { t: "Scadenza delle iscrizioni", g: "crea", s: "Puoi stabilire la scadenza delle iscrizioni: dopo quel momento non si entra più, secondo le condizioni che hai scelto." },
  "crea.pubblica": { t: "Pubblica l'evento", g: "crea", s: "Una volta pubblicato, gli altri utenti potranno scoprirlo e partecipare secondo le condizioni che hai stabilito." },

  partecipa: { t: "📅 Partecipa a un evento", g: "partecipa", s: "Apri un evento per conoscere tutti i dettagli e richiedere la partecipazione, quando necessario. Una volta ammesso, potrai accedere alla chat di gruppo, conoscere gli altri partecipanti e organizzarti prima dell'incontro." },
  "partecipa.chat": { t: "Chat di gruppo", g: "partecipa", s: "Una volta ammesso, potrai accedere alla chat di gruppo, conoscere gli altri partecipanti e organizzarti prima dell'incontro." },
  "partecipa.naviga": { t: "Portami lì", g: "partecipa", s: "Con Portami lì puoi aprire direttamente il navigatore e raggiungere il luogo dell'evento." },
  "partecipa.richiesta": { t: "Richiesta di partecipazione", g: "partecipa", s: "Apri un evento per conoscere tutti i dettagli e richiedere la partecipazione, quando necessario." },

  community: { t: "👥 Community", g: "community", s: "Condividi fotografie dei tuoi eventi, scopri quelle pubblicate dagli altri utenti, commenta e rivivi insieme i momenti più belli." },
  "community.pubblica": { t: "Pubblica", g: "community", s: "Condividi fotografie dei tuoi eventi e racconta quello che avete fatto. Quello che pubblichi lo vedono gli altri utenti." },
  "community.commenta": { t: "Commenta", g: "community", s: "Commenta le fotografie e scopri quelle pubblicate dagli altri utenti. Così rivivete insieme i momenti più belli." },
  "community.cuore": { t: "Cuore", g: "community", s: "Metti il cuore alle fotografie che ti piacciono e scopri quelle pubblicate dagli altri utenti." },

  ricordi: { t: "🕒 Ricordi", g: "ricordi", s: "Qui trovi gli eventi conclusi degli ultimi due mesi: puoi vedere chi ha partecipato, le foto e lasciare una valutazione. Solo chi c'era può mettere le stelle e il pollice." },
  "ricordi.voto": { t: "Valutazione", g: "ricordi", s: "Lascia una valutazione sugli eventi conclusi: i tuoi giudizi aiutano gli altri a scegliere le esperienze e gli organizzatori." },
  "ricordi.filtri": { t: "Filtri dei Ricordi", g: "ricordi", s: "Sono disponibili filtri per trovare facilmente ciò che cerchi tra gli eventi conclusi." },
  "ricordi.chi": { t: "Chi ha partecipato", g: "ricordi", s: "Qui trovi gli eventi conclusi e puoi vedere chi ha partecipato." },

  preferiti: { t: "♡ Preferiti", g: "preferiti", s: "Ritrova tutti gli eventi che hai salvato per consultarli o partecipare in un secondo momento." },

  profilo: { t: "👤 Profilo", g: "profilo", s: "Completa il tuo profilo con le tue foto (fino a 9), età, genere e i campi che vuoi: lavoro, formazione, città natale, abitudini, bio e interessi. La verifica del viso conferma che la foto è davvero tua." },
  "profilo.foto": { t: "Le tue foto", g: "profilo", s: "Nel profilo tocchi Album per aprire tutte le tue foto in sovraimpressione, in griglia. Tocca una foto per vederla per intero; trascina le due linee ≡ per riordinare, oppure tieni premuta una foto per spostarla o eliminarla." },
  "profilo.eta": { t: "Età", g: "profilo", s: "Completa il tuo profilo con la tua età, insieme a fotografia, genere e una breve descrizione di te." },
  "profilo.genere": { t: "Genere", g: "profilo", s: "Completa il tuo profilo con il tuo genere, insieme a fotografia, età e una breve descrizione di te." },
  "profilo.descrizione": { t: "Descrizione di te", g: "profilo", s: "Scrivi una breve descrizione di te, delle tue passioni e dei tuoi interessi." },
  "profilo.selfie": { t: "Verifica tramite selfie", g: "profilo", s: "La verifica tramite selfie conferma che la fotografia del profilo ti rappresenta. È richiesta per partecipare e organizzare eventi e contribuisce a rendere gli incontri più trasparenti." },
  "profilo.interessi": { t: "I tuoi interessi", g: "profilo", s: "Dal profilo puoi scegliere lingue, generi musicali preferiti e hobby, con ricerca e categorie." },
  "profilo.impostazioni": { t: "Impostazioni", g: "profilo", s: "Dalle impostazioni puoi aggiornare i tuoi interessi e gestire le preferenze dell'app." },
  "profilo.registrazione": { t: "Il tuo profilo", g: "profilo", s: "Per partecipare e organizzare eventi serve un profilo completo: fotografia personale, età, genere, una breve descrizione di te e la verifica tramite selfie." },

  ai: { t: "✨ Assistente AI", g: "ai", s: "Hai bisogno di un'idea? Chiedi all'assistente! Puoi ricevere suggerimenti su eventi, attività, luoghi, sport, esperienze, organizzazione e preparazione delle tue iniziative. Puoi chiedere consigli, esplorare nuove possibilità e trovare ispirazione." },
  "ai.voce": { t: "Voce e microfono", g: "ai", s: "Puoi chiedere consigli all'assistente anche con la voce. Il microfono serve per utilizzare le funzioni vocali dell'assistente." },
  "ai.idee": { t: "Suggerimenti", g: "ai", s: "Puoi ricevere suggerimenti su eventi, attività, luoghi, sport, esperienze, organizzazione e preparazione delle tue iniziative." },

  privacy: { t: "🔒 Privacy e autorizzazioni", g: "privacy", s: "Puoi consultare le condizioni di utilizzo, l'informativa sulla privacy e gestire le autorizzazioni dalle impostazioni. Ogni autorizzazione viene richiesta quando serve alla relativa funzionalità." },
  "privacy.posizione": { t: "Posizione", g: "privacy", s: "La posizione serve per trovare eventi vicino a te." },
  "privacy.fotocamera": { t: "Fotocamera", g: "privacy", s: "La fotocamera serve per scattare foto e verificare il profilo." },
  "privacy.galleria": { t: "Galleria", g: "privacy", s: "La galleria serve per caricare le tue fotografie." },
  "privacy.microfono": { t: "Microfono", g: "privacy", s: "Il microfono serve per utilizzare le funzioni vocali dell'assistente." },
  "privacy.notifiche": { t: "Notifiche", g: "privacy", s: "Le notifiche servono per ricevere aggiornamenti su eventi, messaggi e partecipazioni." },
  "privacy.autorizzazioni": { t: "Autorizzazioni", g: "privacy", s: "Ogni autorizzazione viene richiesta quando serve alla relativa funzionalità. Puoi gestirla anche dalle impostazioni del telefono." },
  "privacy.condizioni": { t: "Condizioni di utilizzo", g: "privacy", s: "Puoi consultare le condizioni di utilizzo dalle impostazioni." },
  "privacy.informativa": { t: "Informativa sulla privacy", g: "privacy", s: "Puoi consultare l'informativa sulla privacy dalle impostazioni. I tuoi dati vengono trattati secondo l'informativa e i consensi prestati." },
  "privacy.dati": { t: "I tuoi dati", g: "privacy", s: "I tuoi dati vengono trattati secondo l'informativa sulla privacy e i consensi prestati." },
};

const HELP_ALIAS = {
  "Posti": "crea.partecipanti",
  "Età minima e massima": "crea.eta",
  "Fascia d'età": "crea.eta",
  "Chi può entrare": "crea.accesso",
  "Come si entra": "crea.accesso",
  "Chi si può aggiungere": "crea.approvazione",
  "Richieste da approvare": "crea.approvazione",
  "Scadenza iscrizioni": "crea.scadenza",
  "Ripetizione": "crea.date",
  "Posizione": "privacy.posizione",
  "Fotocamera": "privacy.fotocamera",
  "Galleria": "privacy.galleria",
  "Microfono": "privacy.microfono",
  "Notifiche": "privacy.notifiche",
};

/* ---------- un "?" in ogni zona e accanto a ogni funzione ---------- */
const AIUTO_ZONA = {
  create: "crea",
  post: "community",
  profile: "profilo",
  register: "profilo.registrazione",
  login: "profilo.registrazione",
  chat: "partecipa.chat",
  passati: "ricordi",
  pastDetail: "ricordi",
  pastEdit: "ricordi",
  fav: "preferiti",
  assistant: "ai",
  person: "profilo",
  verify: "profilo.selfie",
  perms: "privacy.autorizzazioni",
  permFix: "privacy.autorizzazioni",
  privacy: "privacy",
  quick: "profilo.interessi",
  onboarding: "profilo.interessi",
};

function agganciaAiuti() {
  for (const id in AIUTO_ZONA) {
    const el = document.getElementById(id);
    if (!el) continue;
    const host = el.classList.contains("sheet") ? el.querySelector(".sheet-in") : el;
    if (!host || host.querySelector(":scope > .q-aiuto, :scope > .q-row > .q-aiuto, :scope > .onb-top > .q-aiuto, :scope > .chat-head > .q-aiuto")) continue;
    // dove ci sono già i "?" accanto alle singole voci non ne aggiungo un altro
    if (host.querySelector(".why")) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "q-aiuto";
    b.dataset.why = AIUTO_ZONA[id];
    b.setAttribute("aria-label", "Come funziona questa parte");
    b.textContent = "?";
    const h2 = host.querySelector(":scope > h2");
    const onbTop = host.querySelector(":scope > .onb-top");
    const chatHead = host.querySelector(":scope > .chat-head");
    if (onbTop) {
      // accanto a "Salta": non tocca la linea di avanzamento
      onbTop.appendChild(b);
    } else if (chatHead) {
      // nella testata della chat, accanto agli altri pulsanti
      chatHead.appendChild(b);
    } else if (h2) {
      // subito dopo il titolo: va a capo con lui e non copre niente
      b.classList.add("q-inline");
      h2.appendChild(b);
    } else {
      // schermate senza titolo fisso (persona, ricordo): riga tutta sua in alto
      const row = document.createElement("div");
      row.className = "q-row";
      row.appendChild(b);
      host.insertBefore(row, host.firstChild);
    }
  }
}

function apriGuida(zona) {
  hide("gloss");
  show("help");
  const el = document.getElementById("guida-" + (zona || "home"));
  if (el) setTimeout(() => el.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
}

document.addEventListener(
  "click",
  (e) => {
    const q = e.target && e.target.closest ? e.target.closest("[data-guida]") : null;
    if (!q) return;
    e.preventDefault();
    e.stopPropagation();
    apriGuida(q.dataset.guida);
  },
  true
);

// un solo ascoltatore per tutti i "?": non serve riagganciarli a ogni disegno
document.addEventListener(
  "click",
  (e) => {
    const w = e.target && e.target.closest ? e.target.closest("[data-why]") : null;
    if (!w) return;
    e.preventDefault();
    e.stopPropagation();
    openGloss(w.dataset.why);
  },
  true
);

/* ---------- tre domande e il profilo è fatto ---------- */
let quickStep = 0;
let quickAns = [[], [], []];
const QUICK = [
  {
    t: "Cosa ti piace fare nel tempo libero?",
    s: "Scegli quello che ti va, quante ne vuoi: serve a capire che eventi farti vedere.",
    chips: [
      { l: "Sport e movimento", v: "sport" },
      { l: "Musica", v: "musica" },
      { l: "Mangiare e bere bene", v: "cibo" },
      { l: "Aria aperta", v: "natura" },
      { l: "Giochi e sfide", v: "giochi" },
      { l: "Mostre e spettacoli", v: "cinema" },
      { l: "Serate fuori", v: "serate" },
      { l: "Creare con le mani", v: "creativita" },
    ],
  },
  {
    t: "Com'è la tua serata ideale?",
    s: "Puoi sceglierne più di una: così ti propongo serate che ti somigliano davvero.",
    chips: [
      { l: "Tranquilla, a chiacchierare", v: "calma" },
      { l: "Movimentata, fino a tardi", v: "divertimento" },
      { l: "Sportiva, per sfogarmi", v: "energia" },
      { l: "Scoprire posti e storie nuove", v: "scoperta" },
      { l: "Mangiare bene, con calma", v: "gusto" },
    ],
  },
  {
    t: "C'è qualcosa che proprio non ti va?",
    s: "Lo tengo fuori dai suggerimenti. Se ti va bene tutto, salta pure.",
    chips: [
      { l: "Discoteca", v: "-discoteca" },
      { l: "Palestra", v: "-palestra" },
      { l: "Feste affollate", v: "-festa" },
      { l: "Va bene tutto", v: "tutto" },
    ],
  },
];

function startQuick() {
  quickStep = 0;
  quickAns = [[], [], []];
  const next = $("#quickNext");
  if (next) next.onclick = quickNext;
  const skip = $("#quickSkip");
  if (skip) skip.onclick = () => { quickDone(); };
  show("quick");
  renderQuick();
}

function renderQuick() {
  const q = QUICK[quickStep];
  $("#quickTitle").textContent = q.t;
  $("#quickSub").textContent = q.s;
  $("#quickBar").style.width = ((quickStep + 1) / QUICK.length) * 100 + "%";
  $("#quickNext").textContent = quickStep === QUICK.length - 1 ? "Fatto" : t("common.next");
  $("#quickSkip").hidden = quickStep === QUICK.length - 1;
  const body = $("#quickBody");
  body.innerHTML = q.chips
    .map(
      (c, i) =>
        `<button class="qchip ${quickAns[quickStep].includes(c.v) ? "on" : ""}" type="button" data-q="${i}">${esc(c.l)}</button>`
    )
    .join("");
  body.querySelectorAll("[data-q]").forEach((b) => {
    b.onclick = () => {
      const v = q.chips[Number(b.dataset.q)].v;
      const cur = quickAns[quickStep];
      if (v === "tutto") {
        // sceglie lei o lui: si accende e cancella le esclusioni
        quickAns[quickStep] = cur.includes("tutto") ? [] : ["tutto"];
      } else {
        const base = cur.filter((x) => x !== "tutto");
        quickAns[quickStep] = base.includes(v) ? base.filter((x) => x !== v) : [...base, v];
      }
      renderQuick();
    };
  });
}

// sceglie le attività giuste per te, in un lampo
function quickPick() {
  const all = (taxonomy && taxonomy.activities) || [];
  const cats = new Set(quickAns[0] || []);
  const moods = new Set((quickAns[1] || []).filter((v) => v && !v.startsWith("-")));
  const no = (quickAns[2] || []).filter((v) => v && v.startsWith("-")).map((v) => v.slice(1).toLowerCase());
  const scored = all
    .map((a) => {
      let score = 0;
      if (cats.has(a.cat)) score += 4;
      if (cats.has("cibo") && /cucin|cena|food|pizza|brunch|vino|birra|aperitivo|pasticcer|street food|sagra|pane/i.test(a.it)) score += 5;
      if (cats.has("natura") && (a.out || /trekking|mare|montagna|bosco|picnic|giardinaggio|orto|birdwatching|stelle|grotte|fiume/i.test(a.it))) score += 4;
      if ((a.m || []).some((m) => moods.has(m))) score += 3;
      if (seasonScore(a) === 2) score += 2;
      score += (a.pop || 0) * 0.4;
      if (no.some((w) => a.it.toLowerCase().includes(w))) score -= 20;
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  // massimo due per "famiglia": così non ti riempio il profilo di cene
  const fam = (a) =>
    /cena|cucin|food|pizza|vino|birra|brunch|aperitivo|sagra|pasticcer|pane|mercat|gelato|caff/i.test(a.it) ? "cibo" : a.cat;
  const picks = [];
  const perFam = {};
  for (const { a } of scored) {
    const f = fam(a);
    const n = perFam[f] || 0;
    if (n >= 2) continue;
    perFam[f] = n + 1;
    picks.push(a.it);
    if (picks.length >= 8) break;
  }
  return picks;
}

function quickNext() {
  if (quickStep < QUICK.length - 1) {
    quickStep += 1;
    renderQuick();
    return;
  }
  const picks = quickPick();
  onb = onb && typeof onb === "object" ? onb : { goals: [], meet: [], outings: [], interests: [], categories: [] };
  onb.interests = picks.length ? picks : onb.interests || [];
  save(K.onb, onb);
  $("#quickTitle").textContent = picks.length ? "Ecco cosa ti metto da parte" : "Non ho capito bene";
  $("#quickSub").textContent = picks.length
    ? "Parto da queste. Se qualcosa non ti va, toccala per toglierla."
    : "Rifacciamo le domande, oppure scegli a mano quello che ti interessa.";
  $("#quickBar").style.width = "100%";
  $("#quickSkip").hidden = true;
  $("#quickNext").textContent = "Va bene";
  const body = $("#quickBody");
  body.innerHTML = `<div class="qpicks">${(onb.interests || [])
    .map((n) => `<button class="qchip on" type="button" data-drop="${esc(n)}">${esc(n)}</button>`)
    .join("")}</div><button class="tiny left" type="button" id="quickManual">${esc("Preferisco scegliere a mano")}</button>`;
  body.querySelectorAll("[data-drop]").forEach((b) => {
    b.onclick = () => {
      onb.interests = (onb.interests || []).filter((x) => x !== b.dataset.drop);
      save(K.onb, onb);
      b.remove();
    };
  });
  const manual = $("#quickManual");
  if (manual) manual.onclick = quickManual;
  $("#quickNext").onclick = quickDone;
}

function quickDone() {
  localStorage.setItem("fuori.onbDone", "1");
  onb.categories = taxonomy
    ? taxonomy.categories
        .filter((c) => (onb.interests || []).some((i) => taxonomy.activities.find((a) => a.it === i && a.cat === c.id)))
        .map((c) => c.id)
    : onb.categories;
  save(K.onb, onb);
  hide("quick");
  $("#quickNext").onclick = quickNext;
  if (person) openInterests();
  else openRegister();
}

async function quickManual() {
  hide("quick");
  $("#quickNext").onclick = quickNext;
  await loadTaxonomy();
  startOnboarding(3);
}

/* ---------- onboarding ---------- */
let onboardingOpen = false;
let onbStep = 0;
let onbEdit = false;
// le domande del quarto passo: prima le categorie, poi le cose precise dentro
let onbCatStep = false;
let onbCats = new Set();
const ONB = [
  { title: "onb.title1", sub: "onb.sub1", field: "goals", keys: ["onb.g1", "onb.g2", "onb.g3", "onb.g4", "onb.g5", "onb.g6"] },
  { title: "onb.title2", sub: "onb.sub2", field: "meet", keys: ["onb.m1", "onb.m2", "onb.m3", "onb.m4", "onb.m5", "onb.m6", "onb.m7", "onb.m8"] },
  { title: "onb.title3", sub: "onb.sub3", field: "outings", keys: ["onb.o1", "onb.o2", "onb.o3", "onb.o4", "onb.o5", "onb.o6", "onb.o7", "onb.o8"] },
  { title: "onb.title4", sub: "onb.sub4", field: "interests" },
];

function startOnboarding(step) {
  onboardingOpen = true;
  onbCatStep = false;
  onbCats = new Set();
  onb = onb && typeof onb === "object" ? onb : { goals: [], meet: [], outings: [], interests: [], categories: [] };
  onbStep = Number.isInteger(step) ? step : 0;
  show("onboarding");
  renderOnboarding();
}

let onbTerm = "";
let onbOpen = new Set();
function renderOnboarding() {
  if (!onboardingOpen) return;
  const step = ONB[onbStep];
  const edit = onbEdit;
  const sceltaCategorie = onbStep === 3 && !onbCatStep;
  if (sceltaCategorie) {
    $("#onbTitle").textContent = t("onb.catTitle");
    $("#onbSub").textContent = t("onb.catSub");
  } else if (onbStep === 3) {
    $("#onbTitle").textContent = edit ? t("prof.interests") : t("onb.specificTitle");
    $("#onbSub").textContent = edit ? t("onb.allHint") : t("onb.specificSub");
  } else {
    $("#onbTitle").textContent = edit ? t("prof.interests") : t(step.title);
    $("#onbSub").textContent = edit ? t("onb.allHint") : t(step.sub);
  }
  $("#onbBar").style.width = edit ? "100%" : ((onbStep + 1) / 4) * 100 + "%";
  $("#onbBack").hidden = edit;
  $("#onbBack").disabled = onbStep === 0;
  $("#onbSkip").hidden = edit;
  $("#onbNext").textContent = sceltaCategorie
    ? t("onb.catNext")
    : edit
      ? t("onb.saveInterests")
      : onbStep === 3
        ? t("onb.done")
        : t("common.next");
  $("#onbErr").hidden = true;

  if (sceltaCategorie) {
    renderOnbCats();
    return;
  }

  if (onbStep < 3) {
    $("#onbBody").innerHTML = step.keys
      .map((k) => `<button class="chip ${(onb[step.field] || []).includes(k) ? "on" : ""}" data-chip="${k}">${esc(t(k))}</button>`)
      .join("");
  } else {
    $("#onbBody").innerHTML = `<input id="onbSearch" class="onb-search" placeholder="${esc(t("onb.search"))}" value="${esc(onbTerm)}">
      <p class="tiny" id="onbCount">${esc(t("onb.counter", { n: (onb.interests || []).length }))}</p><div id="onbGroups"></div>`;
    renderTaxonomy();
    $("#onbSearch").oninput = (e) => { onbTerm = e.target.value; renderTaxonomy(); };
  }
}

// le categorie a cui appartengono le cose già scelte
function catsDaInteressi() {
  const s = new Set();
  if (!taxonomy) return s;
  for (const i of onb.interests || []) {
    const a = taxonomy.activities.find((x) => x.it === i);
    if (a) s.add(a.cat);
  }
  return s;
}

// la griglia delle categorie: tutte e quattordici, nessuna nascosta
async function renderOnbCats() {
  const box = $("#onbBody");
  if (!box) return;
  if (!taxonomy) {
    box.innerHTML = `<p class="muted">${esc(t("home.loading"))}</p>`;
    try { await loadTaxonomy(); } catch { return; }
  }
  if (!taxonomy) return;
  // se ha già delle scelte, parto dalle categorie che ha già toccato
  if (!onbCats.size) onbCats = catsDaInteressi();
  const conta = (id) => taxonomy.activities.filter((a) => a.cat === id).length;
  box.innerHTML =
    `<div class="onb-cats">` +
    taxonomy.categories
      .map((c) => {
        const on = onbCats.has(c.id);
        return `<button type="button" class="cat-chip${on ? " on" : ""}" data-cat="${c.id}">
          <span class="cat-emoji">${catIcon(c.id)}</span>
          <span class="cat-nome">${esc(catName(c.id))}</span>
          <span class="cat-n">${conta(c.id)}</span>
        </button>`;
      })
      .join("") +
    `</div><p class="tiny" id="onbCatCount">${esc(t("onb.catCount", { n: onbCats.size }))}</p>`;
}

function renderTaxonomy() {
  if (!taxonomy || onbStep !== 3) return;
  const box = $("#onbGroups");
  if (!box) return;
  if (!onbCats.size) onbCats = catsDaInteressi();
  const term = onbTerm.trim().toLowerCase();
  const chosen = onb.interests || [];
  const openGroups = onbOpen;
  const parts = [];
  for (const c of taxonomy.categories) {
    // se non ha scelto nessuna categoria gli mostriamo tutte le attività:
    // "vedi le attività nel dettaglio" deve aprire qualcosa, sempre
    if (onbCats.size && !onbCats.has(c.id)) continue;
    let list = taxonomy.activities.filter((a) => a.cat === c.id && (!term || (a.it + " " + (a.en || "") + " " + (a.es || "") + " " + (a.pt || "")).toLowerCase().includes(term)));
    if (!list.length) continue;
    list = rankActivities(list);
    const expanded = !term && openGroups.has(c.id);
    // le prime 24: dentro c'è di tutto, non solo le solite tre cose
    const head = list.filter((a) => seasonScore(a) === 2);
    const tail = list.filter((a) => seasonScore(a) !== 2);
    const short = [...head.slice(0, 12), ...tail.slice(0, 12)];
    const shownList = term || expanded || list.length <= 24 ? list : short.slice(0, 24);
    const rest = list.length - shownList.length;
    const seen = new Set();
    const sceltiQui = list.filter((a) => chosen.includes(a.it)).length;
    parts.push(`<div class="group"><h3>${esc(catName(c.id))} · ${list.length}${sceltiQui ? ` · ${sceltiQui} ✓` : ""}</h3>${shownList.map((a) => {
      let name = actName(a);
      if (seen.has(name)) name = a.it;
      seen.add(name);
      return `<span class="act"><button class="chip ${chosen.includes(a.it) ? "on" : ""}" data-act="${esc(a.it)}">${esc(name)}</button>${whyHtml(a.it)}</span>`;
    }).join("")}${rest > 0 ? `<button class="chip more" data-more="${c.id}">${esc(t("onb.more", { n: rest }))}</button>` : ""}${!term && expanded && list.length > 9 ? `<button class="chip more" data-more="${c.id}">${esc(t("onb.less"))}</button>` : ""}</div>`);
  }
  box.innerHTML =
    `<button class="chip more" type="button" data-cats="1">${esc(t("onb.changeCats"))}</button>` +
    (term ? "" : `<p class="season-note">${esc(t("onb.seasonNote"))}</p>`) +
    (parts.join("") || `<p class="muted">${esc(t("ai.none"))}</p>`);
  const count = $("#onbCount");
  if (count) count.textContent = t("onb.counter", { n: chosen.length });
}

function toggleOnb(value, field) {
  const arr = onb[field] || [];
  onb[field] = arr.includes(value) ? arr.filter((x) => x !== value) : arr.concat(value);
  if (onbStep < 3) { renderOnboarding(); return; }
  const chip = document.querySelector(`[data-act="${CSS.escape(value)}"]`);
  if (!chip) { renderTaxonomy(); return; }
  chip.classList.toggle("on", (onb.interests || []).includes(value));
  const count = $("#onbCount");
  if (count) count.textContent = t("onb.counter", { n: (onb.interests || []).length });
}

function openInterests() {
  if (!person) { openRegister(); return; }
  onbEdit = true;
  onboardingOpen = true;
  onb = { ...onb, interests: [...(person.interests || [])] };
  onbStep = 3;
  onbCatStep = true;
  onbCats = catsDaInteressi();
  onbTerm = "";
  show("onboarding");
  renderOnboarding();
}

async function saveInterests() {
  // anche qui niente minimo: si salva con quante cose si vogliono
  const btn = $("#onbNext");
  btn.disabled = true;
  try {
    await api("/profile", {
      method: "POST",
      body: JSON.stringify({
        email: person.email,
        bio: person.bio || "",
        lookingFor: person.lookingFor || "",
        done: person.done || "",
        age: person.age || null,
        sex: person.sex || "n",
        interests: onb.interests,
        device,
      }),
    });
    person.interests = [...onb.interests];
    save(K.person, person);
    onbEdit = false;
    onboardingOpen = false;
    hide("onboarding");
    toast(t("prof.interestsSaved"));
  } catch (err) {
    $("#onbErr").textContent = err.data?.error || t("toast.error");
    $("#onbErr").hidden = false;
  } finally {
    btn.disabled = false;
  }
}

function finishOnboarding() {
  onbEdit = false;
  onboardingOpen = false;
  localStorage.setItem("fuori.onbDone", "1");
  onb.categories = taxonomy ? taxonomy.categories.filter((c) => (onb.interests || []).some((i) => taxonomy.activities.find((a) => a.it === i && a.cat === c.id))).map((c) => c.id) : onb.categories;
  save(K.onb, onb);
  hide("onboarding");
  openRegister();
}

/* ---------- assistente ---------- */
let aiOpen = false;
let aiStarted = false;
let aiMode = "scrivi";
let aiRitorno = false;

function renderAiMode() {
  document.querySelectorAll("#aiModes button").forEach((b) => b.classList.toggle("on", b.dataset.m === aiMode));
  const f = $("#aiForm"), rec = $("#aiRec"), conv = $("#aiConv");
  if (f) f.hidden = aiMode !== "scrivi";
  if (rec) rec.hidden = aiMode !== "registra";
  if (conv) conv.hidden = aiMode !== "conversa";
  if (aiMode !== "conversa" && dialogOn) stopDialog();
  if (aiMode !== "registra" && recording) stopVoice();
  const rs = $("#aiRecState");
  if (rs) rs.textContent = recording ? t("ai.recording") : "Tocca il microfono e parla. Tocca ancora per fermarti.";
  const cs = $("#aiConvState");
  if (cs) cs.textContent = dialogOn ? (dialogAscolto ? t("ai.convListening") : t("ai.convTurn")) : t("ai.convStart");
  const cb = $("#aiConvBtn");
  if (cb) {
    cb.classList.toggle("conv", dialogOn);
    cb.classList.toggle("on", dialogAscolto);
  }
  const rb = $("#aiRecBtn");
  if (rb) rb.classList.toggle("on", recording);
}

function setAiMode(m) {
  // due modi soltanto: scrivi, oppure parli e ti rispondo a voce
  const nuovo = m === "conversa" || m === "registra" ? "conversa" : "scrivi";
  if (nuovo !== aiMode) {
    // cambio di modalità: zittisco subito quello che stava dicendo o ascoltando
    try { stopVoce(); } catch {}
    try { if (dialogOn) stopDialog(); } catch {}
  }
  aiMode = nuovo;
  renderAiMode();
}

function openAi() {
  aiOpen = true;
  show("assistant");
  if (!aiStarted) {
    aiStarted = true;
    aiBubble(t("ai.greeting"), "bot");
  }
  renderSuggest();
  renderVoice();
  renderAiMode();
}

function aiBubble(text, who, events_) {
  const box = $("#aiList");
  const mine = who === "me";
  const el = document.createElement("div");
  el.className = "msg " + (mine ? "mine" : "");
  el.textContent = text;
  box.appendChild(el);
  if (events_ && events_.length) {
    const wrap = document.createElement("div");
    wrap.className = "msg";
    wrap.style.maxWidth = "100%";
    wrap.innerHTML = events_.slice(0, 5).map((ev) => `<button class="person" data-open="${ev.id}" style="border:0">
      <span class="av">${esc((ev.title || "?")[0])}</span>
      <span><span class="pn">${esc(ev.title)}</span><span class="ps">${esc(fmtWhen(ev.startsAt))} · ${esc(luogoDi(ev))}</span></span></button>`).join("");
    box.appendChild(wrap);
    wrap.querySelectorAll("[data-open]").forEach((b) => {
      b.onclick = () => {
        aiRitorno = true;
        hide("assistant");
        openDetail(b.dataset.open);
      };
    });
  }
  box.scrollTop = box.scrollHeight;
  return el;
}

// L'assistente risponde il modello: qui resta solo quello che non deve mai uscire dal telefono.
// Prima c'erano risposte pronte "a parole chiave" e beccavano quasi tutto: a "che ore sono?"
// rispondevano "resto qui, raccontami com'è andata", a "consigliami un film" mostravano un evento
// a caso. Era quella la sensazione di risposte senza senso: adesso quelle risposte non ci sono più
// e ogni domanda vera la prende il modello, che sa di cosa si sta parlando.
// per i saluti secchi rispondo subito, come farebbe una persona: niente attesa
// e niente tono da sportello. Tutto il resto lo prende il modello.
let ultimoSaluto = "";
function rispostaSaluto(raw) {
  const s = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/[.!?,;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || s.length > 50) return "";
  const giusto = /^(?:(?:ciao|ehi|hey|hola|ola)\s+)?(?:come\s+(?:va|stai|state|ti\s+senti|te\s+la\s+passi)(?:\s+(?:oggi|stasera|la\s+vita|la\s+giornata|tutto))?|tutto\s+(?:bene|ok|a\s+posto)|che\s+si\s+dice|come\s+butta|novita|how\s+are\s+you(?:\s+doing)?|how\s+is\s+it\s+going|how'?s\s+it\s+going|como\s+estas|como\s+vai|tudo\s+bem|como\s+voce\s+esta)$/i;
  if (!giusto.test(s)) return "";
  const risposte = {
    it: ["Alla grande, grazie! E tu come stai?", "Alla grande! E tu?", "Tutto bene, dai! E tu come stai?"],
    en: ["Great, thanks! How about you?", "All good here! How are you?", "Pretty great, thanks! How about you?"],
    es: ["Muy bien, ¡gracias! ¿Y tú cómo estás?", "Todo bien, ¡gracias! ¿Y tú?", "Genial, ¡gracias! ¿Cómo estás?"],
    pt: ["Tudo ótimo por aqui! E você como está?", "Tudo bem, sim! E você?", "Muito bem! Como você está?"],
  };
  const scelte = risposte[lang] || risposte.it;
  let scelta = scelte[Math.floor(Math.random() * scelte.length)];
  // due volte di fila la stessa frase sembra un disco rotto
  if (scelte.length > 1 && scelta === ultimoSaluto) scelta = scelte[(scelte.indexOf(scelta) + 1) % scelte.length];
  ultimoSaluto = scelta;
  return scelta;
}

function aiAnswer(raw) {
  const saluto = rispostaSaluto(raw);
  if (saluto) return { text: saluto };
  const text = String(raw || "").toLowerCase();
  if (
    /quanti\s+(iscritti|utenti|persone|siamo)|chi\s+(sono|è)\s+(gli\s+|le\s+)?(iscritti|utenti|persone)|elenco\s+(degli|delle)?\s*(iscritti|utenti|persone)|lista\s+(degli|delle)?\s*(iscritti|utenti|persone)|statistiche|database|how many (people|users|members)|cu[aá]nt[oa]s (personas|usuarios)|quantas (pessoas|usu[aá]rios)/.test(text)
  ) return { text: t("ai.private"), private: true };
  return {};
}

// La posizione non si eredita dalla volta prima: all'avvio si chiede sempre al telefono.
// Così non resta "Trecastagni" solo perché era l'ultimo posto salvato.
let myPos = null;
let myPosAcc = 0;
let myPosAt = 0;
let myFixAt = 0; // quando il telefono ha davvero rilevato il punto (non quando l'ho ricevuto)
let geoWatch = null;
let geoRetry = null;
let geoRetryN = 0;
let lastGeoPaint = 0;
let geoWarned = false;
let radiusKm = Number(localStorage.getItem("fuori.radius") || 0) || 0;
let cityTerm = "";
let cityCenter = null;

function filterCenter() {
  return radiusKm > 0 ? myPos : null;
}

function radiusText() {
  if (!radiusKm) return "";
  return `${t("radius.upto", { n: radiusKm })} ${t("radius.fromYou")}`;
}

// A zero km non c'è nessun filtro: la scritta deve dire dove sto cercando
// davvero, non "Sicilia" per abitudine. Se il GPS dice Milano, niente isola.
const BOX_SICILIA = { s: 36.5, n: 38.4, w: 12.3, e: 15.8 };
const BOX_ITALIA = { s: 35.4, n: 47.2, w: 6.5, e: 18.7 };

function dentroBox(p, b) {
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= b.s && p.lat <= b.n && p.lng >= b.w && p.lng <= b.e;
}

function radiusAllLabel() {
  const p = myPos || lastPos();
  if (dentroBox(p, BOX_SICILIA)) return t("radius.all");
  if (dentroBox(p, BOX_ITALIA)) return t("radius.allIt");
  return t("radius.any");
}

function updateRadiusLabel() {
  const n = $("#radiusNote");
  if (n) n.textContent = radiusText();
  const v = $("#radiusVal");
  if (v) v.textContent = radiusKm > 0 ? radiusKm + " km" : radiusAllLabel();
  const r = $("#radiusRange");
  if (r) {
    const max = Number(r.max) || 300;
    r.style.setProperty("--fill", Math.round((Number(r.value) / max) * 100) + "%");
  }
}

async function findCityCenter() {
  const q = cityTerm.trim();
  if (q.length < 3) return null;
  try {
    const r = await api("/geo?q=" + encodeURIComponent(q));
    const p = (r.results || [])[0];
    if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) cityCenter = { lat: p.lat, lng: p.lng };
  } catch {}
  return cityCenter;
}

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const ask = (high, timeout) =>
      new Promise((done) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => done({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            // timestamp = momento del rilevamento: serve a non far vincere un punto vecchio
            at: Number(pos.timestamp) || Date.now(),
            accuracy: Number(pos.coords.accuracy) || 0,
          }),
          () => done(null),
          // maximumAge: 0 = non usare una posizione vecchia, nemmeno di pochi minuti
          { enableHighAccuracy: high, timeout, maximumAge: 0 }
        );
      });
    // prima il GPS preciso, e se e' impreciso ne chiedo un altro: mai accontentarsi
    // di una lettura veloce che puo' sbagliare di chilometri (es. Brera per Lambrate)
    ask(true, 10000).then(async (p) => {
      if (p && Number(p.accuracy) <= 250) return p;
      const p2 = await ask(true, 10000);
      const best = [p, p2].filter(Boolean).sort((a, b) => (a.accuracy || 1e9) - (b.accuracy || 1e9))[0];
      if (best && Number(best.accuracy) <= 500) return best;
      return best || ask(false, 8000);
    }).then(resolve);
  });
}

// Una posizione nuova entra in un punto solo: qui. Così hero, meteo, idee e lista
// vedono tutti lo stesso dato appena arriva.
function useMyPosition(p, { force = false } = {}) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return false;
  const now = Date.now();
  const rawAt = Number(p.at);
  // Alcuni provider Android mandano un timestamp che non è l'ora epoch:
  // in quel caso non posso capire l'età del punto e uso l'arrivo come ora.
  const fixAt = rawAt > 1e12 ? rawAt : now;
  // Un punto vecchio non deve mai diventare "la mia posizione": se il telefono
  // restituisce ancora il fix di ieri (Trecastagni), lo scarto e aspetto il GPS.
  if (now - fixAt > 120000) return false;
  if (myPos && fixAt + 120000 < myFixAt) return false;
  // precisione estrema: un fix peggiore di 500 m non sostituisce uno buono,
  // altrimenti la mappa ti mette nel quartiere sbagliato
  if (myPos && Number(myPosAcc) > 0 && Number(p.accuracy) > Number(myPosAcc) + 200 && Number(p.accuracy) > 300) return false;
  const moved = myPos ? distKm(myPos, p) : Infinity;
  if (Number(p.accuracy) > 1200 && !geoWarned) {
    geoWarned = true;
    toastErr("Posizione imprecisa: attiva la posizione precisa del telefono.");
  }
  if (Number(p.accuracy) > 0 && Number(p.accuracy) <= 1200) geoWarned = false;
  myPos = { lat: p.lat, lng: p.lng };
  myPosAcc = Number(p.accuracy) || 0;
  myPosAt = now;
  myFixAt = Math.max(myFixAt, fixAt);
  geoRetryN = 0;
  try { localStorage.setItem("fuori.pos", JSON.stringify({ lat: p.lat, lng: p.lng, acc: myPosAcc, at: now })); } catch {}
  // il GPS può mandare micro-spostamenti: ridisegno solo se mi sono mosso davvero
  const changed = force || moved === Infinity || moved === null || moved > 0.03 || now - lastGeoPaint > 60000;
  if (!changed) return true;
  lastGeoPaint = now;
  updateRadiusLabel();
  aggiornaPaese();
  paintHero();
  paintMood();
  paintWeather();
  if (radiusKm > 0) renderList();
  if (force || !wx || now - (wx.at || 0) > 10 * 60 * 1000) loadWeather();
  return true;
}

function startGeoWatch() {
  if (!navigator.geolocation || geoWatch !== null) return;
  try {
    geoWatch = navigator.geolocation.watchPosition(
      (pos) => useMyPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        at: Number(pos.timestamp) || Date.now(),
        accuracy: Number(pos.coords.accuracy) || 0,
      }),
      (err) => {
        // se il GPS si addormenta, non lascio per sempre l'ultima posizione:
        // fermo il watch e riprovo tra poco (tranne quando il permesso è negato)
        if (err && err.code === 1) return;
        stopGeoWatch();
        scheduleGeoRetry();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  } catch {}
}

function stopGeoWatch() {
  if (geoWatch === null || !navigator.geolocation) return;
  try { navigator.geolocation.clearWatch(geoWatch); } catch {}
  geoWatch = null;
}

function scheduleGeoRetry() {
  if (geoRetry || geoRetryN >= 3) return;
  geoRetryN++;
  geoRetry = setTimeout(() => {
    geoRetry = null;
    if (!document.hidden) refreshPosition({ force: true });
  }, 5000);
}

async function refreshPosition({ force = false } = {}) {
  // "prompt" non vuol dire no: all'avvio (force) chiedo comunque, così il
  // telefono mostra la sua posizione attuale invece di tenere quella di ieri.
  let allowed = Boolean(myPos) || force;
  try {
    const st = await navigator.permissions.query({ name: "geolocation" });
    if (st.state === "denied") return false;
    allowed = st.state === "granted" || allowed;
  } catch {}
  if (!allowed) return false;
  const p = await locate();
  if (!p) {
    scheduleGeoRetry();
    return false;
  }
  const accepted = useMyPosition(p, { force });
  if (!accepted) {
    scheduleGeoRetry();
    return false;
  }
  startGeoWatch();
  return true;
}

// Quando torni sull'app (o la riapri) la posizione si rilegge subito.
// Mentre è aperta, il GPS continua a controllare e ogni tanto faccio una verifica in più.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { stopGeoWatch(); return; }
  refreshPosition({ force: true });
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted && !document.hidden) refreshPosition({ force: true });
});
window.addEventListener("focus", () => {
  if (!document.hidden) refreshPosition();
});
window.addEventListener("online", () => {
  if (!document.hidden) refreshPosition({ force: true });
});
setInterval(() => {
  if (!document.hidden) refreshPosition();
}, 60000);

// le idee dell'umore cambiano ogni 15 minuti, anche con la pagina ferma
let slotVivo = Math.floor(Date.now() / (15 * 60 * 1000));
setInterval(() => {
  const ora = Math.floor(Date.now() / SLOT_MS);
  if (ora === slotVivo) return;
  slotVivo = ora;
  if (moodPick && !document.hidden) buildIdeas();
}, 30000);

function distKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

let wx = null;

// la stagione "vera" la decide anche il meteo: a novembre con 26° si sta
// ancora all'aperto, a giugno con 15° no.
function seasonNow() {
  const m = new Date().getMonth() + 1;
  const tmax = wx && typeof wx.tmax === "number" ? wx.tmax : null;
  // giugno-agosto: estate, ma solo se il termometro è d'accordo
  if (m >= 6 && m <= 8) return tmax != null && tmax < 20 ? "mezza" : "estate";
  // settembre: ancora estate solo se fa davvero caldo
  if (m === 9) return tmax != null && tmax >= 28 ? "estate" : "mezza";
  // dicembre-febbraio: inverno, con qualche giornata mite
  if (m === 12 || m === 1 || m === 2) return tmax != null && tmax >= 22 ? "mezza" : "neve";
  // marzo, aprile, maggio, ottobre, novembre: mai estate, anche se c'è il sole
  if (tmax != null && tmax <= 8) return "neve";
  return "mezza";
}

function seasonScore(a) {
  const s = a.season || "sempre";
  if (s === "sempre") return 1;
  const now = seasonNow();
  if (s === now) return 2;
  if (now === "mezza") return s === "neve" ? 0 : 1;
  return 0;
}

function weatherScore(a) {
  if (!wx || !wx.mood) return 0;
  const bad = wx.mood === "pioggia" || wx.mood === "temporale" || wx.mood === "freddo";
  if (bad) return a.out ? -1 : 1;
  return a.out ? 1 : 0;
}

async function loadWeather() {
  // niente posizione, niente numero: meglio il silenzio di un grado sbagliato
  if (!myPos) {
    wx = null;
    paintWeather();
    buildIdeas();
    return;
  }
  const q = `?lat=${myPos.lat.toFixed(4)}&lng=${myPos.lng.toFixed(4)}`;
  try {
    const data = await api("/weather" + q);
    wx = data ? { ...data, at: Date.now() } : null;
  } catch { wx = null; }
  paintWeather();
  buildIdeas();
}

async function bootWeather() {
  // Ogni apertura = una posizione nuova. Non uso quella salvata: chiedo al
  // telefono dove sono adesso, anche quando il permesso è ancora da confermare.
  const ok = await refreshPosition({ force: true });
  if (!ok && !myPos) {
    wx = null;
    paintWeather();
  }
}

function setFreshPosition(p) {
  useMyPosition(p, { force: true });
  startGeoWatch();
}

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

/* ---------- voce ---------- */
const LANG_TAG = { it: "it-IT", en: "en-GB", es: "es-ES", pt: "pt-BR" };
let recog = null;
let recording = false;
let mediaRec = null;
let recChunks = [];
let recStopTimer = null;
let lastWasVoice = false;
let voiceOn = localStorage.getItem("fuori.voice") === "1";

function micUi(on) {
  const mic = $("#aiMic");
  if (mic) {
    mic.classList.toggle("rec", Boolean(on));
    mic.setAttribute("aria-label", t(on ? "ai.recording" : "ai.rec"));
  }
  const big = $("#aiRecBtn");
  if (big) big.classList.toggle("on", Boolean(on));
  const rs = $("#aiRecState");
  if (rs) rs.textContent = on ? t("ai.recording") : "Tocca il microfono e parla. Tocca ancora per fermarti.";
}

function stopVoice() {
  clearTimeout(recStopTimer);
  try { recog?.stop(); } catch {}
  try { if (mediaRec && mediaRec.state !== "inactive") mediaRec.stop(); } catch {}
  recording = false;
  micUi(false);
}

function srSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// la voce: registro sempre l'audio e lo faccio trascrivere dal server, che sente
// anche le parole dette piano. Il riconoscimento del telefono resta solo per farti
// vedere le parole mentre parli: se il server non risponde uso quello.
let srDettato = "";
let haRegistratore = false;

async function startVoice() {
  if (recording) { stopVoice(); return; }
  if (!navigator.mediaDevices?.getUserMedia) { toast(t("ai.micNo")); return; }
  lastWasVoice = true;
  recording = true;
  srDettato = "";
  haRegistratore = false;
  micUi(true);
  const input = $("#aiInput");
  input.value = "";
  input.placeholder = t("ai.recording");

  // 1) registro l'audio vero: è questo che poi diventa testo
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // se nel frattempo hai già fermato, non lascio il microfono acceso
    if (!recording) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
    const mime = candidates.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";
    mediaRec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recChunks = [];
    haRegistratore = true;
    mediaRec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    mediaRec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      const blob = new Blob(recChunks, { type: mediaRec.mimeType || "audio/webm" });
      // niente audio (troppo silenzio o permesso negato): uso quello che ha sentito il telefono
      if (blob.size < 1200) {
        if (srDettato) { input.value = srDettato; askAi(); }
        else toast(t("ai.micHeard"));
        return;
      }
      transcribe(blob, srDettato);
    };
    mediaRec.start();
  } catch {
    mediaRec = null;
    haRegistratore = false;
  }

  // 2) intanto il telefono mi mostra le parole mentre le dici
  if (srSupported()) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    recog = new SR();
    recog.lang = LANG_TAG[lang] || "it-IT";
    recog.interimResults = true;
    recog.continuous = true;
    recog.maxAlternatives = 3;
    let finalText = "";
    recog.onresult = (ev) => {
      let tmp = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const part = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += part;
        else tmp += part;
      }
      srDettato = normalizzaDettato(finalText + tmp).slice(0, 300);
      input.value = srDettato;
      clearTimeout(recStopTimer);
      // silenzio lungo: chiudo io, ma lascio il tempo di pensare a una frase
      recStopTimer = setTimeout(() => { if (recording) stopVoice(); }, 25000);
    };
    recog.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        toast(t("ai.micDenied"));
        if (!haRegistratore) { recording = false; micUi(false); input.placeholder = t("ai.ph"); }
      }
      // no-speech, network, aborted: non fermo la registrazione, riparte da sola
    };
    recog.onend = () => {
      // il telefono chiude da solo dopo una pausa: riparto subito, senza perdere il resto
      if (recording) {
        setTimeout(() => { if (recording) { try { recog.start(); } catch {} } }, 120);
        return;
      }
      micUi(false);
      input.placeholder = t("ai.ph");
      if (!haRegistratore) {
        const text = normalizzaDettato(input.value);
        if (text) { input.value = text; askAi(); }
        else toast(t("ai.micHeard"));
      }
    };
    try {
      recog.start();
    } catch {}
  }

  if (!haRegistratore && !srSupported()) {
    recording = false;
    micUi(false);
    input.placeholder = t("ai.ph");
    toastErr(t("ai.micDenied"));
    return;
  }
  recStopTimer = setTimeout(() => stopVoice(), 45000);
}

// il dettato arriva tutto maiuscolo o con maiuscole a caso: lo rimetto normale.
// La maiuscola resta solo a inizio frase, così si legge come si parla.
function normalizzaDettato(t) {
  let s = String(t || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.toLowerCase();
  s = s.replace(/(^|[.!?]\s+)([a-zà-öø-ÿ])/g, (m, pre, c) => pre + c.toUpperCase());
  return s;
}

function blobToB64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
    fr.readAsDataURL(blob);
  });
}

// Il telefono registra in webm/opus, che il trascrittore del server non legge:
// la trascrizione falliva e restavano le parole sbagliate del telefono.
// Qui porto l'audio a 16 kHz mono e lo impacchetto in WAV, che si trascrive sempre.
function wavDaCampioni(campioni, rate) {
  const n = campioni.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const scrivi = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  scrivi(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  scrivi(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  scrivi(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const c = Math.max(-1, Math.min(1, campioni[i]));
    v.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

async function audioInWav(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  try {
    const originale = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    let dati = originale;
    if (Off) {
      const off = new Off(1, Math.max(1, Math.ceil(originale.duration * rate)), rate);
      const src = off.createBufferSource();
      src.buffer = originale;
      src.connect(off.destination);
      src.start();
      dati = await off.startRendering();
    }
    // un canale solo: due tracce raddoppiano il peso senza aiutare la trascrizione
    const canali = dati.numberOfChannels;
    const lunghi = dati.length;
    const mono = new Float32Array(lunghi);
    for (let c = 0; c < canali; c++) {
      const traccia = dati.getChannelData(c);
      for (let i = 0; i < lunghi; i++) mono[i] += traccia[i] / canali;
    }
    return wavDaCampioni(mono, dati.sampleRate);
  } catch {
    return null;
  } finally {
    try { ctx.close(); } catch {}
  }
}

async function transcribe(blob, ripiego) {
  const mic = $("#aiMic");
  const input = $("#aiInput");
  if (mic) mic.classList.add("busy");
  input.placeholder = t("ai.transcribing");
  // le parole del telefono sono meno precise: le lascio scritte nel campo,
  // così le controlli e correggi prima di mandarle (prima partivano da sole
  // e l'AI rispondeva a una frase che non era quella detta)
  const usaRipiego = () => {
    if (ripiego) {
      input.value = ripiego;
      input.focus();
      toast("Ho scritto quello che ho capito: controlla e premi invio.");
    } else toast(t("ai.micHeard"));
  };
  try {
    const wav = await audioInWav(blob);
    const invio = wav || blob;
    const b64 = await blobToB64(invio);
    const r = await Promise.race([
      api("/stt", { method: "POST", body: JSON.stringify({ audio: b64, mime: invio.type.split(";")[0], lang, device }) }),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 25000)),
    ]);
    const text = normalizzaDettato(String(r.text || "")).slice(0, 300);
    if (!text) return usaRipiego();
    input.value = text;
    askAi();
  } catch (err) {
    // il server non ha capito o ci ha messo troppo: meglio le parole del telefono che niente
    usaRipiego();
  } finally {
    if (mic) mic.classList.remove("busy");
    input.placeholder = t("ai.ph");
  }
}

// voci femminili, per lingua: le prime che si trovano nel telefono
const FEMALE_NAMES = {
  it: ["alice", "elsa", "isabella", "federica", "silvia", "vittoria", "paola", "google italiano"],
  en: ["sonia", "libby", "hazel", "samantha", "karen", "moira", "tessa", "google uk english female", "google us english"],
  es: ["monica", "mónica", "paulina", "sabina", "helena", "laura", "google español"],
  pt: ["luciana", "joana", "fernanda", "ines", "inês", "maria", "google português do brasil"],
};
const MALE_NAMES = ["diego", "cosimo", "marco", "luca", "paolo", "giorgio", "roberto", "alessandro",
  "mauro", "daniel", "alex", "fred", "rishi", "oliver", "arthur", "george", "james", "jorge", "juan",
  "pablo", "enrique", "carlos", "felipe", "ricardo", "joaquim", "thiago"];

/* la voce: frasi corte, piccole pause, ritmo che cambia — è questo che la fa sembrare viva */
const FRASI_STORTE = [
  [/\bun albebero\b/gi, "un albero"],
  [/\balbebero\b/gi, "albero"],
  [/\balberbero\b/gi, "albero"],
  [/\bmetti comodo\b/gi, "mettiti comodo"],
  [/\bmetti tranquill([oa])\b/gi, "mettiti tranquill$1"],
  [/\bmetti a posto\b/gi, "mettiti a posto"],
  [/\bmetti seduto\b/gi, "mettiti seduto"],
  [/\b(niente|nulla|qualcosa) di in programma\b/gi, "$1 in programma"],
];

// una domanda senza "?" la voce la legge come un'affermazione
// una frase è una domanda solo se COMINCIA come una domanda: prima
// bastava la parola "vuoi" o "possiamo" dentro la frase e trasformavo
// anche le affermazioni ("se vuoi possiamo andare al mare" -> "?")
const APERTURE_DOMANDA = /^(cosa|che cosa|come mai|come faccio|quando|dove|chi|perché|perche|quale|quali|quanto|quanta|quanti|quante|ti va|ti piacerebbe|ti andrebbe|vuoi|preferisci|hai voglia|hai bisogno|hai tempo|sei (?:stanco|stanca|sicuro|pronto)|puoi|sai|andiamo|facciamo|ci stai|che ne dici|dimmi|mi consigli|mi dici|secondo te)\b/i;
const NON_DOMANDA = /^(come sempre|come al solito|come sai|come dicevo|quando ero|quando posso|dove possibile|chi vivrà|per quanto mi riguarda)\b/i;

function domandeGiuste(t) {
  const testo = String(t || "");
  if (!testo) return testo;
  const pezzi = testo.split(/([.!?]+\s+)/);
  for (let i = 0; i < pezzi.length; i += 2) {
    const frase = pezzi[i];
    if (!frase) continue;
    const pulita = frase.trim();
    if (!pulita || /[?!:]$/.test(pulita)) continue;
    if (NON_DOMANDA.test(pulita)) continue;
    if (!APERTURE_DOMANDA.test(pulita)) continue;
    const senzaPunto = pulita.replace(/\.+$/, "");
    const spazio = frase.length - frase.replace(/\s+$/, "").length;
    pezzi[i] = senzaPunto + "?" + (spazio ? " " : "");
    // il punto che c'era prima va tolto, se no resta "?."
    if (pezzi[i + 1]) pezzi[i + 1] = pezzi[i + 1].replace(/[.!?]+/g, "") || " ";
  }
  return pezzi.join("");
}

// i due punti a metà frase sono una pausa: al loro posto va una virgola.
// Orari (20:30) e link restano interi.
function pausaConVirgola(t) {
  let s = String(t || "");
  if (s.indexOf(":") < 0) return s;
  s = s.replace(/(\d):(\d)/g, "$1\u0001$2").replace(/(\d):(?=\D|$)/g, "$1\u0001");
  s = s.replace(/(https?):(?=\/|$)/gi, "$1\u0002").replace(/:\/\//g, "\u0002//");
  s = s.replace(/([.!?…])\s*:\s*/g, "$1 ");
  s = s.replace(/\s*:\s*/g, ", ");
  s = s.replace(/\s+,/g, ",").replace(/,\s*,/g, ", ");
  return s.replace(/\u0001/g, ":").replace(/\u0002/g, ":");
}

// solo i refusi visti davvero: niente regole larghe che rovinano parole giuste
function paroleGiuste(t) {
  let s = pausaConVirgola(t);
  for (const [cerca, metti] of FRASI_STORTE) s = s.replace(cerca, metti);
  return s;
}

// "alle20:00" capita anche nel testo scritto: lo sistemo mentre arriva
function aggiustaTestoAI(t) {
  return String(t || "").replace(/([a-zà-ù])(\d{1,2}[:.]\d{2})/gi, "$1 $2");
}

// Una risposta dell'assistente non deve sembrare un disco rotto: qui tolgo
// parole e frasi ripetute e chiudo il testo a due frasi. Serve anche mentre
// arriva (lo streaming a volte rimanda lo stesso pezzo due volte).
function rispostaPulita(t) {
  let s = String(t || "").replace(/\s+/g, " ").trim();
  if (!s) return s;
  // "ciao ciao ciao" -> "ciao"
  s = s.replace(/(^|\s)([a-zà-ÿ']+)(?:\s+\2)+(?=\s|$|[,.!?;:])/gi, "$1$2");
  // lo stesso pezzo di due o tre parole ripetuto subito dopo
  const chiave = (w) => String(w || "").toLowerCase().replace(/[^\wà-ÿ']/g, "");
  for (let giro = 0; giro < 6; giro++) {
    const w = s.split(/\s+/).map(chiave);
    let tolto = false;
    for (let n = Math.min(10, Math.floor(w.length / 2)); n >= 2 && !tolto; n--) {
      for (let i = 0; i + 2 * n <= w.length; i++) {
        let uguale = true;
        for (let k = 0; k < n; k++) {
          if (!w[i + k] || w[i + k] !== w[i + n + k]) { uguale = false; break; }
        }
        if (uguale) {
          const orig = s.split(/\s+/);
          orig.splice(i + n, n);
          s = orig.join(" ");
          tolto = true;
          break;
        }
      }
    }
    if (!tolto) break;
  }
  // frasi identiche una dopo l'altra
  const frasi = s.match(/[^.!?…]+[.!?…]*/g) || [s];
  const tenute = [];
  for (const f of frasi) {
    const testo = f.trim();
    if (!testo) continue;
    const k = testo.toLowerCase().replace(/[^\wà-ÿ ]/g, "").trim();
    const prima = tenute.length ? tenute[tenute.length - 1].toLowerCase().replace(/[^\wà-ÿ ]/g, "").trim() : "";
    if (k && k === prima) continue;
    tenute.push(testo);
  }
  s = tenute.join(" ").replace(/\s+/g, " ").trim();
  // due frasi bastano: se il modello si allunga chiudo all'ultimo punto buono
  const pezzi = s.match(/[^.!?…]+[.!?…]+/g) || [s];
  if (pezzi.length > 3) s = pezzi.slice(0, 3).join(" ").trim();
  if (s.length > 320) {
    const taglio = s.slice(0, 320);
    const punto = Math.max(taglio.lastIndexOf("."), taglio.lastIndexOf("!"), taglio.lastIndexOf("?"));
    s = (punto > 120 ? taglio.slice(0, punto + 1) : taglio.replace(/\s+\S*$/, "") + "…").trim();
  }
  return s;
}

function testoPerVoce(raw) {
  let s = domandeGiuste(paroleGiuste(String(raw || "").replace(/\r/g, "")));
  s = s.replace(/```[\s\S]*?```/g, " ");
  s = s.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, "$1"); // [testo](link) -> testo
  s = s.replace(/https?:\/\/\S+/g, " ");
  s = s.replace(/^\s*[-*•·]\s+/gm, "");                  // elenchi puntati
  // un a capo è una fine di frase: se prima non c'è punteggiatura metto il punto,
  // così la voce fa la pausa giusta invece di attaccare tutto con una virgola
  s = s.replace(/\n+/g, (m, off, str) => {
    const prima = str.slice(0, off).trim().slice(-1);
    return /[.!?…:;,]/.test(prima) ? " " : ". ";
  });
  s = s.replace(/[*_#`>|]/g, "");
  s = s.replace(/[→➜➡–—]/g, ",");
  s = s.replace(/[•●·]/g, ",");
  s = s.replace(/…+|(\.\s*){2,}/g, ",");
  s = s.replace(/\bkm\b/g, "chilometri");
  // a volte il modello attacca l'ora alla parola ("alle20:00"): la voce la stacca
  s = s.replace(/([a-zà-ù])(\d{1,2}[:.]\d{2})/gi, "$1 $2");
  try { s = s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " "); } catch {}
  s = s.replace(/\s+/g, " ");
  s = s.replace(/\s+([,.;:!?])/g, "$1");   // " ," -> ","
  s = s.replace(/([,;])(?=\S)/g, "$1 ");   // virgola attaccata alla parola dopo (i due punti no: 18:30)
  s = s.replace(/([.!?])(\s*[.!?])+/g, "$1");
  s = s.replace(/\s+/g, " ").trim();
  if (s && !/[.!?…]$/.test(s)) s += ".";
  return s.slice(0, 1170);
}

function frasiDi(testo) {
  const pezzi = testo.match(/[^.!?…]+[.!?…]*/g) || [testo];
  const out = [];
  for (let p of pezzi) {
    p = p.replace(/^[\s,;:.!?]+/, "").trim();
    if (!p) continue;
    while (p.length > 170) {
      const virgola = p.lastIndexOf(",", 170);
      const taglio = virgola > 70 ? virgola + 1 : 170;
      out.push(p.slice(0, taglio).trim());
      // il pezzo appena messo va tolto: prima restava lì e la voce ricominciava da capo
      p = p.slice(taglio).replace(/^[\s,;:.!?]+/, "").trim();
    }
    if (p) out.push(p);
  }
  // pezzi cortissimi ("Peccato.") fanno la voce a scatti: si attaccano al vicino
  const fusi = [];
  for (const pezzo of out) {
    const prima = fusi[fusi.length - 1];
    if (prima && (prima.length < 28 || pezzo.length < 22) && prima.length + pezzo.length <= 180) {
      fusi[fusi.length - 1] = prima + " " + pezzo;
    } else {
      fusi.push(pezzo);
    }
  }
  return fusi.slice(0, 16);
}

let voceToken = 0;

// come deve suonare la voce: femminile (la voce naturale di Google) o maschile
// una voce sola, sempre la stessa: quella di Google Traduttore in italiano, naturale e
// senza quota. Se un giorno non risponde più, il server ripiega da solo su un'altra voce
// (sempre femminile o maschile, mai robotica). Niente più scelta: era solo un dubbio in più.
const voceSesso = "f";
const voceTimbro = new Map();   // url dell'audio -> "robot" se va abbassata di tono
const voceByte = new Map();     // url -> i byte veri dell'audio, per poterlo rielaborare
const voceGrave = new Map();    // url -> audio già abbassato di tono
let audioCtx = null;

function ctxAudio() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  if (!audioCtx) audioCtx = new C();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function paintSesso() {
  for (const b of document.querySelectorAll("#aiSesso button")) b.classList.toggle("on", b.dataset.s === voceSesso);
}

// abbassa il tono senza rallentare: allungo i campioni e poi li riaccorcio.
// Il ritmo resta quello di prima, il timbro diventa maschile.
function abbassaTono(campioni, rate, quanto) {
  const grana = Math.max(64, Math.floor(rate * 0.04));
  const passoDentro = Math.floor(grana / 2);
  const passoFuori = Math.max(1, Math.round(passoDentro / quanto));
  const lunga = Math.ceil(campioni.length / quanto) + grana;
  const out = new Float32Array(lunga);
  const pesi = new Float32Array(lunga);
  const fin = new Float32Array(grana);
  for (let i = 0; i < grana; i++) fin[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (grana - 1));
  for (let s = 0, o = 0; s + grana < campioni.length; s += passoDentro, o += passoFuori) {
    for (let i = 0; i < grana; i++) {
      out[o + i] += campioni[s + i] * fin[i];
      pesi[o + i] += fin[i];
    }
  }
  for (let i = 0; i < lunga; i++) if (pesi[i] > 0.0001) out[i] /= pesi[i];
  return out;
}

async function audioMaschile(url) {
  if (voceGrave.has(url)) return voceGrave.get(url);
  const ctx = ctxAudio();
  if (!ctx) return null;
  const byte = voceByte.get(url);
  if (!byte) return null;
  const buf = await ctx.decodeAudioData(byte.slice().buffer);
  const quanto = 0.84;                       // circa tre semitoni più in basso
  const allungato = abbassaTono(buf.getChannelData(0), buf.sampleRate, quanto);
  const finale = ctx.createBuffer(1, Math.floor(allungato.length * quanto), buf.sampleRate);
  const dst = finale.getChannelData(0);
  for (let j = 0; j < dst.length; j++) {
    const pos = j / quanto;
    const i = Math.floor(pos);
    const f = pos - i;
    dst[j] = (allungato[i] || 0) * (1 - f) + (allungato[i + 1] || 0) * f;
  }
  if (voceGrave.size > 24) voceGrave.clear();
  voceGrave.set(url, finale);
  return finale;
}

// la voce buona arriva dal server; se non c'è, si usa quella del telefono
const voceCache = new Map();
let voceAudio = null;
// dopo "ferma la voce" (o con la voce spenta) non deve più uscire un suono,
// nemmeno la risposta che stava arrivando in quel momento: si torna a parlare
// solo quando arriva una domanda nuova.
let voceZitta = false;
// tutte le sorgenti audio che possono parlare: se ne accendo una, spengo le altre
const voceFonti = new Set();

function zittisciTutto() {
  if (voceAudio) {
    try { voceAudio.pause(); } catch {}
    try { voceAudio.currentTime = 0; } catch {}
    voceAudio = null;
  }
  for (const f of voceFonti) {
    try { f.onended = null; f.stop(); } catch {}
  }
  voceFonti.clear();
  voceFine = 0;
  try { speechSynthesis.cancel(); } catch {}
}

function fermaVoce() {
  voceToken++;
  voceZitta = true;
  zittisciTutto();
}

// ferma subito quello che sta dicendo
function stopVoce() {
  voceToken++;
  voceZitta = true;
  zittisciTutto();
  if (voceSess) voceSess.fine = true;
  const b = $("#aiStop");
  if (b) b.hidden = true;
}

function spezzaPerVoce(pulito, max = 380) {
  const frasi = frasiDi(pulito);
  const pezzi = [];
  let cur = "";
  for (const f of frasi) {
    if (cur && (cur + " " + f).length > max) { pezzi.push(cur); cur = f; }
    else cur = cur ? cur + " " + f : f;
  }
  if (cur) pezzi.push(cur);
  return pezzi.slice(0, 12);
}

// la voce si accoda nel tempo: il pezzo dopo parte esattamente quando finisce quello prima
let voceFine = 0;
const bufferVoce = new Map();

async function bufferDi(url, ctx) {
  const preso = bufferVoce.get(url);
  if (preso) return preso;
  try {
    const r = await fetch(url);
    const ab = await r.arrayBuffer();
    const buf = await ctx.decodeAudioData(ab);
    if (bufferVoce.size > 30) bufferVoce.clear();
    bufferVoce.set(url, buf);
    return buf;
  } catch {
    return null;
  }
}

function playVoceElemento(url, token, velocita = 1.08) {
  return new Promise((res) => {
    let chiuso = false;
    let guardia = 0;
    const finisci = () => { if (chiuso) return; chiuso = true; clearInterval(guardia); res(); };
    const audio = new Audio(url);
    voceAudio = audio;
    const robot = voceTimbro.get(url) === "robot" && voceSesso === "m";
    try { audio.playbackRate = robot ? Math.pow(2, -250 / 1200) : velocita; } catch {}
    if (robot) {
      try { audio.preservesPitch = false; audio.mozPreservesPitch = false; audio.webkitPreservesPitch = false; } catch {}
    }

    audio.onended = finisci;
    audio.onerror = finisci;
    audio.onpause = finisci;
    // se il telefono blocca l'avvio (capita appena acceso lo schermo) la voce non parte e
    // l'attesa resterebbe appesa per sempre: la sblocco io dopo sei secondi di silenzio
    let ultimo = Date.now();
    audio.ontimeupdate = () => { ultimo = Date.now(); };
    guardia = setInterval(() => { if (Date.now() - ultimo > 6000) finisci(); }, 1500);
    audio.play().catch(finisci);
  });
}

// mette in coda il pezzo e torna subito: la voce scorre mentre il pezzo dopo si scarica
async function playVoce(url, token) {
  if (token !== voceToken) return;
  const stopBtn = $("#aiStop");
  if (stopBtn) stopBtn.hidden = false;
  // una velocità sola, svelta ma non affannata
  const velocita = voceSesso === "m" ? 1.11 : 1.16;
  const ctx = ctxAudio();
  if (ctx) {
    try { if (ctx.state !== "running") await ctx.resume(); } catch {}
    const grezzo = ctx.state === "running" ? await bufferDi(url, ctx) : null;
    const buf = grezzo ? senzaSilenzi(grezzo, ctx) : null;
    if (buf && token === voceToken && !voceZitta) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // se la voce è quella di Google e serve maschile, abbasso il tono con il detune:
      // è come rallentare il nastro, quindi il timbro resta naturale (niente ronzio)
      const robot = voceTimbro.get(url) === "robot" && voceSesso === "m";
      const fattore = robot ? Math.pow(2, -250 / 1200) : velocita;
      if (robot) {
        src.playbackRate.value = 1;
        try { src.detune.value = -250; } catch {}
      } else {
        src.playbackRate.value = velocita;
      }
      src.connect(ctx.destination);
      // parte esattamente quando finisce il pezzo prima: nessun buco, nessun salto
      // se il pezzo prima è già finito (rete lenta) non lo faccio partire a metà
    const quando = voceFine && voceFine > ctx.currentTime ? voceFine + 0.05 : ctx.currentTime + 0.03;
    const inizio = quando;
      voceFine = inizio + (buf.duration || 0) / fattore;
      voceFonti.add(src);
      src.onended = () => voceFonti.delete(src);
      voceAudio = { pause: () => { try { src.onended = null; src.stop(); } catch {} } };
      src.start(inizio);
      return;
    }
  }
  await playVoceElemento(url, token, velocita);
}

// ogni pezzo arriva con un pezzetto di silenzio in testa e in coda: incollati
// facevano degli scalini fastidiosi. Lo taglio e lascio solo un respiro breve.
const vocePulita = new Map();

function senzaSilenzi(buf, ctx) {
  if (!buf || vocePulita.has(buf)) return vocePulita.get(buf) || buf;
  try {
    const canali = [];
    for (let c = 0; c < buf.numberOfChannels; c++) canali.push(buf.getChannelData(c));
    const soglia = 0.012;
    const forte = (i) => canali.some((ch) => Math.abs(ch[i] || 0) > soglia);
    let primo = 0;
    while (primo < canali[0].length && !forte(primo)) primo += 2;
    let ultimo = canali[0].length - 1;
    while (ultimo > 0 && !forte(ultimo)) ultimo -= 2;
    // lascio un filo di respiro ai due bordi: tagliando troppo vicino alla
    // prima consonante la parola sembrava mozzata
    const inizio = Math.max(0, primo - buf.sampleRate * 0.03);
    const fine = Math.min(canali[0].length, ultimo + buf.sampleRate * 0.06);
    if (fine - inizio < buf.sampleRate * 0.06) {
      vocePulita.set(buf, buf);
      return buf;
    }
    const out = ctx.createBuffer(buf.numberOfChannels, Math.floor(fine - inizio), buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(canali[c].subarray(Math.floor(inizio), Math.floor(fine)), c);
    // 8 millesimi di dissolvenza ai due bordi: senza, al taglio si sente un tic
    const sfuma = Math.min(Math.floor(buf.sampleRate * 0.014), Math.floor(out.length / 8));
    for (let c = 0; c < out.numberOfChannels; c++) {
      const dati = out.getChannelData(c);
      for (let i = 0; i < sfuma; i++) {
        const k = i / sfuma;
        dati[i] *= k;
        dati[dati.length - 1 - i] *= k;
      }
    }
    if (vocePulita.size > 40) vocePulita.clear();
    vocePulita.set(buf, out);
    return out;
  } catch {
    return buf;
  }
}

// aspetta che la coda finisca davvero (serve per nascondere "ferma" al momento giusto)
async function attesaVoceFine(token) {
  const ctx = audioCtx;
  if (!ctx) return;
  const scadenza = Date.now() + 90000;
  while (token === voceToken && !voceZitta && ctx.currentTime < (voceFine || 0) - 0.05 && Date.now() < scadenza) {
    await attesa(120);
  }
}

// ---------- la voce: una sola sessione, poche richieste, niente voce del telefono ----------
// la voce gratuita di Google regge circa tre richieste al minuto per modello:
// quindi una risposta si legge in DUE richieste (prima frase, poi il resto), mai frase per frase.
let voceSess = null;

const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

async function prendiVoce(testo, prima) {
  const chiave = lang + "|" + voceSesso + "|" + testo;
  const preso = voceCache.get(chiave);
  if (preso) return preso;
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    try {
      const r2 = await api("/speak", { method: "POST", body: JSON.stringify({ text: testo, lang, device, quota: prima, voice: voceSesso }) });
      if (r2.audio) {
        const bytes = Uint8Array.from(atob(r2.audio), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: r2.mime || "audio/wav" }));
        if (voceCache.size > 40) voceCache.clear();
        voceCache.set(chiave, url);
        voceTimbro.set(url, r2.timbro || "");
        voceByte.set(url, bytes);
        return url;
      }
    } catch (e) {
      // quota finita: insistere non serve, meglio stare zitti che far parlare il telefono
      if (e && e.status === 429) return null;
    }
    await attesa(tentativo === 0 ? 250 : 600);
    if (testo && voceToken === (voceSess && voceSess.token)) { /* riprovo sulla stessa sessione */ }
  }
  return null;
}

// quando un pezzo non arriva in tempo, la voce del telefono prende il posto
// di quello che manca: meglio un timbro diverso che un silenzio in mezzo alla frase
function parlaConTelefono(testo) {
  return new Promise((res) => {
    try {
      if (!("speechSynthesis" in window)) return res();
      const u = new SpeechSynthesisUtterance(String(testo || ""));
      u.lang = lang === "en" ? "en-GB" : lang === "es" ? "es-ES" : lang === "pt" ? "pt-PT" : "it-IT";
      u.rate = 1.0;
      u.pitch = 1.0;
      const voci = speechSynthesis.getVoices() || [];
      const fem = voci.find((v) => (FEMALE_NAMES[lang] || FEMALE_NAMES.it).some((n) => String(v.name).toLowerCase().includes(n)));
      if (fem) u.voice = fem;
      let finito = false;
      const chiudi = () => { if (!finito) { finito = true; clearTimeout(guardia); res(); } };
      const guardia = setTimeout(chiudi, 20000);
      u.onend = chiudi;
      u.onerror = chiudi;
      speechSynthesis.speak(u);
    } catch {
      res();
    }
  });
}

function voceNuova(onEnd) {
  stopVoceSilenzioso();
  voceToken++;
  const s = { token: voceToken, pezzi: [], letti: 0, pronti: 0, fine: false, onEnd, pompa: null, aria: false };
  voceSess = s;
  return s;
}

function voceAccoda(s, testo, prima) {
  const pulito = testoPerVoce(testo);
  if (!pulito) return;
  const ultimo = s.pezzi.length ? s.pezzi[s.pezzi.length - 1].testo : "";
  if (ultimo && (ultimo === pulito || ultimo.endsWith(pulito))) return;
  // pezzi da un paio di frasi: ognuno è pronto mentre il precedente suona,
  // così la voce non si ferma ad aspettare (e il server unisce comunque le parti lunghe)
  // il primo pezzo breve (la voce parte subito), quelli dopo lunghi: meno viaggi,
  // meno attese in mezzo alle frasi. Il server unisce comunque le parti.
  const frasi = frasiDi(pulito);
  let cur = "";
  const chiudi = () => {
    if (cur) { s.pezzi.push({ testo: cur, url: null }); cur = ""; }
  };
  for (const f of frasi) {
    const primo = s.pezzi.length === 0;
    // ogni pezzo resta sotto i 195 caratteri che Google legge in una volta:
    // così non taglia mai una frase a metà e la punteggiatura resta intera
    const limite = primo ? 200 : 190;
    if (cur && (cur + " " + f).length > limite) { chiudi(); cur = f; }
    else cur = cur ? cur + " " + f : f;
    // la prima frase parte da sola appena è completa: la voce comincia prima
    // e la domanda si sente come domanda, non spezzata in parole
    if (primo) chiudi();
  }
  chiudi();
}

function voceAvvia(s) {
  if (s.token !== voceToken) return Promise.resolve();
  if (!s.pompa) s.pompa = pompaVoce(s);
  return s.pompa;
}

async function pompaVoce(s) {
  const scarica = (i) => {
    const p = s.pezzi[i];
    if (!p) return Promise.resolve(null);
    if (!p.url) p.url = prendiVoce(p.testo, i === 0).catch(() => null);
    return p.url;
  };
  while (s.token === voceToken && !voceZitta) {
    // tengo già pronta la frase dopo: quando finisce una, la successiva parte subito
    for (let k = s.pronti; k < s.pezzi.length && k < s.letti + 2; k++) {
      scarica(k)
        .then((u) => {
          if (!u) return;
          const c = ctxAudio();
          if (c) bufferDi(u, c).catch(() => {});
        })
        .catch(() => {});
    }
    s.pronti = Math.min(s.pezzi.length, s.letti + 2);
    if (s.letti < s.pezzi.length) {
      const url = await scarica(s.letti);
      if (s.token !== voceToken) return;
      if (url) await playVoce(url, s.token);
      else if (s.token === voceToken && !voceZitta) {
        // la voce del telefono parla fuori dalla coda: azzero il conto,
        // se no il pezzo dopo le partiva sopra (ed era quello l'impappinamento)
        voceFine = 0;
        await parlaConTelefono(s.pezzi[s.letti].testo);
        voceFine = 0;
      }
      s.letti++;
      continue;
    }
    if (s.fine) break;
    await attesa(90);
  }
  if (s.token !== voceToken) return;
  await attesaVoceFine(s.token);
  if (s.token !== voceToken) return;
  const b = $("#aiStop");
  if (b) b.hidden = true;
  if (typeof s.onEnd === "function") s.onEnd();
}

function stopVoceSilenzioso() {
  zittisciTutto();
}

// legge un testo già completo (risposte dalla memoria, risposte locali)
function parlaTesto(testo, onEnd) {
  if (!voiceOn || voceZitta) {
    if (typeof onEnd === "function") onEnd();
    return Promise.resolve();
  }
  const s = voceNuova(onEnd);
  voceAccoda(s, String(testo || ""), true);
  s.fine = true;
  return voceAvvia(s);
}

// prende il testo che arriva mentre scrive: prima frase corta subito, poi pezzi grandi
function voceInDiretta() {
  if (!voiceOn || voceZitta) {
    const muta = () => {};
    return { mangia: muta, chiudi: () => Promise.resolve(), sessione: null };
  }
  const s = voceNuova();
  let parlato = "";
  let aperta = false;
  const mangia = (parziale) => {
    const nuovo = parziale.slice(parlato.length);
    if (!nuovo) return;
    let pezzo = "";
    if (!aperta) {
      // la prima frase: appena arriva il PRIMO punto la voce parte (frase corta = voce prima)
      // la prima frase parte appena c'è un punto o una virgola: la voce buona arriva prima
      // soglie basse di proposito: la prima frase parte appena c'è qualcosa da dire,
      // così la voce comincia mentre il testo sta ancora arrivando
      // la prima frase si chiude quando c'è davvero una fine frase, non dopo
      // due parole: così la voce non parte a metà pensiero
      const punto = nuovo.search(/[.!?…](?=\s|$)/);
      if (punto >= 20) pezzo = nuovo.slice(0, punto + 1);
      else if (nuovo.length >= 70) {
        const virgola = nuovo.lastIndexOf(", ", 90);
        if (virgola >= 45) pezzo = nuovo.slice(0, virgola + 1);
      }
      if (!pezzo && nuovo.length >= 100) {
        const spazio = nuovo.lastIndexOf(" ", 110);
        if (spazio > 0) pezzo = nuovo.slice(0, spazio);
      }
    } else if (nuovo.length > 150) {
      // taglio dove la voce può fermarsi bene: prima un punto, poi una virgola,
      // dentro i 195 caratteri che Google legge in una volta. Mai a metà frase.
      const punto = nuovo.lastIndexOf(". ", 190);
      if (punto > 40) pezzo = nuovo.slice(0, punto + 1);
      else if (nuovo.length > 190) {
        const virgola = nuovo.lastIndexOf(", ", 190);
        if (virgola > 110) pezzo = nuovo.slice(0, virgola + 1);
        else {
          const spazio = nuovo.lastIndexOf(" ", 190);
          if (spazio > 0) pezzo = nuovo.slice(0, spazio);
        }
      }
    }
    if (!pezzo.trim()) return;
    parlato += pezzo;
    aperta = true;
    voceAccoda(s, pezzo, !s.pezzi.length);
    voceAvvia(s);
  };
  const chiudi = (finale) => {
    const testo = String(finale || "");
    let i = 0;
    while (i < parlato.length && i < testo.length && parlato[i] === testo[i]) i++;
    // se il taglio cade dentro una parola, salto la parola: meglio perderla che dirla due volte
    while (i > 0 && i < testo.length && !/\s/.test(testo[i - 1])) i++;
    const resto = testo.slice(i).trim();
    if (resto) voceAccoda(s, resto, !s.pezzi.length);
    else if (!aperta) voceAccoda(s, testo, true);
    s.fine = true;
    voceAvvia(s);
    return s.pompa || Promise.resolve();
  };
  return { mangia, chiudi, sessione: s };
}



/* ---------- modalità dialogo: botta e risposta a voce ---------- */
let dialogOn = false;
let dialogBusy = false;
let dialogAscolto = false;   // vero quando il pulsante è rosso e sta parlando lui
let dialogRecog = null;
let dialogTimer = null;
let dialogBuf = "";
// l'ultimo pezzo già scritto dal telefono: il riconoscimento a volte lo
// rimanda uguale dopo ogni pausa e la frase diventava un disco rotto
let dialogUltimoFinal = "";

function srSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function dialogUi(state) {
  const b = $("#aiConvBtn");
  const st = $("#aiConvState");
  if (b) {
    b.classList.toggle("conv", dialogOn);
    // rosso = sta parlando lui, verde = la parola è della voce
    b.classList.toggle("on", dialogAscolto);
    b.setAttribute("aria-pressed", dialogAscolto ? "true" : "false");
    b.setAttribute("aria-label", dialogAscolto ? t("ai.convListening") : t("ai.convTurn"));
  }
  if (st) {
    st.textContent =
      state || (dialogOn ? (dialogAscolto ? t("ai.convListening") : t("ai.convTurn")) : t("ai.convStart"));
  }
}

function stopDialog() {
  dialogOn = false;
  dialogBusy = false;
  dialogAscolto = false;
  clearTimeout(dialogTimer);
  dialogTimer = null;
  try { dialogRecog?.abort?.(); } catch {}
  dialogRecog = null;
  try { speechSynthesis.cancel(); } catch {}
  const input = $("#aiInput");
  if (input) { input.placeholder = t("ai.ph"); input.value = ""; }
  dialogUi();
}

function startDialog() {
  if (!srSupported()) {
    // niente riconoscimento continuo: passo al modo "registra", che funziona lo stesso
    toast(t("ai.dialogNoSr"));
    setAiMode("registra");
    return;
  }
  dialogOn = true;
  dialogBusy = false;
  if (!voiceOn) {
    voiceOn = true;
    localStorage.setItem("fuori.voice", "1");
    renderVoice();
  }
  dialogUi(t("ai.dialogListen"));
  listenTurn();
}

function listenTurn() {
  if (!dialogOn || dialogBusy) return;
  voceZitta = false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  try { dialogRecog?.abort?.(); } catch {}
  const r = new SR();
  dialogRecog = r;
  r.lang = LANG_TAG[lang] || "it-IT";
  r.interimResults = true;
  r.continuous = true;
  dialogBuf = "";
  dialogUltimoFinal = "";
  dialogAscolto = true;
  const input = $("#aiInput");
  if (input) { input.value = ""; input.placeholder = t("ai.recording"); }
  dialogUi(t("ai.convListening"));

  r.onresult = (ev) => {
    let interim = "";
    let final = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const part = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) final += part;
      else interim += part;
    }
    const finale = String(final || "").replace(/\s+/g, " ").trim();
    const gia = finale && dialogBuf.toLowerCase().trim().endsWith(finale.toLowerCase());
    if (finale && !gia && finale.toLowerCase() !== dialogUltimoFinal.toLowerCase()) {
      dialogBuf = (dialogBuf + " " + finale).replace(/\s+/g, " ").trim().slice(0, 300);
      dialogUltimoFinal = finale;
    }
    if (input) input.value = (dialogBuf + " " + interim).trim().slice(0, 200);
    // aspetto una pausa vera prima di passare la parola: così non perdo la fine della frase
    clearTimeout(dialogTimer);
    dialogTimer = setTimeout(() => {
      if (dialogOn && dialogAscolto && !dialogBusy) finishTurn();
    }, 1200);
  };
  r.onerror = (ev) => {
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      toastErr(t("ai.micDenied"));
      stopDialog();
    }
  };
  r.onend = () => {
    if (!dialogOn || dialogBusy || !dialogAscolto) return;
    // il telefono chiude il microfono dopo una pausa: riparto, non chiudo il turno
    setTimeout(() => {
      if (!dialogOn || dialogBusy || !dialogAscolto) return;
      try { r.start(); } catch { finishTurn(); }
    }, 150);
  };
  try { r.start(); } catch {}
}

// tocca il pulsante mentre è rosso: chiudo l'ascolto e passo la parola alla voce
function fermaTurno() {
  if (!dialogOn || dialogBusy) return;
  try { dialogRecog?.abort?.(); } catch {}
  dialogRecog = null;
  dialogAscolto = false;
  clearTimeout(dialogTimer);
  finishTurn();
}

async function finishTurn() {
  if (!dialogOn || dialogBusy) return;
  const text = (dialogBuf || $("#aiInput")?.value || "").trim();
  clearTimeout(dialogTimer);
  dialogTimer = null;
  dialogAscolto = false;
  if (!text) {
    dialogUi(t("ai.convTurn"));
    return;
  }
  if (/^(basta|stop|fine|chiudi|esci)(\s+(dialogo|conversazione))?$/i.test(text.replace(/[.!?]/g, "").trim())) {
    toast(t("ai.dialogStop"));
    stopDialog();
    return;
  }
  dialogBusy = true;
  dialogBuf = "";
  try { dialogRecog?.abort?.(); } catch {}
  dialogRecog = null;
  const input = $("#aiInput");
  if (input) { input.value = ""; input.placeholder = t("ai.ph"); }
  dialogUi(t("ai.dialogThink"));
  const esito = await dialogReply(text);
  if (!dialogOn) { dialogBusy = false; return; }
  dialogUi(t("ai.dialogSpeak"));
  esito.voce.then(() => {
    dialogBusy = false;
    if (!dialogOn) return;
    // ho finito di parlare: la parola torna a lui, che tocca il pulsante quando vuole
    dialogUi(t("ai.convTurn"));
  });
}

async function dialogReply(text) {
  aiBubble(text, "me");
  const local = aiAnswer(text);
  // i dati privati non escono dal telefono
  if (local.private) {
    aiBubble(local.text, "bot");
    return { testo: local.text, voce: Promise.resolve() };
  }
  if (local.text) {
    aiBubble(local.text, "bot");
    return { testo: local.text, voce: parlaTesto(local.text) };
  }
  const key = lang + "|" + text.toLowerCase();
  if (aiCache.has(key)) {
    const hit = aiCache.get(key);
    aiBubble(hit, "bot");
    return { testo: hit, voce: parlaTesto(hit) };
  }
  const bubble = aiBubble(t("ai.thinking"), "bot");
  bubble.classList.add("typing");
  const voce = voceInDiretta();
  try {
    const risposta = await askStreamed(text, aiHistory, (parziale) => {
      if (!parziale) return;
      bubble.classList.remove("typing");
      bubble.textContent = parziale;
      voce.mangia(parziale);
    });
    bubble.classList.remove("typing");
    if (risposta) {
      const pulita = rispostaPulita(risposta) || risposta;
      aiCache.set(key, pulita);
      if (aiCache.size > 80) aiCache.clear();
      bubble.textContent = pulita;
      aiHistory.push({ role: "user", text });
      aiHistory.push({ role: "bot", text: pulita });
      if (aiHistory.length > 20) aiHistory = aiHistory.slice(-20);
      return { testo: pulita, voce: voce.chiudi(pulita) };
    }
  } catch {
    /* qualcosa è andato storto: uso quello che so senza inventare */
  }
  bubble.classList.remove("typing");
  bubble.textContent = local.text || t("ai.busy");
  return { testo: bubble.textContent, voce: Promise.resolve() };
}

function renderVoice() {
  const b = $("#aiVoice");
  if (!b) return;
  b.classList.toggle("on", voiceOn);
  const label = $("#aiVoiceLabel");
  if (label) label.textContent = voiceOn ? t("ai.voiceOn") : t("ai.voice");
}

// il modello infila i due punti a metà frase ("Ecco: il mercato apre alle 20:30"):
// al posto loro va un punto e la frase dopo riparte con la maiuscola.
// Orari e link restano interi.
function senzaDuePunti(t) {
  // i due punti usati come pausa diventano una virgola; orari e link restano interi
  return pausaConVirgola(t);
}

// le righe-istruzione (AZIONE=, NAVIGA=) non si leggono e non si dicono:
// sono ordini per l'app, non frasi da mostrare alla persona.
function senzaAzione(t) {
  let s = String(t || "");
  // via la riga con il JSON, anche se lo streaming l'ha tagliata a metà
  s = s.replace(/(?:^|\n)\s*(?:AZIONE|NAVIGA)\s*[=:]?\s*\{[\s\S]*$/gi, "\n");
  // via il resto del JSON rimasto appeso
  s = s.replace(/\{\s*"(?:tipo|evento)"[\s\S]*$/i, "");
  // via la parola da sola, se il modello la scrive senza JSON
  s = s.replace(/\b(?:AZIONE|NAVIGA)\b\s*[=:]?/gi, "");
  s = senzaDuePunti(s);
  return s.replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
}

function leggiAzione(t) {
  const m = /(?:AZIONE|NAVIGA)\s*[=:]\s*(\{[\s\S]*\})\s*$/im.exec(String(t || ""));
  if (!m) return null;
  try {
    const a = JSON.parse(m[1]);
    if (!a || typeof a !== "object") return null;
    if (String(a.tipo || "").toLowerCase() === "iscrivi") return null;
    if (!a.tipo && a.evento) return { tipo: "naviga", evento: a.evento };
    return a.tipo ? a : null;
  } catch {
    return null;
  }
}

// l'app esegue quello che l'assistente ha deciso di fare, poi mostra la conferma
async function eseguiAzione(azione) {
  const riga = aiBubble(t("ai.thinking"), "bot");
  riga.classList.add("typing");
  try {
    const r = await api("/azione", {
      method: "POST",
      body: JSON.stringify({ azione, device }),
    });
    riga.classList.remove("typing");
    // se l'azione non è riuscita, la persona deve sapere che tocca a lei
    riga.textContent = r.fatto || r.error || t("ai.busy");
    if (voiceOn) parlaTesto(riga.textContent);
    // navigatore: apro la scelta di mappe con il percorso verso l'evento
    if (r.percorso) openDirections(r.percorso);
  } catch (e) {
    riga.classList.remove("typing");
    riga.textContent = e?.data?.error || t("ai.busy");
  }
}

async function askAi(e) {
  if (e) e.preventDefault();
  voceZitta = false;
  const input = $("#aiInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  aiBubble(text, "me");

  const wasVoice = lastWasVoice;
  lastWasVoice = false;
  const tell = voiceOn || wasVoice;

  // per i saluti, le liste salvate e i dati privati rispondo subito, senza rete
  const local = aiAnswer(text);
  if (local.text) {
    aiBubble(local.text, "bot");
    if (tell) parlaTesto(local.text);
    return;
  }
  if (local.private) {
    aiBubble(local.text, "bot");
    return;
  }

  const key = lang + "|" + text.toLowerCase();
  if (aiCache.has(key)) {
    const gia = senzaAzione(aiCache.get(key));
    aiBubble(gia, "bot");
    if (tell) parlaTesto(gia);
    return;
  }
  const localSolo = Boolean(local.events && local.events.length);
  if (localSolo) {
    aiBubble(local.text, "bot", local.events);
    if (tell) parlaTesto(local.text);
    return;
  }

  const bubble = aiBubble(t("ai.thinking"), "bot");
  bubble.classList.add("typing");
  const voce = voceInDiretta();
  try {
    const risposta = await askStreamed(text, aiHistory, (parziale) => {
      if (!parziale) return;
      const visibile = paroleGiuste(senzaAzione(parziale));
      bubble.classList.remove("typing");
      if (visibile) bubble.textContent = visibile;
      if (tell) voce.mangia(visibile);
    });
    bubble.classList.remove("typing");
    if (risposta) {
      const pulita = rispostaPulita(domandeGiuste(paroleGiuste(senzaAzione(risposta)))) || bubble.textContent;
      const azione = leggiAzione(risposta);
      aiCache.set(key, pulita);
      if (aiCache.size > 80) aiCache.clear();
      bubble.textContent = pulita;
      if (tell) voce.chiudi(pulita);
      aiHistory.push({ role: "user", text });
      aiHistory.push({ role: "bot", text: pulita });
      if (aiHistory.length > 20) aiHistory = aiHistory.slice(-20);
      if (azione) eseguiAzione(azione);
    }
  } catch (err) {
    bubble.classList.remove("typing");
    if (!bubble.textContent || bubble.textContent === t("ai.thinking")) bubble.textContent = local.text || t("ai.busy");
    if (err.status === 429) toast(err.data?.error || t("ai.busy"));
    if (tell) parlaTesto(bubble.textContent);
  }
}

function renderSuggest() {
  const box = $("#aiSuggest");
  if (!box) return;
  const items = ["ai.tonight", "ai.tomorrow", "ai.weekend"];
  box.innerHTML = items.map((k) => `<button data-suggest="${esc(t(k))}">${esc(t(k))}</button>`).join("");
  box.querySelectorAll("[data-suggest]").forEach((b) => {
    b.onclick = () => { $("#aiInput").value = b.dataset.suggest; askAi(); };
  });
}

/* ---------- notifiche ---------- */
function askPushSoon(force) {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
  // solo dopo la registrazione o dentro l'app installata: prima non chiediamo niente
  if (!person && !isInstalled()) return;
  if (Notification.permission !== "default") return;
  if (!force && sessionStorage.getItem("fuori.pushAsked")) return;
  sessionStorage.setItem("fuori.pushAsked", "1");
  setTimeout(showPushCard, force ? 600 : 3000);
}

function showPushCard() {
  if (Notification.permission !== "default" || document.getElementById("pushCard")) return;
  const el = document.createElement("div");
  el.className = "veil";
  el.id = "pushCard";
  el.innerHTML = `<div class="vcard"><h3>${esc(t("push.title"))}</h3><p>${esc(t("push.sub"))}</p>
    <div class="cookie-actions"><button class="btn ghost sm" data-no>${esc(t("push.no"))}</button>
    <button class="btn primary sm" data-yes>${esc(t("push.yes"))}</button></div></div>`;
  document.body.appendChild(el);
  el.querySelector("[data-no]").onclick = () => el.remove();
  el.querySelector("[data-yes]").onclick = async () => { el.remove(); await enablePush(); };
}

function urlB64(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

// se il telefono ha già dato il permesso, l'avviso si attiva da solo
// dentro l'app-guscio le notifiche le firma Chrome: spiego come averle a nome FUORI
function inTwa() {
  try {
    return String(document.referrer || "").startsWith("android-app://");
  } catch {
    return false;
  }
}

function paintTwaBar() {
  const bar = $("#twaBar");
  if (!bar) return;
  const off = localStorage.getItem("fuori.twaBarOff") === "1";
  bar.hidden = !inTwa() || off;
  const no = $("#twaBarNo");
  if (no)
    no.onclick = () => {
      localStorage.setItem("fuori.twaBarOff", "1");
      bar.hidden = true;
    };
  const btn = $("#twaBarBtn");
  if (btn) btn.onclick = () => show("howInstall");
  const go = $("#twaOpen");
  if (go) go.onclick = () => { window.open("https://fuori.fuori-catania.workers.dev/", "_blank"); };
}

async function ensurePush() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
  if (Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // l'iscrizione scaduta o col permesso tolto non riceve piu': la rifaccio
    if (sub && sub.expirationTime && sub.expirationTime < Date.now()) {
      try { await sub.unsubscribe(); } catch {}
      sub = null;
    }
    if (!sub) {
      const { key } = await api("/push/key");
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) });
    }
    await api("/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub, device, email: person?.email || "" }) });
    paintPushBar();
  } catch {}
}

// la barra che ricorda di accendere gli avvisi, finché non sono accesi
async function paintPushBar() {
  const bar = $("#pushAsk");
  if (!bar) return;
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    bar.hidden = true;
    return;
  }
  if (sessionStorage.getItem("fuori.pushBarOff") === "1") {
    bar.hidden = true;
    return;
  }
  let needs = Notification.permission !== "granted";
  if (!needs) {
    try {
      const reg = await navigator.serviceWorker.ready;
      needs = !(await reg.pushManager.getSubscription());
    } catch {
      needs = true;
    }
  }
  bar.hidden = !needs;
}

function apriPushHelp() {
  const box = $("#pushHelpState");
  if (box) {
    box.innerHTML = `<ol class="passi"><li>${esc(t("pushHelp.step1"))}</li><li>${esc(t("pushHelp.step2"))}</li><li>${esc(t("pushHelp.step3"))}</li></ol>
      <p class="muted">${esc(t("pushHelp.anonimo"))}</p>
      <p class="muted" id="pushServer"></p>`;
  }
  show("pushHelp");
  // lo stato del server: così si capisce se il problema è qui o sul telefono
  (async () => {
    const el = $("#pushServer");
    if (!el) return;
    try {
      const s = await api(`/push/state?device=${encodeURIComponent(device)}${person?.email ? "&email=" + encodeURIComponent(person.email) : ""}`);
      el.textContent = s.subs
        ? `Sul server risultano ${s.subs} avvisi attivi per te${s.stato?.fail ? ", l'ultimo invio non è andato a buon fine" : s.stato?.ok ? ", l'ultimo invio è stato accettato" : ""}.`
        : "Sul server non c'è ancora nessun avviso attivo per questo telefono: tocca Accendi.";
    } catch {}
  })();
}

// riprova dopo che ha toccato le impostazioni: se ora è concesso, iscrivo subito
async function riprovaPush() {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "denied") { toast(t("pushHelp.ancora")); return; }
  hide("pushHelp");
  enablePush();
}

async function enablePush() {
  if (!("serviceWorker" in navigator) || typeof Notification === "undefined") { toast(t("push.blocked")); return; }
  if (Notification.permission === "denied") { apriPushHelp(); return; }
  const perm = await Notification.requestPermission();
  if (perm === "denied") { apriPushHelp(); return; }
  if (perm !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api("/push/key");
    let existing = await reg.pushManager.getSubscription();
    if (existing && existing.expirationTime && existing.expirationTime < Date.now()) {
      try { await existing.unsubscribe(); } catch {}
      existing = null;
    }
    const sub = existing || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) }));
    await api("/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub, device, email: person?.email || "" }) });
    toast(t("push.ok"));
    paintPushBar();
  } catch {
    toastErr(t("push.blocked"));
  }
}

/* ---------- suggerimenti mentre scrivi ---------- */
let suggItems = [];
let suggIdx = -1;
let suggTimer = null;

function hideSugg() {
  const box = $("#citySugg");
  if (box) {
    box.hidden = true;
    box.innerHTML = "";
  }
  suggItems = [];
  suggIdx = -1;
  const inp = $("#cityInput");
  if (inp) inp.setAttribute("aria-expanded", "false");
}

async function citySuggest(term) {
  const box = $("#citySugg");
  if (!box) return;
  const q = term.trim();
  if (q.length < 2) return hideSugg();
  try {
    const near = myPos ? `&near=${myPos.lat},${myPos.lng}` : "";
    const r = await api("/geo?q=" + encodeURIComponent(q) + near);
    const seenName = new Set();
    const list = (r.results || [])
      .filter((x) => {
        const k = String(x.name || "").toLowerCase();
        if (!k || seenName.has(k)) return false;
        seenName.add(k);
        return true;
      })
      .slice(0, 6);
    if (!list.length || !q) return hideSugg();
    suggItems = list;
    suggIdx = -1;
    box.innerHTML = list
      .map(
        (x, i) =>
          `<button type="button" class="sugg-i" role="option" data-i="${i}"><b>${esc(x.name)}</b><span>${esc(x.full || "")}</span></button>`
      )
      .join("");
    box.hidden = false;
    box.querySelectorAll(".sugg-i").forEach((b) => {
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.onclick = () => pickSugg(Number(b.dataset.i));
    });
    const inp = $("#cityInput");
    if (inp) inp.setAttribute("aria-expanded", "true");
  } catch {
    hideSugg();
  }
}

function pickSugg(i) {
  const x = suggItems[i];
  if (!x) return;
  // nel campo resta il nome secco del paese, non tutta la filastrocca
  const name = String(x.name || "").split(",")[0].trim().slice(0, 40) || String(x.name || "").slice(0, 40);
  const inp = $("#cityInput");
  if (inp) inp.value = name;
  cityTerm = name;
  localStorage.setItem("fuori.city", cityTerm);
  cityCenter = { lat: x.lat, lng: x.lng };
  hideSugg();
  updateRadiusLabel();
  renderList();
}

function moveSugg(step) {
  const box = $("#citySugg");
  if (!box || box.hidden || !suggItems.length) return;
  suggIdx = (suggIdx + step + suggItems.length) % suggItems.length;
  box.querySelectorAll(".sugg-i").forEach((b, i) => b.classList.toggle("on", i === suggIdx));
  const cur = box.querySelectorAll(".sugg-i")[suggIdx];
  if (cur) cur.scrollIntoView({ block: "nearest" });
}

/* ---------- verifica del viso ---------- */
let vStream = null;
let vShotData = "";

function openVerify() {
  if (!person?.email) {
    toastErr(t("verify.needLogin"));
    return;
  }
  show("verify");
  paintVerify();
}

function paintVerify() {
  const st = $("#vState");
  const open = $("#vOpen");
  const send = $("#vDone");
  if (!st || !open || !send) return;
  if (person?.verified) {
    st.textContent = t("verify.already");
    open.hidden = true;
    send.hidden = true;
    return;
  }
  open.hidden = false;
  st.textContent = person?.facePending ? t("verify.pending") : t("verify.hint");
  if (!vShotData) {
    open.textContent = t("verify.open");
    send.hidden = true;
  }
}

async function vStart() {
  const open = $("#vOpen");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toastErr(t("verify.noCamFound"));
    hide("verify");
    show("perms");
    return false;
  }
  if (open) open.disabled = true;
  let stream = null;
  let err = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 } }, audio: false });
  } catch (e1) {
    // alcuni telefoni rifiutano "facingMode": riprovo senza vincoli
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } catch (e2) {
      err = e2 || e1;
    }
  }
  if (open) open.disabled = false;
  if (!stream) {
    const name = (err && err.name) || "";
    const blocked = name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError";
    // per la verifica serve un selfie scattato adesso: la galleria non vale
    const st = $("#vState");
    if (st)
      st.textContent = blocked
        ? "La fotocamera è bloccata dal telefono. Per la verifica serve un selfie scattato adesso: riaprila qui sotto e riprova."
        : "Questo telefono non mi dà la fotocamera, e senza selfie dal vivo non posso verificarti.";
    if (blocked) openPermFix("cam");
    return false;
  }
  vStream = stream;
  const video = $("#vVideo");
  const img = $("#vShot");
  if (!video) return;
  img.hidden = true;
  video.hidden = false;
  video.muted = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("autoplay", "");
  video.srcObject = vStream;
  video.play().catch(() => {});
  if (open) {
    open.textContent = t("verify.take");
    open.onclick = vCapture;
  }
  return true;
}

function vStopCam() {
  if (vStream) vStream.getTracks().forEach((tr) => tr.stop());
  vStream = null;
  const video = $("#vVideo");
  if (video) video.hidden = true;
}

function vCapture() {
  const video = $("#vVideo");
  if (!video || !video.videoWidth) return;
  const w = Math.min(560, video.videoWidth);
  const h = Math.round((video.videoHeight / video.videoWidth) * w);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(video, 0, 0, w, h);
  vShotData = canvas.toDataURL("image/jpeg", 0.82);
  vStopCam();
  const img = $("#vShot");
  img.src = vShotData;
  img.hidden = false;
  const open = $("#vOpen");
  open.textContent = t("verify.again");
  open.onclick = vStart;
  $("#vDone").hidden = false;
}

async function vSend() {
  if (!vShotData || !person?.email) return;
  const btn = $("#vDone");
  btn.disabled = true;
  btn.textContent = t("verify.sending");
  try {
    const r = await api("/verify/face", { method: "POST", body: JSON.stringify({ email: person.email, data: vShotData, device }) });
    vShotData = "";
    if (r && r.verified) {
      person.verified = true;
      person.facePending = false;
      save(K.person, person);
      vStopCam();
      hide("verify");
      paintOwner();
      renderProfileBadges();
      toast(t("verify.already"));
    } else {
      person.facePending = true;
      save(K.person, person);
      toast(t("verify.sent"));
    }
    await refreshMe();
    paintVerify();
    renderProfileBadges();
  } catch (e) {
    const msg = e?.data?.error || t("toast.error");
    // niente vicolo cieco: il messaggio resta scritto e si può rifare subito
    vShotData = "";
    vStopCam();
    const shot = $("#vShot");
    if (shot) shot.hidden = true;
    const st = $("#vState");
    if (st) st.textContent = msg;
    const openBtn = $("#vOpen");
    if (openBtn) {
      openBtn.textContent = t("verify.open");
      openBtn.onclick = vStart;
    }
    const sendBtn = $("#vDone");
    if (sendBtn) sendBtn.hidden = true;
    toastErr(msg);
    await refreshMe();
    paintVerify();
  } finally {
    btn.disabled = false;
    btn.textContent = t("verify.send");
  }
}

async function vFromFile(file) {
  const st = $("#vState");
  try {
    if (st) st.textContent = t("verify.reading");
    vShotData = await shrink(file, 900, 0.85);
    const img = $("#vShot");
    if (img) { img.src = vShotData; img.hidden = false; }
    const open = $("#vOpen");
    if (open) { open.textContent = t("verify.open"); open.onclick = vStart; }
    const send = $("#vDone");
    if (send) send.hidden = false;
    if (st) st.textContent = t("verify.check");
  } catch {
    if (st) st.textContent = t("verify.hint");
    toastErr(t("prof.photoErr"));
  }
}

/* ---------- i numeri (solo padrone) ---------- */
const OWNER_TOKEN_KEY = "fuori.ownerToken";

function statBar(label, n, max) {
  const w = max > 0 ? Math.max(2, Math.round((n / max) * 100)) : 0;
  return `<div class="stat-bar"><span>${esc(label)}</span><i style="width:${w}%"></i><b>${n}</b></div>`;
}

function statBlock(title, rows) {
  const list = (rows || []).filter((r) => r && r.n > 0);
  if (!list.length) return "";
  const max = Math.max(...list.map((r) => r.n));
  return `<div class="stat-block"><h3>${esc(title)}</h3>${list.map((r) => statBar(r.k, r.n, max)).join("")}</div>`;
}

let fotoRows = null;

async function loadFotoDaVerificare() {
  const btn = $("#fotoDaVerificare");
  if (!btn) return;
  try {
    const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
    const res = await fetch("/api/owner/photos?token=" + encodeURIComponent(token), { cache: "no-store" });
    if (!res.ok) throw new Error("no");
    const data = await res.json();
    fotoRows = data.photos || [];
  } catch {
    fotoRows = null;
    return;
  }
  if (!fotoRows.length) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  btn.textContent = `Foto da verificare (${fotoRows.length})`;
}

// "iscritto adesso", "iscritto da 3 ore", "iscritto da 5 giorni"
function iscrittoDa(ts) {
  const m = Math.floor((Date.now() - Number(ts || 0)) / 60000);
  if (m < 60) return "iscritto adesso";
  const ore = Math.floor(m / 60);
  if (ore < 24) return `iscritto da ${ore} ${ore === 1 ? "ora" : "ore"}`;
  const g = Math.floor(ore / 24);
  return `iscritto da ${g} ${g === 1 ? "giorno" : "giorni"}`;
}

function renderFoto() {
  const box = $("#fotoList");
  if (!box) return;
  if (!fotoRows || !fotoRows.length) {
    box.innerHTML = `<p class="muted">Niente da verificare: sono tutte a posto.</p>`;
    return;
  }
  box.innerHTML = fotoRows
    .map(
      (f) => `<figure class="foto-item">
        <img src="${esc(f.fotoUrl)}" alt="${esc(f.nome)}" loading="lazy" decoding="async">
        <figcaption><b>${esc(f.nome)}</b><span>${esc(f.statoTesto)}</span>${
          f.da ? `<span class="foto-da">${esc(iscrittoDa(f.da))}</span>` : ""
        }</figcaption>
        ${f.selfieUrl ? `<a class="foto-selfie" href="${esc(f.selfieUrl)}" target="_blank" rel="noopener">vedi il selfie</a>` : ""}
      </figure>`
    )
    .join("");
}

function openFoto() {
  renderFoto();
  // non chiudo i numeri: il pannello foto si apre sopra, e "indietro" torna ai numeri
  show("foto");
}

function renderStats(d) {
  const p = d.periodo || {}, o = d.oggi || {}, t = d.totali || {}, com = d.community || {};
  const own = $("#statsOwn");
  if (own) own.textContent = "";
  const nf = (n) => (Number(n) || 0).toLocaleString("it-IT");
  const pc = (n) => (Number(n) || 0) + "%";
  const dec = (n) => String(Number(n) || 0).replace(".", ",");

  // ---- adesso: cinque numeri che si muovono mentre guardi
  const ad = com.adesso || {};
  const boxAdesso = $("#statsAdesso");
  if (boxAdesso) {
    const vivo = Number(ad.online) > 0;
    const cella = (label, v, sub, caldo) =>
      `<div class="now${caldo ? " caldo" : ""}"><b>${nf(v)}</b><span>${esc(label)}</span><i>${esc(sub)}</i></div>`;
    boxAdesso.innerHTML =
      `<div class="now-lab"><span class="pulse${vivo ? "" : " spento"}" aria-hidden="true"></span>${vivo ? "Adesso, nella community" : "Nessuno dentro in questo momento"}</div>` +
      `<div class="now-grid">` +
      cella("online", ad.online, "persone nell'app", vivo) +
      cella("eventi in corso", ad.inCorso, "iniziati da poco") +
      cella("prossime 24 ore", ad.prossime24, "eventi in programma") +
      cella("nuovi oggi", ad.oggiNuovi, "persone iscritte") +
      cella("messaggi nell'ora", ad.msgOra, "nelle chat dei gruppi") +
      `</div>`;
  }

  // ---- le frasi che leggono i numeri al posto tuo: solo sulla community
  const let_ = $("#statsLetture");
  if (let_) {
    const ins = [];
    const cat = (com.categorie || []).slice().sort((a, b) => b.n - a.n)[0];
    const citta = (com.citta || []).slice().sort((a, b) => b.n - a.n)[0];
    const giorno = (com.giorni || []).slice().sort((a, b) => b.n - a.n)[0];
    const fascia = (com.fasce || []).slice().sort((a, b) => b.n - a.n)[0];
    const c = com.crescita || {};
    if (cat && cat.n) ins.push({ v: pc(cat.perc), t: `degli eventi è ${cat.k}`, s: `${nf(cat.n)} ${Number(cat.n) === 1 ? "evento" : "eventi"} su ${nf(com.eventi)}` });
    if (citta && citta.n) ins.push({ v: pc(citta.perc), t: `degli eventi è a ${citta.k}`, s: `la zona più attiva` });
    if (giorno && giorno.n) ins.push({ v: giorno.k, t: `è il giorno con più eventi`, s: `${pc(giorno.perc)} del totale` });
    if (fascia && fascia.n) ins.push({ v: fascia.k, t: `è la fascia preferita`, s: `${pc(fascia.perc)} degli eventi` });
    if (Number(com.riempimento) > 0) ins.push({ v: pc(com.riempimento), t: `dei posti è occupato`, s: `sugli eventi in programma` });
    if (Number(com.ritornoPersone) > 0) ins.push({ v: pc(com.ritornoPersone), t: `torna a un secondo evento`, s: `persone che non si fermano alla prima volta` });
    if (Number(com.etaMedia) > 0) ins.push({ v: com.etaMedia, t: `anni è l'età media`, s: `di chi ha un profilo` });
    if (c.eventi && Number(c.eventi.ora) > 0) ins.push({ v: (c.eventi.perc > 0 ? "+" : "") + pc(c.eventi.perc), t: `eventi questa settimana`, s: `${nf(c.eventi.ora)} contro ${nf(c.eventi.prima)} la settimana prima` });
    if (let_) {
      let_.innerHTML = ins.length
        ? `<div class="stat-block"><h3>Cosa dicono i numeri</h3><div class="insight-grid">${ins
            .slice(0, 6)
            .map((x) => `<div class="insight"><b>${esc(String(x.v))}</b><span>${esc(x.t)}</span><i>${esc(x.s)}</i></div>`)
            .join("")}</div></div>`
        : `<div class="stat-block"><h3>Cosa dicono i numeri</h3><p class="muted">Appena ci saranno eventi e persone, qui trovi le frasi che leggono i numeri.</p></div>`;
    }
  }

  // ---- i numeri, compatti
  const nums = $("#statsNums");
  if (nums) {
    const n = (label, v, sub) =>
      `<div class="num"><b>${v}</b><span>${esc(label)}</span>${sub ? `<i>${esc(sub)}</i>` : ""}</div>`;
    const c = com.crescita || {};
    nums.innerHTML = [
      n("persone nella community", nf(com.persone), "profili veri, senza di te"),
      n("eventi creati in tutto", nf(com.eventi)),
      n("eventi in programma", nf(com.inProgramma)),
      n("partecipazioni", nf(com.partecipazioni)),
      n("persone per evento", dec(com.mediaPartecipanti), "media"),
      n("persone che tornano", pc(com.ritornoPersone), "a più di un evento"),
      n("posti occupati", pc(com.riempimento), "sugli eventi in arrivo"),
      n("ricordi", nf(com.ricordi && com.ricordi.tot), `${nf(com.ricordi && com.ricordi.conFoto)} con foto`),
      n("messaggi nelle chat", nf(com.chat && com.chat.messaggi), `${nf(com.chat && com.chat.eventi)} eventi con chat`),
      n("nuovi questa settimana", nf(c.nuovi && c.nuovi.ora), c.nuovi && c.nuovi.ora ? `${c.nuovi.perc > 0 ? "+" : ""}${pc(c.nuovi.perc)} sulla precedente` : ""),
      n("voto medio dei ricordi", com.ricordi && com.ricordi.votoMedio ? dec(com.ricordi.votoMedio) + " / 5" : "–", com.ricordi && com.ricordi.tot ? `${nf(com.ricordi.tot)} ricordi` : ""),
      n("età media", com.etaMedia ? nf(com.etaMedia) + " anni" : "–"),
    ].join("");
  }

  // ---- per voce, con la percentuale sul totale
  const bloccoPerc = (titolo, righe, nota) => {
    const tot = (righe || []).reduce((a, r) => a + (Number(r.n) || 0), 0);
    if (!righe || !righe.length) return `<div class="stat-block"><h3>${esc(titolo)}</h3><p class="muted">Ancora niente da contare.</p></div>`;
    return `<div class="stat-block"><h3>${esc(titolo)}</h3>${righe
      .map((r) => {
        const perc = Number.isFinite(Number(r.perc)) ? Number(r.perc) : tot ? Math.round(((Number(r.n) || 0) / tot) * 100) : 0;
        return `<div class="stat-riga"><span class="sr-k">${esc(r.k)}</span><span class="sr-n">${r.n} · ${perc}%</span><i style="width:${perc > 0 ? Math.max(2, perc) : 0}%"></i></div>`;
      })
      .join("")}${nota ? `<p class="muted">${esc(nota)}</p>` : ""}</div>`;
  };

  // ---- il grafico giorno per giorno
  const serie = $("#statsSerie");
  if (serie) {
    const rows = d.serie || [];
    const max = Math.max(1, ...rows.map((r) => r.unici));
    const bars = rows
      .map((r) => `<i style="height:${Math.max(3, Math.round((r.unici / max) * 100))}%" title="${r.d}: ${r.unici} persone"></i>`)
      .join("");
    const first = rows[0]?.d ? rows[0].d.slice(5).split("-").reverse().join("/") : "";
    const last = rows.length ? rows[rows.length - 1].d.slice(5).split("-").reverse().join("/") : "";
    serie.innerHTML = `<div class="stat-block"><h3>Persone diverse, giorno per giorno</h3><div class="spark">${bars}</div><div class="spark-x"><span>${first}</span><span>${last}</span></div></div>`;
  }

  // ---- andamento nel tempo
  const trend = $("#statsTrend");
  if (trend) {
    const a = d.andamento || {};
    const nomeMese = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
    const blocchi = [
      { t: "Settimana", punti: a.settimana || [], etichetta: (k) => `${k.slice(8, 10)}/${k.slice(5, 7)}`, nota: "ultimi 7 giorni" },
      { t: "Mesi", punti: a.mesi || [], etichetta: (k) => `${nomeMese[Number(k.slice(5, 7)) - 1] || k} ${k.slice(2, 4)}`, nota: "ultimi 12 mesi" },
      { t: "Anni", punti: a.anni || [], etichetta: (k) => k, nota: "dal primo anno a oggi" },
    ];
    const disegni = blocchi.map((b) => {
      const vals = b.punti.map((x) => Number(x.n) || 0);
      if (!vals.length) return "";
      const disegno = vals.length > 1 ? vals : [vals[0], vals[0]];
      const W = 100, H = 30;
      const max = Math.max(1, ...disegno), min = Math.min(...disegno);
      const scala = Math.max(1, max - min);
      const px = (i) => (i / (disegno.length - 1)) * W;
      const py = (v) => H - ((v - min) / scala) * (H - 4) - 2;
      const linea = disegno.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
      const ultimo = vals[vals.length - 1];
      const prima = vals.length > 1 ? vals[vals.length - 2] : null;
      const perc = prima ? Math.round(((ultimo - prima) / prima) * 100) : null;
      const segno = perc === null ? "" : perc > 0 ? `+${perc}%` : `${perc}%`;
      const classe = perc === null || perc === 0 ? "pari" : perc > 0 ? "su" : "giu";
      return `<div class="trend"><div class="trend-top"><b>${b.t}</b><span class="trend-n">${ultimo} ${ultimo === 1 ? "persona" : "persone"}${segno ? `<i class="trend-d ${classe}">${segno}</i>` : ""}</span></div>
        <svg class="trend-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="${esc(b.t)}: ${esc(b.nota)}"><polygon class="trend-area" points="0,${H} ${linea} ${W},${H}"/><polyline class="trend-line" points="${linea}"/></svg>
        <div class="trend-x"><span>${esc(b.etichetta(b.punti[0].k))}</span><span>${esc(b.nota)}</span><span>${esc(b.etichetta(b.punti[b.punti.length - 1].k))}</span></div></div>`;
    }).join("");
    trend.innerHTML = disegni
      ? `<div class="stat-block"><h3>Come va nel tempo</h3>${disegni}<p class="muted" style="font-size:11px;margin:6px 0 0">Le percentuali confrontano l'ultimo periodo con quello prima.</p></div>`
      : "";
  }

  // ---- gli eventi che stanno riempiendo adesso
  const top = $("#statsTop");
  if (top) {
    const righe = com.top || [];
    top.innerHTML = righe.length
      ? `<h3>Gli eventi che stanno riempiendo</h3>${righe
          .map(
            (e) => `<div class="top-ev"><div class="te-t"><b>${esc(e.title || "Senza titolo")}</b><span>${esc(e.city || "")}</span></div>
              <div class="te-n">${e.going}/${e.capacity || "–"}</div>
              <div class="te-b"><i style="width:${Math.min(100, Math.max(2, e.perc))}%"></i></div></div>`
          )
          .join("")}`
      : `<h3>Gli eventi che stanno riempiendo</h3><p class="muted">Nessun evento in programma con posti prenotati.</p>`;
  }

  const sesso = (d.sesso || []).map((r) => ({
    k: r.k === "f" ? "donne" : r.k === "m" ? "uomini" : r.k === "n" ? "altro" : "non detto",
    n: r.n,
  }));
  const charts = $("#statsCharts");
  if (charts) {
    charts.innerHTML = [
      bloccoPerc("Eventi per categoria", com.categorie, "Percentuale sul totale degli eventi creati."),
      bloccoPerc("Eventi per città", com.citta, "Percentuale sul totale degli eventi creati."),
      bloccoPerc("Come si entra", com.accesso, "Foto, viso verificato o invito: come sono impostati gli eventi."),
      bloccoPerc("Giorni della settimana", com.giorni, "Quando si esce, sugli eventi degli ultimi 3 mesi."),
      bloccoPerc("Fasce della giornata", com.fasce, "Mattina, pomeriggio, sera, notte."),
      bloccoPerc("Donne e uomini", sesso),
      bloccoPerc("Età", d.eta),
      bloccoPerc("Interessi più scelti", d.interessi),
      bloccoPerc("Lingue", d.lingue),
    ].join("");
  }
}


let statsDays = 7;
let statsDataTimer = 0;

async function caricaCodaViso() {
  const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
  const res = await fetch("/api/owner/face?token=" + encodeURIComponent(token), { cache: "no-store" });
  if (!res.ok) throw new Error("no");
  return res.json();
}

async function loadOwnerFaces() {
  const box = $("#faceBox");
  if (!box) return;
  try {
    const d = await caricaCodaViso();
    const c = d.conteggi || {};
    const attesa = Number(c.attesa) || 0;
    const rifiutate = Number(c.rifiutate) || 0;
    const verificate = Number(c.verificate) || 0;
    const daFare = attesa + rifiutate;
    box.innerHTML =
      `<div class="stat-block"><h3>Verifiche del viso</h3>` +
      `<p class="muted">${daFare ? `${attesa} ${t("revisione.attesa")}, ${rifiutate} ${t("revisione.rifiutata")}` : "Nessuno da guardare adesso."}${verificate ? ` · ${t("revisione.verificato").toLowerCase()}: ${verificate}` : ""}</p>` +
      `<button class="btn primary wide" type="button" id="revisioneApri">${esc(t("revisione.apri"))}${
        daFare ? `<span class="btn-num" aria-label="${daFare} da rivedere">${daFare > 99 ? "99+" : daFare}</span>` : ""
      }</button>` +
      (verificate
        ? `<button class="btn ghost wide" type="button" id="verificateApri">${esc(t("revisione.verificateApri", { n: verificate }))}</button>`
        : "") +
      `</div>`;
    const b = $("#revisioneApri");
    if (b) b.onclick = () => apriRevisione("coda");
    const v = $("#verificateApri");
    if (v) v.onclick = () => apriRevisione("ok");
  } catch {
    box.innerHTML = "";
  }
}

// la scheda di una persona da rivedere: foto profilo, selfie, e due pulsanti
function cardRevisione(p) {
  const stato = p.verified ? "verificato" : p.pending ? "attesa" : "rifiutata";
  const contatti = [p.email, p.phone, p.city].filter(Boolean).join(" · ");
  const quando =
    p.verified && p.at ? `<span class="muted">${esc(t("revisione.il", { d: dayShort(p.at) }))}</span>` : "";
  const badge = p.verified
    ? `<span class="rev-badge attesa">${esc(t("revisione.verificato"))}</span>`
    : `<span class="rev-badge ${stato}">${esc(t(stato === "attesa" ? "revisione.attesa" : "revisione.rifiutata"))}</span>`;
  const auto =
    p.score === null || p.score === undefined ? "" : `<span class="muted">${esc(t("revisione.auto", { a: p.score }))}</span>`;
  return `<div class="rev-card${p.verified ? " verificata" : ""}" data-email="${esc(p.email)}">
    <div class="rev-imgs">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : ""}${p.selfie ? `<img src="${esc(p.selfie)}" alt="">` : ""}</div>
    <div class="rev-txt"><b>${esc(p.name)}</b><span class="muted">${esc(contatti)}</span>${badge}${auto}${quando}</div>
    <div class="rev-btns">
      ${p.verified ? "" : `<button class="btn primary sm" type="button" data-ok="1">${esc(t("revisione.verificato"))}</button>`}
      <button class="btn ghost sm" type="button" data-ok="0">${esc(t(p.verified ? "revisione.togli" : "revisione.no"))}</button>
    </div>
  </div>`;
}

let revisioneFiltro = "coda";

async function apriRevisione(filtro) {
  revisioneFiltro = filtro === "ok" ? "ok" : "coda";
  show("revisione");
  const box = $("#revisioneList");
  if (!box) return;
  box.innerHTML = `<p class="muted">Un attimo…</p>`;
  let d = null;
  try {
    d = await caricaCodaViso();
  } catch {
    box.innerHTML = `<p class="muted">Adesso non riesco a leggere la coda: riprova tra poco.</p>`;
    return;
  }
  const tutte = d.people || [];
  const daFare = tutte.filter((p) => p.pending || p.rifiutata);
  const fatte = tutte.filter((p) => p.verified);
  // le due linguette: quello che c'è da guardare, e chi è già stato verificato
  const seg = $("#revisioneFiltro");
  if (seg) {
    seg.hidden = false;
    seg.innerHTML =
      `<button type="button" data-r="coda" class="${revisioneFiltro === "coda" ? "on" : ""}">${esc(t("revisione.coda", { n: daFare.length }))}</button>` +
      `<button type="button" data-r="ok" class="${revisioneFiltro === "ok" ? "on" : ""}">${esc(t("revisione.ok", { n: fatte.length }))}</button>`;
    seg.querySelectorAll("[data-r]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.r === revisioneFiltro) return;
        if (seg) seg.hidden = true;
        apriRevisione(b.dataset.r);
      };
    });
  }
  const lista = revisioneFiltro === "ok" ? fatte : daFare;
  box.innerHTML = lista.length
    ? lista.map(cardRevisione).join("")
    : `<p class="muted">${esc(t(revisioneFiltro === "ok" ? "revisione.nessunaVerificata" : "revisione.vuota"))}</p>`;
  box.querySelectorAll(".rev-card").forEach((el) => {
    el.querySelectorAll("[data-ok]").forEach((b) => {
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        const token = localStorage.getItem(OWNER_TOKEN_KEY) || "";
        try {
          await fetch("/api/owner/face?token=" + encodeURIComponent(token), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: el.dataset.email, ok: b.dataset.ok === "1" }),
          });
          // la persona passa da una lista all'altra: ridisegno tutto, numeri compresi
          await apriRevisione(revisioneFiltro);
          loadOwnerFaces();
        } catch {
          b.disabled = false;
        }
      };
    });
  });
}

/* ---------- cosa succede adesso (solo per il padrone) ---------- */
let liveTimer = null;
const LIVE_LABEL = {
  signup: "Nuova iscrizione",
  photo: "Foto profilo cambiata",
  verify_ok: "Verifica riuscita",
  verify_pending: "Verifica da guardare",
  verify_fail: "Verifica non riuscita",
  join: "Si è iscritto a un evento",
  request: "Chiede di entrare",
  accept: "Richiesta accettata",
  decline: "Richiesta rifiutata",
  event: "Nuovo evento",
  chat: "Messaggio nel gruppo",
  download: "Ha scaricato l'app",
  open: "App aperta",
  close: "App chiusa",
};

function agoShort(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return "adesso";
  if (s < 3600) return Math.round(s / 60) + " min";
  if (s < 86400) return Math.round(s / 3600) + " h";
  return Math.round(s / 86400) + " g";
}

// come si sentono le persone: l'umore scelto una volta al giorno finisce qui
async function loadMoodStats() {
  const box = $("#statsMood");
  if (!box) return;
  try {
    const d = await api(`/moods?days=${statsDays}&device=${encodeURIComponent(device)}`);
    const list = (d.moods || []).filter((x) => x && x.n);
    const tot = list.reduce((s, x) => s + Number(x.n || 0), 0);
    if (!tot) {
      box.innerHTML = `<h3 class="stat-block-t">Come ti sentono</h3><p class="muted">Ancora nessuna risposta: l'umore lo si sceglie una volta al giorno.</p>`;
      return;
    }
    const emo = {};
    for (const m of MOODS) emo[m.id] = m.emoji;
    box.innerHTML = `<h3 class="stat-block-t">Come si sentono</h3>
      <p class="muted">${tot} risposte negli ultimi ${statsDays} giorni · oggi ${Number(d.today) || 0}</p>
      ${list.map((x) => {
        const pc = Math.round((Number(x.n) / tot) * 100);
        return `<div class="mood-bar"><b>${emo[x.mood] || ""} ${esc(t("mood." + x.mood))}</b>
          <span class="mb-track"><i style="width:${pc}%"></i></span>
          <span class="mb-n">${x.n} · ${pc}%</span></div>`;
      }).join("")}`;
  } catch {
    box.innerHTML = "";
  }
}

async function loadLive() {
  const box = $("#statsLive");
  if (!box) return;
  try {
    const res = await fetch(`/api/owner/live?device=${encodeURIComponent(device)}&since=0`, { cache: "no-store" });
    if (!res.ok) {
      box.innerHTML = "";
      return;
    }
    const d = await res.json();
    const items = d.items || [];
    const ops = d.ops || [];
    const tempi = d.tempi || [];
    const pending = Number(d.pendingVerify) || 0;

    // una riga sola per tutto: quello che succede e i tocchi dentro l'app (aprire, guardare, scrivere)
    const eventi = [
      ...items.map((x) => ({
        t: Number(x.at) || 0,
        chi: x.who || "",
        testo: (LIVE_LABEL[x.kind] || x.kind) + (x.detail ? " · " + x.detail : ""),
      })),
      ...ops.map((x) => ({
        t: Number(x.at) || 0,
        chi: x.chi || "Ospite",
        testo: peekText({ cosa: x.k, su: x.d }),
      })),
    ]
      .sort((a, b) => b.t - a.t)
      .slice(0, 10);

    const head = `<h3 style="margin:18px 0 6px">Cosa stanno facendo adesso</h3>`;
    const wait = pending
      ? `<button class="live-wait" id="liveWait" type="button">${pending} ${pending === 1 ? "verifica da guardare" : "verifiche da guardare"} ›</button>`
      : "";
    const list = eventi.length
      ? eventi
          .map(
            (x) => `<div class="live-row"><span class="live-k">${esc(x.testo)}</span>
              <span class="live-w">${esc(x.chi)}</span>
              <span class="live-t">${esc(agoShort(x.t || Date.now()))}</span></div>`
          )
          .join("")
      : `<p class="muted">Ancora niente. Appena qualcuno apre l'app o tocca qualcosa, lo vedi qui.</p>`;

    // quanto tempo sta ognuno dentro l'app, e la media di tutti
    const minuti = (s) => {
      const m = Math.round(Number(s || 0) / 60);
      return m < 1 ? "meno di 1 min" : m + " min";
    };
    const tempoHead = `<h3 style="margin:18px 0 6px">Tempo nell'app <span class="muted" style="font-weight:400">· ultime 24 ore</span></h3>`;
    const tempoIntro = tempi.length
      ? `<p class="muted">In media ${minuti(d.media)} a persona, su ${tempi.length} ${tempi.length === 1 ? "profilo" : "profili"}.</p>`
      : "";
    const tempoList = tempi.length
      ? tempi
          .filter((p) => !p.tu)
          .slice(0, 6)
          .map(
            (p) => `<div class="live-row"><span class="live-k">${esc(p.chi)}${p.tu ? " (tu)" : ""}</span>
              <span class="live-t">${esc(minuti(p.sec))}</span>
              <span class="live-w">${p.aperture} ${p.aperture === 1 ? "apertura" : "aperture"}${p.dentro ? " · dentro adesso" : ""}</span></div>`
          )
          .join("")
      : `<p class="muted">Nessun tempo registrato nelle ultime 24 ore.</p>`;

    box.innerHTML = head + wait + list + tempoHead + tempoIntro + tempoList;
    const apri = $("#liveWait");
    if (apri) apri.onclick = () => apriRevisione("todo");

    // ---- chi è online adesso, con il nome (tu resti fuori)
    const online = d.online || [];
    const boxOn = $("#statsOnline");
    if (boxOn) {
      boxOn.innerHTML = online.length
        ? online
            .map(
              (p) => `<div class="live-row"><span class="live-dot" aria-hidden="true"></span>
                <span class="live-k">${esc(p.chi)}</span>
                <span class="live-w">${p.modo === "app" ? "dall'app" : "dal browser"}</span>
                <span class="live-t">${esc(agoShort(p.at || Date.now()))}</span></div>`
            )
            .join("")
        : `<p class="muted">Nessun altro dentro in questo momento: solo tu.</p>`;
    }
    const onN = $("#statsOnlineN");
    if (onN) onN.textContent = online.length ? String(online.length) : "";

    // ---- chi ha votato cosa: nomi, stelle e pollici
    const voti = d.voti || [];
    const boxVoti = $("#statsVoti");
    if (boxVoti) {
      boxVoti.innerHTML = voti.length
        ? voti
            .map((v) => {
              const segno = v.stelle ? `★ ${v.stelle}/5` : v.pollice === 1 ? "👍" : v.pollice === -1 ? "👎" : "voto";
              return `<div class="live-row"><span class="live-k">${esc(v.chi)}</span>
                <span class="live-w">${esc(segno)}${v.titolo ? " · " + esc(v.titolo) : ""}</span>
                <span class="live-t">${esc(agoShort(v.at || Date.now()))}</span></div>`;
            })
            .join("")
        : `<p class="muted">Nessun voto ancora. Quando qualcuno vota un ricordo, compare qui con il nome.</p>`;
    }
    const vN = $("#statsVotiN");
    if (vN) vN.textContent = voti.length ? String(voti.length) : "";
    const lN = $("#statsLiveN");
    if (lN) lN.textContent = String(items.length + ops.length) || "";
  } catch {
    box.innerHTML = "";
  }
}

/* ---------- una foto in grande, quando la vuoi guardare bene ---------- */
// se le foto sono più di una si scorrono lì dentro, senza chiudere e riaprire
let fotoLista = [];
let fotoIndice = 0;
let fotoToccoX = 0;
let fotoToccoY = 0;
let fotoScorsa = false;

// le foto dello stesso gruppo: la scheda in home, il dettaglio, la griglia delle verifiche
function fotoDelGruppo(img) {
  try {
    const gruppo = img && img.closest && img.closest(".det-photos, .ev-photos, .foto-grid, .pgrid, .pf-photos-grid");
    if (gruppo) {
      const imgs = [...gruppo.querySelectorAll("img")].filter((i) => i.getAttribute("src"));
      if (imgs.length > 1) return imgs;
    }
  } catch {}
  return img ? [img] : [];
}

function mostraFoto(i) {
  const box = $("#fotoBig");
  if (!box || !fotoLista.length) return;
  const n = fotoLista.length;
  fotoIndice = ((Number(i) || 0) % n + n) % n;
  const img = box.querySelector("img");
  const foto = fotoLista[fotoIndice];
  const url = foto.currentSrc || foto.src || "";
  if (img && url) {
    img.src = url;
    img.alt = foto.alt || "";
  }
  const num = box.querySelector(".fb-n");
  if (num) num.textContent = n > 1 ? `${fotoIndice + 1} / ${n}` : "";
  box.classList.toggle("fb-multi", n > 1);
}

function vediFoto(url, alt, img) {
  const box = $("#fotoBig");
  if (!box || !url) return;
  fotoLista = fotoDelGruppo(img);
  if (!fotoLista.length) fotoLista = [{ src: url, alt: alt || "" }];
  const i = fotoLista.findIndex((f) => (f.currentSrc || f.src || "") === url);
  fotoIndice = i > 0 ? i : 0;
  mostraFoto(fotoIndice);
  box.hidden = false;
  document.body.style.overflow = "hidden";
}

function chiudiFoto() {
  const box = $("#fotoBig");
  if (!box) return;
  box.hidden = true;
  box.classList.remove("fb-multi");
  fotoLista = [];
  fotoIndice = 0;
  const img = box.querySelector("img");
  if (img) img.removeAttribute("src");
  if (!openSheets.size) document.body.style.overflow = "";
}

/* ---------- avvisi importanti: niente lampi, si leggono con calma ---------- */
let avvisoTimer = null;
function avvisoLungo(titolo, testo, azione) {
  let box = $("#avviso");
  if (!box) {
    box = document.createElement("div");
    box.id = "avviso";
    document.body.appendChild(box);
  }
  box.innerHTML = `<div class="av-in">
    <p class="av-t">${esc(titolo)}</p>
    <p class="av-s">${esc(testo)}</p>
    ${azione ? `<button class="btn primary sm" id="avBtn" type="button">${esc(azione.label)}</button>` : ""}
    <button class="av-x" id="avClose" type="button" aria-label="Chiudi">×</button>
  </div>`;
  box.classList.add("on");
  const chiudi = () => box.classList.remove("on");
  const x = $("#avClose");
  if (x) x.onclick = chiudi;
  const b = $("#avBtn");
  if (b && azione) b.onclick = () => { chiudi(); if (azione.run) azione.run(); };
  clearTimeout(avvisoTimer);
  avvisoTimer = setTimeout(chiudi, 9000);
}

// per creare e per partecipare servono tutte e due: foto e verifica del viso
function possoFareEventi() {
  if (!person) {
    openRegister();
    return false;
  }
  if (person.photoBad) {
    avvisoLungo(
      "La foto non va bene",
      "Quella che hai messo non è una foto vera: disegni, anime e avatar non valgono. Serve una foto del tuo viso, scattata a te, con la verifica. Poi puoi creare e partecipare agli eventi.",
      { label: "Metti una foto vera", run: () => openProfile() }
    );
    return false;
  }
  if (!person.photo) {
    avvisoLungo(
      "Prima la foto profilo",
      "Per creare un evento o partecipare servono due cose: la foto e la verifica del viso. Partiamo dalla foto: si carica dal profilo in dieci secondi.",
      { label: "Carica la foto", run: () => openProfile() }
    );
    return false;
  }
  if (!person.verified) {
    avvisoLungo(
      "Adesso verifica il viso",
      "La foto c'è. Manca la verifica del viso: è un selfie veloce dal profilo. Finché non la fai non puoi creare eventi né partecipare.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
    return false;
  }
  return true;
}

function promemoriaVerifica() {
  if (!person?.email || !person.photo || person.verified) return;
  const oggi = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("fuori.verificaRicordata") === oggi) return;
  localStorage.setItem("fuori.verificaRicordata", oggi);
  setTimeout(() => {
    if (!person?.photo || person.verified) return;
    avvisoLungo(
      "Manca solo la verifica del viso",
      "La foto c'è, la verifica no. Con la verifica puoi creare eventi e partecipare: è un selfie veloce, due minuti.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
  }, 2500);
}

/* ---------- una persona per una ---------- */
let peopleRows = null;
const PEEK_IT = {
  schermata: "guarda",
  evento_aperto: "apre l'evento",
  evento_creato: "crea l'evento",
  evento_modificato: "modifica l'evento",
  iscrizione: "si iscrive a",
  ritirato: "si ritira da",
  condivisione: "condivide",
  invito_copiato: "copia l'invito di",
  chat_aperta: "entra nella chat",
  messaggio: "scrive",
  ricordo_modificato: "sistema il ricordo",
  numeri_aperti: "guarda i numeri",
  download_apk: "scarica l'app",
};

function peekText(x) {
  const cosa = PEEK_IT[x.cosa] || x.cosa;
  return cosa + (x.su ? " · " + x.su : "");
}

function dayShort(ts) {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  } catch {
    return "—";
  }
}

function oraShort(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

// dove è stato: una riga per posto, con il link alla mappa
function mappaLink(lat, lng) {
  return `https://www.google.com/maps?q=${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
}

function righePosizioni(p) {
  const lista = Array.isArray(p.posizioni) ? p.posizioni : [];
  if (!lista.length) return { riga: "", log: "" };
  const prima = lista[0];
  const riga = `<div class="pcard-line">Posizione: ${dayShort(prima.at)} ${oraShort(prima.at)} · <a href="${mappaLink(prima.lat, prima.lng)}" target="_blank" rel="noopener">apri mappa</a></div>`;
  const log = `<b>Log posizioni (${lista.length})</b><ul>${lista
    .map(
      (x) =>
        `<li>${dayShort(x.at)} ${oraShort(x.at)} <span class="muted">· ${Number(x.lat).toFixed(3)}, ${Number(x.lng).toFixed(3)}</span> · <a href="${mappaLink(x.lat, x.lng)}" target="_blank" rel="noopener">mappa</a></li>`
    )
    .join("")}</ul>`;
  return { riga, log };
}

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

/* ---------- autorizzazioni ---------- */
const PERM_LABEL = { granted: "perm.yes", denied: "perm.no", prompt: "perm.ask", na: "perm.na" };

const permProved = {}; // esito della prova vera, fatta in questa sessione

function permSaved(kind) {
  try { return localStorage.getItem("fuori.perm." + kind) || ""; } catch { return ""; }
}
function permRemember(kind, st) {
  permProved[kind] = st;
  try { localStorage.setItem("fuori.perm." + kind, st); } catch {}
}

async function permState(kind) {
  try {
    if (kind === "gallery") return "gallery";
    if (kind === "push") return "Notification" in window ? Notification.permission : "na";
    if (kind === "geo") {
      if (navigator.permissions?.query) {
        try {
          const st = (await navigator.permissions.query({ name: "geolocation" })).state;
          if (st === "granted" || st === "denied") return st;
        } catch {}
      }
      return myPos ? "granted" : "prompt";
    }
    if (kind === "mic" || kind === "cam") {
      // Chrome spesso risponde "denied" per fotocamera e microfono anche quando vanno:
      // vale solo una prova vera o quello che abbiamo già verificato.
      if (permProved[kind]) return permProved[kind];
      const salvato = permSaved(kind);
      if (salvato) return salvato;
      if (navigator.permissions?.query) {
        try {
          const q = await navigator.permissions.query({ name: kind === "cam" ? "camera" : "microphone" });
          if (q.state === "granted") return "granted";
        } catch {}
      }
      return "prompt";
    }
  } catch {}
  return "prompt";
}

async function paintPerms() {
  let blocked = false;
  for (const kind of ["geo", "mic", "cam", "gallery", "push"]) {
    const st = await permState(kind);
    if (st === "denied") blocked = true;
    const chip = $("#perm-" + kind + "-state");
    if (chip) {
      const prova = (kind === "cam" || kind === "mic") && st === "prompt";
      chip.textContent = st === "gallery" ? t("perm.galleryHint") : prova ? "Da provare" : t(PERM_LABEL[st] || "perm.ask");
      chip.className = "perm-state " + st;
    }
    const btn = $("#perm-" + kind + "-btn");
    if (btn) {
      const etichette = {
        geo: { granted: "Controlla", prompt: t("perm.on"), denied: "Come si fa" },
        mic: { granted: "Prova", prompt: "Prova", denied: "Come si fa" },
        cam: { granted: "Prova", prompt: "Prova", denied: "Come si fa" },
        push: { granted: "Controlla", prompt: t("perm.on"), denied: "Come si fa" },
        gallery: { gallery: t("perm.galleryBtn") },
      }[kind] || {};
      btn.textContent = etichette[st] || t("perm.on");
      btn.disabled = false;
      btn.onclick = () => permGo(kind, st);
    }
  }
  const hint = $("#permHint");
  if (hint) hint.hidden = !blocked;

  paintTestPush();}

async function askPerm(kind) {
  if (kind === "geo") {
    const ok = await askPosition();
    if (!ok) toast(t("perm.geoNo"));
  } else if (kind === "mic" || kind === "cam") {
    const vincoli = kind === "mic" ? { audio: true } : { video: { facingMode: "user" } };
    try {
      const stream = await navigator.mediaDevices.getUserMedia(vincoli);
      stream.getTracks().forEach((tr) => tr.stop());
      permRemember(kind, "granted");
      toast(t(kind === "mic" ? "perm.micOk" : "perm.camOk"));
    } catch (e) {
      const nome = (e && e.name) || "";
      if (nome === "NotFoundError" || nome === "DevicesNotFoundError" || nome === "OverconstrainedError") {
        permRemember(kind, "na");
        toastErr(t("verify.noCamFound"));
      } else if (nome === "NotAllowedError" || nome === "SecurityError") {
        permRemember(kind, "denied");
        openPermFix(kind);
      } else {
        toastErr(t("perm.blockedHint"));
        openPermFix(kind);
      }
    }
  } else if (kind === "gallery") {
    // il selettore vero dell'app, così la foto si vede subito
    const inp = $("#permGalPick") || $("#photoInput");
    if (inp) {
      inp.onchange = () => toast(t("perm.galleryOk"));
      inp.click();
    }
  } else if (kind === "push") {
    await enablePush();
  }
  await paintPerms();
}

// i pulsanti della schermata autorizzazioni: prima non facevano niente
const PERM_FIX = {
  cam: {
    titolo: "La fotocamera è bloccata",
    sotto: "Si riapre dal telefono, una volta sola. Poi funziona per sempre.",
    passi: [
      "Su Android apri Chrome e vai sul sito di FUORI.",
      "Tocca il lucchetto o l'icona delle impostazioni accanto all'indirizzo.",
      "Tocca Autorizzazioni (o Impostazioni sito), poi Fotocamera, poi Consenti.",
      "Torna qui e tocca «Ho riattivato, riprova».",
      "Se non trovi la voce: Impostazioni del telefono → App → Chrome → Autorizzazioni → Fotocamera → Consenti. Nelle versioni nuove: Chrome → ⋮ → Impostazioni → Impostazioni sito → Fotocamera.",
    ],
  },
  mic: {
    titolo: "Il microfono è bloccato",
    sotto: "Senza microfono non posso ascoltarti, ma puoi sempre scrivere.",
    passi: [
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Microfono → Consenti.",
      "Oppure Impostazioni del telefono → App → Chrome → Autorizzazioni → Microfono.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  geo: {
    titolo: "La posizione è bloccata",
    sotto: "Serve solo a mostrarti cosa c'è vicino a te.",
    passi: [
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Posizione → Consenti.",
      "Controlla anche che il GPS del telefono sia acceso.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  push: {
    titolo: "Le notifiche sono bloccate",
    sotto: "Si riattivano dalle impostazioni del telefono, non dall'app.",
    passi: [
      "Impostazioni del telefono → App → Chrome → Notifiche → attiva.",
      "Nella stessa schermata controlla che il canale dei siti non sia silenziato.",
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Notifiche → Consenti.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  gallery: {
    titolo: "Scegliere una foto",
    sotto: "Puoi prendere una foto dalla galleria anche senza fotocamera.",
    passi: ["Tocca «Scegli una foto» qui sotto e indica l'immagine."],
  },
};

function openPermFix(kind) {
  const info = PERM_FIX[kind] || PERM_FIX.cam;
  const titolo = $("#permFixTitle");
  const sotto = $("#permFixSub");
  const passi = $("#permFixSteps");
  if (titolo) titolo.textContent = info.titolo;
  if (sotto) sotto.textContent = info.sotto;
  if (passi) passi.innerHTML = info.passi.map((p) => `<li>${esc(p)}</li>`).join("");
  const retry = $("#permFixRetry");
  if (retry) {
    retry.hidden = kind === "gallery";
    retry.textContent = kind === "gallery" ? "" : "Ho riattivato, riprova";
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        await askPerm(kind);
        const st = await permState(kind);
        if (st === "granted") {
          hide("permFix");
          toast(t("perm.fixed"));
        } else {
          toastErr(t("perm.deniedNow"));
        }
      } finally {
        retry.disabled = false;
      }
    };
  }
  const gal = $("#permFixGallery");
  if (gal) {
    gal.hidden = kind !== "cam" && kind !== "gallery";
    gal.onclick = () => {
      hide("permFix");
      const inp = $("#permGalPick") || $("#photoInput");
      if (inp) inp.click();
    };
  }
  const chiudi = $("#permFixClose");
  if (chiudi) chiudi.onclick = () => hide("permFix");
  show("permFix");
}

async function permGo(kind, st) {
  if (st === "denied") {
    openPermFix(kind);
    return;
  }
  // un solo posto fa il lavoro vero: chiede, prova, ricorda l'esito e ridisegna
  await askPerm(kind);
}

function openPerms() {
  permProved.cam = permProved.cam || "";
  show("perms");
  paintPerms();
}

// "prova una notifica": serve a capire subito se gli avvisi arrivano
function paintTestPush() {
  const btn = $("#permTestBtn");
  if (!btn) return;
  // sempre visibile: se il permesso manca lo dice, invece di nascondere il tasto
  btn.hidden = false;
  const can = true;
  btn.onclick = async () => {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      toastErr("Prima accendi gli avvisi qui sopra: senza permesso il telefono non mostra niente, anche se il server manda.");
      return;
    }
    if (!person?.email) {
      toastErr("Prima entra col tuo account: l'avviso va legato a una mail.");
      return;
    }
    try {
      await ensurePush();
      const d = await api("/push/test", { method: "POST", body: JSON.stringify({ email: person.email, device }) });
      if (d.sent) {
        const ok = (d.statuses || []).every((x) => x >= 200 && x < 300);
        toast(ok ? t("perm.testSent") + " Se l'app è aperta la vedi anche qui sopra." : t("perm.testRetry"));
      } else toastErr(t("perm.testOff"));
    } catch (err) {
      toastErr(err.data?.error || t("perm.testOff"));
    }
  };
}

function isInstalled() {
  return window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
}

/* etichette stabili per i dati che finiscono nel database */
const ONB_IT = {
  "onb.g1": "Sto solo guardando", "onb.g2": "Voglio conoscere gente", "onb.g3": "Compagni per un hobby",
  "onb.g4": "Muovermi di più", "onb.g5": "Trovare la mia community", "onb.g6": "Un appuntamento",
  "onb.m1": "Persone della mia età", "onb.m2": "Nessuna preferenza", "onb.m3": "Persone affini", "onb.m4": "Professionisti",
  "onb.m5": "Studenti", "onb.m6": "Neoarrivati in città", "onb.m7": "Genitori", "onb.m8": "Appassionati di sport",
  "onb.o1": "Tranquilla", "onb.o2": "Movimentata", "onb.o3": "All'aperto", "onb.o4": "Culturale",
  "onb.o5": "Sportiva", "onb.o6": "Buon cibo", "onb.o7": "Musica dal vivo", "onb.o8": "Conoscersi piano",
};
const label = (k) => ONB_IT[k] || k;

/* ---------- collegamenti ---------- */
function bind() {
  document.addEventListener("click", (e) => {
    const close = e.target.closest("[data-close]");
    if (close) {
      const sheet = close.closest(".sheet");
      if (sheet) {
        // v702: chiudere "Come ti senti oggi?" vuol dire "non me lo chiedere più"
        if (sheet.id === "moodDaily") { try { localStorage.setItem("fuori.moodOff", "1"); } catch {} }
        hide(sheet.id);
      }
    }
  });

  $("#installBtn").onclick = onInstall;
  const vaiA = (el) => {
    if (!el) return;
    // mi fermo con il titolo appena sotto la testata, non dietro
    const bar = document.querySelector("header.bar");
    const off = (bar ? bar.getBoundingClientRect().height : 0) + 14;
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - off), behavior: "smooth" });
  };
  const heroFind = $("#heroFind");
  if (heroFind) heroFind.onclick = () => vaiA(document.querySelector(".matrix-wrap"));
  const heroCreate = $("#heroCreate");
  if (heroCreate) heroCreate.onclick = () => {
    // prima come si sente, una volta al giorno: poi il modulo.
    // v702: se l'ha già chiuso una volta, si va dritti alla creazione.
    if (moodPick || (typeof moodDismesso === "function" && moodDismesso())) { if (possoFareEventi()) openCreate(); return; }
    moodPerCreare = true;
    openMoodDaily();
  };
  const moodSkip = $("#moodSkip");
  if (moodSkip) moodSkip.onclick = () => {
    try {
      localStorage.setItem("fuori.moodDay", moodDayKey());
      // v702: non chiederlo più, nemmeno nei prossimi accessi
      localStorage.setItem("fuori.moodOff", "1");
      // oggi non ho scelto: niente emozione in home e niente filtro
      localStorage.removeItem("fuori.mood");
      localStorage.setItem("fuori.moodOnly", "0");
    } catch {}
    moodPick = "";
    onlyMood = false;
    moodPerCreare = false;
    hide("moodDaily");
    paintMood();
    renderList();
  };
  const moodCreate = $("#moodCreate");
  if (moodCreate) moodCreate.onclick = () => { if (possoFareEventi()) openCreate(); };
  const moodRefresh = $("#moodRefresh");
  if (moodRefresh) moodRefresh.onclick = () => {
    // altre cinque, subito: non aspetto il quarto d'ora
    moodKick = Math.floor(Math.random() * 900) + 1;
    try {
      const m = leggiIdee();
      if (m.m) delete m.m[moodPick];
      salvaIdee(m);
    } catch {}
    buildIdeas();
    const box = $("#moodIdeas");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const moodOther = $("#moodOther");
  if (moodOther) moodOther.onclick = () => {
    // nessun umore va bene: tolgo la scelta e porto direttamente alle attività
    moodPick = "";
    try { localStorage.removeItem("fuori.mood"); } catch {}
    paintMood();
    vaiA(document.querySelector(".matrix-wrap"));
  };
  const matrixCreate = $("#matrixCreate");
  if (matrixCreate) matrixCreate.onclick = () => { if (possoFareEventi()) openCreate(); };
  const actJump = $("#actJump");
  if (actJump) actJump.onclick = () => {
    const wrap = $("#actIndexWrap");
    if (wrap) wrap.hidden = false;
    attivaActIndex();
    vaiA(wrap);
  };
  // l'elenco completo resta chiuso in fondo: non si costruisce né si apre
  // scorrendo la home. Si apre solo dal pulsante "Vuoi qualche idea?".
  const actWrap = $("#actIndexWrap");
  if (actWrap) actWrap.hidden = true;
  const actIndex = $("#actIndex");
  if (actIndex) actIndex.onclick = (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    // non filtro gli eventi: apro subito la creazione con questa attività già scelta
    apriCreaCon(b.dataset.act, b.dataset.cat);
  };
  document.querySelectorAll("#share [data-share]").forEach((b) => {
    b.onclick = () => condividiCon(b.dataset.share);
  });
  const heroShare = $("#heroShareBtn");
  if (heroShare) heroShare.onclick = onShare;
  const shareBtnHome = $("#shareHomeBtn");
  if (shareBtnHome) shareBtnHome.onclick = onShare;
  paintInstall();
  try {
    window.matchMedia("(display-mode: standalone)").addEventListener("change", paintInstall);
  } catch {}
  $("#feedbackBtn").onclick = () => show("feedback");
  $("#privacyBtn").onclick = () => show("privacy");
  $("#privacyFeedback").onclick = () => { hide("privacy"); show("feedback"); };
  $("#privacyFromReg").onclick = () => show("privacy");
  $("#meBtn").onclick = () => (person ? openProfile() : openRegister());
  // toccare una foto la apre grande: vale per tutte le foto dell'app
  document.addEventListener(
    "click",
    (e) => {
      let img = e.target.closest && e.target.closest("img");
      if (!img || img.closest("#fotoBig")) return;
      // dopo una pressione prolungata sulle foto del profilo il click non apre altro
      if (window.__pfPhotoNoClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // il tap sulla foto del bottone profilo: la prima volta apre il profilo, la seconda la foto
      const bottoneMe = img.closest("#meBtn");
      if (bottoneMe && person && !openSheets.has("profile")) {
        e.preventDefault();
        e.stopPropagation();
        openProfile();
        return;
      }
      // le foto di scena (le mani della home) non si aprono: non sono contenuti
      if (img.hasAttribute("data-nozoom")) return;
      // in modifica delle foto del profilo, toccare un'altra foto la seleziona
      if (img.closest(".pf-photos-grid.editing")) {
        e.preventDefault();
        e.stopPropagation();
        const scelta = img.currentSrc || img.src;
        if (typeof window.__pfSelectPhoto === "function") window.__pfSelectPhoto(scelta);
        return;
      }
      // l'album gestisce il tocco nel suo pulsante (apre la foto per intero)
      if (img.closest("#photoAlbum")) return;
      // la foto tonda in alto apre tutte le foto del profilo
      if (img.closest("#photoPick") && person && openSheets.has("profile")) {
        const prima = document.querySelector("#profilePhotosGrid img");
        if (prima) img = prima;
      }
      const url = img.currentSrc || img.src;
      if (!url) return;
      e.preventDefault();
      e.stopPropagation();
      vediFoto(url, img.alt || "", img);
    },
    true
  );
  const fotoBox = $("#fotoBig");
  if (fotoBox) {
    // toccare fuori chiude, le frecce e il dito invece cambiano foto
    fotoBox.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest(".fb-nav")) return;
      if (fotoScorsa) return;
      chiudiFoto();
    });
    const fotoPrima = fotoBox.querySelector(".fb-prev");
    const fotoDopo = fotoBox.querySelector(".fb-next");
    if (fotoPrima) fotoPrima.addEventListener("click", (e) => { e.stopPropagation(); mostraFoto(fotoIndice - 1); });
    if (fotoDopo) fotoDopo.addEventListener("click", (e) => { e.stopPropagation(); mostraFoto(fotoIndice + 1); });
    fotoBox.addEventListener(
      "touchstart",
      (e) => {
        const t = e.touches[0];
        if (!t) return;
        fotoToccoX = t.clientX;
        fotoToccoY = t.clientY;
        fotoScorsa = false;
      },
      { passive: true }
    );
    fotoBox.addEventListener(
      "touchmove",
      (e) => {
        const t = e.touches[0];
        if (!t || fotoLista.length < 2) return;
        const dx = t.clientX - fotoToccoX;
        const dy = t.clientY - fotoToccoY;
        if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        mostraFoto(fotoIndice + (dx < 0 ? 1 : -1));
        fotoToccoX = t.clientX;
        fotoToccoY = t.clientY;
        fotoScorsa = true;
        setTimeout(() => { fotoScorsa = false; }, 400);
      },
      { passive: true }
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return chiudiFoto();
      if (fotoBox.hidden || fotoLista.length < 2) return;
      if (e.key === "ArrowRight") mostraFoto(fotoIndice + 1);
      if (e.key === "ArrowLeft") mostraFoto(fotoIndice - 1);
    });
  }
  $("#createBtn").onclick = () => { if (possoFareEventi()) openCreate(); };
  // sotto gli eventi: il modo per crearne uno, scritto in chiaro
  const creaCta = $("#creaCta");
  if (creaCta) creaCta.onclick = () => { if (possoFareEventi()) openCreate(); };
  // v639: toccarla non la mette a tacere per sempre, apre solo la chat
  $("#aiBtn").onclick = () => { chiudiBolla(); openAi(); };
  mascotteTrascina();
  // v689: reazioni al tocco (salto, ballo, coccole)
  mascotViva();
  const mascotX = $("#mascotClose");
  if (mascotX) mascotX.onclick = (e) => { e.stopPropagation(); nascondiMascotte(true); };
  const mascotB = $("#mascotBubble");
  // v631b: Sì apre la chat e le mostra gli eventi vicini; No chiude e basta
  const mascotSi = $("#mascotSi");
  if (mascotSi) mascotSi.onclick = (e) => { e.stopPropagation(); mascotteRispondi(true); };
  const mascotNo = $("#mascotNo");
  if (mascotNo) mascotNo.onclick = (e) => { e.stopPropagation(); mascotteRispondi(false); };
  const delOk = $("#delOk");
  if (delOk) delOk.onclick = confermaAnnulla;
  mascotteAvvia();
  mascotteUmore("");
  // v639: la mascotte viaggia per l'app e dietro le pillole scorre la pioggia di caratteri
  mfAvvia();
  pioggiaPillole();
  // v702: in basso il posto dei preferiti è diventato Match; i preferiti si aprono dal profilo
  const favB = $("#favBtn"); if (favB) favB.onclick = openFav;
  const matchB = $("#matchBtn");
  if (matchB) matchB.onclick = () => { if (typeof meetOpen === "function") meetOpen(); else openFav(); };
  const favProf = $("#favFromProfile");
  if (favProf) favProf.onclick = () => { openFav(); };
  wireNav();
  $("#moreBtn").onclick = () => loadEvents(false);
  const pickLang = (e) => {
    const b = e.target.closest("[data-lang]");
    if (!b) return;
    const code = b.dataset.lang;
    hide("lang");
    if (code !== lang) setLang(code);
  };
  $("#langBtn").onclick = openLang;
  $("#langs").onclick = pickLang;
  const fl = $("#flags");
  if (fl) fl.onclick = pickLang;
  $("#helpBtn").onclick = () => show("help");
  $("#helpLang").onclick = () => { hide("help"); openLang(); };
  $("#helpAccount").onclick = () => { hide("help"); person ? openProfile() : openLogin(); };

  let searchTimer;
  // i due campi hanno il loro ritardo: scrivere in uno non ferma l'altro
  let sugTimer;
  let sugTimerPassati;
  const ordineSel = $("#ordineSel");
  if (ordineSel) {
    ordineSel.value = ordine;
    ordineSel.onchange = () => {
      ordine = ["nuovi", "prima"].includes(ordineSel.value) ? ordineSel.value : "prima";
      localStorage.setItem("fuori.ordine", ordine);
      renderList();
    };
  }

  // la ricerca della home: filtra la lista e intanto suggerisce gli eventi per nome
  const searchEl = $("#search");
  const searchSug = $("#searchSug");
  const searchX = $("#searchX");
  if (searchEl) {
    const aggiorna = () => {
      q = searchEl.value;
      ideaPick = "";
      if (searchX) searchX.hidden = !searchEl.value;
      renderList();
    };
    searchEl.oninput = () => {
      aggiorna();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { if (!q.trim()) loadEvents(true); }, 400);
      clearTimeout(sugTimer);
      sugTimer = setTimeout(() => cercaSuggerimenti(searchEl.value, searchSug, searchEl, (x) => apriSuggerimento(x, false)), 180);
    };
    searchEl.onkeydown = (e) => sugTasti(e, searchSug, searchEl, (x) => apriSuggerimento(x, false));
    searchEl.onfocus = () => {
      if (searchEl.value.trim().length >= 2 && (!searchSug || searchSug.hidden))
        cercaSuggerimenti(searchEl.value, searchSug, searchEl, (x) => apriSuggerimento(x, false));
    };
    if (searchX) {
      searchX.onmousedown = (e) => e.preventDefault();
      searchX.onclick = () => {
        searchEl.value = "";
        aggiorna();
        chiudiSug(searchSug, searchEl);
        loadEvents(true);
        searchEl.focus();
      };
    }
  }

  // la stessa ricerca dentro i ricordi: il campo assottiglia la lista e suggerisce
  const pastIn = $("#pastSearchIn");
  const pastSug = $("#pastSug");
  const pastX = $("#pastSearchX");
  if (pastIn) {
    pastIn.oninput = () => {
      passatiQ = pastIn.value;
      if (pastX) pastX.hidden = !passatiQ;
      renderPassati();
      clearTimeout(sugTimerPassati);
      sugTimerPassati = setTimeout(() => cercaSuggerimenti(pastIn.value, pastSug, pastIn, (x) => apriSuggerimento(x, true)), 180);
    };
    pastIn.onkeydown = (e) => sugTasti(e, pastSug, pastIn, (x) => apriSuggerimento(x, true));
    pastIn.onfocus = () => {
      if (pastIn.value.trim().length >= 2 && (!pastSug || pastSug.hidden))
        cercaSuggerimenti(pastIn.value, pastSug, pastIn, (x) => apriSuggerimento(x, true));
    };
    if (pastX) {
      pastX.onmousedown = (e) => e.preventDefault();
      pastX.onclick = () => {
        pastIn.value = "";
        passatiQ = "";
        pastX.hidden = true;
        chiudiSug(pastSug, pastIn);
        renderPassati();
        pastIn.focus();
      };
    }
  }

  // toccare fuori dal campo chiude i suggerimenti
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#homeSearch")) chiudiSug(searchSug, searchEl);
    if (!e.target.closest("#pastSearch")) chiudiSug(pastSug, pastIn);
  });

  // la matrice: macro = categoria, micro = attività dentro. Si tocca per filtrare,
  // si tocca di nuovo per togliere. I preferiti sono una tessera come le altre.
  const matrix = $("#catMatrix");
  if (matrix) {
    const apri = (c, a) => {
      const nuovoCat = c || "";
      const nuovoAct = a || "";
      // lo stesso filtro toccato di nuovo si toglie, come gli umori
      const era = cat === nuovoCat && actFilter === nuovoAct;
      cat = era ? "" : nuovoCat;
      actFilter = era ? "" : nuovoAct;
      segnaVisto(cat, actFilter);
      renderCats();
      renderList();
      loadEvents(true);
    };
    matrix.onclick = (e) => {
      const crea = e.target.closest("[data-create]");
      if (crea) { if (possoFareEventi()) openCreate(); return; }
      const act = e.target.closest("[data-act]");
      if (act) { apri(act.dataset.cat, act.dataset.act); return; }
      const fav = e.target.closest("[data-saved]");
      if (fav) { openFav(); return; }
      const macro = e.target.closest("[data-cat]");
      if (!macro) return;
      segnaVisto(macro.dataset.cat);
      renderCats();
      openCatSheet(macro.dataset.cat);
    };
  }

  $("#list").onclick = (e) => {
    const crea = e.target.closest("[data-crea-att]");
    if (crea) { apriCreaCon(crea.dataset.creaAtt, crea.dataset.creaCat); return; }
    const b = e.target.closest("[data-id]");
    if (b) openDetail(b.dataset.id);
  };

  $("#loginBtn").onclick = () => (person ? openProfile() : openLogin());
  $("#loginForm").onsubmit = submitLogin;
  $("#toForgot").onclick = () => {
    const mail = $("#loginForm").email.value.trim();
    hide("login");
    openForgot(mail);
  };
  $("#forgotForm").onsubmit = submitForgot;
  $("#resetForm").onsubmit = submitReset;
  $("#toRegister").onclick = () => { hide("login"); openRegister(); };
  $("#toLogin").onclick = () => { hide("register"); openLogin($("#regForm").email.value); };
  $("#logoutBtn").onclick = logout;
  $("#interestsBtn").onclick = () => { apriHobby(); };
  if ($("#permsBtn")) $("#permsBtn").onclick = () => { openPerms(); };
  if ($("#verifyBtn")) $("#verifyBtn").onclick = () => { openVerify(); };
  if ($("#vOpen")) $("#vOpen").onclick = () => vStart();
  if ($("#vDone")) $("#vDone").onclick = () => vSend();
  if ($("#vPick"))
    $("#vPick").onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (f) vFromFile(f);
    };
  if ($("#statsBtn")) $("#statsBtn").onclick = () => { openStats(); };
  // il tasto "aggiorna" rifaceva tutto il pannello a ogni tocco, senza dire
  // niente: si toccava tre volte perché sembrava non rispondere
  const ric = $("#statsRefresh");
  if (ric)
    ric.onclick = () => {
      if (ric.dataset.busy === "1") return;
      ric.dataset.busy = "1";
      ric.classList.add("busy");
      Promise.all([loadLive(), loadPeople(), loadSegnalazioni(), loadPushStato()])
        .catch(() => {})
        .finally(() => {
          ric.dataset.busy = "";
          ric.classList.remove("busy");
          toast("Aggiornato");
        });
    };
  if ($("#fotoDaVerificare")) $("#fotoDaVerificare").onclick = openFoto;
  for (const kind of ["geo", "mic", "cam", "gallery", "push"]) {
    const b = $("#perm-" + kind + "-btn");
    if (b) b.onclick = () => askPerm(kind);
  }
  if ($("#permsDone")) $("#permsDone").onclick = () => hide("perms");
  document.querySelectorAll("#verify [data-close]").forEach((b) => b.addEventListener("click", vStopCam));
  $("#createForm").onsubmit = submitCreate;
  const repMode = $("#repMode");
  if (repMode) repMode.onchange = paintRipetizione;
  const vary = $("#repVaryTimes");
  if (vary) vary.onchange = paintOrariDiversi;
  const formCrea = $("#createForm");
  if (formCrea) {
    formCrea.when.addEventListener("change", paintOrariDiversi);
    if (formCrea.endWhen) formCrea.endWhen.addEventListener("change", paintOrariDiversi);
  }
  const weekdayAdd = $("#weekdayAdd");
  if (weekdayAdd) {
    weekdayAdd.onclick = () => {
      const d = Number($("#weekdaySel").value);
      const t = $("#weekdayTime").value || "";
      if (weekdaysList.some((g) => g.d === d)) {
        toastErr("Quel giorno c'è già: toglilo dalle pastiglie se vuoi cambiarlo.");
        return;
      }
      weekdaysList = weekdaysList.concat({ d, t }).sort((a, b) => ((a.d || 7) - (b.d || 7)));
      $("#weekdayTime").value = "";
      paintGiorniScelti();
    };
  }
  const weekdayChips = $("#weekdayChips");
  if (weekdayChips) {
    weekdayChips.onclick = (e) => {
      const b = e.target.closest("[data-toglig]");
      if (!b) return;
      weekdaysList = weekdaysList.filter((_, i) => i !== Number(b.dataset.toglig));
      paintGiorniScelti();
    };
  }
  const dayAdd = $("#dayAdd");
  if (dayAdd) {
    dayAdd.onclick = () => {
      const pick = $("#dayPick");
      const oraScelta = $("#timePick")?.value || "";
      const quando = giornoConOra(pick ? pick.value : "", oraScelta);
      if (!quando) {
        toastErr("Scegli prima la data e l'ora dell'evento, poi aggiungi gli altri giorni.");
        return;
      }
      if (!dayList.includes(quando)) dayList = dayList.concat(quando).sort((a, b) => a - b);
      if (pick) pick.value = "";
      paintGiorniScelti();
    };
  }
  const dayChips = $("#dayChips");
  if (dayChips) {
    dayChips.onclick = (e) => {
      const b = e.target.closest("[data-togli]");
      if (!b) return;
      dayList = dayList.filter((_, i) => i !== Number(b.dataset.togli));
      paintGiorniScelti();
    };
  }
  const ageLoEl = $("#ageMin"), ageHiEl = $("#ageMax");
  if (ageLoEl && ageHiEl) {
    ageLoEl.oninput = () => paintAge(false);
    ageHiEl.oninput = () => paintAge(false);
    ageLoEl.onchange = () => paintAge(true);
    ageHiEl.onchange = () => paintAge(true);
    ageLoEl.onblur = () => paintAge(true);
    ageHiEl.onblur = () => paintAge(true);
    paintAge();
  }
  $("#regForm").onsubmit = submitRegister;
  $("#fbForm").onsubmit = submitFeedback;
  const pushBtn = $("#pushAskBtn");
  if (pushBtn) pushBtn.onclick = () => enablePush();
  const pushNo = $("#pushAskNo");
  if (pushNo)
    pushNo.onclick = () => {
      sessionStorage.setItem("fuori.pushBarOff", "1");
      const bar = $("#pushAsk");
      if (bar) bar.hidden = true;
    };

  $("#chatForm").onsubmit = sendChat;
  buildStickers();
  const stickerBtn = $("#stickerBtn");
  if (stickerBtn)
    stickerBtn.onclick = () => {
      const pad = $("#stickerPad");
      if (!pad) return;
      pad.hidden = !pad.hidden;
      if (!pad.hidden) pad.scrollIntoView({ block: "nearest" });
    };
  const stickerGrid = $("#stickerGrid");
  if (stickerGrid)
    stickerGrid.onclick = (ev) => {
      const b = ev.target.closest("[data-sticker]");
      if (b) sendMedia("sticker", { sticker: b.dataset.sticker });
    };
  // tocco su un messaggio: si apre la fila di emoji per la reaction
  const chatListEl = $("#chatList");
  if (chatListEl)
    chatListEl.onclick = (ev) => {
      const chip = ev.target.closest(".react-chip");
      if (chip) {
        ev.stopPropagation();
        sendReact(chip.dataset.msg, chip.dataset.emoji);
        return;
      }
      const pickBtn = ev.target.closest(".react-pick button");
      if (pickBtn) {
        const holder = pickBtn.closest(".react-pick");
        const msgEl = holder?.previousElementSibling;
        if (msgEl?.dataset.id) sendReact(msgEl.dataset.id, pickBtn.dataset.emoji);
        return;
      }
      const msgEl = ev.target.closest(".msg");
      if (!msgEl) return;
      if (msgEl.nextElementSibling?.classList?.contains("react-pick")) {
        closePicker();
        return;
      }
      openPicker(msgEl);
    };
  const bellBtn = $("#muteBtn");
  if (bellBtn) bellBtn.onclick = () => openMute(chatId || "all");

  $$("[data-mute]").forEach((b) => {
    b.onclick = () => saveMute(b.dataset.mute);
  });
  const chatIn = $("#chatInput");
  if (chatIn) chatIn.addEventListener("input", pingTyping);
  $("#aiForm").onsubmit = askAi;
  $("#mapBtn").onclick = openMap;
  $("#mapShare").onchange = (e) => toggleMapShare(e.target.checked);

  // quali eventi sulla mappa: tutti, i preferiti, o quelli scelti a mano
  const mf = $("#mapFiltro");
  if (mf) {
    mf.onclick = (e) => {
      const b = e.target.closest("[data-mf]");
      if (!b) return;
      if (b.dataset.mf === "scelti") return void apriSceltaMappa();
      // toccare il filtro già scelto lo toglie: si torna a "tutti"
      cambiaFiltroMappa(b.dataset.mf === mapFiltro ? "tutti" : b.dataset.mf);
    };
  }
  const mscelta = $("#mapSceltaOk");
  if (mscelta) {
    mscelta.onclick = () => {
      const ids = [...document.querySelectorAll("#mapSceltaList input:checked")].map((x) => x.value);
      mapScelti = ids;
      localStorage.setItem("fuori.mapScelti", JSON.stringify(mapScelti));
      hide("mapScelta");
      if (!ids.length) {
        toast(t("map.noScelti"));
        return cambiaFiltroMappa("tutti", true);
      }
      cambiaFiltroMappa("scelti", true);
    };
  }
  $("#rosterOpen").onclick = () => {
    const id = mapRosterId;
    hide("roster");
    if (id) openDetail(id);
  };
  $("#mapCanvas").addEventListener("click", (e) => {
    const dir = e.target.closest("[data-dir]");
    if (dir) {
      const ev = mapEvents.find((x) => x.id === dir.dataset.dir);
      if (ev) openDirections(ev);
      return;
    }
    const b = e.target.closest("[data-roster]");
    if (!b) return;
    openRoster(b.dataset.roster);
  });

  if ($("#aiMic")) $("#aiMic").onclick = startVoice;
  $("#aiModes").onclick = (e) => {
    const b = e.target.closest("[data-m]");
    if (b) setAiMode(b.dataset.m);
  };
  if ($("#aiRecBtn")) $("#aiRecBtn").onclick = startVoice;
  if ($("#aiConvBtn")) {
    $("#aiConvBtn").onclick = () => {
      if (!dialogOn) return startDialog();        // primo tocco: comincia la conversazione
      if (dialogAscolto) return fermaTurno();      // rosso: mi fermo e rispondo io
      listenTurn();                                // verde: torna a parlare lui
    };
  }
  $("#aiVoice").onclick = () => {
    voiceOn = !voiceOn;
    localStorage.setItem("fuori.voice", voiceOn ? "1" : "0");
    renderVoice();
    if (!voiceOn) {
      try { fermaVoce(); } catch {}
      try { if (dialogOn) stopDialog(); } catch {}
    }
  };



  $("#profileSave").onclick = saveProfile;
  // il nome e i distintivi non fanno niente: solo la foto si ingrandisce e
  // solo il "+" apre la scelta tra scatto e galleria
  const photoPick = $("#photoPick");
  if (photoPick) {
    photoPick.onclick = (e) => {
      if (e.target.closest("#photoCamBtn") || e.target.closest("#photoInput") || e.target.closest("#photoCamInput")) return;
      if (person?.photo) {
        const first = $("#profilePhotosGrid img");
        vediFoto(person.photo, "La tua foto", first || $("#profilePhoto"));
      }
    };
  }
  const albumBtn = $("#profileAlbumBtn");
  if (albumBtn) albumBtn.onclick = (e) => { e.preventDefault(); openPhotoAlbum(); };
  const camBtn = $("#photoCamBtn");
  if (camBtn) camBtn.onclick = (e) => { e.stopPropagation(); openPhotoAsk("main"); };
  const fromCam = $("#photoFromCam");
  if (fromCam) fromCam.onclick = () => { hide("photoAsk"); $("#photoCamInput").click(); };
  const fromGal = $("#photoFromGallery");
  if (fromGal) fromGal.onclick = () => { hide("photoAsk"); $("#photoInput").click(); };
  const camInp = $("#photoCamInput");
  if (camInp) camInp.onchange = (e) => { const f = e.target.files?.[0]; if (f) openCrop(f, photoAskPer); e.target.value = ""; };
  // se ruoti o cambi schermo, il nome si riproporziona (un solo ascoltatore)
  if (!window.__fuoriNomeFit) {
    window.__fuoriNomeFit = true;
    window.addEventListener("resize", () => { const p = $("#profile"); if (p && !p.hidden) fitProfileName(); });
  }
  $("#photoInput").onchange = (e) => { const f = e.target.files?.[0]; if (f) openCrop(f, typeof photoAskPer !== "undefined" ? photoAskPer : "main"); e.target.value = ""; };
  $("#cropOk").onclick = confirmCrop;
  $("#cropCancel").onclick = () => hide("crop");
  $("#cropZoom").oninput = (e) => { if (!cropState) return; cropState.z = Number(e.target.value); drawCrop(); };

  $("#catSelect").onchange = () => fillActivityOptions();

  // città in registrazione: suggerimenti mentre scrivi
  const regCity = $("#regCity");
  if (regCity) {
    let rt = null;
    regCity.addEventListener("input", () => {
      const box = $("#regCitySugg");
      const q = regCity.value.trim();
      clearTimeout(rt);
      if (!box) return;
      if (q.length < 2) {
        box.hidden = true;
        return;
      }
      rt = setTimeout(async () => {
        try {
          const r = await api("/geo?q=" + encodeURIComponent(q));
          const rows = (r.results || []).slice(0, 5);
          if (!rows.length) {
            box.hidden = true;
            return;
          }
          box.innerHTML = rows
            .map(
              (p, i) =>
                `<button type="button" class="sugg-i" data-g="${i}"><b>${esc(String(p.name).split(",")[0])}</b><span>${esc(p.full || "")}</span></button>`
            )
            .join("");
          box.hidden = false;
          box.querySelectorAll("[data-g]").forEach((b) => {
            b.onclick = () => {
              regCity.value = String(rows[Number(b.dataset.g)].name).split(",")[0].trim();
              box.hidden = true;
            };
          });
        } catch {
          box.hidden = true;
        }
      }, 250);
    });
    regCity.addEventListener("blur", () => setTimeout(() => { const b = $("#regCitySugg"); if (b) b.hidden = true; }, 150));
  }

  $("#placeInput").oninput = (e) => {
    const q = e.target.value.trim();
    placeGeo = null;
    placeCity = "";
    clearTimeout(placeTimer);
    const box = $("#placeSugg");
    if (q.length < 3) { box.hidden = true; return; }
    placeTimer = setTimeout(async () => {
      box.hidden = false;
      box.innerHTML = `<div class="none">${esc(t("place.searching"))}</div>`;
      try {
        const r = await api("/geo?q=" + encodeURIComponent(q));
        const rows = r.results || [];
        if (!rows.length) {
          box.innerHTML = `<div class="none">${esc(t("place.none"))}</div>`;
          return;
        }
        box.innerHTML = rows
          .map((p, i) => `<button type="button" data-ix="${i}">${esc(p.name)}<br><span class="tiny">${esc(p.full)}</span></button>`)
          .join("");
        box.querySelectorAll("[data-ix]").forEach((b) => {
          b.onclick = () => {
            const p2 = rows[Number(b.dataset.ix)];
            // se la persona ha scritto un civico, non lo perdiamo scegliendo il suggerimento
            let nome = p2.name || "";
            const scritto = $("#placeInput").value.trim();
            const civico = (scritto.match(/(\d{1,4})\s*([a-zA-Z])?\s*$/) || [])[0];
            if (civico && !/\d/.test(nome)) nome = `${nome}, ${civico.replace(/\s+/g, "")}`;
            // la città nel posto scelto: senza, "Via Roma 5" non dice dove
            const citta = String(p2.city || "").trim();
            if (citta && !nome.toLowerCase().includes(citta.toLowerCase())) nome = `${nome}, ${citta}`;
            $("#placeInput").value = nome;
            placeGeo = { lat: p2.lat, lng: p2.lng };
            placeCity = citta || "";
            box.hidden = true;
          };
        });
      } catch {
        box.innerHTML = `<div class="none">${esc(t("place.none"))}</div>`;
      }
    }, 350);
  };

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".pos")) { const b = $("#placeSugg"); if (b) b.hidden = true; }
  });

  $("#createNearBtn").onclick = async () => {
    const p = await locate();
    if (!p) { toast(t("place.nearErr")); return; }
    placeGeo = p;
    useMyPosition(p, { force: true });
    startGeoWatch();
    toast(t("place.nearOk"));
    if (!$("#placeInput").value.trim()) $("#placeInput").focus();
  };

  const range = $("#radiusRange");
  if (range) {
    range.value = String(radiusKm || 0);
    // mentre trascini vedi già i km, senza aspettare che lasci il dito
    range.oninput = () => {
      radiusKm = Number(range.value) || 0;
      updateRadiusLabel();
    };
    range.onchange = applyRadius;
    updateRadiusLabel();
  }

  const cityInp = $("#cityInput");
  if (cityInp) {
    cityInp.value = cityTerm;
    let cityTimer = null;
    cityInp.oninput = (e) => {
      cityTerm = e.target.value.slice(0, 40);
      localStorage.setItem("fuori.city", cityTerm);
      cityCenter = null;
      updateRadiusLabel();
      renderList();
      clearTimeout(cityTimer);
      // suggerimenti mentre scrivi
      clearTimeout(suggTimer);
      const typed = cityTerm;
      suggTimer = setTimeout(() => citySuggest(typed), 220);
      if (cityTerm.trim().length < 3 || radiusKm <= 0) return;
      cityTimer = setTimeout(async () => {
        await findCityCenter();
        updateRadiusLabel();
        renderList();
      }, 450);
    };
    cityInp.onkeydown = (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSugg(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSugg(-1); }
      else if (e.key === "Escape") hideSugg();
      else if (e.key === "Enter" && suggIdx >= 0) { e.preventDefault(); pickSugg(suggIdx); }
    };
    cityInp.onblur = () => setTimeout(hideSugg, 120);
  }

  const cropBox = $("#cropBox");
  let cropDrag = null;
  cropBox.onpointerdown = (e) => {
    if (!cropState) return;
    cropDrag = { x: e.clientX, y: e.clientY, ox: cropState.ox || 0, oy: cropState.oy || 0 };
    cropBox.setPointerCapture?.(e.pointerId);
    cropBox.style.cursor = "grabbing";
  };
  cropBox.onpointermove = (e) => {
    if (!cropDrag || !cropState) return;
    const c = $("#cropCanvas");
    const k = c.width / (cropBox.clientWidth || 1);
    cropState.ox = cropDrag.ox + (e.clientX - cropDrag.x) * k;
    cropState.oy = cropDrag.oy + (e.clientY - cropDrag.y) * k;
    drawCrop();
  };
  const endCropDrag = () => { cropDrag = null; if (cropBox) cropBox.style.cursor = "grab"; };
  cropBox.onpointerup = endCropDrag;
  cropBox.onpointercancel = endCropDrag;

  $("#cookieOnly").onclick = () => chooseConsent("only");
  $("#cookieAll").onclick = () => chooseConsent("all");
  if ($("#welAll")) $("#welAll").onclick = () => welcomeAll();

  $("#onbNext").onclick = () => {
    // primo pezzo del quarto passo: le categorie
    if (onbStep === 3 && !onbCatStep) {
      // nessun minimo: ognuno sceglie quello che gli pare, anche niente
      onbCatStep = true;
      onbTerm = "";
      renderOnboarding();
      return;
    }
    if (onbEdit) { saveInterests(); return; }
    if (onbStep === 3) {
      // nemmeno qui: si va avanti con quante cose si vogliono
      finishOnboarding();
      return;
    }
    onbStep++;
    renderOnboarding();
  };
  $("#onbBack").onclick = () => {
    if (onbEdit) return;
    // dal dettaglio si torna alle categorie
    if (onbStep === 3 && onbCatStep) { onbCatStep = false; renderOnboarding(); return; }
    if (onbStep > 0) { onbStep--; renderOnboarding(); }
  };
  $("#onbSkip").onclick = () => {
    if (onbEdit) { onbEdit = false; onboardingOpen = false; hide("onboarding"); return; }
    onboardingOpen = false;
    localStorage.setItem("fuori.onbDone", "1");
    hide("onboarding");
    openRegister();
  };

  $("#onbBody").onclick = (e) => {
    const cat = e.target.closest("[data-cat]");
    if (cat) {
      const id = cat.dataset.cat;
      if (onbCats.has(id)) onbCats.delete(id); else onbCats.add(id);
      renderOnbCats();
      return;
    }
    const cats = e.target.closest("[data-cats]");
    if (cats) { onbCatStep = false; renderOnboarding(); return; }
    const more = e.target.closest("[data-more]");
    if (more) {
      const id = more.dataset.more;
      if (onbOpen.has(id)) onbOpen.delete(id); else onbOpen.add(id);
      renderTaxonomy();
      return;
    }
    const chip = e.target.closest("[data-chip]");
    if (chip) { toggleOnb(chip.dataset.chip, ONB[onbStep].field); return; }
    const act = e.target.closest("[data-act]");
    if (act) { toggleOnb(act.dataset.act, "interests"); }
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!wx || Date.now() - (wx.at || 0) > 30 * 60 * 1000)) loadWeather();
  });

  window.addEventListener("online", () => loadEvents(true));
  window.addEventListener("offline", () => toast(t("toast.offline")));
}

/* ---------- service worker ---------- */
async function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  // la versione nuova entra in servizio senza ricaricare la pagina sotto le mani:
  // chiudendo e riaprendo l'app si vede già aggiornata
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    reg.update().catch(() => {});
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) {
          reg.waiting?.postMessage({ type: "skip" });
        }
      });
    });
    setInterval(() => reg.update().catch(() => {}), 15 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  } catch {}
}

/* ---------- avvio ---------- */
// le cose che non servono per vedere la prima schermata partono dopo:
// così il codice e la lista non se la giocano la banda con meteo e avvisi
function dopoAvvio(fn, ms = 1200) {
  const run = () => { try { fn(); } catch (e) { console.warn("dopoAvvio", e); } };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: ms + 2500 });
  else setTimeout(run, ms);
}

async function init() {
  // prima di tutto: l'app è viva. Così l'avvio non sembra mai bloccato.
  window.__fuoriBoot = true;
  // i testi salvati sul telefono: la prima schermata non aspetta la rete
  try { L = load("fuori.langData." + lang, null) || {}; } catch {}
  const caricaLingua = loadLang(lang).catch(async () => { lang = "it"; await loadLang("it").catch(() => {}); });
  // v702: se i testi sono già sul telefono si dipinge subito e NON si aspetta la rete.
  // Solo al primo avvio (nessun testo salvato) si aspetta, al massimo 0,7 s.
  if (Object.keys(L).length > 2) {
    applyStatic();
    caricaLingua.then(() => { applyStatic(); if (typeof renderCats === "function" && taxonomy) renderCats(); }).catch(() => {});
  } else {
    await Promise.race([caricaLingua, new Promise((r) => setTimeout(r, 700))]);
    applyStatic();
  }
  syncMe();
  paintOwner();
  // i pulsanti si legano dopo gli elementi creati da syncMe/paintOwner:
  // legarli prima lasciava metà app senza gestori
  try { bind(); } catch (e) { window.__bindErr = String((e && e.message) || e); console.warn("bind", e); }
  initConsent();
  $("#version").textContent = "v" + VERSION;
  paintOwner();
  paintFav();
  // tutto quello che non dipende dal resto parte insieme: la prima schermata arriva prima
  paintCacheEventi();
  loadEvents(true);
  // su un telefono modesto prima la lista, poi categorie e zone
  if (TELEFONO_LENTO) {
    document.documentElement.classList.add("risparmio");
    dopoAvvio(() => {
      loadTaxonomy().then(() => { renderCats(); paintWeather(); }).catch(() => {});
      loadZones().then(() => paintMood()).catch(() => {});
    }, 400);
  } else {
    loadTaxonomy().then(() => { renderCats(); paintWeather(); }).catch(() => {});
    loadZones().then(() => paintMood()).catch(() => {});
  }
  refreshMe();
  // meteo e avvisi non servono per leggere la prima schermata
  dopoAvvio(() => bootWeather(), TELEFONO_LENTO ? 4000 : 900);
  dopoAvvio(() => startUnread(), TELEFONO_LENTO ? 5000 : 1500);
  dopoAvvio(() => startNotif(), TELEFONO_LENTO ? 6000 : 2000);
  // dice al server "sono aperta": serve a capire se l'app parte davvero
  dopoAvvio(() => api("/open", {
    method: "POST",
    body: JSON.stringify({
      device,
      mode: isStandalone() ? "app" : "browser",
      ua: navigator.userAgent,
      v: VERSION,
      // con test=1 nell'indirizzo sono io che sto provando: non finisce nei numeri
      test: new URLSearchParams(location.search).get("test") === "1" ? 1 : 0,
    }),
  }).catch(() => {}), 1600);
  // il tempo dentro l'app si conta da subito, anche se poi la si chiude
  dopoAvvio(apriSessione, 1200);
  if ("requestIdleCallback" in window) requestIdleCallback(() => registerSW());
  else setTimeout(registerSW, 800);
  // la lista si aggiorna da sola e l'app si accorge quando c'è una versione nuova
  avviaListaViva();
  dopoAvvio(() => controllaVersione(), 2200);
  dopoAvvio(() => moodDailyPrompt(), 700);
  // la Community si prepara in sottofondo: quando la apri ricordi e post sono già lì
  dopoAvvio(() => { if (localStorage.getItem("fuori.onbDone")) loadPast(); }, 1500);
  dopoAvvio(() => { if (localStorage.getItem("fuori.onbDone")) loadFeed(false, true); }, 2100);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    controllaVersione(true);
    if (view === "home" && !document.querySelector(".sheet:not([hidden])")) loadEvents(true);
  });

  // avvisi: se il telefono ha già detto sì, si attivano da soli; se sono spenti lo ricordo.
  // Ognuna di queste cose è un extra: se una fallisce l'app deve comunque partire.
  try { paintPushBar(); } catch {}
  try { ensurePush(); } catch {}
  try { askPushSoon(); } catch {}
  try { syncSaved(); } catch {}
  try { paintTwaBar(); } catch {}
  // un "?" in ogni zona, che apre la guida sulla parte giusta
  try { agganciaAiuti(); } catch {}
  // le spiegazioni dei "?" servono dalla prima schermata: le carico e poi ridisegno le idee
  // le spiegazioni servono solo quando apri un "?": si caricano senza ridisegnare la home
  loadGlossario().catch(() => {});
  const deep = new URLSearchParams(location.search).get("e");
  if (deep) openDetail(deep);
  if (new URLSearchParams(location.search).get("verify")) setTimeout(() => openVerify(), 900);
  if (new URLSearchParams(location.search).get("segnalazioni")) setTimeout(() => openStats(), 700);
  if (new URLSearchParams(location.search).get("sicurezza")) setTimeout(() => openStats(), 700);
  const rt = new URLSearchParams(location.search).get("reset");
  if (rt) openReset(rt);
  else if (!person && !deep && !localStorage.getItem("fuori.onbDone"))
    setTimeout(async () => {
      await loadGlossario();
      await loadTaxonomy();
      startQuick();
    }, 600);

  // aggiornare la pagina non ti riporta alla home: riapro la schermata e i pannelli di prima
  const q = new URLSearchParams(location.search);
  if (!deep && !q.get("verify") && !q.get("reset") && (person || localStorage.getItem("fuori.onbDone"))) {
    if (statoUI.s.length) setTimeout(() => riprendiDoveEri(), 800);
  }

  // la prima volta che apri l'app installata: chiediamo i tre permessi, poi basta
  if (!localStorage.getItem("fuori.permsAsked") && (isInstalled() || location.search.includes("perms"))) {
    setTimeout(() => {
      if ($(".sheet:not([hidden])")) return;
      localStorage.setItem("fuori.permsAsked", "1");
      openPerms();
    }, 2600);
  }
}

// se qualcosa va storto all'avvio non ti lascio con una pagina bianca
function crashMio(perche) {
  try {
    if (document.getElementById("crashBox")) return;
    const box = document.createElement("div");
    box.id = "crashBox";
    box.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:#0a0a0a;color:#fff;display:grid;place-items:center;padding:24px;text-align:center;font:16px system-ui,-apple-system,sans-serif";
    box.innerHTML =
      '<div><p style="font-size:20px;font-weight:700;margin:0 0 10px">Un attimo</p>' +
      '<p style="opacity:.72;margin:0 0 20px;line-height:1.5">Qualcosa non è partito. Tocca Ricarica: sistemo tutto da solo.</p>' +
      '<button id="crashRetry" style="background:#d7ff3e;color:#0a0a0a;border:0;border-radius:999px;padding:14px 26px;font-weight:800;font-size:16px">Ricarica</button>' +
      (perche ? '<p style="opacity:.35;margin:18px 0 0;font-size:12px">' + String(perche).slice(0, 120) + "</p>" : "") +
      "</div>";
    document.body.appendChild(box);
    box.querySelector("#crashRetry").onclick = () => {
      const pulisci = [];
      try { pulisci.push(caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n))))); } catch {}
      try {
        pulisci.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))));
      } catch {}
      Promise.all(pulisci).finally(() => location.replace(location.pathname + "?fresh=" + Date.now()));
    };
  } catch {}
}

window.addEventListener("error", (e) => {
  if (!window.__fuoriBoot) crashMio(e && e.message ? e.message : "");
});
window.addEventListener("unhandledrejection", () => {
  if (!window.__fuoriBoot) crashMio("");
});

function avvia() {
  try {
    const r = init();
    if (r && typeof r.catch === "function") r.catch((e) => crashMio(e && e.message));
  } catch (e) {
    crashMio(e && e.message);
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", avvia);
// v703: con i testi già salvati init() non ha nessuna attesa: se partisse subito
// leggerebbe variabili dei moduli successivi non ancora caricate (errore TDZ e
// metà app senza pulsanti). Un giro di orologio e il file è finito di eseguire.
else setTimeout(avvia, 0);


/* ---------- tre pagine: home, community, profilo ---------- */

let view = "home";
let feedPosts = [];
let feedNext = null;
let feedBusy = false;
let cmPostId = "";
let postData = "";

function meEmail() {
  return person && person.email ? String(person.email).toLowerCase() : "";
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return (((parts[0] || "?")[0] || "?") + ((parts[1] || "")[0] || "")).toUpperCase();
}

function agoTime(ts) {
  const d = Date.now() - Number(ts || 0);
  if (d < 60000) return t("feed.now");
  const m = Math.floor(d / 60000);
  if (m < 60) return t("feed.min", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("feed.hour", { n: h });
  const g = Math.floor(h / 24);
  if (g < 7) return t("feed.day", { n: g });
  return fmtWhen(ts);
}

function pushStep(tag) {
  try {
    history.pushState({ fuori: tag }, "");
  } catch {}
}

function paintNav() {
  document.querySelectorAll(".tab[data-view]").forEach((b) => {
    b.classList.toggle("on", b.dataset.view === view);
  });
}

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

/* ---------- community ---------- */

function normalizePost(p) {
  return {
    id: String(p.id || ""),
    name: p.name || "FUORI",
    caption: p.caption || "",
    photo: p.photo || "",
    createdAt: Number(p.createdAt || 0),
    verified: Boolean(p.verified),
    mine: Boolean(p.mine),
    likes: Number(p.likes || 0),
    comments: Number(p.comments || 0),
    liked: Boolean(p.liked),
    eventId: String(p.eventId || ""),
    eventTitle: String(p.eventTitle || ""),
  };
}

let feedCaricati = 0;
let feedInCorso = null;

async function loadFeed(more, silenzioso) {
  // la Community si apre già piena: se ho appena letto (anche zero post) non richiedo
  if (!more && feedCaricati && Date.now() - feedCaricati < 60000) return renderFeed();
  if (feedBusy) return feedInCorso;
  feedBusy = true;
  const btn = $("#feedMore");
  if (btn) btn.disabled = true;
  feedInCorso = (async () => {
    try {
      const q = new URLSearchParams({ device });
      if (meEmail()) q.set("email", meEmail());
      if (more && feedNext) q.set("before", String(feedNext));
      const r = await api("/feed?" + q.toString());
      const list = (r.posts || []).map(normalizePost);
      feedPosts = more ? feedPosts.concat(list) : list;
      feedNext = r.next || null;
      feedCaricati = Date.now();
      renderFeed();
    } catch (e) {
      if (!silenzioso) toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
    } finally {
      feedBusy = false;
      feedInCorso = null;
      if (btn) btn.disabled = false;
    }
  })();
  return feedInCorso;
}

// quando correggo il testo di un post (mio o di chiunque, se sono il padrone)
let postEditing = "";

function renderFeed() {
  const box = $("#feedList");
  const empty = $("#feedEmpty");
  const more = $("#feedMore");
  if (!box) return;
  if (!feedPosts.length) {
    box.innerHTML = "";
    if (empty) empty.hidden = false;
    if (more) more.hidden = true;
    return;
  }
  if (empty) empty.hidden = true;
  if (more) more.hidden = !feedNext;
  box.innerHTML = feedPosts
    .map(
      (p) => `
    <article class="fcard" data-post="${esc(p.id)}">
      <div class="fcard-top">
        <span class="favatar">${esc(initials(p.name))}</span>
        <div>
          <p class="fname">${esc(p.name)}${p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : ""}</p>
          <p class="ftime">${esc(agoTime(p.createdAt))}</p>
        </div>
      </div>
      ${p.eventTitle ? `<p class="ftag"><span aria-hidden="true">#</span>${esc(p.eventTitle)}</p>` : ""}
      ${p.photo ? `<img class="fphoto" src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">` : ""}
      ${postEditing === p.id
        ? `<div class="fedit"><textarea id="feditBox" rows="3" maxlength="400">${esc(p.caption || "")}</textarea>
             <div class="det-actions"><button class="btn primary sm" data-act="save" type="button">${esc(t("feed.save"))}</button>
             <button class="btn ghost sm" data-act="cancel" type="button">Annulla</button></div></div>`
        : (p.caption ? `<p class="fcap">${esc(p.caption)}</p>` : "")}
      <div class="facts">
        <button class="fact like${p.liked ? " liked" : ""}" data-act="like" type="button" aria-label="${esc(t("feed.like"))}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          <span>${p.likes}</span>
        </button>
        <button class="fact" data-act="comments" type="button">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8.4 8.4 0 0 1-8.5 8.3 9 9 0 0 1-3.3-.6L4 21l1.4-4.2A8 8 0 0 1 4 12a8.4 8.4 0 0 1 8.5-8.3A8.4 8.4 0 0 1 21 12Z"/></svg>
          <span>${p.comments}</span>
        </button>
        ${p.mine || p.padrone ? `<button class="fact del" data-act="delete" type="button">${esc(t("feed.delete"))}</button>` : ""}
        ${p.padrone ? `<button class="fact" data-act="edit" type="button">${esc(t("feed.edit"))}</button>` : ""}
      </div>
    </article>`
    )
    .join("");
}

async function toggleLikePost(id) {
  const p = feedPosts.find((x) => x.id === id);
  if (!p) return;
  try {
    const r = await api("/post/like", {
      method: "POST",
      body: JSON.stringify({ id, device, email: meEmail() }),
    });
    p.liked = Boolean(r.liked);
    p.likes = Number(r.likes || 0);
    renderFeed();
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function salvaPostCorretto(id) {
  const box = $("#feditBox");
  const caption = box ? box.value.trim() : "";
  try {
    await api("/post/edit", {
      method: "POST",
      body: JSON.stringify({ id, caption, device, email: meEmail() }),
    });
    const p = feedPosts.find((x) => x.id === id);
    if (p) p.caption = caption;
    postEditing = "";
    renderFeed();
    toast(t("prof.saved"));
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function deleteMyPost(id) {
  if (!meEmail()) return;
  try {
    await api(
      "/post?id=" + encodeURIComponent(id) + "&email=" + encodeURIComponent(meEmail()) +
        "&device=" + encodeURIComponent(device),
      { method: "DELETE" }
    );
    feedPosts = feedPosts.filter((p) => p.id !== id);
    if (postEditing === id) postEditing = "";
    renderFeed();
    toast(t("feed.deleted"));
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function loadComments() {
  const box = $("#cmList");
  if (!box || !cmPostId) return;
  try {
    const r = await api("/post/comments?id=" + encodeURIComponent(cmPostId));
    const list = r.comments || [];
    box.innerHTML = list.length
      ? list
          .map(
            (c) =>
              `<p class="cm-item"><span class="cm-who">${esc(c.name)}${c.verified ? " ✓" : ""}</span>${esc(c.text)}</p>`
          )
          .join("")
      : `<p class="muted">${esc(t("cm.none"))}</p>`;
    box.scrollTop = box.scrollHeight;
  } catch {
    box.innerHTML = `<p class="muted">${esc(t("toast.error"))}</p>`;
  }
}

function openComments(id) {
  cmPostId = id;
  const err = $("#cmError");
  if (err) err.hidden = true;
  const box = $("#cmList");
  if (box) box.innerHTML = `<p class="muted">${esc(t("cm.loading"))}</p>`;
  show("pcomments");
  loadComments();
}

async function sendComment(e) {
  if (e) e.preventDefault();
  const input = $("#cmText");
  const err = $("#cmError");
  const text = String((input && input.value) || "").trim();
  if (!text) return;
  if (!meEmail()) {
    toastErr(t("feed.needLogin"));
    return;
  }
  try {
    await api("/post/comments", {
      method: "POST",
      body: JSON.stringify({ id: cmPostId, email: meEmail(), text, device }),
    });
    if (input) input.value = "";
    if (err) err.hidden = true;
    const p = feedPosts.find((x) => x.id === cmPostId);
    if (p) p.comments += 1;
    renderFeed();
    await loadComments();
  } catch (e2) {
    if (err) {
      err.textContent = (e2 && e2.data && e2.data.error) || t("toast.error");
      err.hidden = false;
    }
  }
}

let photoTarget = "post";
function apriSceltaFoto(target) {
  photoTarget = target === "event" ? "event" : target === "past" ? "past" : "post";
  show("photoSheet");
}
function scegliOrigineFoto(daFotocamera) {
  const evento = photoTarget === "event";
  const ricordo = photoTarget === "past";
  const inp = ricordo
    ? (daFotocamera ? $("#pastPhotoCamInput") : $("#pastPhotoInput"))
    : evento
      ? (daFotocamera ? $("#evPhotoCamInput") : $("#evPhotoInput"))
      : (daFotocamera ? $("#postCamInput") : $("#postInput"));
  hide("photoSheet");
  if (inp) setTimeout(() => inp.click(), 90);
}

// pubblicare una foto già agganciata a un evento: il tag si sceglie da sé
let postPreset = null;
function openPostTag(eventId, eventTitle) {
  postPreset = eventId ? { id: String(eventId), title: String(eventTitle || "") } : null;
  openPost();
}

function openPost() {
  if (!meEmail()) {
    openRegister();
    return;
  }
  postData = "";
  $("#postPick")?.classList.remove("has-photo");
  const img = $("#postPreview");
  if (img) {
    img.hidden = true;
    img.removeAttribute("src");
  }
  const cap = $("#postCaption");
  if (cap) cap.value = "";
  const err = $("#postError");
  if (err) err.hidden = true;
  const sel = $("#postEvent");
  if (sel) sel.value = "";
  show("post");
  fillPostEvents();
}

// gli eventi a cui ho partecipato: sono gli unici che posso raccontare
async function fillPostEvents() {
  const wrap = $("#postEventWrap"), sel = $("#postEvent");
  if (!wrap || !sel) return;
  sel.innerHTML = `<option value="">${esc(t("post.eventNone"))}</option>`;
  wrap.hidden = true;
  try {
    const r = await api("/my-events?device=" + encodeURIComponent(device));
    const list = (r.events || []).filter((e) => e && e.title);
    // l'evento da cui sono partito c'è anche se non è tra i miei (un ricordo, per esempio)
    if (postPreset && postPreset.id && !list.some((e) => String(e.id) === postPreset.id)) {
      list.unshift({ id: postPreset.id, title: postPreset.title || t("post.eventLabel") });
    }
    if (!list.length) return;
    sel.innerHTML += list
      .map((e) => `<option value="${esc(e.id)}">${esc(String(e.title).slice(0, 70))}</option>`)
      .join("");
    if (postPreset && postPreset.id) sel.value = postPreset.id;
    wrap.hidden = false;
  } catch {}
}

async function pickPostPhoto(file) {
  const img = $("#postPreview");
  const err = $("#postError");
  try {
    postData = await shrink(file, 1200, 0.86);
    if (img) {
      img.src = postData;
      img.hidden = false;
      $("#postPick")?.classList.add("has-photo");
    }
    if (err) err.hidden = true;
  } catch {
    if (img) img.hidden = true;
  }
}

async function sendPost() {
  const btn = $("#postSend");
  const err = $("#postError");
  if (!meEmail()) {
    hide("post");
    openRegister();
    return;
  }
  if (!postData) {
    if (err) {
      err.textContent = t("post.needPhoto");
      err.hidden = false;
    }
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = t("post.sending");
  }
  try {
    await api("/post", {
      method: "POST",
      body: JSON.stringify({
        email: meEmail(),
        data: postData,
        caption: ($("#postCaption") && $("#postCaption").value) || "",
        eventId: ($("#postEvent") && $("#postEvent").value) || "",
        device,
      }),
    });
    hide("post");
    postData = "";
    postPreset = null;
    feedNext = null;
    feedCaricati = 0;
    await loadFeed(false);
    setView("feed", false);
    toast(t("post.done"));
  } catch (e) {
    if (err) {
      err.textContent = (e && e.data && e.data.error) || t("toast.error");
      err.hidden = false;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = t("post.send");
    }
  }
}

function wireNav() {
  paintNav();
  document.querySelectorAll(".tab[data-view]").forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.view;
      if (v === "profile") {
        openProfile();
        return;
      }
      setView(v, true);
    };
  });
  const nb = $("#newPostBtn");
  if (nb) nb.onclick = openPost;
  const fm = $("#feedMore");
  if (fm) fm.onclick = () => loadFeed(true);
  const galInput = $("#postInput"), camInput = $("#postCamInput");
  for (const inp of [galInput, camInput]) {
    if (!inp) continue;
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      inp.value = "";
      if (f) pickPostPhoto(f);
    };
  }
  const pwaBtn = $("#installPwa"), apkBtn = $("#installApk");
  if (pwaBtn) {
    pwaBtn.onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const res = await deferredPrompt.userChoice;
        if (res.outcome === "accepted") toast(t("install.done"));
        deferredPrompt = null;
        hide("install");
        return;
      }
      if (pwaBtn.dataset.modo === "copia") { copiaLink(); return; }
      // se Chrome non ci dà il permesso di installare da qui, mostro i passi (sempre utili)
      const how = $("#installHow");
      if (how) how.innerHTML = passiInstall();
    };
  }
  if (apkBtn) apkBtn.onclick = () => downloadApk();
  const pushRetry = $("#pushHelpRetry");
  if (pushRetry) pushRetry.onclick = () => riprovaPush();

  // ferma subito la voce dell'assistente
  const aiStop = $("#aiStop");
  if (aiStop) {
    aiStop.onclick = () => {
      stopVoce();
      aiStop.hidden = true;
    };
  }

  // dentro "chi c'è": ordine e filtri
  const ordina = $("#personeOrdina");
  if (ordina) {
    ordina.onclick = (e) => {
      const b = e.target.closest("[data-o]");
      if (!b) return;
      personeOrdina = b.dataset.o;
      ordina.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      renderPeople();
    };
  }
  const filtro = $("#personeFiltro");
  if (filtro) {
    filtro.onclick = (e) => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      personeFiltro = b.dataset.f;
      filtro.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      renderPeople();
    };
  }

  const postPick = $("#postPick");
  if (postPick) postPick.onclick = () => apriSceltaFoto("post");
  const photoCam = $("#photoCam"), photoLib = $("#photoLib");
  if (photoCam) photoCam.onclick = () => scegliOrigineFoto(true);
  if (photoLib) photoLib.onclick = () => scegliOrigineFoto(false);
  const evCam = $("#evPhotoCamInput");
  if (evCam) {
    evCam.onchange = async () => {
      const f = evCam.files && evCam.files[0];
      evCam.value = "";
      if (!f) return;
      if (fotoEvento.length >= 3) return toast(t("create.photoMax"));
      await aggiungiFotoEvento(f);
    };
  }
  const pastCam = $("#pastPhotoCamInput");
  if (pastCam) {
    pastCam.onchange = async () => {
      const f = pastCam.files && pastCam.files[0];
      pastCam.value = "";
      if (!f) return;
      if (fotoRicordo.length >= 3) return toast(t("create.photoMax"));
      await aggiungiFotoRicordo(f);
    };
  }
  const ps = $("#postSend");
  if (ps) ps.onclick = sendPost;
  const cf = $("#cmForm");
  if (cf) cf.onsubmit = sendComment;
  const fl = $("#feedList");
  if (fl) {
    fl.onclick = (e) => {
      const card = e.target.closest("[data-post]");
      const act = e.target.closest("[data-act]");
      if (!card || !act) return;
      const id = card.dataset.post;
      const what = act.dataset.act;
      if (what === "like") toggleLikePost(id);
      else if (what === "comments") openComments(id);
      else if (what === "delete") deleteMyPost(id);
      else if (what === "edit") {
        postEditing = id;
        renderFeed();
        const box = $("#feditBox");
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      } else if (what === "save") salvaPostCorretto(id);
      else if (what === "cancel") { postEditing = ""; renderFeed(); }
    };
  }
  wireBack();
  // all'avvio torno dove eri: la home solo se non c'era altro
  setView(statoUI.v === "feed" ? "feed" : "home", false);
}

/* ---------- v594: l'umore che cambia davvero la home ---------- */
// se oggi ho scelto l'emozione, la lista resta filtrata anche dopo il refresh:
// è quello che ho scelto. "Mostra tutti" lo ricorda.
let onlyMood = Boolean(moodPick) && localStorage.getItem("fuori.moodOnly") !== "0";

function moodName(id) {
  const m = MOODS.find((x) => x.id === id);
  return m ? t("mood." + m.id).toLowerCase() : "";
}

// l'umore non resta un dato buttato: dice quanti eventi gli somigliano
// e ti lascia vedere solo quelli. Se non c'e' niente, lo dice chiaro.
function paintMoodSay() {
  const box = $("#moodSay");
  if (!box) return;
  if (!moodPick) { box.hidden = true; onlyMood = false; return; }
  const m = MOODS.find((x) => x.id === moodPick);
  const n = events.filter((ev) => moodFit(ev)).length;
  const em = $("#moodSayEmoji");
  const tx = $("#moodSayTxt");
  const btn = $("#moodSayBtn");
  if (em) em.textContent = m ? m.emoji : "✨";
  if (tx) {
    const etichetta = moodPick ? t("mood." + moodPick) : "";
    // il numero resta sempre attaccato alla sua parola (spazio indistruttibile):
    // cosi' non va mai a capo da solo lasciando "1" sopra e la frase sotto
    const conta = `${n}\u00A0${n === 1 ? "evento" : "eventi"}`;
    tx.textContent = n
      ? `Oggi: ${etichetta}. ${conta}\u00A0${n === 1 ? "ha" : "hanno"} a che fare con questo.`
      : `Oggi: ${etichetta}. Nessun evento adesso: puoi crearlo tu.`;
  }
  if (btn) {
    // anche con zero eventi il pulsante serve: riapre la lista intera
    btn.hidden = false;
    btn.textContent = onlyMood ? "Mostra tutti gli eventi" : "Vedi solo questi";
    btn.onclick = () => {
      onlyMood = !onlyMood;
      try { localStorage.setItem("fuori.moodOnly", onlyMood ? "1" : "0"); } catch {}
      renderList();
      paintMoodSay();
    };
  }
  box.hidden = false;
}

/* ---------- v594: la mascotte al posto della scritta AI ---------- */
const MASCOT_LINES = [
  "Dimmi cosa ti va di fare, ti trovo qualcosa vicino a te.",
  "Hai voglia di uscire? Ti mostro gli eventi di oggi.",
  "C'è qualcosa che fa per te, vicino a te, vuoi che te lo mostri?",
  "Cerchi compagnia per stasera? Posso cercarti qualcosa.",
  "Dimmi che tipo di giornata vuoi, ti propongo io qualcosa.",
  "Vuoi provare qualcosa di nuovo o rimettere qualcosa che ti piaceva?",
];

function mascotteOra() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Buongiorno, oggi che tipo di giornata vuoi?";
  if (h >= 12 && h < 18) return "Buon pomeriggio, ti va di fare qualcosa oggi?";
  if (h >= 18 && h < 23) return "Stasera hai voglia di uscire o di stare tranquillo?";
  return "Ancora sveglio, domani ti va di fare qualcosa?";
}

let mascotTimer = 0;
let mascotChiusaOra = false;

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

/* ---------- v639: pioggia di caratteri dietro le due pillole ---------- */
function pioggiaPillole() {
  const cv = document.getElementById("pillsRain");
  const fila = document.querySelector(".pills-hero");
  const hero = cv && cv.parentElement;
  if (!cv || !fila || !hero || !cv.getContext) return;
  let calmo = false;
  try { calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch {}
  const rete = navigator.connection && /(^|-)2g$/.test(navigator.connection.effectiveType || "");
  if (calmo || rete) { cv.hidden = true; return; }
  const ctx = cv.getContext("2d");
  if (!ctx) { cv.hidden = true; return; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const CAR = "0123456789ABCDEF<>/[]{}*+=#%$01";
  const px = 18;
  const py = 26;
  let W = 0;
  let H = 0;
  let passo = 17;
  let colonne = [];
  let vivo = false;
  let timer = 0;

  function misura() {
    const hr = hero.getBoundingClientRect();
    const fr = fila.getBoundingClientRect();
    if (!fr.width || !fr.height) return;
    W = Math.round(fr.width + px * 2);
    H = Math.round(fr.height + py * 2);
    passo = W < 380 ? 14 : 17;
    cv.style.left = Math.round(fr.left - hr.left - px) + "px";
    cv.style.top = Math.round(fr.top - hr.top - py) + "px";
    cv.style.width = W + "px";
    cv.style.height = H + "px";
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const n = Math.max(1, Math.ceil(W / passo));
    colonne = [];
    for (let i = 0; i < n; i++) {
      colonne.push({ x: i * passo + 3, y: Math.random() * -H * 1.4, v: 0.6 + Math.random() * 1.7 });
    }
    vivo = true;
  }

  function disegna() {
    if (!vivo) return;
    // spento quando la home non si vede: niente lavoro inutile
    if (document.hidden || hero.offsetParent === null) return;
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,.17)";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.font = "600 " + (passo - 4) + "px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
    ctx.textBaseline = "top";
    const meta = W / 2;
    for (const c of colonne) {
      const d = Math.abs(c.x - meta) / Math.max(1, meta);
      const alfa = 0.08 + 0.7 * d;
      ctx.fillStyle = c.x < meta ? "rgba(215,255,62," + alfa + ")" : "rgba(176,224,128," + alfa + ")";
      ctx.fillText(CAR[Math.floor(Math.random() * CAR.length)], c.x, c.y);
      c.y += c.v;
      if (c.y > H + 20) {
        c.y = -20 - Math.random() * H * 0.5;
        c.v = 0.6 + Math.random() * 1.7;
      }
    }
  }

  misura();
  if (!vivo) return;
  window.addEventListener("resize", misura);
  window.addEventListener("orientationchange", misura);
  setTimeout(misura, 900);
  timer = setInterval(disegna, 85);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clearInterval(timer); timer = 0; } else if (!timer) timer = setInterval(disegna, 85);
  });
}

/* ---------- v594: sicurezza, tentativi di reset sotto gli occhi del padrone ---------- */
async function loadSecurity() {
  const box = $("#statsSecurity");
  if (!box) return;
  try {
    const d = await api(`/owner/alerts?device=${encodeURIComponent(device)}&t=${Date.now()}`);
    const list = d.alerts || [];
    if (!list.length) {
      box.innerHTML = `<h3 class="stat-block-t">Sicurezza</h3><p class="muted">Nessun tentativo strano: il tuo profilo si apre solo dal tuo telefono.</p>`;
      return;
    }
    box.innerHTML = `<h3 class="stat-block-t">Sicurezza</h3>
      <p class="muted">Tentativi di entrare nel tuo account da altri telefoni. Restano qui finché non li guardi tu.</p>
      ${list
        .map((a) => {
          const quando = new Date(Number(a.at) || Date.now()).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
          // i tentativi appena arrivati restano 30 secondi "in valutazione":
          // il tempo di capire se è la persona giusta o no, poi l'esito
          const eta = Date.now() - (Number(a.at) || 0);
          const resto = Math.ceil((30000 - eta) / 1000);
          const inValutazione = eta >= 0 && eta < 30000;
          const esito = inValutazione
            ? `<span class="sa-wait">valuto… ${resto}s</span>`
            : a.esito === "bloccato"
              ? `<span class="sa-done">bloccato</span>`
              : a.esito === "mio"
                ? `<span class="sa-done">eri tu</span>`
                : `<span class="sa-wait">lo decidi tu</span>`;
          return `<div class="sec-alert"><b>${esc(a.che || "Tentativo")}</b> · ${esito}
            <span class="sa-time">${esc(quando)}${a.dove ? " · " + esc(a.dove) : ""}${a.nota ? " · " + esc(a.nota) : ""}</span></div>`;
        })
        .join("")}`;
    // finché c'è un tentativo in valutazione, il riquadro si aggiorna da solo
    if (list.some((a) => Date.now() - (Number(a.at) || 0) < 30000) && !$("#stats").hidden) {
      clearTimeout(window.__secT);
      window.__secT = setTimeout(() => { if (!$("#stats").hidden) loadSecurity(); }, 1500);
    }
  } catch {
    box.innerHTML = "";
  }
}

/* ---------- v594: la mappa dice dove sei davvero e quanto e' larga ---------- */
let mapPlace = "";
let mapScopeKey = "";
let mapPaese = "";
let mapPaeseCode = "";
let mapConteggi = {};
let mapMondo = 0;

/* tema mappa: di giorno luminosa chiara, di notte scura.
   Notte dalle 18 in inverno, dalle 20 in estate (ora legale EU). */
function eNotte() {
  const now = new Date();
  const h = now.getHours();
  // ora legale: ultima domenica di marzo -> ultima domenica di ottobre
  const mk = (m, d) => new Date(now.getFullYear(), m, d).getTime();
  const dom = (m) => { const d = new Date(now.getFullYear(), m + 1, 0); return d.getDate() - ((d.getDay() + 1) % 7); };
  const estate = now.getTime() >= mk(2, dom(2)) && now.getTime() < mk(9, dom(9));
  const da = estate ? 20 : 18;
  return h >= da || h < 6;
}
let mapTiles = null;
function aggiornaTemaMappa() {
  if (!lmap || !window.L) return;
  const notte = eNotte();
  if (mapTiles) { try { lmap.removeLayer(mapTiles); } catch {} }
  lmap.getContainer().classList.toggle("map-night", notte);
  mapTiles = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(lmap);
}

async function paintMapScope() {
  const el = $("#mapScope");
  if (!el) return;
  // il paese esatto (frazione compresa): lo chiede il server una volta per punto
  if (myPos) {
    const key = myPos.lat.toFixed(3) + "," + myPos.lng.toFixed(3);
    if (key !== mapScopeKey) {
      mapScopeKey = key;
      try {
        const d = await api(`/where?lat=${myPos.lat}&lng=${myPos.lng}`);
        mapPlace = String(d.label || d.town || "").trim();
        mapPaese = String(d.paese || "").trim();
        mapPaeseCode = String(d.paeseCode || "").toLowerCase();
        mapConteggi = d.perPaese || {};
        mapMondo = Number(d.mondo) || 0;
      } catch {}
    }
  }
  const r = radiusKm || 300;
  const dentro = (e) => {
    if (!myPos || !Number.isFinite(e.lat)) return false;
    const d = distKm(myPos, e);
    return d !== null && d <= r;
  };
  const vicini = mapTuttiEv.filter(dentro).length;
  const tot = mapTuttiEv.length;
  const nelPaese = Object.keys(mapConteggi || {}).length ? (mapConteggi[mapPaeseCode] || 0) : tot;
  const nelMondo = mapMondo || tot;
  const parti = [];
  if (mapPlace) parti.push(`Sei a ${mapPlace}${myPosAcc ? ` (±${Math.round(myPosAcc)} m)` : ""}`);
  else if (myPos) parti.push("Sei qui");
  if (myPos) {
    parti.push(`${vicini} ${vicini === 1 ? "evento" : "eventi"} entro ${r} km`);
    // per paese e per mondo: niente "3 in tutto" che non dice niente
    parti.push(nelPaese ? `in ${mapPaese || "questo paese"}: ${nelPaese}` : `in ${mapPaese || "questo paese"}: nessun evento`);
    parti.push(`nel mondo: ${nelMondo}`);
  } else {
    parti.push(`${tot} ${tot === 1 ? "evento" : "eventi"} sulla mappa`);
    parti.push("attiva la posizione per vedere cosa c'è intorno a te");
  }
  el.textContent = parti.join(" · ");
}

/* ---------- v601: avvisi in-app (quelli che arrivano mentre guardi) ---------- */
// il server li tiene gia' pronti (/appnotif): qui li chiedo, li conto sulla
// campanella e li mostro appena arrivano. Senza questo giro, dentro l'app
// non arrivava niente.
let notifItems = [];
let notifSeen = new Set();
let notifTimer = null;
let ianUrl = "/";

function notifIcon(n) {
  const s = String(n.id || "");
  if (s.startsWith("mt:")) return "💛";
  if (s.startsWith("msg:")) return "💬";
  if (s.startsWith("m:")) return "🕐";
  if (s.startsWith("e:")) return "🔔";
  return "✨";
}

function paintBell() {
  const c = $("#bellCount");
  if (!c) return;
  const n = notifItems.filter((x) => !notifSeen.has(x.id)).length + Object.values(unread || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  c.hidden = !n;
  c.textContent = n > 9 ? "9+" : String(n);
}

function mostraInApp(titolo, corpo, url) {
  const box = $("#inAppNotif");
  if (!box) return;
  const t = $("#ianTitle"), b = $("#ianBody");
  if (t) t.textContent = String(titolo || "FUORI").slice(0, 80);
  if (b) b.textContent = String(corpo || "").slice(0, 140);
  ianUrl = String(url || "/");
  box.hidden = false;
  clearTimeout(window.__ianT);
  window.__ianT = setTimeout(() => { box.hidden = true; }, 9000);
}

function nascondiInApp() {
  const box = $("#inAppNotif");
  if (box) box.hidden = true;
}

async function loadNotif(annuncia) {
  try {
    const q = person && person.email ? `email=${encodeURIComponent(person.email)}&d=${encodeURIComponent(device)}` : `d=${encodeURIComponent(device)}`;
    const d = await api(`/appnotif?${q}&t=${Date.now()}`);
    const items = Array.isArray(d.items) ? d.items : [];
    const nuovi = items.filter((x) => x && x.id && !notifSeen.has(x.id));
    notifItems = items;
    if (annuncia && nuovi.length) {
      const n = nuovi[0];
      mostraInApp(n.title, n.body, "/");
      try { navigator.vibrate?.([60, 40, 60]); } catch {}
    }
    paintBell();
    paintNotifList();
  } catch {}
}

function paintNotifList() {
  const box = $("#notifList");
  if (!box || $("#notif").hidden) return;
  if (!notifItems.length) {
    box.innerHTML = `<div class="notif-empty">Niente di nuovo per ora. Quando succede qualcosa — un messaggio nel gruppo, una richiesta, un evento che sta per cominciare — lo trovi qui.</div>`;
    return;
  }
  box.innerHTML = notifItems
    .map((n) => `<button class="notif-item" type="button" data-notif="${esc(n.id)}"><span class="ni-ico" aria-hidden="true">${notifIcon(n)}</span><span class="ni-t"><b>${esc(n.title || "FUORI")}</b><span>${esc(n.body || "")}</span></span></button>`)
    .join("");
  box.querySelectorAll("[data-notif]").forEach((b) => {
    b.onclick = () => {
      notifSeen.add(b.dataset.notif);
      paintBell();
      hide("notif");
    };
  });
}

function openNotif() {
  notifItems.forEach((x) => notifSeen.add(x.id));
  paintBell();
  paintNotifList();
  show("notif");
  loadNotif(false);
}

function startNotif() {
  loadNotif(true);
  clearInterval(notifTimer);
  notifTimer = setInterval(() => {
    if (document.hidden || navigator.onLine === false) return;
    loadNotif(true);
  }, 25000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadNotif(true);
  });
  // la push che arriva mentre l'app e' aperta: il service worker me la passa qui
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      const m = e.data || {};
      if (m.type === "fuori-push") {
        mostraInApp(m.title, m.body, m.url || "/");
        loadNotif(false);
      }
    });
  }
  const bell = $("#bellBtn");
  if (bell) bell.onclick = openNotif;
  const ianX = $("#ianClose");
  if (ianX) ianX.onclick = nascondiInApp;
  const ianO = $("#ianOpen");
  if (ianO) ianO.onclick = () => { nascondiInApp(); try { location.href = ianUrl || "/"; } catch {} };
}
/* ---------- v686: filtri degli eventi ---------- */
// Un solo posto per i filtri: quando, luogo, data, partecipanti, prezzo.
// La lista, i numeri della barra e le scorciatoie leggono tutti da qui.
const FILTRI_KEY = "fuori.filtri";
const FILTRI_BASE = { quando: "", luogo: "", data: "prossimi", cap: "", prezzo: "", giorno: "" };
let F = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(FILTRI_KEY) || "null");
    return v && typeof v === "object" ? { ...FILTRI_BASE, ...v } : { ...FILTRI_BASE };
  } catch { return { ...FILTRI_BASE }; }
})();
let FT = { ...F }; // copia che si modifica dentro il pannello

function salvaFiltri() {
  try { localStorage.setItem(FILTRI_KEY, JSON.stringify(F)); } catch {}
}

function giornoLocale(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function inizioGiorno(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}
function fineGiorno(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x.getTime();
}
// il fine settimana che arriva: se oggi è sabato o domenica, è questo
function weekendRange(prossimo) {
  const oggi = new Date();
  const g = oggi.getDay(); // 0 domenica, 6 sabato
  const sab = new Date(oggi);
  const salta = g === 0 ? 6 : g === 6 ? 0 : 6 - g;
  sab.setDate(oggi.getDate() + salta + (prossimo ? 7 : 0));
  const dom = new Date(sab);
  dom.setDate(sab.getDate() + 1);
  return [inizioGiorno(sab), fineGiorno(dom)];
}

function passaData(ev) {
  const data = String(F.data || "prossimi");
  if (!data || data === "prossimi") return true;
  const start = Number(ev.startsAt) || 0;
  const end = Math.max(start, Number(ev.endsAt) || start);
  const now = Date.now();
  let a = 0, b = 0;
  if (data === "imminente") { a = now; b = now + 24 * 3600e3; }
  else if (data === "oggi") { a = inizioGiorno(now); b = fineGiorno(now); }
  else if (data === "domani") {
    const d = new Date(now); d.setDate(d.getDate() + 1);
    a = inizioGiorno(d); b = fineGiorno(d);
  } else if (data === "weekend") { [a, b] = weekendRange(false); }
  else if (data === "proxweekend") { [a, b] = weekendRange(true); }
  else if (data === "settimana") { a = now; b = now + 7 * 864e5; }
  else if (data === "giorno") {
    if (!F.giorno) return true;
    const d = new Date(F.giorno + "T12:00:00");
    if (!Number.isFinite(d.getTime())) return true;
    a = inizioGiorno(d); b = fineGiorno(d);
  } else return true;
  // gli eventi lunghi valgono se toccano il periodo scelto
  return start <= b && end >= a;
}

function passaFiltri(ev) {
  if (!ev) return true;
  if (!passaData(ev)) return false;
  // momento della giornata: l'ora del prossimo appuntamento
  if (F.quando) {
    const t = prossimaVolta(ev) || Number(ev.startsAt) || 0;
    const h = new Date(t).getHours();
    if (F.quando === "mattina" && !(h >= 5 && h < 12)) return false;
    if (F.quando === "pomeriggio" && !(h >= 12 && h < 18)) return false;
    if (F.quando === "sera" && !(h >= 18 && h < 23)) return false;
    if (F.quando === "notte" && !(h >= 23 || h < 5)) return false;
  }
  if (F.luogo === "online" && !ev.online) return false;
  if (F.luogo === "persona" && ev.online) return false;
  if (F.cap) {
    const n = Number(ev.capacity) || 0;
    if (F.cap === "1-9" && !(n >= 1 && n <= 9)) return false;
    if (F.cap === "10-20" && !(n >= 10 && n <= 20)) return false;
    if (F.cap === "20-50" && !(n > 20 && n <= 50)) return false;
    if (F.cap === "50-100" && !(n > 50 && n <= 100)) return false;
    if (F.cap === "100+" && !(n > 100)) return false;
  }
  if (F.prezzo) {
    const prezzo = String(ev.price || "gratis");
    if (F.prezzo === "gratis" && prezzo !== "gratis") return false;
    if (F.prezzo !== "gratis" && prezzo !== F.prezzo) return false;
  }
  return true;
}

function contaFiltri(f = F) {
  let n = 0;
  if (f.quando) n++;
  if (f.luogo) n++;
  if (f.data && f.data !== "prossimi") n++;
  if (f.cap) n++;
  if (f.prezzo) n++;
  if (radiusKm > 0) n++;
  return n;
}

const CHIP_NOME = {
  quando: { mattina: "Mattina", pomeriggio: "Pomeriggio", sera: "Sera", notte: "Notte" },
  luogo: { online: "Online", persona: "Di persona" },
  data: {
    imminente: "Inizio imminente", oggi: "Oggi", domani: "Domani", weekend: "Fine settimana",
    settimana: "Prossima settimana", proxweekend: "Prossimo fine settimana", giorno: "Giorno scelto",
  },
  cap: { "1-9": "1-9 posti", "10-20": "10-20 posti", "20-50": "20-50 posti", "50-100": "50-100 posti", "100+": "100+ posti" },
  prezzo: { gratis: "Gratis", pagamento: "A pagamento", offerta: "Offerta libera", consumo: "Consumo obbligatorio", arci: "Tessera ARCI" },
};

function paintSheetFiltri() {
  document.querySelectorAll("#filtri [data-fg]").forEach((box) => {
    const g = box.dataset.fg;
    box.querySelectorAll("[data-fv]").forEach((b) => b.classList.toggle("on", (FT[g] || "") === b.dataset.fv));
  });
  const wrap = $("#fDateWrap");
  if (wrap) wrap.hidden = FT.data !== "giorno";
  const inp = $("#fDate");
  if (inp) inp.value = FT.giorno || giornoLocale(new Date());
  const dist = $("#fDist");
  if (dist) dist.value = String(radiusKm || 0);
  const et = $("#fDistVal");
  if (et) et.textContent = radiusKm > 0 ? `Fino a ${radiusKm} km` : "Tutta la zona";
}

function paintFiltri() {
  const n = contaFiltri();
  const b = $("#filterCount");
  if (b) { b.textContent = String(n); b.hidden = !n; }
  const qd = $("#quickDates");
  if (qd) qd.querySelectorAll("[data-qd]").forEach((x) => x.classList.toggle("on", (F.data || "prossimi") === x.dataset.qd));
  const box = $("#filtriBarra");
  if (!box) return;
  const pezzi = [];
  for (const g of ["quando", "luogo", "data", "cap", "prezzo"]) {
    if (F[g] && F[g] !== "prossimi") {
      const nome = (CHIP_NOME[g] && CHIP_NOME[g][F[g]]) || F[g];
      pezzi.push(`<button class="fb-chip" type="button" data-togli="${g}">${esc(nome)} <i>×</i></button>`);
    }
  }
  if (radiusKm > 0) pezzi.push(`<button class="fb-chip" type="button" data-togli="distanza">Fino a ${radiusKm} km <i>×</i></button>`);
  box.hidden = !pezzi.length;
  box.innerHTML = pezzi.length
    ? `<span class="fb-lbl">Filtri</span>${pezzi.join("")}<button class="fb-clear" type="button" id="fbClear">Cancella</button>`
    : "";
  const clear = $("#fbClear");
  if (clear) clear.onclick = () => { azzeraFiltri(); };
  box.querySelectorAll("[data-togli]").forEach((x) => {
    x.onclick = () => {
      const g = x.dataset.togli;
      if (g === "distanza") {
        F = { ...F };
        radiusKm = 0;
        try { localStorage.setItem("fuori.radius", "0"); } catch {}
        const rr = $("#radiusRange"); if (rr) rr.value = "0";
        if (typeof updateRadiusLabel === "function") updateRadiusLabel();
      } else {
        F = { ...F, [g]: g === "data" ? "prossimi" : "" };
        if (g === "data") F.giorno = "";
        salvaFiltri();
      }
      renderList();
      paintFiltri();
    };
  });
}

function apriFiltri() {
  FT = { ...F };
  paintSheetFiltri();
  show("filtri");
}

function azzeraFiltri() {
  F = { ...FILTRI_BASE };
  FT = { ...FILTRI_BASE };
  salvaFiltri();
  paintSheetFiltri();
  paintFiltri();
  renderList();
}

function applicaFiltri() {
  F = { ...FT };
  if (F.data === "giorno" && !F.giorno) F.giorno = giornoLocale(new Date());
  salvaFiltri();
  hide("filtri");
  // un filtro nuovo toglie la categoria scelta: si vedono tutti gli eventi che passano
  if (cat || actFilter || onlySaved || onlyMood) {
    cat = "";
    actFilter = "";
    onlySaved = false;
    onlyMood = false;
    try { localStorage.setItem("fuori.moodOnly", "0"); } catch {}
    renderCats();
    loadEvents(true).catch(() => {});
  }
  const desiderato = Number($("#fDist")?.value) || 0;
  const cambiaRaggio = desiderato !== radiusKm;
  if (cambiaRaggio) {
    const rr = $("#radiusRange");
    if (rr) rr.value = String(desiderato);
    applyRadius().catch(() => {});
  }
  renderList();
  paintFiltri();
  const box = document.querySelector(".events-wrap");
  if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
}

function impostaFiltri() {
  const btn = $("#filterBtn");
  if (btn) btn.onclick = apriFiltri;
  const qd = $("#quickDates");
  if (qd) {
    qd.querySelectorAll("[data-qd]").forEach((b) => {
      b.onclick = () => {
        F = { ...F, data: b.dataset.qd || "prossimi", giorno: "" };
        salvaFiltri();
        renderList();
        paintFiltri();
      };
    });
  }
  document.querySelectorAll("#filtri [data-fg]").forEach((box) => {
    const g = box.dataset.fg;
    box.querySelectorAll("[data-fv]").forEach((b) => {
      b.onclick = () => {
        FT = { ...FT, [g]: b.dataset.fv };
        if (g === "data" && b.dataset.fv !== "giorno") FT.giorno = "";
        paintSheetFiltri();
      };
    });
  });
  const date = $("#fDate");
  if (date) date.onchange = () => { FT = { ...FT, data: "giorno", giorno: date.value || "" }; paintSheetFiltri(); };
  const dist = $("#fDist");
  if (dist) {
    dist.oninput = () => {
      const et = $("#fDistVal");
      if (et) et.textContent = Number(dist.value) > 0 ? `Fino a ${dist.value} km` : "Tutta la zona";
    };
  }
  const reset = $("#fReset");
  if (reset) reset.onclick = () => {
    FT = { ...FILTRI_BASE };
    dist && (dist.value = "0");
    paintSheetFiltri();
  };
  const apply = $("#fApply");
  if (apply) apply.onclick = applicaFiltri;
  paintFiltri();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", impostaFiltri);
else impostaFiltri();
/* ---------- v687: incontri tra persone e club ---------- */
// Incontri: persone scelte per interessi e distanza. Il ciao è reciproco solo
// quando tutte e due dicono sì. Dopo il match si sceglie insieme cosa fare,
// e da lì nasce un evento. Il club dà punti, livelli e missioni del giorno.
const MEET_IDEE = [
  { id: "aperitivo", t: "Aperitivo", e: "🍹", cat: "serate", act: "Aperitivo" },
  { id: "passeggiata", t: "Passeggiata", e: "🌿", cat: "natura", act: "Passeggiata" },
  { id: "cinema", t: "Cinema", e: "🎬", cat: "cinema", act: "Cinema" },
  { id: "sport", t: "Sport insieme", e: "🏃", cat: "sport", act: "Sport" },
  { id: "musica", t: "Musica dal vivo", e: "🎵", cat: "musica", act: "Musica dal vivo" },
  { id: "cucinare", t: "Cucinare", e: "🍝", cat: "creativita", act: "Cucinare" },
  { id: "giochi", t: "Giochi da tavolo", e: "🎲", cat: "giochi", act: "Giochi da tavolo" },
  { id: "gita", t: "Gita fuori porta", e: "🚗", cat: "viaggi", act: "Gita" },
];
const MEET_KM_KEY = "fuori.meetKm";
const MEET_INT_KEY = "fuori.meetInt";
const meet = {
  persone: [],
  scelto: 0,
  km: Number(localStorage.getItem(MEET_KM_KEY) || 0) || 0,
  interessi: (() => { try { const v = JSON.parse(localStorage.getItem(MEET_INT_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } })(),
  // chi cerco e che età: si ricordano come la distanza
  sex: "",
  etaMin: 18,
  etaMax: 99,
  miei: [],
  match: 0,
  interessati: 0,
  loaded: false,
  chat: { target: "", timer: null, last: 0, person: null },
  corrente: null,
  fotoIdx: 0,
  scartati: 0,
  chats: null,
};

// i segni zodiacali: si mostrano accanto all'età, come su un profilo vero
const MEET_SEGNI = {
  ariete: "Ariete ♈", toro: "Toro ♉", gemelli: "Gemelli ♊", cancro: "Cancro ♋",
  leone: "Leone ♌", vergine: "Vergine ♍", bilancia: "Bilancia ♎", scorpione: "Scorpione ♏",
  sagittario: "Sagittario ♐", capricorno: "Capricorno ♑", acquario: "Acquario ♒", pesci: "Pesci ♓",
};

// tutte le foto di una persona: prima quella del profilo, poi quelle della community
function meetFotoList(p) {
  const out = [];
  if (p && p.photo) out.push(p.photo);
  for (const u of (p && p.photos) || []) if (u && !out.includes(u)) out.push(u);
  return out;
}

// v708: il pallino di Incontri conta solo i match nuovi, non quelli già visti
const MEET_VISTI_KEY = "fuori.meetMatchVisti";
function meetVisti() {
  try {
    const v = JSON.parse(localStorage.getItem(MEET_VISTI_KEY) || "[]");
    return new Set(Array.isArray(v) ? v.map(String) : []);
  } catch { return new Set(); }
}
function meetSegnaVisti(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const s = meetVisti();
  for (const id of ids) if (id) s.add(String(id));
  try { localStorage.setItem(MEET_VISTI_KEY, JSON.stringify([...s].slice(-200))); } catch {}
}
function meetAggiornaBadge(n) {
  const k = Math.max(0, Number(n) || 0);
  const eb = $("#meetBadge");
  if (eb) { eb.textContent = String(k); eb.hidden = !k; }
  const tb = $("#matchTabBadge");
  if (tb) { tb.textContent = String(k); tb.hidden = !k; }
}
function meetBadgeDaIds(ids) {
  if (Array.isArray(ids)) meet.matchIds = ids.map(String);
  const tutti = meet.matchIds || [];
  const aperto = $("#meet") && !$("#meet").hidden;
  if (aperto) {
    meetSegnaVisti(tutti);
    meetAggiornaBadge(0);
    return;
  }
  const visti = meetVisti();
  meetAggiornaBadge(tutti.filter((id) => id && !visti.has(String(id))).length);
}

// cambia foto nella card: -1 indietro, +1 avanti
function meetFoto(d) {
  const p = meet.corrente;
  if (!p) return;
  const foto = meetFotoList(p);
  if (foto.length < 2) return;
  const n = Math.min(foto.length - 1, Math.max(0, (meet.fotoIdx || 0) + d));
  if (n === meet.fotoIdx) return;
  meet.fotoIdx = n;
  const box = $("#mcFotos");
  if (box) box.querySelectorAll(".mc-foto").forEach((img, k) => img.classList.toggle("on", k === n));
  document.querySelectorAll("#meetCard .mc-dots i").forEach((dot, k) => dot.classList.toggle("on", k === n));
  const zl = document.querySelector("#meetCard .mc-zl");
  const zr = document.querySelector("#meetCard .mc-zr");
  if (zl) zl.classList.toggle("off", n <= 0);
  if (zr) zr.classList.toggle("off", n >= foto.length - 1);
}

function meetSave() {
  try {
    localStorage.setItem(MEET_KM_KEY, String(meet.km));
    localStorage.setItem(MEET_INT_KEY, JSON.stringify(meet.interessi));
  } catch {}
}

function meetAvatar(p, tag = "span") {
  const inside = p && p.photo
    ? `<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">`
    : esc(((p && p.name) || "?").slice(0, 1).toUpperCase());
  return `<${tag} class="avatar meet-ava">${inside}</${tag}>`;
}

function meetDove(p) {
  const pezzi = [];
  if (p.city) pezzi.push(p.city);
  if (p.km !== null && p.km !== undefined) pezzi.push(p.km <= 1 ? "a meno di 1 km" : `a ${p.km} km`);
  return pezzi.join(" · ");
}

function meetChipsInteressi() {
  const box = $("#meetInt");
  if (!box) return;
  const tutti = [...new Set([...(meet.miei || []), ...meet.interessi])].slice(0, 12);
  box.innerHTML =
    `<button type="button" class="${meet.interessi.length ? "" : "on"}" data-mi="">Tutti</button>` +
    tutti.map((x) => `<button type="button" class="${meet.interessi.includes(x) ? "on" : ""}" data-mi="${esc(x)}">${esc(x)}</button>`).join("");
  box.querySelectorAll("[data-mi]").forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.mi;
      if (!v) meet.interessi = [];
      else if (meet.interessi.includes(v)) meet.interessi = meet.interessi.filter((x) => x !== v);
      else if (meet.interessi.length < 3) meet.interessi = meet.interessi.concat(v);
      else return toast("Scegli fino a 3 interessi: così i match sono più veri.");
      meetSave();
      meetChipsInteressi();
      meetLoad();
    };
  });
}

function meetPaintKm() {
  document.querySelectorAll("#meetKm [data-km]").forEach((b) => b.classList.toggle("on", Number(b.dataset.km) === meet.km));
}

async function meetLoad() {
  const deck = $("#meetDeck");
  if (!deck) return;
  deck.innerHTML = `<div class="meet-loading"><span></span><p>Cerco le persone giuste…</p></div>`;
  const pos = (typeof myPos !== "undefined" && myPos) || (typeof lastPos === "function" ? lastPos() : null);
  const qs = new URLSearchParams({ device });
  if (pos) { qs.set("lat", pos.lat); qs.set("lng", pos.lng); }
  if (meet.km) qs.set("km", String(meet.km));
  if (meet.sex === "f" || meet.sex === "m") qs.set("sex", meet.sex);
  if (meet.etaMin > 18) qs.set("eta_min", String(meet.etaMin));
  if (meet.etaMax < 99) qs.set("eta_max", String(meet.etaMax));
  if (meet.interessi.length) qs.set("interests", meet.interessi.join("|"));
  try {
    const d = await api("/meet/list?" + qs.toString());
    meet.persone = d.persone || [];
    meet.miei = d.interessi || [];
    meet.match = Number(d.match) || 0;
    meet.matchIds = Array.isArray(d.matchIds) ? d.matchIds.map(String) : meet.matchIds || [];
    meet.interessati = Number(d.interessati) || 0;
    meet.scelto = 0;
    meet.fotoIdx = 0;
    meet.scartati = Number(d.scartati) || 0;
    meet.loaded = true;
    meetChipsInteressi();
    meetPaintKm();
    if (typeof meetPaintBanner === "function") meetPaintBanner();
    const badge = $("#meetMatchCount");
    if (badge) badge.textContent = String(meet.match);
    meetBadgeDaIds(meet.matchIds);
    const sn = $("#meetScartatiN");
    if (sn) sn.textContent = String(meet.scartati || 0);
    const cn = $("#meetChatN");
    if (cn) cn.textContent = String((meet.chats && meet.chats.length) || meet.match || 0);
    meetPaintCard();
    const cta = $("#meetChatsBtn");
    if (pos && !localStorage.getItem("fuori.meetLocated")) {
      localStorage.setItem("fuori.meetLocated", "1");
      api("/meet/where", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng }) }).catch(() => {});
    }
  } catch (err) {
    deck.innerHTML = "";
    meetEmpty(err && err.message ? err.message : "Non riesco a caricare le persone. Riprova tra poco.");
  }
}

function meetEmpty(testo) {
  const box = $("#meetEmpty");
  const deck = $("#meetDeck");
  const az = $("#meetActions");
  if (deck) deck.innerHTML = "";
  if (az) az.hidden = true;
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `<div class="meet-empty-ico">💛</div><b>${esc(testo)}</b>
    <span>Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao. Oppure tocca Ricomincia per rivedere chi hai lasciato passare.</span>
    <button class="btn primary sm" type="button" id="meetReload">Riprova</button>`;
  const b = $("#meetReload");
  if (b) b.onclick = () => {
    meet.km = 0; meet.interessi = []; meet.sex = ""; meet.etaMin = 18; meet.etaMax = 99;
    meetSave();
    if (typeof meetSalvaFiltri === "function") meetSalvaFiltri();
    meetLoad();
  };
}

function meetPaintCard() {
  const deck = $("#meetDeck");
  const az = $("#meetActions");
  if (!deck) return;
  const empty = $("#meetEmpty");
  if (empty) empty.hidden = true;
  const p = meet.persone[meet.scelto];
  if (!p) {
    meetEmpty(meet.persone.length ? "Hai conosciuto tutti per ora" : "Nessuno nuovo con questi filtri");
    return;
  }
  meet.corrente = p;
  if (az) az.hidden = false;
  const foto = meetFotoList(p);
  if (meet.fotoIdx >= foto.length) meet.fotoIdx = 0;
  const idx = meet.fotoIdx || 0;
  const imgs = foto.length
    ? foto.map((u, k) => `<img class="mc-foto${k === idx ? " on" : ""}" src="${esc(u)}" alt="${esc(p.name || "Persona")}" loading="${k === 0 ? "eager" : "lazy"}" decoding="async">`).join("")
    : `<div class="mc-foto mc-noimg on"><span>${esc((p.name || "?").slice(0, 1).toUpperCase())}</span></div>`;
  const dots = foto.length > 1
    ? `<div class="mc-dots" aria-hidden="true">${foto.map((_, k) => `<i class="${k === idx ? "on" : ""}"></i>`).join("")}</div>`
    : "";
  const comuni = (p.shared || []).length
    ? `<div class="mc-shared"><span>In comune</span>${p.shared.map((x) => `<b>${esc(x)}</b>`).join("")}</div>`
    : `<p class="mc-noshared">Nessun interesse in comune: a volte basta un ciao.</p>`;
  deck.innerHTML = `<article class="meet-card" id="meetCard">
    <div class="mc-fotos" id="mcFotos">${imgs}</div>
    ${dots}
    <button class="mc-zone mc-zl${idx <= 0 ? " off" : ""}" type="button" data-zona="prev" aria-label="Foto precedente"></button>
    <button class="mc-zone mc-zc" type="button" data-zona="apri" aria-label="Apri il profilo di ${esc(p.name || "questa persona")}"></button>
    <button class="mc-zone mc-zr${idx >= foto.length - 1 ? " off" : ""}" type="button" data-zona="next" aria-label="Foto successiva"></button>
    <div class="mc-veil"></div>
    ${p.verified ? `<span class="mc-ver" title="Viso verificato">✓</span>` : ""}
    <div class="mc-info">
      <h3>${esc(p.name)}${p.age ? `, ${p.age}` : ""}</h3>
      <p class="mc-dove">📍 ${esc(meetDove(p) || "Zona Catania")}${p.zodiac ? ` · ${esc(MEET_SEGNI[p.zodiac] || p.zodiac)}` : ""}</p>
      ${p.bio ? `<p class="mc-bio">${esc(p.bio)}</p>` : ""}
      ${comuni}
      ${(p.interests || []).length ? `<p class="mc-int">Gli piace: ${esc(p.interests.slice(0, 5).join(" · "))}</p>` : ""}
      <p class="mc-tap">Tocca al centro per vedere tutto · ai lati per le altre foto</p>
    </div>
  </article>`;
  // trascina la card: a sinistra passi, a destra dici ciao.
  // Un tocco senza spostamento: lato sinistro = foto prima, lato destro = foto dopo, centro = profilo.
  const card = $("#meetCard");
  if (card) {
    let x0 = null, y0 = null;
    card.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; card.classList.add("dragging"); });
    card.addEventListener("pointerup", (e) => {
      card.classList.remove("dragging");
      if (x0 === null) return;
      const dx = e.clientX - x0;
      const dy = Math.abs(e.clientY - (y0 === null ? e.clientY : y0));
      const zona = e.target.closest && e.target.closest("[data-zona]");
      x0 = null; y0 = null;
      if (dy < 90 && dx > 70) { card.dataset.drag = "1"; meetLike(); return; }
      if (dy < 90 && dx < -70) { card.dataset.drag = "1"; meetPass(); return; }
      // tocco senza spostamento: se è su una zona la gestisce il click qui sotto
      void zona;
    });
    card.addEventListener("pointercancel", () => { x0 = null; y0 = null; card.classList.remove("dragging"); });
    // un tocco secco: lato sinistro = foto prima, lato destro = foto dopo, centro = profilo
    card.addEventListener("click", (e) => {
      if (card.dataset.drag === "1") { card.dataset.drag = ""; return; }
      const zona = e.target.closest && e.target.closest("[data-zona]");
      if (!zona) return;
      const z = zona.dataset.zona;
      if (z === "prev") meetFoto(-1);
      else if (z === "next") meetFoto(1);
      else if (z === "apri") apriMeetPerson(p);
    });
  }
}

function meetNext() {
  meet.scelto++;
  meet.fotoIdx = 0;
  meetPaintCard();
}

async function meetLike() {
  const p = meet.corrente;
  if (!p) return;
  const card = $("#meetCard");
  if (card) card.classList.add("fly-right");
  try {
    const d = await api("/meet/like", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
    meetNext();
    if (d && d.match) {
      meet.match++;
      const c = $("#meetMatchCount");
      if (c) c.textContent = String(meet.match);
      // il match è appena comparso: l'hai visto, quindi non deve restare come "nuovo"
      meet.matchIds = [...new Set([...(meet.matchIds || []), String(p.id)])];
      meetSegnaVisti([p.id]);
      meetAggiornaBadge(0);
      meetWin(p, { nuovo: true });
      clubLoad();
    }
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a mandare il ciao.");
  }
}

async function meetPass() {
  const p = meet.corrente;
  if (!p) return;
  const card = $("#meetCard");
  if (card) card.classList.add("fly-left");
  try {
    await api("/meet/pass", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
  } catch {}
  meet.scartati = (Number(meet.scartati) || 0) + 1;
  const sn = $("#meetScartatiN");
  if (sn) sn.textContent = String(meet.scartati);
  meetNext();
}

function meetWin(p, opt = {}) {
  const box = $("#meetWinBody");
  if (!box) return;
  const idee = opt.insieme
    ? [{ id: opt.insieme, ...(MEET_IDEE.find((x) => x.id === opt.insieme) || {}) }]
    : MEET_IDEE;
  box.innerHTML = `
    <p class="kicker">${opt.nuovo ? "È un match" : "Il vostro match"}</p>
    <h2 class="mw-title">${opt.nuovo ? "Vi siete scelti." : `Tu e ${esc(p.name)}`}</h2>
    <div class="mw-people">
      <div class="mw-hearts" aria-hidden="true">${Array.from({ length: 9 }).map((_, i) => `<i style="--i:${i}">${CUORE}</i>`).join("")}</div>
      ${meetAvatar(p)}
      <span class="mw-heart">${CUORE}</span>
      ${meetAvatar(typeof person !== "undefined" && person ? { name: person.firstName, photo: person.photo } : {})}
    </div>
    <p class="mw-sub">${opt.nuovo
      ? "Adesso scegliete cosa fare insieme. Quando scegliete la stessa cosa, l'evento è pronto da creare."
      : "Scegliete la stessa idea per organizzare qualcosa insieme. Intanto potete scrivervi."}</p>
    <p class="mw-sec">Che cosa vi va?</p>
    <div class="mw-idee">${idee.map((x) => `<button type="button" class="mw-idea" data-idea="${x.id}"><span>${x.e}</span>${esc(x.t)}</button>`).join("")}</div>
    <div id="mwStato" class="mw-stato"></div>
    <button class="btn ghost wide" type="button" id="mwProfile">Vedi profilo</button>
    <div class="mw-actions">
      <button class="btn ghost" type="button" id="mwChat">Scriviti</button>
      <button class="btn primary" type="button" id="mwCrea" hidden>Organizza insieme</button>
    </div>`;
  box.querySelectorAll("[data-idea]").forEach((b) => {
    b.onclick = () => meetChooseIdea(b.dataset.idea, p);
  });
  // v702: se una scelta c'era già, si vede subito segnata
  if (opt.mia) {
    const scelta = box.querySelector(`[data-idea="${opt.mia}"]`);
    if (scelta) scelta.classList.add("on");
  }
  const profilo = $("#mwProfile");
  if (profilo) profilo.onclick = () => { if (typeof apriMeetPerson === "function") apriMeetPerson(p); };
  const chat = $("#mwChat");
  if (chat) chat.onclick = () => meetChatOpen(p);
  const crea = $("#mwCrea");
  if (crea) crea.onclick = () => meetOrganize(p, crea.dataset.idea || "");
  show("meetWin");
  meetPaintWinStato(p, opt.mia || "", opt.sua || "", opt.insieme || "");
}

function meetPaintWinStato(p, mia, sua, insieme) {
  const st = $("#mwStato");
  const crea = $("#mwCrea");
  if (!st) return;
  const ideaMia = MEET_IDEE.find((x) => x.id === mia);
  const ideaSua = MEET_IDEE.find((x) => x.id === sua);
  if (insieme) {
    st.innerHTML = `<b class="mw-yes">Avete scelto la stessa cosa: ${esc((MEET_IDEE.find((x) => x.id === insieme) || {}).t || insieme)}.</b><span>Ora create l'evento: l'altra persona lo vede e si iscrive.</span>`;
    if (crea) { crea.hidden = false; crea.dataset.idea = insieme; }
    return;
  }
  if (mia) st.innerHTML = `<span>La tua scelta: <b>${esc(ideaMia ? ideaMia.t : mia)}</b>. Aspetti la sua.</span>`;
  else st.innerHTML = `<span>Scegli tu per primo: la sua scelta resta segreta finché non scegliete la stessa cosa.</span>`;
  if (crea) crea.hidden = true;
}

let meetIdeaBusy = "";
async function meetChooseIdea(id, p) {
  if (meetIdeaBusy) return;
  meetIdeaBusy = id;
  // segno subito la scelta: si vede che il tocco ha funzionato
  document.querySelectorAll(".mw-idea").forEach((b) => b.classList.toggle("on", b.dataset.idea === id));
  try {
    const d = await api("/meet/idea", { method: "POST", body: JSON.stringify({ device, target: p.id, idea: id }) });
    document.querySelectorAll(".mw-idea").forEach((b) => b.classList.toggle("on", b.dataset.idea === (d.mine || id)));
    meetPaintWinStato(p, d.mine || id, d.theirs || "", d.shared ? id : "");
    if (d.shared) toast("Avete scelto la stessa cosa! Ora potete organizzarla insieme.");
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a salvare l'idea.");
  } finally {
    meetIdeaBusy = "";
  }
}

async function meetOrganize(p, ideaId) {
  const idea = MEET_IDEE.find((x) => x.id === ideaId) || MEET_IDEE[0];
  hide("meetWin");
  hide("meet");
  hide("meetList");
  try {
    await openCreate();
  } catch {
    return;
  }
  const f = $("#createForm");
  if (!f) return;
  const nome = p.name || "il tuo match";
  f.title.value = `${idea.t} insieme`;
  if (f.category) f.category.value = idea.cat;
  if (f.activity) f.activity.value = idea.act;
  if (f.capacity) f.capacity.value = "8";
  if (f.host) f.host.value = (person && person.firstName) || f.host.value;
  if (f.description) f.description.value = `Un'idea nata da un match FUORI con ${nome}. ${idea.t}: due chiacchiere, niente complicazioni. Scrivete nella chat dell'evento per mettervi d'accordo su ora e posto.`;
  if (f.short) f.short.value = `${idea.t} con ${nome}, conosciuti su FUORI.`.slice(0, 140);
  if (typeof aggiornaShort === "function") aggiornaShort();
  if (typeof fillActivityOptions === "function") fillActivityOptions();
  toast(`Evento pronto: aggiungi luogo e ora. ${nome} è già invitata.`);
}

async function meetListMatches() {
  const box = $("#meetListBody");
  if (!box) return;
  box.innerHTML = `<p class="hint">Carico i match…</p>`;
  show("meetList");
  try {
    const d = await api("/meet/matches?device=" + encodeURIComponent(device));
    const list = d.matches || [];
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">💛</div><b>Ancora nessun match</b><span>Quando un ciao è reciproco, lo trovi qui.</span>`;
      return;
    }
    box.innerHTML = list.map((m) => `<button class="match-row" type="button" data-match="${esc(m.id)}">
      ${meetAvatar(m)}
      <span class="mr-id"><b>${esc(m.name)}${m.age ? `, ${m.age}` : ""}</b>
        <span>${m.lastText ? esc(m.lastText) : m.insieme ? "Avete scelto la stessa idea" : "Ditevi qualcosa"}</span></span>
      ${m.insieme ? `<span class="mr-dot">💡</span>` : ""}
    </button>`).join("");
    box.querySelectorAll("[data-match]").forEach((b) => {
      b.onclick = () => {
        const m = list.find((x) => x.id === b.dataset.match);
        if (m) meetWin(m, { mia: m.miaIdea, sua: m.suaIdea, insieme: m.insieme ? m.miaIdea : "" });
      };
    });
  } catch {
    box.innerHTML = `<p class="hint">Non riesco a caricare i match. Riprova.</p>`;
  }
}

async function meetChatOpen(p) {
  meet.chat = { target: p.id, timer: null, last: 0, person: p, busy: false, seen: new Set(), sending: false };
  const name = $("#mchatName");
  if (name) name.textContent = p.name || "Chat";
  const sub = $("#mchatSub");
  if (sub) sub.textContent = "Match FUORI";
  const ava = $("#mchatAva");
  if (ava) ava.innerHTML = meetAvatar(p).replace(/^<span[^>]*>/, "").replace(/<\/span>$/, "");
  const body = $("#mchatBody");
  if (body) body.innerHTML = `<p class="hint">Carico i messaggi…</p>`;
  const prof = $("#mchatProfileBtn");
  if (prof) prof.onclick = () => { if (meet.chat.person && typeof apriMeetPerson === "function") apriMeetPerson(meet.chat.person); };
  hide("meetWin");
  hide("meetList");
  show("meetChat");
  await meetChatPolla();
  clearInterval(meet.chat.timer);
  meet.chat.timer = setInterval(meetChatPolla, 4000);
}

async function meetChatPolla() {
  const c = meet.chat;
  if (!c.target || !$("#meetChat") || $("#meetChat").hidden) { clearInterval(c.timer); return; }
  // v702: una chiamata alla volta e niente doppioni: ogni messaggio ha il suo id
  if (c.busy) return;
  c.busy = true;
  try {
    const d = await api(`/meet/chat?device=${encodeURIComponent(device)}&target=${encodeURIComponent(c.target)}&after=${c.last}`);
    if (!c.seen) c.seen = new Set();
    const tutti = d.messaggi || [];
    const nuovi = tutti.filter((m) => m && m.id && !c.seen.has(String(m.id)));
    const box = $("#mchatBody");
    if (!box) return;
    if (!nuovi.length && !box.querySelector(".mchat-b")) {
      box.innerHTML = `<div class="mchat-hint">Rompi il ghiaccio: raccontatevi l'ultima cosa bella che avete fatto.</div>`;
    }
    if (nuovi.length) box.querySelectorAll(".hint,.mchat-hint").forEach((x) => x.remove());
    for (const m of nuovi) {
      c.seen.add(String(m.id));
      c.last = Math.max(c.last, m.at);
      const el = document.createElement("div");
      el.className = "mchat-b " + (m.mine ? "mine" : "theirs");
      el.innerHTML = `${esc(m.text)}<span>${new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span>`;
      box.appendChild(el);
    }
    if (nuovi.length) box.scrollTop = box.scrollHeight;
  } catch {} finally { c.busy = false; }
}

async function meetSendChat(e) {
  e.preventDefault();
  const inp = $("#mchatInput");
  const c = meet.chat;
  const testo = (inp && inp.value || "").trim();
  if (!testo || !c.target || c.sending) return;
  c.sending = true;
  if (inp) { inp.value = ""; inp.style.height = "auto"; }
  try {
    await api("/meet/chat", { method: "POST", body: JSON.stringify({ device, target: c.target, text: testo }) });
    await meetChatPolla();
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Messaggio non inviato.");
    if (inp) inp.value = testo;
  } finally { c.sending = false; }
}

/* ---------- il club: punti, livelli, missioni ---------- */
let clubDati = null;
let clubLivelloVisto = 0;

async function clubLoad() {
  if (!device) return;
  try {
    const d = await api("/club?device=" + encodeURIComponent(device));
    clubDati = d;
    clubPaint();
  } catch {}
}

function clubPaint() {
  const c = clubDati;
  const box = $("#clubCard");
  if (!c || !box) return;
  box.hidden = false;
  const lv = c.livello || {};
  const pts = $("#clubPts"); if (pts) pts.textContent = `${c.punti} pt`;
  const n = $("#clubLv"); if (n) n.textContent = String(lv.n || 1);
  const nome = $("#clubName"); if (nome) nome.textContent = lv.nome || "Curioso";
  const streak = $("#clubStreak");
  if (streak) streak.textContent = c.streak > 1 ? `🔥 ${c.streak} giorni di fila` : "🔥 Comincia oggi";
  const fill = $("#clubFill"); if (fill) fill.style.width = `${lv.percento || 0}%`;
  const next = $("#clubNext");
  if (next) next.textContent = lv.prossimo ? `${lv.mancano} pt e diventi ${lv.prossimo}: ${lv.perk || ""}` : "Sei una leggenda FUORI. Grazie.";
  // il livello nuovo si festeggia una volta sola, non a ogni apertura
  if (lv.n && clubLivelloVisto && lv.n > clubLivelloVisto) toast(`Sei salito al livello ${lv.n}: ${lv.nome}. ${lv.perk || ""}`);
  if (lv.n) clubLivelloVisto = lv.n;
  if (typeof renderProfileBadges === "function") renderProfileBadges();
  // il numero dei match si vede già dalla home, senza aprire Incontri
  if (Number.isFinite(Number(c.match))) {
    meet.match = Number(c.match);
    const mc = $("#meetMatchCount");
    if (mc) mc.textContent = String(meet.match);
  }
  if (Array.isArray(c.matchIds)) meet.matchIds = c.matchIds.map(String);
  meetBadgeDaIds(meet.matchIds || []);
  // v702: il riassunto fuori dalla cartella "I tuoi progressi" e il pallino Match in basso
  const sum = $("#profFoldSum");
  if (sum) sum.textContent = `${lv.nome || "Curioso"} · ${c.punti || 0} pt · ${lv.prossimo ? `ti mancano ${lv.mancano} pt per ${lv.prossimo}` : "livello massimo"}`;
  const mis = $("#clubMissions");
  if (mis) {
    mis.innerHTML = (c.missioni || []).map((m) => `<button class="club-mis ${m.fatto >= m.obiettivo ? "done" : ""}" type="button" data-club-m="${m.id}">
      <span class="cm-t">${m.fatto >= m.obiettivo ? "✓" : m.fatto}</span>
      <span class="cm-x"><b>${esc(m.testo)}</b><span>${Math.min(m.fatto, m.obiettivo)}/${m.obiettivo} · +${m.punti} pt</span></span>
    </button>`).join("");
    mis.querySelectorAll("[data-club-m]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.clubM === "evento") { box.scrollIntoView({ block: "start" }); $("#meetEntry")?.scrollIntoView({ block: "center" }); return; }
        meetOpen();
      };
    });
  }
}

// la missione del giorno si ricorda anche sul profilo
function clubBadgeHtml() {
  if (!clubDati || !clubDati.livello) return "";
  return `<span class="badge club-badge">⭐ ${esc(clubDati.livello.nome)} · ${clubDati.punti} pt</span>`;
}

// v702: la zona Match ha due schede: Persone (le card) e Chat (i match con cui parlare)
function meetMostraTab(chat) {
  const deck = $("#meetDeck"), az = $("#meetActions"), ban = $("#meetBanner"), chats = $("#meetChatList");
  const db = $("#meetDeckBtn"), cb = $("#meetChatsBtn");
  if (db) db.classList.toggle("on", !chat);
  if (cb) cb.classList.toggle("on", chat);
  if (chats) chats.hidden = !chat;
  if (deck) deck.hidden = chat;
  if (az) az.hidden = chat || !meet.corrente || !meet.persone.length;
  if (ban) ban.hidden = chat || !ban.innerHTML;
  if (chat) {
    const n = $("#meetChatN");
    if (n) n.textContent = String((meet.chats && meet.chats.length) || meet.match || 0);
    meetPaintChats();
  }
}

async function meetPaintChats(riprova) {
  const box = $("#meetChatList");
  if (!box || !device) return;
  const n = $("#meetChatN");
  if (n && meet.chats) n.textContent = String(meet.chats.length);
  if (!box.querySelector(".match-row")) box.innerHTML = `<p class="hint">Carico le chat…</p>`;
  try {
    const d = await api("/meet/matches?device=" + encodeURIComponent(device));
    const list = d.matches || [];
    meet.chats = list;
    if (Number.isFinite(Number(d.conteggio))) meet.match = Number(d.conteggio);
    if (n) n.textContent = String(list.length);
    meetBadgeDaIds(list.map((x) => x.id));
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">💬</div><b>Ancora nessuna chat</b><span>Quando fai match, qui trovi la conversazione con l'altra persona. Tocca Persone per cominciare.</span>`;
      return;
    }
    box.innerHTML = list.map((m) => `<button class="match-row" type="button" data-mchat="${esc(m.id)}">
      ${meetAvatar(m)}
      <span class="mr-id"><b>${esc(m.name)}${m.age ? `, ${m.age}` : ""}</b><span>${m.lastText ? esc(m.lastText) : m.insieme ? "Avete scelto la stessa idea" : "Ditevi qualcosa"}</span></span>
      ${m.insieme ? `<span class="mr-dot">💡</span>` : ""}<span class="mr-go" aria-hidden="true">›</span></button>`).join("");
    box.querySelectorAll("[data-mchat]").forEach((b) => {
      b.onclick = () => {
        const m = list.find((x) => x.id === b.dataset.mchat);
        if (m) meetChatOpen(m);
      };
    });
  } catch {
    // un errore di rete non deve far sembrare che le chat siano zero:
    // resta il numero vero finché non arriva il dato nuovo
    const vero = (meet.chats && meet.chats.length) || Number(meet.match) || 0;
    if (n) n.textContent = String(vero);
    if (!box.querySelector(".match-row")) {
      box.innerHTML = `<p class="hint">Non riesco a caricare le chat. Riprovo tra un attimo…</p>`;
      if (!riprova) setTimeout(() => { const b2 = $("#meetChatList"); if (b2 && !b2.hidden) meetPaintChats(true); }, 1800);
    }
  }
}

function meetOpen() {
  if (typeof person === "undefined" || !person) {
    openRegister();
    toast("Prima entra: poi puoi conoscere le persone.");
    return;
  }
  show("meet");
  // appena apri Incontri, i match che c'erano sono visti: il pallino sparisce
  if (Array.isArray(meet.matchIds)) meetSegnaVisti(meet.matchIds);
  meetAggiornaBadge(0);
  meetMostraTab(false);
  meetChipsInteressi();
  meetPaintKm();
  const sn = $("#meetScartatiN"); if (sn) sn.textContent = String(meet.scartati || 0);
  if (!meet.loaded) meetLoad();
  const pos = (typeof myPos !== "undefined" && myPos) || (typeof lastPos === "function" ? lastPos() : null);
  if (!pos && typeof locate === "function") {
    locate().then((p) => { if (p) meetLoad(); }).catch(() => {});
  }
  clubLoad();
}

(function initMeet() {
  const entry = $("#meetEntry");
  if (entry) entry.onclick = meetOpen;
  const km = $("#meetKm");
  if (km) km.querySelectorAll("[data-km]").forEach((b) => {
    b.onclick = () => { meet.km = Number(b.dataset.km) || 0; meetSave(); meetPaintKm(); meetLoad(); };
  });
  const like = $("#meetLike"); if (like) like.onclick = meetLike;
  const pass = $("#meetPass"); if (pass) pass.onclick = meetPass;
  const lista = $("#meetMatchesBtn"); if (lista) lista.onclick = () => meetMostraTab(true);
  const deckBtn = $("#meetDeckBtn"); if (deckBtn) deckBtn.onclick = () => meetMostraTab(false);
  const chatsBtn = $("#meetChatsBtn"); if (chatsBtn) chatsBtn.onclick = () => meetMostraTab(true);
  const resetBtn = $("#meetResetBtn"); if (resetBtn) resetBtn.onclick = () => { if (typeof meetRicomincia === "function") meetRicomincia(); };
  const scartBtn = $("#meetScartatiBtn"); if (scartBtn) scartBtn.onclick = () => { if (typeof apriScartati === "function") apriScartati(); };
  const form = $("#mchatForm"); if (form) form.onsubmit = meetSendChat;
  const mIn = $("#mchatInput");
  if (mIn) mIn.addEventListener("input", () => { mIn.style.height = "auto"; mIn.style.height = Math.min(120, mIn.scrollHeight) + "px"; });
  // appena l'app è pronta, il club si fa vedere
  setTimeout(clubLoad, 1400);
})();
/* ---------- v689: la mascotte è viva ----------
   Il disegno nuovo è in index.html (module 64 non lo tocca). Qui ci sono le
   reazioni al dito: un tocco la fa saltare, due tocchi la fanno ballare, tre
   tocchi di fila la fanno sciogliere in coccole. Il tocco apre sempre la chat,
   ma dopo la reazione (0,3s), così si vede quello che fa.
   Con "meno movimento" attivo (prefers-reduced-motion) resta tutto come prima:
   il tocco apre la chat subito, senza salti. */
const MV_BALLA = [
  "Balliamo un pezzo? Questo è per te.",
  "Musica! Ti va un giro di ballo?",
  "Ti ballo qualcosa, dai.",
];
const MV_COCCOLA = [
  "Che coccola! Mi sciolgo.",
  "Ancora una carezza e mi addormento felice.",
  "Mi hai fatto arrossire, lo sai?",
];
const MV_POSTO = [
  "Bel posto, mi ci trovo bene.",
  "Qui si sta comodi, grazie.",
  "Mi hai messa in un angolo carino.",
];
const MV_CIAO = [
  "Ciao! Sono io, la tua bussola.",
  "Toccami, ti trovo qualcosa da fare.",
];

let mvTocchi = [];
let mvGen = 0;
let mvCicloT = 0;
let mvApriT = 0;
let mvTrascinata = 0;
let mvGiu = null;
let mvCalmo = false;
try { mvCalmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch {}

function mvFrase(lista) {
  const i = Math.floor(Math.random() * lista.length);
  return lista[i] || "";
}

function mvPosa(t) {
  if (typeof mascotCiclo === "function") mascotCiclo(false);
  if (typeof mascotPosa === "function") mascotPosa(t);
}

// una reazione alla volta: toglie le altre classi e spegne i timer vecchi
const MV_CLASSI = ["mv-salto", "mv-balla", "mv-coccola"];
function mvReazione(classe) {
  const b = $("#aiBtn");
  if (!b) return null;
  mvGen++;
  if (mvCicloT) { clearTimeout(mvCicloT); mvCicloT = 0; }
  b.classList.remove(...MV_CLASSI);
  if (classe) b.classList.add(classe);
  return b;
}

// la posa torna al giro normale dopo un po', ma solo se non sta parlando
// e solo se nel frattempo non è partita un'altra reazione
function mvFine(ms) {
  if (mvCicloT) clearTimeout(mvCicloT);
  const g = mvGen;
  mvCicloT = setTimeout(() => {
    if (g !== mvGen) return;
    mvCicloT = 0;
    if (mvApriT) return;
    if (typeof mascotteUmore === "function") mascotteUmore("");
  }, ms);
}

function mvSalto() {
  const b = mvReazione("mv-salto");
  if (!b) return;
  const g = mvGen;
  b.classList.add("mv-pop");
  mvPosa({ n: "salto", e: "big", m: "ooh", h: "up", x: "sparkle" });
  setTimeout(() => {
    if (g !== mvGen) return;
    b.classList.remove("mv-salto");
    mvPosa({ n: "salto2", e: "happy", m: "grin", h: "cheer", x: "sparkle" });
  }, 390);
  setTimeout(() => b.classList.remove("mv-pop"), 660);
  mvFine(1500);
}

function mvBalla() {
  const b = mvReazione("mv-balla");
  if (!b) return;
  const g = mvGen;
  mvPosa({ n: "balla", e: "happy", m: "laugh", h: "party", x: "music" });
  if (!mascotChiusaOra && typeof mfDici === "function") mfDici(mvFrase(MV_BALLA), 3000, "info", true);
  mvCicloT = setTimeout(() => {
    if (g !== mvGen) return;
    mvCicloT = 0;
    b.classList.remove("mv-balla");
    if (typeof mascotteUmore === "function") mascotteUmore("");
  }, 3000);
}

function mvCoccola() {
  const b = mvReazione("mv-coccola");
  if (!b) return;
  const g = mvGen;
  mvPosa({ n: "coccola", e: "love", m: "kiss", h: "cheek", x: "hearts" });
  if (!mascotChiusaOra && typeof mfDici === "function") mfDici(mvFrase(MV_COCCOLA), 3200, "info", true);
  mvCicloT = setTimeout(() => {
    if (g !== mvGen) return;
    mvCicloT = 0;
    b.classList.remove("mv-coccola");
    if (typeof mascotteUmore === "function") mascotteUmore("");
  }, 3200);
}

function mascotViva() {
  const el = $("#aiBtn");
  if (!el || el.dataset.viva === "1") return;
  el.dataset.viva = "1";
  const b = el;

  // ---- il dito: la prende, la sposta, la lascia ----
  el.addEventListener("pointerdown", (e) => {
    mvGiu = { x: e.clientX, y: e.clientY, t: Date.now() };
    if (mvCalmo || !mvGiu) return;
    // presa: occhi grandi, mani in alto
    mvPosa({ n: "presa", e: "big", m: "ooh", h: "up", x: "" });
  }, true);

  const lascia = (e) => {
    if (!mvGiu) return;
    const dx = (e.clientX || 0) - mvGiu.x;
    const dy = (e.clientY || 0) - mvGiu.y;
    const mossa = Math.hypot(dx, dy) > 8;
    const durata = Date.now() - mvGiu.t;
    mvGiu = null;
    if (!mossa) return;
    // trascinata: resta sorpresa un attimo, poi si sistema
    mvTrascinata = Date.now();
    b.classList.remove("mv-pop");
    mvPosa({ n: "posata", e: "happy", m: "smile", h: "wave", x: "" });
    if (durata > 260 && !mascotChiusaOra && Math.random() < 0.45 && typeof mfDici === "function") {
      mfDici(mvFrase(MV_POSTO), 4200, "info", true);
    }
    mvFine(1600);
  };
  el.addEventListener("pointerup", lascia, true);
  el.addEventListener("pointercancel", lascia, true);

  // ---- il tocco: reazione, poi la chat ----
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("#aiBtn") : null;
    if (!btn) return;
    // dopo un trascinamento il tocco non vale
    if (Date.now() - mvTrascinata < 450) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (mvCalmo) return; // comportamento di sempre: la chat si apre subito
    e.preventDefault();
    e.stopPropagation();

    const ora = Date.now();
    mvTocchi = mvTocchi.filter((t) => ora - t < 1600);
    mvTocchi.push(ora);
    // "vicino" = due tocchi di seguito, a meno di mezzo secondo
    const vicino = ora - (mvTocchi[mvTocchi.length - 2] || 0) < 450;
    const pannello = document.querySelector(".sheet:not([hidden])");
    if (mvApriT) { clearTimeout(mvApriT); mvApriT = 0; }

    if (!pannello && vicino && mvTocchi.length >= 3) {
      mvTocchi = [];
      mvCoccola();
      return;
    }
    // al secondo tocco balla, ma i tocchi restano contati: al terzo arrivano le coccole
    if (!pannello && vicino && mvTocchi.length === 2) {
      mvBalla();
      return;
    }
    mvSalto();
    // la chat si apre dopo il saltino, così la reazione si vede
    mvApriT = setTimeout(() => {
      mvApriT = 0;
      if (typeof chiudiBolla === "function") chiudiBolla();
      if (typeof openAi === "function") openAi();
    }, 300);
  }, true);

  // ---- ogni tanto una stellina, per farla sembrare viva ----
  setInterval(() => {
    if (mvCalmo || mascotChiusaOra || document.hidden) return;
    if (mvApriT || mvCicloT) return;
    const bx = $("#mascotBubble");
    if (bx && !bx.hidden) return;
    mvPosa({ n: "luccica", e: "open", m: "smile", h: "rest", x: "sparkle" });
    mvFine(1800);
  }, 17000);
}

/* ---------- v690: i match, fatti bene ---------- */
// I filtri stanno tutti in un punto solo: chi cerco, età, distanza, interessi.
// Il cuore è disegnato una volta sola e si usa dappertutto, così è sempre uguale.
// Quando qualcuno ti sceglie o nasce un match, l'avviso arriva anche all'altra persona.
const CUORE = `<svg class="cuore" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7C9.8 19.2 3.2 14.4 3.2 9.5 3.2 6.4 5.4 4.4 8 4.4c1.7 0 3.1.9 4 2.3.9-1.4 2.3-2.3 4-2.3 2.6 0 4.8 2 4.8 5.1 0 4.9-6.6 9.7-8.8 11.2z" fill="url(#cuoreG)"/><ellipse cx="8.6" cy="8.4" rx="2.5" ry="1.7" fill="url(#cuoreShine)" transform="rotate(-24 8.6 8.4)"/></svg>`;
const MEET_PREF_KEY = "fuori.meetPref";

function meetLeggiFiltri() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(MEET_PREF_KEY) || "{}") || {}; } catch {}
  meet.sex = v.sex === "f" || v.sex === "m" ? v.sex : "";
  meet.etaMin = Math.min(Math.max(Number(v.etaMin) || 18, 18), 99);
  meet.etaMax = Math.min(Math.max(Number(v.etaMax) || 99, 18), 99);
  if (meet.etaMax < meet.etaMin) meet.etaMax = meet.etaMin;
}

function meetSalvaFiltri() {
  try {
    localStorage.setItem(MEET_PREF_KEY, JSON.stringify({ sex: meet.sex, etaMin: meet.etaMin, etaMax: meet.etaMax }));
  } catch {}
}

function meetFiltriSommario() {
  const s = $("#meetFiltersSum");
  if (!s) return;
  const chi = meet.sex === "f" ? "Donne" : meet.sex === "m" ? "Uomini" : "Tutti";
  const dove = meet.km ? `entro ${meet.km} km` : "tutta la zona";
  s.textContent = `${chi} · ${meet.etaMin}–${meet.etaMax} anni · ${dove}`;
}

function meetPaintEta() {
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  if (mn) mn.value = String(meet.etaMin);
  if (mx) mx.value = String(meet.etaMax);
  const lbl = $("#meetEtaLbl");
  if (lbl) lbl.textContent = `${meet.etaMin}–${meet.etaMax} anni`;
  meetFiltriSommario();
}

function meetPaintFiltri() {
  document.querySelectorAll("#meetSex [data-sex]").forEach((b) => {
    b.classList.toggle("on", (b.dataset.sex || "") === (meet.sex || ""));
  });
  meetPaintEta();
  if (typeof meetChipsInteressi === "function") meetChipsInteressi();
  if (typeof meetPaintKm === "function") meetPaintKm();
}

function meetEtaCambia() {
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  let a = Number(mn && mn.value) || 18;
  let b = Number(mx && mx.value) || 99;
  // i due cursori non si scavalcano: quello che muovi spinge l'altro
  if (a > b) {
    if (document.activeElement === mn) b = a;
    else a = b;
  }
  meet.etaMin = a;
  meet.etaMax = b;
  meetPaintEta();
}

// quante persone ti hanno già scelto: si vede subito, senza aprire altro
function meetPaintBanner() {
  const b = $("#meetBanner");
  if (!b) return;
  const n = Number(meet.interessati) || 0;
  b.hidden = !n;
  if (!n) { b.innerHTML = ""; return; }
  b.innerHTML = `${CUORE}<span><b>${n === 1 ? "1 persona ti ha già scelto" : `${n} persone ti hanno già scelto`}</b>
    <span>Continua a dire ciao: quando è reciproco diventa un match.</span></span>`;
}

function meetApriFiltri() {
  meetPaintFiltri();
  show("meetFiltri");
}

function meetChiudiFiltri(applica) {
  meetSalvaFiltri();
  hide("meetFiltri");
  if (applica) meetLoad();
}

(function initMatchBelli() {
  meetLeggiFiltri();
  meetFiltriSommario();

  const sex = $("#meetSex");
  if (sex) {
    sex.querySelectorAll("[data-sex]").forEach((b) => {
      b.onclick = () => {
        meet.sex = b.dataset.sex === "f" || b.dataset.sex === "m" ? b.dataset.sex : "";
        meetPaintFiltri();
        meetSalvaFiltri();
      };
    });
  }
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  if (mn) mn.oninput = meetEtaCambia;
  if (mx) mx.oninput = meetEtaCambia;

  const apre = $("#meetFiltersBtn");
  if (apre) apre.onclick = meetApriFiltri;
  const ok = $("#meetFiltriOk");
  if (ok) ok.onclick = () => meetChiudiFiltri(true);
  const reset = $("#meetFiltriReset");
  if (reset) reset.onclick = () => {
    meet.sex = ""; meet.etaMin = 18; meet.etaMax = 99; meet.km = 0; meet.interessi = [];
    meetSalvaFiltri();
    if (typeof meetSave === "function") meetSave();
    meetPaintFiltri();
    meetLoad();
  };

  // i pulsanti della distanza e degli interessi stanno nel modulo degli incontri:
  // qui aggiorno solo la riga che riassume i filtri
  const pannello = $("#meetFiltri");
  if (pannello) pannello.addEventListener("click", () => setTimeout(meetFiltriSommario, 0));

  // tocco sull'avviso: si apre direttamente Incontri
  try {
    if (new URLSearchParams(location.search).get("meet") === "1") {
      setTimeout(() => { if (typeof meetOpen === "function") meetOpen(); }, 900);
    }
  } catch {}
})();
/* ---------- v702: ritocchi (traduzioni delle scritte nuove, piccoli aiuti) ---------- */
// Le zone nuove (Incontri, Match, profilo, filtri) hanno molte scritte fisse in
// italiano dentro il codice. Qui, per le lingue diverse dall'italiano, le
// traduciamo appena compaiono: così non resta metà italiano e metà tradotto.
const T702 = {
  "Incontri": ["Meet", "Encuentros", "Encontros"],
  "Persone con i tuoi interessi, vicino a te.": ["People with your interests, close to you.", "Personas con tus intereses, cerca de ti.", "Pessoas com os seus interesses, perto de você."],
  "Chi c'è fuori": ["Who's out there", "Quién hay fuera", "Quem está fora"],
  "Chi cerco": ["Who I'm looking for", "A quién busco", "Quem procuro"],
  "I filtri, tutti qui": ["All filters, right here", "Los filtros, todos aquí", "Os filtros, todos aqui"],
  "Chi": ["Who", "Quién", "Quem"],
  "Tutti": ["Everyone", "Todos", "Todos"],
  "Donne": ["Women", "Mujeres", "Mulheres"],
  "Uomini": ["Men", "Hombres", "Homens"],
  "Età": ["Age", "Edad", "Idade"],
  "Da": ["From", "Desde", "De"],
  "A": ["To", "Hasta", "Até"],
  "Entro": ["Within", "Hasta", "Até"],
  "Interessi": ["Interests", "Intereses", "Interesses"],
  "Tutta la zona": ["Whole area", "Toda la zona", "Toda a zona"],
  "Puoi scegliere fino a 3 interessi.": ["You can pick up to 3 interests.", "Puedes elegir hasta 3 intereses.", "Pode escolher até 3 interesses."],
  "Azzera": ["Reset", "Restablecer", "Limpar"],
  "Mostra le persone": ["Show people", "Mostrar personas", "Mostrar pessoas"],
  "Cambia": ["Change", "Cambiar", "Mudar"],
  "Persone": ["People", "Personas", "Pessoas"],
  "Persone": ["People", "Personas", "Pessoas"],
  "Cerco le persone giuste…": ["Looking for the right people…", "Buscando a las personas adecuadas…", "Procurando as pessoas certas…"],
  "Riprova": ["Try again", "Reintentar", "Tentar de novo"],
  "Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao.": ["Widen the area or remove an interest: someone is always waiting for a hello.", "Amplía la zona o quita un interés: siempre hay alguien esperando un saludo.", "Amplie a zona ou tire um interesse: há sempre alguém à espera de um olá."],
  "Hai conosciuto tutti per ora": ["You've met everyone for now", "Por ahora has conocido a todos", "Por agora conheceu todos"],
  "Nessuno nuovo con questi filtri": ["Nobody new with these filters", "Nadie nuevo con estos filtros", "Ninguém novo com estes filtros"],
  "Che cosa vi va?": ["What would you like to do?", "¿Qué os apetece?", "O que vos apetece?"],
  "Scriviti": ["Message", "Escribir", "Mensagem"],
  "Scriviti": ["Message", "Escribir", "Mensagem"],
  "Organizza insieme": ["Organise together", "Organizar juntos", "Organizar juntos"],
  "È un match": ["It's a match", "Es un match", "É um match"],
  "Il vostro match": ["Your match", "Vuestro match", "O vosso match"],
  "Vi siete scelti.": ["You chose each other.", "Os habéis elegido.", "Escolheram-se um ao outro."],
  "Rompi il ghiaccio: raccontatevi l'ultima cosa bella che avete fatto.": ["Break the ice: tell each other the last nice thing you did.", "Rompe el hielo: contad la última cosa bonita que hicisteis.", "Quebra o gelo: contem a última coisa boa que fizeram."],
  "Scrivi qualcosa…": ["Write something…", "Escribe algo…", "Escreva algo…"],
  "Invia": ["Send", "Enviar", "Enviar"],
  "Carico i messaggi…": ["Loading messages…", "Cargando mensajes…", "A carregar mensagens…"],
  "Carico le chat…": ["Loading chats…", "Cargando chats…", "A carregar chats…"],
  "Ancora nessuna chat": ["No chats yet", "Aún no hay chats", "Ainda não há chats"],
  "Ditevi qualcosa": ["Say something", "Decíos algo", "Digam algo"],
  "Avete scelto la stessa idea": ["You chose the same idea", "Habéis elegido la misma idea", "Escolheram a mesma ideia"],
  "I tuoi progressi": ["Your progress", "Tus progresos", "O seu progresso"],
  "Livello, punti, trofei e statistiche": ["Level, points, trophies and stats", "Nivel, puntos, trofeos y estadísticas", "Nível, pontos, troféus e estatísticas"],
  "I vostri match": ["Your matches", "Vuestros matches", "Os vossos matches"],
  "Con chi hai già fatto match": ["People you matched with", "Con quién ya has hecho match", "Com quem já fez match"],
  "match": ["matches", "matches", "matches"],
  "Trofei": ["Trophies", "Trofeos", "Troféus"],
  "Le tue foto": ["Your photos", "Tus fotos", "As suas fotos"],
  "creati": ["created", "creados", "criados"],
  "partecipati": ["joined", "participados", "participados"],
  "foto": ["photos", "fotos", "fotos"],
  "La tua scelta:": ["Your choice:", "Tu elección:", "A sua escolha:"],
  "Aspetti la sua.": ["Waiting for theirs.", "Esperas la suya.", "À espera da dele."],
  // v705: scritte nuove di match, profilo persona, progressi e statistiche
  "Ricomincia": ["Start over", "Empezar de nuevo", "Recomeçar"],
  "Scartati": ["Skipped", "Descartados", "Descartados"],
  "Persone che hai lasciato passare": ["People you skipped", "Personas que dejaste pasar", "Pessoas que deixou passar"],
  "Puoi rivalutarle: un cuore le rimette in gioco.": ["You can reconsider them: a heart puts them back in play.", "Puedes reevaluarlas: un corazón las vuelve a poner en juego.", "Pode reavaliá-las: um coração volta a pô-las em jogo."],
  "Tocca al centro per vedere tutto · ai lati per le altre foto": ["Tap the centre to see everything · tap the sides for more photos", "Toca el centro para verlo todo · a los lados para más fotos", "Toque no centro para ver tudo · aos lados para mais fotos"],
  "Si racconta": ["About me", "Sobre mí", "Sobre mim"],
  "Cosa cerca": ["Looking for", "Busca", "Procura"],
  "Cosa gli piace fare": ["What they like doing", "Lo que le gusta hacer", "O que gosta de fazer"],
  "Da sapere su di me": ["Good to know", "Datos sobre mí", "Para saber sobre mim"],
  "Città": ["City", "Ciudad", "Cidade"],
  "Distanza": ["Distance", "Distancia", "Distância"],
  "Segno zodiacale": ["Zodiac sign", "Signo zodiacal", "Signo do zodíaco"],
  "Genere": ["Gender", "Género", "Género"],
  "Su FUORI dal": ["On FUORI since", "En FUORI desde", "No FUORI desde"],
  "Passa": ["Pass", "Pasar", "Passar"],
  "Mi piace": ["Like", "Me gusta", "Gosto"],
  "Le sue foto": ["Their photos", "Sus fotos", "As suas fotos"],
  "Il tuo percorso": ["Your journey", "Tu recorrido", "O seu percurso"],
  "Solo per te": ["Just for you", "Solo para ti", "Só para si"],
  "La community, adesso": ["The community, right now", "La comunidad, ahora", "A comunidade, agora"],
  "Numeri della community": ["Community numbers", "Números de la comunidad", "Números da comunidade"],
  "Andamento nel tempo": ["Over time", "Evolución en el tiempo", "Evolução ao longo do tempo"],
  "Eventi e categorie": ["Events and categories", "Eventos y categorías", "Eventos e categorias"],
  "Le persone": ["People", "Personas", "Pessoas"],
  "Chi c'è adesso": ["Who's online now", "Quién está ahora", "Quem está agora"],
  "Cosa stanno facendo": ["What they're doing", "Qué están haciendo", "O que estão a fazer"],
  "Chi ha votato": ["Who voted", "Quién votó", "Quem votou"],
  "Sicurezza e avvisi": ["Security and alerts", "Seguridad y avisos", "Segurança e avisos"],
  "Scartati": ["Skipped", "Descartados", "Descartados"],
  "Lascia": ["Leave", "Dejar", "Deixar"],
  "Nessuno scartato": ["Nobody skipped", "Nadie descartado", "Ninguém descartado"],
  "Cosa dicono i numeri": ["What the numbers say", "Qué dicen los números", "O que dizem os números"],
  // v708: hobby, profilo, filtri dei ricordi
  "I miei hobby": ["My hobbies", "Mis aficiones", "Os meus hobbies"],
  "Scegli i tuoi hobby": ["Choose your hobbies", "Elige tus aficiones", "Escolha os seus hobbies"],
  "Cerca hobby": ["Search hobbies", "Buscar aficiones", "Procurar hobbies"],
  "Mostra altro": ["Show more", "Mostrar más", "Mostrar mais"],
  "Mostra meno": ["Show less", "Mostrar menos", "Mostrar menos"],
  "Ancora nessun hobby scelto": ["No hobbies chosen yet", "Aún no has elegido aficiones", "Ainda não escolheu hobbies"],
  "Vedi profilo": ["View profile", "Ver perfil", "Ver perfil"],
  "I suoi hobby": ["Their hobbies", "Sus aficiones", "Os hobbies dele"],
  "Filtri": ["Filters", "Filtros", "Filtros"],
  "Eventi passati": ["Past events", "Eventos pasados", "Eventos passados"],
  "Mostra i ricordi": ["Show memories", "Mostrar recuerdos", "Mostrar memórias"],
  "Azzera i filtri": ["Clear filters", "Borrar filtros", "Limpar filtros"],
  "Scegli come vedere i ricordi della community.": ["Choose how to see community memories.", "Elige cómo ver los recuerdos de la comunidad.", "Escolha como ver as memórias da comunidade."],
  "Scegli quello che ti piace: così trovi persone con i tuoi stessi gusti.": ["Pick what you like: this way you find people with the same tastes.", "Elige lo que te gusta: así encuentras personas con tus mismos gustos.", "Escolha o que gosta: assim encontra pessoas com os mesmos gostos."],
  "Nessun hobby trovato. Prova con un'altra parola.": ["No hobbies found. Try another word.", "No se encontraron aficiones. Prueba con otra palabra.", "Nenhum hobby encontrado. Tente outra palavra."],
  // v709: nuove categorie hobby, musica, lingue e scheda persona
  "Sport e fitness": ["Sport and fitness", "Deporte y fitness", "Desporto e fitness"],
  "TV e film": ["TV and films", "TV y películas", "TV e filmes"],
  "Uscire la sera": ["Going out at night", "Salir por la noche", "Sair à noite"],
  "Valori e attivismo": ["Values and activism", "Valores y activismo", "Valores e ativismo"],
  "Generi musicali preferiti": ["Favourite music genres", "Géneros musicales preferidos", "Géneros musicais preferidos"],
  "Generi musicali": ["Music genres", "Géneros musicales", "Géneros musicais"],
  "Scegli i generi musicali": ["Choose music genres", "Elige géneros musicales", "Escolha os géneros musicais"],
  "Nessun genere scelto": ["No genre chosen", "Ningún género elegido", "Nenhum género escolhido"],
  "Nessun genere scelto: aggiungi quelli che ascolti di più.": ["No genre chosen: add the ones you listen to most.", "Ningún género elegido: añade los que más escuchas.", "Nenhum género escolhido: adicione os que mais ouve."],
  "Lingue": ["Languages", "Idiomas", "Línguas"],
  "Scegli le lingue": ["Choose languages", "Elige idiomas", "Escolha as línguas"],
  "Nessuna lingua scelta": ["No language chosen", "Ningún idioma elegido", "Nenhuma língua escolhida"],
  "Aggiungi le lingue che parli.": ["Add the languages you speak.", "Añade los idiomas que hablas.", "Adicione as línguas que fala."],
  "Un po' di te": ["A bit about you", "Un poco sobre ti", "Um pouco sobre si"],
  "Lavoro": ["Job", "Trabajo", "Trabalho"],
  "Formazione": ["Education", "Formación", "Formação"],
  "Città natale": ["Hometown", "Ciudad natal", "Cidade natal"],
  "Altezza (cm)": ["Height (cm)", "Altura (cm)", "Altura (cm)"],
  "Altezza": ["Height", "Altura", "Altura"],
  "Sport": ["Sport", "Deporte", "Desporto"],
  "Grado di istruzione": ["Education level", "Nivel de estudios", "Nível de escolaridade"],
  "Alcol": ["Alcohol", "Alcohol", "Álcool"],
  "Fumo": ["Smoking", "Tabaco", "Fumo"],
  "Figli": ["Children", "Hijos", "Filhos"],
  "Famiglia": ["Family", "Familia", "Família"],
  "Politica": ["Politics", "Política", "Política"],
  "Religione": ["Religion", "Religión", "Religião"],
  "Preferisco non dirlo": ["I prefer not to say", "Prefiero no decirlo", "Prefiro não dizer"],
  "Scegli i tuoi hobby": ["Choose your hobbies", "Elige tus aficiones", "Escolha os seus hobbies"],
  "Musica": ["Music", "Música", "Música"],
};

let _trLang = "";
let _trMap = null;
let _trKeys = [];
// ricordiamo il testo originale in italiano: così cambiando lingua si ritraduce
// tutto da capo, anche quello che era già stato tradotto in un'altra lingua
const _trRecText = new WeakMap();
const _trRecAttr = new WeakMap();
const _trRecords = new Set();
function traduciRipristina() {
  for (const r of [..._trRecords]) {
    if (r.type === "text") {
      if (r.node.nodeValue === r.tr) r.node.nodeValue = r.orig;
      _trRecText.delete(r.node);
    } else {
      if (r.el.getAttribute(r.name) === r.tr) r.el.setAttribute(r.name, r.orig);
      const m = _trRecAttr.get(r.el);
      if (m) delete m[r.name];
    }
    _trRecords.delete(r);
  }
}
// regole per i pezzi che cambiano numero (es. "3 su 10", "30 anni")
function _trRegola(tr, i, map) {
  const L = map || {};
  const liv = (x) => L[x] || x;
  let m = tr.match(/^(\d+)\s+su\s+(\d+)$/);
  if (m) return i === 0 ? `${m[1]} of ${m[2]}` : `${m[1]} de ${m[2]}`;
  m = tr.match(/^(\d+)\s+anni$/);
  if (m) return i === 0 ? `${m[1]} years old` : i === 1 ? `${m[1]} años` : `${m[1]} anos`;
  m = tr.match(/^(\d+)\s+anno$/);
  if (m) return i === 0 ? `${m[1]} year old` : i === 1 ? `${m[1]} año` : `${m[1]} ano`;
  m = tr.match(/^(\d+)\s*[–-]\s*(\d+)\s+anni$/);
  if (m) return i === 0 ? `${m[1]}–${m[2]} years old` : `${m[1]}–${m[2]} años`;
  m = tr.match(/^🔥\s*(\d+)\s+giorni?\s+di\s+fila$/);
  if (m) return i === 0 ? `🔥 ${m[1]} days in a row` : i === 1 ? `🔥 ${m[1]} días seguidos` : `🔥 ${m[1]} dias seguidos`;
  m = tr.match(/^(\d+)\s+giorni?\s+di\s+fila$/);
  if (m) return i === 0 ? `${m[1]} days in a row` : i === 1 ? `${m[1]} días seguidos` : `${m[1]} dias seguidos`;
  m = tr.match(/^(\d+)\s+foto$/);
  if (m) return i === 0 ? `${m[1]} photos` : `${m[1]} fotos`;
  m = tr.match(/^(\d+)\s+like$/);
  if (m) return `${m[1]} likes`;
  m = tr.match(/^(\d+)\s+eventi?\s+creati?$/);
  if (m) return i === 0 ? `${m[1]} ${m[1] === "1" ? "event" : "events"} created` : i === 1 ? `${m[1]} ${m[1] === "1" ? "evento" : "eventos"} creados` : `${m[1]} ${m[1] === "1" ? "evento" : "eventos"} criados`;
  m = tr.match(/^(\d+)\s+partecipazion[ei]$/);
  if (m) return i === 0 ? `${m[1]} ${m[1] === "1" ? "participation" : "participations"}` : i === 1 ? `${m[1]} ${m[1] === "1" ? "participación" : "participaciones"}` : `${m[1]} ${m[1] === "1" ? "participação" : "participações"}`;
  m = tr.match(/^(\d+)\s+persone$/);
  if (m) return i === 0 ? `${m[1]} ${m[1] === "1" ? "person" : "people"}` : i === 1 ? `${m[1]} ${m[1] === "1" ? "persona" : "personas"}` : `${m[1]} ${m[1] === "1" ? "pessoa" : "pessoas"}`;
  m = tr.match(/^entro\s+(\d+)\s+km$/);
  if (m) return i === 0 ? `within ${m[1]} km` : i === 1 ? `hasta ${m[1]} km` : `até ${m[1]} km`;
  m = tr.match(/^(\d+)\s+pti?\s+e\s+diventi\s+(.+?):\s*(.*)$/);
  if (m) return i === 0 ? `${m[1]} pts and you become ${liv(m[2])}: ${liv(m[3])}` : i === 1 ? `${m[1]} pts y te conviertes en ${liv(m[2])}: ${liv(m[3])}` : `${m[1]} pts e torna-se ${liv(m[2])}: ${liv(m[3])}`;
  m = tr.match(/^ti mancano\s+(\d+)\s+pt\s+per\s+(.+)$/);
  if (m) return i === 0 ? `you need ${m[1]} pts for ${liv(m[2])}` : i === 1 ? `te faltan ${m[1]} pts para ${liv(m[2])}` : `faltam-lhe ${m[1]} pts para ${liv(m[2])}`;
  m = tr.match(/^I posti sono\s+(\d+)\s+in tutto e ne restano\s+(\d+)\. Chi organizza può decidere chi entra\.$/);
  if (m) return i === 0 ? `${m[1]} spots in total and ${m[2]} left. The organiser can decide who joins.` : i === 1 ? `${m[1]} plazas en total y quedan ${m[2]}. Quien organiza puede decidir quién entra.` : `${m[1]} lugares no total e restam ${m[2]}. Quem organiza pode decidir quem entra.`;
  return "";
}

function traduci702(root) {
  if (typeof lang === "undefined") return;
  if (lang === "it") { traduciRipristina(); return; }
  const i = lang === "en" ? 0 : lang === "es" ? 1 : 2;
  if (_trLang !== lang || !_trMap) {
    _trLang = lang;
    _trMap = {};
    for (const k in T702) _trMap[k] = T702[k][i];
    // frasi lunghe da cercare anche dentro un testo più grande (es. "· link visibile ai partecipanti")
    _trKeys = Object.keys(_trMap).filter((k) => k.length >= 12 && k.includes(" ")).sort((a, b) => b.length - a.length);
  }
  const map = _trMap;
  const base = root && root.nodeType === 1 ? root : root && root.parentElement ? root.parentElement : document.body;
  if (!base) return;
  const traduciTesto = (s) => {
    const tr = String(s || "").trim();
    if (!tr) return "";
    if (map[tr]) return map[tr];
    const r = _trRegola(tr, i, map);
    return r || "";
  };
  const sostituisci = (s) => {
    const tr = String(s || "").trim();
    if (!tr) return s;
    let nuovo = traduciTesto(tr);
    // a volte davanti c'è un segno (es. "· link visibile ai partecipanti")
    if (!nuovo) {
      const lead = tr.match(/^[·•:,\-–—]\s*/);
      if (lead) {
        const y = traduciTesto(tr.slice(lead[0].length));
        if (y) nuovo = lead[0] + y;
      }
    }
    // pezzi separati da " · " (es. "Trofei · 1/2" o "Donne · 25–30 anni · tutta la zona"):
    // si traducono uno alla volta, così cambia tutto
    if (!nuovo && tr.includes(" · ")) {
      let cambiato = false;
      const parti = tr.split(" · ").map((p) => {
        const x = p.trim();
        const y = traduciTesto(x);
        if (y) { cambiato = true; return y; }
        return p;
      });
      if (cambiato) nuovo = parti.join(" · ");
    }
    // frasi intere dentro un testo più lungo (es. con numeri o punteggiatura attorno)
    if (!nuovo) {
      let out = tr;
      let cambiato = false;
      for (const k of _trKeys) {
        if (out.includes(k)) {
          out = out.split(k).join(map[k]);
          cambiato = true;
        }
      }
      if (cambiato) nuovo = out;
    }
    if (!nuovo) return s;
    const a = s.indexOf(tr);
    return s.slice(0, a) + nuovo + s.slice(a + tr.length);
  };
  // testo visibile
  const w = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
  const nodi = [];
  while (w.nextNode()) nodi.push(w.currentNode);
  for (const n of nodi) {
    if (/^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT)$/.test(n.parentElement?.tagName || "")) continue;
    const s = n.nodeValue || "";
    const rec = _trRecText.get(n);
    const originale = rec && rec.tr === s ? rec.orig : s;
    const nuovo = sostituisci(originale);
    if (nuovo !== originale) {
      if (nuovo !== s) n.nodeValue = nuovo;
      if (rec) { rec.orig = originale; rec.tr = nuovo; }
      else {
        const r = { type: "text", node: n, orig: originale, tr: nuovo };
        _trRecText.set(n, r);
        _trRecords.add(r);
      }
    } else if (rec && rec.tr === s) {
      if (s !== originale) n.nodeValue = originale;
      _trRecText.delete(n);
      _trRecords.delete(rec);
    }
  }
  // placeholder, titoli e etichette per chi legge con il lettore di schermo
  const conAttr = [];
  if (base.nodeType === 1) conAttr.push(base);
  base.querySelectorAll?.("[placeholder],[aria-label],[title],[data-ph],[alt]").forEach((el) => conAttr.push(el));
  for (const el of conAttr) {
    let mappa = _trRecAttr.get(el);
    for (const nome of ["placeholder", "aria-label", "title", "data-ph", "alt"]) {
      if (!el.hasAttribute(nome)) continue;
      const old = el.getAttribute(nome);
      const rec = mappa && mappa[nome];
      const originale = rec && rec.tr === old ? rec.orig : old;
      const nuovo = sostituisci(originale);
      if (nuovo !== originale) {
        if (nuovo !== old) el.setAttribute(nome, nuovo);
        if (!mappa) { mappa = {}; _trRecAttr.set(el, mappa); }
        if (rec) { rec.orig = originale; rec.tr = nuovo; }
        else {
          const r = { type: "attr", el, name: nome, orig: originale, tr: nuovo };
          mappa[nome] = r;
          _trRecords.add(r);
        }
      } else if (rec && rec.tr === old) {
        if (old !== originale) el.setAttribute(nome, originale);
        delete mappa[nome];
        _trRecords.delete(rec);
      }
    }
  }
}

(function avviaTraduci702() {
  setTimeout(() => traduci702(), 400);
  try {
    new MutationObserver((ms) => {
      if (typeof lang === "undefined" || lang === "it") return;
      for (const m of ms) {
        if (m.type === "childList") {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1) traduci702(n);
            else if (n.nodeType === 3 && n.parentElement) traduci702(n.parentElement);
          }
        } else if (m.type === "characterData") {
          if (m.target.parentElement) traduci702(m.target.parentElement);
        } else if (m.type === "attributes") {
          if (m.target.nodeType === 1) traduci702(m.target);
        }
      }
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "aria-label", "title", "data-ph"],
    });
  } catch {}
})();
/* ---------- v705: ritocchi alle persone, ai progressi e ai match ---------- */
// Il profilo di una persona si apre a schermo pieno, come una scheda vera:
// foto che si sfogliano, blocchi chiari e le stesse azioni della pila.
let meetPersonFoto = 0;

function apriMeetPerson(p) {
  if (!p) return;
  meetPersonFoto = Math.max(0, Number(meet.fotoIdx) || 0);
  disegnaMeetPerson(p);
  show("meetPerson");
}

function disegnaMeetPerson(p) {
  const box = $("#meetPersonBody");
  if (!box || !p) return;
  const foto = meetFotoList(p);
  if (meetPersonFoto >= foto.length) meetPersonFoto = 0;
  const i = meetPersonFoto;
  const dove = meetDove(p) || "Zona Catania";
  const nome = `${esc(p.name || "Persona")}${p.age ? `, ${p.age}` : ""}`;
  const media = foto.length
    ? `<div class="mp-photos" id="mpPhotos">
        ${foto.map((u, k) => `<img class="mp-foto${k === i ? " on" : ""}" src="${esc(u)}" alt="${esc(p.name || "Persona")}" loading="${k ? "lazy" : "eager"}" decoding="async">`).join("")}
        ${foto.length > 1 ? `<div class="mp-bars" aria-hidden="true">${foto.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>` : ""}
        <button class="mp-zone l" type="button" data-mp="prev" aria-label="Foto precedente"></button>
        <button class="mp-zone r" type="button" data-mp="next" aria-label="Foto successiva"></button>
        <div class="mp-veil"></div>
        ${p.verified ? `<span class="mp-ver" title="Viso verificato">✓</span>` : ""}
        <div class="mp-nome"><h2>${nome}</h2><p>📍 ${esc(dove)}</p></div>
      </div>`
    : `<div class="mp-photos mp-noimg">
        <div class="mp-nome"><h2>${nome}</h2><p>📍 ${esc(dove)}</p></div>
      </div>`;

  const segno = p.zodiac ? (MEET_SEGNI[p.zodiac] || p.zodiac) : "";
  const blocco = (emoji, titolo, testo) =>
    testo ? `<section class="mp-block"><h3><span aria-hidden="true">${emoji}</span> ${esc(titolo)}</h3><p>${esc(testo)}</p></section>` : "";
  const interessi = p.interests || [];
  const comuni = new Set(p.shared || []);
  const chips = interessi.length
    ? `<section class="mp-block"><h3><span aria-hidden="true">✨</span> I suoi hobby</h3>
        <div class="mp-chips">${interessi.map((x) => `<span class="mp-chip${comuni.has(x) ? " shared" : ""}">${esc(x)}</span>`).join("")}</div>
        ${(p.shared || []).length ? `<p class="mp-note">In comune con te: ${esc(p.shared.join(", "))}</p>` : ""}
      </section>`
    : "";
  const fatto = (e, k, v) => v ? `<div class="mp-fact"><span aria-hidden="true">${e}</span><b>${esc(k)}</b><span>${esc(String(v))}</span></div>` : "";
  const fatti = [
    fatto("🏙", "Città", p.city),
    p.km !== null && p.km !== undefined ? `<div class="mp-fact"><span aria-hidden="true">🧭</span><b>Distanza</b><span>${p.km <= 1 ? "meno di 1 km" : `${p.km} km`}</span></div>` : "",
    fatto("✨", "Segno zodiacale", segno),
    p.sex ? `<div class="mp-fact"><span aria-hidden="true">👤</span><b>Genere</b><span>${p.sex === "f" ? "Donna" : p.sex === "m" ? "Uomo" : "Non indicato"}</span></div>` : "",
    fatto("🏠", "Città natale", p.hometown),
    fatto("💼", "Lavoro", p.job),
    fatto("🎓", "Formazione", p.education),
    fatto("📏", "Altezza", p.height ? `${p.height} cm` : ""),
    fatto("🏃", "Sport", p.sport),
    fatto("🎓", "Grado di istruzione", p.school),
    fatto("🍷", "Alcol", p.alcohol),
    fatto("🚭", "Fumo", p.smoking),
    fatto("👶", "Figli", p.children),
    fatto("🏡", "Famiglia", p.family),
    fatto("⚖️", "Politica", p.politics),
    fatto("🙏", "Religione", p.religion),
    p.since ? `<div class="mp-fact"><span aria-hidden="true">📅</span><b>Su FUORI dal</b><span>${new Date(Number(p.since)).toLocaleDateString(LOCALES[lang], { month: "long", year: "numeric" })}</span></div>` : "",
  ].join("");

  box.innerHTML = `<button class="x" data-close type="button" aria-label="Chiudi">×</button>
    <button class="back-btn" type="button" data-close aria-label="Indietro">←</button>
    ${media}
    <div class="mp-body">
      ${(p.shared || []).length ? `<div class="mp-shared">💚 Vi piace la stessa cosa: ${esc(p.shared.join(" · "))}</div>` : ""}
      ${blocco("📝", "Si racconta", p.bio)}
      ${blocco("🎯", "Cosa cerca", p.lookingFor)}
      ${blocco("🎪", "Cosa gli piace fare", p.done)}
      ${(p.music || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">🎵</span> Generi musicali preferiti</h3><div class="mp-chips">${p.music.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")}</div></section>` : ""}
      ${(p.languages || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">🗣</span> Lingue</h3><div class="mp-chips">${p.languages.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")}</div></section>` : ""}
      ${fatti ? `<section class="mp-block"><h3><span aria-hidden="true">💡</span> Da sapere su di me</h3><div class="mp-facts">${fatti}</div></section>` : ""}
      ${chips}
      ${(p.photos || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">📸</span> Le sue foto</h3><div class="mp-grid">${p.photos.map((u) => `<button type="button" class="mp-g" data-mp-foto="${esc(u)}"><img src="${esc(u)}" alt="Foto di ${esc(p.name || "persona")}" loading="lazy" decoding="async"></button>`).join("")}</div></section>` : ""}
    </div>
    <div class="mp-actions">
      <button class="mp-act no" type="button" data-mp-act="pass"><span aria-hidden="true">✕</span> Passa</button>
      <button class="mp-act yes" type="button" data-mp-act="like">${CUORE} Mi piace</button>
    </div>`;

  // foto: sinistra indietro, destra avanti; toccare la miniatura la apre grande
  box.querySelectorAll("[data-mp]").forEach((b) => {
    b.onclick = () => {
      if (foto.length < 2) return;
      const d = b.dataset.mp === "next" ? 1 : -1;
      meetPersonFoto = Math.min(foto.length - 1, Math.max(0, meetPersonFoto + d));
      box.querySelectorAll(".mp-foto").forEach((im, k) => im.classList.toggle("on", k === meetPersonFoto));
      box.querySelectorAll(".mp-bars i").forEach((dot, k) => dot.classList.toggle("on", k === meetPersonFoto));
    };
  });
  box.querySelectorAll("[data-mp-foto]").forEach((b) => {
    b.onclick = () => {
      if (typeof vediFoto !== "function") return;
      vediFoto(b.dataset.mpFoto, p.name || "", b.querySelector("img"));
    };
  });
  const like = box.querySelector('[data-mp-act="like"]');
  if (like) like.onclick = () => {
    const idx = meet.persone.findIndex((x) => x.id === p.id);
    if (idx >= 0) { meet.scelto = idx; meet.corrente = p; meet.fotoIdx = 0; }
    hide("meetPerson");
    meetLike();
  };
  const pass = box.querySelector('[data-mp-act="pass"]');
  if (pass) pass.onclick = () => {
    const idx = meet.persone.findIndex((x) => x.id === p.id);
    if (idx >= 0) { meet.scelto = idx; meet.corrente = p; meet.fotoIdx = 0; }
    hide("meetPerson");
    meetPass();
  };
}

/* ---------- scartati e ricomincia ---------- */
let meetResetBusy = false;

async function meetRicomincia() {
  if (meetResetBusy || !device) return;
  meetResetBusy = true;
  try {
    await api("/meet/reset", { method: "POST", body: JSON.stringify({ device }) });
    meet.scelto = 0;
    meet.fotoIdx = 0;
    meet.loaded = false;
    meet.scartati = 0;
    const sn = $("#meetScartatiN");
    if (sn) sn.textContent = "0";
    toast("Fatto: puoi rivedere tutte le persone da capo.");
    await meetLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a ricominciare.");
  } finally {
    meetResetBusy = false;
  }
}

async function apriScartati() {
  const box = $("#meetScartatiBody");
  if (!box) return;
  box.innerHTML = `<p class="hint">Carico le persone…</p>`;
  show("meetScartati");
  await caricaScartati();
}

async function caricaScartati() {
  const box = $("#meetScartatiBody");
  if (!box) return;
  try {
    const d = await api("/meet/passes?device=" + encodeURIComponent(device));
    const list = d.persone || [];
    const n = $("#meetScartatiN");
    if (n) n.textContent = String(list.length);
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">👀</div><b>Nessuno scartato</b><span>Le persone che lasci passare finiscono qui: puoi tornare a decidere quando vuoi.</span>`;
      return;
    }
    box.innerHTML = list.map((p) => `<div class="scart-row" data-s="${esc(p.id)}">
      ${meetAvatar(p)}
      <span class="sr-id"><b>${esc(p.name)}${p.age ? `, ${p.age}` : ""}</b><span>${esc(meetDove(p) || "Zona Catania")}</span></span>
      <span class="sr-act">
        <button type="button" class="sr-like" data-s-like="${esc(p.id)}" aria-label="Mi piace ${esc(p.name || "")}">${CUORE}</button>
        <button type="button" class="sr-keep" data-s-keep="${esc(p.id)}">Lascia</button>
      </span>
    </div>`).join("");
    box.querySelectorAll("[data-s-like]").forEach((b) => {
      b.onclick = () => likeScartato(b.dataset.sLike, list, b);
    });
    box.querySelectorAll("[data-s-keep]").forEach((b) => {
      b.onclick = () => {
        const row = b.closest(".scart-row");
        if (!row) return;
        row.classList.add("via");
        setTimeout(() => row.remove(), 220);
      };
    });
  } catch {
    box.innerHTML = `<p class="hint">Non riesco a caricare gli scartati. Riprova tra poco.</p>`;
  }
}

async function likeScartato(id, list, btn) {
  const p = list.find((x) => x.id === id);
  if (!p) return;
  if (btn) btn.disabled = true;
  try {
    const d = await api("/meet/like", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
    const row = btn && btn.closest(".scart-row");
    if (row) { row.classList.add("via"); setTimeout(() => row.remove(), 220); }
    if (d && d.match) {
      meet.match++;
      const c = $("#meetMatchCount");
      if (c) c.textContent = String(meet.match);
      meet.matchIds = [...new Set([...(meet.matchIds || []), String(p.id)])];
      meetSegnaVisti([p.id]);
      meetAggiornaBadge(0);
      meetWin(p, { nuovo: true });
      clubLoad();
    } else {
      toast("Ciao inviato. Se anche a questa persona piace, sarà un match.");
    }
  } catch (err) {
    if (btn) btn.disabled = false;
    toastErr(err && err.message ? err.message : "Non riesco a mandare il ciao.");
  }
}

/* ---------- i progressi si aprono in una schermata intera ---------- */
(function init705() {
  const pb = $("#profProgressiBtn");
  if (pb) pb.onclick = () => {
    if (typeof caricaMioProfilo === "function") caricaMioProfilo();
    if (typeof clubLoad === "function") clubLoad();
    show("progressi");
  };
})();
/* ---------- v724: hobby, generi musicali e lingue, tanti e senza limite ---------- */
// Nel profilo ognuno sceglie quanti hobby vuole, divisi per categorie comode.
// Si salvano in "interests": così li vedono anche le persone quando fai match
// e i gusti in comune funzionano davvero.
function pulisciGruppi(gruppi) {
  const visti = new Set();
  return gruppi.map((g) => ({
    n: g.n,
    items: g.items.filter(([e, nome]) => {
      const k = String(nome || "").trim();
      if (!k || visti.has(k)) return false;
      visti.add(k);
      return true;
    }).map(([e, nome]) => [e, String(nome).trim()]),
  })).filter((g) => g.items.length);
}

const HOBBY_GRUPPI = pulisciGruppi([
  { n: "Benessere e lifestyle", items: [
    ["💖", "Self love"],     ["🔮", "Astrologia"],     ["🔮", "Tarocchi"],     ["🌼", "Cura di sé"],     ["🧘", "Meditazione"],     ["💄", "Make up"],     ["🧘", "Mindfulness"],     ["🧖", "Sauna"],     ["📈", "Crescita personale"],     ["🧴", "Skincare"],     ["🕯", "Spa"],     ["🦋", "Provare cose nuove"],     ["🧘", "Yoga"],     ["🏃", "Vita attiva"]
  ] },
  { n: "Cibo e bevande", items: [
    ["🍢", "Tour gastronomici"],     ["🍴", "Cibo"],     ["☕", "Caffè"],     ["🥞", "Brunch"],     ["🍺", "Birre artigianali"],     ["🍵", "Tè"],     ["🍷", "Enogastronomia"],     ["🍣", "Sushi"],     ["🧋", "Bubble tea"],     ["🌮", "Street Food"],     ["🫐", "Açaí"],     ["🍗", "BBQ"],     ["🍜", "Pho"],     ["🥗", "Dieta vegana"],     ["🍦", "Gelato"],     ["🍱", "Cibo coreano"],     ["🍜", "Ramen"],     ["🍹", "Cocktail"],     ["🍰", "Dolci"],     ["🍸", "Mocktail"]
  ] },
  { n: "Creatività", items: [
    ["💻", "Freelancer"],     ["🗿", "Tatuaggi"],     ["🖼", "Arte"],     ["💃", "Ballare"],     ["📝", "Poesia"],     ["👟", "Sneakers"],     ["♻️", "Upcycling"],     ["👗", "Moda vintage"],     ["🎤", "A cappella"],     ["🎶", "Coro"],     ["🪄", "Content Creation"],     ["🦸", "Cosplay"],     ["🖍", "Disegnare"],     ["💼", "Imprenditoria"],     ["✈️", "Scambi culturali"],     ["📈", "Investimenti"],     ["📚", "Letteratura"],     ["🎻", "Suonare uno strumento"],     ["🎼", "Scrivere musica"],     ["🖼", "NFT"],     ["🎨", "Pittura"],     ["🏠", "Mercato immobiliare"],     ["🎤", "Cantare"],     ["✍️", "Scrittura"],     ["📷", "Fotografia"],     ["🛠", "Fai da te"],     ["🗣", "Tandem linguistico"],     ["👠", "Moda"],     ["💻", "Blogging"]
  ] },
  { n: "Fandom", items: [
    ["📼", "Cresciute negli anni '90"],     ["🏀", "NBA"],     ["⚾", "MLB"],     ["🎲", "Dungeons & Dragons"],     ["⚡", "Harry Potter"],     ["📖", "Manga"],     ["🦸", "Marvel"],     ["🏰", "Disney"],     ["🦸", "Comic-con"]
  ] },
  { n: "Gaming", items: [
    ["🎮", "Esport"],     ["🎮", "Among Us"],     ["🕹", "Atari"],     ["🎮", "Fortnite"],     ["🏆", "League of Legends"],     ["🕹", "Nintendo"],     ["🎮", "Playstation"],     ["🎮", "Roblox"],     ["🎮", "Xbox"]
  ] },
  { n: "Musica", items: [
    ["🎸", "Band musicali"],     ["🙏", "Musica gospel"],     ["🎸", "Musica rock"],     ["🇯🇵", "J-Pop"],     ["🎤", "Hip hop"],     ["🤠", "Musica country"],     ["🎸", "Musica funk"],     ["🎤", "Grime"],     ["🇬🇧", "Britpop anni '90"],     ["🪘", "Reggaeton"],     ["💻", "Musica elettronica"],     ["🤘", "Heavy metal"],     ["🎤", "Musica trap"],     ["🇰🇷", "K-Pop"],     ["🎵", "Musica"],     ["🎭", "Opera"],     ["💃", "Musica latina"],     ["🪕", "Musica folk"],     ["🔊", "Musica house"],     ["⚡", "EDM"],     ["🎵", "R&B"],     ["🎷", "Jazz"],     ["🔊", "Techno"],     ["🎤", "Musica indie"],     ["🎸", "Musica alternativa"],     ["🎤", "Musica pop"],     ["🎸", "Punk rock"],     ["🎤", "Musica rap"],     ["🎵", "Musica soul"]
  ] },
  { n: "Natura e avventure", items: [
    ["⛵", "Vela"],     ["⛷", "Sci"],     ["🏂", "Snowboarding"],     ["🍹", "Beach bar"],     ["🚤", "Moto d'acqua"],     ["🚶", "Passeggiate"],     ["🤿", "Tuffi"],     ["🚣", "Canottaggio"],     ["🌳", "Natura"],     ["🏄", "Surf"],     ["🐕", "Portare a spasso il cane"],     ["🚗", "Viaggi in auto"],     ["🛋", "Couchsurfing"],     ["🎒", "Backpacking"],     ["🤿", "Immersioni in apnea"],     ["🏔", "Montagna"],     ["🏄", "Paddle Boarding"],     ["🪂", "Parapendio"],     ["🧗", "Arrampicata su roccia"],     ["🧖", "Sauna e terme"],     ["🧺", "Picnic"],     ["✈️", "Viaggiare"],     ["⛺", "Campeggio"],     ["🎣", "Pesca"],     ["🥾", "Trekking"]
  ] },
  { n: "Passatempi da casa", items: [
    ["🎲", "Giochi da tavolo"],     ["💡", "Quiz"],     ["🍳", "Cucina"],     ["🪴", "Giardinaggio"],     ["📺", "Maratona di serie TV"],     ["🏋️", "Allenamento a casa"],     ["🎮", "Videogiochi online"],     ["🛒", "Shopping online"],     ["📚", "Leggere"],     ["🧁", "Pasticceria"]
  ] },
  { n: "Social e contenuti", items: [
    ["🎙", "Podcast"],     ["🎥", "Vlogging"],     ["😂", "Meme"],     ["🌐", "Metaverso"],     ["📌", "Pinterest"],     ["📱", "Social media"],     ["☁️", "SoundCloud"],     ["🎧", "Spotify"],     ["📱", "TikTok"],     ["📺", "Twitch"],     ["🕶", "Realtà virtuale"],     ["▶️", "YouTube"],     ["📸", "Instagram"],     ["🎬", "Netflix"],     ["✖️", "X"],     ["📝", "Scrivere un blog"]
  ] },
  { n: "Sport e fitness", items: [
    ["🏎", "Motorsport"],     ["🏋️", "Crossfit"],     ["🏃", "Atletica"],     ["🎯", "Tiro sportivo"],     ["🏒", "Hockey su ghiaccio"],     ["⚽", "Calcio"],     ["🏏", "Cricket"],     ["🏈", "Football"],     ["🏸", "Badminton"],     ["🥊", "Boxe"],     ["🏉", "Rugby"],     ["🏀", "Pallacanestro"],     ["🎾", "Tennis"],     ["🏹", "Tiro con l'arco"],     ["⚾", "Baseball"],     ["🏎", "Corse automobilistiche"],     ["📣", "Cheerleading"],     ["🐎", "Equitazione"],     ["🏋️", "Palestra"],     ["🤸", "Ginnastica"],     ["🏑", "Hockey"],     ["🏃", "Jogging"],     ["⚽", "Sport"],     ["🏃", "Maratona"],     ["🥋", "Arti marziali"],     ["🎾", "Padel"],     ["🧘", "Pilates"],     ["💃", "Pole dance"],     ["🛹", "Skateboard"],     ["🏓", "Ping Pong"],     ["🏐", "Pallavolo"],     ["🏋️", "Sollevamento pesi"],     ["🤼", "Wrestling"],     ["🚶", "Passeggiare"],     ["🏃", "Corsa"],     ["🤸", "Attività fisica"],     ["🏊", "Nuoto"],     ["🚴", "Ciclismo"],     ["🏐", "Sport da spiaggia"],     ["🏋️", "Lezioni di fitness"],     ["⛸", "Pattinaggio"],     ["🧗", "Arrampicata"]
  ] },
  { n: "TV e film", items: [
    ["🇮🇳", "Bollywood"],     ["👻", "Film Horror"],     ["👽", "Sci-Fi"],     ["😂", "Commedia"],     ["⛩", "Anime"],     ["💥", "Film d'azione"],     ["🎬", "Film d'animazione"],     ["🕵", "Polizieschi"],     ["🎥", "Documentari"],     ["🎭", "Serie drammatiche"],     ["🧙", "Film fantasy"],     ["📻", "Film indipendenti"],     ["📺", "Reality show"],     ["❤️", "Commedie romantiche"],     ["🏀", "Programmi sportivi"],     ["😱", "Thriller"],     ["🇰🇷", "Serie K-drama"],     ["🎬", "Film"]
  ] },
  { n: "Uscire la sera", items: [
    ["🎪", "Festival"],     ["🖼", "Mostre"],     ["🪩", "Discoteca"],     ["🏍", "Moto"],     ["🔑", "Escape room"],     ["🏛", "Musei"],     ["👜", "Acquisti di seconda mano"],     ["🍺", "Bar"],     ["🚗", "Cinema drive-in"],     ["🕺", "Rave"],     ["🎉", "Party"],     ["🛍", "Shopping"],     ["🤣", "Cabaret"],     ["🏠", "Feste in casa"],     ["🚗", "Macchine"],     ["📝", "Serate quiz al pub"],     ["🍻", "Pub"],     ["🎭", "Teatro"],     ["🍹", "Aperitivo"],     ["🖼", "Gallerie d'arte"],     ["🍺", "Tour dei pub"],     ["🎳", "Bowling"],     ["🎬", "Festival cinematografici"],     ["🎸", "Musica dal vivo"],     ["🛼", "Pattinaggio a rotelle"],     ["💨", "Shisha"],     ["🏘", "Sagre di paese"],     ["🎤", "Karaoke"],     ["☕", "Bar hopping"],     ["🐠", "Acquario"],     ["🎭", "Musical"],     ["🎸", "Concerti"],     ["🌃", "Vita notturna"]
  ] },
  { n: "Valori e attivismo", items: [
    ["🤝", "Volontariato"],     ["🌿", "Ambientalismo"],     ["✊", "Attivismo"],     ["⚖️", "Politica"],     ["✊", "Black Lives Matter"],     ["🗳", "Diritti degli elettori"],     ["🌍", "Cambiamento climatico"],     ["🧠", "Sensibilizzazione sulla salute mentale"],     ["🏳️‍🌈", "Diritti LGBTQIA+"],     ["♀️", "Femminismo"],     ["♿", "Diritti delle persone con disabilità"],     ["⚖️", "Parità dei diritti"],     ["⚖️", "Diritti umani"],     ["🧩", "Inclusione sociale"],     ["👥", "Attivismo sociale"],     ["🕊", "Pace nel mondo"],     ["🌱", "Attivismo giovanile"],     ["🏳️‍🌈", "Pride"]
  ] },
  { n: "Animali", items: [
    ["🐶", "Cani"],     ["🐱", "Gatti"],     ["🐴", "Cavalli"],     ["🦎", "Animali esotici"],     ["🐦", "Birdwatching"],     ["🐠", "Acquariofilia"],     ["🐾", "Volontariato al canile"],     ["🐕", "Pet therapy"],     ["🐐", "Fattoria didattica"],     ["🐇", "Conigli e roditori"],     ["🦜", "Pappagalli"],     ["🐢", "Tartarughe"]
  ] },
  { n: "Collezionismo", items: [
    ["📮", "Francobolli"],     ["🪙", "Monete"],     ["🃏", "Carte da collezione"],     ["💿", "Vinili"],     ["📚", "Fumetti"],     ["🧸", "Action figure"],     ["🪨", "Minerali"],     ["✈️", "Modellismo"],     ["📷", "Macchine fotografiche vintage"],     ["⌚", "Orologi"],     ["🎴", "Giochi di carte collezionabili"],     ["🪀", "Oggetti vintage"]
  ] },
  { n: "Lettura e scrittura", items: [
    ["📖", "Romanzi"],     ["🕵️", "Gialli e thriller"],     ["🚀", "Fantascienza"],     ["🐉", "Fantasy"],     ["📝", "Scrittura creativa"],     ["✍️", "Racconti brevi"],     ["📰", "Giornalismo"],     ["🎙️", "Storytelling"],     ["📚", "Libri usati"],     ["🧠", "Saggistica"],     ["💌", "Lettere e diari"],     ["📓", "Bullet journal"]
  ] },
  { n: "Mente e spiritualità", items: [
    ["🧘", "Yoga e meditazione"],     ["🔮", "Cristalli"],     ["🕉️", "Spiritualità orientale"],     ["🌿", "Erboristeria"],     ["🃏", "Tarocchi"],     ["✨", "Manifestazione"],     ["📔", "Diario"],     ["🧠", "Filosofia"],     ["🏛️", "Storia"],     ["🔭", "Astronomia"],     ["🌙", "Rituali e luna"],     ["💫", "Legge dell'attrazione"]
  ] },
  { n: "Casa e fai da te", items: [
    ["🔨", "Falegnameria"],     ["🧵", "Sartoria"],     ["🧶", "Maglia e uncinetto"],     ["🪴", "Piante d'appartamento"],     ["🎨", "Restauro"],     ["💡", "Elettronica fai da te"],     ["🛋️", "Arredamento"],     ["🧹", "Organizzazione casa"],     ["🍳", "Cucina casalinga"],     ["🕯️", "Candele fai da te"],     ["🪟", "Bricolage"],     ["📦", "Riutilizzo creativo"]
  ] },
  { n: "Auto, moto e motori", items: [
    ["🏎️", "Auto sportive"],     ["🏍️", "Moto"],     ["🛵", "Scooter"],     ["🚗", "Auto d'epoca"],     ["🔧", "Meccanica"],     ["🚙", "Fuoristrada"],     ["🏁", "Kart"],     ["🚲", "Cicloturismo"],     ["⛵", "Nautica"],     ["🚤", "Motoscafi"],     ["🛠️", "Tuning"],     ["🚐", "Camper e van"]
  ] }
]);

const MUSICA_GRUPPI = pulisciGruppi([
  { n: "Pop, indie e rock", items: [
    ["🎤", "Pop"],     ["🎤", "Musica pop"],     ["🇮🇹", "Musica italiana"],     ["🎶", "Cantautorato"],     ["🎸", "Indie"],     ["🎸", "Alternative"],     ["🎸", "Rock"],     ["🎸", "Classic rock"],     ["🤘", "Hard rock"],     ["🎸", "Punk"],     ["🎸", "Punk rock"],     ["🤘", "Metal"],     ["🤘", "Heavy metal"],     ["🎸", "Grunge"],     ["🌀", "Psichedelia"],     ["🎹", "Prog"],     ["🎺", "Ska"],     ["🖤", "Emo"],     ["🌫️", "Shoegaze"],     ["🎸", "Math rock"],     ["🌃", "Post-punk"],     ["🎹", "New wave"],     ["🚗", "Garage rock"],     ["🏄", "Surf rock"],     ["✨", "Hyperpop"],     ["🇬🇧", "Britpop"]
  ] },
  { n: "Urban e black", items: [
    ["🎧", "Hip hop"],     ["🎤", "Rap"],     ["🎤", "Trap"],     ["🎤", "Drill"],     ["🎵", "R&B"],     ["🎵", "Soul"],     ["🕺", "Funk"],     ["🪩", "Disco"],     ["✨", "Nu-disco"],     ["🙏", "Gospel"],     ["🎤", "Grime"],     ["🇬🇧", "UK garage"],     ["🎛️", "Boom bap"],     ["📼", "Old school hip hop"],     ["✊", "Conscious rap"],     ["🌙", "Neo soul"],     ["🌊", "Quiet storm"],     ["🔊", "Jersey club"]
  ] },
  { n: "Elettronica e dance", items: [
    ["⚡", "EDM"],     ["🔊", "House"],     ["🔊", "Deep house"],     ["🔊", "Tech house"],     ["🎹", "Techno"],     ["🌌", "Trance"],     ["💥", "Dubstep"],     ["🥁", "Drum and bass"],     ["🎛️", "Breakbeat"],     ["🔊", "Bass house"],     ["⚡", "Hardstyle"],     ["🌆", "Synthwave"],     ["📼", "Vaporwave"],     ["🌌", "Ambient"],     ["🌙", "Lo-fi"],     ["🌊", "Chillout"],     ["🌃", "Downtempo"],     ["🎷", "Trip hop"],     ["🧪", "IDM"],     ["🎛️", "Elettronica"],     ["💃", "Electro swing"],     ["🪩", "Rave"]
  ] },
  { n: "Latino e caraibico", items: [
    ["🪘", "Reggaeton"],     ["💃", "Musica latina"],     ["💃", "Salsa"],     ["💃", "Bachata"],     ["🎺", "Merengue"],     ["🪗", "Cumbia"],     ["💃", "Tango"],     ["🥁", "Samba"],     ["🎸", "Bossa nova"],     ["💃", "Mambo"],     ["🪘", "Rumba"],     ["💃", "Flamenco"],     ["🪗", "Regional Mexicano"],     ["🍑", "Perreo"],     ["🪘", "Dembow"],     ["🪗", "Champeta"],     ["🪗", "Vallenato"],     ["❤️", "Bolero"],     ["🪘", "Son cubano"],     ["🌴", "Reggae"],     ["🔊", "Dub"],     ["🪩", "Dancehall"]
  ] },
  { n: "Jazz, blues e soul", items: [
    ["🎷", "Jazz"],     ["🎺", "Swing"],     ["🎹", "Bebop"],     ["🎸", "Jazz fusion"],     ["🎷", "Smooth jazz"],     ["🎺", "Blues"],     ["🎸", "Delta blues"],     ["🎷", "Chicago blues"],     ["🎹", "Boogie woogie"],     ["🎵", "Rhythm and blues"],     ["🙏", "Gospel choir"],     ["🎤", "Doo-wop"]
  ] },
  { n: "Classica e teatro", items: [
    ["🎻", "Classica"],     ["🎭", "Opera"],     ["🎭", "Lirica"],     ["🎼", "Musica sinfonica"],     ["🎻", "Musica da camera"],     ["🎶", "Corale"],     ["🎬", "Colonne sonore"],     ["🎭", "Musical"],     ["🎼", "Avanguardia"],     ["🎹", "Neoclassica"],     ["🎸", "Opera rock"],     ["⛪", "Musica sacra"]
  ] },
  { n: "Mondo e tradizionale", items: [
    ["🪕", "Folk"],     ["🤠", "Country"],     ["🪕", "Bluegrass"],     ["🎸", "Americana"],     ["🌿", "Celtic"],     ["🎵", "Musica popolare"],     ["🌋", "Musica siciliana"],     ["🎤", "Musica napoletana"],     ["💃", "Tarantella"],     ["🏝️", "Musica sarda"],     ["🌍", "World music"],     ["🪘", "Afrobeats"],     ["🌍", "Afropop"],     ["🎸", "Highlife"],     ["🔊", "Amapiano"],     ["🇰🇷", "K-Pop"],     ["🇯🇵", "J-Pop"],     ["🇨🇳", "C-Pop"],     ["🇮🇳", "Bollywood"],     ["🕌", "Musica araba"],     ["🏛️", "Musica greca"],     ["🇹🇷", "Musica turca"],     ["🪗", "Balcanica"]
  ] },
  { n: "Anni e revival", items: [
    ["🎸", "Anni 60"],     ["🕺", "Anni 70"],     ["🕹️", "Anni 80"],     ["📼", "Anni 90"],     ["💿", "Anni 2000"],     ["🎧", "Anni 2010"],     ["💿", "Vinili"],     ["🔁", "Revival"],     ["🎤", "Cover band"]
  ] }
]);
const LINGUE_GRUPPI = pulisciGruppi([
  { n: "Le più parlate", items: [
    ["🇮🇹", "Italiano"],     ["🇬🇧", "Inglese"],     ["🇪🇸", "Spagnolo"],     ["🇫🇷", "Francese"],     ["🇩🇪", "Tedesco"],     ["🇵🇹", "Portoghese"],     ["🇷🇺", "Russo"],     ["🇨🇳", "Cinese mandarino"],     ["🇸🇦", "Arabo"],     ["🇮🇳", "Hindi"],     ["🇯🇵", "Giapponese"],     ["🇰🇷", "Coreano"],     ["🇧🇩", "Bengalese"],     ["🇮🇩", "Indonesiano"],     ["🇵🇰", "Urdu"],     ["🇹🇷", "Turco"],     ["🇻🇳", "Vietnamita"],     ["🇹🇭", "Thailandese"],     ["🇮🇷", "Persiano"],     ["🇰🇪", "Swahili"]
  ] },
  { n: "Europa", items: [
    ["🇦🇱", "Albanese"],     ["🇳🇱", "Olandese"],     ["🇵🇱", "Polacco"],     ["🇷🇴", "Rumeno"],     ["🇬🇷", "Greco"],     ["🇺🇦", "Ucraino"],     ["🇨🇿", "Ceco"],     ["🇸🇰", "Slovacco"],     ["🇭🇺", "Ungherese"],     ["🇧🇬", "Bulgaro"],     ["🇭🇷", "Croato"],     ["🇷🇸", "Serbo"],     ["🇧🇦", "Bosniaco"],     ["🇸🇮", "Sloveno"],     ["🇱🇹", "Lituano"],     ["🇱🇻", "Lettone"],     ["🇪🇪", "Estone"],     ["🇫🇮", "Finlandese"],     ["🇸🇪", "Svedese"],     ["🇳🇴", "Norvegese"],     ["🇩🇰", "Danese"],     ["🇮🇸", "Islandese"],     ["🇮🇪", "Irlandese"],     ["🏴", "Gallese"],     ["🏴", "Scozzese gaelico"],     ["🇪🇸", "Catalano"],     ["🇪🇸", "Basco"],     ["🇪🇸", "Galiziano"],     ["🇲🇹", "Maltese"],     ["🇱🇺", "Lussemburghese"],     ["🇧🇾", "Bielorusso"],     ["🇲🇰", "Macedone"],     ["🇲🇩", "Moldavo"],     ["🇲🇪", "Montenegrino"],     ["🇬🇪", "Georgiano"],     ["🇦🇲", "Armeno"],     ["🇦🇿", "Azero"],     ["🇹🇷", "Curdo"],     ["🗣️", "Yiddish"],     ["🗣️", "Romani"],     ["🗣️", "Tedesco svizzero"],     ["🗣️", "Alsaziano"],     ["🗣️", "Bretone"],     ["🗣️", "Corso"],     ["🗣️", "Occitano"]
  ] },
  { n: "Regionali italiane", items: [
    ["🇮🇹", "Sardo"],     ["🇮🇹", "Friulano"],     ["🇮🇹", "Ladino"],     ["🇮🇹", "Napoletano"],     ["🇮🇹", "Siciliano"],     ["🇮🇹", "Veneto"],     ["🇮🇹", "Lombardo"],     ["🇮🇹", "Piemontese"],     ["🇮🇹", "Ligure"],     ["🇮🇹", "Emiliano-romagnolo"],     ["🇮🇹", "Toscano"],     ["🇮🇹", "Calabrese"],     ["🇮🇹", "Pugliese"]
  ] },
  { n: "Asia e Pacifico", items: [
    ["🇨🇳", "Cinese cantonese"],     ["🇹🇼", "Cinese taiwanese"],     ["🇲🇳", "Mongolo"],     ["🇳🇵", "Nepalese"],     ["🇱🇰", "Singalese"],     ["🇮🇳", "Tamil"],     ["🇮🇳", "Telugu"],     ["🇮🇳", "Marathi"],     ["🇮🇳", "Gujarati"],     ["🇮🇳", "Punjabi"],     ["🇮🇳", "Kannada"],     ["🇮🇳", "Malayalam"],     ["🇲🇲", "Birmano"],     ["🇰🇭", "Khmer"],     ["🇱🇦", "Lao"],     ["🇲🇾", "Malese"],     ["🇵🇭", "Tagalog"],     ["🇮🇩", "Giavanese"],     ["🇰🇿", "Kazako"],     ["🇺🇿", "Uzbeco"],     ["🇰🇬", "Kirghiso"],     ["🇹🇯", "Tagico"],     ["🇹🇲", "Turkmeno"],     ["🇦🇫", "Pashto"],     ["🇵🇰", "Sindhi"],     ["🇧🇹", "Dzongkha"],     ["🇸🇬", "Hokkien"]
  ] },
  { n: "Africa e Medio Oriente", items: [
    ["🇮🇱", "Ebraico"],     ["🇪🇹", "Amarico"],     ["🇪🇹", "Tigrino"],     ["🇸🇴", "Somalo"],     ["🇳🇬", "Hausa"],     ["🇳🇬", "Yoruba"],     ["🇳🇬", "Igbo"],     ["🇿🇦", "Zulu"],     ["🇿🇦", "Xhosa"],     ["🇿🇦", "Afrikaans"],     ["🇬🇭", "Twi"],     ["🇸🇳", "Wolof"],     ["🇲🇱", "Bambara"],     ["🇷🇼", "Kinyarwanda"],     ["🇿🇼", "Shona"],     ["🇪🇹", "Oromo"],     ["🇩🇿", "Berbero"],     ["🇲🇦", "Tamazight"],     ["🇪🇬", "Arabo egiziano"],     ["🇱🇧", "Arabo levantino"],     ["🇸🇦", "Arabo del Golfo"],     ["🇮🇶", "Arabo iracheno"],     ["🇲🇦", "Darija"],     ["🇮🇷", "Dari"]
  ] },
  { n: "Americhe e Oceania", items: [
    ["🇵🇪", "Quechua"],     ["🇵🇾", "Guarani"],     ["🇲🇽", "Nahuatl"],     ["🇲🇽", "Maya"],     ["🇭🇹", "Creolo haitiano"],     ["🇦🇼", "Papiamento"],     ["🇳🇿", "Maori"],     ["🇺🇸", "Hawaiano"],     ["🇫🇯", "Figiano"],     ["🇼🇸", "Samoano"],     ["🇹🇴", "Tongano"],     ["🇦🇺", "Aborigeno australiano"],     ["🇺🇸", "Lingua dei segni americana"]
  ] },
  { n: "Segni e altre", items: [
    ["🤟", "Lingua dei segni italiana (LIS)"],     ["🤟", "Lingua dei segni francese"],     ["🤟", "Lingua dei segni spagnola"],     ["🤟", "Lingua dei segni tedesca"],     ["🤟", "Lingua dei segni internazionale"],     ["⠿", "Braille"],     ["🌐", "Esperanto"],     ["🏛️", "Latino"],     ["🏛️", "Greco antico"],     ["🕉️", "Sanscrito"],     ["🌍", "Interlingua"],     ["🧏", "Lingua dei segni"],     ["🤲", "Lingua dei segni tattile"]
  ] }
]);

const MUSICA_GENERI = MUSICA_GRUPPI.flatMap((g) => g.items);
const LINGUE = LINGUE_GRUPPI.flatMap((g) => g.items);
function mappaEmoji(gruppi) {
  const m = {};
  for (const g of gruppi) for (const [e, n] of g.items) if (!m[n]) m[n] = e;
  return m;
}
const HOBBY_EMOJI = mappaEmoji(HOBBY_GRUPPI);
const MUSICA_EMOJI = mappaEmoji(MUSICA_GRUPPI);
const LINGUE_EMOJI = mappaEmoji(LINGUE_GRUPPI);

let hobbySel = [];
let hobbyTerm = "";
let hobbyCat = "all";
let musicSel = [];
let lingueSel = [];
const SCELTA_CAT = { music: "all", lingue: "all" };

function paintProfileHobby() {
  const box = $("#profileHobbyChips");
  if (!box) return;
  const list = (person && person.interests) || [];
  const count = $("#profileHobbyCount");
  if (count) count.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Scegli quello che ti piace: così trovi persone con i tuoi stessi gusti.</p>`;
}

function paintProfileMusica() {
  const box = $("#profileMusicChips");
  if (!box) return;
  const list = (person && person.music) || [];
  const c = $("#profileMusicCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Nessun genere scelto: aggiungi quelli che ascolti di più.</p>`;
}

function paintProfileLingue() {
  const box = $("#profileLingueChips");
  if (!box) return;
  const list = (person && person.languages) || [];
  const c = $("#profileLingueCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Aggiungi le lingue che parli.</p>`;
}

function paintProfileScelte() {
  paintProfileMusica();
  paintProfileLingue();
  paintProfileHobby();
}

// ---------- hobby: nessun limite, categorie compatte e righe che scorrono di lato ----------
function apriHobby() {
  if (!person) { openRegister(); return; }
  hobbySel = [...(person.interests || [])];
  hobbyTerm = "";
  hobbyCat = (HOBBY_GRUPPI[0] && HOBBY_GRUPPI[0].n) || "all";
  const inp = $("#hobbySearch");
  if (inp) inp.value = "";
  disegnaHobby();
  show("hobby");
}

function paintHobbyScelti() {
  const count = $("#hobbyCount");
  if (count) count.textContent = String(hobbySel.length);
  const chosen = $("#hobbyChosen");
  if (chosen) {
    chosen.innerHTML = hobbySel.length
      ? hobbySel.map((x) => `<button type="button" class="hb-ch" data-hb-rm="${esc(x)}"><span aria-hidden="true">${HOBBY_EMOJI[x] || "✨"}</span>${esc(x)} <i>×</i></button>`).join("")
      : `<span class="hb-none">Ancora nessun hobby scelto</span>`;
    chosen.querySelectorAll("[data-hb-rm]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hbRm); });
  }
}

function aggiornaHobbyBottoni() {
  document.querySelectorAll("#hobbyGroups [data-hb]").forEach((b) => {
    b.classList.toggle("on", hobbySel.includes(b.dataset.hb));
  });
  paintHobbyScelti();
}

function disegnaHobby() {
  paintHobbyScelti();
  const term = piega(hobbyTerm).trim();
  const attiva = term ? "all" : hobbyCat;
  const cbox = $("#hobbyCats");
  if (cbox) {
    cbox.innerHTML = `<button type="button" class="hb-cat${attiva === "all" ? " on" : ""}" data-hb-cat="all">Tutte</button>` +
      HOBBY_GRUPPI.map((g) => `<button type="button" class="hb-cat${attiva === g.n ? " on" : ""}" data-hb-cat="${esc(g.n)}">${esc(g.n)}</button>`).join("");
    cbox.querySelectorAll("[data-hb-cat]").forEach((b) => {
      b.onclick = () => { hobbyCat = b.dataset.hbCat; disegnaHobby(); };
    });
  }
  const box = $("#hobbyGroups");
  if (!box) return;
  const parti = [];
  for (const g of HOBBY_GRUPPI) {
    if (attiva !== "all" && g.n !== attiva) continue;
    const items = g.items.filter(([, nome]) => !term || piega(nome).includes(term));
    if (!items.length) continue;
    parti.push(`<section class="hb-group">
      <h3>${esc(g.n)}</h3>
      <div class="hb-items hb-rail">${items.map(([e, n]) => `<button type="button" class="hb-item${hobbySel.includes(n) ? " on" : ""}" data-hb="${esc(n)}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`).join("")}</div>
    </section>`);
  }
  box.innerHTML = parti.join("") || `<p class="muted">Nessun hobby trovato. Prova con un'altra parola.</p>`;
  box.querySelectorAll("[data-hb]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hb); });
}

let hobbyBusy = false;
async function toggleHobby(nome) {
  if (!nome || !person || hobbyBusy) return;
  const prima = [...hobbySel];
  if (hobbySel.includes(nome)) hobbySel = hobbySel.filter((x) => x !== nome);
  else hobbySel = hobbySel.concat(nome);
  hobbyBusy = true;
  person.interests = [...hobbySel];
  save(K.person, person);
  aggiornaHobbyBottoni();
  paintProfileHobby();
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, interests: hobbySel }) });
  } catch (err) {
    hobbySel = prima;
    person.interests = [...prima];
    save(K.person, person);
    paintProfileHobby();
    aggiornaHobbyBottoni();
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    hobbyBusy = false;
  }
}

/* ---------- generi musicali e lingue: categorie compatte e righe orizzontali ---------- */
function sceltaDati(tipo) {
  if (tipo === "music") {
    return { gruppi: MUSICA_GRUPPI, sel: musicSel, box: "#musicGroups", cats: "#musicCats", chosen: "#musicChosen", count: "#musicCount", key: "music", emoji: MUSICA_EMOJI, paint: paintProfileMusica, catKey: "music", tipo: "music" };
  }
  return { gruppi: LINGUE_GRUPPI, sel: lingueSel, box: "#lingueGroups", cats: "#lingueCats", chosen: "#lingueChosen", count: "#lingueCount", key: "languages", emoji: LINGUE_EMOJI, paint: paintProfileLingue, catKey: "lingue", tipo: "lingue" };
}

function apriScelta(tipo) {
  if (!person) { openRegister(); return; }
  if (tipo === "music") musicSel = [...(person.music || [])];
  else lingueSel = [...(person.languages || [])];
  const primo = tipo === "music" ? MUSICA_GRUPPI[0] : LINGUE_GRUPPI[0];
  SCELTA_CAT[tipo === "music" ? "music" : "lingue"] = (primo && primo.n) || "all";
  disegnaScelta(tipo);
  show(tipo === "music" ? "music" : "lingue");
}

function paintSceltaScelti(tipo) {
  const d = sceltaDati(tipo);
  const count = $(d.count);
  if (count) count.textContent = String(d.sel.length);
  const chosen = $(d.chosen);
  if (!chosen) return;
  chosen.innerHTML = d.sel.length
    ? d.sel.map((x) => `<button type="button" class="hb-ch" data-sc-rm="${esc(x)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${d.emoji[x] || "✨"}</span>${esc(x)} <i>×</i></button>`).join("")
    : `<span class="hb-none">${tipo === "music" ? "Nessun genere scelto" : "Nessuna lingua scelta"}</span>`;
  chosen.querySelectorAll("[data-sc-rm]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scRm); });
}

function aggiornaSceltaBottoni(tipo) {
  const d = sceltaDati(tipo);
  document.querySelectorAll(`${d.box} [data-sc-item]`).forEach((b) => {
    b.classList.toggle("on", d.sel.includes(b.dataset.scItem));
  });
  paintSceltaScelti(tipo);
}

function disegnaScelta(tipo) {
  const d = sceltaDati(tipo);
  paintSceltaScelti(tipo);
  const attiva = SCELTA_CAT[d.catKey] || "all";
  const cbox = $(d.cats);
  if (cbox) {
    cbox.innerHTML = `<button type="button" class="hb-cat${attiva === "all" ? " on" : ""}" data-sc-cat="all">Tutte</button>` +
      d.gruppi.map((g) => `<button type="button" class="hb-cat${attiva === g.n ? " on" : ""}" data-sc-cat="${esc(g.n)}">${esc(g.n)}</button>`).join("");
    cbox.querySelectorAll("[data-sc-cat]").forEach((b) => {
      b.onclick = () => { SCELTA_CAT[d.catKey] = b.dataset.scCat; disegnaScelta(tipo); };
    });
  }
  const box = $(d.box);
  if (!box) return;
  const parti = [];
  for (const g of d.gruppi) {
    if (attiva !== "all" && g.n !== attiva) continue;
    parti.push(`<section class="hb-group">
      <h3>${esc(g.n)}</h3>
      <div class="hb-items hb-rail">${g.items.map(([e, n]) => `<button type="button" class="hb-item${d.sel.includes(n) ? " on" : ""}" data-sc-item="${esc(n)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`).join("")}</div>
    </section>`);
  }
  box.innerHTML = parti.join("");
  box.querySelectorAll("[data-sc-item]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scItem); });
}

let sceltaBusy = false;
async function toggleScelta(tipo, nome) {
  if (!nome || !person || sceltaBusy) return;
  const d = sceltaDati(tipo);
  const prima = [...d.sel];
  const i = d.sel.indexOf(nome);
  if (i >= 0) d.sel.splice(i, 1); else d.sel.push(nome);
  if (tipo === "music") musicSel = d.sel; else lingueSel = d.sel;
  sceltaBusy = true;
  person[d.key] = [...d.sel];
  save(K.person, person);
  d.paint();
  aggiornaSceltaBottoni(tipo);
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, music: musicSel, languages: lingueSel }) });
  } catch (err) {
    if (tipo === "music") musicSel = prima; else lingueSel = prima;
    person[d.key] = [...prima];
    save(K.person, person);
    d.paint();
    aggiornaSceltaBottoni(tipo);
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    sceltaBusy = false;
  }
}

(function init708() {
  const ib = $("#interestsBtn");
  if (ib) ib.onclick = apriHobby;
  const hs = $("#hobbySearch");
  if (hs) hs.oninput = () => { hobbyTerm = hs.value; disegnaHobby(); };
  const mb = $("#musicBtn");
  if (mb) mb.onclick = () => apriScelta("music");
  const lb = $("#lingueBtn");
  if (lb) lb.onclick = () => apriScelta("lingue");
  if (person) paintProfileScelte();
})();
/* ---------- v710: traduzioni complete (ogni area dell'app) ---------- */
// Qui ci sono le scritte fisse rimaste in italiano: guide, profilo, filtri,
// creazione, dettaglio, benvenuto, autorizzazioni, hobby, musica, lingue,
// opzioni e messaggi di errore. Il traduttore in 66 le applica a tutto il
// testo visibile (e a placeholder e titoli), anche quando la lingua cambia.
const T710 = {
  "FUORI — Cosa ti va di fare oggi?": ["OUTSIDE — What do you feel like doing today?","AFUERA — ¿Qué te apetece hacer hoy?","FORA — O que você tem vontade de fazer hoje?"],
  "Come funziona FUORI?": ["How does OUTSIDE work?","¿Cómo funciona FUERA?","Como funciona o FORA?"],
  "Trovi eventi vicino a te, o crei il tuo e aspetti che si unisca qualcuno. Ogni evento ha data, luogo e chi partecipa.": ["You find events near you, or create your own and wait for someone to join. Each event has a date, place and who participates.","Encuentra eventos cerca de usted o crea los suyos propios y espera a que alguien se una. Cada evento tiene una fecha, lugar y quiénes participan.","Você encontra eventos perto de você ou cria o seu próprio e espera alguém participar. Cada evento tem data, local e quem participa."],
  "Contenuti, testi e marchio protetti: vietata la copia.": ["Contents, texts and trademark protected: copying prohibited.","Contenidos, textos y marcas protegidas: prohibida su copia.","Conteúdos, textos e marcas protegidas: cópia proibida."],
  "Foto vere, di persone vere. Metti il like, commenta, o pubblica tu.": ["Real photos, of real people. Like, comment, or post.","Fotos reales, de personas reales. Me gusta, comenta o publica.","Fotos reais, de pessoas reais. Curta, comente ou poste."],
  "Sì": ["Yes","Sí","Sim"],
  "No": ["No","No","Não"],
  "Tutti i ricordi della community: puoi ordinarli e filtrare.": ["All memories from the community: you can sort and filter them.","Todos los recuerdos de la comunidad: puedes ordenarlos y filtrarlos.","Todas as memórias da comunidade: você pode classificá-las e filtrá-las."],
  "Modifica il ricordo": ["Edit the memory","Editar la memoria","Edite a memória"],
  "Titolo": ["Title","Título","Título"],
  "Descrizione": ["Description","Descripción","Descrição"],
  "Posto": ["Place","Lugar","Lugar"],
  "Attività": ["Activity","Actividad","Atividade"],
  "Categoria": ["Category","Categoría","Categoria"],
  "Organizza": ["Organize","Organizar","Organizar"],
  "In breve (max 140)": ["In short (max 140)","En resumen (máximo 140)","Resumindo (máx. 140)"],
  "Prezzo": ["Price","Precio","Preço"],
  "Gratis": ["Free","Gratis","Livre"],
  "A pagamento": ["For a fee","Por una tarifa","Por uma taxa"],
  "Offerta libera": ["Free offer","Oferta gratuita","Oferta gratuita"],
  "Consumo obbligatorio": ["Mandatory consumption","Consumo obligatorio","Consumo obrigatório"],
  "Tessera ARCI": ["ARCI card","Tarjeta ARCI","Cartão ARCI"],
  "Dove si svolge": ["Where it takes place","Donde se lleva a cabo","Onde acontece"],
  "Di persona": ["In person","En persona","Pessoalmente"],
  "Online": ["Online","En línea","On-line"],
  "Calmo": ["Calm","Calma","Calma"],
  "Sociale": ["Social","Social","Social"],
  "Vivace": ["Lively","Dinámico","Vivaz"],
  "Avventuroso": ["Adventurous","Aventurero","Aventureiro"],
  "Quanto è impegnativo": ["How challenging it is","Que desafiante es","Quão desafiador é"],
  "Facile": ["Easy","Fácil","Fácil"],
  "Medio": ["Medium","Medio","Médio"],
  "Impegnativo": ["Demanding","Demandante","Exigente"],
  "Facile: senza sforzo. Medio: serve un po' di impegno. Impegnativo: ti mette alla prova. Lo vedono anche gli altri prima di partecipare.": ["Easy: effortless. Medium: Takes a little effort. Challenging: puts you to the test. Others see it too before participating.","Fácil: sin esfuerzo. Medio: Requiere un poco de esfuerzo. Desafiante: te pone a prueba. Otros también lo ven antes de participar.","Fácil: sem esforço. Médio: Requer um pouco de esforço. Desafiador: coloca você à prova. Outros também veem antes de participar."],
  "La guida": ["The guide","La guia","O guia"],
  "Esci dalla routine, scopri nuove esperienze e incontra persone nuove.": ["Get out of the routine, discover new experiences and meet new people.","Sal de la rutina, descubre nuevas experiencias y conoce gente nueva.","Saia da rotina, descubra novas experiências e conheça novas pessoas."],
  "FUORI ti permette di trovare eventi, crearne di tuoi e condividere esperienze con persone che hanno i tuoi stessi interessi.": ["FUORI allows you to find events, create your own and share experiences with people who have the same interests as you.","FUORI te permite buscar eventos, crear los tuyos propios y compartir experiencias con personas que tienen los mismos intereses que tú.","O FUORI permite que você encontre eventos, crie os seus próprios e compartilhe experiências com pessoas que têm os mesmos interesses que você."],
  "Crea un evento": ["Create an event","Crear un evento","Crie um evento"],
  "Incontri e Match": ["Meetings and Matches","Reuniones y Partidos","Encontros e Partidas"],
  "Ricordi": ["Memories","Recuerdos","Memórias"],
  "Profilo e progressi": ["Profile and progress","Perfil y progreso","Perfil e progresso"],
  "Assistente AI": ["AI assistant","Asistente de IA","Assistente de IA"],
  "Privacy": ["Privacy","Privacidad","Privacidade"],
  "🏠 HOME – Cosa scegli oggi?": ["🏠 HOME – What do you choose today?","🏠 HOGAR – ¿Qué eliges hoy?","🏠 CASA – O que você escolhe hoje?"],
  "È il punto di partenza. Da qui scegli se creare un evento o partecipare.": ["It's the starting point. From here choose whether to create an event or participate.","Es el punto de partida. Desde aquí elige si deseas crear un evento o participar.","É o ponto de partida. A partir daqui, escolha se deseja criar um evento ou participar."],
  "(pulsante rosso): organizza qualcosa di nuovo e invita altre persone.": ["(red button): Organize something new and invite more people.","(botón rojo): Organiza algo nuevo e invita a más personas.","(botão vermelho): Organize algo novo e convide mais pessoas."],
  "(pulsante blu): scegli una categoria o un'attività e vedi gli eventi in programma vicino a te.": ["(blue button): choose a category or activity and see upcoming events near you.","(botón azul): elija una categoría o actividad y vea los próximos eventos cerca de usted.","(botão azul): escolha uma categoria ou atividade e veja os próximos eventos perto de você."],
  "Come ti senti oggi": ["How do you feel today","¿Cómo te sientes hoy?","Como você se sente hoje"],
  ": una volta al giorno puoi dire il tuo umore e ricevere eventi scelti per te. Se lo chiudi non te lo chiedo più.": [": Once a day you can tell your mood and receive events chosen for you. If you close it I won't ask you again.",": Una vez al día puedes decir tu estado de ánimo y recibir eventos elegidos para ti. Si lo cierras no te lo volveré a preguntar.",": Uma vez por dia você pode informar seu humor e receber eventos escolhidos para você. Se você fechar, não vou perguntar de novo."],
  ": conosci persone con i tuoi interessi. Trovi tutto anche nel pulsante": [": meet people with your interests. You can also find everything in the button",": conoce gente con tus intereses. También puedes encontrar todo en el botón.",": conheça pessoas com seus interesses. Você também pode encontrar tudo no botão"],
  "in basso.": ["below.","abajo.","abaixo."],
  ": scegli il raggio in chilometri dalla tua posizione.": [": Choose the radius in kilometers from your location.",": Elija el radio en kilómetros desde su ubicación.",": Escolha o raio em quilômetros da sua localização."],
  "Categorie": ["Categories","Categorías","Categorias"],
  ": tocchi una categoria e vedi le attività e gli eventi. Toccando un'attività la cerchi; il tasto + crea un evento di quell'attività.": [": Tap a category and see activities and events. By tapping an activity you search for it; the + key creates an event of that activity.",": toque una categoría y vea actividades y eventos. Al tocar una actividad, la busca; la tecla + crea un evento de esa actividad.",": toque em uma categoria e veja atividades e eventos. Ao tocar em uma atividade você a procura; a tecla + cria um evento dessa atividade."],
  ": guarda dove sono gli eventi intorno a te.": [": See where the events are around you.",": Vea dónde están los eventos a su alrededor.",": Veja onde os eventos estão ao seu redor."],
  "Cerca": ["Near","Cerca","Aproximar"],
  ": scrivi il nome di un evento, un posto o un'attività e vedi i risultati.": [": write the name of an event, a place or an activity and see the results.",": escribe el nombre de un evento, un lugar o una actividad y mira los resultados.",": escreva o nome de um evento, local ou atividade e veja os resultados."],
  "➕ CREA UN EVENTO": ["➕ CREATE AN EVENT","➕ CREAR UN EVENTO","➕ CRIE UM EVENTO"],
  "Premi il pulsante rosso": ["Press the red button","Presione el botón rojo","Pressione o botão vermelho"],
  "in home oppure il": ["in home or the","en casa o en","em casa ou no"],
  "al centro in basso.": ["bottom center.","centro inferior.","centro inferior."],
  "Scegli titolo, fotografie, categoria, data, ora, luogo e descrizione. Puoi decidere quanti partecipanti al massimo, chi può entrare (tutti o solo chi approvi tu), l'età minima e massima, il prezzo, se è online e la scadenza delle iscrizioni. Puoi anche ripetere l'evento in più giorni o ogni settimana.": ["Choose title, photographs, category, date, time, location and description. You can decide how many participants maximum, who can enter (everyone or just those you approve), the minimum and maximum age, the price, whether it is online and the registration deadline. You can also repeat the event over multiple days or every week.","Elige título, fotografías, categoría, fecha, hora, ubicación y descripción. Podrás decidir cuántos participantes como máximo, quiénes pueden entrar (todos o sólo los que tú apruebes), la edad mínima y máxima, el precio, si es online y el plazo de inscripción. También puedes repetir el evento durante varios días o cada semana.","Escolha título, fotografias, categoria, data, hora, local e descrição. Você pode decidir quantos participantes máximos, quem pode participar (todos ou apenas aqueles que você aprovar), a idade mínima e máxima, o preço, se é online e o prazo de inscrição. Você também pode repetir o evento em vários dias ou todas as semanas."],
  "Quando lo pubblichi, chi ha gli avvisi attivi riceve una notifica. Se annulli un evento, chi si era iscritto lo viene a sapere.": ["When you publish it, those who have active alerts receive a notification. If you cancel an event, those who signed up will find out.","Cuando lo publicas, quienes tienen alertas activas reciben una notificación. Si cancelas un evento, los que se inscribieron se enterarán.","Ao publicá-lo, quem tem alertas ativos recebe uma notificação. Se você cancelar um evento, quem se inscreveu vai descobrir."],
  "📅 PARTECIPA A UN EVENTO": ["📅 PARTICIPATE IN AN EVENT","📅 PARTICIPAR EN UN EVENTO","📅 PARTICIPE DE UM EVENTO"],
  "Apri un evento per leggere tutti i dettagli: dove, quando, chi c'è, quanto costa e cosa bisogna sapere.": ["Open an event to read all the details: where, when, who is there, how much it costs and what you need to know.","Abre un evento para leer todos los detalles: dónde, cuándo, quién está, cuánto cuesta y qué necesitas saber.","Abra um evento para ler todos os detalhes: onde, quando, quem está, quanto custa e o que você precisa saber."],
  "Tocca": ["Touch","Tocar","Tocar"],
  "(o": ["(or","(o","(ou"],
  "se l'organizzatore approva le richieste). Dopo l'iscrizione si apre la": ["if the organizer approves the requests). After registration, the","si el organizador aprueba las solicitudes). Después del registro, el","se o organizador aprovar as solicitações). Após o registro, o"],
  "chat del gruppo": ["group chat","chat grupal","bate-papo em grupo"],
  ", dove puoi scrivere, mandare figurine e reagire ai messaggi.": [", where you can write, send stickers and react to messages.",", donde puedes escribir, enviar stickers y reaccionar a mensajes.",", onde você pode escrever, enviar adesivos e reagir às mensagens."],
  "Con": ["With","Con","Com"],
  "apri il navigatore per arrivare sul posto. Puoi salvare l'evento nei preferiti con il cuore.": ["open the navigator to get there. You can save the event in your favorites with heart.","abre el navegador para llegar allí. Puedes guardar el evento en tus favoritos con corazón.","abra o navegador para chegar lá. Você pode salvar o evento em seus favoritos com coração."],
  "🗺 MAPPA": ["🗺 MAP","🗺 MAPA","🗺 MAPA"],
  "La mappa mostra gli eventi intorno a te e le persone presenti in zona. Tocca un segnaposto per vedere l'evento o chi partecipa. Puoi filtrare gli eventi da vedere: tutti, solo i preferiti o quelli che scegli tu.": ["The map shows events around you and people in the area. Tap a pin to see the event or who's attending. You can filter the events to see: all, just your favorites or those you choose.","El mapa muestra eventos a su alrededor y a las personas en el área. Toca un pin para ver el evento o quién asistirá. Puedes filtrar los eventos para ver: todos, solo tus favoritos o los que elijas.","O mapa mostra eventos ao seu redor e pessoas na área. Toque em um alfinete para ver o evento ou quem está participando. Você pode filtrar os eventos para ver: todos, apenas os seus favoritos ou aqueles que você escolher."],
  "👥 COMMUNITY": ["👥 COMMUNITY","👥 COMUNIDAD","👥 COMUNIDADE"],
  "Pubblica foto dei tuoi eventi, guarda quelle degli altri, metti like, commenta e rivivi i momenti. Puoi anche segnalare una foto che non va bene.": ["Post photos of your events, look at those of others, like, comment and relive the moments. You can also report a bad photo.","Publica fotos de tus eventos, mira las de otros, dale me gusta, comenta y revive los momentos. También puedes denunciar una mala foto.","Publique fotos dos seus eventos, veja as dos outros, curta, comente e reviva os momentos. Você também pode denunciar uma foto ruim."],
  "In alto trovi": ["At the top you will find","En la parte superior encontrarás","No topo você encontrará"],
  ": gli eventi conclusi negli ultimi 30 giorni. Dopo 30 giorni spariscono da soli, e i più recenti restano in cima.": [": events completed in the last 30 days. After 30 days they disappear on their own, and the most recent ones remain at the top.",": eventos completados en los últimos 30 días. Al cabo de 30 días desaparecen por sí solos, y los más recientes quedan en lo más alto.",": eventos concluídos nos últimos 30 dias. Após 30 dias eles desaparecem por conta própria e os mais recentes permanecem no topo."],
  "💛 INCONTRI E MATCH": ["💛 MEETINGS AND MATCHES","💛 ENCUENTROS Y PARTIDOS","💛 REUNIÕES E JOGOS"],
  "Nella zona": ["In the area","En la zona","Na área"],
  "(in basso) vedi le persone vicino a te e scegli quelle che ti interessano:": ["(bottom) see the people near you and choose the ones you are interested in:","(abajo) vea las personas cercanas a usted y elija las que le interesen:","(parte inferior) veja as pessoas perto de você e escolha aquelas que lhe interessam:"],
  "per passare, il": ["to pass, the","para pasar, el","para passar, o"],
  "cuore": ["Heart","Corazón","Coração"],
  "per dire ciao. Puoi filtrare per chi cerchi, età, distanza e interessi.": ["to say hello. You can filter by who you are looking for, age, distance and interests.","para saludar. Puedes filtrar por quién buscas, edad, distancia e intereses.","para dizer olá. Você pode filtrar por quem procura, idade, distância e interesses."],
  "Quando il ciao è reciproco nasce un": ["When the hello is mutual, a relationship is born","Cuando el saludo es mutuo, nace una relación.","Quando o olá é mútuo, nasce um relacionamento"],
  ". Nella scheda del match scegliete cosa fare insieme (aperitivo, passeggiata, cinema…) e potete aprire la": [". In the match card, choose what to do together (aperitif, walk, cinema...) and you can open the",". En la ficha del partido, elige qué hacer juntos (aperitivo, paseo, cine...) y podrás abrir la",". Na cartela do jogo, escolha o que fazer juntos (aperitivo, passeio, cinema...) e você poderá abrir o"],
  "chat del match": ["match chat","chat de partido","bate-papo de partida"],
  "per parlarvi. Nella scheda": ["to talk to you. In the tab","para hablar contigo. en la pestaña","para falar com você. Na aba"],
  "trovi tutte le conversazioni con i tuoi match.": ["you will find all the conversations with your matches.","Encontrarás todas las conversaciones con tus coincidencias.","você encontrará todas as conversas com seus pares."],
  "Ricevi un avviso quando qualcuno ti sceglie o quando nasce un match.": ["Get an alert when someone chooses you or when a match arises.","Recibe una alerta cuando alguien te elija o cuando surja una coincidencia.","Receba um alerta quando alguém escolher você ou quando surgir uma correspondência."],
  "🕒 RICORDI": ["🕒 MEMORIES","🕒 RECUERDOS","🕒 MEMÓRIAS"],
  "Gli eventi conclusi restano nei ricordi per 30 giorni: puoi vedere chi ha partecipato, le foto e lasciare la tua valutazione. I giudizi aiutano gli altri a scegliere.": ["The completed events remain in your memories for 30 days: you can see who participated, the photos and leave your rating. Judgments help others choose.","Los eventos completados permanecen en tu memoria durante 30 días: puedes ver quién participó, las fotos y dejar tu calificación. Los juicios ayudan a otros a elegir.","Os eventos concluídos ficam na sua memória por 30 dias: você pode ver quem participou, as fotos e deixar sua avaliação. Os julgamentos ajudam os outros a escolher."],
  "PREFERITI": ["FAVORITES","FAVORITOS","FAVORITOS"],
  "Gli eventi che salvi con il cuore li ritrovi qui. Puoi aprirli dal profilo (pulsante": ["The events that you save with your heart can be found here. You can open them from your profile (button","Los eventos que guardas con el corazón los puedes encontrar aquí. Puedes abrirlos desde tu perfil (botón","Os eventos que você salva com o coração podem ser encontrados aqui. Você pode abri-los no seu perfil (botão"],
  ") oppure dalla tessera con il cuore tra le categorie in home.": [") or from the card with the heart among the categories on the home page.",") o desde la tarjeta con el corazón entre las categorías de la página de inicio.",") ou do cartão com o coração entre as categorias da página inicial."],
  "👤 PROFILO, PUNTI E TROFEI": ["👤 PROFILE, POINTS AND TROPHIES","👤 PERFIL, PUNTOS Y TROFEOS","👤 PERFIL, PONTOS E TROFÉUS"],
  "Completa il profilo con foto, età, genere, bio e interessi. La": ["Complete your profile with photo, age, gender, bio and interests. There","Completa tu perfil con foto, edad, sexo, biografía e intereses. Allá","Complete seu perfil com foto, idade, sexo, biografia e interesses. Lá"],
  "verifica del viso": ["face check","chequeo facial","verificação facial"],
  "conferma che la foto è davvero tua: serve per partecipare e organizzare eventi.": ["confirm that the photo is really yours: it is used to participate and organize events.","Confirma que la foto es realmente tuya: se utiliza para participar y organizar eventos.","confirme se a foto é realmente sua: ela serve para participar e organizar eventos."],
  "Dentro": ["In","En","Em"],
  "trovi il tuo livello (da Curioso a Leggenda FUORI), i punti, i giorni di fila, le missioni del giorno, i trofei e le statistiche delle tue foto.": ["you find your level (from Curious to Legend OUT), points, days in a row, missions of the day, trophies and statistics of your photos.","encuentras tu nivel (de Curioso a Leyenda FUERA), puntos, días seguidos, misiones del día, trofeos y estadísticas de tus fotos.","você encontra seu nível (de Curious a Legend OUT), pontos, dias seguidos, missões do dia, troféus e estatísticas de suas fotos."],
  "Guadagni punti dicendo ciao, facendo match, scrivendo ai match, scegliendo un'idea insieme, creando o frequentando eventi e pubblicando foto.": ["You earn points by saying hello, making matches, writing to matches, choosing an idea together, creating or attending events and posting photos.","Obtienes puntos saludando, haciendo coincidencias, escribiendo a coincidencias, eligiendo una idea juntos, creando o asistiendo a eventos y publicando fotos.","Você ganha pontos cumprimentando, fazendo combinações, escrevendo para partidas, escolhendo uma ideia juntos, criando ou participando de eventos e postando fotos."],
  "✨ ASSISTENTE AI": ["✨ AI ASSISTANT","✨ ASISTENTE DE IA","✨ ASSISTENTE DE IA"],
  "Tocca la mascotte in basso a destra (o la faccina) per parlare con l'assistente. Puoi scrivere o usare la voce.": ["Tap the mascot in the bottom right (or the smiley face) to talk to the assistant. You can write or use your voice.","Toca la mascota en la parte inferior derecha (o la carita sonriente) para hablar con el asistente. Puedes escribir o usar tu voz.","Toque no mascote no canto inferior direito (ou no rosto sorridente) para falar com o assistente. Você pode escrever ou usar sua voz."],
  "L'assistente risponde sugli eventi veri della tua zona, sul meteo del posto dove sei, su come si usa FUORI. Se non ci sono eventi vicino a te, te lo dice: non inventa.": ["The assistant responds on real events in your area, on the weather where you are, on how to use OUTSIDE. If there are no events near you, it tells you: it doesn't invent.","El asistente responde sobre eventos reales en tu área, sobre el clima donde te encuentras, sobre cómo usar FUERA. Si no hay eventos cerca de ti te dice: no inventa.","O assistente responde sobre acontecimentos reais na sua região, sobre o clima onde você está, sobre como usar o OUTSIDE. Se não há eventos perto de você, ele te diz: não inventa."],
  "🔔 NOTIFICHE": ["🔔 NOTIFICATIONS","🔔 NOTIFICACIONES","🔔 NOTIFICAÇÕES"],
  "Tocca il campanello in alto per vedere gli avvisi nell'app: eventi che stanno per iniziare, nuove iscrizioni, messaggi, match e persone interessate a te.": ["Tap the bell at the top to see alerts in the app: upcoming events, new registrations, messages, matches and people interested in you.","Toca la campana en la parte superior para ver alertas en la aplicación: próximos eventos, nuevos registros, mensajes, coincidencias y personas interesadas en ti.","Toque no sino na parte superior para ver alertas no app: próximos eventos, novas inscrições, mensagens, matches e pessoas interessadas em você."],
  "attivi gli avvisi anche fuori dall'app (quando è chiusa). Puoi gestirli o spegnerli dalle autorizzazioni del telefono.": ["enable alerts even outside the app (when it is closed). You can manage or turn them off from your phone's permissions.","habilite alertas incluso fuera de la aplicación (cuando esté cerrada). Puedes administrarlos o desactivarlos desde los permisos de tu teléfono.","habilite alertas mesmo fora do aplicativo (quando ele estiver fechado). Você pode gerenciá-los ou desativá-los nas permissões do seu telefone."],
  "🔒 PRIVACY E AUTORIZZAZIONI": ["🔒 PRIVACY AND AUTHORIZATIONS","🔒 PRIVACIDAD Y AUTORIZACIONES","🔒 PRIVACIDADE E AUTORIZAÇÕES"],
  "Puoi consultare le condizioni di utilizzo, l'informativa sulla privacy e gestire le autorizzazioni dalle impostazioni.": ["You can consult the terms of use, the privacy policy and manage permissions from the settings.","Puedes consultar los términos de uso, la política de privacidad y gestionar los permisos desde la configuración.","Você pode consultar os termos de uso, a política de privacidade e gerenciar as permissões nas configurações."],
  ": per trovare eventi e persone vicino a te e dirti il meteo giusto.": [": to find events and people near you and tell you the right weather.",": para encontrar eventos y personas cerca de usted y decirle el clima adecuado.",": para encontrar eventos e pessoas perto de você e informar o clima certo."],
  ": per scattare foto e verificare il profilo.": [": To take photos and check your profile.",": Para tomar fotos y consultar tu perfil.",": Para tirar fotos e verificar seu perfil."],
  "Galleria": ["Gallery","Galería","Galeria"],
  ": per caricare le tue fotografie.": [": to upload your photographs.",": para subir tus fotografías.",": para enviar suas fotografias."],
  ": per usare l'assistente a voce.": [": to use the voice assistant.",": para utilizar el asistente de voz.",": para usar o assistente de voz."],
  ": per ricevere aggiornamenti su eventi, messaggi, match e partecipazioni.": [": to receive updates on events, messages, matches and participations.",": para recibir actualizaciones sobre eventos, mensajes, partidos y participaciones.",": para receber atualizações sobre eventos, mensagens, partidas e participações."],
  "Ogni autorizzazione viene chiesta quando serve. Puoi gestirla anche dalle impostazioni del telefono.": ["Each authorization is requested when needed. You can also manage it from your phone settings.","Cada autorización se solicita cuando es necesario. También puedes gestionarlo desde la configuración de tu teléfono.","Cada autorização é solicitada quando necessário. Você também pode gerenciá-lo nas configurações do telefone."],
  "I tuoi dati vengono trattati secondo l'informativa sulla privacy e i consensi prestati.": ["Your data is processed according to the privacy policy and the consents given.","Tus datos son tratados según la política de privacidad y los consentimientos prestados.","Os seus dados são tratados de acordo com a política de privacidade e os consentimentos dados."],
  "FUORI è il tuo spazio per uscire, conoscere persone e vivere esperienze nuove.": ["OUTSIDE is your space to go out, meet people and have new experiences.","OUTSIDE es tu espacio para salir, conocer gente y vivir nuevas experiencias.","FORA é o seu espaço para sair, conhecer pessoas e ter novas experiências."],
  "Non serve sapere già con chi andare. Basta sapere cosa ti va di fare!": ["You don't need to already know who to go with. You just need to know what you want to do!","No es necesario que ya sepas con quién ir. ¡Solo necesitas saber lo que quieres hacer!","Você não precisa já saber com quem ir. Você só precisa saber o que quer fazer!"],
  "Questa foto non va bene: qui serve una foto vera del tuo viso, scattata a te. Caricala e verifica il viso per creare o partecipare agli eventi.": ["This photo is not good: what you need here is a real photo of your face, taken of you. Upload it and verify your face to create or participate in events.","Esta foto no es buena: lo que necesitas aquí es una foto real de tu cara, tomada de ti. Súbelo y verifica tu rostro para crear o participar en eventos.","Essa foto não é boa: o que você precisa aqui é de uma foto real do seu rosto, tirada de você. Faça upload e verifique seu rosto para criar ou participar de eventos."],
  "Ariete": ["Aries","Aries","Áries"],
  "Toro": ["Taurus","Tauro","Touro"],
  "Gemelli": ["Gemini","Géminis","Gêmeos"],
  "Cancro": ["Cancer","Cáncer","Câncer"],
  "Leone": ["Leo","Leo","Leão"],
  "Vergine": ["Virgo","Virgo","Virgem"],
  "Bilancia": ["Libra","Libra","Libra"],
  "Scorpione": ["Scorpio","Escorpio","Escorpião"],
  "Sagittario": ["Sagittarius","Sagitario","Sagitário"],
  "Capricorno": ["Capricorn","Capricornio","Capricórnio"],
  "Acquario": ["Aquarium","Acuario","Aquário"],
  "Pesci": ["Pisces","Piscis","Peixes"],
  "0 su 10": ["0 out of 10","0 de 10","0 de 10"],
  "Mai": ["Never","Nunca","Nunca"],
  "Ogni tanto": ["Every now and again","De vez en cuando","De vez em quando"],
  "Regolarmente": ["Regularly","Regularmente","Regularmente"],
  "Ogni giorno": ["Everyday","Cada día","Diariamente"],
  "Scuola media": ["Middle school","Escuela secundaria","Escola secundária"],
  "Scuola superiore": ["High school","Escuela secundaria","Ensino médio"],
  "Laurea triennale": ["Three-year degree","Licenciatura de tres años","Graduação de três anos"],
  "Laurea magistrale": ["Master's degree","Maestría","Mestrado"],
  "Master": ["Master","Maestro","Mestre"],
  "Dottorato": ["Doctorate","Doctorado","Doutorado"],
  "Altro": ["Other","Otro","Outro"],
  "Non bevo": ["I don't drink","Yo no bebo","Eu não bebo"],
  "A volte": ["Sometimes","A veces","Às vezes"],
  "Spesso": ["Often","A menudo","Muitas vezes"],
  "Non fumo": ["I don't smoke","Yo no fumo","Eu não fumo"],
  "Fumatore occasionale": ["Occasional smoker","Fumador ocasional","Fumante ocasional"],
  "Fumatore": ["Smoker","Fumador","Fumante"],
  "Sto smettendo": ["I'm quitting","Estoy renunciando","Estou desistindo"],
  "Svapo": ["I vape","Yo vapeo","Eu vaporizo"],
  "Non ho figli": ["I don't have children","No tengo hijos","Eu não tenho filhos"],
  "Ho figli": ["I have children","Tengo hijos","Eu tenho filhos"],
  "Voglio figli": ["I want children","Quiero hijos","Eu quero filhos"],
  "Non voglio figli": ["I don't want children","No quiero hijos","Eu não quero filhos"],
  "Forse un giorno": ["Maybe one day","Tal vez algún día","Talvez um dia"],
  "Vivo da solo/a": ["I live alone","Vivo solo","Eu moro sozinho"],
  "Con i miei genitori": ["With my parents","Con mis padres","Com meus pais"],
  "Con coinquilini": ["With roommates","Con compañeros de cuarto","Com colegas de quarto"],
  "Con il mio partner": ["With my partner","Con mi pareja","Com meu parceiro"],
  "Con figli": ["With children","Con niños","Com crianças"],
  "Apolitico/a": ["Apolitical","Apolítico","Apolítico"],
  "Sinistra": ["Left","Izquierda","Esquerda"],
  "Centro-sinistra": ["Centre-left","Centro izquierda","Centro-esquerda"],
  "Centro": ["Center","Centro","Centro"],
  "Centro-destra": ["Centre-right","Centro derecha","Centro-direita"],
  "Destra": ["Right","Bien","Certo"],
  "Cattolicesimo": ["Catholicism","Catolicismo","Catolicismo"],
  "Cristianesimo": ["Christianity","Cristianismo","Cristandade"],
  "Islam": ["Islam","Islam","Islão"],
  "Ebraismo": ["Judaism","Judaísmo","Judaísmo"],
  "Buddismo": ["Buddhism","Budismo","Budismo"],
  "Induismo": ["Hinduism","Hinduismo","Hinduísmo"],
  "Ateo/a": ["Atheist","Ateo","Ateu"],
  "Agnosticismo": ["Agnosticism","Agnosticismo","Agnosticismo"],
  "Spirituale": ["Spiritual","Espiritual","Espiritual"],
  "Statistiche": ["Statistics","Estadística","Estatísticas"],
  "Curioso": ["Curious","Curioso","Curioso"],
  "🔥 0 giorni di fila": ["🔥 0 days in a row","🔥 0 días seguidos","🔥 0 dias seguidos"],
  "0 pt": ["0 pts","0 puntos","0 pontos"],
  "Cambia la foto": ["Change your photo","Cambia la foto","Alterar a foto"],
  "Scegli come prendere la nuova foto del viso.": ["Choose how to take your new face photo.","Elige cómo tomar la nueva foto de tu cara.","Escolha como tirar a nova foto do seu rosto."],
  "📸 Scatta una foto": ["📸 Take a photo","📸 Toma una foto","📸 Tire uma foto"],
  "🖼 Scegli dalla galleria": ["🖼 Choose from the gallery","🖼 Elige de la galería","🖼 Escolha na galeria"],
  "Foto da verificare": ["Photos to check","Fotos para comprobar","Fotos para conferir"],
  "Solo le foto che aspettano ancora la verifica del viso. Quelle già verificate non compaiono.": ["Only photos still waiting for face verification. Those already verified do not appear.","Sólo las fotos aún esperan verificación facial. Los ya verificados no aparecen.","Apenas fotos ainda aguardando verificação facial. Os já verificados não aparecem."],
  "Tutti · 18–99 anni · Tutta la zona": ["Everyone · 18–99 years old · Entire area","Todos · 18–99 años · Toda el área","Todos · De 18 a 99 anos · Área inteira"],
  "18–99 anni": ["18–99 years","18–99 años","18–99 anos"],
  "5 km": ["5km","5km","5 km"],
  "10 km": ["10km","10 kilómetros","10km"],
  "25 km": ["25km","25 kilómetros","25 km"],
  "50 km": ["50km","50km","50km"],
  "Numeri delle altre persone. Tu e l'assistente restate fuori; una persona conta una volta sola anche se cambia telefono.": ["Other people's numbers. You and the assistant stay outside; a person only counts once even if they change their phone.","Los números de otras personas. Usted y el asistente se quedan afuera; una persona solo cuenta una vez incluso si cambia de teléfono.","Números de outras pessoas. Você e o assistente ficam do lado de fora; uma pessoa só conta uma vez, mesmo que troque de telefone."],
  "7 giorni": ["7 days","7 dias","7 dias"],
  "30 giorni": ["30 days","30 dias","30 dias"],
  "Tutte le persone in un posto solo: dentro puoi ordinarle e filtrare per foto e verifica.": ["All the people in one place: inside you can sort and filter by photo and verification.","Todas las personas en un solo lugar: dentro podrás ordenar y filtrar por foto y verificación.","Todas as pessoas em um só lugar: dentro você pode classificar e filtrar por foto e verificação."],
  "Aggiorna adesso": ["Update now","Actualizar ahora","Atualizar agora"],
  "Come si riattiva": ["How to reactivate","Cómo reactivar","Como reativar"],
  "Leggi nella guida": ["Read in the guide","Leer en la guía","Leia no guia"],
  "Avvisi": ["Notices","Avisos","Avisos"],
  "Quello che succede mentre non guardi l'app: messaggi, richieste, eventi che cominciano.": ["What happens while you're not looking at the app: messages, requests, events that start.","Qué sucede mientras no estás mirando la aplicación: mensajes, solicitudes, eventos que comienzan.","O que acontece enquanto você não está olhando o app: mensagens, solicitações, eventos que iniciam."],
  "■ Ferma la voce": ["■ Stop the voice","■ Detener la voz","■ Pare a voz"],
  "Scrivi": ["You write","Tu escribes","Você escreve"],
  "Conversa": ["Converse","Conversar","Conversar"],
  "Tocca per iniziare: ti ascolto, rispondo e resto in ascolto.": ["Tap to start: I listen to you, I answer and I stay listening.","Toca para empezar: te escucho, respondo y me quedo escuchando.","Toque para começar: eu escuto você, atendo e fico ouvindo."],
  "Pizzica e allontana con due dita per arrivare fino al mondo intero: la mappa si adatta da sola a dove sei.": ["Pinch and pull away with two fingers to reach across the entire world: the map adapts itself to where you are.","Pellizca y retira con dos dedos para recorrer todo el mundo: el mapa se adapta a tu ubicación.","Aperte e afaste com dois dedos para alcançar o mundo inteiro: o mapa se adapta ao local onde você está."],
  "Trova quello giusto": ["Find the right one","Encuentra el correcto","Encontre o caminho certo"],
  "Momento della giornata": ["Time of day","Hora del día","Hora do dia"],
  "Qualsiasi momento": ["Any time","En cualquier momento","A qualquer momento"],
  "☀️ Mattina": ["☀️ Morning","☀️ mañana","☀️ Manhã"],
  "🌤 Pomeriggio": ["🌤 Afternoon","🌤 Tarde","🌤 Tarde"],
  "🍸 Sera": ["🍸 Evening","🍸 Noche","🍸 Noite"],
  "🌙 Notte": ["🌙 Night","🌙 Noche","🌙 Noite"],
  "Luogo": ["Place","Lugar","Lugar"],
  "💻 Online": ["💻 Online","💻 En línea","💻 On-line"],
  "📍 Di persona": ["📍 In person","📍En persona","📍 Pessoalmente"],
  "Data": ["Date","Fecha","Data"],
  "In arrivo": ["Coming soon","Muy pronto","Em breve"],
  "Inizio imminente": ["Start imminent","Inicio inminente","Início iminente"],
  "Oggi": ["Today","Hoy","Hoje"],
  "Fine settimana": ["Weekend","Fin de semana","Fim de semana"],
  "Prossima settimana": ["Next week","La próxima semana","Próxima semana"],
  "Prossimo fine settimana": ["Next weekend","El próximo fin de semana","Próximo fim de semana"],
  "Scegli data": ["Choose date","Elige fecha","Escolha a data"],
  "Qualsiasi dimensione": ["Any size","Cualquier tamaño","Qualquer tamanho"],
  "Qualsiasi prezzo": ["Any price","Cualquier precio","Qualquer preço"],
  "Cancella tutto": ["Delete everything","Borrar todo","Exclua tudo"],
  "Applica filtri": ["Apply filters","Aplicar filtros","Aplicar filtros"],
  "Perché annulli l'evento?": ["Why are you canceling the event?","¿Por qué cancelas el evento?","Por que você está cancelando o evento?"],
  "Il motivo arriva a tutti gli iscritti, anche a chi l'aveva salvato. Senza motivo non si annulla.": ["The reason reaches all the members, even those who had saved it. It cannot be canceled without a reason.","El motivo llega a todos los integrantes, incluso a aquellos que lo habían salvado. No se puede cancelar sin motivo.","O motivo atinge todos os integrantes, mesmo aqueles que o salvaram. Não pode ser cancelado sem motivo."],
  "Annulla l'evento e avvisa tutti": ["Cancel the event and notify everyone","Cancelar el evento y notificar a todos","Cancele o evento e avise a todos"],
  "Installa dalla schermata home": ["Install from the home screen","Instalar desde la pantalla de inicio","Instalar a partir da tela inicial"],
  "Segnalazioni": ["Reports","Informes","Relatórios"],
  "Età minima": ["Minimum age","Edad mínima","Idade mínima"],
  "Età massima": ["Maximum age","Edad máxima","Idade máxima"],
  "Per esempio: piove e lo spostiamo a domenica": ["For example: it rains and we move it to Sunday","Por ejemplo: llueve y lo trasladamos al domingo","Por exemplo: chove e mudamos para domingo"],
  "Self love": ["Self love","Amor propio","Amor próprio"],
  "Make up": ["Make-up","Maquillaje","Maquilhagem"],
  "Crescita personale": ["Personal growth","Crecimiento personal","Crescimento pessoal"],
  "Provare cose nuove": ["Try new things","Probar cosas nuevas","Experimentar coisas novas"],
  "Vita attiva": ["Active life","Vida activa","Vida ativa"],
  "Tour gastronomici": ["Food tours","Tours gastronómicos","Passeios gastronômicos"],
  "Caffè": ["Coffee","Café","Café"],
  "Birre artigianali": ["Craft beers","Cervezas artesanales","Cervejas artesanais"],
  "Tè": ["Tea","Té","Chá"],
  "Bubble tea": ["Bubble tea","Té de burbujas","Chá de bolhas"],
  "Street Food": ["Street Food","Comida callejera","Comida de rua"],
  "Açaí": ["Acai","Acaí","Açaí"],
  "Dieta vegana": ["Vegan diet","Dieta vegana","Dieta vegana"],
  "Cibo coreano": ["Korean food","Comida coreana","Comida coreana"],
  "Moda vintage": ["Vintage fashion","Moda vintage","Moda vintage"],
  "A cappella": ["A cappella","A capella","A capela"],
  "Content Creation": ["Content Creation","Creación de contenido","Criação de Conteúdo"],
  "Scambi culturali": ["Cultural exchanges","Intercambios culturales","Intercâmbios culturais"],
  "Suonare uno strumento": ["Play an instrument","Tocar un instrumento","Toque um instrumento"],
  "Scrivere musica": ["Writing music","Escribir música","Escrevendo música"],
  "Mercato immobiliare": ["Real estate market","Mercado inmobiliario","Mercado imobiliário"],
  "Fai da te": ["Do it yourself","Hazlo tu mismo","Faça você mesmo"],
  "Tandem linguistico": ["Language tandem","Tándem lingüístico","Tandem linguístico"],
  "Dungeons & Dragons": ["Dungeons & Dragons","Dragones y Mazmorras","Masmorras e Dragões"],
  "Harry Potter": ["Harry Potter","Harry Potter","Harry Potter"],
  "Among Us": ["Among Us","Among Us","Among Us"],
  "League of Legends": ["League of Legends","League of Legends","League of Legends"],
  "Band musicali": ["Musical bands","Bandas musicales","Bandas musicais"],
  "Hip hop": ["Hip hop","Hip-hop","Hip-hop"],
  "Britpop anni '90": ["90s Britpop","Pop británico de los 90","Britpop dos anos 90"],
  "Heavy metal": ["Heavy metal","Heavy metal","Heavy metal"],
  "R&B": ["R&B","R&B","R&B"],
  "Punk rock": ["Punk rock","Punk-rock","Punk rock"],
  "Beach bar": ["Beach bar","Chiringuito","Barra de praia"],
  "Moto d'acqua": ["Jet ski","Moto acuática","Esqui a jato"],
  "Portare a spasso il cane": ["Take the dog for a walk","Sacar al perro a pasear","Leve o cachorro para passear"],
  "Viaggi in auto": ["Travel by car","Viajar en coche","Viajar de carro"],
  "Immersioni in apnea": ["Free diving","Buceo libre","Mergulho livre"],
  "Paddle Boarding": ["Paddle Boarding","Paddle Surf","Paddle Boarding"],
  "Arrampicata su roccia": ["Rock climbing","Escalada de roca","Escalada"],
  "Sauna e terme": ["Sauna and spa","Sauna y spa","Sauna e spa"],
  "Maratona di serie TV": ["TV series marathon","Maratón de series de televisión","Maratona de séries de TV"],
  "Allenamento a casa": ["Home training","Entrenamiento en casa","Treinamento em casa"],
  "Videogiochi online": ["Online video games","Videojuegos en línea","Videogames on-line"],
  "Shopping online": ["Online shopping","Compras en línea","Compras on-line"],
  "Social media": ["Social media","Redes sociales","Redes sociais"],
  "Realtà virtuale": ["Virtual reality","Realidad virtual","Realidade virtual"],
  "Scrivere un blog": ["Write a blog","Escribir un blog","Escreva um blog"],
  "Tiro sportivo": ["Sports shooting","Tiro deportivo","Tiro esportivo"],
  "Hockey su ghiaccio": ["Ice hockey","Hockey sobre hielo","Hóquei no gelo"],
  "Tiro con l'arco": ["Archery","Tiro al arco","Tiro com arco"],
  "Corse automobilistiche": ["Car racing","Carreras de autos","Corridas de carros"],
  "Arti marziali": ["Martial arts","Artes marciales","Artes marciais"],
  "Pole dance": ["Pole dance","Pole dance","Pole dance"],
  "Ping Pong": ["Table tennis","Tenis de mesa","Tênis de mesa"],
  "Sollevamento pesi": ["Weightlifting","Levantamiento de pesas","Halterofilismo"],
  "Attività fisica": ["Physical activity","Actividad fisica","Atividade física"],
  "Sport da spiaggia": ["Beach sports","Deportes de playa","Esportes de praia"],
  "Lezioni di fitness": ["Fitness lessons","Lecciones de fitness","Aulas de fitness"],
  "Film Horror": ["Horror Movies","Películas de terror","Filmes de terror"],
  "Film d'azione": ["Action movie","Película de acción","Filme de ação"],
  "Film d'animazione": ["Animated films","Peliculas animadas","Filmes de animação"],
  "Serie drammatiche": ["Drama series","Serie dramática","Série dramática"],
  "Film fantasy": ["Fantasy films","Películas de fantasía","Filmes de fantasia"],
  "Film indipendenti": ["Independent films","Películas independientes","Filmes independentes"],
  "Reality show": ["Reality shows","Reality shows","Reality shows"],
  "Commedie romantiche": ["Romantic comedies","Comedias romanticas","Comédias românticas"],
  "Programmi sportivi": ["Sports programs","Programas deportivos","Programas esportivos"],
  "Serie K-drama": ["K-drama series","Serie de dramas coreanos","Série de drama K"],
  "Escape room": ["Escape rooms","Salas de escape","Salas de fuga"],
  "Acquisti di seconda mano": ["Second hand purchases","Compras de segunda mano","Compras de segunda mão"],
  "Cinema drive-in": ["Drive-in cinema","Autocine","Cinema drive-in"],
  "Feste in casa": ["Home parties","Fiestas en casa","Festas em casa"],
  "Serate quiz al pub": ["Quiz evenings at the pub","Tardes de concursos en el pub","Noites de quiz no pub"],
  "Gallerie d'arte": ["Art galleries","Galerías de arte","Galerias de arte"],
  "Tour dei pub": ["Pub crawls","Rutas de bares","Rastreamento de pub"],
  "Festival cinematografici": ["Film festivals","Festivales de cine","Festivais de cinema"],
  "Musica dal vivo": ["Live music","Musica en vivo","Música ao vivo"],
  "Pattinaggio a rotelle": ["Roller skating","Patinaje sobre ruedas","Patinação"],
  "Sagre di paese": ["Town festivals","Fiestas de la ciudad","Festivais da cidade"],
  "Bar hopping": ["Bar hopping","Ruta de bares","Tour de bares"],
  "Vita notturna": ["Nightlife","Vida nocturna","Vida noturna"],
  "Black Lives Matter": ["Black Lives Matter","Black Lives Matter","Black Lives Matter"],
  "Diritti degli elettori": ["Voters' rights","Derechos de los votantes","Direitos dos eleitores"],
  "Cambiamento climatico": ["Climate change","Cambio climático","Mudanças climáticas"],
  "Sensibilizzazione sulla salute mentale": ["Mental health awareness","Concientización sobre la salud mental","Conscientização sobre saúde mental"],
  "Diritti LGBTQIA+": ["LGBTQIA+ rights","Derechos LGBTQIA+","Direitos LGBTQIA+"],
  "Diritti delle persone con disabilità": ["Rights of people with disabilities","Derechos de las personas con discapacidad","Direitos das pessoas com deficiência"],
  "Parità dei diritti": ["Equal rights","Derechos iguales","Direitos iguais"],
  "Diritti umani": ["Human rights","Derechos humanos","Direitos humanos"],
  "Inclusione sociale": ["Social inclusion","Inclusión social","Inclusão social"],
  "Attivismo sociale": ["Social activism","Activismo social","Ativismo social"],
  "Pace nel mondo": ["Peace in the world","Paz en el mundo","Paz no mundo"],
  "Attivismo giovanile": ["Youth activism","Activismo juvenil","Ativismo juvenil"],
  "Colonne sonore": ["Soundtracks","Bandas sonoras","Trilhas sonoras"],
  "95 pt e diventi Esploratore: Il primo ciao è sempre il più bello.": ["95 pts and you become an Explorer: The first hello is always the best.","95 pts y te conviertes en Explorador: El primer saludo siempre es el mejor.","95 pontos e você se torna um Explorador: O primeiro alô é sempre o melhor."],
  "Accendi la posizione: così ti dico cosa c'è qui vicino.": ["Turn on the position: so I can tell you what's nearby.","Activa la posición: así puedo decirte qué hay cerca.","Ative a posição: para que eu possa te dizer o que há por perto."],
  "Ancora nessun voto": ["No votes yet","Aún no hay votos","Ainda não há votos"],
  "Apri la fotocamera": ["Open the camera","Abre la cámara","Abra a câmera"],
  "Cambia foto": ["Change photo","Cambiar foto","Alterar foto"],
  "Cerca tra gli eventi passati": ["Search past events","Buscar eventos pasados","Pesquisar eventos passados"],
  "Cerca un evento": ["Search for an event","Buscar un evento","Procure um evento"],
  "Che lavoro fai": ["What job do you do","¿Qué trabajo haces?","Que trabalho você faz"],
  "Chi c'è": ["Who is there","Quien esta ahi","Quem está aí"],
  "Com'è andata: le foto, chi c'era, le stelle.": ["How it went: the photos, who was there, the stars.","Cómo fue: las fotos, quién estaba ahí, las estrellas.","Como foi: as fotos, quem estava lá, as estrelas."],
  "Come funziona": ["How it works","Como funciona","Como funciona"],
  "Come funziona questa parte": ["How this part works","¿Cómo funciona esta parte?","Como funciona esta parte"],
  "Cosa hai studiato": ["What did you study","Que estudiaste","O que você estudou"],
  "Crea il tuo evento": ["Create your event","Crea tu evento","Crie seu evento"],
  "Crea il tuo primo evento": ["Create your first event","Crea tu primer evento","Crie seu primeiro evento"],
  "Dove sei nato": ["Where you were born","Donde naciste","Onde você nasceu"],
  "Due righe per far capire subito di cosa si tratta": ["Two lines to immediately understand what it is about","Dos líneas para entender inmediatamente de qué se trata.","Duas linhas para entender imediatamente do que se trata"],
  "Esplora la mappa": ["Explore the map","Explora el mapa","Explorar o mapa"],
  "Eventi e posti vicino a te": ["Events and places near you","Eventos y lugares cerca de ti","Eventos e lugares perto de você"],
  "Fai un match": ["Make a match","Hacer una combinación","Faça uma combinação"],
  "Foto dopo": ["Photo later","Foto más tarde","Foto mais tarde"],
  "Foto prima": ["Photo before","Foto antes","Foto antes"],
  "Gli piace": ["He likes it","A él le gusta","Ele gosta disso"],
  "Invia per la verifica": ["Submit for verification","Enviar para verificación","Enviar para verificação"],
  "La tua foto": ["Your photo","Tu foto","A sua foto"],
  "Nessun evento con questi filtri": ["No events with these filters","No hay eventos con estos filtros","Nenhum evento com esses filtros"],
  "Non ha ancora pubblicato foto nella community.": ["He hasn't posted any photos in the community yet.","Aún no ha publicado ninguna foto en la comunidad.","Ele ainda não postou nenhuma foto na comunidade."],
  "Non hai ancora pubblicato foto: dalla Community puoi aggiungerne una.": ["You haven't published any photos yet: you can add one from the Community.","Aún no has publicado ninguna foto: puedes añadir una desde la Comunidad.","Você ainda não publicou nenhuma foto: você pode adicionar uma da Comunidade."],
  "Nuovo evento": ["New event","Nuevo evento","Novo evento"],
  "Partecipa a un evento": ["Attend an event","Asistir a un evento","Participe de um evento"],
  "Primo evento": ["First event","Primer evento","Primeiro evento"],
  "Prova a togliere qualcosa o ad allargare la zona: quasi sempre c'è un evento che aspetta.": ["Try removing something or enlarging the area: there is almost always an event waiting.","Prueba a quitar algo o a ampliar el área: casi siempre hay un evento esperando.","Experimente retirar algo ou ampliar a área: quase sempre há um evento esperando."],
  "Pubblica una foto nella Community": ["Post a photo in the Community","Publicar una foto en la Comunidad","Poste uma foto na comunidade"],
  "Scegli un'idea insieme al match": ["Choose an idea along with the match","Elige una idea junto con la combinación.","Escolha uma ideia junto com a partida"],
  "Scrivi al tuo match": ["Write to your match","Escribe a tu pareja","Escreva para o seu par"],
  "Verifica il tuo viso": ["Check your face","Revisa tu cara","Verifique seu rosto"],
  "tutta la zona": ["the whole area","toda el área","toda a área"],
  "nessun evento creato": ["no events created","no se crearon eventos","nenhum evento criado"],
  "nessuna partecipazione": ["no participation","sin participación","sem participação"],
  "Non ha ancora scritto niente di sé. Se vuoi sapere qualcosa, chiedilo nella chat dell'evento.": ["He hasn't written anything about himself yet. If you want to know something, ask in the event chat.","Todavía no ha escrito nada sobre sí mismo. Si quieres saber algo, pregunta en el chat del evento.","Ele ainda não escreveu nada sobre si mesmo. Se quiser saber alguma coisa, pergunte no chat do evento."],
  "I suoi eventi": ["His events","Sus eventos","Seus eventos"],
  "Vedi tutti i suoi eventi": ["See all his events","Ver todos sus eventos","Veja todos os seus eventos"],
  "Su FUORI": ["On OUT","En FUERA","Em FORA"],
  "Scegli un'idea con il tuo match": ["Choose an idea with your match","Elige una idea con tu pareja","Escolha uma ideia com seu par"],
  "Fai il tuo primo match": ["Have your first match","Ten tu primer partido","Faça sua primeira partida"],
  "Fai 3 match": ["Make 3 matches","Haz 3 coincidencias","Faça 3 partidas"],
  "Metti 10 like alle foto degli altri": ["Like other people's photos 10 times","Me gusta las fotos de otras personas 10 veces.","Curtir as fotos de outras pessoas 10 vezes"],
  "20 cuori alle tue foto": ["20 hearts to your photos","20 corazones para tus fotos.","20 corações para suas fotos"],
  "100 cuori alle tue foto": ["100 hearts to your photos","100 corazones a tus fotos.","100 corações para suas fotos"],
  "10 commenti alle tue foto": ["10 comments on your photos","10 comentarios sobre tus fotos","10 comentários em suas fotos"],
  "Verifica il viso e prendi la spunta accanto al nome": ["Check the face and check the box next to the name","Marque la cara y marque la casilla junto al nombre.","Verifique o rosto e marque a caixa ao lado do nome"],
  "Pubblica 5 foto": ["Post 5 photos","Publicar 5 fotos","Poste 5 fotos"],
  "Pubblica una foto": ["Post a photo","Publica una foto","Poste uma foto"],
  "Partecipa a 5 eventi": ["Participate in 5 events","Participa en 5 eventos","Participe de 5 eventos"],
  "Crea 3 eventi": ["Create 3 events","Crear 3 eventos","Crie 3 eventos"],
  "Il primo passo": ["The first step","El primer paso","O primeiro passo"],
  "Chi crea": ["Who creates","Quien crea","Quem cria"],
  "Fuori casa": ["Outside the house","Fuera de la casa","Fora de casa"],
  "Giro largo": ["Wide ride","Paseo ancho","Passeio amplo"],
  "Occhio buono": ["Good eye","Buen ojo","Bom olho"],
  "Voce del gruppo": ["Voice of the group","Voz del grupo","Voz do grupo"],
  "Spunta vera": ["True tick","Verdadero tic","Carrapato verdadeiro"],
  "Primo incontro": ["First meeting","Primera reunión","Primeira reunião"],
  "Che idea": ["What an idea","Que idea","Que ideia"],
  "In sintonia": ["In tune","Afinado","Em sintonia"],
  "Sei su FUORI": ["You are on OUT","Estás fuera","Você está fora"],
  "Di' ciao a 3 persone": ["Say hello to 3 people","Saluda a 3 personas","Diga olá para 3 pessoas"],
  "Quel giorno c'è già: toglilo dalle pastiglie se vuoi cambiarlo.": ["That day is already there: take it off the pills if you want to change it.","Ese día ya está ahí: quítate las pastillas si quieres cambiarlo.","Esse dia já está aí: tire os comprimidos se quiser mudar."],
  "Scegli prima la data e l'ora dell'evento, poi aggiungi gli altri giorni.": ["Choose the date and time of the event first, then add the other days.","Elija primero la fecha y hora del evento, luego agregue los demás días.","Escolha primeiro a data e a hora do evento e depois adicione os outros dias."],
  "fact del": ["fact of the","hecho de la","fato do"],
  "&email=": ["&email=","&correo electrónico=","&e-mail="],
  "altro:": ["other:","otro:","outro:"],
  "🙂 Facile": ["🙂 Easy","🙂 Fácil","🙂 Fácil"],
  "Facile: si partecipa senza sforzo, va bene anche la prima volta.": ["Easy: you can participate effortlessly, even the first time is fine.","Fácil: puedes participar sin esfuerzo, incluso la primera vez está bien.","Fácil: você pode participar sem esforço, mesmo na primeira vez está bom."],
  "Medio: serve un po' di impegno, ma si fa.": ["Medium: it takes a little effort, but it gets done.","Medio: requiere un poco de esfuerzo, pero se logra.","Médio: exige um pouco de esforço, mas dá certo."],
  "Impegnativo: ti mette alla prova e chiede un po' di coraggio.": ["Challenging: It tests you and asks for a bit of courage.","Desafiante: Te pone a prueba y pide un poco de coraje.","Desafiador: Testa você e pede um pouco de coragem."],
  "copia locale eventi": ["local copy events","eventos de copia local","eventos de cópia local"],
  "profilo essenziale": ["essential profile","perfil esencial","perfil essencial"],
  "evento è privato: non ci sono indicazioni da aprire. Il posto lo ricevi da chi organizza, insieme all": ["event is private: there are no indications to open. You receive the place from the organizer, together with the","El evento es privado: no hay indicaciones para abrir. Recibes la plaza del organizador, junto con el","o evento é privado: não há indicações para abertura. Você recebe a vaga do organizador, junto com o"],
  "evento creato": ["created event","evento creado","evento criado"],
  "eventi creati": ["created events","eventos creados","eventos criados"],
  "su FUORI dal": ["on OUTSIDE","en AFUERA","no FORA"],
  "Nome della stanza o link della diretta": ["Room name or live link","Nombre de la sala o enlace en vivo","Nome da sala ou link ao vivo"],
  "Cerca o scegli un posto…": ["Search or choose a place…","Busca o elige un lugar…","Pesquise ou escolha um lugar…"],
  "nuovo evento": ["new event","nuevo evento","novo evento"],
  "Scegli l'ultimo giorno: deve venire dopo il primo.": ["Choose the last day: it must come after the first.","Elige el último día: debe ser posterior al primero.","Escolha o último dia: deve vir depois do primeiro."],
  "Metti la data di fine, poi gli orari di ogni giorno.": ["Put the end date, then the times for each day.","Ponga la fecha de finalización, luego las horas de cada día.","Coloque a data de término e depois os horários de cada dia."],
  "Aggiungi almeno un altro giorno, oppure scegli un giorno solo.": ["Add at least one more day, or choose just one day.","Añade al menos un día más o elige solo un día.","Adicione pelo menos mais um dia ou escolha apenas um dia."],
  "L'ultima data deve venire dopo la prima.": ["The last date must come after the first.","La última fecha debe ser posterior a la primera.","A última data deve vir depois da primeira."],
  "Link scaduto o già usato. Chiedine un altro.": ["Link expired or already used. Ask for another.","Enlace caducado o ya utilizado. Pide otro.","O link expirou ou já está em uso. Peça outro."],
  "Sto caricando la foto…": ["Uploading the photo…","Subiendo la foto…","A carregar a foto…"],
  "Foto caricata. Ora verifica il viso: due minuti e sei a posto.": ["Photo uploaded. Now check your face: two minutes and you're good to go.","Foto subida. Ahora revisa tu cara: dos minutos y listo.","Foto enviada. Agora verifique seu rosto: dois minutos e você está pronto para ir."],
  "Foto caricata, manca la verifica": ["Photo uploaded, verification missing","Foto cargada, falta verificación.","Foto enviada, verificação faltando"],
  "Adesso fai la verifica del viso: è un selfie veloce. Senza la verifica non puoi creare eventi né partecipare.": ["Now do the face check: it's a quick selfie. Without verification you cannot create events or participate.","Ahora haz la revisión de la cara: es una selfie rápida. Sin verificación no puedes crear eventos ni participar.","Agora faça a verificação facial: é uma selfie rápida. Sem verificação você não pode criar eventos ou participar."],
  "Fai la verifica": ["Do the check","Hacer el cheque","Faça a verificação"],
  "Non sono riuscito a caricarla: riprova.": ["I could not upload it: try again.","No he podido subirla: inténtalo de nuevo.","Não consegui carregá-la: tente novamente."],
  "La foto non va bene": ["The photo is not good","La foto no es buena","A foto não está boa"],
  "Quella che hai messo non è una foto vera: disegni, anime e avatar non valgono. Serve una foto del tuo viso, scattata a te, con la verifica. Poi puoi creare e partecipare agli eventi.": ["What you posted is not a real photo: drawings, anime and avatars are not valid. You need a photo of your face, taken of you, with verification. Then you can create and participate in events.","Lo que publicaste no es una foto real: dibujos, animes y avatares no son válidos. Necesitas una foto de tu cara, tomada de ti, con verificación. Luego podrás crear y participar en eventos.","O que você postou não é uma foto real: desenhos, animes e avatares não são válidos. Você precisa de uma foto do seu rosto, tirada de você, com verificação. Depois você pode criar e participar de eventos."],
  "Metti una foto vera": ["Post a real photo","Publica una foto real","Poste uma foto real"],
  "Prima la foto profilo": ["First the profile photo","Primero la foto de perfil","Primeiro a foto do perfil"],
  "Per creare un evento o partecipare servono due cose: la foto e la verifica del viso. Partiamo dalla foto: si carica dal profilo in dieci secondi.": ["To create an event or participate you need two things: a photo and face verification. Let's start with the photo: it loads from the profile in ten seconds.","Para crear un evento o participar necesitas dos cosas: una foto y verificación facial. Empecemos por la foto: se carga desde el perfil en diez segundos.","Para criar um evento ou participar você precisa de duas coisas: uma foto e uma verificação facial. Vamos começar pela foto: ela carrega do perfil em dez segundos."],
  "Carica la foto": ["Upload the photo","Sube la foto","Carregue a foto"],
  "Adesso verifica il viso": ["Now check the face","Ahora revisa la cara","Agora verifique o rosto"],
  "La foto c'è. Manca la verifica del viso: è un selfie veloce dal profilo. Finché non la fai non puoi creare eventi né partecipare.": ["The photo is there. No face verification: it's a quick selfie from the profile. Until you do it you cannot create events or participate.","La foto está ahí. Sin verificación de rostro: es una selfie rápida del perfil. Hasta que no lo hagas no podrás crear eventos ni participar.","A foto está aí. Sem verificação facial: é uma selfie rápida do perfil. Até fazer isso, você não poderá criar eventos ou participar."],
  "Manca solo la verifica del viso": ["All that's missing is face verification","Lo único que falta es la verificación facial","Tudo o que falta é a verificação facial"],
  "La foto c'è, la verifica no. Con la verifica puoi creare eventi e partecipare: è un selfie veloce, due minuti.": ["The photo is there, the verification is not. With verification you can create events and participate: it's a quick selfie, two minutes.","La foto está ahí, la verificación no. Con la verificación puedes crear eventos y participar: es un selfie rápido, de dos minutos.","A foto está aí, a verificação não. Com a verificação você pode criar eventos e participar: é uma selfie rápida, de dois minutos."],
  "Cosa ti piace fare nel tempo libero?": ["What do you like to do in your spare time?","¿Qué te gusta hacer en tu tiempo libre?","O que você gosta de fazer no seu tempo livre?"],
  "Scegli quello che ti va, quante ne vuoi: serve a capire che eventi farti vedere.": ["Choose what you like, how many you want: it helps you understand what events to show you.","Elige lo que te gusta, cuántos quieres: te ayuda a entender qué eventos mostrarte.","Escolha o que você gosta, quantos você quer: isso ajuda você a entender quais eventos mostrar."],
  "Sport e movimento": ["Sports and movement","Deportes y movimiento","Esportes e movimento"],
  "Mangiare e bere bene": ["Eat and drink well","Come y bebe bien","Coma e beba bem"],
  "Giochi e sfide": ["Games and challenges","Juegos y desafíos","Jogos e desafios"],
  "Mostre e spettacoli": ["Exhibitions and shows","Exposiciones y espectáculos","Exposições e shows"],
  "Serate fuori": ["Evenings out","Salidas nocturnas","Noites fora"],
  "Creare con le mani": ["Create with your hands","Crea con tus manos","Crie com suas mãos"],
  "Com'è la tua serata ideale?": ["What's your ideal evening like?","¿Cómo es tu velada ideal?","Como é a sua noite ideal?"],
  "Puoi sceglierne più di una: così ti propongo serate che ti somigliano davvero.": ["You can choose more than one: this way I will propose evenings that really resemble you.","Puedes elegir más de uno: así te propondré veladas que realmente se parezcan a ti.","Você pode escolher mais de uma: assim proporei noites que realmente se pareçam com você."],
  "Sportiva, per sfogarmi": ["Sporty, to let off steam","Deportivo, para desahogarse","Desportivo, para desabafar"],
  "Scoprire posti e storie nuove": ["Discover new places and stories","Descubre nuevos lugares e historias.","Descubra novos lugares e histórias"],
  "Mangiare bene, con calma": ["Eat well, calmly","Come bien, con calma","Coma bem, com calma"],
  "C'è qualcosa che proprio non ti va?": ["Is there something you really don't like?","¿Hay algo que realmente no te gusta?","Existe algo que você realmente não gosta?"],
  "Lo tengo fuori dai suggerimenti. Se ti va bene tutto, salta pure.": ["I keep it out of suggestions. If you're fine with everything, go ahead and skip it.","Lo mantengo fuera de sugerencias. Si estás bien con todo, adelante y sáltatelo.","Eu mantenho isso fora das sugestões. Se você estiver bem com tudo, vá em frente e pule."],
  "Va bene tutto": ["Everything is fine","Todo esta bien","Está tudo bem"],
  "Ecco cosa ti metto da parte": ["Here's what I'll put aside for you","Esto es lo que dejaré a un lado para ti","Aqui está o que vou reservar para você"],
  "Non ho capito bene": ["I'm confused","Estoy confundido","Estou confuso"],
  "Parto da queste. Se qualcosa non ti va, toccala per toglierla.": ["I'll start with these. If something doesn't feel right, tap it to remove it.","Empezaré con estos. Si algo no te parece bien, tócalo para eliminarlo.","Vou começar com isso. Se algo não parecer certo, toque para removê-lo."],
  "Rifacciamo le domande, oppure scegli a mano quello che ti interessa.": ["Let's ask the questions again, or choose by hand what interests you.","Volvamos a hacer las preguntas, o elijamos a mano lo que te interese.","Vamos fazer as perguntas novamente ou escolher manualmente o que lhe interessa."],
  "Tocca il microfono e parla. Tocca ancora per fermarti.": ["Tap the microphone and speak. Tap again to stop.","Toca el micrófono y habla. Toque nuevamente para detener.","Toque no microfone e fale. Toque novamente para parar."],
  "Ho scritto quello che ho capito: controlla e premi invio.": ["I wrote what I understood: check and hit send.","Escribí lo que entendí: marcar y presionar enviar.","Escrevi o que entendi: verifique e clique em enviar."],
  "un albero": ["a tree","un arbol","uma árvore"],
  "mettiti a posto": ["get yourself settled","acomódate","acomode-se"],
  "Sul server non c'è ancora nessun avviso attivo per questo telefono: tocca Accendi.": ["There is no active alert for this phone on the server yet: tap Turn on.","Aún no hay ninguna alerta activa para este teléfono en el servidor: toque Activar.","Ainda não há alerta ativo para este telefone no servidor: toque em Ativar."],
  "La fotocamera è bloccata dal telefono. Per la verifica serve un selfie scattato adesso: riaprila qui sotto e riprova.": ["The camera is blocked by the phone. To verify you need a selfie taken now: reopen it below and try again.","La cámara está bloqueada por el teléfono. Para verificar que necesitas tomarte una selfie ahora: vuelve a abrirla a continuación y vuelve a intentarlo.","A câmera está bloqueada pelo telefone. Para verificar se você precisa tirar uma selfie agora: reabra-a abaixo e tente novamente."],
  "Questo telefono non mi dà la fotocamera, e senza selfie dal vivo non posso verificarti.": ["This phone doesn't give me the camera, and without live selfies I can't verify you.","Este teléfono no me da la cámara y sin selfies en vivo no puedo verificarte.","Este telefone não me dá a câmera e, sem selfies ao vivo, não posso verificar você."],
  "apre l'evento": ["opens the event","abre el evento","abre o evento"],
  "crea l'evento": ["create the event","crear el evento","criar o evento"],
  "modifica l'evento": ["edit the event","editar el evento","editar o evento"],
  "si ritira da": ["withdraws from","se retira de","retira-se de"],
  "copia l'invito di": ["copy the invitation from","copiar la invitación de","copie o convite de"],
  "entra nella chat": ["enter the chat","entra al chat","entre no bate-papo"],
  "sistema il ricordo": ["fix the memory","arreglar la memoria","consertar a memória"],
  "guarda i numeri": ["look at the numbers","mira los numeros","olhe os números"],
  "Prima entra col tuo account: l'avviso va legato a una mail.": ["First log in with your account: the notice must be linked to an email.","Primero inicia sesión con tu cuenta: el aviso debe estar vinculado a un correo electrónico.","Primeiro faça login com sua conta: o aviso deve estar vinculado a um e-mail."],
  "Da provare": ["Must try","Debe intentarlo","Deve tentar"],
  "Come si fa": ["How to do it","Como hacerlo","Como fazer"],
  "La fotocamera è bloccata": ["The camera is blocked","La cámara está bloqueada","A câmera está bloqueada"],
  "Si riapre dal telefono, una volta sola. Poi funziona per sempre.": ["It reopens from the phone, only once. Then it works forever.","Se vuelve a abrir desde el teléfono, sólo una vez. Entonces funciona para siempre.","Ele reabre pelo telefone, apenas uma vez. Então funciona para sempre."],
  "Su Android apri Chrome e vai sul sito di FUORI.": ["On Android, open Chrome and go to the FUORI website.","En Android, abra Chrome y vaya al sitio web de FUORI.","No Android, abra o Chrome e acesse o site da FUORI."],
  "Tocca il lucchetto o l'icona delle impostazioni accanto all'indirizzo.": ["Tap the lock or settings icon next to the address.","Toque el ícono de candado o configuración al lado de la dirección.","Toque no ícone de cadeado ou configurações próximo ao endereço."],
  "Tocca Autorizzazioni (o Impostazioni sito), poi Fotocamera, poi Consenti.": ["Tap Permissions (or Site Settings), then Camera, then Allow.","Toque Permisos (o Configuración del sitio), luego Cámara y luego Permitir.","Toque em Permissões (ou Configurações do site), em Câmera e em Permitir."],
  "Torna qui e tocca «Ho riattivato, riprova».": ["Return here and tap «I reactivated, try again».","Regresa aquí y toca «Reactivé, inténtalo de nuevo».","Volte aqui e toque em «Reativei, tente novamente»."],
  "Se non trovi la voce: Impostazioni del telefono → App → Chrome → Autorizzazioni → Fotocamera → Consenti. Nelle versioni nuove: Chrome → ⋮ → Impostazioni → Impostazioni sito → Fotocamera.": ["If you can't find the entry: Phone Settings → Apps → Chrome → Permissions → Camera → Allow. In new versions: Chrome → ⋮ → Settings → Site Settings → Camera.","Si no puede encontrar la entrada: Configuración del teléfono → Aplicaciones → Chrome → Permisos → Cámara → Permitir. En nuevas versiones: Chrome → ⋮ → Configuración → Configuración del sitio → Cámara.","Se você não conseguir encontrar a entrada: Configurações do telefone → Aplicativos → Chrome → Permissões → Câmera → Permitir. Nas novas versões: Chrome → ⋮ → Configurações → Configurações do site → Câmera."],
  "Il microfono è bloccato": ["The microphone is blocked","El micrófono está bloqueado.","O microfone está bloqueado"],
  "Senza microfono non posso ascoltarti, ma puoi sempre scrivere.": ["Without a microphone I can't listen to you, but you can always write.","Sin micrófono no puedo escucharte, pero siempre puedes escribir.","Sem microfone não consigo ouvir você, mas você sempre pode escrever."],
  "Oppure Impostazioni del telefono → App → Chrome → Autorizzazioni → Microfono.": ["Or Phone Settings → Apps → Chrome → Permissions → Microphone.","O Configuración del teléfono → Aplicaciones → Chrome → Permisos → Micrófono.","Ou Configurações do telefone → Aplicativos → Chrome → Permissões → Microfone."],
  "La posizione è bloccata": ["The location is blocked","La ubicación está bloqueada.","O local está bloqueado"],
  "Serve solo a mostrarti cosa c'è vicino a te.": ["It just shows you what's near you.","Simplemente te muestra lo que hay cerca de ti.","Apenas mostra o que está perto de você."],
  "Controlla anche che il GPS del telefono sia acceso.": ["Also check that your phone's GPS is turned on.","También verifique que el GPS de su teléfono esté encendido.","Verifique também se o GPS do seu telefone está ligado."],
  "Le notifiche sono bloccate": ["Notifications are blocked","Las notificaciones están bloqueadas","As notificações estão bloqueadas"],
  "Si riattivano dalle impostazioni del telefono, non dall'app.": ["They are reactivated from the phone settings, not from the app.","Se reactivan desde los ajustes del teléfono, no desde la app.","Eles são reativados nas configurações do telefone, não no aplicativo."],
  "Impostazioni del telefono → App → Chrome → Notifiche → attiva.": ["Phone Settings → Apps → Chrome → Notifications → turn on.","Configuración del teléfono → Aplicaciones → Chrome → Notificaciones → activar.","Configurações do telefone → Aplicativos → Chrome → Notificações → ativar."],
  "Nella stessa schermata controlla che il canale dei siti non sia silenziato.": ["On the same screen, check that the sites channel is not muted.","En la misma pantalla, verifica que el canal del sitio no esté silenciado.","Na mesma tela, verifique se o canal dos sites não está silenciado."],
  "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Notifiche → Consenti.": ["Chrome → lock next to the address → Permissions → Notifications → Allow.","Chrome → bloquear junto a la dirección → Permisos → Notificaciones → Permitir.","Chrome → cadeado ao lado do endereço → Permissões → Notificações → Permitir."],
  "Scegliere una foto": ["Choose a photo","Elige una foto","Escolha uma foto"],
  "Puoi prendere una foto dalla galleria anche senza fotocamera.": ["You can take a photo from the gallery even without a camera.","Puedes tomar una foto de la galería incluso sin cámara.","Você pode tirar uma foto da galeria mesmo sem câmera."],
  "Tocca «Scegli una foto» qui sotto e indica l'immagine.": ["Tap «Choose a photo» below and point to the image.","Toca «Elige una foto» a continuación y señala la imagen.","Toque em “Escolher uma foto” abaixo e aponte para a imagem."],
  "Ho riattivato, riprova": ["I reactivated, try again","Reactivé, inténtalo de nuevo.","Eu reativei, tente novamente"],
  "Prima accendi gli avvisi qui sopra: senza permesso il telefono non mostra niente, anche se il server manda.": ["First turn on the warnings above: without permission the phone doesn't show anything, even if the server sends.","Primero active las advertencias anteriores: sin permiso el teléfono no muestra nada, incluso si el servidor envía.","Primeiro ative os avisos acima: sem permissão o telefone não mostra nada, mesmo que o servidor envie."],
  "Se l'app è aperta la vedi anche qui sopra.": ["If the app is open you can also see it above.","Si la aplicación está abierta, también podrás verla arriba.","Se o aplicativo estiver aberto, você também poderá vê-lo acima."],
  "Compagni per un hobby": ["Companions for a hobby","Compañeros para un hobby","Companheiros para um hobby"],
  "Muovermi di più": ["Move more","Moverse más","Mova-se mais"],
  "Trovare la mia community": ["Finding my community","Encontrar mi comunidad","Encontrando minha comunidade"],
  "Un appuntamento": ["An appointment","Una cita","Um compromisso"],
  "Persone della mia età": ["People my age","Gente de mi edad","Pessoas da minha idade"],
  "Nessuna preferenza": ["No preference","Sin preferencia","Sem preferência"],
  "Persone affini": ["Like-minded people","Personas de ideas afines","Pessoas que pensam como você"],
  "Appassionati di sport": ["Sports fans","Aficionados al deporte","Fãs de esportes"],
  "Sport insieme": ["Sports together","Deportes juntos","Esportes juntos"],
  "a meno di 1 km": ["less than 1 km","menos de 1 kilómetro","menos de 1 km"],
  "Scegli fino a 3 interessi: così i match sono più veri.": ["Choose up to 3 interests: this way the matches are more real.","Elige hasta 3 intereses: así las coincidencias son más reales.","Escolha até 3 interesses: assim as partidas ficam mais reais."],
  "Non riesco a caricare le persone. Riprova tra poco.": ["I can't load people. Please try again soon.","No puedo cargar gente. Inténtelo de nuevo pronto.","Não consigo carregar pessoas. Por favor, tente novamente em breve."],
  "Non riesco a mandare il ciao.": ["I can't say hello.","No puedo saludar.","Não posso dizer olá."],
  "Avete scelto la stessa cosa! Ora potete organizzarla insieme.": ["You chose the same thing! Now you can organize it together.","¡Tú elegiste lo mismo! Ahora podéis organizarlo juntos.","Você escolheu a mesma coisa! Agora vocês podem organizar tudo juntos."],
  "Non riesco a salvare l'idea.": ["I can't save the idea.","No puedo guardar la idea.","Não consigo salvar a ideia."],
  "il tuo match": ["your match","tu pareja","seu par"],
  "Match FUORI": ["Match OUT","Partido fuera","Partida FORA"],
  "Messaggio non inviato.": ["Message not sent.","Mensaje no enviado.","Mensagem não enviada."],
  ": \"livello massimo\"}": [": \"maximum level\"}",": \"nivel máximo\"}",": \"nível máximo\"}"],
  "Prima entra: poi puoi conoscere le persone.": ["Come in first: then you can get to know the people.","Entra primero: así podrás conocer a la gente.","Entre primeiro: depois você poderá conhecer as pessoas."],
  "Giorno scelto": ["Selected day","Día seleccionado","Dia selecionado"],
  "Mostra tutti gli eventi": ["Show all events","Mostrar todos los eventos","Mostrar todos os eventos"],
  "Vedi solo questi": ["See only these","Ver solo estos","Veja apenas estes"],
  "Dimmi cosa ti va di fare: ti trovo qualcosa vicino a te.": ["Tell me what you want to do: I'll find something near you.","Dime qué quieres hacer: encontraré algo cerca de ti.","Diga-me o que você quer fazer: encontrarei algo perto de você."],
  "Hai voglia di uscire? Ti mostro gli eventi di oggi.": ["Do you feel like going out? I'll show you today's events.","¿Tienes ganas de salir? Te mostraré los eventos de hoy.","Você tem vontade de sair? Vou mostrar os eventos de hoje."],
  "C'è qualcosa che fa per te, vicino a te: vuoi che te lo mostri?": ["There is something right for you, near you: do you want me to show it to you?","Hay algo adecuado para ti, cerca de ti: ¿quieres que te lo muestre?","Há algo certo para você, perto de você: quer que eu mostre para você?"],
  "Cerchi compagnia per stasera? Posso cercarti qualcosa.": ["Are you looking for company for tonight? I can look for something for you.","¿Buscas compañía para esta noche? Puedo buscar algo para ti.","Você está procurando companhia para esta noite? Posso procurar algo para você."],
  "Dimmi che tipo di giornata vuoi: ti propongo io qualcosa.": ["Tell me what kind of day you want: I'll suggest something to you.","Dime qué tipo de día quieres: te propondré algo.","Diga-me que tipo de dia você deseja: vou sugerir algo para você."],
  "Vuoi provare qualcosa di nuovo o rimettere qualcosa che ti piaceva?": ["Want to try something new or put back something you liked?","¿Quieres probar algo nuevo o recuperar algo que te gustó?","Quer experimentar algo novo ou guardar algo que gostou?"],
  "Buongiorno: oggi che tipo di giornata vuoi?": ["Good morning: what kind of day do you want today?","Buenos días: ¿qué tipo de día quieres hoy?","Bom dia: que tipo de dia você quer hoje?"],
  "Buon pomeriggio: ti va di fare qualcosa oggi?": ["Good afternoon: do you want to do something today?","Buenas tardes: ¿quieres hacer algo hoy?","Boa tarde: quer fazer alguma coisa hoje?"],
  "Stasera hai voglia di uscire o di stare tranquillo?": ["Do you want to go out tonight or stay calm?","¿Quieres salir esta noche o quedarte tranquilo?","Você quer sair hoje à noite ou ficar calmo?"],
  "Ancora sveglio: domani ti va di fare qualcosa?": ["Still awake: do you want to do something tomorrow?","Aún despierto: ¿quieres hacer algo mañana?","Ainda acordado: você quer fazer alguma coisa amanhã?"],
  "Ecco l'evento che ho trovato.": ["Here is the event I found.","Aquí está el evento que encontré.","Aqui está o evento que encontrei."],
  "Guarda la lista: gli eventi della zona sono lì.": ["Look at the list: the events in the area are there.","Mira la lista: los eventos de la zona están ahí.","Veja a lista: os eventos da região estão lá."],
  "nella zona che stai guardando": ["in the area you are looking at","en la zona que estás mirando","na área que você está olhando"],
  "C'è un evento qui vicino. Vuoi vederlo?": ["There's an event nearby. Do you want to see it?","Hay un evento cerca. ¿Quieres verlo?","Há um evento nas proximidades. Você quer ver?"],
  "Ho trovato un evento qui vicino. Lo apriamo?": ["I found an event nearby. Shall we open it?","Encontré un evento cerca. ¿Lo abrimos?","Encontrei um evento próximo. Vamos abri-lo?"],
  "Un evento qui vicino: ti va di dare un'occhiata?": ["An event nearby: want to check it out?","Un evento cercano: ¿quieres verlo?","Um evento próximo: quer conferir?"],
  "Ci sono {n} eventi qui vicino. Vuoi vederli?": ["There are {n} events near here. Do you want to see them?","Hay {n} eventos cerca de aquí. ¿Quieres verlos?","Há {n} eventos perto daqui. Você quer vê-los?"],
  "Ho trovato {n} eventi qui vicino. Te li mostro?": ["I found {n} events near here. Shall I show them to you?","Encontré {n} eventos cerca de aquí. ¿Te los muestro?","Encontrei {n} eventos perto daqui. Devo mostrá-los para você?"],
  "Con questo filtro non esce niente. Toglielo e guarda tutta la zona.": ["With this filter nothing comes out. Take it off and look at the whole area.","Con este filtro no sale nada. Quítatelo y mira toda la zona.","Com este filtro não sai nada. Tire-o e observe toda a área."],
  "Il filtro che hai acceso nasconde tutto. Prova a toglierlo.": ["The filter you turned on hides everything. Try taking it off.","El filtro que activaste oculta todo. Intenta quitártelo.","O filtro que você ativou oculta tudo. Experimente tirá-lo."],
  "Qui non ci sono eventi, per ora. Vuoi crearne uno tu?": ["There are no events here, for now. Do you want to create one yourself?","No hay eventos aquí, por ahora. ¿Quieres crear uno tú mismo?","Não há eventos aqui, por enquanto. Você quer criar um você mesmo?"],
  "Nessun evento qui intorno adesso. Ti va di crearne uno?": ["No events around here now. Fancy creating one?","No hay eventos por aquí ahora. ¿Te apetece crear uno?","Nenhum evento por aqui agora. Quer criar um?"],
  "Ancora niente in programma qui. Lo creiamo insieme?": ["Nothing planned here yet. Shall we create it together?","Aquí todavía no hay nada planeado. ¿Lo creamos juntos?","Nada planejado aqui ainda. Vamos criar isso juntos?"],
  "Non so dove sei: attiva la posizione e ti dico cosa c'è intorno.": ["I don't know where you are: activate the location and I'll tell you what's around.","No sé dónde estás: activa la ubicación y te diré qué hay por ahí.","Não sei onde você está: ative a localização e eu lhe direi o que há por aí."],
  "Accendi la posizione e ti dico cosa c'è qui vicino.": ["Turn on the location and I'll tell you what's nearby.","Activa la ubicación y te diré qué hay cerca.","Ative a localização e direi o que há por perto."],
  "Mi serve la tua posizione per dirti cosa c'è qui intorno.": ["I need your location to tell you what's around here.","Necesito tu ubicación para decirte qué hay por aquí.","Preciso da sua localização para lhe dizer o que há por aqui."],
  "Qui decidi tu: nome, giorno e posto. Ci vuole un minuto.": ["Here you decide: name, day and place. It takes a minute.","Aquí tú decides: nombre, día y lugar. Tarda un minuto.","Aqui você decide: nome, dia e local. Demora um minuto."],
  "Scrivimi che serata ti va e ti cerco qualcosa io.": ["Write to me what evening you like and I'll look for something for you.","Escríbeme qué noche te gusta y te busco algo.","Escreva-me que noite você deseja e procurarei algo para você."],
  "Sposta la mappa: gli eventi vicini si accendono da soli.": ["Move the map: nearby events turn on by themselves.","Mueve el mapa: los eventos cercanos se activan solos.","Mova o mapa: os eventos próximos são ativados sozinhos."],
  "Qui resta quello che hai messo da parte, senza fretta.": ["Here remains what you have put aside, without haste.","Aquí queda lo que has dejado a un lado, sin prisas.","Aqui fica o que você deixou de lado, sem pressa."],
  "Bastano due dati e sei dentro: poi crei anche i tuoi eventi.": ["All you need is two pieces of data and you're in: then you also create your events.","Todo lo que necesitas son dos datos y listo: luego también creas tus eventos.","Tudo que você precisa é de dois dados e pronto: então você também cria seus eventos."],
  "C'è qualcosa nella zona. Te lo mostro?": ["There's something about the area. Shall I show it to you?","Hay algo en la zona. ¿Te lo muestro?","Há algo sobre a área. Devo mostrar para você?"],
  "Ho guardato la zona: c'è qualcosa. Lo apriamo?": ["I looked at the area: there is something. Shall we open it?","Miré la zona: hay algo. ¿Lo abrimos?","Olhei para a área: há alguma coisa. Vamos abri-lo?"],
  "Ci sono eventi in zona. Vuoi vederli?": ["There are events in the area. Do you want to see them?","Hay eventos en la zona. ¿Quieres verlos?","Existem eventos na área. Você quer vê-los?"],
  "Qui non ci sono eventi, per ora. Ne vuoi creare uno tu?": ["There are no events here, for now. Do you want to create one yourself?","No hay eventos aquí, por ahora. ¿Quieres crear uno tú mismo?","Não há eventos aqui, por enquanto. Você quer criar um você mesmo?"],
  "Nessun evento qui intorno adesso. Ti va di inventarne uno?": ["No events around here now. Do you want to invent one?","No hay eventos por aquí ahora. ¿Quieres inventar uno?","Nenhum evento por aqui agora. Você quer inventar um?"],
  "Ancora niente in programma qui. Possiamo rimediare: crealo tu.": ["Nothing planned here yet. We can fix it: you create it.","Aquí todavía no hay nada planeado. Podemos arreglarlo: tú lo creas.","Nada planejado aqui ainda. Nós podemos consertar: você cria."],
  "Non so dove sei. Attiva la posizione e ti dico cosa c'è.": ["I don't know where you are. Activate the location and I'll tell you what's there.","No sé dónde estás. Activa la ubicación y te diré qué hay allí.","Eu não sei onde você está. Ative a localização e eu lhe direi o que há lá."],
  ": a.esito === \"mio\" ?": [": a.exit === \"my\" ?",": a.exit === \"mi\"?",": a.exit === \"meu\"?"],
  "Sei qui": ["You are here","Usted está aquí","Você está aqui"],
  "attiva la posizione per vedere cosa c'è intorno a te": ["turn on location to see what's around you","Activa la ubicación para ver lo que hay a tu alrededor.","ative a localização para ver o que está ao seu redor"],
  "Zona Catania": ["Catania area","Zona de catania","Área de Catânia"],
  "Fatto: puoi rivedere tutte le persone da capo.": ["Done: You can see all the people again.","Listo: podrás volver a ver a todas las personas.","Concluído: você pode ver todas as pessoas novamente."],
  "Non riesco a ricominciare.": ["I can't start again.","No puedo empezar de nuevo.","Não posso começar de novo."],
  "Ciao inviato. Se anche a questa persona piace, sarà un match.": ["Hello sent. If this person also likes it, it will be a match.","Hola enviado. Si a esta persona también le gusta, será compatible.","Olá enviado. Se essa pessoa também gostar, será compatível."],
  "Balliamo un pezzo? Questo è per te.": ["Shall we dance a piece? This is for you.","¿Bailamos una pieza? Esto es para ti.","Vamos dançar uma peça? Isto é para você."],
  "Musica! Ti va un giro di ballo?": ["Music! Fancy a dance?","¡Música! ¿Te apetece un baile?","Música! Quer dançar?"],
  "Che coccola! Mi sciolgo.": ["What a cuddle! I melt.","¡Qué abrazo! Me derrito.","Que abraço! Eu derreto."],
  "Ancora una carezza e mi addormento felice.": ["One more caress and I fall asleep happily.","Una caricia más y me quedo dormido feliz.","Mais uma carícia e adormeço feliz."],
  "Mi hai fatto arrossire, lo sai?": ["You made me blush, you know that?","Me hiciste sonrojar, ¿lo sabías?","Você me fez corar, sabia disso?"],
  "Bel posto: mi ci trovo bene.": ["Nice place: I feel good there.","Bonito lugar: me siento bien allí.","Lugar legal: me sinto bem lá."],
  "Qui si sta comodi, grazie.": ["It's comfortable here, thanks.","Es cómodo aquí, gracias.","É confortável aqui, obrigado."],
  "Mi hai messa in un angolo carino.": ["You put me in a nice corner.","Me pusiste en un bonito rincón.","Você me colocou em um belo canto."],
  "Ciao! Sono io, la tua bussola.": ["HI! It's me, your compass.","¡HOLA! Soy yo, tu brújula.","OI! Sou eu, sua bússola."],
  "Toccami: ti trovo qualcosa da fare.": ["Touch me: I'll find you something to do.","Tócame: te buscaré algo que hacer.","Toque-me: vou encontrar algo para você fazer."],
  "Esploratore": ["Explorer","Explorador","Explorador"],
  "Connettore": ["Connector","Conector","Conector"],
  "Ispiratore": ["Inspirer","Inspirador","Inspirador"],
  "Leggenda FUORI": ["FUORI Legend","Leyenda FUORI","Lenda FUORI"],
  "Il primo ciao è sempre il più bello.": ["The first hello is always the best.","El primer saludo siempre es el más bonito.","O primeiro olá é sempre o mais bonito."],
  "Vedi prima le persone con i tuoi interessi.": ["You see people with your interests first.","Ves primero a las personas con tus intereses.","Vê primeiro as pessoas com os seus interesses."],
  "Un'idea in più per il vostro evento insieme.": ["One more idea for your event together.","Una idea más para vuestro evento juntos.","Uma ideia a mais para o vosso evento juntos."],
  "La tua card sale in cima agli incontri.": ["Your card rises to the top of Meet.","Tu tarjeta sube a lo más alto de Encuentros.","O seu cartão sobe ao topo dos Encontros."],
  "Cornice speciale sul profilo e sulla card.": ["A special frame on your profile and card.","Marco especial en tu perfil y en tu tarjeta.","Moldura especial no seu perfil e no seu cartão."],
  "Sei una leggenda FUORI. Grazie.": ["You are a FUORI legend. Thank you.","Eres una leyenda FUORI. Gracias.","É uma lenda FUORI. Obrigado."],
  "🔥 Comincia oggi": ["🔥 Start today","🔥 Empieza hoy","🔥 Comece hoje"],
  "livello massimo": ["top level","nivel máximo","nível máximo"],
  "Trofei": ["Trophies","Trofeos","Troféus"],
  "Community": ["Community","Comunidad","Comunidade"],
  "Match": ["Match","Match","Match"],
  "Mappa": ["Map","Mapa","Mapa"],
  "Profilo": ["Profile","Perfil","Perfil"],
  "Preferiti": ["Favourites","Favoritos","Favoritos"],
  "Notifiche": ["Notifications","Notificaciones","Notificações"],
  "Chiudi": ["Close","Cerrar","Fechar"],
  "Apri": ["Open","Abrir","Abrir"],
  "Salva": ["Save","Guardar","Guardar"],
  "Quando": ["When","Cuándo","Quando"],
  "Ora": ["Now","Ahora","Agora"],
  "Vedi tutti": ["See all","Ver todos","Ver todos"],
  "senza foto": ["no photo","sin foto","sem foto"],
  "foto ✓": ["photo ✓","foto ✓","foto ✓"],
  "viso verificato": ["face verified","rostro verificado","rosto verificado"],
  "viso non verificato": ["face not verified","rostro no verificado","rosto não verificado"],
  "Creatività": ["Creativity","Creatividad","Criatividade"],
  "Cura di sé": ["Self-care","Cuidado personal","Cuidar de si"],
  "Anni 80": ["80s","Años 80","Anos 80"],
  "Anni 90": ["90s","Años 90","Anos 90"],
  "Anni 2000": ["2000s","Años 2000","Anos 2000"],
  "Musica italiana": ["Italian music","Música italiana","Música italiana"],
  "Musica napoletana": ["Neapolitan music","Música napolitana","Música napolitana"],
  "Musica siciliana": ["Sicilian music","Música siciliana","Música siciliana"],
  "Musica rock": ["Rock music","Música rock","Música rock"],
  "Musica pop": ["Pop music","Música pop","Música pop"],
  "Musica latina": ["Latin music","Música latina","Música latina"],
  "Musica gospel": ["Gospel music","Música gospel","Música gospel"],
  "Musica funk": ["Funk music","Música funk","Música funk"],
  "Musica country": ["Country music","Música country","Música country"],
  "Musica folk": ["Folk music","Música folk","Música folk"],
  "Musica house": ["House music","Música house","Música house"],
  "Musica trap": ["Trap music","Música trap","Música trap"],
  "Musica indie": ["Indie music","Música indie","Música indie"],
  "Musica alternativa": ["Alternative music","Música alternativa","Música alternativa"],
  "Musica rap": ["Rap music","Música rap","Música rap"],
  "Musica soul": ["Soul music","Música soul","Música soul"],
  "Musica elettronica": ["Electronic music","Música electrónica","Música eletrónica"],
  "Cresciute negli anni '90": ["90s kids","Niños de los 90","Crianças dos anos 90"],
  "Giochi da tavolo": ["Board games","Juegos de mesa","Jogos de tabuleiro"],
  "Benessere e lifestyle": ["Wellbeing and lifestyle","Bienestar y lifestyle","Bem-estar e lifestyle"],
  "Cibo e bevande": ["Food and drinks","Comida y bebida","Comida e bebida"],
  "Natura e avventure": ["Nature and adventures","Naturaleza y aventuras","Natureza e aventuras"],
  "Passatempi da casa": ["At-home pastimes","Pasatiempos en casa","Passatempos em casa"],
  "Social e contenuti": ["Social and content","Redes y contenido","Redes e conteúdo"],
  "Tutte": ["All","Todas","Todas"],
  "Scrivi la città dove vivi.": ["Write the city where you live.","Escribe la ciudad donde vives.","Escreva a cidade onde vive."],
  "La tua città": ["Your city","Tu ciudad","Sua cidade"],
  "L'attività c'è, manca l'evento. Puoi organizzarlo tu, anche stasera.": ["The activity is there, the event is missing. You can organize it yourself, even tonight.","La actividad está ahí, falta el acontecimiento. Puedes organizarlo tú mismo, incluso esta misma noche.","A atividade está aí, o evento está faltando. Você pode organizar você mesmo, mesmo esta noite."],
  "Crea un evento di": ["Create an event of","Crear un evento de","Crie um evento de"],
  "Nessun evento per «": ["No events for «","No hay eventos para «","Nenhum evento para «"],
  "Puoi crearlo tu, oppure vedere tutti gli eventi della zona.": ["You can create it yourself, or see all the events in the area.","Puedes crearlo tú mismo o ver todos los eventos de la zona.","Você mesmo pode criá-lo ou ver todos os eventos na área."],
  "Vedi tutti i ricordi": ["See all memories","Ver todos los recuerdos","Ver todas as memórias"],
  "C'è un evento nuovo": ["There is a new event","Hay un nuevo evento","Há um novo evento"],
  "Apri l'evento e partecipa ›": ["Open the event and participate ›","Abre el evento y participa ›","Abra o evento e participe ›"],
  "Nessun evento in programma adesso.": ["No events scheduled now.","No hay eventos programados ahora.","Nenhum evento agendado agora."],
  "Questo evento non c'è più: l'ho tolto dalla mappa.": ["This event is no longer there: I removed it from the map.","Este evento ya no está ahí: lo eliminé del mapa.","Este evento não existe mais: eu o removi do mapa."],
  "Questo evento è per": ["This event is for","Este evento es para","Este evento é para"],
  "Se l'età scritta nel tuo profilo non rientra, qui non puoi iscriverti: decide chi organizza.": ["If the age written in your profile does not fit, you cannot register here: the organizer decides.","Si la edad escrita en tu perfil no encaja, no puedes registrarte aquí: decide el organizador.","Se a idade escrita no seu perfil não couber, você não poderá se inscrever aqui: o organizador decide."],
  "Partecipa all'evento La chat si apre dopo l'iscrizione ›": ["Join the event The chat opens after registration ›","Únase al evento El chat se abre después del registro ›","Participe do evento O chat abre após a inscrição ›"],
  "💻 Evento online": ["💻 Online event","💻 Evento online","💻 Evento online"],
  "I posti sono": ["The places are","Los lugares son","Os lugares são"],
  "in tutto e ne restano": ["in all and remain","en todo y permanecer","em tudo e permanecer"],
  "Chi organizza può decidere chi entra.": ["Whoever organizes can decide who enters.","Quien organiza puede decidir quién entra.","Quem organiza pode decidir quem entra."],
  "Metti prima il primo e l'ultimo giorno.": ["Put the first and last day first.","Ponga primero el primer y el último día.","Coloque o primeiro e o último dia em primeiro lugar."],
  "Organizza qualcosa di nuovo e invita altre persone. Premi il pulsante + al centro per scegliere titolo, fotografie, categoria, date, luogo e descrizione.": ["Organize something new and invite other people. Press the + button in the center to choose title, photographs, category, dates, location and description.","Organiza algo nuevo e invita a otras personas. Pulsa el botón + en el centro para elegir título, fotografías, categoría, fechas, ubicación y descripción.","Organize algo novo e convide outras pessoas. Pressione o botão + no centro para escolher título, fotografias, categoria, datas, localização e descrição."],
  "Scopri le attività disponibili e unisciti a quelle che preferisci.": ["Discover the activities available and join the ones you like.","Descubre las actividades disponibles y apúntate a las que más te gusten.","Descubra as atividades disponíveis e participe nas que mais lhe agradam."],
  "Scegli il tuo stato d'animo e ricevi suggerimenti di attività già pronti.": ["Choose your mood and get ready-made activity suggestions.","Elija su estado de ánimo y obtenga sugerencias de actividades ya preparadas.","Escolha seu humor e receba sugestões de atividades prontas."],
  "Esplora eventi per argomento, dalle attività sportive alla musica, dai viaggi alla cultura.": ["Explore events by topic, from sports to music, from travel to culture.","Explore eventos por tema, desde deportes hasta música, desde viajes hasta cultura.","Explore eventos por tema, de esportes a música, de viagens a cultura."],
  "Visualizza gli eventi in base alla loro posizione.": ["View events based on their location.","Ver eventos según su ubicación.","Veja eventos com base em sua localização."],
  "Vuoi qualche idea?": ["Do you want some ideas?","¿Quieres algunas ideas?","Você quer algumas ideias?"],
  "Consulta tante proposte per trovare ispirazione.": ["Consult many proposals to find inspiration.","Consulta muchas propuestas para encontrar inspiración.","Consulte muitas propostas para encontrar inspiração."],
  "Puoi filtrare gli eventi per distanza, categoria e preferenze oppure esplorarli tutti.": ["You can filter events by distance, category and preferences or browse them all.","Puedes filtrar eventos por distancia, categoría y preferencias o explorarlos todos.","Você pode filtrar eventos por distância, categoria e preferências ou navegar por todos eles."],
  "➕ Crea un evento": ["➕ Create an event","➕ Crear un evento","➕ Crie um evento"],
  "Premi il pulsante + al centro per organizzare la tua attività. Scegli titolo, fotografie, categoria, date, luogo e descrizione. Puoi anche stabilire il numero di partecipanti, i requisiti di accesso, le modalità di approvazione e la scadenza delle iscrizioni.": ["Press the + button in the center to organize your activity. Choose title, photographs, category, dates, location and description. You can also determine the number of participants, entry requirements, approval methods and registration deadlines.","Pulsa el botón + en el centro para organizar tu actividad. Elige título, fotografías, categoría, fechas, ubicación y descripción. También puede determinar el número de participantes, los requisitos de ingreso, los métodos de aprobación y los plazos de inscripción.","Pressione o botão + no centro para organizar sua atividade. Escolha título, fotografias, categoria, datas, localização e descrição. Você também pode determinar o número de participantes, requisitos de entrada, métodos de aprovação e prazos de inscrição."],
  "Scegli il titolo del tuo evento: è la prima cosa che gli altri leggono.": ["Choose the title of your event: it's the first thing others read.","Elige el título de tu evento: es lo primero que leen los demás.","Escolha o título do seu evento: é a primeira coisa que os outros leem."],
  "Scegli le fotografie del tuo evento. Puoi anche stabilire titolo, categoria, date, luogo e descrizione.": ["Choose the photographs of your event. You can also establish title, category, dates, location and description.","Elige las fotografías de tu evento. También podrás establecer título, categoría, fechas, ubicación y descripción.","Escolha as fotografias do seu evento. Você também pode estabelecer título, categoria, datas, localização e descrição."],
  "Scegli la categoria giusta: aiuta gli altri a trovare il tuo evento tra le attività sportive, la musica, i viaggi e la cultura.": ["Choose the right category: help others find your event across sports, music, travel and culture.","Elija la categoría correcta: ayude a otros a encontrar su evento en deportes, música, viajes y cultura.","Escolha a categoria certa: ajude outras pessoas a encontrar seu evento nas áreas de esportes, música, viagens e cultura."],
  "Scegli le date dell'evento. Puoi anche stabilire titolo, fotografie, categoria, luogo e descrizione.": ["Choose the event dates. You can also establish title, photographs, category, location and description.","Elige las fechas del evento. También podrás establecer título, fotografías, categoría, ubicación y descripción.","Escolha as datas do evento. Você também pode estabelecer título, fotografias, categoria, localização e descrição."],
  "Scegli il luogo dell'evento. Con Portami lì chi partecipa può aprire direttamente il navigatore e raggiungerlo.": ["Choose the location of the event. With Take me there those who participate can directly open the navigator and reach it.","Elija la ubicación del evento. Con Llévame allí quienes participen pueden abrir directamente el navegador y acceder a él.","Escolha o local do evento. Com Leve-me lá quem participar pode abrir diretamente o navegador e acessá-lo."],
  "Scrivi una breve descrizione: cosa farete, cosa portare e quello che serve per stare bene insieme.": ["Write a short description: what you will do, what to bring and what you need to feel good together.","Escribe una breve descripción: qué haréis, qué traeréis y qué necesitáis para sentiros bien juntos.","Escreva uma breve descrição: o que vocês farão, o que levar e o que precisam para se sentirem bem juntos."],
  "Puoi stabilire il numero di partecipanti. Una volta pubblicato, gli altri utenti potranno scoprirlo e partecipare secondo le condizioni che hai stabilito.": ["You can set the number of participants. Once published, other users will be able to discover it and participate according to the conditions you have established.","Puede establecer el número de participantes. Una vez publicado, otros usuarios podrán descubrirlo y participar según las condiciones que hayas establecido.","Você pode definir o número de participantes. Uma vez publicado, outros usuários poderão descobri-lo e participar de acordo com as condições que você estabeleceu."],
  "Puoi stabilire i requisiti di accesso all'evento. Gli altri potranno partecipare secondo le condizioni che hai scelto.": ["You can set the entry requirements for the event. Others will be able to participate according to the conditions you have chosen.","Puede establecer los requisitos de entrada para el evento. Otros podrán participar según las condiciones que hayas elegido.","Você pode definir os requisitos de entrada para o evento. Outros poderão participar de acordo com as condições que você escolheu."],
  "Modalità di approvazione": ["Approval method","Método de aprobación","Método de aprovação"],
  "Puoi decidere le modalità di approvazione delle richieste di partecipazione.": ["You can decide how participation requests are approved.","Puedes decidir cómo se aprueban las solicitudes de participación.","Você pode decidir como as solicitações de participação serão aprovadas."],
  "Scadenza delle iscrizioni": ["Registration deadline","Fecha límite de inscripción","Prazo de inscrição"],
  "Puoi stabilire la scadenza delle iscrizioni: dopo quel momento non si entra più, secondo le condizioni che hai scelto.": ["You can set the registration deadline: after that moment you will no longer be able to enter, according to the conditions you have chosen.","Puedes establecer la fecha límite de inscripción: después de ese momento ya no podrás ingresar, según las condiciones que hayas elegido.","Você pode definir o prazo de inscrição: após esse momento você não poderá mais entrar, de acordo com as condições que escolheu."],
  "Pubblica l'evento": ["Publish the event","Publicar el evento","Publique o evento"],
  "Una volta pubblicato, gli altri utenti potranno scoprirlo e partecipare secondo le condizioni che hai stabilito.": ["Once published, other users will be able to discover it and participate according to the conditions you have established.","Una vez publicado, otros usuarios podrán descubrirlo y participar según las condiciones que hayas establecido.","Uma vez publicado, outros usuários poderão descobri-lo e participar de acordo com as condições que você estabeleceu."],
  "📅 Partecipa a un evento": ["📅 Attend an event","📅 Asiste a un evento","📅 Participe de um evento"],
  "Apri un evento per conoscere tutti i dettagli e richiedere la partecipazione, quando necessario. Una volta ammesso, potrai accedere alla chat di gruppo, conoscere gli altri partecipanti e organizzarti prima dell'incontro.": ["Open an event to find out all the details and request participation when necessary. Once admitted, you will be able to access the group chat, meet the other participants and organize yourself before the meeting.","Abre un evento para conocer todos los detalles y solicitar participación cuando sea necesario. Una vez admitido podrás acceder al chat grupal, conocer al resto de participantes y organizarte antes de la reunión.","Abra um evento para saber todos os detalhes e solicite participação quando necessário. Uma vez admitido, você poderá acessar o chat em grupo, conhecer os demais participantes e se organizar antes do encontro."],
  "Una volta ammesso, potrai accedere alla chat di gruppo, conoscere gli altri partecipanti e organizzarti prima dell'incontro.": ["Once admitted, you will be able to access the group chat, meet the other participants and organize yourself before the meeting.","Una vez admitido podrás acceder al chat grupal, conocer al resto de participantes y organizarte antes de la reunión.","Uma vez admitido, você poderá acessar o chat em grupo, conhecer os demais participantes e se organizar antes do encontro."],
  "Portami lì": ["Take me there","Llévame allí","Leve-me lá"],
  "Con Portami lì puoi aprire direttamente il navigatore e raggiungere il luogo dell'evento.": ["With Take me there you can directly open the navigator and reach the event location.","Con Llévame allí puedes abrir directamente el navegador y llegar al lugar del evento.","Com Leve-me lá você pode abrir diretamente o navegador e chegar ao local do evento."],
  "Apri un evento per conoscere tutti i dettagli e richiedere la partecipazione, quando necessario.": ["Open an event to find out all the details and request participation when necessary.","Abre un evento para conocer todos los detalles y solicitar participación cuando sea necesario.","Abra um evento para saber todos os detalhes e solicite participação quando necessário."],
  "Condividi fotografie dei tuoi eventi, scopri quelle pubblicate dagli altri utenti, commenta e rivivi insieme i momenti più belli.": ["Share photographs of your events, discover those published by other users, comment and relive the best moments together.","Comparte fotografías de tus eventos, descubre las publicadas por otros usuarios, comenta y revive los mejores momentos juntos.","Compartilhe fotos dos seus eventos, descubra as publicadas por outros usuários, comente e reviva os melhores momentos juntos."],
  "Condividi fotografie dei tuoi eventi e racconta quello che avete fatto. Quello che pubblichi lo vedono gli altri utenti.": ["Share photographs of your events and talk about what you did. What you post can be seen by other users.","Comparte fotografías de tus eventos y habla de lo que hiciste. Lo que publicas puede ser visto por otros usuarios.","Compartilhe fotos de seus eventos e fale sobre o que você fez. O que você publica pode ser visto por outros usuários."],
  "Commenta le fotografie e scopri quelle pubblicate dagli altri utenti. Così rivivete insieme i momenti più belli.": ["Comment on the photographs and discover those published by other users. So you can relive the best moments together.","Comenta las fotografías y descubre las publicadas por otros usuarios. Para que podáis revivir los mejores momentos juntos.","Comente as fotografias e descubra aquelas publicadas por outros usuários. Para que vocês possam reviver os melhores momentos juntos."],
  "Metti il cuore alle fotografie che ti piacciono e scopri quelle pubblicate dagli altri utenti.": ["Put your heart into the photographs you like and discover those published by other users.","Pon tu corazón en las fotografías que te gustan y descubre las publicadas por otros usuarios.","Coloque o seu coração nas fotografias que você gosta e descubra aquelas publicadas por outros usuários."],
  "🕒 Ricordi": ["🕒 Memories","🕒 Recuerdos","🕒 Memórias"],
  "Qui trovi gli eventi conclusi, puoi vedere chi ha partecipato e lasciare una valutazione. I tuoi giudizi aiutano gli altri a scegliere le esperienze e gli organizzatori.": ["Here you can find the completed events, you can see who participated and leave a rating. Your reviews help others choose experiences and organizers.","Aquí podrás encontrar los eventos completados, podrás ver quién participó y dejar una calificación. Tus reseñas ayudan a otros a elegir experiencias y organizadores.","Aqui você encontra os eventos concluídos, pode ver quem participou e deixar uma avaliação. Suas avaliações ajudam outras pessoas a escolher experiências e organizadores."],
  "Lascia una valutazione sugli eventi conclusi: i tuoi giudizi aiutano gli altri a scegliere le esperienze e gli organizzatori.": ["Leave a rating on the completed events: your reviews help others choose experiences and organizers.","Deje una calificación sobre los eventos completados: sus reseñas ayudan a otros a elegir experiencias y organizadores.","Deixe uma avaliação dos eventos concluídos: suas avaliações ajudam outras pessoas a escolher experiências e organizadores."],
  "Filtri dei Ricordi": ["Memory Filters","Filtros de memoria","Filtros de memória"],
  "Sono disponibili filtri per trovare facilmente ciò che cerchi tra gli eventi conclusi.": ["Filters are available to easily find what you are looking for among the completed events.","Hay filtros disponibles para encontrar fácilmente lo que busca entre los eventos completados.","Filtros estão disponíveis para encontrar facilmente o que você procura entre os eventos concluídos."],
  "Qui trovi gli eventi conclusi e puoi vedere chi ha partecipato.": ["Here you can find completed events and see who participated.","Aquí puede encontrar eventos completados y ver quién participó.","Aqui você pode encontrar eventos concluídos e ver quem participou."],
  "♡ Preferiti": ["♡ Favorites","♡ Favoritos","♡ Favoritos"],
  "Ritrova tutti gli eventi che hai salvato per consultarli o partecipare in un secondo momento.": ["Find all the events you saved to consult or participate later.","Encuentra todos los eventos que guardaste para consultarlos o participar más tarde.","Encontre todos os eventos que você salvou para consultar ou participar mais tarde."],
  "👤 Profilo": ["👤 Profile","👤 Perfil","👤 Perfil"],
  "Completa il tuo profilo con una fotografia personale, età, genere e una breve descrizione di te, delle tue passioni e dei tuoi interessi. La verifica tramite selfie conferma che la fotografia del profilo ti rappresenta.": ["Complete your profile with a personal photograph, age, gender and a brief description of yourself, your passions and interests. Selfie verification confirms that your profile photograph represents you.","Completa tu perfil con una fotografía personal, edad, sexo y una breve descripción tuya, tus pasiones e intereses. La verificación de selfies confirma que tu fotografía de perfil te representa.","Complete o seu perfil com uma fotografia pessoal, idade, sexo e uma breve descrição sua, das suas paixões e interesses. A verificação de selfie confirma que a fotografia do seu perfil representa você."],
  "Completa il tuo profilo con una fotografia personale. La verifica tramite selfie conferma che la fotografia del profilo ti rappresenta.": ["Complete your profile with a personal photograph. Selfie verification confirms that your profile photograph represents you.","Completa tu perfil con una fotografía personal. La verificación de selfies confirma que tu fotografía de perfil te representa.","Complete seu perfil com uma fotografia pessoal. A verificação de selfie confirma que a fotografia do seu perfil representa você."],
  "Completa il tuo profilo con la tua età, insieme a fotografia, genere e una breve descrizione di te.": ["Complete your profile with your age, along with photography, gender and a short description about yourself.","Completa tu perfil con tu edad, junto con fotografía, género y una breve descripción sobre ti.","Complete seu perfil com sua idade, fotografia, gênero e uma breve descrição sobre você."],
  "Completa il tuo profilo con il tuo genere, insieme a fotografia, età e una breve descrizione di te.": ["Complete your profile with your gender, along with photography, age and a short description about yourself.","Completa tu perfil con tu género, junto con fotografía, edad y una breve descripción sobre ti.","Complete seu perfil com seu gênero, fotografia, idade e uma breve descrição sobre você."],
  "Scrivi una breve descrizione di te, delle tue passioni e dei tuoi interessi.": ["Write a short description of yourself, your passions and your interests.","Escribe una breve descripción de ti mismo, tus pasiones y tus intereses.","Escreva uma breve descrição sobre você, suas paixões e seus interesses."],
  "La verifica tramite selfie conferma che la fotografia del profilo ti rappresenta. È richiesta per partecipare e organizzare eventi e contribuisce a rendere gli incontri più trasparenti.": ["Selfie verification confirms that your profile photograph represents you. It is required to participate and organize events and helps make meetings more transparent.","La verificación de selfies confirma que tu fotografía de perfil te representa. Es necesario para participar y organizar eventos y ayuda a que las reuniones sean más transparentes.","A verificação de selfie confirma que a fotografia do seu perfil representa você. É necessário participar e organizar eventos e ajuda a tornar as reuniões mais transparentes."],
  "Dalle impostazioni puoi aggiornare i tuoi interessi e gestire le preferenze dell'app.": ["From the settings you can update your interests and manage app preferences.","Desde la configuración puedes actualizar tus intereses y administrar las preferencias de la aplicación.","Nas configurações você pode atualizar seus interesses e gerenciar preferências de aplicativos."],
  "Il tuo profilo": ["Your profile","Tu perfil","Seu perfil"],
  "Per partecipare e organizzare eventi serve un profilo completo: fotografia personale, età, genere, una breve descrizione di te e la verifica tramite selfie.": ["To participate and organize events you need a complete profile: personal photograph, age, gender, a brief description of yourself and selfie verification.","Para participar y organizar eventos necesitas un perfil completo: fotografía personal, edad, sexo, una breve descripción tuya y verificación selfie.","Para participar e organizar eventos você precisa de um perfil completo: fotografia pessoal, idade, sexo, uma breve descrição sua e verificação de selfie."],
  "Hai bisogno di un'idea? Chiedi all'assistente! Puoi ricevere suggerimenti su eventi, attività, luoghi, sport, esperienze, organizzazione e preparazione delle tue iniziative. Puoi chiedere consigli, esplorare nuove possibilità e trovare ispirazione.": ["Do you need an idea? Ask the assistant! You can receive suggestions on events, activities, places, sports, experiences, organization and preparation of your initiatives. You can ask for advice, explore new possibilities and find inspiration.","¿Necesitas una idea? ¡Pregúntale al asistente! Podrás recibir sugerencias sobre eventos, actividades, lugares, deportes, experiencias, organización y preparación de tus iniciativas. Puedes pedir consejo, explorar nuevas posibilidades y encontrar inspiración.","Você precisa de uma ideia? Pergunte ao assistente! Poderá receber sugestões de eventos, atividades, locais, desportos, experiências, organização e preparação das suas iniciativas. Você pode pedir conselhos, explorar novas possibilidades e encontrar inspiração."],
  "Puoi chiedere consigli all'assistente anche con la voce. Il microfono serve per utilizzare le funzioni vocali dell'assistente.": ["You can also ask the assistant for advice with your voice. The microphone is used to use the assistant's voice functions.","También puedes pedirle consejo al asistente con tu voz. El micrófono se utiliza para utilizar las funciones de voz del asistente.","Você também pode pedir conselhos ao assistente com sua voz. O microfone é usado para usar as funções de voz do assistente."],
  "Puoi ricevere suggerimenti su eventi, attività, luoghi, sport, esperienze, organizzazione e preparazione delle tue iniziative.": ["You can receive suggestions on events, activities, places, sports, experiences, organization and preparation of your initiatives.","Podrás recibir sugerencias sobre eventos, actividades, lugares, deportes, experiencias, organización y preparación de tus iniciativas.","Poderá receber sugestões de eventos, atividades, locais, desportos, experiências, organização e preparação das suas iniciativas."],
  "Puoi consultare le condizioni di utilizzo, l'informativa sulla privacy e gestire le autorizzazioni dalle impostazioni. Ogni autorizzazione viene richiesta quando serve alla relativa funzionalità.": ["You can consult the terms of use, the privacy policy and manage permissions from the settings. Each authorization is requested when it is needed for the relevant functionality.","Puedes consultar los términos de uso, la política de privacidad y gestionar los permisos desde la configuración. Cada autorización se solicita cuando es necesaria para la funcionalidad correspondiente.","Você pode consultar os termos de uso, a política de privacidade e gerenciar as permissões nas configurações. Cada autorização é solicitada quando é necessária para a funcionalidade relevante."],
  "La posizione serve per trovare eventi vicino a te.": ["The location is used to find events near you.","La ubicación se utiliza para encontrar eventos cerca de usted.","A localização é usada para encontrar eventos perto de você."],
  "La fotocamera serve per scattare foto e verificare il profilo.": ["The camera is used to take photos and verify your profile.","La cámara se utiliza para tomar fotografías y verificar su perfil.","A câmera é usada para tirar fotos e verificar seu perfil."],
  "La galleria serve per caricare le tue fotografie.": ["The gallery is used to upload your photographs.","La galería se utiliza para subir tus fotografías.","A galeria é usada para fazer upload de suas fotografias."],
  "Il microfono serve per utilizzare le funzioni vocali dell'assistente.": ["The microphone is used to use the assistant's voice functions.","El micrófono se utiliza para utilizar las funciones de voz del asistente.","O microfone é usado para usar as funções de voz do assistente."],
  "Le notifiche servono per ricevere aggiornamenti su eventi, messaggi e partecipazioni.": ["Notifications are used to receive updates on events, messages and participations.","Las notificaciones se utilizan para recibir actualizaciones sobre eventos, mensajes y participaciones.","As notificações são utilizadas para receber atualizações sobre eventos, mensagens e participações."],
  "Ogni autorizzazione viene richiesta quando serve alla relativa funzionalità. Puoi gestirla anche dalle impostazioni del telefono.": ["Each authorization is requested when it is needed for the relevant functionality. You can also manage it from your phone settings.","Cada autorización se solicita cuando es necesaria para la funcionalidad correspondiente. También puedes gestionarlo desde la configuración de tu teléfono.","Cada autorização é solicitada quando é necessária para a funcionalidade relevante. Você também pode gerenciá-lo nas configurações do telefone."],
  "Puoi consultare le condizioni di utilizzo dalle impostazioni.": ["You can consult the conditions of use from the settings.","Puedes consultar las condiciones de uso desde los ajustes.","Você pode consultar as condições de uso nas configurações."],
  "Puoi consultare l'informativa sulla privacy dalle impostazioni. I tuoi dati vengono trattati secondo l'informativa e i consensi prestati.": ["You can consult the privacy policy from the settings. Your data is processed according to the information and consent given.","Puedes consultar la política de privacidad desde los ajustes. Sus datos son tratados de acuerdo con la información y el consentimiento prestado.","Você pode consultar a política de privacidade nas configurações. Os seus dados são tratados de acordo com a informação e consentimento prestados."],
  "Età minima e massima": ["Minimum and maximum age","Edad mínima y máxima","Idade mínima e máxima"],
  "Come si entra": ["How to enter","Como entrar","Como entrar"],
  "(?:tipo|evento)": ["(?:type|event)","(?:tipo|evento)","(?:tipo|evento)"],
  "avvisi attivi per te": ["active alerts for you","alertas activas para ti","alertas ativos para você"],
  "Foto da verificare (": ["Photos to check (","Fotos para comprobar (","Fotos para conferir ("],
  "Niente da verificare: sono tutte a posto.": ["Nothing to check: they are all fine.","Nada que comprobar: están todos bien.","Nada a verificar: estão todos bem."],
  "persone nell'app": ["people in the app","personas en la aplicación","pessoas no aplicativo"],
  "eventi in corso": ["ongoing events","eventos en curso","eventos em andamento"],
  "prossime 24 ore": ["next 24 hours","las próximas 24 horas","próximas 24 horas"],
  "eventi in programma": ["scheduled events","eventos programados","eventos programados"],
  "persone iscritte": ["registered people","personas registradas","pessoas cadastradas"],
  "messaggi nell'ora": ["messages in the hour","mensajes en la hora","mensagens na hora"],
  "degli eventi è": ["of events is","de eventos es","de eventos é"],
  "degli eventi è a": ["of events is a","de eventos es un","de eventos é um"],
  "la zona più attiva": ["the most active area","la zona más activa","a área mais ativa"],
  "è il giorno con più eventi": ["it is the day with the most events","es el día con más eventos","é o dia com mais eventos"],
  "è la fascia preferita": ["it is the preferred band","es la banda preferida","é a banda preferida"],
  "degli eventi": ["of events","de eventos","de eventos"],
  "dei posti è occupato": ["some seats are occupied","algunos asientos están ocupados","alguns assentos estão ocupados"],
  "sugli eventi in programma": ["on scheduled events","en eventos programados","em eventos programados"],
  "torna a un secondo evento": ["return to a second event","volver a un segundo evento","retornar a um segundo evento"],
  "persone che non si fermano alla prima volta": ["people who don't stop at the first time","gente que no para a la primera","pessoas que não param na primeira vez"],
  "anni è l'età media": ["years is the average age","años es la edad promedio","anos é a idade média"],
  "di chi ha un profilo": ["of those who have a profile","de los que tienen un perfil","de quem tem perfil"],
  "eventi questa settimana": ["events this week","eventos esta semana","eventos esta semana"],
  "la settimana prima": ["the week before","la semana anterior","na semana anterior"],
  "Cosa dicono i numeri Appena ci saranno eventi e persone, qui trovi le frasi che leggono i numeri.": ["What the numbers say As soon as there are events and people, here you will find the sentences that read the numbers.","Lo que dicen los números Tan pronto como haya eventos y personas, aquí encontrarás las frases que leen los números.","O que dizem os números Assim que houver acontecimentos e pessoas, aqui você encontrará as frases que leem os números."],
  "persone nella community": ["people in the community","personas en la comunidad","pessoas da comunidade"],
  "eventi creati in tutto": ["events created throughout","eventos creados a lo largo","eventos criados em todo"],
  "persone per evento": ["people per event","personas por evento","pessoas por evento"],
  "persone che tornano": ["people coming back","gente que regresa","pessoas voltando"],
  "a più di un evento": ["to more than one event","a más de un evento","para mais de um evento"],
  "sugli eventi in arrivo": ["about upcoming events","sobre los próximos eventos","sobre os próximos eventos"],
  "con foto": ["with photo","con foto","com foto"],
  "eventi con chat": ["events with chat","eventos con chat","eventos com bate-papo"],
  "nuovi questa settimana": ["new this week","nuevo esta semana","novidade esta semana"],
  "voto medio dei ricordi": ["average rating of memories","calificación promedio de recuerdos","classificação média de memórias"],
  "età media": ["average age","edad promedio","idade média"],
  "Ancora niente da contare.": ["Still nothing to count.","Aún no hay nada que contar.","Ainda nada para contar."],
  "Persone diverse, giorno per giorno": ["Different people, day by day","Personas diferentes, día a día.","Pessoas diferentes, dia após dia"],
  "ultimi 7 giorni": ["last 7 days","últimos 7 días","últimos 7 dias"],
  "dal primo anno a oggi": ["from the first year to today","desde el primer año hasta hoy","do primeiro ano até hoje"],
  "Come va nel tempo": ["How it goes over time","Como va con el tiempo","Como vai ao longo do tempo"],
  "Gli eventi che stanno riempiendo Nessun evento in programma con posti prenotati.": ["The events that are filling up No events scheduled with reserved seats.","Los eventos que se van llenando No hay eventos programados con asientos reservados.","Os eventos que estão lotando Não há eventos agendados com lugares reservados."],
  "Eventi per categoria": ["Events by category","Eventos por categoría","Eventos por categoria"],
  "Percentuale sul totale degli eventi creati.": ["Percentage of total events created.","Porcentaje del total de eventos creados.","Porcentagem do total de eventos criados."],
  "Eventi per città": ["Events by city","Eventos por ciudad","Eventos por cidade"],
  "Foto, viso verificato o invito: come sono impostati gli eventi.": ["Photo, verified face or invitation: How events are set up.","Foto, rostro verificado o invitación: cómo se organizan los eventos.","Foto, rosto verificado ou convite: como são organizados os eventos."],
  "Giorni della settimana": ["Days of the week","Días de la semana","Dias da semana"],
  "Quando si esce, sugli eventi degli ultimi 3 mesi.": ["When you go out, about the events of the last 3 months.","Cuando sales, sobre los acontecimientos de los últimos 3 meses.","Quando você sai, sobre os acontecimentos dos últimos 3 meses."],
  "Fasce della giornata": ["Times of the day","Horas del día","Horas do dia"],
  "Mattina, pomeriggio, sera, notte.": ["Morning, afternoon, evening, night.","Mañana, tarde, tarde, noche.","Manhã, tarde, noite, noite."],
  "Interessi più scelti": ["More select interests","Intereses más selectos","Mais interesses selecionados"],
  "Adesso non riesco a leggere la coda: riprova tra poco.": ["Now I can't read the queue: try again soon.","Ahora no puedo leer la cola: inténtalo de nuevo pronto.","Agora não consigo ler a fila: tente novamente em breve."],
  "Foto profilo cambiata": ["Profile photo changed","Foto de perfil cambiada","Foto do perfil alterada"],
  "Verifica da guardare": ["Check to watch","Comprobar para mirar","Verifique para assistir"],
  "Si è iscritto a un evento": ["He signed up for an event","Se inscribió en un evento.","Ele se inscreveu em um evento"],
  "Come ti sentono Ancora nessuna risposta: l'umore lo si sceglie una volta al giorno.": ["How they hear you Still no response: you choose your mood once a day.","Cómo te escuchan Aún no hay respuesta: eliges tu estado de ánimo una vez al día.","Como eles ouvem você Ainda sem resposta: você escolhe seu humor uma vez por dia."],
  "Come si sentono": ["How they feel","Como se sienten","Como eles se sentem"],
  "giorni · oggi": ["days · today","días · hoy","dias · hoje"],
  "Cosa stanno facendo adesso": ["What are they doing now","¿Qué están haciendo ahora?","O que eles estão fazendo agora"],
  "Ancora niente. Appena qualcuno apre l'app o tocca qualcosa, lo vedi qui.": ["Still nothing. As soon as someone opens the app or taps something, you see it here.","Todavía nada. Tan pronto como alguien abre la aplicación o toca algo, lo verás aquí.","Ainda nada. Assim que alguém abrir o aplicativo ou tocar em algo, você verá aqui."],
  "Tempo nell'app · ultime 24 ore": ["Time in the app · last 24 hours","Tiempo en la aplicación · últimas 24 horas","Tempo no aplicativo · últimas 24 horas"],
  "ultime 24 ore": ["last 24 hours","últimas 24 horas","últimas 24 horas"],
  "a persona, su": ["per person, up","por persona, arriba","por pessoa, até"],
  "Nessun tempo registrato nelle ultime 24 ore.": ["No time recorded in the last 24 hours.","No se registró ningún tiempo en las últimas 24 horas.","Nenhum tempo registrado nas últimas 24 horas."],
  "Nessun altro dentro in questo momento: solo tu.": ["No one else inside right now: just you.","No hay nadie más dentro en este momento: solo tú.","Não há mais ninguém lá dentro agora: só você."],
  "Nessun voto ancora. Quando qualcuno vota un ricordo, compare qui con il nome.": ["No votes yet. When someone votes on a memory, it appears here with the name.","Aún no hay votos. Cuando alguien vota una memoria, ésta aparece aquí con el nombre.","Ainda não há votos. Quando alguém vota em uma lembrança, ela aparece aqui com o nome."],
  "det-photos, .ev-photos, .foto-grid, .pgrid": ["det-photos, .ev-photos, .foto-grid, .pgrid","fotos-det, fotos-ev, .foto-grid, .pgrid","det-fotos, .ev-fotos, .foto-grid, .pgrid"],
  "apri mappa": ["open map","abrir mapa","abrir mapa"],
  "errore automatico": ["automatic error","error automático","erro automático"],
  "non funziona": ["it does not work","no funciona","não funciona"],
  "Avvisi sul telefono Nessun telefono iscritto: così gli avvisi non possono arrivare a nessuno.": ["Alerts on your phone No registered phone: so the alerts cannot reach anyone.","Alertas en tu teléfono Ningún teléfono registrado: por lo que las alertas no pueden llegar a nadie.","Alertas no seu telefone Nenhum telefone cadastrado: portanto, os alertas não podem chegar a ninguém."],
  "nessun invio riuscito": ["no successful sending","ningún envío exitoso","nenhum envio bem-sucedido"],
  "Avvisi sul telefono": ["Alerts on your phone","Alertas en tu teléfono","Alertas no seu telefone"],
  "Se qui dice \"ultimo arrivato\" ma sul telefono non vedi niente, gli avvisi sono spenti nelle impostazioni di Android per Chrome o per FUORI.": ["If it says \"newest arrival\" here but you don't see anything on your phone, alerts are turned off in your Android settings for Chrome or OUT.","Si dice \"recién llegado\" aquí pero no ve nada en su teléfono, las alertas están desactivadas en la configuración de Android para Chrome o OUT.","Se estiver escrito \"chegada mais recente\" aqui, mas você não vir nada no seu telefone, os alertas estão desativados nas configurações do Android para Chrome ou OUT."],
  "Nessun telefono da avvisare.": ["No phone to notify.","No hay teléfono para avisar.","Não há telefone para avisar."],
  "Non sono riuscita a mandarlo.": ["I couldn't send it.","No pude enviarlo.","Não consegui enviar."],
  "Segnalazioni Nessuna segnalazione, per ora. Se qualcosa non va, lo vedi qui.": ["Reports No reports, for now. If something is wrong, you see it here.","Informes No hay informes, por ahora. Si algo anda mal, lo verás aquí.","Relatórios Nenhum relatório, por enquanto. Se algo estiver errado, você vê aqui."],
  "Hai chiesto: torna come prima": ["You asked: go back to how it was before","Tu preguntaste: vuelve a como era antes","Você perguntou: volte a ser como era antes"],
  "Hai chiesto: prima chiedi a me e aspetta l'ok": ["You asked: ask me first and wait for the ok","Preguntaste: pregúntame primero y espera el ok.","Você perguntou: me pergunte primeiro e espere o ok"],
  "Hai chiesto: modifica": ["You asked: edit","Preguntaste: editar","Você perguntou: editar"],
  "posso sistemarlo io": ["I can fix it","puedo arreglarlo","Eu posso consertar isso"],
  "Cosa succede": ["What happens","Lo que sucede","O que acontece"],
  "Perché": ["Why","Por qué","Por que"],
  "Come si risolve": ["How it is solved","Como se soluciona","Como é resolvido"],
  "Torna come prima": ["It goes back to how it was before","Vuelve a ser como era antes.","Isso volta a ser como era antes"],
  "Dimmi tu come": ["Tell me how","Dime como","Diga-me como"],
  "Niente da fare qui.": ["Nothing to do here.","Nada que hacer aquí.","Nada para fazer aqui."],
  "Ricevuto. Lo leggo io e lo sistemo.": ["Received. I'll read it and fix it.","Recibió. Lo leeré y lo arreglaré.","Recebido. Vou ler e consertar."],
  "Non sono riuscita a salvare: riprova.": ["I couldn't save: try again.","No pude guardar: inténtalo de nuevo.","Não consegui salvar: tente novamente."],
  "torna come prima": ["it goes back to how it was before","vuelve a ser como era antes","volta a ser como era antes"],
  "Copiato. Incollamelo qui in chat e lo faccio.": ["Copied. Paste it here in the chat and I'll do it.","Copiado. Pégalo aquí en el chat y lo haré.","Copiado. Cole aqui no chat que eu faço."],
  "Non riesco a copiare: dimmi a voce il numero della segnalazione.": ["I can't copy: tell me the report number orally.","No puedo copiar: dime el número del informe oralmente.","Não consigo copiar: diga-me o número do relatório oralmente."],
  "Scrivi almeno due parole, così capisco.": ["Write at least two words, so I understand.","Escribe al menos dos palabras para que entienda.","Escreva pelo menos duas palavras, para que eu entenda."],
  "Non riesco a leggere le persone.": ["I can't read people.","No puedo leer a la gente.","Eu não consigo ler as pessoas."],
  "Ancora nessuno: appena qualcuno entra lo vedi qui.": ["No one yet: as soon as someone enters you see them here.","Nadie todavía: en cuanto alguien entra lo ves aquí.","Ninguém ainda: assim que alguém entra você vê aqui."],
  "evento cancellato": ["event cancelled","evento cancelado","evento cancelado"],
  "Ha fatto": ["He did","El lo hizo","Ele fez"],
  "iscritta/o il": ["registered on","registrado en","registrado em"],
  "Non riesco a leggere i numeri adesso. Riprova tra poco: se resta così, rientra con la tua mail.": ["I can't read the numbers now. Try again shortly: if it stays like this, come back with your email.","No puedo leer los números ahora. Vuelve a intentarlo en breve: si sigue así, vuelve con tu correo electrónico.","Não consigo ler os números agora. Tente novamente em breve: se continuar assim, volte com seu e-mail."],
  "Voglio conoscere gente": ["I want to meet people","Quiero conocer gente","Eu quero conhecer pessoas"],
  "Neoarrivati in città": ["New arrivals in the city","Recién llegados a la ciudad.","Novidades na cidade"],
  "Qualcosa non è partito. Tocca Ricarica: sistemo tutto da solo.": ["Something didn't go away. Tap Reload: I'll fix everything myself.","Algo no desapareció. Toca Recargar: arreglaré todo yo mismo.","Algo não desapareceu. Toque em Recarregar: eu mesmo consertarei tudo."],
  "? Nessun nome registrato per questo ricordo.": ["? No name recorded for this memory.","? No hay ningún nombre registrado para esta memoria.","? Nenhum nome registrado para esta memória."],
  "La foto si sta ancora caricando: aspetta un attimo e poi salva.": ["The photo is still loading: wait a moment and then save.","La foto aún se está cargando: espera un momento y luego guárdala.","A foto ainda está carregando: espere um momento e salve."],
  "a che fare con questo.": ["to do with this.","que ver con esto.","a ver com isso."],
  "Nessun evento adesso: puoi crearlo tu.": ["No events now: you can create it yourself.","No hay eventos ahora: puedes crearlo tú mismo.","Nenhum evento agora: você mesmo pode criá-lo."],
  "eventi da vedere.": ["events to see.","Eventos para ver.","eventos para ver."],
  "km che hai scelto": ["km you chose","km tu elegiste","km você escolheu"],
  "Sicurezza Nessun tentativo strano: il tuo profilo si apre solo dal tuo telefono.": ["Security No weird attempts: your profile only opens from your phone.","Seguridad Sin intentos extraños: tu perfil solo se abre desde tu teléfono.","Segurança Sem tentativas estranhas: seu perfil só abre no seu telefone."],
  "Tentativi di entrare nel tuo account da altri telefoni. Restano qui finché non li guardi tu.": ["Attempts to log into your account from other phones. They stay here until you look at them.","Intenta iniciar sesión en su cuenta desde otros teléfonos. Se quedan aquí hasta que los miras.","Tenta fazer login em sua conta de outros telefones. Eles ficam aqui até você olhar para eles."],
  "nessun evento": ["no events","sin eventos","nenhum evento"],
  "sulla mappa": ["on the map","en el mapa","no mapa"],
  "Niente di nuovo per ora. Quando succede qualcosa — un messaggio nel gruppo, una richiesta, un evento che sta per cominciare — lo trovi qui.": ["Nothing new for now. When something happens — a message in the group, a request, an event that's about to begin — you find it here.","Nada nuevo por ahora. Cuando sucede algo (un mensaje en el grupo, una solicitud, un evento que está por comenzar), lo encontrará aquí.","Nada de novo por enquanto. Quando algo acontece — uma mensagem no grupo, um pedido, um evento que está prestes a começar — você encontra aqui."],
  "Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao. Oppure tocca Ricomincia per rivedere chi hai lasciato passare.": ["Widen the area or remove an interest: someone is always waiting for a hello. Or tap Start over to see again the people you skipped.","Amplía la zona o quita un interés: siempre hay alguien esperando un saludo. O toca Empezar de nuevo para volver a ver a quienes dejaste pasar.","Amplie a zona ou tire um interesse: há sempre alguém à espera de um olá. Ou toque em Recomeçar para rever quem deixou passar."],
  "Nessun interesse in comune: a volte basta un ciao.": ["No common interests: sometimes a hello is enough.","Sin intereses comunes: a veces un saludo es suficiente.","Sem interesses comuns: às vezes um olá é suficiente."],
  "Tocca al centro per vedere tutto": ["Tap in the center to see everything","Toca en el centro para ver todo","Toque no centro para ver tudo"],
  "ai lati per le altre foto": ["on the sides for the other photos","a los lados para las otras fotos","nas laterais para as outras fotos"],
  "Avete scelto la stessa cosa": ["You chose the same thing","Tu elegiste lo mismo","Você escolheu a mesma coisa"],
  "Ora create l'evento: l'altra persona lo vede e si iscrive.": ["Now create the event: the other person sees it and signs up.","Ahora crea el evento: la otra persona lo ve y se registra.","Agora crie o evento: a outra pessoa vê e se inscreve."],
  "Scegli tu per primo: la sua scelta resta segreta finché non scegliete la stessa cosa.": ["You choose first: his choice remains secret until you choose the same thing.","Tú eliges primero: su elección permanece secreta hasta que elijas lo mismo.","Você escolhe primeiro: a escolha dele permanece secreta até que você escolha a mesma coisa."],
  "Un'idea nata da un match FUORI con": ["An idea born from a match OUT with","Una idea nacida de un partido OUT con","Uma ideia nascida de um jogo OUT com"],
  "due chiacchiere, niente complicazioni. Scrivete nella chat dell'evento per mettervi d'accordo su ora e posto.": ["a chat, no complications. Write in the event chat to agree on time and place.","una charla, sin complicaciones. Escribe en el chat del evento para acordar hora y lugar.","um bate-papo, sem complicações. Escreva no chat do evento para combinar horário e local."],
  "Evento pronto: aggiungi luogo e ora.": ["Event ready: add location and time.","Evento listo: agregue ubicación y hora.","Evento pronto: adicione local e horário."],
  "è già invitata.": ["she's already invited.","ella ya está invitada.","ela já está convidada."],
  "Carico i match…": ["I load the matches…","Cargo los partidos...","Eu carrego os fósforos…"],
  "💛 Ancora nessun match Quando un ciao è reciproco, lo trovi qui.": ["💛 No match yet When a hello is mutual, you find it here.","💛 Aún no hay coincidencias. Cuando un saludo es mutuo, lo encuentras aquí.","💛 Ainda sem correspondência. Quando um alô é mútuo, você encontra aqui."],
  "Non riesco a caricare i match. Riprova.": ["I can't load matches. Try again.","No puedo cargar coincidencias. Intentar otra vez.","Não consigo carregar correspondências. Tente novamente."],
  "giorni di fila": ["days in a row","días seguidos","dias seguidos"],
  "Sei salito al livello": ["You've leveled up","Has subido de nivel","Você subiu de nível"],
  "💬 Ancora nessuna chat Quando fai match, qui trovi la conversazione con l'altra persona. Tocca Persone per cominciare.": ["💬 No chat yet When you match, here you find the conversation with the other person. Tap People to get started.","💬 Aún no hay chat Cuando coincides, aquí encuentras la conversación con la otra persona. Toca Personas para comenzar.","💬 Ainda sem chat. Quando você dá match, aqui você encontra a conversa com a outra pessoa. Toque em Pessoas para começar."],
  "Continua a dire ciao: quando è reciproco diventa un match.": ["Keep saying hello: when it's mutual it becomes a match.","Sigue saludando: cuando es mutuo se convierte en una unión.","Continue dizendo olá: quando é mútuo, torna-se compatível."],
  "✨ I suoi hobby": ["✨ His hobbies","✨Sus aficiones","✨ Seus hobbies"],
  "Carico le persone…": ["I load people…","Cargo gente...","Eu carrego pessoas…"],
  "👀 Nessuno scartato Le persone che lasci passare finiscono qui: puoi tornare a decidere quando vuoi.": ["👀 No one discarded The people you let pass end up here: you can decide again whenever you want.","👀 Nadie descarta. Las personas que dejaste pasar acaban aquí: puedes volver a decidir cuando quieras.","👀Ninguém descartou As pessoas que você deixou passar acabam aqui: você pode decidir novamente quando quiser."],
  "Non riesco a caricare gli scartati. Riprova tra poco.": ["I can't load the discarded ones. Please try again soon.","No puedo cargar los descartados. Inténtelo de nuevo pronto.","Não consigo carregar os descartados. Por favor, tente novamente em breve."],
  "Puoi scegliere fino a": ["You can choose up to","Puedes elegir hasta","Você pode escolher até"],
  "Serve la mail con cui ti sei registrato.": ["You need the email you registered with.","Necesitas el correo electrónico con el que te registraste.","Você precisa do e-mail com o qual se registrou."],
  "Il codice ha sei cifre.": ["The code has six digits.","El código tiene seis dígitos.","O código tem seis dígitos."],
  "Nessun codice da confermare. Richiedine uno nuovo.": ["No code to confirm. Request a new one.","No hay código para confirmar. Solicite uno nuevo.","Nenhum código para confirmar. Solicite um novo."],
  "Serve una foto (o un video breve) da pubblicare.": ["You need a photo (or short video) to post.","Necesitas una foto (o un video corto) para publicar.","Você precisa de uma foto (ou vídeo curto) para postar."],
  "La foto è troppo grande: scegline una più leggera.": ["The photo is too large: choose a lighter one.","La foto es demasiado grande: elige una más clara.","A foto é muito grande: escolha uma mais clara."],
  "Scrivi qualcosa da commentare.": ["Write something to comment on.","Escribe algo para comentar.","Escreva algo para comentar."],
  "La foto è troppo grande (max 400 KB).": ["The photo is too large (max 400 KB).","La foto es demasiado grande (máximo 400 KB).","A foto é muito grande (máximo de 400 KB)."],
  "Serve il telefono.": ["You need the phone.","Necesitas el teléfono.","Você precisa do telefone."],
  "Prima metti la tua foto nel profilo.": ["First put your photo in the profile.","Primero pon tu foto en el perfil.","Primeiro coloque sua foto no perfil."],
  "Prima verifica il viso: poi puoi caricare le foto degli eventi.": ["First check your face: then you can upload photos of the events.","Primero revisa tu rostro: luego podrás subir fotos de los eventos.","Primeiro verifique seu rosto: depois você poderá fazer upload de fotos dos eventos."],
  "Il selfie è troppo grande.": ["The selfie is too big.","La selfie es demasiado grande.","A selfie é muito grande."],
  "Scrivi il tuo nome.": ["Write your name.","Escribe tu nombre.","Escreva seu nome."],
  "Serve un numero di telefono valido.": ["A valid phone number is required.","Se requiere un número de teléfono válido.","É necessário um número de telefone válido."],
  "Serve un'età tra 18 e 99 anni.": ["It serves an age between 18 and 99 years.","Atiende una edad entre 18 y 99 años.","Atende idades entre 18 e 99 anos."],
  "La password deve avere almeno 8 caratteri.": ["The password must have at least 8 characters.","La contraseña debe tener al menos 8 caracteres.","A senha deve ter pelo menos 8 caracteres."],
  "Il titolo deve avere tra 3 e 90 caratteri.": ["The title must be between 3 and 90 characters.","El título debe tener entre 3 y 90 caracteres.","O título deve ter entre 3 e 90 caracteres."],
  "La fascia d'età deve avere almeno un anno di spazio: allarga i pallini.": ["The age group must have at least one year of space: widen the dots.","El grupo de edad debe tener al menos un año de espacio: ampliar los puntos.","A faixa etária deve ter pelo menos um ano de espaço: alargue os pontos."],
  "Questo indirizzo non risulta in Sicilia. Se è in Sicilia, scrivi anche il paese: per esempio «Via Roma 5, Noto».": ["This address is not in Sicily. If it is in Sicily, also write the town: for example «Via Roma 5, Noto».","Esta dirección no está en Sicilia. Si está en Sicilia, escribe también la localidad: por ejemplo «Via Roma 5, Noto».","Este endereço não está na Sicília. Se for na Sicília, escreva também a localidade: por exemplo «Via Roma 5, Noto»."],
  "Il titolo deve avere tra 3 e 80 caratteri.": ["The title must be between 3 and 80 characters.","El título debe tener entre 3 y 80 caracteres.","O título deve ter entre 3 e 80 caracteres."],
  "Serve un posto.": ["We need a place.","Necesitamos un lugar.","Precisamos de um lugar."],
  "Serve il tuo nome.": ["Your name is needed.","Tu nombre es necesario.","Seu nome é necessário."],
  "La data è nel passato.": ["The date is in the past.","La fecha ya pasó.","A data está no passado."],
  "Puoi creare eventi entro due mesi.": ["You can create events within two months.","Puedes crear eventos en un plazo de dos meses.","Você pode criar eventos dentro de dois meses."],
  "I posti devono essere tra 2 e 500.": ["Seats must be between 2 and 500.","Los asientos deben tener entre 2 y 500.","Os assentos devem ter entre 2 e 500."],
  "Scrivi almeno una frase.": ["Write at least one sentence.","Escribe al menos una oración.","Escreva pelo menos uma frase."],
  "Scrivi qualcosa.": ["Write something.","Escribe algo.","Escreva algo."],
  "Scrivi una domanda.": ["Write a question.","Escribe una pregunta.","Escreva uma pergunta."],
  "Cosa cancello?": ["What do I delete?","¿Qué elimino?","O que eu excluo?"],
  "Cosa vuoi fare?": ["What do you want to do?","¿Qué es lo que quieres hacer?","O que você quer fazer?"],
  "niente da cambiare": ["nothing to change","nada que cambiar","nada para mudar"],
  "Solo il padrone.": ["Only the master.","Sólo el maestro.","Somente o mestre."],
  "Nessun avviso attivo per questa mail. Attivali prima.": ["No active alerts for this email. Activate them first.","No hay alertas activas para este correo electrónico. Actívalos primero.","Nenhum alerta ativo para este e-mail. Ative-os primeiro."],
  "Aspetta un minuto prima di chiedere un altro codice.": ["Wait a minute before asking for another code.","Espere un minuto antes de solicitar otro código.","Espere um minuto antes de pedir outro código."],
  "Profilo non trovato.": ["Profile not found.","Perfil no encontrado.","Perfil não encontrado."],
  "Prima entra: ci vuole un attimo.": ["Enter first: it takes a moment.","Ingrese primero: toma un momento.","Entre primeiro: leva um momento."],
  "Prima entra: serve un attimo.": ["Come in first: it takes a moment.","Entra primero: lleva un momento.","Entre primeiro: leva um momento."],
  "Hai pubblicato troppo in fretta. Riprova tra un po'.": ["You posted too quickly. Please try again in a bit.","Publicaste demasiado rápido. Por favor, inténtalo de nuevo en un momento.","Você postou muito rápido. Por favor, tente novamente daqui a pouco."],
  "Questo post non c'è più.": ["This post no longer exists.","Esta publicación ya no existe.","Esta postagem não existe mais."],
  "Questo post non è tuo.": ["This post is not yours.","Esta publicación no es tuya.","Esta postagem não é sua."],
  "Troppi commenti in poco tempo. Riprova più tardi.": ["Too many comments in a short time. Please try again later.","Demasiados comentarios en poco tiempo. Inténtelo de nuevo más tarde.","Muitos comentários em pouco tempo. Por favor, tente novamente mais tarde."],
  "In questa foto non c'è il viso di una persona vera. Disegni, anime, avatar e illustrazioni non vanno bene: serve una foto scattata a te, con la faccia scoperta e senza filtri.": ["There is no real person's face in this photo. Drawings, anime, avatars and illustrations are not good: you need a photo taken of you, with your face uncovered and without filters.","No hay ningún rostro de persona real en esta foto. Los dibujos, animes, avatares e ilustraciones no son buenos: necesitas una foto tuya, con el rostro descubierto y sin filtros.","Não há rosto de pessoa real nesta foto. Desenhos, animes, avatares e ilustrações não servem: é preciso tirar uma foto sua, com o rosto descoberto e sem filtros."],
  "In questa foto ci sono più persone. Per il profilo serve una foto con solo il tuo viso.": ["There are more people in this photo. For the profile you need a photo with only your face.","Hay más personas en esta foto. Para el perfil necesitas una foto solo con tu cara.","Há mais pessoas nesta foto. Para o perfil você precisa de uma foto apenas com o seu rosto."],
  "Questa foto è già usata da un altro profilo. Serve una tua foto vera: se è la stessa persona, entra con quel profilo.": ["This photo is already used by another profile. You need a real photo of yourself: if it's the same person, enter with that profile.","Esta foto ya está siendo utilizada por otro perfil. Necesitas una foto real tuya: si es la misma persona, entra con ese perfil.","Esta foto já é usada por outro perfil. Você precisa de uma foto real sua: se for a mesma pessoa, entre com esse perfil."],
  "Nel selfie non c'è il viso di una persona vera. Serve una foto dal vivo di te: niente disegni, anime o immagini prese da internet.": ["There is no real person's face in the selfie. You need a live photo of yourself: no drawings, anime or images taken from the internet.","No hay ningún rostro de persona real en la selfie. Necesitas una foto tuya en vivo: nada de dibujos, anime o imágenes tomadas de Internet.","Não há rosto de pessoa real na selfie. Você precisa de uma foto sua ao vivo: nada de desenhos, animes ou imagens tiradas da internet."],
  "Prima metti la foto profilo, poi il selfie: li confronto tra loro.": ["First put the profile photo, then the selfie: I compare them with each other.","Primero pongo la foto de perfil, luego el selfie: las comparo entre sí.","Primeiro coloco a foto do perfil, depois a selfie: comparo uma com a outra."],
  "Nel selfie ci sono più persone. Fallo da solo, con la tua faccia in primo piano.": ["There are more people in the selfie. Do it alone, with your face in the foreground.","Hay más personas en la selfie. Hazlo solo, con tu cara en primer plano.","Há mais pessoas na selfie. Faça isso sozinho, com o rosto em primeiro plano."],
  "Questo selfie non sembra la stessa persona della foto profilo. Mettiti in faccia, con luce davanti e senza filtri, e riprova: se la foto profilo è vecchia o poco chiara, cambiala prima e poi rifai il selfie.": ["This selfie doesn't look like the same person as the profile photo. Get in your face, with light in front and without filters, and try again: if the profile photo is old or unclear, change it first and then take the selfie again.","Esta selfie no parece la misma persona que la foto de perfil. Ponte de frente, con luz delante y sin filtros, y vuelve a intentarlo: si la foto de perfil es antigua o poco clara, cámbiala primero y luego vuelve a tomarte el selfie.","Esta selfie não parece ser a mesma pessoa da foto do perfil. Fique de frente, com luz na frente e sem filtros, e tente novamente: se a foto do perfil for antiga ou pouco nítida, troque primeiro e depois tire a selfie novamente."],
  "Questa mail è già registrata. Entra con la password.": ["This email is already registered. Log in with your password.","Este correo electrónico ya está registrado. Inicie sesión con su contraseña.","Este e-mail já está registado. Faça login com sua senha."],
  "Si giudica solo un evento a cui hai partecipato.": ["You only judge an event you participated in.","Sólo juzgas un evento en el que participaste.","Você apenas julga um evento do qual participou."],
  "Solo chi ha creato il ricordo o chi amministra può modificarlo.": ["Only those who created the memory or those who administer it can modify it.","Sólo quienes crearon la memoria o quienes la administran pueden modificarla.","Somente quem criou a memória ou quem a administra pode modificá-la."],
  "Serve un profilo per apparire sulla mappa.": ["You need a profile to appear on the map.","Necesitas un perfil para aparecer en el mapa.","Você precisa de um perfil para aparecer no mapa."],
  "Prima entra nella lista: serve un attimo.": ["Get on the list first: it takes a moment.","Inscríbase primero en la lista: lleva un momento.","Entre na lista primeiro: leva um momento."],
  "Prima carica la foto profilo, poi verifica il viso: servono tutte e due per organizzare un evento.": ["First upload your profile photo, then check your face: you need both to organize an event.","Primero sube tu foto de perfil, luego revisa tu cara: necesitas ambas para organizar un evento.","Primeiro carregue a foto do seu perfil e depois verifique o seu rosto: você precisa de ambos para organizar um evento."],
  "La foto c'è, manca la verifica del viso: senza non si organizzano eventi. Si fa dal profilo in due minuti, con un selfie.": ["The photo is there, the face verification is missing: without it we cannot organize events. It can be done from your profile in two minutes, with a selfie.","La foto está ahí, falta la verificación facial: sin ella no podemos organizar eventos. Se puede hacer desde tu perfil en dos minutos, con un selfie.","A foto está aí, falta a verificação facial: sem ela não podemos organizar eventos. Isso pode ser feito a partir do seu perfil em dois minutos, com uma selfie."],
  "Hai creato troppi eventi nell'ultima ora. Riprova più tardi.": ["You have created too many events in the last hour. Please try again later.","Has creado demasiados eventos en la última hora. Inténtelo de nuevo más tarde.","Você criou muitos eventos na última hora. Por favor, tente novamente mais tarde."],
  "Evento non trovato.": ["Event not found.","Evento no encontrado.","Evento não encontrado."],
  "Questo evento è finito.": ["This event is over.","Este evento ha terminado.","Este evento acabou."],
  "L'ultimo giorno deve venire dopo il primo.": ["The last day must come after the first.","El último día debe venir después del primero.","O último dia deve vir depois do primeiro."],
  "Un evento può durare al massimo tre mesi.": ["An event can last a maximum of three months.","Un evento puede durar un máximo de tres meses.","Um evento pode durar no máximo três meses."],
  "Scegli almeno due giorni, oppure torna a \"un giorno solo\".": ["Choose at least two days, or go back to \"just one day\".","Elija al menos dos días o vuelva a \"solo un día\".","Escolha pelo menos dois dias ou volte para “apenas um dia”."],
  "Scegli il giorno della settimana.": ["Choose the day of the week.","Elige el día de la semana.","Escolha o dia da semana."],
  "Un evento settimanale può andare avanti al massimo un anno.": ["A weekly event can last up to a year.","Un evento semanal puede durar hasta un año.","Um evento semanal pode durar até um ano."],
  "Prima entra nella lista: ci vogliono trenta secondi.": ["First enter the list: it takes thirty seconds.","Primero ingrese a la lista: demora treinta segundos.","Primeiro entre na lista: leva trinta segundos."],
  "Prima carica la foto profilo, poi verifica il viso: servono tutte e due per partecipare.": ["First upload your profile photo, then check your face: you need both to participate.","Primero sube tu foto de perfil, luego revisa tu cara: necesitas ambas para participar.","Primeiro carregue sua foto de perfil e depois verifique seu rosto: você precisa de ambos para participar."],
  "La foto c'è, manca la verifica del viso: senza non si partecipa. Si fa dal profilo in due minuti, con un selfie.": ["The photo is there, the face verification is missing: without it you cannot participate. It can be done from your profile in two minutes, with a selfie.","La foto está ahí, falta la verificación facial: sin ella no se puede participar. Se puede hacer desde tu perfil en dos minutos, con un selfie.","A foto está aí, falta a verificação facial: sem ela você não pode participar. Isso pode ser feito a partir do seu perfil em dois minutos, com uma selfie."],
  "Questo evento è privato: si entra con l'invito di chi organizza, oppure chiedendo di partecipare.": ["This event is private: you enter with the invitation of the organizer, or by asking to participate.","Este evento es privado: se ingresa con la invitación del organizador, o solicitando participar.","Este evento é privado: você entra a convite do organizador, ou pedindo para participar."],
  "Posti finiti. La prossima volta.": ["Finished places. Next time.","Lugares terminados. La próxima vez.","Lugares acabados. Próxima vez."],
  "Questa persona non ha la foto profilo: non può entrare. Puoi rifiutarla, o chiederle di caricare la foto e verificare il viso.": ["This person does not have a profile photo: he cannot enter. You can decline her, or ask her to upload the photo and verify her face.","Esta persona no tiene foto de perfil: no puede entrar. Puedes rechazarla o pedirle que suba la foto y verifique su rostro.","Esta pessoa não tem foto de perfil: ela não pode entrar. Você pode recusá-la ou pedir que ela carregue a foto e verifique seu rosto."],
  "Questa persona non ha verificato il viso: per entrare servono foto e verifica. Puoi rifiutarla, o chiederle di farla e riprovare.": ["This person has not verified their face: photo and verification are required to enter. You can refuse it, or ask it to do it and try again.","Esta persona no ha verificado su rostro: se requiere foto y verificación para ingresar. Puedes rechazarlo o pedirle que lo haga e intentarlo de nuevo.","Esta pessoa não verificou seu rosto: é necessária foto e verificação para entrar. Você pode recusar ou pedir para fazer isso e tentar novamente."],
  "Questo evento non è tuo.": ["This event is not yours.","Este evento no es tuyo.","Este evento não é seu."],
  "Scrivi perché annulli l'evento: lo leggono tutti gli iscritti.": ["Write why you are canceling the event: all members read it.","Escribe por qué cancelas el evento: todos los miembros lo leen.","Escreva por que você está cancelando o evento: todos os membros leem."],
  "Ne hai già dette tante. Riprova tra un po'.": ["You've already said a lot. Please try again in a bit.","Ya has dicho mucho. Por favor, inténtalo de nuevo en un momento.","Você já disse muito. Por favor, tente novamente daqui a pouco."],
  "Questa parte è solo dell'amministratore.": ["This part is for the administrator only.","Esta parte es sólo para el administrador.","Esta parte é apenas para o administrador."],
  "Non sono riuscito a trascrivere. Riprova o scrivi.": ["I couldn't transcribe. Try again or write.","No pude transcribir. Inténtalo de nuevo o escribe.","Não consegui transcrever. Tente novamente ou escreva."],
  "Solo chi partecipa può scrivere.": ["Only those who participate can write.","Sólo podrán escribir quienes participen.","Somente quem participa pode escrever."],
  "Solo chi partecipa può leggere la chat.": ["Only those who participate can read the chat.","Sólo quienes participan pueden leer el chat.","Somente quem participa pode ler o chat."],
  "Solo chi partecipa può reagire.": ["Only those who participate can react.","Sólo quienes participan pueden reaccionar.","Somente quem participa pode reagir."],
  "Un attimo tra un messaggio e l'altro.": ["A moment between one message and another.","Un momento entre un mensaje y otro.","Um momento entre uma mensagem e outra."],
  "Mi manca il giorno giusto: dimmi la data e l'ora.": ["I'm missing the right day: tell me the date and time.","Me falta el día correcto: dime la fecha y la hora.","Estou perdendo o dia certo: diga-me a data e a hora."],
  "Mi mancano il titolo o il posto: dimmeli e lo creo subito.": ["I'm missing a title or position: tell me and I'll create it right away.","Me falta un título o puesto: dímelo y lo crearé enseguida.","Estou faltando um título ou cargo: diga-me e eu crio imediatamente."],
  "Non trovo eventi tuoi da invitare: dimmi il titolo giusto, o crealo prima.": ["I can't find your events to invite: tell me the right title, or create it first.","No encuentro tus eventos para invitar: dime el título correcto o créalo primero.","Não consigo encontrar seus eventos para convidar: diga-me o título certo ou crie-o primeiro."],
  "L'iscrizione devi farla tu: apri l'evento e tocca «Partecipo». Io non posso premere quei pulsanti al posto tuo.": ["You have to register: open the event and tap \"I'm taking part\". I can't push those buttons for you.","Tienes que registrarte: abre el evento y toca \"Estoy participando\". No puedo presionar esos botones por ti.","É preciso se cadastrar: abra o evento e toque em “Estou participando”. Não posso apertar esses botões por você."],
  "Dimmi a quale evento vuoi andare.": ["Tell me what event you want to go to.","Dime a qué evento quieres ir.","Me conta em qual evento você quer ir."],
  "Non trovo un evento con questo nome. Dimmi il titolo esatto.": ["I can't find an event with this name. Tell me the exact title.","No puedo encontrar un evento con este nombre. Dime el título exacto.","Não consigo encontrar um evento com este nome. Diga-me o título exato."],
  "Questa cosa non la so fare.": ["I don't know how to do this.","No sé cómo hacer esto.","Eu não sei como fazer isso."],
  "Persona non trovata.": ["Person not found.","Persona no encontrada.","Pessoa não encontrada."],
  "Prima fate match.": ["Match first.","Partido primero.","Combine primeiro."],
  "La chat si apre dopo il match.": ["The chat opens after the match.","El chat se abre después del partido.","O chat abre após a partida."],
  "Partecipa all'evento": ["Join the event","Participa en el evento","Participe no evento"],
  "Stai a casa: il link per entrare lo ricevi qui dopo l'iscrizione.": ["Stay home: you get the link to join here after signing up.","Quédate en casa: aquí recibes el enlace para entrar después de inscribirte.","Fique em casa: recebe aqui o link para entrar depois da inscrição."],
  "Senza foto non può entrare: può solo essere rifiutata.": ["Without a photo they can't join: the request can only be declined.","Sin foto no puede entrar: solo puede ser rechazada.","Sem foto não pode entrar: só pode ser recusada."],
  "Le persone che lasci passare finiscono qui: puoi tornare a decidere quando vuoi.": ["People you skip end up here: you can decide again whenever you want.","Las personas que dejas pasar acaban aquí: puedes volver a decidir cuando quieras.","As pessoas que deixa passar ficam aqui: pode voltar a decidir quando quiser."],
  "link visibile ai partecipanti": ["link visible to participants","enlace visible para los participantes","link visível para os participantes"],
  "Astrologia": ["Astrology","Astrología","Astrologia"],
  "Tarocchi": ["Tarot","Tarot","Tarot"],
  "Meditazione": ["Meditation","Meditación","Meditação"],
  "Mindfulness": ["Mindfulness","Mindfulness","Mindfulness"],
  "Sauna": ["Sauna","Sauna","Sauna"],
  "Skincare": ["Skincare","Skincare","Skincare"],
  "Spa": ["Spa","Spa","Spa"],
  "Yoga": ["Yoga","Yoga","Ioga"],
  "Cibo": ["Food","Comida","Comida"],
  "Brunch": ["Brunch","Brunch","Brunch"],
  "Enogastronomia": ["Food and wine","Comida y vino","Comida e vinho"],
  "Sushi": ["Sushi","Sushi","Sushi"],
  "BBQ": ["BBQ","Barbacoa","Churrasco"],
  "Pho": ["Pho","Pho","Pho"],
  "Gelato": ["Ice cream","Helado","Gelado"],
  "Ramen": ["Ramen","Ramen","Ramen"],
  "Cocktail": ["Cocktail","Cóctel","Coquetel"],
  "Dolci": ["Sweets","Dulces","Doces"],
  "Mocktail": ["Mocktails","Cócteles sin alcohol","Coquetéis sem álcool"],
  "Freelancer": ["Freelancers","Autónomos","Freelancers"],
  "Tatuaggi": ["Tattoos","Tatuajes","Tatuagens"],
  "Arte": ["Art","Arte","Arte"],
  "Ballare": ["Dancing","Bailar","Dançar"],
  "Poesia": ["Poetry","Poesía","Poesia"],
  "Sneakers": ["Sneakers","Zapatillas","Ténis"],
  "Upcycling": ["Upcycling","Reciclaje","Reciclagem"],
  "Coro": ["Choir","Coro","Coro"],
  "Cosplay": ["Cosplay","Cosplay","Cosplay"],
  "Disegnare": ["Drawing","Dibujar","Desenhar"],
  "Imprenditoria": ["Entrepreneurship","Emprendimiento","Empreendedorismo"],
  "Investimenti": ["Investing","Inversiones","Investimentos"],
  "Letteratura": ["Literature","Literatura","Literatura"],
  "NFT": ["NFT","NFT","NFT"],
  "Pittura": ["Painting","Pintura","Pintura"],
  "Cantare": ["Singing","Cantar","Cantar"],
  "Scrittura": ["Writing","Escritura","Escrita"],
  "Fotografia": ["Photography","Fotografía","Fotografia"],
  "Moda": ["Fashion","Moda","Moda"],
  "Blogging": ["Blogging","Blogging","Blogging"],
  "Fandom": ["Fandom","Fandom","Fandom"],
  "NBA": ["NBA","NBA","NBA"],
  "MLB": ["MLB","MLB","MLB"],
  "Manga": ["Manga","Manga","Mangá"],
  "Marvel": ["Marvel","Marvel","Marvel"],
  "Disney": ["Disney","Disney","Disney"],
  "Comic-con": ["Comic-Con","Comic-Con","Comic-Con"],
  "Gaming": ["Gaming","Gaming","Gaming"],
  "Esport": ["Esports","Esports","Esports"],
  "Atari": ["Atari","Atari","Atari"],
  "Fortnite": ["Fortnite","Fortnite","Fortnite"],
  "Nintendo": ["Nintendo","Nintendo","Nintendo"],
  "Playstation": ["PlayStation","PlayStation","PlayStation"],
  "Roblox": ["Roblox","Roblox","Roblox"],
  "Xbox": ["Xbox","Xbox","Xbox"],
  "J-Pop": ["J-Pop","Pop japonés","J-Pop"],
  "Grime": ["Grime","Grime","Grime"],
  "Reggaeton": ["Reggaeton","Reguetón","Reggaeton"],
  "K-Pop": ["K-Pop","K-pop","K-Pop"],
  "Opera": ["Opera","Ópera","Ópera"],
  "EDM": ["EDM","EDM","EDM"],
  "Jazz": ["Jazz","Jazz","Jazz"],
  "Techno": ["Techno","Techno","Techno"],
  "Vela": ["Sailing","Vela","Vela"],
  "Sci": ["Skiing","Esquí","Esqui"],
  "Snowboarding": ["Snowboarding","Snowboard","Snowboard"],
  "Passeggiate": ["Walks","Paseos","Passeios"],
  "Tuffi": ["Dives","Inmersiones","Mergulhos"],
  "Canottaggio": ["Rowing","Remo","Remo"],
  "Natura": ["Nature","Naturaleza","Natureza"],
  "Surf": ["Surf","Surf","Surf"],
  "Couchsurfing": ["Couchsurfing","Couchsurfing","Couchsurfing"],
  "Backpacking": ["Backpacking","Mochilero","Mochilão"],
  "Montagna": ["Mountain","Montaña","Montanha"],
  "Parapendio": ["Paragliding","Parapente","Parapente"],
  "Picnic": ["Picnic","Pícnic","Piquenique"],
  "Viaggiare": ["Travelling","Viajar","Viajar"],
  "Campeggio": ["Camping","Camping","Campismo"],
  "Pesca": ["Fishing","Pesca","Pesca"],
  "Trekking": ["Trekking","Senderismo","Trekking"],
  "Quiz": ["Quiz","Prueba","Questionário"],
  "Cucina": ["Cooking","Cocina","Cozinha"],
  "Giardinaggio": ["Gardening","Jardinería","Jardinagem"],
  "Leggere": ["Reading","Leer","Ler"],
  "Pasticceria": ["Pastry shop","Pastelería","Confeitaria"],
  "Podcast": ["Podcast","Podcast","Podcast"],
  "Vlogging": ["Vlogging","Vlogging","Vlogging"],
  "Meme": ["Memes","Meme","Meme"],
  "Metaverso": ["Metaverse","Metaverso","Metaverso"],
  "Pinterest": ["Pinterest","Pinterest","Pinterest"],
  "SoundCloud": ["SoundCloud","SoundCloud","SoundCloud"],
  "Spotify": ["Spotify","Spotify","Spotify"],
  "TikTok": ["TikTok","TikTok","TikTok"],
  "Twitch": ["Twitch","Twitch","Twitch"],
  "YouTube": ["YouTube","YouTube","YouTube"],
  "Instagram": ["Instagram","Instagram","Instagram"],
  "Netflix": ["Netflix","Netflix","Netflix"],
  "X": ["X","X","X"],
  "Motorsport": ["Motorsports","Deportes de motor","Esportes motorizados"],
  "Crossfit": ["Crossfit","Crossfit","Crossfit"],
  "Atletica": ["Athletics","Atletismo","Atletismo"],
  "Calcio": ["Football","Fútbol","Futebol"],
  "Cricket": ["Cricket","Críquet","Críquete"],
  "Football": ["Football","Fútbol americano","Futebol"],
  "Badminton": ["Badminton","Bádminton","Badminton"],
  "Boxe": ["Boxing","Boxeo","Boxe"],
  "Rugby": ["Rugby","Rugby","Rugby"],
  "Pallacanestro": ["Basketball","Baloncesto","Basquetebol"],
  "Tennis": ["Tennis","Tenis","Ténis"],
  "Baseball": ["Baseball","Béisbol","Beisebol"],
  "Cheerleading": ["Cheerleading","Cheerleading","Cheerleading"],
  "Equitazione": ["Equitation","Equitación","Equitação"],
  "Palestra": ["Gym","Gimnasio","Ginásio"],
  "Ginnastica": ["Gymnastics","Gimnasia","Ginástica"],
  "Hockey": ["Hockey","Hockey","Hóquei"],
  "Jogging": ["Jogging","Correr","Corrida"],
  "Maratona": ["Marathon","Maratón","Maratona"],
  "Padel": ["Padel","Pádel","Padel"],
  "Pilates": ["Pilates","Pilates","Pilates"],
  "Skateboard": ["Skateboard","Skateboard","Skateboard"],
  "Pallavolo": ["Volleyball","Voleibol","Voleibol"],
  "Wrestling": ["Wrestling","Wrestling","Wrestling"],
  "Passeggiare": ["Stroll","Paseo","Passeio"],
  "Corsa": ["Running","Carrera","Corrida"],
  "Nuoto": ["Swimming","Natación","Natação"],
  "Ciclismo": ["Cycling","Ciclismo","Ciclismo"],
  "Pattinaggio": ["Skating","Patinaje","Patinação"],
  "Arrampicata": ["Climbing","Escalada","Escalada"],
  "Bollywood": ["Bollywood","Bollywood","Bollywood"],
  "Sci-Fi": ["Sci-Fi","Ciencia ficción","Ficção científica"],
  "Commedia": ["Comedy","Comedia","Comédia"],
  "Anime": ["Anime","Anime","Anime"],
  "Polizieschi": ["Crime stories","Historias de crímenes","Histórias de crime"],
  "Documentari": ["Documentaries","Documentales","Documentários"],
  "Thriller": ["Thriller","Thriller","Thriller"],
  "Film": ["Movies","Cine","Filmes"],
  "Festival": ["Festival","Festival","Festival"],
  "Mostre": ["Exhibitions","Exposiciones","Exposições"],
  "Discoteca": ["Nightclub","Club nocturno","Boate"],
  "Moto": ["Motorcycle","Motocicleta","Motocicleta"],
  "Musei": ["Museums","Museos","Museus"],
  "Bar": ["Bar","Bar","Bar"],
  "Rave": ["Rave","Rave","Rave"],
  "Party": ["Party","Fiesta","Festa"],
  "Shopping": ["Shopping","Compras","Compras"],
  "Cabaret": ["Cabaret","Cabaret","Cabaré"],
  "Macchine": ["Cars","Coches","Carros"],
  "Pub": ["Pub","Pub","Pub"],
  "Teatro": ["Theater","Teatro","Teatro"],
  "Aperitivo": ["Aperitif","Aperitivo","Aperitivo"],
  "Bowling": ["Bowling","Bolos","Boliche"],
  "Shisha": ["Shisha","Shisha","Narguilé"],
  "Karaoke": ["Karaoke","Karaoke","Karaokê"],
  "Musical": ["Musical","Musical","Musical"],
  "Concerti": ["Concerts","Conciertos","Concertos"],
  "Volontariato": ["Volunteering","Voluntariado","Voluntariado"],
  "Ambientalismo": ["Environmentalism","Ambientalismo","Ambientalismo"],
  "Attivismo": ["Activism","Activismo","Ativismo"],
  "Femminismo": ["Feminism","Feminismo","Feminismo"],
  "Pride": ["Pride","Orgullo","Orgulho"],
  "Pop": ["Pop","Pop","Pop"],
  "Rock": ["Rock","Rock","Rock"],
  "Rap": ["Rap","Rap","Rap"],
  "Trap": ["Trap","Trap","Trap"],
  "House": ["House","House","House"],
  "Blues": ["Blues","Blues","Blues"],
  "Soul": ["Soul","Soul","Soul"],
  "Funk": ["Funk","Funk","Funk"],
  "Disco": ["Disco","Disco","Disco"],
  "Salsa": ["Salsa","Salsa","Salsa"],
  "Bachata": ["Bachata","Bachata","Bachata"],
  "Metal": ["Metal","Metal","Metal"],
  "Punk": ["Punk","Punk","Punk"],
  "Indie": ["Indie","Indie","Indie"],
  "Alternative": ["Alternative","Alternativo","Alternativo"],
  "Classica": ["Classical","Clásica","Clássica"],
  "Folk": ["Folk","Folk","Folk"],
  "Country": ["Country","Country","Country"],
  "Gospel": ["Gospel","Gospel","Gospel"],
  "Britpop": ["Britpop","Pop británico","Pop Britânico"],
  "Elettronica": ["Electronic","Electrónica","Eletrónica"],
  "Lo-fi": ["Lo-fi","Lo-fi","Lo-fi"],
  "Ambient": ["Ambient","Ambient","Ambient"],
  "Swing": ["Swing","Swing","Swing"],
  "Tango": ["Tango","Tango","Tango"],
  "Cantautorato": ["Singer-songwriter","Cantautor","Cantor-compositor"],
  "Italiano": ["Italian","Italiano","Italiano"],
  "Inglese": ["English","Inglés","Inglês"],
  "Francese": ["French","Francés","Francês"],
  "Spagnolo": ["Spanish","Español","Espanhol"],
  "Tedesco": ["German","Alemán","Alemão"],
  "Portoghese": ["Portuguese","Portugués","Português"],
  "Arabo": ["Arabic","Árabe","Árabe"],
  "Cinese": ["Chinese","Chino","Chinês"],
  "Giapponese": ["Japanese","Japonés","Japonês"],
  "Coreano": ["Korean","Coreano","Coreano"],
  "Russo": ["Russian","Ruso","Russo"],
  "Olandese": ["Dutch","Neerlandés","Neerlandês"],
  "Polacco": ["Polish","Polaco","Polaco"],
  "Rumeno": ["Romanian","Rumano","Romeno"],
  "Albanese": ["Albanian","Albanés","Albanês"],
  "Turco": ["Turkish","Turco","Turco"],
  "Greco": ["Greek","Griego","Grego"],
  "Hindi": ["Hindi","Hindi","Hindi"],
  "Ucraino": ["Ukrainian","Ucraniano","Ucraniano"],
  "Le tue foto": ["Your photos","Tus fotos","As suas fotos"],
  "Tocca per vederle tutte": ["Tap to see them all","Toca para verlas todas","Toque para ver todas"],
  "Aggiungi": ["Add","Añadir","Adicionar"],
  "Aggiungi una foto": ["Add a photo","Añadir una foto","Adicionar uma foto"],
  "Sposta o elimina": ["Move or delete","Mover o eliminar","Mover ou excluir"],
  "Sposta a sinistra": ["Move left","Mover a la izquierda","Mover para a esquerda"],
  "Sposta a destra": ["Move right","Mover a la derecha","Mover para a direita"],
  "Elimina": ["Delete","Eliminar","Excluir"],
  "Fine": ["Done","Listo","Concluir"],
  "Ordine delle foto salvato.": ["Photo order saved.","Orden de las fotos guardado.","Ordem das fotos guardada."],
  "Togli foto": ["Remove photo","Quitar foto","Remover foto"],
  "Principale": ["Main","Principal","Principal"],
  "Foto principale": ["Main photo","Foto principal","Foto principal"],
  "Foto del profilo": ["Profile photo","Foto del perfil","Foto do perfil"],
  "Scegli come aggiungere la nuova foto al profilo.": ["Choose how to add the new photo to your profile.","Elige cómo añadir la nueva foto a tu perfil.","Escolha como adicionar a nova foto ao seu perfil."],
  "Foto aggiunta.": ["Photo added.","Foto añadida.","Foto adicionada."],
  "Foto tolta.": ["Photo removed.","Foto quitada.","Foto removida."],
  "Puoi mettere al massimo 9 foto nel profilo.": ["You can add up to 9 photos to your profile.","Puedes poner como máximo 9 fotos en tu perfil.","Pode colocar no máximo 9 fotos no seu perfil."],
  "Prima metti la foto principale del profilo.": ["First add your main profile photo.","Primero pon la foto principal de tu perfil.","Primeiro coloque a foto principal do seu perfil."],
  "Foto non trovata.": ["Photo not found.","Foto no encontrada.","Foto não encontrada."],
  "Mostra tutte le attività": ["Show all activities","Mostrar todas las actividades","Mostrar todas as atividades"],
  "Nessun risultato: scrivilo tu.": ["No results: type it yourself.","Sin resultados: escríbelo tú.","Sem resultados: escreva você mesmo."],
  "Raccontati": ["Tell us about you","Cuéntanos sobre ti","Conte-nos sobre você"],
  "Animali": ["Animals","Animales","Animais"],
  "Collezionismo": ["Collecting","Coleccionismo","Colecionismo"],
  "Lettura e scrittura": ["Reading and writing","Lectura y escritura","Leitura e escrita"],
  "Mente e spiritualità": ["Mind and spirituality","Mente y espiritualidad","Mente e espiritualidade"],
  "Casa e fai da te": ["Home and DIY","Casa y bricolaje","Casa e faça você mesmo"],
  "Auto, moto e motori": ["Cars, bikes and engines","Coches, motos y motores","Carros, motos e motores"],
  "Pop, indie e rock": ["Pop, indie and rock","Pop, indie y rock","Pop, indie e rock"],
  "Urban e black": ["Urban and black","Urbano y black","Urbano e black"],
  "Elettronica e dance": ["Electronic and dance","Electrónica y dance","Eletrônica e dance"],
  "Latino e caraibico": ["Latin and Caribbean","Latino y caribeño","Latino e caribenho"],
  "Jazz, blues e soul": ["Jazz, blues and soul","Jazz, blues y soul","Jazz, blues e soul"],
  "Classica e teatro": ["Classical and theatre","Clásica y teatro","Clássica e teatro"],
  "Mondo e tradizionale": ["World and traditional","Mundo y tradicional","Mundo e tradicional"],
  "Anni e revival": ["Decades and revival","Décadas y revival","Décadas e revival"],
  "Le più parlate": ["Most spoken","Las más habladas","As mais faladas"],
  "Europa": ["Europe","Europa","Europa"],
  "Regionali italiane": ["Italian regional","Regionales italianas","Regionais italianas"],
  "Asia e Pacifico": ["Asia and Pacific","Asia y Pacífico","Ásia e Pacífico"],
  "Africa e Medio Oriente": ["Africa and Middle East","África y Oriente Medio","África e Oriente Médio"],
  "Americhe e Oceania": ["Americas and Oceania","Américas y Oceanía","Américas e Oceania"],
  "Segni e altre": ["Sign language and others","Lengua de signos y otras","Língua de sinais e outras"],
  // v733: guida aggiornata e spiegazioni allineate alle funzioni attuali
  "(pulsante in alto a sinistra): organizza qualcosa di nuovo e invita altre persone.": ["(top left button): organize something new and invite other people.","(botón arriba a la izquierda): organiza algo nuevo e invita a más personas.","(botão no canto superior esquerdo): organize algo novo e convide mais pessoas."],
  "(pulsante in alto a destra): scegli una categoria o un'attività e vedi gli eventi in programma vicino a te.": ["(top right button): choose a category or activity and see upcoming events near you.","(botón arriba a la derecha): elige una categoría o actividad y mira los eventos programados cerca de ti.","(botão no canto superior direito): escolha uma categoria ou atividade e veja os eventos marcados perto de você."],
  ": subito sopra le categorie. Guarda dove sono gli eventi e le persone intorno a te.": [": right above the categories. See where the events and people around you are.",": justo encima de las categorías. Mira dónde están los eventos y las personas a tu alrededor.",": logo acima das categorias. Veja onde estão os eventos e as pessoas ao seu redor."],
  "Cerca": ["Search","Buscar","Pesquisar"],
  ": scrivi il nome di un evento, un posto o un'attività: mentre digiti compaiono i suggerimenti. Accanto trovi i": [": type the name of an event, a place or an activity: suggestions appear as you type. Next to it you find the",": escribe el nombre de un evento, un lugar o una actividad: mientras escribes aparecen las sugerencias. Al lado encuentras los",": escreva o nome de um evento, um lugar ou uma atividade: enquanto digita aparecem as sugestões. Ao lado estão os"],
  "per restringere i risultati.": ["to narrow the results.","para restringir los resultados.","para restringir os resultados."],
  "Premi il pulsante": ["Press the","Pulsa el","Pressione o"],
  "Crea": ["Create","Crear","Criar"],
  "nella home oppure il + al centro in basso.": ["button on the home page or the + at the bottom center.","botón en la página de inicio o el + en la parte inferior central.","botão na página inicial ou o + na parte inferior central."],
  "Scegli titolo, fotografie (fino a tre), categoria e attività, data e ora, luogo, un testo breve e la descrizione. Puoi ripetere l'evento in più giorni di fila, in giorni scelti oppure ogni settimana.": ["Choose a title, photos (up to three), category and activity, date and time, place, a short text and the description. You can repeat the event over several days in a row, on chosen days or every week.","Elige título, fotografías (hasta tres), categoría y actividad, fecha y hora, lugar, un texto breve y la descripción. Puedes repetir el evento en varios días seguidos, en días elegidos o cada semana.","Escolha título, fotos (até três), categoria e atividade, data e hora, local, um texto curto e a descrição. Você pode repetir o evento em vários dias seguidos, em dias escolhidos ou toda semana."],
  "Decidi il prezzo (gratis, a pagamento, offerta libera, consumo obbligatorio o tessera ARCI), se è di persona o online, che aria si respira e quanto osa chi partecipa: lo vedono anche gli altri prima di partecipare.": ["Decide the price (free, paid, pay what you want, mandatory consumption or ARCI card), whether it is in person or online, the mood and how bold the event is: others see it too before participating.","Decide el precio (gratis, de pago, oferta libre, consumo obligatorio o tarjeta ARCI), si es presencial u online, qué ambiente se respira y cuánto se atreve: los demás también lo ven antes de participar.","Decida o preço (grátis, pago, oferta livre, consumo obrigatório ou cartão ARCI), se é presencial ou online, o clima e quanto o evento ousa: os outros também veem antes de participar."],
  "In «Chi può partecipare» scegli il numero massimo di partecipanti, scrivi l'età minima e massima (da 18 a 90 anni vale per tutti), «Chi può entrare» (solo persone verificate oppure solo su invito, con indirizzo nascosto), «Chi si può aggiungere» (chiunque oppure solo chi approvi tu) e quando chiudono le iscrizioni.": ["Under «Who can join» choose the maximum number of participants, type the minimum and maximum age (18 to 90 means everyone), «Who can get in» (verified people only or invite only, with a hidden address), «Who can join by themselves» (anyone or only those you approve) and when sign-ups close.","En «Quién puede participar» elige el número máximo de participantes, escribe la edad mínima y máxima (de 18 a 90 años vale para todos), «Quién puede entrar» (solo personas verificadas o solo por invitación, con dirección oculta), «Quién puede apuntarse» (cualquiera o solo quien tú apruebes) y cuándo cierran las inscripciones.","Em «Quem pode participar» escolha o número máximo de participantes, escreva a idade mínima e máxima (de 18 a 90 anos vale para todos), «Quem pode entrar» (apenas pessoas verificadas ou somente por convite, com endereço oculto), «Quem pode se inscrever» (qualquer pessoa ou apenas quem você aprovar) e quando fecham as inscrições."],
  "La mappa mostra gli eventi intorno a te e le persone che hanno scelto di mostrarsi in zona. Tocca un segnaposto per vedere l'evento, chi partecipa o il profilo di chi è in zona.": ["The map shows events around you and people who chose to show themselves in the area. Tap a pin to see the event, who is attending or the profile of who is in the area.","El mapa muestra los eventos a tu alrededor y las personas que han elegido mostrarse en la zona. Toca un marcador para ver el evento, quién participa o el perfil de quien está en la zona.","O mapa mostra os eventos ao seu redor e as pessoas que escolheram aparecer na área. Toque em um marcador para ver o evento, quem participa ou o perfil de quem está na área."],
  "Puoi filtrare gli eventi da vedere: tutti, solo i preferiti, quelli che scegli tu o solo quelli in linea con i tuoi interessi. Con": ["You can filter the events to see: all, only favourites, the ones you choose or only those matching your interests. With","Puedes filtrar los eventos para ver: todos, solo los favoritos, los que elijas tú o solo los que coincidan con tus intereses. Con","Pode filtrar os eventos para ver: todos, apenas os favoritos, aqueles que você escolher ou apenas os que combinam com seus interesses. Com"],
  "Mostrami sulla mappa": ["Show me on the map","Muéstrame en el mapa","Mostre-me no mapa"],
  "puoi comparire anche tu: la posizione è approssimata a circa 100 metri e sparisce dopo 45 minuti.": ["you can appear too: the location is approximate to about 100 metres and disappears after 45 minutes.","puedes aparecer tú también: la ubicación es aproximada a unos 100 metros y desaparece a los 45 minutos.","você também pode aparecer: a localização é aproximada em cerca de 100 metros e some depois de 45 minutos."],
  "Pubblica una foto con due righe, guarda i post degli altri, metti il like e commenta. Puoi modificare o eliminare i tuoi post.": ["Post a photo with a couple of lines, look at other people's posts, like and comment. You can edit or delete your posts.","Publica una foto con dos líneas, mira las publicaciones de los demás, da me gusta y comenta. Puedes editar o eliminar tus publicaciones.","Publique uma foto com duas linhas, veja os posts dos outros, curta e comente. Você pode editar ou excluir seus posts."],
  ": la cartella con i ricordi della community. Toccane uno per aprirlo oppure": [": the folder with the community's memories. Tap one to open it or",": la carpeta con los recuerdos de la comunidad. Toca uno para abrirlo o",": a pasta com as memórias da comunidade. Toque em uma para abri-la ou"],
  "per l'elenco completo.": ["for the full list.","para la lista completa.","para a lista completa."],
  "Gli eventi conclusi restano negli Eventi passati per circa due mesi: puoi vedere chi ha partecipato, le foto e lasciare la tua valutazione. I giudizi aiutano gli altri a scegliere; solo chi c'era può mettere le stelle e il pollice.": ["Completed events stay in Past events for about two months: you can see who took part, the photos and leave your rating. Reviews help others choose; only those who were there can give stars and a thumb.","Los eventos concluidos permanecen en Eventos pasados durante aproximadamente dos meses: puedes ver quién participó, las fotos y dejar tu valoración. Las opiniones ayudan a otros a elegir; solo quien estuvo puede poner las estrellas y el pulgar.","Os eventos concluídos ficam em Eventos passados por cerca de dois meses: você pode ver quem participou, as fotos e deixar sua avaliação. As avaliações ajudam os outros a escolher; só quem estava pode dar as estrelas e o polegar."],
  "Puoi cercare un ricordo e filtrarli: più recenti, voto più alto, preferiti, le mie passioni o per categoria.": ["You can search for a memory and filter them: most recent, highest rated, favourites, my passions or by category.","Puedes buscar un recuerdo y filtrarlos: más recientes, mejor valorados, favoritos, mis pasiones o por categoría.","Você pode buscar uma memória e filtrá-las: mais recentes, melhor avaliados, favoritos, minhas paixões ou por categoria."],
  "Completa il profilo con età, genere, segno zodiacale, lavoro, formazione, città natale, altezza, abitudini, famiglia, bio, cosa cerchi e cosa sai fare. Mentre scrivi, alcuni campi ti suggeriscono le parole giuste. Scegli anche lingue, generi musicali preferiti e hobby dai pannelli dedicati, con ricerca e categorie.": ["Complete your profile with age, gender, zodiac sign, job, education, hometown, height, habits, family, bio, what you are looking for and what you can do. As you type, some fields suggest the right words. You can also choose languages, favourite music genres and hobbies from the dedicated panels, with search and categories.","Completa tu perfil con edad, género, signo zodiacal, trabajo, formación, ciudad natal, altura, hábitos, familia, biografía, qué buscas y qué sabes hacer. Mientras escribes, algunos campos te sugieren las palabras adecuadas. Elige también idiomas, géneros musicales preferidos y aficiones desde los paneles dedicados, con búsqueda y categorías.","Complete seu perfil com idade, gênero, signo, trabalho, formação, cidade natal, altura, hábitos, família, bio, o que procura e o que sabe fazer. Enquanto digita, alguns campos sugerem as palavras certas. Escolha também idiomas, gêneros musicais preferidos e hobbies nos painéis dedicados, com busca e categorias."],
  "Nella parte alta trovi": ["At the top you'll find","En la parte superior encuentras","Na parte de cima você encontra"],
  ": puoi caricarne fino a 9. Tocca una foto o il titolo per vederle tutte; tieni premuta una foto per spostarla a sinistra o a destra oppure eliminarla. Se sono meno di 9 compare": [": you can add up to 9. Tap a photo or the title to see them all; press and hold a photo to move it left or right or delete it. If there are fewer than 9, you'll see",": puedes subir hasta 9. Toca una foto o el título para verlas todas; mantén pulsada una foto para moverla a la izquierda o a la derecha o eliminarla. Si hay menos de 9, verás",": você pode carregar até 9. Toque em uma foto ou no título para vê-las todas; mantenha pressionada uma foto para movê-la para a esquerda ou para a direita ou excluí-la. Se houver menos de 9, você verá"],
  "La verifica del viso conferma che la foto è davvero tua: serve per partecipare e organizzare eventi. Se cambi la foto principale, rifai il selfie.": ["Face verification confirms the photo is really yours: it is needed to join and organise events. If you change your main photo, take the selfie again.","La verificación del rostro confirma que la foto es realmente tuya: sirve para participar y organizar eventos. Si cambias la foto principal, vuelve a hacer el selfie.","A verificação facial confirma que a foto é mesmo sua: serve para participar e organizar eventos. Se mudar a foto principal, faça o selfie de novo."],
  "Tocca la mascotte in basso a destra per aprire l'assistente. Scegli": ["Tap the mascot in the bottom right to open the assistant. Choose","Toca la mascota en la parte inferior derecha para abrir el asistente. Elige","Toque no mascote no canto inferior direito para abrir o assistente. Escolha"],
  "Scrivi": ["Write","Escribe","Escreva"],
  "per scrivergli oppure": ["to write to it or","para escribirle o","para escrever-lhe ou"],
  "per parlargli a voce; puoi anche attivare la voce per fargli leggere le risposte.": ["to talk to it with your voice; you can also turn on voice to have the answers read aloud.","para hablarle con la voz; también puedes activar la voz para que lea las respuestas.","para falar com ele por voz; você também pode ativar a voz para ouvir as respostas."],
  "Le domande all'assistente non vengono salvate: per rispondere passano a Google (Gemini).": ["Assistant questions are not saved: to answer, they pass through Google (Gemini).","Las preguntas al asistente no se guardan: para responder pasan por Google (Gemini).","As perguntas ao assistente não são salvas: para responder, passam pelo Google (Gemini)."],
  "È il punto di partenza per esplorare le attività. Da qui puoi creare un evento, partecipare a uno esistente, scegliere come ti senti, esplorare le categorie, aprire la mappa o cercare un evento con i filtri. Puoi filtrare gli eventi per distanza, categoria e preferenze oppure esplorarli tutti.": ["It's the starting point for exploring activities. From here you can create an event, join an existing one, choose how you feel, explore categories, open the map or search for an event with filters. You can filter events by distance, category and preferences or explore them all.","Es el punto de partida para explorar las actividades. Desde aquí puedes crear un evento, participar en uno existente, elegir cómo te sientes, explorar las categorías, abrir el mapa o buscar un evento con los filtros. Puedes filtrar los eventos por distancia, categoría y preferencias o explorarlos todos.","É o ponto de partida para explorar as atividades. Daqui você pode criar um evento, participar de um existente, escolher como se sente, explorar as categorias, abrir o mapa ou buscar um evento com os filtros. Pode filtrar os eventos por distância, categoria e preferências ou explorá-los todos."],
  "Organizza qualcosa di nuovo e invita altre persone. Premi il pulsante Crea in alto oppure il + al centro per scegliere titolo, fotografie, categoria, date, luogo e descrizione.": ["Organize something new and invite other people. Press the Create button at the top or the + in the centre to choose title, photos, category, dates, place and description.","Organiza algo nuevo e invita a otras personas. Pulsa el botón Crear arriba o el + en el centro para elegir título, fotografías, categoría, fechas, lugar y descripción.","Organize algo novo e convide outras pessoas. Pressione o botão Criar no topo ou o + no centro para escolher título, fotos, categoria, datas, local e descrição."],
  "Premi il pulsante Crea in alto oppure il + al centro per organizzare la tua attività. Scegli titolo, fotografie, categoria e attività, date, luogo, descrizione, prezzo, se è online, aria e quanto è impegnativo. Puoi anche stabilire il numero di partecipanti, la fascia d'età, chi può entrare, chi si può aggiungere e la scadenza delle iscrizioni.": ["Press the Create button at the top or the + in the centre to organize your activity. Choose title, photos, category and activity, dates, place, description, price, whether it is online, mood and how bold it is. You can also set the number of participants, the age range, who can get in, who can join and the registration deadline.","Pulsa el botón Crear arriba o el + en el centro para organizar tu actividad. Elige título, fotografías, categoría y actividad, fechas, lugar, descripción, precio, si es online, ambiente y cuánto se atreve. También puedes establecer el número de participantes, la franja de edad, quién puede entrar, quién puede apuntarse y el plazo de inscripción.","Pressione o botão Criar no topo ou o + no centro para organizar sua atividade. Escolha título, fotos, categoria e atividade, datas, local, descrição, preço, se é online, clima e quanto o evento ousa. Você também pode definir o número de participantes, a faixa de idade, quem pode entrar, quem pode se inscrever e o prazo de inscrição."],
  "Aggiungi fino a tre fotografie del tuo evento: si vedono nella scheda e nella community.": ["Add up to three photos of your event: they appear on the event page and in the community.","Añade hasta tres fotografías de tu evento: se ven en la ficha y en la comunidad.","Adicione até três fotos do seu evento: elas aparecem na ficha e na comunidade."],
  "Scegli quando si svolge l'evento. Puoi ripeterlo in più giorni di fila, in giorni scelti oppure ogni settimana.": ["Choose when the event takes place. You can repeat it over several days in a row, on chosen days or every week.","Elige cuándo se celebra el evento. Puedes repetirlo en varios días seguidos, en días elegidos o cada semana.","Escolha quando o evento acontece. Você pode repeti-lo em vários dias seguidos, em dias escolhidos ou toda semana."],
  "Fascia d'età": ["Age range","Franja de edad","Faixa de idade"],
  "Scrivi l'età minima e massima: da 18 a 90 anni vale per tutti.": ["Type the minimum and maximum age: 18 to 90 years means everyone.","Escribe la edad mínima y máxima: de 18 a 90 años vale para todos.","Escreva a idade mínima e máxima: de 18 a 90 anos vale para todos."],
  "Scegli chi può entrare all'evento: solo persone verificate oppure solo su invito, con indirizzo nascosto.": ["Choose who can get into the event: verified people only or invite only, with a hidden address.","Elige quién puede entrar al evento: solo personas verificadas o solo por invitación, con dirección oculta.","Escolha quem pode entrar no evento: apenas pessoas verificadas ou somente por convite, com endereço oculto."],
  "Scegli chi può aggiungersi: chiunque oppure solo chi approvi tu.": ["Choose who can join: anyone or only those you approve.","Elige quién puede apuntarse: cualquiera o solo quien tú apruebes.","Escolha quem pode se inscrever: qualquer pessoa ou apenas quem você aprovar."],
  "Qui trovi gli eventi conclusi degli ultimi due mesi: puoi vedere chi ha partecipato, le foto e lasciare una valutazione. Solo chi c'era può mettere le stelle e il pollice.": ["Here you find completed events from the last two months: you can see who took part, the photos and leave a rating. Only those who were there can give stars and a thumb.","Aquí encuentras los eventos concluidos de los últimos dos meses: puedes ver quién participó, las fotos y dejar una valoración. Solo quien estuvo puede poner las estrellas y el pulgar.","Aqui você encontra os eventos concluídos dos últimos dois meses: pode ver quem participou, as fotos e deixar uma avaliação. Só quem estava pode dar as estrelas e o polegar."],
  "Completa il tuo profilo con le tue foto (fino a 9), età, genere e i campi che vuoi: lavoro, formazione, città natale, abitudini, bio e interessi. La verifica del viso conferma che la foto è davvero tua.": ["Complete your profile with your photos (up to 9), age, gender and the fields you want: job, education, hometown, habits, bio and interests. Face verification confirms the photo is really yours.","Completa tu perfil con tus fotos (hasta 9), edad, género y los campos que quieras: trabajo, formación, ciudad natal, hábitos, biografía e intereses. La verificación del rostro confirma que la foto es realmente tuya.","Complete seu perfil com suas fotos (até 9), idade, gênero e os campos que quiser: trabalho, formação, cidade natal, hábitos, bio e interesses. A verificação facial confirma que a foto é mesmo sua."],
  "Puoi aggiungere fino a 9 foto: la prima è la principale. Tocca una foto per vederle tutte; tienila premuta per spostarla o eliminarla.": ["You can add up to 9 photos: the first is the main one. Tap a photo to see them all; press and hold it to move or delete it.","Puedes añadir hasta 9 fotos: la primera es la principal. Toca una foto para verlas todas; mantenla pulsada para moverla o eliminarla.","Você pode adicionar até 9 fotos: a primeira é a principal. Toque em uma foto para vê-las todas; mantenha pressionada para movê-la ou excluí-la."],
  "Dal profilo puoi scegliere lingue, generi musicali preferiti e hobby, con ricerca e categorie.": ["From your profile you can choose languages, favourite music genres and hobbies, with search and categories.","Desde tu perfil puedes elegir idiomas, géneros musicales preferidos y aficiones, con búsqueda y categorías.","No seu perfil você pode escolher idiomas, gêneros musicais preferidos e hobbies, com busca e categorias."],
  "Visualizza sulla mappa gli eventi e le persone in zona.": ["See events and people in the area on the map.","Muestra en el mapa los eventos y las personas de la zona.","Mostra no mapa os eventos e as pessoas da área."],
  // v734 / v739: album foto del profilo in sovraimpressione, a 9:16
  "Apri l'album": ["Open album","Abrir el álbum","Abrir o álbum"],
  "Aggiungi la prima foto": ["Add your first photo","Añade tu primera foto","Adicione sua primeira foto"],
  // v740: "Anteprima >" e tocco sulla foto per vederla per intero
  "Anteprima": ["Album","Álbum","Álbum"],
  // v746: il pulsante nel profilo si chiama Album, l'album è una griglia di tutte le foto
  "Album": ["Album","Álbum","Álbum"],
  "Album foto": ["Photo album","Álbum de fotos","Álbum de fotos"],
  "Guarda tutte le foto": ["See all your photos","Mira todas tus fotos","Veja todas as suas fotos"],
  "Aggiungi le tue foto": ["Add your photos","Añade tus fotos","Adicione suas fotos"],
  "Apri le tue foto": ["Open your photos","Abre tus fotos","Abra suas fotos"],
  "Scorri per vedere tutte le tue foto. Tocca una foto per vederla per intero; tienila premuta per spostarla o eliminarla.": ["Scroll to see all your photos. Tap a photo to see it in full; press and hold a photo to move or delete it.","Desliza para ver todas tus fotos. Toca una foto para verla entera; mantén pulsada una foto para moverla o eliminarla.","Deslize para ver todas as suas fotos. Toque em uma foto para vê-la inteira; mantenha pressionada uma foto para movê-la ou excluí-la."],
  // v746: album in griglia, riordino trascinando le due linee
  "Tocca una foto per vederla per intero. Trascina le due linee ≡ per riordinare; tieni premuta una foto per spostarla o eliminarla.": ["Tap a photo to see it in full. Drag the two lines ≡ to reorder; press and hold a photo to move or delete it.","Toca una foto para verla entera. Arrastra las dos líneas ≡ para ordenar; mantén pulsada una foto para moverla o eliminarla.","Toque em uma foto para vê-la inteira. Arraste as duas linhas ≡ para reordenar; mantenha pressionada uma foto para movê-la ou excluí-la."],
  ": toccalo per aprire l'album in sovraimpressione. Le foto scorrono in formato 9:16; in fondo trovi": [": tap it to open the album as an overlay. The photos scroll in 9:16 format; at the end you find",": tócalo para abrir el álbum en superposición. Las fotos se deslizan en formato 9:16; al final encuentras",": toque nele para abrir o álbum em sobreposição. As fotos deslizam em formato 9:16; no final você encontra"],
  ": toccalo per aprire tutte le tue foto in sovraimpressione, in griglia. Tocca una foto per vederla per intero; trascina le due linee ≡ per riordinare, oppure tieni premuta una foto per spostarla o eliminarla.": [": tap it to open all your photos as an overlay, in a grid. Tap a photo to see it in full; drag the two lines ≡ to reorder, or press and hold a photo to move or delete it.",": tócalo para abrir todas tus fotos en superposición, en cuadrícula. Toca una foto para verla entera; arrastra las dos líneas ≡ para ordenar, o mantén pulsada una foto para moverla o eliminarla.",": toque nele para abrir todas as suas fotos em sobreposição, em grade. Toque em uma foto para vê-la inteira; arraste as duas linhas ≡ para reordenar, ou mantenha pressionada uma foto para movê-la ou excluí-la."],
  " finché non arrivi a 9. Tocca una foto per vederla per intero; tienila premuta per spostarla o eliminarla.": [" until you reach 9. Tap a photo to see it in full; press and hold a photo to move or delete it."," hasta llegar a 9. Toca una foto para verla entera; mantén pulsada una foto para moverla o eliminarla."," até chegar a 9. Toque em uma foto para vê-la inteira; mantenha pressionada uma foto para movê-la ou excluí-la."],
  "Nel profilo tocchi Anteprima per aprire l'album in sovraimpressione: le foto scorrono in formato 9:16 e in fondo c'è Aggiungi fino a 9. Tocca una foto per vederla per intero; tienila premuta per spostarla o eliminarla.": ["In your profile, tap Preview to open the album as an overlay: the photos scroll in 9:16 format and at the end there is Add up to 9. Tap a photo to see it in full; press and hold a photo to move or delete it.","En tu perfil, toca Vista previa para abrir el álbum en superposición: las fotos se deslizan en formato 9:16 y al final está Añadir hasta 9. Toca una foto para verla entera; mantén pulsada una foto para moverla o eliminarla.","No seu perfil, toque em Prévia para abrir o álbum em sobreposição: as fotos deslizam em formato 9:16 e no final está Adicionar até 9. Toque em uma foto para vê-la inteira; mantenha pressionada uma foto para movê-la ou excluí-la."],
  "Nel profilo tocchi Album per aprire tutte le tue foto in sovraimpressione, in griglia. Tocca una foto per vederla per intero; trascina le due linee ≡ per riordinare, oppure tieni premuta una foto per spostarla o eliminarla.": ["In your profile, tap Album to open all your photos as an overlay, in a grid. Tap a photo to see it in full; drag the two lines ≡ to reorder, or press and hold a photo to move or delete it.","En tu perfil, toca Álbum para abrir todas tus fotos en superposición, en cuadrícula. Toca una foto para verla entera; arrastra las dos líneas ≡ para ordenar, o mantén pulsada una foto para moverla o eliminarla.","No seu perfil, toque em Álbum para abrir todas as suas fotos em sobreposição, em grade. Toque em uma foto para vê-la inteira; arraste as duas linhas ≡ para reordenar, ou mantenha pressionada uma foto para movê-la ou excluí-la."],
};
if (typeof T702 === "object" && T702) Object.assign(T702, T710);
/* ---------- v731: suggerimenti di autocompletamento nel profilo ---------- */
(function initAutoProfilo() {
  const LAVORI = [
    "Studente", "Studente universitario", "Insegnante", "Professore", "Docente universitario",
    "Educatore", "Maestro d'asilo", "Ricercatore", "Medico", "Infermiere", "Farmacista",
    "Psicologo", "Psicoterapeuta", "Dentista", "Ostetrica", "Fisioterapista", "Logopedista",
    "Dietista", "Nutrizionista", "Veterinario", "Ottico", "Tecnico radiologo", "Assistente sanitario",
    "Operatore socio-sanitario", "Assistente sociale", "Avvocato", "Notaio", "Commercialista",
    "Consulente del lavoro", "Ragioniere", "Banchiere", "Impiegato bancario", "Assicuratore",
    "Agente immobiliare", "Ingegnere", "Ingegnere civile", "Ingegnere informatico", "Architetto",
    "Geometra", "Urbanista", "Programmatore", "Sviluppatore web", "Sviluppatore app",
    "Informatico", "Tecnico informatico", "Sistemista", "Data analyst", "Esperto di cybersecurity",
    "Grafico", "Designer", "Web designer", "Fotografo", "Videomaker", "Montatore video",
    "Giornalista", "Copywriter", "Social media manager", "Addetto stampa", "Editore",
    "Traduttore", "Interprete", "Scrittore", "Bibliotecario", "Archivista",
    "Musicista", "Cantante", "Ballerino", "Attore", "Artista", "Pittore", "Scultore",
    "Restauratore", "Fashion designer", "Sarto", "Calzolaio", "Orafo", "Falegname", "Artigiano",
    "Barista", "Cameriere", "Cuoco", "Chef", "Pasticcere", "Panettiere", "Pizzaiolo",
    "Gelataio", "Sommelier", "Barman", "Albergatore", "Gestore di ristorante", "Direttore d'albergo",
    "Receptionist", "Guida turistica", "Operatore turistico", "Hostess", "Steward",
    "Assistente di volo", "Pilota", "Marinaio", "Autista", "Autista di autobus", "Camionista",
    "Tassista", "Corriere", "Meccanico", "Carrozziere", "Elettrauto", "Elettricista", "Idraulico",
    "Muratore", "Imbianchino", "Carpentiere", "Fabbro", "Tecnico della manutenzione",
    "Operaio", "Operatore di produzione", "Magazziniere", "Carrellista", "Agricoltore",
    "Contadino", "Giardiniere", "Fioraio", "Pescatore", "Allevatore", "Forestale",
    "Commerciante", "Commesso", "Cassiere", "Store manager", "Visual merchandiser", "E-commerce manager",
    "Venditore", "Commerciale", "Agente di commercio", "Imprenditore", "Manager", "Direttore",
    "Amministratore", "Segretario", "Impiegato", "Funzionario", "Project manager",
    "Risorse umane", "Recruiter", "Event planner", "Wedding planner", "Organizzatore di eventi",
    "Personal trainer", "Allenatore", "Istruttore sportivo", "Bagnino", "Massaggiatore",
    "Estetista", "Parrucchiere", "Barbiere", "Make-up artist", "Tatuatore",
    "Poliziotto", "Carabiniere", "Finanziere", "Vigile del fuoco", "Militare", "Guardia giurata",
    "Volontario", "Operatore culturale", "Assistente alla persona", "Badante", "Colf",
    "Pensionato", "Disoccupato", "In cerca di lavoro", "Casalinga", "Casalingo", "Freelance"
  ];

  const FORMAZIONE = [
    "Liceo classico", "Liceo scientifico", "Liceo linguistico", "Liceo artistico",
    "Liceo delle scienze umane", "Liceo musicale", "Liceo sportivo",
    "Istituto tecnico", "Istituto professionale", "Istituto alberghiero", "Istituto agrario",
    "Diploma di geometra", "Diploma di ragioniere", "Diploma di perito informatico",
    "Qualifica professionale", "Corso professionale", "Apprendistato",
    "Laurea in Ingegneria", "Laurea in Informatica", "Laurea in Matematica", "Laurea in Fisica",
    "Laurea in Medicina", "Laurea in Infermieristica", "Laurea in Farmacia", "Laurea in Biologia",
    "Laurea in Chimica", "Laurea in Veterinaria", "Laurea in Architettura",
    "Laurea in Giurisprudenza", "Laurea in Economia", "Laurea in Psicologia",
    "Laurea in Scienze della comunicazione", "Laurea in Scienze politiche",
    "Laurea in Lettere", "Laurea in Filosofia", "Laurea in Storia",
    "Laurea in Lingue straniere", "Laurea in Scienze dell'educazione",
    "Laurea in Sociologia", "Laurea in Scienze motorie", "Laurea in Design",
    "Laurea in Beni culturali", "Laurea in Scienze naturali", "Laurea in Statistica",
    "Master", "Master universitario", "Dottorato di ricerca", "Specializzazione",
    "Accademia di Belle Arti", "Conservatorio", "Scuola di recitazione",
    "Autodidatta", "Ho studiato da solo", "Ho lasciato gli studi"
  ];

  const CITTA = [
    "Catania", "Palermo", "Messina", "Siracusa", "Ragusa", "Modica", "Agrigento", "Caltanissetta",
    "Enna", "Trapani", "Marsala", "Gela", "Vittoria", "Comiso", "Avola", "Noto", "Pachino",
    "Augusta", "Caltagirone", "Paternò", "Acireale", "Adrano", "Misterbianco", "Mascalucia",
    "Belpasso", "Gravina di Catania", "San Giovanni La Punta", "Tremestieri Etneo", "Aci Catena",
    "Aci Castello", "Giarre", "Riposto", "Nicolosi", "Bronte", "Randazzo", "Taormina",
    "Giardini Naxos", "Milazzo", "Barcellona Pozzo di Gotto", "Patti", "Capo d'Orlando",
    "Cefalù", "Bagheria", "Monreale", "Partinico", "Alcamo", "Mazara del Vallo", "Sciacca",
    "Favara", "Licata", "Piazza Armerina", "Ispica", "Scicli", "Pozzallo", "Lentini",
    "Floridia", "Priolo Gargallo", "Melilli", "Carlentini", "Francofonte", "Scordia",
    "Palagonia", "Militello in Val di Catania", "Vizzini", "Grammichele", "Mineo",
    "Roma", "Milano", "Napoli", "Torino", "Bologna", "Firenze", "Genova", "Venezia", "Verona",
    "Bari", "Cagliari", "Trieste", "Padova", "Brescia", "Bergamo", "Monza", "Como", "Parma",
    "Modena", "Reggio Emilia", "Reggio Calabria", "Catanzaro", "Cosenza", "Crotone", "Vibo Valentia",
    "Salerno", "Caserta", "Avellino", "Benevento", "Pescara", "L'Aquila", "Teramo", "Chieti",
    "Perugia", "Terni", "Ancona", "Pesaro", "Macerata", "Ferrara", "Ravenna", "Rimini",
    "Pisa", "Livorno", "Siena", "Arezzo", "Pistoia", "Lucca", "Prato", "Grosseto",
    "Lecce", "Taranto", "Brindisi", "Foggia", "Barletta", "Andria", "Trani", "Matera", "Potenza",
    "Udine", "Pordenone", "Gorizia", "Trento", "Bolzano", "Aosta", "Novara", "Alessandria",
    "Cuneo", "Asti", "Vercelli", "Biella", "Varese", "Lecco", "Sondrio", "Cremona", "Mantova",
    "Pavia", "Lodi", "Piacenza", "Forlì", "Cesena", "Rovigo", "Vicenza", "Treviso", "Belluno",
    "Londra", "Parigi", "Berlino", "Madrid", "Barcellona", "Amsterdam", "Bruxelles", "Vienna",
    "New York", "Los Angeles", "Buenos Aires", "San Paolo", "Tunisi", "Bucarest", "Tirana",
    "Marrakech", "Lisbona", "Praga", "Budapest", "Atene", "Istanbul", "Zurigo", "Monaco di Baviera"
  ];

  const FRASI_BIO = [
    "Sono una persona curiosa e solare, mi piace conoscere gente nuova.",
    "Amo stare all'aria aperta e scoprire posti nuovi.",
    "Mi piace la buona compagnia, le chiacchiere e le risate.",
    "Sono tranquillo/a, ma non mi tiro indietro quando c'è da divertirsi.",
    "Divido il tempo tra lavoro, amici e le mie passioni.",
    "Mi piace la musica, il cinema e le serate senza fretta.",
    "Cerco persone sincere con cui condividere momenti semplici.",
    "Sono sempre pronto/a a provare nuove attività.",
    "Amo la mia terra e mi piace farla scoprire agli altri.",
    "Preferisco le cose vere alle apparenze."
  ];

  const FRASI_LOOKING = [
    "Conoscere persone nuove",
    "Trovare amici per uscire",
    "Compagnia per i miei hobby",
    "Condividere nuove esperienze",
    "Una relazione seria",
    "Qualcuno con cui chiacchierare",
    "Uscite tranquille e buona compagnia",
    "Persone con interessi simili ai miei",
    "Amicizie sincere",
    "Riscoprire la vita sociale"
  ];

  const FRASI_DONE = [
    "Cerco qualcuno con cui ridere e stare bene.",
    "Un'amica o un amico per caffè e chiacchiere.",
    "Persone sincere, disponibili e senza troppe pretese.",
    "Qualcuno che ami la natura quanto me.",
    "Compagnia per concerti, cinema o una passeggiata.",
    "Con chi condividere una buona tavola e due risate.",
    "Persone curiose, aperte e con voglia di fare.",
    "Chi ha voglia di scoprire nuovi posti insieme.",
    "Un legame vero, fatto di piccole cose.",
    "Gente semplice e affidabile."
  ];

  function normalizza(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function filtrati(lista, q) {
    const n = normalizza(q);
    const visti = new Set();
    const inizio = [];
    const dentro = [];
    for (const v of lista) {
      const k = normalizza(v);
      if (!k || visti.has(k)) continue;
      if (!n || k.startsWith(n)) { visti.add(k); inizio.push(v); }
      else if (k.includes(n)) { visti.add(k); dentro.push(v); }
    }
    return [...inizio, ...dentro];
  }

  const tutti = [];

  function collega(idInput, idBox, lista, opts) {
    const input = document.getElementById(idInput);
    const box = document.getElementById(idBox);
    if (!input || !box) return;
    const opzioni = opts || {};
    let items = [];
    let idx = -1;
    let remoto = [];
    let remotoTimer = null;
    let seq = 0;

    function chiudi() {
      box.hidden = true;
      box.innerHTML = "";
      box.classList.remove("up");
      items = [];
      idx = -1;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function posiziona() {
      // la tendina si apre sempre verso il basso ed è scorrevole
      box.classList.remove("up");
    }

    function segna() {
      box.querySelectorAll(".sugg-i").forEach((b, i) => {
        const on = i === idx;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      const cur = box.querySelectorAll(".sugg-i")[idx];
      if (cur) {
        input.setAttribute("aria-activedescendant", cur.id);
        cur.scrollIntoView({ block: "nearest" });
      } else input.removeAttribute("aria-activedescendant");
    }

    function render(q) {
      const loc = filtrati(lista, q);
      const uniti = remoto.length ? [...loc, ...filtrati(remoto, q)] : loc;
      items = filtrati(uniti, q);
      idx = -1;
      if (!items.length) {
        // nessun suggerimento: la tendina resta aperta e si scrive quello che si vuole
        box.innerHTML = `<div class="sugg-none">Nessun risultato: scrivilo tu.</div>`;
        box.hidden = false;
        input.setAttribute("aria-expanded", "true");
        input.removeAttribute("aria-activedescendant");
        posiziona();
        return;
      }
      box.innerHTML = items
        .map((v, i) => `<button type="button" class="sugg-i" role="option" aria-selected="false" id="${idInput}Sug${i}" data-sugg="${i}"><b>${esc(v)}</b></button>`)
        .join("");
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      posiziona();
      box.querySelectorAll("[data-sugg]").forEach((b) => {
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.onclick = () => scegli(Number(b.dataset.sugg));
      });
    }

    function scegli(i) {
      const v = items[i];
      if (!v) return;
      input.value = v;
      chiudi();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function cercaRemoto(q) {
      clearTimeout(remotoTimer);
      if (!opzioni.remote || q.length < 2) return;
      const mia = ++seq;
      remotoTimer = setTimeout(async () => {
        try {
          const rows = await opzioni.remote(q);
          if (mia !== seq || document.activeElement !== input || input.value.trim() !== q) return;
          remoto = Array.isArray(rows) ? rows.filter(Boolean) : [];
          render(q);
        } catch {}
      }, 260);
    }

    input.addEventListener("focus", () => {
      remoto = [];
      render(input.value.trim());
    });
    input.addEventListener("click", () => {
      if (box.hidden) render(input.value.trim());
    });
    input.addEventListener("input", () => {
      const q = input.value.trim();
      remoto = [];
      render(q);
      cercaRemoto(q);
    });
    input.addEventListener("blur", () => {
      setTimeout(() => { if (document.activeElement !== input) chiudi(); }, 170);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        if (box.hidden) render(input.value.trim());
        if (!items.length) return;
        e.preventDefault();
        idx = (idx + 1) % items.length;
        segna();
      } else if (e.key === "ArrowUp") {
        if (box.hidden || !items.length) return;
        e.preventDefault();
        idx = (idx - 1 + items.length) % items.length;
        segna();
      } else if (e.key === "Escape") {
        if (!box.hidden) { e.preventDefault(); chiudi(); }
      } else if (e.key === "Enter" && idx >= 0) {
        e.preventDefault();
        scegli(idx);
      } else if (e.key === "Tab" && idx >= 0) {
        scegli(idx);
      }
    });
    tutti.push(chiudi);
  }

  collega("profileJob", "profileJobSugg", LAVORI);
  collega("profileEducation", "profileEducationSugg", FORMAZIONE);
  collega("profileHometown", "profileHometownSugg", CITTA, {
    remote: (q) => {
      if (typeof api !== "function") return Promise.resolve([]);
      return api("/geo?q=" + encodeURIComponent(q)).then((r) =>
        (r.results || [])
          .map((x) => String(x.name || "").split(",")[0].trim().slice(0, 40))
          .filter(Boolean)
      );
    },
  });
  collega("profileBio", "profileBioSugg", FRASI_BIO);
  collega("profileLooking", "profileLookingSugg", FRASI_LOOKING);
  collega("profileDone", "profileDoneSugg", FRASI_DONE);

  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest(".auto-field")) tutti.forEach((fn) => fn());
  });
})();
