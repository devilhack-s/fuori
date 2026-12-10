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
  let s = String(t || "");
  if (s.indexOf(":") < 0) return s;
  s = s.replace(/(\d):(\d)/g, "$1\u0001$2").replace(/(\d):(?=\D|$)/g, "$1\u0001");
  s = s.replace(/(https?):(?=\/|$)/gi, "$1\u0002").replace(/:\/\//g, "\u0002//");
  s = s.replace(/([.!?…])\s*:\s*/g, "$1 ");
  s = s.replace(/\s*:\s*/g, ". ");
  s = s.replace(/\. (?!https?\b)([a-zà-öø-ÿ])/g, (m, c) => ". " + c.toUpperCase());
  s = s.replace(/\.\s+\./g, ".").replace(/^\.\s*/, "").trim();
  return s.replace(/\u0001/g, ":").replace(/\u0002/g, ":");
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

