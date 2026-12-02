/* ---------- avvisi importanti: niente lampi, si leggono con calma ---------- */
let avvisoTimer = null;
function avvisoLungo(titolo, testo, azione) {
  let box = $("#avviso");
  if (!box) {
    box = document.createElement("div");
    box.id = "avviso";
    document.body.appendChild(box);
  }
  box.innerHTML = `<div class="av-in">
    <p class="av-t">${esc(titolo)}</p>
    <p class="av-s">${esc(testo)}</p>
    ${azione ? `<button class="btn primary sm" id="avBtn" type="button">${esc(azione.label)}</button>` : ""}
    <button class="av-x" id="avClose" type="button" aria-label="Chiudi">×</button>
  </div>`;
  box.classList.add("on");
  const chiudi = () => box.classList.remove("on");
  const x = $("#avClose");
  if (x) x.onclick = chiudi;
  const b = $("#avBtn");
  if (b && azione) b.onclick = () => { chiudi(); if (azione.run) azione.run(); };
  clearTimeout(avvisoTimer);
  avvisoTimer = setTimeout(chiudi, 9000);
}

// per creare e per partecipare servono tutte e due: foto e verifica del viso
function possoFareEventi() {
  if (!person) {
    openRegister();
    return false;
  }
  if (person.photoBad) {
    avvisoLungo(
      "La foto non va bene",
      "Quella che hai messo non è una foto vera: disegni, anime e avatar non valgono. Serve una foto del tuo viso, scattata a te, con la verifica. Poi puoi creare e partecipare agli eventi.",
      { label: "Metti una foto vera", run: () => openProfile() }
    );
    return false;
  }
  if (!person.photo) {
    avvisoLungo(
      "Prima la foto profilo",
      "Per creare un evento o partecipare servono due cose: la foto e la verifica del viso. Partiamo dalla foto: si carica dal profilo in dieci secondi.",
      { label: "Carica la foto", run: () => openProfile() }
    );
    return false;
  }
  if (!person.verified) {
    avvisoLungo(
      "Adesso verifica il viso",
      "La foto c'è. Manca la verifica del viso: è un selfie veloce dal profilo. Finché non la fai non puoi creare eventi né partecipare.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
    return false;
  }
  return true;
}

function promemoriaVerifica() {
  if (!person?.email || !person.photo || person.verified) return;
  const oggi = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem("fuori.verificaRicordata") === oggi) return;
  localStorage.setItem("fuori.verificaRicordata", oggi);
  setTimeout(() => {
    if (!person?.photo || person.verified) return;
    avvisoLungo(
      "Manca solo la verifica del viso",
      "La foto c'è, la verifica no. Con la verifica puoi creare eventi e partecipare: è un selfie veloce, due minuti.",
      { label: "Fai la verifica", run: () => openVerify() }
    );
  }, 2500);
}

