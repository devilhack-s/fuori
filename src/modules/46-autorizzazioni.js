/* ---------- autorizzazioni ---------- */
const PERM_LABEL = { granted: "perm.yes", denied: "perm.no", prompt: "perm.ask", na: "perm.na" };

const permProved = {}; // esito della prova vera, fatta in questa sessione

function permSaved(kind) {
  try { return localStorage.getItem("fuori.perm." + kind) || ""; } catch { return ""; }
}
function permRemember(kind, st) {
  permProved[kind] = st;
  try { localStorage.setItem("fuori.perm." + kind, st); } catch {}
}

async function permState(kind) {
  try {
    if (kind === "gallery") return "gallery";
    if (kind === "push") return "Notification" in window ? Notification.permission : "na";
    if (kind === "geo") {
      if (navigator.permissions?.query) {
        try {
          const st = (await navigator.permissions.query({ name: "geolocation" })).state;
          if (st === "granted" || st === "denied") return st;
        } catch {}
      }
      return myPos ? "granted" : "prompt";
    }
    if (kind === "mic" || kind === "cam") {
      // Chrome spesso risponde "denied" per fotocamera e microfono anche quando vanno:
      // vale solo una prova vera o quello che abbiamo già verificato.
      if (permProved[kind]) return permProved[kind];
      const salvato = permSaved(kind);
      if (salvato) return salvato;
      if (navigator.permissions?.query) {
        try {
          const q = await navigator.permissions.query({ name: kind === "cam" ? "camera" : "microphone" });
          if (q.state === "granted") return "granted";
        } catch {}
      }
      return "prompt";
    }
  } catch {}
  return "prompt";
}

async function paintPerms() {
  let blocked = false;
  for (const kind of ["geo", "mic", "cam", "gallery", "push"]) {
    const st = await permState(kind);
    if (st === "denied") blocked = true;
    const chip = $("#perm-" + kind + "-state");
    if (chip) {
      const prova = (kind === "cam" || kind === "mic") && st === "prompt";
      chip.textContent = st === "gallery" ? t("perm.galleryHint") : prova ? "Da provare" : t(PERM_LABEL[st] || "perm.ask");
      chip.className = "perm-state " + st;
    }
    const btn = $("#perm-" + kind + "-btn");
    if (btn) {
      const etichette = {
        geo: { granted: "Controlla", prompt: t("perm.on"), denied: "Come si fa" },
        mic: { granted: "Prova", prompt: "Prova", denied: "Come si fa" },
        cam: { granted: "Prova", prompt: "Prova", denied: "Come si fa" },
        push: { granted: "Controlla", prompt: t("perm.on"), denied: "Come si fa" },
        gallery: { gallery: t("perm.galleryBtn") },
      }[kind] || {};
      btn.textContent = etichette[st] || t("perm.on");
      btn.disabled = false;
      btn.onclick = () => permGo(kind, st);
    }
  }
  const hint = $("#permHint");
  if (hint) hint.hidden = !blocked;

  paintTestPush();}

async function askPerm(kind) {
  if (kind === "geo") {
    const ok = await askPosition();
    if (!ok) toast(t("perm.geoNo"));
  } else if (kind === "mic" || kind === "cam") {
    const vincoli = kind === "mic" ? { audio: true } : { video: { facingMode: "user" } };
    try {
      const stream = await navigator.mediaDevices.getUserMedia(vincoli);
      stream.getTracks().forEach((tr) => tr.stop());
      permRemember(kind, "granted");
      toast(t(kind === "mic" ? "perm.micOk" : "perm.camOk"));
    } catch (e) {
      const nome = (e && e.name) || "";
      if (nome === "NotFoundError" || nome === "DevicesNotFoundError" || nome === "OverconstrainedError") {
        permRemember(kind, "na");
        toastErr(t("verify.noCamFound"));
      } else if (nome === "NotAllowedError" || nome === "SecurityError") {
        permRemember(kind, "denied");
        openPermFix(kind);
      } else {
        toastErr(t("perm.blockedHint"));
        openPermFix(kind);
      }
    }
  } else if (kind === "gallery") {
    // il selettore vero dell'app, così la foto si vede subito
    const inp = $("#permGalPick") || $("#photoInput");
    if (inp) {
      inp.onchange = () => toast(t("perm.galleryOk"));
      inp.click();
    }
  } else if (kind === "push") {
    await enablePush();
  }
  await paintPerms();
}

// i pulsanti della schermata autorizzazioni: prima non facevano niente
const PERM_FIX = {
  cam: {
    titolo: "La fotocamera è bloccata",
    sotto: "Si riapre dal telefono, una volta sola. Poi funziona per sempre.",
    passi: [
      "Su Android apri Chrome e vai sul sito di FUORI.",
      "Tocca il lucchetto o l'icona delle impostazioni accanto all'indirizzo.",
      "Tocca Autorizzazioni (o Impostazioni sito), poi Fotocamera, poi Consenti.",
      "Torna qui e tocca «Ho riattivato, riprova».",
      "Se non trovi la voce: Impostazioni del telefono → App → Chrome → Autorizzazioni → Fotocamera → Consenti. Nelle versioni nuove: Chrome → ⋮ → Impostazioni → Impostazioni sito → Fotocamera.",
    ],
  },
  mic: {
    titolo: "Il microfono è bloccato",
    sotto: "Senza microfono non posso ascoltarti, ma puoi sempre scrivere.",
    passi: [
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Microfono → Consenti.",
      "Oppure Impostazioni del telefono → App → Chrome → Autorizzazioni → Microfono.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  geo: {
    titolo: "La posizione è bloccata",
    sotto: "Serve solo a mostrarti cosa c'è vicino a te.",
    passi: [
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Posizione → Consenti.",
      "Controlla anche che il GPS del telefono sia acceso.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  push: {
    titolo: "Le notifiche sono bloccate",
    sotto: "Si riattivano dalle impostazioni del telefono, non dall'app.",
    passi: [
      "Impostazioni del telefono → App → Chrome → Notifiche → attiva.",
      "Nella stessa schermata controlla che il canale dei siti non sia silenziato.",
      "Chrome → lucchetto accanto all'indirizzo → Autorizzazioni → Notifiche → Consenti.",
      "Torna qui e tocca «Ho riattivato, riprova».",
    ],
  },
  gallery: {
    titolo: "Scegliere una foto",
    sotto: "Puoi prendere una foto dalla galleria anche senza fotocamera.",
    passi: ["Tocca «Scegli una foto» qui sotto e indica l'immagine."],
  },
};

function openPermFix(kind) {
  const info = PERM_FIX[kind] || PERM_FIX.cam;
  const titolo = $("#permFixTitle");
  const sotto = $("#permFixSub");
  const passi = $("#permFixSteps");
  if (titolo) titolo.textContent = info.titolo;
  if (sotto) sotto.textContent = info.sotto;
  if (passi) passi.innerHTML = info.passi.map((p) => `<li>${esc(p)}</li>`).join("");
  const retry = $("#permFixRetry");
  if (retry) {
    retry.hidden = kind === "gallery";
    retry.textContent = kind === "gallery" ? "" : "Ho riattivato, riprova";
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        await askPerm(kind);
        const st = await permState(kind);
        if (st === "granted") {
          hide("permFix");
          toast(t("perm.fixed"));
        } else {
          toastErr(t("perm.deniedNow"));
        }
      } finally {
        retry.disabled = false;
      }
    };
  }
  const gal = $("#permFixGallery");
  if (gal) {
    gal.hidden = kind !== "cam" && kind !== "gallery";
    gal.onclick = () => {
      hide("permFix");
      const inp = $("#permGalPick") || $("#photoInput");
      if (inp) inp.click();
    };
  }
  const chiudi = $("#permFixClose");
  if (chiudi) chiudi.onclick = () => hide("permFix");
  show("permFix");
}

async function permGo(kind, st) {
  if (st === "denied") {
    openPermFix(kind);
    return;
  }
  // un solo posto fa il lavoro vero: chiede, prova, ricorda l'esito e ridisegna
  await askPerm(kind);
}

function openPerms() {
  permProved.cam = permProved.cam || "";
  show("perms");
  paintPerms();
}

// "prova una notifica": serve a capire subito se gli avvisi arrivano
function paintTestPush() {
  const btn = $("#permTestBtn");
  if (!btn) return;
  // sempre visibile: se il permesso manca lo dice, invece di nascondere il tasto
  btn.hidden = false;
  const can = true;
  btn.onclick = async () => {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      toastErr("Prima accendi gli avvisi qui sopra: senza permesso il telefono non mostra niente, anche se il server manda.");
      return;
    }
    if (!person?.email) {
      toastErr("Prima entra col tuo account: l'avviso va legato a una mail.");
      return;
    }
    try {
      await ensurePush();
      const d = await api("/push/test", { method: "POST", body: JSON.stringify({ email: person.email, device }) });
      if (d.sent) {
        const ok = (d.statuses || []).every((x) => x >= 200 && x < 300);
        toast(ok ? t("perm.testSent") + " Se l'app è aperta la vedi anche qui sopra." : t("perm.testRetry"));
      } else toastErr(t("perm.testOff"));
    } catch (err) {
      toastErr(err.data?.error || t("perm.testOff"));
    }
  };
}

function isInstalled() {
  return window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
}

/* etichette stabili per i dati che finiscono nel database */
const ONB_IT = {
  "onb.g1": "Sto solo guardando", "onb.g2": "Voglio conoscere gente", "onb.g3": "Compagni per un hobby",
  "onb.g4": "Muovermi di più", "onb.g5": "Trovare la mia community", "onb.g6": "Un appuntamento",
  "onb.m1": "Persone della mia età", "onb.m2": "Nessuna preferenza", "onb.m3": "Persone affini", "onb.m4": "Professionisti",
  "onb.m5": "Studenti", "onb.m6": "Neoarrivati in città", "onb.m7": "Genitori", "onb.m8": "Appassionati di sport",
  "onb.o1": "Tranquilla", "onb.o2": "Movimentata", "onb.o3": "All'aperto", "onb.o4": "Culturale",
  "onb.o5": "Sportiva", "onb.o6": "Buon cibo", "onb.o7": "Musica dal vivo", "onb.o8": "Conoscersi piano",
};
const label = (k) => ONB_IT[k] || k;

