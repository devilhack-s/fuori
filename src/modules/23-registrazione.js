/* ---------- registrazione ---------- */
function openRegister() {
  const f = $("#regForm");
  if (person) {
    f.firstName.value = person.firstName || "";
    f.lastName.value = person.lastName || "";
    f.email.value = person.email || "";
    f.phone.value = person.phone || "";
    f.age.value = person.age || "";
  }
  $("#regError").hidden = true;
  show("register");
}

function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v); }
function validPhone(v) { return /^\+?[0-9\s.\-()]{8,18}$/.test(v); }

async function submitRegister(e) {
  e.preventDefault();
  const f = $("#regForm");
  const err = $("#regError");
  const btn = $("#regBtn");
  const data = {
    firstName: f.firstName.value.trim(),
    lastName: f.lastName.value.trim(),
    email: f.email.value.trim().toLowerCase(),
    phone: f.phone.value.trim(),
    age: Number(f.age.value),
    sex: f.sex.value,
    password: f.password.value,
    city: f.city.value.trim() || "Catania",
    consent: f.consent.checked,
    interests: onb.interests || [],
    categories: onb.categories || [],
    goals: (onb.goals || []).map(label),
    meet: (onb.meet || []).map(label),
    outings: (onb.outings || []).map(label),
    locale: lang,
    device,
  };
  let bad = "";
  if (!data.firstName || !data.lastName) bad = t("reg.err");
  else if (!validEmail(data.email)) bad = t("reg.errEmail");
  else if (!validPhone(data.phone)) bad = t("reg.errPhone");
  else if (!(data.age >= 18 && data.age <= 99)) bad = t("reg.errAge");
  else if (data.password.length < 8) bad = t("reg.errPassword");
  if (bad) {
    err.textContent = bad;
    err.hidden = false;
    sendFriction("errore_campo", bad.slice(0, 50));
    return;
  }
  btn.disabled = true;
  btn.textContent = t("common.sending");
  try {
    const res = await api("/register", { method: "POST", body: JSON.stringify(data) });
    person = res.person ? { ...res.person, device } : { ...data, photo: "", bio: "", lookingFor: "", done: "" };
    regOpenedAt = 0;
    save(K.person, person);
    save(K.onb, onb);
    syncMe();
    paintOwner();
    hide("register");
    toast(t("toast.registered"));
    openWelcome(true);
  } catch (e2) {
    if (e2.data?.emailTaken) { hide("register"); openLogin(data.email); return; }
    err.textContent = e2.data?.error || t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = t("reg.submit");
  }
}

