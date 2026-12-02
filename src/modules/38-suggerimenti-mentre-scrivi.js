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

