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

