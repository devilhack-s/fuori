/* ---------- avvio ---------- */
// le cose che non servono per vedere la prima schermata partono dopo:
// così il codice e la lista non se la giocano la banda con meteo e avvisi
function dopoAvvio(fn, ms = 1200) {
  const run = () => { try { fn(); } catch (e) { console.warn("dopoAvvio", e); } };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: ms + 2500 });
  else setTimeout(run, ms);
}

async function init() {
  // prima di tutto: l'app è viva. Così l'avvio non sembra mai bloccato.
  window.__fuoriBoot = true;
  // i testi salvati sul telefono: la prima schermata non aspetta la rete
  try { L = load("fuori.langData." + lang, null) || {}; } catch {}
  const caricaLingua = loadLang(lang).catch(async () => { lang = "it"; await loadLang("it").catch(() => {}); });
  // v702: se i testi sono già sul telefono si dipinge subito e NON si aspetta la rete.
  // Solo al primo avvio (nessun testo salvato) si aspetta, al massimo 0,7 s.
  if (Object.keys(L).length > 2) {
    applyStatic();
    caricaLingua.then(() => { applyStatic(); if (typeof renderCats === "function" && taxonomy) renderCats(); }).catch(() => {});
  } else {
    await Promise.race([caricaLingua, new Promise((r) => setTimeout(r, 700))]);
    applyStatic();
  }
  syncMe();
  paintOwner();
  // i pulsanti si legano dopo gli elementi creati da syncMe/paintOwner:
  // legarli prima lasciava metà app senza gestori
  try { bind(); } catch (e) { window.__bindErr = String((e && e.message) || e); console.warn("bind", e); }
  initConsent();
  $("#version").textContent = "v" + VERSION;
  paintOwner();
  paintFav();
  // tutto quello che non dipende dal resto parte insieme: la prima schermata arriva prima
  paintCacheEventi();
  loadEvents(true);
  // su un telefono modesto prima la lista, poi categorie e zone
  if (TELEFONO_LENTO) {
    document.documentElement.classList.add("risparmio");
    dopoAvvio(() => {
      loadTaxonomy().then(() => { renderCats(); paintWeather(); }).catch(() => {});
      loadZones().then(() => paintMood()).catch(() => {});
    }, 400);
  } else {
    loadTaxonomy().then(() => { renderCats(); paintWeather(); }).catch(() => {});
    loadZones().then(() => paintMood()).catch(() => {});
  }
  refreshMe();
  // meteo e avvisi non servono per leggere la prima schermata
  dopoAvvio(() => bootWeather(), TELEFONO_LENTO ? 4000 : 900);
  dopoAvvio(() => startUnread(), TELEFONO_LENTO ? 5000 : 1500);
  dopoAvvio(() => startNotif(), TELEFONO_LENTO ? 6000 : 2000);
  // dice al server "sono aperta": serve a capire se l'app parte davvero
  dopoAvvio(() => api("/open", {
    method: "POST",
    body: JSON.stringify({
      device,
      mode: isStandalone() ? "app" : "browser",
      ua: navigator.userAgent,
      v: VERSION,
      // con test=1 nell'indirizzo sono io che sto provando: non finisce nei numeri
      test: new URLSearchParams(location.search).get("test") === "1" ? 1 : 0,
    }),
  }).catch(() => {}), 1600);
  // il tempo dentro l'app si conta da subito, anche se poi la si chiude
  dopoAvvio(apriSessione, 1200);
  if ("requestIdleCallback" in window) requestIdleCallback(() => registerSW());
  else setTimeout(registerSW, 800);
  // la lista si aggiorna da sola e l'app si accorge quando c'è una versione nuova
  avviaListaViva();
  dopoAvvio(() => controllaVersione(), 2200);
  dopoAvvio(() => moodDailyPrompt(), 700);
  // la Community si prepara in sottofondo: quando la apri ricordi e post sono già lì
  dopoAvvio(() => { if (localStorage.getItem("fuori.onbDone")) loadPast(); }, 1500);
  dopoAvvio(() => { if (localStorage.getItem("fuori.onbDone")) loadFeed(false, true); }, 2100);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    controllaVersione(true);
    if (view === "home" && !document.querySelector(".sheet:not([hidden])")) loadEvents(true);
  });

  // avvisi: se il telefono ha già detto sì, si attivano da soli; se sono spenti lo ricordo.
  // Ognuna di queste cose è un extra: se una fallisce l'app deve comunque partire.
  try { paintPushBar(); } catch {}
  try { ensurePush(); } catch {}
  try { askPushSoon(); } catch {}
  try { syncSaved(); } catch {}
  try { paintTwaBar(); } catch {}
  // un "?" in ogni zona, che apre la guida sulla parte giusta
  try { agganciaAiuti(); } catch {}
  // le spiegazioni dei "?" servono dalla prima schermata: le carico e poi ridisegno le idee
  // le spiegazioni servono solo quando apri un "?": si caricano senza ridisegnare la home
  loadGlossario().catch(() => {});
  const deep = new URLSearchParams(location.search).get("e");
  if (deep) openDetail(deep);
  if (new URLSearchParams(location.search).get("verify")) setTimeout(() => openVerify(), 900);
  if (new URLSearchParams(location.search).get("segnalazioni")) setTimeout(() => openStats(), 700);
  if (new URLSearchParams(location.search).get("sicurezza")) setTimeout(() => openStats(), 700);
  const rt = new URLSearchParams(location.search).get("reset");
  if (rt) openReset(rt);
  else if (!person && !deep && !localStorage.getItem("fuori.onbDone"))
    setTimeout(async () => {
      await loadGlossario();
      await loadTaxonomy();
      startQuick();
    }, 600);

  // aggiornare la pagina non ti riporta alla home: riapro la schermata e i pannelli di prima
  const q = new URLSearchParams(location.search);
  if (!deep && !q.get("verify") && !q.get("reset") && (person || localStorage.getItem("fuori.onbDone"))) {
    if (statoUI.s.length) setTimeout(() => riprendiDoveEri(), 800);
  }

  // la prima volta che apri l'app installata: chiediamo i tre permessi, poi basta
  if (!localStorage.getItem("fuori.permsAsked") && (isInstalled() || location.search.includes("perms"))) {
    setTimeout(() => {
      if ($(".sheet:not([hidden])")) return;
      localStorage.setItem("fuori.permsAsked", "1");
      openPerms();
    }, 2600);
  }
}

// se qualcosa va storto all'avvio non ti lascio con una pagina bianca
function crashMio(perche) {
  try {
    if (document.getElementById("crashBox")) return;
    const box = document.createElement("div");
    box.id = "crashBox";
    box.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:#0a0a0a;color:#fff;display:grid;place-items:center;padding:24px;text-align:center;font:16px system-ui,-apple-system,sans-serif";
    box.innerHTML =
      '<div><p style="font-size:20px;font-weight:700;margin:0 0 10px">Un attimo</p>' +
      '<p style="opacity:.72;margin:0 0 20px;line-height:1.5">Qualcosa non è partito. Tocca Ricarica: sistemo tutto da solo.</p>' +
      '<button id="crashRetry" style="background:#d7ff3e;color:#0a0a0a;border:0;border-radius:999px;padding:14px 26px;font-weight:800;font-size:16px">Ricarica</button>' +
      (perche ? '<p style="opacity:.35;margin:18px 0 0;font-size:12px">' + String(perche).slice(0, 120) + "</p>" : "") +
      "</div>";
    document.body.appendChild(box);
    box.querySelector("#crashRetry").onclick = () => {
      const pulisci = [];
      try { pulisci.push(caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n))))); } catch {}
      try {
        pulisci.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))));
      } catch {}
      Promise.all(pulisci).finally(() => location.replace(location.pathname + "?fresh=" + Date.now()));
    };
  } catch {}
}

window.addEventListener("error", (e) => {
  if (!window.__fuoriBoot) crashMio(e && e.message ? e.message : "");
});
window.addEventListener("unhandledrejection", () => {
  if (!window.__fuoriBoot) crashMio("");
});

function avvia() {
  try {
    const r = init();
    if (r && typeof r.catch === "function") r.catch((e) => crashMio(e && e.message));
  } catch (e) {
    crashMio(e && e.message);
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", avvia);
// v703: con i testi già salvati init() non ha nessuna attesa: se partisse subito
// leggerebbe variabili dei moduli successivi non ancora caricate (errore TDZ e
// metà app senza pulsanti). Un giro di orologio e il file è finito di eseguire.
else setTimeout(avvia, 0);


