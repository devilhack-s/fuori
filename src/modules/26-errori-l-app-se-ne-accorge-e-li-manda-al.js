/* ---------- errori: l'app se ne accorge e li manda al padrone ---------- */
const erroriMandati = new Set();

function mandaErrore(msg, where) {
  try {
    const testo = String(msg || "").slice(0, 280);
    if (testo.length < 4) return;
    const firma = testo.slice(0, 100) + "|" + String(where || "");
    if (erroriMandati.has(firma)) return;
    erroriMandati.add(firma);
    fetch("/api/error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        msg: testo,
        where: String(where || ""),
        path: location.pathname + location.hash,
        version: VERSION,
        device,
        email: person?.email || "",
      }),
    }).catch(() => {});
  } catch {}
}

window.addEventListener("error", (e) => {
  if (!e || !e.message) return;
  const dove = e.filename ? String(e.filename).split("/").pop() + ":" + (e.lineno || 0) : "";
  mandaErrore(e.message, dove);
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e && e.reason;
  mandaErrore(r && (r.message || r), "promise");
});

