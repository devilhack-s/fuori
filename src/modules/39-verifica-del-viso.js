/* ---------- verifica del viso ---------- */
let vStream = null;
let vShotData = "";

function openVerify() {
  if (!person?.email) {
    toastErr(t("verify.needLogin"));
    return;
  }
  show("verify");
  paintVerify();
}

function paintVerify() {
  const st = $("#vState");
  const open = $("#vOpen");
  const send = $("#vDone");
  if (!st || !open || !send) return;
  if (person?.verified) {
    st.textContent = t("verify.already");
    open.hidden = true;
    send.hidden = true;
    return;
  }
  open.hidden = false;
  st.textContent = person?.facePending ? t("verify.pending") : t("verify.hint");
  if (!vShotData) {
    open.textContent = t("verify.open");
    send.hidden = true;
  }
}

async function vStart() {
  const open = $("#vOpen");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toastErr(t("verify.noCamFound"));
    hide("verify");
    show("perms");
    return false;
  }
  if (open) open.disabled = true;
  let stream = null;
  let err = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 } }, audio: false });
  } catch (e1) {
    // alcuni telefoni rifiutano "facingMode": riprovo senza vincoli
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } catch (e2) {
      err = e2 || e1;
    }
  }
  if (open) open.disabled = false;
  if (!stream) {
    const name = (err && err.name) || "";
    const blocked = name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError";
    // per la verifica serve un selfie scattato adesso: la galleria non vale
    const st = $("#vState");
    if (st)
      st.textContent = blocked
        ? "La fotocamera è bloccata dal telefono. Per la verifica serve un selfie scattato adesso: riaprila qui sotto e riprova."
        : "Questo telefono non mi dà la fotocamera, e senza selfie dal vivo non posso verificarti.";
    if (blocked) openPermFix("cam");
    return false;
  }
  vStream = stream;
  const video = $("#vVideo");
  const img = $("#vShot");
  if (!video) return;
  img.hidden = true;
  video.hidden = false;
  video.muted = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("autoplay", "");
  video.srcObject = vStream;
  video.play().catch(() => {});
  if (open) {
    open.textContent = t("verify.take");
    open.onclick = vCapture;
  }
  return true;
}

function vStopCam() {
  if (vStream) vStream.getTracks().forEach((tr) => tr.stop());
  vStream = null;
  const video = $("#vVideo");
  if (video) video.hidden = true;
}

function vCapture() {
  const video = $("#vVideo");
  if (!video || !video.videoWidth) return;
  const w = Math.min(560, video.videoWidth);
  const h = Math.round((video.videoHeight / video.videoWidth) * w);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(video, 0, 0, w, h);
  vShotData = canvas.toDataURL("image/jpeg", 0.82);
  vStopCam();
  const img = $("#vShot");
  img.src = vShotData;
  img.hidden = false;
  const open = $("#vOpen");
  open.textContent = t("verify.again");
  open.onclick = vStart;
  $("#vDone").hidden = false;
}

async function vSend() {
  if (!vShotData || !person?.email) return;
  const btn = $("#vDone");
  btn.disabled = true;
  btn.textContent = t("verify.sending");
  try {
    const r = await api("/verify/face", { method: "POST", body: JSON.stringify({ email: person.email, data: vShotData, device }) });
    vShotData = "";
    if (r && r.verified) {
      person.verified = true;
      person.facePending = false;
      save(K.person, person);
      vStopCam();
      hide("verify");
      paintOwner();
      renderProfileBadges();
      toast(t("verify.already"));
    } else {
      person.facePending = true;
      save(K.person, person);
      toast(t("verify.sent"));
    }
    await refreshMe();
    paintVerify();
    renderProfileBadges();
  } catch (e) {
    const msg = e?.data?.error || t("toast.error");
    // niente vicolo cieco: il messaggio resta scritto e si può rifare subito
    vShotData = "";
    vStopCam();
    const shot = $("#vShot");
    if (shot) shot.hidden = true;
    const st = $("#vState");
    if (st) st.textContent = msg;
    const openBtn = $("#vOpen");
    if (openBtn) {
      openBtn.textContent = t("verify.open");
      openBtn.onclick = vStart;
    }
    const sendBtn = $("#vDone");
    if (sendBtn) sendBtn.hidden = true;
    toastErr(msg);
    await refreshMe();
    paintVerify();
  } finally {
    btn.disabled = false;
    btn.textContent = t("verify.send");
  }
}

async function vFromFile(file) {
  const st = $("#vState");
  try {
    if (st) st.textContent = t("verify.reading");
    vShotData = await shrink(file, 900, 0.85);
    const img = $("#vShot");
    if (img) { img.src = vShotData; img.hidden = false; }
    const open = $("#vOpen");
    if (open) { open.textContent = t("verify.open"); open.onclick = vStart; }
    const send = $("#vDone");
    if (send) send.hidden = false;
    if (st) st.textContent = t("verify.check");
  } catch {
    if (st) st.textContent = t("verify.hint");
    toastErr(t("prof.photoErr"));
  }
}

