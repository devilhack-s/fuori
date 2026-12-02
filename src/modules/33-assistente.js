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

