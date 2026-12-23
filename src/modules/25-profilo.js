/* ---------- profilo ---------- */
function renderPhotoBad() {
  const box = $("#photoBadBox");
  if (box) box.hidden = !person?.photoBad;
}

function renderProfileBadges() {
  renderPhotoBad();
  const box = $("#profileBadges");
  if (!box) return;
  box.innerHTML =
    `<span class="badge ${person?.photo ? "ok" : "todo"}">${esc(person?.photo ? t("prof.withPhoto") : t("prof.noPhoto"))}</span>` +
    (person?.verified
      ? `<span class="badge ok">${esc(t("badge.verified"))}</span>`
      : person?.facePending
      ? `<span class="badge todo">${esc(t("verify.pending"))}</span>`
      : "") +
    // v687: il livello del club si vede anche qui
    (typeof clubBadgeHtml === "function" ? clubBadgeHtml() : "");
}

// il nome sta su un solo rigo se ci entra, anche rimpicciolendolo un po'.
// Solo i nomi molto lunghi vanno su due righe. La spunta resta allineata al primo rigo.
function fitProfileName() {
  const el = $("#profileName");
  if (!el) return;
  const txt = el.querySelector(".pn-text");
  if (!txt || !el.offsetParent) return;
  el.classList.remove("oneline", "wrap2");
  el.style.fontSize = "20px";
  const lineCount = () => {
    const rects = [...txt.getClientRects()].filter((r) => r.width > 1);
    return new Set(rects.map((r) => Math.round(r.top))).size || 1;
  };
  // prima prova: tutto su un rigo
  el.classList.add("oneline");
  let size = 20;
  while (size > 14 && el.scrollWidth > el.clientWidth + 1) {
    size -= 0.5;
    el.style.fontSize = size + "px";
  }
  if (el.scrollWidth <= el.clientWidth + 1) return;
  // nome molto lungo: fino a due righe
  el.classList.remove("oneline");
  el.classList.add("wrap2");
  size = 17;
  el.style.fontSize = size + "px";
  while ((lineCount() > 2 || el.scrollWidth > el.clientWidth + 1) && size > 11) {
    size -= 0.5;
    el.style.fontSize = size + "px";
  }
}

function openProfile() {
  if (!person) { openRegister(); return; }
  const set = (sel, v) => { const el = $(sel); if (el) el.value = v || ""; };
  const nomeCompleto = [person.firstName, person.lastName].filter(Boolean).join(" ") || t("prof.title");
  const paroleNome = nomeCompleto.split(/\s+/).filter(Boolean);
  const ultimaParola = paroleNome.pop() || "";
  const primeParole = paroleNome.map(esc).join(" ");
  const spuntaBlu = person.verified ? '<span class="vcheck" title="Utente verificato">✓</span>' : "";
  $("#profileName").innerHTML =
    `<span class="pn-text">${primeParole ? primeParole + " " : ""}<span class="pn-last">${esc(ultimaParola)}</span></span>${spuntaBlu}`;
  set("#profileBio", person.bio);
  set("#profileLooking", person.lookingFor);
  set("#profileDone", person.done);
  set("#profileAge", person.age);
  $("#profileSex").value = person.sex || "n";
  const pz = $("#profileZodiac"); if (pz) pz.value = person.zodiac || "";
  // v709: la scheda più ricca, come in un profilo vero
  set("#profileJob", person.job);
  set("#profileEducation", person.education);
  set("#profileHometown", person.hometown);
  set("#profileHeight", person.height ? String(person.height) : "");
  set("#profileSport", person.sport);
  set("#profileSchool", person.school);
  set("#profileAlcohol", person.alcohol);
  set("#profileSmoking", person.smoking);
  set("#profileChildren", person.children);
  set("#profileFamily", person.family);
  set("#profilePolitics", person.politics);
  set("#profileReligion", person.religion);
  const img = $("#profilePhoto");
  if (person.photo) { img.src = person.photo; img.style.display = "block"; } else { img.removeAttribute("src"); img.style.display = "none"; }
  photoEditIdx = -1;
  pfSavingPhoto = false;
  window.__pfPhotoNoClick = false;
  renderProfilePhotos();
  renderProfileBadges();
  if (typeof paintProfileScelte === "function") paintProfileScelte();
  else if (typeof paintProfileHobby === "function") paintProfileHobby();
  caricaMioProfilo();
  if (typeof clubLoad === "function") clubLoad();
  show("profile");
  // il pannello deve essere visibile per misurare il nome
  requestAnimationFrame(() => fitProfileName());
  ricordaPannello("profile");
}

async function saveProfile() {
  if (!person) return;
  const body = {
    email: person.email,
    bio: $("#profileBio").value.trim(),
    lookingFor: $("#profileLooking").value.trim(),
    done: $("#profileDone").value.trim(),
    age: Number($("#profileAge").value) || null,
    sex: $("#profileSex").value,
    zodiac: ($("#profileZodiac") && $("#profileZodiac").value) || "",
    job: ($("#profileJob") && $("#profileJob").value.trim()) || "",
    education: ($("#profileEducation") && $("#profileEducation").value.trim()) || "",
    hometown: ($("#profileHometown") && $("#profileHometown").value.trim()) || "",
    height: Number($("#profileHeight") && $("#profileHeight").value) || null,
    sport: ($("#profileSport") && $("#profileSport").value) || "",
    school: ($("#profileSchool") && $("#profileSchool").value) || "",
    alcohol: ($("#profileAlcohol") && $("#profileAlcohol").value) || "",
    smoking: ($("#profileSmoking") && $("#profileSmoking").value) || "",
    children: ($("#profileChildren") && $("#profileChildren").value) || "",
    family: ($("#profileFamily") && $("#profileFamily").value) || "",
    politics: ($("#profilePolitics") && $("#profilePolitics").value) || "",
    religion: ($("#profileReligion") && $("#profileReligion").value) || "",
    device,
  };
  try {
    await api("/profile", { method: "POST", body: JSON.stringify(body) });
    person = { ...person, ...body };
    save(K.person, person);
    toast(t("prof.saved"));
    hide("profile");
    if (active) openDetail(active.event.id);
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
  }
}

let cropState = null;
let cropReturn = "profile";
let photoAskPer = "main";

// il pannello per la foto: principale (viso) oppure una delle altre del profilo
function openPhotoAsk(target) {
  photoAskPer = target === "extra" ? "extra" : "main";
  const h = $("#photoAskTitle"), p = $("#photoAskSub");
  const extra = photoAskPer === "extra";
  if (h) h.textContent = extra || !person?.photo ? "Aggiungi una foto" : "Cambia la foto";
  if (p) p.textContent = extra
    ? "Scegli come aggiungere la nuova foto al profilo."
    : "Scegli come prendere la nuova foto del viso.";
  show("photoAsk");
}

function openPhotoAlbum() {
  if (!person) return;
  photoEditIdx = -1;
  pfSavingPhoto = false;
  window.__pfPhotoNoClick = false;
  albumIndex = 0;
  renderProfilePhotos();
  show("photoAlbum");
  requestAnimationFrame(() => {
    centraFotoAlbum(0);
    aggiornaPagerAlbum();
  });
}

let photoEditIdx = -1;
let albumIndex = 0;
let pfDragDa = -1;
let pfDragSu = -1;
let pfLongTimer = null;
let pfLongFired = false;
let pfSavingPhoto = false;
let pfPressX = 0;
let pfPressY = 0;

// tutte le foto del profilo: prima la principale, poi le altre
function profilePhotoList() {
  const out = [];
  if (person?.photo) out.push(person.photo);
  for (const u of person?.photos || []) if (u && !out.includes(u)) out.push(u);
  return out;
}

// applica la risposta del server: foto principale, elenco e ordine
function applyProfilePhotos(result) {
  if (!person || !result) return;
  if (Object.prototype.hasOwnProperty.call(result, "photo")) person.photo = result.photo || "";
  if (Array.isArray(result.photos)) {
    const viste = new Set();
    person.photos = result.photos
      .filter((u) => u && u !== person.photo && !viste.has(u) && (viste.add(u), true))
      .slice(0, 8);
  }
  save(K.person, person);
  const img = $("#profilePhoto");
  if (img) {
    if (person.photo) { img.src = person.photo; img.style.display = "block"; }
    else { img.removeAttribute("src"); img.style.display = "none"; }
  }
  renderProfileBadges();
  renderProfilePhotos();
  if (typeof syncMe === "function") { try { syncMe(); } catch {} }
}

function aggiornaPagerAlbum() {
  const pager = $("#profileAlbumPager"), dots = $("#profileAlbumDots"), pos = $("#profileAlbumPos");
  if (!pager || !dots || !pos) return;
  const lista = profilePhotoList();
  const n = lista.length;
  pager.hidden = n === 0 || photoEditIdx >= 0;
  if (pager.hidden) return;
  const suAggiungi = albumIndex >= n;
  dots.hidden = n < 2;
  dots.innerHTML = lista.map((_, i) => `<i${!suAggiungi && i === Math.min(albumIndex, n - 1) ? ' class="on"' : ""}></i>`).join("");
  pos.textContent = suAggiungi ? "Aggiungi" : `${Math.min(albumIndex, n - 1) + 1} / ${n}`;
}

function centraFotoAlbum(i) {
  const grid = $("#profilePhotosGrid"), album = $("#photoAlbum");
  if (!grid || !album || album.hidden) return;
  const cards = [...grid.children];
  if (!cards.length) return;
  const card = cards[Math.max(0, Math.min(cards.length - 1, Number(i) || 0))];
  if (!card) return;
  const gr = grid.getBoundingClientRect(), cr = card.getBoundingClientRect();
  if (!gr.width) return;
  const target = grid.scrollLeft + (cr.left - gr.left) - (grid.clientWidth - cr.width) / 2;
  grid.scrollLeft = Math.max(0, target);
}

function renderProfilePhotos() {
  const grid = $("#profilePhotosGrid");
  if (!grid) return;
  const lista = profilePhotoList();
  if (photoEditIdx >= lista.length) photoEditIdx = lista.length ? lista.length - 1 : -1;
  const editing = photoEditIdx >= 0;
  const count = $("#profilePhotosCount");
  if (count) count.textContent = `${lista.length}/9`;
  grid.classList.toggle("editing", editing);
  grid.classList.toggle("empty", lista.length === 0);
  grid.oncontextmenu = (e) => e.preventDefault();
  const parts = [];
  lista.forEach((u, i) => {
    const picked = editing && i === photoEditIdx;
    parts.push(`<div class="pf-photo-wrap${picked ? " picked" : ""}">
      <button type="button" class="pf-photo${i === 0 ? " main" : ""}${picked ? " picked" : ""}" data-photo="${esc(u)}" data-photo-index="${i}" aria-label="${i === 0 ? "Foto principale" : "Foto del profilo"} ${i + 1} di ${lista.length}">
        <img src="${esc(u)}" alt="${i === 0 ? "Foto principale" : "Foto del profilo"}" loading="lazy" decoding="async">
        ${lista.length > 1 ? `<span class="pf-photo-drag" data-drag-index="${i}" aria-hidden="true">≡</span>` : ""}
        ${i === 0 ? '<span class="pf-photo-tag">Principale</span>' : ""}
        ${picked ? '<span class="pf-photo-picked" aria-hidden="true">✎</span>' : ""}
      </button>
    </div>`);
  });
  if (lista.length < 9) {
    const etichetta = lista.length ? "Aggiungi" : "Aggiungi una foto";
    parts.push(`<button type="button" class="pf-photo pf-photo-add" id="profileAddPhoto" aria-label="${etichetta}"><span aria-hidden="true">+</span><b>${etichetta}</b></button>`);
  }
  grid.innerHTML = parts.join("");
  grid.querySelectorAll("[data-photo]").forEach((b) => {
    const idx = Number(b.dataset.photoIndex);
    b.onclick = (e) => {
      if (window.__pfPhotoNoClick) { e.preventDefault(); e.stopPropagation(); return; }
      if (photoEditIdx >= 0) { window.__pfSelectPhoto(b.dataset.photo); return; }
      // toccando la foto si apre per intero, con le frecce per le altre
      const img = b.querySelector("img");
      if (img) vediFoto(b.dataset.photo, img.alt || "", img);
    };
    b.addEventListener("pointerdown", (e) => iniziaPressioneFoto(e, idx));
  });
  grid.querySelectorAll(".pf-photo-drag").forEach((h) => {
    h.addEventListener("pointerdown", (e) => iniziaTrascinaFoto(e, Number(h.dataset.dragIndex)));
  });
  if (!grid.dataset.albumScroll) {
    grid.dataset.albumScroll = "1";
    let raf = 0;
    grid.addEventListener("scroll", () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const cards = [...grid.children];
        if (!cards.length) return;
        const gr = grid.getBoundingClientRect();
        const mid = gr.left + gr.width / 2;
        let best = 0, bestD = Infinity;
        cards.forEach((c, i) => {
          const r = c.getBoundingClientRect();
          const d = Math.abs(r.left + r.width / 2 - mid);
          if (d < bestD) { bestD = d; best = i; }
        });
        if (best !== albumIndex) {
          albumIndex = best;
          aggiornaPagerAlbum();
        }
      });
    }, { passive: true });
  }
  const add = $("#profileAddPhoto");
  if (add) add.onclick = () => {
    if (window.__pfPhotoNoClick) return;
    if (!person?.photo) { openPhotoAsk("main"); return; }
    if (profilePhotoList().length >= 9) { toast("Puoi mettere al massimo 9 foto nel profilo."); return; }
    openPhotoAsk("extra");
  };
  const tools = $("#profilePhotoTools");
  if (tools) tools.hidden = !editing;
  const msg = $("#profilePhotoToolsMsg");
  if (msg) msg.textContent = editing ? `Foto ${photoEditIdx + 1} di ${lista.length}` : "Sposta o elimina";
  const left = $("#pfMoveLeft");
  const right = $("#pfMoveRight");
  const del = $("#pfDeletePhoto");
  const done = $("#pfDoneEdit");
  if (left) { left.disabled = !editing || photoEditIdx <= 0 || pfSavingPhoto; left.onclick = () => muoviFoto(-1); }
  if (right) { right.disabled = !editing || photoEditIdx >= lista.length - 1 || pfSavingPhoto; right.onclick = () => muoviFoto(1); }
  if (del) { del.disabled = !editing || pfSavingPhoto; del.onclick = () => { const u = profilePhotoList()[photoEditIdx]; if (u) removeExtraPhoto(u); }; }
  if (done) { done.disabled = pfSavingPhoto; done.onclick = () => { photoEditIdx = -1; albumIndex = Math.max(0, Math.min(albumIndex, profilePhotoList().length - 1)); renderProfilePhotos(); }; }
  aggiornaPagerAlbum();
  if (!$("#photoAlbum").hidden) requestAnimationFrame(() => centraFotoAlbum(photoEditIdx >= 0 ? photoEditIdx : albumIndex));
}

async function removeExtraPhoto(url) {
  if (!person || !url || pfSavingPhoto) return;
  const editing = photoEditIdx >= 0;
  const eraIdx = Math.max(0, profilePhotoList().indexOf(url));
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photo/remove", { method: "POST", body: JSON.stringify({ email: person.email, photo: url, device }) });
    pfSavingPhoto = false;
    applyProfilePhotos(r);
    const resto = profilePhotoList();
    photoEditIdx = editing && resto.length ? Math.min(eraIdx, resto.length - 1) : -1;
    albumIndex = Math.max(0, Math.min(eraIdx, Math.max(0, resto.length - 1)));
    renderProfilePhotos();
    toast("Foto tolta.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

async function muoviFoto(dir) {
  if (!person || pfSavingPhoto || photoEditIdx < 0) return;
  const lista = profilePhotoList();
  const j = photoEditIdx + dir;
  if (j < 0 || j >= lista.length) return;
  const nuova = lista.slice();
  [nuova[photoEditIdx], nuova[j]] = [nuova[j], nuova[photoEditIdx]];
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photos/order", { method: "POST", body: JSON.stringify({ email: person.email, device, order: nuova }) });
    pfSavingPhoto = false;
    photoEditIdx = j;
    albumIndex = j;
    applyProfilePhotos(r);
    const resto = profilePhotoList();
    if (photoEditIdx >= resto.length) photoEditIdx = resto.length - 1;
    renderProfilePhotos();
    toast("Ordine delle foto salvato.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

// riordino trascinando le due linee ≡: la foto prende il posto di quella su cui la lasci
async function riordinaFoto(da, su) {
  if (!person || pfSavingPhoto) return;
  const lista = profilePhotoList();
  if (da < 0 || su < 0 || da >= lista.length || su >= lista.length || da === su) return;
  const nuova = lista.slice();
  const [spostata] = nuova.splice(da, 1);
  nuova.splice(su, 0, spostata);
  pfSavingPhoto = true;
  try {
    const r = await api("/profile/photos/order", { method: "POST", body: JSON.stringify({ email: person.email, device, order: nuova }) });
    pfSavingPhoto = false;
    applyProfilePhotos(r);
    const dopo = profilePhotoList();
    if (dopo.join("|") !== nuova.join("|")) {
      person.photo = nuova[0] || "";
      person.photos = nuova.slice(1);
      save(K.person, person);
      const img = $("#profilePhoto");
      if (img) {
        if (person.photo) { img.src = person.photo; img.style.display = "block"; }
        else { img.removeAttribute("src"); img.style.display = "none"; }
      }
    }
    albumIndex = Math.max(0, Math.min(su, profilePhotoList().length - 1));
    photoEditIdx = -1;
    renderProfilePhotos();
    toast("Ordine delle foto salvato.");
  } catch (err) {
    pfSavingPhoto = false;
    renderProfilePhotos();
    toastErr(err.data?.error || t("toast.error"));
  }
}

function fineTrascinaFoto() {
  document.querySelectorAll(".pf-photo-wrap.dragging,.pf-photo-wrap.drag-over").forEach((w) => w.classList.remove("dragging", "drag-over"));
  document.body.classList.remove("pf-reordering");
}

function iniziaTrascinaFoto(e, idx) {
  if (!person || pfSavingPhoto) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (profilePhotoList().length < 2) return;
  e.preventDefault();
  e.stopPropagation();
  window.__pfPhotoNoClick = true;
  pfDragDa = idx;
  pfDragSu = idx;
  const wrap = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest(".pf-photo-wrap") : null;
  if (wrap) wrap.classList.add("dragging");
  document.body.classList.add("pf-reordering");
  try { if (navigator.vibrate) navigator.vibrate(8); } catch {}
}

document.addEventListener("pointermove", (e) => {
  if (pfDragDa < 0) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const wrap = el && el.closest ? el.closest("#profilePhotosGrid .pf-photo-wrap") : null;
  document.querySelectorAll("#profilePhotosGrid .pf-photo-wrap.drag-over").forEach((w) => { if (w !== wrap) w.classList.remove("drag-over"); });
  if (!wrap) return;
  const b = wrap.querySelector("[data-photo-index]");
  if (!b) return;
  const i = Number(b.dataset.photoIndex);
  if (!Number.isFinite(i)) return;
  pfDragSu = i;
  wrap.classList.toggle("drag-over", i !== pfDragDa);
}, { passive: true });

document.addEventListener("pointerup", () => {
  if (pfDragDa < 0) return;
  const da = pfDragDa, su = pfDragSu;
  pfDragDa = -1;
  pfDragSu = -1;
  fineTrascinaFoto();
  setTimeout(() => { window.__pfPhotoNoClick = false; }, 320);
  if (da !== su) riordinaFoto(da, su);
});

document.addEventListener("pointercancel", () => {
  if (pfDragDa < 0) return;
  pfDragDa = -1;
  pfDragSu = -1;
  fineTrascinaFoto();
  setTimeout(() => { window.__pfPhotoNoClick = false; }, 320);
});

// pressione prolungata su una foto: si entra in modifica per spostarla o toglierla
function iniziaPressioneFoto(e, idx) {
  if (!person) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (photoEditIdx >= 0) return;
  pfPressX = e.clientX;
  pfPressY = e.clientY;
  clearTimeout(pfLongTimer);
  window.__pfPhotoNoClick = false;
  pfLongFired = false;
  pfLongTimer = setTimeout(() => {
    pfLongTimer = null;
    pfLongFired = true;
    window.__pfPhotoNoClick = true;
    const lista = profilePhotoList();
    if (!lista.length) return;
    photoEditIdx = Math.min(idx, lista.length - 1);
    albumIndex = photoEditIdx;
    try { if (navigator.vibrate) navigator.vibrate(14); } catch {}
    renderProfilePhotos();
  }, 480);
}

function finePressioneFoto() {
  if (pfLongTimer) { clearTimeout(pfLongTimer); pfLongTimer = null; }
  if (pfLongFired) {
    pfLongFired = false;
    setTimeout(() => { window.__pfPhotoNoClick = false; }, 420);
  }
}

document.addEventListener("pointerup", finePressioneFoto);
document.addEventListener("pointercancel", finePressioneFoto);
document.addEventListener("pointermove", (e) => {
  if (!pfLongTimer) return;
  if (Math.abs(e.clientX - pfPressX) > 10 || Math.abs(e.clientY - pfPressY) > 10) {
    clearTimeout(pfLongTimer);
    pfLongTimer = null;
  }
}, { passive: true });
window.__pfSelectPhoto = (url) => {
  if (!person || photoEditIdx < 0) return;
  const i = profilePhotoList().indexOf(url);
  if (i < 0) return;
  photoEditIdx = i;
  albumIndex = i;
  renderProfilePhotos();
};

async function sendExtraPhoto(dataUrl) {
  if (!person) return;
  try {
    const r = await api("/profile/photo", { method: "POST", body: JSON.stringify({ email: person.email, data: dataUrl, device, extra: true }) });
    photoEditIdx = -1;
    applyProfilePhotos({ photos: r.photos });
    albumIndex = Math.max(0, profilePhotoList().length - 1);
    renderProfilePhotos();
    toast("Foto aggiunta.");
  } catch (err) {
    toastErr(err.data?.error || t("prof.photoErr"));
  }
}

function openCrop(file, target) {
  if (!person) return;
  const fr = new FileReader();
  fr.onerror = () => toast(t("prof.photoErr"));
  fr.onload = () => {
    const img = new Image();
    img.onerror = () => toast(t("prof.photoErr"));
    img.onload = async () => {
      cropState = { img, z: 1, ox: 0, oy: 0, target: target === "extra" ? "extra" : "main" };
      const zoom = $("#cropZoom");
      if (zoom) zoom.value = "1";
      // il ritaglio torna al pannello da cui è partito: l'album oppure il profilo
      cropReturn = openSheets.has("photoAlbum") ? "photoAlbum" : "profile";
      show("crop");
      requestAnimationFrame(() => drawCrop());
      // se il telefono sa trovarmi la faccia, la metto al centro e la ingrandisco io:
      // così nella foto profilo si vede la faccia, non una figura intera a caso
      try {
        if ("FaceDetector" in window) {
          const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
          const volti = await fd.detect(img);
          const bb = volti && volti[0] && volti[0].boundingBox;
          const c = $("#cropCanvas");
          if (bb && c && bb.height > 8) {
            const base = Math.max(c.width / img.width, c.height / img.height);
            // la faccia deve occupare circa metà del riquadro
            const s = (c.width * 0.5) / bb.height;
            const z = Math.min(3, Math.max(1, s / base));
            cropState.z = Math.round(z * 100) / 100;
            const k = base * cropState.z;
            cropState.ox = c.width / 2 - (bb.x + bb.width / 2) * k;
            cropState.oy = c.height / 2 - (bb.y + bb.height / 2) * k;
            if (zoom) zoom.value = String(cropState.z);
            drawCrop();
          }
        }
      } catch {}
    };
    img.src = fr.result;
  };
  fr.readAsDataURL(file);
}

function cropGeom() {
  const c = $("#cropCanvas");
  const W = c.width;
  const H = c.height;
  const { img, z } = cropState;
  const base = Math.max(W / img.width, H / img.height);
  const s = base * z;
  const w = img.width * s;
  const h = img.height * s;
  const mx = Math.max(0, (w - W) / 2);
  const my = Math.max(0, (h - H) / 2);
  cropState.ox = Math.min(mx, Math.max(-mx, cropState.ox || 0));
  cropState.oy = Math.min(my, Math.max(-my, cropState.oy || 0));
  return { W, H, w, h, x: (W - w) / 2 + cropState.ox, y: (H - h) / 2 + cropState.oy };
}

function drawCrop() {
  if (!cropState) return;
  const c = $("#cropCanvas");
  const ctx = c.getContext("2d");
  const g = cropGeom();
  ctx.fillStyle = "#0d0d0d";
  ctx.fillRect(0, 0, g.W, g.H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cropState.img, g.x, g.y, g.w, g.h);
}

async function confirmCrop() {
  if (!cropState) return;
  const btn = $("#cropOk");
  btn.disabled = true;
  btn.textContent = t("crop.working");
  try {
    const OUT = 720;
    const g = cropGeom();
    const k = OUT / g.W;
    const out = document.createElement("canvas");
    out.width = OUT;
    out.height = OUT;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cropState.img, g.x * k, g.y * k, g.w * k, g.h * k);
    const dataUrl = out.toDataURL("image/jpeg", 0.92);
    const target = cropState.target === "extra" ? "extra" : "main";
    cropState = null;
    hide("crop");
    if (target === "extra") await sendExtraPhoto(dataUrl);
    else await sendPhoto(dataUrl);
  } catch (err) {
    toastErr(err.data?.error || t("prof.photoErr"));
  } finally {
    btn.disabled = false;
    btn.textContent = t("crop.ok");
  }
}

// dice a voce alta che la foto si sta caricando, così non sembra che non sia successo niente
function photoState(testo) {
  let el = document.getElementById("photoState");
  if (!el) {
    el = document.createElement("p");
    el.id = "photoState";
    el.className = "hint";
    const img = $("#profilePhoto");
    const dove = img && img.parentElement ? img.parentElement : document.querySelector("#profile .sheet-in");
    if (dove) dove.appendChild(el);
  }
  el.textContent = testo;
  el.hidden = false;
  return el;
}

async function sendPhoto(dataUrl) {
  const stato = photoState("Sto caricando la foto…");
  try {
    const r = await api("/profile/photo", { method: "POST", body: JSON.stringify({ email: person.email, data: dataUrl, device }) });
    person.photo = r.photo;
    person.photoBad = false;
    // foto nuova = la verifica va rifatta su questa foto
    person.verified = false;
    person.facePending = false;
    save(K.person, person);
    const img = $("#profilePhoto");
    img.src = person.photo;
    img.style.display = "block";
    renderProfilePhotos();
    vShotData = "";
    const vImg = $("#vShot");
    if (vImg) vImg.hidden = true;
    syncMe();
    paintOwner();
    renderProfileBadges();
    paintVerify();
    if (stato) stato.textContent = "Foto caricata. Ora verifica il viso: due minuti e sei a posto.";
    toast(t("prof.photoVerify"));
    avvisoLungo(
      "Foto caricata, manca la verifica",
      "Adesso fai la verifica del viso: è un selfie veloce. Senza la verifica non puoi creare eventi né partecipare.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
    refreshMe();
  } catch (err) {
    if (stato) stato.textContent = err.data?.error || "Non sono riuscito a caricarla: riprova.";
    if (err.status === 400 && /persona vera/i.test(String(err.data?.error || ""))) {
      person.photoBad = true;
      save(K.person, person);
      renderProfileBadges();
    }
    toastErr(err.data?.error || t("prof.photoErr"));
  }
}

function shrink(file, max, quality) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", quality));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

