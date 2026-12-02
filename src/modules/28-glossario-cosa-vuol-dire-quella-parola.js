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

