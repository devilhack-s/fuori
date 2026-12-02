/* ---------- cosa succede adesso (solo per il padrone) ---------- */
let liveTimer = null;
const LIVE_LABEL = {
  signup: "Nuova iscrizione",
  photo: "Foto profilo cambiata",
  verify_ok: "Verifica riuscita",
  verify_pending: "Verifica da guardare",
  verify_fail: "Verifica non riuscita",
  join: "Si è iscritto a un evento",
  request: "Chiede di entrare",
  accept: "Richiesta accettata",
  decline: "Richiesta rifiutata",
  event: "Nuovo evento",
  chat: "Messaggio nel gruppo",
  download: "Ha scaricato l'app",
  open: "App aperta",
  close: "App chiusa",
};

function agoShort(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return "adesso";
  if (s < 3600) return Math.round(s / 60) + " min";
  if (s < 86400) return Math.round(s / 3600) + " h";
  return Math.round(s / 86400) + " g";
}

// come si sentono le persone: l'umore scelto una volta al giorno finisce qui
async function loadMoodStats() {
  const box = $("#statsMood");
  if (!box) return;
  try {
    const d = await api(`/moods?days=${statsDays}&device=${encodeURIComponent(device)}`);
    const list = (d.moods || []).filter((x) => x && x.n);
    const tot = list.reduce((s, x) => s + Number(x.n || 0), 0);
    if (!tot) {
      box.innerHTML = `<h3 class="stat-block-t">Come ti sentono</h3><p class="muted">Ancora nessuna risposta: l'umore lo si sceglie una volta al giorno.</p>`;
      return;
    }
    const emo = {};
    for (const m of MOODS) emo[m.id] = m.emoji;
    box.innerHTML = `<h3 class="stat-block-t">Come si sentono</h3>
      <p class="muted">${tot} risposte negli ultimi ${statsDays} giorni · oggi ${Number(d.today) || 0}</p>
      ${list.map((x) => {
        const pc = Math.round((Number(x.n) / tot) * 100);
        return `<div class="mood-bar"><b>${emo[x.mood] || ""} ${esc(t("mood." + x.mood))}</b>
          <span class="mb-track"><i style="width:${pc}%"></i></span>
          <span class="mb-n">${x.n} · ${pc}%</span></div>`;
      }).join("")}`;
  } catch {
    box.innerHTML = "";
  }
}

async function loadLive() {
  const box = $("#statsLive");
  if (!box) return;
  try {
    const res = await fetch(`/api/owner/live?device=${encodeURIComponent(device)}&since=0`, { cache: "no-store" });
    if (!res.ok) {
      box.innerHTML = "";
      return;
    }
    const d = await res.json();
    const items = d.items || [];
    const ops = d.ops || [];
    const tempi = d.tempi || [];
    const pending = Number(d.pendingVerify) || 0;

    // una riga sola per tutto: quello che succede e i tocchi dentro l'app (aprire, guardare, scrivere)
    const eventi = [
      ...items.map((x) => ({
        t: Number(x.at) || 0,
        chi: x.who || "",
        testo: (LIVE_LABEL[x.kind] || x.kind) + (x.detail ? " · " + x.detail : ""),
      })),
      ...ops.map((x) => ({
        t: Number(x.at) || 0,
        chi: x.chi || "Ospite",
        testo: peekText({ cosa: x.k, su: x.d }),
      })),
    ]
      .sort((a, b) => b.t - a.t)
      .slice(0, 10);

    const head = `<h3 style="margin:18px 0 6px">Cosa stanno facendo adesso</h3>`;
    const wait = pending
      ? `<button class="live-wait" id="liveWait" type="button">${pending} ${pending === 1 ? "verifica da guardare" : "verifiche da guardare"} ›</button>`
      : "";
    const list = eventi.length
      ? eventi
          .map(
            (x) => `<div class="live-row"><span class="live-k">${esc(x.testo)}</span>
              <span class="live-w">${esc(x.chi)}</span>
              <span class="live-t">${esc(agoShort(x.t || Date.now()))}</span></div>`
          )
          .join("")
      : `<p class="muted">Ancora niente. Appena qualcuno apre l'app o tocca qualcosa, lo vedi qui.</p>`;

    // quanto tempo sta ognuno dentro l'app, e la media di tutti
    const minuti = (s) => {
      const m = Math.round(Number(s || 0) / 60);
      return m < 1 ? "meno di 1 min" : m + " min";
    };
    const tempoHead = `<h3 style="margin:18px 0 6px">Tempo nell'app <span class="muted" style="font-weight:400">· ultime 24 ore</span></h3>`;
    const tempoIntro = tempi.length
      ? `<p class="muted">In media ${minuti(d.media)} a persona, su ${tempi.length} ${tempi.length === 1 ? "profilo" : "profili"}.</p>`
      : "";
    const tempoList = tempi.length
      ? tempi
          .filter((p) => !p.tu)
          .slice(0, 6)
          .map(
            (p) => `<div class="live-row"><span class="live-k">${esc(p.chi)}${p.tu ? " (tu)" : ""}</span>
              <span class="live-t">${esc(minuti(p.sec))}</span>
              <span class="live-w">${p.aperture} ${p.aperture === 1 ? "apertura" : "aperture"}${p.dentro ? " · dentro adesso" : ""}</span></div>`
          )
          .join("")
      : `<p class="muted">Nessun tempo registrato nelle ultime 24 ore.</p>`;

    box.innerHTML = head + wait + list + tempoHead + tempoIntro + tempoList;
    const apri = $("#liveWait");
    if (apri) apri.onclick = () => apriRevisione("todo");

    // ---- chi è online adesso, con il nome (tu resti fuori)
    const online = d.online || [];
    const boxOn = $("#statsOnline");
    if (boxOn) {
      boxOn.innerHTML = online.length
        ? online
            .map(
              (p) => `<div class="live-row"><span class="live-dot" aria-hidden="true"></span>
                <span class="live-k">${esc(p.chi)}</span>
                <span class="live-w">${p.modo === "app" ? "dall'app" : "dal browser"}</span>
                <span class="live-t">${esc(agoShort(p.at || Date.now()))}</span></div>`
            )
            .join("")
        : `<p class="muted">Nessun altro dentro in questo momento: solo tu.</p>`;
    }
    const onN = $("#statsOnlineN");
    if (onN) onN.textContent = online.length ? String(online.length) : "";

    // ---- chi ha votato cosa: nomi, stelle e pollici
    const voti = d.voti || [];
    const boxVoti = $("#statsVoti");
    if (boxVoti) {
      boxVoti.innerHTML = voti.length
        ? voti
            .map((v) => {
              const segno = v.stelle ? `★ ${v.stelle}/5` : v.pollice === 1 ? "👍" : v.pollice === -1 ? "👎" : "voto";
              return `<div class="live-row"><span class="live-k">${esc(v.chi)}</span>
                <span class="live-w">${esc(segno)}${v.titolo ? " · " + esc(v.titolo) : ""}</span>
                <span class="live-t">${esc(agoShort(v.at || Date.now()))}</span></div>`;
            })
            .join("")
        : `<p class="muted">Nessun voto ancora. Quando qualcuno vota un ricordo, compare qui con il nome.</p>`;
    }
    const vN = $("#statsVotiN");
    if (vN) vN.textContent = voti.length ? String(voti.length) : "";
    const lN = $("#statsLiveN");
    if (lN) lN.textContent = String(items.length + ops.length) || "";
  } catch {
    box.innerHTML = "";
  }
}

