/* ---------- dettaglio ---------- */
// quello che sto scrivendo nella nota della richiesta: non si perde a ogni aggiornamento
let bozzaNota = "";

// gli eventi già aperti: la seconda volta si vedono subito, senza aspettare la rete
const detailCache = new Map();
const detailFirma = new Map();

async function openDetail(id) {
  show("detail");
  ricordaPannello("detail", { ev: id });
  const prima = detailCache.get(id);
  if (prima) {
    active = prima;
    renderDetail(prima);
  } else {
    $("#detailBody").innerHTML = `<p class="muted">${esc(t("home.loading"))}</p>`;
  }
  let data;
  try {
    data = await api(`/events/${id}?device=${encodeURIComponent(device)}`);
  } catch (err) {
    // v708: solo un errore vero del server dice "non c'è più". Un errore mentre
    // disegno la scheda non deve far credere che l'evento sia stato annullato.
    detailCache.delete(id);
    detailFirma.delete(id);
    active = null;
    if (typeof eventoNonPiu === "function") eventoNonPiu(id);
    const finito = err && err.status === 404;
    $("#detailBody").innerHTML = `<button class="x" data-close type="button" aria-label="Chiudi">×</button>
      <h2>${esc(finito ? "Questo evento non c'è più" : t("cancel.gone"))}</h2>
      <p class="muted">${esc(finito ? "Chi organizzava l'ha annullato oppure è già finito. L'ho tolto dalla lista: non lo vedrai più." : t("home.emptyTitle"))}</p>
      <button class="btn ghost wide" data-close type="button">${esc(t("common.close"))}</button>`;
    return;
  }
  const firma = JSON.stringify(data);
  const cambiato = firma !== detailFirma.get(id);
  detailFirma.set(id, firma);
  detailCache.set(id, data);
  if (detailCache.size > 12) {
    const vecchio = detailCache.keys().next().value;
    detailCache.delete(vecchio);
    detailFirma.delete(vecchio);
  }
  active = data;
  peek("evento_aperto", data.event?.title || "");
  if (cambiato || !prima) {
    // se sopra c'è un'altra finestra aperta (chi c'è, invita…) non gliela chiudo sotto
    const sopra = document.querySelectorAll(".sheet:not([hidden])").length > 1;
    if (!(sopra && prima)) {
      renderDetail(data);
      sawEvent(id);
      learn(data.event, 0.5);
      // l'hai aperto: quel "New" non è più nuovo
      if (data.event) { segnaVisto(data.event.category, data.event.activity); renderCats(); }
    }
  }
}

function personRow(p, i) {
  const status = p.status === "pending" ? `<span class="ps">${esc(t("card.waiting"))}</span>` : "";
  const img = p.photo
    ? `<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">`
    : esc((p.name || "?")[0].toUpperCase());
  // due parole su chi è: età, sesso e quello che ha scritto di sé
  const bits = [];
  if (p.age) bits.push(t("people.age", { n: p.age }));
  if (p.sex === "f") bits.push(t("reg.sexF"));
  else if (p.sex === "m") bits.push(t("reg.sexC"));
  const about = String(p.bio || p.lookingFor || "").replace(/\s+/g, " ").trim();
  if (about) bits.push(about.slice(0, 70) + (about.length > 70 ? "…" : ""));
  else if (p.activity) bits.push(String(p.activity));
  if (p.city) bits.push(p.city);
  const gusti = (p.interests || []).slice(0, 3);
  if (gusti.length) bits.push(gusti.join(", ") + ((p.interests || []).length > 3 ? "…" : ""));
  if (!bits.length) bits.push("profilo essenziale");
  const meta = bits.join(" · ");
  const check = p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : "";
  // quante cose avete in comune: un invito a parlarsi, mai un voto alle persone
  const aff = p.affinita && p.affinita.testo ? `<span class="aff" title="Quello che avete in comune, calcolato dai vostri interessi">✦ ${esc(p.affinita.testo)}</span>` : "";
  return `<button class="person" data-person="${i}">
    <span class="av">${img}</span>
    <span class="pinfo"><span class="pn">${esc(p.name)}${check}</span>${status}${aff}${meta ? `<span class="pmeta">${esc(meta)}</span>` : ""}</span>
  </button>`;
}

// se sto scrivendo dentro il pannello, ridisegnarlo mi cancellerebbe il testo:
// aspetto che esca dal campo (il prossimo giro, 12 secondi, lo aggiorna comunque)
function stoScrivendoDentro(sel) {
  const el = document.activeElement;
  if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "")) return false;
  const box = $(sel);
  return Boolean(box && box.contains(el));
}

function renderDetail(d) {
  if (stoScrivendoDentro("#detailBody")) return;
  const ev = d.event;
  const closed = ev.signupUntil && ev.signupUntil < Date.now();
  const full = ev.joined >= ev.capacity;
  const left = ev.capacity - ev.joined;
  const isSaved = savedIds.includes(ev.id);
  const when = quandoTesto(ev);
  const close = ev.signupUntil ? until(ev.signupUntil) : null;
  const going = (d.people || []).filter((p) => p.status !== "pending");
  const waiting = (d.people || []).filter((p) => p.status === "pending");
  // senza registrazione i nomi e le facce restano coperti
  const locked = Boolean(d.locked);

  let actions = "";
  if (d.owner) {
    actions = `<button class="btn primary wide" id="editBtn">${esc(t("detail.edit"))}</button>
      ${ev.inviteCode ? `<button class="btn ghost wide" id="inviteBtn">${esc(t("invite.share"))}</button>` : ""}
      <div class="det-actions">
      <button class="btn ghost" id="delBtn">${esc(t("detail.delete"))}</button>
      <button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
    // chi amministra l'app ma non ha creato questo evento partecipa come chiunque altro
    if (!d.organizer) {
      if (d.imIn) {
        actions += `<button class="btn ghost wide" id="leaveBtn">${esc(t("detail.cancel"))}</button>`;
      } else if (d.imPending) {
        actions += `<div class="notice">${esc(t("detail.pending"))}</div>
          <button class="btn ghost wide" id="leaveBtn">${esc(t("detail.cancel"))}</button>`;
      } else if (closed) {
        actions += `<div class="notice">${esc(t("detail.closedMsg"))}</div>`;
      } else if (full) {
        actions += `<div class="notice">${esc(t("detail.full"))}</div>`;
      } else if (ev.access === "invite" && !d.inviteOk && !inviteFromUrl) {
        actions += `<div class="notice">${esc(t("invite.onlyInvited"))}</div>`;
      } else {
        actions += `${ev.approval ? `<label class="field" style="margin-top:16px"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>` : ""}
          <button class="btn primary wide" id="joinBtn">${esc(ev.approval ? t("detail.join") : t("detail.take"))}</button>`;
      }
    }
  } else if (d.imIn) {
    actions = `<div class="det-actions">
      <button class="btn ghost" id="leaveBtn">${esc(t("detail.cancel"))}</button>
      <button class="btn primary" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (d.imPending) {
    actions = `<div class="notice">${esc(t("detail.pending"))}</div>
      <div class="det-actions"><button class="btn ghost" id="leaveBtn">${esc(t("detail.cancel"))}</button>
      <button class="btn primary" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (closed) {
    actions = `<div class="notice">${esc(t("detail.closedMsg"))}</div>
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (full) {
    actions = `<div class="notice">${esc(t("detail.full"))}</div>
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else if (ev.access === "invite" && !d.inviteOk && !inviteFromUrl) {
    // evento privato e nessun invito in mano: si può chiedere di entrare
    actions = `<div class="notice">${esc(t("invite.onlyInvited"))}</div>
      ${person ? `<p class="hint">${esc(t("invite.askHint"))}</p>
      <label class="field"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>
      <button class="btn primary wide" id="askBtn">${esc(t("invite.ask"))}</button>` : ""}
      <div class="det-actions"><button class="btn ghost" id="shareBtn">${esc(t("detail.share"))}</button></div>`;
  } else {
    const accessNote = ev.access && ev.access !== "open" ? `<p class="hint access-note">${esc(t("access." + ev.access))}</p>` : "";
    actions = `${accessNote}${ev.approval ? `<label class="field" style="margin-top:16px"><textarea id="joinNote" rows="2" maxlength="200" placeholder="${esc(t("detail.note"))}"></textarea></label>` : ""}
      <div class="det-actions">
        <button class="btn primary" id="joinBtn">${esc(ev.approval ? t("detail.join") : t("detail.take"))}</button>
        <button class="iconbtn" id="shareBtn" aria-label="Condividi">↗</button>
        <button class="btn ghost fav-inline" id="saveBtn" type="button">${heartIcon(isSaved)}<span>${esc(isSaved ? "Salvato" : "Salva")}</span></button>
      </div>`;
  }

  // le foto della community taggate con questo evento: se l'evento non ha foto
  // sono loro a prenderne il posto, le più care prima
  const com = locked ? [] : Array.isArray(d.community) ? d.community : [];
  const comN = Number(d.communityN || com.length) || 0;
  const fotoEvento = ev.photos && ev.photos.length ? ev.photos : com.map((c) => c.photo).filter(Boolean);
  const daCommunity = fotoEvento !== ev.photos && fotoEvento.length > 0;
  // le foto dell'evento: si scorrono col dito
  const fotoBlocco = fotoEvento.length
    ? `<div class="det-photos${daCommunity ? " det-photos-tag" : ""}">${fotoEvento
        .map((u) => `<img src="${esc(u)}" alt="${esc(t("detail.photos"))}" loading="lazy" decoding="async">`)
        .join("")}</div>`
    : "";
  const possoTag = Boolean(d.imIn || d.owner || d.organizer) && !locked;
  const communityBlocco = (com.length || possoTag) && !locked
    ? `<div class="evcom">
        <div class="evcom-top"><span class="evcom-tag">#${esc(ev.title)}</span>${comN ? `<span class="evcom-n">${esc(t("com.n", { n: comN }))}</span>` : ""}</div>
        ${!daCommunity && com.length ? `<div class="evcom-grid">${com.map((c) => `<img class="evcom-ph" src="${esc(c.photo)}" alt="${esc(c.caption || c.name || ev.title)}" loading="lazy" decoding="async">`).join("")}</div>` : ""}
        ${possoTag ? `<button class="evcom-add" id="comAdd" type="button"><span aria-hidden="true">+</span>${esc(t("com.add"))}</button>` : ""}
        ${com.length ? "" : `<p class="evcom-sub">${esc(t("com.none"))}</p>`}
      </div>`
    : "";
  const chatBar = (d.imIn || d.owner)
    ? `<button class="chatbar" id="chatBtn"><span><b>${esc(t("detail.chat"))}</b><br><span>${esc(t("chat.members", { n: going.length }))}</span></span><span>${unread[ev.id] ? `<span class="unread">${unread[ev.id] > 9 ? "9+" : unread[ev.id]}</span>` : ""}›</span></button>`
    : `<button class="chatbar chatbar-lock" id="chatLocked" type="button"><span><b>Partecipa all'evento</b><br><span>La chat si apre dopo l'iscrizione</span></span><span>›</span></button>`;

  const requests = waiting.length
    ? `<p class="sec">${esc(t("detail.requests"))} · ${waiting.length}</p>` + waiting.map((p, i) => {
        const idx = (d.people || []).indexOf(p);
        // il badge dice se la persona ha verificato l'email
        return `<div class="req"><div class="vhead" style="margin:0"><b>${esc(p.name)}</b><span class="badge ${p.photo ? "ok" : "todo"}">${esc(p.photo ? t("prof.withPhoto") : t("prof.noPhoto"))}</span></div>
          ${p.message ? `<p class="rmsg">“${esc(p.message)}”</p>` : ""}
          <div class="req-actions"><button class="btn ghost sm" data-decide="decline" data-target="${esc(p.device || "")}">${esc(t("detail.decline"))}</button>
          ${p.photo
            ? `<button class="btn primary sm" data-decide="accept" data-target="${esc(p.device || "")}">${esc(t("detail.accept"))}</button>`
            : `<span class="tiny" style="opacity:.7;align-self:center">Senza foto non può entrare: può solo essere rifiutata.</span>`}</div>
          <button class="tiny" data-person="${idx}">${esc(t("prof.title"))} ›</button></div>`;
      }).join("")
    : "";

  $("#detailBody").innerHTML = `
    <button class="x" data-close type="button" aria-label="Chiudi">×</button>
    <div class="det-tags"><span class="tag">${esc(catName(ev.category))}</span><span class="when">${esc(when)}</span></div>
    <h2 class="det-title">${esc(ev.title)}</h2>
    ${ev.short ? `<p class="det-short">${esc(ev.short)}</p>` : ""}
    ${(ev.online || prezzoTesto(ev.price)) ? `<div class="det-meta">${ev.online ? `<span class="pill online-p">💻 Evento online</span>` : ""}${prezzoTesto(ev.price) ? `<span class="pill price-p">${esc(prezzoTesto(ev.price))}</span>` : ""}</div>` : ""}
    ${(ev.vibe || ev.comfort) ? `        <div class="vibe-row">${ev.vibe ? `<span class="vibe ${esc(ev.vibe)}">${EV_VIBE[ev.vibe] || esc(ev.vibe)}</span>` : ""}${ev.comfort ? `<span class="vibe ${esc(ev.comfort)}">${EV_COMFORT[ev.comfort] || esc(ev.comfort)}</span>` : ""}</div>` : ""}
    ${ev.comfort ? `<p class="hint vibe-why">${esc(COMFORT_WHY[ev.comfort] || "")}</p>` : ""}
    ${fotoBlocco}
    ${communityBlocco}
    <p class="det-sub">${ev.online ? `<b>💻 Online</b> · link visibile ai partecipanti` : esc(luogoDi(ev))} · <details class="det-q inline"><summary>${esc(t("detail.capacity", { joined: ev.joined, cap: ev.capacity }))}</summary><p class="hint">I posti sono ${esc(String(ev.capacity))} in tutto e ne restano ${esc(String(Math.max(0, ev.capacity - ev.joined)))}. Chi organizza può decidere chi entra.</p></details></p>
    ${ageLabel(ev) ? `<details class="det-q"><summary class="det-age">◗ ${esc(ageLabel(ev))}</summary><p class="hint">${esc(ageWhy(ev))}</p></details>` : ""}
    ${ev.activity ? `<p class="hint">${esc(ev.activity)}</p>` : ""}
    ${ev.online
      ? `<p class="hint online-hint">Stai a casa: il link per entrare lo ricevi qui dopo l'iscrizione.</p>`
      : ev.placeHidden
        ? `<p class="hint">L'indirizzo è nascosto perché l'evento è privato: non ci sono indicazioni da aprire. Il posto lo ricevi da chi organizza, insieme all'invito.</p>`
        : `<button class="btn primary det-go" id="dirTop" type="button">📍 ${esc(t("dir.big"))}</button>`}
    ${close ? `<details class="det-q"><summary class="deadline">◗ ${esc(t("card.closing", { when: close }))}</summary><p class="hint">Le iscrizioni chiudono ${esc(close)} prima dell'inizio: dopo non si entra più. Puoi comunque chiedere a chi organizza.</p></details>` : ""}
    ${d.organizer ? `<p class="hint">${esc(t("detail.owner"))}</p>` : ""}
    ${ev.description ? `<p class="sec">${esc(t("detail.about"))}</p><p class="about">${esc(ev.description)}</p>` : ""}
    ${actions}
    ${chatBar}
    ${!locked && d.organizzatore ? `<p class="sec">${esc(t("detail.organizer"))}</p><div class="people">${personRow(d.organizzatore, -1)}</div>` : ""}
    <p class="sec">${esc(t("detail.people"))} · ${ev.joined}/${ev.capacity}</p>
    ${locked
      ? `<div class="locked">
          <div class="lk-row">${Array.from({ length: Math.max(3, Math.min(ev.joined || 3, 6)) }).map(() => `<span class="lk-av"></span>`).join("")}</div>
          <p class="lk-t">${esc(t("lock.title"))}</p>
          <p class="muted">${esc(t(ev.joined === 1 ? "lock.sub1" : "lock.sub", { n: ev.joined }))}</p>
          <button class="btn primary wide" id="unlockBtn" type="button">${esc(t("lock.btn"))}</button>
        </div>`
      : `<div class="people">${going.length ? going.map((p) => personRow(p, (d.people || []).indexOf(p))).join("") : `<p class="muted">${esc(t("detail.peopleEmpty"))}</p>`}</div>
        ${requests}`}
    ${actions.includes('id="saveBtn"') ? "" : ""}
    `;

  $("#detailBody").style.paddingTop = "4px";

  const shareBtn = $("#shareBtn");
  if (shareBtn) shareBtn.onclick = () => shareEvent(ev);
  const invBtn = $("#inviteBtn");
  if (invBtn) invBtn.onclick = () => copyInvite(ev);
  const joinBtn = $("#joinBtn");
  if (joinBtn) joinBtn.onclick = () => joinActive();
  const askBtn = $("#askBtn");
  if (askBtn) askBtn.onclick = () => joinActive(true);
  const nota = $("#joinNote");
  if (nota) {
    if (bozzaNota) nota.value = bozzaNota;
    nota.addEventListener("input", () => { bozzaNota = nota.value; });
  }
  const leaveBtn = $("#leaveBtn");
  if (leaveBtn) leaveBtn.onclick = leaveActive;
  const delBtn = $("#delBtn");
  if (delBtn) delBtn.onclick = deleteActive;
  const editBtn = $("#editBtn");
  if (editBtn) editBtn.onclick = () => openEdit(ev);
  const chatBtn = $("#chatBtn");
  if (chatBtn) chatBtn.onclick = () => openChat(ev.id, ev.title);
  const chatLock = $("#chatLocked");
  if (chatLock) chatLock.onclick = () => {
    const j = $("#joinBtn") || $("#askBtn");
    if (j) {
      j.scrollIntoView({ behavior: "smooth", block: "center" });
      j.classList.add("pulse-once");
      setTimeout(() => j.classList.remove("pulse-once"), 1600);
      toast("Tocca «Partecipo»: la chat si apre subito dopo.");
    } else {
      toast(t("detail.chatLocked"));
    }
  };
  const unlockB = $("#unlockBtn");
  if (unlockB) unlockB.onclick = () => { hide("detail"); openRegister(); };
  const dirB = $("#dirBtn");
  if (dirB) dirB.onclick = () => openDirections(ev);
  const dirTop = $("#dirTop");
  if (dirTop) dirTop.onclick = () => openDirections(ev);
  const comAdd = $("#comAdd");
  if (comAdd) comAdd.onclick = () => openPostTag(ev.id, ev.title);
  // v708: il cuore "Salva" c'è solo per chi non è iscritto e non organizza:
  // senza questo controllo la scheda andava in errore e sembrava un evento annullato.
  const saveB = $("#saveBtn");
  if (saveB) saveB.onclick = () => {
    const had = savedIds.includes(ev.id);
    savedIds = had ? savedIds.filter((x) => x !== ev.id) : savedIds.concat(ev.id);
    save(K.saved, savedIds);
    syncSaved();
    learn(ev, had ? -2 : 3);
    paintFav();
    toast(t(had ? "fav.removed" : "fav.added"));
    renderDetail(active);
  };
  $$("[data-decide]", $("#detailBody")).forEach((b) => {
    b.onclick = () => decide(b.dataset.target, b.dataset.decide);
  });
  $$("[data-person]", $("#detailBody")).forEach((b) => {
    b.onclick = () => {
      const i = Number(b.dataset.person);
      if (i < 0) return openPerson(active.organizzatore);
      openPerson(active.people[i]);
    };
  });
}

async function joinActive(richiesta = false) {
  if (!person) { hide("detail"); openRegister(); return; }
  if (!possoFareEventi()) return;
  const lo = Number(active.event.ageMin) || 0, hi = Number(active.event.ageMax) || 0;
  const age = Number(person.age) || 0;
  if (age && (lo || hi) && ((lo && age < lo) || (hi && age > hi))) {
    toastErr(t("age.blocked", { who: ageWho(active.event), age }));
    return;
  }
  const note = $("#joinNote")?.value.trim() || "";
  const btn = $("#joinBtn");
  if (btn) { btn.disabled = true; setBtnText(btn, t("common.sending")); }
  try {
    const r = await api(`/events/${active.event.id}/join`, {
      method: "POST",
      body: JSON.stringify({ name: person.firstName, device, message: note, invite: inviteFromUrl || "", request: richiesta ? true : undefined }),
    });
    sendView("iscrizione");
    learn(active.event, 4);
    peek("iscrizione", (active && active.event ? active.event.title : "") + (r.status === "pending" ? " (in attesa)" : ""));
    toast(r.status === "pending" ? t("detail.pending") : t("toast.joined"));
    bozzaNota = "";
    await openDetail(active.event.id);
    loadEvents(true);
  } catch (err) {
    if (err.data?.needRegister) { hide("detail"); openRegister(); return; }
    if (err.data?.needPhoto) {
      hide("detail");
      avvisoLungo("Prima la foto profilo", err.data.error, { label: "Carica la foto", run: () => openProfile() });
      return;
    }
    if (err.data?.needVerify) {
      hide("detail");
      avvisoLungo("Manca la verifica del viso", err.data.error, { label: "Fai la verifica", run: () => openVerify() });
      return;
    }
    toastErr(err.data?.error || t("toast.error"));
    if (btn) { btn.disabled = false; setBtnText(btn, t("detail.take")); }
  }
}

async function leaveActive() {
  try {
    await api(`/events/${active.event.id}/leave`, { method: "POST", body: JSON.stringify({ device }) });
    peek("ritirato", active.event?.title || "");
    toast(t("toast.left"));
    await openDetail(active.event.id);
    loadEvents(true);
  } catch { toast(t("toast.error")); }
}

async function decide(target, action) {
  try {
    await api(`/events/${active.event.id}/decide`, { method: "POST", body: JSON.stringify({ device, target, action }) });
    await openDetail(active.event.id);
    loadEvents(true);
  } catch { toast(t("toast.error")); }
}

// annullare un evento: il motivo e' obbligatorio e arriva a tutti gli iscritti
let cancellaId = "";
function deleteActive() {
  if (!active || !active.event) return;
  cancellaId = active.event.id;
  const why = $("#delWhy"), err = $("#delErr");
  if (why) why.value = "";
  if (err) err.hidden = true;
  show("delEvent");
  setTimeout(() => { try { why.focus(); } catch {} }, 120);
}

async function confermaAnnulla() {
  const why = $("#delWhy"), err = $("#delErr"), ok = $("#delOk");
  const motivo = String(why?.value || "").replace(/\s+/g, " ").trim();
  if (motivo.length < 5) {
    if (err) { err.textContent = "Scrivi perché lo annulli (almeno 5 caratteri): lo leggono tutti gli iscritti."; err.hidden = false; }
    return;
  }
  try {
    if (ok) { ok.disabled = true; ok.textContent = "Annullo…"; }
    await api(`/events/${encodeURIComponent(cancellaId)}`, { method: "DELETE", body: JSON.stringify({ device, motivo }) });
    toast(t("toast.deleted"));
    hide("delEvent");
    hide("detail");
    loadEvents(true);
  } catch {
    toast(t("toast.error"));
  } finally {
    if (ok) { ok.disabled = false; ok.textContent = "Annulla l'evento e avvisa tutti"; }
  }
}

async function shareEvent(ev) {
  peek("condivisione", ev?.title || "");
  const code = ev.mine && ev.inviteCode ? ev.inviteCode : "";
  const url = location.origin + "/?e=" + ev.id + (code ? "&invite=" + code : "");
  const text = `${ev.title} · ${fmtWhen(prossimaVolta(ev))}${ev.place ? " · " + ev.place : ""}`;
  apriCondivisione(text, ev.title, url);
}

// il link da mandare a chi vuoi far entrare
async function copyInvite(ev) {
  const url = location.origin + "/?e=" + ev.id + (ev.inviteCode ? "&invite=" + ev.inviteCode : "");
  peek("invito_copiato", ev?.title || "");
  try {
    await navigator.clipboard.writeText(url);
    toast(t("invite.copied"));
  } catch {
    toast(t("toast.noShare"));
  }
}

