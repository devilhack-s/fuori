/* ---------- avvisi ---------- */
// Tutti gli avvisi restano lo stesso tempo. Se ne arrivano due insieme,
// il secondo aspetta il suo turno invece di sparire dopo un istante.
let toastTimer;
let toastDentro = false;
const toastCoda = [];
function toast(msg, kind) {
  if (!msg) return;
  toastCoda.push({ msg, kind });
  if (toastCoda.length > 4) toastCoda.shift();
  if (!toastDentro) mostraToast();
}
function mostraToast() {
  const el = $("#toast");
  if (!el) { toastDentro = false; toastCoda.length = 0; return; }
  const prossimo = toastCoda.shift();
  if (!prossimo) {
    toastDentro = false;
    el.hidden = true;
    el.classList.remove("err");
    el.onclick = null;
    return;
  }
  toastDentro = true;
  const bad = prossimo.kind === "err";
  el.textContent = prossimo.msg;
  el.hidden = false;
  el.classList.toggle("err", bad);
  if (bad) el.setAttribute("role", "alert");
  else el.removeAttribute("role");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(chiudiToast, 3500);
  el.onclick = chiudiToast;
}
function chiudiToast() {
  clearTimeout(toastTimer);
  const el = $("#toast");
  if (el) {
    el.hidden = true;
    el.classList.remove("err");
    el.onclick = null;
  }
  if (toastCoda.length) mostraToast();
  else toastDentro = false;
}

// gli avvisi di errore: rossi, grandi e lunghi
function toastErr(msg) {
  toast(msg, "err");
}

