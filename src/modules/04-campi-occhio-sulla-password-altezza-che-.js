/* ---------- campi: occhio sulla password, altezza che segue il testo ---------- */
function tuneFields(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.dataset.eye) return;
    inp.dataset.eye = "1";
    const wrap = document.createElement("span");
    wrap.className = "eye-wrap";
    if (inp.parentNode) {
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
    } else return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "eye";
    btn.setAttribute("aria-label", t("login.showPass"));
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 12S6 5.6 12 5.6 21.8 12 21.8 12 18 18.4 12 18.4 2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
    btn.onclick = () => {
      const hidden = inp.type === "password";
      inp.type = hidden ? "text" : "password";
      btn.classList.toggle("on", hidden);
      btn.setAttribute("aria-label", hidden ? t("login.hidePass") : t("login.showPass"));
    };
    wrap.appendChild(btn);
  });
  scope.querySelectorAll("textarea").forEach((ta) => {
    if (ta.dataset.grow) return;
    ta.dataset.grow = "1";
    const fit = () => {
      if (!ta.offsetParent) return;
      ta.style.height = "auto";
      // nel modulo "Crea evento" i campi di testo sono più bassi, per tenere tutto compatto
      const inCrea = ta.closest("#create");
      const min = inCrea ? (ta.name === "short" ? 64 : 84) : 132;
      const max = inCrea ? 160 : 460;
      ta.style.height = Math.max(min, Math.min(max, ta.scrollHeight + 4)) + "px";
    };
    ta.addEventListener("input", fit);
    fit();
    setTimeout(fit, 60);
  });
}

