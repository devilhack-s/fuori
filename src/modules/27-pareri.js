/* ---------- pareri ---------- */
async function submitFeedback(e) {
  e.preventDefault();
  const text = $("#fbText").value.trim();
  const err = $("#fbError");
  err.hidden = true;
  if (text.length < 3) { err.textContent = t("fb.err"); err.hidden = false; return; }
  const btn = $("#fbBtn");
  btn.disabled = true;
  try {
    await api("/feedback", {
      method: "POST",
      body: JSON.stringify({
        text,
        email: $("#fbEmail").value.trim(),
        kind: $("#fbKind").value,
        path: location.pathname + location.hash,
        device,
      }),
    });
    $("#fbText").value = "";
    hide("feedback");
    toast(t("fb.ok"));
  } catch {
    err.textContent = t("toast.error");
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

