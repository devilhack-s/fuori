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
};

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
    meet.interessati = Number(d.interessati) || 0;
    meet.scelto = 0;
    meet.loaded = true;
    meetChipsInteressi();
    meetPaintKm();
    if (typeof meetPaintBanner === "function") meetPaintBanner();
    const badge = $("#meetMatchCount");
    if (badge) badge.textContent = String(meet.match);
    const entry = $("#meetBadge");
    if (entry) { entry.textContent = String(meet.match); entry.hidden = !meet.match; }
    meetPaintCard();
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
    <span>Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao.</span>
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
  const foto = p.photo
    ? `<img class="mc-foto" src="${esc(p.photo)}" alt="${esc(p.name)}" loading="eager" decoding="async">`
    : `<div class="mc-foto mc-noimg"><span>${esc((p.name || "?").slice(0, 1).toUpperCase())}</span></div>`;
  const comuni = (p.shared || []).length
    ? `<div class="mc-shared"><span>In comune</span>${p.shared.map((x) => `<b>${esc(x)}</b>`).join("")}</div>`
    : `<p class="mc-noshared">Nessun interesse in comune: a volte basta un ciao.</p>`;
  deck.innerHTML = `<article class="meet-card" id="meetCard">
    ${foto}
    <div class="mc-veil"></div>
    ${p.verified ? `<span class="mc-ver" title="Viso verificato">✓</span>` : ""}
    <div class="mc-info">
      <h3>${esc(p.name)}${p.age ? `, ${p.age}` : ""}</h3>
      <p class="mc-dove">📍 ${esc(meetDove(p) || "Zona Catania")}</p>
      ${p.bio ? `<p class="mc-bio">${esc(p.bio)}</p>` : ""}
      ${comuni}
      ${(p.interests || []).length ? `<p class="mc-int">Gli piace: ${esc(p.interests.slice(0, 5).join(" · "))}</p>` : ""}
    </div>
  </article>`;
  // trascina la card: a sinistra passi, a destra dici ciao
  const card = $("#meetCard");
  if (card) {
    let x0 = null;
    card.addEventListener("pointerdown", (e) => { x0 = e.clientX; card.classList.add("dragging"); });
    card.addEventListener("pointerup", (e) => {
      card.classList.remove("dragging");
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (dx > 70) meetLike();
      else if (dx < -70) meetPass();
    });
    card.addEventListener("pointercancel", () => { x0 = null; card.classList.remove("dragging"); });
  }
}

function meetNext() {
  meet.scelto++;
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
    <div class="mw-actions">
      <button class="btn ghost" type="button" id="mwChat">Scriviti</button>
      <button class="btn primary" type="button" id="mwCrea" hidden>Organizza insieme</button>
    </div>`;
  box.querySelectorAll("[data-idea]").forEach((b) => {
    b.onclick = () => meetChooseIdea(b.dataset.idea, p);
  });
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

async function meetChooseIdea(id, p) {
  try {
    const d = await api("/meet/idea", { method: "POST", body: JSON.stringify({ device, target: p.id, idea: id }) });
    document.querySelectorAll(".mw-idea").forEach((b) => b.classList.toggle("on", b.dataset.idea === id));
    meetPaintWinStato(p, d.mine || id, d.theirs || "", d.shared ? id : "");
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Non riesco a salvare l'idea.");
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
  meet.chat = { target: p.id, timer: null, last: 0, person: p };
  const name = $("#mchatName");
  if (name) name.textContent = p.name || "Chat";
  const sub = $("#mchatSub");
  if (sub) sub.textContent = "Match FUORI";
  const ava = $("#mchatAva");
  if (ava) ava.innerHTML = meetAvatar(p).replace(/^<span[^>]*>/, "").replace(/<\/span>$/, "");
  const body = $("#mchatBody");
  if (body) body.innerHTML = `<p class="hint">Carico i messaggi…</p>`;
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
  try {
    const d = await api(`/meet/chat?device=${encodeURIComponent(device)}&target=${encodeURIComponent(c.target)}&after=${c.last}`);
    const nuovi = d.messaggi || [];
    const box = $("#mchatBody");
    if (!box) return;
    if (!nuovi.length && !box.querySelector(".mchat-b")) {
      box.innerHTML = `<div class="mchat-hint">Rompi il ghiaccio: raccontatevi l'ultima cosa bella che avete fatto.</div>`;
    }
    if (nuovi.length) box.querySelectorAll(".hint,.mchat-hint").forEach((x) => x.remove());
    for (const m of nuovi) {
      c.last = Math.max(c.last, m.at);
      const el = document.createElement("div");
      el.className = "mchat-b " + (m.mine ? "mine" : "theirs");
      el.innerHTML = `${esc(m.text)}<span>${new Date(m.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span>`;
      box.appendChild(el);
    }
    if (nuovi.length) box.scrollTop = box.scrollHeight;
  } catch {}
}

async function meetSendChat(e) {
  e.preventDefault();
  const inp = $("#mchatInput");
  const c = meet.chat;
  const testo = (inp && inp.value || "").trim();
  if (!testo || !c.target) return;
  if (inp) inp.value = "";
  try {
    await api("/meet/chat", { method: "POST", body: JSON.stringify({ device, target: c.target, text: testo }) });
    await meetChatPolla();
    clubLoad();
  } catch (err) {
    toastErr(err && err.message ? err.message : "Messaggio non inviato.");
  }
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
    const eb = $("#meetBadge");
    if (eb) { eb.textContent = String(meet.match); eb.hidden = !meet.match; }
    const mc = $("#meetMatchCount");
    if (mc) mc.textContent = String(meet.match);
  }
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

function meetOpen() {
  if (typeof person === "undefined" || !person) {
    openRegister();
    toast("Prima entra: poi puoi conoscere le persone.");
    return;
  }
  show("meet");
  meetChipsInteressi();
  meetPaintKm();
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
  const lista = $("#meetMatchesBtn"); if (lista) lista.onclick = meetListMatches;
  const form = $("#mchatForm"); if (form) form.onsubmit = meetSendChat;
  // appena l'app è pronta, il club si fa vedere
  setTimeout(clubLoad, 1400);
})();
