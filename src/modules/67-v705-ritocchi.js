/* ---------- v705: ritocchi alle persone, ai progressi e ai match ---------- */
// Il profilo di una persona si apre a schermo pieno, come una scheda vera:
// foto che si sfogliano, blocchi chiari e le stesse azioni della pila.
let meetPersonFoto = 0;

function apriMeetPerson(p) {
  if (!p) return;
  meetPersonFoto = Math.max(0, Number(meet.fotoIdx) || 0);
  disegnaMeetPerson(p);
  show("meetPerson");
}

function disegnaMeetPerson(p) {
  const box = $("#meetPersonBody");
  if (!box || !p) return;
  const foto = meetFotoList(p);
  if (meetPersonFoto >= foto.length) meetPersonFoto = 0;
  const i = meetPersonFoto;
  const dove = meetDove(p) || "Zona Catania";
  const nome = `${esc(p.name || "Persona")}${p.age ? `, ${p.age}` : ""}`;
  const media = foto.length
    ? `<div class="mp-photos" id="mpPhotos">
        ${foto.map((u, k) => `<img class="mp-foto${k === i ? " on" : ""}" src="${esc(u)}" alt="${esc(p.name || "Persona")}" loading="${k ? "lazy" : "eager"}" decoding="async">`).join("")}
        ${foto.length > 1 ? `<div class="mp-bars" aria-hidden="true">${foto.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>` : ""}
        <button class="mp-zone l" type="button" data-mp="prev" aria-label="Foto precedente"></button>
        <button class="mp-zone r" type="button" data-mp="next" aria-label="Foto successiva"></button>
        <div class="mp-veil"></div>
        ${p.verified ? `<span class="mp-ver" title="Viso verificato">✓</span>` : ""}
        <div class="mp-nome"><h2>${nome}</h2><p>📍 ${esc(dove)}</p></div>
      </div>`
    : `<div class="mp-photos mp-noimg">
        <div class="mp-nome"><h2>${nome}</h2><p>📍 ${esc(dove)}</p></div>
      </div>`;

  const segno = p.zodiac ? (MEET_SEGNI[p.zodiac] || p.zodiac) : "";
  const blocco = (emoji, titolo, testo) =>
    testo ? `<section class="mp-block"><h3><span aria-hidden="true">${emoji}</span> ${esc(titolo)}</h3><p>${esc(testo)}</p></section>` : "";
  const interessi = p.interests || [];
  const comuni = new Set(p.shared || []);
  const chips = interessi.length
    ? `<section class="mp-block"><h3><span aria-hidden="true">✨</span> I suoi hobby</h3>
        <div class="mp-chips">${interessi.map((x) => `<span class="mp-chip${comuni.has(x) ? " shared" : ""}">${esc(x)}</span>`).join("")}</div>
        ${(p.shared || []).length ? `<p class="mp-note">In comune con te: ${esc(p.shared.join(", "))}</p>` : ""}
      </section>`
    : "";
  const fatto = (e, k, v) => v ? `<div class="mp-fact"><span aria-hidden="true">${e}</span><b>${esc(k)}</b><span>${esc(String(v))}</span></div>` : "";
  const fatti = [
    fatto("🏙", "Città", p.city),
    p.km !== null && p.km !== undefined ? `<div class="mp-fact"><span aria-hidden="true">🧭</span><b>Distanza</b><span>${p.km <= 1 ? "meno di 1 km" : `${p.km} km`}</span></div>` : "",
    fatto("✨", "Segno zodiacale", segno),
    p.sex ? `<div class="mp-fact"><span aria-hidden="true">👤</span><b>Genere</b><span>${p.sex === "f" ? "Donna" : p.sex === "m" ? "Uomo" : "Non indicato"}</span></div>` : "",
    fatto("🏠", "Città natale", p.hometown),
    fatto("💼", "Lavoro", p.job),
    fatto("🎓", "Formazione", p.education),
    fatto("📏", "Altezza", p.height ? `${p.height} cm` : ""),
    fatto("🏃", "Sport", p.sport),
    fatto("🎓", "Grado di istruzione", p.school),
    fatto("🍷", "Alcol", p.alcohol),
    fatto("🚭", "Fumo", p.smoking),
    fatto("👶", "Figli", p.children),
    fatto("🏡", "Famiglia", p.family),
    fatto("⚖️", "Politica", p.politics),
    fatto("🙏", "Religione", p.religion),
    p.since ? `<div class="mp-fact"><span aria-hidden="true">📅</span><b>Su FUORI dal</b><span>${new Date(Number(p.since)).toLocaleDateString(LOCALES[lang], { month: "long", year: "numeric" })}</span></div>` : "",
  ].join("");

  box.innerHTML = `<button class="x" data-close type="button" aria-label="Chiudi">×</button>
    <button class="back-btn" type="button" data-close aria-label="Indietro">←</button>
    ${media}
    <div class="mp-body">
      ${(p.shared || []).length ? `<div class="mp-shared">💚 Vi piace la stessa cosa: ${esc(p.shared.join(" · "))}</div>` : ""}
      ${blocco("📝", "Si racconta", p.bio)}
      ${blocco("🎯", "Cosa cerca", p.lookingFor)}
      ${blocco("🎪", "Cosa gli piace fare", p.done)}
      ${(p.music || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">🎵</span> Generi musicali preferiti</h3><div class="mp-chips">${p.music.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")}</div></section>` : ""}
      ${(p.languages || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">🗣</span> Lingue</h3><div class="mp-chips">${p.languages.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")}</div></section>` : ""}
      ${fatti ? `<section class="mp-block"><h3><span aria-hidden="true">💡</span> Da sapere su di me</h3><div class="mp-facts">${fatti}</div></section>` : ""}
      ${chips}
      ${(p.photos || []).length ? `<section class="mp-block"><h3><span aria-hidden="true">📸</span> Le sue foto</h3><div class="mp-grid">${p.photos.map((u) => `<button type="button" class="mp-g" data-mp-foto="${esc(u)}"><img src="${esc(u)}" alt="Foto di ${esc(p.name || "persona")}" loading="lazy" decoding="async"></button>`).join("")}</div></section>` : ""}
    </div>
    <div class="mp-actions">
      <button class="mp-act no" type="button" data-mp-act="pass"><span aria-hidden="true">✕</span> Passa</button>
      <button class="mp-act yes" type="button" data-mp-act="like">${CUORE} Mi piace</button>
    </div>`;

  // foto: sinistra indietro, destra avanti; toccare la miniatura la apre grande
  box.querySelectorAll("[data-mp]").forEach((b) => {
    b.onclick = () => {
      if (foto.length < 2) return;
      const d = b.dataset.mp === "next" ? 1 : -1;
      meetPersonFoto = Math.min(foto.length - 1, Math.max(0, meetPersonFoto + d));
      box.querySelectorAll(".mp-foto").forEach((im, k) => im.classList.toggle("on", k === meetPersonFoto));
      box.querySelectorAll(".mp-bars i").forEach((dot, k) => dot.classList.toggle("on", k === meetPersonFoto));
    };
  });
  box.querySelectorAll("[data-mp-foto]").forEach((b) => {
    b.onclick = () => {
      if (typeof vediFoto !== "function") return;
      vediFoto(b.dataset.mpFoto, p.name || "", b.querySelector("img"));
    };
  });
  const like = box.querySelector('[data-mp-act="like"]');
  if (like) like.onclick = () => {
    const idx = meet.persone.findIndex((x) => x.id === p.id);
    if (idx >= 0) { meet.scelto = idx; meet.corrente = p; meet.fotoIdx = 0; }
    hide("meetPerson");
    meetLike();
  };
  const pass = box.querySelector('[data-mp-act="pass"]');
  if (pass) pass.onclick = () => {
    const idx = meet.persone.findIndex((x) => x.id === p.id);
    if (idx >= 0) { meet.scelto = idx; meet.corrente = p; meet.fotoIdx = 0; }
    hide("meetPerson");
    meetPass();
  };
}

/* ---------- scartati e ricomincia ---------- */
let meetResetBusy = false;

async function meetRicomincia() {
  if (meetResetBusy || !device) return;
  meetResetBusy = true;
  try {
    await api("/meet/reset", { method: "POST", body: JSON.stringify({ device }) });
    meet.scelto = 0;
    meet.fotoIdx = 0;
    meet.loaded = false;
    meet.scartati = 0;
    const sn = $("#meetScartatiN");
    if (sn) sn.textContent = "0";
    toast("Fatto: puoi rivedere tutte le persone da capo.");
    await meetLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a ricominciare.");
  } finally {
    meetResetBusy = false;
  }
}

async function apriScartati() {
  const box = $("#meetScartatiBody");
  if (!box) return;
  box.innerHTML = `<p class="hint">Carico le persone…</p>`;
  show("meetScartati");
  await caricaScartati();
}

async function caricaScartati() {
  const box = $("#meetScartatiBody");
  if (!box) return;
  try {
    const d = await api("/meet/passes?device=" + encodeURIComponent(device));
    const list = d.persone || [];
    const n = $("#meetScartatiN");
    if (n) n.textContent = String(list.length);
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">👀</div><b>Nessuno scartato</b><span>Le persone che lasci passare finiscono qui: puoi tornare a decidere quando vuoi.</span>`;
      return;
    }
    box.innerHTML = list.map((p) => `<div class="scart-row" data-s="${esc(p.id)}">
      ${meetAvatar(p)}
      <span class="sr-id"><b>${esc(p.name)}${p.age ? `, ${p.age}` : ""}</b><span>${esc(meetDove(p) || "Zona Catania")}</span></span>
      <span class="sr-act">
        <button type="button" class="sr-like" data-s-like="${esc(p.id)}" aria-label="Mi piace ${esc(p.name || "")}">${CUORE}</button>
        <button type="button" class="sr-keep" data-s-keep="${esc(p.id)}">Lascia</button>
      </span>
    </div>`).join("");
    box.querySelectorAll("[data-s-like]").forEach((b) => {
      b.onclick = () => likeScartato(b.dataset.sLike, list, b);
    });
    box.querySelectorAll("[data-s-keep]").forEach((b) => {
      b.onclick = () => {
        const row = b.closest(".scart-row");
        if (!row) return;
        row.classList.add("via");
        setTimeout(() => row.remove(), 220);
      };
    });
  } catch {
    box.innerHTML = `<p class="hint">Non riesco a caricare gli scartati. Riprova tra poco.</p>`;
  }
}

async function likeScartato(id, list, btn) {
  const p = list.find((x) => x.id === id);
  if (!p) return;
  if (btn) btn.disabled = true;
  try {
    const d = await api("/meet/like", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
    const row = btn && btn.closest(".scart-row");
    if (row) { row.classList.add("via"); setTimeout(() => row.remove(), 220); }
    if (d && d.match) {
      meet.match++;
      const c = $("#meetMatchCount");
      if (c) c.textContent = String(meet.match);
      meet.matchIds = [...new Set([...(meet.matchIds || []), String(p.id)])];
      meetSegnaVisti([p.id]);
      meetAggiornaBadge(0);
      meetWin(p, { nuovo: true });
      clubLoad();
    } else {
      toast("Ciao inviato. Se anche a questa persona piace, sarà un match.");
    }
  } catch (err) {
    if (btn) btn.disabled = false;
    toastErr(err && err.message ? err.message : "Non riesco a mandare il ciao.");
  }
}

/* ---------- i progressi si aprono in una schermata intera ---------- */
(function init705() {
  const pb = $("#profProgressiBtn");
  if (pb) pb.onclick = () => {
    if (typeof caricaMioProfilo === "function") caricaMioProfilo();
    if (typeof clubLoad === "function") clubLoad();
    show("progressi");
  };
})();
