/* ---------- la scheda di una persona: numeri, trofei, storie, foto ---------- */
// Una sola richiesta riempie tutto: la scheda si apre subito e si completa da sola.
let personaAperta = "";

// prima i trofei già sbloccati, poi quelli ancora da prendere
function ordinaTrofei(lista) {
  return (Array.isArray(lista) ? lista : []).slice().sort((a, b) => Number(Boolean(b && b.got)) - Number(Boolean(a && a.got)));
}

async function caricaExtraPersona(p) {
  personaAperta = (p && p.device) || "";
  if (!p || !p.device) return;
  const storie = $("#profStorie");
  const trofei = $("#profTrofei");
  const griglia = $("#profGriglia");
  let d = null;
  try {
    d = await api(`/person/extra?device=${encodeURIComponent(p.device)}&viewer=${encodeURIComponent(device)}`);
  } catch {
    return;
  }
  // se nel frattempo hai aperto un'altra persona, quello che è arrivato non serve più
  if (!d || personaAperta !== p.device) return;

  // storie: "ora" (la persona) e poi i momenti vissuti
  if (storie) {
    const frames = [];
    frames.push({
      photo: p.photo || "",
      name: p.name || "",
      title: p.name || "",
      sub: [p.city, p.age ? p.age + " anni" : ""].filter(Boolean).join(" · ") || "Su FUORI",
      emoji: "✨",
    });
    for (const s of d.storie || []) {
      frames.push({
        photo: s.photo || "",
        name: p.name || "",
        title: s.title || "",
        sub: [s.role === "host" ? "l'ha creato" : "c'era", s.place || "", s.startsAt ? new Date(s.startsAt).toLocaleDateString(LOCALES[lang], { month: "short", year: "numeric" }) : ""]
          .filter(Boolean)
          .join(" · "),
        emoji: catIcon(s.category),
      });
    }
    storie.innerHTML = `<div class="stories">${frames
      .map(
        (f, i) =>
          `<button class="story" type="button" data-story="${i}" aria-label="${esc(f.title || "Storia")}"><span class="s-ring${f.photo ? " has" : ""}"><span class="s-in">${f.photo ? `<img src="${esc(f.photo)}" alt="" loading="lazy" decoding="async">` : esc(f.emoji || "✨")}</span></span><span class="s-lab">${esc(i === 0 ? "Ora" : f.title || "Momento")}</span></button>`
      )
      .join("")}</div>`;
    storie.querySelectorAll("[data-story]").forEach((b) => {
      b.onclick = () => apriStoria(frames, Number(b.dataset.story) || 0);
    });
  }

  // trofei: quelli presi si accendono, gli altri dicono cosa manca
  if (trofei) {
    const lista = ordinaTrofei(d.trophies);
    const presi = lista.filter((x) => x.got).length;
    trofei.innerHTML = lista.length
      ? `<p class="sec">Trofei · ${presi}/${lista.length}</p><div class="troph-row">${lista
          .map(
            (x) =>
              `<button class="troph ${x.got ? "got" : "off"}" type="button" data-trofeo="${esc(x.id)}" title="${esc(x.che || "")}"><span class="t-emoji">${x.emoji}</span><span class="t-name">${esc(x.nome)}</span></button>`
          )
          .join("")}</div>`
      : "";
    trofei.querySelectorAll("[data-trofeo]").forEach((b) => {
      const x = lista.find((y) => y.id === b.dataset.trofeo);
      if (!x) return;
      b.onclick = () =>
        toast(
          x.got
            ? `${x.emoji} ${x.nome}: ${x.che}`
            : `${x.emoji} ${x.nome} — ${x.che} (${Math.min(x.now || 0, x.need || 1)}/${x.need || 1})`
        );
    });
  }

  // le foto pubblicate: tre per fila, come una griglia
  if (griglia) {
    const posts = d.posts || [];
    griglia.innerHTML = posts.length
      ? `<p class="sec">Foto · ${posts.length}</p><div class="pgrid">${posts
          .map(
            (x, i) =>
              `<button class="pg" type="button" data-pg="${i}"><img src="${esc(x.photo)}" alt="${esc(x.caption || "Foto")}" loading="lazy" decoding="async"><span class="pg-l">${heartIcon(true)} ${x.likes || 0}</span></button>`
          )
          .join("")}</div>`
      : `<p class="hint">Non ha ancora pubblicato foto nella community.</p>`;
    griglia.querySelectorAll("[data-pg]").forEach((b) => {
      b.onclick = () => {
        const x = posts[Number(b.dataset.pg) || 0];
        if (!x) return;
        vediFoto(x.photo, x.caption || "", b.querySelector("img"));
      };
    });
  }
}

// le storie a tutto schermo: si guardano da sole e si toccano per cambiare
let storiaDati = [];
let storiaIdx = 0;
let storiaT = null;

function apriStoria(dati, inizio) {
  if (!dati || !dati.length) return;
  storiaDati = dati;
  storiaIdx = Math.max(0, Number(inizio) || 0);
  let box = $("#storyView");
  if (!box) {
    box = document.createElement("div");
    box.id = "storyView";
    box.className = "story-view";
    box.innerHTML = `<div class="sv-bars"></div><div class="sv-top"><span class="sv-name"></span><button class="sv-x" type="button" aria-label="Chiudi">×</button></div><div class="sv-photo"></div><div class="sv-cap"><b></b><span></span></div><button class="sv-nav sv-prev" type="button" aria-label="Prima">‹</button><button class="sv-nav sv-next" type="button" aria-label="Dopo">›</button>`;
    document.body.appendChild(box);
    box.querySelector(".sv-x").onclick = chiudiStoria;
    box.querySelector(".sv-prev").onclick = (e) => { e.stopPropagation(); passoStoria(-1); };
    box.querySelector(".sv-next").onclick = (e) => { e.stopPropagation(); passoStoria(1); };
  }
  box.hidden = false;
  document.body.style.overflow = "hidden";
  disegnaStoria();
}

function disegnaStoria() {
  const box = $("#storyView");
  if (!box) return;
  const f = storiaDati[storiaIdx] || {};
  box.querySelector(".sv-bars").innerHTML = storiaDati
    .map((_, i) => `<span class="sv-bar ${i < storiaIdx ? "done" : i === storiaIdx ? "on" : ""}"><i></i></span>`)
    .join("");
  box.querySelector(".sv-name").textContent = f.name || "";
  box.querySelector(".sv-photo").innerHTML = f.photo
    ? `<img src="${esc(f.photo)}" alt="" decoding="async">`
    : `<span class="sv-emoji">${f.emoji || "✨"}</span>`;
  box.querySelector(".sv-cap b").textContent = f.title || "";
  box.querySelector(".sv-cap span").textContent = f.sub || "";
  clearTimeout(storiaT);
  const on = box.querySelector(".sv-bar.on i");
  if (on) on.style.animation = "svFill 6s linear forwards";
  storiaT = setTimeout(() => passoStoria(1), 6000);
}

function passoStoria(d) {
  const n = storiaDati.length;
  if (!n) return chiudiStoria();
  storiaIdx += d;
  if (storiaIdx < 0) { storiaIdx = 0; return disegnaStoria(); }
  if (storiaIdx >= n) return chiudiStoria();
  disegnaStoria();
}

function chiudiStoria() {
  clearTimeout(storiaT);
  const box = $("#storyView");
  if (box) {
    box.hidden = true;
    const i = box.querySelector(".sv-photo img");
    if (i) i.removeAttribute("src");
  }
  storiaDati = [];
  storiaIdx = 0;
  const big = $("#fotoBig");
  if (!openSheets.size && (!big || big.hidden)) document.body.style.overflow = "";
}

// il tuo profilo: numeri, trofei e le tue foto, senza uscire dalla finestra
async function caricaMioProfilo() {
  const box = $("#myProfileExtra");
  if (!box || !person) return;
  box.innerHTML = `<p class="hint">Un attimo: carico i tuoi numeri.</p>`;
  let d = null;
  try {
    d = await api(`/person/extra?device=${encodeURIComponent(device)}&viewer=${encodeURIComponent(device)}`);
  } catch {}
  if (!box.isConnected) return;
  if (!d) { box.innerHTML = ""; return; }
  const c = d.counts || {};
  const lista = ordinaTrofei(d.trophies);
  const presi = lista.filter((x) => x.got).length;
  const posts = d.posts || [];
  box.innerHTML = `
    ${lista.length ? `<div class="troph-top"><p class="sec troph-sec">Trofei · ${presi}/${lista.length}</p><div class="troph-row">${lista.map((x) => `<button class="troph ${x.got ? "got" : "off"}" type="button" title="${esc(x.che || "")}"><span class="t-emoji">${x.emoji}</span><span class="t-name">${esc(x.nome)}</span></button>`).join("")}</div></div>` : ""}
    <div class="my-num">
      <span><b>${c.creati || 0}</b>creati</span>
      <span><b>${c.dentro || 0}</b>partecipati</span>
      <span><b>${c.post || 0}</b>foto</span>
      <span><b>${c.like || 0}</b>❤</span>
    </div>
    ${posts.length ? `<p class="sec">Le tue foto · ${posts.length}</p><div class="pgrid">${posts.map((x) => `<button class="pg" type="button"><img src="${esc(x.photo)}" alt="${esc(x.caption || "Foto")}" loading="lazy" decoding="async"><span class="pg-l">${heartIcon(true)} ${x.likes || 0}</span></button>`).join("")}</div>` : `<p class="hint">Non hai ancora pubblicato foto: dalla Community puoi aggiungerne una.</p>`}`;
  box.querySelectorAll(".troph").forEach((b, i) => {
    const x = lista[i];
    if (!x) return;
    b.onclick = () =>
      toast(
        x.got
          ? `${x.emoji} ${x.nome}: ${x.che}`
          : `${x.emoji} ${x.nome} — ${x.che} (${Math.min(x.now || 0, x.need || 1)}/${x.need || 1})`
      );
  });
  box.querySelectorAll(".pg").forEach((b, i) => {
    const x = posts[i];
    const img = b.querySelector("img");
    if (!x || !img) return;
    b.onclick = () => vediFoto(x.photo, x.caption || "", img);
  });
}

