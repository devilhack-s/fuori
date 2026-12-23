/* ---------- registrazione ---------- */
let regCityAuto = "";
let regCityBusy = null;

function bindRegCity() {
  const inp = $("#regCity");
  if (!inp || inp.dataset.bound === "1") return;
  inp.dataset.bound = "1";
  inp.addEventListener("input", () => {
    inp.dataset.touched = "1";
  });
}

// la città la prende da dove sei: posizione precisa (se c'è) oppure dalla rete
async function trovaCittaRegistrazione() {
  let pos = typeof myPos !== "undefined" && myPos ? myPos : null;
  if (!pos && navigator.geolocation) {
    pos = await new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      try {
        navigator.geolocation.getCurrentPosition(
          (p) => fin({ lat: p.coords.latitude, lng: p.coords.longitude }),
          () => fin(null),
          { enableHighAccuracy: false, timeout: 4500, maximumAge: 600000 }
        );
      } catch { fin(null); }
      setTimeout(() => fin(null), 5000);
    });
  }
  let nome = "";
  try {
    const r = await api(pos ? `/where?lat=${pos.lat.toFixed(5)}&lng=${pos.lng.toFixed(5)}` : "/where");
    nome = String((r && (r.town || r.city || r.prov)) || "").trim();
  } catch {}
  if (!nome && typeof myTown !== "undefined" && myTown) {
    nome = String(myTown).split(",").pop().trim();
  }
  return nome;
}

async function cittaRegistrazione(forza) {
  const inp = $("#regCity");
  if (!inp) return "";
  if (!forza && inp.dataset.touched === "1") return inp.value.trim();
  if (!inp.value.trim() || inp.value.trim() === regCityAuto) {
    if (!regCityBusy) {
      regCityBusy = trovaCittaRegistrazione().finally(() => { regCityBusy = null; });
    }
    const nome = await regCityBusy;
    if (nome && inp.dataset.touched !== "1") {
      inp.value = nome;
      regCityAuto = nome;
    }
  }
  return inp.value.trim();
}

function openRegister() {
  const f = $("#regForm");
  bindRegCity();
  if (person) {
    f.firstName.value = person.firstName || "";
    f.lastName.value = person.lastName || "";
    f.email.value = person.email || "";
    f.phone.value = person.phone || "";
    f.age.value = person.age || "";
    if (person.city && !f.city.value.trim()) f.city.value = person.city;
  }
  // niente Catania fissa: se il campo è vuoto riempie la città vera appena la trova
  if (!f.city.value.trim()) cittaRegistrazione().catch(() => {});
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
  if (!f.city.value.trim()) await cittaRegistrazione();
  const citta = f.city.value.trim();
  const data = {
    firstName: f.firstName.value.trim(),
    lastName: f.lastName.value.trim(),
    email: f.email.value.trim().toLowerCase(),
    phone: f.phone.value.trim(),
    age: Number(f.age.value),
    sex: f.sex.value,
    password: f.password.value,
    city: citta,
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
  else if (!data.password || data.password.length < 8) bad = t("reg.errPassword");
  else if (!citta) { bad = "Scrivi la città dove vivi."; data.city = "Catania"; }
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
