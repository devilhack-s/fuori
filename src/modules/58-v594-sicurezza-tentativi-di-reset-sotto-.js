/* ---------- v594: sicurezza, tentativi di reset sotto gli occhi del padrone ---------- */
async function loadSecurity() {
  const box = $("#statsSecurity");
  if (!box) return;
  try {
    const d = await api(`/owner/alerts?device=${encodeURIComponent(device)}&t=${Date.now()}`);
    const list = d.alerts || [];
    if (!list.length) {
      box.innerHTML = `<h3 class="stat-block-t">Sicurezza</h3><p class="muted">Nessun tentativo strano: il tuo profilo si apre solo dal tuo telefono.</p>`;
      return;
    }
    box.innerHTML = `<h3 class="stat-block-t">Sicurezza</h3>
      <p class="muted">Tentativi di entrare nel tuo account da altri telefoni. Restano qui finché non li guardi tu.</p>
      ${list
        .map((a) => {
          const quando = new Date(Number(a.at) || Date.now()).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
          // i tentativi appena arrivati restano 30 secondi "in valutazione":
          // il tempo di capire se è la persona giusta o no, poi l'esito
          const eta = Date.now() - (Number(a.at) || 0);
          const resto = Math.ceil((30000 - eta) / 1000);
          const inValutazione = eta >= 0 && eta < 30000;
          const esito = inValutazione
            ? `<span class="sa-wait">valuto… ${resto}s</span>`
            : a.esito === "bloccato"
              ? `<span class="sa-done">bloccato</span>`
              : a.esito === "mio"
                ? `<span class="sa-done">eri tu</span>`
                : `<span class="sa-wait">lo decidi tu</span>`;
          return `<div class="sec-alert"><b>${esc(a.che || "Tentativo")}</b> · ${esito}
            <span class="sa-time">${esc(quando)}${a.dove ? " · " + esc(a.dove) : ""}${a.nota ? " · " + esc(a.nota) : ""}</span></div>`;
        })
        .join("")}`;
    // finché c'è un tentativo in valutazione, il riquadro si aggiorna da solo
    if (list.some((a) => Date.now() - (Number(a.at) || 0) < 30000) && !$("#stats").hidden) {
      clearTimeout(window.__secT);
      window.__secT = setTimeout(() => { if (!$("#stats").hidden) loadSecurity(); }, 1500);
    }
  } catch {
    box.innerHTML = "";
  }
}

