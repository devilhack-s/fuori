/* ---------- persona ---------- */
function openPerson(p) {
  if (!p) return;
  const meta = [p.age ? p.age : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null].filter(Boolean).join(" · ");
  $("#personBody").innerHTML = `
    <div class="prof-top">
      <span class="avatar">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : esc((p.name || "?")[0].toUpperCase())}</span>
      <div class="prof-id"><p class="prof-name">${esc(p.name)}${p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : ""}</p><p class="hint">${esc(meta)}</p></div>
    </div>
    <div id="profTrofei"></div>
    <div id="profStorie"></div>
    <div id="profGriglia"></div>
    ${p.bio ? `<p class="sec">${esc(t("prof.bio"))}</p><p class="about">${esc(p.bio)}</p>` : ""}
    ${p.lookingFor ? `<p class="sec">${esc(t("prof.looking"))}</p><p class="about">${esc(p.lookingFor)}</p>` : ""}
    ${p.done ? `<p class="sec">${esc(t("prof.done"))}</p><p class="about">${esc(p.done)}</p>` : ""}`;
  // città, verifiche e numeri subito sotto il nome
  $("#personBody").insertAdjacentHTML("afterbegin", `
    ${p.city ? `<p class="hint">${esc(p.city)}</p>` : ""}
    <div class="det-actions" style="margin:12px 0 0">
      <span class="badge ${p.photo ? "ok" : "todo"}">${p.photo ? "foto ✓" : "senza foto"}</span>
      <span class="badge ${p.faceVerified ? "ok" : "todo"}">${p.faceVerified ? "viso verificato" : "viso non verificato"}</span>
    </div>`);
  // interessi, cosa cerca, i suoi eventi
  const più = [];
  const muto = !p.bio && !p.lookingFor && !p.done && !(p.interests || []).length && !(p.goals || []).length;
  if (muto) più.push(`<p class="hint">Non ha ancora scritto niente di sé. Se vuoi sapere qualcosa, chiedilo nella chat dell'evento.</p>`);
  if ((p.interests || []).length) più.push(`<p class="sec">Gli piace</p><p class="about">${esc(p.interests.join(", "))}</p>`);
  if ((p.goals || []).length) più.push(`<p class="sec">Cerca</p><p class="about">${esc(p.goals.join(", "))}</p>`);
  if ((p.outings || []).length) più.push(`<p class="sec">Uscite</p><p class="about">${esc(p.outings.join(", "))}</p>`);
  const num = [
    p.organizza ? p.organizza + (p.organizza === 1 ? " evento creato" : " eventi creati") : "nessun evento creato",
    p.dentro ? p.dentro + (p.dentro === 1 ? " partecipazione" : " partecipazioni") : "nessuna partecipazione",
    p.since && p.since > 946684800000 ? "su FUORI dal " + new Date(p.since).toLocaleDateString(LOCALES[lang], { day: "numeric", month: "long", year: "numeric" }) : "",
  ].filter(Boolean);
  più.push(`<p class="hint">${esc(num.join(" · "))}</p>`);
  const suoiTitoli = (p.titoli || []).filter(Boolean);
  if (suoiTitoli.length) {
    const primi = suoiTitoli.slice(0, 3);
    const resto = suoiTitoli.slice(3);
    più.push(`<p class="sec">I suoi eventi · ${suoiTitoli.length}</p>
      <p class="about">${esc(primi.join(" · "))}${resto.length ? `<span class="suoi-resto" hidden> · ${esc(resto.join(" · "))}</span>` : ""}</p>
      ${resto.length ? `<button class="btn ghost wide" id="suoiTutti" type="button">Vedi tutti i suoi eventi (${suoiTitoli.length})</button>` : ""}`);
  }
  $("#personBody").insertAdjacentHTML("beforeend", più.join(""));
  const suoiBtn = $("#suoiTutti");
  if (suoiBtn) suoiBtn.onclick = () => {
    const resto = document.querySelector("#personBody .suoi-resto");
    if (resto) resto.hidden = false;
    suoiBtn.remove();
  };
  show("person");
  caricaExtraPersona(p);
  caricaEventiPassati(p);
}

// gli eventi passati di una persona: quelli che ha creato e quelli a cui ha partecipato
async function caricaEventiPassati(p) {
  if (!p || !p.device) return;
  let lista = [];
  try {
    const r = await api("/person/past?device=" + encodeURIComponent(p.device));
    lista = r.events || [];
  } catch {
    return;
  }
  const box = $("#personBody");
  if (!lista.length || !box) return;
  const giorno = (ms) =>
    new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short", year: "numeric" }).format(new Date(ms));
  const html =
    `<p class="sec">Eventi passati</p>` +
    lista
      .map(
        (e) => `<div class="ppast">
          <b>${esc(e.title)}</b>
          <span>${esc(giorno(e.starts_at))}${e.place ? " · " + esc(luogoDi({ place: e.place, city: e.city })) : ""} · ${
            e.role === "host" ? "l'ha creato" : "ha partecipato"
          }</span>
        </div>`
      )
      .join("");
  box.insertAdjacentHTML("beforeend", html);
}

