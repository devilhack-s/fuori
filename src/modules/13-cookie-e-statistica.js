/* ---------- cookie e statistica ---------- */
function initConsent() {
  const choice = localStorage.getItem(K.consent);
  const veil = $("#cookieVeil");
  if (!choice) {
    // prima della registrazione non chiediamo niente: niente avvisi sovrapposti alle domande.
    // Cookie e permessi arrivano alla fine, quando il profilo c'è già (o l'app è installata).
    const wel = $("#welcome");
    const pronto = Boolean(person) || isInstalled();
    if (veil) veil.hidden = !pronto || Boolean(wel && !wel.hidden);
    return;
  }
  if (veil) veil.hidden = true;
  if (choice === "all") track();
}
function chooseConsent(choice) {
  localStorage.setItem(K.consent, choice);
  const veil = $("#cookieVeil");
  if (veil) veil.hidden = true;
  if (choice === "all") track();
}

