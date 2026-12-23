/* ---------- profilo in alto ---------- */
function syncMe() {
  const btn = $("#meBtn");
  if (!btn) return;
  const loginBtn = $("#loginBtn");
  if (loginBtn) loginBtn.hidden = Boolean(person?.firstName);
  if (person?.firstName) {
    btn.classList.toggle("verified", Boolean(person.photo));
    if (person.photo) btn.innerHTML = `<img src="${esc(person.photo)}" alt="">`;
    else btn.textContent = person.firstName[0].toUpperCase();
    btn.setAttribute("aria-label", person.firstName);
  	} else {
    btn.classList.remove("verified");
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c1.3-3.4 4.2-5 7.5-5s6.2 1.6 7.5 5"/></svg>`;
    btn.setAttribute("aria-label", "Profilo");
  }
  renderFlags();
  const flags = $("#flags");
  if (flags) flags.hidden = Boolean(person?.firstName);
  paintHero();
  // gli interessi arrivano col profilo: la griglia si riordina quando ci sono
  renderCats();
}

const LANGS = [
  ["it", "Italiano"],
  ["en", "English"],
  ["es", "Español"],
  ["pt", "Português"],
];

function renderFlags() {
  const box = $("#flags");
  if (!box) return;
  box.innerHTML = LANGS.map(
    ([c, n]) => `<button type="button" data-lang="${c}" class="${c === lang ? "on" : ""}">${esc(n)}</button>`
  ).join("");
}

function openLang() {
  const box = $("#langs");
  if (box) {
    box.innerHTML = LANGS.map(
      ([c, n]) => `<button class="lang-row ${c === lang ? "on" : ""}" type="button" data-lang="${c}">
        <span class="lname">${esc(n)}</span><span class="tick">${c === lang ? "✓" : ""}</span>
      </button>`
    ).join("");
  }
  show("lang");
}

async function refreshMe() {
  if (!person?.email) return;
  try {
    const data = await api("/profile?device=" + encodeURIComponent(device));
    person = { ...person, ...data.person, device };
    save(K.person, person);
    promemoriaVerifica();
    syncMe();
    if (typeof renderProfilePhotos === "function" && $("#profile") && !$("#profile").hidden) renderProfilePhotos();
  paintOwner();
  } catch (err) {
    if (err.status === 404) { person = null; localStorage.removeItem(K.person); syncMe(); }
  }
}

