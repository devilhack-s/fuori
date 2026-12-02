/* ---------- notifiche ---------- */
function askPushSoon(force) {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
  // solo dopo la registrazione o dentro l'app installata: prima non chiediamo niente
  if (!person && !isInstalled()) return;
  if (Notification.permission !== "default") return;
  if (!force && sessionStorage.getItem("fuori.pushAsked")) return;
  sessionStorage.setItem("fuori.pushAsked", "1");
  setTimeout(showPushCard, force ? 600 : 3000);
}

function showPushCard() {
  if (Notification.permission !== "default" || document.getElementById("pushCard")) return;
  const el = document.createElement("div");
  el.className = "veil";
  el.id = "pushCard";
  el.innerHTML = `<div class="vcard"><h3>${esc(t("push.title"))}</h3><p>${esc(t("push.sub"))}</p>
    <div class="cookie-actions"><button class="btn ghost sm" data-no>${esc(t("push.no"))}</button>
    <button class="btn primary sm" data-yes>${esc(t("push.yes"))}</button></div></div>`;
  document.body.appendChild(el);
  el.querySelector("[data-no]").onclick = () => el.remove();
  el.querySelector("[data-yes]").onclick = async () => { el.remove(); await enablePush(); };
}

function urlB64(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

// se il telefono ha già dato il permesso, l'avviso si attiva da solo
// dentro l'app-guscio le notifiche le firma Chrome: spiego come averle a nome FUORI
function inTwa() {
  try {
    return String(document.referrer || "").startsWith("android-app://");
  } catch {
    return false;
  }
}

function paintTwaBar() {
  const bar = $("#twaBar");
  if (!bar) return;
  const off = localStorage.getItem("fuori.twaBarOff") === "1";
  bar.hidden = !inTwa() || off;
  const no = $("#twaBarNo");
  if (no)
    no.onclick = () => {
      localStorage.setItem("fuori.twaBarOff", "1");
      bar.hidden = true;
    };
  const btn = $("#twaBarBtn");
  if (btn) btn.onclick = () => show("howInstall");
  const go = $("#twaOpen");
  if (go) go.onclick = () => { window.open("https://fuori.fuori-catania.workers.dev/", "_blank"); };
}

async function ensurePush() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
  if (Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // l'iscrizione scaduta o col permesso tolto non riceve piu': la rifaccio
    if (sub && sub.expirationTime && sub.expirationTime < Date.now()) {
      try { await sub.unsubscribe(); } catch {}
      sub = null;
    }
    if (!sub) {
      const { key } = await api("/push/key");
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) });
    }
    await api("/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub, device, email: person?.email || "" }) });
    paintPushBar();
  } catch {}
}

// la barra che ricorda di accendere gli avvisi, finché non sono accesi
async function paintPushBar() {
  const bar = $("#pushAsk");
  if (!bar) return;
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    bar.hidden = true;
    return;
  }
  if (sessionStorage.getItem("fuori.pushBarOff") === "1") {
    bar.hidden = true;
    return;
  }
  let needs = Notification.permission !== "granted";
  if (!needs) {
    try {
      const reg = await navigator.serviceWorker.ready;
      needs = !(await reg.pushManager.getSubscription());
    } catch {
      needs = true;
    }
  }
  bar.hidden = !needs;
}

function apriPushHelp() {
  const box = $("#pushHelpState");
  if (box) {
    box.innerHTML = `<ol class="passi"><li>${esc(t("pushHelp.step1"))}</li><li>${esc(t("pushHelp.step2"))}</li><li>${esc(t("pushHelp.step3"))}</li></ol>
      <p class="muted">${esc(t("pushHelp.anonimo"))}</p>
      <p class="muted" id="pushServer"></p>`;
  }
  show("pushHelp");
  // lo stato del server: così si capisce se il problema è qui o sul telefono
  (async () => {
    const el = $("#pushServer");
    if (!el) return;
    try {
      const s = await api(`/push/state?device=${encodeURIComponent(device)}${person?.email ? "&email=" + encodeURIComponent(person.email) : ""}`);
      el.textContent = s.subs
        ? `Sul server risultano ${s.subs} avvisi attivi per te${s.stato?.fail ? ", l'ultimo invio non è andato a buon fine" : s.stato?.ok ? ", l'ultimo invio è stato accettato" : ""}.`
        : "Sul server non c'è ancora nessun avviso attivo per questo telefono: tocca Accendi.";
    } catch {}
  })();
}

// riprova dopo che ha toccato le impostazioni: se ora è concesso, iscrivo subito
async function riprovaPush() {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "denied") { toast(t("pushHelp.ancora")); return; }
  hide("pushHelp");
  enablePush();
}

async function enablePush() {
  if (!("serviceWorker" in navigator) || typeof Notification === "undefined") { toast(t("push.blocked")); return; }
  if (Notification.permission === "denied") { apriPushHelp(); return; }
  const perm = await Notification.requestPermission();
  if (perm === "denied") { apriPushHelp(); return; }
  if (perm !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api("/push/key");
    let existing = await reg.pushManager.getSubscription();
    if (existing && existing.expirationTime && existing.expirationTime < Date.now()) {
      try { await existing.unsubscribe(); } catch {}
      existing = null;
    }
    const sub = existing || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) }));
    await api("/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub, device, email: person?.email || "" }) });
    toast(t("push.ok"));
    paintPushBar();
  } catch {
    toastErr(t("push.blocked"));
  }
}

