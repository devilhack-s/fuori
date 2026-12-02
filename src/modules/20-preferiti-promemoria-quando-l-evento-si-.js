/* ---------- preferiti: promemoria quando l'evento si avvicina ---------- */
// il server sa quali eventi hai messo da parte: così può mandarti l'avviso
// anche quando l'app è chiusa, e non solo quando la apri
async function syncSaved() {
  try {
    await api("/saved", {
      method: "POST",
      body: JSON.stringify({ device, ids: savedIds.slice(0, 200) }),
    });
  } catch {}
}

function remindSalvati() {
  if (!events || !events.length) return;
  let visto = {};
  try {
    visto = JSON.parse(localStorage.getItem("fuori.rimS") || "{}") || {};
  } catch {
    visto = {};
  }
  const oggi = new Date().toISOString().slice(0, 10);
  const adesso = Date.now();
  const vicini = events
    .filter((e) => savedIds.includes(e.id) && e.startsAt > adesso && e.startsAt - adesso < 3 * 864e5)
    .sort((x, y) => x.startsAt - y.startsAt);
  for (const e of vicini) {
    const chiave = e.id + ":" + oggi;
    if (visto[e.id] === oggi) continue;
    const ore = (e.startsAt - adesso) / 36e5;
    const quando =
      ore <= 12
        ? t("fav.remindOggi", { o: fmtOra(e.startsAt) })
        : ore <= 36
          ? t("fav.remindDomani", { o: fmtOra(e.startsAt) })
          : t("fav.remindTra", { n: Math.max(2, Math.round(ore / 24)) });
    toast(t("fav.remindTitolo", { t: e.title }) + " · " + quando);
    visto[e.id] = oggi;
    try {
      localStorage.setItem("fuori.rimS", JSON.stringify(visto));
    } catch {}
    break;
  }
}

