/* ---------- una persona per una ---------- */
let peopleRows = null;
const PEEK_IT = {
  schermata: "guarda",
  evento_aperto: "apre l'evento",
  evento_creato: "crea l'evento",
  evento_modificato: "modifica l'evento",
  iscrizione: "si iscrive a",
  ritirato: "si ritira da",
  condivisione: "condivide",
  invito_copiato: "copia l'invito di",
  chat_aperta: "entra nella chat",
  messaggio: "scrive",
  ricordo_modificato: "sistema il ricordo",
  numeri_aperti: "guarda i numeri",
  download_apk: "scarica l'app",
};

function peekText(x) {
  const cosa = PEEK_IT[x.cosa] || x.cosa;
  return cosa + (x.su ? " · " + x.su : "");
}

function dayShort(ts) {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  } catch {
    return "—";
  }
}

function oraShort(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

// dove è stato: una riga per posto, con il link alla mappa
function mappaLink(lat, lng) {
  return `https://www.google.com/maps?q=${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
}

function righePosizioni(p) {
  const lista = Array.isArray(p.posizioni) ? p.posizioni : [];
  if (!lista.length) return { riga: "", log: "" };
  const prima = lista[0];
  const riga = `<div class="pcard-line">Posizione: ${dayShort(prima.at)} ${oraShort(prima.at)} · <a href="${mappaLink(prima.lat, prima.lng)}" target="_blank" rel="noopener">apri mappa</a></div>`;
  const log = `<b>Log posizioni (${lista.length})</b><ul>${lista
    .map(
      (x) =>
        `<li>${dayShort(x.at)} ${oraShort(x.at)} <span class="muted">· ${Number(x.lat).toFixed(3)}, ${Number(x.lng).toFixed(3)}</span> · <a href="${mappaLink(x.lat, x.lng)}" target="_blank" rel="noopener">mappa</a></li>`
    )
    .join("")}</ul>`;
  return { riga, log };
}

