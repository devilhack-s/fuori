/* ---------- v708: i miei hobby, tanti e tutti da scegliere ---------- */
// Nel profilo ognuno sceglie fino a 10 hobby, divisi per gruppi, come in una
// vera scheda di presentazione. Si salvano in "interests": così li vedono anche
// le persone quando fai match e i gusti in comune funzionano davvero.
const HOBBY_MAX = 10;
const HOBBY_GRUPPI = [
  { n: "Benessere e lifestyle", items: [
    ["💖", "Self love"], ["🔮", "Astrologia"], ["🔮", "Tarocchi"], ["🌼", "Cura di sé"],
    ["🧘", "Meditazione"], ["💄", "Make up"], ["🧘", "Mindfulness"], ["🧖", "Sauna"],
    ["📈", "Crescita personale"], ["🧴", "Skincare"], ["🕯", "Spa"], ["🦋", "Provare cose nuove"],
    ["🧘", "Yoga"], ["🏃", "Vita attiva"],
  ] },
  { n: "Cibo e bevande", items: [
    ["🍢", "Tour gastronomici"], ["🍴", "Cibo"], ["☕", "Caffè"], ["🥞", "Brunch"],
    ["🍺", "Birre artigianali"], ["🍵", "Tè"], ["🍷", "Enogastronomia"], ["🍣", "Sushi"],
    ["🧋", "Bubble tea"], ["🌮", "Street Food"], ["🫐", "Açaí"], ["🍗", "BBQ"],
    ["🍜", "Pho"], ["🥗", "Dieta vegana"], ["🍦", "Gelato"], ["🍱", "Cibo coreano"],
    ["🍜", "Ramen"], ["🍹", "Cocktail"], ["🍰", "Dolci"], ["🍸", "Mocktail"],
  ] },
  { n: "Creatività", items: [
    ["💻", "Freelancer"], ["🗿", "Tatuaggi"], ["🖼", "Arte"], ["💃", "Ballare"],
    ["📝", "Poesia"], ["👟", "Sneakers"], ["♻️", "Upcycling"], ["👗", "Moda vintage"],
    ["🎤", "A cappella"], ["🎶", "Coro"], ["🪄", "Content Creation"], ["🦸", "Cosplay"],
    ["🖍", "Disegnare"], ["💼", "Imprenditoria"], ["✈️", "Scambi culturali"], ["📈", "Investimenti"],
    ["📚", "Letteratura"], ["🎻", "Suonare uno strumento"], ["🎼", "Scrivere musica"],
    ["🖼", "NFT"], ["🎨", "Pittura"], ["🏠", "Mercato immobiliare"], ["🎤", "Cantare"],
    ["✍️", "Scrittura"], ["📷", "Fotografia"], ["🛠", "Fai da te"], ["🗣", "Tandem linguistico"],
    ["👠", "Moda"], ["💻", "Blogging"],
  ] },
  { n: "Fandom", items: [
    ["📼", "Cresciute negli anni '90"], ["🏀", "NBA"], ["⚾", "MLB"],
    ["🎲", "Dungeons & Dragons"], ["⚡", "Harry Potter"], ["📖", "Manga"],
    ["🦸", "Marvel"], ["🏰", "Disney"], ["🦸", "Comic-con"],
  ] },
  { n: "Gaming", items: [
    ["🎮", "Esport"], ["🎮", "Among Us"], ["🕹", "Atari"], ["🎮", "Fortnite"],
    ["🏆", "League of Legends"], ["🕹", "Nintendo"], ["🎮", "Playstation"],
    ["🎮", "Roblox"], ["🎮", "Xbox"],
  ] },
  { n: "Musica", items: [
    ["🎸", "Band musicali"], ["🙏", "Musica gospel"], ["🎸", "Musica rock"], ["🇯🇵", "J-Pop"],
    ["🎤", "Hip hop"], ["🤠", "Musica country"], ["🎸", "Musica funk"], ["🎤", "Grime"],
    ["🇬🇧", "Britpop anni '90"], ["🪘", "Reggaeton"], ["💻", "Musica elettronica"],
    ["🤘", "Heavy metal"], ["🎤", "Musica trap"], ["🇰🇷", "K-Pop"], ["🎵", "Musica"],
    ["🎭", "Opera"], ["💃", "Musica latina"], ["🪕", "Musica folk"], ["🔊", "Musica house"],
    ["⚡", "EDM"], ["🎵", "R&B"], ["🎷", "Jazz"], ["🔊", "Techno"], ["🎤", "Musica indie"],
    ["🎸", "Musica alternativa"], ["🎤", "Musica pop"], ["🎸", "Punk rock"], ["🎤", "Musica rap"],
    ["🎵", "Musica soul"],
  ] },
  { n: "Natura e avventure", items: [
    ["⛵", "Vela"], ["⛷", "Sci"], ["🏂", "Snowboarding"], ["🍹", "Beach bar"],
    ["🚤", "Moto d'acqua"], ["🚶", "Passeggiate"], ["🤿", "Tuffi"], ["🚣", "Canottaggio"],
    ["🌳", "Natura"], ["🏄", "Surf"], ["🐕", "Portare a spasso il cane"], ["🚗", "Viaggi in auto"],
    ["🛋", "Couchsurfing"], ["🎒", "Backpacking"], ["🤿", "Immersioni in apnea"],
    ["🏔", "Montagna"], ["🏄", "Paddle Boarding"], ["🪂", "Parapendio"],
    ["🧗", "Arrampicata su roccia"], ["🧖", "Sauna e terme"], ["🧺", "Picnic"],
    ["✈️", "Viaggiare"], ["⛺", "Campeggio"], ["🎣", "Pesca"], ["🥾", "Trekking"],
  ] },
  { n: "Passatempi da casa", items: [
    ["🎲", "Giochi da tavolo"], ["💡", "Quiz"], ["🍳", "Cucina"], ["🪴", "Giardinaggio"],
    ["📺", "Maratona di serie TV"], ["🏋️", "Allenamento a casa"], ["🎮", "Videogiochi online"],
    ["🛒", "Shopping online"], ["📚", "Leggere"], ["🧁", "Pasticceria"],
  ] },
  { n: "Social e contenuti", items: [
    ["🎙", "Podcast"], ["🎥", "Vlogging"], ["😂", "Meme"], ["🌐", "Metaverso"],
    ["📌", "Pinterest"], ["📱", "Social media"], ["☁️", "SoundCloud"], ["🎧", "Spotify"],
    ["📱", "TikTok"], ["📺", "Twitch"], ["🕶", "Realtà virtuale"], ["▶️", "YouTube"],
    ["📝", "Scrivere un blog"],
  ] },
];

// da nome a emoji: serve per mostrare i pallini scelti in cima
const HOBBY_EMOJI = (() => {
  const m = {};
  for (const g of HOBBY_GRUPPI) for (const [e, n] of g.items) if (!m[n]) m[n] = e;
  return m;
})();

let hobbySel = [];
let hobbyTerm = "";
const hobbyOpen = new Set();

function paintProfileHobby() {
  const box = $("#profileHobbyChips");
  if (!box) return;
  const list = (person && person.interests) || [];
  const count = $("#profileHobbyCount");
  if (count) count.textContent = `${list.length} su ${HOBBY_MAX}`;
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Scegli quello che ti piace: così trovi persone con i tuoi stessi gusti.</p>`;
}

function apriHobby() {
  if (!person) { openRegister(); return; }
  hobbySel = [...(person.interests || [])];
  hobbyTerm = "";
  const inp = $("#hobbySearch");
  if (inp) inp.value = "";
  disegnaHobby();
  show("hobby");
}

function disegnaHobby() {
  const count = $("#hobbyCount");
  if (count) count.textContent = `${hobbySel.length} su ${HOBBY_MAX}`;
  const chosen = $("#hobbyChosen");
  if (chosen) {
    chosen.innerHTML = hobbySel.length
      ? hobbySel.map((x) => `<button type="button" class="hb-ch" data-hb-rm="${esc(x)}"><span aria-hidden="true">${HOBBY_EMOJI[x] || "✨"}</span>${esc(x)} <i>×</i></button>`).join("")
      : `<span class="hb-none">Ancora nessun hobby scelto</span>`;
    chosen.querySelectorAll("[data-hb-rm]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hbRm); });
  }
  const box = $("#hobbyGroups");
  if (!box) return;
  const term = piega(hobbyTerm).trim();
  const parti = [];
  for (const g of HOBBY_GRUPPI) {
    const items = g.items.filter(([, nome]) => !term || piega(nome).includes(term));
    if (!items.length) continue;
    const aperto = hobbyOpen.has(g.n) || Boolean(term);
    const shown = aperto ? items : items.slice(0, 8);
    parti.push(`<section class="hb-group">
      <h3>${esc(g.n)}</h3>
      <div class="hb-items">${shown.map(([e, n]) => `<button type="button" class="hb-item${hobbySel.includes(n) ? " on" : ""}" data-hb="${esc(n)}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`).join("")}</div>
      ${items.length > 8 && !term ? `<button type="button" class="hb-more" data-hb-more="${esc(g.n)}">${aperto ? "Mostra meno" : "Mostra altro"}</button>` : ""}
    </section>`);
  }
  box.innerHTML = parti.join("") || `<p class="muted">Nessun hobby trovato. Prova con un'altra parola.</p>`;
  box.querySelectorAll("[data-hb]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hb); });
  box.querySelectorAll("[data-hb-more]").forEach((b) => {
    b.onclick = () => {
      const n = b.dataset.hbMore;
      if (hobbyOpen.has(n)) hobbyOpen.delete(n); else hobbyOpen.add(n);
      disegnaHobby();
    };
  });
}

let hobbyBusy = false;
async function toggleHobby(nome) {
  if (!nome || !person || hobbyBusy) return;
  const prima = [...hobbySel];
  if (hobbySel.includes(nome)) hobbySel = hobbySel.filter((x) => x !== nome);
  else if (hobbySel.length >= HOBBY_MAX) { toast(`Puoi scegliere fino a ${HOBBY_MAX} hobby.`); return; }
  else hobbySel = hobbySel.concat(nome);
  hobbyBusy = true;
  disegnaHobby();
  // si vede subito anche nel profilo sotto
  person.interests = [...hobbySel];
  save(K.person, person);
  paintProfileHobby();
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, interests: hobbySel }) });
  } catch (err) {
    hobbySel = prima;
    person.interests = [...prima];
    save(K.person, person);
    paintProfileHobby();
    disegnaHobby();
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    hobbyBusy = false;
  }
}

(function init708() {
  const ib = $("#interestsBtn");
  if (ib) ib.onclick = apriHobby;
  const hs = $("#hobbySearch");
  if (hs) hs.oninput = () => { hobbyTerm = hs.value; disegnaHobby(); };
  if (person) paintProfileHobby();
})();
