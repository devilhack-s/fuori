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

