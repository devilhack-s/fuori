/* ---------- accesso ---------- */
function openLogin(mail) {
  const f = $("#loginForm");
  if (mail) f.email.value = mail;
  $("#loginError").hidden = true;
  show("login");
}

let resetToken = "";

function openForgot(mail) {
  const f = $("#forgotForm");
  if (!f) return;
  if (mail) f.email.value = mail;
  $("#forgotError").hidden = true;
  $("#forgotDone").hidden = true;
  $("#forgotSubmit").hidden = false;
  show("forgot");
}

async function submitForgot(e) {
  e.preventDefault();
  const f = $("#forgotForm");
  const err = $("#forgotError");
  const btn = $("#forgotSubmit");
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    const r = await api("/forgot", { method: "POST", body: JSON.stringify({ email: f.email.value.trim().toLowerCase() }) });
    btn.hidden = true;
    const done = $("#forgotDone");
    done.hidden = false;
    if (r && r.link) {
      done.innerHTML = `${esc(t("forgot.link"))} <a class="tiny" href="${esc(r.link)}">${esc(t("forgot.open"))}</a>`;
    } else if (r && r.known === false) {
      done.innerHTML = esc(t("forgot.none"));
    } else if (r && r.mail === false) {
      done.innerHTML = `${esc(t("forgot.off"))} <a href="mailto:christianguarrera@gmail.com">christianguarrera@gmail.com</a>`;
    } else {
      done.innerHTML = esc(t("forgot.done"));
    }
  } catch (e2) {
    err.textContent = e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("forgot.send");
  }
}

function openReset(token) {
  if (!token) return;
  resetToken = token;
  const err = $("#resetError");
  if (err) err.hidden = true;
  show("reset");
}

async function submitReset(e) {
  e.preventDefault();
  const f = $("#resetForm");
  const err = $("#resetError");
  const btn = $("#resetSubmit");
  err.hidden = true;
  if (f.password.value !== f.password2.value) {
    err.textContent = t("reset.mismatch");
    err.hidden = false;
    return;
  }
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    await api("/reset", { method: "POST", body: JSON.stringify({ token: resetToken, password: f.password.value }) });
    hide("reset");
    resetToken = "";
    history.replaceState(null, "", location.pathname);
    toast(t("reset.done"));
    openLogin();
  } catch (e2) {
    err.textContent = e2.data?.error === "Link scaduto o già usato. Chiedine un altro." ? t("reset.bad") : e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("reset.send");
  }
}

async function submitLogin(e) {
  e.preventDefault();
  const f = $("#loginForm");
  const err = $("#loginError");
  const btn = $("#loginSubmit");
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = t("login.working");
  try {
    const r = await api("/login", {
      method: "POST",
      body: JSON.stringify({ email: f.email.value.trim().toLowerCase(), password: f.password.value, device }),
    });
    person = { ...r.person, device };
    save(K.person, person);
    if (r.owner) localStorage.setItem(OWNER_TOKEN_KEY, r.owner);
    syncMe();
    try { askPushSoon(); } catch {}
    paintOwner();
    hide("login");
    f.password.value = "";
    toast(t("reg.done"));
    if (!localStorage.getItem("fuori.welDone")) openWelcome();
    loadEvents(true);
  } catch (e2) {
    err.textContent = e2.data?.error || t("login.err");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("login.enter");
  }
}

async function logout() {
  if (!confirm(t("prof.logoutConfirm"))) return;
  try {
    await api("/logout", { method: "POST", body: JSON.stringify({ device }) });
  } catch {}
  person = null;
  localStorage.removeItem(K.person);
  syncMe();
  paintOwner();
  hide("profile");
  toast(t("prof.logout"));
  loadEvents(true);
}

