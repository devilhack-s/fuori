/* ---------- v594: la mappa dice dove sei davvero e quanto e' larga ---------- */
let mapPlace = "";
let mapScopeKey = "";
let mapPaese = "";
let mapPaeseCode = "";
let mapConteggi = {};
let mapMondo = 0;

/* tema mappa: di giorno luminosa chiara, di notte scura.
   Notte dalle 18 in inverno, dalle 20 in estate (ora legale EU). */
function eNotte() {
  const now = new Date();
  const h = now.getHours();
  // ora legale: ultima domenica di marzo -> ultima domenica di ottobre
  const mk = (m, d) => new Date(now.getFullYear(), m, d).getTime();
  const dom = (m) => { const d = new Date(now.getFullYear(), m + 1, 0); return d.getDate() - ((d.getDay() + 1) % 7); };
  const estate = now.getTime() >= mk(2, dom(2)) && now.getTime() < mk(9, dom(9));
  const da = estate ? 20 : 18;
  return h >= da || h < 6;
}
let mapTiles = null;
function aggiornaTemaMappa() {
  if (!lmap || !window.L) return;
  const notte = eNotte();
  if (mapTiles) { try { lmap.removeLayer(mapTiles); } catch {} }
  lmap.getContainer().classList.toggle("map-night", notte);
  mapTiles = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(lmap);
}

async function paintMapScope() {
  const el = $("#mapScope");
  if (!el) return;
  // il paese esatto (frazione compresa): lo chiede il server una volta per punto
  if (myPos) {
    const key = myPos.lat.toFixed(3) + "," + myPos.lng.toFixed(3);
    if (key !== mapScopeKey) {
      mapScopeKey = key;
      try {
        const d = await api(`/where?lat=${myPos.lat}&lng=${myPos.lng}`);
        mapPlace = String(d.label || d.town || "").trim();
        mapPaese = String(d.paese || "").trim();
        mapPaeseCode = String(d.paeseCode || "").toLowerCase();
        mapConteggi = d.perPaese || {};
        mapMondo = Number(d.mondo) || 0;
      } catch {}
    }
  }
  const r = radiusKm || 300;
  const dentro = (e) => {
    if (!myPos || !Number.isFinite(e.lat)) return false;
    const d = distKm(myPos, e);
    return d !== null && d <= r;
  };
  const vicini = mapTuttiEv.filter(dentro).length;
  const tot = mapTuttiEv.length;
  const nelPaese = Object.keys(mapConteggi || {}).length ? (mapConteggi[mapPaeseCode] || 0) : tot;
  const nelMondo = mapMondo || tot;
  const parti = [];
  if (mapPlace) parti.push(`Sei a ${mapPlace}${myPosAcc ? ` (±${Math.round(myPosAcc)} m)` : ""}`);
  else if (myPos) parti.push("Sei qui");
  if (myPos) {
    parti.push(`${vicini} ${vicini === 1 ? "evento" : "eventi"} entro ${r} km`);
    // per paese e per mondo: niente "3 in tutto" che non dice niente
    parti.push(nelPaese ? `in ${mapPaese || "questo paese"}: ${nelPaese}` : `in ${mapPaese || "questo paese"}: nessun evento`);
    parti.push(`nel mondo: ${nelMondo}`);
  } else {
    parti.push(`${tot} ${tot === 1 ? "evento" : "eventi"} sulla mappa`);
    parti.push("attiva la posizione per vedere cosa c'è intorno a te");
  }
  el.textContent = parti.join(" · ");
}

