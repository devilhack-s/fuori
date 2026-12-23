/* ---------- api ---------- */
async function api(path, opts = {}) {
  const vai = () =>
    fetch("/api" + path, {
      headers: { "content-type": "application/json" },
      ...opts,
    });
  let res;
  try {
    res = await vai();
  } catch {
    // un intoppo di rete non deve diventare un errore per chi guarda: riprovo una volta
    await new Promise((r) => setTimeout(r, 600));
    res = await vai();
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error(data.error || "error");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// l'assistente risponde mentre scrive: le parole compaiono una dopo l'altra
function meteoPerAI() {
  try {
    if (wx && wx.t != null) return { t: Number(wx.t), sky: String(wx.sky || "") };
  } catch {}
  return null;
}

let luogoCache = { k: "", v: "", at: 0 };
// il nome vero del posto dove sono (quartiere o città): lo chiedo al server una volta ogni mezz'ora
async function luogoDiPos() {
  try {
    if (!myPos) return "";
    const k = myPos.lat.toFixed(2) + "," + myPos.lng.toFixed(2);
    if (luogoCache.k === k && Date.now() - luogoCache.at < 30 * 60 * 1000) return luogoCache.v;
    const r = await fetch(`/api/where?lat=${myPos.lat}&lng=${myPos.lng}`).then((x) => (x.ok ? x.json() : null));
    const v = String((r && (r.short || r.town || r.label)) || "").slice(0, 60);
    luogoCache = { k, v, at: Date.now() };
    return v;
  } catch { return ""; }
}

async function contestoAI() {
  const luogo = await luogoDiPos();
  return { meteo: meteoPerAI(), pos: myPos || null, citta: String(cityTerm || "").slice(0, 40), luogo };
}

async function askStreamed(text, history, onDelta) {
  const ctx = await contestoAI();
  const res = await fetch("/api/askstream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, lang, device, history: history.slice(-10), ...ctx }),
  });
  if (!res.ok || !res.body) {
    let data = {};
    try { data = await res.json(); } catch {}
    const err = new Error(data.error || "error");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const sse = (res.headers.get("content-type") || "").includes("event-stream");
  let grezzo = "";
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    grezzo += dec.decode(value, { stream: true });
    if (!sse) {
      out = grezzo;
      if (onDelta) onDelta(aggiustaTestoAI(out));
      continue;
    }
    const righe = grezzo.split("\n");
    grezzo = righe.pop() || "";
    for (const riga of righe) {
      const r = riga.trim();
      if (!r.startsWith("data:")) continue;
      const dato = r.slice(5).trim();
      if (!dato || dato === "[DONE]") continue;
      let j = null;
      try { j = JSON.parse(dato); } catch { continue; }
      const pezzo = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("");
      if (!pezzo) continue;
      out += pezzo;
      if (onDelta) onDelta(aggiustaTestoAI(out));
    }
  }
  // se si è fermata troppo presto (a volte capita), chiedo la risposta intera
  const testo = out.trim();
  // "completa" vuol dire che finisce come una frase: se è stata tagliata a metà la riprendo intera
  if (testo.length >= 12) return testo;
  try {
    const intera = await api("/ask", {
      method: "POST",
      body: JSON.stringify({ text, lang, device, history: history.slice(-10), ...ctx }),
    });
    if (intera.answer && intera.answer.length > testo.length) {
      if (onDelta) onDelta(intera.answer);
      return intera.answer;
    }
  } catch {}
  return testo;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// la spunta blu: una sola forma in tutta l'app
const vcheck = (on) => (on ? '<span class="vcheck" title="Utente verificato">✓</span>' : "");
// un solo cuore per tutta l'app: stessa forma, stessa misura, mai schiacciato
const heartIcon = (pieno) => `<svg class="ic-heart" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.6C9.1 18.6 2.8 13.9 2.8 8.9c0-3 2.2-5.1 4.9-5.1 1.8 0 3.5 1 4.3 2.6.8-1.6 2.5-2.6 4.3-2.6 2.7 0 4.9 2.1 4.9 5.1 0 5-6.3 9.7-9.2 11.7z" fill="${pieno ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;

function fmtWhen(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

// la data di un evento, scritta come la direbbe una persona
// "Via Etnea 5" da solo non dice dove: negli elenchi si vede sempre anche la città
function luogoDi(ev) {
  if (!ev) return "";
  if (ev.placeHidden) return t("invite.hidden");
  // online non ha un indirizzo: la città non c'entra
  if (ev.online) return "Online";
  const place = String(ev.place || "").trim();
  const city = String(ev.city || "").trim();
  if (!city) return place;
  if (!place) return city;
  const re = new RegExp(`(^|[^a-zà-ÿ])${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  return re.test(place) ? place : `${place}, ${city}`;
}

function quandoTesto(ev) {
  const t0 = Number(ev.startsAt) || 0;
  if (!t0) return "";
  const fmt = (ms, opts) => new Intl.DateTimeFormat(LOCALES[lang], opts).format(new Date(ms));
  const ora = fmt(t0, { hour: "2-digit", minute: "2-digit" });
  const giornoBreve = (ms) => fmt(ms, { day: "numeric", month: "short" });
  if (ev.weeklyDay !== null && ev.weeklyDay !== undefined) {
    const sett = Array.isArray(ev.weekdays) ? ev.weekdays.filter((g) => g && g.d >= 0) : [];
    let base;
    if (sett.length > 1) {
      // più giorni a settimana, ognuno con la sua ora
      base = sett
        .map((g) => fmtProxGiorno(g.d) + (g.t ? " " + g.t : ""))
        .join(" · ");
      base = t("when.ogni2", { g: base });
    } else {
      // la prossima volta vera, non solo il giorno della settimana:
      // così si capisce perché un evento settimanale sta in quel posto della lista
      const prossima = prossimaVolta(ev);
      base = t("when.ogniData", {
        d: fmt(prossima, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
      });
    }
    if (ev.repeatUntil) return base + " · " + t("when.fino", { d: giornoBreve(ev.repeatUntil) });
    return base;
  }
  const giorni = Array.isArray(ev.days) ? ev.days.filter((n) => Number(n) > 0) : [];
  const oreUguali = giorni.every((g) => fmt(g, { hour: "2-digit", minute: "2-digit" }) === ora);
  if (giorni.length > 2) {
    if (!oreUguali) return giorni.map((g) => giornoBreve(g) + " " + fmt(g, { hour: "2-digit", minute: "2-digit" })).join(" · ");
    return giorni.map(giornoBreve).join(" · ") + " · " + ora;
  }
  if (giorni.length === 2) {
    if (!oreUguali) return giorni.map((g) => giornoBreve(g) + " " + fmt(g, { hour: "2-digit", minute: "2-digit" })).join(" · ");
    return t("when.dal", { a: giornoBreve(giorni[0]), b: giornoBreve(giorni[1]) }) + " · " + ora;
  }
  if (ev.endsAt && Number(ev.endsAt) > t0 + 3600e3) {
    return t("when.dal", { a: giornoBreve(t0), b: giornoBreve(ev.endsAt) }) + " · " + ora;
  }
  return fmtWhen(t0);
}

// Quando torna davvero un evento: per quelli settimanali non conta la prima
// data salvata, ma la prossima volta che si svolge. Serve per ordinarli bene.
function prossimaVolta(ev) {
  const base = Number(ev?.startsAt) || 0;
  if (!base) return 0;
  const now = Date.now();
  if (ev.weeklyDay !== null && ev.weeklyDay !== undefined) {
    const regole = Array.isArray(ev.weekdays) && ev.weekdays.length
      ? ev.weekdays.filter((g) => g && Number.isInteger(Number(g.d)))
      : [{ d: Number(ev.weeklyDay), t: "" }];
    const dataBase = new Date(base);
    let migliore = Infinity;
    for (const g of regole) {
      const d = Number(g.d);
      if (!Number.isInteger(d) || d < 0 || d > 6) continue;
      const orario = /^(\d{1,2}):(\d{2})$/.exec(String(g.t || ""));
      const hh = orario ? Number(orario[1]) : dataBase.getHours();
      const mm = orario ? Number(orario[2]) : dataBase.getMinutes();
      const cand = new Date(now);
      cand.setHours(hh, mm, 0, 0);
      cand.setDate(cand.getDate() + ((d - cand.getDay() + 7) % 7));
      if (cand.getTime() <= now) cand.setDate(cand.getDate() + 7);
      if (ev.repeatUntil && cand.getTime() > Number(ev.repeatUntil)) continue;
      if (cand.getTime() < migliore) migliore = cand.getTime();
    }
    return Number.isFinite(migliore) ? migliore : base;
  }
  const giorni = Array.isArray(ev.days) ? ev.days.map(Number).filter((n) => n > 0).sort((a, b) => a - b) : [];
  if (giorni.length) {
    // un evento lungo è ancora in corso: resta davanti a quelli che devono iniziare
    if (ev.endsAt && Number(ev.endsAt) >= now && base <= now) return base;
    const prossimo = giorni.find((n) => n >= now - 60 * 60 * 1000);
    if (prossimo) return prossimo;
  }
  return base;
}

// nome breve del giorno della settimana (0 = domenica)
function fmtProxGiorno(d) {
  const base = new Date(2024, 0, 7); // una domenica
  base.setDate(base.getDate() + Number(d));
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short" }).format(base);
}

function until(ms) {
  const diff = ms - Date.now();
  if (diff <= 0) return null;
  const h = diff / 36e5;
  if (h >= 24) return t("unit.d", { n: Math.floor(h / 24) });
  if (h >= 1) return t("unit.h", { n: Math.round(h) });
  return t("unit.m", { n: Math.max(1, Math.round(diff / 6e4)) });
}

function catName(id) {
  const c = taxonomy?.categories.find((x) => x.id === id);
  return c ? c[lang] || c.it : id;
}

function actName(a) { return a[lang] || a.it; }

