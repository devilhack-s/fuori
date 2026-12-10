/* ---------- v690: i match, fatti bene ---------- */
// I filtri stanno tutti in un punto solo: chi cerco, età, distanza, interessi.
// Il cuore è disegnato una volta sola e si usa dappertutto, così è sempre uguale.
// Quando qualcuno ti sceglie o nasce un match, l'avviso arriva anche all'altra persona.
const CUORE = `<svg class="cuore" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7C9.8 19.2 3.2 14.4 3.2 9.5 3.2 6.4 5.4 4.4 8 4.4c1.7 0 3.1.9 4 2.3.9-1.4 2.3-2.3 4-2.3 2.6 0 4.8 2 4.8 5.1 0 4.9-6.6 9.7-8.8 11.2z" fill="url(#cuoreG)"/><ellipse cx="8.6" cy="8.4" rx="2.5" ry="1.7" fill="url(#cuoreShine)" transform="rotate(-24 8.6 8.4)"/></svg>`;
const MEET_PREF_KEY = "fuori.meetPref";

function meetLeggiFiltri() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(MEET_PREF_KEY) || "{}") || {}; } catch {}
  meet.sex = v.sex === "f" || v.sex === "m" ? v.sex : "";
  meet.etaMin = Math.min(Math.max(Number(v.etaMin) || 18, 18), 99);
  meet.etaMax = Math.min(Math.max(Number(v.etaMax) || 99, 18), 99);
  if (meet.etaMax < meet.etaMin) meet.etaMax = meet.etaMin;
}

function meetSalvaFiltri() {
  try {
    localStorage.setItem(MEET_PREF_KEY, JSON.stringify({ sex: meet.sex, etaMin: meet.etaMin, etaMax: meet.etaMax }));
  } catch {}
}

function meetFiltriSommario() {
  const s = $("#meetFiltersSum");
  if (!s) return;
  const chi = meet.sex === "f" ? "Donne" : meet.sex === "m" ? "Uomini" : "Tutti";
  const dove = meet.km ? `entro ${meet.km} km` : "tutta la zona";
  s.textContent = `${chi} · ${meet.etaMin}–${meet.etaMax} anni · ${dove}`;
}

function meetPaintEta() {
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  if (mn) mn.value = String(meet.etaMin);
  if (mx) mx.value = String(meet.etaMax);
  const lbl = $("#meetEtaLbl");
  if (lbl) lbl.textContent = `${meet.etaMin}–${meet.etaMax} anni`;
  meetFiltriSommario();
}

function meetPaintFiltri() {
  document.querySelectorAll("#meetSex [data-sex]").forEach((b) => {
    b.classList.toggle("on", (b.dataset.sex || "") === (meet.sex || ""));
  });
  meetPaintEta();
  if (typeof meetChipsInteressi === "function") meetChipsInteressi();
  if (typeof meetPaintKm === "function") meetPaintKm();
}

function meetEtaCambia() {
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  let a = Number(mn && mn.value) || 18;
  let b = Number(mx && mx.value) || 99;
  // i due cursori non si scavalcano: quello che muovi spinge l'altro
  if (a > b) {
    if (document.activeElement === mn) b = a;
    else a = b;
  }
  meet.etaMin = a;
  meet.etaMax = b;
  meetPaintEta();
}

// quante persone ti hanno già scelto: si vede subito, senza aprire altro
function meetPaintBanner() {
  const b = $("#meetBanner");
  if (!b) return;
  const n = Number(meet.interessati) || 0;
  b.hidden = !n;
  if (!n) { b.innerHTML = ""; return; }
  b.innerHTML = `${CUORE}<span><b>${n === 1 ? "1 persona ti ha già scelto" : `${n} persone ti hanno già scelto`}</b>
    <span>Continua a dire ciao: quando è reciproco diventa un match.</span></span>`;
}

function meetApriFiltri() {
  meetPaintFiltri();
  show("meetFiltri");
}

function meetChiudiFiltri(applica) {
  meetSalvaFiltri();
  hide("meetFiltri");
  if (applica) meetLoad();
}

(function initMatchBelli() {
  meetLeggiFiltri();
  meetFiltriSommario();

  const sex = $("#meetSex");
  if (sex) {
    sex.querySelectorAll("[data-sex]").forEach((b) => {
      b.onclick = () => {
        meet.sex = b.dataset.sex === "f" || b.dataset.sex === "m" ? b.dataset.sex : "";
        meetPaintFiltri();
        meetSalvaFiltri();
      };
    });
  }
  const mn = $("#meetEtaMin"), mx = $("#meetEtaMax");
  if (mn) mn.oninput = meetEtaCambia;
  if (mx) mx.oninput = meetEtaCambia;

  const apre = $("#meetFiltersBtn");
  if (apre) apre.onclick = meetApriFiltri;
  const ok = $("#meetFiltriOk");
  if (ok) ok.onclick = () => meetChiudiFiltri(true);
  const reset = $("#meetFiltriReset");
  if (reset) reset.onclick = () => {
    meet.sex = ""; meet.etaMin = 18; meet.etaMax = 99; meet.km = 0; meet.interessi = [];
    meetSalvaFiltri();
    if (typeof meetSave === "function") meetSave();
    meetPaintFiltri();
    meetLoad();
  };

  // i pulsanti della distanza e degli interessi stanno nel modulo degli incontri:
  // qui aggiorno solo la riga che riassume i filtri
  const pannello = $("#meetFiltri");
  if (pannello) pannello.addEventListener("click", () => setTimeout(meetFiltriSommario, 0));

  // tocco sull'avviso: si apre direttamente Incontri
  try {
    if (new URLSearchParams(location.search).get("meet") === "1") {
      setTimeout(() => { if (typeof meetOpen === "function") meetOpen(); }, 900);
    }
  } catch {}
})();
