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

