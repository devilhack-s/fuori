/* ---------- v639: pioggia di caratteri dietro le due pillole ---------- */
function pioggiaPillole() {
  const cv = document.getElementById("pillsRain");
  const fila = document.querySelector(".pills-hero");
  const hero = cv && cv.parentElement;
  if (!cv || !fila || !hero || !cv.getContext) return;
  let calmo = false;
  try { calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch {}
  const rete = navigator.connection && /(^|-)2g$/.test(navigator.connection.effectiveType || "");
  if (calmo || rete) { cv.hidden = true; return; }
  const ctx = cv.getContext("2d");
  if (!ctx) { cv.hidden = true; return; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const CAR = "0123456789ABCDEF<>/[]{}*+=#%$01";
  const px = 18;
  const py = 26;
  let W = 0;
  let H = 0;
  let passo = 17;
  let colonne = [];
  let vivo = false;
  let timer = 0;

  function misura() {
    const hr = hero.getBoundingClientRect();
    const fr = fila.getBoundingClientRect();
    if (!fr.width || !fr.height) return;
    W = Math.round(fr.width + px * 2);
    H = Math.round(fr.height + py * 2);
    passo = W < 380 ? 14 : 17;
    cv.style.left = Math.round(fr.left - hr.left - px) + "px";
    cv.style.top = Math.round(fr.top - hr.top - py) + "px";
    cv.style.width = W + "px";
    cv.style.height = H + "px";
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const n = Math.max(1, Math.ceil(W / passo));
    colonne = [];
    for (let i = 0; i < n; i++) {
      colonne.push({ x: i * passo + 3, y: Math.random() * -H * 1.4, v: 0.6 + Math.random() * 1.7 });
    }
    vivo = true;
  }

  function disegna() {
    if (!vivo) return;
    // spento quando la home non si vede: niente lavoro inutile
    if (document.hidden || hero.offsetParent === null) return;
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,.17)";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.font = "600 " + (passo - 4) + "px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
    ctx.textBaseline = "top";
    const meta = W / 2;
    for (const c of colonne) {
      const d = Math.abs(c.x - meta) / Math.max(1, meta);
      const alfa = 0.08 + 0.7 * d;
      ctx.fillStyle = c.x < meta ? "rgba(255,112,92," + alfa + ")" : "rgba(122,206,255," + alfa + ")";
      ctx.fillText(CAR[Math.floor(Math.random() * CAR.length)], c.x, c.y);
      c.y += c.v;
      if (c.y > H + 20) {
        c.y = -20 - Math.random() * H * 0.5;
        c.v = 0.6 + Math.random() * 1.7;
      }
    }
  }

  misura();
  if (!vivo) return;
  window.addEventListener("resize", misura);
  window.addEventListener("orientationchange", misura);
  setTimeout(misura, 900);
  timer = setInterval(disegna, 85);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clearInterval(timer); timer = 0; } else if (!timer) timer = setInterval(disegna, 85);
  });
}

