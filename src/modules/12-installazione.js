/* ---------- installazione ---------- */
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; paintInstall(); });

// dentro l'app installata il pulsante "Installa" non serve più: sparisce
function isStandalone() {
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      navigator.standalone === true
    );
  } catch {
    return false;
  }
}

function paintInstall() {
  const btn = $("#installBtn");
  const hint = $("#installHint");
  if (!btn) return;
  // il tasto resta sempre: se l'app è già aperta come app, non serve
  const inApp = isStandalone();
  btn.hidden = inApp;
  if (hint) {
    hint.hidden = inApp;
  }
  const share = $("#shareBtn");
  if (share) share.className = inApp ? "btn primary" : "btn ghost";
}

window.addEventListener("appinstalled", () => {
  localStorage.setItem("fuori.installed", "1");
  paintInstall();
});

// il link da mandare agli amici: corto e pulito, porta alla pagina di invito
const SHARE_LINK = "https://fuori.fuori-catania.workers.dev/";
let chipsShownNames = new Set();

// due nomi che dicono la stessa cosa: "calcio" e "calcetto" non sono due idee
function ideaRoot(name) {
  const k = String(name || "")
    .toLowerCase()
    .trim()
    .replace(/\s+(a\s*5|a\s*7|a\s*11)$/, "")
    .replace(/calcetto|calcio a 5/g, "calcio")
    .replace(/table tennis/g, "ping pong")
    .replace(/\s+/g, " ");
  return k.split(" ")[0] || k;
}

let shareText = "";
let shareTitle = "FUORI";
let shareLink = "";

// la finestra dove scegli dove mandarlo: WhatsApp, Telegram, Facebook, X, Instagram, email, SMS
function apriCondivisione(testo, titolo, link) {
  shareText = String(testo || t("share.text")).replace(/\s*¶\s*/g, "\n\n");
  shareTitle = titolo || "FUORI";
  shareLink = link || SHARE_LINK;
  const p = $("#sharePreview");
  if (p) p.textContent = shareText.length > 190 ? shareText.slice(0, 190).replace(/\s+\S*$/, "") + "…" : shareText;
  show("share");
}

async function condividiCon(app) {
  const u = encodeURIComponent(shareLink);
  const tx = encodeURIComponent(shareText);
  const insieme = encodeURIComponent(shareText + "\n" + shareLink);
  const apri = (url, stessaScheda) => {
    if (stessaScheda) { location.href = url; return; }
    const w = window.open(url, "_blank", "noopener,noreferrer");
    if (!w) location.href = url;
  };
  if (app === "whatsapp") return apri(`https://wa.me/?text=${insieme}`);
  if (app === "telegram") return apri(`https://t.me/share/url?url=${u}&text=${tx}`);
  if (app === "facebook") return apri(`https://www.facebook.com/sharer/sharer.php?u=${u}`);
  if (app === "x") return apri(`https://twitter.com/intent/tweet?text=${tx}&url=${u}`);
  if (app === "mail") return apri(`mailto:?subject=${encodeURIComponent(shareTitle)}&body=${insieme}`, true);
  if (app === "sms") return apri(`sms:?&body=${insieme}`, true);
  if (app === "copia") {
    try { await navigator.clipboard.writeText(shareText + " " + shareLink); toast(t("share.copied")); }
    catch { toast(shareLink); }
    return;
  }
  // Instagram (e le altre app del telefono): passa dal foglio di sistema
  if (navigator.share) {
    try { await navigator.share({ title: shareTitle, text: shareText, url: shareLink }); }
    catch (err) { if (err && err.name !== "AbortError") condividiCon("copia"); }
    return;
  }
  condividiCon("copia");
}

async function onShare() {
  apriCondivisione(t("share.text"), "FUORI");
}

// i tre tocchi, spiegati uno per uno: servono quando Chrome non ci lascia
// installare da qui (per esempio in navigazione anonima)
function passiInstall() {
  return `<b>${esc(t("install.passiTitolo"))}</b><ol class="passi"><li>${esc(t("install.passo1"))}</li><li>${esc(t("install.passo2"))}</li><li>${esc(t("install.passo3"))}</li></ol>`;
}

async function copiaLink() {
  try {
    await navigator.clipboard.writeText(SHARE_LINK);
    toast(t("install.copiato"));
  } catch {
    toast(SHARE_LINK);
  }
}

function installSheet(android) {
  const ttl = $("#installTitle"), body = $("#installBody"), how = $("#installHow");
  const pwa = $("#installPwa"), apk = $("#installApk"), note = $("#installNote");
  if (ttl) ttl.textContent = t("install.title");
  if (body) body.hidden = true;
  // l'APK aggiornato serve a chi ha già l'app: gli avvisi passano dal canale FUORI,
  // con suono e vibrazione, invece che dal canale silenzioso di Chrome
  if (apk) apk.hidden = true;
  if (!android) {
    if (how) how.textContent = t("install.iosBody");
    if (pwa) pwa.hidden = true;
    if (note) { note.hidden = true; note.textContent = ""; }
    show("install");
    return;
  }
  const pronto = Boolean(deferredPrompt);
  if (apk) {
    apk.hidden = false;
    apk.textContent = t("install.apkdl");
  }
  if (how) {
    if (pronto) how.textContent = t("install.pwaBody");
    else how.innerHTML = passiInstall();
  }
  if (pwa) {
    pwa.hidden = false;
    pwa.textContent = pronto ? t("install.ora") : t("install.copia");
    pwa.dataset.modo = pronto ? "prompt" : "copia";
  }
  if (note) {
    note.hidden = false;
    note.textContent = pronto ? t("install.vecchia") : t("install.anonimo") + " " + t("install.vecchia");
  }
  show("install");
}

// scarica il file dell'app: parte subito, senza passare da nessun negozio
function downloadApk() {
  peek("download_apk", "");
  const url = "/fuori.apk?d=" + encodeURIComponent(device) + "&t=" + Date.now();
  // il file arriva come "allegato": il browser lo scarica e la pagina resta qui
  window.location.href = url;
  const ttl = $("#installTitle"), how = $("#installHow");
  if (ttl) ttl.textContent = t("install.apkTitle");
  if (how) how.textContent = t("install.apkBody");
}

async function onInstall() {
  const android = /Android/i.test(navigator.userAgent || "");
  // dall'Android si può installare senza scaricare niente: è la strada che
  // non si chiude da sola e si aggiorna da sola. Il file APK resta come seconda scelta.
  if (android) {
    // se Chrome ci ha dato il permesso di installare da qui, lo faccio subito (è la strada giusta)
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === "accepted") toast(t("install.done"));
      deferredPrompt = null;
      return;
    }
    installSheet(true);
    return;
  }
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === "accepted") toast(t("install.done"));
    deferredPrompt = null;
    return;
  }
  installSheet(false);
}

