/* ---------- v601: avvisi in-app (quelli che arrivano mentre guardi) ---------- */
// il server li tiene gia' pronti (/appnotif): qui li chiedo, li conto sulla
// campanella e li mostro appena arrivano. Senza questo giro, dentro l'app
// non arrivava niente.
let notifItems = [];
let notifSeen = new Set();
let notifTimer = null;
let ianUrl = "/";

function notifIcon(n) {
  const s = String(n.id || "");
  if (s.startsWith("mt:")) return "💛";
  if (s.startsWith("msg:")) return "💬";
  if (s.startsWith("m:")) return "🕐";
  if (s.startsWith("e:")) return "🔔";
  return "✨";
}

function paintBell() {
  const c = $("#bellCount");
  if (!c) return;
  const n = notifItems.filter((x) => !notifSeen.has(x.id)).length + Object.values(unread || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  c.hidden = !n;
  c.textContent = n > 9 ? "9+" : String(n);
}

function mostraInApp(titolo, corpo, url) {
  const box = $("#inAppNotif");
  if (!box) return;
  const t = $("#ianTitle"), b = $("#ianBody");
  if (t) t.textContent = String(titolo || "FUORI").slice(0, 80);
  if (b) b.textContent = String(corpo || "").slice(0, 140);
  ianUrl = String(url || "/");
  box.hidden = false;
  clearTimeout(window.__ianT);
  window.__ianT = setTimeout(() => { box.hidden = true; }, 9000);
}

function nascondiInApp() {
  const box = $("#inAppNotif");
  if (box) box.hidden = true;
}

async function loadNotif(annuncia) {
  try {
    const q = person && person.email ? `email=${encodeURIComponent(person.email)}&d=${encodeURIComponent(device)}` : `d=${encodeURIComponent(device)}`;
    const d = await api(`/appnotif?${q}&t=${Date.now()}`);
    const items = Array.isArray(d.items) ? d.items : [];
    const nuovi = items.filter((x) => x && x.id && !notifSeen.has(x.id));
    notifItems = items;
    if (annuncia && nuovi.length) {
      const n = nuovi[0];
      mostraInApp(n.title, n.body, "/");
      try { navigator.vibrate?.([60, 40, 60]); } catch {}
    }
    paintBell();
    paintNotifList();
  } catch {}
}

function paintNotifList() {
  const box = $("#notifList");
  if (!box || $("#notif").hidden) return;
  if (!notifItems.length) {
    box.innerHTML = `<div class="notif-empty">Niente di nuovo per ora. Quando succede qualcosa — un messaggio nel gruppo, una richiesta, un evento che sta per cominciare — lo trovi qui.</div>`;
    return;
  }
  box.innerHTML = notifItems
    .map((n) => `<button class="notif-item" type="button" data-notif="${esc(n.id)}"><span class="ni-ico" aria-hidden="true">${notifIcon(n)}</span><span class="ni-t"><b>${esc(n.title || "FUORI")}</b><span>${esc(n.body || "")}</span></span></button>`)
    .join("");
  box.querySelectorAll("[data-notif]").forEach((b) => {
    b.onclick = () => {
      notifSeen.add(b.dataset.notif);
      paintBell();
      hide("notif");
    };
  });
}

function openNotif() {
  notifItems.forEach((x) => notifSeen.add(x.id));
  paintBell();
  paintNotifList();
  show("notif");
  loadNotif(false);
}

function startNotif() {
  loadNotif(true);
  clearInterval(notifTimer);
  notifTimer = setInterval(() => {
    if (document.hidden || navigator.onLine === false) return;
    loadNotif(true);
  }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadNotif(true);
  });
  // la push che arriva mentre l'app e' aperta: il service worker me la passa qui
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      const m = e.data || {};
      if (m.type === "fuori-push") {
        mostraInApp(m.title, m.body, m.url || "/");
        loadNotif(false);
      }
    });
  }
  const bell = $("#bellBtn");
  if (bell) bell.onclick = openNotif;
  const ianX = $("#ianClose");
  if (ianX) ianX.onclick = nascondiInApp;
  const ianO = $("#ianOpen");
  if (ianO) ianO.onclick = () => { nascondiInApp(); try { location.href = ianUrl || "/"; } catch {} };
}
