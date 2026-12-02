/* ---------- v594: l'umore che cambia davvero la home ---------- */
let onlyMood = false;

function moodName(id) {
  const m = MOODS.find((x) => x.id === id);
  return m ? t("mood." + m.id).toLowerCase() : "";
}

// l'umore non resta un dato buttato: dice quanti eventi gli somigliano
// e ti lascia vedere solo quelli. Se non c'e' niente, lo dice chiaro.
function paintMoodSay() {
  const box = $("#moodSay");
  if (!box) return;
  if (!moodPick) { box.hidden = true; onlyMood = false; return; }
  const m = MOODS.find((x) => x.id === moodPick);
  const n = events.filter((ev) => moodFit(ev)).length;
  const em = $("#moodSayEmoji");
  const tx = $("#moodSayTxt");
  const btn = $("#moodSayBtn");
  if (em) em.textContent = m ? m.emoji : "✨";
  if (tx) {
    const etichetta = moodPick ? t("mood." + moodPick) : "";
    // il numero resta sempre attaccato alla sua parola (spazio indistruttibile):
    // cosi' non va mai a capo da solo lasciando "1" sopra e la frase sotto
    const conta = `${n}\u00A0${n === 1 ? "evento" : "eventi"}`;
    tx.textContent = n
      ? `Oggi: ${etichetta}. ${conta}\u00A0${n === 1 ? "ha" : "hanno"} a che fare con questo.`
      : `Oggi: ${etichetta}. In questo momento non c'è niente che ci somigli: puoi crearlo tu.`;
  }
  if (btn) {
    btn.hidden = !n;
    btn.textContent = onlyMood ? "Mostra tutto" : "Solo questi";
    btn.onclick = () => {
      onlyMood = !onlyMood;
      renderList();
      paintMoodSay();
    };
  }
  box.hidden = false;
}

