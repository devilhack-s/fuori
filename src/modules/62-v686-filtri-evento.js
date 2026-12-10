/* ---------- v686: filtri degli eventi ---------- */
// Un solo posto per i filtri: quando, luogo, data, partecipanti, prezzo.
// La lista, i numeri della barra e le scorciatoie leggono tutti da qui.
const FILTRI_KEY = "fuori.filtri";
const FILTRI_BASE = { quando: "", luogo: "", data: "prossimi", cap: "", prezzo: "", giorno: "" };
let F = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(FILTRI_KEY) || "null");
    return v && typeof v === "object" ? { ...FILTRI_BASE, ...v } : { ...FILTRI_BASE };
  } catch { return { ...FILTRI_BASE }; }
})();
let FT = { ...F }; // copia che si modifica dentro il pannello

function salvaFiltri() {
  try { localStorage.setItem(FILTRI_KEY, JSON.stringify(F)); } catch {}
}

function giornoLocale(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function inizioGiorno(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}
function fineGiorno(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x.getTime();
}
// il fine settimana che arriva: se oggi è sabato o domenica, è questo
function weekendRange(prossimo) {
  const oggi = new Date();
  const g = oggi.getDay(); // 0 domenica, 6 sabato
  const sab = new Date(oggi);
  const salta = g === 0 ? 6 : g === 6 ? 0 : 6 - g;
  sab.setDate(oggi.getDate() + salta + (prossimo ? 7 : 0));
  const dom = new Date(sab);
  dom.setDate(sab.getDate() + 1);
  return [inizioGiorno(sab), fineGiorno(dom)];
}

function passaData(ev) {
  const data = String(F.data || "prossimi");
  if (!data || data === "prossimi") return true;
  const start = Number(ev.startsAt) || 0;
  const end = Math.max(start, Number(ev.endsAt) || start);
  const now = Date.now();
  let a = 0, b = 0;
  if (data === "imminente") { a = now; b = now + 24 * 3600e3; }
  else if (data === "oggi") { a = inizioGiorno(now); b = fineGiorno(now); }
  else if (data === "domani") {
    const d = new Date(now); d.setDate(d.getDate() + 1);
    a = inizioGiorno(d); b = fineGiorno(d);
  } else if (data === "weekend") { [a, b] = weekendRange(false); }
  else if (data === "proxweekend") { [a, b] = weekendRange(true); }
  else if (data === "settimana") { a = now; b = now + 7 * 864e5; }
  else if (data === "giorno") {
    if (!F.giorno) return true;
    const d = new Date(F.giorno + "T12:00:00");
    if (!Number.isFinite(d.getTime())) return true;
    a = inizioGiorno(d); b = fineGiorno(d);
  } else return true;
  // gli eventi lunghi valgono se toccano il periodo scelto
  return start <= b && end >= a;
}

function passaFiltri(ev) {
  if (!ev) return true;
  if (!passaData(ev)) return false;
  // momento della giornata: l'ora del prossimo appuntamento
  if (F.quando) {
    const t = prossimaVolta(ev) || Number(ev.startsAt) || 0;
    const h = new Date(t).getHours();
    if (F.quando === "mattina" && !(h >= 5 && h < 12)) return false;
    if (F.quando === "pomeriggio" && !(h >= 12 && h < 18)) return false;
    if (F.quando === "sera" && !(h >= 18 && h < 23)) return false;
    if (F.quando === "notte" && !(h >= 23 || h < 5)) return false;
  }
  if (F.luogo === "online" && !ev.online) return false;
  if (F.luogo === "persona" && ev.online) return false;
  if (F.cap) {
    const n = Number(ev.capacity) || 0;
    if (F.cap === "1-9" && !(n >= 1 && n <= 9)) return false;
    if (F.cap === "10-20" && !(n >= 10 && n <= 20)) return false;
    if (F.cap === "20-50" && !(n > 20 && n <= 50)) return false;
    if (F.cap === "50-100" && !(n > 50 && n <= 100)) return false;
    if (F.cap === "100+" && !(n > 100)) return false;
  }
  if (F.prezzo) {
    const prezzo = String(ev.price || "gratis");
    if (F.prezzo === "gratis" && prezzo !== "gratis") return false;
    if (F.prezzo !== "gratis" && prezzo !== F.prezzo) return false;
  }
  return true;
}

function contaFiltri(f = F) {
  let n = 0;
  if (f.quando) n++;
  if (f.luogo) n++;
  if (f.data && f.data !== "prossimi") n++;
  if (f.cap) n++;
  if (f.prezzo) n++;
  if (radiusKm > 0) n++;
  return n;
}

const CHIP_NOME = {
  quando: { mattina: "Mattina", pomeriggio: "Pomeriggio", sera: "Sera", notte: "Notte" },
  luogo: { online: "Online", persona: "Di persona" },
  data: {
    imminente: "Inizio imminente", oggi: "Oggi", domani: "Domani", weekend: "Fine settimana",
    settimana: "Prossima settimana", proxweekend: "Prossimo fine settimana", giorno: "Giorno scelto",
  },
  cap: { "1-9": "1-9 posti", "10-20": "10-20 posti", "20-50": "20-50 posti", "50-100": "50-100 posti", "100+": "100+ posti" },
  prezzo: { gratis: "Gratis", pagamento: "A pagamento", offerta: "Offerta libera", consumo: "Consumo obbligatorio", arci: "Tessera ARCI" },
};

function paintSheetFiltri() {
  document.querySelectorAll("#filtri [data-fg]").forEach((box) => {
    const g = box.dataset.fg;
    box.querySelectorAll("[data-fv]").forEach((b) => b.classList.toggle("on", (FT[g] || "") === b.dataset.fv));
  });
  const wrap = $("#fDateWrap");
  if (wrap) wrap.hidden = FT.data !== "giorno";
  const inp = $("#fDate");
  if (inp) inp.value = FT.giorno || giornoLocale(new Date());
  const dist = $("#fDist");
  if (dist) dist.value = String(radiusKm || 0);
  const et = $("#fDistVal");
  if (et) et.textContent = radiusKm > 0 ? `Fino a ${radiusKm} km` : "Tutta la zona";
}

function paintFiltri() {
  const n = contaFiltri();
  const b = $("#filterCount");
  if (b) { b.textContent = String(n); b.hidden = !n; }
  const qd = $("#quickDates");
  if (qd) qd.querySelectorAll("[data-qd]").forEach((x) => x.classList.toggle("on", (F.data || "prossimi") === x.dataset.qd));
  const box = $("#filtriBarra");
  if (!box) return;
  const pezzi = [];
  for (const g of ["quando", "luogo", "data", "cap", "prezzo"]) {
    if (F[g] && F[g] !== "prossimi") {
      const nome = (CHIP_NOME[g] && CHIP_NOME[g][F[g]]) || F[g];
      pezzi.push(`<button class="fb-chip" type="button" data-togli="${g}">${esc(nome)} <i>×</i></button>`);
    }
  }
  if (radiusKm > 0) pezzi.push(`<button class="fb-chip" type="button" data-togli="distanza">Fino a ${radiusKm} km <i>×</i></button>`);
  box.hidden = !pezzi.length;
  box.innerHTML = pezzi.length
    ? `<span class="fb-lbl">Filtri</span>${pezzi.join("")}<button class="fb-clear" type="button" id="fbClear">Cancella</button>`
    : "";
  const clear = $("#fbClear");
  if (clear) clear.onclick = () => { azzeraFiltri(); };
  box.querySelectorAll("[data-togli]").forEach((x) => {
    x.onclick = () => {
      const g = x.dataset.togli;
      if (g === "distanza") {
        F = { ...F };
        radiusKm = 0;
        try { localStorage.setItem("fuori.radius", "0"); } catch {}
        const rr = $("#radiusRange"); if (rr) rr.value = "0";
        if (typeof updateRadiusLabel === "function") updateRadiusLabel();
      } else {
        F = { ...F, [g]: g === "data" ? "prossimi" : "" };
        if (g === "data") F.giorno = "";
        salvaFiltri();
      }
      renderList();
      paintFiltri();
    };
  });
}

function apriFiltri() {
  FT = { ...F };
  paintSheetFiltri();
  show("filtri");
}

function azzeraFiltri() {
  F = { ...FILTRI_BASE };
  FT = { ...FILTRI_BASE };
  salvaFiltri();
  paintSheetFiltri();
  paintFiltri();
  renderList();
}

function applicaFiltri() {
  F = { ...FT };
  if (F.data === "giorno" && !F.giorno) F.giorno = giornoLocale(new Date());
  salvaFiltri();
  hide("filtri");
  // un filtro nuovo toglie la categoria scelta: si vedono tutti gli eventi che passano
  if (cat || actFilter || onlySaved || onlyMood) {
    cat = "";
    actFilter = "";
    onlySaved = false;
    onlyMood = false;
    try { localStorage.setItem("fuori.moodOnly", "0"); } catch {}
    renderCats();
    loadEvents(true).catch(() => {});
  }
  const desiderato = Number($("#fDist")?.value) || 0;
  const cambiaRaggio = desiderato !== radiusKm;
  if (cambiaRaggio) {
    const rr = $("#radiusRange");
    if (rr) rr.value = String(desiderato);
    applyRadius().catch(() => {});
  }
  renderList();
  paintFiltri();
  const box = document.querySelector(".events-wrap");
  if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
}

function impostaFiltri() {
  const btn = $("#filterBtn");
  if (btn) btn.onclick = apriFiltri;
  const qd = $("#quickDates");
  if (qd) {
    qd.querySelectorAll("[data-qd]").forEach((b) => {
      b.onclick = () => {
        F = { ...F, data: b.dataset.qd || "prossimi", giorno: "" };
        salvaFiltri();
        renderList();
        paintFiltri();
      };
    });
  }
  document.querySelectorAll("#filtri [data-fg]").forEach((box) => {
    const g = box.dataset.fg;
    box.querySelectorAll("[data-fv]").forEach((b) => {
      b.onclick = () => {
        FT = { ...FT, [g]: b.dataset.fv };
        if (g === "data" && b.dataset.fv !== "giorno") FT.giorno = "";
        paintSheetFiltri();
      };
    });
  });
  const date = $("#fDate");
  if (date) date.onchange = () => { FT = { ...FT, data: "giorno", giorno: date.value || "" }; paintSheetFiltri(); };
  const dist = $("#fDist");
  if (dist) {
    dist.oninput = () => {
      const et = $("#fDistVal");
      if (et) et.textContent = Number(dist.value) > 0 ? `Fino a ${dist.value} km` : "Tutta la zona";
    };
  }
  const reset = $("#fReset");
  if (reset) reset.onclick = () => {
    FT = { ...FILTRI_BASE };
    dist && (dist.value = "0");
    paintSheetFiltri();
  };
  const apply = $("#fApply");
  if (apply) apply.onclick = applicaFiltri;
  paintFiltri();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", impostaFiltri);
else impostaFiltri();
