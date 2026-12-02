/* ---------- service worker ---------- */
async function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  // la versione nuova entra in servizio senza ricaricare la pagina sotto le mani:
  // chiudendo e riaprendo l'app si vede già aggiornata
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    reg.update().catch(() => {});
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) {
          reg.waiting?.postMessage({ type: "skip" });
        }
      });
    });
    setInterval(() => reg.update().catch(() => {}), 15 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  } catch {}
}

