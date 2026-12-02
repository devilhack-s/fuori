/* ---------- community ---------- */

function normalizePost(p) {
  return {
    id: String(p.id || ""),
    name: p.name || "FUORI",
    caption: p.caption || "",
    photo: p.photo || "",
    createdAt: Number(p.createdAt || 0),
    verified: Boolean(p.verified),
    mine: Boolean(p.mine),
    likes: Number(p.likes || 0),
    comments: Number(p.comments || 0),
    liked: Boolean(p.liked),
    eventId: String(p.eventId || ""),
    eventTitle: String(p.eventTitle || ""),
  };
}

let feedCaricati = 0;
let feedInCorso = null;

async function loadFeed(more, silenzioso) {
  // la Community si apre già piena: se ho appena letto (anche zero post) non richiedo
  if (!more && feedCaricati && Date.now() - feedCaricati < 60000) return renderFeed();
  if (feedBusy) return feedInCorso;
  feedBusy = true;
  const btn = $("#feedMore");
  if (btn) btn.disabled = true;
  feedInCorso = (async () => {
    try {
      const q = new URLSearchParams({ device });
      if (meEmail()) q.set("email", meEmail());
      if (more && feedNext) q.set("before", String(feedNext));
      const r = await api("/feed?" + q.toString());
      const list = (r.posts || []).map(normalizePost);
      feedPosts = more ? feedPosts.concat(list) : list;
      feedNext = r.next || null;
      feedCaricati = Date.now();
      renderFeed();
    } catch (e) {
      if (!silenzioso) toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
    } finally {
      feedBusy = false;
      feedInCorso = null;
      if (btn) btn.disabled = false;
    }
  })();
  return feedInCorso;
}

// quando correggo il testo di un post (mio o di chiunque, se sono il padrone)
let postEditing = "";

function renderFeed() {
  const box = $("#feedList");
  const empty = $("#feedEmpty");
  const more = $("#feedMore");
  if (!box) return;
  if (!feedPosts.length) {
    box.innerHTML = "";
    if (empty) empty.hidden = false;
    if (more) more.hidden = true;
    return;
  }
  if (empty) empty.hidden = true;
  if (more) more.hidden = !feedNext;
  box.innerHTML = feedPosts
    .map(
      (p) => `
    <article class="fcard" data-post="${esc(p.id)}">
      <div class="fcard-top">
        <span class="favatar">${esc(initials(p.name))}</span>
        <div>
          <p class="fname">${esc(p.name)}${p.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : ""}</p>
          <p class="ftime">${esc(agoTime(p.createdAt))}</p>
        </div>
      </div>
      ${p.eventTitle ? `<p class="ftag"><span aria-hidden="true">#</span>${esc(p.eventTitle)}</p>` : ""}
      ${p.photo ? `<img class="fphoto" src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">` : ""}
      ${postEditing === p.id
        ? `<div class="fedit"><textarea id="feditBox" rows="3" maxlength="400">${esc(p.caption || "")}</textarea>
             <div class="det-actions"><button class="btn primary sm" data-act="save" type="button">${esc(t("feed.save"))}</button>
             <button class="btn ghost sm" data-act="cancel" type="button">Annulla</button></div></div>`
        : (p.caption ? `<p class="fcap">${esc(p.caption)}</p>` : "")}
      <div class="facts">
        <button class="fact like${p.liked ? " liked" : ""}" data-act="like" type="button" aria-label="${esc(t("feed.like"))}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          <span>${p.likes}</span>
        </button>
        <button class="fact" data-act="comments" type="button">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8.4 8.4 0 0 1-8.5 8.3 9 9 0 0 1-3.3-.6L4 21l1.4-4.2A8 8 0 0 1 4 12a8.4 8.4 0 0 1 8.5-8.3A8.4 8.4 0 0 1 21 12Z"/></svg>
          <span>${p.comments}</span>
        </button>
        ${p.mine || p.padrone ? `<button class="fact del" data-act="delete" type="button">${esc(t("feed.delete"))}</button>` : ""}
        ${p.padrone ? `<button class="fact" data-act="edit" type="button">${esc(t("feed.edit"))}</button>` : ""}
      </div>
    </article>`
    )
    .join("");
}

async function toggleLikePost(id) {
  const p = feedPosts.find((x) => x.id === id);
  if (!p) return;
  try {
    const r = await api("/post/like", {
      method: "POST",
      body: JSON.stringify({ id, device, email: meEmail() }),
    });
    p.liked = Boolean(r.liked);
    p.likes = Number(r.likes || 0);
    renderFeed();
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function salvaPostCorretto(id) {
  const box = $("#feditBox");
  const caption = box ? box.value.trim() : "";
  try {
    await api("/post/edit", {
      method: "POST",
      body: JSON.stringify({ id, caption, device, email: meEmail() }),
    });
    const p = feedPosts.find((x) => x.id === id);
    if (p) p.caption = caption;
    postEditing = "";
    renderFeed();
    toast(t("prof.saved"));
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function deleteMyPost(id) {
  if (!meEmail()) return;
  try {
    await api(
      "/post?id=" + encodeURIComponent(id) + "&email=" + encodeURIComponent(meEmail()) +
        "&device=" + encodeURIComponent(device),
      { method: "DELETE" }
    );
    feedPosts = feedPosts.filter((p) => p.id !== id);
    if (postEditing === id) postEditing = "";
    renderFeed();
    toast(t("feed.deleted"));
  } catch (e) {
    toastErr(e && e.data && e.data.error ? e.data.error : t("toast.error"));
  }
}

async function loadComments() {
  const box = $("#cmList");
  if (!box || !cmPostId) return;
  try {
    const r = await api("/post/comments?id=" + encodeURIComponent(cmPostId));
    const list = r.comments || [];
    box.innerHTML = list.length
      ? list
          .map(
            (c) =>
              `<p class="cm-item"><span class="cm-who">${esc(c.name)}${c.verified ? " ✓" : ""}</span>${esc(c.text)}</p>`
          )
          .join("")
      : `<p class="muted">${esc(t("cm.none"))}</p>`;
    box.scrollTop = box.scrollHeight;
  } catch {
    box.innerHTML = `<p class="muted">${esc(t("toast.error"))}</p>`;
  }
}

function openComments(id) {
  cmPostId = id;
  const err = $("#cmError");
  if (err) err.hidden = true;
  const box = $("#cmList");
  if (box) box.innerHTML = `<p class="muted">${esc(t("cm.loading"))}</p>`;
  show("pcomments");
  loadComments();
}

async function sendComment(e) {
  if (e) e.preventDefault();
  const input = $("#cmText");
  const err = $("#cmError");
  const text = String((input && input.value) || "").trim();
  if (!text) return;
  if (!meEmail()) {
    toastErr(t("feed.needLogin"));
    return;
  }
  try {
    await api("/post/comments", {
      method: "POST",
      body: JSON.stringify({ id: cmPostId, email: meEmail(), text, device }),
    });
    if (input) input.value = "";
    if (err) err.hidden = true;
    const p = feedPosts.find((x) => x.id === cmPostId);
    if (p) p.comments += 1;
    renderFeed();
    await loadComments();
  } catch (e2) {
    if (err) {
      err.textContent = (e2 && e2.data && e2.data.error) || t("toast.error");
      err.hidden = false;
    }
  }
}

let photoTarget = "post";
function apriSceltaFoto(target) {
  photoTarget = target === "event" ? "event" : target === "past" ? "past" : "post";
  show("photoSheet");
}
function scegliOrigineFoto(daFotocamera) {
  const evento = photoTarget === "event";
  const ricordo = photoTarget === "past";
  const inp = ricordo
    ? (daFotocamera ? $("#pastPhotoCamInput") : $("#pastPhotoInput"))
    : evento
      ? (daFotocamera ? $("#evPhotoCamInput") : $("#evPhotoInput"))
      : (daFotocamera ? $("#postCamInput") : $("#postInput"));
  hide("photoSheet");
  if (inp) setTimeout(() => inp.click(), 90);
}

// pubblicare una foto già agganciata a un evento: il tag si sceglie da sé
let postPreset = null;
function openPostTag(eventId, eventTitle) {
  postPreset = eventId ? { id: String(eventId), title: String(eventTitle || "") } : null;
  openPost();
}

function openPost() {
  if (!meEmail()) {
    openRegister();
    return;
  }
  postData = "";
  $("#postPick")?.classList.remove("has-photo");
  const img = $("#postPreview");
  if (img) {
    img.hidden = true;
    img.removeAttribute("src");
  }
  const cap = $("#postCaption");
  if (cap) cap.value = "";
  const err = $("#postError");
  if (err) err.hidden = true;
  const sel = $("#postEvent");
  if (sel) sel.value = "";
  show("post");
  fillPostEvents();
}

// gli eventi a cui ho partecipato: sono gli unici che posso raccontare
async function fillPostEvents() {
  const wrap = $("#postEventWrap"), sel = $("#postEvent");
  if (!wrap || !sel) return;
  sel.innerHTML = `<option value="">${esc(t("post.eventNone"))}</option>`;
  wrap.hidden = true;
  try {
    const r = await api("/my-events?device=" + encodeURIComponent(device));
    const list = (r.events || []).filter((e) => e && e.title);
    // l'evento da cui sono partito c'è anche se non è tra i miei (un ricordo, per esempio)
    if (postPreset && postPreset.id && !list.some((e) => String(e.id) === postPreset.id)) {
      list.unshift({ id: postPreset.id, title: postPreset.title || t("post.eventLabel") });
    }
    if (!list.length) return;
    sel.innerHTML += list
      .map((e) => `<option value="${esc(e.id)}">${esc(String(e.title).slice(0, 70))}</option>`)
      .join("");
    if (postPreset && postPreset.id) sel.value = postPreset.id;
    wrap.hidden = false;
  } catch {}
}

async function pickPostPhoto(file) {
  const img = $("#postPreview");
  const err = $("#postError");
  try {
    postData = await shrink(file, 1200, 0.86);
    if (img) {
      img.src = postData;
      img.hidden = false;
      $("#postPick")?.classList.add("has-photo");
    }
    if (err) err.hidden = true;
  } catch {
    if (img) img.hidden = true;
  }
}

async function sendPost() {
  const btn = $("#postSend");
  const err = $("#postError");
  if (!meEmail()) {
    hide("post");
    openRegister();
    return;
  }
  if (!postData) {
    if (err) {
      err.textContent = t("post.needPhoto");
      err.hidden = false;
    }
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = t("post.sending");
  }
  try {
    await api("/post", {
      method: "POST",
      body: JSON.stringify({
        email: meEmail(),
        data: postData,
        caption: ($("#postCaption") && $("#postCaption").value) || "",
        eventId: ($("#postEvent") && $("#postEvent").value) || "",
        device,
      }),
    });
    hide("post");
    postData = "";
    postPreset = null;
    feedNext = null;
    feedCaricati = 0;
    await loadFeed(false);
    setView("feed", false);
    toast(t("post.done"));
  } catch (e) {
    if (err) {
      err.textContent = (e && e.data && e.data.error) || t("toast.error");
      err.hidden = false;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = t("post.send");
    }
  }
}

function wireNav() {
  paintNav();
  document.querySelectorAll(".tab[data-view]").forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.view;
      if (v === "profile") {
        openProfile();
        return;
      }
      setView(v, true);
    };
  });
  const nb = $("#newPostBtn");
  if (nb) nb.onclick = openPost;
  const fm = $("#feedMore");
  if (fm) fm.onclick = () => loadFeed(true);
  const galInput = $("#postInput"), camInput = $("#postCamInput");
  for (const inp of [galInput, camInput]) {
    if (!inp) continue;
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      inp.value = "";
      if (f) pickPostPhoto(f);
    };
  }
  const pwaBtn = $("#installPwa"), apkBtn = $("#installApk");
  if (pwaBtn) {
    pwaBtn.onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const res = await deferredPrompt.userChoice;
        if (res.outcome === "accepted") toast(t("install.done"));
        deferredPrompt = null;
        hide("install");
        return;
      }
      if (pwaBtn.dataset.modo === "copia") { copiaLink(); return; }
      // se Chrome non ci dà il permesso di installare da qui, mostro i passi (sempre utili)
      const how = $("#installHow");
      if (how) how.innerHTML = passiInstall();
    };
  }
  if (apkBtn) apkBtn.onclick = () => downloadApk();
  const pushRetry = $("#pushHelpRetry");
  if (pushRetry) pushRetry.onclick = () => riprovaPush();

  // ferma subito la voce dell'assistente
  const aiStop = $("#aiStop");
  if (aiStop) {
    aiStop.onclick = () => {
      stopVoce();
      aiStop.hidden = true;
    };
  }

  // dentro "chi c'è": ordine e filtri
  const ordina = $("#personeOrdina");
  if (ordina) {
    ordina.onclick = (e) => {
      const b = e.target.closest("[data-o]");
      if (!b) return;
      personeOrdina = b.dataset.o;
      ordina.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      renderPeople();
    };
  }
  const filtro = $("#personeFiltro");
  if (filtro) {
    filtro.onclick = (e) => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      personeFiltro = b.dataset.f;
      filtro.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      renderPeople();
    };
  }

  const postPick = $("#postPick");
  if (postPick) postPick.onclick = () => apriSceltaFoto("post");
  const photoCam = $("#photoCam"), photoLib = $("#photoLib");
  if (photoCam) photoCam.onclick = () => scegliOrigineFoto(true);
  if (photoLib) photoLib.onclick = () => scegliOrigineFoto(false);
  const evCam = $("#evPhotoCamInput");
  if (evCam) {
    evCam.onchange = async () => {
      const f = evCam.files && evCam.files[0];
      evCam.value = "";
      if (!f) return;
      if (fotoEvento.length >= 3) return toast(t("create.photoMax"));
      await aggiungiFotoEvento(f);
    };
  }
  const pastCam = $("#pastPhotoCamInput");
  if (pastCam) {
    pastCam.onchange = async () => {
      const f = pastCam.files && pastCam.files[0];
      pastCam.value = "";
      if (!f) return;
      if (fotoRicordo.length >= 3) return toast(t("create.photoMax"));
      await aggiungiFotoRicordo(f);
    };
  }
  const ps = $("#postSend");
  if (ps) ps.onclick = sendPost;
  const cf = $("#cmForm");
  if (cf) cf.onsubmit = sendComment;
  const fl = $("#feedList");
  if (fl) {
    fl.onclick = (e) => {
      const card = e.target.closest("[data-post]");
      const act = e.target.closest("[data-act]");
      if (!card || !act) return;
      const id = card.dataset.post;
      const what = act.dataset.act;
      if (what === "like") toggleLikePost(id);
      else if (what === "comments") openComments(id);
      else if (what === "delete") deleteMyPost(id);
      else if (what === "edit") {
        postEditing = id;
        renderFeed();
        const box = $("#feditBox");
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      } else if (what === "save") salvaPostCorretto(id);
      else if (what === "cancel") { postEditing = ""; renderFeed(); }
    };
  }
  wireBack();
  // all'avvio torno dove eri: la home solo se non c'era altro
  setView(statoUI.v === "feed" ? "feed" : "home", false);
}

