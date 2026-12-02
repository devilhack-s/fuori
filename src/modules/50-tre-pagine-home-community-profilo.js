/* ---------- tre pagine: home, community, profilo ---------- */

let view = "home";
let feedPosts = [];
let feedNext = null;
let feedBusy = false;
let cmPostId = "";
let postData = "";

function meEmail() {
  return person && person.email ? String(person.email).toLowerCase() : "";
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return (((parts[0] || "?")[0] || "?") + ((parts[1] || "")[0] || "")).toUpperCase();
}

function agoTime(ts) {
  const d = Date.now() - Number(ts || 0);
  if (d < 60000) return t("feed.now");
  const m = Math.floor(d / 60000);
  if (m < 60) return t("feed.min", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("feed.hour", { n: h });
  const g = Math.floor(h / 24);
  if (g < 7) return t("feed.day", { n: g });
  return fmtWhen(ts);
}

function pushStep(tag) {
  try {
    history.pushState({ fuori: tag }, "");
  } catch {}
}

function paintNav() {
  document.querySelectorAll(".tab[data-view]").forEach((b) => {
    b.classList.toggle("on", b.dataset.view === view);
  });
}

