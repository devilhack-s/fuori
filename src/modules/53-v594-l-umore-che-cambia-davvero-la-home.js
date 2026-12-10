/* ---------- v594: l'umore che cambia davvero la home ---------- */
// se oggi ho scelto l'emozione, la lista resta filtrata anche dopo il refresh:
// è quello che ho scelto. "Mostra tutti" lo ricorda.
let onlyMood = Boolean(moodPick) && localStorage.getItem("fuori.moodOnly") !== "0";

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
      : `Oggi: ${etichetta}. Nessun evento adesso: puoi crearlo tu.`;
  }
  if (btn) {
    // anche con zero eventi il pulsante serve: riapre la lista intera
    btn.hidden = false;
    btn.textContent = onlyMood ? "Mostra tutti gli eventi" : "Vedi solo questi";
    btn.onclick = () => {
      onlyMood = !onlyMood;
      try { localStorage.setItem("fuori.moodOnly", onlyMood ? "1" : "0"); } catch {}
      renderList();
      paintMoodSay();
    };
  }
  box.hidden = false;
}

