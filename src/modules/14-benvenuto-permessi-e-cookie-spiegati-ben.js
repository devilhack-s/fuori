/* ---------- benvenuto: permessi e cookie spiegati bene, subito ---------- */
function openWelcome(force) {
  const el = $("#welcome");
  if (!el) return;
  if (force) localStorage.removeItem("fuori.welDone");
  if (localStorage.getItem("fuori.welDone")) return;
  // questa schermata chiede tutto: niente avviso separato sulle sole notifiche
  sessionStorage.setItem("fuori.pushAsked", "1");
  const now = $("#welNow");
  if (now) now.hidden = true;
  const all = $("#welAll");
  if (all) { all.disabled = false; all.textContent = t("wel.all"); }
  const cv = $("#cookieVeil");
  if (cv) cv.hidden = true;
  el.hidden = false;
}

function closeWelcome() {
  const el = $("#welcome");
  if (el) el.hidden = true;
  localStorage.setItem("fuori.welDone", "1");
  const veil = $("#cookieVeil");
  if (veil && !localStorage.getItem(K.consent)) veil.hidden = false;
  if (person && !person.photo) setTimeout(() => { if (!document.querySelector(".sheet:not([hidden])")) openProfile(); }, 600);
}

async function welcomeAll() {
  const all = $("#welAll");
  const now = $("#welNow");
  const say = (k) => { if (now) { now.textContent = t(k); now.hidden = false; } };
  if (all) { all.disabled = true; all.textContent = t("wel.busy"); }
  // ogni richiesta ha un tetto di tempo: se il telefono non risponde, si va avanti lo stesso
  const vTimer = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(r, ms))]);
  const askMedia = (kind) =>
    vTimer(
      navigator.mediaDevices
        .getUserMedia({ [kind]: true })
        .then((s) => s.getTracks().forEach((x) => x.stop()))
        .catch(() => null),
      4500
    );
  try {
    if ("Notification" in window && Notification.permission === "default") {
      say("wel.s1");
      await vTimer(Notification.requestPermission(), 4000);
    }
    say("wel.s2");
    await vTimer(locate(), 4500);
    say("wel.s3");
    await askMedia("video");
    say("wel.s4");
    await askMedia("audio");
  } catch {}
  localStorage.setItem("fuori.permsAsked", "1");
  if (now) now.hidden = true;
  if (all) { all.disabled = false; all.textContent = t("wel.all"); }
  chooseConsent("all");
  // se il telefono ha concesso le notifiche, l'iscrizione push parte da qui
  await ensurePush();
  closeWelcome();
  toast(t("wel.ok"));
}

let tracked = false;
function track() {
  if (tracked) return;
  tracked = true;
  lastView = "";
  sendView("home");
  startPresence();
}

