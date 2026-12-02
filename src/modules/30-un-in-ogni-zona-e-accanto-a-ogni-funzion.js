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
    if (!host || host.querySelector(":scope > .q-aiuto")) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "q-aiuto";
    b.dataset.why = AIUTO_ZONA[id];
    b.setAttribute("aria-label", "Come funziona questa parte");
    b.textContent = "?";
    host.appendChild(b);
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

