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
    ["📸", "Instagram"], ["🎬", "Netflix"], ["✖️", "X"], ["📝", "Scrivere un blog"],
  ] },
  { n: "Sport e fitness", items: [
    ["🏎", "Motorsport"], ["🏋️", "Crossfit"], ["🏃", "Atletica"], ["🎯", "Tiro sportivo"],
    ["🏒", "Hockey su ghiaccio"], ["⚽", "Calcio"], ["🏏", "Cricket"], ["🏈", "Football"],
    ["🏸", "Badminton"], ["🥊", "Boxe"], ["🏉", "Rugby"], ["🏀", "Pallacanestro"],
    ["🎾", "Tennis"], ["🏹", "Tiro con l'arco"], ["⚾", "Baseball"], ["🏎", "Corse automobilistiche"],
    ["📣", "Cheerleading"], ["🐎", "Equitazione"], ["🏋️", "Palestra"], ["🤸", "Ginnastica"],
    ["🏑", "Hockey"], ["🏃", "Jogging"], ["⚽", "Sport"], ["🏃", "Maratona"],
    ["🥋", "Arti marziali"], ["🎾", "Padel"], ["🧘", "Pilates"], ["💃", "Pole dance"],
    ["🛹", "Skateboard"], ["🏓", "Ping Pong"], ["🏐", "Pallavolo"], ["🏋️", "Sollevamento pesi"],
    ["🤼", "Wrestling"], ["🚶", "Passeggiare"], ["🏃", "Corsa"], ["🤸", "Attività fisica"],
    ["🏊", "Nuoto"], ["🚴", "Ciclismo"], ["🏐", "Sport da spiaggia"], ["🏋️", "Lezioni di fitness"],
    ["⛸", "Pattinaggio"], ["🧗", "Arrampicata"],
  ] },
  { n: "TV e film", items: [
    ["🇮🇳", "Bollywood"], ["👻", "Film Horror"], ["👽", "Sci-Fi"], ["😂", "Commedia"],
    ["⛩", "Anime"], ["💥", "Film d'azione"], ["🎬", "Film d'animazione"], ["🕵", "Polizieschi"],
    ["🎥", "Documentari"], ["🎭", "Serie drammatiche"], ["🧙", "Film fantasy"],
    ["📻", "Film indipendenti"], ["📺", "Reality show"], ["❤️", "Commedie romantiche"],
    ["🏀", "Programmi sportivi"], ["😱", "Thriller"], ["🇰🇷", "Serie K-drama"], ["🎬", "Film"],
  ] },
  { n: "Uscire la sera", items: [
    ["🎪", "Festival"], ["🖼", "Mostre"], ["🪩", "Discoteca"], ["🏍", "Moto"],
    ["🔑", "Escape room"], ["🏛", "Musei"], ["👜", "Acquisti di seconda mano"], ["🍺", "Bar"],
    ["🚗", "Cinema drive-in"], ["🕺", "Rave"], ["🎉", "Party"], ["🛍", "Shopping"],
    ["🤣", "Cabaret"], ["🏠", "Feste in casa"], ["🚗", "Macchine"], ["📝", "Serate quiz al pub"],
    ["🍻", "Pub"], ["🎭", "Teatro"], ["🍹", "Aperitivo"], ["🖼", "Gallerie d'arte"],
    ["🍺", "Tour dei pub"], ["🎳", "Bowling"], ["🎬", "Festival cinematografici"],
    ["🎸", "Musica dal vivo"], ["🛼", "Pattinaggio a rotelle"], ["💨", "Shisha"],
    ["🏘", "Sagre di paese"], ["🎤", "Karaoke"], ["☕", "Bar hopping"], ["🐠", "Acquario"],
    ["🎭", "Musical"], ["🎸", "Concerti"], ["🌃", "Vita notturna"],
  ] },
  { n: "Valori e attivismo", items: [
    ["🤝", "Volontariato"], ["🌿", "Ambientalismo"], ["✊", "Attivismo"], ["⚖️", "Politica"],
    ["✊", "Black Lives Matter"], ["🗳", "Diritti degli elettori"], ["🌍", "Cambiamento climatico"],
    ["🧠", "Sensibilizzazione sulla salute mentale"], ["🏳️‍🌈", "Diritti LGBTQIA+"],
    ["♀️", "Femminismo"], ["♿", "Diritti delle persone con disabilità"],
    ["⚖️", "Parità dei diritti"], ["⚖️", "Diritti umani"], ["🧩", "Inclusione sociale"],
    ["👥", "Attivismo sociale"], ["🕊", "Pace nel mondo"], ["🌱", "Attivismo giovanile"], ["🏳️‍🌈", "Pride"],
  ] },
];

// i generi musicali preferiti: una scelta a parte, con le sue chips
const MUSICA_GENERI = [
  ["🎤", "Pop"], ["🎸", "Rock"], ["🎧", "Hip hop"], ["🎤", "Rap"], ["🎤", "Trap"],
  ["⚡", "EDM"], ["🔊", "House"], ["🎹", "Techno"], ["🎷", "Jazz"], ["🎺", "Blues"],
  ["🎵", "Soul"], ["🎵", "R&B"], ["🕺", "Funk"], ["🪩", "Disco"], ["🪘", "Reggaeton"],
  ["💃", "Musica latina"], ["💃", "Salsa"], ["💃", "Bachata"], ["🇰🇷", "K-Pop"],
  ["🇯🇵", "J-Pop"], ["🤘", "Metal"], ["🎸", "Punk"], ["🎸", "Indie"],
  ["🎸", "Alternative"], ["🎻", "Classica"], ["🎭", "Opera"], ["🪕", "Folk"],
  ["🤠", "Country"], ["🙏", "Gospel"], ["🎤", "Grime"], ["🇬🇧", "Britpop"],
  ["🕹", "Anni 80"], ["📼", "Anni 90"], ["💿", "Anni 2000"], ["🎛", "Elettronica"],
  ["🌙", "Lo-fi"], ["🌌", "Ambient"], ["🎷", "Swing"], ["💃", "Tango"],
  ["🎤", "Musica italiana"], ["🎶", "Cantautorato"], ["🎤", "Musica napoletana"],
  ["🌋", "Musica siciliana"], ["🎼", "Colonne sonore"],
];

// le lingue che parli
const LINGUE = [
  ["🇮🇹", "Italiano"], ["🇬🇧", "Inglese"], ["🇫🇷", "Francese"], ["🇪🇸", "Spagnolo"],
  ["🇩🇪", "Tedesco"], ["🇵🇹", "Portoghese"], ["🇸🇦", "Arabo"], ["🇨🇳", "Cinese"],
  ["🇯🇵", "Giapponese"], ["🇰🇷", "Coreano"], ["🇷🇺", "Russo"], ["🇳🇱", "Olandese"],
  ["🇵🇱", "Polacco"], ["🇷🇴", "Rumeno"], ["🇦🇱", "Albanese"], ["🇹🇷", "Turco"],
  ["🇬🇷", "Greco"], ["🇮🇳", "Hindi"], ["🇺🇦", "Ucraino"],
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
let musicSel = [];
let lingueSel = [];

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

function paintProfileMusica() {
  const box = $("#profileMusicChips");
  if (!box) return;
  const list = (person && person.music) || [];
  const c = $("#profileMusicCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Nessun genere scelto: aggiungi quelli che ascolti di più.</p>`;
}

function paintProfileLingue() {
  const box = $("#profileLingueChips");
  if (!box) return;
  const list = (person && person.languages) || [];
  const c = $("#profileLingueCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Aggiungi le lingue che parli.</p>`;
}

function paintProfileScelte() {
  paintProfileMusica();
  paintProfileLingue();
  paintProfileHobby();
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

/* ---------- v709: generi musicali e lingue, scelti con le chips ---------- */
function sceltaDati(tipo) {
  if (tipo === "music") {
    return { list: MUSICA_GENERI, sel: musicSel, box: "#musicGroups", chosen: "#musicChosen", count: "#musicCount", key: "music", paint: paintProfileMusica };
  }
  return { list: LINGUE, sel: lingueSel, box: "#lingueGroups", chosen: "#lingueChosen", count: "#lingueCount", key: "languages", paint: paintProfileLingue };
}

function apriScelta(tipo) {
  if (!person) { openRegister(); return; }
  if (tipo === "music") musicSel = [...(person.music || [])];
  else lingueSel = [...(person.languages || [])];
  disegnaScelta(tipo);
  show(tipo === "music" ? "music" : "lingue");
}

function disegnaScelta(tipo) {
  const d = sceltaDati(tipo);
  const box = $(d.box);
  const chosen = $(d.chosen);
  const count = $(d.count);
  if (count) count.textContent = String(d.sel.length);
  if (chosen) {
    chosen.innerHTML = d.sel.length
      ? d.sel.map((x) => `<button type="button" class="hb-ch" data-sc-rm="${esc(x)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${(d.list.find((i) => i[1] === x) || ["✨"])[0]}</span>${esc(x)} <i>×</i></button>`).join("")
      : `<span class="hb-none">${tipo === "music" ? "Nessun genere scelto" : "Nessuna lingua scelta"}</span>`;
    chosen.querySelectorAll("[data-sc-rm]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scRm); });
  }
  if (!box) return;
  box.innerHTML = d.list
    .map(([e, n]) => `<button type="button" class="hb-item${d.sel.includes(n) ? " on" : ""}" data-sc-item="${esc(n)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`)
    .join("");
  box.querySelectorAll("[data-sc-item]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scItem); });
}

let sceltaBusy = false;
async function toggleScelta(tipo, nome) {
  if (!nome || !person || sceltaBusy) return;
  const d = sceltaDati(tipo);
  const prima = [...d.sel];
  const i = d.sel.indexOf(nome);
  if (i >= 0) d.sel.splice(i, 1); else d.sel.push(nome);
  if (tipo === "music") musicSel = d.sel; else lingueSel = d.sel;
  sceltaBusy = true;
  disegnaScelta(tipo);
  person[d.key] = [...d.sel];
  save(K.person, person);
  d.paint();
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, music: musicSel, languages: lingueSel }) });
  } catch (err) {
    if (tipo === "music") musicSel = prima; else lingueSel = prima;
    person[d.key] = [...prima];
    save(K.person, person);
    d.paint();
    disegnaScelta(tipo);
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    sceltaBusy = false;
  }
}

(function init708() {
  const ib = $("#interestsBtn");
  if (ib) ib.onclick = apriHobby;
  const hs = $("#hobbySearch");
  if (hs) hs.oninput = () => { hobbyTerm = hs.value; disegnaHobby(); };
  const mb = $("#musicBtn");
  if (mb) mb.onclick = () => apriScelta("music");
  const lb = $("#lingueBtn");
  if (lb) lb.onclick = () => apriScelta("lingue");
  if (person) paintProfileScelte();
})();
