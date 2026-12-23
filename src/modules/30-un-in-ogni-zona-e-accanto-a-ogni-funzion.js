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

