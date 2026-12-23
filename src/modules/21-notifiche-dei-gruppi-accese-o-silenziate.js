/* ---------- notifiche dei gruppi: accese o silenziate ---------- */
let mutes = { all: null, groups: {} };
let muteTarget = null; // 'all' oppure l'id dell'evento

const mutedAll = () => mutes.all !== null && mutes.all !== undefined;
const mutedGroup = (id) => Boolean(id) && Object.prototype.hasOwnProperty.call(mutes.groups, id);

// la campanella dice a colpo d'occhio se questo gruppo è silenziato
function paintMute() {
  const btn = $("#muteBtn");
  if (!btn) return;
  const off = mutedAll() || mutedGroup(chatId);
  btn.textContent = off ? "🔕" : "🔔";
  btn.classList.toggle("muted", off);
}

async function loadMutes() {
  try {
    const d = await api("/mutes?device=" + encodeURIComponent(device));
    mutes = { all: d.all ?? null, groups: d.groups || {} };
  } catch {}
  paintMute();
}

function paintMuteSheet() {
  const off = muteTarget === "all" ? mutedAll() : mutedGroup(muteTarget);
  const state = $("#muteState");
  if (state) state.textContent = t(off ? "mute.stateOff" : "mute.stateOn");
  const back = $('[data-mute="off"]');
  if (back) back.hidden = !off;
}

function openMute(scope) {
  muteTarget = scope || "all";
  const all = muteTarget === "all";
  const ttl = $("#muteTitle"), sub = $("#muteSub");
  if (ttl) ttl.textContent = t(all ? "mute.titleAll" : "mute.titleGroup");
  if (sub) sub.textContent = t(all ? "mute.subAll" : "mute.subGroup");
  paintMuteSheet();
  show("mute");
}

async function saveMute(kind) {
  if (!muteTarget) return;
  const body = { device };
  if (muteTarget === "all") body.scope = "all";
  else body.eventId = muteTarget;
  if (kind === "off") body.off = true;
  else body.days = Number(kind);
  try {
    const d = await api("/mutes", { method: "POST", body: JSON.stringify(body) });
    mutes = { all: d.all ?? null, groups: d.groups || {} };
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
    return;
  }
  paintMute();
  hide("mute");
  toast(t(kind === "off" ? "mute.onToast" : "mute.okToast"));
}

let unreadKey = "";

async function loadUnread() {
  try {
    const d = await api("/unread?device=" + encodeURIComponent(device));
    unread = d.events || {};
  } catch {
    return;
  }
  // arrivato qualcosa di nuovo mentre guardi: un colpo di vibrazione, niente popup
  const chiave = JSON.stringify(unread);
  // niente di nuovo: non ridisegno la lista (era il motivo per cui scattava ogni 12 secondi)
  if (chiave === unreadKey) return;
  if (unreadKey && chiave !== unreadKey && !chatOpen) {
    try { navigator.vibrate?.([60, 40, 60]); } catch {}
  }
  unreadKey = chiave;
  renderList();
  if (active) renderDetail(active);
}

function startUnread() {
  loadUnread();
  clearInterval(unreadTimer);
  // con tanta gente dentro, ogni telefonata si paga: 45 secondi bastano e avanzano
  unreadTimer = setInterval(() => {
    if (chatOpen || document.hidden || navigator.onLine === false) return;
    loadUnread();
  }, 45000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !chatOpen) loadUnread();
    // tornando sull'app: se gli avvisi sono permessi ma l'iscrizione è caduta, la rifaccio
    if (!document.hidden) ensurePush();
  });
}

async function openChat(id, title) {
  peek("chat_aperta", title || "");
  chatOpen = true;
  chatId = id;
  chatLast = 0;
  msgReacts = {};
  $("#chatTitle").textContent = title || t("detail.chat");
  $("#chatList").innerHTML = `<p class="muted">${esc(t("home.loading"))}</p>`;
  show("chat");
  ricordaPannello("chat", { ev: id, t: title || "" });
  paintMute();
  loadMutes();
  chatNeedRead = true;
  await loadChat(true);
  clearInterval(chatTimer);
  chatTimer = setInterval(() => {
    // chat chiusa o schermo spento: nessuna richiesta inutile
    if (document.hidden || navigator.onLine === false) return;
    loadChat(false);
  }, 2500);
}

let chatFirma = "";
let chatNeedRead = true;

function stopChat() {
  chatOpen = false;
  chatFirma = "";
  clearInterval(chatTimer);
  chatTimer = null;
  paintTyping([]);
  loadUnread();
}

// "Luca sta scrivendo…": la riga sparisce da sola quando smette
function paintTyping(names) {
  const el = $("#chatTyping");
  if (!el) return;
  const list = (names || []).filter(Boolean);
  if (!list.length) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  // con più di due: "Bruno, Anna e Luca"
  const shown = list.length > 3 ? list.slice(0, 3).concat("…") : list;
  const label =
    shown.length === 1
      ? shown[0]
      : shown.length === 2
        ? `${shown[0]} e ${shown[1]}`
        : `${shown.slice(0, -1).join(", ")} e ${shown[shown.length - 1]}`;
  const scritto = t(list.length === 1 ? "chat.typingOne" : "chat.typingMany", { n: label });
  if (el.textContent !== scritto) el.textContent = scritto;
}

// dico agli altri che sto scrivendo, al massimo ogni due secondi
function pingTyping() {
  if (!chatOpen || !chatId) return;
  const input = $("#chatInput");
  if (!input || !input.value.trim()) return;
  const now = Date.now();
  if (now - typingSentAt < 2000) return;
  typingSentAt = now;
  api(`/events/${chatId}/typing`, {
    method: "POST",
    body: JSON.stringify({ device, name: person?.firstName || "" }),
  }).catch(() => {});
}

function msgHtml(m) {
  const at = new Intl.DateTimeFormat(LOCALES[lang], { hour: "2-digit", minute: "2-digit" }).format(new Date(m.at));
  let body = esc(m.text);
  if (m.kind === "sticker") {
    const s = STICKER_PACK.find((x) => x.id === m.text) || STICKER_PACK[0];
    body = `<span class="sticker">${s.emoji}</span>`;
  }
  return `<div class="msg ${m.mine ? "mine" : ""}" data-id="${m.id}">${m.mine ? "" : `<span class="who">${esc(m.name)}</span>`}${body}<span class="at">${esc(at)}</span></div>`;
}

// disegna i pallini delle reaction sotto ai messaggi
function paintReacts() {
  const box = $("#chatList");
  if (!box) return;
  box.querySelectorAll(".msg").forEach((el) => {
    const list = msgReacts[el.dataset.id] || [];
    let holder = el.querySelector(".reacts");
    if (!list.length) {
      if (holder) holder.remove();
      return;
    }
    if (!holder) {
      holder = document.createElement("div");
      holder.className = "reacts";
      el.appendChild(holder);
    }
    holder.innerHTML = list
      .map((r) => `<button type="button" class="react-chip${r.mine ? " mine" : ""}" data-msg="${esc(el.dataset.id)}" data-emoji="${r.e}">${r.e}${r.n > 1 ? `<b>${r.n}</b>` : ""}</button>`)
      .join("");
  });
}

function closePicker() {
  document.querySelectorAll("#chatList .react-pick").forEach((el) => el.remove());
}

function openPicker(msgEl) {
  closePicker();
  const pick = document.createElement("div");
  pick.className = "react-pick";
  pick.innerHTML = REACT_EMOJI.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join("");
  msgEl.insertAdjacentElement("afterend", pick);
}

async function sendReact(msgId, emoji) {
  try {
    const d = await api(`/events/${chatId}/messages/${msgId}/react`, {
      method: "POST",
      body: JSON.stringify({ device, emoji }),
    });
    msgReacts[msgId] = d.reactions || [];
  } catch (err) {
    toastErr(err.data?.error || t("toast.error"));
  }
  closePicker();
  paintReacts();
}

// figurine e GIF
function buildStickers() {
  const grid = $("#stickerGrid");
  if (!grid) return;
  grid.innerHTML = STICKER_PACK.map((s) => `<button type="button" data-sticker="${s.id}" aria-label="${s.id}">${s.emoji}</button>`).join("");
}

async function sendMedia(kind, extra) {
  try {
    await api(`/events/${chatId}/messages`, {
      method: "POST",
      body: JSON.stringify({ device, name: person?.firstName || "", kind, ...extra }),
    });
    $("#stickerPad") && ($("#stickerPad").hidden = true);
    await loadChat(false);
  } catch (err) {
    toastErr(err.data?.error || t("chat.err"));
  }
}



async function loadChat(first) {
  if (!chatId || chatBusy) return;
  chatBusy = true;
  try {
    const leggi = chatNeedRead ? "&read=1" : "";
    const data = await api(`/events/${chatId}/messages?device=${encodeURIComponent(device)}&since=${chatLast}${leggi}`);
    chatNeedRead = false;
    unread[chatId] = 0;
    // il pallino sulla barra sparisce appena la chat è davanti agli occhi
    document.querySelectorAll("#chatBtn .unread").forEach((el) => el.remove());
    $("#chatMembers").textContent = t("chat.members", { n: data.members || 0 });
    paintTyping(data.typing || []);
    const box = $("#chatList");
    // scarto quello che è già nello schermo: così non compare due volte
    const fresh = data.messages.filter((m) => !box.querySelector(`.msg[data-id="${m.id}"]`));
    if (first && !fresh.length) {
      box.innerHTML = data.messages.length ? "" : `<p class="muted">${esc(t("chat.empty"))}</p>`;
    }
    if (data.reactions) {
      msgReacts = {};
      for (const r of data.reactions) {
        (msgReacts[r.m] = msgReacts[r.m] || []).push({ e: r.e, n: r.n, mine: r.mine });
      }
    }
    if (fresh.length) {
      // ci sono messaggi nuovi: al prossimo giro segno che li hai visti
      chatNeedRead = true;
      if (box.querySelector(".muted")) box.innerHTML = "";
      box.insertAdjacentHTML("beforeend", fresh.map(msgHtml).join(""));
      chatLast = Math.max(chatLast, fresh[fresh.length - 1].id);
      box.scrollTop = box.scrollHeight;
    }
    paintReacts();
  } catch (err) {
    if (first) $("#chatList").innerHTML = `<p class="muted">${esc(err.data?.error || t("chat.locked"))}</p>`;
  }
  chatBusy = false;
}

async function sendChat(e) {
  e.preventDefault();
  const input = $("#chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  if (input.tagName === "TEXTAREA") input.style.height = "auto";
  try {
    await api(`/events/${chatId}/messages`, { method: "POST", body: JSON.stringify({ text, device, name: person?.firstName || "" }) });
    peek("messaggio", (active && active.event ? active.event.title : "") + " · " + text.slice(0, 50));
    typingSentAt = 0;
    paintTyping([]);
    await loadChat(false);
  } catch (err) {
    toastErr(err.data?.error || t("chat.err"));
    input.value = text;
  }
}

function renderChat() {
  chatLast = 0;
  chatNeedRead = true;
  loadChat(true);
}

