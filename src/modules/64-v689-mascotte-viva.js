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
  "Bel posto: mi ci trovo bene.",
  "Qui si sta comodi, grazie.",
  "Mi hai messa in un angolo carino.",
];
const MV_CIAO = [
  "Ciao! Sono io, la tua bussola.",
  "Toccami: ti trovo qualcosa da fare.",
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

