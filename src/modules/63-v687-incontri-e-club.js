/* ---------- v687: incontri tra persone e club ---------- */
// Incontri: persone scelte per interessi e distanza. Il ciao è reciproco solo
// quando tutte e due dicono sì. Dopo il match si sceglie insieme cosa fare,
// e da lì nasce un evento. Il club dà punti, livelli e missioni del giorno.
const MEET_IDEE = [
  { id: "aperitivo", t: "Aperitivo", e: "🍹", cat: "serate", act: "Aperitivo" },
  { id: "passeggiata", t: "Passeggiata", e: "🌿", cat: "natura", act: "Passeggiata" },
  { id: "cinema", t: "Cinema", e: "🎬", cat: "cinema", act: "Cinema" },
  { id: "sport", t: "Sport insieme", e: "🏃", cat: "sport", act: "Sport" },
  { id: "musica", t: "Musica dal vivo", e: "🎵", cat: "musica", act: "Musica dal vivo" },
  { id: "cucinare", t: "Cucinare", e: "🍝", cat: "creativita", act: "Cucinare" },
  { id: "giochi", t: "Giochi da tavolo", e: "🎲", cat: "giochi", act: "Giochi da tavolo" },
  { id: "gita", t: "Gita fuori porta", e: "🚗", cat: "viaggi", act: "Gita" },
];
const MEET_KM_KEY = "fuori.meetKm";
const MEET_INT_KEY = "fuori.meetInt";
const meet = {
  persone: [],
  scelto: 0,
  km: Number(localStorage.getItem(MEET_KM_KEY) || 0) || 0,
  interessi: (() => { try { const v = JSON.parse(localStorage.getItem(MEET_INT_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } })(),
  // chi cerco e che età: si ricordano come la distanza
  sex: "",
  etaMin: 18,
  etaMax: 99,
  miei: [],
  match: 0,
  interessati: 0,
  loaded: false,
  chat: { target: "", timer: null, last: 0, person: null },
  corrente: null,
  fotoIdx: 0,
  scartati: 0,
  chats: null,
};

// i segni zodiacali: si mostrano accanto all'età, come su un profilo vero
const MEET_SEGNI = {
  ariete: "Ariete ♈", toro: "Toro ♉", gemelli: "Gemelli ♊", cancro: "Cancro ♋",
  leone: "Leone ♌", vergine: "Vergine ♍", bilancia: "Bilancia ♎", scorpione: "Scorpione ♏",
  sagittario: "Sagittario ♐", capricorno: "Capricorno ♑", acquario: "Acquario ♒", pesci: "Pesci ♓",
};

// tutte le foto di una persona: prima quella del profilo, poi quelle della community
function meetFotoList(p) {
  const out = [];
  if (p && p.photo) out.push(p.photo);
  for (const u of (p && p.photos) || []) if (u && !out.includes(u)) out.push(u);
  return out;
}

// v708: il pallino di Incontri conta solo i match nuovi, non quelli già visti
const MEET_VISTI_KEY = "fuori.meetMatchVisti";
function meetVisti() {
  try {
    const v = JSON.parse(localStorage.getItem(MEET_VISTI_KEY) || "[]");
    return new Set(Array.isArray(v) ? v.map(String) : []);
  } catch { return new Set(); }
}
function meetSegnaVisti(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const s = meetVisti();
  for (const id of ids) if (id) s.add(String(id));
  try { localStorage.setItem(MEET_VISTI_KEY, JSON.stringify([...s].slice(-200))); } catch {}
}
function meetAggiornaBadge(n) {
  const k = Math.max(0, Number(n) || 0);
  const eb = $("#meetBadge");
  if (eb) { eb.textContent = String(k); eb.hidden = !k; }
  const tb = $("#matchTabBadge");
  if (tb) { tb.textContent = String(k); tb.hidden = !k; }
}
function meetBadgeDaIds(ids) {
  if (Array.isArray(ids)) meet.matchIds = ids.map(String);
  const tutti = meet.matchIds || [];
  const aperto = $("#meet") && !$("#meet").hidden;
  if (aperto) {
    meetSegnaVisti(tutti);
    meetAggiornaBadge(0);
    return;
  }
  const visti = meetVisti();
  meetAggiornaBadge(tutti.filter((id) => id && !visti.has(String(id))).length);
}

// cambia foto nella card: -1 indietro, +1 avanti
function meetFoto(d) {
  const p = meet.corrente;
  if (!p) return;
  const foto = meetFotoList(p);
  if (foto.length < 2) return;
  const n = Math.min(foto.length - 1, Math.max(0, (meet.fotoIdx || 0) + d));
  if (n === meet.fotoIdx) return;
  meet.fotoIdx = n;
  const box = $("#mcFotos");
  if (box) box.querySelectorAll(".mc-foto").forEach((img, k) => img.classList.toggle("on", k === n));
  document.querySelectorAll("#meetCard .mc-dots i").forEach((dot, k) => dot.classList.toggle("on", k === n));
  const zl = document.querySelector("#meetCard .mc-zl");
  const zr = document.querySelector("#meetCard .mc-zr");
  if (zl) zl.classList.toggle("off", n <= 0);
  if (zr) zr.classList.toggle("off", n >= foto.length - 1);
}

function meetSave() {
  try {
    localStorage.setItem(MEET_KM_KEY, String(meet.km));
    localStorage.setItem(MEET_INT_KEY, JSON.stringify(meet.interessi));
  } catch {}
}

function meetAvatar(p, tag = "span") {
  const inside = p && p.photo
    ? `<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">`
    : esc(((p && p.name) || "?").slice(0, 1).toUpperCase());
  return `<${tag} class="avatar meet-ava">${inside}</${tag}>`;
}

function meetDove(p) {
  const pezzi = [];
  if (p.city) pezzi.push(p.city);
  if (p.km !== null && p.km !== undefined) pezzi.push(p.km <= 1 ? "a meno di 1 km" : `a ${p.km} km`);
  return pezzi.join(" · ");
}

function meetChipsInteressi() {
  const box = $("#meetInt");
  if (!box) return;
  const tutti = [...new Set([...(meet.miei || []), ...meet.interessi])].slice(0, 12);
  box.innerHTML =
    `<button type="button" class="${meet.interessi.length ? "" : "on"}" data-mi="">Tutti</button>` +
    tutti.map((x) => `<button type="button" class="${meet.interessi.includes(x) ? "on" : ""}" data-mi="${esc(x)}">${esc(x)}</button>`).join("");
  box.querySelectorAll("[data-mi]").forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.mi;
      if (!v) meet.interessi = [];
      else if (meet.interessi.includes(v)) meet.interessi = meet.interessi.filter((x) => x !== v);
      else if (meet.interessi.length < 3) meet.interessi = meet.interessi.concat(v);
      else return toast("Scegli fino a 3 interessi: così i match sono più veri.");
      meetSave();
      meetChipsInteressi();
      meetLoad();
    };
  });
}

function meetPaintKm() {
  document.querySelectorAll("#meetKm [data-km]").forEach((b) => b.classList.toggle("on", Number(b.dataset.km) === meet.km));
}

async function meetLoad() {
  const deck = $("#meetDeck");
  if (!deck) return;
  deck.innerHTML = `<div class="meet-loading"><span></span><p>Cerco le persone giuste…</p></div>`;
  const pos = (typeof myPos !== "undefined" && myPos) || (typeof lastPos === "function" ? lastPos() : null);
  const qs = new URLSearchParams({ device });
  if (pos) { qs.set("lat", pos.lat); qs.set("lng", pos.lng); }
  if (meet.km) qs.set("km", String(meet.km));
  if (meet.sex === "f" || meet.sex === "m") qs.set("sex", meet.sex);
  if (meet.etaMin > 18) qs.set("eta_min", String(meet.etaMin));
  if (meet.etaMax < 99) qs.set("eta_max", String(meet.etaMax));
  if (meet.interessi.length) qs.set("interests", meet.interessi.join("|"));
  try {
    const d = await api("/meet/list?" + qs.toString());
    meet.persone = d.persone || [];
    meet.miei = d.interessi || [];
    meet.match = Number(d.match) || 0;
    meet.matchIds = Array.isArray(d.matchIds) ? d.matchIds.map(String) : meet.matchIds || [];
    meet.interessati = Number(d.interessati) || 0;
    meet.scelto = 0;
    meet.fotoIdx = 0;
    meet.scartati = Number(d.scartati) || 0;
    meet.loaded = true;
    meetChipsInteressi();
    meetPaintKm();
    if (typeof meetPaintBanner === "function") meetPaintBanner();
    const badge = $("#meetMatchCount");
    if (badge) badge.textContent = String(meet.match);
    meetBadgeDaIds(meet.matchIds);
    const sn = $("#meetScartatiN");
    if (sn) sn.textContent = String(meet.scartati || 0);
    const cn = $("#meetChatN");
    if (cn) cn.textContent = String((meet.chats && meet.chats.length) || meet.match || 0);
    meetPaintCard();
    const cta = $("#meetChatsBtn");
    if (pos && !localStorage.getItem("fuori.meetLocated")) {
      localStorage.setItem("fuori.meetLocated", "1");
      api("/meet/where", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng }) }).catch(() => {});
    }
  } catch (err) {
    deck.innerHTML = "";
    meetEmpty(err && err.message ? err.message : "Non riesco a caricare le persone. Riprova tra poco.");
  }
}

function meetEmpty(testo) {
  const box = $("#meetEmpty");
  const deck = $("#meetDeck");
  const az = $("#meetActions");
  if (deck) deck.innerHTML = "";
  if (az) az.hidden = true;
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `<div class="meet-empty-ico">💛</div><b>${esc(testo)}</b>
    <span>Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao. Oppure tocca Ricomincia per rivedere chi hai lasciato passare.</span>
    <button class="btn primary sm" type="button" id="meetReload">Riprova</button>`;
  const b = $("#meetReload");
  if (b) b.onclick = () => {
    meet.km = 0; meet.interessi = []; meet.sex = ""; meet.etaMin = 18; meet.etaMax = 99;
    meetSave();
    if (typeof meetSalvaFiltri === "function") meetSalvaFiltri();
    meetLoad();
  };
}

function meetPaintCard() {
  const deck = $("#meetDeck");
  const az = $("#meetActions");
  if (!deck) return;
  const empty = $("#meetEmpty");
  if (empty) empty.hidden = true;
  const p = meet.persone[meet.scelto];
  if (!p) {
    meetEmpty(meet.persone.length ? "Hai conosciuto tutti per ora" : "Nessuno nuovo con questi filtri");
    return;
  }
  meet.corrente = p;
  if (az) az.hidden = false;
  const foto = meetFotoList(p);
  if (meet.fotoIdx >= foto.length) meet.fotoIdx = 0;
  const idx = meet.fotoIdx || 0;
  const imgs = foto.length
    ? foto.map((u, k) => `<img class="mc-foto${k === idx ? " on" : ""}" src="${esc(u)}" alt="${esc(p.name || "Persona")}" loading="${k === 0 ? "eager" : "lazy"}" decoding="async">`).join("")
    : `<div class="mc-foto mc-noimg on"><span>${esc((p.name || "?").slice(0, 1).toUpperCase())}</span></div>`;
  const dots = foto.length > 1
    ? `<div class="mc-dots" aria-hidden="true">${foto.map((_, k) => `<i class="${k === idx ? "on" : ""}"></i>`).join("")}</div>`
    : "";
  const comuni = (p.shared || []).length
    ? `<div class="mc-shared"><span>In comune</span>${p.shared.map((x) => `<b>${esc(x)}</b>`).join("")}</div>`
    : `<p class="mc-noshared">Nessun interesse in comune: a volte basta un ciao.</p>`;
  deck.innerHTML = `<article class="meet-card" id="meetCard">
    <div class="mc-fotos" id="mcFotos">${imgs}</div>
    ${dots}
    <button class="mc-zone mc-zl${idx <= 0 ? " off" : ""}" type="button" data-zona="prev" aria-label="Foto precedente"></button>
    <button class="mc-zone mc-zc" type="button" data-zona="apri" aria-label="Apri il profilo di ${esc(p.name || "questa persona")}"></button>
    <button class="mc-zone mc-zr${idx >= foto.length - 1 ? " off" : ""}" type="button" data-zona="next" aria-label="Foto successiva"></button>
    <div class="mc-veil"></div>
    ${p.verified ? `<span class="mc-ver" title="Viso verificato">✓</span>` : ""}
    <div class="mc-info">
      <h3>${esc(p.name)}${p.age ? `, ${p.age}` : ""}</h3>
      <p class="mc-dove">📍 ${esc(meetDove(p) || "Zona Catania")}${p.zodiac ? ` · ${esc(MEET_SEGNI[p.zodiac] || p.zodiac)}` : ""}</p>
      ${p.bio ? `<p class="mc-bio">${esc(p.bio)}</p>` : ""}
      ${comuni}
      ${(p.interests || []).length ? `<p class="mc-int">Gli piace: ${esc(p.interests.slice(0, 5).join(" · "))}</p>` : ""}
      <p class="mc-tap">Tocca al centro per vedere tutto · ai lati per le altre foto</p>
    </div>
  </article>`;
  // trascina la card: a sinistra passi, a destra dici ciao.
  // Un tocco senza spostamento: lato sinistro = foto prima, lato destro = foto dopo, centro = profilo.
  const card = $("#meetCard");
  if (card) {
    let x0 = null, y0 = null;
    card.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; card.classList.add("dragging"); });
    card.addEventListener("pointerup", (e) => {
      card.classList.remove("dragging");
      if (x0 === null) return;
      const dx = e.clientX - x0;
      const dy = Math.abs(e.clientY - (y0 === null ? e.clientY : y0));
      const zona = e.target.closest && e.target.closest("[data-zona]");
      x0 = null; y0 = null;
      if (dy < 90 && dx > 70) { card.dataset.drag = "1"; meetLike(); return; }
      if (dy < 90 && dx < -70) { card.dataset.drag = "1"; meetPass(); return; }
      // tocco senza spostamento: se è su una zona la gestisce il click qui sotto
      void zona;
    });
    card.addEventListener("pointercancel", () => { x0 = null; y0 = null; card.classList.remove("dragging"); });
    // un tocco secco: lato sinistro = foto prima, lato destro = foto dopo, centro = profilo
    card.addEventListener("click", (e) => {
      if (card.dataset.drag === "1") { card.dataset.drag = ""; return; }
      const zona = e.target.closest && e.target.closest("[data-zona]");
      if (!zona) return;
      const z = zona.dataset.zona;
      if (z === "prev") meetFoto(-1);
      else if (z === "next") meetFoto(1);
      else if (z === "apri") apriMeetPerson(p);
    });
  }
}

function meetNext() {
  meet.scelto++;
  meet.fotoIdx = 0;
  meetPaintCard();
}

async function meetLike() {
  const p = meet.corrente;
  if (!p) return;
  const card = $("#meetCard");
  if (card) card.classList.add("fly-right");
  try {
    const d = await api("/meet/like", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
    meetNext();
    if (d && d.match) {
      meet.match++;
      const c = $("#meetMatchCount");
      if (c) c.textContent = String(meet.match);
      // il match è appena comparso: l'hai visto, quindi non deve restare come "nuovo"
      meet.matchIds = [...new Set([...(meet.matchIds || []), String(p.id)])];
      meetSegnaVisti([p.id]);
      meetAggiornaBadge(0);
      meetWin(p, { nuovo: true });
      clubLoad();
    }
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a mandare il ciao.");
  }
}

async function meetPass() {
  const p = meet.corrente;
  if (!p) return;
  const card = $("#meetCard");
  if (card) card.classList.add("fly-left");
  try {
    await api("/meet/pass", { method: "POST", body: JSON.stringify({ device, target: p.id }) });
  } catch {}
  meet.scartati = (Number(meet.scartati) || 0) + 1;
  const sn = $("#meetScartatiN");
  if (sn) sn.textContent = String(meet.scartati);
  meetNext();
}

function meetWin(p, opt = {}) {
  const box = $("#meetWinBody");
  if (!box) return;
  const idee = opt.insieme
    ? [{ id: opt.insieme, ...(MEET_IDEE.find((x) => x.id === opt.insieme) || {}) }]
    : MEET_IDEE;
  box.innerHTML = `
    <p class="kicker">${opt.nuovo ? "È un match" : "Il vostro match"}</p>
    <h2 class="mw-title">${opt.nuovo ? "Vi siete scelti." : `Tu e ${esc(p.name)}`}</h2>
    <div class="mw-people">
      <div class="mw-hearts" aria-hidden="true">${Array.from({ length: 9 }).map((_, i) => `<i style="--i:${i}">${CUORE}</i>`).join("")}</div>
      ${meetAvatar(p)}
      <span class="mw-heart">${CUORE}</span>
      ${meetAvatar(typeof person !== "undefined" && person ? { name: person.firstName, photo: person.photo } : {})}
    </div>
    <p class="mw-sub">${opt.nuovo
      ? "Adesso scegliete cosa fare insieme. Quando scegliete la stessa cosa, l'evento è pronto da creare."
      : "Scegliete la stessa idea per organizzare qualcosa insieme. Intanto potete scrivervi."}</p>
    <p class="mw-sec">Che cosa vi va?</p>
    <div class="mw-idee">${idee.map((x) => `<button type="button" class="mw-idea" data-idea="${x.id}"><span>${x.e}</span>${esc(x.t)}</button>`).join("")}</div>
    <div id="mwStato" class="mw-stato"></div>
    <button class="btn ghost wide" type="button" id="mwProfile">Vedi profilo</button>
    <div class="mw-actions">
      <button class="btn ghost" type="button" id="mwChat">Scriviti</button>
      <button class="btn primary" type="button" id="mwCrea" hidden>Organizza insieme</button>
    </div>`;
  box.querySelectorAll("[data-idea]").forEach((b) => {
    b.onclick = () => meetChooseIdea(b.dataset.idea, p);
  });
  // v702: se una scelta c'era già, si vede subito segnata
  if (opt.mia) {
    const scelta = box.querySelector(`[data-idea="${opt.mia}"]`);
    if (scelta) scelta.classList.add("on");
  }
  const profilo = $("#mwProfile");
  if (profilo) profilo.onclick = () => { if (typeof apriMeetPerson === "function") apriMeetPerson(p); };
  const chat = $("#mwChat");
  if (chat) chat.onclick = () => meetChatOpen(p);
  const crea = $("#mwCrea");
  if (crea) crea.onclick = () => meetOrganize(p, crea.dataset.idea || "");
  show("meetWin");
  meetPaintWinStato(p, opt.mia || "", opt.sua || "", opt.insieme || "");
}

function meetPaintWinStato(p, mia, sua, insieme) {
  const st = $("#mwStato");
  const crea = $("#mwCrea");
  if (!st) return;
  const ideaMia = MEET_IDEE.find((x) => x.id === mia);
  const ideaSua = MEET_IDEE.find((x) => x.id === sua);
  if (insieme) {
    st.innerHTML = `<b class="mw-yes">Avete scelto la stessa cosa: ${esc((MEET_IDEE.find((x) => x.id === insieme) || {}).t || insieme)}.</b><span>Ora create l'evento: l'altra persona lo vede e si iscrive.</span>`;
    if (crea) { crea.hidden = false; crea.dataset.idea = insieme; }
    return;
  }
  if (mia) st.innerHTML = `<span>La tua scelta: <b>${esc(ideaMia ? ideaMia.t : mia)}</b>. Aspetti la sua.</span>`;
  else st.innerHTML = `<span>Scegli tu per primo: la sua scelta resta segreta finché non scegliete la stessa cosa.</span>`;
  if (crea) crea.hidden = true;
}

let meetIdeaBusy = "";
async function meetChooseIdea(id, p) {
  if (meetIdeaBusy) return;
  meetIdeaBusy = id;
  // segno subito la scelta: si vede che il tocco ha funzionato
  document.querySelectorAll(".mw-idea").forEach((b) => b.classList.toggle("on", b.dataset.idea === id));
  try {
    const d = await api("/meet/idea", { method: "POST", body: JSON.stringify({ device, target: p.id, idea: id }) });
    document.querySelectorAll(".mw-idea").forEach((b) => b.classList.toggle("on", b.dataset.idea === (d.mine || id)));
    meetPaintWinStato(p, d.mine || id, d.theirs || "", d.shared ? id : "");
    if (d.shared) toast("Avete scelto la stessa cosa! Ora potete organizzarla insieme.");
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a salvare l'idea.");
  } finally {
    meetIdeaBusy = "";
  }
}

async function meetOrganize(p, ideaId) {
  const idea = MEET_IDEE.find((x) => x.id === ideaId) || MEET_IDEE[0];
  hide("meetWin");
  hide("meet");
  hide("meetList");
  try {
    await openCreate();
  } catch {
    return;
  }
  const f = $("#createForm");
  if (!f) return;
  const nome = p.name || "il tuo match";
  f.title.value = `${idea.t} insieme`;
  if (f.category) f.category.value = idea.cat;
  if (f.activity) f.activity.value = idea.act;
  if (f.capacity) f.capacity.value = "8";
  if (f.host) f.host.value = (person && person.firstName) || f.host.value;
  if (f.description) f.description.value = `Un'idea nata da un match FUORI con ${nome}. ${idea.t}: due chiacchiere, niente complicazioni. Scrivete nella chat dell'evento per mettervi d'accordo su ora e posto.`;
  if (f.short) f.short.value = `${idea.t} con ${nome}, conosciuti su FUORI.`.slice(0, 140);
  if (typeof aggiornaShort === "function") aggiornaShort();
  if (typeof fillActivityOptions === "function") fillActivityOptions();
  toast(`Evento pronto: aggiungi luogo e ora. ${nome} è già invitata.`);
}

async function meetListMatches() {
  const box = $("#meetListBody");
  if (!box) return;
  box.innerHTML = `<p class="hint">Carico i match…</p>`;
  show("meetList");
  try {
    const d = await api("/meet/matches?device=" + encodeURIComponent(device));
    const list = d.matches || [];
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">💛</div><b>Ancora nessun match</b><span>Quando un ciao è reciproco, lo trovi qui.</span>`;
      return;
    }
    box.innerHTML = list.map((m) => `<button class="match-row" type="button" data-match="${esc(m.id)}">
      ${meetAvatar(m)}
      <span class="mr-id"><b>${esc(m.name)}${m.age ? `, ${m.age}` : ""}</b>
        <span>${m.lastText ? esc(m.lastText) : m.insieme ? "Avete scelto la stessa idea" : "Ditevi qualcosa"}</span></span>
      ${m.insieme ? `<span class="mr-dot">💡</span>` : ""}
    </button>`).join("");
    box.querySelectorAll("[data-match]").forEach((b) => {
      b.onclick = () => {
        const m = list.find((x) => x.id === b.dataset.match);
        if (m) meetWin(m, { mia: m.miaIdea, sua: m.suaIdea, insieme: m.insieme ? m.miaIdea : "" });
      };
    });
  } catch {
    box.innerHTML = `<p class="hint">Non riesco a caricare i match. Riprova.</p>`;
  }
}

async function meetChatOpen(p) {
  meet.chat = { target: p.id, timer: null, last: 0, person: p, busy: false, seen: new Set(), sending: false };
  const name = $("#mchatName");
  if (name) name.textContent = p.name || "Chat";
  const sub = $("#mchatSub");
  if (sub) sub.textContent = "Match FUORI";
  const ava = $("#mchatAva");
  if (ava) ava.innerHTML = meetAvatar(p).replace(/^<span[^>]*>/, "").replace(/<\/span>$/, "");
  const body = $("#mchatBody");
  if (body) body.innerHTML = `<p class="hint">Carico i messaggi…</p>`;
  const prof = $("#mchatProfileBtn");
  if (prof) prof.onclick = () => { if (meet.chat.person && typeof apriMeetPerson === "function") apriMeetPerson(meet.chat.person); };
  hide("meetWin");
  hide("meetList");
  show("meetChat");
  await meetChatPolla();
  clearInterval(meet.chat.timer);
  meet.chat.timer = setInterval(meetChatPolla, 4000);
}

async function meetChatPolla() {
  const c = meet.chat;
  if (!c.target || !$("#meetChat") || $("#meetChat").hidden) { clearInterval(c.timer); return; }
  // v702: una chiamata alla volta e niente doppioni: ogni messaggio ha il suo id
  if (c.busy) return;
  c.busy = true;
  try {
    const d = await api(`/meet/chat?device=${encodeURIComponent(device)}&target=${encodeURIComponent(c.target)}&after=${c.last}`);
    if (!c.seen) c.seen = new Set();
    const tutti = d.messaggi || [];
    const nuovi = tutti.filter((m) => m && m.id && !c.seen.has(String(m.id)));
    const box = $("#mchatBody");
    if (!box) return;
    if (!nuovi.length && !box.querySelector(".mchat-b")) {
      box.innerHTML = `<div class="mchat-hint">Rompi il ghiaccio: raccontatevi l'ultima cosa bella che avete fatto.</div>`;
    }
    if (nuovi.length) box.querySelectorAll(".hint,.mchat-hint").forEach((x) => x.remove());
    for (const m of nuovi) {
      c.seen.add(String(m.id));
      c.last = Math.max(c.last, m.at);
      const el = document.createElement("div");
      el.className = "mchat-b " + (m.mine ? "mine" : "theirs");
      el.innerHTML = `${esc(m.text)}<span>${new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span>`;
      box.appendChild(el);
    }
    if (nuovi.length) box.scrollTop = box.scrollHeight;
  } catch {} finally { c.busy = false; }
}

async function meetSendChat(e) {
  e.preventDefault();
  const inp = $("#mchatInput");
  const c = meet.chat;
  const testo = (inp && inp.value || "").trim();
  if (!testo || !c.target || c.sending) return;
  c.sending = true;
  if (inp) { inp.value = ""; inp.style.height = "auto"; }
  try {
    await api("/meet/chat", { method: "POST", body: JSON.stringify({ device, target: c.target, text: testo }) });
    await meetChatPolla();
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Messaggio non inviato.");
    if (inp) inp.value = testo;
  } finally { c.sending = false; }
}

/* ---------- il club: punti, livelli, missioni ---------- */
let clubDati = null;
let clubLivelloVisto = 0;

async function clubLoad() {
  if (!device) return;
  try {
    const d = await api("/club?device=" + encodeURIComponent(device));
    clubDati = d;
    clubPaint();
  } catch {}
}

function clubPaint() {
  const c = clubDati;
  const box = $("#clubCard");
  if (!c || !box) return;
  box.hidden = false;
  const lv = c.livello || {};
  const pts = $("#clubPts"); if (pts) pts.textContent = `${c.punti} pt`;
  const n = $("#clubLv"); if (n) n.textContent = String(lv.n || 1);
  const nome = $("#clubName"); if (nome) nome.textContent = lv.nome || "Curioso";
  const streak = $("#clubStreak");
  if (streak) streak.textContent = c.streak > 1 ? `🔥 ${c.streak} giorni di fila` : "🔥 Comincia oggi";
  const fill = $("#clubFill"); if (fill) fill.style.width = `${lv.percento || 0}%`;
  const next = $("#clubNext");
  if (next) next.textContent = lv.prossimo ? `${lv.mancano} pt e diventi ${lv.prossimo}: ${lv.perk || ""}` : "Sei una leggenda FUORI. Grazie.";
  // il livello nuovo si festeggia una volta sola, non a ogni apertura
  if (lv.n && clubLivelloVisto && lv.n > clubLivelloVisto) toast(`Sei salito al livello ${lv.n}: ${lv.nome}. ${lv.perk || ""}`);
  if (lv.n) clubLivelloVisto = lv.n;
  if (typeof renderProfileBadges === "function") renderProfileBadges();
  // il numero dei match si vede già dalla home, senza aprire Incontri
  if (Number.isFinite(Number(c.match))) {
    meet.match = Number(c.match);
    const mc = $("#meetMatchCount");
    if (mc) mc.textContent = String(meet.match);
  }
  if (Array.isArray(c.matchIds)) meet.matchIds = c.matchIds.map(String);
  meetBadgeDaIds(meet.matchIds || []);
  // v702: il riassunto fuori dalla cartella "I tuoi progressi" e il pallino Match in basso
  const sum = $("#profFoldSum");
  if (sum) sum.textContent = `${lv.nome || "Curioso"} · ${c.punti || 0} pt · ${lv.prossimo ? `ti mancano ${lv.mancano} pt per ${lv.prossimo}` : "livello massimo"}`;
  const mis = $("#clubMissions");
  if (mis) {
    mis.innerHTML = (c.missioni || []).map((m) => `<button class="club-mis ${m.fatto >= m.obiettivo ? "done" : ""}" type="button" data-club-m="${m.id}">
      <span class="cm-t">${m.fatto >= m.obiettivo ? "✓" : m.fatto}</span>
      <span class="cm-x"><b>${esc(m.testo)}</b><span>${Math.min(m.fatto, m.obiettivo)}/${m.obiettivo} · +${m.punti} pt</span></span>
    </button>`).join("");
    mis.querySelectorAll("[data-club-m]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.clubM === "evento") { box.scrollIntoView({ block: "start" }); $("#meetEntry")?.scrollIntoView({ block: "center" }); return; }
        meetOpen();
      };
    });
  }
}

// la missione del giorno si ricorda anche sul profilo
function clubBadgeHtml() {
  if (!clubDati || !clubDati.livello) return "";
  return `<span class="badge club-badge">⭐ ${esc(clubDati.livello.nome)} · ${clubDati.punti} pt</span>`;
}

// v702: la zona Match ha due schede: Persone (le card) e Chat (i match con cui parlare)
function meetMostraTab(chat) {
  const deck = $("#meetDeck"), az = $("#meetActions"), ban = $("#meetBanner"), chats = $("#meetChatList");
  const db = $("#meetDeckBtn"), cb = $("#meetChatsBtn");
  if (db) db.classList.toggle("on", !chat);
  if (cb) cb.classList.toggle("on", chat);
  if (chats) chats.hidden = !chat;
  if (deck) deck.hidden = chat;
  if (az) az.hidden = chat || !meet.corrente || !meet.persone.length;
  if (ban) ban.hidden = chat || !ban.innerHTML;
  if (chat) {
    const n = $("#meetChatN");
    if (n) n.textContent = String((meet.chats && meet.chats.length) || meet.match || 0);
    meetPaintChats();
  }
}

async function meetPaintChats(riprova) {
  const box = $("#meetChatList");
  if (!box || !device) return;
  const n = $("#meetChatN");
  if (n && meet.chats) n.textContent = String(meet.chats.length);
  if (!box.querySelector(".match-row")) box.innerHTML = `<p class="hint">Carico le chat…</p>`;
  try {
    const d = await api("/meet/matches?device=" + encodeURIComponent(device));
    const list = d.matches || [];
    meet.chats = list;
    if (Number.isFinite(Number(d.conteggio))) meet.match = Number(d.conteggio);
    if (n) n.textContent = String(list.length);
    meetBadgeDaIds(list.map((x) => x.id));
    if (!list.length) {
      box.innerHTML = `<div class="meet-empty-ico">💬</div><b>Ancora nessuna chat</b><span>Quando fai match, qui trovi la conversazione con l'altra persona. Tocca Persone per cominciare.</span>`;
      return;
    }
    box.innerHTML = list.map((m) => `<button class="match-row" type="button" data-mchat="${esc(m.id)}">
      ${meetAvatar(m)}
      <span class="mr-id"><b>${esc(m.name)}${m.age ? `, ${m.age}` : ""}</b><span>${m.lastText ? esc(m.lastText) : m.insieme ? "Avete scelto la stessa idea" : "Ditevi qualcosa"}</span></span>
      ${m.insieme ? `<span class="mr-dot">💡</span>` : ""}<span class="mr-go" aria-hidden="true">›</span></button>`).join("");
    box.querySelectorAll("[data-mchat]").forEach((b) => {
      b.onclick = () => {
        const m = list.find((x) => x.id === b.dataset.mchat);
        if (m) meetChatOpen(m);
      };
    });
  } catch {
    // un errore di rete non deve far sembrare che le chat siano zero:
    // resta il numero vero finché non arriva il dato nuovo
    const vero = (meet.chats && meet.chats.length) || Number(meet.match) || 0;
    if (n) n.textContent = String(vero);
    if (!box.querySelector(".match-row")) {
      box.innerHTML = `<p class="hint">Non riesco a caricare le chat. Riprovo tra un attimo…</p>`;
      if (!riprova) setTimeout(() => { const b2 = $("#meetChatList"); if (b2 && !b2.hidden) meetPaintChats(true); }, 1800);
    }
  }
}

function meetOpen() {
  if (typeof person === "undefined" || !person) {
    openRegister();
    toast("Prima entra: poi puoi conoscere le persone.");
    return;
  }
  show("meet");
  // appena apri Incontri, i match che c'erano sono visti: il pallino sparisce
  if (Array.isArray(meet.matchIds)) meetSegnaVisti(meet.matchIds);
  meetAggiornaBadge(0);
  meetMostraTab(false);
  meetChipsInteressi();
  meetPaintKm();
  const sn = $("#meetScartatiN"); if (sn) sn.textContent = String(meet.scartati || 0);
  if (!meet.loaded) meetLoad();
  const pos = (typeof myPos !== "undefined" && myPos) || (typeof lastPos === "function" ? lastPos() : null);
  if (!pos && typeof locate === "function") {
    locate().then((p) => { if (p) meetLoad(); }).catch(() => {});
  }
  clubLoad();
}

(function initMeet() {
  const entry = $("#meetEntry");
  if (entry) entry.onclick = meetOpen;
  const km = $("#meetKm");
  if (km) km.querySelectorAll("[data-km]").forEach((b) => {
    b.onclick = () => { meet.km = Number(b.dataset.km) || 0; meetSave(); meetPaintKm(); meetLoad(); };
  });
  const like = $("#meetLike"); if (like) like.onclick = meetLike;
  const pass = $("#meetPass"); if (pass) pass.onclick = meetPass;
  const lista = $("#meetMatchesBtn"); if (lista) lista.onclick = () => meetMostraTab(true);
  const deckBtn = $("#meetDeckBtn"); if (deckBtn) deckBtn.onclick = () => meetMostraTab(false);
  const chatsBtn = $("#meetChatsBtn"); if (chatsBtn) chatsBtn.onclick = () => meetMostraTab(true);
  const resetBtn = $("#meetResetBtn"); if (resetBtn) resetBtn.onclick = () => { if (typeof meetRicomincia === "function") meetRicomincia(); };
  const scartBtn = $("#meetScartatiBtn"); if (scartBtn) scartBtn.onclick = () => { if (typeof apriScartati === "function") apriScartati(); };
  const form = $("#mchatForm"); if (form) form.onsubmit = meetSendChat;
  const mIn = $("#mchatInput");
  if (mIn) mIn.addEventListener("input", () => { mIn.style.height = "auto"; mIn.style.height = Math.min(120, mIn.scrollHeight) + "px"; });
  // appena l'app è pronta, il club si fa vedere
  setTimeout(clubLoad, 1400);
})();
