/* ---------- una foto in grande, quando la vuoi guardare bene ---------- */
// se le foto sono più di una si scorrono lì dentro, senza chiudere e riaprire
let fotoLista = [];
let fotoIndice = 0;
let fotoToccoX = 0;
let fotoToccoY = 0;
let fotoScorsa = false;

// le foto dello stesso gruppo: la scheda in home, il dettaglio, la griglia delle verifiche
function fotoDelGruppo(img) {
  try {
    const gruppo = img && img.closest && img.closest(".det-photos, .ev-photos, .foto-grid, .pgrid, .pf-photos-grid");
    if (gruppo) {
      const imgs = [...gruppo.querySelectorAll("img")].filter((i) => i.getAttribute("src"));
      if (imgs.length > 1) return imgs;
    }
  } catch {}
  return img ? [img] : [];
}

function mostraFoto(i) {
  const box = $("#fotoBig");
  if (!box || !fotoLista.length) return;
  const n = fotoLista.length;
  fotoIndice = ((Number(i) || 0) % n + n) % n;
  const img = box.querySelector("img");
  const foto = fotoLista[fotoIndice];
  const url = foto.currentSrc || foto.src || "";
  if (img && url) {
    img.src = url;
    img.alt = foto.alt || "";
  }
  const num = box.querySelector(".fb-n");
  if (num) num.textContent = n > 1 ? `${fotoIndice + 1} / ${n}` : "";
  box.classList.toggle("fb-multi", n > 1);
}

function vediFoto(url, alt, img) {
  const box = $("#fotoBig");
  if (!box || !url) return;
  fotoLista = fotoDelGruppo(img);
  if (!fotoLista.length) fotoLista = [{ src: url, alt: alt || "" }];
  const i = fotoLista.findIndex((f) => (f.currentSrc || f.src || "") === url);
  fotoIndice = i > 0 ? i : 0;
  mostraFoto(fotoIndice);
  box.hidden = false;
  document.body.style.overflow = "hidden";
}

function chiudiFoto() {
  const box = $("#fotoBig");
  if (!box) return;
  box.hidden = true;
  box.classList.remove("fb-multi");
  fotoLista = [];
  fotoIndice = 0;
  const img = box.querySelector("img");
  if (img) img.removeAttribute("src");
  if (!openSheets.size) document.body.style.overflow = "";
}

