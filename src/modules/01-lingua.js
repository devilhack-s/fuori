/* ---------- lingua ---------- */
let langLoaded = null;
function loadLang(l) {
  if (langLoaded === l) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = `/lang/${l}.js?v=${VERSION}`;
    s.onload = () => {
      L = window.LANG_DATA || {};
      langLoaded = l;
      // i testi restano sul telefono: alla prossima apertura si vede subito, senza aspettare la rete
      try { localStorage.setItem("fuori.langData." + l, JSON.stringify(L)); } catch {}
      res();
    };
    s.onerror = () => rej(new Error("lang"));
    document.head.appendChild(s);
  });
}

function t(key, vars) {
  let s = (L && L[key]) || key;
  if (vars) for (const k in vars) s = s.replaceAll("{" + k + "}", vars[k]);
  return s;
}

function applyStatic() {
  document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  for (const el of $$("[data-i]")) {
    const tieni = [...el.querySelectorAll(":scope > .why, :scope > .q-aiuto")];
    el.textContent = t(el.dataset.i);
    for (const k of tieni) el.appendChild(k);
  }
  for (const el of $$("[data-ph]")) el.placeholder = t(el.dataset.ph);
  $("#langLabel").textContent = lang.toUpperCase();
  document.title = lang === "it" ? "FUORI — Cosa ti va di fare oggi?" : "FUORI — " + t("onb.catTitle");
  if (typeof traduci702 === "function") traduci702();
}

async function setLang(l) {
  lang = l;
  localStorage.setItem(K.lang, l);
  await loadLang(l);
  applyStatic();
  renderCats();
  paintWeather();
  paintMood();
  renderList();
  syncMe();
  paintOwner();
  if (active) renderDetail(active);
  if (taxonomy) { renderTaxonomy(); fillActivityOptions(); }
  if (onboardingOpen) renderOnboarding();
  if (chatOpen) renderChat();
  paintFav();
  if (typeof paintMoodSay === "function") paintMoodSay();
  if (typeof clubPaint === "function" && clubDati) clubPaint();
  if (typeof meetPaintCard === "function" && meet.persone && meet.persone.length) meetPaintCard();
  if (typeof paintNotifList === "function") paintNotifList();
  if (typeof paintPushBar === "function") paintPushBar();
  aiHistory = [];
  // renderAi non è mai esistita: qui si rompeva tutto e l'app segnalava un errore
  if (aiOpen) { renderAiMode(); renderVoice(); }
  // ultima passata: anche quello che è stato ridisegnato adesso cambia lingua
  if (typeof traduci702 === "function") traduci702();
}

