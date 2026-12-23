/* ---------- mappa: io, chi c'è intorno, gli eventi ---------- */
const CAT_EMOJI = {
  sport: "🏃", sociale: "👥", cinema: "🎬", musica: "🎵", serate: "🌙", giochi: "🎲",
  creativita: "🎨", natura: "🌿", benessere: "🧘", lingue: "🗣️", tech: "💻",
  animali: "🐾", volontariato: "🤝", viaggi: "🧭",
};

/* icone di categoria stilizzate: tratto elegante, un gradiente per genere */
const CAT_ICON = {
  sport: { g: ["#ff9a3d", "#ff5d3d"], p: `<path d="M3 12.5h4l2.2-5.2 4 10.4 2.2-5.2H21"/>` },
  sociale: { g: ["#5ac8fa", "#2f7bff"], p: `<circle cx="9" cy="8" r="3.4"/><path d="M3.5 19.5c.8-3.2 2.9-4.8 5.5-4.8s4.7 1.6 5.5 4.8"/><circle cx="16.5" cy="8.5" r="2.7"/><path d="M15.5 14.8c2.5.2 4.2 1.7 5 4.7"/>` },
  cinema: { g: ["#e9b8ff", "#c084fc"], p: `<rect x="2.9" y="4.9" width="18.2" height="14.2" rx="3"/><path d="M7.5 4.9v14.2M16.5 4.9v14.2"/><path d="M11 8.7l4.4 3.3-4.4 3.3Z"/>` },
  musica: { g: ["#ff5da2", "#c9184a"], p: `<path d="M9 18.2V6.5l11-2.3V15"/><circle cx="6.8" cy="18.2" r="2.6"/><circle cx="17.8" cy="15" r="2.6"/>` },
  serate: { g: ["#ffd166", "#ff9e2c"], p: `<path d="M20 14.2A8.6 8.6 0 1 1 9.8 3.8a7.2 7.2 0 0 0 10.2 10.4Z"/><path d="M17.5 3.5v3M16 5h3"/>` },
  giochi: { g: ["#4ade80", "#16a34a"], p: `<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="8.8" cy="8.8" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.2" cy="8.8" r="1.25" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none"/><circle cx="8.8" cy="15.2" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.2" cy="15.2" r="1.25" fill="currentColor" stroke="none"/>` },
  creativita: { g: ["#ff7ad9", "#a855f7"], p: `<path d="M12 3.2 13.9 8.1l4.9 1.9-4.9 1.9L12 16.8l-1.9-4.9L5.2 10l4.9-1.9Z"/><path d="M18.6 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/>` },
  natura: { g: ["#bbf7d0", "#4ade80"], p: `<path d="M5 19.5C5 10.8 11 4.8 20 4.2c0 9-6 15.3-14.5 15.3"/><path d="M5 19.5c2.8-6.4 7-10 12.5-12"/><path d="M14 9.5c1.2 1.2 1.2 3 0 4.2"/>` },
  benessere: { g: ["#e0f2fe", "#7dd3fc"], p: `<path d="M12 19c-4.5-1.8-7-5.2-7.5-9.8 4.3.6 6.7 2.4 7.5 5.4.8-3 3.2-4.8 7.5-5.4-.5 4.6-3 8-7.5 9.8Z"/><path d="M12 19v-4.4"/><circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none"/>` },
  lingue: { g: ["#fbbf24", "#f97316"], p: `<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>` },
  tech: { g: ["#67e8f9", "#6366f1"], p: `<path d="M8 6 3.5 12 8 18M16 6l4.5 6L16 18M13.5 4.5l-3 15"/>` },
  animali: { g: ["#fda4af", "#e11d63"], p: `<ellipse cx="12" cy="15.5" rx="4.6" ry="3.8"/><circle cx="5.6" cy="9.5" r="1.9"/><circle cx="9.6" cy="6.8" r="1.9"/><circle cx="14.4" cy="6.8" r="1.9"/><circle cx="18.4" cy="9.5" r="1.9"/>` },
  volontariato: { g: ["#99f6e4", "#2dd4bf"], p: `<circle cx="12" cy="8.1" r="3"/><path d="M7.6 19.6c.4-3.1 2.1-4.7 4.4-4.7s4 1.6 4.4 4.7"/><circle cx="5" cy="11.4" r="2.2"/><path d="M1.9 18.9c.3-2.5 1.5-3.9 3.1-3.9"/><circle cx="19" cy="11.4" r="2.2"/><path d="M22.1 18.9c-.3-2.5-1.5-3.9-3.1-3.9"/>` },
  viaggi: { g: ["#5eead4", "#0d9488"], p: `<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5 13 13l-4.5 2.5L11 11Z"/>` },
};

let catIconSeq = 0;
function catIcon(id) {
  const d = CAT_ICON[id] || CAT_ICON.natura;
  // id sempre diverso: due icone uguali nella pagina non si rubano il colore
  const gid = "cg-" + String(id || "x").replace(/[^a-z0-9]/gi, "") + "-" + (++catIconSeq);
  return `<svg class="cat-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="url(#${gid})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${d.g[0]}"/><stop offset="1" stop-color="${d.g[1]}"/></linearGradient></defs>${d.p}</svg>`;
}

let lmap = null;
let mapLayer = null;
let mapTimer = null;
let mapRosterId = null;
let mapEvents = [];
let mapShare = localStorage.getItem("fuori.mapShare") === "1";

function mapIcon(cls, html) {
  const size = cls === "mk-me" ? 18 : cls === "mk-event" ? 40 : 22;
  return window.L.divIcon({
    className: "mkraw",
    html: `<div class="mk ${cls}">${html}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function awayText(m) {
  if (!Number.isFinite(m)) return "";
  if (m < 950) return t("map.away", { n: Math.max(20, Math.round(m / 10) * 10) });
  return t("map.awayKm", { n: (m / 1000).toFixed(1).replace(".", ",") });
}

function personPopup(p) {
  const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
  const face = p.photo ? `<img src="${esc(p.photo)}" alt="">` : `<span>${ini}</span>`;
  const meta = [p.age ? String(p.age) : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null]
    .filter(Boolean).join(" · ");
  const kw = (p.keywords || []).map((k) => `<span>${esc(typeof k === "string" ? k : k.it || "")}</span>`).join("");
  return `<div class="map-pop">
    <div style="display:flex;gap:9px;align-items:center">
      <div class="mk mk-person" style="position:static;border-radius:50%;overflow:hidden">${face}</div>
      <div><b>${esc(p.name)}</b><div class="mt" style="color:#8a8a8a;font-size:11.5px">${esc(meta)}</div></div>
    </div>
    ${kw ? `<div class="kw">${kw}</div>` : ""}
    ${p.bio ? `<div>${esc(p.bio.slice(0, 110))}</div>` : ""}
    <div style="color:#8a8a8a;font-size:11px;margin-top:6px">${esc(awayText(p.distance))}</div>
  </div>`;
}

function eventPopup(ev) {
  return `<div class="map-pop">
    <div><b>${esc(ev.title)}</b></div>
    <div style="color:#9a9a9a;font-size:11.5px">${esc(fmtWhen(prossimaVolta(ev)))} · ${esc(luogoDi(ev))}</div>
    <div style="color:#9a9a9a;font-size:11.5px;margin-top:2px">${esc(awayText(ev.distance))} · ${esc(t("detail.capacity", { joined: ev.joined || 0, cap: ev.capacity }))}</div>
    <button class="go go-open" data-open-ev="${esc(ev.id)}">Apri l'evento e partecipa ›</button>
    <button class="go" data-roster="${esc(ev.id)}">${esc(t("map.who"))} ›</button>
    <button class="go" data-dir="${esc(ev.id)}">${esc(t("dir.btn"))} ↗</button>
  </div>`;
}

let mapFitted = false;
// quali eventi far vedere sulla mappa: tutti, solo i preferiti, o quelli scelti a mano
let mapFiltro = (() => {
  const v = localStorage.getItem("fuori.mapFiltro");
  return ["tutti", "preferiti", "scelti", "interessi"].includes(v) ? v : "tutti";
})();
let mapScelti = (() => {
  try { const v = JSON.parse(localStorage.getItem("fuori.mapScelti") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
})();
let mapTuttiEv = [];

// cosa gli piace davvero: dal profilo, o da quello che ha scelto durante la registrazione
function mieiGusti() {
  const dalProfilo = person && Array.isArray(person.interests) ? person.interests : [];
  const scelti = Array.isArray(onb?.interests) ? onb.interests : [];
  const lista = (dalProfilo.length ? dalProfilo : scelti).map((x) => String(x).toLowerCase().trim());
  return [...new Set(lista.filter(Boolean))];
}

// un evento "fa per lui" se l'attività è una delle sue, o se la sua passione si legge nel titolo
function eventoNeiGusti(ev, gusti) {
  const att = String(ev.activity || "").toLowerCase().trim();
  if (att && gusti.includes(att)) return true;
  const testo = `${ev.title || ""} ${ev.activity || ""} ${ev.description || ""}`.toLowerCase();
  return gusti.some((g) => g.length > 2 && testo.includes(g));
}

function eventiSullaMappa(tutti) {
  // un evento senza coordinate non può stare sulla mappa: se lo contassi,
  // direi "4 eventi" e poi non ne disegnerei nessuno
  tutti = tutti.filter((ev) => ev && Number.isFinite(Number(ev.lat)) && Number.isFinite(Number(ev.lng)));
  if (mapFiltro === "preferiti") return tutti.filter((ev) => savedIds.includes(ev.id));
  if (mapFiltro === "scelti") return tutti.filter((ev) => mapScelti.includes(ev.id));
  if (mapFiltro === "interessi") {
    const gusti = mieiGusti();
    if (!gusti.length) return tutti;
    return tutti.filter((ev) => eventoNeiGusti(ev, gusti));
  }
  return tutti;
}

function dipingiFiltro() {
  const box = $("#mapFiltro");
  if (box) box.querySelectorAll("[data-mf]").forEach((b) => b.classList.toggle("on", b.dataset.mf === mapFiltro));
  const conta = $("#mapConta");
  if (conta) {
    const n = eventiSullaMappa(mapTuttiEv).length;
    // con uno solo si parla al singolare: "1 evento", non "1 eventi"
    const quanti = (chiave, uno) => (n === 1 ? t(uno) : t(chiave, { n }));
    conta.textContent =
      mapFiltro === "preferiti"
        ? n ? quanti("map.contaPreferiti", "map.contaPreferitiUno") : t("map.contaNoPreferiti")
        : mapFiltro === "scelti"
          ? n ? t("map.contaScelti", { n }) : t("map.contaNoScelti")
          : mapFiltro === "interessi"
            ? !mieiGusti().length
              ? t("map.noInteressi")
              : n ? quanti("map.contaInteressi", "map.contaInteressiUno") : t("map.contaNoInteressi")
            : n ? quanti("map.contaTutti", "map.contaTuttiUno") : t("map.contaNessuno");
  }
}

function cambiaFiltroMappa(nuovo, taci) {
  mapFiltro = nuovo;
  localStorage.setItem("fuori.mapFiltro", mapFiltro);
  if (mapFiltro === "preferiti" && !savedIds.length && !taci) toast(t("map.noPreferiti"));
  if (mapFiltro === "scelti" && !mapScelti.length && !taci) return void apriSceltaMappa();
  // senza sapere cosa gli piace non posso filtrare niente: glielo chiedo subito
  if (mapFiltro === "interessi" && !mieiGusti().length && !taci) {
    toast(t("map.noInteressi"));
    openInterests();
  }
  dipingiFiltro();
  mapFitted = false;
  refreshMap();
}

async function apriSceltaMappa() {
  show("mapScelta");
  const box = $("#mapSceltaList");
  if (!box) return;
  box.innerHTML = `<p class="muted">Un attimo…</p>`;
  if (!mapTuttiEv.length) await refreshMap();
  const lista = mapTuttiEv.slice().sort((a, b) => prossimaVolta(a) - prossimaVolta(b));
  box.innerHTML = lista.length
    ? lista
        .map(
          (ev) => `<label class="map-scelta-riga"><input type="checkbox" value="${esc(ev.id)}"${
            mapScelti.includes(ev.id) ? " checked" : ""
          }><span class="ms-emoji">${catIcon(ev.category)}</span><span class="ms-txt"><b>${esc(
            ev.title
          )}</b><span>${esc(fmtWhen(prossimaVolta(ev)))} · ${esc(luogoDi(ev))}</span></span></label>`
        )
        .join("")
    : `<p class="muted">Nessun evento in programma adesso.</p>`;
}

function drawMap(base, pos, data) {
  if (!lmap) return;
  if (mapLayer) { mapLayer.clearLayers(); } else { mapLayer = window.L.layerGroup().addTo(lmap); }
  const punti = [];
  if (pos) punti.push([pos.lat, pos.lng]);
  if (pos) {
    window.L.marker([pos.lat, pos.lng], { icon: mapIcon("mk-me", ""), keyboard: false })
      .bindPopup(`<div class="map-pop"><b>${esc(t("map.you"))}</b></div>`)
      .addTo(mapLayer);
  }
  for (const p of data.people || []) {
    const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
    const face = p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<span>${ini}</span>`;
    punti.push([p.lat, p.lng]);
    window.L.marker([p.lat, p.lng], { icon: mapIcon("mk-person", face), keyboard: false })
      .bindPopup(personPopup(p), { maxWidth: 240 })
      .addTo(mapLayer);
  }
  mapTuttiEv = data.events || [];
  const visibili = eventiSullaMappa(mapTuttiEv);
  mapEvents = visibili;
  dipingiFiltro();
  const puntiEventi = [];
  for (const ev of visibili) {
    const emoji = catIcon(ev.category);
    const n = ev.joined || 0;
    puntiEventi.push([Number(ev.lat), Number(ev.lng)]);
    punti.push([Number(ev.lat), Number(ev.lng)]);
    window.L.marker([Number(ev.lat), Number(ev.lng)], { icon: mapIcon("mk-event", `${emoji}${n ? `<span class="n">${n}</span>` : ""}`), keyboard: false })
      .bindPopup(eventPopup(ev), { maxWidth: 260 })
      .on("popupopen", (e) => {
        // il pulsante dentro la bolla apre l'evento vero: dettagli e "Partecipo"
        const el = e.popup.getElement();
        if (!el) return;
        el.querySelectorAll("[data-open-ev]").forEach((b) => {
          b.onclick = () => {
            hide("mapSheet");
            openDetail(b.dataset.openEv);
          };
        });
      })
      .addTo(mapLayer);
  }
  aggiornaTemaMappa();
  // la prima volta li faccio stare tutti dentro lo schermo, anche quelli lontani
  if (!mapFitted) {
    mapFitted = true;
    try {
      // con gli eventi in mappa, la mappa li inquadra tutti: così non dice
      // "4 eventi" lasciandoli fuori dallo schermo
      if (puntiEventi.length) {
        lmap.fitBounds(puntiEventi, { padding: [46, 46], maxZoom: 14, animate: false });
      } else if (pos) {
        lmap.setView([pos.lat, pos.lng], 14, { animate: false });
      } else if (lastPos()) {
        const lp = lastPos();
        lmap.setView([lp.lat, lp.lng], 13, { animate: false });
      } else if (centroEventi()) {
        const c = centroEventi();
        lmap.setView([c.lat, c.lng], 10, { animate: false });
      } else {
        lmap.setView([37.5, 14.0], 7, { animate: false });
      }
    } catch {}
  }
  paintMapScope();
}

let mapWarned = false;

function lastPos() {
  try {
    const p = JSON.parse(localStorage.getItem("fuori.pos") || "null");
    if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Date.now() - Number(p.at || 0) < 7 * 86400e3) return { lat: p.lat, lng: p.lng };
  } catch {}
  return null;
}

// senza GPS la mappa parte dagli eventi che conosci già, non da Roma:
// altrimenti dice "nessun evento" mentre in home ce ne sono quattro
function centroEventi() {
  const punti = (events || []).map((e) => eventPos(e)).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (!punti.length) return null;
  const somma = punti.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: somma.lat / punti.length, lng: somma.lng / punti.length };
}

async function refreshMap({ pos, warn = false } = {}) {
  if (!lmap) return;
  // la mappa segue dove sei DAVVERO: GPS ora, altrimenti ultima posizione
  // salvata, altrimenti la zona degli eventi. Mai Roma per abitudine.
  const here = pos === undefined ? myPos : pos;
  const base = here || lastPos() || centroEventi() || { lat: 37.5, lng: 14.0 };
  if (!here && warn && !mapWarned) { mapWarned = true; toast(t("map.needPos")); }
  // col GPS vale il raggio scelto; senza GPS mostro la zona degli eventi
  const r = here ? (radiusKm || 300) : 300;
  try {
    const data = await api(`/map?device=${encodeURIComponent(device)}&lat=${base.lat}&lng=${base.lng}&r=${r}`);
    drawMap(base, here, data);
  } catch {
    toastErr(t("map.noLib"));
  }
}

async function applyRadius() {
  const range = $("#radiusRange");
  radiusKm = Number(range?.value) || 0;
  localStorage.setItem("fuori.radius", String(radiusKm));
  if (radiusKm > 0 && !myPos) {
    const p = await locate();
    if (!p) {
      toastErr(t("radius.needPos"));
      radiusKm = 0;
      if (range) range.value = "0";
      localStorage.setItem("fuori.radius", "0");
    } else {
      useMyPosition(p, { force: true });
      startGeoWatch();
    }
  }
  updateRadiusLabel();
  // numeri della matrice e lista guardano lo stesso raggio: la mappa resta d'accordo
  contiChiesti = false;
  loadConti();
  renderList();
  if (lmap) refreshMap();
}

let leafletLoading = null;

// la mappa pesa: la scarichiamo solo quando serve davvero
function loadLeaflet() {
  if (window.L) return Promise.resolve(true);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((resolve) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `/vendor/leaflet.css?v=${VERSION}`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `/vendor/leaflet.js?v=${VERSION}`;
    js.onload = () => resolve(true);
    js.onerror = () => { leafletLoading = null; resolve(false); };
    document.head.appendChild(js);
  });
  return leafletLoading;
}

async function openMap() {
  mapFitted = false;
  show("mapSheet");
  const box = $("#mapCanvas");
  if (!window.L) {
    if (box) box.innerHTML = `<p class="muted" style="padding:16px">${esc(t("map.loading"))}</p>`;
    await loadLeaflet();
  }
  if (!window.L) {
    if (box) box.innerHTML = `<p class="muted" style="padding:16px">${esc(t("map.noLib"))}</p>`;
    return;
  }
  const chk = $("#mapShare");
  if (chk) chk.checked = mapShare;
  if (!lmap) {
    if (box) box.innerHTML = "";
    lmap = window.L.map(box, { zoomControl: true, attributionControl: true, preferCanvas: false, minZoom: 2, worldCopyJump: true });
    lmap.on("zoomend", () => paintMapScope());
    aggiornaTemaMappa();
    // la mappa appare subito, poi si sposta su di te appena arriva la posizione
    // si parte dalla tua ultima zona nota, mai dalla Sicilia di default
    const lp = lastPos();
    if (lp) lmap.setView([lp.lat, lp.lng], 13);
    else if (myPos) lmap.setView([myPos.lat, myPos.lng], 13);
    else if (centroEventi()) { const c = centroEventi(); lmap.setView([c.lat, c.lng], 10); }
    else lmap.setView([37.5, 14.0], 7);
  }
  setTimeout(() => { try { lmap.invalidateSize(); } catch {} }, 250);
  // prima disegno gli eventi con quello che so già; il GPS lavora dopo
  await refreshMap();
  locate().then(async (pos) => {
    if (!pos) {
      if (!mapWarned) { mapWarned = true; toast(t("map.needPos")); }
      return;
    }
    useMyPosition(pos, { force: true });
    if (mapShare && person) {
      try { await api("/map/ping", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng, on: true }) }); } catch {}
    }
    if (!$("#mapSheet")?.hidden) await refreshMap({ pos });
    // DOPO il disegno centro su di te, ma solo se non ci sono eventi da mostrare:
    // con gli eventi la mappa resta inquadrata su di loro.
    try {
      if (!$("#mapSheet")?.hidden && !mapEvents.length) {
        lmap.setView([pos.lat, pos.lng], 15, { animate: false });
        mapFitted = true;
        paintMapScope();
      }
    } catch {}
  });
  clearInterval(mapTimer);
  mapTimer = setInterval(() => { if (!$("#mapSheet")?.hidden) refreshMap(); }, 60000);
}

async function toggleMapShare(on) {
  mapShare = Boolean(on);
  localStorage.setItem("fuori.mapShare", mapShare ? "1" : "0");
  if (!mapShare) {
    try { await api("/map/ping", { method: "POST", body: JSON.stringify({ device, on: false }) }); } catch {}
    await refreshMap();
    return;
  }
  if (!person) { toast(t("map.needPos")); openRegister(); return; }
  const pos = await locate();
  if (!pos) { toast(t("map.needPos")); $("#mapShare").checked = false; mapShare = false; localStorage.setItem("fuori.mapShare", "0"); return; }
  try {
    await api("/map/ping", { method: "POST", body: JSON.stringify({ device, lat: pos.lat, lng: pos.lng, on: true }) });
  } catch { toast(t("map.noLib")); }
  await refreshMap({ pos });
}

function dirOptions(ev) {
  const hasGeo = Number.isFinite(ev.lat) && Number.isFinite(ev.lng);
  const city = ev.city || "Catania";
  // se il posto contiene già la città non la ripeto
  const addr = new RegExp(city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(ev.place)
    ? ev.place
    : `${ev.place}, ${city}`;
  const q = hasGeo ? `${ev.lat},${ev.lng}` : `${addr}, Italia`;
  const enc = encodeURIComponent(q);
  const encAddr = encodeURIComponent(addr);
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const list = [];

  if (ios) {
    list.push({ ic: "🧭", label: t("dir.apple"), url: `https://maps.apple.com/?daddr=${enc}&dirflg=d` });
  }
  list.push({ ic: "📍", label: t("dir.google"), url: `https://www.google.com/maps/dir/?api=1&destination=${enc}&travelmode=driving` });
  list.push({
    ic: "🚗",
    label: t("dir.waze"),
    url: hasGeo
      ? `https://waze.com/ul?ll=${ev.lat}%2C${ev.lng}&navigate=yes&zoom=17`
      : `https://waze.com/ul?q=${encAddr}&navigate=yes`,
  });
  if (android) {
    // geo: fa scegliere al telefono tra le app di mappe installate
    list.push({
      ic: "🗺️",
      label: t("dir.other"),
      url: hasGeo ? `geo:${ev.lat},${ev.lng}?q=${ev.lat},${ev.lng}(${encodeURIComponent(ev.place)})` : `geo:0,0?q=${encAddr}`,
      geo: true,
    });
  }
  return { list, addr };
}

function openDirections(ev) {
  if (!ev) return;
  const { list, addr } = dirOptions(ev);
  const where = $("#dirWhere");
  if (where) {
    const hasCity = new RegExp(String(ev.city || "Catania").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(ev.place);
    where.textContent = hasCity ? ev.place : `${ev.place}, ${ev.city || "Catania"}`;
  }
  const box = $("#dirList");
  if (!box) return;
  box.innerHTML =
    list
      .map(
        (o) =>
          `<a href="${esc(o.url)}"${o.geo ? "" : ' target="_blank" rel="noopener"'}><span class="ic">${o.ic}</span><span>${esc(o.label)}</span></a>`
      )
      .join("") +
    `<button type="button" data-copy="${esc(addr)}"><span class="ic">📋</span><span>${esc(t("dir.copy"))}<span class="sm">${esc(addr)}</span></span></button>`;
  box.querySelectorAll("[data-copy]").forEach((b) => {
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        toast(t("dir.copied"));
      } catch {
        toast(b.dataset.copy);
      }
    };
  });
  show("directions");
}

let rosterPeople = [];

async function openRoster(id) {
  mapRosterId = id;
  $("#rosterTitle").textContent = t("map.rosterTitle");
  $("#rosterSub").textContent = "";
  $("#rosterBody").innerHTML = `<p class="muted">${esc(t("chat.loading"))}</p>`;
  show("roster");
  try {
    const d = await api(`/events/${encodeURIComponent(id)}?device=${encodeURIComponent(device)}`);
    const ev = d.event;
    $("#rosterTitle").textContent = ev.title;
    $("#rosterSub").textContent = `${t("map.rosterSub", { n: ev.joined || 0, cap: ev.capacity })} · ${fmtWhen(prossimaVolta(ev))}`;
    const people = (d.people || []).filter((p) => p.status !== "pending");
    rosterPeople = people;
    $("#rosterBody").innerHTML = people.length
      ? people.map((p, i) => rosterRow(p, i)).join("")
      : `<p class="muted">${esc(t("map.rosterEmpty"))}</p>`;
    $("#rosterBody").querySelectorAll("[data-roster-person]").forEach((b) => {
      b.onclick = () => openPerson(rosterPeople[Number(b.dataset.rosterPerson)]);
    });
  } catch {
    // v702: l'evento non c'è più: lo tolgo dalla mappa, così non ci si torna a sbattere
    mapTuttiEv = (mapTuttiEv || []).filter((x) => x.id !== id);
    if (typeof eventoNonPiu === "function") eventoNonPiu(id);
    $("#rosterSub").textContent = "";
    $("#rosterBody").innerHTML = `<p class="muted">Questo evento non c'è più: l'ho tolto dalla mappa.</p>`;
  }
}

function rosterRow(p, i) {
  const ini = esc((p.name || "?").slice(0, 1).toUpperCase());
  const face = p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : `<span class="ini">${ini}</span>`;
  const meta = [p.age ? String(p.age) : null, p.sex === "f" ? t("reg.sexF") : p.sex === "m" ? t("reg.sexC") : null]
    .filter(Boolean).join(" · ");
  const kw = (p.interests || []).slice(0, 3).map((k) => `<span>${esc(typeof k === "string" ? k : k.it || "")}</span>`).join("");
  const line = p.bio || p.done || p.lookingFor || "";
  // ogni riga e' un pulsante: si tocca e si apre la sua scheda
  return `<button class="who" type="button" data-roster-person="${i == null ? 0 : i}">
    ${face}
    <div>
      <div class="nm">${esc(p.name)}${meta ? ` <span class="mt">· ${esc(meta)}</span>` : ""}</div>
      ${kw ? `<div class="kw">${kw}</div>` : ""}
      ${line ? `<div class="mt">${esc(String(line).slice(0, 110))}</div>` : ""}
    </div>
  </button>`;
}

