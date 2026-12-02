/* ---------- tassonomia ---------- */
async function loadTaxonomy() {
  if (taxonomy) return taxonomy;
  const res = await fetch(`/activities.json?v=${VERSION}`);
  taxonomy = await res.json();
  // due voglie in più, senza riscrivere l'elenco delle attività: chi cerca compagnia
  // trova gli incontri, chi cerca coccole trova le serate e le cose romantiche
  const CON_GENTE = /gruppo|community|squadra|club|circolo|volontariato|raccolta|banco|picnic|speed date|cena tra sconosciuti|brunch|tè|giochi|carte|karaoke|coro|teatro|danza|salsa|tango|padel|calcetto|calcio|pallavolo|basket|trekking|escursion|passeggiat|festa|networking|associazione/i;
  const COCCOLE = /\bspa\b|relax|massagg|cena|tramonto|passeggiat|picnic|vino|degustazione|cinema|teatro|concerto|jazz|weekend|coppia|romantic|ballo|salsa|tango|barca|mare|spiaggia|giardino|museo|mostra|colazione|brunch|dolci|cioccolat|fiori|profumo|stella|cielo/i;
  for (const a of taxonomy.activities || []) {
    const m = Array.isArray(a.m) ? a.m : [];
    const nome = `${a.it || ""} ${a.en || ""}`.toLowerCase();
    if ((a.cat === "sociale" || a.cat === "volontariato" || CON_GENTE.test(nome)) && !m.includes("compagnia")) m.push("compagnia");
    if ((a.cat === "serate" || a.cat === "benessere" || COCCOLE.test(nome)) && !m.includes("romanticismo")) m.push("romanticismo");
    a.m = m;
  }
  // le attività scritte dalle persone arrivano dopo: le categorie non aspettano
  dopoAvvio(() => {
    loadExtras()
      .then((n) => { if (n) fillActivityOptions(); })
      .catch(() => {});
  }, 700);
  return taxonomy;
}

// quello che le persone scrivono creando un evento resta in memoria
async function loadExtras() {
  if (!taxonomy) return 0;
  let added = 0;
  try {
    const x = await api("/extras");
    const known = new Set(taxonomy.activities.map((a) => a.it.toLowerCase()));
    for (const a of x.activities || []) {
      const k = String(a.it || "").toLowerCase();
      if (!k || known.has(k)) continue;
      known.add(k);
      const cat = taxonomy.categories.some((c) => c.id === a.cat) ? a.cat : taxonomy.categories[0].id;
      taxonomy.activities.push({ it: a.it, cat, season: "sempre", out: false, extra: true });
      added++;
    }
  } catch {}
  return added;
}

